import type {
  CharacterView,
  CpredSightUser,
  ScenePoint,
  CpredStatEffect,
  CombatView,
  CombatantView,
  CpredCharacterData,
  CpredCriticalInjuryRow,
  CpredHotbarGroup,
  CpredHotbarSlot,
  CpredHotbarWeaponGroup,
  CpredVisionMode,
  NetDeviceKind,
  NetDeviceMoveSlot,
  NetDeviceVerbSlot,
  NetOperatedState,
  TokenView,
  TurnBudgetView,
} from '@vtt/shared';
import { peopleFirst } from './creature-cards.js';
import {
  cpredDrug,
  cpredEffectiveStats,
  hasCyberarm,
  cpredWorkingCyberware,
  cpredEmpMoveModifiers,
  metresBetweenTokens,
  metresForRules,
  CPRED_ACTION_GRAPPLE,
  CPRED_ACTION_HOLD,
  CPRED_ACTION_JUMP,
  CPRED_ACTION_SCANNER,
  CPRED_ACTION_SNEAK,
  CPRED_ACTION_STABILIZE,
  CPRED_ACTION_COMBAT_AWARENESS,
  CPRED_ACTION_FIELD_REPAIR,
  CPRED_ACTION_SANDEVISTAN,
  ROLE_GM,
  cpredChromeJumpCost,
  cpredSandevistanStatus,
  cpredSheetFabrication,
  attachmentProfilesOf,
  coverStanding,
  cpredHotbarGroups,
  cpredHotbarInHand,
  cpredRoleAbilityRank,
  CPRED_ACTION_BACKUP,
  CPRED_BACKUP_ABILITY,
  CPRED_COMBAT_AWARENESS_ABILITY,
  PACE_FALLBACK_CAP_M,
  cpredInterfaceRank,
  cpredMoveBudgetFromSheet,
  cpredWeaponModeSlot,
  effectiveArmorSp,
  empFromHumanity,
  cpredTurnRefusalInput,
  hotbarSlotsFor,
  cpredSheetHpMax,
  humanityMaxWith,
  isAmmoEntry,
  glyphHasNightSight,
  isWeaponEntry,
  NET_DEVICE_MESSAGES,
  netOperatedCost,
  resolveWeapon,
  sanitizeCriticalInjuryRows,
  toAmmoProfile,
} from '@vtt/shared';
import {
  myOperatedTokenIds,
  operatedFigureOf,
  operatedMoveSlot,
  operatedRailRefusal,
  operatedTurnRefusal,
  operatedVerbSlots,
  type OperatedEntry,
} from './net-operated.js';
import { useNetRunStore } from './stores/netRunStore.js';
import { loadAttackFor, vehicleShotAt } from './attack-targeting.js';
import { coverAt } from './stores/coverStore.js';
import {
  clearWeaponJam,
  setVisionMode,
  combatErrorText,
  reloadWeapon,
  reloadVehicleMount,
  requestSneak,
  setTokenTarget,
  sneakErrorText,
  spendCombatAction,
  sendSandevistan,
  stopSneak,
} from './socket.js';
import { watchSneakApproval } from './sneak.js';
import { tokenErrorText } from './mapErrors.js';
import { useAimMenuStore } from './stores/aimMenuStore.js';
import { nextTarget, targetOf, useTargetStore } from './stores/targetStore.js';
import { loadScanRoll } from './net-cup.js';
import { useAttackStore } from './stores/attackStore.js';
import { useAuthStore } from './stores/authStore.js';
import { useCharacterStore } from './stores/characterStore.js';
import { noteAck, notifyInfo, notifyRefusal } from './notices.js';
import { useCombatStore } from './stores/combatStore.js';
import { useCompendiumStore } from './stores/compendiumStore.js';
import { useGameTimeStore } from './stores/gameTimeStore.js';
import { fireModeKey, useHudStore, type HudActiveWeapon } from './stores/hudStore.js';
import { useSelectionStore } from './stores/selectionStore.js';
import { useTokenStore } from './stores/tokenStore.js';
import { armJump, disarmJump } from './jump.js';
import { useSceneStore } from './stores/sceneStore.js';
import { loadFieldRepairCup } from './stores/rollStore.js';
import { mountAutofireOnly, mountReloadTarget, withTokenMounts } from './chase-mounts.js';
import { chaseErrorText } from './components/ChaseVehicleMenu.js';

/**
 * The wiring behind the combat HUD (stage 16f).
 *
 * Plain functions reading the stores rather than hooks, because the bar has two
 * mouths: the buttons in `CombatHud` and the number keys in `MapArea`. A second
 * copy of „what does slot 3 do" living in the keyboard handler is precisely how
 * the two would drift apart, so both call in here.
 *
 * Nothing in this file decides a rule. The slots come from `hotbarSlotsFor` in
 * `shared`, the refusals come with them, and every activation ends in an event
 * that already existed — `weapon:reload`, `combat:action`, or the attack path
 * of stage 16b.
 */

/**
 * The numbers under the portrait (stage 27h).
 *
 * Everything here is *derived*, never stored: SP ablates on the armour row,
 * RUCH shrinks with wounds and injuries, and EMP falls out of Humanity. The
 * panel asks the same functions the sheet and the turn tracker ask, so three
 * places cannot disagree about how hurt somebody is.
 */
export interface HudVitals {
  /** Role from the registry („Solo"), or null for an NPC nobody gave one. */
  roleName: string | null;
  /** Stopping Power still standing on the body and on the head. */
  armor: { body: number; head: number } | null;
  /** RUCH after penalties, with the metres one Move Action buys. */
  move: { points: number; metres: number; note: string | null } | null;
  /** EMP as play uses it — derived from current Humanity, not from the stat. */
  emp: { current: number; max: number } | null;
}

/** Everything the HUD draws for one token, gathered from four stores. */
export interface HudContext {
  token: TokenView | null;
  /** This token's row in the fight, or null outside combat. */
  combatant: CombatantView | null;
  /** Budget of that row; the tracker fills it once the fight has started. */
  turn: TurnBudgetView | null;
  slots: CpredHotbarSlot[];
  /**
   * The same slots as the panel draws them (stage 27h): one row per weapon,
   * fire modes folded inside. This is what carries the number keys — `slots`
   * keeps its own for nobody, because the bot reads that list by id.
   */
  groups: CpredHotbarGroup[];
  /** Portrait numbers; null for a token with neither sheet nor profile. */
  vitals: HudVitals | null;
  /**
   * Is this the figure the initiative queue is waiting on right now?
   *
   * Not the same question as `isActiveTurn`, which is „may this token act" and
   * is true for everybody outside a fight. This one is „the queue has stopped
   * here", and it is what puts the banner over the panel. A player whose view
   * of the queue is blanked (a hidden NPC is up) gets false, which is honest:
   * they do not know whose turn it is either.
   */
  acting: boolean;
  isGm: boolean;
  /** Is it this token's turn? Always true outside a fight — nothing is waiting. */
  isActiveTurn: boolean;
  /** Why the whole bar is greyed out („nie twoja tura"), or null. */
  refusal: string | null;
  /**
   * Is the figure in the panel also the one being steered?
   *
   * False while the rail is merely *describing* somebody — the default it picks
   * at login, or the figure remembered from before a right click. Reading a
   * character sheet must not silently make the next click on the floor a march,
   * so the crosshair, the walk preview and the armed weapon all stay off until
   * the user commits by clicking the figure (or pressing one of its slots).
   */
  steering: boolean;
  /**
   * „Ta figura ma kartę, tylko nie twoją" — jedyny powód pustego paska, którego
   * do 28.08 nic nie tłumaczyło.
   *
   * Żeton może należeć do gracza, a jego karta mieć `ownerId = null` (NPC MG)
   * albo cudzego właściciela. Serwer wysyła graczowi **wyłącznie** karty, które
   * są jego (`fetchCharactersFor`), więc `characters[token.characterId]` jest
   * wtedy puste i `hotbarSlotsFor` dostaje `sheet: null`: pasek pokazuje same
   * Akcje, bez jednej broni, i wygląda dokładnie jak zepsuty. Karta nadal nie
   * jedzie do gracza — zmienia się tylko to, że pasek mówi, czego brakuje
   * i kto to naprawia.
   *
   * Zawsze `false` u MG: MG ma wszystkie karty, więc ten stan u niego nie
   * istnieje.
   */
  sheetNotMine: boolean;
  /**
   * Rany, które ta figura nosi — **tylko gdy karty tej figury tu nie ma**
   * (31.08, od 71h2 także postać kolegi z drużyny). Kto kartę ma, opatruje na
   * niej; statysta nie miał ran dotąd gdzie pokazać, a Medyk gracza nie
   * otworzy cudzej karty (#88).
   *
   * Czytane z publicznej części żetonu, nie z profilu bojowego: profil jedzie
   * wyłącznie do MG i właściciela, a Medyk gracza ma mieć co załatać.
   */
  injuries: CpredCriticalInjuryRow[];
  /**
   * Umiejętności, którymi ta figura bez karty może rzucić (31.08) — pusta
   * lista przy postaci i przy każdym statyście, któremu nikt niczego nie
   * wpisał. Wsparcie 10. poziomu przynosi tu swoje piętnaście z s. 159.
   */
  figureSkills: { id: string; name: string; level: number }[];
  /**
   * Efekty czasowe na Cechach (etap 39) — chipy nad bronią.
   *
   * Czytane z **karty**, więc widzi je tylko ten, kto tę kartę widzi: własną
   * postać gracz widzi zawsze, cudzą NPC-ową wyłącznie MG. Figura bez karty ma
   * pustą listę i będzie ją miała, dopóki efekty statystów są poza zakresem
   * (etap 39, „Poza zakresem").
   */
  statEffects: CpredStatEffect[];
  /**
   * Trwały cel prowadzonej figury (etap 69): nazwa i dystans w metrach zasad —
   * kafel broni w ręku liczy z niego PT, zanim gracz kliknie. Null, gdy figura
   * nie jest prowadzona, nie ma celu albo cel zniknął z widoku.
   */
  target: { tokenId: string; name: string; metres: number } | null;
  /**
   * Figura urządzenia przejęta w Sieci (etap 70b) — belka pokazuje wtedy
   * urządzenie, nie postać: jego PW, węzeł, przez który jest trzymane, stan
   * aktywacji i czynności poza strzałem (obrót kamery, „Wyłącz”). Null przy każdej
   * innej figurze i zawsze u MG.
   */
  device: HudDevice | null;
}

export interface HudDevice {
  name: string;
  kind: NetDeviceKind;
  nodeLabel: string;
  state: NetOperatedState;
  hp: { current: number; max: number } | null;
  verbs: NetDeviceVerbSlot[];
  /** Kafel „Ruch” drona (70c) — metry z aktywacji; null u figury, która stoi. */
  move: NetDeviceMoveSlot | null;
}

/**
 * Why this token may not act right now, as a sentence.
 *
 * The same comparison the server makes (`applySpend`), and deliberately without
 * a „only when we know who is acting" guard: a player is often not told whose
 * turn it is — `filterCombatForPlayer` blanks `activeCombatantId` whenever a
 * hidden NPC is acting — and „I don't know" still means „not mine". The GM is
 * never refused (stage 14b logs the overspend instead), so they never get one.
 */
export function hudTurnRefusal(
  combat: CombatView | null,
  tokenId: string | null,
  isGm: boolean,
  /**
   * Runda pościgu, która stoi na Wyścigu (72c, `ChaseSettings.race`). Pusty
   * wskaźnik sam tego nie mówi — gracz dostaje go także w turze ukrytego NPC-a.
   */
  raceRound: number | null = useSceneStore.getState().scene?.chase?.race?.round ?? null,
): string | null {
  if (!tokenId || isGm || !combat) return null;
  const combatant = combat.combatants.find((row) => row.tokenId === tokenId);
  if (!combatant) return null;
  // Przed pierwszą rundą nikt nie ma tury (#63, T8b) — „to nie jest tura tej
  // postaci” brzmiało, jakby ktoś inny już działał.
  if (combat.round === 0) {
    return 'Walka jeszcze się nie zaczęła — poczekaj, aż MG rozpocznie pierwszą rundę.';
  }
  if (combat.activeCombatantId === null && raceRound === combat.round) {
    return 'Runda czeka na Wyścig — kierowcy rzucają, zanim ktokolwiek zagra turę.';
  }
  if (combat.activeCombatantId !== combatant.id) {
    return 'To nie jest tura tej postaci — poczekaj na swoją kolej.';
  }
  return null;
}

/**
 * The three numbers under the portrait, for whichever kind of figure this is.
 *
 * A character reads its sheet; a statist (stage 16b) has one armour value and
 * no Humanity at all, so it gets an armour chip and nothing else — an extra is
 * a gun and a jacket, and inventing a RUCH for it would be inventing a rule.
 * A token with neither is not described here at all: the panel then shows the
 * name and the hit points, which is everything anybody knows about it.
 */
function hudVitalsFor(sheet: CpredCharacterData | null): HudVitals | null {
  if (sheet) {
    const roles = useCharacterStore.getState().registry.roles;
    const max = cpredSheetHpMax(sheet);
    const budget = cpredMoveBudgetFromSheet({
      move: sheet.stats.move,
      hpCurrent: sheet.hpCurrent,
      hpMax: max,
      armor: sheet.armor,
      injuries: sheet.criticalInjuries,
      statEffects: sheet.statEffects,
      // Etap 79g2 (G2): cybernoga wyłączona EMP — jak Złamana noga.
      extra: cpredEmpMoveModifiers(sheet),
    });
    const ceiling = humanityMaxWith(sheet.stats, sheet.cyberware);
    return {
      roleName: roles.find((role) => role.id === sheet.roleId)?.name ?? null,
      armor: {
        body: effectiveArmorSp(sheet.armor, 'body'),
        head: effectiveArmorSp(sheet.armor, 'head'),
      },
      move: {
        points: budget.move,
        metres: budget.metresPerMove,
        // Why it is not the printed RUCH — the same sentence the turn tracker
        // shows, so a shrunken budget is never a mystery („Pancerz −2").
        note:
          budget.modifiers.length > 0
            ? budget.modifiers
                .map(
                  (modifier) =>
                    `${modifier.label} ${modifier.value > 0 ? '+' : ''}${modifier.value}`,
                )
                .join(' · ')
            : null,
      },
      emp: { current: empFromHumanity(sheet.humanityCurrent), max: empFromHumanity(ceiling) },
    };
  }

  // Figura bez karty nie ma czym wypełnić paska (etap 38a) — do 38a jej OB
  // czytało się z profilu bojowego żetonu, a profil zniknął razem z gałęzią.
  return null;
}

/**
 * Kto patrzy z tej figury (etap 86) — ta sama reguła co na serwerze
 * (`loadFigureSenses`): kamera, wieżyczka i dron mają noktowizję z góry, a one
 * i karta bez gracza włączają optykę same, gdy scena jest ciemna.
 */
function hudSightUser(token: TokenView, character: CharacterView | null): CpredSightUser {
  const scene = useSceneStore.getState().effectiveScene;
  const dark = scene?.id === token.sceneId && scene.visibility === 'dynamic' && scene.dark;
  const device = glyphHasNightSight(token.glyph);
  const npc = character !== null && !character.ownerId && !character.heldOwnerId;
  return { device, auto: dark && (device || npc) };
}

/** Builds the whole HUD state for one token by reading the stores. */
export function hudContextFor(tokenId: string | null): HudContext {
  const isGm = useAuthStore.getState().user?.role === ROLE_GM;
  const token = tokenId ? (useTokenStore.getState().tokens[tokenId] ?? null) : null;
  const combat = useCombatStore.getState().combat;
  const combatant = token
    ? (combat?.combatants.find((row) => row.tokenId === token.id) ?? null)
    : null;
  // Przejęta figura (70b): jej własny wiersz w kolejce jest pomijany, a jej
  // czynności płaci netrunner — więc ani jej budżet, ani jej tura nie mówią nic.
  const operated = operatedFigureOf(tokenId);
  const turn = operated ? null : (combatant?.turn ?? null);
  const refusal = operated
    ? operatedTurnRefusal(operated, combat)
    : hudTurnRefusal(combat, tokenId, isGm);
  const steering = tokenId !== null && useSelectionStore.getState().tokenId === tokenId;

  if (!token) {
    return {
      token: null,
      combatant: null,
      turn: null,
      slots: [],
      groups: [],
      vitals: null,
      acting: false,
      isGm,
      isActiveTurn: false,
      refusal: null,
      steering: false,
      sheetNotMine: false,
      injuries: [],
      figureSkills: [],
      statEffects: [],
      target: null,
      device: null,
    };
  }

  if (operated) return operatedHudContext(token, operated, combat, refusal, steering);

  const character = token.characterId
    ? (useCharacterStore.getState().characters[token.characterId] ?? null)
    : null;
  const compendium = useCompendiumStore.getState();
  const weaponTypeById = new Map(Object.entries(compendium.weaponTypeById));

  const slots = hotbarSlotsFor({
    // Etap 65d2: kierowca widzi na pasku broń pokładową swojego auta.
    sheet: character ? withTokenMounts(character.data, token) : null,
    // Etap 46c: granaty i rakiety przychodzą z ekwipunku — pasek liczy zapas.
    ...(character ? { stockGear: character.data.gear } : {}),
    // Etap 86: NPC i urządzenie włączają optykę same na ciemnej scenie.
    sight: hudSightUser(token, character),
    // Etap 69: obrażenia gołych rąk na kaflu idą z BC „jak teraz” (s. 176).
    unarmed: character
      ? {
          body: cpredEffectiveStats(character.data).body,
          cyberarm: hasCyberarm(cpredWorkingCyberware(character.data)),
        }
      : null,
    resolve: (compendiumId) => {
      const entry = compendiumId ? compendium.entries[compendiumId] : undefined;
      return entry && isWeaponEntry(entry) ? resolveWeapon(entry, { weaponTypeById }) : null;
    },
    // Stage 16g: what is in the magazine decides how the slot behaves — a
    // shotgun loaded with shot aims a cone, not a bullet.
    resolveAmmo: (ammoId) => {
      const entry = compendium.entries[ammoId];
      return entry && isAmmoEntry(entry) ? toAmmoProfile(entry) : null;
    },
    // Etap 31 (uzupełnienie 01.09): pasek widzi też broń przykręconą do wiersza
    // — bagnet i granatnik podwieszany były do tej pory osiągalne wyłącznie
    // z karty postaci, więc gracz prowadzący figurę paskiem nie miał czym dźgnąć.
    attachments: {
      catalogue: attachmentProfilesOf(Object.values(compendium.entries)),
      weaponTypeById,
    },
    statuses: token.statuses,
    turn: cpredTurnRefusalInput(turn),
    isGm,
    moveMetresLeft: jumpMetresLeft(token, combat, combatant, turn, isGm),
    grapple: combatant?.grapple?.role ?? null,
    netrunner: isNetrunnerSheet(character?.data ?? null),
    // Stage 30a: the box is on a Solo's bar and on nobody else's, the same way
    // the Scanner is a netrunner's.
    combatAwareness: hasCombatAwareness(character?.data ?? null),
    // Stage 30c: and the radio is on a Stróż Prawa's bar and on nobody else's.
    backup: hasAbility(character?.data ?? null, CPRED_BACKUP_ABILITY),
    // Etap 61: skrada się figura gracza z kartą; NPC MG kryje się „Ukryj”.
    sneak: token.ownerId && token.characterId ? { active: token.sneaking === true } : null,
    // Etap 79f (G5, G6): Sandevistan na kaflu w Akcjach i Skok z Dopalaczem.
    sandevistan: character ? sandevistanOf(character.data, combatant, combat) : null,
    ...(character ? { jumpCostM: cpredChromeJumpCost(character.data) } : {}),
    // 12.12 (MG): Prowizorka Technika, gdy noszony pancerz jest starty.
    fieldRepair: character
      ? {
          armor: character.data.armor,
          repair: cpredSheetFabrication(character.data, useCharacterStore.getState().registry)
            .repair,
        }
      : null,
  });

  // Wyjście ze skradania jest darmowe zawsze (etap 61) — także w cudzej turze.
  // Karabin pokładowy (65d2) strzela tylko Ogniem ciągłym — pojedynczego nie ma.
  const fireable = slots.filter(
    (slot) =>
      slot.kind !== 'weapon' || slot.mode === 'autofire' || !mountAutofireOnly(slot.weaponRowId),
  );
  const shown = hudSlotsUnderRefusal(fireable, refusal, {
    roundZero: combat?.round === 0,
    sneaking: token.sneaking === true,
  });

  // 02.11.2026 (MG): na pasku tylko broń dobyta — schowane to bałagan.
  const inHand = cpredHotbarInHand(shown);

  return {
    token,
    combatant,
    turn,
    vitals: hudVitalsFor(character?.data ?? null),
    acting: combatant !== null && combat?.activeCombatantId === combatant.id,
    // „Not your turn" outranks everything the slot itself had to say: the
    // reason on the button has to be the one that will actually refuse it.
    slots: shown,
    groups: cpredHotbarGroups(inHand.slots),
    isGm,
    isActiveTurn: refusal === null,
    refusal,
    steering,
    sheetNotMine:
      !isGm && token.characterId !== null && token.characterId !== undefined && !character,
    // Rany z żetonu, gdy karty tu nie ma: statysta albo postać kolegi z drużyny
    // (71h2, #88). Kto kartę ma (MG, właściciel), opatruje na karcie.
    injuries: character ? [] : sanitizeCriticalInjuryRows(token.injuries),
    figureSkills: character ? [] : figureSkillsOf(token),
    statEffects: character ? hudStatEffects(character.data) : [],
    target: steering ? standingTargetOf(token) : null,
    device: null,
  };
}

/**
 * Belka przejętego urządzenia (etap 70b) — „okrojone mechaniki” z pomysłu MG.
 *
 * Z całego paska zostaje kafel broni z trybami ognia: bez przeładowania
 * (strzela tym, co ma w magazynku), bez akcji z katalogu, bez Szczęścia
 * i formularzy. Liczby bierze karta z ładunku runu — ta sama, którą czyta
 * podgląd strzału. Znak kosztu mówi „Akcja Sieciowa” do aktywacji, potem
 * zwykłą czynność.
 */
function operatedHudContext(
  token: TokenView,
  entry: OperatedEntry,
  combat: CombatView | null,
  refusal: string | null,
  steering: boolean,
): HudContext {
  const { figure } = entry;
  const compendium = useCompendiumStore.getState();
  const weaponTypeById = new Map(Object.entries(compendium.weaponTypeById));
  const cost = netOperatedCost(figure.state);
  const blocked = figure.noCombatValue ? NET_DEVICE_MESSAGES.NET_DEVICE_NO_COMBAT_VALUE : refusal;
  const weapons = figure.sheet
    ? hotbarSlotsFor({
        sheet: figure.sheet,
        resolve: (compendiumId) => {
          const item = compendiumId ? compendium.entries[compendiumId] : undefined;
          return item && isWeaponEntry(item) ? resolveWeapon(item, { weaponTypeById }) : null;
        },
        resolveAmmo: (ammoId) => {
          const item = compendium.entries[ammoId];
          return item && isAmmoEntry(item) ? toAmmoProfile(item) : null;
        },
        statuses: [],
        // Budżet tury urządzenia nie istnieje — płaci netrunner.
        turn: null,
        isGm: false,
      })
        .filter((slot) => slot.kind === 'weapon')
        .map((slot) => ({
          ...slot,
          cost,
          attacks: null,
          disabled: blocked ?? slot.disabled,
        }))
    : [];
  return {
    token,
    combatant: null,
    turn: null,
    slots: weapons,
    groups: cpredHotbarGroups(weapons),
    vitals: null,
    acting: false,
    isGm: false,
    isActiveTurn: refusal === null,
    // Stan aktywacji mówi wiersz „przez: …” — na czerwone pole tylko cudza tura.
    refusal: operatedRailRefusal(refusal),
    steering,
    sheetNotMine: false,
    injuries: [],
    figureSkills: [],
    statEffects: [],
    target: steering ? standingTargetOf(token) : null,
    device: {
      name: figure.name,
      kind: figure.deviceKind,
      nodeLabel: figure.nodeLabel,
      state: figure.state,
      hp: figure.hp ?? null,
      verbs: operatedVerbSlots(entry, combat),
      move: operatedMoveSlot(entry, combat),
    },
  };
}

/** Trwały cel figury z nazwą i dystansem — to, co kafel broni mówi przed strzałem. */
function standingTargetOf(token: TokenView): HudContext['target'] {
  const targetId = targetOf(token.id);
  const target = targetId ? useTokenStore.getState().tokens[targetId] : undefined;
  const scene = useSceneStore.getState().effectiveScene;
  if (!target || !scene) return null;
  return {
    tokenId: target.id,
    name: target.name,
    metres: metresForRules(metresBetweenTokens(token, target, scene)),
  };
}

/** Slot „Przestań się skradać” — tryb trwa, więc ten sam przycisk go kończy. */
/**
 * Kafle pod odmową tury: każdy dostaje jej zdanie, poza trzema wyjątkami.
 * Wyjście ze skradania jest darmowe zawsze (etap 61), a przydział Zmysłu Walki
 * „gdy rozpoczyna się walka” (s. 146) — w rundzie 0 kafel otwiera panel,
 * zamiast odmawiać jak reszta (#87, etap 71c0). Akcję i tak liczy serwer.
 * Rządek „Wzrok” (29.11.2026) nic nie kosztuje, więc działa zawsze.
 */
export function hudSlotsUnderRefusal<T extends CpredHotbarSlot>(
  slots: readonly T[],
  refusal: string | null,
  state: { roundZero: boolean; sneaking: boolean },
): T[] {
  if (!refusal) return [...slots];
  return slots.map((slot) => {
    // Rządek „Wzrok” (29.11.2026) to pstryczek bez kosztu — cudza tura
    // i runda 0 go nie gaszą.
    if (slot.kind === 'vision') return slot;
    if (slot.kind !== 'action') return { ...slot, disabled: refusal };
    if (slot.actionId === CPRED_ACTION_SNEAK && state.sneaking) return slot;
    if (slot.actionId === CPRED_ACTION_COMBAT_AWARENESS && state.roundZero) return slot;
    // Etap 79f (G5): Sandevistan przed własnym rzutem Inicjatywy jest darmowy
    // (decyzja MG z 05.12) — cudza tura i runda 0 go nie gaszą.
    if (slot.actionId === CPRED_ACTION_SANDEVISTAN && slot.cost === 'free') return slot;
    return { ...slot, disabled: refusal };
  });
}

/**
 * Chipy efektów na pasku figury: efekty czasowe i — od etapu 59b — Cechy
 * z działających dawek (Dopalacz, Syntkoka, alkohol), w kształcie efektu, żeby
 * chip i odliczanie rysowały się jedną drogą. Pasek widzi tylko ten, kto ma
 * kartę (właściciel i MG), więc narkotyk nie wychodzi poza nich.
 */
function hudStatEffects(data: CpredCharacterData): CpredStatEffect[] {
  const fromDoses = data.chems.doses.flatMap((dose) =>
    (cpredDrug(dose.substanceId)?.stats ?? []).map((mod) => ({
      id: `${dose.id}-${mod.stat}`,
      stat: mod.stat,
      value: mod.value,
      source: dose.source,
      durationS: dose.durationS,
      ...(dose.expiresAtRound !== undefined ? { expiresAtRound: dose.expiresAtRound } : {}),
      ...(dose.expiresAtMinute !== undefined ? { expiresAtMinute: dose.expiresAtMinute } : {}),
    })),
  );
  return fromDoses.length === 0 ? data.statEffects : [...data.statEffects, ...fromDoses];
}

/**
 * Metry ruchu, które Skok może teraz wydać (19.10.2026) — ta sama kasa, którą
 * serwer obciąży: w trwającej rundzie reszta dystansu tury, poza walką (i przed
 * pierwszą rundą, gdy walka niczego jeszcze nie pilnuje) **pełna** pula
 * Eksploracji. Pełna, nie bieżąca: pula odrasta w sekundy, a pasek nie
 * przerysowuje się z zegarem — chwilowy brak oddechu powie odmowa serwera.
 * Null, gdy nikt metrów nie liczy (MG, figura bez RUCHU, scena bez puli).
 */
/**
 * Stan Sandevistana karty dla kafla (etap 79f, G5) — albo `null`, gdy karta go
 * nie ma. „Rzucona” Inicjatywa figury w trwającej walce przestawia koszt
 * z darmowego na Akcję (decyzja MG z 05.12).
 */
function sandevistanOf(
  data: CpredCharacterData,
  combatant: CombatantView | null,
  combat: CombatView | null,
): HotbarSandevistan {
  const minutes = useGameTimeStore.getState().minutes;
  const status = cpredSandevistanStatus(data, minutes);
  if (status.kind === 'none') return null;
  return { status, minutes, rolled: combat !== null && combatant?.initiative != null };
}

type HotbarSandevistan = Parameters<typeof hotbarSlotsFor>[0]['sandevistan'];

function jumpMetresLeft(
  token: TokenView,
  combat: CombatView | null,
  combatant: CombatantView | null,
  turn: TurnBudgetView | null,
  isGm: boolean,
): number | null {
  if (isGm) return null;
  if (combatant && combat && combat.round >= 1) {
    const distance = turn?.distance;
    return distance ? Math.max(0, distance.max - distance.used) : null;
  }
  if (useSceneStore.getState().scene?.playerMove !== 'explore') return null;
  if (token.paceCapM === undefined) return null;
  return token.paceCapM ?? PACE_FALLBACK_CAP_M;
}

/**
 * Umiejętności figury prowadzonej przez MG, z nazwami z rejestru.
 *
 * Lista mówi „czym tej figurze **wolno** rzucić" — do 38a mieszkała w profilu
 * bojowym żetonu, teraz jest zwykłą listą Umiejętności karty. Karta gracza tędy
 * nie jedzie: swoje Umiejętności gracz rzuca z karty, a paska od tego nie ma.
 *
 * Poziom jest tym wydrukowanym na karcie; funkcjonariusz Wsparcia rzuca
 * Wartością bojową, którą serwer podstawia przy rzucie (`sheetForRoll`).
 */
function figureSkillsOf(token: TokenView): { id: string; name: string; level: number }[] {
  if (!token.characterId) return [];
  const character = useCharacterStore.getState().characters[token.characterId];
  if (!character || character.ownerId !== null) return [];
  const registry = useCharacterStore.getState().registry;
  const byId = new Map(registry.skills.map((skill) => [skill.id, skill]));
  return Object.entries(character.data.skills)
    .map(([id, level]) => {
      const definition = byId.get(id);
      return definition ? { id, name: definition.name, level } : null;
    })
    .filter((row): row is { id: string; name: string; level: number } => row !== null)
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

/**
 * Can this sheet run the Net (stage 26b)?
 *
 * The same two conditions the server checks before it will scan — an Interface
 * rank and a cyberdeck — asked here so the Scanner slot appears for exactly the
 * figures whose click would be honoured. The registry is the one the character
 * store already loaded; without it (a sheet opened before `roles.json` arrived)
 * the answer is „no", and the slot appears a moment later with the data.
 */
function isNetrunnerSheet(data: CpredCharacterData | null): boolean {
  if (!data || !data.cyberdeck) return false;
  const registry = useCharacterStore.getState().registry;
  return cpredInterfaceRank(data, registry) !== null;
}

/**
 * „Zdolnością Specjalną Solo jest Zmysł Walki" (s. 146) — and no deck is
 * needed, unlike the netrunner above: having the ability is the whole of the
 * condition.
 */
function hasCombatAwareness(data: CpredCharacterData | null): boolean {
  return hasAbility(data, CPRED_COMBAT_AWARENESS_ABILITY);
}

/** Does this sheet carry the named Special Ability at all? (stage 30c) */
function hasAbility(data: CpredCharacterData | null, ability: string): boolean {
  if (!data) return false;
  const registry = useCharacterStore.getState().registry;
  return cpredRoleAbilityRank(data, registry, ability) !== null;
}

/**
 * The figure this viewer's own token defaults to — what the rail shows before
 * anything has been clicked.
 *
 * Players only. The GM's every token is steerable, so „their own figure" would
 * mean picking one NPC out of dozens at random; their rail stays on whatever
 * they last clicked and is empty until then.
 */
function defaultFocusTokenId(): string | null {
  const user = useAuthStore.getState().user;
  if (!user || user.role === ROLE_GM) return null;
  // Etap 83c2: pies gracza ma tego samego właściciela — belka zaczyna od postaci.
  const own = peopleFirst(
    Object.values(useTokenStore.getState().tokens)
      .filter((token) => token.ownerId === user.id)
      .sort((a, b) => a.name.localeCompare(b.name, 'pl') || a.id.localeCompare(b.id)),
  );
  return own[0]?.id ?? null;
}

/**
 * The figure the left rail describes — steered, remembered, or defaulted to.
 *
 * Derived rather than stored, so it heals itself: a remembered id whose token
 * has not arrived yet (or has been deleted, or belongs to another scene) simply
 * falls through to the default, and snaps back the moment the token shows up.
 * The only thing that can leave the rail empty while a default exists is the
 * user saying so — right click on bare map, or the last rung of Escape.
 */
export function hudFocusTokenId(): string | null {
  const selection = useSelectionStore.getState();
  const tokens = useTokenStore.getState().tokens;
  if (selection.focusTokenId && tokens[selection.focusTokenId]) return selection.focusTokenId;
  if (selection.dismissed) return null;
  return defaultFocusTokenId();
}

/** Builds the HUD state for whatever token this viewer has under attention. */
export function currentHudContext(): HudContext {
  return hudContextFor(hudFocusTokenId());
}

/**
 * Everything the panel actually draws, as one string.
 *
 * The HUD has to watch the token store, and since stage 16e tokens move
 * *continuously* — a march pushes twenty positions a second. Re-rendering a
 * React tree at that rate next to a canvas that is already animating is the
 * kind of cost that shows up as dropped frames rather than as a bug, so the
 * component compares this instead and only re-renders when something on screen
 * would differ. Coordinates are deliberately absent: the panel never shows them.
 */
export function hudSignature(context: HudContext): string {
  const token = context.token;
  return JSON.stringify([
    token?.id ?? null,
    token?.name ?? null,
    token?.imageUrl ?? null,
    token?.hp ?? null,
    token?.statuses ?? null,
    context.turn ?? null,
    context.vitals ?? null,
    context.acting,
    context.refusal,
    context.steering,
    context.sheetNotMine,
    // Etap 69: dystans do celu stoi na kaflu — w metrach zasad, więc marsz
    // odświeża panel co kratkę, nie co klatkę.
    context.target,
    // Etap 70b: stan aktywacji, PW i przyciski urządzenia — co widać na belce.
    context.device
      ? [
          context.device.name,
          context.device.nodeLabel,
          context.device.state,
          context.device.hp,
          context.device.verbs.map((slot) => [slot.id, slot.cost, slot.disabled]),
          context.device.move
            ? [context.device.move.metres, context.device.move.cost, context.device.move.disabled]
            : null,
        ]
      : null,
    context.combatant?.id ?? null,
    context.combatant?.grapple?.role ?? null,
    // Co ze slotu **widać**. Nabój wpadł tu w sesji naprawczej 22.08 (błąd #5):
    // po zmianie amunicji w broni bez magazynka (granat) zmieniał się wyłącznie
    // chip naboju, a sygnatura tego nie widziała — panel zostawał przy starym
    // widoku aż do przeładowania strony. Strzelba odświeżała się tylko dlatego,
    // że przy okazji przeładowania zmieniał się licznik magazynka.
    // Rany figury bez karty (31.08) — panel pokazuje ich nazwy i guziki
    // leczenia, więc załatana rana ma zmienić widok bez przeładowania strony.
    // Ta sama lekcja co z nabojem niżej: co widać, to musi być w sygnaturze.
    context.injuries.map((injury) => [injury.id, injury.patched?.skill ?? null]),
    context.figureSkills.map((skill) => [skill.id, skill.level]),
    // Etap 39: chip efektu ma zniknąć w chwili, w której efekt zszedł z karty —
    // ta sama lekcja co z nabojem niżej i z raną wyżej, „co widać, to musi być
    // w sygnaturze". Bez `value` nie odświeżałby się drugi efekt na tej samej
    // Cesze z tego samego źródła.
    context.statEffects.map((effect) => [effect.id, effect.value]),
    context.slots.map((slot) => [
      slot.id,
      slot.label,
      slot.disabled,
      slot.kind === 'weapon' ? slot.ammoLabel : null,
      slot.kind === 'weapon' || slot.kind === 'reload' ? (slot.ammo ?? null) : null,
      // Etap 46c: zapas w ekwipunku stoi przy liczniku magazynka.
      slot.kind === 'weapon' || slot.kind === 'reload' ? slot.stock : null,
      slot.kind === 'weapon' ? slot.coneRangeM : null,
      // Etap 63a: kropki ataków w Akcji — ta sama lekcja „co widać”.
      slot.kind === 'weapon' ? slot.attacks : null,
      // Etap 69: obrażenia na kaflu (gołe ręce zmieniają się z BC).
      slot.kind === 'weapon' ? slot.damage : null,
      // Schowanie broni przy wydanej Akcji nie zmienia zdania odmowy, a zmienia
      // to, co kursor ma trzymać (25.09).
      slot.kind === 'weapon' ? slot.outOfHand : null,
      // Etap 70b: „Akcja Sieciowa” zamienia się w czynność po aktywacji.
      slot.cost,
      // Rządek „Wzrok” podświetla bieżący tryb (29.11.2026).
      slot.kind === 'vision' ? slot.mode : null,
      // Etap 85: gogle i celowniki dokładają po jednym trybie, więc rządek
      // zmienia ikony, choć bieżący tryb zostaje ten sam.
      slot.kind === 'vision' ? slot.options.map((option) => option.mode) : null,
    ]),
  ]);
}

/**
 * How the rail asks the map to steer a figure, registered by `MapArea`.
 *
 * The selection has to go *through* the renderer rather than straight into the
 * store: the dashed ring, the walk preview and the reticle all live there, and
 * a store write nobody drew would leave the map disagreeing with the panel.
 */
let steerHandler: ((tokenId: string, frame: boolean) => void) | null = null;

/**
 * `MapArea` hands in the renderer's selection door; null on unmount. `frame`
 * prosi dodatkowo o kadr kamery na figurze (etap 50b).
 */
export function setSteerHandler(handler: ((tokenId: string, frame: boolean) => void) | null): void {
  steerHandler = handler;
}

/**
 * MG świadomie bierze figurę w walce (etap 50b): portret na pasie inicjatywy
 * albo „Prowadź tę figurę” w menu. W trwającej walce klik na mapie innej
 * figury już jej nie zaznacza, więc to są drzwi, którymi się ją przejmuje.
 * Pas prosi o kadr (z pasa nie widać, gdzie figura stoi), menu nie — jego
 * figura jest pod kursorem.
 */
export function takeFigure(tokenId: string, frame: boolean): void {
  if (steerHandler) steerHandler(tokenId, frame);
  else useSelectionStore.getState().select(tokenId);
}

/**
 * Gdzie stoi figura (etap 50c) — środek w świecie sceny i ten sam punkt na
 * ekranie. Strzał w trwały cel nie ma kliknięcia, przy którym stanęłoby okno
 * Celowania, ani punktu, w który poleci granat; zna je mapa. Rejestruje
 * `MapArea`, null przy odmontowaniu.
 */
export type TokenLocator = (
  tokenId: string,
) => { world: { x: number; y: number }; client: { x: number; y: number } | null } | null;

let tokenLocator: TokenLocator | null = null;

export function setTokenLocator(locator: TokenLocator | null): void {
  tokenLocator = locator;
}

/**
 * Trwały cel wzorem Foundry (etap 50c): `T` nad figurą albo podwójny prawy
 * klik — prowadzona figura mierzy w tamtą, drugi raz to samo zdejmuje cel.
 * Cel należy do figury, nie do konta (decyzja MG z 11.10); `T` na samej
 * prowadzonej figurze zdejmuje jej cel.
 */
export function toggleTarget(tokenId: string): void {
  const shooter = useSelectionStore.getState().tokenId;
  if (!shooter) {
    notifyRefusal('target', 'Najpierw wybierz figurę, która ma mierzyć — potem T nad celem.');
    return;
  }
  const next = nextTarget(shooter, useTargetStore.getState().targets[shooter] ?? null, tokenId);
  if (next === undefined) return;
  void setTokenTarget(shooter, next).then((ack) => {
    noteAck('target', ack, targetErrorText);
  });
}

function targetErrorText(code: string | undefined): string {
  switch (code) {
    case 'TOKEN_NOT_FOUND':
      return 'Tej figury nie widać — nie da się w nią mierzyć.';
    case 'FORBIDDEN':
      return 'Mierzyć może tylko figura, którą prowadzisz.';
    case 'SCENE_NOT_VIEWED':
      return 'Cel wskazuje się na scenie, którą oglądasz.';
    default:
      return tokenErrorText(code);
  }
}

/**
 * Broń z paska przy trwałym celu (etap 50c, decyzja MG 5): od razu ładuje
 * kubek na cel, z oknem Celowania przy celu jak po kliknięciu. Granat leci
 * na pole, na którym cel stoi. False — figura nie ma celu na tej mapie.
 */
function fireAtStandingTarget(tokenId: string): boolean {
  const targetId = targetOf(tokenId);
  if (!targetId) return false;
  const place = tokenLocator?.(targetId) ?? null;
  if (place?.client) useAimMenuStore.getState().placeAt(place.client.x, place.client.y);
  if (useHudStore.getState().activeWeapon?.pointTarget) {
    return place ? throwAtPoint(place.world.x, place.world.y) : false;
  }
  return attackWithActiveWeapon(targetId);
}

/**
 * Takes control of the figure the rail is describing.
 *
 * Pressing a slot is the one unambiguous „I am playing this one" there is, so
 * it promotes a figure the rail merely *showed* into the steered one. Without
 * this the default panel would be a wall of buttons that quietly do nothing:
 * every attack path (`attackWithActiveWeapon`, `throwAtPoint`, `shootCoverAt`)
 * refuses a weapon whose token is not the selected one.
 */
function steerToken(tokenId: string): void {
  if (useSelectionStore.getState().tokenId === tokenId) return;
  if (steerHandler) steerHandler(tokenId, false);
  else useSelectionStore.getState().select(tokenId);
}

async function toggleSneak(tokenId: string): Promise<void> {
  const token = useTokenStore.getState().tokens[tokenId];
  if (token?.sneaking) {
    noteAck('sneak', await stopSneak(tokenId), sneakErrorText);
    return;
  }
  const ack = await requestSneak(tokenId);
  noteAck('sneak', ack, sneakErrorText);
  if (!ack.ok || !ack.data) return;
  notifyInfo('Prośba o skradanie poszła do MG — po zgodzie rzucisz Skradanie kubkiem.', {
    title: 'Skradanie',
    topic: 'sneak',
  });
  watchSneakApproval(ack.data.messageId);
}

/**
 * Wzrok (29.11.2026): pstryczek z rządka ikon pod PANCERZ · RUCH · EMP, bez
 * Akcji i bez celu. Czy postać ma czym patrzeć w tym trybie, sprawdza serwer.
 */
export function pickVisionMode(tokenId: string, mode: CpredVisionMode): void {
  const token = useTokenStore.getState().tokens[tokenId];
  if (token?.characterId) setVisionMode(token.characterId, mode);
}

/**
 * Runs a slot.
 *
 * A weapon slot only *arms* — the shot is the click on the target that follows,
 * and the Action is charged by the server when the dice fly, so an abandoned
 * aim costs nothing. That is the same bargain Ustabilizowanie and Pochwycenie
 * struck in stages 14b and 14d.
 */
export function activateSlot(slot: CpredHotbarSlot, tokenId: string): void {
  if (slot.disabled) {
    notifyRefusal('action', slot.disabled);
    return;
  }
  // A refused slot is deliberately *not* worth taking control for — the button
  // did nothing, so the map should not change under the user either.
  steerToken(tokenId);
  const hud = useHudStore.getState();

  // Skok (19.10.2026) czeka na wybór pola — każdy inny slot go odkłada, a jego
  // własny drugi raz też (`armJump`).
  if (slot.kind === 'action' && slot.actionId === CPRED_ACTION_JUMP) {
    void armJump(tokenId);
    return;
  }
  disarmJump();

  // Skradanie (etap 61): w trybie slot go kończy, poza nim prosi MG o Test —
  // po zgodzie kubek otwiera się sam (`watchSneakApproval`).
  if (slot.kind === 'action' && slot.actionId === CPRED_ACTION_SNEAK) {
    void toggleSneak(tokenId);
    return;
  }

  if (slot.kind === 'weapon') {
    const active = hud.activeWeapon;
    // Pressing the armed slot again puts the weapon away — the same „never
    // mind" Escape gives, on the key that armed it. Przy trwałym celu (etap
    // 50c) to kolejny strzał w cel; broń odkłada wtedy `Esc`.
    if (active && active.tokenId === tokenId && active.slotId === slot.id) {
      if (fireAtStandingTarget(tokenId)) return;
      hud.setActiveWeapon(null);
      return;
    }
    const weapon: HudActiveWeapon = {
      tokenId,
      slotId: slot.id,
      weaponRowId: slot.weaponRowId,
      attachmentId: slot.attachmentId,
      mode: slot.mode,
      // The mode is part of what is „in hand": a burst and a single shot from
      // the same gun are two different things to be holding.
      name: slot.modeLabel ? `${slot.label} — ${slot.modeLabel}` : slot.label,
      melee: slot.melee,
      // A grenade waits for a click on the *ground* rather than on a figure
      // (stage 16d), so the map has to know which of the two this weapon wants
      // before the click happens.
      pointTarget: slot.pointTarget,
      // A shell sprays: the map draws the cone the shot will cover, while the
      // click keeps meaning „that figure" (stage 16g).
      ...(slot.coneRangeM !== null ? { coneRangeM: slot.coneRangeM } : {}),
    };
    hud.setActiveWeapon(weapon);
    // The crosshair armed from a sheet and the bar's own weapon would both
    // want the next click; the bar wins, because it is the one just pressed.
    useAttackStore.getState().disarm();
    fireAtStandingTarget(tokenId);
    return;
  }

  // „Usunięcie problemu nie wymaga Testu" (s. 244) — one click, one Action,
  // and only from a sheet: a statist's gun has no quality and never jams.
  if (slot.kind === 'clear-jam') {
    const token = useTokenStore.getState().tokens[tokenId];
    if (token?.characterId) clearWeaponJam(token.characterId, slot.weaponRowId);
    return;
  }

  // Wzrok nie jest kaflem do „uruchomienia” — tryb wybiera ikona rządka
  // pod PANCERZ · RUCH · EMP (`pickVisionMode`).
  if (slot.kind === 'vision') return;

  if (slot.kind === 'reload') {
    // Broń pokładowa (65d2) ładuje się w aucie, na postoju — osobne zdarzenie.
    const mount = mountReloadTarget(slot.weaponRowId);
    if (mount) {
      void reloadVehicleMount(mount.sceneVehicleId, mount.upgradeRowId).then((ack) => {
        if (!ack.ok) notifyRefusal('action', chaseErrorText(ack.error));
      });
      return;
    }
    const token = useTokenStore.getState().tokens[tokenId];
    // A sheet is addressed by its character, a statist by its token (29.08) —
    // the server picks the arm from which of the two arrives.
    // Magazynek broni podwieszanej jest jej własny (etap 31) — ten sam guzik,
    // to samo zdarzenie, tylko z `attachmentId`.
    const attachmentId = slot.attachmentId ?? undefined;
    // Inny rodzaj naboju (17.10), gdy bieżącego nie ma w ekwipunku.
    const ammoId = slot.ammoId;
    if (token?.characterId)
      reloadWeapon(token.characterId, slot.weaponRowId, ammoId, undefined, attachmentId);
    else reloadWeapon(undefined, slot.weaponRowId, ammoId, tokenId, attachmentId);
    return;
  }

  // Three actions need words or a target before anything can be booked; the
  // bar opens the *same* forms the „Walka" tab uses rather than a second copy.
  if (slot.actionId === CPRED_ACTION_HOLD) {
    hud.setForm('hold');
    return;
  }
  if (slot.actionId === CPRED_ACTION_GRAPPLE) {
    hud.setForm('grapple');
    return;
  }
  if (slot.actionId === CPRED_ACTION_STABILIZE) {
    hud.setForm('stabilize');
    return;
  }
  // Zmysł Walki (etap 30a) otwiera panel przydziału — Akcję płaci dopiero
  // zapis, i tylko wtedy, gdy trwa walka. Wysłanie tu `spendCombatAction`
  // kazałoby zapłacić za samo zajrzenie do własnych punktów.
  if (slot.actionId === CPRED_ACTION_COMBAT_AWARENESS) {
    hud.setForm('awareness');
    return;
  }
  // To samo z radiem (etap 30c): pudełko otwiera listę kategorii, a Akcję
  // płaci serwer dopiero przy rzucie — i płaci ją nawet, gdy nikt nie odbierze.
  if (slot.actionId === CPRED_ACTION_BACKUP) {
    hud.setForm('backup');
    return;
  }
  // The Scanner rolls where the figure stands and has its own event: the server
  // books the Action itself (`netrun:scan`), so sending a second spend here
  // would charge the turn twice.
  // Od 14.11 (MG) rzut Skanera czeka na kubek, jak każdy rzut Interfejsu.
  if (slot.actionId === CPRED_ACTION_SCANNER) {
    loadScanRoll(tokenId);
    return;
  }
  // Etap 79f (G5): Sandevistan ma własne zdarzenie — serwer sam liczy, czy to
  // Akcja (po rzucie Inicjatywy), czy nic.
  if (slot.actionId === CPRED_ACTION_SANDEVISTAN) {
    const characterId = useTokenStore.getState().tokens[tokenId]?.characterId;
    if (characterId) void sendSandevistan({ characterId });
    return;
  }

  // Prowizorka (12.12) to Test — ładuje kubek, a Akcję bierze serwer przy rzucie.
  if (slot.actionId === CPRED_ACTION_FIELD_REPAIR) {
    const characterId = useTokenStore.getState().tokens[tokenId]?.characterId;
    const { characters, registry } = useCharacterStore.getState();
    const character = characterId ? characters[characterId] : undefined;
    if (character && slot.armorRowId) {
      loadFieldRepairCup(
        { characterId: character.id, characterName: character.name },
        slot.armorRowId,
        character.data,
        registry,
      );
    }
    return;
  }

  const combatantId = useCombatStore
    .getState()
    .combat?.combatants.find((row) => row.tokenId === tokenId)?.id;
  void spendCombatAction(slot.actionId, undefined, combatantId).then((ack) => {
    noteAck('action', ack, combatErrorText);
  });
}

/**
 * Which mode a weapon row is set to right now (stage 27h).
 *
 * Reads the store rather than taking it as an argument, because three callers
 * ask the same question — the panel, the number keys and the mode-cycling key —
 * and a mode passed around by hand is a mode that ends up stale in one of them.
 */
export function hudWeaponSlot(group: CpredHotbarWeaponGroup, tokenId: string) {
  const remembered = useHudStore.getState().fireModes[fireModeKey(tokenId, group.id)];
  return cpredWeaponModeSlot(group, remembered);
}

/** Runs a group: a weapon in its current mode, or the single thing inside. */
export function activateGroup(group: CpredHotbarGroup, tokenId: string): void {
  const slot = group.kind === 'weapon' ? hudWeaponSlot(group, tokenId) : group.slot;
  activateSlot(slot, tokenId);
}

/**
 * Fires the bar's active weapon at a token — the click the crosshair promises.
 *
 * Returns false when there was nothing armed, which is how the map tells „this
 * click was an attack" from „this click was something else".
 */
export function attackWithActiveWeapon(targetTokenId: string): boolean {
  const weapon = useHudStore.getState().activeWeapon;
  const selected = useSelectionStore.getState().tokenId;
  if (!weapon || !selected || weapon.tokenId !== selected) return false;
  // A charge aimed at a figure still goes off on the *square* that figure is
  // standing on (stage 16d), so it declines the token and lets the ground path
  // take the same click.
  if (weapon.pointTarget) return false;
  const token = useTokenStore.getState().tokens[weapon.tokenId];
  if (!token) return false;
  loadAttackFor(
    {
      ...(token.characterId ? { characterId: token.characterId } : {}),
      attackerTokenId: weapon.tokenId,
      weaponRowId: weapon.weaponRowId,
      ...(weapon.attachmentId ? { attachmentId: weapon.attachmentId } : {}),
      mode: weapon.mode,
    },
    targetTokenId,
  );
  return true;
}

/**
 * Throws the bar's active charge at a square of ground (stage 16d).
 *
 * The one place the HUD deliberately takes a click that would otherwise start a
 * walk: with a grenade in hand, clicking the floor means „it lands here". That
 * is a mode, and stage 16f spent a session avoiding modes — but a blast is
 * centred on a square (s. 174), and there is no way to name a square except by
 * pointing at one. Escape and the slot key both put it away.
 *
 * Returns false when nothing point-aimed is armed, so the click falls through
 * to the walk planner untouched.
 */
export function throwAtPoint(worldX: number, worldY: number): boolean {
  const weapon = useHudStore.getState().activeWeapon;
  const selected = useSelectionStore.getState().tokenId;
  if (!weapon?.pointTarget || !selected || weapon.tokenId !== selected) return false;
  const token = useTokenStore.getState().tokens[weapon.tokenId];
  if (!token) return false;
  loadAttackFor(
    {
      ...(token.characterId ? { characterId: token.characterId } : {}),
      attackerTokenId: weapon.tokenId,
      weaponRowId: weapon.weaponRowId,
      ...(weapon.attachmentId ? { attachmentId: weapon.attachmentId } : {}),
      mode: weapon.mode,
    },
    { kind: 'point', point: { x: worldX, y: worldY } },
  );
  return true;
}

/**
 * Fires the bar's active weapon at the cover under the pointer (stage 16c) —
 * „ostrzelaj samochód" without going through the refusal card first.
 *
 * Returns false when there is no standing cover there or nothing armed, so the click
 * falls through to the walk planner: with empty hands a car is scenery, and
 * scenery must not swallow the click that would have started a walk.
 */
export function shootCoverAt(worldX: number, worldY: number): boolean {
  const weapon = useHudStore.getState().activeWeapon;
  const selected = useSelectionStore.getState().tokenId;
  if (!weapon || weapon.pointTarget || !selected || weapon.tokenId !== selected) return false;
  const cover = coverAt({ x: worldX, y: worldY });
  // Wrak (0 PW) nie zatrzymuje już ani kul, ani nóg — klik w niego to marsz
  // po podłodze, nie kubek „→ Biurko” (66e, pkt 20).
  if (!cover || !coverStanding(cover)) return false;
  const token = useTokenStore.getState().tokens[weapon.tokenId];
  if (!token) return false;
  loadAttackFor(
    {
      ...(token.characterId ? { characterId: token.characterId } : {}),
      attackerTokenId: weapon.tokenId,
      weaponRowId: weapon.weaponRowId,
      ...(weapon.attachmentId ? { attachmentId: weapon.attachmentId } : {}),
      mode: weapon.mode,
    },
    { kind: 'cover', coverId: cover.id },
  );
  return true;
}

/**
 * Strzał bronią z paska w auto na scenie pościgu (etap 65d1) — „ostrzelaj
 * samochód” jak przy osłonie z 16c, tylko celem jest `SceneVehicle`. Z pustymi
 * rękami (albo z autem, w którym siedzi strzelec) klik idzie dalej: wolny
 * fotel, menu auta.
 */
export function shootVehicleAt(sceneVehicleId: string, click: ScenePoint): boolean {
  const weapon = useHudStore.getState().activeWeapon;
  const selected = useSelectionStore.getState().tokenId;
  if (!weapon || weapon.pointTarget || !selected || weapon.tokenId !== selected) return false;
  const token = useTokenStore.getState().tokens[weapon.tokenId];
  if (!token || token.vehicleSeat?.sceneVehicleId === sceneVehicleId) return false;
  // Bez Celowania w figurę w środku albo w szybę, nie w kadłub (29.11.2026).
  const via = vehicleShotAt(sceneVehicleId, token.id, click);
  loadAttackFor(
    {
      ...(token.characterId ? { characterId: token.characterId } : {}),
      attackerTokenId: weapon.tokenId,
      weaponRowId: weapon.weaponRowId,
      ...(weapon.attachmentId ? { attachmentId: weapon.attachmentId } : {}),
      mode: weapon.mode,
    },
    via.plain,
    { viaVehicle: via },
  );
  return true;
}

/**
 * Next token this viewer may steer, in a stable order (`Tab`).
 *
 * A player cycles their own figures; the GM cycles the fight when there is one
 * and the whole scene when there is not — „next token" during a firefight means
 * „next participant", and any other order would be a list of scenery.
 */
export function nextSteerableToken(from: string | null): string | null {
  const isGm = useAuthStore.getState().user?.role === ROLE_GM;
  const userId = useAuthStore.getState().user?.id ?? null;
  const tokens = useTokenStore.getState().tokens;
  const combat = useCombatStore.getState().combat;

  let ordered: string[];
  if (isGm && combat && combat.combatants.length > 0) {
    ordered = combat.combatants
      .map((row) => row.tokenId)
      .filter((id): id is string => id !== null && id in tokens);
  } else {
    // Przejęte urządzenia (70b) stoją w tym samym kółku co figury gracza.
    const operated = myOperatedTokenIds(useNetRunStore.getState().runs);
    ordered = Object.values(tokens)
      .filter((token) => isGm || token.ownerId === userId || operated.has(token.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl') || a.id.localeCompare(b.id))
      .map((token) => token.id);
  }
  if (ordered.length === 0) return null;
  const index = from ? ordered.indexOf(from) : -1;
  return ordered[(index + 1) % ordered.length] ?? null;
}
