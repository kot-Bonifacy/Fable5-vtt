/* global process, console */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Zapis zachowania serwera przed i po przeniesieniu kodu (etap 92i).
 *
 *   pnpm --filter @vtt/server trace przed          # stary kod, trzy przebiegi suity
 *   pnpm --filter @vtt/server trace po             # nowy kod, jeden przebieg i porównanie
 *   pnpm --filter @vtt/server trace po rolls sneak # tylko pliki z tym w nazwie
 *
 * Test jest zgodny, gdy jego zapis równa się któremukolwiek z trzech „przed”:
 * parę testów (zegary, dwa gniazda naraz) wychodzi różnie także na jednym kodzie.
 */

const PACKAGE_DIR = resolve(import.meta.dirname, '..');
const ROOT = resolve(PACKAGE_DIR, '../../.e2e/pomiary/t92-serwer');
const BASE_RUNS = ['przed-1', 'przed-2', 'przed-3'];

const [mode, ...filters] = process.argv.slice(2);
if (mode !== 'przed' && mode !== 'po') {
  console.error('Użycie: trace przed | po [fragment nazwy pliku…]');
  process.exit(2);
}

function record(name) {
  if (filters.length === 0) rmSync(join(ROOT, name), { recursive: true, force: true });
  const vitest = join(PACKAGE_DIR, 'node_modules/vitest/vitest.mjs');
  const result = spawnSync(
    process.execPath,
    [vitest, 'run', '--config', 'trace/vitest.config.ts', '--reporter=dot', ...filters],
    { cwd: PACKAGE_DIR, env: { ...process.env, VTT_TRACE: name }, stdio: 'inherit' },
  );
  if (result.status !== 0) console.error(`Suita w przebiegu „${name}” nie jest zielona.`);
}

/** Wiersze, o których miejscu decyduje zegar albo rozłączenie gniazda, a nie kod. */
const TIMED =
  /^(= (Scene|Player)Exploration\.upsert |» (presence:update|ai:status) |= User\.update .*"data":\{"lastSeenAt":"<czas>"\}\}$)/;

/**
 * Losowe id numerowane od nowa, już bez pominiętych wierszy — inaczej jeden
 * `presence:update` mniej przesuwa numery w całym teście. Id sygnatury ciepła
 * to skrót id figury.
 */
function renumber(lines) {
  const ids = new Map();
  return lines.map((line) =>
    line.replace(/(?<="id":")[\w-]{16}(?=","x":)|\b(?:uuid|id|gn)\d+\b/g, (id) => {
      if (!ids.has(id)) ids.set(id, `nr${ids.size + 1}`);
      return ids.get(id);
    }),
  );
}

/** Nazwa testu → jego zapis. */
function sections(run, file) {
  const path = join(ROOT, run, file);
  if (!existsSync(path)) return new Map();
  const parts = readFileSync(path, 'utf8').split(/^## /m).slice(1);
  return new Map(
    parts.map((part) => {
      const [name, ...lines] = part.trimEnd().split('\n');
      return [
        name,
        renumber(
          lines
            .filter((line) => !TIMED.test(line))
            .map((line) => line.replace(/"(decisionMs|totalMs)":\d+/g, '"$1":0')),
        ),
      ];
    }),
  );
}

const same = (a, b) => a.length === b.length && a.every((line, i) => line === b[i]);
const sorted = (lines) => [...lines].sort();
const clip = (line) => (line === undefined ? '(koniec)' : line.slice(0, 600));

function compare() {
  const wanted = (file) => filters.length === 0 || filters.some((part) => file.includes(part));
  const files = readdirSync(join(ROOT, BASE_RUNS[0])).filter(wanted);
  const count = { zgodne: 0, chwiejne: 0, kolejność: 0, różne: 0 };
  for (const file of files) {
    const bases = BASE_RUNS.map((run) => sections(run, file));
    const now = sections('po', file);
    for (const [name, before] of bases[0]) {
      const runs = bases.map((base) => base.get(name) ?? []);
      const lines = now.get(name) ?? [];
      const steady = runs.every((run) => same(run, before));
      const reordered = runs.some((run) => same(sorted(run), sorted(lines)));
      if (runs.some((run) => same(run, lines)) || (!steady && reordered)) {
        count.zgodne += 1;
        continue;
      }
      const verdict = !steady ? 'chwiejne' : reordered ? 'kolejność' : 'różne';
      count[verdict] += 1;
      const at = lines.findIndex((line, i) => line !== before[i]);
      const from = at === -1 ? lines.length : at;
      console.log(`\n[${verdict}] ${file} › ${name}`);
      console.log(`  przed: ${clip(before[from])}\n  po:    ${clip(lines[from])}`);
    }
  }
  console.log('\n', count);
  process.exitCode = count.różne + count.kolejność > 0 ? 1 : 0;
}

if (mode === 'przed') for (const run of BASE_RUNS) record(run);
else {
  if (!process.env.TRACE_COMPARE_ONLY) record('po');
  compare();
}
