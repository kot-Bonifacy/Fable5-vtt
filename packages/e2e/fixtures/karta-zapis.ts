/* eslint-disable @typescript-eslint/no-explicit-any -- magazyny klienta czytane w przeglądarce, bez typów aplikacji */

/**
 * Przejście po każdym guziku i polu karty (etap 92h) — **w przeglądarce**, bo
 * jedna zakładka ma ich ponad trzysta. Zdarzenia zmieniające stan gry nie
 * dochodzą do serwera: `holdSocket` odpowiada na nie odmową (`__held.ok` — zgodą), więc karta sama
 * wraca do tego, co było, i każdy guzik startuje z tego samego miejsca.
 * Zdarzenie z `__held.answers` dostaje odpowiedź stamtąd (etap 92o).
 */

/** Zdarzenia, które tylko pobierają — idą na serwer, bez nich panele są puste. */
export const READS = [
  'economy:history',
  'state:sync',
  'advancement:history',
  'fixer:contacts',
  'compendium:list',
  // Powtarzane z zegara, dopóki karta stoi — w zapisie byłyby loterią.
  'chrome:offer',
  'exchange:counterparts',
  'repair:targets',
];

/** Wołane w `prepare` aktora: podmienia `WebSocket.send`, zanim klient się połączy. */
export function holdSocket(reads: string[]): void {
  const scope = globalThis as any;
  scope.__held = {
    on: false,
    ok: false,
    log: [] as [string, unknown][],
    reading: new Set<string>(),
    /** Odpowiedzi testu, które jeszcze nie doszły do klienta. */
    answering: 0,
  };
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (this: WebSocket, data: any) {
    const match = typeof data === 'string' ? /^42(\d*)(\[.*)$/s.exec(data) : null;
    if (!scope.__held.on || !match) return send.call(this, data);
    const [event, payload] = JSON.parse(match[2]!) as [string, unknown];
    if (reads.includes(event)) {
      const answer = `43${match[1]}[`;
      const done = (message: MessageEvent) => {
        if (typeof message.data !== 'string' || !message.data.startsWith(answer)) return;
        scope.__held.reading.delete(answer);
        this.removeEventListener('message', done);
      };
      if (match[1]) {
        scope.__held.reading.add(answer);
        this.addEventListener('message', done);
      }
      return send.call(this, data);
    }
    scope.__held.log.push([event, payload]);
    if (match[1]) {
      scope.__held.answering += 1;
      setTimeout(() => {
        scope.__held.answering -= 1;
        const own = scope.__held.answers?.[event];
        const answer = own
          ? JSON.stringify(own)
          : scope.__held.ok
            ? '{"ok":true}'
            : '{"ok":false,"error":"E2E_HELD"}';
        this.dispatchEvent(new MessageEvent('message', { data: `43${match[1]}[${answer}]` }));
      }, 0);
    }
  };
}

export interface SheetStep {
  /** Guzik albo pole, na którym coś zrobiono (i drugi krok, gdy otworzyło okno). */
  control: string;
  sent: [string, unknown][];
  /** Zmieniony kawałek karty: od którego wiersza, ile zniknęło, co stoi zamiast. */
  sheet: { at: number; gone: number; now: string[] } | null;
  /** Klucze magazynów, które guzik ruszył poza kartą. */
  stores: Record<string, unknown>;
}

export interface SheetSweep {
  base: string[];
  steps: SheetStep[];
}

export async function sweepSheet(options: {
  characterId: string;
  tab: string | null;
  /** Bez guzików samych Umiejętności — wystarczy je przejść na jednej karcie. */
  skipSkills: boolean;
  /** Formularze: pola (nazwa → wartość) po kolei, na końcu napis guzika. */
  forms: { open?: string; fields: [string, string][]; send: string }[];
  /** Co która kontrolka idzie w tym oknie: numer kawałka i ile ich jest. */
  part: [number, number];
}): Promise<SheetSweep> {
  const scope = globalThis as any;
  const stores = scope.__vttE2E.stores as Record<
    string,
    { getState(): any; setState(state: any): void }
  >;
  const watched = ['attack', 'check', 'help', 'portrait', 'roll', 'exchange', 'notice'];
  const random = Math.random;
  // Mapa pod kartą rysuje się sześćdziesiąt razy na sekundę, a nikt na nią nie patrzy.
  const nextFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 400);
  // Nie klatki: te w oknie bez ekranu idą co 16 ms, a React kończy rysunek wcześniej.
  const frames = async (count = 2) => {
    for (let i = 0; i < count; i += 1) await new Promise((r) => setTimeout(r, 4));
  };
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const root = () => document.querySelector<HTMLElement>('.sheet-window')!;

  const dump = (): string[] => {
    const lines: string[] = [];
    const walk = (node: Node, depth: number): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent) lines.push(`${' '.repeat(depth)}${node.textContent}`);
        return;
      }
      if (!(node instanceof Element)) return;
      const attributes = Array.from(node.attributes)
        // Która z otwieranych kart stoi wyżej, zależy od kolejności przejścia.
        .map((entry) => `${entry.name}=${JSON.stringify(entry.value.replace(/z-index: \d+/, ''))}`)
        .sort();
      if (node instanceof HTMLInputElement) {
        attributes.push(`→ ${node.type === 'checkbox' ? node.checked : node.value}`);
      }
      if (node instanceof HTMLTextAreaElement) attributes.push(`→ ${node.value}`);
      if (node instanceof HTMLSelectElement) attributes.push(`→ ${node.selectedIndex}`);
      if (node.matches(':disabled')) attributes.push('off');
      lines.push(`${' '.repeat(depth)}<${node.tagName.toLowerCase()} ${attributes.join(' ')}>`);
      for (const child of Array.from(node.childNodes)) walk(child, depth + 1);
    };
    walk(root(), 0);
    return lines;
  };

  const CONTROLS = 'button, input, select, textarea';
  const SKIP =
    '.sheet-close, .sheet-tab, .sheet-download, [type="file"], [readonly]' +
    // Panele z własnych plików, po kilkadziesiąt guzików w każdym: awans i garaż.
    ', .cp-advance *, .vehicle-section *' +
    (options.skipSkills ? ', .sheet-skills *' : '');
  const controls = (): HTMLElement[] =>
    Array.from(root().querySelectorAll<HTMLElement>(CONTROLS)).filter(
      (one) => !one.matches(SKIP) && !one.matches(':disabled'),
    );
  const nameOf = (one: HTMLElement): string =>
    [
      one.tagName.toLowerCase(),
      one.getAttribute('aria-label') ?? '',
      one.tagName === 'BUTTON' ? (one.textContent ?? '').trim().slice(0, 40) : '',
      (one.getAttribute('title') ?? '').slice(0, 40),
    ].join('|');

  /** Warianty jednej kontrolki: klik, klik z Shiftem, pierwsza i ostatnia opcja listy. */
  const variants = (one: HTMLElement): string[] => {
    if (one instanceof HTMLSelectElement) {
      const free = Array.from(one.options).filter((o, i) => !o.disabled && i !== one.selectedIndex);
      if (free.length === 0) return [];
      return [...new Set([String(free[0]!.index), String(free.at(-1)!.index)])];
    }
    if (one.matches('.cp-skill-roll, .cp-skill-base, .cp-stat-abbr, .weapon-actions button')) {
      return ['click', 'shift'];
    }
    return ['do'];
  };

  const setValue = (one: HTMLElement, value: string, event: string) => {
    const proto = Object.getPrototypeOf(one) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(one, value);
    one.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const act = (one: HTMLElement, variant: string): void => {
    if (one instanceof HTMLSelectElement) {
      setValue(one, one.options[Number(variant)]!.value, 'change');
    } else if (one instanceof HTMLTextAreaElement) {
      setValue(one, `${one.value}x`, 'input');
    } else if (one instanceof HTMLInputElement && one.type !== 'checkbox') {
      if (one.type !== 'number') setValue(one, `${one.value}x`, 'input');
      else {
        const now = Number(one.value);
        const min = one.min === '' ? -Infinity : Number(one.min);
        setValue(one, String(now - 1 >= min ? now - 1 : now + 1), 'input');
      }
    } else if (one.matches('.cp-step-arrow')) {
      one.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      one.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    } else {
      one.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: variant === 'shift' }),
      );
    }
  };

  const plain = (value: unknown): unknown =>
    JSON.parse(
      JSON.stringify(value ?? null, (_key, item: unknown) =>
        item instanceof Map || item instanceof Set ? Array.from(item as Iterable<unknown>) : item,
      ),
    );
  const before = new Map(watched.map((name) => [name, { ...stores[name]!.getState() }]));

  const settle = async () => {
    for (let i = 0; i < 60; i += 1) {
      await frames(1);
      const pending = stores.character!.getState().pendingSaves[options.characterId] ?? 0;
      if (!pending) return;
    }
  };
  const reset = () => {
    for (const [name, state] of before) stores[name]!.setState(state);
    stores.character!.setState({ saveErrors: {}, saveStates: {} });
    scope.__held.log.length = 0;
  };
  const open = async () => {
    const sheets = stores.character!;
    for (const id of sheets.getState().openSheets) sheets.getState().closeSheet(id);
    await settle();
    reset();
    sheets.getState().openSheet(options.characterId);
    await frames();
    if (options.tab) {
      const tab = Array.from(root().querySelectorAll<HTMLElement>('.sheet-tab')).find(
        (one) => one.textContent === options.tab,
      )!;
      tab.click();
      await frames();
    }
  };
  /** Odpowiedź serwera na pobranie i na odmowę, a potem dwie klatki na rysunek. */
  const answered = async () => {
    await pause(15);
    for (let i = 0; i < 100 && scope.__held.reading.size > 0; i += 1) await pause(10);
    await frames();
  };
  const run = async (one: HTMLElement, variant: string) => {
    Math.random = () => 0.5;
    try {
      act(one, variant);
      await answered();
    } finally {
      Math.random = random;
    }
  };

  scope.__held.on = true;
  await open();
  await pause(400);
  await open();
  await pause(300);
  const base = dump();

  const diff = (now: string[]): SheetStep['sheet'] => {
    let head = 0;
    while (head < now.length && head < base.length && now[head] === base[head]) head += 1;
    if (head === now.length && head === base.length) return null;
    let tail = 0;
    while (
      tail < now.length - head &&
      tail < base.length - head &&
      now[now.length - 1 - tail] === base[base.length - 1 - tail]
    ) {
      tail += 1;
    }
    return {
      at: head,
      gone: base.length - head - tail,
      now: now.slice(head, now.length - tail),
    };
  };
  /** Karta po poprzednim kroku wróciła do `base` co do znaku — nie ma po co jej otwierać. */
  let clean = false;
  const ready = async () => {
    if (!clean) await open();
  };
  const record = async (control: string): Promise<SheetStep> => {
    const sheet = diff(dump());
    const changed: Record<string, unknown> = {};
    for (const [name, state] of before) {
      const now = stores[name]!.getState() as Record<string, unknown>;
      for (const key of Object.keys(now)) {
        if (typeof now[key] === 'function' || now[key] === state[key]) continue;
        // Pula portretów dochodzi po HTTP, kiedy chce — to pamięć podręczna, nie skutek guzika.
        if (name === 'portrait' && key !== 'cropping') continue;
        changed[`${name}.${key}`] = plain(now[key]);
      }
    }
    changed.karty = plain(stores.character!.getState().openSheets);
    // Klik w otwartą zakładkę wysyła zapis, który czekał na koniec pisania; karta
    // bez zakładek robi to przy zamknięciu.
    const tab = root()?.querySelector<HTMLElement>('.sheet-tab--active');
    if (tab) tab.click();
    else stores.character!.getState().closeSheet(options.characterId);
    await settle();
    const sent = plain(scope.__held.log) as [string, unknown][];
    reset();
    await frames();
    const sheets = stores.character!.getState().openSheets as string[];
    clean = sheets.length === 1 && root() !== null && diff(dump()) === null;
    return { control, sent, sheet, stores: changed };
  };

  const steps: SheetStep[] = [];
  const list = controls().map((one) => ({ name: nameOf(one), variants: variants(one) }));
  for (let i = options.part[0]; i < list.length; i += options.part[1]) {
    for (const variant of list[i]!.variants) {
      await ready();
      const seen = new Set(controls());
      const one = controls()[i];
      const label = `${i} ${list[i]!.name} ${variant}`;
      if (!one || nameOf(one) !== list[i]!.name) {
        steps.push({ control: `${label} — ZNIKŁ`, sent: [], sheet: null, stores: {} });
        continue;
      }
      await run(one, variant);
      // Co guzik dołożył na kartę: pytanie, wybór z katalogu, formularz.
      const fresh = () => controls().filter((it) => !seen.has(it));
      const opened = scope.__held.log.length === 0 ? fresh().map(nameOf) : [];
      steps.push(await record(label));
      const inner = opened.length > 8 ? [0, 1, 2, 3, 4, -3, -2, -1] : opened.map((_, n) => n);
      for (const n of inner) {
        const name = opened.at(n)!;
        await ready();
        seen.clear();
        for (const it of controls()) seen.add(it);
        const again = controls()[i];
        if (!again) continue;
        await run(again, variant);
        const next = fresh().at(n);
        if (!next || nameOf(next) !== name) continue;
        await run(next, variants(next)[0] ?? 'do');
        steps.push(await record(`${label} → ${n} ${name}`));
      }
    }
  }
  const button = (text: string) =>
    controls().find((one) => one.tagName === 'BUTTON' && one.textContent?.trim() === text);
  for (const form of options.part[0] === 0 ? options.forms : []) {
    await open();
    if (form.open) await run(button(form.open)!, 'do');
    for (const [label, value] of form.fields) {
      const field = root().querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
      if (field instanceof HTMLSelectElement) act(field, value);
      else setValue(field, value, 'input');
      await frames();
    }
    const send = button(form.send);
    if (send) await run(send, 'do');
    steps.push(await record(`formularz ${form.send} ${JSON.stringify(form.fields)}`));
  }
  for (const id of stores.character!.getState().openSheets) {
    stores.character!.getState().closeSheet(id);
  }
  for (const [name, state] of before) stores[name]!.setState(state);
  scope.__held.on = false;
  window.requestAnimationFrame = nextFrame;
  return { base, steps };
}
