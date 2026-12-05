import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
  PRICE_SCALE,
  bringToDoctor,
  cardOf,
  chromeEntry,
  chromeOffer,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  gearCount,
  humanityDice,
  openClinic,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';
import type { CyberwareBodySlot } from '../../../shared/src/index.ts';

/**
 * Etap 79c2, konfiguracja **K06 — odmowy montażu** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-02 macierzy `chrom-macierz.md`, werdykt etapu 78). Stan dzisiejszy po
 * bramce MG.
 *
 * Mietek („Chrom NOG-A”, Firefox) trafia na trzy odmowy z s. 111 — każda
 * widoczna przed zapłatą w oknie Doktor Wróbel (pozycja wyszarzona, powód,
 * martwy przycisk) i powtórzona przez serwer, gdyby gracz wysłał zamówienie
 * gniazdem:
 *
 * - **brak podstawy** — Techskaner bez cyberręki (Pazury od 79d1 wchodzą w rękę biologiczną); w Kompendium werdykt „⚠” i dopiero
 *   drugie kliknięcie „Kup mimo to” kupuje;
 * - **zajęte miejsce** — trzecie Cyberoko przy dwóch wszczepionych;
 * - **limit 7 w rodzinie bez podstawy** — ósma Cyborgizacja wewnętrzna; werdykt
 *   w Kompendium ostrzega, ale kupuje się jednym kliknięciem (78: „Kup mimo to”
 *   tylko przy braku podstawy).
 *
 * Wszczepy pod odmowy kładzie MG gniazdem (`character:cyberware`, bez zapłaty).
 * Rana Krytyczna w miejscu wszczepu (G8) dojdzie w 79d.
 */

const MIETEK = { player: 'Mietek', card: 'Chrom NOG-A' } as const;
/** Opcja tylko do cyberręki — Pazury od 79d1 (B3) wchodzą też w rękę biologiczną. */
const SCANNER = chromeEntry('techskaner');
const EYE = chromeEntry('cyberoko');
/** Siedem Cyborgizacji wewnętrznych, które MG wszczepia przed ósmą. */
const INTERNAL_SEVEN = [
  'audiovox',
  'dama-nocy-implant-seksualny',
  'detoksykator',
  'filtry-nosowe',
  'implant-antykoncepcyjny',
  'mr-drag-implant-seksualny',
  'niezalezny-zapas-powietrza',
].map(chromeEntry);
/** Kandydaci na ósmą — pierwszy, który stoi na półce Wróbel. */
const INTERNAL_EIGHTH = ['ulepszone-przeciwciala', 'radar-sonar', 'skrzela', 'wampirki'].map(
  chromeEntry,
);

test.describe.serial('t79 K06 odmowy: brak podstawy, zajęte miejsce, limit 7', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let mietek: Actor;

  const mietekCard = () => cardOf(MIETEK.card);

  async function gmInstall(entry: ChromeEntry, bodySlot?: CyberwareBodySlot): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(MIETEK.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        ...(bodySlot ? { bodySlot } : {}),
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** Pozycja półki: wyszarzona, z powodem pod spodem i martwym przyciskiem. */
  async function expectBlockedOnShelf(
    window: Locator,
    entry: ChromeEntry,
    reason: string | RegExp,
  ): Promise<void> {
    await clinicTab(window, 'Z półki').click();
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(entry.name);
    const item = clinicItem(window, entry.name).first();
    await expect(item).toHaveClass(/chrome-clinic-item--blocked/);
    await item.click();
    await expect(window.locator('.chrome-clinic-problem')).toHaveText(reason);
    await expect(
      window.getByRole('button', {
        name: `Kup i wszczep — ${edLabel(entry.cost * PRICE_SCALE)}`,
      }),
    ).toBeDisabled();
  }

  async function operate(entry: ChromeEntry, bodySlot?: CyberwareBodySlot): Promise<unknown> {
    return emitAck(await mietek.socket(), 'chrome:operate', {
      surgeonTokenId: tokenOn(DOCTOR).id,
      characterId: characterId(MIETEK.card),
      itemId: `shelf:${entry.id}`,
      ...(bodySlot ? { bodySlot } : {}),
      expectPrice: entry.cost * PRICE_SCALE,
    });
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, MIETEK.card);
    const seated = await seat(cast, [MIETEK.player], CHROME_SCENE);
    mg = seated.mg;
    mietek = seated.players[0]!;
    for (const actor of [mg, mietek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K06 brak podstawy: Techskaner bez cyberręki — okno i serwer odmawiają', async () => {
    const window = await openClinic(mietek);
    await expectBlockedOnShelf(
      window,
      SCANNER,
      'W prawej cyberręce nie ma cyborgizacji podstawowej, w którą można to wszczepić (s. 111).',
    );
    await closeClinic(mietek.page);
    const before = mietekCard().eddies;
    expect(await operate(SCANNER, 'armRight')).toEqual({ ok: false, error: 'MISSING_FOUNDATION' });
    expect(mietekCard().eddies).toBe(before);
    expect(rowsOf(mietekCard(), 'techskaner')).toHaveLength(0);
  });

  test('K06 werdykt 78: Techskaner w Kompendium — „⚠”, a kupuje dopiero „Kup mimo to”', async () => {
    const card = await compendiumEntry(mietek, SCANNER.name);
    const verdict = card.locator('.compendium-fit');
    await expect(verdict).toHaveClass(/compendium-fit--warn/);
    await expect(verdict).toContainText(`${MIETEK.card}: Nie ma w co tego wszczepić`);
    const before = mietekCard().eddies;
    await card.getByRole('button', { name: /^Kup do Wyposażenia/ }).click();
    const anyway = card.getByRole('button', { name: /^Kup mimo to/ });
    await expect(anyway).toBeVisible();
    expect(mietekCard().eddies).toBe(before);
    await anyway.click();
    await expect.poll(() => gearCount(mietekCard(), SCANNER.id)).toBe(1);
    expect(mietekCard().eddies).toBe(before - SCANNER.cost * PRICE_SCALE);

    // Z plecaka też nie wejdzie — ta sama odmowa przy pozycji „Z plecaka”.
    const window = await openClinic(mietek);
    await clinicTab(window, 'Z plecaka').click();
    await expect(clinicItem(window, SCANNER.name)).toHaveClass(/chrome-clinic-item--blocked/);
    await closeClinic(mietek.page);
  });

  test('K06 zajęte miejsce: dwa Cyberoka od MG, trzecie odmówione w oknie i gniazdem', async () => {
    await gmInstall(EYE, 'eyeRight');
    await gmInstall(EYE, 'eyeLeft');
    const window = await openClinic(mietek);
    await expectBlockedOnShelf(window, EYE, /jest już cyborgizacja podstawowa\.$/);
    const place = window.getByRole('combobox', { name: 'Miejsce' });
    for (const slot of ['eyeRight', 'eyeLeft']) {
      await expect(place.locator(`option[value="${slot}"]`)).toHaveAttribute('disabled', '');
    }
    await closeClinic(mietek.page);
    expect(await operate(EYE, 'eyeLeft')).toEqual({ ok: false, error: 'PLACE_TAKEN' });
    expect(rowsOf(mietekCard(), 'cyberoko')).toHaveLength(2);
  });

  test('K06 PRZ-02 limit 7: ósma Cyborgizacja wewnętrzna odmówiona; werdykt ostrzega, kupuje od razu', async () => {
    for (const entry of INTERNAL_SEVEN) await gmInstall(entry);
    const offer = await chromeOffer(await mietek.socket(), MIETEK.card);
    const eighth = INTERNAL_EIGHTH.find((entry) =>
      offer.some((item) => item.id === `shelf:${entry.id}`),
    );
    expect(eighth, 'Cyborgizacja wewnętrzna na półce Wróbel').toBeDefined();
    test.info().annotations.push({ type: 'ósma', description: eighth!.name });
    expect(offer.find((item) => item.id === `shelf:${eighth!.id}`)?.blocked).toBe('POOL_FULL');

    const window = await openClinic(mietek);
    await expectBlockedOnShelf(
      window,
      eighth!,
      'Ciało mieści tylko 7 cyborgizacji tej rodziny (s. 111).',
    );
    await closeClinic(mietek.page);
    expect(await operate(eighth!)).toEqual({ ok: false, error: 'POOL_FULL' });

    const card = await compendiumEntry(mietek, eighth!.name);
    const verdict = card.locator('.compendium-fit');
    await expect(verdict).toHaveClass(/compendium-fit--warn/);
    await expect(verdict).toContainText('Ciało mieści tylko 7 cyborgizacji tej rodziny (s. 111).');
    // „Kup mimo to” tylko przy braku podstawy — tu kupuje pierwsze kliknięcie.
    const before = mietekCard().eddies;
    await card.getByRole('button', { name: /^Kup do Wyposażenia/ }).click();
    await expect.poll(() => gearCount(mietekCard(), eighth!.id)).toBe(1);
    expect(mietekCard().eddies).toBe(before - eighth!.cost * PRICE_SCALE);

    for (const actor of [mg, mietek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
