import { useMemo, useState } from 'react';
import type { CpredCreationDraft } from '@vtt/shared';
import {
  cpredHasHoodedArmor,
  cpredHoodedArmorSpareText,
  creationBudget,
  creationDataOf,
  creationOutcome,
  creationPurchases,
  creationShopVerdict,
  creationSpentEddies,
  formatEddies,
} from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { CreatorLeftOutside } from './AfterCreation.js';
import { CreatorNoStockWarning } from './CreatorNoStockWarning.js';
import { CreatorRoleKit } from './CreatorRoleKit.js';
import { CreatorShopDetails } from './CreatorShopDetails.js';
import { GearBasket } from './GearBasket.js';
import { GearShop } from './GearShop.js';
import { useCreationShopRules } from './shop-rules.js';

/**
 * Starting purchases (stage 25c, shelf reworked in naprawa 3b).
 *
 * The shop is the catalogue of stage 13 and the money is the rulebook's
 * (500 ed for a Krawędziarz, 2550 for a Kompletny Pakiet) — but the shelf is
 * street level plus the Role's own tools up to Zawodowe, which is the GM's
 * wish for session zero: a fresh character buys what any kiosk sells, and a
 * Medyk a medbag, not what a Fixer keeps in the back. Everything else is simply
 * not on this list; the whole catalogue with its greyed-out rows is one tab
 * away in „Kompendium".
 *
 * A row opens into what the item *is* before it goes into the basket (naprawa
 * 3b): the name used to be the buy button, so reading a pistol cost 50 ed.
 */
export function GearStep({ draft }: { draft: CpredCreationDraft }) {
  const registry = useCharacterStore((s) => s.registry);
  const entriesById = useCompendiumStore((s) => s.entries);
  const weaponTypes = useCompendiumStore((s) => s.weaponTypeById);
  const shopRules = useCreationShopRules();
  /** Rzecz oglądana w prawej kolumnie (10.10: zamiast rozwijania wiersza). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const data = creationDataOf(registry);

  const { lines, sheet } = useMemo(() => {
    const lookup = (entryId: string) => entriesById[entryId];
    const weaponTypeById = new Map(Object.entries(weaponTypes));
    return {
      lines: creationPurchases(draft, lookup, weaponTypeById),
      // Etap 46c: ostrzeżenie o broni bez naboi czyta kartę, którą zapisze „Utwórz”.
      sheet: creationOutcome(draft, data, registry, lookup, { weaponTypeById }, true).sheet,
    };
  }, [draft, data, registry, entriesById, weaponTypes]);
  const spent = creationSpentEddies(lines);
  const budget = creationBudget(data, draft);
  const left = budget - spent;
  const selected = selectedId ? entriesById[selectedId] : undefined;

  return (
    <div className="creator-step creator-gear">
      <GearShop
        draft={draft}
        shopRules={shopRules}
        sheet={sheet}
        left={left}
        basketEmpty={lines.length === 0}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />

      <aside className="creator-gear-cart" aria-label="Twoje wyposażenie">
        <div className="creator-budget" data-creation-field="purchases">
          <strong>{formatEddies(left)} ed</strong>
          <span className="creator-hint">
            z {formatEddies(budget)} ed startowych · reszta zostaje na karcie
          </span>
        </div>
        {selected ? (
          <section
            className="creator-summary-section creator-shop-selected"
            aria-label="Wybrana rzecz"
          >
            <h4>
              <span>{selected.name}</span>
              <button
                type="button"
                className="small-button"
                title="Zamknij opis"
                aria-label="Zamknij opis"
                onClick={() => setSelectedId(null)}
              >
                ✕
              </button>
            </h4>
            <CreatorShopDetails
              id="creator-shop-details"
              entry={selected}
              roleTool={creationShopVerdict(selected, draft.roleId, shopRules).roleTool}
            />
            {cpredHasHoodedArmor(sheet.armor, selected.id) ? (
              <p className="creator-hint" role="status">
                {cpredHoodedArmorSpareText(selected.name)}
              </p>
            ) : null}
          </section>
        ) : null}
        <CreatorRoleKit draft={draft} data={data} />
        <GearBasket draft={draft} lines={lines} spent={spent} shopRules={shopRules} />
        <CreatorNoStockWarning sheet={sheet} />
        <CreatorLeftOutside draft={draft} data={data} compact />
      </aside>
    </div>
  );
}
