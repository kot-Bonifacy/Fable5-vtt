import { CPRED_VEHICLE_UPGRADES } from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function VehicleUpgradeFields({ form, patch }: EditorFieldsProps) {
  return (
    <label
      className="bot-field"
      title="Reguły montażu i mechanika idą za ulepszeniem z podręcznika; nazwa, opis, cena i poziom są tego wpisu."
    >
      Ulepszenie (s. 163–165)
      <select
        value={form.vehicleUpgradeId}
        onChange={(event) => patch({ vehicleUpgradeId: event.target.value })}
      >
        {CPRED_VEHICLE_UPGRADES.map((upgrade) => (
          <option key={upgrade.id} value={upgrade.id}>
            {upgrade.name} (Moto {upgrade.motoLevel})
          </option>
        ))}
      </select>
    </label>
  );
}
