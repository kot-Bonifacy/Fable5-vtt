import crypto from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename, join } from 'node:path';
import { Server, Socket as ServerSocket } from 'socket.io';
import { Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeEach, expect, vi } from 'vitest';
import { TRACE_DIR } from './paths.js';

/**
 * Podsłuch suity serwera (etap 92i): każdy test zapisuje po kolei, co klient
 * wysłał i jaką dostał odpowiedź, co serwer zapisał w bazie i co komu wysłał —
 * przy ustalonych kościach, więc dwa przebiegi tego samego kodu dają ten sam
 * zapis. Uruchamianie i porównanie: `trace/run.mjs`.
 */

const testFile = basename(expect.getState().testPath ?? 'nieznany');

// ---------------------------------------------------------------------------
// Kości i losowe id: ustalone, ale tylko dla kodu serwera
// ---------------------------------------------------------------------------

/** Skąd woła: kości, reszta serwera albo cokolwiek innego (test, biblioteka). */
function caller(): 'dice' | 'server' | null {
  const stack = new Error().stack ?? '';
  if (stack.includes('dice-rng')) return 'dice';
  const own = stack
    .split('\n')
    .find((line) => /[\\/]src[\\/]/.test(line) && !/node_modules/.test(line));
  return own && !/\.test\.ts/.test(own) ? 'server' : null;
}

const counters = { dice: 0, server: 0 };

function seeded(kind: 'dice' | 'server', size: number): Buffer {
  counters[kind] += 1;
  const seed = `${testFile}:${kind}:${counters[kind]}`;
  return crypto.createHash('sha512').update(seed).digest().subarray(0, size);
}

const realRandomBytes = crypto.randomBytes;
crypto.randomBytes = ((size: number, callback?: never) => {
  const kind = callback === undefined && size <= 64 ? caller() : null;
  return kind ? seeded(kind, size) : realRandomBytes(size, callback as never);
}) as typeof crypto.randomBytes;
syncBuiltinESMExports();

const realRandom = Math.random;
Math.random = () =>
  caller() ? seeded('server', 6).readUIntBE(0, 6) / 2 ** 48 : realRandom.call(Math);

// ---------------------------------------------------------------------------
// Dziennik testu
// ---------------------------------------------------------------------------

interface Section {
  name: string;
  lines: string[];
}

let section: Section = { name: '(start pliku)', lines: [] };
const sections: Section[] = [section];

function note(line: string): void {
  section.lines.push(line);
}

const digest = (value: unknown): string =>
  crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 10);

/** Kompendium w `state:sync` to setki kB tego samego — zostaje po nim skrót. */
const write = (value: unknown): string =>
  JSON.stringify(value, (key, item: unknown) => {
    if (typeof item === 'bigint') return `${item}n`;
    if (item === undefined) return '(brak)';
    return key === 'compendium' && item !== null ? digest(item) : item;
  }) ?? '';

beforeEach(() => {
  section = { name: expect.getState().currentTestName ?? '?', lines: [] };
  sections.push(section);
});

afterAll(() => {
  mkdirSync(TRACE_DIR, { recursive: true });
  const text = sections.map(({ name, lines }) => [`## ${name}`, ...normalise(lines)].join('\n'));
  writeFileSync(join(TRACE_DIR, `${testFile}.txt`), `${text.join('\n\n')}\n`);
});

/** Losowe id → numer w kolejności pojawienia się w teście, czasy → znacznik. */
function normalise(lines: string[]): string[] {
  const ids = new Map<string, string>();
  const known = (prefix: string) => (id: string) => {
    if (!ids.has(id)) ids.set(id, `${prefix}${ids.size + 1}`);
    return ids.get(id)!;
  };
  const stamp = Date.now().toString(36).slice(0, 2);
  const inBase36 = new RegExp(`${stamp}[a-z0-9]{6}`, 'g');
  return lines.map((line) =>
    line
      .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, '<czas>')
      .replace(/\b1[789]\d{11}(\.\d+)?\b/g, '<ms>')
      .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, known('uuid'))
      .replace(/\bc[a-z0-9]{24}\b/g, known('id'))
      .replace(/(?<=gniazdo:)[\w-]{20}/g, known('gn'))
      .replace(/\$argon2id\$[^"\\]+/g, '<hasło>')
      .replace(/127\.0\.0\.1:\d+/g, '<adres>')
      .replace(inBase36, '<ms36>'),
  );
}

// ---------------------------------------------------------------------------
// Klient: wysłane zdarzenie i odpowiedź
// ---------------------------------------------------------------------------

const clientEmit = ClientSocket.prototype.emit;
ClientSocket.prototype.emit = function (this: ClientSocket, event: string, ...args: unknown[]) {
  const ack = args.at(-1);
  if (typeof ack === 'function') {
    note(`> ${event} ${write(args.slice(0, -1))}`);
    args[args.length - 1] = (...answer: unknown[]) => {
      note(`< ${event} ${write(answer)}`);
      (ack as (...rest: unknown[]) => void)(...answer);
    };
  } else {
    note(`> ${event} ${write(args)}`);
  }
  return clientEmit.call(this, event, ...args);
} as typeof clientEmit;

// ---------------------------------------------------------------------------
// Serwer: co i do kogo wychodzi
// ---------------------------------------------------------------------------

interface Operator {
  rooms: Set<string>;
  exceptRooms: Set<string>;
  emit: (event: string, ...args: unknown[]) => boolean;
}

/** Pokój gniazda to jego losowe id — reszta pokoi ma nazwy z dwukropkiem. */
const roomNames = (rooms: Set<string>): string =>
  [...rooms].map((room) => (room.includes(':') ? room : `gniazdo:${room}`)).join(',');

const operator = Object.getPrototypeOf(new Server().to('x')) as Operator;
const operatorEmit = operator.emit;
operator.emit = function (this: Operator, event, ...args) {
  const except = this.exceptRooms.size > 0 ? ` bez ${roomNames(this.exceptRooms)}` : '';
  note(`» ${event} [${roomNames(this.rooms)}${except}] ${write(args)}`);
  return operatorEmit.call(this, event, ...args);
};

const socketEmit = ServerSocket.prototype.emit;
ServerSocket.prototype.emit = function (this: ServerSocket, event: string, ...args: unknown[]) {
  const user = (this.data as { user?: { name?: string } }).user?.name ?? '?';
  note(`» ${event} (${user}) ${write(args)}`);
  return socketEmit.call(this, event, ...args);
} as typeof socketEmit;

// ---------------------------------------------------------------------------
// Baza: zapisy w kolejności, w jakiej kod je zleca
// ---------------------------------------------------------------------------

vi.mock('../src/db.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/db.js')>();
  return {
    ...real,
    createPrisma: (url: string) =>
      real.createPrisma(url).$extends({
        query: {
          $allModels: {
            $allOperations: ({ model, operation, args, query }) => {
              if (!/^(find|count|aggregate|groupBy)/.test(operation)) {
                note(`= ${model}.${operation} ${write(args)}`);
              }
              return query(args);
            },
          },
        },
      }),
  };
});
