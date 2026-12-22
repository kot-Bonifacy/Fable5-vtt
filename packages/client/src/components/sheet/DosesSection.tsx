import { useState } from 'react';
import {
  type CpredCharacterData,
  cpredBladeToxinOfRow,
  cpredCoatableWeapon,
  cpredDrugOfRow,
  cpredPharmaOfRow,
  cpredHasAirhypo,
  isWeaponEntry,
  resolveWeapon,
} from '@vtt/shared';
import { useDose, coatWeapon } from '../../socket.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { approachThen } from '../../map/map-approach.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';

/**
 * Dawki, które ta postać nosi: farmaceutyki (s. 150), od etapu 59b także
 * narkotyki uliczne i alkohol, oraz fiolki trucizny na ostrze.
 *
 * Osobna sekcja pod tabelą wyposażenia, a nie kolumna w niej: wiersz z dawką
 * **jest** zwykłym wyposażeniem (ma nazwę, ilość i uwagi, i tak się go edytuje),
 * a różni się jedną rzeczą — da się go zużyć. Guzik przy tabeli ogólnej
 * kazałby jej wiedzieć o farmaceutykach; tutaj wie o nich tylko ta lista.
 *
 * Narkotyk rozpoznaje się po wpisie kompendium i nazwie (`cpredDrugOfRow`) —
 * z półki handlarza przychodzi bez `consumable`. Znika, kiedy nie ma czego
 * podawać.
 */
export function DosesSection({
  character,
  data,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
}) {
  const tokens = useTokenStore((s) => s.tokens);
  const entries = useCompendiumStore((s) => s.entries);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const [targetId, setTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [bladeFor, setBladeFor] = useState<Record<string, string>>({});
  const doses = data.gear.filter(
    (row) => row.consumable || cpredDrugOfRow(row) || cpredPharmaOfRow(row),
  );
  const vials = data.gear.filter((row) => !row.consumable && cpredBladeToxinOfRow(row));
  if (doses.length === 0 && vials.length === 0) return null;

  // „Lekka broń biała” (s. 353) — to samo pytanie, które zada serwer.
  const types = new Map(Object.entries(weaponTypeById));
  const blades = data.weapons.filter((weapon) => {
    const entry = weapon.compendiumId ? entries[weapon.compendiumId] : undefined;
    return (
      entry !== undefined &&
      isWeaponEntry(entry) &&
      cpredCoatableWeapon(entry.weaponTypeId, resolveWeapon(entry, { weaponTypeById: types }))
    );
  });

  // Własna figura to „sobie” z pierwszej pozycji — do 18.11 stała na liście
  // drugi raz, pod imieniem postaci.
  const figures = Object.values(tokens).filter(
    (token) => token.name.length > 0 && token.characterId !== character.id,
  );
  // „Siłą" (s. 150) ma sens wyłącznie przy cudzej figurze i ze strzykawką
  // bezigłową w plecaku — samemu sobie nikt się nie opiera.
  const target = targetId ? tokens[targetId] : undefined;
  const toSelf = target === undefined || target.characterId === character.id;
  const mayForce = cpredHasAirhypo(data.gear) && !toSelf;

  function give(rowId: string, hostile: boolean) {
    const to = targetId || undefined;
    const send = () => {
      setBusy(true);
      void useDose(character.id, rowId, to, hostile).finally(() => setBusy(false));
    };
    // „Podejdź sam” (20.12.2026): dawka dla kogoś z daleka — figura tej karty
    // najpierw podchodzi na wyciągnięcie ręki (w walce ruch kosztuje jak klik
    // w podłogę, sama dawka — Akcję jak dotąd). Bez figury na tej scenie
    // zasięg rozstrzyga serwer, jak dotąd.
    const patient = to ? tokens[to] : undefined;
    const injector = patient
      ? Object.values(tokens).find(
          (token) => token.characterId === character.id && token.sceneId === patient.sceneId,
        )
      : undefined;
    if (!patient || !injector) {
      send();
      return;
    }
    approachThen({ tokenId: patient.id }, send, injector.id);
  }

  function coat(rowId: string) {
    const weaponRowId = bladeFor[rowId] ?? blades[0]?.id;
    if (!weaponRowId) return;
    setBusy(true);
    void coatWeapon(character.id, rowId, weaponRowId).finally(() => setBusy(false));
  }

  return (
    <div className="cp-panel cp-doses">
      {doses.length > 0 && (
        <div className="cp-field cp-field--notch cp-doses-target-field">
          <span className="cp-label">Dawki</span>
          <label className="cp-doses-target">
            Komu:
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">sobie</option>
              {figures.map((token) => (
                <option key={token.id} value={token.id}>
                  {token.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <ul className="cp-doses-list">
        {doses.map((row) => {
          const drug = cpredDrugOfRow(row);
          const verb = !drug
            ? 'Podaj'
            : !toSelf
              ? 'Podaj'
              : drug.id === 'drug.alkohol'
                ? 'Wypij'
                : 'Zażyj';
          return (
            <li key={row.id}>
              <span className="cp-doses-name">{row.name}</span>
              <span className="cp-doses-qty">× {row.qty}</span>
              <button
                type="button"
                disabled={busy || row.qty < 1}
                title={
                  row.qty < 1
                    ? 'Nie ma już ani jednej dawki.'
                    : drug
                      ? `${drug.effect} W walce zajmuje Akcję.`
                      : `Wstrzyknięcie jednej dawki zajmuje Akcję. ${row.notes}`
                }
                onClick={() => give(row.id, false)}
              >
                {verb}
              </button>
              {mayForce && (
                <button
                  type="button"
                  disabled={busy || row.qty < 1}
                  title={`Cel się broni: Atak bronią białą strzykawką bezigłową (ZW + Broń biała) przeciw jego ZW + Unik — Akcja. Trafienie wstrzykuje dawkę, pudło ją zostawia (s. 150).`}
                  onClick={() => give(row.id, true)}
                >
                  Siłą
                </button>
              )}
            </li>
          );
        })}
        {vials.map((row) => {
          const toxin = cpredBladeToxinOfRow(row)!;
          return (
            <li key={row.id}>
              <span className="cp-doses-name">{row.name}</span>
              <span className="cp-doses-qty">× {row.qty}</span>
              {blades.length > 1 && (
                <select
                  value={bladeFor[row.id] ?? blades[0]!.id}
                  onChange={(e) => setBladeFor({ ...bladeFor, [row.id]: e.target.value })}
                  aria-label={`Na którą broń: ${row.name}`}
                >
                  {blades.map((weapon) => (
                    <option key={weapon.id} value={weapon.id}>
                      {weapon.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={busy || row.qty < 1 || blades.length === 0}
                title={
                  blades.length === 0
                    ? 'Na karcie nie ma lekkiej broni białej (1k6), na którą dałoby się ją rozsmarować.'
                    : `Akcja: ${toxin.name.toLowerCase()} na ${blades.length === 1 ? blades[0]!.name : 'wybraną broń'}. Przez 30 minut trafienie to Test Odporności na tortury/narkotyki PT ${toxin.check.dv} zamiast obrażeń; porażka — ${toxin.check.failure.damage} bezpośrednich.`
                }
                onClick={() => coat(row.id)}
              >
                {blades.length === 1 ? `Nałóż na: ${blades[0]!.name}` : 'Nałóż'}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
