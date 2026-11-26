import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { queryOne } from '../../fixtures/db.ts';
import { campaignId, characterId } from '../../fixtures/nocna-zmiana.ts';
import { MG_ENGINE, PLAYER_ENGINE } from '../../fixtures/regresja.ts';
import { ROLES, dataOf, gmSocket, startFromRoleStart, userIdOf } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation } from '../../fixtures/table.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * Tymczasowe oględziny (24.11, MG): po zakończeniu walki na „Reklamacji”
 * i wysiadce graczy z auta (jadącego i stojącego) da się dalej zagrać jazdę
 * bez walki — powrót do foteli, silnik, bieżnia, kierowca ciągnie auto.
 */

const NOMAD = ROLES.nomad;
const SCENE = 'Reklamacja';
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/c8629916-83e7-4fa0-9f64-5a39c680382d/scratchpad/';

interface Placed {
  id: string;
  name: string;
  x: number;
  y: number;
  lane: number;
  speed: number;
  status: string;
  moved: boolean;
  started?: boolean;
  control?: string;
  party?: boolean;
}

const tokenRow = (id: string) =>
  queryOne<{ sceneVehicleId: string | null; vehicleSeat: number | null; x: number; y: number }>(
    'SELECT sceneVehicleId, vehicleSeat, x, y FROM Token WHERE id = ?',
    id,
  );
const tokenId = (name: string): string => {
  const row = queryOne<{ id: string }>(
    'SELECT t.id FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  );
  if (!row) throw new Error(`E2E: no token "${name}"`);
  return row.id;
};

test.describe.serial('Pościg po walce: wysiadka i jazda bez walki', () => {
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let player: Socket;
  let sceneId = '';
  let kombi: Placed;
  let koleina = '';
  let pasazer = '';

  const chase = async (actor: Actor) => actor.store<{ vehicles: Placed[] }>('chase');
  const vehicle = async (actor: Actor, id: string) =>
    (await chase(actor)).vehicles.find((row) => row.id === id);
  const log = (label: string, value: unknown) =>
    console.log(`[po-walce] ${label}: ${JSON.stringify(value)}`);
  /** Bieżnia tak, jak liczy ją klient (`chaseFrameTempo`) — prędkość, którą przewija się droga. */
  const frameTempo = async (actor: Actor) =>
    actor.page.evaluate(() => {
      const hook = window.__vttE2E!;
      const scene = hook.stores.scene!.getState() as {
        scenes?: {
          id: string;
          kind?: string;
          chase?: { tempo: number; running: boolean; pursuitSpeed: number | null };
        }[];
        viewedSceneId?: string;
        activeSceneId?: string;
      };
      const vehicles = (
        hook.stores.chase!.getState() as {
          vehicles: { party: boolean; status: string; control: string; speed: number }[];
        }
      ).vehicles;
      const chaseScene = (
        scene as {
          scene?: { chase?: { tempo: number; running: boolean; pursuitSpeed: number | null } };
        }
      ).scene;
      const tempo = chaseScene?.chase?.tempo ?? -1;
      const party = vehicles.filter(
        (v) => v.party && (v.status === 'racing' || v.status === 'wrecked'),
      );
      const frame =
        chaseScene?.chase?.pursuitSpeed ??
        (party.length === 0
          ? 0
          : party.some((v) => v.control !== 'none' && v.speed > 0)
            ? tempo
            : Math.min(tempo, Math.max(0, ...party.map((v) => v.speed))));
      return {
        running: chaseScene?.chase?.running,
        pursuitSpeed: chaseScene?.chase?.pursuitSpeed,
        tempo,
        frame,
        vehicles: vehicles.map((v) => ({
          party: v.party,
          control: v.control,
          speed: v.speed,
          status: v.status,
        })),
      };
    });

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
    player = await damian.socket();

    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'reklamacja' }),
      'scene:from-template',
    );
    sceneId = created.sceneId;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    await emitAck(gm, 'scene:update', { sceneId, patch: { playerMove: 'explore' } });
    await closeNotices(mg.page);
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, SCENE).getByRole('button', { name: 'Pokaż' }).click();
    await expect.poll(async () => (await chase(mg)).vehicles.length).toBe(3);
    kombi = (await chase(mg)).vehicles.find((row) => row.name === 'Kombi z dziupli')!;

    koleina = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: NOMAD.card,
        characterId: characterId(NOMAD.card),
        ownerId: userIdOf(NOMAD.player),
        x: 2950,
        y: 1600,
      }),
      'token:create',
    ).id;
    pasazer = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Pasażer',
        ownerId: userIdOf(NOMAD.player),
        x: 3150,
        y: 1600,
      }),
      'token:create',
    ).id;
    // Kierownica dla Koleiny (krok 4 „Zanim ruszycie”), potem gracz sam siada.
    dataOf(
      await emitAck(gm, 'vehicle:allow-driver', {
        sceneVehicleId: kombi.id,
        tokenId: koleina,
        allow: true,
      }),
      'vehicle:allow-driver',
    );
    dataOf(
      await emitAck(player, 'vehicle:seat', {
        tokenId: koleina,
        sceneVehicleId: kombi.id,
        seat: 0,
      }),
      'vehicle:seat gracz kierowca',
    );
    dataOf(
      await emitAck(player, 'vehicle:seat', {
        tokenId: pasazer,
        sceneVehicleId: kombi.id,
        seat: 1,
      }),
      'vehicle:seat gracz pasażer',
    );
    await closeNotices(damian.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('przed walką: jazda bez walki działa (punkt odniesienia)', async () => {
    log('kombi przed walką', await vehicle(damian, kombi.id));
    log('bieżnia przed walką', await frameTempo(damian));
    const before = (await vehicle(damian, kombi.id))!;
    const ack = await emitAck(player, 'chase:move', {
      sceneVehicleId: kombi.id,
      x: before.x - 200,
      y: before.y,
    });
    log('chase:move gracza przed walką', ack);
    await damian.page.screenshot({ path: `${SHOTS}po-walce-0-przed.png` });
  });

  test('walka: runda 1 z „Jedź”, potem koniec walki', async () => {
    const combat = dataOf<{ combatants: { id: string; tokenId: string | null }[] }>(
      await emitAck(gm, 'combat:start', {
        sceneId,
        tokenIds: [koleina, tokenId('Wektor'), tokenId('Kamień')],
      }),
      'combat:start',
    );
    const order: Record<string, number> = { [koleina]: 18 };
    for (const row of combat.combatants) {
      dataOf(
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: row.id,
          initiative: order[row.tokenId ?? ''] ?? 5,
        }),
        'combat:set-initiative',
      );
    }
    scriptDice([3]);
    dataOf(await emitAck(gm, 'combat:next', undefined), 'combat:next'); // runda 1, Wyścig
    dataOf(await emitAck(gm, 'combat:next', undefined), 'combat:next'); // MG pomija Koleinę
    await closeNotices(damian.page);
    const group = damian.page.getByTestId('hud-vehicle');
    await expect(group).toBeVisible();
    await group.getByRole('button', { name: /^Jedź/ }).click();
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.moved).toBe(true);
    log('kombi w walce', await vehicle(damian, kombi.id));
    log('bieżnia w walce', await frameTempo(damian));

    dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
    await expect
      .poll(async () => (await damian.store<{ combat: unknown }>('combat')).combat)
      .toBeNull();
    await expect.poll(async () => (await frameTempo(damian)).pursuitSpeed ?? null).toBeNull();
    log('kombi po walce', await vehicle(damian, kombi.id));
    log('bieżnia po walce', await frameTempo(damian));
    await damian.page.screenshot({ path: `${SHOTS}po-walce-1-koniec.png` });
  });

  test('wysiadka pasażera z jadącego auta: MG dostaje „Poza zasadami”, potem wychodzi', async () => {
    const car = (await vehicle(mg, kombi.id))!;
    expect(car.speed).toBeGreaterThan(0);
    const landing = { x: car.x + 400, y: 1650 };
    const asked = new Promise<{ askId: string; reason: string }>((resolve) =>
      gm.once('combat:overspend-ask', resolve),
    );
    const drop = await emitAck(gm, 'token:move', {
      tokenId: pasazer,
      ...landing,
      final: true,
      dragged: true,
    });
    log('wysiadka z jadącego — ack', drop);
    const ask = await Promise.race([
      asked,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]);
    log('pytanie', ask);
    if (ask)
      dataOf(await emitAck(gm, 'combat:overspend', { askId: ask.askId }), 'combat:overspend');
    await expect.poll(() => tokenRow(pasazer)?.sceneVehicleId ?? null).toBeNull();
    log('kombi po wysiadce pasażera', await vehicle(damian, kombi.id));
    log('bieżnia po wysiadce pasażera', await frameTempo(damian));
  });

  test('kierowca zatrzymuje auto i wysiada bez pytania', async () => {
    const off = await emitAck(player, 'vehicle:engine', { sceneVehicleId: kombi.id, on: false });
    log('silnik off (gracz)', off);
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.speed).toBe(0);
    log('bieżnia przy stojącym aucie z kierowcą', await frameTempo(damian));
    const car = (await vehicle(mg, kombi.id))!;
    let askedAny = false;
    gm.once('combat:overspend-ask', () => (askedAny = true));
    const drop = await emitAck(gm, 'token:move', {
      tokenId: koleina,
      x: car.x + 400,
      y: 1550 - 400,
      final: true,
      dragged: true,
    });
    log('wysiadka kierowcy ze stojącego — ack', drop);
    await expect.poll(() => tokenRow(koleina)?.sceneVehicleId ?? null).toBeNull();
    expect(askedAny).toBe(false);
    log('kombi puste', await vehicle(damian, kombi.id));
    log('bieżnia przy pustym aucie', await frameTempo(damian));
    await damian.page.screenshot({ path: `${SHOTS}po-walce-2-wysiedli.png` });
    // Gracz chodzi po jezdni poza walką.
    const walk = await emitAck(player, 'token:move', {
      tokenId: koleina,
      x: car.x + 300,
      y: 1550 - 400,
      final: true,
    });
    log('krok gracza po jezdni', walk);
  });

  test('jazda bez walki: gracze wracają do foteli, silnik, bieżnia, kierowca ciągnie auto', async () => {
    dataOf(
      await emitAck(player, 'vehicle:seat', {
        tokenId: koleina,
        sceneVehicleId: kombi.id,
        seat: 0,
      }),
      'powrót kierowcy',
    );
    dataOf(
      await emitAck(player, 'vehicle:seat', {
        tokenId: pasazer,
        sceneVehicleId: kombi.id,
        seat: 1,
      }),
      'powrót pasażera',
    );
    log('kombi z kierowcą, silnik zgaszony', await vehicle(damian, kombi.id));
    log('bieżnia — silnik zgaszony', await frameTempo(damian));
    const on = await emitAck(player, 'vehicle:engine', { sceneVehicleId: kombi.id, on: true });
    log('silnik on (gracz)', on);
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.speed).toBeGreaterThan(0);
    log('kombi jedzie', await vehicle(damian, kombi.id));
    log('bieżnia jedzie', await frameTempo(damian));
    expect((await frameTempo(damian)).frame).toBeGreaterThan(0);

    const before = (await vehicle(damian, kombi.id))!;
    const move = await emitAck(player, 'chase:move', {
      sceneVehicleId: kombi.id,
      x: before.x - 300,
      y: before.y + 400,
    });
    log('chase:move gracza po walce', move);
    expect(move.ok).toBe(true);
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.x).not.toBe(before.x);
    log('kombi po przeciągnięciu', await vehicle(damian, kombi.id));
    const hud = damian.page.getByTestId('hud-vehicle');
    log('kokpit widoczny poza walką', await hud.isVisible());
    await damian.page.screenshot({ path: `${SHOTS}po-walce-3-jazda.png` });
    await mg.page.screenshot({ path: `${SHOTS}po-walce-3-jazda-mg.png` });
    log('błędy konsoli gracza', damian.unexpectedErrors());
    log('błędy konsoli MG', mg.unexpectedErrors());
  });

  test('kierowca wysiada z JADĄCEGO auta (po walce): co widzą klienci', async () => {
    // Pasażer wysiada pierwszy, potem kierowca — oba z jadącego auta.
    for (const id of [pasazer, koleina]) {
      const car = (await vehicle(mg, kombi.id))!;
      const asked = new Promise<{ askId: string }>((resolve) =>
        gm.once('combat:overspend-ask', resolve),
      );
      const drop = await emitAck(gm, 'token:move', {
        tokenId: id,
        x: car.x + 500,
        y: id === koleina ? 1150 : 1650,
        final: true,
        dragged: true,
      });
      log('wysiadka z jadącego — ack', drop);
      const ask = await asked;
      dataOf(await emitAck(gm, 'combat:overspend', { askId: ask.askId }), 'combat:overspend');
      await expect.poll(() => tokenRow(id)?.sceneVehicleId ?? null).toBeNull();
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
    log('kombi u gracza 2 s po wysiadce kierowcy', await vehicle(damian, kombi.id));
    log('bieżnia u gracza 2 s po wysiadce', await frameTempo(damian));
    log('kombi u MG 2 s po wysiadce', await vehicle(mg, kombi.id));
    await damian.page.screenshot({ path: `${SHOTS}po-walce-4-wysiadka-w-biegu.png` });
    await damian.page.reload();
    await expect.poll(async () => (await chase(damian)).vehicles.length).toBeGreaterThan(0);
    log('kombi u gracza po przeładowaniu (prawda serwera)', await vehicle(damian, kombi.id));
    log('bieżnia po przeładowaniu', await frameTempo(damian));
  });

  test('i znowu jazda bez walki po wysiadce w biegu', async () => {
    dataOf(
      await emitAck(player, 'vehicle:seat', {
        tokenId: koleina,
        sceneVehicleId: kombi.id,
        seat: 0,
      }),
      'powrót kierowcy 2',
    );
    dataOf(
      await emitAck(player, 'vehicle:seat', {
        tokenId: pasazer,
        sceneVehicleId: kombi.id,
        seat: 1,
      }),
      'powrót pasażera 2',
    );
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.speed).toBeGreaterThan(0);
    log('kombi znowu jedzie', await vehicle(damian, kombi.id));
    log('bieżnia znowu', await frameTempo(damian));
    const before = (await vehicle(damian, kombi.id))!;
    const move = await emitAck(player, 'chase:move', {
      sceneVehicleId: kombi.id,
      x: before.x - 200,
      y: before.y - 400,
    });
    expect(move.ok).toBe(true);
    log('przeciągnięcie 2', move.ok);
  });

  test('zatrzymany furgon zostaje w tyle za jadącym kombi i odpada', async () => {
    const van = (await chase(mg)).vehicles.find((row) => row.name === 'Furgon Militechu')!;
    log('furgon przed', { x: van.x, speed: van.speed, status: van.status });
    log('bieżnia', await frameTempo(damian));
    dataOf(
      await emitAck(gm, 'vehicle:engine', { sceneVehicleId: van.id, on: false }),
      'silnik furgonu',
    );
    const t0 = Date.now();
    const samples: unknown[] = [];
    for (let i = 0; i < 4; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const row = await vehicle(damian, van.id);
      samples.push({ t: Date.now() - t0, x: row?.x, status: row?.status });
    }
    log('furgon co sekundę u gracza', samples);
    await damian.page.screenshot({ path: `${SHOTS}po-walce-5-furgon-w-tyle.png` });
    await expect
      .poll(async () => (await vehicle(mg, van.id))?.status, { timeout: 60_000 })
      .toBe('behind');
    log('furgon odpadł po ms', Date.now() - t0);
    await expect.poll(async () => await vehicle(damian, van.id)).toBeUndefined();
    log(
      'czat',
      queryOne<{ text: string }>('SELECT text FROM ChatMessage ORDER BY createdAt DESC LIMIT 1'),
    );
    log(
      'kombi stoi w kadrze',
      await vehicle(damian, kombi.id).then((v) => ({ x: v?.x, speed: v?.speed })),
    );
  });

  test('wszyscy wysiadają z zatrzymanego kombi: droga staje', async () => {
    dataOf(
      await emitAck(player, 'vehicle:engine', { sceneVehicleId: kombi.id, on: false }),
      'silnik kombi',
    );
    const car = (await vehicle(mg, kombi.id))!;
    for (const [id, y] of [
      [koleina, 1150],
      [pasazer, 1650],
    ] as const) {
      dataOf(
        await emitAck(gm, 'token:move', {
          tokenId: id,
          x: car.x + 500,
          y,
          final: true,
          dragged: true,
        }),
        'wysiadka',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 2500));
    log('bieżnia bez auta drużyny', await frameTempo(damian));
    const after = (await vehicle(mg, kombi.id))!;
    log('puste kombi po 2,5 s', { x: after.x, before: car.x, status: after.status });
    expect(after.x).toBe(car.x);
    expect((await frameTempo(damian)).frame).toBe(0);
  });
});
