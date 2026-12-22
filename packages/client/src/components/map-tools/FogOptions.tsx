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
import { ToolAction, ToolToggle } from './ToolButton.js';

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
      <ToolToggle
        pressed={fogMode === 'reveal'}
        title={brushPaintsOverride ? 'Odsłoń mimo ścian i ciemności' : 'Odsłanianie mapy'}
        onClick={() => setFogMode('reveal')}
      >
        <IconSun />
      </ToolToggle>
      <ToolToggle
        pressed={fogMode === 'hide'}
        title={brushPaintsOverride ? 'Zakryj mimo światła i linii wzroku' : 'Zakrywanie z powrotem'}
        onClick={() => setFogMode('hide')}
      >
        <IconCloud />
      </ToolToggle>
      <span className="map-tools-sep" aria-hidden />
      <ToolToggle
        pressed={fogShape === 'brush'}
        title="Pędzel — maluj ruchem myszy"
        onClick={() => setFogShape('brush')}
      >
        <IconBrush />
      </ToolToggle>
      <ToolToggle
        pressed={fogShape === 'rect'}
        title="Prostokąt — przeciągnij, by objąć pomieszczenie"
        onClick={() => setFogShape('rect')}
      >
        <IconRect />
      </ToolToggle>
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
      <ToolAction
        title="Cofnij ostatnie pociągnięcie"
        disabled={!sceneId || !hasShapes}
        onClick={() => sceneId && void undoFog(sceneId)}
      >
        <IconUndo />
      </ToolAction>
      <ToolAction
        title={brushPaintsOverride ? 'Pokaż graczom całą mapę' : 'Odsłoń całą mapę'}
        disabled={!sceneId}
        onClick={() => sceneId && void resetFog(sceneId, 'reveal')}
      >
        <IconRevealAll />
      </ToolAction>
      <ToolAction
        title={brushPaintsOverride ? 'Oślep wszystkich' : 'Zakryj całą mapę'}
        disabled={!sceneId}
        onClick={() => sceneId && void resetFog(sceneId, 'hide')}
      >
        <IconCoverAll />
      </ToolAction>
      {brushPaintsOverride && (
        <ToolAction
          title="Wyczyść nadpisania — o widoczności znów decydują ściany i światła"
          disabled={!sceneId || overrideCount === 0}
          onClick={() => sceneId && void resetFog(sceneId, 'clear')}
        >
          <IconEraser />
        </ToolAction>
      )}
    </div>
  );
}
