import type { TokenContainerView } from './containers.js';
import type { TokenCondition, TokenHpShare } from './figures.js';
import { sanitizeFacing } from './figures.js';
import {
  DEVICE_SENSE_CONE_DEG,
  sanitizeTokenLight,
  type FigureSenses,
  type TokenLight,
} from './lights.js';
import { sanitizeHeatLevel, type HeatLevel } from './thermal.js';
// Type-only, like `measure.ts` imports `TokenView` back — erased at runtime,
// so the two modules describing the same map never form a real cycle.
import type { ScenePoint } from './measure.js';
import type { GridMode } from './scenes.js';
import { normalizeGridOffset } from './scenes.js';
import { VISION_RANGE_MAX_METRES } from './vision.js';

export const TOKEN_NAME_MAX_LENGTH = 64;
export const TOKEN_SIZE_MIN = 1;
export const TOKEN_SIZE_MAX = 4;
export const TOKEN_HP_LIMIT = 999;
export const TOKEN_MAX_STATUSES = 16;
/** Max intermediate `token:move` updates per second sent while dragging. */
export const TOKEN_MOVE_RATE_HZ = 20;

export interface TokenHp {
  current: number;
  max: number;
}

/**
 * A token as seen by one viewer. `hp` and `characterId` are present only when
 * the viewer is allowed to see them (the token's owner, the linked
 * character's owner or the GM) — for everyone else the fields are absent and
 * never cross the wire. Players never receive views with `hidden: true` at all —
 * a hidden figure a player spotted (58d) reaches them as an ordinary one.
 */
export interface TokenView {
  id: string;
  sceneId: string;
  /**
   * What this viewer may call the figure.
   *
   * The GM and the token's controllers get the real name; everybody else gets
   * `publicName` when one is set — so „Snajper Arasaki" reads „Ochroniarz" at
   * the table until the GM says otherwise, and an empty string means no label
   * at all. The swap happens on the server (`toTokenView`), so a client never
   * holds a name it may not print.
   */
  name: string;
  /**
   * The alias itself, and only in the private view — the GM's editor shows what
   * the table is being told. Absent when the figure has no alias, which is the
   * usual case; the empty string is the „no label" state, not „no alias".
   */
  publicName?: string;
  /** `/uploads/...` image; null renders as a colored placeholder disc. */
  imageUrl: string | null;
  /**
   * Ikona urządzenia zamiast portretu (28.10, zlecenie MG) — kamera, wieżyczka,
   * dron… na krążku figury. Publiczna jak obrazek: kto widzi figurę, widzi, czym
   * jest. Zawsze, także `null` — klient scala widoki spreadem.
   */
  glyph?: TokenGlyph | null;
  /** Top-left corner in scene (world) pixels. */
  x: number;
  y: number;
  /** Edge length in grid squares (1×1 … 4×4). */
  size: number;
  /** Owning player's user id; null = GM-controlled (NPC). */
  ownerId: string | null;
  hidden: boolean;
  /** Status ids — definitions (PL name, icon) live in data, not code. */
  statuses: string[];
  /**
   * Which way the figure is turned, in degrees clockwise from up (stage 27j);
   * null = never turned, draw it facing nowhere.
   *
   * Public, unlike the HP: a sentry looking the other way is exactly the thing
   * a player is supposed to be able to see and use. CP RED has no facing rules,
   * so nothing in the engine reads this — it is legibility, not mechanics.
   */
  facing?: number | null;
  /**
   * HP shown on the token's bar. For a token linked to a character this
   * mirrors the sheet (the sheet is the single source of truth); standalone
   * tokens keep their own pair.
   */
  hp?: TokenHp | null;
  /**
   * Jawna część PW (etap 43a): ułamek i szczebel bez liczb, dla widza, który
   * `hp` nie dostał; `null` — figura bez PW (klient scala widoki spreadem, więc
   * brak klucza znaczyłby „bez zmian"). Widz z `hp` tego pola nie dostaje.
   */
  hpShare?: TokenHpShare | null;
  /** Linked character id; null = standalone token. */
  characterId?: string | null;
  /**
   * How far this token sees in metres, on a scene with dynamic visibility
   * (stage 18a); null = as far as the walls allow. Private like the HP: the
   * server sends the finished vision polygon anyway, so nobody else needs it.
   */
  visionRange?: number | null;
  /**
   * Light this token carries (stage 18b); null = none. Private like the HP: the
   * people who need it are the GM (who sets it up) and whoever controls the
   * token (who switches it on and off). Everybody else sees the *effect* — a
   * glow and a lit corridor — through their own `vision:sync`.
   */
  light?: TokenLight | null;
  /**
   * Noktowizja i termowizja figury (etap 75) — prywatne jak PW: dostaje je
   * właściciel figury (znaczek gogli, granica 20 m wokół własnej figury) i MG.
   * Kolega z drużyny tego nie wie z mapy, tylko z karty postaci. `null` —
   * figura bez karty.
   */
  senses?: FigureSenses | null;
  /**
   * Surowa kolumna `Token.heat` (etap 75b) dla menu MG „Ciepło”: `null` — samo
   * (`heatOfToken`), inaczej ręka MG. Prywatne; obraz termowizji gracz dostaje
   * osobno (`thermal:sync`), tylko gdy sam ma termowizję.
   */
  heat?: HeatLevel | null;
  /**
   * Whom this figure backed down from and has not got even with (stage 23c) —
   * the second half of the −2 the „Onieśmielony" sticker only *suggests*.
   *
   * Private like the HP, and for the same kind of reason: it is a list of who
   * has this figure's number, which is exactly what the other side would like
   * to know. The GM and whoever controls the figure get it; nobody else needs
   * it, because the penalty is applied server-side on the roll.
   */
  feared?: string[];
  /**
   * Rany, które ta figura nosi — **publicznie** (31.08). Nieobecne przy figurze,
   * której nikt nie zranił, czyli przy prawie każdej.
   *
   * Publiczne, bo rana krytyczna jest tym, co przy stole widać: „ma odciętą
   * dłoń" nie jest sekretem MG, tylko obrazem. Praktyczny powód jest ten sam
   * co u wszystkiego, co jedzie do klienta — Medyk gracza ma móc **załatać
   * rannego przeciwnika**, a formularz łatania czyta zdanie z tabeli zapisane
   * przy ranie.
   *
   * Do etapu 38a wypełniało się wyłącznie przy figurze bez karty, bo tylko taka
   * trzymała rany po stronie żetonu. Od 38a każda ostatystykowana figura ma
   * kartę, więc pole niesie rany karty. Do 71h2 tylko **karty bez właściciela**;
   * od 71h2 (#88) każdej, bo Medyk gracza leczy ranę kolegi z drużyny z podglądu
   * figury — cudzej karty nie otworzy. Przy figurze z kartą klucz jest zawsze,
   * także pusty: klient scala widoki spreadem.
   *
   * Nieprzezroczyste dla rdzenia VTT: co jest raną, wie wyłącznie warstwa
   * systemu (CP RED: `CpredCriticalInjuryRow`).
   */
  injuries?: TokenInjuryRow[];
  /**
   * Czy ta figura jest „oczami drużyny” (etap 45, wzór: uprawnienie Observer
   * z Foundry VTT) — **publicznie**, bo każdy gracz musi wiedzieć, że ma ją
   * widzieć zawsze i rysować wokół niej okienko w mgle. Wartość już
   * rozstrzygnięta (`tokenSharesVision`), nie surowa kolumna.
   */
  partyVision?: boolean;
  /**
   * Pojemnik (etap 46b) — **publicznie** stan zamka i to, czy to stos. Figura
   * z tym polem nie ma PW, inicjatywy ani oględzin; zawartość jedzie wyłącznie
   * listą `exchange:counterparts`, i to dopiero otwartego pojemnika.
   */
  container?: TokenContainerView;
  /**
   * Figura przyjmuje pacjentów (etap 66h2) — **publicznie**, bo gracz ma mieć
   * w jej menu „🩺 Leczenie…”. Co i za ile, mówi dopiero serwer
   * (`clinic:offer`); rdzeń wie tylko, że usługa jest. Zawsze przy figurze
   * z kartą, także `false`: klient scala widoki spreadem.
   */
  clinic?: boolean;
  /**
   * Figura przyjmuje naprawy (29.11) — publicznie, jak `clinic`: gracz ma
   * w jej menu „🔧 Naprawa…”, a co i za ile mówi `repairshop:offer`.
   */
  repairShop?: boolean;
  /**
   * Etap 77: Medyk z Chirurgią przy tej figurze wszczepia chrom — publicznie,
   * jak `clinic`: gracz ma w jej menu „🦾 Cyborgizacje…”, a co i za ile mówi
   * `chrome:offer`. NPC z „Przyjmuje pacjentów” albo Medyk gracza.
   */
  chromeClinic?: boolean;
  /**
   * Surowa kolumna `Token.sharedVision` dla edytora MG: `null` — samo (figura
   * gracza dzieli wzrok, figura MG nie), `true`/`false` — ręka MG. Prywatne.
   */
  sharedVision?: boolean | null;
  /**
   * Surowa kolumna `Token.disposition` (etap 56, Disposition z Foundry):
   * `null` — samo (`tokenDisposition`). Jawne od 26.11.2026 — widzi ją cały
   * stół (kolor obwódki figury), zmienia tylko MG.
   */
  disposition?: TokenDisposition | null;
  /**
   * Pula metrów Eksploracji tej figury (etap 45): ile mieści, gdy jest pełna —
   * ruch z jednej tury walki według karty. Prywatne, jak PW; `null` — figura
   * bez karty, której pula bierze `PACE_FALLBACK_CAP_M`.
   */
  paceCapM?: number | null;
  /**
   * PT Percepcji, by zauważyć tę figurę ukrytą (etap 58d) — dla figury bez
   * karty; `null` — nikt jej sam nie zauważy. Prywatne, tylko dla MG.
   */
  spotDv?: number | null;
  /**
   * Ilu graczy zauważyło ukrytą figurę (etap 58d); 0 przy jawnej. Tylko
   * w widoku prywatnym — gracz dostaje ukrytą figurę wyłącznie wtedy, gdy sam
   * jest na tej liście, i wtedy jako zwykłą.
   */
  spottedBy?: number;
  /**
   * Figura gracza jest w trybie skradania (etap 61) — **publicznie**, bo
   * figurę w trybie rysuje się półprzezroczystą każdemu, kto ją widzi, a NPC-e,
   * przed którymi się kryje, prowadzi MG. Zawsze, także `false`: klient scala
   * widoki spreadem, więc brak klucza zostawiłby stary tryb po jego końcu.
   */
  sneaking?: boolean;
  /**
   * Wynik Testu Skradania, który musi przebić Percepcja patrzących (etap 61);
   * `null` poza trybem. Prywatne — właściciel zna go z karty rzutu, a MG
   * z wiersza rzutu i menu figury.
   */
  sneakDv?: number | null;
  /**
   * Fotel w aucie na scenie pościgu (etap 65b) — publicznie, bo figurę
   * w fotelu widać w aucie. Zawsze, także `null`: klient scala widoki
   * spreadem, a brak klucza zostawiłby figurę w aucie po wyjściu.
   */
  vehicleSeat: { sceneVehicleId: string; seat: number } | null;
}

/**
 * Jedna rana figury bez karty, jak jedzie po drucie. Rdzeń deklaruje kształt
 * „coś, co system nazywa raną"; treść zna wyłącznie `systems/cpred`.
 */
export type TokenInjuryRow = Record<string, unknown>;

/**
 * A game system's fighting numbers for one token, as they travel. The core
 * declares the slot; only the system knows the shape (CP RED:
 * `CpredCombatProfile`).
 */
export type TokenCombatProfile = Record<string, unknown>;

/**
 * Client → server payload of `token:stat` (GM only, etap 38a).
 *
 * Sześć pól szybkiego edytora w menu żetonu. Nieprzezroczyste tu tak samo, jak
 * nieprzezroczysty był profil bojowy: rdzeń VTT niesie blob, a co znaczy „OB",
 * wie wyłącznie warstwa systemu. Różnica wobec 16b jest po drugiej stronie —
 * serwer nie wpisuje tego w kolumnę żetonu, tylko **zakłada figurze kartę
 * postaci** (albo poprawia tę, którą już ma).
 */
export interface TokenStatPayload {
  tokenId: string;
  quick: TokenCombatProfile;
}

/** One entry of the status registry (`data/public/cpred/statuses.json`). */
export interface StatusDefinition {
  id: string;
  name: string;
  icon: string;
  /**
   * What wearing this sticker does to the figure on the map (stage 27j).
   *
   * Data rather than code, so the core VTT can draw „he is down" without
   * knowing that Cyberpunk RED calls it Nieprzytomny. Absent for the seventeen
   * statuses that change nothing about how the figure stands.
   */
  condition?: TokenCondition;
  /**
   * The body wearing this sticker lies open to anyone standing next to it
   * (24.10.2026, zlecenie MG) — Ogłuszony, Unieruchomiony, Pochwycony. `down`
   * and `dead` need no flag: every figure in those conditions can be searched
   * (`bodySearchable`).
   */
  searchable?: boolean;
  /**
   * Figura z tą naklejką stoi na mapie szara — krążek i ikona wygaszone, bez
   * krzyżyka śmierci (etap 70c: urządzenie wyłączone w Sieci). Dane, nie kod:
   * mapa nie wie, co znaczy „Wyłączony”.
   */
  dims?: boolean;
}

/** Ack data of the token image upload (`POST /api/uploads/tokens`). */
export interface TokenAssetView {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
}

/** Client → server payload of `token:asset-delete` (GM only). */
export interface TokenAssetDeletePayload {
  assetId: string;
}

/**
 * Ack of `token:asset-delete`: ile figur na mapie straciło przez to grafikę.
 *
 * Kosz biblioteki mówi liczbą, a nie samym „usunięto", bo zdjęcie grafiki
 * z puli **zmienia scenę** — decyzja MG z 27.08: żeton, który stał na tej
 * grafice, wraca do krążka, zamiast pokazywać zepsuty obrazek. Tym różni się
 * ten kosz od kosza puli portretów, gdzie portret raz wybrany zostaje na karcie.
 */
export interface TokenAssetDeleteResult {
  clearedTokens: number;
}

/** Client → server payload of `token:create` (GM only). */
export interface TokenCreatePayload {
  sceneId: string;
  name: string;
  imageUrl?: string | null;
  /** Ikona urządzenia (28.10); z obrazkiem się wyklucza — wygrywa ikona. */
  glyph?: TokenGlyph | null;
  x: number;
  y: number;
  size?: number;
  ownerId?: string | null;
  hidden?: boolean;
  hp?: TokenHp | null;
  /** Link to a character sheet; its HP then drives the token's bar. */
  characterId?: string | null;
}

/** Mutable token fields; a patch carries any subset. */
export interface TokenPatch {
  name?: string;
  /**
   * Name the table gets instead of `name`; null takes the alias away, `''`
   * leaves the figure unlabelled. GM only, like the rest of this patch.
   */
  publicName?: string | null;
  imageUrl?: string | null;
  /** Ikona urządzenia; null wraca do obrazka albo krążka z inicjałem. */
  glyph?: TokenGlyph | null;
  size?: number;
  ownerId?: string | null;
  hidden?: boolean;
  /** For a linked token the server writes this through to the sheet. */
  hp?: TokenHp | null;
  statuses?: string[];
  characterId?: string | null;
  /** Sight limit in metres; null puts it back to „as far as the walls allow". */
  visionRange?: number | null;
  /** Carried light; null takes the lamp away entirely (stage 18b). */
  light?: TokenLight | null;
  /** Which way the figure looks; null puts it back to „turned nowhere". */
  facing?: number | null;
  /**
   * „Oczy drużyny” (etap 45): `null` — samo, `true`/`false` — ręka MG.
   * Patrz `TokenView.sharedVision`.
   */
  sharedVision?: boolean | null;
  /** Postawa (etap 56): `null` — samo. Patrz `TokenView.disposition`. */
  disposition?: TokenDisposition | null;
  /** Ciepło dla termowizji (etap 75b): `null` — samo. Patrz `TokenView.heat`. */
  heat?: HeatLevel | null;
  /** PT Percepcji ukrytej figury bez karty (etap 58d); `null` — bez PT. */
  spotDv?: number | null;
}

/** Client → server payload of `token:update` (GM only). */
export interface TokenUpdatePayload {
  tokenId: string;
  patch: TokenPatch;
}

/** Client → server payload of `token:delete` (GM only). */
export interface TokenIdPayload {
  tokenId: string;
  /**
   * Skasować przy okazji kartę, pod którą ta figura jest podpięta (etap 38a).
   *
   * Pytanie, nie automat, i **nie znacznik**: MG odrzucił 05.09 kolumnę
   * odróżniającą kartę statysty od zwykłej, więc serwer nie ma po czym poznać,
   * która karta ginie razem z figurą. Klient pyta, gdy karta nie ma właściciela
   * i nie stoi na żadnej innej scenie; serwer sprawdza jedno i drugie jeszcze
   * raz i odmawia skasowania karty gracza — żeby jedno przypadkowe „tak" nie
   * zabrało Vex.
   */
  deleteCharacter?: boolean;
}

/**
 * Client → server payload of `token:move` (owner or GM). Intermediate drag
 * positions have `final: false` and are not persisted; the drop sends
 * `final: true`, which the server snaps and writes to the DB.
 */
export interface TokenMovePayload {
  tokenId: string;
  x: number;
  y: number;
  final: boolean;
  /**
   * The route the token actually took, in scene pixels (stage 14c). Sent with
   * the drop so the server can charge movement by path length rather than by
   * the straight line to the landing square. Only the *shape* is the client's
   * to report: the server measures it, and anchors both ends itself.
   */
  path?: ScenePoint[];
  /**
   * Etap 54: lądowanie może wziąć handel z drugiego pasa zasięgu tury
   * (`TurnDistanceView.extra`; CP RED — Bieg), gdy przebyta droga go sięga.
   * Tylko na lądowaniu, jak `path`; serwer i tak liczy, czy był potrzebny.
   */
  extra?: boolean;
  /**
   * Lądowanie przeciągnięcia ręką, nie marszu klikiem (05.11.2026, decyzja MG):
   * ręka MG jest darmowa — przestawienie figury, także wysiadka z auta, nie
   * zdejmuje jej metrów ani nie pyta o budżet. Marsz MG klikiem płaci jak
   * dotąd (tak MG prowadzi NPC-a w jego turze). Gracza flaga nie dotyczy.
   */
  dragged?: boolean;
}

/**
 * Client → server `token:walk` (etap 52): trasa marszu gracza zgłoszona **przed**
 * pierwszym krokiem. Serwer sprawdza ją całą i zapamiętuje; klatki `token:move`
 * gracza są odtąd rzutowane na nią, a bez niej — odrzucane (`MOVE_NOT_PLANNED`).
 */
export interface TokenWalkPayload {
  tokenId: string;
  /** Punkty załamania od pozycji figury (bez niej) do celu — lewy górny róg, piksele sceny. */
  route: ScenePoint[];
  /**
   * Trasa sięga drugiego pasa zasięgu tury (etap 54, CP RED — Bieg): serwer
   * sprawdza ją na sucho razem z handlem, a zapłaci lądowanie z tą samą flagą.
   */
  extra?: boolean;
}

/** Waypoints one drag may report — a guard against runaway payloads. */
export const TOKEN_PATH_MAX_POINTS = 64;

/**
 * Validates a drag path off the wire: at most `TOKEN_PATH_MAX_POINTS` finite
 * points, rounded to whole pixels. An unusable path is not an error — the
 * server falls back to the straight line, which is the shortest route anyone
 * could have taken and therefore the cheapest.
 */
export function sanitizeTokenPath(raw: unknown): ScenePoint[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > TOKEN_PATH_MAX_POINTS) return null;
  const points: ScenePoint[] = [];
  for (const value of raw) {
    if (typeof value !== 'object' || value === null) return null;
    const point = value as Record<string, unknown>;
    if (typeof point.x !== 'number' || !Number.isFinite(point.x)) return null;
    if (typeof point.y !== 'number' || !Number.isFinite(point.y)) return null;
    points.push({ x: Math.round(point.x), y: Math.round(point.y) });
  }
  return points;
}

/**
 * Server → client `token:upsert`: full view of a created/updated token.
 * Sequenced when broadcast campaign-wide (active scene, visible token);
 * targeted variants (GM room, owner's HP view, non-active scenes) carry no seq.
 */
export interface TokenUpsertBroadcast {
  seq?: number;
  token: TokenView;
  /**
   * The upsert itself moved the token (#47, 01.10) — today only a Held figure
   * dragged along by its captor. Without it a client that already has the token
   * keeps its own `x`/`y`: the position in a sheet-change or status upsert is
   * the stored one, which during a walk is still the starting square (drag
   * frames are not persisted), so every save mid-walk threw the figure back.
   * Position belongs to `token:move`; a token new to the client takes it all.
   */
  moved?: true;
}

/** Server → client `token:delete` — also emitted to players when a token is hidden. */
export interface TokenDeleteBroadcast {
  seq?: number;
  sceneId: string;
  tokenId: string;
}

/**
 * Server → client `token:sync` — the complete token list of a scene as this
 * one socket may see it, replacing whatever it held. Sent when a change can
 * add *and* remove tokens for the same viewer at once, which is exactly what
 * repainting the fog of war does (stage 17). Targeted, therefore no seq.
 */
export interface TokenSyncBroadcast {
  sceneId: string;
  tokens: TokenView[];
}

/**
 * Server → kontrolujący figurę `token:halt` (etap 56): drużyna zobaczyła wroga,
 * więc marsz tych figur staje na polu, które serwer już zapisał (`token:upsert`
 * przyszedł przed tym zdarzeniem). Klient kończy marsz bez lądowania.
 */
export interface TokenHaltBroadcast {
  sceneId: string;
  tokenIds: string[];
  /**
   * Dlaczego (etap 58a). Brak — wróg w zasięgu wzroku (56). `notice` — figura
   * przystanęła przy ukrytej rzeczy na rzut Percepcji; gracz dostaje gołe
   * wezwanie do Testu Percepcji, bez słowa o tym, co jest obok (23.10).
   */
  reason?: 'notice';
}

/**
 * Server → właściciel figury `hidden:spotted` (etap 58a): udany rzut na
 * Percepcję odsłonił ukrytą rzecz **temu kontu**. Porażka nie przychodzi wcale —
 * rzut jest ukryty, pełny wynik zna tylko MG.
 */
export interface HiddenSpottedBroadcast {
  sceneId: string;
  tokenId: string;
  /** Nazwa figury przy stole (`tokenTableName`). */
  actorName: string;
  /** Co zauważyła — nazwy rzeczy, jak je widzi teraz gracz. */
  names: string[];
}

/** Server → client `token:move`. `byUserId` lets the dragging client skip its own echo. */
export interface TokenMoveBroadcast {
  seq?: number;
  sceneId: string;
  tokenId: string;
  x: number;
  y: number;
  final: boolean;
  byUserId: string;
  /**
   * Where the figure ended up looking (stage 27j) — sent only on the drop, and
   * only when walking actually turned it. Rides the move rather than a second
   * broadcast because it *is* part of the move: a figure that arrives and then
   * pivots a frame later reads as two events at the table.
   */
  facing?: number | null;
}

/** Client → server `token:facing`: turn a figure by hand (stage 27j). */
export interface TokenFacingPayload {
  tokenId: string;
  /** Degrees clockwise from up; null forgets the manual turn. */
  facing: number | null;
}

/**
 * How often a client reports where its shooter is aiming (03.10, MG's request):
 * at most one `token:aim` per this many milliseconds. The first change goes out
 * at once, later ones fold into a trailing send, so the table sees the turn
 * promptly and the server gets one message a second however fast the pointer
 * sweeps across a crowd.
 */
export const TOKEN_AIM_INTERVAL_MS = 1000;

/**
 * Client → server `token:aim`: the figure is aiming that way right now.
 *
 * Ephemeral like the ruler: never stored, no seq, not replayed on a resync.
 * `facing: null` takes the aim down and gives the figure back its stored angle.
 */
export interface TokenAimPayload {
  tokenId: string;
  /** Degrees clockwise from up; null — not aiming any more. */
  facing: number | null;
}

/** Server → client `token:aim` — somebody else's figure turned to its aim, or stopped. */
export interface TokenAimBroadcast {
  sceneId: string;
  tokenId: string;
  facing: number | null;
}

/**
 * Client → server `token:target` (etap 50c): figura trwale mierzy w inną albo
 * przestaje. Cel należy do **figury-strzelca**, nie do konta (decyzja MG
 * z 11.10) — każdy NPC prowadzony przez MG trzyma swój. Wzorem `token:aim`
 * nie trafia do bazy: żyje w pamięci serwera do zmiany aktywnej sceny, końca
 * walki albo zniknięcia którejś z figur.
 */
export interface TokenTargetPayload {
  tokenId: string;
  /** Figura-cel na tej samej scenie; null zdejmuje cel. */
  targetId: string | null;
}

/** Jeden trwały cel: kto w kogo mierzy. */
export interface TokenTargetView {
  tokenId: string;
  targetId: string;
}

/**
 * Server → client `token:target` — trwały cel ustawiony albo zdjęty. Dochodzi
 * tylko do tych, którzy widzą **obie** figury; zdjęcie — do tych, którzy
 * dostali cel.
 */
export interface TokenTargetBroadcast {
  sceneId: string;
  tokenId: string;
  targetId: string | null;
}

/**
 * Client → server `token:feared`: whom this figure backed down from (stage 23c).
 *
 * The −2 of a lost Konfrontacja needs **two** things — the „Onieśmielony"
 * sticker and the name of who is owed it — and until 22.08 a hand-ticked status
 * could only ever supply the first. This is the GM's way to supply the second,
 * for the Konfrontacja that happened at the table rather than through the app.
 *
 * A list, not one id: „Możesz być Onieśmielony przez kilka osób naraz" falls out
 * of the rule that each Konfrontacja is its own. An empty list forgets them all
 * and leaves the sticker alone — the sticker is the authority.
 */
export interface TokenFearedPayload {
  tokenId: string;
  fearedTokenIds: string[];
}

/** How many opponents one figure may be Intimidated by at once — a cap, not a rule. */
export const TOKEN_FEARED_MAX = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Trims and validates a token name; returns null when invalid. */
export function sanitizeTokenName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > TOKEN_NAME_MAX_LENGTH) return null;
  return trimmed;
}

/**
 * Validates the alias shown to the table: a name, `''` (no label), `null` (no
 * alias — the table sees the real name), or `undefined` for anything else.
 *
 * Unlike `sanitizeTokenName` the empty string is *legal* here, because it is a
 * state of its own rather than a missing value.
 */
export function sanitizeTokenPublicName(name: unknown): string | null | undefined {
  if (name === null) return null;
  if (typeof name !== 'string') return undefined;
  const trimmed = name.trim();
  if (trimmed.length > TOKEN_NAME_MAX_LENGTH) return undefined;
  return trimmed;
}

/** What a chat card calls a figure the GM left without a label (`publicName === ''`). */
export const TOKEN_UNLABELLED_TABLE_NAME = 'Nieznajomy';

/**
 * The name a chat card writes for a figure (13.09.2026).
 *
 * The map and the Initiative Queue swap the name per viewer (`toTokenView`,
 * `filterCombatForPlayer`). A chat card cannot: the name is baked into a stored
 * message that every history request returns as it is. So the card writes the
 * alias for **everybody**, the GM included — the token editor still shows both
 * names, and a secret written into the log is not a secret.
 *
 * `realName` is whatever the card would have said without an alias — the sheet's
 * name for a player's character, the token's for a figure the GM runs — so each
 * caller keeps its own rule and only the alias is decided here.
 */
export function tokenTableName(token: { publicName?: string | null }, realName: string): string {
  const alias = token.publicName;
  if (alias === null || alias === undefined) return realName;
  return alias.length > 0 ? alias : TOKEN_UNLABELLED_TABLE_NAME;
}

/**
 * Ikony urządzeń stawianych na mapie jako figury (28.10, zlecenie MG).
 *
 * Kamera, wieżyczka i dron to od etapu 26 zwykłe figury przypięte do węzła
 * Architektury, a bez portretu rysowały się krążkiem z inicjałem — „K” nie mówi
 * przy stole, że to kamera. Ikona jest polem figury, nie pochodną Architektury:
 * działa bez Sieci i nie zdradza graczom, co jest do niej podpięte. Sylwetki
 * leżą w `client/public/icons/devices/<id>.svg` (atrybucja obok).
 */
export const TOKEN_GLYPHS = [
  'camera',
  'turret',
  'drone',
  'ground-drone',
  'mine',
  'sensor',
  'robot',
  'terminal',
] as const;
export type TokenGlyph = (typeof TOKEN_GLYPHS)[number];

export const TOKEN_GLYPH_LABELS: Record<TokenGlyph, string> = {
  camera: 'Kamera',
  turret: 'Wieżyczka',
  drone: 'Dron',
  'ground-drone': 'Dron naziemny',
  mine: 'Mina',
  sensor: 'Czujnik',
  robot: 'Robot',
  terminal: 'Terminal',
};

/**
 * Urządzenia, które w ciemności mają noktowizję z góry (etap 86, decyzja MG
 * z 13.12.2026): kamera, wieżyczka i oba drony. Innej optyki nie mają; reszta
 * ikon (mina, czujnik, robot, terminal) patrzy jak zwykła figura.
 */
const NIGHT_SIGHT_GLYPHS: ReadonlySet<TokenGlyph> = new Set([
  'camera',
  'turret',
  'drone',
  'ground-drone',
]);

export function glyphHasNightSight(glyph: unknown): boolean {
  return NIGHT_SIGHT_GLYPHS.has(glyph as TokenGlyph);
}

/**
 * Jak szeroko patrzy figura z tą ikoną, w stopniach; `null` — dookoła. Kamera
 * ma martwe pole także w świetle (etap 86): pilnuje tylko tego, co pokazałaby
 * netrunnerowi po przejęciu.
 */
export function glyphWatchConeDeg(glyph: unknown): number | null {
  return glyph === 'camera' ? DEVICE_SENSE_CONE_DEG : null;
}

/** Ikona figury: znana nazwa, null (bez ikony) albo undefined (odrzucona). */
export function sanitizeTokenGlyph(raw: unknown): TokenGlyph | null | undefined {
  if (raw === null) return null;
  return (TOKEN_GLYPHS as readonly unknown[]).includes(raw) ? (raw as TokenGlyph) : undefined;
}

// Only same-origin asset paths — no external URLs, no path traversal.
const TOKEN_IMAGE_URL_RE = /^\/(uploads|public)\/[A-Za-z0-9_\-./]+$/;

/** Validates a token image URL: a safe local path, null (no image) or undefined (invalid). */
export function sanitizeTokenImageUrl(url: unknown): string | null | undefined {
  if (url === null) return null;
  if (typeof url !== 'string' || url.includes('..') || !TOKEN_IMAGE_URL_RE.test(url)) {
    return undefined;
  }
  return url;
}

/** Clamps token size to whole squares within [1, 4]; null when invalid. */
export function sanitizeTokenSize(size: unknown): number | null {
  if (!isFiniteNumber(size)) return null;
  return Math.round(clamp(size, TOKEN_SIZE_MIN, TOKEN_SIZE_MAX));
}

/**
 * Validates an HP pair: max ≥ 1, current clamped to [0, max]. Returns the
 * normalized pair, null (explicitly no HP) or undefined (invalid input).
 */
export function sanitizeTokenHp(raw: unknown): TokenHp | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object') return undefined;
  const { current, max } = raw as TokenHp;
  if (!isFiniteNumber(current) || !isFiniteNumber(max)) return undefined;
  const safeMax = Math.round(clamp(max, 1, TOKEN_HP_LIMIT));
  return { current: Math.round(clamp(current, 0, safeMax)), max: safeMax };
}

/**
 * Sight limit in metres (stage 18a). Null is a real value — „as far as the
 * walls allow" — so, like the HP pair, `undefined` is what signals a rejection
 * and zero is folded into null rather than making a token blind by typo.
 */
export function sanitizeVisionRange(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (!isFiniteNumber(raw)) return undefined;
  if (raw <= 0) return null;
  return Math.round(clamp(raw, 1, VISION_RANGE_MAX_METRES) * 10) / 10;
}

/** Najwyższe PT Percepcji, jakie MG wpisze ukrytej figurze (58d). */
export const TOKEN_SPOT_DV_MAX = 40;

/**
 * PT Percepcji ukrytej figury (etap 58d): liczba całkowita 1…40 albo `null`
 * („bez PT”); `undefined` — wartość odrzucona.
 */
export function sanitizeTokenSpotDv(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (!isFiniteNumber(raw) || !Number.isInteger(raw)) return undefined;
  if (raw < 1 || raw > TOKEN_SPOT_DV_MAX) return undefined;
  return raw;
}

/**
 * Normalizes a raw (untrusted) token patch: validates each provided field and
 * drops unknown ones. `validStatusIds` filters the status list against the
 * data-driven registry. Returns null when the patch as a whole is invalid.
 */
export function sanitizeTokenPatch(
  raw: unknown,
  validStatusIds?: ReadonlySet<string>,
): TokenPatch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const patch: TokenPatch = {};

  if ('name' in input) {
    const name = sanitizeTokenName(input.name);
    if (name === null) return null;
    patch.name = name;
  }
  if ('publicName' in input) {
    const alias = sanitizeTokenPublicName(input.publicName);
    if (alias === undefined) return null;
    patch.publicName = alias;
  }
  if ('imageUrl' in input) {
    const imageUrl = sanitizeTokenImageUrl(input.imageUrl);
    if (imageUrl === undefined) return null;
    patch.imageUrl = imageUrl;
  }
  if ('glyph' in input) {
    const glyph = sanitizeTokenGlyph(input.glyph);
    if (glyph === undefined) return null;
    patch.glyph = glyph;
  }
  if ('size' in input) {
    const size = sanitizeTokenSize(input.size);
    if (size === null) return null;
    patch.size = size;
  }
  if ('ownerId' in input) {
    if (input.ownerId !== null && typeof input.ownerId !== 'string') return null;
    patch.ownerId = input.ownerId;
  }
  if ('hidden' in input) {
    if (typeof input.hidden !== 'boolean') return null;
    patch.hidden = input.hidden;
  }
  if ('hp' in input) {
    const hp = sanitizeTokenHp(input.hp);
    if (hp === undefined) return null;
    patch.hp = hp;
  }
  if ('facing' in input) {
    const facing = sanitizeFacing(input.facing);
    if (facing === undefined) return null;
    patch.facing = facing;
  }
  if ('characterId' in input) {
    if (input.characterId !== null && typeof input.characterId !== 'string') return null;
    patch.characterId = input.characterId;
  }
  if ('sharedVision' in input) {
    if (input.sharedVision !== null && typeof input.sharedVision !== 'boolean') return null;
    patch.sharedVision = input.sharedVision;
  }
  if ('disposition' in input) {
    if (input.disposition !== null && !isTokenDisposition(input.disposition)) return null;
    patch.disposition = input.disposition;
  }
  if ('heat' in input) {
    const heat = sanitizeHeatLevel(input.heat);
    if (heat === undefined) return null;
    patch.heat = heat;
  }
  if ('spotDv' in input) {
    const dv = sanitizeTokenSpotDv(input.spotDv);
    if (dv === undefined) return null;
    patch.spotDv = dv;
  }
  if ('visionRange' in input) {
    const range = sanitizeVisionRange(input.visionRange);
    if (range === undefined) return null;
    patch.visionRange = range;
  }
  if ('light' in input) {
    const light = sanitizeTokenLight(input.light);
    if (light === undefined) return null;
    patch.light = light;
  }
  if ('statuses' in input) {
    if (!Array.isArray(input.statuses)) return null;
    const seen = new Set<string>();
    for (const status of input.statuses) {
      if (typeof status !== 'string') return null;
      if (validStatusIds && !validStatusIds.has(status)) continue;
      seen.add(status);
    }
    patch.statuses = [...seen].slice(0, TOKEN_MAX_STATUSES);
  }

  return patch;
}

/** Scene fields needed to snap/clamp a token position. */
export interface TokenSnapScene {
  width: number;
  height: number;
  gridMode: GridMode;
  grid: { sizePx: number; offsetX: number; offsetY: number };
}

function snapAxis(
  value: number,
  offset: number,
  cell: number,
  limit: number,
  extent: number,
): number {
  const origin = normalizeGridOffset(offset, cell);
  const col = Math.round((value - origin) / cell);
  const maxCol = Math.floor((limit - extent - origin) / cell);
  if (maxCol < 0) return clamp(value, 0, Math.max(0, limit - extent));
  return origin + clamp(col, 0, maxCol) * cell;
}

/**
 * Authoritative snap: aligns a token's top-left corner to the grid (grid mode)
 * or just clamps it into the scene (gridless). Pure — used by the client for
 * the drag ghost and by the server for the final position.
 */
export function snapTokenPosition(
  x: number,
  y: number,
  size: number,
  scene: TokenSnapScene,
): { x: number; y: number } {
  const cell = scene.grid.sizePx;
  const extent = size * cell;
  if (scene.gridMode !== 'grid' || cell <= 0) {
    return {
      x: clamp(x, 0, Math.max(0, scene.width - extent)),
      y: clamp(y, 0, Math.max(0, scene.height - extent)),
    };
  }
  return {
    x: snapAxis(x, scene.grid.offsetX, cell, scene.width, extent),
    y: snapAxis(y, scene.grid.offsetY, cell, scene.height, extent),
  };
}

/** Clamps a free (intermediate) position into the scene without snapping. */
export function clampTokenPosition(
  x: number,
  y: number,
  size: number,
  scene: TokenSnapScene,
): { x: number; y: number } {
  const extent = size * scene.grid.sizePx;
  return {
    x: clamp(x, 0, Math.max(0, scene.width - extent)),
    y: clamp(y, 0, Math.max(0, scene.height - extent)),
  };
}

/* ── Kopia figury: nazwa i payload (etap 35) ─────────────────────────────── */

/** Client → server payload of `token:duplicate` (GM only). */
export interface TokenDuplicatePayload {
  tokenId: string;
  /**
   * Gdzie postawić kopię (piksele sceny, lewy górny róg). Bez tego kopia staje
   * o jedno pole w prawo od oryginału — tyle wystarczy guzikowi w menu, a
   * Alt+przeciągnięcie ma własne miejsce upuszczenia. Serwer i tak przyciąga do
   * kratki i zawraca w granice sceny, więc to jest życzenie, nie rozkaz.
   */
  x?: number;
  y?: number;
}

/**
 * Nazwa kopii figury: „Ganger" → „Ganger 2" → „Ganger 3" (etap 35).
 *
 * Trzy rzeczy, których nie widać po sygnaturze, a każda z nich jest powodem,
 * dla którego to jest czysta funkcja z testami, a nie trzy linijki w handlerze:
 *
 * - **Rdzeń nazwy to nazwa bez końcowej liczby.** Kopia „Gangera 2" ma być
 *   „Gangerem 3", a nie „Gangerem 2 2". Ucinana jest wyłącznie liczba oddzielona
 *   spacją — „MOX-7" i „Ganger 2.0" zostają w całości, bo to są nazwy, a nie
 *   numeracja.
 * - **Bierze się najniższą wolną liczbę**, nie „ostatnia + 1": po skasowaniu
 *   „Gangera 2" następna kopia ma zapełnić dziurę, inaczej numery rosną w
 *   nieskończoność przy sześciu figurach na mapie.
 * - **Numer nie może wypchnąć nazwy poza limit kolumny** (`TOKEN_NAME_MAX_LENGTH`),
 *   więc to rdzeń jest przycinany, a nie liczba obcinana — figura bez numeru
 *   przestałaby być rozróżnialna, a o to w tym całym chodzi.
 *
 * Zaczyna od dwójki, bo oryginał zostaje przy swojej nazwie (decyzja MG
 * z 05.09): na mapie stoi „Ganger", nie „Ganger 1".
 */
export function nextTokenCopyName(name: string, taken: readonly string[], first = 2): string {
  const base = name.replace(/\s+\d+$/, '').trim() || name.trim();
  const used = new Set(taken.map((entry) => entry.trim().toLowerCase()));
  for (let index = first; ; index++) {
    const suffix = ` ${index}`;
    // Przycinamy rdzeń, nie numer: „…ki 12" niesie informację, „…ki 1" kłamie.
    const room = TOKEN_NAME_MAX_LENGTH - suffix.length;
    const stem = base.length > room ? base.slice(0, Math.max(1, room)).trimEnd() : base;
    const candidate = `${stem}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Czy figura jest „oczami drużyny” (etap 45, wzór: Observer z Foundry VTT):
 * każdy gracz kampanii widzi ją zawsze — mgła, ściany, ciemność i zasłona jej
 * nie zabierają — a w widoczności Dynamicznej patrzy także jej oczami.
 *
 * `sharedVision` `null` znaczy „samo”: figura prowadzona przez gracza dzieli
 * wzrok, figura MG nie. MG może wyłączyć to na figurze gracza (drużyna ma się
 * rozdzielić) albo włączyć sojuszniczemu NPC-owi. Figura ukryta nie jest
 * niczyimi oczami — jej w ogóle nie ma dla graczy.
 *
 * Od 30.10.2026 „samo” zależy też od sceny: póki MG nie włączy na niej „Gracze
 * dzielą się widokiem” (`Scene.partySight`, domyślnie wyłączone), figura gracza
 * nie jest oczami drużyny — każdy patrzy tylko własnymi figurami. Jawne `true`
 * od MG (sojuszniczy NPC, kamera drużyny) działa na każdej scenie.
 */
export function tokenSharesVision(token: {
  sharedVision: boolean | null;
  hidden: boolean;
  playerControlled: boolean;
  partySight: boolean;
}): boolean {
  if (token.hidden) return false;
  return token.sharedVision ?? (token.playerControlled && token.partySight);
}

/**
 * Kto zauważył ukrytą figurę (etap 58d): `users` — konta, którym udany Test
 * Percepcji ją odsłonił, `tried` — postacie (albo figury bez karty), które już
 * rzucały. Ten sam kształt co lista zauważeń strefy bronionej (58a).
 */
export interface TokenSightings {
  users: string[];
  tried: string[];
}

/** Lista zauważeń z kolumny `Token.sightings`; zepsuta kolumna znaczy „nikt”. */
export function readTokenSightings(raw: string | null | undefined): TokenSightings {
  if (typeof raw !== 'string' || raw.length === 0) return { users: [], tried: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { users: [], tried: [] };
    const value = parsed as { users?: unknown; tried?: unknown };
    const list = (input: unknown): string[] =>
      Array.isArray(input) ? input.filter((id): id is string => typeof id === 'string') : [];
    return { users: list(value.users), tried: list(value.tried) };
  } catch {
    return { users: [], tried: [] };
  }
}

export function writeTokenSightings(sightings: TokenSightings): string {
  return JSON.stringify({
    users: [...new Set(sightings.users)],
    tried: [...new Set(sightings.tried)],
  });
}

/** Pusta lista zauważeń — ruch ukrytej figury przez MG to nowa kryjówka (58d). */
export const EMPTY_TOKEN_SIGHTINGS = '{}';

/**
 * Czy ukrycie tej figury dotyczy tego konta (etap 58d). Figura ukryta przez MG
 * nie istnieje dla gracza, dopóki ten jej nie zauważy — wtedy istnieje **tylko
 * dla niego**, i dalej podlega mgle, ścianom i ciemności jak każda inna.
 * Jedno pytanie dla filtra list figur i dla każdej odmowy „takiej figury nie
 * ma” (cel ataku, chwyt, oględziny), żeby żadna z nich nie zdradzała więcej.
 */
export function tokenHiddenFrom(
  token: { hidden: boolean; sightings?: string | null },
  userId: string,
): boolean {
  if (!token.hidden) return false;
  return !readTokenSightings(token.sightings).users.includes(userId);
}

/**
 * Postawa figury wobec drużyny (etap 56) — Disposition z Foundry VTT.
 * Wroga figura zauważona przez drużynę zakłada starcie; pozostałe niczego
 * nie wyzwalają, a MG widzi je w kolorze na mapie i w zakładce „Walka”.
 */
export type TokenDisposition = 'friendly' | 'neutral' | 'hostile';

export const TOKEN_DISPOSITIONS: readonly TokenDisposition[] = ['friendly', 'neutral', 'hostile'];

export const TOKEN_DISPOSITION_LABELS: Readonly<Record<TokenDisposition, string>> = {
  friendly: 'Przyjazna',
  neutral: 'Neutralna',
  hostile: 'Wroga',
};

export function isTokenDisposition(value: unknown): value is TokenDisposition {
  return typeof value === 'string' && (TOKEN_DISPOSITIONS as readonly string[]).includes(value);
}

/**
 * Postawa, którą figura ma naprawdę: `disposition` `null` znaczy „samo” —
 * figura prowadzona przez gracza jest Przyjazna, figura MG Neutralna (decyzja
 * MG z 19.10: walkę wyzwala tylko to, co MG świadomie oznaczy jako wrogie).
 */
export function tokenDisposition(token: {
  disposition: TokenDisposition | null | undefined;
  playerControlled: boolean;
}): TokenDisposition {
  return token.disposition ?? (token.playerControlled ? 'friendly' : 'neutral');
}
