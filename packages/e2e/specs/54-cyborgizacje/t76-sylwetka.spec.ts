import type { Locator, Page } from '@playwright/test';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { openSheet } from '../../fixtures/walka.ts';

/**
 * Etap 76 „Zakładka Cyborgizacje: sylwetka z oknami części ciała” na punkcie `po-T6`.
 *
 * Kowal (Marek) ma po T6a Cyberoko bez wybranego miejsca, Iskra (Ola) — Sprzęg
 * neuralny ze Złączami interfejsu. Scenariusz idzie wyłącznie przez stronę
 * „Cyborgizacje” i „+” w oknach:
 *
 * - MG wstawia Kowalowi Cyberrękę z „+” pustego okna „Prawa cyberręka” — wiersz
 *   dostaje `bodySlot: armRight`, okno 4 kratki; Pazury i Techskaner (2 gniazda)
 *   z „+” wolnej kratki stają w kratkach z ikoną; panel szczegółów pokazuje opis
 *   z Kompendium (porównany z magazynem klienta — treść podręcznika nie trafia do repo);
 * - Marek wybiera miejsce Cyberoka z paska „Bez miejsca”, a Pazury dają do wyboru
 *   tylko ręce (`limb`); „+” ostatniej kratki z wpisem na 2 gniazda kończy się
 *   odmową `NO_SLOTS_HERE` jeszcze przed prośbą do Medyka; „Usuń wszczep” zwalnia kratkę;
 * - Ola: czip bez Gniazda czipów → `NO_CHIP_SOCKET`; MG wstawia Gniazdo z „+” rzędu
 *   „Gniazda czipów”, a czip z „+” wolnego Gniazda wchodzi do jego kratki;
 * - wąska karta (≤ 720 px) chowa rysunek, okna zostają.
 */

const ARM = 'Prawa cyberręka';

type Row = {
  id: string;
  name: string;
  compendiumId?: string;
  bodySlot?: string;
  chip?: boolean;
  chipSockets?: number;
  limb?: string;
};

const cyberwareOf = (name: string): Row[] =>
  (
    JSON.parse(
      queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', characterId(name))!
        .data,
    ) as { cyberware?: Row[] }
  ).cyberware ?? [];
const rowNamed = (character: string, name: string) =>
  cyberwareOf(character).find((row) => row.name === name);
const eddiesOf = (name: string) =>
  (
    JSON.parse(
      queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', characterId(name))!
        .data,
    ) as { eddies: number }
  ).eddies;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Strona „Cyborgizacje” karty postaci (karta otwarta z „Postaci”). */
async function chromePage(actor: Actor, name: string): Promise<Locator> {
  // Karta otwarta wcześniej zostaje na ekranie, a boczny panel po „+” stoi na Kompendium.
  const open = actor.page.getByRole('region', { name: `Karta postaci: ${name}` });
  const region = (await open.isVisible()) ? open : await openSheet(actor, name);
  await region.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
  await expect(region.locator('.cw-page')).toBeVisible();
  return region;
}

const windowOf = (sheet: Locator, id: string) => sheet.locator(`[data-cw-window="${id}"]`);
const countOf = (sheet: Locator, id: string) => windowOf(sheet, id).locator('.cw-head-count');
/** Kratka wszczepu w oknie — `aria-label` zaczyna się nazwą („Pazury — Prawa cyberręka”). */
const cellOf = (scope: Locator, name: string) =>
  scope.getByRole('button', { name: new RegExp(`^${escape(name)} — `) });

/** Wiersz listy Kompendium (nazwa i ewentualne znaczki za nią). */
const listRow = (page: Page, name: string) =>
  page.locator('.compendium-panel .compendium-row', {
    has: page.locator('.compendium-row-name', { hasText: new RegExp(`^${escape(name)}`) }),
  });
const listNames = async (page: Page) =>
  (await page.locator('.compendium-panel .compendium-row-name').allTextContents()).map((t) =>
    t.trim(),
  );

/** Po „+”: boczny panel to Kompendium z paskiem „Montaż: <miejsce> — <postać>”. */
async function expectInstallBar(page: Page, place: string, character: string) {
  const bar = page.locator('.compendium-install-target');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText(`Montaż: ${place} — ${character}`);
}

/** Karta wpisu z przefiltrowanej listy. */
async function openFromList(page: Page, name: string): Promise<Locator> {
  await listRow(page, name).first().click();
  const card = page.locator('.compendium-panel .compendium-card');
  await expect(card).toBeVisible();
  return card;
}

/** Opis wpisu z magazynu Kompendium klienta — ten sam, który pokazuje panel szczegółów. */
async function descriptionOf(actor: Actor, entryId: string): Promise<string> {
  return actor.page.evaluate((id) => {
    const state = window.__vttE2E?.stores.compendium?.getState() as
      { entries: Record<string, { description?: string }> } | undefined;
    return state?.entries[id]?.description?.trim() ?? '';
  }, entryId);
}

test.describe.serial('t76 sylwetka cyborgizacji @szybkie', () => {
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const seated = await seat(cast, ['Marek', 'Ola']);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('MG: Cyberręka z „+” pustego okna staje w prawej ręce z czterema kratkami', async () => {
    expect(rowNamed('Kowal', 'Cyberoko')?.bodySlot, 'po T6a Cyberoko nie ma miejsca').toBe(
      undefined,
    );
    const sheet = await chromePage(mg, 'Kowal');
    const arm = windowOf(sheet, 'armRight');
    await expect(arm).toHaveClass(/cw-window--empty/);
    await arm
      .getByRole('button', {
        name: `${ARM}: brak cyborgizacji podstawowej — zamontuj z Kompendium`,
      })
      .click();
    await expectInstallBar(mg.page, ARM, 'Kowal');

    // Pusta ręka: wyłącznie podstawa ręki — bez Cybernogi i bez opcji.
    await expect(listRow(mg.page, 'Cyberręka')).toHaveCount(1);
    const offered = await listNames(mg.page);
    expect(
      offered.some((name) => name.startsWith('Cybernoga')),
      offered.join(', '),
    ).toBe(false);
    expect(
      offered.some((name) => name.startsWith('Pazury')),
      offered.join(', '),
    ).toBe(false);

    const card = await openFromList(mg.page, 'Cyberręka');
    await card.getByRole('button', { name: 'Dodaj za darmo' }).click();
    await expect.poll(() => rowNamed('Kowal', 'Cyberręka')?.bodySlot).toBe('armRight');
    expect(rowNamed('Kowal', 'Cyberręka')?.limb).toBe('arm');

    await expect(arm).not.toHaveClass(/cw-window--empty/);
    await expect(arm.locator('.cw-chip--base')).toHaveAccessibleName(
      `Cyberręka — ${ARM}, cyborgizacja podstawowa`,
    );
    await expect(countOf(sheet, 'armRight')).toHaveText('0 / 4');
    await expect(arm.locator('.cw-cell--free')).toHaveCount(4);
    // Pasek montażu zostaje — następna kratka tej samej ręki idzie bez szukania.
    await expect(mg.page.locator('.compendium-install-target')).toBeVisible();
  });

  test('MG: Pazury i Techskaner z „+” wolnych kratek — ikony, dwie kratki, opis w panelu', async () => {
    const sheet = await chromePage(mg, 'Kowal');
    const arm = windowOf(sheet, 'armRight');
    await arm.locator('.cw-cell--free').first().click();
    await expectInstallBar(mg.page, ARM, 'Kowal');
    // Wolna kratka ręki: opcje ręki, bez nóg i bez Uchwytu (gniazdo Sprzęgu).
    await expect(listRow(mg.page, 'Pazury')).toHaveCount(1);
    const offered = await listNames(mg.page);
    for (const absent of ['Cyberręka', 'Standardowa stopa', 'Stopaszpon', 'Uchwyt podskórny']) {
      expect(
        offered.some((name) => name.startsWith(absent)),
        `${absent} na liście: ${offered.join(', ')}`,
      ).toBe(false);
    }
    await (
      await openFromList(mg.page, 'Pazury')
    )
      .getByRole('button', { name: 'Dodaj za darmo' })
      .click();
    await expect.poll(() => rowNamed('Kowal', 'Pazury')?.bodySlot).toBe('armRight');

    await arm.locator('.cw-cell--free').first().click();
    await (
      await openFromList(mg.page, 'Techskaner')
    )
      .getByRole('button', { name: 'Dodaj za darmo' })
      .click();
    await expect.poll(() => rowNamed('Kowal', 'Techskaner')?.bodySlot).toBe('armRight');

    await expect(countOf(sheet, 'armRight')).toHaveText('3 / 4');
    await expect(arm.locator('.cw-cell--free')).toHaveCount(1);
    const claws = cellOf(arm, 'Pazury');
    await expect(claws).toHaveAccessibleName(`Pazury — ${ARM}`);
    const scanner = cellOf(arm, 'Techskaner');
    await expect(scanner).toHaveAccessibleName(`Techskaner — ${ARM}, 2 gniazda`);
    // Wszczep na dwa gniazda leży na dwóch kolumnach siatki.
    await expect(scanner).toHaveCSS('grid-column-start', 'span 2');
    // Ikona kratki to sylwetka grupy `cw-*` (maska z `public/icons/hud/`).
    for (const cell of [claws, scanner]) {
      const icon = await cell
        .locator('.cw-cell-icon')
        .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--hud-icon'));
      expect(icon).toMatch(/\/icons\/hud\/cw-[a-z-]+\.svg/);
    }

    // Klik w kratkę: panel szczegółów pod sylwetką z pełnym opisem z Kompendium.
    await claws.click();
    await expect(claws).toHaveAttribute('aria-pressed', 'true');
    const details = sheet.getByRole('region', { name: 'Szczegóły: Pazury' });
    await expect(details).toBeVisible();
    const description = await descriptionOf(mg, rowNamed('Kowal', 'Pazury')!.compendiumId!);
    expect(description.length, 'wpis Pazurów ma opis w kompendium').toBeGreaterThan(20);
    await expect(details.locator('.cw-details-desc')).toHaveText(description);
    await expect(details.getByRole('button', { name: 'Usuń wszczep' })).toBeVisible();

    await mg.page.getByRole('button', { name: 'Zakończ montaż w to miejsce' }).click();
    await expect(mg.page.locator('.compendium-install-target')).toHaveCount(0);
  });

  test('Marek: Cyberoko z paska „Bez miejsca” do prawego oka, Pazury tylko w rękach', async () => {
    const sheet = await chromePage(marek, 'Kowal');
    const unplaced = sheet.getByRole('group', { name: 'Wszczepy bez miejsca na ciele' });
    await unplaced.getByRole('button', { name: /^Cyberoko — bez miejsca/ }).click();
    const details = sheet.getByRole('region', { name: 'Szczegóły: Cyberoko' });
    await details.getByRole('combobox').first().selectOption({ label: 'Prawe cyberoko' });
    await expect.poll(() => rowNamed('Kowal', 'Cyberoko')?.bodySlot).toBe('eyeRight');
    await expect(unplaced).toHaveCount(0);
    await expect(windowOf(sheet, 'eyeRight').locator('.cw-chip--base')).toHaveAccessibleName(
      'Cyberoko — Prawe cyberoko, cyborgizacja podstawowa',
    );

    // `limb: 'arm'` — wybór miejsca Pazurów zna tylko ręce.
    await cellOf(windowOf(sheet, 'armRight'), 'Pazury').click();
    const claws = sheet.getByRole('region', { name: 'Szczegóły: Pazury' });
    const options = await claws.getByRole('combobox').first().locator('option').allTextContents();
    expect(options.map((o) => o.trim())).toEqual(['— wybierz —', ARM, 'Lewa cyberręka']);
  });

  test('Marek: „+” ostatniej kratki i wpis na dwa gniazda — odmowa „w prawej cyberręce”', async () => {
    const sheet = await chromePage(marek, 'Kowal');
    const arm = windowOf(sheet, 'armRight');
    const before = cyberwareOf('Kowal').length;
    await arm.locator('.cw-cell--free').click();
    await expectInstallBar(marek.page, ARM, 'Kowal');
    const card = await openFromList(marek.page, 'Skaner medyczny');
    // Postać ustawia „+” (wybór wyszarzony) — zostaje wybór chirurga.
    const selects = card.locator('.compendium-assign select');
    await expect(selects.first()).toBeDisabled();
    const surgeon = selects.nth(1);
    const ask = surgeon.locator('option', { hasText: /^Iskra — Chirurgia \d+ · poproś$/ });
    await surgeon.selectOption((await ask.getAttribute('value'))!);
    await card.getByRole('button', { name: /^Zainstaluj/ }).click();
    await expect(
      marek.page.locator('.notice', {
        hasText: 'W prawej cyberręce nie ma wolnych gniazd (s. 111).',
      }),
    ).toBeVisible();
    // Odmowa przed prośbą: Ola nie dostaje karty, nic nie wchodzi.
    await expect(marek.page.locator('.notice', { hasText: 'Prośba do: Iskra' })).toHaveCount(0);
    expect(cyberwareOf('Kowal')).toHaveLength(before);
    await marek.page.getByRole('button', { name: 'Zakończ montaż w to miejsce' }).click();
  });

  test('Marek: „Usuń wszczep” w panelu zwalnia kratkę', async () => {
    const sheet = await chromePage(marek, 'Kowal');
    const arm = windowOf(sheet, 'armRight');
    await cellOf(arm, 'Pazury').click();
    const details = sheet.getByRole('region', { name: 'Szczegóły: Pazury' });
    await details.getByRole('button', { name: 'Usuń wszczep' }).click();
    await details.getByRole('button', { name: 'Tak, usuń' }).click();
    await expect.poll(() => rowNamed('Kowal', 'Pazury')).toBeUndefined();
    await expect(cellOf(arm, 'Pazury')).toHaveCount(0);
    await expect(countOf(sheet, 'armRight')).toHaveText('2 / 4');
    await expect(arm.locator('.cw-cell--free')).toHaveCount(2);
  });

  test('Ola i MG: czip bez Gniazda odmówiony, Gniazdo z „+” rzędu czipów, czip w jego kratce', async () => {
    // Ola wprost z Kompendium (bez „+”): Czip pamięci z kategorii Cyborgizacje.
    const page = ola.page;
    const eddies = eddiesOf('Iskra');
    await page.getByRole('button', { name: 'Kompendium', exact: true }).click();
    const panel = page.locator('.compendium-panel');
    const back = panel.getByRole('button', { name: '← Lista' });
    if (await back.isVisible().catch(() => false)) await back.click();
    const category = panel.locator('.compendium-category', { hasText: 'Cyborgizacje' });
    if (!(await category.getAttribute('class'))?.includes('compendium-category--active')) {
      await category.click();
    }
    await panel.getByPlaceholder('Szukaj przedmiotu…').fill('Czip pamięci');
    const card = await openFromList(page, 'Czip pamięci');
    await card.getByRole('button', { name: /^Zainstaluj/ }).click();
    await expect(
      page.locator('.notice', {
        hasText: 'Brak wolnego Gniazda czipów — jedno Gniazdo mieści jeden czip.',
      }),
    ).toBeVisible();
    expect(rowNamed('Iskra', 'Czip pamięci')).toBeUndefined();
    expect(eddiesOf('Iskra')).toBe(eddies);

    // MG: okno Sprzęgu Iskry mówi „brak Gniazd czipów”, a jego „+” montuje Gniazdo.
    const gmSheet = await chromePage(mg, 'Iskra');
    const neural = windowOf(gmSheet, 'neural');
    const used = Number((await countOf(gmSheet, 'neural').textContent())!.split('/')[0]!.trim());
    await expect(neural.locator('.cw-chips-none')).toHaveText('brak Gniazd czipów');
    await neural
      .getByRole('button', { name: 'Brak Gniazd czipów — zamontuj Gniazdo z Kompendium' })
      .click();
    await expectInstallBar(mg.page, 'Sprzęg neuralny — Gniazdo czipów', 'Iskra');
    expect(await listNames(mg.page)).toEqual(['Gniazdo czipów']);
    await (
      await openFromList(mg.page, 'Gniazdo czipów')
    )
      .getByRole('button', { name: 'Dodaj za darmo' })
      .click();
    await expect.poll(() => rowNamed('Iskra', 'Gniazdo czipów')?.chipSockets).toBe(1);
    // Gniazdo czipów zajmuje 1 z 5 gniazd Sprzęgu i daje jedno miejsce na czip.
    await expect(countOf(gmSheet, 'neural')).toHaveText(`${used + 1} / 5`);
    await expect(neural.locator('.cw-chips-label')).toHaveText('Gniazda czipów 0 / 1');
    await mg.page.getByRole('button', { name: 'Zakończ montaż w to miejsce' }).click();

    // Ola: „+” wolnego Gniazda — lista samych czipów, czip wchodzi do kratki rzędu.
    const olaSheet = await chromePage(ola, 'Iskra');
    const olaNeural = windowOf(olaSheet, 'neural');
    await olaNeural
      .getByRole('button', { name: 'Wolne Gniazdo czipów — włóż czip z Kompendium' })
      .click();
    await expectInstallBar(page, 'Gniazda czipów', 'Iskra');
    const chips = await listNames(page);
    expect(
      chips.some((name) => name.startsWith('Czip pamięci')),
      chips.join(', '),
    ).toBe(true);
    expect(
      chips.some((name) => name.startsWith('Kerenzikov')),
      chips.join(', '),
    ).toBe(false);
    await (
      await openFromList(page, 'Czip pamięci')
    )
      .getByRole('button', { name: /^Zainstaluj/ })
      .click();
    await expect.poll(() => rowNamed('Iskra', 'Czip pamięci')?.chip).toBe(true);
    expect(eddiesOf('Iskra')).toBeLessThan(eddies);
    await expect(olaNeural.locator('.cw-chips-label')).toHaveText('Gniazda czipów 1 / 1');
    await expect(cellOf(olaNeural.locator('.cw-chips'), 'Czip pamięci')).toHaveAccessibleName(
      'Czip pamięci — Gniazdo czipów',
    );
    // Czip nie zajmuje gniazda Sprzęgu.
    await expect(countOf(olaSheet, 'neural')).toHaveText(`${used + 1} / 5`);
    await page.getByRole('button', { name: 'Zakończ montaż w to miejsce' }).click();
    // Karta Iskry u MG stoi nad kartą Kowala — wąska karta to znów Kowal.
    await gmSheet.getByRole('button', { name: 'Zamknij kartę' }).click();
    await expect(gmSheet).toHaveCount(0);
  });

  test('wąska karta: bez rysunku, okna zostają', async () => {
    const sheet = await chromePage(mg, 'Kowal');
    await expect(sheet.locator('.cw-figure')).toBeVisible();
    await sheet.evaluate((el) => {
      (el as HTMLElement).style.width = '640px';
    });
    await expect(sheet.locator('.cw-figure')).toBeHidden();
    for (const id of ['eyeRight', 'armRight', 'legLeft', 'internal']) {
      await expect(windowOf(sheet, id), id).toBeVisible();
    }
    await expect(cellOf(windowOf(sheet, 'armRight'), 'Techskaner')).toBeVisible();

    for (const actor of [mg, marek, ola]) {
      expect(actor.unexpectedErrors(), actor.name).toEqual([]);
    }
  });
});
