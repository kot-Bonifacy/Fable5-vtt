import type { CompendiumCategory, CompendiumEntry } from '@vtt/shared';
import {
  COMPENDIUM_DESCRIPTION_MAX_LENGTH,
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
} from '@vtt/shared';
import {
  NumberField,
  SelectField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { numberField, numberOrUndefined } from './values.js';

/** Pola wspólne: każdy wpis, a dwa ostatnie — Program i obrona Sieci. */
export interface BaseForm {
  category: CompendiumCategory;
  name: string;
  description: string;
  cost: string;
  costCategory: string;
  /** Stage 26a — Programs, Black ICE and Demons share one block of numbers. */
  programRez: string;
  programIcon: string;
}

export function readBase(entry: CompendiumEntry | undefined): BaseForm {
  const inNet =
    entry?.category === 'program' || entry?.category === 'netDefense' ? entry : undefined;
  return {
    category: entry?.category ?? 'weapon',
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    cost: numberField(entry?.cost),
    costCategory: entry?.costCategory ?? '',
    programRez: inNet ? String(inNet.rez) : '',
    programIcon: inNet?.icon ?? '',
  };
}

export function writeBase(form: BaseForm, existingId: string | undefined): Record<string, unknown> {
  return {
    ...(existingId ? { id: existingId } : {}),
    category: form.category,
    name: form.name,
    description: form.description || undefined,
    cost: numberOrUndefined(form.cost) ?? null,
    costCategory: form.costCategory || undefined,
    custom: true,
  };
}

export function BaseFields(edit: EditorFieldsProps) {
  const { form, patch } = edit;
  return (
    <>
      <TextField {...edit} name="name" label="Nazwa" block maxLength={80} />

      <label className="bot-field">
        {form.category === 'criticalInjury' ? 'Efekt rany' : 'Opis'}
        <textarea
          value={form.description}
          rows={2}
          maxLength={COMPENDIUM_DESCRIPTION_MAX_LENGTH}
          onChange={(event) => patch({ description: event.target.value })}
        />
      </label>

      <div className="bot-row-inline" hidden={form.category === 'criticalInjury'}>
        <NumberField {...edit} name="cost" label="Cena (ed)" min={0} />
        <SelectField
          {...edit}
          name="costCategory"
          label="Próg cenowy"
          empty="—"
          options={choices(COST_CATEGORIES, COST_CATEGORY_LABELS)}
        />
      </div>
    </>
  );
}
