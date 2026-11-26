import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';

/**
 * Tymczasowe oględziny (25.11, zlecenie MG): scena przykładowa „Sklep Piotrówny”.
 * MG (Chromium) zakłada ją z „Przykładowych”, Iskra (Ola, Firefox) staje na
 * dywaniku przed ladą, otwiera sklep Piotrówny i wchodzi w Sieć z kasy.
 */

const SCENE = 'Sklep Piotrówny';
const G = 1448 / 24;
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/dda97cdc-fbac-4b40-bfca-ea556e94c0f2/scratchpad/sklep-info/e2e-';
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

test.describe.serial('Sklep Piotrówny — dymek przedmiotu', () => {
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

  test('klik w kafel pokazuje dymek z kartą kompendium', async () => {
    const iskra = tokenRow('Iskra');
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: iskra.id, ...corner(15.5, 6.5), final: true }),
      'token:move (pod ladę)',
    );
    await centreCamera(ola.page, cell(14, 7));
    await ola.page.waitForTimeout(1500);
    await ola.page.keyboard.press('Escape');
    await clickOnMap(ola.page, cell(16.5, 6.5), 'right');
    await ola.page.getByRole('button', { name: '🤝 Wymiana…' }).click();
    const window = exchange(ola);
    await expect(window).toHaveAttribute('data-exchange-mode', 'merchant');
    const shelf = window.locator('[data-exchange-drop="shelf"]');
    await ola.page.waitForTimeout(800);
    const popover = ola.page.getByTestId('item-info-popover');
    const first = shelf.locator('.item-tile:not(.item-tile--slot)').first();
    const name = await first.getAttribute('data-item-name');
    await first.click();
    await expect(popover).toBeVisible();
    await expect(popover).toContainText(name!);
    await expect(popover).toContainText('Dostępność');
    log('dymek półka', (await popover.innerText()).slice(0, 600));
    log('pudełka', {
      win: await window.boundingBox(),
      pop: await popover.boundingBox(),
    });
    await ola.page.screenshot({ path: `${SHOTS}1-polka.png` });
    // Drugi kafel podmienia treść; Ctrl+klik nie.
    const second = shelf.locator('.item-tile:not(.item-tile--slot)').nth(3);
    const name2 = await second.getAttribute('data-item-name');
    await second.click();
    await expect(popover).toContainText(name2!);
    await first.click({ modifiers: ['Control'] });
    await expect(popover).toContainText(name2!);
    // Esc w dymku zamyka dymek, nie okno.
    await popover.getByRole('button', { name: /Zamknij informację/ }).focus();
    await ola.page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await expect(window).toBeVisible();
    // Ekwipunek gracza.
    const own = window
      .locator('[data-exchange-drop="inventory"] .item-tile:not(.item-tile--slot)')
      .first();
    await own.click();
    await expect(popover).toBeVisible();
    log('dymek ekwipunek', (await popover.innerText()).slice(0, 300));
    await ola.page.screenshot({ path: `${SHOTS}2-ekwipunek.png` });
    // Klik w tło siatki zamyka.
    await window.locator('[data-exchange-drop="inventory"] .item-tile--slot').last().click();
    await expect(popover).toHaveCount(0);
  });
});
