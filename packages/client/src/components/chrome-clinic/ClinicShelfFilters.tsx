import { CYBERWARE_TYPE_LABELS, type CyberwareType } from '@vtt/shared';
import type { ChromeClinicSort } from '../../chrome-clinic-ui.js';
import type { ShelfFilters } from './clinic-list.js';

const SORT_LABELS: Record<ChromeClinicSort, string> = {
  default: 'Domyślnie (rodzinami)',
  name: 'Nazwa',
  price: 'Cena',
  uc: 'UC',
};

export function ClinicShelfFilters({
  filters: { query, family, hideBlocked, sortBy },
  families,
  onChange,
}: {
  filters: ShelfFilters;
  families: readonly CyberwareType[];
  onChange: (patch: Partial<ShelfFilters>) => void;
}) {
  return (
    <div className="chrome-clinic-filters">
      <div className="chrome-clinic-filters-row">
        <input
          type="search"
          value={query}
          placeholder="Szukaj na półce…"
          aria-label="Szukaj na półce"
          onChange={(event) => onChange({ query: event.target.value })}
        />
        {families.length > 1 && (
          <select
            value={family}
            aria-label="Rodzina"
            onChange={(event) => onChange({ family: event.target.value as CyberwareType | '' })}
          >
            <option value="">Wszystkie rodziny</option>
            {families.map((type) => (
              <option key={type} value={type}>
                {CYBERWARE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="chrome-clinic-filters-row chrome-clinic-filters-sub">
        <label className="chrome-clinic-toggle">
          <input
            type="checkbox"
            checked={hideBlocked}
            onChange={(event) => onChange({ hideBlocked: event.target.checked })}
          />
          Ukryj zablokowane
        </label>
        <label className="chrome-clinic-sort">
          Sortuj:
          <select
            value={sortBy}
            aria-label="Sortuj pozycje"
            onChange={(event) => onChange({ sortBy: event.target.value as ChromeClinicSort })}
          >
            {(Object.keys(SORT_LABELS) as ChromeClinicSort[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
