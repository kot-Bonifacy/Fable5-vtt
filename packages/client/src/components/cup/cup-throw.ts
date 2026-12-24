import type { RollGesture } from '@vtt/shared';
import { evasionCallKey } from '../../attack-evasion-call.js';
import { callRequest } from '../../cup-calls.js';
import { playFunRoll } from '../../dice3d.js';
import {
  sendAttackEvade,
  sendAttackRoll,
  sendAttackSmart,
  sendCharacterRoll,
  sendChatInput,
  sendFacedownAttempt,
  sendFacedownResist,
  sendGrappleAttempt,
  sendGrappleResist,
  sendInitiativeRoll,
} from '../../socket.js';
import { useChatStore } from '../../stores/chatStore.js';
import { rollCreationFromCup } from '../../stores/creationStore.js';
import { useRollStore, type PendingAttack } from '../../stores/rollStore.js';
import { luckForThrow, type CupMode } from './cup-mode.js';
import { digestSamples, type ShakeSample } from './shake.js';

type RealMode = Exclude<CupMode, { kind: 'fun' }>;

/** Last real formula thrown — reused for fun rolls; CP RED check by default. */
let lastFunNotation = '1d10';

/** Co ten rzut zostawia następnemu rzutowi na niby; null — nic nowego. */
function funNotationAfter(mode: RealMode): string | null {
  if (mode.kind === 'randtable') return null;
  if (mode.kind === 'roll') return mode.notation;
  return mode.kind === 'creation' ? mode.pending.notation : '1d10';
}

/** Rzut opuszcza kubek od razu — wysyłka czeka jeszcze na skrót potrząśnięcia. */
function emptyCup(mode: RealMode): void {
  const rolls = useRollStore.getState();
  switch (mode.kind) {
    case 'roll':
    case 'randtable':
      return;
    case 'dodge':
      // Rzucony Unik nie woła drugi raz, zanim serwer przepisze kartę ataku.
      rolls.skipEvasionCall(evasionCallKey(mode.call));
      return;
    case 'damage': {
      // Obrażenia rzucone przed Inicjatywą (etap 82) zostawiają ją w kubku.
      const waiting = rolls.initiative;
      rolls.clearCup();
      if (waiting) rolls.loadInitiativeCup(waiting);
      return;
    }
    default:
      rolls.clearCup();
  }
}

function attackTarget(attack: PendingAttack): Parameters<typeof sendAttackRoll>[1] {
  return {
    ...(attack.targetTokenId ? { tokenId: attack.targetTokenId } : {}),
    ...(attack.targetCoverId !== undefined ? { coverId: attack.targetCoverId } : {}),
    ...(attack.targetPoint ? { point: attack.targetPoint } : {}),
    ...(attack.targetVehicleId !== undefined
      ? {
          vehicleId: attack.targetVehicleId,
          ...(attack.targetWindow ? { window: attack.targetWindow } : {}),
        }
      : {}),
  };
}

/** Jedno zdarzenie na rodzaj ładunku; kości rzuca serwer. */
function sendThrow(mode: RealMode, gesture: RollGesture, luck: number): void {
  switch (mode.kind) {
    case 'sheet':
    case 'damage': {
      const { pending } = mode;
      sendCharacterRoll(
        pending.characterId,
        mode.kind === 'sheet' ? { ...pending.request, luckSpent: luck } : pending.request,
        pending.visibility,
        gesture,
        pending.attackerTokenId,
        pending.call?.messageId,
      );
      return;
    }
    case 'call': {
      const { entry, messageId } = mode;
      sendCharacterRoll(
        entry.characterId,
        callRequest(entry, luck),
        entry.visibility,
        gesture,
        undefined,
        messageId,
      );
      return;
    }
    case 'initiative':
      sendInitiativeRoll(mode.pending.combatantId, gesture);
      return;
    case 'attack': {
      const { pending } = mode;
      sendAttackRoll(
        pending.characterId,
        attackTarget(pending),
        luck > 0 ? { ...pending.request, luckSpent: luck } : pending.request,
        pending.attackerTokenId,
        gesture,
      );
      return;
    }
    case 'dodge': {
      const { messageId, pending } = mode.call;
      sendAttackEvade(messageId, pending.characterId, gesture, pending.tokenId, luck);
      return;
    }
    case 'evasion': {
      const { pending } = mode;
      // Stage 16h: the same gesture, the opposite side of the table. A smart
      // round is corrected by whoever fired it, so it goes to its own event —
      // which leaves the defender's dodge unspent.
      if (pending.kind === 'smart' && pending.characterId) {
        sendAttackSmart(pending.messageId, pending.characterId, gesture, luck);
      } else {
        sendAttackEvade(pending.messageId, pending.characterId, gesture, pending.tokenId, luck);
      }
      return;
    }
    // The same roll either way — only the address differs (stage 14d).
    case 'grapple': {
      const { characterId, resist, attempt } = mode.pending;
      if (resist) sendGrappleResist(resist.messageId, characterId, gesture, luck);
      else if (attempt) {
        const { targetTokenId, intent, attackerTokenId } = attempt;
        sendGrappleAttempt(characterId, targetTokenId, intent, attackerTokenId, gesture, luck);
      }
      return;
    }
    case 'facedown': {
      const { characterId, resist, attempt } = mode.pending;
      if (resist) sendFacedownResist(resist.messageId, characterId, gesture, luck);
      else if (attempt) {
        const { targetTokenId, challengerTokenId } = attempt;
        sendFacedownAttempt(characterId, targetTokenId, challengerTokenId, gesture, luck);
      }
      return;
    }
    case 'direct':
      mode.pending.fire(gesture, luck);
      return;
    case 'creation':
      // The creator holds the draft, so it takes the answer — and loads the
      // next stat or table when the throw came from „Weź kubek".
      void rollCreationFromCup(mode.pending, gesture);
      return;
    case 'roll':
    case 'randtable':
      sendChatInput(useChatStore.getState().draft, gesture);
      useChatStore.getState().setDraft('');
      return;
    default:
      mode satisfies never;
  }
}

/** Puszczony kubek: rzut na niby od razu, prawdziwy — po skrócie potrząśnięcia. */
export function throwCup(
  mode: CupMode,
  samples: ShakeSample[],
  { strength, toss }: Pick<RollGesture, 'strength' | 'toss'>,
): void {
  if (mode.kind === 'fun') {
    void playFunRoll(lastFunNotation, strength, toss);
    return;
  }
  const luck = luckForThrow(mode);
  lastFunNotation = funNotationAfter(mode) ?? lastFunNotation;
  emptyCup(mode);
  void digestSamples(samples).then((entropy) => sendThrow(mode, { entropy, strength, toss }, luck));
}
