import {
  type ArmorLocation,
  type CpredArmorRow,
  ARMOR_LOCATIONS,
  ARMOR_HEAD_AND_BODY_LABEL,
  CPRED_SIGHTING_CASING_PLACE,
  armorPieceName,
  ARMOR_LOCATION_LABELS,
  ROLE_GM,
  cpredItemUpgradeProblem,
  cpredStampItemRow,
  effectiveArmor,
  cpredArmorRepairSkillId,
  cpredFieldRepairMinutes,
  cpredRepairSkillName,
  cpredSheetFabrication,
  cpredIsCasingRow,
  cpredIsChromeArmorRow,
  cpredIsChromePlatingRow,
} from '@vtt/shared';
import { ArmorRepairButton } from '../RepairWork.js';
import { endFieldRepair, wearArmor } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { newRowId } from '../../row-id.js';
import { MapDropHandle } from '../exchange/map-drop-item.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import { loadFieldRepairCup } from '../../stores/rollStore.js';
import { ItemIcon, useRowIcon } from '../ItemIcons.js';
import type { TabProps } from './tab-props.js';
import { useAskRemoval, RemoveItemButton, latestData } from './ask-removal.js';
import { ChromePlatingName, ChromeShieldName, ChromeShieldActions } from './chrome-armor.js';
import { ArmorSp, ArmorPenalty } from './armor-fields.js';

/** Część pancerza, którą rysuje pas pancerza (03.11.2026): na sobie albo w plecaku. */
type ArmorScope = 'worn' | 'pack';

/** Wartość listy lokacji dla kurtki z kapturem (24.11.2026) — nie jest `ArmorLocation`. */
const ARMOR_HOOD_OPTION = 'head+body';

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
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const registry = useCharacterStore((s) => s.registry);
  const compendiumEntries = useCompendiumStore((s) => s.entries);
  const rowIcon = useRowIcon();
  const askRemoval = useAskRemoval();
  // Poziom Specjalizacji Naprawa decyduje, czy „Prowizorka" ma się w ogóle
  // pokazać. Akcję w walce bierze serwer od figury tej karty (71c0, #84).
  const repair = cpredSheetFabrication(data, registry).repair;

  function write(rows: CpredArmorRow[]) {
    saveData({ armor: rows }, 'armor');
  }

  /** „Zwiększasz OB przedmiotu o 1" (s. 148) ręką MG — Test Technika robi to samo na serwerze. */
  function upgradeSp(row: CpredArmorRow) {
    write(cpredStampItemRow(data.armor, row.id, 'armorSp', newRowId));
  }

  function update(rowId: string, patch: Partial<CpredArmorRow>) {
    write(data.armor.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  }

  // Sztuka, która chroni i głowę, i korpus, stoi raz (21.12.2026, MG): dwa
  // wiersze z dwoma „Zdejmij” czytało się jak dwie kupione kurtki. Dwa zostają,
  // gdy głowę i korpus chronią różne rzeczy.
  const slots = ARMOR_LOCATIONS.map((location) => ({
    location,
    label: ARMOR_LOCATION_LABELS[location],
    row: effectiveArmor(data.armor, location),
  }));
  const bodyRow = slots.find((slot) => slot.location === 'body')?.row;
  const single =
    bodyRow != null && slots.some((slot) => slot.location === 'head' && slot.row === bodyRow);
  const printed = single
    ? slots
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
        )
    : slots;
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
              <tr key={location}>
                <td className="armor-slot-cell">
                  <span className="cp-armor-slot">{label}</span>
                  {row && cpredIsCasingRow(row) ? (
                    // Obudowa maszyny (26.11.2026) — część figury, nie przedmiot:
                    // bez uchwytu „na mapę” i bez „Zdejmij”, nazwa stała.
                    <span className="item-name-cell">
                      <ItemIcon icon="casing" />
                      <span
                        className="weapon-innate-name"
                        title="Pancerna obudowa jest częścią maszyny — nie zdejmuje się jej, nie oddaje ani nie łupi. Zużywa się od trafień jak każdy pancerz."
                      >
                        {row.name}
                      </span>
                    </span>
                  ) : row && cpredIsChromePlatingRow(row) ? (
                    <ChromePlatingName row={row} />
                  ) : row && cpredIsChromeArmorRow(row) ? (
                    <ChromeShieldName row={row} />
                  ) : row ? (
                    <span className="item-name-cell">
                      <MapDropHandle
                        characterId={character.id}
                        source={{
                          ref: { list: 'armor', rowId: row.id },
                          name: row.name,
                          icon: rowIcon('armor', { ...row, armorLocation: row.location }),
                        }}
                      >
                        <ItemIcon
                          icon={rowIcon('armor', { ...row, armorLocation: row.location })}
                        />
                      </MapDropHandle>
                      <input
                        type="text"
                        maxLength={64}
                        value={row.name}
                        readOnly={!isGm}
                        {...(isGm ? {} : { title: 'Nazwę pancerza zmienia MG.' })}
                        onChange={(e) => update(row.id, { name: e.target.value })}
                        aria-label={`Pancerz: ${label}`}
                      />
                    </span>
                  ) : null}
                  {/* Pod nazwą, jak „Dobądź” przy broni (24.10.2026): zdjęcie
                    zmienia to, co postać ma na sobie, a nie samą sztukę. */}
                  {row && cpredIsChromePlatingRow(row) ? null : row &&
                    cpredIsChromeArmorRow(row) ? (
                    <ChromeShieldActions characterId={character.id} row={row} data={data} />
                  ) : row && !cpredIsCasingRow(row) ? (
                    <div className="armor-wear">
                      <button
                        type="button"
                        className="small-button"
                        title="Sztuka wraca do plecaka i przestaje chronić. W walce kosztuje Akcję."
                        onClick={() => void wearArmor(character.id, row.id, 'remove')}
                      >
                        Zdejmij
                      </button>
                    </div>
                  ) : null}
                </td>
                {row ? (
                  <>
                    <td className="armor-sp-cell">
                      <ArmorSp row={row} update={update} />
                    </td>
                    <td>
                      <ArmorPenalty row={row} update={update} />
                    </td>
                    <td>
                      <input
                        type="text"
                        maxLength={200}
                        value={row.notes}
                        onChange={(e) => update(row.id, { notes: e.target.value })}
                        aria-label="Uwagi o pancerzu"
                      />
                    </td>
                    <td className="armor-actions">
                      {/* Etap 30b — Prowizorka Technika (s. 147). Guzik pojawia
                        się tylko przy starciu OB i tylko Technikowi z punktem
                        w Naprawie; od 71c0 ładuje Test do kubka, a raz zużyta
                        łata blokuje następną do pełnej naprawy. */}
                      {row.fieldRepair ? (
                        <button
                          type="button"
                          className="small-button"
                          title={
                            row.fieldRepair.expiresAtMinute !== undefined
                              ? // Etap 71d1 (G12): łata puszcza sama z zegarem.
                                `Prowizorka na ${row.fieldRepair.minutes} min — puści sama, gdy minie ten czas (OB wraca do ${row.fieldRepair.restoredFrom}). Kliknij, jeśli puściła wcześniej.`
                              : `Prowizorka na ${row.fieldRepair.minutes} min — kliknij, gdy puści (OB wraca do ${row.fieldRepair.restoredFrom})`
                          }
                          onClick={() => void endFieldRepair(character.id, row.id)}
                        >
                          Koniec prowizorki
                        </button>
                      ) : repair > 0 && row.spCurrent < row.sp && row.fieldRepairSpent ? (
                        <button
                          type="button"
                          className="small-button"
                          disabled
                          title="Prowizorka tej sztuki już raz puściła — kolejna dopiero po pełnej naprawie (s. 147)."
                        >
                          Prowizorka
                        </button>
                      ) : repair > 0 && row.spCurrent < row.sp ? (
                        <button
                          type="button"
                          className="small-button"
                          title={`Prowizorka: Test TECH + ${cpredRepairSkillName(registry, cpredArmorRepairSkillId(row))} + Naprawa ${repair} przeciw PT naprawy tej rzeczy — kubek. Udana daje pełne OB na ${cpredFieldRepairMinutes(repair)} min. W walce kosztuje Akcję.`}
                          onClick={() =>
                            loadFieldRepairCup(
                              { characterId: character.id, characterName: character.name },
                              row.id,
                              data,
                              registry,
                            )
                          }
                        >
                          Prowizorka
                        </button>
                      ) : null}
                      {/* Etap 71c2: zwykła naprawa Testem — każda postać, poza walką. */}
                      <ArmorRepairButton character={character} data={data} row={row} />
                      {/* Etap 48c: OB zmienia MG — także po Ulepszaniu Technika. */}
                      {isGm && !cpredItemUpgradeProblem('armorSp', { kind: 'armor', row }) && (
                        <button
                          type="button"
                          className="small-button"
                          title="Ulepszanie: +1 OB (s. 148). Jeden przedmiot można ulepszyć tylko raz."
                          aria-label="Ulepsz: +1 OB"
                          onClick={() => upgradeSp(row)}
                        >
                          +1 OB
                        </button>
                      )}
                      {!cpredIsChromeArmorRow(row) && (
                        <RemoveItemButton
                          label={`Usuń: ${row.name}`}
                          onClick={() =>
                            askRemoval(row.name, () =>
                              write(
                                latestData(character.id, data).armor.filter((r) => r.id !== row.id),
                              ),
                            )
                          }
                        />
                      )}
                    </td>
                  </>
                ) : (
                  <td colSpan={4} className="armor-empty">
                    nic tu nie chroni
                  </td>
                )}
              </tr>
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
                <tr key={row.id} className={row.equipped === false ? 'armor-row--stowed' : ''}>
                  <td className="armor-slot-cell">
                    {cpredIsChromePlatingRow(row) ? (
                      <>
                        <span className="cp-armor-slot">{ARMOR_LOCATION_LABELS[row.location]}</span>
                        <ChromePlatingName row={row} />
                        <div className="armor-wear">
                          <span
                            className="armor-weaker"
                            title="Pancerz z chromu pod skórą, słabszy od sztuki noszonej na wierzchu — kulę zatrzymuje mocniejsza, ale trafienie zdziera obie"
                          >
                            słabsza
                          </span>
                        </div>
                      </>
                    ) : cpredIsChromeArmorRow(row) ? (
                      <>
                        <span className="cp-armor-slot">{ARMOR_LOCATION_LABELS[row.location]}</span>
                        <ChromeShieldName row={row} />
                        <ChromeShieldActions characterId={character.id} row={row} data={data} />
                      </>
                    ) : (
                      <>
                        <select
                          value={row.coversHead ? ARMOR_HOOD_OPTION : row.location}
                          onChange={(e) => {
                            // „Głowa i korpus” (24.11.2026) to kurtka z kapturem:
                            // stoi na korpusie i chroni też głowę jednym OB.
                            const hood = e.target.value === ARMOR_HOOD_OPTION;
                            const location = hood ? 'body' : (e.target.value as ArmorLocation);
                            // Kurtka przeniesiona na samą głowę nosi „(głowa)” w nazwie
                            // (24.11.2026) — przenosiny ją dokładają albo zdejmują.
                            // Wiersz spoza katalogu zostaje z nazwą, którą wpisał MG.
                            const entry = row.compendiumId
                              ? compendiumEntries[row.compendiumId]
                              : undefined;
                            const fits = entry?.category === 'armor' ? entry.locations : undefined;
                            const { coversHead: _hood, ...rest } = row;
                            write(
                              data.armor.map((other) =>
                                other.id === row.id
                                  ? {
                                      ...rest,
                                      location,
                                      ...(hood ? { coversHead: true as const } : {}),
                                      ...(fits
                                        ? { name: armorPieceName(row.name, location, fits) }
                                        : {}),
                                    }
                                  : other,
                              ),
                            );
                          }}
                          aria-label="Lokacja pancerza"
                        >
                          {ARMOR_LOCATIONS.map((id) => (
                            <option key={id} value={id}>
                              {ARMOR_LOCATION_LABELS[id]}
                            </option>
                          ))}
                          <option value={ARMOR_HOOD_OPTION}>{ARMOR_HEAD_AND_BODY_LABEL}</option>
                        </select>
                        <span className="item-name-cell">
                          <MapDropHandle
                            characterId={character.id}
                            source={{
                              ref: { list: 'armor', rowId: row.id },
                              name: row.name,
                              icon: rowIcon('armor', { ...row, armorLocation: row.location }),
                            }}
                          >
                            <ItemIcon
                              icon={rowIcon('armor', { ...row, armorLocation: row.location })}
                            />
                          </MapDropHandle>
                          <input
                            type="text"
                            maxLength={64}
                            value={row.name}
                            readOnly={!isGm}
                            {...(isGm ? {} : { title: 'Nazwę pancerza zmienia MG.' })}
                            onChange={(e) => update(row.id, { name: e.target.value })}
                            aria-label="Nazwa pancerza"
                          />
                        </span>
                        {/* Sztuka noszona, która i tak stoi tutaj, jest słabsza od
                        wydrukowanej — mówimy to wprost, zamiast zostawiać MG
                        z pytaniem, czemu jej nie widać wyżej. Pod nazwą, jak
                        „Dobądź” przy broni (24.10.2026). */}
                        <div className="armor-wear">
                          {row.equipped === false ? (
                            <button
                              type="button"
                              className="small-button"
                              title="Zakładasz sztukę — wraca na swoje miejsce w „Używanych” i chroni. W walce kosztuje Akcję, a zajęte miejsce trzeba najpierw zwolnić."
                              onClick={() => void wearArmor(character.id, row.id, 'wear')}
                            >
                              Załóż
                            </button>
                          ) : (
                            <>
                              <span
                                className="armor-weaker"
                                title="Noszona, ale słabsza od wpisanej wyżej"
                              >
                                słabsza
                              </span>
                              <button
                                type="button"
                                className="small-button"
                                title="Sztuka wraca do plecaka. W walce kosztuje Akcję."
                                onClick={() => void wearArmor(character.id, row.id, 'remove')}
                              >
                                Zdejmij
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </td>
                  <td className="armor-sp-cell">
                    <ArmorSp row={row} update={update} />
                  </td>
                  <td>
                    <ArmorPenalty row={row} update={update} />
                  </td>
                  <td>
                    <input
                      type="text"
                      maxLength={200}
                      value={row.notes}
                      onChange={(e) => update(row.id, { notes: e.target.value })}
                      aria-label="Uwagi o pancerzu"
                    />
                  </td>
                  <td className="armor-actions">
                    <ArmorRepairButton character={character} data={data} row={row} />
                    {!cpredIsChromeArmorRow(row) && (
                      <RemoveItemButton
                        label={`Usuń: ${row.name}`}
                        onClick={() =>
                          askRemoval(row.name, () =>
                            write(
                              latestData(character.id, data).armor.filter((r) => r.id !== row.id),
                            ),
                          )
                        }
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
