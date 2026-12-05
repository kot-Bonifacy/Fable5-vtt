import { expect, it } from 'vitest';
import type { ChatMessageView, CreationPermitRow, CreationRankDraft } from '@vtt/shared';
import {
  GM_DECISION_KINDS,
  gmAttentionItems,
  gmAttentionTitle,
  gmDecisionQueue,
  newGmAttention,
  type GmAttentionItem,
  type GmAttentionSources,
} from './gm-attention.js';

const empty: GmAttentionSources = { chat: [], permits: [], ranks: [], characters: [] };

const message = (patch: Partial<ChatMessageView>): ChatMessageView => ({
  id: 7,
  kind: 'say',
  authorId: 'player',
  authorName: 'Gracz',
  text: '',
  createdAt: '2026-09-25T00:00:00Z',
  ...patch,
});

const permit = (patch: Partial<CreationPermitRow>): CreationPermitRow => ({
  userId: 'u1',
  userName: 'Marek',
  status: 'requested',
  rulesAccepted: false,
  terms: null,
  ...patch,
});

const draft = (patch: Partial<CreationRankDraft>): CreationRankDraft => ({
  id: 'd1',
  userName: 'Ola',
  characterName: 'Kruk',
  method: 'complete',
  rolledStats: [],
  skillPoints: 86,
  methodFixed: true,
  statRankId: null,
  rankApproved: false,
  ...patch,
});

it('lists a request for a new character, but not a consent already given', () => {
  const items = gmAttentionItems({
    ...empty,
    permits: [permit({}), permit({ userId: 'u2', status: 'granted' })],
  });
  expect(items).toEqual([
    {
      key: 'permit:u1',
      kind: 'permit',
      text: 'Marek prosi o zgodę na nową postać',
      tab: 'characters',
    },
  ]);
});

it('lists drafts waiting for a rank and cards waiting for „Przyjmij do gry”', () => {
  const items = gmAttentionItems({
    ...empty,
    ranks: [
      draft({}),
      draft({ id: 'd2', rankApproved: true }),
      draft({ id: 'd3', characterName: '' }),
    ],
    characters: [
      { id: 'c1', name: 'Stym', playReady: false },
      { id: 'c2', name: 'Paser', playReady: true },
    ],
  });
  expect(items.map((item) => [item.key, item.text])).toEqual([
    ['rank:d1', 'Szkic „Kruk” (Ola) czeka na Rangę Postaci'],
    ['rank:d3', 'Szkic Ola czeka na Rangę Postaci'],
    ['ready:c1', '„Stym” czeka na przyjęcie do gry'],
  ]);
});

it('asks to take over a player in acute cyberpsychosis and reminds to give back (79d2, B6)', () => {
  const items = gmAttentionItems({
    ...empty,
    characters: [
      { id: 'c1', name: 'Wariat', playReady: true, ownerId: 'p1', data: { humanityCurrent: -2 } },
      { id: 'c2', name: 'Zbir', playReady: true, ownerId: null, data: { humanityCurrent: -5 } },
      { id: 'c3', name: 'Kowal', playReady: true, ownerId: 'p2', data: { humanityCurrent: 4 } },
      {
        id: 'c4',
        name: 'Iskra',
        playReady: true,
        ownerId: null,
        heldOwnerId: 'p3',
        data: { humanityCurrent: 0 },
      },
      {
        id: 'c5',
        name: 'Szczur',
        playReady: true,
        ownerId: null,
        heldOwnerId: 'p4',
        data: { humanityCurrent: -1 },
      },
    ],
  });
  expect(items.map((item) => [item.key, item.kind, item.characterId])).toEqual([
    ['hold:c1', 'psychosis', 'c1'],
    ['release:c4', 'psychosis', 'c4'],
  ]);
  expect(GM_DECISION_KINDS.has('psychosis')).toBe(true);
});

it('lists open Test requests and proposals only the GM can answer', () => {
  const request: NonNullable<ChatMessageView['request']> = {
    characterId: 'c1',
    characterName: 'Stym',
    askedById: 'player',
    askedByName: 'Marek',
    rollLabel: 'Percepcja (INT)',
    system: {},
  };
  const proposal: NonNullable<ChatMessageView['proposal']> = {
    botId: 'b1',
    botName: 'Rico',
    characterId: null,
    characterName: null,
    optionLabel: 'Percepcja',
    optionId: 'perception',
    reason: '',
    request: '',
    controllerUserId: null,
  };
  const items = gmAttentionItems({
    ...empty,
    chat: [
      { type: 'message', message: message({ id: 1, kind: 'request', request }) },
      {
        type: 'message',
        message: message({
          id: 2,
          kind: 'request',
          request: { ...request, resolution: { kind: 'withdrawn', byName: 'Marek' } },
        }),
      },
      { type: 'message', message: message({ id: 3, kind: 'proposal', proposal }) },
      {
        type: 'message',
        message: message({
          id: 4,
          kind: 'proposal',
          proposal: { ...proposal, controllerUserId: 'player' },
        }),
      },
      {
        type: 'message',
        message: message({
          id: 5,
          kind: 'proposal',
          proposal: { ...proposal, resolution: 'approved' },
        }),
      },
      { type: 'note', id: 'n', text: 'notatka' },
    ],
  });
  expect(items[0]?.messageId).toBe(1);
  expect(items.map((item) => [item.key, item.kind, item.tab, item.text])).toEqual([
    ['msg:1', 'request', 'chat', 'Stym prosi o Test: Percepcja (INT)'],
    ['msg:3', 'proposal', 'chat', 'Rico czeka na zatwierdzenie: Percepcja'],
  ]);
});

it('lists players waiting for a portrait from an exhausted pool (#68)', () => {
  const items = gmAttentionItems({
    ...empty,
    portraitWanted: [{ userId: 'u7', userName: 'Kuba' }],
  });
  expect(items).toEqual([
    {
      key: 'portrait:u7',
      kind: 'portrait',
      text: 'Kuba czeka na portret — w puli graczy nie ma wolnego',
      tab: 'characters',
    },
  ]);
});

it('a matter is news only when it was not there before the push', () => {
  const before = gmAttentionItems({ ...empty, permits: [permit({})] });
  const after = gmAttentionItems({
    ...empty,
    permits: [permit({}), permit({ userId: 'u2', userName: 'Ola' })],
  });
  expect(newGmAttention(before, after).map((item) => item.key)).toEqual(['permit:u2']);
  expect(newGmAttention(after, before)).toEqual([]);
});

it('the tab title carries the count and drops it again', () => {
  expect(gmAttentionTitle('VTT — Cyberpunk RED', 2)).toBe('(2) VTT — Cyberpunk RED');
  expect(gmAttentionTitle('(2) VTT — Cyberpunk RED', 3)).toBe('(3) VTT — Cyberpunk RED');
  expect(gmAttentionTitle('(3) VTT — Cyberpunk RED', 0)).toBe('VTT — Cyberpunk RED');
});

it('lists a card a player submitted from a file until the GM decides or it expires (57c)', () => {
  const entry = {
    submissionId: 'a'.repeat(24),
    userId: 'player',
    userName: 'Rogue',
    name: 'Kira',
    roleName: 'Solo',
    roleRank: 4,
    hasPortrait: true,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    status: 'open' as const,
  };
  const items = gmAttentionItems({
    ...empty,
    chat: [
      {
        type: 'message',
        message: message({ id: 1, kind: 'cardsubmission', cardSubmission: entry }),
      },
      {
        type: 'message',
        message: message({
          id: 2,
          kind: 'cardsubmission',
          cardSubmission: { ...entry, status: 'accepted' },
        }),
      },
      {
        type: 'message',
        message: message({
          id: 3,
          kind: 'cardsubmission',
          cardSubmission: { ...entry, expiresAt: '2026-01-01T00:00:00Z' },
        }),
      },
    ],
  });
  expect(items).toEqual([
    {
      key: 'msg:1',
      kind: 'card',
      text: 'Rogue zgłasza kartę „Kira” do wczytania',
      tab: 'chat',
    },
  ]);
});

it('keeps the decision queue in announce order, without matters already settled (24.10)', () => {
  const item = (key: string): GmAttentionItem => ({ key, kind: 'request', text: key, tab: 'chat' });
  const queue = gmDecisionQueue(['msg:3', 'msg:1', 'msg:9'], [item('msg:1'), item('msg:3')]);
  expect(queue.map((row) => row.key)).toEqual(['msg:3', 'msg:1']);
});

it('lists an open question of the chase round plan as a decision, until the GM answers (72f3)', () => {
  const card = (id: number, status: 'waiting' | 'released') =>
    message({
      id,
      kind: 'chaseplan',
      authorId: 'gm',
      chasePlan: {
        sceneId: 's',
        round: 3,
        entryId: `p${id}`,
        kind: 'reinforce',
        title: 'Posiłki: Radiowóz — pas 2, od tyłu, prędkość pościgu',
        text: null,
        status,
      },
    });
  const items = gmAttentionItems({
    ...empty,
    chat: [
      { type: 'message', message: card(1, 'waiting') },
      { type: 'message', message: card(2, 'released') },
    ],
  });
  expect(items).toEqual([
    {
      key: 'msg:1',
      kind: 'plan',
      text: 'Plan rundy 3: Posiłki: Radiowóz — pas 2, od tyłu, prędkość pościgu',
      tab: 'chat',
      messageId: 1,
    },
  ]);
  expect(GM_DECISION_KINDS.has('plan')).toBe(true);
});
