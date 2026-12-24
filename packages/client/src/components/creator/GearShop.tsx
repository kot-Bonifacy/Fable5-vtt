import { useMemo, useState } from 'react';
import type {
  CompendiumCategory,
  CompendiumEntry,
  CpredCharacterData,
  CpredCreationDraft,
  CreationShopRules,
  WeaponTypeDefinition,
} from '@vtt/shared';
import {
  ARMOR_HEAD_AND_BODY_SHORT,
  CPRED_AMMO_PACK_SIZE,
  CREATION_ROLE_TOOL_TIER,
  CREATION_SHOP_TIER,
  ROLE_GM,
  SHOP_TIER_LABELS,
  armorFitsHeadAndBody,
  cpredCalibreKey,
  cpredCalibreOptions,
  cpredIsBareHandsEntry,
  creationBasketEntry,
  creationDataOf,
  creationRole,
  creationShopVerdict,
  entryPrice,
  formatEddies,
  isAmmoEntry,
  isElectronicsGear,
  isGearEntry,
  isWeaponEntry,
  searchCompendium,
  toAmmoProfile,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { buyCreationEntry, useCreationStore } from '../../stores/creationStore.js';
import { ItemIcon, WeaponTypeFilter, filterWeaponsByType, useEntryIcon } from '../ItemIcons.js';
import { shelfIcons } from './shop-rules.js';

/**
 * Półka sklepu kreatora: kategoria Kompendium, a Sprzęt w dwóch częściach
 * (10.10) — jedna lista ciągnęła się przez trzy ekrany.
 */
type CreatorShelf = CompendiumCategory | 'electronics';

const CREATOR_SHELVES: { id: CreatorShelf; label: string }[] = [
  { id: 'weapon', label: 'Broń' },
  { id: 'armor', label: 'Pancerz' },
  { id: 'gear', label: 'Sprzęt' },
  { id: 'electronics', label: 'Elektronika' },
  // Etap 48b: Program jest towarem — kupiony ląduje w gniazdach deku.
  { id: 'program', label: 'Programy' },
  // Etap 48c: dodatek do broni też — kupiony leży w Wyposażeniu, na broń
  // montuje się go z karty („+ Dodatek”) po „Przyjmij do gry”.
  { id: 'attachment', label: 'Dodatki' },
  // Etap 46c: przeładowanie bierze naboje z ekwipunku, więc sklep startowy
  // sprzedaje amunicję (poziom 1 — zwykła i śrut) do kalibru wybranej broni.
  { id: 'ammo', label: 'Amunicja' },
];

interface ShelfRow {
  entry: CompendiumEntry;
  roleTool: boolean;
}

/** Co z katalogu stoi na tej półce dla tej Roli — bez cen i gołych rąk nic. */
function useShelfRows(
  shelf: CreatorShelf,
  roleId: string | null,
  shopRules: CreationShopRules,
): ShelfRow[] {
  const entriesById = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  return useMemo(() => {
    const all = order.map((id) => entriesById[id]).filter((e): e is CompendiumEntry => !!e);
    return (
      searchCompendium(all, '', shelf === 'electronics' ? 'gear' : shelf)
        .filter(
          (entry) => !isGearEntry(entry) || isElectronicsGear(entry) === (shelf === 'electronics'),
        )
        // Gołe ręce (47b) każda karta dostaje z urzędu — na półce byłyby za 0 ed.
        .filter((entry) => entryPrice(entry) !== null && !cpredIsBareHandsEntry(entry.id))
        .map((entry) => ({ entry, verdict: creationShopVerdict(entry, roleId, shopRules) }))
        .filter((row) => row.verdict.allowed)
        .map(({ entry, verdict }) => ({ entry, roleTool: verdict.roleTool }))
    );
  }, [entriesById, order, shelf, roleId, shopRules]);
}

/** Lewa kolumna kroku „Wyposażenie”: półki sklepu startowego. */
export function GearShop({
  draft,
  shopRules,
  sheet,
  left,
  basketEmpty,
  selectedId,
  onSelect,
}: {
  draft: CpredCreationDraft;
  shopRules: CreationShopRules;
  /** Karta, którą zapisze „Utwórz” — z niej bierze się kaliber własnej broni. */
  sheet: CpredCharacterData;
  /** Ile startowych eurodolców zostało. */
  left: number;
  basketEmpty: boolean;
  selectedId: string | null;
  onSelect: (entryId: string) => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [shelf, setShelf] = useState<CreatorShelf>('weapon');
  /** Kaliber wybrany przy wpisie amunicji na półce (typ broni). */
  const [calibreOf, setCalibreOf] = useState<Record<string, string>>({});
  // Półka broni: filtr typem i kolejność typami (24.09), jak w Kompendium.
  const [weaponType, setWeaponType] = useState<string | null>(null);
  const roleName = creationRole(creationDataOf(registry), draft.roleId)
    ? registry.roles.find((role) => role.id === draft.roleId)?.name
    : undefined;

  const onShelf = useShelfRows(shelf, draft.roleId, shopRules);
  const weapons = useMemo(() => onShelf.map((row) => row.entry).filter(isWeaponEntry), [onShelf]);
  const rows = useMemo(() => {
    if (shelf !== 'weapon') return onShelf;
    const byId = new Map(onShelf.map((row) => [row.entry.id, row]));
    return filterWeaponsByType(weapons, weaponType).map((entry) => byId.get(entry.id)!);
  }, [shelf, onShelf, weapons, weaponType]);

  return (
    <section className="creator-gear-shop" aria-label="Sklep">
      <div className="creator-shop-head">
        {CREATOR_SHELVES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`compendium-category ${shelf === entry.id ? 'compendium-category--active' : ''}`}
            onClick={() => setShelf(entry.id)}
          >
            {entry.label}
          </button>
        ))}
        {!isGm ? <SkipPurchases draft={draft} basketEmpty={basketEmpty} /> : null}
      </div>

      <p className="creator-hint">
        Na półce: {SHOP_TIER_LABELS[CREATION_SHOP_TIER]} dla wszystkich
        {roleName
          ? ` i narzędzia Roli ${roleName} do poziomu ${SHOP_TIER_LABELS[CREATION_ROLE_TOOL_TIER]}.`
          : '; narzędzia Roli pojawią się po jej wyborze.'}{' '}
        Kliknij rzecz, żeby zobaczyć jej opis obok.
      </p>

      {shelf === 'weapon' ? (
        <WeaponTypeFilter weapons={weapons} value={weaponType} onChange={setWeaponType} />
      ) : null}

      <ul className="creator-shop">
        {rows.length === 0 ? (
          <li className="placeholder-text">
            Nic na poziomie 1 ({SHOP_TIER_LABELS[CREATION_SHOP_TIER]})
            {roleName ? ' ani wśród narzędzi Roli' : ''} w tej kategorii.
          </li>
        ) : null}
        {rows.map((row) => (
          <ShopRow
            key={row.entry.id}
            row={row}
            purchases={draft.purchases}
            sheet={sheet}
            left={left}
            selected={selectedId === row.entry.id}
            calibreChoice={calibreOf[row.entry.id]}
            onCalibre={(type) => setCalibreOf((now) => ({ ...now, [row.entry.id]: type }))}
            onSelect={() => onSelect(row.entry.id)}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Etap 48a (decyzja MG z 10.10): pusty koszyk gracza jest brakiem, dopóki gracz
 * nie powie wprost, że rusza bez zakupów — żeby nikt nie wyszedł z kreatora
 * z gołymi rękami tylko dlatego, że zapomniał o tym kroku.
 */
function SkipPurchases({
  draft,
  basketEmpty,
}: {
  draft: CpredCreationDraft;
  basketEmpty: boolean;
}) {
  const patch = useCreationStore((s) => s.patch);
  const busy = useCreationStore((s) => s.busy);
  return (
    <label
      className="creator-checkbox creator-skip-purchases"
      title={
        basketEmpty
          ? 'Cała gotówka zostanie na karcie — wyposażenie kupisz później u handlarza.'
          : 'Koszyk nie jest pusty.'
      }
    >
      <input
        type="checkbox"
        checked={draft.skipPurchases && basketEmpty}
        disabled={busy || !basketEmpty}
        onChange={(event) => void patch({ skipPurchases: event.target.checked })}
      />
      <span>Ruszam bez zakupów</span>
    </label>
  );
}

/** Kalibry wpisu amunicji i ten na wierzchu: wybrany, do własnej broni albo pierwszy. */
function calibresFor(
  entry: CompendiumEntry,
  weaponTypes: Record<string, WeaponTypeDefinition>,
  sheet: CpredCharacterData,
  choice: string | undefined,
) {
  if (!isAmmoEntry(entry)) return { calibres: [], calibre: undefined };
  const calibres = cpredCalibreOptions(toAmmoProfile(entry), Object.values(weaponTypes));
  const calibre =
    calibres.find((option) => option.weaponTypeId === choice) ??
    calibres.find((option) =>
      sheet.weapons.some(
        (row) => cpredCalibreKey(row.ammoType) === cpredCalibreKey(option.calibre),
      ),
    ) ??
    calibres[0];
  return { calibres, calibre };
}

function ShopRow({
  row: { entry, roleTool },
  purchases,
  sheet,
  left,
  selected,
  calibreChoice,
  onCalibre,
  onSelect,
}: {
  row: ShelfRow;
  purchases: CpredCreationDraft['purchases'];
  sheet: CpredCharacterData;
  left: number;
  selected: boolean;
  calibreChoice: string | undefined;
  onCalibre: (weaponTypeId: string) => void;
  onSelect: () => void;
}) {
  const busy = useCreationStore((s) => s.busy);
  const weaponTypes = useCompendiumStore((s) => s.weaponTypeById);
  const entryIcon = useEntryIcon();
  const price = entryPrice(entry) ?? 0;
  // Etap 46c: amunicja leży w koszyku pod kluczem z kalibrem — „×N” przy nazwie
  // liczy paczki wszystkich kalibrów tego wpisu.
  const held = Object.entries(purchases)
    .filter(([key]) => creationBasketEntry(key).entryId === entry.id)
    .reduce((sum, [, qty]) => sum + qty, 0);
  const { calibres, calibre } = calibresFor(entry, weaponTypes, sheet, calibreChoice);
  if (isAmmoEntry(entry) && !calibre) return null;
  return (
    <li className={`creator-shop-item${selected ? ' creator-shop-item--selected' : ''}`}>
      <div className="creator-shop-row">
        <button
          type="button"
          className="creator-shop-name"
          aria-pressed={selected}
          aria-controls="creator-shop-details"
          onClick={onSelect}
        >
          {shelfIcons(entry.category) ? <ItemIcon icon={entryIcon(entry)} /> : null}
          {entry.name}
          {held > 0 ? <span className="creator-basket-qty">×{held}</span> : null}
          {entry.category === 'armor' && armorFitsHeadAndBody(entry.locations) ? (
            <span className="creator-tag">{ARMOR_HEAD_AND_BODY_SHORT}</span>
          ) : null}
          {roleTool ? <span className="creator-tag creator-tag--hint">narzędzie Roli</span> : null}
        </button>
        {calibre ? (
          <select
            className="creator-shop-calibre"
            value={calibre.weaponTypeId}
            title={`Kaliber — do jakiej broni. Paczka to ${CPRED_AMMO_PACK_SIZE[calibre.pattern]} szt. (s. 344).`}
            aria-label={`Kaliber: ${entry.name}`}
            onChange={(event) => onCalibre(event.target.value)}
          >
            {calibres.map((option) => (
              <option key={option.weaponTypeId} value={option.weaponTypeId}>
                {option.calibre}
              </option>
            ))}
          </select>
        ) : null}
        <span className="creator-shop-price">
          {formatEddies(price)} ed
          {calibre ? ` / ${CPRED_AMMO_PACK_SIZE[calibre.pattern]} szt.` : ''}
        </span>
        <button
          type="button"
          className="small-button"
          disabled={busy || price > left}
          title={
            price > left ? 'Za mało startowych eurodolców.' : `Dołóż — ${formatEddies(price)} ed`
          }
          aria-label={`Dołóż do koszyka: ${entry.name}`}
          onClick={() => void buyCreationEntry(entry.id, 1, calibre?.weaponTypeId)}
        >
          + Dołóż
        </button>
      </div>
    </li>
  );
}
