import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../stores/authStore.js';
import {
  COMPENDIUM_SHELF_LABELS,
  COMPENDIUM_SHELVES,
  useCompendiumStore,
} from '../stores/compendiumStore.js';
import { useHelpStore } from '../stores/helpStore.js';
import { CatalogSortBar, ChromeCatalogFilterBar, WeaponTraitFilter } from './CatalogFilters.js';
import { useCatalogList, type CatalogList } from './compendium/catalog-list.js';
import { CatalogRow } from './compendium/CatalogRow.js';
import { EmptyShelf } from './compendium/EmptyShelf.js';
import { EntryCard } from './compendium/EntryCard.js';
import { InstallTargetBar } from './compendium/InstallTargetBar.js';
import { ShopTierBar } from './compendium/ShopTierBar.js';
import { CompendiumEditor } from './CompendiumEditor.js';
import { WeaponTypeFilter } from './ItemIcons.js';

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
  const query = useCompendiumStore((s) => s.query);
  const setQuery = useCompendiumStore((s) => s.setQuery);
  const selected = useCompendiumStore((s) =>
    s.selectedId ? (s.entries[s.selectedId] ?? null) : null,
  );
  const select = useCompendiumStore((s) => s.select);
  const editing = useCompendiumStore((s) => s.editing);
  const edit = useCompendiumStore((s) => s.edit);
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const clearInstall = useCompendiumStore((s) => s.clearCyberwareInstall);
  const list = useCatalogList(isGm);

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

      <Shelves list={list} />
      <ShopTierBar isGm={isGm} />
      {installTarget ? <InstallTargetBar target={installTarget} onClose={clearInstall} /> : null}
      {selected ? null : <ListFilters list={list} />}

      {selected ? (
        <EntryCard entry={selected} isGm={isGm} onBack={() => select(null)} />
      ) : (
        <ul className="compendium-list">
          {list.entries.length === 0 ? (
            <li>
              <EmptyShelf list={list} />
            </li>
          ) : null}
          {list.entries.map((entry) => (
            <CatalogRow key={entry.id} entry={entry} list={list} />
          ))}
        </ul>
      )}

      {editing ? <CompendiumEditor /> : null}
    </section>
  );
}

function Shelves({ list: { category, counts, searching } }: { list: CatalogList }) {
  const setCategory = useCompendiumStore((s) => s.setCategory);
  return (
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
  );
}

/** Filtry broni albo chromu i kolejność — nad listą, nie nad kartą wpisu. */
function ListFilters({ list }: { list: CatalogList }) {
  const { category } = list;
  const weaponTraits = useCompendiumStore((s) => s.weaponTraits);
  const setWeaponTraits = useCompendiumStore((s) => s.setWeaponTraits);
  const chromeFilter = useCompendiumStore((s) => s.chromeFilter);
  const setChromeFilter = useCompendiumStore((s) => s.setChromeFilter);
  const sortDirection = useCompendiumStore((s) => s.sortDirection);
  const setSort = useCompendiumStore((s) => s.setSort);
  const mounting = useCompendiumStore((s) => s.installTarget !== null);
  const empty = useCompendiumStore((s) => s.order.length === 0);
  return (
    <>
      {category === 'weapon' ? (
        <>
          <WeaponTraitFilter
            weapons={list.foundWeapons}
            value={weaponTraits}
            onChange={setWeaponTraits}
          />
          <WeaponTypeFilter
            weapons={list.traitWeapons}
            value={list.weaponType}
            onChange={list.setWeaponType}
          />
        </>
      ) : null}
      {category === 'cyberware' && !mounting ? (
        <ChromeCatalogFilterBar
          entries={list.foundCyberware}
          value={chromeFilter}
          fitTargetName={list.fitTarget?.name ?? null}
          fitOf={list.chromeFit}
          onChange={setChromeFilter}
          onOpenGuide={() => useHelpStore.getState().openTab('chrome')}
        />
      ) : null}
      {empty ? null : (
        <CatalogSortBar
          sort={list.sort}
          direction={sortDirection}
          statLabel={list.statLabel}
          category={category}
          onChange={setSort}
        />
      )}
    </>
  );
}
