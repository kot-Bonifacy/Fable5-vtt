import { useState } from 'react';
import type { CompendiumEntry, CpredChromeFit } from '@vtt/shared';
import { cyberwarePlayerPlugsIn, formatEddies, formatPurchasePrice } from '@vtt/shared';
import { buyCompendiumItemForCharacter, showItemNote } from '../../../compendium-items.js';
import { COMBAT_LOCKED_HINT } from '../../../stores/combatStore.js';
import type { AmmoChoice } from './ammo-choice.js';
import { cannotAfford, type EntryDeal } from './entry-deal.js';

export interface Purchase {
  fit: CpredChromeFit | null;
  /** Kupno czegoś, czego nie ma w co wszczepić, pyta drugi raz. */
  asksFirst: boolean;
  armed: boolean;
  /** Do zapłaty: cena po targu, razy paczki amunicji. */
  amount: number | null;
  buy: () => Promise<void>;
}

/**
 * „Kup mimo to” (etap 78b) czeka na drugie kliknięcie dla **tego** wpisu
 * i **tej** postaci — przejście do innego wpisu (karta zostaje tym samym
 * komponentem) albo zmiana postaci rozbraja go bez efektu.
 */
export function usePurchase(
  { entry, isGm, target, payable }: EntryDeal,
  ammo: AmmoChoice,
  fit: CpredChromeFit | null,
): Purchase {
  const [armedFor, setArmedFor] = useState<string | null>(null);
  // MG kupuje bez potwierdzenia (decyzja MG 1 z 04.12); gracz — tylko przy
  // braku podstawy (decyzja 5).
  const asksFirst = !isGm && fit?.confirm === true;
  const key = `${entry.id}|${target}`;
  const armed = asksFirst && armedFor === key;

  async function buy() {
    if (!target) return;
    if (asksFirst && !armed) {
      setArmedFor(key);
      return;
    }
    setArmedFor(null);
    showItemNote(await buyCompendiumItemForCharacter(target, entry, undefined, ammo.purchase));
  }

  const packs = entry.category === 'ammo' ? ammo.packs : 1;
  return { fit, asksFirst, armed, amount: payable === null ? null : payable * packs, buy };
}

export function BuyButton({ deal, purchase }: { deal: EntryDeal; purchase: Purchase }) {
  const { entry, inCombat, price, tierRefusal } = deal;
  const { armed, amount, buy } = purchase;
  const short = cannotAfford(deal, amount);
  return (
    <button
      type="button"
      className={`small-button ${armed ? 'small-button--confirm' : ''}`}
      title={
        inCombat
          ? COMBAT_LOCKED_HINT
          : price === null
            ? 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.'
            : (tierRefusal ?? short ?? buyHint(deal, purchase))
      }
      disabled={price === null || tierRefusal !== null || inCombat || short !== null}
      onClick={() => void buy()}
    >
      {armed ? 'Kup mimo to' : entry.category === 'cyberware' ? 'Kup do Wyposażenia' : 'Kup'}
      {amount === null ? '' : ` — ${formatEddies(amount)} ed`}
    </button>
  );
}

function buyHint({ entry, discount }: EntryDeal, { fit, asksFirst, armed }: Purchase): string {
  if (armed) return `Drugie kliknięcie kupuje mimo braku podstawy — ${fit?.message ?? ''}`;
  const ask = asksFirst
    ? 'Pierwsze kliknięcie pyta o potwierdzenie — nie ma w co tego wszczepić. '
    : '';
  const haggled = discount > 0 ? ` − ${discount}% z dobitego targu` : '';
  return `${ask}Cena schodzi z konta postaci: ${formatPurchasePrice(entry) ?? '—'}${haggled}${chromeBuyHint(entry)}`;
}

/** Dopisek dymku „Kup do Wyposażenia” (etap 77b): gdzie ten wszczep trafi i kto go wszczepi. */
function chromeBuyHint(entry: CompendiumEntry): string {
  if (entry.category !== 'cyberware') return '';
  return cyberwarePlayerPlugsIn(entry)
    ? '. Czip ląduje w Wyposażeniu — wkładasz go sam („Włóż z Wyposażenia”).'
    : '. Wszczep ląduje w Wyposażeniu — wszczepia go Medyk z Chirurgią przy swojej figurze, bez dopłaty: operacja jest w cenie.';
}
