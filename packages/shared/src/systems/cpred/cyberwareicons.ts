/**
 * Ikony cyborgizacji po funkcji (etap 76a).
 *
 * Nazwy **grup**, nie wpisów: Pazury, Rosomaki i Szatkownica rysują się tym
 * samym ostrzem, bo pytanie „co to robi" ma przy sylwetce jedną odpowiedź.
 * Pliki są klienta (`public/icons/hud/`, rysowane maską przez `HudIcon`), a ich
 * wybór i przydział 96 wpisów robi etap 76b.
 *
 * Konkretną grupę wpisowi daje pole `icon` — z pliku `cyberware-icons.json`
 * (poza gitem, jak `weapon-icons.json`) albo z edytora Kompendium MG. Bez niego
 * ikona wynika **z pól wpisu, nigdy z nazwy ani id** (zasada z `itemicons.ts`):
 * podstawa ma ikonę swojej części ciała, czip — czipu, a reszta — swojej rodziny.
 *
 * Moduł bez importów wartości (tylko typy), jak `weaponicons.ts`: waliduje go
 * `compendium.ts`, a czyta karta i lista Kompendium.
 */

import type { CyberwareInstallation, CyberwareType } from './cyberware.js';

export const CPRED_CYBERWARE_ICONS = [
  'cw-neural',
  'cw-chip',
  'cw-reflex',
  'cw-interface',
  'cw-recorder',
  'cw-eye',
  'cw-scope',
  'cw-night',
  'cw-thermal',
  'cw-display',
  'cw-flare',
  'cw-ear',
  'cw-radio',
  'cw-detector',
  'cw-arm',
  'cw-hand',
  'cw-blade',
  'cw-gun',
  'cw-fist',
  'cw-shield',
  'cw-leg',
  'cw-skin',
  'cw-pocket',
  'cw-organ',
  'cw-muscle',
  'cw-fashion',
  'cw-medscan',
  'cw-deck',
  'cw-frame',
] as const;

export type CpredCyberwareIcon = (typeof CPRED_CYBERWARE_ICONS)[number];

/** Polskie nazwy grup — do wyboru „Ikona" w edytorze Kompendium MG. */
export const CPRED_CYBERWARE_ICON_LABELS: Readonly<Record<CpredCyberwareIcon, string>> = {
  'cw-neural': 'Sprzęg neuralny',
  'cw-chip': 'Czip, Gniazdo czipów',
  'cw-reflex': 'Przyspieszenie odruchów',
  'cw-interface': 'Złącza, uchwyt',
  'cw-recorder': 'Rejestrator, kamera',
  'cw-eye': 'Cyberoko',
  'cw-scope': 'Celownik, teleskop',
  'cw-night': 'Widzenie w ciemności',
  'cw-thermal': 'Termowizja',
  'cw-display': 'Wyświetlacz, obraz',
  'cw-flare': 'Ochrona przed oślepieniem',
  'cw-ear': 'Cyberaudio, słuch',
  'cw-radio': 'Łączność',
  'cw-detector': 'Wykrywacz, analizator',
  'cw-arm': 'Cyberręka',
  'cw-hand': 'Dłoń, mocowanie',
  'cw-blade': 'Ostrze',
  'cw-gun': 'Broń dystansowa',
  'cw-fist': 'Pięść',
  'cw-shield': 'Tarcza, osłona',
  'cw-leg': 'Cybernoga, stopa',
  'cw-skin': 'Skóra, pokrycie',
  'cw-pocket': 'Schowek pod skórą',
  'cw-organ': 'Narząd, filtr',
  'cw-muscle': 'Mięśnie, ramownica',
  'cw-fashion': 'Cybermoda',
  'cw-medscan': 'Skaner',
  'cw-deck': 'Cyberdek',
  'cw-frame': 'Borgizacja, stelaż',
};

export function isCpredCyberwareIcon(value: unknown): value is CpredCyberwareIcon {
  return typeof value === 'string' && (CPRED_CYBERWARE_ICONS as readonly string[]).includes(value);
}

/** Podstawa rodziny — ikona części ciała, którą tworzy. */
const FOUNDATION_ICONS: Partial<Record<CyberwareType, CpredCyberwareIcon>> = {
  neuralware: 'cw-neural',
  cyberoptics: 'cw-eye',
  cyberaudio: 'cw-ear',
  cyberlimb: 'cw-arm',
};

/** Opcja bez przydziału — ikona rodziny, w której gniazdach siedzi. */
const FAMILY_ICONS: Record<CyberwareType, CpredCyberwareIcon> = {
  fashionware: 'cw-fashion',
  neuralware: 'cw-neural',
  cyberoptics: 'cw-eye',
  cyberaudio: 'cw-ear',
  internal: 'cw-organ',
  external: 'cw-pocket',
  cyberlimb: 'cw-hand',
  borgware: 'cw-frame',
};

/** Co wiadomo o wpisie albo wierszu bez kompendium. */
export type CpredCyberwareIconSource = Pick<
  CyberwareInstallation,
  'type' | 'foundation' | 'limb' | 'chip' | 'chipSockets' | 'slotFamily'
> & { icon?: string };

/**
 * Ikona wpisu albo wiersza cyborgizacji: własne `icon`, a bez niego — z pól.
 * Wiersz karty podaje tu najpierw swój wpis kompendium (`cpredCyberwareRowIcon`),
 * bo to on niesie przydział z pliku i z edytora MG.
 */
export function cpredCyberwareIcon(source: CpredCyberwareIconSource): CpredCyberwareIcon {
  if (isCpredCyberwareIcon(source.icon)) return source.icon;
  if (source.chip === true || (source.chipSockets ?? 0) > 0) return 'cw-chip';
  const leg = source.limb === 'leg';
  if (source.foundation === true && source.type) {
    if (source.type === 'cyberlimb') return leg ? 'cw-leg' : 'cw-arm';
    return FOUNDATION_ICONS[source.type] ?? FAMILY_ICONS[source.type];
  }
  // Uchwyt podskórny: stoi wśród kończyn, a pracuje przez Sprzęg.
  if (source.slotFamily === 'neuralware' && source.type !== 'neuralware') return 'cw-interface';
  if (source.type === 'cyberlimb' && leg) return 'cw-leg';
  return source.type ? FAMILY_ICONS[source.type] : 'cw-organ';
}

/**
 * Ikona wiersza karty: wpis kompendium wygrywa (przydział MG), wiersz bez
 * wpisu — albo z wpisem, którego kampania już nie zna — rysuje się z pól.
 */
export function cpredCyberwareRowIcon(
  row: CpredCyberwareIconSource & { compendiumId?: string | undefined },
  lookup: (entryId: string) => CpredCyberwareIconSource | undefined,
): CpredCyberwareIcon {
  const entry = row.compendiumId ? lookup(row.compendiumId) : undefined;
  return cpredCyberwareIcon(entry ?? row);
}
