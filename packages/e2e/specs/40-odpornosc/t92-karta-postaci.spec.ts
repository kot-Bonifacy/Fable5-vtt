import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { query } from '../../fixtures/db.ts';
import { SHEETS, seedSheets } from '../../fixtures/karta.ts';
import { holdSocket, READS, sweepSheet } from '../../fixtures/karta-zapis.ts';
import { apiGm, characterId, invite } from '../../fixtures/nocna-zmiana.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { restoreCheckpoint, startInstance } from '../../instance/instance.ts';

/**
 * Etap 92h: karta postaci. Dla każdej karty z `fixtures/karta.ts` i każdej
 * zakładki zapisuje cały DOM okna, a potem dla każdego guzika i pola: co
 * poszło na serwer, co zmieniło się na karcie i co otworzyło się poza nią.
 *
 *   E2E_KARTA=przed pnpm test:e2e t92-karta     # na starym kodzie
 *   pnpm test:e2e t92-karta                     # na nowym
 *
 * Bez zapisu „przed” test sam go robi. Zamierzona zmiana karty = nowy zapis.
 */

const RECORD = process.env.E2E_KARTA === 'przed';
const DIR = join(MEASUREMENTS_DIR, 't92-karta');
const TABS = ['Karta', 'Ścieżka Życia', 'Cyborgizacje', 'Ekwipunek'];
/** Jedna strona, bez zakładek. */
const SINGLE = new Set<string>(['Reks', 'Skrzynia']);
/** Karty gracza; reszta to NPC-e, których gracz nie dostaje. */
const PLAYER_SHEETS = ['Kowal', 'Ranny', 'Kriosen', 'Czekający', 'Reks'];

test.describe.serial('Etap 92h: karta postaci bez zmian @odpornosc', () => {
  let mg: Actor;
  let marek: Actor;
  const names = new Map<string, string>();

  test.beforeAll(async ({ cast }) => {
    test.setTimeout(4 * 60_000);
    mkdirSync(DIR, { recursive: true });
    await restoreCheckpoint('po-T6');
    seedSheets('Marek');
    await startInstance(DEAD_GATEWAY);
    const player = await invite(await apiGm(), 'Marek');
    const hold = (context: Parameters<NonNullable<Parameters<typeof cast.mg>[1]>>[0]) =>
      context.addInitScript(holdSocket, READS);
    mg = await cast.mg('chromium', hold);
    marek = await cast.gracz('Marek', 'firefox', player, hold);
    for (const table of ['Character', 'Token', 'User', 'Scene']) {
      for (const row of query<{ id: string; name: string }>(`SELECT id, name FROM "${table}"`)) {
        names.set(row.id, `${table}:${row.name}`);
      }
    }
    await mg.page.waitForTimeout(3_000);
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  /** Id są co odtworzenie te same, ale dzień i liczniki Reacta — nie. */
  function tidy(text: string): string {
    return text
      .replace(/c[a-z0-9]{24}/g, (id) => names.get(id) ?? 'id')
      .replaceAll(new Date().toISOString().slice(0, 10), 'dziś')
      .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'chwila')
      .replace(/\b\d{13}\b/g, 'ms')
      .replace(/"raised": \d+/g, '"raised": 0')
      .replace(/_r_\w+_|«r\w+»|:r\w+:/g, 'react');
  }

  /** Formularze, których pojedynczy klik nie wyśle: efekt na Cesze i przelew. */
  function formsOf(actor: Actor, tab: string | null): Parameters<typeof sweepSheet>[0]['forms'] {
    if (tab === 'Karta' && actor === mg) {
      return ['−2', '-1k6', '+3', '99', 'dużo'].map((amount) => ({
        fields: [
          ['Cecha efektu', '2'],
          ['O ile', amount],
          ['Źródło efektu', ' Nerwosol '],
          ['Czas trwania', '3'],
        ],
        send: 'Nałóż',
      }));
    }
    if (tab !== 'Ekwipunek') return [];
    return [
      { open: 'Kasa…', fields: [], send: 'Przelej' },
      {
        open: 'Kasa…',
        fields: [
          ['Przelew do', '1'],
          ['Kwota przelewu', '50'],
          ['Tytuł przelewu', ' za kawę '],
        ],
        send: 'Przelej',
      },
    ];
  }

  async function check(actor: Actor, sheet: string, tab: string | null): Promise<void> {
    const sweep = await actor.page.evaluate(sweepSheet, {
      characterId: characterId(sheet),
      tab,
      skipSkills: sheet !== 'Kowal',
      forms: sheet === 'Kowal' ? formsOf(actor, tab) : [],
    });
    expect(sweep.base.length, `${sheet} ${tab}: karta stoi`).toBeGreaterThan(20);
    const name = `${actor === mg ? 'mg' : 'gracz'}-${sheet}${tab ? `-${tab}` : ''}`;
    const now = tidy(JSON.stringify(sweep, null, 1));
    const file = join(DIR, `${name}.json`);
    if (RECORD || !existsSync(file)) {
      writeFileSync(file, now);
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), now);
    const old = JSON.parse(readFileSync(file, 'utf8')) as typeof sweep;
    const fresh = JSON.parse(now) as typeof sweep;
    expect.soft(fresh.base, `${name}: DOM`).toEqual(old.base);
    expect
      .soft(
        fresh.steps.map((step) => step.control),
        `${name}: guziki`,
      )
      .toEqual(old.steps.map((step) => step.control));
    const before = new Map(old.steps.map((step) => [step.control, step]));
    for (const step of fresh.steps) {
      const was = before.get(step.control);
      if (was) expect.soft(step, `${name}: ${step.control}`).toEqual(was);
    }
  }

  for (const sheet of SHEETS) {
    test(`karta „${sheet}”`, async () => {
      test.setTimeout(15 * 60_000);
      for (const tab of SINGLE.has(sheet) ? [null] : TABS) {
        await Promise.all([
          check(mg, sheet, tab),
          ...(PLAYER_SHEETS.includes(sheet) ? [check(marek, sheet, tab)] : []),
        ]);
      }
    });
  }

  test('konsola czysta', () => {
    expect(mg.unexpectedErrors()).toEqual([]);
    expect(marek.unexpectedErrors()).toEqual([]);
  });
});
