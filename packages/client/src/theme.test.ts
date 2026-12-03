import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Strażnik motywu (etap 27e).
 *
 * Kryterium etapu brzmi: „w `styles.css` nie ma literału koloru poza plikiem
 * motywu". To zdanie da się złamać jedną linią w każdym następnym etapie
 * i **nikt tego nie zauważy w ciemnym motywie** — dokładnie tak powstały dwa
 * błędy znalezione w 27e (biała nazwa broni w kompendium i czarny numer kroku
 * kreatora na czarnej belce). Stąd test zamiast dobrych chęci.
 */

const SRC = import.meta.dirname;
const read = (name: string) => readFileSync(join(SRC, name), 'utf8');

/**
 * `styles.css` jest od 18.09 samym spisem `@import` — 19 plików w `styles/`,
 * po jednym na obszar. Lista bierze się z tego spisu, nie z katalogu: plik,
 * którego nikt nie importuje, nie trafia do aplikacji, więc i tu nie ma czego
 * pilnować; a błąd ma wskazać konkretny plik, nie „styles.css”.
 */
const STYLE_PARTS = [...read('styles.css').matchAll(/@import '\.\/([^']+)';/g)].map((m) => m[1]!);
const CSS_FILES = [...STYLE_PARTS, 'chrome.css', 'sheet.css'];

/** `#rgb`, `#rrggbb`, `rgb(12 34 56)`, `rgba(1, 2, 3, .4)` — ale nie `rgb(var(--x))`. */
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*[\d.]/g;

/**
 * Jedyny dopuszczony wyjątek. `#000` w `mask-image` nie jest kolorem, tylko
 * kanałem krycia — znaczy „tutaj pokaż wszystko". Token z motywu podstawiłby
 * tam barwę i maska zaczęłaby wygaszać środek paska inicjatywy.
 */
const ALLOWED = new Set(['#000']);

/** Komentarze bywają pełne kolorów („czerwień #CC2316 spróbkowana z wydruku"). */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, ' ');
}

/** `flatMap` zamiast `map`: grupa zawsze bierze udział, ale typ tego nie wie. */
function captures(css: string, pattern: RegExp): string[] {
  return [...css.matchAll(pattern)].flatMap((m) => (m[1] === undefined ? [] : [m[1]]));
}

function tokensDefinedIn(css: string): string[] {
  return captures(css, /^[ \t]*(--[a-z0-9-]+)[ \t]*:/gm);
}

function tokensUsedIn(css: string): Set<string> {
  return new Set(captures(css, /var\([ \t]*(--[a-z0-9-]+)/g));
}

describe('motyw (etap 27e)', () => {
  for (const file of CSS_FILES) {
    it(`${file} nie zapisuje koloru wprost`, () => {
      const found = [...stripComments(read(file)).matchAll(COLOUR_LITERAL)]
        .map((m) => m[0])
        .filter((literal) => !ALLOWED.has(literal));
      expect(found).toEqual([]);
    });
  }

  it('każdy użyty token jest zdefiniowany w theme.css', () => {
    const defined = new Set(tokensDefinedIn(read('theme.css')));
    const used = tokensUsedIn(CSS_FILES.map(read).join('\u000a'));
    /**
     * Tokeny ustawiane w miejscu przez samą regułę albo przez komponent — nie
     * należą do motywu, bo ich wartość zależy od stanu elementu, a nie od pory
     * dnia. `--hud-icon` przychodzi wprost z Reacta (`HudIcon` podaje adres
     * pliku maski), `--hud-mag-color` zmienia się z zawartością magazynka, a `--wound`
     * (43a) to odsetek ran na portrecie w zakładce „Walka”. `--top-bar-control`
     * to wysokość kafla górnego paska, ustawiana na `.top-bar` — wymiar, nie kolor.
     * `--chat-kind-icon` (60b) to adres ikony rubryki, podawany przez `FeedRow`,
     * a `--player` (60c) wybiera z motywu barwę autora karty po `data-author-color`.
     * `--device-glyph` (28.10) to adres sylwetki urządzenia z `DeviceGlyph`.
     * `--map-tools-bottom` (05.11) to dolna krawędź paska narzędzi z `MapTools`.
     * `--vehicle-art-len` (06.11) to długość auta bokiem w danym rozmiarze `VehicleArt`,
     * a `--vehicle-art-scale` (10.11) — ułamek tej długości z realnej długości pojazdu.
     * Lewy panel (etap 69) ustawia swoje na `.hud-rail`: `--hud-hover`, `--hud-press`
     * i `--hud-track` to domieszki `--text` (same idą za skórą), `--hud-stroke`
     * i `--hud-rag` to kształty pędzla, `--hud-cup` — średnica kubka, a `--hud-tools`
     * podaje `WeaponTile` (szerokość narzędzi na kaflu broni), `--hud-vehicle-turn`
     * — `HudVehicle` (obrót grafiki auta w kierunku jazdy, etap 72b2).
     * `--cw-cols` (76c) to liczba gniazd podstawy w oknie sylwetki z `CyberwareBody`.
     */
    const local = new Set([
      '--chat-kind-icon',
      '--cw-cols',
      '--device-glyph',
      '--hud-cup',
      '--hud-hover',
      '--hud-hp-color',
      '--hud-icon',
      '--hud-mag-color',
      '--hud-press',
      '--hud-rag',
      '--hud-stroke',
      '--hud-tools',
      '--hud-track',
      '--hud-vehicle-turn',
      '--map-tools-bottom',
      '--player',
      '--rattle',
      '--top-bar-control',
      '--vehicle-art-len',
      '--vehicle-art-scale',
      '--wound',
    ]);
    expect([...used].filter((t) => !defined.has(t) && !local.has(t))).toEqual([]);
  });

  it('theme.css nie wozi tokenu bez odbiorcy', () => {
    const theme = read('theme.css');
    const defined = new Set(tokensDefinedIn(theme));
    const used = tokensUsedIn([...CSS_FILES.map(read), theme].join('\u000a'));
    expect([...defined].filter((t) => !used.has(t))).toEqual([]);
  });

  /**
   * Umowa o przyciskach odwrócona w 27f: goły `button` jest neutralny, czerwień
   * bierze się świadomie przez `.primary-button`. Do 27e było odwrotnie i to
   * kosztowało dwa z czterech błędów tamtego etapu — przycisk, który podmieniał
   * tło i zapominał o `color`, dostawał biały napis odziedziczony po akcencie.
   *
   * Po odwróceniu ta sama pomyłka wychodzi drugą stroną: mocne tło (akcent,
   * czerwień karty, alarm) z odziedziczonym `--text` daje ciemny napis na
   * czerwieni. Test pilnuje więc reguł **bazowych** przycisków — stany
   * (`:hover`, `:disabled`) celowo pomija, bo one zmieniają samo tło, a kolor
   * napisu dziedziczą po regule bazowej, która go ustawia.
   */
  it('przycisk z mocnym tłem nie zapomina o kolorze napisu', () => {
    /** Tokeny, na których `--text` jest nieczytelny — same pełne, nasycone barwy. */
    const STRONG =
      /^var\(\s*--(accent|err|cp-red|cp-red-deep|hurt|armed|npc|whisper|warn|ok)\s*\)$/;
    /** Stany zmieniają samo tło, kolor napisu dziedziczą po regule bazowej. */
    const STATE = /:(hover|focus|active|disabled|focus-visible|not)/;
    /** `.cp-table .small-button` → `.small-button`: liczy się to, co selektor trafia. */
    const lastCompound = (selector: string) =>
      selector
        .split(/[\s>+~]+/)
        .filter(Boolean)
        .pop() ?? '';
    /** `button`, `.small-button`, `.cp-mini-button`, `.map-tool` — ale nie `.cp-slot`. */
    const isButton = (selector: string) =>
      selector
        .split(',')
        .map((part) => lastCompound(part.trim()))
        .some((compound) => /^(button|\.[a-z0-9-]*(button|tool))(?![a-z0-9-])/i.test(compound));
    const offenders: string[] = [];
    for (const file of CSS_FILES) {
      for (const rule of stripComments(read(file)).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        const selector = (rule[1] ?? '').replace(/\s+/g, ' ').trim();
        const body = rule[2] ?? '';
        if (!isButton(selector) || STATE.test(selector)) continue;
        const background = /(^|;)\s*background(-color)?\s*:([^;]*)/.exec(body)?.[3];
        if (background === undefined || !STRONG.test(background.trim())) continue;
        if (/(^|;)\s*color\s*:/.test(body)) continue;
        offenders.push(`${file}: ${selector}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('noc i dzień opisują ten sam zestaw tokenów chromu', () => {
    const theme = read('theme.css');
    /**
     * Interesuje nas pierwszy blok `:root` (chrom) i jego para dzienna. Reszta
     * bloków — mapa, Sieć, gazeta — celowo nie ma wariantu dziennego, więc
     * porównywanie ich byłoby sprawdzaniem, czy decyzja MG nadal obowiązuje.
     */
    const block = (selector: string) => {
      const start = theme.indexOf(`${selector} {`);
      expect(start, `brak bloku ${selector}`).toBeGreaterThanOrEqual(0);
      const end = theme.indexOf('\u000a}', start);
      expect(end, `blok ${selector} bez zamknięcia`).toBeGreaterThan(start);
      return new Set(tokensDefinedIn(theme.slice(start, end)));
    };
    const night = block(':root');
    const day = block(":root[data-theme='day']");
    /** Tokeny bez wariantu dziennego — albo stałe, albo pochodne akcentu. */
    const nightOnly = new Set([
      '--cup-glow',
      '--dice-creation',
      '--dice-creation-rgb',
      '--swatch-edge',
      '--swatch-gloss',
      '--emoji-glyph-size',
      '--ok-line',
      '--remind-rgb',
      '--neutral-rgb',
      '--shadow-sheet',
    ]);
    expect([...night].filter((t) => !day.has(t) && !nightOnly.has(t))).toEqual([]);
  });

  /**
   * Pęknięcia tuszu (naprawa 2c) odsłaniają kartkę, więc pliki
   * `ink-cracks-*.webp` niosą kolor `--cp-paper` w sobie — CSS nie przemaluje
   * obrazu tła. Zmiana papieru w motywie bez przebudowania plików dałaby rysy
   * w starym kolorze, widoczne jak smugi na nowym papierze.
   */
  it('pęknięcia tuszu mają kolor papieru karty', () => {
    const [night, day] = [...read('theme.css').matchAll(/--cp-paper:\s*(#[0-9a-f]{6});/gi)].map(
      (m) => m[1]?.toLowerCase(),
    );
    const tool = readFileSync(join(SRC, '../../../tools/art/sheet-paper.py'), 'utf8');
    const constant = (name: string) =>
      new RegExp(`^${name} = "(#[0-9a-f]{6})"`, 'm').exec(tool)?.[1]?.toLowerCase();
    expect({ night, day }).toEqual({
      night: constant('PAPER_NIGHT'),
      day: constant('PAPER_DAY'),
    });
  });
});
