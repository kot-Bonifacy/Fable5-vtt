import type { WeaponEntry, WeaponQuality } from '@vtt/shared';
import {
  CPRED_WEAPON_ICONS,
  CPRED_WEAPON_ICON_LABELS,
  WEAPON_QUALITIES,
  WEAPON_QUALITY_LABELS,
} from '@vtt/shared';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import {
  NumberField,
  SelectField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { idList, numberField, numberOrUndefined } from './values.js';

export interface WeaponForm {
  weaponTypeId: string;
  quality: WeaponQuality;
  /** `WeaponEntry.icon`; pusty — sylwetka typu. */
  weaponIcon: string;
  damage: string;
  rof: string;
  magazine: string;
  features: string;
}

export function readWeapon(entry: WeaponEntry | undefined): WeaponForm {
  return {
    weaponTypeId: entry?.weaponTypeId ?? '',
    quality: entry?.quality ?? 'standard',
    weaponIcon: entry?.icon ?? '',
    damage: entry?.damage ?? '',
    rof: numberField(entry?.rof),
    magazine: numberField(entry?.magazine),
    features: (entry?.features ?? []).join(', '),
  };
}

export function writeWeapon(form: WeaponForm): Record<string, unknown> {
  return {
    weaponTypeId: form.weaponTypeId || null,
    quality: form.quality,
    icon: form.weaponIcon || undefined,
    damage: form.damage || undefined,
    rof: numberOrUndefined(form.rof),
    magazine: numberOrUndefined(form.magazine),
    features: idList(form.features),
  };
}

export function WeaponFields(edit: EditorFieldsProps) {
  const { form } = edit;
  const weaponTypes = useCompendiumStore((s) => s.weaponTypes);
  const melee = weaponTypes.some((type) => type.id === form.weaponTypeId && type.melee);
  return (
    <>
      <SelectField
        {...edit}
        name="weaponTypeId"
        label="Typ broni"
        block
        empty="— własny (podaj obrażenia) —"
        options={weaponTypes.map((type) => [
          type.id,
          <>
            {type.name} ({type.damage})
          </>,
        ])}
      />
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="damage"
          label="OBR."
          placeholder={form.weaponTypeId ? 'jak typ' : '3k6'}
        />
        <NumberField {...edit} name="rof" label="LA" min={1} max={10} />
        <NumberField {...edit} name="magazine" label="Magazynek" min={0} disabled={melee} />
      </div>
      <SelectField
        {...edit}
        name="quality"
        label="Jakość"
        block
        options={choices(WEAPON_QUALITIES, WEAPON_QUALITY_LABELS)}
      />
      {/* Miniatura modelu (24.09): tylko gdy sylwetka typu kłamie —
          rewolwer jest w regułach średnim albo ciężkim pistoletem. */}
      <SelectField
        {...edit}
        name="weaponIcon"
        label="Miniatura na listach"
        block
        empty="— jak typ broni —"
        options={choices(CPRED_WEAPON_ICONS, CPRED_WEAPON_ICON_LABELS)}
      />
      <TextField {...edit} name="features" label="Cechy specjalne (po przecinku)" block />
    </>
  );
}
