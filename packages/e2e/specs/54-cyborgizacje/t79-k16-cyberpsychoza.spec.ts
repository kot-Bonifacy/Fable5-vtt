import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  DOCTOR,
  bringToDoctor,
  cardOf,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  lastChatId,
  openClinic,
  rollCardAfter,
  shelfInstall,
  startFromChromeStart,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79c1, konfiguracja **K16 — cyberpsychoza** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-06, PRZ-07, PRZ-10 macierzy `chrom-macierz.md`). Stan dzisiejszy.
 *
 * „Wariat” (Patryk, Firefox) ma EMP 3, więc Człowieczeństwo 30 — trzy progi
 * cyberpsychozy (s. 232) leżą o jeden wszczep od siebie. Patryk kupuje i
 * wszczepia u Doktor Wróbel z półki, kości UC ze skryptu schodzą po kolei przez
 * „Na granicy” (EMP 2), „Dysocjację” (EMP 1), „Cyberpsychozę” (EMP 0) aż do
 * „Ostrej cyberpsychozy” (Człowieczeństwo poniżej zera). Na każdym progu karta
 * (pule przy sylwetce), karta czatu montażu i lista „Postacie” MG mówią to samo,
 * a Test na EMP liczy EMP bieżącą. Na końcu terapia ekstremalna u Wróbel.
 *
 * **Stan dzisiejszy, nie skutek docelowy:** przy „Ostrej cyberpsychozie”
 * podręcznik oddaje postać MG — VTT pokazuje tylko napis, a gracz dalej kupuje
 * i wszczepia sam (krok niżej to zapisuje; pytanie na liście bramki).
 */

const WARIAT = CHROME_EXTRAS.psycho.card;
const PATRYK = CHROME_EXTRAS.psycho.player;
/** Test montażu Wróbel: TECH 8 + Chirurgia 8 (przydział 4 w Medycynie) + 9 = 25 — przechodzi i szpital (PT 17). */
const PASS = 9;
/** Terapia ekstremalna (s. 230): 1000 ed × 2 (cennik domowy). */
const EXTREME_THERAPY = 2_000;

type Pools = { humanity: string; emp: string; psychosis: string };

test.describe.serial('t79 K16 cyberpsychoza: progi s. 232 i terapia', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let patryk: Actor;

  const wariat = () => cardOf(WARIAT);

  /**
   * Pule przy sylwetce (strona „Cyborgizacje” karty) — tekst trzech pól. Karta
   * dochodzi do gracza dopiero po animacji kości UC (pułapka 77d), więc odczyt
   * czeka, aż pola zrównają się z oczekiwanymi.
   */
  async function expectPools(actor: Actor, expected: Partial<Pools>): Promise<void> {
    const sheet = await openSheet(actor, WARIAT);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    const panel = sheet.locator('.cp-chrome-pools');
    await expect(panel).toBeVisible();
    const value = async (label: string) =>
      (
        await panel
          .locator('.cp-pool', { has: actor.page.locator('.cp-label', { hasText: label }) })
          .locator('.cp-pool-value')
          .innerText()
      ).replace(/\s+/g, ' ');
    await expect
      .poll(
        async () => {
          const read: Pools = {
            humanity: await value('Człowieczeństwo'),
            emp: await value('EMP w grze'),
            psychosis: await value('Cyberpsychoza'),
          };
          return Object.fromEntries(
            Object.keys(expected).map((key) => [key, read[key as keyof Pools]]),
          );
        },
        { timeout: 20_000 },
      )
      .toEqual(expected);
    await closeSheet(actor.page);
  }

  /** Znaczek przy wierszu karty na liście „Postacie” MG (`CyberpsychosisChip`). */
  async function gmChip(): Promise<string> {
    await mg.page.getByRole('button', { name: 'Postacie', exact: true }).click();
    const row = mg.page.locator('.side-panel .character-row', {
      has: mg.page.locator('.character-row-name', { hasText: WARIAT }),
    });
    const chip = row.locator('.character-psychosis');
    return (await chip.count()) === 0 ? '' : ((await chip.textContent()) ?? '').trim();
  }

  /** Test na EMP z gniazda MG — rozbicie karty rzutu niesie EMP, którą liczy serwer. */
  async function empCheck(face: number): Promise<{ total: number; emp: number }> {
    const since = lastChatId();
    scriptDice([face]);
    dataOf(
      await emitAck(gm, 'character:roll', {
        characterId: characterId(WARIAT),
        request: { kind: 'stat', statId: 'emp' },
        visibility: 'public',
      }),
      'character:roll emp',
    );
    const card = await rollCardAfter(since, '');
    expect(pendingDice()).toBe('');
    const emp = card.breakdown?.find((row) => row.kind === 'stat')?.value ?? -1;
    return { total: card.total ?? -1, emp };
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, WARIAT);
    const seated = await seat(cast, [PATRYK], CHROME_SCENE);
    mg = seated.mg;
    patryk = seated.players[0]!;
    for (const actor of [mg, patryk]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K16 start: Wariat ma EMP 3 i Człowieczeństwo 30 z 30 — bez zaburzeń, MG bez znaczka', async () => {
    expect(wariat().stats.emp).toBe(3);
    expect(wariat().humanityCurrent).toBe(30);
    await expectPools(patryk, {
      humanity: '30 z 30',
      emp: '3 z 3',
      psychosis: 'Bez zaburzeń',
    });
    await expect.poll(gmChip, { timeout: 20_000 }).toBe('');
  });

  test('K16 PRZ-06 PRZ-07 pierwszy wszczep: UC 9 → 21, EMP 2 „Na granicy” na karcie, czacie i liście MG', async () => {
    const since = lastChatId();
    const row = await shelfInstall(patryk, WARIAT, 'cyberoko', [PASS, 5, 4], 'Prawe cyberoko');
    expect(row.humanityLoss).toBe(9);
    expect(wariat().humanityCurrent).toBe(21);
    const loss = await rollCardAfter(since, 'Utrata Człowieczeństwa — Cyberoko');
    expect(loss.outcome?.detail).toContain('Człowieczeństwo 21 / 28 · EMP 2 · Na granicy');
    await expectPools(patryk, {
      humanity: '21 z 28',
      emp: '2 z 3',
      psychosis: 'Na granicy',
    });
    await expect.poll(gmChip, { timeout: 20_000 }).toBe('EMP 2 · Na granicy');
    // Test na EMP: kość 5 + EMP bieżąca 2, nie bazowa 3 (s. 229).
    expect(await empCheck(5)).toEqual({ total: 7, emp: 2 });
  });

  test('K16 drugi wszczep: UC 11 → 10, EMP 1 „Dysocjacja”', async () => {
    const since = lastChatId();
    await shelfInstall(patryk, WARIAT, 'cyberoko', [PASS, 6, 5], 'Lewe cyberoko');
    expect(wariat().humanityCurrent).toBe(10);
    const loss = await rollCardAfter(since, 'Utrata Człowieczeństwa — Cyberoko');
    expect(loss.outcome?.detail).toContain('EMP 1 · Dysocjacja');
    await expectPools(patryk, { psychosis: 'Dysocjacja' });
    await expect.poll(gmChip, { timeout: 20_000 }).toBe('EMP 1 · Dysocjacja');
    expect(await empCheck(5)).toEqual({ total: 6, emp: 1 });
  });

  test('K16 trzeci wszczep: UC 10 → 0, EMP 0 „Cyberpsychoza”; Test na EMP z zerem', async () => {
    const since = lastChatId();
    await shelfInstall(patryk, WARIAT, 'cyberreka', [PASS, 5, 5], 'Prawa cyberręka');
    expect(wariat().humanityCurrent).toBe(0);
    const loss = await rollCardAfter(since, 'Utrata Człowieczeństwa — Cyberręka');
    expect(loss.outcome?.detail).toContain('EMP 0 · Cyberpsychoza');
    await expectPools(patryk, {
      humanity: '0 z 24',
      emp: '0 z 3',
      psychosis: 'Cyberpsychoza',
    });
    await expect.poll(gmChip, { timeout: 20_000 }).toBe('EMP 0 · Cyberpsychoza');
    expect(await empCheck(5)).toEqual({ total: 5, emp: 0 });
  });

  test('K16 stan dzisiejszy: „Ostra cyberpsychoza” poniżej zera — gracz dalej wszczepia sam', async () => {
    const since = lastChatId();
    await shelfInstall(patryk, WARIAT, 'cybernoga', [PASS, 3], 'Prawa cybernoga');
    expect(wariat().humanityCurrent).toBe(-3);
    const loss = await rollCardAfter(since, 'Utrata Człowieczeństwa — Cybernoga');
    expect(loss.outcome?.detail).toContain('Człowieczeństwo -3 / 22 · EMP 0 · Ostra cyberpsychoza');
    await expectPools(patryk, { psychosis: 'Ostra cyberpsychoza' });
    await expect.poll(gmChip, { timeout: 20_000 }).toBe('EMP 0 · Ostra cyberpsychoza');
    // Podręcznik (s. 232): MG przejmuje postać. VTT: napis i podpowiedź — sterowanie
    // zostaje u gracza (powyższy montaż kliknął Patryk). Pytanie na liście bramki.
    const sheet = await openSheet(patryk, WARIAT);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await expect(sheet.locator('.cp-psychosis--severe')).toHaveAttribute(
      'title',
      /MG przejmuje kontrolę nad Postacią/,
    );
    await closeSheet(patryk.page);
  });

  test('K16 PRZ-10 terapia ekstremalna u Wróbel: Test z jej karty, 4k6 wraca, sufit 22 trzyma', async () => {
    const before = { wariat: wariat(), doctor: cardOf(DOCTOR) };
    const window = await openClinic(patryk);
    await clinicTab(window, 'Terapia').click();
    await clinicItem(window, 'Ekstremalna utrata Człowieczeństwa').click();
    await expect(window.locator('.chrome-clinic-test')).toHaveText('Test Medyka PT 17');
    const since = lastChatId();
    // Test terapii 9 (+ TECH i Technologia Medyczna Wróbel), potem 4k6 = 24.
    scriptDice([PASS, 6, 6, 6, 6]);
    await window.getByRole('button', { name: `Terapia — ${edLabel(EXTREME_THERAPY)}` }).click();
    await expect.poll(() => wariat().humanityCurrent, { timeout: 20_000 }).toBe(21);
    expect(pendingDice()).toBe('');
    expect(wariat().eddies).toBe(before.wariat.eddies - EXTREME_THERAPY);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + EXTREME_THERAPY);
    const test = await rollCardAfter(since, 'Terapia — Ekstremalna');
    expect(test.actor, 'Test terapii z karty Doktor').toBe(DOCTOR);
    expect(test.outcome?.label).toBe('Terapia udana');
    const healed = await rollCardAfter(test.id, 'Terapia — Ekstremalna');
    expect(healed.outcome?.label).toBe('+24 Człowieczeństwa');
    expect(healed.outcome?.detail).toContain('EMP 2 · Na granicy');
    await closeClinic(patryk.page);
    await expectPools(patryk, {
      humanity: '21 z 22',
      emp: '2 z 3',
      psychosis: 'Na granicy',
    });
    await expect.poll(gmChip, { timeout: 20_000 }).toBe('EMP 2 · Na granicy');

    // Druga terapia nie przeskoczy sufitu: 4k6 = 24, wraca tylko 1.
    const again = lastChatId();
    const window2 = await openClinic(patryk);
    await clinicTab(window2, 'Terapia').click();
    await clinicItem(window2, 'Ekstremalna utrata Człowieczeństwa').click();
    scriptDice([PASS, 6, 6, 6, 6]);
    await window2.getByRole('button', { name: `Terapia — ${edLabel(EXTREME_THERAPY)}` }).click();
    await expect.poll(() => wariat().humanityCurrent, { timeout: 20_000 }).toBe(22);
    const secondTest = await rollCardAfter(again, 'Terapia — Ekstremalna');
    const capped = await rollCardAfter(secondTest.id, 'Terapia — Ekstremalna');
    expect(capped.outcome?.label).toBe('+1 Człowieczeństwa');
    expect(capped.outcome?.detail).toContain('osiągnięto maksimum');
    await closeClinic(patryk.page);

    for (const actor of [mg, patryk]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
