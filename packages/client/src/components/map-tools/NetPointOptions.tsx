import { useEffect } from 'react';
import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useNetStore } from '../../stores/netStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { clearNetAccessPoints, fetchNetArchitectures } from '../../socket.js';
import { IconEye, IconEyeOff, IconTrashAll } from '../MapIcons.js';

/** Ustawienia punktów dostępu do Sieci. */
export function NetPointOptions() {
  const tool = useMapToolStore((s) => s.tool);
  const netPointArchitectureId = useMapToolStore((s) => s.netPointArchitectureId);
  const setNetPointArchitectureId = useMapToolStore((s) => s.setNetPointArchitectureId);
  const netPointHidden = useMapToolStore((s) => s.netPointHidden);
  const setNetPointHidden = useMapToolStore((s) => s.setNetPointHidden);
  // Biblioteka Architektur (26a) — sam MG ją dostaje, więc selektor gniazda
  // czyta ten sam store co zakładka „Sieć".
  const architectures = useNetStore((s) => s.architectures);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  const netPointCount = useNetRunStore(
    (s) => s.accessPoints.filter((point) => point.sceneId === sceneId).length,
  );

  // Lista Architektur jedzie tylko na żądanie (26a), a selektor gniazda jej
  // potrzebuje — bez tego MG z nieotwartą zakładką „Sieć" ma pusty wybór.
  useEffect(() => {
    if (isGm && tool === 'netpoint') void fetchNetArchitectures();
  }, [isGm, tool]);

  return (
    <div className="map-tool-options" role="group" aria-label="Ustawienia punktów dostępu">
      <label className="map-tool-select" title="Architektura, do której prowadzi to gniazdo">
        <select
          value={netPointArchitectureId}
          onChange={(event) => setNetPointArchitectureId(event.target.value)}
        >
          <option value="">— martwe gniazdo —</option>
          {architectures.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={`map-tool${netPointHidden ? ' map-tool--active' : ''}`}
        title={
          netPointHidden
            ? 'Ukryte — gracz nie dostanie tego gniazda, dopóki nie znajdzie go Skanerem'
            : 'Widoczne od razu — gniazdo jedzie do graczy bez skanowania'
        }
        aria-pressed={netPointHidden}
        onClick={() => setNetPointHidden(!netPointHidden)}
      >
        {netPointHidden ? <IconEyeOff /> : <IconEye />}
      </button>
      {/* Kosz warstwy gniazd (27k) — do tej sesji jedynym sposobem na
          sprzątnięcie sceny było klikanie ich po jednym. */}
      <span className="map-tools-sep" aria-hidden />
      <span className="map-tool-hint">
        {netPointCount === 0 ? 'brak gniazd' : `gniazd: ${netPointCount}`}
      </span>
      <button
        type="button"
        className="map-tool map-tool--warn"
        title="Usuń wszystkie punkty dostępu z tej sceny (kończy też runy, które przez nie szły). Ctrl+Z cofa"
        disabled={!sceneId || netPointCount === 0}
        onClick={() => sceneId && void clearNetAccessPoints(sceneId)}
      >
        <IconTrashAll />
      </button>
    </div>
  );
}
