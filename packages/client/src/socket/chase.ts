import type {
  ChaseIntent,
  ChaseObstacleChoice,
  ChaseObstacleSpawnPayload,
  ChaseObstacleView,
  ChasePlacePayload,
  ChasePlanAnswer,
  ChasePlanAnswerPayload,
  ChasePlanEntry,
  ChasePlanEvent,
  ChasePlanPayload,
  ChaseRestorePayload,
  SceneVehicleView,
  VehicleAllowDriverPayload,
  VehicleCreatePayload,
  VehicleDrivePayload,
  VehicleDriveResult,
  VehicleExitPayload,
  VehicleRenamePayload,
  VehicleSeatPayload,
  VehicleUpdatePayload,
  VehicleView,
} from '@vtt/shared';
import { emitSceneAck } from './connection.js';

/** Pojazdy na scenie i pościg. */

/** Etap 65a: pojazdy — MG zakłada, zmienia i kasuje, właściciel karty nazywa. */
export const createVehicle = (payload: VehicleCreatePayload) =>
  emitSceneAck<VehicleView>('vehicle:create', payload);
export const updateVehicle = (vehicleId: string, patch: VehicleUpdatePayload['patch']) =>
  emitSceneAck<VehicleView>('vehicle:update', { vehicleId, patch });
export const deleteVehicle = (vehicleId: string) => emitSceneAck('vehicle:delete', { vehicleId });
export const renameVehicle = (payload: VehicleRenamePayload) =>
  emitSceneAck<VehicleView>('vehicle:rename', payload);

/** Etap 65b: auta na scenie pościgu — MG stawia, przesuwa i zdejmuje. */
export const placeChaseVehicle = (payload: ChasePlacePayload) =>
  emitSceneAck<SceneVehicleView>('chase:place', payload);
export const moveChaseVehicle = (sceneVehicleId: string, x: number, y: number, ram = false) =>
  emitSceneAck<SceneVehicleView>('chase:move', {
    sceneVehicleId,
    x,
    y,
    ...(ram ? { ram: true } : {}),
  });
export const removeChaseVehicle = (sceneVehicleId: string) =>
  emitSceneAck('chase:remove', { sceneVehicleId });
/** Figura siada w fotelu (gracz własną, MG każdą). */
export const seatInVehicle = (payload: VehicleSeatPayload) => emitSceneAck('vehicle:seat', payload);
export const exitVehicle = (payload: VehicleExitPayload) => emitSceneAck('vehicle:exit', payload);
/** Właściciel auta (albo MG) daje karcie kierownicę albo ją odbiera. */
export const allowVehicleDriver = (payload: VehicleAllowDriverPayload) =>
  emitSceneAck<SceneVehicleView>('vehicle:allow-driver', payload);
/** Etap 65c: silnik (kierowca w walce za Akcję), Nitro, a u MG powrót i kontrola. */
export const setVehicleEngine = (sceneVehicleId: string, on: boolean) =>
  emitSceneAck<SceneVehicleView>('vehicle:engine', { sceneVehicleId, on });
/** Etap 72: ruch auta w turze kierowcy — pedał, pas i wybór przy zderzeniu. */
export const driveVehicle = (payload: VehicleDrivePayload) =>
  emitSceneAck<VehicleDriveResult>('vehicle:drive', payload);
/** „Mistrz prostej” (21.11): auto jedzie prosto, tura przechodzi dalej, w następnej rundzie bez Wyścigu. */
export const declareStraightMaster = (sceneVehicleId: string) =>
  emitSceneAck<{ vehicle: SceneVehicleView }>('vehicle:straight', { sceneVehicleId });
export const fireVehicleNitro = (sceneVehicleId: string) =>
  emitSceneAck<SceneVehicleView>('vehicle:nitro', { sceneVehicleId });
/** MG (03.11): pełne zbiorniki Nitro i pełna wyrzutnia kolczatki. */
export const refillVehicle = (sceneVehicleId: string) =>
  emitSceneAck<SceneVehicleView>('vehicle:refill', { sceneVehicleId });
/** MG: auto wraca do pościgu — z okna „Pościg” (72f2) na pasie, przy krawędzi, z prędkością. */
export const restoreChaseVehicle = (
  sceneVehicleId: string,
  entry: Omit<ChaseRestorePayload, 'sceneVehicleId'> = {},
) => emitSceneAck<SceneVehicleView>('chase:restore', { sceneVehicleId, ...entry });
/** MG (72f2): prędkość auta w walce albo jego własna prędkość startowa przed walką. */
export const setChaseSpeed = (sceneVehicleId: string, speed: number | null) =>
  emitSceneAck<SceneVehicleView>('chase:set-speed', { sceneVehicleId, speed });
/** MG (72f2): auto, którego trzyma się kadr (`null` — reguła domyślna). */
export const setChaseAnchor = (sceneId: string, vehicleId: string | null) =>
  emitSceneAck('chase:anchor', { sceneId, vehicleId });
/** MG (etap 72f3): cały plan rund sceny — odpowiedź niesie go ze stanem. */
export const setChasePlan = (sceneId: string, plan: ChasePlanEvent[]) =>
  emitSceneAck<{ plan: ChasePlanEntry[] }>('chase:plan', {
    sceneId,
    plan,
  } satisfies ChasePlanPayload);
/** MG (etap 72f3): „Wypuść”, „Pomiń” albo „Odłóż o rundę” na karcie planu. */
export const answerChasePlan = (messageId: number, answer: ChasePlanAnswer) =>
  emitSceneAck('chase:plan-answer', { messageId, answer } satisfies ChasePlanAnswerPayload);
/** MG: auto ucieka z pościgu (zaległość z 04.11) — jak wyjazd za przednią krawędź. */
export const escapeChaseVehicle = (sceneVehicleId: string) =>
  emitSceneAck<SceneVehicleView>('chase:escape', { sceneVehicleId });
/** MG (etap 72e): zamiar auta NPC-a dla autopilota i hamulec autopilota sceny. */
export const setChaseIntent = (
  sceneVehicleId: string,
  intent: ChaseIntent,
  targetId: string | null = null,
) => emitSceneAck('chase:intent', { sceneVehicleId, intent, targetId });
export const setChaseAutopilot = (sceneId: string, on: boolean) =>
  emitSceneAck('chase:autopilot', { sceneId, on });
export const restoreVehicleControl = (sceneVehicleId: string) =>
  emitSceneAck<SceneVehicleView>('vehicle:control', { sceneVehicleId });
/** Etap 65d2: Manewr kierowcy, wezwanie MG do Manewru, przeładowanie broni pokładowej. */
export const performVehicleManeuver = (sceneVehicleId: string, maneuverId: string) =>
  emitSceneAck<SceneVehicleView>('vehicle:maneuver', { sceneVehicleId, maneuverId });
export const callVehicleManeuver = (sceneVehicleId: string, maneuverId: string | null) =>
  emitSceneAck<SceneVehicleView>('vehicle:maneuver-call', { sceneVehicleId, maneuverId });
export const reloadVehicleMount = (sceneVehicleId: string, upgradeRowId: string) =>
  emitSceneAck<SceneVehicleView>('vehicle:mount-reload', { sceneVehicleId, upgradeRowId });
/** Etap 65e: przeszkody MG, wybór kierowcy przed przeszkodą i wyrzutnia kolczatki. */
export const spawnChaseObstacle = (payload: ChaseObstacleSpawnPayload) =>
  emitSceneAck<ChaseObstacleView>('chase:obstacle-spawn', payload);
export const removeChaseObstacle = (obstacleId: string) =>
  emitSceneAck('chase:obstacle-remove', { obstacleId });
export const answerChaseObstacle = (obstacleId: string, choice: ChaseObstacleChoice) =>
  emitSceneAck<SceneVehicleView>('chase:obstacle-answer', { obstacleId, choice });
/** Przegląd 03.11: stojące auto (wrak, zgaszony silnik) przed zderzakiem — wybór kierowcy. */
export const answerChaseVehicle = (sceneVehicleId: string, choice: ChaseObstacleChoice) =>
  emitSceneAck<SceneVehicleView>('chase:vehicle-answer', { sceneVehicleId, choice });
export const dropVehicleSpikes = (sceneVehicleId: string) =>
  emitSceneAck<SceneVehicleView>('vehicle:spikes', { sceneVehicleId });
