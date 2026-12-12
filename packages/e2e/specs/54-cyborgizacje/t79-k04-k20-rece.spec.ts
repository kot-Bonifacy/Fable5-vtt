import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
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
  openClinic,
  rowsOf,
  shelfInstall,
  startFromChromeStart,
  tokenOn,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79c2, konfiguracje **K04 — dwie cyberręce** i **K20 — wyjęcie podstawy
 * z opcjami** (`etap-79-chrom-weryfikacja.md`, wiersze REK-01, PRZ-02, PRZ-12
 * macierzy `chrom-macierz.md`). Stan dzisiejszy po bramce MG.
 *
 * Kuba („Chrom REK-B”, Firefox) wszczepia u Doktor Wróbel z półki dwie
 * Cyberręce, zapełnia prawą Techskanerem i Skanerem medycznym (po dwa gniazda),
 * a Pazury idą do lewej: okno Medyka nie pozwala wybrać pełnej ręki, serwer
 * odmawia jej też gniazdem. Potem lewą rękę wyjmuje: najpierw Pazury, dopiero
 * potem podstawa — oba wracają do Wyposażenia, prawa ręka zostaje nietknięta.
 *
 * Na koniec (79d1, B3, #91) Pazury wracają z plecaka w lewą rękę — już
 * biologiczną: „Lewa ręka (biologiczna)”, jedna opcja, druga „nie wejdzie”.
 */

const KUBA = { player: 'Kuba', card: 'Chrom REK-B' } as const;
const ARM = chromeEntry('cyberreka');
const CLAWS = chromeEntry('pazury');
/** Test montażu Wróbel: 25 z dziewiątką — przechodzi każdy próg. */
const PASS = 9;

test.describe
  .serial('t79 K04 i K20 dwie cyberręce: opcja do wskazanej ręki, wyjęcie podstawy', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let kuba: Actor;

  const kubaCard = () => cardOf(KUBA.card);

  async function chromePage(): Promise<Locator> {
    const open = kuba.page.getByRole('region', { name: `Karta postaci: ${KUBA.card}` });
    const sheet = (await open.isVisible()) ? open : await openSheet(kuba, KUBA.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await expect(sheet.locator('.cw-page')).toBeVisible();
    return sheet;
  }
  const windowOf = (sheet: Locator, slot: string) => sheet.locator(`[data-cw-window="${slot}"]`);
  const countOf = (sheet: Locator, slot: string) => windowOf(sheet, slot).locator('.cw-head-count');

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, KUBA.card);
    const seated = await seat(cast, [KUBA.player], CHROME_SCENE);
    mg = seated.mg;
    kuba = seated.players[0]!;
    for (const actor of [mg, kuba]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K04 dwie Cyberręce z półki i prawa pełna: Techskaner + Skaner medyczny (4 / 4)', async () => {
    await shelfInstall(kuba, KUBA.card, 'cyberreka', [PASS, 1, 1], 'Prawa cyberręka');
    await shelfInstall(kuba, KUBA.card, 'cyberreka', [PASS, 1, 1], 'Lewa cyberręka');
    expect(rowsOf(kubaCard(), 'cyberreka').map((row) => row.bodySlot)).toEqual([
      'armRight',
      'armLeft',
    ]);
    for (const slug of ['techskaner', 'skaner-medyczny']) {
      const row = await shelfInstall(kuba, KUBA.card, slug, [PASS, 1, 1], 'Prawa cyberręka');
      expect(row.bodySlot, slug).toBe('armRight');
    }
    const sheet = await chromePage();
    await expect(countOf(sheet, 'armRight')).toHaveText('4 / 4', { timeout: 30_000 });
    await expect(countOf(sheet, 'armLeft')).toHaveText('0 / 4');
    await closeSheet(kuba.page);
  });

  test('K04 PRZ-02 Pazury: pełna prawa „nie wejdzie”, serwer też odmawia; idą do lewej', async () => {
    const window = await openClinic(kuba);
    await clinicTab(window, 'Z półki').click();
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(CLAWS.name);
    await clinicItem(window, CLAWS.name).first().click();
    const place = window.getByRole('combobox', { name: 'Miejsce' });
    await expect(place).toHaveValue('armLeft');
    await expect(place.locator('option[value="armRight"]')).toHaveAttribute('disabled', '');
    await expect(place.locator('option[value="armRight"]')).toHaveText(
      'Prawa cyberręka (0/4 wolne) — nie wejdzie',
    );

    // Gniazdem w pełną rękę: odmowa przed zapłatą, nic nie wchodzi.
    const before = kubaCard();
    const socket = await kuba.socket();
    expect(
      await emitAck(socket, 'chrome:operate', {
        surgeonTokenId: tokenOn(DOCTOR).id,
        characterId: characterId(KUBA.card),
        itemId: `shelf:${CLAWS.id}`,
        bodySlot: 'armRight',
        expectPrice: CLAWS.cost * PRICE_SCALE,
      }),
    ).toEqual({ ok: false, error: 'NO_SLOTS_HERE' });
    expect(kubaCard().eddies).toBe(before.eddies);
    expect(pendingDice()).toBe('');

    scriptDice([PASS, 1]);
    await window
      .getByRole('button', { name: `Kup i wszczep — ${edLabel(CLAWS.cost * PRICE_SCALE)}` })
      .click();
    await expect.poll(() => rowsOf(kubaCard(), 'pazury').length, { timeout: 20_000 }).toBe(1);
    expect(pendingDice()).toBe('');
    expect(rowsOf(kubaCard(), 'pazury')[0]!.bodySlot).toBe('armLeft');
    await closeClinic(kuba.page);

    const sheet = await chromePage();
    await expect(countOf(sheet, 'armLeft')).toHaveText('1 / 4', { timeout: 30_000 });
    await expect(countOf(sheet, 'armRight')).toHaveText('4 / 4');
    await expect(
      windowOf(sheet, 'armLeft').getByRole('button', { name: /^Pazury — Lewa cyberręka/ }),
    ).toBeVisible();
    await closeSheet(kuba.page);
  });

  test('K20 PRZ-12 lewa ręka z Pazurami: podstawa czeka na opcje, potem obie do Wyposażenia', async () => {
    const before = { kuba: kubaCard(), doctor: cardOf(DOCTOR) };
    let sheet = await chromePage();
    await windowOf(sheet, 'armLeft')
      .getByRole('button', { name: /^Cyberręka — Lewa cyberręka/ })
      .click();
    await sheet
      .getByRole('region', { name: 'Szczegóły: Cyberręka' })
      .getByRole('button', { name: 'Wyjmij u Medyka…' })
      .click();
    const window = kuba.page.getByRole('region', { name: `Cyborgizacje: ${DOCTOR}` });
    await expect(clinicTab(window, 'Wyjęcie')).toHaveAttribute('aria-selected', 'true');
    // Podstawa z opcją w środku — wyszarzona, z powodem, przycisk martwy.
    await expect(window.locator('.chrome-clinic-problem')).toHaveText(
      'Najpierw trzeba wyjąć opcje, które w tym siedzą.',
    );
    await expect(
      window.getByRole('button', { name: `Wyjmij — ${edLabel(LABOUR.hospital)}` }),
    ).toBeDisabled();

    // Pazury: galeria, bez Testu.
    await clinicItem(window, CLAWS.name).click();
    await expect(window.locator('.chrome-clinic-test')).toHaveText('bez Testu');
    await window.getByRole('button', { name: `Wyjmij — ${edLabel(LABOUR.gallery)}` }).click();
    await expect.poll(() => rowsOf(kubaCard(), 'pazury').length).toBe(0);
    expect(gearCount(kubaCard(), CLAWS.id)).toBe(1);
    await closeClinic(kuba.page);

    // Teraz lewa podstawa wychodzi; prawa (pełna) dalej czeka na swoje opcje.
    sheet = await chromePage();
    await expect(countOf(sheet, 'armLeft')).toHaveText('0 / 4', { timeout: 30_000 });
    await windowOf(sheet, 'armLeft')
      .getByRole('button', { name: /^Cyberręka — Lewa cyberręka/ })
      .click();
    await sheet
      .getByRole('region', { name: 'Szczegóły: Cyberręka' })
      .getByRole('button', { name: 'Wyjmij u Medyka…' })
      .click();
    await expect(window.locator('.chrome-clinic-problem')).toHaveCount(0);
    await window.getByRole('button', { name: `Wyjmij — ${edLabel(LABOUR.hospital)}` }).click();
    await expect
      .poll(() => rowsOf(kubaCard(), 'cyberreka').map((row) => row.bodySlot))
      .toEqual(['armRight']);
    await closeClinic(kuba.page);

    const after = kubaCard();
    expect(gearCount(after, ARM.id)).toBe(1);
    expect(gearCount(after, CLAWS.id)).toBe(1);
    expect(after.eddies).toBe(before.kuba.eddies - LABOUR.gallery - LABOUR.hospital);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + LABOUR.gallery + LABOUR.hospital);
    // Wyjęcie podnosi sufit, ale UC nie oddaje (s. 230).
    expect(after.humanityCurrent).toBe(before.kuba.humanityCurrent);

    sheet = await chromePage();
    await expect(windowOf(sheet, 'armLeft')).toHaveClass(/cw-window--empty/, { timeout: 30_000 });
    await expect(countOf(sheet, 'armRight')).toHaveText('4 / 4');
    await closeSheet(kuba.page);
  });

  test('K04 B3 (#91, 79d1) Pazury z plecaka w lewą rękę biologiczną — jedna opcja na rękę', async () => {
    const before = kubaCard();
    const window = await openClinic(kuba);
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, CLAWS.name).first().click();
    const place = window.getByRole('combobox', { name: 'Miejsce' });
    await expect(place).toHaveValue('armLeft');
    await expect(place.locator('option[value="armLeft"]')).toHaveText(
      'Lewa ręka (biologiczna, 1 wolne)',
    );
    await expect(place.locator('option[value="armRight"]')).toHaveText(
      'Prawa cyberręka (0/4 wolne) — nie wejdzie',
    );
    scriptDice([PASS, 1]);
    await window.getByRole('button', { name: `Wszczep — ${edLabel(LABOUR.gallery)}` }).click();
    await expect.poll(() => rowsOf(kubaCard(), 'pazury').length, { timeout: 20_000 }).toBe(1);
    expect(pendingDice()).toBe('');
    expect(rowsOf(kubaCard(), 'pazury')[0]).toMatchObject({ bodySlot: 'armLeft', bioLimb: true });
    expect(gearCount(kubaCard(), CLAWS.id)).toBe(0);
    expect(kubaCard().eddies).toBe(before.eddies - LABOUR.gallery);

    // Druga opcja do tej samej ręki biologicznej — „nie wejdzie”, serwer odmawia.
    // Żadne pudełko jej nie przyjmie, więc pozycja jest wyszarzona powodem
    // pierwszego (pełna prawa ręka) — liczy się, że nic nie wchodzi i nic nie schodzi.
    await clinicTab(window, 'Z półki').click();
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(CLAWS.name);
    await clinicItem(window, CLAWS.name).first().click();
    await expect(place.locator('option[value="armLeft"]')).toHaveText(
      'Lewa ręka (biologiczna, 0 wolnych) — nie wejdzie',
    );
    const socket = await kuba.socket();
    const eddies = kubaCard().eddies;
    const refused = await emitAck(socket, 'chrome:operate', {
      surgeonTokenId: tokenOn(DOCTOR).id,
      characterId: characterId(KUBA.card),
      itemId: `shelf:${CLAWS.id}`,
      bodySlot: 'armLeft',
      expectPrice: CLAWS.cost * PRICE_SCALE,
    });
    expect(refused.ok).toBe(false);
    expect(kubaCard().eddies).toBe(eddies);
    expect(rowsOf(kubaCard(), 'pazury')).toHaveLength(1);
    await closeClinic(kuba.page);

    const sheet = await chromePage();
    const left = windowOf(sheet, 'armLeft');
    await expect(left.locator('.cw-head-label')).toHaveText('Lewa ręka (biologiczna)', {
      timeout: 30_000,
    });
    await expect(countOf(sheet, 'armLeft')).toHaveText('1 / 1');
    await expect(left.locator('.cw-warn')).toHaveCount(0);
    await expect(
      left.getByRole('button', { name: /^Pazury — Lewa ręka \(biologiczna\)/ }),
    ).toBeVisible();
    await closeSheet(kuba.page);

    for (const actor of [mg, kuba]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
