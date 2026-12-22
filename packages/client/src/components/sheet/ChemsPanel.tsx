import {
  type CpredCharacterData,
  CPRED_DRUGS,
  cpredBladeToxin,
  cpredDrug,
  describeCpredDrugEffect,
  type CpredActiveDose,
  describeCpredStatEffectTimer,
  ROLE_GM,
} from '@vtt/shared';
import { setChems } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useGameTimeStore } from '../../stores/gameTimeStore.js';

/** Skrót skutku dawki na chip — liczby, a gdy ich nie ma, to, co robi. */
function doseValueLabel(dose: CpredActiveDose): { text: string; tone: 'up' | 'down' | 'flat' } {
  if (dose.substanceId === 'pharma.zryw') return { text: 'bez snu', tone: 'up' };
  const drug = cpredDrug(dose.substanceId);
  if (!drug) return { text: '—', tone: 'flat' };
  if (drug.ignoreSeriousWound) return { text: 'bez kary −2', tone: 'up' };
  const text = describeCpredDrugEffect(drug);
  if (!text) return { text: 'halucynacje', tone: 'flat' };
  const values = [...(drug.stats ?? []).map((mod) => mod.value), drug.skills?.value ?? 0];
  const tone = values.every((v) => v >= 0) ? 'up' : values.every((v) => v <= 0) ? 'down' : 'flat';
  return { text, tone };
}

/**
 * Używki i trucizny działające teraz (etap 59b): narkotyki, alkohol, Zryw
 * i trucizna na ostrzach. Liczy czas tym samym zegarem co efekty czasowe obok;
 * MG zdejmuje je guzikiem bez rzutu na uzależnienie (to poprawka, nie koniec
 * działania). Karta dociera wyłącznie do właściciela i MG, więc reszta stołu
 * tego panelu nie widzi nigdy.
 */
export function ChemsPanel({
  data,
  characterId,
}: {
  data: CpredCharacterData;
  characterId: string;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const minutes = useGameTimeStore((s) => s.minutes);
  const { doses, coatings } = data.chems;
  if (doses.length === 0 && coatings.length === 0) return null;
  const clock = { round: null, minutes };

  return (
    <div className="cp-panel cp-stat-effects cp-chems">
      <div className="cp-bar">Używki i trucizny</div>
      <ul className="stat-effect-list">
        {doses.map((dose) => {
          const drug = cpredDrug(dose.substanceId);
          const value = doseValueLabel(dose);
          return (
            <li key={dose.id} className="cp-field stat-effect-row">
              <span
                className={`stat-effect-value${
                  value.tone === 'up'
                    ? ' stat-effect-value--up'
                    : value.tone === 'down'
                      ? ' stat-effect-value--down'
                      : ''
                }`}
                title={drug?.effect ?? 'Doba bez snu (s. 150).'}
              >
                {value.text}
              </span>
              <span
                className="stat-effect-source"
                title={
                  dose.humanityLost
                    ? `Zabrała ${dose.humanityLost} Człowieczeństwa — wraca, jeśli rzut na uzależnienie po końcu działania się uda.`
                    : undefined
                }
              >
                {dose.source}
                {dose.humanityLost ? ` · CZŁ −${dose.humanityLost}` : ''}
              </span>
              <span className="stat-effect-timer">{describeCpredStatEffectTimer(dose, clock)}</span>
              {isGm && (
                <button
                  type="button"
                  className="cp-mini-button"
                  title="Zdejmij tę dawkę — bez rzutu na uzależnienie; Człowieczeństwo Czarnej szprycy wraca"
                  aria-label={`Zdejmij dawkę: ${dose.source}`}
                  onClick={() => setChems({ characterId, removeDoseId: dose.id })}
                >
                  ⌫
                </button>
              )}
            </li>
          );
        })}
        {coatings.map((coating) => {
          const toxin = cpredBladeToxin(coating.toxinId);
          const weapon = data.weapons.find((row) => row.id === coating.weaponRowId);
          return (
            <li key={coating.id} className="cp-field stat-effect-row">
              <span
                className="stat-effect-value stat-effect-value--up"
                title={
                  toxin
                    ? `Trafienie tą bronią to Test Odporności na tortury/narkotyki PT ${toxin.check.dv} zamiast obrażeń; porażka — ${toxin.check.failure.damage} bezpośrednich.`
                    : undefined
                }
              >
                {toxin ? `PT ${toxin.check.dv}` : 'trucizna'}
              </span>
              <span className="stat-effect-source">
                {toxin?.name ?? 'Trucizna'} → {weapon?.name ?? 'broń'}
              </span>
              <span className="stat-effect-timer">
                {describeCpredStatEffectTimer(coating, clock)}
              </span>
              {isGm && (
                <button
                  type="button"
                  className="cp-mini-button"
                  title="Zetrzyj truciznę z ostrza"
                  aria-label={`Zetrzyj truciznę: ${weapon?.name ?? 'broń'}`}
                  onClick={() => setChems({ characterId, removeCoatingId: coating.id })}
                >
                  ⌫
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Uzależnienia od narkotyków z kartą (etap 59c) — pisze je serwer po rzucie,
 * zdejmuje MG (terapia, s. 229: koszt i Test rozlicza stół). Dymek mówi, co
 * kara robi; liczby i tak wchodzą do Cech i rozbicia rzutu.
 */
export function Addictions({
  data,
  characterId,
}: {
  data: CpredCharacterData;
  characterId: string;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const hooked = data.chems.addictions;
  if (hooked.length === 0 && !isGm) return null;
  const free = CPRED_DRUGS.filter((drug) => drug.addiction && !hooked.some((id) => id === drug.id));

  return (
    <div className="cp-field cp-addiction-chips">
      <span className="cp-label">Uzależnienia z kartą</span>
      {hooked.length === 0 && <span className="cp-addiction-none">brak</span>}
      {hooked.map((id) => {
        const drug = cpredDrug(id);
        return (
          <span key={id} className="cp-addiction-chip" title={drug?.addiction?.effect}>
            {drug?.name ?? id}
            {isGm && (
              <button
                type="button"
                className="cp-mini-button"
                title="Terapia (s. 229) — zdejmij uzależnienie; koszt i Test rozlicza stół"
                aria-label={`Zdejmij uzależnienie: ${drug?.name ?? id}`}
                onClick={() => setChems({ characterId, removeAddiction: id })}
              >
                ⌫
              </button>
            )}
          </span>
        );
      })}
      {isGm && free.length > 0 && (
        <select
          value=""
          aria-label="Dopisz uzależnienie"
          title="Dopisz uzależnienie (np. z historii postaci)"
          onChange={(e) => {
            if (e.target.value) setChems({ characterId, addAddiction: e.target.value });
          }}
        >
          <option value="">＋ dopisz…</option>
          {free.map((drug) => (
            <option key={drug.id} value={drug.id}>
              {drug.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
