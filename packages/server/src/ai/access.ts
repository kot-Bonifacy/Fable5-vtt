import type {
  AiAccessReason,
  AiSessionChoice,
  AiSharingHours,
  AiStatus,
  RulesIndexStatus,
} from '@vtt/shared';
import {
  aiAccessReasonText,
  emptyRulesIndexStatus,
  isAiSessionChoice,
  journalCollection,
  knowledgeCollection,
  publicAiStatus,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type {
  AiChatRequest,
  AiGateway,
  AiStreamEvent,
  RagCollectionStats,
  RagDocumentInput,
  RagResult,
  RagSearchFilter,
  RulesSearchResult,
} from './gateway.js';

/**
 * AI właściciela (etap 44d): kto i kiedy może pytać gateway.
 *
 * Gateway stoi na PC właściciela serwera i obsługuje jedną kampanię naraz.
 * **Prawo do AI** ma kampania z konta MG właściciela (zawsze) albo kampania MG,
 * który ma zgodę właściciela (`User.aiAccess`), póki trwa „Udostępniam AI”
 * (2–24 h od włączenia, decyzja MG z 29.10 — wcześniej obecność właściciela
 * z 2 min karencji gasiła AI zaraz po zamknięciu karty). **Dzierżawę** trzyma jedna
 * trwająca sesja: pierwsza uprawniona, aż do końca albo utraty prawa; potem
 * następna. Kampania w przygotowaniu (bez sesji) dostaje pojedyncze żądania
 * tylko wtedy, gdy AI nikt nie trzyma (decyzja MG z 04.10).
 *
 * **Wybór administratora na jedną sesję** (etap 90, `Campaign.aiSession`)
 * stoi ponad tym wszystkim: `on` daje prawo bez zgody i bez przełącznika,
 * `off` zabiera je także kampanii właściciela. Trwa do końca sesji, a leży
 * w bazie, więc restart w połowie gry go nie gubi.
 *
 * Przełącznik i dzierżawa są w pamięci procesu: restart zaczyna od
 * „nie udostępniam”.
 *
 * Każde żądanie do gatewaya idzie przez `forCampaign(id)` — kod gry nie ma
 * dostępu do `AiGateway` inaczej niż przez tę bramę.
 */

/** Kampania w pamięci bramy — przeładowana przez `refresh()`. */
export interface AiCampaignEntry {
  id: string;
  name: string;
  gmLogin: string;
  /** Kampania z konta MG właściciela: AI bez zgody, przełącznika i obecności. */
  ownerCampaign: boolean;
  /** MG kampanii ma zgodę właściciela (i nie jest zablokowany). */
  granted: boolean;
  /** Start trwającej sesji (ms) albo null — przygotowanie. */
  sessionStartedAt: number | null;
  /** Wybór administratora dla trwającej sesji; null — brak albo nie ma sesji. */
  sessionAi: AiSessionChoice | null;
}

export interface AiAccessOptions {
  /** Własny limit generacji, gdy wołający nie podał sygnału (`AI_TIMEOUT`, #46). */
  requestTimeoutMs: number;
}

/** Warunki prawa do AI poza dzierżawą; null — kampania ma prawo. */
export function aiEntitlement(
  entry: AiCampaignEntry,
  state: { sharing: boolean },
): Exclude<AiAccessReason, 'offline' | 'busy'> | null {
  if (entry.sessionAi === 'off') return 'session-off';
  if (entry.sessionAi === 'on') return null;
  if (entry.ownerCampaign) return null;
  if (!entry.granted) return 'no-consent';
  if (!state.sharing) return 'sharing-off';
  return null;
}

/**
 * Kto trzyma AI po zmianie: obecny posiadacz, dopóki jego sesja trwa i ma
 * prawo; inaczej najwcześniej rozpoczęta uprawniona sesja (decyzja MG 11).
 * Sesja, której administrator włączył AI wprost (etap 90), idzie przed resztą.
 */
export function pickLeaseHolder(
  entries: Iterable<AiCampaignEntry>,
  current: string | null,
  entitled: (entry: AiCampaignEntry) => boolean,
): string | null {
  const running = [...entries]
    .filter((entry) => entry.sessionStartedAt !== null && entitled(entry))
    .sort(
      (a, b) =>
        Number(b.sessionAi === 'on') - Number(a.sessionAi === 'on') ||
        a.sessionStartedAt! - b.sessionStartedAt! ||
        a.id.localeCompare(b.id),
    );
  if (current && running.some((entry) => entry.id === current)) return current;
  return running[0]?.id ?? null;
}

/** Kto ogląda status — od tego zależy, ile się dowie. */
export interface AiStatusViewer {
  gm: boolean;
  owner: boolean;
}

export class AiAccess {
  private campaigns = new Map<string, AiCampaignEntry>();
  private sharing: { until: number; hours: AiSharingHours } | null = null;
  private sharingTimer: NodeJS.Timeout | null = null;
  private holder: string | null = null;
  private readonly streams = new Map<string, Set<AbortController>>();
  private readonly listeners = new Set<() => void>();
  private chain: Promise<void> = Promise.resolve();
  /** Nieznane id już raz zgłoszone do przeładowania — bez pętli odświeżeń. */
  private readonly missing = new Set<string>();

  constructor(
    private readonly prisma: PrismaClient,
    readonly gateway: AiGateway,
    private readonly options: AiAccessOptions,
  ) {}

  /* ---------------------------- stan ---------------------------- */

  /** Przeładowuje kampanie z bazy (sesje, zgody, właściciele) i liczy dzierżawę od nowa. */
  refresh(): Promise<void> {
    this.chain = this.chain
      .then(() => this.load())
      .catch(() => undefined)
      .then(() => this.recompute());
    return this.chain;
  }

  private async load(): Promise<void> {
    const rows = await this.prisma.campaign.findMany({
      select: {
        id: true,
        name: true,
        sessionStartedAt: true,
        aiSession: true,
        gm: { select: { login: true, name: true, owner: true, aiAccess: true, blockedAt: true } },
      },
    });
    const next = new Map<string, AiCampaignEntry>();
    for (const row of rows) {
      next.set(row.id, {
        id: row.id,
        name: row.name,
        gmLogin: row.gm?.login ?? row.gm?.name ?? '',
        ownerCampaign: row.gm?.owner === true,
        granted: row.gm?.aiAccess === 'granted' && row.gm.blockedAt === null,
        sessionStartedAt: row.sessionStartedAt?.getTime() ?? null,
        // Zablokowany MG nie dostaje AI żadną drogą.
        sessionAi:
          row.sessionStartedAt && isAiSessionChoice(row.aiSession) && !row.gm?.blockedAt
            ? row.aiSession
            : null,
      });
    }
    this.campaigns = next;
    this.missing.clear();
  }

  sharingOn(): boolean {
    return this.sharing !== null;
  }

  /** Do kiedy (ms) i na ile godzin włączono „Udostępniam AI”; null — wyłączone. */
  sharingWindow(): { until: number; hours: AiSharingHours } | null {
    return this.sharing;
  }

  leaseHolder(): AiCampaignEntry | null {
    return this.holder ? (this.campaigns.get(this.holder) ?? null) : null;
  }

  /** Czy kampania może teraz pytać AI; null — może, inaczej powód (bez stanu gatewaya). */
  verdict(campaignId: string): Exclude<AiAccessReason, 'offline'> | null {
    const entry = this.campaigns.get(campaignId);
    if (!entry) {
      // Kampania założona po ostatnim przeładowaniu — odmowa teraz, prawda za chwilę.
      if (!this.missing.has(campaignId)) {
        this.missing.add(campaignId);
        void this.refresh();
      }
      return 'no-consent';
    }
    const denied = aiEntitlement(entry, { sharing: this.sharingOn() });
    if (denied) return denied;
    if (entry.sessionStartedAt !== null) return this.holder === entry.id ? null : 'busy';
    return this.holder === null ? null : 'busy';
  }

  /** Status AI dla gniazda kampanii — `available` już po bramie, powód tylko dla MG. */
  statusFor(campaignId: string | null, viewer: AiStatusViewer): AiStatus {
    const base = this.gateway.getStatus();
    if (!campaignId) return viewer.gm ? base : publicAiStatus(base);
    const reason: AiAccessReason | null = base.available ? this.verdict(campaignId) : 'offline';
    const available = reason === null;
    if (!viewer.gm) return { ...publicAiStatus(base), available };
    const entry = this.campaigns.get(campaignId);
    // Diagnostyka PC właściciela (model, VRAM, błędy) — dla właściciela i MG ze zgodą.
    const diagnostics =
      viewer.owner ||
      entry?.ownerCampaign === true ||
      entry?.granted === true ||
      entry?.sessionAi === 'on';
    return { ...(diagnostics ? base : publicAiStatus(base)), available, reason };
  }

  /* -------------------------- zmiany ---------------------------- */

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * „Udostępniam AI” na `hours` godzin od teraz (ponowne włączenie liczy od
   * nowa) albo wyłączenie (null). Po terminie AI gaśnie od razu, także
   * w trakcie sesji — jak wyłączenie ręką.
   */
  setSharing(hours: AiSharingHours | null): void {
    if (this.sharingTimer) clearTimeout(this.sharingTimer);
    this.sharingTimer = null;
    this.sharing = null;
    if (hours !== null) {
      const ms = hours * 3_600_000;
      this.sharing = { until: Date.now() + ms, hours };
      this.sharingTimer = setTimeout(() => this.setSharing(null), ms);
      this.sharingTimer.unref?.();
    }
    this.recompute();
  }

  /**
   * „Włącz AI” przy sesji (etap 90; do 90 „Przejmij AI”, tylko dla sesji konta
   * MG właściciela): AI przechodzi do tej kampanii od razu, także od innej
   * sesji. Prawa tamtej nie zabiera — dostanie AI z powrotem, gdy ta się
   * skończy. Prawo musi już być w bazie (`Campaign.aiSession`).
   */
  async handOver(campaignId: string): Promise<void> {
    this.chain = this.chain
      .then(() => this.load())
      .catch(() => undefined)
      .then(() => {
        this.holder = campaignId;
        this.recompute();
      });
    return this.chain;
  }

  private recompute(): void {
    const state = { sharing: this.sharingOn() };
    this.holder = pickLeaseHolder(
      this.campaigns.values(),
      this.holder,
      (entry) => aiEntitlement(entry, state) === null,
    );
    // Odebranie AI w trakcie strumienia kończy się jak pad gatewaya: wołający
    // dostaje zdarzenie błędu, tura bota wraca do MG, stół gra dalej.
    for (const [campaignId, controllers] of this.streams) {
      const reason = this.verdict(campaignId);
      if (!reason) continue;
      for (const controller of controllers) controller.abort(reason);
    }
    for (const listener of this.listeners) listener();
  }

  stop(): void {
    if (this.sharingTimer) clearTimeout(this.sharingTimer);
    this.sharingTimer = null;
    this.listeners.clear();
  }

  /* --------------------------- brama ---------------------------- */

  forCampaign(campaignId: string): CampaignAi {
    return new CampaignAi(this, campaignId);
  }

  /** @internal Rejestr strumieni kampanii — do przerwania po utracie prawa. */
  trackStream(campaignId: string, controller: AbortController): () => void {
    let set = this.streams.get(campaignId);
    if (!set) {
      set = new Set();
      this.streams.set(campaignId, set);
    }
    set.add(controller);
    return () => {
      set.delete(controller);
      if (set.size === 0) this.streams.delete(campaignId);
    };
  }

  /** @internal */
  get requestTimeoutMs(): number {
    return this.options.requestTimeoutMs;
  }
}

/** Odmowa RAG-u bramą — ten sam kształt co porażka gatewaya. */
function deniedRag(reason: AiAccessReason): {
  ok: false;
  error: { code: 'AI_UNAVAILABLE'; detail: string };
} {
  return { ok: false, error: { code: 'AI_UNAVAILABLE', detail: aiAccessReasonText(reason) } };
}

/**
 * Brama AI jednej kampanii — to samo API co `AiGateway`, ale każde żądanie
 * najpierw sprawdza prawo kampanii i dzierżawę. Odmowa nie wychodzi do
 * gatewaya wcale i wraca tym samym kształtem, co jego porażka
 * (`AI_UNAVAILABLE` z powodem po polsku).
 */
export class CampaignAi {
  constructor(
    private readonly access: AiAccess,
    readonly campaignId: string,
  ) {}

  /** Powód odmowy albo null (bez stanu gatewaya — ten mówi `getStatus`). */
  denial(): AiAccessReason | null {
    return this.access.verdict(this.campaignId);
  }

  /** Status po bramie, w widoku MG — serwer czyta z niego `available` i `contextSize`. */
  getStatus(): AiStatus {
    return this.access.statusFor(this.campaignId, { gm: true, owner: true });
  }

  /**
   * Kolekcja RAG-u tej kampanii albo wspólny podręcznik — nic innego. Druga
   * zapora obok nazw liczonych z `campaignId` w kodzie gry: zapytanie jednej
   * kampanii nie przeczyta cudzej pamięci ani bazy wiedzy.
   */
  private ownCollection(collection: string): boolean {
    return (
      collection === 'rulebook' ||
      collection === knowledgeCollection(this.campaignId) ||
      collection === journalCollection(this.campaignId)
    );
  }

  async *streamChat(request: AiChatRequest, signal?: AbortSignal): AsyncGenerator<AiStreamEvent> {
    const denied = this.denial();
    if (denied) {
      yield { type: 'error', code: 'AI_UNAVAILABLE', detail: aiAccessReasonText(denied) };
      return;
    }
    const lease = new AbortController();
    // Wołający bez sygnału („Graj turę”) dostaje własny limit — jak w gatewayu (#46).
    const timeout = signal ? null : AbortSignal.timeout(this.access.requestTimeoutMs);
    const combined = AbortSignal.any([signal ?? timeout!, lease.signal]);
    const release = this.access.trackStream(this.campaignId, lease);
    const lost = (): AiStreamEvent => ({
      type: 'error',
      code: 'AI_UNAVAILABLE',
      detail: aiAccessReasonText(lease.signal.reason as AiAccessReason),
    });
    const timedOut = (): AiStreamEvent => ({
      type: 'error',
      code: 'AI_TIMEOUT',
      detail: `${Math.round(this.access.requestTimeoutMs / 1000)} s`,
    });
    try {
      for await (const event of this.access.gateway.streamChat(request, combined)) {
        if (lease.signal.aborted && !signal?.aborted) {
          yield lost();
          return;
        }
        if (timeout?.aborted && event.type === 'error') {
          yield timedOut();
          return;
        }
        yield event;
      }
    } catch (error) {
      if (lease.signal.aborted && !signal?.aborted) {
        yield lost();
        return;
      }
      if (timeout?.aborted) {
        yield timedOut();
        return;
      }
      throw error;
    } finally {
      release();
    }
  }

  async countTokens(text: string): Promise<number | null> {
    if (this.denial()) return null;
    return this.access.gateway.countTokens(text);
  }

  async searchRules(
    question: string,
    topK: number,
    collection: string | string[] = 'rulebook',
    filter?: RagSearchFilter,
  ): Promise<RagResult<RulesSearchResult>> {
    const denied = this.denial();
    if (denied) return deniedRag(denied);
    const scope = (Array.isArray(collection) ? collection : [collection]).filter((name) =>
      this.ownCollection(name),
    );
    return this.access.gateway.searchRules(question, topK, scope, filter);
  }

  async indexDocuments(
    collection: string,
    documents: RagDocumentInput[],
  ): ReturnType<AiGateway['indexDocuments']> {
    const denied = this.denial();
    if (denied) return deniedRag(denied);
    if (!this.ownCollection(collection)) return deniedRag('no-consent');
    return this.access.gateway.indexDocuments(collection, documents);
  }

  async forgetDocuments(collection: string, sources: string[]): Promise<RagResult<number>> {
    const denied = this.denial();
    if (denied) return deniedRag(denied);
    if (!this.ownCollection(collection)) return deniedRag('no-consent');
    return this.access.gateway.forgetDocuments(collection, sources);
  }

  async forgetOrphans(collection: string, alive: Set<string>): Promise<number | null> {
    if (this.denial() || !this.ownCollection(collection)) return null;
    return this.access.gateway.forgetOrphans(collection, alive);
  }

  async collectionStatus(collection: string): Promise<RagCollectionStats> {
    const denied = this.denial() ?? (this.ownCollection(collection) ? null : 'no-consent');
    if (denied) {
      return {
        chunks: 0,
        documents: 0,
        indexedAt: null,
        ready: false,
        reason: aiAccessReasonText(denied),
      };
    }
    return this.access.gateway.collectionStatus(collection);
  }

  async rulesStatus(): Promise<RulesIndexStatus> {
    const denied = this.denial();
    if (denied) return { ...emptyRulesIndexStatus(), reason: aiAccessReasonText(denied) };
    return this.access.gateway.rulesStatus();
  }

  async indexRulebook(): ReturnType<AiGateway['indexRulebook']> {
    const denied = this.denial();
    if (denied) return deniedRag(denied);
    return this.access.gateway.indexRulebook();
  }
}
