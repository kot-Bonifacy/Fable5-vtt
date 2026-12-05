import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import {
  CHROME_SCENE,
  G,
  bringToDoctor,
  cardOf,
  centreOfFigure,
  chromeEntry,
  giveBuiltIn,
  humanityDice,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { clickOnMap } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79h2, konfiguracja **K14 — schowek w ciele** (`etap-79-chrom-weryfikacja.md`,
 * wiersze ZEW-01, ZEW-04 i WEW-13 macierzy `chrom-macierz.md`; G13).
 *
 * Adam („Chrom MOD”, Firefox) ma Kieszeń podskórną, Ukrytą kaburę i Wampirki.
 * Na stronie „Cyborgizacje” chowa kredytówkę w Kieszeni, ciężki pistolet
 * w Kaburze i fiolkę trucizny w Wampirkach, a fiolkę wstrzykuje w kły bez
 * Akcji. Jego okno Wymiany pokazuje znaczek schowka na własnych kaflach. Gdy
 * pada, Basia („Chrom WEW-A”, Firefox) przeszukuje ciało — schowka nie widzi
 * (decyzja MG z 05.12: „nie widzi nigdy”). MG gra w Chromium.
 */

const ADAM = { player: 'Adam', card: 'Chrom MOD' } as const;
const BASIA = { player: 'Basia', card: 'Chrom WEW-A' } as const;
const POCKET = chromeEntry('kieszen-podskorna');
const HOLSTER = chromeEntry('ukryta-kabura');
const FANGS = chromeEntry('wampirki');
const CASH = 'Kredytówka z kodem';
const VIAL = 'Fiolka trucizny';
const PISTOL = 'Ciężki pistolet';

type Row = { id: string; name: string; qty?: number; stash?: string; compendiumId?: string };

test.describe.serial('t79 K14 schowek w ciele', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let adam: Actor;
  let basia: Actor;

  const gearOf = (card: string): Row[] => cardOf(card).gear as Row[];
  const weaponsOf = (card: string): Row[] =>
    (cardOf(card) as unknown as { weapons: Row[] }).weapons;
  const stashRow = (entry: ChromeEntry): string =>
    cardOf(ADAM.card).cyberware.find((row) => row.compendiumId === entry.id)!.id;

  async function gmInstall(entry: ChromeEntry): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(ADAM.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** Strona „Cyborgizacje” → kratka wszczepu → panel szczegółów. */
  async function details(entry: ChromeEntry): Promise<Locator> {
    const sheet = await openSheet(adam, ADAM.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await sheet
      .getByRole('button', { name: new RegExp(`^${entry.name}`) })
      .first()
      .click();
    const panel = sheet.getByRole('region', { name: `Szczegóły: ${entry.name}` });
    await expect(panel.getByTestId('stash-control')).toBeVisible();
    return panel;
  }

  async function stash(entry: ChromeEntry, item: string): Promise<Locator> {
    const panel = await details(entry);
    const control = panel.getByTestId('stash-control');
    await control.getByRole('combobox', { name: 'Co schować' }).selectOption({ label: item });
    await control.getByRole('button', { name: 'Schowaj' }).click();
    await expect(control).toContainText(`: ${item}`);
    return control;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    for (const entry of [POCKET, HOLSTER, FANGS]) await gmInstall(entry);
    await giveBuiltIn(gm, ADAM.card, 'ranged');
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(ADAM.card),
        patch: {
          data: {
            gear: [
              ...gearOf(ADAM.card),
              { id: 'k14-cash', name: CASH, notes: '', qty: 1 },
              {
                id: 'k14-vial',
                name: VIAL,
                notes: '',
                qty: 2,
                compendiumId: 'gear.fiolka-trucizny',
              },
            ],
          },
        },
      }),
      'character:update Adam',
    );
    // Adam przy Doktor, Basia tuż pod nim — przeszuka go, gdy padnie.
    await bringToDoctor(gm, ADAM.card);
    const at = tokenOn(ADAM.card);
    dataOf(
      await emitAck(gm, 'token:move', {
        tokenId: tokenOn(BASIA.card).id,
        x: at.x,
        y: at.y + G,
        final: true,
      }),
      'token:move Basia',
    );

    const seated = await seat(cast, [ADAM.player, BASIA.player], CHROME_SCENE);
    mg = seated.mg;
    [adam, basia] = seated.players as [Actor, Actor];
    for (const actor of [mg, adam, basia]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K14 ZEW-01 Kieszeń podskórna: Adam chowa kredytówkę', async () => {
    await stash(POCKET, CASH);
    await expect
      .poll(() => gearOf(ADAM.card).find((row) => row.name === CASH)?.stash)
      .toBe(stashRow(POCKET));
    await closeSheet(adam.page);
  });

  test('K14 ZEW-04 Ukryta kabura: ciężki pistolet schodzi z rąk do kabury', async () => {
    await stash(HOLSTER, PISTOL);
    await expect
      .poll(() => weaponsOf(ADAM.card).find((row) => row.name === PISTOL)?.stash)
      .toBe(stashRow(HOLSTER));
    expect(
      (cardOf(ADAM.card) as unknown as { drawnWeaponRowIds?: string[] }).drawnWeaponRowIds,
    ).toEqual([]);
    await closeSheet(adam.page);
  });

  test('K14 WEW-13 Wampirki: jedna fiolka do schowka, „Wstrzyknij” zatruwa kły bez Akcji', async () => {
    const control = await stash(FANGS, VIAL);
    const vials = () =>
      gearOf(ADAM.card).filter((row) => row.compendiumId === 'gear.fiolka-trucizny');
    await expect
      .poll(() => vials().map((row) => [row.qty, row.stash ?? null]))
      .toEqual([
        [1, null],
        [1, stashRow(FANGS)],
      ]);
    await control.getByRole('button', { name: 'Wstrzyknij' }).click();
    await expect
      .poll(() =>
        (
          cardOf(ADAM.card) as unknown as { chems: { coatings: { weaponRowId: string }[] } }
        ).chems.coatings.map((row) => row.weaponRowId),
      )
      .toEqual([`chrome:${stashRow(FANGS)}`]);
    expect(vials().map((row) => row.qty)).toEqual([1]);
    await expect(control).toContainText('Kły zatrute');
    await closeSheet(adam.page);
  });

  test('K14 własne okno Wymiany: kafle w schowku mają znaczek', async () => {
    await adam.page.keyboard.press('Escape');
    await clickOnMap(adam.page, centreOfFigure(BASIA.card), 'right');
    await adam.page.locator('.context-menu').getByRole('button', { name: '🤝 Wymiana…' }).click();
    const window = adam.page.locator('section[aria-label="Wymiana"]');
    const own = window.locator('.trade-inventory');
    await expect(
      own.locator(`.item-tile[data-item-name="${CASH}"] .item-tile-stash`),
    ).toHaveAttribute('data-stash', POCKET.name);
    await expect(
      own.locator(`.item-tile[data-item-name="${PISTOL}"] .item-tile-stash`),
    ).toHaveAttribute('data-stash', HOLSTER.name);
    await window.getByRole('button', { name: 'Zamknij okno wymiany' }).click();
  });

  test('K14 łup: Basia przeszukuje ciało Adama — schowka nie widzi', async () => {
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(ADAM.card),
        patch: { data: { hpCurrent: 0 } },
      }),
      'character:update Adam pada',
    );
    await basia.page.keyboard.press('Escape');
    const { x, y } = await worldToClient(basia.page, centreOfFigure(ADAM.card));
    await basia.page.mouse.move(x - 4, y - 4);
    await basia.page.mouse.move(x, y, { steps: 4 });
    await basia.page.mouse.dblclick(x, y);
    const window = basia.page.locator('section[aria-label="Wymiana"]');
    await expect(window).toHaveAttribute('data-exchange-mode', 'loot');
    // Druga fiolka (poza schowkiem) leży w plecaku — tę widać.
    await expect(window).toContainText(VIAL);
    await expect(window).not.toContainText(CASH);
    await expect(window).not.toContainText(PISTOL);
    await window.getByRole('button', { name: 'Zabierz wszystko' }).click();
    await expect
      .poll(() => gearOf(BASIA.card).some((row) => row.compendiumId === 'gear.fiolka-trucizny'))
      .toBe(true);
    // Schowek został przy Adamie.
    expect(gearOf(ADAM.card).find((row) => row.name === CASH)?.stash).toBe(stashRow(POCKET));
    expect(weaponsOf(ADAM.card).some((row) => row.name === PISTOL)).toBe(true);

    for (const actor of [mg, adam, basia]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
