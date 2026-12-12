/**
 * Filtr cech broni i pasek sortowania (zlecenie MG z 01.12.2026) — wspólne
 * dla Kompendium i półki sklepu. Logika (`cpredWeaponTraits`,
 * `cpredSortCatalog`) mieszka w `shared`; tu jest tylko rysowanie.
 */

import { useMemo } from 'react';
import type {
  CompendiumEntry,
  CpredCatalogSort,
  CpredChromeFit,
  CpredSortDirection,
  CpredWeaponTraitFilter,
  CpredWeaponTraits,
  CyberwareEntry,
  CyberwareType,
  WeaponEntry,
} from '@vtt/shared';
import {
  CPRED_CATALOG_SORTS,
  CPRED_CATALOG_SORT_LABELS,
  CPRED_NO_WEAPON_TRAITS,
  CYBERWARE_TYPES,
  CYBERWARE_TYPE_LABELS,
  cpredDefaultSortDirection,
  cpredMatchesWeaponTraits,
  cpredWeaponTraits,
  cpredWeaponTraitsActive,
} from '@vtt/shared';
import {
  NO_CHROME_FILTERS,
  chromeFiltersActive,
  matchesChromeCatalogFilter,
  type ChromeCatalogFilter,
} from '../compendium-chrome-ui.js';
import { useTypeRegistry } from './ItemIcons.js';

/** Cechy broni z typami z magazynu kompendium. */
export function useWeaponTraitsOf(): (weapon: WeaponEntry) => CpredWeaponTraits {
  const registry = useTypeRegistry();
  return useMemo(() => (weapon: WeaponEntry) => cpredWeaponTraits(weapon, registry), [registry]);
}

/** Broń pasująca do zaznaczonych cech (kopia, kolejność bez zmian). */
export function useWeaponTraitMatch(): (
  weapon: WeaponEntry,
  filter: CpredWeaponTraitFilter,
) => boolean {
  const traitsOf = useWeaponTraitsOf();
  return useMemo(
    () => (weapon: WeaponEntry, filter: CpredWeaponTraitFilter) =>
      !cpredWeaponTraitsActive(filter) || cpredMatchesWeaponTraits(traitsOf(weapon), filter),
    [traitsOf],
  );
}

interface TraitChip {
  key: string;
  label: string;
  title: string;
  /** Filtr po kliknięciu (włączenie albo zdjęcie tej cechy). */
  toggled: (filter: CpredWeaponTraitFilter) => CpredWeaponTraitFilter;
  /** Filtr z tą cechą włączoną — do liczenia „ile zobaczysz po kliknięciu”. */
  applied: (filter: CpredWeaponTraitFilter) => CpredWeaponTraitFilter;
  active: (filter: CpredWeaponTraitFilter) => boolean;
}

function exclusive<K extends 'hands' | 'reach'>(
  field: K,
  value: NonNullable<CpredWeaponTraitFilter[K]>,
  label: string,
  title: string,
): TraitChip {
  return {
    key: `${field}-${value}`,
    label,
    title,
    active: (f) => f[field] === value,
    applied: (f) => ({ ...f, [field]: value }),
    toggled: (f) => ({ ...f, [field]: f[field] === value ? null : value }),
  };
}

const TRAIT_CHIPS: readonly TraitChip[] = [
  exclusive('hands', 1, 'Jednoręczna', 'Broń trzymana jedną ręką'),
  exclusive('hands', 2, 'Dwuręczna', 'Broń wymagająca obu rąk'),
  exclusive('reach', 'ranged', 'Dystansowa', 'Strzelecka i miotana'),
  exclusive('reach', 'melee', 'Wręcz', 'Broń biała, bijatyka i sztuki walki'),
  {
    key: 'concealable',
    label: 'Do ukrycia',
    title: 'Da się schować pod ubraniem',
    active: (f) => f.concealable,
    applied: (f) => ({ ...f, concealable: true }),
    toggled: (f) => ({ ...f, concealable: !f.concealable }),
  },
];

/**
 * Rząd cech nad listą broni. Pary (jedno- / dwuręczna, dystansowa / wręcz)
 * wykluczają się, drugi klik zdejmuje cechę. Licznik mówi, ile broni zostanie
 * po kliknięciu — przy pozostałych zaznaczonych cechach.
 */
export function WeaponTraitFilter({
  weapons,
  value,
  onChange,
}: {
  weapons: readonly WeaponEntry[];
  value: CpredWeaponTraitFilter;
  onChange: (filter: CpredWeaponTraitFilter) => void;
}) {
  const traitsOf = useWeaponTraitsOf();
  const traits = useMemo(() => weapons.map(traitsOf), [weapons, traitsOf]);
  const counts = useMemo(
    () =>
      TRAIT_CHIPS.map((chip) => {
        const filter = chip.applied(value);
        return traits.filter((t) => cpredMatchesWeaponTraits(t, filter)).length;
      }),
    [traits, value],
  );
  if (weapons.length === 0 && !cpredWeaponTraitsActive(value)) return null;

  return (
    <div className="weapon-type-filter weapon-trait-filter" role="group" aria-label="Cechy broni">
      {TRAIT_CHIPS.map((chip, index) => {
        const active = chip.active(value);
        const count = counts[index] ?? 0;
        return (
          <button
            key={chip.key}
            type="button"
            className={`weapon-type-chip ${active ? 'weapon-type-chip--active' : ''}`}
            aria-pressed={active}
            title={chip.title}
            data-trait={chip.key}
            disabled={!active && count === 0}
            onClick={() => onChange(chip.toggled(value))}
          >
            {chip.label}
            <span className="weapon-type-chip-count">{count}</span>
          </button>
        );
      })}
      {cpredWeaponTraitsActive(value) ? (
        <button
          type="button"
          className="weapon-type-chip catalog-chip-clear"
          title="Zdejmij zaznaczone cechy"
          aria-label="Zdejmij zaznaczone cechy"
          onClick={() => onChange(CPRED_NO_WEAPON_TRAITS)}
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}

/**
 * Kompaktowy pasek filtrów cyborgizacji (etap 84c, decyzja MG z 12.12.2026):
 * `<select>` rodzin w jednym rzędzie z przełącznikami „Podstawy”, „Pasuje do
 * postaci” oraz „? Poradnik” — oszczędza wysokość listy w wąskim panelu bocznym.
 */
export function ChromeCatalogFilterBar({
  entries,
  value,
  fitTargetName,
  fitOf,
  onChange,
  onOpenGuide,
}: {
  entries: readonly CyberwareEntry[];
  value: ChromeCatalogFilter;
  /** Imię postaci, dla której liczone jest dopasowanie (`null` — brak postaci). */
  fitTargetName: string | null;
  fitOf: (entry: CompendiumEntry) => CpredChromeFit | null;
  onChange: (filter: ChromeCatalogFilter) => void;
  onOpenGuide: () => void;
}) {
  const familyCounts = useMemo(() => {
    const baseFilter: ChromeCatalogFilter = { ...value, family: null };
    const matched = entries.filter((entry) => matchesChromeCatalogFilter(entry, baseFilter, fitOf));
    const counts = new Map<CyberwareType, number>();
    for (const entry of matched) {
      if (entry.type) counts.set(entry.type, (counts.get(entry.type) ?? 0) + 1);
    }
    return { total: matched.length, counts };
  }, [entries, value, fitOf]);

  const families = useMemo(
    () =>
      CYBERWARE_TYPES.filter(
        (type) => (familyCounts.counts.get(type) ?? 0) > 0 || value.family === type,
      ),
    [familyCounts, value.family],
  );

  const foundationsCount = useMemo(() => {
    const next: ChromeCatalogFilter = { ...value, foundationsOnly: true };
    return entries.filter((entry) => matchesChromeCatalogFilter(entry, next, fitOf)).length;
  }, [entries, value, fitOf]);

  const fitsCount = useMemo(() => {
    if (!fitTargetName) return 0;
    const next: ChromeCatalogFilter = { ...value, fitsOnly: true };
    return entries.filter((entry) => matchesChromeCatalogFilter(entry, next, fitOf)).length;
  }, [entries, value, fitTargetName, fitOf]);

  return (
    <div
      className="weapon-type-filter chrome-catalog-filters"
      role="group"
      aria-label="Filtry cyborgizacji"
    >
      <select
        className="chrome-family-select"
        value={value.family ?? ''}
        aria-label="Rodzina cyborgizacji"
        onChange={(event) =>
          onChange({
            ...value,
            family: (event.target.value || null) as CyberwareType | null,
          })
        }
      >
        <option value="">Wszystkie rodziny ({familyCounts.total})</option>
        {families.map((type) => (
          <option key={type} value={type}>
            {CYBERWARE_TYPE_LABELS[type]} ({familyCounts.counts.get(type) ?? 0})
          </option>
        ))}
      </select>
      <button
        type="button"
        className={`weapon-type-chip ${value.foundationsOnly ? 'weapon-type-chip--active' : ''}`}
        aria-pressed={value.foundationsOnly}
        data-chrome-filter="foundations"
        title="Pokaż wyłącznie cyborgizacje podstawowe (dające gniazda pod opcje)"
        disabled={!value.foundationsOnly && foundationsCount === 0}
        onClick={() => onChange({ ...value, foundationsOnly: !value.foundationsOnly })}
      >
        Podstawy
        <span className="weapon-type-chip-count">{foundationsCount}</span>
      </button>
      <button
        type="button"
        className={`weapon-type-chip ${value.fitsOnly ? 'weapon-type-chip--active' : ''}`}
        aria-pressed={value.fitsOnly}
        data-chrome-filter="fits"
        title={
          fitTargetName
            ? `Pokaż wyłącznie cyborgizacje pasujące do: ${fitTargetName}`
            : 'Brak wybranej postaci — nie da się sprawdzić dopasowania'
        }
        disabled={!value.fitsOnly && (!fitTargetName || fitsCount === 0)}
        onClick={() => onChange({ ...value, fitsOnly: !value.fitsOnly })}
      >
        Pasuje do postaci
        {fitTargetName ? <span className="weapon-type-chip-count">{fitsCount}</span> : null}
      </button>
      {chromeFiltersActive(value) ? (
        <button
          type="button"
          className="weapon-type-chip catalog-chip-clear"
          title="Zdejmij filtry cyborgizacji"
          aria-label="Zdejmij filtry cyborgizacji"
          onClick={() => onChange(NO_CHROME_FILTERS)}
        >
          ✕
        </button>
      ) : null}
      <button
        type="button"
        className="weapon-type-chip compendium-guide-btn"
        title="Otwórz Poradnik: Cyborgizacja"
        onClick={onOpenGuide}
      >
        ? Poradnik
      </button>
    </div>
  );
}

/**
 * Pasek „Sortuj”: klik wybiera klucz, drugi klik w ten sam odwraca kierunek.
 * „OBR. / OB / UC” jest tylko tam, gdzie lista ma jedną główną liczbę
 * (`statLabel`), a „Domyślnie” — bez kierunku.
 */
export function CatalogSortBar({
  sort,
  direction,
  statLabel,
  category,
  onChange,
}: {
  sort: CpredCatalogSort;
  direction: CpredSortDirection;
  /** Podpis przycisku statystyki („OBR.”, „OB”, „UC”); `null` — bez niego. */
  statLabel: string | null;
  category?: string | null;
  onChange: (sort: CpredCatalogSort, direction: CpredSortDirection) => void;
}) {
  const keys = CPRED_CATALOG_SORTS.filter((key) => key !== 'stat' || statLabel !== null);
  return (
    <div className="weapon-type-filter catalog-sort" role="group" aria-label="Sortowanie">
      <span className="catalog-sort-label">Sortuj:</span>
      {keys.map((key) => {
        const active = key === sort;
        const label = key === 'stat' ? (statLabel ?? '') : CPRED_CATALOG_SORT_LABELS[key];
        const arrow = active && key !== 'default' ? (direction === 'asc' ? ' ↑' : ' ↓') : '';
        return (
          <button
            key={key}
            type="button"
            className={`weapon-type-chip ${active ? 'weapon-type-chip--active' : ''}`}
            aria-pressed={active}
            data-sort={key}
            title={
              active && key !== 'default'
                ? `${direction === 'asc' ? 'Rosnąco' : 'Malejąco'} — kliknij, by odwrócić`
                : undefined
            }
            onClick={() =>
              onChange(
                key,
                active
                  ? direction === 'asc'
                    ? 'desc'
                    : 'asc'
                  : cpredDefaultSortDirection(key, category),
              )
            }
          >
            {label}
            {arrow}
          </button>
        );
      })}
    </div>
  );
}

/** Podpis przycisku statystyki dla kategorii; `null` — kategoria bez niej. */
export function statLabelOf(category: string | null): string | null {
  if (category === 'weapon') return 'OBR.';
  if (category === 'armor') return 'OB';
  if (category === 'cyberware') return 'UC';
  return null;
}

/**
 * Zwarta wersja „Sortuj” — lista rozwijana z kluczem i kierunkiem w jednej
 * pozycji. Dla wąskich miejsc (półka sklepu), gdzie rząd pigułek zjadałby
 * wysokość siatki towaru.
 */
export function CatalogSortSelect({
  sort,
  direction,
  statLabel,
  category,
  onChange,
}: {
  sort: CpredCatalogSort;
  direction: CpredSortDirection;
  statLabel: string | null;
  category?: string | null;
  onChange: (sort: CpredCatalogSort, direction: CpredSortDirection) => void;
}) {
  const options: { value: string; label: string }[] = [{ value: 'default', label: 'Domyślnie' }];
  for (const key of CPRED_CATALOG_SORTS) {
    if (key === 'default' || (key === 'stat' && statLabel === null)) continue;
    const label = key === 'stat' ? (statLabel ?? '') : CPRED_CATALOG_SORT_LABELS[key];
    const [up, down] =
      key === 'stat' && (category === 'cyberware' || statLabel === 'UC')
        ? UC_DIRECTION_WORDS
        : SORT_DIRECTION_WORDS[key];
    const first = cpredDefaultSortDirection(key, category);
    const second: CpredSortDirection = first === 'asc' ? 'desc' : 'asc';
    for (const dir of [first, second]) {
      options.push({ value: `${key}:${dir}`, label: `${label} ${dir === 'asc' ? up : down}` });
    }
  }
  const value = sort === 'default' ? 'default' : `${sort}:${direction}`;
  return (
    <label className="catalog-select">
      <span className="catalog-sort-label">Sortuj:</span>
      <select
        value={value}
        aria-label="Sortowanie"
        onChange={(event) => {
          const [key, dir] = event.target.value.split(':') as [
            CpredCatalogSort,
            CpredSortDirection?,
          ];
          onChange(key, dir ?? 'asc');
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const SORT_DIRECTION_WORDS: Record<CpredCatalogSort, [string, string]> = {
  default: ['', ''],
  name: ['A–Z', 'Z–A'],
  price: ['od najtańszych', 'od najdroższych'],
  tier: ['od ulicy', 'od czarnego rynku'],
  stat: ['od najsłabszych', 'od najmocniejszych'],
};

const UC_DIRECTION_WORDS: [string, string] = ['od najniższej', 'od najwyższej'];
