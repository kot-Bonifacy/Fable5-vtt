import { useMemo } from 'react';
import type { WeaponQuality } from '@vtt/shared';
import {
  CPRED_WEAPON_ICONS,
  CPRED_WEAPON_ICON_LABELS,
  WEAPON_QUALITIES,
  WEAPON_QUALITY_LABELS,
} from '@vtt/shared';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import type { EditorFieldsProps } from './form.js';

export function WeaponFields({ form, patch }: EditorFieldsProps) {
  const weaponTypes = useCompendiumStore((s) => s.weaponTypes);
  const meleeTypeIds = useMemo(
    () => new Set(weaponTypes.filter((type) => type.melee).map((type) => type.id)),
    [weaponTypes],
  );
  return (
    <>
      <label className="bot-field">
        Typ broni
        <select
          value={form.weaponTypeId}
          onChange={(event) => patch({ weaponTypeId: event.target.value })}
        >
          <option value="">— własny (podaj obrażenia) —</option>
          {weaponTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name} ({type.damage})
            </option>
          ))}
        </select>
      </label>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          OBR.
          <input
            value={form.damage}
            placeholder={form.weaponTypeId ? 'jak typ' : '3k6'}
            onChange={(event) => patch({ damage: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          LA
          <input
            type="number"
            min={1}
            max={10}
            value={form.rof}
            onChange={(event) => patch({ rof: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Magazynek
          <input
            type="number"
            min={0}
            value={form.magazine}
            disabled={meleeTypeIds.has(form.weaponTypeId)}
            onChange={(event) => patch({ magazine: event.target.value })}
          />
        </label>
      </div>
      <label className="bot-field">
        Jakość
        <select
          value={form.quality}
          onChange={(event) => patch({ quality: event.target.value as WeaponQuality })}
        >
          {WEAPON_QUALITIES.map((id) => (
            <option key={id} value={id}>
              {WEAPON_QUALITY_LABELS[id]}
            </option>
          ))}
        </select>
      </label>
      {/* Miniatura modelu (24.09): tylko gdy sylwetka typu kłamie —
                  rewolwer jest w regułach średnim albo ciężkim pistoletem. */}
      <label className="bot-field">
        Miniatura na listach
        <select
          value={form.weaponIcon}
          onChange={(event) => patch({ weaponIcon: event.target.value })}
        >
          <option value="">— jak typ broni —</option>
          {CPRED_WEAPON_ICONS.map((id) => (
            <option key={id} value={id}>
              {CPRED_WEAPON_ICON_LABELS[id]}
            </option>
          ))}
        </select>
      </label>
      <label className="bot-field">
        Cechy specjalne (po przecinku)
        <input
          value={form.features}
          onChange={(event) => patch({ features: event.target.value })}
        />
      </label>
    </>
  );
}
