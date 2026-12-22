import { useState } from 'react';
import {
  type CpredStatId,
  type CpredCharacterData,
  CPRED_HOUR_S,
  CPRED_STAT_EFFECT_VALUE_MAX,
  describeCpredStatEffect,
  describeCpredStatEffectTimer,
  describeCpredStatEffectValue,
  describeCpredWoundSuspension,
  CPRED_STAT_IDS,
  CPRED_STAT_LABELS,
  ROLE_GM,
} from '@vtt/shared';
import { setStatEffect } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useGameTimeStore } from '../../stores/gameTimeStore.js';

/**
 * Efekty czasowe na Cechach (etap 39) — chipy i formularz MG.
 *
 * Stoi **nad** Krytycznymi Urazami i pod stanem zdrowia, bo odpowiada na to
 * samo pytanie co one („w jakim ona jest stanie"), a nie na „co potrafi".
 * Panelu nie ma wcale, gdy lista jest pusta i patrzy gracz: pusty prostokąt
 * z napisem „bez efektów" na każdej karcie stołu byłby szumem.
 *
 * Odliczanie liczy się z zegara świata trzymanego w `gameTimeStore` — ta sama
 * liczba, którą pokazuje górny pasek. Gracz widzi w pasku dobę i porę dnia
 * (rozstrzygnięcie z 05.09), ale minuta jedzie do klienta i tutaj mówi rzecz
 * uczciwą: ile jeszcze **tego** efektu zostało.
 */
export function StatEffects({
  data,
  characterId,
}: {
  data: CpredCharacterData;
  characterId: string;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const minutes = useGameTimeStore((s) => s.minutes);
  const [stat, setStat] = useState<CpredStatId>('ref');
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState('');
  const [durationS, setDurationS] = useState(String(CPRED_HOUR_S));

  const suspension = data.woundSuspension;
  if (data.statEffects.length === 0 && suspension === null && !isGm) return null;

  function apply() {
    const parsed = parseStatEffectAmount(amount);
    if (!parsed || source.trim().length === 0) return;
    setStatEffect({
      characterId,
      stat,
      source: source.trim(),
      durationS: Number(durationS),
      ...parsed,
    });
    setAmount('');
    setSource('');
  }

  return (
    <div className="cp-panel cp-stat-effects">
      <div className="cp-bar">Efekty czasowe</div>
      {data.statEffects.length === 0 && suspension === null ? (
        <div className="cp-field cp-injuries-empty">bez efektów na Cechach</div>
      ) : (
        <ul className="stat-effect-list">
          {/* Stym (12.09.2026) stoi tu, a nie przy stanie zdrowia: liczy czas tymi
              samymi dwoma zegarami co efekty na Cechach i zdejmuje go ten sam guzik. */}
          {suspension !== null && (
            <li className="cp-field stat-effect-row">
              <span
                className="stat-effect-value stat-effect-value--up"
                title="Kara −2 za Poważnie Rannego nie liczy się do Testów — stan i próg zostają."
              >
                bez kary −2
              </span>
              <span className="stat-effect-source">{suspension.source}</span>
              <span className="stat-effect-timer">
                {describeCpredStatEffectTimer(suspension, { round: null, minutes })}
              </span>
              {isGm && (
                <button
                  type="button"
                  className="cp-mini-button"
                  title="Zdejmij ten efekt"
                  aria-label={`Zdejmij efekt: ${describeCpredWoundSuspension(suspension)}`}
                  onClick={() => setStatEffect({ characterId, effectId: suspension.id })}
                >
                  ⌫
                </button>
              )}
            </li>
          )}
          {data.statEffects.map((effect) => (
            <li key={effect.id} className="cp-field stat-effect-row">
              <span
                className={`stat-effect-value${
                  effect.value < 0 ? ' stat-effect-value--down' : ' stat-effect-value--up'
                }`}
              >
                {describeCpredStatEffectValue(effect)}
              </span>
              <span className="stat-effect-source">{effect.source}</span>
              <span
                className="stat-effect-timer"
                title={
                  effect.rolled
                    ? `Wylosowane raz przy nałożeniu (${effect.rolled}) i zapisane na karcie.`
                    : 'Wpisane przez MG przy nałożeniu.'
                }
              >
                {describeCpredStatEffectTimer(effect, { round: null, minutes })}
              </span>
              {isGm && (
                <button
                  type="button"
                  className="cp-mini-button"
                  title="Zdejmij ten efekt"
                  aria-label={`Zdejmij efekt: ${describeCpredStatEffect(effect)}`}
                  onClick={() => setStatEffect({ characterId, effectId: effect.id })}
                >
                  ⌫
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {isGm && (
        <div className="cp-field stat-effect-form">
          <select
            value={stat}
            onChange={(e) => setStat(e.target.value as CpredStatId)}
            aria-label="Cecha efektu"
          >
            {CPRED_STAT_IDS.map((id) => (
              <option key={id} value={id}>
                {CPRED_STAT_LABELS[id].abbr}
              </option>
            ))}
          </select>
          <input
            className="stat-effect-amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="−2 albo −1k6"
            title="Liczba przesuwa Cechę wprost; notacja („−1k6”) jest rzucana raz, na serwerze, i zapisywana jako liczba."
            aria-label="O ile"
          />
          <input
            className="stat-effect-source-input"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="źródło, np. Nerwosol"
            maxLength={64}
            aria-label="Źródło efektu"
          />
          <select
            value={durationS}
            onChange={(e) => setDurationS(e.target.value)}
            aria-label="Czas trwania"
          >
            {STAT_EFFECT_DURATIONS.map((option) => (
              <option key={option.seconds} value={option.seconds}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={apply}
            disabled={parseStatEffectAmount(amount) === null || source.trim().length === 0}
            title="Nałóż efekt — serwer policzy oba terminy (runda walki i zegar świata)"
          >
            Nałóż
          </button>
        </div>
      )}
    </div>
  );
}

/** Długości, które MG wybiera jednym kliknięciem; godzina jest domyślna (RAW). */
const STAT_EFFECT_DURATIONS: readonly { seconds: number; label: string }[] = [
  { seconds: 60, label: 'na minutę' },
  { seconds: 10 * 60, label: 'na 10 min' },
  { seconds: CPRED_HOUR_S, label: 'na godzinę' },
  { seconds: 6 * CPRED_HOUR_S, label: 'na 6 h' },
  { seconds: 24 * CPRED_HOUR_S, label: 'na dobę' },
];

/**
 * „−2" albo „−1k6" — jedno pole na obie drogi.
 *
 * Dwa pola („ile" i „czym rzucić") kłóciłyby się przy każdym wpisaniu obu,
 * a MG i tak pisze jedno albo drugie. Znak czyta się z przodu napisu i dotyczy
 * obu: „−1k6" ma **obniżyć** Cechę, a rzut jest o wielkości, nie o kierunku.
 */
function parseStatEffectAmount(
  raw: string,
): { value: number } | { formula: string; negative: boolean } | null {
  const text = raw.trim().replace('−', '-');
  if (text.length === 0) return null;
  const negative = text.startsWith('-');
  const body = text.replace(/^[+-]/, '').trim();
  if (body.length === 0) return null;
  if (/^\d+$/.test(body)) {
    const value = Number(body);
    if (value === 0 || value > CPRED_STAT_EFFECT_VALUE_MAX) return null;
    return { value: negative ? -value : value };
  }
  if (!/^\d*[kd]\d+$/i.test(body)) return null;
  return { formula: body, negative };
}
