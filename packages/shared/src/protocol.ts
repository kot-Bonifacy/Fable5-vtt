import type { AnimalTurnState, CreatureTemperament } from './creatures/index.js';
import type { AiStatus } from './ai.js';
import type { CampaignSummary, Role } from './auth.js';
import type { BotView } from './bots/types.js';
import type { ChatMessageView } from './chat.js';
import type { PlayerColor } from './player-colors.js';
import type { CheckCallVisibility } from './checks.js';
import type { CombatView } from './combat.js';
import type { CharacterView, PortraitAssetView } from './characters.js';
import type { CoverView } from './covers.js';
import type { SmokeView } from './smoke.js';
import type { DefenseZoneView } from './zones.js';
import type {
  CompendiumEntry,
  ShopTier,
  WeaponTypeDefinition,
} from './systems/cpred/compendium.js';
import type { CyberwareBodySlot } from './systems/cpred/cyberware.js';
import type { LedgerEntryView } from './systems/cpred/economy.js';
import type { CpredShopRoleTools } from './systems/cpred/shop.js';
import type { CpredMerchantAssortment } from './systems/cpred/assortment.js';
import type { RollResult, RollToss } from './dice.js';
import type { DrawingView } from './drawings.js';
import type { ExplorationMask } from './exploration.js';
import type { FogState } from './fog.js';
import type { GameTimeState, GameTimeStepId } from './gametime.js';
import type { LightView } from './lights.js';
import type { ScenePoint } from './measure.js';
import type { PortraitCrop } from './portrait-crop.js';
import type { NetAccessPointView, NetRunPayload } from './netrunning.js';
import type { MapNoteView } from './notes.js';
import type { SceneSummary, SceneView } from './scenes.js';
import type { TokenTargetView, TokenView } from './tokens.js';
import type { TradeView } from './trade.js';
import type {
  MerchantVehicleOfferView,
  MerchantVehicleUpgradeOfferView,
  VehicleView,
} from './vehicles.js';
import type { SceneVehicleView } from './chase.js';
import type { ChaseObstacleView } from './chase-obstacles.js';
import type { ChasePlanEntry } from './chase-plan.js';
import type { ExchangeCounterpartKind, ExchangeUnavailable } from './exchange.js';
import type { ContainerLock, ContainerPreset } from './containers.js';
import type {
  CatalogShopping,
  MerchantAccess,
  MerchantClosedReason,
  MerchantRowOverlay,
  MerchantSettings,
} from './merchants.js';
import type { VisionSyncBroadcast } from './vision.js';
import type { ThermalSyncBroadcast } from './thermal.js';
import type { WalkBlocker, WallView } from './walls.js';

/**
 * The campaign changed under a connected client: the GM opened another one of
 * theirs (`campaign:open`, stage 44c), or a player's account lost its campaign.
 *
 * Arrives right after the `state:sync` that carries the new world, and says
 * only what that payload cannot: which campaign it was, so the client can
 * re-read the header and drop pointers into the old one. `null` means this
 * viewer has no campaign any more — a player who is not a member of the new
 * one, which is the same state they are in before their first invitation.
 */
export interface CampaignSwitchBroadcast {
  campaign: CampaignSummary | null;
}

/** Server → client payload confirming a successful Socket.IO handshake. */
export interface ServerHello {
  serverTime: string;
  version: string;
}

/** One online user in a campaign room (deduplicated across tabs). */
export interface PresenceEntry {
  userId: string;
  name: string;
  role: Role;
  /**
   * Etap 44c: false — gracz jest online, ale między sesjami (bez stołu).
   * MG widzi go na liście, zanim kliknie „Rozpocznij sesję”.
   */
  atTable: boolean;
}

/**
 * Full room state pushed by the server on connect, after reconnect and on
 * `state:request`. `seq` is the room's sequence counter — room-wide broadcasts
 * carry consecutive values, a gap on the client means a missed event and
 * triggers a resync.
 */
export interface StateSyncPayload {
  seq: number;
  campaign: CampaignSummary | null;
  presence: PresenceEntry[];
  /** Latest chat messages visible to this user, ascending by id. */
  messages: ChatMessageView[];
  hasMoreHistory: boolean;
  /** Scene this socket is viewing (players: the active scene; GM: any). */
  scene: SceneView | null;
  /** All campaign scenes — GM only, always empty for players. */
  scenes: SceneSummary[];
  /** Tokens of the viewed scene, already filtered for this viewer. */
  tokens: TokenView[];
  /**
   * Trwałe cele figur oglądanej sceny (etap 50c) — tylko pary, z których
   * widz widzi **obie** figury, czyli obie stoją w `tokens` wyżej.
   */
  targets: TokenTargetView[];
  /** Tury psów w toku (etap 83d) — tylko właściciela i MG; brak — żadna. */
  animalTurns?: AnimalTurnState[];
  /**
   * Fog of the viewed scene (stage 17). The mask itself is public — it is the
   * shape of what players may see — while the tokens it conceals are already
   * gone from `tokens` above. Null when no scene is viewed.
   */
  fog: FogState | null;
  /**
   * Drawings of the viewed scene (stage 17b), already filtered: a player never
   * receives one from the GM layer. Ascending by id — that is the paint order.
   */
  drawings: DrawingView[];
  /** GM layer notes of the viewed scene — GM only, always empty for players. */
  notes: MapNoteView[];
  /**
   * Walls of the viewed scene (stage 18a) — **GM only, always empty for a
   * player**. A floor plan is what the party is meant to discover; players get
   * `vision` below, which is the finished result of the raycast.
   */
  walls: WallView[];
  /**
   * Cover standing on the viewed scene (stage 16c) — **for everybody**, and the
   * only scene object of which that is true.
   *
   * The rule the walls obey („data a player cannot see does not leave the
   * server") is what puts a car here rather than next to them: everyone at the
   * table is looking straight at it. A client needs it to draw the car, to
   * plan a route round it and to offer it as a target.
   */
  covers: CoverView[];
  /**
   * Smoke hanging on the viewed scene (stage 16h) — **for everybody**, for the
   * same reason the covers are: a bank of smoke in the street is not a secret,
   * and a client that cannot draw it cannot show a player why their roll was
   * −4.
   */
  smoke: SmokeView[];
  /**
   * Defended zones on the viewed scene (stage 26f), **already cut for this
   * viewer**: a trap nobody has spotted is absent from a player's list, exactly
   * like a hidden access point. The GM's copy carries every one, with the pass
   * list and the control node it answers to.
   */
  zones: DefenseZoneView[];
  /**
   * Lights of the viewed scene (stage 18b) — **GM only, always empty for a
   * player**, for the reason the walls are: a light's shape is the shape of the
   * room it stands in. Players get light *levels* inside `vision` below.
   */
  lights: LightView[];
  /**
   * Field of view of this viewer's own tokens, on a scene with dynamic
   * visibility; null in every other mode (and for the GM, who sees all).
   */
  vision: VisionSyncBroadcast | null;
  /**
   * Obraz termowizji tego widza (etap 75b): sygnatury i ciepło widzianych
   * figur — tylko gracz, który sam prowadzi figurę z termowizją, na ciemnej
   * scenie Dynamicznej; każdy inny `null`. Dalej `thermal:sync`.
   */
  thermal: ThermalSyncBroadcast | null;
  /**
   * Doors and windows this player may operate and can currently see; empty for
   * the GM, who works the wall layer directly.
   */
  openings: WallView[];
  /**
   * What this player's route planner has to walk round although they can see
   * past it (stage 42a): barriers and shut gates in sight, and on a dynamic scene
   * the closed windows they stand at. Empty for the GM, who has the walls.
   * Barriers carry `barrier: true` for the attack preview (19.10.2026).
   */
  blockers: WalkBlocker[];
  /**
   * Where the party has already been on the viewed scene (stage 18c); null when
   * the scene does not remember. Shared by the whole group and safe to hand
   * over whole: it only ever describes cells somebody has actually seen, and
   * the tokens that were standing in them are long gone from `tokens` above.
   */
  exploration: ExplorationMask | null;
  /** Characters this user may see: the GM gets all, a player only their own. */
  characters: CharacterView[];
  /**
   * Pojazdy kampanii (etap 65a): MG — wszystkie, gracz — pojazdy swoich kart.
   * Auto NPC-a gracz widzi tylko na scenie pościgu (65b, `sceneVehicles`).
   */
  vehicles: VehicleView[];
  /**
   * Auta na oglądanej scenie pościgu (etap 65b) — z bryłą, bo gracz nie ma
   * pojazdów NPC-ów w `vehicles`. MG: wszystkie, gracz: te w kadrze.
   */
  sceneVehicles: SceneVehicleView[];
  /** Przeszkody na oglądanej scenie pościgu (etap 65e) — jawne dla całego stołu. */
  sceneObstacles: ChaseObstacleView[];
  /** Plan rund oglądanej sceny pościgu (etap 72f3) — tylko MG, gracz: pusto. */
  scenePlan: ChasePlanEntry[];
  /** Bot profiles — GM only (they carry secrets), always empty for players. */
  bots: BotView[];
  /** Bot availability, filtered by role (players get no diagnostics). */
  ai: AiStatus;
  /** Item catalogue — the same for everyone; players pick gear from it. */
  compendium: CompendiumSyncPayload;
  /**
   * Highest shop tier unlocked in this campaign (stage 25c). It rides here
   * rather than on `campaign` above so that raising it can be one broadcast
   * instead of a whole re-sync — and so it cannot go stale in `socket.data`.
   */
  shopTier: ShopTier;
  /**
   * The GM's per-entry availability choices (naprawa 3b), public for the same
   * reason as `shopTier`: a player sees why a row is locked. Changes arrive as
   * `shop:entry-tier` broadcasts.
   */
  shopTierOverrides: Record<string, ShopTier>;
  /**
   * „Zakupy z katalogu” (etap 46a): `merchants` chowa graczowi „Kup”
   * w Kompendium. Publiczne z tego samego powodu co `shopTier`; zmiany jadą
   * rozgłoszeniem `campaign:catalog-shopping`.
   */
  catalogShopping: CatalogShopping;
  /**
   * Net access points on the viewed scene (stage 26b), already cut for this
   * viewer: a hidden socket is **absent** from a player's list rather than
   * flagged in it, because finding one is what the Scanner is for.
   */
  accessPoints: NetAccessPointView[];
  /**
   * Runs this viewer may watch (stage 26b): the GM's copy of every one, or the
   * netrunner's own. A player who is not netrunning gets an empty list — that a
   * run is happening at all is the netrunner's business and the GM's.
   */
  netRuns: NetRunPayload[];
  /** Combat of the viewed scene, filtered for this viewer; null = no fight. */
  combat: CombatView | null;
  /**
   * Zegar świata kampanii (etap 37). Jedzie tu, a nie w `campaign` wyżej,
   * z tego samego powodu co `shopTier`: przesunięcie czasu ma być jednym
   * rozgłoszeniem, a nie pełną resynchronizacją, i nie ma prawa zwietrzeć
   * w `socket.data`. Publiczny — data i pora dnia są wspólne dla stołu.
   */
  gameTime: GameTimeState;
}

/**
 * MG przesuwa zegar świata (etap 37).
 *
 * Albo skok z katalogu (`step`), albo chwila wprost (`minutes`) — nigdy oba
 * naraz. Serwer liczy skok sam, bo klient wysyłający gotową liczbę minut
 * mógłby wysłać dowolną: „+1 h" jest **intencją**, a nie arytmetyką.
 */
/** MG przesuwa zegar o czas pracy z karty rzutu (`roll:clock`, etap 71c2). */
export interface RollClockPayload {
  messageId: number;
}

export interface GameTimeSetPayload {
  step?: GameTimeStepId;
  minutes?: number;
  /**
   * #3 (26.09.2026): data startu kampanii — tylko razem z `minutes`. Miesiąc
   * startu liczy się jako rozliczony, a skok nie proponuje odpoczynku: czas
   * sprzed kampanii nie kosztuje czynszu i nikogo nie leczy.
   */
  start?: boolean;
}

export interface GameTimeBroadcast {
  seq: number;
  time: GameTimeState;
}

/**
 * Odpowiedź na `time:set` — nowy stan plus to, czego stan nie powie.
 *
 * `days` jest w acku, a nie w stanie, bo jest własnością **skoku**, nie chwili:
 * po przeładowaniu strony nie ma sensu pytać „ile dób minęło", bo minęły przy
 * poprzednim kliknięciu. MG dostaje z tego propozycję odpoczynku, którą składa
 * klient — serwerowy zegar nie ma prawa wiedzieć, czym są PW.
 */
export interface GameTimeAck {
  time: GameTimeState;
  /** Ile pełnych dób minęło tym skokiem; 0 przy krótkich i przy cofnięciu. */
  days: number;
}

/** GM moves the campaign's shop tier (stage 25c). */
export interface ShopTierPayload {
  tier: number;
}

export interface ShopTierBroadcast {
  seq: number;
  tier: ShopTier;
}

/**
 * GM sets one entry's availability for this campaign (naprawa 3b); `null` goes
 * back to what the data and the rules say.
 */
export interface ShopEntryTierPayload {
  entryId: string;
  tier: number | null;
}

export interface ShopEntryTierBroadcast {
  seq: number;
  entryId: string;
  tier: ShopTier | null;
}

/**
 * MG przestawia kadr portretu z puli (12.09).
 *
 * Kadr jest cechą obrazka, więc zmiana dotyczy **każdej** figury, która ten plik
 * nosi — stąd rozgłoszenie do całego pokoju kampanii, a nie odpowiedź dla
 * jednego klienta. Gracz przy stole ma zobaczyć poprawione ujęcie w tej samej
 * chwili, w której MG puścił suwak, a nie po przeładowaniu strony.
 */
export interface PortraitCropPayload {
  assetId: string;
  crop: PortraitCrop;
  /**
   * Kadr banera lewego panelu (25.09): brak pola — bez zmian, `null` — z powrotem
   * „jak żeton” (wyliczany z `crop`).
   */
  bannerCrop?: PortraitCrop | null;
}

export interface PortraitCropBroadcast {
  seq: number;
  /**
   * Cały wiersz puli, nie sam kadr: klient, który go jeszcze nie zna, uczy się
   * go tu. Brak wiersza (23.09) — portret stał się „tylko MG” i nic go nie
   * nosi, więc gracz ma go zapomnieć (`removedId`).
   */
  asset?: PortraitAssetView;
  removedId?: string;
}

/** MG przenosi portret między pulą graczy a portretami NPC (23.09). */
export interface PortraitVisibilityPayload {
  assetId: string;
  gmOnly: boolean;
}

/**
 * Gracz, który nie ma z czego wybrać portretu — pula graczy wyczerpana (#68,
 * 03.10.2026). Serwer → MG: `portrait:wanted-sync` z całą listą; MG pyta o nią
 * sam `portrait:wanted` przy wejściu do kampanii.
 */
export interface PortraitWantedRow {
  userId: string;
  userName: string;
}

/** Weapon base rows plus every entry: imported ones and the GM's own. */
export interface CompendiumSyncPayload {
  weaponTypes: WeaponTypeDefinition[];
  entries: CompendiumEntry[];
  /** What each Role may buy above street level in the creator (naprawa 3b). */
  roleTools: Record<string, CpredShopRoleTools>;
}

/** GM writes one of the campaign's own compendium entries. */
export interface CompendiumUpsertPayload {
  entry: unknown;
}

export interface CompendiumIdPayload {
  id: string;
}

export interface CompendiumUpsertBroadcast {
  seq: number;
  entry: CompendiumEntry;
}

export interface CompendiumDeleteBroadcast {
  seq: number;
  id: string;
}

/** Payload of `chat:message`. `seq` is absent for targeted whisper deliveries. */
export interface ChatMessageBroadcast {
  seq?: number;
  message: ChatMessageView;
  /**
   * A roll thrown in place that rewrote this message (`chat:update` only): a
   * dodge lands on the attack card instead of posting its own, so without this
   * the table saw the verdict change with no dice ever falling. The client
   * tumbles it first and only then swaps the card.
   */
  dice?: RollResult;
}

/**
 * `chat:recolor` (etap 60c): MG zmienił kolor gracza, a historia na ekranach
 * niesie stary. Klient przemalowuje karty tego autora w miejscu. Bez `seq` —
 * to nie zmienia stanu stołu, tylko barwę już pokazanych kart.
 */
export interface ChatRecolorPush {
  userId: string;
  color: PlayerColor;
}

/** Payload of `presence:update`. */
export interface PresenceBroadcast {
  /** Absent for players between sessions (`lobbyRoom`), who follow no table seq. */
  seq?: number;
  presence: PresenceEntry[];
}

/**
 * Physical shake gesture accompanying a roll command. The entropy digest is
 * MIXED into the server's crypto randomness (the gesture genuinely influences
 * the outcome, but can never be predicted or steered); the strength and toss
 * only drive the 3D animation.
 */
export interface RollGesture {
  /** Digest of the mouse-shake samples (hex, client-computed). */
  entropy: string;
  /** Toss strength 0–3 (shake speed) — animation boost for all viewers. */
  strength: number;
  /** Release direction + point, so every viewer replays the same throw. */
  toss?: RollToss;
}

export const MAX_GESTURE_ENTROPY_LENGTH = 256;
export const MAX_GESTURE_STRENGTH = 3;

/** Client → server payload of `chat:send`. Raw input — the server parses commands. */
export interface ChatSendPayload {
  text: string;
  /** Present when the roll was thrown with the dice cup. */
  gesture?: RollGesture;
}

/**
 * Client → server payload of `character:roll` — a check rolled from a sheet.
 * The request itself is system-specific (CP RED: `CpredRollRequest`), so the
 * core protocol only carries it; the server's system module validates it.
 */
export interface CharacterRollPayload<TRequest = unknown> {
  /**
   * Sheet making the roll. Omitted for a statist (stage 16b) — a figure with no
   * sheet, rolling from the combat profile stored on its token. `attackerTokenId`
   * is then required, because there is nothing else to look the roller up by.
   */
  characterId?: string;
  /**
   * Token rolling instead of a sheet. Read only when `characterId` is absent,
   * and only a damage roll may arrive this way: every other Check a statist
   * makes has an event of its own (`attack:roll`, `attack:evade`).
   */
  attackerTokenId?: string;
  request: TRequest;
  /** `gm` = result visible to the author and the GM only (whisper pattern). */
  visibility: 'public' | 'gm';
  /**
   * Chat message id of the GM's call this roll answers (stage 32). Naming one
   * hands the whole request over to the server: what is rolled, the situational
   * modifier, the DV and who sees the result all come off the stored call, and
   * the only thing left of the payload is the Luck the player declares and the
   * gesture. A client naming its own DV would be a client setting the
   * difficulty of the event the GM invented.
   */
  callMessageId?: number;
  /** Present when the roll was thrown with the dice cup. */
  gesture?: RollGesture;
}

/* ------------------------------------------------------------------ *
 * Wezwanie do Testu (etap 32)
 * ------------------------------------------------------------------ */

/**
 * GM → server payload of `check:call`. The system request (`CpredRollRequest`
 * for CP RED) says what to roll; everything else here is the frame the GM puts
 * around it.
 */
export interface CheckCallPayload<TRequest = unknown> {
  characterId: string;
  request: TRequest;
  /** Poziom Trudności. Mutually exclusive with `opponentBonus`. */
  dv?: number;
  /** Opposed call: the other side's flat number, to which the server adds 1d10. */
  opponentBonus?: number;
  /** GM's situational modifier folded into the roll („ciemno, −2"). */
  modifier?: number;
  /** One or two sentences describing the event being tested. */
  prompt?: string;
  visibility: CheckCallVisibility;
  /**
   * Prośba gracza (etap 40), którą to wezwanie zamyka — droga „Ustaw…" na
   * karcie prośby. Serwer zamyka ją **tym samym żądaniem**, żeby zgoda
   * i wezwanie nie mogły się rozejść na dwie połowy.
   */
  requestMessageId?: number;
}

/** GM → server payload of `check:cancel` — the call is withdrawn unanswered. */
export interface CheckCancelPayload {
  messageId: number;
}

/* ------------------------------------------------------------------ *
 * Prośba gracza o Test (etap 40)
 * ------------------------------------------------------------------ */

/**
 * Gracz → serwer, `check:request`. Lustro `CheckCallPayload` **pomniejszone
 * o wszystko, co należy do MG**: nie ma tu progu, modyfikatora ani widoczności,
 * bo gracz, który mógłby je nazwać, ustalałby trudność wymyślonego przez MG
 * wydarzenia. Zostaje karta, czym rzucić i zdanie „po co".
 */
export interface CheckRequestPayload<TRequest = unknown> {
  characterId: string;
  request: TRequest;
  /** Zdanie „po co" — do `CHECK_CALL_PROMPT_MAX` znaków. */
  reason?: string;
}

/** Gracz → serwer, `check:request-cancel` — wycofanie własnej prośby. */
export interface CheckRequestCancelPayload {
  messageId: number;
}

/**
 * MG → serwer, `check:request-resolve` — zgoda albo odmowa.
 *
 * Payload niesie **wyłącznie to, co należy do MG**: próg (szczebel drabinki
 * albo własna liczba, ewentualnie druga strona rzutu przeciwstawnego),
 * modyfikator sytuacyjny i widoczność wyniku. Czym się rzuca, serwer bierze
 * z **zapisanej prośby**, nie z tego żądania.
 */
export interface CheckRequestResolvePayload {
  messageId: number;
  approve: boolean;
  /** Poziom Trudności; wyklucza się z `opponentBonus`. Tylko przy zgodzie. */
  dv?: number;
  /** Rzut przeciwstawny — stała druga strony. Tylko przy zgodzie. */
  opponentBonus?: number;
  /** Modyfikator sytuacyjny MG. Tylko przy zgodzie. */
  modifier?: number;
  /** Kto zobaczy wynik. Tylko przy zgodzie; brak znaczy „cały stół". */
  visibility?: CheckCallVisibility;
  /** Zdanie MG przy odmowie. */
  note?: string;
}

/* ------------------------------------------------------------------ *
 * Przedmioty między kartami (etap 38b)
 * ------------------------------------------------------------------ */

/**
 * Wiersz ekwipunku na drucie. Kształtem jest to `CpredItemView`, ale protokół
 * rdzenia nie importuje typów systemu — tak samo jak `RollOpposedMeta.system`.
 */
export interface CpredItemViewWire {
  list: 'weapons' | 'armor' | 'gear';
  rowId: string;
  name: string;
  detail: string;
  qty: number;
  stackable: boolean;
  /** Wpis kompendium wiersza — po nim klient rysuje miniaturę rodzaju (24.09). */
  compendiumId?: string;
  /** Lokacja pancerza: tarcza ma inną miniaturę niż kurtka. */
  armorLocation?: 'head' | 'body' | 'shield';
  /** Kurtka z kapturem (24.11.2026). */
  coversHead?: true;
  /** Pełne OB pancerza — wybiera jego sylwetkę (21.12.2026). */
  sp?: number;
  /** W użyciu na karcie (03.11.2026): w rękach, na sobie, zapalone/podłączone. */
  equipped?: 'hands' | 'worn' | 'in-use';
  /** Etap 80: chrom wycięty w terenie, do oczyszczenia u Medyka. */
  dirty?: true;
  /** Wszczep z montażem już opłaconym (MG 13.12). */
  fittingPaid?: true;
}

/* ------------------------------------------------------------------ *
 * Oględziny figury (etap 41)
 * ------------------------------------------------------------------ */

/**
 * „Przyjrzyj się tej figurze" — `sighting:look`.
 *
 * Zdarzenie na żądanie, a nie pole na `TokenView`, i to jest rozstrzygnięcie,
 * nie oszczędność: rzut oka trzeba **złożyć z katalogu** (klasa broni bierze się
 * z typu w kompendium), a katalog czyta się z bazy. Doklejenie go do żetonu
 * kazałoby każdej synchronizacji sceny czekać na kompendium, żeby dowieźć coś,
 * na co nikt w tej chwili nie patrzy.
 *
 * Odpowiedź buduje **serwer** i wyłącznie serwer — tą samą umową, co
 * `exchange:counterparts`: klient podaje adres na mapie i dostaje to, co wolno mu
 * zobaczyć. Karta cudzej figury nie jedzie do gracza ani tędy, ani żadną inną
 * drogą (`characterAudience`).
 */
export interface SightingLookPayload {
  /** Figura, której chce się przyjrzeć pytający. */
  tokenId: string;
}

/**
 * Co widać na figurze — nieprzezroczyste dla rdzenia VTT.
 *
 * Rdzeń deklaruje slot („coś, co system nazywa wyglądem"); treść zna wyłącznie
 * warstwa systemu (CP RED: `CpredSighting`). Ta sama umowa, co przy
 * `TokenView.injuries` i `TokenCombatProfile`.
 */
export type SightingView = Record<string, unknown>;

export interface SightingLookResult {
  tokenId: string;
  /** Nazwa, którą **ten** widz ma prawo wymówić — jak na żetonie. */
  name: string;
  /**
   * Rzut oka albo oględziny, zależnie od tego, czy pytający zdał już Test.
   * `null`, gdy figura nie ma karty: kółko z paskiem PW nie ma co pokazać.
   */
  sighting: SightingView | null;
  /**
   * Pełny portret z karty figury (10.12.2026, zlecenie MG) — ten sam plik, który
   * MG i właściciel widzą w nagłówku karty; żeton pokazuje z niego tylko kadr.
   * `null`, gdy figura nie ma karty albo karta portretu. Sama karta dalej nie
   * jedzie: portret to wygląd, a nie liczby.
   */
  portraitUrl: string | null;
}

/** Jeden przenoszony wiersz — `CpredItemRef` na drucie. */
export interface InventoryItemRefWire {
  list: 'weapons' | 'armor' | 'gear';
  rowId: string;
  qty?: number;
}

/**
 * Client → server payload of `inventory:give` — „masz, weź to".
 *
 * Kończy się **propozycją**, gdy karta odbiorcy ma właściciela innego niż
 * wysyłający; kartą bez właściciela rozporządza MG od ręki, bo nie ma kto
 * kliknąć „Przyjmij".
 */
export interface InventoryGivePayload {
  fromCharacterId: string;
  toCharacterId: string;
  items: InventoryItemRefWire[];
  /** Eurodolce w tej samej operacji; 0 albo brak znaczy „same rzeczy". */
  eddies?: number;
  note?: string;
}

/**
 * Odpowiedź na `inventory:give`.
 *
 * `pending` mówi, czy cokolwiek czeka: karta bez właściciela nie ma kogo
 * zapytać o zgodę, więc przeniesienie wykonało się już. Bez tego pola klient
 * musiałby zgadywać z listy odbiorców, której gracz nie widzi w całości.
 */
export interface InventoryGiveResult {
  messageId: number;
  pending: boolean;
}

/**
 * Client → server payload of `inventory:take` — „zdejmuję to z ciała".
 *
 * Źródłem jest **figura**, nie karta: gracz nie zna `characterId` przeszukiwanej
 * postaci, a warunek („leży albo nie żyje, w zasięgu ręki") i tak jest pytaniem
 * o żeton na scenie.
 */
export interface InventoryTakePayload {
  fromTokenId: string;
  toCharacterId: string;
  items: InventoryItemRefWire[];
  eddies?: number;
}

/**
 * Client → server payload of `inventory:respond` — decyzja o propozycji.
 *
 * Jedno zdarzenie na trzy odpowiedzi, bo różni je wyłącznie to, kto klika:
 * odbiorca przyjmuje albo odrzuca, wysyłający wycofuje. Kto jest kim,
 * rozstrzyga serwer z zapisanej karty.
 */
export interface InventoryRespondPayload {
  messageId: number;
  accept: boolean;
}

/* ------------------------------------------------------------------ *
 * Handel (etap 38c)
 * ------------------------------------------------------------------ */

/**
 * Client → server payload of `trade:invite`. Adresem drugiej strony jest
 * figura (NPC i gracz na scenie) albo karta gracza, gdy wspólnej sceny nie ma.
 */
export interface TradeInvitePayload {
  fromCharacterId: string;
  toTokenId?: string;
  toCharacterId?: string;
}

/**
 * Odpowiedź zaproszonego: `accept: false` odrzuca zaproszenie. Z `agree`
 * (etap 64a, „Przyjmij” w doku) przyjęcie od razu niesie zgodę na wersję
 * `version`, którą zaproszony widział — przy zgodzie zapraszającego z góry
 * wymiana dzieje się w tym samym kroku.
 */
export interface TradeRespondPayload {
  tradeId: string;
  accept: boolean;
  agree?: boolean;
  version?: number;
}

/** Cała nowa zawartość własnego pola wymiany — kasuje obie zgody. */
export interface TradeOfferPayload {
  tradeId: string;
  items: InventoryItemRefWire[];
  eddies: number;
}

/**
 * Zgoda na wymianę. `version` to wersja, którą klikający widział — zgoda na
 * starszą odpada, bo w międzyczasie ktoś zmienił pole wymiany.
 */
export interface TradeAcceptPayload {
  tradeId: string;
  version: number;
  accepted: boolean;
}

export interface TradeCancelPayload {
  tradeId: string;
}

/** Server → client `trade:update` — pełny widok handlu, przycięty dla odbiorcy. */
export interface TradeUpdateBroadcast {
  trade: TradeView;
}

export interface TradeListResult {
  trades: TradeView[];
}

/* ------------------------------------------------------------------ *
 * Jedno okno „Wymiana” i sklepy (etap 46a)
 * ------------------------------------------------------------------ */

/**
 * Client → server payload of `exchange:counterparts` — „z kim mogę teraz coś
 * wymienić” (zastąpiło `inventory:sources` z 38b i `trade:partners` z 38c): listę buduje
 * serwer tą samą umową (gracz nie zna `characterId` cudzej figury).
 */
export interface ExchangeCounterpartsPayload {
  /** Karta, dla której otwarto okno („moja strona” wymiany). */
  characterId: string;
  /** Figura wskazana wprost z menu żetonu — trafia na listę także poza zasięgiem u MG. */
  tokenId?: string;
}

/** Jedna pozycja listy drugich stron. */
export interface ExchangeCounterpartView {
  kind: ExchangeCounterpartKind;
  /** Klucz pozycji na liście: rodzaj + uchwyt; MG ma dla jednej figury dwie pozycje. */
  key: string;
  /** Nazwa, którą patrzący ma prawo wymówić (alias figury, szyld sklepu). */
  name: string;
  /** Odległość od najbliższej własnej figury; brak — poza sceną albo sklep zdalny. */
  metres?: number;
  /** Uchwyt figury (handel, łup, tryb MG). */
  tokenId?: string;
  /** Uchwyt sklepu — publiczny, nie jest id karty handlarza. */
  merchantId?: string;
  /** Id karty — wyłącznie karta drużyny i wszystko u MG (#40). */
  characterId?: string;
  /** Wyszarzone: widać, ale kliknąć się nie da. */
  unavailable?: ExchangeUnavailable;
  /** Łup: figura jest urządzeniem Sieci (wieżyczka, dron) — okno mówi „w urządzeniu”, nie „przy ciele”. */
  device?: boolean;
  /** Łup i otwarty pojemnik: ekwipunek i gotówka. Nieotwarty pojemnik — nic. */
  items?: CpredItemViewWire[];
  eddies?: number;
  /** Pojemnik (46b): stan zamka — jawny, jak na żetonie. */
  lock?: ContainerLock;
  /** Pojemnik na zamek: Umiejętności, którymi da się go otworzyć (id z katalogu). */
  lockSkills?: string[];
  /** Pojemnik na zamek: ta postać już próbowała i nie zdała — MG musi pozwolić znowu. */
  lockTried?: boolean;
  /** Pojemnik na zamek: na karcie patrzącego jest klucz do niego. */
  hasKey?: boolean;
  /**
   * Etap 80: łup z ciała NPC-a — chrom do wycięcia w terenie („🔪 Wytnij”).
   * Kształt `CpredFieldCutView`; rdzeń nie importuje typów systemu.
   */
  chrome?: ExchangeChromeCutWire[];
}

/** Jeden wszczep ciała w sekcji „Chrom w ciele” (etap 80). */
export interface ExchangeChromeCutWire {
  rowId: string;
  name: string;
  compendiumId?: string;
  dv: number;
  place?: string;
  /** `IN_COMBAT` · `ALREADY_TRIED` · `HAS_OPTIONS`. */
  blocked?: string;
}

export interface ExchangeCounterpartsResult {
  counterparts: ExchangeCounterpartView[];
  /** „Dokąd” trybu MG i „Wyślij bez czekania”: drużyna u gracza, każda karta u MG. */
  targets: { id: string; name: string }[];
}

/* ------------------------------------------------------------------ *
 * Pojemniki (etap 46b)
 * ------------------------------------------------------------------ */

/** MG → `container:create`: nowa karta-pojemnik z figurą w punkcie sceny. */
export interface ContainerCreatePayload {
  /** Scena; brak — ta, którą MG ogląda. */
  sceneId?: string;
  /** Punkt mapy (piksele świata) — figura staje na polu pod nim. */
  x: number;
  y: number;
  preset: ContainerPreset;
  name?: string;
}

export interface ContainerCreateResult {
  tokenId: string;
  characterId: string;
}

/**
 * MG → `container:config`: zamek, PT, Umiejętności, klucz. Każde pole osobno —
 * brak znaczy „bez zmian”.
 */
export interface ContainerConfigPayload {
  characterId: string;
  lock?: ContainerLock;
  dv?: number;
  skills?: string[];
  /** „Pozwól spróbować znowu” — zeruje listę postaci po nieudanym Teście. */
  resetTries?: boolean;
  /** „Wydaj klucz” — wiersz klucza ląduje na tej karcie. */
  issueKeyTo?: string;
}

/** `container:open` — otwarcie zamkniętego, klucz albo start Testu zamka. */
export interface ContainerOpenPayload {
  tokenId: string;
  /** Kto otwiera — karta, którą prowadzę; jej figura musi stać w zasięgu ręki. */
  characterId: string;
  /** Umiejętność Testu zamka, gdy pojemnik zna ich kilka. */
  skillId?: string;
}

export interface ContainerOpenResult {
  /** `open` — otwarty (kliknięciem, kluczem albo przez MG); `test` — czeka wezwanie do Testu. */
  outcome: 'open' | 'test';
  /** Wezwanie do Testu zamka (karta czatu z kubkiem), gdy `outcome: 'test'`. */
  callMessageId?: number;
}

/**
 * `opening:pick` (etap 58c) — gracz po odmowie „zamknięte na klucz” sięga po
 * wytrych. Kolejność odmów jak w `opening:toggle`, potem klucz albo wezwanie
 * do Testu zamka.
 */
export interface OpeningPickPayload {
  wallId: number;
  /**
   * Kto otwiera — karta, którą prowadzę. Bez niej serwer bierze pierwszą moją
   * kartę, której figura stoi przy otworze.
   */
  characterId?: string;
  /** Umiejętność Testu zamka, gdy zamek zna ich kilka. */
  skillId?: string;
}

/** Odpowiedź `opening:pick` — ten sam kształt co przy pojemniku. */
export type OpeningPickResult = ContainerOpenResult;

/** `opening:lock-config` (etap 58c, MG) — zamek drzwi, okna albo bramy. */
export interface OpeningLockConfigPayload {
  wallId: number;
  dv?: number;
  skills?: string[];
  /** „Pozwól spróbować znowu” — zeruje listę postaci po nieudanym Teście. */
  resetTries?: boolean;
  /** „Wydaj klucz” — wiersz klucza ląduje na tej karcie. */
  issueKeyTo?: string;
}

/** `container:put` — z mojej karty do otwartego pojemnika w zasięgu. */
export interface ContainerPutPayload {
  fromCharacterId: string;
  tokenId: string;
  items: InventoryItemRefWire[];
  eddies?: number;
}

/** `inventory:drop` — wiersze z karty na mapę: nowy stos albo dołożenie do stosu na tym polu. */
export interface InventoryDropPayload {
  fromCharacterId: string;
  /** Punkt mapy (piksele świata) na scenie, którą się ogląda. */
  x: number;
  y: number;
  items: InventoryItemRefWire[];
  eddies?: number;
}

export interface InventoryDropResult {
  tokenId: string;
  messageId: number;
}

/** Wiersz półki handlarza — rzecz, jej cena i stan zapasu. */
export interface MerchantShelfRowView extends CpredItemViewWire {
  /** Cena za sztukę po mnożniku sklepu; `null` — bez ceny (tylko MG to widzi). */
  price: number | null;
  /** „∞” — wiersz sprzedaje kopie bez końca. */
  infinite: boolean;
  /** Tylko u MG: wiersz ukryty przed graczami. */
  hidden?: boolean;
  /** Tylko u MG: cena wpisana ręką przy wierszu (bez mnożnika). */
  priceOverride?: number;
  /** Wiersz z asortymentu kompendium (`kat:<wpis>`), nie z karty handlarza. */
  catalog?: true;
}

/** Zwierzę u lady (etap 87) — jeden egzemplarz z własnym portretem i charakterem. */
export interface MerchantAnimalOfferView {
  /** Egzemplarz (`animal:buy`), nie wpis Kompendium. */
  id: string;
  entryId: string;
  name: string;
  species: string;
  text: string;
  temperament: CreatureTemperament;
  /** Portret, który zwierzę dostanie na kartę i figurę; `null` — sylwetka gatunku. */
  portraitUrl: string | null;
  /** Cena handlarza przed targiem Fixera. */
  price: number;
  /** Tylko u MG: własna cena egzemplarza (bez mnożnika). */
  ownPrice?: number;
  /** Tylko u MG: poziom „Zwierzęta” handlarza jest za niski — gracze tego nie widzą. */
  belowTier?: true;
}

/** Sklep tak, jak widzi go jeden patrzący (`merchant:view`, `merchant:update`). */
export interface MerchantView {
  id: string;
  /** Szyld albo nazwa figury handlarza przy stole. */
  name: string;
  access: MerchantAccess;
  /** Powód, dla którego sklep teraz nie sprzedaje; brak — otwarty. */
  closed?: MerchantClosedReason;
  betweenSessions: boolean;
  priceMul: number;
  buyBackPct: number;
  /**
   * Etap 71e (FIX-14): handlarz jest Fixerem — przy skupie urywa tyle procent,
   * dopóki sprzedający nie wygra z nim rzutu spornego. Brak — nie urywa.
   */
  saleCut?: number;
  /** Kasa handlarza; `null` — „bez dna”. */
  cash: number | null;
  /**
   * Asortyment z kompendium (02.11.2026); `null` — półka to wyłącznie ekwipunek
   * karty. Gracz też go dostaje: okno liczy nim, co handlarz skupi.
   */
  assortment: CpredMerchantAssortment | null;
  rows: MerchantShelfRowView[];
  /**
   * Salon (etap 67): modele aut z zakresu „Pojazdy”, kupowane `vehicle:buy`
   * obok koszyka — pojazd nie jest wierszem karty. Pusto bez tej kategorii.
   */
  vehicles?: MerchantVehicleOfferView[];
  /**
   * Warsztat (etap 68): ulepszenia z zakresu „Ulepszenia pojazdów”, kupowane
   * `vehicle:upgrade-buy` do auta kupującego. Pusto bez tej kategorii.
   */
  vehicleUpgrades?: MerchantVehicleUpgradeOfferView[];
  /** Warsztat naprawia auta (`vehicle:repair`) — kategoria „Ulepszenia pojazdów” ≥ 1. */
  repairsVehicles?: true;
  /**
   * Zwierzęta na ladzie (etap 87): egzemplarze wyłożone przez MG, kupowane
   * `animal:buy` — pies to osobna karta z figurą, nie wiersz. Kupiony znika.
   */
  animals?: MerchantAnimalOfferView[];
  /** Tylko u MG: karta handlarza i surowe ustawienia. */
  characterId?: string;
  settings?: MerchantSettings;
}

/** Pozycja doku „Sklepy (N)” i ekranu „Między sesjami”. */
export interface MerchantListItem {
  id: string;
  name: string;
  access: MerchantAccess;
  closed?: MerchantClosedReason;
  betweenSessions: boolean;
  /** Tylko u MG: przełącznik „Otwarte” (menu figury „Otwórz / Zamknij sklep”). */
  open?: boolean;
  /** Tylko u MG. */
  characterId?: string;
}

export interface MerchantListResult {
  merchants: MerchantListItem[];
}

export interface MerchantViewPayload {
  merchantId: string;
}

export interface MerchantViewResult {
  merchant: MerchantView;
}

/** Jedna pozycja koszyka: wiersz półki i ile sztuk (kopii przy „∞”). */
export interface MerchantBuyLineWire {
  list: 'weapons' | 'armor' | 'gear';
  rowId: string;
  qty: number;
}

/**
 * Client → server payload of `merchant:deal` — koszyk i pole sprzedaży w jednej
 * transakcji. `expectTotal` to suma, którą klient pokazał (dodatnia — kupujący
 * płaci); inna suma po stronie serwera daje `QUOTE_CHANGED`.
 */
export interface MerchantDealPayload {
  merchantId: string;
  characterId: string;
  buy: MerchantBuyLineWire[];
  sell: InventoryItemRefWire[];
  expectTotal: number;
}

export interface MerchantDealResult {
  /** Ile kupujący zapłacił netto (ujemne — dostał). */
  total: number;
  /** Saldo kupującego po transakcji. */
  balance: number;
}

/**
 * MG: `merchant:config` — karta NPC-a staje się handlarzem, zmienia ustawienia
 * albo przestaje nim być (`merchant: null`).
 */
export interface MerchantConfigPayload {
  characterId: string;
  merchant: Partial<MerchantSettings> | null;
  /** Asortyment z kompendium: brak — bez zmian, `null` — wyłączony (02.11.2026). */
  assortment?: CpredMerchantAssortment | null;
}

export interface MerchantConfigResult {
  /** Uchwyt sklepu; brak po usunięciu. */
  merchantId?: string;
}

/** MG: `merchant:row` — nakładka na jeden wiersz towaru; `null` zdejmuje ją. */
export interface MerchantRowPayload {
  merchantId: string;
  list: 'weapons' | 'armor' | 'gear';
  rowId: string;
  overlay: MerchantRowOverlay | null;
}

/**
 * MG: `merchant:animal` (etap 87) — egzemplarz na ladzie. Bez `animalId`
 * dokłada nowy (portret obowiązkowy), z nim zmienia podane pola, a `animal:
 * null` zdejmuje zwierzę z lady. `price: null` wraca do ceny katalogu.
 */
export interface MerchantAnimalPayload {
  merchantId: string;
  animalId?: string;
  animal: {
    entryId?: string;
    temperament?: CreatureTemperament;
    portraitUrl?: string;
    price?: number | null;
  } | null;
}

/** Server → client `merchant:update` — półka po zmianie, u tych, którzy ją oglądają. */
export interface MerchantUpdateBroadcast {
  merchant: MerchantView;
}

/** Server → client `merchant:gone` — sklep zamknięty na dobre albo niewidoczny dla odbiorcy. */
export interface MerchantGoneBroadcast {
  merchantId: string;
}

/** Server → client `merchant:shops` — lista sklepów dla doku po każdej zmianie ustawień. */
export interface MerchantShopsBroadcast {
  merchants: MerchantListItem[];
}

/** MG: `campaign:catalog-shopping`. Rozgłoszenie niesie ten sam kształt plus `seq`. */
export interface CatalogShoppingPayload {
  mode: CatalogShopping;
}

export interface CatalogShoppingBroadcast {
  seq: number;
  mode: CatalogShopping;
}

/**
 * Client → server payload of `character:cyberware` (stage 23a).
 *
 * Installing is a server action rather than a sheet edit, because the Humanity
 * it costs is *rolled* (s. 111): the client may not decide how much a piece of
 * chrome took out of somebody. Removal and therapy ride the same event for the
 * same reason — one of them moves the Humanity ceiling, the other rolls dice.
 */
/**
 * Kto trzyma skalpel przy montażu (04.09.2026, s. 226).
 *
 * Trzy tryby, bo tyle jest przy stole sytuacji, a nie dlatego, że tyle było
 * miejsca w UI. `none` to dzisiejsze zachowanie — klinika bierze pieniądze
 * i wszczep wchodzi, bo „cena montażu cyborgizacji wliczona jest w ich cenę".
 * `gm` jest po to, **żeby ripperdoc nie musiał mieć karty postaci**: MG podaje
 * jedną liczbę („TECH + Chirurgia" tego, kto operuje) i serwer rzuca za niego.
 * `character` to Medyk gracza — jego Chirurgię czyta się z karty, więc nikt
 * jej nie wpisuje ręką.
 */
export type CyberwareSurgeon =
  { kind: 'none' } | { kind: 'gm'; skill: number } | { kind: 'character'; characterId: string };

/**
 * Client → server payload of `cyberware:respond` — karta zamówienia u Medyka
 * gracza (etap 77; do 03.12 prośba z negocjacją ceny, #41). `operate`
 * i `decline` należą do Medyka, `cancel` — do pacjenta; MG może każde. Resztę
 * serwer czyta z karty czatu.
 */
export interface CyberwareRespondPayload {
  messageId: number;
  action: 'operate' | 'decline' | 'cancel';
}

export interface CharacterCyberwarePayload {
  characterId: string;
  action: 'install' | 'remove' | 'therapy';
  /** `install`: compendium id of the entry being fitted. */
  entryId?: string;
  /** `remove`: id of the sheet row to pull out. */
  rowId?: string;
  /** `therapy`: which of the two treatments of s. 230 was paid for. */
  therapy?: string;
  /**
   * Who pays for the hardware (stage 23b). „Znaleziona cyborgizacja" is a row
   * of the price list (s. 375), so a piece pulled off a corpse costs the fitting
   * and nothing else; `none` is the GM's gift and is refused for players.
   */
  payment?: 'full' | 'installOnly' | 'none';
  /** `install`: kto operuje. Brak znaczy `none` — montaż bez Testu, od 24.10 tylko u MG. */
  surgeon?: CyberwareSurgeon;
  /**
   * `install`, etap 76a: pudełko sylwetki, w które idzie wszczep („+" w oknie
   * „Prawa cyberręka"). Serwer sprawdza, czy pasuje (`BODY_SLOT_MISMATCH`)
   * i liczy gniazda w tym pudełku (`NO_SLOTS_HERE`). Brak — montaż jak przed 76a.
   */
  bodySlot?: CyberwareBodySlot;
  /**
   * `install`, etap 79d1 (B4): Umiejętność Czipu Umiejętności — z Wyposażenia
   * bierze się czip nagrany na nią (albo świeży, który ją dostaje). Czip
   * w Wyposażeniu z zapisaną Umiejętnością wnosi swoją.
   */
  skillId?: string;
  /**
   * `install`, etap 79e2 (G3a, REK-03): co wszczep wbudowuje w rękę — wiersz
   * broni (Wysuwana broń biała / dystansowa) albo dek (wiersz Wyposażenia lub
   * `CPRED_PLUGGED_DECK_SOURCE`). Obowiązkowe przy takim wszczepie, także u MG.
   */
  builtInRowId?: string;
  /** Present when the roll was thrown with the dice cup. */
  gesture?: RollGesture;
}

/* ------------------------------------------------------------------ *
 * Eddies (stage 23b)
 *
 * Every one of these moves a balance, so every one of them is an event rather
 * than a sheet patch: the sheet is the wallet, and a wallet the client may
 * rewrite has no audit worth reading.
 * ------------------------------------------------------------------ */

/** Client → server payload of `economy:buy` — one catalogue entry, paid for. */
export interface EconomyBuyPayload {
  characterId: string;
  /** Compendium id of the thing being bought. */
  entryId: string;
  /**
   * GM's override of the printed price („u tego fixera to kosztuje 300"). Sent
   * only by the GM; a player's override is refused rather than ignored.
   */
  price?: number;
  /**
   * Etap 46c: typ broni wyznaczający kaliber amunicji — wymagany przy wpisie
   * amunicji (`AMMO_CALIBRE_REQUIRED`). `price` MG to wtedy cena całego zakupu.
   */
  weaponTypeId?: string;
  /** Etap 46c: ile paczek amunicji (s. 344: 10 naboi albo 1 granat); domyślnie 1. */
  packs?: number;
}

/** Client → server payload of `economy:transfer` — eddies changing hands. */
export interface EconomyTransferPayload {
  /** Payer; must be the sender's own character unless the sender is the GM. */
  fromCharacterId: string;
  toCharacterId: string;
  amount: number;
  /** Optional one-liner shown on the chat line and in both ledgers. */
  note?: string;
}

/** GM only: sets a balance outright (`economy:adjust`), leaving a ledger row. */
export interface EconomyAdjustPayload {
  characterId: string;
  /** The new balance. A delta would race with the sheet the GM is reading. */
  balance: number;
  reason?: string;
}

/** GM only: `economy:settle` — the first of the month for the whole campaign. */
export interface EconomySettlePayload {
  /** Dry run: computes and reports the bill without touching a single wallet. */
  preview?: boolean;
}

/** Client → server payload of `economy:history` — the audit of one character. */
export interface EconomyHistoryPayload {
  characterId: string;
}

/**
 * What the wallet section of a sheet needs, in one round trip.
 *
 * The payee list rides along with the audit because a player's client holds
 * only their **own** characters — sheets travel to their owner and the GM, and
 * nobody else (stage 08). Paying somebody therefore needs a roster the client
 * cannot assemble, and it is deliberately names only: „kto gra w tej kampanii"
 * is written on every token already.
 */
export interface EconomyHistoryResult {
  entries: LedgerEntryView[];
  payees: EconomyPayee[];
}

/**
 * One name a transfer can be aimed at.
 *
 * `player` splits the roster in two rather than filtering it, and that is the
 * decision (MG, 12.09): paying an NPC is legal and sometimes the point — you
 * bribe a fixer, you pay a ripperdoc — so nothing is taken away. What changed
 * is that since stage 38a every statist *is* a sheet, so a list that used to
 * hold the table now also holds „Ganger", „Cel 23x" and the turret. Two groups
 * put the people you usually pay at the top and the scenery under a heading.
 */
export interface EconomyPayee {
  id: string;
  name: string;
  /** Does a player own this sheet? False for every GM-run figure and NPC. */
  player: boolean;
}

/**
 * A player (or the GM) rolls initiative for one participant. Lives here rather
 * than in `combat.ts` because it carries the cup gesture — the tracker itself
 * knows nothing about dice.
 */
export interface CombatRollPayload {
  combatantId: string;
  gesture?: RollGesture;
}

/**
 * GM applies a stored damage roll to a token (stage 15). The client sends only
 * the intention: which roll, which target and the GM's overrides. Every number
 * that decides the outcome is re-read on the server from the roll message and
 * the target's sheet.
 */
export interface DamageApplyPayload {
  /** Chat message id of the damage roll. */
  messageId: number;
  /** Token taking the hit; omitted when a cover does (stage 16c). */
  tokenId?: string;
  /**
   * Cover taking the hit instead of a token (stage 16c). An object has no
   * armour, no Critical Injuries and no Death Save, and whatever is left over
   * once it is wrecked simply stops („pozostałe obrażenia tego ataku
   * przepadają", s. 179).
   */
  coverId?: number;
  /** Auto na scenie pościgu zamiast figury (etap 65d1), z `window` — szyba burty. */
  vehicleId?: string;
  window?: string;
  /** Overrides the location the roll was made for. */
  location?: string;
  /** SP protecting the target — for statists without a sheet. */
  armorSp?: number;
  /** Armor stops nothing this time (falls, injury effects). */
  ignoreArmor?: boolean;
}

/** GM takes back an applied damage entry; the id is the log message's. */
export interface DamageUndoPayload {
  messageId: number;
}

/**
 * An attack made from the map (stage 16). Like every other roll, the client
 * sends an intention only: who attacks, with which weapon and at which token.
 * The distance is *measured on the server* from the two tokens' positions —
 * it is never sent, precisely because it decides the difficulty.
 */
export interface AttackRollPayload<TRequest = unknown> {
  /**
   * Sheet making the attack. Omitted for a statist (stage 16b) — a token with
   * no sheet, fighting from the combat profile stored on it. `attackerTokenId`
   * is then required, because there is nothing else to look the fighter up by.
   */
  characterId?: string;
  /** Token being shot at. Omitted when the target is a cover (stage 16c). */
  targetTokenId?: string;
  /**
   * Cover being shot at instead of a token (stage 16c) — „ostrzelaj samochód".
   * Exactly one of the two target fields may be present.
   */
  targetCoverId?: number;
  /**
   * A patch of ground being aimed at instead of a token or a cover (stage 16d)
   * — where a grenade is meant to land, in scene pixels.
   *
   * The server snaps it to a grid square before anything else happens, because
   * the rules centre the blast on a square rather than on the click („twój cel
   * (pole 2x2 metry, nie osoba)", s. 174). Exactly one of the three target
   * fields may be present.
   */
  targetPoint?: ScenePoint;
  /**
   * Auto na scenie pościgu (`SceneVehicle.id`) zamiast figury (etap 65d1) —
   * z `targetWindow` szyba kuloodporna tej burty.
   */
  targetVehicleId?: string;
  targetWindow?: string;
  /** Which of the character's tokens is shooting; derived when omitted. */
  attackerTokenId?: string;
  request: TRequest;
  /** Present when the roll was thrown with the dice cup. */
  gesture?: RollGesture;
}

/**
 * Why a shot did not happen (stage 16c) — something stops the round, and the
 * table has to choose what to do about it.
 *
 * Returned as a **result**, not thrown as an error, and that is the whole point:
 * nothing was rolled, nothing was spent, and the client has everything it needs
 * to offer the two answers the rules allow — shoot the obstacle instead, or
 * declare that the target leaned out (`ignoreCover`).
 */
export type AttackBlocked =
  | {
      kind: 'cover';
      coverId: number;
      name: string;
      hpCurrent: number;
      hpMax: number;
    }
  | {
      kind: 'shield';
      /** The Human Shield itself — „PW tarczy to PW trzymanego" (s. 181). */
      tokenId: string;
      name: string;
    }
  | {
      /** Szyba kuloodporna auta między strzelcem a pasażerem (etap 65d1). */
      kind: 'window';
      sceneVehicleId: string;
      side: string;
      /** „Przednia szyba — Thorton Galena”. */
      name: string;
      hpCurrent: number;
      hpMax: number;
    };

/** Ack of `attack:roll`: the card that was posted, or what stood in the way. */
export type AttackRollResult =
  { messageId: number; blocked?: undefined } | { blocked: AttackBlocked };

/**
 * The defender contests an attack that already resolved (stage 16): the DV
 * from the range table is replaced by a real DEX + Evasion roll, and the
 * attack's chat card is rewritten with the new verdict.
 */
export interface AttackEvadePayload {
  /** Chat message id of the attack. */
  messageId: number;
  /**
   * Sheet rolling the evasion; must own the targeted token.
   *
   * Absent when the target has no sheet at all (stage 16b's statist): from the
   * repair session of 22.08 such a figure dodges with its combat profile, and
   * there is no character id to name. The server reads the defender off the
   * stored card either way — this only says *which sheet* is answering.
   */
  characterId?: string;
  /**
   * Which figure is jumping clear of an area attack (stage 16d).
   *
   * Absent for an ordinary attack, which has exactly one target and therefore
   * nothing to name. A blast has many, and each of them gets their own attempt:
   * „Osoba z REF 8 lub wyższym może zdecydować się na odskoczenie poza obszar
   * wybuchu" (s. 174) is a decision per person, not per grenade.
   */
  tokenId?: string;
  /**
   * Szczęście dorzucone do Uniku — to zwykły Test (s. 74). Tylko przy rzucie
   * z karty: figura prowadzona żetonem puli nie ma.
   */
  luckSpent?: number;
  gesture?: RollGesture;
}

/**
 * The defender declines to dodge (03.10, decyzja MG po T8b) — the damage roll
 * stops waiting for them. The target's owner or the GM answers, exactly the
 * people who could have rolled the dodge instead.
 */
export interface AttackNoEvadePayload {
  /** Chat message id of the attack. */
  messageId: number;
  /** Which figure of an area attack declines; absent for a single target. */
  tokenId?: string;
}

/**
 * The shooter takes the second roll a smart round earned (stage 16h).
 *
 * Its own payload rather than a flag on the evasion: this one is rolled by the
 * *attacker*, may spend Luck, and leaves the defender's dodge untouched — three
 * differences that would each need a branch inside `attack:evade`.
 */
export interface AttackSmartPayload {
  /** Chat message id of the attack that missed. */
  messageId: number;
  /** The shooter's sheet — must be the one carrying the weapon row. */
  characterId: string;
  /** „możesz też wydać Szczęście" (s. 347), spent on this roll alone. */
  luckSpent?: number;
  gesture?: RollGesture;
}

/**
 * Clearing a jammed poor-quality weapon (s. 244) — an Action, and no Test.
 *
 * A sheet only: a statist's gun lives in a combat profile with no catalogue
 * entry behind it, so it has no quality to be poor and can never jam.
 */
export interface WeaponClearJamPayload {
  characterId: string;
  weaponRowId: string;
}

/**
 * Co postać bierze do rąk, a co z nich odkłada (etap 41).
 *
 * Jedno zdarzenie na trzy gesty, bo przy stole są to trzy odpowiedzi na jedno
 * pytanie „co trzymasz" — i różnią się wyłącznie ceną, którą podręcznik im
 * przypisał (s. 168):
 *
 *  - `draw` — **za darmo**: „Sięgnięcie wolną ręką po łatwo dostępną broń nie
 *    wymaga Akcji". Wolną: broń wchodzi do rąk tylko wtedy, gdy jest w nich
 *    miejsce, a karabin zajmuje obie,
 *  - `holster` — **Akcja**: „Schowanie trzymanej broni do kabury lub kieszeni
 *    zabiera Akcję",
 *  - `drop` — **za darmo**: „Upuszczenie trzymanej broni (ale nie tarczy) nie
 *    wymaga Akcji". Broń zostaje na karcie; VTT nie kładzie przedmiotów na mapie.
 *
 * Pierwsze użycie któregokolwiek z nich **deklaruje ręce** tej figury: od tej
 * chwili planer ataku odmawia broni, której w nich nie ma. Do tego czasu ręce
 * są niezadeklarowane i nie zabraniają niczego (decyzja MG z 10.09.2026).
 */
export interface WeaponDrawPayload {
  characterId: string;
  weaponRowId: string;
  /** Domyślnie `draw` — najczęstszy gest i jedyny, który nic nie kosztuje. */
  mode?: 'draw' | 'holster' | 'drop';
}

/**
 * Tryb wzroku postaci (zlecenie MG z 29.11.2026) — kafel „Wzrok” w lewej
 * belce, za darmo, także w walce i w cudzej turze. Serwer odmawia trybu, na
 * który postać nie ma czym patrzeć (`VISION_MODE_UNAVAILABLE`): noktowizja
 * wymaga cyberoka albo noktowizora na broni w rękach, termowizja — cyberoka.
 */
export interface VisionModePayload {
  characterId: string;
  mode: 'normal' | 'night' | 'thermal';
}

/**
 * Założenie albo zdjęcie sztuki pancerza (zlecenie MG z 29.11.2026) — jedyna
 * droga zmiany `equipped`. W walce każdy gest kosztuje Akcję (tarcza: „Przygotuj/
 * upuść tarczę"), a założenie na miejsce zajęte inną sztuką jest odmową
 * `ARMOR_SLOT_TAKEN`. Poza walką oba gesty są darmowe.
 */
export interface ArmorWearPayload {
  characterId: string;
  armorRowId: string;
  mode: 'wear' | 'remove';
}

/**
 * Wymiana tarczy z ręki (Wysuwana tarcza, etap 79e2) na Tarczę kuloodporną
 * z Wyposażenia — poza walką, bez Medyka.
 */
export interface ArmorShieldSwapPayload {
  characterId: string;
  /** Wiersz tarczy z ręki (`chrome:<id wszczepu>`). */
  armorRowId: string;
  /** Tarcza kuloodporna z Wyposażenia, która wchodzi w rękę. */
  shieldRowId: string;
}

/** Reloading a weapon row to a full magazine (an Action at the table). */
export interface WeaponReloadPayload {
  /**
   * Sheet whose row is being refilled. Omitted for a statist (29.08) — a figure
   * with no sheet, whose magazine lives in the combat profile on its token.
   * `attackerTokenId` is then required, exactly as it is for `character:roll`.
   */
  characterId?: string;
  /**
   * Token reloading instead of a sheet. Read only when `characterId` is absent.
   * A statist has one weapon, so `weaponRowId` is always its profile row.
   */
  attackerTokenId?: string;
  weaponRowId: string;
  /**
   * Load this kind of round while reloading (stage 16g); `null` goes back to
   * ordinary ammunition, and leaving the field out keeps whatever is in the gun.
   *
   * Changing the round travels through *this* event rather than through a sheet
   * edit, and that is the whole enforcement of „zmiana naboju kosztuje
   * Przeładowanie": out of a fight nothing is charged (there is no budget), and
   * in one the Action is booked exactly as a refill's would be.
   */
  ammoId?: string | null;
  /**
   * Refill the weapon bolted onto this row instead of the row itself
   * (stage 31) — the one grenade in the underbarrel launcher.
   *
   * The same event rather than one of its own, because at the table it is the
   * same motion and costs the same Action: „Przeładowanie — Załadowujesz
   * magazynek do pełna" says nothing about which magazine.
   */
  attachmentId?: string;
}

/** Client → server payload of `weapon:attachment` (stage 31). */
export interface WeaponAttachmentPayload {
  /** Sheet carrying the weapon. A statist's figure has no attachments. */
  characterId: string;
  weaponRowId: string;
  /** Catalogue id of the attachment being bolted on or taken off. */
  attachmentId: string;
  /** `mount` bolts it on, `unmount` takes it off and frees the slots. */
  action: 'mount' | 'unmount';
}

/** Ack data of `weapon:attachment` — what the weapon looks like afterwards. */
export interface WeaponAttachmentResult {
  attachmentIds: string[];
  /** Slots still open, so the sheet can grey the „+ Dodatek" button. */
  slotsFree: number;
  /** Magazine after the change; a drum grows it, taking one off shrinks it. */
  ammoMax: number;
  ammoCurrent: number;
}

/** Client → server payload of `chat:history`. */
export interface ChatHistoryRequest {
  /** Return messages with id lower than this (exclusive). */
  beforeId: number;
  limit?: number;
}

/**
 * Client → server payload of `chat:clear` (MG, 24.10.2026): kasuje cały czat
 * kampanii. `confirm: true` jest wymagane — puste albo przypadkowe wywołanie
 * niczego nie usuwa.
 */
export interface ChatClearRequest {
  confirm: true;
}

/**
 * `chat:clear` push: MG wyczyścił czat. Bez `seq` — jak `chat:recolor`; klient
 * opróżnia kanał, a kolejne wiersze przychodzą zwykłą drogą.
 */
export interface ChatClearedPush {
  /** Ile wierszy serwer usunął. */
  removed: number;
}

/** Ack data of `chat:history`. Messages ascending by id. */
export interface ChatHistoryPage {
  messages: ChatMessageView[];
  hasMore: boolean;
}

export const PROTOCOL_VERSION = '0.1.0';

export function createServerHello(now: Date = new Date()): ServerHello {
  return {
    serverTime: now.toISOString(),
    version: PROTOCOL_VERSION,
  };
}
