import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { brightPixelsAlong, worldToClient } from '../../fixtures/canvas.ts';
import { apiGm, campaignId, cookieHeader } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, startFromPoT6, viewedScene } from '../../fixtures/regresja.ts';
import { clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { buildNetScene, throwNetRoll } from '../../fixtures/siec.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { createInvitation } from '../../fixtures/table.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * Znacznik gniazda znalezionego Skanerem (decyzja MG z 12.12, 66e pkt 6).
 *
 * Skaner podaje położenie punktu dostępu (s. 199), a do 12.12 gracz dostawał
 * tylko nazwę na czacie: gniazdo za ścianą leżało na mapie pod czernią. Teraz
 * świeci nad nią przygaszonym znakiem, a teren wokół zostaje zakryty. Gniazdo
 * odsłonięte ręką MG dalej widać dopiero na własne oczy. Ola w **Firefoksie**.
 */

const SCENE = 'Zaplecze 12.12';
const ISKRA = { x: 200, y: 300 };
const WALL_X = 500;
/** Oba za ścianą, w zasięgu kadru i skanu (9 m od Iskry). */
const FOUND = { x: 700, y: 350 };
const BY_HAND = { x: 700, y: 750 };

test.describe.serial('@szybkie znacznik gniazda znalezionego Skanerem', () => {
  let gm: Socket;
  let ola: Actor;
  let sceneId: string;
  let foundId: number;

  const place = async (name: string, at: { x: number; y: number }) => {
    const ack = (await emitAck(gm, 'netpoint:place', { sceneId, ...at, name, hidden: true })) as {
      ok: boolean;
      data?: { id: number };
    };
    expect(ack.ok, JSON.stringify(ack)).toBe(true);
    return ack.data!.id;
  };
  /** Jasne piksele w pasie ikony gniazda — czerń zasłony daje zero. */
  const lit = (at: { x: number; y: number }, threshold = 150) =>
    brightPixelsAlong(
      ola.page,
      { x: at.x - 12, y: at.y },
      { x: at.x + 12, y: at.y },
      { band: 8, threshold },
    );

  /** Goła podłoga sceny jest ciemnoszara (suma ~65), zasłona — czarna. */
  const floorSeen = () => lit({ x: FOUND.x, y: FOUND.y - 120 }, 30);

  test.beforeAll(async ({ cast }) => {
    test.setTimeout(4 * 60_000);
    await startFromPoT6(DEAD_GATEWAY);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    ({ sceneId } = await buildNetScene(gm, {
      scene: SCENE,
      runner: { character: 'Iskra', player: 'Ola', at: ISKRA },
      socketAt: { x: 250, y: 900 },
      architecture: {
        name: 'Sieć zaplecza',
        branches: [
          {
            id: 'trzon-1212',
            parentFloor: null,
            floors: [{ id: 'wejscie-1212', kind: 'empty', label: 'Wejście' }],
          },
        ],
      },
    }));
    const wall = await emitAck(gm, 'wall:create', {
      sceneId,
      kind: 'wall',
      points: [
        { x: WALL_X, y: 0 },
        { x: WALL_X, y: 2000 },
      ],
    });
    expect(wall.ok).toBe(true);
    foundId = await place('Konsola za ścianą', FOUND);

    cast.viewport = { width: 1920, height: 1080 };
    const mg = await cast.mg('chromium');
    ola = await cast.gracz('Ola', 'firefox', await createInvitation(mg, campaignId(), 'Ola'));
    for (const actor of [mg, ola]) await expect.poll(() => viewedScene(actor)).toBe(SCENE);
    ola.page.setDefaultTimeout(15_000);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('Skaner znajduje konsolę za ścianą: znacznik świeci nad czernią, teren zostaje zakryty', async () => {
    await clickOnMap(ola.page, { x: ISKRA.x + 50, y: ISKRA.y + 50 });
    await expect.poll(() => lit(FOUND)).toBe(0);
    scriptDice([9]);
    await ola.page.locator('.hud-slot', { hasText: 'Skaner' }).click();
    await throwNetRoll(ola.page);
    await expect
      .poll(
        () =>
          queryOne<{ hidden: number; scanned: number }>(
            'SELECT hidden, scanned FROM NetAccessPoint WHERE id = ?',
            foundId,
          ),
        { timeout: 20_000 },
      )
      .toEqual({ hidden: 0, scanned: 1 });
    await expect.poll(() => lit(FOUND)).toBeGreaterThan(20);
    // Podłoga tuż obok dalej jest czarna — Skaner nie odsłania mapy.
    expect(await floorSeen()).toBe(0);
    await ola.page.screenshot({ path: test.info().outputPath('ola-znacznik.png') });
  });

  test('klik w znacznik otwiera kartę gniazda', async () => {
    const { x, y } = await worldToClient(ola.page, FOUND);
    await ola.page.mouse.click(x, y);
    await expect(ola.page.getByText('Konsola za ścianą').first()).toBeVisible();
    await ola.page.keyboard.press('Escape');
  });

  test('gniazdo odsłonięte ręką MG nie świeci przez ścianę', async () => {
    const id = await place('Puszka odsłonięta', BY_HAND);
    expect((await emitAck(gm, 'netpoint:update', { id, hidden: false })).ok).toBe(true);
    await expect
      .poll(async () =>
        (await ola.store<{ accessPoints: { id: number }[] }>('netRun')).accessPoints.map(
          (point) => point.id,
        ),
      )
      .toContain(id);
    await ola.page.waitForTimeout(500);
    expect(await lit(BY_HAND)).toBe(0);
  });

  test('po zniknięciu ściany zostaje jeden zwykły znacznik, a konsola czysta', async () => {
    const wallId = queryOne<{ id: number }>('SELECT id FROM Wall WHERE sceneId = ?', sceneId)!.id;
    expect((await emitAck(gm, 'wall:delete', { wallId })).ok).toBe(true);
    await expect.poll(floorSeen).toBeGreaterThan(0);
    await ola.page.screenshot({ path: test.info().outputPath('ola-bez-sciany.png') });
    expect(ola.unexpectedErrors()).toEqual([]);
  });
});
