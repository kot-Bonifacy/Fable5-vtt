import type { ArmorEntry } from '@vtt/shared';
import { ARMOR_LOCATIONS, ARMOR_LOCATION_LABELS } from '@vtt/shared';
import { CheckList, NumberField, choices, type EditorFieldsProps } from './controls.js';
import { nonZeroField, numberField, numberOrUndefined } from './values.js';

export interface ArmorForm {
  sp: string;
  penalty: string;
  locations: string[];
}

export function readArmor(entry: ArmorEntry | undefined): ArmorForm {
  return {
    sp: numberField(entry?.sp),
    penalty: nonZeroField(entry?.penalty),
    locations: entry ? [...entry.locations] : ['body'],
  };
}

export function writeArmor(form: ArmorForm): Record<string, unknown> {
  return {
    sp: numberOrUndefined(form.sp) ?? Number.NaN,
    penalty: numberOrUndefined(form.penalty),
    locations: form.locations,
  };
}

export function ArmorFields(edit: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <NumberField {...edit} name="sp" label="OB" min={0} max={30} />
        <NumberField {...edit} name="penalty" label="Kara" min={-6} max={0} />
      </div>
      <fieldset className="bot-field">
        <legend>Gdzie można założyć (głowa i korpus naraz to jedna sztuka z kapturem)</legend>
        <CheckList
          {...edit}
          name="locations"
          options={choices(ARMOR_LOCATIONS, ARMOR_LOCATION_LABELS)}
        />
      </fieldset>
    </>
  );
}
