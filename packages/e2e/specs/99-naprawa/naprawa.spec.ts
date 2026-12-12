import { join } from 'node:path';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { query, queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { lastMessageId, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Oględziny (29.11): płatna naprawa u Piotrówny w „Sklepie Piotrówny”.
 * MG (Chromium) zakłada scenę, ściera Iskrze (Ola, Firefox) pancerz i daje
 * jej ed; Iskra przy ladzie otwiera „🔧 Naprawa…”, płaci połowę ceny
 * pancerza, a Test rzuca serwer z karty Piotrówny.
 */

const SCENE = 'Sklep Piotrówny';
const G = 64;
const SHOTS = process.env.NAPRAWA_SHOTS ?? join(MEASUREMENTS_DIR, 'ogledziny', 'naprawa-');

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}
const tokenRow = (name: string) =>
  queryOne<{ id: string; characterId: string; x: number; y: number }>(
    'SELECT t.id, t.characterId, t.x, t.y FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;
interface ArmorRow {
  id: string;
  name: string;
  sp: number;
  spCurrent: number;
}
const cardById = (id: string) =>
  JSON.parse(queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', id)!.data) as {
    eddies: number;
    armor: ArmorRow[];
  };
const log = (label: string, value: unknown) =>
  console.log(`[naprawa] ${label}: ${JSON.stringify(value)}`);

test.describe.serial('Sklep Piotrówny — płatna naprawa (29.11)', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let ola: Actor;
  let techCentre = { x: 0, y: 0 };
  let armorRowId = '';

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'sklep-piotrowny' }),
      'scene:from-template',
    );
    const tech = tokenRow('Piotrówna');
    techCentre = { x: tech.x + G / 2, y: tech.y + G / 2 };
    // Klient na dywaniku przed ladą — kratka na zachód od Piotrówny.
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId: created.sceneId,
        name: 'Iskra',
        x: tech.x - G,
        y: tech.y,
        ownerId: userId('Ola'),
        characterId: characterId('Iskra'),
      }),
      'token:create (Iskra)',
    );
    const iskra = cardById(characterId('Iskra'));
    log('pancerz Iskry', iskra.armor);
    // Lekka kurtka kuloodporna z Kompendium (Premium: PT 17, dzień pracy), starta do OB 6/11.
    const worn = [
      ...iskra.armor,
      {
        id: 'naprawa-kurtka',
        name: 'Lekka kurtka kuloodporna',
        notes: '',
        compendiumId: 'armor.light-armorjack',
        sp: 11,
        spCurrent: 6,
        location: 'body',
      },
    ];
    armorRowId = 'naprawa-kurtka';
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Iskra'),
        patch: { data: { armor: worn } },
      }),
      'character:update (starty pancerz)',
    );
    dataOf(
      await emitAck(gm, 'economy:adjust', { characterId: characterId('Iskra'), balance: 700 }),
      'economy:adjust',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId: created.sceneId }), 'scene:activate');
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

  test('1. gracz: menu Piotrówny ma „🔧 Naprawa…”, okno z ofertą', async () => {
    const page = ola.page;
    await centreCamera(page, techCentre);
    await page.waitForTimeout(1500);
    await clickOnMap(page, techCentre, 'right');
    await expect(page.locator('.context-menu')).toBeVisible();
    log('menu', await page.locator('.context-menu').innerText());
    await page.screenshot({ path: `${SHOTS}1-gracz-menu.png` });
    await page.getByRole('button', { name: /Naprawa/ }).click();
    const window = page.locator('.repairshop-window');
    await expect(window).toBeVisible();
    await expect(window.getByRole('checkbox')).toHaveCount(1);
    log('okno', await window.innerText());
    await page.screenshot({ path: `${SHOTS}2-gracz-okno.png` });
  });

  test('2. gracz płaci: Test z karty Piotrówny, pełne OB, rachunek', async () => {
    const page = ola.page;
    const iskraId = characterId('Iskra');
    scriptDice([6]);
    const mark = lastMessageId();
    await page
      .locator('.repairshop-window')
      .getByRole('button', { name: /Zapłać i napraw/ })
      .click();
    await expect.poll(() => cardById(iskraId).eddies, { timeout: 20_000 }).toBeLessThan(700);
    await page.waitForTimeout(8000);
    expect(pendingDice()).toBe('');
    const after = cardById(iskraId);
    const row = after.armor.find((entry) => entry.id === armorRowId)!;
    log('Iskra po', { ed: after.eddies, pancerz: row });
    log('Piotrówna ed', cardById(tokenRow('Piotrówna').characterId).eddies);
    log(
      'czat',
      query<{ kind: string; text: string }>(
        'SELECT kind, text FROM ChatMessage WHERE id > ? ORDER BY id',
        mark,
      ),
    );
    await page.screenshot({ path: `${SHOTS}3-gracz-po-naprawie.png` });
    expect(row.spCurrent).toBe(row.sp);
    await expect(page.locator('.repairshop-window')).toContainText('nie ma czego naprawiać');
  });

  test('3. MG: karta rzutu z zegarem i przełącznik na karcie Piotrówny', async () => {
    await mg.page.waitForTimeout(1000);
    await mg.page.screenshot({ path: `${SHOTS}4-mg-czat.png` });
    const region = await openSheet(mg, 'Piotrówna');
    await region.locator('.sheet-tab', { hasText: 'Ekwipunek' }).click();
    const toggle = region.getByLabel('Przyjmuje naprawy');
    await toggle.scrollIntoViewIfNeeded();
    await expect(toggle).toBeChecked();
    await mg.page.screenshot({ path: `${SHOTS}5-mg-karta.png` });
    await toggle.uncheck();
    const page = ola.page;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    await clickOnMap(page, techCentre, 'right');
    await expect(page.locator('.context-menu')).toBeVisible();
    await expect(page.getByRole('button', { name: /Naprawa/ })).toHaveCount(0);
    await expect(page.locator('.repairshop-window')).toContainText('nie przyjmuje');
    await page.screenshot({ path: `${SHOTS}6-gracz-zamknieta.png` });
  });
});
