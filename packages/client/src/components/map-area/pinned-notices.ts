import { CPRED_ATTACK_MODE_SHORT } from '@vtt/shared';
import type { AttackTargeting } from '../../stores/attackStore.js';
import type { PinnedNotice } from '../NoticeColumn.js';

/**
 * Stany nad mapą jako przypięte wiersze kanału komunikatów (etap 55; do 55
 * osobne `.map-placement-hint`). Stawianie i celowanie zasłaniają resztę —
 * gracz robi wtedy jedno i tylko o tym czyta.
 */
export function mapPinnedNotices(state: {
  placement: string | null;
  targeting: Pick<AttackTargeting, 'characterName' | 'weaponName' | 'mode'> | null;
  animalOrder: { name: string } | null;
  walkLegendFor: string | null;
}): PinnedNotice[] {
  const { placement, targeting, animalOrder, walkLegendFor } = state;
  if (placement) {
    return [
      {
        key: 'placement',
        tone: 'info',
        title: 'Stawianie figury',
        text: `Kliknij na mapie, aby postawić „${placement}” (Esc anuluje).`,
      },
    ];
  }
  if (animalOrder) {
    return [
      {
        key: 'animal-order',
        tone: 'danger',
        title: `${animalOrder.name}: bierz go!`,
        text: 'Kliknij na mapie figurę, na którą rusza pies (Esc anuluje).',
      },
    ];
  }
  if (targeting) {
    const mode = CPRED_ATTACK_MODE_SHORT[targeting.mode];
    return [
      {
        key: 'targeting',
        tone: 'danger',
        title: `${targeting.characterName} celuje`,
        text: `„${targeting.weaponName}”${mode ? ` — ${mode}` : ''} — kliknij cel na mapie (Esc anuluje).`,
      },
    ];
  }
  const pinned: PinnedNotice[] = [];
  // Legenda śladów stóp (#69, T8b): nowy gracz wziął podgląd własnej trasy
  // za ruch cudzej figury. Same ślady zostają bez podpisu (MG, 23.08), a ta
  // linijka znika po pierwszym marszu i nie wraca w tej przeglądarce.
  if (walkLegendFor) {
    pinned.push({
      key: 'walk-legend',
      tone: 'info',
      title: 'Ślady stóp',
      text: `To trasa „${walkLegendFor}” w tej turze — klik w zielone rusza, w bursztyn (Bieg) i dalej trzeba kliknąć drugi raz w to samo miejsce (Esc odwołuje cel).`,
    });
  }
  return pinned;
}
