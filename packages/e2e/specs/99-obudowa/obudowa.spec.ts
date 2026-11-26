import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';

/**
 * Tymczasowe oględziny (26.11): pancerna obudowa wieżyczki zamiast kurtki.
 * MG (Chromium) zakłada „Sklep Piotrówny” z wzorca, Iskra (Ola, Firefox)
 * staje w hali i ogląda wieżyczkę sufitową.
 */

const SCENE = 'Sklep Piotrówny';
const G = 1448 / 24;
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/c8eb9a07-28ac-48c8-ae8d-02281f078e57/scratchpad/obudowa/e2e-';
const cell = (x: number, y: number) => ({ x: x * G, y: y * G });
const corner = (x: number, y: number) => ({ x: (x - 0.5) * G, y: (y - 0.5) * G });

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}
const log = (label: string, value: unknown) =>
  console.log(`[obudowa] ${label}: ${JSON.stringify(value)}`);

test.describe.serial('Obudowa wieżyczki — oględziny', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let ola: Actor;
  let sceneId = '';

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'sklep-piotrowny' }),
      'scene:from-template',
    );
    sceneId = created.sceneId;
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        ...corner(10.5, 3.5),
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

  test('1. karta wieżyczki: obudowa zamiast kurtki', async () => {
    const card = queryOne<{ data: string }>(
      `SELECT c.data FROM Character c JOIN Token t ON t.characterId = c.id
       WHERE t.sceneId = ? AND t.name = 'Wieżyczka sufitowa — hala'`,
      sceneId,
    )!;
    const armor = (JSON.parse(card.data) as { armor: unknown[] }).armor;
    log('pancerz', armor);
    expect(armor).toEqual([
      expect.objectContaining({ id: 'casing', name: 'Pancerna obudowa', sp: 11, coversHead: true }),
    ]);
  });

  test('1b. MG: gdzie stoi wieżyczka', async () => {
    await centreCamera(mg.page, cell(10, 3));
    await mg.page.waitForTimeout(1500);
    await mg.page.screenshot({ path: `${SHOTS}0-mg-mapa.png` });
    const at = await mg.page.evaluate(() => {
      const hook = (
        window as unknown as { __vttE2E: { stores: Record<string, { getState(): unknown }> } }
      ).__vttE2E;
      const tokens = (
        hook.stores.token!.getState() as {
          tokens: Record<string, { name: string; x: number; y: number }>;
        }
      ).tokens;
      return Object.values(tokens)
        .filter((t) => t.name.startsWith('Wie') || t.name === 'Iskra')
        .map((t) => ({ name: t.name, x: t.x, y: t.y }));
    });
    log('figury MG', at);
    const seen = await ola.page.evaluate(() => {
      const hook = (
        window as unknown as { __vttE2E: { stores: Record<string, { getState(): unknown }> } }
      ).__vttE2E;
      const tokens = (
        hook.stores.token!.getState() as {
          tokens: Record<string, { name: string; x: number; y: number }>;
        }
      ).tokens;
      return Object.values(tokens).map((t) => ({ name: t.name, x: t.x, y: t.y }));
    });
    log('figury gracza', seen);
  });

  test('2. gracz (Firefox): oględziny wieżyczki', async () => {
    await centreCamera(ola.page, cell(10, 3));
    await ola.page.waitForTimeout(1500);
    await clickOnMap(ola.page, cell(9.5, 2.5), 'right');
    await ola.page.getByRole('button', { name: '🔍 Przyjrzyj się…' }).click();
    await ola.page.waitForTimeout(600);
    const win = ola.page.locator('.inventory-window-body').last();
    log('okno', await win.innerText());
    await expect(win).toContainText('Obudowa');
    await expect(win).toContainText('Pancerna obudowa');
    await expect(win).toContainText('Uzbrojenie');
    await expect(win).not.toContainText('Na sobie');
    await ola.page.waitForTimeout(1500);
    const icons = await win.locator('.item-icon').evaluateAll((nodes) =>
      nodes.map((node) => ({
        cls: node.className,
        mask: getComputedStyle(node).getPropertyValue('--hud-icon'),
        w: (node as HTMLElement).offsetWidth,
        bg: getComputedStyle(node).backgroundColor,
        maskImage: getComputedStyle(node).maskImage,
      })),
    );
    log('ikony', icons);
    const status = await ola.page.evaluate(
      async () => (await fetch('/icons/hud/casing.svg')).status,
    );
    log('casing.svg', status);
    await ola.page.screenshot({ path: `${SHOTS}1-gracz-ogledziny.png` });
  });

  test('3. MG (Chromium): karta wieżyczki i oględziny', async () => {
    await centreCamera(mg.page, cell(10, 3));
    await mg.page.waitForTimeout(1500);
    await clickOnMap(mg.page, cell(9.5, 2.5), 'right');
    await mg.page.getByRole('button', { name: '📄 Otwórz kartę postaci' }).click();
    await mg.page.waitForTimeout(1000);
    await mg.page
      .getByRole('tab', { name: 'Ekwipunek' })
      .or(mg.page.getByRole('button', { name: 'Ekwipunek', exact: true }))
      .first()
      .click();
    await mg.page.waitForTimeout(1200);
    await mg.page.screenshot({ path: `${SHOTS}2-mg-karta.png` });
    const armorTable = mg.page.locator('.armor-table').first();
    log('tabela pancerza', await armorTable.innerText().catch(() => '(brak)'));
  });

  test('4. MG: łup z wieżyczki nie zawiera obudowy', async () => {
    const tokenId = queryOne<{ id: string }>(
      `SELECT id FROM Token WHERE sceneId = ? AND name = 'Wieżyczka sufitowa — hala'`,
      sceneId,
    )!.id;
    log('token', tokenId);
    await mg.page.keyboard.press('Escape');
    await clickOnMap(mg.page, cell(9.5, 2.5), 'right');
    await mg.page
      .getByRole('button', { name: /Wymiana/ })
      .first()
      .click();
    await mg.page.waitForTimeout(1200);
    const window = mg.page.locator('section[aria-label="Wymiana"]');
    const names = await window
      .locator('.item-tile')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-item-name')));
    log('kafle wymiany', names);
    expect(names).not.toContain('Pancerna obudowa');
    await mg.page.screenshot({ path: `${SHOTS}3-mg-wymiana.png` });
  });
});
