/**
 * Pancerna obudowa maszyny (decyzja MG z 26.11.2026).
 *
 * Wieżyczki ze scen przykładowych nosiły kurtkę albo Light Armorjack, czyli
 * ludzki pancerz: okno oględzin pokazywało go pod „Na sobie”, a po zniszczeniu
 * dało się go zdjąć z wraku i sprzedać. Podręcznik daje obronom Sieci tylko PW
 * i Wartość bojową. MG zdecydował: maszyna (wieżyczka, dron) ma **wbudowaną
 * obudowę** z OB, która nie jest przedmiotem.
 *
 * Obudowa to zwykły wiersz pancerza o zastrzeżonym id, na korpusie
 * z `coversHead` (jedno OB na całą maszynę). Dzięki temu obrażenia, ablacja
 * („zużywa się jak każdy pancerz”, MG), naprawa i Prowizorka działają bez
 * nowej gałęzi. Przedmiotem jednak nie jest, tak jak gołe ręce (47b):
 * `cpredTakeRows` jej nie zdejmuje, a `cpredInventoryView` nie pokazuje, więc
 * nie pojedzie w łupie, handlu, do skrzyni ani na mapę. Gracz nie zdejmie jej
 * ani nie wyrzuci łatą karty (`cpredPlayerItemPatchProblem`), a oględziny
 * pokazują ją jako obudowę, nie jako coś „na sobie”.
 */

import type { CpredArmorRow } from './character.js';
import { ARMOR_SP_MAX } from './locations.js';

/** Id wiersza obudowy: na każdej karcie to samo, bo obudowa nigdzie nie wędruje. */
export const CPRED_CASING_ROW_ID = 'casing';

/** Nazwa wiersza na karcie i w oględzinach. */
export const CPRED_CASING_NAME = 'Pancerna obudowa';

/** Czy to wiersz obudowy (po id). */
export function cpredIsCasingRow(row: { id: string } | string): boolean {
  return (typeof row === 'string' ? row : row.id) === CPRED_CASING_ROW_ID;
}

/** Wiersz obudowy z tym OB; OB przycięte do skali pancerza (0 = bez obudowy, `null`). */
export function cpredCasingRow(sp: number): CpredArmorRow | null {
  if (!Number.isFinite(sp)) return null;
  const value = Math.min(ARMOR_SP_MAX, Math.max(0, Math.round(sp)));
  if (value === 0) return null;
  return {
    id: CPRED_CASING_ROW_ID,
    name: CPRED_CASING_NAME,
    notes: '',
    sp: value,
    spCurrent: value,
    location: 'body',
    coversHead: true,
  };
}
