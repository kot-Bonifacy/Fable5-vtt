/**
 * Kategorie, filtry broni i sortowanie półki sklepu (zlecenie MG z 01.12.2026)
 * — ten sam zestaw co w Kompendium. Wiersz półki to widok ekwipunku; jego
 * cechy (typ broni, ręce, OBR., dostępność) bierze się z wpisu kompendium
 * (`compendiumId`). Wiersz bez wpisu ma tylko kategorię z listy karty i cenę:
 * filtry cech i typu go odsiewają, sortowanie odkłada na koniec.
 */

import { useMemo, useState, type ReactNode } from 'react';
import type {
  CompendiumEntry,
  CpredCatalogSort,
  CpredSortDirection,
  CpredWeaponTraitFilter,
  MerchantShelfRowView,
  WeaponEntry,
} from '@vtt/shared';
import {
  CPRED_NO_WEAPON_TRAITS,
  cpredEntryStat,
  cpredSortCatalog,
  cpredSortWeapons,
  cpredWeaponTypeRank,
  cpredWeaponTraitsActive,
  isWeaponEntry,
  shopTierOf,
} from '@vtt/shared';
import {
  COMPENDIUM_SHELF_LABELS,
  COMPENDIUM_SHELVES,
  shelfOf,
  shopTierContextOf,
  useCompendiumStore,
  type CompendiumShelf,
} from '../../stores/compendiumStore.js';
import {
  CatalogSortSelect,
  WeaponTraitFilter,
  statLabelOf,
  useWeaponTraitMatch,
} from '../CatalogFilters.js';
import { useTypeRegistry } from '../ItemIcons.js';

const LIST_SHELF: Record<MerchantShelfRowView['list'], CompendiumShelf> = {
  weapons: 'weapon',
  armor: 'armor',
  gear: 'gear',
};

interface ShelfItem {
  row: MerchantShelfRowView;
  entry: CompendiumEntry | undefined;
  shelf: CompendiumShelf;
}

export interface ShelfFilterResult {
  /** Wiersze po kategorii, filtrach i sortowaniu. */
  rows: MerchantShelfRowView[];
  /** Czy coś odsiewa wiersze (pusty wynik to wtedy „nic nie pasuje”). */
  narrowed: boolean;
  /** Rządki nad siatką: kategorie, cechy i typy broni, sortowanie. */
  bar: ReactNode;
}

export function useShelfFilters(shelf: readonly MerchantShelfRowView[]): ShelfFilterResult {
  const entries = useCompendiumStore((s) => s.entries);
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const tierContext = useMemo(
    () => shopTierContextOf(shopTierOverrides, weaponTypeById),
    [shopTierOverrides, weaponTypeById],
  );
  const registry = useTypeRegistry();
  const matchesTraits = useWeaponTraitMatch();

  const [pickedCategory, setCategory] = useState<CompendiumShelf | null>(null);
  const [weaponType, setWeaponType] = useState<string | null>(null);
  const [traits, setTraits] = useState<CpredWeaponTraitFilter>(CPRED_NO_WEAPON_TRAITS);
  const [sort, setSort] = useState<CpredCatalogSort>('default');
  const [direction, setDirection] = useState<CpredSortDirection>('asc');

  const items = useMemo<ShelfItem[]>(
    () =>
      shelf.map((row) => {
        const entry = row.compendiumId ? entries[row.compendiumId] : undefined;
        return { row, entry, shelf: entry ? shelfOf(entry) : LIST_SHELF[row.list] };
      }),
    [shelf, entries],
  );

  const counts = useMemo(() => {
    const byShelf = new Map<CompendiumShelf, number>();
    for (const item of items) byShelf.set(item.shelf, (byShelf.get(item.shelf) ?? 0) + 1);
    return byShelf;
  }, [items]);
  const present = COMPENDIUM_SHELVES.filter((id) => (counts.get(id) ?? 0) > 0);
  // Kategoria, której na tej półce nie ma (inny sklep, wykupione), nie zostawia
  // pustej siatki — półka wraca do „Wszystko”.
  const category = pickedCategory !== null && counts.has(pickedCategory) ? pickedCategory : null;
  const weaponsShelf = category === 'weapon';

  const inCategory = useMemo(
    () => (category === null ? items : items.filter((item) => item.shelf === category)),
    [items, category],
  );
  const categoryWeapons = useMemo(
    () =>
      weaponsShelf
        ? inCategory.flatMap((item) =>
            item.entry && isWeaponEntry(item.entry) ? [item.entry] : [],
          )
        : [],
    [weaponsShelf, inCategory],
  );
  const traitsOn = weaponsShelf && cpredWeaponTraitsActive(traits);
  const traitItems = useMemo(
    () =>
      traitsOn
        ? inCategory.filter(
            (item) => item.entry && isWeaponEntry(item.entry) && matchesTraits(item.entry, traits),
          )
        : inCategory,
    [traitsOn, inCategory, matchesTraits, traits],
  );
  const traitWeapons = useMemo(
    () =>
      traitsOn
        ? traitItems.flatMap((item) =>
            item.entry && isWeaponEntry(item.entry) ? [item.entry] : [],
          )
        : categoryWeapons,
    [traitsOn, traitItems, categoryWeapons],
  );
  const typeOn = weaponsShelf && weaponType !== null;

  const statLabel = statLabelOf(category);
  const effectiveSort = sort === 'stat' && statLabel === null ? 'default' : sort;

  const rows = useMemo(() => {
    let listed = typeOn
      ? traitItems.filter(
          (item) =>
            item.entry &&
            isWeaponEntry(item.entry) &&
            (item.entry.weaponTypeId ?? '') === weaponType,
        )
      : traitItems;
    // Domyślna kolejność broni — typami, jak w Kompendium; reszta jak z karty.
    if (weaponsShelf && effectiveSort === 'default') {
      listed = cpredSortWeapons(
        listed.map((item) => ({
          item,
          name: item.row.name,
          weaponTypeId: item.entry && isWeaponEntry(item.entry) ? item.entry.weaponTypeId : null,
        })),
      ).map((wrapped) => wrapped.item);
    }
    return cpredSortCatalog(listed, effectiveSort, direction, (item) => ({
      name: item.row.name,
      price: item.row.price,
      tier: item.entry ? shopTierOf(item.entry, tierContext) : null,
      stat: item.entry ? cpredEntryStat(item.entry, registry) : null,
    })).map((item) => item.row);
  }, [
    typeOn,
    traitItems,
    weaponType,
    weaponsShelf,
    effectiveSort,
    direction,
    tierContext,
    registry,
  ]);

  const bar = (
    <div className="trade-shelf-filters">
      {present.length >= 2 && (
        <div className="weapon-type-filter" role="group" aria-label="Kategorie półki">
          <button
            type="button"
            className={`weapon-type-chip ${category === null ? 'weapon-type-chip--active' : ''}`}
            aria-pressed={category === null}
            onClick={() => setCategory(null)}
          >
            Wszystko <span className="weapon-type-chip-count">{items.length}</span>
          </button>
          {present.map((id) => {
            const active = id === category;
            return (
              <button
                key={id}
                type="button"
                className={`weapon-type-chip ${active ? 'weapon-type-chip--active' : ''}`}
                aria-pressed={active}
                data-shelf={id}
                onClick={() => setCategory(active ? null : id)}
              >
                {COMPENDIUM_SHELF_LABELS[id]}{' '}
                <span className="weapon-type-chip-count">{counts.get(id)}</span>
              </button>
            );
          })}
        </div>
      )}
      {weaponsShelf && (
        <WeaponTraitFilter weapons={categoryWeapons} value={traits} onChange={setTraits} />
      )}
      {/* Typ i kolejność listami rozwijanymi — rządki pigułek z Kompendium
          zjadały wysokość siatki towaru (oględziny 01.12). */}
      <div className="catalog-select-row">
        {weaponsShelf && (
          <WeaponTypeSelect weapons={traitWeapons} value={weaponType} onChange={setWeaponType} />
        )}
        {shelf.length >= 2 && (
          <CatalogSortSelect
            sort={effectiveSort}
            direction={direction}
            statLabel={statLabel}
            category={category}
            onChange={(nextSort, nextDirection) => {
              setSort(nextSort);
              setDirection(nextDirection);
            }}
          />
        )}
      </div>
    </div>
  );

  return { rows, narrowed: category !== null || traitsOn || typeOn, bar };
}

/** Typ broni z półki listą rozwijaną; typ wybrany zostaje na liście choćby z zerem. */
function WeaponTypeSelect({
  weapons,
  value,
  onChange,
}: {
  weapons: readonly WeaponEntry[];
  value: string | null;
  onChange: (typeId: string | null) => void;
}) {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const options = useMemo(() => {
    const byType = new Map<string, number>();
    for (const weapon of weapons) {
      const typeId = weapon.weaponTypeId ?? '';
      byType.set(typeId, (byType.get(typeId) ?? 0) + 1);
    }
    if (value !== null && !byType.has(value)) byType.set(value, 0);
    const labelOf = (typeId: string) =>
      typeId ? (weaponTypeById[typeId]?.name ?? typeId) : 'Bez typu';
    return [...byType.entries()]
      .map(([typeId, count]) => ({ typeId, count, label: labelOf(typeId) }))
      .sort(
        (a, b) =>
          cpredWeaponTypeRank(a.typeId || null) - cpredWeaponTypeRank(b.typeId || null) ||
          a.label.localeCompare(b.label, 'pl'),
      );
  }, [weapons, value, weaponTypeById]);
  if (options.length < 2 && value === null) return null;
  return (
    <label className="catalog-select">
      <span className="catalog-sort-label">Typ:</span>
      <select
        value={value ?? '*'}
        aria-label="Typ broni"
        onChange={(event) => onChange(event.target.value === '*' ? null : event.target.value)}
      >
        <option value="*">Wszystkie ({weapons.length})</option>
        {options.map((option) => (
          <option key={option.typeId || 'untyped'} value={option.typeId}>
            {option.label} ({option.count})
          </option>
        ))}
      </select>
    </label>
  );
}
