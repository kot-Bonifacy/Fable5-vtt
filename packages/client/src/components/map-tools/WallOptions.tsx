import { WALL_ARMOR_MAX } from '@vtt/shared';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { clearWalls } from '../../socket.js';
import {
  IconBarrier,
  IconDoor,
  IconEye,
  IconEyeOff,
  IconGate,
  IconSnap,
  IconTrashAll,
  IconWall,
  IconWindow,
} from '../MapIcons.js';

/** Ustawienia ścian: rodzaj, udostępnienie, OB i zasłanianie figur. */
export function WallOptions() {
  const wallKind = useMapToolStore((s) => s.wallKind);
  const setWallKind = useMapToolStore((s) => s.setWallKind);
  const wallPlayerToggle = useMapToolStore((s) => s.wallPlayerToggle);
  const setWallPlayerToggle = useMapToolStore((s) => s.setWallPlayerToggle);
  const windowPlayerToggle = useMapToolStore((s) => s.windowPlayerToggle);
  const setWindowPlayerToggle = useMapToolStore((s) => s.setWindowPlayerToggle);
  const wallArmor = useMapToolStore((s) => s.wallArmor);
  const wallHidesFigures = useMapToolStore((s) => s.wallHidesFigures);
  const wallConcealPenalty = useMapToolStore((s) => s.wallConcealPenalty);
  const setWallArmor = useMapToolStore((s) => s.setWallArmor);
  const wallSnapGrid = useMapToolStore((s) => s.wallSnapGrid);
  const setWallSnapGrid = useMapToolStore((s) => s.setWallSnapGrid);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const visibility = useSceneStore((s) => s.effectiveScene?.visibility ?? 'open');
  const hasWalls = useWallStore((s) => s.walls.length > 0);

  return (
    <div className="map-tool-options" role="group" aria-label="Ustawienia ścian">
      {/* Do 27l stały tu jeszcze trzy przyciski trybu — „Rysuj", „Zamek"
          i „Udostępnij" — ostatni ślad gramatyki „tryb wewnątrz narzędzia"
          po 27k. Rygiel i „gracze mogą otwierać" przeszły na kartę
          segmentu (dwuklik), więc pasek robi już tylko jedno: rysuje. */}
      <button
        type="button"
        className={`map-tool${wallKind === 'wall' ? ' map-tool--active' : ''}`}
        title="Ściana pełna — zawsze blokuje widok"
        aria-pressed={wallKind === 'wall'}
        onClick={() => setWallKind('wall')}
      >
        <IconWall />
      </button>
      <button
        type="button"
        className={`map-tool${wallKind === 'door' ? ' map-tool--active' : ''}`}
        title="Drzwi — blokują widok, dopóki są zamknięte; kliknięcie na mapie je otwiera"
        aria-pressed={wallKind === 'door'}
        onClick={() => setWallKind('door')}
      >
        <IconDoor />
      </button>
      <button
        type="button"
        className={`map-tool${wallKind === 'window' ? ' map-tool--active' : ''}`}
        title="Okno — z dystansu zasłania jak ściana („firanka”), przepuszcza przygaszone światło; otwarte jest dziurą w ścianie"
        aria-pressed={wallKind === 'window'}
        onClick={() => setWallKind('window')}
      >
        <IconWindow />
      </button>
      <button
        type="button"
        className={`map-tool${wallKind === 'barrier' ? ' map-tool--active' : ''}`}
        title="Bariera — mapa za nią pozostaje widoczna; może zasłaniać figury. Blokuje przejście i wręcz, strzał i wybuch tracą jej OB"
        aria-pressed={wallKind === 'barrier'}
        onClick={() => setWallKind('barrier')}
      >
        <IconBarrier />
      </button>
      <button
        type="button"
        className={`map-tool${wallKind === 'gate' ? ' map-tool--active' : ''}`}
        title="Brama — przezierna jak bariera; zamknięta blokuje przejście i wręcz i zabiera strzałom OB, kliknięcie na mapie ją otwiera"
        aria-pressed={wallKind === 'gate'}
        onClick={() => setWallKind('gate')}
      >
        <IconGate />
      </button>

      {/* Brama dzieli przełącznik z drzwiami: jedne i drugie stawia się
          pojedynczo, w przejściu, i zwykle są dla graczy (42a). */}
      {(wallKind === 'door' || wallKind === 'gate') && (
        <button
          type="button"
          className={`map-tool${wallPlayerToggle ? ' map-tool--active' : ' map-tool--warn'}`}
          title={
            wallKind === 'gate'
              ? wallPlayerToggle
                ? 'Gracze mogą otwierać tę bramę (widzą ją, gdy jest w polu widzenia)'
                : 'Brama tylko dla MG — gracze jej nie otworzą ani nie zobaczą jako uchwytu'
              : wallPlayerToggle
                ? 'Gracze mogą otwierać te drzwi (widzą je, gdy są w polu widzenia)'
                : 'Drzwi tylko dla MG — gracze ich nie zobaczą ani nie otworzą'
          }
          aria-pressed={wallPlayerToggle}
          onClick={() => setWallPlayerToggle(!wallPlayerToggle)}
        >
          {wallPlayerToggle ? <IconEye /> : <IconEyeOff />}
        </button>
      )}

      {/* OB bariery i bramy (etap 42b) — ile obrażeń traci strzał i wybuch
          w drodze przez nią. Liczba zostaje na pasku do przeładowania strony
          (decyzja MG z 13.09.2026): płot rysuje się odcinkami z tej samej siatki. */}
      {(wallKind === 'barrier' || wallKind === 'gate') && (
        <label
          className="map-tool-slider"
          title="OB — tyle obrażeń traci strzał i wybuch, który przez to przechodzi, zanim dotrze do pancerza celu (0 = bez zmian). Nie zużywa się."
        >
          <span className="map-tool-hint">OB</span>
          <input
            type="number"
            className="map-tool-number"
            min={0}
            max={WALL_ARMOR_MAX}
            step={1}
            value={wallArmor}
            onChange={(event) => setWallArmor(event.target.valueAsNumber)}
            aria-label="OB nowej bariery"
          />
        </label>
      )}

      {(wallKind === 'barrier' || wallKind === 'gate') && (
        <>
          <label className="map-tool-slider map-tool-check">
            <input
              type="checkbox"
              checked={wallHidesFigures}
              onChange={(event) =>
                useMapToolStore.getState().setWallHidesFigures(event.target.checked)
              }
            />
            <span className="map-tool-hint">Zasłania figury</span>
          </label>
          {wallHidesFigures && (
            <label className="map-tool-slider">
              <span className="map-tool-hint">Kara</span>
              <input
                type="number"
                className="map-tool-number"
                min={-99}
                max={0}
                step={1}
                aria-label="Kara za cel zasłonięty nową barierą"
                value={wallConcealPenalty}
                onChange={(event) =>
                  useMapToolStore.getState().setWallConcealPenalty(event.target.valueAsNumber)
                }
              />
            </label>
          )}
        </>
      )}
      {/* Windows keep their own answer to the same question, and default
              to „no": a whole elevation of them would otherwise be a wall of
              handles inviting the party to climb in anywhere. */}
      {wallKind === 'window' && (
        <button
          type="button"
          className={`map-tool${windowPlayerToggle ? ' map-tool--active' : ' map-tool--warn'}`}
          title={
            windowPlayerToggle
              ? 'Gracze mogą otwierać to okno (widzą je, gdy jest w polu widzenia) — otwarte przestaje zasłaniać i przepuszcza pełne światło'
              : 'Okno tylko dla MG — gracze go nie ruszą ani nie zobaczą jako uchwytu'
          }
          aria-pressed={windowPlayerToggle}
          onClick={() => setWindowPlayerToggle(!windowPlayerToggle)}
        >
          {windowPlayerToggle ? <IconEye /> : <IconEyeOff />}
        </button>
      )}

      <span className="map-tools-sep" aria-hidden />
      <button
        type="button"
        className={`map-tool${wallSnapGrid ? ' map-tool--active' : ''}`}
        title={
          wallSnapGrid
            ? 'Przyciąganie do siatki włączone (końce istniejących ścian mają pierwszeństwo)'
            : 'Bez przyciągania do siatki — końce ścian nadal łapią'
        }
        aria-pressed={wallSnapGrid}
        onClick={() => setWallSnapGrid(!wallSnapGrid)}
      >
        <IconSnap />
      </button>

      <span className="map-tools-sep" aria-hidden />
      <button
        type="button"
        className="map-tool map-tool--warn"
        title="Usuń wszystkie ściany z tej sceny. Ctrl+Z cofa"
        disabled={!sceneId || !hasWalls}
        onClick={() => sceneId && void clearWalls(sceneId)}
      >
        <IconTrashAll />
      </button>
      {visibility !== 'dynamic' && (
        <span className="map-tool-hint">
          Poza trybem Dynamiczna ściany nie zasłaniają mapy; zasłanianie figur przez bariery nadal
          działa
        </span>
      )}
    </div>
  );
}
