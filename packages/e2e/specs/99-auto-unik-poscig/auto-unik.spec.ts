import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { queryOne } from '../../fixtures/db.ts';
import { campaignId, characterId } from '../../fixtures/nocna-zmiana.ts';
import { MG_ENGINE, PLAYER_ENGINE } from '../../fixtures/regresja.ts';
import {
  ROLES,
  dataOf,
  gmSocket,
  keepPartyOnScene,
  startFromRoleStart,
  userIdOf,
} from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation } from '../../fixtures/table.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * Tymczasowe oględziny (24.11, MG): automatyczny Unik w scenie pościgu —
 * figura pieszo, pasażer, kierowca — i przełącznik w menu kubka (Firefox).
 */

const NOMAD = ROLES.nomad;
const SCENE = 'Reklamacja';
const SHOTS =
  'C:/Users/pawel/AppData/Local/Temp/claude/ca83eaeb1d0197b4/d8ec6beb-bb86-4626-975b-f3a571aba3fd/scratchpad/';

interface Placed {
  id: string;
  name: string;
  x: number;
  y: number;
}
interface Attack {
  hit?: boolean;
  evaded?: boolean;
  evasionPending?: string[];
  autoEvasion?: string[];
  detail?: string;
}

const tokenIdOf = (name: string): string => {
  const row = queryOne<{ id: string }>(
    'SELECT t.id FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  );
  if (!row) throw new Error(`E2E: no token "${name}"`);
  return row.id;
};
const attackOf = (messageId: number): Attack => {
  const row = queryOne<{ payload: string }>(
    'SELECT payload FROM ChatMessage WHERE id = ?',
    messageId,
  );
  return (JSON.parse(row!.payload) as { attack: Attack }).attack;
};
const autoDodgeOf = (id: string) =>
  (
    JSON.parse(queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', id)!.data) as {
      autoDodge?: boolean;
    }
  ).autoDodge;

test.describe.serial('Automatyczny Unik w pościgu (Firefox)', () => {
  let mg: Actor;
  let damian: Actor;
  let gm: Socket;
  let sceneId = '';
  let kombi: Placed;
  let koleina = '';
  let kamienChar = '';
  let pistol = '';

  const log = (label: string, value: unknown) =>
    console.log(`[auto-unik] ${label}: ${JSON.stringify(value)}`);
  const cup = () => damian.page.locator('.dice-cup');
  const menu = () => damian.page.locator('.dice-cup-menu');
  const shot = (name: string) => damian.page.screenshot({ path: `${SHOTS}auto-unik-${name}.png` });

  /** Kamień strzela z furgonu w Koleinę: trafienie 9, Unik Koleiny 8. */
  const fire = async (label: string): Promise<{ id: number; attack: Attack }> => {
    scriptDice([9, 8, 8, 8]);
    const ack = await emitAck<{ messageId?: number }>(gm, 'attack:roll', {
      characterId: kamienChar,
      targetTokenId: koleina,
      request: { mode: 'single', weaponRowId: pistol },
    });
    log(`${label} — ack`, ack);
    expect(ack.ok).toBe(true);
    const row = queryOne<{ id: number }>(
      "SELECT id FROM ChatMessage WHERE kind = 'roll' ORDER BY id DESC LIMIT 1",
    )!;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const attack = attackOf(row.id);
    log(`${label} — karta`, {
      hit: attack.hit,
      evaded: attack.evaded,
      evasionPending: attack.evasionPending,
      autoEvasion: attack.autoEvasion,
      detail: attack.detail,
    });
    return { id: row.id, attack };
  };
  const openMenu = async () => {
    await cup().click({ button: 'right', position: { x: 26, y: 26 } });
    await expect(menu()).toBeVisible();
  };

  test.beforeAll(async ({ cast }) => {
    await startFromRoleStart();
    test.setTimeout(4 * 60_000);
    cast.viewport = { width: 1600, height: 1000 };
    mg = await cast.mg(MG_ENGINE);
    damian = await cast.gracz(
      NOMAD.player,
      PLAYER_ENGINE,
      await createInvitation(mg, campaignId(), NOMAD.player),
    );
    gm = await gmSocket();

    sceneId = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'reklamacja' }),
      'scene:from-template',
    ).sceneId;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    await closeNotices(mg.page);
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, SCENE).getByRole('button', { name: 'Pokaż' }).click();
    await expect
      .poll(async () => (await mg.store<{ vehicles: Placed[] }>('chase')).vehicles.length)
      .toBe(3);
    kombi = (await mg.store<{ vehicles: Placed[] }>('chase')).vehicles.find(
      (row) => row.name === 'Kombi z dziupli',
    )!;

    // REF 8 — bez niego Unik przed pociskiem nie przysługuje (s. 169).
    const card = characterId(NOMAD.card);
    const current = JSON.parse(
      queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', card)!.data,
    ) as { stats: Record<string, number> };
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: card,
        patch: { data: { stats: { ...current.stats, ref: 8 } } },
      }),
      'character:update REF 8',
    );
    // Drużyna przyszła na start sceny (29.11) — MG zdejmuje ją i stawia Koleinę sam.
    await keepPartyOnScene(gm, sceneId, []);
    koleina = dataOf<{ id: string }>(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: NOMAD.card,
        characterId: card,
        ownerId: userIdOf(NOMAD.player),
        x: kombi.x + 300,
        y: kombi.y + 450,
      }),
      'token:create',
    ).id;
    const kamien = queryOne<{ characterId: string }>(
      'SELECT characterId FROM Token WHERE id = ?',
      tokenIdOf('Kamień'),
    )!;
    kamienChar = kamien.characterId;
    const weapons = (
      JSON.parse(
        queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', kamienChar)!.data,
      ) as { weapons: { id: string; name: string }[] }
    ).weapons;
    log(
      'broń Kamienia',
      weapons.map((w) => w.name),
    );
    pistol = (weapons.find((w) => /pistolet/i.test(w.name)) ?? weapons[0]!).id;
    await closeNotices(damian.page);
    await damian.page.addStyleTag({ content: '.dice-cup { animation: none !important; }' });
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('menu kubka: przełącznik widoczny i domyślnie zaznaczony', async () => {
    await expect(cup()).toBeVisible();
    await openMenu();
    const dodge = menu().getByLabel('Unik i Odskok automatycznie');
    await expect(dodge).toBeChecked();
    log('dymek przełącznika', await menu().locator('.dice-cup-menu-check').getAttribute('title'));
    await shot('1-menu');
    await damian.page.keyboard.press('Escape');
    expect(autoDodgeOf(characterId(NOMAD.card))).toBeUndefined();
  });

  test('pieszo na jezdni: serwer sam rzuca Unik', async () => {
    const { attack } = await fire('pieszo, auto');
    expect(attack.hit).toBe(true);
    expect(attack.evaded).toBe(true);
    expect(attack.detail).toContain('Unik');
    await shot('2-pieszo-auto');
  });

  test('pasażer w kombi: serwer sam rzuca Unik', async () => {
    dataOf(
      await emitAck(gm, 'vehicle:seat', { tokenId: koleina, sceneVehicleId: kombi.id, seat: 1 }),
      'vehicle:seat pasażer',
    );
    const { attack } = await fire('pasażer, auto');
    expect(attack.evaded).toBe(true);
    await shot('3-pasazer-auto');
  });

  test('kierowca kombi: serwer sam rzuca Unik', async () => {
    dataOf(
      await emitAck(gm, 'vehicle:seat', { tokenId: koleina, sceneVehicleId: kombi.id, seat: 0 }),
      'vehicle:seat kierowca',
    );
    const { attack } = await fire('kierowca, auto');
    expect(attack.evaded).toBe(true);
    await shot('4-kierowca-auto');
  });

  test('wyłączony w kubku: Unik czeka na kubek gracza, klik w kubek go rzuca', async () => {
    await openMenu();
    await menu().getByLabel('Unik i Odskok automatycznie').uncheck();
    await expect.poll(() => autoDodgeOf(characterId(NOMAD.card))).toBe(false);
    await damian.page.keyboard.press('Escape');
    const { id, attack } = await fire('kierowca, ręcznie');
    expect(attack.evaded).toBeFalsy();
    expect(attack.autoEvasion).toBeUndefined();
    expect(attack.evasionPending).toEqual([koleina]);
    await expect(cup()).toHaveClass(/dice-cup--dodge/);
    log('etykieta kubka', await damian.page.locator('.dice-cup-label').textContent());
    await shot('5-reczny-wezwanie');
    scriptDice([8]);
    await cup().click({ position: { x: 26, y: 26 } });
    await expect.poll(() => attackOf(id).evaded ?? false, { timeout: 15_000 }).toBe(true);
    log('po kliknięciu kubka', attackOf(id).detail);
    await shot('6-reczny-po-rzucie');
  });

  test('ponownie włączony: wraca automat', async () => {
    await openMenu();
    await menu().getByLabel('Unik i Odskok automatycznie').check();
    await expect.poll(() => autoDodgeOf(characterId(NOMAD.card))).toBe(true);
    await damian.page.keyboard.press('Escape');
    const { attack } = await fire('kierowca, auto znowu');
    expect(attack.evaded).toBe(true);
    log('błędy konsoli gracza', damian.unexpectedErrors());
  });
});
