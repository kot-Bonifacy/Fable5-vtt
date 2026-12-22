import type {
  AnimalTurnState,
  BotActionTraceBroadcast,
  BotActivityBroadcast,
  BotChunkBroadcast,
  BotDeleteBroadcast,
  BotErrorBroadcast,
  BotNoticeBroadcast,
  BotReplyBroadcast,
  BotTraceBroadcast,
  BotUpsertBroadcast,
} from '@vtt/shared';
import { announceReflex } from '../../animal-notices.js';
import { useAnimalTurnStore } from '../../stores/animalTurnStore.js';
import { useBotStore } from '../../stores/botStore.js';
import { botActionTraceText, botErrorText, botNoticeText } from '../bots.js';
import type { Wire } from './wire.js';
import { chat } from './wire.js';

/** Boty przy stole i tura psa w trybie „Samodzielnie”. */
export function registerBotEvents({ onPresented }: Wire): void {
  // Bot profiles are GM-only and targeted at the GM room — no seq, like whispers.
  const bots = () => useBotStore.getState();
  onPresented('bot:upsert', (broadcast: BotUpsertBroadcast) => bots().applyUpsert(broadcast.bot));
  onPresented('bot:delete', (broadcast: BotDeleteBroadcast) => bots().applyDelete(broadcast.botId));
  onPresented('bot:chunk', (broadcast: BotChunkBroadcast) =>
    bots().appendChunk(broadcast.botId, broadcast.text, broadcast.reset === true),
  );
  onPresented('bot:reply', (broadcast: BotReplyBroadcast) => bots().finishBotTurn(broadcast));
  onPresented('bot:error', (broadcast: BotErrorBroadcast) =>
    bots().failBotTurn(broadcast.botId, botErrorText(broadcast.code, broadcast.detail)),
  );

  // Session chat: turns in flight („Vex pisze…" + queue) are ephemeral state,
  // broadcast without a seq; failures arrive targeted as a local chat note.
  onPresented('bot:activity', (broadcast: BotActivityBroadcast) =>
    chat().setBotActivity(broadcast.entries ?? []),
  );
  onPresented('bot:trace', (broadcast: BotTraceBroadcast) => chat().addBotTrace(broadcast));
  onPresented('bot:action-trace', (broadcast: BotActionTraceBroadcast) =>
    chat().addNote(botActionTraceText(broadcast)),
  );
  onPresented('bot:notice', (broadcast: BotNoticeBroadcast) =>
    chat().addNote(botNoticeText(broadcast)),
  );

  // Etap 83d: tura psa w trybie „Samodzielnie” — odliczanie, wstrzymanie, odruch.
  onPresented('animal:turn', (state: AnimalTurnState) => {
    useAnimalTurnStore.getState().apply(state);
    if (state.phase === 'done' && state.reflex) announceReflex(state.name, state.detail);
  });
}
