import { LIGHT_COLORS } from '@vtt/shared';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { useLightStore } from '../../stores/lightStore.js';
import { clearLights } from '../../socket.js';
import { IconFlicker, IconRoomLight, IconTrashAll } from '../MapIcons.js';

/** Ustawienia świateł. */
export function LightOptions() {
  const lightBrightM = useMapToolStore((s) => s.lightBrightM);
  const setLightBrightM = useMapToolStore((s) => s.setLightBrightM);
  const lightDimM = useMapToolStore((s) => s.lightDimM);
  const setLightDimM = useMapToolStore((s) => s.setLightDimM);
  const lightColor = useMapToolStore((s) => s.lightColor);
  const setLightColor = useMapToolStore((s) => s.setLightColor);
  const lightFlicker = useMapToolStore((s) => s.lightFlicker);
  const setLightFlicker = useMapToolStore((s) => s.setLightFlicker);
  const lightFitRoom = useMapToolStore((s) => s.lightFitRoom);
  const setLightFitRoom = useMapToolStore((s) => s.setLightFitRoom);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const visibility = useSceneStore((s) => s.effectiveScene?.visibility ?? 'open');
  const hasWalls = useWallStore((s) => s.walls.length > 0);
  const sceneIsDark = useSceneStore((s) => s.effectiveScene?.dark ?? false);
  const lightCount = useLightStore((s) => s.lights.length);

  return (
    <div className="map-tool-options" role="group" aria-label="Ustawienia świateł">
      <button
        type="button"
        className={`map-tool${lightFitRoom ? ' map-tool--active' : ''}`}
        title={
          lightFitRoom
            ? 'Dopasowanie do pomieszczenia włączone — zasięg liczą ściany, suwaki nie mają nic do powiedzenia'
            : 'Zapal pomieszczenie — kliknij w środku pokoju, a zasięg dobierze się do jego ścian'
        }
        aria-pressed={lightFitRoom}
        onClick={() => setLightFitRoom(!lightFitRoom)}
      >
        <IconRoomLight />
      </button>
      {/* Left out rather than hidden while the walls do the measuring:
              `hidden` loses to the class's own `display`, and two sliders
              that visibly do nothing are worse than no sliders. */}
      {!lightFitRoom && (
        <>
          <label className="map-tool-slider" title="Zasięg światła jasnego (metry)">
            <span className="map-tool-hint">jasno</span>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={lightBrightM}
              onChange={(event) => setLightBrightM(Number(event.target.value))}
              aria-label="Zasięg światła jasnego w metrach"
            />
            <span>{lightBrightM} m</span>
          </label>
          <label className="map-tool-slider" title="Zasięg światła przyćmionego (metry)">
            <span className="map-tool-hint">mrok</span>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={lightDimM}
              onChange={(event) => setLightDimM(Number(event.target.value))}
              aria-label="Zasięg światła przyćmionego w metrach"
            />
            <span>{Math.max(lightBrightM, lightDimM)} m</span>
          </label>
        </>
      )}
      {lightFitRoom && <span className="map-tool-hint">zasięg z pomieszczenia</span>}
      <div className="map-color-row" role="group" aria-label="Barwa światła">
        {LIGHT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={`map-color${lightColor === color ? ' map-color--active' : ''}`}
            style={{ background: color }}
            title={`Barwa ${color}`}
            aria-label={`Barwa ${color}`}
            aria-pressed={lightColor === color}
            onClick={() => setLightColor(color)}
          />
        ))}
      </div>
      <button
        type="button"
        className={`map-tool${lightFlicker ? ' map-tool--active' : ''}`}
        title={
          lightFlicker
            ? 'Migotanie włączone — świeca, ognisko, psujący się neon'
            : 'Światło stałe — kliknij, by migotało'
        }
        aria-pressed={lightFlicker}
        onClick={() => setLightFlicker(!lightFlicker)}
      >
        <IconFlicker />
      </button>

      <span className="map-tools-sep" aria-hidden />
      <span className="map-tool-hint">
        {lightCount === 0 ? 'brak świateł' : `świateł: ${lightCount}`}
      </span>
      {/* Kosz warstwy świateł (27k) — bliźniak kosza gniazd. */}
      <button
        type="button"
        className="map-tool map-tool--warn"
        title="Usuń wszystkie światła z tej sceny. Ctrl+Z cofa"
        disabled={!sceneId || lightCount === 0}
        onClick={() => sceneId && void clearLights(sceneId)}
      >
        <IconTrashAll />
      </button>
      {lightFitRoom && !hasWalls && (
        <span className="map-tool-hint">
          Scena nie ma ścian — dopasowanie do pomieszczenia zwróci maksymalny zasięg
        </span>
      )}
      {!(sceneIsDark && visibility === 'dynamic') && (
        <span className="map-tool-hint">
          Scena nie jest ciemna — światła nic jeszcze nie zmieniają (okno edycji sceny, zakładka
          „Widoczność”)
        </span>
      )}
    </div>
  );
}
