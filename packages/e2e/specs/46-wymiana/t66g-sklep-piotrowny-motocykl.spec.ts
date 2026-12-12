import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { query } from '../../fixtures/db.ts';
import { campaignId, characterId } from '../../fixtures/nocna-zmiana.ts';
import { MG_ENGINE, PLAYER_ENGINE } from '../../fixtures/regresja.ts';
import {
  ROLES,
  dataOf,
  gmSocket,
  keepPartyOnScene,
  startFromRoleStart,
  userIdOf,
} from '../../fixtures/role.ts';
import { setPlayerMove } from '../../fixtures/scene.ts';
import {
  SHOP_START,
  addShopScene,
  edOf,
  enterShop,
  openShop,
  salonOf,
  shopCorner,
  workshopOf,
} from '../../fixtures/sklep-piotrowny.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation } from '../../fixtures/table.ts';

/**
 * Motocykl w warsztacie Piotrówny (zlecenie MG z 28.11.2026: „montaż uzbrojenia
 * i innych elementów wyposażenia do motocykli, z ograniczeniami specyficznymi
 * — brak osłony dla jadącego motocyklem”).
 *
 * Koleina (Nomada z `role-start`, gracz Damian — **Firefox**) kupuje w salonie
 * motocykl „Żądło”, a warsztat przy ladzie pokazuje listę z s. 163–165 dla
 * motocykla. Wyrocznią jest `BIKE` spisana z podręcznika, nie kod.
 *
 * Sprawdza:
 * - 13 ofert: uzbrojenie (karabin, miotacz, broń biała), pancerz, szyby, kosz,
 *   zespolenie… — bez Wzmocnionej konstrukcji, rakiet, stanowiska, pługa,
 *   kolczatki i Zakwaterowania;
 * - Opancerzenie i szyby z dopiskiem, że jadący zostają bez osłony;
 * - szyby czekają na kosz (Ulepszenie foteli), po koszu wchodzą;
 * - karabin, miotacz i pancerz montują się od razu, kosz daje 4 fotele.
 * Osłonę w jeździe i zrzucenie z taranu sprawdzają testy serwera
 * (`chase-combat.test.ts`, `chase-ram.test.ts`).
 */

const NOMAD = ROLES.nomad;
const BIKE_MODEL = 'vehicle.zadlo';
const START_EDDIES = 100_000;

/** Ulepszenia motocykla z s. 163–165 (rodzaje „wszystkie”, „lądowe”, „motocykle”). */
const BIKE = [
  'armoredHull',
  'bulletproofGlass',
  'commCenter',
  'nitro',
  'flamethrower',
  'machineGun',
  'extraSeats',
  'security',
  'smuggling',
  'meleeMount',
  'hovercraft',
  'avEngines',
  'interfaceLink',
];
/** Tylko „wszystkie pojazdy prócz motocykli…”, auta albo z Wzmocnioną konstrukcją. */
const NOT_ON_BIKE = ['reinforced', 'rocketPod', 'heavyMount', 'ram', 'spikes', 'quarters'];
const entryOf = (id: string) =>
  `vehicle-upgrade.${id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

interface VehicleRow {
  id: string;
  layout: string;
  system: string;
}

test.describe.serial('@szybkie T66g „Sklep Piotrówny”: motocykl w warsztacie', () => {
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let sceneId = '';
  let koleina = '';
  let bikeId = '';

  const vehicles = () =>
    query<VehicleRow>(
      'SELECT id, layout, system FROM Vehicle WHERE ownerCharacterId = ? ORDER BY createdAt',
      characterId(NOMAD.card),
    );
  const system = () =>
    JSON.parse(vehicles().find((row) => row.id === bikeId)!.system) as {
      kind: string;
      seats: number;
      upgrades: { upgradeId: string }[];
    };
  const countOf = (id: string) => system().upgrades.filter((row) => row.upgradeId === id).length;
  const offer = (id: string) =>
    workshopOf(damian).locator(`[data-vehicle-upgrade-offer="${entryOf(id)}"]`);
  const buyButton = (id: string) => offer(id).getByRole('button');
  async function buy(id: string) {
    const button = buyButton(id);
    await expect(button, id).toBeEnabled();
    await button.click();
    await expect(button).toContainText('Na pewno?');
    await button.click();
    await expect.poll(() => countOf(id), { message: id }).toBe(1);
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

  test('66g-m.1 Koleina wchodzi do sklepu i kupuje motocykl „Żądło” (Firefox)', async () => {
    sceneId = await addShopScene(mg);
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

    await enterShop(damian, koleina, sceneId);
    await openShop(damian);
    const bikeOffer = salonOf(damian).locator(`[data-vehicle-offer="${BIKE_MODEL}"]`);
    await expect(bikeOffer).toBeVisible();
    const button = bikeOffer.getByRole('button');
    expect(edOf(await button.innerText())).toBeGreaterThan(0);
    await button.click();
    await expect(button).toContainText('Na pewno?');
    await button.click();
    await expect.poll(() => vehicles().length).toBe(1);
    bikeId = vehicles()[0]!.id;
    expect(system()).toMatchObject({ kind: 'motorcycle', seats: 2, upgrades: [] });
    await expect(workshopOf(damian).getByLabel('Auto')).toHaveValue(bikeId);
  });

  test('66g-m.2 warsztat motocykla: lista z podręcznika i dopiski o braku osłony (Firefox)', async () => {
    const offers = await workshopOf(damian)
      .locator('[data-vehicle-upgrade-offer]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-vehicle-upgrade-offer')));
    expect(offers.sort()).toEqual(BIKE.map(entryOf).sort());
    for (const id of NOT_ON_BIKE) await expect(offer(id), id).toHaveCount(0);

    await expect(offer('armoredHull').locator('.vehicle-offer-detail')).toContainText(
      'W motocyklu OB 13 chroni tylko maszynę — jadący zostają bez osłony.',
    );
    await expect(offer('bulletproofGlass').locator('.vehicle-offer-detail')).toContainText(
      'W motocyklu — tylko szyby kosza. Kierowca i pasażer na tandemie jadą bez osłony.',
    );
    await expect(offer('machineGun').locator('.vehicle-offer-detail')).not.toContainText(
      'bez osłony',
    );
    // Szyby czekają na kosz.
    await expect(buyButton('bulletproofGlass')).toBeDisabled();
    await expect(buyButton('bulletproofGlass')).toHaveAttribute(
      'title',
      'Motocykl nie ma szyb — szyby kuloodporne zakłada się dopiero na kosz (Ulepszenie foteli).',
    );
    for (const id of BIKE.filter((row) => row !== 'bulletproofGlass')) {
      await expect(buyButton(id), id).toBeEnabled();
    }
    await workshopOf(damian).screenshot({
      path: test.info().outputPath('66g-m-warsztat-motocykla.png'),
    });
  });

  test('66g-m.3 uzbrojenie i pancerz od razu, szyby po koszu (Firefox)', async () => {
    for (const id of ['machineGun', 'flamethrower', 'armoredHull']) await buy(id);
    await buy('extraSeats');
    expect(system().seats).toBe(2);
    // Kosz: dwa fotele więcej, a szyby mają już na czym stać.
    await expect(buyButton('extraSeats')).toBeDisabled();
    await buy('bulletproofGlass');
    expect(
      system()
        .upgrades.map((row) => row.upgradeId)
        .sort(),
    ).toEqual(
      ['armoredHull', 'bulletproofGlass', 'extraSeats', 'flamethrower', 'machineGun'].sort(),
    );
    const row = vehicles().find((entry) => entry.id === bikeId)!;
    console.log(`[66g-m] motocykl z koszem: układ ${row.layout}`);
    await workshopOf(damian).screenshot({
      path: test.info().outputPath('66g-m-warsztat-po.png'),
    });
  });
});
