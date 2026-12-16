import { useEffect, useMemo, useRef, useState } from 'react';
import type { CheckCallEntry, CpredRollRequest, RollGesture, RollToss } from '@vtt/shared';
import {
  displayDiceNotation,
  MAX_GESTURE_STRENGTH,
  ROLE_GM,
  checkCallTargetText,
  cpredInjuryModifiers,
  cpredRollTakesLuck,
  cpredSheetInitiative,
  formatRollNotation,
  parseChatInput,
  planCpredRoll,
} from '@vtt/shared';
import { playFunRoll, sweepDice, warmDice } from '../dice3d.js';
import { useCupNotification } from '../cup-notification.js';
import {
  sendAttackEvade,
  sendAttackSmart,
  sendAttackRoll,
  sendCharacterRoll,
  sendChatInput,
  sendFacedownAttempt,
  sendFacedownResist,
  sendGrappleAttempt,
  sendGrappleResist,
  sendInitiativeRoll,
} from '../socket.js';
import { openCheckCallFor, useChatStore } from '../stores/chatStore.js';
import { useAuthStore } from '../stores/authStore.js';
import { useSettingsStore } from '../stores/settingsStore.js';
import { rollCreationFromCup } from '../stores/creationStore.js';
import {
  useRollStore,
  type PendingAttack,
  type PendingCreation,
  type PendingEvasion,
  type PendingFacedown,
  type PendingGrapple,
  type PendingInitiative,
  type PendingDirect,
  type PendingRoll,
} from '../stores/rollStore.js';
import { useBetweenSessions } from '../session-view.js';
import { openDamageCallFor } from '../attack-damage-call.js';
import { evasionCallKey, openEvasionCallsFor, type EvasionCall } from '../attack-evasion-call.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import {
  clampCupPosition,
  cupLabelOnLeft,
  cupPlacedStyle,
  defaultCupPosition,
  readCupViewport,
  useCupPlacement,
  type CupPoint,
} from '../cup-placement.js';
import { DiceCupMenu } from './DiceCupMenu.js';

interface ShakeSample {
  x: number;
  y: number;
  t: number;
}

/** Last real formula thrown — reused for fun rolls; CP RED check by default. */
let lastFunNotation = '1d10';

const RATTLE_SOUNDS = [3, 5, 7, 9, 11].map((n) => `/dice/sounds/dicehit/dicehit_metal${n}.mp3`);
const RATTLE_MIN_GAP_MS = 90;
const RATTLE_MIN_TRAVEL_PX = 45;
const MAX_SAMPLES = 512;
/** How far back into the shake the release direction looks. */
const TOSS_WINDOW_MS = 120;
/** Below this travel the release has no readable direction — random throw. */
const TOSS_MIN_TRAVEL_PX = 8;
/** Krótszy ruch odblokowanego kubka to drgnięcie ręki, nie przestawienie. */
const CUP_MOVE_MIN_TRAVEL_PX = 4;

/** Shake speed (px/ms) → toss strength 0–3. */
function strengthFromSpeed(speed: number): number {
  if (speed >= 1.5) return 3;
  if (speed >= 0.8) return 2;
  if (speed >= 0.3) return 1;
  return 0;
}

/** SHA-256 digest of the shake samples (hex). Falls back to FNV-1a. */
async function digestSamples(samples: ShakeSample[]): Promise<string> {
  const data = new Float64Array(samples.length * 3);
  samples.forEach((s, i) => {
    data[i * 3] = s.x;
    data[i * 3 + 1] = s.y;
    data[i * 3 + 2] = s.t;
  });
  try {
    const hash = await crypto.subtle.digest('SHA-256', data.buffer);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 0x811c9dc5;
    for (const byte of new Uint8Array(data.buffer)) {
      h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    }
    return h.toString(16);
  }
}

/**
 * Release direction + point from the tail of the shake: the throw continues
 * the hand's last motion. A hand that is (nearly) still at release tips the
 * cup over in a random direction — the dice still pour out at the cursor.
 */
function tossFromRecent(recent: ShakeSample[], now: number): RollToss | undefined {
  const last = recent[recent.length - 1];
  if (!last) return undefined;
  const windowStart = now - TOSS_WINDOW_MS;
  let start = last;
  for (let i = recent.length - 2; i >= 0; i--) {
    if (recent[i]!.t < windowStart) break;
    start = recent[i]!;
  }
  const dx = last.x - start.x;
  const dy = last.y - start.y;
  const travel = Math.hypot(dx, dy);
  const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
  const originX = clamp01(last.x / window.innerWidth);
  const originY = clamp01(last.y / window.innerHeight);
  if (travel < TOSS_MIN_TRAVEL_PX || last.t < windowStart) {
    const angle = Math.random() * 2 * Math.PI;
    return { dirX: Math.cos(angle), dirY: Math.sin(angle), originX, originY };
  }
  return { dirX: dx / travel, dirY: dy / travel, originX, originY };
}

/**
 * Shake speed (px/ms) over the tail of the gesture — what the hand was doing
 * AT the moment of release, not averaged over the whole shake. Idle time
 * counts as slowdown, so shaking hard, stopping and letting go throws gently.
 */
function tailSpeed(recent: ShakeSample[], now: number): number {
  const tail = recent.filter((s) => s.t >= now - TOSS_WINDOW_MS);
  if (tail.length < 2) return 0;
  let path = 0;
  for (let i = 1; i < tail.length; i++) {
    path += Math.hypot(tail[i]!.x - tail[i - 1]!.x, tail[i]!.y - tail[i - 1]!.y);
  }
  return path / (now - tail[0]!.t);
}

/**
 * `energy` (0–1) is how hard the hand is shaking; the user's one sound slider
 * (0–100 — the cup had its own until 24.09) scales the whole thing, and zero
 * silences it outright.
 */
function playRattle(energy: number): void {
  const setting = useSettingsStore.getState().soundVolume / 100;
  if (setting <= 0) return;
  const src = RATTLE_SOUNDS[Math.floor(Math.random() * RATTLE_SOUNDS.length)]!;
  const audio = new Audio(src);
  // Doubled 25.09 (MG: too quiet at the default slider of 50) — a hard shake now
  // sits level with the „kubek gotowy" chime (0.36 at 50).
  audio.volume = Math.min(0.25 + energy * 0.5, 1) * setting;
  void audio.play().catch(() => undefined);
}

type CupMode =
  | { kind: 'fun' }
  | { kind: 'roll'; visibility: 'public' | 'gm'; notation: string }
  /**
   * `/tab <nazwa>` w polu czatu (etap 34). Stoi na **tym samym szczeblu, co
   * `roll`** — na samym dole drabinki — więc nie odbiera pierwszeństwa ani
   * załadowanemu rzutowi, ani wezwaniu; samo losowanie i tak wykonuje serwer.
   */
  | { kind: 'randtable'; tableName: string }
  | { kind: 'sheet'; pending: PendingRoll }
  | { kind: 'initiative'; pending: PendingInitiative }
  | { kind: 'attack'; pending: PendingAttack }
  | { kind: 'evasion'; pending: PendingEvasion }
  | { kind: 'grapple'; pending: PendingGrapple }
  | { kind: 'facedown'; pending: PendingFacedown }
  | { kind: 'creation'; pending: PendingCreation }
  /** Rzut z własnym zdarzeniem (`PendingDirect`): Sieć, targ, farmaceutyki. */
  | { kind: 'direct'; pending: PendingDirect }
  /**
   * Wezwanie MG czekające na tego gracza (etap 32). Od 25.11 (MG) bez okna
   * rzutu: chwyt od razu potrząsa, Szczęście nastawia się w menu kubka przed
   * chwytem (jak przy ataku i Wyścigu), a suma stoi na etykiecie kubka.
   * Modyfikator i widoczność i tak wybrał MG.
   */
  | { kind: 'call'; messageId: number; entry: CheckCallEntry }
  /**
   * Trafienie czeka na rzut obrażeń (14.10, MG) — po rzucie na trafienie
   * i decyzji o Uniku kubek strzelca sam woła. Bez okna: obrażenia nie mają
   * Szczęścia ani modyfikatora, więc chwyt od razu potrząsa kubkiem, a `Esc`
   * odkłada wezwanie (wraca guzikiem „Na kubek" na karcie ataku).
   */
  | { kind: 'damage'; messageId: number; pending: PendingRoll }
  /**
   * Trafienie czeka na Unik obrońcy (17.10, MG) — kubek obrońcy woła sam,
   * jak kubek strzelca przy obrażeniach. Chwyt od razu potrząsa (Unik nie ma
   * okna), `Esc` odkłada tylko kubek: wezwanie nad nim (`EvasionPrompt`) stoi,
   * dopóki serwer czeka.
   */
  | { kind: 'dodge'; call: EvasionCall };

/**
 * Karta, której Szczęście ten rzut może wydać — albo null, gdy rzut go nie
 * przyjmuje (22.10.2026, decyzja MG: jeden licznik na kubku zamiast okna przed
 * każdym atakiem i Unikiem). Tylko Testy: obrażeń, Rzutu przeciw śmierci,
 * Rzetelności, inicjatywy i kreatora Szczęście nie dotyczy. Figura bez karty
 * puli nie ma.
 */
function luckSheetOf(mode: CupMode): string | null {
  switch (mode.kind) {
    case 'sheet':
      return mode.pending.characterId && cpredRollTakesLuck(mode.pending.request.kind)
        ? mode.pending.characterId
        : null;
    case 'attack':
      return mode.pending.characterId ?? null;
    case 'evasion':
    case 'grapple':
    case 'facedown':
    case 'direct':
      return mode.pending.characterId;
    case 'dodge':
      return mode.call.pending.characterId;
    case 'call':
      return mode.entry.characterId;
    default:
      return null;
  }
}

/** Czemu w menu kubka nie da się nastawić Szczęścia; null — można. */
function luckOffReason(mode: CupMode, luckSheet: string | null, luckPool: number): string | null {
  if (luckSheet) return luckPool > 0 ? null : 'Pula Szczęścia tej postaci jest pusta.';
  if (mode.kind === 'fun') return 'Najpierw załaduj rzut.';
  return 'Ten rzut nie przyjmuje Szczęścia.';
}

/** Ile Szczęścia z licznika kubka naprawdę leci z tym rzutem — nie więcej niż pula. */
function luckForThrow(mode: CupMode): number {
  const sheetId = luckSheetOf(mode);
  if (!sheetId) return 0;
  const pool = useCharacterStore.getState().characters[sheetId]?.data.luckCurrent ?? 0;
  return Math.max(0, Math.min(useRollStore.getState().cupLuck, pool));
}

/**
 * Cup label for a loaded sheet check, e.g. `Percepcja (INT) +11`. The total
 * follows the cup's Luck counter, not what the dialog loaded.
 */
function sheetLabel(pending: PendingRoll, luck: number): string {
  const total = pending.modifierTotal - (pending.request.luckSpent ?? 0) + luck;
  // Wezwanie MG (etap 32): na kubku ma stać, przeciw czemu lecą kości — próg
  // jest połową tej decyzji, a gracz trzyma kubek nad stołem, nie kartę czatu.
  if (pending.call) {
    const sign = total < 0 ? '−' : '+';
    const against =
      pending.call.opponentBonus !== undefined
        ? 'przeciwstawny'
        : pending.call.dv !== undefined
          ? `PT ${pending.call.dv}`
          : '';
    return `${pending.title} ${sign}${Math.abs(total)}${against ? ` · ${against}` : ''}`;
  }
  // Damage rolls and Death Saves carry no running modifier — their title
  // already says everything („Zgrzyt-9 — obrażenia (Głowa)").
  if (pending.kind === 'damage' || pending.kind === 'deathSave') return pending.title;
  // Stabilizing names its target, not its modifier — the PT is the server's.
  if (pending.kind === 'stabilize') return pending.title;
  const sign = total < 0 ? '−' : '+';
  return `${pending.title} ${sign}${Math.abs(total)}`;
}

/**
 * Napis ataku na kubku: „PT 20 · przez barierę · +13 (cel w półmroku −1)”. Broń,
 * cel i odległość stoją tylko w dymku (decyzja MG z 16.12) — gracz sam je przed
 * chwilą wybrał. Ciemność stoi z nazwy, bo zależy od miejsca celu i widać
 * ją tylko tutaj; resztę składników wypisuje karta rzutu.
 */
function attackLabel(pending: PendingAttack, luck: number): string {
  const total = pending.modifierTotal + luck;
  const dark = pending.darkness
    ? ` (${pending.darkness.label.toLowerCase()} −${Math.abs(pending.darkness.value)})`
    : '';
  return [...pending.terms, `${total < 0 ? '−' : '+'}${Math.abs(total)}${dark}`].join(' · ');
}

/** Napis rzutu z własnym zdarzeniem; z sumą, gdy wołający ją podał (nie Sieć). */
function directLabel(pending: PendingDirect, luck: number): string {
  if (pending.modifierTotal === undefined) return pending.title;
  const total = pending.modifierTotal + luck;
  return `${pending.title} ${total < 0 ? '−' : '+'}${Math.abs(total)}`;
}

/**
 * Plan Testu z wezwania dla karty wezwanego — ta sama czysta funkcja co na
 * serwerze, z płaskimi karami ran karty (jak dawniej okno rzutu). Bez
 * Szczęścia: to dolicza się z licznika kubka w chwili rzutu.
 */
function planCall(entry: CheckCallEntry) {
  const { characters, registry } = useCharacterStore.getState();
  const character = characters[entry.characterId];
  if (!character) return null;
  const planned = planCpredRoll(character.data, registry, callRequest(entry, 0), {
    modifiers: cpredInjuryModifiers(character.data.criticalInjuries).map((wound) => ({
      label: wound.label,
      value: wound.value,
      kind: 'situational' as const,
    })),
  });
  return planned.ok ? planned.plan : null;
}

/**
 * Ładuje Test z wezwania na kubek — przycisk „Rzuć” karty w czacie i kubek
 * po czynności, która wezwanie wystawiła. Od 25.11 (MG) bez okna rzutu:
 * modyfikator i widoczność wybrał MG, Szczęście jest w menu kubka.
 */
export function loadCallCup(messageId: number, entry: CheckCallEntry): void {
  const request = callRequest(entry, 0);
  const plan = planCall(entry);
  if (!plan) return;
  useRollStore.getState().loadCup({
    characterId: entry.characterId,
    characterName: entry.characterName,
    kind: request.kind,
    ...(request.skillId ? { skillId: request.skillId } : {}),
    ...(request.statId ? { statId: request.statId } : {}),
    call: {
      messageId,
      visibility: entry.visibility,
      ...(entry.dv !== undefined ? { dv: entry.dv } : {}),
      ...(entry.dvLabel ? { dvLabel: entry.dvLabel } : {}),
      ...(entry.opponentBonus !== undefined ? { opponentBonus: entry.opponentBonus } : {}),
      ...(entry.prompt ? { prompt: entry.prompt } : {}),
      ...(entry.modifier !== undefined ? { modifier: entry.modifier } : {}),
      calledByName: entry.calledByName,
    },
    request,
    visibility: entry.visibility,
    title: plan.title,
    modifierTotal: plan.modifierTotal,
  });
}

/**
 * Wezwanie do Wyścigu rundy pościgu (72c). Od 21.11 (MG) żyje wyłącznie na
 * kubku: bez okna rzutu i bez karty w czacie gracza — chwyt od razu potrząsa,
 * a Szczęście nastawia się w menu kubka jak przy ataku.
 */
export function isChaseRaceCall(entry: Pick<CheckCallEntry, 'system'>): boolean {
  return typeof entry.system === 'object' && entry.system !== null && 'chaseRace' in entry.system;
}

/** Rzut na wezwanie (Test albo Wyścig) z danym Szczęściem. */
function callRequest(entry: CheckCallEntry, luck: number): CpredRollRequest {
  const request = entry.system as unknown as CpredRollRequest;
  return {
    kind: request.kind === 'stat' ? 'stat' : 'skill',
    ...(request.skillId ? { skillId: request.skillId } : {}),
    ...(request.statId ? { statId: request.statId } : {}),
    modifier: entry.modifier ?? 0,
    luckSpent: luck,
  };
}

/**
 * Etykieta czekającego wezwania, np. `Wezwanie: Percepcja (INT) +11 · PT 15`.
 * Suma z Szczęściem z licznika kubka — tak jak na kubku załadowanym z karty.
 */
function callLabel(entry: CheckCallEntry, luck = 0): string {
  // Wyścig nie ma progu — tylko słaby kierowca rzuca też na PT 10 (panowanie nad autem).
  if (isChaseRaceCall(entry)) {
    return `Wyścig: ${entry.rollLabel}${entry.dv !== undefined ? ` · PT ${entry.dv}` : ''}`;
  }
  const total = planCall(entry)?.modifierTotal;
  const bonus =
    total === undefined ? '' : ` ${total + luck < 0 ? '−' : '+'}${Math.abs(total + luck)}`;
  return `Wezwanie: ${entry.rollLabel}${bonus} · ${checkCallTargetText(entry)}`;
}

/**
 * Modyfikator inicjatywy z karty figury — liczony przy każdym rysowaniu, bo
 * kubek ładuje się zaraz po dopisaniu do walki, często zanim karta dojdzie.
 * `null` = karta jeszcze w drodze (etykieta bez liczby, zamiast kłamliwego
 * „+0”); statysta bez karty rzuca z 0, tak jak liczy serwer.
 */
function initiativeCupModifier(
  pending: PendingInitiative,
  tokens: ReturnType<typeof useTokenStore.getState>['tokens'],
  characters: ReturnType<typeof useCharacterStore.getState>['characters'],
  registry: ReturnType<typeof useCharacterStore.getState>['registry'],
): number | null {
  if (!pending.tokenId) return 0;
  const token = tokens[pending.tokenId];
  if (!token) return null;
  if (!token.characterId) return 0;
  const character = characters[token.characterId];
  return character ? cpredSheetInitiative(character.data, registry).modifier : null;
}

/** Cup label for a loaded initiative roll, e.g. `Inicjatywa +8`. */
function initiativeLabel(modifier: number | null): string {
  if (modifier === null) return 'Inicjatywa';
  const sign = modifier < 0 ? '−' : '+';
  return `Inicjatywa ${sign}${Math.abs(modifier)}`;
}

/**
 * The dice cup: always available on the table. Grab it, shake, release to
 * throw. The throw is REAL when a sheet check is loaded (clicked on a
 * character sheet) or the chat draft holds a roll command — the shake's
 * entropy is mixed into the server's RNG (the gesture genuinely influences
 * the outcome; the server stays authoritative). Otherwise the throw is a
 * local toy roll with no game meaning.
 */
export function DiceCup() {
  const draft = useChatStore((s) => s.draft);
  const synced = useChatStore((s) => s.synced);
  const campaign = useChatStore((s) => s.campaign);
  const pending = useRollStore((s) => s.pending);
  const initiative = useRollStore((s) => s.initiative);
  const attack = useRollStore((s) => s.attack);
  const evasion = useRollStore((s) => s.evasion);
  const grapple = useRollStore((s) => s.grapple);
  const facedown = useRollStore((s) => s.facedown);
  const creation = useRollStore((s) => s.creation);
  const direct = useRollStore((s) => s.direct);
  const items = useChatStore((s) => s.items);
  const user = useAuthStore((s) => s.user);
  const myUserId = user?.id ?? '';
  const characters = useCharacterStore((s) => s.characters);
  const registry = useCharacterStore((s) => s.registry);
  const tokens = useTokenStore((s) => s.tokens);
  const skippedDamageCalls = useRollStore((s) => s.skippedDamageCalls);
  const skippedEvasionCalls = useRollStore((s) => s.skippedEvasionCalls);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const cupLuck = useRollStore((s) => s.cupLuck);

  const [shaking, setShaking] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const placement = useCupPlacement();
  const { place } = placement;
  const [unlocked, setUnlocked] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [dragPoint, setDragPoint] = useState<CupPoint | null>(null);
  /** Chwyt odblokowanego kubka: odsunięcie ręki od rogu kubka i punkt startu. */
  const gripRef = useRef({ dx: 0, dy: 0, startX: 0, startY: 0, moved: false });
  const cupRef = useRef<HTMLDivElement | null>(null);
  const samplesRef = useRef<ShakeSample[]>([]);
  /** Tail of the shake (uncapped, trimmed to the toss window) — throw direction. */
  const recentRef = useRef<ShakeSample[]>([]);
  const rattleRef = useRef({ lastAt: 0, travel: 0, lastX: 0, lastY: 0 });
  /** 0–1 wobble amplitude fed by motion, decaying when the cursor stops. */
  const energyRef = useRef(0);
  const modeRef = useRef<CupMode>({ kind: 'fun' });
  const betweenSessions = useBetweenSessions();

  const mode = useMemo<CupMode>(() => {
    // A check loaded from a sheet wins over whatever sits in the chat draft.
    if (pending) return { kind: 'sheet', pending };
    if (initiative) {
      // Etap 82: atak poza walką zakłada starcie i ładuje graczowi Inicjatywę
      // w tej samej chwili, w której atak czeka na jego Unik albo na jego rzut
      // obrażeń. Najpierw domyka się atak — Inicjatywa zostaje w kubku i wraca
      // zaraz po nim.
      const dodgeFirst = openEvasionCallsFor(items, user, characters, tokens).find(
        (call) => !skippedEvasionCalls.has(evasionCallKey(call)),
      );
      if (dodgeFirst) return { kind: 'dodge', call: dodgeFirst };
      const damageFirst = openDamageCallFor(items, user, characters, tokens, skippedDamageCalls);
      if (damageFirst) {
        return { kind: 'damage', messageId: damageFirst.messageId, pending: damageFirst.pending };
      }
      return { kind: 'initiative', pending: initiative };
    }
    if (attack) return { kind: 'attack', pending: attack };
    if (evasion) return { kind: 'evasion', pending: evasion };
    if (grapple) return { kind: 'grapple', pending: grapple };
    if (facedown) return { kind: 'facedown', pending: facedown };
    if (creation) return { kind: 'creation', pending: creation };
    if (direct) return { kind: 'direct', pending: direct };
    // Unik przed obrażeniami: póki obrońca nie zdecyduje, strzelec i tak nie
    // rzuci, więc decyzja obrońcy wygrywa z każdym wezwaniem.
    const dodge = openEvasionCallsFor(items, user, characters, tokens).find(
      (call) => !skippedEvasionCalls.has(evasionCallKey(call)),
    );
    if (dodge) return { kind: 'dodge', call: dodge };
    // Obrażenia za własne trafienie: walka trwa, więc wygrywają z wezwaniem MG,
    // ale nie z rzutem już wziętym do ręki (ten sam szczebel co wezwanie).
    const damage = openDamageCallFor(items, user, characters, tokens, skippedDamageCalls);
    if (damage) return { kind: 'damage', messageId: damage.messageId, pending: damage.pending };
    // Wezwanie wygrywa z formułą w polu czatu, ale przegrywa z każdym rzutem
    // już wziętym do ręki: kto trzyma załadowany kubek, ten go najpierw rzuci.
    const call = openCheckCallFor(items, myUserId);
    if (call) return { kind: 'call', messageId: call.messageId, entry: call.entry };
    const parsed = parseChatInput(draft);
    if (parsed.kind === 'roll') {
      return {
        kind: 'roll',
        visibility: parsed.visibility,
        notation: formatRollNotation(parsed.formula),
      };
    }
    // Tabela jest narzędziem MG, więc `/tab` u gracza zostawia kubek pusty —
    // odmowę i tak wystawi serwer, ale kubek nie ma jej zapowiadać.
    if (parsed.kind === 'rolltable' && isGm) {
      return { kind: 'randtable', tableName: parsed.tableName };
    }
    return { kind: 'fun' };
  }, [
    draft,
    pending,
    initiative,
    attack,
    evasion,
    grapple,
    facedown,
    creation,
    direct,
    items,
    myUserId,
    isGm,
    user,
    characters,
    tokens,
    skippedDamageCalls,
    skippedEvasionCalls,
  ]);
  modeRef.current = mode;
  const luckSheet = luckSheetOf(mode);
  const luckPool = luckSheet ? (characters[luckSheet]?.data.luckCurrent ?? 0) : 0;
  const luck = Math.min(cupLuck, luckPool);
  // A dodge rings nothing (17.10, MG): the call and the loaded dodge stay
  // silent — the prompt over the map is what asks for it.
  const notificationKey =
    mode.kind === 'call'
      ? `call:${mode.messageId}`
      : mode.kind === 'damage'
        ? `call:damage:${mode.messageId}`
        : mode.kind === 'dodge' || mode.kind === 'evasion'
          ? null
          : mode.kind === 'sheet' && mode.pending.call
            ? `call:${mode.pending.call.messageId}`
            : mode.kind === 'creation' && mode.pending.quiet
              ? null
              : mode.kind === 'direct'
                ? `direct:${mode.pending.key}`
                : 'pending' in mode
                  ? `${mode.kind}:${JSON.stringify(mode.pending)}`
                  : mode.kind === 'roll' || mode.kind === 'randtable'
                    ? mode.kind
                    : null;
  // Wezwanie do Wyścigu woła głosem, jak początek własnej tury (MG 21.11) —
  // okna rzutu nie ma, więc sam stuk kubka łatwo przegapić.
  const notificationSample =
    mode.kind === 'call' && isChaseRaceCall(mode.entry) ? 'turn' : 'cup-ready';
  useCupNotification(
    synced && campaign ? notificationKey : null,
    campaign?.id ?? null,
    notificationSample,
  );

  // Esc puts a loaded check back on the shelf (as long as we are not mid-shake).
  const damageCallId = mode.kind === 'damage' ? mode.messageId : null;
  useEffect(() => {
    if (damageCallId === null || shaking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useRollStore.getState().skipDamageCall(damageCallId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [damageCallId, shaking]);
  const dodgeCallKey = mode.kind === 'dodge' ? evasionCallKey(mode.call) : null;
  // Wezwanie do Uniku nie jest ładunkiem kubka, więc nie zeruje licznika samo:
  // punkty nastawione pod jeden atak nie mają przejść na następny.
  useEffect(() => {
    useRollStore.getState().setCupLuck(0);
  }, [dodgeCallKey]);
  useEffect(() => {
    if (dodgeCallKey === null || shaking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useRollStore.getState().skipEvasionCall(dodgeCallKey);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dodgeCallKey, shaking]);
  useEffect(() => {
    if (
      (!pending &&
        !initiative &&
        !attack &&
        !evasion &&
        !grapple &&
        !facedown &&
        !creation &&
        !direct) ||
      shaking ||
      // Unik i obrażenia przed Inicjatywą (etap 82): Esc odkłada tylko je.
      dodgeCallKey !== null ||
      damageCallId !== null
    )
      return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useRollStore.getState().clearCup();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    pending,
    initiative,
    attack,
    evasion,
    grapple,
    facedown,
    creation,
    direct,
    shaking,
    dodgeCallKey,
    damageCallId,
  ]);

  // Mapa słucha tego samego ruchu wskaźnika co kubek (Pixi łapie go na całym
  // dokumencie), więc musi wiedzieć, że ręka jest zajęta — inaczej rysuje trasę
  // marszu ku kubkowi.
  useEffect(() => {
    useRollStore.getState().setCupHeld(shaking || moving);
    return () => useRollStore.getState().setCupHeld(false);
  }, [shaking, moving]);

  // Kości wczytują się w wolnej chwili po wejściu do stołu (16.12), a nie przy
  // pierwszym rzucie, za którym czeka stan całej sceny.
  const atTable = synced && campaign !== null;
  useEffect(() => {
    if (!atTable) return;
    const idle = window.requestIdleCallback(warmDice, { timeout: 5_000 });
    return () => window.cancelIdleCallback(idle);
  }, [atTable]);

  // Sesja zamknięta przy otwartym menu nie może go wskrzesić przy następnej.
  useEffect(() => {
    if (!synced || !campaign || betweenSessions) setMenu(null);
  }, [synced, campaign, betweenSessions]);

  useEffect(() => {
    if (!moving) return;
    const stop = () => {
      setMoving(false);
      setDragPoint(null);
    };
    const pointAt = (e: PointerEvent): CupPoint =>
      clampCupPosition(
        { x: e.clientX - gripRef.current.dx, y: e.clientY - gripRef.current.dy },
        readCupViewport(),
      );
    const onMove = (e: PointerEvent) => {
      const grip = gripRef.current;
      if (Math.hypot(e.clientX - grip.startX, e.clientY - grip.startY) >= CUP_MOVE_MIN_TRAVEL_PX) {
        grip.moved = true;
      }
      if (grip.moved) setDragPoint(pointAt(e));
    };
    const onUp = (e: PointerEvent) => {
      if (gripRef.current.moved) place(pointAt(e));
      stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Odłożyć ma się przestawianie, nie załadowany rzut ani narzędzie mapy.
      e.stopPropagation();
      stop();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [moving, place]);

  useEffect(() => {
    if (!shaking) return;

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const samples = samplesRef.current;
      if (samples.length < MAX_SAMPLES) {
        samples.push({ x: e.clientX, y: e.clientY, t: now });
      }
      const recent = recentRef.current;
      const prev = recent[recent.length - 1];
      recent.push({ x: e.clientX, y: e.clientY, t: now });
      while (recent.length > 2 && now - recent[1]!.t >= TOSS_WINDOW_MS) recent.shift();
      if (prev && now > prev.t) {
        const v = Math.hypot(e.clientX - prev.x, e.clientY - prev.y) / (now - prev.t);
        energyRef.current = Math.max(energyRef.current, Math.min(v / 1.5, 1));
      }
      setPos({ x: e.clientX, y: e.clientY });

      const r = rattleRef.current;
      r.travel += Math.hypot(e.clientX - r.lastX, e.clientY - r.lastY);
      r.lastX = e.clientX;
      r.lastY = e.clientY;
      if (r.travel >= RATTLE_MIN_TRAVEL_PX && now - r.lastAt >= RATTLE_MIN_GAP_MS) {
        playRattle(Math.min(r.travel / 200, 1));
        r.lastAt = now;
        r.travel = 0;
      }
    };

    const throwDice = () => {
      setShaking(false);
      setPos(null);
      const samples = samplesRef.current;
      samplesRef.current = [];
      const recent = recentRef.current;
      recentRef.current = [];
      const now = performance.now();
      const strength = Math.min(strengthFromSpeed(tailSpeed(recent, now)), MAX_GESTURE_STRENGTH);
      const toss = tossFromRecent(recent, now);

      const current = modeRef.current;
      const luck = luckForThrow(current);
      if (current.kind === 'sheet' || current.kind === 'damage') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        // Obrażenia rzucone przed Inicjatywą (etap 82) zostawiają ją w kubku.
        const waiting = current.kind === 'damage' ? useRollStore.getState().initiative : null;
        useRollStore.getState().clearCup();
        if (waiting) useRollStore.getState().loadInitiativeCup(waiting);
        void digestSamples(samples).then((entropy) => {
          const gesture: RollGesture = { entropy, strength, toss };
          sendCharacterRoll(
            loaded.characterId,
            current.kind === 'sheet' ? { ...loaded.request, luckSpent: luck } : loaded.request,
            loaded.visibility,
            gesture,
            loaded.attackerTokenId,
            loaded.call?.messageId,
          );
        });
      } else if (current.kind === 'call') {
        const { entry, messageId } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          sendCharacterRoll(
            entry.characterId,
            callRequest(entry, luck),
            entry.visibility,
            { entropy, strength, toss },
            undefined,
            messageId,
          );
        });
      } else if (current.kind === 'initiative') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          sendInitiativeRoll(loaded.combatantId, { entropy, strength, toss });
        });
      } else if (current.kind === 'attack') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          sendAttackRoll(
            loaded.characterId,
            {
              ...(loaded.targetTokenId ? { tokenId: loaded.targetTokenId } : {}),
              ...(loaded.targetCoverId !== undefined ? { coverId: loaded.targetCoverId } : {}),
              ...(loaded.targetPoint ? { point: loaded.targetPoint } : {}),
              ...(loaded.targetVehicleId !== undefined
                ? {
                    vehicleId: loaded.targetVehicleId,
                    ...(loaded.targetWindow ? { window: loaded.targetWindow } : {}),
                  }
                : {}),
            },
            luck > 0 ? { ...loaded.request, luckSpent: luck } : loaded.request,
            loaded.attackerTokenId,
            {
              entropy,
              strength,
              toss,
            },
          );
        });
      } else if (current.kind === 'dodge') {
        const { call } = current;
        lastFunNotation = '1d10';
        // Rzucony Unik nie woła drugi raz, zanim serwer przepisze kartę ataku.
        useRollStore.getState().skipEvasionCall(evasionCallKey(call));
        void digestSamples(samples).then((entropy) => {
          sendAttackEvade(
            call.messageId,
            call.pending.characterId,
            { entropy, strength, toss },
            call.pending.tokenId,
            luck,
          );
        });
      } else if (current.kind === 'evasion') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          // Stage 16h: the same gesture, the opposite side of the table. A
          // smart round is corrected by whoever fired it, so it goes to its own
          // event — which leaves the defender's dodge unspent.
          if (loaded.kind === 'smart' && loaded.characterId) {
            sendAttackSmart(
              loaded.messageId,
              loaded.characterId,
              { entropy, strength, toss },
              luck,
            );
            return;
          }
          sendAttackEvade(
            loaded.messageId,
            loaded.characterId,
            { entropy, strength, toss },
            loaded.tokenId,
            luck,
          );
        });
      } else if (current.kind === 'grapple') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          const gesture: RollGesture = { entropy, strength, toss };
          // The same roll either way — only the address differs (stage 14d).
          if (loaded.resist) {
            sendGrappleResist(loaded.resist.messageId, loaded.characterId, gesture, luck);
          } else if (loaded.attempt) {
            sendGrappleAttempt(
              loaded.characterId,
              loaded.attempt.targetTokenId,
              loaded.attempt.intent,
              loaded.attempt.attackerTokenId,
              gesture,
              luck,
            );
          }
        });
      } else if (current.kind === 'facedown') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          const gesture: RollGesture = { entropy, strength, toss };
          // One roll, two addresses (stage 23c) — the same shape the grapple
          // slot above uses, and for the same reason.
          if (loaded.resist) {
            sendFacedownResist(loaded.resist.messageId, loaded.characterId, gesture, luck);
          } else if (loaded.attempt) {
            sendFacedownAttempt(
              loaded.characterId,
              loaded.attempt.targetTokenId,
              loaded.attempt.challengerTokenId,
              gesture,
              luck,
            );
          }
        });
      } else if (current.kind === 'direct') {
        const { pending: loaded } = current;
        lastFunNotation = '1d10';
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          loaded.fire({ entropy, strength, toss }, luck);
        });
      } else if (current.kind === 'creation') {
        const { pending: loaded } = current;
        lastFunNotation = loaded.notation;
        useRollStore.getState().clearCup();
        void digestSamples(samples).then((entropy) => {
          // The creator holds the draft, so it takes the answer — and loads
          // the next stat or table when the throw came from „Weź kubek".
          void rollCreationFromCup(loaded, { entropy, strength, toss });
        });
      } else if (current.kind === 'roll' || current.kind === 'randtable') {
        if (current.kind === 'roll') lastFunNotation = current.notation;
        void digestSamples(samples).then((entropy) => {
          const gesture: RollGesture = { entropy, strength, toss };
          sendChatInput(useChatStore.getState().draft, gesture);
          useChatStore.getState().setDraft('');
        });
      } else {
        void playFunRoll(lastFunNotation, strength, toss);
      }
    };

    const onCancel = () => {
      setShaking(false);
      setPos(null);
      samplesRef.current = [];
      recentRef.current = [];
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };

    // Wobble amplitude follows the hand: impulses from pointer moves decay
    // exponentially, so a stopped cursor means a still cup within ~0.5 s.
    let raf = 0;
    let lastFrame = performance.now();
    const animateRattle = (t: number) => {
      energyRef.current *= Math.exp(-(t - lastFrame) / 180);
      lastFrame = t;
      if (energyRef.current < 0.02) energyRef.current = 0;
      cupRef.current?.style.setProperty('--rattle', (energyRef.current * 9).toFixed(2));
      raf = requestAnimationFrame(animateRattle);
    };
    raf = requestAnimationFrame(animateRattle);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', throwDice);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      cupRef.current?.style.removeProperty('--rattle');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', throwDice);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, [shaking]);

  if (!synced || !campaign) return null;
  // Między sesjami (44c) kubek jest tylko kubkiem kreatora — rzuty stołu i tak
  // odrzuci serwer, więc nie ma czego zapowiadać.
  if (betweenSessions && mode.kind !== 'creation') return null;

  const placed = dragPoint ?? placement.position;

  const startGrab = (e: React.PointerEvent) => {
    // Prawy przycisk należy do menu kubka, środkowy do niczego.
    if (e.button !== 0) return;
    e.preventDefault();
    // Odblokowany kubek tylko się przesuwa (decyzja MG z 10.11): rzut, także
    // wezwany, czeka na zablokowanie.
    if (unlocked) {
      const from = placed ?? defaultCupPosition(placement.viewport);
      gripRef.current = {
        dx: e.clientX - from.x,
        dy: e.clientY - from.y,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      setMoving(true);
      return;
    }
    // Grabbing the cup scoops any dice still tumbling back into it.
    sweepDice();
    samplesRef.current = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    recentRef.current = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    rattleRef.current = { lastAt: 0, travel: 0, lastX: e.clientX, lastY: e.clientY };
    energyRef.current = 0;
    setPos({ x: e.clientX, y: e.clientY });
    setShaking(true);
  };

  const modeClass =
    mode.kind === 'call'
      ? ' dice-cup--call'
      : mode.kind === 'dodge'
        ? ' dice-cup--dodge'
        : mode.kind === 'attack' || mode.kind === 'damage'
          ? ' dice-cup--attack'
          : mode.kind === 'creation'
            ? ' dice-cup--creation'
            : mode.kind === 'evasion' ||
                mode.kind === 'grapple' ||
                mode.kind === 'facedown' ||
                mode.kind === 'direct'
              ? ' dice-cup--sheet'
              : mode.kind === 'initiative'
                ? ' dice-cup--sheet'
                : mode.kind === 'sheet'
                  ? mode.pending.visibility === 'gm'
                    ? ' dice-cup--gm'
                    : ' dice-cup--sheet'
                  : mode.kind === 'roll'
                    ? mode.visibility === 'gm'
                      ? ' dice-cup--gm'
                      : ' dice-cup--hot'
                    : mode.kind === 'randtable'
                      ? ' dice-cup--gm'
                      : '';
  const placeClass = `${placed ? ' dice-cup--moved' : ''}${
    placed && !shaking && cupLabelOnLeft(placed, placement.viewport) ? ' dice-cup--label-left' : ''
  }${unlocked ? ' dice-cup--unlocked' : ''}`;
  const modeTitle =
    mode.kind === 'call'
      ? isChaseRaceCall(mode.entry)
        ? `Wyścig! Potrząśnij i rzuć: ${mode.entry.characterName} — ${mode.entry.rollLabel} · Szczęście w menu kubka (prawy przycisk)`
        : `Wezwanie od ${mode.entry.calledByName}: ${mode.entry.characterName} — ${callLabel(mode.entry, luck)} · Potrząśnij i rzuć · Szczęście w menu kubka (prawy przycisk)`
      : mode.kind === 'dodge'
        ? `Atak na ${mode.call.defenderName}! Potrząśnij i rzuć ${
            mode.call.area === 'blast' ? 'Odskok' : 'Unik'
          } (ZW + Unik musi przebić ${mode.call.attackTotal}) · Esc odkłada kubek, obrażenia dalej czekają`
        : mode.kind === 'damage'
          ? `Trafienie! Potrząśnij i rzuć: ${mode.pending.characterName} — ${mode.pending.title} · Esc odkłada rzut`
          : mode.kind === 'creation'
            ? `Potrząśnij i rzuć: ${mode.pending.title} · Esc odkłada kubek`
            : mode.kind === 'attack'
              ? `Potrząśnij i strzel: ${mode.pending.title} · Esc odkłada atak`
              : mode.kind === 'evasion'
                ? `Potrząśnij i rzuć: ${mode.pending.title} · Esc odkłada rzut`
                : mode.kind === 'grapple' || mode.kind === 'facedown'
                  ? `Potrząśnij i rzuć: ${mode.pending.title} · Esc odkłada rzut`
                  : mode.kind === 'direct'
                    ? `Potrząśnij i rzuć: ${directLabel(mode.pending, luck)} · Esc odkłada rzut`
                    : mode.kind === 'initiative'
                      ? `Potrząśnij i rzuć inicjatywę: ${mode.pending.name} — ${initiativeLabel(
                          initiativeCupModifier(mode.pending, tokens, characters, registry),
                        )} · Esc odkłada rzut`
                      : mode.kind === 'sheet'
                        ? `Potrząśnij i rzuć: ${mode.pending.characterName} — ${sheetLabel(mode.pending, luck)}${
                            mode.pending.visibility === 'gm' ? ' (do MG)' : ''
                          } · Esc odkłada rzut`
                        : mode.kind === 'roll'
                          ? `Potrząśnij i rzuć: ${displayDiceNotation(mode.notation)}${mode.visibility === 'gm' ? ' (do MG)' : ''} — wynik liczy się w grze`
                          : mode.kind === 'randtable'
                            ? `Potrząśnij i losuj z tabeli: ${mode.tableName}`
                            : 'Potrząśnij i rzuć na niby (wpisz /r <formuła>, by rzut się liczył)';
  const title = unlocked
    ? 'Kubek odblokowany: przeciągnij go lewym przyciskiem. Prawy przycisk: zablokuj, żeby znów rzucać.'
    : `${modeTitle}${luck > 0 ? ` · Szczęście +${luck}` : ''} · prawy przycisk: Szczęście i przenoszenie`;

  return (
    <>
      <div
        ref={cupRef}
        className={`dice-cup${modeClass}${placeClass}${shaking ? ' dice-cup--shaking' : ''}`}
        style={
          shaking && pos
            ? {
                left: pos.x,
                right: 'auto',
                top: pos.y,
                bottom: 'auto',
                transform: 'translate(-50%, -50%)',
              }
            : placed
              ? cupPlacedStyle(placed, placement.viewport)
              : undefined
        }
        title={title}
        onPointerDown={startGrab}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!shaking && !moving) setMenu({ x: e.clientX, y: e.clientY });
        }}
        role="button"
        aria-label={title}
      >
        <span className="dice-cup-icon">
          <svg viewBox="0 0 24 24" width="39" height="39" aria-hidden="true">
            {/* dice cup: tapered tumbler with two pips */}
            <path
              d="M5 3h14l-2 13.5a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 16.5L5 3Z"
              fill="currentColor"
              opacity="0.9"
            />
            <ellipse cx="12" cy="3" rx="7" ry="1.6" fill="currentColor" />
            <circle cx="10" cy="10" r="1.2" fill="var(--bg)" />
            <circle cx="14" cy="13" r="1.2" fill="var(--bg)" />
          </svg>
          {luck > 0 && <span className="dice-cup-luck-badge">+{luck}</span>}
        </span>
        {mode.kind === 'call' && (
          <span className="dice-cup-label">{callLabel(mode.entry, luck)}</span>
        )}
        {mode.kind === 'roll' && (
          <span className="dice-cup-label">{displayDiceNotation(mode.notation)}</span>
        )}
        {mode.kind === 'randtable' && <span className="dice-cup-label">🎲 {mode.tableName}</span>}
        {mode.kind === 'damage' && <span className="dice-cup-label">{mode.pending.title}</span>}
        {mode.kind === 'dodge' && (
          <span className="dice-cup-label">{mode.call.pending.title}!</span>
        )}
        {mode.kind === 'attack' && (
          <span className="dice-cup-label">{attackLabel(mode.pending, luck)}</span>
        )}
        {(mode.kind === 'evasion' || mode.kind === 'grapple' || mode.kind === 'facedown') && (
          <span className="dice-cup-label">{mode.pending.title}</span>
        )}
        {mode.kind === 'direct' && (
          <span className="dice-cup-label">{directLabel(mode.pending, luck)}</span>
        )}
        {mode.kind === 'creation' && <span className="dice-cup-label">{mode.pending.title}</span>}
        {mode.kind === 'sheet' && (
          <span className="dice-cup-label">{sheetLabel(mode.pending, luck)}</span>
        )}
        {mode.kind === 'initiative' && (
          <span className="dice-cup-label">
            {initiativeLabel(initiativeCupModifier(mode.pending, tokens, characters, registry))}
          </span>
        )}
      </div>
      {menu && (
        <DiceCupMenu
          x={menu.x}
          y={menu.y}
          luck={luck}
          luckPool={luckPool}
          luckOff={luckOffReason(mode, luckSheet, luckPool)}
          unlocked={unlocked}
          moved={placement.position !== null}
          onLuck={(next) => useRollStore.getState().setCupLuck(next)}
          onToggleLock={() => setUnlocked((value) => !value)}
          onResetPlace={() => place(null)}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}
