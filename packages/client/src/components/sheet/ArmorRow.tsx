import {
  type ArmorLocation,
  type CpredArmorRow,
  ARMOR_LOCATIONS,
  ARMOR_HEAD_AND_BODY_LABEL,
  armorPieceName,
  ARMOR_LOCATION_LABELS,
  ROLE_GM,
  cpredItemUpgradeProblem,
  cpredStampItemRow,
  cpredArmorRepairSkillId,
  cpredFieldRepairMinutes,
  cpredRepairSkillName,
  cpredSheetFabrication,
  cpredIsCasingRow,
  cpredIsChromeArmorRow,
  cpredIsChromePlatingRow,
  type CpredCharacterData,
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
import { useAskRemoval, RemoveItemButton, latestData } from './ask-removal.js';
import { ChromePlatingName, ChromeShieldName, ChromeShieldActions } from './chrome-armor.js';
import { ArmorSp, ArmorPenalty } from './armor-fields.js';

/** Wartość listy lokacji dla kurtki z kapturem (24.11.2026) — nie jest `ArmorLocation`. */
const ARMOR_HOOD_OPTION = 'head+body';

/** Karta i zapis listy pancerza — to samo dla każdej sztuki w pasie. */
export interface ArmorDesk {
  character: CharacterSheetView;
  data: CpredCharacterData;
  write: (rows: CpredArmorRow[]) => void;
  update: (rowId: string, patch: Partial<CpredArmorRow>) => void;
}

interface PieceProps {
  desk: ArmorDesk;
  row: CpredArmorRow;
}

/** Miniatura z uchwytem „na mapę” i nazwa sztuki, którą da się zdjąć. */
function ArmorName({ desk, row, label }: PieceProps & { label: string }) {
  const { character, update } = desk;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const rowIcon = useRowIcon();
  return (
    <span className="item-name-cell">
      <MapDropHandle
        characterId={character.id}
        source={{
          ref: { list: 'armor', rowId: row.id },
          name: row.name,
          icon: rowIcon('armor', { ...row, armorLocation: row.location }),
        }}
      >
        <ItemIcon icon={rowIcon('armor', { ...row, armorLocation: row.location })} />
      </MapDropHandle>
      <input
        type="text"
        maxLength={64}
        value={row.name}
        readOnly={!isGm}
        {...(isGm ? {} : { title: 'Nazwę pancerza zmienia MG.' })}
        onChange={(e) => update(row.id, { name: e.target.value })}
        aria-label={label}
      />
    </span>
  );
}

function ArmorNotes({ desk, row }: PieceProps) {
  const { update } = desk;
  return (
    <input
      type="text"
      maxLength={200}
      value={row.notes}
      onChange={(e) => update(row.id, { notes: e.target.value })}
      aria-label="Uwagi o pancerzu"
    />
  );
}

function RemoveArmor({ desk, row }: PieceProps) {
  const { character, data, write } = desk;
  const askRemoval = useAskRemoval();
  if (cpredIsChromeArmorRow(row)) return null;
  return (
    <RemoveItemButton
      label={`Usuń: ${row.name}`}
      onClick={() =>
        askRemoval(row.name, () =>
          write(latestData(character.id, data).armor.filter((r) => r.id !== row.id)),
        )
      }
    />
  );
}

/**
 * Prowizorka Technika (etap 30b, s. 147). Guzik pojawia się tylko przy starciu
 * OB i tylko Technikowi z punktem w Naprawie; od 71c0 ładuje Test do kubka,
 * a raz zużyta łata blokuje następną do pełnej naprawy.
 */
function FieldRepair({ desk, row }: PieceProps) {
  const { character, data } = desk;
  const registry = useCharacterStore((s) => s.registry);
  // Poziom Specjalizacji Naprawa decyduje, czy „Prowizorka" ma się w ogóle
  // pokazać. Akcję w walce bierze serwer od figury tej karty (71c0, #84).
  const repair = cpredSheetFabrication(data, registry).repair;
  return row.fieldRepair ? (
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
  ) : null;
}

/** Jeden z trzech wierszy wydruku: miejsce i sztuka, która w nim zatrzyma strzał. */
export function WornArmorRow({
  desk,
  label,
  row,
}: {
  desk: ArmorDesk;
  label: string;
  row: CpredArmorRow | null;
}) {
  const { character, data, write, update } = desk;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);

  /** „Zwiększasz OB przedmiotu o 1" (s. 148) ręką MG — Test Technika robi to samo na serwerze. */
  function upgradeSp(row: CpredArmorRow) {
    write(cpredStampItemRow(data.armor, row.id, 'armorSp', newRowId));
  }

  return (
    <tr>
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
          <ArmorName desk={desk} row={row} label={`Pancerz: ${label}`} />
        ) : null}
        {/* Pod nazwą, jak „Dobądź” przy broni (24.10.2026): zdjęcie
            zmienia to, co postać ma na sobie, a nie samą sztukę. */}
        {row && cpredIsChromePlatingRow(row) ? null : row && cpredIsChromeArmorRow(row) ? (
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
            <ArmorNotes desk={desk} row={row} />
          </td>
          <td className="armor-actions">
            <FieldRepair desk={desk} row={row} />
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
            <RemoveArmor desk={desk} row={row} />
          </td>
        </>
      ) : (
        <td colSpan={4} className="armor-empty">
          nic tu nie chroni
        </td>
      )}
    </tr>
  );
}

/** Lokacja sztuki spoza trzech wierszy — MG i gracz przestawiają ją listą. */
function ArmorLocationSelect({ desk, row }: PieceProps) {
  const { data, write } = desk;
  const compendiumEntries = useCompendiumStore((s) => s.entries);
  return (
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
        const entry = row.compendiumId ? compendiumEntries[row.compendiumId] : undefined;
        const fits = entry?.category === 'armor' ? entry.locations : undefined;
        const { coversHead: _hood, ...rest } = row;
        write(
          data.armor.map((other) =>
            other.id === row.id
              ? {
                  ...rest,
                  location,
                  ...(hood ? { coversHead: true as const } : {}),
                  ...(fits ? { name: armorPieceName(row.name, location, fits) } : {}),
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
  );
}

/** Sztuka spoza trzech wierszy: noszona pod spodem albo zdjęta do plecaka. */
export function SpareArmorRow({ desk, row }: PieceProps) {
  const { character, data, update } = desk;
  return (
    <tr className={row.equipped === false ? 'armor-row--stowed' : ''}>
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
            <ArmorLocationSelect desk={desk} row={row} />
            <ArmorName desk={desk} row={row} label="Nazwa pancerza" />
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
                  <span className="armor-weaker" title="Noszona, ale słabsza od wpisanej wyżej">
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
        <ArmorNotes desk={desk} row={row} />
      </td>
      <td className="armor-actions">
        <ArmorRepairButton character={character} data={data} row={row} />
        <RemoveArmor desk={desk} row={row} />
      </td>
    </tr>
  );
}
