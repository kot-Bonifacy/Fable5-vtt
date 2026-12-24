import type {
  AttackRollPayload,
  CpredAttackRequest,
  CpredCharacterData,
  SessionUser,
} from '@vtt/shared';
import type { Character, Scene } from '../../generated/prisma/client.js';
import { grappleStateForToken } from '../combat-rows.js';
import { operatedShotFor, type OperatedShot } from '../net-operated.js';
import type { RealtimeDeps } from '../registry.js';
import { requireRollableCharacter } from '../rolls/roller.js';
import { requireMountedShotAllowed } from '../vehicle-mounts.js';
import { resolveWeaponRow, type ResolvedWeaponRow } from '../weapons/rows.js';
import { lineOfFireTo, type FireContext } from './line-of-fire.js';
import type { FiringHands, Shooter } from './shooter.js';
import { aimLine, type AimLine, type AttackTarget } from './target.js';

/**
 * Strzał, zanim spadną kości (etap 92j): kto o niego prosi i wszystko, co serwer
 * o nim zmierzył. Kolejne kroki `performAttackRoll` dostają `Shot` w całości,
 * zamiast dziesięciu parametrów.
 */

export interface AttackOptions {
  campaignId: string;
  /** Whose permissions apply; a bot borrows the GM account (stage 11). */
  user: SessionUser;
  payload: AttackRollPayload<CpredAttackRequest> | undefined;
  /**
   * A defence system fired from a control node. The token shoots, the hand
   * named here rolls, and the Net Action that bought the shot has already
   * been billed — so the figure's own turn budget is left alone.
   *
   * Stage 26d puts a netrunner's whole sheet here; stage 26e puts a Demon's
   * „Wartość bojowa", which is one number standing for Stat and Skill at once.
   */
  device?: { operator?: CpredCharacterData; combatValue?: number };
  /**
   * Obrażenia trafienia rzuca serwer, gdy tylko obrońca odpowie (etap 83d:
   * Kły psa w trybie „Samodzielnie”). Nigdy z drutu.
   */
  autoDamage?: boolean;
}

/** Prośba o atak, gdy już wiadomo, czyja ręka leży na spuście. */
export interface AttackAsk {
  deps: RealtimeDeps;
  campaignId: string;
  user: SessionUser;
  payload: AttackRollPayload<CpredAttackRequest> | undefined;
  request: CpredAttackRequest;
  device: AttackOptions['device'];
  /** Figura urządzenia przejęta w Sieci (etap 70b). */
  operated: OperatedShot | null;
  /** Ręka inna niż ręka figury — z `device` albo z `operated`. */
  hands: FiringHands | undefined;
  /** Karta strzelca; `null` — strzela sama figura. */
  character: Character | null;
}

export interface Shot extends Shooter, AimLine {
  ask: AttackAsk;
  target: AttackTarget;
  scene: Scene;
  weapon: ResolvedWeaponRow;
  /** The attacker is in a Hold (stage 14d) — read from the tracker, never from the request. */
  grappled: boolean;
  fire: FireContext;
  lineOfFire: boolean;
}

/**
 * Whose attack this is.
 *
 * Stage 16b: an attack no longer has to come from a sheet. Naming no character
 * means „the token itself is the fighter", and its card supplies the numbers.
 */
export async function askOf(deps: RealtimeDeps, options: AttackOptions): Promise<AttackAsk> {
  const { campaignId, user, device } = options;
  let { payload } = options;
  const statist = typeof payload?.characterId !== 'string' || payload.characterId.length === 0;
  // Etap 70b: figura urządzenia przejęta w Sieci strzela tą samą drogą co
  // każda inna — z mapy, celownikiem i kubkiem. Uprawnieniem jest węzeł
  // (`operatorOf`), ręką Wartość bojowa urządzenia, a ceną Akcja Sieciowa
  // netrunnera zamiast Akcji figury. Lufy i Szczęścia netrunner nie wybiera.
  const operated =
    statist && !device
      ? await operatedShotFor(deps, campaignId, user, payload?.attackerTokenId)
      : null;
  if (operated && payload) {
    const request = payload.request ?? ({} as CpredAttackRequest);
    payload = {
      ...payload,
      request: { ...request, weaponRowId: operated.weaponRowId, luckSpent: 0 },
    };
  }
  return {
    deps,
    campaignId,
    user,
    payload,
    request: payload?.request ?? ({} as CpredAttackRequest),
    device,
    operated,
    hands: device ?? operated?.hands,
    character: statist
      ? null
      : await requireRollableCharacter(deps, campaignId, user, payload?.characterId),
  };
}

/** Mierzy strzał: skąd, dokąd, z czego i czy ściana nie stoi na drodze. */
export async function aimShot(
  ask: AttackAsk,
  target: AttackTarget,
  shooter: Shooter,
): Promise<Shot> {
  const { deps, campaignId, request } = ask;
  const { attacker, source, mounted } = shooter;
  const { scene } = target;
  const line = aimLine(target, attacker, ask.payload?.targetPoint);
  if (mounted) await requireMountedShotAllowed(deps, mounted, request.mode, line.aimPoint);

  const weapon = await resolveWeaponRow(
    deps,
    campaignId,
    source.data,
    request.weaponRowId,
    request.attachmentId,
  );
  const { grappled } = await grappleStateForToken(deps.ctx.prisma, scene.id, attacker.id);
  // What stands between the two of them (stage 16b). Measured here, never
  // sent: the walls do not leave the server, so the client's preview cannot
  // know and deliberately does not guess.
  const fire: FireContext = { loaded: null };
  const lineOfFire = await lineOfFireTo(deps, scene, line.origin, line.aimPoint, fire);
  return { ask, target, scene, ...shooter, weapon, ...line, grappled, fire, lineOfFire };
}
