/**
 * Filtr cech broni i pasek sortowania (zlecenie MG z 01.12.2026) — wspólne
 * dla Kompendium i półki sklepu. Logika (`cpredWeaponTraits`,
 * `cpredSortCatalog`) mieszka w `shared`; tu jest tylko rysowanie.
 */

import { useMemo } from 'react';
import type {
  CpredCatalogSort,
  CpredSortDirection,
  CpredWeaponTraitFilter,
  CpredWeaponTraits,
  WeaponEntry,
} from '@vtt/shared';
import {
  CPRED_CATALOG_SORTS,
  CPRED_CATALOG_SORT_LABELS,
  CPRED_NO_WEAPON_TRAITS,
  cpredDefaultSortDirection,
  cpredMatchesWeaponTraits,
  cpredWeaponTraits,
  cpredWeaponTraitsActive,
} from '@vtt/shared';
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
 * Pasek „Sortuj”: klik wybiera klucz, drugi klik w ten sam odwraca kierunek.
 * „OBR. / OB” jest tylko tam, gdzie lista ma jedną główną liczbę
 * (`statLabel`), a „Domyślnie” — bez kierunku.
 */
export function CatalogSortBar({
  sort,
  direction,
  statLabel,
  onChange,
}: {
  sort: CpredCatalogSort;
  direction: CpredSortDirection;
  /** Podpis przycisku statystyki („OBR.”, „OB”); `null` — bez niego. */
  statLabel: string | null;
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
                active ? (direction === 'asc' ? 'desc' : 'asc') : cpredDefaultSortDirection(key),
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
  onChange,
}: {
  sort: CpredCatalogSort;
  direction: CpredSortDirection;
  statLabel: string | null;
  onChange: (sort: CpredCatalogSort, direction: CpredSortDirection) => void;
}) {
  const options: { value: string; label: string }[] = [{ value: 'default', label: 'Domyślnie' }];
  for (const key of CPRED_CATALOG_SORTS) {
    if (key === 'default' || (key === 'stat' && statLabel === null)) continue;
    const label = key === 'stat' ? (statLabel ?? '') : CPRED_CATALOG_SORT_LABELS[key];
    const [up, down] = SORT_DIRECTION_WORDS[key];
    const first = cpredDefaultSortDirection(key);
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
