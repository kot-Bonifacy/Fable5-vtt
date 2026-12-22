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
import { ToolToggle } from './ToolButton.js';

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
      <ToolToggle
        pressed={tool === 'fog'}
        title={
          brushPaintsOverride
            ? 'Nadpisanie widoczności (F) — przeciągnij, by zakryć mimo światła albo odsłonić mimo ścian'
            : fogEnabled
              ? 'Mgła wojny (F) — przeciągnij, by odsłonić lub zakryć'
              : 'Mgła wojny wyłączona na tej scenie — włącz ją w oknie edycji sceny (zakładka „Widoczność”)'
        }
        disabled={!brushAvailable}
        onClick={() => toggleTool('fog')}
      >
        <IconFog />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'wall'}
        title={
          visibility === 'dynamic'
            ? 'Ściany (W) — klikaj narożniki, Enter kończy; gracze nigdy nie dostają ścian'
            : 'Ściany (W) — zasłaniają mapę w trybie Dynamiczna; bariery mogą zasłaniać figury w każdym trybie'
        }
        onClick={() => toggleTool('wall')}
      >
        <IconWall />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'cover'}
        title="Osłony (O) — przeciągnij prostokąt; osłona zatrzymuje kulę, ale nie zasłania widoku. Widzą ją wszyscy przy stole"
        onClick={() => toggleTool('cover')}
      >
        <IconCover />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'zone'}
        title="Strefy bronione — przeciągnij prostokąt; system obronny odpala się sam, gdy ktoś na niego wejdzie"
        onClick={() => toggleTool('zone')}
      >
        <IconHazard />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'light'}
        title={
          sceneIsDark && visibility === 'dynamic'
            ? 'Światła (L) — kliknij mapę, by postawić lampę; gracze nigdy nie dostają listy świateł'
            : 'Światła (L) — działają dopiero na ciemnej scenie w trybie „Dynamiczna” (okno edycji sceny, zakładka „Widoczność”); można je stawiać już teraz'
        }
        onClick={() => toggleTool('light')}
      >
        <IconLamp />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'netpoint'}
        title="Punkty dostępu do Sieci — kliknij mapę, by postawić gniazdo; domyślnie ukryte, aż znajdzie je Skaner"
        onClick={() => toggleTool('netpoint')}
      >
        <IconSocket />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'note'}
        title="Notatka MG (N) — kliknij na mapie, by wbić pinezkę (gracze jej nie widzą)"
        onClick={() => toggleTool('note')}
      >
        <IconPin />
      </ToolToggle>
      <ToolToggle
        pressed={tool === 'spawn'}
        title={
          sceneId
            ? 'Miejsce startu graczy (G) — kliknij mapę; stąd patrzy gracz, który nie ma tu figury'
            : 'Miejsce startu graczy — dopiero na aktywnej scenie'
        }
        disabled={!sceneId}
        onClick={() => toggleTool('spawn')}
      >
        <IconFlag />
      </ToolToggle>
      <ToolToggle
        pressed={containerMenu || armedContainer !== null}
        title={
          sceneId
            ? 'Pojemnik — skrzynia, bagażnik albo schowek; wybierz rodzaj i kliknij mapę'
            : 'Pojemnik — dopiero na aktywnej scenie'
        }
        label="Pojemnik"
        disabled={!sceneId}
        onClick={() => {
          if (armedContainer) setTokenPlacement(null);
          setContainerMenu((open) => !open);
        }}
      >
        <IconCrate />
      </ToolToggle>
      <ChaseWindowButton />
    </>
  );
}
