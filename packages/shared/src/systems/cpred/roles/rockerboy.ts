import { type CpredAbilityTier, cpredAbilityTierAt } from './tiers.js';

// ──────────────────── Efekt Charyzmy (Rocker, s. 144–145) ────────────────────

export const CPRED_CHARISMA_ABILITY = 'Efekt Charyzmy';

/**
 * Liczebność publiczności, bo to ona — a nie ranga — ustawia PT: 8 przy
 * jednym słuchaczu, 10 przy grupce do sześciu, 12 przy tłumie (s. 144). Te same
 * trzy progi obsługują oba zastosowania Zdolności.
 */
export const CPRED_CHARISMA_AUDIENCES = ['single', 'small', 'large'] as const;
export type CpredCharismaAudience = (typeof CPRED_CHARISMA_AUDIENCES)[number];

export const CPRED_CHARISMA_DV: Record<CpredCharismaAudience, number> = {
  single: 8,
  small: 10,
  large: 12,
};

export const CPRED_CHARISMA_AUDIENCE_LABELS: Record<CpredCharismaAudience, string> = {
  single: 'Pojedynczy fan',
  small: 'Mała grupa (do 6)',
  large: 'Duża grupa',
};

/**
 * Po co Rocker rzuca. Dwa zastosowania jednej Zdolności, oba tym samym Testem
 * i przeciw tym samym PT, ale o różnych stawkach:
 *
 *  - `fans` — zjednanie sobie ludzi, którzy fanami jeszcze nie są (o ile nie
 *    są wrogo nastawieni); **tylko poza walką**, i tabela rang tu nie rządzi:
 *    nowych fanów robi się na każdym poziomie.
 *  - `favour` — prośba do tych, którzy fanami już są. Tu tabela rozstrzyga, czy
 *    żądanie w ogóle wolno postawić — za duże przepada bez rzutu (s. 144).
 */
export const CPRED_CHARISMA_PURPOSES = ['fans', 'favour'] as const;
export type CpredCharismaPurpose = (typeof CPRED_CHARISMA_PURPOSES)[number];

export const CPRED_CHARISMA_PURPOSE_LABELS: Record<CpredCharismaPurpose, string> = {
  fans: 'Zrób z nich fanów',
  favour: 'Poproś fanów o przysługę',
};

export interface CpredCharismaTier extends CpredAbilityTier {
  /** Największa scena, na którą Rockera jeszcze wpuszczą. */
  venues: string;
  /**
   * Co wolno wyprosić u publiczności tej wielkości. `null` znaczy „takiej
   * publiczności jeszcze nie masz" — jedyny taki wpis w tabeli to duża grupa
   * przy randze 1–2, i to nie jest żart redakcyjny, tylko
   * zasada: żądanie nieadekwatne do poziomu **nie dochodzi do kości**.
   */
  effects: Record<CpredCharismaAudience, string | null>;
}

export const CPRED_CHARISMA_TIERS: readonly CpredCharismaTier[] = [
  {
    id: 'charisma-1-2',
    min: 1,
    max: 2,
    page: 144,
    venues: 'Małe miejscowe kluby',
    effects: {
      single: 'Drobna przysługa od jednego fana — postawi drinka albo obiad, podrzuci autem.',
      small: 'Grupka do 6 osób łapie Rockera na ulicy po autograf, pamiątkę i rozmowę.',
      large: null,
    },
  },
  {
    id: 'charisma-3-4',
    min: 3,
    max: 4,
    page: 144,
    venues: 'Popularne kluby',
    effects: {
      single: 'Przekonany fan zrobi coś większego: zaprosi do łóżka, poleci Rockera, komu trzeba.',
      small:
        'Grupka do 6 osób kręci się przy Rockerze na stałe i zapewnia imprezę: alkohol, prochy.',
      large: 'Wierna publika kupuje płyty, gadżety i wszystko z jego logo.',
    },
  },
  {
    id: 'charisma-5-6',
    min: 5,
    max: 6,
    page: 145,
    venues: 'Duże, ważne kluby',
    effects: {
      single:
        'Fan złamie dla niego prawo po drobnemu (podwędzi coś ze sklepu) albo stanie do bójki.',
      small:
        'Grupka do 6 osób to jego świta: zawsze pod ręką, załatwia, przynosi, spełnia kaprysy.',
      large: 'Fani w całym Mieście i miastach wokół — wierni i gotowi na spore przysługi.',
    },
  },
  {
    id: 'charisma-7-8',
    min: 7,
    max: 8,
    page: 145,
    venues: 'Mniejsze sale koncertowe, lokalny kanał wideo',
    effects: {
      single: 'Fan nadstawi za niego karku i o nic nie zapyta.',
      small: 'Grupka do 6 osób złamie dla niego prawo po drobnemu albo stanie do bójki.',
      large:
        'Fanatycznie wierni: tłuką się z fanami konkurencji, donoszą, co słychać, i stawiają się na każde wezwanie.',
    },
  },
  {
    id: 'charisma-9',
    min: 9,
    max: 9,
    page: 145,
    venues: 'Wielkie sale koncertowe, ogólnokrajowe kanały wideo',
    effects: {
      single: 'Fan pójdzie na poważne przestępstwo — kradzież czegoś cennego, pobicie.',
      small: 'Grupka do 6 osób pójdzie na poważne przestępstwo — kradzież czegoś cennego, pobicie.',
      large: 'Tłum bez własnej woli: wywoła rozruchy, zdemoluje, zabije.',
    },
  },
  {
    id: 'charisma-10',
    min: 10,
    max: 10,
    page: 145,
    venues: 'Wielkie stadiony, kanał wideo na cały świat',
    effects: {
      single: 'Fan odda za niego życie i o nic nie zapyta.',
      small: 'Grupka do 6 osób nadstawi za niego karku — to jego ochrona.',
      large: 'Sekta rozsiana po świecie — prywatne wojsko, które zrobi niemal wszystko.',
    },
  },
];

/** Odmowa tam, gdzie tabela nie daje „dużej grupy" — jedyne takie miejsce. */
export const CPRED_CHARISMA_NO_CROWD =
  'Na tłum fanów jeszcze za wcześnie — tej publiczności Rocker nie ma.';

export function cpredCharismaTierAt(rank: number): CpredCharismaTier | null {
  return cpredAbilityTierAt(CPRED_CHARISMA_TIERS, rank);
}

/**
 * Czego wolno żądać od publiczności tej wielkości przy tej randze — albo null,
 * gdy takiej publiczności Rocker jeszcze nie ma.
 */
export function cpredCharismaEffect(rank: number, audience: CpredCharismaAudience): string | null {
  return cpredCharismaTierAt(rank)?.effects[audience] ?? null;
}

export type CpredCharismaProblem = 'NO_ABILITY' | 'NO_CROWD' | 'BAD_VALUE';

export const CPRED_CHARISMA_PROBLEMS: Record<CpredCharismaProblem, string> = {
  NO_ABILITY: 'Ta postać nie ma Zdolności Specjalnej Efekt Charyzmy.',
  NO_CROWD: CPRED_CHARISMA_NO_CROWD,
  BAD_VALUE: 'Nie ma takiej publiczności ani takiego zastosowania.',
};

/**
 * Czy ten Test w ogóle wolno rzucić. Robienie nowych fanów nie pyta tabeli —
 * pyta o nią tylko prośba, bo tylko ona jest żądaniem, które musi pasować
 * do bieżącej rangi Efektu Charyzmy (s. 144).
 */
export function cpredCharismaProblem(
  rank: number | null,
  audience: unknown,
  purpose: unknown,
): CpredCharismaProblem | null {
  if (rank === null) return 'NO_ABILITY';
  if (!(CPRED_CHARISMA_AUDIENCES as readonly unknown[]).includes(audience)) return 'BAD_VALUE';
  if (!(CPRED_CHARISMA_PURPOSES as readonly unknown[]).includes(purpose)) return 'BAD_VALUE';
  if (
    purpose === 'favour' &&
    cpredCharismaEffect(rank, audience as CpredCharismaAudience) === null
  ) {
    return 'NO_CROWD';
  }
  return null;
}

/** Po odmowie Rocker czeka tydzień, zanim poprosi tych fanów o to samo (s. 144). */
export const CPRED_CHARISMA_REFUSAL_DAYS = 7;
