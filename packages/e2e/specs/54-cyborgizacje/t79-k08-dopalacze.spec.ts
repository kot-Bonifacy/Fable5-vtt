import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
  PRICE_SCALE,
  bringToDoctor,
  cardOf,
  centreOfFigure,
  chromeEntry,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  humanityDice,
  lastChatId,
  openClinic,
  query,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { sceneByName, seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { centreCamera, clickOnMap } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';
import type { CyberwareBodySlot } from '../../../shared/src/index.ts';

/**
 * Etap 79f, konfiguracja **K08 — dopalacze prędkości** (`etap-79-chrom-weryfikacja.md`,
 * G5 z bramki MG; wiersze SYN-09, SYN-11, PRZ-05 macierzy `chrom-macierz.md`).
 *
 * - **PRZ-05** — „naraz tylko jeden rodzaj dopalacza prędkości” (s. 359):
 *   Dorota („Chrom SYN-A”, gracz — Firefox) z Kerenzikovem widzi Sandevistana
 *   wyszarzonego w oknie Doktor Wróbel, a serwer odmawia `SPEEDWARE_TAKEN` (werdykt
 *   Kompendium — test `shared`: wpis stoi ponad poziomem sklepu kampanii).
 * - **SYN-11 Sandevistan** (decyzje MG z 05.12): kafel „Sandevistan” w Akcjach
 *   belki. Poza walką i przed własnym rzutem Inicjatywy włącza się bez Akcji, a +3
 *   wchodzi do tego rzutu; po rzucie — za Akcję w swojej turze. Minuta działania,
 *   godzina przerwy (zegar świata — `cyberware.test.ts` › „etap 79f”).
 *
 * MG (Chromium) wszczepia i zdejmuje stan gniazdem, gracz klika belkę.
 */

const DOROTA = { player: 'Dorota', card: 'Chrom SYN-A' } as const;
const NEURAL = chromeEntry('sprzeg-neuralny');
const KERENZIKOV = chromeEntry('kerenzikov');
const SANDEVISTAN = chromeEntry('sandevistan');
const FOE = 'Rębajło';

type SandevistanState = { on: boolean; expiresAtRound?: number; readyAtMinute?: number } | null;
type View = {
  combatants: {
    id: string;
    tokenId: string;
    initiative: number | null;
    turn?: { resources: { id: string; used: number }[] } | null;
  }[];
};

test.describe.serial('t79 K08 dopalacze: jeden rodzaj, Sandevistan z belki i w Inicjatywie', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let dorota: Actor;

  const dorotaCard = () => cardOf(DOROTA.card);
  const sandevistan = () =>
    (dorotaCard() as unknown as { sandevistan: SandevistanState }).sandevistan;
  const reset = async () =>
    dataOf(
      await emitAck(gm, 'character:sandevistan', {
        characterId: characterId(DOROTA.card),
        action: 'reset',
      }),
      'character:sandevistan reset',
    );

  async function gmInstall(entry: ChromeEntry, bodySlot: CyberwareBodySlot): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(DOROTA.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        bodySlot,
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** Kafel „Sandevistan” w Akcjach belki — figura Doroty zaznaczona. */
  async function sandevistanTile() {
    const page = dorota.page;
    await page.keyboard.press('Escape');
    await centreCamera(page, centreOfFigure(DOROTA.card));
    await page.waitForTimeout(300);
    await clickOnMap(page, centreOfFigure(DOROTA.card));
    const tile = page.locator('.hud-slot', {
      has: page.locator('.hud-slot-label', { hasText: /^Sandevistan/ }),
    });
    await expect(tile).toBeVisible();
    return tile;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, DOROTA.card);
    const seated = await seat(cast, [DOROTA.player], CHROME_SCENE);
    mg = seated.mg;
    dorota = seated.players[0]!;
    for (const actor of [mg, dorota]) await closeNotices(actor.page);
    await gmInstall(NEURAL, 'neural');
    await gmInstall(KERENZIKOV, 'neural');
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K08 PRZ-05 Sandevistan przy Kerenzikovie: okno Wróbel, serwer odmawia', async () => {
    const window = await openClinic(dorota);
    await clinicTab(window, 'Z półki').click();
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(SANDEVISTAN.name);
    const item = clinicItem(window, SANDEVISTAN.name).first();
    await expect(item).toHaveClass(/chrome-clinic-item--blocked/);
    await item.click();
    await expect(window.locator('.chrome-clinic-problem')).toHaveText(
      'W ciele jest już dopalacz prędkości innego rodzaju — naraz można mieć tylko jeden (s. 359).',
    );
    await expect(
      window.getByRole('button', {
        name: `Kup i wszczep — ${edLabel(SANDEVISTAN.cost * PRICE_SCALE)}`,
      }),
    ).toBeDisabled();
    await closeClinic(dorota.page);

    const refused = await emitAck(await dorota.socket(), 'chrome:operate', {
      surgeonTokenId: tokenOn(DOCTOR).id,
      characterId: characterId(DOROTA.card),
      itemId: `shelf:${SANDEVISTAN.id}`,
      bodySlot: 'neural',
      expectPrice: SANDEVISTAN.cost * PRICE_SCALE,
    });
    expect(refused).toEqual({ ok: false, error: 'SPEEDWARE_TAKEN' });

    // Werdykt Kompendium (`speedwareTaken`, z nazwą Kerenzikova) — `chrome-79f.test.ts`:
    // Sandevistan stoi ponad poziomem sklepu kampanii, więc lista gracza go nie pokazuje.
    expect(rowsOf(dorotaCard(), 'sandevistan')).toHaveLength(0);
  });

  test('K08 SYN-11 MG zamienia Kerenzikova na Sandevistana; gracz włącza go z belki poza walką', async () => {
    const kerenzikov = rowsOf(dorotaCard(), 'kerenzikov')[0]!;
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(DOROTA.card),
        action: 'remove',
        rowId: kerenzikov.id,
      }),
      'character:cyberware remove Kerenzikov',
    );
    await gmInstall(SANDEVISTAN, 'neural');

    const mark = lastChatId();
    const tile = await sandevistanTile();
    await expect(tile.locator('.hud-slot-label')).toHaveText('Sandevistan');
    await tile.click();
    await expect.poll(() => sandevistan()?.on).toBe(true);
    await expect(
      dorota.page.locator('.hud-slot-label', { hasText: 'Sandevistan działa' }),
    ).toBeVisible();
    const cards = query<{ kind: string; text: string }>(
      'SELECT kind, text FROM ChatMessage WHERE id > ? ORDER BY id',
      mark,
    );
    expect(cards).toContainEqual({ kind: 'recovery', text: 'Sandevistan' });
    await test.info().attach('belka — Sandevistan działa', {
      body: await dorota.page
        .getByRole('complementary', { name: 'Panel aktywnej postaci' })
        .screenshot(),
      contentType: 'image/png',
    });
    // Drugi raz nie wolno — działa już; kafel szary.
    await expect(
      dorota.page.locator('.hud-slot', {
        has: dorota.page.locator('.hud-slot-label', { hasText: 'Sandevistan działa' }),
      }),
    ).toHaveClass(/hud-slot--refused/);
  });

  test('K08 SYN-11 starcie: włączony przed rzutem bez Akcji, +3 w rzucie Inicjatywy', async () => {
    await reset();
    const me = tokenOn(DOROTA.card).id;
    const foe = tokenOn(FOE).id;
    const started = dataOf<View>(
      await emitAck(gm, 'combat:start', {
        sceneId: sceneByName(CHROME_SCENE).id,
        tokenIds: [me, foe],
      }),
      'combat:start',
    );
    const mine = started.combatants.find((row) => row.tokenId === me)!;
    const theirs = started.combatants.find((row) => row.tokenId === foe)!;
    expect(mine.initiative).toBeNull();

    const tile = await sandevistanTile();
    await tile.click();
    await expect.poll(() => sandevistan()?.on).toBe(true);

    const mark = lastChatId();
    scriptDice([5]);
    const rolled = dataOf<{ initiative: number }>(
      await emitAck(await dorota.socket(), 'combat:roll', { combatantId: mine.id }),
      'combat:roll',
    );
    expect(pendingDice()).toBe('');
    // 1k10 (5) + REF 6 + Sandevistan 3.
    expect(rolled.initiative).toBe(14);
    const roll = query<{ payload: string | null }>(
      'SELECT payload FROM ChatMessage WHERE id > ? ORDER BY id',
      mark,
    )
      .map((row) => row.payload ?? '')
      .join('\n');
    expect(roll).toContain('Sandevistan 3');

    // Po rzucie: reset stanu, tura Rębajły, potem Doroty — włączenie za Akcję.
    await reset();
    dataOf(
      await emitAck(gm, 'combat:set-initiative', { combatantId: theirs.id, initiative: 30 }),
      'combat:set-initiative',
    );
    dataOf(await emitAck(gm, 'combat:next', {}), 'combat:next');
    const notMine = await emitAck(await dorota.socket(), 'character:sandevistan', {
      characterId: characterId(DOROTA.card),
    });
    expect(notMine).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    const turn = dataOf<View>(await emitAck(gm, 'combat:next', {}), 'combat:next');
    expect(
      turn.combatants
        .find((row) => row.tokenId === me)
        ?.turn?.resources.find((r) => r.id === 'action')?.used,
    ).toBe(0);

    const paid = await sandevistanTile();
    // „Zdejmij” MG dochodzi do gracza po animacji kości Inicjatywy (`deferView`) —
    // do tej chwili kafel mówi jeszcze „działa”.
    await expect(paid.locator('.hud-slot-label')).toHaveText('Sandevistan', { timeout: 20_000 });
    await expect(paid).not.toHaveClass(/hud-slot--refused/);
    await paid.click();
    await expect.poll(() => sandevistan()?.on).toBe(true);
    // Włączony w rundzie 1: gaśnie w rundzie 21 (minuta = 20 rund).
    expect(sandevistan()?.expiresAtRound).toBe(21);
    // Budżet tury w bazie: Akcja wydana na Sandevistana.
    await expect
      .poll(() => {
        const row = query<{ turnState: string | null }>(
          'SELECT turnState FROM Combatant WHERE tokenId = ?',
          me,
        )[0];
        return (JSON.parse(row?.turnState ?? '{}') as { action?: { id: string } | null }).action
          ?.id;
      })
      .toBe('sandevistan');
    dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
    await reset();
  });
});
