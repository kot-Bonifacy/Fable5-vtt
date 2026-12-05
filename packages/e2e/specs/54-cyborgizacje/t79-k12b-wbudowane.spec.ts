import type { APIRequestContext } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
  LABOUR,
  bringToDoctor,
  cardOf,
  chromeEntry,
  chromeOffer,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  humanityDice,
  openClinic,
  playerSocket,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { apiGm, characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79e2, reszta konfiguracji **K12** — broń wbudowana, tarcza z ręki
 * i Cyberdek (`etap-79-chrom-weryfikacja.md`, wiersze REK-03, REK-16, REK-17,
 * REK-18, REK-19 macierzy `chrom-macierz.md`; G3a, G4, decyzje MG z 05.12).
 *
 * Kuba („Chrom REK-B”, Firefox) ma od MG dwie cyberręce, a w Wyposażeniu
 * Wysuwaną broń dystansową, Cyberdek, ciężki pistolet ze Złączem smartguna,
 * tani dek z Programem w gniazdach i Tarczę kuloodporną:
 *
 * - w oknie Wróbel „Wszczep” czeka, aż Kuba wybierze broń / dek; pistol
 *   wchodzi w prawą rękę z dodatkiem na stałe, dek w lewą z gniazdem więcej;
 * - MG wszczepia granatnik (jeden granat, z dodatków tylko smartgun)
 *   i Wysuwaną tarczę, którą Kuba rozkłada i wymienia na kuloodporną z karty;
 * - wyjęcie u Wróbel: pistolet wraca do Wyposażenia, dek się psuje,
 *   a Program ląduje w Wyposażeniu.
 */

const KUBA = { player: 'Kuba', card: 'Chrom REK-B' } as const;
const ARM = chromeEntry('cyberreka');
const GUN = chromeEntry('wysuwana-bron-dystansowa');
const DECK = chromeEntry('cyberdek');
const LAUNCHER = chromeEntry('wysuwany-granatnik');
const SHIELD = chromeEntry('wysuwana-tarcza');
const PASS = 9;

type WeaponRow = {
  id: string;
  name: string;
  compendiumId?: string;
  ammoCurrent: number;
  ammoMax: number;
  attachmentIds?: string[];
  chromeWeapon?: string;
};
type ArmorRow = { id: string; name: string; sp: number; spCurrent: number; equipped?: boolean };
type Sheet = {
  weapons: WeaponRow[];
  armor: ArmorRow[];
  gear: { id: string; compendiumId?: string; qty: number }[];
  cyberdeck: { name: string; slots: number; builtIn?: string; installed: { id: string }[] } | null;
};

test.describe.serial('t79 K12b broń wbudowana, tarcza z ręki i Cyberdek', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let gmApi: APIRequestContext;
  let kubaSocket: Socket;
  let kuba: Actor;

  const sheet = (): Sheet => cardOf(KUBA.card) as unknown as Sheet;
  const ones = (entry: ChromeEntry) => Array.from({ length: humanityDice(entry) }, () => 1);

  async function gmInstall(entry: ChromeEntry, bodySlot: string): Promise<void> {
    scriptDice(ones(entry));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(KUBA.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        bodySlot,
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** „Wszczep” z plecaka w oknie Wróbel — najpierw czeka na wybór rzeczy do wbudowania. */
  async function installWithChoice(
    entry: ChromeEntry,
    picker: string,
    option: string,
    place: string,
  ): Promise<void> {
    const window = await openClinic(kuba);
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, entry.name).click();
    await window.getByRole('combobox', { name: 'Miejsce' }).selectOption({ label: place });
    const order = window.getByRole('button', { name: `Wszczep — ${edLabel(LABOUR.clinic)}` });
    const choice = window.getByRole('combobox', { name: picker });
    if ((await choice.locator('option').count()) > 2) {
      // Kilka pasujących rzeczy — „Wszczep” czeka na wybór (decyzja MG z 05.12).
      await expect(order).toBeDisabled();
      await choice.selectOption({ label: option });
    } else {
      // Jedyna pasująca rzecz stoi w polu od razu, jak jedyna Umiejętność czipu.
      await expect(choice.locator('option:checked')).toHaveText(option);
    }
    await expect(order).toBeEnabled();
    await test.info().attach(`okno Wróbel — ${entry.name}`, {
      body: await window.screenshot(),
      contentType: 'image/png',
    });
    scriptDice([PASS, ...ones(entry)]);
    await order.click();
    await expect
      .poll(() => rowsOf(cardOf(KUBA.card), entry.id.replace('cyberware.', '')).length, {
        timeout: 20_000,
      })
      .toBe(1);
    expect(pendingDice(), entry.name).toBe('');
    await closeClinic(kuba.page);
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await gmInstall(ARM, 'armRight');
    await gmInstall(ARM, 'armLeft');
    const card = sheet();
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(KUBA.card),
        patch: {
          data: {
            eddies: 50_000,
            weapons: [
              {
                id: 'k12b-pistol',
                name: 'Ciężki pistolet',
                notes: '',
                compendiumId: 'weapon.heavy-pistol',
                damage: '3k6',
                ammoCurrent: 8,
                ammoMax: 8,
                ammoType: 'C. Pistolet',
                rof: '2',
                attachmentIds: ['attachment.smartgun-link'],
              },
              {
                id: 'k12b-medium',
                name: 'Średni pistolet',
                notes: '',
                compendiumId: 'weapon.medium-pistol',
                damage: '2k6',
                ammoCurrent: 12,
                ammoMax: 12,
                ammoType: 'Ś. Pistolet',
                rof: '2',
              },
              ...card.weapons.filter((row) => !row.id.startsWith('bare-hands.')),
            ],
            armor: [
              {
                id: 'k12b-bp',
                name: 'Tarcza kuloodporna',
                notes: '',
                compendiumId: 'armor.bulletproof-shield',
                sp: 10,
                spCurrent: 10,
                location: 'shield',
                equipped: false,
              },
            ],
            gear: [
              ...card.gear,
              { id: 'k12b-gun', name: GUN.name, notes: '', compendiumId: GUN.id, qty: 1 },
              { id: 'k12b-deck', name: DECK.name, notes: '', compendiumId: DECK.id, qty: 1 },
              {
                id: 'k12b-tani',
                name: 'Cyberdek niskiej jakości',
                notes: '',
                compendiumId: 'gear.cyberdek-niskiej-jakosci',
                qty: 1,
              },
              { id: 'k12b-gumka', name: 'Gumka', notes: '', compendiumId: 'program.gumka', qty: 1 },
              {
                id: 'k12b-mag',
                name: 'Wydłużony magazynek',
                notes: '',
                compendiumId: 'attachment.extended-magazine',
                qty: 1,
              },
            ],
          },
        },
      }),
      'character:update Kuba',
    );
    gmApi = await apiGm();
    kubaSocket = (await playerSocket(gmApi, KUBA.player)).socket;
    await bringToDoctor(gm, KUBA.card);
    const seated = await seat(cast, [KUBA.player], CHROME_SCENE);
    kuba = seated.players[0]!;
    for (const actor of [seated.mg, kuba]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    kubaSocket?.close();
    await gmApi?.dispose();
    await cast.closeAll();
  });

  test('K12 REK-17 Wróbel wbudowuje ciężki pistolet ze smartgunem — „Wszczep” czeka na wybór broni', async () => {
    await installWithChoice(GUN, 'Broń w rękę', 'Ciężki pistolet', 'Prawa cyberręka');
    const row = rowsOf(cardOf(KUBA.card), 'wysuwana-bron-dystansowa')[0]!;
    const weapon = sheet().weapons.find((candidate) => candidate.id === `chrome:${row.id}`);
    expect(weapon).toMatchObject({
      name: 'Ciężki pistolet',
      compendiumId: 'weapon.heavy-pistol',
      attachmentIds: ['attachment.smartgun-link'],
      chromeWeapon: 'wysuwana-bron-dystansowa',
    });
    expect(sheet().weapons.some((candidate) => candidate.id === 'k12b-pistol')).toBe(false);
    // Dodatki na stałe — zdjąć się nie da.
    expect(
      await emitAck(kubaSocket, 'weapon:attachment', {
        characterId: characterId(KUBA.card),
        weaponRowId: `chrome:${row.id}`,
        attachmentId: 'attachment.smartgun-link',
        action: 'unmount',
      }),
    ).toEqual({ ok: false, error: 'ATTACHMENT_FIXED' });
  });

  test('K12 REK-03 Cyberdek wbudowuje podpięty dek z Programem — gniazdo więcej, odpiąć się nie da', async () => {
    // Kuba podpina tani dek i wkłada Gumkę — wejdą w rękę razem.
    dataOf(
      await emitAck(kubaSocket, 'character:deck', {
        characterId: characterId(KUBA.card),
        action: 'plug',
        rowId: 'k12b-tani',
      }),
      'character:deck plug',
    );
    dataOf(
      await emitAck(kubaSocket, 'character:deck', {
        characterId: characterId(KUBA.card),
        action: 'install',
        rowId: 'k12b-gumka',
      }),
      'character:deck install',
    );
    const plugged = sheet().cyberdeck!;
    await installWithChoice(DECK, 'Dek w rękę', `${plugged.name} (podpięty)`, 'Lewa cyberręka');
    const row = rowsOf(cardOf(KUBA.card), 'cyberdek')[0]!;
    expect(sheet().cyberdeck).toMatchObject({ slots: plugged.slots + 1, builtIn: row.id });
    expect(sheet().cyberdeck?.installed).toHaveLength(1);
    expect(
      await emitAck(kubaSocket, 'character:deck', {
        characterId: characterId(KUBA.card),
        action: 'unplug',
      }),
    ).toEqual({ ok: false, error: 'DECK_BUILT_IN' });
    const card = await openSheet(kuba, KUBA.card);
    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const deck = kuba.page.locator('[data-sheet-panel="cyberdeck"]');
    await expect(deck.locator('.cp-deck-tag', { hasText: 'w cyberręce' })).toBeVisible();
    await expect(deck.getByRole('button', { name: 'Odłącz cyberdek' })).toHaveCount(0);
    await closeSheet(kuba.page);
  });

  test('K12 REK-19 granatnik z ręki: jeden granat, z dodatków tylko Złącze smartguna', async () => {
    await gmInstall(LAUNCHER, 'armRight');
    const row = rowsOf(cardOf(KUBA.card), 'wysuwany-granatnik')[0]!;
    expect(sheet().weapons.find((candidate) => candidate.id === `chrome:${row.id}`)).toMatchObject({
      compendiumId: 'weapon.grenade-launcher',
      ammoCurrent: 1,
      ammoMax: 1,
    });
    expect(
      await emitAck(kubaSocket, 'weapon:attachment', {
        characterId: characterId(KUBA.card),
        weaponRowId: `chrome:${row.id}`,
        attachmentId: 'attachment.extended-magazine',
        action: 'mount',
      }),
    ).toEqual({ ok: false, error: 'ATTACHMENT_DOES_NOT_FIT' });
  });

  test('K12 G4 Wysuwana tarcza: „Rozłóż” z karty, potem „Wymień tarczę” na kuloodporną', async () => {
    await gmInstall(SHIELD, 'armLeft');
    const row = rowsOf(cardOf(KUBA.card), 'wysuwana-tarcza')[0]!;
    const shieldId = `chrome:${row.id}`;
    expect(sheet().armor.find((a) => a.id === shieldId)).toMatchObject({
      sp: 10,
      spCurrent: 10,
      equipped: false,
    });
    // MG zużywa tarczę z ręki do 3 PW — wymiana ma co poprawić.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(KUBA.card),
        patch: {
          data: {
            armor: sheet().armor.map((a) => (a.id === shieldId ? { ...a, spCurrent: 3 } : a)),
          },
        },
      }),
      'character:update tarcza 3',
    );
    const card = await openSheet(kuba, KUBA.card);
    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    await card.getByRole('button', { name: 'Rozłóż', exact: true }).click();
    await expect.poll(() => sheet().armor.find((a) => a.id === shieldId)?.equipped).not.toBe(false);
    await expect(card.getByRole('button', { name: 'Złóż', exact: true })).toBeVisible();
    await test.info().attach('karta Kuby — tarcza z ręki rozłożona', {
      body: await card.screenshot(),
      contentType: 'image/png',
    });
    await card.getByRole('button', { name: 'Wymień tarczę', exact: true }).click();
    await expect.poll(() => sheet().armor.find((a) => a.id === shieldId)?.spCurrent).toBe(10);
    expect(sheet().armor.find((a) => a.id === 'k12b-bp')).toMatchObject({
      spCurrent: 3,
      equipped: false,
    });
    await closeSheet(kuba.page);
  });

  test('K12 wyjęcie u Wróbel: pistolet wraca do Wyposażenia, dek się psuje, Program zostaje', async () => {
    const remove = async (slug: string) => {
      const row = rowsOf(cardOf(KUBA.card), slug)[0]!;
      const items = await chromeOffer(kubaSocket, KUBA.card);
      const item = items.find((candidate) => candidate.id === `remove:${row.id}`)!;
      dataOf(
        await emitAck(kubaSocket, 'chrome:operate', {
          surgeonTokenId: tokenOn(DOCTOR).id,
          characterId: characterId(KUBA.card),
          itemId: item.id,
          expectPrice: item.price,
        }),
        `chrome:operate wyjęcie ${slug}`,
      );
      return row;
    };
    const gun = await remove('wysuwana-bron-dystansowa');
    expect(sheet().weapons.find((row) => row.id === `${gun.id}-bron`)).toMatchObject({
      name: 'Ciężki pistolet',
      compendiumId: 'weapon.heavy-pistol',
      attachmentIds: ['attachment.smartgun-link'],
    });
    await remove('cyberdek');
    expect(sheet().cyberdeck).toBeNull();
    expect(sheet().gear.some((row) => row.compendiumId === 'program.gumka')).toBe(true);
    expect(sheet().gear.some((row) => row.compendiumId === 'gear.cyberdek-niskiej-jakosci')).toBe(
      false,
    );
  });
});
