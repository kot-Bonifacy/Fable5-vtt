import { useMemo, useState } from 'react';
import type { CombatView, CombatantView, CpredCharacterData } from '@vtt/shared';
import {
  COMBAT_INITIATIVE_MAX,
  COMBAT_INITIATIVE_MIN,
  CPRED_CHOKE_ROUNDS_TO_UNCONSCIOUS,
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  TOKEN_UNLABELLED_TABLE_NAME,
  metresForRules,
  observedWoundState,
  reachMetresBetweenTokens,
} from '@vtt/shared';
import { combatErrorText, holdCombatAction, sendGrappleAction } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { NumberStepper } from './NumberStepper.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { loadStabilizeCup, useRollStore } from '../stores/rollStore.js';
import { approachThen } from '../map/map-approach.js';

/**
 * The three actions that need words or a target before anything can be booked
 * (stages 14b and 14d), as components with two homes.
 *
 * They were born inside the „Walka" tab and stayed there until stage 16f gave
 * the map its own action bar — at which point the bar needed the same three
 * forms. Copying them would have been the easy move and the wrong one: „what
 * counts as a valid Hold declaration" would then have had two answers, and the
 * one nobody was looking at would have rotted. So the tab and the bar render
 * the *same* components, and each of them owns its own error line, because an
 * error belongs next to the form that produced it.
 */

/** The sheet acting for a participant — needed for any roll, absent for a statist. */
/**
 * Uczestnik z figurą na mapie. Od etapu 26c kolejka inicjatywy może nieść też
 * Czarnego LOD-a, który żadnego ciała nie ma — a wszystkie formularze poniżej
 * mówią o ciałach (Ustabilizowanie, Pochwycenie, Wstrzymanie Akcji).
 */
function hasFigureRow(row: CombatantView): row is CombatantView & { tokenId: string } {
  return typeof row.tokenId === 'string';
}

function useActingCharacter(combatant: CombatantView) {
  const tokens = useTokenStore((s) => s.tokens);
  const characters = useCharacterStore((s) => s.characters);
  return useMemo(() => {
    const token = combatant.tokenId ? tokens[combatant.tokenId] : undefined;
    if (!token?.characterId) return null;
    return characters[token.characterId] ?? null;
  }, [tokens, characters, combatant.tokenId]);
}

/**
 * „Wstrzymanie Akcji" (s. 168): the Action is reserved rather than spent, and
 * what will spend it is either a sentence the GM watches for or a value in the
 * initiative queue. One of the two is required — a declaration with neither is
 * a turn quietly thrown away.
 *
 * The player names only the value (20.10.2026, decyzja MG): a described trigger
 * is the GM's call, so it stays in the GM's form. The value comes pre-set one
 * below the own seat — an empty field with a grey „12" in it read as filled in.
 */
export function HoldActionForm({
  combatant,
  onDone,
}: {
  combatant: CombatantView;
  /** Called once the declaration is accepted, or when the form is dismissed. */
  onDone: () => void;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // Holding lowers the initiative, so the highest value worth declaring is one
  // below the own seat (an unrolled seat leaves the whole queue open).
  const ceiling =
    combatant.initiative === null
      ? COMBAT_INITIATIVE_MAX
      : Math.min(combatant.initiative - 1, COMBAT_INITIATIVE_MAX);
  const [trigger, setTrigger] = useState('');
  const [initiative, setInitiative] = useState('');
  const [value, setValue] = useState(() => Math.max(ceiling, COMBAT_INITIATIVE_MIN));
  const [error, setError] = useState<string | null>(null);

  async function declare() {
    setError(null);
    const trimmed = isGm ? trigger.trim() : '';
    let declared: number | null = value;
    if (isGm) {
      const parsed = Number.parseInt(initiative.trim(), 10);
      declared = Number.isNaN(parsed)
        ? null
        : Math.min(Math.max(parsed, COMBAT_INITIATIVE_MIN), COMBAT_INITIATIVE_MAX);
    }
    if (trimmed.length === 0 && declared === null) {
      setError('Opisz wyzwalacz albo podaj wartość w kolejce inicjatywy.');
      return;
    }
    const ack = await holdCombatAction(
      { ...(trimmed ? { trigger: trimmed } : {}), initiative: declared },
      combatant.id,
    );
    if (!ack.ok) {
      setError(combatErrorText(ack.error));
      return;
    }
    onDone();
  }

  return (
    <div className="combat-hold-form">
      {isGm ? (
        <>
          <label>
            <span>Wyzwalacz</span>
            <input
              type="text"
              value={trigger}
              placeholder="gdy ktoś wyjdzie zza rogu"
              onChange={(e) => setTrigger(e.target.value)}
            />
          </label>
          <label>
            <span>albo inicjatywa</span>
            <input
              type="number"
              value={initiative}
              placeholder={String(Math.max(ceiling, COMBAT_INITIATIVE_MIN))}
              onChange={(e) => setInitiative(e.target.value)}
            />
          </label>
        </>
      ) : ceiling < COMBAT_INITIATIVE_MIN ? (
        <p className="combat-hint">Niżej w kolejce już nie zejdziesz.</p>
      ) : (
        <label>
          <span>Wchodzę przy inicjatywie</span>
          <NumberStepper
            value={value}
            min={COMBAT_INITIATIVE_MIN}
            max={ceiling}
            onChange={setValue}
            label="Inicjatywa, przy której wchodzisz"
          />
        </label>
      )}
      <div className="scene-editor-row">
        <button
          type="button"
          className="small-button"
          disabled={!isGm && ceiling < COMBAT_INITIATIVE_MIN}
          onClick={() => void declare()}
        >
          Wstrzymaj
        </button>
        <button type="button" className="small-button" onClick={onDone}>
          Anuluj
        </button>
      </div>
      {error && <p className="auth-error">{error}</p>}
      <p className="combat-hint">
        {isGm
          ? 'Wstrzymanie obniża inicjatywę w tej Rundzie. Z wartością uczestnik wchodzi sam, gdy kolejka zejdzie do tej wartości; z wyzwalaczem — po „Działam teraz” przy portrecie, zaraz po bieżącej turze. Kto nie zdąży, działa na końcu Rundy. Od następnej wraca na swoje miejsce.'
          : 'Wstrzymanie obniża Twoją inicjatywę w tej Rundzie: wchodzisz sam, gdy kolejka zejdzie do tej wartości, albo wcześniej — „Działam teraz” przy portrecie, zaraz po bieżącej turze. Od następnej Rundy wracasz na swoje miejsce.'}
      </p>
    </div>
  );
}

/**
 * „Ustabilizowanie": whom to work on. The Action is charged by the server when
 * the dice actually fly, so an abandoned cup costs nothing — the same bargain
 * an aimed weapon makes.
 */
export function StabilizePicker({
  combat,
  combatant,
  onDone,
}: {
  combat: CombatView;
  combatant: CombatantView;
  onDone: () => void;
}) {
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  const acting = useActingCharacter(combatant);

  const targets = useMemo(() => {
    const medic = combatant.tokenId ? tokens[combatant.tokenId] : undefined;
    // Uczestnik bez figury (Czarny LOD z 26c) nie jest celem żadnej z tych
    // Akcji — Ustabilizowanie, Pochwycenie i reszta dotyczą ciał. Od 05.11
    // tylko na wyciągnięcie ręki, jak poza walką: serwer i tak odrzuca dalszych
    // (`requireStabilizeReach`), a w pościgu lista wyliczała wrogów z innych aut.
    // „Podejdź sam” (20.12.2026): dalsi pacjenci tej samej sceny wchodzą na
    // listę, jeśli rany widać (`wounded`) — medyk najpierw podchodzi. Nie
    // w pościgu: tam figury siedzą w autach, a marszu po jezdni nie ma.
    const walkable = scene !== null && scene.kind !== 'chase';
    return combat.combatants
      .filter(hasFigureRow)
      .map((row) => {
        const token = tokens[row.tokenId];
        const near =
          row.tokenId === combatant.tokenId ||
          !medic ||
          !token ||
          !scene ||
          metresForRules(reachMetresBetweenTokens(medic, token, scene)) <= CPRED_MELEE_REACH_M;
        return {
          tokenId: row.tokenId,
          name: row.name,
          // Trzy stany, nie dwa: cudze PW nie opuszczają serwera, więc gracz
          // patrzy na tę listę bez liczb i musi dostać „nie wiadomo" zamiast
          // „bez ran" — inaczej lista, która istnieje po to, żeby wybrać
          // konającego, ogłasza, że nikt nie jest ranny.
          wounds: observedWoundState({ hp: token?.hp, statuses: token?.statuses }),
          far: !near,
          sameScene: token !== undefined && token.sceneId === medic?.sceneId,
        };
      })
      .filter((row) => !row.far || (walkable && row.sameScene && row.wounds === 'wounded'))
      .map(({ sameScene: _sameScene, ...row }) => row);
  }, [combat.combatants, combatant.tokenId, scene, tokens]);

  return (
    <StabilizeTargetList
      acting={acting}
      targets={targets}
      medicTokenId={combatant.tokenId ?? undefined}
      onDone={onDone}
    />
  );
}

/**
 * „Ustabilizowanie" poza walką (#42, 01.10) — z paska akcji figury, bez kosztu
 * Akcji.
 *
 * Bez kolejki inicjatywy nie ma listy uczestników, więc pacjentami są figury
 * **na wyciągnięcie ręki** (decyzja MG): sam medyk („w tym siebie", s. 222)
 * i każda widoczna figura sceny w zasięgu ramienia — tym samym, który i tak
 * mierzy serwer (`requireStabilizeReach`). Lista nie proponuje więc nikogo,
 * kogo serwer by odrzucił „za daleko". Do 01.10 slot stał na pasku poza walką
 * i nie robił nic, a ranny po walce nie mógł ruszyć z naturalnym leczeniem.
 */
export function StabilizeNearbyPicker({
  tokenId,
  onDone,
}: {
  /** Figura medyka — ta, której pasek akcji jest otwarty. */
  tokenId: string;
  onDone: () => void;
}) {
  const tokens = useTokenStore((s) => s.tokens);
  const characters = useCharacterStore((s) => s.characters);
  const scene = useSceneStore((s) => s.effectiveScene);
  const medic = tokens[tokenId];
  const acting = medic?.characterId ? (characters[medic.characterId] ?? null) : null;

  const targets = useMemo(() => {
    if (!medic || !scene) return [];
    // „Podejdź sam” (20.12.2026): dalsze figury tej sceny z widocznymi ranami
    // też są na liście — medyk najpierw podchodzi (poza pościgiem).
    const walkable = scene.kind !== 'chase';
    return Object.values(tokens)
      .filter((token) => token.sceneId === medic.sceneId && !token.container)
      .map((token) => ({
        tokenId: token.id,
        name: token.name.length > 0 ? token.name : TOKEN_UNLABELLED_TABLE_NAME,
        wounds: observedWoundState({ hp: token.hp, statuses: token.statuses }),
        self: token.id === medic.id,
        far:
          token.id !== medic.id &&
          metresForRules(reachMetresBetweenTokens(medic, token, scene)) > CPRED_MELEE_REACH_M,
      }))
      .filter((row) => !row.far || (walkable && row.wounds === 'wounded'))
      .sort(
        (a, b) =>
          Number(b.self) - Number(a.self) ||
          Number(a.far) - Number(b.far) ||
          a.name.localeCompare(b.name, 'pl'),
      );
  }, [medic, scene, tokens]);

  return (
    <StabilizeTargetList acting={acting} targets={targets} medicTokenId={tokenId} onDone={onDone} />
  );
}

/** Lista pacjentów i kubek — wspólna dla walki i dla czasu poza nią. */
function StabilizeTargetList({
  acting,
  targets,
  medicTokenId,
  onDone,
}: {
  acting: { id: string; name: string; data: CpredCharacterData } | null;
  targets: {
    tokenId: string;
    name: string;
    wounds: ReturnType<typeof observedWoundState>;
    /** Poza zasięgiem ręki — medyk najpierw podejdzie (20.12.2026). */
    far?: boolean;
  }[];
  /** Figura medyka — ta podchodzi do dalszego pacjenta. */
  medicTokenId?: string;
  onDone: () => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const [error, setError] = useState<string | null>(null);
  // Figura, o której wiadomo, że jest „bez ran", nie ma czego stabilizować —
  // do 18.11 lista podsuwała ją z plakietką, a kubek rzucał na nic (serwer
  // odmawia od tego dnia `STABILIZE_NOT_WOUNDED`). „Nie wiadomo" zostaje:
  // gracz nie zna cudzych PW, a lista istnieje po to, żeby znaleźć konającego.
  const patients = targets.filter((target) => target.wounds !== 'healthy');

  if (patients.length === 0) {
    return (
      <p className="hud-refusal">
        Nikt na wyciągnięcie ręki nie jest ranny — Ustabilizowanie wymaga pacjenta w zasięgu
        ramienia ({CPRED_MELEE_REACH_M} m).
      </p>
    );
  }

  function stabilize(target: { tokenId: string; name: string; far?: boolean }) {
    if (!acting) {
      setError('Ten uczestnik nie ma karty postaci — rzut wykonaj z karty medyka.');
      return;
    }
    const patient = { tokenId: target.tokenId, name: target.name };
    const load = () =>
      loadStabilizeCup(
        { characterId: acting.id, characterName: acting.name },
        patient,
        acting.data,
        registry,
      );
    onDone();
    // Kubek dopiero przy pacjencie: w walce ruch kosztuje jak klik w podłogę,
    // a Akcję serwer liczy, gdy kości polecą — jak dotąd.
    if (target.far === true && medicTokenId)
      approachThen({ tokenId: target.tokenId }, load, medicTokenId);
    else load();
  }

  return (
    <>
      <ul className="combat-picker">
        {patients.map((target) => (
          <li key={target.tokenId} className="combat-picker-row">
            <span className="combat-picker-name">
              {target.name}
              {target.far === true && <span className="combat-picker-note"> · podejdzie</span>}
            </span>
            <button
              type="button"
              className="small-button"
              onClick={() => stabilize(target)}
              title={
                target.far === true
                  ? 'Postać najpierw podejdzie do pacjenta, potem kubek — PT wylicza serwer z progu ran celu'
                  : 'Ładuje kubek — PT wylicza serwer z progu ran celu'
              }
            >
              Ustabilizuj
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="auth-error">{error}</p>}
    </>
  );
}

const GRAPPLE_INTENT_LABELS: Record<'hold' | 'item' | 'escape', string> = {
  hold: 'Pochwycenie',
  item: 'Pochwycenie przedmiotu',
  escape: 'Wyrwanie się',
};

/**
 * Everything a Hold offers this participant (stage 14d).
 *
 * Which half of the panel shows is decided by the relation the server sent, not
 * by a checkbox: an Attacker gets Duszenie / Rzut / Ludzka tarcza / Uwolnienie,
 * a Held one gets „Wyrwij się", and anybody free gets „Pochwycenie…". Somebody
 * standing next to a struggling pair gets both — RAW lets a third party pull
 * them apart.
 */
export function GrapplePanel({
  combat,
  combatant,
  cupBusy,
  /** The bar opens it already unfolded; the „Walka" tab starts it closed. */
  startOpen = false,
  onDone,
}: {
  combat: CombatView;
  combatant: CombatantView;
  cupBusy: boolean;
  startOpen?: boolean;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const [error, setError] = useState<string | null>(null);
  const acting = useActingCharacter(combatant);

  const grapple = combatant.grapple;
  const holding = grapple?.role === 'attacker';
  const held = grapple?.role === 'defender';
  /** Everybody else in the fight — targets for a grab or for a rescue. */
  const others = combat.combatants.filter((row) => row.id !== combatant.id).filter(hasFigureRow);

  /** Duszenie, Rzut, Ludzka tarcza and letting go — no roll, just an Action. */
  async function holdAction(kind: 'choke' | 'throw' | 'human-shield' | 'release') {
    setError(null);
    const ack = await sendGrappleAction(kind, combatant.id);
    if (!ack.ok) {
      setError(combatErrorText(ack.error));
      return;
    }
    onDone?.();
  }

  /** Loads an opposed test into the cup; the server charges the Action later. */
  function attempt(targetTokenId: string, targetName: string, intent: 'hold' | 'item' | 'escape') {
    setError(null);
    if (!acting) {
      setError('Ten uczestnik nie ma karty postaci — Pochwycenie rzuca się z karty.');
      return;
    }
    useRollStore.getState().loadGrappleCup({
      characterId: acting.id,
      characterName: acting.name,
      title: `${GRAPPLE_INTENT_LABELS[intent]} → ${targetName}`,
      modifierTotal: 0,
      attempt: { targetTokenId, attackerTokenId: combatant.tokenId ?? '', intent },
    });
    setOpen(false);
    onDone?.();
  }

  return (
    <div className="combat-grapple">
      <p className="panel-section-title">Zwarcie</p>
      {grapple && (
        <p className="combat-hint combat-hint--held">
          {holding ? `Trzymasz: ${grapple.otherName}` : `Trzyma cię: ${grapple.otherName}`}
          {grapple.shield ? ' · Ludzka tarcza' : ''}
          {grapple.chokeStreak
            ? ` · Duszenie ${grapple.chokeStreak}/${CPRED_CHOKE_ROUNDS_TO_UNCONSCIOUS} rund`
            : ''}
          {' · obie strony −2 do Akcji'}
        </p>
      )}
      <div className="combat-action-grid">
        {holding && (
          <>
            <button
              type="button"
              className="small-button"
              title="Obrażenia równe twojej BC, bez pancerza. Trzy Rundy pod rząd = Nieprzytomny."
              onClick={() => void holdAction('choke')}
            >
              Duszenie
            </button>
            <button
              type="button"
              className="small-button"
              title="Obrażenia równe twojej BC; kończy Trzymanie, a cel jest Powalony."
              onClick={() => void holdAction('throw')}
            >
              Rzut
            </button>
            <button
              type="button"
              className="small-button"
              title="Zasłaniasz się Trzymanym przed ostrzałem (nie przed bronią białą ani strzałem w głowę)."
              disabled={grapple?.shield === true}
              onClick={() => void holdAction('human-shield')}
            >
              Ludzka tarcza
            </button>
            <button
              type="button"
              className="small-button"
              title="Puszczasz Trzymanego — nie kosztuje Akcji."
              onClick={() => void holdAction('release')}
            >
              Uwolnij (za darmo)
            </button>
          </>
        )}
        {!holding && (
          <button
            type="button"
            className="small-button"
            title={
              held
                ? 'Test sporny przeciw Trzymającemu — sukces kończy Trzymanie'
                : 'Test sporny ZW + Bijatyka. Zasięg 2 m, mierzy serwer.'
            }
            disabled={cupBusy}
            onClick={() => setOpen((value) => !value)}
          >
            {held ? 'Wyrwij się…' : 'Pochwycenie…'}
          </button>
        )}
      </div>

      {open && !holding && (
        <ul className="combat-picker">
          {others.map((row) => {
            // Wrestling free is a test against whoever is *doing* the holding,
            // so the only sensible targets for it are Attackers.
            const isAttacker = row.grapple?.role === 'attacker';
            return (
              <li key={row.id} className="combat-picker-row">
                <span className="combat-picker-name">{row.name}</span>
                {isAttacker && <span className="combat-tag">trzyma {row.grapple!.otherName}</span>}
                {isAttacker && (
                  <button
                    type="button"
                    className="small-button"
                    title="Akcja + wygrany test sporny kończy Trzymanie dla wszystkich"
                    onClick={() => attempt(row.tokenId, row.name, 'escape')}
                  >
                    Wyrwij
                  </button>
                )}
                {!held && (
                  <button
                    type="button"
                    className="small-button"
                    onClick={() => attempt(row.tokenId, row.name, 'hold')}
                  >
                    Pochwyć
                  </button>
                )}
                {!held && (
                  <button
                    type="button"
                    className="small-button"
                    title="Zamiast Trzymania — wyrywasz przedmiot z ręki celu (efekt opisowy)"
                    onClick={() => attempt(row.tokenId, row.name, 'item')}
                  >
                    Przedmiot
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="auth-error">{error}</p>}
    </div>
  );
}
