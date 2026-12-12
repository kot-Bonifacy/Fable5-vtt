import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
  G,
  LABOUR,
  PRICE_SCALE,
  bringToDoctor,
  cardOf,
  chromeEntry,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  gearCount,
  lastChatId,
  openClinic,
  rollCardAfter,
  rollCardsAfter,
  rowsOf,
  startFromChromeStart,
  tokenOn,
} from '../../fixtures/chrom.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79c2, konfiguracje **K01–K03 — droga wszczepu** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-01, PRZ-14 macierzy `chrom-macierz.md`). Stan dzisiejszy po bramce MG.
 *
 * Jola („Chrom REK-A”, Firefox) przechodzi trzy drogi, którymi chrom trafia do ciała:
 *
 * - **K01** — Cyberręka kupiona w Kompendium do Wyposażenia, wszczepiona u Doktor
 *   Wróbel z plecaka w **lewą** rękę: robocizna szpitala, Test z karty Wróbel,
 *   karta UC, pieniądze na kartę Doktor, sylwetka z ręką po lewej;
 * - **K02** — półka „Łapa i Chrom”: filtr rodziny, wpisy poziomu 4 nie stoją,
 *   Techskaner „Kup i wszczep” z operacją w cenie katalogowej;
 * - **K03** — Iskra (Ola, Medyk gracza) operuje Cyberoko z plecaka i **oblewa Test**:
 *   wszczep przepada (s. 226), robocizna zostaje zapłacona, Człowieczeństwo nietknięte.
 *
 * MG w Chromium tylko siedzi przy stole (gniazdo stawia figury).
 */

const JOLA = { player: 'Jola', card: 'Chrom REK-A' } as const;
const OLA = { player: 'Ola', card: 'Iskra' } as const;
const ARM = chromeEntry('cyberreka');
const SCANNER = chromeEntry('techskaner');
const EYE = chromeEntry('cyberoko');
/** Test montażu Wróbel: TECH 8 + Chirurgia 8 (przydział 4 w Medycynie) + 9 = 25 — przechodzi i szpital (PT 17). */
const PASS = 9;

test.describe.serial('t79 K01–K03 droga wszczepu: Kompendium, półka, Medyk gracza', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let jola: Actor;
  let ola: Actor;

  const jolaCard = () => cardOf(JOLA.card);

  async function place(name: string, x: number, y: number): Promise<void> {
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: tokenOn(name).id, x, y, final: true }),
      `token:move ${name}`,
    );
    await expect
      .poll(() => Math.abs(tokenOn(name).x - x) <= G / 2 && Math.abs(tokenOn(name).y - y) <= G / 2)
      .toBe(true);
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, JOLA.card);
    const seated = await seat(cast, [JOLA.player, OLA.player], CHROME_SCENE);
    mg = seated.mg;
    [jola, ola] = seated.players as [Actor, Actor];
    for (const actor of [mg, jola, ola]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K01 Kompendium: Cyberręka do Wyposażenia za cenę katalogową × 10, bez montażu', async () => {
    const before = jolaCard();
    const card = await compendiumEntry(jola, ARM.name);
    await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--ok/);
    await card
      .getByRole('button', { name: `Kup do Wyposażenia — ${edLabel(ARM.cost * PRICE_SCALE)}` })
      .click();
    await expect.poll(() => gearCount(jolaCard(), ARM.id)).toBe(1);
    const after = jolaCard();
    expect(after.eddies).toBe(before.eddies - ARM.cost * PRICE_SCALE);
    expect(rowsOf(after, 'cyberreka')).toHaveLength(0);
  });

  test('K01 PRZ-01 Wróbel wszczepia Cyberrękę z plecaka w lewą rękę — Test z jej karty, UC, robocizna szpitala', async () => {
    const before = { jola: jolaCard(), doctor: cardOf(DOCTOR) };
    const window = await openClinic(jola);
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, ARM.name).click();
    await expect(window.locator('.chrome-clinic-test')).toHaveText('Test Medyka PT 17');
    const place = window.getByRole('combobox', { name: 'Miejsce' });
    // Pusta sylwetka: obie ręce wolne, pierwsza wolna (prawa) wybrana sama.
    expect((await place.locator('option').allTextContents()).map((text) => text.trim())).toEqual([
      'Prawa cyberręka',
      'Lewa cyberręka',
    ]);
    await place.selectOption({ label: 'Lewa cyberręka' });
    const since = lastChatId();
    scriptDice([PASS, 3, 4]);
    await window.getByRole('button', { name: `Wszczep — ${edLabel(LABOUR.hospital)}` }).click();
    await expect.poll(() => rowsOf(jolaCard(), 'cyberreka').length, { timeout: 20_000 }).toBe(1);
    expect(pendingDice()).toBe('');
    const after = jolaCard();
    expect(rowsOf(after, 'cyberreka')[0]!.bodySlot).toBe('armLeft');
    expect(gearCount(after, ARM.id)).toBe(0);
    expect(after.eddies).toBe(before.jola.eddies - LABOUR.hospital);
    expect(after.humanityCurrent).toBe(before.jola.humanityCurrent - 7);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + LABOUR.hospital);

    const surgery = await rollCardAfter(since, `Montaż — ${ARM.name}`);
    expect(surgery.actor).toBe(DOCTOR);
    expect(surgery.outcome?.label).toBe('Operacja udana');
    const loss = await rollCardAfter(since, `Utrata Człowieczeństwa — ${ARM.name}`);
    expect(loss.actor).toBe(JOLA.card);
    expect(loss.outcome?.label).toBe('−7 Człowieczeństwa');
    await closeClinic(jola.page);

    // Sylwetka: ręka stoi po lewej, prawe okno puste.
    const sheet = await openSheet(jola, JOLA.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await expect(sheet.locator('[data-cw-window="armLeft"] .cw-chip--base')).toHaveAccessibleName(
      'Cyberręka — Lewa cyberręka, cyborgizacja podstawowa',
      {
        timeout: 20_000,
      },
    );
    await expect(sheet.locator('[data-cw-window="armRight"]')).toHaveClass(/cw-window--empty/);
    await closeSheet(jola.page);
  });

  test('K02 półka: filtr rodziny, bez poziomu 4, Techskaner „Kup i wszczep” z operacją w cenie', async () => {
    const window = await openClinic(jola);
    await clinicTab(window, 'Z półki').click();
    const shelf = (await window.locator('.chrome-clinic-name').allTextContents()).map((t) =>
      t.trim(),
    );
    test.info().annotations.push({ type: 'półka', description: `${shelf.length} pozycji` });
    for (const absent of ['Cyberwąż', 'Implantowana ramownica linearna ß (Beta)']) {
      expect(shelf, absent).not.toContain(absent);
    }
    expect(shelf).toContain(SCANNER.name);

    // Filtr rodziny zostawia same kończyny.
    await window
      .getByRole('combobox', { name: 'Rodzina' })
      .selectOption({ label: 'Cyberkończyny' });
    const limbs = (await window.locator('.chrome-clinic-name').allTextContents()).map((t) =>
      t.trim(),
    );
    expect(limbs).toContain(SCANNER.name);
    expect(limbs).not.toContain(EYE.name);
    expect(limbs.length).toBeLessThan(shelf.length);

    await clinicItem(window, SCANNER.name).first().click();
    // Jedyna cyberręka jest po lewej — prawa „nie wejdzie”, lewa wybrana sama.
    const place = window.getByRole('combobox', { name: 'Miejsce' });
    await expect(place).toHaveValue('armLeft');
    expect((await place.locator('option').allTextContents()).map((text) => text.trim())).toEqual([
      'Prawa cyberręka — nie wejdzie',
      'Lewa cyberręka (4/4 wolne)',
    ]);
    // `toBeDisabled()` na `<option>` w Firefoksie mówi „enabled” — czytamy atrybut.
    await expect(place.locator('option[value="armRight"]')).toHaveAttribute('disabled', '');
    const before = { jola: jolaCard(), doctor: cardOf(DOCTOR) };
    const price = SCANNER.cost * PRICE_SCALE;
    const since = lastChatId();
    scriptDice([PASS, 1, 2]);
    await window.getByRole('button', { name: `Kup i wszczep — ${edLabel(price)}` }).click();
    await expect.poll(() => rowsOf(jolaCard(), 'techskaner').length, { timeout: 20_000 }).toBe(1);
    expect(pendingDice()).toBe('');
    const after = jolaCard();
    expect(rowsOf(after, 'techskaner')[0]!.bodySlot).toBe('armLeft');
    // Cena półki obejmuje operację — bez osobnej robocizny.
    expect(after.eddies).toBe(before.jola.eddies - price);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + price);
    expect(after.humanityCurrent).toBe(before.jola.humanityCurrent - 3);
    expect((await rollCardAfter(since, `Montaż — ${SCANNER.name}`)).actor).toBe(DOCTOR);
    await closeClinic(jola.page);
  });

  test('K03 PRZ-01 Iskra (Ola) oblewa Test montażu: Cyberoko przepada, robocizna zapłacona, bez UC', async () => {
    // Iskra trzy kratki pod Doktor, Jola obok niej — poza ręką Wróbel.
    const doctor = tokenOn(DOCTOR);
    await place(OLA.card, doctor.x + G, doctor.y + 3 * G);
    await place(JOLA.card, doctor.x + 2 * G, doctor.y + 3 * G);

    const card = await compendiumEntry(jola, EYE.name);
    await card
      .getByRole('button', { name: `Kup do Wyposażenia — ${edLabel(EYE.cost * PRICE_SCALE)}` })
      .click();
    await expect.poll(() => gearCount(jolaCard(), EYE.id)).toBe(1);

    const before = { jola: jolaCard(), iskra: cardOf(OLA.card) };
    const window = await openClinic(jola, OLA.card);
    await expect(clinicTab(window, 'Z półki')).toBeDisabled();
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, EYE.name).click();
    await window
      .getByRole('combobox', { name: 'Miejsce' })
      .selectOption({ label: 'Prawe cyberoko' });
    await window.getByRole('button', { name: `Poproś Medyka — ${edLabel(LABOUR.clinic)}` }).click();
    await expect(window.locator('.chrome-clinic-pending')).toBeVisible();
    expect(jolaCard().eddies).toBe(before.jola.eddies);
    await closeClinic(jola.page);

    await ola.page.getByRole('button', { name: 'Czat', exact: true }).click();
    const request = ola.page.getByTestId('surgery-request').last();
    await expect(request).toContainText(`${JOLA.card} → ${OLA.card}: ${EYE.name}`);
    const since = lastChatId();
    // Jedynka na k10: krytyczna porażka odejmuje drugą kość (s. 130) — Test przepada.
    scriptDice([1, 9]);
    await request.getByRole('button', { name: 'Operuję' }).click();
    const surgery = await rollCardAfter(since, `Montaż — ${EYE.name}`);
    expect(pendingDice()).toBe('');
    test.info().annotations.push({ type: 'Test Iskry', description: JSON.stringify(surgery) });
    expect(surgery.actor).toBe(OLA.card);
    expect(surgery.outcome?.success).toBe(false);
    expect(surgery.outcome?.label).toBe('Wszczep zniszczony');
    await expect(request.locator('.chat-inventory-badge--failed')).toBeVisible({ timeout: 20_000 });

    await expect.poll(() => jolaCard().eddies).toBe(before.jola.eddies - LABOUR.clinic);
    const after = jolaCard();
    expect(gearCount(after, EYE.id), 'wszczep zszedł z plecaka').toBe(0);
    expect(rowsOf(after, 'cyberoko'), 'i nie wszedł do ciała').toHaveLength(0);
    expect(after.humanityCurrent, 'bez Utraty Człowieczeństwa').toBe(before.jola.humanityCurrent);
    expect(cardOf(OLA.card).eddies, 'robocizna na kartę Iskry').toBe(
      before.iskra.eddies + LABOUR.clinic,
    );
    expect(
      rollCardsAfter(since).some((roll) =>
        (roll.title ?? roll.text).startsWith('Utrata Człowieczeństwa'),
      ),
    ).toBe(false);

    for (const actor of [mg, jola, ola]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
