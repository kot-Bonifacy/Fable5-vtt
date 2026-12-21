/** Chat message types and the chat command parser (pure logic, no IO). */

import {
  parseRollNotation,
  type RollFormula,
  type RollParseError,
  type RollResult,
} from './dice.js';
import type { BotActionProposal } from './bots/types.js';
import {
  isCheckCallOpen,
  isCheckRequestOpen,
  type CheckCallEntry,
  type CheckRequestEntry,
} from './checks.js';
import { isInventoryMoveOpen, type InventoryMoveView } from './inventory.js';
import { chaseRacePending, type ChaseRaceLogEntry } from './chase.js';
import { chasePlanCardOpen, type ChasePlanLogEntry } from './chase-plan.js';
// Sam typ: `surgery.ts` czyta cennik CP RED, a rdzeń czatu nie importuje
// niczego z `systems/cpred` — stan prośby o operację sprawdza się tu wprost.
import type { SurgeryRequestEntry } from './surgery.js';
import { isCardSubmissionOpen, type CardSubmissionEntry } from './archive.js';
import type { HandoutLogEntry } from './handouts.js';
import type { AnimalLogEntry } from './creatures/protocol.js';
import type { JournalLogEntry } from './journal.js';
import type { TimeLogEntry } from './gametime.js';
import type { TokenGlyph } from './tokens.js';
import type { RandomTableRollEntry } from './tables.js';
import { GM_AUTHOR_COLOR, type ChatAuthorColor, type PlayerColor } from './player-colors.js';

/**
 * `action` is the public log of a spent combat action (stage 14b); `gmaction`
 * is its refused twin, delivered only to the GM and the player who tried —
 * the same split `roll`/`gmroll` has had since stage 06.
 *
 * `proposal` (stage 20a) is a bot's intention waiting to be waved through. It is
 * never public: what reaches the table is the roll that follows approval, and it
 * looks exactly like anybody else's — a bot's mechanics stay as indistinguishable
 * as its speech has been since stage 11.
 *
 * `check` (stage 32) is the GM asking one character for a roll. It travels the
 * whisper pattern for the same reason `proposal` does — it is a request put to
 * one person, not a line for the table — and the roll that answers it is an
 * ordinary card, public or GM-only exactly as the call decided.
 *
 * `request` (etap 40) jest tym samym z drugiej strony: gracz pyta MG, czy da
 * się rzucić. Jedzie tą samą drogą szeptu i z tego samego powodu — to rozmowa
 * dwóch osób — a zgoda zamienia ją w zwyczajne `check`.
 */
export type ChatKind =
  | 'say'
  | 'whisper'
  | 'roll'
  | 'gmroll'
  | 'damage'
  | 'action'
  | 'gmaction'
  | 'proposal'
  | 'economy'
  | 'handout'
  | 'journal'
  /** Wezwanie MG do Testu, czekające na kubek wezwanego (etap 32). */
  | 'check'
  /** Prośba gracza o Test, czekająca na próg od MG (etap 40). */
  | 'request'
  /** Dzień odpoczynku albo podana dawka — ciało zmienia stan poza walką. */
  | 'recovery'
  /**
   * Ta sama karta, ale prywatna (etap 59b): narkotyk, alkohol, trucizna na
   * ostrzu. Widzi ją podający (`authorId`), właściciel celu (`recipientId`)
   * i MG — decyzja MG z 24.10.2026: reszta stołu nie wie, kto jest pod wpływem.
   */
  | 'gmrecovery'
  /** Skok zegara świata (etap 37) — „Minęła noc, 15 marca 2045". */
  | 'time'
  /** Przedmiot zmieniający kartę (etap 38b) — przekazanie albo łup. */
  | 'inventory'
  /** Co gracz wypatrzył na cudzej figurze po zdanym Teście (etap 41). */
  | 'sighting'
  /** Prośba pacjenta o operację u Medyka innego gracza (#41, 30.09.2026). */
  | 'surgery'
  /** Karta zgłoszona przez gracza z pliku, czekająca na MG (etap 57c). */
  | 'cardsubmission'
  /** Wynik losowania z tabeli, pokazany całemu stołowi (etap 34). */
  | 'rolltable'
  /**
   * Ten sam wynik, ale wyłącznie dla MG — rodzaj domyślny, bo losowanie
   * fabularne zwykle wyprzedza to, co gracze mają zobaczyć. Rozdzielenie na
   * dwa rodzaje, a nie flaga na jednym, jest wymuszone przez `visibleTo`
   * w `realtime/chat-io.ts`: widoczność historii czatu rozstrzyga się **po
   * rodzaju**, w zapytaniu do bazy — dokładnie tak, jak `roll`/`gmroll` od
   * etapu 06 i `action`/`gmaction` od 14b.
   */
  | 'gmrolltable'
  /**
   * Wyścig rundy pościgu (etap 72c) — Test przeciwstawny Prowadzenia
   * wszystkich kierowców; czeka na kubki kierowców-graczy, jawny dla stołu.
   */
  | 'chaserace'
  /**
   * Pytanie planu rund pościgu (etap 72f3) — „Plan rundy 3: posiłki…”,
   * wyłącznie dla MG (plan jest tajemnicą MG), czeka na „Wypuść / Pomiń /
   * Odłóż o rundę”.
   */
  | 'chaseplan'
  /**
   * Głos towarzysza-zwierzęcia (etap 83c1) — „Hau! Hau!”, „_warczy nisko_”.
   * Jawny dla stołu jak `say`; tekst składa serwer ze słownika gatunku, nigdy
   * gracz ani model.
   */
  | 'animal';

/**
 * Co zdany Test Percepcji pokazał na cudzej figurze (etap 41).
 *
 * Karta **prywatna**, wzorem szeptu: dochodzi do tego, kto patrzył, i do MG.
 * Rzut, który ją poprzedził, może być jawny i zwykle jest — stół widzi, że ktoś
 * się przygląda i czy mu wyszło. Widzi natomiast **wynik rzutu, nie treść**:
 * liczby zdobyte spojrzeniem należą do postaci, która je zdobyła, a stół
 * dowiaduje się ich wtedy, gdy ona je powie.
 *
 * Karta zostaje na czacie i to jest jej druga rola: po przeładowaniu strony
 * gracz nadal ma to, co wypatrzył, bez rzucania po raz drugi.
 */
export interface SightingLogEntry {
  /** Kto patrzył — nazwa postaci, zdenormalizowana jak wszędzie na czacie. */
  actor: string;
  /** Na kogo — nazwa, którą widz ma prawo wymówić (alias, jeśli MG go nadał). */
  target: string;
  /** Figura, której to dotyczy: okno oględzin dopasowuje po niej kartę. */
  targetTokenId: string;
  /** Treść oględzin — nieprzezroczysta dla rdzenia (CP RED: `CpredSighting`). */
  sighting: Record<string, unknown>;
}

/**
 * Powrót do zdrowia, jak zapisuje go czat (s. 222–223, s. 150).
 *
 * Jedna karta na dwie czynności — dzień odpoczynku i podaną dawkę — bo z miejsca
 * stołu to jedno zdarzenie: „komuś zrobiło się lepiej i wiadomo dlaczego".
 * Rozdzielenie ich dałoby dwa niemal identyczne kształty i dwa miejsca do
 * poprawienia, kiedy dojdzie trzeci sposób odzyskiwania PW.
 *
 * Karta jest **publiczna**, w odróżnieniu od karty obrażeń: liczby PW nie ma
 * na niej wcale (`hp` niesie **różnicę**, nie stan), a to, że ktoś przespał
 * dzień albo dostał zastrzyk, dzieje się przy całym stole.
 */
export interface RecoveryLogEntry {
  /** Czyje ciało — nazwa postaci. */
  actor: string;
  /** „Dzień odpoczynku" albo nazwa środka. */
  title: string;
  /** Odzyskane PW; 0, gdy dzień albo dawka nic nie dały. */
  hp: number;
  /** Rozbicie tempa albo zdanie z tabeli farmaceutyków — po wierszu na powód. */
  lines: string[];
  /** Zdanie zamykające: odmowa („nie jest ustabilizowany") albo skutek uboczny. */
  note?: string;
  /** Zabarwienie karty — odmowa czyta się inaczej niż siedem odzyskanych PW. */
  tone?: 'success' | 'warn';
}

/**
 * A movement of eddies, as the chat records it (stage 23b).
 *
 * Never public. A balance is not a secret worth a rule of its own, but it is
 * nobody's business either, so the card reaches the GM, the payer and the payee
 * — the whisper pattern, exactly like a refused action (`gmaction`).
 */
export interface EconomyLogEntry {
  /** „Zakup", „Przelew", „Rozliczenie miesiąca". */
  title: string;
  /** One line per operation: „Rico — Zgrzyt 9 · −100 ed · saldo 400 ed". */
  lines: string[];
  /** Closing line of a settlement („Pobrano 3 400 ed · niedopłata 800 ed"). */
  summary?: string;
}

/**
 * One combat action, as the chat log records it (stage 14b). Written by the
 * server: the budget it spent is the server's own arithmetic, and a refusal is
 * the server's verdict, so nothing here comes off the wire.
 */
export interface CombatActionLogEntry {
  /** Participant the action belonged to — the „przepuść" button needs it. */
  combatantId: string;
  /** Who acted, denormalized so the line survives a removed participant. */
  actorName: string;
  /** Catalogue id of the action (system-specific, opaque here). */
  actionId: string;
  /** Polish name of the action, e.g. „Przeładowanie". */
  actionName: string;
  /** Free-text detail the actor added. */
  note?: string;
  /**
   * Why the action was refused; absent on a successful one. The code is the
   * machine-readable half, the message the one a human reads.
   */
  refusal?: { code: string; message: string };
  /** Set once the GM waved a refusal through. */
  passed?: boolean;
  /** The GM ran their own NPC past the budget — logged, never blocked. */
  overspent?: boolean;
  /**
   * Id of the public line this fuller one stands in for (stage 70a). The reader
   * it is addressed to sees this row instead of that one, not both — see
   * `dropShadowedRows` in the client. The GM keeps both.
   */
  shadows?: number;
}

/**
 * Result of applying a damage roll to a target (stage 15). Written by the
 * server, never by a client — the numbers come from the stored roll and the
 * target's sheet, so nobody can type their own damage.
 *
 * Locations are opaque strings plus a label: the chat core stays free of game
 * system knowledge, exactly like `RollDamageMeta`.
 *
 * Visibility: everything here is public except `hp` and `characterId`, which
 * are stripped for anyone but the GM and the target's owner — the same rule
 * tokens follow since stage 05 (absolute HP never leave the server).
 */
export interface DamageLogEntry {
  /** Chat message the damage roll came from. */
  sourceMessageId?: number;
  /**
   * Karta ataku, której skutkiem jest ten wpis, gdy nie stoi za nim rzut
   * obrażeń — oblany Test gazu, łzawiącego, EMP (03.11). Klient wkłada wpis
   * do przebiegu tego ataku na czacie; dla rozliczenia znaczenia nie ma.
   */
  attackMessageId?: number;
  /** Token that took the damage; absent when a cover did (stage 16c). */
  targetTokenId?: string;
  /** Cover that took the damage instead of a token (stage 16c). */
  targetCoverId?: number;
  /** Auto, które oberwało (etap 65d1) — `SceneVehicle.id`. */
  targetVehicleId?: string;
  /** Burta, której szyba oberwała zamiast kadłuba (65d1). */
  targetWindow?: string;
  /**
   * Trafienie w koło (zasada domowa 24.11): ile kół było i jest przestrzelonych
   * i prędkość auta sprzed trafienia — „Cofnij” oddaje jedno i drugie. Kadłub
   * nie traci wtedy PUK, więc wpis nie ma `hp`.
   */
  vehicleWheel?: {
    before: number;
    after: number;
    /** Kierowca zdał Test (27.11) — „Cofnij” oddaje też utrzymane koło. */
    held?: true;
    total: number;
    speedBefore: number;
    /**
     * Trafienie przed walką: prędkość startowa auta sprzed trafienia
     * (`SceneVehicle.startSpeed`, `null` — ze sceny). Brak pola — w walce.
     */
    startSpeedBefore?: number | null;
  };
  targetName: string;
  /** Sheet that took the damage; absent for statists and for redacted views. */
  characterId?: string | null;
  /** Who may see the HP numbers (token owner or sheet owner). */
  targetOwnerId?: string | null;
  location: string;
  locationLabel: string;
  /** What the dice showed. */
  damageRolled: number;
  /**
   * SP of the barriers the hit came through, taken off before the armour (stage
   * 42b, a house rule); absent when there were none. On the card for the reason
   * `armorHalved` is — without it the arithmetic below does not add up.
   */
  barrierSp?: number;
  /** SP subtracted (0 when unarmored or when the damage ignores armor). */
  armorSp: number;
  /**
   * Only half the worn SP counted, rounded up (s. 176) — a blade or a martial
   * art. On the card because the number in `armorSp` is otherwise unexplainable:
   * a player who knows the target wears OB 11 has to be told why 6 was
   * subtracted, or the arithmetic reads as a bug.
   */
  armorHalved?: boolean;
  /** The target wore armour and the hit went past all of it (Kły psa, gaz). */
  armorIgnored?: boolean;
  /**
   * HP a Solo's „Redukcja obrażeń" kept off this hit (stage 30a, s. 146) —
   * absent when none was. On the card for the same reason `armorHalved` is:
   * without it the difference between what got through the armour and what
   * came off the HP bar has no explanation.
   */
  damageReduced?: number;
  /**
   * Cel ma Redukcję obrażeń, ale poszła już na wcześniejsze trafienie tej Rundy
   * (16.12) — karta mówi wtedy, czemu drugi cios wszedł w całości.
   */
  reductionSpent?: true;
  /** Damage that reached HP, after armor, the head multiplier and Damage Reduction. */
  damageThrough: number;
  doubled: boolean;
  /**
   * What a head hit multiplied by, when it was not the printed ×2 — „Pęknięta
   * czaszka" makes it ×3 (s. 188). Absent on every ordinary head hit, so the
   * card only says it when the number is surprising.
   */
  headMultiplier?: number;
  /** Critical injury bonus damage included in `hpLost`. */
  bonusDamage: number;
  hpLost: number;
  /** Absolute HP — GM and owner only. */
  hp?: { before: number; after: number; max: number };
  /** Ablated armor piece, when one was hit. */
  armor?: { rowId: string; name: string; before: number; after: number };
  /**
   * Etap 79g1 (s. 363): inne źródła OB tej lokacji zdarte tym samym trafieniem —
   * przy pancerzu z chromu „uszkodzeniu ulega każde źródło OB na tej lokacji
   * jednocześnie”. Brak, gdy zdarła się jedna sztuka.
   */
  armorAlso?: { rowId: string; name: string; before: number; after: number }[];
  /** Wound state the hit left, e.g. „Teraz śmiertelnie ranny" (`woundTransitionLabel`). */
  woundLabel?: string;
  /** Critical injury drawn from the table (2d6). */
  injury?: { id: string; name: string; effect: string; rolled: number };
  /**
   * A second injury the same hit inflicted (stage 16g: dumdum rounds re-roll a
   * „Ciało obce" and the target takes both wounds). Absent for every ordinary
   * hit; „Cofnij" takes it off with the first one.
   */
  injuryExtra?: { id: string; name: string; effect: string; rolled: number };
  /** Why no injury was drawn, e.g. „brak tabeli dla głowy". */
  injuryNote?: string;
  /**
   * What the Aimed Shot was pointed at (s. 170), when the hit came from one.
   * The head needs nothing here — its ×2 is already in `doubled` — but a leg
   * and a held item have consequences that only exist once the damage lands,
   * and the card has to be able to say which aim earned them.
   */
  aimedAt?: string;
  /**
   * The consequence of the aim that is not a wound: „Cel upuszcza trzymany
   * przedmiot" (s. 170). Prose rather than an inventory move — the VTT does not
   * model what is in whose hands, so the sentence is the whole effect, exactly
   * as `injuryNote` is for a statist.
   */
  aimNote?: string;
  /**
   * „Złamana noga" inflicted by an aimed leg shot — a wound the rules name
   * outright instead of rolling for (s. 170).
   *
   * Its own field rather than `injury`, because the same hit may both roll two
   * sixes *and* break the leg, and „Cofnij" has to be able to take all three
   * wounds off. No `rolled`: nobody rolled for it.
   */
  injuryAimed?: { id: string; name: string; effect: string };
  /**
   * The hit landed on somebody already Mortally Wounded (s. 187, 17.10.2026):
   * „otrzymuje także Ranę Krytyczną oraz modyfikator +1 do Testów
   * Przeżywalności". The flag is the +1 („Cofnij" takes it back); the wound is
   * `injuryMortal`, its own field for the reason `injuryAimed` is one — the
   * same hit may also have rolled two sixes.
   */
  mortalHit?: boolean;
  injuryMortal?: { id: string; name: string; effect: string; rolled: number };
  /**
   * The round that landed and what it changed (stage 16g) — „pancerz −2
   * (zamiast −1)", „cel zatrzymany na 1 PW". Named entries rather than a silent
   * correction, the treatment „Trzymanie −2" got in 14d.
   */
  ammo?: {
    name: string;
    notes?: string[];
    /**
     * What to call this line on the card; absent means „nabój" (stage 16g).
     * A defended zone of stage 26f names itself „system" here, because
     * „nabój: Podłoga elektryczna" would be the card lying about where the
     * damage came from.
     */
    label?: string;
  };
  /**
   * Statuses this hit put on the target token (stage 14d: a choke knocks out,
   * a throw knocks down). „Cofnij" takes them off again — restoring the HP and
   * leaving the character unconscious would be a half-undo nobody can see.
   */
  statusesAdded?: string[];
  /**
   * Numbers those statuses carried before the hit (stage 16g), so „Cofnij" can
   * put a fire that was already burning back to its old intensity instead of
   * leaving the flamethrower's 4 on a target that was burning for 2. `null`
   * means the status had no number of its own.
   */
  statusValuesBefore?: Record<string, number | null>;
  /**
   * Effects this hit put on for a limited time (stage 16h) — what the GM's
   * „Minęła minuta" button lifts.
   *
   * Distinct from „Cofnij", and the difference is the whole point of the field:
   * undoing says the hit should never have happened and puts the HP back, while
   * this says the minute has passed and leaves everything the round earned. In
   * a fight the round counter presses it first; outside one, nothing else can.
   */
  timed?: {
    statusIds?: string[];
    injuryIds?: string[];
    /** „na minutę — poza walką, zdejmuje MG" — what the button explains. */
    label: string;
    /** Set once somebody pressed it, so the card stops offering it. */
    expired?: boolean;
  };
  /**
   * Tokens this hit stopped being afraid of the target (stage 23c): dropping to
   * 0 HP is „pokonać wroga", so everybody who backed down from them loses the
   * −2 there and then.
   *
   * Recorded for the same reason as `statusesAdded` — without it „Cofnij" puts
   * the Hit Points back and leaves the Konfrontacja won, which is a half-undo
   * nobody at the table can see. The list is addresses, not stickers: a token
   * afraid of somebody else too keeps its badge either way.
   */
  fearCleared?: string[];
  /** Set once the GM took the application back. */
  undone?: boolean;
  undoneByName?: string;
}

/**
 * Avatar przy podpisie wiersza (etap 89) — obrazek figury z mapy. Bez obrazka
 * i ikony urządzenia klient rysuje inicjał, jak na mapie.
 */
export interface ChatFigureView {
  imageUrl: string | null;
  glyph: TokenGlyph | null;
  /** Widz nie miał tej figury na mapie: sylwetka, bez obrazka i ikony. */
  concealed?: true;
}

/** To samo na serwerze i w bazie (`ChatMessage.figure`). */
export interface ChatFigureStamp extends ChatFigureView {
  /**
   * Gracze, którzy widzieli figurę w chwili wpisu; brak pola — wszyscy.
   * Nie opuszcza serwera (`redactChatMessage`).
   */
  seenBy?: string[];
}

/** A chat message as seen by clients. Whisper fields are present only for whispers. */
export interface ChatMessageView {
  id: number;
  kind: ChatKind;
  /**
   * Author's user account. An NPC line (bot-generated or typed by the GM with
   * `/jako`) is authored by the GM who runs the bot — the two are
   * indistinguishable on purpose, so players cannot tell a bot from the GM.
   */
  authorId: string;
  /**
   * Display name: the NPC's when `botId` is set, the character's for a player
   * speaking in character (#45, 30.09), otherwise the user's.
   */
  authorName: string;
  /** The player's account behind a character-signed line (#45) — shown as a tooltip. */
  accountName?: string;
  /** Set when the line was spoken by a bot profile. */
  botId?: string;
  /** NPC portrait (`/uploads/...`); NPC lines only. */
  portraitUrl?: string | null;
  recipientId?: string;
  /** Whisper addressed to a bot. */
  recipientBotId?: string;
  recipientName?: string;
  /** For rolls: the optional label typed after the notation. */
  text: string;
  /** Structured roll outcome — present only for kinds `roll` and `gmroll`. */
  roll?: RollResult;
  /** Applied damage — present only for kind `damage` (stage 15). */
  damage?: DamageLogEntry;
  /** Spent (or refused) combat action — kinds `action` and `gmaction`. */
  action?: CombatActionLogEntry;
  /** A bot's intention awaiting approval — kind `proposal` only (stage 20a). */
  proposal?: BotActionProposal;
  /** Eddies changing hands — kind `economy` only (stage 23b). */
  economy?: EconomyLogEntry;
  /** Handout put in a player's hands — kind `handout` only (stage 24a). */
  handout?: HandoutLogEntry;
  /** Journal entry opened to the table — kind `journal` only (stage 24b). */
  journal?: JournalLogEntry;
  /** GM's call for a roll — kind `check` only (stage 32). */
  check?: CheckCallEntry;
  /** Prośba gracza o Test — kind `request` only (etap 40). */
  request?: CheckRequestEntry;
  /** Dzień odpoczynku albo podana dawka — kind `recovery` only. */
  recovery?: RecoveryLogEntry;
  /** Skok zegara świata — kind `time` only (etap 37). */
  time?: TimeLogEntry;
  /** Przedmiot, który zmienił kartę — kind `inventory` only (etap 38b). */
  inventory?: InventoryMoveView;
  /** Prośba o operację i jej rozstrzygnięcie — kind `surgery` only (#41). */
  surgery?: SurgeryRequestEntry;
  /** Zgłoszona karta gracza — kind `cardsubmission` only (etap 57c). */
  cardSubmission?: CardSubmissionEntry;
  /** Co widać na obejrzanej figurze — kind `sighting` only (etap 41). */
  sighting?: SightingLogEntry;
  /** Wynik losowania — kinds `rolltable` i `gmrolltable` only (etap 34). */
  rolltable?: RandomTableRollEntry;
  /** Wyścig rundy pościgu — kind `chaserace` only (etap 72c). */
  chaseRace?: ChaseRaceLogEntry;
  /** Pytanie planu rund pościgu — kind `chaseplan` only (etap 72f3), tylko MG. */
  chasePlan?: ChasePlanLogEntry;
  /** Głos zwierzęcia — kind `animal` only (etap 83c1). */
  animal?: AnimalLogEntry;
  /**
   * Kolor autora (etap 60c) — wspólny dla całego stołu, wpisany przez serwer
   * przy budowie widoku (`chatAuthorColor`). Brak: NPC, karta wystawiona przez
   * serwer kontem MG albo autor spoza kampanii.
   */
  authorColor?: ChatAuthorColor;
  /** Figura, która podpisuje wiersz (etap 89); brak — wiersz bez avatara. */
  figure?: ChatFigureStamp;
  /** ISO timestamp — always assigned by the server. */
  createdAt: string;
}

export const MAX_CHAT_MESSAGE_LENGTH = 2000;
export const CHAT_HISTORY_PAGE_SIZE = 50;

/** Aliases accepted for the whisper command (without the leading slash). */
export const WHISPER_ALIASES = ['w', 'whisper', 'szept'];

/** Aliases of the public roll command. */
export const ROLL_ALIASES = ['r', 'roll', 'rzut'];

/** Aliases of the GM roll command (result visible to the author and GMs only). */
export const GM_ROLL_ALIASES = ['gr', 'gmroll'];

/** Aliases of „speak as this NPC" — GM only, no model involved. */
export const AS_BOT_ALIASES = ['jako', 'as'];

/**
 * Aliasy losowania z tabeli (etap 34) — MG only.
 *
 * Cały argument jest nazwą tabeli, bez cudzysłowów i bez etykiety: „Spotkania
 * dzienne w Night City" ma się dać wpisać tak, jak się nazywa. Rozstrzygnięcie
 * nazwy na tabelę należy do serwera, jak przy każdym innym adresacie.
 */
export const RANDOM_TABLE_ALIASES = ['tab', 'tabela'];

/** One-line help shown next to "unknown command" errors. */
export const CHAT_COMMANDS_HELP =
  'Dostępne komendy: /w <imię> <treść> (szept), /r <formuła> [etykieta] (rzut), /gr <formuła> (rzut widoczny dla MG), /jako <bot> <treść> (MG mówi jako NPC), /tab <nazwa> (losowanie z tabeli, MG)';

export type ParsedChatInput =
  | { kind: 'empty' }
  | { kind: 'say'; text: string }
  | { kind: 'whisper'; targetName: string; text: string }
  | { kind: 'invalid-whisper'; reason: 'MISSING_TARGET' | 'MISSING_TEXT' }
  | { kind: 'roll'; visibility: 'public' | 'gm'; formula: RollFormula; label?: string }
  | { kind: 'invalid-roll'; reason: 'MISSING_NOTATION' | RollParseError }
  /** GM speaks in a bot's name; `targetName` is the bot. */
  | { kind: 'as-bot'; targetName: string; text: string }
  | { kind: 'invalid-as-bot'; reason: 'MISSING_TARGET' | 'MISSING_TEXT' }
  /** Losowanie z tabeli (etap 34); `tableName` rozstrzyga serwer. */
  | { kind: 'rolltable'; tableName: string }
  | { kind: 'invalid-rolltable'; reason: 'MISSING_TARGET' }
  | { kind: 'unknown-command'; command: string };

/**
 * Splits „<target> <text>" arguments (whisper, `/jako`) into name and text.
 *
 * Target resolution order:
 * 1. a name in quotes: `"Jan Kowalski" cześć`,
 * 2. the longest case-insensitive prefix matching one of `knownNames`
 *    (handles names with spaces without quoting),
 * 3. the first whitespace-separated token.
 *
 * A leading `@` is accepted and dropped, so `/w @Vex` works exactly like the
 * `@Vex` mention syntax used to call bots in ordinary messages.
 */
function splitTargetArgs(
  rawArgs: string,
  knownNames: string[],
): { targetName: string; text: string } | null {
  const args = rawArgs.startsWith('@') ? rawArgs.slice(1).trimStart() : rawArgs;
  if (args.length === 0) return null;
  const quoted = /^"([^"]+)"\s*(.*)$/s.exec(args) ?? /^'([^']+)'\s*(.*)$/s.exec(args);
  if (quoted) {
    return { targetName: quoted[1]!.trim(), text: quoted[2]!.trim() };
  }

  const argsLower = args.toLowerCase();
  let match: { name: string; length: number } | null = null;
  for (const name of knownNames) {
    const nameLower = name.toLowerCase();
    if (!argsLower.startsWith(nameLower)) continue;
    const rest = args.slice(name.length);
    if (rest.length > 0 && !/^\s/.test(rest)) continue; // name must end on a word boundary
    if (!match || name.length > match.length) {
      match = { name, length: name.length };
    }
  }
  if (match) {
    return { targetName: match.name, text: args.slice(match.length).trim() };
  }

  const firstToken = /^(\S+)\s*(.*)$/s.exec(args);
  if (!firstToken) return null;
  return { targetName: firstToken[1]!, text: firstToken[2]!.trim() };
}

/**
 * Splits roll-command arguments into notation and label. The whole argument
 * string is tried first (so `/r 1d10 + 5` works); otherwise the first token
 * is the notation and the rest becomes the label (`/r 1d10+5 atak z bliska`).
 */
function parseRollArgs(visibility: 'public' | 'gm', args: string): ParsedChatInput {
  if (args.length === 0) return { kind: 'invalid-roll', reason: 'MISSING_NOTATION' };

  const whole = parseRollNotation(args);
  if (whole.ok) return { kind: 'roll', visibility, formula: whole.formula };

  const split = /^(\S+)\s*(.*)$/s.exec(args);
  const first = parseRollNotation(split?.[1] ?? '');
  if (!first.ok) return { kind: 'invalid-roll', reason: first.error };

  const label = (split?.[2] ?? '').trim();
  return { kind: 'roll', visibility, formula: first.formula, ...(label ? { label } : {}) };
}

/**
 * Parses raw chat input into an intention. Extensible: new commands get their
 * own alias list and branch here.
 *
 * `knownNames` (campaign roster plus the GM's bots) improves parsing of names
 * with spaces; the caller (server) remains authoritative for target resolution
 * and for who may be addressed at all.
 */
export function parseChatInput(raw: string, knownNames: string[] = []): ParsedChatInput {
  const input = raw.trim();
  if (input.length === 0) return { kind: 'empty' };

  // "//tekst" escapes the command prefix and sends "/tekst" as a message.
  if (input.startsWith('//')) return { kind: 'say', text: input.slice(1) };
  if (!input.startsWith('/')) return { kind: 'say', text: input };

  const parsed = /^\/(\S*)\s*(.*)$/s.exec(input);
  const command = (parsed?.[1] ?? '').toLowerCase();
  const args = (parsed?.[2] ?? '').trim();

  if (ROLL_ALIASES.includes(command) || GM_ROLL_ALIASES.includes(command)) {
    const visibility = GM_ROLL_ALIASES.includes(command) ? 'gm' : 'public';
    return parseRollArgs(visibility, args);
  }

  if (WHISPER_ALIASES.includes(command)) {
    if (args.length === 0) return { kind: 'invalid-whisper', reason: 'MISSING_TARGET' };
    const split = splitTargetArgs(args, knownNames);
    if (!split) return { kind: 'invalid-whisper', reason: 'MISSING_TARGET' };
    if (split.text.length === 0) return { kind: 'invalid-whisper', reason: 'MISSING_TEXT' };
    return { kind: 'whisper', targetName: split.targetName, text: split.text };
  }

  if (AS_BOT_ALIASES.includes(command)) {
    if (args.length === 0) return { kind: 'invalid-as-bot', reason: 'MISSING_TARGET' };
    const split = splitTargetArgs(args, knownNames);
    if (!split) return { kind: 'invalid-as-bot', reason: 'MISSING_TARGET' };
    if (split.text.length === 0) return { kind: 'invalid-as-bot', reason: 'MISSING_TEXT' };
    return { kind: 'as-bot', targetName: split.targetName, text: split.text };
  }

  if (RANDOM_TABLE_ALIASES.includes(command)) {
    if (args.length === 0) return { kind: 'invalid-rolltable', reason: 'MISSING_TARGET' };
    return { kind: 'rolltable', tableName: args };
  }

  return { kind: 'unknown-command', command };
}

/**
 * Cztery grupy, na jakie dzieli się feed czatu przy filtrowaniu (01.09.2026).
 *
 * Podział jest po **tym, po co się na wiersz patrzy**, a nie po `kind`: stół
 * czyta rozmowę, sprawdza rzut, rozlicza walkę albo zagląda w papiery. Dlatego
 * szept siedzi w jednej grupie z mową (to nadal rozmowa), a odmowa akcji
 * z obrażeniami (to nadal walka), choć w każdej z tych par `kind` są dwa.
 */
export type ChatCategory = 'talk' | 'dice' | 'combat' | 'table';

/** Grupa, do której należy wiersz danego rodzaju. */
export function chatCategoryOf(kind: ChatKind): ChatCategory {
  switch (kind) {
    // Pies „mówi” razem z resztą stołu (83c1): szczeknięcie to rozmowa.
    case 'say':
    case 'whisper':
    case 'animal':
      return 'talk';
    // `check` (etap 32) jest zapowiedzią rzutu i chowa się razem z rzutami:
    // grupa „Rzuty" gasi wtedy całą parę, a nie połowę z niej.
    // `request` (etap 40) siedzi tu razem z `check` świadomie: zgaszona grupa
    // „Rzuty" ma gasić **całą** zapowiedź rzutu, a nie jej połowę — inaczej
    // z feedu znikałoby wezwanie, a zostawała prośba, która je wywołała.
    case 'roll':
    case 'gmroll':
    case 'check':
    case 'request':
      return 'dice';
    case 'damage':
    case 'action':
    case 'gmaction':
      return 'combat';
    case 'proposal':
    case 'economy':
    case 'handout':
    case 'journal':
      return 'table';
    // Odpoczynek i zastrzyk to nie walka, choć zmieniają PW: patrzy się na nie
    // przy rozliczaniu przerwy między scenami, razem z papierami i pieniędzmi.
    // Skok zegara jest cezurą tej samej przerwy — „minęła noc" czyta się
    // dokładnie wtedy, co „Vex odzyskał 7 PW".
    case 'recovery':
    case 'gmrecovery':
    case 'time':
      return 'table';
    // Przekazanie i łup (38b) czyta się razem z pieniędzmi: to ta sama
    // rubryka „kto co ma", tyle że rzeczami zamiast eurodolcami.
    case 'inventory':
      return 'table';
    // Oględziny (41) idą tą samą rubryką: „kto co ma", tyle że o kimś obcym.
    // Nie do „Rzutów" — tam siedzi Test, który tę kartę wywołał, a zgaszona
    // grupa rzutów ma gasić kości, nie zabierać zdobytej wiedzy.
    case 'sighting':
      return 'table';
    // Prośba o operację (#41) to rozmowa o pieniądzach i chromie między dwojgiem
    // graczy — rubryka „kto co ma", jak przekazanie. Rzuty, które z niej wyjdą
    // (Test montażu, Człowieczeństwo), są zwykłymi kartami `roll`.
    case 'surgery':
      return 'table';
    // Zgłoszona karta (57c) to papiery gracza czekające na MG — ta sama rubryka.
    case 'cardsubmission':
      return 'table';
    // Losowanie z tabeli (34) NIE jest w grupie „Rzuty", choć pada w nim kość:
    // grupa dzieli wiersze po tym, po co się na nie patrzy, a na tę kartę
    // patrzy się po treść wiersza — „kogo spotykacie" — nie po liczbę.
    // Zgaszone „Rzuty" mają schować testy, a nie wyniki losowania fabularnego.
    case 'rolltable':
    case 'gmrolltable':
      return 'table';
    // Wyścig (72c) to Test przeciwstawny kierowców — rzut, nie przebieg walki;
    // zgaszone „Rzuty” chowają go razem z wezwaniami na kubek, które wystawił.
    case 'chaserace':
      return 'dice';
    // Plan rund (72f3) to reżyseria walki — przy „Walce”, obok tego, co z niej wyjdzie.
    case 'chaseplan':
      return 'combat';
  }
}

/**
 * Jak wiersz czatu dotyczy tego, kto na niego patrzy (etap 60a, zlecenie MG
 * z 24.10.2026: gracz ma **bez czytania nicków** znaleźć swoje rzuty, Testy
 * i rozmowy).
 *
 * - `mine` — to moje: moja wypowiedź, szept, rzut, akcja, przekazanie;
 * - `forMe` — to do mnie albo o mnie: szept do mnie, obrażenia mojej postaci,
 *   wezwanie do Testu, strzał w moją figurę, przekazanie na moją kartę;
 * - `awaitingMe` — `forMe`, które czeka na **moje** kliknięcie.
 *
 * Inne na każdym ekranie, więc liczy je klient, i to wyłącznie z pól, które
 * wiersz już niesie, porównanych z własnym id — z serwera nie wychodzi z tego
 * powodu nic nowego.
 */
export type ChatInvolvement = 'mine' | 'forMe' | 'awaitingMe';

const NO_TOKENS: ReadonlySet<string> = new Set();

/**
 * Wiersze, które MG pisze **sam od siebie** (decyzja MG z 24.10: podświetlenie
 * działa także u niego). Reszta wierszy z jego `authorId` to praca za stół:
 * NPC-e (`botId`, rzut z kartą NPC-a w `roll.actor`) i karty, które serwer
 * wystawia kontem MG (zegar, strefy, obrażenia, Sieć). Gdyby liczyły się jako
 * „moje”, u MG podświetliłby się cały czat i znak nie niósłby niczego.
 */
const GM_OWN_KINDS: ReadonlySet<ChatKind> = new Set<ChatKind>([
  'say',
  'whisper',
  'roll',
  'gmroll',
  'check',
  'handout',
  'journal',
  'rolltable',
  'gmrolltable',
]);

function gmWroteItself(message: ChatMessageView): boolean {
  if (message.botId || !GM_OWN_KINDS.has(message.kind)) return false;
  return message.roll?.actor === undefined;
}

/**
 * Kolor autora karty (etap 60c). Gracz ma swój zawsze — jego karty są jego
 * (rzut, akcja, zakup). MG dostaje bursztyn tylko na tym, co pisze sam
 * (`gmWroteItself`, ta sama granica co „moje” u MG): karta serwera i rzut
 * z karty NPC-a w kolorze MG pomalowałyby pół czatu. Linia NPC-a (`botId`) nie
 * ma koloru u nikogo — jej znakiem jest portret, a w barwie MG zlewałaby się
 * z jego własnymi wypowiedziami.
 */
export function chatAuthorColor(
  message: ChatMessageView,
  authorIsGm: boolean,
  colors: ReadonlyMap<string, PlayerColor>,
): ChatAuthorColor | undefined {
  if (message.botId) return undefined;
  if (authorIsGm) return gmWroteItself(message) ? GM_AUTHOR_COLOR : undefined;
  return colors.get(message.authorId);
}

/** Na moje kliknięcie czeka ten wiersz — nie na cudze i nie na „kogokolwiek”. */
function awaitsMe(
  message: ChatMessageView,
  userId: string,
  isGm: boolean,
  tokenIds: ReadonlySet<string>,
): boolean {
  const {
    check,
    request,
    proposal,
    inventory,
    surgery,
    cardSubmission,
    roll,
    chaseRace,
    chasePlan,
  } = message;
  switch (message.kind) {
    // Plan rund (72f3) czeka wyłącznie na MG — gracz tej karty nie dostaje.
    case 'chaseplan':
      return isGm && chasePlan !== undefined && chasePlanCardOpen(chasePlan);
    // Wyścig czeka na kubek kierowcy-gracza (wezwanie ma osobną kartę), a u MG
    // — na „Rzuć za gracza” albo „Pomiń Wyścig”.
    case 'chaserace':
      if (!chaseRace || chaseRace.status !== 'waiting') return false;
      return isGm || chaseRacePending(chaseRace).some((row) => row.ownerId === userId);
    // MG może rzucić za nieobecnego (`mayAnswerCheckCall`), ale wezwanie czeka
    // na wezwanego — u MG nie ma czego wskazywać.
    case 'check':
      return !isGm && check !== undefined && check.ownerId === userId && isCheckCallOpen(check);
    case 'request':
      return isGm && request !== undefined && isCheckRequestOpen(request);
    case 'cardsubmission':
      return isGm && cardSubmission !== undefined && isCardSubmissionOpen(cardSubmission);
    case 'proposal':
      return (
        proposal !== undefined &&
        proposal.resolution === undefined &&
        (proposal.controllerUserId === userId || (isGm && proposal.controllerUserId === null))
      );
    case 'inventory':
      return (
        inventory !== undefined && inventory.toOwnerId === userId && isInventoryMoveOpen(inventory)
      );
    case 'surgery':
      if (!surgery || surgery.resolution !== undefined) return false;
      // Wycena powyżej domyślnej wraca do pacjenta; do tego czasu czeka Medyk.
      return surgery.quote !== undefined
        ? surgery.patientOwnerId === userId
        : surgery.surgeonOwnerId === userId;
    case 'roll':
    case 'gmroll': {
      // Unik albo odskok mojej figury, na który czekają obrażenia — chyba że
      // rzuca go serwer sam (etap 63b).
      const autoEvasion = roll?.attack?.autoEvasion ?? [];
      if (
        roll?.attack?.evasionPending?.some(
          (tokenId) => tokenIds.has(tokenId) && !autoEvasion.includes(tokenId),
        )
      ) {
        return true;
      }
      const opposed = roll?.opposed;
      if (!opposed) return false;
      // „Broń się” — ten sam warunek, co przycisk na karcie (`OpposedRow`).
      const defends =
        opposed.defenderTokenId !== undefined &&
        tokenIds.has(opposed.defenderTokenId) &&
        opposed.answerLabel !== undefined &&
        !opposed.answered &&
        opposed.concede?.chosen === undefined;
      const concedes =
        opposed.concede !== undefined &&
        opposed.concede.chosen === undefined &&
        tokenIds.has(opposed.concede.loserTokenId);
      return defends || concedes;
    }
    default:
      return false;
  }
}

/** Wiersz mówi o mnie albo do mnie, choć napisał go ktoś inny. */
function concernsMe(
  message: ChatMessageView,
  userId: string,
  isGm: boolean,
  tokenIds: ReadonlySet<string>,
): boolean {
  // Szept, handout, prywatny zastrzyk, przelew — wszystko, co ma adresata.
  if (message.recipientId === userId) return true;
  const { damage, check, inventory, surgery, proposal, roll } = message;
  switch (message.kind) {
    case 'damage':
      return damage?.targetOwnerId === userId;
    case 'chaserace':
      return message.chaseRace?.rows.some((row) => row.ownerId === userId) === true;
    case 'check':
      return check?.ownerId === userId;
    case 'inventory':
      return inventory?.toOwnerId === userId;
    case 'surgery':
      return surgery?.patientOwnerId === userId || surgery?.surgeonOwnerId === userId;
    case 'proposal':
      return (
        proposal !== undefined &&
        (proposal.controllerUserId === userId || (isGm && proposal.controllerUserId === null))
      );
    // Prośba o Test i zgłoszona karta są pytaniem do MG także po rozstrzygnięciu.
    case 'request':
    case 'cardsubmission':
      return isGm;
    case 'roll':
    case 'gmroll': {
      const attack = roll?.attack;
      if (attack) {
        if (attack.targetTokenId !== undefined && tokenIds.has(attack.targetTokenId)) return true;
        // Gracz dostaje te listy przycięte do własnych figur (`redactChatMessage`).
        if (attack.area?.targets.some((target) => target.ownerId === userId)) return true;
        if (attack.forcedChecks?.some((forced) => forced.ownerId === userId)) return true;
      }
      const opposed = roll?.opposed;
      if (!opposed) return false;
      return (
        (opposed.defenderTokenId !== undefined && tokenIds.has(opposed.defenderTokenId)) ||
        (opposed.concede !== undefined && tokenIds.has(opposed.concede.loserTokenId))
      );
    }
    default:
      return false;
  }
}

/**
 * Stan wiersza względem patrzącego; `null` — nie dotyczy go wcale.
 *
 * `tokenIds` to figury, za które patrzący odpowiada (gracz: figury jego
 * i jego kart). U MG zostaje puste: figury MG to NPC-e, a strzał w NPC-a nie
 * jest sprawą „do MG” — tak samo jak wypowiedź NPC-a nie jest „jego”.
 *
 * Kolejność rozstrzyga remisy: to, co czeka na mnie, wygrywa ze wszystkim
 * (pacjent jest autorem prośby o operację, a wycena wraca do niego), a moje
 * wygrywa z „do mnie” (trafienie własnym granatem to nadal mój rzut).
 */
export function chatInvolvement(
  message: ChatMessageView,
  userId: string,
  isGm: boolean,
  tokenIds: ReadonlySet<string> = NO_TOKENS,
): ChatInvolvement | null {
  if (!userId) return null;
  if (awaitsMe(message, userId, isGm, tokenIds)) return 'awaitingMe';
  if (message.authorId === userId && (!isGm || gmWroteItself(message))) return 'mine';
  if (concernsMe(message, userId, isGm, tokenIds)) return 'forMe';
  return null;
}
