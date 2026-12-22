import { ROLE_GM, sceneObjectNominative } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneSelectionStore } from '../../stores/sceneSelectionStore.js';

/**
 * Jedno zdanie pod paskiem (etap 27k): co zrobi klik na tej warstwie, albo co
 * zrobi `Delete` z tym, co już zaznaczone. Zaznaczenie wygrywa, bo jest
 * świeższe niż instrukcja obsługi narzędzia.
 *
 * Warstwy wymienione z ręki, a nie wzięte z `MAP_TOOLS`: linijka i mgła też
 * są narzędziami, tylko nie zostawiają po sobie obiektów, które dałoby się
 * zaznaczyć.
 */
export function LayerHint() {
  const tool = useMapToolStore((s) => s.tool);
  const drawTool = useMapToolStore((s) => s.drawTool);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const sceneSelected = useSceneSelectionStore((s) => s.selected);

  const layerHint = sceneSelected
    ? `Zaznaczono: ${sceneObjectNominative(sceneSelected.kind)} · Delete usuwa · Ctrl+Z cofa`
    : tool === 'wall' && isGm
      ? 'Klikaj narożniki — Enter kończy ścianę. Klik w środek istniejącej zaznacza ją, dwuklik otwiera kartę'
      : tool === 'light' && isGm
        ? 'Kliknij mapę, by postawić światło; klik w istniejące zaznacza, dwuklik otwiera kartę'
        : tool === 'spawn' && isGm
          ? 'Kliknij mapę, by wyznaczyć miejsce startu drużyny — gracz bez figury zaczyna tu patrzeć'
          : tool === 'note' && isGm
            ? 'Kliknij mapę, by wbić pinezkę; klik w istniejącą zaznacza, dwuklik otwiera kartę'
            : tool === 'netpoint' && isGm
              ? 'Kliknij mapę, by postawić gniazdo; klik w istniejące zaznacza, dwuklik otwiera kartę'
              : tool === 'cover' && isGm
                ? 'Przeciągnij prostokąt, by postawić osłonę; klik w istniejącą zaznacza, dwuklik otwiera kartę'
                : tool === 'zone' && isGm
                  ? 'Przeciągnij prostokąt bronionego obszaru; klik w istniejący zaznacza, dwuklik otwiera kartę'
                  : tool === 'draw'
                    ? drawTool === 'text'
                      ? 'Kliknij mapę, by postawić podpis; klik w istniejący rysunek zaznacza, dwuklik otwiera kartę'
                      : 'Przeciągnij, by rysować; klik w istniejący rysunek zaznacza go'
                    : null;

  return (
    <>
      {layerHint && (
        <div
          className={`map-tool-tip${sceneSelected ? ' map-tool-tip--selected' : ''}`}
          role="status"
        >
          {layerHint}
        </div>
      )}
    </>
  );
}
