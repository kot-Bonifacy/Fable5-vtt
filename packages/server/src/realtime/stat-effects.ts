/**
 * Efekty czasowe modyfikujące Cechy (etap 39) — nakładanie, zdejmowanie,
 * wygasanie.
 *
 * Dwa wejścia i trzy wyjścia. Wejścia: ręka MG (`character:stat-effect`)
 * i Czarny LOD, który trafił netrunnera (`netice.ts`). Wyjścia: guzik
 * „zdejmij" u MG, przemiatanie rund na granicy tury (`timed-effects.ts`)
 * i przemiatanie zegara świata po skoku MG (`gametime.ts`).
 *
 * Wszystkie pięć dróg schodzi się w `applyStatEffect` i `sweepStatEffects`,
 * i to jest cała reguła architektoniczna tego pliku: efekt, którego termin
 * policzyłaby druga funkcja, byłby efektem, który przy jednym z dwóch zegarów
 * nie schodzi nigdy.
 *
 * **Liczba pada raz.** „1k6" z opisu Nerwosolu jest instrukcją dla chwili
 * nałożenia — serwer rzuca, zapisuje wynik na wierszu i od tej chwili efekt
 * jest liczbą, nie formułą. Efekt trzymający formułę przeliczałby się przy
 * każdym odczycie karty i zmieniałby ją sam, ilekroć ktoś na nią spojrzy.
 */

import { campaignGmUser } from './campaign-gm.js';
import type { Character } from '../generated/prisma/client.js';
import type {
  CharacterStatEffectPayload,
  CombatActionLogEntry,
  CpredEffectClock,
  CpredStatEffect,
  CpredWoundSuspension,
} from '@vtt/shared';
import { remindRumourWeek } from './role-records.js';
import {
  CPRED_HOUR_S,
  CPRED_STAT_EFFECTS_MAX,
  CPRED_STAT_EFFECT_DURATION_MAX_S,
  CPRED_STAT_EFFECT_VALUE_MAX,
  ROLE_GM,
  cpredStatEffectDeadlines,
  describeCpredStatEffect,
  describeCpredWoundSuspension,
  isCpredStatId,
  parseRollNotation,
  rollFormula,
} from '@vtt/shared';
import {
  applyStatEffectToSheet,
  clearWoundSuspensionOnSheet,
  expireSheetStatEffects,
  removeStatEffectFromSheet,
  setWoundSuspensionOnSheet,
} from '../sheets.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { INCLUDE_CHAT_NAMES, broadcastChatMessage, toChatMessageView } from './chat-io.js';
import { createMixedRng } from './dice-rng.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { emitTokensOfCharacter } from './tokens/emit.js';
import { settleExpiredChems } from './chems-expiry.js';
import { markDebtsOverdue } from './debt-overdue.js';
import { campaignGameTime } from './game-clock.js';

/** Krótkie id wiersza — ta sama długość co `newRowId` u klienta. */
function newEffectId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Obie wskazówki zegara naraz, dla tej kampanii i tej sceny.
 *
 * Runda bywa `null` (poza starciem), minuta świata nie bywa nigdy — od etapu 37
 * każda kampania ma zegar. Dlatego efekt nałożony poza walką i tak dostaje
 * termin: bez niego wisiałby, dopóki MG go nie zdejmie ręcznie.
 */
export async function effectClock(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null | undefined,
): Promise<CpredEffectClock> {
  const time = await campaignGameTime(deps.ctx.prisma, campaignId);
  // Rundę czytamy tutaj, a nie przez `activeRoundOfScene` z `timed-effects.ts`:
  // tamten moduł woła **ten**, a dwa importy w obie strony to cykl, który przy
  // pierwszym przestawieniu kolejności wywali się pustym obiektem w środku
  // ładowania. Zapytanie jest jednowierszowe i nie warte tego ryzyka.
  const combat = sceneId ? await deps.ctx.prisma.combat.findUnique({ where: { sceneId } }) : null;
  // Runda 0 znaczy „zebrani, nikt jeszcze nie działał" — nic nie liczy.
  return { round: combat && combat.round >= 1 ? combat.round : null, minutes: time.minutes };
}

/**
 * To samo dla **postaci**, a nie dla sceny, którą akurat ogląda pytający.
 *
 * Różnica jest ostra i wyszła przy pierwszym teście: MG nakłada efekt z okna
 * karty, a okno karty nie zmienia oglądanej sceny — więc `viewedSceneId` bywa
 * pusty albo wskazuje zupełnie inną scenę niż ta, na której figura właśnie się
 * bije. Pytanie „czy coś liczy rundy" dotyczy **celu**, nie widza, więc runda
 * czyta się ze sceny, na której cel stoi. Gdy figur jest kilka, wygrywa ta
 * stojąca w trwającej walce: efekt nałożony w starciu ma zejść na granicy tury.
 */
export async function effectClockForCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  fallbackSceneId: string | null | undefined,
): Promise<CpredEffectClock> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId, scene: { campaignId } },
    select: { sceneId: true },
  });
  for (const token of tokens) {
    const clock = await effectClock(deps, campaignId, token.sceneId);
    if (clock.round !== null) return clock;
  }
  return effectClock(deps, campaignId, tokens[0]?.sceneId ?? fallbackSceneId);
}

/** Co wołający chce nałożyć — liczba jest już wylosowana. */
export interface StatEffectInput {
  stat: CpredStatEffect['stat'];
  value: number;
  source: string;
  durationS: number;
  compendiumId?: string;
  /** „1k6" — notacja, z której padła liczba; sam napis, do podpowiedzi. */
  rolled?: string;
}

/**
 * Nakłada jeden efekt na kartę i rozsyła zmianę.
 *
 * Zwraca zapisany wiersz albo `null`, gdy lista karty jest pełna. Nie odkłada
 * karty na czacie — o tym rozstrzyga wołający: Czarny LOD dopisuje zdanie do
 * **swojej** karty ataku (jedna karta na jedno trafienie), a MG dostaje własną.
 */
export async function applyStatEffect(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  input: StatEffectInput,
  clock: CpredEffectClock,
): Promise<CpredStatEffect | null> {
  const effect: CpredStatEffect = {
    id: newEffectId(),
    stat: input.stat,
    value: input.value,
    source: input.source,
    durationS: input.durationS,
    ...(input.compendiumId ? { compendiumId: input.compendiumId } : {}),
    ...(input.rolled ? { rolled: input.rolled } : {}),
    ...cpredStatEffectDeadlines(clock, input.durationS),
  };
  const applied = applyStatEffectToSheet(character, deps.ctx.cpred, effect);
  if (!applied) return null;
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: applied.data },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  return effect;
}

/**
 * Zapisuje na karcie zawieszenie kar Poważnie Rannego — Stym (12.09.2026).
 *
 * Tutaj, a nie w `recovery.ts`, z tego samego powodu co `applyStatEffect`:
 * terminy liczy **jedna** funkcja (`cpredStatEffectDeadlines`), a wygaszają
 * je te same dwa przemiatania. Zwraca zapisaną kartę, bo wołający układa
 * przypis z tego, co z zastrzyku wynika teraz.
 */
export async function applyWoundSuspension(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  input: { source: string; durationS: number },
  clock: CpredEffectClock,
): Promise<Character> {
  const suspension: CpredWoundSuspension = {
    id: newEffectId(),
    source: input.source,
    durationS: input.durationS,
    ...cpredStatEffectDeadlines(clock, input.durationS),
  };
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: setWoundSuspensionOnSheet(character, deps.ctx.cpred, suspension) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  return saved;
}

/**
 * Zdejmuje z **każdej** karty kampanii to, czego czas minął.
 *
 * Po kampanii, nie po scenie: efekt „na godzinę" siedzi na karcie, a karta nie
 * musi mieć w tej chwili figury na aktywnej scenie — postać, która przespała
 * noc w innym miejscu, ma prawo obudzić się bez Nerwosolu. Przemiatanie rundowe
 * z 16h chodzi po żetonach sceny, bo tamto dotyczy naklejek; to chodzi po
 * kartach, bo efekt jest wierszem karty.
 */
export async function sweepStatEffects(
  deps: RealtimeDeps,
  campaignId: string,
  clock: CpredEffectClock,
): Promise<SweptSheet[]> {
  const characters = await deps.ctx.prisma.character.findMany({ where: { campaignId } });
  const swept: SweptSheet[] = [];
  for (const character of characters) {
    const result = await expireOne(deps, campaignId, character, clock);
    if (result) swept.push(result);
  }
  const visible = swept.filter(isPublicSweep);
  if (visible.length > 0) await logStatEffects(deps, campaignId, 'Efekty wygasły', visible);
  return swept;
}

/**
 * To samo dla jednej karty — wejście przemiatania rundowego z 16h.
 *
 * Osobne, bo tamto chodzi po **żetonach sceny** (naklejka jest własnością
 * żetonu), a to po **kartach** (efekt jest wierszem karty). Karta czatu jest
 * i tutaj, bo dla stołu „minęła runda i zeszło ci osłabienie" jest tym samym
 * zdarzeniem, niezależnie od tego, który zegar je zamknął.
 */
export async function expireStatEffectsOfCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  clock: CpredEffectClock,
): Promise<CpredStatEffect[]> {
  const character = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!character || character.campaignId !== campaignId) return [];
  const result = await expireOne(deps, campaignId, character, clock);
  if (!result) return [];
  if (isPublicSweep(result)) await logStatEffects(deps, campaignId, 'Efekty wygasły', [result]);
  return result.expired;
}

/** Zdejmuje z jednej karty to, czego czas minął; `null`, gdy nie było czego. */
async function expireOne(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  clock: CpredEffectClock,
): Promise<SweptSheet | null> {
  // Etap 71e (G23): raty „pół teraz, pół za miesiąc” po terminie — ten sam
  // zegar świata, osobny wiersz dla MG (pieniądze to nie sprawa całego stołu).
  character = await markDebtsOverdue(deps, campaignId, character, clock.minutes);
  // Etap 71f (G28): tydzień bez dwóch rzutów Pogłosek — przypomnienie dla MG.
  character = await remindRumourWeek(deps, campaignId, character, clock.minutes);
  const result = expireSheetStatEffects(character, deps.ctx.cpred, clock);
  if (!result) return null;
  let saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: result.data },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  // Etap 59c: koniec dawki to rzut na uzależnienie — prywatnie, nie w wierszu
  // „Efekty wygasły”, który czyta cały stół.
  saved = await settleExpiredChems(deps, campaignId, saved, result.doses, result.coatings);
  return {
    character: saved,
    expired: result.expired,
    suspension: result.suspension,
    patches: result.patches,
    cryo: result.cryo,
    // Etap 79f (G5): chrom statysty widzi tylko MG (79d1, B7) — wiersz publiczny
    // mówi o Sandevistanie wyłącznie postaci gracza.
    sandevistan: result.sandevistan && (saved.ownerId !== null || saved.heldOwnerId !== null),
  };
}

/** Czy przemiatanie zdjęło coś, o czym mówi publiczny wiersz (efekt, Stym, łata). */
function isPublicSweep(row: SweptSheet): boolean {
  return (
    row.expired.length > 0 ||
    row.suspension !== null ||
    row.patches.length > 0 ||
    row.cryo ||
    row.sandevistan
  );
}

/** Karta, z której przemiatanie coś zdjęło. */
interface SweptSheet {
  character: Character;
  expired: CpredStatEffect[];
  /** Stym, któremu minął termin (12.09.2026); `null`, gdy trwa albo go nie było. */
  suspension: CpredWoundSuspension | null;
  /** Pancerz, z którego puściła Prowizorka (etap 71d1) — OB wraca do stanu sprzed łaty. */
  patches: string[];
  /** Tydzień w kriośnie minął (etap 71d2) — znów rzuty przeciw śmierci. */
  cryo: boolean;
  /** Etap 79f (G5): Sandevistan postaci gracza zgasł — godzina przerwy. */
  sandevistan: boolean;
}

/**
 * „Efekty wygasły: Frank — REF −3 (Lisz), INT −3 (Lisz)".
 *
 * Jeden wiersz na całe przemiatanie, nie karta na postać — po skoku o dobę
 * schodzi wszystko naraz, a sześć kart pogrzebałoby to, co przy stole naprawdę
 * się wtedy działo. Rodzaj `action`, jak „Minęła minuta" z 16h: nowy rodzaj
 * wiersza czatu kosztuje pięć miejsc, a ten mówi dokładnie to samo, co tamten.
 */
async function logStatEffects(
  deps: RealtimeDeps,
  campaignId: string,
  title: string,
  rows: readonly SweptSheet[],
): Promise<void> {
  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  if (!gm) return;
  const entry: CombatActionLogEntry = {
    combatantId: '',
    actorName: 'Czas',
    actionId: 'stat-effect-expired',
    actionName: title,
    note: rows
      .map((row) => {
        const parts = row.expired.map(describeCpredStatEffect);
        if (row.suspension) parts.push(describeCpredWoundSuspension(row.suspension));
        for (const name of row.patches) parts.push(`Prowizorka puściła: ${name}`);
        if (row.cryo) parts.push('kriostaza minęła — znów rzuty przeciw śmierci');
        if (row.sandevistan) parts.push('Sandevistan zgasł — godzina przerwy');
        return `${row.character.name} — ${parts.join(', ')}`;
      })
      .join(' · '),
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: gm.id,
      kind: 'action',
      text: entry.actionName,
      payload: JSON.stringify(entry),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  broadcastChatMessage(deps, campaignId, toChatMessageView(stored));
}

/**
 * MG nakłada albo zdejmuje efekt.
 *
 * Jedno zdarzenie na obie czynności, bo przy stole to jedno zdanie („już ci
 * przeszło") i bo obie kończą się tym samym zapisem karty — ta sama umowa,
 * którą `effect:expire` z 16h ma wobec naklejek i ran.
 *
 * Liczba przychodzi albo wprost (`value` — MG wie, ile), albo notacją
 * (`formula` — serwer rzuca). Nigdy oba naraz: dwa wejścia znaczyłyby, że jedno
 * jest po cichu ignorowane, a MG nie ma jak zauważyć które.
 */
export const characterStatEffectEvent = defineEvent<
  CharacterStatEffectPayload,
  {
    effect?: CpredStatEffect;
    removed?: CpredStatEffect;
    removedSuspension?: CpredWoundSuspension;
  }
>({
  name: 'character:stat-effect',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    if (typeof payload?.characterId !== 'string') throw new RealtimeError('BAD_REQUEST');
    const character = await deps.ctx.prisma.character.findUnique({
      where: { id: payload.characterId },
    });
    if (!character || character.campaignId !== campaign.id) {
      throw new RealtimeError('CHARACTER_NOT_FOUND');
    }

    if (typeof payload.effectId === 'string') {
      // Ten sam guzik zdejmuje Stym (12.09.2026): dla stołu to to samo „już ci
      // przeszło", a id zawieszenia i id efektu pochodzą z tego samego losowania.
      const removed = removeStatEffectFromSheet(character, deps.ctx.cpred, payload.effectId);
      const cleared = removed
        ? null
        : clearWoundSuspensionOnSheet(character, deps.ctx.cpred, payload.effectId);
      const next = removed?.data ?? cleared?.data;
      if (next === undefined) throw new RealtimeError('EFFECT_NOT_FOUND');
      const saved = await deps.ctx.prisma.character.update({
        where: { id: character.id },
        data: { data: next },
      });
      await emitCharacterUpsert(deps, campaign.id, toCharacterView(saved, deps.ctx.cpred));
      await emitTokensOfCharacter(deps, campaign.id, saved);
      return removed ? { removed: removed.removed } : { removedSuspension: cleared?.removed };
    }

    if (!isCpredStatId(payload.stat)) throw new RealtimeError('UNKNOWN_STAT');
    const source = typeof payload.source === 'string' ? payload.source.trim() : '';
    if (source.length === 0) throw new RealtimeError('BAD_REQUEST');
    const durationS =
      payload.durationS === undefined ? CPRED_HOUR_S : Math.round(payload.durationS);
    if (!Number.isFinite(durationS) || durationS <= 0) throw new RealtimeError('BAD_DURATION');
    if (durationS > CPRED_STAT_EFFECT_DURATION_MAX_S) throw new RealtimeError('BAD_DURATION');

    const rolled = rollStatEffectValue(payload);
    if (rolled === null) throw new RealtimeError('BAD_VALUE');

    const clock = await effectClockForCharacter(
      deps,
      campaign.id,
      character.id,
      socket.data.viewedSceneId,
    );
    const effect = await applyStatEffect(
      deps,
      campaign.id,
      character,
      {
        stat: payload.stat,
        value: rolled.value,
        source: source.slice(0, 64),
        durationS,
        ...(typeof payload.compendiumId === 'string' && payload.compendiumId.length > 0
          ? { compendiumId: payload.compendiumId }
          : {}),
        ...(rolled.notation ? { rolled: rolled.notation } : {}),
      },
      clock,
    );
    if (!effect) throw new RealtimeError('TOO_MANY_EFFECTS');
    return { effect };
  },
});

/**
 * Liczba, o którą Cecha się przesunie — wpisana albo wylosowana.
 *
 * `null` znaczy „to nie jest zmiana Cechy": zero, wartość spoza zakresu albo
 * notacja, której nie da się przeczytać. Zero jest odmową świadomie — efekt
 * zmieniający Cechę o nic byłby chipem, który nic nie robi, i jedyne, co by
 * dawał, to fałszywe wrażenie, że coś działa.
 */
function rollStatEffectValue(
  payload: CharacterStatEffectPayload,
): { value: number; notation?: string } | null {
  if (typeof payload.formula === 'string' && payload.formula.trim().length > 0) {
    if (payload.value !== undefined) return null;
    const parsed = parseRollNotation(payload.formula);
    if (!parsed.ok) return null;
    const total = rollFormula(parsed.formula, createMixedRng()).total;
    const value = payload.negative === true ? -Math.abs(total) : Math.abs(total);
    if (value === 0 || Math.abs(value) > CPRED_STAT_EFFECT_VALUE_MAX) return null;
    return { value, notation: payload.formula.trim().slice(0, 16) };
  }
  const value = payload.value;
  if (typeof value !== 'number' || !Number.isInteger(value) || value === 0) return null;
  if (Math.abs(value) > CPRED_STAT_EFFECT_VALUE_MAX) return null;
  return { value };
}

/** Ile efektów jeszcze zmieści się na karcie — dla okna MG. */
export const STAT_EFFECTS_MAX = CPRED_STAT_EFFECTS_MAX;
