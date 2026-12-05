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
 * Moduł nie importuje karty w czasie działania (`character.ts` importuje jego).
 */

import type { ResolvedWeapon } from './compendium.js';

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
];

const BY_KEY = new Map(CPRED_CHROME_WEAPONS.map((spec) => [spec.key, spec]));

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

/** Czy klucz cyberbroni jest znany — czytnik karty przyjmuje tylko takie. */
export function cpredIsChromeWeaponKey(value: unknown): value is string {
  return typeof value === 'string' && BY_KEY.has(value);
}

/** Czy cyberbroń tego wiersza siedzi w ręce (potrzebuje wolnej dłoni). */
export function cpredChromeWeaponNeedsHand(row: { chromeWeapon?: string }): boolean {
  return cpredChromeWeaponSpec(row.chromeWeapon)?.site === 'arm';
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
  const spec = cpredChromeWeaponSpec(row.chromeWeapon);
  if (!spec) return resolved;
  return {
    ...resolved,
    hands: 1,
    concealable: true,
    // Dodatków do wszczepu się nie przykręca (Pistolet strzałkowy jest przez to
    // bronią egzotyczną, jak mówi opis — `cpredWeaponIsExotic`).
    attachmentSlots: 0,
    ...(spec.quality ? { quality: spec.quality } : {}),
    ...(spec.magazine !== undefined ? { magazine: spec.magazine } : {}),
  };
}

/** Wiersz wszczepu w kształcie, którego ten moduł potrzebuje. */
interface ChromePiece {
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
    ...(old?.upgrade ? { upgrade: old.upgrade } : {}),
    ...(old?.ammoId && magazine > 0 ? { ammoId: old.ammoId } : {}),
    ...(old?.jammed === true ? { jammed: true } : {}),
  };
  return row as W;
}

/**
 * Lista broni z wierszami cyberbroni zgodnymi z ciałem: każdy wszczep-broń ma
 * swój wiersz (istniejący zostaje na swoim miejscu z magazynkiem, stemplem
 * i uwagami, liczby z tabeli), wiersz po wyjętym wszczepie znika, a z rąk
 * wypada (cyberbroń stoi poza limitem rąk).
 */
export function cpredWithChromeWeapons<W extends CpredChromeWeaponRowShape>(data: {
  cyberware: readonly ChromePiece[];
  weapons: readonly W[];
  drawnWeaponRowIds?: string[];
}): { weapons: W[]; drawnWeaponRowIds?: string[] } {
  const wanted = new Map<string, { piece: ChromePiece; spec: CpredChromeWeaponSpec }>();
  for (const piece of data.cyberware) {
    const spec = cpredChromeWeaponSpecOf(piece);
    if (spec) wanted.set(cpredChromeWeaponRowId(piece.id), { piece, spec });
  }
  if (wanted.size === 0 && !data.weapons.some((row) => cpredIsChromeWeaponRow(row))) {
    return {
      weapons: data.weapons as W[],
      ...(data.drawnWeaponRowIds ? { drawnWeaponRowIds: data.drawnWeaponRowIds } : {}),
    };
  }
  const placed = new Set<string>();
  const weapons: W[] = [];
  for (const row of data.weapons) {
    if (!cpredIsChromeWeaponRow(row)) {
      weapons.push(row);
      continue;
    }
    const want = wanted.get(row.id);
    if (!want || placed.has(row.id)) continue;
    placed.add(row.id);
    weapons.push(chromeWeaponRow(want.piece, want.spec, row));
  }
  for (const [id, want] of wanted) {
    if (!placed.has(id)) weapons.push(chromeWeaponRow<W>(want.piece, want.spec, undefined));
  }
  const hands = data.drawnWeaponRowIds?.filter((id) => !cpredIsChromeWeaponRow(id));
  return { weapons, ...(hands ? { drawnWeaponRowIds: hands } : {}) };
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
