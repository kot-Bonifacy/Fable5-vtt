import {
  CRITICAL_INJURY_ROLL_MAX,
  CPRED_HEAD_DAMAGE_MULTIPLIER,
  CPRED_HEAD_DAMAGE_MULTIPLIER_MAX,
  CRITICAL_INJURY_ROLL_MIN,
  INJURY_ACTION_PENALTY_MIN,
  INJURY_MOVE_PENALTY_MIN,
  INJURY_CONDITION_MAX_LENGTH,
  CRITICAL_INJURY_TABLES,
  CRITICAL_INJURY_TABLE_LABELS,
} from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function CriticalInjuryFields({ form, patch }: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          Tabela
          <select
            value={form.injuryTable}
            onChange={(event) => patch({ injuryTable: event.target.value })}
          >
            {CRITICAL_INJURY_TABLES.map((id) => (
              <option key={id} value={id}>
                {CRITICAL_INJURY_TABLE_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <label className="bot-field bot-field--inline">
          Wynik 2k6
          <input
            type="number"
            min={CRITICAL_INJURY_ROLL_MIN}
            max={CRITICAL_INJURY_ROLL_MAX}
            value={form.injuryRoll}
            onChange={(event) => patch({ injuryRoll: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Test Przeżywalności
          <input
            type="number"
            min={0}
            max={5}
            value={form.deathSavePenalty}
            placeholder="+0"
            title="O ile ta rana podnosi podstawową trudność Testu Przeżywalności."
            onChange={(event) => patch({ deathSavePenalty: event.target.value })}
          />
        </label>
      </div>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          Łatanie
          <input
            value={form.quickFix}
            placeholder="Ratownictwo medyczne PT 13"
            onChange={(event) => patch({ quickFix: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Leczenie
          <input
            value={form.treatment}
            placeholder="Chirurgia PT 15"
            onChange={(event) => patch({ treatment: event.target.value })}
          />
        </label>
      </div>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          Kara do RUCH-u
          <input
            type="number"
            min={INJURY_MOVE_PENALTY_MIN}
            max={0}
            value={form.movePenalty}
            placeholder="−4"
            title="Ile metrów RUCH-u zabiera ta rana („Złamana noga” −4). Tracker odejmuje ją sam."
            onChange={(event) => patch({ movePenalty: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Kara do rzutów
          <input
            type="number"
            min={INJURY_ACTION_PENALTY_MIN}
            max={0}
            value={form.actionPenalty}
            placeholder="−2"
            title="Kara do każdego rzutu z karty („−2 do wszystkich Akcji”). Warunkową wpisz niżej."
            onChange={(event) => patch({ actionPenalty: event.target.value })}
          />
        </label>
      </div>
      {/*
                Cztery haki tury jedną kolumną, nie dwiema parami: etykiety są
                zdaniami i przy szerokości tego okna para zawija się nierówno —
                pierwszy wiersz z jednym pudełkiem, drugi z dwoma.
              */}
      <div className="injury-flags">
        <label className="bot-checkbox">
          <input
            type="checkbox"
            checked={form.noActionNextTurn}
            onChange={(event) => patch({ noActionNextTurn: event.target.checked })}
          />
          Brak Akcji w następnej Turze
        </label>
        <label className="bot-checkbox">
          <input
            type="checkbox"
            checked={form.noDodge}
            onChange={(event) => patch({ noDodge: event.target.checked })}
          />
          Nie może Unikać
        </label>
        <label className="bot-checkbox">
          <input
            type="checkbox"
            checked={form.noMoveAfterRun}
            onChange={(event) => patch({ noMoveAfterRun: event.target.checked })}
          />
          Bieg zabiera RUCH w następnej Turze
        </label>
        <label className="bot-checkbox">
          <input
            type="checkbox"
            checked={form.dotAfterRun}
            onChange={(event) => patch({ dotAfterRun: event.target.checked })}
          />
          Bieg otwiera ranę na końcu Tury
        </label>
      </div>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          Trafienia w głowę ×
          <input
            type="number"
            min={CPRED_HEAD_DAMAGE_MULTIPLIER}
            max={CPRED_HEAD_DAMAGE_MULTIPLIER_MAX}
            value={form.headDamageMultiplier}
            placeholder="×2"
            title="„Pęknięta czaszka” mnoży obrażenia głowy ×3 zamiast ×2 (s. 188). Puste = zwykłe ×2."
            onChange={(event) => patch({ headDamageMultiplier: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Kara warunkowa
          <input
            type="number"
            min={INJURY_ACTION_PENALTY_MIN}
            max={-1}
            value={form.conditionalPenalty}
            placeholder="−4"
            title="Kara, której VTT nie zastosuje samo — podaje ją rzucającemu do kliknięcia."
            onChange={(event) => patch({ conditionalPenalty: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          …kiedy
          <input
            value={form.conditionalCondition}
            placeholder="Akcje wykonywane tą ręką"
            maxLength={INJURY_CONDITION_MAX_LENGTH}
            onChange={(event) => patch({ conditionalCondition: event.target.value })}
          />
        </label>
      </div>
      <p className="compendium-note">
        Efekt rany wpisz w polu „Opis” — to on trafia na kartę postaci. Kara warunkowa wymaga obu
        pól naraz: liczby i warunku.
      </p>
    </>
  );
}
