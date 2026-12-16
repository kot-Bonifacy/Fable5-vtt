import {
  CPRED_FACEDOWN_PENALTY,
  CPRED_FACEDOWN_PENALTY_LABEL,
  CPRED_GRAPPLE_PENALTY,
  CPRED_GRAPPLE_PENALTY_LABEL,
  CPRED_INTERFACE_PLUGS_NAME,
  CPRED_INTIMIDATED_STATUS_ID,
  CPRED_MOUNT_ROW_PREFIX,
  cpredDarknessModifiers,
  cpredInjuryModifiers,
  cpredSmokeIgnoredBy,
  cpredSmokeModifiers,
  cpredWorkingCyberware,
  hasRequiredCyberware,
  smokeAt,
  tokenCentre,
  type CpredAttackContext,
  type CpredCharacterData,
  type RollBreakdownEntry,
  type ScenePoint,
  type SceneView,
  type TokenView,
} from '@vtt/shared';
import { lightLevelForPreview } from './light-at.js';
import { figureSightUser } from './sight-user.js';
import { useCharacterStore } from './stores/characterStore.js';
import { useChaseStore } from './stores/chaseStore.js';
import { useCombatStore } from './stores/combatStore.js';
import { useSmokeStore } from './stores/smokeStore.js';

/**
 * Sytuacja strzelca, która zmienia rzut (16.12.2026): ta sama lista wierszy, co
 * w `attack:roll` serwera, złożona z tego, co klient i tak ma. Kubek pokazuje
 * z niej sumę rzutu. Bariery dokłada wołający, bo ich liczby zna tylko MG.
 *
 * Nowa kara w `modifiers` serwera ma mieć odpowiednik tutaj — inaczej suma na
 * kubku rozjedzie się z kartą rzutu.
 */
export function attackSituation(
  attacker: TokenView,
  data: CpredCharacterData,
  targetTokenId: string | null,
  aimPoint: ScenePoint,
  weaponRowId: string,
  scene: SceneView,
): Pick<CpredAttackContext, 'grappled' | 'drivingMoving' | 'sight'> & {
  modifiers: RollBreakdownEntry[];
} {
  const grappled =
    useCombatStore.getState().combat?.combatants.find((row) => row.tokenId === attacker.id)
      ?.grapple !== undefined;
  const modifiers: RollBreakdownEntry[] = [];
  if (grappled) {
    modifiers.push({
      label: CPRED_GRAPPLE_PENALTY_LABEL,
      value: CPRED_GRAPPLE_PENALTY,
      kind: 'situational',
    });
  }
  for (const wound of cpredInjuryModifiers(data.criticalInjuries)) {
    modifiers.push({ label: wound.label, value: wound.value, kind: 'situational' });
  }
  if (
    targetTokenId !== null &&
    attacker.statuses.includes(CPRED_INTIMIDATED_STATUS_ID) &&
    attacker.feared?.includes(targetTokenId)
  ) {
    modifiers.push({
      label: CPRED_FACEDOWN_PENALTY_LABEL,
      value: CPRED_FACEDOWN_PENALTY,
      kind: 'situational',
    });
  }
  if (!cpredSmokeIgnoredBy(data)) {
    const clouds = smokeAt(useSmokeStore.getState().smoke, tokenCentre(attacker, scene), scene);
    modifiers.push(...cpredSmokeModifiers(clouds));
  }
  modifiers.push(...cpredDarknessModifiers(lightLevelForPreview(aimPoint, scene)));

  const character = attacker.characterId
    ? (useCharacterStore.getState().characters[attacker.characterId] ?? null)
    : null;
  return {
    modifiers,
    ...(grappled ? { grappled: true } : {}),
    ...(!weaponRowId.startsWith(CPRED_MOUNT_ROW_PREFIX) && drivesByHand(attacker, data)
      ? { drivingMoving: true }
      : {}),
    sight: figureSightUser(attacker, character),
  };
}

/** Kierowca jadącego auta bez złącz interfejsu — jak `drivesMovingByHand` serwera. */
function drivesByHand(attacker: TokenView, data: CpredCharacterData): boolean {
  const seat = attacker.vehicleSeat;
  if (!seat || seat.seat !== 0) return false;
  const worn = cpredWorkingCyberware(data).map((piece) => piece.name);
  if (hasRequiredCyberware([CPRED_INTERFACE_PLUGS_NAME], worn)) return false;
  const vehicle = useChaseStore
    .getState()
    .vehicles.find((entry) => entry.id === seat.sceneVehicleId);
  return vehicle !== undefined && vehicle.speed > 0 && vehicle.status === 'racing';
}
