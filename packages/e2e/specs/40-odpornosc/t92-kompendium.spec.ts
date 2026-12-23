import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { query } from '../../fixtures/db.ts';
import { seedSheets } from '../../fixtures/karta.ts';
import { holdSocket, READS } from '../../fixtures/karta-zapis.ts';
import {
  sweepCompendium,
  type CompendiumRecord,
  type CompendiumSituation,
} from '../../fixtures/kompendium-zapis.ts';
import { apiGm, characterId, invite, tokenOf } from '../../fixtures/nocna-zmiana.ts';
import { MEASUREMENTS_DIR } from '../../fixtures/pomiary.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { restoreCheckpoint, startInstance } from '../../instance/instance.ts';

/**
 * Etap 92n: Kompendium. Karta każdego wpisu (MG i gracz) w sytuacjach, które
 * zmieniają przyciski, każdy przycisk z tym, co wysłał, listy z filtrami i cały
 * edytor MG: każdy wpis tam i z powrotem, a potem pole po polu.
 *
 *   E2E_KOMPENDIUM=przed pnpm test:e2e t92-kompendium   # na starym kodzie
 *   pnpm test:e2e t92-kompendium                        # na nowym
 *
 * `E2E_KOMPENDIUM_TYLKO=zgoda` — tylko sytuacje o takiej nazwie (wyrażenie regularne).
 * Bez zapisu „przed” test sam go robi. Zamierzona zmiana = nowy zapis. Zapis ma
 * treść podręcznika, więc zostaje w `.e2e/` (poza repo).
 */

const RECORD = process.env.E2E_KOMPENDIUM === 'przed';
const DIR = join(MEASUREMENTS_DIR, 't92-kompendium');

test.describe.serial('Etap 92n: Kompendium bez zmian @odpornosc', () => {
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
    for (let i = 0; i < 8; i += 1) gms.push(await cast.mg('chromium', hold));
    for (let i = 0; i < 3; i += 1) {
      players.push(await cast.gracz('Marek', 'firefox', await invite(api, 'Marek'), hold));
    }
    // Starcie trwa na serwerze; okna widzą je tylko w sytuacji „walka”.
    const { sceneId } = query<{ sceneId: string }>(
      'SELECT sceneId FROM Token WHERE id = ?',
      tokenOf('Kowal'),
    )[0]!;
    const started = await emitAck(await gms[0]!.socket(), 'combat:start', {
      sceneId,
      tokenIds: [tokenOf('Kowal')],
    });
    expect(started.ok, JSON.stringify(started)).toBe(true);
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

  function tidy(text: string): string {
    return text
      .replace(/c[a-z0-9]{24}/g, (id) => names.get(id) ?? 'id')
      .replace(/\b\d{13}\b/g, 'ms')
      .replace(/"raised":\d+/g, '"raised":0')
      .replace(/notice-\d+/g, 'notice')
      .replace(/_r_\w+_|«r\w+»|:r\w+:/g, 'react');
  }

  function situations(): CompendiumSituation[] {
    const kowal = characterId('Kowal');
    const lada = characterId('Lada');
    const medyk = { roleId: 'medtech', roleAbilityRank: 4, medicine: { surgery: 3 } };
    const rich = { [kowal]: { eddies: 900_000 }, [lada]: medyk };
    const target = { buyTargetId: kowal };
    const spot = (window: string, kind: string): CompendiumSituation => ({
      name: `montaż ${window} ${kind}`,
      sheets: rich,
      compendium: {
        category: 'cyberware',
        installTarget: { characterId: kowal, spot: { window, kind }, nonce: 1 },
      },
      coarse: true,
      controls: true,
    });
    return [
      { name: 'zwykła', compendium: target, sheets: { [lada]: medyk }, every: true },
      { name: 'bogata', compendium: target, sheets: rich, controls: 'deep' },
      { name: 'bez wyboru', sheets: { [lada]: medyk } },
      { name: 'biedna', compendium: target, sheets: { [kowal]: { eddies: 3 }, [lada]: medyk } },
      {
        name: 'targ',
        compendium: target,
        sheets: {
          [kowal]: { eddies: 900_000, haggle: { dealId: 'ten', discount: 10, note: '19 vs 14' } },
        },
      },
      {
        name: 'u handlarzy',
        compendium: { ...target, catalogShopping: 'merchants' },
        sheets: rich,
        coarse: true,
        controls: true,
      },
      {
        name: 'poziom 5',
        compendium: { ...target, shopTier: 5 },
        sheets: rich,
        coarse: true,
        controls: true,
      },
      {
        name: 'walka',
        compendium: target,
        sheets: rich,
        combat: true,
        coarse: true,
        controls: true,
      },
      {
        name: 'plecak',
        compendium: { ...target, shopTier: 5 },
        sheets: rich,
        chromeInPack: kowal,
        only: 'cyberware',
        controls: 'deep',
      },
      {
        name: 'medyk pacjentem',
        compendium: { buyTargetId: lada },
        sheets: rich,
        coarse: true,
        controls: true,
      },
      {
        name: 'goły',
        compendium: { buyTargetId: characterId('Czekający') },
        sheets: { [characterId('Czekający')]: { eddies: 900_000 } },
        coarse: true,
        controls: true,
      },
      {
        name: 'zgoda',
        compendium: target,
        sheets: rich,
        agrees: true,
        coarse: true,
        controls: true,
      },
      {
        name: 'zgoda na montaż',
        compendium: { ...target, shopTier: 5 },
        sheets: rich,
        chromeInPack: kowal,
        only: 'cyberware',
        agrees: true,
        coarse: true,
        controls: 'deep',
      },
      { name: 'rzadka', compendium: target, sheets: rich, odd: true, every: true },
      spot('armRight', 'option'),
      spot('armLeft', 'foundation'),
      spot('neural', 'chip'),
      spot('internal', 'option'),
    ];
  }

  function check(name: string, now: CompendiumRecord): void {
    const file = join(DIR, `${name}.json`);
    if (RECORD || !existsSync(file)) {
      writeFileSync(file, JSON.stringify(now, null, 1));
      return;
    }
    writeFileSync(join(DIR, `${name}-po.json`), JSON.stringify(now, null, 1));
    const old = JSON.parse(readFileSync(file, 'utf8')) as CompendiumRecord;
    expect.soft(Object.keys(now), `${name}: kroki`).toEqual(Object.keys(old));
    const different = Object.keys(old).filter(
      (key) => JSON.stringify(old[key]) !== JSON.stringify(now[key]),
    );
    expect.soft(different, `${name}: różne`).toEqual([]);
    for (const key of different.slice(0, 5))
      expect.soft(now[key], `${name}: ${key}`).toEqual(old[key]);
  }

  test('każdy wpis, przycisk, lista i pole edytora', async () => {
    test.setTimeout(20 * 60_000);
    interface Job {
      situation: CompendiumSituation;
      player: boolean;
      part: [number, number];
      what: 'karty' | 'listy' | 'edytor';
    }
    const all = situations();
    const only = new RegExp(process.env.E2E_KOMPENDIUM_TYLKO ?? '');
    const jobs: Job[] = [false, true].flatMap((player) => {
      const split = (situation: CompendiumSituation, what: Job['what'], parts: number) =>
        Array.from({ length: parts }, (_, i): Job => ({
          situation,
          player,
          part: [i, parts],
          what,
        }));
      return [
        ...(player ? [] : split(all[1]!, 'edytor', 11)),
        ...all.flatMap((one) => split(one, 'karty', one.controls === 'deep' ? 8 : 1)),
        ...all
          .filter(({ name }) => /^(zwykła|rzadka|poziom 5|u handlarzy|montaż)/.test(name))
          .flatMap((one) => split(one, 'listy', 1)),
      ].filter(({ situation }) => only.test(situation.name));
    });
    const times = new Map<string, number>();
    const records = new Map<string, [number, CompendiumRecord][]>();
    const work = async (actor: Actor, player: boolean) => {
      for (;;) {
        const next = jobs.findIndex((job) => job.player === player);
        if (next < 0) return;
        const { situation, part, what } = jobs.splice(next, 1)[0]!;
        const from = Date.now();
        const done = await actor.page.evaluate(sweepCompendium, { situation, part, what });
        const name = `${player ? 'gracz' : 'mg'}-${what}-${situation.name}`;
        times.set(name, (times.get(name) ?? 0) + Date.now() - from);
        const tidied = JSON.parse(tidy(JSON.stringify(done))) as CompendiumRecord;
        records.set(name, [...(records.get(name) ?? []), [part[0], tidied]]);
      }
    };
    await Promise.all([
      ...gms.map((one) => work(one, false)),
      ...players.map((one) => work(one, true)),
    ]);
    let steps = 0;
    for (const [name, parts] of records) {
      const whole = Object.assign(
        {},
        ...parts.sort((a, b) => a[0] - b[0]).map(([, one]) => one),
      ) as CompendiumRecord;
      steps += Object.keys(whole).length;
      check(name, whole);
    }
    const slowest = [...times].sort((a, b) => b[1] - a[1]).slice(0, 8);
    console.log(`t92-kompendium: ${steps} zapisów`, JSON.stringify(slowest));
  });

  test('konsola czysta', () => {
    for (const actor of [...gms, ...players]) expect(actor.unexpectedErrors()).toEqual([]);
  });
});
