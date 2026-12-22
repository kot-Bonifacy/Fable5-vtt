import type { Socket } from 'socket.io-client';
import { connectedUserId, disconnectSocket, openSocket, socket } from './socket/connection.js';
import { registerAiEvents } from './socket/receive/ai.js';
import { registerAlertEvents } from './socket/receive/alerts.js';
import { registerBotEvents } from './socket/receive/bots.js';
import { registerCampaignEvents } from './socket/receive/campaign.js';
import { registerCharacterEvents } from './socket/receive/characters.js';
import { registerChatEvents } from './socket/receive/chat.js';
import { registerCompendiumEvents } from './socket/receive/compendium.js';
import { registerCreationEvents } from './socket/receive/creation.js';
import { registerExchangeEvents } from './socket/receive/exchange.js';
import { registerJournalEvents } from './socket/receive/journal.js';
import { registerLibraryEvents } from './socket/receive/library.js';
import { registerMapEvents } from './socket/receive/map.js';
import { registerMapSignals } from './socket/receive/map-signals.js';
import { registerSceneEvents } from './socket/receive/scenes.js';
import { registerSessionEvents } from './socket/receive/session.js';
import { registerStateSync } from './socket/receive/state-sync.js';
import { registerTokenEvents } from './socket/receive/tokens.js';
import type { Link } from './socket/receive/wire.js';
import { openWire } from './socket/receive/wire.js';
import { useConnectionStore } from './stores/connectionStore.js';

export { disconnectSocket } from './socket/connection.js';
export * from './socket/advancement.js';
export * from './socket/ai.js';
export * from './socket/animals.js';
export * from './socket/attacks.js';
export * from './socket/bots.js';
export * from './socket/campaign.js';
export * from './socket/characters.js';
export * from './socket/chase.js';
export * from './socket/chat.js';
export * from './socket/checks.js';
export * from './socket/chrome.js';
export * from './socket/combat.js';
export * from './socket/creation.js';
export * from './socket/economy.js';
export * from './socket/exchange.js';
export * from './socket/journal.js';
export * from './socket/map.js';
export * from './socket/netrun.js';
export * from './socket/npc-services.js';
export * from './socket/recovery.js';
export * from './socket/role-abilities.js';
export * from './socket/scenes.js';
export * from './socket/tables.js';
export * from './socket/tokens.js';
export * from './socket/vehicle-trade.js';
export { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './socket/refusal-texts.js';

/**
 * Connects to the server on the same origin (Vite proxy in dev). Passing a
 * different `userId` (someone else joined in the same browser) drops the old
 * connection first — otherwise the previous user's socket would keep feeding
 * their state into the stores.
 */
export function connectSocket(userId: string): Socket {
  if (socket && connectedUserId === userId) return socket;
  if (socket) disconnectSocket();
  const live = openSocket(userId);
  const wire = openWire(live);
  const link: Link = { synced: false };

  live.on('connect', () => {
    link.synced = false;
    useConnectionStore.getState().setConnected();
  });
  registerCreationEvents(wire);
  registerSessionEvents(wire);
  registerStateSync(wire, link);
  registerExchangeEvents(wire);
  registerCampaignEvents(wire);
  registerBotEvents(wire);
  registerAiEvents(wire);
  registerLibraryEvents(wire);
  registerJournalEvents(wire);
  registerCompendiumEvents(wire);
  registerCharacterEvents(wire);
  registerChatEvents(wire);
  registerSceneEvents(wire);
  registerTokenEvents(wire);
  registerMapSignals(wire);
  registerAlertEvents(wire);
  registerMapEvents(wire);

  return live;
}
