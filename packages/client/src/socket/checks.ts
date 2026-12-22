import type {
  CharacterRollPayload,
  CheckCallPayload,
  CheckCancelPayload,
  CheckRequestCancelPayload,
  CheckRequestPayload,
  CheckRequestResolvePayload,
  CpredRollRequest,
  RollGesture,
  SneakRequestPayload,
  SneakStopPayload,
  SocketAck,
} from '@vtt/shared';
import { CPRED_CRYO_PROBLEMS, CPRED_FANS_PROBLEMS, CPRED_PUBLICATION_PROBLEMS } from '@vtt/shared';
import { noteAck } from '../notices.js';
import { combatErrorText } from './combat.js';
import { emitEconomy, emitSceneAck, socket } from './connection.js';
import { fieldRepairErrorText } from './recovery.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';
import { repairWorkErrorText } from './vehicle-trade.js';

/** Rzuty z karty, wezwania i prośby o Test, skradanie — oraz odmowy rzutu. */

/** Polish hints for the sheet-roll rejections the server can return. */
export function rollAckErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'CHARACTER_NOT_FOUND':
      return 'Nie możesz rzucać tą postacią.';
    case 'NOT_ENOUGH_LUCK':
      return 'Za mało punktów Szczęścia w puli.';
    case 'UNKNOWN_SKILL':
      return 'Nieznana umiejętność — odśwież stronę.';
    case 'UNKNOWN_STAT':
      return 'Nieznana cecha — odśwież stronę.';
    case 'BAD_MODIFIER':
      return 'Modyfikator sytuacyjny poza dozwolonym zakresem.';
    case 'TOKEN_HAS_NO_PROFILE':
      return 'Ta figura nie ma profilu bojowego — uzupełnij go w menu żetonu.';
    case 'STATIST_CANNOT_ROLL_THIS':
      return 'Figura bez karty rzuca na obrażenia i Umiejętnościami wpisanymi w jej profil.';
    // #27 — obrażenia za atak rzuca figura, która strzelała, nie ta z tą samą bronią.
    case 'NOT_THE_SHOOTER':
      return 'Obrażenia za ten atak rzuca ten, kto go wykonał.';
    // #56 — jedno trafienie, jeden rzut obrażeń (03.10).
    case 'DAMAGE_ALREADY_ROLLED':
      return 'Obrażenia za to trafienie już rzucono — ponownie dopiero po „Cofnij” MG.';
    // Test Przeżywalności (17.10): raz, na początku tury, i tylko Śmiertelnie Ranny.
    case 'NOT_MORTALLY_WOUNDED':
      return 'Test Przeżywalności rzuca tylko Śmiertelnie Ranny.';
    case 'DEATH_SAVE_NOT_DUE':
      return 'W walce Test Przeżywalności rzucasz raz, na początku swojej tury.';
    // Unik przed obrażeniami (03.10, decyzja MG po T8b).
    case 'AWAITING_EVASION':
      return 'Obrażenia czekają, aż cel zdecyduje o uniku („Unik” albo „Bez uniku” na karcie ataku).';
    // Stage 30b — the three refusals „Leczenie" can come back with.
    case 'INJURY_NOT_FOUND':
      return 'Ta figura nie ma już tej rany.';
    case 'NO_TREATMENT':
      return 'Ta rana nie ma drogi leczenia, którą VTT umie rozstrzygnąć („Nd.").';
    case 'NO_SURGERY':
      return 'Chirurgia jest dostępna tylko Medykom z punktami w tej Specjalizacji.';
    // Stage 15 — the two the quick fix adds.
    case 'SELF_TREATMENT':
      return 'Nie można leczyć samego siebie — załatać można (s. 223).';
    case 'INJURY_ALREADY_PATCHED':
      return 'Ta rana jest już załatana — jej efekt milczy do końca dnia.';
    // Etap 32 — wezwanie do Testu, które w międzyczasie przestało czekać.
    case 'CALL_NOT_FOUND':
      return 'Nie znalazłem tego wezwania na czacie.';
    case 'CALL_CLOSED':
      return 'To wezwanie jest już rozliczone albo odwołane.';
    case 'CALL_NOT_YOURS':
      return 'To wezwanie należy do kogoś innego.';
    // 19.10 — Test gracza pada wyłącznie na wezwanie, z progiem od MG.
    case 'CHECK_NEEDS_GM_DV':
      return 'Test rzucasz dopiero, gdy MG ustali jego Poziom Trudności — kliknij Umiejętność na karcie, żeby go poprosić.';
    // Ustabilizowanie od 03.09 wymaga długości ramienia — to czynność przy
    // pacjencie, a nie na odległość.
    case 'STABILIZE_OUT_OF_REACH':
      return 'Za daleko — Ustabilizowanie wymaga zasięgu ramienia (2 m).';
    case 'STABILIZE_NOT_WOUNDED':
      return 'Ta figura nie jest ranna — nie ma czego stabilizować.';
    case 'STABILIZE_NOT_ON_SCENE':
      return 'Ta postać nie ma figury na scenie pacjenta — nie ma jak go dosięgnąć.';
    // Etap 71c0 — Prowizorka jako Test przez kubek.
    case 'UNKNOWN_ARMOR':
    case 'NO_REPAIR_SPECIALTY':
    case 'ARMOR_INTACT':
    case 'ALREADY_PATCHED':
    case 'PATCH_SPENT':
      return fieldRepairErrorText(code);
    // Etap 71c2 — zwykła naprawa i montaż ulepszenia auta Technikiem.
    case 'NOTHING_TO_REPAIR':
    case 'NO_UPGRADE_SPECIALTY':
    case 'NOT_MOTO_ONE':
    case 'TECH_UPGRADE_USED':
    case 'UNKNOWN_UPGRADE':
    case 'UPGRADE_NOT_FOR_KIND':
    case 'UPGRADE_ONCE':
    case 'UPGRADE_NEEDS_REINFORCED':
    case 'UPGRADE_NEEDS_SIDECAR':
    case 'VEHICLE_NOT_FOUND':
    case 'NOT_ENOUGH_EDDIES':
    case 'COMBAT_LOCKED':
    case 'NO_FABRICATE_SPECIALTY': // od 71d2 — Praca Twórcy
    case 'NOT_FABRICABLE':
    case 'NO_PRICE_BAND':
    case 'UPGRADE_BY_GM':
    case 'ALREADY_UPGRADED':
    case 'UPGRADE_NOT_FOR_ITEM':
    case 'PICK_UPGRADE_AMMO':
    case 'FAST_REPAIR_ARMOR_ONLY':
    case 'UNKNOWN_ITEM':
    case 'ENTRY_NOT_FOUND':
      return repairWorkErrorText(code);
    // Etap 71d2 — pacjent w worku kriopompy.
    case 'IN_CRYO':
      return CPRED_CRYO_PROBLEMS.IN_CRYO;
    // Etap 71f — fani Rockera i rejestr publikacji Media.
    case 'NO_FAN_GROUP':
    case 'FANS_REFUSED':
    case 'FANS_IN_COMBAT':
      return CPRED_FANS_PROBLEMS[code];
    case 'NO_TOPIC':
    case 'ALREADY_PUBLISHED':
      return CPRED_PUBLICATION_PROBLEMS[code];
    // Akcja Prowizorki i Ustabilizowania — odmowy budżetu tury mówią po swojemu.
    case 'NO_ACTION_LEFT':
    case 'NOT_YOUR_TURN':
    case 'STATUS_BLOCKED':
      return combatErrorText(code);
    default:
      return `Błąd rzutu: ${code}`;
  }
}

/**
 * Sends a sheet check. The server re-derives every modifier from the stored
 * sheet (wound penalty included), spends the Luck and rolls — the client only
 * declares the intention and hands over the cup gesture.
 */
export function sendCharacterRoll(
  /** Sheet rolling; omitted for a statist, whose token carries the numbers. */
  characterId: string | undefined,
  request: CpredRollRequest,
  visibility: 'public' | 'gm',
  gesture?: RollGesture,
  /** Figure rolling when there is no sheet — read only without a character. */
  attackerTokenId?: string,
  /** Wezwanie MG, na które ten rzut odpowiada (etap 32). */
  callMessageId?: number,
): void {
  const payload: CharacterRollPayload<CpredRollRequest> = {
    ...(characterId ? { characterId } : { attackerTokenId }),
    request,
    visibility,
    ...(callMessageId !== undefined ? { callMessageId } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('character:roll', payload, (ack: SocketAck<{ messageId: number }>) => {
    noteAck('check', ack, rollAckErrorText);
  });
}

/**
 * „Wezwij do Testu" (etap 32) — MG prosi jedną postać o rzut na nietypowe
 * wydarzenie. Zwraca id karty wezwania, która staje na czacie z przyciskiem.
 */
export const callCheck = (payload: CheckCallPayload<CpredRollRequest>) =>
  emitSceneAck<{ messageId: number }>('check:call', payload);

/** „Rzuć za gracza” na karcie Wyścigu (etap 72c, MG) — z karty, bez Szczęścia. */
export const rollChaseRaceFor = (messageId: number, vehicleId: string) =>
  emitSceneAck('chase:race-roll', { messageId, vehicleId });

/** „Pomiń Wyścig” (etap 72c, MG) — kto nie rzucił, jedzie bez zrywu; runda rusza. */
export const skipChaseRace = (messageId: number) => emitSceneAck('chase:race-skip', { messageId });

/** „Odwołaj" na karcie wezwania — działa, dopóki nikt nie potrząsnął kubkiem. */
export const cancelCheck = (messageId: number) =>
  emitSceneAck('check:cancel', { messageId } satisfies CheckCancelPayload);

/**
 * „Poproś MG o Test" (etap 40) — gracz wskazuje z własnej karty Umiejętność
 * albo Cechę i dopisuje zdanie „po co". Ani progu, ani widoczności tu nie ma:
 * jedno i drugie należy do MG i dochodzi dopiero przy zgodzie.
 */
export const requestCheck = (payload: CheckRequestPayload<CpredRollRequest>) =>
  emitSceneAck<{ messageId: number }>('check:request', payload);

/** „Wycofaj" na własnej karcie prośby — dopóki MG nie odpowiedział. */
export const cancelCheckRequest = (messageId: number) =>
  emitSceneAck('check:request-cancel', { messageId } satisfies CheckRequestCancelPayload);

/** Klik w szczebel drabinki albo „Odmów" na karcie prośby — MG only. */
export const resolveCheckRequest = (payload: CheckRequestResolvePayload) =>
  emitSceneAck<{ callMessageId?: number }>('check:request-resolve', payload);

/** „Skradanie” na pasku (etap 61) — prośba do MG o Test Skradania tą figurą. */
export const requestSneak = (tokenId: string) =>
  emitSceneAck<{ messageId: number }>('sneak:request', { tokenId } satisfies SneakRequestPayload);

/** „Przestań się skradać” (gracz) albo „Przerwij skradanie” (MG). */
export const stopSneak = (tokenId: string) =>
  emitSceneAck('sneak:stop', { tokenId } satisfies SneakStopPayload);

/** Odmowy drogi skradania — prośba, rzut i wyjście z trybu. */
export function sneakErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'SNEAK_ACTIVE':
      return 'Ta postać już się skrada.';
    case 'SNEAK_PENDING':
      return 'Prośba o skradanie już czeka na MG.';
    case 'SNEAK_NO_SHEET':
      return 'Skradać się może tylko figura z kartą postaci.';
    case 'SNEAK_NOT_ACTIVE':
      return 'Ta figura się nie skrada.';
    case 'STATUS_BLOCKED':
      return 'W tym stanie postać się nie skrada.';
    case 'NOT_YOUR_TURN':
      return 'W walce skradasz się w swojej turze.';
    case 'NO_ACTION_LEFT':
      return 'W walce wejście w skradanie kosztuje Akcję — tej tury już jej nie masz.';
    case 'FORBIDDEN':
      return 'Skradasz się tylko własną figurą.';
    case 'TOKEN_NOT_FOUND':
      return 'Tej figury już nie ma na mapie.';
    default:
      return checkRequestErrorText(code);
  }
}

/** Polskie zdania odmów prośby o Test (etap 40). */
export function checkRequestErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'CHARACTER_NOT_FOUND':
      return 'Nie ma takiej postaci w tej kampanii.';
    case 'CHARACTER_NOT_YOURS':
      return 'O Test prosi się własną kartą — cudzej nie ruszasz.';
    case 'REQUEST_NOT_FOUND':
      return 'Nie znalazłem tej prośby na czacie.';
    case 'REQUEST_CLOSED':
      return 'Ta prośba jest już rozstrzygnięta albo wycofana.';
    case 'REQUEST_NOT_YOURS':
      return 'Wycofać prośbę może tylko ten, kto ją wysłał.';
    case 'REQUEST_LIMIT':
      return 'Masz już trzy prośby czekające na MG — poczekaj albo wycofaj jedną.';
    case 'UNKNOWN_SKILL':
      return 'Nieznana umiejętność — odśwież stronę.';
    case 'UNKNOWN_STAT':
      return 'Nieznana cecha — odśwież stronę.';
    case 'FORBIDDEN':
      return 'O prośbach rozstrzyga MG.';
    case 'BAD_REQUEST':
      return 'Niepełna prośba — wybierz Umiejętność albo Cechę.';
    default:
      return `Błąd prośby o Test: ${code}`;
  }
}

export function checkCallErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'CHARACTER_NOT_FOUND':
      return 'Nie ma takiej postaci w tej kampanii.';
    case 'UNKNOWN_SKILL':
      return 'Nieznana umiejętność — odśwież stronę.';
    case 'UNKNOWN_STAT':
      return 'Nieznana cecha — odśwież stronę.';
    case 'CALL_NOT_FOUND':
      return 'Nie znalazłem tego wezwania na czacie.';
    case 'CALL_CLOSED':
      return 'To wezwanie jest już rozliczone albo odwołane.';
    case 'FORBIDDEN':
      return 'Wezwania do Testu wystawia MG.';
    case 'BAD_REQUEST':
      return 'Niepełne wezwanie — sprawdź próg i wybraną Umiejętność.';
    default:
      return `Błąd wezwania: ${code}`;
  }
}

/** MG przesuwa zegar o czas pracy z karty rzutu (etap 71c2). */
export async function moveClockFromRoll(messageId: number): Promise<void> {
  const ack = await emitEconomy<{ minutes: number }>('roll:clock', { messageId });
  noteAck('clock', ack, (code) =>
    code === 'CLOCK_ALREADY_MOVED'
      ? 'Zegar przesunięto już o tę pracę.'
      : `Serwer nie przesunął zegara (${code}).`,
  );
}
