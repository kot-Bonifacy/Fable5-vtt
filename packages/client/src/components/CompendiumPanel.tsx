import { useMemo, useState } from 'react';
import type { CompendiumEntry, CyberwareEntry, ShopTier } from '@vtt/shared';
import {
  CPRED_NO_WEAPON_TRAITS,
  cpredEntryStat,
  cpredSortCatalog,
  isWeaponEntry,
  cyberwareFitsSpot,
  cyberwareSpotLabel,
  ROLE_GM,
  SHOP_TIER_LABELS,
  entryPrice,
  shopTierOf,
  shopTierRefusalText,
} from '@vtt/shared';
import {
  NO_CHROME_FILTERS,
  chromeFiltersActive,
  matchesChromeCatalogFilter,
  spotBlockedMinTier,
} from '../compendium-chrome-ui.js';
import { useAuthStore } from '../stores/authStore.js';
import {
  COMPENDIUM_SHELF_LABELS,
  COMPENDIUM_SHELVES,
  countByCategory,
  shelfOf,
  shopTierContextOf,
  useCompendiumStore,
  visibleEntries,
} from '../stores/compendiumStore.js';
import { useHelpStore } from '../stores/helpStore.js';
import { EntryCard } from './compendium/EntryCard.js';
import { InstallTargetBar } from './compendium/InstallTargetBar.js';
import { ShopTierBar } from './compendium/ShopTierBar.js';
import { useBuyTarget } from './compendium/buy-target.js';
import { shortStats } from './compendium/short-stats.js';
import {
  CatalogSortBar,
  ChromeCatalogFilterBar,
  WeaponTraitFilter,
  statLabelOf,
  useWeaponTraitMatch,
} from './CatalogFilters.js';
import { ChromeFitBadge, useChromeFit } from './ChromeFit.js';
import { CompendiumEditor } from './CompendiumEditor.js';
import { EmptyState } from './EmptyState.js';
import {
  ItemIcon,
  WeaponTypeFilter,
  filterWeaponsByType,
  useEntryIcon,
  useTypeRegistry,
} from './ItemIcons.js';
import { VehicleArt, useModelOwners } from './VehicleArt.js';

export { CompendiumEntryInfo } from './compendium/EntryInfo.js';

/**
 * Side-panel tab with the item catalogue (stage 13). Everyone browses the same
 * data — picking gear is a player activity — while adding, editing and
 * deleting the campaign's own entries stays with the GM.
 *
 * A player sees the shelf only up to the shop tier the GM has unlocked
 * (10.10, the GM's call): a crew starting out reads the street catalogue, not
 * the black market. The GM's own entries (story items) and critical injuries
 * stay visible whatever their tier; the GM sees everything.
 *
 * Labels follow the Polish edition: OBR. (damage), OB (armor), LA (rate of
 * fire), PT (difficulty value).
 */
export function CompendiumPanel() {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const category = useCompendiumStore((s) => s.category);
  const query = useCompendiumStore((s) => s.query);
  const selectedId = useCompendiumStore((s) => s.selectedId);
  const editing = useCompendiumStore((s) => s.editing);
  const setCategory = useCompendiumStore((s) => s.setCategory);
  const setQuery = useCompendiumStore((s) => s.setQuery);
  const select = useCompendiumStore((s) => s.select);
  const edit = useCompendiumStore((s) => s.edit);
  // Raw slices only: a selector that derives a new array or object on every
  // render loops React (learned in stage 10, same trap).
  const entriesById = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const tierContext = useMemo(
    () => shopTierContextOf(shopTierOverrides, weaponTypeById),
    [shopTierOverrides, weaponTypeById],
  );
  const shelf = useMemo(
    () =>
      isGm
        ? order
        : order.filter((id) => {
            const entry = entriesById[id];
            return entry !== undefined && onPlayerShelf(entry, tierContext, shopTier);
          }),
    [isGm, order, entriesById, tierContext, shopTier],
  );
  const found = useMemo(
    () => visibleEntries(entriesById, shelf, query, category),
    [entriesById, shelf, query, category],
  );
  // Broń: filtr typem i kolejność typami (24.09), cechy broni i sortowanie
  // każdej kategorii (01.12) — cechy zawężają rządek typów, typ zawęża listę.
  const [weaponType, setWeaponType] = useState<string | null>(null);
  const weaponTraits = useCompendiumStore((s) => s.weaponTraits);
  const setWeaponTraits = useCompendiumStore((s) => s.setWeaponTraits);
  const chromeFilter = useCompendiumStore((s) => s.chromeFilter);
  const setChromeFilter = useCompendiumStore((s) => s.setChromeFilter);
  const sort = useCompendiumStore((s) => s.sort);
  const sortDirection = useCompendiumStore((s) => s.sortDirection);
  const setSort = useCompendiumStore((s) => s.setSort);
  const matchesTraits = useWeaponTraitMatch();
  const typeRegistry = useTypeRegistry();
  // Etap 78b: znaczek i filtr dopasowania chromu mówią o tej samej postaci co karta wpisu.
  const fitTarget = useBuyTarget();
  const chromeFit = useChromeFit(fitTarget?.id ?? '');
  const foundWeapons = useMemo(() => found.filter(isWeaponEntry), [found]);
  const foundCyberware = useMemo(
    () => found.filter((entry): entry is CyberwareEntry => entry.category === 'cyberware'),
    [found],
  );
  const traitWeapons = useMemo(
    () => foundWeapons.filter((weapon) => matchesTraits(weapon, weaponTraits)),
    [foundWeapons, matchesTraits, weaponTraits],
  );
  const statLabel = statLabelOf(category);
  // „OBR. / OB / UC” po przejściu do kategorii bez tej liczby wraca do domyślnej.
  const effectiveSort = sort === 'stat' && statLabel === null ? 'default' : sort;
  // Etap 76c: „+" w oknie sylwetki — tylko wpisy, które pasują do miejsca.
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const clearInstall = useCompendiumStore((s) => s.clearCyberwareInstall);
  const searching = query.trim().length > 0;
  const entries = useMemo(() => {
    const listed: CompendiumEntry[] =
      category === 'weapon'
        ? filterWeaponsByType(traitWeapons, weaponType)
        : installTarget
          ? found.filter(
              (entry) =>
                entry.category === 'cyberware' && cyberwareFitsSpot(entry, installTarget.spot),
            )
          : category === 'cyberware'
            ? foundCyberware.filter((entry) =>
                matchesChromeCatalogFilter(entry, chromeFilter, fitTarget ? chromeFit : undefined),
              )
            : found;
    return cpredSortCatalog(listed, effectiveSort, sortDirection, (entry) => ({
      name: entry.name,
      price: entry.category === 'criticalInjury' ? null : entryPrice(entry),
      tier: entry.category === 'criticalInjury' ? null : shopTierOf(entry, tierContext),
      stat: cpredEntryStat(entry, typeRegistry),
    }));
  }, [
    category,
    found,
    foundCyberware,
    chromeFilter,
    fitTarget,
    chromeFit,
    installTarget,
    traitWeapons,
    weaponType,
    effectiveSort,
    sortDirection,
    tierContext,
    typeRegistry,
  ]);
  const spotMinTier = useMemo(
    () =>
      !isGm && installTarget && !searching && entries.length === 0
        ? spotBlockedMinTier(entriesById, order, installTarget.spot, tierContext, shopTier)
        : null,
    [isGm, installTarget, searching, entries.length, entriesById, order, tierContext, shopTier],
  );
  const entryIcon = useEntryIcon();
  const counts = useMemo(
    () => countByCategory(entriesById, shelf, query),
    [entriesById, shelf, query],
  );
  // Wyszukiwanie działa w otwartej zakładce; pusty wynik wskazuje zakładki,
  // w których fraza jednak coś znalazła (31.10 — latarka szukana w „Broni”).
  const elsewhere = COMPENDIUM_SHELVES.filter((id) => id !== category && counts[id] > 0).sort(
    (a, b) => counts[b] - counts[a],
  );

  const selected = selectedId ? (entriesById[selectedId] ?? null) : null;

  return (
    <section className="compendium-panel">
      <div className="compendium-head">
        <input
          className="compendium-search"
          type="search"
          value={query}
          placeholder="Szukaj przedmiotu…"
          onChange={(event) => setQuery(event.target.value)}
        />
        {isGm ? (
          <button type="button" className="small-button" onClick={() => edit('new')}>
            + Własny wpis
          </button>
        ) : null}
      </div>

      <nav className="compendium-categories">
        {COMPENDIUM_SHELVES.map((id) => (
          <button
            key={id}
            type="button"
            className={`compendium-category ${category === id ? 'compendium-category--active' : ''} ${
              searching && counts[id] === 0 ? 'compendium-category--miss' : ''
            }`}
            // Ponowny klik w otwartą zakładkę zdejmuje filtr (31.10).
            title={category === id ? 'Kliknij ponownie, by pokazać wszystkie kategorie' : undefined}
            onClick={() => setCategory(category === id ? null : id)}
          >
            {COMPENDIUM_SHELF_LABELS[id]} <span className="compendium-count">{counts[id]}</span>
          </button>
        ))}
      </nav>

      <ShopTierBar isGm={isGm} />
      {installTarget ? <InstallTargetBar target={installTarget} onClose={clearInstall} /> : null}

      {category === 'weapon' && !selected ? (
        <>
          <WeaponTraitFilter
            weapons={foundWeapons}
            value={weaponTraits}
            onChange={setWeaponTraits}
          />
          <WeaponTypeFilter weapons={traitWeapons} value={weaponType} onChange={setWeaponType} />
        </>
      ) : null}
      {category === 'cyberware' && !selected && !installTarget ? (
        <ChromeCatalogFilterBar
          entries={foundCyberware}
          value={chromeFilter}
          fitTargetName={fitTarget?.name ?? null}
          fitOf={chromeFit}
          onChange={setChromeFilter}
          onOpenGuide={() => useHelpStore.getState().openTab('chrome')}
        />
      ) : null}
      {!selected && order.length > 0 ? (
        <CatalogSortBar
          sort={effectiveSort}
          direction={sortDirection}
          statLabel={statLabel}
          category={category}
          onChange={setSort}
        />
      ) : null}

      {selected ? (
        <EntryCard entry={selected} isGm={isGm} onBack={() => select(null)} />
      ) : (
        <ul className="compendium-list">
          {entries.length === 0 ? (
            <li>
              {/* Trzy różne pustki, trzy różne odpowiedzi (27f): pusta baza
                  czeka na import, pusta kategoria na wpis, a pusty wynik
                  szukania na skasowanie frazy — nie na zakładanie niczego. */}
              {order.length === 0 ? (
                <EmptyState text="Kompendium jest puste — MG wczytuje je z rozdziałów podręcznika (skrypt importu w narzędziach)." />
              ) : installTarget && spotMinTier !== null ? (
                <EmptyState
                  text={`Cyborgizacje w miejsce „${cyberwareSpotLabel(installTarget.spot)}” wymagają poziomu sklepu ${spotMinTier} (${SHOP_TIER_LABELS[spotMinTier]}) — kampania ma odblokowany ${shopTier} (${SHOP_TIER_LABELS[shopTier]}).`}
                  action={{ label: 'Pokaż wszystkie cyborgizacje', onClick: clearInstall }}
                />
              ) : installTarget && found.length > 0 ? (
                <EmptyState
                  text={`Nic w Kompendium nie pasuje do miejsca „${cyberwareSpotLabel(installTarget.spot)}”.`}
                  action={{ label: 'Pokaż wszystkie cyborgizacje', onClick: clearInstall }}
                />
              ) : category === 'cyberware' &&
                chromeFiltersActive(chromeFilter) &&
                found.length > 0 ? (
                <EmptyState
                  text="Żadna cyborgizacja nie pasuje do zaznaczonych filtrów."
                  action={{
                    label: 'Zdejmij filtry cyborgizacji',
                    onClick: () => setChromeFilter(NO_CHROME_FILTERS),
                  }}
                />
              ) : found.length > 0 ? (
                // Coś jest, tylko cechy albo typ broni to odsiały (01.12).
                <EmptyState
                  text="Żadna broń nie ma naraz zaznaczonych cech i typu."
                  action={{
                    label: 'Zdejmij filtry broni',
                    onClick: () => {
                      setWeaponTraits(CPRED_NO_WEAPON_TRAITS);
                      setWeaponType(null);
                    },
                  }}
                />
              ) : searching && category && elsewhere[0] ? (
                <EmptyState
                  text={`Nic nie pasuje do „${query.trim()}” w kategorii „${COMPENDIUM_SHELF_LABELS[category]}”. Znalezione w: ${elsewhere
                    .map((id) => `${COMPENDIUM_SHELF_LABELS[id]} (${counts[id]})`)
                    .join(', ')}.`}
                  action={{
                    label: `Pokaż: ${COMPENDIUM_SHELF_LABELS[elsewhere[0]]}`,
                    onClick: () => setCategory(elsewhere[0]!),
                  }}
                />
              ) : searching ? (
                <EmptyState
                  text={`Nic nie pasuje do „${query.trim()}” w żadnej kategorii.`}
                  action={{ label: 'Wyczyść szukanie', onClick: () => setQuery('') }}
                />
              ) : (
                <EmptyState
                  text="Ta kategoria jest pusta."
                  {...(isGm
                    ? { action: { label: '+ Własny wpis', onClick: () => edit('new') } }
                    : {})}
                />
              )}
            </li>
          ) : null}
          {entries.map((entry) => {
            const tier = shopTierOf(entry, tierContext);
            // Injuries are not merchandise, so the tier chip would be noise.
            const priced = entry.category !== 'criticalInjury';
            const locked = priced && tier > shopTier;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`compendium-row ${locked ? 'compendium-row--locked' : ''}`}
                  onClick={() => select(entry.id)}
                >
                  <span className="compendium-row-name">
                    {entry.category === 'weapon' ||
                    entry.category === 'ammo' ||
                    entry.category === 'armor' ||
                    entry.category === 'attachment' ||
                    entry.category === 'cyberware' ? (
                      <ItemIcon icon={entryIcon(entry)} />
                    ) : null}
                    {entry.category === 'vehicle' && entry.art ? (
                      <VehicleArt url={entry.art} size="row" />
                    ) : null}
                    {entry.name}
                    {entry.category === 'vehicle' ? <VehicleOwnedTag entryId={entry.id} /> : null}
                    {category === null ? (
                      <span className="compendium-tag">
                        {COMPENDIUM_SHELF_LABELS[shelfOf(entry)]}
                      </span>
                    ) : null}
                    {entry.custom ? <span className="compendium-tag">własny</span> : null}
                    {entry.incomplete ? (
                      <span className="compendium-tag compendium-tag--warn" title="Dane niepełne">
                        ?
                      </span>
                    ) : null}
                    {locked ? (
                      <span
                        className="compendium-tag compendium-tag--tier"
                        title={shopTierRefusalText(tier, shopTier)}
                      >
                        {SHOP_TIER_LABELS[tier]}
                      </span>
                    ) : null}
                    {/* Na prawym końcu pierwszej linii; symbol rysuje CSS
                        (`::after`), więc tekst nazwy wiersza zostaje nazwą
                        wpisu i znaczkami wpisu (etap 78b). */}
                    {entry.category === 'cyberware' && fitTarget ? (
                      <ChromeFitBadge
                        entry={entry}
                        fit={chromeFit(entry)}
                        characterName={fitTarget.name}
                      />
                    ) : null}
                  </span>
                  <span className="compendium-row-meta">{shortStats(entry, weaponTypeById)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {editing ? <CompendiumEditor /> : null}
    </section>
  );
}

/** Is the entry on a player's shelf: unlocked tier, a GM's own entry, or an injury. */
function onPlayerShelf(
  entry: CompendiumEntry,
  context: ReturnType<typeof shopTierContextOf>,
  unlocked: ShopTier,
): boolean {
  if (entry.custom || entry.category === 'criticalInjury') return true;
  return shopTierOf(entry, context) <= unlocked;
}

/** Znaczek „w garażu” przy modelu auta na liście Kompendium (06.11). */
function VehicleOwnedTag({ entryId }: { entryId: string }) {
  const owners = useModelOwners(entryId);
  if (owners.length === 0) return null;
  return (
    <span className="compendium-tag compendium-tag--owned" title={`W garażu: ${owners.join(', ')}`}>
      w garażu
    </span>
  );
}
