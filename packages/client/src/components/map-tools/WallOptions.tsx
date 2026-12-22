import type { ComponentType } from 'react';
import { WALL_ARMOR_MAX, type WallKind } from '@vtt/shared';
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
import { ToolAction, ToolToggle } from './ToolButton.js';

const WALL_KIND_TOOLS: readonly { kind: WallKind; title: string; Icon: ComponentType }[] = [
  { kind: 'wall', title: 'Ściana pełna — zawsze blokuje widok', Icon: IconWall },
  {
    kind: 'door',
    title: 'Drzwi — blokują widok, dopóki są zamknięte; kliknięcie na mapie je otwiera',
    Icon: IconDoor,
  },
  {
    kind: 'window',
    title:
      'Okno — z dystansu zasłania jak ściana („firanka”), przepuszcza przygaszone światło; otwarte jest dziurą w ścianie',
    Icon: IconWindow,
  },
  {
    kind: 'barrier',
    title:
      'Bariera — mapa za nią pozostaje widoczna; może zasłaniać figury. Blokuje przejście i wręcz, strzał i wybuch tracą jej OB',
    Icon: IconBarrier,
  },
  {
    kind: 'gate',
    title:
      'Brama — przezierna jak bariera; zamknięta blokuje przejście i wręcz i zabiera strzałom OB, kliknięcie na mapie ją otwiera',
    Icon: IconGate,
  },
];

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
      {WALL_KIND_TOOLS.map(({ kind, title, Icon }) => (
        <ToolToggle
          key={kind}
          pressed={wallKind === kind}
          title={title}
          onClick={() => setWallKind(kind)}
        >
          <Icon />
        </ToolToggle>
      ))}

      {/* Brama dzieli przełącznik z drzwiami: jedne i drugie stawia się
          pojedynczo, w przejściu, i zwykle są dla graczy (42a). */}
      {(wallKind === 'door' || wallKind === 'gate') && (
        <ToolToggle
          pressed={wallPlayerToggle}
          warn={!wallPlayerToggle}
          title={
            wallKind === 'gate'
              ? wallPlayerToggle
                ? 'Gracze mogą otwierać tę bramę (widzą ją, gdy jest w polu widzenia)'
                : 'Brama tylko dla MG — gracze jej nie otworzą ani nie zobaczą jako uchwytu'
              : wallPlayerToggle
                ? 'Gracze mogą otwierać te drzwi (widzą je, gdy są w polu widzenia)'
                : 'Drzwi tylko dla MG — gracze ich nie zobaczą ani nie otworzą'
          }
          onClick={() => setWallPlayerToggle(!wallPlayerToggle)}
        >
          {wallPlayerToggle ? <IconEye /> : <IconEyeOff />}
        </ToolToggle>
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
        <ToolToggle
          pressed={windowPlayerToggle}
          warn={!windowPlayerToggle}
          title={
            windowPlayerToggle
              ? 'Gracze mogą otwierać to okno (widzą je, gdy jest w polu widzenia) — otwarte przestaje zasłaniać i przepuszcza pełne światło'
              : 'Okno tylko dla MG — gracze go nie ruszą ani nie zobaczą jako uchwytu'
          }
          onClick={() => setWindowPlayerToggle(!windowPlayerToggle)}
        >
          {windowPlayerToggle ? <IconEye /> : <IconEyeOff />}
        </ToolToggle>
      )}

      <span className="map-tools-sep" aria-hidden />
      <ToolToggle
        pressed={wallSnapGrid}
        title={
          wallSnapGrid
            ? 'Przyciąganie do siatki włączone (końce istniejących ścian mają pierwszeństwo)'
            : 'Bez przyciągania do siatki — końce ścian nadal łapią'
        }
        onClick={() => setWallSnapGrid(!wallSnapGrid)}
      >
        <IconSnap />
      </ToolToggle>

      <span className="map-tools-sep" aria-hidden />
      <ToolAction
        warn
        title="Usuń wszystkie ściany z tej sceny. Ctrl+Z cofa"
        disabled={!sceneId || !hasWalls}
        onClick={() => sceneId && void clearWalls(sceneId)}
      >
        <IconTrashAll />
      </ToolAction>
      {visibility !== 'dynamic' && (
        <span className="map-tool-hint">
          Poza trybem Dynamiczna ściany nie zasłaniają mapy; zasłanianie figur przez bariery nadal
          działa
        </span>
      )}
    </div>
  );
}
