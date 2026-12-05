import type { APIRequestContext, Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  DOCTOR,
  bringToDoctor,
  cardOf,
  chromeEntry,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  humanityDice,
  lastChatId,
  openClinic,
  playerSocket,
  rollCardAfter,
  rowsOf,
  scriptedLoss,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { apiGm, characterId } from '../../fixtures/nocna-zmiana.ts';
import { sceneByName, seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79d2, konfiguracja **K07 — czipy** w kształcie docelowym po bramce MG
 * (`etap-79-chrom-weryfikacja.md`, wiersze SYN-03, SYN-08, PRZ-08, PRZ-09
 * macierzy `chrom-macierz.md`; B4, B8, G17).
 *
 * Dorota („Chrom SYN-A”, Firefox) ma od MG Sprzęg i dwa Gniazda czipów, a w
 * Wyposażeniu dwa Czipy Umiejętności:
 *
 * - **B8 (#95)** — w oknie Doktor Wróbel „Wszczep” czeka na Umiejętność; po
 *   wyborze Broni krótkiej czip wchodzi z nią (UC raz);
 * - drugi czip wkłada sama z Kompendium („Włóż z Wyposażenia”) — też dopiero po
 *   wyborze Umiejętności (Percepcja);
 * - **B4** — wyjęty czip leży w Wyposażeniu z Umiejętnością w nazwie i wraca
 *   bez ponownego wyboru i bez UC;
 * - **G17** — w walce czip zmienia się za Akcję, tylko w swojej turze.
 */

const DOROTA = { player: 'Dorota', card: 'Chrom SYN-A' } as const;
const SKILL_CHIP = chromeEntry('czip-umiejetnosci');
const LINK = chromeEntry('sprzeg-neuralny');
const SOCKET = chromeEntry('gniazdo-czipow');
const HANDGUN = { id: 'handgun', name: 'Broń krótka' } as const;
const PERCEPTION = { id: 'perception', name: 'Percepcja' } as const;

test.describe
  .serial('t79 K07 czipy: Umiejętność przed zapłatą, pamięć czipu, Akcja w walce', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let gmApi: APIRequestContext;
  let mg: Actor;
  let dorota: Actor;

  const card = () => cardOf(DOROTA.card);
  const chips = () => rowsOf(card(), 'czip-umiejetnosci');
  const ones = (entry: ChromeEntry) => Array.from({ length: humanityDice(entry) }, () => 1);

  async function gmInstall(entry: ChromeEntry): Promise<void> {
    scriptDice(ones(entry));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(DOROTA.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        bodySlot: 'neural',
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** Guzik „Włóż z Wyposażenia” na karcie Czipu Umiejętności w Kompendium. */
  async function compendiumPlug(): Promise<{ card: Locator; plug: Locator }> {
    const entryCard = await compendiumEntry(dorota, SKILL_CHIP.name);
    return {
      card: entryCard,
      plug: entryCard.getByRole('button', { name: 'Włóż z Wyposażenia' }),
    };
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    gmApi = await apiGm();
    await bringToDoctor(gm, DOROTA.card);
    await gmInstall(LINK);
    await gmInstall(SOCKET);
    await gmInstall(SOCKET);
    const gear = [0, 1].map((index) => ({
      id: `k07-${index}`,
      name: SKILL_CHIP.name,
      notes: '',
      qty: 1,
      compendiumId: SKILL_CHIP.id,
    }));
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(DOROTA.card),
        patch: { data: { gear: [...card().gear, ...gear] } },
      }),
      'character:update Dorota',
    );
    const seated = await seat(cast, [DOROTA.player], CHROME_SCENE);
    mg = seated.mg;
    dorota = seated.players[0]!;
    for (const actor of [mg, dorota]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await gmApi?.dispose();
    await cast.closeAll();
  });

  test('K07 B8 okno Medyka: „Wszczep” czeka na Umiejętność, czip wchodzi z Bronią krótką', async () => {
    const before = card().humanityCurrent;
    const window = await openClinic(dorota);
    // U2 / U3: półka rodzinami z nagłówkami, „Zmiantakty” z dopiskiem rodziny.
    await clinicTab(window, 'Z półki').click();
    const groups = window.locator('.chrome-clinic-group');
    await expect(groups.first()).toBeVisible();
    expect(await groups.count()).toBeGreaterThan(1);
    await test.info().attach('półka Wróbel — rodziny', {
      body: await window.screenshot(),
      contentType: 'image/png',
    });
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('Zmiantakty');
    const twins = window.locator('.chrome-clinic-family');
    if ((await window.getByRole('option', { name: /^Zmiantakty/ }).count()) > 1) {
      await expect(twins).toHaveCount(2);
    }
    await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill('');
    await clinicTab(window, 'Z plecaka').click();
    await clinicItem(window, SKILL_CHIP.name).click();
    const order = window.getByRole('button', { name: `Wszczep — ${edLabel(0)}` });
    await expect(order).toBeDisabled();
    const picker = window.getByRole('combobox', { name: 'Umiejętność czipu' });
    await picker.selectOption({ label: HANDGUN.name });
    await expect(order).toBeEnabled();
    // U1: odsyłacz do karty wpisu w Kompendium.
    await expect(window.getByRole('button', { name: 'W Kompendium →' })).toBeVisible();
    await test.info().attach('okno Wróbel — czip z Umiejętnością', {
      body: await window.screenshot(),
      contentType: 'image/png',
    });

    const since = lastChatId();
    scriptDice(ones(SKILL_CHIP));
    await order.click();
    await expect
      .poll(() => chips().map((row) => row.skillId), { timeout: 20_000 })
      .toEqual([HANDGUN.id]);
    expect(pendingDice()).toBe('');
    expect(card().humanityCurrent).toBe(before - scriptedLoss(SKILL_CHIP));
    await rollCardAfter(since, `Utrata Człowieczeństwa — ${SKILL_CHIP.name}`);
    await closeClinic(dorota.page);
  });

  test('K07 B8 Kompendium: „Włóż z Wyposażenia” dopiero po wyborze Umiejętności', async () => {
    const { card: entryCard, plug } = await compendiumPlug();
    await expect(plug).toBeDisabled();
    await entryCard
      .getByRole('combobox', { name: 'Umiejętność czipu' })
      .selectOption({ label: PERCEPTION.name });
    await expect(plug).toBeEnabled();
    scriptDice(ones(SKILL_CHIP));
    await plug.click();
    await expect
      .poll(
        () =>
          chips()
            .map((row) => row.skillId)
            .sort(),
        { timeout: 20_000 },
      )
      .toEqual([HANDGUN.id, PERCEPTION.id].sort());
    expect(pendingDice()).toBe('');
    expect(card().knownChips).toEqual(
      expect.arrayContaining([
        `${SKILL_CHIP.id}|${HANDGUN.id}`,
        `${SKILL_CHIP.id}|${PERCEPTION.id}`,
      ]),
    );
  });

  test('K07 B4 wyjęty czip: w Wyposażeniu z Umiejętnością w nazwie, wraca bez UC', async () => {
    // Wyjęcie u Wróbel — pozycja „Wyjmij” niesie Umiejętność w nazwie.
    const window = await openClinic(dorota);
    await clinicTab(window, 'Wyjęcie').click();
    await clinicItem(window, `${SKILL_CHIP.name} (${HANDGUN.name})`).click();
    await window.getByRole('button', { name: `Wyjmij — ${edLabel(0)}` }).click();
    await expect
      .poll(() => card().gear.find((row) => row.compendiumId === SKILL_CHIP.id)?.name, {
        timeout: 20_000,
      })
      .toBe(`${SKILL_CHIP.name} (${HANDGUN.name})`);
    await closeClinic(dorota.page);

    const before = card().humanityCurrent;
    const since = lastChatId();
    const { card: entryCard, plug } = await compendiumPlug();
    // Nagrany czip: wybór stoi sam, bez pustego czipu lista ma tylko jego.
    await expect(entryCard.getByRole('combobox', { name: 'Umiejętność czipu' })).toHaveValue(
      HANDGUN.id,
    );
    await expect(plug).toBeEnabled();
    await plug.click();
    await expect
      .poll(
        () =>
          chips()
            .map((row) => row.skillId)
            .sort(),
        { timeout: 20_000 },
      )
      .toEqual([HANDGUN.id, PERCEPTION.id].sort());
    expect(pendingDice()).toBe('');
    expect(card().humanityCurrent).toBe(before);
    const loss = await rollCardAfter(since, `Utrata Człowieczeństwa — ${SKILL_CHIP.name}`);
    expect(loss.outcome?.detail).toContain('znany czip');
  });

  test('K07 G17 w walce: czip za Akcję, tylko we własnej turze', async () => {
    const { socket } = await playerSocket(gmApi, DOROTA.player);
    try {
      const started = dataOf<{ combatants: { id: string; tokenId: string }[] }>(
        await emitAck(gm, 'combat:start', {
          sceneId: sceneByName(CHROME_SCENE).id,
          tokenIds: [tokenOn(DOROTA.card).id, tokenOn(DOCTOR).id],
        }),
        'combat:start',
      );
      const rowOf = (name: string) =>
        started.combatants.find((row) => row.tokenId === tokenOn(name).id)!;
      for (const [name, initiative] of [
        [DOCTOR, 20],
        [DOROTA.card, 5],
      ] as const) {
        dataOf(
          await emitAck(gm, 'combat:set-initiative', {
            combatantId: rowOf(name).id,
            initiative,
          }),
          `combat:set-initiative ${name}`,
        );
      }
      const chipRow = () => chips().find((row) => row.skillId === PERCEPTION.id)!;
      const unplug = () =>
        emitAck(socket, 'character:cyberware', {
          characterId: characterId(DOROTA.card),
          action: 'remove',
          rowId: chipRow().id,
        });
      // Tura Wróbel — Dorota czipu nie ruszy.
      dataOf(await emitAck(gm, 'combat:next', {}), 'combat:next (Wróbel)');
      expect(await unplug()).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
      // Tura Doroty: wyjęcie za Akcję, drugi ruch czipem w tej turze — już nie.
      dataOf(await emitAck(gm, 'combat:next', {}), 'combat:next (Dorota)');
      dataOf(await unplug(), 'wyjęcie czipu w turze');
      const again = await emitAck(socket, 'character:cyberware', {
        characterId: characterId(DOROTA.card),
        action: 'install',
        entryId: SKILL_CHIP.id,
        payment: 'installOnly',
        skillId: PERCEPTION.id,
      });
      expect(again.ok, 'druga Akcja czipem w tej turze').toBe(false);
      expect(chips().map((row) => row.skillId)).toEqual([HANDGUN.id]);
      dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
    } finally {
      socket.close();
    }
    for (const actor of [mg, dorota]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
