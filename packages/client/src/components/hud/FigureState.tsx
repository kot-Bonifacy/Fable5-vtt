import type { CombatView, NetOperatedState, TokenView } from '@vtt/shared';
import { gmSteerLocked } from '../../combat-steer.js';
import type { HudContext } from '../../hud.js';
import { FigureInjuries } from '../FigureInjuries.js';
import { FigureSkills } from '../FigureSkills.js';
import { HudIcon } from '../HudIcon.js';
import { IconEye } from '../MapIcons.js';
import { TurnBudget } from '../TurnBudget.js';
import { StatEffectChips, StatusChips } from './StatusChips.js';

/** Co stan aktywacji przejętego urządzenia znaczy dla gracza — jedno zdanie. */
const DEVICE_STATE_TEXT: Record<NetOperatedState, string> = {
  ready: 'pierwsza czynność: Akcja Sieciowa',
  active: 'aktywne w tej Turze',
  spent: 'czynność wykonana',
  'node-used': 'węzeł użyty w tej Turze',
  free: 'poza walką bez kosztu',
};

/** Belka bez figury: co kliknąć albo kogo poprosić o postać. */
export function NoFigure({ noCharacter }: { noCharacter: boolean }) {
  return (
    <p className="hud-empty">
      <HudIcon name="stand-up" className="hud-empty-icon" />
      <span>
        {/* #58: nowy gracz bez postaci dostawał radę o tokenie, którego nie ma. */}
        {noCharacter
          ? 'Nie masz jeszcze postaci — poproś o nią MG w zakładce „Postacie” po prawej.'
          : 'Kliknij token, którym chcesz sterować. Potem klik w podłoże prowadzi go tam (w walce cel poza zielonymi śladami kliknij drugi raz), a klik w przeciwnika celuje.'}
      </span>
    </p>
  );
}

/** Między tożsamością a bronią: w jakim stanie jest figura i czy nią sterujesz. */
export function FigureState({
  context,
  token,
  isGm,
  combat,
}: {
  context: HudContext;
  token: TokenView;
  isGm: boolean;
  combat: CombatView | null;
}) {
  const { device } = context;
  return (
    <>
      <StatusChips statuses={token.statuses} />
      <StatEffectChips effects={context.statEffects} />

      {/* Etap 70b: przejęte urządzenie mówi, przez co je trzymasz i co
          zostało z aktywacji — budżetu tury nie ma, płaci netrunner. */}
      {device && (
        <p className="hud-device-via" data-testid="hud-device">
          <span>
            przez: <strong>{device.nodeLabel}</strong>
          </span>
          <span data-device-state={device.state}>{DEVICE_STATE_TEXT[device.state]}</span>
        </p>
      )}

      {/* Showing is not steering: the rail fills itself in with this
          figure, but the map still belongs to nobody until the user says
          so. Without this line an unmoving token after a click on the floor
          reads as a broken map rather than as „you have not picked me up". */}
      {/* Etap 50b: MG w trwającej walce nie bierze figury klikiem na mapie. */}
      {!context.steering && (
        <p
          className="hud-preview"
          title={
            gmSteerLocked(isGm, combat)
              ? 'Panel pokazuje figurę, ale nią nie sterujesz — w walce weź ją z portretu na pasie inicjatywy, z menu figury albo naciśnij slot.'
              : 'Panel pokazuje figurę, ale nią nie sterujesz — kliknij ją na mapie albo naciśnij slot.'
          }
        >
          {/* Plakietka zamiast zdania (17.10, MG): „jak przejąć” mówi
              podpowiedź wyżej, na pasku wystarczy, że to nie twoja ręka. */}
          <IconEye size={15} />
          <strong className="hud-preview-tag">Podgląd</strong>
          <span>nie sterujesz</span>
        </p>
      )}

      {context.turn && <TurnBudget budget={context.turn} variant="rail" />}
      {context.refusal && <p className="hud-refusal">{context.refusal}</p>}

      {/* Karta jest, ale nie twoja (28.08) — i to **nie** jest przypadek
          pustego paska niżej. Akcje z katalogu (Ustabilizowanie, Bieg…)
          nie potrzebują karty, więc `slots` nigdy nie jest puste i wygląda
          to jak figura, która po prostu nie ma broni. Przy oględzinach
          wyszło, że pierwsza wersja tej poprawki wisiała pod
          `slots.length === 0` i z tego powodu nie pokazywała się nigdy. */}
      {context.sheetNotMine && (
        <p className="hud-refusal">
          Ta figura ma kartę postaci, ale nie jest przypisana do ciebie — dlatego pasek nie zna jej
          broni. Poproś MG, żeby ustawił cię właścicielem karty.
        </p>
      )}

      {/* Etap 31.08: rany i Testy figury bez karty. Stoją **nad** bronią,
          bo obie odpowiadają na pytanie „w jakim ona jest stanie", a nie
          „co może zrobić" — i bo rana zabierająca Akcję tłumaczy wyszarzone
          przyciski niżej. Przy figurze z kartą, którą ten klient ma, nie
          ma ich wcale: tam jedno i drugie mieszka na karcie. Gracz widzi
          tu rany postaci kolegi z drużyny (71h2, #88) — i leczy je swoją. */}
      {context.injuries.length > 0 || (context.isGm && !token.characterId) ? (
        <FigureInjuries tokenId={token.id} injuries={context.injuries} />
      ) : null}
      {context.figureSkills.length > 0 && (
        <FigureSkills
          tokenId={token.id}
          name={token.name}
          skills={context.figureSkills}
          disabled={context.refusal}
        />
      )}

      {context.slots.length === 0 && !device && (
        <p className="hud-empty">
          <HudIcon name="pistol" className="hud-empty-icon" />
          <span>
            Ten token nie ma broni ani profilu bojowego — podłącz kartę postaci albo uzupełnij
            profil w „Edytuj…”.
          </span>
        </p>
      )}
    </>
  );
}
