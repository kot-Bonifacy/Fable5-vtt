import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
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
 * Tymczasowe oględziny (25.11, zlecenie MG): scena przykładowa „Sklep Piotrówny”.
 * MG (Chromium) zakłada ją z „Przykładowych”, Iskra (Ola, Firefox) staje na
 * dywaniku przed ladą, otwiera sklep Piotrówny i wchodzi w Sieć z kasy.
 */

const SCENE = 'Sklep Piotrówny';
const G = 1448 / 24;
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/e5c97eeb-2fbb-432e-8072-504ee7e2d88a/scratchpad/sklep/e2e-';
const cell = (x: number, y: number) => ({ x: x * G, y: y * G });
const corner = (x: number, y: number) => ({ x: (x - 0.5) * G, y: (y - 0.5) * G });

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}
const tokenRow = (name: string) =>
  queryOne<{ id: string }>(
    'SELECT t.id FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;
const log = (label: string, value: unknown) =>
  console.log(`[sklep] ${label}: ${JSON.stringify(value)}`);

test.describe.serial('Sklep Piotrówny — oględziny', () => {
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
      await emitAck(gm, 'scene:from-template', { templateId: 'sklep-piotrowny' }),
      'scene:from-template',
    );
    log('braki kompendium', created.missing);
    expect(created.missing).toEqual([]);
    sceneId = created.sceneId;
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        ...corner(6.5, 12.5),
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

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('1. MG: scena na liście przykładowych i cały sklep na mapie', async () => {
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await mg.page.getByText('Przykładowe', { exact: false }).first().click();
    await expect(mg.page.getByText('Sklep Piotrówny').first()).toBeVisible();
    await mg.page.screenshot({ path: `${SHOTS}1-mg-lista.png` });
    await mg.page.keyboard.press('Escape');
    await centreCamera(mg.page, cell(12, 9));
    await mg.page.waitForTimeout(1500);
    await mg.page.screenshot({ path: `${SHOTS}2-mg-mapa.png` });
    const names = query<{ name: string }>(
      'SELECT t.name FROM Token t WHERE t.sceneId = ? ORDER BY t.name',
      sceneId,
    ).map((row) => row.name);
    log('figury', names);
    expect(names).toContain('Piotrówna');
    expect(names).toContain('Gwint');
  });

  test('2. gracz: wieczór przed sklepem, ukrytych rzeczy nie widać', async () => {
    await centreCamera(ola.page, cell(8, 11));
    await ola.page.waitForTimeout(1500);
    await ola.page.screenshot({ path: `${SHOTS}3-gracz-ulica.png` });
    const seen = JSON.stringify(await ola.store('scene'));
    for (const secret of [
      'Wieżyczka sufitowa — zbrojownia',
      'Kamera — magazyn',
      'Skrzynia z logo',
      'Kasetka',
    ]) {
      expect(seen.includes(secret), secret).toBe(false);
    }
  });

  test('3. wejście i sklep Piotrówny przy ladzie: broń, warsztat, bez „Za daleko”', async () => {
    const iskra = tokenRow('Iskra');
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: iskra.id, ...corner(15.5, 6.5), final: true }),
      'token:move (pod ladę)',
    );
    await centreCamera(ola.page, cell(14, 7));
    await ola.page.waitForTimeout(1500);
    await ola.page.screenshot({ path: `${SHOTS}4-gracz-hala.png` });
    await ola.page.keyboard.press('Escape');
    await clickOnMap(ola.page, cell(16.5, 6.5), 'right');
    await ola.page.getByRole('button', { name: '🤝 Wymiana…' }).click();
    const window = exchange(ola);
    await expect(window).toHaveAttribute('data-exchange-mode', 'merchant');
    const shelf = window.locator('[data-exchange-drop="shelf"]');
    await expect(shelf).toBeVisible();
    await ola.page.waitForTimeout(800);
    const goods = await shelf
      .locator('.item-tile')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-item-name')));
    log('półka (pierwsze)', goods.slice(0, 6));
    const tiles = await shelf
      .locator('.item-tile')
      .evaluateAll((nodes) => nodes.slice(0, 4).map((node) => node.textContent));
    log('kafle', tiles);
    log('liczba pozycji', goods.length);
    expect(goods.length).toBeGreaterThan(10);
    await expect(window).not.toContainText('Za daleko');
    await ola.page.screenshot({ path: `${SHOTS}5-sklep.png` });
    log('tekst okna', (await window.innerText()).slice(0, 1500));
    await window
      .getByRole('button', { name: /Zamknij/ })
      .first()
      .click();
  });

  test('4. Sieć sklepu z kasy: hasło PT 8, Monitoring z pięcioma kamerami', async () => {
    await jackIn(ola, cell(16.75, 5.7));
    await expect(floorCard(ola)).toContainText('Hasło: kasa');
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
    await ola.page.screenshot({ path: `${SHOTS}6-monitoring.png` });
  });
});
