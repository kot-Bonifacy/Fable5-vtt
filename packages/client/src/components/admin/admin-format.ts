import type { AdminSessionAi } from '@vtt/shared';

/** Data i godzina w panelu administratora — „17 paź 2026, 14:30”, brak — „—”. */
export function adminWhen(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pl-PL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Koniec udostępniania: dziś sama godzina, inny dzień — z datą. */
export function adminUntil(iso: string, now = new Date()): string {
  const end = new Date(iso);
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  return end.toDateString() === now.toDateString()
    ? end.toLocaleTimeString('pl-PL', time)
    : end.toLocaleString('pl-PL', { day: 'numeric', month: 'short', ...time });
}

/** Stan AI obok przycisku sesji — `on` działa, `warn` włączone, ale milczy, `off` brak. */
export interface SessionAiText {
  text: string;
  tone: 'on' | 'warn' | 'off';
}

/**
 * Jedno zdanie o AI trwającej sesji (etap 90): ma, ma bez działającego modelu
 * albo nie ma — i dlaczego. `modelUp` null — panel jeszcze nie zna gatewaya.
 */
export function sessionAiText(
  ai: AdminSessionAi,
  holderName: string | null,
  modelUp: boolean | null,
): SessionAiText {
  if (ai.holds) {
    return modelUp === false
      ? { text: 'AI włączone, ale model na PC nie działa', tone: 'warn' }
      : { text: 'AI włączone', tone: 'on' };
  }
  switch (ai.reason) {
    case 'busy':
      return {
        text: holderName ? `czeka na AI — ma je „${holderName}”` : 'czeka na AI',
        tone: 'warn',
      };
    case 'sharing-off':
      return { text: 'bez AI — MG ma zgodę, ale nie udostępniasz AI', tone: 'off' };
    case 'session-off':
      return { text: 'bez AI — wyłączone na tę sesję', tone: 'off' };
    default:
      return { text: 'bez AI — MG nie ma stałej zgody', tone: 'off' };
  }
}

/** Czas trwania sesji: „2 h 15 min”, „40 min”, „< 1 min”. */
export function adminDuration(startIso: string, endIso: string | null, now = Date.now()): string {
  const end = endIso ? new Date(endIso).getTime() : now;
  const minutes = Math.floor((end - new Date(startIso).getTime()) / 60_000);
  if (minutes < 1) return '< 1 min';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
