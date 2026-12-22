/**
 * Przedmiot zmieniający kartę (etap 38b).
 *
 * Cały ten plik istnieje dzięki etapowi 38a: odkąd figura ostatystykowana ma
 * prawdziwą kartę postaci, ekwipunek gangera jest **tym samym** ekwipunkiem, co
 * ekwipunek Vex — więc „zabranie pistoletu z ciała" i „oddaję ci stimpak" to
 * jedna operacja na dwóch `CpredCharacterData`, a nie dwie gałęzie w kodzie.
 *
 * Trzy rzeczy, które ten moduł trzyma i które są tu **regułą, nie szczegółem
 * implementacji**:
 *
 *  - **wiersz przenosi się w całości** — magazynek, dodatki, zużyte OB
 *    i „prowizorka" siedzą na wierszu od etapów 16/31/30b, więc przeniesienie
 *    jest przeniesieniem obiektu, a nie odtwarzaniem go z katalogu. Kto
 *    kiedykolwiek doda broni nowe pole, dostanie je tutaj za darmo,
 *  - **pancerz przychodzi zdjęty** (`equipped: false`) — inaczej łup po cichu
 *    zmieniałby OB odbiorcy w chwili podniesienia, a o tym, co się nosi,
 *    decyduje właściciel karty,
 *  - **cyborgizacje nie jadą nigdzie** — wszczep jest w ciele, a nie w plecaku;
 *    zdejmuje go `character:cyberware` z etapu 23a, z Testem i ceną.
 */

import { cpredSameAmmo } from './ammostock.js';
import { cpredIsBareHandsRow, cpredWithoutBareHands } from './barehands.js';
import { cpredIsChromeWeaponRow, cpredWithoutChromeWeapons } from './cyberweapons.js';
import { cpredIsCasingRow } from './casing.js';
import { cpredIsChromeArmorRow } from './chromeshield.js';
import { cpredStashLabelOf } from './chromestash.js';
import {
  ITEM_QTY_MAX,
  ITEM_ROWS_MAX,
  cpredDrawnWeapons,
  type CpredArmorRow,
  type CpredCharacterData,
  type CpredGearAmmo,
  type CpredGearRow,
  type CpredItemRow,
  type CpredOutsideHands,
  type CpredWeaponRow,
} from './character.js';
import type { ArmorLocation } from './locations.js';
import { STATIST_WEAPON_ROW_ID } from './statblock.js';

/** Trzy listy ekwipunku, które da się przenieść między kartami. */
export type CpredItemList = 'weapons' | 'armor' | 'gear';

export const CPRED_ITEM_LISTS: readonly CpredItemList[] = ['weapons', 'armor', 'gear'];

export const CPRED_ITEM_LIST_LABELS: Record<CpredItemList, string> = {
  weapons: 'Broń',
  armor: 'Pancerz',
  gear: 'Wyposażenie',
};

export function isCpredItemList(value: unknown): value is CpredItemList {
  return typeof value === 'string' && CPRED_ITEM_LISTS.includes(value as CpredItemList);
}

/**
 * Adres jednego przenoszonego wiersza.
 *
 * `qty` ma sens **wyłącznie** na liście `gear`: broń i pancerz są pojedynczymi
 * przedmiotami z własnym stanem (ten magazynek, to zużycie), więc „przenieś dwa
 * z trzech" nie jest dla nich pytaniem, na które istnieje odpowiedź.
 */
export interface CpredItemRef {
  list: CpredItemList;
  rowId: string;
  /** Ile sztuk; brak znaczy „wszystkie". Ignorowane poza `gear`. */
  qty?: number;
}

/**
 * Czy przedmiot jest w użyciu (03.11.2026, wzór z cRPG) — okno „Wymiana”
 * stawia na takim kaflu znaczek: broń w rękach (`hands`), pancerz na sobie
 * (`worn`), zapalona latarka albo podłączony egzoszkielet (`in-use`).
 */
export type CpredItemEquipped = 'hands' | 'worn' | 'in-use';

/** Wiersz ekwipunku tak, jak pokazuje go okno wymiany i karta czatu. */
export interface CpredItemView {
  list: CpredItemList;
  rowId: string;
  name: string;
  /** „12/30 · celownik", „OB 7/11" — stan, który jedzie razem z rzeczą. */
  detail: string;
  /** Ile sztuk niesie wiersz; 1 dla broni i pancerza. */
  qty: number;
  /** Wiersz, którego ilość da się rozbić przy przenoszeniu. */
  stackable: boolean;
  /**
   * Wpis kompendium, z którego wiersz pochodzi (24.09.2026) — po nim okno
   * wymiany i łupu rysuje miniaturę rodzaju. Katalog jest wspólny dla stołu,
   * więc id nie mówi graczowi nic, czego nie widzi w zakładce „Kompendium”.
   */
  compendiumId?: string;
  /** Gdzie siedzi pancerz — tarcza ma inną miniaturę niż kurtka. */
  armorLocation?: ArmorLocation;
  /** Kurtka z kapturem (24.11.2026) — miniatura kaptura zamiast kurtki. */
  coversHead?: true;
  /** Pełne OB pancerza — wybiera jego sylwetkę (21.12.2026). */
  sp?: number;
  /** Etap 46c: kształt naboju w pudełku — miniatura pudełka bez wpisu. */
  ammo?: Pick<CpredGearAmmo, 'pattern'>;
  /** W użyciu na karcie (03.11.2026) — tylko z `cpredInventoryView`. */
  equipped?: CpredItemEquipped;
  /**
   * Etap 79h2 (G13): w schowku w ciele („Kieszeń podskórna”) — tylko
   * z `cpredInventoryView`. Właściciel i MG widzą znaczek; przeszukujący
   * takiego wiersza nie dostaje wcale (serwer go wycina).
   */
  stash?: string;
  /** Etap 80: chrom wycięty w terenie, do oczyszczenia u Medyka — jedzie z rzeczą. */
  dirty?: true;
  /** Montaż wszczepu już opłacony (MG 13.12) — jedzie z rzeczą, także do kolegi. */
  fittingPaid?: true;
}

export type CpredItemMoveError = 'ITEM_NOT_FOUND' | 'BAD_QTY' | 'TOO_MANY_ROWS' | 'NO_ITEMS';

export interface CpredItemMoveResult {
  from: CpredCharacterData;
  to: CpredCharacterData;
  /** Co naprawdę pojechało — źródło zdania na czacie. */
  moved: CpredItemView[];
}

/** Stan broni jednym zwrotem: magazynek, kaliber, liczba dodatków. */
function weaponDetail(row: CpredWeaponRow): string {
  const parts: string[] = [];
  if (row.ammoMax > 0) parts.push(`${row.ammoCurrent}/${row.ammoMax}`);
  if (row.ammoType) parts.push(row.ammoType);
  const attachments = row.attachmentIds?.length ?? 0;
  if (attachments === 1) parts.push('1 dodatek');
  else if (attachments > 1) parts.push(`${attachments} dodatków`);
  return parts.join(' · ');
}

function armorDetail(row: CpredArmorRow): string {
  const parts = [`OB ${row.spCurrent}/${row.sp}`];
  if (row.fieldRepair) parts.push('prowizorka');
  return parts.join(' · ');
}

/** Jak wiersz opisuje się sam — w oknie wymiany i na karcie czatu. */
export function cpredItemView(list: CpredItemList, row: CpredItemRow): CpredItemView {
  const source = row.compendiumId ? { compendiumId: row.compendiumId } : {};
  switch (list) {
    case 'weapons': {
      const weapon = row as CpredWeaponRow;
      return {
        list,
        rowId: row.id,
        name: row.name,
        detail: weaponDetail(weapon),
        qty: 1,
        stackable: false,
        ...source,
      };
    }
    case 'armor': {
      const armor = row as CpredArmorRow;
      return {
        list,
        rowId: row.id,
        name: row.name,
        detail: armorDetail(armor),
        qty: 1,
        stackable: false,
        ...source,
        armorLocation: armor.location,
        ...(armor.coversHead ? { coversHead: true as const } : {}),
        sp: armor.sp,
      };
    }
    case 'gear': {
      const gear = row as CpredGearRow;
      return {
        list,
        rowId: row.id,
        name: row.name,
        detail: gear.notes.slice(0, 60),
        qty: gear.qty,
        stackable: true,
        ...source,
        ...(gear.ammo ? { ammo: { pattern: gear.ammo.pattern } } : {}),
        ...(gear.dirty ? { dirty: true as const } : {}),
        ...(gear.fittingPaid ? { fittingPaid: true as const } : {}),
      };
    }
  }
}

/**
 * Cały ekwipunek karty jednym ciągiem — lewa kolumna okna wymiany.
 *
 * Od 03.11.2026 każdy widok niesie `equipped`, gdy rzecz jest w użyciu — jak
 * znaczek „wyposażone” na kaflu w handlu z cRPG: kto oddaje broń z ręki albo
 * kurtkę z grzbietu, widzi to przed przeciągnięciem. `outside` — granaty
 * spoza limitu rąk (`cpredGrenadesOutsideHands`); bez niego granat pierwszy
 * na liście karty, której nikt nie pytał o ręce, wyglądałby na dobyty.
 */
export function cpredInventoryView(
  data: CpredCharacterData,
  outside?: CpredOutsideHands,
): CpredItemView[] {
  const inHands = new Set(cpredDrawnWeapons(data, outside).map((row) => row.id));
  const mark = (
    view: CpredItemView,
    equipped: CpredItemEquipped | null,
    row?: { stash?: string },
  ): CpredItemView => {
    const stash = row ? cpredStashLabelOf(data, row) : null;
    const marked = stash ? { ...view, stash } : view;
    return equipped ? { ...marked, equipped } : marked;
  };
  return [
    // Gołe ręce z urzędu (47b) nie są przedmiotem — nie ma ich w żadnym oknie wymiany.
    // Cyberbroń (79e1) też nie: siedzi w ciele, wychodzi z nim tylko u Medyka.
    ...cpredWithoutChromeWeapons(cpredWithoutBareHands(data.weapons)).map((row) =>
      // Etap 79h2: broń dobyta z Kabury jest w dłoni — widać ją jak każdą.
      inHands.has(row.id)
        ? mark(cpredItemView('weapons', row), 'hands')
        : mark(cpredItemView('weapons', row), null, row),
    ),
    // Obudowa maszyny (26.11) też nie jest przedmiotem — siedzi w figurze.
    // Tarcza z ręki (79e2) tak samo — siedzi w cyberręce.
    ...data.armor
      .filter((row) => !cpredIsCasingRow(row) && !cpredIsChromeArmorRow(row))
      .map((row) => mark(cpredItemView('armor', row), row.equipped === false ? null : 'worn')),
    ...data.gear.map((row) =>
      mark(
        cpredItemView('gear', row),
        row.lit === true || row.connected === true ? 'in-use' : null,
        row,
      ),
    ),
  ];
}

/** „Zgrzyt 9 (12/30)", „Stimpak × 2" — jedna linijka karty czatu. */
export function cpredItemLine(view: CpredItemView): string {
  if (view.stackable) return view.qty > 1 ? `${view.name} × ${view.qty}` : view.name;
  return view.detail ? `${view.name} (${view.detail})` : view.name;
}

/**
 * Czy dwa wiersze wyposażenia to ta sama rzecz, którą wolno zsumować.
 *
 * Warunkiem jest **wpis katalogu**, nie sama nazwa: dwie fiolki z tej samej
 * pozycji kompendium są nierozróżnialne, a dwa ręcznie wpisane „Notatnik" mogą
 * być czymkolwiek. Uwagi muszą się zgadzać, bo w nich MG zapisuje to, co ten
 * konkretny egzemplarz ma szczególnego.
 */
function stacksWith(a: CpredGearRow, b: CpredGearRow): boolean {
  // Etap 46c: pudełko amunicji skleja się po rodzaju i kalibrze — naboje
  // wyjęte z magazynka i kupione u handlarza to ta sama amunicja, choć jedno
  // pudełko powstało z wpisu, a drugie z magazynka.
  if (a.ammo || b.ammo) return !!a.ammo && !!b.ammo && cpredSameAmmo(a.ammo, b.ammo);
  if (!a.compendiumId || a.compendiumId !== b.compendiumId) return false;
  return (
    a.name === b.name &&
    a.notes === b.notes &&
    a.consumable === b.consumable &&
    a.upgrade === b.upgrade &&
    a.upgradeAmmoId === b.upgradeAmmoId &&
    // Etap 79d1: czipy nagrane na różne Umiejętności to różne czipy.
    a.skillId === b.skillId &&
    // Etap 79h2: sztuka w schowku nie wsiąka w stos z plecaka.
    a.stash === b.stash &&
    // Etap 80: brudny chrom nie wchłania czystego (i odwrotnie).
    (a.dirty === true) === (b.dirty === true) &&
    // MG 13.12: wszczep z opłaconym montażem to nie to samo, co znaleziony.
    (a.fittingPaid === true) === (b.fittingPaid === true) &&
    // Etap 59a: podłączony egzoszkielet nie wchłania drugiego z plecaka.
    (a.connected === true) === (b.connected === true) &&
    // Zapalona latarka nie wchłania zgaszonej z plecaka.
    (a.lit === true) === (b.lit === true)
  );
}

/**
 * Wiersz, który ląduje na karcie odbiorcy.
 *
 * Id wiersza jest unikalne **w obrębie karty**, a nie kampanii — a od 38a kopia
 * figury dostaje kartę z przepisanym ekwipunkiem, więc dwie karty naprawdę
 * potrafią nieść ten sam identyfikator. Kolizję rozstrzyga się nowym id, nie
 * nadpisaniem cudzego wiersza.
 *
 * Id zastrzeżone — broń statysty (`STATIST_WEAPON_ROW_ID`) — nie jedzie z łupem
 * nigdy (#27, 27.09): po nim karta ataku szukała strzelca, a gracz z pistoletem
 * zdobytym na Zbirze stawał się strzelcem ataków wszystkich statystów.
 */
export function cpredLandedRow<T extends CpredItemRow>(
  row: T,
  taken: ReadonlySet<string>,
  makeId: () => string,
): T {
  // Etap 79h2 (G13): schowek to miejsce w ciele dawnego właściciela — u nowego
  // rzecz leży w zwykłym Wyposażeniu.
  if ('stash' in row && row.stash !== undefined) {
    const { stash: _gone, ...rest } = row as T & { stash?: string };
    row = rest as unknown as T;
  }
  if (!taken.has(row.id) && row.id !== STATIST_WEAPON_ROW_ID) return row;
  let id = makeId();
  while (taken.has(id)) id = makeId();
  return { ...row, id };
}

export interface CpredMoveOptions {
  /** Świeże id wiersza na wypadek kolizji; domyślnie losowe, jak w edytorze karty. */
  makeId?: () => string;
}

export function cpredRowId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export type CpredItemLists = Record<CpredItemList, CpredItemRow[]>;

export function cpredItemLists(data: CpredCharacterData): CpredItemLists {
  return { weapons: [...data.weapons], armor: [...data.armor], gear: [...data.gear] };
}

export function cpredWithItemLists(
  data: CpredCharacterData,
  lists: CpredItemLists,
): CpredCharacterData {
  return {
    ...data,
    weapons: lists.weapons as CpredWeaponRow[],
    armor: lists.armor as CpredArmorRow[],
    gear: lists.gear as CpredGearRow[],
  };
}

/** Wiersz zdjęty z karty źródłowej — w drodze, jeszcze nigdzie nie wylądował. */
export interface CpredTakenRow {
  list: CpredItemList;
  row: CpredItemRow;
  view: CpredItemView;
}

/**
 * Zdejmuje wskazane wiersze z list (mutuje je — to kopie z `cpredItemLists`).
 *
 * Wiersz wyposażenia rozbija się przy `qty` mniejszym niż stos; reszta zostaje
 * na miejscu z tym samym id.
 */
export function cpredTakeRows(
  source: CpredItemLists,
  refs: readonly CpredItemRef[],
): { ok: true; taken: CpredTakenRow[] } | { ok: false; error: CpredItemMoveError } {
  const taken: CpredTakenRow[] = [];
  for (const ref of refs) {
    const rows = source[ref.list];
    // Gołych rąk (47b) nie da się oddać, sprzedać ani położyć na mapie.
    // Obudowy maszyny (26.11) tak samo — nie zdejmuje się jej z wraku.
    const index =
      (ref.list === 'weapons' &&
        (cpredIsBareHandsRow(ref.rowId) || cpredIsChromeWeaponRow(ref.rowId))) ||
      (ref.list === 'armor' && (cpredIsCasingRow(ref.rowId) || cpredIsChromeArmorRow(ref.rowId)))
        ? -1
        : rows.findIndex((row) => row.id === ref.rowId);
    if (index === -1) return { ok: false, error: 'ITEM_NOT_FOUND' };
    const row = rows[index]!;

    if (ref.list === 'gear') {
      const gear = row as CpredGearRow;
      const want = ref.qty === undefined ? gear.qty : ref.qty;
      if (!Number.isInteger(want) || want < 1 || want > gear.qty) {
        return { ok: false, error: 'BAD_QTY' };
      }
      const left: CpredGearRow = { ...gear, qty: gear.qty - want };
      const going: CpredGearRow = { ...gear, qty: want };
      // Etap 59a: egzoszkielet zdjęty z karty jedzie odłączony — jak pancerz,
      // który ląduje u odbiorcy zdjęty (`cpredLandRows`).
      delete going.connected;
      // Latarka oddana z ręki ląduje u odbiorcy zgaszona.
      delete going.lit;
      if (want === gear.qty) rows.splice(index, 1);
      else rows[index] = left;
      taken.push({
        list: 'gear',
        row: going,
        view: { ...cpredItemView('gear', gear), qty: want },
      });
      continue;
    }

    rows.splice(index, 1);
    // Broń oddana z ręki ląduje u odbiorcy z wyłączonym celownikiem — jak latarka.
    if (ref.list === 'weapons' && (row as CpredWeaponRow).sightOn) {
      const { sightOn: _on, ...rest } = row as CpredWeaponRow;
      taken.push({ list: ref.list, row: rest, view: cpredItemView(ref.list, rest) });
      continue;
    }
    taken.push({ list: ref.list, row, view: cpredItemView(ref.list, row) });
  }
  return { ok: true, taken };
}

/** Kładzie zdjęte wiersze na liście odbiorcy: sklejanie, zdjęty pancerz, świeże id. */
export function cpredLandRows(
  target: CpredItemLists,
  taken: readonly CpredTakenRow[],
  makeId: () => string,
): void {
  for (const { list, row } of taken) {
    if (list === 'gear') {
      const gear = row as CpredGearRow;
      const gearTarget = target.gear as CpredGearRow[];
      // Stos ponad `ITEM_QTY_MAX` nie przeszedłby walidacji karty — wtedy
      // nowy wiersz (40 naboi do pudełka z 980 to dwa pudełka, nie zguba).
      const stack = gearTarget.findIndex(
        (candidate) => stacksWith(gear, candidate) && candidate.qty + gear.qty <= ITEM_QTY_MAX,
      );
      if (stack === -1) {
        const ids = new Set(gearTarget.map((candidate) => candidate.id));
        gearTarget.push(cpredLandedRow(gear, ids, makeId));
      } else {
        const existing = gearTarget[stack]!;
        gearTarget[stack] = { ...existing, qty: existing.qty + gear.qty };
      }
      continue;
    }
    const ids = new Set(target[list].map((candidate) => candidate.id));
    // Zdjęty pancerz: patrz nagłówek pliku. Broń nie ma odpowiednika tej
    // decyzji, bo samo trzymanie broni nie zmienia na karcie żadnej liczby.
    const landing = list === 'armor' ? { ...(row as CpredArmorRow), equipped: false } : row;
    target[list].push(cpredLandedRow(landing, ids, makeId));
  }
}

export function cpredItemListsOverflow(lists: CpredItemLists): boolean {
  return CPRED_ITEM_LISTS.some((list) => lists[list].length > ITEM_ROWS_MAX);
}

/**
 * Wiersz Wyposażenia z tym wpisem katalogu — pierwszy, jeśli jest ich kilka
 * (etap 48c). Pudełko amunicji nosi `compendiumId` wpisu naboju i nie jest
 * „tą rzeczą” nigdy.
 */
export function cpredGearRowOfEntry(
  gear: readonly CpredGearRow[],
  compendiumId: string,
): CpredGearRow | undefined {
  // Etap 80: brudny chrom (wycięty w terenie) nie jest „znaleziony do montażu”.
  return gear.find((row) => row.compendiumId === compendiumId && !row.ammo && !row.dirty);
}

/**
 * Zdejmuje jedną sztukę wiersza Wyposażenia (etap 48b, wspólne od 48c); reszta
 * stosu zostaje z tym samym id. Null — wiersza nie ma.
 */
export function cpredTakeOneGear(
  data: CpredCharacterData,
  rowId: string,
): { data: CpredCharacterData; row: CpredGearRow } | null {
  const lists = cpredItemLists(data);
  const taken = cpredTakeRows(lists, [{ list: 'gear', rowId, qty: 1 }]);
  if (!taken.ok) return null;
  return {
    data: { ...data, gear: lists.gear as CpredGearRow[] },
    row: taken.taken[0]!.row as CpredGearRow,
  };
}

/**
 * Kładzie wiersze w Wyposażeniu, sklejając je z takimi samymi (etap 48b,
 * wspólne od 48c); null — lista pełna.
 */
export function cpredLandInGear(
  data: CpredCharacterData,
  rows: readonly CpredGearRow[],
  makeId: () => string,
): CpredCharacterData | null {
  const lists = cpredItemLists(data);
  cpredLandRows(
    lists,
    rows.map((row) => ({ list: 'gear' as const, row, view: cpredItemView('gear', row) })),
    makeId,
  );
  if (cpredItemListsOverflow(lists)) return null;
  return { ...data, gear: lists.gear as CpredGearRow[] };
}

/**
 * Przenosi wskazane wiersze z jednej karty na drugą.
 *
 * Czysta funkcja: nic nie zapisuje i nie wie, kto ma prawo to zrobić — to
 * pytanie serwera. Zwraca **obie** karty, bo przeniesienie jest jedną operacją
 * na dwóch stanach naraz i rozdzielenie jej na „zabierz" i „dołóż" pozwoliłoby
 * wywołującemu zapisać połowę.
 */
export function cpredMoveItems(
  from: CpredCharacterData,
  to: CpredCharacterData,
  refs: readonly CpredItemRef[],
  options: CpredMoveOptions = {},
): { ok: true; result: CpredItemMoveResult } | { ok: false; error: CpredItemMoveError } {
  if (refs.length === 0) return { ok: false, error: 'NO_ITEMS' };
  const makeId = options.makeId ?? cpredRowId;

  const source = cpredItemLists(from);
  const target = cpredItemLists(to);
  const took = cpredTakeRows(source, refs);
  if (!took.ok) return took;
  cpredLandRows(target, took.taken, makeId);
  if (cpredItemListsOverflow(target)) return { ok: false, error: 'TOO_MANY_ROWS' };

  return {
    ok: true,
    result: {
      from: cpredWithItemLists(from, source),
      to: cpredWithItemLists(to, target),
      moved: took.taken.map((entry) => entry.view),
    },
  };
}

export interface CpredItemSwapResult {
  a: CpredCharacterData;
  b: CpredCharacterData;
  /** Co pojechało od A do B. */
  fromA: CpredItemView[];
  /** Co pojechało od B do A. */
  fromB: CpredItemView[];
}

/**
 * Wymiana w obie strony naraz — handel (etap 38c).
 *
 * **Nie jest** dwoma wywołaniami `cpredMoveItems` po kolei, i to z dwóch
 * powodów. Po pierwsze stos: gdyby A → B poszło pierwsze, trzy stimpaki A
 * skleiłyby się ze stimpakami B, a „oddaję wszystkie" po stronie B zabrałoby
 * i te, które właśnie dostał. Po drugie limit wierszy: B z pełną listą broni,
 * który wymienia pistolet na pistolet, w połowie drogi miałby o jeden wiersz
 * za dużo. Dlatego obie strony najpierw **zdejmują**, a dopiero potem obie
 * **kładą** — a limit liczy się na stanie końcowym.
 *
 * Puste listy są dozwolone po obu stronach: handel bywa „pistolet za 500 ed",
 * a o tym, czy w ogóle jest co wymieniać, rozstrzyga wołający.
 */
export function cpredSwapItems(
  a: CpredCharacterData,
  b: CpredCharacterData,
  aRefs: readonly CpredItemRef[],
  bRefs: readonly CpredItemRef[],
  options: CpredMoveOptions = {},
): { ok: true; result: CpredItemSwapResult } | { ok: false; error: CpredItemMoveError } {
  const makeId = options.makeId ?? cpredRowId;
  const aLists = cpredItemLists(a);
  const bLists = cpredItemLists(b);
  const fromA = cpredTakeRows(aLists, aRefs);
  if (!fromA.ok) return fromA;
  const fromB = cpredTakeRows(bLists, bRefs);
  if (!fromB.ok) return fromB;
  cpredLandRows(bLists, fromA.taken, makeId);
  cpredLandRows(aLists, fromB.taken, makeId);
  if (cpredItemListsOverflow(aLists) || cpredItemListsOverflow(bLists))
    return { ok: false, error: 'TOO_MANY_ROWS' };
  return {
    ok: true,
    result: {
      a: cpredWithItemLists(a, aLists),
      b: cpredWithItemLists(b, bLists),
      fromA: fromA.taken.map((entry) => entry.view),
      fromB: fromB.taken.map((entry) => entry.view),
    },
  };
}

/**
 * Oferta w polu wymiany, sprawdzona z kartą: co dokładnie by pojechało.
 *
 * Zwraca widoki z **jawną** ilością i adresy z jawną ilością — oferta nie może
 * znaczyć „cały stos", bo stos zmienia się pod nią (dokupiony stimpak nie ma
 * po cichu dołączyć do ceny). Ten sam wiersz dwa razy to błąd żądania.
 */
export function cpredOfferViews(
  data: CpredCharacterData,
  refs: readonly CpredItemRef[],
):
  | { ok: true; refs: CpredItemRef[]; views: CpredItemView[] }
  | { ok: false; error: CpredItemMoveError } {
  const seen = new Set<string>();
  for (const ref of refs) {
    const key = `${ref.list}:${ref.rowId}`;
    if (seen.has(key)) return { ok: false, error: 'BAD_QTY' };
    seen.add(key);
  }
  const took = cpredTakeRows(cpredItemLists(data), refs);
  if (!took.ok) return took;
  return {
    ok: true,
    refs: took.taken.map(({ list, row }) =>
      list === 'gear'
        ? { list, rowId: row.id, qty: (row as CpredGearRow).qty }
        : { list, rowId: row.id },
    ),
    views: took.taken.map((entry) => entry.view),
  };
}

/** Adresy wszystkich wierszy karty — „Zabierz wszystko" z okna wymiany. */
export function cpredAllItemRefs(data: CpredCharacterData): CpredItemRef[] {
  return cpredInventoryView(data).map((view) => ({ list: view.list, rowId: view.rowId }));
}
