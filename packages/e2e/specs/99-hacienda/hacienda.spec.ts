import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { runOf } from '../../fixtures/brama.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { query, queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import {
  abilityButton,
  floorCard,
  jackIn,
  runWindow,
  takeExit,
  throwNetRoll,
} from '../../fixtures/siec.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Tymczasowe oględziny (24.11, zlecenie MG): nowa scena przykładowa
 * „Hacienda Malcolma”. MG (Chromium) zakłada ją z „Przykładowych”, Iskra (Ola,
 * Firefox) kupuje u Jannet, wchodzi w Sieć Haciendy z domofonu aż po węzeł
 * „Gabinet”, a potem w komputer Malcolma po plik z hakami.
 */

const SCENE = 'Hacienda Malcolma';
const G = 1470 / 33;
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/a2c7fa1f-fe7b-41af-9030-f27227eb3298/scratchpad/hacienda/e2e-';
const cell = (x: number, y: number) => ({ x: x * G, y: y * G });
/** Lewy górny róg figury 1×1, której środek stoi w (x, y) kratek. */
const corner = (x: number, y: number) => ({ x: (x - 0.5) * G, y: (y - 0.5) * G });

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

const tokenRow = (name: string) =>
  queryOne<{ id: string; statuses: string }>(
    'SELECT t.id, t.statuses FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;
const statusesOf = (name: string) => JSON.parse(tokenRow(name).statuses || '[]') as string[];
const log = (label: string, value: unknown) =>
  console.log(`[hacienda] ${label}: ${JSON.stringify(value)}`);

test.describe.serial('Hacienda Malcolma — oględziny', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let ola: Actor;
  let sceneId = '';
  const exchange = (actor: Actor) => actor.page.locator('section[aria-label="Wymiana"]');

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'hacienda-malcolma' }),
      'scene:from-template',
    );
    log('braki kompendium', created.missing);
    expect(created.missing).toEqual([]);
    sceneId = created.sceneId;
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        ...corner(17.5, 20.5),
        ownerId: userId('Ola'),
        characterId: characterId('Iskra'),
      }),
      'token:create (Iskra)',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    ({
      mg,
      players: [ola],
    } = (await seat(cast, ['Ola'], SCENE)) as { mg: Actor; players: [Actor] });
    ola.page.setDefaultTimeout(15_000);
    await closeNotices(mg.page);
    await closeNotices(ola.page);
  });

  async function pauseDefenseAndCalm() {
    const run = runOf('Iskra')!;
    dataOf(
      await emitAck(gm, 'netrun:defense:pause', { runId: run.id, paused: true }),
      'netrun:defense:pause',
    );
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    const ended = await emitAck(gm, 'combat:end', undefined);
    log('combat:end', ended);
    await ola.page.waitForTimeout(1500);
    await closeNotices(ola.page);
  }

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('1. MG: scena na liście przykładowych i cała willa na mapie', async () => {
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    const examples = mg.page.getByText('Przykładowe', { exact: false }).first();
    await examples.click();
    await expect(mg.page.getByText('Hacienda Malcolma').first()).toBeVisible();
    await mg.page.screenshot({ path: `${SHOTS}1-mg-lista.png` });
    await mg.page.keyboard.press('Escape');
    await centreCamera(mg.page, cell(16.5, 12));
    await mg.page.waitForTimeout(1500);
    await mg.page.screenshot({ path: `${SHOTS}2-mg-mapa.png` });
    const names = query<{ name: string }>(
      'SELECT t.name FROM Token t WHERE t.sceneId = ? ORDER BY t.name',
      sceneId,
    ).map((row) => row.name);
    log('figury', names);
    expect(names).toContain('Jannet');
    expect(names).not.toContain('Jannet 1');
  });

  test('2. gracz: noc przed willą, domofon widać, ukrytych rzeczy nie', async () => {
    await centreCamera(ola.page, cell(17, 19));
    await ola.page.waitForTimeout(1500);
    await ola.page.screenshot({ path: `${SHOTS}3-gracz-podjazd.png` });
    const seen = JSON.stringify(await ola.store('scene'));
    for (const secret of ['Wieżyczka sufitowa', 'Terminal w kuchni', 'Sejf Malcolma']) {
      expect(seen.includes(secret), secret).toBe(false);
    }
  });

  test('3. sklep Jannet: leki i dragi z kompendium, nic poza tym', async () => {
    const iskra = tokenRow('Iskra');
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: iskra.id, ...corner(30.5, 13.5), final: true }),
      'token:move (do jacuzzi)',
    );
    await centreCamera(ola.page, cell(30, 12));
    await ola.page.waitForTimeout(800);
    await ola.page.keyboard.press('Escape');
    await clickOnMap(ola.page, cell(30.5, 12.5), 'right');
    await ola.page.getByRole('button', { name: '🤝 Wymiana…' }).click();
    const window = exchange(ola);
    await expect(window).toHaveAttribute('data-exchange-mode', 'merchant');
    const shelf = window.locator('[data-exchange-drop="shelf"]');
    await expect(shelf).toBeVisible();
    await ola.page.waitForTimeout(800);
    const goods = await shelf
      .locator('.item-tile')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-item-name')));
    log('półka Jannet (pierwsze)', goods.slice(0, 12));
    log('liczba pozycji', goods.length);
    expect(goods.length).toBeGreaterThan(5);
    expect(goods).not.toContain('Średni pistolet');
    await expect(window).not.toContainText('Za daleko');
    await ola.page.screenshot({ path: `${SHOTS}4-sklep-jannet.png` });
    await window
      .getByRole('button', { name: /Zamknij/ })
      .first()
      .click();
  });

  test('4. Sieć Haciendy z domofonu: hasło, Monitoring z pięcioma kamerami', async () => {
    const iskra = tokenRow('Iskra');
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: iskra.id, ...corner(17.5, 20.5), final: true }),
      'token:move (pod domofon)',
    );
    await ola.page.waitForTimeout(500);
    await jackIn(ola, cell(17.7, 19.5));
    await expect(floorCard(ola)).toContainText('Hasło: sieć domowa');
    scriptDice([9]);
    await abilityButton(ola, 'Backdoor').click();
    await throwNetRoll(ola.page);
    await expect.poll(() => pendingDice(), { timeout: 20_000 }).toBe('');
    await ola.page.waitForTimeout(1000);
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Monitoring');
    scriptDice([9]);
    await abilityButton(ola, 'Kontrola').click();
    await throwNetRoll(ola.page);
    await expect(runWindow(ola).locator('.net-eye[data-eye]')).toHaveCount(5, { timeout: 20_000 });
    await ola.page.screenshot({ path: `${SHOTS}5-monitoring.png` });
  });

  test('5. Czarny LOD i drugie hasło PT 12, potem „Gabinet”: wieżyczka sufitowa przejęta', async () => {
    // Wykrycie: Iskra 9 przeciw LOD-owi 1 — przechodzi niezauważona.
    scriptDice([9, 1]);
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Czarny LOD');
    await ola.page.waitForTimeout(1500);
    log('kości po LOD-zie', pendingDice());
    await ola.page.screenshot({ path: `${SHOTS}6-lod.png` });
    // Ogar wykrył Iskrę i założył starcie (70e) — tej walki tu nie gramy:
    // MG wstrzymuje obronę i odwołuje starcie, żeby obejrzeć głębsze węzły.
    await pauseDefenseAndCalm();
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Hasło: tryb obronny');
    // Interfejs Iskry + 9 > PT 12.
    scriptDice([10, 6]);
    await abilityButton(ola, 'Backdoor').click();
    await throwNetRoll(ola.page);
    await expect.poll(() => pendingDice(), { timeout: 20_000 }).toBe('');
    await ola.page.waitForTimeout(1000);
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Obrona: podjazd');
    await expect(floorCard(ola)).toContainText('Wieżyczka — wejście, lewa');
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Obrona: taras');
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Gabinet');
    scriptDice([10, 6]);
    await abilityButton(ola, 'Kontrola').click();
    await throwNetRoll(ola.page);
    await expect
      .poll(() => statusesOf('Wieżyczka sufitowa — gabinet'), { timeout: 20_000 })
      .toContain('net-seized');
    await ola.page.waitForTimeout(1000);
    await ola.page.screenshot({ path: `${SHOTS}7-gabinet.png` });
    log('urządzenia w pasku', await runWindow(ola).locator('.net-eye').allTextContents());
  });

  test('6. komputer Malcolma: osobna Sieć, plik z hakami', async () => {
    await runWindow(ola)
      .getByRole('button', { name: /Odłącz/ })
      .first()
      .click();
    await ola.page.waitForTimeout(1500);
    const iskra = tokenRow('Iskra');
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: iskra.id, ...corner(29.5, 8.5), final: true }),
      'token:move (do gabinetu)',
    );
    await ola.page.waitForTimeout(800);
    await jackIn(ola, cell(30.2, 9.4));
    await expect(floorCard(ola)).toContainText('Hasło: Malcolm');
    scriptDice([10, 6]);
    await abilityButton(ola, 'Backdoor').click();
    await throwNetRoll(ola.page);
    await expect.poll(() => pendingDice(), { timeout: 20_000 }).toBe('');
    await ola.page.waitForTimeout(1000);
    await pauseDefenseAndCalm();
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('Czarny LOD');
    await ola.page.waitForTimeout(1500);
    await takeExit(ola, 'Iskra');
    await expect(floorCard(ola)).toContainText('podwójne księgi');
    scriptDice([10, 6]);
    await abilityButton(ola, 'Ajdi').click();
    await throwNetRoll(ola.page);
    await expect(floorCard(ola)).toContainText('Valentinos', { timeout: 20_000 });
    await ola.page.screenshot({ path: `${SHOTS}8-ksiegi.png` });
  });
});
