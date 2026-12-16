import type { APIRequestContext, Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  DOCTOR,
  bringToDoctor,
  cardOf,
  chromeEntry,
  chromeOffer,
  lastChatId,
  playerSocket,
  rollCardAfter,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { apiGm, characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, shakeCup } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * K19b — ulepszenie należy do wszczepu, nie do jego wiersza (16.12.2026, s. 148:
 * „dany przedmiot można ulepszyć tylko raz”). Zapłacone gniazdo ręki i jakość
 * Rosomaków wracają po wyjęciu i ponownym montażu u Doktor, a Pancerz podskórny
 * ulepsza się raz — Cyberinżynierią, na głowie i korpusie naraz. Tą samą
 * Umiejętnością idzie jego Prowizorka i zwykła naprawa (decyzja MG z 16.12).
 *
 * Technik ulepsza w oknie karty (Olek, Firefox); Doktor obsługuje gniazdo, bo
 * samo okno Medyka sprawdzają `t77` i `t79-k04`.
 */

const LUTOWNICA = CHROME_EXTRAS.tech.card;
const OLEK = CHROME_EXTRAS.tech.player;
const ARM = chromeEntry('cyberreka');
const CLAWS = chromeEntry('rosomaki');
const PLATING = chromeEntry('pancerz-podskorny');

type Item = {
  id: string;
  compendiumId?: string;
  qty?: number;
  upgrade?: string;
  slots?: number;
  sp?: number;
  spCurrent?: number;
  location?: string;
};

test.describe.serial('t79 K19b: ulepszenie jedzie z wszczepem', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let gmApi: APIRequestContext;
  let socket: Socket;
  let mg: Actor;
  let olek: Actor;
  let card: Locator;

  const sheet = () =>
    cardOf(LUTOWNICA) as unknown as {
      eddies: number;
      skills: object;
      gear: Item[];
      armor: Item[];
      weapons: Item[];
    };
  const inGear = (entry: ChromeEntry) =>
    sheet().gear.filter((row) => row.compendiumId === entry.id);
  const inBody = (slug: string) => rowsOf(cardOf(LUTOWNICA), slug) as unknown as Item[];
  const shop = () => card.locator('[data-sheet-panel="fabrication"] details.team-workshop');
  const target = (list: string, rowId: string) =>
    shop().locator(`[data-upgrade-target="${characterId(LUTOWNICA)}:${list}:${rowId}"]`);

  async function give(data: object): Promise<void> {
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(LUTOWNICA),
        patch: { data },
      }),
      'character:update Lutownica',
    );
  }

  async function workshop(): Promise<void> {
    card = await openSheet(olek, LUTOWNICA);
    if ((await shop().getAttribute('open')) === null) await shop().locator('summary').click();
    await shop().getByRole('button', { name: 'Odśwież listę' }).click();
    await expect(shop().getByRole('button', { name: 'Odśwież listę' })).toBeEnabled();
  }

  async function upgrade(list: string, rowId: string, choice: string) {
    await workshop();
    const row = target(list, rowId);
    await row.getByRole('combobox', { name: /^Sposób Ulepszania/ }).selectOption(choice);
    const since = lastChatId();
    // Krytyczny Sukces: 10 i dorzut 9 przebijają nawet PT 24.
    scriptDice([10, 9]);
    await row.getByRole('button', { name: /^Ulepsz:/ }).click();
    await shakeCup(olek.page);
    const roll = await rollCardAfter(since, 'Ulepszanie');
    expect(roll.outcome?.label, JSON.stringify(roll.outcome)).toBe('Ulepszone');
    expect(pendingDice()).toBe('');
    await closeSheet(olek.page);
    return roll;
  }

  async function operate(itemId: string, bodySlot?: string): Promise<void> {
    const item = (await chromeOffer(socket, LUTOWNICA)).find((row) => row.id === itemId);
    expect(item, itemId).toBeDefined();
    scriptDice([9, 1, 1, 1, 1]);
    dataOf(
      await emitAck(socket, 'chrome:operate', {
        surgeonTokenId: tokenOn(DOCTOR).id,
        characterId: characterId(LUTOWNICA),
        itemId,
        ...(bodySlot ? { bodySlot } : {}),
        expectPrice: item!.price,
      }),
      `chrome:operate ${itemId}`,
    );
    scriptDice([]);
  }

  /** Znaleziony wszczep do plecaka, a potem do ciała u Doktor. */
  async function fit(entry: ChromeEntry, slug: string, bodySlot?: string): Promise<Item> {
    await give({
      gear: [
        ...sheet().gear,
        { id: `k19b-${slug}`, name: entry.name, notes: '', compendiumId: entry.id, qty: 1 },
      ],
    });
    await operate(`gear:${entry.id}`, bodySlot);
    expect(inBody(slug)).toHaveLength(1);
    return inBody(slug)[0]!;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    gmApi = await apiGm();
    await give({
      fabrication: { upgrade: 4, fabricate: 4 },
      eddies: 900_000,
      skills: { ...sheet().skills, weaponstech: 6 },
    });
    await bringToDoctor(gm, LUTOWNICA);
    const seated = await seat(cast, [OLEK], CHROME_SCENE);
    mg = seated.mg;
    olek = seated.players[0]!;
    ({ socket } = await playerSocket(gmApi, OLEK));
    for (const actor of [mg, olek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    socket?.close();
    gm?.close();
    await gmApi?.dispose();
    await cast.closeAll();
  });

  test('K19b „Dodatkowe gniazdo” ręki: pięć gniazd wraca po wyjęciu i ponownym montażu', async () => {
    const arm = await fit(ARM, 'cyberreka', 'armRight');
    expect(arm.slots).toBe(4);
    await upgrade('cyberware', arm.id, 'slot');
    await expect.poll(() => inBody('cyberreka')[0]).toMatchObject({ slots: 5, upgrade: 'slot' });

    await operate(`remove:${arm.id}`);
    expect(inGear(ARM)).toMatchObject([{ qty: 1, upgrade: 'slot' }]);
    await operate(`gear:${ARM.id}`, 'armRight');
    expect(inBody('cyberreka')).toMatchObject([{ slots: 5, upgrade: 'slot' }]);
    await workshop();
    await expect(target('cyberware', inBody('cyberreka')[0]!.id)).toHaveCount(0);
    await closeSheet(olek.page);
  });

  test('K19b Rosomaki Doskonałej jakości zostają Doskonałe po wyjęciu i ponownym montażu', async () => {
    const claws = await fit(CLAWS, 'rosomaki', 'armRight');
    const blade = () => sheet().weapons.find((row) => row.id.startsWith('chrome:'));
    await upgrade('weapons', `chrome:${claws.id}`, 'excellent');
    await expect.poll(() => blade()?.upgrade).toBe('excellent');

    await operate(`remove:${claws.id}`);
    expect(blade()).toBeUndefined();
    expect(inGear(CLAWS)).toMatchObject([{ upgrade: 'excellent' }]);
    // W plecaku to dalej ta sama, już ulepszona rzecz.
    await workshop();
    await expect(target('gear', inGear(CLAWS)[0]!.id)).toHaveCount(0);
    await closeSheet(olek.page);
    await operate(`gear:${CLAWS.id}`, 'armRight');
    expect(blade()?.upgrade).toBe('excellent');
  });

  test('K19b Pancerz podskórny: jeden wiersz listy, Cyberinżynieria, +1 OB na głowie i korpusie', async () => {
    const plating = await fit(PLATING, 'pancerz-podskorny');
    const plates = () =>
      sheet()
        .armor.filter((row) => row.id.startsWith(`chrome:${plating.id}/`))
        .map((row) => [row.location, row.spCurrent, row.sp]);
    expect(plates()).toEqual([
      ['head', 11, 11],
      ['body', 11, 11],
    ]);
    await workshop();
    await expect(shop().locator('[data-upgrade-target]', { hasText: PLATING.name })).toHaveCount(1);
    await closeSheet(olek.page);

    const before = sheet().eddies;
    const roll = await upgrade('armor', `chrome:${plating.id}/body`, 'armorSp');
    expect(
      roll.breakdown?.some((part) => part.label.startsWith('Cyberinżynieria')),
      JSON.stringify(roll.breakdown),
    ).toBe(true);
    await expect.poll(plates).toEqual([
      ['head', 12, 12],
      ['body', 12, 12],
    ]);
    expect(sheet().eddies).toBe(before - 10_000);
    const forged = await emitAck(socket, 'character:roll', {
      characterId: characterId(LUTOWNICA),
      request: {
        kind: 'itemUpgrade',
        repairTarget: {
          kind: 'item',
          characterId: characterId(LUTOWNICA),
          list: 'armor',
          rowId: `chrome:${plating.id}/head`,
        },
        itemUpgradeId: 'armorSp',
      },
      visibility: 'public',
    });
    expect(forged).toEqual({ ok: false, error: 'ALREADY_UPGRADED' });
  });

  test('K19b starty Pancerz podskórny: Prowizorka i „Napraw” idą Cyberinżynierią', async () => {
    const plate = () => sheet().armor.find((row) => /^chrome:.+\/body$/.test(row.id))!;
    await give({
      fabrication: { repair: 4, upgrade: 4 },
      armor: sheet().armor.map((row) => (row.id === plate().id ? { ...row, spCurrent: 5 } : row)),
    });
    card = await openSheet(olek, LUTOWNICA);
    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    // Karta u gracza czeka na kości: montaż, Utrata Człowieczeństwa i Ulepszanie
    // stoją jeszcze w kolejce, każde do 10 s (`MAX_ROLL_MS`).
    const queued = { timeout: 45_000 };
    const work = async (button: string, title: string) => {
      const action = card.getByRole('button', { name: button, exact: true });
      await expect(action).toHaveCount(1, queued);
      await expect(action).toHaveAttribute('title', /TECH \+ Cyberinżynieria \+ Naprawa 4/);
      const since = lastChatId();
      // TECH 8 + Cyberinżynieria 6 + Naprawa 4 + 9.
      scriptDice([9]);
      await action.click();
      await shakeCup(olek.page);
      const roll = await rollCardAfter(since, title);
      expect(roll.outcome?.success, JSON.stringify(roll.outcome)).toBe(true);
      const labels = roll.breakdown?.map((part) => part.label) ?? [];
      expect(
        labels.some((label) => label.startsWith('Cyberinżynieria')),
        labels.join(),
      ).toBe(true);
      expect(
        labels.some((label) => label.startsWith('Podstawowe')),
        labels.join(),
      ).toBe(false);
      expect(pendingDice()).toBe('');
      await expect.poll(() => plate().spCurrent).toBe(12);
    };
    await work('Prowizorka', 'Prowizorka');
    await card.getByRole('button', { name: 'Koniec prowizorki', exact: true }).click(queued);
    await expect.poll(() => plate().spCurrent).toBe(5);
    await work('Napraw', 'Naprawa');
    await expect(card.getByRole('button', { name: 'Napraw', exact: true })).toHaveCount(0, queued);
    await closeSheet(olek.page);
    for (const actor of [mg, olek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
