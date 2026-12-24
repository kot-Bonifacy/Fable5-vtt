import type { CombatView, TokenView } from '@vtt/shared';
import type { HudContext } from '../../hud.js';
import { useHudStore } from '../../stores/hudStore.js';
import { useRollStore } from '../../stores/rollStore.js';
import { BackupPanel } from '../BackupPanel.js';
import { CombatAwarenessPanel } from '../CombatAwarenessPanel.js';
import {
  GrapplePanel,
  HoldActionForm,
  StabilizeNearbyPicker,
  StabilizePicker,
} from '../CombatForms.js';

/** Formularz akcji, która potrzebuje słów albo celu; te same co w „Walce”. */
export function RailForm({
  token,
  combat,
  combatant,
}: {
  token: TokenView;
  combat: CombatView | null;
  combatant: HudContext['combatant'];
}) {
  const form = useHudStore((s) => s.form);
  const setForm = useHudStore((s) => s.setForm);
  const cupBusy = useRollStore((s) => s.pending !== null);
  if (!form) return null;
  const done = () => setForm(null);

  // Etap 30a: ten formularz działa też poza walką — „poza walką, gdy
  // rozpoczyna się walka albo w trakcie walki" (s. 146). Etap 30c: to samo
  // dotyczy radia — „będąc w niebezpieczeństwie" obejmuje też chwilę przed
  // pierwszą inicjatywą.
  if (form === 'awareness' || form === 'backup') {
    if (!token.characterId) return null;
    const Panel = form === 'awareness' ? CombatAwarenessPanel : BackupPanel;
    return (
      <div className="hud-form">
        <Panel characterId={token.characterId} tokenId={token.id} onDone={done} />
      </div>
    );
  }
  // #42 (01.10): Ustabilizowanie nie czeka na walkę — ranny po starciu bez
  // niego nie zaczyna naturalnego leczenia. Poza walką pacjentem jest każda
  // figura na wyciągnięcie ręki, a Akcji nikt nie liczy.
  if (form === 'stabilize' && !combat) {
    return (
      <div className="hud-form">
        <StabilizeNearbyPicker tokenId={token.id} onDone={done} />
      </div>
    );
  }
  if (!combatant) {
    return (
      <p className="hud-refusal">
        Ta akcja wymaga trwającej walki — dodaj token do kolejki inicjatywy.
      </p>
    );
  }
  if (!combat) return null;
  return (
    <div className="hud-form">
      {form === 'hold' && <HoldActionForm combatant={combatant} onDone={done} />}
      {form === 'stabilize' && (
        <StabilizePicker combat={combat} combatant={combatant} onDone={done} />
      )}
      {form === 'grapple' && (
        <GrapplePanel
          combat={combat}
          combatant={combatant}
          cupBusy={cupBusy}
          startOpen
          onDone={done}
        />
      )}
    </div>
  );
}
