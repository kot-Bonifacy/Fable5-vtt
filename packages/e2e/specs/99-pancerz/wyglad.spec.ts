import { join } from 'node:path';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { creatorWindow, goToStep, openCreator } from '../../fixtures/creator.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { openSheet } from '../../fixtures/walka.ts';

/**
 * Oględziny (21.12, zlecenie MG): sztuka na głowę i korpus stoi na karcie raz,
 * ma jedną z trzech sylwetek po OB, a Kompendium, sklep i kreator mówią
 * „głowa + korpus” i uprzedzają, że druga taka sama nic nie doda.
 * Iskra (Ola) w Firefoksie, kreator MG w Chromium.
 */

const SCENE = 'Sklep Piotrówny';
const G = 1448 / 24;
const SHOTS = process.env.PANCERZ_SHOTS ?? join(MEASUREMENTS_DIR, 'ogledziny', 'wyglad-');
const corner = (x: number, y: number) => ({ x: (x - 0.5) * G, y: (y - 0.5) * G });
const SPARE = 'Jedna sztuka chroni głowę i korpus, druga nie doda ochrony.';

const piece = (id: string, name: string, entry: string, sp: number, more: object = {}) => ({
  id,
  name,
  compendiumId: `armor.${entry}`,
  notes: '',
  sp,
  spCurrent: sp,
  location: 'body',
  ...more,
});
const kevlar = piece('w-kevlar', 'Kevlar', 'kevlar', 7, { coversHead: true });

test.describe.serial('Pancerz na głowę i korpus: karta i zakupy (21.12)', () => {
  test.describe.configure({ timeout: 3 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let ola: Actor;

  const ok = async (event: string, payload: object) => {
    const ack = (await emitAck(gm, event, payload)) as { ok: boolean; data?: unknown };
    expect(ack, event).toMatchObject({ ok: true });
    return ack.data;
  };
  const wearing = (armor: object[]) =>
    ok('character:update', { characterId: characterId('Iskra'), patch: { data: { armor } } });

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(3 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const { sceneId } = (await ok('scene:from-template', { templateId: 'sklep-piotrowny' })) as {
      sceneId: string;
    };
    await ok('token:create', {
      sceneId,
      name: 'Iskra',
      ...corner(15.5, 6.5),
      ownerId: userId('Ola'),
      characterId: characterId('Iskra'),
    });
    await ok('scene:activate', { sceneId });
    await wearing([kevlar]);
    ({
      mg,
      players: [ola],
    } = (await seat(cast, ['Ola'], SCENE)) as { mg: Actor; players: [Actor] });
    ola.page.setDefaultTimeout(15_000);
    mg.page.setDefaultTimeout(15_000);
    await closeNotices(mg.page);
    await closeNotices(ola.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('karta: jeden wiersz i jedno „Zdejmij”, a przy osobnym hełmie dwa', async () => {
    const sheet = await openSheet(ola, 'Iskra');
    await sheet.locator('.sheet-tab', { hasText: 'Ekwipunek' }).click();
    const table = sheet.locator('.cp-armor--worn .armor-table').first();
    await expect(table.getByRole('textbox', { name: 'Pancerz: Głowa i korpus' })).toHaveValue(
      'Kevlar',
    );
    await expect(table.getByRole('button', { name: 'Zdejmij', exact: true })).toHaveCount(1);
    await expect(table.locator('tbody tr')).toHaveCount(2);
    await ola.page.waitForTimeout(2_000);
    await sheet.locator('.cp-armor--worn').screenshot({ path: `${SHOTS}1-karta.png` });

    await wearing([
      piece('w-kurtka', 'Średnia kurtka kuloodporna', 'medium-armorjack', 12, { coversHead: true }),
      piece('w-helm', 'Metalgear (głowa)', 'metalgear', 18, { location: 'head' }),
      piece('w-zbroja', 'Metalgear', 'metalgear', 18, { coversHead: true, equipped: false }),
      { ...kevlar, id: 'w-kevlar-2', equipped: false },
    ]);
    await expect(table.getByRole('textbox', { name: 'Pancerz: Głowa', exact: true })).toHaveValue(
      'Metalgear (głowa)',
    );
    await expect(table.getByRole('textbox', { name: 'Pancerz: Korpus', exact: true })).toHaveValue(
      'Średnia kurtka kuloodporna',
    );
    await expect(table.getByRole('button', { name: 'Zdejmij', exact: true })).toHaveCount(2);
    await ola.page.waitForTimeout(2_000);
    await sheet.screenshot({ path: `${SHOTS}2-rozne.png` });
    await wearing([kevlar]);
    await ola.page
      .getByRole('button', { name: /^Zamknij kartę/ })
      .first()
      .click();
  });

  test('Kompendium: „głowa + korpus” na liście i uprzedzenie przy drugiej sztuce', async () => {
    const entry = await compendiumEntry(ola, 'Kevlar');
    await expect(entry.getByText(SPARE)).toBeVisible();
    await ola.page.waitForTimeout(1_500);
    await ola.page.screenshot({ path: `${SHOTS}3-wpis.png` });
    await entry.getByRole('button', { name: '← Lista' }).click();
    const panel = ola.page.locator('.compendium-panel');
    await panel.getByPlaceholder('Szukaj przedmiotu…').fill('');
    await panel.locator('.compendium-category', { hasText: 'Pancerz' }).click();
    await expect(panel.locator('.compendium-row', { hasText: 'Kevlar' })).toContainText(
      'OB 7 · głowa + korpus ·',
    );
    await ola.page.waitForTimeout(1_500);
    await panel.screenshot({ path: `${SHOTS}4-lista.png` });
    const other = await compendiumEntry(ola, 'Skóry');
    await expect(other.getByText(SPARE)).toHaveCount(0);
  });

  test('sklep: uprzedzenie przy koszyku z tą samą kurtką', async () => {
    const page = ola.page;
    await centreCamera(page, { x: 14 * G, y: 7 * G });
    await page.waitForTimeout(1_500);
    await page.keyboard.press('Escape');
    await clickOnMap(page, { x: 16.5 * G, y: 6.5 * G }, 'right');
    await page.getByRole('button', { name: '🤝 Wymiana…' }).click();
    const window = page.locator('section[aria-label="Wymiana"]');
    const shelf = window.locator('[data-exchange-drop="shelf"]');
    await window.getByLabel('Szukaj na półce').fill('Kevlar');
    await shelf.locator('.item-tile[data-item-name="Kevlar"]').click();
    await expect(shelf.locator('.item-grid-strip')).toContainText('głowa + korpus');
    await shelf.getByRole('button', { name: '← Do koszyka' }).click();
    await expect(window.getByText(SPARE)).toBeVisible();
    await window.getByLabel('Szukaj na półce').fill('kur');
    await page.waitForTimeout(2_000);
    await page.screenshot({ path: `${SHOTS}5-sklep.png` });
    expect(
      queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', characterId('Iskra'))!
        .data,
    ).toContain('w-kevlar');
  });

  test('kreator: dopisek na półce i uprzedzenie po dołożeniu', async () => {
    const page = mg.page;
    await openCreator(page);
    await goToStep(page, /Wyposażenie/);
    const window = creatorWindow(page);
    await window.getByRole('button', { name: 'Pancerz', exact: true }).click();
    const row = window.locator('.creator-shop-item', { hasText: 'Kevlar' });
    await expect(row).toContainText('głowa + korpus');
    await window.getByRole('button', { name: 'Dołóż do koszyka: Kevlar', exact: true }).click();
    await row.locator('.creator-shop-name').click();
    await expect(window.getByText(SPARE)).toBeVisible();
    await page.waitForTimeout(1_500);
    await page.screenshot({ path: `${SHOTS}6-kreator.png` });
  });
});
