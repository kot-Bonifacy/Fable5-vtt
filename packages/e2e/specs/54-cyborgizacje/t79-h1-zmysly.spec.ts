import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  cardOf,
  chromeEntry,
  humanityDice,
  lastChatId,
  query,
  startFromChromeStart,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket, userIdOf } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79h1 — zmysły i powietrze z chromu (`etap-79-chrom-weryfikacja.md`,
 * wiersze WEW-10 i WEW-05 macierzy `chrom-macierz.md`; G10, G12).
 *
 * Edek („Chrom SYN-B”, Firefox) ma Radar/Sonar i Filtry nosowe. Rębajło (MG,
 * Chromium) stoi ukryty 16 m na wschód na pustej scenie „Poligon radaru”.
 *
 *  - G10: MG rusza Rębajłą — u Edka staje strzałka przy figurze i wiersz
 *    czatu „📡 Radar/Sonar: ruch — wschód”; drugi krok tego samego kontaktu
 *    nie pika (decyzja MG z 05.12: „nowy kontakt”);
 *  - G12: granat z gazem łzawiącym w Edka — Test pominięty („bez Testu —
 *    Filtry nosowe”), bez Urazu oka;
 *  - panel szczegółów Radaru na stronie „Cyborgizacje” mówi, co wszczep robi.
 *
 * G16 (Sieć wymaga Złączy) sprawdza `server/src/netrun.test.ts`, G11 (słuch
 * w Percepcji skradania) — `server/src/sneak.test.ts`.
 */

const EDEK = { player: 'Edek', card: 'Chrom SYN-B' } as const;
const REBAJLO = CHROME_EXTRAS.npc.card;
const SCENE = 'Poligon radaru';
const CELL = 100;
const RADAR = chromeEntry('radar-sonar');
const FILTERS = chromeEntry('filtry-nosowe');
const GRENADE_ROW = 'h1-granat';
const EDEK_AT = { x: 5 * CELL, y: 5 * CELL };
const REBAJLO_AT = { x: 13 * CELL, y: 5 * CELL };

test.describe.serial('t79 79h1: Radar/Sonar, Filtry nosowe', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let edek: Actor;
  let rebajloToken = '';

  async function gmInstall(entry: ChromeEntry): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(EDEK.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  const arrows = async () =>
    (
      (await edek.page.evaluate(() => window.__vttE2E?.counts().pixi ?? null)) as Record<
        string,
        number
      > | null
    )?.radarArrows ?? 0;

  const radarLines = () =>
    query<{ text: string }>(
      "SELECT text FROM ChatMessage WHERE kind = 'gmaction' AND text LIKE '📡%' ORDER BY id",
    ).map((row) => row.text);

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await gmInstall(RADAR);
    await gmInstall(FILTERS);

    // Rębajło: granat ręczny z gazem łzawiącym (s. 345–347).
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(REBAJLO),
        patch: {
          data: {
            weapons: [
              {
                id: GRENADE_ROW,
                name: 'Granat',
                notes: '',
                compendiumId: 'weapon.grenade',
                damage: '6k6',
                ammoCurrent: 0,
                ammoMax: 1,
                ammoType: '',
                rof: '1',
              },
            ],
            gear: [
              {
                id: 'h1-gaz',
                name: 'Amunicja z gazem łzawiącym · Granaty',
                notes: '',
                qty: 2,
                ammo: { ammoId: 'ammo.tear-gas', calibre: 'Granaty', pattern: 'grenade' },
              },
            ],
          },
        },
      }),
      'character:update granat Rębajły',
    );
    dataOf(
      await emitAck(gm, 'weapon:reload', {
        characterId: characterId(REBAJLO),
        weaponRowId: GRENADE_ROW,
        ammoId: 'ammo.tear-gas',
      }),
      'weapon:reload gaz',
    );

    const sceneId = dataOf<{ id: string }>(
      await emitAck(gm, 'scene:create', { name: SCENE }),
      'scene:create',
    ).id;
    dataOf(
      await emitAck(gm, 'scene:update', {
        sceneId,
        patch: { width: 2600, height: 1200, grid: { sizePx: CELL } },
      }),
      'scene:update',
    );
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: EDEK.card,
        ...EDEK_AT,
        characterId: characterId(EDEK.card),
        ownerId: userIdOf(EDEK.player),
      }),
      'token:create Edek',
    );
    rebajloToken = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: REBAJLO,
        ...REBAJLO_AT,
        characterId: characterId(REBAJLO),
        hidden: true,
      }),
      'token:create Rębajło',
    ).id;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');

    const seated = await seat(cast, [EDEK.player], SCENE);
    mg = seated.mg;
    edek = seated.players[0]!;
    for (const actor of [mg, edek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('WEW-10 G10 ukryty Rębajło rusza się: strzałka przy Edku i wiersz czatu', async () => {
    const before = radarLines().length;
    dataOf(
      await emitAck(gm, 'token:move', {
        tokenId: rebajloToken,
        x: REBAJLO_AT.x,
        y: REBAJLO_AT.y + CELL,
        final: true,
      }),
      'token:move Rębajło',
    );
    await expect.poll(arrows).toBeGreaterThan(0);
    await expect(edek.page.getByText('📡 Radar/Sonar: ruch — wschód')).toBeVisible();
    expect(radarLines().slice(before)).toEqual(['📡 Radar/Sonar: ruch — wschód']);
    // Edek dalej nie widzi Rębajły — radar nie zdradza figury.
    const tokens = await edek.store<{ tokens: Record<string, unknown> }>('token');
    expect(Object.keys(tokens?.tokens ?? {})).not.toContain(rebajloToken);
    await test.info().attach('mapa Edka — pik radaru', {
      body: await edek.page.screenshot(),
      contentType: 'image/png',
    });
    // Strzałka gaśnie sama.
    await expect.poll(arrows, { timeout: 10_000 }).toBe(0);
  });

  test('WEW-10 drugi krok tego samego kontaktu nie pika', async () => {
    const before = radarLines().length;
    dataOf(
      await emitAck(gm, 'token:move', {
        tokenId: rebajloToken,
        x: REBAJLO_AT.x,
        y: REBAJLO_AT.y,
        final: true,
      }),
      'token:move Rębajło z powrotem',
    );
    await edek.page.waitForTimeout(1000);
    expect(radarLines().length).toBe(before);
    expect(await arrows()).toBe(0);
  });

  test('WEW-05 G12 granat z gazem łzawiącym: Edek z Filtrami bez Testu i bez Urazu oka', async () => {
    const since = lastChatId();
    // Rzut granatem 5 (+20 sytuacyjnie — trafia); Edek nie rzuca nic.
    scriptDice([5]);
    dataOf(
      await emitAck(gm, 'attack:roll', {
        characterId: characterId(REBAJLO),
        attackerTokenId: rebajloToken,
        targetPoint: { x: EDEK_AT.x + CELL / 2, y: EDEK_AT.y + CELL / 2 },
        request: { weaponRowId: GRENADE_ROW, mode: 'single', modifier: 20 },
      }),
      'attack:roll granat z gazem',
    );
    expect(pendingDice()).toBe('');
    const payloads = query<{ payload: string }>(
      "SELECT payload FROM ChatMessage WHERE id > ? AND kind IN ('roll', 'gmroll') ORDER BY id",
      since,
    ).map((row) => row.payload);
    expect(payloads.join(' ')).toContain('bez Testu — Filtry nosowe');
    const injuries = (cardOf(EDEK.card) as unknown as { criticalInjuries?: unknown[] })
      .criticalInjuries;
    expect(injuries ?? []).toEqual([]);
  });

  test('WEW-10 panel szczegółów Radaru na stronie Cyborgizacje mówi, co robi', async () => {
    const sheet = await openSheet(edek, EDEK.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await sheet.getByRole('button', { name: /^Radar\/Sonar — / }).click();
    await expect(sheet).toContainText('pik i kierunek ruchu niewidzianej figury do 50 m');
    await test.info().attach('karta Edka — Radar/Sonar', {
      body: await sheet.screenshot(),
      contentType: 'image/png',
    });
    for (const actor of [mg, edek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
