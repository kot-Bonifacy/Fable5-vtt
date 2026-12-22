import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient, type WorldPoint } from '../../fixtures/canvas.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { catchPixiApps, readMapTree, setCamera } from '../../fixtures/drzewo-mapy.ts';
import { apiGm, cookieHeader, invite } from '../../fixtures/nocna-zmiana.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { viewedScene } from '../../fixtures/regresja.ts';
import { dropTool, pickTool } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { buildPerfScene, perfDynamic, perfFog, PERF_SCENE } from '../../fixtures/wydajnosc.ts';
import { restoreCheckpoint, startInstance } from '../../instance/instance.ts';
import { DATABASE_FILE } from '../../instance/paths.ts';

/**
 * Etap 92e: co mapa rysuje przed podziałem `MapRenderer.ts` i po nim. Scena T7c
 * z każdym rodzajem obiektu naraz, oczami MG i gracza, w Dynamicznej i we mgle,
 * w trzech zbliżeniach i w środku każdego gestu rysującego prostokąt albo linię.
 *
 * Zapis przed zmianą, potem porównanie po niej (na tym samym komputerze — odciski
 * pikseli zależą od karty graficznej):
 *
 *   E2E_DRZEWO=przed pnpm test:e2e t92-drzewo
 *   pnpm test:e2e t92-drzewo
 *
 * Pliki leżą w `.e2e/pomiary/t92-drzewo/`. Bez zapisu „przed” test sam go robi.
 */

const RECORD = process.env.E2E_DRZEWO === 'przed';
const DIR = join(MEASUREMENTS_DIR, 't92-drzewo');
/** Okolica figur graczy (pola 24–25 × 30, kratka 64 px). */
const HERE = { x: 1600, y: 1900 };
const VIEWS = [
  { name: 'daleko', centre: { x: 2048, y: 2048 }, zoom: 0.25 },
  { name: 'srednio', centre: HERE, zoom: 0.6 },
  { name: 'blisko', centre: HERE, zoom: 1.2 },
];

test.describe.serial('Etap 92e: drzewo mapy bez zmian @odpornosc', () => {
  let gm: Socket;
  let sceneId = '';
  let mg: Actor;
  let marek: Actor;

  test.beforeAll(async () => {
    test.setTimeout(5 * 60_000);
    mkdirSync(DIR, { recursive: true });
    await restoreCheckpoint('po-T6');
    await startInstance(DEAD_GATEWAY);
    gm = (await rawSocket(await cookieHeader(await apiGm()))).socket!;
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  async function ok(event: string, payload: unknown): Promise<void> {
    const ack = await emitAck(gm, event, payload, 30_000);
    expect(ack, `${event}: ${JSON.stringify(ack).slice(0, 300)}`).toMatchObject({ ok: true });
  }

  /** Zapis albo porównanie jednego kadru; różnica ląduje obok jako `…-po.json`. */
  async function check(page: Page, name: string): Promise<void> {
    const now = await readMapTree(page);
    const before = join(DIR, `${name}.json`);
    await page.screenshot({ path: join(DIR, `${name}-${RECORD ? 'przed' : 'po'}.png`) });
    if (RECORD || !existsSync(before)) {
      writeFileSync(before, JSON.stringify(now, null, 1));
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), JSON.stringify(now, null, 1));
    const was = JSON.parse(readFileSync(before, 'utf8')) as typeof now;
    const changed = Array.from(
      { length: Math.max(was.lines.length, now.lines.length) },
      (_, i) => i,
    ).filter((i) => was.lines[i] !== now.lines[i]);
    expect
      .soft(
        changed.slice(0, 3).map((i) => ({ i, was: was.lines[i], now: now.lines[i] })),
        `${name}: ${changed.length} of ${was.lines.length} nodes differ`,
      )
      .toEqual([]);
    expect.soft(now.sheets.length, `${name}: covers`).toBe(was.sheets.length);
    const drift = Math.max(
      0,
      ...now.sheets.flatMap((sheet, s) =>
        sheet.map((value, i) => Math.abs(value - (was.sheets[s]?.[i] ?? 0))),
      ),
    );
    test.info().annotations.push({ type: name, description: `cover drift ${drift}` });
    expect.soft(drift, `${name}: cover pixels, mean of a block`).toBeLessThanOrEqual(1);
  }

  async function settled(actor: Actor): Promise<void> {
    await expect
      .poll(
        async () => (await actor.store<{ scene: { name: string } | null }>('scene'))?.scene?.name,
      )
      .toBe(PERF_SCENE);
    await actor.page.waitForTimeout(2_500);
  }

  async function views(actor: Actor, who: string): Promise<void> {
    for (const view of VIEWS) {
      await setCamera(actor.page, view.centre, view.zoom);
      await actor.page.waitForTimeout(400);
      await check(actor.page, `${who}-${view.name}`);
    }
  }

  const point = (page: Page, x: number, y: number): Promise<WorldPoint> =>
    worldToClient(page, { x: HERE.x + x, y: HERE.y + y });

  async function midDrag(page: Page, tool: string, name: string): Promise<void> {
    await pickTool(page, tool);
    const from = await point(page, -420, 330);
    const to = await point(page, -250, 420);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Krok po kroku: pędzel próbkuje ruch, a zdarzenia sklejone w jednej klatce
    // dawały co przebieg inną kreskę.
    for (let step = 1; step <= 6; step += 1) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * step) / 6,
        from.y + ((to.y - from.y) * step) / 6,
      );
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(400);
    await check(page, `mg-gest-${name}`);
    // Esc odkłada prostokąt i narzędzie, zanim puszczenie zdąży coś postawić.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await dropTool(page);
    await page.waitForTimeout(400);
  }

  test('scena z każdym rodzajem obiektu', async ({ cast }) => {
    test.setTimeout(5 * 60_000);
    ({ sceneId } = await buildPerfScene(gm));
    await perfDynamic(gm, sceneId);
    // Surowe gniazdo ogląda scenę sprzed aktywacji, a rysuje się na oglądanej.
    await ok('scene:view', { sceneId });
    const near = (x: number, y: number) => ({ x: HERE.x + x, y: HERE.y + y });
    for (const [kind, x] of [
      ['door', -320],
      ['window', -240],
      ['gate', 240],
    ] as const) {
      await ok('wall:create', { sceneId, kind, points: [near(x, -300), near(x + 60, -300)] });
    }
    await ok('wall:create', {
      sceneId,
      kind: 'barrier',
      hidesFigures: true,
      points: [near(-200, 260), near(200, 260)],
    });
    for (const [i, hidden] of [false, true].entries()) {
      await ok('cover:create', {
        sceneId,
        hpMax: 25,
        hidden,
        ...near(-300 + i * 420, 60),
        width: 128,
        height: 96,
        name: `Osłona ${i}`,
      });
    }
    for (const [i, entryId] of [
      'defense.automatyczna-wiezyczka',
      'defense.podloga-elektryczna',
    ].entries()) {
      await ok('zone:create', {
        sceneId,
        entryId,
        hidden: i === 0,
        ...near(-320 + i * 380, -180),
        width: 192,
        height: 128,
      });
    }
    await ok('note:create', { sceneId, ...near(120, 120), text: 'Drzewo', icon: '🔑' });
    await ok('scene:update', { sceneId, patch: { spawn: near(0, 200) } });
    for (const [gmOnly, shape] of [
      [false, { kind: 'rect', ...near(-60, 60), width: 90, height: 60 }],
      [false, { kind: 'path', points: [near(-120, 0), near(-60, 40), near(0, 160)] }],
      [true, { kind: 'ellipse', ...near(100, 0), radiusX: 60, radiusY: 30 }],
      [true, { kind: 'text', ...near(-100, -60), text: 'Tylko MG', fontSize: 40 }],
    ] as const) {
      await ok('drawing:create', {
        sceneId,
        gmOnly,
        shape,
        style: { color: '#22d3ee', width: 6, filled: !gmOnly },
      });
    }
    // Dym powstaje z granatu, a znalezienie gniazda z runu — tu wprost w bazie,
    // zanim ktokolwiek otworzy mapę.
    const db = new DatabaseSync(DATABASE_FILE, { timeout: 5_000 });
    const at = new Date().toISOString();
    db.prepare(
      `INSERT INTO Smoke (sceneId, name, x, y, sideM, penalty, createdAt) VALUES (?, 'Dym', ?, ?, 10, -4, ?)`,
    ).run(sceneId, HERE.x + 260, HERE.y - 60, at);
    const socketRow = db.prepare(
      `INSERT INTO NetAccessPoint (sceneId, name, x, y, hidden, scanned, notes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, '', ?)`,
    );
    socketRow.run(sceneId, 'Znane', HERE.x - 40, HERE.y - 120, 0, 0, at);
    socketRow.run(sceneId, 'Ze Skanera', HERE.x + 700, HERE.y + 100, 0, 1, at);
    socketRow.run(sceneId, 'Ukryte', HERE.x + 40, HERE.y + 220, 1, 0, at);
    db.close();

    mg = await cast.mg('chromium', (context) => context.addInitScript(catchPixiApps));
    marek = await cast.gracz('Marek', 'firefox', await invite(await apiGm(), 'Marek'), (context) =>
      context.addInitScript(catchPixiApps),
    );
    await settled(mg);
    await settled(marek);
  });

  test('Dynamiczna: MG i gracz', async () => {
    test.setTimeout(3 * 60_000);
    await views(mg, 'mg-dynamiczna');
    await views(marek, 'gracz-dynamiczna');
  });

  test('Dynamiczna z nadpisaniami MG', async () => {
    test.setTimeout(3 * 60_000);
    for (const [mode, x] of [
      ['reveal', 500],
      ['hide', -500],
      ['reveal', -450],
    ] as const) {
      await ok('fog:paint', {
        sceneId,
        shape: {
          kind: 'stroke',
          mode,
          radius: 90,
          points: [
            { x: HERE.x + x, y: HERE.y },
            { x: HERE.x + x, y: HERE.y + 160 },
          ],
        },
      });
    }
    await mg.page.waitForTimeout(800);
    await views(mg, 'mg-nadpisania');
    await views(marek, 'gracz-nadpisania');
  });

  test('gracz: osłona pod kursorem', async () => {
    const over = await worldToClient(marek.page, { x: HERE.x - 240, y: HERE.y + 100 });
    await marek.page.mouse.move(over.x, over.y);
    await marek.page.waitForTimeout(1_200);
    await check(marek.page, 'gracz-oslona');
    await marek.page.mouse.move(5, 5);
  });

  test('MG: narzędzia w pół gestu', async () => {
    test.setTimeout(3 * 60_000);
    const page = mg.page;
    await setCamera(page, HERE, 0.6);
    await midDrag(page, 'Osłony (O)', 'oslona');
    await midDrag(page, 'Strefy bronione', 'strefa');
    await midDrag(page, 'Rysowanie (R)', 'rysunek');
    await midDrag(page, 'Nadpisanie widoczności (F)', 'nadpisanie');

    await pickTool(page, 'Ściany (W)');
    for (const [x, y] of [
      [-420, 330],
      [-300, 330],
    ] as const) {
      const at = await point(page, x, y);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(450);
    }
    const cursor = await point(page, -300, 430);
    await page.mouse.move(cursor.x, cursor.y, { steps: 4 });
    await page.waitForTimeout(400);
    await check(page, 'mg-gest-sciana');
    await page.keyboard.press('Escape');
    await dropTool(page);
    await page.waitForTimeout(400);
    await check(page, 'mg-po-gestach');
  });

  test('ręczna mgła: MG i gracz', async () => {
    test.setTimeout(3 * 60_000);
    await perfFog(gm, sceneId);
    await ok('fog:paint', {
      sceneId,
      shape: { kind: 'rect', mode: 'hide', x: 1500, y: 1850, width: 300, height: 200 },
    });
    await mg.page.waitForTimeout(1_000);
    await views(mg, 'mg-mgla');
    await views(marek, 'gracz-mgla');
    await setCamera(mg.page, HERE, 0.6);
    await midDrag(mg.page, 'Mgła wojny (F)', 'mgla');
  });

  test('inna scena i powrót: warstwy puste, potem te same', async () => {
    test.setTimeout(3 * 60_000);
    const page = mg.page;
    // MG zostaje na scenie, którą ogląda — przechodzi „Pokaż”, gracz idzie za aktywną.
    const show = async (name: string) => {
      await page.getByRole('button', { name: 'Sceny', exact: true }).click();
      if ((await viewedScene(mg)) !== name) {
        await sceneListRow(page, name).getByRole('button', { name: 'Pokaż' }).click();
      }
      await expect.poll(() => viewedScene(mg)).toBe(name);
      await expect.poll(() => viewedScene(marek)).toBe(name);
      await page.waitForTimeout(2_500);
    };
    const other = await emitAck<{ id: string }>(gm, 'scene:create', { name: 'Pusta' });
    await ok('scene:activate', { sceneId: (other as { data: { id: string } }).data.id });
    await show('Pusta');
    await setCamera(page, { x: 500, y: 500 }, 0.6);
    await page.waitForTimeout(400);
    await check(page, 'mg-pusta');
    await ok('scene:activate', { sceneId });
    await show(PERF_SCENE);
    await views(mg, 'mg-powrot');
    await views(marek, 'gracz-powrot');
  });

  test('konsola czysta, liczniki sceny', async () => {
    expect(mg.unexpectedErrors()).toEqual([]);
    expect(marek.unexpectedErrors()).toEqual([]);
  });
});
