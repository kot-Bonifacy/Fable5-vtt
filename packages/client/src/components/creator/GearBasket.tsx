import type { CpredCreationDraft, CreationShopRules, creationPurchases } from '@vtt/shared';
import {
  creationBasketEntry,
  creationShopRefusalText,
  creationShopVerdict,
  formatEddies,
} from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { buyCreationEntry, useCreationStore } from '../../stores/creationStore.js';
import { ItemIcon, useEntryIcon } from '../ItemIcons.js';
import { shelfIcons } from './shop-rules.js';

/** Koszyk: co wzięte, za ile i czego sklep już nie sprzeda. */
export function GearBasket({
  draft,
  lines,
  spent,
  shopRules,
}: {
  draft: CpredCreationDraft;
  lines: ReturnType<typeof creationPurchases>;
  spent: number;
  shopRules: CreationShopRules;
}) {
  const busy = useCreationStore((s) => s.busy);
  const entriesById = useCompendiumStore((s) => s.entries);
  const entryIcon = useEntryIcon();
  const unavailable = Object.entries(draft.purchases).filter(
    ([id]) => !lines.some((line) => line.entryId === id),
  );
  return (
    <section className="creator-summary-section" aria-label="Koszyk">
      <h4>Koszyk{spent > 0 ? ` — ${formatEddies(spent)} ed` : ''}</h4>
      {unavailable.length > 0 && (
        <ul className="creator-basket">
          {unavailable.map(([id, qty]) => (
            <li key={id}>
              <span>
                {entriesById[creationBasketEntry(id).entryId]?.name ??
                  'Niedostępna pozycja koszyka'}{' '}
                ×{qty} — brak wpisu lub ceny. Usuń przed zakończeniem.
              </span>
              <button
                type="button"
                className="small-button"
                disabled={busy}
                onClick={() => void buyCreationEntry(id, -1)}
              >
                Odłóż jedną sztukę
              </button>
            </li>
          ))}
        </ul>
      )}
      {lines.length > 0 ? (
        <ul className="creator-basket">
          {lines.map((line) => {
            const entry = entriesById[creationBasketEntry(line.entryId).entryId];
            // A row the shelf no longer carries (the GM moved it, or it was
            // bought under the old price ladder) says so where it can be fixed.
            const verdict = entry ? creationShopVerdict(entry, draft.roleId, shopRules) : null;
            return (
              <li key={line.entryId}>
                <span className="creator-basket-name">
                  {entry && shelfIcons(entry.category) ? (
                    <ItemIcon icon={entryIcon(entry)} />
                  ) : null}
                  {line.name}
                  {line.qty > 1 ? <span className="creator-basket-qty">×{line.qty}</span> : null}
                  {verdict && !verdict.allowed ? (
                    <span className="creator-basket-locked">
                      {' '}
                      — {creationShopRefusalText(verdict.tier, verdict.roleTool)}
                    </span>
                  ) : null}
                </span>
                <span className="creator-basket-price">{formatEddies(line.total)} ed</span>
                <button
                  type="button"
                  className="small-button"
                  disabled={busy}
                  title="Odłóż jedną sztukę"
                  aria-label={`Odłóż jedną sztukę: ${line.name}`}
                  onClick={() => void buyCreationEntry(line.entryId, -1)}
                >
                  −
                </button>
              </li>
            );
          })}
        </ul>
      ) : unavailable.length === 0 ? (
        <p className="creator-hint">
          Pusty — wybierz rzecz z półki i kliknij „+ Dołóż”. Resztę dokupisz w grze.
        </p>
      ) : null}
    </section>
  );
}
