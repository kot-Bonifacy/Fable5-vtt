import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { characterId, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6, viewedScene } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { Sniffer } from '../../fixtures/sniffer.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { clickOnMap } from '../../fixtures/scene.ts';

/**
 * Etap 75 „Noktowizja i termowizja na mapie” na wzorcu „Fabryka dronów”.
 *
 * Iskra (Ola) dostaje cyberoko „Widzenie w ciemności/podczerwieni/UV”, Kowal
 * (Marek) — nie. Oboje stoją tuż za dolną bramą, w pasie między kontenerami
 * a taśmociągiem (x ≈ 22 kratki), który biegnie prosto do lądowisk. MG stawia
 * w tym pasie Szerszenia 16 m przed Iskrą, a dalej — 36 m — na zmianę zimną
 * „Sowę” i gołą (ciepłą) figurę.
 *
 * Sprawdza decyzje MG z 29.11: tryb wybiera rządek ikon „Wzrok” w lewej belce
 * (domyślnie zwykłe widzenie), noktowizja 20 m, termowizja jako sygnatury bez
 * nazwy — tryby rozłączne — i oba obrazy **wyłącznie** u posiadacza — także przy
 * „Gracze dzielą się widokiem”, także w ramkach gniazda kolegi. Na koniec
 * „Stoisz w świetle” (75d): lampa nad Iskrą zapala jej obwódkę, a Marek
 * dostaje światło tylko pod Kowalem.
 */

const SCENE = 'Fabryka dronów';
const GRID = 30.166667;
/** Lewy górny róg figury 1 × 1, której środek leży w kratce (col, row). */
const at = (col: number, row: number) => ({ x: (col - 0.5) * GRID, y: (row - 0.5) * GRID });
const ISKRA_AT = at(22, 32.4);
const KOWAL_AT = at(24, 32.4);
/** 8 kratek (16 m) przed Iskrą — w zasięgu noktowizji. */
const HORNET_AT = at(22, 24.4);
/** 18 kratek (36 m) przed Iskrą — tylko termowizja. */
const FAR_AT = at(22, 14.4);
const FAR_BESIDE_AT = at(22, 12.4);

const CHROME = {
  id: 'cw-eyes-75',
  name: 'Widzenie w ciemności/podczerwieni/UV',
  notes: '',
  compendiumId: 'cyberware.widzenie-w-ciemnosci-podczerwieni-uv',
};

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}

test.describe.serial('t75 noktowizja i termowizja na mapie @szybkie', () => {
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;
  let sniff: Sniffer;
  let sceneId = '';
  let iskraToken = '';
  let kowalToken = '';

  const tokenId = (name: string) =>
    queryOne<{ id: string }>('SELECT id FROM Token WHERE sceneId = ? AND name = ?', sceneId, name)!
      .id;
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
  const blipCount = async (actor: Actor) =>
    ((await actor.store<{ blips: unknown[] } | null>('thermal'))?.blips ?? []).length;
  const standing = async (actor: Actor) =>
    actor.page.evaluate(() => {
      const state = window.__vttE2E?.stores.light?.getState() as
        { standing: ReadonlyMap<string, number> } | undefined;
      return Object.fromEntries(state?.standing ?? []);
    });
  const move = async (id: string, to: { x: number; y: number }) =>
    dataOf(
      await emitAck(await mg.socket(), 'token:move', { tokenId: id, ...to, final: true }),
      'token:move',
    );

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const seated = await seat(cast, ['Marek', 'Ola']);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
    // Podsłuch ramek Marka od świeżego gniazda — przeładowanie otwiera nowe.
    sniff = new Sniffer(marek.page);
    await marek.page.reload();
    await expect.poll(() => viewedScene(marek)).toBe('Knajpa');
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('Iskra z cyberokiem i Kowal bez wchodzą do ciemnej hali', async () => {
    const gm = await mg.socket();
    const iskra = characterId('Iskra');
    const row = queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', iskra)!;
    const cyberware = (JSON.parse(row.data) as { cyberware?: { id: string }[] }).cyberware ?? [];
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: iskra,
        patch: { data: { cyberware: [...cyberware.filter((c) => c.id !== CHROME.id), CHROME] } },
      }),
      'character:update',
    );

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
        characterId: iskra,
      }),
      'token:create Iskra',
    ).id;
    kowalToken = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Kowal',
        ...KOWAL_AT,
        ownerId: userId('Marek'),
        characterId: characterId('Kowal'),
      }),
      'token:create Kowal',
    ).id;
    await emitAck(gm, 'scene:activate', { sceneId });
    for (const actor of [marek, ola]) {
      await expect.poll(() => viewedScene(actor), { message: actor.name }).toBe(SCENE);
    }
    // Cyberoko startuje w zwykłym widzeniu (29.11, MG) — Ola wybiera ikoną rządka.
    await clickOnMap(ola.page, { x: ISKRA_AT.x + GRID / 2, y: ISKRA_AT.y + GRID / 2 });
    await expect(sight(ola, 'normal')).toHaveAttribute('aria-checked', 'true');
    await sight(ola, 'night').click();
    await expect(sight(ola, 'night')).toHaveAttribute('aria-checked', 'true');
    await expect(sight(ola, 'normal')).toHaveAttribute('aria-checked', 'false');
    // Znaczek gogli: zmysły jadą tylko właścicielce figury.
    await expect
      .poll(async () =>
        ola.page.evaluate(
          (key) =>
            (
              window.__vttE2E?.stores.token?.getState() as {
                tokens: Record<string, { senses?: { night: boolean } | null }>;
              }
            ).tokens[key]?.senses?.night,
          iskraToken,
        ),
      )
      .toBe(true);
  });

  test('Iskra widzi Szerszenia 16 m przed sobą, Kowal obok — nie', async () => {
    const hornet = tokenId('Szerszeń patrolowy');
    await move(hornet, HORNET_AT);
    await expect.poll(() => seesToken(ola, hornet), { message: 'Ola' }).toBe(true);
    await ola.page.waitForTimeout(1000);
    expect(await seesToken(marek, hornet)).toBe(false);
    // Kratki noktowizji w masce światła — tylko u Oli.
    const nightOf = async (actor: Actor) =>
      Boolean((await actor.store<{ mask: { night?: unknown } | null }>('light'))?.mask?.night);
    expect(await nightOf(ola)).toBe(true);
    expect(await nightOf(marek)).toBe(false);
  });

  test('w termowizji Iskra ma sygnatury ciepła, a zimna „Sowa” żadnej nie daje', async () => {
    // Ikona termowizji: bez kratek noktowizji, Szerszeń staje się plamą.
    await sight(ola, 'thermal').click();
    await expect(sight(ola, 'thermal')).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => seesToken(ola, tokenId('Szerszeń patrolowy'))).toBe(false);
    expect(
      Boolean((await ola.store<{ mask: { night?: unknown } | null }>('light'))?.mask?.night),
    ).toBe(false);
    await ola.page.locator('.hud-rail').screenshot({
      path: test.info().outputPath('wzrok-termowizja.png'),
    });
    // Ile sygnatur Iskra ma już stąd (drony na końcu hali) — liczy się przyrost.
    await ola.page.waitForTimeout(1000);
    const before = await blipCount(ola);

    await move(tokenId('Prototyp „Sowa”'), FAR_AT);
    await ola.page.waitForTimeout(1500);
    expect(await blipCount(ola)).toBe(before);

    // Ciepła figura w tym samym pasie — jedna sygnatura więcej, bez nazwy.
    const warm = dataOf<{ id: string }>(
      await emitAck(await mg.socket(), 'token:create', {
        sceneId,
        name: 'Strażnik nocny 75',
        ...FAR_BESIDE_AT,
        disposition: 'neutral',
      }),
      'token:create Strażnik',
    ).id;
    await expect.poll(() => blipCount(ola), { message: 'sygnatura Strażnika' }).toBe(before + 1);
    expect(await seesToken(ola, warm)).toBe(false);
    const blips = JSON.stringify(await ola.store('thermal'));
    expect(blips).not.toContain(warm);
    expect(blips).not.toContain('Strażnik');
    expect(await blipCount(marek)).toBe(0);
    // Pasek wykrytych przy prawej krawędzi mapy — tylko u posiadaczki.
    await expect(ola.page.locator('.detected-bar')).toBeVisible();
    await expect(marek.page.locator('.detected-bar')).toHaveCount(0);
  });

  test('01.12.2026: zwykły wzrok gasi obwódki ciepła, pierścień i zieleń noktowizji', async () => {
    const pixi = async () =>
      ola.page.evaluate(() => window.__vttE2E?.counts().pixi ?? null) as Promise<Record<
        string,
        number
      > | null>;
    const greenShare = async () => {
      // Zrzut, nie odczyt WebGL — płótno Pixi nie trzyma bufora po klatce.
      const png = (await ola.page.locator('canvas').first().screenshot()).toString('base64');
      return ola.page.evaluate(async (base64) => {
        const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d')!;
        context.drawImage(bitmap, 0, 0);
        const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
        let green = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 1]! > data[i]! + 30 && data[i + 1]! > data[i + 2]! + 10) green++;
        }
        return green / (data.length / 4);
      }, png);
    };
    // Obcy w świetle lampy tuż przed Iskrą: widziany wprost, więc w termowizji
    // dostaje obwódkę ciepła (drużyna jej nie ma).
    const stranger = at(22, 30.4);
    const strangerId = dataOf<{ id: string }>(
      await emitAck(await mg.socket(), 'token:create', {
        sceneId,
        name: 'Przechodzień 75',
        ...stranger,
        disposition: 'neutral',
      }),
      'token:create Przechodzień',
    ).id;
    const lamp = dataOf<{ id: number }>(
      await emitAck(await mg.socket(), 'light:create', {
        sceneId,
        x: stranger.x + GRID / 2,
        y: stranger.y + GRID / 2,
        brightM: 3,
        dimM: 6,
      }),
      'light:create',
    );
    await expect.poll(async () => (await pixi())?.thermalRings ?? 0).toBeGreaterThan(0);
    await ola.page.screenshot({ path: test.info().outputPath('1-termowizja.png') });
    await sight(ola, 'normal').click();
    await expect(sight(ola, 'normal')).toHaveAttribute('aria-checked', 'true');
    await ola.page.waitForTimeout(1000);
    await ola.page.screenshot({ path: test.info().outputPath('2-zwykle-po-termowizji.png') });
    expect(await pixi()).toMatchObject({ thermalRings: 0, nightRange: 0, unlitNightCells: 0 });
    dataOf(await emitAck(await mg.socket(), 'light:delete', { lightId: lamp.id }), 'light:delete');
    dataOf(
      await emitAck(await mg.socket(), 'token:delete', { tokenId: strangerId }),
      'token:delete',
    );
    await ola.page.waitForTimeout(500);
    const base = await greenShare();

    await sight(ola, 'night').click();
    await expect.poll(async () => (await pixi())?.unlitNightCells ?? 0).toBeGreaterThan(0);
    await ola.page.waitForTimeout(500);
    const lit = await greenShare();
    await ola.page.screenshot({ path: test.info().outputPath('3-noktowizja.png') });

    await sight(ola, 'normal').click();
    await expect(sight(ola, 'normal')).toHaveAttribute('aria-checked', 'true');
    await ola.page.waitForTimeout(1000);
    const after = await greenShare();
    await ola.page.screenshot({ path: test.info().outputPath('4-zwykle-po-noktowizji.png') });
    expect(await pixi()).toMatchObject({ thermalRings: 0, nightRange: 0, unlitNightCells: 0 });
    expect(after).toBeLessThan(base + (lit - base) / 4);

    await sight(ola, 'thermal').click();
    await expect(sight(ola, 'thermal')).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => blipCount(ola)).toBeGreaterThan(0);
  });

  test('przy „Gracze dzielą się widokiem” Kowal dalej nie widzi ani Szerszenia, ani sygnatur', async () => {
    const gm = await mg.socket();
    dataOf(await emitAck(gm, 'scene:party-sight', { sceneId, partySight: true }), 'party-sight');
    // Wspólny widok działa: Kowal patrzy też oczami Iskry (jej figurę ma).
    await expect.poll(() => seesToken(marek, iskraToken)).toBe(true);
    await marek.page.waitForTimeout(1500);
    expect(await seesToken(marek, tokenId('Szerszeń patrolowy'))).toBe(false);
    expect(await blipCount(marek)).toBe(0);
    expect(await blipCount(ola)).toBeGreaterThan(0);
    dataOf(await emitAck(gm, 'scene:party-sight', { sceneId, partySight: false }), 'party-sight');
  });

  test('„Stoisz w świetle”: lampa nad Iskrą zapala jej obwódkę, Marek wie tylko o Kowalu', async () => {
    await expect.poll(() => standing(ola)).toEqual({ [iskraToken]: 0 });
    const lamp = dataOf<{ id: number }>(
      await emitAck(await mg.socket(), 'light:create', {
        sceneId,
        x: ISKRA_AT.x + GRID / 2,
        y: ISKRA_AT.y - GRID / 2,
        brightM: 3,
        dimM: 8,
      }),
      'light:create',
    );
    await expect.poll(() => standing(ola)).toEqual({ [iskraToken]: 2 });
    // Kowal 4 m od Iskry, ~4,1 m od lampy — w półmroku.
    await expect.poll(() => standing(marek)).toEqual({ [kowalToken]: 1 });
    dataOf(await emitAck(await mg.socket(), 'light:delete', { lightId: lamp.id }), 'light:delete');
    await expect.poll(() => standing(ola)).toEqual({ [iskraToken]: 0 });
  });

  test('nic z noktowizji ani termowizji nie przeszło przez gniazdo Marka', async () => {
    const leaks = await sniff.found([
      'thermal:sync',
      '"blips":[{',
      '"night":true',
      `"tokenId":"${iskraToken}","level"`,
    ]);
    expect(leaks).toEqual([]);
    // Kontrola podsłuchu: własne światło Marka pod Kowalem przeszło tą samą drogą.
    expect(await sniff.found([`"tokenId":"${kowalToken}","level"`])).toHaveLength(1);
    expect(marek.unexpectedErrors()).toEqual([]);
    expect(ola.unexpectedErrors()).toEqual([]);
  });
});
