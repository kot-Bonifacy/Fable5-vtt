import { describe, expect, it } from 'vitest';
import { adminDuration, adminUntil, sessionAiText } from './admin-format.js';
import { suggestTemporaryPassword } from './AdminAccounts.js';

describe('panel administratora — drobiazgi', () => {
  it('czas sesji w godzinach i minutach', () => {
    const start = '2026-10-17T18:00:00.000Z';
    expect(adminDuration(start, '2026-10-17T18:00:30.000Z')).toBe('< 1 min');
    expect(adminDuration(start, '2026-10-17T18:40:00.000Z')).toBe('40 min');
    expect(adminDuration(start, '2026-10-17T20:00:00.000Z')).toBe('2 h');
    expect(adminDuration(start, '2026-10-17T21:15:00.000Z')).toBe('3 h 15 min');
    // Trwająca — liczona do teraz.
    expect(adminDuration(start, null, Date.parse('2026-10-17T18:05:00.000Z'))).toBe('5 min');
  });

  it('koniec udostępniania: dziś sama godzina, jutro z datą', () => {
    const now = new Date(2026, 11, 21, 20, 0);
    expect(adminUntil(new Date(2026, 11, 21, 23, 30).toISOString(), now)).toBe('23:30');
    expect(adminUntil(new Date(2026, 11, 22, 1, 5).toISOString(), now)).toMatch(/22.*01:05/);
  });

  it('AI sesji: włączone, włączone bez modelu albo powód, czemu go nie ma', () => {
    const on = { holds: true, reason: null };
    expect(sessionAiText(on, 'A', true).tone).toBe('on');
    expect(sessionAiText(on, 'A', null).tone).toBe('on');
    expect(sessionAiText(on, 'A', false)).toEqual({
      text: 'AI włączone, ale model na PC nie działa',
      tone: 'warn',
    });
    expect(sessionAiText({ holds: false, reason: 'busy' }, 'Pustkowia', true).text).toBe(
      'czeka na AI — ma je „Pustkowia”',
    );
    expect(sessionAiText({ holds: false, reason: 'no-consent' }, null, true).tone).toBe('off');
  });

  it('hasło tymczasowe przechodzi regułę hasła i nie ma mylących znaków', () => {
    for (let i = 0; i < 50; i += 1) {
      const password = suggestTemporaryPassword();
      expect(password).toHaveLength(12);
      expect(password).not.toMatch(/[0O1lI]/);
    }
  });
});
