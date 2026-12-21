/**
 * Miniatura rodzaju przedmiotu na listach (24.09.2026).
 *
 * Kompendium, półka kreatora, karta postaci, okno wymiany i łupu rysują przy
 * nazwie sylwetkę **rodzaju** — nie konkretnego modelu. Rodzaj broni to jej typ
 * (ta sama sylwetka, co na pasku broni w panelu postaci, bo pytanie „co to za
 * broń" ma w całym VTT jedną odpowiedź), amunicji — kształt naboju, dodatku —
 * to, co dodatek robi, pancerza — czy to kurtka, czy tarcza.
 *
 * Rodzaj czyta się z pól, które maszyna i tak rozumie (`patterns`, `magazine`,
 * `secondary`, `locations`), a nigdy z nazwy ani z id wpisu: id prawdziwego
 * katalogu nie mogą stać w repozytorium, a nazwę wystarczy przetłumaczyć, żeby
 * miniatura zniknęła.
 *
 * Moduł mówi **nazwy** sylwetek, pliki są klienta (`public/icons/hud/`).
 */

import type { CpredAmmoPattern } from './ammo.js';
import { cpredBareHandsIcon } from './barehands.js';
import { attachmentSights, type CpredAttachmentEffect } from './attachments.js';
import type { CompendiumEntry, CompendiumRegistry, WeaponEntry } from './compendium.js';
import { resolveWeapon } from './compendium.js';
import { cpredWeaponIcon, cpredWeaponTypeIcon, cpredWeaponTypeRank } from './hotbar.js';
import type { CpredItemList } from './inventory.js';
import { armorFitsHeadAndBody, type ArmorLocation } from './locations.js';
import { CPRED_WEAPON_ICONS, isCpredWeaponIcon, type CpredWeaponIcon } from './weaponicons.js';
import { cpredIsCasingRow } from './casing.js';
import { cpredIsChromePlatingRow } from './chromeplating.js';
import {
  CPRED_CYBERWARE_ICONS,
  cpredCyberwareIcon,
  isCpredCyberwareIcon,
  type CpredCyberwareIcon,
} from './cyberwareicons.js';

/** Sylwetki spoza broni — amunicja, dodatki, pancerz. */
export const CPRED_GEAR_ICONS = [
  'bullets',
  'shells',
  'arrows',
  'rockets',
  'ammo-box',
  'ammo',
  'bayonet',
  'night-vision',
  'thermal-vision',
  'smartlink',
  'scope',
  'attachment',
  'armor',
  'armor-head',
  'armor-light',
  'armor-medium',
  'armor-heavy',
  'shield',
  'casing',
] as const;

/**
 * Miniatura na liście. Cyborgizacje (etap 76b) rysują się grupą po funkcji —
 * tą samą ikoną, którą wszczep ma w oknie sylwetki na karcie postaci.
 */
export type CpredItemIcon =
  CpredWeaponIcon | (typeof CPRED_GEAR_ICONS)[number] | CpredCyberwareIcon;

/** Wszystkie miniatury, jakie lista może narysować — test pilnuje plików. */
export const CPRED_ITEM_ICONS: readonly CpredItemIcon[] = [
  ...CPRED_WEAPON_ICONS,
  ...CPRED_GEAR_ICONS,
  ...CPRED_CYBERWARE_ICONS,
];

/** Kształt naboju → sylwetka; granat jest tym samym granatem, co broń rzucana. */
const AMMO_PATTERN_ICONS: Readonly<Record<CpredAmmoPattern, CpredItemIcon>> = {
  bullet: 'bullets',
  shell: 'shells',
  arrow: 'arrows',
  grenade: 'grenade',
  rocket: 'rockets',
};

/**
 * Amunicja: kształt, w jakim ją robią.
 *
 * Nabój robiony w kilku kształtach („zwykła" to kule, śrut i strzały naraz)
 * dostaje skrzynkę amunicji, a nie pierwszy z brzegu kształt — kula przy
 * przeciwpancernej kazałaby granatnikowi szukać gdzie indziej. Które kształty,
 * mówi i tak wiersz listy.
 */
export function cpredAmmoIcon(patterns: readonly CpredAmmoPattern[]): CpredItemIcon {
  const unique = [...new Set(patterns)];
  return unique.length === 1 ? AMMO_PATTERN_ICONS[unique[0]!] : 'ammo-box';
}

/**
 * Dodatek: to, co robi z bronią.
 *
 * Doczepiona broń rysuje się sylwetką tej broni (podwieszany granatnik jest
 * granatnikiem), a doczepione ostrze — bagnetem, bo nóż przy karabinie czyta
 * się jako „nóż do kupienia", nie jako dodatek.
 */
export function cpredAttachmentIcon(attachment: CpredAttachmentEffect): CpredItemIcon {
  if (attachment.secondary) {
    const icon = cpredWeaponTypeIcon(attachment.secondary.weaponTypeId);
    if (icon === 'knife' || icon === 'sword' || icon === 'broadsword') return 'bayonet';
    return icon ?? 'attachment';
  }
  if (attachment.magazine) return 'ammo';
  const sight = attachmentSights([attachment])[0];
  if (sight) return sight === 'night' ? 'night-vision' : 'thermal-vision';
  if (attachment.requiresCyberware?.length) return 'smartlink';
  if (attachment.rangedBonus) return 'scope';
  return 'attachment';
}

/**
 * Od jakiego OB sztuka na głowę i korpus zmienia sylwetkę (21.12.2026, MG):
 * bluza z kapturem → kurtka z płytami i hełmem → pełny pancerz.
 */
const ARMOR_MEDIUM_MIN_SP = 11;
const ARMOR_HEAVY_MIN_SP = 15;

/**
 * Pancerz: tarcza, sztuka na głowę i korpus albo reszta.
 *
 * Sztuka, która chroni głowę i korpus jednym zakupem (24.11.2026, zasada domowa
 * MG) — wpis pasujący na obie lokacje albo wiersz karty z `coversHead` — ma
 * zawsze osłoniętą głowę, a jedną z trzech sylwetek wybiera OB, więc własny
 * wpis MG dostaje ją bez wskazywania. Bez OB (rzut oka na figurę, który liczb
 * nie zdradza) zostaje neutralna kamizelka.
 */
export function cpredArmorIcon(
  locations: ArmorLocation | readonly ArmorLocation[] | undefined,
  coversHead = false,
  sp?: number,
): CpredItemIcon {
  const list = typeof locations === 'string' ? [locations] : (locations ?? []);
  if (list.length > 0 && list.every((location) => location === 'shield')) return 'shield';
  if (coversHead || (typeof locations !== 'string' && armorFitsHeadAndBody(list))) {
    if (sp === undefined) return 'armor';
    if (sp >= ARMOR_HEAVY_MIN_SP) return 'armor-heavy';
    return sp >= ARMOR_MEDIUM_MIN_SP ? 'armor-medium' : 'armor-light';
  }
  // Sam hełm albo kurtka, którą MG przeniósł na głowę.
  if (list.length > 0 && list.every((location) => location === 'head')) return 'armor-head';
  return 'armor';
}

/** Miniatura wpisu kompendium; `null` dla kategorii, które jej nie mają. */
export function cpredEntryIcon(
  entry: CompendiumEntry,
  registry: Pick<CompendiumRegistry, 'weaponTypeById'>,
): CpredItemIcon | null {
  switch (entry.category) {
    case 'weapon':
      return cpredWeaponIcon(resolveWeapon(entry, registry));
    case 'ammo':
      return cpredAmmoIcon(entry.patterns);
    case 'attachment':
      return cpredAttachmentIcon(entry);
    case 'armor':
      return cpredArmorIcon(entry.locations, false, entry.sp);
    case 'cyberware':
      // Etap 76b: przydział z `cyberware-icons.json` albo z edytora MG, bez niego — z pól.
      return cpredCyberwareIcon(entry);
    default:
      return null;
  }
}

/** Co o wierszu ekwipunku wiadomo bez całej karty — wiersz albo jego widok. */
export interface CpredItemIconSource {
  compendiumId?: string | undefined;
  /**
   * Gdzie siedzi wiersz pancerza. Od 24.11.2026 miniatura pancerza idzie za
   * wierszem, a nie za wpisem: kurtka przeniesiona przez MG na samą głowę
   * nie ma już kaptura.
   */
  armorLocation?: ArmorLocation | undefined;
  /** Kurtka z kapturem na karcie (`CpredArmorRow.coversHead`). */
  coversHead?: true | undefined;
  /** Pełne OB sztuki — wybiera sylwetkę pancerza na głowę i korpus (21.12.2026). */
  sp?: number | undefined;
  /**
   * Etap 46c: pudełko amunicji rysuje kształt **swojego** naboju — wpis
   * „Amunicja zwykła” pasuje do kul, śrutu i strzał, a pudełko ma jedno.
   */
  ammo?: { pattern: CpredAmmoPattern } | undefined;
  /** Id wiersza — obudowa maszyny (26.11, `casing.ts`) ma własną sylwetkę. */
  id?: string | undefined;
}

/**
 * Miniatura wiersza ekwipunku — na karcie, w wymianie, w łupie.
 *
 * Wiersz z wpisem idzie za wpisem, więc zakupiony pistolet ma na karcie tę
 * samą sylwetkę, co w sklepie. Broń wpisana ręcznie dostaje to samo, co na
 * pasku broni (`cpredWeaponIcon(null)`), pancerz — z miejsca, które chroni,
 * a zwykły sprzęt bez wpisu broni, amunicji ani dodatku — nic.
 */
export function cpredItemRowIcon(
  list: CpredItemList,
  row: CpredItemIconSource,
  lookup: (entryId: string) => CompendiumEntry | undefined,
  registry: Pick<CompendiumRegistry, 'weaponTypeById'>,
): CpredItemIcon | null {
  if (list === 'gear' && row.ammo) return cpredAmmoIcon([row.ammo.pattern]);
  if (list === 'armor' && row.id !== undefined && cpredIsCasingRow(row.id)) return 'casing';
  if (list === 'armor' && row.armorLocation) {
    // Płyty pod skórą to nie hełm — obie lokacje zostają przy kamizelce.
    if (
      row.id !== undefined &&
      cpredIsChromePlatingRow({ id: row.id, location: row.armorLocation })
    ) {
      return 'armor';
    }
    // OB z wpisu przed OB wiersza: Ulepszanie (+1 OB) nie zmienia kurtki w zbroję.
    const piece = row.compendiumId ? lookup(row.compendiumId) : undefined;
    const sp = piece?.category === 'armor' ? piece.sp : row.sp;
    return cpredArmorIcon(row.armorLocation, row.coversHead === true, sp);
  }
  const entry = row.compendiumId ? lookup(row.compendiumId) : undefined;
  const byEntry = entry ? cpredEntryIcon(entry, registry) : null;
  if (byEntry) return byEntry;
  if (list === 'weapons') return cpredBareHandsIcon(row.compendiumId) ?? cpredWeaponIcon(null);
  if (list === 'armor') return cpredArmorIcon(row.armorLocation);
  return null;
}

/**
 * Kolejność broni na liście: typ (pistolety → karabiny → ciężka → biała),
 * w obrębie typu nazwa. Sortuje kopię.
 */
export function cpredSortWeapons<T extends Pick<WeaponEntry, 'name' | 'weaponTypeId'>>(
  weapons: readonly T[],
): T[] {
  const collator = new Intl.Collator('pl');
  return [...weapons].sort(
    (a, b) =>
      cpredWeaponTypeRank(a.weaponTypeId) - cpredWeaponTypeRank(b.weaponTypeId) ||
      collator.compare(a.name, b.name),
  );
}

/**
 * `weapon-icons.json` (24.09.2026) — modele, którym sylwetka typu kłamie.
 *
 * Rewolwery w podręczniku są średnimi i ciężkimi pistoletami, więc „rewolwer"
 * nie wynika z żadnego pola i musi zostać komuś powiedziany. Plik działa jak
 * `shop-tiers.json`: publiczna próbka nazywa wymyślone wpisy, prywatny — broń
 * grupy i wygrywa po id; nieznana miniatura jest odrzucana i zgłaszana.
 */
export function parseWeaponIcons(raw: unknown): {
  icons: Record<string, CpredWeaponIcon>;
  issues: string[];
} {
  const icons: Record<string, CpredWeaponIcon> = {};
  const issues: string[] = [];
  const table = (raw as { icons?: unknown } | null)?.icons;
  if (typeof table !== 'object' || table === null) {
    return { icons, issues: ['Brak obiektu „icons".'] };
  }
  for (const [id, icon] of Object.entries(table as Record<string, unknown>)) {
    if (isCpredWeaponIcon(icon)) icons[id] = icon;
    else issues.push(`icons.${id}: nieznana miniatura „${String(icon)}".`);
  }
  return { icons, issues };
}

/**
 * Zapisuje miniatury z pliku na wpisy broni jako ich własne `icon` — tak jak
 * `withShopTiers` zapisuje poziomy, żeby każda lista czytała jedno pole.
 * Id, którego katalog nie zna, albo wpis, który nie jest bronią, przepada.
 */
export function withWeaponIcons(
  registry: CompendiumRegistry,
  icons: Readonly<Record<string, CpredWeaponIcon>>,
): CompendiumRegistry {
  if (Object.keys(icons).length === 0) return registry;
  const entries = registry.entries.map((entry) => {
    const icon = icons[entry.id];
    return icon === undefined || entry.category !== 'weapon' ? entry : { ...entry, icon };
  });
  return { ...registry, entries, entryById: new Map(entries.map((entry) => [entry.id, entry])) };
}

/**
 * `cyberware-icons.json` (etap 76a) — przydział wpisów cyborgizacji do grup
 * ikon (`CPRED_CYBERWARE_ICONS`). Działa jak `weapon-icons.json`: publiczna
 * próbka nazywa wymyślone wpisy, prywatny plik grupy wygrywa po id, a nieznana
 * grupa jest odrzucana i zgłaszana.
 */
export function parseCyberwareIcons(raw: unknown): {
  icons: Record<string, CpredCyberwareIcon>;
  issues: string[];
} {
  const icons: Record<string, CpredCyberwareIcon> = {};
  const issues: string[] = [];
  const table = (raw as { icons?: unknown } | null)?.icons;
  if (typeof table !== 'object' || table === null) {
    return { icons, issues: ['Brak obiektu „icons".'] };
  }
  for (const [id, icon] of Object.entries(table as Record<string, unknown>)) {
    if (isCpredCyberwareIcon(icon)) icons[id] = icon;
    else issues.push(`icons.${id}: nieznana ikona cyborgizacji „${String(icon)}".`);
  }
  return { icons, issues };
}

/**
 * Zapisuje ikony z pliku na wpisy cyborgizacji jako ich własne `icon`.
 * Wpis, który ma już `icon` (z pliku danych), też dostaje przydział z pliku
 * ikon — plik ikon jest od tego, żeby go poprawiać. Wpisy MG z bazy kampanii
 * przychodzą później i wygrywają (edytor Kompendium).
 */
export function withCyberwareIcons(
  registry: CompendiumRegistry,
  icons: Readonly<Record<string, CpredCyberwareIcon>>,
): CompendiumRegistry {
  if (Object.keys(icons).length === 0) return registry;
  const entries = registry.entries.map((entry) => {
    const icon = icons[entry.id];
    return icon === undefined || entry.category !== 'cyberware' ? entry : { ...entry, icon };
  });
  return { ...registry, entries, entryById: new Map(entries.map((entry) => [entry.id, entry])) };
}
