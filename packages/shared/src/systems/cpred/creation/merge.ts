import { sanitizeTokenImageUrl } from '../../../tokens.js';
import { clearRoleAnswers, validateLifepath } from '../lifepath.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { type CreationShopContext, creationBasketForRole } from './basket.js';
import { type CpredCreationData, creationRole } from './data.js';
import { CREATION_NAME_MAX_LENGTH, type CpredCreationDraft } from './draft.js';
import {
  isCreationMethod,
  isCreationStep,
  readSkillPatch,
  readSkillSpecialties,
  readStatPatch,
} from './read-draft.js';
import { readKitPicks } from './role-kit.js';
import { creationAvailableSkills, creationWithSkillMinima } from './skills.js';
import { creationRolledStats } from './stats.js';

// ────────────────────────────── łatka szkicu ──────────────────────────────

/** Z czym wpisuje się pole łaty; `next` to szkic budowany pole po polu. */
interface DraftMerge {
  current: CpredCreationDraft;
  next: CpredCreationDraft;
  data: CpredCreationData;
  registry: CpredRegistry;
  shop: CreationShopContext | undefined;
}

/** Wpisuje jedno pole łaty do `next`; `false` odrzuca całą łatę. */
type DraftField = (value: unknown, merge: DraftMerge) => boolean;

/** Pole pisze tylko serwer — łata, która je niesie, przepada. */
const serverOnly: DraftField = () => false;
/** Pole w łacie nic nie znaczy i nie przeszkadza. */
const ignored: DraftField = () => true;

/** Pole „tak / nie”. */
function flag(key: 'placeToken' | 'skipPurchases'): DraftField {
  return (value, { next }) => {
    if (typeof value !== 'boolean') return false;
    next[key] = value;
    return true;
  };
}

function mergeMethod(value: unknown, { current, next }: DraftMerge): boolean {
  if (!isCreationMethod(value)) return false;
  if (value !== current.method) {
    // The GM chose the method with the consent (24.09); only `creation:terms`
    // changes it, and it unfixes the draft for that one merge.
    if (current.methodFixed) return false;
    next.stats = {};
    // The two methods shop with different money (500 vs 2550 ed), so a basket
    // filled under one of them is not a bill the other agreed to.
    next.purchases = {};
    // Wyposażenie Roli gratis ma tylko Kompletny Pakiet (etap 47a), a pakiet
    // Roli z wyborami „lub” — tylko Krawędziarz (etap 71g1).
    next.kitChoice = null;
    next.kitPicks = {};
  }
  next.method = value;
  return true;
}

function mergeRole(value: unknown, { current, next, data, shop }: DraftMerge): boolean {
  if (value !== null && typeof value !== 'string') return false;
  if (value !== null && creationRole(data, value) === null) return false;
  if (value !== current.roleId) {
    next.stats = {};
    // „Jakim rodzajem Solo jesteś?" means nothing on a Netrunner's sheet, so
    // the Role's own Lifepath answers go with the Role. The general half —
    // culture, family, enemies — is the character's and stays.
    next.lifepath = clearRoleAnswers(next.lifepath);
    // A Medyk's medbag is not a Solo's to buy at session zero (naprawa 3b).
    if (shop) next.purchases = creationBasketForRole(next.purchases, value, shop);
    // Strzelba Solo nie jest wyborem Medyka (etap 47a).
    next.kitChoice = null;
    next.kitPicks = {};
  }
  next.roleId = value;
  return true;
}

function mergeKitChoice(value: unknown, { next, data }: DraftMerge): boolean {
  if (value !== null) {
    if (typeof value !== 'string' || next.method !== 'complete' || next.roleId === null) {
      return false;
    }
    if (!(data.roleKits[next.roleId]?.choose ?? []).includes(value)) return false;
  }
  next.kitChoice = value;
  return true;
}

/**
 * Jedno pole szkicu — jeden sposób, w jaki łata je pisze (etap 92m). Pole bez
 * wiersza nie skompiluje się. **Kolejność wierszy jest kolejnością pracy**:
 * metoda i Rola kasują to, co unieważniają, więc stoją przed polami, które
 * czytają się już przy nowej metodzie i Roli.
 */
const DRAFT_FIELDS: Record<keyof CpredCreationDraft, DraftField> = {
  // The basket is the server's ledger, not a form field — see `purchases`.
  purchases: serverOnly,
  // The GM's terms (24.09) are written by the server alone.
  skillPool: serverOnly,
  methodFixed: serverOnly,
  schemaVersion: ignored,
  // Kości rzuca serwer (`creation:roll`); łata ich nie rusza.
  statRolls: ignored,

  step: (value, { next }) => {
    if (!isCreationStep(value)) return false;
    next.step = value;
    return true;
  },
  method: mergeMethod,
  roleId: mergeRole,
  kitPicks: (value, { next, data }) => {
    const picks = readKitPicks(value, next, data);
    if (picks === null) return false;
    next.kitPicks = picks;
    return true;
  },
  kitChoice: mergeKitChoice,
  statRankId: (value, { next, data }) => {
    if (typeof value !== 'string' || !data.statRanks.some((rank) => rank.id === value)) {
      return false;
    }
    next.statRankId = value;
    return true;
  },
  stats: (value, { next, data }) => {
    // Krawędziarz rolls; only Kompletny Pakiet writes its own numbers.
    if (next.method !== 'complete') return false;
    const stats = readStatPatch(value, data);
    if (stats === null) return false;
    next.stats = stats;
    return true;
  },
  skills: (value, { next, data, registry }) => {
    const skills = readSkillPatch(value, data, registry);
    if (skills === null) return false;
    next.skills = skills;
    return true;
  },
  skillSpecialties: (value, { next, registry }) => {
    const specialties = readSkillSpecialties(value, registry);
    if (specialties === null) return false;
    next.skillSpecialties = specialties;
    return true;
  },
  lifepath: (value, { next }) => {
    // Every Lifepath field is prose the player may rewrite („odpowiednio zmień
    // wynik", s. 44), so the patch is cleaned rather than refused. What the
    // *server* rolls comes in through `creation:lifepath-roll`, not through here.
    next.lifepath = validateLifepath(value, []);
    return true;
  },
  name: (value, { next }) => {
    if (typeof value !== 'string') return false;
    next.name = value.slice(0, CREATION_NAME_MAX_LENGTH);
    return true;
  },
  portraitUrl: (value, { next }) => {
    // Same rule as a sheet's portrait (stage 07): a local upload path or
    // nothing at all — never a URL somebody else's server can serve.
    const portraitUrl = sanitizeTokenImageUrl(value ?? null);
    if (portraitUrl === undefined) return false;
    next.portraitUrl = portraitUrl;
    return true;
  },
  placeToken: flag('placeToken'),
  skipPurchases: flag('skipPurchases'),
  skillMinimaAuto: (value, { next }) => {
    // An older draft accepts the balance once; switching it back off would
    // only let a basic skill slip below the floor the finish refuses anyway.
    if (value !== true) return false;
    next.skillMinimaAuto = true;
    return true;
  },
};

/**
 * Merges a client patch into the stored draft.
 *
 * Two things here are integrity, not tidiness:
 *
 *  - **A Krawędziarz's stats never come off a patch.** They are read out of the
 *    Role template by `creation:roll` on the server; a client that could write
 *    them would be rolling its own dice. Kompletny Pakiet buys its stats, so
 *    there the patch is the only way in — and the pool is checked at the end.
 *  - **Changing the Role or the method wipes what it invalidates** — a skill
 *    bought off one Role's list is not on another's — **but never the dice.**
 *    A player rolls each stat once (decyzja MG z 24.09), so the faces in
 *    `statRolls` outlive every Role and method change and a Krawędziarz's
 *    stats are re-read from them off the current Role's template. Wiping them
 *    would make „change the Role and back" a free re-roll.
 */
export function mergeCreationDraft(
  current: CpredCreationDraft,
  patch: Record<string, unknown>,
  data: CpredCreationData,
  registry: CpredRegistry,
  /**
   * The basket's catalogue and shelf rules (naprawa 3b). A Role change takes
   * off the previous Role's tools — only when these are given, because a caller
   * without a catalogue cannot tell a medbag from a flashlight.
   */
  shop?: CreationShopContext,
): CpredCreationDraft | null {
  const next: CpredCreationDraft = {
    ...current,
    stats: { ...current.stats },
    statRolls: { ...current.statRolls },
    skills: { ...current.skills },
    skillSpecialties: { ...current.skillSpecialties },
    purchases: { ...current.purchases },
  };
  const merge: DraftMerge = { current, next, data, registry, shop };
  for (const key of Object.keys(DRAFT_FIELDS) as (keyof CpredCreationDraft)[]) {
    if (key in patch && !DRAFT_FIELDS[key](patch[key], merge)) return null;
  }

  // A Krawędziarz's stats are a pure function of the Role and the dice, so a
  // Role or method change reads them again instead of losing them.
  if (
    next.method === 'edgerunner' &&
    (next.method !== current.method || next.roleId !== current.roleId)
  ) {
    next.stats = creationRolledStats(next, data);
  }

  // A Role or method change may have orphaned skills; drop them rather than
  // leave the wizard showing a bill for rows it no longer displays.
  const allowed = new Set(creationAvailableSkills(next, data, registry));
  next.skills = Object.fromEntries(
    Object.entries(next.skills).filter(([skillId]) => allowed.has(skillId)),
  );
  // After the filter: a Krawędziarz gets his minimums the moment a Role gives
  // him a list, and no patch can take a basic skill under the floor.
  return next.skillMinimaAuto ? creationWithSkillMinima(next, data, registry) : next;
}
