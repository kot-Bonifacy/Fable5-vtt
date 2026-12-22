import {
  type CpredArmorRow,
  ARMOR_LOCATIONS,
  ARMOR_HEAD_AND_BODY_LABEL,
  CPRED_SIGHTING_CASING_PLACE,
  ARMOR_LOCATION_LABELS,
  effectiveArmor,
  cpredIsCasingRow,
} from '@vtt/shared';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';
import { SpareArmorRow, WornArmorRow, type ArmorDesk } from './ArmorRow.js';

/** Część pancerza, którą rysuje pas pancerza (03.11.2026): na sobie albo w plecaku. */
type ArmorScope = 'worn' | 'pack';

/**
 * Trzy wiersze wydruku z tym, co w nich chroni. Sztuka, która chroni i głowę,
 * i korpus, stoi raz (21.12.2026, MG): dwa wiersze z dwoma „Zdejmij” czytało
 * się jak dwie kupione kurtki. Dwa zostają, gdy głowę i korpus chronią różne
 * rzeczy.
 */
function printedArmor(armor: readonly CpredArmorRow[]) {
  const slots = ARMOR_LOCATIONS.map((location) => ({
    location,
    label: ARMOR_LOCATION_LABELS[location],
    row: effectiveArmor(armor, location),
  }));
  const bodyRow = slots.find((slot) => slot.location === 'body')?.row;
  const single =
    bodyRow != null && slots.some((slot) => slot.location === 'head' && slot.row === bodyRow);
  if (!single) return slots;
  return slots
    .filter((slot) => slot.location !== 'head')
    .map((slot) =>
      slot.location === 'body'
        ? {
            ...slot,
            label: cpredIsCasingRow(bodyRow)
              ? CPRED_SIGHTING_CASING_PLACE
              : ARMOR_HEAD_AND_BODY_LABEL,
          }
        : slot,
    );
}

/**
 * Pancerz jak na wydruku: trzy wiersze — Głowa, Ciało, Tarcza (etap 27b).
 *
 * Wiersz pokazuje tę sztukę, która **naprawdę zatrzyma strzał**: wybiera ją
 * `effectiveArmor`, czyli dokładnie ta funkcja, którą czyta silnik obrażeń
 * z etapu 15 (najmocniejsza noszona w danej lokacji). Dzięki temu karta i karta
 * obrażeń nigdy nie mówią dwóch różnych rzeczy.
 *
 * Sztuki zdjęte i drugie w tej samej lokacji schodzą pod spód, do listy „reszta
 * pancerza" — bez niej trzy wiersze kłamałyby przez przemilczenie.
 *
 * Jedno odstępstwo od wydruku: kolumna „Uwagi". Papierowa karta jej tu nie ma,
 * ale nasze wiersze noszą notatkę (własną albo z kompendium), a pas broni nad
 * nimi taką kolumnę drukuje — dwie tabele jednego pasa czyta się lepiej, gdy
 * kończą się w tym samym miejscu.
 */
export function ArmorStrip({
  character,
  data,
  saveData,
  scope,
}: TabProps & {
  character: CharacterSheetView;
  /**
   * 03.11.2026 (zlecenie MG — wzór z cRPG): `worn` — trzy sloty wydruku
   * i sztuki noszone pod spodem (sekcja „Używane”), `pack` — sztuki zdjęte
   * (sekcja „Plecak”).
   */
  scope: ArmorScope;
}) {
  function write(rows: CpredArmorRow[]) {
    saveData({ armor: rows }, 'armor');
  }

  function update(rowId: string, patch: Partial<CpredArmorRow>) {
    write(data.armor.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  }

  const desk: ArmorDesk = { character, data, write, update };
  const printed = printedArmor(data.armor);
  const printedIds = new Set(printed.map((slot) => slot.row?.id).filter(Boolean));
  // Noszona, ale słabsza od wpisanej w slot — jest na postaci, więc stoi
  // w „Używanych”; zdjęta — w plecaku.
  const rest = data.armor.filter(
    (row) => !printedIds.has(row.id) && (row.equipped === false) === (scope === 'pack'),
  );

  if (scope === 'pack' && rest.length === 0) {
    return <p className="cp-loadout-empty">W plecaku nie ma pancerza.</p>;
  }

  return (
    <div className={`cp-strip cp-armor cp-armor--${scope}`}>
      {scope === 'worn' && (
        <table className="cp-table armor-table">
          <thead>
            <tr>
              <th className="armor-name-head">Pancerz</th>
              <th style={{ width: '5rem' }}>OB</th>
              <th style={{ width: '3.5rem' }}>Kara</th>
              <th>Uwagi</th>
              <th style={{ width: '3.4rem' }} />
            </tr>
          </thead>
          <tbody>
            {printed.map(({ location, label, row }) => (
              <WornArmorRow key={location} desk={desk} label={label} row={row} />
            ))}
          </tbody>
        </table>
      )}

      {scope === 'worn' && <p className="cp-note">Kara dotyczy REF, ZW i RUCHU</p>}

      {rest.length > 0 && (
        <>
          {scope === 'worn' && (
            <div
              className="cp-bar cp-bar--sub"
              title="Noszone, ale słabsze od sztuki w tym samym miejscu — kulę zatrzymuje mocniejsza"
            >
              Pod spodem ({rest.length})
            </div>
          )}
          <table className="cp-table armor-table armor-table--rest">
            <tbody>
              {rest.map((row) => (
                <SpareArmorRow key={row.id} desk={desk} row={row} />
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
