import { useMemo } from 'react';
import type { CpredStatEffect } from '@vtt/shared';
import {
  cpredStatusSeverity,
  describeCpredStatEffect,
  describeCpredStatEffectTimer,
  describeCpredStatEffectValue,
} from '@vtt/shared';
import { useGameTimeStore } from '../../stores/gameTimeStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { StatusIcon } from '../HudIcon.js';

/**
 * The combat HUD (stage 16f) — a rail down the left edge of the table.
 *
 * It answers the two questions a turn is made of without opening anything:
 * **who am I** (portrait, HP, armour, statuses, what is left of the turn) and
 * **what can I do** (weapons with their fire modes, a reload, the handful of
 * catalogue actions worth a key). Everything it offers already existed behind a
 * panel; that stage only stopped the fight from being played through panels.
 *
 * Stage 27h gave it a face. Until then it was nine identical boxes with words
 * in them — a weapon, a reload and an Action were the same rectangle, the
 * magazine was a fraction to be read, and nothing on screen moved when the
 * figure lost hit points. Now the shape of a slot says what kind of thing it is
 * (`CpredSlotIcon` from `shared`), the magazine is a gauge, and damage arrives
 * as a number that flies off the bar.
 *
 * Not a second rulebook. The slots come from `hotbarSlotsFor` in `shared` with
 * their refusals attached, the budget arrives from the server already computed,
 * and pressing a slot ends in an event that stage 14b, 14d or 16b already
 * defined. The three forms that need words or a target are the *same*
 * components the „Walka" tab renders.
 */

/** Statuses as chips: the registry's glyph plus the name it prints. */
export function StatusChips({ statuses }: { statuses: readonly string[] }) {
  const registry = useTokenStore((s) => s.statuses);
  const byId = useMemo(() => new Map(registry.map((row) => [row.id, row])), [registry]);
  if (statuses.length === 0) return null;
  return (
    <ul className="hud-statuses">
      {statuses.map((id) => {
        const definition = byId.get(id);
        // The registry's `icon` is a *file* („/public/cpred/status-icons/…"),
        // not a glyph — the map draws it as a sprite, the panel as a mask that
        // takes the chip's colour (`StatusIcon`). A status whose registry entry
        // has not arrived yet still gets its id rather than vanishing.
        return (
          <li key={id} className={`hud-status hud-status--${cpredStatusSeverity(id)}`}>
            {definition && <StatusIcon src={definition.icon} />}
            <span>{definition?.name ?? id}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Efekty czasowe na Cechach jako chipy (etap 39).
 *
 * Stoją tuż pod naklejkami, bo odpowiadają na to samo pytanie („co jest z tą
 * figurą teraz"), a nad budżetem tury, bo tłumaczą liczby, które ten budżet
 * pokazuje: figura pod Skorpionem przejdzie krótszy dystans i ma prawo
 * powiedzieć dlaczego, zanim gracz zdąży pomyśleć, że mapa się zepsuła.
 *
 * Zdejmowanie jest **wyłącznie na karcie**, nie tutaj: guzik ⌫ w pasku byłby
 * czwartym miejscem, w którym MG kasuje coś jednym kliknięciem obok slotów
 * broni, a pasek jest tym panelem, w którym pomyłkowe kliknięcie jest najtańsze.
 */
export function StatEffectChips({ effects }: { effects: readonly CpredStatEffect[] }) {
  const minutes = useGameTimeStore((s) => s.minutes);
  if (effects.length === 0) return null;
  return (
    <ul className="hud-stat-effects">
      {effects.map((effect) => (
        <li
          key={effect.id}
          className={`hud-stat-effect${
            effect.value < 0 ? ' hud-stat-effect--down' : ' hud-stat-effect--up'
          }`}
          title={`${describeCpredStatEffect(effect)} — ${describeCpredStatEffectTimer(effect, {
            round: null,
            minutes,
          })}`}
        >
          <span className="hud-stat-effect-value">{describeCpredStatEffectValue(effect)}</span>
          <span className="hud-stat-effect-source">{effect.source}</span>
        </li>
      ))}
    </ul>
  );
}
