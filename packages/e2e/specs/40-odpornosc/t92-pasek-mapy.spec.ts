import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import { catchPixiApps, setCamera } from '../../fixtures/drzewo-mapy.ts';
import { apiGm, cookieHeader, invite, userId } from '../../fixtures/nocna-zmiana.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { dropTool as putAway, pickTool } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { restoreCheckpoint, startInstance } from '../../instance/instance.ts';

/**
 * Etap 92g: pasek narzędzi i klawisze mapy. `t92-drzewo-mapy` pilnuje rysunku,
 * `t92-gesty-mapy` myszy, a ten plik — tego, co stoi w pasku po każdym kliknięciu
 * każdego ustawienia (cały DOM z wartościami pól), i skutku każdego klawisza:
 * narzędzie, zaznaczenie, karta, broń w ręku, zdarzenia wysłane na serwer.
 *
 *   E2E_PASEK=przed pnpm test:e2e t92-pasek     # na starym kodzie
 *   pnpm test:e2e t92-pasek                     # na nowym
 *
 * Bez zapisu „przed” test sam go robi. Zamierzona zmiana paska = nowy zapis.
 */

const RECORD = process.env.E2E_PASEK === 'przed';
const DIR = join(MEASUREMENTS_DIR, 't92-pasek');
const CELL = 64;
const HERE = { x: 960, y: 640 };
/** Przyciski, które coś wysyłają albo kasują — klikane osobno, na końcu. */
const SENDS = /^(Usuń|Cofnij|Odsłoń całą|Pokaż graczom|Zakryj całą|Oślep|Wyczyść|Rozwiej)/;
/** Fokus w polu paska połyka klawisze mapy, `Esc` też — najpierw wraca na mapę. */
async function blur(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function dropTool(page: Page): Promise<void> {
  await blur(page);
  await putAway(page);
}

/** Idzie z częstotliwością klatek albo od samego najechania. */
const NOISY = new Set(['ruler:update', 'token:aim']);

test.describe.serial('Etap 92g: pasek i klawisze mapy bez zmian @odpornosc', () => {
  let gm: Socket;
  let mg: Actor;
  let marek: Actor;
  let sceneId = '';
  const names = new Map<string, string>();
  const sent = new Map<Actor, [string, unknown][]>();

  test.beforeAll(async () => {
    test.setTimeout(3 * 60_000);
    mkdirSync(DIR, { recursive: true });
    await restoreCheckpoint('po-T6');
    await startInstance(DEAD_GATEWAY);
    gm = (await rawSocket(await cookieHeader(await apiGm()))).socket!;
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  async function ok<T>(event: string, payload: unknown): Promise<T> {
    const ack = await emitAck<T>(gm, event, payload, 30_000);
    expect(ack, `${event}: ${JSON.stringify(ack).slice(0, 300)}`).toMatchObject({ ok: true });
    return (ack as { data: T }).data;
  }

  /** Id figur i sceny są co przebieg inne — w zapisie stoją nazwy. */
  function tidy(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value ?? null), (_key, item: unknown) => {
      if (typeof item === 'string') {
        return names.get(item) ?? (/^c[a-z0-9]{24}$/.test(item) ? 'id' : item);
      }
      return typeof item === 'number' ? Math.round(item) : item;
    }) as unknown;
  }

  function listen(actor: Actor): void {
    const log: [string, unknown][] = [];
    sent.set(actor, log);
    actor.page.on('websocket', (socket) =>
      socket.on('framesent', (frame) => {
        if (typeof frame.payload !== 'string') return;
        const match = /^42\d*(\[.*)$/s.exec(frame.payload);
        if (!match) return;
        const [event, payload] = JSON.parse(match[1]!) as [string, unknown];
        if (!NOISY.has(event)) log.push([event, tidy(payload)]);
      }),
    );
  }

  function check(name: string, now: unknown): void {
    const file = join(DIR, `${name}.json`);
    if (RECORD || !existsSync(file)) {
      writeFileSync(file, JSON.stringify(now, null, 1));
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), JSON.stringify(now, null, 1));
    expect.soft(now, name).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  }

  /** Pasek w całości, znacznik na wiersz, z żywymi wartościami pól formularza. */
  const toolbar = (actor: Actor): Promise<string[]> =>
    actor.page.evaluate(() => {
      const lines: string[] = [];
      const walk = (node: Node, depth: number): void => {
        if (node.nodeType === Node.TEXT_NODE) {
          if (node.textContent) lines.push(`${'  '.repeat(depth)}${node.textContent}`);
          return;
        }
        if (!(node instanceof Element)) return;
        const attributes = Array.from(node.attributes)
          .map((entry) => `${entry.name}=${JSON.stringify(entry.value)}`)
          .sort();
        if (node instanceof HTMLInputElement) {
          attributes.push(`→ ${node.type === 'checkbox' ? node.checked : node.value}`);
        }
        if (node instanceof HTMLSelectElement) attributes.push(`→ ${node.selectedIndex}`);
        lines.push(`${'  '.repeat(depth)}<${node.tagName.toLowerCase()} ${attributes.join(' ')}>`);
        for (const child of Array.from(node.childNodes)) walk(child, depth + 1);
      };
      walk(document.querySelector('.map-tools')!, 0);
      const area = document.querySelector<HTMLElement>('.map-area')!;
      lines.push(`--map-tools-bottom: ${area.style.getPropertyValue('--map-tools-bottom')}`);
      return lines;
    });

  /**
   * Klika po kolei każde ustawienie z drugiego rzędu paska i zapisuje pasek po
   * każdym kliknięciu; kasujące na końcu, razem z tym, co wysłały.
   */
  async function clickThrough(actor: Actor, name: string): Promise<void> {
    const page = actor.page;
    const frames: Record<string, string[]> = { start: await toolbar(actor) };
    const buttons = page.locator('.map-tool-options button:not(.zone-picker *)');
    for (let i = 0; i < (await buttons.count()); i += 1) {
      const button = buttons.nth(i);
      const title = (await button.getAttribute('title')) ?? '';
      if (SENDS.test(title) || (await button.isDisabled())) continue;
      await button.click();
      await page.mouse.move(5, 5);
      await page.waitForTimeout(60);
      frames[`${i} ${title.slice(0, 40)}`] = await toolbar(actor);
    }
    check(`pasek-${name}`, frames);
  }

  async function clickSending(actor: Actor, name: string): Promise<void> {
    const log = sent.get(actor)!;
    log.length = 0;
    const buttons = actor.page.locator('.map-tool-options button');
    const frames: Record<string, string[]> = {};
    for (let i = 0; i < (await buttons.count()); i += 1) {
      const button = buttons.nth(i);
      const title = (await button.getAttribute('title')) ?? '';
      if (!SENDS.test(title) || (await button.isDisabled())) continue;
      await button.click();
      await actor.page.mouse.move(5, 5);
      await actor.page.waitForTimeout(500);
      frames[title.slice(0, 40)] = await toolbar(actor);
    }
    check(`pasek-${name}-kasowanie`, { sent: log.splice(0), frames });
  }

  const visibility = async (mode: 'open' | 'fog' | 'dynamic', dark = false) => {
    await ok('scene:visibility', { sceneId, visibility: mode });
    await ok('scene:lighting', { sceneId, dark });
    await mg.page.waitForTimeout(700);
  };

  /** Stan stołu po klawiszu — to, co klawisz mógł zmienić. */
  async function state(actor: Actor): Promise<unknown> {
    const page = actor.page;
    const selection = await actor.store<{
      tokenId: string | null;
      focusId?: string | null;
      groupIds: string[];
    }>('selection');
    const texts = (selector: string) => page.locator(selector).allTextContents();
    return tidy({
      narzedzie: await page
        .locator('.map-tools > button[aria-pressed="true"]')
        .evaluateAll((all) => all.map((one) => (one as HTMLElement).title.slice(0, 24))),
      figura: selection.tokenId,
      pasek: selection.focusId ?? null,
      grupa: selection.groupIds,
      karta: await page
        .locator('[aria-label^="Karta obiektu"]')
        .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
      wreku: await texts('.hud-slot--armed .hud-slot-label'),
      podpowiedz: await texts('.map-tool-tip'),
      wyslane: sent.get(actor)!.splice(0),
    });
  }

  async function keys(actor: Actor, name: string, list: readonly string[]): Promise<void> {
    const steps: [string, unknown][] = [];
    for (const key of list) {
      await actor.page.keyboard.press(key);
      // Litera zmienia tylko pasek; reszta czeka na odpowiedź serwera.
      await actor.page.waitForTimeout(/^[a-zM]$/.test(key) ? 150 : 350);
      steps.push([key, await state(actor)]);
    }
    check(`klawisze-${name}`, steps);
  }

  const at = (actor: Actor, dx: number, dy: number) =>
    worldToClient(actor.page, { x: HERE.x + dx * CELL, y: HERE.y + dy * CELL });

  async function click(actor: Actor, dx: number, dy: number, count = 1): Promise<void> {
    const point = await at(actor, dx, dy);
    await actor.page.mouse.move(point.x, point.y, { steps: 3 });
    await actor.page.mouse.click(point.x, point.y, { clickCount: count });
    await actor.page.waitForTimeout(600);
  }

  async function dragOut(actor: Actor, from: [number, number], to: [number, number]) {
    const a = await at(actor, ...from);
    const b = await at(actor, ...to);
    await actor.page.mouse.move(a.x, a.y);
    await actor.page.mouse.down();
    await actor.page.mouse.move(b.x, b.y, { steps: 6 });
  }

  test('scena, MG i gracz', async ({ cast }) => {
    test.setTimeout(3 * 60_000);
    ({ id: sceneId } = await ok<{ id: string }>('scene:create', { name: 'Pasek' }));
    names.set(sceneId, 'scena');
    await ok('scene:update', { sceneId, patch: { grid: { sizePx: CELL }, playerMove: 'explore' } });
    const player = await invite(await apiGm(), 'Marek');
    const owner = userId('Marek');
    for (const [name, x, y, ownerId] of [
      ['A', 0, 0, null],
      ['B', 2, 0, null],
      ['Moja', 0, 2, owner],
      ['Moja druga', 2, 2, owner],
    ] as const) {
      const token = await ok<{ id: string }>('token:create', {
        sceneId,
        name,
        x: HERE.x + x * CELL,
        y: HERE.y + y * CELL,
        ownerId,
        hp: { current: 20, max: 20 },
      });
      names.set(token.id, name);
      if (name === 'Moja') {
        await ok('token:update', {
          tokenId: token.id,
          patch: { light: { on: true, brightM: 5, dimM: 10, color: '#ffffff', flicker: false } },
        });
      }
    }
    await ok('scene:activate', { sceneId });
    // Surowe gniazdo ogląda scenę sprzed aktywacji, a rysuje się na oglądanej.
    await ok('scene:view', { sceneId });
    // Aktywacja zabiera ze sobą figury drużyny z innych scen — one też mają imiona.
    mg = await cast.mg('firefox', (context) => context.addInitScript(catchPixiApps));
    marek = await cast.gracz('Marek', 'chromium', player, (context) =>
      context.addInitScript(catchPixiApps),
    );
    const settle = async (actor: Actor) => {
      await expect
        .poll(async () => (await actor.store<{ scene: { id: string } | null }>('scene'))?.scene?.id)
        .toBe(sceneId);
      listen(actor);
      await actor.page.waitForTimeout(1_000);
      await actor.page.reload({ waitUntil: 'commit' });
      await actor.page.waitForTimeout(3_500);
      await setCamera(actor.page, HERE, 1);
      await actor.page.waitForTimeout(300);
      const { tokens } = await actor.store<{
        tokens: Record<string, { id: string; name: string }>;
      }>('token');
      for (const token of Object.values(tokens)) {
        if (!names.has(token.id)) names.set(token.id, `z drużyny: ${token.name}`);
      }
      sent.get(actor)!.length = 0;
    };
    await Promise.all([settle(mg), settle(marek)]);
  });

  test('pasek MG: pusta scena, narzędzie po narzędziu', async () => {
    test.setTimeout(4 * 60_000);
    check('pasek-mg-bez-narzedzia', await toolbar(mg));
    await mg.page.locator('.map-tools > button[title^="Pomiar"]').click();
    check('pasek-mg-pomiar-prywatny', await toolbar(mg));
    await mg.page.locator('.map-tools > button[title^="Pomiar"]').click();
    for (const [title, name] of [
      ['Linijka (M)', 'linijka'],
      ['Rysowanie (R)', 'rysowanie'],
      ['Ściany (W)', 'sciany'],
      ['Osłony (O)', 'oslony'],
      ['Strefy bronione', 'strefy'],
      ['Światła (L)', 'swiatla'],
      ['Punkty dostępu', 'gniazda'],
      ['Notatka MG (N)', 'notatki'],
      ['Miejsce startu', 'start'],
    ] as const) {
      await pickTool(mg.page, title);
      await mg.page.waitForTimeout(500);
      await clickThrough(mg, `mg-${name}`);
      await dropTool(mg.page);
    }
    await mg.page.locator('.map-tools > button[aria-label="Pojemnik"]').click();
    await clickThrough(mg, 'mg-pojemnik');
    await mg.page.locator('.map-tools > button[aria-label="Pojemnik"]').click();
    check('pasek-mg-pojemnik-zamkniety', await toolbar(mg));
  });

  test('pasek MG: pola liczbowe, suwaki i listy', async () => {
    test.setTimeout(2 * 60_000);
    const page = mg.page;
    const set = async (label: string, value: string) => {
      await page.getByLabel(label, { exact: true }).fill(value);
      await page.waitForTimeout(60);
    };
    const frames: Record<string, string[]> = {};
    await pickTool(page, 'Ściany (W)');
    await page.locator('.map-tool-options button[title^="Bariera"]').click();
    const hides = page.locator('.map-tool-options label', { hasText: 'Zasłania figury' });
    await hides.locator('input').setChecked(true);
    await set('OB nowej bariery', '7');
    await set('Kara za cel zasłonięty nową barierą', '-6');
    frames.bariera = await toolbar(mg);
    await page.locator('.map-tool-options button[title^="Ściana pełna"]').click();
    await dropTool(page);
    await pickTool(page, 'Osłony (O)');
    await set('PW nowej osłony', '33');
    frames.oslona = await toolbar(mg);
    await dropTool(page);
    await pickTool(page, 'Rysowanie (R)');
    await page.locator('.map-tool-options button[title^="Ołówek"]').click();
    await set('Grubość linii', '9');
    await page.locator('.map-tool-options button[title^="Tekst"]').click();
    await set('Wielkość tekstu', '64');
    frames.rysunek = await toolbar(mg);
    await dropTool(page);
    await pickTool(page, 'Światła (L)');
    await page.locator('.map-tool-options button[title*="omieszczeni"]').first().click();
    if ((await page.getByLabel('Zasięg światła jasnego w metrach').count()) === 0) {
      await page.locator('.map-tool-options button[title*="omieszczeni"]').first().click();
    }
    await set('Zasięg światła jasnego w metrach', '12');
    await set('Zasięg światła przyćmionego w metrach', '8');
    frames.swiatlo = await toolbar(mg);
    await dropTool(page);
    await pickTool(page, 'Strefy bronione');
    await page.locator('.zone-picker button').first().click();
    await page.locator('.zone-picker [role="option"]').nth(1).click();
    frames['strefa wybrana'] = await toolbar(mg);
    await set('PT Percepcji nowej strefy', '99');
    await set('PT rozbrojenia nowej strefy', '3');
    frames['strefa z PT'] = await toolbar(mg);
    await set('PT Percepcji nowej strefy', '');
    frames['strefa bez PT'] = await toolbar(mg);
    await dropTool(page);
    await pickTool(page, 'Punkty dostępu');
    await page.waitForTimeout(500);
    const options = await page.locator('.map-tool-select option').count();
    await page.locator('.map-tool-select select').selectOption({ index: options - 1 });
    frames.gniazdo = await toolbar(mg);
    await dropTool(page);
    check('pasek-mg-pola', frames);
  });

  test('pasek MG: scena z obiektami, liczniki i kosze', async () => {
    test.setTimeout(4 * 60_000);
    const near = (dx: number, dy: number) => ({ x: HERE.x + dx * CELL, y: HERE.y + dy * CELL });
    const hand = await marek.socket();
    const fill = async () => {
      await ok('wall:create', { sceneId, kind: 'wall', points: [near(5, -4), near(7, -4)] });
      await ok('cover:create', { sceneId, hpMax: 20, ...near(-6, 2), width: 128, height: 64 });
      await ok('zone:create', {
        sceneId,
        entryId: 'defense.podloga-elektryczna',
        hidden: false,
        ...near(-6, -3),
        width: 128,
        height: 64,
      });
      await ok('light:create', { sceneId, ...near(6, 0), brightM: 4, dimM: 8, color: '#ffd9a0' });
      await ok('scene:update', { sceneId, patch: { spawn: near(6, 3) } });
      // Dwa rysunki MG i jeden gracza: „cofnij”, „moje” i „wszystkie” mają co zabrać.
      for (const [socket, x] of [
        [gm, -3],
        [gm, -2],
        [hand, -1],
      ] as const) {
        const ack = await emitAck(socket, 'drawing:create', {
          sceneId,
          gmOnly: socket === gm,
          shape: { kind: 'rect', ...near(x, -4), width: 48, height: 48 },
          style: { color: '#22d3ee', width: 6, filled: false },
        });
        expect(ack).toMatchObject({ ok: true });
      }
      await pickTool(mg.page, 'Punkty dostępu');
      await click(mg, 6, 1.5);
      await dropTool(mg.page);
      await mg.page.waitForTimeout(600);
    };
    await fill();
    for (const [title, name] of [
      ['Rysowanie (R)', 'rysowanie'],
      ['Ściany (W)', 'sciany'],
      ['Osłony (O)', 'oslony'],
      ['Strefy bronione', 'strefy'],
      ['Światła (L)', 'swiatla'],
      ['Punkty dostępu', 'gniazda'],
      ['Miejsce startu', 'start'],
    ] as const) {
      await pickTool(mg.page, title);
      await clickSending(mg, `mg-${name}`);
      await dropTool(mg.page);
    }
    // Obiekty wracają — klawisze niżej mają co zaznaczać.
    await fill();
  });

  test('pasek MG: mgła, Dynamiczna i nadpisania', async () => {
    test.setTimeout(3 * 60_000);
    const page = mg.page;
    await visibility('fog');
    await pickTool(page, 'Mgła wojny (F)');
    await clickThrough(mg, 'mg-mgla');
    await page.locator('.map-tool-options button[title^="Pędzel"]').click();
    await page.getByLabel('Promień pędzla mgły').fill('120');
    await dragOut(mg, [-3, 4], [1, 4]);
    await page.mouse.up();
    await page.waitForTimeout(600);
    check('pasek-mg-mgla-pomalowana', await toolbar(mg));
    await clickSending(mg, 'mg-mgla');
    // Mgła wyłączona z pędzlem w ręku odkłada pędzel.
    await visibility('open');
    check('pasek-mg-pedzel-odlozony', await toolbar(mg));
    await visibility('dynamic', true);
    check('pasek-mg-dynamiczna', await toolbar(mg));
    await pickTool(page, 'Nadpisanie widoczności (F)');
    await clickThrough(mg, 'mg-nadpisania');
    await page.locator('.map-tool-options button[title^="Pędzel"]').click();
    await dragOut(mg, [-3, 4], [1, 4]);
    await page.mouse.up();
    await page.waitForTimeout(600);
    await clickSending(mg, 'mg-nadpisania');
    await dropTool(page);
    for (const title of ['Ściany (W)', 'Światła (L)']) {
      await pickTool(page, title);
      check(`pasek-mg-dynamiczna-${title.slice(0, 3)}`, await toolbar(mg));
      await dropTool(page);
    }
    await visibility('open');
  });

  test('pasek gracza: rysowanie i latarka', async () => {
    test.setTimeout(2 * 60_000);
    await visibility('dynamic', true);
    await marek.page.waitForTimeout(800);
    check('pasek-gracz-ciemno', await toolbar(marek));
    const torch = marek.page.locator('.map-tools > button[title*="latarkę"]');
    sent.get(marek)!.length = 0;
    await torch.click();
    await marek.page.waitForTimeout(600);
    check('pasek-gracz-latarka', { sent: sent.get(marek)!.splice(0), pasek: await toolbar(marek) });
    await visibility('open');
    await pickTool(marek.page, 'Rysowanie (R)');
    await clickThrough(marek, 'gracz-rysowanie');
    await marek.page.locator('.map-tool-options button[title^="Prostokąt"]').click();
    await dragOut(marek, [-4, 3], [-3, 4]);
    await marek.page.mouse.up();
    await marek.page.waitForTimeout(600);
    await clickSending(marek, 'gracz-rysowanie');
    await dropTool(marek.page);
    await pickTool(marek.page, 'Linijka (M)');
    await clickThrough(marek, 'gracz-linijka');
    await dropTool(marek.page);
  });

  test('klawisze: narzędzia i figury, MG i gracz', async () => {
    test.setTimeout(3 * 60_000);
    // Każda litera dwa razy: bierze i odkłada; `F` na odkrytej scenie nic nie bierze.
    const letters = ['m', 'r', 'f', 'n', 'w', 'o', 's', 'l', 'p', 'g'].flatMap((k) => [k, k]);
    await mg.page.mouse.move(5, 5);
    await marek.page.mouse.move(5, 5);
    await keys(mg, 'mg-narzedzia', [...letters, 'M', 'Escape', 'w', 'o', 'Escape', 'x', '1']);
    await keys(marek, 'gracz-narzedzia', [...letters, 'Escape']);
    await keys(mg, 'mg-figury', ['Tab', 'Tab', 'Shift+Tab', 'Control+a', 'Escape', 'Escape', 'e']);
    await keys(marek, 'gracz-figury', ['Tab', 'Tab', 'Tab', 'Control+a', 'Escape', 'Escape', 'e']);
    // `T` nad figurą: trwały cel prowadzonej.
    await click(mg, 0.5, 0.5);
    const over = await at(mg, 2.5, 0.5);
    await mg.page.mouse.move(over.x, over.y, { steps: 3 });
    await mg.page.waitForTimeout(200);
    await keys(mg, 'mg-cel', ['t', 't', 'Escape']);
  });

  test('klawisze: linijka, obiekty sceny i drabina Esc', async () => {
    test.setTimeout(4 * 60_000);
    const page = mg.page;
    await pickTool(page, 'Linijka (M)');
    await dragOut(mg, [-5, -1], [-3, -1]);
    await page.keyboard.press(' ');
    const bend = await at(mg, -3, 1);
    await page.mouse.move(bend.x, bend.y, { steps: 4 });
    await page.waitForTimeout(300);
    const local = await page.locator('.map-tools').count();
    expect(local).toBe(1);
    await page.mouse.up();
    await keys(mg, 'mg-linijka', ['Escape']);

    await pickTool(page, 'Ściany (W)');
    await click(mg, -2, -4);
    await click(mg, 0, -4);
    await keys(mg, 'mg-lancuch-esc', ['Escape', 'Escape']);
    await pickTool(page, 'Ściany (W)');
    await click(mg, -2, -3);
    await click(mg, 0, -3);
    await keys(mg, 'mg-lancuch-enter', ['Enter', 'Escape']);

    await pickTool(page, 'Osłony (O)');
    await dragOut(mg, [-1, 4], [1, 5]);
    await page.waitForTimeout(200);
    await keys(mg, 'mg-prostokat-esc', ['Escape']);
    await page.mouse.up();
    await page.waitForTimeout(300);
    // Zaznaczona, otwarta karta: litera dalej przełącza narzędzie, karta schodzi pierwsza.
    await click(mg, -5, 2.5, 2);
    await keys(mg, 'mg-karta-esc', ['Escape', 'Escape', 'Escape']);
    await pickTool(page, 'Osłony (O)');
    await click(mg, -5, 2.5);
    await keys(mg, 'mg-kasowanie', ['Delete', 'Delete', 'Control+z', 'Control+z', 'Escape']);
    await pickTool(page, 'Światła (L)');
    await click(mg, 6, 0);
    await keys(mg, 'mg-kasowanie-lampy', ['Backspace', 'Control+z', 'Escape', 'Escape']);

    // Notatka w pisaniu połyka litery, `Esc` ją zamyka.
    await pickTool(page, 'Notatka MG (N)');
    await click(mg, 4, 4);
    await page.locator('.map-tools').click({ position: { x: 1, y: 1 }, force: true });
    await blur(page);
    await keys(mg, 'mg-notatka', ['m', 'w', 'Escape', 'Escape']);

    // Pojemnik w ręku: `Esc` go odkłada.
    await page.locator('.map-tools > button[aria-label="Pojemnik"]').click();
    await page.locator('.map-tool-options .map-tool--text').first().click();
    check('pasek-mg-pojemnik-w-reku', [
      await toolbar(mg),
      await page.locator('.map-canvas-host').getAttribute('class'),
      await page.locator('.map-area').getByText('Kliknij na mapie, aby postawić').allTextContents(),
    ]);
    await blur(page);
    await keys(mg, 'mg-pojemnik-esc', ['Escape']);
    check('pasek-mg-pojemnik-po-esc', await toolbar(mg));
  });

  test('klawisze: broń w ręku i tura', async () => {
    test.setTimeout(3 * 60_000);
    const page = mg.page;
    // Figura z kartą i bronią — jedna z drużyny, którą przyniosła aktywacja.
    const { tokens } = await mg.store<{
      tokens: Record<
        string,
        { id: string; name: string; characterId: string | null; x: number; y: number }
      >;
    }>('token');
    const armed = Object.values(tokens).find((token) => token.characterId);
    expect(armed, 'a figure with a sheet came with the party').toBeDefined();
    await ok('token:move', { tokenId: armed!.id, x: HERE.x - 4 * CELL, y: HERE.y, final: true });
    await page.waitForTimeout(800);
    await click(mg, -3.5, 0.5);
    if ((await page.locator('.hud-slot--armed').count()) === 0) {
      await page.locator('.hud-slot--weapon').first().click();
      await blur(page);
      await page.waitForTimeout(300);
    }
    await expect(page.locator('.hud-slot--armed').first()).toBeVisible();
    check('hud-bron-w-reku', await state(mg));
    await keys(mg, 'mg-bron-esc', ['Escape', 'Escape']);

    // `Esc` w marszu zatrzymuje figurę tam, gdzie doszła — pole zależy od tempa klatek.
    await click(mg, 0.5, 0.5);
    const goal = await at(mg, 0.5, -3.5);
    await page.mouse.click(goal.x, goal.y);
    await page.waitForTimeout(500);
    sent.get(mg)!.length = 0;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check('klawisze-mg-marsz-esc', {
      wyslane: sent
        .get(mg)!
        .splice(0)
        .map(([event]) => event),
      figura: (await mg.store<{ tokenId: string | null }>('selection')).tokenId !== null,
      komunikat: await page.getByText('Marsz przerwany.').count(),
    });

    // `E` kończy turę dopiero w walce.
    const party = Object.values(tokens).filter((token) => names.get(token.id)?.length === 1);
    await ok('combat:start', { sceneId, tokenIds: party.map((token) => token.id) });
    await page.waitForTimeout(800);
    await page.waitForTimeout(200);
    // Inicjatywa jest losowa, więc liczy się to, co klawisz wysłał, nie czyja to tura.
    sent.get(mg)!.length = 0;
    for (const key of ['e', 'E']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(500);
    }
    check('klawisze-mg-tura-wyslane', sent.get(mg)!.splice(0));
  });

  test('konsola czysta', () => {
    expect(mg.unexpectedErrors()).toEqual([]);
    expect(marek.unexpectedErrors()).toEqual([]);
  });
});
