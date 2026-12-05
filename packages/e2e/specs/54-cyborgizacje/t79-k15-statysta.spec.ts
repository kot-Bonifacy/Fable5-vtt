import type { Locator, Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  cardOf,
  chromeEntry,
  escapeName,
  humanityDice,
  lastChatId,
  query,
  rowsOf,
  startFromChromeStart,
  tokenOn,
  type ChromeEntry,
} from '../../fixtures/chrom.ts';
import { sceneByName, seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79c2, konfiguracja **K15 — statysta MG z chromem** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-20, SYN-04 macierzy `chrom-macierz.md`). Stan dzisiejszy po bramce MG.
 *
 * MG (Chromium) wszczepia Rębajle — karcie bez właściciela — Sprzęg neuralny
 * i Kerenzikova z „+” w oknie sylwetki („Dodaj za darmo”), a potem zakłada
 * starcie z Frankiem („Chrom OPT-A”, Firefox): Inicjatywa Rębajły liczy
 * Kerenzikova (+2) jak u gracza.
 *
 * - **B7 (#94)** — karty Utraty Człowieczeństwa z montażu chromu statysty widzi
 *   tylko MG (`gmroll`, naprawa 79d1).
 * - **Wartość bojowa** dotyczy wzorców statystów z Kompendium (`statBlock`), nie
 *   pełnej karty — Rębajło ma pełną kartę, więc tu jej nie ma.
 * - **OB z Pancerza podskórnego** (G1, 79g1): MG wszczepia go Rębajle, a trafienie
 *   z karty Franka w korpus zatrzymuje OB 11 i zdziera 1 OB.
 */

const REBAJLO = CHROME_EXTRAS.npc.card;
const FRANEK = { player: 'Franek', card: 'Chrom OPT-A' } as const;
const NEURAL = chromeEntry('sprzeg-neuralny');
const KERENZIKOV = chromeEntry('kerenzikov');
const NEURAL_PLACE = 'Sprzęg neuralny';

test.describe
  .serial('t79 K15 statysta MG z chromem: montaż w UI MG, Kerenzikov w Inicjatywie', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let franek: Actor;
  let mark = 0;

  const rebajlo = () => cardOf(REBAJLO);
  const ones = (entry: ChromeEntry) => Array.from({ length: humanityDice(entry) }, () => 1);

  async function chromePage(): Promise<Locator> {
    const open = mg.page.getByRole('region', { name: `Karta postaci: ${REBAJLO}` });
    const sheet = (await open.isVisible()) ? open : await openSheet(mg, REBAJLO);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    await expect(sheet.locator('.cw-page')).toBeVisible();
    return sheet;
  }

  /** Lista Kompendium po „+”: wiersz wpisu → karta → „Dodaj za darmo”. */
  async function addFree(page: Page, entry: ChromeEntry): Promise<void> {
    const bar = page.locator('.compendium-install-target');
    await expect(bar).toContainText(`Montaż: ${NEURAL_PLACE} — ${REBAJLO}`);
    await page
      .locator('.compendium-panel .compendium-row', {
        has: page.locator('.compendium-row-name', {
          hasText: new RegExp(`^${escapeName(entry.name)}`),
        }),
      })
      .first()
      .click();
    const card = page.locator('.compendium-panel .compendium-card');
    await expect(card).toBeVisible();
    const before = rowsOf(rebajlo(), entry.id.replace('cyberware.', '')).length;
    scriptDice(ones(entry));
    await card.getByRole('button', { name: 'Dodaj za darmo' }).click();
    await expect
      .poll(() => rowsOf(rebajlo(), entry.id.replace('cyberware.', '')).length)
      .toBe(before + 1);
    expect(pendingDice(), entry.name).toBe('');
  }

  /** Karty czatu po `since` (każdego rodzaju) z tytułem karty rzutu. */
  const cardsAfter = (since: number) =>
    query<{ kind: string; text: string; payload: string | null }>(
      'SELECT kind, text, payload FROM ChatMessage WHERE id > ? ORDER BY id',
      since,
    ).map((row) => {
      const payload = row.payload
        ? (JSON.parse(row.payload) as {
            title?: string;
            total?: number;
            actor?: string;
            breakdown?: { label: string; value: number }[];
          })
        : {};
      return { kind: row.kind, title: payload.title ?? row.text, ...payload };
    });

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    const seated = await seat(cast, [FRANEK.player], CHROME_SCENE);
    mg = seated.mg;
    franek = seated.players[0]!;
    for (const actor of [mg, franek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K15 PRZ-20 MG: Sprzęg i Kerenzikov z „+” sylwetki Rębajły — „Dodaj za darmo”', async () => {
    mark = lastChatId();
    const sheet = await chromePage();
    const neural = sheet.locator('[data-cw-window="neural"]');
    await expect(neural).toHaveClass(/cw-window--empty/);
    await neural
      .getByRole('button', {
        name: `${NEURAL_PLACE}: brak cyborgizacji podstawowej — zamontuj z Kompendium`,
      })
      .click();
    await addFree(mg.page, NEURAL);
    // Karta dochodzi po animacji kości UC (pułapka 77d) — dopiero wtedy są wolne kratki.
    await expect(neural.locator('.cw-head-count')).toHaveText('0 / 5', { timeout: 30_000 });
    await neural.locator('.cw-cell--free').first().click();
    await addFree(mg.page, KERENZIKOV);
    await mg.page.getByRole('button', { name: 'Zakończ montaż w to miejsce' }).click();
    await expect(
      neural.getByRole('button', { name: new RegExp(`^${KERENZIKOV.name} — `) }),
    ).toBeVisible({ timeout: 30_000 });
    await closeSheet(mg.page);

    const card = rebajlo();
    expect(rowsOf(card, 'kerenzikov')[0]!.bodySlot).toBe('neural');
    // Bez zapłaty: „Dodaj za darmo” MG nie rusza portfela statysty.
    expect(card.humanityCurrent).toBe(100 - 2 - 4);
    const losses = cardsAfter(mark).filter((row) => row.title.startsWith('Utrata Człowieczeństwa'));
    expect(losses.map((row) => row.title)).toEqual([
      `Utrata Człowieczeństwa — ${NEURAL.name}`,
      `Utrata Człowieczeństwa — ${KERENZIKOV.name}`,
    ]);
  });

  /** Karty UC Kerenzikova na czacie gracza (DOM jego przeglądarki). */
  async function playerLossCards(): Promise<Locator> {
    await franek.page.getByRole('button', { name: 'Czat', exact: true }).click();
    return franek.page.locator('.chat-roll', {
      hasText: `Utrata Człowieczeństwa — ${KERENZIKOV.name}`,
    });
  }

  test('K15 B7 (#94, 79d1): karty UC z montażu u statysty widzi tylko MG', async () => {
    // Karty istnieją — rodzaju `gmroll`, czyli tylko dla MG.
    const losses = cardsAfter(mark).filter((row) => row.title.startsWith('Utrata Człowieczeństwa'));
    expect(losses.map((row) => row.kind)).toEqual(['gmroll', 'gmroll']);
    // Gracz nie widzi chromu statysty — ani karty UC, ani nazwy wszczepu.
    await expect(await playerLossCards()).toHaveCount(0);
    await expect(franek.page.locator('.chat-roll', { hasText: KERENZIKOV.name })).toHaveCount(0);
  });

  test('K15 SYN-04 starcie z Frankiem: Inicjatywa Rębajły to REF 7 + Kerenzikov 2', async () => {
    const started = dataOf<{ combatants: { id: string; tokenId: string }[] }>(
      await emitAck(gm, 'combat:start', {
        sceneId: sceneByName(CHROME_SCENE).id,
        tokenIds: [tokenOn(REBAJLO).id, tokenOn(FRANEK.card).id],
      }),
      'combat:start',
    );
    const npc = started.combatants.find((row) => row.tokenId === tokenOn(REBAJLO).id)!;
    const since = lastChatId();
    scriptDice([4]);
    const rolled = dataOf<{ initiative: number }>(
      await emitAck(gm, 'combat:roll', { combatantId: npc.id }),
      'combat:roll Rębajło',
    );
    expect(pendingDice()).toBe('');
    expect(rolled.initiative).toBe(7 + 2 + 4);
    const card = cardsAfter(since).find((row) => row.title === 'Inicjatywa');
    test.info().annotations.push({ type: 'karta Inicjatywy', description: JSON.stringify(card) });
    expect(card?.breakdown?.[0]).toMatchObject({
      label: 'Refleks (REF) + Kerenzikov 2',
      value: 9,
    });

    // Gracz widzi wynik w kolejce (sam numer, bez karty statysty).
    await expect(
      franek.page
        .getByRole('group', { name: 'Kolejka inicjatywy' })
        .locator('.combat-chip-initiative'),
    ).toContainText(['13'], { timeout: 20_000 });

    dataOf(await emitAck(gm, 'combat:end', {}), 'combat:end');
    for (const actor of [mg, franek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });

  test('K15 G1 (79g1) Pancerz podskórny Rębajły: trafienie w korpus zatrzymuje OB 11', async () => {
    const subdermal = chromeEntry('pancerz-podskorny');
    scriptDice(ones(subdermal));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: tokenOn(REBAJLO).characterId,
        action: 'install',
        entryId: subdermal.id,
        payment: 'none',
      }),
      'character:cyberware Pancerz podskórny',
    );
    expect(pendingDice()).toBe('');
    const piece = rowsOf(rebajlo(), 'pancerz-podskorny')[0]!;
    const body = `chrome:${piece.id}/body`;
    const armor = () => rebajlo().armor as unknown as { id: string; spCurrent: number }[];
    expect(armor().find((row) => row.id === body)?.spCurrent).toBe(11);

    // MG widzi pancerz z chromu na karcie Rębajły — na korpusie, bez „Zdejmij”.
    const sheet = await openSheet(mg, REBAJLO);
    await sheet.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const table = sheet.locator('.cp-armor--worn .armor-table').first();
    await expect(table.locator('tr', { hasText: 'Korpus' })).toContainText('Pancerz podskórny');
    await expect(table.getByRole('button', { name: 'Zdejmij', exact: true })).toHaveCount(0);
    await closeSheet(mg.page);

    // Franek strzela z broni wpisanej przez MG: 5 + 5 + 5 + 4 = 19 przeciw OB 11.
    const franekId = tokenOn(FRANEK.card).characterId;
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: franekId,
        patch: {
          data: {
            weapons: [
              {
                id: 'k15-gun',
                name: 'Pukawka Franka',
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
      'character:update broń Franka',
    );
    scriptDice([5, 5, 5, 4]);
    const rolled = dataOf<{ messageId: number }>(
      await emitAck(gm, 'character:roll', {
        characterId: franekId,
        request: { kind: 'damage', weaponRowId: 'k15-gun', location: 'body' },
        visibility: 'public',
      }),
      'character:roll obrażenia Franka',
    );
    expect(pendingDice()).toBe('');
    const hpBefore = rebajlo().hpCurrent as number;
    dataOf(
      await emitAck(gm, 'damage:apply', {
        messageId: rolled.messageId,
        tokenId: tokenOn(REBAJLO).id,
      }),
      'damage:apply Rębajło',
    );
    expect(rebajlo().hpCurrent).toBe(hpBefore - 8);
    expect(armor().find((row) => row.id === body)?.spCurrent).toBe(10);
  });
});
