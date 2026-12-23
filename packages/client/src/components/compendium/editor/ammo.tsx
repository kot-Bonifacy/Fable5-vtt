import type { AmmoEntry } from '@vtt/shared';
import {
  CPRED_AMMO_PATTERNS,
  CPRED_AMMO_PATTERN_LABELS,
  CPRED_CONE_RANGE_M,
  CPRED_ON_FIRE_STATUS_ID,
  CPRED_SMOKE_PENALTY,
} from '@vtt/shared';
import {
  CheckField,
  CheckList,
  NumberField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { filled, idList, nonZeroField, numberField, numberOrUndefined } from './values.js';

/** Stage 16g — which rounds this ammunition is made in, and what it does. */
export interface AmmoForm {
  ammoPatterns: string[];
  ablationBonus: string;
  ammoNoAblation: boolean;
  ammoNoCritical: boolean;
  ammoNonLethal: boolean;
  ammoNoAim: boolean;
  ammoIgniteDamage: string;
  ammoSpreadDv: string;
  ammoSpreadDamage: string;
  ammoSpreadRange: string;
  /* Stage 16h — the rounds that hurt nobody directly. */
  ammoNoDamage: boolean;
  ammoCheckSkillId: string;
  ammoCheckSkillLabel: string;
  ammoCheckStatId: string;
  ammoCheckDv: string;
  ammoCheckBiological: boolean;
  ammoFailDamage: string;
  ammoFailStatuses: string;
  ammoFailInjuries: string;
  ammoFailDurationS: string;
  ammoSmokeSide: string;
  ammoSmokePenalty: string;
  ammoSmartMaxMiss: string;
  ammoSmartBonus: string;
  ammoSmartRequires: string;
}

export function readAmmo(entry: AmmoEntry | undefined): AmmoForm {
  const check = entry?.check;
  return {
    ammoPatterns: entry ? [...entry.patterns] : ['bullet'],
    ablationBonus: nonZeroField(entry?.ablationBonus),
    ammoNoAblation: Boolean(entry?.noAblation),
    ammoNoCritical: Boolean(entry?.noCriticalInjury),
    ammoNonLethal: Boolean(entry?.nonLethal),
    ammoNoAim: Boolean(entry?.noAim),
    ammoIgniteDamage: numberField(entry?.ignites?.damage),
    ammoSpreadDv: numberField(entry?.spread?.dv),
    ammoSpreadDamage: entry?.spread?.damage ?? '',
    ammoSpreadRange: numberField(entry?.spread?.coneRangeM),
    ammoNoDamage: Boolean(entry?.noDamage),
    ammoCheckSkillId: check?.skillId ?? '',
    ammoCheckSkillLabel: check?.skillLabel ?? '',
    ammoCheckStatId: check?.statId ?? '',
    ammoCheckDv: numberField(check?.dv),
    ammoCheckBiological: Boolean(check?.biologicalOnly),
    ammoFailDamage: check?.failure.damage ?? '',
    ammoFailStatuses: (check?.failure.statuses ?? []).join(', '),
    ammoFailInjuries: (check?.failure.injuries ?? []).join(', '),
    ammoFailDurationS: nonZeroField(check?.failure.durationS),
    ammoSmokeSide: numberField(entry?.smoke?.sideM),
    ammoSmokePenalty: numberField(entry?.smoke?.penalty),
    ammoSmartMaxMiss: numberField(entry?.smart?.maxMiss),
    ammoSmartBonus: numberField(entry?.smart?.bonus),
    ammoSmartRequires: entry?.smart?.requires ?? '',
  };
}

export function writeAmmo(form: AmmoForm): Record<string, unknown> {
  const ignite = numberOrUndefined(form.ammoIgniteDamage);
  const spreadDv = numberOrUndefined(form.ammoSpreadDv);
  const checkDv = numberOrUndefined(form.ammoCheckDv);
  const smokeSide = numberOrUndefined(form.ammoSmokeSide);
  const smartBonus = numberOrUndefined(form.ammoSmartBonus);
  return {
    patterns: form.ammoPatterns,
    ablationBonus: numberOrUndefined(form.ablationBonus),
    noAblation: form.ammoNoAblation,
    noCriticalInjury: form.ammoNoCritical,
    nonLethal: form.ammoNonLethal,
    noAim: form.ammoNoAim,
    // Burning is the only status ammunition sets in this stage, so the editor
    // offers the number rather than a free-text status id nobody could guess.
    ...(ignite ? { ignites: { statusId: CPRED_ON_FIRE_STATUS_ID, damage: ignite } } : {}),
    ...(spreadDv
      ? {
          spread: {
            dv: spreadDv,
            damage: form.ammoSpreadDamage,
            coneRangeM: numberOrUndefined(form.ammoSpreadRange) ?? CPRED_CONE_RANGE_M,
          },
        }
      : {}),
    // Stage 16h. The DV is what decides whether there is a check at all — a
    // row with a skill and no DV is half-typed, and the validator says so.
    noDamage: form.ammoNoDamage,
    ...(checkDv ? { check: writeCheck(form, checkDv) } : {}),
    ...(smokeSide
      ? {
          smoke: {
            sideM: smokeSide,
            penalty: numberOrUndefined(form.ammoSmokePenalty) ?? CPRED_SMOKE_PENALTY,
          },
        }
      : {}),
    ...(smartBonus !== undefined
      ? {
          smart: {
            maxMiss: numberOrUndefined(form.ammoSmartMaxMiss) ?? 4,
            bonus: smartBonus,
            ...filled({ requires: form.ammoSmartRequires.trim() }),
          },
        }
      : {}),
  };
}

function writeCheck(form: AmmoForm, dv: number): Record<string, unknown> {
  const statuses = idList(form.ammoFailStatuses);
  const injuries = idList(form.ammoFailInjuries);
  return {
    skillId: form.ammoCheckSkillId.trim(),
    ...filled({
      skillLabel: form.ammoCheckSkillLabel.trim(),
      statId: form.ammoCheckStatId.trim(),
    }),
    dv,
    biologicalOnly: form.ammoCheckBiological,
    failure: {
      ...filled({
        damage: form.ammoFailDamage.trim(),
        statuses: statuses.length > 0 && statuses,
        injuries: injuries.length > 0 && injuries,
        durationS: numberOrUndefined(form.ammoFailDurationS),
      }),
    },
  };
}

export function AmmoFields(edit: EditorFieldsProps) {
  return (
    <>
      <fieldset className="bot-field">
        <legend title="Bron komorowa jeden z tych ksztaltow - inaczej naboj do niej nie pasuje.">
          Rodzaje naboju
        </legend>
        <CheckList
          {...edit}
          name="ammoPatterns"
          options={choices(CPRED_AMMO_PATTERNS, CPRED_AMMO_PATTERN_LABELS)}
        />
      </fieldset>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="ablationBonus"
          label="Pancerz -"
          min={0}
          max={9}
          placeholder="0"
          title="Ile punktow OB ponad zwykly 1 zdejmuje ten naboj (przeciwpancerny: 1)."
        />
        <NumberField
          {...edit}
          name="ammoIgniteDamage"
          label="Podpalenie"
          min={0}
          max={20}
          placeholder="0"
          title="Obrazenia na koniec kazdej tury celu, gdy naboj przebije pancerz."
        />
      </div>
      <div className="bot-row-inline">
        <CheckField {...edit} name="ammoNoAblation">
          Nie uszkadza pancerza
        </CheckField>
        <CheckField {...edit} name="ammoNoCritical">
          Bez ran krytycznych
        </CheckField>
        <CheckField {...edit} name="ammoNonLethal">
          Zostawia 1 PW
        </CheckField>
        <CheckField {...edit} name="ammoNoAim">
          Bez Celowania
        </CheckField>
      </div>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="ammoSpreadDv"
          label="Stozek: PT"
          min={0}
          max={30}
          placeholder="-"
          title="Wypelnij, jesli naboj obejmuje stozek zamiast jednego celu (srut)."
        />
        <TextField {...edit} name="ammoSpreadDamage" label="Obrazenia" placeholder="3k6" />
        <NumberField
          {...edit}
          name="ammoSpreadRange"
          label="Zasieg (m)"
          min={1}
          max={50}
          placeholder={String(CPRED_CONE_RANGE_M)}
        />
      </div>
      <ForcedCheckFields {...edit} />
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="ammoSmokeSide"
          label="Dym: bok (m)"
          min={0}
          max={60}
          placeholder="-"
          title="Wypelnij, jesli naboj zasnuwa kwadrat dymu."
        />
        <NumberField
          {...edit}
          name="ammoSmokePenalty"
          label="Kara"
          min={-10}
          max={-1}
          placeholder={String(CPRED_SMOKE_PENALTY)}
        />
        <NumberField
          {...edit}
          name="ammoSmartBonus"
          label="Poprawka: premia"
          min={0}
          max={20}
          placeholder="-"
          title="Wypelnij, jesli naboj proponuje drugi rzut po bliskim pudle."
        />
        <NumberField
          {...edit}
          name="ammoSmartMaxMiss"
          label="Max chybienie"
          min={1}
          max={10}
          placeholder="4"
        />
        <TextField
          {...edit}
          name="ammoSmartRequires"
          label="Wymaga"
          placeholder="Celownik optyczny"
          title="Ostrzezenie na karcie ataku; VTT tego nie sprawdza (etap 23)."
        />
      </div>
    </>
  );
}

/**
 * Stage 16h - the half of the table that hurts nobody directly.
 * The ids are typed rather than picked from a list on purpose: the
 * status registry and the injury table are campaign data, and a
 * dropdown built from them would go stale the moment the GM edits
 * either. The validator refuses a malformed id, so a typo is caught
 * on save rather than at the table.
 */
function ForcedCheckFields(edit: EditorFieldsProps) {
  return (
    <>
      <CheckField {...edit} name="ammoNoDamage">
        Nie zadaje obrazen
      </CheckField>
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="ammoCheckSkillId"
          label="Test: umiejetnosc"
          placeholder="resist-torture-drugs"
          title="Identyfikator umiejetnosci z rejestru; puste = brak wymuszonego testu."
        />
        <TextField
          {...edit}
          name="ammoCheckSkillLabel"
          label="Nazwa"
          placeholder="Odpornosc na tortury/narkotyki"
          title="Uzywana, gdy kampania nie ma tej umiejetnosci w rejestrze."
        />
        <TextField
          {...edit}
          name="ammoCheckStatId"
          label="Cecha"
          placeholder="will"
          title="Cecha, na ktorej odbywa sie test, gdy umiejetnosci brak (will, tech...)."
        />
        <NumberField
          {...edit}
          name="ammoCheckDv"
          label="PT"
          min={1}
          max={40}
          placeholder="-"
          title="Wypelnij, zeby naboj wymusil test na trafionych."
        />
      </div>
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="ammoFailDamage"
          label="Porazka: obrazenia"
          placeholder="3k6"
          title="Obrazenia bezposrednie - pancerz ich nie zatrzymuje."
        />
        <TextField
          {...edit}
          name="ammoFailStatuses"
          label="Statusy"
          placeholder="prone, unconscious"
          title="Identyfikatory statusow po przecinku."
        />
        <TextField
          {...edit}
          name="ammoFailInjuries"
          label="Rany"
          placeholder="injury.head-uraz-oka"
          title="Identyfikatory ran krytycznych z kompendium, po przecinku."
        />
        <NumberField
          {...edit}
          name="ammoFailDurationS"
          label="Czas (s)"
          min={0}
          max={600}
          placeholder="60"
          title="Jak dlugo trzymaja sie statusy i rany; puste = do odwolania."
        />
      </div>
      <CheckField {...edit} name="ammoCheckBiological">
        Dziala tylko na cele biologiczne
      </CheckField>
    </>
  );
}
