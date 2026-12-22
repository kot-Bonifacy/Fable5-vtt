import { tokenTableName } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Combat, Combatant, Token } from '../generated/prisma/client.js';
import { RealtimeError } from './registry.js';

/**
 * Wiersze kolejki inicjatywy (etap 92i) — samo czytanie: kto stoi w walce, kto
 * kogo trzyma, czyja to figura. Bez importów z reszty stołu, więc sięga tu każdy
 * moduł; rzuty, tury i rozgłoszenia stoją w `combat.ts`.
 */

/**
 * The sheet behind a participant's figure. `bots` are the live bot profiles
 * on it — only `COMBAT_INCLUDE` loads them, and only to tell a companion from
 * the GM's NPCs (`party` in the view).
 */
type CombatantCard = { id: string; ownerId: string | null; bots?: { data: string }[] };

/**
 * A combatant row together with everything needed to render and roll it.
 *
 * `token` is nullable since stage 26c: a Black ICE „zajmuje pierwsze miejsce
 * w Kolejce Inicjatywy" (s. 205) without ever standing anywhere on the map. It
 * is the only bodiless participant so far, and every rule that reaches for a
 * figure — moving, being shot at, catching fire, being held — simply skips a
 * row that has none. `combatantName` is what the tracker paints instead.
 */
export type CombatantRow = Combatant & {
  token: (Token & { character: CombatantCard | null }) | null;
};

/** The same row, narrowed to the participants that have a figure on the map. */
export type FiguredCombatantRow = CombatantRow & {
  tokenId: string;
  token: Token & { character: CombatantCard | null };
};

export function hasFigure(row: CombatantRow): row is FiguredCombatantRow {
  return row.token !== null && row.tokenId !== null;
}

/** „Kraken" — the name of a participant with no token to read it off. */
export function combatantName(row: CombatantRow): string {
  return row.token?.name ?? row.label ?? 'Uczestnik';
}

/**
 * The same participant as a chat card names it — the figure's alias when the GM
 * gave it one (13.09). The tracker keeps `combatantName`: there
 * `filterCombatForPlayer` swaps the name per viewer, and a stored card cannot.
 */
export function combatantTableName(row: CombatantRow): string {
  return row.token ? tokenTableName(row.token, row.token.name) : combatantName(row);
}

export type CombatRow = Combat & { combatants: CombatantRow[] };

const COMBAT_INCLUDE = {
  combatants: {
    include: {
      token: {
        include: {
          character: {
            select: {
              id: true,
              ownerId: true,
              bots: { where: { archived: false }, select: { data: true } },
            },
          },
        },
      },
    },
  },
} as const;

/**
 * Who controls a participant: the token's owner, or the linked sheet's. A
 * bodiless one is the GM's — „LOD-y zawsze kontroluje MG" (s. 205).
 */
export function combatantOwnerId(row: CombatantRow): string | null {
  return row.token?.ownerId ?? row.token?.character?.ownerId ?? null;
}

/** Status ids of a token, forgiving of a column somebody hand-edited. */
export function readTokenStatuses(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * The Hold (stage 14d). Tracker state, like the initiative queue: it is
 * a statement about participants and it dies with the fight. Stored once
 * — on the Held row, pointing at the Attacker — so „kto kogo" has exactly
 * one place to be wrong.
 * ------------------------------------------------------------------ */

/** Both ends of one Hold, resolved against the roster. */
export interface GrapplePair {
  attacker: CombatantRow;
  defender: CombatantRow;
}

/** The Hold this participant is in, from either end; null when free. */
export function findGrapple(combat: CombatRow, combatant: CombatantRow): GrapplePair | null {
  if (combatant.grappledById) {
    const attacker = combat.combatants.find((row) => row.id === combatant.grappledById);
    // A dangling pointer means the Attacker left the fight; the Hold left with
    // them, and the row is tidied up the next time anything writes to it.
    return attacker ? { attacker, defender: combatant } : null;
  }
  const defender = combat.combatants.find((row) => row.grappledById === combatant.id);
  return defender ? { attacker: combatant, defender } : null;
}

/**
 * Is this token in a Hold, and is it being used as cover? Read by the attack
 * paths, which need the −2, the two-handed refusal and „Ludzka tarcza nie może
 * unikać" without dragging the whole grapple module in behind them.
 *
 * A token outside a running fight is never in a Hold: the relation only exists
 * inside combat, and ending the fight clears it (`clearGrapplesOfCombat`).
 */
export async function grappleStateForToken(
  prisma: PrismaClient,
  sceneId: string,
  tokenId: string,
): Promise<{ grappled: boolean; humanShield: boolean; shieldOf: CombatantRow | null }> {
  const free = { grappled: false, humanShield: false, shieldOf: null };
  const combat = await loadCombat(prisma, sceneId);
  if (!combat) return free;
  const combatant = combat.combatants.find((row) => row.tokenId === tokenId);
  if (!combatant) return free;
  const pair = findGrapple(combat, combatant);
  if (!pair) return free;
  return {
    grappled: true,
    // Only the Held one is ever the shield; the Attacker is the one behind it.
    humanShield: pair.defender.id === combatant.id && pair.defender.humanShield,
    shieldOf: pair.defender.humanShield && pair.attacker.id === combatant.id ? pair.defender : null,
  };
}

export async function loadCombat(prisma: PrismaClient, sceneId: string): Promise<CombatRow | null> {
  return prisma.combat.findUnique({ where: { sceneId }, include: COMBAT_INCLUDE });
}

export async function loadCombatById(prisma: PrismaClient, combatId: string): Promise<CombatRow> {
  const combat = await prisma.combat.findUnique({
    where: { id: combatId },
    include: COMBAT_INCLUDE,
  });
  if (!combat) throw new RealtimeError('COMBAT_NOT_FOUND');
  return combat;
}

export function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

/** The participant a token is playing in the fight running on its scene. */
export async function findCombatantForToken(
  prisma: PrismaClient,
  sceneId: string,
  tokenId: string,
): Promise<{ combat: CombatRow; combatant: CombatantRow } | null> {
  const combat = await loadCombat(prisma, sceneId);
  // Before round 1 the GM is still setting the fight up: there is no turn to
  // be outside of, so nothing is enforced yet.
  if (!combat || combat.round < 1) return null;
  const combatant = combat.combatants.find((row) => row.tokenId === tokenId);
  return combatant ? { combat, combatant } : null;
}
