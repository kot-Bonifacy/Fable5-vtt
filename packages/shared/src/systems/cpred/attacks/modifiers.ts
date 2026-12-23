import type { RollBreakdownEntry } from '../../../dice.js';
import { attachmentAttackModifiers, attachmentRangedBonusApplies } from '../attachments.js';
import {
  cpredChromeAttackModifiers,
  cpredSkillChipLevel,
  cpredSkillLevel,
} from '../chromestats.js';
import { CPRED_AIMED_SHOT_PENALTY } from '../damage.js';
import { CPRED_OBSCUREMENT_KIND } from '../environment.js';
import { CPRED_AIM_POINT_LABELS } from '../locations.js';
import { cpredSeesThroughObscurement } from '../nightsight.js';
import { cpredSheetCombatAwareness } from '../roleability.js';
import { cpredSheetWoundCondition, cpredWoundPenaltyRows } from '../rolls.js';
import { CPRED_ARMOR_PENALTY_LABEL, cpredArmorStatPenalty } from '../sheet/armor-penalty.js';
import type { CpredCharacterData } from '../sheet/data.js';
import { cpredEffectiveStats, cpredStatModifierRows } from '../stateffects.js';
import { CPRED_STAT_LABELS, type CpredStatId } from '../stats.js';
import {
  CPRED_VEHICLE_WEAK_SPOT_LABEL,
  CPRED_VEHICLE_WEAK_SPOT_PENALTY,
  CPRED_VEHICLE_WHEEL_LABEL,
  CPRED_VEHICLE_WHEEL_PENALTY,
} from '../vehicles.js';
import type { AttackAim } from './aim.js';
import { CPRED_EXCELLENT_ATTACK_BONUS, CPRED_EXCELLENT_LABEL } from './modes.js';
import type { AskedAttack } from './request.js';
import type { CpredAttackContext, CpredPlannedTarget } from './types.js';
import type { FiredWeapon } from './weapon.js';

/**
 * Wiersz Umiejętności ataku — z poziomem z czipu, gdy wyższy od wyuczonego
 * (etap 59a). Bez premii z chromu: żaden wiersz `CPRED_CHROME_MODS` nie dodaje
 * do Umiejętności broni, a celownik w oku idzie osobnym wierszem ataku.
 */
export function attackSkillRow(
  data: CpredCharacterData,
  skill: { id: string; name: string },
): RollBreakdownEntry {
  const learned = data.skills[skill.id] ?? 0;
  const level = cpredSkillLevel(data, skill.id);
  const label =
    level > learned && cpredSkillChipLevel(data, skill.id) > 0
      ? `${skill.name} (czip)`
      : level > 0
        ? skill.name
        : `${skill.name} (nietrenowana)`;
  return { label, value: level, kind: 'skill' };
}

/** Kierowca jadącego auta strzela bronią jednoręczną (zasada domowa, 21.11.2026). */
export const CPRED_DRIVING_ONE_HANDED_PENALTY = -1;
/** Kierowca jadącego auta strzela bronią dwuręczną (zasada domowa, 21.11.2026). */
export const CPRED_DRIVING_TWO_HANDED_PENALTY = -4;

/**
 * The named row a driver's ranged or thrown attack pays while the car moves
 * (`CpredAttackContext.drivingMoving`).
 */
export function cpredDrivingAttackModifier(hands: 1 | 2): RollBreakdownEntry {
  return hands === 2
    ? {
        label: 'Za kierownicą, broń dwuręczna',
        value: CPRED_DRIVING_TWO_HANDED_PENALTY,
        kind: 'situational',
      }
    : { label: 'Za kierownicą', value: CPRED_DRIVING_ONE_HANDED_PENALTY, kind: 'situational' };
}

/** Wszystko, z czego powstaje rozbicie rzutu na trafienie. */
export interface AttackRollParts {
  data: CpredCharacterData;
  skill: { id: string; name: string; stat: CpredStatId };
  asked: AskedAttack;
  fired: FiredWeapon;
  aim: AttackAim;
  target: CpredPlannedTarget;
  context: CpredAttackContext;
  wound: ReturnType<typeof cpredSheetWoundCondition>;
  awareness: ReturnType<typeof cpredSheetCombatAwareness>;
  installedCyberware: readonly string[];
}

function situational(label: string, value: number): RollBreakdownEntry {
  return { label, value, kind: 'situational' };
}

/** Rozbicie rzutu — w kolejności, w jakiej zasady dokładają modyfikatory. */
export function attackBreakdown(parts: AttackRollParts): RollBreakdownEntry[] {
  return [
    ...statRows(parts),
    ...shooterRows(parts),
    ...situationRows(parts),
    ...sightRows(parts),
    ...aimRows(parts.aim),
    ...declaredRows(parts.asked),
  ];
}

/** Cecha, to, co ją teraz zmienia, i Umiejętność. */
function statRows({ data, skill }: AttackRollParts): RollBreakdownEntry[] {
  const { name, abbr } = CPRED_STAT_LABELS[skill.stat];
  return [
    { label: `${name} (${abbr})`, value: data.stats[skill.stat], kind: 'stat' },
    // Etap 39: efekty czasowe własnymi wierszami, jak w planerze Testów —
    // „REF 8 · Lisz −3" zamiast cichej ósemki, która strzela za piątkę.
    // Etap 59a: ta sama funkcja niesie wszczepy i podłączony egzoszkielet.
    ...cpredStatModifierRows(data, skill.stat).map((row) => situational(row.label, row.value)),
    attackSkillRow(data, skill),
  ];
}

/** Co strzelec wnosi sam: jakość broni, pancerz, rany i Zmysł Walki. */
function shooterRows(parts: AttackRollParts): RollBreakdownEntry[] {
  const { data, skill, fired, wound, awareness } = parts;
  const rows: RollBreakdownEntry[] = [];
  // „Gdy atakujesz za pomocą broni doskonałej jakości, dodajesz +1 do Testów
  // ataku" (s. 244). Read off the weapon actually being fired, so a shot from
  // the launcher under an excellent rifle does not borrow the rifle's +1: the
  // quality belongs to the gun somebody bought, not to what is bolted under it.
  if (fired.resolved?.quality === 'excellent') {
    rows.push(situational(CPRED_EXCELLENT_LABEL, CPRED_EXCELLENT_ATTACK_BONUS));
  }
  // „Modyfikator pancerza: −2 REF, ZW i RUCH" (s. 185). An attack is a Check on
  // one of exactly the two Stats the column names, so the jacket is felt here
  // before anything else the shot picks up.
  const stat = cpredEffectiveStats(data)[skill.stat];
  const armorPenalty = cpredArmorStatPenalty(data.armor, skill.stat, stat);
  if (armorPenalty !== 0) rows.push(situational(CPRED_ARMOR_PENALTY_LABEL, armorPenalty));
  // Kara za rany razem z tym, co ją zawiesza (Stym, Edytor bólu) — ta sama
  // funkcja co w planerze Testów, żeby atak i Test nie liczyły jej dwojako.
  rows.push(...cpredWoundPenaltyRows(wound));
  // „Za 3 punkty dodajesz +1 do każdego wykonywanego Ataku" (s. 146). Read off
  // the sheet rather than passed in, so the client's preview and the server's
  // verdict reach the same number without a context object between them.
  if (awareness.attack > 0) {
    rows.push(situational(`Precyzyjny atak ${awareness.attack}`, awareness.attack));
  }
  return rows;
}

/** Co narzuca sytuacja: wiersze serwera, ciemność i dym, kierownica w ręku. */
function situationRows({ data, fired, context }: AttackRollParts): RollBreakdownEntry[] {
  // Stage 31: „Celownik noktowizyjny … zmniejsza do zera modyfikatory ujemne za
  // strzelanie do celu ukrytego w ciemności, dymie, mgle itp." (s. 343).
  //
  // Dropped rather than cancelled with a matching plus: the rulebook says the
  // penalty stops existing, and „Dym −4 · Noktowizor +4" on a card would be
  // arithmetic theatre. Only the *negative* ones go — a cloud somebody made
  // helpful stays helpful.
  //
  // Od 29.11.2026 to samo robi chrom w oku (Widzenie w ciemności/podczerwieni/UV,
  // s. 360), a ciemność i półmrok przy celu (`cpredDarknessModifiers`) dokłada
  // serwer z oświetlenia sceny — wcześniej rodzaj `obscurement` dawał tylko dym.
  //
  // Od 29.11.2026 (MG) liczy się tryb wzroku postaci: zeruje noktowizja
  // i termowizja, zwykłe widzenie nie — nawet z chromem w oku. Od etapu 85
  // postać musi mieć czym patrzeć w **tym** trybie: celownik na tej broni
  // (flaga `sightOn` na wierszu), chrom w oku albo gogle.
  const seesThroughObscurement = cpredSeesThroughObscurement(
    data,
    fired.hostRow,
    fired.attachments,
    context.sight,
  );
  const rows = (context.modifiers ?? [])
    .filter(
      (entry) =>
        !(seesThroughObscurement && entry.kind === CPRED_OBSCUREMENT_KIND && entry.value < 0),
    )
    .map((entry) => ({ ...entry }));
  // Zasada domowa MG z 21.11.2026: strzał i rzut zza kierownicy jadącego auta.
  // Ręka zdjęta z kierownicy do broni dwuręcznej kosztuje dużo, jedna ręka na
  // pistolecie — mało. Wręcz bez kary (MG wyłączył ją wprost).
  if (context.drivingMoving === true && !fired.melee) {
    rows.push(cpredDrivingAttackModifier(fired.resolved?.hands ?? 1));
  }
  return rows;
}

/** Dodatki na broni i chrom w oku. */
function sightRows(parts: AttackRollParts): RollBreakdownEntry[] {
  const { data, asked, fired, aim, target, installedCyberware } = parts;
  const { attachments, melee } = fired;
  const shot = { metres: target.metres, single: asked.mode === 'single', aimed: aim.aimed };
  // What is bolted to the gun, when this shot earns it: the smartgun's flat +1
  // (chrome permitting) and the scope's conditional one. Both are decided here
  // rather than baked into the resolved weapon, because both conditions are
  // facts about *this shot* — see `attachmentAttackModifiers`.
  const attachmentRows = attachmentAttackModifiers(attachments, {
    ...shot,
    melee,
    cyberware: installedCyberware,
  });
  // Etap 59a: chrom w oku — Celownik optyczny przy Celowaniu, Teleskop na
  // dystansie. Luneta, która w tym strzale dała swoje +1, wyłącza chrom z jej
  // `conflictsWith` („Nie kumuluje się z cyborgizacją Teleskop”, s. 344).
  const blockedBy = melee
    ? []
    : attachments.flatMap(({ rangedBonus }) =>
        rangedBonus && rangedBonus.bonus !== 0 && attachmentRangedBonusApplies(rangedBonus, shot)
          ? (rangedBonus.conflictsWith ?? [])
          : [],
      );
  const chromeRows = cpredChromeAttackModifiers(data, { ...shot, melee, blockedBy });
  return [...attachmentRows, ...chromeRows.map((row) => situational(row.label, row.value))];
}

/** −8 za Celowanie, słaby punkt auta i koło. */
function aimRows({ aimedAt, weakSpot, wheel }: AttackAim): RollBreakdownEntry[] {
  const rows: RollBreakdownEntry[] = [];
  if (aimedAt) {
    const point = CPRED_AIM_POINT_LABELS[aimedAt].toLowerCase();
    rows.push(situational(`Celowanie (${point})`, CPRED_AIMED_SHOT_PENALTY));
  }
  if (weakSpot) {
    rows.push(situational(CPRED_VEHICLE_WEAK_SPOT_LABEL, CPRED_VEHICLE_WEAK_SPOT_PENALTY));
  }
  if (wheel) rows.push(situational(CPRED_VEHICLE_WHEEL_LABEL, CPRED_VEHICLE_WHEEL_PENALTY));
  return rows;
}

/** To, co strzelec wpisał sam: modyfikator i Szczęście. */
function declaredRows({ modifier, luckSpent }: AskedAttack): RollBreakdownEntry[] {
  const rows: RollBreakdownEntry[] = [];
  if (modifier !== 0) rows.push(situational('Modyfikator sytuacyjny', modifier));
  if (luckSpent > 0) {
    rows.push({ label: `Szczęście (${luckSpent} pkt)`, value: luckSpent, kind: 'luck' });
  }
  return rows;
}
