import type {
  CpredStatId,
  CreationPermitRow,
  CreationPermitState,
  CreationRankDraft,
  CreationRerolledPush,
  PortraitWantedRow,
} from '@vtt/shared';
import { notifyGame } from '../../game-notifications.js';
import { notifyChoice } from '../../notices.js';
import { useCreationRankStore } from '../../stores/creationRankStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { useNoticeStore } from '../../stores/noticeStore.js';
import { usePortraitStore } from '../../stores/portraitStore.js';
import type { Wire } from './wire.js';
import { watchGmAttention } from './wire.js';

/** Kreator postaci: szkic gracza, zgody MG i prośby o portret. */
export function registerCreationEvents({ live, onPresented }: Wire): void {
  onPresented('creation:rank', (rank: { draftId: string; statRankId: string }) => {
    const store = useCreationStore.getState();
    if (store.draftId === rank.draftId && store.draft) {
      useCreationStore.setState({
        draft: { ...store.draft, statRankId: rank.statRankId },
        rankApproved: true,
      });
    }
  });
  // Decyzja MG z 24.09: the GM let this draft throw some stats again.
  onPresented('creation:rerolled', (push: CreationRerolledPush) => {
    const store = useCreationStore.getState();
    if (store.draftId !== push.draftId || !store.draft) return;
    const stats = { ...store.draft.stats };
    const statRolls = { ...store.draft.statRolls };
    for (const id of push.statIds) {
      if (store.draft.method === 'edgerunner') delete stats[id as CpredStatId];
      delete statRolls[id as CpredStatId];
    }
    useCreationStore.setState({ draft: { ...store.draft, stats, statRolls } });
  });
  // 24.09: the GM's answer to my request, or a consent spent or taken back.
  onPresented('creation:permit-state', (state: CreationPermitState) => {
    const before = useCreationStore.getState().permit?.status;
    useCreationStore.getState().setPermit(state);
    // #57 (T8b): zgoda przychodziła po cichu — w „Postaciach” pojawiał się
    // kreator, a gracz patrzący na czat nie wiedział, że może zaczynać.
    if (before === 'requested' && state.status === 'granted') {
      notifyGame('handout');
      // Pytanie traci sens, gdy kreator jest otwarty — a otwarty inną drogą
      // (zakładka „Postacie”) zasłaniałby mu kroki (18.10, T3a).
      if (useCreationStore.getState().open) return;
      const noticeId = notifyChoice(
        'character',
        'Masz zgodę MG na postać — kreator czeka w zakładce „Postacie”.',
        [{ label: 'Otwórz kreator', run: () => void useCreationStore.getState().openCreator() }],
        { tone: 'info', title: 'Postać', silent: true },
      );
      const stop = useCreationStore.subscribe((creation) => {
        if (!creation.open) return;
        useNoticeStore.getState().dismiss(noticeId);
        stop();
      });
    }
  });
  onPresented('creation:permits-sync', (rows: CreationPermitRow[]) =>
    watchGmAttention(() => useCreationRankStore.getState().replacePermits(rows)),
  );
  // #68: gracz poprosił o portret, a pula graczy jest wyczerpana.
  live.on('portrait:wanted-sync', (rows: PortraitWantedRow[]) =>
    watchGmAttention(() => usePortraitStore.getState().setWanted(rows)),
  );
  // 24.09: the GM changed the terms of my draft — read it again from the server.
  onPresented('creation:terms-changed', (push: { draftId: string }) => {
    const store = useCreationStore.getState();
    if (store.draftId === push.draftId && store.open) void store.reload();
  });
  // 24.09: the GM threw my draft away — the wizard has nothing left to show.
  onPresented('creation:discarded', (push: { draftId: string }) =>
    useCreationStore.getState().dropDiscarded(push.draftId),
  );
  // Naprawa 2b: the GM's rank list lives off the server's pushes.
  onPresented('creation:ranks-sync', (rows: CreationRankDraft[]) =>
    watchGmAttention(() => useCreationRankStore.getState().replace(rows)),
  );
}
