import {
  type CpredGearRow,
  cpredChromeModOf,
  cpredGearLightProfile,
  cpredSetGearConnected,
  cpredChromeRequirementNote,
  describeCpredChromeMod,
} from '@vtt/shared';
import { MapDropHandle } from '../exchange/map-drop-item.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import { ItemIcon, useRowIcon } from '../ItemIcons.js';
import type { TabProps } from './tab-props.js';
import { latestData } from './ask-removal.js';

/**
 * Sprzęt, który zmienia liczby karty (etap 59a): Skaner medyczny i Techskaner
 * w plecaku, egzoszkielet z „Podłącz” i gogle z „Załóż” (etap 85).
 *
 * Osobna sekcja pod tabelą z tego samego powodu co dawki wyżej: wiersz jest
 * zwykłym wyposażeniem, a różni się jednym — robi coś z rzutami. Podłączenie
 * przełącza właściciel jak założenie pancerza; serwer przepuszcza je łatą.
 * Znika, kiedy w plecaku nie ma niczego takiego.
 */
export function GearChromeSection({ data, saveData }: Pick<TabProps, 'data' | 'saveData'>) {
  const registry = useCharacterStore((s) => s.registry);
  // Podłączony egzoszkielet stoi w „Używanych” (`GearInUse`) — tu zostaje
  // to, co działa z plecaka, i egzoszkielet do podłączenia.
  const rows = data.gear.flatMap((row) => {
    const mod = cpredChromeModOf(row, 'gear');
    return mod && row.qty > 0 && row.connected !== true ? [{ row, mod }] : [];
  });
  if (rows.length === 0) return null;
  const skillName = (id: string) => registry.skills.find((skill) => skill.id === id)?.name ?? id;

  function setConnected(rowId: string, connected: boolean) {
    saveData(
      {
        // Gogle są jedne na oczach — założenie drugich zdejmuje pierwsze.
        gear: cpredSetGearConnected(data.gear, rowId, connected),
      },
      'gear',
    );
  }

  return (
    <div className="cp-panel cp-doses cp-gear-chrome">
      <div className="cp-field cp-field--notch cp-doses-target-field">
        <span className="cp-label">Sprzęt z premią</span>
      </div>
      <ul className="cp-doses-list">
        {rows.map(({ row, mod }) => {
          const note = mod.needsConnected ? cpredChromeRequirementNote(mod, data) : null;
          return (
            <li key={row.id}>
              <span className="cp-doses-name">
                {row.name}
                <span className="cyberware-effect">
                  {describeCpredChromeMod(mod, skillName)}
                  {mod.needsConnected ? (mod.worn ? ' — po założeniu' : ' — po podłączeniu') : ''}
                </span>
                {note && (
                  <span
                    className="cyberware-effect cyberware-effect--warn"
                    title="Wymaganie z opisu sprzętu — VTT go nie egzekwuje, decyduje MG"
                  >
                    {note}
                  </span>
                )}
              </span>
              {mod.needsConnected && (
                <button
                  type="button"
                  className="small-button"
                  title={
                    mod.worn
                      ? 'Załóż na oczy — tryb włączasz potem w rządku „Wzrok” na belce postaci'
                      : 'Podłącz egzoszkielet — BC do rzutów, obrażeń wręcz i Zwarcia; PW i Przeżywalność bez zmian'
                  }
                  onClick={() => setConnected(row.id, true)}
                >
                  {mod.worn ? 'Załóż' : 'Podłącz'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Czy wiersz wyposażenia jest w użyciu (03.11.2026): zapalona latarka w ręce,
 * podłączony egzoszkielet albo gogle na oczach (etap 85). Taki wiersz stoi w „Używanych”, nie w plecaku.
 */
export function cpredGearInUse(row: CpredGearRow): boolean {
  return row.lit === true || row.connected === true;
}

/**
 * Zapis tabeli, która widzi tylko część listy: wiersze ukryte (`hidden`) wracają
 * na swoje miejsca z `current`, widoczne biorą postać z `shown` (zmienione,
 * usunięte), a nowe w `shown` idą na koniec.
 */
export function withRowsInUse<T extends { id: string }>(
  current: readonly T[],
  shown: readonly T[],
  hidden: (row: T) => boolean,
): T[] {
  const byId = new Map(shown.map((row) => [row.id, row]));
  const known = new Set(current.map((row) => row.id));
  const merged: T[] = [];
  for (const row of current) {
    if (hidden(row)) merged.push(row);
    else if (byId.has(row.id)) merged.push(byId.get(row.id)!);
  }
  for (const row of shown) if (!known.has(row.id)) merged.push(row);
  return merged;
}

/**
 * Slot „Sprzęt w użyciu” sekcji „Używane” (03.11.2026): latarka w ręce
 * i podłączony egzoszkielet, z guzikiem, który odkłada je do plecaka. Znika,
 * gdy nic takiego nie jest w użyciu — dobywa się je z tabeli wyposażenia.
 */
export function GearInUse({
  character,
  data,
  saveData,
}: TabProps & { character: CharacterSheetView }) {
  const registry = useCharacterStore((s) => s.registry);
  const rowIcon = useRowIcon();
  const rows = data.gear.filter((row) => row.qty > 0 && cpredGearInUse(row));
  if (rows.length === 0) return null;
  const skillName = (id: string) => registry.skills.find((skill) => skill.id === id)?.name ?? id;

  function putAway(rowId: string) {
    saveData(
      {
        gear: latestData(character.id, data).gear.map((row) => {
          if (row.id !== rowId) return row;
          const { lit: _lit, connected: _connected, ...rest } = row;
          return rest as CpredGearRow;
        }),
      },
      'gear',
    );
  }

  return (
    <div className="cp-loadout-slot cp-loadout-slot--wide">
      <div className="cp-bar cp-bar--sub cp-loadout-slot-title">Sprzęt w użyciu</div>
      <div className="cp-strip">
        <table className="cp-table cp-table--items cp-loadout-gear">
          <thead>
            <tr>
              <th style={{ width: '35%' }}>Wyposażenie</th>
              <th>Działanie</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const light = row.lit === true ? cpredGearLightProfile(row) : null;
              const mod = row.connected === true ? cpredChromeModOf(row, 'gear') : null;
              const icon = rowIcon('gear', row);
              return (
                <tr key={row.id}>
                  <td>
                    <span className="item-name-cell">
                      <MapDropHandle
                        characterId={character.id}
                        source={{ ref: { list: 'gear', rowId: row.id }, name: row.name, icon }}
                      >
                        {icon ? <ItemIcon icon={icon} /> : undefined}
                      </MapDropHandle>
                      <span className="cp-loadout-gear-name">{row.name}</span>
                    </span>
                    {/* Pod nazwą, jak „Schowaj” przy broni w rękach. */}
                    <div className="gear-hands">
                      <button
                        type="button"
                        className="small-button"
                        title={
                          light
                            ? 'Zgaś i schowaj do plecaka — figura na mapie przestaje świecić'
                            : mod?.worn
                              ? 'Zdejmij do plecaka — jeśli nie masz czym innym tak patrzeć, wzrok wraca do zwykłego'
                              : 'Odłącz egzoszkielet — BC wraca do tej z karty'
                        }
                        onClick={() => putAway(row.id)}
                      >
                        {light ? 'Schowaj' : mod?.worn ? 'Zdejmij' : 'Odłącz'}
                      </button>
                    </div>
                  </td>
                  <td className="cp-loadout-gear-state">
                    {light
                      ? `W ręce, świeci — jasno ${light.brightM} m, mrok ${light.dimM} m.`
                      : mod
                        ? `${mod.worn ? 'Na oczach' : 'Podłączony'} — ${describeCpredChromeMod(mod, skillName)}.`
                        : 'W użyciu.'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Latarka w ręce (31.10.2026): „Dobądź” pod nazwą każdego wiersza plecaka,
 * który świeci (`cpredGearLightProfile`), jak przy broni (zlecenie MG — panel
 * „Światło” pod tabelą był nie do znalezienia). Serwer niesie zapaloną latarkę
 * na światło figur tej karty; przełącznik latarki na mapie zapisuje to samo
 * pole. W ręce świeci jedna: dobycie drugiej chowa pierwszą. Bez kosztu Akcji —
 * latarka nie zajmuje ręki w `CPRED_HANDS` (patrz `lightgear.ts`). Zapalona
 * stoi od 03.11.2026 w „Używanych” (`GearInUse`) i tam ma „Schowaj”.
 */
export function GearLightHands({
  row,
  data,
  saveData,
  characterId,
}: { row: CpredGearRow; characterId: string } & Pick<TabProps, 'data' | 'saveData'>) {
  const profile = row.qty > 0 && row.lit !== true ? cpredGearLightProfile(row) : null;
  if (!profile) return null;

  function light() {
    saveData(
      {
        gear: latestData(characterId, data).gear.map((other) => {
          if (other.id === row.id) return { ...other, lit: true };
          if (other.lit !== true) return other;
          const { lit: _lit, ...rest } = other;
          return rest as CpredGearRow;
        }),
      },
      'gear',
    );
  }

  const range = `jasno ${profile.brightM} m, mrok ${profile.dimM} m`;
  return (
    <div className="gear-hands">
      <button
        type="button"
        className="small-button weapon-draw"
        title={`Wyjmij i zapal — latarka przechodzi do „Używanych”, a figura na mapie świeci (${range}); widać to na ciemnych scenach`}
        onClick={light}
      >
        Dobądź
      </button>
    </div>
  );
}
