import { useMemo } from 'react';
import { ROLE_GM, formatRollNotation, parseChatInput } from '@vtt/shared';
import { openDamageCallFor } from '../../attack-damage-call.js';
import { evasionCallKey, openEvasionCallsFor } from '../../attack-evasion-call.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { openCheckCallFor, useChatStore } from '../../stores/chatStore.js';
import { useRollStore } from '../../stores/rollStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import type { CupMode } from './cup-mode.js';

/** Co stoi w kubku: pierwszy pasujący szczebel drabinki, od góry. */
export function useCupMode(): CupMode {
  const draft = useChatStore((s) => s.draft);
  const items = useChatStore((s) => s.items);
  const pending = useRollStore((s) => s.pending);
  const initiative = useRollStore((s) => s.initiative);
  const attack = useRollStore((s) => s.attack);
  const evasion = useRollStore((s) => s.evasion);
  const grapple = useRollStore((s) => s.grapple);
  const facedown = useRollStore((s) => s.facedown);
  const creation = useRollStore((s) => s.creation);
  const direct = useRollStore((s) => s.direct);
  const skippedDamageCalls = useRollStore((s) => s.skippedDamageCalls);
  const skippedEvasionCalls = useRollStore((s) => s.skippedEvasionCalls);
  const user = useAuthStore((s) => s.user);
  const characters = useCharacterStore((s) => s.characters);
  const tokens = useTokenStore((s) => s.tokens);

  return useMemo<CupMode>(() => {
    // Unik przed obrażeniami: póki obrońca nie zdecyduje, strzelec i tak nie
    // rzuci, więc decyzja obrońcy wygrywa z każdym wezwaniem.
    const attackCall = (): CupMode | null => {
      const dodge = openEvasionCallsFor(items, user, characters, tokens).find(
        (call) => !skippedEvasionCalls.has(evasionCallKey(call)),
      );
      if (dodge) return { kind: 'dodge', call: dodge };
      const damage = openDamageCallFor(items, user, characters, tokens, skippedDamageCalls);
      return damage
        ? { kind: 'damage', messageId: damage.messageId, pending: damage.pending }
        : null;
    };

    // A check loaded from a sheet wins over whatever sits in the chat draft.
    if (pending) return { kind: 'sheet', pending };
    // Etap 82: atak poza walką zakłada starcie i ładuje graczowi Inicjatywę
    // w tej samej chwili, w której atak czeka na jego Unik albo na jego rzut
    // obrażeń. Najpierw domyka się atak — Inicjatywa zostaje w kubku i wraca
    // zaraz po nim.
    if (initiative) return attackCall() ?? { kind: 'initiative', pending: initiative };
    if (attack) return { kind: 'attack', pending: attack };
    if (evasion) return { kind: 'evasion', pending: evasion };
    if (grapple) return { kind: 'grapple', pending: grapple };
    if (facedown) return { kind: 'facedown', pending: facedown };
    if (creation) return { kind: 'creation', pending: creation };
    if (direct) return { kind: 'direct', pending: direct };
    // Unik i obrażenia za własne trafienie: walka trwa, więc wygrywają
    // z wezwaniem MG, ale nie z rzutem już wziętym do ręki.
    const called = attackCall();
    if (called) return called;
    // Wezwanie wygrywa z formułą w polu czatu, ale przegrywa z każdym rzutem
    // już wziętym do ręki: kto trzyma załadowany kubek, ten go najpierw rzuci.
    const call = openCheckCallFor(items, user?.id ?? '');
    if (call) return { kind: 'call', messageId: call.messageId, entry: call.entry };
    const parsed = parseChatInput(draft);
    if (parsed.kind === 'roll') {
      return {
        kind: 'roll',
        visibility: parsed.visibility,
        notation: formatRollNotation(parsed.formula),
      };
    }
    // Tabela jest narzędziem MG, więc `/tab` u gracza zostawia kubek pusty —
    // odmowę i tak wystawi serwer, ale kubek nie ma jej zapowiadać.
    if (parsed.kind === 'rolltable' && user?.role === ROLE_GM) {
      return { kind: 'randtable', tableName: parsed.tableName };
    }
    return { kind: 'fun' };
  }, [
    draft,
    items,
    pending,
    initiative,
    attack,
    evasion,
    grapple,
    facedown,
    creation,
    direct,
    user,
    characters,
    tokens,
    skippedDamageCalls,
    skippedEvasionCalls,
  ]);
}
