import { useEffect, useState } from 'react';
import type { CampaignDetail } from '@vtt/shared';
import { apiGet } from '../../api.js';

export interface CreatorPlayer {
  id: string;
  name: string;
}

/** Gracze otwartej kampanii — MG wybiera z nich właściciela postaci. */
export function useCampaignPlayers(isGm: boolean): CreatorPlayer[] {
  const [players, setPlayers] = useState<CreatorPlayer[]>([]);
  useEffect(() => {
    if (!isGm) return;
    apiGet<CampaignDetail[]>('/api/campaigns')
      .then((campaigns) => {
        const active = campaigns.find((c) => c.open);
        setPlayers(active?.players.map((p) => ({ id: p.id, name: p.name })) ?? []);
      })
      .catch(() => setPlayers([]));
  }, [isGm]);
  return players;
}
