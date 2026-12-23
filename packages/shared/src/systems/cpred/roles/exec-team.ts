import { cpredTeamProfession } from './exec-professions.js';
import { CPRED_TEAM_MAX, cpredTeamSlots } from './exec.js';

// ─────────────────────────── Lojalność (s. 154) ───────────────────────────

/** Starting Loyalty is 1d6 + 1 — and the same die decides whether an order is obeyed. */
export const CPRED_LOYALTY_DIE = 6;
/** Loyalty above 10 drops back to 10 when a session ends. */
export const CPRED_LOYALTY_SESSION_CAP = 10;
/** A replacement starts at Loyalty 1. */
export const CPRED_LOYALTY_REPLACEMENT = 1;
/** And HR charges the Korpo 200 ed for the trouble. */
export const CPRED_LOYALTY_REPLACEMENT_FEE = 200;

/** Bounds the stored number is clamped to; the rule itself has none. */
export const CPRED_LOYALTY_MIN = -30;
export const CPRED_LOYALTY_MAX = 30;

export function cpredStartingLoyalty(roll: number): number {
  return Math.max(1, Math.round(roll)) + 1;
}

/**
 * An order: the GM rolls 1d6 and the employee obeys when the die is **below**
 * their current Loyalty (s. 154).
 *
 * Strictly less, which is why this is a function rather than an inline `<=`
 * somewhere: Loyalty 1 obeys nothing at all, and that asymmetry is the whole
 * point of a fresh replacement starting there.
 */
export function cpredLoyaltyObeys(roll: number, loyalty: number): boolean {
  return Math.round(roll) < Math.round(loyalty);
}

/** Loyalty at 0 or below: the employee is working against the Korpo. */
export function cpredLoyaltyTreacherous(loyalty: number): boolean {
  return Math.round(loyalty) <= 0;
}

/** What the number becomes between sessions. */
export function cpredLoyaltyAfterSession(loyalty: number): number {
  const value = Math.round(loyalty);
  return value > CPRED_LOYALTY_SESSION_CAP ? CPRED_LOYALTY_SESSION_CAP : value;
}

export interface CpredLoyaltyChange {
  id: string;
  value: number;
  text: string;
}

/**
 * The two tables of s. 154, in one list because they are one question: „what
 * did the Korpo just do to this person". A single list also means the panel
 * cannot show a gain where a loss belongs — the sign is the data.
 */
export const CPRED_LOYALTY_CHANGES: readonly CpredLoyaltyChange[] = [
  {
    id: 'compliment',
    value: 1,
    text:
      'Pochwała za dobrą robotę. Pochwały sypane co chwilę w jednym tygodniu przestają ' +
      'działać — Lojalność tej osoby już nie wzrośnie.',
  },
  { id: 'bonus', value: 4, text: 'Nagroda albo premia warta 200 ed lub więcej.' },
  { id: 'backing', value: 4, text: 'Stanięcie po jego stronie w sporze z Górą.' },
  { id: 'cut', value: 6, text: 'Oddanie mu 20% zarobku z ostatniego zlecenia.' },
  {
    id: 'leave',
    value: 6,
    text: 'Urlop na koszt firmy — tę sesję pracownik spędza poza grą.',
  },
  {
    id: 'risk',
    value: 8,
    text: 'Ryzykowanie własną skórą, żeby go ratować.',
  },
  {
    id: 'neglect',
    value: -1,
    text: 'Cała sesja minęła, a jego Lojalność ani drgnęła.',
  },
  { id: 'criticism', value: -2, text: 'Ostra krytyka — jego samego albo tego, co robi.' },
  {
    id: 'silence',
    value: -4,
    text: 'Pominięcie jego udziału w sukcesie albo zapomniane urodziny.',
  },
  { id: 'no-bonus', value: -6, text: 'Obiecana premia nie przyszła.' },
  { id: 'thrown-up', value: -6, text: 'Wystawienie go Górze jako kozła ofiarnego.' },
  { id: 'abandoned', value: -8, text: 'Porzucenie go w trakcie walki.' },
];

export function cpredLoyaltyChange(id: string): CpredLoyaltyChange | null {
  return CPRED_LOYALTY_CHANGES.find((entry) => entry.id === id) ?? null;
}

// ────────────────────── Zespół zapisany na karcie Korpo ──────────────────────

/**
 * One employee, as the **Korpo's** sheet remembers them.
 *
 * On the employer rather than on the employee, and that is the whole design
 * decision of this half of the stage. Loyalty is not a property of a person —
 * it is a property of a working relationship, and the sentence that governs it
 * (the Korpo gives an order, the employee obeys or not) names both sides. Keeping
 * the roster here also makes the cap enforceable in one place: the number of
 * rows is checked against the rank that pays for them.
 *
 * The employee themselves is an ordinary GM-owned `Character` row, which is why
 * only an id lives here: they get hurt, they heal, they roll their skills, and
 * every one of those paths already works on a sheet.
 */
export interface CpredTeamMember {
  characterId: string;
  professionId: string;
  loyalty: number;
  /**
   * The employee's name, copied off their sheet (#74, 03.10.2026). The sheet
   * is the GM's NPC and never travels to the Korpo's player, so without this
   * copy the player's panel could only say „Pracownik". Written at hiring and
   * kept in step by the server when the GM renames the sheet.
   */
  name?: string;
  /**
   * Etap 71e (G25, KOR-13): Lojalność wzrosła w tej sesji. Ustawia każda
   * dodatnia zmiana z tabeli, zdejmuje zamknięcie sesji.
   */
  grew?: true;
  /**
   * Etap 71e (G25): sesja zamknęła się bez wzrostu — propozycja −1 czeka na
   * MG (zastosuj albo pomiń), automatu nie ma.
   */
  neglectDue?: true;
}

/** The longest name a roster row keeps — the same cap a sheet's name has. */
const CPRED_TEAM_NAME_MAX = 64;

export type CpredTeamProblem = 'NO_ABILITY' | 'TEAM_FULL' | 'UNKNOWN_PROFESSION' | 'BAD_VALUE';

export const CPRED_TEAM_PROBLEMS: Record<CpredTeamProblem, string> = {
  NO_ABILITY: 'Ta postać nie ma Zdolności Specjalnej Praca Zespołowa.',
  TEAM_FULL: 'Zespół jest pełny — kolejny pracownik dochodzi dopiero na wyższym poziomie.',
  UNKNOWN_PROFESSION: 'Nie znam takiego zawodu.',
  BAD_VALUE: 'Lojalność poza dopuszczalnym zakresem.',
};

/** Reads the roster off a stored sheet, dropping whatever does not parse. */
export function readCpredTeam(raw: unknown): CpredTeamMember[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const team: CpredTeamMember[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.characterId !== 'string' || row.characterId.length === 0) continue;
    if (typeof row.professionId !== 'string' || cpredTeamProfession(row.professionId) === null) {
      continue;
    }
    // One person cannot be hired twice; a duplicate would give the panel two
    // rows that write the same Loyalty and disagree about it.
    if (seen.has(row.characterId)) continue;
    seen.add(row.characterId);
    const loyalty =
      typeof row.loyalty === 'number' && Number.isFinite(row.loyalty) ? Math.round(row.loyalty) : 1;
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, CPRED_TEAM_NAME_MAX) : '';
    team.push({
      characterId: row.characterId,
      professionId: row.professionId,
      loyalty: Math.min(CPRED_LOYALTY_MAX, Math.max(CPRED_LOYALTY_MIN, loyalty)),
      ...(name.length > 0 ? { name } : {}),
      ...(row.grew === true ? { grew: true as const } : {}),
      ...(row.neglectDue === true ? { neglectDue: true as const } : {}),
    });
  }
  return team.slice(0, CPRED_TEAM_MAX);
}

/**
 * Whether this roster is one the rank can afford — the twin of
 * `cpredSpecialtiesProblem`, and checked in the same place for the same reason:
 * the size of the entitlement depends on a rank an ordinary patch cannot see.
 */
export function cpredTeamProblem(
  team: readonly CpredTeamMember[],
  rank: number | null,
): CpredTeamProblem | null {
  if (team.length === 0) return null;
  if (rank === null) return 'NO_ABILITY';
  if (team.length > cpredTeamSlots(rank)) return 'TEAM_FULL';
  for (const member of team) {
    if (cpredTeamProfession(member.professionId) === null) return 'UNKNOWN_PROFESSION';
    if (member.loyalty < CPRED_LOYALTY_MIN || member.loyalty > CPRED_LOYALTY_MAX)
      return 'BAD_VALUE';
  }
  return null;
}

/** „Ochroniarz · Lojalność 5" — the roster line, for the chat and the log. */
export function describeTeamMember(member: CpredTeamMember): string {
  const profession = cpredTeamProfession(member.professionId);
  return `${profession?.name ?? member.professionId} · Lojalność ${member.loyalty}`;
}
