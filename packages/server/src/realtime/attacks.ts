import { chatFigure } from './chat-figure.js';
import { alertCruisingVehicles } from './chase-autopilot.js';
import { drivesMovingByHand } from './chase-budget.js';
import { withPresentation } from './presentation.js';
import type {
  AttackRollPayload,
  AttackRollResult,
  ChatMessageView,
  CpredAttackMeta,
  CpredAttackRequest,
  CpredCharacterData,
  RollGesture,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  tokenHiddenFrom,
  cpredWorkingCyberware,
  cpredThrowsFromStock,
  cpredEffectiveStats,
  CPRED_ACTION_ATTACK,
  CPRED_STAT_LABELS,
  ROLE_GM,
  barrierArmorAlong,
  barrierConcealPenaltyAlong,
  cpredBarrierModifiers,
  cpredSmokeIgnoredBy,
  cpredSmokeModifiers,
  cpredDarknessModifiers,
  cpredShotHeatsShooter,
  distanceToCover,
  metresPerPixel,
  metresBetween,
  metresBetweenTokens,
  reachMetresBetweenTokens,
  metresForRules,
  planCpredAttack,
  rollFormula,
  tokenCentre,
  tokenTableName,
} from '@vtt/shared';
import { sheetSituationModifiers } from '../sheets.js';
import { requireScenePoint } from './areas.js';
import { postAmmoFailureCards, type AmmoFailureCard } from './ammo-effects.js';
import { planThrowFromStock } from './ammo-stock.js';
import { smokeModifiersAt } from './smoke.js';
import { emitMapFx } from './fx.js';
import { mountedShotFor, requireMountedShotAllowed, saveMountedAmmo } from './vehicle-mounts.js';
import { animalFightVoice, animalHearsNoise } from './animal-hooks.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { isContainerToken } from './containers.js';
import { bringAttackIntoFight } from './attack-encounter.js';
import { refuseActBeforeSightedFight } from './foe-sighting.js';
import { requireTurnSpend } from './combat-actions.js';
import { requireRollableCharacter } from './rolls/roller.js';
import { turnTokenToward } from './tokens.js';
import { heatAfterShot } from './heat.js';
import { lightLevelForRules } from './vision.js';
import {
  requireTargetVehicle,
  vehicleAimPoint,
  vehicleAttackTarget,
  windowBlockFor,
} from './vehicle-targets.js';
import { emitCovers } from './covers.js';
import { isBodyBlocked } from './walls-io.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { createMixedRng } from './dice-rng.js';
import { attackFromSneak, endSneak } from './sneak.js';
import { operatedShotFor } from './netdevices.js';
import { settleAutoDamage } from './attacks/auto-damage.js';
import { CPRED_JAM_DETAIL, jamPoorWeapon, spendAttackCosts } from './attacks/costs.js';
import { evasionPendingOf, markAutoEvasions, runAutoEvasions } from './attacks/evasion.js';
import {
  blockingCoverFor,
  humanShieldOf,
  lineOfFireTo,
  type FireContext,
} from './attacks/line-of-fire.js';
import { attackMapFx } from './attacks/map-fx.js';
import { facedownPenaltyRows } from './attacks/plan.js';
import {
  attackerSightUser,
  buildCharacterSource,
  buildFigureSource,
  requireAttackerScene,
  resolveAttackerToken,
  resolveStatistToken,
  sourceName,
} from './attacks/shooter.js';
import {
  POINT_TARGET_NAME,
  coverAimPoint,
  requireCampaignCover,
  targetEvasionDv,
} from './attacks/target.js';
import { buildAttackMeta } from './attacks/verdict.js';
import { grappleStateForToken, requireCampaignId } from './combat-rows.js';
import { sanitizeGesture } from './gesture.js';
import { toSceneView } from './scene-rows.js';
import { fetchSceneTokensFor, requireCampaignToken, toTokenView } from './token-rows.js';
import { outsideHandsOf, resolveWeaponRow, throwProfileOf } from './weapons/rows.js';

/**
 * Attacks from the map (stage 16).
 *
 * The rule that shapes this module: **the client never sends a distance.** It
 * names an attacker, a weapon and a target token; the server reads both token
 * positions and the scene's scale, measures, and only then looks up the DV.
 * Anything else would let a client pick its own difficulty.
 *
 * The chain matches stage 15: the attack lands as a `roll` chat message whose
 * `attack` metadata carries the verdict and the follow-up damage notation, so
 * pressing „Obrażenia" is an ordinary damage roll that already knows its
 * target, and „Zastosuj" is the stage 15 flow, untouched.
 */

export const attackRollEvent = defineEvent<AttackRollPayload<CpredAttackRequest>, AttackRollResult>(
  {
    name: 'attack:roll',
    handler: async ({ deps, socket, user, payload }) =>
      performAttackRoll(deps, { campaignId: requireCampaignId(socket.data), user, payload }),
  },
);

/**
 * One attack, from the intention to the card on chat.
 *
 * Split out of the handler in stage 20b for the same reason `performCharacterRoll`
 * was split out in 20a: a bot taking its turn has no socket, and „the bot shoots
 * through exactly the code a player shoots through" is only true while there is
 * one copy of it. Everything the handler used to read off the socket is a
 * parameter now — and nothing else changed.
 */
export async function performAttackRoll(
  deps: RealtimeDeps,
  options: {
    campaignId: string;
    /** Whose permissions apply; a bot borrows the GM account (stage 11). */
    user: SessionUser;
    payload: AttackRollPayload<CpredAttackRequest> | undefined;
    /**
     * A defence system fired from a control node. The token shoots, the hand
     * named here rolls, and the Net Action that bought the shot has already
     * been billed — so the figure's own turn budget is left alone.
     *
     * Stage 26d puts a netrunner's whole sheet here; stage 26e puts a Demon's
     * „Wartość bojowa", which is one number standing for Stat and Skill at once.
     */
    device?: { operator?: CpredCharacterData; combatValue?: number };
    /**
     * Obrażenia trafienia rzuca serwer, gdy tylko obrońca odpowie (etap 83d:
     * Kły psa w trybie „Samodzielnie”). Nigdy z drutu.
     */
    autoDamage?: boolean;
  },
): Promise<AttackRollResult> {
  if (!deps.presentation)
    return withPresentation(deps, (scoped) => performAttackRoll(scoped, options));
  {
    const { campaignId, user, device } = options;
    {
      const registry = deps.ctx.cpred;
      // Stage 16b: an attack no longer has to come from a sheet. Naming no
      // character means „the token itself is the fighter", and the profile on it
      // supplies the numbers a sheet would have.
      const statist =
        typeof options.payload?.characterId !== 'string' ||
        options.payload.characterId.length === 0;
      // Etap 70b: figura urządzenia przejęta w Sieci strzela tą samą drogą co
      // każda inna — z mapy, celownikiem i kubkiem. Uprawnieniem jest węzeł
      // (`operatorOf`), ręką Wartość bojowa urządzenia, a ceną Akcja Sieciowa
      // netrunnera zamiast Akcji figury. Lufy i Szczęścia netrunner nie wybiera.
      const operated =
        statist && !device
          ? await operatedShotFor(deps, campaignId, user, options.payload?.attackerTokenId)
          : null;
      const payload =
        operated && options.payload
          ? {
              ...options.payload,
              request: {
                ...(options.payload.request ?? ({} as CpredAttackRequest)),
                weaponRowId: operated.weaponRowId,
                luckSpent: 0,
              },
            }
          : options.payload;
      const hands = device ?? operated?.hands;
      const character = statist
        ? null
        : await requireRollableCharacter(deps, campaignId, user, payload?.characterId);

      // Stage 16c: the thing being shot at is a token **or** a cover; stage 16d
      // adds a third — a patch of ground. All three arms end in the same planner
      // call, and only where the name, the distance and the defence come from
      // differs. A point has no scene of its own, so the attacker's supplies it.
      const pointAim = payload?.targetPoint !== undefined;
      const coverTarget =
        !pointAim && payload?.targetCoverId !== undefined
          ? await requireCampaignCover(deps, campaignId, payload.targetCoverId)
          : null;
      // Etap 65d1: auto na scenie pościgu (albo szyba jego burty) — czwarty cel.
      const vehicleTarget =
        !pointAim && !coverTarget && payload?.targetVehicleId !== undefined
          ? await requireTargetVehicle(
              deps,
              campaignId,
              user,
              payload.targetVehicleId,
              payload.targetWindow,
            )
          : null;
      const tokenTarget =
        pointAim || coverTarget || vehicleTarget
          ? null
          : await requireCampaignToken(deps.ctx.prisma, campaignId, payload?.targetTokenId);
      const target = tokenTarget?.token ?? null;
      // Skrzynia nie jest celem (46b): nie ma PW, pancerza ani uniku. Ta sama
      // odpowiedź dla MG i gracza — to pytanie o rodzaj figury, nie o widok.
      if (target && (await isContainerToken(deps.ctx.prisma, target))) {
        throw new RealtimeError('NOT_A_TARGET');
      }
      const scene = coverTarget
        ? coverTarget.scene
        : vehicleTarget
          ? vehicleTarget.placed.scene
          : tokenTarget
            ? tokenTarget.scene
            : await requireAttackerScene(deps, campaignId, character, payload?.attackerTokenId);

      // A hidden token must not even be targetable by a player: a rejected
      // attack would tell them exactly where it stands. Unrevealed fog conceals
      // a token just as completely (stage 17), so it gets the same answer —
      // unless the player controls the token, in which case they can see it.
      if (target && user.role !== ROLE_GM) {
        if (tokenHiddenFrom(target, user.id)) throw new RealtimeError('TOKEN_NOT_FOUND');
        const visible = await fetchSceneTokensFor(deps.ctx.prisma, deps.ctx.cpred, scene, user);
        if (!visible.some((row) => row.id === target.id)) {
          throw new RealtimeError('TOKEN_NOT_FOUND');
        }
      }

      // Etap 82: starcie „Przed walką” czeka na MG — gracz nie strzela, dopóki
      // MG nie rozpocznie walki albo jej nie odwoła (ruch stoi od etapu 56).
      if (!device) await refuseActBeforeSightedFight(deps, scene.id, user);

      const attacker = character
        ? await resolveAttackerToken(
            deps,
            campaignId,
            character,
            scene.id,
            payload?.attackerTokenId,
          )
        : await resolveStatistToken(
            deps,
            campaignId,
            user,
            scene.id,
            payload?.attackerTokenId,
            hands !== undefined,
          );
      if (target && attacker.id === target.id) throw new RealtimeError('BAD_REQUEST');
      // Własnego auta się nie ostrzeliwuje — strzał z fotela idzie na zewnątrz.
      if (vehicleTarget && attacker.sceneVehicleId === vehicleTarget.placed.id) {
        throw new RealtimeError('OWN_VEHICLE');
      }

      // Broń pokładowa (65d2): wiersz z ulepszenia auta, z którego strzela kierowca.
      const mounted = character
        ? await mountedShotFor(deps, campaignId, attacker, payload?.request?.weaponRowId)
        : null;
      const source = character
        ? await buildCharacterSource(
            deps,
            campaignId,
            registry,
            character,
            attacker,
            payload?.request,
            mounted,
          )
        : await buildFigureSource(deps, campaignId, registry, attacker, payload?.request, hands);
      const data = source.data;

      const sceneView = toSceneView(scene);
      const origin = tokenCentre(toTokenView(attacker, true), sceneView);
      // Where this attack is pointed. A token is aimed at its middle, a cover at
      // its nearest edge (16c), and a patch of ground at the middle of its square
      // — the point the client clicked, snapped by the server and never trusted.
      const aimPoint = target
        ? tokenCentre(toTokenView(target, true), sceneView)
        : coverTarget
          ? coverAimPoint(origin, coverTarget)
          : vehicleTarget
            ? vehicleAimPoint(vehicleTarget.placed, origin)
            : requireScenePoint(payload?.targetPoint, scene);
      const metres = target
        ? metresForRules(
            metresBetweenTokens(toTokenView(attacker, true), toTokenView(target, true), sceneView),
          )
        : coverTarget
          ? metresForRules(distanceToCover(origin, coverTarget) * metresPerPixel(sceneView))
          : metresForRules(metresBetween(origin, aimPoint, sceneView));
      if (mounted) {
        await requireMountedShotAllowed(deps, mounted, payload?.request?.mode, aimPoint);
      }

      const weapon = await resolveWeaponRow(
        deps,
        campaignId,
        data,
        payload?.request?.weaponRowId,
        payload?.request?.attachmentId,
      );
      // Being in a Hold is −2 to everything and takes two-handed weapons away
      // (stage 14d). Read from the tracker, never from the request.
      const attackerGrapple = await grappleStateForToken(deps.ctx.prisma, scene.id, attacker.id);
      // What stands between the two of them (stage 16b). Measured here, never
      // sent: the walls do not leave the server, so the client's preview cannot
      // know and deliberately does not guess.
      const fire: FireContext = { loaded: null };
      const explosive = weapon.resolved?.explosive === true;
      const lineOfFire = await lineOfFireTo(deps, scene, origin, aimPoint, fire);
      // Cover, on the other hand, *is* client-visible, so the same obstacle is
      // reported by name — and answered with a choice rather than an error.
      //
      // A wall outranks it: with both a wall and a car in the way, offering
      // „ostrzelaj samochód" would send somebody through a whole exchange to
      // arrive at „cel za przeszkodą" anyway. So the cover is only looked for
      // once the geometry has already said the shot could get there.
      //
      // Nothing blocks a grenade on the way out (stage 16d): it is lobbed over
      // the bonnet, and the car has its say where the charge goes off instead.
      const blocking =
        lineOfFire === false || explosive
          ? null
          : await blockingCoverFor(deps, scene, origin, aimPoint, fire, coverTarget?.id ?? null);
      // A cover the GM hid (21.10.2026) is found the hard way: the first player
      // shot it stops shows it to the table, since the card below names it
      // and offers it as a target anyway.
      if (blocking?.hidden && user.role !== ROLE_GM) {
        await deps.ctx.prisma.cover.update({ where: { id: blocking.id }, data: { hidden: false } });
        await emitCovers(deps, campaignId, scene);
      }
      if (blocking && payload?.request?.ignoreCover !== true) {
        return {
          blocked: {
            kind: 'cover',
            coverId: blocking.id,
            name: blocking.name,
            hpCurrent: blocking.hpCurrent,
            hpMax: blocking.hpMax,
          },
        };
      }

      // „Dopóki zasłaniasz się Ludzką tarczą, uznaje się, że jesteś za osłoną"
      // (s. 181). Since stage 16c that sentence has teeth: the shot is stopped by
      // the person in the way, and the card offers them as the target — their
      // body points are the cover's, because they *are* the cover.
      if (target && payload?.request?.ignoreCover !== true) {
        const shield = await humanShieldOf(deps, scene.id, target.id, {
          melee: weapon.resolved?.melee ?? false,
          // „nie można nimi zasłaniać się … przed atakami dystansowymi
          // wycelowanymi w twoją **głowę**" (s. 181) — a shot aimed at the leg
          // or at a held gun goes into the shield like any other.
          aimedAtHead: payload?.request?.aimedAt === 'head',
        });
        if (shield) {
          return { blocked: { kind: 'shield', tokenId: shield.tokenId, name: shield.name } };
        }
      }
      // Szyba kuloodporna burty zwróconej do strzelca (65d1) — osłona pasażera,
      // dopóki ma PW. Granat leci nad nią jak nad osłoną (16d).
      if (target && !explosive && payload?.request?.ignoreCover !== true) {
        const pane = await windowBlockFor(deps.ctx.prisma, target, attacker, origin);
        if (pane) return { blocked: pane };
      }

      // A fence stops an arm and not a round (stage 42a), so a swing asks its own
      // question of whatever stops a body. Asked of every melee weapon; the
      // planner ignores the answer for one that is being thrown.
      const reachBlocked =
        weapon.resolved?.melee === true &&
        (await isBodyBlocked(deps.ctx.prisma, scene.id, origin, aimPoint));
      // What the mesh takes off the round (stage 42b), on the very line the round
      // flies — to the middle of a figure, to the near edge of a car. Measured for
      // every shot with a target and left unread by the planner wherever it means
      // nothing: a swing, a blast, a cone, suppressive fire.
      const walls = fire.loaded?.walls ?? [];
      const barrierSp =
        (target || coverTarget || vehicleTarget) && walls.length > 0
          ? barrierArmorAlong(walls, origin, aimPoint)
          : 0;

      const planned = planCpredAttack(
        data,
        registry,
        payload?.request ?? ({} as CpredAttackRequest),
        // The row, its catalogue entry and the round in the magazine — the three
        // things that decide what leaves the barrel (stage 16g) — plus which rows
        // are grenades, which stand outside the one-weapon limit (29.10.2026).
        { ...weapon, outsideHands: await outsideHandsOf(deps, campaignId, data) },
        target
          ? {
              name: tokenTableName(target, target.name),
              tokenId: target.id,
              metres,
              reachMetres: metresForRules(
                reachMetresBetweenTokens(
                  toTokenView(attacker, true),
                  toTokenView(target, true),
                  sceneView,
                ),
              ),
              ...(weapon.resolved?.melee
                ? { evasionDv: await targetEvasionDv(deps, registry, target) }
                : {}),
            }
          : coverTarget
            ? { name: coverTarget.name, coverId: coverTarget.id, metres, cover: true }
            : vehicleTarget
              ? vehicleAttackTarget(
                  vehicleTarget.placed,
                  vehicleTarget.window,
                  metres,
                  vehicleTarget.moving,
                )
              : { name: POINT_TARGET_NAME, metres, point: true },
        {
          modifiers: [
            ...sheetSituationModifiers({
              grappled: attackerGrapple.grappled,
              injuries: data.criticalInjuries,
            }),
            // „−2 do wszystkich Akcji wymierzonych w tego przeciwnika" (s. 194,
            // stage 23c). Charged here rather than inside `sheetSituationModifiers`
            // because it is the only modifier in this project that depends on
            // *who* is being shot at — a shooter who backed down from this one
            // is steady as a rock aiming at anybody else.
            ...facedownPenaltyRows(attacker, target?.id),
            ...cpredBarrierModifiers(
              target ? barrierConcealPenaltyAlong(walls, origin, aimPoint) : 0,
            ),
            // Standing in smoke is −4 to everything the shooter does (s. 347,
            // stage 16h) — a named row in the breakdown like every other
            // situational modifier, never a silent correction of the total.
            // Etap 79h1 (G12, zasada domowa): Filtry nosowe i Niezależny zapas
            // powietrza — dym nie daje kary temu, kto nim nie oddycha.
            ...(cpredSmokeIgnoredBy(data)
              ? []
              : cpredSmokeModifiers(await smokeModifiersAt(deps, scene, origin))),
            // Cel w ciemności −4, w półmroku −1 (s. 130, 29.11.2026) — światło
            // w punkcie, w który idzie atak; noktowizor zeruje oba w planerze.
            ...cpredDarknessModifiers(await lightLevelForRules(deps.ctx.prisma, scene, aimPoint)),
          ],
          ...(attackerGrapple.grappled ? { grappled: true } : {}),
          // Kierowca jadącego auta płaci karę za strzał i rzut (zasada domowa
          // 21.11.2026); broń pokładowa siedzi na aucie, więc jej nie płaci.
          ...(!mounted &&
          (await drivesMovingByHand(
            deps.ctx.prisma,
            attacker,
            cpredWorkingCyberware(data).map((piece) => piece.name),
          ))
            ? { drivingMoving: true }
            : {}),
          // NPC i urządzenie na ciemnej scenie patrzą optyką same (etap 86).
          sight: attackerSightUser(scene, attacker, character),
          lineOfFire,
          ...(reachBlocked ? { reachBlocked: true } : {}),
          ...(barrierSp > 0 ? { barrierSp } : {}),
          // „PT określasz, używając wiersza Granatnika w tabeli PT zasięgów"
          // (s. 177) — the line lives in the catalogue, so the planner is handed
          // it rather than allowed to go looking.
          ...(payload?.request?.thrown === true
            ? { throwProfile: await throwProfileOf(deps, campaignId) }
            : {}),
        },
      );
      if (!planned.ok) throw new RealtimeError(planned.error);
      const { plan } = planned;
      const meta = plan.attack;
      // Etap 46c: granat ręczny bez magazynka bierze sztukę z zapasu. Odmowa
      // `NO_AMMO` stoi przed budżetem tury, jak pusty magazynek w planerze.
      const thrownGear =
        !meta.attachmentId && cpredThrowsFromStock(weapon.row, weapon.resolved)
          ? await planThrowFromStock(deps, campaignId, source.stored, weapon.row, weapon.resolved)
          : null;

      // The turn budget is charged *before* anything is spent for real: an attack
      // that has no Action left must not eat ammunition or Luck on its way to the
      // refusal. „Liczba Ataków" decides whether this one fits (stage 14b).
      //
      // A turret fired from a control node is the one exception (stage 26d): the
      // Net Action that bought the shot has already been charged to the
      // netrunner, and the turret is a device, not a combatant with a Turn of
      // its own. Billing it twice would make one Action cost two.
      //
      // Figura przejęta (70b) płaci tutaj — po wszystkich odmowach i po pytaniu
      // o osłonę, jak strzelec przy mapie — ale Akcją Sieciową netrunnera.
      if (operated) {
        await operated.bill();
      } else if (!device) {
        await requireTurnSpend(
          deps,
          campaignId,
          scene,
          attacker.id,
          {
            kind: 'attack',
            weaponRowId: meta.weaponRowId,
            weaponName: meta.weaponName,
            rof: weapon.resolved?.rof ?? 1,
            ...(meta.aimed ? { aimed: true } : {}),
          },
          user,
          CPRED_ACTION_ATTACK,
          // The roll card that follows says „Zgrzyt → Kurier" already; a second
          // line reading „Vex — Atak" underneath it is noise.
          { silent: true },
        );
      }

      await spendAttackCosts(deps, campaignId, source, meta, plan.luckSpent, thrownGear);
      // Magazynek broni pokładowej mieszka w aucie (65d2), nie na karcie kierowcy.
      if (mounted && meta.ammoCost > 0) {
        await saveMountedAmmo(deps, campaignId, mounted, meta.ammoAfter);
      }

      const gesture: RollGesture | undefined = sanitizeGesture(payload?.gesture);
      const result: RollResult = rollFormula(plan.formula, createMixedRng(gesture?.entropy), {
        checkRule: true,
        // „Za 4 punkty ignorujesz Krytyczne porażki … wyrzucone w Testach ataku"
        // (Wyjście z opresji, s. 146). Decided before the die falls, which is why
        // it is the one Combat Awareness ability that rides the plan rather than
        // being applied to the result.
        ...(meta.ignoresFumble ? { ignoreFumble: true } : {}),
      });
      result.title = plan.title;
      result.actor = sourceName(source);
      result.breakdown = plan.breakdown;
      if (gesture && gesture.strength > 0) result.tossStrength = gesture.strength;
      if (gesture?.toss) result.toss = gesture.toss;

      // Karty skutków amunicji z Testem czekają na kartę ataku (03.11). Gdyby
      // ta nie powstała, idą bez niej — PW i stany już zeszły, a „Cofnij”
      // mieszka na karcie skutku.
      const ammoCards: AmmoFailureCard[] = [];
      let ammoPosted = false;
      try {
        result.attack = await buildAttackMeta(
          deps,
          campaignId,
          registry,
          result,
          meta,
          scene,
          attacker,
          fire,
          target,
          ammoCards,
          // An explosion is judged where it went off, so the blast needs the aim
          // point and the stat that threw — the one the scatter is measured
          // against when the throw misses. A spread of shot is judged from the
          // muzzle instead, and the target only sets the direction (stage 16g).
          meta.blastSideM !== undefined
            ? {
                kind: 'blast' as const,
                aim: aimPoint,
                sideM: meta.blastSideM,
                stat: cpredEffectiveStats(data)[meta.statId],
                statLabel: CPRED_STAT_LABELS[meta.statId].abbr,
              }
            : meta.coneRangeM !== undefined
              ? {
                  kind: 'cone' as const,
                  origin,
                  towards: aimPoint,
                  rangeM: meta.coneRangeM,
                }
              : undefined,
        );
        // Netrunner na spuście wieżyczki rzuca też jej obrażenia (#38): karta
        // pamięta, czyje to było ramię, bo żeton wieżyczki nie ma właściciela.
        if (device?.operator || operated) {
          result.attack.system = { ...result.attack.system, operatorUserId: user.id };
        }
        // Whoever fired past a cover said so out loud (stage 16c): the card carries
        // the decision, because „he leaned out" is a ruling the table made and the
        // log is where rulings live.
        if (payload?.request?.ignoreCover === true) {
          result.attack.detail = `${result.attack.detail} · strzał mimo osłony`;
        }
        // „Broń niskiej jakości zaczyna źle działać zawsze, gdy dojdzie do
        // Krytycznej Porażki" (s. 244). After the card is built and before it is
        // stored, so the line the table reads and the flag on the sheet come from
        // the same die.
        if (await jamPoorWeapon(deps, campaignId, source, meta, weapon.resolved, result)) {
          result.attack.detail = `${result.attack.detail} · ${CPRED_JAM_DETAIL}`;
        }
        // Atak ze skradania (etap 61, decyzja MG 6 — zasada domowa): w trybie
        // nikt atakującego nie zauważył, więc cel nie dostaje Uniku. Wybuch
        // zostaje przy swoich odskokach — liczy się jeden cel, w który mierzono.
        const sneakAttack = attackFromSneak(attacker);
        if (sneakAttack && target && !result.attack.area) {
          result.attack.noEvade = true;
          result.attack.detail = `${result.attack.detail} · atak z ukrycia — bez Uniku`;
        }
        const evasionPending = await evasionPendingOf(
          deps,
          campaignId,
          registry,
          result.attack,
          result.attack.system as unknown as CpredAttackMeta,
        );
        if (evasionPending.length > 0) result.attack.evasionPending = evasionPending;
        const autoEvasions = await markAutoEvasions(deps, campaignId, result.attack);
        if (options.autoDamage) result.attack.autoDamage = true;

        const stored = await deps.ctx.prisma.chatMessage.create({
          data: {
            campaignId,
            authorId: user.id,
            kind: 'roll',
            text: plan.title,
            payload: JSON.stringify(result),
            figure: await chatFigure(deps, { tokenId: attacker.id }),
          },
          include: INCLUDE_CHAT_NAMES,
        });
        const view: ChatMessageView = toChatMessageView(stored);
        await deliverRollMessage(deps, campaignId, user.id, view);
        // Skutki gazu, łzawiącego, EMP — po karcie ataku i z jej id (03.11).
        ammoPosted = true;
        await postAmmoFailureCards(deps, campaignId, user.id, ammoCards, view.id);
        // The shooter turns to look at what they shot at (stage 27j). After the
        // card, for the same reason the bang is after it: an attack that never
        // happened must not leave the figure staring down a corridor it never
        // fired into.
        await turnTokenToward(deps, campaignId, scene, attacker, aimPoint);
        // Lufa grzeje (etap 75c): strzelec świeci w termowizji do końca
        // następnej rundy. Po karcie, z tego samego powodu co obrót.
        if (cpredShotHeatsShooter(weapon.secondary ?? weapon.resolved)) {
          await heatAfterShot(deps, campaignId, scene, attacker);
        }
        // The map hears about it *after* the card has been sent, and holds the
        // bang until that card is revealed (stage 27i): the dice are still
        // rolling on everybody's screen, and a shot that landed before them
        // would tell the table the verdict early. Emitting second also means
        // every client already has the message the batch is waiting for.
        await emitMapFx(
          deps,
          campaignId,
          scene,
          attackMapFx(meta, result.attack, weapon.resolved, origin, aimPoint),
          view.id,
        );
        // Huk słyszą psy „Samodzielnie” w pobliżu (etap 88a): palna albo wybuch.
        if (cpredShotHeatsShooter(weapon.secondary ?? weapon.resolved) || result.attack.area) {
          await animalHearsNoise(deps, campaignId, scene, {
            attacker,
            origin,
            aim: aimPoint,
            blast: result.attack.area !== undefined,
            targetTokenIds: [
              ...(target ? [target.id] : []),
              ...(result.attack.area?.targets ?? []).flatMap((row) =>
                row.tokenId ? [row.tokenId] : [],
              ),
            ],
          });
        }
        // Pies prowadzony ręką warczy przy ugryzieniu sam (13.12); ten, który
        // gra turę modelem, odezwał się już przed ruchem.
        if (character && !options.autoDamage) {
          await animalFightVoice(deps, attacker, character, 'bite');
        }
        // Atak zdradza skradającego się (decyzja MG 5) — po karcie, jak huk.
        if (sneakAttack) await endSneak(deps, campaignId, scene, attacker, 'attack');
        // Auto, które „Jechało spokojnie”, po ataku ucieka (MG 21.11).
        if (scene.kind === 'chase') {
          await alertCruisingVehicles(deps, campaignId, scene.id, {
            vehicleIds: vehicleTarget ? [vehicleTarget.placed.id] : [],
            tokenIds: [
              ...(target ? [target.id] : []),
              ...(result.attack.area?.targets ?? []).flatMap((row) =>
                row.tokenId ? [row.tokenId] : [],
              ),
            ],
            attackerVehicleId: attacker.sceneVehicleId,
          });
        }
        // Unik obrońcy po huku — kości lecą, gdy kości ataku już leżą (etap 63b).
        await runAutoEvasions(deps, campaignId, view.id, autoEvasions);
        await settleAutoDamage(deps, campaignId, view.id);
        // Atak poza walką zakłada starcie (etap 82) — Test Przeżywalności
        // przychodzi w Turze, a bez starcia Tur nie ma.
        await bringAttackIntoFight(deps, {
          campaignId,
          scene,
          attackerTokenId: device || operated ? null : attacker.id,
          targetTokenIds: [
            ...(target ? [target.id] : []),
            ...(result.attack.area?.targets ?? []).flatMap((row) =>
              row.tokenId ? [row.tokenId] : [],
            ),
          ],
        });
        return { messageId: view.id };
      } catch (error) {
        if (!ammoPosted) await postAmmoFailureCards(deps, campaignId, user.id, ammoCards);
        throw error;
      }
    }
  }
}
