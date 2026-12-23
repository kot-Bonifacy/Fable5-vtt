import type { CpredRegistry } from '../sheet/registry.js';
import { wholePoints } from './ranks.js';

// ────────────────── Wsparcie (Stróż Prawa, s. 158–159) ──────────────────

/** The Stróż Prawa's ability is Wsparcie (s. 37, s. 158). */
export const CPRED_BACKUP_ABILITY = 'Wsparcie';

/**
 * One category of Backup, exactly as the rulebook prints it.
 *
 * Six of them, not five: 1–2, 3–4, 5–7, 8, 9 and 10 each get their own block on
 * s. 158–159, and the top three are single levels because the officers stop
 * being interchangeable — a Marshal on a superbike is not two C-SWAT troopers.
 *
 * Wartość bojowa is the one number an officer attacks and defends with — Stat
 * and Skill already added up — which is the shape `combatProfileWithCombatValue`
 * already gives a turret (26e). `move` and `body` stay real numbers, because RAW
 * keeps them for distance and for effects that read RUCH or BC (a Death Save,
 * for one).
 */
export interface CpredBackupTier {
  id: string;
  /** Who answers the radio — the block's title. */
  name: string;
  /**
   * One of them, for the name on the figure. „Miejscowe krawężniki 1" reads
   * like a typo on a token; „Krawężnik 1" reads like a person.
   */
  unit: string;
  /** Lowest ability level that may call this group. */
  minLevel: number;
  /** Highest level this block covers; equal to `minLevel` for the top three. */
  maxLevel: number;
  /** How many officers arrive. */
  count: number;
  /** Wartość bojowa — attack *and* defence, plus 1d10. */
  combatValue: number;
  /** OB — the armour's SP, same on head and body. */
  sp: number;
  /** PW of each officer. */
  hp: number;
  /** RUCH. */
  move: number;
  /** BC. */
  body: number;
  /** Weapon each of them fires; looked up in the compendium by this name. */
  weapon: string;
  /**
   * Etap 71f (G31, STR-13): druga broń wyższych kategorii — granatnik szeryfa,
   * wyrzutnia C-SWAT, pistolet przy karabinie. Drugi wiersz broni na karcie
   * figury; szukana po nazwie jak pierwsza, a nieznana katalogowi wypada.
   */
  secondWeapon?: string;
  /** The rest of what they bring, as the block lists it. */
  loadout: string;
  /** Who they are and how they get there. */
  description: string;
  /**
   * Skills the group may roll its Wartość bojowa in. Only the federal team has
   * a list (s. 159) — nobody below level 10 does anything but shoot.
   */
  skills?: readonly string[];
  page: number;
}

/** The six categories, lowest first — the order the rulebook prints them in. */
export const CPRED_BACKUP_TIERS: readonly CpredBackupTier[] = [
  {
    id: 'corp-security',
    name: 'Korporacyjne służby bezpieczeństwa',
    unit: 'Korpogliniarz',
    minLevel: 1,
    maxLevel: 2,
    count: 4,
    combatValue: 8,
    sp: 7,
    hp: 20,
    move: 4,
    body: 4,
    weapon: 'Ciężki pistolet',
    loadout: 'Ciężkie pistolety, Kevlar',
    description: 'Czwórka ochroniarzy z pobliskiej korporacji; zjawiają się pieszo.',
    page: 158,
  },
  {
    id: 'beat-cops',
    name: 'Miejscowe krawężniki',
    unit: 'Krawężnik',
    minLevel: 3,
    maxLevel: 4,
    count: 4,
    combatValue: 10,
    sp: 7,
    hp: 25,
    move: 5,
    body: 5,
    weapon: 'Ciężki pistolet',
    loadout: 'Ciężkie pistolety, Kevlar',
    description: 'Czteroosobowy patrol w dwóch samochodach kompaktowych.',
    page: 158,
  },
  {
    id: 'state-police',
    name: 'Policja stanowa',
    unit: 'Funkcjonariusz drogówki',
    minLevel: 5,
    maxLevel: 7,
    count: 2,
    combatValue: 14,
    sp: 13,
    hp: 35,
    move: 4,
    body: 4,
    weapon: 'Karabin szturmowy',
    secondWeapon: 'Ciężki pistolet',
    loadout: 'Ciężkie pistolety, Karabiny szturmowe, Ciężkie kurtki kuloodporne',
    description:
      'Para z drogówki, która pilnuje autostrad i zamożnych przedmieść wokół Miasta; ' +
      'podjeżdża Samochodem sportowym.',
    page: 158,
  },
  {
    id: 'marshal',
    name: 'Marshal ze Strefy Odzyskanej',
    unit: 'Marshal',
    minLevel: 8,
    maxLevel: 8,
    count: 1,
    combatValue: 16,
    sp: 15,
    hp: 50,
    move: 6,
    body: 6,
    weapon: 'Karabin szturmowy',
    secondWeapon: 'Granatnik',
    loadout: 'Bardzo ciężki pistolet, Karabin szturmowy, Granatnik, Ubranie kuloodporne',
    description:
      'Samotny szeryf Stref odzyskanych i świeżo stawianych miasteczek, rodem z westernu; ' +
      'nadjeżdża na Supermotocyklu.',
    page: 159,
  },
  {
    id: 'c-swat',
    name: 'C-SWAT',
    unit: 'C-SWAT',
    minLevel: 9,
    maxLevel: 9,
    count: 2,
    combatValue: 15,
    sp: 18,
    hp: 35,
    move: 4,
    body: 4,
    weapon: 'Karabin szturmowy',
    secondWeapon: 'Wyrzutnia rakiet',
    loadout: 'Karabiny szturmowe, Wyrzutnie rakiet, Metalgear',
    description: 'Dwóch ciężko uzbrojonych z Psychobrygady; spadają z nieba w AV-4.',
    page: 159,
  },
  {
    id: 'federal',
    name: 'Organizacja policyjna / Interpol / FBI / Netwatch',
    unit: 'Agent federalny',
    minLevel: 10,
    maxLevel: 10,
    count: 2,
    combatValue: 14,
    sp: 11,
    hp: 35,
    move: 6,
    body: 6,
    weapon: 'Karabin szturmowy',
    secondWeapon: 'Bardzo ciężki pistolet',
    loadout: 'Bardzo ciężkie pistolety, Karabiny szturmowe, Lekkie kurtki przeciwpancerne',
    description:
      'Agenci federalni albo międzynarodowi — najcięższe Wsparcie; para przylatuje AV-4. ' +
      'Jako jedyni nie znikają po walce, tylko zostają przy zabezpieczaniu miejsca zdarzenia, ' +
      'a przy tej samej „sprawie” wracają na wezwanie ci sami dwaj.',
    skills: [
      'Aktorstwo',
      'Atrakcyjność',
      'Dedukcja',
      'Fałszerstwo',
      'Kryminologia',
      'Kryptografia',
      'Księgowość',
      'Odporność na tortury/narkotyki',
      'Percepcja',
      'Przesłuchiwanie',
      'Ratownictwo medyczne',
      'Skradanie się',
      'Tropienie',
      'Ukrycie/znalezienie przedmiotu',
      'Wykształcenie',
    ],
    page: 159,
  },
];

/** The category that covers this Backup level; null outside 1–10. */
export function cpredBackupTierAt(level: number): CpredBackupTier | null {
  const value = Math.round(level);
  return (
    CPRED_BACKUP_TIERS.find((tier) => value >= tier.minLevel && value <= tier.maxLevel) ?? null
  );
}

export function cpredBackupTier(id: string): CpredBackupTier | null {
  return CPRED_BACKUP_TIERS.find((tier) => tier.id === id) ?? null;
}

/**
 * Any group at or below the ability's rank may be called (s. 158) — so the
 * choice is the Lawman's, and a
 * rank 7 officer may deliberately whistle up four beat cops instead of the
 * state police.
 */
export function cpredBackupTiersFor(rank: number): CpredBackupTier[] {
  const value = wholePoints(rank);
  return CPRED_BACKUP_TIERS.filter((tier) => tier.minLevel <= value);
}

/** The category above — the next block down the page. */
export function cpredBackupTierAfter(tier: CpredBackupTier): CpredBackupTier | null {
  const index = CPRED_BACKUP_TIERS.findIndex((entry) => entry.id === tier.id);
  if (index < 0) return null;
  return CPRED_BACKUP_TIERS[index + 1] ?? null;
}

/** Call roll: 1d10 at or under the rank answers (s. 158). */
export const CPRED_BACKUP_CALL_DIE = 10;
/** Arrival: 1d6 Rounds (s. 158). */
export const CPRED_BACKUP_ARRIVAL_DIE = 6;
/** The rank at which a six sends two groups instead of promoting one. */
export const CPRED_BACKUP_DOUBLE_RANK = 10;

export interface CpredBackupOutcome {
  /** Somebody picked up. */
  answered: boolean;
  /** Category that actually turns up; null when nobody answered. */
  tierId: string | null;
  /** Rounds until they get there; null when nobody answered. */
  rounds: number | null;
  /** A six came up on the arrival die. */
  escalated: boolean;
  /**
   * At rank 10 a six brings two different groups instead of a bigger one.
   * Which second group is not printed, so the VTT
   * does not invent one: it says two are coming and lets the GM name the other
   * (session decision, 2026-08-29).
   */
  secondGroup: boolean;
}

/**
 * The whole call, as one function of two dice.
 *
 * Both rolls are handed in rather than rolled here, for the reason every rule in
 * this package takes its randomness from outside: the server rolls through the
 * dice engine so the table sees the numbers, and the test suite rolls whatever
 * it needs to.
 *
 * A six escalates past the Lawman's own rank on purpose. The rule that sends the
 * next category up says nothing about the ceiling that governs *calling*, and
 * the reward for the six is precisely
 * that somebody bigger than you could ask for turned up.
 */
export function cpredBackupCall(
  rank: number,
  level: number,
  callRoll: number,
  arrivalRoll: number,
): CpredBackupOutcome {
  const ability = wholePoints(rank);
  const called = cpredBackupTierAt(level);
  const answered = called !== null && callRoll >= 1 && callRoll <= ability;
  if (!answered || called === null) {
    return { answered: false, tierId: null, rounds: null, escalated: false, secondGroup: false };
  }
  const rounds = Math.max(1, Math.round(arrivalRoll));
  const escalated = rounds === CPRED_BACKUP_ARRIVAL_DIE;
  if (!escalated) {
    return { answered: true, tierId: called.id, rounds, escalated: false, secondGroup: false };
  }
  if (ability >= CPRED_BACKUP_DOUBLE_RANK) {
    return { answered: true, tierId: called.id, rounds, escalated: true, secondGroup: true };
  }
  const promoted = cpredBackupTierAfter(called) ?? called;
  return { answered: true, tierId: promoted.id, rounds, escalated: true, secondGroup: false };
}

/**
 * Umiejętności kategorii jako profil bojowy: id → Wartość bojowa (31.08).
 *
 * Agenci rzucają Wartością bojową w Testach z listy na s. 159 — jedna liczba
 * w piętnastu miejscach, bo Wartość
 * bojowa to już suma Cechy i Umiejętności. Stąd `combatValue` przy każdym
 * wpisie, a nie poziom do dodania do czegokolwiek.
 *
 * Szukanie **po nazwie**, jak broni w `spawnBackup` i jak rany w
 * `criticalInjuryAt`: id w `skills.json` powstają przy imporcie i nie są
 * niczym, na czym można oprzeć tabelę wpisaną w kod. Porównanie ignoruje
 * wielkość liter, bo już raz nie trafiło: podręcznik drukuje „Ukrycie/
 * znalezienie przedmiotu", a plik danych ma „Ukrycie/Znalezienie przedmiotu",
 * i ta jedna litera po cichu zabierała agentom federalnym Umiejętność.
 *
 * Nazwa, która nie ma odpowiednika w rejestrze, wypada — tak samo jak broń,
 * której nie ma w katalogu, degraduje się do pięści. Figura z czternastoma
 * Testami jest do rozegrania; figura, która nie powstała, bo w pliku brakuje
 * wiersza, nie jest.
 */
export function cpredBackupSkillLevels(
  tier: CpredBackupTier,
  registry: CpredRegistry,
): Record<string, number> {
  if (!tier.skills || tier.skills.length === 0) return {};
  const byName = new Map(registry.skills.map((skill) => [skill.name.trim().toLowerCase(), skill]));
  const levels: Record<string, number> = {};
  for (const name of tier.skills) {
    const skill = byName.get(name.trim().toLowerCase());
    if (skill) levels[skill.id] = tier.combatValue;
  }
  return levels;
}

/** „Wartość bojowa X · OB X · PW X · RUCH X · BC X" — the block, on one line. */
export function describeBackupTier(tier: CpredBackupTier): string {
  return (
    `Wartość bojowa ${tier.combatValue} · OB ${tier.sp} · PW ${tier.hp} · ` +
    `RUCH ${tier.move} · BC ${tier.body}`
  );
}

/**
 * A Backup officer as a token's combat profile.
 *
 * The whole reason 30c is one stage rather than two: the rulebook hands the GM
 * five numbers and this VTT already has a home for exactly those five. Nothing
 * here is a new kind of figure — it is the statist of 16b with its Skill half
 * filled in from Wartość bojowa, the same substitution `combatProfileWithCombatValue`
 * makes for a turret.
 *
 * Three deliberate details:
 *
 *  - `evasion` is the combat value, not zero. The value serves attack **and**
 *    defence — an officer parries a machete with the same figure he
 *    shoots with, and REF/DEX stay at zero so the breakdown reads honestly.
 *  - `noBulletDodge` is what the rule that Backup cannot dodge bullets
 *    actually costs. Without it the flag would be decoration: `attack:evade` in
 *    this project ducks bullets as happily as blades.
 *  - `weaponDamage` is left for the caller to fill from the compendium, by name.
 *    An id in this file would be an id from a generated data file, and those are
 *    the ones that go stale (the same reason `criticalInjuryAt` matches names).
 */
export function cpredBackupProfile(tier: CpredBackupTier): CpredBackupProfileSeed {
  return {
    ref: 0,
    dex: 0,
    body: tier.body,
    will: 0,
    move: tier.move,
    skillLevel: tier.combatValue,
    evasion: tier.combatValue,
    armorSp: tier.sp,
    weaponName: tier.weapon,
    noBulletDodge: true,
  };
}

/**
 * What `cpredBackupProfile` knows without asking the compendium.
 *
 * Structurally a `CpredCombatProfile` minus the three weapon fields the catalogue
 * owns — spelled out here rather than imported so this module keeps the
 * type-only relationship with `statist.ts` that stops the two from forming an
 * import cycle through `character.ts`.
 */
export interface CpredBackupProfileSeed {
  ref: number;
  dex: number;
  body: number;
  will: number;
  move: number;
  skillLevel: number;
  evasion: number;
  armorSp: number;
  weaponName: string;
  noBulletDodge: true;
}

// ───────────────── Wsparcie w drodze: stan trwającej walki ─────────────────

/**
 * A group that has answered the radio and is still on its way.
 *
 * Lives in the combat's `systemState` rather than in a table of its own, and
 * the lifetime is the argument: arrival in 1d6 Rounds measures a
 * distance in a unit that only exists while a fight is running, and a call
 * whose fight has ended is a call nobody is counting any more. Ending the
 * combat drops the column with it, which is exactly right — the officers did
 * not vanish, they simply arrive in the fiction rather than on the tracker.
 *
 * Outside a fight nothing is stored at all: the group is placed the moment the
 * GM says so, because there is no round for them to wait a number of.
 */
export interface CpredBackupPending {
  id: string;
  /** Category on its way (`CpredBackupTier.id`). */
  tierId: string;
  /** Round they step onto the map at. */
  arriveAtRound: number;
  /** Figure that called them — they arrive next to it. */
  callerTokenId: string | null;
  /** Who called, for the chat line and the tracker row. */
  callerName: string;
  /**
   * Two different groups come, and the rulebook does not say which
   * second one, so the VTT does not invent it: the row carries the question
   * until the GM names a category (session decision, 2026-08-29).
   */
  awaitingSecond?: boolean;
}

/** Everything the game system keeps about a running fight. One field, so far. */
export interface CpredCombatState {
  backup: CpredBackupPending[];
}

export const CPRED_EMPTY_COMBAT_STATE: CpredCombatState = { backup: [] };

/** Most groups one fight will track; a radio that never stops is not a rule. */
export const CPRED_BACKUP_PENDING_MAX = 8;

/** Reads the opaque column, repairing whatever it finds. Never throws. */
export function readCpredCombatState(raw: unknown): CpredCombatState {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length === 0) return { backup: [] };
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { backup: [] };
    }
  }
  if (typeof parsed !== 'object' || parsed === null) return { backup: [] };
  const list = (parsed as Record<string, unknown>).backup;
  if (!Array.isArray(list)) return { backup: [] };
  const backup: CpredBackupPending[] = [];
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || row.id.length === 0) continue;
    if (typeof row.tierId !== 'string' || cpredBackupTier(row.tierId) === null) continue;
    if (typeof row.arriveAtRound !== 'number' || !Number.isFinite(row.arriveAtRound)) continue;
    backup.push({
      id: row.id,
      tierId: row.tierId,
      arriveAtRound: Math.max(1, Math.round(row.arriveAtRound)),
      callerTokenId: typeof row.callerTokenId === 'string' ? row.callerTokenId : null,
      callerName: typeof row.callerName === 'string' ? row.callerName : '',
      ...(row.awaitingSecond === true ? { awaitingSecond: true as const } : {}),
    });
  }
  return { backup: backup.slice(0, CPRED_BACKUP_PENDING_MAX) };
}

/**
 * Groups whose round has come.
 *
 * `>=` rather than `===` on purpose: the GM steps back and forward through the
 * queue, ends a fight and starts another, and a group whose exact round was
 * skipped would wait forever. Anything owed arrives at the first round that is
 * late enough — the same forgiving comparison `cpredTimedExpired` makes.
 */
export function cpredBackupDue(state: CpredCombatState, round: number): CpredBackupPending[] {
  return state.backup.filter((entry) => !entry.awaitingSecond && round >= entry.arriveAtRound);
}

/** „Miejscowe krawężniki ×4 — przybywają w rundzie 7" — the tracker's row. */
export function describeBackupPending(entry: CpredBackupPending): string {
  const tier = cpredBackupTier(entry.tierId);
  if (!tier) return 'Wsparcie w drodze';
  // Samo „kto" — ilu ich jest, niesie `ReinforcementView.count` i maluje to
  // pasek inicjatywy sam (`{row.label} ×{row.count}`). Doklejone tutaj ×N
  // wychodziło w Kolejce jako „Korporacyjne służby bezpieczeństwa ×4 ×4"
  // (znalezione przy oględzinach 30c).
  return tier.name;
}
