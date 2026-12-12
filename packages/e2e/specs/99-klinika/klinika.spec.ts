import { join } from 'node:path';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { apiGm, characterId, cookieHeader, userId } from '../../fixtures/nocna-zmiana.ts';
import { query, queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, shakeCup } from '../../fixtures/table.ts';
import {
  lastMessageId,
  messageAfter,
  openSheet,
  closeSheet,
  rollById,
} from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Tymczasowe oględziny (28.11, etap 66h1): scena przykładowa „Klinika
 * weterynaryjna”. MG (Chromium) zakłada ją z „Przykładowych”, Iskra (Ola,
 * Firefox) stoi na ulicy, wchodzi na salę operacyjną i stabilizuje Kolca.
 */

const SCENE = 'Klinika weterynaryjna';
const G = 64;
const SHOTS = process.env.KLINIKA_SHOTS ?? join(MEASUREMENTS_DIR, 'ogledziny', 'klinika-');
const cell = (x: number, y: number) => ({ x: x * G, y: y * G });
const corner = (x: number, y: number) => ({ x: (x - 0.5) * G, y: (y - 0.5) * G });

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };
function dataOf<T>(ack: unknown, what: string): T {
  const typed = ack as Ack<T>;
  if (!typed.ok) throw new Error(`E2E: ${what}: ${JSON.stringify(ack)}`);
  return typed.data;
}
const tokenRow = (name: string) =>
  queryOne<{ id: string; characterId: string; statuses: string }>(
    'SELECT t.id, t.characterId, t.statuses FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    SCENE,
    name,
  )!;
const cardOf = (name: string) =>
  JSON.parse(
    queryOne<{ data: string }>(
      'SELECT data FROM Character WHERE id = ?',
      tokenRow(name).characterId,
    )!.data,
  ) as Record<string, unknown> & {
    hpCurrent: number;
    criticalInjuries: { name: string }[];
    recovery: { stabilized?: boolean };
    medicine: Record<string, number>;
    pharmaPicks: string[];
  };
const log = (label: string, value: unknown) =>
  console.log(`[klinika] ${label}: ${JSON.stringify(value)}`);

test.describe.serial('Klinika weterynaryjna — oględziny', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let ola: Actor;
  let sceneId = '';

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(4 * 60_000);
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    gm = socket!;
    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'klinika-weterynaryjna' }),
      'scene:from-template',
    );
    log('braki kompendium', created.missing);
    expect(created.missing).toEqual([]);
    sceneId = created.sceneId;
    dataOf(
      await emitAck(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        ...corner(7.5, 22.5),
        ownerId: userId('Ola'),
        characterId: characterId('Iskra'),
      }),
      'token:create (Iskra)',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    ({
      mg,
      players: [ola],
    } = (await seat(cast, ['Ola'], SCENE)) as { mg: Actor; players: [Actor] });
    ola.page.setDefaultTimeout(15_000);
    await closeNotices(mg.page);
    await closeNotices(ola.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('1. MG: cała klinika na mapie, karty obsady z wzorca', async () => {
    await centreCamera(mg.page, cell(8, 12));
    await mg.page.waitForTimeout(1500);
    await mg.page.screenshot({ path: `${SHOTS}1-mg-mapa.png` });
    const names = query<{ name: string }>(
      'SELECT t.name FROM Token t WHERE t.sceneId = ? ORDER BY t.name',
      sceneId,
    ).map((row) => row.name);
    log('figury', names);
    expect(names).toEqual(
      expect.arrayContaining(['Doktor Wróbel', 'Mira', 'Tadeusz Grzyb', 'Kolec', 'Iskra']),
    );
    const wrobel = cardOf('Doktor Wróbel');
    log('Wróbel', { medicine: wrobel.medicine, pharma: wrobel.pharmaPicks });
    expect(wrobel.medicine).toEqual({ surgery: 4, pharma: 2, cryo: 2 });
    const kolec = cardOf('Kolec');
    log('Kolec', {
      hp: kolec.hpCurrent,
      rany: kolec.criticalInjuries.map((row) => row.name),
      statusy: tokenRow('Kolec').statuses,
    });
    expect(kolec.hpCurrent).toBe(6);
    expect(kolec.criticalInjuries).toHaveLength(2);
    const region = await openSheet(mg, 'Kolec');
    await mg.page.waitForTimeout(800);
    await mg.page.screenshot({ path: `${SHOTS}2-mg-karta-kolca.png` });
    log('karta Kolca', (await region.innerText()).slice(0, 600));
    await closeSheet(mg.page);
  });

  test('2. gracz na ulicy: noc, neon wejścia, bez notatek MG i zamków', async () => {
    await centreCamera(ola.page, cell(7.5, 19));
    await ola.page.waitForTimeout(1500);
    await ola.page.screenshot({ path: `${SHOTS}3-gracz-ulica.png` });
    const seen = JSON.stringify(await ola.store('scene'));
    for (const secret of ['lockRule', 'KLINIKA „ŁAPA I CHROM”', 'HAKI NA ZLECENIA']) {
      expect(seen.includes(secret), secret).toBe(false);
    }
  });

  test('3. Iskra na sali operacyjnej: Ustabilizowanie Kolca z paska akcji', async () => {
    const iskra = tokenRow('Iskra');
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: iskra.id, ...corner(8.5, 6.5), final: true }),
      'token:move (przy stole)',
    );
    await centreCamera(ola.page, cell(9, 6));
    await ola.page.waitForTimeout(1500);
    await ola.page.screenshot({ path: `${SHOTS}4-gracz-sala.png` });
    const page = ola.page;
    await page.keyboard.press('Escape');
    await clickOnMap(page, cell(8.5, 6.5));
    const slot = page.locator('.hud-slot', {
      has: page.locator('.hud-slot-label', { hasText: 'Ustabilizowanie' }),
    });
    await expect(slot).toBeVisible();
    await slot.click();
    const rows = page.locator('.combat-picker-row');
    await expect(rows.filter({ hasText: 'Kolec' })).toBeVisible({ timeout: 5_000 });
    log('pacjenci', await rows.locator('.combat-picker-name').allTextContents());
    await page.screenshot({ path: `${SHOTS}5-gracz-pacjenci.png` });
    await rows.filter({ hasText: 'Kolec' }).getByRole('button', { name: 'Ustabilizuj' }).click();
    scriptDice([9]);
    const mark = lastMessageId();
    await shakeCup(page);
    await expect
      .poll(() => messageAfter(mark, 'Ustabilizowanie')?.id ?? 0, { timeout: 20_000 })
      .toBeGreaterThan(0);
    const roll = rollById(messageAfter(mark, 'Ustabilizowanie')!.id);
    log('rzut', roll);
    expect(pendingDice()).toBe('');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${SHOTS}6-gracz-po-rzucie.png` });
    log('Kolec ustabilizowany', cardOf('Kolec').recovery.stabilized ?? false);
  });
});
