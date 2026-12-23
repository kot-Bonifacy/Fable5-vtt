import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { apiGm, characterId, invite, userId } from '../../fixtures/nocna-zmiana.ts';
import { startFromPoT6 } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * „Mistrz prostej” (zasada domowa MG z 21.11). Iskra (Ola, **Firefox**) prowadzi
 * sportowy wóz, gang jedzie obok na drugim pasie. Ola:
 *
 * - widzi „Mistrza prostej” obok „Jedź” (w miejscu dawnego „za darmo”);
 * - z wybranym gazem przycisk odmawia — „Mistrz prostej” jedzie prosto;
 * - ogłasza go: auto jedzie prosto, tura przechodzi na gangera, a kokpit mówi
 *   „w następnej rundzie bez Wyścigu”;
 * - w rundzie 2 karta Wyścigu ma jej wiersz bez rzutu, a runda nie czeka na kubek.
 *
 * MG (Chromium) tylko przesuwa tury.
 */

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
const dataOf = <T>(ack: unknown): T => {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(JSON.stringify(ack));
  return typed.data;
};

interface Placed {
  id: string;
  x: number;
  y: number;
  speed: number;
  lane: number;
  moved: boolean;
  straightNext: boolean;
}
interface CombatView {
  round: number;
  activeCombatantId: string | null;
  combatants: { id: string; tokenId: string }[];
}

test.describe
  .serial('@szybkie T72h „Mistrz prostej”: tura za brak Wyścigu w następnej rundzie', () => {
  let mg: Actor;
  let ola: Actor;
  let gm: Socket;
  let sceneId = '';
  let olaCar: Placed;
  let iskraId = '';
  let gangerId = '';

  const vehicle = async (actor: Actor, id: string) =>
    (await actor.store<{ vehicles: Placed[] }>('chase')).vehicles.find((row) => row.id === id);

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    cast.viewport = { width: 1600, height: 1000 };
    mg = await cast.mg('chromium');
    ola = await cast.gracz('Ola', 'firefox', await invite(await apiGm(), 'Ola'));
    gm = await mg.socket();

    sceneId = dataOf<{ id: string }>(
      await emitAck(gm, 'scene:create', { name: 'Prosta', kind: 'chase' }),
    ).id;
    dataOf(
      await emitAck(gm, 'scene:update', {
        sceneId,
        patch: {
          width: 2400,
          height: 1800,
          grid: { sizePx: 100 },
          // Jazda w lewo; trzy pasy po 4 kratki (środki 6, 10, 14), 100 mil/h na starcie.
          chase: { road: { from: 4, to: 16 }, tempo: 20 },
        },
      }),
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }));
    dataOf(await emitAck(gm, 'scene:view', { sceneId }));

    const create = async (owner?: string) =>
      dataOf<{ id: string }>(
        await emitAck(gm, 'vehicle:create', {
          catalogId: 'vehicle.samochod-sportowy',
          ...(owner ? { ownerCharacterId: owner } : {}),
        }),
      ).id;
    const place = async (vehicleId: string, x: number, y: number) =>
      dataOf<Placed>(await emitAck(gm, 'chase:place', { sceneId, vehicleId, x, y }));
    olaCar = await place(await create(characterId('Iskra')), 1200, 600);
    const gangCar = await place(await create(), 1200, 1000);

    iskraId = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        characterId: characterId('Iskra'),
        ownerId: userId('Ola'),
        x: 200,
        y: 200,
      }),
    ).id;
    dataOf(
      await emitAck(gm, 'vehicle:seat', { tokenId: iskraId, sceneVehicleId: olaCar.id, seat: 0 }),
    );
    gangerId = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', { sceneId, name: 'Ganger', x: 200, y: 400 }),
    ).id;
    dataOf(
      await emitAck(gm, 'vehicle:seat', { tokenId: gangerId, sceneVehicleId: gangCar.id, seat: 0 }),
    );

    await closeNotices(mg.page);
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, 'Prosta').getByRole('button', { name: 'Pokaż' }).click();

    const combat = dataOf<CombatView>(
      await emitAck(gm, 'combat:start', { sceneId, tokenIds: [iskraId, gangerId] }),
    );
    for (const row of combat.combatants) {
      dataOf(
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: row.id,
          initiative: row.tokenId === iskraId ? 18 : 12,
        }),
      );
    }
    // Runda 1: ganger rzuca od serwera, kubek Oli MG pomija drugą „Następną turą”.
    scriptDice([5]);
    const paused = dataOf<CombatView>(await emitAck(gm, 'combat:next', undefined));
    expect(paused).toMatchObject({ round: 1, activeCombatantId: null });
    dataOf(await emitAck(gm, 'combat:next', undefined));
    await closeNotices(ola.page);
    await closeNotices(mg.page);
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('„Mistrz prostej” stoi obok „Jedź” i odmawia przy wybranym gazie (Firefox)', async () => {
    const group = ola.page.getByTestId('hud-vehicle');
    await expect(group).toBeVisible();
    const straight = group.getByTestId('straight-master');
    await expect(straight).toBeVisible();
    await expect(straight).toHaveText('Mistrz prostej');
    // Napisu „za darmo” przy „Jedź” już nie ma — miejsce zajmuje „Mistrz prostej”.
    await expect(group.locator('.hud-drive-row')).not.toContainText('za darmo');
    // Oba w jednym wierszu.
    const go = await group.getByRole('button', { name: /^Jedź/ }).boundingBox();
    const box = await straight.boundingBox();
    expect(Math.abs(go!.y + go!.height / 2 - (box!.y + box!.height / 2))).toBeLessThan(4);
    expect(box!.x).toBeGreaterThan(go!.x);
    await group.screenshot({ path: test.info().outputPath('mistrz-prostej.png') });

    await group.getByRole('button', { name: /^Gaz/ }).click();
    await expect(straight).toHaveClass(/hud-drive-go--refused/);
    await expect(group.locator('.hud-drive-row')).toContainText('Akcja Ruchu');
    await group.screenshot({ path: test.info().outputPath('mistrz-prostej-gaz.png') });
    await group.getByRole('button', { name: /^Gaz/ }).click();
    await expect(straight).not.toHaveClass(/hud-drive-go--refused/);
  });

  test('ogłoszenie jedzie prosto i oddaje turę; w rundzie 2 Iskra nie rzuca (Firefox)', async () => {
    const before = (await vehicle(ola, olaCar.id))!;
    const group = ola.page.getByTestId('hud-vehicle');
    await group.getByTestId('straight-master').click();
    await expect.poll(async () => (await vehicle(ola, olaCar.id))?.straightNext).toBe(true);
    const after = (await vehicle(ola, olaCar.id))!;
    expect(after).toMatchObject({ moved: true, lane: before.lane, speed: before.speed });
    await expect(group.locator('.hud-vehicle-straight')).toContainText(
      'w następnej rundzie bez Wyścigu',
    );
    await group.screenshot({ path: test.info().outputPath('mistrz-prostej-po.png') });
    // Tura przeszła na gangera — kolejka idzie do MG osobnym zdarzeniem, po autach.
    await expect
      .poll(async () => {
        const { combat } = await mg.store<{ combat: CombatView | null }>('combat');
        return combat?.combatants.find((row) => row.id === combat.activeCombatantId)?.tokenId;
      })
      .toBe(gangerId);

    // Runda 2: rzuca tylko ganger — sam w Wyścigu, więc Wyścigu nie ma i runda nie stoi.
    const round2 = dataOf<CombatView>(await emitAck(gm, 'combat:next', undefined));
    expect(round2.round).toBe(2);
    expect(round2.activeCombatantId).not.toBeNull();
    await expect(ola.page.locator('.dice-cup-label', { hasText: 'Wyścig' })).toHaveCount(0);
  });
});
