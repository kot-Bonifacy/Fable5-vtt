import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { FakeGateway } from '../../fixtures/fake-gateway.ts';
import { GATEWAY_URL, requireGateway } from '../../fixtures/llm.ts';
import {
  CELL,
  ORDER_BASE,
  OWNER,
  STRANGER,
  YARD,
  activeFigure,
  addStranger,
  buildYard,
  buyDog,
  cellsBetween,
  centreOf,
  dogLines,
  dogMemory,
  dogSheet,
  endFight,
  figure,
  fromDictionary,
  hpOf,
  openDogMemory,
  orderOf,
  place,
  startFight,
  takeDog,
  type Yard,
} from '../../fixtures/pies.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, lastMessageId, messagesAfter, rollAfter } from '../../fixtures/role.ts';
import { clickOnMap, walkOnMap } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, say, shakeCup } from '../../fixtures/table.ts';
import { clientsSeeTurn, endPlayerTurn, noDodge } from '../../fixtures/walka.ts';
import { scriptAnimalIdle, scriptDice } from '../../instance/instance.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { BOT_DECISION_LOG } from '../../instance/paths.ts';

/**
 * Etap 83f, część „Samodzielnie”: pies słucha rozkazów i sam gra swoje tury.
 *
 * Pierwszy zestaw idzie na **atrapie gatewaya**, która odpowiada enumami
 * z `json_schema` pytania — bez modelu, więc wchodzi do `@szybkie`. Jej odpowiedź
 * celowo niesie też zdanie („Jestem psem”): do czatu nie ma prawa trafić. Drugi
 * zestaw (`@llm`) gra dwie tury na żywym silniku i czyta dziennik decyzji.
 */

const DOG = 'Reks';
const FAKE_PORT = 3109;
/** Słowo, którego model nie ma jak przemycić do czatu. */
const SMUGGLED = 'Jestem psem i mówię po ludzku';

interface DecisionRow {
  kind: string;
  botName: string;
  raw: string;
  reflex: boolean | string;
  decision: { action: string; target: string; sound: string; body: string };
}

const decisions = (): DecisionRow[] =>
  existsSync(BOT_DECISION_LOG)
    ? readFileSync(BOT_DECISION_LOG, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as DecisionRow)
        .filter((row) => row.kind === 'animal')
    : [];

/** Odpowiedź atrapy: akcja z menu pytania, warknięcie i zjeżona sierść. */
function dogAnswer(body: string): string {
  const schema = (
    JSON.parse(body) as {
      json_schema?: { properties?: Record<string, { enum?: string[] }> } | null;
    }
  ).json_schema;
  const of = (key: string, wanted: string[]) => {
    const menu = schema?.properties?.[key]?.enum ?? [];
    return wanted.find((value) => menu.includes(value)) ?? menu[0] ?? 'none';
  };
  // Inicjatywa w spokoju (88c) ma własny kształt: czynność, cel i dźwięk.
  if (schema?.properties?.act) {
    return JSON.stringify({
      act: of('act', ['shake']),
      target: of('target', ['none']),
      sound: of('sound', ['whine']),
      powiedz: SMUGGLED,
    });
  }
  return JSON.stringify({
    action: of('action', ['guard']),
    target: of('target', ['none']),
    sound: of('sound', ['growl']),
    body: of('body', ['hackles']),
    powiedz: SMUGGLED,
  });
}

/** Pies kupiony, Marek i MG przy stole, belka psa na ekranie Marka. */
async function dogAtTable(
  cast: Parameters<typeof seat>[0],
  players: string[],
  extraEnv: NodeJS.ProcessEnv,
): Promise<{ yard: Yard; mg: Actor; players: Actor[] }> {
  const yard = await buildYard(extraEnv);
  test.setTimeout(5 * 60_000);
  const seated = await seat(cast, players, YARD);
  await buyDog(yard, seated.players[0]!, DOG);
  return { yard, ...seated };
}

const sheetOrder = (actor: Actor) => actor.page.getByTestId('hud-animal-order');
const order = (actor: Actor, label: string) =>
  actor.page.getByRole('group', { name: 'Rozkaz' }).getByRole('button', { name: label });

/** Wezwanie do Testu rozkazu z czatu właściciela i rzut kubkiem; `face` — kość k10. */
async function rollOrder(marek: Actor, since: number, face: number) {
  const page = marek.page;
  await page.getByRole('button', { name: /^Czat/ }).first().click();
  await expect
    .poll(() => messagesAfter(since).filter((row) => row.kind === 'check').length)
    .toBe(1);
  const call = page.locator('.chat-message.chat-check').last();
  await expect(call).toContainText('PT 13');
  scriptDice([face]);
  await call.getByRole('button', { name: 'Rzuć' }).click();
  await expect(page.locator('.dice-cup-label')).toContainText('PT 13');
  await shakeCup(page);
  const roll = await rollAfter(since, 'Wezwanie');
  expect(roll.total, JSON.stringify(roll.breakdown)).toBe(ORDER_BASE + face);
  return roll;
}

test.describe.serial('@szybkie T83 pies samodzielny: rozkazy, Test i tura bez modelu', () => {
  const fake = new FakeGateway(FAKE_PORT);
  let yard: Yard;
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;

  test.beforeAll(async ({ cast }) => {
    fake.mode = 'reply';
    fake.replyTo = dogAnswer;
    await fake.start();
    const table = await dogAtTable(cast, ['Marek', 'Ola'], { AI_GATEWAY_URL: fake.url });
    ({ yard, mg } = table);
    [marek, ola] = table.players as [Actor, Actor];
    dataOf(await emitAck(yard.gm, 'ai:refresh', {}), 'ai:refresh');
  });

  test.afterAll(async ({ cast }) => {
    yard?.gm.close();
    await cast.closeAll();
    await fake.stop();
  });

  test('„Samodzielnie” z belki; rozkaz z czatu słucha właściciela, cudzego nie', async () => {
    const rail = await takeDog(marek, DOG);
    await rail.getByRole('radio', { name: 'Samodzielnie' }).click();
    await expect.poll(() => dogSheet(DOG).creature.mode).toBe('auto');
    await expect(sheetOrder(marek)).toHaveText('Rozkaz: bez rozkazu');

    await marek.page.getByRole('button', { name: /^Czat/ }).first().click();
    await say(marek, `${DOG}, zostań!`);
    await expect.poll(() => orderOf(DOG)).toEqual({ kind: 'stay', obeys: true });
    await expect(sheetOrder(marek)).toHaveText('Rozkaz: Zostań');

    const since = lastMessageId();
    await ola.page.getByRole('button', { name: /^Czat/ }).first().click();
    await say(ola, `${DOG}, do nogi!`);
    await expect.poll(() => messagesAfter(since).length).toBeGreaterThan(0);
    await ola.page.waitForTimeout(500);
    expect(orderOf(DOG)).toEqual({ kind: 'stay', obeys: true });
    // Skrótu „AI” gracz przy psie nie czyta nigdzie (decyzja MG 12.12).
    await expect(rail).not.toContainText(/\bAI\b|model/i);
  });

  test('ikony rozkazów mają rozmiar małych ikon „Akcji” i stoją w dwóch rzędach po cztery', async () => {
    await takeDog(marek, DOG);
    const size = async (selector: string) => {
      const box = (await marek.page.locator(selector).first().boundingBox())!;
      return { width: Math.round(box.width), height: Math.round(box.height) };
    };
    expect(await size('.hud-animal-command')).toEqual(await size('.hud-slot--icon'));
    expect(await size('.hud-animal-command .hud-sight-icon')).toEqual(
      await size('.hud-slot--icon .hud-slot-icon'),
    );
    const rows = await marek.page
      .locator('.hud-animal-command')
      .evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(rows.map((top) => rows.indexOf(top))).toEqual([0, 0, 0, 0, 4, 4, 4, 4]);
  });

  test('poza walką: „Zostań” trzyma psa, „Do nogi” prowadzi go za panem', async () => {
    const page = marek.page;
    const left = { ...figure(DOG) };
    await clickOnMap(page, centreOf(OWNER));
    await walkOnMap(page, { x: 10.5 * CELL, y: 5.5 * CELL });
    await expect.poll(() => figure(OWNER).x, { timeout: 20_000 }).toBe(10 * CELL);
    await page.waitForTimeout(1_000);
    expect(figure(DOG)).toMatchObject({ x: left.x, y: left.y });

    await takeDog(marek, DOG);
    await order(marek, 'Do nogi').click();
    await expect.poll(() => cellsBetween(OWNER, DOG), { timeout: 20_000 }).toBe(1);
    // Rozkaz stoi, więc pies idzie też za następnym marszem.
    await clickOnMap(page, centreOf(OWNER));
    await walkOnMap(page, { x: 5.5 * CELL, y: 5.5 * CELL });
    await expect.poll(() => figure(OWNER).x, { timeout: 20_000 }).toBe(5 * CELL);
    await expect.poll(() => cellsBetween(OWNER, DOG), { timeout: 20_000 }).toBe(1);
  });

  test('walka: oblany Test rozkazu — pies „nie słucha”; „Wstrzymaj” i „Dalej” myszą', async () => {
    test.setTimeout(3 * 60_000);
    const page = marek.page;
    await place(yard.gm, DOG, 6, 5);
    await addStranger(yard, 8, 5);
    await startFight(yard, [OWNER, DOG, STRANGER]);
    await clientsSeeTurn(mg, marek);
    await closeNotices(page);

    const since = lastMessageId();
    await page.getByRole('button', { name: /^Czat/ }).first().click();
    await say(marek, `${DOG}, pilnuj!`);
    // 10 + 2 = 12 przeciw PT 13.
    expect((await rollOrder(marek, since, 2)).outcome?.success).toBe(false);
    await expect.poll(() => orderOf(DOG)).toEqual({ kind: 'guard', obeys: false });

    const before = fake.chats.length;
    await endPlayerTurn(marek);
    await expect.poll(activeFigure).toBe(DOG);
    await takeDog(marek, DOG);
    await expect(sheetOrder(marek)).toHaveText('Rozkaz: Pilnuj — nie słucha');
    const row = page.getByTestId('hud-animal-turn');
    await row.getByRole('button', { name: /Wstrzymaj/ }).click();
    await expect(row).toContainText('Czeka na ciebie');
    // Dłużej niż całe odliczanie (5 s) — wstrzymany pies nie rusza.
    await page.waitForTimeout(6_000);
    expect(activeFigure()).toBe(DOG);
    expect(fake.chats.length).toBe(before);

    const spoken = lastMessageId();
    await row.getByRole('button', { name: /Dalej/ }).click();
    await expect.poll(activeFigure, { timeout: 20_000 }).toBe(STRANGER);
    expect(fake.chats.length, 'model pytany').toBeGreaterThan(before);
    const lines = dogLines(spoken);
    expect(lines.map((line) => [line.sound, line.body])).toEqual([['growl', 'hackles']]);
    expect(fromDictionary(lines[0]!), lines[0]!.text).toBe(true);
    // Bez posłuchu i bez zaczepki pies nikogo nie gryzie.
    expect(messagesAfter(spoken).some((entry) => entry.text.includes('Kły'))).toBe(false);
    for (const actor of [mg, marek, ola]) {
      expect(await actor.sniffer.found([SMUGGLED]), actor.name).toEqual([]);
    }
  });

  test('walka: „Bierz go” z belki i klik w figurę, zdany Test — pies gryzie i sam kończy turę', async () => {
    test.setTimeout(3 * 60_000);
    const page = marek.page;
    dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
    await expect.poll(activeFigure).toBe(OWNER);
    await clientsSeeTurn(mg, marek);

    await takeDog(marek, DOG);
    const since = lastMessageId();
    await order(marek, 'Bierz go').click();
    // Chybiony klik w podłogę ani nie rusza psa, ani nie odkłada rozkazu.
    const before = { ...figure(DOG) };
    await clickOnMap(page, { x: 7.5 * CELL, y: 8.5 * CELL });
    await page.waitForTimeout(800);
    expect(figure(DOG)).toMatchObject({ x: before.x, y: before.y });
    await expect(page.getByText('Kliknij na mapie figurę')).toBeVisible();
    await clickOnMap(page, centreOf(STRANGER));
    // 10 + 8 = 18 przeciw PT 13.
    expect((await rollOrder(marek, since, 8)).outcome?.success).toBe(true);
    await expect.poll(() => orderOf(DOG)).toEqual({ kind: 'attack', obeys: true });
    await expect(sheetOrder(marek)).toHaveText(`Rozkaz: Bierz go → ${STRANGER}`);

    const hp = hpOf(STRANGER);
    const spoken = lastMessageId();
    // Atak Kłami 9, MG bez Uniku, obrażenia 4 + 5 — wszystko rzuca serwer.
    scriptDice([9, 4, 5]);
    await endPlayerTurn(marek);
    const bite = await rollAfter(spoken, 'Kły', 'roll');
    expect(bite.attack, JSON.stringify(bite)).toMatchObject({ hit: true });
    await noDodge(mg, bite.id, 'Kły');
    await expect.poll(() => hpOf(STRANGER), { timeout: 20_000, message: 'PW Zbira' }).toBe(hp - 9);
    expect(cellsBetween(DOG, STRANGER)).toBe(1);
    await expect.poll(activeFigure, { timeout: 20_000 }).toBe(STRANGER);
  });

  test('bez modelu pies gra odruchem: Marek czyta zdanie ze świata gry, powód zna tylko MG', async () => {
    test.setTimeout(3 * 60_000);
    fake.mode = 'llama-down';
    dataOf(await emitAck(yard.gm, 'ai:refresh', {}), 'ai:refresh');
    dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
    await expect.poll(activeFigure).toBe(OWNER);
    await clientsSeeTurn(mg, marek);
    await closeNotices(marek.page);

    // Ofiara odeszła w swojej turze — pies ma do niej dobiec, a nie przeskoczyć (13.12).
    await place(yard.gm, STRANGER, figure(DOG).x / CELL + 5, figure(DOG).y / CELL);
    const start = figure(DOG).x;
    await marek.page.evaluate((id) => {
      const seen: { at: number; x: number }[] = [];
      (window as unknown as { dogRun: typeof seen }).dogRun = seen;
      window.setInterval(() => {
        const tokens = window.__vttE2E?.stores.token?.getState() as
          { tokens: Record<string, { x: number }> } | undefined;
        const x = tokens?.tokens[id]?.x;
        if (x !== undefined && x !== seen.at(-1)?.x) seen.push({ at: performance.now(), x });
      }, 10);
    }, figure(DOG).id);

    const before = fake.chats.length;
    const hp = hpOf(STRANGER);
    const spoken = lastMessageId();
    scriptDice([9, 3, 4]);
    await endPlayerTurn(marek);
    // Zdany rozkaz trwa, więc odruch go wykonuje: gryzie dalej.
    const bite = await rollAfter(spoken, 'Kły', 'roll');
    await noDodge(mg, bite.id, 'Kły');
    await expect.poll(() => hpOf(STRANGER), { timeout: 20_000, message: 'PW Zbira' }).toBe(hp - 7);
    await expect.poll(activeFigure, { timeout: 20_000 }).toBe(STRANGER);
    expect(fake.chats.length, 'model niepytany').toBe(before);
    const run = (
      await marek.page.evaluate(
        () => (window as unknown as { dogRun: { at: number; x: number }[] }).dogRun,
      )
    ).filter((step) => step.x > start);
    expect(run.at(-1)!.x).toBe(figure(DOG).x);
    expect(run.length, 'pozycje psa w drodze u gracza').toBeGreaterThan(15);
    // Cztery pola po 2 m przy 4,5 m/s to blisko 1,8 s.
    expect(run.at(-1)!.at - run[0]!.at, 'czas biegu psa').toBeGreaterThan(1_000);

    const reflexOf = async (actor: Actor) =>
      (await actor.store<{ notices: { text: string }[] }>('notice')).notices
        .map((notice) => notice.text)
        .find((text) => text.includes('działa odruchowo'));
    await expect.poll(() => reflexOf(marek)).toBe(`${DOG} działa odruchowo.`);
    await expect.poll(() => reflexOf(mg)).toContain('Model');
    await endFight(yard);
  });

  test('pamięć osób: MG dopisuje znajomego z karty i go kasuje; gracz jej nie widzi', async () => {
    const vet = 'Weterynarz 83';
    dataOf(await emitAck(yard.gm, 'character:create', { name: vet }), 'character:create');
    const editor = await openDogMemory(mg, DOG);
    const person = editor.getByLabel('Osoba', { exact: true });
    // Ani pies, ani jego pan nie stoją na liście osób.
    await expect(person.locator('option', { hasText: OWNER })).toHaveCount(0);
    await expect(person.locator('option', { hasText: DOG })).toHaveCount(0);
    await person.selectOption({ label: vet });
    await editor.getByLabel('Uczucie', { exact: true }).selectOption({ label: 'boi się' });
    await editor.getByRole('button', { name: 'Zapamiętaj' }).click();
    const row = editor
      .getByRole('list', { name: 'Pamięć psa' })
      .getByRole('listitem')
      .filter({ hasText: vet });
    await expect(row).toContainText('boi się');
    await expect(row).toContainText('wpis MG');
    await expect
      .poll(() => dogMemory(DOG).find((entry) => entry.label === vet))
      .toMatchObject({ feeling: 'fears', cause: 'gm' });
    // Gracz nie ma panelu botów, a karta psa (jedzie do niego) pamięci nie niesie.
    await expect(marek.page.getByRole('button', { name: 'Boty', exact: true })).toHaveCount(0);
    expect(JSON.stringify(dogSheet(DOG))).not.toContain(vet);
    await row.getByRole('button', { name: `Zapomnij: ${vet}` }).click();
    await expect.poll(() => dogMemory(DOG).some((entry) => entry.label === vet)).toBe(false);
    await editor.getByRole('button', { name: 'Zamknij edytor' }).click();
  });

  test('spokój (88c): pies sam się otrząsa — dymek u stołu, bez wiersza czatu', async () => {
    // Test „bez modelu” zostawił atrapę wyłączoną — inicjatywę wybiera „model”.
    fake.mode = 'reply';
    dataOf(await emitAck(yard.gm, 'ai:refresh', {}), 'ai:refresh');
    const dog = characterId(DOG);
    const socket = await marek.socket();
    dataOf(await emitAck(socket, 'animal:mode', { characterId: dog, mode: 'auto' }), 'animal:mode');
    // „Zostań”: same gesty, pies nie rusza się z miejsca.
    dataOf(
      await emitAck(socket, 'animal:command', { characterId: dog, command: 'stay' }),
      'animal:command',
    );
    // Wróg obok to nie spokój — Zbir odchodzi na drugi koniec podwórza.
    await place(yard.gm, STRANGER, 17, 10);
    const at = { x: figure(DOG).x, y: figure(DOG).y };
    const idleRows = () =>
      existsSync(BOT_DECISION_LOG)
        ? readFileSync(BOT_DECISION_LOG, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line) => JSON.parse(line) as DecisionRow & { decision: { act: string } })
            .filter((row) => row.kind === 'animal-idle' && row.botName === DOG)
        : [];
    const before = idleRows().length;
    const texts = async (actor: Actor) =>
      actor.page.evaluate(() => window.__vttE2E?.counts().pixi?.texts ?? 0);
    const quiet = await texts(ola);
    const since = lastMessageId();
    scriptAnimalIdle(300);
    try {
      await expect
        .poll(() => texts(ola), { intervals: [100], timeout: 10_000 })
        .toBeGreaterThan(quiet);
      await test.info().attach('dymek spokoju u Oli (Firefox)', {
        body: await ola.page.screenshot(),
        contentType: 'image/png',
      });
    } finally {
      scriptAnimalIdle(null);
    }
    await expect.poll(() => idleRows().length - before).toBeGreaterThanOrEqual(1);
    const row = idleRows()[before]!;
    expect(row.reflex).toBe(false);
    expect(row.decision).toMatchObject({ act: 'shake', target: 'none', sound: 'whine' });
    // Dymek, nie czat — i żadne zdanie od „modelu” nie przecieka.
    expect(dogLines(since)).toHaveLength(0);
    expect(messagesAfter(since).some((message) => message.text.includes(SMUGGLED))).toBe(false);
    expect({ x: figure(DOG).x, y: figure(DOG).y }, 'pies stoi').toEqual(at);
    dataOf(
      await emitAck(socket, 'animal:command', { characterId: dog, command: 'free' }),
      'animal:command free',
    );
  });
});

test.describe.serial('@llm T83 pies samodzielny na żywym silniku', () => {
  let yard: Yard;
  let mg: Actor;
  let marek: Actor;

  test.beforeAll(async ({ cast }) => {
    await requireGateway();
    const table = await dogAtTable(cast, ['Marek'], { AI_GATEWAY_URL: GATEWAY_URL });
    ({ yard, mg } = table);
    marek = table.players[0]!;
    dataOf(await emitAck(yard.gm, 'ai:refresh', {}), 'ai:refresh');
  });

  test.afterAll(async ({ cast }) => {
    yard?.gm.close();
    await cast.closeAll();
  });

  test('tura bez rozkazu i tura ze zdanym rozkazem: decyzje z enumów, głos ze słownika', async () => {
    test.setTimeout(4 * 60_000);
    await requireGateway();
    const rail = await takeDog(marek, DOG);
    await rail.getByRole('radio', { name: 'Samodzielnie' }).click();
    await expect.poll(() => dogSheet(DOG).creature.mode).toBe('auto');
    await place(yard.gm, DOG, 6, 5);
    await addStranger(yard, 8, 5);

    const logged = decisions().length;
    const since = lastMessageId();
    await startFight(yard, [DOG, STRANGER, OWNER]);
    await expect.poll(activeFigure, { timeout: 30_000 }).toBe(STRANGER);
    const free = decisions().slice(logged);
    expect(free.length).toBeGreaterThan(0);
    for (const row of free) {
      expect(row.reflex, JSON.stringify(row)).toBe(false);
      // Nikt psa ani pana nie zaatakował, więc gryźć nie ma kogo.
      expect(row.decision.action).not.toBe('bite');
    }
    expect(messagesAfter(since).some((entry) => entry.text.includes('Kły'))).toBe(false);

    dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
    await expect.poll(activeFigure).toBe(OWNER);
    await clientsSeeTurn(mg, marek);
    const asked = lastMessageId();
    await takeDog(marek, DOG);
    await order(marek, 'Bierz go').click();
    await clickOnMap(marek.page, centreOf(STRANGER));
    await rollOrder(marek, asked, 8);
    const spoken = lastMessageId();
    const second = decisions().length;
    await endPlayerTurn(marek);
    const bite = await rollAfter(spoken, 'Kły', 'roll');
    await noDodge(mg, bite.id, 'Kły');
    await expect.poll(activeFigure, { timeout: 30_000 }).toBe(STRANGER);
    expect(
      decisions()
        .slice(second)
        .some((row) => row.decision.action === 'bite'),
    ).toBe(true);

    const lines = dogLines(since);
    for (const line of lines) expect(fromDictionary(line), line.text).toBe(true);
    test.info().annotations.push({
      type: 'pies na żywym silniku',
      description: `${decisions()
        .slice(logged)
        .map((row) => `${row.decision.action}/${row.decision.sound}/${row.decision.body}`)
        .join(', ')} · ${lines.map((line) => line.text).join(' | ')}`,
    });
  });
});
