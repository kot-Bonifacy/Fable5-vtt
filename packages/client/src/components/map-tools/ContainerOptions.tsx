import { CONTAINER_PRESET_LOOKS, CONTAINER_PRESETS } from '@vtt/shared';
import { useMapToolStore } from '../../stores/mapToolStore.js';

/** Rodzaj pojemnika, który stanie po kliknięciu w mapę. */
export function ContainerOptions() {
  // Etap 46b2: pojemnik stawia się „żetonem w ręku” z rodzajem — kolejny klik
  // w mapę woła `container:create`. Rząd z rodzajami otwiera przycisk „📦”.
  const placement = useMapToolStore((s) => s.tokenPlacement);
  const setTokenPlacement = useMapToolStore((s) => s.setTokenPlacement);
  const armedContainer = placement?.container ?? null;

  return (
    <div className="map-tool-options" role="group" aria-label="Rodzaj pojemnika">
      {CONTAINER_PRESETS.map((preset) => {
        const look = CONTAINER_PRESET_LOOKS[preset];
        return (
          <button
            key={preset}
            type="button"
            className={`map-tool map-tool--text${armedContainer === preset ? ' map-tool--active' : ''}`}
            aria-pressed={armedContainer === preset}
            title={`${look.name} — kliknij mapę, żeby postawić (Esc anuluje)`}
            onClick={() =>
              setTokenPlacement(
                armedContainer === preset
                  ? null
                  : { name: look.name, imageUrl: look.imageUrl, container: preset },
              )
            }
          >
            {look.name}
          </button>
        );
      })}
      <span className="map-tool-hint">zamek i zawartość — w karcie pojemnika</span>
    </div>
  );
}
