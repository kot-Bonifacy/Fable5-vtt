import type {
  HiddenSpottedBroadcast,
  MapFxBroadcast,
  MapPingBroadcast,
  RulerBroadcast,
  RulerClearBroadcast,
  TokenAimBroadcast,
  TokenHaltBroadcast,
} from '@vtt/shared';
import { receiveTokenAim } from '../../map-aim.js';
import { receiveMapFx } from '../../map-fx.js';
import { receiveMapPing } from '../../map-ping.js';
import { useRulerStore } from '../../stores/rulerStore.js';
import { receiveHiddenSpotted, receiveWalkHalt } from '../../walk-halt.js';
import type { Wire } from './wire.js';
import { viewingScene } from './wire.js';

/** Ulotne znaki na mapie: efekty walki, linijki, ping, grot celowania, zatrzymany marsz. */
export function registerMapSignals({ onPresented }: Wire): void {
  // Rulers are ephemeral like intermediate drags: no seq, never resynced.
  // Map effects (stage 27i) — never sequenced and never replayed on a resync,
  // exactly like the ruler below: an effect is something that happened, not
  // something that is.
  onPresented('fx:play', (broadcast: MapFxBroadcast) => receiveMapFx(broadcast));
  onPresented('ruler:update', (broadcast: RulerBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    useRulerStore.getState().receive(broadcast);
  });

  onPresented('ruler:clear', (broadcast: RulerClearBroadcast) => {
    useRulerStore.getState().drop(broadcast.userId);
  });

  // Ping (etap 35) — efemeryczny jak linijka wyżej: bez `seq`, bez zapisu, bez
  // powtórki. Idzie prosto do mapy przez `map-ping.js`, tą samą drogą co efekty
  // walki: to nie jest stan, z którego cokolwiek się renderuje.
  onPresented('map:ping', (broadcast: MapPingBroadcast) => receiveMapPing(broadcast));
  // Grot celowania (03.10) — ulotny jak ping: bez `seq`, bez zapisu, bez powtórki.
  onPresented('token:aim', (broadcast: TokenAimBroadcast) => receiveTokenAim(broadcast));
  // Etap 56: drużyna zobaczyła wroga — marsz staje (tylko u prowadzącego).
  onPresented('token:halt', (broadcast: TokenHaltBroadcast) => receiveWalkHalt(broadcast));
  // Etap 58a: udany rzut na Percepcję przy ukrytej rzeczy (tylko u właściciela).
  onPresented('hidden:spotted', (spotted: HiddenSpottedBroadcast) => receiveHiddenSpotted(spotted));
}
