import {
  HOUSING_DEFINITIONS,
  HOUSING_OPTIONS,
  cpredHousingAllowed,
  cpredHousingOffers,
  LIFESTYLE_DEFINITIONS,
  LIFESTYLE_LEVELS,
  ROLE_GM,
  SHEET_LINE_MAX_LENGTH,
  formatEddies,
  isHousingOption,
  isLifestyleLevel,
  monthlyCostOf,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked } from '../../stores/combatStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';

/**
 * Styl, Zakwaterowanie, Wynajem i Poziom życia — cztery pola z dołu strony
 * drugiej (etap 27b), spięte z ekonomią z 23b.
 *
 * „Wynajem" jest **tylko do odczytu**: czynsz wynika z wybranego Zakwaterowania
 * (s. 376), a wpisywalna kopia byłaby drugą, kłócącą się liczbą — tak samo jak
 * saldo, którego karta też nie pozwala pisać.
 */
export function LifestyleFields({ data, saveData }: TabProps) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const registry = useCharacterStore((s) => s.registry);
  // 21.10.2026: przeprowadzka i zmiana Poziomu życia czekają na koniec walki.
  const locked = useCombatLocked();
  const lifestyle = data.lifestyle;
  const monthly = lifestyle ? monthlyCostOf(lifestyle) : null;
  // Etap 48a (decyzja MG z 10.10): kwaterunek od Korporacji gracz widzi od
  // rangi Pracy Zespołowej (bieżący zostaje na liście, żeby pole go pokazało),
  // a „— nie rozliczam —” to wybór MG — serwer odmawia tego samego.
  const housingOptions = HOUSING_OPTIONS.filter(
    (option) =>
      isGm || option === lifestyle?.housing || cpredHousingAllowed(option, data, registry),
  );
  const mayStopBilling = isGm || lifestyle === null;
  // Decyzja MG z 16.12: darmowa kwatera firmy sama się nie wybiera, a kto o niej
  // nie wiedział, płacił czynsz kontenera. Podpowiedź z przyciskiem, nie automat.
  const offers = lifestyle ? cpredHousingOffers(lifestyle.housing, data, registry) : [];

  return (
    <>
      <div className="cp-panel cp-lifestyle" data-sheet-panel="lifestyle">
        <div className="cp-field cp-field--notch cp-row cp-span2">
          <span className="cp-label">Styl</span>
          <input
            type="text"
            maxLength={SHEET_LINE_MAX_LENGTH}
            value={data.style}
            placeholder="Jak się nosi — skóra, garnitur, chrom na wierzchu…"
            onChange={(e) => saveData({ style: e.target.value }, 'style')}
            aria-label="Styl"
          />
        </div>
        <div className="cp-field cp-row">
          <span className="cp-label">Zakwaterowanie</span>
          <select
            value={lifestyle?.housing ?? 'street'}
            disabled={!lifestyle || locked}
            aria-label="Zakwaterowanie"
            title={
              locked
                ? COMBAT_LOCKED_HINT
                : lifestyle
                  ? 'Gdzie postać sypia — czynsz schodzi z konta pierwszego dnia miesiąca.'
                  : 'Najpierw wybierz Poziom życia — bez niego ta postać nie jest rozliczana.'
            }
            onChange={(e) => {
              const housing = e.target.value;
              if (!lifestyle || !isHousingOption(housing)) return;
              saveData({ lifestyle: { ...lifestyle, housing } }, 'lifestyle');
            }}
          >
            {housingOptions.map((option) => (
              <option key={option} value={option} title={HOUSING_DEFINITIONS[option].note}>
                {HOUSING_DEFINITIONS[option].label}
              </option>
            ))}
          </select>
        </div>
        <div className="cp-field cp-row" title="Czynsz wynika z Zakwaterowania (s. 376)">
          <span className="cp-label">Wynajem</span>
          <span className="cp-readout">
            {monthly ? `${formatEddies(monthly.rent)} ed / mies.` : '—'}
          </span>
        </div>
        <div className="cp-field cp-row cp-span2">
          <span className="cp-label">Poziom życia</span>
          <select
            value={lifestyle?.level ?? ''}
            disabled={locked}
            title={locked ? COMBAT_LOCKED_HINT : undefined}
            aria-label="Poziom życia"
            onChange={(e) => {
              const level = e.target.value;
              if (!isLifestyleLevel(level)) {
                saveData({ lifestyle: null }, 'lifestyle');
                return;
              }
              saveData(
                { lifestyle: { level, housing: lifestyle?.housing ?? 'street' } },
                'lifestyle',
              );
            }}
          >
            {mayStopBilling && <option value="">— nie rozliczam —</option>}
            {LIFESTYLE_LEVELS.map((level) => (
              <option key={level} value={level} title={LIFESTYLE_DEFINITIONS[level].note}>
                {LIFESTYLE_DEFINITIONS[level].label} —{' '}
                {formatEddies(LIFESTYLE_DEFINITIONS[level].monthly)} ed
              </option>
            ))}
          </select>
        </div>
      </div>
      {lifestyle && offers.length > 0 && (
        <p className="sheet-hint cp-housing-offer" data-testid="housing-offer">
          Firma daje ci kwaterę bez czynszu:{' '}
          {offers.map((option) => (
            <button
              key={option}
              type="button"
              className="cp-add"
              disabled={locked}
              title={locked ? COMBAT_LOCKED_HINT : HOUSING_DEFINITIONS[option].note}
              onClick={() =>
                saveData({ lifestyle: { ...lifestyle, housing: option } }, 'lifestyle')
              }
            >
              Przeprowadź się: {HOUSING_DEFINITIONS[option].label}
            </button>
          ))}
        </p>
      )}
      {monthly ? (
        <p className="sheet-hint">
          Pierwszego dnia miesiąca: {formatEddies(monthly.total)} ed (jedzenie{' '}
          {formatEddies(monthly.lifestyle)} + czynsz {formatEddies(monthly.rent)}). Pobiera je MG
          przyciskiem „Rozlicz miesiąc”.
        </p>
      ) : (
        <p className="sheet-hint">
          Bez Poziomu życia ta postać nie jest rozliczana co miesiąc (tak zostają NPC-e i statyści).
        </p>
      )}
    </>
  );
}
