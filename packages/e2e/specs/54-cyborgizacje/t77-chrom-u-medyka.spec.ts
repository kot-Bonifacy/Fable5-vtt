import type { Locator, Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { openDoctorShelf } from '../../fixtures/chrom.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { query, queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, lastMessageId, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 77 „Chrom u Medyka” na punkcie `po-T6`: wszczepia się tylko u Medyka
 * z Chirurgią, stojąc obok jego figury (decyzje MG z 03–04.12.2026).
 *
 * MG zakłada „Klinikę weterynaryjną” ze wzorca — Doktor Wróbel (Medyk R8) ma
 * przy karcie sklep „Łapa i Chrom” z półką chromu do poziomu 3 (77d). Kowal
 * (Marek, Firefox) stoi przy niej, Iskra (Ola, Firefox, Medyk z Chirurgią 2
 * po T6a) dwie kratki dalej:
 *
 * - Marek kupuje Cyberoko w Kompendium („Kup do Wyposażenia”), a Wróbel wszczepia
 *   je z plecaka w lewe oko bez dopłaty (MG 13.12) — Test z jej karty, Utrata
 *   Człowieczeństwa, pieniądze na jej kartę;
 * - półka: szukanie, wszczep poziomu 4 nie stoi, Biomonitor z operacją w cenie;
 * - „Wyjmij u Medyka…” z panelu szczegółów — Cyberoko wraca do Wyposażenia;
 * - terapia Człowieczeństwa z Testem Technologii Medycznej Wróbel;
 * - z daleka: okno każe podejść, serwer odmawia, `character:cyberware` gracza też;
 * - Medyk gracza: Marek przy Iskrze prosi o Cyberoko z plecaka, Ola „Operuję”;
 * - etap 78b: Cyberdek bez cyberręki — ostrzeżenie przed zapłatą i „Kup mimo to”,
 *   odsyłacz do Cyberręki, a z Cyberręką w plecaku Cyberdek „pasuje”.
 */

const SCENE = 'Klinika weterynaryjna';
const DOCTOR = 'Doktor Wróbel';
const G = 64;
/** Robocizna Kliniki s. 375 × cennik domowy (`CYBERWARE_INSTALL_COST.clinic`). */
const CLINIC_LABOUR = 5000;
/** Cyberoko w Kompendium: 100 ed podręcznika × 10. */
const EYE_PRICE = 1000;
/** Biomonitor na półce: 100 ed podręcznika × 10 × 100% sklepu. */
const BIOMONITOR_PRICE = 1000;
/** Zwykła terapia Człowieczeństwa: 500 ed × 2 (cennik domowy). */
const THERAPY_PRICE = 1000;
/** Cyberdek i Cyberręka w Kompendium: po 500 ed podręcznika × 10. */
const DECK_PRICE = 5000;
const ARM_PRICE = 5000;

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

type Row = { id: string; name: string; compendiumId?: string; bodySlot?: string; qty?: number };
type Card = {
  eddies: number;
  humanityCurrent: number;
  cyberware: Row[];
  gear: Row[];
};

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
const iskra = () => cardOf(characterId('Iskra'));
const doctor = () => cardOf(tokenRow(DOCTOR).characterId);
const eyesIn = (rows: Row[]) => rows.filter((row) => row.compendiumId === 'cyberware.cyberoko');
const gearEyes = () => eyesIn(kowal().gear).reduce((sum, row) => sum + (row.qty ?? 1), 0);
const centreOf = (name: string) => {
  const token = tokenRow(name);
  return { x: token.x + G / 2, y: token.y + G / 2 };
};

/** Karty rzutu po `mark`: kto rzucał i z czym (payload karty czatu). */
function rollsAfter(mark: number): { text: string; actor?: string; total?: number }[] {
  return query<{ text: string; payload: string | null }>(
    'SELECT text, payload FROM ChatMessage WHERE id > ? ORDER BY id',
    mark,
  ).map((row) => {
    let payload: { actor?: string; total?: number } = {};
    try {
      payload = row.payload ? (JSON.parse(row.payload) as typeof payload) : {};
    } catch {
      // Wiersz bez JSON-u (notka) — bez aktora.
    }
    return { text: row.text, actor: payload.actor, total: payload.total };
  });
}

/** Menu figury gracza → „🦾 Cyborgizacje…” → okno tego Medyka. */
async function openClinic(actor: Actor, surgeon: string): Promise<Locator> {
  const page = actor.page;
  await page.keyboard.press('Escape');
  await centreCamera(page, centreOf(surgeon));
  await page.waitForTimeout(500);
  await clickOnMap(page, centreOf(surgeon), 'right');
  await expect(page.locator('.context-menu')).toBeVisible();
  await page
    .locator('.context-menu')
    .getByRole('button', { name: /Cyborgizacje…/ })
    .click();
  const window = page.getByRole('region', { name: `Cyborgizacje: ${surgeon}` });
  await expect(window).toBeVisible();
  return window;
}

const tab = (window: Locator, label: string) =>
  window.getByRole('tab', { name: new RegExp(`^${label}`) });
const item = (window: Locator, name: string) =>
  window.getByRole('option', { name: new RegExp(`^${name}`) });
const names = async (window: Locator) =>
  (await window.locator('.chrome-clinic-name').allTextContents()).map((t) => t.trim());

async function closeClinic(page: Page) {
  const close = page.getByRole('button', { name: 'Zamknij cyborgizacje' });
  if (await close.isVisible().catch(() => false)) await close.click();
}

test.describe.serial('t77 chrom u Medyka @szybkie', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;
  let doctorAt = { x: 0, y: 0 };

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'klinika-weterynaryjna' }),
      'scene:from-template',
    );
    const wrobel = tokenRow(DOCTOR);
    doctorAt = { x: wrobel.x, y: wrobel.y };
    await openDoctorShelf(gm, wrobel.characterId);
    // Kowal tuż obok Doktor, Iskra dwie kratki pod Kowalem — poza ręką obojga.
    for (const [name, player, x, y] of [
      ['Kowal', 'Marek', wrobel.x + G, wrobel.y],
      ['Iskra', 'Ola', wrobel.x + G, wrobel.y + 2 * G],
    ] as const) {
      dataOf(
        await emitAck(gm, 'token:create', {
          sceneId: created.sceneId,
          name,
          x,
          y,
          ownerId: userId(player),
          characterId: characterId(name),
        }),
        `token:create (${name})`,
      );
    }
    dataOf(
      await emitAck(gm, 'economy:adjust', { characterId: characterId('Kowal'), balance: 30_000 }),
      'economy:adjust',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId: created.sceneId }), 'scene:activate');
    const seated = await seat(cast, ['Marek', 'Ola'], SCENE);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
    for (const actor of [mg, marek, ola]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('Wróbel ze wzorca: sklep „Łapa i Chrom” z półką chromu do poziomu 3', () => {
    const shop = queryOne<{ sign: string; priceMul: number; assortment: string }>(
      'SELECT sign, priceMul, assortment FROM Merchant WHERE characterId = ?',
      tokenRow(DOCTOR).characterId,
    );
    expect(shop).toMatchObject({ sign: 'Łapa i Chrom — chrom po godzinach', priceMul: 100 });
    expect(JSON.parse(shop!.assortment)).toEqual({ base: 0, categories: { cyberware: 3 } });
  });

  test('Marek kupuje Cyberoko w Kompendium — do Wyposażenia, bez „Zainstaluj”', async () => {
    const before = kowal();
    const card = await compendiumEntry(marek, 'Cyberoko');
    await expect(card.getByRole('button', { name: /^Zainstaluj/ })).toHaveCount(0);
    await expect(card).toContainText('Wszczepia Medyk z Chirurgią — podejdź do jego figury.');
    await card.getByRole('button', { name: `Kup do Wyposażenia — 1 000 ed` }).click();
    await expect.poll(gearEyes).toBe(1);
    expect(kowal().eddies).toBe(before.eddies - EYE_PRICE);
    expect(eyesIn(kowal().cyberware)).toHaveLength(eyesIn(before.cyberware).length);
  });

  test('Wróbel wszczepia Cyberoko z plecaka w lewe oko — Test z jej karty, operacja w cenie zakupu', async () => {
    const before = { kowal: kowal(), doctor: doctor() };
    const window = await openClinic(marek, DOCTOR);
    await tab(window, 'Z plecaka').click();
    await item(window, 'Cyberoko').click();
    await expect(window.locator('.chrome-clinic-test')).toHaveText('Test Medyka PT 15');
    await window
      .getByRole('combobox', { name: 'Miejsce' })
      .selectOption({ label: 'Lewe cyberoko' });
    const mark = lastMessageId();
    // Test montażu: 9 (dziesiątka wybucha), potem 2k6 Utraty Człowieczeństwa = 3 + 4.
    scriptDice([9, 3, 4]);
    await window.getByRole('button', { name: 'Wszczep — bez dopłaty' }).click();
    await expect
      .poll(() => eyesIn(kowal().cyberware).find((row) => row.bodySlot === 'eyeLeft'), {
        timeout: 20_000,
      })
      .toBeDefined();
    expect(pendingDice()).toBe('');
    const after = kowal();
    expect(after.eddies).toBe(before.kowal.eddies);
    expect(after.humanityCurrent).toBe(before.kowal.humanityCurrent - 7);
    expect(gearEyes()).toBe(0);
    expect(doctor().eddies, 'montaż opłacony w cenie — Doktor nic nie bierze').toBe(
      before.doctor.eddies,
    );
    const rolls = rollsAfter(mark);
    test.info().annotations.push({ type: 'rzuty', description: JSON.stringify(rolls) });
    const surgery = rolls.find((roll) => roll.text.startsWith('Montaż — Cyberoko'));
    expect(surgery?.actor, 'Test montażu z karty Doktor').toBe(DOCTOR);
  });

  test('półka: szukanie, bez chromu poziomu 4, Biomonitor z operacją w cenie', async () => {
    const window = await openClinic(marek, DOCTOR);
    await tab(window, 'Z półki').click();
    const shelf = await names(window);
    test.info().annotations.push({ type: 'półka', description: JSON.stringify(shelf) });
    expect(shelf).toContain('Wampirki');
    // Poziom 4 (Cyberwąż z nadpisania, ramownice borgware) na półkę nie wchodzi.
    for (const absent of ['Cyberwąż', 'Implantowana ramownica linearna ß (Beta)']) {
      expect(shelf, absent).not.toContain(absent);
    }
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Biomon');
    expect(await names(window)).toEqual(['Biomonitor']);
    await item(window, 'Biomonitor').click();
    const before = { kowal: kowal(), doctor: doctor() };
    scriptDice([9]);
    await window.getByRole('button', { name: 'Kup i wszczep — 1 000 ed' }).click();
    await expect
      .poll(() => kowal().cyberware.some((row) => row.compendiumId === 'cyberware.biomonitor'), {
        timeout: 20_000,
      })
      .toBe(true);
    expect(pendingDice()).toBe('');
    expect(kowal().eddies).toBe(before.kowal.eddies - BIOMONITOR_PRICE);
    expect(doctor().eddies).toBe(before.doctor.eddies + BIOMONITOR_PRICE);
    await closeClinic(marek.page);
  });

  test('„Wyjmij u Medyka…” z panelu szczegółów: Cyberoko wraca do Wyposażenia za robociznę', async () => {
    const sheet = await openSheet(marek, 'Kowal');
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await sheet
      .locator('[data-cw-window="eyeLeft"]')
      .getByRole('button', { name: /^Cyberoko — Lewe cyberoko/ })
      .click();
    const details = sheet.getByRole('region', { name: 'Szczegóły: Cyberoko' });
    await expect(details.getByRole('button', { name: 'Usuń wszczep' })).toHaveCount(0);
    await details.getByRole('button', { name: 'Wyjmij u Medyka…' }).click();
    const window = marek.page.getByRole('region', { name: `Cyborgizacje: ${DOCTOR}` });
    await expect(window).toBeVisible();
    await expect(tab(window, 'Wyjęcie')).toHaveAttribute('aria-selected', 'true');
    await expect(window.locator('.chrome-clinic-test')).toHaveText('bez Testu');
    const before = { kowal: kowal(), doctor: doctor() };
    const mark = lastMessageId();
    await window.getByRole('button', { name: 'Wyjmij — 5 000 ed' }).click();
    await expect
      .poll(() => eyesIn(kowal().cyberware).some((row) => row.bodySlot === 'eyeLeft'))
      .toBe(false);
    expect(gearEyes()).toBe(1);
    expect(kowal().eddies).toBe(before.kowal.eddies - CLINIC_LABOUR);
    expect(doctor().eddies).toBe(before.doctor.eddies + CLINIC_LABOUR);
    expect(rollsAfter(mark).filter((roll) => roll.text.startsWith('Montaż'))).toEqual([]);
    await closeClinic(marek.page);
    // Karta zasłania gabinet — następne menu figury idzie przez mapę.
    await closeSheet(marek.page);
  });

  test('terapia Człowieczeństwa: Test Technologii Medycznej Wróbel, 2k6 wraca', async () => {
    const window = await openClinic(marek, DOCTOR);
    await tab(window, 'Terapia').click();
    await item(window, 'Zwykła utrata Człowieczeństwa').click();
    await expect(window.locator('.chrome-clinic-test')).toHaveText('Test Medyka PT 15');
    const before = { kowal: kowal(), doctor: doctor() };
    const mark = lastMessageId();
    scriptDice([9, 2, 3]);
    await window.getByRole('button', { name: 'Terapia — 1 000 ed' }).click();
    await expect
      .poll(() => kowal().eddies, { timeout: 20_000 })
      .toBe(before.kowal.eddies - THERAPY_PRICE);
    await expect.poll(() => kowal().humanityCurrent).toBe(before.kowal.humanityCurrent + 5);
    expect(pendingDice()).toBe('');
    expect(doctor().eddies).toBe(before.doctor.eddies + THERAPY_PRICE);
    const rolls = rollsAfter(mark);
    test.info().annotations.push({ type: 'rzuty terapii', description: JSON.stringify(rolls) });
    expect(rolls.some((roll) => roll.actor === DOCTOR)).toBe(true);
    await closeClinic(marek.page);
  });

  test('z daleka: bez zaznaczenia nikt nie idzie, serwer odmawia, gracz nie montuje sam', async () => {
    const kowalToken = queryOne<{ id: string }>(
      'SELECT t.id FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
      SCENE,
      'Kowal',
    )!;
    // Trzy kratki w dół — 6 m od Doktor, przy Iskrze.
    dataOf(
      await emitAck(gm, 'token:move', {
        tokenId: kowalToken.id,
        x: doctorAt.x + G,
        y: doctorAt.y + 3 * G,
        final: true,
      }),
      'token:move (Kowal daleko)',
    );
    await expect.poll(() => tokenRow('Kowal').y).toBe(doctorAt.y + 3 * G);
    // „Podejdź sam” (20.12.2026): z daleka podchodzi tylko zaznaczona postać.
    // Bez zaznaczenia gracz dostaje notkę, a okno się nie otwiera.
    const page = marek.page;
    // Klient Marka musi już mieć Kowala w nowym miejscu.
    await expect
      .poll(async () => {
        const tokens = (await marek.store<{ tokens: Record<string, { y: number }> }>('token'))
          ?.tokens;
        return tokens?.[kowalToken.id]?.y;
      })
      .toBe(doctorAt.y + 3 * G);
    await page.keyboard.press('Escape');
    await centreCamera(page, centreOf(DOCTOR));
    await page.waitForTimeout(500);
    await clickOnMap(page, centreOf(DOCTOR), 'right');
    await page
      .locator('.context-menu')
      .getByRole('button', { name: /Cyborgizacje…/ })
      .click();
    await expect(page.getByText('Zaznacz postać, która ma tam podejść.')).toBeVisible();
    await expect(page.getByRole('region', { name: `Cyborgizacje: ${DOCTOR}` })).toHaveCount(0);
    expect(tokenRow('Kowal').y).toBe(doctorAt.y + 3 * G);
    await closeNotices(page);

    const socket = await marek.socket();
    const payload = { surgeonTokenId: tokenRow(DOCTOR).id, characterId: characterId('Kowal') };
    expect(await emitAck(socket, 'chrome:offer', payload)).toEqual({
      ok: false,
      error: 'CHROME_OUT_OF_REACH',
    });
    expect(
      await emitAck(socket, 'chrome:operate', {
        ...payload,
        itemId: 'gear:cyberware.cyberoko',
        bodySlot: 'eyeLeft',
        expectPrice: CLINIC_LABOUR,
      }),
    ).toEqual({ ok: false, error: 'CHROME_OUT_OF_REACH' });
    expect(
      await emitAck(socket, 'character:cyberware', {
        characterId: characterId('Kowal'),
        action: 'install',
        entryId: 'cyberware.cyberoko',
        payment: 'installOnly',
        bodySlot: 'eyeLeft',
      }),
    ).toEqual({ ok: false, error: 'CHROME_AT_MEDTECH' });
    expect(gearEyes()).toBe(1);
  });

  test('Medyk gracza: Marek prosi Iskrę o Cyberoko z plecaka, Ola „Operuję”', async () => {
    const before = { kowal: kowal(), iskra: iskra() };
    const window = await openClinic(marek, 'Iskra');
    // Medyk gracza nie ma półki — tylko plecak, wyjęcie i terapia.
    await expect(tab(window, 'Z półki')).toBeDisabled();
    await tab(window, 'Z plecaka').click();
    await item(window, 'Cyberoko').click();
    await window
      .getByRole('combobox', { name: 'Miejsce' })
      .selectOption({ label: 'Lewe cyberoko' });
    await window.getByRole('button', { name: 'Poproś Medyka — 5 000 ed' }).click();
    await expect(window.locator('.chrome-clinic-pending')).toBeVisible();
    // Prośba to nie zabieg — nikt jeszcze nie zapłacił.
    expect(kowal().eddies).toBe(before.kowal.eddies);
    await closeClinic(marek.page);

    await ola.page.getByRole('button', { name: 'Czat', exact: true }).click();
    const olaCard = ola.page.getByTestId('surgery-request').last();
    await expect(olaCard).toContainText('Kowal → Iskra: Cyberoko');
    await expect(olaCard).toContainText('Cena: 5 000 ed');
    const mark = lastMessageId();
    scriptDice([9, 2, 2]);
    await olaCard.getByRole('button', { name: 'Operuję' }).click();
    await expect
      .poll(() => eyesIn(kowal().cyberware).some((row) => row.bodySlot === 'eyeLeft'), {
        timeout: 20_000,
      })
      .toBe(true);
    expect(pendingDice()).toBe('');
    await expect(olaCard).toContainText('Zoperowane — 5 000 ed', { timeout: 20_000 });
    expect(kowal().eddies).toBe(before.kowal.eddies - CLINIC_LABOUR);
    expect(iskra().eddies, 'robocizna na kartę Iskry').toBe(before.iskra.eddies + CLINIC_LABOUR);
    const surgery = rollsAfter(mark).find((roll) => roll.text.startsWith('Montaż — Cyberoko'));
    expect(surgery?.actor).toBe('Iskra');

    for (const actor of [mg, marek, ola]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });

  test('78b: Cyberdek bez cyberręki — ostrzeżenie i „Kup mimo to”, z Cyberręką w plecaku pasuje', async () => {
    const owned = (id: string, rows: Row[]) =>
      rows.filter((row) => row.compendiumId === id).reduce((sum, row) => sum + (row.qty ?? 1), 0);
    expect(owned('cyberware.cyberreka', kowal().cyberware), 'Kowal bez cyberręki').toBe(0);
    dataOf(
      await emitAck(gm, 'economy:adjust', { characterId: characterId('Kowal'), balance: 30_000 }),
      'economy:adjust',
    );
    await expect.poll(() => kowal().eddies).toBe(30_000);

    // Karta wpisu: „Wymaga” z pól wpisu, dopiski Cyberdeka i werdykt przed zapłatą.
    let card = await compendiumEntry(marek, 'Cyberdek');
    await expect(card.locator('.compendium-stat', { hasText: 'Wymaga' })).toContainText(
      'Cyberręka (podstawa) · 3 gniazda',
    );
    await expect(card.locator('.compendium-stat', { hasText: 'Do tego' })).toContainText(
      'Na montaż przynieś zwykły cyberdek',
    );
    const verdict = card.locator('.compendium-fit');
    await expect(verdict).toHaveClass(/compendium-fit--warn/);
    await expect(verdict).toContainText(
      'Kowal: Nie ma w co tego wszczepić — najpierw kup Cyberrękę (s. 111).',
    );
    // Pierwsze kliknięcie nie kupuje — przycisk zmienia się w „Kup mimo to”.
    await card.getByRole('button', { name: /^Kup do Wyposażenia/ }).click();
    const buyAnyway = card.getByRole('button', { name: /^Kup mimo to/ });
    await expect(buyAnyway).toBeVisible();
    await expect(verdict).toContainText('Kliknij „Kup mimo to”');
    expect(kowal().eddies).toBe(30_000);
    expect(owned('cyberware.cyberdek', kowal().gear)).toBe(0);
    await buyAnyway.click();
    await expect.poll(() => owned('cyberware.cyberdek', kowal().gear)).toBe(1);
    expect(kowal().eddies).toBe(30_000 - DECK_PRICE);
    // Po zakupie przycisk wraca do zwykłego napisu — kolejny zakup znów pyta.
    await expect(card.getByRole('button', { name: /^Kup do Wyposażenia/ })).toBeVisible();

    // Odsyłacz otwiera Cyberrękę; podstawa kupuje się jednym kliknięciem.
    await verdict.getByRole('button', { name: 'Cyberręka →' }).click();
    await expect(card.locator('.compendium-card-name')).toContainText('Cyberręka');
    await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--ok/);
    await card.getByRole('button', { name: /^Kup do Wyposażenia/ }).click();
    await expect.poll(() => owned('cyberware.cyberreka', kowal().gear)).toBe(1);
    expect(kowal().eddies).toBe(30_000 - DECK_PRICE - ARM_PRICE);

    // Etap 84a: z Cyberręką w plecaku, ale bez zwykłego cyberdeku w ekwipunku,
    // Cyberdek ostrzega `missingBuiltIn` (bez „Kup mimo to” — brakuje rzeczy do wbudowania).
    card = await compendiumEntry(marek, 'Cyberdek');
    await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--warn/);
    await expect(card.locator('.compendium-fit')).toContainText(
      'Kowal: Na montaż potrzebujesz jeszcze: cyberdeku',
    );
    await expect(card.getByRole('button', { name: /^Kup do Wyposażenia/ })).toBeVisible();

    // Po dołożeniu zwykłego cyberdeku do Wyposażenia Cyberdek pasuje — bez ostrzeżenia.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            gear: [
              ...kowal().gear,
              {
                id: 't77-deck-builtin',
                name: 'Cyberdek zwykłej jakości',
                notes: '',
                compendiumId: 'gear.cyberdek-zwyklej-jakosci',
                qty: 1,
              },
            ],
          },
        },
      }),
      'character:update (zwykły cyberdek)',
    );
    await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--ok/);
    await expect(card.locator('.compendium-fit')).toContainText(
      'Kowal: Pasuje, gdy Medyk wszczepi z plecaka: Cyberręka.',
    );
    await expect(card.getByRole('button', { name: /^Kup do Wyposażenia/ })).toBeVisible();
    // Lista: znaczek ✓ przy Cyberdeku, podstawa (Cyberręka) bez znaczka.
    await card.getByRole('button', { name: '← Lista' }).click();
    const panel = marek.page.locator('.compendium-panel');
    await panel.getByPlaceholder('Szukaj przedmiotu…').fill('Cyber');
    const rowOf = (name: string) =>
      panel.locator('.compendium-row', {
        has: marek.page.locator('.compendium-row-name', {
          hasText: new RegExp(`^${name}(?:Cyborgizacje)?$`),
        }),
      });
    await expect(rowOf('Cyberdek').locator('.compendium-fit-tag')).toHaveAttribute(
      'aria-label',
      'Pasuje do: Kowal',
    );
    await expect(rowOf('Cyberręka').locator('.compendium-fit-tag')).toHaveCount(0);

    for (const actor of [mg, marek, ola]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
