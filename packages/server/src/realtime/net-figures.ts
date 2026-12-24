import {
  CPRED_EVASION_SKILL_ID,
  CPRED_METRES_PER_MOVE_POINT,
  cpredDrawnWeapons,
  cpredSheetWithCombatValue,
  createDefaultCharacterData,
  isNetDefenseEntry,
  netDeviceFigureProfile,
  netDeviceTurnOf,
  netOperatedState,
  parseCharacterData,
  type CpredCharacterData,
  type NetOperatedFigure,
} from '@vtt/shared';
import { readSheetMoveBudget, SHEET_STATIST_WEAPON_ROW_ID, toLinkedSheet } from '../sheets.js';
import { campaignEntry } from './compendium.js';
import { loadNetDeviceGrants, type NetDeviceGrant } from './net-control.js';
import type { FullRunState } from './netice.js';
import type { RealtimeDeps } from './registry.js';
import { outsideHandsOf } from './weapons/rows.js';

/**
 * Urządzenie Sieci jako figura (etap 92p): Wartość bojowa, ruch i broń dronów
 * i wieżyczek oraz lista tych, które netrunner trzyma w ręku. Samo czytanie.
 */

/**
 * Figury, które ten run trzyma przez swoje węzły — jak je widzi belka (70b).
 *
 * Gracz dostaje do każdej kartę do podglądu strzału: broń w lufie i liczby,
 * którymi serwer rzuci (Wartość bojowa z wpisu wchodzi w `statBlock`), bez
 * reszty karty figury — ekwipunku, notatek, Ścieżki. MG karty ma i tak.
 */
export async function operatedFiguresOf(
  deps: RealtimeDeps,
  campaignId: string,
  runId: string,
  state: Pick<FullRunState, 'nodeUse' | 'deviceTurns'>,
  round: number | null,
  gm: boolean,
): Promise<NetOperatedFigure<CpredCharacterData>[]> {
  const grants = [...(await loadNetDeviceGrants(deps.ctx.prisma, campaignId)).values()].filter(
    (grant) => grant.runId === runId,
  );
  if (grants.length === 0) return [];
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { id: { in: grants.map((grant) => grant.tokenId) }, scene: { campaignId } },
    include: { character: true },
  });
  const figures: NetOperatedFigure<CpredCharacterData>[] = [];
  for (const grant of grants) {
    const token = tokens.find((entry) => entry.id === grant.tokenId);
    if (!token) continue;
    const profile = netDeviceFigureProfile(grant.deviceKind);
    const data = token.character ? parseCharacterData(token.character.data, deps.ctx.cpred) : null;
    const figure: NetOperatedFigure<CpredCharacterData> = {
      tokenId: token.id,
      sceneId: token.sceneId,
      floorId: grant.floorId,
      deviceId: grant.deviceId,
      deviceKind: grant.deviceKind,
      name: grant.deviceName,
      nodeLabel: grant.nodeLabel,
      verbs: [...profile.verbs],
      state: netOperatedState(state, grant.floorId, grant.deviceId, round),
    };
    // Obrót kamery z belki (10.12): po pierwszym kroku przyciski działają dalej.
    if (netDeviceTurnOf(state.deviceTurns, grant.floorId, grant.deviceId, round)?.turning) {
      figure.turning = true;
    }
    if (profile.moves) {
      // Etap 70c: kafel „Ruch” i zasięg marszu drona — RUCH z aktywacji
      // i to, co z niego zostało w tej Turze.
      figure.moveM = await netDeviceMoveMetres(deps, campaignId, grant);
      const turn = netDeviceTurnOf(state.deviceTurns, grant.floorId, grant.deviceId, round);
      if (turn) figure.moveLeftM = turn.moveLeftM;
    }
    const hp = token.character
      ? toLinkedSheet(token.character, deps.ctx.cpred).hp
      : token.hpMax === null
        ? null
        : { current: token.hpCurrent ?? 0, max: token.hpMax };
    if (hp) figure.hp = hp;
    if (data && profile.verbs.includes('fire')) {
      const weaponRowId = await deviceWeaponRowId(deps, campaignId, token.id);
      const row = data.weapons.find((weapon) => weapon.id === weaponRowId);
      const combatValue = await netDeviceCombatValue(deps, campaignId, grant);
      const firing =
        combatValue !== undefined ? cpredSheetWithCombatValue(data, combatValue) : data;
      if (row) figure.weaponRowId = row.id;
      if (
        combatValue === undefined &&
        data.statBlock?.combatValue == null &&
        (data.statBlock?.weaponSkill ?? 0) <= 0 &&
        Object.entries(data.skills).every(
          ([id, level]) => id === CPRED_EVASION_SKILL_ID || level <= 0,
        )
      ) {
        figure.noCombatValue = true;
      }
      if (!gm) {
        figure.sheet = {
          ...createDefaultCharacterData(),
          stats: { ...firing.stats, luck: 0 },
          skills: firing.skills,
          statBlock: firing.statBlock,
          weapons: row ? [row] : [],
          hpCurrent: firing.hpCurrent,
          luckCurrent: 0,
          criticalInjuries: firing.criticalInjuries,
        };
      }
    }
    figures.push(figure);
  }
  return figures;
}

/**
 * Wartość bojowa przejętego urządzenia z wpisu systemu obronnego: najpierw
 * obszar straży przypięty do figury (etap 51), potem wpis urządzenia
 * w Architekturze. Brak — rozstrzyga karta figury (statysta ma ją w bloku
 * statystyk, pełna karta NPC-a strzela własną Umiejętnością).
 */
export async function netDeviceCombatValue(
  deps: RealtimeDeps,
  campaignId: string,
  grant: Pick<NetDeviceGrant, 'tokenId' | 'entryId'>,
): Promise<number | undefined> {
  for (const entry of await netDeviceEntries(deps, campaignId, grant)) {
    if (entry.combatValue !== undefined) return entry.combatValue;
  }
  return undefined;
}

/**
 * Wpisy systemu obronnego przejętej figury w kolejności źródeł: obszar straży
 * przypięty do figury (etap 51), potem wpis urządzenia w Architekturze.
 */
async function netDeviceEntries(
  deps: RealtimeDeps,
  campaignId: string,
  grant: Pick<NetDeviceGrant, 'tokenId' | 'entryId'>,
) {
  const zone = await deps.ctx.prisma.defenseZone.findFirst({
    where: { tokenId: grant.tokenId },
    select: { entryId: true },
  });
  const entries = [];
  for (const entryId of [zone?.entryId, grant.entryId]) {
    if (!entryId) continue;
    const entry = await campaignEntry(deps, campaignId, entryId);
    if (entry && isNetDefenseEntry(entry)) entries.push(entry);
  }
  return entries;
}

/**
 * Metry, które daje aktywacja przejętej figury, która jeździ (etap 70c): RUCH
 * z wpisu systemu obronnego („RUCH 8”, ta sama kolejność źródeł co Wartość
 * bojowa), a bez wpisu — z karty figury, jak Akcja Ruchu postaci (RUCH × 2,
 * `readSheetMoveBudget`). Figura bez żadnego z nich stoi (0).
 */
export async function netDeviceMoveMetres(
  deps: RealtimeDeps,
  campaignId: string,
  grant: Pick<NetDeviceGrant, 'tokenId' | 'entryId'>,
): Promise<number> {
  for (const entry of await netDeviceEntries(deps, campaignId, grant)) {
    if (entry.move !== undefined) return Math.max(0, entry.move) * CPRED_METRES_PER_MOVE_POINT;
  }
  const token = await deps.ctx.prisma.token.findUnique({
    where: { id: grant.tokenId },
    include: { character: true },
  });
  if (!token?.character) return 0;
  return Math.max(0, readSheetMoveBudget(token.character, deps.ctx.cpred).metresPerMove);
}

/**
 * The barrel a device fires with. A turret statted from the token menu carries
 * exactly one row, the statist's, and that stays the answer. A figure with a
 * full NPC card — every drone of a scene template (66b) — has its weapons under
 * ordinary row ids, so it fires the one it holds, by the same rule a shooter at
 * the map follows (`cpredDrawnWeapons`, 29.10). Before 07.11 such a drone
 * refused every shot with `UNKNOWN_WEAPON`.
 */
export async function deviceWeaponRowId(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
): Promise<string> {
  const token = await deps.ctx.prisma.token.findUnique({
    where: { id: tokenId },
    include: { character: true },
  });
  if (!token?.character) return SHEET_STATIST_WEAPON_ROW_ID;
  const data = parseCharacterData(token.character.data, deps.ctx.cpred);
  if (data.weapons.some((row) => row.id === SHEET_STATIST_WEAPON_ROW_ID)) {
    return SHEET_STATIST_WEAPON_ROW_ID;
  }
  const held = cpredDrawnWeapons(data, await outsideHandsOf(deps, campaignId, data))[0];
  return held?.id ?? SHEET_STATIST_WEAPON_ROW_ID;
}
