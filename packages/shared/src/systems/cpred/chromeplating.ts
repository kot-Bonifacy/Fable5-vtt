/**
 * Pancerz z chromu — Pancerz podskórny i Splot skórny jako stałe wiersze
 * pancerza (etap 79g1, G1; bramka MG z 04.12, #89).
 *
 * Wszczep daje OB na głowie i na korpusie (s. 363). Do 79g1 montaż zapisywał
 * sam wiersz chromu, a OB nie działała nigdzie. Ten moduł robi z każdej sztuki
 * **dwa wiersze pancerza** — głowa i korpus, każdy z własnym bieżącym OB, bo
 * trafienie zdziera pancerz lokacji, w którą weszło:
 *
 *  - powstają same, gdy wszczep wchodzi do ciała, i znikają, gdy z niego
 *    wychodzi — dokłada je `normalizeCharacterData`, jak tarczę z ręki; id to
 *    `chrome:<id wiersza wszczepu>/head` i `…/body`;
 *  - są zawsze „na sobie” i bez kary — nie zdejmuje się ich (`armor:wear` →
 *    `CHROME_ARMOR_FIXED`) i nie zagradzają miejsca kurtce noszonej na wierzchu;
 *  - **lokacja liczy najwyższą OB swoich źródeł** (to już robi
 *    `effectiveArmor`), a **uszkodzenie zjada wszystkie źródła tej lokacji
 *    naraz** — `cpredArmorRowsToAblate`, czytane przez serwer przy trafieniu;
 *  - nie są przedmiotem (prefiks `chrome:` — `cpredIsChromeArmorRow`);
 *  - po dniu naturalnego leczenia odzyskują 1 OB (`recovery.ts`; decyzja MG
 *    z 05.12: tylko w dniu, w którym leczą się PW — jak dotąd).
 *
 * Moduł nie importuje karty w czasie działania.
 */

import type { CpredArmorRow } from './character.js';
import { CPRED_CHROME_WEAPON_ROW_PREFIX } from './cyberweapons.js';
import type { ArmorLocation } from './locations.js';
import { cpredUpgradeStampOf, type CpredUpgradeStamp } from './upgradestamp.js';

/** Jeden wszczep-pancerz: wpis katalogu i OB, którą daje głowie i korpusowi. */
export interface CpredChromePlatingSpec {
  compendiumId: string;
  /** Nazwa małymi literami — rozpoznanie wiersza wpisanego ręką. */
  name: string;
  sp: number;
}

/** Tabela wszczepów-pancerzy (s. 363). */
export const CPRED_CHROME_PLATING: readonly CpredChromePlatingSpec[] = [
  { compendiumId: 'cyberware.pancerz-podskorny', name: 'pancerz podskórny', sp: 11 },
  { compendiumId: 'cyberware.splot-skorny', name: 'splot skórny', sp: 7 },
];

/** Lokacje, które chroni pancerz z chromu — w tej kolejności stoją wiersze. */
export const CPRED_CHROME_PLATING_LOCATIONS: readonly Extract<ArmorLocation, 'head' | 'body'>[] = [
  'head',
  'body',
];

/** Wpis tabeli dla tego wszczepu (po wpisie albo nazwie) — `null`, gdy to nie pancerz. */
export function cpredChromePlatingOf(piece: {
  compendiumId?: string;
  name: string;
}): CpredChromePlatingSpec | null {
  const name = piece.name.trim().toLowerCase();
  return (
    CPRED_CHROME_PLATING.find(
      (spec) =>
        (piece.compendiumId !== undefined && spec.compendiumId === piece.compendiumId) ||
        spec.name === name,
    ) ?? null
  );
}

/** Id wiersza pancerza tej sztuki na tej lokacji. */
export function cpredChromePlatingRowId(pieceId: string, location: 'head' | 'body'): string {
  return `${CPRED_CHROME_WEAPON_ROW_PREFIX}${pieceId}/${location}`;
}

/**
 * Czy to wiersz pancerza z chromu pod skórą (nie tarcza z ręki). Tarcza stoi
 * w miejscu „Tarcza”, pancerz z chromu — na głowie albo korpusie.
 */
export function cpredIsChromePlatingRow(row: Pick<CpredArmorRow, 'id' | 'location'>): boolean {
  return row.id.startsWith(CPRED_CHROME_WEAPON_ROW_PREFIX) && row.location !== 'shield';
}

interface PlatingPiece extends CpredUpgradeStamp {
  id: string;
  name: string;
  compendiumId?: string;
}

function platingRow<A extends CpredArmorRow>(
  piece: PlatingPiece,
  spec: CpredChromePlatingSpec,
  location: 'head' | 'body',
  old: A | undefined,
): A {
  // „+1 OB” to ulepszenie wszczepu, więc podnosi głowę i korpus naraz (16.12).
  const upgraded = piece.upgrade === 'armorSp';
  const full = spec.sp + (upgraded ? 1 : 0);
  const sp = old ? Math.max(old.sp, full) : full;
  // Wiersz, którego Test nie dotknął, dostaje swój punkt razem ze stemplem.
  const lift = upgraded && old && old.upgrade !== 'armorSp' ? 1 : 0;
  const row: CpredArmorRow = {
    id: cpredChromePlatingRowId(piece.id, location),
    // Nazwa idzie za wszczepem — przemianowany przez MG wiersz chromu
    // przemianowuje oba wiersze pancerza.
    name: piece.name,
    notes: old?.notes ?? '',
    ...(piece.compendiumId ? { compendiumId: piece.compendiumId } : {}),
    sp,
    spCurrent: old ? Math.max(0, Math.min(old.spCurrent + lift, sp)) : sp,
    location,
    ...cpredUpgradeStampOf(piece),
    ...(old?.fieldRepair ? { fieldRepair: old.fieldRepair } : {}),
    ...(old?.fieldRepairSpent ? { fieldRepairSpent: true as const } : {}),
  };
  return row as A;
}

/**
 * Lista pancerza z wierszami pancerza z chromu zgodnymi z ciałem: każda sztuka
 * ma wiersz głowy i korpusu (istniejący zostaje z bieżącym OB, Ulepszaniem,
 * Prowizorką i uwagami), a wiersze po wyjętym wszczepie znikają razem z nim.
 * Tarcz z ręki ani zwykłych wierszy nie rusza.
 */
export function cpredWithChromePlating<A extends CpredArmorRow>(data: {
  cyberware: readonly PlatingPiece[];
  armor: readonly A[];
}): A[] {
  const wanted = new Map<
    string,
    { piece: PlatingPiece; spec: CpredChromePlatingSpec; location: 'head' | 'body' }
  >();
  for (const piece of data.cyberware) {
    const spec = cpredChromePlatingOf(piece);
    if (!spec) continue;
    for (const location of CPRED_CHROME_PLATING_LOCATIONS) {
      wanted.set(cpredChromePlatingRowId(piece.id, location), { piece, spec, location });
    }
  }
  if (wanted.size === 0 && !data.armor.some((row) => cpredIsChromePlatingRow(row))) {
    return data.armor as A[];
  }
  const placed = new Set<string>();
  const armor: A[] = [];
  for (const row of data.armor) {
    if (!cpredIsChromePlatingRow(row)) {
      armor.push(row);
      continue;
    }
    const want = wanted.get(row.id);
    if (!want || placed.has(row.id)) continue;
    placed.add(row.id);
    armor.push(platingRow(want.piece, want.spec, want.location, row));
  }
  for (const [id, want] of wanted) {
    if (!placed.has(id)) armor.push(platingRow<A>(want.piece, want.spec, want.location, undefined));
  }
  return armor;
}

/** Czy ta sztuka chroni tę lokację — kurtka z kapturem stoi na korpusie i bierze głowę. */
function covers(row: CpredArmorRow, location: ArmorLocation): boolean {
  if (row.location === location) return true;
  return location === 'head' && row.location === 'body' && row.coversHead === true;
}

/**
 * Które wiersze zdziera trafienie w tę lokację (s. 363): zwykle tylko sztuka,
 * która zatrzymała kulę (`best`), ale gdy lokację chroni pancerz z chromu —
 * **każde** założone źródło OB tej lokacji naraz („uszkodzeniu ulega każde
 * źródło OB na tej lokacji jednocześnie”). Tarcza nie jest źródłem OB lokacji.
 */
export function cpredArmorRowsToAblate<A extends CpredArmorRow>(
  armor: readonly A[],
  location: ArmorLocation,
  best: A,
): A[] {
  const sources = armor.filter(
    (row) => row.equipped !== false && row.location !== 'shield' && covers(row, location),
  );
  if (!sources.some((row) => cpredIsChromePlatingRow(row))) return [best];
  return [best, ...sources.filter((row) => row.id !== best.id)];
}

export const CPRED_CHROME_ARMOR_FIXED_MESSAGE =
  'Pancerz z chromu siedzi pod skórą — nie zdejmuje się go; wychodzi z ciała tylko z wszczepem, u Medyka.';
