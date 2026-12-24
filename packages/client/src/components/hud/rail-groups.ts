import type {
  CpredHotbarGroup,
  CpredHotbarSingleGroup,
  CpredHotbarSlot,
  CpredHotbarWeaponGroup,
} from '@vtt/shared';
import { CPRED_ACTION_JUMP, CPRED_ACTION_RUN, CPRED_ACTION_SNEAK } from '@vtt/shared';

/**
 * Akcje, po które sięga się co turę (etap 69, decyzja MG z 10.11): dostają
 * średni kafel z nazwą. Reszta katalogu to małe przyciski z samą ikoną —
 * nazwa i koszt wychodzą po najechaniu. Podział jest sprawą wyglądu, więc
 * mieszka tu, nie w `shared`.
 */
const MEDIUM_ACTION_IDS: ReadonlySet<string> = new Set([
  CPRED_ACTION_RUN,
  CPRED_ACTION_JUMP,
  CPRED_ACTION_SNEAK,
]);

function isMediumAction(slot: CpredHotbarSlot): boolean {
  return slot.kind === 'action' && MEDIUM_ACTION_IDS.has(slot.actionId);
}

export interface RailGroups {
  weapons: CpredHotbarWeaponGroup[];
  /** Przeładowanie i usterka na kaflu swojej broni: id grupy broni → narzędzia. */
  tools: ReadonlyMap<string, CpredHotbarSingleGroup[]>;
  medium: CpredHotbarSingleGroup[];
  small: CpredHotbarSingleGroup[];
}

/**
 * Sloty z `shared` rozłożone po miejscach belki.
 *
 * A reload is not a weapon: it is an Action that happens to name one, and
 * leaving it among the guns is what made a character with a single pistol look
 * like a character with an arsenal. Od etapu 69 stoi na kaflu swojej broni,
 * razem z usuwaniem usterki. Klucz jest ten sam, którym `shared` skleja ich id
 * (`reload:<klucz>`, `weapon:<klucz>`); narzędzie bez kafla (nie powinno się
 * zdarzyć — filtr rąk zdejmuje je razem z bronią) zostaje małą akcją.
 *
 * Wzrok ma własny rządek pod tożsamością (MG 29.11.2026), nie stoi w „Akcjach”.
 */
export function railGroups(groups: readonly CpredHotbarGroup[], driving: boolean): RailGroups {
  const weapons = groups.filter((group) => group.kind === 'weapon');
  const weaponIds = new Set(weapons.map((group) => group.id));
  const tools = new Map<string, CpredHotbarSingleGroup[]>();
  const loose: CpredHotbarSingleGroup[] = [];
  for (const group of groups) {
    if (group.kind === 'weapon' || group.kind === 'vision') continue;
    const owner = `weapon:${group.id.slice(group.id.indexOf(':') + 1)}`;
    if (group.kind !== 'action' && weaponIds.has(owner)) {
      tools.set(owner, [...(tools.get(owner) ?? []), group]);
    } else loose.push(group);
  }
  return {
    weapons,
    tools,
    // Grupa „Pojazd” zajmuje miejsce Biegu, Skoku i Skradania — w fotelu
    // kierowcy i tak odmawiają (etap 72, punkt 5).
    medium: driving ? [] : loose.filter((group) => isMediumAction(group.slot)),
    small: loose.filter((group) => !isMediumAction(group.slot)),
  };
}
