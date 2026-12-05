import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
  LABOUR,
  bringToDoctor,
  cardOf,
  chromeEntry,
  chromeOffer,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  escapeName,
  humanityDice,
  openClinic,
  rowsOf,
  startFromChromeStart,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';
import type { CyberwareBodySlot } from '../../../shared/src/index.ts';

/**
 * Etap 79c2, konfiguracja **K09 — Borgizacje** (`etap-79-chrom-weryfikacja.md`,
 * wiersze BOR-01, BOR-03, BOR-04, PRZ-21 macierzy `chrom-macierz.md`). Stan po
 * bramce MG: wymagania ramownicy to **notka, nie odmowa** (D4 zostaje), a stelaże
 * **nie dają** dodatkowych pudełek oczu i rąk (G9 — „nie”), więc ten stan jest
 * docelowy, nie przejściowy.
 *
 * Cezary („Chrom WEW-B”, BC 6, Firefox) dostaje od MG do Wyposażenia ramownicę,
 * przeszczep i Stelaż multioptyki, a Doktor Wróbel wszczepia je z plecaka:
 *
 * - Implantowana ramownica linearna ∑ bez przeszczepu — wchodzi, BC na karcie 12,
 *   w panelu szczegółów „Wymaga: BC 6 i przeszczep…”; po przeszczepie notka znika;
 * - Stelaż multioptyki i Stelaż na sztuczne ramiona stoją w oknie „Borgizacje”,
 *   a trzecie Cyberoko / trzecia Cyberręka dalej nie wchodzą („miejsce zajęte”).
 *
 * Na koniec (79d1, B5, #93) System nasłuchowy dokłada pięć gniazd cyberaudio:
 * zestaw z trzema opcjami przyjmuje czwartą dopiero z nim („3 / 8”).
 */

const CEZARY = { player: 'Cezary', card: 'Chrom WEW-B' } as const;
const SIGMA = chromeEntry('implantowana-ramownica-linearna-sigma');
const LACE = chromeEntry('przeszczep-splotu-miesniowokostnego');
const OPTICS_RACK = chromeEntry('stelaz-multioptyki');
const ARMS_RACK = chromeEntry('stelaz-na-sztuczne-ramiona');
const EYE = chromeEntry('cyberoko');
const ARM = chromeEntry('cyberreka');
const AUDIO_SUITE = chromeEntry('zestaw-cyberaudio');
const AUDIO_OPTIONS = ['koder-dekoder', 'wykrywacz-podsluchu', 'wykrywacz-radaru'].map(chromeEntry);
const AGENT = chromeEntry('agent-wewnetrzny');
const LISTENER = chromeEntry('system-nasluchowy');
/** Test montażu Wróbel: 25 z dziewiątką — przechodzi szpital (PT 17). */
const PASS = 9;

test.describe
  .serial('t79 K09 Borgizacje: ramownica z notką wymagań, stelaże bez dodatkowych pudełek', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let cezary: Actor;

  const cezaryCard = () => cardOf(CEZARY.card);
  /** Kratka wszczepu w oknie sylwetki — nazwa i „ — <miejsce>”. */
  const chipName = (entry: ChromeEntry) => new RegExp(`^${escapeName(entry.name)} — `);
  const ones = (entry: ChromeEntry) => Array.from({ length: humanityDice(entry) }, () => 1);

  async function gmInstall(entry: ChromeEntry, bodySlot?: CyberwareBodySlot): Promise<void> {
    scriptDice(ones(entry));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(CEZARY.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        ...(bodySlot ? { bodySlot } : {}),
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** „Z plecaka” u Wróbel: wpis bez miejsca na sylwetce, robocizna szpitala. */
  async function fromBackpack(entry: ChromeEntry): Promise<void> {
    const before = rowsOf(cezaryCard(), entry.id.replace('cyberware.', '')).length;
    const window = await openClinic(cezary);
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, entry.name).click();
    await expect(window.getByRole('combobox', { name: 'Miejsce' })).toHaveCount(0);
    await expect(window.locator('.chrome-clinic-test')).toHaveText('Test Medyka PT 17');
    scriptDice([PASS, ...ones(entry)]);
    await window.getByRole('button', { name: `Wszczep — ${edLabel(LABOUR.hospital)}` }).click();
    await expect
      .poll(() => rowsOf(cezaryCard(), entry.id.replace('cyberware.', '')).length, {
        timeout: 20_000,
      })
      .toBe(before + 1);
    expect(pendingDice(), entry.name).toBe('');
    await closeClinic(cezary.page);
  }

  async function sheetPage(page: 'Cyborgizacje' | null): Promise<Locator> {
    const open = cezary.page.getByRole('region', { name: `Karta postaci: ${CEZARY.card}` });
    const sheet = (await open.isVisible()) ? open : await openSheet(cezary, CEZARY.card);
    if (page) await sheet.getByRole('button', { name: page, exact: true }).click();
    return sheet;
  }

  /** „z N” przy Cesze — wartość po chromie (pusta, gdy równa bazowej). */
  const effectiveBody = (sheet: Locator) =>
    sheet
      .locator('.cp-stat', { has: cezary.page.locator('.cp-stat-abbr', { hasText: /^BC$/ }) })
      .locator('.cp-stat-sub-value');

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, CEZARY.card);
    // MG kładzie trzy borgizacje i przeszczep do Wyposażenia („Do Wyposażenia” MG).
    const gear = [SIGMA, LACE, OPTICS_RACK].map((entry, index) => ({
      id: `k09-${index}`,
      name: entry.name,
      notes: '',
      qty: 1,
      compendiumId: entry.id,
    }));
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(CEZARY.card),
        patch: { data: { gear: [...cezaryCard().gear, ...gear] } },
      }),
      'character:update Cezary',
    );
    const seated = await seat(cast, [CEZARY.player], CHROME_SCENE);
    mg = seated.mg;
    cezary = seated.players[0]!;
    for (const actor of [mg, cezary]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K09 BOR-01 ramownica ∑ bez przeszczepu: wchodzi, BC 6 → 12, notka „Wymaga”', async () => {
    expect(cezaryCard().stats.body).toBe(6);
    const before = { cezary: cezaryCard(), doctor: cardOf(DOCTOR).eddies };
    await fromBackpack(SIGMA);
    const after = cezaryCard();
    expect(after.eddies).toBe(before.cezary.eddies - LABOUR.hospital);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor + LABOUR.hospital);
    // Baza zostaje — ramownica „ustawia” BC tylko w rzutach i na karcie.
    expect(after.stats.body).toBe(6);

    let sheet = await sheetPage(null);
    await expect(effectiveBody(sheet)).toHaveText('12', { timeout: 30_000 });
    sheet = await sheetPage('Cyborgizacje');
    const borg = sheet.locator('[data-cw-window="borgware"]');
    await borg.getByRole('button', { name: chipName(SIGMA) }).click();
    const details = sheet.getByRole('region', { name: `Szczegóły: ${SIGMA.name}` });
    await expect(details).toContainText('Wymaga: BC 6 i przeszczep splotu mięśniowo-kostnego');
    await closeSheet(cezary.page);
  });

  test('K09 PRZ-21 przeszczep z plecaka: notka znika, BC dalej 12', async () => {
    await fromBackpack(LACE);
    let sheet = await sheetPage(null);
    await expect(effectiveBody(sheet)).toHaveText('12', { timeout: 30_000 });
    sheet = await sheetPage('Cyborgizacje');
    await expect(
      sheet.locator('[data-cw-window="internal"]').getByRole('button', { name: chipName(LACE) }),
    ).toBeVisible();
    await sheet
      .locator('[data-cw-window="borgware"]')
      .getByRole('button', { name: chipName(SIGMA) })
      .click();
    const details = sheet.getByRole('region', { name: `Szczegóły: ${SIGMA.name}` });
    await expect(details).toBeVisible();
    await expect(details).not.toContainText('Wymaga:');
    await closeSheet(cezary.page);
  });

  test('K09 BOR-03 / BOR-04 stelaże w „Borgizacjach”, a trzecie oko i trzecia ręka dalej nie wchodzą (G9)', async () => {
    await fromBackpack(OPTICS_RACK);
    await gmInstall(ARMS_RACK);
    for (const slot of ['eyeRight', 'eyeLeft'] as const) await gmInstall(EYE, slot);
    for (const slot of ['armRight', 'armLeft'] as const) await gmInstall(ARM, slot);

    const sheet = await sheetPage('Cyborgizacje');
    const borg = sheet.locator('[data-cw-window="borgware"]');
    for (const entry of [SIGMA, OPTICS_RACK, ARMS_RACK]) {
      await expect(borg.getByRole('button', { name: chipName(entry) }), entry.name).toBeVisible({
        timeout: 30_000,
      });
    }
    await closeSheet(cezary.page);

    // Oferta Wróbel: trzecie oko i trzecia ręka — „miejsce zajęte”, nic więcej.
    const offer = await chromeOffer(await cezary.socket(), CEZARY.card);
    for (const entry of [EYE, ARM]) {
      const item = offer.find((candidate) => candidate.id === `shelf:${entry.id}`);
      expect(item, `${entry.name} na półce`).toBeDefined();
      expect(item!.blocked, entry.name).toBe('PLACE_TAKEN');
      expect(
        item!.slots?.every((choice) => choice.refusal === 'PLACE_TAKEN'),
        `${entry.name}: każde pudełko zajęte`,
      ).toBe(true);
    }
    const window = await openClinic(cezary);
    await clinicTab(window, 'Z półki').click();
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(EYE.name);
    await expect(clinicItem(window, EYE.name).first()).toHaveClass(/chrome-clinic-item--blocked/);
    await closeClinic(cezary.page);
  });

  test('K09 BOR-05 System nasłuchowy (79d1, #93): cyberaudio 3 + 5, czwarta opcja wchodzi', async () => {
    await gmInstall(AUDIO_SUITE, 'cyberaudio');
    for (const entry of AUDIO_OPTIONS) await gmInstall(entry, 'cyberaudio');
    const agentRefusal = async () => {
      const offer = await chromeOffer(await cezary.socket(), CEZARY.card);
      const item = offer.find((candidate) => candidate.id === `shelf:${AGENT.id}`);
      expect(item, `${AGENT.name} na półce`).toBeDefined();
      return item!.slots?.[0]?.refusal ?? null;
    };
    // Bez Systemu: zestaw ma trzy gniazda — czwarta opcja nie wejdzie.
    expect(await agentRefusal()).toBe('NO_SLOTS_HERE');

    await gmInstall(LISTENER);
    expect(await agentRefusal()).toBe(null);
    const sheet = await sheetPage('Cyborgizacje');
    await expect(
      sheet.locator('[data-cw-window="cyberaudio"]').locator('.cw-head-count'),
    ).toHaveText('3 / 8', { timeout: 30_000 });
    await expect(
      sheet
        .locator('[data-cw-window="borgware"]')
        .getByRole('button', { name: chipName(LISTENER) }),
    ).toBeVisible();
    await closeSheet(cezary.page);

    for (const actor of [mg, cezary]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
