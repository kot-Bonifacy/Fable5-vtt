import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { query, queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { lastMessageId } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Scena przykładowa „Zakład ripperdoca” (etap 66j) na punkcie `po-T6`: sklep
 * Doktora Kostki ze wzorca sprzedaje chrom do poziomu 3 (Wojskowe) — bez
 * ustawiania czegokolwiek przez MG, w przeciwieństwie do t77, gdzie półkę
 * Wróbel trzeba otworzyć gniazdem MG.
 *
 * MG zakłada scenę z „Przykładowych”, Kowal (Marek) staje przed Kostką,
 * otwiera „🦾 Cyborgizacje…” → „Z półki” i kupuje Wampirki (poziom 3) z
 * operacją w cenie. Test montażu i Utrata Człowieczeństwa idą z serwera,
 * cena katalogowa ląduje na karcie Kostki.
 */

const SCENE = 'Zakład ripperdoca';
const DOCTOR = 'Doktor Kostka';
const G = 64;
/** Wampirki: 500 ed podręcznika × 10 × 100% sklepu — operacja w cenie. */
const FANGS_PRICE = 5000;

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

type Row = { id: string; name: string; compendiumId?: string; bodySlot?: string };
type Card = { eddies: number; humanityCurrent: number; cyberware: Row[]; gear: Row[] };

const tokenRow = (name: string) =>
  queryOne<{ id: string; characterId: string; x: number; y: number }>(
    'SELECT t.id, t.characterId, t.x, t.y FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;
const cardOf = (id: string) =>
  JSON.parse(
    queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', id)!.data,
  ) as Card;
const kowal = () => cardOf(characterId('Kowal'));
const doctor = () => cardOf(tokenRow(DOCTOR).characterId);
const fangs = () => kowal().cyberware.filter((row) => row.compendiumId === 'cyberware.wampirki');
const centreOf = (name: string) => {
  const token = tokenRow(name);
  return { x: token.x + G / 2, y: token.y + G / 2 };
};

async function openClinic(actor: Actor): Promise<Locator> {
  const page = actor.page;
  await page.keyboard.press('Escape');
  await centreCamera(page, centreOf(DOCTOR));
  await page.waitForTimeout(500);
  await clickOnMap(page, centreOf(DOCTOR), 'right');
  await expect(page.locator('.context-menu')).toBeVisible();
  await page
    .locator('.context-menu')
    .getByRole('button', { name: /Cyborgizacje…/ })
    .click();
  const window = page.getByRole('region', { name: `Cyborgizacje: ${DOCTOR}` });
  await expect(window).toBeVisible();
  return window;
}

const names = async (window: Locator) =>
  (await window.locator('.chrome-clinic-name').allTextContents()).map((t) => t.trim());

test.describe.serial('t77b zakład ripperdoca — chrom z półki Kostki @szybkie', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let marek: Actor;

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'zaklad-ripperdoca' }),
      'scene:from-template',
    );
    const kostka = tokenRow(DOCTOR);
    // Kostka siedzi w fotelu za ladą pół kratki poza siatką (x 17,5 kratki), więc
    // stoi na kolumnach 17 i 18. Kowal obchodzi ladę od zachodu i staje na
    // kolumnie 16 — 2 m, na wyciągnięcie ręki, a figury się nie nakrywają.
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId: created.sceneId,
        name: 'Kowal',
        x: kostka.x - 1.5 * G,
        y: kostka.y,
        ownerId: userId('Marek'),
        characterId: characterId('Kowal'),
      }),
      'token:create (Kowal)',
    );
    dataOf(
      await emitAck(gm, 'economy:adjust', { characterId: characterId('Kowal'), balance: 30_000 }),
      'economy:adjust',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId: created.sceneId }), 'scene:activate');
    const seated = await seat(cast, ['Marek'], SCENE);
    mg = seated.mg;
    [marek] = seated.players as [Actor];
    for (const actor of [mg, marek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('Kostka ze wzorca: otwarty sklep z chromem do poziomu 3', () => {
    const shop = queryOne<{ sign: string; open: number; priceMul: number; assortment: string }>(
      'SELECT sign, open, priceMul, assortment FROM Merchant WHERE characterId = ?',
      tokenRow(DOCTOR).characterId,
    );
    expect(shop).toMatchObject({ sign: 'Kostka — chrom z demobilu', open: 1, priceMul: 100 });
    expect(JSON.parse(shop!.assortment)).toEqual({ base: 0, categories: { cyberware: 3 } });
  });

  test('półka: Wojskowe są, poziomu 4 nie ma; Wampirki kupione i wszczepione', async () => {
    const window = await openClinic(marek);
    await window.getByRole('tab', { name: /^Z półki/ }).click();
    const shelf = await names(window);
    test.info().annotations.push({ type: 'półka Kostki', description: JSON.stringify(shelf) });
    // Poziom 3 (Wojskowe) z przydziału poziomów.
    for (const present of ['Wampirki', 'Sandevistan', 'Kerenzikov', 'Pancerz podskórny']) {
      expect(shelf, present).toContain(present);
    }
    // Poziom 4 (Cyberwąż z nadpisania, ramownice borgware) na półkę nie wchodzi.
    for (const absent of ['Cyberwąż', 'Implantowana ramownica linearna ß (Beta)']) {
      expect(shelf, absent).not.toContain(absent);
    }

    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Wampir');
    expect(await names(window)).toEqual(['Wampirki']);
    await window.getByRole('option', { name: /^Wampirki/ }).click();
    const before = { kowal: kowal(), doctor: doctor() };
    expect(fangs()).toHaveLength(0);
    const mark = lastMessageId();
    // Test montażu: 9 (dziesiątka wybucha); Utrata Człowieczeństwa 4k6 = 2+3+4+5.
    scriptDice([9, 2, 3, 4, 5]);
    await window.getByRole('button', { name: `Kup i wszczep — 5 000 ed` }).click();
    await expect.poll(() => fangs().length, { timeout: 20_000 }).toBe(1);
    expect(pendingDice()).toBe('');

    const after = kowal();
    expect(after.eddies).toBe(before.kowal.eddies - FANGS_PRICE);
    expect(after.humanityCurrent).toBe(before.kowal.humanityCurrent - 14);
    expect(after.gear.some((row) => row.compendiumId === 'cyberware.wampirki')).toBe(false);
    expect(doctor().eddies, 'zapłata na kartę Kostki').toBe(before.doctor.eddies + FANGS_PRICE);

    const rolls = query<{ text: string; payload: string | null }>(
      'SELECT text, payload FROM ChatMessage WHERE id > ? ORDER BY id',
      mark,
    ).map((row) => ({
      text: row.text,
      actor: row.payload ? (JSON.parse(row.payload) as { actor?: string }).actor : undefined,
    }));
    test.info().annotations.push({ type: 'rzuty', description: JSON.stringify(rolls) });
    const surgery = rolls.find((roll) => roll.text.startsWith('Montaż — Wampirki'));
    expect(surgery?.actor, 'Test montażu z karty Kostki').toBe(DOCTOR);

    await marek.page.screenshot({ path: test.info().outputPath('kostka-po-zabiegu.png') });
    for (const actor of [mg, marek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
