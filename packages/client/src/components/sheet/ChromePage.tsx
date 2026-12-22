import { useRef, useState } from 'react';
import {
  type CpredCharacterData,
  HUMANITY_THERAPIES,
  HUMANITY_THERAPY_DEFINITIONS,
  ROLE_GM,
} from '@vtt/shared';
import { CyberwareBody, CyberwarePools } from '../CyberwareBody.js';
import { CyberwareDetails } from '../CyberwareDetails.js';
import { ChromeBackpackBar } from '../BackpackChrome.js';
import { useHelpStore } from '../../stores/helpStore.js';
import { HudTipLayer } from '../HudTip.js';
import { sendCyberwareAction } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import type { TabProps } from './tab-props.js';

/**
 * Strona „Cyborgizacje" (etap 27c, przebudowa 76c): pule, terapia MG, sylwetka
 * z oknami części ciała i strefami, a pod nimi panel szczegółów wybranego
 * wszczepu. Tabeli nie ma — wszystko, co dawała, robi panel szczegółów.
 *
 * Nowy wszczep nie jest edycją wiersza, tylko *zabiegiem* (serwer rzuca, ile
 * kosztuje), więc „+" w oknie otwiera Kompendium zawężone do tego miejsca.
 */
export function ChromePage({
  characterId,
  data,
  saveData,
}: {
  characterId: string;
  data: CpredCharacterData;
  saveData: TabProps['saveData'];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailsRef = useRef<HTMLElement | null>(null);
  // Domyślnie pierwszy wszczep; usunięty wybór wraca do pierwszego.
  const selected = data.cyberware.find((row) => row.id === selectedId) ?? data.cyberware[0] ?? null;

  function select(rowId: string) {
    setSelectedId(rowId);
    // Panel stoi pod sylwetką — kliknięcie ręki nie może zostawić go poza oknem.
    requestAnimationFrame(() =>
      detailsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  return (
    <HudTipLayer>
      <div className="sheet-chrome cp-chrome">
        <div className="cp-chrome-head">
          <CyberwarePools data={data} />
          <button
            type="button"
            className="small-button cp-chrome-guide-btn"
            title="Poradnik: cyborgizacja — podstawy, gniazda, Człowieczeństwo i droga wszczepu"
            onClick={() => useHelpStore.getState().openTab('chrome')}
          >
            ? Poradnik
          </button>
        </div>
        <CyberwareTherapy characterId={characterId} />
        <ChromeBackpackBar characterId={characterId} data={data} />
        <CyberwareBody
          characterId={characterId}
          data={data}
          selectedId={selected?.id ?? null}
          onSelect={select}
        />
        <CyberwareDetails
          ref={detailsRef}
          characterId={characterId}
          data={data}
          row={selected}
          saveData={saveData}
        />
      </div>
    </HudTipLayer>
  );
}

/** Tydzień terapii u Medyka (s. 230) — tylko MG, pod pulami Człowieczeństwa. */
function CyberwareTherapy({ characterId }: { characterId: string }) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [freeTherapy, setFreeTherapy] = useState(false);
  return (
    <>
      {isGm && (
        <div className="cyberware-therapy">
          <span title="Tydzień terapii u Medyka (s. 230). PT rozstrzyga MG — VTT rzuca sam zysk.">
            Terapia:
          </span>
          {HUMANITY_THERAPIES.map((therapy) => (
            <button
              key={therapy}
              type="button"
              className="small-button"
              onClick={() =>
                sendCyberwareAction({
                  characterId,
                  action: 'therapy',
                  therapy,
                  ...(freeTherapy ? { payment: 'none' as const } : {}),
                })
              }
              title={`${HUMANITY_THERAPY_DEFINITIONS[therapy].label} — PT ${
                HUMANITY_THERAPY_DEFINITIONS[therapy].dv
              }, ${HUMANITY_THERAPY_DEFINITIONS[therapy].cost} ed`}
            >
              +{HUMANITY_THERAPY_DEFINITIONS[therapy].notation}
            </button>
          ))}
          {/* Stage 23b: the week costs 500 / 1000 ed (s. 375; ×2 in the house price list since 47a) and comes off the
              sheet. „Bez opłaty" is the GM's waiver — a favour, a debt, a job. */}
          <label title="Nie pobieraj eurodolców za terapię">
            <input
              type="checkbox"
              checked={freeTherapy}
              onChange={(e) => setFreeTherapy(e.target.checked)}
            />
            bez opłaty
          </label>
        </div>
      )}
    </>
  );
}
