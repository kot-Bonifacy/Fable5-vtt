import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { sceneByName } from '../../fixtures/regresja.ts';
import {
  ROLES,
  ROLE_SCENE,
  TARGET,
  breakdownRow,
  cardData,
  dataOf,
  gmSocket,
  lastMessageId,
  rollAfter,
  seatRole,
  startFromRoleStart,
  tokenIdOf,
} from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { shakeCup } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Przegląd Ulepszania Technika z 16.12.2026 (s. 148): tabela PT i czasu, remis
 * jako porażka, „tylko raz” na stosie, pancerz i tarcza, broń egzotyczna z jednym
 * rodzajem naboju (s. 347) i Wytwarzanie wg FAQ. Wszystko z ekranu gracza,
 * w robotach drużyny. Chrom i Medyk: `54-cyborgizacje/t79-k19b-ulepszenia`.
 */

const TECH = ROLES.tech;
const SOLO = ROLES.solo;

type Row = {
  id: string;
  name: string;
  qty?: number;
  compendiumId?: string;
  upgrade?: string;
  upgradeAmmoId?: string;
  sp?: number;
  spCurrent?: number;
  ammoId?: string;
  ammoCurrent?: number;
  attachmentIds?: string[];
};
type Sheet = { armor: Row[]; weapons: Row[]; gear: Row[]; eddies: number };

const piece = (id: string, slug: string, sp: number, extra = {}) => ({
  id,
  name: `Próbka ${id}`,
  notes: '',
  compendiumId: `armor.${slug}`,
  sp,
  spCurrent: sp,
  location: 'body',
  equipped: false,
  ...extra,
});
const gun = (id: string, slug: string, name: string, extra = {}) => ({
  id,
  name,
  notes: '',
  compendiumId: `weapon.${slug}`,
  damage: '2k6',
  ammoCurrent: 4,
  ammoMax: 8,
  ammoType: '',
  rof: '1',
  ...extra,
});
const thing = (id: string, compendiumId: string, name: string, qty = 1) => ({
  id,
  name,
  notes: '',
  compendiumId,
  qty,
});

test.describe.serial('@szybkie T71 Technik — Ulepszanie wg podręcznika', () => {
  test.describe.configure({ timeout: 3 * 60_000 });
  let mg: Actor;
  let bartek: Actor;
  let card: Locator;
  let gm: Socket;

  const tech = () => cardData<Sheet>(TECH.card);
  const solo = () => cardData<Sheet>(SOLO.card);
  const shop = () => card.locator('[data-sheet-panel="fabrication"] details.team-workshop');
  const target = (owner: string, list: string, rowId: string) =>
    shop().locator(`[data-upgrade-target="${characterId(owner)}:${list}:${rowId}"]`);

  async function give(owner: string, data: object): Promise<void> {
    dataOf(
      await emitAck(gm, 'character:update', { characterId: characterId(owner), patch: { data } }),
      `character:update ${owner}`,
    );
  }

  /** Roboty drużyny na karcie Śrubki, ze świeżą listą z serwera. */
  async function workshop(): Promise<void> {
    card = await openSheet(bartek, TECH.card);
    if ((await shop().getAttribute('open')) === null) await shop().locator('summary').click();
    await shop().getByRole('button', { name: 'Odśwież listę' }).click();
    // Odpowiedź czeka za kośćmi poprzedniego rzutu, a te potrafią leżeć ponad 10 s.
    await expect(shop().getByRole('button', { name: 'Odśwież listę' })).toBeEnabled({
      timeout: 30_000,
    });
  }

  /** Wybór sposobu z listy, „Ulepsz”, kubek — i karta rzutu. */
  async function upgrade(row: Locator, choice: string, faces: number[]) {
    await row.getByRole('combobox', { name: /^Sposób Ulepszania/ }).selectOption(choice);
    const since = lastMessageId();
    scriptDice(faces);
    await row.getByRole('button', { name: /^Ulepsz:/ }).click();
    await shakeCup(bartek.page);
    const roll = await rollAfter(since, 'Ulepszanie', 'roll');
    expect(pendingDice()).toBe('');
    return roll;
  }

  const optionsOf = (row: Locator) =>
    row
      .locator('option')
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLOptionElement).value).filter((value) => value !== ''),
      );

  test.beforeAll(async ({ cast }) => {
    await startFromRoleStart();
    ({ mg, player: bartek, card } = await seatRole(cast, 'tech'));
    gm = await gmSocket();
    await give(TECH.card, {
      fabrication: { upgrade: 4, fabricate: 4 },
      eddies: 900_000,
      skills: {
        ...cardData<{ skills: object }>(TECH.card).skills,
        'electronics-security': 4,
      },
    });
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('TEC-07 TEC-08 TEC-09 tabela s. 148 na ekranie: PT, czas i surowce każdego pasma', async () => {
    await give(SOLO.card, {
      armor: [
        piece('codz', 'leathers', 4),
        piece('drogi', 'kevlar', 7),
        piece('prem', 'light-armorjack', 11),
        piece('koszt', 'heavy-armorjack', 13),
        piece('bkoszt', 'bodyweight-suit', 11),
        piece('luks', 'metalgear', 18),
      ],
      weapons: [gun('slux', 'malorian-arms-3516', 'Malorian')],
    });
    await workshop();
    const book: [string, string, number, string, string][] = [
      ['armor', 'codz', 9, '1 godzina', '200'],
      ['armor', 'drogi', 13, '6 godzin', '500'],
      ['armor', 'prem', 17, '1 dzień', '1 000'],
      ['armor', 'koszt', 21, '1 tydzień', '5 000'],
      ['armor', 'bkoszt', 24, '2 tygodnie', '10 000'],
      ['armor', 'luks', 29, '30 dni', '50 000'],
      // „1 miesiąc” zegar świata pisze jako 30 dni; Superluksusowe — miesiąc na
      // 10 000 ed z podręcznika, czyli 100 000 ed w cenniku domowym.
      ['weapons', 'slux', 29, '30 dni', '100 000'],
    ];
    for (const [list, rowId, dv, time, cost] of book) {
      const row = target(SOLO.card, list, rowId);
      await expect(row, rowId).toContainText(`PT ${dv}`);
      const hint =
        (await row.getByRole('button', { name: /^Ulepsz:/ }).getAttribute('title')) ?? '';
      const plain = hint.replace(/\u00a0/g, ' ');
      expect(plain, rowId).toContain(`PT ${dv} · ${time} pracy`);
      expect(plain, rowId).toContain(`Surowce ${cost} ed`);
    }
  });

  test('TEC-08 TEC-09 remis z PT to porażka: pół czasu, surowce zostają, rzecz bez zmian', async () => {
    const before = tech().eddies;
    // TECH 8 + Podstawowe naprawy 6 + Ulepszanie 4 + kość 3 = 21 — dokładnie PT.
    const roll = await upgrade(target(SOLO.card, 'armor', 'koszt'), 'armorSp', [3]);
    expect(roll.total).toBe(21);
    expect(roll.outcome).toMatchObject({ success: false, label: 'Trzeba zacząć od nowa' });
    expect(roll.clock).toMatchObject({ minutes: (7 * 24 * 60) / 2 });
    expect(tech().eddies).toBe(before);
    expect(solo().armor.find((row) => row.id === 'koszt')?.upgrade).toBeUndefined();
  });

  test('TEC-10 TEC-11 „+1 OB” Testem — raz; tarcza ma PW, więc go nie dostaje', async () => {
    const before = tech().eddies;
    const roll = await upgrade(target(SOLO.card, 'armor', 'koszt'), 'armorSp', [4]);
    expect(roll.outcome, JSON.stringify(roll.outcome)).toMatchObject({ label: 'Ulepszone' });
    await expect
      .poll(() => solo().armor.find((row) => row.id === 'koszt'))
      .toMatchObject({ sp: 14, spCurrent: 14, upgrade: 'armorSp' });
    expect(tech().eddies).toBe(before - 5_000);

    await give(SOLO.card, {
      armor: [...solo().armor, piece('tarcza', 'bulletproof-shield', 10, { location: 'shield' })],
    });
    await workshop();
    await expect(target(SOLO.card, 'armor', 'koszt')).toHaveCount(0);
    expect(await optionsOf(target(SOLO.card, 'armor', 'tarcza'))).toEqual(['fastRepair']);
    const forged = await emitAck(await bartek.socket(), 'character:roll', {
      characterId: characterId(TECH.card),
      request: {
        kind: 'itemUpgrade',
        repairTarget: {
          kind: 'item',
          characterId: characterId(SOLO.card),
          list: 'armor',
          rowId: 'tarcza',
        },
        itemUpgradeId: 'armorSp',
      },
      visibility: 'public',
    });
    expect(forged).toEqual({ ok: false, error: 'UPGRADE_NOT_FOR_ITEM' });
  });

  test('TEC-15 „Szybsza naprawa” tylko na pancerzu i naprawdę połowi czas naprawy', async () => {
    const roll = await upgrade(target(SOLO.card, 'armor', 'prem'), 'fastRepair', [9]);
    expect(roll.outcome).toMatchObject({ label: 'Ulepszone' });
    await expect
      .poll(() => solo().armor.find((row) => row.id === 'prem')?.upgrade)
      .toBe('fastRepair');
    await give(SOLO.card, {
      armor: solo().armor.map((row) => (row.id === 'prem' ? { ...row, spCurrent: 3 } : row)),
      weapons: [gun('pistolet', 'heavy-pistol', 'Ciężki pistolet')],
      gear: [thing('racja', 'gear.racje-zywnosciowe-mre', 'Racje MRE', 5)],
    });
    await workshop();
    const repair = shop()
      .locator('[data-repair-target]', { hasText: 'Próbka prem' })
      .getByRole('button', { name: /^Napraw:/ });
    // Premium: dzień pracy, po ulepszeniu pół — a PT zostaje.
    await expect(repair).toHaveAttribute('title', /PT 17 · 12 godzin pracy/);
    expect(await optionsOf(target(SOLO.card, 'weapons', 'pistolet'))).toEqual([
      'slot',
      'excellent',
    ]);
    await expect(target(SOLO.card, 'gear', 'racja')).toHaveCount(0);
  });

  test('TEC-10 stos trzech Cyberok: ulepsza się jedno, za cenę jednego', async () => {
    const before = tech().eddies;
    await give(SOLO.card, { gear: [thing('oczy', 'cyberware.cyberoko', 'Cyberoko', 3)] });
    await workshop();
    // TECH 8 + Cyberinżynieria 4 + Ulepszanie 4 + kość 7 = 23 > PT 17.
    const roll = await upgrade(target(SOLO.card, 'gear', 'oczy'), 'humanity', [7]);
    expect(breakdownRow(roll, 'Cyberinżynieria'), JSON.stringify(roll.breakdown)).toBeDefined();
    expect(roll.outcome).toMatchObject({ label: 'Ulepszone' });
    await expect
      .poll(() => solo().gear.map((row) => [row.qty, row.upgrade ?? null]))
      .toEqual([
        [2, null],
        [1, 'humanity'],
      ]);
    expect(tech().eddies).toBe(before - 1_000);
    // Dwa zwykłe dalej wolno ulepszyć.
    await workshop();
    await expect(target(SOLO.card, 'gear', 'oczy')).toBeVisible();
  });

  test('TEC-17 broń egzotyczna: tylko zwykła amunicja, po Ulepszaniu jeden wybrany rodzaj', async () => {
    await give(TECH.card, {
      weapons: [gun('egzo', 'pistolet-pneumatyczny', 'Pistolet pneumatyczny')],
    });
    const load = async (ammoId: string | null) =>
      emitAck(await bartek.socket(), 'weapon:reload', {
        characterId: characterId(TECH.card),
        weaponRowId: 'egzo',
        ammoId,
      });
    expect(await load('ammo.armour-piercing')).toEqual({ ok: false, error: 'EXOTIC_AMMO_ONLY' });

    await workshop();
    const row = target(TECH.card, 'weapons', 'egzo');
    const picks = (await optionsOf(row)).filter((value) => value.startsWith('exoticAmmo'));
    expect(picks).toContain('exoticAmmo:ammo.armour-piercing');
    expect(picks).not.toContain('exoticAmmo:ammo.standard');
    await row.scrollIntoViewIfNeeded();
    await bartek.page.screenshot({ path: test.info().outputPath('egzotyk-lista.png') });
    // TECH 8 + Naprawa broni 4 + Ulepszanie 4 + kość 7 = 23 > PT 17.
    const roll = await upgrade(row, 'exoticAmmo:ammo.armour-piercing', [7]);
    expect(roll.title).toContain('Amunicja niestandardowa: Amunicja przeciwpancerna');
    expect(roll.outcome).toMatchObject({ label: 'Ulepszone' });
    await expect
      .poll(() => tech().weapons.find((weapon) => weapon.id === 'egzo'))
      .toMatchObject({ upgrade: 'exoticAmmo', upgradeAmmoId: 'ammo.armour-piercing' });

    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    await expect(card.locator('.item-upgrade-chip')).toContainText(
      'Amunicja niestandardowa: Amunicja przeciwpancerna',
    );
    const picker = card.getByRole('combobox', { name: 'Rodzaj naboju: Pistolet pneumatyczny' });
    await expect(picker.locator('option')).toHaveText(['Zwykła', 'Amunicja przeciwpancerna']);
    await picker.selectOption('ammo.armour-piercing');
    await expect
      .poll(() => tech().weapons.find((weapon) => weapon.id === 'egzo')?.ammoId)
      .toBe('ammo.armour-piercing');
    expect(await load('ammo.rubber')).toEqual({ ok: false, error: 'EXOTIC_AMMO_ONLY' });
    await closeSheet(bartek.page);
  });

  test('s. 347 niestandardowe naboje sprzed zmiany: dostrzelać wolno, przeładowanie daje zwykłe', async () => {
    await give(TECH.card, {
      weapons: [
        gun('stary', 'pistolet-strzalkowy', 'Pistolet strzałkowy', {
          ammoId: 'ammo.armour-piercing',
          ammoCurrent: 8,
        }),
      ],
    });
    const reload = async () =>
      emitAck(await bartek.socket(), 'weapon:reload', {
        characterId: characterId(TECH.card),
        weaponRowId: 'stary',
      });
    const gunRow = () => tech().weapons.find((weapon) => weapon.id === 'stary');
    // Pełny magazynek: klik niczego nie wyrzuca.
    expect(await reload()).toMatchObject({ ok: true });
    expect(gunRow()?.ammoId).toBe('ammo.armour-piercing');
    await give(TECH.card, {
      weapons: tech().weapons.map((row) => (row.id === 'stary' ? { ...row, ammoCurrent: 2 } : row)),
    });
    expect(await reload()).toMatchObject({ ok: true });
    expect(gunRow()).toMatchObject({ ammoCurrent: 8 });
    expect(gunRow()?.ammoId).toBeUndefined();
  });

  test('FAQ Wytwarzanie: program Elektroniką, trucizna Podstawowymi naprawami; narkotyków nie', async () => {
    await workshop();
    const search = shop().getByRole('searchbox', { name: 'Wytwarzanie: szukaj w Kompendium' });
    const make = async (query: string, entryId: string, skill: string) => {
      await search.fill(query);
      const row = shop().locator(`[data-fabricate-entry="${entryId}"]`);
      const since = lastMessageId();
      scriptDice([9]);
      await row.getByRole('button', { name: /^Wytwórz:/ }).click();
      await shakeCup(bartek.page);
      const roll = await rollAfter(since, 'Wytwarzanie', 'roll');
      expect(breakdownRow(roll, skill), JSON.stringify(roll.breakdown)).toBeDefined();
      expect(roll.outcome, JSON.stringify(roll.outcome)).toMatchObject({ label: 'Wytworzone' });
      expect(pendingDice()).toBe('');
      await expect
        .poll(() => tech().gear.filter((item) => item.compendiumId === entryId).length)
        .toBe(1);
    };
    await make('Robak', 'program.robak', 'Elektronika i zabezpieczenia');
    // Poziom sklepu kampanii (2) ogranicza Wytwarzanie gracza jak zakup — trucizna ma 4.
    const locked = await emitAck(await bartek.socket(), 'character:roll', {
      characterId: characterId(TECH.card),
      request: {
        kind: 'fabricate',
        repairTarget: { kind: 'entry', entryId: 'gear.fiolka-trucizny' },
      },
      visibility: 'public',
    });
    expect(locked).toEqual({ ok: false, error: 'SHOP_TIER_LOCKED:4:2' });
    dataOf(await emitAck(gm, 'shop:tier', { tier: 4 }), 'shop:tier');
    await make('trucizny', 'gear.fiolka-trucizny', 'Podstawowe naprawy');
    await make('Komputer', 'gear.komputer', 'Elektronika i zabezpieczenia');
    await search.fill('Syntkoka');
    await expect(shop().getByText('Nic takiego do wytworzenia.')).toBeVisible();
    await closeSheet(bartek.page);
  });

  test('TEC-12 TEC-13 skutek w grze: cztery dodatki na ulepszonej broni, +1 z Doskonałej w ataku', async () => {
    const id = characterId(SOLO.card);
    const four = [
      'attachment.night-sight',
      'attachment.sniper-scope',
      'attachment.bayonet',
      'attachment.extended-magazine',
    ];
    await give(SOLO.card, {
      weapons: [
        gun('karabin', 'assault-rifle', 'Karabin szturmowy', { ammoCurrent: 25, ammoMax: 25 }),
        gun('pistolet', 'heavy-pistol', 'Ciężki pistolet'),
      ],
      gear: four.map((entryId, index) => thing(`dod-${index}`, entryId, entryId)),
    });
    await workshop();
    await upgrade(target(SOLO.card, 'weapons', 'karabin'), 'slot', [9]);
    await expect
      .poll(() => solo().weapons.find((row) => row.id === 'karabin')?.upgrade)
      .toBe('slot');
    await workshop();
    await upgrade(target(SOLO.card, 'weapons', 'pistolet'), 'excellent', [9]);
    await expect
      .poll(() => solo().weapons.find((row) => row.id === 'pistolet')?.upgrade)
      .toBe('excellent');
    await closeSheet(bartek.page);

    for (const attachmentId of four) {
      const mounted = await emitAck(gm, 'weapon:attachment', {
        characterId: id,
        weaponRowId: 'karabin',
        attachmentId,
        action: 'mount',
      });
      expect(mounted, attachmentId).toMatchObject({ ok: true });
    }
    expect(solo().weapons.find((row) => row.id === 'karabin')?.attachmentIds).toHaveLength(4);

    dataOf(await emitAck(gm, 'scene:view', { sceneId: sceneByName(ROLE_SCENE).id }), 'scene:view');
    dataOf(
      await emitAck(gm, 'weapon:draw', { characterId: id, weaponRowId: 'pistolet', mode: 'draw' }),
      'weapon:draw',
    );
    const since = lastMessageId();
    scriptDice([6, 6, 6, 6, 6]);
    dataOf(
      await emitAck(gm, 'attack:roll', {
        characterId: id,
        attackerTokenId: tokenIdOf(SOLO.card),
        targetTokenId: tokenIdOf(TARGET),
        request: { weaponRowId: 'pistolet', mode: 'single' },
      }),
      'attack:roll',
    );
    const shot = await rollAfter(since, 'Ciężki pistolet');
    expect(breakdownRow(shot, 'Broń doskonałej jakości')?.value).toBe(1);
    for (const actor of [mg, bartek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
