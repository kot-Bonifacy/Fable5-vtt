import type {
  MerchantGoneBroadcast,
  MerchantShopsBroadcast,
  MerchantUpdateBroadcast,
  TradeUpdateBroadcast,
} from '@vtt/shared';
import { isTradeActive } from '@vtt/shared';
import { notifyGame } from '../../game-notifications.js';
import { notifyInfo } from '../../notices.js';
import { useExchangeStore } from '../../stores/exchangeStore.js';
import { tradeClosedText } from '../exchange.js';
import type { Wire } from './wire.js';

/** Wymiana między postaciami i sklepy. */
export function registerExchangeEvents({ onPresented }: Wire): void {
  // Etap 38c: każdy widz dostaje własny, przycięty widok handlu. Zaproszenie
  // do handlu dzwoni tym samym dźwiękiem, co przedmiot czekający na przyjęcie.
  onPresented('trade:update', (broadcast: TradeUpdateBroadcast) => {
    const trade = broadcast.trade;
    const known = useExchangeStore.getState().trades[trade.id];
    if (trade.status === 'invited' && !known && trade.sides[1].mine) notifyGame('inventory');
    useExchangeStore.getState().applyTrade(trade);
    // Ślad po handlu, który właśnie się skończył (etap 55b: z doku do kanału).
    if (!isTradeActive(trade))
      notifyInfo(tradeClosedText(trade), { title: 'Wymiana', topic: 'exchange' });
  });

  // Etap 46a: sklepy. Półkę dostaje tylko ten, kto ją ogląda (`merchant:view`
  // zapisuje widza), każdy w swoim przycięciu; dok — każdy swoją listę.
  onPresented('merchant:update', (broadcast: MerchantUpdateBroadcast) => {
    useExchangeStore.getState().applyShelf(broadcast.merchant);
  });
  onPresented('merchant:gone', (broadcast: MerchantGoneBroadcast) => {
    useExchangeStore.getState().dropShelf(broadcast.merchantId);
  });
  onPresented('merchant:shops', (broadcast: MerchantShopsBroadcast) => {
    useExchangeStore.getState().setShops(broadcast.merchants);
  });
}
