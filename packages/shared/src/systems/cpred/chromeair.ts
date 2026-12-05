/**
 * Chrom przeciw gazowi i hukbłyskowi (etap 79h1, G12; bramka MG z 04.12).
 *
 * Amunicja bez obrażeń (etap 16h) zmusza każdego, kogo dosięgnie, do Testu.
 * Ten moduł mówi, **czego ten Test w ogóle nie dotyczy** u danej karty:
 *
 * 1. **Gaz** — łzawiący, usypiający, biotoksyna i trucizna, ale tylko
 *    z granatu (chmura), nie ze strzały (pocisk wstrzykuje; decyzja MG
 *    z 04.12). Filtry nosowe i Niezależny zapas powietrza (`cleanAir`) — Test
 *    pominięty. Gaz łzawiący działa wyłącznie na oczy biologiczne (FAQ), więc
 *    dwoje cyberoczu zdejmuje mu Uraz oka, a bez niego porażka nic nie kosztuje.
 * 2. **Hukbłysk** — Przeciwoślepiacz (w parze oczu) zdejmuje Uraz oka,
 *    Wygłuszacz Uraz ucha. Oba naraz — Test pominięty.
 *
 * Co jest „gazem”, mówi pole wpisu `check.inhaled` albo — dla katalogu
 * podręcznika, którego `ammo.json` żyje poza repozytorium — lista id niżej.
 *
 * Moduł nie importuje karty: dostaje strukturalne wiersze jak `chromestats.ts`.
 */

import type { CpredAmmoCheck } from './ammo.js';
import {
  cpredChromeCleanAir,
  cpredChromeFlashProof,
  normalizeChromeName,
  type CpredChromeSheet,
} from './chromestats.js';

/** Uraz oka i Uraz ucha z tabeli Ran Krytycznych głowy (id katalogu). */
export const CPRED_EYE_INJURY_ID = 'injury.head-uraz-oka';
export const CPRED_EAR_INJURY_ID = 'injury.head-uraz-ucha';

/**
 * Amunicja podręcznika, która z granatu jest gazem (s. 345–347). Wpis spoza
 * tej listy (własny MG, próbka testów) mówi to sam polem `check.inhaled`.
 */
export const CPRED_GAS_AMMO_IDS: readonly string[] = [
  'ammo.tear-gas',
  'ammo.sleep',
  'ammo.biotoxin',
  'ammo.poison',
];

/** Amunicja oczami tego modułu. */
export interface CpredGuardAmmo {
  id: string;
  check?: Pick<CpredAmmoCheck, 'failure' | 'inhaled'>;
}

/**
 * Czy ta amunicja dotarła jako gaz — wpis gazowy **i** chmura granatu
 * (`viaArea`). Strzała z biotoksyną to zastrzyk, nie chmura.
 */
export function cpredAmmoIsGas(ammo: CpredGuardAmmo, viaArea: boolean): boolean {
  if (!viaArea || !ammo.check) return false;
  return ammo.check.inhaled === true || CPRED_GAS_AMMO_IDS.includes(ammo.id);
}

const CYBEREYE_ID = 'cyberware.cyberoko';
const CYBEREYE_NAME = normalizeChromeName('Cyberoko');

/**
 * Oba oczy to cyberoczy — także wyłączone EMP, bo i tak nie są biologiczne.
 * Sztuka bez miejsca uzupełnia brakującą stronę, jak przy parach (79f).
 */
export function cpredTwoCyberEyes(sheet: Pick<CpredChromeSheet, 'cyberware'>): boolean {
  let lefts = 0;
  let rights = 0;
  let loose = 0;
  for (const row of sheet.cyberware ?? []) {
    const isEye =
      row.compendiumId === CYBEREYE_ID ||
      (row.compendiumId === undefined && normalizeChromeName(row.name) === CYBEREYE_NAME);
    if (!isEye) continue;
    if (row.bodySlot === 'eyeLeft') lefts += 1;
    else if (row.bodySlot === 'eyeRight') rights += 1;
    else loose += 1;
  }
  if (lefts > 0 && rights > 0) return true;
  return loose > 0 && lefts + rights + loose >= 2;
}

/** Co chrom tej karty robi z Testem jednej amunicji. */
export interface CpredAmmoGuard {
  /** Test pominięty — czym („Filtry nosowe”); `null`, gdy rzuca jak zwykle. */
  immune: string | null;
  /** Rany, których porażka tej karcie nie zostawi. */
  dropInjuries: string[];
  /** Co zdjęło którą ranę — do karty czatu („Wygłuszacz: bez Urazu ucha”). */
  notes: string[];
}

const NO_GUARD: CpredAmmoGuard = { immune: null, dropInjuries: [], notes: [] };

/**
 * Ochrona karty przed Testem tej amunicji. Liczy się tylko chrom, który działa
 * (`cpredActiveChrome` pomija wyłączony EMP — Filtry pod EMP nie filtrują).
 */
export function cpredAmmoGuard(
  sheet: CpredChromeSheet,
  ammo: CpredGuardAmmo,
  options: { viaArea: boolean },
): CpredAmmoGuard {
  const check = ammo.check;
  if (!check) return NO_GUARD;
  const gas = cpredAmmoIsGas(ammo, options.viaArea);
  if (gas) {
    const air = cpredChromeCleanAir(sheet);
    if (air) return { immune: air, dropInjuries: [], notes: [] };
  }

  const injuries = check.failure.injuries ?? [];
  const drop: string[] = [];
  const notes: string[] = [];
  const by: string[] = [];
  if (gas) {
    if (injuries.includes(CPRED_EYE_INJURY_ID) && cpredTwoCyberEyes(sheet)) {
      drop.push(CPRED_EYE_INJURY_ID);
      notes.push('Cyberoczy: bez Urazu oka');
      by.push('Cyberoczy');
    }
  } else {
    // `cpredActiveChrome` pod spodem sam pomija wiersze wyłączone EMP.
    const flash = cpredChromeFlashProof(sheet);
    if (injuries.includes(CPRED_EYE_INJURY_ID) && flash.eyes) {
      drop.push(CPRED_EYE_INJURY_ID);
      notes.push(`${flash.eyes}: bez Urazu oka`);
      by.push(flash.eyes);
    }
    if (injuries.includes(CPRED_EAR_INJURY_ID) && flash.ears) {
      drop.push(CPRED_EAR_INJURY_ID);
      notes.push(`${flash.ears}: bez Urazu ucha`);
      by.push(flash.ears);
    }
  }
  if (drop.length === 0) return NO_GUARD;

  // Porażka, która po zdjęciu ran nic nie kosztuje, nie potrzebuje Testu.
  const rest = injuries.filter((id) => !drop.includes(id));
  const nothingLeft =
    rest.length === 0 && !check.failure.damage && (check.failure.statuses ?? []).length === 0;
  if (nothingLeft) return { immune: by.join(' i '), dropInjuries: drop, notes: [] };
  return { immune: null, dropInjuries: drop, notes };
}

/**
 * Etap 79h1 (G12, zasada domowa z bramki 04.12): karta, która oddycha własnym
 * powietrzem, nie płaci kary za stanie w dymie. Nazwa wszczepu albo `null`.
 */
export function cpredSmokeIgnoredBy(sheet: CpredChromeSheet): string | null {
  return cpredChromeCleanAir(sheet);
}
