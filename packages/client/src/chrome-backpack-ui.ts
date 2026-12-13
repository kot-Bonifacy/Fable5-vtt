import {
  cpredChromeCleanPrice,
  cpredChromeLabourPrice,
  cpredCyberwareIcon,
  cpredIsSkillChip,
  cyberwareInstallRefusal,
  cyberwareInstallRefusalMessage,
  cyberwarePlayerPlugsIn,
  type CompendiumEntry,
  type CpredCharacterData,
  type CpredGearRow,
  type CyberwareEntry,
  type CyberwareInstallRefusal,
} from '@vtt/shared';

/**
 * Czysta klasyfikacja chromu czekającego w plecaku na karcie postaci (etap 84d).
 *
 * Jedno źródło prawdy dla obu zakładek karty („Ekwipunek → Plecak” i pasek
 * „W plecaku (czeka na montaż)” na stronie „Cyborgizacje”): rozróżnia czip
 * „Bez operacji”, czysty wszczep do operacji u Medyka oraz brudny chrom
 * wycięty w terenie, wylicza odmowę gniazd czipu i robociznę montażu.
 */

export type BackpackChromeKind = 'chip' | 'implant' | 'dirty';

export interface BackpackChromeItem {
  row: CpredGearRow;
  entry: CyberwareEntry;
  kind: BackpackChromeKind;
  /** Czip Umiejętności (wymaga wyboru Umiejętności przed włożeniem, gdy pusty). */
  skillChip: boolean;
  /** Umiejętność już nagrana na tym konkretnym wierszu (wyjęty Czip Umiejętności). */
  recordedSkillId: string | undefined;
  /** Odmowa montażu czipu (brak Sprzęgu, brak wolnego Gniazda czipów, rana). */
  chipRefusal: CyberwareInstallRefusal | null;
  /** Krótki powód blokady czipu obok wyszarzonego przycisku u gracza (decyzja MG #16). */
  chipBlockShort: string | null;
  /** Pełne zdanie odmowy montażu czipu do podpowiedzi `title`. */
  chipBlockTitle: string | null;
  /**
   * Ile weźmie Medyk: robocizna montażu (s. 375), połowa za Oczyszczenie
   * brudnego, 0 — gdy montaż jest już opłacony (MG 13.12).
   */
  labourPrice: number;
  /** Montaż opłacony przy zakupie w Kompendium albo przy Oczyszczeniu. */
  fittingPaid: boolean;
  /** Ikona `cw-*` albo `knife` dla brudnego chromu. */
  icon: string;
}

/** Zwięzły powód blokady włożenia czipu na karcie postaci (decyzja MG #16). */
export function chipRefusalShortText(refusal: CyberwareInstallRefusal): string {
  switch (refusal) {
    case 'MISSING_FOUNDATION':
      return 'Brak Sprzęgu neuralnego';
    case 'NO_CHIP_SOCKET':
      return 'Brak wolnego Gniazda czipów';
    case 'CRITICAL_INJURY':
      return 'Rana krytyczna blokuje miejsce';
    default:
      return cyberwareInstallRefusalMessage(refusal);
  }
}

/**
 * Klasyfikuje pojedynczy wiersz Wyposażenia jako chrom z plecaka.
 * Zwraca `null` dla zwykłego sprzętu, amunicji, wierszy bez wpisu lub z ilością ≤ 0.
 */
export function classifyBackpackChromeRow(
  row: CpredGearRow,
  data: CpredCharacterData,
  entries: Record<string, CompendiumEntry>,
): BackpackChromeItem | null {
  if (row.qty <= 0 || row.ammo || !row.compendiumId) return null;
  const entry = entries[row.compendiumId];
  if (!entry || entry.category !== 'cyberware') return null;

  const kind: BackpackChromeKind = row.dirty
    ? 'dirty'
    : cyberwarePlayerPlugsIn(entry)
      ? 'chip'
      : 'implant';
  const skillChip = kind === 'chip' && cpredIsSkillChip(entry);
  const recordedSkillId = skillChip ? row.skillId : undefined;
  const chipRefusal =
    kind === 'chip'
      ? cyberwareInstallRefusal(data.cyberware, entry, undefined, data.criticalInjuries)
      : null;

  const fittingPaid = kind === 'implant' && row.fittingPaid === true;

  return {
    row,
    entry,
    kind,
    fittingPaid,
    skillChip,
    recordedSkillId,
    chipRefusal,
    chipBlockShort: chipRefusal ? chipRefusalShortText(chipRefusal) : null,
    chipBlockTitle: chipRefusal ? cyberwareInstallRefusalMessage(chipRefusal) : null,
    labourPrice:
      kind === 'dirty'
        ? cpredChromeCleanPrice(entry.install)
        : fittingPaid
          ? 0
          : cpredChromeLabourPrice(entry.install),
    icon: kind === 'dirty' ? 'knife' : cpredCyberwareIcon(entry),
  };
}

/** Wszystkie wiersze chromu i czipów czekające w plecaku (w kolejności Wyposażenia). */
export function backpackChromeItems(
  data: CpredCharacterData,
  entries: Record<string, CompendiumEntry>,
): BackpackChromeItem[] {
  const result: BackpackChromeItem[] = [];
  for (const row of data.gear) {
    const item = classifyBackpackChromeRow(row, data, entries);
    if (item) result.push(item);
  }
  return result;
}
