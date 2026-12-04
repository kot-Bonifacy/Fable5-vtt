import { useMemo } from 'react';
import {
  CPRED_MELEE_REACH_M,
  metresForRules,
  reachMetresBetweenTokens,
  type SceneView,
  type TokenView,
} from '@vtt/shared';
import { useSceneStore } from './stores/sceneStore.js';
import { useTokenStore } from './stores/tokenStore.js';

/**
 * Medyk z Chirurgią na wyciągnięcie ręki od figury tej karty (etap 77c) —
 * po to, żeby „+” na sylwetce i „Wyjmij u Medyka…” otwierały jego okno, a nie
 * Kompendium. Liczone na oglądanej scenie tą samą miarą co okno i serwer
 * (`reachMetresBetweenTokens`); serwer i tak mierzy sam. Własna figura pacjenta
 * się nie liczy (sam sobie wszczepia tylko z galerii, z menu własnej figury).
 * Kilku obok — najbliższy.
 */
export function surgeonNear(
  tokens: Record<string, TokenView>,
  scene: SceneView | null,
  characterId: string,
): TokenView | null {
  if (!scene) return null;
  const all = Object.values(tokens);
  const patient = all.find(
    (token) => token.characterId === characterId && token.sceneId === scene.id,
  );
  if (!patient) return null;
  let best: { token: TokenView; metres: number } | null = null;
  for (const token of all) {
    if (token.chromeClinic !== true || token.sceneId !== scene.id) continue;
    if (token.id === patient.id || token.characterId === characterId) continue;
    const metres = metresForRules(reachMetresBetweenTokens(patient, token, scene));
    if (metres > CPRED_MELEE_REACH_M) continue;
    if (!best || metres < best.metres) best = { token, metres };
  }
  return best?.token ?? null;
}

export function useSurgeonNear(characterId: string): TokenView | null {
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  return useMemo(() => surgeonNear(tokens, scene, characterId), [tokens, scene, characterId]);
}
