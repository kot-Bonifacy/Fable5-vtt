import type { Socket } from 'socket.io-client';
import type { Locator } from '@playwright/test';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { query, queryOne } from '../../fixtures/db.ts';
import { campaignId, characterId } from '../../fixtures/nocna-zmiana.ts';
import { MG_ENGINE, PLAYER_ENGINE } from '../../fixtures/regresja.ts';
import {
  ROLES,
  cardData,
  dataOf,
  gmSocket,
  startFromRoleStart,
  userIdOf,
} from '../../fixtures/role.ts';
import { centreCamera, clickOnMap, setPlayerMove, walkOnMap } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';

/**
 * Etap 66g — stały przebieg sceny przykładowej „Sklep Piotrówny” (wzorzec
 * `data/public/scenes/sklep-piotrowny/`): handel przy ladzie, salon aut
 * i warsztat. Klientem jest **Koleina** (Nomada z `role-start`, gracz Damian —
 * **Firefox**), MG (Chromium) dodaje scenę z „Przykładowych” i po „Reklamacji”
 * schodzi z ceną do 80% (notatka MG „o co chodzi”).
 *
 * - z ulicy sklep jest „Za daleko” (lada na wyciągnięcie ręki, 2 m);
 * - Koleina sama wchodzi do hali i staje na dywaniku przed ladą;
 * - półka „U Piotra — broń i tuning” bez własnych rzeczy Piotrówny
 *   (`system.ownGearHidden`), z salonem i warsztatem;
 * - sprzedaż ciężkiego pistoletu (skup 50%) i kupno w jednej transakcji;
 * - „Cena %” 80 z karty Piotrówny — półka, salon i warsztat taniej;
 * - auto z salonu, ulepszenie do niego i naprawa rozbitego kadłuba.
 *
 * Ceny bierze z okna i liczy po swojemu tylko mnożnik (`round(cena × % / 100)`),
 * bo cennik domowy kompendium jest poza repo.
 */

const NOMAD = ROLES.nomad;
const SCENE = 'Sklep Piotrówny';
const SIGN = 'U Piotra — broń i tuning';
/** `gridSizePx` wzorca (1448 px / 24 kratki, zapisane do szóstego miejsca). */
const G = 60.333333;
const START_EDDIES = 30_000;
/** Środek kratki sceny (kratki liczone od 0, jak `x`/`y` figur wzorca). */
const cell = (x: number, y: number) => ({ x: x * G, y: y * G });
/** Lewy górny róg figury stojącej w kratce o środku (x, y). */
const corner = (x: number, y: number) => ({ x: (x - 0.5) * G, y: (y - 0.5) * G });
/** Dywanik przed ladą — sąsiad Piotrówny (16,5; 6,5). */
const CARPET = { x: 15.5, y: 6.5 };
const PIOTROWNA = { x: 16.5, y: 6.5 };

interface Card {
  eddies: number;
  weapons: { name: string; compendiumId?: string }[];
  gear: { name: string; qty?: number }[];
}
interface VehicleRow {
  id: string;
  name: string;
  system: string;
}

/** Kwota jak `formatEddies`: tysiące po twardej spacji. */
const edText = (value: number) =>
  `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ed`;
/** „1 234 ed” → 1234 (spacje twarde i zwykłe). */
const edOf = (text: string): number => {
  const match = /(\d[\d\s  ]*)\s*ed/.exec(text);
  if (!match) throw new Error(`E2E: no price in "${text}"`);
  return Number(match[1]!.replace(/[\s  ]/g, ''));
};
const mul = (price: number, pct: number) => Math.round((price * pct) / 100);
function tileIn(scope: Locator, name: string): Locator {
  return scope.locator(`.item-tile[data-item-name=${JSON.stringify(name)}]`);
}

test.describe.serial('@szybkie T66g „Sklep Piotrówny”: lada, salon i warsztat z Nomadą', () => {
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let sceneId = '';
  let koleina = '';
  let piotrownaCard = '';
  let merchantId = '';
  let shelfPick = '';
  let shelfPrice = 0;
  let carEntry = '';
  let carId = '';

  const exchange = (actor: Actor) => actor.page.locator('section[aria-label="Wymiana"]');
  const counterpart = (actor: Actor) => exchange(actor).getByLabel('Druga strona');
  const shelfOf = (actor: Actor) => exchange(actor).locator('[data-exchange-drop="shelf"]');
  const salon = (actor: Actor) => exchange(actor).getByRole('region', { name: 'Salon — auta' });
  const workshop = (actor: Actor) =>
    exchange(actor).getByRole('region', { name: 'Warsztat — ulepszenia i naprawa' });
  const card = () => cardData<Card>(NOMAD.card);
  const merchantRow = () =>
    queryOne<{ open: number; priceMul: number; buyBackPct: number; rows: string }>(
      'SELECT open, priceMul, buyBackPct, rows FROM Merchant WHERE id = ?',
      merchantId,
    )!;
  const vehicles = () =>
    query<VehicleRow>(
      'SELECT id, name, system FROM Vehicle WHERE ownerCharacterId = ? ORDER BY createdAt',
      characterId(NOMAD.card),
    );
  const koleinaAt = () => {
    const row = queryOne<{ x: number; y: number }>('SELECT x, y FROM Token WHERE id = ?', koleina)!;
    // Środek kratki figury, jak `x`/`y` figur wzorca (6,5; 12,5).
    return { x: Math.round(row.x / G) + 0.5, y: Math.round(row.y / G) + 0.5 };
  };
  const doorOpen = () =>
    queryOne<{ open: number }>(
      "SELECT open FROM Wall WHERE sceneId = ? AND kind = 'door' AND abs(y1 - ?) < 1 AND abs(y2 - ?) < 1",
      sceneId,
      11 * G,
      11 * G,
    )?.open;
  /**
   * Klik we własną figurę (bez niego gracz tylko „podgląda”), potem marsz.
   * Jedno kliknięcie na odcinek: Neutralne kamery, wieżyczka i Piotrówna,
   * wyłaniające się zza regałów, nie przerywają marszu (MG 25.11 — przerywają
   * tylko Wrogie, a te zatrzymuje serwer).
   */
  async function walk(to: { x: number; y: number }) {
    const page = damian.page;
    await clickOnMap(page, cell(koleinaAt().x, koleinaAt().y));
    await walkOnMap(page, cell(to.x, to.y));
    await expect.poll(koleinaAt, { timeout: 30_000 }).toEqual(to);
    await expect(page.locator('.notice', { hasText: 'marsz przerwany' })).toHaveCount(0);
  }

  async function openShop() {
    const page = damian.page;
    await page.keyboard.press('Escape');
    await clickOnMap(page, cell(PIOTROWNA.x, PIOTROWNA.y), 'right');
    await page.getByRole('button', { name: '🤝 Wymiana…' }).click();
    await expect(exchange(damian)).toHaveAttribute('data-exchange-mode', 'merchant');
    await expect(shelfOf(damian)).toContainText(`Towar: ${SIGN}`);
  }

  test.beforeAll(async ({ cast }) => {
    await startFromRoleStart();
    test.setTimeout(4 * 60_000);
    cast.viewport = { width: 1600, height: 1000 };
    mg = await cast.mg(MG_ENGINE);
    damian = await cast.gracz(
      NOMAD.player,
      PLAYER_ENGINE,
      await createInvitation(mg, campaignId(), NOMAD.player),
    );
    gm = await gmSocket();
    // Nagroda po „Reklamacji” — Koleina przychodzi z pieniędzmi na auto.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(NOMAD.card),
        patch: { data: { eddies: START_EDDIES } },
      }),
      'character:update eddies',
    );
    await closeNotices(mg.page);
    await closeNotices(damian.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('66g.1 MG dodaje „Sklep Piotrówny” z „Przykładowych”: komplet, sklep z nakładką ukrytych', async () => {
    const page = mg.page;
    await page.getByRole('button', { name: 'Sceny', exact: true }).click();
    const templates = page.locator('details.scene-templates');
    await templates.locator('summary').click();
    const row = sceneListRow(page, SCENE).filter({ has: page.getByText('Dodaj do kampanii') });
    await row.getByRole('button', { name: 'Dodaj do kampanii' }).click();
    await expect
      .poll(() =>
        queryOne<{ id: string }>(
          'SELECT id FROM Scene WHERE campaignId = ? AND name = ?',
          campaignId(),
          SCENE,
        ),
      )
      .toBeTruthy();
    sceneId = queryOne<{ id: string }>(
      'SELECT id FROM Scene WHERE campaignId = ? AND name = ?',
      campaignId(),
      SCENE,
    )!.id;
    // Kompendium E2E zna wszystko, czego wzorzec potrzebuje.
    await expect(page.locator('.notice', { hasText: 'Kompendium tej kampanii nie zna' })).toHaveCount(
      0,
    );

    const piotrowna = queryOne<{ characterId: string; x: number; y: number }>(
      'SELECT characterId, x, y FROM Token WHERE sceneId = ? AND name = ?',
      sceneId,
      'Piotrówna',
    )!;
    expect(piotrowna.characterId).toBeTruthy();
    piotrownaCard = piotrowna.characterId;
    const at = corner(PIOTROWNA.x, PIOTROWNA.y);
    expect(piotrowna.x).toBeCloseTo(at.x, 2);
    expect(piotrowna.y).toBeCloseTo(at.y, 2);
    merchantId = queryOne<{ id: string }>(
      'SELECT id FROM Merchant WHERE characterId = ?',
      piotrownaCard,
    )!.id;
    expect(merchantRow()).toMatchObject({ open: 1, priceMul: 100, buyBackPct: 50 });
    // `system.ownGearHidden`: każdy wiersz karty Piotrówny ma nakładkę `hidden`.
    const sheet = cardData<Record<'weapons' | 'armor' | 'gear', { id: string }[]>>('Piotrówna');
    const overlay = JSON.parse(merchantRow().rows) as Record<string, { hidden?: boolean }>;
    const keys = (['weapons', 'armor', 'gear'] as const).flatMap((list) =>
      (sheet[list] ?? []).map((row) => `${list}:${row.id}`),
    );
    expect(keys.length).toBeGreaterThan(4);
    for (const key of keys) expect(overlay[key]?.hidden, key).toBe(true);

    // Koleina na punkcie startu sceny (przed wejściem), scena dla stołu, ruch graczy.
    koleina = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: NOMAD.card,
        ...corner(6.5, 12.5),
        ownerId: userIdOf(NOMAD.player),
        characterId: characterId(NOMAD.card),
      }),
      'token:create',
    ).id;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    await expect(page.locator('.scene-row-name', { hasText: SCENE }).first()).toBeVisible();
    await setPlayerMove(page, 'Eksploracja');
    await page.keyboard.press('Escape');
  });

  test('66g.2 z ulicy sklep jest „Za daleko” (Firefox)', async () => {
    await openSheet(damian, NOMAD.card);
    await damian.page.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    await damian.page.getByRole('button', { name: 'Wymiana…' }).click();
    await closeSheet(damian.page);
    await expect(exchange(damian)).toBeVisible();
    await counterpart(damian).focus();
    const option = counterpart(damian).locator('option', { hasText: SIGN });
    await expect(option).toHaveText(/Za daleko/);
    await expect(option).toHaveAttribute('disabled', '');
    await exchange(damian).getByRole('button', { name: 'Zamknij okno wymiany' }).click();
    await expect(exchange(damian)).toHaveCount(0);
  });

  test('66g.3 Koleina wchodzi do hali i staje na dywaniku; półka bez rzeczy Piotrówny (Firefox)', async () => {
    const page = damian.page;
    await centreCamera(page, cell(8, 10));
    // Pod drzwi wejściowe (zamknięte, bez zamka — „otwarte do zamknięcia”), klamka, do hali.
    await walk({ x: 6.5, y: 11.5 });
    expect(doorOpen()).toBe(0);
    await clickOnMap(page, cell(7, 11));
    await expect.poll(doorOpen).toBe(1);
    await walk({ x: 7.5, y: 9.5 });
    await centreCamera(page, cell(12, 7));
    await walk(CARPET);
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath('66g-hala.png') });

    await openShop();
    const window = exchange(damian);
    // Piotrówna w zasięgu (2 m). „Lada 71” z Poligonu Ról bywa „Za daleko” —
    // Koleina stoi i tam, a zasięg mierzy się w obrębie jednej sceny.
    const shop = counterpart(damian).locator('option:checked');
    await expect(shop).toContainText(`${SIGN} · 2 m`);
    await expect(shop).not.toContainText('Za daleko');
    await expect(shelfOf(damian)).toContainText(
      'Asortyment: Broń 3 · Dodatki do broni 3 · Pancerz 3 · Sprzęt 3 · Pojazdy 3 · Ulepszenia pojazdów 4',
    );
    const goods = await shelfOf(damian)
      .locator('.item-tile[data-item-name]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-item-name') ?? ''));
    console.log(`[66g] półka: ${goods.length} pozycji, np. ${goods.slice(0, 8).join(', ')}`);
    expect(goods.length).toBeGreaterThan(100);
    // Własne rzeczy z karty handlarki nie stoją na półce.
    for (const own of ['Klucz do zbrojowni', 'Guzik paniki pod ladą', 'Notes z numerami seryjnymi']) {
      expect(goods, own).not.toContain(own);
    }
    // Salon: modele do Pojazdy 3 (bez supersamochodów z poziomu 4), warsztat bez auta.
    await expect(salon(damian)).toBeVisible();
    await expect(salon(damian).locator('[data-vehicle-offer="vehicle.wloczega"]')).toBeVisible();
    await expect(salon(damian).locator('[data-vehicle-offer="vehicle.kagero"]')).toHaveCount(0);
    await expect(workshop(damian)).toContainText('Postać nie ma auta.');
    await expect(
      workshop(damian).locator('[data-vehicle-upgrade-offer]').first().getByRole('button'),
    ).toBeDisabled();
    await window.screenshot({ path: test.info().outputPath('66g-sklep.png') });
  });

  test('66g.4 sprzedaż pistoletu za 50% i kupno w jednej transakcji (Firefox)', async () => {
    const window = exchange(damian);
    // Pierwsza broń z półki, której Koleina nie ma.
    const tiles = shelfOf(damian).locator('.item-tile[data-item-name]:not(.item-tile--blocked)');
    const named = await tiles.evaluateAll((nodes) =>
      nodes.map(
        (node) =>
          [node.getAttribute('data-item-name') ?? '', node.textContent ?? ''] as [string, string],
      ),
    );
    const pick = named.find(([name, text]) => name.includes('Pistolet') && /\d\s*ed/.test(text));
    expect(pick, 'pistolet na półce').toBeTruthy();
    shelfPick = pick![0];
    shelfPrice = edOf(pick![1]);
    console.log(`[66g] kupuje: ${shelfPick} za ${shelfPrice} ed`);

    await tileIn(window.locator('.trade-inventory'), 'Ciężki pistolet').dblclick();
    await tileIn(shelfOf(damian), shelfPick).dblclick();
    const total = await window.getByTestId('exchange-total').innerText();
    const sold = Number(/dostajesz ([\d\s ]+) ed/.exec(total)![1]!.replace(/\D/g, ''));
    // Skup 50% ceny katalogowej; ten sam katalog wycenia pistolet na półce.
    const listedPistol = named.find(([name]) => name === 'Ciężki pistolet');
    if (listedPistol) expect(sold).toBe(mul(edOf(listedPistol[1]), 50));
    expect(sold).toBeGreaterThan(0);
    expect(total).toContain(`Płacisz ${edText(shelfPrice)}`);

    const before = { koleina: card().eddies, piotrowna: cardData<Card>('Piotrówna').eddies };
    await window.getByRole('button', { name: 'Zapłać' }).click();
    await expect.poll(() => card().eddies).toBe(before.koleina - shelfPrice + sold);
    expect(cardData<Card>('Piotrówna').eddies).toBe(before.piotrowna + shelfPrice - sold);
    const names = card().weapons.map((row) => row.name);
    expect(names).toContain(shelfPick);
    expect(names).not.toContain('Ciężki pistolet');
  });

  test('66g.5 MG po „Reklamacji”: „Cena %” 80 na karcie Piotrówny — półka i salon taniej', async () => {
    const window = exchange(damian);
    const carTile = salon(damian).locator('[data-vehicle-offer="vehicle.wloczega"]');
    const carListed = edOf(await carTile.getByRole('button').innerText());

    const sheet = await openSheet(mg, 'Piotrówna');
    await mg.page.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const section = sheet.getByTestId('merchant-section');
    await expect(section).toBeVisible();
    await section.getByLabel('Cena %').fill('80');
    await section.getByLabel('Cena %').press('Enter');
    await expect.poll(() => merchantRow().priceMul).toBe(80);
    await closeSheet(mg.page);

    await expect(tileIn(shelfOf(damian), shelfPick).first()).toContainText(
      edText(mul(shelfPrice, 80)),
    );
    await expect(carTile.getByRole('button')).toContainText(edText(mul(carListed, 80)));
    await expect(window).toBeVisible();
  });

  test('66g.6 Koleina kupuje „Włóczęgę” z salonu: drugie kliknięcie potwierdza (Firefox)', async () => {
    const offer = salon(damian).locator('[data-vehicle-offer="vehicle.wloczega"]');
    const buy = offer.getByRole('button');
    const price = edOf(await buy.innerText());
    carEntry = 'vehicle.wloczega';
    const eddies = card().eddies;
    await buy.click();
    await expect(buy).toContainText(`Na pewno? ${edText(price)}`);
    expect(vehicles()).toHaveLength(0);
    await buy.click();
    await expect.poll(() => vehicles().length).toBe(1);
    expect(card().eddies).toBe(eddies - price);
    const car = vehicles()[0]!;
    carId = car.id;
    expect((JSON.parse(car.system) as { catalogId?: string }).catalogId).toBe(carEntry);
    await expect(
      damian.page.locator('.notice', { hasText: 'Kupione auto' }).first(),
    ).toBeVisible();
    // Warsztat od razu widzi nowe auto.
    await expect(workshop(damian).getByLabel('Auto')).toHaveValue(carId);
  });

  test('66g.7 warsztat: „Wzmocniona konstrukcja” do nowego auta — 3000 × 80% (Firefox)', async () => {
    // Pod dozbrajanie aut: podstawa pod ciężkie ulepszenia, +20 PUK (sufit naprawy w 66g.8).
    const offer = workshop(damian)
      .locator('[data-vehicle-upgrade-offer]')
      .filter({ has: damian.page.locator('.vehicle-offer-name', { hasText: 'Wzmocniona konstrukcja' }) });
    const buy = offer.getByRole('button');
    await expect(buy).toBeEnabled();
    await expect(buy).toContainText(`Kup i zamontuj — ${edText(mul(3000, 80))}`);
    const eddies = card().eddies;
    await buy.click();
    await expect(buy).toContainText('Na pewno?');
    await buy.click();
    await expect.poll(() => card().eddies).toBe(eddies - mul(3000, 80));
    const system = JSON.parse(vehicles()[0]!.system) as { upgrades?: { upgradeId?: string }[] };
    expect((system.upgrades ?? []).map((row) => row.upgradeId)).toEqual(['reinforced']);
    await expect(damian.page.locator('.notice', { hasText: 'Zamontowane' }).first()).toBeVisible();
  });

  test('66g.8 warsztat: naprawa rozbitego kadłuba — 50 ed za PUK × 80% (Firefox)', async () => {
    const before = JSON.parse(vehicles()[0]!.system) as { hp: number };
    const damaged = Math.max(1, before.hp - 20);
    dataOf(
      await emitAck(gm, 'vehicle:update', { vehicleId: carId, patch: { system: { hp: damaged } } }),
      'vehicle:update hp',
    );
    const repair = workshop(damian).locator(`[data-vehicle-repair="${carId}"]`);
    await expect(repair).toContainText(`PUK ${damaged}/`);
    // Sufit PUK liczy się z ulepszeniami (66g.7 mogło go podnieść).
    const max = Number(/PUK \d+\/(\d+)/.exec(await repair.innerText())![1]);
    const price = mul(50 * (max - damaged), 80);
    const button = repair.getByRole('button');
    await expect(button).toContainText(`Napraw — ${edText(price)}`);
    const eddies = card().eddies;
    await button.click();
    await button.click();
    await expect.poll(() => card().eddies).toBe(eddies - price);
    expect((JSON.parse(vehicles()[0]!.system) as { hp: number }).hp).toBe(max);
    await expect(repair).toContainText('auto jest całe');
    await exchange(damian).screenshot({ path: test.info().outputPath('66g-warsztat.png') });
  });
});
