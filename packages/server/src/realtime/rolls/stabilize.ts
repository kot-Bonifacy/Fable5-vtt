import type { CpredRollRequest, CpredWoundState, SessionUser } from '@vtt/shared';
import {
  CPRED_ACTION_STABILIZE,
  CPRED_MELEE_REACH_M,
  CPRED_MINUTE_S,
  CPRED_STABILIZE_DV,
  ROLE_GM,
  cpredSheetHpMax,
  cpredSheetWoundState,
  mergeCharacterData,
  metresForRules,
  parseCharacterData,
  reachMetresBetweenTokens,
  tokenHiddenFrom,
  tokenTableName,
  woundStateFromHp,
} from '@vtt/shared';
import type { Character, Token } from '../../generated/prisma/client.js';
import { SHEET_UNCONSCIOUS_STATUS_ID, sheetExpiryRound } from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { requireTurnSpend } from '../combat-actions.js';
import { addTokenStatus } from '../grapple-state.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import { toSceneView } from '../scenes.js';
import { activeRoundOfScene } from '../timed-effects.js';
import {
  emitTokensById,
  emitTokensOfCharacter,
  requireCampaignToken,
  toTokenView,
} from '../tokens.js';

/** „Ustabilizowanie” (s. 222): zasięg, Akcja, PT z rany celu i skutek (etap 92i). */

/** Status id from `data/public/cpred/statuses.json`. */

/** Charges the Action „Ustabilizowanie" costs to the medic's own token. */
export async function spendStabilizeAction(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
  user: SessionUser,
): Promise<void> {
  if (!sceneId) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) return;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) return;
  await requireTurnSpend(
    deps,
    campaignId,
    scene,
    token.id,
    { kind: 'action', actionId: CPRED_ACTION_STABILIZE },
    user,
    CPRED_ACTION_STABILIZE,
    // The roll card that follows says „Ustabilizowanie → Vex" already.
    { silent: true },
  );
}

/**
 * Fills in what „Ustabilizowanie” needs from the *target* (stage 14b): the DV
 * follows from their wound threshold, so it is read here rather than taken from
 * the client — otherwise a medic could declare their patient lightly wounded.
 *
 * A hidden token is invisible to a player in every other path, and stabilizing
 * is no exception: they may not even confirm it exists.
 */
export async function resolveStabilizeRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
): Promise<CpredRollRequest> {
  const tokenId = request.stabilizeTokenId;
  if (typeof tokenId !== 'string' || tokenId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
  if (user.role !== ROLE_GM && tokenHiddenFrom(token, user.id)) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }

  let state: CpredWoundState;
  if (token.characterId) {
    const target = await deps.ctx.prisma.character.findUnique({
      where: { id: token.characterId },
    });
    if (!target) throw new RealtimeError('TOKEN_NOT_FOUND');
    const targetData = parseCharacterData(target.data, deps.ctx.cpred);
    // Próg **karty celu** (etap 38a) — statysta z wydrukowanymi PW ma go z nich.
    state = cpredSheetWoundState(targetData);
  } else if (token.hpCurrent !== null && token.hpMax !== null && token.hpMax > 0) {
    state = woundStateFromHp(token.hpCurrent, token.hpMax);
  } else {
    // A statist with no HP at all has no wound threshold to read; the everyday
    // rung is the honest default and the GM can still modify the roll.
    state = 'light';
  }
  // Pełne PW to nic do stabilizowania (zaległość z 15.11): do 18.11 kubek
  // rzucał na zdrowego, a sukces nie zmieniał niczego.
  if (state === 'healthy') throw new RealtimeError('STABILIZE_NOT_WOUNDED');
  return {
    ...request,
    stabilizeDv: CPRED_STABILIZE_DV[state],
    stabilizeTargetName: tokenTableName(token, token.name),
  };
}

/**
 * „Ustabilizowanie jest Akcją" — a więc czynnością wykonywaną **przy** pacjencie.
 *
 * Podręcznik nie podaje dla niej zasięgu, i przez to VTT nie sprawdzał żadnego:
 * serwer żądał wyłącznie, żeby cel był widocznym żetonem kampanii, więc
 * „ratuję go z drugiego końca ulicy" przechodziło bez słowa. Zasięgiem jest
 * długość ramienia — ta sama, którą mierzy Pochwycenie i atak wręcz — bo
 * czynnością jest dotknięcie rannego, a nie wycelowanie w niego.
 *
 * Mierzone **wszystkim, MG włącznie**, dokładnie jak w Pochwyceniu. To wyjątek
 * od zwyczaju „MG omija blokady" i jest świadomy: MG stabilizuje figurą, która
 * stoi na mapie, więc odległość jest dla niego równie prawdziwa jak dla gracza,
 * a jedyną drogą naokoło i tak zostaje wpisanie PW ręką w karcie.
 *
 * Medyk bez żetonu na scenie pacjenta dostaje odmowę, a nie zwolnienie:
 * karta postaci, która nigdzie nie stoi, nie stoi też przy rannym.
 */
export async function requireStabilizeReach(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  targetTokenId: string,
): Promise<void> {
  const { token: target, scene } = await requireCampaignToken(
    deps.ctx.prisma,
    campaignId,
    targetTokenId,
  );
  // Ustabilizowanie samego siebie („w tym siebie", s. 222) — odległość zero,
  // i nie ma sensu szukać drugiego żetonu tej samej postaci.
  if (target.characterId === character.id) return;

  const healer = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId: target.sceneId },
  });
  if (!healer) throw new RealtimeError('STABILIZE_NOT_ON_SCENE');

  const metres = metresForRules(
    reachMetresBetweenTokens(
      toTokenView(healer, true),
      toTokenView(target, true),
      toSceneView(scene),
    ),
  );
  if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('STABILIZE_OUT_OF_REACH');
}

/**
 * Applies a successful „Ustabilizowanie" to the target: a mortally wounded
 * character „natychmiastowo zostaje przywrócona do poziomu 1 PW" (s. 222), and
 * the Death Save counter resets with it (`mergeCharacterData` clears it as soon
 * as HP reach 1 — the same rule stage 15 already encodes).
 *
 * Applied by the server rather than handed to the GM as a button: unlike damage
 * there is nothing to adjudicate here — no armor, no location, no override.
 */
export async function applyStabilization(
  deps: RealtimeDeps,
  campaignId: string,
  targetTokenId: string,
): Promise<{ healed: boolean; opened: boolean; token: Token | null; gained: number }> {
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: targetTokenId } });
  if (!token) return { healed: false, opened: false, token: null, gained: 0 };
  if (!token.characterId) {
    // A statist token keeps its own HP pair; lift it off the floor the same way.
    // Procesu leczenia statysta nie zaczyna: dzień odpoczynku pyta o kartę,
    // a figura bez karty nie ma jej gdzie zapisać (patrz `statist.ts`).
    if (token.hpCurrent !== null && token.hpCurrent < 1) {
      const gained = 1 - token.hpCurrent;
      await deps.ctx.prisma.token.update({
        where: { id: token.id },
        data: { hpCurrent: 1 },
      });
      await emitTokensById(deps, campaignId, [token.id]);
      await knockOutStabilized(deps, campaignId, token);
      return { healed: true, opened: false, token, gained };
    }
    return { healed: false, opened: false, token, gained: 0 };
  }
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  if (!character) return { healed: false, opened: false, token, gained: 0 };
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  const max = cpredSheetHpMax(data);

  // „Aby rozpocząć proces naturalnego leczenia, musisz zostać ustabilizowany"
  // (s. 222) — i to jest **cały** skutek udanego rzutu na kimś, kto jeszcze
  // stoi. Do 03.09 taki rzut nie robił nic: kod pytał tylko, czy cel leży
  // poniżej zera, więc PT 10 i PT 13 z tabeli progów były PT donikąd.
  const opens = data.hpCurrent >= 1 && data.hpCurrent < max && !data.recovery.stabilized;
  if (data.hpCurrent >= 1) {
    if (!opens) return { healed: false, opened: false, token, gained: 0 };
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: {
        data: JSON.stringify(
          mergeCharacterData(data, { recovery: { ...data.recovery, stabilized: true } }),
        ),
      },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    return { healed: false, opened: true, token, gained: 0 };
  }

  const gained = 1 - data.hpCurrent;
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: {
      data: JSON.stringify(
        mergeCharacterData(data, {
          hpCurrent: 1,
          // Ten sam rzut, który podnosi z zera, otwiera powrót do zdrowia —
          // podręcznik opisuje obie rzeczy jednym zdaniem o Ustabilizowaniu.
          recovery: { ...data.recovery, stabilized: true },
        }),
      ),
    },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  await knockOutStabilized(deps, campaignId, token);
  return { healed: true, opened: true, token, gained };
}

/**
 * „Jest także Nieprzytomna – w organizmie zabrakło adrenaliny … Ten stan zawsze
 * trwa minutę" (s. 223).
 *
 * The other half of a successful stabilization, and until 02.09 it was simply
 * missing: the target stood up at 1 HP and took its turn. Reached from both
 * branches above rather than from the caller, because it is the *rule* that
 * follows being lifted off the floor — a figure that was not Mortally Wounded
 * never gets here, and neither branch heals one that was not.
 *
 * A minute is twenty rounds (`timed.ts`), and outside a fight nothing counts them:
 * the sticker stays and the GM's card ends it, the same bargain every other
 * timed effect strikes.
 */
async function knockOutStabilized(
  deps: RealtimeDeps,
  campaignId: string,
  token: Token,
): Promise<void> {
  const round = await activeRoundOfScene(deps, token.sceneId);
  const expires = sheetExpiryRound(round, CPRED_MINUTE_S);
  await addTokenStatus(deps, campaignId, token.id, SHEET_UNCONSCIOUS_STATUS_ID, {
    source: 'Ustabilizowanie',
    durationS: CPRED_MINUTE_S,
    ...(expires === null ? {} : { expiresAtRound: expires }),
  });
}
