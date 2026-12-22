import type {
  CharacterXpAwardedPush,
  CombatJoinedBroadcast,
  CombatOverspendAsk,
  SightNoticedBroadcast,
  SneakEndedBroadcast,
  SneakNoticedBroadcast,
  TokenTargetBroadcast,
} from '@vtt/shared';
import { notifyChoice, notifyInfo } from '../../notices.js';
import { rollPresentation } from '../../roll-presentation.js';
import { useTargetStore } from '../../stores/targetStore.js';
import { showXpAwards } from '../advancement.js';
import { confirmOverspend } from '../combat.js';
import type { Wire } from './wire.js';
import { tokens, viewingScene } from './wire.js';

/** Paski dla jednej osoby: skradanie, wzrok, pytanie do MG, PD — i trwały cel figury. */
export function registerAlertEvents({ live, onPresented }: Wire): void {
  // Etap 61: tryb skradania skończył się nie ręką gracza (u właściciela figury)
  // i Neutralny NPC zauważył skradającego się (u MG).
  onPresented('sneak:ended', (ended: SneakEndedBroadcast) =>
    notifyInfo(ended.text, { title: 'Skradanie', topic: 'sneak' }),
  );
  // Zauważenie u MG to alarm (kamera, strażnik), nie informacja: czarny pasek
  // gasł po kilku sekundach i przy kilku kamerach zostawał tylko poufny wiersz
  // czatu (66e pkt 11, 14.11). Bursztyn z dzwonkiem stoi do „Rozumiem”.
  onPresented('sneak:noticed', (noticed: SneakNoticedBroadcast) =>
    notifyChoice('sneak', noticed.text, [{ label: 'Rozumiem', run: () => undefined }], {
      title: 'Skradanie — zauważony',
    }),
  );
  // Etap 86: wróg z noktowizją albo termowizją widzi drużynę w ciemności,
  // a ona jego nie — tylko u MG, który sam decyduje o starciu.
  onPresented('sight:noticed', (noticed: SightNoticedBroadcast) =>
    notifyChoice('sight', noticed.text, [{ label: 'Rozumiem', run: () => undefined }], {
      title: 'Wróg widzi w ciemności',
    }),
  );
  // Etap 56: wróg zauważony w trwającej walce dołączył sam (tylko MG).
  // Ręka MG poza zasadami czeka na potwierdzenie — jeden pasek dla budżetu
  // tury (19.10.2026), działania poza turą i wysiadki z jadącego auta (21.11).
  onPresented('combat:overspend-ask', (ask: CombatOverspendAsk) => {
    notifyChoice(
      'overspend',
      `${ask.actorName}: ${ask.reason} Wykonać mimo to?`,
      [
        {
          label: 'Wykonaj mimo to',
          title:
            'MG nie jest związany zasadami — to tylko ostrzeżenie przed przypadkowym kliknięciem',
          run: () => confirmOverspend(ask.askId),
        },
        { label: 'Anuluj', run: () => undefined },
      ],
      { title: 'Poza zasadami' },
    );
  });
  // 20.10: MG przyznał PD postaci tego gracza, a gracz jest przy stole.
  // Potwierdzenie od razu, przed kolejką prezentacji: serwer uznaje komunikat
  // za pokazany dopiero po nim, a bez niego odda go po następnym `state:sync`.
  live.on('character:xp-awarded', (push: CharacterXpAwardedPush, ack?: () => void) => {
    ack?.();
    rollPresentation.deliver(() => showXpAwards(push));
  });
  onPresented('combat:joined', (broadcast: CombatJoinedBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    const names = broadcast.tokenIds
      .map((id) => tokens().tokens[id]?.name)
      .filter((name): name is string => Boolean(name));
    if (names.length === 0) return;
    notifyInfo(`Do walki dołącza: ${names.join(', ')} — inicjatywę rzucił serwer.`, {
      title: 'Drużyna widzi wroga',
    });
  });
  // Trwały cel (etap 50c) — już przefiltrowany do tych, którzy widzą obie figury.
  onPresented('token:target', (broadcast: TokenTargetBroadcast) => {
    if (viewingScene(broadcast.sceneId)) useTargetStore.getState().apply(broadcast);
  });
}
