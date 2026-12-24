import { useMemo, useState } from 'react';
import type { CompendiumCategory, CompendiumEntry, CpredCreationDraft } from '@vtt/shared';
import {
  ARMOR_HEAD_AND_BODY_SHORT,
  armorFitsHeadAndBody,
  CPRED_AMMO_PACK_SIZE,
  cpredCalibreKey,
  cpredCalibreOptions,
  cpredHasHoodedArmor,
  cpredHoodedArmorSpareText,
  cpredIsBareHandsEntry,
  CREATION_ROLE_TOOL_TIER,
  CREATION_SHOP_TIER,
  creationBasketEntry,
  creationBudget,
  creationDataOf,
  creationOutcome,
  creationPurchases,
  creationRole,
  creationShopRefusalText,
  creationShopVerdict,
  creationSpentEddies,
  entryPrice,
  formatEddies,
  isAmmoEntry,
  isElectronicsGear,
  isGearEntry,
  isWeaponEntry,
  ROLE_GM,
  searchCompendium,
  SHOP_TIER_LABELS,
  toAmmoProfile,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { buyCreationEntry, useCreationStore } from '../../stores/creationStore.js';
import { filterWeaponsByType, ItemIcon, useEntryIcon, WeaponTypeFilter } from '../ItemIcons.js';
import { CreatorLeftOutside } from './AfterCreation.js';
import { CreatorNoStockWarning } from './CreatorNoStockWarning.js';
import { CreatorRoleKit } from './CreatorRoleKit.js';
import { CreatorShopDetails } from './CreatorShopDetails.js';
import { shelfIcons, useCreationShopRules } from './shop-rules.js';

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

/**
 * Starting purchases (stage 25c, shelf reworked in naprawa 3b).
 *
 * The shop is the catalogue of stage 13 and the money is the rulebook's
 * (500 ed for a Krawędziarz, 2550 for a Kompletny Pakiet) — but the shelf is
 * street level plus the Role's own tools up to Zawodowe, which is the GM's
 * wish for session zero: a fresh character buys what any kiosk sells, and a
 * Medyk a medbag, not what a Fixer keeps in the back. Everything else is simply
 * not on this list; the whole catalogue with its greyed-out rows is one tab
 * away in „Kompendium".
 *
 * A row opens into what the item *is* before it goes into the basket (naprawa
 * 3b): the name used to be the buy button, so reading a pistol cost 50 ed.
 */
export function GearStep({ draft }: { draft: CpredCreationDraft }) {
  const registry = useCharacterStore((s) => s.registry);
  const busy = useCreationStore((s) => s.busy);
  const patch = useCreationStore((s) => s.patch);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const entriesById = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const shopRules = useCreationShopRules();
  const [shelf, setShelf] = useState<CreatorShelf>('weapon');
  /** Rzecz oglądana w prawej kolumnie (10.10: zamiast rozwijania wiersza). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const data = creationDataOf(registry);
  const roleName = creationRole(data, draft.roleId)
    ? registry.roles.find((role) => role.id === draft.roleId)?.name
    : undefined;

  const weaponTypes = useCompendiumStore((s) => s.weaponTypeById);
  const weaponTypeMap = useMemo(() => new Map(Object.entries(weaponTypes)), [weaponTypes]);
  const lookup = useMemo(() => (entryId: string) => entriesById[entryId], [entriesById]);
  const lines = useMemo(
    () => creationPurchases(draft, lookup, weaponTypeMap),
    [draft, lookup, weaponTypeMap],
  );
  // Etap 46c: ostrzeżenie o broni bez naboi czyta kartę, którą zapisze „Utwórz”.
  const outcomeSheet = useMemo(
    () =>
      creationOutcome(draft, data, registry, lookup, { weaponTypeById: weaponTypeMap }, true).sheet,
    [draft, data, registry, lookup, weaponTypeMap],
  );
  /** Kaliber wybrany przy wpisie amunicji na półce (typ broni). */
  const [calibreOf, setCalibreOf] = useState<Record<string, string>>({});
  const unavailable = Object.entries(draft.purchases).filter(
    ([id]) => !lines.some((line) => line.entryId === id),
  );
  const spent = creationSpentEddies(lines);
  const budget = creationBudget(data, draft);
  const left = budget - spent;

  // Półka broni: filtr typem i kolejność typami (24.09), jak w Kompendium.
  const [weaponType, setWeaponType] = useState<string | null>(null);
  const entryIcon = useEntryIcon();
  const onShelf = useMemo(() => {
    const all = order.map((id) => entriesById[id]).filter((e): e is CompendiumEntry => !!e);
    return (
      searchCompendium(all, '', shelf === 'electronics' ? 'gear' : shelf)
        .filter(
          (entry) => !isGearEntry(entry) || isElectronicsGear(entry) === (shelf === 'electronics'),
        )
        // Gołe ręce (47b) każda karta dostaje z urzędu — na półce byłyby za 0 ed.
        .filter((entry) => entryPrice(entry) !== null && !cpredIsBareHandsEntry(entry.id))
        .map((entry) => ({ entry, verdict: creationShopVerdict(entry, draft.roleId, shopRules) }))
        .filter((row) => row.verdict.allowed)
    );
  }, [entriesById, order, shelf, draft.roleId, shopRules]);
  const shelfWeapons = useMemo(
    () => onShelf.map((row) => row.entry).filter(isWeaponEntry),
    [onShelf],
  );
  const shelfEntries = useMemo(() => {
    if (shelf !== 'weapon') return onShelf;
    const verdicts = new Map(onShelf.map((row) => [row.entry.id, row.verdict]));
    return filterWeaponsByType(shelfWeapons, weaponType).map((entry) => ({
      entry: entry as CompendiumEntry,
      verdict: verdicts.get(entry.id)!,
    }));
  }, [shelf, onShelf, shelfWeapons, weaponType]);

  const selectedEntry = selectedId ? entriesById[selectedId] : undefined;

  return (
    <div className="creator-step creator-gear">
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
          {/* Etap 48a (decyzja MG z 10.10): pusty koszyk gracza jest brakiem, dopóki
              gracz nie powie wprost, że rusza bez zakupów — żeby nikt nie wyszedł
              z kreatora z gołymi rękami tylko dlatego, że zapomniał o tym kroku. */}
          {!isGm ? (
            <label
              className="creator-checkbox creator-skip-purchases"
              title={
                lines.length > 0
                  ? 'Koszyk nie jest pusty.'
                  : 'Cała gotówka zostanie na karcie — wyposażenie kupisz później u handlarza.'
              }
            >
              <input
                type="checkbox"
                checked={draft.skipPurchases && lines.length === 0}
                disabled={busy || lines.length > 0}
                onChange={(event) => void patch({ skipPurchases: event.target.checked })}
              />
              <span>Ruszam bez zakupów</span>
            </label>
          ) : null}
        </div>

        <p className="creator-hint">
          Na półce: {SHOP_TIER_LABELS[CREATION_SHOP_TIER]} dla wszystkich
          {roleName
            ? ` i narzędzia Roli ${roleName} do poziomu ${SHOP_TIER_LABELS[CREATION_ROLE_TOOL_TIER]}.`
            : '; narzędzia Roli pojawią się po jej wyborze.'}{' '}
          Kliknij rzecz, żeby zobaczyć jej opis obok.
        </p>

        {shelf === 'weapon' ? (
          <WeaponTypeFilter weapons={shelfWeapons} value={weaponType} onChange={setWeaponType} />
        ) : null}

        <ul className="creator-shop">
          {shelfEntries.length === 0 ? (
            <li className="placeholder-text">
              Nic na poziomie 1 ({SHOP_TIER_LABELS[CREATION_SHOP_TIER]})
              {roleName ? ' ani wśród narzędzi Roli' : ''} w tej kategorii.
            </li>
          ) : null}
          {shelfEntries.map(({ entry, verdict }) => {
            const price = entryPrice(entry) ?? 0;
            // Etap 46c: amunicja leży w koszyku pod kluczem z kalibrem — „×N”
            // przy nazwie liczy paczki wszystkich kalibrów tego wpisu.
            const held = Object.entries(draft.purchases)
              .filter(([key]) => creationBasketEntry(key).entryId === entry.id)
              .reduce((sum, [, qty]) => sum + qty, 0);
            const calibres = isAmmoEntry(entry)
              ? cpredCalibreOptions(toAmmoProfile(entry), Object.values(weaponTypes))
              : [];
            const ownCalibre = calibres.find((option) =>
              outcomeSheet.weapons.some(
                (row) => cpredCalibreKey(row.ammoType) === cpredCalibreKey(option.calibre),
              ),
            );
            const calibre =
              calibres.find((option) => option.weaponTypeId === calibreOf[entry.id]) ??
              ownCalibre ??
              calibres[0];
            if (isAmmoEntry(entry) && !calibre) return null;
            const selected = selectedId === entry.id;
            return (
              <li
                key={entry.id}
                className={`creator-shop-item${selected ? ' creator-shop-item--selected' : ''}`}
              >
                <div className="creator-shop-row">
                  <button
                    type="button"
                    className="creator-shop-name"
                    aria-pressed={selected}
                    aria-controls="creator-shop-details"
                    onClick={() => setSelectedId(entry.id)}
                  >
                    {shelfIcons(entry.category) ? <ItemIcon icon={entryIcon(entry)} /> : null}
                    {entry.name}
                    {held > 0 ? <span className="creator-basket-qty">×{held}</span> : null}
                    {entry.category === 'armor' && armorFitsHeadAndBody(entry.locations) ? (
                      <span className="creator-tag">{ARMOR_HEAD_AND_BODY_SHORT}</span>
                    ) : null}
                    {verdict.roleTool ? (
                      <span className="creator-tag creator-tag--hint">narzędzie Roli</span>
                    ) : null}
                  </button>
                  {calibre ? (
                    <select
                      className="creator-shop-calibre"
                      value={calibre.weaponTypeId}
                      title={`Kaliber — do jakiej broni. Paczka to ${CPRED_AMMO_PACK_SIZE[calibre.pattern]} szt. (s. 344).`}
                      aria-label={`Kaliber: ${entry.name}`}
                      onChange={(event) =>
                        setCalibreOf((current) => ({ ...current, [entry.id]: event.target.value }))
                      }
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
                      price > left
                        ? 'Za mało startowych eurodolców.'
                        : `Dołóż — ${formatEddies(price)} ed`
                    }
                    aria-label={`Dołóż do koszyka: ${entry.name}`}
                    onClick={() => void buyCreationEntry(entry.id, 1, calibre?.weaponTypeId)}
                  >
                    + Dołóż
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <aside className="creator-gear-cart" aria-label="Twoje wyposażenie">
        <div className="creator-budget" data-creation-field="purchases">
          <strong>{formatEddies(left)} ed</strong>
          <span className="creator-hint">
            z {formatEddies(budget)} ed startowych · reszta zostaje na karcie
          </span>
        </div>
        {selectedEntry ? (
          <section
            className="creator-summary-section creator-shop-selected"
            aria-label="Wybrana rzecz"
          >
            <h4>
              <span>{selectedEntry.name}</span>
              <button
                type="button"
                className="small-button"
                title="Zamknij opis"
                aria-label="Zamknij opis"
                onClick={() => setSelectedId(null)}
              >
                ✕
              </button>
            </h4>
            <CreatorShopDetails
              id="creator-shop-details"
              entry={selectedEntry}
              roleTool={creationShopVerdict(selectedEntry, draft.roleId, shopRules).roleTool}
            />
            {cpredHasHoodedArmor(outcomeSheet.armor, selectedEntry.id) ? (
              <p className="creator-hint" role="status">
                {cpredHoodedArmorSpareText(selectedEntry.name)}
              </p>
            ) : null}
          </section>
        ) : null}
        <CreatorRoleKit draft={draft} data={data} />
        <section className="creator-summary-section" aria-label="Koszyk">
          <h4>Koszyk{spent > 0 ? ` — ${formatEddies(spent)} ed` : ''}</h4>
          {unavailable.length > 0 && (
            <ul className="creator-basket">
              {unavailable.map(([id, qty]) => (
                <li key={id}>
                  <span>
                    {entriesById[creationBasketEntry(id).entryId]?.name ??
                      'Niedostępna pozycja koszyka'}{' '}
                    ×{qty} — brak wpisu lub ceny. Usuń przed zakończeniem.
                  </span>
                  <button
                    type="button"
                    className="small-button"
                    disabled={busy}
                    onClick={() => void buyCreationEntry(id, -1)}
                  >
                    Odłóż jedną sztukę
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lines.length > 0 ? (
            <ul className="creator-basket">
              {lines.map((line) => {
                const entry = entriesById[creationBasketEntry(line.entryId).entryId];
                // A row the shelf no longer carries (the GM moved it, or it was
                // bought under the old price ladder) says so where it can be fixed.
                const onShelf = entry ? creationShopVerdict(entry, draft.roleId, shopRules) : null;
                return (
                  <li key={line.entryId}>
                    <span className="creator-basket-name">
                      {entry && shelfIcons(entry.category) ? (
                        <ItemIcon icon={entryIcon(entry)} />
                      ) : null}
                      {line.name}
                      {line.qty > 1 ? (
                        <span className="creator-basket-qty">×{line.qty}</span>
                      ) : null}
                      {onShelf && !onShelf.allowed ? (
                        <span className="creator-basket-locked">
                          {' '}
                          — {creationShopRefusalText(onShelf.tier, onShelf.roleTool)}
                        </span>
                      ) : null}
                    </span>
                    <span className="creator-basket-price">{formatEddies(line.total)} ed</span>
                    <button
                      type="button"
                      className="small-button"
                      disabled={busy}
                      title="Odłóż jedną sztukę"
                      aria-label={`Odłóż jedną sztukę: ${line.name}`}
                      onClick={() => void buyCreationEntry(line.entryId, -1)}
                    >
                      −
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : unavailable.length === 0 ? (
            <p className="creator-hint">
              Pusty — wybierz rzecz z półki i kliknij „+ Dołóż”. Resztę dokupisz w grze.
            </p>
          ) : null}
        </section>
        <CreatorNoStockWarning sheet={outcomeSheet} />
        <CreatorLeftOutside draft={draft} data={data} compact />
      </aside>
    </div>
  );
}
