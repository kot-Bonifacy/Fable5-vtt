import type {
  CpredNetProgramEffects,
  NetAbilityId,
  NetGlueDuration,
  NetGuardKind,
  NetProgramClass,
  NetProgramHook,
  ProgramEntry,
} from '@vtt/shared';
import {
  NET_ABILITIES_AVAILABLE,
  NET_GLUE_DURATIONS,
  NET_GUARD_KINDS,
  NET_GUARD_KIND_LABELS,
  NET_PROGRAM_CLASSES,
  NET_PROGRAM_CLASS_LABELS,
  NET_PROGRAM_HOOKS,
  NET_PROGRAM_HOOK_LABELS,
  NET_PROGRAM_TARGETS,
  NET_PROGRAM_TARGET_LABELS,
} from '@vtt/shared';
import type { BaseForm } from './base.js';
import {
  CheckField,
  CheckList,
  NumberField,
  SelectField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { filled, nonZeroField, numberField, numberOrUndefined } from './values.js';

export interface ProgramForm {
  programClass: NetProgramClass;
  programTarget: string;
  programBlackIce: boolean;
  programAtk: string;
  programDef: string;
  programPer: string;
  programSpeed: string;
  /**
   * Mechanika „Efektu" (etap 26c). Osobne pola zamiast jednego JSON-a, żeby MG
   * mógł dopisać własny Program tak samo, jak dopisuje broń — i żeby wpis od
   * razu walczył, a nie czekał na zmianę kodu.
   */
  fxVsProgram: string;
  fxVsBlackIce: string;
  fxVsBrain: string;
  fxBoostValue: string;
  fxBoostAbilities: NetAbilityId[];
  fxBoostSpeed: boolean;
  fxGuard: string;
  fxGuardValue: string;
  fxHooks: NetProgramHook[];
  fxGlue: string;
  fxDestroys: boolean;
  fxSingleCopy: boolean;
  fxOncePerEntry: boolean;
}

export function readProgram(entry: ProgramEntry | undefined): ProgramForm {
  const effects = entry?.effects;
  return {
    programClass: entry?.programClass ?? 'attacker',
    programTarget: entry?.target ?? '',
    programBlackIce: Boolean(entry?.blackIce),
    programAtk: numberField(entry?.atk),
    programDef: numberField(entry?.def),
    programPer: numberField(entry?.per),
    programSpeed: numberField(entry?.speed),
    fxVsProgram: nonZeroField(effects?.vsProgram),
    fxVsBlackIce: nonZeroField(effects?.vsBlackIce),
    fxVsBrain: nonZeroField(effects?.vsBrain),
    fxBoostValue: numberField(effects?.boost?.value),
    fxBoostAbilities: effects?.boost?.abilities ?? [],
    fxBoostSpeed: effects?.boost?.speed === true,
    fxGuard: effects?.guard?.kind ?? '',
    fxGuardValue: nonZeroField(effects?.guard?.value),
    fxHooks: effects?.hooks ?? [],
    fxGlue: effects?.glue ?? 'd6rounds',
    fxDestroys: effects?.destroys === true,
    fxSingleCopy: effects?.singleCopy === true,
    fxOncePerEntry: effects?.oncePerEntry === true,
  };
}

export function writeProgram(form: ProgramForm & BaseForm): Record<string, unknown> {
  return {
    programClass: form.programClass,
    target: form.programTarget || undefined,
    blackIce: form.programBlackIce,
    atk: numberOrUndefined(form.programAtk) ?? 0,
    def: numberOrUndefined(form.programDef) ?? 0,
    rez: numberOrUndefined(form.programRez) ?? 0,
    per: numberOrUndefined(form.programPer),
    speed: numberOrUndefined(form.programSpeed),
    icon: form.programIcon || undefined,
    effects: writeEffects(form),
  };
}

/** Pola formularza z powrotem w kształt, który rozumie silnik zasad. */
function writeEffects(form: ProgramForm): CpredNetProgramEffects | undefined {
  const boost = numberOrUndefined(form.fxBoostValue);
  const abilities = form.fxBoostAbilities.length > 0 && form.fxBoostAbilities;
  return filled<CpredNetProgramEffects>({
    vsProgram: numberOrUndefined(form.fxVsProgram),
    vsBlackIce: numberOrUndefined(form.fxVsBlackIce),
    vsBrain: numberOrUndefined(form.fxVsBrain),
    boost:
      boost && (abilities || form.fxBoostSpeed)
        ? { value: boost, ...filled({ abilities, speed: form.fxBoostSpeed }) }
        : undefined,
    guard: form.fxGuard
      ? {
          kind: form.fxGuard as NetGuardKind,
          ...filled({ value: numberOrUndefined(form.fxGuardValue) }),
        }
      : undefined,
    hooks: form.fxHooks.length > 0 && form.fxHooks,
    glue: form.fxHooks.includes('glue') && (form.fxGlue as NetGlueDuration),
    destroys: form.fxDestroys,
    singleCopy: form.fxSingleCopy,
    oncePerEntry: form.fxOncePerEntry,
  });
}

export function ProgramFields(edit: EditorFieldsProps) {
  const { form } = edit;
  return (
    <>
      <div className="bot-row-inline">
        <SelectField
          {...edit}
          name="programClass"
          label="Klasa"
          options={choices(NET_PROGRAM_CLASSES, NET_PROGRAM_CLASS_LABELS)}
        />
        <SelectField
          {...edit}
          name="programTarget"
          label="Cel"
          empty="—"
          options={choices(NET_PROGRAM_TARGETS, NET_PROGRAM_TARGET_LABELS)}
        />
      </div>
      <CheckField {...edit} name="programBlackIce">
        Czarny LOD (zajmuje 2 gniazda, ma PER i PRĘ)
      </CheckField>
      <div className="bot-row-inline">
        <NumberField {...edit} name="programAtk" label="ATK" min={0} max={30} />
        <NumberField {...edit} name="programDef" label="OBR" min={0} max={30} />
        <NumberField {...edit} name="programRez" label="REZ" min={0} max={30} />
      </div>
      {form.programBlackIce ? (
        <div className="bot-row-inline">
          <NumberField
            {...edit}
            name="programPer"
            label="PER"
            min={0}
            max={30}
            title="Trudność ucieczki Ślizgiem"
          />
          <NumberField
            {...edit}
            name="programSpeed"
            label="PRĘ"
            min={0}
            max={30}
            title="Szybkość reakcji przy wykryciu intruza"
          />
        </div>
      ) : null}
      <ProgramEffectFields {...edit} />
      <TextField
        {...edit}
        name="programIcon"
        label="Ikona"
        block
        maxLength={200}
        placeholder="Jak Program wygląda w Sieci"
      />
    </>
  );
}

/**
 * Mechanika „Efektu" (etap 26c). Zdanie z podręcznika zostaje opisem, a te
 * pola są tym, na czym działa silnik — dzięki temu wymyślony Program walczy
 * tak samo jak Kraken.
 */
function ProgramEffectFields(edit: EditorFieldsProps) {
  const { form } = edit;
  return (
    <>
      <p className="panel-section-title">Efekt (mechanika)</p>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="fxVsProgram"
          label="k6 Programom"
          min={0}
          max={12}
          title="Kości obrażeń wobec Programów, które nie są Czarnym LOD-em"
        />
        <NumberField {...edit} name="fxVsBlackIce" label="k6 Czarnym LOD-om" min={0} max={12} />
        <NumberField
          {...edit}
          name="fxVsBrain"
          label="k6 w mózg"
          min={0}
          max={12}
          title="Obrażenia bezpośrednie — pancerz ich nie zatrzymuje"
        />
      </div>
      {form.programClass === 'booster' ? <BoostFields {...edit} /> : null}
      {form.programClass === 'defender' ? (
        <div className="bot-row-inline">
          <SelectField
            {...edit}
            name="fxGuard"
            label="Rodzaj obrony"
            empty="—"
            options={choices(NET_GUARD_KINDS, NET_GUARD_KIND_LABELS)}
          />
          {form.fxGuard === 'armour' ? (
            <NumberField {...edit} name="fxGuardValue" label="Obniża o" min={1} max={30} />
          ) : null}
        </div>
      ) : null}
      <div className="compendium-hooks">
        <CheckList
          {...edit}
          name="fxHooks"
          options={choices(NET_PROGRAM_HOOKS, NET_PROGRAM_HOOK_LABELS)}
        />
      </div>
      {form.fxHooks.includes('glue') ? (
        <SelectField
          {...edit}
          name="fxGlue"
          label="Jak długo trzyma"
          options={NET_GLUE_DURATIONS.map((id) => [
            id,
            id === 'd6rounds' ? '1k6 Rund' : 'do końca kolejnej Tury',
          ])}
        />
      ) : null}
      <CheckField {...edit} name="fxDestroys">
        Zamiast derezować — niszczy
      </CheckField>
      <CheckField {...edit} name="fxSingleCopy">
        Tylko jedna kopia naraz
      </CheckField>
      <CheckField {...edit} name="fxOncePerEntry">
        Raz na wejście do Architektury
      </CheckField>
    </>
  );
}

function BoostFields(edit: EditorFieldsProps) {
  const { form, patch } = edit;
  return (
    <div className="bot-row-inline">
      <NumberField {...edit} name="fxBoostValue" label="Premia" min={-10} max={10} />
      <label className="bot-field bot-field--inline">
        Do Testów
        <select
          multiple
          size={4}
          value={form.fxBoostAbilities}
          onChange={(event) =>
            patch({
              fxBoostAbilities: [...event.target.selectedOptions].map(
                (option) => option.value as NetAbilityId,
              ),
            })
          }
        >
          {NET_ABILITIES_AVAILABLE.map((ability) => (
            <option key={ability.id} value={ability.id}>
              {ability.name}
            </option>
          ))}
        </select>
      </label>
      <CheckField {...edit} name="fxBoostSpeed">
        Do Prędkości (wykrycie przez LOD-a)
      </CheckField>
    </div>
  );
}
