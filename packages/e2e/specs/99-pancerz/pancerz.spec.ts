import { join } from 'node:path';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { openSheet } from '../../fixtures/walka.ts';

/**
 * Oględziny (29.11): zmiana pancerza w walce to dwie Akcje. Iskra (Ola,
 * Firefox) ma na sobie kurtkę, a w plecaku kamizelkę; w swojej turze zdejmuje
 * kurtkę (Akcja), a „Załóż” kamizelki dostaje odmowę — Akcji już nie ma.
 * Przed zdjęciem kurtki „Załóż” odmawia zajętym miejscem.
 */

const SCENE = 'Sklep Piotrówny';
const G = 64;
const SHOTS = process.env.PANCERZ_SHOTS ?? join(MEASUREMENTS_DIR, 'ogledziny', 'pancerz-');

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}
const tokenRow = (name: string) =>
  queryOne<{ id: string; x: number; y: number }>(
    'SELECT t.id, t.x, t.y FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;
const worn = () =>
  Object.fromEntries(
    (
      JSON.parse(
        queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', characterId('Iskra'))!
          .data,
      ) as { armor: { id: string; equipped?: boolean }[] }
    ).armor.map((row) => [row.id, row.equipped !== false]),
  );
const log = (label: string, value: unknown) =>
  console.log(`[pancerz] ${label}: ${JSON.stringify(value)}`);

interface CombatView {
  combatants: { id: string; tokenId: string }[];
}

test.describe.serial('Pancerz w walce — dwie Akcje na zamianę (29.11)', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let ola: Actor;

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'sklep-piotrowny' }),
      'scene:from-template',
    );
    const tech = tokenRow('Piotrówna');
    const iskraToken = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId: created.sceneId,
        name: 'Iskra',
        x: tech.x - G,
        y: tech.y,
        ownerId: userId('Ola'),
        characterId: characterId('Iskra'),
      }),
      'token:create (Iskra)',
    );
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId('Iskra'),
        patch: {
          data: {
            armor: [
              {
                id: 'p-kurtka',
                name: 'Lekka kurtka kuloodporna',
                notes: '',
                sp: 11,
                spCurrent: 11,
                location: 'body',
              },
              {
                id: 'p-kamizelka',
                name: 'Kamizelka kuloodporna',
                notes: '',
                sp: 13,
                spCurrent: 13,
                location: 'body',
                equipped: false,
              },
            ],
          },
        },
      }),
      'character:update (pancerz)',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId: created.sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId: created.sceneId }), 'scene:view');
    const combat = dataOf<CombatView>(
      await emitAck(gm, 'combat:start', {
        sceneId: created.sceneId,
        tokenIds: [iskraToken.id, tech.id],
      }),
      'combat:start',
    );
    const rowOf = (tokenId: string) => combat.combatants.find((c) => c.tokenId === tokenId)!.id;
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(iskraToken.id),
      initiative: 20,
    });
    await emitAck(gm, 'combat:set-initiative', { combatantId: rowOf(tech.id), initiative: 5 });
    dataOf(await emitAck(gm, 'combat:next', {}), 'combat:next');
    ({
      players: [ola],
    } = (await seat(cast, ['Ola'], SCENE)) as { mg: Actor; players: [Actor] });
    ola.page.setDefaultTimeout(15_000);
    await closeNotices(ola.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('gracz: zajęte miejsce, zdjęcie za Akcję, założenie bez Akcji odmówione', async () => {
    const page = ola.page;
    const region = await openSheet(ola, 'Iskra');
    await region.locator('.sheet-tab', { hasText: 'Ekwipunek' }).click();
    const wear = region.getByRole('button', { name: 'Załóż', exact: true });
    await wear.scrollIntoViewIfNeeded();
    log('przycisk Załóż title', await wear.getAttribute('title'));
    await page.screenshot({ path: `${SHOTS}1-karta.png` });

    await wear.click();
    await page.waitForTimeout(800);
    log('po Załóż (zajęte)', worn());
    await page.screenshot({ path: `${SHOTS}2-zajete.png` });
    expect(worn()).toMatchObject({ 'p-kurtka': true, 'p-kamizelka': false });
    await closeNotices(page);

    await region.getByRole('button', { name: 'Zdejmij', exact: true }).first().click();
    await expect.poll(() => worn()['p-kurtka']).toBe(false);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}3-zdjeta.png` });

    await region.getByRole('button', { name: 'Załóż', exact: true }).first().click();
    await page.waitForTimeout(800);
    log('po Załóż (bez Akcji)', worn());
    await page.screenshot({ path: `${SHOTS}4-bez-akcji.png` });
    expect(worn()).toMatchObject({ 'p-kurtka': false, 'p-kamizelka': false });
  });
});
