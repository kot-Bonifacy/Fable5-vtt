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
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Zdrowie i ciało: efekty czasowe, pancerz, farmaceutyki, schowek, kriopompa, dopalacz. */

/**
 * MG nakłada albo zdejmuje efekt czasowy na Cesze (etap 39).
 *
 * Jedna funkcja na obie czynności, bo jedno jest zdarzenie: żądanie z `effectId`
 * zdejmuje, żądanie z `stat` nakłada. Odmowa idzie notatką na czat, jak przy
 * nadaniu rany (`assignCriticalInjury`) — MG rzadko patrzy wtedy na kartę, a zawsze na feed.
 */
export function setStatEffect(payload: CharacterStatEffectPayload): void {
  socket?.emit('character:stat-effect', payload, (ack: SocketAck) => {
    noteAck('character', ack, statEffectAckErrorText);
  });
}

const STAT_EFFECT_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM', 'OFFLINE'),
  EFFECT_NOT_FOUND: 'Tego efektu nie ma już na karcie.',
  UNKNOWN_STAT: 'Nie znam takiej Cechy.',
  BAD_VALUE: `Zmiana Cechy musi być liczbą różną od zera, najwyżej o ${CPRED_STAT_EFFECT_VALUE_MAX}.`,
  BAD_DURATION: 'Czas trwania musi być dodatni i krótszy niż doba.',
  TOO_MANY_EFFECTS: 'Ta karta niesie już komplet efektów czasowych.',
  CHARACTER_NOT_FOUND: 'Nie znalazłem tej karty w kampanii.',
  FORBIDDEN: 'Efekty czasowe nakłada wyłącznie MG.',
};

export function statEffectAckErrorText(code: string | undefined): string {
  return refusalText(code, STAT_EFFECT_REFUSALS) ?? 'Nie udało się zmienić efektów czasowych.';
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
  noteAck(
    'character',
    ack,
    (code) =>
      refusalText(code, CPRED_CHROME_SHIELD_SWAP_MESSAGES, common('COMBAT_LOCKED')) ??
      `Serwer odmówił (${code}).`,
  );
}

export function armorWearErrorText(code: string): string {
  return (
    refusalText(code, CPRED_ARMOR_WEAR_MESSAGES, CPRED_TURN_PROBLEM_MESSAGES) ??
    fieldRepairErrorText(code)
  );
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

const FIELD_REPAIR_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  UNKNOWN_ARMOR: 'Nie ma takiej sztuki pancerza na karcie.',
  NO_REPAIR_SPECIALTY: 'Prowizorkę robi Technik z co najmniej 1 punktem w Specjalizacji Naprawa.',
  ARMOR_INTACT: 'Ta sztuka ma pełne OB — nie ma czego prowizorycznie naprawiać.',
  ALREADY_PATCHED: 'Ta sztuka jest już na prowizorce.',
  PATCH_SPENT:
    'Prowizorka tej sztuki już raz puściła — kolejna dopiero po pełnej naprawie (s. 147).',
  FIELD_REPAIR_NEEDS_ROLL:
    'Prowizorkę zakłada Test — kliknij „Prowizorka” na karcie i rzuć kubkiem.',
  NOT_PATCHED: 'Ta sztuka nie jest na prowizorce.',
};

/** Polskie zdania dla odmów, którymi kończy się `character:field-repair`. */
export function fieldRepairErrorText(code: string): string {
  return refusalText(code, FIELD_REPAIR_REFUSALS) ?? combatErrorText(code);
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
  if (code === undefined) return 'Serwer nie przyjął tej czynności.';
  return refusalText(code, CPRED_STASH_ERROR_MESSAGES) ?? combatErrorText(code);
}

/** Ręka MG na chemii karty (etap 59b/59c): dawka, trucizna, terapia, uzależnienie. */
export function setChems(payload: CharacterChemsPayload): void {
  socket?.emit('character:chems', payload, (ack: SocketAck) => {
    noteAck('character', ack, statEffectAckErrorText);
  });
}

const RECOVERY_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  UNKNOWN_PHARMA: 'Nie znam takiego farmaceutyku.',
  NO_PHARMA_POINT: CPRED_PHARMA_PICK_PROBLEMS.NO_PHARMA_POINT,
  ALREADY_PICKED: CPRED_PHARMA_PICK_PROBLEMS.ALREADY_PICKED,
  NOT_PICKED: CPRED_PHARMA_PICK_PROBLEMS.NOT_PICKED,
  PHARMA_NOT_UNLOCKED:
    'Ten Medyk nie ma jeszcze dostępu do tego środka — brakuje punktów w Farmaceutykach.',
  NO_MEDTECH_SKILL:
    'Wytwarzanie wymaga Umiejętności Technologia Medyczna na poziomie co najmniej 1.',
  NOT_ENOUGH_EDDIES: 'Za mało eurodolców na surowce (200 ed za partię).',
  NOT_A_CONSUMABLE: 'Ten wiersz ekwipunku nie jest dawką, którą da się podać.',
  NOT_A_TOXIN: 'Ten wiersz nie jest fiolką trucizny ani biotoksyny.',
  NOT_A_LIGHT_BLADE: 'Fiolkę rozsmarowuje się wyłącznie na lekkiej broni białej (1k6).',
  UNKNOWN_WEAPON: 'Tej broni nie ma już na karcie.',
  NO_DOSES_LEFT: 'Nie ma już ani jednej dawki.',
  NOT_A_MEDIC: 'Postać niebędąca Medykiem nie potrafi poprawnie podawać farmaceutyków (s. 150).',
  DOSE_OUT_OF_REACH: 'Za daleko — zastrzyk wymaga zasięgu ramienia (2 m).',
  NO_AIRHYPO: 'Do zastrzyku siłą potrzebna jest Strzykawka bezigłowa w ekwipunku.',
  HOSTILE_DOSE_TARGET:
    'Siłą podaje się komuś innemu, kto stoi na mapie — wybierz go w polu „Komu”.',
};

/** Polskie zdania dla odmów z trzech zdarzeń powrotu do zdrowia. */
export function recoveryErrorText(code: string): string {
  return refusalText(code, RECOVERY_REFUSALS) ?? combatErrorText(code);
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
  if (code === undefined) return 'Serwer nie przyjął tej czynności.';
  return refusalText(code, CPRED_SANDEVISTAN_PROBLEM_MESSAGES) ?? combatErrorText(code);
}

const CRYO_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED'),
  DOSE_OUT_OF_REACH: 'Za daleko — pacjenta trzeba mieć w zasięgu ramienia.',
  NOT_ENOUGH_EDDIES: 'Za mało eurodolarów na płyn do kriopompy.',
  TOO_MANY_ROWS: 'Wyposażenie jest pełne — zrób miejsce na kriopompę.',
};

export function cryoErrorText(code: string | undefined): string {
  if (code === undefined) return 'Serwer nie przyjął tej czynności.';
  const known = refusalText(code, CPRED_CRYO_PROBLEMS, CRYO_REFUSALS);
  if (known) return known;
  switch (code) {
    case 'NO_ACTION_LEFT':
    case 'NOT_YOUR_TURN':
    case 'STATUS_BLOCKED':
      return combatErrorText(code);
    default:
      return `Serwer nie przyjął tej czynności (${code}).`;
  }
}
