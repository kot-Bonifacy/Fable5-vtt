import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { query, sceneByName, seat, startFromPoT6 } from '../../fixtures/regresja.ts';

/**
 * Osłony pod kursorem (10.12.2026, zlecenie MG: stale widoczne prostokąty psuły
 * wygląd sceny i imersję). Gracz widzi osłonę, póki kursor nad nią stoi, a po
 * zejściu jeszcze ~5 s; MG — zawsze. Marek gra w Firefoksie, MG w Chromium.
 * „Knajpa” z po-T6 ma osłonę z walki T4a.
 */

const SCREENSHOTS = process.env.E2E_SHOTS_DIR;

test.describe.serial('T8c osłony gracza pod kursorem', () => {
  let mg: Actor;
  let marek: Actor;

  test.beforeAll(async () => {
    await startFromPoT6(DEAD_GATEWAY);
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('gracz widzi osłonę pod kursorem i ~5 s po zejściu, MG zawsze', async ({ cast }) => {
    const table = await seat(cast, ['Marek']);
    mg = table.mg;
    marek = table.players[0]!;
    const knajpa = sceneByName('Knajpa').id;
    const covers = query<{ x: number; y: number; width: number; height: number }>(
      'SELECT x, y, width, height FROM Cover WHERE sceneId = ? AND hidden = 0 ORDER BY id',
      knajpa,
    );
    expect(covers.length).toBeGreaterThan(0);
    const cover = covers[0]!;
    const shown = (actor: Actor) =>
      actor.page.evaluate(() => window.__vttE2E?.counts().pixi?.coversShown ?? -1);

    await expect.poll(() => shown(mg)).toBe(covers.length);
    await expect
      .poll(async () => (await marek.store<{ covers: unknown[] }>('cover'))?.covers.length)
      .toBe(covers.length);
    expect(await shown(marek)).toBe(0);
    if (SCREENSHOTS) await marek.page.screenshot({ path: `${SCREENSHOTS}/1-bez-kursora.png` });

    const centre = { x: cover.x + cover.width / 2, y: cover.y + cover.height / 2 };
    const over = await worldToClient(marek.page, centre);
    await marek.page.mouse.move(over.x, over.y);
    await expect.poll(() => shown(marek)).toBe(1);
    // Kursor stoi dłużej niż 5 s — osłona dalej widoczna.
    await marek.page.waitForTimeout(6_000);
    expect(await shown(marek)).toBe(1);
    if (SCREENSHOTS) await marek.page.screenshot({ path: `${SCREENSHOTS}/2-pod-kursorem.png` });

    // Zejście: jeszcze ~5 s widać, potem gaśnie.
    const away = await worldToClient(marek.page, {
      x: cover.x + cover.width + 120,
      y: cover.y + cover.height + 120,
    });
    await marek.page.mouse.move(away.x, away.y);
    await marek.page.waitForTimeout(3_000);
    expect(await shown(marek)).toBe(1);
    await expect.poll(() => shown(marek), { timeout: 10_000 }).toBe(0);
    if (SCREENSHOTS) await marek.page.screenshot({ path: `${SCREENSHOTS}/3-po-zejsciu.png` });
    // MG przez cały czas widział wszystkie.
    expect(await shown(mg)).toBe(covers.length);
  });
});
