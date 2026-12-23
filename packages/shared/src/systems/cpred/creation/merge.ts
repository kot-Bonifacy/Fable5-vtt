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

  // The basket is the server's ledger, not a form field — see `purchases`.
  if ('purchases' in patch) return null;
  // The GM's terms (24.09) are written by the server alone.
  if ('skillPool' in patch || 'methodFixed' in patch) return null;

  if ('step' in patch) {
    const step = patch.step;
    if (!isCreationStep(step)) return null;
    next.step = step;
  }
  if ('method' in patch) {
    const method = patch.method;
    if (!isCreationMethod(method)) return null;
    // The GM chose the method with the consent (24.09); only `creation:terms`
    // changes it, and it unfixes the draft for that one merge.
    if (current.methodFixed && method !== current.method) return null;
    if (method !== current.method) {
      next.stats = {};
      // The two methods shop with different money (500 vs 2550 ed), so a basket
      // filled under one of them is not a bill the other agreed to.
      next.purchases = {};
      // Wyposażenie Roli gratis ma tylko Kompletny Pakiet (etap 47a), a pakiet
      // Roli z wyborami „lub” — tylko Krawędziarz (etap 71g1).
      next.kitChoice = null;
      next.kitPicks = {};
    }
    next.method = method;
  }
  if ('roleId' in patch) {
    const roleId = patch.roleId;
    if (roleId !== null && typeof roleId !== 'string') return null;
    if (roleId !== null && creationRole(data, roleId) === null) return null;
    if (roleId !== current.roleId) {
      next.stats = {};
      // „Jakim rodzajem Solo jesteś?" means nothing on a Netrunner's sheet, so
      // the Role's own Lifepath answers go with the Role. The general half —
      // culture, family, enemies — is the character's and stays.
      next.lifepath = clearRoleAnswers(next.lifepath);
      // A Medyk's medbag is not a Solo's to buy at session zero (naprawa 3b).
      if (shop) next.purchases = creationBasketForRole(next.purchases, roleId, shop);
      // Strzelba Solo nie jest wyborem Medyka (etap 47a).
      next.kitChoice = null;
      next.kitPicks = {};
    }
    next.roleId = roleId;
  }
  if ('kitPicks' in patch) {
    const picks = readKitPicks(patch.kitPicks, next, data);
    if (picks === null) return null;
    next.kitPicks = picks;
  }
  if ('kitChoice' in patch) {
    const choice = patch.kitChoice;
    if (choice !== null) {
      if (typeof choice !== 'string' || next.method !== 'complete' || next.roleId === null) {
        return null;
      }
      if (!(data.roleKits[next.roleId]?.choose ?? []).includes(choice)) return null;
    }
    next.kitChoice = choice ?? null;
  }
  if ('statRankId' in patch) {
    const rankId = patch.statRankId;
    if (typeof rankId !== 'string' || !data.statRanks.some((rank) => rank.id === rankId)) {
      return null;
    }
    next.statRankId = rankId;
  }
  if ('stats' in patch) {
    // Krawędziarz rolls; only Kompletny Pakiet writes its own numbers.
    if (next.method !== 'complete') return null;
    const stats = readStatPatch(patch.stats, data);
    if (stats === null) return null;
    next.stats = stats;
  }
  if ('skills' in patch) {
    const skills = readSkillPatch(patch.skills, data, registry);
    if (skills === null) return null;
    next.skills = skills;
  }
  if ('skillSpecialties' in patch) {
    const specialties = readSkillSpecialties(patch.skillSpecialties, registry);
    if (specialties === null) return null;
    next.skillSpecialties = specialties;
  }
  if ('lifepath' in patch) {
    // Every Lifepath field is prose the player may rewrite („odpowiednio zmień
    // wynik", s. 44), so the patch is cleaned rather than refused. What the
    // *server* rolls comes in through `creation:lifepath-roll`, not through here.
    next.lifepath = validateLifepath(patch.lifepath, []);
  }
  if ('name' in patch) {
    if (typeof patch.name !== 'string') return null;
    next.name = patch.name.slice(0, CREATION_NAME_MAX_LENGTH);
  }
  if ('portraitUrl' in patch) {
    // Same rule as a sheet's portrait (stage 07): a local upload path or
    // nothing at all — never a URL somebody else's server can serve.
    const portraitUrl = sanitizeTokenImageUrl(patch.portraitUrl ?? null);
    if (portraitUrl === undefined) return null;
    next.portraitUrl = portraitUrl;
  }
  if ('placeToken' in patch) {
    if (typeof patch.placeToken !== 'boolean') return null;
    next.placeToken = patch.placeToken;
  }
  if ('skipPurchases' in patch) {
    if (typeof patch.skipPurchases !== 'boolean') return null;
    next.skipPurchases = patch.skipPurchases;
  }
  if ('skillMinimaAuto' in patch) {
    // An older draft accepts the balance once; switching it back off would
    // only let a basic skill slip below the floor the finish refuses anyway.
    if (patch.skillMinimaAuto !== true) return null;
    next.skillMinimaAuto = true;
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
