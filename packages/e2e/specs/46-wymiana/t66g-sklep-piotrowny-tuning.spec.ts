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
  keepPartyOnScene,
  startFromRoleStart,
  userIdOf,
} from '../../fixtures/role.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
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
import { scriptDice } from '../../instance/instance.ts';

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
 *
 * Potem **tym samym autem w „Reklamacji”** (MG 27.11: „sprawdź, czy tym autem
 * można jechać w przykładowej scenie pościgu”): MG zdejmuje z drogi kombi
 * z dziupli i stawia na jego miejscu Bastion z Koleiną za kierownicą.
 * - na drodze: bryła 3×7 na środkowym pasie, PUK 70, OB 13, szyby 30, Nitro,
 *   kolczatka i cztery stanowiska broni — u MG i u gracza tak samo;
 * - runda 1: Wyścig (MG rzuca za Koleinę), kokpit z Nitro, kolczatką i bronią
 *   pokładową na pasku (karabin bierze się do ręki); Nitro, Gaz, „Pas wyżej”, „Jedź”;
 * - runda 2: „Zrzuć kolczatkę” i „Jedź” bez zmian — auto dalej jedzie.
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

interface Placed {
  id: string;
  vehicleId: string;
  name: string;
  x: number;
  y: number;
  lane: number;
  speed: number;
  moved: boolean;
  status: string;
  widthSq: number;
  lengthSq: number;
  hp: number;
  hpMax: number;
  armorSp: number;
  nitroLeft: number;
  nitroArmed: boolean;
  spikesLeft: number;
  raceBonus: number;
  mounts: { upgradeId: string }[];
  windows: Record<'front' | 'rear' | 'left' | 'right', { hp: number; max: number }> | null;
}
interface CombatView {
  round: number;
  activeCombatantId: string | null;
  combatants: { id: string; tokenId: string | null }[];
}
const CHASE = 'Reklamacja';
const MOUNTS = [
  'Pokładowy miotacz ognia',
  'Pokładowy karabin maszynowy',
  'Pokładowa wyrzutnia rakiet',
  'Pokładowa broń biała',
];

test.describe
  .serial('@szybkie T66g „Sklep Piotrówny”: auto z salonu, komplet ulepszeń i jazda w „Reklamacji”', () => {
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let sceneId = '';
  let koleina = '';
  let carId = '';
  let carName = '';
  let before: VehicleRow | null = null;
  let chaseScene = '';
  let bastion: Placed;
  let driver = '';
  let wektor = '';
  let kamien = '';
  let combatants: Record<string, string> = {};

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
  const chaseOf = async (actor: Actor) =>
    actor.store<{ vehicles: Placed[]; obstacles: unknown[] }>('chase');
  const placedOf = async (actor: Actor, id: string) =>
    (await chaseOf(actor)).vehicles.find((row) => row.id === id);
  const combatOf = async (actor: Actor) =>
    (await actor.store<{ combat: CombatView | null }>('combat')).combat;
  const chaseToken = (name: string) =>
    queryOne<{ id: string }>(
      'SELECT id FROM Token WHERE sceneId = ? AND name = ?',
      chaseScene,
      name,
    )!.id;
  /** „Następna tura” MG gniazdem; potem stół MG dogania serwer. */
  const next = async () => {
    const view = dataOf<CombatView>(await emitAck(gm, 'combat:next', undefined), 'combat:next');
    await expect
      .poll(async () => (await combatOf(mg))?.activeCombatantId ?? null)
      .toBe(view.activeCombatantId);
    return view;
  };
  const turnOf = async (tokenId: string) => {
    for (const actor of [mg, damian]) {
      await expect
        .poll(async () => (await combatOf(actor))?.activeCombatantId ?? null, {
          message: `tura u ${actor.name}`,
        })
        .toBe(combatants[tokenId]);
    }
  };
  const cockpit = () => damian.page.getByTestId('hud-vehicle');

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
    // Za aktywną sceną idzie cała drużyna „Poligonu Ról” i staje pod drzwiami sklepu.
    await keepPartyOnScene(gm, sceneId, [NOMAD.card]);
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

  test('66g-t.7 MG w „Reklamacji” stawia Bastion zamiast kombi, Koleina za kierownicą', async () => {
    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'reklamacja' }),
      'scene:from-template',
    );
    expect(created.missing).toEqual([]);
    chaseScene = created.sceneId;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId: chaseScene }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId: chaseScene }), 'scene:view');
    await closeNotices(mg.page);
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, CHASE).getByRole('button', { name: 'Pokaż' }).click();
    await expect.poll(async () => (await chaseOf(mg)).vehicles.length).toBe(3);
    const kombi = (await chaseOf(mg)).vehicles.find((row) => row.name === 'Kombi z dziupli')!;

    // Drużyna przyjeżdża własnym autem: kombi z drogi, Bastion na jego miejsce.
    dataOf(await emitAck(gm, 'chase:remove', { sceneVehicleId: kombi.id }), 'chase:remove');
    bastion = dataOf<Placed>(
      await emitAck(gm, 'chase:place', {
        sceneId: chaseScene,
        vehicleId: carId,
        x: kombi.x,
        y: kombi.y,
      }),
      'chase:place',
    );
    driver = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId: chaseScene,
        name: NOMAD.card,
        characterId: characterId(NOMAD.card),
        ownerId: userIdOf(NOMAD.player),
        x: 2950,
        y: 1600,
      }),
      'token:create',
    ).id;
    dataOf(
      await emitAck(gm, 'vehicle:seat', { tokenId: driver, sceneVehicleId: bastion.id, seat: 0 }),
      'vehicle:seat',
    );
    wektor = chaseToken('Wektor');
    kamien = chaseToken('Kamień');

    for (const actor of [mg, damian]) {
      await expect
        .poll(async () => (await placedOf(actor, bastion.id))?.name, { message: actor.name })
        .toBe(carName);
      const placed = (await placedOf(actor, bastion.id))!;
      console.log(
        `[66g-t] ${actor.name}: Bastion pas ${placed.lane}, ${placed.widthSq}×${placed.lengthSq}, PUK ${placed.hp}/${placed.hpMax}, OB ${placed.armorSp}, prędkość ${placed.speed}`,
      );
      expect(placed).toMatchObject({
        lane: kombi.lane,
        widthSq: 3,
        lengthSq: 7,
        hp: 70,
        hpMax: 70,
        armorSp: 13,
        nitroLeft: 1,
        status: 'racing',
      });
      expect(placed.spikesLeft).toBeGreaterThan(0);
      expect(placed.windows?.front).toEqual({ hp: 30, max: 30 });
      expect(placed.mounts.map((row) => row.upgradeId).sort()).toEqual(
        ['flamethrower', 'machineGun', 'meleeMount', 'rocketPod'].sort(),
      );
    }
    await closeNotices(damian.page);
    await damian.page.screenshot({ path: test.info().outputPath('66g-t-reklamacja-start.png') });
  });

  test('66g-t.8 runda 1: Wyścig, kokpit z bronią pokładową; Nitro, Gaz, pas wyżej, „Jedź” (Firefox)', async () => {
    test.setTimeout(2 * 60_000);
    const combat = dataOf<CombatView>(
      await emitAck(gm, 'combat:start', {
        sceneId: chaseScene,
        tokenIds: [driver, wektor, kamien],
      }),
      'combat:start',
    );
    combatants = Object.fromEntries(combat.combatants.map((row) => [row.tokenId, row.id]));
    const order: Record<string, number> = { [driver]: 18, [wektor]: 12, [kamien]: 10 };
    for (const row of combat.combatants) {
      dataOf(
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: row.id,
          initiative: order[row.tokenId ?? ''] ?? 5,
        }),
        'combat:set-initiative',
      );
    }
    // Wyścig: Wektor od serwera, za Koleinę rzuca MG z panelu decyzji.
    scriptDice([4]);
    const view = await next();
    expect(view).toMatchObject({ round: 1, activeCombatantId: null });
    await closeNotices(mg.page);
    const decision = mg.page.getByTestId('gm-decision');
    await expect(decision).toContainText('Wyścig');
    scriptDice([6]);
    await decision.getByRole('button', { name: `Rzuć za: ${NOMAD.card}` }).click();
    await expect
      .poll(async () => (await placedOf(damian, bastion.id))?.raceBonus)
      .toBeGreaterThan(0);
    await turnOf(driver);

    const page = damian.page;
    await closeNotices(page);
    await expect(cockpit()).toBeVisible();
    const tools = cockpit().getByRole('group', { name: 'Auto' });
    await expect(tools.getByRole('button', { name: /^Nitro/ })).toBeVisible();
    await expect(tools.getByRole('button', { name: /^Zrzuć kolczatkę/ })).toBeVisible();
    await expect(tools.getByRole('button', { name: /^Manewr/ })).toBeVisible();

    // Broń pokładowa na pasku kierowcy — karabin bierze się do ręki jak każdą broń.
    const panel = page.getByRole('complementary', { name: 'Panel aktywnej postaci' });
    const labels = await panel.locator('.hud-slot--weapon .hud-slot-label').allInnerTexts();
    console.log(`[66g-t] pasek Koleiny: ${labels.join(', ')}`);
    for (const mount of MOUNTS) expect(labels, mount).toContain(mount);
    await panel
      .locator('.hud-slot--weapon', { hasText: 'Pokładowy karabin maszynowy' })
      .locator('button.hud-slot--large')
      .dispatchEvent('click');
    await expect(panel.getByText(/^W ręku:/)).toBeVisible();
    await expect(panel).toContainText('Pokładowy karabin maszynowy');
    await page.screenshot({ path: test.info().outputPath('66g-t-kokpit.png') });

    const start = (await placedOf(damian, bastion.id))!;
    const van = (await chaseOf(mg)).vehicles.find((row) => row.name === 'Furgon Militechu')!;
    // Bastion od razu jedzie najszybciej, jak umie — Gaz jest wygaszony.
    await expect(cockpit().locator('[data-drive="Gaz"]')).toHaveClass(/hud-slot--refused/);
    await tools.getByRole('button', { name: /^Nitro/ }).click();
    await expect.poll(async () => (await placedOf(damian, bastion.id))?.nitroArmed).toBe(true);
    // Furgon 5,5 m przed zderzakiem: „Jedź” z Nitro dobija do niego i pyta.
    await cockpit().getByRole('button', { name: /^Jedź/ }).click();
    const row = cockpit().locator('[data-decision="contact"]');
    await expect(row).toContainText('Na drodze: Furgon Militechu');
    // Pług z Nitro: 6k6 + 2k6 po 4 = 32 w furgon, Bastion bez szwanku.
    scriptDice([4, 4, 4, 4, 4, 4, 4, 4]);
    await row.getByRole('button', { name: /^Taranuj/ }).click();
    const expected = Math.max(0, van.hp - Math.max(0, 32 - van.armorSp));
    await expect.poll(async () => (await placedOf(damian, van.id))?.hp).toBe(expected);
    await expect.poll(async () => (await placedOf(damian, bastion.id))?.moved).toBe(true);
    const after = (await placedOf(damian, bastion.id))!;
    console.log(
      `[66g-t] runda 1: taran, furgon PUK ${van.hp} → ${expected}, Bastion pas ${after.lane}, prędkość ${start.speed} → ${after.speed}, x ${start.x} → ${after.x}`,
    );
    expect(after).toMatchObject({ hp: 70, nitroLeft: 0, status: 'racing' });
    await page.screenshot({ path: test.info().outputPath('66g-t-runda-1.png') });
  });

  test('66g-t.9 runda 2: kolczatka za autem i „Jedź” — Bastion dalej w pościgu (Firefox)', async () => {
    test.setTimeout(2 * 60_000);
    await next(); // Wektor — autopilot
    await next(); // Kamień
    // Runda 2: Wyścig — Wektor od serwera, Koleinę MG pomija drugą „Następną turą”.
    scriptDice([5]);
    let view = await next();
    expect(view.round).toBe(2);
    view = await next();
    await closeNotices(mg.page);
    expect(view.activeCombatantId).toBe(combatants[driver]);
    await turnOf(driver);

    const page = damian.page;
    await closeNotices(page);
    const start = (await placedOf(damian, bastion.id))!;
    expect(start.status).toBe('racing');
    const obstacles = (await chaseOf(damian)).obstacles.length;
    await cockpit()
      .getByRole('group', { name: 'Auto' })
      .getByRole('button', { name: /^Zrzuć kolczatkę/ })
      .click();
    await expect
      .poll(async () => (await placedOf(damian, bastion.id))?.spikesLeft)
      .toBe(start.spikesLeft - 1);
    await expect.poll(async () => (await chaseOf(damian)).obstacles.length).toBe(obstacles + 1);
    // Kolczatka to Akcja, zmiana pasa — Akcja Ruchu: obie w jednej turze.
    await cockpit()
      .getByRole('button', { name: /^Pas wyżej/ })
      .click();
    await expect(cockpit().locator('.hud-vehicle-after')).toContainText(`pas ${start.lane}`);
    await cockpit().getByRole('button', { name: /^Jedź/ }).click();
    const row = cockpit().locator('[data-decision="contact"]');
    const answered = await expect
      .poll(async () =>
        (await placedOf(damian, bastion.id))?.moved || (await row.isVisible()) ? 'ok' : '',
      )
      .toBe('ok')
      .then(async () => ((await row.isVisible()) ? await row.innerText() : null));
    if (answered) {
      console.log(`[66g-t] runda 2: styk — ${answered.replace(/\s+/g, ' ')}`);
      await row.getByRole('button', { name: /^Zwolnij za nim/ }).click();
    }
    await expect.poll(async () => (await placedOf(damian, bastion.id))?.moved).toBe(true);
    const after = (await placedOf(damian, bastion.id))!;
    console.log(
      `[66g-t] runda 2: pas ${start.lane} → ${after.lane}, prędkość ${start.speed} → ${after.speed}, x ${start.x} → ${after.x}, status ${after.status}`,
    );
    expect(after).toMatchObject({ status: 'racing', hp: 70 });
    if (!answered) expect(after.lane).toBe(start.lane - 1);
    // Bryły (kratki 100 px) nie zachodzą na siebie: furgon na swoim pasie albo przed zderzakiem.
    const van = (await chaseOf(damian)).vehicles.find((row) => row.name === 'Furgon Militechu')!;
    const dx = Math.abs(after.x - van.x) / 100;
    const dy = Math.abs(after.y - van.y) / 100;
    console.log(
      `[66g-t] runda 2: furgon pas ${van.lane} (${van.x}, ${van.y}) ${van.widthSq}×${van.lengthSq}, Bastion (${after.x}, ${after.y}) — dx ${dx}, dy ${dy}`,
    );
    const overlap =
      dx < (after.lengthSq + van.lengthSq) / 2 - 0.01 &&
      dy < (after.widthSq + van.widthSq) / 2 - 0.01;
    expect(overlap, 'Bastion nachodzi na furgon').toBe(false);
    // Dojazd na mapie trwa ~0,6 s — zrzut po nim.
    await page.waitForTimeout(1500);
    await page.screenshot({ path: test.info().outputPath('66g-t-runda-2.png') });
    for (const actor of [mg, damian]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
