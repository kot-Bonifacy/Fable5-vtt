/**
 * Co gracz wolno zmienić w swoich przedmiotach łatą karty (etap 48c, decyzje MG
 * z 10.10.2026).
 *
 * „Rzeczy z mechaniką przybywają graczowi tylko z zakupu, wymiany, łupu,
 * kreatora i od MG” — a puste wiersze do dopisania to relikt papierowej karty,
 * którego ta karta nie potrzebuje. Łata gracza **niczego więc nie dokłada**:
 * żadnego nowego wiersza broni, pancerza, wyposażenia ani cyborgizacji, żadnej
 * sztuki w stosie, żadnego punktu OB. Wolno mu:
 *
 *  - pisać w polu „Uwagi” (każda lista; przezwisko broni też ląduje tam),
 *  - wyrzucić wiersz broni (poza cyberbronią, etap 79e1), pancerza i wyposażenia,
 *  - zmniejszyć ilość wiersza wyposażenia i bieżące OB pancerza,
 *  - założyć, zdjąć i przełożyć pancerz (`equipped`, `location`),
 *  - przypisać cyborgizację do miejsca na sylwetce (`bodySlot`) — od etapu 76a
 *    tylko do takiego, w którym może siedzieć (`BODY_SLOT_MISMATCH`: Pazury nie
 *    wchodzą w nogę),
 *  - podłączyć i odłączyć egzoszkielet (`connected`, etap 59a),
 *  - nazwać Umiejętność czipu, **raz** (`skillId`, etap 59a) — czip kupuje się
 *    na jedną Umiejętność, więc zmiana nazwanej to darmowy nowy czip.
 *
 * Magazynek broni i jego rodzaj naboju zostają przy umowie z 46c
 * (`cpredAmmoPatchRaises` → `AMMO_LOCKED`, od 23.10 na każdej karcie gracza):
 * magazynek napełnia Przeładowanie, a nie ręka — także kulami, które się nie
 * kończą.
 *
 * Cyborgizacji gracz łatą nie wyjmuje: wyjęcie oddaje sufit Człowieczeństwa,
 * więc idzie przez `character:cyberware`, jak montaż.
 *
 * Czysta funkcja — pytanie „kto pyta” zostaje na serwerze (MG ma furtkę
 * sędziego i ten moduł go nie dotyczy).
 */

import type {
  CpredArmorRow,
  CpredCharacterData,
  CpredCyberwareRow,
  CpredGearRow,
  CpredItemRow,
  CpredWeaponRow,
} from './character.js';
import { cpredIsCasingRow } from './casing.js';
import { cpredIsChromeArmorRow } from './chromeshield.js';
import { cyberwareFitsBodySlot } from './cyberware.js';
import { cpredIsChromeWeaponRow } from './cyberweapons.js';

export type CpredItemLockError = 'ITEM_LOCKED' | 'BODY_SLOT_MISMATCH';

type ItemPatch = Partial<Pick<CpredCharacterData, 'weapons' | 'armor' | 'gear' | 'cyberware'>>;

/** Pola, które gracz zmienia swobodnie — reszta wiersza musi zostać, jaka była. */
const WEAPON_FREE: readonly (keyof CpredWeaponRow)[] = [
  'notes',
  // Magazynek i rodzaj naboju — umowa z 46c, patrz nagłówek.
  'ammoCurrent',
  'ammoId',
  'attachmentAmmo',
  'attachmentAmmoId',
];
const ARMOR_FREE: readonly (keyof CpredArmorRow)[] = ['notes', 'equipped', 'location', 'spCurrent'];
const GEAR_FREE: readonly (keyof CpredGearRow)[] = ['notes', 'qty', 'connected', 'lit'];
const CYBERWARE_FREE: readonly (keyof CpredCyberwareRow)[] = ['notes', 'bodySlot', 'skillId'];

/** Wiersz bez pól swobodnych, w stałej kolejności kluczy — do porównania. */
function lockedPart<T extends CpredItemRow>(row: T, free: readonly (keyof T)[]): string {
  const rest = Object.entries(row)
    .filter(([key, value]) => value !== undefined && !free.includes(key as keyof T))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify(rest);
}

/**
 * Czy nowa lista coś dokłada: wiersz o nieznanym id albo zmienione pole spoza
 * swobodnych. `grows` sprawdza liczby, które wolno tylko zmniejszać.
 */
function listAdds<T extends CpredItemRow>(
  before: readonly T[],
  after: readonly T[],
  free: readonly (keyof T)[],
  grows: (next: T, old: T) => boolean = () => false,
): boolean {
  const old = new Map(before.map((row) => [row.id, row]));
  return after.some((row) => {
    const was = old.get(row.id);
    return !was || lockedPart(row, free) !== lockedPart(was, free) || grows(row, was);
  });
}

/**
 * `ITEM_LOCKED`, gdy łata gracza dokłada przedmiot albo zmienia jego mechanikę;
 * null — łata mieści się w tym, co gracz robi sam.
 */
export function cpredPlayerItemPatchProblem(
  current: Pick<CpredCharacterData, 'weapons' | 'armor' | 'gear' | 'cyberware'>,
  patch: ItemPatch,
): CpredItemLockError | null {
  if (patch.weapons && listAdds(current.weapons, patch.weapons, WEAPON_FREE)) {
    return 'ITEM_LOCKED';
  }
  // Etap 79e1: cyberbroni gracz nie wyrzuci — siedzi w ciele, a jej wiersz
  // znika dopiero z wyjętym wszczepem (`character:cyberware`, okno Medyka).
  if (patch.weapons) {
    const kept = new Set(patch.weapons.map((row) => row.id));
    if (current.weapons.some((row) => cpredIsChromeWeaponRow(row) && !kept.has(row.id))) {
      return 'ITEM_LOCKED';
    }
  }
  if (
    patch.armor &&
    listAdds(current.armor, patch.armor, ARMOR_FREE, (next, old) => next.spCurrent > old.spCurrent)
  ) {
    return 'ITEM_LOCKED';
  }
  // Obudowy maszyny (26.11) gracz nie wyrzuci, nie zdejmie ani nie przełoży —
  // to część figury, nie przedmiot. Bieżące OB w dół wolno, jak każdemu pancerzowi.
  if (patch.armor) {
    const casing = current.armor.find(cpredIsCasingRow);
    const next = patch.armor.find(cpredIsCasingRow);
    if (
      casing &&
      (!next || next.equipped !== casing.equipped || next.location !== casing.location)
    ) {
      return 'ITEM_LOCKED';
    }
  }
  // Etap 79e2: tarczy z ręki gracz nie wyrzuci ani nie rozłoży łatą — siedzi
  // w cyberręce, a „Rozłóż / Złóż” to Akcja (`armor:wear`).
  if (patch.armor) {
    const next = new Map(patch.armor.map((row) => [row.id, row]));
    for (const row of current.armor) {
      if (!cpredIsChromeArmorRow(row)) continue;
      const kept = next.get(row.id);
      if (
        !kept ||
        (kept.equipped !== false) !== (row.equipped !== false) ||
        kept.location !== row.location
      ) {
        return 'ITEM_LOCKED';
      }
    }
  }
  if (
    patch.gear &&
    listAdds(current.gear, patch.gear, GEAR_FREE, (next, old) => next.qty > old.qty)
  ) {
    return 'ITEM_LOCKED';
  }
  if (patch.cyberware) {
    // Ani nowy wszczep, ani wyjęty — obie drogi liczą Człowieczeństwo na serwerze.
    if (patch.cyberware.length !== current.cyberware.length) return 'ITEM_LOCKED';
    if (
      listAdds(
        current.cyberware,
        patch.cyberware,
        CYBERWARE_FREE,
        (next, old) => old.skillId !== undefined && next.skillId !== old.skillId,
      )
    ) {
      return 'ITEM_LOCKED';
    }
    // Etap 76a: nowe miejsce musi pasować do wiersza (rodzina gniazd i `limb`).
    const before = new Map(current.cyberware.map((row) => [row.id, row]));
    const misplaced = patch.cyberware.some(
      (row) =>
        row.bodySlot !== undefined &&
        row.bodySlot !== before.get(row.id)?.bodySlot &&
        !cyberwareFitsBodySlot(row, row.bodySlot),
    );
    if (misplaced) return 'BODY_SLOT_MISMATCH';
  }
  return null;
}
