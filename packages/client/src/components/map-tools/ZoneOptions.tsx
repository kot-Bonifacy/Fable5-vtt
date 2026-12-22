import { useEffect, useMemo } from 'react';
import { CHECK_CALL_DV_MAX, CHECK_CALL_DV_MIN, netDefenseSystemEntries } from '@vtt/shared';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useZoneStore } from '../../stores/zoneStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { ZoneSystemPicker } from '../ZoneSystemPicker.js';
import { clearZones } from '../../socket.js';
import { IconEye, IconEyeOff, IconTrashAll } from '../MapIcons.js';
import type { ZoneGuardDraft } from '../../stores/mapToolStore.js';

/** PT wpisane w pasku strefy: puste — PT z wpisu, reszta przycięta do zakresu wezwania. */
function zoneDvInput(raw: string): number | null {
  const value = Math.round(Number(raw));
  if (raw.trim() === '' || !Number.isFinite(value)) return null;
  return Math.min(CHECK_CALL_DV_MAX, Math.max(CHECK_CALL_DV_MIN, value));
}

/** Obszar straży figury urządzenia (etap 70d): sam prostokąt, bez ustawień. */
export function GuardAreaHint({ zoneGuard }: { zoneGuard: ZoneGuardDraft }) {
  return (
    <div className="map-tool-options" role="group" aria-label="Rysowanie obszaru straży">
      <span className="map-tool-hint">
        Obszar straży: „{zoneGuard.name}” — przeciągnij prostokąt na mapie. Esc — odwołaj.
      </span>
    </div>
  );
}

/** Ustawienia stref bronionych. */
export function ZoneOptions() {
  const zoneEntryId = useMapToolStore((s) => s.zoneEntryId);
  const setZoneEntryId = useMapToolStore((s) => s.setZoneEntryId);
  const zoneHidden = useMapToolStore((s) => s.zoneHidden);
  const setZoneHidden = useMapToolStore((s) => s.setZoneHidden);
  const zoneSpotDv = useMapToolStore((s) => s.zoneSpotDv);
  const setZoneSpotDv = useMapToolStore((s) => s.setZoneSpotDv);
  const zoneDisarmDv = useMapToolStore((s) => s.zoneDisarmDv);
  const setZoneDisarmDv = useMapToolStore((s) => s.setZoneDisarmDv);
  const zoneCount = useZoneStore((s) => s.zones.length);
  // Systemy obronne z kompendium (26d): wpisy „Obrona Sieci”, które NIE są
  // Demonami — Demon jest uczestnikiem runa, nie kawałkiem podłogi.
  const compendiumEntries = useCompendiumStore((s) => s.entries);
  const compendiumOrder = useCompendiumStore((s) => s.order);
  const defenseEntries = useMemo(
    () =>
      netDefenseSystemEntries(
        compendiumOrder.map((id) => compendiumEntries[id]).filter((e) => e !== undefined),
      ),
    [compendiumEntries, compendiumOrder],
  );
  // Etap 70d: narzędzie „Strefa” stawia już tylko systemy środowiskowe —
  // wieżyczka i dron to figura urządzenia z obszarem straży (menu figury).
  const environmentEntries = useMemo(
    () => defenseEntries.filter((entry) => entry.defenseKind === 'environment'),
    [defenseEntries],
  );
  const zoneEntry = environmentEntries.find((entry) => entry.id === zoneEntryId);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);

  // Wpis spoza listy (wieżyczka wybrana przed 70d w tej samej karcie) nie
  // może zostać w ręku niewidoczny — następny prostokąt postawiłby stanowisko.
  useEffect(() => {
    if (zoneEntryId && environmentEntries.length > 0 && !zoneEntry) setZoneEntryId('');
  }, [zoneEntryId, zoneEntry, environmentEntries.length, setZoneEntryId]);

  return (
    <div className="map-tool-options" role="group" aria-label="Ustawienia stref bronionych">
      <ZoneSystemPicker
        entries={environmentEntries}
        value={zoneEntry ? zoneEntryId : ''}
        onChange={setZoneEntryId}
      />
      <button
        type="button"
        className={`map-tool${zoneHidden ? ' map-tool--active' : ''}`}
        title={
          zoneHidden
            ? 'Ukryta — gracz nie dostanie tej strefy, dopóki jej nie zauważy Percepcją'
            : 'Widoczna od razu — strefa jedzie do graczy bez rzutu'
        }
        aria-pressed={zoneHidden}
        onClick={() => setZoneHidden(!zoneHidden)}
      >
        {zoneHidden ? <IconEyeOff /> : <IconEye />}
      </button>
      {/* PT nowej strefy (23.10, MG): puste — PT z wpisu, który widać w podpowiedzi. */}
      <label
        className="map-tool-slider"
        title="PT Percepcji, by zauważyć ukrytą strefę. Puste — PT z wpisu kompendium. Zmienisz go później na karcie strefy (dwuklik)"
      >
        <span className="map-tool-hint">PT 👁</span>
        <input
          type="number"
          className="map-tool-number"
          min={CHECK_CALL_DV_MIN}
          max={CHECK_CALL_DV_MAX}
          step={1}
          value={zoneSpotDv ?? ''}
          placeholder={zoneEntry?.spotDv !== undefined ? String(zoneEntry.spotDv) : '—'}
          onChange={(event) => setZoneSpotDv(zoneDvInput(event.target.value))}
          aria-label="PT Percepcji nowej strefy"
        />
      </label>
      <label
        className="map-tool-slider"
        title="PT rozbrojenia (Elektronika i zabezpieczenia). Puste — PT z wpisu kompendium. Zmienisz go później na karcie strefy (dwuklik)"
      >
        <span className="map-tool-hint">PT 🛠</span>
        <input
          type="number"
          className="map-tool-number"
          min={CHECK_CALL_DV_MIN}
          max={CHECK_CALL_DV_MAX}
          step={1}
          value={zoneDisarmDv ?? ''}
          placeholder={zoneEntry?.disableDv !== undefined ? String(zoneEntry.disableDv) : '—'}
          onChange={(event) => setZoneDisarmDv(zoneDvInput(event.target.value))}
          aria-label="PT rozbrojenia nowej strefy"
        />
      </label>
      <span className="map-tools-sep" aria-hidden />
      <span className="map-tool-hint">
        {zoneCount === 0 ? 'brak stref' : `stref: ${zoneCount}`}
      </span>
      <button
        type="button"
        className="map-tool map-tool--warn"
        title="Usuń wszystkie strefy bronione z tej sceny. Ctrl+Z cofa"
        disabled={!sceneId || zoneCount === 0}
        onClick={() => sceneId && void clearZones(sceneId)}
      >
        <IconTrashAll />
      </button>
      {environmentEntries.length === 0 && (
        <span className="map-tool-hint">
          Kompendium nie ma systemów środowiskowych „Obrona Sieci” — zaimportuj rozdział 11
        </span>
      )}
    </div>
  );
}
