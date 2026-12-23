import type { ComponentType } from 'react';
import type { CompendiumCategory, CompendiumEntry } from '@vtt/shared';
import { AmmoFields, readAmmo, writeAmmo, type AmmoForm } from './ammo.js';
import { ArmorFields, readArmor, writeArmor, type ArmorForm } from './armor.js';
import { readBase, writeBase, type BaseForm } from './base.js';
import type { EditorFieldsProps } from './controls.js';
import {
  CriticalInjuryFields,
  readCriticalInjury,
  writeCriticalInjury,
  type CriticalInjuryForm,
} from './critical-injury.js';
import { CyberwareFields, readCyberware, writeCyberware, type CyberwareForm } from './cyberware.js';
import { GearFields, readGear, writeGear, type GearForm } from './gear.js';
import {
  NetDefenseFields,
  readNetDefense,
  writeNetDefense,
  type NetDefenseForm,
} from './net-defense.js';
import { ProgramFields, readProgram, writeProgram, type ProgramForm } from './program.js';
import {
  VehicleFields,
  VehicleUpgradeFields,
  readVehicle,
  readVehicleUpgrade,
  writeVehicle,
  writeVehicleUpgrade,
  type VehicleForm,
  type VehicleUpgradeForm,
} from './vehicle.js';
import { WeaponFields, readWeapon, writeWeapon, type WeaponForm } from './weapon.js';

/**
 * Formularz edytora trzyma pola wszystkich rodzajów naraz, więc zmiana
 * kategorii w trakcie pisania niczego nie gubi. Liczby stoją w nim jako
 * tekst — puste pole to „nie ma”, a nie zero.
 */
export type EditorForm = BaseForm &
  WeaponForm &
  AmmoForm &
  ArmorForm &
  CyberwareForm &
  GearForm &
  ProgramForm &
  NetDefenseForm &
  VehicleForm &
  VehicleUpgradeForm &
  CriticalInjuryForm;

export function toForm(entry: CompendiumEntry | undefined): EditorForm {
  const as = <K extends CompendiumCategory>(category: K) =>
    entry?.category === category ? (entry as Extract<CompendiumEntry, { category: K }>) : undefined;
  return {
    ...readBase(entry),
    ...readWeapon(as('weapon')),
    ...readAmmo(as('ammo')),
    ...readArmor(as('armor')),
    ...readCyberware(as('cyberware')),
    ...readGear(as('gear')),
    ...readProgram(as('program')),
    ...readNetDefense(as('netDefense')),
    ...readVehicle(as('vehicle')),
    ...readVehicleUpgrade(as('vehicleUpgrade')),
    ...readCriticalInjury(as('criticalInjury')),
  };
}

interface EntryKind {
  Fields: ComponentType<EditorFieldsProps>;
  write: (form: EditorForm) => Record<string, unknown>;
}

/** Rodzaj wpisu → jego pola i zapis; `null` — edytor zna tylko pola wspólne. */
export const ENTRY_KINDS: Record<CompendiumCategory, EntryKind | null> = {
  weapon: { Fields: WeaponFields, write: writeWeapon },
  ammo: { Fields: AmmoFields, write: writeAmmo },
  attachment: null,
  armor: { Fields: ArmorFields, write: writeArmor },
  gear: { Fields: GearFields, write: writeGear },
  cyberware: { Fields: CyberwareFields, write: writeCyberware },
  program: { Fields: ProgramFields, write: writeProgram },
  netDefense: { Fields: NetDefenseFields, write: writeNetDefense },
  criticalInjury: { Fields: CriticalInjuryFields, write: writeCriticalInjury },
  vehicle: { Fields: VehicleFields, write: writeVehicle },
  vehicleUpgrade: { Fields: VehicleUpgradeFields, write: writeVehicleUpgrade },
  // Etap 83b: zwierzę to wpis domowy z kodu, nie z edytora MG (gatunek).
  animal: null,
};

export function fromForm(
  form: EditorForm,
  existingId: string | undefined,
): Record<string, unknown> {
  return { ...writeBase(form, existingId), ...ENTRY_KINDS[form.category]?.write(form) };
}
