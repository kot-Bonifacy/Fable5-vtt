import { useMemo, useState, type ReactNode } from 'react';
import type {
  CompendiumEntry,
  CyberwareEntry,
  CyberwareSurgeon,
  CpredVehicleUpgradeRepeat,
  ShopTier,
  VehicleUpgradeEntry,
  WeaponTypeDefinition,
} from '@vtt/shared';
import {
  CPRED_CHROME_BLOCK_MESSAGES,
  cpredChromeBuiltInFor,
  cpredChromeLabourPrice,
  cpredDescribeCyberwareMechanics,
  cpredRowWeapon,
  cpredIsSkillChip,
  cyberwarePlayerPlugsIn,
  cpredChromeExtraRequirements,
  cpredChromeRequirementText,
  cpredHaggleDiscountAt,
  CPRED_MARTIAL_ARTS_ENTRY_ID,
  CPRED_NO_WEAPON_TRAITS,
  cpredEntryStat,
  cpredSortCatalog,
  cpredIsBareHandsEntry,
  isWeaponEntry,
  isAnimalEntry,
  CREATURE_SPECIES_LABELS,
  NET_DEFENSE_KIND_LABELS,
  describeNetDefenseEffects,
  netDefenseActs,
  NET_PROGRAM_CLASS_LABELS,
  NET_PROGRAM_TARGET_LABELS,
  describeNetProgramEffects,
  netProgramSlots,
  armorFitsHeadAndBody,
  armorWornOnLabel,
  cpredBladeToxinOfRow,
  cpredDrugOfRow,
  CPRED_RANGE_BANDS,
  CPRED_AMMO_PATTERN_LABELS,
  CYBERWARE_INSTALL_COST,
  cpredHaggledPrice,
  cpredGearRowOfEntry,
  isAmmoEntry,
  toAmmoProfile,
  CPRED_AMMO_PACK_SIZE,
  CPRED_AMMO_PACKS_MAX,
  cpredCalibreKey,
  cpredCalibreOptions,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_SURGEON_SKILL_DEFAULT,
  CYBERWARE_SURGEON_SKILL_MAX,
  CYBERWARE_TYPE_LABELS,
  cpredMedicineSkillLevel,
  cyberwareAllowsSelfInstall,
  cyberwareFitsSpot,
  cyberwareSpotBodySlot,
  cyberwareSpotLabel,
  criticalInjuryNames,
  describeAmmoFailure,
  CRITICAL_INJURY_TABLE_LABELS,
  CPRED_VEHICLE_KIND_LABELS,
  ROLE_GM,
  SHOP_TIERS,
  SHOP_TIER_LABELS,
  SHOP_TIER_NOTES,
  WEAPON_QUALITY_LABELS,
  entryPrice,
  formatCost,
  formatEddies,
  formatPurchasePrice,
  rangeBandLabel,
  resolveWeapon,
  shopTierOf,
  shopTierRefusalText,
  cpredVehicleForSale,
  cpredVehicleUpgrade,
  cpredVehicleModelDetail,
  shopTierVerdict,
} from '@vtt/shared';
import {
  deleteCompendiumEntry,
  economyErrorText,
  sendCyberwareAction,
  setShopEntryTier,
  setCatalogShopping,
  setShopTier,
} from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useHelpStore } from '../stores/helpStore.js';
import { VehicleOffer } from './VehicleOffer.js';
import { AnimalOffer } from './AnimalOffer.js';
import { VehicleArt, useModelOwners } from './VehicleArt.js';
import { CompendiumUpgradeBuy } from './VehicleWorkshop.js';
import { CHIP_IN_COMBAT_HINT, COMBAT_LOCKED_HINT, useCombatLocked } from '../stores/combatStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import {
  COMPENDIUM_SHELF_LABELS,
  COMPENDIUM_SHELVES,
  countByCategory,
  shelfOf,
  shopTierContextOf,
  useCompendiumStore,
  visibleEntries,
  type CyberwareInstallTarget,
} from '../stores/compendiumStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import {
  addCompendiumItemToCharacter,
  addFoundCyberwareToCharacter,
  buyCompendiumItemForCharacter,
  showItemNote,
} from '../compendium-items.js';
import { noteAck, notifyInfo, notifyRefusal } from '../notices.js';
import { CompendiumEditor } from './CompendiumEditor.js';
import { ChromeFitBadge, ChromeFitLine, useChromeFit } from './ChromeFit.js';
import { EmptyState } from './EmptyState.js';
import { ChipSkillPicker, chipSkillsInGear, defaultChipSkill } from './ChipSkillPicker.js';
import { BuiltInPicker, defaultBuiltIn } from './BuiltInPicker.js';
import { formatEd } from './exchange/items.js';
import {
  ItemIcon,
  WeaponTypeFilter,
  filterWeaponsByType,
  useEntryIcon,
  useTypeRegistry,
} from './ItemIcons.js';
import {
  NO_CHROME_FILTERS,
  chromeFiltersActive,
  matchesChromeCatalogFilter,
  shortCyberwareStats,
  slotsWord,
  spotBlockedMinTier,
} from '../compendium-chrome-ui.js';
import {
  CatalogSortBar,
  ChromeCatalogFilterBar,
  WeaponTraitFilter,
  statLabelOf,
  useWeaponTraitMatch,
} from './CatalogFilters.js';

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

/**
 * Dla kogo Kompendium kupuje i liczy dopasowanie chromu: postać z „+” na
 * sylwetce, potem wybrana na karcie wpisu, potem karta na wierzchu (66e pkt 8:
 * MG z otwartą kartą Iskry dał pancerz Kowalowi), na końcu pierwsza z drużyny.
 * Lista i karta wpisu pytają tu obie, więc znaczek ✓/⚠ na liście i linia
 * werdyktu na karcie nie rozjadą się (etap 78b).
 */
function useBuyTarget(): { id: string; name: string } | null {
  const characters = useCharacterStore((s) => s.characters);
  const order = useCharacterStore((s) => s.order);
  const openSheets = useCharacterStore((s) => s.openSheets);
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const buyTargetId = useCompendiumStore((s) => s.buyTargetId);
  // Etap 83c2: karta psa na wierzchu nie jest kupującym — pies nie ma portfela.
  const known = (id: string | undefined) =>
    id !== undefined &&
    id !== '' &&
    order.includes(id) &&
    characters[id] !== undefined &&
    !characters[id].data.creature;
  const id = [
    installTarget?.characterId,
    buyTargetId,
    openSheets.findLast((sheet) => known(sheet)),
    order.find((first) => known(first)),
  ].find(known);
  const character = id ? characters[id] : undefined;
  return character ? { id: character.id, name: character.name } : null;
}

/**
 * „Montaż: Prawa cyberręka — Kruk ✕" (etap 76c). Stoi nad listą i nad kartą
 * wpisu, póki trwa montaż z „+" na karcie postaci; „✕" wraca do zwykłego
 * Kompendium (montaż bez miejsca, jak przed 76c).
 */
function InstallTargetBar({
  target,
  onClose,
}: {
  target: CyberwareInstallTarget;
  onClose: () => void;
}) {
  const name = useCharacterStore((s) => s.characters[target.characterId]?.name ?? 'postać');
  // Etap 77c: gracz tu nie montuje — kupuje do Wyposażenia, wszczepia Medyk.
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
    <div className="compendium-install-target" role="status">
      <span>
        {isGm ? 'Montaż' : 'Pasuje do'}: <strong>{cyberwareSpotLabel(target.spot)}</strong> — {name}
      </span>
      <button
        type="button"
        className="small-button"
        onClick={onClose}
        title={
          isGm
            ? 'Zwykłe Kompendium — wszczep wejdzie bez wskazanego miejsca'
            : 'Zwykłe Kompendium — zdejmij filtr miejsca'
        }
        aria-label="Zakończ montaż w to miejsce"
      >
        ✕
      </button>
    </div>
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

/**
 * The shop's opening hours (stage 25c): a dial for the GM, a sentence for
 * everybody else.
 *
 * It sits here rather than on the „Panel MG" page because this is where the GM
 * is already looking at the catalogue — and because the change goes out over
 * the socket, so a player watching the same list sees it open up mid-sentence.
 */
function ShopTierBar({ isGm }: { isGm: boolean }) {
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const catalogShopping = useCompendiumStore((s) => s.catalogShopping);

  async function move(tier: number) {
    const ack = await setShopTier(tier);
    noteAck('exchange', ack, economyErrorText);
  }

  async function toggleCatalog() {
    const ack = await setCatalogShopping(
      catalogShopping === 'merchants' ? 'everywhere' : 'merchants',
    );
    noteAck('exchange', ack, economyErrorText);
  }

  return (
    <div className="shop-tier">
      <span className="shop-tier-label">
        Sklep: <strong>{SHOP_TIER_LABELS[shopTier]}</strong>
        <span className="shop-tier-note"> {SHOP_TIER_NOTES[shopTier]}</span>
      </span>
      {isGm ? (
        // Etap 46a: jedna dźwignia z dymkiem zamiast sekcji ustawień — tu MG
        // i tak patrzy na katalog, a gracz widzi skutek w tej samej chwili.
        <button
          type="button"
          className={`shop-tier-step shop-tier-catalog${catalogShopping === 'merchants' ? ' shop-tier-step--active' : ''}`}
          title={
            catalogShopping === 'merchants'
              ? 'Zakupy z katalogu: tylko u handlarzy. Gracze nie mają „Kup” w Kompendium. Kliknij, żeby kupowali wszędzie.'
              : 'Zakupy z katalogu: wszędzie. Kliknij, żeby gracze kupowali wyłącznie u handlarzy na mapie i w sklepach zdalnych.'
          }
          onClick={() => void toggleCatalog()}
        >
          {catalogShopping === 'merchants' ? 'Kup: u handlarzy' : 'Kup: wszędzie'}
        </button>
      ) : catalogShopping === 'merchants' ? (
        <span className="shop-tier-note" title="MG ustawił „Zakupy z katalogu: tylko u handlarzy”.">
          Kupujesz u handlarzy
        </span>
      ) : null}
      {isGm ? (
        <span className="shop-tier-steps">
          {SHOP_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              className={`shop-tier-step ${tier === shopTier ? 'shop-tier-step--active' : ''}`}
              title={`${SHOP_TIER_LABELS[tier]} — ${SHOP_TIER_NOTES[tier]}`}
              onClick={() => void move(tier)}
            >
              {tier}
            </button>
          ))}
        </span>
      ) : null}
    </div>
  );
}

/**
 * One-line summary for the list. Weapon damage usually lives on the base type,
 * not on the entry, so it has to be resolved — otherwise every imported weapon
 * would show a dash where its dice belong.
 */
function shortStats(
  entry: CompendiumEntry,
  weaponTypeById: Record<string, WeaponTypeDefinition>,
): string {
  switch (entry.category) {
    case 'weapon': {
      const damage =
        entry.damage ??
        (entry.weaponTypeId ? weaponTypeById[entry.weaponTypeId]?.damage : undefined) ??
        '—';
      return `${damage} · ${formatCost(entry)}`;
    }
    case 'ammo':
      return `${entry.patterns.map((id) => CPRED_AMMO_PATTERN_LABELS[id]).join(', ')} · ${formatCost(
        entry,
      )}`;
    case 'armor':
      return `OB ${entry.sp} · ${formatCost(entry)}`;
    case 'cyberware':
      return shortCyberwareStats(entry);
    case 'criticalInjury':
      return `2k6 = ${entry.roll} · ${CRITICAL_INJURY_TABLE_LABELS[entry.table]}`;
    case 'vehicle':
      return `${CPRED_VEHICLE_KIND_LABELS[entry.vehicleKind]} · PUK ${entry.hp} · Ruch ${entry.move} · ${formatCost(entry)}`;
    case 'vehicleUpgrade':
      return `Moto ${cpredVehicleUpgrade(entry.upgradeId)?.motoLevel ?? '—'} · ${formatCost(entry)}`;
    case 'program':
      return `${entry.blackIce ? 'Czarny LOD' : NET_PROGRAM_CLASS_LABELS[entry.programClass]} · ATK ${entry.atk} / OBR ${entry.def} / REZ ${entry.rez} · ${formatCost(entry)}`;
    case 'netDefense':
      // Wiersz listy niesie skrót; pełne „PT 17 Elektronika i zabezpieczenia ·
      // 5 min" czeka na karcie wpisu, bo tam jest na nie miejsce.
      return entry.defenseKind === 'demon'
        ? `${NET_DEFENSE_KIND_LABELS[entry.defenseKind]} · Interfejs ${entry.interfaceRank ?? 0} · ${formatCost(entry)}`
        : [
            NET_DEFENSE_KIND_LABELS[entry.defenseKind],
            entry.combatValue !== undefined ? `Wartość bojowa ${entry.combatValue}` : '',
            entry.hp !== undefined ? `${entry.hp} PW` : '',
            entry.disableDv !== undefined ? `PT ${entry.disableDv}` : '',
            formatCost(entry),
          ]
            .filter(Boolean)
            .join(' · ');
    default:
      return formatCost(entry);
  }
}

function EntryCard({
  entry,
  isGm,
  onBack,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  onBack: () => void;
}) {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const entriesById = useCompendiumStore((s) => s.entries);
  const characters = useCharacterStore((s) => s.characters);
  const order = useCharacterStore((s) => s.order);
  const edit = useCompendiumStore((s) => s.edit);
  // Etap 46a: „Zakupy z katalogu: tylko u handlarzy” — gracz kupuje przy
  // ladzie. „Zainstaluj” i „Dodaj za darmo” MG działają bez zmian.
  const catalogClosed = useCompendiumStore((s) => s.catalogShopping === 'merchants') && !isGm;
  // 21.10.2026: w walce gracz nie kupuje i nie wszczepia.
  const inCombat = useCombatLocked();
  const setTargetId = useCompendiumStore((s) => s.setBuyTarget);
  const buyTarget = useBuyTarget();
  const [confirming, setConfirming] = useState(false);
  // Etap 78b: „Kup mimo to” czeka na drugie kliknięcie dla **tego** wpisu
  // i **tej** postaci — przejście do innego wpisu (karta zostaje tym samym
  // komponentem) albo zmiana postaci rozbraja go bez efektu.
  const [armedFor, setArmedFor] = useState<string | null>(null);
  // Kto operuje (s. 226). Puste to u MG „Bez Testu montażu", a u gracza
  // „jeszcze nie wybrano" — od 24.10 gracz wszczepia tylko z Testem.
  const [surgeonId, setSurgeonId] = useState('');
  const [ripperdocSkill, setRipperdocSkill] = useState(CYBERWARE_SURGEON_SKILL_DEFAULT);

  const resolved = useMemo(
    () =>
      entry.category === 'weapon'
        ? resolveWeapon(entry, { weaponTypeById: new Map(Object.entries(weaponTypeById)) })
        : null,
    [entry, weaponTypeById],
  );

  // Etap 83c2: pies nie kupuje (nie ma portfela) — nie stoi na liście „dla kogo”.
  const targets = order
    .map((id) => characters[id])
    .filter((c): c is NonNullable<typeof c> => c !== undefined && !c.data.creature);
  // Etap 76c: montaż z „+" ma postać i miejsce z góry — wybór postaci znika.
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const spotTarget =
    installTarget &&
    entry.category === 'cyberware' &&
    targets.some((c) => c.id === installTarget.characterId) &&
    cyberwareFitsSpot(entry, installTarget.spot)
      ? installTarget
      : null;
  const bodySlot = spotTarget ? cyberwareSpotBodySlot(spotTarget.spot) : undefined;
  // Bez wyboru — karta na wierzchu, nie pierwsza postać drużyny (`useBuyTarget`).
  const target = spotTarget?.characterId || buyTarget?.id || '';
  const targetName = characters[target]?.name ?? '';
  const fit = useChromeFit(target)(entry);
  // MG kupuje bez potwierdzenia (decyzja MG 1 z 04.12); gracz — tylko przy
  // braku podstawy (decyzja 5).
  const confirmBuy = !isGm && fit?.confirm === true;
  const armKey = `${entry.id}|${target}`;
  const armed = confirmBuy && armedFor === armKey;
  // Etap 48c: „Znaleziony — montaż” tylko z wiersza Wyposażenia wybranej postaci.
  const foundInGear =
    entry.category === 'cyberware' &&
    cpredGearRowOfEntry(characters[target]?.data.gear ?? [], entry.id) !== undefined;
  // MG 13.12: sztuka z opłaconym montażem — „Znaleziony — montaż” MG bierze ją pierwszą, za 0 ed.
  const fittingPaid = (characters[target]?.data.gear ?? []).some(
    (row) => row.compendiumId === entry.id && !row.dirty && row.fittingPaid === true,
  );
  // Etap 77b: gracz nie wszczepia chromu z Kompendium — kupuje go do
  // Wyposażenia, a wszczepia Medyk z Chirurgią przy figurze. Wyjątek (decyzja
  // MG z 03.12): czip „Bez operacji” wkłada sam, z Wyposażenia.
  const playerChip = !isGm && entry.category === 'cyberware' && cyberwarePlayerPlugsIn(entry);
  // Etap 79d2 (B8, #95): Czip Umiejętności — Umiejętność przed zapłatą UC.
  const skillChip = entry.category === 'cyberware' && cpredIsSkillChip(entry);
  const gearChips = skillChip
    ? chipSkillsInGear(characters[target]?.data.gear ?? [], entry.id)
    : null;
  const [chipSkillPick, setChipSkillPick] = useState<{ key: string; skillId: string } | null>(null);
  const chipKey = `${entry.id}|${target}`;
  const chipSkill =
    chipSkillPick?.key === chipKey
      ? chipSkillPick.skillId
      : gearChips
        ? defaultChipSkill(gearChips)
        : '';
  const chipSkillMissing = skillChip && !isGm && chipSkill === '';
  // Etap 79e2 (G3a, REK-03): broń albo dek, które wszczep wbudowuje w rękę —
  // obowiązkowe także u MG (decyzja z 05.12), wybór przed montażem.
  const targetData = characters[target]?.data;
  const builtInChoice = useMemo(() => {
    if (!isGm || entry.category !== 'cyberware' || !targetData) return null;
    const types = new Map(Object.entries(weaponTypeById));
    const entryOf = (id: string) => entriesById[id];
    return cpredChromeBuiltInFor(targetData, entry, {
      entryOf,
      resolveWeaponRow: (row) => {
        const weaponEntry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
        return weaponEntry?.category === 'weapon'
          ? cpredRowWeapon(resolveWeapon(weaponEntry, { weaponTypeById: types }), row)
          : null;
      },
    });
  }, [isGm, entry, targetData, weaponTypeById, entriesById]);
  const [builtInPick, setBuiltInPick] = useState<{ key: string; id: string } | null>(null);
  const builtIn =
    builtInPick?.key === chipKey ? builtInPick.id : defaultBuiltIn(builtInChoice ?? undefined);

  // Stage 23b: a band is a price („50 ed (Drogie)" and „(Drogie)" cost the
  // same), so an entry priced only by its band is still buyable.
  const price = entryPrice(entry);
  const priceLabel = formatPurchasePrice(entry) ?? '—';
  // Etap 30d: dobity targ schodzi z pierwszego zakupu, więc guzik ma wyceniać
  // **ten** zakup. Bez tego pisał cenę z katalogu, a z konta schodziło o 10%
  // mniej — karta ekonomii mówiła prawdę dopiero po fakcie (znalezione przy
  // oględzinach 30d). Warunek `discount > 0` jest ten sam, co na serwerze:
  // cztery z sześciu targów opisują pieniądze, których projekt nie liczy.
  // Etap 71e: targ dobity przy ladzie handlarza działa tylko u niego.
  const discount = cpredHaggleDiscountAt(characters[target]?.data.haggle, null);
  const payable = price === null ? null : cpredHaggledPrice(price, discount);
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const tierContext = useMemo(
    () => shopTierContextOf(shopTierOverrides, weaponTypeById),
    [shopTierOverrides, weaponTypeById],
  );
  const availability = shopTierVerdict(entry, tierContext);
  const tier = availability.tier;
  const locked = tier > shopTier;
  const fitting =
    entry.category === 'cyberware' && entry.install && !fittingPaid
      ? CYBERWARE_INSTALL_COST[entry.install]
      : 0;
  // PT montażu jest **tylko** tam, gdzie podręcznik przewiduje operację: chip
  // w gnieździe („Bez operacji") nie ma czego oblać, więc nie ma też wyboru
  // chirurga.
  const installDv =
    entry.category === 'cyberware' && entry.install ? CYBERWARE_INSTALL_DV[entry.install] : null;
  const registry = useCharacterStore((s) => s.registry);
  // Chirurgia jest Umiejętnością wyłącznie Medyka i wyłącznie ze Specjalizacji,
  // więc lista chirurgów to lista Medyków, którzy wydali na nią punkt.
  const surgeons = targets
    .map((character) => ({
      character,
      surgery: cpredMedicineSkillLevel(character.data, registry, 'medicine.surgery'),
    }))
    .filter((row) => row.surgery > 0);
  // „Nie możesz sam sobie wszczepić cyborgizacji, chyba że…" (s. 226). Serwer
  // i tak odmówi (`SELF_INSTALL`), ale lista nie powinna tego podsuwać —
  // pacjent zostaje na niej wyszarzony, żeby było widać, dlaczego go nie ma.
  const selfInstallBlocked =
    entry.category === 'cyberware' && !cyberwareAllowsSelfInstall(entry.install);
  const surgeonIsPatient = (id: string) => selfInstallBlocked && id === target;

  // 24.10.2026 (decyzja MG): gracz nie wszczepi niczego z PT bez Testu
  // montażu — serwer odpowiada `SURGEON_REQUIRED`, a guziki czekają na chirurga.
  const surgeonMissing =
    !isGm && installDv !== null && (surgeonId === '' || surgeonIsPatient(surgeonId));
  const surgeonMissingHint =
    surgeons.length > 0
      ? `Wybierz, kto operuje — gracz wszczepia tylko z Testem montażu (PT ${installDv}, s. 226).`
      : `Nikt w drużynie nie ma Chirurgii — montaż z Testem (PT ${installDv}, s. 226) zleca MG ripperdokiem.`;

  // Etap 46c: amunicja — kaliber (rodzina z pola „Amunicja” typu broni)
  // i liczba paczek (s. 344: 10 naboi albo 1 granat). Domyślny kaliber to
  // pierwszy, do którego postać ma broń.
  const calibres = useMemo(
    () =>
      isAmmoEntry(entry)
        ? cpredCalibreOptions(toAmmoProfile(entry), Object.values(weaponTypeById))
        : [],
    [entry, weaponTypeById],
  );
  const [calibreTypeId, setCalibreTypeId] = useState('');
  const [packs, setPacks] = useState(1);
  const targetWeapons = characters[target]?.data.weapons;
  const ownCalibre = calibres.find((option) =>
    (targetWeapons ?? []).some(
      (row) => cpredCalibreKey(row.ammoType) === cpredCalibreKey(option.calibre),
    ),
  );
  const calibre =
    calibres.find((option) => option.weaponTypeId === calibreTypeId) ?? ownCalibre ?? calibres[0];
  const ammoChoice = calibre ? { weaponTypeId: calibre.weaponTypeId, packs } : undefined;
  const packSize = calibre ? CPRED_AMMO_PACK_SIZE[calibre.pattern] : 1;
  const ammoPayable = payable === null ? null : payable * (isAmmoEntry(entry) ? packs : 1);
  // Etap 84c (decyzja MG): saldo wybranej postaci i wyszarzenie płatnych przycisków
  // przy braku ed dla obu ról (serwer i tak odmawia `NOT_ENOUGH_EDDIES`, a MG ma „Dodaj za darmo”).
  const targetEddies = characters[target]?.data.eddies ?? null;
  const tooExpensive = ammoPayable !== null && targetEddies !== null && ammoPayable > targetEddies;
  const installTooExpensive = price !== null && targetEddies !== null && price > targetEddies;
  const fittingTooExpensive = targetEddies !== null && fitting > targetEddies;

  async function addToSheet() {
    if (!target) return;
    showItemNote(await addCompendiumItemToCharacter(target, entry, resolved, ammoChoice, bodySlot));
  }

  async function buy() {
    if (!target) return;
    if (confirmBuy && !armed) {
      setArmedFor(armKey);
      return;
    }
    setArmedFor(null);
    showItemNote(await buyCompendiumItemForCharacter(target, entry, undefined, ammoChoice));
  }

  /** Kto operuje, w kształcie, którego oczekuje serwer — albo nikt. */
  function surgeonPayload(): CyberwareSurgeon {
    if (installDv === null || surgeonId === '') return { kind: 'none' };
    if (surgeonId === 'gm') return { kind: 'gm', skill: ripperdocSkill };
    if (surgeonIsPatient(surgeonId)) return { kind: 'none' };
    return { kind: 'character', characterId: surgeonId };
  }

  /** Cyberware never goes through `economy:buy` — the Humanity is rolled. */
  async function install(payment: 'full' | 'installOnly') {
    if (!target) return;
    const surgeon = surgeonPayload();
    // Notka dopiero po odpowiedzi serwera (13.09). Stała tu przed nią, więc
    // odmowa („Nie ma w co tego wszczepić…") zostawiała na karcie „Instaluję…",
    // a czat mówił co innego. Przy odmowie karta mówi teraz to samo co czat.
    const refusal = await sendCyberwareAction({
      characterId: target,
      action: 'install',
      entryId: entry.id,
      payment,
      surgeon,
      ...(bodySlot ? { bodySlot } : {}),
      ...(skillChip && chipSkill ? { skillId: chipSkill } : {}),
      ...(builtInChoice && builtIn ? { builtInRowId: builtIn } : {}),
    });
    if (refusal) {
      notifyRefusal('character', refusal);
      return;
    }
    const money = playerChip
      ? `Wkładasz „${entry.name}” z Wyposażenia.`
      : payment === 'installOnly'
        ? `Montaż „${entry.name}” — ${formatEd(fitting)}.`
        : `Instaluję „${entry.name}” — ${formatEd(price ?? 0)}.`;
    notifyInfo(
      surgeon.kind === 'none'
        ? `${money} Rzut na Utratę Człowieczeństwa idzie na czat.`
        : `${money} Najpierw Test montażu (PT ${installDv}), potem Utrata Człowieczeństwa — obie karty idą na czat.`,
      { topic: 'character' },
    );
  }

  return (
    <div className="compendium-card">
      <div className="compendium-card-head">
        <button type="button" className="small-button" onClick={onBack}>
          ← Lista
        </button>
        <span className="compendium-card-actions">
          {entry.category === 'cyberware' ? (
            <button
              type="button"
              className="small-button"
              title="Otwórz Poradnik: Cyborgizacja"
              onClick={() => useHelpStore.getState().openTab('chrome')}
            >
              ? Poradnik
            </button>
          ) : null}
          {isGm && entry.custom ? (
            <>
              <button type="button" className="small-button" onClick={() => edit(entry.id)}>
                Edytuj
              </button>
              {confirming ? (
                <>
                  <span className="knowledge-flag">Usunąć?</span>
                  <button
                    type="button"
                    className="small-button small-button--danger"
                    onClick={() => void deleteCompendiumEntry(entry.id)}
                  >
                    Tak, usuń
                  </button>
                  <button
                    type="button"
                    className="small-button"
                    onClick={() => setConfirming(false)}
                  >
                    Anuluj
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="small-button small-button--danger"
                  onClick={() => setConfirming(true)}
                >
                  Usuń
                </button>
              )}
            </>
          ) : null}
        </span>
      </div>

      <CompendiumEntryInfo entry={entry} isGm={isGm} />

      {spotTarget ? null : installTarget && entry.category === 'cyberware' ? (
        <p className="compendium-note">
          {isGm
            ? `Ten wpis nie pasuje do miejsca „${cyberwareSpotLabel(installTarget.spot)}” — wejdzie bez wskazanego miejsca.`
            : `Ten wpis nie pasuje do miejsca „${cyberwareSpotLabel(installTarget.spot)}” — kupisz go do Wyposażenia.`}
        </p>
      ) : null}

      {/* Etap 65a: pojazd to nie wiersz karty — klasę z podręcznika i auta
          służb daje MG albo Tabor Rodziny. Etap 67: model na sprzedaż kupuje
          się tu jak każdą rzecz (`vehicle:buy`), a auto ląduje w „Pojazdach”. */}
      {entry.category === 'vehicle' && cpredVehicleForSale(entry) && targets.length > 0 ? (
        <div className="compendium-assign compendium-vehicle-buy">
          <select
            value={target}
            aria-label="Dla kogo auto"
            onChange={(event) => setTargetId(event.target.value)}
          >
            {targets.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
          {targetEddies !== null ? (
            <span className="compendium-wallet" title={`Gotówka na karcie: ${targetName}`}>
              Portfel: <strong>{formatEd(targetEddies)}</strong>
            </span>
          ) : null}
          <ul className="vehicle-offers">
            <VehicleOffer
              characterId={target}
              entryId={entry.id}
              name={entry.name}
              art={entry.art}
              detail={cpredVehicleModelDetail(
                entry,
                entry.classId ? entriesById[entry.classId]?.name : undefined,
              )}
              listed={price ?? 0}
              blockedHint={
                inCombat
                  ? COMBAT_LOCKED_HINT
                  : catalogClosed
                    ? 'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — auto kupisz w salonie (handlarz z kategorią „Pojazdy”).'
                    : locked && !isGm
                      ? shopTierRefusalText(tier, shopTier)
                      : null
              }
            />
          </ul>
        </div>
      ) : isAnimalEntry(entry) && targets.length > 0 ? (
        /* Etap 83c2: pies to osobna karta z figurą, nie wiersz — „Kup” otwiera
           okno „Nowy pies” (imię i charakter), a płaci `animal:buy`. */
        <div className="compendium-assign compendium-vehicle-buy">
          <select
            value={target}
            aria-label="Dla kogo pies"
            onChange={(event) => setTargetId(event.target.value)}
          >
            {targets.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
          {targetEddies !== null ? (
            <span className="compendium-wallet" title={`Gotówka na karcie: ${targetName}`}>
              Portfel: <strong>{formatEd(targetEddies)}</strong>
            </span>
          ) : null}
          <ul className="vehicle-offers">
            <AnimalOffer
              characterId={target}
              entryId={entry.id}
              name={entry.name}
              species={entry.species}
              detail={`${CREATURE_SPECIES_LABELS[entry.species]} · Kły · bez chromu i broni`}
              listed={price ?? 0}
              blockedHint={
                inCombat
                  ? COMBAT_LOCKED_HINT
                  : catalogClosed
                    ? 'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — psa kupisz u hodowcy (handlarz z kategorią „Zwierzęta”).'
                    : locked && !isGm
                      ? shopTierRefusalText(tier, shopTier)
                      : null
              }
            />
          </ul>
        </div>
      ) : entry.category === 'vehicleUpgrade' && targets.length > 0 ? (
        <CompendiumUpgradeBuy
          entry={entry}
          targets={targets}
          target={target}
          onTarget={setTargetId}
          listed={price ?? 0}
          blockedHint={
            inCombat
              ? COMBAT_LOCKED_HINT
              : catalogClosed
                ? 'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — ulepszenie kupisz w warsztacie (handlarz z kategorią „Ulepszenia pojazdów”).'
                : locked && !isGm
                  ? shopTierRefusalText(tier, shopTier)
                  : null
          }
        />
      ) : entry.category === 'vehicle' && entry.art ? (
        <p className="compendium-note">
          Auto służb — nie jest na sprzedaż. Daje je MG w sekcji „Pojazdy” na karcie postaci albo w
          zakładce „Pojazdy”.
        </p>
      ) : entry.category === 'vehicle' ? (
        <p className="compendium-note">
          Klasa z podręcznika — gracz kupuje konkretne modele aut z tej listy (z grafiką). Klasę
          daje MG w sekcji „Pojazdy” na karcie postaci, a Nomada bierze ją wierszem Taboru Rodziny w
          panelu Moto.
        </p>
      ) : null}
      {/* Etap 47b: gołe ręce ma każda karta z urzędu — nie ma czego kupić. */}
      {cpredIsBareHandsEntry(entry.id) ? (
        <p className="compendium-note">
          Każda postać ma to na liście broni z urzędu
          {entry.id === CPRED_MARTIAL_ARTS_ENTRY_ID ? ' — od Umiejętności Sztuki walki 1' : ''}.
        </p>
      ) : null}
      {/* 23.10.2026 (zasada domowa MG): kule, śrut i strzały się nie kończą —
          nabój wybiera się na wierszu broni, nie kupuje. */}
      {isAmmoEntry(entry) && calibres.length === 0 ? (
        <p className="compendium-note">
          Ta amunicja się nie kończy — rodzaj naboju wybierasz na wierszu broni w karcie postaci.
        </p>
      ) : null}
      {/* Etap 78b: czy chrom pasuje do wybranej postaci — przed zapłatą. */}
      {fit && targetName ? (
        <ChromeFitLine fit={fit} characterName={targetName} armed={armed} />
      ) : null}
      {/* Od etapu 46c amunicja to pudełko w wyposażeniu — kupuje się ją
          i dodaje z kalibrem, jak każdą rzecz na kartę (od 23.10 tylko granaty
          i rakiety). Od 48b tak samo Program: ląduje w Wyposażeniu, do deku
          wkłada się go na karcie. */}
      {targets.length > 0 &&
      !(isAmmoEntry(entry) && calibres.length === 0) &&
      !cpredIsBareHandsEntry(entry.id) &&
      entry.category !== 'criticalInjury' &&
      entry.category !== 'netDefense' &&
      entry.category !== 'vehicle' &&
      entry.category !== 'vehicleUpgrade' &&
      entry.category !== 'animal' ? (
        <div className="compendium-assign">
          <select
            value={target}
            disabled={spotTarget !== null}
            title={spotTarget ? 'Montaż z „+” na karcie tej postaci' : undefined}
            onChange={(event) => setTargetId(event.target.value)}
          >
            {targets.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
          {targetEddies !== null ? (
            <span className="compendium-wallet" title={`Gotówka na karcie: ${targetName}`}>
              Portfel: <strong>{formatEd(targetEddies)}</strong>
            </span>
          ) : null}
          {isGm && entry.category === 'cyberware' ? (
            <>
              {/* Test montażu (s. 226). Ripperdoc MG jest osobną pozycją, a nie
                  kartą postaci: przy stole to zdanie w opisie MG, więc jedyne,
                  czego potrzebuje, to liczba, którą doda do kości. */}
              {installDv === null ? null : (
                <>
                  <select
                    value={surgeonIsPatient(surgeonId) ? '' : surgeonId}
                    title={
                      isGm
                        ? `Kto operuje. Bez wyboru montaż wchodzi bez Testu — PT ${installDv} (s. 226).`
                        : surgeonMissingHint
                    }
                    onChange={(event) => setSurgeonId(event.target.value)}
                  >
                    {isGm ? (
                      <option value="">Bez Testu montażu</option>
                    ) : (
                      <option value="" disabled>
                        Kto operuje?
                      </option>
                    )}
                    {isGm ? <option value="gm">Ripperdoc MG — PT {installDv}</option> : null}
                    {surgeons.map((row) =>
                      surgeonIsPatient(row.character.id) ? (
                        <option
                          key={row.character.id}
                          value={row.character.id}
                          disabled
                          title="Poza galerią potrzebny jest ktoś drugi (s. 226)."
                        >
                          {row.character.name} — to pacjent
                        </option>
                      ) : (
                        <option key={row.character.id} value={row.character.id}>
                          {row.character.name} — Chirurgia {row.surgery}
                        </option>
                      ),
                    )}
                  </select>
                  {surgeonId === 'gm' ? (
                    <input
                      type="number"
                      className="compendium-surgeon-skill"
                      min={0}
                      max={CYBERWARE_SURGEON_SKILL_MAX}
                      value={ripperdocSkill}
                      title="TECHNIKA + Chirurgia ripperdoca — serwer dorzuci do tego 1k10."
                      onChange={(event) =>
                        setRipperdocSkill(
                          Math.max(
                            0,
                            Math.min(CYBERWARE_SURGEON_SKILL_MAX, Number(event.target.value) || 0),
                          ),
                        )
                      }
                    />
                  ) : null}
                </>
              )}
              <button
                type="button"
                className="small-button"
                title={
                  inCombat
                    ? COMBAT_LOCKED_HINT
                    : price === null
                      ? 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.'
                      : surgeonMissing
                        ? surgeonMissingHint
                        : installTooExpensive
                          ? `Za mało eurodolców (masz ${formatEd(targetEddies!)})`
                          : `Wszczep ${formatEd(price)} — koszt operacji jest wliczony w cenę (s. 111).`
                }
                disabled={price === null || inCombat || surgeonMissing || installTooExpensive}
                onClick={() => void install('full')}
              >
                Zainstaluj{price === null ? '' : ` — ${formatEd(price)}`}
              </button>
              {/* „Montaż znalezionej cyborgizacji" (s. 375): chrome pulled off
                  a corpse costs the ripperdoc's time and nothing else. Od etapu
                  48c znaleziony wszczep musi leżeć w Wyposażeniu postaci. */}
              <button
                type="button"
                className="small-button"
                title={
                  inCombat
                    ? COMBAT_LOCKED_HINT
                    : foundInGear && surgeonMissing
                      ? surgeonMissingHint
                      : foundInGear && fittingTooExpensive
                        ? `Za mało eurodolców (masz ${formatEd(targetEddies!)})`
                        : foundInGear
                          ? fittingPaid
                            ? 'Wszczep leży w Wyposażeniu z opłaconym montażem — bez dopłaty, a wiersz schodzi z plecaka.'
                            : 'Wszczep leży w Wyposażeniu — płacisz tylko za montaż (s. 375), a wiersz schodzi z plecaka.'
                          : 'Znaleziony wszczep musi leżeć w Wyposażeniu postaci (łup, wymiana albo od MG).'
                }
                disabled={!foundInGear || inCombat || surgeonMissing || fittingTooExpensive}
                onClick={() => void install('installOnly')}
              >
                {fittingPaid
                  ? 'Z Wyposażenia — montaż opłacony'
                  : `Znaleziony — montaż ${formatEd(fitting)}`}
              </button>
            </>
          ) : null}
          {isAmmoEntry(entry) && calibres.length > 0 ? (
            <>
              <select
                value={calibre?.weaponTypeId ?? ''}
                title="Kaliber — do jakiej broni ta amunicja. Pudełko pasuje do każdej broni tej rodziny."
                aria-label="Kaliber"
                onChange={(event) => setCalibreTypeId(event.target.value)}
              >
                {calibres.map((option) => (
                  <option key={option.weaponTypeId} value={option.weaponTypeId}>
                    {option.calibre} — {option.typeNames.join(', ')}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="compendium-ammo-packs"
                min={1}
                max={CPRED_AMMO_PACKS_MAX}
                value={packs}
                title={`Liczba paczek — paczka to ${packSize} szt. (s. 344).`}
                aria-label="Liczba paczek"
                onChange={(event) =>
                  setPacks(
                    Math.max(1, Math.min(CPRED_AMMO_PACKS_MAX, Number(event.target.value) || 1)),
                  )
                }
              />
              <span className="compendium-ammo-pack">× {packSize} szt.</span>
            </>
          ) : null}
          {catalogClosed && entry.category === 'cyberware' ? (
            <span
              className="compendium-note"
              title="MG ustawił „Zakupy z katalogu: tylko u handlarzy” — chrom kupisz na półce Medyka z Chirurgią, z operacją w cenie."
            >
              Kupisz u Medyka
            </span>
          ) : catalogClosed ? (
            <span
              className="compendium-note"
              title="MG ustawił „Zakupy z katalogu: tylko u handlarzy” — podejdź do handlarza albo otwórz sklep z doku w rogu mapy."
            >
              Kupisz u handlarza
            </span>
          ) : (
            <button
              type="button"
              className={`small-button ${armed ? 'small-button--confirm' : ''}`}
              title={
                inCombat
                  ? COMBAT_LOCKED_HINT
                  : price === null
                    ? 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.'
                    : locked && !isGm
                      ? shopTierRefusalText(tier, shopTier)
                      : tooExpensive
                        ? `Za mało eurodolców (masz ${formatEd(targetEddies!)})`
                        : armed
                          ? `Drugie kliknięcie kupuje mimo braku podstawy — ${fit?.message ?? ''}`
                          : `${confirmBuy ? 'Pierwsze kliknięcie pyta o potwierdzenie — nie ma w co tego wszczepić. ' : ''}${
                              discount > 0
                                ? `Cena schodzi z konta postaci: ${priceLabel} − ${discount}% z dobitego targu`
                                : `Cena schodzi z konta postaci: ${priceLabel}`
                            }${entry.category === 'cyberware' ? chromeBuyHint(entry) : ''}`
              }
              // The GM buys through every tier — the dial paces the *table*,
              // and the server exempts the GM for the same reason.
              disabled={price === null || (locked && !isGm) || inCombat || tooExpensive}
              onClick={() => void buy()}
            >
              {armed
                ? 'Kup mimo to'
                : entry.category === 'cyberware'
                  ? 'Kup do Wyposażenia'
                  : 'Kup'}
              {ammoPayable === null ? '' : ` — ${formatEddies(ammoPayable)} ed`}
            </button>
          )}
          {skillChip && target && (isGm || (playerChip && foundInGear)) ? (
            <ChipSkillPicker
              choice={
                isGm || !gearChips
                  ? { recorded: gearChips?.recorded ?? [], blank: true }
                  : gearChips
              }
              value={chipSkill}
              onChange={(skillId) => setChipSkillPick({ key: chipKey, skillId })}
            />
          ) : null}
          {builtInChoice && target ? (
            builtInChoice.options.length > 0 ? (
              <BuiltInPicker
                builtIn={builtInChoice}
                value={builtIn}
                onChange={(id) => setBuiltInPick({ key: chipKey, id })}
              />
            ) : (
              <span className="compendium-note">
                {
                  CPRED_CHROME_BLOCK_MESSAGES[
                    builtInChoice.kind === 'deck'
                      ? 'NO_DECK_TO_BUILD_IN'
                      : builtInChoice.kind === 'melee'
                        ? 'NO_MELEE_TO_BUILD_IN'
                        : 'NO_RANGED_TO_BUILD_IN'
                  ]
                }
              </span>
            )
          ) : null}
          {playerChip && foundInGear ? (
            <button
              type="button"
              className="small-button"
              title={
                inCombat
                  ? CHIP_IN_COMBAT_HINT
                  : chipSkillMissing
                    ? 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą UC.'
                    : 'Czip „Bez operacji” wkładasz sam — wiersz schodzi z Wyposażenia, bez opłaty i bez Testu.'
              }
              disabled={chipSkillMissing}
              onClick={() => void install('installOnly')}
            >
              Włóż z Wyposażenia
            </button>
          ) : null}
          {isGm && entry.category === 'cyberware' ? (
            <button
              type="button"
              className="small-button"
              title="Znaleziony wszczep do Wyposażenia — łup z ciała, nagroda w naturze. Wszczepia się go potem „Znaleziony — montaż” za samą robociznę."
              onClick={() => showItemNote(addFoundCyberwareToCharacter(target, entry))}
            >
              Do Wyposażenia
            </button>
          ) : null}
          {isGm ? (
            <button
              type="button"
              className="small-button"
              title={
                entry.category === 'cyberware'
                  ? 'Bez opłaty — łup, nagroda za zlecenie. Wszczep wchodzi bez Testu montażu, ale z rzutem na Utratę Człowieczeństwa.'
                  : 'Bez opłaty — łup, ekwipunek startowy, nagroda za zlecenie.'
              }
              onClick={() => void addToSheet()}
            >
              Dodaj za darmo
            </button>
          ) : null}
        </div>
      ) : null}
      {!isGm && entry.category === 'cyberware' && !playerChip && targets.length > 0 ? (
        <p className="compendium-note">
          Wszczepia Medyk z Chirurgią — podejdź do jego figury.
          {entry.install && cpredChromeLabourPrice(entry.install) > 0
            ? ` Operacja${installDv !== null ? ` (PT ${installDv})` : ''} jest w cenie, tak samo jak z półki Medyka.`
            : ''}
        </p>
      ) : null}
    </div>
  );
}

/** Dopisek dymku „Kup do Wyposażenia” (etap 77b): gdzie ten wszczep trafi i kto go wszczepi. */
function chromeBuyHint(entry: CompendiumEntry): string {
  return entry.category === 'cyberware' && cyberwarePlayerPlugsIn(entry)
    ? '. Czip ląduje w Wyposażeniu — wkładasz go sam („Włóż z Wyposażenia”).'
    : '. Wszczep ląduje w Wyposażeniu — wszczepia go Medyk z Chirurgią przy swojej figurze, bez dopłaty: operacja jest w cenie.';
}

/**
 * The GM moves one entry for this campaign (naprawa 3b) — the only way to change
 * where an imported row sits, since the files are never written from the UI.
 * „Automatycznie" names the rung the data would give, so going back is not a
 * leap in the dark.
 */
/**
 * Treść karty wpisu bez przycisków (zakup, montaż, edycja): nazwa, statystyki,
 * cena i dostępność, zasięgi, opis. Czyta ją karta kompendium i dymek
 * przedmiotu w oknie sklepu (25.11.2026, MG: „tak jak w kompendium”).
 * `tierChoice: false` chowa wybór poziomu sklepu MG — to ustawienie kampanii,
 * nie opis rzeczy.
 */
export function CompendiumEntryInfo({
  entry,
  isGm,
  tierChoice = true,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  tierChoice?: boolean;
}) {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const entriesById = useCompendiumStore((s) => s.entries);
  const statusRegistry = useTokenStore((s) => s.statuses);
  const skills = useCharacterStore((s) => s.registry.skills);
  const cardIcon = useEntryIcon()(entry);
  const chromeMechanics = useMemo(() => {
    if (entry.category !== 'cyberware') return null;
    const skillName = (id: string) => skills.find((skill) => skill.id === id)?.name ?? id;
    return cpredDescribeCyberwareMechanics(entry, skillName);
  }, [entry, skills]);
  const resolved = useMemo(
    () =>
      entry.category === 'weapon'
        ? resolveWeapon(entry, { weaponTypeById: new Map(Object.entries(weaponTypeById)) })
        : null,
    [entry, weaponTypeById],
  );
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const tierContext = useMemo(
    () => shopTierContextOf(shopTierOverrides, weaponTypeById),
    [shopTierOverrides, weaponTypeById],
  );
  const availability = shopTierVerdict(entry, tierContext);
  const tier = availability.tier;

  return (
    <>
      <h3 className="compendium-card-name">
        {cardIcon ? <ItemIcon icon={cardIcon} /> : null}
        {entry.name}
      </h3>
      {entry.nameOriginal && entry.nameOriginal !== entry.name ? (
        <p className="compendium-card-original">{entry.nameOriginal}</p>
      ) : null}
      {/* 06.11 (MG): model auta widać w całości, zanim padnie „Kup”. */}
      {entry.category === 'vehicle' && entry.art ? (
        <div className="compendium-vehicle-hero">
          <VehicleArt url={entry.art} size="hero" />
          <VehicleOwnersLine entryId={entry.id} />
        </div>
      ) : null}

      <dl className="compendium-stats">
        {entry.category === 'weapon' && resolved ? (
          <>
            <Stat
              label="Obrażenia"
              value={resolved.damage}
              hint="Pula kości k6 — na karcie postaci pole OBR."
            />
            <Stat
              label="Liczba ataków"
              value={String(resolved.rof)}
              hint="Ile ataków tą bronią można wykonać w jednej turze (na karcie: LA)."
            />
            <Stat
              label="Magazynek"
              value={resolved.magazine === null ? '—' : String(resolved.magazine)}
            />
            <Stat label="Chwyt" value={resolved.hands === 2 ? 'oburęczna' : 'jednoręczna'} />
            <Stat label="Da się ukryć" value={resolved.concealable ? 'tak' : 'nie'} />
            <Stat label="Jakość" value={WEAPON_QUALITY_LABELS[entry.quality]} />
            {resolved.typeName ? <Stat label="Typ broni" value={resolved.typeName} /> : null}
            {resolved.attachmentSlots > 0 ? (
              <Stat
                label="Gniazda na dodatki"
                value={String(resolved.attachmentSlots)}
                hint="Ile dodatków (celownik, tłumik, magazynek) można zamontować."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'ammo' ? (
          <>
            <Stat
              label="Pasuje do"
              value={entry.patterns.map((id) => CPRED_AMMO_PATTERN_LABELS[id]).join(', ')}
              hint="Rodzaje naboi, w których ta amunicja jest produkowana — broń musi je komorować."
            />
            {entry.ablationBonus ? (
              <Stat
                label="Uszkodzenie pancerza"
                value={`−${1 + entry.ablationBonus} OB`}
                hint="Zwykły nabój zdejmuje 1 punkt OB; ten zdejmuje więcej."
              />
            ) : null}
            {entry.spread ? (
              <Stat
                label="Stożek"
                value={`${entry.spread.coneRangeM} m · PT ${entry.spread.dv} · ${entry.spread.damage}`}
                hint="Jeden test trafienia przeciw stałemu PT; obrażenia dostają wszyscy w stożku."
              />
            ) : null}
            {entry.ignites ? (
              <Stat
                label="Podpalenie"
                value={`${entry.ignites.damage} obr./turę`}
                hint="Cel płonie, dopóki nie ugasi ognia Akcją. Efekty się nie kumulują."
              />
            ) : null}
            {entry.nonLethal ? (
              <Stat
                label="Obezwładniająca"
                value="cel zostaje na 1 PW"
                hint="Nie zbija celu, który miał więcej niż 1 PW, poniżej 1 PW."
              />
            ) : null}
            {entry.noCriticalInjury ? <Stat label="Rany krytyczne" value="nie powoduje" /> : null}
            {entry.noAblation ? <Stat label="Pancerz celu" value="nie ulega uszkodzeniu" /> : null}
            {entry.noAim ? <Stat label="Celowanie" value="niedostępne" /> : null}
            {/* Stage 16h — the half of the table that hurts nobody directly. */}
            {entry.noDamage ? (
              <Stat
                label="Obrażenia"
                value="nie zadaje"
                hint="Zamiast rzutu na obrażenia trafiony zdaje test albo dostaje efekt obszarowy."
              />
            ) : null}
            {entry.check ? (
              <Stat
                label="Wymuszony test"
                value={`${entry.check.skillLabel ?? entry.check.skillId} · PT ${entry.check.dv}`}
                hint={`Porażka: ${describeAmmoFailure(entry.check.failure, {
                  // Nazwy, nie id — karta wpisu mówi „Powalony · Uraz oka",
                  // a nie „prone · injury.head-uraz-oka" (błąd #6).
                  statuses: (entry.check.failure.statuses ?? []).map(
                    (id) => statusRegistry.find((status) => status.id === id)?.name ?? id,
                  ),
                  injuries: criticalInjuryNames(
                    Object.values(entriesById),
                    entry.check.failure.injuries ?? [],
                  ),
                })}${entry.check.biologicalOnly ? ' · tylko cele biologiczne' : ''}`}
              />
            ) : null}
            {entry.smoke ? (
              <Stat
                label="Dym"
                value={`${entry.smoke.sideM}×${entry.smoke.sideM} m · ${entry.smoke.penalty} do testów`}
                hint="Kwadrat na mapie; każdy test wykonywany w dymie dostaje tę karę. Podręcznik nie mówi, kiedy dym opada — rozwiewa go MG."
              />
            ) : null}
            {entry.smart ? (
              <Stat
                label="Poprawka po pudle"
                value={`chybienie ≤ ${entry.smart.maxMiss} → 1k10 + ${entry.smart.bonus}`}
                hint={
                  entry.smart.requires
                    ? `Wymaga cyborgizacji „${entry.smart.requires}" — VTT tego nie sprawdza (etap 23).`
                    : 'Drugi rzut przeciw temu samemu PT.'
                }
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'armor' ? (
          <>
            <Stat
              label="Ochrona"
              value={String(entry.sp)}
              hint="Ile obrażeń zatrzymuje pancerz — na karcie postaci pole OB."
            />
            {/* Zasada domowa MG z 24.11.2026: sztuka na głowę i korpus chroni
                obie naraz — mówi to sylwetka kurtki z kapturem, a nie zdanie
                o kupowaniu dwóch. */}
            <Stat
              label="Zakładasz na"
              value={
                armorFitsHeadAndBody(entry.locations) ? (
                  <span className="compendium-stat-icon">
                    <ItemIcon icon="armor-hood" />
                    {armorWornOnLabel(entry.locations)}
                  </span>
                ) : (
                  armorWornOnLabel(entry.locations)
                )
              }
              wide={entry.locations.length > 2}
              hint={
                armorFitsHeadAndBody(entry.locations)
                  ? 'Jedna sztuka chroni głowę i korpus, a w karcie stoi w obu slotach. Trafienie w którąkolwiek lokację zbija to samo OB.'
                  : 'Gdzie sztuka chroni po założeniu.'
              }
            />
            {entry.penalty ? (
              <Stat
                label="Kara"
                value={String(entry.penalty)}
                hint="Modyfikator do Zwinności i Ruchu, gdy pancerz jest założony."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'program' ? (
          <>
            <Stat
              label="Klasa"
              value={
                entry.blackIce
                  ? `Czarny LOD ${entry.target ? NET_PROGRAM_TARGET_LABELS[entry.target] : ''}`.trim()
                  : `${NET_PROGRAM_CLASS_LABELS[entry.programClass]}${entry.target ? ` ${NET_PROGRAM_TARGET_LABELS[entry.target]}` : ''}`
              }
              hint="Przeciwbiałkowy bije Netrunnera, przeciwprogramowy — jego Programy."
            />
            <Stat
              label="ATK"
              value={String(entry.atk)}
              hint="Dodawane do Testu ataku tym Programem."
            />
            <Stat
              label="OBR"
              value={String(entry.def)}
              hint="Dodawane do Testu obrony tym Programem."
            />
            <Stat
              label="REZ"
              value={String(entry.rez)}
              hint="Wytrzymałość Programu — przy 0 zostaje zderezowany, nie zniszczony."
            />
            {entry.blackIce ? (
              <>
                <Stat
                  label="PER"
                  value={String(entry.per ?? 0)}
                  hint="Trudność ucieczki temu LOD-owi za pomocą Ślizgu."
                />
                <Stat
                  label="PRĘ"
                  value={String(entry.speed ?? 0)}
                  hint="Szybkość reakcji — decyduje o darmowym ataku przy wykryciu intruza."
                />
              </>
            ) : null}
            <Stat
              label="Gniazda"
              value={String(netProgramSlots(entry))}
              hint="Ile miejsca zajmuje na cyberdeku."
            />
            {describeNetProgramEffects(entry.effects) ? (
              <Stat
                label="Mechanika"
                value={describeNetProgramEffects(entry.effects)}
                hint="To, na czym działa silnik walki w Sieci — opis obok jest zdaniem z podręcznika, a to jest jego rachunkiem."
              />
            ) : null}
            {entry.icon ? <Stat label="Ikona" value={entry.icon} /> : null}
          </>
        ) : null}
        {entry.category === 'netDefense' ? (
          <>
            <Stat label="Rodzaj" value={NET_DEFENSE_KIND_LABELS[entry.defenseKind]} />
            {entry.rez !== undefined ? <Stat label="REZ" value={String(entry.rez)} /> : null}
            {entry.interfaceRank !== undefined ? (
              <Stat
                label="Interfejs"
                value={String(entry.interfaceRank)}
                hint="Demon broni się Testem Interfejsu — nie ma wartości Obrony."
              />
            ) : null}
            {entry.netActions !== undefined ? (
              <Stat label="Akcje Sieciowe" value={String(entry.netActions)} />
            ) : null}
            {entry.combatValue !== undefined ? (
              <Stat
                label="Wartość bojowa"
                value={String(entry.combatValue)}
                hint="Cecha + Umiejętność w jednej liczbie — tym rzuca obsługiwane urządzenie."
              />
            ) : null}
            {entry.hp !== undefined ? <Stat label="PW" value={String(entry.hp)} /> : null}
            {entry.move !== undefined ? <Stat label="RUCH" value={String(entry.move)} /> : null}
            {entry.disableDv !== undefined ? (
              <Stat
                label="Unieszkodliwienie"
                value={
                  entry.disableMinutes !== undefined
                    ? `PT ${entry.disableDv} · ${entry.disableMinutes} min`
                    : `PT ${entry.disableDv}`
                }
                hint="Test Elektroniki i zabezpieczeń z Somy — niekontrolowany system."
              />
            ) : null}
            {entry.spotDv !== undefined ? (
              <Stat
                label="Zauważenie"
                value={`Percepcja PT ${entry.spotDv}`}
                hint="Systemy środowiskowe są ukryte, dopóki ktoś ich nie wypatrzy."
              />
            ) : null}
            {entry.trigger ? <Stat label="Standardowa aktywacja" value={entry.trigger} /> : null}
            {netDefenseActs(entry.effects) ? (
              <Stat
                label="Efekt"
                value={describeNetDefenseEffects(entry.effects)}
                hint="To, co silnik zrobi sam, gdy ktoś wejdzie na strefę — opis obok jest zdaniem z podręcznika, a to jest jego rachunkiem."
              />
            ) : null}
            {entry.icon ? <Stat label="Ikona" value={entry.icon} /> : null}
          </>
        ) : null}
        {entry.category === 'criticalInjury' ? (
          <>
            <Stat
              label="Tabela"
              value={CRITICAL_INJURY_TABLE_LABELS[entry.table]}
              hint="Trafienie w korpus albo w głowę (strzał celowany)."
            />
            <Stat
              label="Wynik 2k6"
              value={String(entry.roll)}
              hint="Rzut, przy którym wypada ta rana."
            />
            {entry.quickFix ? (
              <Stat label="Łatanie" value={entry.quickFix} hint="Znosi efekt rany do końca dnia." />
            ) : null}
            {entry.treatment ? (
              <Stat label="Leczenie" value={entry.treatment} hint="Usuwa ranę na stałe." />
            ) : null}
            {entry.deathSavePenalty ? (
              <Stat
                label="Test Przeżywalności"
                value={`+${entry.deathSavePenalty} do trudności`}
                hint="Rana podnosi podstawową trudność Testu Przeżywalności."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'cyberware' ? (
          <>
            {entry.type ? <Stat label="Rodzina" value={CYBERWARE_TYPE_LABELS[entry.type]} /> : null}
            {entry.install ? (
              <Stat
                label="Montaż"
                value={CYBERWARE_INSTALL_LABELS[entry.install]}
                hint={
                  CYBERWARE_INSTALL_DV[entry.install] === null
                    ? 'Bez operacji — wystarczy wolne Gniazdo czipów.'
                    : `PT montażu ${CYBERWARE_INSTALL_DV[entry.install]}. ` +
                      `Nowy wszczep — z Kompendium albo z półki Medyka — ma operację w cenie. Montaż znalezionego, wyjętego albo odkupionego kosztuje ${formatEd(cpredChromeLabourPrice(entry.install))} robocizny (s. 375).`
                }
              />
            ) : null}
            {entry.humanityLoss || entry.humanityLossFixed ? (
              <Stat
                label="Utrata człowieczeństwa"
                value={
                  // „7 (2k6)" — stała podręcznikowa, kości w trakcie gry.
                  `−${entry.humanityLossFixed ?? entry.humanityLoss}` +
                  (entry.humanityLoss && entry.humanityLossFixed
                    ? ` (${entry.humanityLoss}${entry.humanityLossHalved ? ' / 2 w górę' : ''})`
                    : '')
                }
                hint="Podczas gry przy wszczepianiu rzucasz kośćmi (wartość w nawiasie); pierwsza liczba to stała podręcznikowa z tworzenia postaci (s. 111) — w VTT chrom kupuje się już w grze."
              />
            ) : (
              <Stat
                label="Utrata człowieczeństwa"
                value="brak"
                hint="Wszczep bez UC nie obniża też maksymalnego Człowieczeństwa (s. 230)."
              />
            )}
            {entry.foundation ? (
              <Stat
                label="Wszczep podstawowy"
                value={`${entry.slots ?? 0} ${slotsWord(entry.slots ?? 0)}`}
                hint="Podstawa pod kolejne opcje (np. cyberoko przyjmuje wkładki)."
              />
            ) : entry.slotCost !== undefined ? (
              <Stat
                label="Zajmuje gniazd"
                value={String(entry.slotCost)}
                hint="Ile gniazd modyfikacji zabiera w cyborgizacji podstawowej."
              />
            ) : null}
            <ChromeRequirementStats entry={entry} />
            <Stat
              label="Mechanika"
              value={chromeMechanics ?? 'opis przy stole — VTT tego nie liczy'}
              hint={
                chromeMechanics
                  ? 'To, co VTT liczy sam po wszczepieniu — opis poniżej jest pełnym opisem wpisu.'
                  : 'Wszczep siedzi na karcie z opisem i liczy się do gniazd oraz Człowieczeństwa; skutek rozstrzyga MG przy stole.'
              }
              wide
            />
          </>
        ) : null}
        {entry.category === 'gear' ? <ChemStats entry={entry} /> : null}
        {entry.category === 'vehicle' ? (
          <>
            <Stat label="Rodzaj" value={CPRED_VEHICLE_KIND_LABELS[entry.vehicleKind]} />
            <Stat
              label="PUK"
              value={`${entry.hp}${entry.perRoom ? ' na kajutę' : ''}`}
              hint="Punkty Uszkodzeń Kadłuba — przy zerze pojazd jest Zniszczony (s. 191)."
            />
            <Stat label="Fotele" value={`${entry.seats}${entry.perRoom ? ' na kajutę' : ''}`} />
            <Stat
              label="Szybkość bitewna"
              value={`Ruch ${entry.move}`}
              hint="Ruch pojazdu zastępuje Ruch kierowcy po uruchomieniu (s. 192)."
            />
            {entry.speedKmh ? (
              <Stat label="Szybkość narracyjna" value={`${entry.speedKmh} km/h`} />
            ) : null}
            {entry.motoLevel ? (
              <Stat
                label="Tabor Rodziny"
                value={`od Moto ${entry.motoLevel}`}
                hint="Nomada bierze ten pojazd do Taboru od tego poziomu Moto (s. 162)."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'vehicleUpgrade' ? <VehicleUpgradeStats entry={entry} /> : null}
        {entry.category === 'criticalInjury' ? null : (
          <>
            <Stat label="Cena" value={formatCost(entry)} />
            {/* Skąd poziom — widoczne, nie w dymku (naprawa 3b): „dlaczego ten
                karabin jest zablokowany" pada przy stole, a nie przy myszce. */}
            <Stat
              label="Dostępność"
              value={`${tier} — ${SHOP_TIER_LABELS[tier]} (${availability.reason})`}
              hint="Poziom mówi, jak legalna jest rzecz: typ broni, OB, rodzina wszczepu, klasa programu; cena go tylko podnosi. MG odblokowuje kolejne w miarę kampanii."
            />
          </>
        )}
      </dl>
      {isGm && tierChoice && entry.category !== 'criticalInjury' ? (
        <ShopEntryTierChoice entry={entry} tierContext={tierContext} />
      ) : null}

      {entry.category === 'weapon' && resolved?.rangeDv ? (
        <div className="compendium-range-wrap">
          <table className="compendium-range">
            <caption title="Poziom trudności testu ataku na danym dystansie.">
              Poziom trudności (PT) w walce dystansowej
            </caption>
            <thead>
              <tr>
                {CPRED_RANGE_BANDS.map((band) => (
                  <th key={band.id}>{rangeBandLabel(band)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {CPRED_RANGE_BANDS.map((band, index) => (
                  <td key={band.id}>{resolved.rangeDv?.[index] ?? 'Nd.'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}

      {entry.description ? <p className="compendium-card-text">{entry.description}</p> : null}
      {entry.descriptionOriginal ? (
        <details className="compendium-original">
          <summary>Oryginał (EN)</summary>
          <p>{entry.descriptionOriginal}</p>
        </details>
      ) : null}
      {entry.category === 'weapon' && entry.features?.length ? (
        <ul className="compendium-features">
          {entry.features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      ) : null}

      {entry.incomplete ? (
        <p className="compendium-warning">
          Dane niepełne — w darmowych materiałach nie ma wszystkich wartości. Uzupełnij je własnym
          wpisem albo z podręcznika.
        </p>
      ) : null}
      {entry.source ? <p className="compendium-source">Źródło: {entry.source}</p> : null}
    </>
  );
}

function ShopEntryTierChoice({
  entry,
  tierContext,
}: {
  entry: CompendiumEntry;
  tierContext: ReturnType<typeof shopTierContextOf>;
}) {
  const chosen = tierContext.overrides?.[entry.id];
  const automatic = shopTierVerdict(entry, { ...tierContext, overrides: {} });

  async function choose(value: string) {
    const ack = await setShopEntryTier(entry.id, value === '' ? null : Number(value));
    noteAck('exchange', ack, economyErrorText);
  }

  return (
    <label className="compendium-tier-choice">
      <span>Poziom w tej kampanii</span>
      <select value={chosen ?? ''} onChange={(event) => void choose(event.target.value)}>
        <option value="">
          Automatycznie — {automatic.tier} {SHOP_TIER_LABELS[automatic.tier]}
        </option>
        {SHOP_TIERS.map((tier) => (
          <option key={tier} value={tier}>
            {tier} — {SHOP_TIER_LABELS[tier]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** `hint` becomes a tooltip — the place to explain a rulebook abbreviation. */
/** Co robi narkotyk albo fiolka trucizny — to samo, co liczy karta przy „Zażyj”. */
/** Etap 68: ulepszenie pojazdu — próg Moto, gdzie się montuje i czego wymaga. */
function VehicleUpgradeStats({ entry }: { entry: VehicleUpgradeEntry }) {
  const upgrade = cpredVehicleUpgrade(entry.upgradeId);
  if (!upgrade) return null;
  return (
    <>
      <Stat
        label="Wymagany Poziom Moto"
        value={String(upgrade.motoLevel)}
        hint="Od tego poziomu Moto Nomada montuje je w Taborze Rodziny (s. 163)."
      />
      <Stat
        label="Pasuje do"
        value={upgrade.kinds.map((kind) => CPRED_VEHICLE_KIND_LABELS[kind]).join(', ')}
        wide
      />
      {upgrade.requiresReinforced ? (
        <Stat label="Wymaga" value="Wzmocnionej konstrukcji w tym aucie" wide />
      ) : null}
      <Stat
        label="Ile razy"
        value={CPRED_UPGRADE_REPEAT_LABELS[upgrade.repeat]}
        hint="„O ile nie napisano inaczej, dane ulepszenie można zamontować w pojeździe tylko raz” (s. 163)."
      />
      {upgrade.combat ? null : (
        <Stat
          label="Mechanika"
          value="opis przy stole — VTT tego nie liczy"
          hint="Ulepszenie siedzi w aucie jako wiersz z opisem; skutki rozstrzyga MG."
          wide
        />
      )}
    </>
  );
}

const CPRED_UPGRADE_REPEAT_LABELS: Record<CpredVehicleUpgradeRepeat, string> = {
  once: 'raz',
  twice: 'dwa razy (drugie — grube szyby)',
  many: 'wiele razy',
  'small-once': 'wiele razy (motocykl, skuter, żyrokopter — raz)',
};

function ChemStats({ entry }: { entry: CompendiumEntry }) {
  const row = { name: entry.name, compendiumId: entry.id };
  const drug = cpredDrugOfRow(row);
  if (drug) {
    return (
      <>
        <Stat label="Działanie" value={drug.effect} wide />
        <Stat label="Czas działania" value={chemSpanLabel(drug.durationS)} />
        {drug.narrative ? <Stat label="Przy stole" value={drug.narrative} wide /> : null}
        <Stat
          label="Uzależnienie"
          value={
            drug.addiction
              ? `PT ${drug.addiction.dv} — ${drug.addiction.effect}`
              : 'nie uzależnia (zasada domowa)'
          }
          hint="Po końcu działania: SW + Odporność na tortury/narkotyki + 1k10."
          wide
        />
      </>
    );
  }
  const toxin = cpredBladeToxinOfRow(row);
  if (!toxin) return null;
  return (
    <>
      <Stat
        label="Na ostrze"
        value={`${chemSpanLabel(toxin.durationS)} — trafiony rzuca ${toxin.check.skillLabel} PT ${toxin.check.dv}, porażka: ${toxin.check.failure.damage ?? '—'} obrażeń`}
        hint="Fiolkę nakłada się na lekką broń białą z karty."
        wide
      />
    </>
  );
}

function chemSpanLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return '1 godzina';
  const few = hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 12 || hours % 100 > 14);
  return `${hours} ${few ? 'godziny' : 'godzin'}`;
}

/**
 * „Wymaga” chromu złożone z pól wpisu („Cyberręka (podstawa) · 3 gniazda”)
 * zamiast surowego tekstu importu, i wymagania spoza gniazd, które VTT tylko
 * pokazuje (Cyberdek) — etap 78b, zdania z `chromefit.ts`.
 */
function ChromeRequirementStats({ entry }: { entry: CyberwareEntry }) {
  const requires = cpredChromeRequirementText(entry);
  const extra = cpredChromeExtraRequirements(entry);
  return (
    <>
      {requires ? (
        <Stat
          label="Wymaga"
          value={requires}
          hint="Bez tego Medyk nie ma w co tego wszczepić (s. 111)."
          wide={requires.length > 20}
        />
      ) : null}
      {extra.length > 0 ? (
        <Stat
          label="Do tego"
          value={
            <ul className="compendium-extra-requirements">
              {extra.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          }
          hint="Rzecz do wbudowania (broń lub cyberdek) sprawdzają okno Medyka i ostrzeżenie w Kompendium; pozostałe wymagania (np. Złącza interfejsu) pilnuje Sieć i MG przy stole."
          wide
        />
      ) : null}
    </>
  );
}

function Stat({
  label,
  value,
  hint,
  wide = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  /** Zdanie zamiast liczby — cała szerokość karty. */
  wide?: boolean;
}) {
  return (
    <div className={`compendium-stat ${wide ? 'compendium-stat--wide' : ''}`}>
      <dt {...(hint ? { title: hint } : {})}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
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

/** „W garażu: Iskra” pod dużą grafiką modelu — kto już ma takie auto. */
function VehicleOwnersLine({ entryId }: { entryId: string }) {
  const owners = useModelOwners(entryId);
  if (owners.length === 0) return null;
  return <p className="compendium-vehicle-owners">W garażu: {owners.join(', ')}</p>;
}
