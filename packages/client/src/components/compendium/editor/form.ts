import type {
  CompendiumCategory,
  CompendiumEntry,
  CpredNetDefenseEffects,
  CpredNetProgramEffects,
  CpredStatId,
  NetDefenseTrigger,
  NetAbilityId,
  NetGlueDuration,
  NetGuardKind,
  NetProgramClass,
  NetProgramHook,
  WeaponQuality,
} from '@vtt/shared';
import {
  CPRED_VEHICLE_UPGRADES,
  CPRED_CONE_RANGE_M,
  CPRED_SMOKE_PENALTY,
  CPRED_ON_FIRE_STATUS_ID,
} from '@vtt/shared';

export interface EditorForm {
  category: CompendiumCategory;
  /** Stage 26a — Programs, Black ICE and Demons share one block of numbers. */
  programClass: NetProgramClass;
  programTarget: string;
  programBlackIce: boolean;
  programAtk: string;
  programDef: string;
  programRez: string;
  programPer: string;
  programSpeed: string;
  programIcon: string;
  /**
   * Mechanika „Efektu" (etap 26c). Osobne pola zamiast jednego JSON-a, żeby MG
   * mógł dopisać własny Program tak samo, jak dopisuje broń — i żeby wpis od
   * razu walczył, a nie czekał na zmianę kodu.
   */
  fxVsProgram: string;
  fxVsBlackIce: string;
  fxVsBrain: string;
  fxBoostValue: string;
  fxBoostAbilities: NetAbilityId[];
  fxBoostSpeed: boolean;
  fxGuard: string;
  fxGuardValue: string;
  fxHooks: NetProgramHook[];
  fxGlue: string;
  fxDestroys: boolean;
  fxSingleCopy: boolean;
  fxOncePerEntry: boolean;
  deckSlots: string;
  deckSlotCost: string;
  electronics: boolean;
  defenseKind: string;
  demonInterface: string;
  demonActions: string;
  demonCombat: string;
  defenseDisableDv: string;
  defenseMinutes: string;
  defenseHp: string;
  defenseMove: string;
  defenseSpotDv: string;
  defenseTrigger: string;
  /** Etap 26f — efekt systemu obronnego jako dane. */
  zoneWhen: string;
  zoneCheckSkillId: string;
  zoneCheckSkillLabel: string;
  zoneCheckStatId: string;
  zoneCheckDv: string;
  zoneCheckBiological: boolean;
  zoneAwareOnly: boolean;
  zoneDamage: string;
  zoneDirect: boolean;
  zoneNoAblation: boolean;
  zoneStatuses: string;
  zoneInjuries: string;
  zoneDurationS: string;
  zoneNoBonusDamage: boolean;
  zoneMoveDrain: string;
  zoneRepeats: boolean;
  zoneFires: boolean;
  zoneArea: boolean;
  zoneDrainEndsWithSystem: boolean;
  name: string;
  description: string;
  cost: string;
  costCategory: string;
  weaponTypeId: string;
  quality: WeaponQuality;
  /** `WeaponEntry.icon`; pusty — sylwetka typu. */
  weaponIcon: string;
  damage: string;
  rof: string;
  magazine: string;
  features: string;
  sp: string;
  penalty: string;
  locations: string[];
  /** Stage 16g — which rounds this ammunition is made in, and what it does. */
  ammoPatterns: string[];
  ablationBonus: string;
  /* Stage 16h — the rounds that hurt nobody directly. */
  ammoNoDamage: boolean;
  ammoCheckSkillId: string;
  ammoCheckSkillLabel: string;
  ammoCheckStatId: string;
  ammoCheckDv: string;
  ammoCheckBiological: boolean;
  ammoFailDamage: string;
  ammoFailStatuses: string;
  ammoFailInjuries: string;
  ammoFailDurationS: string;
  ammoSmokeSide: string;
  ammoSmokePenalty: string;
  ammoSmartMaxMiss: string;
  ammoSmartBonus: string;
  ammoSmartRequires: string;
  ammoNoAblation: boolean;
  ammoNoCritical: boolean;
  ammoNonLethal: boolean;
  ammoNoAim: boolean;
  ammoIgniteDamage: string;
  ammoSpreadDv: string;
  ammoSpreadDamage: string;
  ammoSpreadRange: string;
  humanityLoss: string;
  humanityLossFixed: string;
  humanityLossHalved: boolean;
  cyberwareType: string;
  cyberwareInstall: string;
  slots: string;
  slotCost: string;
  cyberwareRequires: string;
  foundation: boolean;
  /** Etap 76a: ręka / noga, czipy, rodzina gniazd, para i ikona. */
  cyberwareLimb: string;
  chip: boolean;
  chipSockets: string;
  slotFamily: string;
  paired: boolean;
  cyberwareIcon: string;
  injuryTable: string;
  injuryRoll: string;
  quickFix: string;
  treatment: string;
  deathSavePenalty: string;
  movePenalty: string;
  actionPenalty: string;
  headDamageMultiplier: string;
  conditionalPenalty: string;
  conditionalCondition: string;
  noActionNextTurn: boolean;
  noMoveAfterRun: boolean;
  dotAfterRun: boolean;
  noDodge: boolean;
  vehicleKind: string;
  vehicleHp: string;
  vehicleSeats: string;
  vehicleMove: string;
  vehicleSpeed: string;
  vehicleMotoLevel: string;
  vehicleUpgradeId: string;
}

export interface EditorFieldsProps {
  form: EditorForm;
  patch: (next: Partial<EditorForm>) => void;
}

export function toForm(entry: CompendiumEntry | undefined): EditorForm {
  return {
    category: entry?.category ?? 'weapon',
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    cost: entry?.cost === null || entry?.cost === undefined ? '' : String(entry.cost),
    costCategory: entry?.costCategory ?? '',
    programClass: entry?.category === 'program' ? entry.programClass : 'attacker',
    programTarget: entry?.category === 'program' ? (entry.target ?? '') : '',
    programBlackIce: entry?.category === 'program' ? Boolean(entry.blackIce) : false,
    programAtk: entry?.category === 'program' ? String(entry.atk) : '',
    programDef: entry?.category === 'program' ? String(entry.def) : '',
    programRez:
      entry?.category === 'program' || entry?.category === 'netDefense' ? String(entry.rez) : '',
    programPer: entry?.category === 'program' && entry.per !== undefined ? String(entry.per) : '',
    programSpeed:
      entry?.category === 'program' && entry.speed !== undefined ? String(entry.speed) : '',
    programIcon:
      entry?.category === 'program' || entry?.category === 'netDefense' ? (entry.icon ?? '') : '',
    // Mechanika efektu (etap 26c). Trzymana w formularzu jako pola tekstowe,
    // bo tak wygląda w nim każda inna liczba; składana z powrotem w `effects`.
    fxVsProgram: programFx(entry)?.vsProgram ? String(programFx(entry)!.vsProgram) : '',
    fxVsBlackIce: programFx(entry)?.vsBlackIce ? String(programFx(entry)!.vsBlackIce) : '',
    fxVsBrain: programFx(entry)?.vsBrain ? String(programFx(entry)!.vsBrain) : '',
    fxBoostValue: programFx(entry)?.boost ? String(programFx(entry)!.boost!.value) : '',
    fxBoostAbilities: programFx(entry)?.boost?.abilities ?? [],
    fxBoostSpeed: programFx(entry)?.boost?.speed === true,
    fxGuard: programFx(entry)?.guard?.kind ?? '',
    fxGuardValue: programFx(entry)?.guard?.value ? String(programFx(entry)!.guard!.value) : '',
    fxHooks: programFx(entry)?.hooks ?? [],
    fxGlue: programFx(entry)?.glue ?? 'd6rounds',
    fxDestroys: programFx(entry)?.destroys === true,
    fxSingleCopy: programFx(entry)?.singleCopy === true,
    fxOncePerEntry: programFx(entry)?.oncePerEntry === true,
    deckSlots:
      entry?.category === 'gear' && entry.deckSlots !== undefined ? String(entry.deckSlots) : '',
    deckSlotCost:
      entry?.category === 'gear' && entry.deckSlotCost !== undefined
        ? String(entry.deckSlotCost)
        : '',
    electronics: entry?.category === 'gear' && entry.electronics === true,
    defenseKind: entry?.category === 'netDefense' ? entry.defenseKind : 'demon',
    demonInterface: numberField(entry?.category === 'netDefense' ? entry.interfaceRank : undefined),
    demonActions: numberField(entry?.category === 'netDefense' ? entry.netActions : undefined),
    demonCombat: numberField(entry?.category === 'netDefense' ? entry.combatValue : undefined),
    defenseDisableDv: numberField(entry?.category === 'netDefense' ? entry.disableDv : undefined),
    defenseMinutes: numberField(
      entry?.category === 'netDefense' ? entry.disableMinutes : undefined,
    ),
    defenseHp: numberField(entry?.category === 'netDefense' ? entry.hp : undefined),
    defenseMove: numberField(entry?.category === 'netDefense' ? entry.move : undefined),
    defenseSpotDv: numberField(entry?.category === 'netDefense' ? entry.spotDv : undefined),
    defenseTrigger: entry?.category === 'netDefense' ? (entry.trigger ?? '') : '',
    ...defenseEffectFields(entry?.category === 'netDefense' ? entry.effects : undefined),
    weaponTypeId: entry?.category === 'weapon' ? (entry.weaponTypeId ?? '') : '',
    quality: entry?.category === 'weapon' ? entry.quality : 'standard',
    weaponIcon: entry?.category === 'weapon' ? (entry.icon ?? '') : '',
    damage: entry?.category === 'weapon' ? (entry.damage ?? '') : '',
    rof: entry?.category === 'weapon' && entry.rof !== undefined ? String(entry.rof) : '',
    magazine:
      entry?.category === 'weapon' && entry.magazine !== undefined && entry.magazine !== null
        ? String(entry.magazine)
        : '',
    features: entry?.category === 'weapon' ? (entry.features ?? []).join(', ') : '',
    sp: entry?.category === 'armor' ? String(entry.sp) : '',
    penalty: entry?.category === 'armor' && entry.penalty ? String(entry.penalty) : '',
    locations: entry?.category === 'armor' ? [...entry.locations] : ['body'],
    ammoPatterns: entry?.category === 'ammo' ? [...entry.patterns] : ['bullet'],
    ablationBonus:
      entry?.category === 'ammo' && entry.ablationBonus ? String(entry.ablationBonus) : '',
    ammoNoAblation: entry?.category === 'ammo' ? Boolean(entry.noAblation) : false,
    ammoNoCritical: entry?.category === 'ammo' ? Boolean(entry.noCriticalInjury) : false,
    ammoNonLethal: entry?.category === 'ammo' ? Boolean(entry.nonLethal) : false,
    ammoNoDamage: entry?.category === 'ammo' ? Boolean(entry.noDamage) : false,
    ammoCheckSkillId: entry?.category === 'ammo' && entry.check ? entry.check.skillId : '',
    ammoCheckSkillLabel:
      entry?.category === 'ammo' && entry.check ? (entry.check.skillLabel ?? '') : '',
    ammoCheckStatId: entry?.category === 'ammo' && entry.check ? (entry.check.statId ?? '') : '',
    ammoCheckDv: entry?.category === 'ammo' && entry.check ? String(entry.check.dv) : '',
    ammoCheckBiological:
      entry?.category === 'ammo' && entry.check ? Boolean(entry.check.biologicalOnly) : false,
    ammoFailDamage:
      entry?.category === 'ammo' && entry.check ? (entry.check.failure.damage ?? '') : '',
    ammoFailStatuses:
      entry?.category === 'ammo' && entry.check
        ? (entry.check.failure.statuses ?? []).join(', ')
        : '',
    ammoFailInjuries:
      entry?.category === 'ammo' && entry.check
        ? (entry.check.failure.injuries ?? []).join(', ')
        : '',
    ammoFailDurationS:
      entry?.category === 'ammo' && entry.check?.failure.durationS
        ? String(entry.check.failure.durationS)
        : '',
    ammoSmokeSide: entry?.category === 'ammo' && entry.smoke ? String(entry.smoke.sideM) : '',
    ammoSmokePenalty: entry?.category === 'ammo' && entry.smoke ? String(entry.smoke.penalty) : '',
    ammoSmartMaxMiss: entry?.category === 'ammo' && entry.smart ? String(entry.smart.maxMiss) : '',
    ammoSmartBonus: entry?.category === 'ammo' && entry.smart ? String(entry.smart.bonus) : '',
    ammoSmartRequires:
      entry?.category === 'ammo' && entry.smart ? (entry.smart.requires ?? '') : '',
    ammoNoAim: entry?.category === 'ammo' ? Boolean(entry.noAim) : false,
    ammoIgniteDamage:
      entry?.category === 'ammo' && entry.ignites ? String(entry.ignites.damage) : '',
    ammoSpreadDv: entry?.category === 'ammo' && entry.spread ? String(entry.spread.dv) : '',
    ammoSpreadDamage: entry?.category === 'ammo' && entry.spread ? entry.spread.damage : '',
    ammoSpreadRange:
      entry?.category === 'ammo' && entry.spread ? String(entry.spread.coneRangeM) : '',
    humanityLoss: entry?.category === 'cyberware' ? (entry.humanityLoss ?? '') : '',
    humanityLossFixed:
      entry?.category === 'cyberware' && entry.humanityLossFixed !== undefined
        ? String(entry.humanityLossFixed)
        : '',
    humanityLossHalved: entry?.category === 'cyberware' ? Boolean(entry.humanityLossHalved) : false,
    cyberwareType: entry?.category === 'cyberware' ? (entry.type ?? '') : '',
    cyberwareInstall: entry?.category === 'cyberware' ? (entry.install ?? '') : '',
    slots: entry?.category === 'cyberware' && entry.slots !== undefined ? String(entry.slots) : '',
    slotCost:
      entry?.category === 'cyberware' && entry.slotCost !== undefined ? String(entry.slotCost) : '',
    cyberwareRequires: entry?.category === 'cyberware' ? (entry.requires ?? '') : '',
    foundation: entry?.category === 'cyberware' ? Boolean(entry.foundation) : false,
    cyberwareLimb: entry?.category === 'cyberware' ? (entry.limb ?? '') : '',
    chip: entry?.category === 'cyberware' ? Boolean(entry.chip) : false,
    chipSockets:
      entry?.category === 'cyberware' && entry.chipSockets !== undefined
        ? String(entry.chipSockets)
        : '',
    slotFamily: entry?.category === 'cyberware' ? (entry.slotFamily ?? '') : '',
    paired: entry?.category === 'cyberware' ? Boolean(entry.paired) : false,
    cyberwareIcon: entry?.category === 'cyberware' ? (entry.icon ?? '') : '',
    injuryTable: entry?.category === 'criticalInjury' ? entry.table : 'body',
    injuryRoll: entry?.category === 'criticalInjury' ? String(entry.roll) : '',
    quickFix: entry?.category === 'criticalInjury' ? (entry.quickFix ?? '') : '',
    treatment: entry?.category === 'criticalInjury' ? (entry.treatment ?? '') : '',
    headDamageMultiplier:
      entry?.category === 'criticalInjury' && entry.headDamageMultiplier
        ? String(entry.headDamageMultiplier)
        : '',
    conditionalPenalty:
      entry?.category === 'criticalInjury' && entry.conditionalPenalty
        ? String(entry.conditionalPenalty.value)
        : '',
    conditionalCondition:
      entry?.category === 'criticalInjury' && entry.conditionalPenalty
        ? entry.conditionalPenalty.condition
        : '',
    deathSavePenalty:
      entry?.category === 'criticalInjury' && entry.deathSavePenalty
        ? String(entry.deathSavePenalty)
        : '',
    movePenalty:
      entry?.category === 'criticalInjury' && entry.movePenalty ? String(entry.movePenalty) : '',
    actionPenalty:
      entry?.category === 'criticalInjury' && entry.actionPenalty
        ? String(entry.actionPenalty)
        : '',
    noActionNextTurn:
      entry?.category === 'criticalInjury' ? Boolean(entry.noActionNextTurn) : false,
    noMoveAfterRun: entry?.category === 'criticalInjury' ? Boolean(entry.noMoveAfterRun) : false,
    dotAfterRun: entry?.category === 'criticalInjury' ? Boolean(entry.dotAfterRun) : false,
    noDodge: entry?.category === 'criticalInjury' ? Boolean(entry.noDodge) : false,
    vehicleKind: entry?.category === 'vehicle' ? entry.vehicleKind : 'car',
    vehicleHp: numberField(entry?.category === 'vehicle' ? entry.hp : undefined),
    vehicleSeats: numberField(entry?.category === 'vehicle' ? entry.seats : undefined),
    vehicleMove: numberField(entry?.category === 'vehicle' ? entry.move : undefined),
    vehicleSpeed: numberField(entry?.category === 'vehicle' ? entry.speedKmh : undefined),
    vehicleMotoLevel: numberField(entry?.category === 'vehicle' ? entry.motoLevel : undefined),
    vehicleUpgradeId:
      entry?.category === 'vehicleUpgrade' ? entry.upgradeId : CPRED_VEHICLE_UPGRADES[0]!.id,
  };
}

/**
 * A comma-separated list of ids as typed by the GM (stage 16h). Trimmed and
 * emptied of blanks; the server's validator is what refuses a malformed one, so
 * a typo comes back as a named issue rather than being silently dropped here.
 */
function idList(value: string): string[] {
  return value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/** Pola formularza z zapisanego efektu systemu obronnego (etap 26f). */
function defenseEffectFields(
  effects: CpredNetDefenseEffects | undefined,
): Pick<
  EditorForm,
  | 'zoneWhen'
  | 'zoneCheckSkillId'
  | 'zoneCheckSkillLabel'
  | 'zoneCheckStatId'
  | 'zoneCheckDv'
  | 'zoneCheckBiological'
  | 'zoneAwareOnly'
  | 'zoneDamage'
  | 'zoneDirect'
  | 'zoneNoAblation'
  | 'zoneStatuses'
  | 'zoneInjuries'
  | 'zoneDurationS'
  | 'zoneNoBonusDamage'
  | 'zoneMoveDrain'
  | 'zoneRepeats'
  | 'zoneFires'
  | 'zoneArea'
  | 'zoneDrainEndsWithSystem'
> {
  return {
    zoneWhen: effects?.when ?? 'enter',
    zoneCheckSkillId: effects?.check?.skillId ?? '',
    zoneCheckSkillLabel: effects?.check?.skillLabel ?? '',
    zoneCheckStatId: effects?.check?.statId ?? '',
    zoneCheckDv: numberField(effects?.check?.dv),
    zoneCheckBiological: effects?.check?.biologicalOnly === true,
    zoneAwareOnly: effects?.awareOnly === true,
    zoneDamage: effects?.damage ?? '',
    zoneDirect: effects?.direct === true,
    zoneNoAblation: effects?.noAblation === true,
    zoneStatuses: (effects?.statuses ?? []).join(', '),
    zoneInjuries: (effects?.injuries ?? []).join(', '),
    zoneDurationS: numberField(effects?.durationS),
    zoneNoBonusDamage: effects?.noBonusDamage === true,
    zoneMoveDrain: effects?.moveDrain ?? '',
    zoneRepeats: effects?.repeats === true,
    zoneFires: effects?.fires === true,
    zoneArea: effects?.area === true,
    zoneDrainEndsWithSystem: effects?.drainEndsWithSystem === true,
  };
}

/** Puste pole formularza dla nieobecnej liczby — „PW: brak" to nie „PW 0". */
function numberField(value: number | undefined): string {
  return value === undefined ? '' : String(value);
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Mechanika efektu wpisu, gdy w ogóle ma jakąś. */
function programFx(entry: CompendiumEntry | null | undefined): CpredNetProgramEffects | undefined {
  return entry?.category === 'program' ? entry.effects : undefined;
}

/** Pola formularza z powrotem w kształt, który rozumie silnik zasad. */
function buildProgramEffects(form: EditorForm): CpredNetProgramEffects | undefined {
  const boostValue = numberOrUndefined(form.fxBoostValue);
  const effects: CpredNetProgramEffects = {
    ...(numberOrUndefined(form.fxVsProgram)
      ? { vsProgram: numberOrUndefined(form.fxVsProgram) }
      : {}),
    ...(numberOrUndefined(form.fxVsBlackIce)
      ? { vsBlackIce: numberOrUndefined(form.fxVsBlackIce) }
      : {}),
    ...(numberOrUndefined(form.fxVsBrain) ? { vsBrain: numberOrUndefined(form.fxVsBrain) } : {}),
    ...(boostValue && (form.fxBoostAbilities.length > 0 || form.fxBoostSpeed)
      ? {
          boost: {
            value: boostValue,
            ...(form.fxBoostAbilities.length > 0 ? { abilities: form.fxBoostAbilities } : {}),
            ...(form.fxBoostSpeed ? { speed: true } : {}),
          },
        }
      : {}),
    ...(form.fxGuard
      ? {
          guard: {
            kind: form.fxGuard as NetGuardKind,
            ...(numberOrUndefined(form.fxGuardValue)
              ? { value: numberOrUndefined(form.fxGuardValue) }
              : {}),
          },
        }
      : {}),
    ...(form.fxHooks.length > 0 ? { hooks: form.fxHooks } : {}),
    ...(form.fxHooks.includes('glue') ? { glue: form.fxGlue as NetGlueDuration } : {}),
    ...(form.fxDestroys ? { destroys: true } : {}),
    ...(form.fxSingleCopy ? { singleCopy: true } : {}),
    ...(form.fxOncePerEntry ? { oncePerEntry: true } : {}),
  };
  return Object.keys(effects).length > 0 ? effects : undefined;
}

/**
 * Mechaniczna połowa kolumny „Opis" systemu obronnego (etap 26f).
 *
 * Ta sama umowa, co przy `buildProgramEffects` wyżej: pusty formularz daje
 * `undefined`, czyli wiersz, który MG rozstrzyga sam — dokładnie tam, gdzie
 * stały wszystkie osiemnaście wierszy przed tym etapem.
 */
function buildDefenseEffects(form: EditorForm): CpredNetDefenseEffects | undefined {
  const checkDv = numberOrUndefined(form.zoneCheckDv);
  const effects: CpredNetDefenseEffects = {
    ...(form.zoneWhen && form.zoneWhen !== 'enter'
      ? { when: form.zoneWhen as NetDefenseTrigger }
      : {}),
    ...(checkDv && form.zoneCheckSkillId.trim()
      ? {
          check: {
            skillId: form.zoneCheckSkillId.trim(),
            dv: checkDv,
            ...(form.zoneCheckSkillLabel.trim()
              ? { skillLabel: form.zoneCheckSkillLabel.trim() }
              : {}),
            ...(form.zoneCheckStatId.trim()
              ? { statId: form.zoneCheckStatId.trim() as CpredStatId }
              : {}),
            ...(form.zoneCheckBiological ? { biologicalOnly: true } : {}),
          },
        }
      : {}),
    ...(checkDv && form.zoneAwareOnly ? { awareOnly: true } : {}),
    ...(form.zoneDamage.trim() ? { damage: form.zoneDamage.trim() } : {}),
    ...(form.zoneDirect ? { direct: true } : {}),
    ...(form.zoneNoAblation ? { noAblation: true } : {}),
    ...(form.zoneStatuses.trim() ? { statuses: idList(form.zoneStatuses) } : {}),
    ...(form.zoneInjuries.trim() ? { injuries: idList(form.zoneInjuries) } : {}),
    ...(numberOrUndefined(form.zoneDurationS)
      ? { durationS: numberOrUndefined(form.zoneDurationS) }
      : {}),
    ...(form.zoneNoBonusDamage ? { noBonusDamage: true } : {}),
    ...(form.zoneMoveDrain.trim() ? { moveDrain: form.zoneMoveDrain.trim() } : {}),
    ...(form.zoneRepeats ? { repeats: true } : {}),
    ...(form.zoneFires ? { fires: true } : {}),
    ...(form.zoneArea ? { area: true } : {}),
    ...(form.zoneMoveDrain.trim() && form.zoneDrainEndsWithSystem
      ? { drainEndsWithSystem: true }
      : {}),
  };
  return Object.keys(effects).length > 0 ? effects : undefined;
}

export function fromForm(
  form: EditorForm,
  existingId: string | undefined,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    ...(existingId ? { id: existingId } : {}),
    category: form.category,
    name: form.name,
    description: form.description || undefined,
    cost: numberOrUndefined(form.cost) ?? null,
    costCategory: form.costCategory || undefined,
    custom: true,
  };
  if (form.category === 'weapon') {
    return {
      ...base,
      weaponTypeId: form.weaponTypeId || null,
      quality: form.quality,
      icon: form.weaponIcon || undefined,
      damage: form.damage || undefined,
      rof: numberOrUndefined(form.rof),
      magazine: numberOrUndefined(form.magazine),
      features: form.features
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    };
  }
  if (form.category === 'ammo') {
    const ignite = numberOrUndefined(form.ammoIgniteDamage);
    const spreadDv = numberOrUndefined(form.ammoSpreadDv);
    const checkDv = numberOrUndefined(form.ammoCheckDv);
    const failDuration = numberOrUndefined(form.ammoFailDurationS);
    const smokeSide = numberOrUndefined(form.ammoSmokeSide);
    const smartBonus = numberOrUndefined(form.ammoSmartBonus);
    return {
      ...base,
      patterns: form.ammoPatterns,
      ablationBonus: numberOrUndefined(form.ablationBonus),
      noAblation: form.ammoNoAblation,
      noCriticalInjury: form.ammoNoCritical,
      nonLethal: form.ammoNonLethal,
      noAim: form.ammoNoAim,
      // Burning is the only status ammunition sets in this stage, so the editor
      // offers the number rather than a free-text status id nobody could guess.
      ...(ignite ? { ignites: { statusId: CPRED_ON_FIRE_STATUS_ID, damage: ignite } } : {}),
      ...(spreadDv
        ? {
            spread: {
              dv: spreadDv,
              damage: form.ammoSpreadDamage,
              coneRangeM: numberOrUndefined(form.ammoSpreadRange) ?? CPRED_CONE_RANGE_M,
            },
          }
        : {}),
      // Stage 16h. The DV is what decides whether there is a check at all — a
      // row with a skill and no DV is half-typed, and the validator says so.
      noDamage: form.ammoNoDamage,
      ...(checkDv
        ? {
            check: {
              skillId: form.ammoCheckSkillId.trim(),
              ...(form.ammoCheckSkillLabel.trim()
                ? { skillLabel: form.ammoCheckSkillLabel.trim() }
                : {}),
              ...(form.ammoCheckStatId.trim() ? { statId: form.ammoCheckStatId.trim() } : {}),
              dv: checkDv,
              biologicalOnly: form.ammoCheckBiological,
              failure: {
                ...(form.ammoFailDamage.trim() ? { damage: form.ammoFailDamage.trim() } : {}),
                ...(idList(form.ammoFailStatuses).length > 0
                  ? { statuses: idList(form.ammoFailStatuses) }
                  : {}),
                ...(idList(form.ammoFailInjuries).length > 0
                  ? { injuries: idList(form.ammoFailInjuries) }
                  : {}),
                ...(failDuration ? { durationS: failDuration } : {}),
              },
            },
          }
        : {}),
      ...(smokeSide
        ? {
            smoke: {
              sideM: smokeSide,
              penalty: numberOrUndefined(form.ammoSmokePenalty) ?? CPRED_SMOKE_PENALTY,
            },
          }
        : {}),
      ...(smartBonus !== undefined
        ? {
            smart: {
              maxMiss: numberOrUndefined(form.ammoSmartMaxMiss) ?? 4,
              bonus: smartBonus,
              ...(form.ammoSmartRequires.trim() ? { requires: form.ammoSmartRequires.trim() } : {}),
            },
          }
        : {}),
    };
  }
  if (form.category === 'armor') {
    return {
      ...base,
      sp: numberOrUndefined(form.sp) ?? Number.NaN,
      penalty: numberOrUndefined(form.penalty),
      locations: form.locations,
    };
  }
  if (form.category === 'cyberware') {
    return {
      ...base,
      humanityLoss: form.humanityLoss || undefined,
      humanityLossFixed: numberOrUndefined(form.humanityLossFixed),
      humanityLossHalved: form.humanityLossHalved,
      type: form.cyberwareType || undefined,
      install: form.cyberwareInstall || undefined,
      slots: numberOrUndefined(form.slots),
      slotCost: numberOrUndefined(form.slotCost),
      requires: form.cyberwareRequires || undefined,
      foundation: form.foundation,
      limb: form.cyberwareLimb || undefined,
      chip: form.chip,
      chipSockets: numberOrUndefined(form.chipSockets),
      slotFamily: form.slotFamily || undefined,
      paired: form.paired,
      icon: form.cyberwareIcon || undefined,
    };
  }
  if (form.category === 'program') {
    return {
      ...base,
      programClass: form.programClass,
      target: form.programTarget || undefined,
      blackIce: form.programBlackIce,
      atk: numberOrUndefined(form.programAtk) ?? 0,
      def: numberOrUndefined(form.programDef) ?? 0,
      rez: numberOrUndefined(form.programRez) ?? 0,
      per: numberOrUndefined(form.programPer),
      speed: numberOrUndefined(form.programSpeed),
      icon: form.programIcon || undefined,
      effects: buildProgramEffects(form),
    };
  }
  if (form.category === 'netDefense') {
    // Demon i system obronny mają rozłączne kolumny (26d), więc wysyłane są
    // rozłączne pola — inaczej kamera przyjechałaby z „Interfejs 0", co jest
    // liczbą, a nie pustym miejscem w tabeli.
    if (form.defenseKind === 'demon') {
      return {
        ...base,
        defenseKind: 'demon',
        rez: numberOrUndefined(form.programRez) ?? 0,
        interfaceRank: numberOrUndefined(form.demonInterface) ?? 0,
        netActions: numberOrUndefined(form.demonActions) ?? 0,
        combatValue: numberOrUndefined(form.demonCombat) ?? 0,
        icon: form.programIcon || undefined,
      };
    }
    return {
      ...base,
      defenseKind: form.defenseKind,
      combatValue: numberOrUndefined(form.demonCombat),
      disableDv: numberOrUndefined(form.defenseDisableDv),
      disableMinutes: numberOrUndefined(form.defenseMinutes),
      hp: numberOrUndefined(form.defenseHp),
      move: numberOrUndefined(form.defenseMove),
      spotDv: numberOrUndefined(form.defenseSpotDv),
      trigger: form.defenseTrigger || undefined,
      effects: buildDefenseEffects(form),
      icon: form.programIcon || undefined,
    };
  }
  if (form.category === 'gear') {
    return {
      ...base,
      deckSlots: numberOrUndefined(form.deckSlots),
      deckSlotCost: numberOrUndefined(form.deckSlotCost),
      electronics: form.electronics || undefined,
    };
  }
  if (form.category === 'vehicle') {
    return {
      ...base,
      vehicleKind: form.vehicleKind,
      hp: numberOrUndefined(form.vehicleHp),
      seats: numberOrUndefined(form.vehicleSeats),
      move: numberOrUndefined(form.vehicleMove),
      speedKmh: numberOrUndefined(form.vehicleSpeed),
      motoLevel: numberOrUndefined(form.vehicleMotoLevel),
    };
  }
  if (form.category === 'vehicleUpgrade') {
    return { ...base, upgradeId: form.vehicleUpgradeId };
  }
  if (form.category === 'criticalInjury') {
    return {
      ...base,
      table: form.injuryTable,
      roll: numberOrUndefined(form.injuryRoll) ?? Number.NaN,
      quickFix: form.quickFix || undefined,
      treatment: form.treatment || undefined,
      deathSavePenalty: numberOrUndefined(form.deathSavePenalty),
      movePenalty: numberOrUndefined(form.movePenalty),
      actionPenalty: numberOrUndefined(form.actionPenalty),
      // Cztery haki tury z 14e; `undefined` zamiast `false`, żeby wpis bez nich
      // wyglądał w bazie jak drukowany, a nie jak czterokrotnie zaprzeczony.
      noActionNextTurn: form.noActionNextTurn || undefined,
      noMoveAfterRun: form.noMoveAfterRun || undefined,
      dotAfterRun: form.dotAfterRun || undefined,
      noDodge: form.noDodge || undefined,
      headDamageMultiplier: numberOrUndefined(form.headDamageMultiplier),
      // Obie połowy albo żadna — sama liczba to `actionPenalty`, sam warunek
      // nie mówi nic ponad to, co już stoi w opisie efektu.
      conditionalPenalty:
        numberOrUndefined(form.conditionalPenalty) !== undefined && form.conditionalCondition.trim()
          ? {
              value: numberOrUndefined(form.conditionalPenalty)!,
              condition: form.conditionalCondition.trim(),
            }
          : undefined,
    };
  }
  return base;
}
