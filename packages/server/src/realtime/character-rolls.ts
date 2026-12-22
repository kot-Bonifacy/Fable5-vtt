import type {
  CharacterRollPayload,
  CpredRollKind,
  CpredRollRequest,
  DiceRng,
  RollClockProposal,
  RollGesture,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import { isCpredWorkRollKind, planCpredRoll, rollFormula } from '@vtt/shared';
import { chatFigure } from './chat-figure.js';
import { withPresentation } from './presentation.js';
import { createMixedRng } from './dice-rng.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { passForfeitedTurnOf } from './combat-actions.js';
import {
  INCLUDE_CHAT_NAMES,
  deliverChatMessageTo,
  deliverRollMessage,
  toChatMessageView,
} from './chat-io.js';
import { sanitizeGesture } from './gesture.js';
import { requireWorkStart, resolveWorkRequest, settleWork } from './repair-work.js';
import {
  answerCall,
  judgeCalledRoll,
  payloadFromCall,
  requireGmFramedCheck,
  settleCalledRoll,
  startCalledRoll,
  type CalledRoll,
} from './rolls/called.js';
import { damageRoll, onePerAttack, sheetForDamage } from './rolls/damage.js';
import { deathSaveRoll } from './rolls/death-save.js';
import { fieldRepairRoll } from './rolls/field-repair.js';
import { rollingCharacter, type ActiveRoll, type RollKind } from './rolls/kind.js';
import { charismaRoll, reliabilityRoll, rumourRoll } from './rolls/role-tests.js';
import {
  resolveRollSource,
  rollSourceName,
  sourceFigure,
  spendCharacterLuck,
} from './rolls/roller.js';
import { situationForCharacter, situationForStatist } from './rolls/situation.js';
import { stabilizeRoll } from './rolls/stabilize.js';
import { treatInjuryRoll } from './rolls/treat-injury.js';

/**
 * Sheet-driven checks (stage 08). The client only sends an intention — which
 * skill/stat, the situational modifier, how much Luck to spend and whether
 * the result is public. The server re-derives every modifier from the stored
 * sheet (including the automatic wound penalty), spends the Luck, rolls with
 * its own RNG and delivers the result like any other roll:
 * public → campaign broadcast with a seq, GM → targeted to the author and GMs.
 */

export const characterRollEvent = defineEvent<
  CharacterRollPayload<CpredRollRequest>,
  { messageId: number }
>({
  name: 'character:roll',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const rolled = await performCharacterRoll(deps, {
      campaignId: campaign.id,
      user,
      sceneId: socket.data.viewedSceneId ?? null,
      payload,
    });
    // Dead or still Unconscious after the save, the turn has nothing left to play.
    if (payload?.request?.kind === 'deathSave' && payload.characterId) {
      await passForfeitedTurnOf(deps, campaign.id, payload.characterId, user);
    }
    return rolled;
  },
});

export interface CharacterRollOptions {
  campaignId: string;
  /** Whose permissions apply — the bot borrows the GM account (stage 11). */
  user: SessionUser;
  /** Scene the roll is made on; decides Holds and situational modifiers. */
  sceneId: string | null;
  payload: CharacterRollPayload<CpredRollRequest> | undefined;
  /**
   * Propozycja przesunięcia zegara na karcie zamiast tej z rzutu (etap 66h2):
   * `null` ją zdejmuje. Wizyta w klinice to „najwyżej 4 godziny” razem
   * (s. 225), a nie cztery godziny za każdą Ranę.
   */
  clock?: RollClockProposal | null;
}

/**
 * The body of `character:roll`, split out of the handler so it can be called
 * without a socket (stage 20a: a bot rolling for its own sheet).
 *
 * Splitting it is the whole point of „bot jest graczem": there is exactly one
 * place where a Check is planned, Luck is spent, the dice fall and the card is
 * delivered — a second, bot-shaped copy of it would drift from this one within
 * two stages.
 */
export async function performCharacterRoll(
  deps: RealtimeDeps,
  options: CharacterRollOptions,
): Promise<{ messageId: number }> {
  if (!deps.presentation) {
    return withPresentation(deps, (scoped) => performCharacterRoll(scoped, options));
  }
  return onePerAttack(options.payload?.request, () => performScopedRoll(deps, options));
}

/** Praca Technika (etap 71c2, 71d2): nie w walce, surowce w portfelu przed kośćmi. */
const workRoll: RollKind = {
  resolve: ({ deps, campaignId, user, request }) =>
    resolveWorkRequest(deps, campaignId, user, request),
  start: (roll) =>
    requireWorkStart(roll.deps, roll.campaignId, roll.user, roll.plan, rollingCharacter(roll)),
  settle: (roll, result) =>
    settleWork(roll.deps, roll.campaignId, roll.user, roll.plan, result, rollingCharacter(roll)),
};

/**
 * Czym różni się ten rodzaj rzutu. `switch`, a nie tabela przy wczytaniu: pliki
 * `rolls/` siedzą z tym w jednym cyklu importów, więc stałej z nich nie wolno
 * czytać, zanim serwer wstanie.
 */
function rollKindOf(kind: CpredRollKind): RollKind {
  switch (kind) {
    case 'damage':
      return damageRoll;
    case 'deathSave':
      return deathSaveRoll;
    case 'stabilize':
      return stabilizeRoll;
    case 'treatInjury':
      return treatInjuryRoll;
    case 'fieldRepair':
      return fieldRepairRoll;
    case 'charisma':
      return charismaRoll;
    case 'reliability':
      return reliabilityRoll;
    case 'rumour':
      return rumourRoll;
    default:
      // Test Umiejętności i Cechy nie dokłada do ramy nic.
      return isCpredWorkRollKind(kind) ? workRoll : {};
  }
}

/**
 * Pola prośby, które wypełnia wyłącznie serwer: z sieci przychodziłaby stąd
 * seria ×4, której nie było, albo PT podany przez rzucającego.
 */
const SERVER_FILLED = [
  'damageNotation',
  'damageMultiplier',
  'targetTokenId',
  'targetCoverId',
  'targetVehicleId',
  'targetWindow',
  'areaTargets',
  'ammo',
  'ignoresArmor',
  'stabilizeDv',
  'stabilizeTargetName',
  'treatDv',
  'treatPermanent',
  'treatInjuryName',
  'treatTargetName',
  'fieldRepairDv',
  'work',
] as const satisfies readonly (keyof CpredRollRequest)[];

/** Prośba klienta bez pól serwera, uzupełniona przez rodzaj rzutu. */
async function resolveRollRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
): Promise<CpredRollRequest> {
  const request: CpredRollRequest = { ...(payload?.request ?? ({} as CpredRollRequest)) };
  for (const field of SERVER_FILLED) delete request[field];
  const { resolve } = rollKindOf(request.kind);
  if (!resolve) return request;
  return resolve({ deps, campaignId, user, request, characterId: payload?.characterId });
}

/**
 * Wspólna rama każdego rzutu z karty: wezwanie → prośba → kto rzuca → plan →
 * koszt → kości → skutek → karta na czat → to, co za kartą. Czym różnią się
 * rodzaje, stoi w `rolls/`.
 */
async function performScopedRoll(
  deps: RealtimeDeps,
  options: CharacterRollOptions,
): Promise<{ messageId: number }> {
  const { user, campaignId } = options;
  // Wezwanie MG (etap 32) przejmuje żądanie w całości: nazwanie go jest
  // jedyną rzeczą, jaką klient tu wnosi poza Szczęściem i gestem.
  const callId = options.payload?.callMessageId;
  const call = callId === undefined ? null : await answerCall(deps, campaignId, user, callId);
  const payload = call ? payloadFromCall(options.payload, call.entry) : options.payload;

  const roll = await planRoll(deps, options, payload, call !== null);
  const kind = rollKindOf(roll.request.kind);
  await kind.start?.(roll);
  if (call) await startCalledRoll(roll, call);

  // Luck is spent whether the roll succeeds or not (RAW: declared upfront).
  // A statist never gets here with anything to spend — its synthesised sheet
  // has no Luck at all, and the planner refuses the request long before this.
  const { source, plan } = roll;
  if (source.kind === 'character') {
    await spendCharacterLuck(deps, campaignId, source.character.id, plan.luckSpent);
  }
  const gesture = sanitizeGesture(payload?.gesture);
  const rng = createMixedRng(gesture?.entropy);
  const result = throwDice(roll, gesture, rng);

  await kind.settle?.(roll, result);
  if (call) judgeCalledRoll(call, plan.title, result, rng);
  if (options.clock === null) delete result.clock;
  else if (options.clock !== undefined) result.clock = options.clock;

  const visibility = payload?.visibility === 'gm' ? 'gm' : 'public';
  const messageId = await deliverRollCard(roll, result, visibility, call);
  await kind.afterCard?.(roll, result, messageId);
  if (call) await settleCalledRoll(roll, call, result, messageId);
  return { messageId };
}

/** Kto rzuca, z jakiej karty i jakim planem — z każdą odmową, która nic nie kosztuje. */
async function planRoll(
  deps: RealtimeDeps,
  { campaignId, user, sceneId }: CharacterRollOptions,
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
  called: boolean,
): Promise<ActiveRoll> {
  const request = await resolveRollRequest(deps, campaignId, user, payload);
  const source = await resolveRollSource(deps, campaignId, user, payload, request);
  // Po prawie do karty, nie przed nim: cudza karta ma dalej odpowiadać
  // „nie ma takiej", a nie zdradzać, że da się nią rzucić na wezwanie.
  requireGmFramedCheck(user, called, request.kind);
  const data =
    request.kind === 'damage'
      ? await sheetForDamage(deps, campaignId, user, request, source)
      : source.data;
  // „Obaj walczący ... otrzymują modyfikator −2 do wszystkich Akcji" (s. 176):
  // every Check made from the sheet carries it, named, so the player can see
  // where it came from. A Death Save is not an Action and is exempt — the
  // planner ignores the context for that kind anyway (stage 14d decision).
  //
  // Statysta przychodzi tędy po obrażenia i po Test Umiejętności ze swojego
  // profilu (31.08). Obrażenia kontekstu nie czytają — nie są Testem i omijają
  // `finishCheck` — więc jedno wywołanie obsługuje oba: rany i Zwarcie liczą
  // się tam, gdzie mają znaczenie, i milczą tam, gdzie go nie mają.
  const context =
    source.kind === 'character'
      ? await situationForCharacter(deps, campaignId, sceneId, source.character, data)
      : await situationForStatist(deps, source.token, data);
  const planned = planCpredRoll(data, deps.ctx.cpred, request, context);
  if (!planned.ok) throw new RealtimeError(planned.error);
  return { deps, campaignId, user, sceneId, request, source, data, plan: planned.plan };
}

/** Kości i nagłówek karty: kto, co i z czego się to złożyło. */
function throwDice(roll: ActiveRoll, gesture: RollGesture | undefined, rng: DiceRng): RollResult {
  const { plan, source } = roll;
  const result = rollFormula(plan.formula, rng, { checkRule: plan.checkRule });
  result.title = plan.title;
  result.actor = rollSourceName(source);
  result.breakdown = plan.breakdown;
  if (gesture && gesture.strength > 0) result.tossStrength = gesture.strength;
  if (gesture?.toss) result.toss = gesture.toss;
  return result;
}

/** Zapisuje kartę rzutu i dostarcza ją stołowi albo tylko MG i rzucającemu. */
async function deliverRollCard(
  { deps, campaignId, user, source, plan }: ActiveRoll,
  result: RollResult,
  visibility: 'public' | 'gm',
  call: CalledRoll | null,
): Promise<number> {
  const secretCall = visibility === 'gm' ? call : null;
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: visibility === 'gm' ? 'gmroll' : 'roll',
      text: result.title ?? plan.title,
      payload: JSON.stringify(result),
      figure: await chatFigure(deps, sourceFigure(source)),
      // Karta rzutu na wezwanie ma dojść do właściciela postaci także wtedy,
      // gdy kubkiem potrząsnął MG w jego zastępstwie — a bez adresata
      // wypadłaby z jego historii po przeładowaniu (`visibleTo`).
      ...(secretCall ? { recipientId: secretCall.entry.ownerId } : {}),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  const view = toChatMessageView(stored);
  if (secretCall) {
    const readers = [user.id, secretCall.entry.ownerId];
    await deliverChatMessageTo(deps, campaignId, view, readers, true);
  } else {
    await deliverRollMessage(deps, campaignId, user.id, view);
  }
  return view.id;
}
