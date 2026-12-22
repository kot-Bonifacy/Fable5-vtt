import type {
  ArmorShieldSwapPayload,
  ArmorWearPayload,
  CharacterChemsPayload,
  CharacterCryoAck,
  CharacterCryoPayload,
  CharacterSandevistanAck,
  CharacterSandevistanPayload,
  CharacterStashPayload,
  CharacterStatEffectPayload,
  CharacterView,
  RollGesture,
  SocketAck,
} from '@vtt/shared';
import {
  CPRED_ARMOR_WEAR_MESSAGES,
  CPRED_CHROME_SHIELD_SWAP_MESSAGES,
  CPRED_CRYO_PROBLEMS,
  CPRED_PHARMA_PICK_PROBLEMS,
  CPRED_SANDEVISTAN_PROBLEM_MESSAGES,
  CPRED_STASH_ERROR_MESSAGES,
  CPRED_STAT_EFFECT_VALUE_MAX,
  CPRED_TURN_PROBLEM_MESSAGES,
} from '@vtt/shared';
import { noteAck } from '../notices.js';
import { characterSaved, flushCharacterSave } from './characters.js';
import { combatErrorText } from './combat.js';
import { emitSceneAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

/** Zdrowie i ciało: efekty czasowe, pancerz, farmaceutyki, schowek, kriopompa, dopalacz. */

/**
 * MG nakłada albo zdejmuje efekt czasowy na Cesze (etap 39).
 *
 * Jedna funkcja na obie czynności, bo jedno jest zdarzenie: żądanie z `effectId`
 * zdejmuje, żądanie z `stat` nakłada. Odmowa idzie notatką na czat, jak przy
 * nadaniu rany wyżej — MG rzadko patrzy wtedy na kartę, a zawsze na feed.
 */
export function setStatEffect(payload: CharacterStatEffectPayload): void {
  socket?.emit('character:stat-effect', payload, (ack: SocketAck) => {
    noteAck('character', ack, statEffectAckErrorText);
  });
}

export function statEffectAckErrorText(code: string | undefined): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'EFFECT_NOT_FOUND':
      return 'Tego efektu nie ma już na karcie.';
    case 'UNKNOWN_STAT':
      return 'Nie znam takiej Cechy.';
    case 'BAD_VALUE':
      return `Zmiana Cechy musi być liczbą różną od zera, najwyżej o ${CPRED_STAT_EFFECT_VALUE_MAX}.`;
    case 'BAD_DURATION':
      return 'Czas trwania musi być dodatni i krótszy niż doba.';
    case 'TOO_MANY_EFFECTS':
      return 'Ta karta niesie już komplet efektów czasowych.';
    case 'CHARACTER_NOT_FOUND':
      return 'Nie znalazłem tej karty w kampanii.';
    case 'FORBIDDEN':
      return 'Efekty czasowe nakłada wyłącznie MG.';
    case 'OFFLINE':
      return 'Brak połączenia z serwerem.';
    default:
      return 'Nie udało się zmienić efektów czasowych.';
  }
}

/**
 * Założenie / zdjęcie pancerza (29.11.2026). W walce każdy gest kosztuje Akcję
 * i rozlicza go serwer — klient prosi, nie liczy.
 */
export async function wearArmor(
  characterId: string,
  armorRowId: string,
  mode: 'wear' | 'remove',
): Promise<void> {
  const payload: ArmorWearPayload = { characterId, armorRowId, mode };
  const ack = await emitSceneAck<CharacterView>('armor:wear', payload);
  noteAck('character', ack, armorWearErrorText);
}

/**
 * Wymiana tarczy z ręki na Tarczę kuloodporną z Wyposażenia (etap 79e2) —
 * poza walką, bez kosztu.
 */
export async function swapChromeShield(
  characterId: string,
  armorRowId: string,
  shieldRowId: string,
): Promise<void> {
  const payload: ArmorShieldSwapPayload = { characterId, armorRowId, shieldRowId };
  const ack = await emitSceneAck<CharacterView>('armor:shield-swap', payload);
  noteAck('character', ack, (code) =>
    code in CPRED_CHROME_SHIELD_SWAP_MESSAGES
      ? CPRED_CHROME_SHIELD_SWAP_MESSAGES[code as keyof typeof CPRED_CHROME_SHIELD_SWAP_MESSAGES]
      : code === 'COMBAT_LOCKED'
        ? COMBAT_LOCKED_TEXT
        : `Serwer odmówił (${code}).`,
  );
}

export function armorWearErrorText(code: string): string {
  if (code in CPRED_ARMOR_WEAR_MESSAGES) {
    return CPRED_ARMOR_WEAR_MESSAGES[code as keyof typeof CPRED_ARMOR_WEAR_MESSAGES];
  }
  if (code in CPRED_TURN_PROBLEM_MESSAGES) {
    return CPRED_TURN_PROBLEM_MESSAGES[code as keyof typeof CPRED_TURN_PROBLEM_MESSAGES];
  }
  return fieldRepairErrorText(code);
}

/** Koniec prowizorki — starte OB wraca na wiersz. Nie kosztuje nic. */
export async function endFieldRepair(characterId: string, armorRowId: string): Promise<void> {
  const ack = await emitSceneAck<CharacterView>('character:field-repair', {
    characterId,
    armorRowId,
    undo: true,
  });
  noteAck('character', ack, fieldRepairErrorText);
}

/** Polskie zdania dla odmów, którymi kończy się `character:field-repair`. */
export function fieldRepairErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'UNKNOWN_ARMOR':
      return 'Nie ma takiej sztuki pancerza na karcie.';
    case 'NO_REPAIR_SPECIALTY':
      return 'Prowizorkę robi Technik z co najmniej 1 punktem w Specjalizacji Naprawa.';
    case 'ARMOR_INTACT':
      return 'Ta sztuka ma pełne OB — nie ma czego prowizorycznie naprawiać.';
    case 'ALREADY_PATCHED':
      return 'Ta sztuka jest już na prowizorce.';
    case 'PATCH_SPENT':
      return 'Prowizorka tej sztuki już raz puściła — kolejna dopiero po pełnej naprawie (s. 147).';
    case 'FIELD_REPAIR_NEEDS_ROLL':
      return 'Prowizorkę zakłada Test — kliknij „Prowizorka” na karcie i rzuć kubkiem.';
    case 'NOT_PATCHED':
      return 'Ta sztuka nie jest na prowizorce.';
    default:
      return combatErrorText(code);
  }
}

/**
 * Jeden pełny dzień odpoczynku (s. 222–223).
 *
 * Liczby nie ma tu wcale — klient deklaruje wyłącznie „minął dzień" i czy
 * postać się nadwyrężyła. PW wylicza serwer z Budowy Ciała, chromu
 * i antybiotyku, a karta na czacie pokazuje rozbicie.
 */
export async function restForADay(characterId: string, strained = false): Promise<void> {
  const ack = await emitSceneAck<{ healed: number; hpCurrent: number; refusal: string | null }>(
    'character:rest',
    { characterId, ...(strained ? { strained: true } : {}) },
  );
  noteAck('character', ack, recoveryErrorText);
}

/** Partia dawek farmaceutyku: Test PT 13 i 200 ed surowców (s. 150). */
export async function craftPharmaceutical(
  characterId: string,
  pharmaId: string,
  gesture?: RollGesture,
  luck = 0,
): Promise<void> {
  // G40: punkt Farmaceutyków dołożony przed chwilą musi być w bazie, zanim
  // serwer zapyta, do których środków Medyk sięga.
  await characterSaved(characterId);
  const ack = await emitSceneAck<{ doses: number; balance: number }>('character:craft-pharma', {
    characterId,
    pharmaId,
    ...(luck > 0 ? { luckSpent: luck } : {}),
    ...(gesture ? { gesture } : {}),
  });
  noteAck('character', ack, recoveryErrorText);
}

/**
 * Etap 71g1 (D2): środek za punkt Farmaceutyków — wybór właściciela albo MG;
 * `remove` (tylko MG) zdejmuje wybór i punkt znów czeka.
 */
export async function pickPharmaceutical(
  characterId: string,
  pharmaId: string,
  remove = false,
): Promise<void> {
  // Punkt dołożony przed chwilą musi być w bazie, zanim serwer go policzy.
  await characterSaved(characterId);
  const ack = await emitSceneAck<CharacterView>('character:pharma-pick', {
    characterId,
    pharmaId,
    ...(remove ? { remove: true } : {}),
  });
  noteAck('character', ack, recoveryErrorText);
}

/**
 * Podanie jednej dawki (s. 150) — Akcja, gdy trwa walka.
 *
 * `targetTokenId` pominięty znaczy „sobie". Dawka schodzi z ekwipunku
 * podającego, a skutek ląduje na karcie celu — obie rzeczy robi jedno zdarzenie.
 * `hostile` to atak strzykawką bezigłową na cel, który się broni: rzut robi
 * serwer, a pudło zostawia dawkę.
 */
export async function useDose(
  characterId: string,
  gearRowId: string,
  targetTokenId?: string,
  hostile = false,
): Promise<void> {
  const ack = await emitSceneAck<{ qtyLeft: number; healed: number; hit?: boolean }>(
    'character:use-dose',
    {
      characterId,
      gearRowId,
      ...(targetTokenId ? { targetTokenId } : {}),
      ...(hostile ? { hostile: true } : {}),
    },
  );
  noteAck('character', ack, recoveryErrorText);
}

/**
 * Fiolka trucizny albo biotoksyny na lekką broń białą (etap 59b, s. 353) —
 * Akcja w walce, trucizna działa 30 minut.
 */
export async function coatWeapon(
  characterId: string,
  gearRowId: string,
  weaponRowId: string,
): Promise<void> {
  const ack = await emitSceneAck('character:coat-weapon', { characterId, gearRowId, weaponRowId });
  noteAck('character', ack, recoveryErrorText);
}

/**
 * Schowek w ciele (etap 79h2, G13): schowaj, wyjmij albo wstrzyknij fiolkę
 * z Wampirków. Akcję w walce liczy serwer.
 */
export async function sendStash(payload: CharacterStashPayload): Promise<boolean> {
  flushCharacterSave(payload.characterId);
  const ack = await emitSceneAck('character:stash', payload);
  noteAck('character', ack, stashErrorText);
  return ack.ok;
}

export function stashErrorText(code: string | undefined): string {
  if (code !== undefined && code in CPRED_STASH_ERROR_MESSAGES) {
    return CPRED_STASH_ERROR_MESSAGES[code as keyof typeof CPRED_STASH_ERROR_MESSAGES];
  }
  return code === undefined ? 'Serwer nie przyjął tej czynności.' : combatErrorText(code);
}

/** Ręka MG na chemii karty (etap 59b/59c): dawka, trucizna, terapia, uzależnienie. */
export function setChems(payload: CharacterChemsPayload): void {
  socket?.emit('character:chems', payload, (ack: SocketAck) => {
    noteAck('character', ack, statEffectAckErrorText);
  });
}

/** Polskie zdania dla odmów z trzech zdarzeń powrotu do zdrowia. */
export function recoveryErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'UNKNOWN_PHARMA':
      return 'Nie znam takiego farmaceutyku.';
    case 'NO_PHARMA_POINT':
    case 'ALREADY_PICKED':
    case 'NOT_PICKED':
      return CPRED_PHARMA_PICK_PROBLEMS[code];
    case 'PHARMA_NOT_UNLOCKED':
      return 'Ten Medyk nie ma jeszcze dostępu do tego środka — brakuje punktów w Farmaceutykach.';
    case 'NO_MEDTECH_SKILL':
      return 'Wytwarzanie wymaga Umiejętności Technologia Medyczna na poziomie co najmniej 1.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolców na surowce (200 ed za partię).';
    case 'NOT_A_CONSUMABLE':
      return 'Ten wiersz ekwipunku nie jest dawką, którą da się podać.';
    case 'NOT_A_TOXIN':
      return 'Ten wiersz nie jest fiolką trucizny ani biotoksyny.';
    case 'NOT_A_LIGHT_BLADE':
      return 'Fiolkę rozsmarowuje się wyłącznie na lekkiej broni białej (1k6).';
    case 'UNKNOWN_WEAPON':
      return 'Tej broni nie ma już na karcie.';
    case 'NO_DOSES_LEFT':
      return 'Nie ma już ani jednej dawki.';
    case 'NOT_A_MEDIC':
      return 'Postać niebędąca Medykiem nie potrafi poprawnie podawać farmaceutyków (s. 150).';
    case 'DOSE_OUT_OF_REACH':
      return 'Za daleko — zastrzyk wymaga zasięgu ramienia (2 m).';
    case 'NO_AIRHYPO':
      return 'Do zastrzyku siłą potrzebna jest Strzykawka bezigłowa w ekwipunku.';
    case 'HOSTILE_DOSE_TARGET':
      return 'Siłą podaje się komuś innemu, kto stoi na mapie — wybierz go w polu „Komu”.';
    default:
      return combatErrorText(code);
  }
}

/**
 * Kriopompa Medyka (etap 71d2, G19): odbiór pompy z Obsługi kriosystemów,
 * zamrożenie pacjenta w zasięgu ramienia (Akcja w walce), rozmrożenie
 * i uzupełnienie płynu — jedno zdarzenie `character:cryo`.
 */
export async function sendCryo(payload: CharacterCryoPayload): Promise<boolean> {
  if (payload.action === 'grant') await characterSaved(payload.characterId);
  const ack = await emitSceneAck<CharacterCryoAck>('character:cryo', payload);
  noteAck('character', ack, cryoErrorText);
  return ack.ok;
}

/**
 * Sandevistan (etap 79f, G5): „Włącz” z kafla w Akcjach albo z karty; MG ma
 * też `reset`. Czy to Akcja, czy nic, liczy serwer.
 */
export async function sendSandevistan(payload: CharacterSandevistanPayload): Promise<boolean> {
  const ack = await emitSceneAck<CharacterSandevistanAck>('character:sandevistan', payload);
  noteAck('character', ack, sandevistanErrorText);
  return ack.ok;
}

export function sandevistanErrorText(code: string | undefined): string {
  if (code !== undefined && code in CPRED_SANDEVISTAN_PROBLEM_MESSAGES) {
    return CPRED_SANDEVISTAN_PROBLEM_MESSAGES[
      code as keyof typeof CPRED_SANDEVISTAN_PROBLEM_MESSAGES
    ];
  }
  return code === undefined ? 'Serwer nie przyjął tej czynności.' : combatErrorText(code);
}

export function cryoErrorText(code: string | undefined): string {
  if (code === undefined) return 'Serwer nie przyjął tej czynności.';
  if (code in CPRED_CRYO_PROBLEMS)
    return CPRED_CRYO_PROBLEMS[code as keyof typeof CPRED_CRYO_PROBLEMS];
  switch (code) {
    case 'DOSE_OUT_OF_REACH':
      return 'Za daleko — pacjenta trzeba mieć w zasięgu ramienia.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolarów na płyn do kriopompy.';
    case 'TOO_MANY_ROWS':
      return 'Wyposażenie jest pełne — zrób miejsce na kriopompę.';
    case 'COMBAT_LOCKED':
      return COMBAT_LOCKED_TEXT;
    case 'NO_ACTION_LEFT':
    case 'NOT_YOUR_TURN':
    case 'STATUS_BLOCKED':
      return combatErrorText(code);
    default:
      return `Serwer nie przyjął tej czynności (${code}).`;
  }
}
