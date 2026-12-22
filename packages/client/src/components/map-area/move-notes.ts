import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { COMBAT_PENDING_NOTE, noteCombatPending } from '../../walk-halt.js';
import { netErrorText } from '../../netErrors.js';
import { chaseErrorText } from '../ChaseVehicleMenu.js';
import { notifyRefusal } from '../../notices.js';
import { PLAYER_MOVE_PACE_NOTE, PLAYER_MOVE_STOP_NOTE } from '../../map/player-move.js';

/**
 * Why a drag was refused (stage 14c). The detail — how many metres were
 * missing, which status is holding the token — is on the card the server posts
 * to the GM and to whoever tried; this line is the nudge at the map. Fog and
 * terrain are refused outside a fight too, with no card, so their line is the
 * whole reason (#29).
 */
export function moveErrorText(code: string | undefined): string {
  switch (code) {
    case 'MOVE_REFUSED':
      return 'Ruch odrzucony — sprawdź kartę odmowy na czacie.';
    // #29: te dwie odmowy padają także poza walką, gdzie karty nie ma, więc
    // notka mówi powód sama (to samo zdanie, co karta w walce).
    case 'MOVE_INTO_FOG':
      return 'Tam jeszcze nic nie widać — idź po odsłoniętym terenie albo poproś MG o jego odsłonięcie.';
    case 'MOVE_BLOCKED_BY_TERRAIN':
      return 'Coś stoi na drodze — tędy nie przejdziesz. Obejdź przeszkodę albo poproś MG.';
    // Etap 52: figury na drodze i marsz bez zatwierdzonej trasy.
    case 'MOVE_BLOCKED_BY_FIGURE':
      return 'Ktoś stoi na drodze — przez wroga nie przejdziesz, a na zajętym polu nie staniesz.';
    case 'MOVE_NOT_PLANNED':
      return 'Marsz się rozjechał z trasą — kliknij cel jeszcze raz.';
    // Etap 58a: postać przystanęła przy czymś, a marsz zdążył dobiec do celu.
    case 'MOVE_HALTED':
      return 'Postać przystanęła po drodze — kliknij cel jeszcze raz.';
    case 'FORBIDDEN':
      return 'Nie możesz ruszać tym tokenem.';
    case 'MOVE_LOCKED':
      return PLAYER_MOVE_STOP_NOTE;
    case 'MOVE_PACE':
      return PLAYER_MOVE_PACE_NOTE;
    // Etap 56: drużyna zobaczyła wroga — do startu walki gracze stoją.
    case 'COMBAT_PENDING':
      return COMBAT_PENDING_NOTE;
    case 'TOKEN_NOT_FOUND':
      return 'Nie znaleziono tokenu — odśwież stronę.';
    // Etap 65b: figura w fotelu jedzie z autem.
    // Marsz MG też odmawia (04.11.2026) — z auta wysadza go tylko przeciągnięcie.
    case 'IN_VEHICLE':
      return useAuthStore.getState().user?.role === ROLE_GM
        ? 'Postać siedzi w aucie i jedzie razem z nim — żeby wysiadła, przeciągnij ją na jezdnię.'
        : chaseErrorText(code);
    // 02.11.2026 (MG): podłączony netrunner stoi, dopóki się nie odłączy.
    case 'NET_JACKED_IN_MOVE':
      return netErrorText(code);
    default:
      return `Nie udało się przesunąć tokenu: ${code ?? 'nieznany błąd'}.`;
  }
}

/**
 * „Ruch graczy: Stop” (etap 45) jako komunikat, który znika sam (MG, 18.10):
 * do 18.10 przypięty pasek stał nad mapą przez cały postój i nie dało się go
 * zamknąć. Pada przy włączeniu Stopu i przy każdej próbie ruchu w czasie postoju.
 */
export function notePlayerStop(): void {
  notifyRefusal('player-move', PLAYER_MOVE_STOP_NOTE, {
    tone: 'warn',
    title: 'Ruch graczy: Stop',
    fades: true,
  });
}

/** Zdanie o ruchu w kanale (etap 55). */
export function noteMove(text: string, tone?: 'warn', fades?: boolean): void {
  if (text === PLAYER_MOVE_STOP_NOTE) {
    notePlayerStop();
    return;
  }
  if (text === COMBAT_PENDING_NOTE) {
    noteCombatPending();
    return;
  }
  notifyRefusal('move', text, { ...(tone ? { tone } : {}), ...(fades ? { fades } : {}) });
}
