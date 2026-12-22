import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Strażnik kształtu kodu (etap 92b): importy w kółko i rozmiary plików
 * i funkcji w `shared`, kliencie i serwerze. Testów nie mierzy.
 *
 * Wyjątki — to, co 22.12.2026 przekraczało próg — stoją w
 * `code-shape.baseline.json` i **mogą tylko maleć**. Po podziale pliku:
 *
 *   UPDATE_CODE_SHAPE=1 pnpm --filter @vtt/server exec vitest run src/code-shape.test.ts
 *
 * przepisuje listę w dół i zdejmuje to, co zeszło pod próg. W górę nie
 * przepisze: nowy kod dopisany do pliku z listy idzie do osobnego modułu,
 * a świadomy wyjątek wpisuje się do JSON-a ręką.
 */

const PACKAGES_ROOT = resolve(import.meta.dirname, '../..');
const BASELINE_PATH = join(import.meta.dirname, 'code-shape.baseline.json');

const FILE_LINES_MAX = 1000;
const FUNCTION_LINES_MAX = 200;

type Sizes = Record<string, number>;

interface Baseline {
  /** Ile modułów serwera siedzi w cyklach; w `shared` i kliencie ma być zero. */
  serverCycleModules: number;
  files: Sizes;
  functions: Sizes;
}

/** Ścieżka modułu (z `/`) i jego treść. */
type Sources = ReadonlyMap<string, string>;

function readSources(root: string, prefix: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = posix.join(prefix, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'generated') continue;
      for (const [key, text] of readSources(join(root, entry.name), path)) out.set(key, text);
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name)) {
      out.set(path, readFileSync(join(root, entry.name), 'utf8'));
    }
  }
  return out;
}

function parse(path: string, text: string): ts.SourceFile {
  const kind = path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
}

/**
 * Moduły wykonywane przy wczytaniu tego. `import type` znika w kompilacji, ale
 * `import { type A }` nie: przy `verbatimModuleSyntax` zostaje po nim
 * `import {}`, więc liczy się jak każdy inny. Dynamiczny `import()` cyklu przy
 * wczytaniu nie robi.
 */
function importsOf(path: string, file: ts.SourceFile, sources: Sources): string[] {
  const out = new Set<string>();
  for (const statement of file.statements) {
    let specifier: ts.Expression | undefined;
    if (ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly) {
      specifier = statement.moduleSpecifier;
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      specifier = statement.moduleSpecifier;
    }
    if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) continue;
    const base = posix.join(posix.dirname(path), specifier.text).replace(/\.js$/, '');
    const target = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((it) => sources.has(it));
    if (target) out.add(target);
  }
  return [...out];
}

/** Grupy modułów, które importują się w kółko (Tarjan), każda posortowana. */
function findCycles(graph: ReadonlyMap<string, readonly string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const visit = (node: string): void => {
    index.set(node, index.size);
    low.set(node, index.get(node)!);
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node)!, low.get(next)!));
      } else if (stack.includes(next)) {
        low.set(node, Math.min(low.get(node)!, index.get(next)!));
      }
    }
    if (low.get(node) !== index.get(node)) return;
    const group = stack.splice(stack.indexOf(node));
    if (group.length > 1 || graph.get(node)?.includes(node)) cycles.push(group.sort());
  };
  for (const node of graph.keys()) if (!index.has(node)) visit(node);
  return cycles;
}

function lineCount(text: string): number {
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

/** Nazwa funkcji, a dla anonimowej — komu ją podano: `(useEffect)`, `(on:pointerdown)`. */
function functionName(node: ts.Node, file: ts.SourceFile): string {
  const own = (node as ts.FunctionLikeDeclaration).name;
  if (own) return own.getText(file);
  for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
    if (
      ts.isVariableDeclaration(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isPropertyDeclaration(parent)
    ) {
      return parent.name.getText(file);
    }
    if (ts.isCallExpression(parent)) {
      const callee = parent.expression.getText(file).split('.').pop()!;
      const first = parent.arguments[0];
      return `(${callee}${first && ts.isStringLiteral(first) ? `:${first.text}` : ''})`;
    }
  }
  return '(anonimowa)';
}

/** Funkcje dłuższe niż próg; powtórzona nazwa w pliku dostaje numer po kolei. */
function longFunctions(path: string, file: ts.SourceFile): Sizes {
  const out: Sizes = {};
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && 'body' in node && node.body) {
      const start = file.getLineAndCharacterOfPosition(node.getStart(file)).line;
      const lines = file.getLineAndCharacterOfPosition(node.end).line - start + 1;
      if (lines > FUNCTION_LINES_MAX) {
        const name = `${path}#${functionName(node, file)}`;
        let key = name;
        for (let n = 2; key in out; n += 1) key = `${name} ${n}`;
        out[key] = lines;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

interface Shape {
  cycles: string[][];
  files: Sizes;
  functions: Sizes;
}

function measure(sources: Sources): Shape {
  const graph = new Map<string, string[]>();
  const shape: Shape = { cycles: [], files: {}, functions: {} };
  for (const [path, text] of sources) {
    const file = parse(path, text);
    graph.set(path, importsOf(path, file, sources));
    const lines = lineCount(text);
    if (lines > FILE_LINES_MAX) shape.files[path] = lines;
    Object.assign(shape.functions, longFunctions(path, file));
  }
  shape.cycles = findCycles(graph);
  return shape;
}

/** Zdania o wszystkim, co wyszło poza listę wyjątków albo już na niej niepotrzebne. */
function sizeProblems(measured: Sizes, allowed: Sizes, max: number): string[] {
  const problems: string[] = [];
  for (const [key, lines] of Object.entries(measured)) {
    const limit = allowed[key];
    if (limit === undefined) problems.push(`${key}: ${lines} wierszy, próg to ${max}`);
    else if (lines > limit) problems.push(`${key}: urosło z ${limit} do ${lines} wierszy`);
  }
  for (const key of Object.keys(allowed)) {
    if (!(key in measured)) problems.push(`${key}: już pod progiem — zdejmij z listy wyjątków`);
  }
  return problems;
}

/** Lista przepisana w dół: bez nowych wpisów i bez podnoszenia starych. */
function lowered(measured: Sizes, allowed: Sizes): Sizes {
  const rows = Object.entries(allowed).flatMap(([key, limit]): [string, number][] => {
    const lines = measured[key];
    return lines === undefined ? [] : [[key, Math.min(lines, limit)]];
  });
  return Object.fromEntries(rows.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

describe('strażnik kształtu kodu — sam pomiar', () => {
  const shapeOf = (files: Record<string, string>) => measure(new Map(Object.entries(files)));

  it('widzi cykl przez zwykły import, przekierowanie i `import { type }`', () => {
    expect(
      shapeOf({
        'a.ts': "import { b } from './b.js';",
        'b.ts': "export { c } from './dir/index.js';",
        'dir/index.ts': "import { type A } from '../a.js';",
        'leaf.ts': "import { b } from './b.js';",
      }).cycles,
    ).toEqual([['a.ts', 'b.ts', 'dir/index.ts']]);
  });

  it('pomija importy samych typów i dynamiczne', () => {
    expect(
      shapeOf({
        'a.ts': "import type { B } from './b.js';\nexport type { C } from './b.js';",
        'b.ts': "import { a } from './a.js';\nvoid import('./c.js');",
        'c.ts': "import { b } from './b.js';",
      }).cycles,
    ).toEqual([]);
  });

  it('mierzy pliki i funkcje, a powtórzoną nazwę numeruje', () => {
    const long = '\n'.repeat(FUNCTION_LINES_MAX);
    const text = `const x = { run() {${long}} };\nconst y = { run() {${long}} };\non('move', () => {${long}});\n`;
    const shape = shapeOf({ 'a.ts': text, 'b.ts': '\n'.repeat(FILE_LINES_MAX + 1) });
    expect(shape.files).toEqual({ 'b.ts': FILE_LINES_MAX + 1 });
    expect(Object.keys(shape.functions)).toEqual(['a.ts#run', 'a.ts#run 2', 'a.ts#(on:move)']);
  });

  it('zgłasza nowy wpis, wzrost i wpis już niepotrzebny; w górę nie przepisuje', () => {
    const measured = { nowy: 1200, wzrost: 1300, mniejszy: 1100 };
    const allowed = { wzrost: 1250, mniejszy: 1500, zniknął: 1400 };
    expect(sizeProblems(measured, allowed, FILE_LINES_MAX)).toHaveLength(3);
    expect(lowered(measured, allowed)).toEqual({ wzrost: 1250, mniejszy: 1100 });
  });
});

describe('strażnik kształtu kodu — repo', () => {
  let shared: Shape;
  let client: Shape;
  let server: Shape;
  let files: Sizes;
  let functions: Sizes;
  let baseline: Baseline;

  beforeAll(() => {
    const read = (name: string) =>
      measure(readSources(join(PACKAGES_ROOT, name, 'src'), `${name}/src`));
    shared = read('shared');
    client = read('client');
    server = read('server');
    files = { ...shared.files, ...client.files, ...server.files };
    functions = { ...shared.functions, ...client.functions, ...server.functions };

    baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Baseline;
    if (!process.env.UPDATE_CODE_SHAPE) return;
    baseline = {
      serverCycleModules: Math.min(server.cycles.flat().length, baseline.serverCycleModules),
      files: lowered(files, baseline.files),
      functions: lowered(functions, baseline.functions),
    };
    writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
  }, 60_000);

  it('`shared` i klient nie mają importów w kółko', () => {
    expect(shared.cycles).toEqual([]);
    expect(client.cycles).toEqual([]);
  });

  it('cykl serwera nie rośnie', () => {
    expect(server.cycles.flat().length).toBeLessThanOrEqual(baseline.serverCycleModules);
  });

  it(`plik ma do ${FILE_LINES_MAX} wierszy, wyjątki tylko maleją`, () => {
    expect(sizeProblems(files, baseline.files, FILE_LINES_MAX)).toEqual([]);
  });

  it(`funkcja ma do ${FUNCTION_LINES_MAX} wierszy, wyjątki tylko maleją`, () => {
    expect(sizeProblems(functions, baseline.functions, FUNCTION_LINES_MAX)).toEqual([]);
  });
});
