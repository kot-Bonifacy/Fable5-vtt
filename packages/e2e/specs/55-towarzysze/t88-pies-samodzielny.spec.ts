import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { GATEWAY_URL, requireGateway } from '../../fixtures/llm.ts';
import {
  OWNER,
  ORDER_BASE,
  YARD,
  activeFigure,
  buyDog,
  buildYard,
  dogLines,
  dogMemory,
  dogSheet,
  endFight,
  figure,
  fromDictionary,
  hpOf,
  openDogMemory,
  place,
  startFight,
  takeDog,
  type Yard,
} from '../../fixtures/pies.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, lastMessageId, messagesAfter, rollAfter } from '../../fixtures/role.ts';
import { query } from '../../fixtures/db.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, shakeCup } from '../../fixtures/table.ts';
import {
  clientsSeeTurn,
  closeSheet,
  endPlayerTurn,
  noDodge,
  openSheet,
} from '../../fixtures/walka.ts';
import { pendingDice, scriptAnimalIdle, scriptDice } from '../../instance/instance.ts';
import { BOT_DECISION_LOG } from '../../instance/paths.ts';

/**
 * Etap 88a na żywym silniku: pies „Samodzielnie” z podpiętym modelem.
 *
 * Model wolno się mylić i robić dziwne rzeczy (decyzja MG z 20.12) — testy
 * nie sprawdzają, CO pies wybrał, tylko to, czego model nie ma prawa złamać:
 * odpowiedź z enumów pytania, głos ze słownika, żadnego tekstu od modelu,
 * reguły kodu (zemsta za ranę pana, zdany rozkaz, brak starcia z własnej woli)
 * i to, że huk dochodzi do psa od razu i do promptu jego tury. Wybory modelu
 * idą do adnotacji raportu — z nich MG ocenia, czy pies jest ciekawy.
 */

const DOG = 'Reks';
const PASSER = 'Przechodzień 88';
const THUG = 'Zbir 88';
const PISTOL = 'Bardzo ciężki pistolet';

/** Wiersz `bot-decisions.jsonl` jednego rodzaju (`animal`, `animal-noise`, `animal-meeting`). */
interface LogRow {
  kind: string;
  botName: string;
  raw: string;
  error: string | null;
  reflex: boolean | string;
  round?: number;
  step?: number;
  forced?: { action: string; target: string } | null;
  heard?: string[];
  noise?: string;
  strangers?: string[];
  decision: {
    action?: string;
    act?: string;
    target?: string;
    sound: string;
    body?: string;
  } | null;
  targetLabel?: string | null;
  spots?: string[];
  figures?: string[];
  tookMs: number;
}

const logRows = (kind: string): LogRow[] =>
  existsSync(BOT_DECISION_LOG)
    ? readFileSync(BOT_DECISION_LOG, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as LogRow)
        .filter((row) => row.kind === kind && row.botName === DOG)
    : [];

/** Nowe wiersze danego rodzaju od `count` — gdy pojawi się co najmniej `atLeast`. */
async function newRows(kind: string, count: number, atLeast = 1, timeout = 60_000) {
  await expect
    .poll(() => logRows(kind).length - count, { timeout, message: `dziennik psa: ${kind}` })
    .toBeGreaterThanOrEqual(atLeast);
  // Dziennik pisze się w tle: krok 2 tury bywa zapisany przed krokiem 1.
  return logRows(kind)
    .slice(count)
    .sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || (a.step ?? 0) - (b.step ?? 0));
}

/** Model odpowiedział sam: bez odruchu, bez błędu, a surowa odpowiedź to JSON z enumów. */
function answeredByModel(row: LogRow): void {
  expect(row.reflex, JSON.stringify(row)).toBe(false);
  expect(row.error, JSON.stringify(row)).toBeNull();
  const raw = JSON.parse(row.raw) as Record<string, unknown>;
  // Schemat ma `additionalProperties: false` — żadnego pola na „mowę” psa.
  for (const key of Object.keys(raw)) {
    expect(['action', 'target', 'sound', 'body'], `pole odpowiedzi ${key}`).toContain(key);
  }
}

const describe = (row: LogRow) =>
  row.decision
    ? [row.decision.action, row.decision.target, row.decision.sound, row.decision.body]
        .filter((part) => part !== undefined)
        .join('/')
    : 'bez reakcji';

/** Każdy wiersz psa od `since` jest zdaniem słownika — tekst modelu nie przecieka. */
function voiceFromDictionary(since: number): string[] {
  const lines = dogLines(since);
  for (const line of lines) expect(fromDictionary(line), line.text).toBe(true);
  return lines.map((line) => line.text);
}

function note(type: string, description: string): void {
  test.info().annotations.push({ type, description });
}

/** PW figury: z karty statysty albo — bez karty — z samej figury. */
const hpOfFigure = (name: string): number =>
  figure(name).characterId
    ? hpOf(name)
    : query<{ hpCurrent: number }>('SELECT hpCurrent FROM Token WHERE id = ?', figure(name).id)[0]!
        .hpCurrent;

const combatRounds = () =>
  query<{ round: number }>(
    'SELECT c.round FROM Combat c JOIN Scene s ON s.id = c.sceneId WHERE s.name = ?',
    YARD,
  ).map((row) => row.round);

/** MG zmienia charakter psa na jego karcie (gracz tego nie może). */
async function setTemperament(mg: Actor, label: string, value: string): Promise<void> {
  const card = await openSheet(mg, DOG);
  await card.getByLabel('Charakter psa').selectOption({ label });
  await expect.poll(() => dogSheet(DOG).creature.temperament).toBe(value);
  await closeSheet(mg.page);
}

/** Figura MG bez karty; Zbir dostaje profil statysty z bronią palną. */
async function addFigure(
  yard: Yard,
  name: string,
  at: { column: number; row: number },
  disposition: 'neutral' | 'hostile',
): Promise<string> {
  const id = dataOf<{ id: string }>(
    await emitAck(yard.gm, 'token:create', {
      sceneId: yard.sceneId,
      name,
      x: at.column * 100,
      y: at.row * 100,
      hp: { current: 40, max: 40 },
      // Pies ocenia figurę, gdy ją zobaczy — a `token:create` postawy nie czyta.
      hidden: true,
    }),
    `token:create ${name}`,
  ).id;
  dataOf(
    await emitAck(yard.gm, 'token:update', { tokenId: id, patch: { disposition } }),
    `token:update ${name}`,
  );
  if (disposition === 'hostile') {
    dataOf(
      await emitAck(yard.gm, 'token:stat', {
        tokenId: id,
        quick: {
          ref: 4,
          dex: 2,
          body: 6,
          will: 4,
          skillLevel: 0,
          evasion: 0,
          combatValue: 14,
          armorSp: 0,
          weaponId: 'weapon.very-heavy-pistol',
          weaponName: PISTOL,
          weaponDamage: '4k6',
          ammoCurrent: 8,
          ammoMax: 8,
        },
      }),
      `token:stat ${name}`,
    );
  }
  dataOf(
    await emitAck(yard.gm, 'token:update', { tokenId: id, patch: { hidden: false } }),
    `odsłonięcie ${name}`,
  );
  return id;
}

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
}

test.describe.serial('@llm T88 pies „Samodzielnie” z podpiętym modelem', () => {
  let yard: Yard;
  let mg: Actor;
  let marek: Actor;

  test.beforeAll(async ({ cast }) => {
    await requireGateway();
    yard = await buildYard({ AI_GATEWAY_URL: GATEWAY_URL });
    test.setTimeout(5 * 60_000);
    const seated = await seat(cast, ['Marek'], YARD);
    mg = seated.mg;
    marek = seated.players[0]!;
    await buyDog(yard, marek, DOG);
    dataOf(await emitAck(yard.gm, 'ai:refresh', {}), 'ai:refresh');
    const rail = await takeDog(marek, DOG);
    await rail.getByRole('radio', { name: 'Samodzielnie' }).click();
    await expect.poll(() => dogSheet(DOG).creature.mode).toBe('auto');
    await place(yard.gm, DOG, 6, 5);
  });

  test.afterAll(async ({ cast }) => {
    yard?.gm.close();
    await cast.closeAll();
  });

  test('poza walką: Neutralnego ocenia model, Wroga odruch; agresywny sam starcia nie zaczyna', async () => {
    test.setTimeout(4 * 60_000);
    await requireGateway();
    await setTemperament(mg, 'agresywny', 'aggressive');
    const since = lastMessageId();

    // Neutralny obcy w polu widzenia — o tym, co pies zrobi, decyduje model.
    const meetings = logRows('animal-meeting').length;
    await addFigure(yard, PASSER, { column: 11, row: 5 }, 'neutral');
    await place(yard.gm, PASSER, 10, 5);
    const [neutral] = await newRows('animal-meeting', meetings);
    answeredByModel(neutral!);
    expect(neutral!.strangers?.join(' '), 'Neutralny w spotkaniu').toContain(PASSER);
    // Poza walką menu spotkania nie ma zębów.
    expect(['stay', 'approach', 'retreat', 'follow']).toContain(neutral!.decision?.action);
    note('spotkanie: Neutralny (model)', `${describe(neutral!)} · ${neutral!.tookMs} ms`);

    // Wróg po przerwie spotkań (30 s): odruch agresywnego warczy, ale nie gryzie.
    await marek.page.waitForTimeout(31_000);
    const hostileFrom = logRows('animal-meeting').length;
    await addFigure(yard, THUG, { column: 12, row: 7 }, 'hostile');
    await place(yard.gm, THUG, 11, 7);
    const hp = { thug: hpOfFigure(THUG), passer: hpOfFigure(PASSER) };
    const [hostile] = await newRows('animal-meeting', hostileFrom);
    expect(hostile!.strangers?.join(' '), 'Wróg w spotkaniu').toContain(`${THUG} (hostile)`);
    expect(hostile!.decision?.action).not.toBe('bite');
    note('spotkanie: Wróg (odruch)', describe(hostile!));

    // Chwila na marsz psa, który postanowił podejść. Zauważony Wróg zakłada
    // „Przed walką” (runda 0, reguła stołu, nie psa) — ale walka nie rusza.
    await marek.page.waitForTimeout(5_000);
    const rounds = combatRounds();
    note('starcie po spotkaniu', rounds.length ? `rundy: ${rounds.join(', ')}` : 'brak');
    for (const round of rounds) expect(round, 'pies nie zaczyna walki').toBe(0);
    expect(messagesAfter(since).some((row) => row.text.includes('Kły'))).toBe(false);
    expect({ thug: hpOfFigure(THUG), passer: hpOfFigure(PASSER) }, 'PW obcych').toEqual(hp);
    note('głos psa poza walką', voiceFromDictionary(since).join(' | ') || '(milczał)');
    if (rounds.length > 0) await endFight(yard);
  });

  test('huk: strzał pana słychać od razu, a zdanie o nim trafia do najbliższej tury psa', async () => {
    test.setTimeout(5 * 60_000);
    await requireGateway();
    await setTemperament(mg, 'lękliwy', 'fearful');
    await place(yard.gm, OWNER, 5, 5);
    await place(yard.gm, DOG, 6, 6);
    await place(yard.gm, THUG, 10, 5);
    await place(yard.gm, PASSER, 15, 9);
    await startFight(yard, [OWNER, THUG, DOG]);
    await clientsSeeTurn(mg, marek);
    await closeNotices(marek.page);

    // Kowal strzela do Zbira — trafienie nie gra roli, liczy się huk.
    const noises = logRows('animal-noise').length;
    const since = lastMessageId();
    const gun = (
      JSON.parse(
        query<{ data: string }>('SELECT data FROM Character WHERE name = ?', OWNER)[0]!.data,
      ) as { weapons: { id: string; name: string }[] }
    ).weapons.find((row) => row.name === PISTOL);
    expect(gun, `${PISTOL} Kowala`).toBeDefined();
    scriptDice([5]);
    dataOf(
      await emitAck(await marek.socket(), 'attack:roll', {
        characterId: characterId(OWNER),
        attackerTokenId: figure(OWNER).id,
        targetTokenId: figure(THUG).id,
        request: { mode: 'single', weaponRowId: gun!.id },
      }),
      'attack:roll Kowal',
    );
    expect(pendingDice()).toBe('');
    // Trafienie (5 na kości) zostawia obrażenia w kubku Marka — rzuca je od razu,
    // cztery jedynki, żeby Zbir dotrwał do rany pana.
    await expect(marek.page.locator('.dice-cup-label')).toContainText('obrażenia');
    scriptDice([1, 1, 1, 1]);
    await shakeCup(marek.page);
    await expect.poll(pendingDice).toBe('');
    const [shot] = await newRows('animal-noise', noises, 1, 30_000);
    answeredByModel(shot!);
    expect(shot!.noise, 'zdanie o huku').toMatch(/strza/i);
    note('huk: strzał pana (model)', `${shot!.noise} → ${describe(shot!)} · ${shot!.tookMs} ms`);
    if (shot!.decision && (shot!.decision.sound !== 'none' || shot!.decision.body !== 'none')) {
      // Głos idzie od razu, w turze Kowala — nie czeka na turę psa.
      await expect.poll(() => dogLines(since).length, { message: 'głos psa po huku' }).toBe(1);
      expect(activeFigure()).toBe(OWNER);
    }
    voiceFromDictionary(since);

    await endPlayerTurn(marek);
    await expect.poll(activeFigure).toBe(THUG);
    const turns = logRows('animal').length;
    dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
    await expect.poll(activeFigure).toBe(DOG);
    const [turn] = await newRows('animal', turns);
    // Tura z modelem; huk z tury pana dotarł do jej promptu.
    expect(turn!.reflex, JSON.stringify(turn)).toBe(false);
    expect(turn!.heard?.join(' '), 'huk w turze psa').toMatch(/strza/i);
    note('tura po huku (model)', `${describe(turn!)} · słyszał: ${turn!.heard?.join('; ')}`);
    await expect.poll(activeFigure, { timeout: 60_000 }).toBe(OWNER);
    const after = logRows('animal').slice(turns);
    for (const row of after) expect(row.decision?.action, describe(row)).not.toBe('bite');
    voiceFromDictionary(since);
  });

  test('rana pana: lękliwy pies gryzie sprawcę mimo charakteru, a zdany „Zostań” wygrywa', async () => {
    test.setTimeout(6 * 60_000);
    await requireGateway();
    // Runda 2, tura Kowala po teście huku — oddaje ją bez strzału.
    await clientsSeeTurn(mg, marek);
    await endPlayerTurn(marek);
    await expect.poll(activeFigure).toBe(THUG);
    // Po huku pies mógł uciec daleko (model wybiera) — MG stawia go przy panu,
    // żeby zemsta zdążyła dobiec do Zbira w jednej turze.
    await place(yard.gm, DOG, 6, 6);

    // Zbir strzela do Kowala i zabiera mu PW.
    const since = lastMessageId();
    const noises = logRows('animal-noise').length;
    scriptDice([8]);
    const attack = dataOf<{ messageId: number }>(
      await emitAck(yard.gm, 'attack:roll', {
        attackerTokenId: figure(THUG).id,
        targetTokenId: figure(OWNER).id,
        request: { weaponRowId: 'statist-weapon', mode: 'single' },
      }),
      'attack:roll Zbir',
    );
    await noDodge(mg, attack.messageId, PISTOL);
    const hp = hpOf(OWNER);
    scriptDice([6, 6, 6, 6]);
    dataOf(
      await emitAck(yard.gm, 'character:roll', {
        attackerTokenId: figure(THUG).id,
        request: {
          kind: 'damage',
          weaponRowId: 'statist-weapon',
          attackMessageId: attack.messageId,
        },
        visibility: 'public',
      }),
      'character:roll obrażenia Zbira',
    );
    expect(pendingDice()).toBe('');
    await expect.poll(() => hpOf(OWNER), { message: 'PW Kowala' }).toBeLessThan(hp);
    const [shot] = await newRows('animal-noise', noises, 1, 30_000);
    answeredByModel(shot!);
    note('huk: Zbir strzela w pana (model)', `${shot!.noise} → ${describe(shot!)}`);

    // Tura psa: zemstę wymusza kod — model wybiera tylko głos.
    const turns = logRows('animal').length;
    const thugHp = hpOf(THUG);
    const bitten = lastMessageId();
    scriptDice([9]);
    dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
    await expect.poll(activeFigure).toBe(DOG);
    const bite = await rollAfter(bitten, 'Kły', 'roll');
    await noDodge(mg, bite.id, 'Kły');
    await expect
      .poll(() => hpOf(THUG), { timeout: 30_000, message: 'PW Zbira' })
      .toBeLessThan(thugHp);
    await expect.poll(activeFigure, { timeout: 60_000 }).toBe(OWNER);
    // Zbir stoi kilka metrów dalej: kod każe najpierw dobiec, potem ugryźć.
    const revenge = logRows('animal').slice(turns);
    const thug = figure(THUG).id;
    expect(revenge.length, 'kroki tury psa').toBeGreaterThan(0);
    for (const row of revenge) {
      expect(row.forced?.target, JSON.stringify(row)).toBe(thug);
      expect(['approach', 'bite'], JSON.stringify(row)).toContain(row.forced?.action);
      expect(row.decision?.action, JSON.stringify(row)).toBe(row.forced?.action);
    }
    expect(revenge.some((row) => row.decision?.action === 'bite')).toBe(true);
    // Dziennik pisze się w tle — krok 2 bywa zapisany przed krokiem 1.
    const first = revenge.find((row) => row.step === 1) ?? revenge[0]!;
    answeredByModel(first);
    expect(first.heard?.join(' '), 'strzał Zbira w turze psa').toMatch(/Zbir/);
    note('zemsta lękliwego (głos z modelu)', revenge.map(describe).join(' → '));

    // Runda 3: Kowal każe zostać i zdaje Test — rozkaz wygrywa z zemstą.
    await clientsSeeTurn(mg, marek);
    await closeNotices(marek.page);
    const asked = lastMessageId();
    await takeDog(marek, DOG);
    await order(marek, 'Zostań').click();
    await rollOrder(marek, asked, 8);
    await expect.poll(() => dogSheet(DOG).creature.order?.obeys).toBe(true);
    await endPlayerTurn(marek);
    await expect.poll(activeFigure).toBe(THUG);
    const calm = logRows('animal').length;
    const quiet = lastMessageId();
    dataOf(await emitAck(yard.gm, 'combat:next', {}), 'combat:next');
    await expect.poll(activeFigure).toBe(DOG);
    const [stay] = await newRows('animal', calm);
    expect(stay!.forced?.action, JSON.stringify(stay)).toBe('stay');
    expect(stay!.decision?.action).toBe('stay');
    // Od poprzedniej tury psa nikt nie strzelał — huk zużyty, nie wraca.
    expect(stay!.heard ?? []).toEqual([]);
    await expect.poll(activeFigure, { timeout: 60_000 }).toBe(OWNER);
    expect(messagesAfter(quiet).some((row) => row.text.includes('Kły'))).toBe(false);
    note('„Zostań” zdany (głos z modelu)', describe(stay!));
    note('głos psa w walce', voiceFromDictionary(since).join(' | ') || '(milczał)');
    await endFight(yard);
  });

  test('pamięć osób (88b): Zbir, który zranił pana, w pamięci psa; znajomego z pamięci ocenia model', async () => {
    test.setTimeout(4 * 60_000);
    await requireGateway();
    // Z poprzedniego testu: Zbir (statysta — `token:stat` daje mu kartę) zranił Kowala;
    // lękliwy pies się go boi i pamięta go po karcie, więc także na innej scenie.
    const thug = figure(THUG);
    expect(dogMemory(DOG).find((row) => row.label === THUG)).toMatchObject({
      who: thug.characterId ? `c:${thug.characterId}` : `t:${thug.id}`,
      feeling: 'fears',
      cause: 'hurt-owner',
    });
    const editor = await openDogMemory(mg, DOG);
    await expect(editor.getByRole('listitem').filter({ hasText: THUG })).toContainText('boi się');

    // MG dopisuje znajomego z karty kampanii: pies go lubi.
    const vet = 'Weterynarz 88';
    const vetCard = dataOf<{ id: string }>(
      await emitAck(yard.gm, 'character:create', { name: vet }),
      'character:create',
    ).id;
    await editor.getByLabel('Osoba', { exact: true }).selectOption({ label: vet });
    await editor.getByLabel('Uczucie', { exact: true }).selectOption({ label: 'lubi' });
    await editor.getByRole('button', { name: 'Zapamiętaj' }).click();
    await expect.poll(() => dogMemory(DOG).find((row) => row.label === vet)?.feeling).toBe('likes');
    await editor.getByRole('button', { name: 'Zamknij edytor' }).click();

    // Weterynarz wchodzi na podwórze (po przerwie spotkań) — kogoś z pamięci ocenia model.
    await mg.page.waitForTimeout(31_000);
    const since = lastMessageId();
    const meetings = logRows('animal-meeting').length;
    const vetToken = dataOf<{ id: string }>(
      await emitAck(yard.gm, 'token:create', {
        sceneId: yard.sceneId,
        name: vet,
        characterId: vetCard,
        x: 8 * 100,
        y: 8 * 100,
        hidden: true,
      }),
      `token:create ${vet}`,
    ).id;
    dataOf(
      await emitAck(yard.gm, 'token:update', { tokenId: vetToken, patch: { hidden: false } }),
      `odsłonięcie ${vet}`,
    );
    const [met] = await newRows('animal-meeting', meetings);
    answeredByModel(met!);
    expect(met!.strangers?.join(' '), 'znajomy w spotkaniu').toContain(`${vet} (neutral, likes)`);
    expect(['stay', 'approach', 'retreat', 'follow']).toContain(met!.decision?.action);
    note('spotkanie: znajomy, którego pies lubi (model)', `${describe(met!)} · ${met!.tookMs} ms`);
    await marek.page.waitForTimeout(3_000);
    note('głos psa przy znajomym', voiceFromDictionary(since).join(' | ') || '(milczał)');
  });

  test('spokój (88c): co pies robi sam z siebie — cztery charaktery na żywym modelu', async () => {
    test.setTimeout(8 * 60_000);
    await requireGateway();
    if (combatRounds().length > 0) await endFight(yard);
    // Skrzynia w smyczy pana; na podwórzu stoją też Przechodzień, Zbir i Weterynarz.
    dataOf(
      await emitAck(yard.gm, 'container:create', {
        sceneId: yard.sceneId,
        x: 8 * 100,
        y: 3 * 100,
        preset: 'chest',
      }),
      'container:create',
    );
    // „Zostań” z testu zemsty trzymałby psa przy samych gestach.
    dataOf(
      await emitAck(await marek.socket(), 'animal:command', {
        characterId: characterId(DOG),
        command: 'free',
      }),
      'animal:command free',
    );
    await place(yard.gm, OWNER, 5, 5);
    await place(yard.gm, DOG, 6, 5);
    const since = lastMessageId();
    const temperaments = [
      ['czujny', 'alert'],
      ['agresywny', 'aggressive'],
      ['lękliwy', 'fearful'],
      ['przylepny', 'clingy'],
    ] as const;
    for (const [label, value] of temperaments) {
      await setTemperament(mg, label, value);
      const from = logRows('animal-idle').length;
      scriptAnimalIdle(400);
      let rows: LogRow[];
      try {
        rows = await newRows('animal-idle', from, 3, 90_000);
      } finally {
        scriptAnimalIdle(null);
      }
      for (const row of rows.slice(0, 3)) {
        expect(row.spots?.length ?? 0, 'skrzynia w menu').toBeGreaterThan(0);
        expect(row.reflex, JSON.stringify(row)).toBe(false);
        expect(row.error, JSON.stringify(row)).toBeNull();
        for (const key of Object.keys(JSON.parse(row.raw) as Record<string, unknown>)) {
          expect(['act', 'target', 'sound'], `pole odpowiedzi ${key}`).toContain(key);
        }
      }
      note(
        `spokój: ${label} (model)`,
        rows
          .slice(0, 3)
          .map(
            (row) =>
              `${row.decision?.act}${row.targetLabel ? ` → ${row.targetLabel}` : ''}${
                row.decision?.sound && row.decision.sound !== 'none'
                  ? ` (${row.decision.sound})`
                  : ''
              } · ${row.tookMs} ms`,
          )
          .join(' | '),
      );
      // Dymek spokoju nie trafia na czat.
      await marek.page.waitForTimeout(2_000);
    }
    const idle =
      /ziewa|drapie się|przeciąga|otrząsa|tarza|obwąchuje|węszy przy|z ciekawością|przywitać/;
    expect(dogLines(since).filter((line) => idle.test(line.text))).toEqual([]);
    note('głos psa na czacie w tym czasie', voiceFromDictionary(since).join(' | ') || '(milczał)');
  });
});
