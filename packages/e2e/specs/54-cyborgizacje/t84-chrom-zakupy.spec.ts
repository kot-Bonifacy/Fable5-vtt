import type { Locator, Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import { edLabel, escapeName } from '../../fixtures/chrom.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 84 „Cyborgizacja: intuicyjne zakupy w Kompendium, sklepie i u Medyka”
 * (`etap-84-chrom-zakupy-ux.md`, decyzje MG #1–#17 z 11–12.12.2026) na punkcie
 * `po-T6`, scena przykładowa „Zakład ripperdoca” (Doktor Kostka).
 *
 * Gracze Marek (Kowal) i Ola (Iskra) grają w Firefoksie, MG w Chromium.
 * Osiem scenariuszy etapu 84e:
 *
 * 1. Sklep Kostki bez prywatnego sprzętu (`ownGearHidden`) + dwuklik otwiera
 *    `🦾 Cyborgizacje…` + most „Wymiana” ↔ „🦾 Cyborgizacje…” + sprzedaż za 50%;
 * 2. Kompendium — filtry rodziny / `Podstawy` / `Pasuje do postaci`, sortowanie
 *    `UC ↑`/`↓`, dwa *Zmiantakty*, wiersz `Mechanika`, robocizna pod `Kup do
 *    Wyposażenia`, saldo `Portfel` i wyszarzenie przy braku ed, `? Poradnik`;
 * 3. Spójność `ChromeFit` z serwerem — brudna Cyberręka (`dirtyFoundation`),
 *    *Pazury* (`bioLimb`) i *Wysuwana broń biała* bez broni białej (`missingBuiltIn`);
 * 4. Poziom sklepu 1 i `+` na pustej prawej cyberręce z dala od Medyka — jasny
 *    komunikat o wymaganym poziomie 2 (Zawodowe);
 * 5. Okno Medyka — 4 stałe zakładki i dynamiczne `Oczyszczenie`, Człowieczeństwo/EMP,
 *    gniazda, ryzyko porażki, brak tautologii `MISSING_FOUNDATION`, skrót do podstawy
 *    na półce i w `Z plecaka`, przejście `podstawa → opcje` po montażu, wolne gniazda
 *    w `Miejsce` i ostrzeżenie o parowaniu (`pairedWarning`);
 * 6. Czipy „Bez operacji” z półki Medyka „Kup do plecaka” (także bez Gniazda czipów)
 *    + targ Fixera (`CounterHaggle` z samymi rabatami procentowymi) działający tylko
 *    na `Z półki`, nie na robociźnie w `Z plecaka`, i schodzący po transakcji;
 * 7. Karta postaci — wkładanie Czipu pamięci z Plecaka i Czipu Umiejętności z paska
 *    „W plecaku (czeka na montaż)” na zakładce „Cyborgizacje”, `Wszczep u Medyka…`
 *    z pre-selekcją `Z plecaka` oraz skróty `? Poradnik` (karta i okno Medyka);
 * 8. MG w `MerchantSection` Kostki (osobny licznik chromu i ostrzeżenie „Między
 *    sesjami”) oraz brudny chrom odkupiony w „Wymianie” z ostrzeżeniem i `ChromeFit`
 *    w `ItemInfoPopover`.
 */

const SCENE = 'Zakład ripperdoca';
const DOCTOR = 'Doktor Kostka';
const G = 64;
const ARM = 'Prawa cyberręka';
const SCREENSHOTS = process.env.E2E_SHOTS_DIR;

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

interface CyberwareRow {
  id: string;
  name: string;
  compendiumId?: string;
  bodySlot?: string;
  chip?: boolean;
  skillId?: string;
  [key: string]: unknown;
}

interface GearRow {
  id: string;
  name: string;
  notes?: string;
  compendiumId?: string;
  qty: number;
  dirty?: boolean;
  skillId?: string;
  [key: string]: unknown;
}

interface SheetData {
  eddies: number;
  humanityCurrent: number;
  stats: Record<string, number>;
  skills: Record<string, number>;
  roleId: string;
  roleAbilityRank: number;
  weapons: { id: string; name: string; compendiumId?: string; [key: string]: unknown }[];
  cyberware: CyberwareRow[];
  gear: GearRow[];
  haggle?: { dealId: string; discount: number; merchantId?: string } | null;
  counterHaggle?: { merchantId: string; won: boolean } | null;
  [key: string]: unknown;
}

const tokenRow = (name: string) =>
  queryOne<{ id: string; characterId: string; x: number; y: number }>(
    'SELECT t.id, t.characterId, t.x, t.y FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;

const cardOfId = (id: string): SheetData =>
  JSON.parse(
    queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', id)!.data,
  ) as SheetData;

const kowal = () => cardOfId(characterId('Kowal'));
const iskra = () => cardOfId(characterId('Iskra'));
const kostka = () => cardOfId(tokenRow(DOCTOR).characterId);

const gearQty = (card: SheetData, entryId: string): number =>
  card.gear.filter((row) => row.compendiumId === entryId).reduce((sum, row) => sum + row.qty, 0);

const chromeRows = (card: SheetData, entryId: string): CyberwareRow[] =>
  card.cyberware.filter((row) => row.compendiumId === entryId);

const centreOf = (name: string) => {
  const token = tokenRow(name);
  return { x: token.x + G / 2, y: token.y + G / 2 };
};

/** Czeka, aż magazyn `token` klienta zna figurę w położeniu z bazy (pułapka 79z). */
async function clientSeesFigure(page: Page, name: string): Promise<void> {
  const token = tokenRow(name);
  await expect
    .poll(
      () =>
        page.evaluate(
          ({ id, x, y }) => {
            const state = window.__vttE2E?.stores.token?.getState() as
              { tokens: Record<string, { x: number; y: number }> } | undefined;
            const seen = state?.tokens[id];
            return seen !== undefined && seen.x === x && seen.y === y;
          },
          { id: token.id, x: token.x, y: token.y },
        ),
      { timeout: 20_000, message: `${name}: klient zna figurę w miejscu z bazy` },
    )
    .toBe(true);
}

/** Prawy klik w figurę Kostki i wybranie pozycji z menu kontekstowego. */
async function openKostkaMenu(actor: Actor, itemLabel: string | RegExp): Promise<void> {
  const page = actor.page;
  await closeNotices(page);
  await clientSeesFigure(page, DOCTOR);
  await page.keyboard.press('Escape');
  await centreCamera(page, centreOf(DOCTOR));
  await page.waitForTimeout(400);
  await clickOnMap(page, centreOf(DOCTOR), 'right');
  const menu = page.locator('.context-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: itemLabel }).click();
}

/** Podwójny klik w figurę Kostki na płótnie mapy. */
async function doubleClickKostka(actor: Actor): Promise<void> {
  const page = actor.page;
  await closeNotices(page);
  await clientSeesFigure(page, DOCTOR);
  await page.keyboard.press('Escape');
  await centreCamera(page, centreOf(DOCTOR));
  await page.waitForTimeout(400);
  const { x, y } = await worldToClient(page, centreOf(DOCTOR));
  await page.mouse.move(x - 4, y - 4);
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.dblclick(x, y);
}

const clinicWindow = (actor: Actor): Locator =>
  actor.page.getByRole('region', { name: `Cyborgizacje: ${DOCTOR}` });

const exchangeWindow = (actor: Actor): Locator =>
  actor.page.locator('section[aria-label="Wymiana"]');

const clinicTab = (window: Locator, label: string): Locator =>
  window.getByRole('tab', { name: new RegExp(`^${escapeName(label)}`) });

const clinicOption = (window: Locator, name: string): Locator =>
  window.getByRole('option', { name: new RegExp(`^${escapeName(name)}`) });

async function closeClinic(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: 'Zamknij cyborgizacje' });
  if (await close.isVisible().catch(() => false)) await close.click();
}

async function closeExchange(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: 'Zamknij okno wymiany' });
  if (await close.isVisible().catch(() => false)) await close.click();
}

async function closeGuide(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: 'Zamknij poradnik' });
  if (await close.isVisible().catch(() => false)) await close.click();
}

async function openChromeCompendiumList(actor: Actor): Promise<Locator> {
  const page = actor.page;
  await page.getByRole('button', { name: 'Kompendium', exact: true }).click();
  const panel = page.locator('.compendium-panel');
  const back = panel.getByRole('button', { name: '← Lista' });
  if (await back.isVisible().catch(() => false)) await back.click();
  const clearInstall = panel.getByRole('button', { name: 'Zakończ montaż w to miejsce' });
  if (await clearInstall.isVisible().catch(() => false)) await clearInstall.click();
  const category = panel.locator('.compendium-category', { hasText: 'Cyborgizacje' });
  if (!(await category.getAttribute('class'))?.includes('compendium-category--active')) {
    await category.click();
  }
  await panel.getByPlaceholder('Szukaj przedmiotu…').fill('');
  const clearFilters = panel.getByRole('button', { name: 'Zdejmij filtry cyborgizacji' });
  if (await clearFilters.isVisible().catch(() => false)) await clearFilters.click();
  return panel;
}

test.describe.serial('t84 zakupy cyborgizacji: sklep, Kompendium, Medyk i plecak @szybkie', () => {
  test.describe.configure({ timeout: 5 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;
  let kostkaAt = { x: 0, y: 0 };
  let kowalNearKostka = { x: 0, y: 0 };
  let iskraNearKostka = { x: 0, y: 0 };

  async function moveToken(name: string, x: number, y: number): Promise<void> {
    const token = tokenRow(name);
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: token.id, x, y, final: true }),
      `token:move ${name}`,
    );
    await expect
      .poll(
        () => Math.abs(tokenRow(name).x - x) <= G / 2 && Math.abs(tokenRow(name).y - y) <= G / 2,
      )
      .toBe(true);
  }

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;

    const created = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'zaklad-ripperdoca' }),
      'scene:from-template',
    );
    const doctor = tokenRow(DOCTOR);
    kostkaAt = { x: doctor.x, y: doctor.y };
    kowalNearKostka = { x: kostkaAt.x - 1.5 * G, y: kostkaAt.y };
    iskraNearKostka = { x: kostkaAt.x, y: kostkaAt.y - G };

    // Obie postacie graczy stawiamy przed `scene:activate`, żeby `bringPartyToScene`
    // nie dokładało duplikatów (pułapka z 09.12 w `testy`). Iskra zaczyna z dala od
    // lady (w poczekalni), więc w scenariuszach 1–5 jedynym Medykiem obok Kowala
    // jest Doktor Kostka; w scenariuszu 6 podchodzi pod ladę jako Fixer.
    for (const [name, player, x, y] of [
      ['Kowal', 'Marek', kowalNearKostka.x, kowalNearKostka.y],
      ['Iskra', 'Ola', 8 * G, 9.5 * G],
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

    // Zapas eurodolców dla Kowala, Iskry i kasy skupu Doktora Kostki.
    for (const [id, balance] of [
      [characterId('Kowal'), 50_000],
      [characterId('Iskra'), 50_000],
      [doctor.characterId, 50_000],
    ] as const) {
      dataOf(await emitAck(gm, 'economy:adjust', { characterId: id, balance }), 'economy:adjust');
    }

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

  test('1. Sklep Kostki bez prywatnego sprzętu, dwuklik otwiera Cyborgizacje, most okien i sprzedaż za 50%', async () => {
    // Kowal ma w plecaku czysty Biomonitor (1 000 ed) do sprzedaży Kostce za 50% (500 ed).
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            gear: [
              ...kowal().gear,
              {
                id: 't84-sell-bio',
                name: 'Biomonitor',
                notes: '',
                compendiumId: 'cyberware.biomonitor',
                qty: 1,
              },
            ],
          },
        },
      }),
      'character:update (Biomonitor na sprzedaż)',
    );

    // „Wymiana” z menu figury: brak prywatnej broni i kurtki Kostki (`ownGearHidden`),
    // widoczny baner-most kierujący do „🦾 Cyborgizacje…”.
    await openKostkaMenu(marek, /Wymiana…/);
    const exchange = exchangeWindow(marek);
    await expect(exchange).toBeVisible();
    await expect(exchange).toHaveAttribute('data-exchange-mode', 'merchant');
    const shelfZone = exchange.locator('.trade-zone[data-exchange-drop="shelf"]');
    await expect(shelfZone.locator('.item-tile[data-item-name]')).toHaveCount(0);
    await expect(shelfZone).toContainText('Brak innego towaru poza cyborgizacjami.');
    for (const privateItem of ['Ciężki pistolet', 'Strzelba', 'Lekki kombinezon', 'Zgrzyt']) {
      await expect(shelfZone).not.toContainText(privateItem);
    }

    const banner = exchange.getByTestId('merchant-chrome-banner');
    await expect(banner).toBeVisible();
    if (SCREENSHOTS) {
      await marek.page.screenshot({ path: `${SCREENSHOTS}/84e-1-wymiana-kostka-ff.png` });
    }
    await banner.getByRole('button', { name: '🦾 Otwórz Cyborgizacje' }).click();

    // Most zostawia oba okna otwarte (decyzja MG #6).
    const clinic = clinicWindow(marek);
    await expect(clinic).toBeVisible();
    await expect(exchange).toBeVisible();

    await closeClinic(marek.page);
    await closeExchange(marek.page);
    await expect(clinic).toHaveCount(0);
    await expect(exchange).toHaveCount(0);

    // Dwuklik na figurze ripperdoca z samą półką chromu otwiera od razu „🦾 Cyborgizacje…”.
    await doubleClickKostka(marek);
    await expect(clinic).toBeVisible();
    await expect(exchange).toHaveCount(0);

    // Przycisk „🤝 Sprzedaj chrom…” w nagłówku okna Medyka otwiera „Wymianę” (oba otwarte).
    await clinic.getByRole('button', { name: '🤝 Sprzedaj chrom…' }).click();
    await expect(exchange).toBeVisible();
    await expect(exchange).toHaveAttribute('data-exchange-mode', 'merchant');
    await expect(clinic).toBeVisible();

    // Sprzedaż Biomonitora za 50% ceny katalogowej (1 000 × 50% = 500 ed).
    const before = { kowal: kowal().eddies, kostka: kostka().eddies };
    const bioTile = exchange
      .locator('.trade-inventory .item-tile[data-item-name="Biomonitor"]')
      .first();
    await expect(bioTile).toBeVisible({ timeout: 15_000 });
    await bioTile.dblclick();
    await expect(exchange.getByTestId('exchange-total')).toContainText('dostajesz 500 ed');
    await exchange.getByRole('button', { name: 'Zapłać' }).click();
    await expect.poll(() => kowal().eddies).toBe(before.kowal + 500);
    expect(kostka().eddies).toBe(before.kostka - 500);
    expect(gearQty(kowal(), 'cyberware.biomonitor')).toBe(0);
    await expect(shelfZone.locator('.item-tile[data-item-name="Biomonitor"]')).toBeVisible({
      timeout: 15_000,
    });

    // Decyzja MG #7: nawet po odkupie przedmiotu (półka niepusta) dwuklik na ripperdocu
    // z asortymentem wyłącznie `cyberware` dalej otwiera „🦾 Cyborgizacje…”.
    await closeExchange(marek.page);
    await closeClinic(marek.page);
    await doubleClickKostka(marek);
    await expect(clinic).toBeVisible();
    await expect(exchange).toHaveCount(0);
    await closeClinic(marek.page);
  });

  test('2. Kompendium: filtry rodziny/Podstawy/Pasuje, UC ↑/↓, dwa Zmiantakty, Mechanika, robocizna, Portfel i Poradnik', async () => {
    const panel = await openChromeCompendiumList(marek);
    const filters = panel.getByRole('group', { name: 'Filtry cyborgizacji' });
    await expect(filters).toBeVisible();

    // Filtr rodziny: Cyberoptyka.
    await filters
      .getByRole('combobox', { name: 'Rodzina cyborgizacji' })
      .selectOption('cyberoptics');
    const opticNames = (await panel.locator('.compendium-row-name').allTextContents()).map((t) =>
      t.trim(),
    );
    expect(opticNames).toContain('Cyberoko');
    expect(opticNames).not.toContain('Cyberręka');
    await filters.getByRole('combobox', { name: 'Rodzina cyborgizacji' }).selectOption('');

    // Przełącznik „Podstawy”: dokładnie 5 podstaw, każda ma „Podstawa” w meta.
    await filters.locator('[data-chrome-filter="foundations"]').click();
    await expect(panel.locator('.compendium-row')).toHaveCount(5);
    const foundationMetas = await panel.locator('.compendium-row-meta').allTextContents();
    for (const meta of foundationMetas) expect(meta).toContain('Podstawa');
    await filters.locator('[data-chrome-filter="foundations"]').click();

    // Przełącznik „Pasuje do postaci”: Kowal nie ma cyberręki, więc Techskaner znika,
    // a Biomonitor i Pazury (ręka biologiczna) zostają.
    await filters.locator('[data-chrome-filter="fits"]').click();
    const fitNames = (await panel.locator('.compendium-row-name').allTextContents()).map((t) =>
      t.trim(),
    );
    expect(fitNames).toContain('Biomonitor');
    expect(fitNames).toContain('Pazury');
    expect(fitNames).not.toContain('Techskaner');
    await filters.getByRole('button', { name: 'Zdejmij filtry cyborgizacji' }).click();

    // Sortowanie po UC: pierwszy klik rosnąco (`UC ↑`), drugi malejąco (`UC ↓`).
    const ucSort = panel.locator('[data-sort="stat"]');
    await ucSort.click();
    await expect(ucSort).toHaveText('UC ↑');
    await expect(panel.locator('.compendium-row-meta').first()).toContainText('UC 0');
    await ucSort.click();
    await expect(ucSort).toHaveText('UC ↓');
    await expect(panel.locator('.compendium-row-meta').first()).not.toContainText('UC 0');
    await panel.locator('[data-sort="default"]').click();

    // Dwa wpisy „Zmiantakty” odróżnialne już na liście po rodzinie w `.compendium-row-meta`.
    await panel.getByPlaceholder('Szukaj przedmiotu…').fill('Zmiantakty');
    await expect(panel.locator('.compendium-row')).toHaveCount(2);
    const twinMetas = await panel.locator('.compendium-row-meta').allTextContents();
    expect(twinMetas.some((meta) => meta.includes('Cybermoda'))).toBe(true);
    expect(twinMetas.some((meta) => meta.includes('Cyberoptyka'))).toBe(true);

    // Karta wpisu (poziom 2 — widoczny dla gracza): wiersz „Mechanika”, robocizna pod
    // „Kup do Wyposażenia” i saldo „Portfel” (oraz opis fabularny dla Biomonitora).
    const bioCard = await compendiumEntry(marek, 'Biomonitor');
    await expect(bioCard.locator('.compendium-stat', { hasText: 'Mechanika' })).toContainText(
      'opis przy stole — VTT tego nie liczy',
    );
    const card = await compendiumEntry(marek, 'Cyberręka');
    await expect(card.locator('.compendium-stat', { hasText: 'Mechanika' })).toContainText(
      'podstawa (4 gniazda); pięść w bijatyce min. 2k6',
    );
    await expect(card.locator('.compendium-note').last()).toContainText(
      `Montaż z Wyposażenia kosztuje dodatkowo ${edLabel(10_000)} robocizny (PT 17); z półki Medyka operacja jest w cenie.`,
    );
    const wallet = card.locator('.compendium-wallet');
    await expect(wallet).toContainText('Portfel:');
    const buyBtn = card.getByRole('button', { name: /^Kup do Wyposażenia/ });
    await expect(buyBtn).toBeEnabled();
    if (SCREENSHOTS) {
      await marek.page.screenshot({ path: `${SCREENSHOTS}/84e-2-kompendium-cyberreka-ff.png` });
    }

    // Brak gotówki: saldo spada i przycisk zakupu wyszarza się.
    const savedEddies = kowal().eddies;
    dataOf(
      await emitAck(gm, 'economy:adjust', { characterId: characterId('Kowal'), balance: 500 }),
      'economy:adjust (mało ed)',
    );
    await expect(wallet).toContainText('Portfel: 500 ed');
    await expect(buyBtn).toBeDisabled();
    await expect(buyBtn).toHaveAttribute('title', /Za mało eurodolców/);
    dataOf(
      await emitAck(gm, 'economy:adjust', {
        characterId: characterId('Kowal'),
        balance: savedEddies,
      }),
      'economy:adjust (powrót ed)',
    );
    await expect(buyBtn).toBeEnabled();

    // „? Poradnik” w Kompendium otwiera Poradnik na zakładce „Cyborgizacja”.
    await card.getByRole('button', { name: '? Poradnik' }).click();
    const guide = marek.page.getByRole('region', { name: 'Poradnik' });
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('tab', { name: 'Cyborgizacja' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await closeGuide(marek.page);
  });

  test('3. Spójność ChromeFit: brudna Cyberręka, Pazury (bioLimb) i Wysuwana broń biała (missingBuiltIn)', async () => {
    const originalWeapons = kowal().weapons;
    const baseGear = kowal().gear.filter((row) => row.compendiumId !== 'cyberware.cyberreka');

    // (a) Brudna Cyberręka w plecaku (`dirty: true`) → przy Cyberdeku ostrzeżenie `dirtyFoundation`.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            gear: [
              ...baseGear,
              {
                id: 't84-dirty-arm',
                name: 'Cyberręka',
                notes: '',
                compendiumId: 'cyberware.cyberreka',
                qty: 1,
                dirty: true,
              },
            ],
          },
        },
      }),
      'character:update (brudna Cyberręka)',
    );
    let card = await compendiumEntry(marek, 'Cyberdek');
    await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--warn/);
    await expect(card.locator('.compendium-fit')).toContainText(
      'Podstawa w plecaku jest brudna (Cyberręka) — najpierw Oczyszczenie u Medyka.',
    );

    // (b) Pazury (`bioLimb`): spójny opis „Wymaga” i werdykt „✓ Pasuje do zwykłej (biologicznej) ręki”.
    card = await compendiumEntry(marek, 'Pazury');
    await expect(card.locator('.compendium-stat', { hasText: 'Wymaga' })).toContainText(
      'Cyberręka (podstawa) · 1 gniazdo — lub jako jedyna opcja w zwykłej ręce',
    );
    await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--ok/);
    await expect(card.locator('.compendium-fit')).toContainText(
      'Pasuje do zwykłej (biologicznej) ręki — zajmie jedyne miejsce.',
    );

    // (c) Wysuwana broń biała (poziom 3 — na chwilę podnosimy poziom sklepu kampanii)
    // z czystą Cyberręką w plecaku, ale bez jednoręcznej broni białej w ekwipunku
    // → werdykt `missingBuiltIn` ostrzega przed zakupem.
    const originalTier =
      queryOne<{ shopTier: number }>('SELECT shopTier FROM Campaign WHERE name = ?', 'Nocna zmiana')
        ?.shopTier ?? 2;
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            weapons: [],
            gear: [
              ...baseGear,
              {
                id: 't84-clean-arm-fit',
                name: 'Cyberręka',
                notes: '',
                compendiumId: 'cyberware.cyberreka',
                qty: 1,
              },
            ],
          },
        },
      }),
      'character:update (czysta Cyberręka bez broni białej)',
    );
    dataOf(await emitAck(gm, 'shop:tier', { tier: 3 }), 'shop:tier 3 dla Wysuwanej broni białej');
    try {
      card = await compendiumEntry(marek, 'Wysuwana broń biała');
      await expect(card.locator('.compendium-fit')).toHaveClass(/compendium-fit--warn/);
      await expect(card.locator('.compendium-fit')).toContainText(
        'Na montaż potrzebujesz jeszcze: jednoręcznej broni białej',
      );
    } finally {
      dataOf(await emitAck(gm, 'shop:tier', { tier: originalTier }), 'shop:tier powrót po kroku 3');
      dataOf(
        await emitAck(gm, 'character:update', {
          characterId: characterId('Kowal'),
          patch: {
            data: {
              weapons: originalWeapons.filter((row) => !row.id.startsWith('bare-hands.')),
              gear: baseGear,
            },
          },
        }),
        'character:update (sprzątanie po 3)',
      );
    }
  });

  test('4. Poziom sklepu 1 i „+” na pustej prawej cyberręce wyjaśnia blokadę poziomu 2 (Zawodowe)', async () => {
    const originalTier =
      queryOne<{ shopTier: number }>('SELECT shopTier FROM Campaign WHERE name = ?', 'Nocna zmiana')
        ?.shopTier ?? 2;

    // Odstawiamy Kowala z dala od Kostki (i od Iskry), żeby „+” prowadziło do Kompendium,
    // i obniżamy poziom sklepu kampanii do 1 (Uliczne).
    await moveToken('Kowal', 12 * G, 11 * G);
    await clientSeesFigure(marek.page, 'Kowal');
    dataOf(await emitAck(gm, 'shop:tier', { tier: 1 }), 'shop:tier 1');
    try {
      const sheet = await openSheet(marek, 'Kowal');
      await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
      const armWindow = sheet.locator('[data-cw-window="armRight"]');
      const plusBtn = armWindow.getByRole('button', {
        name: `${ARM}: brak cyborgizacji podstawowej — kup w Kompendium`,
      });
      await expect(plusBtn).toBeVisible();
      await plusBtn.click();

      const panel = marek.page.locator('.compendium-panel');
      await expect(panel).toContainText(
        `Cyborgizacje w miejsce „${ARM}” wymagają poziomu sklepu 2 (Zawodowe) — kampania ma odblokowany 1 (Uliczne).`,
      );
      await expect(panel).not.toContainText('Nic w Kompendium nie pasuje');
      await panel.getByRole('button', { name: 'Pokaż wszystkie cyborgizacje' }).click();
      await closeSheet(marek.page);
    } finally {
      // Powrót na poziom sklepu kampanii i z powrotem pod ladę Kostki.
      dataOf(await emitAck(gm, 'shop:tier', { tier: originalTier }), 'shop:tier powrót');
      await moveToken('Kowal', kowalNearKostka.x, kowalNearKostka.y);
      await clientSeesFigure(marek.page, 'Kowal');
    }
  });

  test('5. Okno Medyka: 4 stałe + dynamiczne Oczyszczenie, kontekst, skrót do podstawy, podstawa → opcje i para', async () => {
    // Ustawiamy Cyberoko Kowala w prawym oku (`eyeRight`), żeby sprawdziło `pairedWarning`.
    const placedChrome = kowal().cyberware.map((row) =>
      row.compendiumId === 'cyberware.cyberoko' ? { ...row, bodySlot: 'eyeRight' } : row,
    );
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: { data: { cyberware: placedChrome } },
      }),
      'character:update (Cyberoko w eyeRight)',
    );

    await openKostkaMenu(marek, /Cyborgizacje…/);
    const clinic = clinicWindow(marek);
    await expect(clinic).toBeVisible();

    // Czysta wizyta: dokładnie 4 stałe zakładki, brak „Oczyszczenia” i „Z ciała”.
    await expect(clinic.getByRole('tab')).toHaveCount(4);
    for (const label of ['Z półki', 'Z plecaka', 'Wyjęcie', 'Terapia']) {
      await expect(clinicTab(clinic, label)).toBeVisible();
    }
    await expect(clinicTab(clinic, 'Oczyszczenie')).toHaveCount(0);
    await expect(clinicTab(clinic, 'Z ciała')).toHaveCount(0);

    // Wiersz kontekstu pacjenta: gotówka, Człowieczeństwo i EMP.
    const cash = clinic.locator('.clinic-cash');
    await expect(cash).toContainText('Gotówka:');
    await expect(cash).toContainText('Człowieczeństwo:');
    await expect(cash).toContainText('(EMP ');

    // Dynamiczne pojawienie się zakładki „Oczyszczenie” po trafieniu brudnego wszczepu do plecaka.
    const cleanGearBefore = kowal().gear;
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            gear: [
              ...cleanGearBefore,
              {
                id: 't84-dirty-eye',
                name: 'Cyberoko',
                notes: '',
                compendiumId: 'cyberware.cyberoko',
                qty: 1,
                dirty: true,
              },
            ],
          },
        },
      }),
      'character:update (brudne Cyberoko)',
    );
    await expect(clinicTab(clinic, 'Oczyszczenie')).toBeVisible({ timeout: 15_000 });
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: { data: { gear: cleanGearBefore } },
      }),
      'character:update (zdjęcie brudnego Cyberoka)',
    );
    await expect(clinicTab(clinic, 'Oczyszczenie')).toHaveCount(0, { timeout: 15_000 });

    // Zablokowany Techskaner bez Cyberręki: metadane gniazd/UC, ryzyko porażki,
    // brak tautologii i klikalny skrót do Cyberręki na półce.
    await clinicTab(clinic, 'Z półki').click();
    await clinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Techskaner');
    await clinicOption(clinic, 'Techskaner').first().click();
    await expect(clinic.locator('.chrome-clinic-about')).toContainText('zajmuje 2 gniazda');
    await expect(clinic.locator('.chrome-clinic-about')).toContainText('UC ');
    await expect(clinic.locator('.chrome-clinic-test')).toHaveText('Test Medyka PT 15');
    await expect(clinic.locator('.chrome-clinic-risk')).toContainText(
      'porażka niszczy wszczep, bez zwrotu',
    );
    await expect(clinic.locator('.chrome-clinic-problem')).toHaveText(
      'W prawej ręce nie ma Cyberręki — najpierw wszczep Cyberrękę (s. 111).',
    );
    await clinic.getByRole('button', { name: 'Wybierz na półce: Cyberręka →' }).click();
    await expect(clinicOption(clinic, 'Cyberręka').first()).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(clinic.locator('.chrome-clinic-about')).toContainText('daje 4 gniazda');

    // Po pojawieniu się czystej Cyberręki w plecaku skrót przy zablokowanej opcji
    // kieruje prosto do zakładki „Z plecaka”.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            gear: [
              ...cleanGearBefore,
              {
                id: 't84-pack-arm',
                name: 'Cyberręka',
                notes: '',
                compendiumId: 'cyberware.cyberreka',
                qty: 1,
              },
            ],
          },
        },
      }),
      'character:update (Cyberręka w plecaku)',
    );
    await clinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Techskaner');
    await clinicOption(clinic, 'Techskaner').first().click();
    const toPackShortcut = clinic.getByRole('button', {
      name: 'Przejdź do „Z plecaka”: Cyberręka →',
    });
    await expect(toPackShortcut).toBeVisible({ timeout: 15_000 });
    await toPackShortcut.click();
    await expect(clinicTab(clinic, 'Z plecaka')).toHaveAttribute('aria-selected', 'true');
    await expect(clinicOption(clinic, 'Cyberręka').first()).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await closeClinic(marek.page);

    // „+” na pustej prawej ręce przy Kostce → montaż Cyberręki → automatyczne przejście
    // filtra `spot` z „(podstawa)” na „(opcje)” i licznik wolnych gniazd w „Miejsce”.
    const sheet = await openSheet(marek, 'Kowal');
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await sheet
      .locator('[data-cw-window="armRight"]')
      .getByRole('button', { name: `${ARM}: brak cyborgizacji podstawowej — wszczep u Medyka` })
      .click();
    await expect(clinic).toBeVisible();
    await expect(clinic.locator('.compendium-install-target')).toContainText(
      `Miejsce: ${ARM} (podstawa)`,
    );
    await expect(clinicTab(clinic, 'Z plecaka')).toHaveAttribute('aria-selected', 'true');
    await clinicOption(clinic, 'Cyberręka').first().click();
    // Test montażu Kostki: 9 (+ TECH 8 + Chirurgia 10 > PT 17); UC 2k6 = 1 + 1.
    scriptDice([9, 1, 1]);
    await clinic.getByRole('button', { name: `Wszczep — ${edLabel(10_000)}` }).click();
    await expect
      .poll(
        () => chromeRows(kowal(), 'cyberware.cyberreka').some((r) => r.bodySlot === 'armRight'),
        {
          timeout: 20_000,
        },
      )
      .toBe(true);
    expect(pendingDice()).toBe('');

    // Filtr miejsca przeszedł automatycznie na opcje prawej ręki.
    await expect(clinic.locator('.compendium-install-target')).toContainText(
      `Miejsce: ${ARM} (opcje)`,
      { timeout: 20_000 },
    );
    await clinicTab(clinic, 'Z półki').click();
    await clinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Techskaner');
    const scanner = clinicOption(clinic, 'Techskaner').first();
    await expect(scanner).toBeVisible();
    await expect(scanner).not.toHaveClass(/chrome-clinic-item--blocked/);
    await scanner.click();
    await expect(
      clinic.getByRole('combobox', { name: 'Miejsce' }).locator('option[value="armRight"]'),
    ).toHaveText(`${ARM} (4/4 wolne)`);

    // Zdejmujemy filtr miejsca i sprawdzamy ostrzeżenie o parowaniu przy 1 Cyberoku,
    // a także filtr „Ukryj zablokowane” i sortowanie półki Medyka.
    await clinic.getByRole('button', { name: 'Pokaż wszystkie miejsca' }).click();
    await clinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Poprawa obrazu');
    await clinicOption(clinic, 'Poprawa obrazu').first().click();
    await expect(clinic.locator('.chrome-clinic-paired')).toContainText(
      'Działa dopiero w parze — potrzebujesz drugiego Cyberoka.',
    );
    await expect(clinic.getByRole('button', { name: /^Kup i wszczep — / })).toBeEnabled();
    if (SCREENSHOTS) {
      await marek.page.screenshot({ path: `${SCREENSHOTS}/84e-3-medyk-okno-ff.png` });
    }

    await clinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('');
    const hideBlocked = clinic.getByRole('checkbox', { name: 'Ukryj zablokowane' });
    await hideBlocked.check();
    await expect(clinic.locator('.chrome-clinic-item--blocked')).toHaveCount(0);
    await hideBlocked.uncheck();
    const sortSelect = clinic.getByRole('combobox', { name: 'Sortuj pozycje' });
    await sortSelect.selectOption('price');
    await expect(clinic.locator('.chrome-clinic-group')).toHaveCount(0);
    await sortSelect.selectOption('default');
    await expect(clinic.locator('.chrome-clinic-group').first()).toBeVisible();

    await closeClinic(marek.page);
    await closeSheet(marek.page);
  });

  test('6. Czipy „Kup do plecaka” z półki Medyka i targ Fixera wyłącznie na „Z półki” (decyzje MG #1 i #2)', async () => {
    // (a) Kowal bez Gniazda czipów: Czip pamięci ma „Kup i wszczep” zablokowane,
    // a „Kup do plecaka” aktywne i bez utraty Człowieczeństwa.
    await openKostkaMenu(marek, /Cyborgizacje…/);
    const marekClinic = clinicWindow(marek);
    await clinicTab(marekClinic, 'Z półki').click();
    await marekClinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Czip pamięci');
    await clinicOption(marekClinic, 'Czip pamięci').first().click();

    await expect(
      marekClinic.getByRole('button', { name: `Kup i wszczep — ${edLabel(100)}` }),
    ).toBeDisabled();
    const toGearBtn = marekClinic.getByRole('button', { name: `Kup do plecaka — ${edLabel(100)}` });
    await expect(toGearBtn).toBeEnabled();

    const beforeKowal = {
      eddies: kowal().eddies,
      humanity: kowal().humanityCurrent,
      kostka: kostka().eddies,
    };
    await toGearBtn.click();
    await expect.poll(() => gearQty(kowal(), 'cyberware.czip-pamieci')).toBe(1);
    expect(kowal().eddies).toBe(beforeKowal.eddies - 100);
    expect(kowal().humanityCurrent).toBe(beforeKowal.humanity);
    expect(kostka().eddies).toBe(beforeKowal.kostka + 100);

    // Zwykły wszczep (Biomonitor) nie dostaje przycisku „Kup do plecaka”.
    await marekClinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Biomonitor');
    await clinicOption(marekClinic, 'Biomonitor').first().click();
    await expect(marekClinic.getByRole('button', { name: /^Kup do plecaka/ })).toHaveCount(0);
    await closeClinic(marek.page);

    // (b) Fixer (Iskra podchodzi pod ladę Kostki) widzi pasek `CounterHaggle` z samymi
    // rabatami procentowymi; rabat 10% działa na „Z półki”, nie na robociźnie w „Z plecaka”,
    // i schodzi po zakupie z półki.
    const iskraBefore = iskra();
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Iskra'),
        patch: {
          data: {
            roleId: 'fixer',
            roleAbilityRank: 9,
            formerRoles: [],
            stats: { ...iskraBefore.stats, cool: 8 },
            skills: { ...iskraBefore.skills, trading: 6 },
            gear: [
              ...iskraBefore.gear.filter((row) => row.compendiumId !== 'cyberware.cyberoko'),
              {
                id: 't84-iskra-eye',
                name: 'Cyberoko',
                notes: '',
                compendiumId: 'cyberware.cyberoko',
                qty: 1,
              },
            ],
          },
        },
      }),
      'character:update (Iskra Fixer R9 + Cyberoko w plecaku)',
    );
    await moveToken('Iskra', iskraNearKostka.x, iskraNearKostka.y);
    await clientSeesFigure(ola.page, 'Iskra');

    await openKostkaMenu(ola, /Cyborgizacje…/);
    const olaClinic = clinicWindow(ola);
    await clinicTab(olaClinic, 'Z półki').click();

    const haggleBar = olaClinic.getByTestId('counter-haggle');
    await expect(haggleBar).toBeVisible({ timeout: 15_000 });
    const dealSelect = haggleBar.getByRole('combobox', { name: 'Targ' });
    const dealLabels = (await dealSelect.locator('option').allTextContents()).map((t) => t.trim());
    // Decyzja MG #2: tylko rabaty procentowe (bez „Szósta sztuka gratis” / rat / podwyżki).
    expect(dealLabels).toEqual(['Dziesięć procent', 'Dwadzieścia procent']);
    await dealSelect.selectOption('percent10');

    // Rzut sporny: Iskra (CHA 8 + Handel 6 + Znajomości 9 + 9 = 32) vs Kostka (5 + 7 + 2 = 14).
    scriptDice([9, 2]);
    await haggleBar.getByRole('button', { name: 'Targuj się' }).click();
    await expect(olaClinic.getByTestId('counter-haggle-result')).toContainText('wygrane', {
      timeout: 20_000,
    });
    expect(pendingDice()).toBe('');
    await closeNotices(ola.page);

    // Ceny na „Z półki” spadają o 10% (przekreślona bazowa + po rabacie), a robocizna
    // w „Z plecaka” zostaje po pełnym cenniku (5 000 ed).
    await olaClinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Biomonitor');
    const bioRow = clinicOption(olaClinic, 'Biomonitor').first();
    await expect(bioRow.locator('.chrome-clinic-price-listed')).toHaveText(edLabel(1_000), {
      timeout: 20_000,
    });
    await expect(bioRow.locator('.chrome-clinic-price-current')).toHaveText(edLabel(900));
    if (SCREENSHOTS) {
      await ola.page.screenshot({ path: `${SCREENSHOTS}/84e-4-medyk-targ-fixera-ff.png` });
    }

    await clinicTab(olaClinic, 'Z plecaka').click();
    const eyePackRow = clinicOption(olaClinic, 'Cyberoko').first();
    await expect(eyePackRow.locator('.chrome-clinic-price-listed')).toHaveCount(0);
    await expect(eyePackRow.locator('.chrome-clinic-price-current')).toHaveText(edLabel(5_000));

    // Zakup Biomonitora z półki po rabacie 900 ed (UC 0 → tylko 1 kość Testu montażu Kostki).
    await clinicTab(olaClinic, 'Z półki').click();
    await olaClinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Biomonitor');
    await clinicOption(olaClinic, 'Biomonitor').first().click();
    const iskraCash = iskra().eddies;
    scriptDice([9]);
    await olaClinic.getByRole('button', { name: `Kup i wszczep — ${edLabel(900)}` }).click();
    await expect
      .poll(() => chromeRows(iskra(), 'cyberware.biomonitor').length, { timeout: 20_000 })
      .toBe(1);
    expect(pendingDice()).toBe('');
    expect(iskra().eddies).toBe(iskraCash - 900);
    expect(iskra().haggle ?? null).toBeNull();
    expect(iskra().counterHaggle ?? null).toBeNull();

    // Po transakcji (i animacji kości montażu) ceny wracają do katalogu.
    await olaClinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Czip pamięci');
    const memRow = clinicOption(olaClinic, 'Czip pamięci').first();
    await expect(memRow.locator('.chrome-clinic-price-listed')).toHaveCount(0, { timeout: 20_000 });
    await expect(memRow.locator('.chrome-clinic-price-current')).toHaveText(edLabel(100), {
      timeout: 20_000,
    });

    await closeClinic(ola.page);
  });

  test('7. Plecak i Cyborgizacje na karcie: wkładanie czipów wprost z karty, Wszczep u Medyka… i ? Poradnik', async () => {
    // MG daje Iskrze 2 Gniazda czipów (Sprzęg neuralny już ma z `po-T6`).
    for (let i = 0; i < 2; i += 1) {
      scriptDice([1]);
      dataOf(
        await emitAck(gm, 'character:cyberware', {
          characterId: characterId('Iskra'),
          action: 'install',
          entryId: 'cyberware.gniazdo-czipow',
          payment: 'none',
          bodySlot: 'neural',
        }),
        `character:cyberware Gniazdo czipów #${i + 1}`,
      );
      expect(pendingDice()).toBe('');
    }

    // Ola kupuje u Kostki oba czipy prosto do plecaka („Kup do plecaka”).
    await openKostkaMenu(ola, /Cyborgizacje…/);
    const clinic = clinicWindow(ola);
    await clinicTab(clinic, 'Z półki').click();
    for (const [chipName, entryId, price] of [
      ['Czip pamięci', 'cyberware.czip-pamieci', 100],
      ['Czip Umiejętności', 'cyberware.czip-umiejetnosci', 10_000],
    ] as const) {
      await clinic.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(chipName);
      await clinicOption(clinic, chipName).first().click();
      await clinic.getByRole('button', { name: `Kup do plecaka — ${edLabel(price)}` }).click();
      await expect.poll(() => gearQty(iskra(), entryId)).toBe(1);
    }
    await closeClinic(ola.page);

    // (a) Zakładka „Ekwipunek” → Plecak: wkładanie Czipu pamięci bezpośrednio z wiersza.
    // Czekamy na aktywny przycisk (animacje UC dwóch Gniazd czipów mogły jeszcze trwać).
    const sheet = await openSheet(ola, 'Iskra');
    await sheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const memGearRow = sheet.locator('tr', {
      has: ola.page.locator('input[value="Czip pamięci"]'),
    });
    await expect(memGearRow.getByTestId('gear-chrome-chip')).toBeVisible({ timeout: 20_000 });
    const memPlugBtn = memGearRow.getByRole('button', { name: 'Włóż do Gniazda' });
    await expect(memPlugBtn).toBeEnabled({ timeout: 25_000 });
    await memPlugBtn.click();
    await expect
      .poll(() => chromeRows(iskra(), 'cyberware.czip-pamieci').length, { timeout: 20_000 })
      .toBe(1);
    expect(gearQty(iskra(), 'cyberware.czip-pamieci')).toBe(0);

    // (b) Zakładka „Cyborgizacje”: pasek „W plecaku (czeka na montaż)” — wkładanie
    // Czipu Umiejętności z wyborem Umiejętności + „Wszczep u Medyka…” dla Cyberoka.
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    const packBar = sheet.getByTestId('chrome-backpack');
    await expect(packBar).toBeVisible();
    if (SCREENSHOTS) {
      await ola.page.screenshot({ path: `${SCREENSHOTS}/84e-5-karta-plecak-czipy-ff.png` });
    }
    const skillRow = packBar.locator('li', { hasText: 'Czip Umiejętności' });
    const plugBtn = skillRow.getByRole('button', { name: 'Włóż do Gniazda' });
    await expect(plugBtn).toBeDisabled();
    await skillRow
      .getByRole('combobox', { name: 'Umiejętność czipu' })
      .selectOption({ label: 'Broń krótka' });
    await expect(plugBtn).toBeEnabled();
    // Czip Umiejętności: UC 2k6 = 1 + 1.
    scriptDice([1, 1]);
    await plugBtn.click();
    await expect
      .poll(
        () =>
          chromeRows(iskra(), 'cyberware.czip-umiejetnosci').find((r) => r.skillId === 'handgun'),
        { timeout: 20_000 },
      )
      .toBeDefined();
    expect(pendingDice()).toBe('');
    expect(gearQty(iskra(), 'cyberware.czip-umiejetnosci')).toBe(0);

    // Skrót „Wszczep u Medyka…” przy czystym Cyberoku otwiera Kostkę na „Z plecaka” z pre-selekcją.
    const eyePackItem = packBar.locator('li', { hasText: 'Cyberoko' });
    await eyePackItem.getByRole('button', { name: 'Wszczep u Medyka…' }).click();
    await expect(clinic).toBeVisible();
    await expect(clinicTab(clinic, 'Z plecaka')).toHaveAttribute('aria-selected', 'true');
    await expect(clinicOption(clinic, 'Cyberoko').first()).toHaveAttribute('aria-selected', 'true');
    await closeClinic(ola.page);

    // (c) Skróty „? Poradnik” z karty postaci i „?” z okna Medyka zawsze otwierają zakładkę
    // „Cyborgizacja”, nawet jeśli wcześniej zamknięto Poradnik na „Skrótach klawiszowych”.
    await ola.page.getByRole('button', { name: /^Poradnik/ }).click();
    const guide = ola.page.getByRole('region', { name: 'Poradnik' });
    await guide.getByRole('tab', { name: 'Skróty klawiszowe' }).click();
    await expect(guide.getByRole('tab', { name: 'Skróty klawiszowe' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await closeGuide(ola.page);

    await sheet.getByRole('button', { name: '? Poradnik' }).click();
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('tab', { name: 'Cyborgizacja' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await guide.getByRole('tab', { name: 'Skróty klawiszowe' }).click();
    await closeGuide(ola.page);

    await eyePackItem.getByRole('button', { name: 'Wszczep u Medyka…' }).click();
    await expect(clinic).toBeVisible();
    await clinic.getByRole('button', { name: 'Poradnik: cyborgizacja' }).click();
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('tab', { name: 'Cyborgizacja' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await closeGuide(ola.page);
    await closeClinic(ola.page);
    await closeSheet(ola.page);
  });

  test('8. MG: licznik chromu i ostrzeżenie w MerchantSection + brudny chrom w Wymianie (ItemInfoPopover)', async () => {
    // (a) MG w Chromium: karta Doktora Kostki → Ekwipunek → MerchantSection.
    const gmSheet = await openSheet(mg, DOCTOR);
    await gmSheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const merchantSection = gmSheet.getByTestId('merchant-section');
    await expect(merchantSection).toBeVisible();
    await expect(merchantSection.locator('.cp-shop-assortment-count')).toHaveText(
      /^0 pozycji w Wymianie · [1-9]\d* wszczepów w oknie Cyborgizacje$/,
      { timeout: 15_000 },
    );

    // Zaznaczenie „Między sesjami” przy półce chromu pokazuje ostrzeżenie (odznaczamy po teście).
    const betweenCheckbox = merchantSection.getByRole('checkbox', { name: 'Między sesjami' });
    await betweenCheckbox.click();
    await expect(merchantSection.locator('.cp-shop-chrome-warn')).toContainText(
      'Półka chromu działa wyłącznie przy figurze na mapie (okno Cyborgizacje)',
    );
    if (SCREENSHOTS) {
      await mg.page.screenshot({ path: `${SCREENSHOTS}/84e-6-mg-sklep-kostka-chromium.png` });
    }
    await betweenCheckbox.click();
    await expect(merchantSection.locator('.cp-shop-chrome-warn')).toHaveCount(0);
    await closeSheet(mg.page);

    // (b) Kowal sprzedaje Kostce brudną Cyberrękę (połowa wartości brudnej × 50% odkupu = 1 250 ed)
    // i ogląda jej kafel na półce „Wymiany” — dymek pokazuje ostrzeżenie i ChromeFitLine.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Kowal'),
        patch: {
          data: {
            gear: [
              ...kowal().gear.filter((row) => row.compendiumId !== 'cyberware.cyberreka'),
              {
                id: 't84-dirty-sell-arm',
                name: 'Cyberręka',
                notes: '',
                compendiumId: 'cyberware.cyberreka',
                qty: 1,
                dirty: true,
              },
            ],
          },
        },
      }),
      'character:update (brudna Cyberręka na sprzedaż)',
    );

    await openKostkaMenu(marek, /Wymiana…/);
    const exchange = exchangeWindow(marek);
    await expect(exchange).toHaveAttribute('data-exchange-mode', 'merchant');
    const dirtyOwnTile = exchange.locator(
      '.trade-inventory .item-tile[data-item-name="Cyberręka"]',
    );
    await expect(dirtyOwnTile.locator('.item-tile-dirty')).toBeVisible({ timeout: 15_000 });
    await dirtyOwnTile.dblclick();
    await expect(exchange.getByTestId('exchange-total')).toContainText(
      `dostajesz ${edLabel(1_250)}`,
    );
    await exchange.getByRole('button', { name: 'Zapłać' }).click();

    const shelfZone = exchange.locator('.trade-zone[data-exchange-drop="shelf"]');
    const dirtyShelfTile = shelfZone.locator('.item-tile[data-item-name="Cyberręka"]');
    await expect(dirtyShelfTile.locator('.item-tile-dirty')).toBeVisible({ timeout: 15_000 });
    await dirtyShelfTile.click();

    const popover = marek.page.getByTestId('item-info-popover');
    await expect(popover).toBeVisible();
    await expect(popover.locator('.item-info-dirty')).toContainText(
      'Brudny chrom — przed wszczepieniem wymaga Oczyszczenia u Medyka',
    );
    await expect(popover.locator('.compendium-fit')).toContainText('Kowal:');
    await expect(popover).toContainText(
      `Montaż z Wyposażenia u Medyka kosztuje dodatkowo ${edLabel(10_000)} robocizny`,
    );
    if (SCREENSHOTS) {
      await marek.page.screenshot({ path: `${SCREENSHOTS}/84e-7-brudny-chrom-popover-ff.png` });
    }

    await popover.getByRole('button', { name: 'Zamknij informację o przedmiocie' }).click();
    await closeExchange(marek.page);

    for (const actor of [mg, marek, ola]) {
      expect(actor.unexpectedErrors(), actor.name).toEqual([]);
    }
  });
});
