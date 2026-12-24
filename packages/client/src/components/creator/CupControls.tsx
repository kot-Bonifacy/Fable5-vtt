import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { clearCreationCup, loadCreationCup, useCreationStore } from '../../stores/creationStore.js';
import { useRollStore, type PendingCreation } from '../../stores/rollStore.js';

/**
 * One die per throw, through the cup (zlecenie MG z 17.09): shaking it is what
 * a player came here for, and the shake really seeds the server's dice. „Weź
 * kubek" walks what is still missing in order and reloads after each throw. The
 * GM keeps a plain button — five NPCs in an evening is not a ceremony.
 */
export function CupControls({
  next,
  missing,
  plainTitle,
  onPlainRoll,
}: {
  next: PendingCreation | null;
  /** Ile rzutów jeszcze brakuje. */
  missing: number;
  plainTitle: string;
  onPlainRoll: () => void;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const busy = useCreationStore((s) => s.busy);
  const inCup = useRollStore((s) => s.creation !== null);
  return (
    <>
      <button
        type="button"
        className={`small-button ${inCup ? '' : 'small-button--primary'}`}
        disabled={busy || (!inCup && next === null)}
        onClick={() => (inCup ? clearCreationCup() : next && loadCreationCup(next))}
      >
        {inCup ? '↩ Odłóż kubek' : '🥤 Weź kubek'}
      </button>
      {isGm && missing > 0 && (
        <button
          type="button"
          className="small-button"
          disabled={busy}
          title={plainTitle}
          onClick={onPlainRoll}
        >
          🎲 Rzuć brakujące
        </button>
      )}
    </>
  );
}
