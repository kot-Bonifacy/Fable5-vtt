import type { NetAbilityId, NetProgramClass } from '@vtt/shared';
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
import type { EditorFieldsProps } from './form.js';

export function ProgramFields({ form, patch }: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          Klasa
          <select
            value={form.programClass}
            onChange={(event) => patch({ programClass: event.target.value as NetProgramClass })}
          >
            {NET_PROGRAM_CLASSES.map((id) => (
              <option key={id} value={id}>
                {NET_PROGRAM_CLASS_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <label className="bot-field bot-field--inline">
          Cel
          <select
            value={form.programTarget}
            onChange={(event) => patch({ programTarget: event.target.value })}
          >
            <option value="">—</option>
            {NET_PROGRAM_TARGETS.map((id) => (
              <option key={id} value={id}>
                {NET_PROGRAM_TARGET_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="bot-checkbox">
        <input
          type="checkbox"
          checked={form.programBlackIce}
          onChange={(event) => patch({ programBlackIce: event.target.checked })}
        />
        Czarny LOD (zajmuje 2 gniazda, ma PER i PRĘ)
      </label>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          ATK
          <input
            type="number"
            min={0}
            max={30}
            value={form.programAtk}
            onChange={(event) => patch({ programAtk: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          OBR
          <input
            type="number"
            min={0}
            max={30}
            value={form.programDef}
            onChange={(event) => patch({ programDef: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          REZ
          <input
            type="number"
            min={0}
            max={30}
            value={form.programRez}
            onChange={(event) => patch({ programRez: event.target.value })}
          />
        </label>
      </div>
      {form.programBlackIce ? (
        <div className="bot-row-inline">
          <label className="bot-field bot-field--inline">
            PER
            <input
              type="number"
              min={0}
              max={30}
              value={form.programPer}
              title="Trudność ucieczki Ślizgiem"
              onChange={(event) => patch({ programPer: event.target.value })}
            />
          </label>
          <label className="bot-field bot-field--inline">
            PRĘ
            <input
              type="number"
              min={0}
              max={30}
              value={form.programSpeed}
              title="Szybkość reakcji przy wykryciu intruza"
              onChange={(event) => patch({ programSpeed: event.target.value })}
            />
          </label>
        </div>
      ) : null}
      {/* Mechanika „Efektu" (etap 26c). Zdanie z podręcznika zostaje
                  opisem, a te pola są tym, na czym działa silnik — dzięki temu
                  wymyślony Program walczy tak samo jak Kraken. */}
      <p className="panel-section-title">Efekt (mechanika)</p>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          k6 Programom
          <input
            type="number"
            min={0}
            max={12}
            value={form.fxVsProgram}
            title="Kości obrażeń wobec Programów, które nie są Czarnym LOD-em"
            onChange={(event) => patch({ fxVsProgram: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          k6 Czarnym LOD-om
          <input
            type="number"
            min={0}
            max={12}
            value={form.fxVsBlackIce}
            onChange={(event) => patch({ fxVsBlackIce: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          k6 w mózg
          <input
            type="number"
            min={0}
            max={12}
            value={form.fxVsBrain}
            title="Obrażenia bezpośrednie — pancerz ich nie zatrzymuje"
            onChange={(event) => patch({ fxVsBrain: event.target.value })}
          />
        </label>
      </div>
      {form.programClass === 'booster' ? (
        <div className="bot-row-inline">
          <label className="bot-field bot-field--inline">
            Premia
            <input
              type="number"
              min={-10}
              max={10}
              value={form.fxBoostValue}
              onChange={(event) => patch({ fxBoostValue: event.target.value })}
            />
          </label>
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
          <label className="bot-checkbox">
            <input
              type="checkbox"
              checked={form.fxBoostSpeed}
              onChange={(event) => patch({ fxBoostSpeed: event.target.checked })}
            />
            Do Prędkości (wykrycie przez LOD-a)
          </label>
        </div>
      ) : null}
      {form.programClass === 'defender' ? (
        <div className="bot-row-inline">
          <label className="bot-field bot-field--inline">
            Rodzaj obrony
            <select
              value={form.fxGuard}
              onChange={(event) => patch({ fxGuard: event.target.value })}
            >
              <option value="">—</option>
              {NET_GUARD_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {NET_GUARD_KIND_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
          {form.fxGuard === 'armour' ? (
            <label className="bot-field bot-field--inline">
              Obniża o
              <input
                type="number"
                min={1}
                max={30}
                value={form.fxGuardValue}
                onChange={(event) => patch({ fxGuardValue: event.target.value })}
              />
            </label>
          ) : null}
        </div>
      ) : null}
      <div className="compendium-hooks">
        {NET_PROGRAM_HOOKS.map((hook) => (
          <label key={hook} className="bot-checkbox">
            <input
              type="checkbox"
              checked={form.fxHooks.includes(hook)}
              onChange={(event) =>
                patch({
                  fxHooks: event.target.checked
                    ? [...form.fxHooks, hook]
                    : form.fxHooks.filter((id) => id !== hook),
                })
              }
            />
            {NET_PROGRAM_HOOK_LABELS[hook]}
          </label>
        ))}
      </div>
      {form.fxHooks.includes('glue') ? (
        <label className="bot-field bot-field--inline">
          Jak długo trzyma
          <select value={form.fxGlue} onChange={(event) => patch({ fxGlue: event.target.value })}>
            {NET_GLUE_DURATIONS.map((id) => (
              <option key={id} value={id}>
                {id === 'd6rounds' ? '1k6 Rund' : 'do końca kolejnej Tury'}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="bot-checkbox">
        <input
          type="checkbox"
          checked={form.fxDestroys}
          onChange={(event) => patch({ fxDestroys: event.target.checked })}
        />
        Zamiast derezować — niszczy
      </label>
      <label className="bot-checkbox">
        <input
          type="checkbox"
          checked={form.fxSingleCopy}
          onChange={(event) => patch({ fxSingleCopy: event.target.checked })}
        />
        Tylko jedna kopia naraz
      </label>
      <label className="bot-checkbox">
        <input
          type="checkbox"
          checked={form.fxOncePerEntry}
          onChange={(event) => patch({ fxOncePerEntry: event.target.checked })}
        />
        Raz na wejście do Architektury
      </label>
      <label className="bot-field">
        Ikona
        <input
          value={form.programIcon}
          maxLength={200}
          placeholder="Jak Program wygląda w Sieci"
          onChange={(event) => patch({ programIcon: event.target.value })}
        />
      </label>
    </>
  );
}
