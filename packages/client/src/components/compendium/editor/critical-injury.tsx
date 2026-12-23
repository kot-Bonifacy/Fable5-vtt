import type { CriticalInjuryEntry } from '@vtt/shared';
import {
  CPRED_HEAD_DAMAGE_MULTIPLIER,
  CPRED_HEAD_DAMAGE_MULTIPLIER_MAX,
  CRITICAL_INJURY_ROLL_MAX,
  CRITICAL_INJURY_ROLL_MIN,
  CRITICAL_INJURY_TABLES,
  CRITICAL_INJURY_TABLE_LABELS,
  INJURY_ACTION_PENALTY_MIN,
  INJURY_CONDITION_MAX_LENGTH,
  INJURY_MOVE_PENALTY_MIN,
} from '@vtt/shared';
import {
  CheckField,
  NumberField,
  SelectField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { nonZeroField, numberField, numberOrUndefined } from './values.js';

export interface CriticalInjuryForm {
  injuryTable: string;
  injuryRoll: string;
  quickFix: string;
  treatment: string;
  deathSavePenalty: string;
  movePenalty: string;
  actionPenalty: string;
  headDamageMultiplier: string;
  conditionalPenalty: string;
  conditionalCondition: string;
  noActionNextTurn: boolean;
  noMoveAfterRun: boolean;
  dotAfterRun: boolean;
  noDodge: boolean;
}

export function readCriticalInjury(entry: CriticalInjuryEntry | undefined): CriticalInjuryForm {
  return {
    injuryTable: entry?.table ?? 'body',
    injuryRoll: numberField(entry?.roll),
    quickFix: entry?.quickFix ?? '',
    treatment: entry?.treatment ?? '',
    deathSavePenalty: nonZeroField(entry?.deathSavePenalty),
    movePenalty: nonZeroField(entry?.movePenalty),
    actionPenalty: nonZeroField(entry?.actionPenalty),
    headDamageMultiplier: nonZeroField(entry?.headDamageMultiplier),
    conditionalPenalty: numberField(entry?.conditionalPenalty?.value),
    conditionalCondition: entry?.conditionalPenalty?.condition ?? '',
    noActionNextTurn: Boolean(entry?.noActionNextTurn),
    noMoveAfterRun: Boolean(entry?.noMoveAfterRun),
    dotAfterRun: Boolean(entry?.dotAfterRun),
    noDodge: Boolean(entry?.noDodge),
  };
}

export function writeCriticalInjury(form: CriticalInjuryForm): Record<string, unknown> {
  const value = numberOrUndefined(form.conditionalPenalty);
  const condition = form.conditionalCondition.trim();
  return {
    table: form.injuryTable,
    roll: numberOrUndefined(form.injuryRoll) ?? Number.NaN,
    quickFix: form.quickFix || undefined,
    treatment: form.treatment || undefined,
    deathSavePenalty: numberOrUndefined(form.deathSavePenalty),
    movePenalty: numberOrUndefined(form.movePenalty),
    actionPenalty: numberOrUndefined(form.actionPenalty),
    // Cztery haki tury z 14e; `undefined` zamiast `false`, żeby wpis bez nich
    // wyglądał w bazie jak drukowany, a nie jak czterokrotnie zaprzeczony.
    noActionNextTurn: form.noActionNextTurn || undefined,
    noMoveAfterRun: form.noMoveAfterRun || undefined,
    dotAfterRun: form.dotAfterRun || undefined,
    noDodge: form.noDodge || undefined,
    headDamageMultiplier: numberOrUndefined(form.headDamageMultiplier),
    // Obie połowy albo żadna — sama liczba to `actionPenalty`, sam warunek
    // nie mówi nic ponad to, co już stoi w opisie efektu.
    conditionalPenalty: value !== undefined && condition ? { value, condition } : undefined,
  };
}

export function CriticalInjuryFields(edit: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <SelectField
          {...edit}
          name="injuryTable"
          label="Tabela"
          options={choices(CRITICAL_INJURY_TABLES, CRITICAL_INJURY_TABLE_LABELS)}
        />
        <NumberField
          {...edit}
          name="injuryRoll"
          label="Wynik 2k6"
          min={CRITICAL_INJURY_ROLL_MIN}
          max={CRITICAL_INJURY_ROLL_MAX}
        />
        <NumberField
          {...edit}
          name="deathSavePenalty"
          label="Test Przeżywalności"
          min={0}
          max={5}
          placeholder="+0"
          title="O ile ta rana podnosi podstawową trudność Testu Przeżywalności."
        />
      </div>
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="quickFix"
          label="Łatanie"
          placeholder="Ratownictwo medyczne PT 13"
        />
        <TextField {...edit} name="treatment" label="Leczenie" placeholder="Chirurgia PT 15" />
      </div>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="movePenalty"
          label="Kara do RUCH-u"
          min={INJURY_MOVE_PENALTY_MIN}
          max={0}
          placeholder="−4"
          title="Ile metrów RUCH-u zabiera ta rana („Złamana noga” −4). Tracker odejmuje ją sam."
        />
        <NumberField
          {...edit}
          name="actionPenalty"
          label="Kara do rzutów"
          min={INJURY_ACTION_PENALTY_MIN}
          max={0}
          placeholder="−2"
          title="Kara do każdego rzutu z karty („−2 do wszystkich Akcji”). Warunkową wpisz niżej."
        />
      </div>
      {/*
        Cztery haki tury jedną kolumną, nie dwiema parami: etykiety są
        zdaniami i przy szerokości tego okna para zawija się nierówno —
        pierwszy wiersz z jednym pudełkiem, drugi z dwoma.
      */}
      <div className="injury-flags">
        <CheckField {...edit} name="noActionNextTurn">
          Brak Akcji w następnej Turze
        </CheckField>
        <CheckField {...edit} name="noDodge">
          Nie może Unikać
        </CheckField>
        <CheckField {...edit} name="noMoveAfterRun">
          Bieg zabiera RUCH w następnej Turze
        </CheckField>
        <CheckField {...edit} name="dotAfterRun">
          Bieg otwiera ranę na końcu Tury
        </CheckField>
      </div>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="headDamageMultiplier"
          label="Trafienia w głowę ×"
          min={CPRED_HEAD_DAMAGE_MULTIPLIER}
          max={CPRED_HEAD_DAMAGE_MULTIPLIER_MAX}
          placeholder="×2"
          title="„Pęknięta czaszka” mnoży obrażenia głowy ×3 zamiast ×2 (s. 188). Puste = zwykłe ×2."
        />
        <NumberField
          {...edit}
          name="conditionalPenalty"
          label="Kara warunkowa"
          min={INJURY_ACTION_PENALTY_MIN}
          max={-1}
          placeholder="−4"
          title="Kara, której VTT nie zastosuje samo — podaje ją rzucającemu do kliknięcia."
        />
        <TextField
          {...edit}
          name="conditionalCondition"
          label="…kiedy"
          placeholder="Akcje wykonywane tą ręką"
          maxLength={INJURY_CONDITION_MAX_LENGTH}
        />
      </div>
      <p className="compendium-note">
        Efekt rany wpisz w polu „Opis” — to on trafia na kartę postaci. Kara warunkowa wymaga obu
        pól naraz: liczby i warunku.
      </p>
    </>
  );
}
