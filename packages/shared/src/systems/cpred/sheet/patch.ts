import { readCpredCreature } from '../animals.js';
import { readCpredBackupCalls } from '../backuplog.js';
import { cpredIsBareHandsRow } from '../barehands.js';
import { readCpredEmpOff } from '../chromeemp.js';
import { cpredChromeModOf } from '../chromestats.js';
import { readCpredContainer } from '../container.js';
import { readCpredCryo, readCpredCryoUsed } from '../cryo.js';
import {
  CYBERWARE_SLOTS_MAX,
  HUMANITY_MAX_PENALTY_BORGWARE,
  HUMANITY_MIN,
  isCyberwareBodySlot,
  isCyberwareInstall,
  isCyberwareLimb,
  isCyberwareType,
} from '../cyberware.js';
import { cpredIsChromeWeaponKey } from '../cyberweapons.js';
import { isCpredDrugId, readCpredChems } from '../drugs.js';
import { isHousingOption, isLifestyleLevel } from '../economy.js';
import { readCpredCounterHaggle, readCpredDebts, readCpredHaggleOpponent } from '../haggling.js';
import { isValidCompendiumId } from '../ids.js';
import { validateLifepath } from '../lifepath.js';
import { cpredGearLightProfile } from '../lightgear.js';
import {
  ARMOR_LOCATIONS,
  ARMOR_PENALTY_MIN,
  ARMOR_SP_MAX,
  type ArmorLocation,
} from '../locations.js';
import { isCpredKeyId } from '../lock.js';
import { cpredReadPharmaPicks, isPharmaceuticalId } from '../pharma.js';
import {
  CPRED_COMBAT_AWARENESS_PROBLEMS,
  CPRED_SPECIALTY_PROBLEMS,
  cpredCombatAwarenessProblem,
  cpredFabricationProblem,
  cpredMedicineProblem,
  readCpredCombatAwareness,
  readCpredFabrication,
  readCpredFleet,
  readCpredFormerRoles,
  readCpredHaggle,
  readCpredMedicine,
  readCpredTeam,
} from '../roleability.js';
import { readCpredFans } from '../rolefans.js';
import { readCpredPublications, readCpredRumourWeek } from '../rolerumours.js';
import { readCpredSandevistan } from '../sandevistan.js';
import { isCpredScopeSight } from '../scopesight.js';
import { sanitizeStatBlock } from '../statblock.js';
import { CPRED_STAT_EFFECTS_MAX, readCpredStatEffects } from '../stateffects.js';
import { readCpredWoundSuspension } from '../woundsuspension.js';
import type { CpredCharacterData, CpredRecovery } from './data.js';
import { validateCyberdeck } from './deck.js';
import { readCpredHarvestTried, readCpredKnownChips, readGearAmmo } from './gear-rows.js';
import { CPRED_HANDS } from './hands.js';
import { validateCriticalInjuries } from './injury-rows.js';
import {
  CPRED_ANTIBIOTIC_DAYS,
  DEATH_SAVES_MAX,
  EDDIES_MAX,
  IMPROVEMENT_POINTS_MAX,
  ITEM_FIELD_MAX_LENGTH,
  ITEM_QTY_MAX,
  NOTES_MAX_LENGTH,
  ROLE_RANK_MAX,
  ROLE_RANK_MIN,
  SHEET_LINE_MAX_LENGTH,
} from './limits.js';
import {
  isInteger,
  issue,
  readStash,
  validateRows,
  validateText,
  type CpredValidationIssue,
} from './readers.js';
import type { CpredRegistry } from './registry.js';
import { validateReputationSources } from './reputation-rows.js';
import type { CpredArmorRow, CpredCyberwareRow, CpredGearRow, CpredWeaponRow } from './rows.js';
import { validateSkills, validateSkillSpecialties, validateStats } from './skill-fields.js';
import {
  readAttachmentAmmo,
  readAttachmentAmmoId,
  readAttachmentIds,
  readWeaponAmmo,
} from './weapon-rows.js';

/** Validates every recognized top-level key, collecting problems as it goes. */
export function collectCharacterDataPatch(
  raw: unknown,
  registry: CpredRegistry,
): { patch: Partial<CpredCharacterData>; issues: CpredValidationIssue[] } {
  const issues: CpredValidationIssue[] = [];
  if (typeof raw !== 'object' || raw === null) {
    return { patch: {}, issues: [issue('data', 'Nieprawidłowe dane karty.')] };
  }
  const input = raw as Record<string, unknown>;
  const patch: Partial<CpredCharacterData> = {};

  if ('stats' in input) {
    const stats = validateStats(input.stats, issues);
    if (stats) patch.stats = stats;
  }
  for (const key of ['hpCurrent', 'luckCurrent'] as const) {
    if (key in input) {
      const value = input[key];
      // Upper bounds depend on stats and are clamped in normalizeCharacterData.
      if (!isInteger(value) || value < 0 || value > 999) {
        issues.push(issue(key, 'Wartość musi być liczbą całkowitą od 0 w górę.'));
      } else {
        patch[key] = value;
      }
    }
  }
  if ('humanityCurrent' in input) {
    const value = input.humanityCurrent;
    // The one pool with a negative floor (s. 232) — see the field's comment.
    if (!isInteger(value) || value < HUMANITY_MIN || value > 999) {
      issues.push(
        issue('humanityCurrent', `Człowieczeństwo musi być liczbą całkowitą od ${HUMANITY_MIN}.`),
      );
    } else {
      patch.humanityCurrent = value;
    }
  }
  if ('roleId' in input) {
    if (input.roleId === null) {
      patch.roleId = null;
    } else if (typeof input.roleId !== 'string' || !registry.roleIds.has(input.roleId)) {
      issues.push(issue('roleId', 'Nieznana rola.'));
    } else {
      patch.roleId = input.roleId;
    }
  }
  if ('roleAbilityRank' in input) {
    const value = input.roleAbilityRank;
    if (!isInteger(value) || value < ROLE_RANK_MIN || value > ROLE_RANK_MAX) {
      issues.push(
        issue(
          'roleAbilityRank',
          `Ranga zdolności roli musi być liczbą od ${ROLE_RANK_MIN} do ${ROLE_RANK_MAX}.`,
        ),
      );
    } else {
      patch.roleAbilityRank = value;
    }
  }
  // Stage 29b: shape only. Whether a Role appears twice, or is one the registry
  // does not know, is judged against the **merged** sheet (`cpredRolesProblem`)
  // — a patch may move `roleId` and this list in one write, and neither half
  // answers the question alone.
  if ('formerRoles' in input) {
    if (!Array.isArray(input.formerRoles)) {
      issues.push(issue('formerRoles', 'Poprzednie Role muszą być listą.'));
    } else {
      patch.formerRoles = readCpredFormerRoles(input.formerRoles);
    }
  }
  if ('combatAwareness' in input) {
    // Shape and ladders only. Whether the Solo can *afford* the allocation
    // depends on a rank this function cannot see — the patch may not carry it —
    // so the pool is judged where the change is made, against the stored sheet
    // (`cpredCombatAwarenessProblem` with a real rank). Here a spend that is
    // simply not a legal number is refused, and everything else is let through
    // so an old sheet still opens after the GM lowers a rank underneath it.
    const raw = input.combatAwareness;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('combatAwareness', 'Przydział Zmysłu Walki musi być obiektem.'));
    } else {
      const problem = cpredCombatAwarenessProblem(readCpredCombatAwareness(raw), ROLE_RANK_MAX);
      if (problem !== null) {
        issues.push(issue('combatAwareness', CPRED_COMBAT_AWARENESS_PROBLEMS[problem]));
      } else {
        patch.combatAwareness = readCpredCombatAwareness(raw);
      }
    }
  }
  // Stage 30b: shape and per-Specialty ceilings only, for the same reason the
  // block above stops short of the pool — the rank may not be in this patch.
  // `cpredSpecialtiesProblem` finishes the job against the merged sheet.
  if ('medicine' in input) {
    const raw = input.medicine;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('medicine', 'Przydział Medycyny musi być obiektem.'));
    } else {
      const problem = cpredMedicineProblem(readCpredMedicine(raw), ROLE_RANK_MAX);
      if (problem !== null) issues.push(issue('medicine', CPRED_SPECIALTY_PROBLEMS[problem]));
      else patch.medicine = readCpredMedicine(raw);
    }
  }
  if ('fabrication' in input) {
    const raw = input.fabrication;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('fabrication', 'Przydział Twórcy musi być obiektem.'));
    } else {
      const problem = cpredFabricationProblem(readCpredFabrication(raw), ROLE_RANK_MAX);
      if (problem !== null) issues.push(issue('fabrication', CPRED_SPECIALTY_PROBLEMS[problem]));
      else patch.fabrication = readCpredFabrication(raw);
    }
  }
  // Stage 30c: the roster's shape only. Whether the rank pays for this many
  // employees is decided against the merged sheet (`cpredTeamProblem`), for the
  // same reason the two purses above stop short — and in practice this path is
  // closed anyway: `character:update` refuses a patch that carries `team`.
  if ('team' in input) {
    if (!Array.isArray(input.team)) {
      issues.push(issue('team', 'Zespół musi być listą.'));
    } else {
      patch.team = readCpredTeam(input.team);
    }
  }
  // Stage 30d: the Tabor's shape only. Whether the rank pays for this many
  // rows is decided against the merged sheet (`cpredFleetProblem`), for the
  // same reason the three purses above stop short — the rank may not be here.
  if ('fleet' in input) {
    if (!Array.isArray(input.fleet)) {
      issues.push(issue('fleet', 'Tabor Rodziny musi być listą.'));
    } else {
      patch.fleet = readCpredFleet(input.fleet);
    }
  }
  // A struck bargain never arrives by patch — `character:update` refuses one
  // that carries it — but an old sheet read back from the database does.
  if ('haggle' in input) patch.haggle = readCpredHaggle(input.haggle);
  // Etap 71e: cztery pola handlu pisze wyłącznie silnik — `character:update`
  // odmawia łaty z nimi; tu tylko czytniki, które przyjmą starą kartę.
  if ('haggleOpponent' in input)
    patch.haggleOpponent = readCpredHaggleOpponent(input.haggleOpponent);
  if ('counterHaggle' in input) patch.counterHaggle = readCpredCounterHaggle(input.counterHaggle);
  if ('debts' in input) patch.debts = readCpredDebts(input.debts);
  if ('halfLaterClosed' in input) patch.halfLaterClosed = input.halfLaterClosed === true;
  if ('fleetGift' in input) {
    patch.fleetGift =
      typeof input.fleetGift === 'string' &&
      input.fleetGift.length > 0 &&
      input.fleetGift.length <= 120
        ? input.fleetGift
        : null;
  }
  // Etap 71d2: oba pola pisze wyłącznie `character:cryo` — `character:update`
  // odmawia łaty z nimi; tu tylko czytnik, który przyjmie starą kartę.
  if ('cryoPumpGranted' in input) patch.cryoPumpGranted = input.cryoPumpGranted === true;
  // Etap 79d1 (B4): pamięć czipów pisze serwer (montaż, wyjęcie) i MG.
  if ('knownChips' in input) patch.knownChips = readCpredKnownChips(input.knownChips);
  // Etap 80: pamięć nieudanych wycięć pisze serwer (`chrome:cut`).
  if ('harvestTried' in input) {
    const tried = readCpredHarvestTried(input.harvestTried);
    patch.harvestTried = tried.length > 0 ? tried : undefined;
  }
  if ('cryo' in input) patch.cryo = readCpredCryo(input.cryo);
  // Etap 79f (G5): stan Sandevistana pisze `character:sandevistan` i zegar.
  if ('sandevistan' in input) patch.sandevistan = readCpredSandevistan(input.sandevistan);
  // Etap 79g2 (G2): stan „wyłączone EMP” pisze serwer razem ze statusem figury.
  if ('empOff' in input) patch.empOff = readCpredEmpOff(input.empOff);
  // Etap 71f: cztery pola Ról pisze wyłącznie silnik — `character:update`
  // odmawia łaty z nimi; tu tylko czytniki, które przyjmą starą kartę.
  if ('fans' in input) patch.fans = readCpredFans(input.fans);
  // Etap 71g1 (D2): wybory Farmaceutyków pisze wyłącznie `character:pharma-pick`.
  if ('pharmaPicks' in input) {
    patch.pharmaPicks = cpredReadPharmaPicks(input.pharmaPicks);
  }
  if ('rumourWeek' in input) patch.rumourWeek = readCpredRumourWeek(input.rumourWeek);
  if ('publications' in input) patch.publications = readCpredPublications(input.publications);
  if ('backupCalls' in input) patch.backupCalls = readCpredBackupCalls(input.backupCalls);
  if ('skills' in input) {
    const skills = validateSkills(input.skills, registry, issues);
    if (skills) patch.skills = skills;
  }
  if ('skillSpecialties' in input) {
    const specialties = validateSkillSpecialties(input.skillSpecialties, registry, issues);
    if (specialties) patch.skillSpecialties = specialties;
  }
  if ('weapons' in input) {
    // Etap 47b: stałe wiersze gołych rąk nie jadą łatą — dokłada je
    // `normalizeCharacterData`, więc klient nie przemianuje ich ani nie usunie.
    const weaponsInput = Array.isArray(input.weapons)
      ? (input.weapons as unknown[]).filter(
          (row) =>
            !(
              typeof row === 'object' &&
              row !== null &&
              typeof (row as { id?: unknown }).id === 'string' &&
              cpredIsBareHandsRow((row as { id: string }).id)
            ),
        )
      : input.weapons;
    const weapons = validateRows<CpredWeaponRow>(weaponsInput, 'weapons', issues, (base, row) => {
      const damage = validateText(
        row.damage ?? '',
        'weapons',
        'Obrażenia',
        ITEM_FIELD_MAX_LENGTH,
        issues,
      );
      const ammo = readWeaponAmmo(row, issues);
      const rof = validateText(row.rof ?? '', 'weapons', 'LA', ITEM_FIELD_MAX_LENGTH, issues);
      if (damage === undefined || ammo === undefined || rof === undefined) return undefined;
      // Stage 16g: which *kind* of round is in the magazine, as a reference to
      // the catalogue. Kept apart from `ammoType` on purpose — that one is the
      // calibre printed on the sheet („Karabinowa"), and „Amunicja zapalająca do
      // karabinu" is both at once.
      const ammoId =
        typeof row.ammoId === 'string' && isValidCompendiumId(row.ammoId) ? row.ammoId : undefined;
      // Stage 31: what is bolted to the gun, and what the bolted-on weapon has
      // left in it. Both are dropped whole when malformed rather than repaired
      // — a half-read attachment list would silently free a slot somebody paid
      // 500 ed for.
      const attachmentIds = readAttachmentIds(row.attachmentIds, issues);
      if (attachmentIds === undefined) return undefined;
      const attachmentAmmo = readAttachmentAmmo(row.attachmentAmmo, issues);
      if (attachmentAmmo === undefined) return undefined;
      const attachmentAmmoId = readAttachmentAmmoId(row.attachmentAmmoId, issues);
      if (attachmentAmmoId === undefined) return undefined;
      return {
        ...base,
        damage,
        ...ammo,
        rof,
        ...(ammoId ? { ammoId } : {}),
        ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        ...(Object.keys(attachmentAmmo).length > 0 ? { attachmentAmmo } : {}),
        ...(Object.keys(attachmentAmmoId).length > 0 ? { attachmentAmmoId } : {}),
        ...(row.jammed === true ? { jammed: true } : {}),
        ...(isCpredScopeSight(row.sightOn) ? { sightOn: row.sightOn } : {}),
        ...(cpredIsChromeWeaponKey(row.chromeWeapon) ? { chromeWeapon: row.chromeWeapon } : {}),
        ...(readStash(row.stash) ? { stash: row.stash as string } : {}),
      };
    });
    if (weapons) patch.weapons = weapons;
  }
  // Etap 41. Trójstanowe pole, więc czyta się je trójstanowo: `null` przechodzi
  // jako „puste ręce", napis jako id wiersza, a **cokolwiek innego** (w tym
  // brak klucza) zostawia pole nietknięte, czyli przy regule domyślnej. Id nie
  // jest tu sprawdzane wobec listy broni — wiersz może zniknąć później, a
  // odpowiedź na „czy on to nadal ma" należy do `cpredDrawnWeapon`, nie do
  // parsera, który widzi jedną kartę w jednej chwili.
  // Etap 41. Pole trójstanowe, więc czyta się je trójstanowo: tablica przechodzi
  // (pusta znaczy „puste ręce"), a brak klucza albo śmieć zostawia je nietknięte,
  // czyli przy „nikt nie pytał". Id nie są tu sprawdzane wobec listy broni —
  // wiersz może zniknąć później, a odpowiedź na „czy on to nadal trzyma" należy
  // do `cpredDrawnWeapons`, nie do parsera, który widzi jedną kartę w jednej chwili.
  if ('drawnWeaponRowIds' in input) {
    const value = input.drawnWeaponRowIds;
    if (Array.isArray(value) && value.every((row) => typeof row === 'string' && row.length > 0)) {
      patch.drawnWeaponRowIds = value.slice(0, CPRED_HANDS) as string[];
    }
  }
  // Tryb wzroku (29.11.2026): tylko znany tryb; śmieć znaczy brak pola.
  if (
    'visionMode' in input &&
    (input.visionMode === 'normal' ||
      input.visionMode === 'night' ||
      input.visionMode === 'thermal')
  ) {
    patch.visionMode = input.visionMode;
  }
  // Etap 63b: tylko prawdziwa wartość logiczna; śmieć zostawia domyślne „tak”.
  if ('autoDodge' in input && typeof input.autoDodge === 'boolean') {
    patch.autoDodge = input.autoDodge;
  }
  // Etap 66h2: tylko prawdziwa wartość logiczna; śmieć zostawia pole nietknięte.
  if ('medicalService' in input && typeof input.medicalService === 'boolean') {
    patch.medicalService = input.medicalService;
  }
  if ('repairService' in input && typeof input.repairService === 'boolean') {
    patch.repairService = input.repairService;
  }
  if ('armor' in input) {
    const armor = validateRows<CpredArmorRow>(input.armor, 'armor', issues, (base, row) => {
      const sp = row.sp ?? 0;
      if (!isInteger(sp) || sp < 0 || sp > ARMOR_SP_MAX) {
        issues.push(issue('armor', `OB pancerza musi być liczbą od 0 do ${ARMOR_SP_MAX}.`));
        return undefined;
      }
      // Ablated SP defaults to undamaged armor — rows written before stage 15
      // simply had no current value.
      const spCurrent = row.spCurrent ?? sp;
      if (!isInteger(spCurrent) || spCurrent < 0 || spCurrent > ARMOR_SP_MAX) {
        issues.push(issue('armor', `Bieżące OB musi być liczbą od 0 do ${ARMOR_SP_MAX}.`));
        return undefined;
      }
      const location = (ARMOR_LOCATIONS as readonly unknown[]).includes(row.location)
        ? (row.location as ArmorLocation)
        : 'body';
      const penalty = row.penalty;
      if (penalty !== undefined && penalty !== null) {
        if (!isInteger(penalty) || penalty > 0 || penalty < ARMOR_PENALTY_MIN) {
          issues.push(
            issue('armor', `Kara pancerza musi być liczbą od ${ARMOR_PENALTY_MIN} do 0.`),
          );
          return undefined;
        }
      }
      const bodge = row.fieldRepair as
        | {
            restoredFrom?: unknown;
            minutes?: unknown;
            expiresAtRound?: unknown;
            expiresAtMinute?: unknown;
          }
        | undefined;
      return {
        ...base,
        sp,
        spCurrent: Math.min(spCurrent, sp),
        ...(bodge &&
        isInteger(bodge.restoredFrom) &&
        bodge.restoredFrom >= 0 &&
        bodge.restoredFrom <= ARMOR_SP_MAX &&
        isInteger(bodge.minutes) &&
        bodge.minutes > 0
          ? {
              fieldRepair: {
                restoredFrom: bodge.restoredFrom,
                minutes: bodge.minutes,
                ...(isInteger(bodge.expiresAtRound) && bodge.expiresAtRound >= 0
                  ? { expiresAtRound: bodge.expiresAtRound }
                  : {}),
                ...(isInteger(bodge.expiresAtMinute) && bodge.expiresAtMinute >= 0
                  ? { expiresAtMinute: bodge.expiresAtMinute }
                  : {}),
              },
            }
          : {}),
        ...(row.fieldRepairSpent === true ? { fieldRepairSpent: true as const } : {}),
        location,
        ...(row.coversHead === true && location === 'body' ? { coversHead: true as const } : {}),
        ...(row.equipped === false ? { equipped: false } : {}),
        ...(isInteger(penalty) && penalty < 0 ? { penalty } : {}),
      };
    });
    if (armor) patch.armor = armor;
  }
  if ('criticalInjuries' in input) {
    const injuries = validateCriticalInjuries(input.criticalInjuries, issues);
    if (injuries) patch.criticalInjuries = injuries;
  }
  // Etap 39. Lista przechodzi przez czytnik z `stateffects.ts`, ten sam, którym
  // czyta się ją z bazy: wiersze pisze silnik, więc zepsuty odpada po cichu.
  // Odmowa **kto** ma prawo je pisać nie stoi tutaj, tylko w `character:update`
  // — walidator nie zna roli, a `applyCharacterPatch` służy też serwerowi.
  if ('statEffects' in input) {
    if (!Array.isArray(input.statEffects)) {
      issues.push(issue('statEffects', 'Nieprawidłowy format listy efektów.'));
    } else if (input.statEffects.length > CPRED_STAT_EFFECTS_MAX) {
      issues.push(
        issue('statEffects', `Za dużo efektów czasowych (limit ${CPRED_STAT_EFFECTS_MAX}).`),
      );
    } else {
      patch.statEffects = readCpredStatEffects(input.statEffects);
    }
  }
  // Stym (12.09.2026). Ten sam czytnik co przy odczycie z bazy; prawo do zapisu
  // rozstrzyga `character:update` (odmowa dla wszystkich), nie walidator.
  if ('woundSuspension' in input) {
    if (input.woundSuspension === null) {
      patch.woundSuspension = null;
    } else {
      const suspension = readCpredWoundSuspension(input.woundSuspension);
      if (suspension) patch.woundSuspension = suspension;
      else issues.push(issue('woundSuspension', 'Nieprawidłowy zapis zawieszenia kar.'));
    }
  }
  // Etap 59b. Ten sam czytnik co przy odczycie z bazy; prawo do zapisu
  // rozstrzyga `character:update` (odmowa dla wszystkich), nie walidator.
  if ('chems' in input) patch.chems = readCpredChems(input.chems);
  if ('deathSaves' in input) {
    const value = input.deathSaves;
    if (!isInteger(value) || value < 0 || value > DEATH_SAVES_MAX) {
      issues.push(
        issue('deathSaves', `Liczba Testów Przeżywalności musi być od 0 do ${DEATH_SAVES_MAX}.`),
      );
    } else {
      patch.deathSaves = value;
    }
  }
  if ('deathSaveHits' in input) {
    const value = input.deathSaveHits;
    if (!isInteger(value) || value < 0 || value > DEATH_SAVES_MAX) {
      issues.push(
        issue(
          'deathSaveHits',
          `Liczba trafień Śmiertelnie Rannego musi być od 0 do ${DEATH_SAVES_MAX}.`,
        ),
      );
    } else {
      patch.deathSaveHits = value;
    }
  }
  if ('gear' in input) {
    const gear = validateRows<CpredGearRow>(input.gear, 'gear', issues, (base, row) => {
      const qty = row.qty ?? 1;
      if (!isInteger(qty) || qty < 0 || qty > ITEM_QTY_MAX) {
        issues.push(issue('gear', `Ilość musi być liczbą od 0 do ${ITEM_QTY_MAX}.`));
        return undefined;
      }
      // Nieznane id środka jest **upuszczane**, a nie odrzucane: wiersz zostaje
      // zwykłym ekwipunkiem i karta nadal się zapisuje. Ten sam kompromis co
      // przy polach cyborgizacji niżej — kartę psuje się raz, a czyta stale.
      const consumable =
        typeof row.consumable === 'string' &&
        (isPharmaceuticalId(row.consumable) || isCpredDrugId(row.consumable))
          ? row.consumable
          : undefined;
      // Pudełko z zepsutym opisem zostaje zwykłym wierszem — jak `consumable`.
      const ammo = readGearAmmo(row.ammo);
      // Klucz z zepsutym uchwytem też: wiersz zostaje, tylko niczego nie otwiera.
      const key = isCpredKeyId(row.key) ? row.key : undefined;
      // Etap 59a: „podłączona” ma sens tylko przy egzoszkielecie.
      const connected =
        row.connected === true && cpredChromeModOf(base, 'gear')?.needsConnected === true;
      // „Zapalona” ma sens tylko przy czymś, co świeci.
      const lit = row.lit === true && cpredGearLightProfile(base) !== null;
      // Etap 71d2: zużyte ładunki — tylko przy kriopompie.
      const cryoUsed = readCpredCryoUsed(base, row.cryoUsed);
      // Etap 79d1 (B4): Umiejętność czipu — tylko przy Czipie Umiejętności.
      const skillId =
        typeof row.skillId === 'string' &&
        registry.skillIds.has(row.skillId) &&
        cpredChromeModOf(base, 'cyberware')?.skillChip
          ? row.skillId
          : undefined;
      return {
        ...base,
        qty,
        ...(readStash(row.stash) ? { stash: row.stash as string } : {}),
        ...(row.dirty === true && base.compendiumId ? { dirty: true as const } : {}),
        ...(row.fittingPaid === true && row.dirty !== true && base.compendiumId
          ? { fittingPaid: true as const }
          : {}),
        ...(cryoUsed !== undefined ? { cryoUsed } : {}),
        ...(skillId ? { skillId } : {}),
        ...(consumable ? { consumable } : {}),
        ...(ammo ? { ammo } : {}),
        ...(key ? { key } : {}),
        ...(connected ? { connected: true as const } : {}),
        ...(lit ? { lit: true as const } : {}),
      };
    });
    if (gear) patch.gear = gear;
  }
  if ('recovery' in input) {
    const raw = input.recovery;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('recovery', 'Stan leczenia musi być obiektem.'));
    } else {
      const row = raw as Partial<CpredRecovery>;
      const days = row.antibioticDays ?? 0;
      if (!isInteger(days) || days < 0 || days > CPRED_ANTIBIOTIC_DAYS) {
        issues.push(
          issue('recovery', `Dni antybiotyku muszą być liczbą od 0 do ${CPRED_ANTIBIOTIC_DAYS}.`),
        );
      } else {
        patch.recovery = { stabilized: row.stabilized === true, antibioticDays: days };
      }
    }
  }
  if ('cyberware' in input) {
    const cyberware = validateRows<CpredCyberwareRow>(
      input.cyberware,
      'cyberware',
      issues,
      (base, row) => {
        // Every field here is optional and dropped when malformed rather than
        // refused: rows written before stage 23a have none of them, and a row
        // that lost its slot count is still a piece of chrome on the sheet.
        const slots = row.slots;
        const slotCost = row.slotCost;
        const penalty = row.humanityMaxPenalty;
        const loss = row.humanityLoss;
        return {
          ...base,
          ...(isCyberwareType(row.type) ? { type: row.type } : {}),
          ...(isCyberwareInstall(row.install) ? { install: row.install } : {}),
          ...(isCyberwareBodySlot(row.bodySlot) ? { bodySlot: row.bodySlot } : {}),
          ...(row.foundation === true ? { foundation: true as const } : {}),
          ...(isInteger(slots) && slots >= 0 && slots <= CYBERWARE_SLOTS_MAX ? { slots } : {}),
          ...(isInteger(slotCost) && slotCost >= 0 && slotCost <= CYBERWARE_SLOTS_MAX
            ? { slotCost }
            : {}),
          ...(isInteger(penalty) && penalty > 0 && penalty <= HUMANITY_MAX_PENALTY_BORGWARE
            ? { humanityMaxPenalty: penalty }
            : {}),
          ...(isInteger(loss) && loss >= 0 && loss <= 999 ? { humanityLoss: loss } : {}),
          // Etap 76a: miejsce na ciele i czipy — kopiowane z wpisu przy montażu.
          ...(isCyberwareLimb(row.limb) && row.limb !== 'any' ? { limb: row.limb } : {}),
          ...(row.chip === true ? { chip: true as const } : {}),
          ...(isInteger(row.chipSockets) &&
          row.chipSockets > 0 &&
          row.chipSockets <= CYBERWARE_SLOTS_MAX
            ? { chipSockets: row.chipSockets }
            : {}),
          ...(isCyberwareType(row.slotFamily) && row.slotFamily !== row.type
            ? { slotFamily: row.slotFamily }
            : {}),
          ...(row.paired === true ? { paired: true as const } : {}),
          // Etap 79d1: kończyna biologiczna (B3) i gniazda z System nasłuchowego (B5).
          ...(row.bioLimb === true ? { bioLimb: true as const } : {}),
          ...(isInteger(row.extraSlots) &&
          row.extraSlots > 0 &&
          row.extraSlots <= CYBERWARE_SLOTS_MAX &&
          isCyberwareType(row.extraSlotsFamily)
            ? { extraSlots: row.extraSlots, extraSlotsFamily: row.extraSlotsFamily }
            : {}),
          // Etap 59a: nieznana Umiejętność odpada, jak każde pole wyżej.
          ...(typeof row.skillId === 'string' && registry.skillIds.has(row.skillId)
            ? { skillId: row.skillId }
            : {}),
        };
      },
    );
    if (cyberware) patch.cyberware = cyberware;
  }
  if ('eddies' in input) {
    const value = input.eddies;
    if (!isInteger(value) || value < 0 || value > EDDIES_MAX) {
      issues.push(issue('eddies', `Eurodolce muszą być liczbą od 0 do ${EDDIES_MAX}.`));
    } else {
      patch.eddies = value;
    }
  }
  if ('lifestyle' in input) {
    const raw = input.lifestyle;
    if (raw === null) {
      patch.lifestyle = null;
    } else if (typeof raw === 'object') {
      const row = raw as Record<string, unknown>;
      if (isLifestyleLevel(row.level) && isHousingOption(row.housing)) {
        patch.lifestyle = { level: row.level, housing: row.housing };
      } else {
        issues.push(issue('lifestyle', 'Nieznany Poziom życia albo Zakwaterowanie.'));
      }
    } else {
      issues.push(issue('lifestyle', 'Nieprawidłowy format Poziomu życia.'));
    }
  }
  if ('reputationSources' in input) {
    const sources = validateReputationSources(input.reputationSources, issues);
    if (sources) patch.reputationSources = sources;
  }
  if ('notes' in input) {
    const notes = validateText(input.notes, 'notes', 'Notatki', NOTES_MAX_LENGTH, issues);
    if (notes !== undefined) patch.notes = notes;
  }
  // Stage 27b — the three prose lines the printed sheet has and the model did
  // not. Missing from an older row simply means „empty", which is what
  // `createDefaultCharacterData` already says.
  if ('addictions' in input) {
    const value = validateText(
      input.addictions,
      'addictions',
      'Uzależnienia',
      SHEET_LINE_MAX_LENGTH,
      issues,
    );
    if (value !== undefined) patch.addictions = value;
  }
  if ('style' in input) {
    const value = validateText(input.style, 'style', 'Styl', SHEET_LINE_MAX_LENGTH, issues);
    if (value !== undefined) patch.style = value;
  }
  if ('ammoStock' in input) {
    const value = validateText(
      input.ammoStock,
      'ammoStock',
      'Amunicja',
      SHEET_LINE_MAX_LENGTH,
      issues,
    );
    if (value !== undefined) patch.ammoStock = value;
  }
  // Stage 25b. Tolerant rather than refusing — see `validateLifepath`: every
  // field is prose the GM is invited to rewrite, so there is no wrong value
  // here, only a too-long one.
  if ('lifepath' in input) {
    patch.lifepath = validateLifepath(input.lifepath, issues);
  }
  // Stage 27c — the two boxes at the head of page two.
  if ('aliases' in input) {
    const value = validateText(
      input.aliases,
      'aliases',
      'Pseudonimy',
      SHEET_LINE_MAX_LENGTH,
      issues,
    );
    if (value !== undefined) patch.aliases = value;
  }
  if ('improvementPoints' in input) {
    const value = input.improvementPoints;
    if (!isInteger(value) || value < 0 || value > IMPROVEMENT_POINTS_MAX) {
      issues.push(
        issue(
          'improvementPoints',
          `Punkty Doświadczenia muszą być liczbą od 0 do ${IMPROVEMENT_POINTS_MAX}.`,
        ),
      );
    } else {
      patch.improvementPoints = value;
    }
  }
  // Etap 38a — wydrukowany blok statystyk.
  if ('statBlock' in input) {
    patch.statBlock = sanitizeStatBlock(input.statBlock);
  }
  // Stage 26a — the deck and its slots.
  if ('cyberdeck' in input) {
    const deck = validateCyberdeck(input.cyberdeck, issues);
    if (deck !== undefined) patch.cyberdeck = deck;
  }
  // Etap 46b — pojemnik. Łata karty z tym polem i tak pada w `character:update`
  // (pisze je serwer), ale zapis z bazy musi się dać przeczytać.
  if ('container' in input) {
    const container = readCpredContainer(input.container);
    if (container === undefined) issues.push(issue('container', 'Nieprawidłowy zapis pojemnika.'));
    else patch.container = container;
  }
  // Etap 83b — zwierzę. Tak samo jak pojemnik: łatę z tym polem odrzuca serwer,
  // ale zapis z bazy musi się dać przeczytać.
  if ('creature' in input) {
    const creature = readCpredCreature(input.creature);
    if (creature === undefined) issues.push(issue('creature', 'Nieprawidłowy zapis zwierzęcia.'));
    else patch.creature = creature;
  }

  return { patch, issues };
}

/**
 * Validates a partial sheet patch (any subset of top-level keys). Returns the
 * cleaned patch, or the list of Polish problems when anything is invalid —
 * the client renders them inline, the server refuses to save.
 */
export function validateCharacterDataPatch(
  raw: unknown,
  registry: CpredRegistry,
):
  { ok: true; patch: Partial<CpredCharacterData> } | { ok: false; issues: CpredValidationIssue[] } {
  const { patch, issues } = collectCharacterDataPatch(raw, registry);
  // 31.10.2026: dwa wiersze o tym samym id przechodziły blokadę przedmiotów
  // gracza — łata `[B, B]` zamiast `[A, B]` wyjmowała A i dublowała B bez
  // montażu, zapłaty i Utraty Człowieczeństwa. Sprawdzane tylko tu, a nie
  // w `validateRows`: odczyt karty jest tolerancyjny i nie może zgubić całej
  // listy przez jedną starą kopię.
  for (const field of ['weapons', 'armor', 'gear', 'cyberware'] as const) {
    const rows = patch[field];
    if (rows && new Set(rows.map((row) => row.id)).size !== rows.length) {
      issues.push(issue(field, 'Dwa wiersze listy mają to samo id.'));
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, patch };
}
