import type { VehicleEntry, VehicleUpgradeEntry } from '@vtt/shared';
import {
  CPRED_VEHICLE_KINDS,
  CPRED_VEHICLE_KIND_LABELS,
  CPRED_VEHICLE_UPGRADES,
} from '@vtt/shared';
import { NumberField, SelectField, choices, type EditorFieldsProps } from './controls.js';
import { numberField, numberOrUndefined } from './values.js';

export interface VehicleForm {
  vehicleKind: string;
  vehicleHp: string;
  vehicleSeats: string;
  vehicleMove: string;
  vehicleSpeed: string;
  vehicleMotoLevel: string;
}

export function readVehicle(entry: VehicleEntry | undefined): VehicleForm {
  return {
    vehicleKind: entry?.vehicleKind ?? 'car',
    vehicleHp: numberField(entry?.hp),
    vehicleSeats: numberField(entry?.seats),
    vehicleMove: numberField(entry?.move),
    vehicleSpeed: numberField(entry?.speedKmh),
    vehicleMotoLevel: numberField(entry?.motoLevel),
  };
}

export function writeVehicle(form: VehicleForm): Record<string, unknown> {
  return {
    vehicleKind: form.vehicleKind,
    hp: numberOrUndefined(form.vehicleHp),
    seats: numberOrUndefined(form.vehicleSeats),
    move: numberOrUndefined(form.vehicleMove),
    speedKmh: numberOrUndefined(form.vehicleSpeed),
    motoLevel: numberOrUndefined(form.vehicleMotoLevel),
  };
}

export function VehicleFields(edit: EditorFieldsProps) {
  return (
    <>
      <SelectField
        {...edit}
        name="vehicleKind"
        label="Rodzaj pojazdu"
        block
        options={choices(CPRED_VEHICLE_KINDS, CPRED_VEHICLE_KIND_LABELS)}
      />
      <div className="bot-row-inline">
        <NumberField {...edit} name="vehicleHp" label="PUK" min={1} />
        <NumberField {...edit} name="vehicleSeats" label="Fotele" min={1} />
        <NumberField
          {...edit}
          name="vehicleMove"
          label="Ruch"
          labelTitle="Szybkość bitewna"
          min={0}
        />
      </div>
      <div className="bot-row-inline">
        <NumberField {...edit} name="vehicleSpeed" label="km/h" min={0} />
        <NumberField
          {...edit}
          name="vehicleMotoLevel"
          label="Tabor od Moto"
          labelTitle="Od którego poziomu Moto Nomada weźmie go do Taboru; puste — poza Taborem."
          min={1}
          max={10}
        />
      </div>
    </>
  );
}

export interface VehicleUpgradeForm {
  vehicleUpgradeId: string;
}

export function readVehicleUpgrade(entry: VehicleUpgradeEntry | undefined): VehicleUpgradeForm {
  return { vehicleUpgradeId: entry?.upgradeId ?? CPRED_VEHICLE_UPGRADES[0]!.id };
}

export function writeVehicleUpgrade(form: VehicleUpgradeForm): Record<string, unknown> {
  return { upgradeId: form.vehicleUpgradeId };
}

export function VehicleUpgradeFields(edit: EditorFieldsProps) {
  return (
    <SelectField
      {...edit}
      name="vehicleUpgradeId"
      label="Ulepszenie (s. 163–165)"
      labelTitle="Reguły montażu i mechanika idą za ulepszeniem z podręcznika; nazwa, opis, cena i poziom są tego wpisu."
      block
      options={CPRED_VEHICLE_UPGRADES.map((upgrade) => [
        upgrade.id,
        <>
          {upgrade.name} (Moto {upgrade.motoLevel})
        </>,
      ])}
    />
  );
}
