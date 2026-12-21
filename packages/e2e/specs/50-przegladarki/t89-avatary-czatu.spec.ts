import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { queryOne, sceneByName, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { say } from '../../fixtures/table.ts';

/**
 * Avatary na czacie (etap 89): wiersz podpisany figurą nosi jej obrazek, a gracz,
 * który figury nie ma na mapie, sylwetkę. Marek gra w Firefoksie, MG w Chromium.
 */

const SCREENSHOTS = process.env.E2E_SHOTS_DIR;

test.describe.serial('T89 avatary na czacie', () => {
  let mg: Actor;
  let marek: Actor;

  test.beforeAll(async () => {
    await startFromPoT6(DEAD_GATEWAY);
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('gracz, NPC i rzut mają avatar figury; ukryty NPC to sylwetka', async ({ cast }) => {
    const table = await seat(cast, ['Marek']);
    mg = table.mg;
    marek = table.players[0]!;
    const sceneId = sceneByName('Knajpa').id;
    const socket = await mg.socket();
    const make = async (name: string, hidden: boolean, extra: Record<string, unknown>) => {
      const ack = await emitAck<{ id: string }>(socket, 'token:create', {
        sceneId,
        name,
        x: 200,
        y: 200,
        hidden,
        ...extra,
      });
      expect(ack).toMatchObject({ ok: true });
    };
    await make('Widmo', true, { imageUrl: null });
    const line = (actor: Actor, text: string) =>
      actor.page.locator('.chat-message', { hasText: text }).last();

    await say(marek, 'Avatar Marka');
    for (const actor of [mg, marek]) {
      await expect(line(actor, 'Avatar Marka').locator('.chat-portrait')).toBeVisible();
    }

    await say(mg, '/jako Widmo Nie widzisz mnie');
    await expect(line(marek, 'Nie widzisz mnie').locator('[data-concealed]')).toBeVisible();
    await expect(line(mg, 'Nie widzisz mnie').locator('.chat-portrait')).toHaveAttribute(
      'data-initial',
      'W',
    );
    await expect(line(marek, 'Nie widzisz mnie').locator('.chat-message-author')).toHaveText(
      'Widmo',
    );

    await say(mg, 'Głos MG bez avatara');
    await expect(line(marek, 'Głos MG bez avatara')).toBeVisible();
    await expect(line(marek, 'Głos MG bez avatara').locator('.chat-portrait')).toHaveCount(0);

    // Rzut z karty gracza (ręką MG — Test gracza czeka na PT): avatar w nagłówku karty.
    const sheet = queryOne<{ id: string }>(
      `SELECT c.id FROM Character c JOIN User u ON u.id = c.ownerId
        WHERE u.name = 'Marek' ORDER BY c.createdAt LIMIT 1`,
    )!;
    const roll = await emitAck(socket, 'character:roll', {
      characterId: sheet.id,
      request: { kind: 'skill', skillId: 'perception' },
      visibility: 'public',
    });
    expect(roll, JSON.stringify(roll)).toMatchObject({ ok: true });
    for (const actor of [mg, marek]) {
      const card = actor.page.locator('.chat-roll', { hasText: 'Percepcja' }).last();
      await expect(card.locator('.chat-message-meta .chat-portrait')).toBeVisible();
    }

    if (SCREENSHOTS) {
      for (const [name, actor] of [
        ['mg-chromium', mg],
        ['marek-firefox', marek],
      ] as const) {
        await actor.page.waitForTimeout(3_500);
        await actor.page.locator('.chat-panel').screenshot({ path: `${SCREENSHOTS}/${name}.png` });
      }
    }
  });
});
