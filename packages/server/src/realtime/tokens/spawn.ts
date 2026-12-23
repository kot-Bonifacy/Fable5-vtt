import type { TokenCombatProfile } from '@vtt/shared';
import { mergeCharacterData, parseCharacterData, snapTokenPosition } from '@vtt/shared';
import type { PrismaClient } from '../../db.js';
import type { Character, Scene, Token } from '../../generated/prisma/client.js';
import { sheetFromQuickStats, sheetQuickStats, toLinkedSheet } from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import type { RealtimeDeps } from '../registry.js';
import { toSnapScene } from '../token-rows.js';
import { emitTokenUpsert } from './emit.js';
import { syncSheetLight, syncWoundStatuses } from './sheet-marks.js';

/**
 * Figura, którą stawia serwer: postać z kreatora, Wsparcie, pracownik (etap 92k).
 */

/**
 * Puts a freshly created character on the map (stage 25c).
 *
 * The character creator ends here: a sheet nobody can move is half a character,
 * and „add a token by hand afterwards" is the step session zero forgets. It is
 * the server placing the figure rather than a `token:create` from the client,
 * which is what lets a **player** finish their own character with a token —
 * `token:create` is GM-only, and rightly so.
 *
 * The portrait doubles as the token's art until somebody picks a proper one:
 * a face on the map beats a blank disc, and the GM can change it in one click.
 */
export async function createCharacterToken(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  character: Character,
  completeCreation = false,
  /** Etap 71e (P6): stań obok tego punktu (pracownik przy Korpo), a nie przy starcie sceny. */
  near: { x: number; y: number } | null = null,
): Promise<Token> {
  const spot = near
    ? (await freeSpotsNear(deps.ctx.prisma, scene, near, 1))[0]!
    : await freeSpot(deps.ctx.prisma, scene);
  const token = await deps.ctx.prisma.$transaction(async (tx) => {
    const created = await tx.token.create({
      data: {
        sceneId: scene.id,
        name: character.name,
        imageUrl: character.portraitUrl,
        x: spot.x,
        y: spot.y,
        size: 1,
        ownerId: character.ownerId,
        characterId: character.id,
        // A linked token has no HP of its own — the sheet is the source of
        // truth (stage 08), and two numbers would eventually disagree.
        hpCurrent: null,
        hpMax: null,
      },
    });
    if (completeCreation)
      await tx.character.update({ where: { id: character.id }, data: { creationTokenDone: true } });
    return created;
  });
  const linked = toLinkedSheet(character, deps.ctx.cpred);
  const wounded = await syncWoundStatuses(deps, token, linked.hp);
  const placed = await syncSheetLight(deps, wounded, linked.light);
  await emitTokenUpsert(deps, campaignId, scene, placed, linked);
  return placed;
}

/**
 * A square near the players' start (or the middle of the scene) that nobody
 * is standing on. The search spirals outward in grid steps, so five gangers
 * built in one evening line up instead of stacking into one disc.
 */
export async function freeSpot(
  prisma: PrismaClient,
  scene: Scene,
): Promise<{ x: number; y: number }> {
  // Figura gracza staje przy miejscu startu, jeśli MG je wyznaczył (26.09, #9):
  // od tej poprawki żeton z kreatora wchodzi sam przy aktywacji sceny, a środek
  // mapy bywa wnętrzem zamkniętego pokoju.
  const spawn =
    scene.spawnX !== null && scene.spawnY !== null ? { x: scene.spawnX, y: scene.spawnY } : null;
  const spots = await freeSpotsNear(prisma, scene, spawn, 1);
  return spots[0]!;
}

/**
 * The same spiral, but around a point of the caller's choosing and for more
 * than one figure (stage 30c).
 *
 * Backup arrives *next to whoever called it* — four officers materialising in
 * the middle of the map while the Lawman bleeds in a doorway would be a rule
 * implemented against its own sentence. Passing `null` keeps the old behaviour
 * (the middle of the scene), which is what a figure-less spawn wants.
 *
 * Squares taken by the group being placed are reserved as they are handed out,
 * so a patrol of four does not stack into one disc.
 */
export async function freeSpotsNear(
  prisma: PrismaClient,
  scene: Scene,
  near: { x: number; y: number } | null,
  count: number,
): Promise<{ x: number; y: number }[]> {
  const taken = await prisma.token.findMany({
    where: { sceneId: scene.id },
    select: { x: true, y: true },
  });
  const step = scene.gridSizePx > 0 ? scene.gridSizePx : 50;
  const snap = toSnapScene(scene);
  const occupied = new Set(taken.map((token) => `${Math.round(token.x)}:${Math.round(token.y)}`));
  const originX = near?.x ?? scene.width / 2;
  const originY = near?.y ?? scene.height / 2;
  const found: { x: number; y: number }[] = [];

  for (let ring = 0; ring < 12 && found.length < count; ring += 1) {
    for (let dy = -ring; dy <= ring && found.length < count; dy += 1) {
      for (let dx = -ring; dx <= ring && found.length < count; dx += 1) {
        // Only the ring's own edge; the inside was searched a lap earlier.
        if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
        const candidate = snapTokenPosition(originX + dx * step, originY + dy * step, 1, snap);
        const key = `${Math.round(candidate.x)}:${Math.round(candidate.y)}`;
        if (occupied.has(key)) continue;
        occupied.add(key);
        found.push(candidate);
      }
    }
  }
  // A scene packed solid still has to produce somewhere to stand: better a
  // stack the GM drags apart than a call that silently loses its officers.
  while (found.length < count) found.push(snapTokenPosition(originX, originY, 1, snap));
  return found;
}

/** Broń statysty poza szybkim profilem — zawsze wpis Kompendium. */
export interface StatistExtraWeapon {
  name: string;
  damage: string;
  ammoMax: number;
  compendiumId: string;
}

/**
 * Stawia na scenie figurę ostatystykowaną z góry — dziś woła to Wsparcie (30c).
 *
 * The server's own `token:create`: Backup answers a player's radio, and
 * `token:create` is GM-only for good reasons that have nothing to do with this.
 *
 * Od etapu 38a zakłada **kartę**, nie kolumnę JSON na żetonie: funkcjonariusz
 * Wsparcia jest taką samą figurą co ganger wpisany ręcznie w menu, a to, co go
 * czyni groźnym, siedzi teraz w `Character.data` razem z Wartością bojową
 * i wydrukowanymi PW (`statBlock`).
 */
export async function createStatistToken(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  spec: {
    name: string;
    at: { x: number; y: number };
    hp: number;
    quick: TokenCombatProfile;
    imageUrl?: string | null;
    /** Etap 71f (G31): dalsze wiersze broni obok tej z szybkiego profilu. */
    extraWeapons?: readonly StatistExtraWeapon[];
  },
): Promise<Token> {
  const quick = sheetQuickStats({ ...spec.quick, hpCurrent: spec.hp, hpMax: spec.hp });
  let sheet = sheetFromQuickStats(quick);
  if (spec.extraWeapons && spec.extraWeapons.length > 0) {
    const data = parseCharacterData(sheet, deps.ctx.cpred);
    sheet = JSON.stringify(
      mergeCharacterData(data, {
        weapons: [
          ...data.weapons,
          ...spec.extraWeapons.map((weapon, index) => ({
            id: `statist-extra-${index + 1}`,
            name: weapon.name,
            notes: '',
            damage: weapon.damage,
            ammoCurrent: weapon.ammoMax,
            ammoMax: weapon.ammoMax,
            ammoType: '',
            rof: '1',
            compendiumId: weapon.compendiumId,
          })),
        ],
      }),
    );
  }
  const character = await deps.ctx.prisma.character.create({
    data: {
      campaignId,
      name: spec.name,
      // Figura, którą prowadzi MG — jak każdy inny NPC (patrz `team.ts`).
      ownerId: null,
      data: sheet,
    },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(character, deps.ctx.cpred));
  const token = await deps.ctx.prisma.token.create({
    data: {
      sceneId: scene.id,
      name: spec.name,
      imageUrl: spec.imageUrl ?? null,
      x: spec.at.x,
      y: spec.at.y,
      size: 1,
      ownerId: null,
      characterId: character.id,
    },
  });
  await emitTokenUpsert(deps, campaignId, scene, token, toLinkedSheet(character, deps.ctx.cpred));
  return token;
}
