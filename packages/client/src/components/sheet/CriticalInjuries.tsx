import { useMemo, useState } from 'react';
import {
  type CpredCareMode,
  type CpredCriticalInjuryRow,
  type CriticalInjuryEntry,
  CRITICAL_INJURY_TABLE_LABELS,
  isCriticalInjuryEntry,
  ROLE_GM,
} from '@vtt/shared';
import { assignCriticalInjury } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import type { TabProps } from './tab-props.js';
import { InjuryRow } from './InjuryRow.js';

/** Ten sam wiersz rany bez łaty — „minął dzień", efekty wracają. */
function stripPatch(row: CpredCriticalInjuryRow): CpredCriticalInjuryRow {
  const { patched: _patched, ...rest } = row;
  return rest;
}

/**
 * Ręczne nadanie rany (sesja naprawcza 22.08). RAW pozwala MG przypisać ranę
 * narracyjnie, a do tej pory jedyną drogą na kartę był rzut obrażeń z dwiema
 * szóstkami (1/36) albo nietrafiony test amunicji z 16h — więc „spadasz
 * z drabiny i łamiesz rękę" nie miało jak się wydarzyć.
 */
function AssignInjury({
  characterId,
  injuries,
}: {
  characterId: string;
  injuries: readonly CpredCriticalInjuryRow[];
}) {
  const entriesById = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const [picked, setPicked] = useState('');
  /**
   * Tabela ran do wyboru — obie strony ciała, po numerze 2k6, tak jak drukuje
   * je podręcznik. Rana, którą postać już ma, wypada z listy: serwer i tak jej
   * nie zdubluje, a wybór, który zawsze kończy się odmową, jest gorszy niż brak
   * wyboru.
   */
  const choices = useMemo(() => {
    const taken = new Set(injuries.map((injury) => injury.id));
    return order
      .map((id) => entriesById[id])
      .filter(
        (entry): entry is CriticalInjuryEntry =>
          entry !== undefined && isCriticalInjuryEntry(entry) && !taken.has(entry.id),
      )
      .sort((a, b) => (a.table === b.table ? a.roll - b.roll : a.table.localeCompare(b.table)));
  }, [entriesById, order, injuries]);

  if (choices.length === 0) return null;
  return (
    <div className="cp-field injury-assign">
      <select
        value={picked}
        onChange={(e) => setPicked(e.target.value)}
        aria-label="Rana krytyczna do nadania"
        title="Rana wchodzi z pełnymi karami, tak jak wylosowana. Kartę na czacie można cofnąć."
      >
        <option value="">— nadaj ranę —</option>
        {choices.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {CRITICAL_INJURY_TABLE_LABELS[entry.table]} {entry.roll}: {entry.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="cp-mini-button"
        disabled={picked === ''}
        title="Nadaje ranę bez rzutu — na czat idzie karta, którą da się cofnąć."
        onClick={() => {
          if (picked === '') return;
          assignCriticalInjury({ characterId, injuryId: picked });
          setPicked('');
        }}
      >
        Nadaj
      </button>
    </div>
  );
}

/**
 * Critical Injuries the character is suffering. They are drawn by the damage
 * flow; here they can be read (the effect is the rules text) and removed —
 * „Łatanie" and „Leczenie" are played out at the table, not automated.
 *
 * Od etapu 27b stoją w kolumnie tożsamości strony pierwszej, bo tam drukuje je
 * karta — obok Uzależnień i pod Przeżywalnością.
 */
export function CriticalInjuries({
  data,
  saveData,
  characterId,
}: TabProps & { characterId: string }) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const tokens = useTokenStore((s) => s.tokens);
  /**
   * Figura pacjenta na scenie — adres, którego potrzebuje rzut na leczenie.
   * Szukanie stoi tutaj, a nie w `TreatInjury`, odkąd formularz obsługuje też
   * figury bez karty: pacjentem jest żeton, a karta wie tylko, który to jej.
   */
  const patientToken = useMemo(
    () => Object.values(tokens).find((token) => token.characterId === characterId) ?? null,
    [tokens, characterId],
  );
  /**
   * Rana i tryb, w którym otwarto przy niej formularz; naraz tylko jeden.
   * Klucz jest parą, bo Łatanie i Leczenie tej samej rany to dwa różne zdania
   * z tabeli i dwa różne rzuty.
   */
  const [treating, setTreating] = useState<{ id: string; mode: CpredCareMode } | null>(null);
  function write(criticalInjuries: CpredCriticalInjuryRow[]) {
    saveData({ criticalInjuries }, 'criticalInjuries');
  }

  return (
    <div className="cp-panel cp-injuries">
      <div className="cp-bar">Krytyczne Urazy</div>
      {data.criticalInjuries.length === 0 ? (
        <div className="cp-field cp-injuries-empty">bez ran krytycznych</div>
      ) : (
        <ul className="injury-list">
          {data.criticalInjuries.map((injury, index) => (
            <InjuryRow
              key={`${injury.id}-${index}`}
              injury={injury}
              characterId={characterId}
              patientToken={patientToken}
              mode={treating?.id === injury.id ? treating.mode : null}
              setMode={(mode) => setTreating(mode && { id: injury.id, mode })}
              onLift={() =>
                write(data.criticalInjuries.map((row, i) => (i === index ? stripPatch(row) : row)))
              }
              onRemove={() => write(data.criticalInjuries.filter((_, i) => i !== index))}
            />
          ))}
        </ul>
      )}
      {isGm && <AssignInjury characterId={characterId} injuries={data.criticalInjuries} />}
    </div>
  );
}
