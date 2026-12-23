import { cpredIsBareHandsRow } from '../barehands.js';
import { cpredEmpDeadArms, cpredEmpRowOff, type CpredEmpSheet } from '../chromeemp.js';
import {
  cpredChromeWeaponNeedsHand,
  cpredChromeWeaponSourceId,
  cpredIsChromeWeaponRow,
} from '../cyberweapons.js';
import { cpredIsMountRowId } from '../mountrows.js';
import type { CpredCharacterData } from './data.js';
import type { CpredArmorRow, CpredWeaponRow } from './rows.js';

/**
 * Ile rąk ma postać (etap 41) — dwie, i to jest cały model.
 *
 * Liczba, a nie lista nazwanych rąk („lewa", „prawa"), bo żadna reguła CP RED
 * nie pyta, **która** ręka trzyma pistolet; pytają wyłącznie o to, czy jest
 * wolna. Cyberręka nie dokłada trzeciej: jest ręką na miejsce ręki.
 */
export const CPRED_HANDS = 2;

/**
 * Ile broni postać trzyma naraz — jedną (decyzja MG z 29.10.2026), choć rąk
 * jest dwie. Pozostałe leżą w ekwipunku i trzeba je dobyć, a dobycie przy
 * pełnej ręce jest zamianą za Akcję (`weapon:draw`). Poza limitem stoją
 * Bijatyka, Sztuki walki i granaty ręczne (`cpredWeaponOutsideHands`): są
 * zawsze pod ręką i nigdy nie trafiają do rąk.
 */
export const CPRED_DRAWN_WEAPONS_MAX = 1;

/**
 * Broń spoza limitu rąk (decyzja MG z 29.10.2026): Bijatyka, Sztuki walki
 * i granat ręczny. Nigdy nie jest w rękach i nigdy nie trzeba jej dobywać.
 *
 * Gołe ręce rozpoznaje sam wiersz; granat — tylko katalog, a katalog należy do
 * wołającego, stąd `outside` (zwykle `cpredGrenadesOutsideHands` z rozwiązywacza
 * broni). Bez niego granat liczy się jak każda inna broń.
 */
export type CpredOutsideHands = ((row: CpredWeaponRow) => boolean) & {
  /**
   * Ile rąk zajmuje ta broń (etap 79e1) — z tego samego katalogu, którym
   * wołający rozpoznaje granaty (`cpredGrenadesOutsideHands` dokłada je sam).
   * Bez niego broń w rękach liczy się jako jednoręczna.
   */
  handsOf?: (row: CpredWeaponRow) => number;
};

export function cpredWeaponOutsideHands(row: CpredWeaponRow, outside?: CpredOutsideHands): boolean {
  // Broń pokładowa (65d2) siedzi na aucie, nie w rękach kierowcy.
  // Cyberbroń (79e1) wysuwa się bez Akcji, więc też nigdy nie jest „dobyta”.
  return (
    cpredIsBareHandsRow(row) ||
    cpredIsMountRowId(row.id) ||
    cpredIsChromeWeaponRow(row) ||
    outside?.(row) === true
  );
}

/**
 * Ile rąk postaci jest zajętych (etap 79e1): broń w rękach (jedna albo dwie
 * ręce, z katalogu wołającego — `outside.handsOf`) plus trzymana tarcza.
 */
export function cpredHandsBusy(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>> &
    CpredEmpSheet & {
      armor?: readonly CpredArmorRow[];
    },
  outside?: CpredOutsideHands,
): number {
  const held = cpredDrawnWeapons(data, outside)[0];
  const weaponHands = held ? Math.max(1, outside?.handsOf?.(held) ?? 1) : 0;
  // Etap 79g2: cyberręka wyłączona EMP zajmuje dłoń jak tarcza.
  return Math.min(CPRED_HANDS, weaponHands + cpredBlockedHands(data));
}

/**
 * Czy cyberbroń z tego wiersza jest pod ręką (decyzja MG z 05.12, „druga ręka
 * wolna”): cyberbroń w ręce potrzebuje jednej wolnej dłoni — jednoręczny
 * pistolet trzyma druga, więc blokuje dopiero broń dwuręczna albo tarcza
 * razem z bronią. Usta, gardło, stopa i oko rąk nie potrzebują.
 */
export function cpredChromeWeaponReady(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>> &
    CpredEmpSheet & {
      armor?: readonly CpredArmorRow[];
    },
  row: CpredWeaponRow,
  outside?: CpredOutsideHands,
): boolean {
  if (data.container) return false;
  // Etap 79g2 (G2): cyberbroń z wszczepu wyłączonego EMP (albo w wyłączonej ręce) nie działa.
  if (cpredChromeWeaponEmpOff(data, row)) return false;
  if (!cpredChromeWeaponNeedsHand(row)) return true;
  return cpredHandsBusy(data, outside) < CPRED_HANDS;
}

/**
 * Czy ta konkretna broń jest pod ręką: w rękach albo spoza limitu.
 *
 * Id wiersza, którego na karcie nie ma, w rękach nie jest — chyba że to stały
 * wiersz gołych rąk.
 */
export function cpredWeaponInHands(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>> &
    CpredEmpSheet & {
      armor?: readonly CpredArmorRow[];
    },
  rowId: string,
  outside?: CpredOutsideHands,
): boolean {
  if (data.container) return false;
  if (cpredIsBareHandsRow(rowId) || cpredIsMountRowId(rowId)) return true;
  const row = data.weapons.find((weapon) => weapon.id === rowId);
  // Etap 79e1: cyberbroń jest pod ręką, gdy ma wolną dłoń (jeśli w ogóle jej trzeba).
  if (row && cpredIsChromeWeaponRow(row)) return cpredChromeWeaponReady(data, row, outside);
  if (row && cpredWeaponOutsideHands(row, outside)) return true;
  return cpredDrawnWeapons(data, outside).some((weapon) => weapon.id === rowId);
}

/**
 * Broń, którą ta karta trzyma w rękach — najwyżej jedna (29.10.2026).
 *
 * Tu mieszka reguła domyślna („karta, której nikt nie pytał, trzyma swoją
 * pierwszą broń"), bo pytających jest wielu (planer ataku, pasek akcji,
 * oględziny, `weapon:draw`) i rozjechaliby się na niej co do jednego.
 *
 * Id wskazujące wiersz, którego już nie ma (broń oddana, sprzedana, zabrana
 * z ciała), **wypada** z listy: broń, która zeszła z karty, nie jest w niczyich
 * rękach. Broń spoza limitu też wypada — nawet zapisana przed 29.10.
 */
export function cpredDrawnWeapons(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>>,
  outside?: CpredOutsideHands,
): CpredWeaponRow[] {
  // Pojemnik nie ma rąk (27.11, zlecenie MG): pistolet maszynowy w szafce leży
  // w środku, a szafka nie jest „uzbrojona” w oględzinach ani w pasku akcji.
  if (data.container) return [];
  const hands = data.drawnWeaponRowIds;
  if (hands === undefined) {
    const first = data.weapons.find((row) => !cpredWeaponOutsideHands(row, outside));
    return first ? [first] : [];
  }
  return hands
    .map((rowId) => data.weapons.find((row) => row.id === rowId))
    .filter(
      (row): row is CpredWeaponRow => row !== undefined && !cpredWeaponOutsideHands(row, outside),
    )
    .slice(0, CPRED_DRAWN_WEAPONS_MAX);
}

/**
 * Czy postać trzyma tarczę (10.10.2026): założony wiersz pancerza w miejscu
 * „Tarcza”. „Gdy wykorzystujesz rękę do niesienia tarczy, nie możesz tej ręki
 * używać do innych celów” (s. 183) — także zniszczona tarcza zajmuje rękę,
 * „dopóki nie upuścisz jej w ramach swojej Akcji”, więc PW tu nie pytamy.
 *
 * Ruchu tarcza nie spowalnia — podręcznik o tym milczy, a MG nie chce kary
 * domowej (decyzja z 10.10.2026).
 */
export function cpredShieldInHand(data: { armor?: readonly CpredArmorRow[] }): boolean {
  return (data.armor ?? []).some((row) => row.location === 'shield' && row.equipped !== false);
}

/** Ile rąk zajmuje tarcza — jedna albo żadna. */
export function cpredShieldHands(data: { armor?: readonly CpredArmorRow[] }): number {
  return cpredShieldInHand(data) ? 1 : 0;
}

/**
 * Ile rąk nie może trzymać broni (etap 79g2, G2): trzymana tarcza i każda
 * cyberręka wyłączona impulsem EMP (decyzja MG z 05.12 — „część ciała
 * bezwładna”, jak Złamana ręka).
 */
export function cpredBlockedHands(
  data: { armor?: readonly CpredArmorRow[] } & CpredEmpSheet,
): number {
  return Math.min(CPRED_HANDS, cpredShieldHands(data) + cpredEmpDeadArms(data).length);
}

/**
 * Dlaczego broń na tyle rąk nie zmieści się teraz w dłoniach — albo `null`
 * (etap 79g2). Tarcza ma pierwszeństwo, gdy sama wystarcza do odmowy: jej
 * zdanie mówi, co zrobić (odłożyć), a ręki bez prądu odłożyć się nie da.
 */
export function cpredHandsRefusal(
  data: { armor?: readonly CpredArmorRow[] } & CpredEmpSheet,
  hands: number,
): 'shield' | 'armEmp' | null {
  if (hands + cpredBlockedHands(data) <= CPRED_HANDS) return null;
  return cpredEmpDeadArms(data).length > 0 ? 'armEmp' : 'shield';
}

/** Czy wszczep, z którego jest ten wiersz cyberbroni, nie działa przez EMP (etap 79g2). */
export function cpredChromeWeaponEmpOff(data: CpredEmpSheet, row: { id: string }): boolean {
  if (!data.empOff) return false;
  const source = cpredChromeWeaponSourceId(row.id);
  return source !== null && cpredEmpRowOff(data, source);
}

/** Odmowa broni dwuręcznej przy tarczy — jedno zdanie dla planera i paska akcji. */
export const CPRED_SHIELD_TWO_HANDED_REFUSAL =
  'Tarcza zajmuje ci rękę — broni dwuręcznej nie użyjesz, dopóki jej nie odłożysz (Akcja).';
