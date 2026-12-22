import type { CheckCallEntry, CpredRollRequest } from '@vtt/shared';
import { cpredInjuryModifiers, planCpredRoll } from '@vtt/shared';
import { useCharacterStore } from './stores/characterStore.js';
import { useRollStore } from './stores/rollStore.js';

/**
 * Wezwania na kubku — wspólne dla kubka (`DiceCup`), kart czatu i czynności,
 * które wezwanie wystawiają (`call-cup.ts`). Osobno od komponentu (etap 92b),
 * bo menu kubka sięga do `hud.ts`, a ten przez skradanie wraca do wezwań.
 */

/**
 * Plan Testu z wezwania dla karty wezwanego — ta sama czysta funkcja co na
 * serwerze, z płaskimi karami ran karty (jak dawniej okno rzutu). Bez
 * Szczęścia: to dolicza się z licznika kubka w chwili rzutu.
 */
export function planCall(entry: CheckCallEntry) {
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
export function callRequest(entry: CheckCallEntry, luck: number): CpredRollRequest {
  const request = entry.system as unknown as CpredRollRequest;
  return {
    kind: request.kind === 'stat' ? 'stat' : 'skill',
    ...(request.skillId ? { skillId: request.skillId } : {}),
    ...(request.statId ? { statId: request.statId } : {}),
    modifier: entry.modifier ?? 0,
    luckSpent: luck,
  };
}
