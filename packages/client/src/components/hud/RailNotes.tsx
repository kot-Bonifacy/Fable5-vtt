import type { TokenView } from '@vtt/shared';
import type { HudActiveWeapon } from '../../stores/hudStore.js';

/** Zdania pod akcjami: skradanie, skok wzięty z paska i broń bez kafla. */
export function RailNotes({
  token,
  jumpCostM,
  armedOffRail,
  refused,
  aimHint,
}: {
  token: TokenView;
  /** Koszt Skoku wziętego z paska; null — nikt nie skacze. */
  jumpCostM: number | null;
  /** Broń w ręku, której kafla nie ma na belce. */
  armedOffRail: HudActiveWeapon | null;
  refused: boolean;
  aimHint: string | undefined;
}) {
  return (
    <>
      {token.sneaking && (
        <p className="hud-armed hud-armed--note" data-testid="hud-sneaking">
          <span className="hud-armed-mark" aria-hidden />
          <span>
            <strong>Skradasz się</strong>
            {typeof token.sneakDv === 'number' ? ` — wynik ${token.sneakDv}.` : '.'}
            <span className="hud-armed-hint"> Atak i Bieg kończą tryb.</span>
          </span>
        </p>
      )}
      {jumpCostM !== null && (
        <p className="hud-armed hud-armed--note">
          <span className="hud-armed-mark" aria-hidden />
          <span>
            <strong>Skok</strong> — kliknij podświetlone pole ({jumpCostM} m ruchu).
            <span className="hud-armed-hint"> Esc albo klik obok odkłada skok.</span>
          </span>
        </p>
      )}
      {jumpCostM === null && armedOffRail && (
        <p className="hud-armed hud-armed--note" title={aimHint}>
          <span className="hud-armed-mark" aria-hidden />
          <span>
            W ręku: <strong>{armedOffRail.name}</strong>
            {refused ? '.' : ' — kliknij cel na mapie.'}
          </span>
        </p>
      )}
    </>
  );
}
