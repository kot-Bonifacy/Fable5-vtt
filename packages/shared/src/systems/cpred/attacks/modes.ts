/** How the attack is being made. Melee follows from the weapon, not from here. */
export const CPRED_ATTACK_MODES = ['single', 'autofire', 'suppressive'] as const;
export type CpredAttackMode = (typeof CPRED_ATTACK_MODES)[number];

export const CPRED_ATTACK_MODE_LABELS: Record<CpredAttackMode, string> = {
  single: 'Pojedynczy strzał',
  autofire: 'Ogień ciągły',
  suppressive: 'Ogień zaporowy',
};

/**
 * One-word names for places with no room for the full ones — a chip on an
 * action-bar slot, the hint over the map. Null for a plain shot, which needs no
 * word at all: „Ciężki pistolet" already says everything.
 */
export const CPRED_ATTACK_MODE_SHORT: Record<CpredAttackMode, string | null> = {
  single: null,
  autofire: 'seria',
  suppressive: 'zapora',
};

/** Reach of a melee attack — „Atakowany cel musi znajdować się do 2 m od ciebie". */
export const CPRED_MELEE_REACH_M = 2;

/**
 * „Gdy atakujesz za pomocą broni doskonałej jakości, dodajesz +1 do Testów
 * ataku" (s. 244) — the whole of what quality is worth on the way in.
 */
export const CPRED_EXCELLENT_ATTACK_BONUS = 1;

/** How the card names the bonus, and the jam that is its opposite number. */
export const CPRED_EXCELLENT_LABEL = 'Broń doskonałej jakości';

/**
 * One sentence for „this gun is jammed", spoken by three mouths: the planner's
 * refusal, the greyed-out slot on the action bar and the chip on the sheet's
 * weapon row. Spelled once so the table hears the same thing wherever it looks.
 */
export const CPRED_JAM_REFUSAL = 'Broń się zacięła — usuń usterkę (Akcja).';

/**
 * To samo dla „tego nie masz w rękach" (etap 41), i z tego samego powodu: zdanie
 * pada w odmowie planera i na wyszarzonym slocie paska.
 *
 * Zdania są **dwa**, bo są dwie sytuacje (13.09). Przy pustych rękach broń
 * wystarczy dobyć — za darmo (s. 168). Przy innej broni w ręku dobycie jest
 * zamianą i kosztuje Akcję (limit jednej broni, decyzja MG z 29.10.2026).
 */
export const CPRED_NOT_DRAWN_REFUSAL =
  'W ręku masz inną broń — dobądź tę z ekwipunku (zamiana kosztuje Akcję).';
export const CPRED_HOLSTERED_REFUSAL = 'Broń leży w ekwipunku — dobądź ją (bez Akcji).';

/** A burst and a suppressive volley each cost an Action and ten rounds. */
export const CPRED_BURST_AMMO_COST = 10;

/** Everyone visible within this radius has to make the WILL check. */
export const CPRED_SUPPRESSIVE_RANGE_M = 25;

/** Damage of a burst before the multiplier (RAW: always 2d6). */
export const CPRED_AUTOFIRE_DAMAGE = '2k6';

/** Skill ids the combat rules name directly. */
export const CPRED_AUTOFIRE_SKILL_ID = 'autofire';
export const CPRED_EVASION_SKILL_ID = 'evasion';
export const CPRED_CONCENTRATION_SKILL_ID = 'concentration';
/** „testując ZW + Atletyka + 1k10" — everything thrown by hand (s. 177). */
export const CPRED_THROW_SKILL_ID = 'athletics';

/**
 * REF a target needs before it may jump clear of a blast or a shotgun spread:
 * „Osoba z REF 8 lub wyższym może zdecydować się na odskoczenie poza obszar
 * wybuchu" (s. 174).
 */
export const CPRED_EVADE_AREA_MIN_REF = 8;

/**
 * DV of an unopposed swing at a target with no sheet to dodge with. 13 is the
 * rulebook's „Codzienny" rung of the difficulty ladder (s. 168) — the ordinary
 * difficulty, which is what hitting an ordinary statist is.
 */
export const CPRED_EVERYDAY_DV = 13;

/**
 * The die a stand-in DV substitutes for the defender's 1d10. Half of ten: an
 * average roll, rounded the way the rest of the rules round (down).
 */
export const CPRED_PASSIVE_DIE = 5;

/** Aimed shots are single shots only (RAW: „Strzelając ogniem ciągłym, nie można Celować"). */
export function canAimInMode(mode: CpredAttackMode): boolean {
  return mode === 'single';
}
