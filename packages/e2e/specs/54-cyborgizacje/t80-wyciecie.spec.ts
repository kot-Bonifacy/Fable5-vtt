import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  DOCTOR,
  G,
  LABOUR,
  bringToDoctor,
  cardOf,
  centreOfFigure,
  chromeEntry,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  lastChatId,
  openClinic,
  rollCardAfter,
  rowsOf,
  startFromChromeStart,
  tokenOn,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, shakeCup } from '../../fixtures/table.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 80 — chrom wycięty w terenie (`etap-80-chrom-wyciety-w-terenie.md`,
 * decyzje MG z 09.12).
 *
 * Ciało Rębajły (Cyberręka, PT montażu szpitala 17) leży z dala od Doktor
 * Wróbel, przy Kubie („Chrom REK-B”) i Lenie („Chrom REK-C”, obie postacie
 * w Firefoksie; MG w Chromium). W oknie Przeszukania jest sekcja „Chrom
 * w ciele” z „🔪 Wytnij”: Kuba oblewa Test WOLA + Koncentracja i drugi raz nie
 * spróbuje, Lena zdaje — Cyberręka ląduje w jej Wyposażeniu jako brudna (nóż na
 * kaflu). U Wróbel brudnej nie da się wszczepić „Z plecaka”; zakładka
 * „Oczyszczenie” oczyszcza ją za pół robocizny szpitala, z montażem w tej cenie.
 */

const KUBA = { player: 'Kuba', card: 'Chrom REK-B' } as const;
const LENA = { player: 'Lena', card: 'Chrom REK-C' } as const;
const REBAJLO = CHROME_EXTRAS.npc.card;
const ARM = chromeEntry('cyberreka');

type GearRow = { id: string; compendiumId?: string; dirty?: true };

test.describe.serial('t80 chrom wycięty w terenie', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let kuba: Actor;
  let lena: Actor;

  const exchange = (actor: Actor): Locator => actor.page.locator('section[aria-label="Wymiana"]');
  const armsOf = (card: string): GearRow[] =>
    (cardOf(card).gear as GearRow[]).filter((row) => row.compendiumId === ARM.id);

  async function place(name: string, x: number, y: number): Promise<void> {
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: tokenOn(name).id, x, y, final: true }),
      `token:move ${name}`,
    );
    await expect
      .poll(() => Math.abs(tokenOn(name).x - x) <= G / 2 && Math.abs(tokenOn(name).y - y) <= G / 2)
      .toBe(true);
  }

  /** Dwuklik w ciało — okno Wymiany w trybie łupu. */
  async function loot(actor: Actor): Promise<Locator> {
    await actor.page.keyboard.press('Escape');
    const { x, y } = await worldToClient(actor.page, centreOfFigure(REBAJLO));
    await actor.page.mouse.move(x - 4, y - 4);
    await actor.page.mouse.move(x, y, { steps: 4 });
    await actor.page.mouse.dblclick(x, y);
    const window = exchange(actor);
    await expect(window).toHaveAttribute('data-exchange-mode', 'loot');
    return window;
  }

  const cutButton = (window: Locator): Locator =>
    window.getByRole('button', { name: `Wytnij: ${ARM.name}` });

  async function cut(actor: Actor, faces: number[]): Promise<void> {
    const window = exchange(actor);
    const since = lastChatId();
    await cutButton(window).click();
    scriptDice(faces);
    await shakeCup(actor.page);
    await rollCardAfter(since, 'Wezwanie');
    expect(pendingDice()).toBe('');
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, KUBA.card);
    // Układ z K18: Kuba przy Doktor, Lena pod nim, ciało Rębajły na skos od
    // obojga — dwa pola od Wróbel, poza zasięgiem jej ręki (to nie jej stół).
    const kubaAt = tokenOn(KUBA.card);
    await place(LENA.card, kubaAt.x, kubaAt.y + G);
    await place(REBAJLO, kubaAt.x + G, kubaAt.y + G);

    // Rębajło: Cyberręka wszczepiona ręką MG, zero PW — ciało.
    scriptDice([1, 1]);
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(REBAJLO),
        action: 'install',
        entryId: ARM.id,
        payment: 'none',
        bodySlot: 'armRight',
      }),
      'character:cyberware Rębajło',
    );
    expect(pendingDice()).toBe('');
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(REBAJLO),
        patch: { data: { hpCurrent: 0 } },
      }),
      'character:update Rębajło',
    );

    const seated = await seat(cast, [KUBA.player, LENA.player], CHROME_SCENE);
    mg = seated.mg;
    [kuba, lena] = seated.players as [Actor, Actor];
    for (const actor of [mg, kuba, lena]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('80 Przeszukanie: „Chrom w ciele” z Cyberręką i PT szpitala', async () => {
    const window = await loot(kuba);
    const section = window.getByRole('list', { name: `Chrom w ciele: ${REBAJLO}` });
    await expect(section).toContainText(ARM.name);
    await expect(section).toContainText('PT 17');
    await expect(cutButton(window)).toBeEnabled();
  });

  test('80 Kuba oblewa Test WOLA + Koncentracja — Cyberręka zostaje, drugi raz nie spróbuje', async () => {
    // Naturalna 1 i −9: każda WOLA przegrywa z PT 17.
    await cut(kuba, [1, 9]);
    await expect
      .poll(() => (cardOf(REBAJLO) as { harvestTried?: string[] }).harvestTried)
      .toEqual([characterId(KUBA.card)]);
    expect(rowsOf(cardOf(REBAJLO), 'cyberreka')).toHaveLength(1);
    await expect(cutButton(exchange(kuba))).toBeDisabled({ timeout: 20_000 });
    await exchange(kuba).getByRole('button', { name: 'Zamknij okno wymiany' }).click();
  });

  test('80 Lena zdaje — Cyberręka brudna w jej Wyposażeniu, nóż na kaflu', async () => {
    const window = await loot(lena);
    await expect(cutButton(window)).toBeEnabled();
    // Krytyczny sukces: 10 + 10 + WOLA > 17.
    await cut(lena, [10, 10]);
    await expect.poll(() => armsOf(LENA.card).map((row) => row.dirty ?? null)).toEqual([true]);
    expect(rowsOf(cardOf(REBAJLO), 'cyberreka')).toHaveLength(0);
    await expect(
      window.locator(`.trade-inventory .item-tile[data-item-name="${ARM.name}"] .item-tile-dirty`),
    ).toBeVisible({ timeout: 20_000 });
    // Puste ciało — sekcji już nie ma.
    await expect(window.getByRole('list', { name: `Chrom w ciele: ${REBAJLO}` })).toHaveCount(0);
    await window.getByRole('button', { name: 'Zamknij okno wymiany' }).click();
  });

  test('80 Wróbel: brudnej nie wszczepi „Z plecaka”, „Oczyszczenie” za pół robocizny, montaż opłacony', async () => {
    await bringToDoctor(gm, LENA.card);
    const before = { lena: cardOf(LENA.card), doctor: cardOf(DOCTOR) };
    const window = await openClinic(lena);
    const backpack = clinicTab(window, 'Z plecaka');
    if (await backpack.isEnabled()) {
      await backpack.click();
      await expect(clinicItem(window, ARM.name)).toHaveCount(0);
    }
    await clinicTab(window, 'Oczyszczenie').click();
    await clinicItem(window, ARM.name).click();
    await expect(window).toContainText('PT 17');
    const since = lastChatId();
    // Wróbel: TECH + Cyberinżynieria + 10 + 9 — ponad 17.
    scriptDice([10, 9]);
    await window.getByRole('button', { name: `Oczyść — ${edLabel(LABOUR.hospital / 2)}` }).click();
    await expect
      .poll(() => armsOf(LENA.card).map((row) => row.dirty ?? null), { timeout: 20_000 })
      .toEqual([null]);
    expect(pendingDice()).toBe('');
    expect(cardOf(LENA.card).eddies).toBe(before.lena.eddies - LABOUR.hospital / 2);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + LABOUR.hospital / 2);
    const card = await rollCardAfter(since, 'Oczyszczenie — Cyberręka');
    expect(card.actor).toBe(DOCTOR);
    // Okno liczy ofertę od nowa po kościach Wróbel (animacja 3D u Leny);
    // od 84b pusta zakładka „Oczyszczenie” chowa się całkiem.
    await expect(clinicTab(window, 'Oczyszczenie')).toHaveCount(0, { timeout: 30_000 });
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, ARM.name).click();
    await expect(clinicItem(window, ARM.name)).toContainText('montaż opłacony');
    await expect(window.getByRole('button', { name: 'Wszczep — bez dopłaty' })).toBeEnabled();
    await closeClinic(lena.page);

    for (const actor of [mg, kuba, lena]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
