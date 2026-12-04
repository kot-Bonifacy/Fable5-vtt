import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  DOCTOR,
  LABOUR,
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
  rowsOf,
  startFromChromeStart,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, shakeCup } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79c1, konfiguracja **K19 — Technik i wszczep** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-15 i PRZ-16 macierzy `chrom-macierz.md`). Stan dzisiejszy.
 *
 * „Lutownica” (Olek, Firefox; Technik R4, TECH 8, Cyberinżynieria 6) wytwarza
 * Cyberrękę Testem z panelu Twórcy, ulepsza ją „Łagodniejszą cyborgizacją”
 * (UC 2k6 → 1k6), wszczepia u Doktor Wróbel z plecaka za robociznę, a na koniec
 * dokłada wszczepionej ręce gniazdo („Dodatkowe gniazdo”). MG w Chromium tylko
 * rozdziela punkty Twórcy (to nie jest przedmiot konfiguracji — zrobił to T71).
 */

const LUTOWNICA = CHROME_EXTRAS.tech.card;
const OLEK = CHROME_EXTRAS.tech.player;
const ARM = chromeEntry('cyberreka');
/** Test montażu Wróbel: TECH 8 + Chirurgia 8 (przydział 4 w Medycynie) + 9 = 25 — przechodzi szpital (PT 17). */
const PASS = 9;

test.describe.serial('t79 K19 Technik: Wytwarzanie i Ulepszanie wszczepu', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let olek: Actor;
  let card: Locator;

  const lutownica = () => cardOf(LUTOWNICA);
  const workshop = () => card.locator('[data-sheet-panel="fabrication"] details.team-workshop');

  async function openWorkshop(): Promise<Locator> {
    card = await openSheet(olek, LUTOWNICA);
    const shop = workshop();
    await expect(shop).toBeVisible();
    if ((await shop.getAttribute('open')) === null) await shop.locator('summary').click();
    return shop;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    // Ranga 4 → 8 punktów Twórcy: Ulepszanie 4, Wytwarzanie 4.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(LUTOWNICA),
        patch: { data: { fabrication: { upgrade: 4, fabricate: 4 } } },
      }),
      'character:update Twórca',
    );
    await bringToDoctor(gm, LUTOWNICA);
    const seated = await seat(cast, [OLEK], CHROME_SCENE);
    mg = seated.mg;
    olek = seated.players[0]!;
    for (const actor of [mg, olek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K19 PRZ-15 Wytwarzanie: Cyberręka z Kompendium Testem Cyberinżynierii — do Wyposażenia Lutownicy', async () => {
    const shop = await openWorkshop();
    await shop
      .getByRole('searchbox', { name: 'Wytwarzanie: szukaj w Kompendium' })
      .fill('Cyberręka');
    const row = shop.locator(`[data-fabricate-entry="${ARM.id}"]`);
    await expect(row).toBeVisible();
    const label = await row.locator('.team-workshop-name').innerText();
    test.info().annotations.push({ type: 'wiersz Wytwarzania', description: label });
    const cost = Number(/surowce ([\d\s]+) ed/.exec(label)![1]!.replace(/\s/g, ''));
    const before = lutownica().eddies;
    const since = lastChatId();
    scriptDice([PASS]);
    await row.getByRole('button', { name: `Wytwórz: ${ARM.name}`, exact: true }).click();
    await shakeCup(olek.page);
    const roll = await rollCardAfter(since, 'Wytwarzanie');
    test.info().annotations.push({ type: 'rzut', description: JSON.stringify(roll) });
    expect(roll.outcome?.label, JSON.stringify(roll.outcome)).toBe('Wytworzone');
    // TECH 8 + Cyberinżynieria 6 + Wytwarzanie 4 + 9.
    expect(roll.total).toBe(27);
    expect(roll.breakdown?.some((part) => part.label.startsWith('Cyberinżynieria'))).toBe(true);
    expect(pendingDice()).toBe('');
    await expect.poll(() => gearCount(lutownica(), ARM.id)).toBe(1);
    expect(lutownica().eddies).toBe(before - cost);
    await closeSheet(olek.page);
  });

  test('K19 PRZ-16 Ulepszanie: „Łagodniejsza cyborgizacja” na Cyberręce z plecaka — stempel na wierszu', async () => {
    const shop = await openWorkshop();
    await shop
      .getByRole('button', { name: 'Odśwież listę' })
      .click()
      .catch(() => undefined);
    const key = (rowId: string) => `${characterId(LUTOWNICA)}:gear:${rowId}`;
    const gearRow = lutownica().gear.find((row) => row.compendiumId === ARM.id)!;
    const row = shop.locator(`[data-upgrade-target="${key(gearRow.id)}"]`);
    await expect(row).toBeVisible();
    const select = row.getByRole('combobox', {
      name: `Sposób Ulepszania: ${ARM.name} (${LUTOWNICA})`,
    });
    const options = await select.locator('option').allTextContents();
    test.info().annotations.push({ type: 'sposoby', description: JSON.stringify(options) });
    await select.selectOption('humanity');
    const before = lutownica().eddies;
    const since = lastChatId();
    scriptDice([PASS]);
    await row.getByRole('button', { name: `Ulepsz: ${ARM.name} (${LUTOWNICA})` }).click();
    await shakeCup(olek.page);
    const roll = await rollCardAfter(since, 'Ulepszanie');
    expect(roll.outcome?.label, JSON.stringify(roll.outcome)).toBe('Ulepszone');
    expect(pendingDice()).toBe('');
    await expect
      .poll(() => lutownica().gear.find((item) => item.compendiumId === ARM.id) as unknown)
      .toMatchObject({ upgrade: 'humanity' });
    expect(lutownica().eddies).toBeLessThan(before);
    await closeSheet(olek.page);
  });

  test('K19 montaż ulepszonej ręki u Wróbel: UC rzuca 1k6 zamiast 2k6', async () => {
    const before = { tech: lutownica(), doctor: cardOf(DOCTOR) };
    const window = await openClinic(olek);
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, ARM.name).click();
    await window
      .getByRole('combobox', { name: 'Miejsce' })
      .selectOption({ label: 'Prawa cyberręka' });
    const since = lastChatId();
    // Test montażu, potem jedna kość UC (Łagodniejsza cyborgizacja).
    scriptDice([PASS, 4]);
    await window.getByRole('button', { name: `Wszczep — ${edLabel(LABOUR.hospital)}` }).click();
    await expect.poll(() => rowsOf(lutownica(), 'cyberreka').length, { timeout: 20_000 }).toBe(1);
    expect(pendingDice()).toBe('');
    const after = lutownica();
    expect(rowsOf(after, 'cyberreka')[0]!.humanityLoss).toBe(4);
    expect(after.humanityCurrent).toBe(before.tech.humanityCurrent - 4);
    expect(gearCount(after, ARM.id)).toBe(0);
    expect(after.eddies).toBe(before.tech.eddies - LABOUR.hospital);
    const loss = await rollCardAfter(since, 'Utrata Człowieczeństwa — Cyberręka');
    expect(loss.outcome?.detail).toContain('Łagodniejsza cyborgizacja: 2k6 → 1k6');
    await closeClinic(olek.page);
  });

  test('K19 PRZ-16 Ulepszanie wszczepionej ręki: „Dodatkowe gniazdo” — 5 zamiast 4', async () => {
    const shop = await openWorkshop();
    await shop
      .getByRole('button', { name: 'Odśwież listę' })
      .click()
      .catch(() => undefined);
    const armRow = rowsOf(lutownica(), 'cyberreka')[0]!;
    const row = shop.locator(
      `[data-upgrade-target="${characterId(LUTOWNICA)}:cyberware:${armRow.id}"]`,
    );
    await expect(row).toBeVisible();
    const select = row.getByRole('combobox', {
      name: `Sposób Ulepszania: ${ARM.name} (${LUTOWNICA})`,
    });
    await select.selectOption('slot');
    const since = lastChatId();
    scriptDice([PASS]);
    await row.getByRole('button', { name: `Ulepsz: ${ARM.name} (${LUTOWNICA})` }).click();
    await shakeCup(olek.page);
    const roll = await rollCardAfter(since, 'Ulepszanie');
    expect(roll.outcome?.label, JSON.stringify(roll.outcome)).toBe('Ulepszone');
    expect(pendingDice()).toBe('');
    await expect.poll(() => rowsOf(lutownica(), 'cyberreka')[0]!.upgrade).toBe('slot');
    await closeSheet(olek.page);

    // Stempel zmienia raz liczbę gniazd zapisaną w wierszu (`cpredApplyItemUpgrade`).
    expect(rowsOf(lutownica(), 'cyberreka')[0]!.slots).toBe(5);
    for (const actor of [mg, olek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
