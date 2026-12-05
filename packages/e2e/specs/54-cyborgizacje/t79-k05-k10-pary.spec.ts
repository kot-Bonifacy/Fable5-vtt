import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  bringToDoctor,
  buyAndInstall,
  cardOf,
  chromeEntry,
  humanityDice,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { sceneByName, seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';
import {
  cpredChromeJumpCost,
  cpredChromeRunBonus,
  cpredChromeSenses,
  cpredChromeSkillBonus,
  type CyberwareBodySlot,
} from '../../../shared/src/index.ts';

/**
 * Etap 79f, konfiguracje **K05 — para cyberoczu** i **K10 — para cybernóg**
 * (`etap-79-chrom-weryfikacja.md`, G6 i G7 z bramki MG; wiersze OPT-07, OPT-10,
 * NOG-04, NOG-05, PRZ-03 macierzy `chrom-macierz.md`).
 *
 * G7, wariant (a) z bramki: jedną sztukę opcji „w parze” wolno wszczepić, ale
 * skutek liczy się dopiero od drugiej — w drugim oku albo drugiej nodze. Karta
 * rysuje sztuce bez pary znaczek „bez pary” i notkę w panelu szczegółów.
 *
 * Adam („Chrom MOD”, gracz — Firefox) dostaje od MG (Chromium, gniazdo) dwa
 * Cyberoka i dwie Cybernogi, a opcje kupuje i wszczepia u Doktor Wróbel
 * (półka albo Kompendium, jak pętla katalogu). Skutki czyta kod `shared` z karty
 * w bazie; Rolki sprawdza budżet tury (`combat:start`), Dopalacz skoku — skok.
 */

const ADAM = { player: 'Adam', card: 'Chrom MOD' } as const;
const EYE = chromeEntry('cyberoko');
const LEG = chromeEntry('cybernoga');
const ENHANCE = chromeEntry('poprawa-obrazu');
const NIGHT = chromeEntry('widzenie-w-ciemnosci-podczerwieni-uv');
const SKATES = chromeEntry('rolki');
const BOOSTER = chromeEntry('dopalacz-skoku');

test.describe.serial('t79 K05 K10 pary: oczy i nogi — skutek od drugiej sztuki', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let adam: Actor;

  const adamCard = () => cardOf(ADAM.card);

  async function gmInstall(entry: ChromeEntry, bodySlot: CyberwareBodySlot): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(ADAM.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        bodySlot,
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  async function playerInstall(entry: ChromeEntry, slot: CyberwareBodySlot): Promise<void> {
    const slug = entry.id.replace('cyberware.', '');
    await buyAndInstall(gm, await adam.socket(), ADAM.card, { nr: 'K', slug, slot }, true);
  }

  /** Strona „Cyborgizacje” karty Adama u gracza. */
  async function chromePage(): Promise<Locator> {
    const open = adam.page.getByRole('region', { name: `Karta postaci: ${ADAM.card}` });
    const sheet = (await open.isVisible()) ? open : await openSheet(adam, ADAM.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await expect(sheet.locator('.cw-page')).toBeVisible();
    return sheet;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, ADAM.card);
    const seated = await seat(cast, [ADAM.player], CHROME_SCENE);
    mg = seated.mg;
    adam = seated.players[0]!;
    for (const actor of [mg, adam]) await closeNotices(actor.page);
    await gmInstall(EYE, 'eyeRight');
    await gmInstall(EYE, 'eyeLeft');
    await gmInstall(LEG, 'legRight');
    await gmInstall(LEG, 'legLeft');
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K05 OPT-07 jedna Poprawa obrazu: wchodzi, ale nic nie daje — „bez pary” na karcie', async () => {
    await playerInstall(ENHANCE, 'eyeLeft');
    expect(rowsOf(adamCard(), 'poprawa-obrazu').map((row) => row.bodySlot)).toEqual(['eyeLeft']);
    expect(cpredChromeSkillBonus(adamCard() as never, 'perception')).toBeNull();

    const sheet = await chromePage();
    const left = sheet.locator('[data-cw-window="eyeLeft"]');
    const piece = left.getByRole('button', {
      name: new RegExp(`^${ENHANCE.name} — .*, bez pary$`),
    });
    await expect(piece).toBeVisible({ timeout: 30_000 });
    await piece.click();
    const details = sheet.getByRole('region', { name: `Szczegóły: ${ENHANCE.name}` });
    await expect(details.locator('.cyberware-effect--warn')).toHaveText(
      'Wymaga: tej samej opcji w drugim cyberoku — bez pary nie działa',
    );
    await test.info().attach('karta — Poprawa obrazu bez pary', {
      body: await sheet.screenshot(),
      contentType: 'image/png',
    });
    await closeSheet(adam.page);
  });

  test('K05 OPT-07 druga sztuka w prawym oku: +2 do Percepcji, znaczek znika', async () => {
    await playerInstall(ENHANCE, 'eyeRight');
    expect(cpredChromeSkillBonus(adamCard() as never, 'perception')).toEqual({
      label: 'Poprawa obrazu',
      value: 2,
    });
    const sheet = await chromePage();
    for (const box of ['eyeLeft', 'eyeRight']) {
      await expect(
        sheet
          .locator(`[data-cw-window="${box}"]`)
          .getByRole('button', { name: new RegExp(`^${ENHANCE.name} — `) }),
      ).not.toHaveAccessibleName(/bez pary/, { timeout: 30_000 });
    }
    await sheet
      .locator('[data-cw-window="eyeLeft"]')
      .getByRole('button', { name: new RegExp(`^${ENHANCE.name} — `) })
      .click();
    const details = sheet.getByRole('region', { name: `Szczegóły: ${ENHANCE.name}` });
    await expect(details.locator('.cyberware-effect--warn')).toHaveCount(0);
    await expect(details.locator('.cyberware-effect').first()).toContainText('w parze oczu');
    await closeSheet(adam.page);
  });

  test('K05 OPT-10 Widzenie w ciemności: jedno oko — bez noktowizji, para — noktowizja i termowizja', async () => {
    await playerInstall(NIGHT, 'eyeRight');
    expect(cpredChromeSenses(adamCard() as never)).toEqual({ night: false, thermal: false });
    await playerInstall(NIGHT, 'eyeLeft');
    expect(cpredChromeSenses(adamCard() as never)).toEqual({ night: true, thermal: true });
  });

  test('K10 NOG-05 Rolki: jedna noga — Bieg bez zmian, para — +6 m przy Biegu', async () => {
    const runOf = async (): Promise<{ max?: number; run?: number }> => {
      const me = tokenOn(ADAM.card).id;
      const foe = tokenOn('Rębajło').id;
      type View = {
        combatants: {
          id: string;
          tokenId: string;
          turn?: { distance?: { max: number; extra?: { max: number } } } | null;
        }[];
      };
      const started = dataOf<View>(
        await emitAck(gm, 'combat:start', {
          sceneId: sceneByName(CHROME_SCENE).id,
          tokenIds: [me, foe],
        }),
        'combat:start',
      );
      const mine = started.combatants.find((row) => row.tokenId === me)!;
      dataOf(
        await emitAck(gm, 'combat:set-initiative', { combatantId: mine.id, initiative: 30 }),
        'combat:set-initiative',
      );
      const turn = dataOf<View>(await emitAck(gm, 'combat:next', {}), 'combat:next');
      const distance = turn.combatants.find((row) => row.tokenId === me)?.turn?.distance;
      dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
      return { max: distance?.max, run: distance?.extra?.max };
    };

    await playerInstall(SKATES, 'legLeft');
    expect(cpredChromeRunBonus(adamCard() as never)).toBeNull();
    const single = await runOf();
    await playerInstall(SKATES, 'legRight');
    expect(cpredChromeRunBonus(adamCard() as never)).toEqual({ label: 'Rolki', metres: 6 });
    const paired = await runOf();
    expect(paired.max).toBe(single.max);
    expect(paired.run).toBe((single.run ?? 0) + 6);
    test.info().annotations.push({
      type: 'Bieg',
      description: `bez pary ${single.run} m, z parą Rolek ${paired.run} m`,
    });
  });

  test('K10 NOG-04 Dopalacz skoku: para — Skok za 4 m zamiast 8 m', async () => {
    await playerInstall(BOOSTER, 'legLeft');
    expect(cpredChromeJumpCost(adamCard() as never)).toBe(8);
    await playerInstall(BOOSTER, 'legRight');
    expect(cpredChromeJumpCost(adamCard() as never)).toBe(4);
    expect(
      rowsOf(adamCard(), 'dopalacz-skoku')
        .map((row) => row.bodySlot)
        .sort(),
    ).toEqual(['legLeft', 'legRight']);
  });
});
