import {
  HUMANITY_THERAPY_DEFINITIONS,
  type CpredChromeItem,
  type CyberwareEntry,
} from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { firstSentence } from '../CyberwareBody.js';
import { slotsMetaLabel, ucMetaLabel } from './clinic-item.js';

/** Zdanie o usłudze; null — mówi za nią opis wpisu. */
function serviceText(item: CpredChromeItem): string | null {
  if (item.service === 'therapy' && item.therapy) {
    return `Oddaje ${HUMANITY_THERAPY_DEFINITIONS[item.therapy].notation} Człowieczeństwa, najwyżej do maksimum; tydzień terapii.`;
  }
  if (item.service === 'harvest') {
    return `Z ciała: ${item.bodyName ?? '—'}. Porażka Testu niszczy wszczep; 4 godziny pracy (s. 226).`;
  }
  if (item.service === 'clean') {
    return 'Wycięty w terenie — Medyk oczyszcza go i aktywuje (TECHNIKA + Cyberinżynieria), a późniejszy montaż jest już w tej cenie. Porażka niszczy wszczep; około godziny pracy.';
  }
  return null;
}

/** Nazwa, UC, gniazda i opis zaznaczonej pozycji. */
export function ClinicAbout({
  selected,
  entry,
  expanded,
  onToggle,
}: {
  selected: CpredChromeItem;
  entry: CyberwareEntry | undefined;
  expanded: boolean;
  onToggle: () => void;
}) {
  const fits = selected.service === 'shelf' || selected.service === 'backpack';
  const full = entry?.description?.trim() ?? '';
  const brief = firstSentence(full);
  const hasMore =
    (fits || selected.service === 'remove') && brief !== null && full.length > brief.length;
  const about = serviceText(selected) ?? (expanded ? full : brief);
  const uc = fits && entry ? ucMetaLabel(entry) : null;
  const slots = slotsMetaLabel(selected);
  return (
    <p className="chrome-clinic-about">
      <strong>{selected.label}</strong>
      {uc ? <span className="chrome-clinic-spec"> · {uc}</span> : null}
      {slots ? <span className="chrome-clinic-spec"> · {slots}</span> : null}
      {about ? ` — ${about}` : ''}
      {hasMore && (
        <>
          {' '}
          <button
            type="button"
            className="compendium-fit-link chrome-clinic-entry-link"
            onClick={onToggle}
          >
            {expanded ? 'Mniej' : 'Więcej'}
          </button>
        </>
      )}
      {/* Etap 79d2 (U1): pełny opis i skutek — karta wpisu w Kompendium. */}
      {entry && (
        <>
          {' '}
          <button
            type="button"
            className="compendium-fit-link chrome-clinic-entry-link"
            title="Otwórz kartę tego wszczepu w Kompendium — pełny opis i to, co VTT z niego liczy"
            onClick={() => useCompendiumStore.getState().reveal(entry.id)}
          >
            W Kompendium →
          </button>
        </>
      )}
    </p>
  );
}
