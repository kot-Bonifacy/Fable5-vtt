/**
 * Cyberbroń jako stały wiersz broni (etap 79e1, M9; bramka MG z 04.12, decyzje z 05.12).
 *
 * Do 79e Rosomaki były na karcie tylko wszczepem: gracz płacił 5000 ed i 2k6
 * UC, a w „Broni” stała mu wyłącznie Bijatyka. Ten moduł robi z każdego
 * z dziewięciu wszczepów-broni (osiem cyberbroni z FAQ i Pistolet strzałkowy)
 * **wiersz broni**, który:
 *
 *  - powstaje sam, gdy wszczep wchodzi do ciała, i znika, gdy z niego wychodzi
 *    — dokłada go `normalizeCharacterData` (`cpredWithChromeWeapons`), tak jak
 *    gołe ręce (`barehands.ts`); id wiersza to `chrome:<id wiersza wszczepu>`,
 *    więc wiersz broni wie, z którego wszczepu jest;
 *  - **jest zapisany** na karcie (inaczej niż gołe ręce): niesie magazynek
 *    Pistoletu strzałkowego, stempel Ulepszania Technika (decyzja MG z 05.12)
 *    i uwagi gracza — normalizacja przepisuje tylko liczby z tabeli niżej;
 *  - nie jest przedmiotem: nie wędruje w handlu, łupie, depozycie ani na mapę,
 *    a gracz nie wyrzuci go łatą (`itemlocks.ts` → `ITEM_LOCKED`);
 *  - stoi **poza limitem rąk** jak pięść — nie dobywa się go i nie chowa
 *    („wysuwanie nie zabiera Akcji”, bramka G3: bez guzika). Cyberbroń w ręce
 *    wymaga jednak wolnej dłoni (decyzja MG z 05.12, „druga ręka wolna”):
 *    blokuje ją dopiero broń dwuręczna albo tarcza razem z bronią
 *    (`cpredChromeWeaponReady` w `character.ts`). Usta, gardło, stopa i oko
 *    rąk nie potrzebują.
 *
 * Liczby to typy broni z tabeli s. 175 i s. 94 (bez zdań opisu — licencja):
 * wiersz wskazuje wpis typu (`weapon.heavy-melee` itd.), więc zasięg,
 * Umiejętność i „ignoruje połowę pancerza” idą z katalogu jak przy każdej
 * broni. Odstępstwa od wpisu typu (cyberbroń jest jednoręczna i ukryta,
 * Wampirki są doskonałej jakości) nakłada `cpredChromeWeaponResolved`.
 *
 * Etap 79e2 (G3a, decyzje MG z 05.12) dokłada dwa rodzaje wierszy:
 *
 *  - **Wysuwany granatnik** — wbudowany jak Pistolet strzałkowy (jeden granat,
 *    przeładowanie granatem), a z dodatków przyjmuje tylko Złącze smartguna
 *    (`attachmentsOnly`);
 *  - **broń wniesiona** (`CPRED_CHROME_CARRIERS`: Wysuwana broń biała
 *    i dystansowa) — przy montażu u Medyka broń z Wyposażenia **przechodzi**
 *    w wiersz `chrome:<id wszczepu>` ze wszystkimi swoimi liczbami, dodatkami
 *    i stemplem (`cpredMountChromeCarrier`), a gdy wszczep wychodzi z ciała,
 *    normalizacja oddaje ją jako zwykły wiersz broni (`cpredWithChromeWeapons`).
 *    Dodatki są w niej na stałe (`attachmentsFixed`). Bez broni wszczepu się
 *    nie montuje (decyzja MG z 05.12), więc pustego wiersza nie ma.
 *
 * Moduł nie importuje karty w czasie działania (`character.ts` importuje jego).
 */

import type { ResolvedWeapon } from './compendium.js';
import { cpredIsMountRowId } from './mountrows.js';
import { cpredUpgradeStampOf, type CpredUpgradeStamp } from './upgradestamp.js';

/** Gdzie siedzi cyberbroń — decyduje, czy potrzebuje wolnej dłoni. */
export type CpredChromeWeaponSite = 'arm' | 'leg' | 'mouth' | 'throat' | 'eye';

export interface CpredChromeWeaponSpec {
  /** Klucz tabeli — trafia do wiersza broni (`CpredWeaponRow.chromeWeapon`). */
  key: string;
  /** Wpisy kompendium wszczepu, które to są. */
  compendiumIds: readonly string[];
  /** Nazwy, po których rozpoznaje się wszczep wpisany ręką. */
  names: readonly string[];
  /** Wpis typu broni, którym wiersz atakuje (zasięg, Umiejętność, połowa pancerza). */
  weaponId: string;
  site: CpredChromeWeaponSite;
  damage: string;
  rof: number;
  /** Magazynek — tylko broń dystansowa; biała go nie liczy. */
  magazine?: number;
  /** Kaliber na karcie, jak w polu „Amunicja” typu broni. */
  ammoType?: string;
  /** Jakość inna niż zwykła (Wampirki). */
  quality?: 'excellent';
  /**
   * Etap 79e2: jedyne dodatki, które ten wszczep przyjmuje (granatnik — Złącze
   * smartguna). Brak pola — żadnych, jak cała cyberbroń z 79e1.
   */
  attachmentsOnly?: readonly string[];
}

/** Broń, którą wszczep niesie w sobie (etap 79e2): biała albo dystansowa. */
export type CpredChromeCarrierKind = 'melee' | 'ranged';

/**
 * Wszczep, w który Medyk wbudowuje broń z Wyposażenia pacjenta (etap 79e2, G3a).
 * Liczby wiersza są liczbami tej broni — tabela mówi tylko, jaka broń pasuje.
 */
export interface CpredChromeCarrierSpec {
  key: string;
  compendiumIds: readonly string[];
  names: readonly string[];
  site: CpredChromeWeaponSite;
  carries: CpredChromeCarrierKind;
}

/** Dziewięć wszczepów-broni z podręcznika głównego (s. 360–364). */
export const CPRED_CHROME_WEAPONS: readonly CpredChromeWeaponSpec[] = [
  {
    key: 'pazury',
    compendiumIds: ['cyberware.pazury'],
    names: ['Pazury'],
    weaponId: 'weapon.light-melee',
    site: 'arm',
    damage: '1k6',
    rof: 2,
  },
  {
    key: 'rosomaki',
    compendiumIds: ['cyberware.rosomaki'],
    names: ['Rosomaki'],
    weaponId: 'weapon.heavy-melee',
    site: 'arm',
    damage: '3k6',
    rof: 2,
  },
  {
    key: 'rozpruwacze',
    compendiumIds: ['cyberware.rozpruwacze'],
    names: ['Rozpruwacze'],
    weaponId: 'weapon.medium-melee',
    site: 'arm',
    damage: '2k6',
    rof: 2,
  },
  {
    key: 'szatkownica',
    compendiumIds: ['cyberware.szatkownica'],
    names: ['Szatkownica'],
    weaponId: 'weapon.medium-melee',
    site: 'arm',
    damage: '2k6',
    rof: 2,
  },
  {
    key: 'jebklykcie',
    compendiumIds: ['cyberware.jebklykcie'],
    names: ['Jebkłykcie'],
    weaponId: 'weapon.medium-melee',
    site: 'arm',
    damage: '2k6',
    rof: 2,
  },
  {
    key: 'stopaszpon',
    compendiumIds: ['cyberware.stopaszpon'],
    names: ['Stopaszpon'],
    weaponId: 'weapon.light-melee',
    site: 'leg',
    damage: '1k6',
    rof: 2,
  },
  {
    key: 'wampirki',
    compendiumIds: ['cyberware.wampirki'],
    names: ['Wampirki'],
    weaponId: 'weapon.light-melee',
    site: 'mouth',
    damage: '1k6',
    rof: 2,
    quality: 'excellent',
  },
  {
    key: 'cyberwaz',
    compendiumIds: ['cyberware.cyberwaz'],
    names: ['Cyberwąż'],
    weaponId: 'weapon.very-heavy-melee',
    site: 'throat',
    damage: '4k6',
    rof: 1,
  },
  {
    // Bramka G3b (MG 04.12): parametrów opis nie podaje — średni pistolet,
    // jeden nabój, ukryty; przeładowanie jak każdej broni (MG 05.12).
    key: 'pistolet-strzalkowy',
    compendiumIds: ['cyberware.pistolet-strzalkowy'],
    names: ['Pistolet strzałkowy'],
    weaponId: 'weapon.medium-pistol',
    site: 'eye',
    damage: '2k6',
    rof: 2,
    magazine: 1,
    ammoType: 'Ś. Pistolet',
  },
  {
    // Etap 79e2 (G3a, decyzje MG z 05.12): granatnik przychodzi z wszczepem,
    // jeden granat w magazynku, z dodatków tylko Złącze smartguna.
    key: 'wysuwany-granatnik',
    compendiumIds: ['cyberware.wysuwany-granatnik'],
    names: ['Wysuwany granatnik'],
    weaponId: 'weapon.grenade-launcher',
    site: 'arm',
    damage: '6k6',
    rof: 1,
    magazine: 1,
    ammoType: 'Granaty',
    attachmentsOnly: ['attachment.smartgun-link'],
  },
];

/** Dwa wszczepy z bronią wniesioną przez kupującego (s. 364, etap 79e2). */
export const CPRED_CHROME_CARRIERS: readonly CpredChromeCarrierSpec[] = [
  {
    key: 'wysuwana-bron-biala',
    compendiumIds: ['cyberware.wysuwana-bron-biala'],
    names: ['Wysuwana broń biała'],
    site: 'arm',
    carries: 'melee',
  },
  {
    key: 'wysuwana-bron-dystansowa',
    compendiumIds: ['cyberware.wysuwana-bron-dystansowa'],
    names: ['Wysuwana broń dystansowa'],
    site: 'arm',
    carries: 'ranged',
  },
];

const BY_KEY = new Map(CPRED_CHROME_WEAPONS.map((spec) => [spec.key, spec]));
const CARRIER_BY_KEY = new Map(CPRED_CHROME_CARRIERS.map((spec) => [spec.key, spec]));

/** Przedrostek id wiersza broni z chromu: `chrome:<id wiersza wszczepu>`. */
export const CPRED_CHROME_WEAPON_ROW_PREFIX = 'chrome:';

export function cpredChromeWeaponRowId(cyberwareRowId: string): string {
  return `${CPRED_CHROME_WEAPON_ROW_PREFIX}${cyberwareRowId}`;
}

/** Czy to wiersz cyberbroni (po id — wiersz nigdzie nie wędruje). */
export function cpredIsChromeWeaponRow(row: { id: string } | string): boolean {
  return (typeof row === 'string' ? row : row.id).startsWith(CPRED_CHROME_WEAPON_ROW_PREFIX);
}

/** Id wiersza wszczepu, z którego jest ten wiersz broni; inne id — `null`. */
export function cpredChromeWeaponSourceId(rowId: string): string | null {
  return cpredIsChromeWeaponRow(rowId)
    ? rowId.slice(CPRED_CHROME_WEAPON_ROW_PREFIX.length) || null
    : null;
}

/** Wpis tabeli po kluczu zapisanym w wierszu broni. */
export function cpredChromeWeaponSpec(key: string | undefined): CpredChromeWeaponSpec | null {
  return key ? (BY_KEY.get(key) ?? null) : null;
}

/** Wpis tabeli wszczepu (po kompendium albo nazwie) — `null`, gdy to nie broń. */
export function cpredChromeWeaponSpecOf(piece: {
  compendiumId?: string;
  name: string;
}): CpredChromeWeaponSpec | null {
  const name = piece.name.trim().toLowerCase();
  return (
    CPRED_CHROME_WEAPONS.find(
      (spec) =>
        (piece.compendiumId !== undefined && spec.compendiumIds.includes(piece.compendiumId)) ||
        spec.names.some((candidate) => candidate.toLowerCase() === name),
    ) ?? null
  );
}

/** Wpis tabeli broni wniesionej po kluczu zapisanym w wierszu broni (etap 79e2). */
export function cpredChromeCarrierSpec(key: string | undefined): CpredChromeCarrierSpec | null {
  return key ? (CARRIER_BY_KEY.get(key) ?? null) : null;
}

/** Wpis tabeli broni wniesionej dla wszczepu — `null`, gdy wszczep broni nie niesie. */
export function cpredChromeCarrierSpecOf(piece: {
  compendiumId?: string;
  name: string;
}): CpredChromeCarrierSpec | null {
  const name = piece.name.trim().toLowerCase();
  return (
    CPRED_CHROME_CARRIERS.find(
      (spec) =>
        (piece.compendiumId !== undefined && spec.compendiumIds.includes(piece.compendiumId)) ||
        spec.names.some((candidate) => candidate.toLowerCase() === name),
    ) ?? null
  );
}

/** Czy klucz cyberbroni jest znany — czytnik karty przyjmuje tylko takie. */
export function cpredIsChromeWeaponKey(value: unknown): value is string {
  return typeof value === 'string' && (BY_KEY.has(value) || CARRIER_BY_KEY.has(value));
}

/** Gdzie siedzi cyberbroń tego klucza (obie tabele) — dopisek karty i reguła wolnej dłoni. */
export function cpredChromeWeaponSiteOf(key: string | undefined): CpredChromeWeaponSite | null {
  return cpredChromeWeaponSpec(key)?.site ?? cpredChromeCarrierSpec(key)?.site ?? null;
}

/** Czy cyberbroń tego wiersza siedzi w ręce (potrzebuje wolnej dłoni). */
export function cpredChromeWeaponNeedsHand(row: { chromeWeapon?: string }): boolean {
  return cpredChromeWeaponSiteOf(row.chromeWeapon) === 'arm';
}

/**
 * Czy tę broń da się wbudować we wszczep tego rodzaju (s. 364): jednoręczna,
 * biała z Umiejętnością Broń biała (lekka, średnia, duża) albo dystansowa,
 * której się nie rzuca. „Także taka, której standardowo nie można ukryć” —
 * ukrycia się tu nie pyta.
 */
export function cpredChromeCarrierFits(
  kind: CpredChromeCarrierKind,
  resolved: Pick<ResolvedWeapon, 'melee' | 'hands' | 'thrown' | 'skillId'> | null | undefined,
): boolean {
  if (!resolved || resolved.hands !== 1) return false;
  if (kind === 'melee') return resolved.melee && resolved.skillId === 'melee-weapon';
  return !resolved.melee && resolved.thrown !== true;
}

/**
 * Broń z katalogu tak, jak ją widzi stół przy wierszu cyberbroni: jednoręczna
 * (Cyberwąż to „bardzo duża” broń biała, ale w gardle — nie zajmuje rąk ani
 * nie odpada przy tarczy), ukryta bez Testu i w jakości z tabeli. Inny wiersz
 * — bez zmian. Ulepszanie nakłada się **po** tym (`cpredRowWeapon`).
 */
export function cpredChromeWeaponResolved(
  resolved: ResolvedWeapon,
  row: { chromeWeapon?: string },
): ResolvedWeapon {
  // Etap 79e2: broń wniesiona zostaje sobą (jakość, gniazda, magazynek), tylko
  // jednoręczna i ukryta bez Testu, a dodatki ma na stałe.
  if (cpredChromeCarrierSpec(row.chromeWeapon)) {
    return { ...resolved, hands: 1, concealable: true, attachmentsFixed: true };
  }
  const spec = cpredChromeWeaponSpec(row.chromeWeapon);
  if (!spec) return resolved;
  const only = spec.attachmentsOnly;
  // Magazynek z tabeli wszczepu nie rośnie od bębna ani wydłużonego.
  const { magazineExtended: _extended, magazineDrum: _drum, ...base } = resolved;
  return {
    ...(spec.magazine !== undefined ? base : resolved),
    hands: 1,
    concealable: true,
    // Dodatków do wszczepu się nie przykręca (Pistolet strzałkowy jest przez to
    // bronią egzotyczną, jak mówi opis — `cpredWeaponIsExotic`). Granatnik
    // z ręki (79e2) przyjmuje tylko to, co wymienia `attachmentsOnly`.
    attachmentSlots: only ? resolved.attachmentSlots : 0,
    ...(only ? { attachmentsOnly: only } : resolved.melee ? {} : { exotic: true as const }),
    ...(spec.quality ? { quality: spec.quality } : {}),
    ...(spec.magazine !== undefined ? { magazine: spec.magazine } : {}),
  };
}

/** Wiersz wszczepu w kształcie, którego ten moduł potrzebuje. */
interface ChromePiece extends CpredUpgradeStamp {
  id: string;
  name: string;
  compendiumId?: string;
}

/** Wiersz broni w kształcie, którego ten moduł potrzebuje (strukturalnie, bez karty). */
export interface CpredChromeWeaponRowShape {
  id: string;
  name: string;
  notes: string;
  compendiumId?: string;
  upgrade?: string;
  upgradeAmmoId?: string;
  damage: string;
  ammoCurrent: number;
  ammoMax: number;
  ammoType: string;
  ammoId?: string;
  rof: string;
  jammed?: boolean;
  chromeWeapon?: string;
}

function chromeWeaponRow<W extends CpredChromeWeaponRowShape>(
  piece: ChromePiece,
  spec: CpredChromeWeaponSpec,
  old: W | undefined,
): W {
  const magazine = spec.magazine ?? 0;
  // Wszczep świeżo w ciele przychodzi załadowany, jak broń z półki.
  const ammoCurrent = old ? Math.min(Math.max(0, old.ammoCurrent), magazine) : magazine;
  const row = {
    id: cpredChromeWeaponRowId(piece.id),
    name: piece.name,
    notes: old?.notes ?? '',
    compendiumId: spec.weaponId,
    damage: spec.damage,
    ammoCurrent,
    ammoMax: magazine,
    ammoType: spec.ammoType ?? '',
    rof: String(spec.rof),
    chromeWeapon: spec.key,
    // Stempel należy do wszczepu (16.12): wyjęty i wszczepiony wraca z bronią.
    ...cpredUpgradeStampOf(piece),
    ...(old?.ammoId && magazine > 0 ? { ammoId: old.ammoId } : {}),
    ...(old?.jammed === true ? { jammed: true } : {}),
  };
  return row as W;
}

/**
 * Id, pod którym broń wniesiona wraca do listy broni, gdy jej wszczep wyszedł
 * z ciała (etap 79e2) — stałe dla tego wszczepu, więc każdy odczyt karty daje
 * to samo; zajęte przez inny wiersz dostaje dopisek.
 */
function returnedCarrierId(sourceId: string, taken: ReadonlySet<string>): string {
  let id = `${sourceId}-bron`;
  for (let n = 2; taken.has(id); n += 1) id = `${sourceId}-bron-${n}`;
  return id;
}

/**
 * Lista broni z wierszami cyberbroni zgodnymi z ciałem: każdy wszczep-broń ma
 * swój wiersz (istniejący zostaje na swoim miejscu z magazynkiem, stemplem
 * i uwagami, liczby z tabeli), wiersz po wyjętym wszczepie znika, a z rąk
 * wypada (cyberbroń stoi poza limitem rąk).
 *
 * Etap 79e2: wiersz broni wniesionej zostaje, jaki jest (to liczby tej broni);
 * nie powstaje sam, bo broń wkłada montaż (`cpredMountChromeCarrier`), a gdy
 * jej wszczepu w ciele już nie ma, **wraca do listy jako zwykła broń** — broń
 * kupiona za własne ed nie znika razem z wyjętym mechanizmem.
 */
export function cpredWithChromeWeapons<W extends CpredChromeWeaponRowShape>(data: {
  cyberware: readonly ChromePiece[];
  weapons: readonly W[];
  drawnWeaponRowIds?: string[];
}): { weapons: W[]; drawnWeaponRowIds?: string[] } {
  const wanted = new Map<string, { piece: ChromePiece; spec: CpredChromeWeaponSpec }>();
  const carriers = new Map<string, CpredChromeCarrierSpec>();
  for (const piece of data.cyberware) {
    const spec = cpredChromeWeaponSpecOf(piece);
    if (spec) wanted.set(cpredChromeWeaponRowId(piece.id), { piece, spec });
    const carrier = cpredChromeCarrierSpecOf(piece);
    if (carrier) carriers.set(cpredChromeWeaponRowId(piece.id), carrier);
  }
  if (wanted.size === 0 && !data.weapons.some((row) => cpredIsChromeWeaponRow(row))) {
    return {
      weapons: data.weapons as W[],
      ...(data.drawnWeaponRowIds ? { drawnWeaponRowIds: data.drawnWeaponRowIds } : {}),
    };
  }
  const taken = new Set(data.weapons.map((row) => row.id));
  const placed = new Set<string>();
  const weapons: W[] = [];
  for (const row of data.weapons) {
    if (!cpredIsChromeWeaponRow(row)) {
      weapons.push(row);
      continue;
    }
    if (placed.has(row.id)) continue;
    const carrier = carriers.get(row.id);
    if (carrier && cpredChromeCarrierSpec(row.chromeWeapon)) {
      placed.add(row.id);
      weapons.push({ ...row, chromeWeapon: carrier.key });
      continue;
    }
    if (cpredChromeCarrierSpec(row.chromeWeapon)) {
      // Wszczep wyszedł z ciała — broń wraca do listy jako zwykły wiersz.
      const { chromeWeapon: _key, ...weapon } = row;
      const id = returnedCarrierId(cpredChromeWeaponSourceId(row.id) ?? row.id, taken);
      taken.add(id);
      weapons.push({ ...weapon, id } as W);
      continue;
    }
    const want = wanted.get(row.id);
    if (!want) continue;
    placed.add(row.id);
    weapons.push(chromeWeaponRow(want.piece, want.spec, row));
  }
  for (const [id, want] of wanted) {
    if (!placed.has(id)) weapons.push(chromeWeaponRow<W>(want.piece, want.spec, undefined));
  }
  const hands = data.drawnWeaponRowIds?.filter((id) => !cpredIsChromeWeaponRow(id));
  return { weapons, ...(hands ? { drawnWeaponRowIds: hands } : {}) };
}

export type CpredChromeCarrierProblem =
  /** Wszczep nie niesie broni albo nie ma go w ciele. */
  | 'NOT_A_CARRIER'
  /** Wskazanej broni nie ma na liście (albo to cyberbroń, gołe ręce, broń pokładowa). */
  | 'CARRIER_WEAPON_NOT_FOUND'
  /** Broń nie pasuje do tego wszczepu (dwuręczna, rzucana, zły rodzaj). */
  | 'CARRIER_WEAPON_DOES_NOT_FIT';

/** Czy wiersz broni jest zwykłą bronią, którą da się wnieść (nie chrom, nie pięść, nie auto). */
function plainWeaponRow(row: { id: string }): boolean {
  // Gołe ręce (`bare-hands.*`) rozpoznane po przedrostku — `barehands.ts`
  // importuje chrom w czasie działania, więc stąd go nie wołamy.
  return (
    !cpredIsChromeWeaponRow(row) && !row.id.startsWith('bare-hands.') && !cpredIsMountRowId(row.id)
  );
}

/**
 * Bronie z listy, które da się wbudować we wszczep tego rodzaju — lista okna
 * Medyka i odmowa montażu. `resolve` to katalog wołającego (`cpredRowWeapon`).
 */
export function cpredChromeCarrierCandidates<W extends { id: string }>(
  weapons: readonly W[],
  kind: CpredChromeCarrierKind,
  resolve: (row: W) => ResolvedWeapon | null,
): W[] {
  return weapons.filter((row) => plainWeaponRow(row) && cpredChromeCarrierFits(kind, resolve(row)));
}

/**
 * Montaż broni wniesionej (etap 79e2): wiersz broni `weaponRowId` przechodzi
 * w wiersz `chrome:<cyberwareRowId>` ze wszystkimi liczbami, dodatkami,
 * stemplem Ulepszania i nabojami, a z rąk wypada (cyberbroń jest poza limitem).
 * Wołający woła to **po** udanym Teście montażu — przy porażce broń zostaje.
 */
export function cpredMountChromeCarrier<
  D extends {
    cyberware: readonly ChromePiece[];
    weapons: readonly W[];
    drawnWeaponRowIds?: string[];
  },
  W extends CpredChromeWeaponRowShape,
>(
  data: D,
  cyberwareRowId: string,
  weaponRowId: string,
  resolve: (row: W) => ResolvedWeapon | null,
): { ok: true; data: D } | { ok: false; error: CpredChromeCarrierProblem } {
  const piece = data.cyberware.find((row) => row.id === cyberwareRowId);
  const spec = piece ? cpredChromeCarrierSpecOf(piece) : null;
  if (!spec) return { ok: false, error: 'NOT_A_CARRIER' };
  const weapon = data.weapons.find((row) => row.id === weaponRowId);
  if (!weapon || !plainWeaponRow(weapon)) return { ok: false, error: 'CARRIER_WEAPON_NOT_FOUND' };
  if (!cpredChromeCarrierFits(spec.carries, resolve(weapon))) {
    return { ok: false, error: 'CARRIER_WEAPON_DOES_NOT_FIT' };
  }
  const id = cpredChromeWeaponRowId(cyberwareRowId);
  const mounted = { ...weapon, id, chromeWeapon: spec.key } as W;
  const weapons = [
    ...data.weapons.filter((row) => row.id !== weaponRowId && row.id !== id),
    mounted,
  ];
  const hands = data.drawnWeaponRowIds?.filter((rowId) => rowId !== weaponRowId);
  return {
    ok: true,
    data: { ...data, weapons, ...(hands ? { drawnWeaponRowIds: hands } : {}) },
  };
}

/** Lista broni bez wierszy cyberbroni — to, co jest przedmiotem. */
export function cpredWithoutChromeWeapons<W extends { id: string }>(weapons: readonly W[]): W[] {
  return weapons.filter((row) => !cpredIsChromeWeaponRow(row));
}

/** Zdanie odmowy przy obu rękach zajętych (planer, pasek, karta). */
export const CPRED_CHROME_HANDS_BUSY_REFUSAL =
  'Obie ręce zajęte — cyberbroń w ręce potrzebuje wolnej dłoni. Schowaj broń albo tarczę.';

/** Gdzie siedzi — dopisek na karcie przy nazwie wiersza. */
export const CPRED_CHROME_WEAPON_SITE_LABELS: Record<CpredChromeWeaponSite, string> = {
  arm: 'w ręce',
  leg: 'w stopie',
  mouth: 'w ustach',
  throat: 'w gardle',
  eye: 'w oku',
};
