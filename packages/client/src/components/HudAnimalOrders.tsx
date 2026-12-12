import { useEffect, useState } from 'react';
import type { CreatureCommandKind, CreatureMode, CreatureOrder } from '@vtt/shared';
import { CREATURE_COMMAND_LABELS, CREATURE_MODE_LABELS, CREATURE_MODES } from '@vtt/shared';
import { notifyRefusal } from '../notices.js';
import { animalErrorText, animalTurn, commandAnimal, setAnimalMode } from '../socket.js';
import { useAnimalTurnStore } from '../stores/animalTurnStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useCombatStore } from '../stores/combatStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { HudIcon } from './HudIcon.js';
import { useHudTip } from './HudTip.js';

/**
 * „Sterowanie” i „Rozkaz” przy figurze psa (etap 83d). Dwa rządki stanu nad
 * „Głosem”, nie w „Akcjach” (MG 29.11): tryb prowadzenia, osiem rozkazów, zdanie
 * o bieżącym rozkazie i — w turze psa — odliczanie z „Wstrzymaj”.
 *
 * Gracz nie czyta tu skrótu „AI” (decyzja MG 12.12.2026): tryby to „Ręcznie”
 * i „Samodzielnie”, a pies bez modelu działa „odruchowo”.
 */

const MODE_ICONS: Record<CreatureMode, string> = { manual: 'mode-manual', auto: 'mode-auto' };

const MODE_TIPS: Record<CreatureMode, string> = {
  manual: 'Prowadzisz psa jak własną figurę: ruch, Kły i tura należą do ciebie.',
  auto: 'Pies chodzi za tobą, słucha rozkazów i sam gra swoje tury. W walce rozkaz wymaga Testu INT + Opieka nad zwierzętami.',
};

const COMMANDS: readonly { kind: CreatureCommandKind; icon: string; tip: string }[] = [
  {
    kind: 'attack',
    icon: 'order-attack',
    tip: 'Kliknij potem figurę na mapie. Poza walką ugryzienie zaczyna starcie.',
  },
  {
    kind: 'guard',
    icon: 'order-guard',
    tip: 'Poza walką zostaje i ostrzega przed obcymi. W walce trzyma się ciebie i gryzie, kto cię zaatakował.',
  },
  { kind: 'heel', icon: 'order-heel', tip: 'Wraca do ciebie i trzyma się przy nodze.' },
  { kind: 'stay', icon: 'dog', tip: 'Nie rusza się z miejsca.' },
  {
    kind: 'search',
    icon: 'order-search',
    tip: 'Obchodzi okolicę i węszy. Warknie, gdy wyczuje ukrytego.',
  },
  { kind: 'release', icon: 'order-release', tip: 'Przestaje gryźć i wraca do ciebie.' },
  { kind: 'quiet', icon: 'order-quiet', tip: 'Nie szczeka i nie wyje. Bez Testu.' },
  { kind: 'free', icon: 'order-free', tip: 'Zdejmuje rozkaz i ciszę. Bez Testu.' },
];

/** Zdanie o bieżącym rozkazie — osobno, żeby dało się je sprawdzić testem. */
export function orderSentence(
  order: CreatureOrder | null,
  quiet: boolean,
  targetName: string | undefined,
): string {
  const tail = quiet ? ' · cicho' : '';
  if (!order) return `bez rozkazu${tail}`;
  const target = order.targetId ? ` → ${targetName ?? 'poza wzrokiem'}` : '';
  return `${CREATURE_COMMAND_LABELS[order.kind]}${target}${order.obeys ? '' : ' — nie słucha'}${tail}`;
}

/** Rozkaz z belki i z kliknięcia figury — odmowa w kanale, Test zapowiedziany. */
export async function giveAnimalCommand(
  characterId: string,
  command: CreatureCommandKind,
  targetTokenId?: string,
): Promise<void> {
  const ack = await commandAnimal({
    characterId,
    command,
    ...(targetTokenId ? { targetTokenId } : {}),
  });
  if (!ack.ok) notifyRefusal('action', animalErrorText(ack.error));
}

/** Przełącznik trybu — ten sam w belce i na karcie psa. */
export function AnimalModeSwitch({
  characterId,
  mode,
  className,
}: {
  characterId: string;
  mode: CreatureMode;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function pick(next: CreatureMode) {
    if (busy || next === mode) return;
    setBusy(true);
    const ack = await setAnimalMode({ characterId, mode: next });
    setBusy(false);
    if (!ack.ok) notifyRefusal('action', animalErrorText(ack.error));
  }

  return (
    <div className={className ?? 'hud-animal-modes'} role="radiogroup" aria-label="Sterowanie psem">
      {CREATURE_MODES.map((option) => (
        <ModeButton
          key={option}
          mode={option}
          on={option === mode}
          disabled={busy}
          onClick={() => void pick(option)}
        />
      ))}
    </div>
  );
}

function ModeButton({
  mode,
  on,
  disabled,
  onClick,
}: {
  mode: CreatureMode;
  on: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const tip = useHudTip({ title: CREATURE_MODE_LABELS[mode], body: MODE_TIPS[mode] });
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className={`hud-animal-mode${on ? ' hud-animal-mode--on' : ''}`}
      disabled={disabled}
      onClick={onClick}
      {...tip}
    >
      <HudIcon name={MODE_ICONS[mode]} className="hud-animal-mode-icon" />
      <span>{CREATURE_MODE_LABELS[mode]}</span>
    </button>
  );
}

export function AnimalControlBar({
  characterId,
  tokenId,
}: {
  characterId: string;
  tokenId: string;
}) {
  const card = useCharacterStore((s) => s.characters[characterId]);
  const creature = card?.data.creature;
  const targetId = creature?.order?.targetId;
  const targetName = useTokenStore((s) => (targetId ? s.tokens[targetId]?.name : undefined));
  const picking = useAnimalTurnStore((s) => s.picking?.characterId === characterId);
  const turn = useAnimalTurnStore((s) => s.turns[characterId]);
  const itsTurn = useCombatStore((s) => {
    const combat = s.combat;
    return (
      combat?.combatants.find((row) => row.id === combat.activeCombatantId)?.tokenId === tokenId
    );
  });
  if (!card || !creature) return null;
  // Pies bez gracza — prowadzi go MG ręką, więc nie ma czym sterować.
  if (!card.ownerId || !creature.ownerCharacterId) return null;
  const auto = creature.mode === 'auto';

  return (
    <div className="hud-animal" data-testid="hud-animal">
      <AnimalModeSwitch characterId={characterId} mode={creature.mode} />
      {auto && (
        <>
          <div className="hud-sight hud-animal-orders" role="group" aria-label="Rozkaz">
            {COMMANDS.map(({ kind, icon, tip }) => (
              <OrderButton
                key={kind}
                kind={kind}
                icon={icon}
                tip={tip}
                on={
                  (kind === 'attack' && picking) ||
                  creature.order?.kind === kind ||
                  (kind === 'quiet' && creature.quiet)
                }
                onClick={() => {
                  const store = useAnimalTurnStore.getState();
                  if (kind !== 'attack') {
                    store.stopPicking();
                    void giveAnimalCommand(characterId, kind);
                  } else if (picking) store.stopPicking();
                  else store.startPicking(characterId, card.name);
                }}
              />
            ))}
          </div>
          <p className="hud-animal-order" data-testid="hud-animal-order">
            Rozkaz: <strong>{orderSentence(creature.order, creature.quiet, targetName)}</strong>
          </p>
          {turn && itsTurn && (
            <AnimalTurnRow characterId={characterId} phase={turn.phase} endsAt={turn.endsAt} />
          )}
        </>
      )}
    </div>
  );
}

function OrderButton({
  kind,
  icon,
  tip: body,
  on,
  onClick,
}: {
  kind: CreatureCommandKind;
  icon: string;
  tip: string;
  on: boolean;
  onClick: () => void;
}) {
  const tip = useHudTip({ title: CREATURE_COMMAND_LABELS[kind], body });
  return (
    <button
      type="button"
      className={`hud-sight-mode hud-animal-command${on ? ' hud-sight-mode--on' : ''}`}
      aria-pressed={on}
      onClick={onClick}
      {...tip}
    >
      <HudIcon name={icon} className="hud-sight-icon" />
      <span className="visually-hidden">{CREATURE_COMMAND_LABELS[kind]}</span>
    </button>
  );
}

function AnimalTurnRow({
  characterId,
  phase,
  endsAt,
}: {
  characterId: string;
  phase: 'waiting' | 'playing' | 'held' | 'done';
  endsAt: number | undefined;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== 'waiting') return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function send(action: 'hold' | 'go') {
    const ack = await animalTurn({ characterId, action });
    if (!ack.ok) notifyRefusal('action', animalErrorText(ack.error));
  }

  const left = endsAt === undefined ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const held = phase === 'held';
  return (
    <div className="hud-animal-turn" data-testid="hud-animal-turn">
      <span aria-live="polite">
        {held ? 'Czeka na ciebie' : phase === 'waiting' ? 'Zaraz ruszy' : 'Działa…'}
      </span>
      {phase === 'waiting' && (
        <span className="hud-animal-count" aria-hidden>
          {left}
        </span>
      )}
      <button
        type="button"
        className="small-button"
        onClick={() => void send(held ? 'go' : 'hold')}
      >
        {held ? '▶ Dalej' : '⏸ Wstrzymaj'}
      </button>
    </div>
  );
}
