import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  cardOf,
  chromeEntry,
  humanityDice,
  lastChatId,
  query,
  rollCardAfter,
  rowsOf,
  startFromChromeStart,
  type ChromeEntry,
  type RollCard,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket, userIdOf } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';
import type { CyberwareBodySlot } from '../../../shared/src/index.ts';

/**
 * Etap 79g2, konfiguracja **K17 — EMP wyłącza chrom** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-11, SYN-07 i NOG-11 macierzy `chrom-macierz.md`; G2, #90 naprawiony).
 *
 * Edek („Chrom SYN-B”, Firefox) jest Poważnie ranny i ma Sprzęg z Gniazdem
 * czipów, Edytorem bólu i Kerenzikovem, prawą Cyberrękę z Rosomakami i Pancerz
 * podskórny. Rębajło (MG, Chromium) rzuca w niego granatem z Amunicją EMP na
 * pustej scenie „Poligon EMP” (bez ścian, nikt inny w obszarze). Kości ze
 * skryptu: Edek oblewa Cyberinżynierię, a los pada na Sprzęg i Cyberrękę.
 *
 *  - Sprzęg gaśnie z opcjami (decyzja MG z 05.12): Edytor bólu nie zawiesza
 *    już kary Poważnie rannego (D2), Kerenzikov nie liczy się w Inicjatywie;
 *  - Cyberręka gaśnie z Rosomakami: atak nimi — odmowa `CHROME_EMP_OFF`;
 *  - Pancerz podskórny jest odporny — nie trafia do losowania, OB stoi;
 *  - strona „Cyborgizacje” gracza pokazuje linię „EMP” i przygaszone kratki;
 *  - zdjęcie statusu EMP ręką MG oddaje chrom.
 */

const EDEK = { player: 'Edek', card: 'Chrom SYN-B' } as const;
const REBAJLO = CHROME_EXTRAS.npc.card;
const SCENE = 'Poligon EMP';
const CELL = 100;
const NEURAL = chromeEntry('sprzeg-neuralny');
const SOCKET = chromeEntry('gniazdo-czipow');
const PAIN_EDITOR = chromeEntry('edytor-bolu');
const KERENZIKOV = chromeEntry('kerenzikov');
const ARM = chromeEntry('cyberreka');
const WOLVERS = chromeEntry('rosomaki');
const SUBDERMAL = chromeEntry('pancerz-podskorny');
const GRENADE_ROW = 'k17-granat';
/** 15 z 40 PW — Poważnie ranny (s. 220), jak w K13. */
const SERIOUS_HP = 15;
/** Edek w środku obszaru; Rębajło 8 kratek dalej — poza kwadratem 10 × 10 m, w zasięgu rzutu. */
const EDEK_AT = { x: 5 * CELL, y: 5 * CELL };
const REBAJLO_AT = { x: 13 * CELL, y: 5 * CELL };

interface ChromeRowLite {
  id: string;
  name: string;
  compendiumId?: string;
  foundation?: boolean;
}

test.describe.serial('t79 K17 EMP: wyłączony chrom traci skutek do zejścia statusu', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let edek: Actor;
  let edekToken = '';
  let rebajloToken = '';

  const edekCard = () => cardOf(EDEK.card);
  const empOff = () => (edekCard() as unknown as { empOff?: { rowIds: string[] } | null }).empOff;

  async function gmInstall(entry: ChromeEntry, bodySlot?: CyberwareBodySlot): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(EDEK.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        ...(bodySlot ? { bodySlot } : {}),
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  async function rollReflexes(face: number): Promise<RollCard> {
    const since = lastChatId();
    scriptDice([face]);
    dataOf(
      await emitAck(gm, 'character:roll', {
        characterId: characterId(EDEK.card),
        request: { kind: 'stat', statId: 'ref' },
        visibility: 'public',
      }),
      'character:roll ref',
    );
    const card = await rollCardAfter(since, '');
    expect(pendingDice()).toBe('');
    return card;
  }

  const rowsOfKind = (card: RollCard) =>
    (card.breakdown ?? []).map((row) => `${row.label} ${row.value > 0 ? '+' : ''}${row.value}`);

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await gmInstall(NEURAL, 'neural');
    await gmInstall(SOCKET, 'neural');
    await gmInstall(PAIN_EDITOR, 'neural');
    await gmInstall(KERENZIKOV, 'neural');
    await gmInstall(ARM, 'armRight');
    await gmInstall(WOLVERS, 'armRight');
    await gmInstall(SUBDERMAL);
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(EDEK.card),
        patch: { data: { hpCurrent: SERIOUS_HP } },
      }),
      'character:update PW Edka',
    );

    // Rębajło: granat ręczny z zapasem granatów EMP (s. 345–347).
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
                id: 'k17-emp',
                name: 'Amunicja EMP · Granaty',
                notes: '',
                qty: 2,
                ammo: { ammoId: 'ammo.emp', calibre: 'Granaty', pattern: 'grenade' },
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
        ammoId: 'ammo.emp',
      }),
      'weapon:reload EMP',
    );

    // Pusta scena — bez ścian i bez innych figur w obszarze wybuchu.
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
    edekToken = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: EDEK.card,
        ...EDEK_AT,
        characterId: characterId(EDEK.card),
        ownerId: userIdOf(EDEK.player),
      }),
      'token:create Edek',
    ).id;
    rebajloToken = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: REBAJLO,
        ...REBAJLO_AT,
        characterId: characterId(REBAJLO),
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

  test('K17 przed impulsem: Edytor bólu zawiesza karę, chrom działa', async () => {
    const card = await rollReflexes(5);
    const rows = rowsOfKind(card);
    expect(rows).toContain('Poważnie ranny -2');
    expect(rows).toContain('Edytor bólu +2');
    expect(empOff() ?? null).toBe(null);
  });

  test('K17 PRZ-11 granat EMP: Sprzęg i Cyberręka gasną z opcjami, pancerz z chromu odporny', async () => {
    // Pula losowania w kolejności karty — bez pancerza z chromu (decyzja MG z 05.12).
    const rows = (edekCard().cyberware as unknown as ChromeRowLite[]).filter(
      (row) => row.compendiumId !== SUBDERMAL.id,
    );
    const linkAt = rows.findIndex((row) => row.compendiumId === NEURAL.id);
    const neuralIds = new Set(
      [NEURAL, SOCKET, PAIN_EDITOR, KERENZIKOV].map((entry) => entry.id as string),
    );
    const rest = rows.filter((row) => !neuralIds.has(row.compendiumId ?? ''));
    const armAt = rest.findIndex((row) => row.compendiumId === ARM.id);
    expect(linkAt).toBeGreaterThanOrEqual(0);
    expect(armAt).toBeGreaterThanOrEqual(0);

    const since = lastChatId();
    // Rzut granatem 5 (+20 sytuacyjnie — trafia), Test Cyberinżynierii Edka 1
    // (oblany), los: Sprzęg, potem Cyberręka.
    scriptDice([5, 1, linkAt + 1, armAt + 1]);
    dataOf(
      await emitAck(gm, 'attack:roll', {
        characterId: characterId(REBAJLO),
        attackerTokenId: rebajloToken,
        targetPoint: { x: EDEK_AT.x + CELL / 2, y: EDEK_AT.y + CELL / 2 },
        request: { weaponRowId: GRENADE_ROW, mode: 'single', modifier: 20 },
      }),
      'attack:roll granat EMP',
    );
    expect(pendingDice()).toBe('');
    // Etap 82: granat w Edka założył starcie „Przed walką”; spec jest o EMP,
    // więc MG je odwołuje (jak „Odwołaj” na pasku) — inaczej Edek stoi.
    dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');

    const link = rows[linkAt]!;
    const arm = rest[armAt]!;
    await expect.poll(() => empOff()?.rowIds ?? []).toEqual([link.id, arm.id]);

    // Karta skutku nazywa podstawy razem z opcjami.
    const payloads = query<{ payload: string }>(
      "SELECT payload FROM ChatMessage WHERE id > ? AND kind = 'damage' ORDER BY id",
      since,
    ).map((row) => row.payload);
    const notes = payloads.join(' ');
    expect(notes).toContain('Sprzęg neuralny z opcjami');
    expect(notes).toContain('Cyberręka (prawa) z opcjami');

    // Pancerz podskórny dalej z OB 11 na głowie i korpusie.
    const plating = (edekCard().armor as unknown as { id: string; spCurrent: number }[]).filter(
      (row) => row.id.startsWith('chrome:'),
    );
    expect(plating.map((row) => row.spCurrent)).toEqual([11, 11]);
    const token = query<{ statuses: string }>('SELECT statuses FROM Token WHERE id = ?', edekToken);
    expect(JSON.parse(token[0]!.statuses)).toContain('emp');
  });

  test('K17 D2 Edytor bólu pod EMP: kara Poważnie rannego wraca do rzutu', async () => {
    const card = await rollReflexes(5);
    const rows = rowsOfKind(card);
    expect(rows).toContain('Poważnie ranny -2');
    expect(rows.some((row) => row.startsWith('Edytor bólu'))).toBe(false);
    expect(card.total).toBe(9);
  });

  test('K17 Rosomaki w wyłączonej ręce: atak — odmowa CHROME_EMP_OFF', async () => {
    const wolvers = rowsOf(edekCard(), 'rosomaki')[0]!;
    const socket = await edek.socket();
    expect(
      await emitAck(socket, 'attack:roll', {
        characterId: characterId(EDEK.card),
        attackerTokenId: edekToken,
        targetTokenId: rebajloToken,
        request: { weaponRowId: `chrome:${wolvers.id}`, mode: 'single' },
      }),
    ).toMatchObject({ ok: false, error: 'CHROME_EMP_OFF' });
  });

  test('K17 karta gracza: linia „EMP” i przygaszone kratki na stronie Cyborgizacje', async () => {
    const sheet = await openSheet(edek, EDEK.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    const line = sheet.locator('.cw-emp');
    await expect(line).toContainText('Sprzęg neuralny z opcjami');
    await expect(line).toContainText('Cyberręka (prawa) z opcjami');
    await expect(
      sheet.getByRole('button', { name: /^Kerenzikov — .*wyłączone przez EMP/ }),
    ).toBeVisible();
    await expect(
      sheet.getByRole('button', { name: /^Rosomaki — .*wyłączone przez EMP/ }),
    ).toBeVisible();
    await test.info().attach('karta Edka — chrom wyłączony EMP', {
      body: await sheet.screenshot(),
      contentType: 'image/png',
    });
  });

  test('K17 MG zdejmuje status EMP: chrom wraca, Edytor bólu znów zawiesza karę', async () => {
    dataOf(
      await emitAck(gm, 'token:effect', { tokenId: edekToken, statusId: 'emp', active: false }),
      'token:effect emp off',
    );
    await expect.poll(() => empOff() ?? null).toBe(null);
    const card = await rollReflexes(5);
    expect(rowsOfKind(card)).toContain('Edytor bólu +2');
    await expect(edek.page.locator('.cw-emp')).toHaveCount(0);

    for (const actor of [mg, edek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
