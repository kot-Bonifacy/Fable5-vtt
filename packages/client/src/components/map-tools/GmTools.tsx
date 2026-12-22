import type { Dispatch, SetStateAction } from 'react';
import { useFogStore } from '../../stores/fogStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { ChaseWindowButton } from '../ChaseWindow.js';
import {
  IconCover,
  IconCrate,
  IconFlag,
  IconFog,
  IconHazard,
  IconLamp,
  IconPin,
  IconSocket,
  IconWall,
} from '../MapIcons.js';

/** Narzędzia sceny — widzi je tylko MG. */
export function GmTools({
  brushPaintsOverride,
  brushAvailable,
  containerMenu,
  setContainerMenu,
}: {
  brushPaintsOverride: boolean;
  brushAvailable: boolean;
  containerMenu: boolean;
  setContainerMenu: Dispatch<SetStateAction<boolean>>;
}) {
  const tool = useMapToolStore((s) => s.tool);
  const toggleTool = useMapToolStore((s) => s.toggleTool);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  // Etap 46b2: pojemnik stawia się „żetonem w ręku” z rodzajem — kolejny klik
  // w mapę woła `container:create`. Rząd z rodzajami otwiera przycisk „📦”.
  const placement = useMapToolStore((s) => s.tokenPlacement);
  const setTokenPlacement = useMapToolStore((s) => s.setTokenPlacement);
  const armedContainer = placement?.container ?? null;
  const fogEnabled = useFogStore((s) => s.fog?.enabled ?? false);
  const visibility = useSceneStore((s) => s.effectiveScene?.visibility ?? 'open');
  const sceneIsDark = useSceneStore((s) => s.effectiveScene?.dark ?? false);

  return (
    <>
      <span className="map-tools-sep" aria-hidden />
      <button
        type="button"
        className={`map-tool${tool === 'fog' ? ' map-tool--active' : ''}`}
        title={
          brushPaintsOverride
            ? 'Nadpisanie widoczności (F) — przeciągnij, by zakryć mimo światła albo odsłonić mimo ścian'
            : fogEnabled
              ? 'Mgła wojny (F) — przeciągnij, by odsłonić lub zakryć'
              : 'Mgła wojny wyłączona na tej scenie — włącz ją w oknie edycji sceny (zakładka „Widoczność”)'
        }
        aria-pressed={tool === 'fog'}
        disabled={!brushAvailable}
        onClick={() => toggleTool('fog')}
      >
        <IconFog />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'wall' ? ' map-tool--active' : ''}`}
        title={
          visibility === 'dynamic'
            ? 'Ściany (W) — klikaj narożniki, Enter kończy; gracze nigdy nie dostają ścian'
            : 'Ściany (W) — zasłaniają mapę w trybie Dynamiczna; bariery mogą zasłaniać figury w każdym trybie'
        }
        aria-pressed={tool === 'wall'}
        onClick={() => toggleTool('wall')}
      >
        <IconWall />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'cover' ? ' map-tool--active' : ''}`}
        title="Osłony (O) — przeciągnij prostokąt; osłona zatrzymuje kulę, ale nie zasłania widoku. Widzą ją wszyscy przy stole"
        aria-pressed={tool === 'cover'}
        onClick={() => toggleTool('cover')}
      >
        <IconCover />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'zone' ? ' map-tool--active' : ''}`}
        title="Strefy bronione — przeciągnij prostokąt; system obronny odpala się sam, gdy ktoś na niego wejdzie"
        aria-pressed={tool === 'zone'}
        onClick={() => toggleTool('zone')}
      >
        <IconHazard />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'light' ? ' map-tool--active' : ''}`}
        title={
          sceneIsDark && visibility === 'dynamic'
            ? 'Światła (L) — kliknij mapę, by postawić lampę; gracze nigdy nie dostają listy świateł'
            : 'Światła (L) — działają dopiero na ciemnej scenie w trybie „Dynamiczna” (okno edycji sceny, zakładka „Widoczność”); można je stawiać już teraz'
        }
        aria-pressed={tool === 'light'}
        onClick={() => toggleTool('light')}
      >
        <IconLamp />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'netpoint' ? ' map-tool--active' : ''}`}
        title="Punkty dostępu do Sieci — kliknij mapę, by postawić gniazdo; domyślnie ukryte, aż znajdzie je Skaner"
        aria-pressed={tool === 'netpoint'}
        onClick={() => toggleTool('netpoint')}
      >
        <IconSocket />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'note' ? ' map-tool--active' : ''}`}
        title="Notatka MG (N) — kliknij na mapie, by wbić pinezkę (gracze jej nie widzą)"
        aria-pressed={tool === 'note'}
        onClick={() => toggleTool('note')}
      >
        <IconPin />
      </button>
      <button
        type="button"
        className={`map-tool${tool === 'spawn' ? ' map-tool--active' : ''}`}
        title={
          sceneId
            ? 'Miejsce startu graczy (G) — kliknij mapę; stąd patrzy gracz, który nie ma tu figury'
            : 'Miejsce startu graczy — dopiero na aktywnej scenie'
        }
        aria-pressed={tool === 'spawn'}
        disabled={!sceneId}
        onClick={() => toggleTool('spawn')}
      >
        <IconFlag />
      </button>
      <button
        type="button"
        className={`map-tool${containerMenu || armedContainer ? ' map-tool--active' : ''}`}
        title={
          sceneId
            ? 'Pojemnik — skrzynia, bagażnik albo schowek; wybierz rodzaj i kliknij mapę'
            : 'Pojemnik — dopiero na aktywnej scenie'
        }
        aria-label="Pojemnik"
        aria-pressed={containerMenu || armedContainer !== null}
        disabled={!sceneId}
        onClick={() => {
          if (armedContainer) setTokenPlacement(null);
          setContainerMenu((open) => !open);
        }}
      >
        <IconCrate />
      </button>
      <ChaseWindowButton />
    </>
  );
}
