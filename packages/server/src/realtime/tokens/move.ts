import type { SessionUser, TokenMovePayload } from '@vtt/shared';
import {
  EMPTY_TOKEN_SIGHTINGS,
  ROLE_GM,
  WALK_LANDING_SLACK_CELLS,
  clampTokenPosition,
  facingFromDelta,
  facingFromPath,
  projectOntoRoute,
  readTokenSightings,
  routeWaypointsBefore,
  sanitizeTokenPath,
  snapTokenPosition,
} from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { animalHandMoved, animalOwnerMoved } from '../animal-hooks.js';
import { chargeGmSeatDrop, movingVehicleExitReason, settleSeatAfterGmDrop } from '../chase.js';
import { requireCampaignId } from '../combat-rows.js';
import { findGrapple, loadCombat } from '../combat.js';
import { createMixedRng } from '../dice-rng.js';
import {
  COMBAT_PENDING,
  checkSighting,
  refuseMoveBeforeSightedFight,
  sightedFightPending,
} from '../foe-sighting.js';
import { runHiddenFiguresAfterMove } from '../hidden-figures.js';
import type { HiddenSpot } from '../hidden-notice.js';
import {
  emitNoticeHalt,
  hiddenNoticeDue,
  rollHiddenNotice,
  showHiddenSpots,
} from '../hidden-notice.js';
import { MOVE_HALTED, MOVE_NOT_PLANNED, validateTokenMove } from '../movement.js';
import { operatedMoveFor } from '../netdevices.js';
import { enforceNetRunRange } from '../netice.js';
import { refuseMoveWhileJackedIn } from '../netrun-io.js';
import { markRadarMoved } from '../radar.js';
import type { RealtimeDeps } from '../registry.js';
import { OverspendAsk, RealtimeError, asksBeforeOverspend, defineEvent } from '../registry.js';
import { requireCampaignToken, toSnapScene } from '../token-rows.js';
import {
  activeWalk,
  endWalk,
  isCurrentWalk,
  markWalkHalted,
  walkHaltedRecently,
} from '../walks.js';
import { runZonesAfterMove } from '../zones.js';
import { emitSceneTokensToPlayers, emitTokenUpsert, emitTokensById } from './emit.js';
import { marchFacing } from './facing.js';
import { emitTokenMoveFrame } from './move-frame.js';

/**
 * Drags whoever this token is Holding (stage 14d).
 *
 * The Held one keeps their offset rather than being teleported on top of the
 * Attacker: a grapple is two people shuffling, not one carrying the other. The
 * position is clamped but deliberately *not* snapped — snapping both would pull
 * them onto the same square whenever the offset is under half a cell.
 *
 * Nothing here is judged: the Attacker's own drag has already been through the
 * budget, and RAW gives the Held one no say in the matter.
 */
async function dragGrappledToken(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  mover: Token,
  delta: { dx: number; dy: number },
): Promise<void> {
  if (delta.dx === 0 && delta.dy === 0) return;
  const combat = await loadCombat(deps.ctx.prisma, scene.id);
  if (!combat) return;
  const combatant = combat.combatants.find((row) => row.tokenId === mover.id);
  if (!combatant) return;
  const pair = findGrapple(combat, combatant);
  // Only the Attacker drags; being Held does not let you tow your captor.
  if (!pair || pair.attacker.id !== combatant.id || !pair.defender.tokenId) return;

  const held = await deps.ctx.prisma.token.findUnique({ where: { id: pair.defender.tokenId } });
  if (!held || held.sceneId !== scene.id) return;
  const snapScene = toSnapScene(scene);
  const { x, y } = clampTokenPosition(held.x + delta.dx, held.y + delta.dy, held.size, snapScene);
  if (x === held.x && y === held.y) return;
  await deps.ctx.prisma.token.update({ where: { id: held.id }, data: { x, y } });
  // An upsert rather than a move frame: the audience for the Held token can
  // differ from the mover's (fog, dynamic vision), and `emitTokensById` already
  // answers that question per viewer. `moved`, because this upsert is the move.
  await emitTokensById(deps, campaignId, [held.id], { moved: true });
}

export const tokenMoveEvent = defineEvent<TokenMovePayload, { x: number; y: number }>({
  name: 'token:move',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const landed = await performTokenMove(deps, { campaignId, user, payload, hand: true });
    if (payload?.final === true) animalHandMoved(payload.tokenId);
    // Etap 65b: MG upuścił figurę na scenie pościgu — na fotel siada, na jezdnię
    // wysiada. Po zapisanym lądowaniu, żeby fotel liczył się z pola, na którym stanęła.
    if (user.role === ROLE_GM && payload?.final === true) {
      const { scene } = await requireCampaignToken(deps.ctx.prisma, campaignId, payload.tokenId);
      await settleSeatAfterGmDrop(deps, campaignId, scene, payload.tokenId);
    }
    return landed;
  },
});

/**
 * Figury, za które klatka marszu właśnie rzuca ukrytą Percepcję (24.10) —
 * równoległa klatka nie pyta drugi raz, zanim pierwsza zapisze próby.
 */
const noticeRolling = new Set<string>();

/**
 * One move, socket-free (stage 20b) — the bot walking its figure goes through
 * this, so „a bot is a player, not a second set of rules" stays literally true:
 * the same clamp, the same snap, the same `validateTokenMove`, the same audience.
 */
export async function performTokenMove(
  deps: RealtimeDeps,
  options: {
    campaignId: string;
    /** Whose permissions apply; a bot borrows the GM account (stage 11). */
    user: SessionUser;
    payload: TokenMovePayload | undefined;
    /**
     * Lądowanie osądzone i opłacone już przez wołającego (Skok, `jump.ts`,
     * 19.10.2026): bez trasy marszu i bez `validateTokenMove`, które
     * odmówiłoby przeskoczonej bariery i policzyłoby metry drugi raz.
     * Nigdy z drutu.
     */
    judged?: boolean;
    /**
     * Ruch z ręki na mapie (`token:move` z gniazda). Tylko taki ruch MG
     * wyciąga figurę z fotela auta (65b) — bot pożycza konto MG, ale w aucie
     * jest pasażerem i nie chodzi.
     */
    hand?: boolean;
  },
): Promise<{ x: number; y: number }> {
  {
    const { campaignId, user, payload } = options;
    const judged = options.judged === true;
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    const isGm = user.role === ROLE_GM;
    // Etap 70c: dron przejęty w Sieci — prawo daje węzeł (`operatorOf`), metry
    // aktywacja urządzenia. Bot na koncie MG i ręka MG idą zwykłą drogą.
    const operated =
      !isGm && !judged && token.ownerId !== user.id
        ? await operatedMoveFor(deps, campaignId, user, token.id)
        : null;
    // Non-owners get NOT_FOUND-style rejection semantics only for hidden
    // tokens (existence must not leak); owning a visible token is required.
    if (!isGm && token.hidden && !operated) throw new RealtimeError('TOKEN_NOT_FOUND');
    if (!isGm && token.ownerId !== user.id && !operated) throw new RealtimeError('FORBIDDEN');
    // „Ruch graczy: Stop" (etap 45; blokada mapy z 12.09): drużyna, która
    // dostanie planszę przed rozpoczęciem gry, obejdzie ją własną figurą i pozna
    // zanim MG cokolwiek powie. Stop to Pauza z Foundry — zatrzymuje także
    // uczestnika walki w jego turze. Sprawdzane **tu**, a nie
    // w `validateTokenMove`: tamto pyta o Turę, pulę i ściany, więc odpowiada
    // dopiero na upuszczeniu (`final`), a Stop ma odrzucić także pojedynczą
    // klatkę ciągnięcia. MG nie jest nim związany nigdy (jak budżetem Tury, 14b).
    if (!isGm && scene.playerMove === 'stop') throw new RealtimeError('MOVE_LOCKED');
    // Etap 65b: figura w fotelu jedzie z autem — przesiada się `vehicle:seat`,
    // a z auta wyciąga ją tylko ręka MG (wysiadka na jezdnię, decyzja MG 4).
    // 07.11.2026: lądowanie marszu MG też jest „ręką” (`hand`), ale bez
    // `dragged` — klik w jezdnię wyprowadzał NPC-a z fotela mimo poprawki
    // z 04.11 w `token:walk`, o który marsz MG nie pyta.
    const gmDrop = isGm && options.hand === true && !judged;
    if (
      token.sceneVehicleId !== null &&
      (!gmDrop || (payload?.final === true && payload.dragged !== true))
    ) {
      throw new RealtimeError('IN_VEHICLE');
    }
    // 02.11.2026 (MG): podłączona figura stoi — każda klatka, nie tylko
    // upuszczenie, bo ruch w zasięgu też jest zakazany. Ręka MG przechodzi
    // (sędzia), a bot pożycza konto MG, ale `hand` ma tylko gniazdo.
    await refuseMoveWhileJackedIn(
      deps.ctx.prisma,
      token.id,
      isGm && options.hand === true && !judged,
    );
    // Etap 56: drużyna zobaczyła wroga — do „Rozpocznij walkę” albo „Odwołaj”
    // gracze stoją, także z klatkami marszu, które były już w drodze.
    await refuseMoveBeforeSightedFight(deps, scene.id, user);
    if (typeof payload?.x !== 'number' || typeof payload?.y !== 'number') {
      throw new RealtimeError('BAD_REQUEST');
    }
    if (!Number.isFinite(payload.x) || !Number.isFinite(payload.y)) {
      throw new RealtimeError('BAD_REQUEST');
    }

    let final = payload.final === true;
    const snapScene = toSnapScene(scene);
    let { x, y } = final
      ? snapTokenPosition(payload.x, payload.y, token.size, snapScene)
      : clampTokenPosition(payload.x, payload.y, token.size, snapScene);

    /**
     * Łamana, po której figura szła — do rachunku metrów, kierunku i stref.
     * Z ręki klienta tylko u MG i przy lądowaniu bez zatwierdzonej trasy.
     */
    let reportedPath = sanitizeTokenPath(payload.path);
    // Etap 52: klatka pośrednia gracza to krok marszu po trasie zatwierdzonej
    // `token:walk`, a jej pozycja jest **rzutowana na tę trasę** — z niej
    // liczy się widzenie i pamięć odkrytego, więc gracz nie zobaczy niczego
    // poza drogą, którą wolno mu przejść. Bez trasy klatka pośrednia nie
    // istnieje (przeciąganie przez mur odsłaniało pokój za nim). Lądowanie
    // bez trasy zostaje: sprawdza je w całości `validateTokenMove`, a widzenie
    // liczy się dopiero z pozycji, którą przyjęło.
    const walk = isGm || judged ? null : activeWalk(token.id, user.id, scene.id, token);
    if (!isGm && !final && !walk) throw new RealtimeError(MOVE_NOT_PLANNED);
    // Etap 58a: klient dobiegł do celu, zanim doszło do niego `token:halt` —
    // jego lądowanie bez trasy poniosłoby figurę dalej, na to, przed czym stanęła.
    if (!isGm && !judged && final && !walk && walkHaltedRecently(token.id, user.id)) {
      throw new RealtimeError(MOVE_HALTED);
    }
    /** Klatka marszu, która stała się lądowaniem przy ukrytej rzeczy (58a). */
    let noticeHalt = false;
    /** Lądowanie kończy marsz po zatwierdzonej trasie — puli nie płaci (24.10). */
    let marched = false;
    /** Zdane ukryte Testy Percepcji — pokażą się po lądowaniu (24.10). */
    const spots: HiddenSpot[] = [];
    if (walk) {
      const hit = projectOntoRoute(walk.route, { x, y });
      if (!final) {
        walk.reached = Math.max(walk.reached, hit.distance);
        ({ x, y } = clampTokenPosition(hit.point.x, hit.point.y, token.size, snapScene));
        // Etap 58a (ukryty rzut od 24.10): pierwsze pole marszu w zasięgu
        // ukrytej rzeczy, której ta postać jeszcze nie sprawdzała — serwer
        // rzuca tu Percepcję w ukryciu. Porażka nie zatrzymuje, sukces
        // zamienia klatkę w lądowanie, więc figura płaci za przebyty kawałek
        // jak każda (Tura w walce; poza nią nic, 24.10) i nie wchodzi w to, co
        // zauważyła. Na polu, na którym nie wolno stanąć, nikt nie rzuca —
        // następna klatka spróbuje jeszcze raz.
        const stand = snapTokenPosition(x, y, token.size, snapScene);
        // Przejęty dron (70c) nie rzuca Percepcji w drodze — to nie postać.
        if (
          !operated &&
          !noticeRolling.has(token.id) &&
          (await hiddenNoticeDue(deps, campaignId, scene, token, stand))
        ) {
          noticeRolling.add(token.id);
          try {
            const passed = routeWaypointsBefore(walk.route, hit.distance);
            const fits = await validateTokenMove(
              deps,
              campaignId,
              user,
              {
                scene,
                token,
                from: { x: token.x, y: token.y },
                to: stand,
                path: passed,
                marched: true,
                ...(walk.extra === true ? { extra: true } : {}),
              },
              { dryRun: true },
            ).then(
              () => true,
              () => false,
            );
            if (fits) {
              spots.push(
                ...(await rollHiddenNotice(deps, { campaignId, user, scene, token, stand })),
              );
            }
            // Równoległa klatka mogła już zatrzymać ten marsz — wygrywa pierwsza.
            if (spots.length > 0 && isCurrentWalk(token.id, walk)) {
              endWalk(token.id);
              markWalkHalted(token.id, user.id);
              noticeHalt = true;
              marched = true;
              final = true;
              ({ x, y } = stand);
              reportedPath = passed;
            }
          } finally {
            noticeRolling.delete(token.id);
          }
        }
      } else {
        // Przerwany marsz ląduje na polu, w które figura wchodziła — najwyżej
        // kratkę od trasy. Dalej to już nie ten marsz: trasa przepada, a
        // lądowanie ocenia się samo, jak każde bez trasy.
        // Płaci się do najdalszego punktu, do którego doszły klatki — marsz
        // pokazany stołowi do końca i „cofnięty” na start nie jest darmowy.
        if (hit.offset > WALK_LANDING_SLACK_CELLS * scene.gridSizePx + 1) endWalk(token.id);
        else {
          marched = true;
          reportedPath = routeWaypointsBefore(walk.route, Math.max(walk.reached, hit.distance));
        }
      }
    }

    /**
     * Which way walking left the figure looking (stage 27j).
     *
     * Set only once the drop has been paid for, and only when the walk was long
     * enough to mean something: a refused move must not turn the figure, and
     * neither must a drop half a pixel from where it started. Null keeps a
     * hand-set facing — „manual holds until the next move" is the GM's decision
     * of 21.08, and a move that never happened is not the next move.
     */
    let turnedTo: number | null = null;

    /** Sends one frame of this token's movement to everyone entitled to it. */
    const broadcast = (position: { x: number; y: number }, isFinal: boolean): Promise<void> =>
      emitTokenMoveFrame(deps, campaignId, scene, token, {
        sceneId: scene.id,
        tokenId: token.id,
        x: position.x,
        y: position.y,
        final: isFinal,
        byUserId: user.id,
        ...(turnedTo === null ? {} : { facing: turnedTo }),
      });

    /** Ukryta figura w nowej kryjówce — zauważający dostaną listy bez niej (58d). */
    let lostSpotters: Token | null = null;
    if (final) {
      // Only the drop is judged (stage 14c). Intermediate frames are a hand in
      // motion, not a decision — charging them would bill a player for hovering.
      // Ręka MG jest darmowa (05.11.2026, decyzja MG): przeciągnięcie przez MG
      // — także wysiadka z auta na jezdnię — nie zdejmuje figurze metrów.
      // Wszystkie odmowy `validateTokenMove` i tak MG przepuszczają, więc
      // pominięcie go nie otwiera niczego poza budżetem. Marsz MG klikiem
      // (bez `dragged`) i bot na koncie MG (bez `hand`) płacą jak dotąd.
      const gmHand = isGm && options.hand === true && payload.dragged === true;
      try {
        // 21.11.2026 (MG): wysiadka z jadącego auta na jezdnię to ręka MG poza
        // zasadami pościgu — ten sam pasek „Poza zasadami”, co przekroczenie
        // budżetu tury, a „Wykonaj mimo to” powtarza lądowanie bez pytania.
        if (gmHand && asksBeforeOverspend(user)) {
          const reason = await movingVehicleExitReason(deps.ctx.prisma, scene, token, { x, y });
          if (reason) throw new OverspendAsk({ actorName: token.name, reason });
        }
        // 24.11.2026 (MG): fotel z ręki MG kosztuje figurę Akcję jak gracza.
        if (isGm && options.hand === true) {
          await chargeGmSeatDrop(deps, campaignId, scene, token, { x, y }, user);
        }
        if (!judged && !gmHand)
          await validateTokenMove(deps, campaignId, user, {
            scene,
            token,
            from: { x: token.x, y: token.y },
            to: { x, y },
            path: reportedPath,
            marched,
            ...(!operated && (payload.extra === true || (noticeHalt && walk?.extra === true))
              ? { extra: true }
              : {}),
            ...(operated ? { operated } : {}),
          });
      } catch (error) {
        if (walk) endWalk(token.id);
        // Everybody watching the drag has the figure standing where it was
        // dropped. The mover snaps it back off the ack; the audience needs to
        // be told, or a refused move would look like it happened to them.
        await broadcast({ x: token.x, y: token.y }, true);
        throw error;
      }
      // The route the hand actually took decides the facing, not the straight
      // line to the landing square: a figure that walked round a corner is
      // looking down the corridor it came out of, not back at where it started.
      if (walk) endWalk(token.id);
      const walked = reportedPath;
      turnedTo =
        (walked ? facingFromPath([{ x: token.x, y: token.y }, ...walked]) : null) ??
        facingFromDelta(x - token.x, y - token.y);
      await deps.ctx.prisma.token.update({
        where: { id: token.id },
        data: { x, y, ...(turnedTo === null ? {} : { facing: turnedTo }) },
      });
      // „Atakujący ciągnie go ze sobą, gdy wykonuje swoją Akcję Ruchu" (s. 176).
      // The metres were already charged to the one doing the dragging — the
      // Held one pays nothing, because they are not the one walking.
      await dragGrappledToken(deps, campaignId, scene, token, {
        dx: x - token.x,
        dy: y - token.y,
      });
      // „Wyjście poza zasięg punktu dostępu bez uprzedniego odłączenia się
      // powoduje automatyczne (awaryjne) odłączenie" (s. 198, stage 26b). Asked
      // here rather than in the netrunning module because *walking* is what
      // triggers it, and this is the one place every walk lands.
      const jackedOut = await enforceNetRunRange(
        deps,
        campaignId,
        scene,
        { ...token, x, y },
        user,
        createMixedRng(),
      );
      // The bill an unsafe exit runs up (stage 26c) lands on sheets and on
      // stickers, so whatever it touched has to go back out to the table.
      if (jackedOut.tokenIds.length > 0) {
        await emitTokensById(deps, campaignId, jackedOut.tokenIds);
      }
      // „Cel bez odpowiedniej przepustki wchodzi na strzeżony obszar" (s. 213,
      // stage 26f). Asked here for the same reason the disconnect is: this is
      // the one place every walk lands, and a second „a figure moved" would
      // drift from this one the first time somebody changed either.
      const moved = {
        campaignId,
        user,
        scene,
        token,
        from: { x: token.x, y: token.y },
        to: { x, y },
        path: reportedPath ?? [],
      };
      // Etap 70c: przejęty dron nie odpala stref i nie rzuca Percepcji na
      // ukryte rzeczy po drodze — jest okiem i lufą netrunnera, nie postacią.
      if (!operated) {
        spots.push(...(await runZonesAfterMove(deps, moved)).spots);
        // Etap 58d: ukryte figury, obok których przeszła — ta sama droga co strefy.
        spots.push(...(await runHiddenFiguresAfterMove(deps, moved)));
      }
      // Ukryta figura, która zmieniła miejsce, siedzi w nowej kryjówce (58d):
      // kto ją zauważył, traci ją z mapy, a każda postać dostaje nowy rzut.
      if (
        token.hidden &&
        (x !== token.x || y !== token.y) &&
        token.sightings !== EMPTY_TOKEN_SIGHTINGS
      ) {
        const reset = await deps.ctx.prisma.token.update({
          where: { id: token.id },
          data: { sightings: EMPTY_TOKEN_SIGHTINGS },
        });
        if (readTokenSightings(token.sightings).users.length > 0) lostSpotters = reset;
      }
    }

    await broadcast({ x, y }, final);
    if (lostSpotters) {
      // MG — świeży widok bez „zauważona”, gracze — listy bez figury.
      await emitTokenUpsert(deps, campaignId, scene, lostSpotters);
      await emitSceneTokensToPlayers(deps, campaignId, scene);
    }
    // Etap 58a: najpierw „przystaje”, potem rzut i „zauważa” — w tej
    // kolejności gracz ma to przeczytać, a lądowanie leży już w jego magazynie.
    if (noticeHalt) await emitNoticeHalt(deps, campaignId, scene, token);
    await showHiddenSpots(deps, campaignId, scene, token, spots);
    // Etap 79h1 (G10): Radar/Sonar liczy ruch od tej figury, nawet gdy jej
    // poprzedniej pozycji jeszcze nie znał.
    markRadarMoved(scene.id, token.id);
    // Etap 56: czy ten krok (albo ruch wroga) pokazał drużynie wroga. Klatka
    // marszu jeszcze nie leży w bazie, więc jedzie jako pozycja na żywo.
    const halted = await checkSighting(
      deps,
      campaignId,
      scene,
      final ? undefined : { tokenId: token.id, x, y, ...marchFacing(scene, token, walk, { x, y }) },
    );
    const stopped = halted.get(token.id);
    if (stopped) return stopped;
    // Etap 83e: samodzielny pies rusza za panem, jeszcze zanim ten dojdzie.
    await animalOwnerMoved(deps, campaignId, scene, token, final);
    // Klatka gracza, która przeszła bramkę, zanim równoległa klatka zauważenia
    // założyła starcie, rozesłała pozycję za polem zatrzymania — stół dostaje
    // z powrotem pole z bazy, a gracz odmowę.
    if (!isGm && !final && (await sightedFightPending(deps, scene.id))) {
      const standing = await deps.ctx.prisma.token.findUnique({ where: { id: token.id } });
      if (standing) await broadcast({ x: standing.x, y: standing.y }, true);
      throw new RealtimeError(COMBAT_PENDING);
    }
    return { x, y };
  }
}
