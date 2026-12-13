import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { characterId, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6, viewedScene } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { clickOnMap } from '../../fixtures/scene.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';

/**
 * Noktowizor broni w ręku (zlecenie MG z 29.11.2026) na wzorcu „Fabryka dronów”.
 *
 * Iskra (Ola, Firefox) nie ma cyberoka — trzyma Gunmart Midnight Defender
 * z wbudowanym celownikiem noktowizyjnym. Stoi za dolną bramą, a MG stawia
 * Szerszenia 16 m przed nią (w zasięgu noktowizji). W lewej belce, pod
 * PANCERZ · RUCH · EMP, stoi rządek ikon „Wzrok” (29.11.2026, MG): zwykłe
 * widzenie — Szerszenia nie widać, noktowizja — widać. Termowizji ten celownik
 * od etapu 85 nie daje. Iskra zakłada z karty gogle termowizyjne i dopiero wtedy
 * ma trzecią ikonę: Szerszeń znika z mapy, a zostaje jego plama ciepła; ikona
 * zwykłego wzroku wraca do początku, a zdjęte gogle zabierają termowizję.
 * Za darmo, także poza walką.
 */

const SCENE = 'Fabryka dronów';
const GRID = 30.166667;
const at = (col: number, row: number) => ({ x: (col - 0.5) * GRID, y: (row - 0.5) * GRID });
const ISKRA_AT = at(22, 32.4);
const HORNET_AT = at(22, 24.4);

const DEFENDER = {
  id: 'w-defender-75',
  name: 'Gunmart Midnight Defender',
  damage: '3k6',
  ammoCurrent: 8,
  ammoMax: 8,
  ammoType: 'Pistoletowa',
  rof: '2',
  notes: '',
  compendiumId: 'weapon.gunmart-midnight-defender',
};

const GOGGLES = {
  id: 'g-termo-85',
  name: 'Gogle termowizyjne',
  notes: '',
  qty: 1,
  compendiumId: 'gear.gogle-termowizyjne',
};

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

test.describe.serial('t75 noktowizor broni w ręku @szybkie', () => {
  let mg: Actor;
  let ola: Actor;
  let sceneId = '';
  let hornet = '';

  const seesToken = async (actor: Actor, id: string) =>
    actor.page.evaluate(
      (key) =>
        Boolean(
          (
            window.__vttE2E?.stores.token?.getState() as
              { tokens: Record<string, unknown> } | undefined
          )?.tokens[key],
        ),
      id,
    );
  const sight = (actor: Actor, mode: 'normal' | 'night' | 'thermal') =>
    actor.page.locator(`.hud-rail [data-testid="hud-sight"] [data-mode="${mode}"]`);
  const current = (actor: Actor) =>
    actor.page.locator('.hud-rail [data-testid="hud-sight"] [aria-checked="true"]');

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const seated = await seat(cast, ['Ola']);
    mg = seated.mg;
    [ola] = seated.players as [Actor];
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('Iskra z Midnight Defenderem w rękach wchodzi do ciemnej hali', async () => {
    const gm = await mg.socket();
    const iskra = characterId('Iskra');
    const row = queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', iskra)!;
    const card = JSON.parse(row.data) as { weapons?: { id: string }[]; gear?: { id: string }[] };
    const weapons = card.weapons ?? [];
    // Broń na początek listy: karta, której nikt nie pytał, trzyma pierwszą.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: iskra,
        patch: {
          data: {
            weapons: [DEFENDER, ...weapons.filter((w) => w.id !== DEFENDER.id)],
            gear: [GOGGLES, ...(card.gear ?? [])],
          },
        },
      }),
      'character:update',
    );
    sceneId = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'fabryka-dronow' }),
      'scene:from-template',
    ).sceneId;
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        ...ISKRA_AT,
        ownerId: userId('Ola'),
        characterId: iskra,
      }),
      'token:create Iskra',
    );
    await emitAck(gm, 'scene:activate', { sceneId });
    await expect.poll(() => viewedScene(ola)).toBe(SCENE);

    hornet = queryOne<{ id: string }>(
      'SELECT id FROM Token WHERE sceneId = ? AND name = ?',
      sceneId,
      'Szerszeń patrolowy',
    )!.id;
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: hornet, ...HORNET_AT, final: true }),
      'token:move',
    );
    await ola.page.waitForTimeout(1000);
    expect(await seesToken(ola, hornet)).toBe(false);
  });

  test('w belce stoi rządek „Wzrok” w zwykłym widzeniu, a Szerszenia w ciemności nie widać', async () => {
    await clickOnMap(ola.page, { x: ISKRA_AT.x + GRID / 2, y: ISKRA_AT.y + GRID / 2 });
    for (const mode of ['normal', 'night'] as const) {
      await expect(sight(ola, mode), mode).toBeVisible();
    }
    // Etap 85: celownik noktowizyjny termowizji nie daje.
    await expect(sight(ola, 'thermal')).toHaveCount(0);
    await expect(current(ola)).toHaveAttribute('data-mode', 'normal');
    // Rządek ma własne miejsce — w „Akcjach” wzroku już nie ma.
    await expect(ola.page.locator('.hud-rail .hud-slot--vision')).toHaveCount(0);
  });

  test('gogle termowizyjne założone z karty dokładają termowizję', async () => {
    const sheet = await openSheet(ola, 'Iskra');
    await sheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    await sheet.getByRole('button', { name: 'Załóż', exact: true }).last().click();
    await expect(sheet.getByRole('button', { name: 'Zdejmij', exact: true }).last()).toBeVisible();
    const used = sheet.locator('.cp-loadout-gear tr', { hasText: GOGGLES.name });
    await expect(used).toContainText('Na oczach — termowizja');
    await used.scrollIntoViewIfNeeded();
    await ola.page.screenshot({ path: test.info().outputPath('gogle-na-oczach.png') });
    await closeSheet(ola.page);
    await expect(sight(ola, 'thermal')).toBeVisible();
    await ola.page.locator('.hud-rail').screenshot({
      path: test.info().outputPath('belka-z-goglami.png'),
    });
  });

  test('noktowizja pokazuje Szerszenia, termowizja jego plamę, a ikona zwykłego wzroku wraca', async () => {
    await sight(ola, 'night').click();
    await expect.poll(() => seesToken(ola, hornet)).toBe(true);
    await expect(current(ola)).toHaveAttribute('data-mode', 'night');
    const nightOf = async (actor: Actor) =>
      Boolean((await actor.store<{ mask: { night?: unknown } | null }>('light'))?.mask?.night);
    expect(await nightOf(ola)).toBe(true);
    await ola.page.locator('.hud-rail').screenshot({
      path: test.info().outputPath('noktowizor-wlaczony.png'),
    });

    // Gogle na oczach: Szerszenia nie widać, jest jego plama ciepła.
    const blipCount = async (actor: Actor) =>
      ((await actor.store<{ blips: unknown[] } | null>('thermal'))?.blips ?? []).length;
    await sight(ola, 'thermal').click();
    await expect(current(ola)).toHaveAttribute('data-mode', 'thermal');
    await expect.poll(() => seesToken(ola, hornet)).toBe(false);
    await expect.poll(() => blipCount(ola), { message: 'plama Szerszenia' }).toBeGreaterThan(0);
    expect(await nightOf(ola)).toBe(false);

    // Prosto z termowizji do zwykłego — jednym klikiem, bez kręcenia w kółko.
    await sight(ola, 'normal').click();
    await expect.poll(() => blipCount(ola)).toBe(0);
    await expect.poll(() => seesToken(ola, hornet)).toBe(false);
    await expect(current(ola)).toHaveAttribute('data-mode', 'normal');

    // 01.12.2026: po wyłączeniu na mapie nie zostaje nic z żadnego trybu —
    // ani obwódki ciepła, ani zielone kratki noktowizji.
    const pixi = async () =>
      ola.page.evaluate(() => window.__vttE2E?.counts().pixi ?? null) as Promise<Record<
        string,
        number
      > | null>;
    const cleared = { thermalRings: 0, unlitNightCells: 0 };
    await expect.poll(pixi).toMatchObject(cleared);
    await sight(ola, 'night').click();
    await expect.poll(async () => (await pixi())?.unlitNightCells ?? 0).toBeGreaterThan(0);
    await sight(ola, 'normal').click();
    await expect(current(ola)).toHaveAttribute('data-mode', 'normal');
    await expect.poll(pixi).toMatchObject(cleared);
  });

  test('zdjęte gogle zabierają termowizję, a wzrok wraca do zwykłego', async () => {
    await sight(ola, 'thermal').click();
    await expect(current(ola)).toHaveAttribute('data-mode', 'thermal');
    const sheet = await openSheet(ola, 'Iskra');
    await sheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const used = sheet.locator('.cp-loadout-gear tr', { hasText: GOGGLES.name });
    await used.getByRole('button', { name: 'Zdejmij', exact: true }).click();
    await expect(used).toHaveCount(0);
    await closeSheet(ola.page);
    await expect(sight(ola, 'thermal')).toHaveCount(0);
    await expect(current(ola)).toHaveAttribute('data-mode', 'normal');
  });
});
