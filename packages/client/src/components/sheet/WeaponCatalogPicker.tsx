import { useMemo, useState } from 'react';
import {
  type CompendiumEntry,
  type ResolvedWeapon,
  isWeaponEntry,
  resolveWeapon,
  searchCompendium,
} from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { ItemIcon, WeaponTypeFilter, filterWeaponsByType, useEntryIcon } from '../ItemIcons.js';

/** Ile modeli pokazuje wybór naraz; reszta czeka na doprecyzowanie szukania. */
const WEAPON_PICKER_LIMIT = 40;

/**
 * Wybór modelu broni z kompendium (naprawa 31.08).
 *
 * Broń na karcie musi wskazywać **konkretny wpis katalogu**, bo dopiero on
 * prowadzi do typu broni, a typ niesie tabelę zasięgów: bez tego planer odmawia
 * strzału („Ta broń nie ma tabeli zasięgów"). Dlatego wiersz nie powstaje już
 * z wolnego tekstu — powstaje z wyboru, a nazwę wolno zmienić po fakcie.
 *
 * Świadomie **nie** dopasowuje po nazwie: „Pistolet" pasowałby do kilkunastu
 * modeli i po cichu przypiąłby złą tabelę zasięgów, czyli zły PT na każdym
 * dystansie. Lepiej, żeby MG wskazał raz, niż żeby VTT zgadywał co strzał.
 */
export function WeaponCatalogPicker({
  binding,
  onPick,
  onClose,
}: {
  binding: boolean;
  onPick: (entry: CompendiumEntry, resolved: ResolvedWeapon | null) => void;
  onClose: () => void;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const [query, setQuery] = useState('');
  const [weaponType, setWeaponType] = useState<string | null>(null);
  const entryIcon = useEntryIcon();

  const matching = useMemo(() => {
    const catalogue = order
      .map((id) => entries[id])
      .filter((entry): entry is CompendiumEntry => !!entry);
    return searchCompendium(catalogue, query, 'weapon').filter(isWeaponEntry);
  }, [entries, order, query]);
  // Typ i kolejność typami przed limitem (24.09) — inaczej filtr zawężałby
  // pierwsze dwadzieścia wyników alfabetu, a nie cały katalog.
  const found = useMemo(
    () => filterWeaponsByType(matching, weaponType).slice(0, WEAPON_PICKER_LIMIT),
    [matching, weaponType],
  );

  const types = useMemo(() => new Map(Object.entries(weaponTypeById)), [weaponTypeById]);

  return (
    <div className="weapon-picker">
      <div className="weapon-picker-head">
        <input
          type="search"
          className="weapon-picker-search"
          placeholder="Szukaj w katalogu broni…"
          aria-label="Szukaj w katalogu broni"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onClose();
            }
          }}
        />
        <button type="button" className="small-button" onClick={onClose}>
          Anuluj
        </button>
      </div>
      <WeaponTypeFilter weapons={matching} value={weaponType} onChange={setWeaponType} />
      {found.length === 0 ? (
        <p className="weapon-picker-empty">
          {order.length === 0
            ? 'Katalog jest pusty — wczytaj kompendium w zakładce „Kompendium”.'
            : 'Nic takiego nie ma w katalogu. Brakujący model dopisuje MG własnym wpisem.'}
        </p>
      ) : (
        <ul className="weapon-picker-list">
          {found.map((entry) => {
            const resolved = isWeaponEntry(entry)
              ? resolveWeapon(entry, { weaponTypeById: types })
              : null;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className="weapon-picker-row"
                  onClick={() => onPick(entry, resolved)}
                >
                  <span className="weapon-picker-name">
                    <ItemIcon icon={entryIcon(entry)} />
                    {entry.name}
                  </span>
                  {/* Trzy liczby, po których poznaje się model: obrażenia,
                      magazynek i szybkostrzelność. Brak typu broni widać
                      od razu, bo to jedyny wiersz bez nich. */}
                  <span className="weapon-picker-stats">
                    {resolved
                      ? `${resolved.damage || '—'} · mag. ${resolved.magazine ?? '—'} · LA ${resolved.rof}`
                      : 'bez typu broni — nie zna tabeli zasięgów'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="weapon-picker-hint">
        {binding
          ? 'Nazwa i uwagi wiersza zostaną Twoje — z katalogu przyjdą obrażenia, magazynek, szybkostrzelność i tabela zasięgów.'
          : 'Nazwę dopisanego wiersza możesz potem zmienić na własną — wiązanie z katalogiem zostaje.'}
      </p>
    </div>
  );
}
