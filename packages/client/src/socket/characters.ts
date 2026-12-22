import type {
  CharacterCreatePayload,
  CharacterPatch,
  CharacterView,
  PortraitAssetView,
  PortraitCrop,
  PortraitCropBroadcast,
  PortraitWantedRow,
  SocketAck,
} from '@vtt/shared';
import { CPRED_FLEET_PROBLEMS, CPRED_ROLES_PROBLEMS, CPRED_SPECIALTY_PROBLEMS } from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { usePortraitStore } from '../stores/portraitStore.js';
import { emitDirect, emitSceneAck, socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Karta postaci: zakładanie, autozapis, decyzje MG i portrety. */

export const createCharacter = (payload: CharacterCreatePayload) =>
  emitSceneAck<CharacterView>('character:create', payload);

export const deleteCharacter = (characterId: string) =>
  emitSceneAck('character:delete', { characterId });

/** Immediate (non-debounced) character update — owner assignment, portraits. */
export const updateCharacter = (characterId: string, patch: CharacterPatch) =>
  emitSceneAck<CharacterView>('character:update', { characterId, patch });

/**
 * MG przyjmuje postać do gry albo cofa gotowość (naprawa 3c).
 *
 * Osobne zdarzenie, nie łata karty: to decyzja MG, a nie pole, które zapisuje
 * autozapis arkusza. Odpowiedź niesie pełny widok karty, więc znaczek na
 * zakładce gaśnie z tego samego rozgłoszenia, które widzą inne okna.
 */
export const setCharacterPlayReady = (characterId: string, ready: boolean) =>
  emitSceneAck<CharacterView>('character:play-ready', { characterId, ready });

/**
 * „Przejmij” / „Oddaj” postać przy ostrej cyberpsychozie (etap 79d2, B6) —
 * tylko MG. Karta wraca rozgłoszeniem `character:upsert` z `heldOwnerId`.
 */
export const setCharacterGmHold = (characterId: string, hold: boolean) =>
  emitSceneAck<CharacterView>('character:gm-hold', { characterId, hold });

/**
 * Saving a Solo's Zmysł Walki allocation (stage 30a).
 *
 * Its own event rather than a sheet patch, and never debounced: „w trakcie
 * walki (w ramach Akcji)" (s. 146) means the save may cost an Action, and an
 * Action must not be charged by an autosave timer firing behind the player.
 *
 * `tokenId` is the figure that pays, when one is standing on the scene; the
 * server charges nothing when no fight is running.
 */
export const saveCombatAwareness = (
  characterId: string,
  allocation: Record<string, number>,
  tokenId?: string,
) =>
  emitSceneAck<CharacterView>('character:combat-awareness', {
    characterId,
    allocation,
    ...(tokenId ? { tokenId } : {}),
  });

const CHARACTER_SAVE_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM', 'BODY_SLOT_MISMATCH'),
  OFFLINE: 'Brak połączenia z serwerem — zmiana nie została zapisana.',
  FORBIDDEN: 'Tego pola nie zmienia się z karty — zmienia je własna Akcja albo MG.',
  INVALID_NAME: 'Imię musi mieć od 1 do 64 znaków.',
  INVALID_DATA: 'Serwer nie przyjął tych danych karty — popraw ostatnią zmianę.',
  // Etap 46c (decyzja MG z 09.10): na karcie z zapasem naboi ręką tylko ubywa.
  AMMO_LOCKED: 'Naboi przybywa z zakupu, wymiany, łupu albo od MG — ręką możesz je tylko odjąć.',
  // Etap 48c (decyzje MG z 10.10): rzeczy z mechaniką nie przybywają z ręki.
  ITEM_LOCKED:
    'Przedmioty i ich liczby przychodzą z zakupu, wymiany, łupu albo od MG — na karcie piszesz uwagi, wyrzucasz i zużywasz.',
  // 29.11.2026: pancerz zakłada i zdejmuje „Załóż” / „Zdejmij” (w walce Akcja).
  ARMOR_WEAR_VIA_EVENT:
    'Pancerz zakładasz i zdejmujesz przyciskami „Załóż” / „Zdejmij” — w walce każdy kosztuje Akcję.',
  // Etap 48a (decyzja MG z 10.10): kwaterunek od Korporacji wg Pracy Zespołowej.
  HOUSING_LOCKED:
    'To zakwaterowanie daje Korporacja od odpowiedniej rangi Pracy Zespołowej — ustawia je MG.',
  CHARACTER_NOT_FOUND: 'Nie ma takiej postaci w tej kampanii — odśwież stronę.',
  BAD_REQUEST: 'Serwer nie zrozumiał tej zmiany — odśwież stronę.',
};

/**
 * Why a sheet patch was refused, in one sentence for the card's issue strip.
 *
 * Every code here means the same thing on the wire — the server wrote nothing —
 * but „Błąd zapisu!" alone left the GM guessing which of a dozen rules had
 * spoken (02.09). The engine's own tables answer first, because the sentence
 * that greys a button out and the sentence that explains a refusal should not
 * be two different sentences.
 */
export function characterSaveErrorText(code: string): string {
  return (
    animalRefusalText(code) ??
    refusalText(
      code,
      CHARACTER_SAVE_REFUSALS,
      CPRED_ROLES_PROBLEMS,
      CPRED_SPECIALTY_PROBLEMS,
      CPRED_FLEET_PROBLEMS,
    ) ??
    `Serwer odmówił zapisu (${code}).`
  );
}

interface CharacterSaveBuffer {
  patch: CharacterPatch;
  timer: number;
}

const characterSaveBuffers = new Map<string, CharacterSaveBuffer>();
/** Idle time after the last keystroke before the sheet autosaves. */
const CHARACTER_SAVE_DEBOUNCE_MS = 600;

/**
 * Optimistically applies a sheet edit and schedules a debounced
 * `character:update`. Consecutive edits merge into one patch (`data` keys
 * shallowly), so fast typing produces a single save.
 */
export function queueCharacterSave(characterId: string, patch: CharacterPatch): void {
  const store = useCharacterStore.getState();
  store.localPatch(characterId, patch);

  /**
   * A buffer counts as an in-flight save from the moment it opens, not from the
   * moment it is sent. `endSave` adopts the server's view once nothing is
   * pending, and the server does not know about a patch still waiting out its
   * debounce — adopting then would roll the sheet back to the previous list and
   * the next edit would rebuild it from that, losing the row for good.
   */
  const open = characterSaveBuffers.get(characterId);
  if (!open) store.beginSave(characterId);

  const buffer = open ?? { patch: {}, timer: 0 };
  const { data, ...rest } = patch;
  Object.assign(buffer.patch, rest);
  if (data) buffer.patch.data = { ...buffer.patch.data, ...data };
  window.clearTimeout(buffer.timer);
  buffer.timer = window.setTimeout(
    () => flushCharacterSave(characterId),
    CHARACTER_SAVE_DEBOUNCE_MS,
  );
  characterSaveBuffers.set(characterId, buffer);
}

/** Zapisy karty w drodze do serwera — `characterSaved` na nie czeka (etap 71d1, G40). */
const characterSavesInFlight = new Map<string, Promise<void>>();

/** Sends the buffered patch now (sheet close, tab switch, page hide). */
export function flushCharacterSave(characterId: string): void {
  const buffer = characterSaveBuffers.get(characterId);
  if (!buffer) return;
  characterSaveBuffers.delete(characterId);
  window.clearTimeout(buffer.timer);

  // `beginSave` już poszło przy kolejkowaniu — jeden bufor to jeden zapis.
  const store = useCharacterStore.getState();
  if (!socket) {
    store.endSave(characterId, null, false, 'OFFLINE');
    return;
  }
  const current = socket;
  const previous = characterSavesInFlight.get(characterId) ?? Promise.resolve();
  const saved = new Promise<void>((resolve) => {
    current.emit(
      'character:update',
      { characterId, patch: buffer.patch },
      (ack: SocketAck<CharacterView>) => {
        useCharacterStore
          .getState()
          .endSave(
            characterId,
            ack.ok ? (ack.data ?? null) : null,
            ack.ok,
            ack.ok ? undefined : ack.error,
          );
        resolve();
      },
    );
  });
  const chained = Promise.all([previous, saved]).then(() => undefined);
  characterSavesInFlight.set(characterId, chained);
  void chained.then(() => {
    if (characterSavesInFlight.get(characterId) === chained) {
      characterSavesInFlight.delete(characterId);
    }
  });
}

/**
 * Wysyła zbuforowany zapis karty i czeka, aż serwer go potwierdzi (etap 71d1,
 * G40). Dla czynności, które serwer rozstrzyga z karty **zapisanej** —
 * „Wytwórz” tuż po dołożeniu punktu Farmaceutyków dostawał odmowę, bo
 * zdarzenie wyprzedzało `character:update` (dwa handlery serwera nie czekają
 * na siebie). Potwierdzenie, które nie przyjdzie (rozłączenie), nie trzyma
 * czynności dłużej niż `CHARACTER_SAVE_WAIT_MS` — serwer i tak odpowie odmową.
 */
export async function characterSaved(characterId: string): Promise<void> {
  flushCharacterSave(characterId);
  const pending = characterSavesInFlight.get(characterId);
  if (!pending) return;
  await Promise.race([
    pending,
    new Promise<void>((resolve) => window.setTimeout(resolve, CHARACTER_SAVE_WAIT_MS)),
  ]);
}

const CHARACTER_SAVE_WAIT_MS = 5000;

/**
 * MG: przestawia kadr portretu na mapie (12.09); cały stół słyszy.
 *
 * Zapisuje się **cały** kadr, a nie różnicę — okno kadrowania i tak trzyma trzy
 * liczby naraz, a serwer i tak je zaciska do granic tego obrazu.
 */
export function setPortraitCrop(
  assetId: string,
  crop: PortraitCrop,
  /** Kadr banera (25.09): pominięty — bez zmian, `null` — „jak żeton”. */
  bannerCrop?: PortraitCrop | null,
): Promise<SocketAck<PortraitAssetView>> {
  return emitDirect('portrait:crop', {
    assetId,
    crop,
    ...(bannerCrop !== undefined ? { bannerCrop } : {}),
  });
}

/**
 * Wiersz puli z rozgłoszenia: pełny albo — u gracza, przy portrecie NPC, którego
 * nic nie nosi — samo polecenie „zapomnij” (23.09).
 */
export function applyPortraitBroadcast(broadcast: PortraitCropBroadcast): void {
  const store = usePortraitStore.getState();
  if (broadcast.asset) store.applyUpsert(broadcast.asset);
  else if (broadcast.removedId) store.applyRemove(broadcast.removedId);
}

/**
 * „Poproś MG o portret" (#68) — gracz, któremu pula nie zostawiła wolnej
 * twarzy. `PORTRAIT_AVAILABLE`: w międzyczasie coś się zwolniło.
 */
export function requestPortrait(): Promise<SocketAck<PortraitWantedRow[]>> {
  return emitSceneAck<PortraitWantedRow[]>('portrait:want', undefined);
}

/** MG: przenosi portret między pulą graczy a portretami NPC (23.09). */
export function setPortraitGmOnly(
  assetId: string,
  gmOnly: boolean,
): Promise<SocketAck<PortraitAssetView>> {
  return emitDirect('portrait:visibility', { assetId, gmOnly });
}
