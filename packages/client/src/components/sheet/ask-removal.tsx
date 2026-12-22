import { createContext, useCallback, useContext } from 'react';
import type { CpredCharacterData } from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { HudIcon } from '../HudIcon.js';

/** Pytanie zadane w oknie karty (24.10.2026 — na razie usunięcie przedmiotu). */
export interface SheetQuestion {
  title: string;
  lines: string[];
  confirmLabel: string;
  onConfirm: () => void;
}

/**
 * Okno karty zadaje pytania w sobie, a zakładki i tabele leżą kilka pięter
 * niżej — kontekst oszczędza przekazywania `ask` przez każdą z nich. Bez
 * okna (nie powinno się zdarzyć) pyta przeglądarka, żeby usunięcie nigdy nie
 * przeszło bez pytania.
 */
export const SheetAskContext = createContext<(question: SheetQuestion) => void>((question) => {
  if (window.confirm(question.title)) question.onConfirm();
});

/**
 * Usunięcie przedmiotu z karty pyta (zlecenie MG z 24.10.2026): gracze kasowali
 * rzeczy przypadkiem, a skasowanego wiersza nic nie przywraca. Pytanie
 * podpowiada drogi, którymi przedmiot naprawdę zmienia właściciela.
 */
export function useAskRemoval(): (name: string, remove: () => void, qty?: number) => void {
  const ask = useContext(SheetAskContext);
  return useCallback(
    (name, remove, qty) => {
      const label = name.trim();
      ask({
        title: label ? `Usunąć „${label}” z karty?` : 'Usunąć ten przedmiot z karty?',
        lines: [
          ...(qty !== undefined && qty > 1 ? [`Znikną wszystkie sztuki (${qty}).`] : []),
          'Usuniętego przedmiotu nic nie przywróci.',
          'Żeby go komuś oddać, sprzedać albo zostawić na ziemi, użyj „Wymiana…” albo przeciągnij go na mapę.',
        ],
        confirmLabel: 'Usuń',
        onConfirm: remove,
      });
    },
    [ask],
  );
}

/** Karta w chwili wywołania — pytanie o usunięcie mogło przeczekać zmianę z serwera. */
export function latestData(characterId: string, fallback: CpredCharacterData): CpredCharacterData {
  return useCharacterStore.getState().characters[characterId]?.data ?? fallback;
}

/** Kosz przy przedmiocie — czerwona sylwetka na tle komórki (24.10.2026). */
export function RemoveItemButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="cp-remove" title={label} aria-label={label} onClick={onClick}>
      <HudIcon name="trash-can" />
    </button>
  );
}
