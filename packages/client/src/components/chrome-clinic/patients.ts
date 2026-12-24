import { useMemo, useState } from 'react';
import {
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  metresForRules,
  reachMetresBetweenTokens,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';

/** Kogo Medyk może położyć na stole i kto na nim leży. */
export function usePatients(surgeonTokenId: string | null) {
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  const user = useAuthStore((s) => s.user);
  const isGm = user?.role === ROLE_GM;
  const surgeon = surgeonTokenId ? tokens[surgeonTokenId] : undefined;

  // Pacjenci na wyciągnięcie ręki od Medyka — serwer i tak mierzy sam. Sam
  // Medyk stoi na końcu (sam sobie wszczepi tylko z galerii, s. 226).
  const candidates = useMemo(() => {
    if (!surgeon || !scene || surgeon.sceneId !== scene.id) return [];
    const near = Object.values(tokens).filter(
      (token) =>
        token.id !== surgeon.id &&
        token.sceneId === surgeon.sceneId &&
        typeof token.characterId === 'string' &&
        token.characterId !== surgeon.characterId &&
        !token.container &&
        (isGm || token.ownerId === user?.id) &&
        metresForRules(reachMetresBetweenTokens(token, surgeon, scene)) <= CPRED_MELEE_REACH_M,
    );
    const self =
      typeof surgeon.characterId === 'string' && (isGm || surgeon.ownerId === user?.id)
        ? [surgeon]
        : [];
    return [...near, ...self];
  }, [tokens, surgeon, scene, isGm, user?.id]);

  const [patientId, setPatientId] = useState<string | null>(null);
  const patient =
    candidates.find((token) => token.characterId === patientId) ?? candidates[0] ?? null;
  const characterId = patient?.characterId ?? null;
  // Karta pacjenta po zabiegu, zapłacie albo targu — oferta liczy się od nowa.
  const sheet = useCharacterStore((s) =>
    characterId ? (s.characters[characterId]?.data ?? null) : null,
  );
  return { surgeon, candidates, characterId, sheet, isGm, setPatientId };
}
