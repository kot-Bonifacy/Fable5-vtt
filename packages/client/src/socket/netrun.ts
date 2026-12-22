import type { NetRunAbilityResult, NetRunDevicePayload } from '@vtt/shared';
import { emitSceneAck } from './connection.js';

/**
 * Obsługa jednej rzeczy podłączonej do przejętego węzła — po Akcji Sieciowej
 * za każdą, a sam węzeł raz na Turę. Strzał z wieżyczki idzie tą samą drogą:
 * `operation: 'fire'` plus cel, a serwer odpala silnik ataku z etapu 16.
 */
export const operateNetDevice = (payload: NetRunDevicePayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:device', payload);
