import type { CpredVehicleUpgradeRepeat, VehicleUpgradeEntry, VehicleEntry } from '@vtt/shared';
import { CPRED_VEHICLE_KIND_LABELS, cpredVehicleUpgrade } from '@vtt/shared';
import { useModelOwners } from '../../VehicleArt.js';
import { Stat } from './Stat.js';

export function VehicleStats({ entry }: { entry: VehicleEntry }) {
  return (
    <>
      <Stat label="Rodzaj" value={CPRED_VEHICLE_KIND_LABELS[entry.vehicleKind]} />
      <Stat
        label="PUK"
        value={`${entry.hp}${entry.perRoom ? ' na kajutę' : ''}`}
        hint="Punkty Uszkodzeń Kadłuba — przy zerze pojazd jest Zniszczony (s. 191)."
      />
      <Stat label="Fotele" value={`${entry.seats}${entry.perRoom ? ' na kajutę' : ''}`} />
      <Stat
        label="Szybkość bitewna"
        value={`Ruch ${entry.move}`}
        hint="Ruch pojazdu zastępuje Ruch kierowcy po uruchomieniu (s. 192)."
      />
      {entry.speedKmh ? (
        <Stat label="Szybkość narracyjna" value={`${entry.speedKmh} km/h`} />
      ) : null}
      {entry.motoLevel ? (
        <Stat
          label="Tabor Rodziny"
          value={`od Moto ${entry.motoLevel}`}
          hint="Nomada bierze ten pojazd do Taboru od tego poziomu Moto (s. 162)."
        />
      ) : null}
    </>
  );
}

/** „W garażu: Iskra” pod dużą grafiką modelu — kto już ma takie auto. */
export function VehicleOwnersLine({ entryId }: { entryId: string }) {
  const owners = useModelOwners(entryId);
  if (owners.length === 0) return null;
  return <p className="compendium-vehicle-owners">W garażu: {owners.join(', ')}</p>;
}

/** Etap 68: ulepszenie pojazdu — próg Moto, gdzie się montuje i czego wymaga. */
export function VehicleUpgradeStats({ entry }: { entry: VehicleUpgradeEntry }) {
  const upgrade = cpredVehicleUpgrade(entry.upgradeId);
  if (!upgrade) return null;
  return (
    <>
      <Stat
        label="Wymagany Poziom Moto"
        value={String(upgrade.motoLevel)}
        hint="Od tego poziomu Moto Nomada montuje je w Taborze Rodziny (s. 163)."
      />
      <Stat
        label="Pasuje do"
        value={upgrade.kinds.map((kind) => CPRED_VEHICLE_KIND_LABELS[kind]).join(', ')}
        wide
      />
      {upgrade.requiresReinforced ? (
        <Stat label="Wymaga" value="Wzmocnionej konstrukcji w tym aucie" wide />
      ) : null}
      <Stat
        label="Ile razy"
        value={CPRED_UPGRADE_REPEAT_LABELS[upgrade.repeat]}
        hint="„O ile nie napisano inaczej, dane ulepszenie można zamontować w pojeździe tylko raz” (s. 163)."
      />
      {upgrade.combat ? null : (
        <Stat
          label="Mechanika"
          value="opis przy stole — VTT tego nie liczy"
          hint="Ulepszenie siedzi w aucie jako wiersz z opisem; skutki rozstrzyga MG."
          wide
        />
      )}
    </>
  );
}

const CPRED_UPGRADE_REPEAT_LABELS: Record<CpredVehicleUpgradeRepeat, string> = {
  once: 'raz',
  twice: 'dwa razy (drugie — grube szyby)',
  many: 'wiele razy',
  'small-once': 'wiele razy (motocykl, skuter, żyrokopter — raz)',
};
