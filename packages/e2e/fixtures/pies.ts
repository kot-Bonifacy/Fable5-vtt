import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Socket } from 'socket.io-client';
import { expect, type Actor } from './actors.ts';
import { query, queryOne } from './db.ts';
import { apiGm, campaignId, characterId } from './nocna-zmiana.ts';
import { startFromPoT6 } from './regresja.ts';
import { dataOf, gmSocket, keepPartyOnScene } from './role.ts';
import { clickOnMap, tokenCentre } from './scene.ts';
import { emitAck } from './socket.ts';
import { REPO_DIR } from '../instance/paths.ts';
import {
  DOG_VOICE,
  composeCreatureLine,
  type CpredCreature,
  type CreatureBody,
  type CreatureSound,
} from '../../shared/src/index.ts';

/**
 * Etap 83f — pies-towarzysz (`55-towarzysze/t83-*`).
 *
 * Scena „Podwórze 83” powstaje z `po-T6` gniazdem MG: jasna, pusta, bez ścian,
 * kratka 100 px. Kowal (Marek) ma całe PW, zapas ed i Opiekę nad zwierzętami 4,
 * więc Test rozkazu liczy się z pamięci: INT 6 + 4 + kość. Iskra (Ola) stoi
 * obok — to drugi gracz, który psa słyszy, ale nim nie rządzi. „Zbir 83” to
 * statysta bez karty i bez Uniku, postawiony dopiero przed walką: Wróg w polu
 * widzenia sam założyłby starcie (etap 56).
 *
 * Psa kupuje UI w `t83-pies-reka`; `t83-pies-ai` bierze go gniazdem (`buyDog`).
 */

export const YARD = 'Podwórze 83';
export const CELL = 100;
export const OWNER = 'Kowal';
export const STRANGER = 'Zbir 83';
export const DOG_ENTRY = 'animal.pies-bojowy';
export const DOG_PRICE = 10_000;
/** Zdalny handlarz, który sprzedaje psa w tym zestawie. */
export const KENNEL = 'Hodowla 83';
const DOG_PORTRAIT = join(REPO_DIR, 'packages/server/assets/sample-portraits/57.webp');
/** INT 6 + Opieka nad zwierzętami 4. */
export const ORDER_BASE = 10;

const START = { Kowal: { x: 5, y: 5 }, Iskra: { x: 5, y: 8 } } as const;

export interface Yard {
  gm: Socket;
  sceneId: string;
}

export async function buildYard(extraEnv: NodeJS.ProcessEnv): Promise<Yard> {
  await startFromPoT6(extraEnv);
  const gm = await gmSocket();
  const sheet = JSON.parse(
    queryOne<{ data: string }>('SELECT data FROM Character WHERE name = ?', OWNER)!.data,
  ) as { skills: Record<string, number>; stats: { int: number } };
  expect(sheet.stats.int, 'INT Kowala z po-T6').toBe(6);
  dataOf(
    await emitAck(gm, 'character:update', {
      characterId: characterId(OWNER),
      patch: { data: { hpCurrent: 50, skills: { ...sheet.skills, 'animal-handling': 4 } } },
    }),
    'character:update Kowal',
  );
  dataOf(
    await emitAck(gm, 'economy:adjust', { characterId: characterId(OWNER), balance: 12_500 }),
    'economy:adjust Kowal',
  );
  const sceneId = dataOf<{ id: string }>(
    await emitAck(gm, 'scene:create', { name: YARD }),
    'scene:create',
  ).id;
  dataOf(
    await emitAck(gm, 'scene:update', {
      sceneId,
      patch: { width: 2000, height: 1200, grid: { sizePx: CELL }, playerMove: 'explore' },
    }),
    'scene:update',
  );
  dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
  dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
  await keepPartyOnScene(gm, sceneId, ['Kowal', 'Iskra']);
  for (const [name, at] of Object.entries(START)) await place(gm, name, at.x, at.y);
  return { gm, sceneId };
}

/** MG stawia figurę w kratce (kolumna, wiersz). */
export async function place(gm: Socket, name: string, column: number, row: number): Promise<void> {
  dataOf(
    await emitAck(gm, 'token:move', {
      tokenId: figure(name).id,
      x: column * CELL,
      y: row * CELL,
      final: true,
    }),
    `token:move ${name}`,
  );
}

export interface Figure {
  id: string;
  name: string;
  x: number;
  y: number;
  size: number;
  characterId: string | null;
}

export function figure(name: string): Figure {
  const row = queryOne<Figure>(
    `SELECT t.id, t.name, t.x, t.y, t.size, t.characterId FROM Token t
       JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?`,
    YARD,
    name,
  );
  if (!row) throw new Error(`E2E: no figure "${name}" on ${YARD}`);
  return row;
}

/** PW figury — statysta ze statystykami też trzyma je na karcie (`token:stat`). */
export const hpOf = (name: string): number =>
  (
    JSON.parse(
      queryOne<{ data: string }>(
        'SELECT data FROM Character WHERE id = ?',
        figure(name).characterId!,
      )!.data,
    ) as { hpCurrent: number }
  ).hpCurrent;

export const centreOf = (name: string) => tokenCentre(figure(name), CELL);

/** Odległość środków w kratkach. */
export function cellsBetween(a: string, b: string): number {
  const [p, q] = [centreOf(a), centreOf(b)];
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) / CELL;
}

/** Statysta bez karty i bez Uniku — cel Kłów. */
export async function addStranger(yard: Yard, column: number, row: number): Promise<void> {
  const id = dataOf<{ id: string }>(
    await emitAck(yard.gm, 'token:create', {
      sceneId: yard.sceneId,
      name: STRANGER,
      x: column * CELL,
      y: row * CELL,
      hp: { current: 40, max: 40 },
    }),
    'token:create Zbir',
  ).id;
  dataOf(
    await emitAck(yard.gm, 'token:stat', {
      tokenId: id,
      quick: {
        ref: 4,
        dex: 2,
        body: 6,
        will: 4,
        skillLevel: 0,
        evasion: 0,
        combatValue: 4,
        armorSp: 0,
        weaponId: 'weapon.brawling',
        weaponName: 'Bijatyka',
        weaponDamage: '1k6',
        ammoCurrent: 0,
        ammoMax: 0,
      },
    }),
    'token:stat Zbir',
  );
}

/** Zdalny handlarz z jednym czujnym psem na ladzie (etap 87) — „🛒 Sklepy” w doku. */
export async function stockDog(
  gm: Socket,
  name = KENNEL,
): Promise<{ merchantId: string; animalId: string }> {
  const api = await apiGm();
  const upload = await api.post(`/api/uploads/portrait-assets?campaignId=${campaignId()}`, {
    multipart: {
      file: { name: 'owczarek.webp', mimeType: 'image/webp', buffer: readFileSync(DOG_PORTRAIT) },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);
  const portraitUrl = ((await upload.json()) as { url: string }).url;
  await api.dispose();
  const keeper = dataOf<{ id: string }>(
    await emitAck(gm, 'character:create', { name }),
    'character:create',
  ).id;
  const { merchantId } = dataOf<{ merchantId: string }>(
    await emitAck(gm, 'merchant:config', {
      characterId: keeper,
      merchant: { open: true, access: 'remote' },
      assortment: { base: 0, categories: { animal: 4 } },
    }),
    'merchant:config',
  );
  const ack = await emitAck(gm, 'merchant:animal', {
    merchantId,
    animal: { entryId: DOG_ENTRY, portraitUrl, temperament: 'alert' },
  });
  expect(ack.ok, JSON.stringify(ack)).toBe(true);
  const row = queryOne<{ animals: string }>(
    'SELECT animals FROM Merchant WHERE id = ?',
    merchantId,
  )!;
  return { merchantId, animalId: (JSON.parse(row.animals) as { id: string }[])[0]!.id };
}

/** Pies gniazdem gracza — jak „Zapłać” w oknie „Nowy pies”. */
export async function buyDog(yard: Yard, marek: Actor, name: string): Promise<void> {
  const counter = await stockDog(yard.gm);
  dataOf(
    await emitAck(await marek.socket(), 'animal:buy', {
      characterId: characterId(OWNER),
      ...counter,
      expectPrice: DOG_PRICE,
      name,
    }),
    'animal:buy',
  );
}

export interface DogSheet {
  hpCurrent: number;
  eddies: number;
  weapons: { id: string; name: string }[];
  armor: unknown[];
  gear: unknown[];
  cyberware: unknown[];
  creature: CpredCreature;
}

export const dogSheet = (name: string): DogSheet =>
  JSON.parse(
    queryOne<{ data: string }>('SELECT data FROM Character WHERE name = ?', name)!.data,
  ) as DogSheet;

/** Bieżący rozkaz z karty: `null` albo rodzaj i posłuch. */
export function orderOf(name: string): { kind: string; obeys: boolean } | null {
  const order = dogSheet(name).creature.order;
  return order ? { kind: order.kind, obeys: order.obeys } : null;
}

export interface DogLine {
  id: number;
  text: string;
  sound: CreatureSound;
  body: CreatureBody;
}

/** Wiersze `animal` nowsze niż `since`. */
export const dogLines = (since: number): DogLine[] =>
  query<{ id: number; text: string; payload: string }>(
    `SELECT id, text, payload FROM ChatMessage WHERE id > ? AND kind = 'animal' ORDER BY id`,
    since,
  ).map((row) => {
    const entry = JSON.parse(row.payload) as { sound: CreatureSound; body: CreatureBody };
    return { id: row.id, text: row.text, sound: entry.sound, body: entry.body };
  });

/**
 * Każdy wiersz psa to zdanie słownika gatunku — nigdy tekst modelu ani gracza.
 * Składa się wszystkie warianty dźwięku i gestu tą samą funkcją co serwer.
 */
export function fromDictionary(line: DogLine): boolean {
  const sounds = line.sound === 'none' ? 1 : DOG_VOICE.sounds[line.sound].length;
  const bodies = line.body === 'none' ? 1 : DOG_VOICE.body[line.body].length;
  for (let a = 1; a <= sounds; a += 1) {
    for (let b = 1; b <= bodies; b += 1) {
      const picks = [...(line.sound === 'none' ? [] : [a]), ...(line.body === 'none' ? [] : [b])];
      const text = composeCreatureLine(
        'dog',
        { sound: line.sound, body: line.body },
        () => picks.shift() ?? 1,
      );
      if (text === line.text) return true;
    }
  }
  return false;
}

/** Lewa belka z psem: klik w jego figurę, aż wiersze psa staną na ekranie. */
export async function takeDog(actor: Actor, name: string) {
  const rail = actor.page.locator('.hud-rail');
  if (!(await rail.getByTestId('hud-animal').isVisible())) {
    await clickOnMap(actor.page, centreOf(name));
  }
  await expect(rail.getByTestId('hud-animal')).toBeVisible();
  return rail;
}

/** Walka na „Podwórzu” w podanej kolejności; pierwsza figura ma turę. */
export async function startFight(yard: Yard, order: string[]): Promise<void> {
  dataOf(
    await emitAck(yard.gm, 'combat:start', {
      sceneId: yard.sceneId,
      tokenIds: order.map((name) => figure(name).id),
    }),
    'combat:start',
  );
  const rows = query<{ id: string; name: string }>(
    `SELECT m.id, t.name FROM Combatant m JOIN Token t ON t.id = m.tokenId
       JOIN Combat c ON c.id = m.combatId WHERE c.sceneId = ?`,
    yard.sceneId,
  );
  for (const row of rows) {
    dataOf(
      await emitAck(yard.gm, 'combat:set-initiative', {
        combatantId: row.id,
        initiative: 30 - order.indexOf(row.name),
      }),
      `inicjatywa ${row.name}`,
    );
  }
  dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
  await expect.poll(() => activeFigure()).toBe(order[0]);
}

export function activeFigure(): string | null {
  return (
    queryOne<{ name: string }>(
      `SELECT t.name FROM Combat c JOIN Scene s ON s.id = c.sceneId
         JOIN Combatant m ON m.id = c.activeCombatantId JOIN Token t ON t.id = m.tokenId
        WHERE s.name = ?`,
      YARD,
    )?.name ?? null
  );
}

export async function endFight(yard: Yard): Promise<void> {
  dataOf(await emitAck(yard.gm, 'combat:end', { sceneId: yard.sceneId }), 'combat:end');
}

/** Wpis pamięci psa (etap 88b) z jego profilu mózgu — tak, jak go trzyma serwer. */
export interface DogMemoryRow {
  who: string;
  label: string;
  feeling: 'likes' | 'fears' | 'hates';
  cause: string;
}

export function dogMemory(name: string): DogMemoryRow[] {
  const row = queryOne<{ data: string }>(
    `SELECT b.data FROM BotProfile b JOIN Character c ON c.id = b.characterId WHERE c.name = ?`,
    name,
  );
  return row
    ? ((JSON.parse(row.data) as { animal?: { memory?: DogMemoryRow[] } }).animal?.memory ?? [])
    : [];
}

/** MG otwiera mózg psa z panelu „Boty” i przechodzi na zakładkę „Pamięć”. */
export async function openDogMemory(mg: Actor, name: string) {
  const page = mg.page;
  await page.getByRole('button', { name: 'Boty', exact: true }).click();
  await page.locator('.bot-open', { hasText: name }).click();
  const editor = page.getByLabel(`Edytor bota: ${name}`);
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Pamięć', exact: true }).click();
  return editor;
}
