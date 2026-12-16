import { cpredItemUpgrade } from '@vtt/shared';

/** Pozycja listy „jak ulepszyć” — w robotach drużyny i w menu MG przy wierszu. */
export interface UpgradeChoice {
  /** Wartość opcji: sposób, a przy amunicji niestandardowej także nabój. */
  value: string;
  upgradeId: string;
  ammoId?: string;
  label: string;
  title: string | undefined;
}

/**
 * Sposoby Ulepszania jako pozycje listy. „Amunicja niestandardowa” wymaga
 * wyboru jednego rodzaju (s. 148), więc rozwija się na osobne pozycje zamiast
 * dokładać drugą listę.
 */
export function upgradeChoices(
  upgradeIds: readonly string[],
  ammo: readonly { id: string; name: string }[],
): UpgradeChoice[] {
  return upgradeIds.flatMap((upgradeId): UpgradeChoice[] => {
    const definition = cpredItemUpgrade(upgradeId);
    const label = definition?.name ?? upgradeId;
    const title = definition?.text;
    if (upgradeId !== 'exoticAmmo') return [{ value: upgradeId, upgradeId, label, title }];
    return ammo.map(({ id, name }) => ({
      value: `${upgradeId}:${id}`,
      upgradeId,
      ammoId: id,
      label: `${label}: ${name}`,
      title,
    }));
  });
}
