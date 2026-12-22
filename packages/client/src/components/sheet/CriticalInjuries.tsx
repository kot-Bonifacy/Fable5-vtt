import { useMemo, useState } from 'react';
import {
  type CpredCareMode,
  type CpredCriticalInjuryRow,
  type CriticalInjuryEntry,
  CRITICAL_INJURY_TABLE_LABELS,
  isCriticalInjuryEntry,
  describeCpredTimer,
  ROLE_GM,
  cpredCareOptions,
  cpredTreatmentOptions,
  describeCareOptions,
} from '@vtt/shared';
import { TreatInjury } from '../TreatInjury.js';
import { assignCriticalInjury } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import type { TabProps } from './tab-props.js';

/** Ten sam wiersz rany bez łaty — „minął dzień", efekty wracają. */
function stripPatch(row: CpredCriticalInjuryRow): CpredCriticalInjuryRow {
  const { patched: _patched, ...rest } = row;
  return rest;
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
  const entriesById = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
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
  const [picked, setPicked] = useState('');
  /**
   * Rana i tryb, w którym otwarto przy niej formularz; naraz tylko jeden.
   * Klucz jest parą, bo Łatanie i Leczenie tej samej rany to dwa różne zdania
   * z tabeli i dwa różne rzuty.
   */
  const [treating, setTreating] = useState<{ id: string; mode: CpredCareMode } | null>(null);
  /**
   * Tabela ran do wyboru — obie strony ciała, po numerze 2k6, tak jak drukuje
   * je podręcznik. Rana, którą postać już ma, wypada z listy: serwer i tak jej
   * nie zdubluje, a wybór, który zawsze kończy się odmową, jest gorszy niż brak
   * wyboru.
   */
  const choices = useMemo(() => {
    const taken = new Set(data.criticalInjuries.map((injury) => injury.id));
    return order
      .map((id) => entriesById[id])
      .filter(
        (entry): entry is CriticalInjuryEntry =>
          entry !== undefined && isCriticalInjuryEntry(entry) && !taken.has(entry.id),
      )
      .sort((a, b) => (a.table === b.table ? a.roll - b.roll : a.table.localeCompare(b.table)));
  }, [entriesById, order, data.criticalInjuries]);

  return (
    <div className="cp-panel cp-injuries">
      <div className="cp-bar">Krytyczne Urazy</div>
      {data.criticalInjuries.length === 0 ? (
        <div className="cp-field cp-injuries-empty">bez ran krytycznych</div>
      ) : (
        <ul className="injury-list">
          {data.criticalInjuries.map((injury, index) => (
            <li
              key={`${injury.id}-${index}`}
              className={`cp-field injury-row${injury.patched ? ' injury-row--patched' : ''}`}
            >
              <div className="injury-head">
                <span className="injury-name">{injury.name}</span>
                {/*
                  Etap 15: rana załatana zostaje na karcie — milkną tylko jej
                  skutki, i tylko do końca dnia. Chip mówi kto i czym, a ⌫ obok
                  kończy łatę: dzień mija na stole, nie w zegarze VTT.
                */}
                {injury.patched ? (
                  <span
                    className="injury-patched"
                    title={`Załatane: ${injury.patched.skill} — ${injury.patched.by}. Efekt rany milczy do końca dnia.`}
                  >
                    załatana
                    <button
                      type="button"
                      className="cp-mini-button"
                      title="Minął dzień — łata puszcza, efekt rany wraca"
                      aria-label={`Zdejmij łatę z rany: ${injury.name}`}
                      onClick={() =>
                        saveData(
                          {
                            criticalInjuries: data.criticalInjuries.map((row, i) =>
                              i === index ? stripPatch(row) : row,
                            ),
                          },
                          'criticalInjuries',
                        )
                      }
                    >
                      ⌫
                    </button>
                  </span>
                ) : null}
                {/* Skąd ta rana (naprawa 31.08). Wyrzucona pokazuje wynik,
                    nazwana — chip „nadana": ręka MG, gaz, granat hukowy albo
                    Celowanie w nogę. Zero na miejscu wyniku znaczyło do 31.08
                    dokładnie tyle, co brak wiersza, więc prowieniencja ginęła. */}
                {injury.rolled ? (
                  <span className="injury-roll" title="Wynik 2k6 z tabeli ran krytycznych">
                    2k6 = {injury.rolled}
                  </span>
                ) : injury.assigned ? (
                  <span
                    className="injury-roll"
                    title="Ranę nazwał efekt albo MG — nikt nie rzucał na tabelę"
                  >
                    nadana
                  </span>
                ) : null}
                {/*
              A wound that heals by itself (stage 16h). Worth a badge of its own
              rather than a line in the effect text: „czy to zejdzie samo" is the
              first thing a player asks about a blinded eye, and the answer
              differs depending on whether a fight is running.
            */}
                {injury.timed ? (
                  <span className="injury-roll" title={injury.timed.source}>
                    {describeCpredTimer(injury.timed)}
                  </span>
                ) : null}
                {injury.deathSavePenalty ? (
                  <span className="injury-penalty">
                    +{injury.deathSavePenalty} do Testu Przeżywalności
                  </span>
                ) : null}
                {/*
                  Kara, której VTT nie umie zastosować samo: nie wie, w której
                  ręce jest broń ani czy ten Test wymaga mówienia (s. 187–188).
                  Stoi tu jako osobny chip, a nie w prozie efektu, bo to jedyny
                  sposób, żeby ktokolwiek ją zauważył przed rzutem — samo okno
                  rzutu podaje ją potem do kliknięcia.
                */}
                {injury.conditionalPenalty ? (
                  <span
                    className="injury-penalty"
                    title={`Stosuje MG/gracz: ${injury.conditionalPenalty.condition}`}
                  >
                    {injury.conditionalPenalty.value} · {injury.conditionalPenalty.condition}
                  </span>
                ) : null}
                {injury.headDamageMultiplier ? (
                  <span
                    className="injury-penalty"
                    title="Obrażenia, które przejdą przez pancerz na głowie, mnożą się tym razem"
                  >
                    trafienia w głowę ×{injury.headDamageMultiplier}
                  </span>
                ) : null}
                {/*
                  Etap 30b: droga leczenia z tabeli s. 187 — guzik pojawia się
                  tylko wtedy, gdy zdanie przy ranie da się odczytać na rzut
                  („Nd." nie da się). Kasowanie ✕ obok zostaje: MG nadal musi
                  móc zdjąć ranę bez rzutu, gdy rozstrzygnął ją narracyjnie.
                */}
                {/*
                  Etap 15: „Łatanie niweluje efekt rany do końca dnia" (s. 223).
                  Osobny guzik, nie drugi tryb tego samego — bo to inne zdanie
                  z tabeli, inne PT i zwykle inna Umiejętność. Gaśnie, gdy rana
                  jest już załatana: drugi raz nie ma czego uciszać.
                */}
                {cpredCareOptions(injury, 'quickFix').length > 0 && (
                  <button
                    type="button"
                    className="cp-mini-button"
                    disabled={injury.patched !== undefined}
                    title={
                      injury.patched
                        ? 'Ta rana jest już załatana — jej efekt milczy do końca dnia.'
                        : `Łatanie: ${describeCareOptions(cpredCareOptions(injury, 'quickFix'))}`
                    }
                    aria-label={`Załataj ranę: ${injury.name}`}
                    onClick={() =>
                      setTreating(
                        treating?.id === injury.id && treating.mode === 'quickFix'
                          ? null
                          : { id: injury.id, mode: 'quickFix' },
                      )
                    }
                  >
                    Załataj
                  </button>
                )}
                {cpredTreatmentOptions(injury).length > 0 && (
                  <button
                    type="button"
                    className="cp-mini-button"
                    title={`Leczenie: ${describeCareOptions(cpredTreatmentOptions(injury))}`}
                    aria-label={`Lecz ranę: ${injury.name}`}
                    onClick={() =>
                      setTreating(
                        treating?.id === injury.id && treating.mode === 'treatment'
                          ? null
                          : { id: injury.id, mode: 'treatment' },
                      )
                    }
                  >
                    Lecz
                  </button>
                )}
                <button
                  type="button"
                  className="cp-mini-button cp-mini-button--danger"
                  title="Usuń ranę (wyleczona albo załatana)"
                  aria-label="Usuń ranę (wyleczona albo załatana)"
                  onClick={() =>
                    saveData(
                      { criticalInjuries: data.criticalInjuries.filter((_, i) => i !== index) },
                      'criticalInjuries',
                    )
                  }
                >
                  ✕
                </button>
              </div>
              <p className="injury-effect">{injury.effect}</p>
              {injury.quickFix ? (
                <p className="injury-care" title="Znosi efekt rany do końca dnia — rozstrzyga MG">
                  Łatanie: {injury.quickFix}
                </p>
              ) : null}
              {treating?.id === injury.id &&
                (patientToken ? (
                  <TreatInjury
                    patient={{
                      tokenId: patientToken.id,
                      name: patientToken.name,
                      characterId,
                    }}
                    injury={injury}
                    mode={treating.mode}
                    onClose={() => setTreating(null)}
                  />
                ) : (
                  <p className="injury-care">
                    Ta postać nie stoi na scenie — nie ma kogo opatrzyć.
                  </p>
                ))}
            </li>
          ))}
        </ul>
      )}
      {/*
        Ręczne nadanie rany (sesja naprawcza 22.08). RAW pozwala MG przypisać
        ranę narracyjnie, a do tej pory jedyną drogą na kartę był rzut obrażeń
        z dwiema szóstkami (1/36) albo nietrafiony test amunicji z 16h — więc
        „spadasz z drabiny i łamiesz rękę" nie miało jak się wydarzyć.
      */}
      {isGm && choices.length > 0 && (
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
      )}
    </div>
  );
}
