import type {
  CampaignCopyFailedPush,
  CampaignSwitchBroadcast,
  SessionChangedPush,
} from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { notifyInfo, notifyRefusal } from '../../notices.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useChatStore } from '../../stores/chatStore.js';
import { useHudStore } from '../../stores/hudStore.js';
import { useMusicStore } from '../../stores/musicStore.js';
import { useNoticeStore } from '../../stores/noticeStore.js';
import { usePortraitStore } from '../../stores/portraitStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { campaignCopyListeners } from '../campaign.js';
import { refreshMerchants } from '../exchange.js';
import type { Wire } from './wire.js';

/** Sesja kampanii, kopie i przejście na inną kampanię. */
export function registerCampaignEvents({ live, onPresented }: Wire): void {
  /**
   * MG przełączył aktywną kampanię (błąd #1 z sesji testów walki 08.08).
   *
   * Świat przyszedł już w `state:sync`, który leci tuż przed tym zdarzeniem —
   * tu zostaje to, czego tamten ładunek nie niesie: nazwa w górnym pasku
   * (mieszka w sklepie logowania, karmionym RESTem) i wskaźniki tego widza,
   * które pokazują na figury z poprzedniej kampanii.
   */
  /**
   * Sesja kampanii ruszyła albo się skończyła (etap 44c). Gracza przesadzonego
   * na stół albo z niego niesie już `state:sync` sprzed tego zdarzenia — tu
   * zostaje nagłówek, stan sesji w obu magazynach i jedno zdanie na czacie.
   */
  /** Stan sesji mówi pasek z własnym nagłówkiem — to nie „informacja” byle jaka. */
  const SESSION = { title: 'Sesja' };
  onPresented('session:changed', (push: SessionChangedPush) => {
    useAuthStore.setState({ activeCampaign: push.campaign });
    useChatStore.setState({ campaign: push.campaign });
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    if (push.campaign.sessionStartedAt) {
      notifyInfo(
        isGm ? 'Sesja rozpoczęta — gracze są przy stole.' : 'MG rozpoczął sesję.',
        SESSION,
      );
    } else if (push.reason === 'gm') {
      notifyInfo(
        isGm
          ? 'Sesja zakończona — miejsce na sesję jest wolne, a Ty przygotowujesz dalej.'
          : 'MG zakończył sesję. Do zobaczenia przy następnej.',
        SESSION,
      );
    } else if (!isGm) {
      notifyInfo('Sesja zakończyła się sama — przy stole długo nic się nie działo.', SESSION);
    }
    // Podkład grany przy stole milknie u gracza, który od niego odchodzi.
    if (!isGm && !push.campaign.sessionStartedAt) {
      useMusicStore.setState({ state: null, error: null, blocked: false });
    }
    // Etap 46a: przy stole dok ma sklepy zdalne, między sesjami — oznaczone.
    refreshMerchants();
  });

  // Kopie kampanii (57b): zapis w tle skończony — lista w „Kopiach” do odświeżenia;
  // błąd kopii — pasek dla MG (gracze tego zdarzenia nie dostają).
  live.on('archive:copies', () => {
    for (const listener of campaignCopyListeners) listener();
  });
  live.on('archive:copy-failed', (push: CampaignCopyFailedPush) => {
    notifyRefusal('archive', push.text, { title: 'Kopie', tone: 'warn' });
  });

  onPresented('campaign:switch', (broadcast: CampaignSwitchBroadcast) => {
    useAuthStore.setState({ activeCampaign: broadcast.campaign });
    usePortraitStore.getState().reset();
    if (broadcast.campaign) void usePortraitStore.getState().load(true);
    void useAuthStore.getState().initialize();
    useSelectionStore.getState().resetFocus();
    useHudStore.getState().setActiveWeapon(null);
    useHudStore.getState().setForm(null);
    // Komunikaty starej kampanii nie dotyczą nowej.
    useNoticeStore.getState().reset();
    notifyInfo(
      broadcast.campaign
        ? `Otwarta kampania: ${broadcast.campaign.name}.`
        : 'Twoje konto nie należy już do żadnej kampanii.',
      { title: 'Kampania' },
    );
  });
}
