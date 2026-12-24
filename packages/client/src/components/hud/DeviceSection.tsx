import { takeFigure, type HudContext } from '../../hud.js';
import { activateDeviceVerb, startDeviceTurn, stopDeviceTurn } from '../../net-operated.js';
import { notifyInfo, notifyRefusal } from '../../notices.js';
import { DeviceMoveTile, DeviceVerbTile } from './DeviceTiles.js';

/** „Urządzenie”: ruch i czynności figury przejętej z Sieci (etap 70b). */
export function DeviceSection({
  device,
  tokenId,
}: {
  device: NonNullable<HudContext['device']>;
  tokenId: string;
}) {
  const { move, verbs } = device;
  if (verbs.length === 0 && !move) return null;
  return (
    <section className="hud-group">
      <h3 className="hud-group-title">Urządzenie</h3>
      <div className="hud-slots hud-slots--medium">
        {move && (
          <DeviceMoveTile
            slot={move}
            onActivate={() => {
              takeFigure(tokenId, false);
              if (move.disabled) notifyRefusal('action', move.disabled);
              else {
                notifyInfo('Kliknij podłoże, dokąd urządzenie ma pojechać.', {
                  title: move.label,
                  topic: 'net',
                });
              }
            }}
          />
        )}
        {verbs.map((slot) => (
          <DeviceVerbTile
            key={slot.id}
            slot={slot}
            onActivate={() => {
              takeFigure(tokenId, false);
              activateDeviceVerb(tokenId, slot);
            }}
            onHold={(holding) => {
              if (!holding) {
                stopDeviceTurn();
                return;
              }
              takeFigure(tokenId, false);
              startDeviceTurn(tokenId, slot);
            }}
          />
        ))}
      </div>
    </section>
  );
}
