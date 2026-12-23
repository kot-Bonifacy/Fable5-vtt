import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { CPRED_MEDICINE_ABILITY, type CpredMedicine, cpredMedicineProblem } from './medtech.js';
import { CPRED_MOTO_ABILITY, type CpredFleetRow } from './nomad.js';
import { type CpredRoleSheet, cpredRoleAbilityRank } from './ranks.js';
import { type CpredSpecialtyProblem, cpredSpecialtySpent } from './specialties.js';
import {
  CPRED_FABRICATION_ABILITY,
  type CpredFabrication,
  cpredFabricationProblem,
} from './tech.js';

/**
 * Both allocations judged against the rank the sheet actually carries.
 *
 * `applyCharacterPatch` can only check shapes and ceilings — the patch may
 * raise the rank, lower it, or not mention it at all — so the purse is counted
 * here, against the merged sheet, exactly where the answer is knowable. Null
 * means both fit.
 */
export function cpredSpecialtiesProblem(
  data: CpredRoleSheet & Pick<CpredCharacterData, 'medicine' | 'fabrication'>,
  registry: CpredRegistry,
): CpredSpecialtyProblem | null {
  return (
    cpredMedicineProblem(
      data.medicine,
      cpredRoleAbilityRank(data, registry, CPRED_MEDICINE_ABILITY),
    ) ??
    cpredFabricationProblem(
      data.fabrication,
      cpredRoleAbilityRank(data, registry, CPRED_FABRICATION_ABILITY),
    )
  );
}

/**
 * Zdejmuje z karty sakiewkę Zdolności, której karta już nie ma (etap 30b/30d).
 *
 * MG zmienia `roleId` zwykłą łatą — od 29a to dla niego pole jak każde inne,
 * inaczej niż u gracza, gdzie `character:role-change` odkłada starą Rolę do
 * `formerRoles` i Zdolność zostaje znaleziona. Bez tego odłożenia przydział
 * przeżywa Zdolność, a `cpredSpecialtiesProblem` i `cpredFleetSheetProblem`
 * odrzucają wtedy **każdą** kolejną łatę karty zdaniem „Ta postać nie ma tej
 * Zdolności Specjalnej" — łącznie z tą, która Rolę zmienia. Tak to wyszło przy
 * oględzinach: Medyka z wydanymi punktami Specjalizacji nie dało się zrobić
 * niczym innym, a zdanie odmowy mówiło o Specjalizacji, nie o Roli.
 *
 * Punkty bez Zdolności, która je kupiła, nie są punktami, więc schodzą. Przy
 * wieloklasowości nie schodzi nic: tam Zdolność wciąż się znajduje i żaden
 * z trzech warunków niżej nie jest spełniony.
 */
export function cpredDropOrphanedRolePurses<
  T extends CpredRoleSheet & Pick<CpredCharacterData, 'medicine' | 'fabrication' | 'fleet'>,
>(data: T, registry: CpredRegistry): T {
  const orphaned = (ability: string): boolean =>
    cpredRoleAbilityRank(data, registry, ability) === null;
  const patch: Partial<T> = {};
  if (cpredSpecialtySpent(data.medicine) > 0 && orphaned(CPRED_MEDICINE_ABILITY))
    (patch as { medicine: CpredMedicine }).medicine = {};
  if (cpredSpecialtySpent(data.fabrication) > 0 && orphaned(CPRED_FABRICATION_ABILITY))
    (patch as { fabrication: CpredFabrication }).fabrication = {};
  if (data.fleet.length > 0 && orphaned(CPRED_MOTO_ABILITY))
    (patch as { fleet: CpredFleetRow[] }).fleet = [];
  return Object.keys(patch).length === 0 ? data : { ...data, ...patch };
}
