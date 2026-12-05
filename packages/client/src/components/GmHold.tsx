import { useState } from 'react';
import {
  ROLE_GM,
  cyberpsychosisFor,
  type CharacterView,
  type CpredCharacterData,
} from '@vtt/shared';
import { noteAck } from '../notices.js';
import { setCharacterGmHold } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';

/**
 * „Przejmij / Oddaj” przy ostrej cyberpsychozie (etap 79d2, B6 — decyzje MG
 * z 04–05.12.2026). Przejęcie to zmiana właściciela na MG z zapamiętanym
 * graczem (`heldOwnerId`): serwer odmawia graczowi wszystkiego, co robi
 * właściciel, bo właścicielem już nie jest, a karta dalej do niego jedzie —
 * tylko do wglądu. Tu: pasek na karcie, przycisk na liście „Postacie”
 * i w panelu decyzji MG.
 */

export function gmHoldErrorText(code: string): string {
  switch (code) {
    case 'HOLD_NOT_PSYCHOTIC':
      return 'Przejąć można tylko postać w ostrej cyberpsychozie — Człowieczeństwo poniżej zera (s. 232).';
    case 'HOLD_NOT_PLAYER':
      return 'Tę postać i tak prowadzi MG.';
    case 'HOLD_NOT_HELD':
      return 'Ta postać nie jest przejęta.';
    case 'OWNER_NOT_FOUND':
      return 'Gracz, któremu odebrano postać, nie należy już do kampanii — przypisz kartę ręcznie.';
    default:
      return `Nie udało się zmienić, kto prowadzi postać (${code}).`;
  }
}

/** Czy MG może tę postać przejąć: postać gracza w ostrej cyberpsychozie. */
export function canGmHold(character: Pick<CharacterView, 'ownerId' | 'data'>): boolean {
  const data = character.data as Partial<CpredCharacterData> | null;
  return (
    character.ownerId !== null &&
    typeof data?.humanityCurrent === 'number' &&
    cyberpsychosisFor(data.humanityCurrent).level === 'severe'
  );
}

/** Czy postać przejęta przez MG ma już Człowieczeństwo nad zerem — czas na „Oddaj”. */
export function gmHoldCanReturn(character: Pick<CharacterView, 'heldOwnerId' | 'data'>): boolean {
  const data = character.data as Partial<CpredCharacterData> | null;
  return (
    Boolean(character.heldOwnerId) &&
    typeof data?.humanityCurrent === 'number' &&
    data.humanityCurrent >= 0
  );
}

/** „Przejmij” albo „Oddaj” — który pasuje do stanu karty; nic, gdy żaden. */
export function GmHoldButton({
  character,
  className = 'small-button',
}: {
  character: CharacterView;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const held = Boolean(character.heldOwnerId);
  if (!held && !canGmHold(character)) return null;

  async function toggle() {
    setBusy(true);
    const ack = await setCharacterGmHold(character.id, !held);
    setBusy(false);
    noteAck('character', ack, gmHoldErrorText);
  }

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      title={
        held
          ? 'Oddaj postać graczowi — znów nią steruje'
          : 'Ostra cyberpsychoza (s. 232): MG przejmuje postać — gracz traci sterowanie, kartę dalej ogląda'
      }
      onClick={() => void toggle()}
    >
      {held ? 'Oddaj' : 'Przejmij'}
    </button>
  );
}

/**
 * Pasek pod belką karty przejętej postaci. Gracz czyta, czemu karta nie
 * reaguje; MG — że to nie zwykły NPC, z „Oddaj” pod ręką.
 */
export function GmHoldStrip({ character }: { character: CharacterView }) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  if (!character.heldOwnerId) return null;
  return (
    <div className="sheet-pending-owner sheet-gm-hold" role="status">
      <span className="sheet-pending-owner-text">
        {isGm
          ? 'Postać odebrana graczowi — ostra cyberpsychoza. Prowadzisz ją Ty, gracz ogląda kartę.'
          : 'Twoją postać prowadzi MG — ostra cyberpsychoza (s. 232). Karta jest tylko do wglądu.'}
      </span>
      {isGm && <GmHoldButton character={character} />}
    </div>
  );
}

/** Treść panelu decyzji MG: która postać, co się stało i jeden guzik. */
export function GmHoldDecision({ character }: { character: CharacterView }) {
  const held = Boolean(character.heldOwnerId);
  const data = character.data as Partial<CpredCharacterData> | null;
  return (
    <>
      <p className="gm-decision-request">
        {held ? (
          <>
            <strong>{character.name}</strong> ma znów Człowieczeństwo nad zerem (
            {data?.humanityCurrent ?? '?'}). Oddać postać graczowi?
          </>
        ) : (
          <>
            <strong>{character.name}</strong>: Człowieczeństwo {data?.humanityCurrent ?? '?'} —
            ostra cyberpsychoza. Podręcznik oddaje postać MG, dopóki nie wróci nad zero.
          </>
        )}
      </p>
      <div className="gm-decision-actions">
        <GmHoldButton character={character} />
      </div>
    </>
  );
}
