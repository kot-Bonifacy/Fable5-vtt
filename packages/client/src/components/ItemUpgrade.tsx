import { useMemo } from 'react';
import {
  ammoProfilesOf,
  CPRED_ITEM_UPGRADE_PROBLEMS,
  cpredExoticAmmoChoices,
  cpredItemUpgrade,
  cpredItemUpgradeProblem,
  cpredStampItemRow,
  cpredUpgradesForTarget,
  type CpredItemRow,
  type CpredUpgradeSubject,
} from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { notifyRefusal } from '../notices.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { newRowId } from '../row-id.js';
import { upgradeChoices, type UpgradeChoice } from '../upgrade-choices.js';

/**
 * Ulepszanie Technika na wierszu karty (etap 71d1, G14–G16; s. 148).
 *
 * Każdy widzi plakietkę ulepszenia, które rzecz już niesie — z tym, co VTT
 * z nim liczy, w dymku. MG wpisuje stempel ręką (menu „Ulepszenie…”, jak
 * „+1 OB” przy pancerzu); Test Technika stempluje tą samą `cpredStampItemRow`,
 * która ze stosu ulepsza jedną sztukę. Listę sposobów daje
 * `cpredUpgradesForTarget` — ta sama, której pyta serwer.
 */
export function ItemUpgrade<T extends CpredItemRow>({
  subject,
  onStamp,
}: {
  subject: CpredUpgradeSubject;
  /** Zapis: dostaje przeróbkę listy, na której stoi ten wiersz. */
  onStamp: (stamp: (rows: readonly T[]) => T[]) => void;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const entries = useCompendiumStore((s) => s.entries);
  const ammoName = subject.row.upgradeAmmoId ? entries[subject.row.upgradeAmmoId]?.name : undefined;
  const upgradeIds = isGm ? cpredUpgradesForTarget(subject) : [];
  const picksAmmo = upgradeIds.includes('exoticAmmo');
  const resolved = subject.kind === 'weapon' ? subject.resolved : null;
  const ammo = useMemo(
    () =>
      picksAmmo ? cpredExoticAmmoChoices(ammoProfilesOf(Object.values(entries)), resolved) : [],
    [picksAmmo, entries, resolved],
  );
  const current = subject.row.upgrade ? cpredItemUpgrade(subject.row.upgrade) : null;
  if (current) {
    return (
      <span
        className="item-upgrade-chip"
        title={`Ulepszanie Technika: ${current.text}${current.vtt ? ` VTT: ${current.vtt}.` : ''}`}
      >
        ⚙ {current.name}
        {ammoName ? `: ${ammoName}` : ''}
      </span>
    );
  }
  if (!isGm) return null;
  const options = upgradeChoices(upgradeIds, ammo);
  if (options.length === 0) return null;

  function stamp({ upgradeId, ammoId }: UpgradeChoice) {
    const problem = cpredItemUpgradeProblem(upgradeId, subject);
    if (problem) {
      notifyRefusal('character', CPRED_ITEM_UPGRADE_PROBLEMS[problem]);
      return;
    }
    onStamp((rows) => cpredStampItemRow(rows, subject.row.id, upgradeId, newRowId, ammoId));
  }

  return (
    <select
      className="item-upgrade-select"
      value=""
      aria-label={`Ulepszenie Technika: ${subject.row.name}`}
      title="Ulepszanie Technika (s. 148) — przedmiot ulepsza się tylko raz."
      onChange={(event) => {
        const choice = options.find((option) => option.value === event.target.value);
        if (choice) stamp(choice);
      }}
    >
      <option value="">Ulepszenie…</option>
      {options.map((option) => (
        <option key={option.value} value={option.value} title={option.title}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
