import { CPRED_VEHICLE_KINDS, CPRED_VEHICLE_KIND_LABELS } from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function VehicleFields({ form, patch }: EditorFieldsProps) {
  return (
    <>
      <label className="bot-field">
        Rodzaj pojazdu
        <select
          value={form.vehicleKind}
          onChange={(event) => patch({ vehicleKind: event.target.value })}
        >
          {CPRED_VEHICLE_KINDS.map((id) => (
            <option key={id} value={id}>
              {CPRED_VEHICLE_KIND_LABELS[id]}
            </option>
          ))}
        </select>
      </label>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          PUK
          <input
            type="number"
            min={1}
            value={form.vehicleHp}
            onChange={(event) => patch({ vehicleHp: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          Fotele
          <input
            type="number"
            min={1}
            value={form.vehicleSeats}
            onChange={(event) => patch({ vehicleSeats: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline" title="Szybkość bitewna">
          Ruch
          <input
            type="number"
            min={0}
            value={form.vehicleMove}
            onChange={(event) => patch({ vehicleMove: event.target.value })}
          />
        </label>
      </div>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          km/h
          <input
            type="number"
            min={0}
            value={form.vehicleSpeed}
            onChange={(event) => patch({ vehicleSpeed: event.target.value })}
          />
        </label>
        <label
          className="bot-field bot-field--inline"
          title="Od którego poziomu Moto Nomada weźmie go do Taboru; puste — poza Taborem."
        >
          Tabor od Moto
          <input
            type="number"
            min={1}
            max={10}
            value={form.vehicleMotoLevel}
            onChange={(event) => patch({ vehicleMotoLevel: event.target.value })}
          />
        </label>
      </div>
    </>
  );
}
