/**
 * Poradnik cyborgizacji (etap 81, zlecenie MG z 10.12.2026).
 *
 * Okno „?” na górnym pasku tłumaczy, jak działa chrom, i najważniejsze —
 * **które wszczepy są podstawami**, bez których opcji nie ma gdzie wszczepić.
 * Przy każdej podstawie stoi stan wybranej postaci (wszczepiona / leży
 * w Wyposażeniu / brak) i odsyłacz do jej wpisu w Kompendium.
 *
 * Moduł liczy tylko stan do pokazania — zasad nie zmienia. Ile gniazd ma
 * podstawa i do czego pasuje opcja, mówią te same pola co przy montażu
 * (`cyberware.ts`), więc poradnik i Medyk nie rozjadą się.
 *
 * Wpisy podstaw szuka się **po polach** (rodzina, `foundation`, `limb`), nigdy
 * po id ani nazwie: kampania z własnym Kompendium też je znajdzie, a bez
 * Kompendium poradnik dalej opisuje podstawy nazwami zastępczymi.
 */

import type { CompendiumEntry, CyberwareEntry } from './compendium.js';
import {
  CYBERWARE_INSTALL_DV,
  CYBERWARE_POOL_LIMIT,
  CYBERWARE_POOL_TYPES,
  cyberwarePlacedSlot,
  cyberwareSlotFamily,
  type CyberwareBodySlot,
  type CyberwareInstall,
  type CyberwareInstallation,
  type CyberwareType,
} from './cyberware.js';
import type { CpredCyberwareIcon } from './cyberwareicons.js';

/** Pięć podstaw w kolejności od głowy do stóp — numery pinezek na sylwetce. */
export const CPRED_CHROME_FOUNDATION_SPOTS = ['neural', 'eye', 'audio', 'arm', 'leg'] as const;
export type CpredChromeFoundationSpot = (typeof CPRED_CHROME_FOUNDATION_SPOTS)[number];

export interface CpredChromeFoundationSpec {
  spot: CpredChromeFoundationSpot;
  type: CyberwareType;
  /** Tylko kończyny: ręka czy noga. */
  limb?: 'arm' | 'leg';
  /** Pudełka sylwetki, w których ta podstawa może stać (oko — dwa). */
  boxes: readonly CyberwareBodySlot[];
  /** Nazwa, gdy w Kompendium nie ma wpisu. */
  fallbackName: string;
  icon: CpredCyberwareIcon;
  /** Krótko: co daje i co się w nią wkłada — tekst własny, nie z podręcznika. */
  blurb: string;
}

export const CPRED_CHROME_FOUNDATIONS: readonly CpredChromeFoundationSpec[] = [
  {
    spot: 'neural',
    type: 'neuralware',
    boxes: ['neural'],
    fallbackName: 'Sprzęg neuralny',
    icon: 'cw-neural',
    blurb:
      'Okablowanie układu nerwowego. Bez niego nie ma Gniazda czipów, Złączy interfejsu (netrunning), przyspieszenia odruchów ani żadnej innej Cybersynapsy.',
  },
  {
    spot: 'eye',
    type: 'cyberoptics',
    boxes: ['eyeRight', 'eyeLeft'],
    fallbackName: 'Cyberoko',
    icon: 'cw-eye',
    blurb:
      'Sztuczne oko. Opcje optyczne (noktowizja, przybliżenie, wyświetlacz) siedzą w jego gniazdach; część z nich działa tylko w parze oczu.',
  },
  {
    spot: 'audio',
    type: 'cyberaudio',
    boxes: ['cyberaudio'],
    fallbackName: 'Zestaw cyberaudio',
    icon: 'cw-ear',
    blurb:
      'Wspólna obudowa dla wszystkiego, co słyszy i nadaje: radio, wykrywacze, wzmacniacz słuchu.',
  },
  {
    spot: 'arm',
    type: 'cyberlimb',
    limb: 'arm',
    boxes: ['armRight', 'armLeft'],
    fallbackName: 'Cyberręka',
    icon: 'cw-arm',
    blurb:
      'Ręka zamiast ręki. Mieści wysuwaną broń, ostrza, dłonie specjalne, skanery i cyberdek. Pojedyncza dłoń albo ostrze wejdzie też do zwykłej ręki — ale tylko jedna rzecz.',
  },
  {
    spot: 'leg',
    type: 'cyberlimb',
    limb: 'leg',
    boxes: ['legRight', 'legLeft'],
    fallbackName: 'Cybernoga',
    icon: 'cw-leg',
    blurb:
      'Noga zamiast nogi. Dopalacz skoku, rolki i stopy specjalne; większość z nich działa dopiero w parze cybernóg.',
  },
];

export const CPRED_CHROME_FOUNDATION_BY_SPOT: Readonly<
  Record<CpredChromeFoundationSpot, CpredChromeFoundationSpec>
> = Object.fromEntries(CPRED_CHROME_FOUNDATIONS.map((spec) => [spec.spot, spec])) as Record<
  CpredChromeFoundationSpot,
  CpredChromeFoundationSpec
>;

/** Wpis Kompendium, do którego poradnik odsyła. */
export interface CpredChromeGuideLink {
  entryId: string;
  name: string;
  /** Opcję wolno wszczepić w zwykłą rękę albo nogę (jedną). */
  bioLimb?: boolean;
}

export interface CpredChromeFoundationStatus {
  spec: CpredChromeFoundationSpec;
  /** Wpis podstawy w Kompendium kampanii; `null` — nie ma (np. bez danych). */
  entry: (CpredChromeGuideLink & { slots?: number; install?: CyberwareInstall }) | null;
  /** PT Testu montażu z wpisu (Galeria 13, Klinika 15, Szpital 17). */
  installDv: number | null;
  /** Ile sztuk tej podstawy siedzi w ciele (najwyżej tyle, ile pudełek). */
  installed: number;
  /** Pudełka z podstawą — także nieprzypisane sztuki dostają pierwsze wolne. */
  installedBoxes: CyberwareBodySlot[];
  /** Czyste sztuki w Wyposażeniu, gotowe do montażu u Medyka. */
  inGear: number;
  /** Brudne sztuki (wycięte w terenie) — najpierw Oczyszczenie u Medyka. */
  dirtyInGear: number;
  /** Opcje z Kompendium, które w tej podstawie siedzą — w kolejności Kompendium. */
  options: CpredChromeGuideLink[];
}

/** Wiersz Wyposażenia w kształcie, który czyta poradnik. */
export interface CpredChromeGuideGearRow {
  compendiumId?: string;
  qty: number;
  ammo?: unknown;
  dirty?: boolean;
}

function isCyberwareEntry(entry: CompendiumEntry): entry is CyberwareEntry {
  return entry.category === 'cyberware';
}

const ARM_BOXES: readonly CyberwareBodySlot[] = ['armRight', 'armLeft'];
const LEG_BOXES: readonly CyberwareBodySlot[] = ['legRight', 'legLeft'];

/** Ręka czy noga wiersza: z `limb`, a w starszych wierszach — z pudełka. */
function limbOf(row: CyberwareInstallation): 'arm' | 'leg' | null {
  if (row.limb === 'arm' || row.limb === 'leg') return row.limb;
  const box = row.bodySlot ?? null;
  if (box && ARM_BOXES.includes(box)) return 'arm';
  if (box && LEG_BOXES.includes(box)) return 'leg';
  return null;
}

/** Czy wpis albo wiersz jest tą podstawą. */
function isFoundationOf(
  spec: CpredChromeFoundationSpec,
  row: Pick<CyberwareInstallation, 'type' | 'foundation' | 'limb' | 'bodySlot'>,
): boolean {
  if (row.foundation !== true || row.type !== spec.type) return false;
  return spec.limb === undefined || limbOf(row) === spec.limb;
}

/** Czy opcja siedzi w gniazdach tej podstawy (albo w Gnieździe czipów za Sprzęgiem). */
function isOptionOf(spec: CpredChromeFoundationSpec, entry: CyberwareEntry): boolean {
  if (entry.foundation === true) return false;
  if (cyberwareSlotFamily(entry) !== spec.type) return false;
  if (spec.limb === undefined) return true;
  const limb = entry.limb ?? 'any';
  return limb === 'any' || limb === spec.limb;
}

/**
 * Stan pięciu podstaw dla jednej postaci. Bez postaci (`installed` i `gear`
 * puste) zostają same wpisy i opcje — poradnik MG bez wybranej karty.
 */
export function cpredChromeFoundationGuide(
  installed: readonly CyberwareInstallation[],
  gear: readonly CpredChromeGuideGearRow[],
  catalog: readonly CompendiumEntry[],
): CpredChromeFoundationStatus[] {
  const chrome = catalog.filter(isCyberwareEntry);
  return CPRED_CHROME_FOUNDATIONS.map((spec) => {
    const foundationEntries = chrome.filter((entry) => isFoundationOf(spec, entry));
    const first = foundationEntries[0];
    const foundationIds = new Set(foundationEntries.map((entry) => entry.id));

    const rows = installed.filter((row) => isFoundationOf(spec, row));
    const boxes = new Set<CyberwareBodySlot>();
    let unplaced = 0;
    for (const row of rows) {
      const box = cyberwarePlacedSlot(row);
      if (box && spec.boxes.includes(box) && !boxes.has(box)) boxes.add(box);
      else unplaced += 1;
    }
    // Sztuka bez wybranego pudełka (stary wiersz, oko „bez miejsca”) dostaje
    // pierwsze wolne — rysunek ma pokazać, ile jest, a nie gdzie dokładnie.
    for (const box of spec.boxes) {
      if (unplaced === 0) break;
      if (boxes.has(box)) continue;
      boxes.add(box);
      unplaced -= 1;
    }
    const installedBoxes = spec.boxes.filter((box) => boxes.has(box));

    let inGear = 0;
    let dirtyInGear = 0;
    for (const row of gear) {
      if (!row.compendiumId || row.ammo || !foundationIds.has(row.compendiumId)) continue;
      const qty = Math.max(0, Math.floor(row.qty));
      if (row.dirty) dirtyInGear += qty;
      else inGear += qty;
    }

    const install = first?.install;
    return {
      spec,
      entry: first
        ? {
            entryId: first.id,
            name: first.name,
            ...(first.slots !== undefined ? { slots: first.slots } : {}),
            ...(install ? { install } : {}),
          }
        : null,
      installDv: install ? CYBERWARE_INSTALL_DV[install] : null,
      installed: installedBoxes.length,
      installedBoxes,
      inGear,
      dirtyInGear,
      options: chrome
        .filter((entry) => isOptionOf(spec, entry))
        .map((entry) => ({
          entryId: entry.id,
          name: entry.name,
          ...(entry.bioLimb ? { bioLimb: true } : {}),
        })),
    };
  });
}

/** Rodzina bez podstawy: ile już siedzi z limitu. */
export interface CpredChromePoolStatus {
  type: CyberwareType;
  used: number;
  limit: number;
}

/** Cybermoda, wewnętrzne i zewnętrzne — bez podstawy, ale każda najwyżej po 7. */
export function cpredChromePoolGuide(
  installed: readonly CyberwareInstallation[],
): CpredChromePoolStatus[] {
  return CYBERWARE_POOL_TYPES.map((type) => ({
    type,
    used: installed.filter((row) => cyberwareSlotFamily(row) === type).length,
    limit: CYBERWARE_POOL_LIMIT,
  }));
}
