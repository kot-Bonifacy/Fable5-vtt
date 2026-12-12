/**
 * Jednolinijkowe podsumowanie „Mechanika” dla wpisu cyborgizacji w Kompendium
 * (etap 84c, decyzja MG z 12.12.2026).
 *
 * Wcześniej dymek „W Kompendium →” obiecywał „pełny opis i to, co VTT z niego
 * liczy”, ale karta cyborgizacji nie miała wiersza `Mechanika`. Samo
 * `CPRED_CHROME_MODS` nie wystarcza — po etapie 79 VTT liczy mechanicznie także
 * cyberbroń, broń wbudowaną, Cyberdek, Wysuwaną tarczę, pancerz z chromu,
 * schowki w ciele, Edytor bólu, Ulepszone przeciwciała, Złącza interfejsu,
 * Uchwyt podskórny, Wzmocnioną osłonę, gniazda czipów, System nasłuchowy oraz
 * podstawy.
 *
 * `null` oznacza wpis czysto fabularny („opis przy stole — VTT tego nie liczy”).
 */

import { cpredEmpIsShielding } from './chromeemp.js';
import { cpredChromePlatingOf } from './chromeplating.js';
import { CPRED_CHROME_SHIELD_SP, cpredIsChromeShieldPiece } from './chromeshield.js';
import { CPRED_STASH_FITS, cpredStashKindOf } from './chromestash.js';
import {
  CPRED_CHROME_MODS,
  CPRED_INTERFACE_PLUGS,
  cpredChromeModOf,
  describeCpredChromeMod,
  normalizeChromeName,
} from './chromestats.js';
import type { CyberwareEntry } from './compendium.js';
import { cpredIsCyberdeckPiece } from './cyberdeck.js';
import { CYBERWARE_TYPE_LABELS } from './cyberware.js';
import { cpredChromeCarrierSpecOf, cpredChromeWeaponSpecOf } from './cyberweapons.js';
import { CPRED_ANTIBODIES_CYBERWARE } from './recovery.js';
import { CPRED_PAIN_EDITOR_CYBERWARE } from './woundsuspension.js';

const SUBDERMAL_GRIP_ID = 'cyberware.uchwyt-podskorny';
const SUBDERMAL_GRIP_NAME = normalizeChromeName('Uchwyt podskórny');
const PAIN_EDITOR_ID = 'cyberware.edytor-bolu';
const PAIN_EDITOR_NAME = normalizeChromeName(CPRED_PAIN_EDITOR_CYBERWARE);
const ANTIBODIES_ID = 'cyberware.ulepszone-przeciwciala';
const ANTIBODIES_NAME = normalizeChromeName(CPRED_ANTIBODIES_CYBERWARE);

function slotsWord(count: number): string {
  if (count === 1) return 'gniazdo';
  const tens = count % 100;
  const units = count % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? 'gniazda' : 'gniazd';
}

function partnerNameOf(modId: string): string | null {
  const partner = CPRED_CHROME_MODS.find((entry) => entry.id === modId);
  return partner?.names[0] ?? partner?.label ?? null;
}

/**
 * Co VTT liczy mechanicznie dla tego wpisu cyborgizacji; `null` dla wpisów
 * czysto fabularnych (karta pokazuje wtedy „opis przy stole — VTT tego nie liczy”).
 */
export function cpredDescribeCyberwareMechanics(
  entry: CyberwareEntry,
  skillName?: (id: string) => string,
): string | null {
  const piece = { name: entry.name, compendiumId: entry.id };
  const normalized = normalizeChromeName(entry.name);
  const parts: string[] = [];

  const mod = cpredChromeModOf(piece, 'cyberware');
  if (mod) {
    if (mod.id === CPRED_INTERFACE_PLUGS) {
      parts.push('wymagane do Sieci, smartguna (+1) i egzoszkieletu; jazda w walce bez kary rąk');
    } else {
      const described = describeCpredChromeMod(mod, skillName);
      if (described) parts.push(described);
      if (mod.together) {
        const partner = partnerNameOf(mod.together);
        if (partner) parts.push(`działa razem z: ${partner}`);
      }
    }
  }

  const weapon = cpredChromeWeaponSpecOf(piece);
  if (weapon) {
    const details = [
      weapon.damage,
      `LA ${weapon.rof}`,
      ...(weapon.magazine !== undefined ? [`mag. ${weapon.magazine}`] : []),
      ...(weapon.quality === 'excellent' ? ['doskonała (+1 do ataku)'] : []),
    ].join(', ');
    parts.push(`cyberbroń w karcie (${details})`);
  }

  const carrier = cpredChromeCarrierSpecOf(piece);
  if (carrier) {
    parts.push(
      carrier.carries === 'melee'
        ? 'wbudowuje jednoręczną broń białą w rękę (wiersz na liście broni)'
        : 'wbudowuje jednoręczną broń dystansową z dodatkami w rękę (wiersz na liście broni)',
    );
  }

  if (cpredIsCyberdeckPiece(piece)) {
    parts.push('wbudowuje cyberdek w rękę (+1 gniazdo deku; wyjęcie niszczy dek)');
  }

  if (cpredIsChromeShieldPiece(piece)) {
    parts.push(
      `tarcza kuloodporna OB ${CPRED_CHROME_SHIELD_SP} w ręce (rozkładanie i składanie Akcją)`,
    );
  }

  const plating = cpredChromePlatingOf(piece);
  if (plating) {
    parts.push(
      `pancerz OB ${plating.sp} na głowie i korpusie (+1 OB dziennie przy leczeniu, odporny na EMP)`,
    );
  }

  const stash = cpredStashKindOf(piece);
  if (stash === 'fangs') {
    parts.push('schowek na fiolkę trucizny (wstrzyknięcie bez Akcji na 30 min)');
  } else if (stash) {
    parts.push(`schowek niewidoczny w przeszukaniu (${CPRED_STASH_FITS[stash]})`);
  }

  if (entry.id === PAIN_EDITOR_ID || normalized === PAIN_EDITOR_NAME) {
    parts.push('zdejmuje kary Poważnie rannego (−2 do Testów)');
  }

  if (entry.id === ANTIBODIES_ID || normalized === ANTIBODIES_NAME) {
    parts.push('podwaja naturalne leczenie po stabilizacji (BC × 2 PW na dzień odpoczynku)');
  }

  if (entry.id === SUBDERMAL_GRIP_ID || normalized === SUBDERMAL_GRIP_NAME) {
    parts.push('włącza premię +1 ze Złącza smartguna bez Złączy interfejsu');
  }

  if (cpredEmpIsShielding(piece)) {
    parts.push('chroni kończynę i jej opcje przed impulsem EMP');
  }

  if (entry.foundation !== true && (entry.chipSockets ?? 0) > 0) {
    const count = entry.chipSockets!;
    const place = count === 1 ? '1 miejsce' : `${count} miejsca`;
    parts.push(
      `daje ${place} na czip (wkładanie bez operacji, w walce Akcja; znany czip bez powtórnej UC)`,
    );
  }

  if ((entry.extraSlots ?? 0) > 0 && entry.extraSlotsFamily) {
    parts.push(
      `+${entry.extraSlots} dodatkowych gniazd dla: ${CYBERWARE_TYPE_LABELS[entry.extraSlotsFamily]}`,
    );
  }

  if (entry.foundation === true) {
    const slots = entry.slots ?? 0;
    const slotText = slots > 0 ? `${slots} ${slotsWord(slots)}` : 'bez gniazd opcji';
    if (entry.type === 'cyberlimb' && entry.limb === 'arm') {
      parts.push(`podstawa (${slotText}); pięść w bijatyce min. 2k6`);
    } else if (entry.type === 'cyberoptics') {
      parts.push(`podstawa (${slotText}); para cyberoczu chroni przed gazem łzawiącym`);
    } else {
      parts.push(`podstawa (${slotText})`);
    }
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}
