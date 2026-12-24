import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { query } from '../../fixtures/db.ts';
import { seedSheets } from '../../fixtures/karta.ts';
import { holdSocket, READS } from '../../fixtures/karta-zapis.ts';
import { apiGm, invite, userId } from '../../fixtures/nocna-zmiana.ts';
import {
  clinicSituations,
  creatorSituations,
  cupSituations,
  hudSituations,
  type World,
} from '../../fixtures/okna-sytuacje.ts';
import {
  sweepCup,
  sweepWindow,
  type CupSituation,
  type WindowRecord,
  type WindowSituation,
} from '../../fixtures/okna-zapis.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { restoreCheckpoint, startInstance } from '../../instance/instance.ts';

/**
 * Etap 92o: kreator postaci, okno Medyka, lewa belka i kubek. Dla każdej
 * sytuacji DOM okna, a potem każdy guzik i pole: co wysłało, co zmieniło
 * w oknie i w magazynach. Kubek: rzut, `Esc`, menu i przestawianie z każdym
 * ładunkiem, z tym samym gestem.
 *
 *   E2E_OKNA=przed pnpm test:e2e t92-okna   # na starym kodzie
 *   pnpm test:e2e t92-okna                  # na nowym
 *
 * `E2E_OKNA_SZYBKO=1` — same okna, bez guzików: minuta zamiast sześciu, na
 * sprawdzenie nowych sytuacji (nie zapisuje i nie porównuje).
 * `E2E_OKNA_TYLKO=belka` — tylko sytuacje o takiej nazwie (wyrażenie regularne
 * na „okno nazwa”). Bez zapisu „przed” test sam go robi. Zapis ma treść
 * podręcznika, więc zostaje w `.e2e/` (poza repo).
 */

const RECORD = process.env.E2E_OKNA === 'przed';
const QUICK = process.env.E2E_OKNA_SZYBKO !== undefined;
const DIR = join(MEASUREMENTS_DIR, 't92-okna');
/** Ofertę Medyka podaje test, nie serwer. */
const OWN_READS = READS.filter((event) => event !== 'chrome:offer');

// Ślad z jedenastu okien waży ponad gigabajt i spowalnia przejście.
test.use({ trace: 'off' });

test.describe.serial('Etap 92o: okna bez zmian @odpornosc', () => {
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
      context.addInitScript(holdSocket, OWN_READS);
    for (let i = 0; i < 7; i += 1) gms.push(await cast.mg('chromium', hold));
    for (let i = 0; i < 4; i += 1) {
      players.push(await cast.gracz('Marek', 'firefox', await invite(api, 'Marek'), hold));
    }
    for (const table of ['Character', 'Token', 'User', 'Scene', 'Campaign']) {
      for (const row of query<{ id: string; name: string }>(`SELECT id, name FROM "${table}"`)) {
        names.set(row.id, `${table}:${row.name}`);
      }
    }
    await gms[0]!.page.waitForTimeout(3_000);
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  function tidy(text: string): string {
    return text
      .replace(/c[a-z0-9]{24}/g, (id) => names.get(id) ?? 'id')
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'uuid')
      .replace(/\b\d{13}\b/g, 'ms')
      .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'chwila')
      .replace(/notice-\d+/g, 'notice')
      .replace(/kampania-\d+/g, 'kampania')
      .replace(/_r_\w+_|«r\w+»|:r\w+:/g, 'react');
  }

  async function worldOf(actor: Actor, gm: boolean): Promise<World> {
    const seen = await actor.page.evaluate(() => {
      /* eslint-disable @typescript-eslint/no-explicit-any -- magazyny klienta, bez typów aplikacji */
      const state = (name: string) => window.__vttE2E!.stores[name]!.getState() as any;
      const { characters, registry } = state('character');
      const { entries, order, weaponTypeById, roleTools, shopTierOverrides } = state('compendium');
      const scene = state('scene').effectiveScene;
      const rolls = state('chat').items.filter((item: any) => item.message?.roll);
      return {
        registry,
        entries,
        order,
        weaponTypeById,
        roleTools,
        shopTierOverrides,
        sceneId: scene.id,
        gridPx: scene.grid?.size ?? scene.gridSize ?? 64,
        sheets: Object.fromEntries(Object.values(characters).map((one: any) => [one.id, one.data])),
        attackMessage: (rolls.find((item: any) => item.message.roll.attack) ?? rolls[0]).message,
      };
      /* eslint-enable @typescript-eslint/no-explicit-any */
    });
    const ids = Object.fromEntries(
      query<{ id: string; name: string }>('SELECT id, name FROM Character').map((row) => [
        row.name,
        row.id,
      ]),
    );
    // Zbiory nie przechodzą z przeglądarki.
    const { skills, roles } = seen.registry as World['registry'];
    const registry = {
      ...seen.registry,
      skillIds: new Set(skills.map((skill) => skill.id)),
      roleIds: new Set(roles.map((role) => role.id)),
    };
    return { ...seen, registry, ids, marek: userId('Marek'), gm } as World;
  }

  /**
   * Te same wiersze DOM stoją w tysiącach kroków, więc zapis trzyma skrót,
   * a treść raz, w słowniku — bez tego kreator ważył 380 MB.
   */
  const lines: Record<string, string> = {};
  function short(list: string[]): string[] {
    return list.map((line) => {
      const key = createHash('sha1').update(line).digest('hex').slice(0, 10);
      lines[key] = line;
      return key;
    });
  }
  function compact(record: WindowRecord): WindowRecord {
    return Object.fromEntries(
      Object.entries(record).map(([key, value]) => {
        if (Array.isArray(value)) {
          const dom = value.every((line) => typeof line === 'string');
          return [key, dom ? short(value) : value];
        }
        const okno = (value as { okno?: { now: string[] } | null } | null)?.okno;
        if (!okno) return [key, value];
        return [key, { ...(value as object), okno: { ...okno, now: short(okno.now) } }];
      }),
    );
  }

  function check(name: string, now: WindowRecord): void {
    const file = join(DIR, `${name}.json`);
    if (RECORD || !existsSync(file)) {
      writeFileSync(file, JSON.stringify(now, null, 1));
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), JSON.stringify(now, null, 1));
    const old = JSON.parse(readFileSync(file, 'utf8')) as WindowRecord;
    const only = process.env.E2E_OKNA_TYLKO !== undefined;
    if (!only) expect.soft(Object.keys(now), `${name}: kroki`).toEqual(Object.keys(old));
    const different = Object.keys(now).filter(
      (key) => JSON.stringify(old[key]) !== JSON.stringify(now[key]),
    );
    expect.soft(different, `${name}: różne`).toEqual([]);
    const known = JSON.parse(readFileSync(join(DIR, 'wiersze.json'), 'utf8')) as typeof lines;
    const full = (value: unknown): unknown =>
      JSON.parse(JSON.stringify(value ?? null), (_, one: unknown) =>
        typeof one === 'string' ? (lines[one] ?? known[one] ?? one) : one,
      );
    for (const key of different.slice(0, 5))
      expect.soft(full(now[key]), `${name}: ${key}`).toEqual(full(old[key]));
  }

  test('każda sytuacja, guzik, pole i rzut', async () => {
    test.setTimeout(30 * 60_000);
    interface Job {
      player: boolean;
      order: number;
      name: string;
      window?: { situation: WindowSituation; part: [number, number] };
      cup?: CupSituation[];
    }
    const only = new RegExp(process.env.E2E_OKNA_TYLKO ?? '');
    const jobs: Job[] = [];
    for (const player of [false, true]) {
      const world = await worldOf((player ? players : gms)[0]!, !player);
      const me = player ? world.marek : userId('MG');
      const mine = <T>(value: T): T =>
        JSON.parse(JSON.stringify(value).replaceAll('"JA"', JSON.stringify(me))) as T;
      const who = player ? 'gracz' : 'mg';
      const windows = [
        ...creatorSituations(world),
        ...clinicSituations(world),
        ...hudSituations(world),
      ]
        .filter((one) => only.test(`${one.window} ${one.name}`))
        .map((one) => (QUICK ? { ...one, controls: false } : one));
      for (const situation of windows) {
        const parts = situation.controls === 'deep' ? 8 : situation.controls ? 3 : 1;
        for (let i = 0; i < parts; i += 1) {
          jobs.push({
            player,
            order: jobs.length,
            name: `${who}-${situation.window}`,
            window: { situation: mine(situation), part: [i, parts] },
          });
        }
      }
      if (only.test('kubek')) {
        jobs.push({
          player,
          order: jobs.length,
          name: `${who}-kubek`,
          cup: mine(cupSituations(world)),
        });
      }
    }
    // Długie idą pierwsze, żeby koniec nie czekał na jedno okno.
    const queue = [...jobs].sort(
      (a, b) =>
        Number(Boolean(b.cup)) - Number(Boolean(a.cup)) ||
        (b.window?.part[1] ?? 0) - (a.window?.part[1] ?? 0),
    );
    const records = new Map<string, [number, WindowRecord][]>();
    const times = new Map<string, number>();
    const crashes: string[] = [];
    const work = async (actor: Actor, player: boolean) => {
      for (;;) {
        const next = queue.findIndex((job) => job.player === player);
        if (next < 0) return;
        const job = queue.splice(next, 1)[0]!;
        const from = Date.now();
        // Dźwięk kubka gra dopiero po prawdziwym kliknięciu.
        if (job.cup) await actor.page.mouse.click(800, 5);
        const done = await (
          job.cup
            ? actor.page.evaluate(sweepCup, job.cup)
            : actor.page.evaluate(sweepWindow, job.window!)
        ).catch(async (error: Error) => {
          // Okno po wyjątku jest martwe: wczytuje się od nowa, a awaria czeka na koniec.
          crashes.push(`${error.message.split('\n')[0]} — ${actor.unexpectedErrors().at(-1)}`);
          await actor.page.reload();
          await actor.page.waitForFunction(
            () => document.querySelector('.hud-rail') && window.__vttE2E?.stores.scene,
          );
          await actor.page.waitForTimeout(2_000);
          return {};
        });
        const label = job.cup ? job.name : `${job.name} ${job.window!.situation.name}`;
        times.set(label, (times.get(label) ?? 0) + Date.now() - from);
        const tidied = compact(JSON.parse(tidy(JSON.stringify(done))) as WindowRecord);
        records.set(job.name, [...(records.get(job.name) ?? []), [job.order, tidied]]);
      }
    };
    await Promise.all([
      ...gms.map((one) => work(one, false)),
      ...players.map((one) => work(one, true)),
    ]);
    expect.soft(crashes, 'żadna sytuacja nie wywraca aplikacji').toEqual([]);
    const dictionary = join(DIR, 'wiersze.json');
    if (!QUICK && (RECORD || !existsSync(dictionary)))
      writeFileSync(dictionary, JSON.stringify(lines, null, 1));
    let count = 0;
    for (const [name, parts] of records) {
      const whole = Object.assign(
        {},
        ...parts.sort((a, b) => a[0] - b[0]).map(([, one]) => one),
      ) as WindowRecord;
      count += Object.keys(whole).length;
      const missed = Object.keys(whole).filter((key) => key.startsWith('BRAK '));
      expect.soft(missed, `${name}: każdy krok ma na czym się zrobić`).toEqual([]);
      if (!QUICK) check(name, whole);
    }
    const slowest = [...times].sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`t92-okna: ${count} zapisów`, JSON.stringify(slowest));
  });

  test('konsola czysta', () => {
    for (const actor of [...gms, ...players]) {
      // Portret szkicu celowo nie istnieje.
      const errors = actor.unexpectedErrors().filter((text) => !text.includes('nie-ma.webp'));
      expect(errors).toEqual([]);
    }
  });
});
