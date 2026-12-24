import {
  cpredChromeBill,
  type ChromeOfferResult,
  type CpredChromeItem,
  type CyberwareBodySlot,
} from '@vtt/shared';
import { chromeErrorText } from '../../socket.js';

/** Rachunek zaznaczonej pozycji — ta sama `cpredChromeBill`, którą liczy serwer. */
export function clinicBill(
  offer: ChromeOfferResult,
  selected: CpredChromeItem | null,
  bodySlot: CyberwareBodySlot | undefined,
) {
  const billed = selected ? cpredChromeBill(offer, selected.id, bodySlot) : null;
  const price = billed?.ok ? billed.bill.price : (selected?.price ?? 0);
  // Etap 84b (decyzja MG #1): czip „Bez operacji” na półce można też kupić prosto do plecaka.
  const toGear =
    selected?.canBuyToGear && !offer.approval
      ? cpredChromeBill(offer, selected.id, undefined, { toGear: true })
      : null;
  return {
    bill: billed?.ok ? billed.bill : null,
    price,
    short: selected !== null && price > offer.eddies,
    problem: billed && !billed.ok ? chromeErrorText(billed.error, bodySlot) : null,
    /** null — tej pozycji nie da się kupić do plecaka. */
    toGear: toGear?.ok
      ? { bill: toGear.bill, price: toGear.bill.price, short: toGear.bill.price > offer.eddies }
      : null,
  };
}
