import { useState } from 'react';
import {
  type CompendiumEntry,
  type CpredCharacterData,
  type ResolvedWeapon,
  ROLE_GM,
  purchasedSheetRow,
  cpredIsBareHandsRow,
  cpredIsChromeWeaponRow,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { newRowId } from '../../row-id.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';
import type { StartRoll } from './start-roll.js';
import { WeaponCatalogPicker } from './WeaponCatalogPicker.js';
import { useWeaponDesk, type WeaponScope } from './weapon-desk.js';
import { WeaponRow } from './WeaponRow.js';

/**
 * Pas broni ze strony pierwszej: `BROŃ · OBR. · AMUNICJA · LA · UWAGI`
 * (stage 16, przeprowadzka i skóra w 27b).
 *
 * Beyond editing the row it is the place combat starts from: „Atak"/„Seria"/
 * „Zapora" arm the map's crosshair, and the next click on a token loads the cup.
 * Which buttons appear follows the weapon's catalogue entry — only a weapon
 * whose type has autofire can fire a burst.
 */
export function WeaponStrip({
  character,
  data,
  saveData,
  startRoll,
  scope,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
  saveData: TabProps['saveData'];
  startRoll: StartRoll;
  /**
   * Którą część listy broni rysuje ten pas (03.11.2026, zlecenie MG — wzór
   * z cRPG): `hands` — slot „Ręce” w sekcji „Używane” (broń dobyta i gołe
   * ręce), `pack` — „Plecak” (cała reszta, z „Dobądź”). Ta sama tabela
   * z tymi samymi czynnościami, żeby broń w rękach nie traciła ataku,
   * magazynka ani dodatków przez to, że stoi w innej sekcji.
   */
  scope: WeaponScope;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const desk = useWeaponDesk(character, data, saveData);
  const { inHands, updateRow } = desk;
  /**
   * Otwarty wybór broni z katalogu (naprawa 31.08): `null` — zamknięty,
   * `{ rowId: null }` — dopisuje nowy wiersz, `{ rowId }` — wiąże istniejący.
   */
  const [picking, setPicking] = useState<{ rowId: string | null } | null>(null);

  // Etap 79e1: cyberbroń stoi „pod ręką” jak pięść — w sekcji „Ręce”.
  const shownRows = data.weapons.filter(
    (row) =>
      (cpredIsBareHandsRow(row) || cpredIsChromeWeaponRow(row) || inHands.includes(row.id)) ===
      (scope === 'hands'),
  );

  /**
   * Bierze broń z katalogu — nowym wierszem albo wiążąc wiersz już wpisany.
   *
   * Do 31.08 „+ Broń" dokładała pusty wiersz z samą nazwą, a taka broń nie
   * strzelała: bez `compendiumId` planer nie ma jak dojść do typu broni, a więc
   * do tabeli zasięgów, i odmawiał zdaniem „Ta broń nie ma tabeli zasięgów".
   * Pole nazwy wyglądało przy tym jak pole z podpowiedziami, a nim nie było.
   *
   * Wiersz budujemy tym samym `purchasedSheetRow`, którym buduje go zakup
   * i „Dodaj za darmo" — łup, zakup i ręka MG mają być tym samym wierszem.
   * Wiązanie istniejącego **zostawia nazwę i uwagi** (przezwisko broni jest
   * własnością gracza), a liczby bierze z katalogu, bo to one mają się zgadzać
   * z wybranym modelem. Magazynek nie rośnie przy wiązaniu w środku walki.
   */
  function takeFromCatalogue(entry: CompendiumEntry, picked: ResolvedWeapon | null) {
    const target = picking?.rowId ?? null;
    setPicking(null);
    const built = purchasedSheetRow(entry, picked, newRowId());
    if (!built || built.list !== 'weapons') return;
    if (target === null) {
      saveData({ weapons: [...data.weapons, built.row] }, 'weapons');
      return;
    }
    const row = data.weapons.find((candidate) => candidate.id === target);
    if (!row) return;
    const magazine = built.row.ammoMax;
    updateRow(target, {
      compendiumId: entry.id,
      damage: built.row.damage,
      ammoMax: magazine,
      ammoCurrent: row.ammoMax > 0 ? Math.min(row.ammoCurrent, magazine) : magazine,
      ammoType: built.row.ammoType,
      rof: built.row.rof,
    });
  }

  return (
    <div className={`cp-strip cp-weapons cp-weapons--${scope}`}>
      {scope === 'hands' && inHands.length === 0 && (
        <p className="cp-loadout-empty" data-testid="hands-empty">
          Puste ręce — broń dobywa się z plecaka niżej (bez Akcji, póki ręce są wolne).
        </p>
      )}
      {scope === 'pack' && shownRows.length === 0 && (
        <p className="cp-loadout-empty">W plecaku nie ma broni.</p>
      )}
      {shownRows.length > 0 && (
        <table className="cp-table weapon-table">
          <thead>
            {/* Nagłówki dokładnie z wydruku; „Atak" i kosz to nasze dwie kolumny
                więcej — karta papierowa nie ma czym strzelać. */}
            <tr>
              <th>Broń</th>
              <th style={{ width: '5.5rem' }}>Obr.</th>
              <th style={{ width: '7rem' }}>Amunicja</th>
              <th style={{ width: '3.5rem' }}>LA</th>
              <th>Uwagi</th>
              <th className="weapon-actions-head">Atak</th>
              <th style={{ width: '2rem' }} />
            </tr>
          </thead>
          <tbody>
            {shownRows.map((row) => (
              <WeaponRow
                key={row.id}
                desk={desk}
                row={row}
                scope={scope}
                startRoll={startRoll}
                onBind={() => setPicking({ rowId: row.id })}
              />
            ))}
          </tbody>
        </table>
      )}
      {/* Etap 48c (decyzja MG z 10.10): broń przychodzi graczowi z zakupu,
          wymiany, łupu, kreatora i od MG — „+ Broń z katalogu” to skrót MG
          (to samo co „Dodaj za darmo” w Kompendium). Nowa broń trafia do
          plecaka, więc guzik stoi tam (03.11.2026). */}
      {isGm && scope === 'pack' && (
        <button
          type="button"
          className="cp-add"
          title="Broń bierze się z katalogu — stamtąd przychodzi tabela zasięgów, bez której nic nie wystrzeli. Za darmo, jak „Dodaj za darmo” w Kompendium."
          onClick={() => setPicking({ rowId: null })}
        >
          + Broń z katalogu
        </button>
      )}
      {picking && (
        <WeaponCatalogPicker
          binding={picking.rowId !== null}
          onPick={takeFromCatalogue}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
