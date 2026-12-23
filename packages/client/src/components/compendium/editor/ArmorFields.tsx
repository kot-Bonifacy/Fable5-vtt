import { ARMOR_LOCATIONS, ARMOR_LOCATION_LABELS } from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function ArmorFields({ form, patch }: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          OB
          <input
            type="number"
            min={0}
            max={30}
            value={form.sp}
            onChange={(event) => patch({ sp: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Kara
          <input
            type="number"
            min={-6}
            max={0}
            value={form.penalty}
            onChange={(event) => patch({ penalty: event.target.value })}
          />
        </label>
      </div>
      <fieldset className="bot-field">
        <legend>Gdzie można założyć (głowa i korpus naraz to jedna sztuka z kapturem)</legend>
        {ARMOR_LOCATIONS.map((location) => (
          <label key={location} className="bot-checkbox">
            <input
              type="checkbox"
              checked={form.locations.includes(location)}
              onChange={(event) =>
                patch({
                  locations: event.target.checked
                    ? [...form.locations, location]
                    : form.locations.filter((value) => value !== location),
                })
              }
            />
            {ARMOR_LOCATION_LABELS[location]}
          </label>
        ))}
      </fieldset>
    </>
  );
}
