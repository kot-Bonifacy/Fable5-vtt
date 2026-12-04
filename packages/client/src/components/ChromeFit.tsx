import { useCallback, useMemo } from 'react';
import type { CompendiumEntry, CpredChromeFit } from '@vtt/shared';
import { cpredChromeFit, cpredChromeFitBody } from '@vtt/shared';
import { useCharacterStore } from '../stores/characterStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';

/**
 * Czy chrom pasuje do ciała wybranej postaci — przed zakupem w Kompendium
 * (etap 78b, zlecenie MG z 04.12.2026). Werdykt liczy wyłącznie `shared`
 * (`chromefit.ts`, umowa na górze `postac`); tu jest tylko podpięcie:
 * ciało liczy się raz na postać, a lista pyta o każdy wpis chromu.
 */
export function useChromeFit(
  characterId: string,
): (entry: CompendiumEntry) => CpredChromeFit | null {
  const character = useCharacterStore((s) => (characterId ? s.characters[characterId] : undefined));
  const entries = useCompendiumStore((s) => s.entries);
  const catalog = useMemo(() => Object.values(entries), [entries]);
  const cyberware = character?.data.cyberware;
  const gear = character?.data.gear;
  const body = useMemo(
    () => (cyberware && gear ? cpredChromeFitBody(cyberware, gear, catalog) : null),
    [cyberware, gear, catalog],
  );
  return useCallback((entry) => (body ? cpredChromeFit(body, entry) : null), [body]);
}

/**
 * Znaczek na liście: ✓ pasuje, ⚠ nie — symbol z CSS (`::after`), żeby tekst
 * nazwy wiersza został nazwą wpisu (z dymkiem o tej samej treści co linia
 * na karcie wpisu). Podstawy go nie mają — ich pytanie to „czy jest miejsce”,
 * a nie „czy jest w czym”, i znaczek przy każdej ręce byłby szumem.
 */
export function ChromeFitBadge({
  entry,
  fit,
  characterName,
}: {
  entry: CompendiumEntry;
  fit: CpredChromeFit | null;
  characterName: string;
}) {
  if (!fit || (entry.category === 'cyberware' && entry.foundation)) return null;
  return (
    <span
      className={`compendium-fit-tag compendium-fit-tag--${fit.ok ? 'ok' : 'warn'}`}
      title={`${characterName}: ${fit.message}`}
      role="img"
      aria-label={fit.ok ? `Pasuje do: ${characterName}` : `Nie pasuje do: ${characterName}`}
    />
  );
}

/**
 * Linia werdyktu nad przyciskami karty wpisu: zdanie z `shared` i odsyłacze
 * do podstawy („Cyberręka →”), które otwierają jej kartę w Kompendium.
 */
export function ChromeFitLine({
  fit,
  characterName,
  armed,
}: {
  fit: CpredChromeFit;
  characterName: string;
  /** „Kup mimo to” czeka na drugie kliknięcie — linia mówi, co ono zrobi. */
  armed: boolean;
}) {
  const select = useCompendiumStore((s) => s.select);
  return (
    <div
      className={`compendium-fit compendium-fit--${fit.ok ? 'ok' : 'warn'}`}
      role={fit.ok ? undefined : 'status'}
    >
      <span className="compendium-fit-mark" aria-hidden="true">
        {fit.ok ? '✓' : '⚠'}
      </span>
      <span className="compendium-fit-text">
        <strong>{characterName}:</strong> {fit.message}
        {armed ? ' Kliknij „Kup mimo to”, jeśli kupujesz na zapas.' : ''}
      </span>
      {fit.links.length > 0 ? (
        <span className="compendium-fit-links">
          {fit.links.map((link) => (
            <button
              key={link.entryId}
              type="button"
              className="compendium-fit-link"
              title={`Otwórz „${link.name}” w Kompendium`}
              onClick={() => select(link.entryId)}
            >
              {link.name} →
            </button>
          ))}
        </span>
      ) : null}
    </div>
  );
}
