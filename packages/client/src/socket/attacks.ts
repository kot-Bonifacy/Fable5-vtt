import type {
  AttackEvadePayload,
  AttackNoEvadePayload,
  AttackRollPayload,
  AttackRollResult,
  AttackSmartPayload,
  CharacterInjuryPayload,
  CpredAttackRequest,
  DamageApplyPayload,
  DamageUndoPayload,
  EffectExpirePayload,
  RollGesture,
  ScenePoint,
  SightingLookPayload,
  SightingLookResult,
  SmokeClearPayload,
  SocketAck,
  VisionModePayload,
  WeaponAttachmentPayload,
  WeaponAttachmentResult,
  WeaponClearJamPayload,
  WeaponDrawPayload,
  WeaponReloadPayload,
} from '@vtt/shared';
import {
  CPRED_ATTACHMENT_PROBLEM_MESSAGES,
  CPRED_ATTACK_PROBLEM_MESSAGES,
  CPRED_EMP_ARM_REFUSAL,
  CPRED_GRAPPLE_PROBLEM_MESSAGES,
  CPRED_TURN_PROBLEM_MESSAGES,
  NET_DEVICE_MESSAGES,
} from '@vtt/shared';
import { offerCoverChoice, offerShieldChoice, offerWindowChoice } from '../attack-targeting.js';
import { noteAck, notifyRefusal } from '../notices.js';
import { combatErrorText } from './combat.js';
import { socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Atak z mapy, broń, unik i rozliczenie obrażeń. */

const DAMAGE_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  MESSAGE_NOT_FOUND: 'Nie znalazłem tego rzutu na czacie.',
  NOT_A_DAMAGE_ROLL: 'Ten wpis nie jest rzutem na obrażenia.',
  TOKEN_NOT_FOUND: 'Nie ma takiego tokenu na scenie.',
  TOKEN_HAS_NO_HP: 'Ten token nie ma PW — powiąż go z kartą albo ustaw PW w menu tokenu.',
  // Rana nadana figurze bez karty potrzebuje profilu, bo w nim mieszka (31.08).
  TOKEN_HAS_NO_PROFILE:
    'Ta figura nie ma profilu bojowego — nie ma gdzie zapisać rany. Uzupełnij profil w „Edytuj…”.',
  ALREADY_UNDONE: 'To rozliczenie zostało już cofnięte.',
  // #26 — jedna karta obrażeń trafia jeden cel raz; „Cofnij” zdejmuje blokadę.
  DAMAGE_ALREADY_APPLIED:
    'Te obrażenia już trafiły ten cel — żeby rozliczyć je od nowa, najpierw „Cofnij”.',
  FORBIDDEN: 'Obrażenia rozlicza MG.',
};

/** Polish hints for the damage rejections (GM-only actions, stage 15). */
export function damageAckErrorText(code: string): string {
  return refusalText(code, DAMAGE_REFUSALS) ?? `Błąd rozliczenia obrażeń: ${code}`;
}

/** GM applies a rolled damage total to a token (server recomputes everything). */
export function applyDamage(payload: DamageApplyPayload): void {
  socket?.emit('damage:apply', payload, (ack: SocketAck<{ messageId: number }>) => {
    noteAck('attack', ack, damageAckErrorText);
  });
}

/** GM takes back an applied damage entry (HP, armor and injury are restored). */
export function undoDamage(messageId: number): void {
  const payload: DamageUndoPayload = { messageId };
  socket?.emit('damage:undo', payload, (ack: SocketAck) => {
    noteAck('attack', ack, damageAckErrorText);
  });
}

/**
 * MG nadaje ranę krytyczną z ręki (sesja naprawcza 22.08).
 *
 * Ranę zapisuje serwer tą samą funkcją, co rzut na obrażenia, więc niesie
 * wszystkie kary i flagi; na czacie ląduje zwykła karta obrażeń, którą „Cofnij"
 * już umie zdjąć.
 */
export function assignCriticalInjury(payload: CharacterInjuryPayload): void {
  socket?.emit('character:injury', payload, (ack: SocketAck) => {
    if (ack.ok) return;
    notifyRefusal(
      'character',
      ack.error === 'INJURY_ALREADY_THERE'
        ? 'Ta figura już ma tę ranę.'
        : ack.error === 'UNKNOWN_INJURY'
          ? 'Nie znalazłem tej rany w kompendium.'
          : damageAckErrorText(ack.error),
    );
  });
}

/**
 * Odpowiedź na atak albo przeładowanie w kanale komunikatów (etap 55): zgoda
 * zamyka odmowy tematu `attack`, odmowa staje na pasku. Odmowę z budżetu tury
 * serwer dodatkowo wpisuje na czat kartą „Odmowa” (`logRefusedAction` — zapis
 * dla MG); pasek mówi ją zdaniem z `CPRED_TURN_PROBLEM_MESSAGES`, nie kodem
 * (do 17.10 notka mówiła „Błąd ataku: ROF_EXCEEDED”).
 */
function noteAttackAck(ack: SocketAck<unknown>): void {
  noteAck(
    'attack',
    ack,
    (code) => refusalText(code, CPRED_TURN_PROBLEM_MESSAGES) ?? attackAckErrorText(code),
  );
}

const ATTACK_REFUSALS: RefusalTable = {
  ...common(
    'CHARACTER_AWAITING_GM',
    'ATTACKER_NOT_ON_SCENE',
    'BACKUP_CANNOT_DODGE',
    'DODGE_BLOCKED',
  ),
  TOKEN_NOT_FOUND: 'Nie ma takiego celu na scenie.',
  NOT_A_TARGET: 'To pojemnik, a nie cel — w skrzynię się nie strzela.',
  ATTACKER_NOT_LINKED: 'Ten token nie należy do tej postaci.',
  ATTACKER_ON_OTHER_SCENE: 'Atakujący stoi na innej scenie.',
  CHARACTER_NOT_FOUND: 'Nie możesz atakować tą postacią.',
  NOT_THE_TARGET: 'O uniku decyduje tylko cel ataku albo MG.',
  ALREADY_EVADED: 'Ten atak został już zakwestionowany unikiem.',
  DAMAGE_ALREADY_ROLLED: 'Obrażenia za to trafienie już padły — na unik jest za późno.',
  NOT_AN_ATTACK: 'Ten wpis nie jest atakiem.',
  WEAPON_HAS_NO_MAGAZINE: 'Ta broń nie ma magazynka do przeładowania.',
  // Rządek „Wzrok” (29.11.2026).
  VISION_MODE_UNAVAILABLE:
    'Nie masz czym tak patrzeć — ten tryb wymaga wszczepu w cyberoku, założonych gogli albo broni z celownikiem tego trybu w rękach.',
  // Etap 41. Od 29.10 pada już tylko przy broni dwuręcznej i tarczy w ręce.
  HANDS_FULL: 'Tarcza zajmuje ci rękę — odłóż ją, zanim dobędziesz broni dwuręcznej.',
  // Etap 79g2 (G2): cyberręka wyłączona EMP — dłoń zajęta jak tarczą.
  ARM_EMP_OFF: CPRED_EMP_ARM_REFUSAL,
  // Stage 31 — the four ways an attachment can be refused. The engine's own
  // messages are reused so the greyed-out button and the refusal say the same
  // sentence, which is the umowa the ammunition codes already follow.
  UNKNOWN_ATTACHMENT: CPRED_ATTACHMENT_PROBLEM_MESSAGES.UNKNOWN_ATTACHMENT,
  ATTACHMENT_DOES_NOT_FIT: CPRED_ATTACHMENT_PROBLEM_MESSAGES.ATTACHMENT_DOES_NOT_FIT,
  ATTACHMENT_NO_SLOTS: CPRED_ATTACHMENT_PROBLEM_MESSAGES.ATTACHMENT_NO_SLOTS,
  ATTACHMENT_ALREADY_FITTED: CPRED_ATTACHMENT_PROBLEM_MESSAGES.ATTACHMENT_ALREADY_FITTED,
  ATTACHMENT_GROUP_TAKEN: CPRED_ATTACHMENT_PROBLEM_MESSAGES.ATTACHMENT_GROUP_TAKEN,
  ATTACHMENT_BUILT_IN: CPRED_ATTACHMENT_PROBLEM_MESSAGES.ATTACHMENT_BUILT_IN,
  ATTACHMENT_FIXED: CPRED_ATTACHMENT_PROBLEM_MESSAGES.ATTACHMENT_FIXED,
  // Etap 48c: dodatek jest towarem — montuje się go z Wyposażenia.
  ATTACHMENT_NOT_IN_GEAR:
    'Tego dodatku nie masz w Wyposażeniu — kup go, weź od kogoś albo poproś MG.',
  UNKNOWN_AMMO: 'Nie ma takiego naboju w kompendium.',
  // Etap 46c: przeładowanie i rzut biorą z zapasu w ekwipunku.
  NO_AMMO: 'Nie masz amunicji do tej broni — kup ją, weź od kogoś albo zmień rodzaj naboju.',
  AMMO_MISMATCH: 'Ten nabój nie pasuje do tej broni.',
  EXOTIC_AMMO_ONLY:
    'Broń egzotyczna strzela tylko zwykłą amunicją — inny rodzaj wpuści do niej Technik (Ulepszanie).',
  TOKEN_HAS_NO_PROFILE:
    'Ten token nie ma profilu bojowego — uzupełnij go w „Edytuj…” w menu tokenu.',
  SHIELD_CANNOT_DODGE: CPRED_GRAPPLE_PROBLEM_MESSAGES.SHIELD_CANNOT_DODGE,
  // Etap 65d1: auto jako cel.
  OWN_VEHICLE: 'Nie ostrzeliwujesz auta, w którym siedzisz.',
  VEHICLE_NOT_FOUND: 'Tego auta nie ma już na drodze.',
  NO_BULLETPROOF_GLASS: 'To auto nie ma szyb kuloodpornych — strzelaj w pasażera albo w kadłub.',
  // Etap 65d2: broń pokładowa.
  MOUNT_DRIVER_ONLY: 'Z broni pokładowej strzela kierowca tego auta.',
  MOUNT_AUTOFIRE_ONLY: 'Pokładowy karabin maszynowy strzela tylko Ogniem ciągłym.',
  MOUNT_FRONT_ONLY: 'Ta broń pokładowa razi tylko cele przed pojazdem.',
};

/** Polish hints for attack rejections (stage 16). */
export function attackAckErrorText(code: string): string {
  // Etap 82: starcie „Przed walką” czeka na MG — drużyna stoi, także z bronią.
  if (code === 'COMBAT_PENDING') return combatErrorText(code);
  // Etap 70b: strzał przejętą figurą odmawia też zdaniami węzła kontrolnego
  // („węzeł był już aktywowany”, „nie ma Wartości bojowej”).
  return (
    refusalText(code, CPRED_ATTACK_PROBLEM_MESSAGES, NET_DEVICE_MESSAGES, ATTACK_REFUSALS) ??
    `Błąd ataku: ${code}`
  );
}

/**
 * Fires from the map. The client names the target token and the weapon; the
 * server measures the distance between the tokens and derives the DV — that is
 * why no distance travels here.
 */
export function sendAttackRoll(
  /** Sheet firing; omitted for a statist, whose token carries the numbers. */
  characterId: string | undefined,
  /** What is aimed at: a token, a cover (16c) or a square of ground (16d). */
  target: {
    tokenId?: string;
    coverId?: number;
    point?: ScenePoint;
    vehicleId?: string;
    window?: string;
  },
  request: CpredAttackRequest,
  attackerTokenId?: string,
  gesture?: RollGesture,
): void {
  const payload: AttackRollPayload<CpredAttackRequest> = {
    ...(characterId ? { characterId } : {}),
    ...(target.point
      ? { targetPoint: target.point }
      : target.coverId !== undefined
        ? { targetCoverId: target.coverId }
        : target.vehicleId !== undefined
          ? {
              targetVehicleId: target.vehicleId,
              ...(target.window ? { targetWindow: target.window } : {}),
            }
          : { targetTokenId: target.tokenId ?? '' }),
    request,
    ...(attackerTokenId ? { attackerTokenId } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('attack:roll', payload, (ack: SocketAck<AttackRollResult>) => {
    noteAttackAck(ack);
    if (!ack.ok) return;
    // Stage 16c: the shot did not happen because something was in the way, and
    // the server says *what*. Nothing was rolled and nothing was spent, so the
    // answer is a card with the two choices rather than an error — the same
    // card the local preview raises for a cover it could see coming.
    const blocked = ack.data?.blocked;
    if (!blocked || !attackerTokenId) return;
    const intent = {
      ...(characterId ? { characterId } : {}),
      attackerTokenId,
      weaponRowId: request.weaponRowId,
      mode: request.mode,
      ...(request.aimedAt ? { aimedAt: request.aimedAt } : {}),
      ...(request.modifier ? { modifier: request.modifier } : {}),
    };
    // Etap 65d1: szyba kuloodporna auta między strzelcem a pasażerem.
    if (blocked.kind === 'window') {
      if (!target.tokenId) return;
      offerWindowChoice(intent, target.tokenId, blocked);
      return;
    }
    if (blocked.kind === 'cover') {
      if (!target.tokenId) return;
      offerCoverChoice(intent, target.tokenId, {
        id: blocked.coverId,
        name: blocked.name,
        hpCurrent: blocked.hpCurrent,
        hpMax: blocked.hpMax,
      });
      return;
    }
    if (target.tokenId) offerShieldChoice(intent, target.tokenId, blocked);
  });
}

/** The defender contests an attack: the DV is replaced by a real Evasion roll. */
export function sendAttackEvade(
  messageId: number,
  /** Null for a figure without a sheet — it dodges with its combat profile. */
  characterId: string | null,
  gesture?: RollGesture,
  /** The figure jumping clear of a blast (stage 16d); absent for a dodge. */
  tokenId?: string,
  /** Punkty Szczęścia z licznika kubka; 0 = bez Szczęścia. */
  luckSpent = 0,
): void {
  const payload: AttackEvadePayload = {
    messageId,
    ...(characterId ? { characterId } : {}),
    ...(tokenId ? { tokenId } : {}),
    ...(luckSpent > 0 ? { luckSpent } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('attack:evade', payload, (ack: SocketAck<{ total: number; hit: boolean }>) => {
    noteAttackAck(ack);
  });
}

/**
 * „Bez uniku" (03.10, decyzja MG po T8b) — the defender lets the hit land, and
 * the damage roll stops waiting for them. `tokenId` names the row of a blast.
 */
export function declineEvasion(payload: AttackNoEvadePayload): void {
  socket?.emit('attack:no-evade', payload, (ack: SocketAck<void>) => {
    noteAttackAck(ack);
  });
}

/**
 * The shooter takes the second roll a smart round earned (stage 16h).
 *
 * The mirror image of the dodge above and deliberately a separate call: this one
 * is rolled by the attacker, and it must not mark the defender's Evasion as
 * spent — „cel mogący Unikać dalej może Unikać" (s. 347).
 */
export function sendAttackSmart(
  messageId: number,
  characterId: string,
  gesture?: RollGesture,
  luckSpent?: number,
): void {
  const payload: AttackSmartPayload = {
    messageId,
    characterId,
    ...(luckSpent && luckSpent > 0 ? { luckSpent } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('attack:smart', payload, (ack: SocketAck<{ total: number; hit: boolean }>) => {
    noteAttackAck(ack);
  });
}

/**
 * The GM ends a timed effect by hand (stage 16h) — „Minęła minuta".
 *
 * Outside a fight this is the only clock there is: no round ticks, so nothing
 * else can take the blindness off. Inside one it is an early exit.
 */
export function expireTimedEffect(payload: EffectExpirePayload): void {
  socket?.emit('effect:expire', payload, (ack: SocketAck<{ removed: string[] }>) => {
    noteAck('character', ack, () => 'Nie udało się zdjąć efektu.');
  });
}

/** Clears one cloud of smoke, or every cloud on the scene (stage 16h). */
export function clearSmoke(sceneId: string, smokeId?: number): void {
  const payload: SmokeClearPayload = { sceneId, ...(smokeId !== undefined ? { smokeId } : {}) };
  socket?.emit('smoke:clear', payload, (ack: SocketAck<{ cleared: number }>) => {
    noteAck('scene', ack, () => 'Nie udało się rozwiać dymu.');
  });
}

/**
 * Reloads a weapon row to a full magazine (an Action at the table).
 *
 * A statist reloads through the same event (29.08) — it simply has no sheet to
 * name, so the token carries the address instead. Exactly one of the two is
 * given, the same bargain `sendCharacterRoll` makes.
 */
export function reloadWeapon(
  characterId: string | undefined,
  weaponRowId: string,
  /**
   * Load this kind of round while reloading (stage 16g); `null` is ordinary
   * ammunition. Changing the round goes through the reload event and not
   * through a sheet edit, which is how „zmiana naboju kosztuje Przeładowanie"
   * comes out enforced rather than merely written down.
   */
  ammoId?: string | null,
  /** Statist doing the reloading, when there is no sheet to name. */
  attackerTokenId?: string,
  /** Refill the weapon bolted onto this row instead of the row (stage 31). */
  attachmentId?: string,
): void {
  const payload: WeaponReloadPayload = {
    ...(characterId ? { characterId } : { attackerTokenId }),
    weaponRowId,
    ...(ammoId !== undefined ? { ammoId } : {}),
    ...(attachmentId ? { attachmentId } : {}),
  };
  socket?.emit('weapon:reload', payload, (ack: SocketAck<{ ammo: number }>) => {
    noteAttackAck(ack);
  });
}

/**
 * Clears a jammed poor-quality weapon (s. 244) — an Action, and no Test.
 *
 * Its own event rather than a second job for `weapon:reload`, because the two
 * are different Actions: working the slide on a jam does not put a magazine in,
 * and letting one click do both would hand the table two Actions for one.
 */
export function clearWeaponJam(characterId: string, weaponRowId: string): void {
  const payload: WeaponClearJamPayload = { characterId, weaponRowId };
  socket?.emit('weapon:clear-jam', payload, (ack: SocketAck<{ jammed: boolean }>) => {
    noteAttackAck(ack);
  });
}

/**
 * Tryb wzroku postaci z kafla „Wzrok” (zlecenie MG z 29.11.2026) — za darmo.
 * Co tryb daje na mapie i przy ataku, liczy serwer.
 */
export function setVisionMode(characterId: string, mode: VisionModePayload['mode']): void {
  const payload: VisionModePayload = { characterId, mode };
  socket?.emit('vision:mode', payload, (ack: SocketAck<{ mode: VisionModePayload['mode'] }>) => {
    noteAttackAck(ack);
  });
}

/**
 * Co postać bierze do rąk, a co z nich odkłada (etap 41).
 *
 * Trzy gesty jednym zdarzeniem, bo różnią się wyłącznie ceną, którą przypisał im
 * podręcznik (s. 168): dobycie i upuszczenie są darmowe, schowanie kosztuje
 * Akcję. Cenę księguje serwer — klient prosi, nie rozlicza.
 */
export function drawWeapon(
  characterId: string,
  weaponRowId: string,
  mode: 'draw' | 'holster' | 'drop' = 'draw',
): void {
  const payload: WeaponDrawPayload = { characterId, weaponRowId, mode };
  socket?.emit('weapon:draw', payload, (ack: SocketAck<{ hands: string[] }>) => {
    noteAttackAck(ack);
  });
}

/**
 * Rzut oka na cudzą figurę (etap 41) — „co on ma na sobie".
 *
 * Zapytanie na żądanie, bo rzut oka składa się z katalogu po stronie serwera.
 * Odmowa jest **cicha**: pytanie pada przy najechaniu kursorem, a figura, której
 * nie widać, ma nie zostawiać po sobie zdania na czacie za każdym ruchem myszy.
 */
export async function lookAtToken(tokenId: string): Promise<SightingLookResult | null> {
  return new Promise((resolve) => {
    const payload: SightingLookPayload = { tokenId };
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('sighting:look', payload, (ack: SocketAck<SightingLookResult>) => {
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

/**
 * Bolts an attachment onto a weapon, or takes it off (stage 31, s. 342).
 *
 * Its own event rather than a sheet patch, because what a mount does to the row
 * is not what the client wrote: the magazine follows a table in the catalogue,
 * a second copy is refused, and the rounds in a shrinking magazine have to be
 * clamped. All three are the server's answers — see `weapon:attachment`.
 */
export function setWeaponAttachment(
  characterId: string,
  weaponRowId: string,
  attachmentId: string,
  action: 'mount' | 'unmount',
): void {
  const payload: WeaponAttachmentPayload = { characterId, weaponRowId, attachmentId, action };
  socket?.emit('weapon:attachment', payload, (ack: SocketAck<WeaponAttachmentResult>) => {
    noteAttackAck(ack);
  });
}
