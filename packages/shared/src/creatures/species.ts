/**
 * Towarzysz-zwierzę — część rdzenia (etap 83b, zlecenie MG z 11.12.2026).
 *
 * „Inny token sterowany modelem” to ogólny mechanizm, a pies jest jego pierwszym
 * gatunkiem. Rdzeń zna to, co nie zależy od systemu RPG: gatunek, charakter,
 * stały rozkaz, słownik dźwięków i mowy ciała, decyzję, którą składa model albo
 * odruch. Liczby (Cechy, Kły, PT rozkazu, węch) są systemu — dla CP RED
 * w `systems/cpred/animals.ts`. Ten katalog niczego z `systems/` nie importuje.
 *
 * **Zwierzę nie mówi.** Decyzja to wyłącznie enumy (`CREATURE_ACTIONS`,
 * `CREATURE_SOUNDS`, `CREATURE_BODY`), a wiersz czatu i dymek składa kod ze
 * słownika gatunku (`voice.ts`) — polszczyzna psa nie zależy od modelu.
 */

export const CREATURE_SPECIES = ['dog'] as const;
export type CreatureSpecies = (typeof CREATURE_SPECIES)[number];

export const CREATURE_SPECIES_LABELS: Record<CreatureSpecies, string> = {
  dog: 'Pies',
};

export function isCreatureSpecies(value: unknown): value is CreatureSpecies {
  return typeof value === 'string' && (CREATURE_SPECIES as readonly string[]).includes(value);
}

/**
 * Charakter wybierany przy zakupie (okno „Nowy pies”). Wpływa na prompt modelu
 * i na domyślne dźwięki odruchu — **nie na liczby** (decyzja z projektu 83).
 */
export const CREATURE_TEMPERAMENTS = ['alert', 'aggressive', 'fearful', 'clingy'] as const;
export type CreatureTemperament = (typeof CREATURE_TEMPERAMENTS)[number];

export const CREATURE_TEMPERAMENT_LABELS: Record<CreatureTemperament, string> = {
  alert: 'czujny',
  aggressive: 'agresywny',
  fearful: 'lękliwy',
  clingy: 'przylepny',
};

/** Jedno zdanie o charakterze — podpowiedź w oknie „Nowy pies” i kawałek promptu. */
export const CREATURE_TEMPERAMENT_HINTS: Record<CreatureTemperament, string> = {
  alert: 'Wszystko słyszy i wszystko zgłasza; obcych obszczekuje, zanim podejdą.',
  aggressive: 'Pierwszy rusza do obcych, warczy szybko i chętnie gryzie.',
  fearful: 'Trzyma się z tyłu, przy obcych skomli i chowa się za właściciela.',
  clingy: 'Nie odstępuje właściciela na krok i do każdego merda ogonem.',
};

export function isCreatureTemperament(value: unknown): value is CreatureTemperament {
  return typeof value === 'string' && (CREATURE_TEMPERAMENTS as readonly string[]).includes(value);
}

/**
 * Co zwierzę robi w swojej decyzji (schemat odpowiedzi modelu w 83d i wynik
 * odruchu). `target` decyzji wskazuje figurę dla `approach`, `bite`, `guard`
 * i `follow`.
 */
export const CREATURE_ACTIONS = [
  'follow',
  'stay',
  'approach',
  'bite',
  'retreat',
  'guard',
  'sniff',
] as const;
export type CreatureAction = (typeof CREATURE_ACTIONS)[number];

/** Dźwięk decyzji — słowa składa słownik gatunku, model wybiera tylko klucz. */
export const CREATURE_SOUNDS = [
  'none',
  'bark',
  'bark_loud',
  'growl',
  'growl_low',
  'whine',
  'yelp',
  'howl',
] as const;
export type CreatureSound = (typeof CREATURE_SOUNDS)[number];

/** Mowa ciała decyzji. */
export const CREATURE_BODY = [
  'none',
  'wag',
  'hackles',
  'ears_back',
  'teeth',
  'sniff_air',
  'tail_tucked',
  'crouch',
] as const;
export type CreatureBody = (typeof CREATURE_BODY)[number];

export function isCreatureAction(value: unknown): value is CreatureAction {
  return typeof value === 'string' && (CREATURE_ACTIONS as readonly string[]).includes(value);
}

export function isCreatureSound(value: unknown): value is CreatureSound {
  return typeof value === 'string' && (CREATURE_SOUNDS as readonly string[]).includes(value);
}

export function isCreatureBody(value: unknown): value is CreatureBody {
  return typeof value === 'string' && (CREATURE_BODY as readonly string[]).includes(value);
}

/** Cel decyzji: nikt, właściciel albo id figury. */
export const CREATURE_TARGET_NONE = 'none';
export const CREATURE_TARGET_OWNER = 'owner';

export interface CreatureDecision {
  action: CreatureAction;
  /** `none`, `owner` albo id figury, którą zwierzę widzi lub czuje. */
  target: string;
  sound: CreatureSound;
  body: CreatureBody;
}

/**
 * Stały rozkaz — trwa, aż przyjdzie inny („wolny” zdejmuje go całkiem).
 *
 *  - `heel` — do nogi, za mną: idzie przy właścicielu,
 *  - `stay` — zostań, siad, waruj: nie rusza się z miejsca,
 *  - `guard` — pilnuj: stoi przy celu (albo właścicielu) i gryzie, kto podejdzie,
 *  - `attack` — bierz go: idzie do celu i gryzie,
 *  - `release` — puść, zostaw: przestaje gryźć i wraca do właściciela,
 *  - `search` — szukaj: węszy.
 *
 * „Cicho” i „wolny” nie są stałymi rozkazami: pierwszy ucisza psa (`quiet`)
 * obok bieżącego rozkazu, drugi zdejmuje rozkaz i ciszę.
 */
export const CREATURE_ORDER_KINDS = [
  'heel',
  'stay',
  'guard',
  'attack',
  'release',
  'search',
] as const;
export type CreatureOrderKind = (typeof CREATURE_ORDER_KINDS)[number];

export const CREATURE_COMMAND_KINDS = [...CREATURE_ORDER_KINDS, 'quiet', 'free'] as const;
export type CreatureCommandKind = (typeof CREATURE_COMMAND_KINDS)[number];

export const CREATURE_COMMAND_LABELS: Record<CreatureCommandKind, string> = {
  heel: 'Do nogi',
  stay: 'Zostań',
  guard: 'Pilnuj',
  attack: 'Bierz go',
  release: 'Puść',
  search: 'Szukaj',
  quiet: 'Cicho',
  free: 'Wolny',
};

export function isCreatureOrderKind(value: unknown): value is CreatureOrderKind {
  return typeof value === 'string' && (CREATURE_ORDER_KINDS as readonly string[]).includes(value);
}

export function isCreatureCommandKind(value: unknown): value is CreatureCommandKind {
  return typeof value === 'string' && (CREATURE_COMMAND_KINDS as readonly string[]).includes(value);
}

export interface CreatureOrder {
  kind: CreatureOrderKind;
  /** Figura, której rozkaz dotyczy („bierz go”, „pilnuj”); brak — bez celu. */
  targetId?: string;
  /**
   * `false` — rozkaz w walce przegrał Test właściciela i do następnego rozkazu
   * pies robi po swojemu (decyzja MG 11.12). Poza walką zawsze `true`.
   */
  obeys: boolean;
}

/**
 * Kto prowadzi zwierzę (etap 83d): `manual` — właściciel ręką, jak każdą swoją
 * figurę; `auto` — zwierzę słucha rozkazów i gra swoje tury samo. Gracz nie
 * widzi skrótu „AI” (decyzja MG 12.12.2026 — psuje imersję).
 */
export const CREATURE_MODES = ['manual', 'auto'] as const;
export type CreatureMode = (typeof CREATURE_MODES)[number];

export const CREATURE_MODE_LABELS: Record<CreatureMode, string> = {
  manual: 'Ręcznie',
  auto: 'Samodzielnie',
};

export function isCreatureMode(value: unknown): value is CreatureMode {
  return typeof value === 'string' && (CREATURE_MODES as readonly string[]).includes(value);
}

/**
 * Stan zwierzęcia, który żyje na jego karcie (`CpredCharacterData.creature`
 * dla CP RED). Imię to imię karty, nie pole stanu.
 */
export interface CreatureState {
  kind: 'animal';
  species: CreatureSpecies;
  temperament: CreatureTemperament;
  /** Tryb prowadzenia; karta sprzed 83d — `manual` (decyzja MG 12.12). */
  mode: CreatureMode;
  order: CreatureOrder | null;
  /** „Cicho” — pies nie szczeka i nie wyje, póki nie usłyszy „wolny”. */
  quiet: boolean;
  /**
   * Karta właściciela (83c1): postać gracza, która psa kupiła — „jeden pies na
   * postać”, a w 83d–e ta postać jest „ownerem” decyzji (za kim iść, kogo
   * bronić). `null` — pies bez pana (MG kupił go NPC-owi bez karty).
   */
  ownerCharacterId: string | null;
}

/** Dalej niż tyle od właściciela pies poza walką rusza za nim (83e). */
export const CREATURE_FOLLOW_DISTANCE_M = 2;

/** Najczęściej co tyle pies reaguje na nowego obcego w polu widzenia (83e). */
export const CREATURE_STRANGER_COOLDOWN_MS = 30_000;

/** Najdłuższe id celu w zapisie rozkazu — id figur to cuid, ten sufit to sanitarka. */
const TARGET_ID_MAX_LENGTH = 64;

function readOrder(raw: unknown): CreatureOrder | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  if (!isCreatureOrderKind(input.kind)) return undefined;
  const order: CreatureOrder = { kind: input.kind, obeys: input.obeys !== false };
  if (
    typeof input.targetId === 'string' &&
    input.targetId.length > 0 &&
    input.targetId.length <= TARGET_ID_MAX_LENGTH
  ) {
    order.targetId = input.targetId;
  }
  return order;
}

/**
 * Stan zwierzęcia z JSON-a karty: `null` — karta nie jest zwierzęciem,
 * `undefined` — zapis zepsuty (wołający zgłasza błąd albo go pomija).
 * Zły rozkaz to zwierzę bez rozkazu, a nie zepsuta karta.
 */
export function readCreatureState(raw: unknown): CreatureState | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  if (input.kind !== 'animal' || !isCreatureSpecies(input.species)) return undefined;
  const temperament = isCreatureTemperament(input.temperament) ? input.temperament : 'alert';
  return {
    kind: 'animal',
    species: input.species,
    temperament,
    mode: input.mode === 'auto' ? 'auto' : 'manual',
    order: readOrder(input.order) ?? null,
    quiet: input.quiet === true,
    ownerCharacterId:
      typeof input.ownerCharacterId === 'string' &&
      input.ownerCharacterId.length > 0 &&
      input.ownerCharacterId.length <= TARGET_ID_MAX_LENGTH
        ? input.ownerCharacterId
        : null,
  };
}

/** Świeży stan zwierzęcia po zakupie: bez rozkazu, nie uciszone. */
export function createCreatureState(
  species: CreatureSpecies,
  temperament: CreatureTemperament,
  ownerCharacterId: string | null = null,
): CreatureState {
  return {
    kind: 'animal',
    species,
    temperament,
    mode: 'manual',
    order: null,
    quiet: false,
    ownerCharacterId,
  };
}

/**
 * Czy surowy JSON karty (kolumna `Character.data`) to zwierzę — klucz
 * `creature` na górze danych karty jest umową rdzenia, którą system RPG
 * dziedziczy (CP RED: `CpredCharacterData.creature`). Serwer pyta o to tam,
 * gdzie szuka „postaci gracza” po `ownerId`: pies gracza ma tego samego
 * właściciela, ale nie mówi na czacie, nie dostaje PD i nie handluje (83c1).
 */
export function characterDataIsCreature(raw: unknown): boolean {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    // Tani odsiew: karta bez słowa „creature” nie jest zwierzęciem.
    if (!raw.includes('"creature"')) return false;
    try {
      value = JSON.parse(raw);
    } catch {
      return false;
    }
  }
  if (typeof value !== 'object' || value === null) return false;
  const state = readCreatureState((value as { creature?: unknown }).creature);
  return state !== null && state !== undefined;
}
