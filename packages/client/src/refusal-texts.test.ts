import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * Zdania odmów klienta, zapisane para po parze: funkcja → kod → tekst (etap 92c).
 *
 * Refaktoryzacja (etap 92) ma nie zmienić ani jednego zdania, a tabele odmów
 * wędrują między plikami klienta i `shared`. Test przepuszcza przez każdą
 * funkcję `…ErrorText` wszystkie kody, jakie stoją w źródłach trzech pakietów,
 * i porównuje wynik z `refusal-texts.snapshot.json`. Zapisane są tylko kody,
 * dla których funkcja mówi co innego niż dla nieznanego (`*`).
 *
 * Nowa albo świadomie zmieniona odmowa:
 *   pnpm --filter @vtt/client exec vitest run src/refusal-texts.test.ts -u
 */

const SNAPSHOT = './refusal-texts.snapshot.json';
const PACKAGES_ROOT = resolve(import.meta.dirname, '../..');
const UNKNOWN_CODE = 'ZZ_UNKNOWN_CODE';

/** Kody z treścią w środku — w źródłach stoi tylko ich początek. */
const CODES_WITH_PAYLOAD = [
  'SHOP_TIER_LOCKED:3:1',
  'CREATION_SHOP_LOCKED:2:0',
  'CREATION_SHOP_LOCKED:2:1',
  'INVALID_TABLE:',
  'INVALID_TABLE: zdanie walidatora',
  'INVALID_ENTRY:',
  'INVALID_ENTRY:zdanie walidatora',
];

/** Drugi argument funkcji: miejsce wszczepu na ciele, a poza chromem szczegół z gatewaya. */
const secondArgument = (name: string): string =>
  /^(cyberware|chrome|surgery)/.test(name) ? 'armRight' : 'szczegół';

type ErrorText = (code: string | undefined, second?: string) => string | null;

function codesFromSources(): string[] {
  const codes = new Set<string>(CODES_WITH_PAYLOAD);
  for (const name of ['shared', 'server', 'client']) {
    const root = join(PACKAGES_ROOT, name, 'src');
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) {
        continue;
      }
      if (entry.parentPath.includes('generated')) continue;
      const text = readFileSync(join(entry.parentPath, entry.name), 'utf8');
      for (const match of text.matchAll(/['"`]([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)['"`]/g)) {
        codes.add(match[1]!);
      }
      for (const match of text.matchAll(/^\s*([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*):/gm)) {
        codes.add(match[1]!);
      }
    }
  }
  return [...codes].sort();
}

/** Każda funkcja `…ErrorText` klienta gniazda, bez względu na to, w którym pliku mieszka. */
async function errorTexts(): Promise<[string, ErrorText][]> {
  const found = new Map<string, ErrorText>();
  const modules = import.meta.glob(['./socket.ts', './socket/*.ts']);
  for (const load of Object.values(modules)) {
    const module = (await load()) as Record<string, unknown>;
    for (const [name, value] of Object.entries(module)) {
      if (name.endsWith('ErrorText') && typeof value === 'function') {
        found.set(name, value as ErrorText);
      }
    }
  }
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1));
}

function describeTexts(
  errorText: ErrorText,
  codes: readonly string[],
  second?: string,
): Record<string, string | null> {
  const fallback = errorText(UNKNOWN_CODE, second);
  const out: Record<string, string | null> = { '*': fallback };
  try {
    out['(brak kodu)'] = errorText(undefined, second) ?? null;
  } catch {
    // Ta funkcja zawsze dostaje kod.
  }
  for (const code of codes) {
    const text = errorText(code, second);
    if (text !== (fallback?.replaceAll(UNKNOWN_CODE, code) ?? null)) out[code] = text;
  }
  return out;
}

vi.mock('socket.io-client', () => ({ io: () => undefined }));

beforeAll(() => {
  (globalThis as { window?: unknown }).window = globalThis;
});

describe('zdania odmów', () => {
  it('żadna para kod → tekst się nie zmieniła', async () => {
    const codes = codesFromSources();
    const dump: Record<string, Record<string, string | null>> = {};
    for (const [name, errorText] of await errorTexts()) {
      dump[name] = describeTexts(errorText, codes);
      if (errorText.length < 2) continue;
      const second = secondArgument(name);
      const texts = describeTexts(errorText, codes, second);
      for (const [code, text] of Object.entries(texts)) {
        if (text === dump[name][code]) delete texts[code];
      }
      dump[`${name}(…, ${second})`] = texts;
    }
    await expect(`${JSON.stringify(dump, null, 2)}\n`).toMatchFileSnapshot(SNAPSHOT);
  }, 60_000);
});
