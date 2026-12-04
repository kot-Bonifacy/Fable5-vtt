import { expect, test } from '../../fixtures/actors.ts';
import {
  CHROME_BATCHES,
  CHROME_CHECKPOINT,
  CHROME_EXTRAS,
  CHROME_SCENE,
  CHROME_WALLET,
  DOCTOR,
  buildChromeStart,
  cardOf,
  chromeCatalog,
  query,
  tokenOn,
} from '../../fixtures/chrom.ts';
import { hasCheckpoint, stopInstance } from '../../instance/instance.ts';

/**
 * Etap 79b: punkt kontrolny `chrom-start` — wspólny start pętli katalogu
 * (`t79-katalog`), konfiguracji K01–K20 (79c) i rozegrań przez Playwright MCP.
 * Budowany od nowa przy każdym przebiegu `t79-`, bo `po-T6` też powstaje od nowa
 * przy pełnym przebiegu T3–T6b.
 */
test.describe.serial('@szybkie T79 punkt kontrolny chrom-start', () => {
  test.afterAll(async () => {
    await stopInstance();
  });

  test('Klinika z Wróbel, czternastu „Chromiarzy” i obsada konfiguracji', async () => {
    test.setTimeout(4 * 60_000);
    await buildChromeStart();
    expect(hasCheckpoint(CHROME_CHECKPOINT)).toBe(true);

    const figures = query<{ name: string }>(
      'SELECT t.name FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND s.active = 1',
      CHROME_SCENE,
    ).map((row) => row.name);
    expect(figures).toEqual(
      expect.arrayContaining([
        DOCTOR,
        'Iskra',
        ...CHROME_BATCHES.map((batch) => batch.card),
        ...Object.values(CHROME_EXTRAS).map((extra) => extra.card),
      ]),
    );
    for (const batch of CHROME_BATCHES) {
      const card = cardOf(batch.card);
      expect(card.eddies, batch.card).toBe(CHROME_WALLET);
      expect(card.cyberware, `${batch.card}: bez chromu`).toEqual([]);
      expect(card.humanityCurrent, `${batch.card}: EMP 10`).toBe(100);
      expect(tokenOn(batch.card).characterId).toBeTruthy();
    }
    expect(cardOf(CHROME_EXTRAS.psycho.card).humanityCurrent).toBe(30);
    expect(
      query<{ open: number }>(
        'SELECT m.open FROM Merchant m JOIN Character c ON c.id = m.characterId WHERE c.name = ?',
        CHROME_EXTRAS.merchant.card,
      )[0]?.open,
    ).toBe(1);

    // Partie pokrywają cały katalog — każdy z 96 wpisów co najmniej raz.
    const covered = new Set(
      CHROME_BATCHES.flatMap((batch) => batch.steps.map((step) => `cyberware.${step.slug}`)),
    );
    const missing = [...chromeCatalog().keys()].filter((id) => !covered.has(id));
    expect(missing, 'wpisy katalogu bez kroku pętli').toEqual([]);
    expect(chromeCatalog().size).toBe(96);
  });
});
