import type {
  BotActionProposal,
  CheckCallEntry,
  CheckRequestEntry,
  RecoveryLogEntry,
  ChatHistoryPage,
  ChatMessageBroadcast,
  ChatMessageView,
  CombatActionLogEntry,
  DamageLogEntry,
  EconomyLogEntry,
  HandoutLogEntry,
  InventoryMoveEntry,
  SurgeryRequestEntry,
  CardSubmissionEntry,
  SightingLogEntry,
  JournalLogEntry,
  RandomTableRollEntry,
  ChaseRaceLogEntry,
  AnimalLogEntry,
  ChasePlanLogEntry,
  TimeLogEntry,
  RollGesture,
  SessionUser,
} from '@vtt/shared';
import {
  CHAT_HISTORY_PAGE_SIZE,
  ROLE_GM,
  chatAuthorColor,
  isDiceSkinId,
  playerColors,
} from '@vtt/shared';
import type { ChatFigureStamp, RollResult } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { RealtimeDeps } from './registry.js';
import { campaignMemberSockets, campaignRoom, lobbyRoom } from './state.js';
import { deferView } from './presentation.js';
import { campaignGmUser } from './campaign-gm.js';

/**
 * Storage and delivery of chat messages, split out of `chat.ts` so the bot
 * runner can persist and emit lines without importing the command handlers
 * (which in turn have to call the runner — this is the same cycle break as
 * `character-io.ts` in stage 08).
 */

export interface RosterUser {
  id: string;
  name: string;
}

/**
 * Everyone who can be addressed by name in a campaign: its members plus its GM.
 * Also the list bot names must not collide with — two „Vex" at one table make
 * `/w Vex` ambiguous and let a bot steal lines meant for a player.
 *
 * Only **this** campaign's GM since stage 44b: every GM account registered
 * since 44a is called „MG", so the whole server's GMs made `/w MG` at table B
 * a whisper to the GM of table A.
 */
export async function getRoster(prisma: PrismaClient, campaignId: string): Promise<RosterUser[]> {
  const [members, gm] = await Promise.all([
    prisma.campaignMember.findMany({ where: { campaignId }, include: { user: true } }),
    campaignGmUser(prisma, campaignId),
  ]);
  const byId = new Map<string, RosterUser>();
  if (gm) byId.set(gm.id, { id: gm.id, name: gm.name });
  for (const member of members)
    byId.set(member.userId, { id: member.userId, name: member.user.name });
  return [...byId.values()];
}

/** Relations needed to render any message, including NPC lines spoken by bots. */
export const INCLUDE_CHAT_NAMES = {
  // `diceSkin` rides along so a roll card knows whose dice to tumble
  // (stage 27d): the skin belongs to the roller, not to the viewer.
  author: { select: { name: true, diceSkin: true, role: true } },
  recipient: { select: { name: true } },
  bot: { select: { name: true, portraitUrl: true } },
  recipientBot: { select: { name: true } },
  // Kolor autora (etap 60c) liczy się z całej kampanii — domyślny zależy od
  // kolejności dołączenia wszystkich graczy, nie tylko autora. Kilka wierszy na
  // kampanię, a Prisma dociąga je jednym zapytaniem na stronę historii.
  campaign: { select: { members: { select: { userId: true, color: true, joinedAt: true } } } },
} as const;

interface StoredMessage {
  id: number;
  kind: string;
  authorId: string;
  text: string;
  recipientId: string | null;
  payload: string | null;
  botId: string | null;
  recipientBotId: string | null;
  speakerName: string | null;
  figure: string | null;
  createdAt: Date;
  author: { name: string; diceSkin: string; role: string };
  recipient: { name: string } | null;
  bot: { name: string; portraitUrl: string | null } | null;
  recipientBot: { name: string } | null;
  campaign: { members: { userId: string; color: string | null; joinedAt: Date }[] };
}

export function toChatMessageView(message: StoredMessage): ChatMessageView {
  const view: ChatMessageView = {
    id: message.id,
    kind: message.kind as ChatMessageView['kind'],
    authorId: message.authorId,
    // The stored speaker name wins: it keeps the transcript honest after a bot
    // is renamed or deleted.
    authorName: message.speakerName ?? message.bot?.name ?? message.author.name,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
  if (message.botId) {
    view.botId = message.botId;
    view.portraitUrl = message.bot?.portraitUrl ?? null;
  } else if (message.speakerName && message.speakerName !== message.author.name) {
    // Gracz mówi postacią (#45) — kto siedzi za nią, czat podaje w podpowiedzi.
    view.accountName = message.author.name;
  }
  if (message.recipientId && message.recipient) {
    view.recipientId = message.recipientId;
    view.recipientName = message.recipient.name;
  } else if (message.recipientBotId) {
    view.recipientBotId = message.recipientBotId;
    view.recipientName = message.recipientBot?.name ?? '?';
  }
  if ((message.kind === 'roll' || message.kind === 'gmroll') && message.payload) {
    const roll = JSON.parse(message.payload) as RollResult;
    // Stamped on the way OUT, not stored with the roll: a player who changes
    // their dice today should see yesterday's history in the new ones, and
    // the payload stays a record of what was rolled, not of taste.
    if (isDiceSkinId(message.author.diceSkin)) roll.skin = message.author.diceSkin;
    view.roll = roll;
  } else if (message.kind === 'damage' && message.payload) {
    view.damage = JSON.parse(message.payload) as DamageLogEntry;
  } else if ((message.kind === 'action' || message.kind === 'gmaction') && message.payload) {
    view.action = JSON.parse(message.payload) as CombatActionLogEntry;
  } else if (message.kind === 'proposal' && message.payload) {
    view.proposal = JSON.parse(message.payload) as BotActionProposal;
  } else if (message.kind === 'economy' && message.payload) {
    view.economy = JSON.parse(message.payload) as EconomyLogEntry;
  } else if (message.kind === 'handout' && message.payload) {
    view.handout = JSON.parse(message.payload) as HandoutLogEntry;
  } else if (message.kind === 'journal' && message.payload) {
    view.journal = JSON.parse(message.payload) as JournalLogEntry;
  } else if (message.kind === 'check' && message.payload) {
    view.check = JSON.parse(message.payload) as CheckCallEntry;
  } else if (message.kind === 'request' && message.payload) {
    view.request = JSON.parse(message.payload) as CheckRequestEntry;
  } else if ((message.kind === 'recovery' || message.kind === 'gmrecovery') && message.payload) {
    view.recovery = JSON.parse(message.payload) as RecoveryLogEntry;
  } else if (message.kind === 'time' && message.payload) {
    view.time = JSON.parse(message.payload) as TimeLogEntry;
  } else if (message.kind === 'inventory' && message.payload) {
    view.inventory = JSON.parse(message.payload) as InventoryMoveEntry;
  } else if (message.kind === 'surgery' && message.payload) {
    view.surgery = JSON.parse(message.payload) as SurgeryRequestEntry;
  } else if (message.kind === 'cardsubmission' && message.payload) {
    view.cardSubmission = JSON.parse(message.payload) as CardSubmissionEntry;
  } else if (message.kind === 'sighting' && message.payload) {
    view.sighting = JSON.parse(message.payload) as SightingLogEntry;
  } else if ((message.kind === 'rolltable' || message.kind === 'gmrolltable') && message.payload) {
    const entry = JSON.parse(message.payload) as RandomTableRollEntry;
    // Skórka stemplowana na wyjściu, tak samo jak przy `roll` wyżej i z tego
    // samego powodu: kości należą do rzucającego, a nie do zapisanego wyniku.
    if (isDiceSkinId(message.author.diceSkin)) {
      for (const step of entry.steps ?? []) step.roll.skin = message.author.diceSkin;
    }
    view.rolltable = entry;
  } else if (message.kind === 'chaserace' && message.payload) {
    view.chaseRace = JSON.parse(message.payload) as ChaseRaceLogEntry;
  } else if (message.kind === 'chaseplan' && message.payload) {
    view.chasePlan = JSON.parse(message.payload) as ChasePlanLogEntry;
  } else if (message.kind === 'animal' && message.payload) {
    view.animal = JSON.parse(message.payload) as AnimalLogEntry;
  }
  // Etap 60c: ten sam kolor u każdego widza, więc wpisany tu, przed
  // przycięciem per widz — i w historii, i w każdym dostarczeniu.
  const color = chatAuthorColor(
    view,
    message.author.role === ROLE_GM,
    playerColors(message.campaign.members),
  );
  if (color) view.authorColor = color;
  if (message.figure) view.figure = JSON.parse(message.figure) as ChatFigureStamp;
  return view;
}

/**
 * Strips what this viewer may not see from a message.
 *
 * Two things, both of them the same rule tokens have followed since stage 05 —
 * what a player cannot see does not leave the server:
 *
 *  - the damage log's absolute HP (and the sheet link that would identify the
 *    target's card): the GM and the target's owner get the numbers, everyone
 *    else sees the hit itself — how much got through, what the armor did,
 *    whether the wound state changed;
 *  - the roster of an area attack (stage 16d). A grenade lobbed into a dark room
 *    reaches whoever is standing there, and listing them on the card would be a
 *    perfect scouting tool. Players read only their **own** figures off it; the
 *    covers stay, because a car is on everybody's screen already.
 */
export function redactChatMessage(message: ChatMessageView, user: SessionUser): ChatMessageView {
  let view = redactFigure(message, user);
  if (user.role === ROLE_GM) return view;

  // Wezwanie do Percepcji przy ukrytej strefie (58a, karty z 22–23.10 —
  // od 24.10 serwer rzuca w ukryciu i takich wezwań nie wystawia) niesie jej
  // adres; gracz nie dostaje numeru strefy ani id figury, których nie ma.
  const call = view.check;
  if (call && ('hiddenZoneId' in call.system || 'hiddenTokenId' in call.system)) {
    const {
      hiddenZoneId: _zone,
      hiddenTokenId: _hidden,
      noticeTokenId: _token,
      ...system
    } = call.system;
    view = { ...view, check: { ...call, system } };
  }

  const area = view.roll?.attack?.area;
  if (area) {
    const visible = area.targets.filter(
      (target) => target.coverId !== undefined || target.ownerId === user.id,
    );
    // `ownOnly` idzie zawsze, a nie tylko po obcięciu — inaczej sam znacznik
    // mówiłby „stał tam ktoś jeszcze”. Werdykt stożka liczy się z pełnej listy
    // (12.12: gracz czytał „Pudło” i „W stożku nikogo nie było” po trafieniu).
    const trimmed = {
      ...area,
      targets: visible,
      ownOnly: true as const,
      ...(area.shape === 'cone' ? { struck: area.targets.some((target) => !target.spared) } : {}),
    };
    view = {
      ...view,
      roll: { ...view.roll!, attack: { ...view.roll!.attack!, area: trimmed } },
    };
  }

  // The same rule for the checks a volley or a gas round forced (stage 16h).
  // These rows name figures too — „Ganger — 12 m · SW+Koncentracja …" — and
  // suppressive fire had been broadcasting them to the whole table since stage
  // 16, hidden tokens and unrevealed fog included.
  const checks = view.roll?.attack?.forcedChecks;
  if (checks) {
    const visible = checks.filter((check) => check.ownerId === user.id);
    if (visible.length !== checks.length) {
      // An emptied list is dropped rather than sent as `[]`, and the difference
      // is a sentence: the card reads „nikt nie stał w zasięgu" off an empty
      // array, which would be a lie told to the player whose figures simply are
      // not on the list. No field at all means „nothing here for you".
      const { forcedChecks: _hidden, ...rest } = view.roll!.attack!;
      view = {
        ...view,
        roll: {
          ...view.roll!,
          attack: visible.length > 0 ? { ...rest, forcedChecks: visible } : rest,
        },
      };
    }
  }

  // Karta przekazania mówi nazwami; id kart (Paser w handlu, ciało przy łupie)
  // gracz poznawać nie ma (#40). Klient ich nie czyta, więc zdejmujemy oba —
  // bez rozróżniania, czyja karta, bo to i tak wiedza dostępna graczowi inaczej.
  const inventory = view.inventory;
  if (inventory) {
    const { fromCharacterId: _from, toCharacterId: _to, ...named } = inventory;
    view = { ...view, inventory: named };
  }

  // Wyścig (72c): wynik kierowcy-NPC-a jest jawny, ale z czego się składa —
  // REF i Umiejętność z jego karty — wie tylko MG. Kości i rozbicie gracz
  // dostaje tylko przy kierowcach-graczach.
  const race = view.chaseRace;
  if (race && race.rows.some((row) => row.ownerId === null && (row.dice || row.breakdown))) {
    const rows = race.rows.map((row) => {
      if (row.ownerId !== null) return row;
      const { dice: _dice, breakdown: _breakdown, ...bare } = row;
      return bare;
    });
    view = { ...view, chaseRace: { ...race, rows } };
  }

  const damage = view.damage;
  if (!damage) return view;
  if (damage.targetOwnerId && damage.targetOwnerId === user.id) return view;
  const { hp: _hp, characterId: _characterId, targetOwnerId: _owner, ...visible } = damage;
  return { ...view, damage: visible };
}

/**
 * Etap 89: kto nie miał figury na mapie w chwili wpisu, dostaje sylwetkę —
 * razem z portretem bota i psa, bo to ten sam wygląd inną drogą. Sama lista
 * widzących nie wychodzi do nikogo, także do MG.
 */
function redactFigure(message: ChatMessageView, user: SessionUser): ChatMessageView {
  if (!message.figure?.seenBy) return message;
  const { seenBy, ...figure } = message.figure;
  if (user.role === ROLE_GM || seenBy.includes(user.id)) return { ...message, figure };
  return {
    ...message,
    figure: { imageUrl: null, glyph: null, concealed: true },
    ...(message.portraitUrl ? { portraitUrl: null } : {}),
    ...(message.animal ? { animal: { ...message.animal, portraitUrl: null } } : {}),
  };
}

/**
 * Visibility filter applied in the query — invisible messages (foreign
 * whispers, foreign GM rolls for players) never leave the DB layer.
 *
 * The one asymmetry: whispers with a bot on either side are visible to the GM,
 * because the GM runs the bots. Player↔player whispers stay private even from
 * the GM, exactly as in stage 03.
 */
export function visibleTo(user: SessionUser) {
  if (user.role === ROLE_GM) {
    return {
      OR: [
        // `proposal` (stage 20a) is on the GM's list for the same reason bot
        // whispers are: the GM runs the bots, so every intention of theirs is
        // theirs to answer — including one authored under another GM account.
        // `economy` (stage 23b) is here for the mirror-image reason: the wallet
        // cards are private, but the GM audits every one of them, including a
        // purchase a player made without asking. `handout` (stage 24a) follows
        // the same rule: the GM hands the material out, so every copy of the
        // line is theirs to see, one per recipient. `journal` (stage 24b) needs
        // no such reasoning on either list: a chronicle entry is opened to the
        // whole table at once, so its line is public and carries no addressee.
        {
          kind: {
            in: [
              'say',
              'roll',
              'gmroll',
              'damage',
              'action',
              'gmaction',
              'proposal',
              'economy',
              'handout',
              'journal',
              // `check` (etap 32) trafia tu z powodu, dla którego jest tu
              // `proposal`: wezwanie do Testu wystawia MG, więc każde jest jego
              // sprawą — także wystawione z drugiego konta MG.
              'check',
              // `request` (etap 40) jest tu z tego samego powodu, tylko
              // z drugiej strony: prośba o Test jest adresowana **do MG**, więc
              // widzi ją każde konto MG, także to, które przy niej nie siedziało.
              // Na liście gracza (niżej) `request` być NIE MOŻE — gracz widzi
              // swoją przez klauzulę `authorId`, a wpis na białej liście
              // pokazałby mu prośby wszystkich pozostałych.
              'request',
              // `time` (etap 37) i `recovery` (30b) są **publiczne** i są tu
              // z tego samego powodu, co niżej u gracza. Bez tych dwóch wierszy
              // MG widział wyłącznie **własne** karty (przez `authorId`):
              // dzień odpoczynku rozliczony przez gracza znikał mu przy
              // pierwszym przeładowaniu, choć to on prowadzi tę przerwę.
              'time',
              'recovery',
              // `gmrecovery` (59b) wzorem `inventory`: karta narkotyku jest
              // prywatna, ale MG prowadzi stół i ma wiedzieć, kto jest na czym.
              'gmrecovery',
              // `inventory` (38b) jest tu z powodu, dla którego jest `economy`:
              // karta przekazania jest prywatna, ale MG rozlicza każde
              // przeniesienie — także takie, które gracze zrobili między sobą,
              // nie pytając. Bez tego wiersza MG widział wyłącznie własne.
              'inventory',
              // `sighting` (41) jest tu z powodu, dla którego jest `inventory`:
              // karta oględzin jest prywatna (widzi ją ten, kto patrzył), ale MG
              // ma wiedzieć, co gracze zdążyli o kimś wypatrzeć — inaczej
              // prowadziłby scenę, nie wiedząc, co druga strona już wie.
              'sighting',
              // `surgery` (#41) jest tu z powodu, dla którego jest `inventory`:
              // prośba o operację to rozmowa dwojga graczy, ale MG może
              // odpowiedzieć za każdą ze stron — musi ją więc widzieć po
              // przeładowaniu. Gracze widzą ją przez `authorId`/`recipientId`.
              'surgery',
              // Zgłoszona karta gracza (57c) czeka na decyzję MG — każdego MG
              // kampanii, nie tylko autora. Gracz widzi ją przez `authorId`.
              'cardsubmission',
              // Tabele losowe (34): `rolltable` jest publiczny i jest tu z tego
              // samego powodu, co `time` — bez wiersza MG widziałby wyłącznie
              // własne karty. `gmrolltable` jest tu wzorem `proposal`: cicha
              // karta należy do stołu MG, także wystawiona z drugiego konta MG.
              'rolltable',
              'gmrolltable',
              // Wyścig rundy pościgu (72c) jest jawny — z powodu, dla którego
              // jest tu `time`: bez wpisu MG widziałby tylko własne karty.
              'chaserace',
              // Plan rund (72f3) jest tylko dla MG — wzorem `gmrolltable`: należy
              // do stołu MG, a graczom (gałąź niżej) nie wchodzi nigdy.
              'chaseplan',
              // Głos psa (83c1) jest jawny jak `say` — w obu gałęziach.
              'animal',
            ],
          },
        },
        { authorId: user.id },
        { recipientId: user.id },
        { botId: { not: null } },
        { recipientBotId: { not: null } },
      ],
    };
  }
  // `gmaction` (a refused action) is deliberately absent: a player sees only
  // their own, through the `authorId` clause below.
  //
  // `time` (etap 37) i `recovery` (30b) są na tej liście, bo obie karty **są**
  // sprawą całego stołu — „minęła noc" to cezura sceny, a to, że ktoś przespał
  // dobę albo dostał zastrzyk, dzieje się przy wszystkich (tak mówi wprost
  // dokumentacja `RecoveryLogEntry` od 30b). Bez tych wpisów obie docierały do
  // stołu wyłącznie rozgłoszeniem na żywo i znikały przy pierwszym
  // przeładowaniu; widział je tylko ich autor.
  return {
    OR: [
      // `rolltable` (34) jest na tej liście, a `gmrolltable` NIE i to jest cała
      // różnica między nimi: cicha karta losowania nie ma prawa wejść graczowi
      // do historii nawet wtedy, gdy MG pokaże stołowi ten sam wynik osobnym
      // wierszem.
      //
      // `prep: false` (etap 44c): wiersz napisany bez trwającej sesji to
      // przygotowanie MG — rzut próbny, rozmowa z botem, „minęła noc” przy
      // przesuwaniu zegara. Gracz go nie dostaje nigdy, także po starcie
      // następnej sesji; zostają mu wyłącznie własne i adresowane do niego
      // (dwie klauzule niżej).
      {
        prep: false,
        kind: {
          in: [
            'say',
            'roll',
            'damage',
            'action',
            'journal',
            'time',
            'recovery',
            'rolltable',
            // Wyścig (72c): zryw i tak widać na mapie, a gracz ma wiedzieć, z kim przegrał.
            'chaserace',
            // Głos psa (83c1): szczekanie słychać, nawet gdy psa nie widać.
            'animal',
          ],
        },
      },
      { authorId: user.id },
      { recipientId: user.id },
    ],
  };
}

/**
 * Fetches a page of chat history visible to the user, ascending by id.
 * `beforeId` (exclusive) paginates backwards; omit it for the latest page.
 */
export async function fetchHistoryPage(
  prisma: PrismaClient,
  campaignId: string,
  user: SessionUser,
  beforeId?: number,
  limit = CHAT_HISTORY_PAGE_SIZE,
): Promise<ChatHistoryPage> {
  const rows = await prisma.chatMessage.findMany({
    where: {
      campaignId,
      ...(beforeId !== undefined ? { id: { lt: beforeId } } : {}),
      ...visibleTo(user),
    },
    include: INCLUDE_CHAT_NAMES,
    orderBy: { id: 'desc' },
    take: limit + 1,
  });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  return {
    messages: page.map((row) => redactChatMessage(toChatMessageView(row), user)),
    hasMore,
  };
}

export interface NewChatMessage {
  campaignId: string;
  authorId: string;
  kind: ChatMessageView['kind'];
  text: string;
  recipientId?: string | null;
  payload?: string | null;
  /** Bot that spoke the line (generated or typed by the GM with `/jako`). */
  botId?: string | null;
  recipientBotId?: string | null;
  speakerName?: string | null;
  /** Scene the line belongs to — the bots' short-term memory is per scene. */
  sceneId?: string | null;
  /** Avatar wiersza (etap 89) — wartość z `chatFigure`. */
  figure?: string | null;
  /**
   * Set only to override the `db.ts` default (no session ⇒ the GM's private
   * preparation): a player talking in the waiting room is not preparation.
   */
  prep?: boolean;
}

/** Persists one message and returns it in client shape. */
export async function insertChatMessage(
  prisma: PrismaClient,
  message: NewChatMessage,
): Promise<ChatMessageView> {
  const stored = await prisma.chatMessage.create({
    data: message,
    include: INCLUDE_CHAT_NAMES,
  });
  return toChatMessageView(stored);
}

/**
 * Room-wide broadcast — carries a seq, so clients can detect a missed event.
 *
 * `lobby` (10.10): the line is also for the players between sessions — a
 * player's `say` written in the waiting room (`persistAndEmitSay`), so the crew
 * can talk with each other and with the GM. Everything else of the table —
 * the GM's preparation included — stays at the table.
 */
export function broadcastChatMessage(
  deps: RealtimeDeps,
  campaignId: string,
  message: ChatMessageView,
  lobby = false,
): void {
  if (
    !message.roll &&
    !message.rolltable &&
    deferView(deps, (ready) => broadcastChatMessage(ready, campaignId, message, lobby))
  )
    return;
  const room = campaignRoom(campaignId);
  emitPerViewer(deps, room, message, deps.seqs.next(room));
  if (lobby) {
    // Bez `seq`, jak każde dostarczenie poza stołem.
    emitPerViewer(deps, lobbyRoom(campaignId), message);
  } else {
    void deliverToLobbyParties(deps, campaignId, message, 'chat:message');
  }
}

/**
 * Jeden wiersz do pokoju. Figura, której ktoś nie widzi (etap 89), wymaga kopii
 * dla każdego widza — z lokalnej listy gniazd, synchronicznie, bo czekanie na
 * `fetchSockets` przepuściłoby przed ten wiersz zdarzenie o wyższym `seq`.
 */
function emitPerViewer(
  deps: RealtimeDeps,
  room: string,
  message: ChatMessageView,
  seq?: number,
): void {
  const head = seq === undefined ? {} : { seq };
  if (!message.figure?.seenBy) {
    deps.io.to(room).emit('chat:message', { ...head, message } as ChatMessageBroadcast);
    return;
  }
  for (const id of deps.io.sockets.adapter.rooms.get(room) ?? []) {
    const socket = deps.io.sockets.sockets.get(id);
    if (!socket) continue;
    const viewer = (socket.data as { user: SessionUser }).user;
    socket.emit('chat:message', {
      ...head,
      message: redactChatMessage(message, viewer),
    } as ChatMessageBroadcast);
  }
}

/**
 * Etap 44c: rozgłoszenie wiersza idzie do stołu, a gracz między sesjami przy
 * nim nie siedzi. Własny wiersz (rzut kreatora, karta zakupu) i adresowany do
 * niego dostaje jednak na żywo, jak w historii (`visibleTo`) — inaczej kubek
 * kreatora nie zobaczyłby swoich kości. Bez `seq`: gracz poza stołem nie
 * śledzi numeracji pokoju, do którego nie należy.
 */
async function deliverToLobbyParties(
  deps: RealtimeDeps,
  campaignId: string,
  message: ChatMessageView,
  event: 'chat:message' | 'chat:update',
): Promise<void> {
  const parties = new Set([message.authorId, message.recipientId].filter(Boolean));
  if (parties.size === 0) return;
  const sockets = await deps.io.in(lobbyRoom(campaignId)).fetchSockets();
  for (const socket of sockets) {
    const socketUser = (socket.data as { user: SessionUser }).user;
    if (!parties.has(socketUser.id)) continue;
    const payload: ChatMessageBroadcast = { message: redactChatMessage(message, socketUser) };
    socket.emit(event, payload);
  }
}

/**
 * Targeted delivery (the whisper pattern): only the listed users — and the GM
 * when `includeGm` — receive the message, so it never reaches other clients,
 * not even in network payloads. No seq: it is not a room-wide broadcast, so it
 * must not create seq gaps.
 */
export async function deliverChatMessageTo(
  deps: RealtimeDeps,
  campaignId: string,
  message: ChatMessageView,
  userIds: (string | null | undefined)[],
  includeGm = false,
  event: 'chat:message' | 'chat:update' = 'chat:message',
): Promise<void> {
  if (
    (event === 'chat:update' || (!message.roll && !message.rolltable)) &&
    deferView(deps, (ready) =>
      deliverChatMessageTo(ready, campaignId, message, userIds, includeGm, event),
    )
  )
    return;
  const targets = new Set(userIds.filter((id): id is string => typeof id === 'string'));
  // Także gracze między sesjami (44c): wiersz jest adresowany do nich z imienia.
  const sockets = await campaignMemberSockets(deps.io, campaignId);
  for (const socket of sockets) {
    const socketUser = (socket.data as { user: SessionUser }).user;
    if (targets.has(socketUser.id) || (includeGm && socketUser.role === ROLE_GM)) {
      // Przycięte per widz jak w historii (`fetchHistoryPage`): do 30.09 wersja
      // na żywo niosła graczowi to, co historia mu zdejmowała (#40).
      const payload: ChatMessageBroadcast = { message: redactChatMessage(message, socketUser) };
      socket.emit(event, payload);
    }
  }
}

/**
 * Room-wide delivery where each viewer gets their own cut of the message
 * (stage 15: the damage log's HP). One seq is drawn for the room and sent to
 * every socket in it, so the sequence stays gapless for everyone — this is a
 * broadcast, only redacted per recipient.
 */
export async function broadcastRedactedChatMessage(
  deps: RealtimeDeps,
  campaignId: string,
  message: ChatMessageView,
  event: 'chat:message' | 'chat:update' = 'chat:message',
  /** A roll thrown in place for the table to tumble (`ChatMessageBroadcast.dice`). */
  dice?: RollResult,
): Promise<void> {
  if (
    (event === 'chat:update' || (!message.roll && !message.rolltable)) &&
    deferView(deps, (ready) =>
      broadcastRedactedChatMessage(ready, campaignId, message, event, dice),
    )
  )
    return;
  const room = campaignRoom(campaignId);
  const seq = deps.seqs.next(room);
  const sockets = await deps.io.in(room).fetchSockets();
  for (const socket of sockets) {
    const socketUser = (socket.data as { user: SessionUser }).user;
    const payload: ChatMessageBroadcast = {
      seq,
      message: redactChatMessage(message, socketUser),
      ...(dice ? { dice } : {}),
    };
    socket.emit(event, payload);
  }
  await deliverToLobbyParties(deps, campaignId, message, event);
}

/**
 * The dice of a roll that rewrites a card in place (a dodge, a smart round's
 * second go, the defender's answer to a Pochwycenie or Konfrontacja) dressed
 * for the table to tumble (17.10): the card itself only changes its verdict,
 * so these ride the `chat:update` as `dice`.
 */
export function inPlaceDice(
  rolled: RollResult,
  title: string,
  actor: string,
  user: SessionUser,
  gesture: RollGesture | undefined,
): RollResult {
  return {
    ...rolled,
    title,
    actor,
    skin: user.diceSkin,
    ...(gesture && gesture.strength > 0 ? { tossStrength: gesture.strength } : {}),
    ...(gesture?.toss ? { toss: gesture.toss } : {}),
  };
}

/**
 * Delivers a stored roll message. Public rolls broadcast to the campaign room
 * with a seq; GM rolls go targeted to the author's and GMs' sockets only.
 * Shared with sheet rolls (`character:roll`).
 */
export async function deliverRollMessage(
  deps: RealtimeDeps,
  campaignId: string,
  authorId: string,
  message: ChatMessageView,
): Promise<void> {
  if (message.kind !== 'gmroll') {
    // Redacted rather than broadcast raw since stage 16d: an area attack's card
    // carries a list of everyone it reached, and that list is not public.
    await broadcastRedactedChatMessage(deps, campaignId, message);
    return;
  }
  await deliverChatMessageTo(deps, campaignId, message, [authorId], true);
}
