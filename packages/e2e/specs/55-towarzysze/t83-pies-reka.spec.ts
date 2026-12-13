import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import {
  CELL,
  DOG_PRICE,
  KENNEL,
  OWNER,
  STRANGER,
  YARD,
  activeFigure,
  addStranger,
  buildYard,
  cellsBetween,
  centreOf,
  dogLines,
  dogSheet,
  fromDictionary,
  hpOf,
  startFight,
  stockDog,
  takeDog,
  type Yard,
} from '../../fixtures/pies.ts';
import { queryOne, seat } from '../../fixtures/regresja.ts';
import { cardData, lastMessageId, rollAfter } from '../../fixtures/role.ts';
import { clickOnMap, walkOnMap } from '../../fixtures/scene.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, shakeCup } from '../../fixtures/table.ts';
import { closeSheet, clientsSeeTurn, noDodge, openSheet } from '../../fixtures/walka.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * Etap 83f, część „Ręcznie”: pies od zakupu do ugryzienia, bez modelu (martwy
 * gateway). Marek i Ola w Firefoksie, MG w Chromium. Reguły i odmowy każdej
 * ścieżki mają testy `shared` i serwera (`animals.test.ts`) — tu stoi to, co widzi
 * i klika człowiek: zwierzę na ladzie, okno „Nowy pies”, uproszczona karta,
 * „Głos” w belce i tura psa prowadzona kubkiem właściciela.
 */

const DOG = 'Reks';

test.describe.serial('@szybkie T83 pies prowadzony ręką', () => {
  let yard: Yard;
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;

  test.beforeAll(async ({ cast }) => {
    yard = await buildYard(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    const seated = await seat(cast, ['Marek', 'Ola'], YARD);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
  });

  test.afterAll(async ({ cast }) => {
    yard?.gm.close();
    await cast.closeAll();
  });

  test('zwierzę na ladzie zdalnego sklepu: „Nowy pies” pyta o imię przed zapłatą', async () => {
    const page = marek.page;
    await stockDog(yard.gm);
    await page.getByRole('button', { name: '🛒 Sklepy (1)' }).click();
    await page.getByRole('button', { name: KENNEL }).click();
    const entry = page.locator('section[aria-label="Wymiana"] .animal-offer');
    await entry.getByRole('button', { name: /^Kup — 10\s000/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Nowy pies' });
    await expect(dialog).toContainText(OWNER);
    const pay = dialog.getByRole('button', { name: /^Zapłać/ });
    await expect(pay).toBeDisabled();
    await dialog.getByLabel('Imię psa').fill(DOG);
    await pay.click();
    await expect(dialog).toHaveCount(0);

    // Karta psa z właścicielem, figura tuż obok Kowala, portfel lżejszy o cenę.
    await expect.poll(() => cardData<{ eddies: number }>(OWNER).eddies).toBe(12_500 - DOG_PRICE);
    expect(dogSheet(DOG).creature).toMatchObject({
      species: 'dog',
      temperament: 'alert',
      mode: 'manual',
      ownerCharacterId: characterId(OWNER),
    });
    expect(cellsBetween(OWNER, DOG)).toBeLessThanOrEqual(1);
    // Kupiony zszedł z lady; jeden pies na postać — zakup następnego gaśnie.
    await expect(entry).toHaveCount(0);
    await stockDog(yard.gm, 'Hodowla 83 bis');
    await page.getByRole('button', { name: 'Zamknij okno wymiany' }).click();
    await page.getByRole('button', { name: '🛒 Sklepy (2)' }).click();
    await page.getByRole('button', { name: 'Hodowla 83 bis' }).click();
    await expect(entry).toContainText(`Ma psa: ${DOG}`);
    await expect(entry.getByRole('button', { name: /^Kup —/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Zamknij okno wymiany' }).click();
    await closeNotices(page);
  });

  test('karta psa jest uproszczona; imię zmienia gracz, charakter tylko MG', async () => {
    const card = await openSheet(marek, DOG);
    await expect(card.locator('.sheet-page--animal')).toBeVisible();
    await expect(card.locator('.sheet-tabs')).toHaveCount(0);
    await expect(card).toContainText('Kły');
    await expect(card).toContainText('Portret psa nadaje MG.');
    await expect(card.getByLabel('Charakter psa')).toHaveCount(0);
    const dogId = characterId(DOG);
    const nameNow = () =>
      queryOne<{ name: string }>('SELECT name FROM Character WHERE id = ?', dogId)!.name;
    const name = marek.page.getByLabel('Imię psa');
    await name.fill('Burek');
    await expect.poll(nameNow).toBe('Burek');
    // Imię na mapie idzie za kartą — figury gracz nie edytuje.
    await expect
      .poll(async () => {
        const { tokens } = await ola.store<{
          tokens: Record<string, { name: string; characterId?: string | null }>;
        }>('token');
        return Object.values(tokens).map((token) => token.name);
      })
      .toContain('Burek');
    await name.fill(DOG);
    await expect.poll(nameNow).toBe(DOG);
    await closeSheet(marek.page);

    const gmCard = await openSheet(mg, DOG);
    await gmCard.getByLabel('Charakter psa').selectOption({ label: 'agresywny' });
    await expect.poll(() => dogSheet(DOG).creature.temperament).toBe('aggressive');
    await closeSheet(mg.page);
  });

  test('psa nie da się uzbroić, opancerzyć ani schromować', async () => {
    const dogId = characterId(DOG);
    const player = await marek.socket();
    const before = JSON.stringify(dogSheet(DOG));
    const row = { id: 'x83', name: 'Próba', notes: '', compendiumId: '' };
    const attempts: [string, string, Record<string, unknown>][] = [
      [
        'ANIMAL_NO_WEAPONS',
        'character:update',
        {
          characterId: dogId,
          patch: {
            data: {
              weapons: [{ ...row, damage: '2k6', ammoCurrent: 0, ammoMax: 0, ammoType: '' }],
            },
          },
        },
      ],
      [
        'ANIMAL_NO_ARMOR',
        'character:update',
        {
          characterId: dogId,
          patch: { data: { armor: [{ ...row, sp: 11, spCurrent: 11, location: 'body' }] } },
        },
      ],
      [
        'ANIMAL_NO_CHROME',
        'character:update',
        { characterId: dogId, patch: { data: { cyberware: [row] } } },
      ],
      [
        'ANIMAL_NO_GEAR',
        'inventory:give',
        { fromCharacterId: characterId(OWNER), toCharacterId: dogId, eddies: 5, items: [] },
      ],
    ];
    for (const [code, event, payload] of attempts) {
      expect(await emitAck(player, event, payload), `${event} ${code}`).toEqual({
        ok: false,
        error: code,
      });
    }
    expect(JSON.stringify(dogSheet(DOG)), 'karta psa bez zmian').toBe(before);
    expect(dogSheet(DOG).weapons.map((weapon) => weapon.name)).toEqual(['Kły']);
  });

  test('„Głos” z belki: wiersz ze słownika i dymek u całego stołu, rządek tylko u MG', async () => {
    const rail = await takeDog(mg, DOG);
    const since = lastMessageId();
    const texts = async (actor: Actor) =>
      actor.page.evaluate(() => window.__vttE2E?.counts().pixi?.texts ?? 0);
    const quiet = await texts(ola);
    // Szczeknięcie słychać też u Oli: jej przeglądarka bierze próbkę głosu.
    const heard = ola.page.waitForResponse(/\/sfx\/dog\/bark-\d\.ogg$/);
    await rail.getByRole('button', { name: 'Szczeknij' }).click();
    expect((await heard).ok()).toBe(true);
    await expect.poll(() => dogLines(since).length).toBe(1);
    const bark = dogLines(since)[0]!;
    expect(bark.sound).toBe('bark');
    expect(fromDictionary(bark), bark.text).toBe(true);
    // Dymek nad figurą u Oli: jeden napis Pixi więcej, po ~3 s znika.
    await expect.poll(() => texts(ola), { intervals: [100] }).toBeGreaterThan(quiet);
    await expect.poll(() => texts(ola)).toBe(quiet);
    for (const actor of [mg, marek, ola]) {
      await actor.page.getByRole('button', { name: /^Czat/ }).first().click();
      const line = actor.page.locator('.chat-message--animal').last();
      await expect(line, actor.name).toContainText(DOG);
      await expect(line, actor.name).toContainText(bark.text);
    }

    // Mowa ciała z rozwijanego menu; serwer ma sekundę sita na jeden głos.
    await mg.page.waitForTimeout(1_100);
    await rail.getByRole('button', { name: /^Więcej/ }).click();
    await rail.getByRole('button', { name: 'Merda ogonem' }).click();
    await expect.poll(() => dogLines(since).at(-1)?.body).toBe('wag');
    expect(fromDictionary(dogLines(since).at(-1)!)).toBe(true);

    // Właściciel prowadzi psa, ale odgłosów ani gestów nie wybiera (13.12).
    const own = await takeDog(marek, DOG);
    await expect(own.getByTestId('hud-voice')).toHaveCount(0);
    await expect(own.getByRole('button', { name: /Szczeknij|^Więcej/ })).toHaveCount(0);
    expect(
      await emitAck(await marek.socket(), 'animal:voice', {
        characterId: characterId(DOG),
        sound: 'none',
        body: 'wag',
      }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });

    // Ola psa widzi i słyszy, ale belki psa nie dostaje.
    await clickOnMap(ola.page, centreOf(DOG));
    await ola.page.waitForTimeout(500);
    await expect(ola.page.getByTestId('hud-voice')).toHaveCount(0);
    await expect(ola.page.getByTestId('hud-animal')).toHaveCount(0);
    expect(
      await emitAck(await ola.socket(), 'animal:voice', {
        characterId: characterId(DOG),
        sound: 'bark',
        body: 'none',
      }),
    ).toMatchObject({ ok: false });
  });

  test('tura psa ręką: marsz klikiem, Kły z kubka właściciela, „Kończę turę”', async () => {
    test.setTimeout(3 * 60_000);
    const page = marek.page;
    await addStranger(yard, 10, 5);
    await startFight(yard, [DOG, STRANGER, OWNER]);
    await clientsSeeTurn(mg, marek);
    const rail = await takeDog(marek, DOG);
    // „Ręcznie”: rozkazów ani odliczania nie ma, pies czeka na rękę.
    await expect(rail.getByRole('radio', { name: 'Ręcznie' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(rail.getByRole('group', { name: 'Rozkaz' })).toHaveCount(0);
    await expect(page.getByTestId('hud-animal-turn')).toHaveCount(0);

    await walkOnMap(page, { x: 9.5 * CELL, y: 5.5 * CELL });
    await expect.poll(() => cellsBetween(DOG, STRANGER), { timeout: 20_000 }).toBe(1);

    // Kły bierze do pyska sam start tury — klik w kafel by je odłożył.
    await expect(rail.locator('.hud-armed')).toContainText('W ręku: Kły');
    const since = lastMessageId();
    // ZW 7 + Bijatyka 6 + 9 = 22; MG odpowiada „Bez uniku”.
    scriptDice([9]);
    await clickOnMap(page, centreOf(STRANGER));
    await expect(page.locator('.dice-cup')).toHaveAttribute('title', /Kły/);
    await shakeCup(page);
    const attack = await rollAfter(since, 'Kły', 'roll');
    expect(attack.attack, JSON.stringify(attack)).toMatchObject({ hit: true });
    // Pies prowadzony ręką sam warczy przy ugryzieniu.
    await expect.poll(() => dogLines(since).length).toBe(1);
    expect(dogLines(since)[0]!.body).toBe('teeth');
    expect(fromDictionary(dogLines(since)[0]!)).toBe(true);
    await noDodge(mg, attack.id, 'Kły');
    await expect(page.locator('.dice-cup')).toHaveAttribute('title', /— obrażenia/, {
      timeout: 20_000,
    });
    const hp = hpOf(STRANGER);
    scriptDice([4, 5]);
    await shakeCup(page);
    // 2k6 = 9 w statystę bez pancerza.
    await expect.poll(() => hpOf(STRANGER), { timeout: 20_000, message: 'PW Zbira' }).toBe(hp - 9);

    await page.getByRole('button', { name: 'Kończę turę' }).click();
    await expect.poll(activeFigure).toBe(STRANGER);
  });
});
