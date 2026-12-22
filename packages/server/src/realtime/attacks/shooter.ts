import type {
  CpredAttackRequest,
  CpredCharacterData,
  CpredSightUser,
  SessionUser,
} from '@vtt/shared';
import {
  ROLE_GM,
  cpredSheetOperatedBy,
  cpredSheetWithCombatValue,
  cpredSkillLevel,
  glyphHasNightSight,
  parseCharacterData,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../../generated/prisma/client.js';
import { SHEET_STATIST_WEAPON_ROW_ID, isNpcSheet, sheetForRoll } from '../../sheets.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';
import { requireCampaignToken } from '../token-rows.js';
import { mountedShotFor, withMountedShot, type MountedShot } from '../vehicle-mounts.js';
import { usesDarkness } from '../vision.js';
import { attackSkillId, resolveWeaponRow } from '../weapons/rows.js';
import type { AttackAsk } from './shot.js';
import type { AttackTarget } from './target.js';

/**
 * Kto strzela (etap 92j): figura na scenie, prawo do niej i karta, z której liczy
 * się atak.
 */

/**
 * Whose hand is on the trigger, when it is not the figure's own.
 *
 * Stage 26d: a netrunner's Skills — „rzucając na Umiejętności tego
 * Netrunnera" (s. 213). Stage 26e: a Demon's single „Wartość bojowa", the one
 * number a machine rolls with (s. 212, s. 214). The magazine and the plating
 * stay the turret's in both cases, which is why the *stored* card of the
 * attack source is never the substituted one.
 */
export interface FiringHands {
  operator?: CpredCharacterData;
  combatValue?: number;
  /**
   * Etap 70b: figura przejęta w Sieci strzela **własną** Wartością bojową
   * (decyzja MG nr 7). Bez niej — ani z wpisu, ani z karty — nie ma czym
   * rzucić, i to jest odmowa z podpowiedzią dla MG, a nie strzał zerem.
   */
  requireValue?: boolean;
}

/** Figura na scenie, karta, z której strzela, i broń pokładowa, gdy to z niej. */
export interface Shooter {
  attacker: Token;
  source: AttackSource;
  mounted: MountedShot | null;
}

export async function resolveShooter(ask: AttackAsk, target: AttackTarget): Promise<Shooter> {
  const { deps, campaignId, character, request } = ask;
  const tokenId = ask.payload?.attackerTokenId;
  const sceneId = target.scene.id;
  const attacker = character
    ? await resolveAttackerToken(deps, campaignId, character, sceneId, tokenId)
    : await resolveStatistToken(
        deps,
        campaignId,
        ask.user,
        sceneId,
        tokenId,
        ask.hands !== undefined,
      );
  if (target.kind === 'token' && attacker.id === target.token.id) {
    throw new RealtimeError('BAD_REQUEST');
  }
  // Własnego auta się nie ostrzeliwuje — strzał z fotela idzie na zewnątrz.
  if (target.kind === 'vehicle' && attacker.sceneVehicleId === target.vehicle.placed.id) {
    throw new RealtimeError('OWN_VEHICLE');
  }

  if (!character) {
    const source = await buildFigureSource(deps, campaignId, attacker, request, ask.hands);
    return { attacker, source, mounted: null };
  }
  // Broń pokładowa (65d2): wiersz z ulepszenia auta, z którego strzela kierowca.
  const mounted = await mountedShotFor(deps, campaignId, attacker, request.weaponRowId);
  const source = await buildCharacterSource(
    deps,
    campaignId,
    character,
    attacker,
    request,
    mounted,
  );
  return { attacker, source, mounted };
}

/** The token doing the shooting: the one named, or the character's on that scene. */
async function resolveAttackerToken(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  sceneId: string,
  attackerTokenId: unknown,
): Promise<Token> {
  if (typeof attackerTokenId === 'string' && attackerTokenId.length > 0) {
    const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, attackerTokenId);
    if (token.characterId !== character.id) throw new RealtimeError('ATTACKER_NOT_LINKED');
    if (token.sceneId !== sceneId) throw new RealtimeError('ATTACKER_ON_OTHER_SCENE');
    return token;
  }
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) throw new RealtimeError('ATTACKER_NOT_ON_SCENE');
  return token;
}

/**
 * Which scene a point-aimed attack happens on (stage 16d).
 *
 * A token target brings its own scene and a cover brings its own; a patch of
 * ground brings nothing, so the thrower supplies it. Authorisation has already
 * happened by the time this runs — the character was proven rollable, and a
 * statist's token is proven controllable a few lines further down.
 */
export async function requireAttackerScene(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character | null,
  attackerTokenId: unknown,
): Promise<Scene> {
  if (typeof attackerTokenId === 'string' && attackerTokenId.length > 0) {
    const { scene } = await requireCampaignToken(deps.ctx.prisma, campaignId, attackerTokenId);
    return scene;
  }
  if (character) {
    const token = await deps.ctx.prisma.token.findFirst({
      where: { characterId: character.id, scene: { campaignId } },
      include: { scene: true },
    });
    if (token) return token.scene;
  }
  throw new RealtimeError('ATTACKER_NOT_ON_SCENE');
}

/**
 * The attacker's card when the request names it (`characterId`).
 *
 * A statist has had a card since stage 38a, so the client and the bots fire it
 * by `characterId` too — and its weapon level lives in `statBlock.weaponSkill`,
 * which only `sheetForRoll` folds into the Skill the weapon rolls on. Reading
 * the card raw shot „Broń krótka (nietrenowana) +0" instead of +6 (#16). A
 * character without a stat block comes back untouched.
 */
async function buildCharacterSource(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  token: Token,
  request: CpredAttackRequest,
  /** Broń pokładowa auta (65d2) — dokładana do listy na czas strzału, nie na kartę. */
  mounted: MountedShot | null,
): Promise<AttackSource> {
  const stored = parseCharacterData(character.data, deps.ctx.cpred);
  const data = mounted ? withMountedShot(stored, mounted) : stored;
  if (!data.statBlock) return { character, token, data, stored };
  const weapon = await resolveWeaponRow(deps, campaignId, data, request.weaponRowId);
  return {
    character,
    token,
    data: sheetForRoll(data, attackSkillId(weapon, request)),
    stored,
  };
}

/**
 * Who is making this attack.
 *
 * **Jedno ramię od etapu 38a.** Do 38a były dwa — karta postaci i „profil
 * bojowy" żetonu — i to drugie zniknęło razem z profilem: każda figura, którą
 * ktoś ostatystykował, ma odtąd prawdziwą kartę. Cała reszta ścieżki ataku
 * (planer, rozbicie rzutu, budżet tury, karta czatu) pracowała na
 * `CpredCharacterData` już wcześniej i nigdy nie dowiedziała się o statystach;
 * teraz nie ma się czego nie dowiadywać.
 */
export interface AttackSource {
  character: Character;
  token: Token;
  /** The sheet the shot is rolled with — a figure's weapon level folded in. */
  data: CpredCharacterData;
  /**
   * The card as stored, which is what spent ammunition, Luck and a jam are
   * written back onto. Never `data`: that one carries the substituted Skill
   * (and for a combat value, zeroed Stats), and saving it made the stand-in
   * permanent — the quick editor's weapon level stopped counting after the
   * first shot that spent a round.
   */
  stored: CpredCharacterData;
}

/**
 * Name shown as the actor of the roll.
 *
 * Figura prowadzona przez MG mówi nazwą **żetonu**, nie karty: to ona stoi na
 * mapie i to ją zmienia klonowanie („Ganger" → „Ganger 2"). Karta gracza mówi
 * swoją — tam nazwa karty jest imieniem postaci, a żeton bywa byle jaki.
 * Alias żetonu (`publicName`) wygrywa z obiema, bo karta czatu idzie do stołu.
 */
export function sourceName(source: AttackSource): string {
  const realName = source.character.ownerId === null ? source.token.name : source.character.name;
  return tokenTableName(source.token, realName);
}

/**
 * The statist token this socket may fire with.
 *
 * A statist has no owner in the sheet sense, so control follows the token: the
 * GM always, a player only for a token that is theirs. The refusals reuse the
 * codes the character path already speaks, so the client's error table did not
 * have to grow a second vocabulary.
 */
export async function resolveStatistToken(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  sceneId: string,
  attackerTokenId: unknown,
  /**
   * Stage 26d: the caller has already proved the right to fire this one. A
   * netrunner holding the turret's control node does not own its figure and
   * never will — the node *is* the permission, and it was checked upstream.
   */
  authorised = false,
): Promise<Token> {
  if (typeof attackerTokenId !== 'string' || attackerTokenId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, attackerTokenId);
  if (token.sceneId !== sceneId) throw new RealtimeError('ATTACKER_ON_OTHER_SCENE');
  if (!authorised && user.role !== ROLE_GM && token.ownerId !== user.id) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  return token;
}

/**
 * Karta figury, którą prowadzi się przez żeton (etap 38a).
 *
 * Wspólna droga dla ataku, przeładowania i uniku figury, która nie jest niczyją
 * postacią: ganger, wieżyczka, funkcjonariusz Wsparcia. Odmowa zostaje ta sama,
 * którą klient zna od 16b — `TOKEN_HAS_NO_PROFILE` znaczy dziś „ta figura nie
 * ma karty", i to jest dokładnie ten sam stan co „nikt jej nie ostatystykował".
 */
export async function requireFigureSheet(
  deps: RealtimeDeps,
  campaignId: string,
  token: Token,
): Promise<{ character: Character; data: CpredCharacterData }> {
  if (!token.characterId) throw new RealtimeError('TOKEN_HAS_NO_PROFILE');
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('TOKEN_HAS_NO_PROFILE');
  }
  return { character, data: parseCharacterData(character.data, deps.ctx.cpred) };
}

/**
 * Dresses a token-run figure as an attacker.
 *
 * Two passes, and the second one is not laziness: which skill fires the weapon
 * is a property of the *weapon type* in the compendium, so the sheet has to
 * exist before the catalogue can be asked, and the answer then decides which
 * skill carries the figure's combat level (`statBlock.weaponSkill`). Building
 * it in one pass would mean either hard-coding the skill or handing the figure
 * every skill at once — and „trained in everything" is exactly what a figure
 * statted from the token menu must not be.
 */
async function buildFigureSource(
  deps: RealtimeDeps,
  campaignId: string,
  token: Token,
  request: CpredAttackRequest,
  hands: FiringHands | undefined,
): Promise<AttackSource> {
  const { character, data } = await requireFigureSheet(deps, campaignId, token);

  // Pass one: a sheet good enough to look the weapon up with. A statist carries
  // one row and that is the barrel; a full NPC card (a scene template's drone,
  // 66b) names its own row in the request (`deviceWeaponRowId`, 07.11).
  const asked = request.weaponRowId;
  const rowId =
    typeof asked === 'string' && data.weapons.some((row) => row.id === asked)
      ? asked
      : SHEET_STATIST_WEAPON_ROW_ID;
  const weapon = await resolveWeaponRow(deps, campaignId, data, rowId);
  const skillId = attackSkillId(weapon, request);

  // Pass two: the same sheet with that one skill filled in — from the figure's
  // own combat level, or from whoever is aiming it instead.
  const firing = hands?.operator
    ? cpredSheetOperatedBy(data, hands.operator, skillId)
    : hands?.combatValue !== undefined
      ? cpredSheetWithCombatValue(data, hands.combatValue)
      : data;
  const rolled = sheetForRoll(firing, skillId);
  if (
    hands?.requireValue &&
    hands.combatValue === undefined &&
    data.statBlock?.combatValue == null &&
    (!skillId || cpredSkillLevel(rolled, skillId) <= 0)
  ) {
    throw new RealtimeError('NET_DEVICE_NO_COMBAT_VALUE');
  }
  return { character, token, data: rolled, stored: data };
}

/** Kto patrzy przez celownik w tym ataku (etap 86) — dla planera. */
export function attackerSightUser(
  scene: Scene,
  attacker: Pick<Token, 'glyph' | 'ownerId'>,
  character: Character | null,
): CpredSightUser {
  const device = glyphHasNightSight(attacker.glyph);
  const npc = character ? isNpcSheet(character) : attacker.ownerId === null;
  return { device, auto: usesDarkness(scene) && (device || npc) };
}
