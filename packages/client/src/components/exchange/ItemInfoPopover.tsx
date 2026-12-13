import { useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  CYBERWARE_INSTALL_DV,
  ROLE_GM,
  cpredChromeCleanPrice,
  cpredChromeLabourPrice,
  cyberwarePlayerPlugsIn,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { ChromeFitLine, useChromeFit } from '../ChromeFit.js';
import { CompendiumEntryInfo } from '../CompendiumPanel.js';
import { HudIcon } from '../HudIcon.js';
import { InlineNotice } from '../NoticeColumn.js';
import type { GridTile } from './ItemGrid.js';
import { formatEd } from './items.js';

/** Szerokość dymka i odstęp od okna w pikselach — te same liczby stoją w CSS. */
const WIDTH_PX = 340;
const GAP_PX = 8;
const EDGE_PX = 12;

interface Place {
  left: number;
  top: number;
  maxHeight: number;
}

/**
 * Dymek „co to za rzecz” przy oknie sklepu (25.11.2026, zlecenie MG).
 *
 * Klik w kafel (dowolnej kolumny sklepu) pokazuje kartę wpisu kompendium —
 * tę samą treść, co w panelu „Kompendium”, bez przycisków zakupu. Dymek stoi
 * przy boku okna „Wymiana”: z prawej, a gdy tam brak miejsca — z lewej,
 * a gdy i tam — na prawym brzegu okna. Okno ma `overflow: hidden`, więc
 * dymek idzie portalem do `body` i co render czyta położenie okna (rodzic
 * renderuje się przy każdym przesunięciu okna).
 *
 * Rzecz spoza kompendium (wpisana ręką na karcie) nie ma opisu — dymek mówi
 * wtedy tylko to, co wie kafel.
 */
export function ItemInfoPopover({
  tile,
  characterId,
  anchorRef,
  onClose,
}: {
  tile: GridTile;
  /** Kupująca / oglądająca postać — do linii dopasowania chromu (`ChromeFitLine`). */
  characterId?: string;
  /** Dowolny element wewnątrz okna „Wymiana” — po nim szukamy okna. */
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const entry = useCompendiumStore((s) =>
    tile.compendiumId ? s.entries[tile.compendiumId] : undefined,
  );
  const character = useCharacterStore((s) => (characterId ? s.characters[characterId] : undefined));
  const chromeFit = useChromeFit(characterId ?? '');
  const fit = entry?.category === 'cyberware' ? chromeFit(entry) : null;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [place, setPlace] = useState<Place | null>(null);

  useLayoutEffect(() => {
    function measure() {
      const host = anchorRef.current?.closest('.exchange-window');
      if (!host) return;
      const rect = host.getBoundingClientRect();
      const roomRight = window.innerWidth - rect.right - GAP_PX - EDGE_PX;
      const roomLeft = rect.left - GAP_PX - EDGE_PX;
      const left =
        roomRight >= WIDTH_PX
          ? rect.right + GAP_PX
          : roomLeft >= WIDTH_PX
            ? rect.left - GAP_PX - WIDTH_PX
            : Math.max(EDGE_PX, rect.right - WIDTH_PX - EDGE_PX);
      const top = Math.max(EDGE_PX, rect.top);
      const maxHeight = Math.max(200, window.innerHeight - top - EDGE_PX);
      setPlace((prev) =>
        prev && prev.left === left && prev.top === top && prev.maxHeight === maxHeight
          ? prev
          : { left, top, maxHeight },
      );
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });

  if (!place) return null;

  return createPortal(
    <aside
      className="inventory-window item-info-popover"
      style={{ left: place.left, top: place.top, maxHeight: place.maxHeight }}
      aria-label={`Informacja: ${tile.name}`}
      data-testid="item-info-popover"
      onKeyDown={(event) => {
        // Portal przepuszcza zdarzenia do okna „Wymiana”, które na Esc się
        // zamyka — tu Esc zamyka tylko dymek.
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="inventory-window-header">
        <span className="inventory-window-title">Przedmiot</span>
        <button
          type="button"
          className="sheet-close"
          onClick={onClose}
          title="Zamknij informację"
          aria-label="Zamknij informację o przedmiocie"
        >
          ✕
        </button>
      </div>
      <div className="inventory-window-body compendium-card">
        {tile.dirty && (
          <InlineNotice tone="warn" title="Brudny chrom" className="item-info-dirty" role="status">
            Brudny chrom — przed wszczepieniem wymaga Oczyszczenia u Medyka (z ryzykiem
            zniszczenia).
          </InlineNotice>
        )}
        {entry ? (
          <>
            <CompendiumEntryInfo entry={entry} isGm={isGm} tierChoice={false} />
            {entry.category === 'cyberware' && (
              <div className="item-info-chrome">
                {fit && character && (
                  <ChromeFitLine
                    fit={fit}
                    characterName={character.name}
                    armed={false}
                    onLink={(entryId) => useCompendiumStore.getState().reveal(entryId)}
                  />
                )}
                {cyberwarePlayerPlugsIn(entry) ? (
                  <p className="compendium-note">
                    Bez operacji — włożysz sam do wolnego Gniazda czipów.
                  </p>
                ) : entry.install ? (
                  <p className="compendium-note">
                    {tile.dirty
                      ? `Oczyszczenie u Medyka: ${formatEd(cpredChromeCleanPrice(entry.install))}, z montażem w tej cenie`
                      : tile.fittingPaid
                        ? 'Montaż u Medyka jest już opłacony'
                        : `Montaż tego egzemplarza u Medyka: ${formatEd(cpredChromeLabourPrice(entry.install))} robocizny`}
                    {CYBERWARE_INSTALL_DV[entry.install] !== null
                      ? ` (PT ${CYBERWARE_INSTALL_DV[entry.install]}).`
                      : '.'}
                  </p>
                ) : null}
              </div>
            )}
          </>
        ) : (
          <>
            <h3 className="compendium-card-name">
              <HudIcon name={tile.icon ?? 'swap-bag'} />
              {tile.name}
            </h3>
            {tile.detail ? <p className="compendium-card-text">{tile.detail}</p> : null}
            <p className="compendium-note">Rzecz spoza kompendium — opisu nie ma.</p>
          </>
        )}
      </div>
    </aside>,
    document.body,
  );
}
