import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { queryOne } from '../../fixtures/db.ts';
import { campaignId, characterId } from '../../fixtures/nocna-zmiana.ts';
import { MG_ENGINE, PLAYER_ENGINE } from '../../fixtures/regresja.ts';
import {
  ROLES,
  dataOf,
  gmSocket,
  keepPartyOnScene,
  startFromRoleStart,
  userIdOf,
} from '../../fixtures/role.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation, shakeCup } from '../../fixtures/table.ts';
import { armFirstWeapon, cupHoldsDamage } from '../../fixtures/walka.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * Tymczasowe oględziny (24.11, zlecenie MG): gracz celuje w koło furgonu
 * na „Reklamacji” z okna Celowania przy kursorze (Firefox).
 */

const NOMAD = ROLES.nomad;
const SCENE = 'Reklamacja';
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/e1e63374-7658-423e-92a9-f8ddeb6b8126/scratchpad/';

interface Placed {
  id: string;
  vehicleId: string;
  name: string;
  x: number;
  y: number;
  speed: number;
  maxSpeed: number;
  wheels?: { shot: number; total: number };
}

test.describe.serial('Celowanie w koło (Firefox)', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let sceneId = '';
  let van: Placed;
  let grid = 100;

  const log = (label: string, value: unknown) =>
    console.log(`[kolo] ${label}: ${JSON.stringify(value)}`);
  const shot = (name: string) => damian.page.screenshot({ path: `${SHOTS}kolo-${name}.png` });
  const vanOf = async (actor: Actor) =>
    (await actor.store<{ vehicles: Placed[] }>('chase')).vehicles.find((row) => row.id === van.id);

  test.beforeAll(async ({ cast }) => {
    await startFromRoleStart();
    test.setTimeout(4 * 60_000);
    cast.viewport = { width: 1600, height: 1000 };
    mg = await cast.mg(MG_ENGINE);
    damian = await cast.gracz(
      NOMAD.player,
      PLAYER_ENGINE,
      await createInvitation(mg, campaignId(), NOMAD.player),
    );
    gm = await gmSocket();

    sceneId = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'reklamacja' }),
      'scene:from-template',
    ).sceneId;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    await closeNotices(mg.page);
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, SCENE).getByRole('button', { name: 'Pokaż' }).click();
    await expect
      .poll(async () => (await mg.store<{ vehicles: Placed[] }>('chase')).vehicles.length)
      .toBe(3);
    const cars = (await mg.store<{ vehicles: Placed[] }>('chase')).vehicles;
    log(
      'auta',
      cars.map((row) => ({ name: row.name, x: row.x, y: row.y, wheels: row.wheels })),
    );
    van = cars.find((row) => /furgon/i.test(row.name))!;
    grid = queryOne<{ gridSizePx: number }>(
      'SELECT gridSizePx FROM Scene WHERE id = ?',
      sceneId,
    )!.gridSizePx;

    // Drużyna przyszła na start sceny (29.11) — MG zdejmuje ją i stawia Koleinę sam.
    await keepPartyOnScene(gm, sceneId, []);
    // Koleina pieszo na jezdni, za furgonem w jego pasie.
    const card = characterId(NOMAD.card);
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: NOMAD.card,
        characterId: card,
        ownerId: userIdOf(NOMAD.player),
        x: van.x - 6 * grid,
        y: van.y - grid / 2,
      }),
      'token:create',
    );
    await closeNotices(damian.page);
    await damian.page.addStyleTag({ content: '.dice-cup { animation: none !important; }' });
    // Etap 82: Koleina widzi Wektora i Kamienia w furgonie — starcie z zauważenia
    // czeka na MG, a przed jego decyzją gracz nie strzela. Spec jest o kole,
    // więc MG odwołuje starcie (jak „Odwołaj” na pasku).
    await expect
      .poll(() => queryOne('SELECT id FROM Combat WHERE sceneId = ?', sceneId))
      .toBeTruthy();
    dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('okno Celowania przy aucie ma „Koło”, a kubek −8 „Celowanie w koło”', async () => {
    const page = damian.page;
    await expect.poll(async () => (await vanOf(damian))?.wheels).toEqual({ shot: 0, total: 4 });
    // Kadr gracza został na starcie sceny, dokąd przyszła drużyna (29.11).
    await centreCamera(page, { x: van.x - 4 * grid, y: van.y });
    await clickOnMap(page, { x: van.x - 5.5 * grid, y: van.y });
    await page.waitForTimeout(300);
    await armFirstWeapon(page);
    // Tył furgonu, z dala od foteli.
    await clickOnMap(page, { x: van.x - 3.2 * grid, y: van.y });
    const menu = page.locator('.aim-menu');
    await expect(menu).toBeVisible();
    const labels = await menu
      .locator('button')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    log('przyciski okna', labels);
    expect(labels).toEqual(['Bez celowania', 'Słaby punkt pojazdu', 'Koło']);
    // 29.11: „Bez celowania” w furgon za szybami kuloodpornymi to szyba, nie kadłub.
    // Cel stoi tylko w dymku kubka (decyzja MG z 16.12).
    await expect(page.locator('.dice-cup')).toHaveAttribute(
      'title',
      /Furgon Militechu — przednia szyba/,
    );
    await shot('1-okno');
    await menu.getByRole('button', { name: 'Koło' }).click();
    await expect(menu.getByRole('button', { name: 'Koło' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    log('tytuł kubka', await page.locator('.dice-cup').getAttribute('title'));
    await shot('2-kolo-wybrane');
  });

  test('trafienie: koło przestrzelone, furgon zwalnia, karta na czacie', async () => {
    const page = damian.page;
    const before = (await vanOf(mg))!;
    log('furgon przed', { speed: before.speed, maxSpeed: before.maxSpeed });
    scriptDice([10, 10, 10, 5]);
    await shakeCup(page);
    await expect.poll(() => cupHoldsDamage(page), { timeout: 20_000 }).toBe(true);
    // Obrażenia 3k6 (3 + 3 + 3), potem Test Wektora (Prowadzenie 13 + 2 = 15, nie ponad PT 15) — oblany.
    scriptDice([3, 3, 3, 2]);
    await shakeCup(page);
    await expect.poll(async () => (await vanOf(mg))?.wheels?.shot, { timeout: 20_000 }).toBe(1);
    const after = (await vanOf(mg))!;
    log('furgon po', { speed: after.speed, maxSpeed: after.maxSpeed, wheels: after.wheels });
    expect(after.maxSpeed).toBe(before.maxSpeed - 10);
    expect(after.speed).toBe(Math.max(0, before.speed - 10));
    await page.waitForTimeout(1500);
    await shot('3-karta');
    const stats = JSON.parse(
      queryOne<{ system: string }>('SELECT system FROM Vehicle WHERE id = ?', van.vehicleId)!
        .system,
    ) as { wheelsShot?: number };
    expect(stats.wheelsShot).toBe(1);
    log('błędy konsoli gracza', damian.unexpectedErrors());
  });

  test('menu auta mówi o przestrzelonych kołach', async () => {
    const page = damian.page;
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await clickOnMap(page, { x: van.x - 3.2 * grid, y: van.y }, 'right');
    const state = page.getByText(/Przestrzelone koła: 1 z 4/);
    await expect(state).toBeVisible();
    await shot('4-menu-auta');
  });
});
