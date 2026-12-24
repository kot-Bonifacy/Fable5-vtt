import { displayDiceNotation } from '@vtt/shared';
import { isChaseRaceCall } from '../../cup-calls.js';
import { attackLabel, callLabel, directLabel, initiativeLabel, sheetLabel } from './cup-labels.js';
import type { CupMode } from './cup-mode.js';

/** Jak wygląda kubek z tym ładunkiem: klasa CSS, dymek i napis obok. */
export interface CupView {
  modeClass: string;
  title: string;
  /** null — sam kubek, bez napisu. */
  label: string | null;
}

/** `initiative` to modyfikator z karty figury; null, gdy karta jest w drodze. */
export function cupView(mode: CupMode, luck: number, initiative: number | null): CupView {
  switch (mode.kind) {
    case 'call': {
      const { entry } = mode;
      const label = callLabel(entry, luck);
      return {
        modeClass: ' dice-cup--call',
        title: isChaseRaceCall(entry)
          ? `Wyścig! Potrząśnij i rzuć: ${entry.characterName} — ${entry.rollLabel} · Szczęście w menu kubka (prawy przycisk)`
          : `Wezwanie od ${entry.calledByName}: ${entry.characterName} — ${label} · Potrząśnij i rzuć · Szczęście w menu kubka (prawy przycisk)`,
        label,
      };
    }
    case 'dodge': {
      const { call } = mode;
      return {
        modeClass: ' dice-cup--dodge',
        title: `Atak na ${call.defenderName}! Potrząśnij i rzuć ${
          call.area === 'blast' ? 'Odskok' : 'Unik'
        } (ZW + Unik musi przebić ${call.attackTotal}) · Esc odkłada kubek, obrażenia dalej czekają`,
        label: `${call.pending.title}!`,
      };
    }
    case 'damage':
      return {
        modeClass: ' dice-cup--attack',
        title: `Trafienie! Potrząśnij i rzuć: ${mode.pending.characterName} — ${mode.pending.title} · Esc odkłada rzut`,
        label: mode.pending.title,
      };
    case 'attack':
      return {
        modeClass: ' dice-cup--attack',
        title: `Potrząśnij i strzel: ${mode.pending.title} · Esc odkłada atak`,
        label: attackLabel(mode.pending, luck),
      };
    case 'creation':
      return {
        modeClass: ' dice-cup--creation',
        title: `Potrząśnij i rzuć: ${mode.pending.title} · Esc odkłada kubek`,
        label: mode.pending.title,
      };
    case 'evasion':
    case 'grapple':
    case 'facedown':
      return {
        modeClass: ' dice-cup--sheet',
        title: `Potrząśnij i rzuć: ${mode.pending.title} · Esc odkłada rzut`,
        label: mode.pending.title,
      };
    case 'direct': {
      const label = directLabel(mode.pending, luck);
      return {
        modeClass: ' dice-cup--sheet',
        title: `Potrząśnij i rzuć: ${label} · Esc odkłada rzut`,
        label,
      };
    }
    case 'initiative': {
      const label = initiativeLabel(initiative);
      return {
        modeClass: ' dice-cup--sheet',
        title: `Potrząśnij i rzuć inicjatywę: ${mode.pending.name} — ${label} · Esc odkłada rzut`,
        label,
      };
    }
    case 'sheet': {
      const label = sheetLabel(mode.pending, luck);
      const forGm = mode.pending.visibility === 'gm';
      return {
        modeClass: forGm ? ' dice-cup--gm' : ' dice-cup--sheet',
        title: `Potrząśnij i rzuć: ${mode.pending.characterName} — ${label}${
          forGm ? ' (do MG)' : ''
        } · Esc odkłada rzut`,
        label,
      };
    }
    case 'roll': {
      const label = displayDiceNotation(mode.notation);
      const forGm = mode.visibility === 'gm';
      return {
        modeClass: forGm ? ' dice-cup--gm' : ' dice-cup--hot',
        title: `Potrząśnij i rzuć: ${label}${forGm ? ' (do MG)' : ''} — wynik liczy się w grze`,
        label,
      };
    }
    case 'randtable':
      return {
        modeClass: ' dice-cup--gm',
        title: `Potrząśnij i losuj z tabeli: ${mode.tableName}`,
        label: `🎲 ${mode.tableName}`,
      };
    case 'fun':
      return {
        modeClass: '',
        title: 'Potrząśnij i rzuć na niby (wpisz /r <formuła>, by rzut się liczył)',
        label: null,
      };
  }
}

/**
 * Klucz dzwonka kubka: nowy klucz dzwoni raz, null milczy. A dodge rings nothing
 * (17.10, MG): the call and the loaded dodge stay silent — the prompt over the
 * map is what asks for it.
 */
export function cupNotificationKey(mode: CupMode): string | null {
  switch (mode.kind) {
    case 'call':
      return `call:${mode.messageId}`;
    case 'damage':
      return `call:damage:${mode.messageId}`;
    case 'direct':
      return `direct:${mode.pending.key}`;
    case 'roll':
    case 'randtable':
      return mode.kind;
    case 'fun':
    case 'dodge':
    case 'evasion':
      return null;
    case 'creation':
      if (mode.pending.quiet) return null;
      break;
    case 'sheet':
      if (mode.pending.call) return `call:${mode.pending.call.messageId}`;
      break;
  }
  return `${mode.kind}:${JSON.stringify(mode.pending)}`;
}
