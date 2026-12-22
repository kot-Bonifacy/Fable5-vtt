import { useSceneStore } from '../../stores/sceneStore.js';
import { updateScene } from '../../socket.js';
import { IconTrashAll } from '../MapIcons.js';
import { ToolAction } from './ToolButton.js';

/** Miejsce startu drużyny. */
export function SpawnOptions() {
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const spawn = useSceneStore((s) => s.effectiveScene?.spawn ?? null);

  return (
    <div className="map-tool-options" role="group" aria-label="Miejsce startu graczy">
      <span className="map-tool-hint">
        {spawn
          ? `punkt startu: ${Math.round(spawn.x)}, ${Math.round(spawn.y)} px`
          : 'brak punktu — gracz zaczyna pośrodku dolnej krawędzi mapy'}
      </span>
      <ToolAction
        warn
        title="Usuń wyznaczony punkt startu — gracze wrócą do środka dolnej krawędzi mapy"
        disabled={!sceneId || !spawn}
        onClick={() => sceneId && void updateScene(sceneId, { spawn: null })}
      >
        <IconTrashAll />
      </ToolAction>
    </div>
  );
}
