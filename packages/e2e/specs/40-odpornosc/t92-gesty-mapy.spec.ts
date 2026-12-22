import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import { catchPixiApps, readMapTree, setCamera } from '../../fixtures/drzewo-mapy.ts';
import { apiGm, cookieHeader } from '../../fixtures/nocna-zmiana.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { dropTool, pickTool } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { restoreCheckpoint, startInstance } from '../../instance/instance.ts';

/**
 * Etap 92f: co gest myszy **wysyła na serwer**. `t92-drzewo-mapy` pilnuje rysunku,
 * a ten plik — znaczenia kliknięć: linijka, ramka, przeciąganie i kopia figury,
 * grot, punkty trasy, ping, każde narzędzie sceny i uchwyty. MG w Firefoksie.
 *
 *   E2E_GESTY=przed pnpm test:e2e t92-gesty     # na starym kodzie
 *   pnpm test:e2e t92-gesty                     # na nowym
 *
 * Bez zapisu „przed” test sam go robi. Po każdym geście pusta mapa ma dać się
 * przesunąć lewym przyciskiem: gest, który nie oddał panoramy, zostawia ją martwą.
 */

const RECORD = process.env.E2E_GESTY === 'przed';
const DIR = join(MEASUREMENTS_DIR, 't92-gesty');
const CELL = 64;
const HERE = { x: 960, y: 640 };
const ZOOM = 1;
/** Ruch w toku idzie z częstotliwością klatek — liczy się tylko to, czym się kończy. */
const NOISY = new Set(['ruler:update', 'token:aim']);

test.describe.serial('Etap 92f: gesty mapy bez zmian @odpornosc', () => {
  let gm: Socket;
  let mg: Actor;
  let sceneId = '';
  const names = new Map<string, string>();
  const sent: [string, unknown][] = [];

  test.beforeAll(async () => {
    test.setTimeout(3 * 60_000);
    mkdirSync(DIR, { recursive: true });
    await restoreCheckpoint('po-T6');
    await startInstance(DEAD_GATEWAY);
    gm = (await rawSocket(await cookieHeader(await apiGm()))).socket!;
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  async function ok<T>(event: string, payload: unknown): Promise<T> {
    const ack = await emitAck<T>(gm, event, payload, 30_000);
    expect(ack, `${event}: ${JSON.stringify(ack).slice(0, 300)}`).toMatchObject({ ok: true });
    return (ack as { data: T }).data;
  }

  function note(raw: string): void {
    const match = /^42\d*(\[.*)$/s.exec(raw);
    if (!match) return;
    const [event, payload] = JSON.parse(match[1]!) as [string, Record<string, unknown>];
    // Krok w drodze i próbki trasy zależą od tempa klatek.
    if (event === 'token:move' && payload.final !== true) return;
    const tidy = JSON.parse(JSON.stringify(payload ?? null), (key, value: unknown) => {
      if (key === 'path' && payload.dragged === true) return 'path';
      if (typeof value === 'string' && names.has(value)) return names.get(value);
      return typeof value === 'number' ? Math.round(value) : value;
    }) as unknown;
    const last = sent.at(-1);
    if (last && NOISY.has(event) && last[0] === event && !JSON.stringify(tidy).includes('null')) {
      last[1] = tidy;
      return;
    }
    sent.push([event, tidy]);
  }

  const at = (dx: number, dy: number) =>
    worldToClient(mg.page, { x: HERE.x + dx * CELL, y: HERE.y + dy * CELL });

  async function drag(from: [number, number], to: [number, number], key?: string): Promise<void> {
    const a = await at(...from);
    const b = await at(...to);
    if (key) await mg.page.keyboard.down(key);
    await mg.page.mouse.move(a.x, a.y);
    await mg.page.mouse.down();
    for (let step = 1; step <= 6; step += 1) {
      await mg.page.mouse.move(a.x + ((b.x - a.x) * step) / 6, a.y + ((b.y - a.y) * step) / 6);
      await mg.page.waitForTimeout(40);
    }
    await mg.page.mouse.up();
    if (key) await mg.page.keyboard.up(key);
    await mg.page.waitForTimeout(400);
  }

  async function click(x: number, y: number, key?: string, button?: 'right'): Promise<void> {
    const p = await at(x, y);
    if (key) await mg.page.keyboard.down(key);
    await mg.page.mouse.move(p.x, p.y, { steps: 3 });
    await mg.page.mouse.click(p.x, p.y, { button: button ?? 'left' });
    if (key) await mg.page.keyboard.up(key);
    // Dłużej niż dwuklik i niż „to jeszcze puszczenie przeciągnięcia”.
    await mg.page.waitForTimeout(600);
  }

  /** Zapis albo porównanie tego, co poszło na serwer od ostatniego sprawdzenia. */
  function check(name: string): void {
    const now = sent.splice(0);
    const file = join(DIR, `${name}.json`);
    if (RECORD || !existsSync(file)) {
      writeFileSync(file, JSON.stringify(now, null, 1));
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), JSON.stringify(now, null, 1));
    expect.soft(now, name).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  }

  /** Panorama wróciła do lewego przycisku, a mapa — na miejsce. */
  async function panBack(name: string): Promise<void> {
    const before = await at(0, 0);
    await drag([4, 4], [5, 4]);
    const after = await at(0, 0);
    expect.soft(after.x - before.x, `${name}: the map pans again`).toBeGreaterThan(20);
    await setCamera(mg.page, HERE, ZOOM);
    await mg.page.waitForTimeout(150);
  }

  test('scena i MG', async ({ cast }) => {
    test.setTimeout(2 * 60_000);
    const scene = await ok<{ id: string }>('scene:create', { name: 'Gesty' });
    sceneId = scene.id;
    names.set(sceneId, 'scena');
    await ok('scene:update', { sceneId, patch: { grid: { sizePx: CELL }, playerMove: 'explore' } });
    for (const [name, x, y] of [
      ['A', 0, 0],
      ['B', 2, 0],
    ] as const) {
      const token = await ok<{ id: string }>('token:create', {
        sceneId,
        name,
        x: HERE.x + x * CELL,
        y: HERE.y + y * CELL,
        hp: { current: 20, max: 20 },
      });
      names.set(token.id, name);
    }
    await ok('scene:activate', { sceneId });
    mg = await cast.mg('firefox', (context) => context.addInitScript(catchPixiApps));
    await expect
      .poll(async () => (await mg.store<{ scene: { id: string } | null }>('scene'))?.scene?.id)
      .toBe(sceneId);
    await mg.page.waitForTimeout(1_500);
    // Podsłuch wysyłania łapie gniazdo dopiero otwierane, więc strona wstaje od nowa.
    await mg.page.reload({ waitUntil: 'commit' });
    mg.page.on('websocket', (socket) =>
      socket.on('framesent', (frame) => {
        if (typeof frame.payload === 'string') note(frame.payload);
      }),
    );
    await mg.page.waitForTimeout(3_500);
    await setCamera(mg.page, HERE, ZOOM);
    await mg.page.waitForTimeout(300);
    sent.length = 0;
  });

  test('figury: klik, przeciągnięcie, kopia, grot, ramka, prawy klik', async () => {
    test.setTimeout(2 * 60_000);
    // Figura A stoi w polu (0, 0), B w (2, 0); środek pola to połówki.
    await click(0.5, 0.5);
    check('figura-klik');
    await drag([0.5, 0.5], [0.5, 2.5]);
    check('figura-przeciagniecie');
    await panBack('figura');
    await drag([0.5, 2.5], [-2.5, 2.5], 'Alt');
    check('figura-kopia');
    await panBack('kopia');
    // Grot nieobróconej figury stoi nad nią, tuż za obwódką — po przeciągnięciu
    // w dół patrzy w dół.
    await drag([0.5, 3.33], [2, 2.5]);
    check('figura-grot');
    await panBack('grot');
    await drag([-1.5, -1.5], [3.5, 3.8], 'Shift');
    await drag([2.5, 0.5], [3.5, 0.5]);
    check('figury-ramka-i-ruch');
    await panBack('ramka');
    await click(-4, -3, undefined, 'right');
    await click(-4, -3);
    check('prawy-klik-odznacza');
  });

  test('podłoga: marsz, punkt trasy, przerwanie, ping', async () => {
    await click(3.5, 0.5);
    sent.length = 0;
    await click(3.5, -1.5, 'Shift');
    await click(0.5, -1.5);
    await mg.page.waitForTimeout(6_500);
    check('marsz-z-punktem-trasy');
    await click(-4.5, -1.5);
    await click(-1, 3.5);
    const moves = sent.filter(([event]) => event === 'token:move').length;
    expect.soft(moves, 'a click stops the march and lands it once').toBe(1);
    sent.length = 0;
    await click(4, 3, 'Alt');
    check('ping');
    await click(4, 3, undefined, 'right');
    await panBack('podłoga');
  });

  test('linijka i rysunki', async () => {
    test.setTimeout(2 * 60_000);
    await pickTool(mg.page, 'Linijka (M)');
    await drag([-5, -4], [-2, -4]);
    check('linijka');
    await dropTool(mg.page);
    await panBack('linijka');
    await pickTool(mg.page, 'Rysowanie (R)');
    for (const [title, name, y] of [
      ['Ołówek', 'olowek', -4],
      ['Linia prosta', 'linia', -3],
      ['Prostokąt', 'prostokat', -2],
      ['Elipsa', 'elipsa', -1],
    ] as const) {
      await mg.page.locator(`.map-tool-options button[title^="${title}"]`).click();
      await drag([-6, y], [-4, y + 0.7]);
      check(`rysunek-${name}`);
    }
    // Krótki klik w istniejący kształt zaznacza go, zamiast kreślić.
    await click(-5, -2.65);
    await mg.page.keyboard.press('Delete');
    await mg.page.waitForTimeout(400);
    check('rysunek-zaznacz-i-skasuj');
    await dropTool(mg.page);
    await panBack('rysunki');
  });

  test('osłona i strefa: kreślenie, uchwyty, kasowanie', async () => {
    test.setTimeout(2 * 60_000);
    await pickTool(mg.page, 'Osłony (O)');
    await drag([-6, 2], [-4, 3]);
    check('oslona');
    await click(-7, 3);
    check('oslona-pusty-klik');
    await click(-5, 2.5);
    await drag([-4, 3], [-3, 4]);
    check('oslona-uchwyt');
    await drag([-5, 3], [-5, 4]);
    check('oslona-przesuniecie');
    await mg.page.keyboard.press('Delete');
    await mg.page.waitForTimeout(400);
    check('oslona-kasowanie');
    await dropTool(mg.page);
    await panBack('osłona');
    // Rodzaj strefy wybiera się z listy, więc stawia ją gniazdo; gesty są te same.
    await ok('zone:create', {
      sceneId,
      entryId: 'defense.podloga-elektryczna',
      hidden: false,
      x: HERE.x - 6 * CELL,
      y: HERE.y + 2 * CELL,
      width: 2 * CELL,
      height: CELL,
    });
    await pickTool(mg.page, 'Strefy bronione');
    await click(-5, 2.5);
    await drag([-4, 3], [-3, 4]);
    check('strefa-uchwyt');
    await dropTool(mg.page);
    await panBack('strefa');
  });

  test('obrys zaznaczonej osłony trzyma grubość przy zbliżaniu (#98)', async () => {
    await ok('cover:create', {
      sceneId,
      hpMax: 20,
      x: HERE.x - 2 * CELL,
      y: HERE.y - 3 * CELL,
      width: 2 * CELL,
      height: CELL,
    });
    await pickTool(mg.page, 'Osłony (O)');
    await click(-1, -2.5);
    const outline = async (zoom: number): Promise<number | undefined> => {
      await setCamera(mg.page, HERE, zoom);
      await mg.page.waitForTimeout(300);
      const { lines } = await readMapTree(mg.page);
      // 0xffd166 — barwa zaznaczenia; pierwsza kreska to obrys, dalsze to uchwyty.
      const row = lines.find((line) => line.includes('"color":16765286'));
      return row
        ? Number(/"color":16765286,"alpha":[\d.]+,"width":([\d.]+)/.exec(row)?.[1])
        : undefined;
    };
    const near = await outline(1);
    expect(near).toBeCloseTo(3, 1);
    expect(await outline(2)).toBeCloseTo(1.5, 1);
    await setCamera(mg.page, HERE, ZOOM);
    await mg.page.keyboard.press('Delete');
    await mg.page.waitForTimeout(400);
    await dropTool(mg.page);
    sent.length = 0;
  });

  test('ściana, lampa, gniazdo, start', async () => {
    test.setTimeout(2 * 60_000);
    await pickTool(mg.page, 'Ściany (W)');
    await click(5, -4);
    await click(7, -4);
    await click(7, -2);
    await click(7, -2);
    check('sciana-lancuch');
    await click(6, -4);
    await drag([7, -4], [7, -5]);
    check('sciana-uchwyt');
    await dropTool(mg.page);
    await panBack('ściana');
    for (const [title, name, y] of [
      ['Światła (L)', 'lampa', 0],
      ['Punkty dostępu', 'gniazdo', 1.5],
      ['Miejsce startu', 'start', 3],
    ] as const) {
      await pickTool(mg.page, title);
      await click(6, y);
      check(name);
      await dropTool(mg.page);
    }
    // Okrąg zasięgu lampy (10 m = 5 pól) to miarka: klik w niego lampy nie gasi (#99).
    await click(1, 0);
    expect.soft(sent.filter(([event]) => event === 'light:update')).toEqual([]);
    sent.length = 0;
    await panBack('stawianie');
  });

  test('nowa ściana od razu przycina blask lampy u MG (#100)', async () => {
    await ok('scene:visibility', { sceneId, visibility: 'dynamic' });
    await ok('scene:lighting', { sceneId, dark: true });
    // Przycięcie blasku to biały wielokąt — maska w warstwie poświaty.
    const clips = async () =>
      (await readMapTree(mg.page)).lines
        .filter((line) => line.includes('"poly"') && line.includes('"color":16777215'))
        .join('\n');
    await expect.poll(clips).not.toBe('');
    await mg.page.waitForTimeout(800);
    const open = await clips();
    // Ściana tuż przy lampie z testu wyżej (pole 6, 0).
    await ok('wall:create', {
      sceneId,
      kind: 'wall',
      points: [
        { x: HERE.x + 5 * CELL, y: HERE.y - 2 * CELL },
        { x: HERE.x + 5 * CELL, y: HERE.y + 2 * CELL },
      ],
    });
    await expect.poll(clips).not.toBe(open);
    await ok('scene:lighting', { sceneId, dark: false });
    sent.length = 0;
  });

  test('mgła: pędzel', async () => {
    await ok('scene:visibility', { sceneId, visibility: 'fog' });
    await mg.page.waitForTimeout(800);
    sent.length = 0;
    await pickTool(mg.page, 'Mgła wojny (F)');
    await drag([-3, 4], [1, 4]);
    check('mgla-pedzel');
    await dropTool(mg.page);
    await panBack('mgła');
  });

  test('konsola czysta', () => {
    expect(mg.unexpectedErrors()).toEqual([]);
  });
});
