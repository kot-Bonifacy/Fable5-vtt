import type {
  AttackRollPayload,
  AttackRollResult,
  CpredAttackMeta,
  CpredAttackRequest,
  RollAttackMeta,
  RollResult,
} from '@vtt/shared';
import { rollFormula } from '@vtt/shared';
import { postAmmoFailureCards, type AmmoFailureCard } from './ammo-effects.js';
import { showAttack } from './attacks/aftermath.js';
import { CPRED_JAM_DETAIL, jamPoorWeapon, payForShot } from './attacks/costs.js';
import { evasionPendingOf, markAutoEvasions } from './attacks/evasion.js';
import { obstacleOf } from './attacks/line-of-fire.js';
import { planShot, type PlannedShot } from './attacks/plan.js';
import { resolveShooter, sourceName } from './attacks/shooter.js';
import { aimShot, askOf, type AttackOptions, type Shot } from './attacks/shot.js';
import { resolveTarget } from './attacks/target.js';
import { judgeAttack } from './attacks/verdict.js';
import { chatFigure } from './chat-figure.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { requireCampaignId } from './combat-rows.js';
import { createMixedRng } from './dice-rng.js';
import { refuseActBeforeSightedFight } from './foe-sighting.js';
import { sanitizeGesture } from './gesture.js';
import { withPresentation } from './presentation.js';
import { defineEvent, type RealtimeDeps } from './registry.js';
import { attackFromSneak } from './sneak.js';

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
 *
 * Od etapu 92j ten plik trzyma samą kolejność kroków, a każdy krok stoi
 * w `attacks/`: `shot` (prośba i pomiar), `target`, `shooter`, `line-of-fire`,
 * `plan`, `costs`, `verdict`, `aftermath`. Nowa reguła ataku idzie do pliku
 * swojego kroku. Odpowiedź obrońcy to `attacks/evasion.ts`, broń — `weapons/`.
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
 * one copy of it.
 *
 * Kolejność kroków jest kolejnością odmów: co odmówi wcześniej, niczego nie
 * zdążyło zużyć.
 */
export async function performAttackRoll(
  deps: RealtimeDeps,
  options: AttackOptions,
): Promise<AttackRollResult> {
  if (!deps.presentation) {
    return withPresentation(deps, (scoped) => performAttackRoll(scoped, options));
  }
  const ask = await askOf(deps, options);
  const target = await resolveTarget(ask);
  // Etap 82: starcie „Przed walką” czeka na MG — gracz nie strzela, dopóki
  // MG nie rozpocznie walki albo jej nie odwoła (ruch stoi od etapu 56).
  if (!ask.device) await refuseActBeforeSightedFight(deps, target.scene.id, ask.user);
  const shooter = await resolveShooter(ask, target);
  const shot = await aimShot(ask, target, shooter);
  const blocked = await obstacleOf(shot);
  if (blocked) return { blocked };
  const plan = await planShot(shot);
  await payForShot(shot, plan);
  return postAttack(shot, plan, rollShot(shot, plan), options.autoDamage === true);
}

function rollShot(shot: Shot, plan: PlannedShot): RollResult {
  const gesture = sanitizeGesture(shot.ask.payload?.gesture);
  const result: RollResult = rollFormula(plan.formula, createMixedRng(gesture?.entropy), {
    checkRule: true,
    // „Za 4 punkty ignorujesz Krytyczne porażki … wyrzucone w Testach ataku"
    // (Wyjście z opresji, s. 146). Decided before the die falls, which is why
    // it is the one Combat Awareness ability that rides the plan rather than
    // being applied to the result.
    ...(plan.attack.ignoresFumble ? { ignoreFumble: true } : {}),
  });
  result.title = plan.title;
  result.actor = sourceName(shot.source);
  result.breakdown = plan.breakdown;
  if (gesture && gesture.strength > 0) result.tossStrength = gesture.strength;
  if (gesture?.toss) result.toss = gesture.toss;
  return result;
}

/**
 * Karta ataku i wszystko, co przychodzi po niej.
 *
 * Karty skutków amunicji z Testem czekają na kartę ataku (03.11). Gdyby ta nie
 * powstała, idą bez niej — PW i stany już zeszły, a „Cofnij” mieszka na karcie
 * skutku.
 */
async function postAttack(
  shot: Shot,
  plan: PlannedShot,
  result: RollResult,
  autoDamage: boolean,
): Promise<AttackRollResult> {
  const { deps, campaignId, user } = shot.ask;
  const ammoCards: AmmoFailureCard[] = [];
  let ammoPosted = false;
  try {
    const attack = await attackCard(shot, plan.attack, result, ammoCards);
    result.attack = attack;
    const autoEvasions = await callDefenders(shot, attack);
    if (autoDamage) attack.autoDamage = true;

    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId: user.id,
        kind: 'roll',
        text: plan.title,
        payload: JSON.stringify(result),
        figure: await chatFigure(deps, { tokenId: shot.attacker.id }),
      },
      include: INCLUDE_CHAT_NAMES,
    });
    const view = toChatMessageView(stored);
    await deliverRollMessage(deps, campaignId, user.id, view);
    // Skutki gazu, łzawiącego, EMP — po karcie ataku i z jej id (03.11).
    ammoPosted = true;
    await postAmmoFailureCards(deps, campaignId, user.id, ammoCards, view.id);
    await showAttack(shot, plan.attack, attack, view.id, { autoDamage, autoEvasions });
    return { messageId: view.id };
  } catch (error) {
    if (!ammoPosted) await postAmmoFailureCards(deps, campaignId, user.id, ammoCards);
    throw error;
  }
}

/** Werdykt z dopiskami, których planer nie zna: mimo osłony, zacięcie, z ukrycia. */
async function attackCard(
  shot: Shot,
  meta: CpredAttackMeta,
  result: RollResult,
  ammoCards: AmmoFailureCard[],
): Promise<RollAttackMeta> {
  const { ask } = shot;
  const attack = await judgeAttack(shot, meta, result, ammoCards);
  const note = (text: string): void => {
    attack.detail = `${attack.detail} · ${text}`;
  };
  // Netrunner na spuście wieżyczki rzuca też jej obrażenia (#38): karta
  // pamięta, czyje to było ramię, bo żeton wieżyczki nie ma właściciela.
  if (ask.device?.operator || ask.operated) {
    attack.system = { ...attack.system, operatorUserId: ask.user.id };
  }
  // Whoever fired past a cover said so out loud (stage 16c): the card carries
  // the decision, because „he leaned out" is a ruling the table made and the
  // log is where rulings live.
  if (ask.request.ignoreCover === true) note('strzał mimo osłony');
  // „Broń niskiej jakości zaczyna źle działać zawsze, gdy dojdzie do
  // Krytycznej Porażki" (s. 244). Before the card is stored, so the line the
  // table reads and the flag on the sheet come from the same die.
  if (await jamPoorWeapon(shot, meta, result)) note(CPRED_JAM_DETAIL);
  // Atak ze skradania (etap 61, decyzja MG 6 — zasada domowa): w trybie
  // nikt atakującego nie zauważył, więc cel nie dostaje Uniku. Wybuch
  // zostaje przy swoich odskokach — liczy się jeden cel, w który mierzono.
  if (attackFromSneak(shot.attacker) && shot.target.kind === 'token' && !attack.area) {
    attack.noEvade = true;
    note('atak z ukrycia — bez Uniku');
  }
  return attack;
}

/** Na czyj Unik czekają obrażenia i komu rzuci go serwer (etap 63b). */
async function callDefenders(
  shot: Shot,
  attack: RollAttackMeta,
): ReturnType<typeof markAutoEvasions> {
  const { deps, campaignId } = shot.ask;
  const meta = attack.system as unknown as CpredAttackMeta;
  const pending = await evasionPendingOf(deps, campaignId, attack, meta);
  if (pending.length > 0) attack.evasionPending = pending;
  return markAutoEvasions(deps, campaignId, attack);
}
