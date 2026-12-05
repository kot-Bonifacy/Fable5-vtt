import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  cardOf,
  chromeEntry,
  humanityDice,
  lastChatId,
  query,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79g1, konfiguracja **K11 — pancerz z chromu w walce**
 * (`etap-79-chrom-weryfikacja.md`, wiersze ZEW-02 i ZEW-03 macierzy
 * `chrom-macierz.md`; G1, #89 naprawiony).
 *
 * Basia („Chrom WEW-A”, Firefox) dostaje od MG Pancerz podskórny. Karta pokazuje
 * go na głowie i korpusie z OB 11, bez „Zdejmij”. MG zakłada jej na wierzch
 * kurtkę OB 12 — kurtka stoi na korpusie, pancerz z chromu „Pod spodem”.
 * Trafienia z karty Rębajły (MG, Chromium):
 *
 *  - w korpus — kulę zatrzymuje kurtka (najwyższa OB), ale **zdzierają się obie
 *    sztuki** (s. 363), a karta obrażeń mówi to graczowi;
 *  - w głowę — sam pancerz z chromu.
 *
 * Po dniu naturalnego leczenia pancerz z chromu odzyskuje 1 OB, kurtka nie
 * (decyzja MG z 05.12: tylko w dniu, w którym leczą się PW).
 */

const BASIA = { player: 'Basia', card: 'Chrom WEW-A' } as const;
const REBAJLO = CHROME_EXTRAS.npc.card;
const SUBDERMAL = chromeEntry('pancerz-podskorny');
const GUN_ROW = 'k11-gun';
const JACKET_ROW = 'k11-kurtka';

interface ArmorRow {
  id: string;
  name: string;
  sp: number;
  spCurrent: number;
  location: string;
  equipped?: boolean;
}

interface DamageCard {
  armor?: { rowId: string; name: string; before: number; after: number };
  armorAlso?: { rowId: string; name: string; before: number; after: number }[];
  hpLost: number;
  location: string;
}

test.describe.serial('t79 K11 pancerz z chromu: OB lokacji, uszkodzenie, naprawa po dobie', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let basia: Actor;
  let head = '';
  let body = '';

  const armorOf = (): ArmorRow[] => cardOf(BASIA.card).armor as unknown as ArmorRow[];
  const sp = (id: string) => armorOf().find((row) => row.id === id)?.spCurrent;

  async function gmInstall(entry: ChromeEntry): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(BASIA.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /** Trafienie z broni Rębajły w Basię: rzut obrażeń MG, „Zastosuj” gniazdem. */
  async function hit(location: 'head' | 'body', dice: number[]): Promise<DamageCard> {
    scriptDice(dice);
    const rolled = dataOf<{ messageId: number }>(
      await emitAck(gm, 'character:roll', {
        characterId: characterId(REBAJLO),
        request: { kind: 'damage', weaponRowId: GUN_ROW, location },
        visibility: 'public',
      }),
      `character:roll obrażenia (${location})`,
    );
    expect(pendingDice()).toBe('');
    const since = lastChatId();
    dataOf(
      await emitAck(gm, 'damage:apply', {
        messageId: rolled.messageId,
        tokenId: tokenOn(BASIA.card).id,
      }),
      'damage:apply',
    );
    const row = query<{ payload: string }>(
      "SELECT payload FROM ChatMessage WHERE id > ? AND kind = 'damage' ORDER BY id DESC LIMIT 1",
      since,
    )[0];
    if (!row) throw new Error('E2E: no damage card after damage:apply');
    return JSON.parse(row.payload) as DamageCard;
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    // Rębajło strzela z broni wpisanej ręką MG — 4k6, bez dodatków.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(REBAJLO),
        patch: {
          data: {
            weapons: [
              {
                id: GUN_ROW,
                name: 'Gnat Rębajły',
                notes: '',
                damage: '4k6',
                ammoCurrent: 0,
                ammoMax: 0,
                ammoType: '',
                rof: '1',
              },
            ],
          },
        },
      }),
      'character:update broń Rębajły',
    );
    const seated = await seat(cast, [BASIA.player], CHROME_SCENE);
    mg = seated.mg;
    basia = seated.players[0]!;
    for (const actor of [mg, basia]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K11 ZEW-02 Pancerz podskórny: głowa i korpus z OB 11 na karcie, bez „Zdejmij”', async () => {
    await gmInstall(SUBDERMAL);
    const piece = rowsOf(cardOf(BASIA.card), 'pancerz-podskorny')[0]!;
    head = `chrome:${piece.id}/head`;
    body = `chrome:${piece.id}/body`;
    expect(
      armorOf()
        .filter((row) => row.id.startsWith('chrome:'))
        .map((row) => [row.id, row.location, row.sp, row.spCurrent]),
    ).toEqual([
      [head, 'head', 11, 11],
      [body, 'body', 11, 11],
    ]);

    const card = await openSheet(basia, BASIA.card);
    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const table = card.locator('.cp-armor--worn .armor-table').first();
    await expect(table.locator('tr', { hasText: 'Głowa' })).toContainText('Pancerz podskórny');
    await expect(table.locator('tr', { hasText: 'Korpus' })).toContainText('Pancerz podskórny');
    await expect(table.getByRole('button', { name: 'Zdejmij', exact: true })).toHaveCount(0);
    await test.info().attach('karta Basi — Pancerz podskórny na głowie i korpusie', {
      body: await card.screenshot(),
      contentType: 'image/png',
    });
    await closeSheet(basia.page);

    // Gniazdem też się go nie zdejmie.
    const socket = await basia.socket();
    expect(
      await emitAck(socket, 'armor:wear', {
        characterId: characterId(BASIA.card),
        armorRowId: body,
        mode: 'remove',
      }),
    ).toMatchObject({ ok: false, error: 'CHROME_ARMOR_FIXED' });
  });

  test('K11 G1 kurtka OB 12 na wierzchu: trafienie w korpus zdziera kurtkę i chrom naraz', async () => {
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(BASIA.card),
        patch: {
          data: {
            armor: [
              ...armorOf(),
              {
                id: JACKET_ROW,
                name: 'Kurtka testowa',
                notes: '',
                sp: 12,
                spCurrent: 12,
                location: 'body',
              },
            ],
          },
        },
      }),
      'character:update kurtka',
    );
    const card = await openSheet(basia, BASIA.card);
    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const worn = card.locator('.cp-armor--worn');
    // Nazwa zwykłej sztuki stoi w polu tekstowym wiersza „Korpus”.
    await expect(worn.getByRole('textbox', { name: 'Pancerz: Korpus' })).toHaveValue(
      'Kurtka testowa',
    );
    const under = worn.locator('.armor-table--rest tr', { hasText: 'Pancerz podskórny' });
    await expect(under).toContainText('słabsza');
    await expect(under.getByRole('button', { name: 'Zdejmij', exact: true })).toHaveCount(0);
    await test.info().attach('karta Basi — kurtka na wierzchu, chrom pod spodem', {
      body: await card.screenshot(),
      contentType: 'image/png',
    });
    await closeSheet(basia.page);

    const hpBefore = cardOf(BASIA.card).hpCurrent as number;
    // 6 + 5 + 5 + 5 = 21 przeciw OB 12 — 9 przez pancerz, bez dwóch szóstek.
    const damage = await hit('body', [6, 5, 5, 5]);
    test
      .info()
      .annotations.push({ type: 'karta obrażeń (korpus)', description: JSON.stringify(damage) });
    expect(damage.armor).toMatchObject({ rowId: JACKET_ROW, before: 12, after: 11 });
    expect(damage.armorAlso).toEqual([
      { rowId: body, name: 'Pancerz podskórny', before: 11, after: 10 },
    ]);
    expect(damage.hpLost).toBe(9);
    expect(cardOf(BASIA.card).hpCurrent).toBe(hpBefore - 9);
    expect([sp(JACKET_ROW), sp(body), sp(head)]).toEqual([11, 10, 11]);

    // Gracz czyta na swojej karcie obrażeń, że zeszły obie sztuki.
    await basia.page.getByRole('button', { name: 'Czat', exact: true }).click();
    await expect(basia.page.locator('.chat-damage-detail').last()).toContainText(
      'Kurtka testowa: OB 12 → 11 · Pancerz podskórny: OB 11 → 10',
      { timeout: 20_000 },
    );
  });

  test('K11 G1 trafienie w głowę: chroni i zdziera się sam pancerz z chromu', async () => {
    const hpBefore = cardOf(BASIA.card).hpCurrent as number;
    // 5 + 5 + 4 + 1 = 15 przeciw OB 11 — 4 przez pancerz, ×2 za głowę.
    const damage = await hit('head', [5, 5, 4, 1]);
    expect(damage.armor).toMatchObject({ rowId: head, before: 11, after: 10 });
    expect(damage.armorAlso).toBeUndefined();
    expect(damage.hpLost).toBe(8);
    expect(cardOf(BASIA.card).hpCurrent).toBe(hpBefore - 8);
    expect([sp(JACKET_ROW), sp(body), sp(head)]).toEqual([11, 10, 10]);
  });

  test('K11 naprawa po dniu leczenia: chrom +1 OB na głowie i korpusie, kurtka bez zmian', async () => {
    // Ustabilizowana i ranna — dzień odpoczynku leczy PW, więc i zrasta pancerz.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(BASIA.card),
        patch: { data: { recovery: { stabilized: true, antibioticDays: 0 } } },
      }),
      'character:update ustabilizowana',
    );
    const socket = await basia.socket();
    const since = lastChatId();
    const rest = dataOf<{ healed: number; refusal: string | null }>(
      await emitAck(socket, 'character:rest', { characterId: characterId(BASIA.card) }),
      'character:rest',
    );
    test.info().annotations.push({ type: 'dzień odpoczynku', description: JSON.stringify(rest) });
    expect(rest.refusal).toBeNull();
    expect(rest.healed).toBeGreaterThan(0);
    expect([sp(JACKET_ROW), sp(body), sp(head)]).toEqual([11, 11, 11]);
    const recovery = query<{ payload: string }>(
      'SELECT payload FROM ChatMessage WHERE id > ? ORDER BY id DESC LIMIT 1',
      since,
    )[0]!.payload;
    expect(recovery).toContain('Pancerz podskórny (głowa): nanomaszyny zrastają OB 10 → 11');
    expect(recovery).toContain('Pancerz podskórny (korpus): nanomaszyny zrastają OB 10 → 11');

    for (const actor of [mg, basia]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
