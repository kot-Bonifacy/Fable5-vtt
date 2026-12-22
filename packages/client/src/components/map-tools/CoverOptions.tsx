import { COVER_HP_MAX } from '@vtt/shared';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useCoverStore } from '../../stores/coverStore.js';
import { useSmokeStore } from '../../stores/smokeStore.js';
import { clearCovers, clearSmoke } from '../../socket.js';
import { IconEye, IconEyeOff, IconTrashAll } from '../MapIcons.js';

/** Ustawienia osłon i kosz dymu. */
export function CoverOptions() {
  const coverHp = useMapToolStore((s) => s.coverHp);
  const setCoverHp = useMapToolStore((s) => s.setCoverHp);
  const coverHidden = useMapToolStore((s) => s.coverHidden);
  const setCoverHidden = useMapToolStore((s) => s.setCoverHidden);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const coverCount = useCoverStore((s) => s.covers.length);
  const smokeCount = useSmokeStore((s) => s.smoke.length);

  return (
    <div className="map-tool-options" role="group" aria-label="Ustawienia osłon">
      {/* One generic „Osłona" since 21.10.2026 (zlecenie MG): the GM types
          the body points instead of picking a material out of the s. 180
          table, and says whether the players see it. */}
      <label
        className="map-tool-slider"
        title="PW nowej osłony — tyle obrażeń przyjmie, zanim stanie się wrakiem (podręcznik, s. 180)"
      >
        <span className="map-tool-hint">PW</span>
        <input
          type="number"
          className="map-tool-number"
          min={1}
          max={COVER_HP_MAX}
          step={1}
          value={coverHp}
          onChange={(event) => setCoverHp(event.target.valueAsNumber)}
          aria-label="PW nowej osłony"
        />
      </label>
      <button
        type="button"
        className={`map-tool${coverHidden ? ' map-tool--active' : ''}`}
        title={
          coverHidden
            ? 'Ukryta — gracze jej nie widzą, ale zatrzymuje kule i ruch; odsłoni się, gdy zatrzyma strzał gracza'
            : 'Widoczna — gracze widzą osłonę na mapie'
        }
        aria-pressed={coverHidden}
        aria-label="Osłona ukryta przed graczami"
        onClick={() => setCoverHidden(!coverHidden)}
      >
        {coverHidden ? <IconEyeOff /> : <IconEye />}
      </button>

      <span className="map-tools-sep" aria-hidden />
      <span className="map-tool-hint">
        {coverCount === 0 ? 'brak osłon' : `osłon: ${coverCount}`}
      </span>
      <button
        type="button"
        className="map-tool map-tool--warn"
        title="Usuń wszystkie osłony z tej sceny. Ctrl+Z cofa"
        disabled={!sceneId || coverCount === 0}
        onClick={() => sceneId && void clearCovers(sceneId)}
      >
        <IconTrashAll />
      </button>

      {/*
        The smoke eraser lives with the cover tool (stage 16h) rather than
        getting a tool of its own: nobody *places* a cloud — a round does —
        so the only control it needs is the one that clears it, and this is
        the panel that already means „things standing on the map".
      */}
      <span className="map-tools-sep" aria-hidden />
      <span className="map-tool-hint">
        {smokeCount === 0 ? 'brak dymu' : `dymu: ${smokeCount}`}
      </span>
      <button
        type="button"
        className="map-tool map-tool--warn"
        title="Rozwiej cały dym na tej scenie (podręcznik nie mówi, kiedy dym opada — decyduje MG)"
        disabled={!sceneId || smokeCount === 0}
        onClick={() => sceneId && clearSmoke(sceneId)}
      >
        <IconTrashAll />
      </button>
    </div>
  );
}
