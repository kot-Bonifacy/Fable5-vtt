import type {
  AnimalTurnPayload,
  AnimalTurnState,
  BotActionTraceBroadcast,
  BotPlayTurnResult,
  BotProfileData,
  CreatureBrainError,
  CreatureBrainState,
  CreatureDecision,
  SessionUser,
} from '@vtt/shared';
import {
  CREATURE_BRAIN_ERROR_LABELS,
  CREATURE_BRAIN_MAX_TOKENS,
  CREATURE_BRAIN_TEMPERATURE,
  CREATURE_BRAIN_TIMEOUT_MS,
  CREATURE_COMMAND_LABELS,
  CREATURE_TARGET_OWNER,
  CREATURE_TURN_STEPS_MAX,
  ROLE_GM,
  buildCreatureSchema,
  compileAnimalPrompt,
  creatureReflex,
  describeCreatureDecision,
  parseCharacterData,
  parseCreatureDecision,
} from '@vtt/shared';
import type { AiChatRequest } from '../ai/gateway.js';
import type { Character } from '../generated/prisma/client.js';
import { sheetTurnForfeit, turnOwesDeathSave } from '../sheets.js';
import { campaignAi } from './ai.js';
import {
  animalOwnerUser,
  requireOwnAnimal,
  seatedAtTable,
  syncAnimalBrain,
  updateCreature,
} from './animal-brain.js';
import { provideAnimalPlay, provideAnimalTurnStart } from './animal-hooks.js';
import {
  actAsDog,
  brainStateOf,
  dogRefusalText,
  lookAround,
  situationOf,
  type DogScene,
} from './animal-senses.js';
import { postAnimalVoice } from './animals.js';
import { botFailureText, logBotDecision } from './bot-runtime.js';
import { endTurnFor } from './combat-actions.js';
import {
  loadCombat,
  type CombatRow,
  type CombatantRow,
  type FiguredCombatantRow,
} from './combat.js';
import { deferView } from './presentation.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { campaignRoom, gmRoom } from './state.js';

/**
 * Tura psa w trybie „Samodzielnie” (etap 83d, decyzje MG z 11.12 i 12.12.2026).
 *
 * 1. **Tura rusza sama i sama się kończy.** Po `ANIMAL_TURN_DELAY_MS` na
 *    „Wstrzymaj” pies gra i oddaje turę. Wstrzymana czeka na rękę właściciela
 *    albo na „Dalej”. Stół nie czeka na model: bez odpowiedzi pies gra odruchem.
 * 2. **Rozkaz zdany wykonuje kod** (`creatureOrderedAction`), model dokłada głos
 *    i gest. Wolną wolę ma pies bez rozkazu, po niezdanym Teście i wtedy, gdy
 *    „Bierz go” nie wskazało figury.
 * 3. Właściciel poza stołem — psa prowadzi MG, tura nie rusza.
 *
 * Co pies widzi i jak się rusza: `animal-senses.ts`. Rozkazy: `animal-orders.ts`.
 */

/** Czas na „Wstrzymaj”, zanim pies ruszy (decyzja MG z 12.12.2026). */
export const ANIMAL_TURN_DELAY_MS = 5_000;

interface AnimalTurn {
  campaignId: string;
  sceneId: string;
  tokenId: string;
  characterId: string;
  name: string;
  ownerId: string;
  combatId: string;
  combatantId: string;
  round: number;
  phase: 'waiting' | 'playing' | 'held';
  runsAt: number;
  timer: NodeJS.Timeout | null;
  controller: AbortController;
}

/** Tury psów w toku, po id figury. Stan stołu, nie bazy — restart oddaje turę ręce. */
const turns = new Map<string, AnimalTurn>();

function stateOf(turn: AnimalTurn): AnimalTurnState {
  return {
    characterId: turn.characterId,
    tokenId: turn.tokenId,
    name: turn.name,
    phase: turn.phase,
    ...(turn.phase === 'waiting' ? { remainingMs: Math.max(0, turn.runsAt - Date.now()) } : {}),
  };
}

/** Stan tury zna właściciel psa i MG; powód odruchu — tylko MG. */
function emitTurn(
  deps: RealtimeDeps,
  turn: Pick<AnimalTurn, 'campaignId' | 'ownerId'>,
  state: AnimalTurnState,
): void {
  if (deferView(deps, (ready) => emitTurn(ready, turn, state))) return;
  const { detail, ...forOwner } = state;
  void (async () => {
    for (const socket of await deps.io.in(campaignRoom(turn.campaignId)).fetchSockets()) {
      const user = (socket.data as { user: SessionUser }).user;
      if (user.role === ROLE_GM) {
        socket.emit('animal:turn', { ...forOwner, ...(detail ? { detail } : {}) });
      } else if (user.id === turn.ownerId) {
        socket.emit('animal:turn', forOwner);
      }
    }
  })().catch((error: unknown) => deps.log.warn({ err: error }, 'animal turn delivery failed'));
}

/** Tury psów dla `state:sync` — F5 w trakcie odliczania nie gubi „Wstrzymaj”. */
export function animalTurnsForSync(campaignId: string, user: SessionUser): AnimalTurnState[] {
  return [...turns.values()]
    .filter(
      (turn) =>
        turn.campaignId === campaignId && (user.role === ROLE_GM || turn.ownerId === user.id),
    )
    .map(stateOf);
}

function stopTurn(turn: AnimalTurn): void {
  if (turn.timer) clearTimeout(turn.timer);
  turn.timer = null;
  turn.controller.abort();
}

/**
 * Zakłada turę psa. `null` — to nie jest tura, którą pies gra sam: tryb ręczny,
 * mózg zatrzymany przez MG albo właściciela nie ma przy stole.
 */
async function openTurn(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  combat: Pick<CombatRow, 'id' | 'round'>,
  combatant: FiguredCombatantRow,
  delayMs: number,
): Promise<AnimalTurn | null> {
  const characterId = combatant.token.character?.id;
  if (!characterId) return null;
  const card = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  // Tani odsiew: karta bez słowa „creature” nie jest psem.
  if (!card?.ownerId || !card.data.includes('"creature"')) return null;
  if (parseCharacterData(card.data, deps.ctx.cpred).creature?.mode !== 'auto') return null;
  const brain = await syncAnimalBrain(deps, card);
  if (!brain?.row.active || brain.row.archived) return null;
  if (!(await seatedAtTable(deps, campaignId, card.ownerId))) return null;

  const previous = turns.get(combatant.tokenId);
  if (previous) stopTurn(previous);
  const turn: AnimalTurn = {
    campaignId,
    sceneId,
    tokenId: combatant.tokenId,
    characterId: card.id,
    name: card.name,
    ownerId: card.ownerId,
    combatId: combat.id,
    combatantId: combatant.id,
    round: combat.round,
    phase: 'waiting',
    runsAt: Date.now() + delayMs,
    timer: null,
    controller: new AbortController(),
  };
  turns.set(turn.tokenId, turn);
  return turn;
}

/** Tura psa żyje dłużej niż zdarzenie, które ją zaczęło — bez jego kolejki widoków. */
function detached(deps: RealtimeDeps): RealtimeDeps {
  const { presentation: _handler, ...own } = deps;
  return own;
}

function startCountdown(deps: RealtimeDeps, turn: AnimalTurn): void {
  const own = detached(deps);
  turn.timer = setTimeout(
    () => {
      turn.timer = null;
      void playTurn(own, turn);
    },
    Math.max(0, turn.runsAt - Date.now()),
  );
  turn.timer.unref();
  emitTurn(deps, turn, stateOf(turn));
}

function delayOf(deps: RealtimeDeps): number {
  return deps.ctx.config.animalTurnDelayMs ?? ANIMAL_TURN_DELAY_MS;
}

provideAnimalTurnStart(async (deps, campaignId, scene, combat, combatant) => {
  const turn = await openTurn(deps, campaignId, scene.id, combat, combatant, delayOf(deps));
  if (turn) startCountdown(deps, turn);
});

/** Czy to wciąż ta sama tura — walka mogła się skończyć, a MG przesunąć kolejkę. */
async function seatOf(
  deps: RealtimeDeps,
  turn: AnimalTurn,
): Promise<{ combat: CombatRow; combatant: CombatantRow } | null> {
  if (turns.get(turn.tokenId) !== turn) return null;
  const combat = await loadCombat(deps.ctx.prisma, turn.sceneId);
  if (combat?.id !== turn.combatId || combat.round !== turn.round) return null;
  if (combat.activeCombatantId !== turn.combatantId) return null;
  const combatant = combat.combatants.find((row) => row.id === turn.combatantId);
  return combatant ? { combat, combatant } : null;
}

interface DogDecision {
  decision: CreatureDecision;
  /** Pies zagrał bez modelu. */
  reflex: boolean;
  /** Dlaczego — zdanie dla MG. */
  detail?: string;
  error: CreatureBrainError | null;
  raw: string;
  retried: boolean;
  tookMs: number;
}

/**
 * Pytanie do modelu z jedną poprawką. Każda porażka — brama zamknięta, gateway
 * padł, limit czasu, druga zła odpowiedź — kończy się odruchem, nie wyjątkiem.
 */
async function decide(
  deps: RealtimeDeps,
  turn: AnimalTurn,
  dog: DogScene,
  state: CreatureBrainState,
  botId: string,
): Promise<DogDecision> {
  const started = Date.now();
  const prompt = compileAnimalPrompt(state);
  const ask = async (extra: string): Promise<{ raw: string; failure?: string }> => {
    const request: AiChatRequest = {
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: extra ? `${prompt.user}\n\n${extra}` : prompt.user },
      ],
      purpose: 'npc',
      botId,
      reasoning: false,
      maxTokens: CREATURE_BRAIN_MAX_TOKENS,
      temperature: CREATURE_BRAIN_TEMPERATURE,
      jsonSchema: buildCreatureSchema(state),
    };
    const limit = AbortSignal.timeout(CREATURE_BRAIN_TIMEOUT_MS);
    const signal = AbortSignal.any([turn.controller.signal, limit]);
    let raw = '';
    try {
      for await (const event of campaignAi(deps, turn.campaignId).streamChat(request, signal)) {
        if (event.type === 'delta') raw += event.text;
        if (event.type === 'error') {
          return { raw, failure: botFailureText(event.code, event.detail) };
        }
      }
    } catch (error) {
      if (turn.controller.signal.aborted) return { raw, failure: 'Turę psa wstrzymano.' };
      if (limit.aborted) {
        return { raw, failure: `Model nie odpowiedział w ${CREATURE_BRAIN_TIMEOUT_MS / 1000} s.` };
      }
      deps.log.warn({ err: error, botId }, 'animal decision failed');
      return { raw, failure: 'Model nie odpowiedział.' };
    }
    return { raw };
  };
  const reflex = (
    raw: string,
    retried: boolean,
    detail: string,
    error: CreatureBrainError | null = null,
  ): DogDecision => ({
    decision: creatureReflex(situationOf(dog)),
    reflex: true,
    detail,
    error,
    raw,
    retried,
    tookMs: Date.now() - started,
  });

  if (!campaignAi(deps, turn.campaignId).getStatus().available) {
    return reflex('', false, 'Model jest niedostępny.');
  }
  const first = await ask('');
  if (first.failure) return reflex(first.raw, false, first.failure);
  const parsed = parseCreatureDecision(first.raw, state);
  if (parsed.ok) {
    return {
      decision: parsed.decision,
      reflex: false,
      error: null,
      raw: first.raw,
      retried: false,
      tookMs: Date.now() - started,
    };
  }
  const second = await ask(
    `Poprzednia odpowiedź została odrzucona: ${CREATURE_BRAIN_ERROR_LABELS[parsed.error]}` +
      ' Odpowiedz jeszcze raz, wyłącznie obiektem JSON zgodnym ze schematem.',
  );
  const raw = `${first.raw}\n---\n${second.raw}`;
  if (second.failure) return reflex(raw, true, second.failure, parsed.error);
  const again = parseCreatureDecision(second.raw, state);
  if (!again.ok) return reflex(raw, true, CREATURE_BRAIN_ERROR_LABELS[again.error], again.error);
  return {
    decision: again.decision,
    reflex: false,
    error: parsed.error,
    raw,
    retried: true,
    tookMs: Date.now() - started,
  };
}

/** Co pies zrobił w całej turze. */
interface PlayedTurn {
  steps: number;
  reflex: boolean;
  detail?: string;
  refusal?: string;
}

async function playSteps(
  deps: RealtimeDeps,
  turn: AnimalTurn,
  owner: SessionUser,
  brain: { row: { id: string; name: string }; data: BotProfileData },
): Promise<PlayedTurn> {
  const played: PlayedTurn = { steps: 0, reflex: false };
  let spoken = false;
  for (let step = 1; step <= CREATURE_TURN_STEPS_MAX; step += 1) {
    if (turn.controller.signal.aborted) break;
    const seat = await seatOf(deps, turn);
    const dog = seat
      ? await lookAround(deps, owner, {
          campaignId: turn.campaignId,
          sceneId: turn.sceneId,
          tokenId: turn.tokenId,
          ...seat,
        })
      : null;
    if (!dog || sheetTurnForfeit(dog.view.statuses) !== null) break;
    const state = brainStateOf(deps, dog, brain.data, step);
    // Druga decyzja ma sens tylko, gdy zostało czym działać; rozkaz zdany
    // w drugim kroku to już tylko ugryzienie.
    if (step > 1 && !state.canMove && !state.canAct) break;
    if (step > 1 && state.forced && state.forced.action !== 'bite') break;
    const run: DogDecision =
      step > 1 && state.forced
        ? {
            decision: { ...state.forced, sound: 'none', body: 'none' },
            reflex: false,
            error: null,
            raw: '',
            retried: false,
            tookMs: 0,
          }
        : await decide(deps, turn, dog, state, brain.row.id);
    if (turn.controller.signal.aborted) break;
    const { decision } = run;
    if (run.reflex) {
      played.reflex = true;
      if (run.detail) played.detail = run.detail;
    }
    // „Bierz go” bez celu: figura, którą pies wybrał, zostaje celem rozkazu.
    if (state.pickTarget && (decision.action === 'bite' || decision.action === 'approach')) {
      await updateCreature(deps, dog.card.id, (creature) =>
        creature.order?.kind === 'attack'
          ? { ...creature, order: { ...creature.order, targetId: decision.target } }
          : creature,
      );
    }

    const labelOf = (id: string) =>
      id === CREATURE_TARGET_OWNER ? 'właściciel' : dog.seen.find((row) => row.id === id)?.name;
    const summary = describeCreatureDecision(decision, labelOf);
    const order = state.order;
    const reason = order
      ? `Rozkaz „${CREATURE_COMMAND_LABELS[order.kind]}”${
          order.targetId ? ` → ${labelOf(order.targetId) ?? 'figura poza zasięgiem'}` : ''
        } — ${order.obeys ? 'pies słucha' : 'Test niezdany, robi po swojemu'}`
      : 'Bez rozkazu';

    // Głos raz na turę, przed ruchem: warknięcie zapowiada ugryzienie.
    if (!spoken && (decision.sound !== 'none' || decision.body !== 'none')) {
      spoken = true;
      await postAnimalVoice(deps, {
        card: dog.card,
        species: state.species,
        sound: decision.sound,
        body: decision.body,
        authorId: owner.id,
        tokenId: dog.token.id,
        sceneId: dog.scene.id,
      });
    }
    let refusal: string | undefined;
    try {
      await actAsDog(deps, owner, dog, decision);
    } catch (error) {
      if (!(error instanceof RealtimeError)) throw error;
      refusal = dogRefusalText(error.code);
      played.refusal = refusal;
    }
    played.steps += 1;
    void logBotDecision(deps, {
      kind: 'animal',
      campaignId: turn.campaignId,
      botId: brain.row.id,
      botName: brain.row.name,
      round: dog.round,
      step,
      order,
      forced: state.forced,
      figures: state.figures.map((figure) => `${figure.label} ${figure.distanceM} m`),
      raw: run.raw,
      error: run.error,
      reflex: run.reflex ? (run.detail ?? true) : false,
      decision,
      refusal: refusal ?? null,
      retried: run.retried,
      tookMs: run.tookMs,
    });
    const trace: BotActionTraceBroadcast = {
      botId: brain.row.id,
      botName: brain.row.name,
      decision: decision.action,
      optionLabel: summary,
      reason: run.reflex ? `${reason} · odruch: ${run.detail ?? 'bez modelu'}` : reason,
      autonomy: 'auto',
      outcome: refusal ? 'refused' : 'executed',
      ...(refusal ? { refusal } : {}),
      decisionMs: run.tookMs,
      retried: run.retried,
      combat: {
        step,
        actorName: dog.card.name,
        figures: state.figures.map((figure) => figure.label),
        summary,
      },
    };
    deps.io.to(gmRoom(turn.campaignId)).emit('bot:action-trace', trace);
    // Dalej idzie tylko ruch, po którym można jeszcze ugryźć.
    if (refusal || (decision.action !== 'approach' && decision.action !== 'retreat')) break;
  }
  return played;
}

function finishTurn(deps: RealtimeDeps, turn: AnimalTurn, played: PlayedTurn | null): void {
  if (turns.get(turn.tokenId) === turn) turns.delete(turn.tokenId);
  emitTurn(deps, turn, {
    characterId: turn.characterId,
    tokenId: turn.tokenId,
    name: turn.name,
    phase: 'done',
    ...(played?.reflex ? { reflex: true } : {}),
    ...(played?.reflex && played.detail ? { detail: played.detail } : {}),
  });
}

/** Cała tura: sprawdź, że wciąż trwa, zagraj i oddaj kolejkę. Nigdy nie rzuca. */
async function playTurn(deps: RealtimeDeps, turn: AnimalTurn): Promise<PlayedTurn | null> {
  let played: PlayedTurn | null = null;
  try {
    const card = await deps.ctx.prisma.character.findUnique({ where: { id: turn.characterId } });
    const owner = card ? await animalOwnerUser(deps, card) : null;
    const brain = card ? await syncAnimalBrain(deps, card) : null;
    const seat = await seatOf(deps, turn);
    // Dług Testu Przeżywalności trzyma turę — rzut należy do stołu, nie do psa.
    if (!seat || !owner || !brain || turnOwesDeathSave(seat.combatant.turnState)) {
      // Wstrzymana albo zastąpiona w międzyczasie tura nie kasuje cudzego stanu.
      if (turns.get(turn.tokenId) === turn) finishTurn(deps, turn, null);
      return null;
    }
    if (turn.controller.signal.aborted) return null;
    turn.phase = 'playing';
    emitTurn(deps, turn, stateOf(turn));
    played = await playSteps(deps, turn, owner, brain);
    // „Wstrzymaj” w trakcie: co się stało, to się stało, resztę gra właściciel.
    if (turn.controller.signal.aborted) return played;
    finishTurn(deps, turn, played);
    await endTurnFor(deps, turn.campaignId, turn.sceneId, turn.combatantId, owner);
  } catch (error) {
    deps.log.error({ err: error, characterId: turn.characterId }, 'animal turn failed');
    // Psuć może się baza albo model, ale nie stół: turę kończy wtedy człowiek.
    if (turns.get(turn.tokenId) === turn) {
      finishTurn(deps, turn, {
        steps: played?.steps ?? 0,
        reflex: true,
        detail: 'Błąd serwera — dokończ tę turę ręką.',
      });
    }
  }
  return played;
}

/** Uczestnik walki z tą kartą, którego tura właśnie trwa. */
async function activeSeatOf(deps: RealtimeDeps, campaignId: string, characterId: string) {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId, scene: { campaignId } },
  });
  for (const token of tokens) {
    const combat = await loadCombat(deps.ctx.prisma, token.sceneId);
    const seat = combat?.combatants.find((row) => row.id === combat.activeCombatantId);
    if (combat && combat.round >= 1 && seat?.tokenId === token.id) {
      return { combat, seat: seat as FiguredCombatantRow, sceneId: token.sceneId };
    }
  }
  return null;
}

/** „Dalej” i „Graj turę”: ta sama tura, bez odliczania. */
async function openTurnNow(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<AnimalTurn> {
  const active = await activeSeatOf(deps, campaignId, characterId);
  if (!active) throw new RealtimeError('NOT_YOUR_TURN');
  if (turns.get(active.seat.tokenId)?.phase === 'playing') throw new RealtimeError('ANIMAL_BUSY');
  const turn = await openTurn(deps, campaignId, active.sceneId, active.combat, active.seat, 0);
  if (!turn) throw new RealtimeError('ANIMAL_MANUAL');
  return turn;
}

/** Zmiana trybu w trakcie tury psa: „Ręcznie” ją zabiera, „Samodzielnie” zaczyna. */
export async function animalModeChanged(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  auto: boolean,
): Promise<void> {
  if (!auto) {
    for (const turn of [...turns.values()]) {
      if (turn.characterId !== characterId) continue;
      stopTurn(turn);
      finishTurn(deps, turn, null);
    }
    return;
  }
  const active = await activeSeatOf(deps, campaignId, characterId);
  if (!active) return;
  const turn = await openTurn(
    deps,
    campaignId,
    active.sceneId,
    active.combat,
    active.seat,
    delayOf(deps),
  );
  if (turn) startCountdown(deps, turn);
}

/** „Graj turę” MG na figurze psa — ten sam mózg, bez odliczania. */
async function playAnimalTurn(
  deps: RealtimeDeps,
  campaignId: string,
  card: Pick<Character, 'id'>,
): Promise<BotPlayTurnResult> {
  const turn = await openTurnNow(deps, campaignId, card.id);
  const played = await playTurn(detached(deps), turn);
  return {
    outcome: played && !played.refusal ? 'executed' : 'refused',
    steps: played?.steps ?? 0,
    ...(played?.refusal ? { refusal: played.refusal } : {}),
  };
}

provideAnimalPlay(playAnimalTurn);

/** `animal:turn` — „⏸ Wstrzymaj” i „▶ Dalej”, właściciel i MG. */
export const animalTurnEvent = defineEvent<AnimalTurnPayload>({
  name: 'animal:turn',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const action: unknown = payload?.action;
    if (action !== 'hold' && action !== 'go') throw new RealtimeError('BAD_REQUEST');
    const { card } = await requireOwnAnimal(deps, campaign.id, user, payload?.characterId);
    if (action === 'go') {
      startCountdown(deps, await openTurnNow(deps, campaign.id, card.id));
      return;
    }
    const turn = [...turns.values()].find((row) => row.characterId === card.id);
    if (!turn) throw new RealtimeError('NOT_YOUR_TURN');
    if (turn.phase === 'held') return;
    stopTurn(turn);
    turn.phase = 'held';
    emitTurn(deps, turn, stateOf(turn));
  },
});
