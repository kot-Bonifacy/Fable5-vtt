import type { CompendiumEntry, ProgramEntry } from '../compendium.js';
// The team's deck copies Programs with the very functions the sheet uses.
import { netProgramProfileOf, netProgramSlots } from '../netrunning.js';
import type { CpredCyberdeck, CpredNetInstallRow } from '../sheet/rows.js';

export const CPRED_TEAM_PROFESSION_IDS = [
  'bodyguard',
  'agent',
  'driver',
  'netrunner',
  'techie',
] as const;
export type CpredTeamProfessionId = (typeof CPRED_TEAM_PROFESSION_IDS)[number];

/**
 * One row of a profession's 1k6 table.
 *
 * Nine numbers, not ten: the tables print INT, REF, ZW, TECH, CHA, SW, RUCH, BC
 * and EMP, and **no Szczęście**. That is not an omission to paper over — an
 * employee is not a Player Character, and Luck is the stat that says otherwise.
 * The generated sheet gets 0, which is what „only Player Characters spend
 * Luck" has meant in this project since the statist of 16b.
 */
export interface CpredTeamStatRow {
  int: number;
  ref: number;
  dex: number;
  tech: number;
  cool: number;
  will: number;
  move: number;
  body: number;
  emp: number;
}

/**
 * A profession HR can hire for (s. 155–157).
 *
 * The skill packages are stored as `skillId → level` because that is what a
 * sheet stores; the rulebook's three bands (Skills at +2 / +4 / +6) are a
 * printing convenience, and preserving them here would mean every reader of the
 * data flattening them again.
 *
 * Two names in every package are not skills but *named* skills: „Język (Slang
 * uliczny)" and „Wiedza lokalna (Twój dom)". The first goes where 25b put every
 * language — `lifepath.language`, next to the Culture of Origin — and the
 * second into `skillSpecialties`, which is exactly the map that exists for
 * Skills that make you name a field.
 */
export interface CpredTeamProfession {
  id: CpredTeamProfessionId;
  name: string;
  /** The job on paper — what the payroll says. */
  cover: string;
  /** The job in fact — paraphrased (G37). */
  duty: string;
  /** Six rows; index 0 is a roll of 1. */
  rows: readonly CpredTeamStatRow[];
  /** The +2/+4/+6 packages, merged. */
  skills: Readonly<Record<string, number>>;
  /** Skills the rulebook names a field for. */
  skillSpecialties: Readonly<Record<string, string>>;
  /** The language of the „Język (…)" entry, or null when the package has none. */
  language: string | null;
  /**
   * Special Ability the package hands out, by **name** — the Corporate
   * Netrunner's package opens with the Netrunner's Interfejs, which is a Role,
   * not a skill. Null for the other four.
   */
  ability: { name: string; rank: number } | null;
  /**
   * The deck out of the Netrunner's gear list — the one piece
   * of gear a sheet cannot do without, because `netrun:*` refuses a character
   * with no deck. Null for the other four.
   */
  cyberdeck: CpredTeamCyberdeck | null;
  /** Implants — prose, and see `cpredTeamMemberPatch` for why. */
  cyberware: string;
  /** Gear minus the armour, the pistol and the deck, which become real rows. */
  gear: string;
  page: number;
}

/**
 * A package's deck as printed: a slot count and Programs by **name**.
 *
 * The Programs' numbers stay in the compendium — a copy here would stop
 * agreeing with the catalogue the first time the GM edited a row — and reach
 * the sheet only at hiring, copied the way every other row is.
 */
export interface CpredTeamCyberdeck {
  /** Catalogue name of the deck, found by name like the pistol. */
  name: string;
  /** Seven — the printed number, not the catalogue row's. */
  slots: number;
  programs: readonly string[];
}

/** Shared by all five packages: a light armorjack, SP 11. */
export const CPRED_TEAM_ARMOR = { name: 'Lekka kurtka kuloodporna', sp: 11 } as const;
/** And a very heavy pistol with fifty basic rounds. */
export const CPRED_TEAM_WEAPON = {
  name: 'Bardzo ciężki pistolet',
  damage: '4k6',
  magazine: 8,
} as const;
/** The team's armour ceiling is the armour HR issues (s. 154). */
export const CPRED_TEAM_ARMOR_SP_MAX = CPRED_TEAM_ARMOR.sp;

export const CPRED_TEAM_PROFESSIONS: readonly CpredTeamProfession[] = [
  {
    id: 'bodyguard',
    name: 'Firmowy ochroniarz',
    cover: 'Osoba towarzysząca, osobisty trener',
    duty: 'Osłania Korpo przed każdym zagrożeniem.',
    rows: [
      { int: 3, ref: 7, dex: 7, tech: 4, cool: 7, will: 6, move: 4, body: 8, emp: 4 },
      { int: 5, ref: 8, dex: 6, tech: 2, cool: 7, will: 8, move: 4, body: 8, emp: 2 },
      { int: 4, ref: 8, dex: 5, tech: 3, cool: 7, will: 8, move: 6, body: 6, emp: 3 },
      { int: 4, ref: 7, dex: 8, tech: 4, cool: 7, will: 7, move: 4, body: 7, emp: 2 },
      { int: 3, ref: 8, dex: 5, tech: 2, cool: 8, will: 7, move: 4, body: 6, emp: 7 },
      { int: 5, ref: 7, dex: 7, tech: 2, cool: 7, will: 6, move: 5, body: 7, emp: 4 },
    ],
    skills: {
      language: 2,
      concentration: 2,
      conversation: 2,
      'human-perception': 2,
      persuasion: 2,
      'first-aid': 2,
      stealth: 2,
      'local-expert': 2,
      education: 2,
      athletics: 4,
      'resist-torture-drugs': 4,
      perception: 4,
      interrogation: 4,
      tactics: 4,
      evasion: 4,
      brawling: 6,
      handgun: 6,
    },
    skillSpecialties: { 'local-expert': 'Twój dom' },
    language: 'Slang uliczny',
    ability: null,
    cyberdeck: null,
    cyberware:
      'Ulepszone przeciwciała, Pancerz podskórny (OB 11), Zestaw cyberaudio, Agent wewnętrzny, ' +
      'Odbiornik lokalizatora',
    gear: 'Agent; zwykła amunicja do B.C. pistoletu ×50',
    page: 155,
  },
  {
    id: 'agent',
    name: 'Korporacyjny tajny agent',
    cover: 'Asystent, stylista',
    duty: 'Załatwia brudne sprawy, żeby nic nie przylgnęło do Korpo.',
    rows: [
      { int: 4, ref: 8, dex: 5, tech: 4, cool: 6, will: 8, move: 5, body: 7, emp: 3 },
      { int: 3, ref: 8, dex: 6, tech: 2, cool: 8, will: 6, move: 6, body: 6, emp: 5 },
      { int: 6, ref: 7, dex: 5, tech: 5, cool: 7, will: 6, move: 3, body: 7, emp: 4 },
      { int: 5, ref: 6, dex: 5, tech: 3, cool: 6, will: 8, move: 7, body: 6, emp: 4 },
      { int: 3, ref: 8, dex: 4, tech: 4, cool: 8, will: 7, move: 4, body: 8, emp: 4 },
      { int: 5, ref: 8, dex: 3, tech: 7, cool: 7, will: 8, move: 3, body: 6, emp: 3 },
    ],
    skills: {
      athletics: 2,
      brawling: 2,
      language: 2,
      concentration: 2,
      conversation: 2,
      perception: 2,
      persuasion: 2,
      'first-aid': 2,
      'local-expert': 2,
      education: 2,
      bureaucracy: 4,
      trading: 4,
      'wardrobe-style': 4,
      'human-perception': 4,
      'pick-lock': 4,
      business: 4,
      bribery: 4,
      evasion: 4,
      streetwise: 4,
      handgun: 6,
      stealth: 6,
    },
    skillSpecialties: { 'local-expert': 'Twój dom' },
    language: 'Slang uliczny',
    ability: null,
    cyberdeck: null,
    cyberware:
      'Cyberoczy (para: widzenie w ciemności/podczerwień/UV, zmiana koloru); cyberręka ' +
      '(dłoń-hak, wysuwana broń dystansowa — b. ciężki pistolet, pokrycie Realskinn)',
    gear: 'Agent; zwykła amunicja do B.C. pistoletu ×50',
    page: 155,
  },
  {
    id: 'driver',
    name: 'Szofer korporacyjny',
    cover: 'Lokaj, osobisty kierowca',
    duty: 'Siedzi za sterami wszystkiego, czym zespół jeździ i lata, i dba o te maszyny.',
    rows: [
      { int: 5, ref: 8, dex: 6, tech: 4, cool: 6, will: 5, move: 6, body: 5, emp: 5 },
      { int: 5, ref: 7, dex: 7, tech: 5, cool: 5, will: 7, move: 4, body: 7, emp: 3 },
      { int: 6, ref: 8, dex: 8, tech: 4, cool: 7, will: 4, move: 5, body: 6, emp: 2 },
      { int: 8, ref: 7, dex: 4, tech: 5, cool: 4, will: 7, move: 5, body: 6, emp: 4 },
      { int: 7, ref: 8, dex: 3, tech: 5, cool: 7, will: 6, move: 4, body: 6, emp: 4 },
      { int: 6, ref: 8, dex: 6, tech: 6, cool: 8, will: 5, move: 3, body: 5, emp: 3 },
    ],
    skills: {
      athletics: 2,
      language: 2,
      concentration: 2,
      conversation: 2,
      'human-perception': 2,
      perception: 2,
      persuasion: 2,
      'first-aid': 2,
      'local-expert': 2,
      education: 2,
      brawling: 4,
      'land-vehicle-tech': 4,
      'sea-vehicle-tech': 4,
      'pilot-air-vehicle': 4,
      stealth: 4,
      tracking: 4,
      evasion: 4,
      endurance: 4,
      'pilot-sea-vehicle': 4,
      handgun: 6,
      driving: 6,
    },
    skillSpecialties: { 'local-expert': 'Twój dom' },
    language: 'Slang uliczny',
    ability: null,
    cyberdeck: null,
    cyberware:
      'Radar/Sonar, Zestaw cyberaudio, Agent wewnętrzny, odbiornik lokalizatora, wykrywacz radaru',
    gear: 'Samochód kompaktowy (ulepszone fotele); zwykła amunicja do B.C. pistoletu ×50',
    page: 156,
  },
  {
    id: 'netrunner',
    name: 'Korporacyjny netrunner',
    cover: 'Informatyk, analityk',
    duty: 'Włamuje się do Sieci i zdobywa informacje.',
    rows: [
      { int: 6, ref: 7, dex: 8, tech: 7, cool: 5, will: 4, move: 5, body: 5, emp: 3 },
      { int: 7, ref: 8, dex: 4, tech: 6, cool: 8, will: 3, move: 4, body: 6, emp: 4 },
      { int: 5, ref: 6, dex: 8, tech: 8, cool: 6, will: 6, move: 4, body: 4, emp: 3 },
      { int: 7, ref: 8, dex: 5, tech: 6, cool: 4, will: 4, move: 6, body: 5, emp: 5 },
      { int: 5, ref: 8, dex: 8, tech: 5, cool: 5, will: 3, move: 6, body: 4, emp: 6 },
      { int: 8, ref: 7, dex: 6, tech: 6, cool: 4, will: 7, move: 4, body: 4, emp: 4 },
    ],
    skills: {
      athletics: 2,
      brawling: 2,
      language: 2,
      concentration: 2,
      conversation: 2,
      'human-perception': 2,
      perception: 2,
      persuasion: 2,
      'first-aid': 2,
      evasion: 2,
      'local-expert': 2,
      handgun: 4,
      cybertech: 4,
      'electronics-security': 4,
      forgery: 4,
      cryptography: 4,
      'basic-tech': 4,
      'library-search': 4,
      stealth: 4,
      education: 4,
    },
    skillSpecialties: { 'local-expert': 'Twój dom' },
    language: 'Slang uliczny',
    // Interfejs at +2 — the one
    // entry in all five packages that is a Role rather than a skill, and the
    // reason a team member had to be a real sheet: a cyberdeck needs one.
    ability: { name: 'Interfejs', rank: 2 },
    // A seven-slot deck with four Programs — the catalogue's
    // seven-slot deck is the ordinary-quality one. Out of `gear` since
    // 13.09.2026: a deck written as prose is a deck `netrun:*` refuses.
    cyberdeck: {
      name: 'Cyberdek (zwykłej jakości)',
      slots: 7,
      programs: ['Miecz', 'Zabójca', 'Robak', 'Pancerz'],
    },
    cyberware:
      'Sprzęg neuralny, Gniazdo czipów, Edytor bólu, Gniazda interfejsu, Cyberoczy z wirtualem',
    gear: 'Agent; zwykła amunicja do B.C. pistoletu ×50',
    page: 156,
  },
  {
    id: 'techie',
    name: 'Technik korporacji',
    cover: 'Informatyk, stażysta',
    duty: 'Utrzymuje sprzęt i broń zespołu na chodzie.',
    rows: [
      { int: 8, ref: 8, dex: 5, tech: 7, cool: 3, will: 4, move: 4, body: 5, emp: 6 },
      { int: 8, ref: 7, dex: 6, tech: 8, cool: 3, will: 5, move: 5, body: 4, emp: 4 },
      { int: 8, ref: 6, dex: 5, tech: 8, cool: 4, will: 3, move: 3, body: 7, emp: 6 },
      { int: 8, ref: 8, dex: 5, tech: 7, cool: 4, will: 4, move: 4, body: 5, emp: 5 },
      { int: 7, ref: 7, dex: 3, tech: 7, cool: 5, will: 3, move: 6, body: 6, emp: 3 },
      { int: 7, ref: 8, dex: 5, tech: 8, cool: 6, will: 3, move: 3, body: 5, emp: 5 },
    ],
    skills: {
      athletics: 2,
      brawling: 2,
      language: 2,
      concentration: 2,
      conversation: 2,
      'human-perception': 2,
      perception: 2,
      persuasion: 2,
      'first-aid': 2,
      stealth: 2,
      evasion: 2,
      'local-expert': 2,
      handgun: 4,
      weaponstech: 4,
      education: 4,
      cybertech: 6,
      'electronics-security': 6,
      'basic-tech': 6,
    },
    skillSpecialties: { 'local-expert': 'Twój dom' },
    language: 'Slang uliczny',
    ability: null,
    cyberdeck: null,
    cyberware:
      'Dłoń z narzędziami, Zestaw cyberaudio, Agent wewnętrzny, wykrywacz podsłuchu, ' +
      'rejestrator dźwięku',
    gear: 'Zwykła amunicja do B.C. pistoletu ×50',
    page: 157,
  },
];

export function cpredTeamProfession(id: string): CpredTeamProfession | null {
  return CPRED_TEAM_PROFESSIONS.find((entry) => entry.id === id) ?? null;
}

/** Stats come from one 1d6 roll on the profession's table (s. 155). */
export function cpredTeamStats(
  profession: CpredTeamProfession,
  roll: number,
): CpredTeamStatRow | null {
  const index = Math.round(roll) - 1;
  return profession.rows[index] ?? null;
}

/** What `cpredTeamCyberdeck` built, and the Programs it had nothing to put in. */
export interface CpredTeamCyberdeckBuild {
  deck: CpredCyberdeck;
  /** No Program of that name in the compendium, or no room left — prose on the sheet. */
  missing: string[];
}

/**
 * The employee's deck as sheet data (13.09.2026).
 *
 * Found **by name**, like the pistol, because the group may re-slug the
 * catalogue; copied with `netProgramProfileOf`, like the sheet does, so the deck
 * HR hands out is the deck a player would have built by hand. What the catalogue
 * does not know is not invented — it comes back in `missing` for the caller to
 * write down. Same for a Program the GM enlarged past the free slots: an
 * overfull deck fails `validateCyberdeck` and would vanish on the next read.
 */
export function cpredTeamCyberdeck(
  spec: CpredTeamCyberdeck,
  entries: readonly CompendiumEntry[],
): CpredTeamCyberdeckBuild {
  const key = (name: string) => name.trim().toLowerCase();
  const deckEntry = entries.find(
    (entry) => entry.category === 'gear' && key(entry.name) === key(spec.name),
  );
  const installed: CpredNetInstallRow[] = [];
  const missing: string[] = [];
  let used = 0;
  spec.programs.forEach((name, index) => {
    const entry = entries.find(
      (candidate): candidate is ProgramEntry =>
        candidate.category === 'program' && key(candidate.name) === key(name),
    );
    const slotCost = entry ? netProgramSlots(entry) : 0;
    if (!entry || used + slotCost > spec.slots) {
      missing.push(name);
      return;
    }
    used += slotCost;
    installed.push({
      id: `team-program-${index + 1}`,
      compendiumId: entry.id,
      name: entry.name,
      notes: '',
      kind: 'program',
      slotCost,
      program: netProgramProfileOf(entry),
    });
  });
  return {
    deck: {
      ...(deckEntry ? { compendiumId: deckEntry.id } : {}),
      name: deckEntry?.name ?? spec.name,
      slots: spec.slots,
      installed,
    },
    missing,
  };
}
