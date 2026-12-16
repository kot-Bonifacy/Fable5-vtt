import {
  glyphHasNightSight,
  type CharacterView,
  type CpredSightUser,
  type TokenView,
} from '@vtt/shared';
import { useSceneStore } from './stores/sceneStore.js';

/**
 * Kto patrzy z tej figury (etap 86) — ta sama reguła co na serwerze
 * (`loadFigureSenses`): kamera, wieżyczka i dron mają noktowizję z góry, a one
 * i karta bez gracza włączają optykę same, gdy scena jest ciemna. Czyta ją
 * pasek broni (`hud.ts`) i podgląd ataku (`attack-targeting.ts`).
 */
export function figureSightUser(token: TokenView, character: CharacterView | null): CpredSightUser {
  const scene = useSceneStore.getState().effectiveScene;
  const dark = scene?.id === token.sceneId && scene.visibility === 'dynamic' && scene.dark;
  const device = glyphHasNightSight(token.glyph);
  const npc = character !== null && !character.ownerId && !character.heldOwnerId;
  return { device, auto: dark && (device || npc) };
}
