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
 * Tymczasowe oględziny (28.11, etap 66h2): płatne leczenie u Doktor Wróbel.
 * MG (Chromium) zakłada „Klinikę weterynaryjną”, rani Iskrę (Ola, Firefox)
 * i daje jej ed; Iskra przy lekarce otwiera „🩺 Leczenie…”, płaci za
 * Ustabilizowanie, żebra i nocleg, a Testy rzuca serwer z karty Doktor.
 */

const SCENE = 'Klinika weterynaryjna';
const G = 64;
const SHOTS = process.env.KLINIKA_SHOTS ?? join(MEASUREMENTS_DIR, 'ogledziny', 'leczenie-');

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
const cardById = (id: string) =>
  JSON.parse(queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', id)!.data) as {
    hpCurrent: number;
    eddies: number;
    criticalInjuries: { id: string; name: string }[];
    recovery: { stabilized?: boolean };
  };
const log = (label: string, value: unknown) =>
  console.log(`[leczenie] ${label}: ${JSON.stringify(value)}`);

const brokenRibs = {
  id: 'injury.body-zlamane-zebra',
  name: 'Złamane żebra',
  effect: 'Otrzymujesz status Poważnie Ranny.',
  quickFix: 'Ratownictwo medyczne PT 13',
  treatment: 'Ratownictwo medyczne PT 15 lub Chirurgia PT 13',
  assigned: true,
};

test.describe.serial('Klinika — płatne leczenie (66h2)', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let ola: Actor;
  let doctorCentre = { x: 0, y: 0 };

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'klinika-weterynaryjna' }),
      'scene:from-template',
    );
    const doctor = tokenRow('Doktor Wróbel');
    doctorCentre = { x: doctor.x + G / 2, y: doctor.y + G / 2 };
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId: created.sceneId,
        name: 'Iskra',
        x: doctor.x + G,
        y: doctor.y,
        ownerId: userId('Ola'),
        characterId: characterId('Iskra'),
      }),
      'token:create (Iskra)',
    );
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Iskra'),
        patch: {
          data: { hpCurrent: 10, criticalInjuries: [brokenRibs], recovery: { stabilized: false } },
        },
      }),
      'character:update (Iskra ranna)',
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

  test('1. gracz: menu Doktor ma „🩺 Leczenie…”, okno z ofertą', async () => {
    const page = ola.page;
    await centreCamera(page, doctorCentre);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}1-gracz-gabinet.png` });
    await clickOnMap(page, doctorCentre, 'right');
    await expect(page.locator('.context-menu')).toBeVisible();
    log('menu', await page.locator('.context-menu').innerText());
    await page.screenshot({ path: `${SHOTS}2-gracz-menu.png` });
    await page.getByRole('button', { name: /Leczenie/ }).click();
    const window = page.locator('.clinic-window');
    await expect(window).toBeVisible();
    await expect(window.getByText('Złamane żebra')).toBeVisible();
    log('okno', await window.innerText());
    await page.screenshot({ path: `${SHOTS}3-gracz-okno.png` });
    const pay = window.getByRole('button', { name: /Zapłać i lecz/ });
    log('cena całości', await pay.innerText());
    // Odznaczona operacja — zostaje tańsze Ustabilizowanie.
    await window.getByRole('checkbox').nth(1).uncheck();
    log('cena bez żeber', await pay.innerText());
    await window.getByRole('checkbox').nth(1).check();
    await window.getByLabel(/Nocleg/).check();
    log('cena z nocą', await pay.innerText());
    await page.screenshot({ path: `${SHOTS}4-gracz-okno-noc.png` });
  });

  test('2. gracz płaci: Testy z karty Doktor, rachunek, noc', async () => {
    const page = ola.page;
    const iskraId = characterId('Iskra');
    const before = cardById(iskraId);
    scriptDice([6, 6]);
    const mark = lastMessageId();
    await page
      .locator('.clinic-window')
      .getByRole('button', { name: /Zapłać i lecz/ })
      .click();
    await expect.poll(() => cardById(iskraId).eddies, { timeout: 20_000 }).toBeLessThan(700);
    await page.waitForTimeout(12000);
    expect(pendingDice()).toBe('');
    const after = cardById(iskraId);
    log('Iskra przed / po', {
      hp: [before.hpCurrent, after.hpCurrent],
      ed: [before.eddies, after.eddies],
      rany: after.criticalInjuries.map((row) => row.name),
      stabilized: after.recovery.stabilized,
    });
    const doctorCard = cardById(tokenRow('Doktor Wróbel').characterId);
    log('Doktor ed', doctorCard.eddies);
    const lines = query<{ kind: string; text: string }>(
      'SELECT kind, text FROM ChatMessage WHERE id > ? ORDER BY id',
      mark,
    );
    log('czat', lines);
    await page.screenshot({ path: `${SHOTS}5-gracz-po-wizycie.png` });
    expect(after.criticalInjuries).toEqual([]);
    expect(after.recovery.stabilized).toBe(true);
  });

  test('3. MG: karty na czacie i przełącznik na karcie Doktor', async () => {
    await mg.page.waitForTimeout(1000);
    await mg.page.screenshot({ path: `${SHOTS}6-mg-czat.png` });
    const region = await openSheet(mg, 'Doktor Wróbel');
    await region.locator('.sheet-tab', { hasText: 'Ekwipunek' }).click();
    const toggle = region.getByLabel('Przyjmuje pacjentów');
    await toggle.scrollIntoViewIfNeeded();
    await expect(toggle).toBeChecked();
    await mg.page.screenshot({ path: `${SHOTS}7-mg-karta-doktor.png` });
    await toggle.uncheck();
    // Gracz: menu bez „Leczenie” po zamknięciu kliniki.
    const page = ola.page;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    await clickOnMap(page, doctorCentre, 'right');
    await expect(page.locator('.context-menu')).toBeVisible();
    await expect(page.getByRole('button', { name: /Leczenie/ })).toHaveCount(0);
    await expect(page.locator('.clinic-window')).toContainText('nie przyjmuje');
    await page.screenshot({ path: `${SHOTS}8-gracz-zamknieta.png` });
  });
});
