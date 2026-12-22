import { useMemo } from 'react';
import {
  DRAWING_COLORS,
  DRAWING_MAX_FONT_SIZE,
  DRAWING_MAX_WIDTH,
  DRAWING_MIN_FONT_SIZE,
  DRAWING_MIN_WIDTH,
  ROLE_GM,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useDrawingStore } from '../../stores/drawingStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { clearDrawings, deleteDrawing } from '../../socket.js';
import {
  IconEllipse,
  IconEye,
  IconEyeOff,
  IconFill,
  IconLine,
  IconPencil,
  IconRectSolid,
  IconText,
  IconTrash,
  IconTrashAll,
  IconUndo,
} from '../MapIcons.js';

/** Ustawienia rysowania i kosze rysunków. */
export function DrawOptions() {
  const drawTool = useMapToolStore((s) => s.drawTool);
  const setDrawTool = useMapToolStore((s) => s.setDrawTool);
  const drawColor = useMapToolStore((s) => s.drawColor);
  const setDrawColor = useMapToolStore((s) => s.setDrawColor);
  const drawWidth = useMapToolStore((s) => s.drawWidth);
  const setDrawWidth = useMapToolStore((s) => s.setDrawWidth);
  const drawFilled = useMapToolStore((s) => s.drawFilled);
  const setDrawFilled = useMapToolStore((s) => s.setDrawFilled);
  const drawFontSize = useMapToolStore((s) => s.drawFontSize);
  const setDrawFontSize = useMapToolStore((s) => s.setDrawFontSize);
  const drawGmOnly = useMapToolStore((s) => s.drawGmOnly);
  const setDrawGmOnly = useMapToolStore((s) => s.setDrawGmOnly);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const myUserId = useAuthStore((s) => s.user?.id ?? null);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const drawings = useDrawingStore((s) => s.drawings);

  /** My newest drawing on this scene — what „cofnij" takes back. */
  const myNewest = useMemo(() => {
    let newest: { id: number } | null = null;
    for (const drawing of Object.values(drawings)) {
      if (drawing.sceneId !== sceneId || drawing.authorId !== myUserId) continue;
      if (!newest || drawing.id > newest.id) newest = drawing;
    }
    return newest;
  }, [drawings, sceneId, myUserId]);

  const anyDrawings = useMemo(
    () => Object.values(drawings).some((drawing) => drawing.sceneId === sceneId),
    [drawings, sceneId],
  );

  const drawingButtons = (
    <>
      <button
        type="button"
        className="map-tool"
        title="Cofnij mój ostatni rysunek"
        disabled={!myNewest}
        onClick={() => myNewest && void deleteDrawing(myNewest.id)}
      >
        <IconUndo />
      </button>
      <button
        type="button"
        className="map-tool"
        title="Usuń wszystkie moje rysunki z tej sceny. Ctrl+Z cofa"
        disabled={!sceneId || !myNewest}
        onClick={() => sceneId && void clearDrawings(sceneId, 'mine')}
      >
        <IconTrash />
      </button>
      {isGm && (
        <button
          type="button"
          className="map-tool map-tool--warn"
          title="Usuń wszystkie rysunki z tej sceny — także cudze. Ctrl+Z cofa"
          disabled={!sceneId || !anyDrawings}
          onClick={() => sceneId && void clearDrawings(sceneId, 'all')}
        >
          <IconTrashAll />
        </button>
      )}
    </>
  );

  return (
    <div className="map-tool-options" role="group" aria-label="Ustawienia rysowania">
      <button
        type="button"
        className={`map-tool${drawTool === 'pencil' ? ' map-tool--active' : ''}`}
        title="Ołówek — rysuj odręcznie"
        aria-pressed={drawTool === 'pencil'}
        onClick={() => setDrawTool('pencil')}
      >
        <IconPencil />
      </button>
      <button
        type="button"
        className={`map-tool${drawTool === 'line' ? ' map-tool--active' : ''}`}
        title="Linia prosta"
        aria-pressed={drawTool === 'line'}
        onClick={() => setDrawTool('line')}
      >
        <IconLine />
      </button>
      <button
        type="button"
        className={`map-tool${drawTool === 'rect' ? ' map-tool--active' : ''}`}
        title="Prostokąt"
        aria-pressed={drawTool === 'rect'}
        onClick={() => setDrawTool('rect')}
      >
        <IconRectSolid />
      </button>
      <button
        type="button"
        className={`map-tool${drawTool === 'ellipse' ? ' map-tool--active' : ''}`}
        title="Elipsa"
        aria-pressed={drawTool === 'ellipse'}
        onClick={() => setDrawTool('ellipse')}
      >
        <IconEllipse />
      </button>
      <button
        type="button"
        className={`map-tool${drawTool === 'text' ? ' map-tool--active' : ''}`}
        title="Tekst — kliknij na mapie i wpisz podpis (skaluje się razem z mapą)"
        aria-pressed={drawTool === 'text'}
        onClick={() => setDrawTool('text')}
      >
        <IconText />
      </button>

      <span className="map-tools-sep" aria-hidden />
      <div className="map-color-row" role="group" aria-label="Kolor rysunku">
        {DRAWING_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={`map-color${drawColor === color ? ' map-color--active' : ''}`}
            style={{ background: color }}
            title={`Kolor ${color}`}
            aria-label={`Kolor ${color}`}
            aria-pressed={drawColor === color}
            onClick={() => setDrawColor(color)}
          />
        ))}
      </div>

      {drawTool === 'text' ? (
        <label className="map-tool-slider" title="Wysokość liter w pikselach mapy">
          <input
            type="range"
            min={DRAWING_MIN_FONT_SIZE}
            max={DRAWING_MAX_FONT_SIZE}
            step={4}
            value={drawFontSize}
            onChange={(event) => setDrawFontSize(Number(event.target.value))}
            aria-label="Wielkość tekstu"
          />
          <span>{drawFontSize}</span>
        </label>
      ) : (
        <label className="map-tool-slider" title="Grubość linii">
          <input
            type="range"
            min={DRAWING_MIN_WIDTH}
            max={DRAWING_MAX_WIDTH}
            step={1}
            value={drawWidth}
            onChange={(event) => setDrawWidth(Number(event.target.value))}
            aria-label="Grubość linii"
          />
          <span>{drawWidth}</span>
        </label>
      )}

      {(drawTool === 'rect' || drawTool === 'ellipse') && (
        <button
          type="button"
          className={`map-tool${drawFilled ? ' map-tool--active' : ''}`}
          title={drawFilled ? 'Wypełnienie włączone' : 'Sam obrys — kliknij, by wypełnić'}
          aria-pressed={drawFilled}
          onClick={() => setDrawFilled(!drawFilled)}
        >
          <IconFill />
        </button>
      )}

      {isGm && (
        <>
          <span className="map-tools-sep" aria-hidden />
          <button
            type="button"
            className={`map-tool${drawGmOnly ? ' map-tool--active map-tool--warn' : ''}`}
            title={
              drawGmOnly
                ? 'Rysujesz na warstwie MG — gracze tego nie zobaczą'
                : 'Rysujesz dla wszystkich przy stole'
            }
            aria-pressed={drawGmOnly}
            onClick={() => setDrawGmOnly(!drawGmOnly)}
          >
            {drawGmOnly ? <IconEyeOff /> : <IconEye />}
          </button>
        </>
      )}

      <span className="map-tools-sep" aria-hidden />
      {drawingButtons}
    </div>
  );
}
