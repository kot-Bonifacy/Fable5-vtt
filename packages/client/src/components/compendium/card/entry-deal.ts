import type { CompendiumEntry, CpredCharacterData, CyberwareBodySlot, ShopTier } from '@vtt/shared';
import {
  cpredHaggleDiscountAt,
  cpredHaggledPrice,
  cyberwareFitsSpot,
  cyberwareSpotBodySlot,
  entryPrice,
  shopTierRefusalText,
  shopTierVerdict,
} from '@vtt/shared';
import { useCharacterStore, type CharacterSheetView } from '../../../stores/characterStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked } from '../../../stores/combatStore.js';
import {
  useCompendiumStore,
  type CyberwareInstallTarget,
} from '../../../stores/compendiumStore.js';
import { formatEd } from '../../exchange/items.js';
import { useBuyTarget } from '../buy-target.js';
import { useShopTierContext } from '../shop-tier.js';

/** Kto kupuje wpis, za ile i czy w ogóle może — wspólne dla każdego przycisku karty. */
export interface EntryDeal {
  entry: CompendiumEntry;
  isGm: boolean;
  /** Postacie do wyboru; pies nie kupuje (nie ma portfela), więc go tu nie ma. */
  targets: CharacterSheetView[];
  target: string;
  targetName: string;
  sheet: CpredCharacterData | undefined;
  /** Montaż z „+” na sylwetce, gdy wpis pasuje do tego miejsca (etap 76c). */
  spotTarget: CyberwareInstallTarget | null;
  /** To samo „+”, także gdy wpis nie pasuje. */
  installTarget: CyberwareInstallTarget | null;
  bodySlot: CyberwareBodySlot | undefined;
  inCombat: boolean;
  /** „Zakupy z katalogu: tylko u handlarzy” — dotyczy gracza. */
  catalogClosed: boolean;
  /** Cena katalogu; `null` — wpis jej nie ma. */
  price: number | null;
  discount: number;
  /** Cena po dobitym targu. */
  payable: number | null;
  eddies: number | null;
  /** Dlaczego gracz nie kupi rzeczy tego poziomu; `null` — może. */
  tierRefusal: string | null;
}

export function useEntryDeal(entry: CompendiumEntry, isGm: boolean): EntryDeal {
  const characters = useCharacterStore((s) => s.characters);
  const order = useCharacterStore((s) => s.order);
  // Etap 46a: „Zakupy z katalogu: tylko u handlarzy” — gracz kupuje przy
  // ladzie. „Zainstaluj” i „Dodaj za darmo” MG działają bez zmian.
  const catalogClosed = useCompendiumStore((s) => s.catalogShopping === 'merchants') && !isGm;
  // 21.10.2026: w walce gracz nie kupuje i nie wszczepia.
  const inCombat = useCombatLocked();
  const buyTarget = useBuyTarget();
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const { tier } = shopTierVerdict(entry, useShopTierContext());

  const targets = order
    .map((id) => characters[id])
    .filter((c): c is NonNullable<typeof c> => c !== undefined && !c.data.creature);
  const spotTarget =
    installTarget &&
    entry.category === 'cyberware' &&
    targets.some((c) => c.id === installTarget.characterId) &&
    cyberwareFitsSpot(entry, installTarget.spot)
      ? installTarget
      : null;
  // Bez wyboru — karta na wierzchu, nie pierwsza postać drużyny (`useBuyTarget`).
  const target = spotTarget?.characterId || buyTarget?.id || '';
  const sheet = characters[target]?.data;

  // Stage 23b: a band is a price („50 ed (Drogie)" and „(Drogie)" cost the
  // same), so an entry priced only by its band is still buyable.
  const price = entryPrice(entry);
  // Etap 30d: dobity targ schodzi z pierwszego zakupu, więc guzik ma wyceniać
  // **ten** zakup. Bez tego pisał cenę z katalogu, a z konta schodziło o 10%
  // mniej — karta ekonomii mówiła prawdę dopiero po fakcie (znalezione przy
  // oględzinach 30d). Warunek `discount > 0` jest ten sam, co na serwerze:
  // cztery z sześciu targów opisują pieniądze, których projekt nie liczy.
  // Etap 71e: targ dobity przy ladzie handlarza działa tylko u niego.
  const discount = cpredHaggleDiscountAt(sheet?.haggle, null);

  return {
    entry,
    isGm,
    targets,
    target,
    targetName: characters[target]?.name ?? '',
    sheet,
    spotTarget,
    installTarget,
    bodySlot: spotTarget ? cyberwareSpotBodySlot(spotTarget.spot) : undefined,
    inCombat,
    catalogClosed,
    price,
    discount,
    payable: price === null ? null : cpredHaggledPrice(price, discount),
    eddies: sheet?.eddies ?? null,
    // The GM buys through every tier — the dial paces the *table*,
    // and the server exempts the GM for the same reason.
    tierRefusal: refusedTier(tier, shopTier, isGm),
  };
}

function refusedTier(tier: ShopTier, unlocked: ShopTier, isGm: boolean): string | null {
  return tier > unlocked && !isGm ? shopTierRefusalText(tier, unlocked) : null;
}

/**
 * Etap 84c (decyzja MG): płatny przycisk jest wyszarzony przy braku ed dla obu
 * ról (serwer i tak odmawia `NOT_ENOUGH_EDDIES`, a MG ma „Dodaj za darmo”).
 */
export function cannotAfford({ eddies }: EntryDeal, amount: number | null): string | null {
  return amount !== null && eddies !== null && amount > eddies
    ? `Za mało eurodolców (masz ${formatEd(eddies)})`
    : null;
}

/** Powód, dla którego auta albo ulepszenia nie kupi się teraz z Kompendium. */
export function saleRefusal(deal: EntryDeal, atMerchants: string): string | null {
  if (deal.inCombat) return COMBAT_LOCKED_HINT;
  if (deal.catalogClosed) return atMerchants;
  return deal.tierRefusal;
}
