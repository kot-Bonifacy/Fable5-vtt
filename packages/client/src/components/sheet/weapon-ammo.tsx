import { useMemo } from 'react';
import {
  type CompendiumEntry,
  type CpredGearRow,
  type CpredWeaponRow,
  type ResolvedWeapon,
  ammoOptionsFor,
  cpredAmmoHasEffects,
  cpredAmmoStockByKind,
  cpredWeaponAmmoCounted,
  isAmmoEntry,
  toAmmoProfile,
} from '@vtt/shared';
import { reloadWeapon } from '../../socket.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';

/**
 * What kind of round sits in this weapon's magazine (stage 16g).
 *
 * A `select` rather than a free text field, because the catalogue already knows
 * which rounds fit: „naboje … należy dopasować do rodzaju używanej broni"
 * (s. 344), so a shotgun offers shot and a bow does not.
 *
 * The change travels through `weapon:reload` rather than through a sheet edit,
 * and that is the whole of the „zmiana naboju kosztuje Przeładowanie" decision:
 * out of a fight the event finds no budget to charge, in one it books the Action
 * and fills the magazine, exactly as swapping a magazine does at the table.
 */
export function AmmoPicker({
  characterId,
  row,
  resolved,
  attachment,
  stockGear,
}: {
  characterId: string;
  row: CpredWeaponRow;
  resolved: ResolvedWeapon | null;
  /**
   * The bolted-on weapon this picker loads, when it is not the row's own gun
   * (02.09). Its magazine, its choice of round, and its own reload — the row id
   * still addresses the sheet, because that is where both magazines live.
   */
  attachment?: { id: string; name: string };
  /**
   * Etap 46c: ekwipunek karty — przy rodzaju granatu i rakiety staje liczba
   * sztuk w zapasie, a rodzaj bez zapasu jest wyszarzony. Broń „bez dna”
   * (kule, śrut, strzały — 23.10) wybiera rodzaj bez liczb, jak przed 46c.
   */
  stockGear?: readonly CpredGearRow[] | null;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const current = attachment ? row.attachmentAmmoId?.[attachment.id] : row.ammoId;
  const options = useMemo(() => {
    const catalogue = order
      .map((id) => entries[id])
      .filter((entry): entry is CompendiumEntry => !!entry)
      .filter(isAmmoEntry)
      .map(toAmmoProfile);
    // Wpis bez efektów to „Zwykła” (46c) — drugi wiersz o tej samej treści
    // byłby drugim zapasem tej samej amunicji.
    const loadable = ammoOptionsFor(catalogue, resolved).filter(cpredAmmoHasEffects);
    // Broń egzotyczna z nabojami sprzed s. 347: lista mówi, co siedzi
    // w magazynku, choć drugi raz tego nie załaduje.
    const leftover = catalogue.find((ammo) => ammo.id === current);
    return leftover && cpredAmmoHasEffects(leftover) && !loadable.includes(leftover)
      ? [...loadable, leftover]
      : loadable;
  }, [entries, order, resolved, current]);
  const calibre = resolved?.ammoType ?? '';
  const counts =
    stockGear && calibre && cpredWeaponAmmoCounted(resolved)
      ? cpredAmmoStockByKind(stockGear, calibre)
      : null;
  const countOf = (ammoId: string | null) => (counts ? (counts.get(ammoId) ?? 0) : null);
  const withCount = (label: string, ammoId: string | null) => {
    const count = countOf(ammoId);
    return count === null ? label : `${label} — ${count}`;
  };

  // A weapon the catalogue has told nothing about — a hand-typed row, a melee
  // weapon — has no rounds to choose between, and an empty dropdown next to it
  // would be one more thing to explain.
  if (options.length === 0) return null;
  const loaded = current && options.some((ammo) => ammo.id === current) ? current : '';
  const forced = resolved?.ammoIds?.length === 1;

  return (
    <select
      className="weapon-ammo-type"
      value={loaded}
      disabled={forced}
      aria-label={`Rodzaj naboju: ${attachment?.name ?? row.name}`}
      title={
        forced
          ? 'Ta broń strzela tylko jednym rodzajem amunicji.'
          : 'Rodzaj naboju w magazynku. Zmiana w trakcie walki kosztuje Akcję (Przeładowanie) i ładuje magazynek do pełna.'
      }
      onChange={(e) =>
        reloadWeapon(characterId, row.id, e.target.value || null, undefined, attachment?.id)
      }
    >
      <option value="" disabled={loaded !== '' && countOf(null) === 0}>
        {withCount('Zwykła', null)}
      </option>
      {options.map((ammo) => (
        <option
          key={ammo.id}
          value={ammo.id}
          disabled={loaded !== ammo.id && countOf(ammo.id) === 0}
        >
          {withCount(ammo.name, ammo.id)}
        </option>
      ))}
    </select>
  );
}

/** „zapas 40” pod licznikiem magazynka (etap 46c); zero świeci jak pusty magazynek. */
export function AmmoStockNote({ stock }: { stock: number }) {
  return (
    <span
      className={`weapon-ammo-stock${stock === 0 ? ' weapon-ammo-stock--empty' : ''}`}
      title="Naboje tego rodzaju w ekwipunku — z nich przeładowujesz."
    >
      zapas {stock}
    </span>
  );
}
