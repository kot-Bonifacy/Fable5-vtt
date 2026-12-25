import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { campaignId, characterId, userId } from '../../fixtures/nocna-zmiana.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { query, queryOne } from '../../fixtures/db.ts';
import { startFromPoT6, viewedScene } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { clickOnMap } from '../../fixtures/scene.ts';
import { createInvitation } from '../../fixtures/table.ts';

/**
 * Wzrok NPC-ów i urządzeń w ciemności (etap 86) na wzorcu „Fabryka dronów”.
 *
 * Iskra (Ola, Chromium) stoi w mroku za dolną bramą, bez żadnej optyki. MG
 * (Firefox) stawia Szerszenia 16 m przed nią. Dron ma noktowizję z góry: MG widzi
 * ją na rządku „Wzrok”, dostaje pasek „Wróg widzi w ciemności”, a Iskra nie wie
 * nic. Skradającą się Iskrę dron sprawdza Percepcją tylko z włączoną noktowizją
 * i tylko, gdy patrzy w jej stronę.
 */

const SCENE = 'Fabryka dronów';
const GRID = 30.166667;
const at = (col: number, row: number) => ({ x: (col - 0.5) * GRID, y: (row - 0.5) * GRID });
const ISKRA_AT = at(22, 32.4);
const HORNET_AT = at(22, 24.4);

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

test.describe.serial('t86 wzrok NPC-ów w ciemności @szybkie', () => {
  let mg: Actor;
  let ola: Actor;
  let sceneId = '';
  let hornet = '';
  let iskraToken = '';

  const sight = (actor: Actor, mode: 'normal' | 'night' | 'thermal') =>
    actor.page.locator(`.hud-rail [data-testid="hud-sight"] [data-mode="${mode}"]`);
  const current = (actor: Actor) =>
    actor.page.locator('.hud-rail [data-testid="hud-sight"] [aria-checked="true"]');
  const alarm = (actor: Actor) => actor.page.getByText('Wróg widzi w ciemności');
  const face = async (facing: number) =>
    dataOf(
      await emitAck(await mg.socket(), 'token:facing', { tokenId: hornet, facing }),
      'token:facing',
    );
  /** Wiersze MG o Percepcji Szerszenia przeciw skradaniu Iskry. */
  const perceptions = () =>
    query<{ payload: string }>(
      "SELECT payload FROM ChatMessage WHERE kind = 'gmaction' AND payload LIKE '%Percepcja — skradanie%'",
    ).length;

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    cast.viewport = { width: 1920, height: 1080 };
    // Cała zmiana jest po stronie MG, więc to jego karta stoi w Firefoksie.
    mg = await cast.mg('firefox');
    ola = await cast.gracz('Ola', 'chromium', await createInvitation(mg, campaignId(), 'Ola'));
    for (const actor of [mg, ola]) await expect.poll(() => viewedScene(actor)).toBe('Knajpa');
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('Szerszeń 16 m przed Iskrą: pasek u MG, u Iskry cisza i żadnego starcia', async () => {
    const gm = await mg.socket();
    sceneId = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'fabryka-dronow' }),
      'scene:from-template',
    ).sceneId;
    iskraToken = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        ...ISKRA_AT,
        ownerId: userId('Ola'),
        characterId: characterId('Iskra'),
      }),
      'token:create Iskra',
    ).id;
    await emitAck(gm, 'scene:activate', { sceneId });
    await expect.poll(() => viewedScene(ola)).toBe(SCENE);
    // Aktywacja z gniazda nie przełącza podglądu MG — robi to „Pokaż” na liście scen.
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, SCENE).getByRole('button', { name: 'Pokaż' }).click();
    await expect.poll(() => viewedScene(mg)).toBe(SCENE);

    hornet = queryOne<{ id: string }>(
      'SELECT id FROM Token WHERE sceneId = ? AND name = ?',
      sceneId,
      'Szerszeń patrolowy',
    )!.id;
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: hornet, ...HORNET_AT, final: true }),
      'token:move',
    );
    await face(180);
    await expect(alarm(mg)).toBeVisible();
    await expect(mg.page.getByText('Szerszeń patrolowy widzi w ciemności: Iskra')).toBeVisible();
    await mg.page.screenshot({ path: test.info().outputPath('pasek-mg.png') });
    await expect(alarm(ola)).toHaveCount(0);
    expect(queryOne('SELECT id FROM Combat WHERE sceneId = ?', sceneId)).toBeUndefined();
    await mg.page.getByRole('button', { name: 'Rozumiem' }).click();
  });

  test('belka MG: dron ma na rządku zwykłe i noktowizję, włączoną bez klikania', async () => {
    // Serwer przyciąga figurę do kratki — środek liczy się z bazy, nie z miejsca
    // upuszczenia (klik w samą krawędź Firefox gubi).
    const stands = queryOne<{ x: number; y: number }>(
      'SELECT x, y FROM Token WHERE id = ?',
      hornet,
    )!;
    await clickOnMap(mg.page, { x: stands.x + GRID / 2, y: stands.y + GRID / 2 });
    await expect(sight(mg, 'normal')).toBeVisible();
    await expect(sight(mg, 'night')).toBeVisible();
    await expect(sight(mg, 'thermal')).toHaveCount(0);
    await expect(current(mg)).toHaveAttribute('data-mode', 'night');
    await mg.page.screenshot({ path: test.info().outputPath('belka-drona.png') });
  });

  test('skradająca się Iskra: dron patrzy na nią tylko z noktowizją i tylko przed siebie', async () => {
    // Wysoki próg — dron rzuca, ale nie zauważa, więc tryb trwa.
    const sneak = async () => {
      const gm = await mg.socket();
      const asked = dataOf<{ messageId: number }>(
        await emitAck(await ola.socket(), 'sneak:request', { tokenId: iskraToken }),
        'sneak:request',
      );
      const call = dataOf<{ callMessageId: number }>(
        await emitAck(gm, 'check:request-resolve', {
          messageId: asked.messageId,
          approve: true,
          modifier: 20,
        }),
        'check:request-resolve',
      );
      dataOf(
        await emitAck(await ola.socket(), 'character:roll', { callMessageId: call.callMessageId }),
        'character:roll',
      );
    };
    await sight(mg, 'normal').click();
    await expect(current(mg)).toHaveAttribute('data-mode', 'normal');
    await sneak();
    await face(170);
    expect(perceptions()).toBe(0);

    // Noktowizja włączona, ale dron patrzy w drugą stronę.
    await face(0);
    await sight(mg, 'night').click();
    // Nowa karta drona czeka u MG za kośćmi Skradania, a te potrafią leżeć ponad 10 s.
    await expect(current(mg)).toHaveAttribute('data-mode', 'night', { timeout: 30_000 });
    await mg.page.waitForTimeout(500);
    expect(perceptions()).toBe(0);

    await face(180);
    await expect.poll(perceptions).toBe(1);
    expect(
      queryOne<{ sneak: string | null }>('SELECT sneak FROM Token WHERE id = ?', iskraToken)?.sneak,
    ).toContain(hornet);
  });
});
