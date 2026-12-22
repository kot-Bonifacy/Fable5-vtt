import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { query } from '../../fixtures/db.ts';
import { SHEETS, seedSheets } from '../../fixtures/karta.ts';
import {
  holdSocket,
  READS,
  sweepSheet,
  type SheetStep,
  type SheetSweep,
} from '../../fixtures/karta-zapis.ts';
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
  /** Kilka okien tej samej osoby — tyle kart idzie naraz. */
  const gms: Actor[] = [];
  const players: Actor[] = [];
  const names = new Map<string, string>();

  test.beforeAll(async ({ cast }) => {
    test.setTimeout(4 * 60_000);
    mkdirSync(DIR, { recursive: true });
    await restoreCheckpoint('po-T6');
    seedSheets('Marek');
    await startInstance(DEAD_GATEWAY);
    const api = await apiGm();
    const hold = (context: Parameters<NonNullable<Parameters<typeof cast.mg>[1]>>[0]) =>
      context.addInitScript(holdSocket, READS);
    for (let i = 0; i < 5; i += 1) gms.push(await cast.mg('chromium', hold));
    for (let i = 0; i < 3; i += 1) {
      players.push(await cast.gracz('Marek', 'firefox', await invite(api, 'Marek'), hold));
    }
    for (const table of ['Character', 'Token', 'User', 'Scene']) {
      for (const row of query<{ id: string; name: string }>(`SELECT id, name FROM "${table}"`)) {
        names.set(row.id, `${table}:${row.name}`);
      }
    }
    await gms[0]!.page.waitForTimeout(3_000);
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
      .replace(/"raised":\d+/g, '"raised":0')
      .replace(/notice-\d+/g, 'notice')
      .replace(/_r_\w+_|«r\w+»|:r\w+:/g, 'react');
  }

  /** Formularze, których pojedynczy klik nie wyśle: efekt na Cesze i przelew. */
  function formsOf(player: boolean, tab: string | null): Parameters<typeof sweepSheet>[0]['forms'] {
    if (tab === 'Karta' && !player) {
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

  interface Job {
    sheet: string;
    tab: string | null;
    player: boolean;
    part: [number, number];
  }
  const sweeps = new Map<string, SheetSweep[]>();

  async function sweep(actor: Actor, { sheet, tab, player, part }: Job): Promise<void> {
    const done = await actor.page.evaluate(sweepSheet, {
      characterId: characterId(sheet),
      tab,
      skipSkills: sheet !== 'Kowal',
      forms: sheet === 'Kowal' ? formsOf(player, tab) : [],
      part,
    });
    const name = `${player ? 'gracz' : 'mg'}-${sheet}${tab ? `-${tab}` : ''}`;
    if (!sweeps.has(name)) sweeps.set(name, []);
    sweeps.get(name)!.push(JSON.parse(tidy(JSON.stringify(done))) as SheetSweep);
  }

  function check(name: string, parts: SheetSweep[]): void {
    const base = parts[0]!.base;
    expect(base.length, `${name}: karta stoi`).toBeGreaterThan(20);
    for (const part of parts) expect.soft(part.base, `${name}: DOM między oknami`).toEqual(base);
    const steps = parts
      .flatMap((part) => part.steps)
      .sort((a, b) => (a.control < b.control ? -1 : a.control > b.control ? 1 : 0));
    const now = JSON.stringify({ base, steps }, null, 1);
    const file = join(DIR, `${name}.json`);
    if (RECORD || !existsSync(file)) {
      writeFileSync(file, now);
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), now);
    const old = JSON.parse(readFileSync(file, 'utf8')) as SheetSweep;
    expect.soft(base, `${name}: DOM`).toEqual(old.base);
    const names = (all: SheetStep[]) => all.map((step) => step.control);
    expect.soft(names(steps), `${name}: guziki`).toEqual(names(old.steps));
    const before = new Map(old.steps.map((step) => [step.control, step]));
    for (const step of steps) {
      const was = before.get(step.control);
      if (was) expect.soft(step, `${name}: ${step.control}`).toEqual(was);
    }
  }

  test('każda karta, zakładka, guzik i pole', async () => {
    test.setTimeout(10 * 60_000);
    // Zdarzenia nie dochodzą do serwera, więc okna nie widzą się nawzajem.
    // „Kowal” ma połowę wszystkich kroków — idzie pierwszy i w kawałkach.
    const jobs: Job[] = SHEETS.flatMap((sheet) =>
      (SINGLE.has(sheet) ? [null] : TABS.toReversed()).flatMap((tab) =>
        [false, true]
          .filter((player) => !player || PLAYER_SHEETS.includes(sheet))
          .flatMap((player) => {
            const parts = sheet === 'Kowal' ? 6 : 1;
            return Array.from({ length: parts }, (_, i): Job => ({
              sheet,
              tab,
              player,
              part: [i, parts],
            }));
          }),
      ),
    );
    const work = async (actor: Actor, player: boolean) => {
      for (;;) {
        const next = jobs.findIndex((job) => job.player === player);
        if (next < 0) return;
        await sweep(actor, jobs.splice(next, 1)[0]!);
      }
    };
    await Promise.all([
      ...gms.map((one) => work(one, false)),
      ...players.map((one) => work(one, true)),
    ]);
    for (const [name, parts] of sweeps) check(name, parts);
  });

  test('konsola czysta', () => {
    for (const actor of [...gms, ...players]) expect(actor.unexpectedErrors()).toEqual([]);
  });
});
