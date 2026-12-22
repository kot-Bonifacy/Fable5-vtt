import { FOG_BRUSH_MAX_RADIUS, FOG_BRUSH_MIN_RADIUS } from '@vtt/shared';
import { useFogStore } from '../../stores/fogStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { resetFog, undoFog } from '../../socket.js';
import {
  IconBrush,
  IconCloud,
  IconCoverAll,
  IconEraser,
  IconRect,
  IconRevealAll,
  IconSun,
  IconUndo,
} from '../MapIcons.js';

/** Pędzel mgły albo nadpisania widoczności. */
export function FogOptions({ brushPaintsOverride }: { brushPaintsOverride: boolean }) {
  const fogMode = useMapToolStore((s) => s.fogMode);
  const setFogMode = useMapToolStore((s) => s.setFogMode);
  const fogShape = useMapToolStore((s) => s.fogShape);
  const setFogShape = useMapToolStore((s) => s.setFogShape);
  const fogRadius = useMapToolStore((s) => s.fogRadius);
  const setFogRadius = useMapToolStore((s) => s.setFogRadius);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const overrideCount = useFogStore((s) => s.fog?.overrides.length ?? 0);
  const hasShapes = useFogStore(
    (s) => (s.fog?.shapes.length ?? 0) > 0 || (s.fog?.overrides.length ?? 0) > 0,
  );

  return (
    <div
      className="map-tool-options"
      role="group"
      aria-label={brushPaintsOverride ? 'Ustawienia nadpisania' : 'Ustawienia mgły'}
    >
      <button
        type="button"
        className={`map-tool${fogMode === 'reveal' ? ' map-tool--active' : ''}`}
        title={brushPaintsOverride ? 'Odsłoń mimo ścian i ciemności' : 'Odsłanianie mapy'}
        aria-pressed={fogMode === 'reveal'}
        onClick={() => setFogMode('reveal')}
      >
        <IconSun />
      </button>
      <button
        type="button"
        className={`map-tool${fogMode === 'hide' ? ' map-tool--active' : ''}`}
        title={brushPaintsOverride ? 'Zakryj mimo światła i linii wzroku' : 'Zakrywanie z powrotem'}
        aria-pressed={fogMode === 'hide'}
        onClick={() => setFogMode('hide')}
      >
        <IconCloud />
      </button>
      <span className="map-tools-sep" aria-hidden />
      <button
        type="button"
        className={`map-tool${fogShape === 'brush' ? ' map-tool--active' : ''}`}
        title="Pędzel — maluj ruchem myszy"
        aria-pressed={fogShape === 'brush'}
        onClick={() => setFogShape('brush')}
      >
        <IconBrush />
      </button>
      <button
        type="button"
        className={`map-tool${fogShape === 'rect' ? ' map-tool--active' : ''}`}
        title="Prostokąt — przeciągnij, by objąć pomieszczenie"
        aria-pressed={fogShape === 'rect'}
        onClick={() => setFogShape('rect')}
      >
        <IconRect />
      </button>
      {fogShape === 'brush' && (
        <label className="map-tool-slider" title="Promień pędzla">
          <input
            type="range"
            min={FOG_BRUSH_MIN_RADIUS}
            max={Math.min(FOG_BRUSH_MAX_RADIUS, 600)}
            step={4}
            value={fogRadius}
            onChange={(event) => setFogRadius(Number(event.target.value))}
            aria-label="Promień pędzla mgły"
          />
          <span>{fogRadius}</span>
        </label>
      )}
      <span className="map-tools-sep" aria-hidden />
      <button
        type="button"
        className="map-tool"
        title="Cofnij ostatnie pociągnięcie"
        disabled={!sceneId || !hasShapes}
        onClick={() => sceneId && void undoFog(sceneId)}
      >
        <IconUndo />
      </button>
      <button
        type="button"
        className="map-tool"
        title={brushPaintsOverride ? 'Pokaż graczom całą mapę' : 'Odsłoń całą mapę'}
        disabled={!sceneId}
        onClick={() => sceneId && void resetFog(sceneId, 'reveal')}
      >
        <IconRevealAll />
      </button>
      <button
        type="button"
        className="map-tool"
        title={brushPaintsOverride ? 'Oślep wszystkich' : 'Zakryj całą mapę'}
        disabled={!sceneId}
        onClick={() => sceneId && void resetFog(sceneId, 'hide')}
      >
        <IconCoverAll />
      </button>
      {brushPaintsOverride && (
        <button
          type="button"
          className="map-tool"
          title="Wyczyść nadpisania — o widoczności znów decydują ściany i światła"
          disabled={!sceneId || overrideCount === 0}
          onClick={() => sceneId && void resetFog(sceneId, 'clear')}
        >
          <IconEraser />
        </button>
      )}
    </div>
  );
}
