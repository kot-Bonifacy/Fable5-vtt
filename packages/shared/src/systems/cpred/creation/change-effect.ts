import type { CompendiumEntry } from '../compendium.js';
import { formatEddies } from '../pricing.js';
import type { CpredRegistry } from '../sheet/registry.js';
import type { CreationShopRules } from '../shop.js';
import { CPRED_STAT_IDS, CPRED_STAT_LABELS, type CpredStatId } from '../stats.js';
import { creationBudget, creationPurchases, creationSpentEddies } from './basket.js';
import type { CpredCreationData } from './data.js';
import { type CpredCreationDraft, type CpredCreationMethod, creationSkillPool } from './draft.js';
import { mergeCreationDraft } from './merge.js';
import { creationSkillLimits, creationSkillPointsSpent } from './skills.js';

/** What changing the Role or the method would do to a draft (naprawa 2b). */
export interface CpredCreationChangeEffect {
  /** One line per kind of thing that goes; empty means nothing is lost. */
  lost: string[];
  /** Consequences that take nothing away: new minimums, levels to fix, money. */
  notes: string[];
}

/** Szkic przed zmianą i po niej — z tego czyta się każde zdanie niżej. */
interface DraftChange {
  current: CpredCreationDraft;
  next: CpredCreationDraft;
  data: CpredCreationData;
  registry: CpredRegistry;
  lookup: ((entryId: string) => CompendiumEntry | undefined) | undefined;
}

/** An answer shortened for a list line; the whole text is on the sheet. */
function shortAnswer(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > 48 ? `${clean.slice(0, 47)}…` : clean;
}

function statList(ids: readonly CpredStatId[], stats: CpredCreationDraft['stats']): string {
  return ids.map((id) => `${CPRED_STAT_LABELS[id].abbr} ${stats[id]}`).join(' · ');
}

function skillName(registry: CpredRegistry, skillId: string): string {
  return registry.skills.find((skill) => skill.id === skillId)?.name ?? skillId;
}

function skillList(registry: CpredRegistry, skills: readonly [string, number][]): string {
  return skills.map(([skillId, level]) => `${skillName(registry, skillId)} ${level}`).join(' · ');
}

/** Typed points are the only stats a change can really take away. */
function lostStats({ current, next }: DraftChange): string[] {
  if (current.method !== 'complete' || next.method === 'complete') return [];
  const typed = CPRED_STAT_IDS.filter(
    (id) => current.stats[id] !== undefined && next.stats[id] !== current.stats[id],
  );
  return typed.length > 0
    ? [`Rozdzielone Cechy (${typed.length}): ${statList(typed, current.stats)}.`]
    : [];
}

/**
 * The dice stay in the draft whatever happens (decyzja MG z 24.09), so a
 * Krawędziarz loses nothing — the stats are hidden or read off another
 * template, and the note says which.
 */
function rolledStatNotes({ current, next }: DraftChange): string[] {
  if (current.method !== 'edgerunner') return [];
  const rolled = CPRED_STAT_IDS.filter((id) => current.statRolls[id] !== undefined);
  if (rolled.length === 0) return [];
  if (next.method !== 'edgerunner') {
    return [
      `Wylosowane Cechy znikną z widoku, ale rzuty zostają w szkicu — wrócą po powrocie do Krawędziarza.`,
    ];
  }
  const moved = rolled.filter((id) => next.stats[id] !== current.stats[id]);
  const hidden = moved.filter((id) => next.stats[id] === undefined);
  if (hidden.length > 0) {
    return [
      `Nowa Rola nie ma szablonu Cech — wylosowane (${statList(hidden, current.stats)}) wrócą z rzutami, gdy go dostanie.`,
    ];
  }
  if (moved.length === 0) return [];
  const read = moved
    .map((id) => `${CPRED_STAT_LABELS[id].abbr} ${current.stats[id]} → ${next.stats[id]}`)
    .join(' · ');
  return [`Rzuty zostają, a Cechy czyta szablon nowej Roli: ${read}.`];
}

function lostSkills({ current, next, registry }: DraftChange): string[] {
  const lowered = Object.entries(current.skills).filter(
    ([skillId, level]) => level > 0 && (next.skills[skillId] ?? 0) < level,
  );
  if (lowered.length === 0) return [];
  const list = lowered
    .map(([skillId, level]) => {
      const after = next.skills[skillId] ?? 0;
      return `${skillName(registry, skillId)} ${level}${after > 0 ? ` → ${after}` : ''}`;
    })
    .join(' · ');
  return [`Umiejętności (${lowered.length}): ${list}.`];
}

function lostBasket({ current, next, lookup }: DraftChange): string[] {
  const basket = Object.entries(current.purchases).filter(
    ([entryId]) => next.purchases[entryId] === undefined,
  );
  if (basket.length === 0) return [];
  const pieces = basket.reduce((sum, [, qty]) => sum + qty, 0);
  const lines = lookup
    ? creationPurchases({ ...current, purchases: Object.fromEntries(basket) }, lookup)
    : [];
  if (lines.length === 0) return [`Koszyk: ${pieces} szt.`];
  const listed = lines
    .map((line) => `${line.name}${line.qty > 1 ? ` ×${line.qty}` : ''}`)
    .join(' · ');
  return [`Koszyk (${pieces} szt. za ${formatEddies(creationSpentEddies(lines))} ed): ${listed}.`];
}

function lostKitPicks({ current, next, lookup }: DraftChange): string[] {
  const lost: string[] = [];
  if (current.kitChoice !== null && next.kitChoice === null) {
    const name = lookup?.(current.kitChoice)?.name ?? current.kitChoice;
    lost.push(`Wybór z wyposażenia Roli: ${name}.`);
  }
  const picks = Object.keys(current.kitPicks).length;
  if (picks > 0 && Object.keys(next.kitPicks).length === 0) {
    lost.push(`Wybory „lub” z pakietu Roli (${picks}).`);
  }
  return lost;
}

function lostRoleAnswers({ current, next }: DraftChange): string[] {
  const answers = current.lifepath.roleAnswers.filter(
    (answer) =>
      answer.answer.trim() && !next.lifepath.roleAnswers.some((kept) => kept.id === answer.id),
  );
  if (answers.length === 0) return [];
  const list = answers.map((answer) => shortAnswer(answer.answer)).join(' · ');
  return [`Odpowiedzi Ścieżki Życia Roli (${answers.length}): ${list}.`];
}

function skillNotes({ current, next, data, registry }: DraftChange): string[] {
  const notes: string[] = [];
  const granted = Object.entries(next.skills).filter(
    ([skillId, level]) => level > (current.skills[skillId] ?? 0),
  );
  if (granted.length > 0) {
    notes.push(
      `Kreator przydzieli minima podstawowych (${granted.length}): ${skillList(registry, granted)}.`,
    );
  }
  const belowMin = Object.entries(next.skills).filter(
    ([skillId, level]) => level > 0 && level < creationSkillLimits(next, data, skillId).min,
  );
  if (belowMin.length > 0) {
    notes.push(
      `Ta metoda nie zna poziomu 1 — do podniesienia albo zdjęcia (${belowMin.length}): ${skillList(registry, belowMin)}.`,
    );
  }
  const left = (draft: CpredCreationDraft): number =>
    creationSkillPool(data, draft) - creationSkillPointsSpent(draft, data, registry);
  if (left(current) !== left(next)) {
    notes.push(`Punkty umiejętności: pozostało ${left(current)} → ${left(next)}.`);
  }
  return notes;
}

function moneyNotes({ current, next, data }: DraftChange): string[] {
  if (next.method === current.method) return [];
  const before = formatEddies(creationBudget(data, current));
  const after = formatEddies(creationBudget(data, next));
  return [`Pieniądze startowe: ${before} → ${after} ed.`];
}

/**
 * Lists what a Role or method change takes off the draft, read off the same
 * `mergeCreationDraft` the server applies — so the wizard's warning cannot
 * promise less than the write does. The wizard asks only when `lost` is not
 * empty; `notes` ride along in the same window.
 */
export function creationChangeEffect(
  current: CpredCreationDraft,
  patch: { method?: CpredCreationMethod; roleId?: string | null },
  data: CpredCreationData,
  registry: CpredRegistry,
  lookup?: (entryId: string) => CompendiumEntry | undefined,
  shopRules?: CreationShopRules,
): CpredCreationChangeEffect {
  const shop = lookup && shopRules ? { lookup, rules: shopRules } : undefined;
  const next = mergeCreationDraft(current, patch, data, registry, shop);
  if (next === null) return { lost: [], notes: [] };
  const change: DraftChange = { current, next, data, registry, lookup };
  return {
    lost: [
      ...lostStats(change),
      ...lostSkills(change),
      ...lostBasket(change),
      ...lostKitPicks(change),
      ...lostRoleAnswers(change),
    ],
    notes: [...rolledStatNotes(change), ...skillNotes(change), ...moneyNotes(change)],
  };
}
