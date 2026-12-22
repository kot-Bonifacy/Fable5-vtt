import { type CpredArmorRow, ARMOR_PENALTY_MIN, ARMOR_SP_MAX, ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { NumberStepper } from '../NumberStepper.js';

/**
 * OB w idiomie tej karty: „bieżące z bazowego", tak jak PW i Człowieczeństwo
 * wyżej. Ablacja z etapu 15 zbija lewą liczbę, ↻ przywraca ją do prawej.
 */
export function ArmorSp({
  row,
  update,
}: {
  row: CpredArmorRow;
  update: (rowId: string, patch: Partial<CpredArmorRow>) => void;
}) {
  // Etap 48c (decyzja MG z 10.10): OB i naprawa należą do MG — gracz bieżące
  // OB tylko obniża (ablacja liczy się sama przy trafieniu).
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const ablated = row.spCurrent < row.sp;
  const current = Math.min(row.spCurrent, row.sp);
  return (
    <span className={`armor-sp${ablated ? ' armor-ablated' : ''}`}>
      <NumberStepper
        min={0}
        max={isGm ? row.sp : current}
        value={current}
        onChange={(value) => update(row.id, { spCurrent: value })}
        label="Bieżące OB (po ablacji)"
        title={
          isGm
            ? 'Ablacja: każde przebicie obniża OB o 1. Naprawa przywraca pełną wartość.'
            : 'Ablacja: każde przebicie obniża OB o 1. W górę tylko naprawa: „Napraw” (Test), Prowizorka Technika albo MG.'
        }
      />
      <span className="cp-of">z</span>
      <NumberStepper
        min={0}
        max={ARMOR_SP_MAX}
        value={row.sp}
        readOnly={!isGm}
        onChange={(value) =>
          update(row.id, { sp: value, spCurrent: Math.min(row.spCurrent, value) })
        }
        label="OB pancerza (nieuszkodzonego)"
        {...(isGm ? {} : { title: 'OB pancerza zmienia MG.' })}
      />
      {ablated && isGm && (
        <button
          type="button"
          className="cp-mini-button"
          title="Napraw pancerz do pełnego OB"
          aria-label="Napraw pancerz do pełnego OB"
          onClick={() => update(row.id, { spCurrent: row.sp })}
        >
          ↻
        </button>
      )}
    </span>
  );
}

/**
 * Stage 14c: heavy armor slows the wearer (REF/ZW/RUCH). The turn budget reads
 * exactly this field, and only from worn pieces — the worst one counts, they do
 * not add up (s. 185).
 */
export function ArmorPenalty({
  row,
  update,
}: {
  row: CpredArmorRow;
  update: (rowId: string, patch: Partial<CpredArmorRow>) => void;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
    <NumberStepper
      min={ARMOR_PENALTY_MIN}
      max={0}
      readOnly={!isGm}
      value={row.penalty ?? 0}
      onChange={(value) => update(row.id, { penalty: value === 0 ? undefined : value })}
      format={(value) => (value === 0 ? '0' : `−${Math.abs(value)}`)}
      label="Kara pancerza do REF/ZW/RUCH"
      title="Kara do REF, ZW i RUCH-u. Liczy się najgorsza z noszonych sztuk, kary się nie sumują."
    />
  );
}
