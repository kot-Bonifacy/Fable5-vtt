/**
 * Skutki Ulepszania Technika na wierszach karty (etap 71d1, G14–G16; s. 148).
 *
 * Etap 30b wypisał dziesięć sposobów Ulepszania i policzył jeden (+1 OB), bo
 * reszta stała na maszynerii, której wtedy nie było. Dziś ta maszyneria jest:
 * gniazda dodatków (31), gniazda deku (48b), jakość broni czytana w ataku,
 * montaż wszczepu z Utratą Człowieczeństwa (59a). Ten moduł spina stempel
 * `CpredItemRow.upgrade` z tymi miejscami:
 *
 *  - **co wolno ulepszyć czym** — `cpredItemUpgradeProblem` (ta sama odpowiedź
 *    w menu MG, a od 71d2 w Teście Technika);
 *  - **stempel** — `cpredApplyItemUpgrade`: zapisuje `upgrade` i to, co zmienia
 *    się raz na zawsze w liczbach wiersza (OB pancerza, gniazda opcji wszczepu);
 *    ze stosu ulepsza się jedną sztukę (`cpredStampItemRow`);
 *  - **odczyt** — broń po ulepszeniu (`cpredUpgradedWeapon`: gniazdo, gniazdo
 *    w broni egzotycznej, jakość Doskonała, broń do ukrycia), gniazda deku
 *    (`cpredUpgradedDeckSlots`) i UC wszczepu przy montażu
 *    (`cpredUpgradedHumanityLoss`).
 *
 * Czysta logika: nie importuje serwera ani klienta, a `roleability.ts` jej nie
 * importuje (lista dziesięciu skutków zostaje tam, gdzie była).
 */

import type {
  CpredArmorRow,
  CpredCyberwareRow,
  CpredGearRow,
  CpredItemRow,
  CpredWeaponRow,
} from './character.js';
import type { CompendiumEntry, CyberwareEntry, ResolvedWeapon } from './compendium.js';
import { CPRED_WEAPON_SLOTS_CEILING } from './attachments.js';
import { cpredItemUpgrade, CPRED_ITEM_UPGRADES } from './roleability.js';
import { cpredChromeWeaponResolved } from './cyberweapons.js';
import { cpredNaturalWeaponResolved } from './animals.js';
import { cpredIsChromeArmorRow } from './chromeshield.js';
import { cpredUpgradeStampOf } from './upgradestamp.js';

/** Wiersz, który Technik ulepsza, z tym, co trzeba o nim wiedzieć. */
export type CpredUpgradeSubject =
  | { kind: 'weapon'; row: CpredWeaponRow; resolved: ResolvedWeapon | null }
  | { kind: 'armor'; row: CpredArmorRow }
  | { kind: 'gear'; row: CpredGearRow; entry: CompendiumEntry | undefined }
  | { kind: 'cyberware'; row: CpredCyberwareRow };

export type CpredItemUpgradeProblem =
  'UNKNOWN_UPGRADE' | 'ALREADY_UPGRADED' | 'UPGRADE_NOT_FOR_ITEM' | 'PICK_UPGRADE_AMMO';

export const CPRED_ITEM_UPGRADE_PROBLEMS: Record<CpredItemUpgradeProblem, string> = {
  UNKNOWN_UPGRADE: 'Nie ma takiego sposobu Ulepszania.',
  ALREADY_UPGRADED: 'Ten przedmiot był już ulepszony — Ulepszanie działa na rzecz tylko raz.',
  UPGRADE_NOT_FOR_ITEM: 'Tego sposobu Ulepszania nie da się użyć na tej rzeczy.',
  PICK_UPGRADE_AMMO: 'Wybierz rodzaj amunicji, na który przebudowujesz tę broń.',
};

/**
 * Broń egzotyczna oczami VTT: dystansowa, nie rzucana, bez gniazd z katalogu.
 *
 * „Każda zwykła (nie egzotyczna) broń dystansowa ma trzy gniazda” (s. 342) —
 * więc zero gniazd przy broni dystansowej jest tym, co wpis mówi o egzotyce
 * (miotacz ognia). Granat i broń biała gniazd nie mają z innego powodu.
 */
export function cpredWeaponIsExotic(
  resolved:
    Pick<ResolvedWeapon, 'melee' | 'thrown' | 'attachmentSlots' | 'exotic'> | null | undefined,
): boolean {
  return (
    !!resolved &&
    (resolved.exotic === true ||
      (!resolved.melee && resolved.thrown !== true && (resolved.attachmentSlots ?? 0) <= 0))
  );
}

/** Kości k6 w zapisie Utraty Człowieczeństwa („2k6” → 2); 0 dla stałej albo innej kości. */
function humanityD6Count(notation: string | undefined): number {
  const match = /^\s*(\d+)\s*[kd]\s*6\s*$/i.exec(notation ?? '');
  return match ? Number(match[1]) : 0;
}

/**
 * „Obniżasz Utratę Człowieczeństwa za cyborgizacje niebędące borgizacjami
 * o 1k6, jeśli UC tej cyborgizacji wynosi 2k6 lub więcej” (s. 148).
 */
export function cpredHumanityUpgradeFits(
  entry: Pick<CyberwareEntry, 'type' | 'humanityLoss'> | null | undefined,
): boolean {
  return !!entry && entry.type !== 'borgware' && humanityD6Count(entry.humanityLoss) >= 2;
}

function fits(upgradeId: string, target: CpredUpgradeSubject): boolean {
  switch (upgradeId) {
    case 'armorSp':
      // „Tylko jeśli przedmiot ma jakąś OB” — tarcza ma PW (s. 350), choć wiersz
      // trzyma je w polu `sp`.
      return target.kind === 'armor' && target.row.sp > 0 && target.row.location !== 'shield';
    case 'fastRepair':
      if (target.kind === 'armor') {
        // Tarcza z ręki żyje tyle, co wszczep — ulepsza się zwykłą, przed wymianą.
        return !(target.row.location === 'shield' && cpredIsChromeArmorRow(target.row));
      }
      return target.kind === 'weapon' || target.kind === 'gear';
    case 'invention':
      return true;
    case 'humanity':
      // Przed montażem: UC rzuca się raz, przy wszczepieniu (59a). Wszczep już
      // w ciele swoją cenę zapłacił.
      return (
        target.kind === 'gear' &&
        target.entry?.category === 'cyberware' &&
        cpredHumanityUpgradeFits(target.entry)
      );
    case 'slot':
      if (target.kind === 'weapon') {
        const resolved = target.resolved;
        return !!resolved && !resolved.melee && resolved.attachmentSlots > 0;
      }
      if (target.kind === 'gear') {
        return target.entry?.category === 'gear' && (target.entry.deckSlots ?? 0) > 0;
      }
      // „Nowe gniazdo musi być tego samego rodzaju, co gniazda już posiadane”.
      return target.kind === 'cyberware' && target.row.foundation === true;
    case 'concealable':
      return (
        target.kind === 'weapon' &&
        !!target.resolved &&
        target.resolved.hands === 1 &&
        !target.resolved.concealable
      );
    case 'excellent':
      // „ze Zwykłej na Doskonałą” — niska jakość nie przeskakuje dwóch szczebli.
      // Granat to amunicja (s. 345), a jego wiersz rzuca każdym następnym.
      return (
        target.kind === 'weapon' &&
        !!target.resolved &&
        target.resolved.thrown !== true &&
        target.resolved.quality === undefined
      );
    case 'exoticSlot':
      return target.kind === 'weapon' && cpredWeaponIsExotic(target.resolved);
    case 'exoticAmmo':
      // Broń na akumulatory naboju nie wybiera, a „Kowboj” bierze każdy granat.
      return (
        target.kind === 'weapon' &&
        target.resolved?.exotic === true &&
        target.resolved.exoticAmmo === undefined
      );
    default:
      // `vehicleMod` jedzie montażem w aucie (71c2), nie wierszem karty.
      return false;
  }
}

/** Czemu tego ulepszenia nie da się dać tej rzeczy — null, gdy można. */
export function cpredItemUpgradeProblem(
  upgradeId: string,
  target: CpredUpgradeSubject,
): CpredItemUpgradeProblem | null {
  if (!cpredItemUpgrade(upgradeId)) return 'UNKNOWN_UPGRADE';
  if (target.row.upgrade) return 'ALREADY_UPGRADED';
  return fits(upgradeId, target) ? null : 'UPGRADE_NOT_FOR_ITEM';
}

/** Sposoby Ulepszania, które pasują do tej rzeczy — lista menu. */
export function cpredUpgradesForTarget(target: CpredUpgradeSubject): string[] {
  if (target.row.upgrade) return [];
  return CPRED_ITEM_UPGRADES.filter((entry) => fits(entry.id, target)).map((entry) => entry.id);
}

/**
 * Stempel ulepszenia na wierszu. To, co zmienia liczbę zapisaną w wierszu
 * (OB pancerza, gniazda opcji wszczepu), zmienia się tu, raz; to, co wiersz
 * czyta z katalogu (gniazda i jakość broni, gniazda deku, UC), czyta się
 * funkcjami niżej. Wołający sprawdza `cpredItemUpgradeProblem` przed stemplem.
 */
export function cpredApplyItemUpgrade<T extends CpredItemRow>(
  row: T,
  upgradeId: string,
  /** Przy `exoticAmmo`: wybrany rodzaj amunicji. */
  ammoId?: string,
): T {
  const next = {
    ...row,
    ...cpredUpgradeStampOf({ upgrade: upgradeId, ...(ammoId ? { upgradeAmmoId: ammoId } : {}) }),
  } as T;
  if (upgradeId === 'armorSp' && 'sp' in next) {
    const armor = next as unknown as CpredArmorRow;
    return { ...next, sp: armor.sp + 1, spCurrent: armor.spCurrent + 1 };
  }
  if (upgradeId === 'slot' && 'foundation' in next && next.foundation === true) {
    const chrome = next as unknown as CpredCyberwareRow;
    return { ...next, slots: (chrome.slots ?? 0) + 1 };
  }
  return next;
}

/**
 * Lista wierszy po ulepszeniu jednego z nich. „Przedmiot” to jedna sztuka, więc
 * ze stosu wychodzi osobny wiersz `qty: 1`, a reszta zostaje, jaka była —
 * inaczej trzy Cyberoka ulepszały się za cenę jednego. Wołają to Test Technika
 * i menu MG; limit wierszy listy sprawdza wołający.
 */
export function cpredStampItemRow<T extends CpredItemRow>(
  rows: readonly T[],
  rowId: string,
  upgradeId: string,
  makeId: () => string,
  ammoId?: string,
): T[] {
  return rows.flatMap((row): T[] => {
    if (row.id !== rowId) return [row];
    const qty = (row as Partial<CpredGearRow>).qty ?? 1;
    if (qty <= 1) return [cpredApplyItemUpgrade(row, upgradeId, ammoId)];
    const { connected: _connected, lit: _lit, ...piece } = row as T & Partial<CpredGearRow>;
    const one = { ...piece, id: makeId(), qty: 1 } as unknown as T;
    return [{ ...row, qty: qty - 1 } as T, cpredApplyItemUpgrade(one, upgradeId, ammoId)];
  });
}

/**
 * Broń tak, jak ją widzi stół po Ulepszaniu: katalog plus stempel wiersza.
 *
 * Każde miejsce, które czyta gniazda, jakość albo „do ukrycia” broni z karty,
 * woła tę funkcję zamiast gołego `resolveWeapon` — inaczej karta i planer
 * ataku powiedzą o tej samej broni dwie różne rzeczy.
 */
export function cpredUpgradedWeapon(
  resolved: ResolvedWeapon,
  upgrade: string | undefined,
  upgradeAmmoId?: string,
): ResolvedWeapon {
  switch (upgrade) {
    case 'slot':
      return resolved.melee || resolved.attachmentSlots <= 0
        ? resolved
        : {
            ...resolved,
            attachmentSlots: Math.min(resolved.attachmentSlots + 1, CPRED_WEAPON_SLOTS_CEILING),
          };
    case 'exoticSlot':
      return cpredWeaponIsExotic(resolved) ? { ...resolved, attachmentSlots: 1 } : resolved;
    case 'excellent':
      return resolved.quality === undefined ? { ...resolved, quality: 'excellent' } : resolved;
    case 'concealable':
      return resolved.hands === 1 ? { ...resolved, concealable: true } : resolved;
    case 'exoticAmmo':
      // Stempel sprzed 16.12 nie pamięta naboju — zapłacona broń strzela jak
      // dotąd każdym, zamiast stracić ulepszenie.
      if (!resolved.exotic) return resolved;
      return upgradeAmmoId
        ? { ...resolved, exoticAmmoId: upgradeAmmoId }
        : { ...resolved, exoticAmmo: 'any' };
    default:
      return resolved;
  }
}

/**
 * Broń wiersza karty tak, jak ją widzi stół: katalog, potem to, czym różni się
 * cyberbroń (etap 79e1 — jednoręczna, ukryta, jakość z tabeli), potem stempel
 * Ulepszania. Każde miejsce, które rozwiązuje broń **wiersza**, woła tę funkcję.
 */
export function cpredRowWeapon(
  resolved: ResolvedWeapon,
  row: Pick<CpredWeaponRow, 'upgrade' | 'upgradeAmmoId' | 'chromeWeapon'> & { id?: string },
): ResolvedWeapon {
  // Etap 83b: Kły psa — Bijatyka z ROF 1, stałym 2k6 i pominięciem pancerza.
  return cpredUpgradedWeapon(
    cpredNaturalWeaponResolved(cpredChromeWeaponResolved(resolved, row), row),
    row.upgrade,
    row.upgradeAmmoId,
  );
}

/** Gniazda deku z wiersza Wyposażenia: katalog plus jedno z Ulepszania. */
export function cpredUpgradedDeckSlots(slots: number, upgrade: string | undefined): number {
  return upgrade === 'slot' ? slots + 1 : slots;
}

/**
 * Zapis UC, którym rzuca montaż: o 1k6 mniej przy wszczepie ulepszonym
 * „Łagodniejszą cyborgizacją” (s. 148), jeśli wpis się kwalifikuje.
 */
export function cpredUpgradedHumanityLoss(
  entry: Pick<CyberwareEntry, 'type' | 'humanityLoss'>,
  upgrade: string | undefined,
): { notation: string | undefined; reduced: boolean } {
  if (upgrade !== 'humanity' || !cpredHumanityUpgradeFits(entry)) {
    return { notation: entry.humanityLoss, reduced: false };
  }
  return { notation: `${humanityD6Count(entry.humanityLoss) - 1}k6`, reduced: true };
}
