import {
  chaseBodyContains,
  type ChaseObstacleView,
  type CombatView,
  ROLE_GM,
  type ScenePoint,
  type SceneVehicleView,
  type SceneView,
  seatAtPoint,
  type TokenView,
} from '@vtt/shared';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { seatInVehicle } from '../../socket.js';
import { shootVehicleAt } from '../../hud.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useAimMenuStore } from '../../stores/aimMenuStore.js';
import { useChaseStore } from '../../stores/chaseStore.js';
import { chaseErrorText, seatableFigure } from '../ChaseVehicleMenu.js';
import { clearNotices, notifyRefusal } from '../../notices.js';

/**
 * Przeszkody na scenie pościgu (etap 65e): klik MG w przeszkodę otwiera jej
 * menu. Wypuszcza się je z okna „Pościg” (72f2, pas i odległość — decyzja MG
 * 21.11: bez klikania w drogę). Gracz przeszkody nie klika — widzi ją i tyle.
 */
export function obstacleClickAt(
  worldX: number,
  worldY: number,
  toClient: (point: ScenePoint) => ScenePoint | null,
  obstacleAt: (x: number, y: number) => ChaseObstacleView | null,
): boolean {
  const scene = useSceneStore.getState().scene;
  if (!scene || scene.kind !== 'chase') return false;
  if (useAuthStore.getState().user?.role !== ROLE_GM) return false;
  const obstacle = obstacleAt(worldX, worldY);
  if (!obstacle) return false;
  const client = toClient({ x: worldX, y: worldY });
  if (client) useChaseStore.getState().openObstacleMenu(obstacle.id, client.x, client.y);
  return true;
}

/** Auto pościgu pod punktem mapy (wierzchnie pierwsze) — `null` poza pościgiem. */
function chaseVehicleAt(worldX: number, worldY: number): SceneVehicleView | null {
  const scene = useSceneStore.getState().scene;
  if (!scene || scene.kind !== 'chase') return null;
  const point = { x: worldX, y: worldY };
  const direction = scene.chase.direction;
  const grid = scene.grid.sizePx;
  return (
    [...useChaseStore.getState().vehicles]
      .reverse()
      .find((entry) => chaseBodyContains(entry, entry, direction, grid, point)) ?? null
  );
}

/**
 * Prawy klik w auto (04.11.2026, decyzja MG): zawsze menu auta — u MG i gracza,
 * z bronią w ręku czy bez. Lewy klik z bronią strzela.
 */
export function vehicleMenuAt(
  worldX: number,
  worldY: number,
  clientX: number,
  clientY: number,
): boolean {
  const vehicle = chaseVehicleAt(worldX, worldY);
  if (!vehicle) return false;
  useChaseStore.getState().openMenu(vehicle.id, clientX, clientY);
  return true;
}

/**
 * Klik w auto na scenie pościgu (etap 65b). Wolny fotel pod kursorem i figura
 * do posadzenia (prowadzona albo jedyna własna) — siada; reszta auta — menu.
 */
export function vehicleClickAt(
  worldX: number,
  worldY: number,
  toClient: (point: ScenePoint) => ScenePoint | null,
): boolean {
  const scene = useSceneStore.getState().scene;
  const vehicle = chaseVehicleAt(worldX, worldY);
  if (!scene || scene.kind !== 'chase' || !vehicle) return false;
  const point = { x: worldX, y: worldY };
  const direction = scene.chase.direction;
  const grid = scene.grid.sizePx;
  const tokens = useTokenStore.getState().tokens;
  const user = useAuthStore.getState().user;
  const isGm = user?.role === ROLE_GM;
  const seat = seatAtPoint(vehicle, vehicle, direction, grid, point);
  const taken = Object.values(tokens).some(
    (token) => token.vehicleSeat?.sceneVehicleId === vehicle.id && token.vehicleSeat.seat === seat,
  );
  const figure = seatableFigure(
    tokens,
    scene.id,
    useSelectionStore.getState().tokenId,
    user?.id ?? null,
    isGm,
  );
  const free = seat !== null && !taken && figure !== null;
  const sit = () => {
    void seatInVehicle({ tokenId: figure!.id, sceneVehicleId: vehicle.id, seat: seat! }).then(
      (ack) => {
        if (ack.ok) clearNotices('chase');
        else notifyRefusal('chase', chaseErrorText(ack.error));
      },
    );
    return true;
  };
  // Pieszy z bronią w ręku klikiem w wolny fotel wsiada, nie strzela (04.11.2026,
  // decyzja MG) — w auto strzela klikiem w kadłub poza wolnym fotelem.
  if (free && !figure.vehicleSeat) return sit();
  // Broń w ręku (65d1): klik w cudze auto to strzał w nie, jak w osłonę.
  const client = toClient(point);
  if (client) useAimMenuStore.getState().placeAt(client.x, client.y);
  if (shootVehicleAt(vehicle.id, point)) return true;
  if (free) return sit();
  // Menu auta tylko z prawego przycisku (`vehicleMenuAt`, decyzja MG 21.11):
  // lewy w figurę w fotelu ją zaznacza, a dwuklik otwiera kartę — jak na każdej
  // scenie. Lewy w kadłub nic nie robi, ale klik jest zużyty, żeby prowadzona
  // figura nie ruszyła marszem na pole auta.
  return true;
}

/**
 * Czy gracz może ciągnąć to auto (65c, od etapu 72 tylko poza walką) — to samo
 * pytanie, które zada serwer, żeby kursor nie obiecywał jazdy, której nie
 * będzie: figura gracza za kierownicą, auto w kadrze, silnik i kontrola. W walce
 * auto prowadzi się gazem, hamulcem i pasem (`vehicle:drive`), nie myszą.
 */
export function driverDragLimit(
  vehicle: SceneVehicleView,
  tokens: Record<string, TokenView>,
  combat: CombatView | null,
  userId: string | null,
  scene: SceneView | null,
): number | null | false {
  const driver = Object.values(tokens).find(
    (token) => token.vehicleSeat?.sceneVehicleId === vehicle.id && token.vehicleSeat?.seat === 0,
  );
  if (!driver || !userId || driver.ownerId !== userId || !scene) return false;
  if (vehicle.status !== 'racing' || !vehicle.started || vehicle.control !== 'driver') return false;
  return combat ? false : null;
}
