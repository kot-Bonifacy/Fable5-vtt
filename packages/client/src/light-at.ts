import {
  ROLE_GM,
  blockingSegments,
  lightLevelAt,
  lightLevelInMask,
  sceneBoundsSegments,
  toLightSource,
  tokenCentre,
  tollingWindows,
  type LightLevel,
  type ScenePoint,
  type SceneView,
} from '@vtt/shared';
import { useAuthStore } from './stores/authStore.js';
import { useLightStore } from './stores/lightStore.js';
import { useTokenStore } from './stores/tokenStore.js';
import { useWallStore } from './stores/wallStore.js';

/**
 * Światło w punkcie ataku, jakie zna ten widz (16.12.2026) — do kary
 * „Cel w ciemności” na kubku. `null`: scena bez ciemności albo miejsce, którego
 * gracz nie widzi, więc kubek niczego nie obiecuje.
 *
 * MG trzyma lampy i ściany, więc liczy to samo co `lightLevelForRules` serwera.
 * Gracz czyta swoją maskę światła: geometrii nie dostaje, a światła ukrytej
 * figury nie zna — wtedy kubek i karta rzutu mogą się różnić i tak ma być.
 */
export function lightLevelForPreview(point: ScenePoint, scene: SceneView): LightLevel | null {
  if (scene.visibility !== 'dynamic' || !scene.dark) return null;
  const walls = useWallStore.getState();
  const light = useLightStore.getState();
  if (useAuthStore.getState().user?.role !== ROLE_GM) {
    return light.mask ? lightLevelInMask(point, light.mask, walls.polygons) : null;
  }
  const carried = Object.values(useTokenStore.getState().tokens).flatMap((token) =>
    token.light?.on && token.sceneId === scene.id
      ? [toLightSource(tokenCentre(token, scene), token.light, scene)]
      : [],
  );
  return lightLevelAt(
    point,
    [
      ...light.lights
        .filter((lamp) => lamp.enabled)
        .map((lamp) => toLightSource({ x: lamp.x, y: lamp.y }, lamp, scene)),
      ...carried,
    ],
    [...blockingSegments(walls.walls), ...sceneBoundsSegments(scene)],
    tollingWindows(walls.walls),
  );
}
