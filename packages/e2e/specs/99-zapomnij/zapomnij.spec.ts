import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { characterId, userId } from '../../fixtures/nocna-zmiana.ts';
import { query, queryOne, seat, startFromPoT6, viewedScene } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap, walkOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';

/** Tymczasowe oględziny przycisku „Zapomnij” (Widoczność) na wzorcu „Fabryka dronów”. */

const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/1d92bd34-6965-4075-90f9-c5e666706452/scratchpad/';
const SCENE = 'Fabryka dronów';
const GRID = 30.166667;
/** Punkt w hali tuż za bramą (nie spawn wzorca — ten stoi przed bramą). */
const SPAWN = { x: 24 * GRID, y: 32.42 * GRID };

type Mask = { cell: number; cols: number; rows: number; runs: number[] } | null;
type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

function explored(runs: number[]): number {
  let count = 0;
  runs.forEach((run, i) => {
    if (i % 2 === 1) count += run;
  });
  return count;
}
const fromRow = (data: string) => explored(data ? data.split(',').map(Number) : []);

const partyRow = (sceneId: string) =>
  queryOne<{ data: string }>('SELECT data FROM SceneExploration WHERE sceneId = ?', sceneId);
const playerRows = (sceneId: string) =>
  query<{ userId: string; data: string }>(
    'SELECT userId, data FROM PlayerExploration WHERE sceneId = ?',
    sceneId,
  );

test.describe.serial('oględziny „Zapomnij” (tymczasowe)', () => {
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;
  let sceneId = '';
  const log: string[] = [];

  const maskOf = async (actor: Actor) =>
    (await actor.store<{ mask: Mask }>('exploration'))?.mask ?? null;
  const exploredOf = async (actor: Actor) => {
    const mask = await maskOf(actor);
    return mask ? explored(mask.runs) : -1;
  };
  const shot = (actor: Actor, name: string) =>
    actor.page.screenshot({ path: `${SHOTS}zap-${name}.png` });
  const kowalAt = () =>
    queryOne<{ x: number; y: number }>(
      'SELECT x, y FROM Token WHERE sceneId = ? AND name = ?',
      sceneId,
      'Kowal',
    )!;

  async function forgetFromUi(): Promise<void> {
    const page = mg.page;
    await page.getByRole('button', { name: 'Sceny', exact: true }).click();
    const editor = page.locator('.scene-editor');
    if (!(await editor.isVisible())) {
      await page
        .locator('.scene-row')
        .filter({ has: page.locator('.scene-row-name', { hasText: new RegExp(`^${SCENE}$`) }) })
        .getByRole('button', { name: 'Edytuj' })
        .click();
    }
    await expect(editor).toBeVisible();
    await editor.getByRole('tab', { name: 'Widoczność' }).click();
    const button = editor.getByRole('button', { name: 'Zapomnij' });
    await expect(button).toBeEnabled();
    await button.scrollIntoViewIfNeeded();
    await mg.page.screenshot({ path: `${SHOTS}zap-mg-okno.png` });
    await button.click();
  }

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const seated = await seat(cast, ['Marek', 'Ola']);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
  });

  test.afterAll(async ({ cast }) => {
    console.log(log.join('\n'));
    await cast.closeAll();
  });

  test('pamięć osobna (bez wspólnego widoku)', async () => {
    test.setTimeout(5 * 60_000);
    const gm = await mg.socket();
    const created = (await emitAck(gm, 'scene:from-template', {
      templateId: 'fabryka-dronow',
    })) as Ack<{ sceneId: string }>;
    if (!created.ok) throw new Error(JSON.stringify(created));
    sceneId = created.data.sceneId;
    for (const [name, player, dx] of [
      ['Kowal', 'Marek', 0],
      ['Iskra', 'Ola', -2 * GRID],
    ] as const) {
      const ack = (await emitAck(gm, 'token:create', {
        sceneId,
        name,
        x: SPAWN.x + dx - GRID / 2,
        y: SPAWN.y - GRID / 2,
        ownerId: userId(player),
        characterId: characterId(name),
      })) as Ack<unknown>;
      if (!ack.ok) throw new Error(JSON.stringify(ack));
    }
    await emitAck(gm, 'scene:activate', { sceneId });
    for (const actor of [marek, ola]) {
      await expect.poll(() => viewedScene(actor), { message: actor.name }).toBe(SCENE);
    }
    const scene = queryOne<{ partySight: number; explore: number; visibility: string }>(
      'SELECT partySight, explore, visibility FROM Scene WHERE id = ?',
      sceneId,
    )!;
    log.push(`scena: ${JSON.stringify(scene)}`);

    // Marek idzie kawałek w górę hali — za nim zostaje zapamiętany plan.
    await centreCamera(marek.page, SPAWN);
    await marek.page.waitForTimeout(2000);
    log.push(
      `na starcie (bez ruchu): marek=${await exploredOf(marek)} ola=${await exploredOf(ola)}`,
    );
    const start = kowalAt();
    for (const step of [
      { x: SPAWN.x, y: SPAWN.y - 3 * GRID },
      { x: SPAWN.x - 3 * GRID, y: SPAWN.y - 3 * GRID },
      { x: SPAWN.x - 6 * GRID, y: SPAWN.y - 4 * GRID },
    ]) {
      const here = { x: kowalAt().x + GRID / 2, y: kowalAt().y + GRID / 2 };
      await centreCamera(marek.page, here);
      await clickOnMap(marek.page, here);
      await walkOnMap(marek.page, step);
      await marek.page.waitForTimeout(2500);
    }
    log.push(`Kowal: ${JSON.stringify(start)} -> ${JSON.stringify(kowalAt())}`);
    await marek.page.waitForTimeout(1500);

    const before = {
      marek: await exploredOf(marek),
      ola: await exploredOf(ola),
      dbParty: fromRow(partyRow(sceneId)?.data ?? ''),
      dbPlayers: playerRows(sceneId).map((r) => fromRow(r.data)),
    };
    log.push(`PRZED: ${JSON.stringify(before)}`);
    expect(before.marek).toBeGreaterThan(0);
    await centreCamera(marek.page, kowalAt());
    await shot(marek, 'marek-1-przed');

    await forgetFromUi();
    await expect.poll(() => exploredOf(marek), { timeout: 5000 }).toBe(0);
    await expect.poll(() => exploredOf(ola), { timeout: 5000 }).toBe(0);
    await marek.page.waitForTimeout(2500); // dłużej niż odroczony zapis (1 s)
    const after = {
      marek: await exploredOf(marek),
      ola: await exploredOf(ola),
      dbParty: fromRow(partyRow(sceneId)?.data ?? ''),
      dbPlayers: playerRows(sceneId).map((r) => fromRow(r.data)),
    };
    log.push(`PO: ${JSON.stringify(after)}`);
    await shot(marek, 'marek-2-po');
    expect(after.dbParty).toBe(0);
    expect(after.dbPlayers.every((n) => n === 0)).toBe(true);

    // Odświeżenie karty — pamięć nie wraca z serwera.
    await marek.page.reload();
    await expect.poll(() => viewedScene(marek)).toBe(SCENE);
    await marek.page.waitForTimeout(2000);
    log.push(`PO ODŚWIEŻENIU: marek=${await exploredOf(marek)}`);
    expect(await exploredOf(marek)).toBe(0);

    // Nowy krok — pamięć rośnie od nowa, ale tylko o to, co widać teraz.
    const kowalId = queryOne<{ id: string }>(
      'SELECT id FROM Token WHERE sceneId = ? AND name = ?',
      sceneId,
      'Kowal',
    )!.id;
    const moved = await emitAck(await mg.socket(), 'token:move', {
      tokenId: kowalId,
      x: SPAWN.x - GRID / 2,
      y: SPAWN.y - 3 * GRID - GRID / 2,
    });
    log.push(`ruch MG: ${JSON.stringify(moved).slice(0, 120)}`);
    await marek.page.waitForTimeout(3000);
    const regrown = {
      marek: await exploredOf(marek),
      ola: await exploredOf(ola),
      dbPlayers: playerRows(sceneId).map((r) => fromRow(r.data)),
    };
    log.push(
      `PO NOWYM KROKU (Kowal ${JSON.stringify(kowalAt())}): ${JSON.stringify(regrown)} (przed: ${before.marek})`,
    );
    expect(regrown.marek).toBeGreaterThan(0);
    expect(regrown.marek).toBeLessThan(before.marek);
    await centreCamera(marek.page, kowalAt());
    await shot(marek, 'marek-3-nowy-krok');
  });

  test('pamięć wspólna (wspólny widok)', async () => {
    test.setTimeout(3 * 60_000);
    const gm = await mg.socket();
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: true });
    await expect.poll(() => exploredOf(ola), { timeout: 5000 }).toBeGreaterThan(0);
    const before = { marek: await exploredOf(marek), ola: await exploredOf(ola) };
    log.push(`WSPÓLNY PRZED: ${JSON.stringify(before)}`);
    await forgetFromUi();
    await expect.poll(() => exploredOf(marek), { timeout: 5000 }).toBe(0);
    await expect.poll(() => exploredOf(ola), { timeout: 5000 }).toBe(0);
    await mg.page.waitForTimeout(2500);
    const after = {
      marek: await exploredOf(marek),
      ola: await exploredOf(ola),
      dbParty: fromRow(partyRow(sceneId)?.data ?? ''),
      dbPlayers: playerRows(sceneId).map((r) => fromRow(r.data)),
    };
    log.push(`WSPÓLNY PO: ${JSON.stringify(after)}`);
    expect(after.dbParty).toBe(0);

    // Wyłączona pamięć mapy — guzik dalej działa, bo od 14.11 czyści też Sieć sceny.
    await emitAck(gm, 'scene:explore', { sceneId, explore: false });
    await expect(
      mg.page.locator('.scene-editor').getByRole('checkbox', { name: 'Pamięć eksploracji' }),
    ).not.toBeChecked();
    await expect(
      mg.page.locator('.scene-editor').getByRole('button', { name: 'Zapomnij' }),
    ).toBeEnabled();
    await emitAck(gm, 'scene:explore', { sceneId, explore: true });
    log.push(
      `błędy konsoli: MG ${JSON.stringify(mg.unexpectedErrors())}, Marek ${JSON.stringify(marek.unexpectedErrors())}`,
    );
  });
});
