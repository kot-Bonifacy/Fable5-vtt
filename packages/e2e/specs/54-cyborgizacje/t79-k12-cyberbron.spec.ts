import type { APIRequestContext, Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  G,
  cardOf,
  chromeEntry,
  humanityDice,
  lastChatId,
  playerSocket,
  query,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { apiGm, characterId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79e1, konfiguracja **K12 — cyberbroń w walce** w kształcie docelowym
 * po bramce MG (`etap-79-chrom-weryfikacja.md`, wiersze REK-09, WEW-13, OPT-06
 * macierzy `chrom-macierz.md`; G3, G3b, decyzje MG z 05.12).
 *
 * Lena („Chrom REK-C”, Firefox) ma od MG Rosomaki w lewej ręce biologicznej,
 * Wampirki i Pistolet strzałkowy w cyberoku:
 *
 * - na karcie w „Używane → Ręce” stoją trzy wiersze cyberbroni z miejscem
 *   („w ręce”, „w ustach”, „w oku”), bez kosza i bez „Dobądź”;
 * - Rosomaki tną Rębajłę przy pistolecie w drugiej ręce (druga ręka wolna),
 *   a przy karabinie szturmowym (dwuręcznym) — odmowa `CHROME_HANDS_BUSY`
 *   i wyszarzony kafel paska; Wampirki gryzą mimo karabinu, z „Broń
 *   doskonałej jakości +1”;
 * - Pistolet strzałkowy strzela raz i przeładowuje się Akcją;
 * - MG daje Rosomakom Ulepszanie „Doskonała jakość” z karty (Chromium).
 *
 * Wysuwana broń, Wysuwana tarcza i Cyberdek z Wyposażenia — 79e2.
 */

const LENA = { player: 'Lena', card: 'Chrom REK-C' } as const;
const REBAJLO = CHROME_EXTRAS.npc.card;
const ROSOMAKI = chromeEntry('rosomaki');
const FANGS = chromeEntry('wampirki');
const EYE = chromeEntry('cyberoko');
const DART = chromeEntry('pistolet-strzalkowy');
const PISTOL = 'weapon.medium-pistol';
const RIFLE = 'weapon.assault-rifle';

type WeaponRow = {
  id: string;
  name: string;
  compendiumId?: string;
  ammoCurrent: number;
  ammoMax: number;
  upgrade?: string;
  chromeWeapon?: string;
};

test.describe
  .serial('t79 K12 cyberbroń: wiersz broni z wszczepu, wolna dłoń, Pistolet strzałkowy', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let gmApi: APIRequestContext;
  let lenaSocket: Socket;
  let mg: Actor;
  let lena: Actor;

  const weapons = (): WeaponRow[] => cardOf(LENA.card).weapons as WeaponRow[];
  const chromeRow = (key: string): WeaponRow => {
    const row = weapons().find((candidate) => candidate.chromeWeapon === key);
    if (!row) throw new Error(`E2E: brak wiersza cyberbroni ${key}`);
    return row;
  };
  const ones = (entry: ChromeEntry) => Array.from({ length: humanityDice(entry) }, () => 1);

  async function gmInstall(entry: ChromeEntry, bodySlot?: string): Promise<void> {
    scriptDice(ones(entry));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(LENA.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        ...(bodySlot ? { bodySlot } : {}),
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** MG kładzie Lenie do rąk jedną broń z katalogu (pistolet albo karabin). */
  async function holdWeapon(compendiumId: string, name: string): Promise<void> {
    const others = weapons().filter(
      (row) => !row.id.startsWith('chrome:') && !row.id.startsWith('bare-hands.'),
    );
    const id = `k12-${compendiumId.replace('weapon.', '')}`;
    const kept = weapons().filter((row) => !others.includes(row));
    const row = {
      id,
      name,
      notes: '',
      compendiumId,
      damage: '2k6',
      ammoCurrent: 1,
      ammoMax: 25,
      ammoType: 'Karabinowa',
      rof: '1',
    };
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(LENA.card),
        patch: { data: { weapons: [row, ...kept] } },
      }),
      `character:update ${name}`,
    );
    // Ręce ustawia wyłącznie `weapon:draw` (łata MG z `drawnWeaponRowIds` — FORBIDDEN).
    dataOf(
      await emitAck(lenaSocket, 'weapon:draw', {
        characterId: characterId(LENA.card),
        weaponRowId: id,
        mode: 'draw',
      }),
      `weapon:draw ${name}`,
    );
  }

  async function attack(weaponRowId: string) {
    const ack = await emitAck<{ messageId?: number }>(lenaSocket, 'attack:roll', {
      characterId: characterId(LENA.card),
      attackerTokenId: tokenOn(LENA.card).id,
      targetTokenId: tokenOn(REBAJLO).id,
      request: { weaponRowId, mode: 'single' },
    });
    // Etap 82: atak poza walką zakłada starcie „Przed walką”; ten spec jest
    // o cyberbroni, więc MG od razu odwołuje (jak „Odwołaj” na pasku).
    if (ack.ok) {
      const scene = queryOne<{ id: string }>('SELECT id FROM Scene WHERE name = ?', CHROME_SCENE)!;
      dataOf(await emitAck(gm, 'scene:view', { sceneId: scene.id }), 'scene:view');
      dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
    }
    return ack;
  }

  /** Karty ataku po `since` z rozbiciem rzutu. */
  const attackCards = (since: number) =>
    query<{ text: string; payload: string | null }>(
      'SELECT text, payload FROM ChatMessage WHERE id > ? ORDER BY id',
      since,
    ).map((row) => {
      const payload = (row.payload ? JSON.parse(row.payload) : {}) as {
        title?: string;
        breakdown?: { label: string; value: number }[];
      };
      return { ...payload, title: `${payload.title ?? ''} ${row.text}` };
    });

  async function equipped(): Promise<Locator> {
    const sheet = await openSheet(lena, LENA.card);
    await sheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const section = sheet.locator('[data-sheet-panel="equipped"]');
    await expect(section).toBeVisible();
    return section;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    gmApi = await apiGm();
    await gmInstall(ROSOMAKI, 'armLeft');
    await gmInstall(FANGS);
    await gmInstall(EYE, 'eyeRight');
    await gmInstall(DART, 'eyeRight');
    // Lena staje tuż przy Rębajle — Rosomaki i Wampirki sięgają na 2 m.
    const target = tokenOn(REBAJLO);
    dataOf(
      await emitAck(gm, 'token:move', {
        tokenId: tokenOn(LENA.card).id,
        x: target.x + G,
        y: target.y,
        final: true,
      }),
      'token:move Lena',
    );
    lenaSocket = (await playerSocket(gmApi, LENA.player)).socket;
    const seated = await seat(cast, [LENA.player], CHROME_SCENE);
    mg = seated.mg;
    lena = seated.players[0]!;
    for (const actor of [mg, lena]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    lenaSocket?.close();
    await gmApi?.dispose();
    await cast.closeAll();
  });

  test('K12 G3 trzy wszczepy-broni to trzy wiersze broni z typem z tabeli', () => {
    expect(chromeRow('rosomaki')).toMatchObject({
      name: ROSOMAKI.name,
      compendiumId: 'weapon.heavy-melee',
    });
    expect(chromeRow('wampirki').compendiumId).toBe('weapon.light-melee');
    expect(chromeRow('pistolet-strzalkowy')).toMatchObject({
      compendiumId: PISTOL,
      ammoCurrent: 1,
      ammoMax: 1,
    });
  });

  test('K12 karta gracza: cyberbroń w „Rękach” z miejscem, bez kosza i bez „Dobądź”', async () => {
    const section = await equipped();
    for (const [name, site] of [
      [ROSOMAKI.name, 'w ręce'],
      [FANGS.name, 'w ustach'],
      [DART.name, 'w oku'],
    ] as const) {
      const row = section.locator('tr.weapon-innate', { hasText: name });
      await expect(row, name).toBeVisible();
      await expect(row.locator('.weapon-ready-badge'), name).toHaveText(site);
      await expect(row.getByRole('button', { name: `Usuń: ${name}` })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Dobądź' })).toHaveCount(0);
    }
    await test.info().attach('karta Leny — cyberbroń w rękach', {
      body: await section.screenshot(),
      contentType: 'image/png',
    });
    await closeSheet(lena.page);
  });

  test('K12 druga ręka wolna: przy pistolecie Rosomaki tną, przy karabinie — odmowa', async () => {
    await holdWeapon(PISTOL, 'Pistolet Leny');
    const since = lastChatId();
    scriptDice([6, 6, 6, 6, 6]);
    const cut = await attack(chromeRow('rosomaki').id);
    expect(cut.ok, JSON.stringify(cut)).toBe(true);
    await expect
      .poll(() => attackCards(since).some((card) => (card.title ?? '').includes(ROSOMAKI.name)))
      .toBe(true);

    await holdWeapon(RIFLE, 'Karabin Leny');
    expect(await attack(chromeRow('rosomaki').id)).toEqual({
      ok: false,
      error: 'CHROME_HANDS_BUSY',
    });
    const section = await equipped();
    const row = section.locator('tr.weapon-innate', { hasText: ROSOMAKI.name });
    await expect(row.locator('.weapon-ready-badge')).toHaveText('ręce zajęte');
    await expect(row.getByRole('button', { name: 'Atak', exact: true })).toBeDisabled();
    await closeSheet(lena.page);
  });

  test('K12 WEW-13 Wampirki gryzą mimo karabinu — z premią doskonałej jakości', async () => {
    const since = lastChatId();
    scriptDice([6, 6, 6, 6, 6]);
    const bite = await attack(chromeRow('wampirki').id);
    expect(bite.ok, JSON.stringify(bite)).toBe(true);
    await expect
      .poll(() =>
        attackCards(since)
          .flatMap((card) => card.breakdown ?? [])
          .some((line) => line.label === 'Broń doskonałej jakości' && line.value === 1),
      )
      .toBe(true);
  });

  test('K12 OPT-06 Pistolet strzałkowy: jeden strzał, przeładowanie Akcją', async () => {
    scriptDice([6, 6, 6, 6, 6]);
    const shot = await attack(chromeRow('pistolet-strzalkowy').id);
    expect(shot.ok, JSON.stringify(shot)).toBe(true);
    await expect.poll(() => chromeRow('pistolet-strzalkowy').ammoCurrent).toBe(0);
    expect(await attack(chromeRow('pistolet-strzalkowy').id)).toMatchObject({ ok: false });
    dataOf(
      await emitAck(lenaSocket, 'weapon:reload', {
        characterId: characterId(LENA.card),
        weaponRowId: chromeRow('pistolet-strzalkowy').id,
      }),
      'weapon:reload',
    );
    await expect.poll(() => chromeRow('pistolet-strzalkowy').ammoCurrent).toBe(1);
  });

  test('K12 MG ulepsza Rosomaki na doskonałe z karty; gracz nie wyrzuci cyberbroni', async () => {
    const sheet = await openSheet(mg, LENA.card);
    await sheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    await sheet
      .getByRole('combobox', { name: `Ulepszenie Technika: ${ROSOMAKI.name}` })
      .selectOption('excellent');
    await expect.poll(() => chromeRow('rosomaki').upgrade).toBe('excellent');
    await closeSheet(mg.page);

    const dropped = await emitAck(lenaSocket, 'character:update', {
      characterId: characterId(LENA.card),
      patch: { data: { weapons: weapons().filter((row) => !row.id.startsWith('chrome:')) } },
    });
    expect(dropped).toEqual({ ok: false, error: 'ITEM_LOCKED' });
    expect(weapons().filter((row) => row.id.startsWith('chrome:'))).toHaveLength(3);
  });
});
