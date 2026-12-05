import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import {
  CHROME_SCENE,
  cardOf,
  chromeEntry,
  humanityDice,
  lastChatId,
  rollCardAfter,
  rowsOf,
  startFromChromeStart,
  type ChromeEntry,
  type RollCard,
} from '../../fixtures/chrom.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';
import type { CyberwareBodySlot } from '../../../shared/src/index.ts';

/**
 * Etap 79c2, konfiguracja **K13 — Edytor bólu** (`etap-79-chrom-weryfikacja.md`,
 * wiersz SYN-07 macierzy `chrom-macierz.md`). Stan dzisiejszy po bramce MG.
 *
 * Edek („Chrom SYN-B”, Firefox) jest Poważnie ranny (15 / 40 PW). Test REF
 * (MG gniazdem, karta publiczna) przed wszczepem niesie „Poważnie ranny −2”; po Edytorze bólu (Sprzęg,
 * Gniazdo czipów i czip wkłada MG gniazdem) to samo rozbicie ma obok wiersz
 * „Edytor bólu +2” — kara zostaje na karcie, ale jest zawieszona (umowa 12.09).
 *
 * Noktowizja i termowizja z cyberoka mają własne E2E (`53-wzrok/t75-noktowizja`)
 * — tu bez dublowania. Edytor bólu pod EMP (G2, D2) — `t79-k17-emp` (K17, 79g2).
 */

const EDEK = { player: 'Edek', card: 'Chrom SYN-B' } as const;
const NEURAL = chromeEntry('sprzeg-neuralny');
const SOCKET = chromeEntry('gniazdo-czipow');
const PAIN_EDITOR = chromeEntry('edytor-bolu');
/** 15 z 40 PW — poniżej połowy, więc Poważnie ranny (s. 220). */
const SERIOUS_HP = 15;

test.describe.serial('t79 K13 Edytor bólu: kara Poważnie rannego zawieszona w Teście', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let edek: Actor;

  const edekCard = () => cardOf(EDEK.card);

  async function gmInstall(entry: ChromeEntry, bodySlot?: CyberwareBodySlot): Promise<void> {
    scriptDice(Array.from({ length: humanityDice(entry) }, () => 1));
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(EDEK.card),
        action: 'install',
        entryId: entry.id,
        payment: 'none',
        ...(bodySlot ? { bodySlot } : {}),
      }),
      `character:cyberware ${entry.name}`,
    );
    expect(pendingDice(), entry.name).toBe('');
  }

  /**
   * Test REF Edka z gniazda MG — gracz klikający Cechę prosi MG o Test (etap 46),
   * a nie rzuca sam. Karta rzutu jest publiczna: gracz widzi ją na czacie.
   */
  async function rollReflexes(face: number): Promise<RollCard> {
    const since = lastChatId();
    scriptDice([face]);
    dataOf(
      await emitAck(gm, 'character:roll', {
        characterId: characterId(EDEK.card),
        request: { kind: 'stat', statId: 'ref' },
        visibility: 'public',
      }),
      'character:roll ref',
    );
    const card = await rollCardAfter(since, '');
    expect(pendingDice()).toBe('');
    return card;
  }

  /** Ostatnia karta rzutu na czacie gracza — rozbicie tak, jak je czyta. */
  async function playerSees(text: string): Promise<void> {
    await edek.page.getByRole('button', { name: 'Czat', exact: true }).click();
    await expect(edek.page.locator('.chat-roll').last()).toContainText(text, { timeout: 20_000 });
  }

  const rowsOfKind = (card: RollCard) =>
    (card.breakdown ?? []).map((row) => `${row.label} ${row.value > 0 ? '+' : ''}${row.value}`);

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await gmInstall(NEURAL, 'neural');
    await gmInstall(SOCKET, 'neural');
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(EDEK.card),
        patch: { data: { hpCurrent: SERIOUS_HP } },
      }),
      'character:update PW Edka',
    );
    const seated = await seat(cast, [EDEK.player], CHROME_SCENE);
    mg = seated.mg;
    edek = seated.players[0]!;
    for (const actor of [mg, edek]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K13 bez Edytora: REF Poważnie rannego z karą −2', async () => {
    const card = await rollReflexes(5);
    test.info().annotations.push({ type: 'rozbicie', description: JSON.stringify(card) });
    const rows = rowsOfKind(card);
    expect(rows).toContain('Poważnie ranny -2');
    expect(rows.some((row) => row.startsWith('Edytor bólu'))).toBe(false);
    // REF 6 + 5 − 2.
    expect(card.total).toBe(9);
    await playerSees('Poważnie ranny');
  });

  test('K13 SYN-07 z Edytorem bólu: ta sama kara, obok „Edytor bólu +2”', async () => {
    await gmInstall(PAIN_EDITOR, 'neural');
    expect(rowsOf(edekCard(), 'edytor-bolu')).toHaveLength(1);
    expect(edekCard().hpCurrent).toBe(SERIOUS_HP);
    const card = await rollReflexes(5);
    test.info().annotations.push({ type: 'rozbicie', description: JSON.stringify(card) });
    const rows = rowsOfKind(card);
    expect(rows).toContain('Poważnie ranny -2');
    expect(rows).toContain('Edytor bólu +2');
    expect(card.total).toBe(11);
    await playerSees('Edytor bólu');

    for (const actor of [mg, edek]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
