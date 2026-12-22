import { useState } from 'react';
import { type CpredCharacterData, cpredHealRate, cpredSheetHpMax } from '@vtt/shared';
import { restForADay } from '../../socket.js';

/**
 * Rekonwalescencja (s. 222–223) — jedyne miejsce, z którego PW wracają same.
 *
 * Panel jest **pod progami ran i nad Ranami Krytycznymi**, bo tam czyta się go
 * przy stole: najpierw „jak bardzo mnie boli", potem „ile odzyskam do jutra",
 * a dopiero potem lista złamań.
 *
 * Znika u postaci z kompletem PW i bez rozpoczętego procesu — zdrowemu
 * człowiekowi guzik „Dzień odpoczynku" nie ma co powiedzieć.
 */
export function RecoveryPanel({
  data,
  characterId,
}: {
  data: CpredCharacterData;
  characterId: string;
}) {
  const [busy, setBusy] = useState(false);
  const max = cpredSheetHpMax(data);
  const rate = cpredHealRate(data);
  if (data.hpCurrent >= max && !data.recovery.stabilized) return null;

  async function rest(strained: boolean) {
    setBusy(true);
    try {
      await restForADay(characterId, strained);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cp-panel cp-recovery">
      <div className="cp-field cp-field--notch cp-recovery-field">
        <span className="cp-label">Rekonwalescencja</span>
        {data.recovery.stabilized ? (
          <p className="cp-recovery-rate">
            <strong>+{rate.perDay} PW</strong> za pełny dzień odpoczynku
            <span className="cp-recovery-sources">
              {rate.sources.map((row) => row.label).join(' · ')}
            </span>
          </p>
        ) : (
          <p className="cp-recovery-rate cp-recovery-rate--idle">
            Naturalne leczenie nie ruszyło. Ktoś musi wykonać Akcję „Ustabilizowanie" — dopiero
            wtedy dzień odpoczynku cokolwiek daje (s. 222).
          </p>
        )}
      </div>
      <div className="cp-recovery-buttons">
        <button
          type="button"
          className="primary-button"
          disabled={busy || !data.recovery.stabilized}
          title={
            data.recovery.stabilized
              ? `Minął pełny dzień odpoczynku: +${rate.perDay} PW`
              : 'Najpierw Ustabilizowanie'
          }
          onClick={() => void rest(false)}
        >
          Dzień odpoczynku
        </button>
        <button
          type="button"
          disabled={busy || !data.recovery.stabilized}
          title="Postać się nadwyrężyła: za ten dzień nie odzyskuje PW, rany otwierają się i trzeba ją ustabilizować od nowa (s. 223)."
          onClick={() => void rest(true)}
        >
          Nadwyrężyła się
        </button>
      </div>
    </div>
  );
}
