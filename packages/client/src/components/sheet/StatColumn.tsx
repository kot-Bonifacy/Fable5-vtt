import type { MouseEvent } from 'react';
import {
  type CpredStatId,
  type CpredCharacterData,
  cpredEffectiveStats,
  cpredStatModifierRows,
  CPRED_STAT_IDS,
  CPRED_STAT_LABELS,
  CPRED_STAT_MAX,
  CPRED_STAT_MIN,
  ROLE_GM,
  cyberpsychosisFor,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { NumberStepper } from '../NumberStepper.js';
import type { TabProps } from './tab-props.js';
import { type StartRoll, rollHintFor } from './start-roll.js';

/**
 * Pionowa kolumna cech — kolejność jak na wydruku (INT REF ZW TECH CHA SW SZ
 * RUCH BC EMP), skrót w prawym górnym rogu pola.
 *
 * Dwie cechy mają na karcie dodatkowe małe pole „z": Szczęście (ile puli
 * zostało) i Empatia (ile jej realnie działa po cyborgizacjach). Pierwsze jest
 * do wpisania, drugie liczy się z Człowieczeństwa i dlatego jest tylko do
 * odczytu — inaczej byłaby to druga, kłócąca się kopia tej samej liczby.
 */
export function StatColumn({
  data,
  saveData,
  startRoll,
  mayAsk,
}: TabProps & {
  startRoll: StartRoll;
  mayAsk: boolean;
}) {
  const rollHint = rollHintFor(mayAsk);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const psychosis = cyberpsychosisFor(data.humanityCurrent);
  // Etap 39: to samo małe pole „z", którym Empatia mówi od 23a, ile jej realnie
  // działa — teraz dla każdej Cechy, którą przesunął efekt czasowy. Nowego
  // miejsca na karcie nie ma i mieć nie powinna: gracz szuka tej liczby tam,
  // gdzie stoi Cecha, a nie w drugim panelu obok.
  const effective = cpredEffectiveStats(data);

  function setStat(statId: (typeof CPRED_STAT_IDS)[number], value: number) {
    saveData({ stats: { ...data.stats, [statId]: value } }, `stats.${statId}`);
  }

  return (
    <div className="cp-panel cp-stats">
      {CPRED_STAT_IDS.map((id) => (
        <div key={id} className="cp-field cp-field--notch cp-stat">
          <button
            type="button"
            className="cp-stat-abbr"
            onClick={(e: MouseEvent) => startRoll({ kind: 'stat', statId: id }, e.shiftKey)}
            title={`Rzut: ${CPRED_STAT_LABELS[id].name}${rollHint}`}
          >
            {CPRED_STAT_LABELS[id].abbr}
          </button>
          <NumberStepper
            className="cp-stat-value"
            min={CPRED_STAT_MIN}
            max={CPRED_STAT_MAX}
            value={data.stats[id]}
            // #2 (26.09): Cechę rzuca się w kreatorze raz, a przerzut daje MG —
            // u gracza pole jest do odczytu, jak poziom Umiejętności od 29a.
            readOnly={!isGm}
            {...(isGm ? {} : { title: 'Cechy zmienia MG.' })}
            onChange={(value) => setStat(id, value)}
            label={CPRED_STAT_LABELS[id].name}
          />
          {id === 'luck' && (
            <span className="cp-stat-sub" title="Punkty Szczęścia, które jeszcze zostały">
              <span className="cp-of">z</span>
              {/* 22.10.2026 (decyzja MG): gracz pulę ręką tylko uszczupla —
                  odnawia ją start sesji albo MG; serwer odmawia podniesienia. */}
              <NumberStepper
                min={0}
                max={isGm ? data.stats.luck : data.luckCurrent}
                value={data.luckCurrent}
                onChange={(value) => saveData({ luckCurrent: value }, 'luckCurrent')}
                label="Szczęście: pula bieżąca"
                {...(isGm
                  ? {}
                  : {
                      title:
                        'Pula odnawia się sama na starcie sesji; ręką możesz ją tylko zmniejszyć.',
                    })}
              />
              {isGm && (
                <button
                  type="button"
                  className="cp-mini-button"
                  onClick={() => saveData({ luckCurrent: data.stats.luck }, 'luckCurrent')}
                  title="Odnów pulę Szczęścia (odnawia się też sama na starcie sesji)"
                  aria-label="Odnów pulę Szczęścia"
                  disabled={data.luckCurrent >= data.stats.luck}
                >
                  ↻
                </button>
              )}
            </span>
          )}
          {id !== 'luck' && effective[id] !== data.stats[id] && (
            <span
              className={`cp-stat-sub${
                effective[id] < data.stats[id] ? ' cp-stat-sub--down' : ' cp-stat-sub--up'
              }`}
              title={
                id === 'emp' && effective.emp === psychosis.emp
                  ? 'Empatia użyta w rzutach — wynika z Człowieczeństwa (s. 229)'
                  : statSourcesTitle(data, id)
              }
            >
              <span className="cp-of">z</span>
              <span className="cp-stat-sub-value">{effective[id]}</span>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Dymek małego pola „z” przy Cesze: skąd liczba, którą rzuca kość — wszczepy,
 * efekty czasowe, podłączony egzoszkielet (etap 59a), tymi samymi wierszami,
 * które pokazuje rozbicie rzutu.
 */
function statSourcesTitle(data: CpredCharacterData, id: CpredStatId): string {
  const rows = cpredStatModifierRows(data, id);
  const name = `${CPRED_STAT_LABELS[id].name} użyta w rzutach`;
  if (rows.length === 0) return name;
  const list = rows
    .map((row) => `${row.label} ${row.value > 0 ? '+' : '−'}${Math.abs(row.value)}`)
    .join(', ');
  return `${name}: ${list}`;
}
