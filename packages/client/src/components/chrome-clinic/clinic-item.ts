import type {
  CompendiumEntry,
  CpredChromeItem,
  CyberwareBodySlot,
  CyberwareEntry,
} from '@vtt/shared';
import { cyberwareHumanityMaxPenalty } from '@vtt/shared';
import { slotsWord } from '../../compendium-chrome-ui.js';
import { chromeErrorText } from '../../socket.js';

export function blockText(item: CpredChromeItem, slot?: CyberwareBodySlot): string | null {
  return item.blocked ? chromeErrorText(item.blocked, slot) : null;
}

export function cyberwareEntry(
  entries: Record<string, CompendiumEntry>,
  id: string | undefined,
): CyberwareEntry | undefined {
  const entry = id ? entries[id] : undefined;
  return entry?.category === 'cyberware' ? entry : undefined;
}

/** Zapis gniazd wybranej pozycji do paska szczegółów. */
export function slotsMetaLabel(item: CpredChromeItem): string | null {
  if (item.slotsProvided !== undefined) {
    return item.slotsProvided > 0
      ? `daje ${item.slotsProvided} ${slotsWord(item.slotsProvided)}`
      : 'bez gniazd opcji';
  }
  if (item.chip) return 'w Gnieździe czipów';
  if (item.slotCost !== undefined) {
    return item.slotCost === 0
      ? 'bez gniazda'
      : `zajmuje ${item.slotCost} ${slotsWord(item.slotCost)}`;
  }
  return null;
}

/** Zapis UC i kary do sufitu maks. Człowieczeństwa dla montażu. */
export function ucMetaLabel(entry: CyberwareEntry): string {
  const penalty = cyberwareHumanityMaxPenalty(entry);
  const dice = entry.humanityLoss
    ? `${entry.humanityLoss}${entry.humanityLossHalved ? '/2' : ''}`
    : null;
  const cost =
    dice ?? (entry.humanityLossFixed !== undefined ? String(entry.humanityLossFixed) : '0');
  return penalty > 0 ? `UC ${cost} (maks. −${penalty})` : `UC ${cost}`;
}
