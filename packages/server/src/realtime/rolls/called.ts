import type {
  CharacterRollPayload,
  CheckCallEntry,
  CpredRollRequest,
  SessionUser,
} from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { RealtimeError } from '../registry.js';

/** Rzut odpowiadający na wezwanie MG (etap 92i). */

/**
 * Żądanie rzutu odpowiadającego na wezwanie MG (etap 32).
 *
 * Z tego, co przysłał klient, zostają dwie rzeczy: zadeklarowane Szczęście
 * i gest kubka. Reszta — karta, Umiejętność, modyfikator MG i widoczność —
 * przychodzi z zapisanego wezwania, dokładnie tak, jak notacja obrażeń
 * przychodzi z zapisanego ataku (umowa z etapu 16).
 */
export function payloadFromCall(
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
  entry: CheckCallEntry,
): CharacterRollPayload<CpredRollRequest> {
  const stored = entry.system as unknown as CpredRollRequest;
  const luckSpent = payload?.request?.luckSpent;
  return {
    characterId: entry.characterId,
    request: {
      ...stored,
      ...(typeof luckSpent === 'number' ? { luckSpent } : {}),
    },
    visibility: entry.visibility,
    ...(payload?.gesture ? { gesture: payload.gesture } : {}),
  };
}

/**
 * Test Umiejętności albo Cechy gracza pada wyłącznie na wezwanie MG (19.10.2026,
 * decyzja MG): Poziom Trudności ustala MG, więc gracz nie ma jak go ominąć —
 * rzut bez wezwania nie ma przeciw czemu paść. Droga gracza to prośba o Test
 * (etap 40), którą MG zamienia w wezwanie z progiem.
 *
 * Reszta rodzajów ma próg z zasad albo nie jest Testem (obrażenia, Rzut na
 * Śmierć, Ustabilizowanie, Leczenie, Charyzma, Rzetelność). MG i boty (rzucają
 * kontem MG) przechodzą bez zmian.
 */
export function requireGmFramedCheck(user: SessionUser, called: boolean, kind: unknown): void {
  if (user.role === ROLE_GM || called) return;
  if (kind === 'skill' || kind === 'stat') throw new RealtimeError('CHECK_NEEDS_GM_DV');
}
