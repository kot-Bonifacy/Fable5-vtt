import type { GearEntry } from '@vtt/shared';
import { CheckField, NumberField, type EditorFieldsProps } from './controls.js';
import { numberField, numberOrUndefined } from './values.js';

export interface GearForm {
  deckSlots: string;
  deckSlotCost: string;
  electronics: boolean;
}

export function readGear(entry: GearEntry | undefined): GearForm {
  return {
    deckSlots: numberField(entry?.deckSlots),
    deckSlotCost: numberField(entry?.deckSlotCost),
    electronics: entry?.electronics === true,
  };
}

export function writeGear(form: GearForm): Record<string, unknown> {
  return {
    deckSlots: numberOrUndefined(form.deckSlots),
    deckSlotCost: numberOrUndefined(form.deckSlotCost),
    electronics: form.electronics || undefined,
  };
}

export function GearFields(edit: EditorFieldsProps) {
  return (
    <div className="bot-row-inline">
      <NumberField
        {...edit}
        name="deckSlots"
        label="Gniazda deku"
        min={1}
        max={16}
        title="Ile gniazd daje ten przedmiot — wypełnia się tylko przy cyberdekach"
      />
      <NumberField
        {...edit}
        name="deckSlotCost"
        label="Zajmuje gniazd"
        min={1}
        max={16}
        title="Ile gniazd zajmuje w deku — Ulepszenia Sprzętowe"
      />
      <CheckField
        {...edit}
        name="electronics"
        title="W sklepie kreatora leży na półce „Elektronika”, nie „Sprzęt”. Cyberdek trafia tam sam."
      >
        Elektronika
      </CheckField>
    </div>
  );
}
