const WALK_LEARNED_KEY = 'vtt.walkPreviewLearned';

/** Czy ta przeglądarka widziała już marsz — wygoda jednego widza, nie stan gry. */
export function readWalkLearned(): boolean {
  try {
    return localStorage.getItem(WALK_LEARNED_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberWalkLearned(): void {
  try {
    localStorage.setItem(WALK_LEARNED_KEY, '1');
  } catch {
    // Prywatne okno albo zablokowana pamięć — legenda wróci przy następnym wejściu.
  }
}
