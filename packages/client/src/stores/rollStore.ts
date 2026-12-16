import { create } from 'zustand';
import type {
  CpredAttackRequest,
  CpredCareMode,
  CpredCareOption,
  CpredCharacterData,
  CpredHitLocation,
  CpredRegistry,
  CpredRepairTarget,
  CpredWorkRollKind,
  CpredRollRequest,
  CpredCharismaAudience,
  CpredCharismaPurpose,
  CpredProofLevel,
  CpredStatId,
  RollGesture,
  ScenePoint,
} from '@vtt/shared';
import {
  cpredChromeSkillBonus,
  cpredChemSkillBonus,
  cpredEffectiveStats,
  cpredSkillLevel,
  CPRED_CARE_MODE_LABELS,
  CPRED_FIRST_AID_SKILL_ID,
  CPRED_PARAMEDIC_SKILL_ID,
  cpredMedicineSkillLevel,
  isCpredMedicineSkillId,
  planCpredRoll,
  cpredSheetWoundCheckPenalty,
} from '@vtt/shared';

/**
 * Sheet-driven rolls (stage 08). Clicking a skill or a stat opens the roll
 * dialog; confirming it loads the dice cup — the throw itself happens when
 * the player shakes and releases the cup, so every real roll keeps its
 * physical gesture (and its entropy).
 */

/**
 * Wezwanie MG, na które ten rzut odpowiada (etap 32).
 *
 * Same rzeczy do pokazania i jeden adres. Czym się rzuca i przeciw czemu wie
 * serwer z zapisanej karty wezwania — tutaj to samo stoi po to, żeby okno
 * mogło narysować podgląd, zanim gracz zdecyduje o Szczęściu.
 */
export interface RollCall {
  /** Karta wezwania na czacie. */
  messageId: number;
  /** Kto zobaczy wynik — wybrał MG, okno tylko o tym mówi. */
  visibility: 'public' | 'gm';
  dv?: number;
  dvLabel?: string;
  opponentBonus?: number;
  prompt?: string;
  calledByName: string;
  /** Modyfikator narzucony przez MG — w oknie tylko do odczytu. */
  modifier?: number;
}

/** What the dialog is being opened for. */
export interface RollTarget {
  characterId: string;
  characterName: string;
  kind: CpredRollRequest['kind'];
  skillId?: string;
  statId?: CpredRollRequest['statId'];
  /** Weapon row for `kind: 'damage'`. */
  weaponRowId?: string;
  /** Set when the roll answers a GM's call (stage 32). */
  call?: RollCall;
}

/** A check waiting in the cup: everything the server needs, plus the label. */
export interface PendingRoll extends Omit<RollTarget, 'characterId'> {
  /**
   * Sheet making the roll. Absent for a statist (stage 16b) — the dialog never
   * opens one, but an attack card can load a damage roll for a figure that has
   * no sheet, and until it could, „Obrażenia" was simply missing from its card.
   */
  characterId?: string;
  /** Token rolling instead of a sheet; the only address the server then has. */
  attackerTokenId?: string;
  request: CpredRollRequest;
  visibility: 'public' | 'gm';
  /** Chat-card title, e.g. `Percepcja (INT)`. */
  title: string;
  /** Total modifier — shown on the cup so the thrower knows what they carry. */
  modifierTotal: number;
  /** Wezwanie MG, na które ten rzut odpowiada (etap 32). */
  call?: RollCall;
}

/**
 * An initiative roll loaded into the cup (stage 14). It carries no sheet
 * request: the server derives the modifier from the participant's sheet, the
 * player only supplies the throw.
 */
export interface PendingInitiative {
  combatantId: string;
  /** Participant's name, shown on the cup. */
  name: string;
  /**
   * The participant's figure. The cup reads the modifier off its sheet **live**
   * (`initiativeCupModifier`): until 18.11 it was frozen at loading time, and
   * a player whose cup loaded before the sheet arrived saw „Inicjatywa +0”.
   */
  tokenId: string | null;
}

/**
 * An attack loaded into the cup (stage 16). The distance and the DV are not
 * here on purpose: the client shows an estimate on the cup, but the server
 * measures the map when the dice actually fly.
 */
export interface PendingAttack {
  /**
   * Sheet firing the shot. Absent for a statist (stage 16b): the token's own
   * combat profile supplies the numbers, and `attackerTokenId` is then the only
   * address the server needs.
   */
  characterId?: string;
  /** Whoever is shooting, sheet or token — shown on the cup. */
  characterName: string;
  attackerTokenId?: string;
  /** Token being shot at; absent when the shot is aimed at a cover (16c). */
  targetTokenId?: string;
  /** Cover being shot at instead — „ostrzelaj samochód" (stage 16c). */
  targetCoverId?: number;
  /** Square the charge is aimed at instead of anybody (stage 16d). */
  targetPoint?: ScenePoint;
  /** Auto na scenie pościgu (`SceneVehicle.id`) zamiast figury (etap 65d1). */
  targetVehicleId?: string;
  /** Szyba kuloodporna tej burty auta (65d1). */
  targetWindow?: string;
  targetName: string;
  request: CpredAttackRequest;
  /** Pełny opis w dymku kubka: „Zgrzyt 9 → Ganger · 24 m · PT 20". */
  title: string;
  /** To, co z opisu stoi na samym kubku: PT, tryb ognia, bariera (MG, 16.12). */
  terms: string[];
  /** Suma do kości bez Szczęścia — kubek dopisuje ją do napisu (16.12). */
  modifierTotal: number;
  /** Kara za ciemność przy celu, już wliczona w sumę — kubek nazywa ją z osobna. */
  darkness?: { label: string; value: number };
}

/**
 * A grapple test loaded into the cup (stage 14d) — either an attempt at
 * somebody, or the answer to an attempt already on the chat („Broń się").
 *
 * One slot for both because they are the same roll (ZW + Bijatyka) and the same
 * gesture; only the address differs, which is what the two optional halves are.
 */
export interface PendingGrapple {
  characterId: string;
  characterName: string;
  title: string;
  modifierTotal: number;
  /** Starting a contest: whom, with which token, and what for. */
  attempt?: {
    targetTokenId: string;
    attackerTokenId?: string;
    intent: 'hold' | 'item' | 'escape';
  };
  /** Answering one: the chat card being contested. */
  resist?: { messageId: number };
}

/**
 * A follow-up 1d10 roll on an attack card already on the chat.
 *
 * Two of them share the shape, and `kind` is the only thing that differs at the
 * cup: the defender's Evasion (stage 16), and the shooter correcting a near
 * miss with a smart round (stage 16h). Both name a stored message, roll one
 * die, and have the server rewrite that card — which is why they are one slot
 * rather than two nearly identical ones.
 */
export interface PendingEvasion {
  /** Which follow-up this is; absent means the defender's dodge. */
  kind?: 'evade' | 'smart';
  /** Chat message id of the attack being contested. */
  messageId: number;
  /** Null when a figure without a sheet dodges with its combat profile (16b). */
  characterId: string | null;
  characterName: string;
  /**
   * Which figure is jumping clear of a blast (stage 16d). Absent for an
   * ordinary dodge, which has one target and nothing to name.
   */
  tokenId?: string;
  title: string;
  modifierTotal: number;
}

/**
 * A Konfrontacja loaded into the cup (stage 23c) — starting one, or answering
 * one already on the chat („Postaw się").
 *
 * Its own slot rather than a third `intent` on `PendingGrapple`: the two roll
 * different things (CHA + Reputacja against ZW + Bijatyka), cost different
 * amounts of turn (nothing against an Action) and go to different events. What
 * they share is the gesture, which is the cup's business, not theirs.
 */
export interface PendingFacedown {
  characterId: string;
  characterName: string;
  title: string;
  modifierTotal: number;
  /** Starting one: whom, and with which token. */
  attempt?: { targetTokenId: string; challengerTokenId?: string };
  /** Answering one: the chat card being contested. */
  resist?: { messageId: number };
}

/**
 * What the character creator's cup throws — one die at a time (zlecenie MG
 * z 17.09): a stat, a Lifepath table, or „how many friends / enemies / loves".
 */
export type CreationCupRoll =
  | { kind: 'stat'; statId: CpredStatId }
  | { kind: 'lifepath'; tableId: string; index?: number }
  | { kind: 'lifepath-count'; group: string };

/**
 * One creator roll waiting in the cup (stage 25a; one die per throw since the
 * GM's order of 17.09).
 *
 * Unlike every other slot it names no character: the server knows whose draft
 * it is. What it borrows from the others is the gesture, so a player rolls
 * their Cechy the same way they roll everything else at this table.
 */
export interface PendingCreation {
  /** Cup label, e.g. `Refleks (REF) — Solo`. */
  title: string;
  roll: CreationCupRoll;
  /** Die for the idle animation afterwards, e.g. `1d10`. */
  notation: string;
  /**
   * Loaded by „Weź kubek" rather than a row: after the throw the cup waits
   * with the next stat or unanswered table, so a player just grabs it again.
   */
  chain?: 'stats' | 'lifepath';
  /**
   * Reloaded by the chain after a throw: the ready chime sounded for the first
   * link only, not ~10 times over the stats (decyzja MG z 25.09).
   */
  quiet?: boolean;
}

/**
 * Rzut, który wysyła sam wołający, a nie kubek — każdy ma własne zdarzenie
 * gniazda. Najpierw rzuty Interfejsu w Sieci (zlecenie MG z 14.11.2026:
 * zdolność w runie, Paf i Agresor, Ślizg, Skaner), od 16.12 także targ Fixera
 * i partia farmaceutyków (decyzja MG). Klik nie rzuca od razu: kubek się
 * świeci, gracz go chwyta, potrząsa i może dorzucić Szczęście z menu kubka.
 *
 * Wołający zostawia tu `fire`, które wysyła zdarzenie z gestem i Szczęściem
 * i samo pokazuje wynik nad mapą. Jego okno może być już zamknięte, kiedy kubek
 * poleci — `fire` nie trzyma się jego stanu, tylko kanału ogłoszeń.
 */
export interface PendingDirect {
  /** Karta, której Szczęście ten rzut może wydać. */
  characterId: string;
  characterName: string;
  /** Napis na kubku, np. `Backdoor · Interfejs 6`. */
  title: string;
  /** Suma do kości — kubek dopisze ją do napisu razem z nastawionym Szczęściem. */
  modifierTotal?: number;
  /** Rozróżnia dwa ładunki z tym samym napisem — dzwonek kubka gra przy każdym. */
  key: string;
  fire: (gesture: RollGesture, luck: number) => void;
}

interface RollStoreState {
  /** Open roll dialog (null = closed). */
  target: RollTarget | null;
  /** Check loaded into the cup, waiting for the throw. */
  pending: PendingRoll | null;
  /** Initiative loaded into the cup (mutually exclusive with `pending`). */
  initiative: PendingInitiative | null;
  /** Attack loaded into the cup (stage 16). */
  attack: PendingAttack | null;
  /** Evasion loaded into the cup (stage 16). */
  evasion: PendingEvasion | null;
  /** Grapple test loaded into the cup (stage 14d). */
  grapple: PendingGrapple | null;
  /** Konfrontacja loaded into the cup (stage 23c). */
  facedown: PendingFacedown | null;
  /** Character-creator stat spread loaded into the cup (stage 25a). */
  creation: PendingCreation | null;
  /** Rzut z własnym zdarzeniem: Sieć (14.11), targ i farmaceutyki (16.12). */
  direct: PendingDirect | null;
  /**
   * Szczęście zadeklarowane w menu kubka (22.10.2026, decyzja MG) — jedno
   * pole dla każdego rzutu, który je przyjmuje: Test z karty, atak, Unik,
   * Pochwycenie, Konfrontacja i ich odpowiedzi. Zeruje się z każdym nowym
   * ładunkiem; Test z okna rzutu wnosi tu to, co gracz wybrał w oknie.
   */
  cupLuck: number;
  /** Last dialog choices, reused for the next roll (and by Shift+click). */
  lastModifier: number;
  lastVisibility: 'public' | 'gm';
  /** Last aimed location of a damage roll (stage 15). */
  lastLocation: CpredHitLocation;
  /**
   * Karty ataku, których obrażenia kubek przestał wołać (14.10): odłożone `Esc`
   * albo już rzucone, zanim serwer oznaczył kartę. Tylko w tej karcie przeglądarki.
   */
  skippedDamageCalls: ReadonlySet<number>;
  /**
   * Wezwania do Uniku odłożone `Esc` albo już rzucone (17.10), kluczem
   * `evasionCallKey`. Odkłada się tylko kubek — wezwanie nad kubkiem zostaje,
   * dopóki serwer czeka na decyzję.
   */
  skippedEvasionCalls: ReadonlySet<string>;
  /**
   * Ręka trzyma kubek i nim potrząsa (17.10). Mapa pod kursorem wtedy nie
   * planuje marszu ani nie celuje: ten ruch wskaźnika należy do kubka.
   */
  cupHeld: boolean;

  openDialog: (target: RollTarget) => void;
  closeDialog: () => void;
  loadCup: (pending: PendingRoll) => void;
  loadInitiativeCup: (initiative: PendingInitiative) => void;
  loadAttackCup: (attack: PendingAttack) => void;
  loadEvasionCup: (evasion: PendingEvasion) => void;
  loadGrappleCup: (grapple: PendingGrapple) => void;
  loadFacedownCup: (facedown: PendingFacedown) => void;
  loadCreationCup: (creation: PendingCreation) => void;
  loadDirectCup: (direct: PendingDirect) => void;
  clearCup: () => void;
  setCupLuck: (luck: number) => void;
  remember: (modifier: number, visibility: 'public' | 'gm') => void;
  rememberLocation: (location: CpredHitLocation) => void;
  skipDamageCall: (messageId: number) => void;
  /** „Na kubek" z karty ataku — odłożone obrażenia znów czekają na kubku. */
  restoreDamageCall: (messageId: number) => void;
  skipEvasionCall: (key: string) => void;
  setCupHeld: (held: boolean) => void;
}

/** Every slot of the cup, cleared. Spread it before setting the new one. */
const EMPTY_CUP = {
  pending: null,
  initiative: null,
  attack: null,
  evasion: null,
  grapple: null,
  facedown: null,
  creation: null,
  direct: null,
  cupLuck: 0,
} as const;

export const useRollStore = create<RollStoreState>((set) => ({
  target: null,
  pending: null,
  initiative: null,
  attack: null,
  evasion: null,
  grapple: null,
  facedown: null,
  creation: null,
  direct: null,
  cupLuck: 0,
  lastModifier: 0,
  lastVisibility: 'public',
  lastLocation: 'body',
  skippedDamageCalls: new Set<number>(),
  skippedEvasionCalls: new Set<string>(),
  cupHeld: false,

  openDialog: (target) => set({ target }),
  closeDialog: () => set({ target: null }),
  // Only one thing can sit in the cup at a time — loading anything empties it.
  loadCup: (pending) =>
    set({ ...EMPTY_CUP, pending, cupLuck: pending.request.luckSpent ?? 0, target: null }),
  loadInitiativeCup: (initiative) => set({ ...EMPTY_CUP, initiative, target: null }),
  loadAttackCup: (attack) => set({ ...EMPTY_CUP, attack, target: null }),
  loadEvasionCup: (evasion) => set({ ...EMPTY_CUP, evasion, target: null }),
  loadGrappleCup: (grapple) => set({ ...EMPTY_CUP, grapple, target: null }),
  loadFacedownCup: (facedown) => set({ ...EMPTY_CUP, facedown, target: null }),
  loadCreationCup: (creation) => set({ ...EMPTY_CUP, creation, target: null }),
  loadDirectCup: (direct) => set({ ...EMPTY_CUP, direct, target: null }),
  clearCup: () => set({ ...EMPTY_CUP }),
  setCupLuck: (cupLuck) => set({ cupLuck }),
  setCupHeld: (cupHeld) => set({ cupHeld }),
  remember: (lastModifier, lastVisibility) => set({ lastModifier, lastVisibility }),
  rememberLocation: (lastLocation) => set({ lastLocation }),
  skipDamageCall: (messageId) =>
    set((state) => ({ skippedDamageCalls: new Set(state.skippedDamageCalls).add(messageId) })),
  restoreDamageCall: (messageId) =>
    set((state) => {
      const skippedDamageCalls = new Set(state.skippedDamageCalls);
      skippedDamageCalls.delete(messageId);
      return { skippedDamageCalls };
    }),
  skipEvasionCall: (key) =>
    set((state) => ({ skippedEvasionCalls: new Set(state.skippedEvasionCalls).add(key) })),
}));

/**
 * Shift+click path: skips the dialog and loads the cup straight away with the
 * last used modifier and visibility (no Luck — spending it is always a
 * deliberate choice).
 */
export function quickLoadCup(
  target: RollTarget,
  data: CpredCharacterData,
  registry: CpredRegistry,
): void {
  const store = useRollStore.getState();
  const isCheck = target.kind === 'skill' || target.kind === 'stat';
  const request: CpredRollRequest = {
    kind: target.kind,
    ...(target.skillId ? { skillId: target.skillId } : {}),
    ...(target.statId ? { statId: target.statId } : {}),
    ...(target.weaponRowId ? { weaponRowId: target.weaponRowId } : {}),
    ...(target.kind === 'damage' ? { location: store.lastLocation } : {}),
    // Damage and Death Saves take no situational modifier by default: the
    // remembered check modifier must not silently ride along.
    modifier: isCheck ? store.lastModifier : 0,
    luckSpent: 0,
  };
  const planned = planCpredRoll(data, registry, request);
  if (!planned.ok) return;
  store.loadCup({
    ...target,
    request,
    // A damage roll or a Death Save is always public: the table needs to see
    // what happened to the target.
    visibility: isCheck ? store.lastVisibility : 'public',
    title: planned.plan.title,
    modifierTotal: planned.plan.modifierTotal,
  });
}

/**
 * Ładuje Test Umiejętności **figury bez karty** (31.08).
 *
 * Osobna funkcja, bo `quickLoadCup` planuje z karty, a statysta jej nie ma:
 * kartę syntetyzuje serwer z profilu (`sheetFromCombatProfile`) i to on liczy
 * wszystko, co się liczy — Cechę, poziom, karę za rany i za Zwarcie. Kubek
 * pokazuje więc **podgląd**, nie werdykt, i mówi to jedną liczbą: poziomem
 * Umiejętności wpisanym w profilu.
 *
 * Agent federalny rzuca tak swoją Wartością bojową w piętnastu Testach z s. 159,
 * bo dla niego Cecha i Umiejętność to już jedna liczba (`combatProfileWithCombatValue`
 * zeruje Cechy) — i dlatego podgląd nie próbuje dodawać do niej niczego z Cech.
 */
export function loadFigureSkillCup(
  figure: { tokenId: string; name: string },
  skill: { id: string; name: string; level: number },
): void {
  const store = useRollStore.getState();
  store.loadCup({
    characterName: figure.name,
    attackerTokenId: figure.tokenId,
    kind: 'skill',
    skillId: skill.id,
    request: {
      kind: 'skill',
      skillId: skill.id,
      modifier: store.lastModifier,
      luckSpent: 0,
    },
    visibility: store.lastVisibility,
    title: `${skill.name} — ${figure.name}`,
    modifierTotal: skill.level + store.lastModifier,
  });
}

/** Loads a Death Save into the cup — no dialog, the rules leave no choices. */
export function loadDeathSaveCup(
  characterId: string,
  characterName: string,
  data: CpredCharacterData,
  registry: CpredRegistry,
): void {
  quickLoadCup({ characterId, characterName, kind: 'deathSave' }, data, registry);
}

/**
 * Loads „Ustabilizowanie" into the cup (stage 14b).
 *
 * Planned by hand rather than through `planCpredRoll`, because the DV depends
 * on the *target's* wound threshold and only the server may read it — the cup
 * label therefore shows the modifier the medic carries, and the card that lands
 * on chat shows the PT it was measured against.
 */
export function loadStabilizeCup(
  medic: { characterId: string; characterName: string },
  target: { tokenId: string; name: string },
  data: CpredCharacterData,
  registry: CpredRegistry,
): void {
  const store = useRollStore.getState();
  const candidates = registry.skills.filter(
    (skill) => skill.id === CPRED_FIRST_AID_SKILL_ID || skill.id === CPRED_PARAMEDIC_SKILL_ID,
  );
  if (candidates.length === 0) return;
  const skill = candidates.reduce((best, entry) =>
    cpredSkillLevel(data, entry.id) > cpredSkillLevel(data, best.id) ? entry : best,
  );
  // Etap 39: Cecha **jak teraz**, tak jak liczy ją serwer — podgląd kubka
  // i werdykt muszą dojść do tej samej liczby. Etap 59a: z czipem i Skanerem
  // medycznym, tak jak `skillBreakdown` w planerze.
  const modifierTotal =
    cpredEffectiveStats(data)[skill.stat] +
    cpredSkillLevel(data, skill.id) +
    (cpredChromeSkillBonus(data, skill.id)?.value ?? 0) +
    cpredChemSkillBonus(data, skill.id) +
    cpredSheetWoundCheckPenalty(data);

  store.loadCup({
    characterId: medic.characterId,
    characterName: medic.characterName,
    kind: 'stabilize',
    skillId: skill.id,
    request: {
      kind: 'stabilize',
      skillId: skill.id,
      stabilizeTokenId: target.tokenId,
      modifier: 0,
      luckSpent: 0,
    },
    // A stabilization is the table's business: somebody is bleeding out.
    visibility: 'public',
    title: `Ustabilizowanie → ${target.name}`,
    modifierTotal,
  });
}

/**
 * Loads „Leczenie" of one Critical Injury into the cup (stage 30b).
 *
 * Hand-planned like `loadStabilizeCup` above and for the same reason: the PT is
 * printed beside the *target's* wound and only the server may read it, so the
 * cup shows what the healer brings and the chat card shows what it was measured
 * against. The Medyk-only branch is the one place a skill level does not come
 * from `data.skills` — Chirurgia is bought with Medycyna points, not skill ones.
 */
export function loadTreatInjuryCup(
  healer: { characterId: string; characterName: string },
  target: { tokenId: string; name: string },
  injury: { id: string; name: string },
  option: CpredCareOption,
  data: CpredCharacterData,
  registry: CpredRegistry,
  mode: CpredCareMode = 'treatment',
): void {
  const store = useRollStore.getState();
  const level = isCpredMedicineSkillId(option.skillId)
    ? cpredMedicineSkillLevel(data, registry, option.skillId)
    : cpredSkillLevel(data, option.skillId) +
      (cpredChromeSkillBonus(data, option.skillId)?.value ?? 0) +
      cpredChemSkillBonus(data, option.skillId);
  // Both Medyk-only Skills are TECH-based (s. 149), so the fallback is theirs.
  const stat = registry.skills.find((skill) => skill.id === option.skillId)?.stat ?? 'tech';
  const modifierTotal = cpredEffectiveStats(data)[stat] + level + cpredSheetWoundCheckPenalty(data);

  store.loadCup({
    characterId: healer.characterId,
    characterName: healer.characterName,
    kind: 'treatInjury',
    request: {
      kind: 'treatInjury',
      treatTokenId: target.tokenId,
      treatInjuryId: injury.id,
      treatMode: mode,
      treatSkillId: option.skillId,
      modifier: 0,
      luckSpent: 0,
    },
    // Somebody's arm is being sewn back on: the table watches.
    visibility: 'public',
    title: `${CPRED_CARE_MODE_LABELS[mode]}: ${injury.name} → ${target.name}`,
    modifierTotal,
  });
}

/**
 * Ładuje Test Efektu Charyzmy do kubka (etap 30d, s. 144).
 *
 * Planowane przez `planCpredRoll`, bo cały rachunek stoi na karcie: ranga plus
 * kara za rany. PT nie jedzie w prośbie — zna je serwer z liczebności
 * publiczności, a kubek pokazuje tylko to, co Rocker do niego wkłada.
 */
export function loadCharismaCup(
  rocker: { characterId: string; characterName: string },
  audience: CpredCharismaAudience,
  purpose: CpredCharismaPurpose,
  data: CpredCharacterData,
  registry: CpredRegistry,
  /** Etap 71f: grupa fanów, do której pada prośba, i dopisek (kto / o co). */
  extra: { fanGroupId?: string; note?: string } = {},
): void {
  const store = useRollStore.getState();
  const note = extra.note?.trim() ?? '';
  const request: CpredRollRequest = {
    kind: 'charisma',
    charismaAudience: audience,
    charismaPurpose: purpose,
    ...(extra.fanGroupId ? { charismaFanGroupId: extra.fanGroupId } : {}),
    ...(note ? { charismaNote: note } : {}),
    modifier: store.lastModifier,
    luckSpent: 0,
  };
  const planned = planCpredRoll(data, registry, request);
  if (!planned.ok) return;
  store.loadCup({
    characterId: rocker.characterId,
    characterName: rocker.characterName,
    kind: 'charisma',
    request,
    visibility: store.lastVisibility,
    title: planned.plan.title,
    modifierTotal: planned.plan.modifierTotal,
  });
}

/**
 * Ładuje Prowizorkę Technika do kubka (etap 71c0, s. 147).
 *
 * Planowana przez `planCpredRoll`, jak Charyzma: TECH + Podstawowe naprawy
 * + Naprawa stoją na karcie. PT („typowej naprawy takiej rzeczy”) zna tylko
 * serwer — z pasma ceny wpisu Kompendium — więc kubek pokazuje, co Technik
 * wnosi, a karta na czacie, przeciw czemu rzucał. Rzut jest jawny: łatę widać
 * na kurtce, a MG musi wiedzieć, że pancerz trzyma się na taśmie.
 */
export function loadFieldRepairCup(
  technik: { characterId: string; characterName: string },
  armorRowId: string,
  data: CpredCharacterData,
  registry: CpredRegistry,
): void {
  const store = useRollStore.getState();
  const request: CpredRollRequest = {
    kind: 'fieldRepair',
    fieldRepairArmorRowId: armorRowId,
    modifier: 0,
    luckSpent: 0,
  };
  const planned = planCpredRoll(data, registry, request);
  if (!planned.ok) return;
  store.loadCup({
    characterId: technik.characterId,
    characterName: technik.characterName,
    kind: 'fieldRepair',
    request,
    visibility: 'public',
    title: planned.plan.title,
    modifierTotal: planned.plan.modifierTotal,
  });
}

const WORK_CUP_TITLES: Record<CpredWorkRollKind, string> = {
  repair: 'Naprawa',
  vehicleUpgrade: 'Ulepszanie',
  itemUpgrade: 'Ulepszanie',
  fabricate: 'Wytwarzanie',
};

/**
 * Ładuje pracę Technika do kubka: zwykłą naprawę albo montaż ulepszenia auta
 * (etap 71c2), Ulepszanie przedmiotu albo Wytwarzanie (etap 71d2).
 * Kubek pokazuje, co wnosi karta (Umiejętność, Naprawa albo Ulepszanie,
 * Moto); PT, czas i cenę surowców wpisuje serwer z celu — karta rzutu mówi,
 * przeciw czemu rzucano, a MG dostaje na niej przycisk zegara.
 */
export function loadWorkCup(
  repairer: { characterId: string; characterName: string },
  work: {
    kind: CpredWorkRollKind;
    target: CpredRepairTarget;
    skillId: string;
    /** „Kurtka (Kord)”, „Osa — Kolczatka” — tytuł kubka; serwer i tak pisze własny. */
    targetName: string;
    vehicleUpgradeId?: string;
    /** Etap 71d2: sposób Ulepszania przedmiotu (s. 148). */
    itemUpgradeId?: string;
    /** Przy amunicji niestandardowej: wybrany nabój. */
    itemUpgradeAmmoId?: string;
  },
  data: CpredCharacterData,
  registry: CpredRegistry,
): boolean {
  const store = useRollStore.getState();
  const request: CpredRollRequest = {
    kind: work.kind,
    repairTarget: work.target,
    repairSkillId: work.skillId,
    ...(work.vehicleUpgradeId ? { vehicleUpgradeId: work.vehicleUpgradeId } : {}),
    ...(work.itemUpgradeId ? { itemUpgradeId: work.itemUpgradeId } : {}),
    ...(work.itemUpgradeAmmoId ? { itemUpgradeAmmoId: work.itemUpgradeAmmoId } : {}),
    modifier: 0,
    luckSpent: 0,
  };
  const planned = planCpredRoll(data, registry, request);
  if (!planned.ok) return false;
  store.loadCup({
    characterId: repairer.characterId,
    characterName: repairer.characterName,
    kind: work.kind,
    request,
    visibility: 'public',
    title: `${WORK_CUP_TITLES[work.kind]}: ${work.targetName}`,
    modifierTotal: planned.plan.modifierTotal,
  });
  return true;
}

/**
 * Ładuje Test Rzetelności do kubka (etap 30d, s. 151).
 *
 * Kubek pokazuje `0`, bo tu naprawdę nie ma czego dodać: ranga kupuje
 * **szansę**, a nie modyfikator, i kość leci goła. Rzut jest publiczny —
 * publikacja jest sprawą stołu.
 */
export function loadReliabilityCup(
  media: { characterId: string; characterName: string },
  proof: CpredProofLevel,
  data: CpredCharacterData,
  registry: CpredRegistry,
  /** Etap 71f (G30): temat materiału i „wraca z nowymi informacjami”. */
  topic: string,
  newInfo: boolean,
): void {
  const store = useRollStore.getState();
  const request: CpredRollRequest = {
    kind: 'reliability',
    reliabilityProof: proof,
    reliabilityTopic: topic.trim(),
    ...(newInfo ? { reliabilityNewInfo: true } : {}),
  };
  const planned = planCpredRoll(data, registry, request);
  if (!planned.ok) return;
  store.loadCup({
    characterId: media.characterId,
    characterName: media.characterName,
    kind: 'reliability',
    request,
    visibility: 'public',
    title: planned.plan.title,
    modifierTotal: 0,
  });
}

/** Ładuje potajemny Test Pogłosek MG (etap 30d, s. 151) — zawsze szeptem. */
export function loadRumourCup(
  media: { characterId: string; characterName: string },
  data: CpredCharacterData,
  registry: CpredRegistry,
): void {
  const store = useRollStore.getState();
  const request: CpredRollRequest = { kind: 'rumour', modifier: 0, luckSpent: 0 };
  const planned = planCpredRoll(data, registry, request);
  if (!planned.ok) return;
  store.loadCup({
    characterId: media.characterId,
    characterName: media.characterName,
    kind: 'rumour',
    request,
    // „potajemny Test" — karta idzie do MG i do autora, nigdy na stół.
    visibility: 'gm',
    title: planned.plan.title,
    modifierTotal: planned.plan.modifierTotal,
  });
}
