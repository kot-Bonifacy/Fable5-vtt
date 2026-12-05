import {
  cardSubmissionHeadline,
  chaseRacePending,
  cyberpsychosisFor,
  isCardSubmissionOpen,
  isCheckRequestOpen,
  type CharacterView,
  type CreationPermitRow,
  type CreationRankDraft,
  type PortraitWantedRow,
} from '@vtt/shared';
import { readinessForAttention, type ReadinessIssue } from './session-readiness.js';
import type { ChatItem } from './stores/chatStore.js';

/**
 * „Czeka na MG” (25.09, zlecenie MG): wszystko, na co gracz albo bot czeka
 * z ręką MG, zebrane w jedną listę. Dotąd każda sprawa miała własną cyfrę na
 * własnej zakładce, a prośba o zgodę na postać nie dzwoniła wcale — gracz
 * siedział w ciszy, a MG patrzył na mapę.
 *
 * Lista jest **liczona** z magazynów, które już trzymają te sprawy (czat,
 * zgody i szkice kreatora, karty postaci), a nie prowadzona osobno: drugi tor
 * rozjechałby się przy pierwszej odpowiedzi udzielonej z innego miejsca.
 */
export type GmAttentionKind =
  | 'permit'
  | 'rank'
  | 'ready'
  | 'portrait'
  | 'request'
  | 'proposal'
  | 'scene'
  | 'spawn'
  | 'player'
  | 'card'
  /** Wyścig rundy pościgu czeka na kubki graczy (etap 72c). */
  | 'race'
  /** Zdarzenie planu rund pościgu czeka na „Wypuść / Pomiń / Odłóż” (etap 72f3). */
  | 'plan'
  /**
   * Ostra cyberpsychoza (etap 79d2, B6): „Przejmij” postać gracza poniżej zera
   * Człowieczeństwa albo — po powrocie nad zero — przypomnienie „Oddaj”.
   */
  | 'psychosis';

/** Zakładka panelu bocznego, na której MG podejmuje decyzję. */
export type GmAttentionTab = 'chat' | 'characters' | 'scenes';

export interface GmAttentionItem {
  /** Stały klucz sprawy; ten sam stoi w `data-attention` wiersza, do którego prowadzi. */
  key: string;
  kind: GmAttentionKind;
  text: string;
  tab: GmAttentionTab;
  /** Brak miejsca startu: „Przejdź” pokazuje tę scenę i bierze narzędzie chorągiewki. */
  sceneId?: string;
  /** Sprawa z karty czatu — panel decyzji czyta z niej treść (24.10). */
  messageId?: number;
  /** Sprawa karty postaci (etap 79d2) — panel decyzji czyta z niej treść. */
  characterId?: string;
}

/**
 * Sprawy, które zamiast kafla wyskakują panelem decyzji (24.10, zlecenie MG):
 * MG rozstrzyga je na miejscu, bez przechodzenia na czat. Nowy rodzaj
 * dopisuje się tutaj i w `GM_DECISION_BODIES` (`GmDecisionQueue.tsx`).
 */
export const GM_DECISION_KINDS: ReadonlySet<GmAttentionKind> = new Set<GmAttentionKind>([
  'request',
  'race',
  'plan',
  'psychosis',
]);

/**
 * Kolejka panelu decyzji: klucze w kolejności zapowiedzi, ale tylko te, które
 * wciąż czekają — sprawa rozstrzygnięta gdzie indziej wypada sama.
 */
export function gmDecisionQueue(
  keys: readonly string[],
  items: readonly GmAttentionItem[],
): GmAttentionItem[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  return keys.flatMap((key) => byKey.get(key) ?? []);
}

export interface GmAttentionSources {
  chat: readonly ChatItem[];
  permits: readonly CreationPermitRow[];
  ranks: readonly CreationRankDraft[];
  /**
   * Karty w kolejności listy: czekające na „Przyjmij do gry” i — od etapu 79d2
   * (B6) — postacie graczy w ostrej cyberpsychozie oraz przejęte przez MG.
   */
  characters: readonly (Pick<CharacterView, 'id' | 'name' | 'playReady'> &
    Partial<Pick<CharacterView, 'ownerId' | 'heldOwnerId' | 'data'>>)[];
  /** Gracze bez wolnego portretu w puli (#68); bez pola — żadnych. */
  portraitWanted?: readonly PortraitWantedRow[];
  /**
   * Braki stołu przed sesją (15.10) — tylko w przygotowaniu; bez pola żadnych.
   * Prośba o zgodę i karta czekająca na przyjęcie mają już własne wiersze.
   */
  readiness?: readonly ReadinessIssue[];
}

export function gmAttentionItems(sources: GmAttentionSources): GmAttentionItem[] {
  const items: GmAttentionItem[] = [];
  for (const row of sources.permits) {
    if (row.status !== 'requested') continue;
    items.push({
      key: gmAttentionKey.permit(row.userId),
      kind: 'permit',
      text: `${row.userName} prosi o zgodę na nową postać`,
      tab: 'characters',
    });
  }
  for (const row of sources.ranks) {
    if (row.rankApproved) continue;
    const who = row.characterName ? `„${row.characterName}” (${row.userName})` : row.userName;
    items.push({
      key: gmAttentionKey.rank(row.id),
      kind: 'rank',
      text: `Szkic ${who} czeka na Rangę Postaci`,
      tab: 'characters',
    });
  }
  for (const character of sources.characters) {
    if (character.playReady) continue;
    items.push({
      key: gmAttentionKey.ready(character.id),
      kind: 'ready',
      text: `„${character.name}” czeka na przyjęcie do gry`,
      tab: 'characters',
    });
  }
  // Etap 79d2 (B6): Człowieczeństwo poniżej zera — „MG przejmuje kontrolę nad
  // Postacią” (s. 232); przejęta, która wróciła nad zero — przypomnienie.
  for (const character of sources.characters) {
    const humanity = humanityOf(character.data);
    if (humanity === null) continue;
    if (character.heldOwnerId) {
      if (humanity < 0) continue;
      items.push({
        key: gmAttentionKey.release(character.id),
        kind: 'psychosis',
        text: `„${character.name}” ma znów Człowieczeństwo nad zerem — oddać postać graczowi?`,
        tab: 'characters',
        characterId: character.id,
      });
    } else if (
      typeof character.ownerId === 'string' &&
      cyberpsychosisFor(humanity).level === 'severe'
    ) {
      items.push({
        key: gmAttentionKey.hold(character.id),
        kind: 'psychosis',
        text: `„${character.name}” — ostra cyberpsychoza: przejmij postać`,
        tab: 'characters',
        characterId: character.id,
      });
    }
  }
  // #68: pula graczy wyczerpana — decyzja MG to dołożyć twarz w bibliotece.
  for (const row of sources.portraitWanted ?? []) {
    items.push({
      key: gmAttentionKey.portrait(row.userId),
      kind: 'portrait',
      text: `${row.userName} czeka na portret — w puli graczy nie ma wolnego`,
      tab: 'characters',
    });
  }
  for (const item of sources.chat) {
    if (item.type !== 'message') continue;
    const { message } = item;
    if (message.kind === 'request' && message.request && isCheckRequestOpen(message.request)) {
      items.push({
        key: gmAttentionKey.message(message.id),
        kind: 'request',
        text:
          typeof message.request.system.sneakTokenId === 'string'
            ? `${message.request.characterName} prosi o skradanie`
            : `${message.request.characterName} prosi o Test: ${message.request.rollLabel}`,
        tab: 'chat',
        messageId: message.id,
      });
    }
    // Etap 72c: runda pościgu stoi na Wyścigu — MG rzuca za gracza albo go pomija.
    if (message.kind === 'chaserace' && message.chaseRace?.status === 'waiting') {
      const waiting = chaseRacePending(message.chaseRace).map(
        (row) => row.driverName || row.vehicleName,
      );
      items.push({
        key: gmAttentionKey.message(message.id),
        kind: 'race',
        text: `Wyścig — runda ${message.chaseRace.round} czeka na: ${waiting.join(', ')}`,
        tab: 'chat',
        messageId: message.id,
      });
    }
    // Etap 72f3: plan rund pyta MG o zdarzenie rundy — runda przy tym idzie dalej.
    if (message.kind === 'chaseplan' && message.chasePlan?.status === 'waiting') {
      items.push({
        key: gmAttentionKey.message(message.id),
        kind: 'plan',
        text: `Plan rundy ${message.chasePlan.round}: ${message.chasePlan.title}`,
        tab: 'chat',
        messageId: message.id,
      });
    }
    // Etap 57c: karta zgłoszona przez gracza z pliku czeka na „Przyjmij”.
    if (
      message.kind === 'cardsubmission' &&
      message.cardSubmission &&
      isCardSubmissionOpen(message.cardSubmission)
    ) {
      items.push({
        key: gmAttentionKey.message(message.id),
        kind: 'card',
        text: cardSubmissionHeadline(message.cardSubmission),
        tab: 'chat',
      });
    }
    // Propozycję, którą może rozstrzygnąć sterujący gracz, zostawiamy jemu —
    // MG widzi ją na czacie jak dotąd, ale nie jest ona sprawą „czeka na MG”.
    const proposal = message.proposal;
    if (
      message.kind === 'proposal' &&
      proposal &&
      proposal.resolution === undefined &&
      proposal.controllerUserId === null
    ) {
      items.push({
        key: gmAttentionKey.message(message.id),
        kind: 'proposal',
        text: `${proposal.botName} czeka na zatwierdzenie: ${proposal.combat?.summary ?? proposal.optionLabel}`,
        tab: 'chat',
      });
    }
  }
  for (const issue of readinessForAttention(sources.readiness ?? [])) {
    items.push({
      key: issue.key,
      kind: issue.kind === 'spawn' ? 'spawn' : issue.kind === 'scene' ? 'scene' : 'player',
      text: issue.text,
      tab: issue.kind === 'spawn' || issue.kind === 'scene' ? 'scenes' : 'characters',
      ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
    });
  }
  return items;
}

/** Człowieczeństwo z karty CP RED — `null`, gdy karta go nie ma (inny system, pojemnik). */
function humanityOf(data: unknown): number | null {
  const value = (data as { humanityCurrent?: unknown } | null)?.humanityCurrent;
  return typeof value === 'number' ? value : null;
}

/** Klucze spraw — te same stoją w `data-attention` wierszy, do których prowadzi „Przejdź”. */
export const gmAttentionKey = {
  permit: (userId: string) => `permit:${userId}`,
  rank: (draftId: string) => `rank:${draftId}`,
  ready: (characterId: string) => `ready:${characterId}`,
  portrait: (userId: string) => `portrait:${userId}`,
  /** Etap 79d2 (B6): „Przejmij” postać w ostrej cyberpsychozie. */
  hold: (characterId: string) => `hold:${characterId}`,
  /** Etap 79d2 (B6): przejęta postać wróciła nad zero — „Oddaj”. */
  release: (characterId: string) => `release:${characterId}`,
  message: (messageId: number) => `msg:${messageId}`,
};

/** Sprawy z `after`, których nie było w `before` — to one dzwonią i wyskakują. */
export function newGmAttention(
  before: readonly GmAttentionItem[],
  after: readonly GmAttentionItem[],
): GmAttentionItem[] {
  const known = new Set(before.map((item) => item.key));
  return after.filter((item) => !known.has(item.key));
}

const TITLE_COUNT = /^\(\d+\) /;

/** „(2) VTT — Cyberpunk RED”: licznik widać na karcie przeglądarki w tle. */
export function gmAttentionTitle(title: string, count: number): string {
  const base = title.replace(TITLE_COUNT, '');
  return count > 0 ? `(${count}) ${base}` : base;
}
