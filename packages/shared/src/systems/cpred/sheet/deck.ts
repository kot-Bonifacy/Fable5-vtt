import { isValidCompendiumId } from '../ids.js';
import {
  NET_PROGRAM_CLASSES,
  NET_PROGRAM_STAT_MAX,
  NET_PROGRAM_TARGETS,
  netProgramSlots,
  readNetProgramEffects,
  type CpredNetProgramProfile,
  type NetProgramClass,
  type NetProgramTarget,
} from '../netrunning.js';
import { cpredItemUpgrade } from '../roleability.js';
import { CYBERDECK_SLOTS_MAX, SHEET_LINE_MAX_LENGTH } from './limits.js';
import {
  isInteger,
  issue,
  validateRows,
  validateText,
  type CpredValidationIssue,
} from './readers.js';
import type { CpredCyberdeck, CpredNetInstallRow, NetInstallKind } from './rows.js';

/** Slots in use right now — the number the sheet prints beside the capacity. */
export function cyberdeckSlotsUsed(deck: CpredCyberdeck): number {
  return deck.installed.reduce((total, row) => total + Math.max(1, row.slotCost), 0);
}

export function cyberdeckSlotsFree(deck: CpredCyberdeck): number {
  return Math.max(0, deck.slots - cyberdeckSlotsUsed(deck));
}

function isProgramClass(value: unknown): value is NetProgramClass {
  return typeof value === 'string' && (NET_PROGRAM_CLASSES as readonly string[]).includes(value);
}

function isProgramTarget(value: unknown): value is NetProgramTarget {
  return typeof value === 'string' && (NET_PROGRAM_TARGETS as readonly string[]).includes(value);
}

function programStat(raw: unknown): number | undefined {
  return isInteger(raw) && raw >= 0 && raw <= NET_PROGRAM_STAT_MAX ? raw : undefined;
}

/**
 * The Program numbers copied onto a deck row. Every field is dropped rather
 * than refused when malformed — the same rule as the cyberware row above: a
 * Program whose ATK went missing is still software in a slot, and refusing the
 * whole sheet over it would be a worse answer than a zero the GM can retype.
 */
function validateInstalledProgram(raw: unknown): CpredNetProgramProfile | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const row = raw as Record<string, unknown>;
  if (!isProgramClass(row.programClass)) return undefined;
  const per = programStat(row.per);
  const speed = programStat(row.speed);
  const effects = readNetProgramEffects(row.effects);
  return {
    programClass: row.programClass,
    ...(isProgramTarget(row.target) ? { target: row.target } : {}),
    ...(row.blackIce === true ? { blackIce: true as const } : {}),
    atk: programStat(row.atk) ?? 0,
    def: programStat(row.def) ?? 0,
    rez: programStat(row.rez) ?? 0,
    ...(per !== undefined ? { per } : {}),
    ...(speed !== undefined ? { speed } : {}),
    // The mechanical half of the „Efekt" column (stage 26c). Copied onto the
    // row like every other number here: a deck has to stay readable after the
    // GM edits the catalogue, and stage 26c must never reach back into the
    // compendium in the middle of a run to find out what a Program does.
    ...(effects ? { effects } : {}),
    ...(typeof row.icon === 'string' && row.icon ? { icon: row.icon.slice(0, 200) } : {}),
  };
}

/**
 * The deck itself. `undefined` means „the patch said nothing usable" and leaves
 * the sheet alone; `null` is the deliberate „this character has no deck".
 */
export function validateCyberdeck(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredCyberdeck | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object') {
    issues.push(issue('cyberdeck', 'Nieprawidłowy format cyberdeku.'));
    return undefined;
  }
  const input = raw as Record<string, unknown>;
  const name = validateText(
    input.name,
    'cyberdeck',
    'Nazwa cyberdeku',
    SHEET_LINE_MAX_LENGTH,
    issues,
  );
  if (name === undefined) return undefined;

  const slots = input.slots;
  if (!isInteger(slots) || slots < 1 || slots > CYBERDECK_SLOTS_MAX) {
    issues.push(
      issue('cyberdeck', `Liczba gniazd musi być liczbą od 1 do ${CYBERDECK_SLOTS_MAX}.`),
    );
    return undefined;
  }

  const installed = validateRows<CpredNetInstallRow>(
    input.installed ?? [],
    'cyberdeck',
    issues,
    (base, row) => {
      const program = validateInstalledProgram(row.program);
      const kind: NetInstallKind = row.kind === 'hardware' ? 'hardware' : 'program';
      const declared = row.slotCost;
      const slotCost =
        isInteger(declared) && declared >= 1 && declared <= CYBERDECK_SLOTS_MAX
          ? declared
          : program
            ? netProgramSlots(program)
            : 1;
      return { ...base, kind, slotCost, ...(program ? { program } : {}) };
    },
  );
  if (!installed) return undefined;

  const deck: CpredCyberdeck = {
    ...(typeof input.compendiumId === 'string' && isValidCompendiumId(input.compendiumId)
      ? { compendiumId: input.compendiumId }
      : {}),
    name,
    slots,
    installed,
    ...(typeof input.upgrade === 'string' && cpredItemUpgrade(input.upgrade)
      ? { upgrade: input.upgrade }
      : {}),
    ...(typeof input.builtIn === 'string' && input.builtIn.length > 0
      ? { builtIn: input.builtIn }
      : {}),
  };
  // The one hard rule of the deck: „dek nie pomieści wszystkiego" (s. 208).
  if (cyberdeckSlotsUsed(deck) > slots) {
    issues.push(
      issue(
        'cyberdeck',
        `Cyberdek ma ${slots} gniazd, a zawartość zajmuje ${cyberdeckSlotsUsed(deck)}.`,
      ),
    );
    return undefined;
  }
  return deck;
}
