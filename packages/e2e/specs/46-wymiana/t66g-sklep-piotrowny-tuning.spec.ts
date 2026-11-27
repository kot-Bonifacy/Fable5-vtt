import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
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
import { setPlayerMove } from '../../fixtures/scene.ts';
import {
  SHOP_SIGN,
  SHOP_START,
  addShopScene,
  counterpartOf,
  edOf,
  edText,
  enterShop,
  exchangeOf,
  openShop,
  salonOf,
  shopCorner,
  workshopOf,
} from '../../fixtures/sklep-piotrowny.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';

/**
 * Etap 66g — „Sklep Piotrówny”: auto z salonu i **komplet ulepszeń**
 * z warsztatu Piotrówny (zlecenie MG z 27.11: „wchodząca postać kupuje auto,
 * a Piotrówna wstawia w nie wszystkie możliwe ulepszenia”).
 *
 * Klientem jest **Koleina** (Nomada z `role-start`, gracz Damian — **Firefox**),
 * MG w Chromium. Koleina wchodzi z ulicy do hali, kupuje w salonie „Bastion”
 * (SUV pancerny, 6 foteli, rodzaj „samochód”), a w warsztacie przy ladzie
 * montuje każde ulepszenie z s. 163–165, które wchodzi do samochodu — po
 * jednym, Szyby kuloodporne dwa razy (grube), razem 19 montaży za 129 000 ed.
 *
 * Wyrocznią jest lista `PLAN` spisana z podręcznika (rodzaje, „tylko raz”,
 * Wzmocniona konstrukcja, cena pasma × 3 — etap 68), a nie
 * `CPRED_VEHICLE_UPGRADES` — test ma złapać rozjazd kodu z regułami.
 *
 * Sprawdza:
 * - warsztat bez auta, potem z autem: 18 ofert, bez zespolenia motocykla;
 * - wyrzutnia rakiet i stanowisko ciężkiej broni czekają na Wzmocnioną konstrukcję;
 * - każdy montaż: cena z przycisku = pasmo, ed z karty Koleiny do kasy Piotrówny,
 *   wiersz ulepszenia w aucie, karta „Zakup — …” na czacie;
 * - po komplecie: „tylko raz” wygaszone z powodem, wielokrotne dalej do kupienia;
 *   PUK +20 i pełne, OB kadłuba 13, szyby 30 PW, Nitro 1, fotele 8 — bryła
 *   z samochodu (`car-6`) robi się furgonem (`van-8`);
 * - karta postaci gracza (Firefox) i okno pojazdu MG (Chromium) pokazują to samo,
 *   a kompendium zna broń każdego stanowiska (bez ostrzeżenia „Brak broni w katalogu”).
 */

const NOMAD = ROLES.nomad;
const CAR = 'vehicle.bastion';
/** Starcza na auto, komplet i zapas na drugie ulepszenie wielokrotne za 15 000. */
const START_EDDIES = 200_000;
/** Moto 1 — Bardzo kosztowne 1000 × 3; reszta — Luksusowe 5000 × 3 (etap 68). */
const CHEAP = 3_000;
const LUX = 15_000;

interface Planned {
  id: string;
  name: string;
  price: number;
  /** Ile razy wolno w samochodzie; `null` — bez limitu. */
  limit: number | null;
}

/**
 * Ulepszenia samochodu w kolejności montażu: najpierw Wzmocniona konstrukcja
 * (podstawa pod ciężkie), potem lista z s. 163–165. Zespolenie ze złączem
 * interfejsu jest tylko dla motocykla — w samochodzie go nie ma.
 */
const PLAN: readonly Planned[] = [
  { id: 'reinforced', name: 'Wzmocniona konstrukcja', price: CHEAP, limit: 1 },
  { id: 'armoredHull', name: 'Opancerzenie kadłuba', price: LUX, limit: 1 },
  { id: 'bulletproofGlass', name: 'Szyby kuloodporne', price: CHEAP, limit: 2 },
  { id: 'commCenter', name: 'Centrum komunikacji', price: CHEAP, limit: 1 },
  { id: 'nitro', name: 'Nitro', price: CHEAP, limit: null },
  { id: 'flamethrower', name: 'Pokładowy miotacz ognia', price: CHEAP, limit: null },
  { id: 'machineGun', name: 'Pokładowy karabin maszynowy', price: CHEAP, limit: null },
  { id: 'extraSeats', name: 'Ulepszenie foteli', price: CHEAP, limit: null },
  { id: 'security', name: 'Systemy bezpieczeństwa', price: LUX, limit: 1 },
  { id: 'smuggling', name: 'Skrytki przemytnicze', price: CHEAP, limit: null },
  { id: 'rocketPod', name: 'Pokładowa wyrzutnia rakiet', price: LUX, limit: null },
  { id: 'heavyMount', name: 'Stanowisko bardzo ciężkiej broni', price: LUX, limit: 1 },
  { id: 'meleeMount', name: 'Pokładowa broń biała', price: CHEAP, limit: null },
  { id: 'hovercraft', name: 'Poduszkowiec', price: LUX, limit: 1 },
  { id: 'avEngines', name: 'Silniki AV-4', price: LUX, limit: 1 },
  { id: 'ram', name: 'Pług bojowy', price: CHEAP, limit: 1 },
  { id: 'spikes', name: 'Wyrzutnia kolczatki drogowej', price: CHEAP, limit: null },
  { id: 'quarters', name: 'Zakwaterowanie', price: CHEAP, limit: null },
];
const NEEDS_REINFORCED = ['rocketPod', 'heavyMount'];
/** Ile razy montujemy: do limitu, a bez limitu — raz. */
const times = (row: Planned) => row.limit ?? 1;
const INSTALLS = PLAN.reduce((sum, row) => sum + times(row), 0);
const TOTAL = PLAN.reduce((sum, row) => sum + row.price * times(row), 0);
/** `armoredHull` → `vehicle-upgrade.armored-hull` (`cpredVehicleUpgradeEntryId`). */
const entryOf = (id: string) =>
  `vehicle-upgrade.${id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

interface VehicleSystem {
  kind: string;
  catalogId: string | null;
  hp: number;
  hpMax: number;
  seats: number;
  upgrades: { upgradeId: string }[];
}
interface VehicleRow {
  id: string;
  name: string;
  layout: string;
  widthSq: number;
  lengthSq: number;
  system: string;
}

test.describe.serial('@szybkie T66g „Sklep Piotrówny”: auto z salonu i komplet ulepszeń', () => {
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let sceneId = '';
  let koleina = '';
  let carId = '';
  let carName = '';
  let before: VehicleRow | null = null;

  const eddies = (name: string) => cardData<{ eddies: number }>(name).eddies;
  const vehicles = () =>
    query<VehicleRow>(
      'SELECT id, name, layout, widthSq, lengthSq, system FROM Vehicle WHERE ownerCharacterId = ? ORDER BY createdAt',
      characterId(NOMAD.card),
    );
  const car = () => vehicles().find((row) => row.id === carId)!;
  const system = () => JSON.parse(car().system) as VehicleSystem;
  const countOf = (id: string) => system().upgrades.filter((row) => row.upgradeId === id).length;
  const offer = (id: string) =>
    workshopOf(damian).locator(`[data-vehicle-upgrade-offer="${entryOf(id)}"]`);
  const buyButton = (id: string) => offer(id).getByRole('button');
  const purchaseCards = (name: string) =>
    query<{ id: number }>(
      "SELECT id FROM ChatMessage WHERE campaignId = ? AND kind = 'economy' AND text LIKE ?",
      campaignId(),
      `%— ${name}`,
    ).length;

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

  test('66g-t.1 MG dodaje „Sklep Piotrówny”; Koleina na chodniku, warsztat Czarnego rynku', async () => {
    expect(INSTALLS).toBe(19);
    expect(TOTAL).toBe(129_000);
    sceneId = await addShopScene(mg);
    expect(vehicles()).toHaveLength(0);
    koleina = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: NOMAD.card,
        ...shopCorner(SHOP_START.x, SHOP_START.y),
        ownerId: userIdOf(NOMAD.player),
        characterId: characterId(NOMAD.card),
      }),
      'token:create',
    ).id;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    await setPlayerMove(mg.page, 'Eksploracja');
    await mg.page.keyboard.press('Escape');
  });

  test('66g-t.2 Koleina wchodzi, kupuje „Bastion” w salonie Piotrówny (Firefox)', async () => {
    await enterShop(damian, koleina, sceneId);
    await openShop(damian);
    await expect(counterpartOf(damian).locator('option:checked')).toContainText(
      `${SHOP_SIGN} · 2 m`,
    );
    // Warsztat jest, ale bez auta nie ma do czego montować.
    await expect(workshopOf(damian)).toContainText('Postać nie ma auta.');
    await expect(buyButton('reinforced')).toBeDisabled();

    const carOffer = salonOf(damian).locator(`[data-vehicle-offer="${CAR}"]`);
    await expect(carOffer).toBeVisible();
    const buy = carOffer.getByRole('button');
    const price = edOf(await buy.innerText());
    const wallet = eddies(NOMAD.card);
    const till = eddies('Piotrówna');
    await buy.click();
    await expect(buy).toContainText(`Na pewno? ${edText(price)}`);
    await buy.click();
    await expect.poll(() => vehicles().length).toBe(1);
    carId = vehicles()[0]!.id;
    carName = vehicles()[0]!.name;
    before = car();
    console.log(`[66g-t] ${carName} za ${price} ed, układ ${before.layout}`);
    expect(eddies(NOMAD.card)).toBe(wallet - price);
    expect(eddies('Piotrówna')).toBe(till + price);
    const stats = system();
    expect(stats).toMatchObject({ kind: 'car', catalogId: CAR, seats: 6, upgrades: [] });
    expect(stats.hp).toBe(stats.hpMax);
    expect(before.layout).toBe('car-6');
    await expect(workshopOf(damian).getByLabel('Auto')).toHaveValue(carId);
  });

  test('66g-t.3 warsztat do samochodu: 18 ofert w cenach pasma, ciężkie czekają na wzmocnienie (Firefox)', async () => {
    const offers = await workshopOf(damian)
      .locator('[data-vehicle-upgrade-offer]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-vehicle-upgrade-offer')));
    expect(offers.sort()).toEqual(PLAN.map((row) => entryOf(row.id)).sort());
    // Zespolenie ze złączem interfejsu jest tylko motocyklowe — w samochodzie go nie ma.
    await expect(offer('interfaceLink')).toHaveCount(0);
    for (const row of PLAN) {
      await expect(offer(row.id).locator('.vehicle-offer-name')).toHaveText(row.name);
      await expect(buyButton(row.id), row.name).toContainText(
        `Kup i zamontuj — ${edText(row.price)}`,
      );
      if (NEEDS_REINFORCED.includes(row.id)) {
        await expect(buyButton(row.id), row.name).toBeDisabled();
        await expect(buyButton(row.id)).toHaveAttribute(
          'title',
          'To ulepszenie wymaga Wzmocnionej konstrukcji.',
        );
      } else {
        await expect(buyButton(row.id), row.name).toBeEnabled();
      }
    }
    await workshopOf(damian).screenshot({
      path: test.info().outputPath('66g-t-warsztat-przed.png'),
    });
  });

  test('66g-t.4 Piotrówna montuje komplet: 19 montaży, ed do jej kasy (Firefox)', async () => {
    test.setTimeout(3 * 60_000);
    const wallet = eddies(NOMAD.card);
    const till = eddies('Piotrówna');
    let paid = 0;
    let installed = 0;
    for (const row of PLAN) {
      for (let n = 1; n <= times(row); n += 1) {
        const button = buyButton(row.id);
        await expect(button, `${row.name} #${n}`).toBeEnabled();
        await expect(button).toContainText(edText(row.price));
        await button.click();
        await expect(button).toContainText(`Na pewno? ${edText(row.price)}`);
        await button.click();
        await expect.poll(() => countOf(row.id), { message: `${row.name} #${n}` }).toBe(n);
        paid += row.price;
        installed += 1;
        await expect.poll(() => eddies(NOMAD.card)).toBe(wallet - paid);
        expect(eddies('Piotrówna'), row.name).toBe(till + paid);
        expect(system().upgrades).toHaveLength(installed);
        // Wzmocniona konstrukcja otwiera ciężkie stanowiska od razu.
        if (row.id === 'reinforced') {
          for (const heavy of NEEDS_REINFORCED) await expect(buyButton(heavy)).toBeEnabled();
        }
      }
      // Limit wyczerpany — przycisk gaśnie z powodem; bez limitu — dalej do kupienia.
      if (row.limit !== null) {
        await expect(buyButton(row.id), row.name).toBeDisabled();
        await expect(buyButton(row.id)).toHaveAttribute(
          'title',
          'To ulepszenie stoi już w tym pojeździe tyle razy, ile wolno.',
        );
      } else {
        await expect(buyButton(row.id), row.name).toBeEnabled();
      }
      expect(purchaseCards(row.name), `czat: ${row.name}`).toBe(times(row));
    }
    expect(paid).toBe(TOTAL);
    await expect(damian.page.locator('.notice', { hasText: 'Zamontowane' }).first()).toBeVisible();
  });

  test('66g-t.5 auto po komplecie: PUK +20, OB 13, szyby 30 PW, 8 foteli i bryła furgonu', async () => {
    const stats = system();
    const counts = Object.fromEntries(PLAN.map((row) => [row.id, countOf(row.id)]));
    expect(counts).toEqual(Object.fromEntries(PLAN.map((row) => [row.id, times(row)])));
    const base = JSON.parse(before!.system) as VehicleSystem;
    // `hpMax` to PUK bazowe; Wzmocniona konstrukcja dokłada 20 do sufitu i do bieżących.
    expect(stats.hpMax).toBe(base.hpMax);
    expect(stats.hp).toBe(base.hpMax + 20);
    expect(stats.seats).toBe(6);
    // 6 + 2 fotele = 8 — z samochodu robi się bryła furgonu.
    const after = car();
    console.log(
      `[66g-t] układ ${before!.layout} ${before!.widthSq}×${before!.lengthSq} → ${after.layout} ${after.widthSq}×${after.lengthSq}`,
    );
    expect(after.layout).toBe('van-8');

    // Ostatnia sztuka wielokrotnego (Pokładowa wyrzutnia rakiet) dalej do kupienia.
    await expect(buyButton('rocketPod')).toBeEnabled();
    await exchangeOf(damian).screenshot({ path: test.info().outputPath('66g-t-warsztat-po.png') });
    await exchangeOf(damian).getByRole('button', { name: 'Zamknij okno wymiany' }).click();

    // Karta gracza: Ekwipunek → „Pojazdy”.
    const sheet = await openSheet(damian, NOMAD.card);
    await damian.page.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const card = sheet.locator(`.vehicle-card[data-vehicle-id="${carId}"]`);
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator('.vehicle-card-hp-label')).toHaveText(
      `PUK ${base.hpMax + 20}/${base.hpMax + 20}`,
    );
    const chips = card.locator('.vehicle-card-chips li');
    await expect(chips).toContainText(['fotele 8', 'OB kadłuba 13', 'szyby 30 PW']);
    await expect(card.locator('.vehicle-card-upgrades li')).toHaveCount(INSTALLS);
    for (const row of PLAN) {
      await expect(card.locator('.vehicle-card-upgrades li', { hasText: row.name })).toHaveCount(
        times(row),
      );
    }
    await card.screenshot({ path: test.info().outputPath('66g-t-karta-auta.png') });
    await closeSheet(damian.page);
  });

  test('66g-t.6 MG w oknie pojazdu widzi to samo, kompendium zna broń stanowisk (Chromium)', async () => {
    const base = JSON.parse(before!.system) as VehicleSystem;
    const sheet = await openSheet(mg, NOMAD.card);
    await mg.page.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const card = sheet.locator(`.vehicle-card[data-vehicle-id="${carId}"]`);
    await card.scrollIntoViewIfNeeded();
    await card.getByRole('button', { name: 'Edytuj…' }).click();
    const editor = mg.page.locator('.vehicle-editor');
    await expect(editor).toContainText(
      `Z ulepszeniami: PUK ${base.hpMax + 20}, fotele 8, OB kadłuba 13, szyby 30 PW.`,
    );
    await expect(editor.locator('.vehicle-upgrade-rows li')).toHaveCount(INSTALLS);
    // Karabin, miotacz, wyrzutnia i broń biała mają wpisy broni — kierowca zobaczy je na pasku.
    await expect(editor.locator('.vehicle-warning')).toHaveCount(0);
    await expect(editor.getByLabel('Układ foteli na mapie')).toHaveValue('van-8');
    await editor.screenshot({ path: test.info().outputPath('66g-t-okno-pojazdu.png') });
    await editor.getByRole('button', { name: 'Anuluj' }).click();
    await expect(editor).toHaveCount(0);
    await closeSheet(mg.page);
    // Nic się nie zmieniło od zamknięcia okna MG.
    expect(system().upgrades).toHaveLength(INSTALLS);
    expect(
      queryOne<{ n: number }>('SELECT count(*) AS n FROM Vehicle WHERE id = ?', carId)!.n,
    ).toBe(1);
  });
});
