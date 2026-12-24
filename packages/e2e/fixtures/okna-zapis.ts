/* eslint-disable @typescript-eslint/no-explicit-any -- magazyny klienta czytane w przeglądarce, bez typów aplikacji */

/**
 * Przejście po oknach etapu 92o: kreator postaci, okno Medyka, lewa belka
 * i kubek — **w przeglądarce**. Sytuację (szkic, ofertę, turę, ładunek kubka)
 * wkłada się wprost do magazynów, zdarzenia zatrzymuje `holdSocket`
 * (`karta-zapis.ts`), a każdy krok startuje z okna otwartego od nowa.
 */

/** Zmiana magazynów: obiekty się scalają, tablice i liczby podmieniają, `{ __set }` podmienia obiekt. */
export type StorePatch = Record<string, Record<string, unknown>>;

export type WindowAction =
  /** Klik w pierwszy guzik okna z takim napisem albo etykietą. */
  | { click: string }
  /** Wpisanie tekstu w pole o tej etykiecie albo zachęcie; `leave` — z wyjściem z pola. */
  | { type: string; text: string; leave?: boolean }
  | { stores: StorePatch }
  | { answers: Record<string, unknown> }
  | { wait: number };

export interface WindowSituation {
  name: string;
  window: 'kreator' | 'medyk' | 'belka';
  stores?: StorePatch;
  /** Odpowiedzi serwera na zatrzymane zdarzenia; bez wpisu — odmowa. */
  answers?: Record<string, unknown>;
  /** Kroki zaraz po otwarciu; zapisuje się okno po każdym. */
  script?: WindowAction[];
  /** Każdy guzik i pole; `deep` — także to, co po nim doszło. */
  controls?: boolean | 'deep';
  /** Ta sytuacja zamyka okno; w każdej innej brak okna to błąd zapisu. */
  closed?: boolean;
  /** Czego nie ruszać (selektor CSS). */
  skip?: string;
}

export type WindowRecord = Record<string, unknown>;

export async function sweepWindow(options: {
  situation: WindowSituation;
  part: [number, number];
}): Promise<WindowRecord> {
  const scope = globalThis as any;
  const stores = scope.__vttE2E.stores as Record<
    string,
    { getState(): any; setState(state: any): void }
  >;
  const { situation, part } = options;
  const record: WindowRecord = {};
  const touched = [
    ...['creation', 'chromeClinic', 'hud', 'selection', 'roll', 'notice', 'compendium', 'help'],
    ...['character', 'token', 'combat', 'target', 'netRun', 'scene', 'auth', 'gameTime', 'chat'],
    ...['portrait', 'bot', 'attack', 'exchange'],
  ];
  /** Z czego zapisuje się skutek kroku: magazyn → klucze (puste — wszystkie). */
  const watched: Record<string, string[]> = {
    creation: [],
    chromeClinic: [],
    hud: [],
    selection: [],
    roll: [],
    notice: [],
    help: [],
    exchange: [],
    attack: [],
    bot: ['openEditors'],
    compendium: ['selectedId', 'query', 'category', 'revealNonce'],
    character: ['openSheets'],
    portrait: ['cropping'],
  };

  const later = window.setTimeout;
  // Dymek belki czeka 450 ms na kursor, a zapis karty 600 ms na koniec pisania.
  (window as any).setTimeout = (run: any, ms?: number, ...rest: any[]) =>
    later(run, ms === 450 || ms === 600 ? 0 : ms, ...rest);
  const nextFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = (draw) => later(() => draw(performance.now()), 400);
  const random = Math.random;
  const pause = (ms: number) => new Promise((r) => later(r, ms));
  const scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element, how) {
    scrollIntoView.call(this, typeof how === 'object' ? { ...how, behavior: 'instant' } : how);
  };
  // Wskaźnik z automatu nie istnieje, więc nie ma czego przechwycić.
  Element.prototype.setPointerCapture = () => undefined;

  const ROOTS = {
    kreator: '.creator-window',
    medyk: '.chrome-clinic-window',
    belka: '.hud-rail',
  } as const;
  const root = () => document.querySelector<HTMLElement>(ROOTS[situation.window]);

  const dump = (): string[] => {
    const lines: string[] = [];
    const walk = (node: Node, depth: number): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        // Sąsiednie teksty to jeden wiersz: czy JSX skleja je sam, czy React, nie widać.
        if (!node.textContent || node.previousSibling?.nodeType === Node.TEXT_NODE) return;
        let text = '';
        for (let one: Node | null = node; one?.nodeType === Node.TEXT_NODE; one = one.nextSibling)
          text += one.textContent;
        lines.push(`${' '.repeat(depth)}${text}`);
        return;
      }
      if (!(node instanceof Element)) return;
      const attributes = Array.from(node.attributes)
        .map(
          (entry) =>
            `${entry.name}=${JSON.stringify(
              // `useId` daje inny numer przy każdym otwarciu tego samego okna.
              entry.value.replace(/z-index: 4\d\d/, '').replace(/_r_\w+_|«r\w+»|:r\w+:/g, 'react'),
            )}`,
        )
        .sort();
      if (node instanceof HTMLInputElement) {
        const checks = node.type === 'checkbox' || node.type === 'radio';
        attributes.push(`→ ${checks ? node.checked : node.value}`);
      }
      if (node instanceof HTMLSelectElement) attributes.push(`→ ${node.selectedIndex}`);
      if (node.matches(':disabled')) attributes.push('off');
      if (node === document.activeElement) attributes.push('fokus');
      lines.push(`${' '.repeat(depth)}<${node.tagName.toLowerCase()} ${attributes.join(' ')}>`);
      for (const child of Array.from(node.childNodes)) walk(child, depth + 1);
    };
    const top = root();
    if (!top) return ['— okna nie ma —'];
    walk(top, 0);
    return lines;
  };
  const diff = (was: string[], now: string[]) => {
    let head = 0;
    while (head < now.length && head < was.length && now[head] === was[head]) head += 1;
    if (head === now.length && head === was.length) return null;
    let tail = 0;
    while (
      tail < now.length - head &&
      tail < was.length - head &&
      now[now.length - 1 - tail] === was[was.length - 1 - tail]
    ) {
      tail += 1;
    }
    return { at: head, gone: was.length - head - tail, now: now.slice(head, now.length - tail) };
  };

  // --- Magazyny ---
  // Powiadomienia poprzedniej sytuacji zależą od tego, które okno co dostało.
  stores.notice!.setState({ notices: [] });
  const untouched = new Map(touched.map((name) => [name, { ...stores[name]!.getState() }]));
  const isPlain = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype;
  const merged = (was: unknown, patch: unknown): unknown => {
    if (!isPlain(patch)) return patch;
    if ('__set' in patch) return patch.__set;
    const out: Record<string, unknown> = isPlain(was) ? { ...was } : {};
    for (const [key, value] of Object.entries(patch)) out[key] = merged(out[key], value);
    return out;
  };
  const apply = (patch: StorePatch) => {
    for (const [name, fields] of Object.entries(patch)) {
      const state = stores[name]!.getState();
      const next: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(fields)) next[key] = merged(state[key], value);
      stores[name]!.setState(next);
    }
  };
  let before = new Map<string, Record<string, unknown>>();
  const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null));
  const changes = (): Record<string, unknown> => {
    const changed: Record<string, unknown> = {};
    for (const [name, keys] of Object.entries(watched)) {
      const now = stores[name]!.getState() as Record<string, unknown>;
      const was = before.get(name)!;
      for (const key of keys.length ? keys : Object.keys(now)) {
        if (typeof now[key] === 'function' || now[key] === was[key]) continue;
        const value = plain(now[key]);
        if (JSON.stringify(value) === JSON.stringify(plain(was[key]))) continue;
        changed[`${name}.${key}`] = value;
      }
    }
    return changed;
  };
  // Okno jest gotowe, gdy doszły wszystkie odpowiedzi, a DOM stoi: stałe
  // milisekundy pod obciążeniem zapisywały okno w połowie rysowania.
  let mutations = 0;
  let lastChange = '';
  const watcher = new MutationObserver(([first]) => {
    mutations += 1;
    const { target, type, attributeName } = first!;
    lastChange = `${type} ${attributeName ?? ''} ${(target as Element).className ?? target.textContent}`;
  });
  watcher.observe(document.getElementById('root')!, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  const fetches = { now: 0 };
  const realFetch = window.fetch;
  window.fetch = async (...rest) => {
    // Tekstury i modele kości lecą obok i okna nie zmieniają.
    if (!String(rest[0]).includes('/api/')) return realFetch(...rest);
    fetches.now += 1;
    try {
      return await realFetch(...rest);
    } finally {
      // Treść odpowiedzi klient czyta już po tej obietnicy.
      later(() => (fetches.now -= 1), 10);
    }
  };
  /** Kolejka zadań Reacta: to samo `MessageChannel`, więc nasza wiadomość idzie po jego. */
  const afterReact = () =>
    new Promise<void>((done) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => done();
      channel.port2.postMessage(0);
    });
  const settle = async () => {
    const { __held: held } = scope;
    let still = 0;
    let waits = false;
    // Zapytanie do serwera bywa wolne; DOM, który sam się rusza, nie ustanie nigdy.
    let restless = 0;
    for (let i = 0; i < 1_500 && restless < 120 && still < 2; i += 1) {
      const seen = mutations;
      await pause(3);
      await afterReact();
      waits = held.reading.size > 0 || held.answering > 0 || fetches.now > 0;
      still = !waits && seen === mutations ? still + 1 : 0;
      if (!waits && still === 0) restless += 1;
    }
    if (still < 2) {
      const why = [held.reading.size, held.answering, fetches.now, lastChange].join(', ');
      record[`BRAK ${situation.name}: nie ustało (${why})`] = [];
    }
  };

  // --- Kontrolki ---
  const nameOf = (one: Element): string =>
    [
      one.tagName.toLowerCase(),
      one.getAttribute('aria-label') ?? one.getAttribute('placeholder') ?? '',
      one.tagName === 'BUTTON' ? (one.textContent ?? '').trim().slice(0, 40) : '',
      one.tagName === 'BUTTON' ? '' : (one.closest('label')?.textContent ?? '').trim().slice(0, 30),
    ].join('|');
  /** `all` — także te, których skrypt guzików nie rusza (`skip`). */
  const controls = (all = false): HTMLElement[] =>
    Array.from(
      root()?.querySelectorAll<HTMLElement>('button, input, select, [role="spinbutton"]') ?? [],
    ).filter(
      (one) =>
        !one.matches(':disabled') && (all || !(situation.skip && one.matches(situation.skip))),
    );
  const variantsOf = (one: HTMLElement): string[] => {
    if (one instanceof HTMLSelectElement) {
      const free = Array.from(one.options).filter((o) => !o.disabled && !o.selected);
      return [...new Set([free[0], free[Math.floor(free.length / 2)], free.at(-1)])]
        .filter((option) => option !== undefined)
        .map((option) => String(option.index));
    }
    if (one.getAttribute('role') === 'spinbutton') return ['ArrowUp', 'ArrowDown', '+', '-', 'x'];
    if (one instanceof HTMLInputElement) {
      if (one.type === 'file') return ['plik'];
      return one.type === 'text' || one.type === 'search' ? ['wpis', 'Escape', 'Enter'] : ['do'];
    }
    if (one.dataset.deviceVerb?.startsWith('turn')) return ['trzymanie', 'klawisz'];
    return ['do'];
  };
  const setValue = (one: HTMLElement, value: string, event: string) => {
    const proto = Object.getPrototypeOf(one) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(one, value);
    one.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const key = (one: HTMLElement, name: string, type = 'keydown') =>
    one.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }));
  const act = async (one: HTMLElement, variant: string) => {
    if (one instanceof HTMLSelectElement) {
      const option = one.options[Number(variant)];
      if (option) setValue(one, option.value, 'change');
      else missed(`${nameOf(one)} opcja ${variant}`);
    } else if (one.getAttribute('role') === 'spinbutton') {
      key(one, variant);
    } else if (variant === 'plik') {
      const files = new DataTransfer();
      files.items.add(new File(['x'], 'lista.txt', { type: 'text/plain' }));
      (one as HTMLInputElement).files = files.files;
      one.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (one instanceof HTMLInputElement && !['checkbox', 'radio'].includes(one.type)) {
      one.focus();
      setValue(one, `${one.value}x`, 'input');
      await pause(1);
      if (variant === 'wpis') one.blur();
      else key(one, variant);
    } else if (variant === 'trzymanie') {
      one.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      await pause(5);
      one.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
    } else if (variant === 'klawisz') {
      key(one, 'Enter');
      await pause(5);
      key(one, 'Enter', 'keyup');
    } else {
      one.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
  };
  const run = async (one: HTMLElement, variant: string) => {
    Math.random = () => 0.5;
    try {
      await act(one, variant);
      await settle();
    } finally {
      Math.random = random;
    }
  };

  /** Krok, którego nie było na czym zrobić — test na nim czerwienieje. */
  const missed = (what: string) => {
    record[`BRAK ${situation.name}: ${what}`] = controls().map(nameOf);
  };

  // --- Otwarcie od nowa ---
  const perform = async (action: WindowAction) => {
    if ('stores' in action) apply(action.stores);
    else if ('answers' in action) {
      scope.__held.answers = { ...scope.__held.answers, ...action.answers };
    } else if ('wait' in action) await pause(action.wait);
    else if ('type' in action) {
      const field = controls(true).find((one) => nameOf(one).includes(action.type));
      if (!field) return missed(action.type);
      field.focus();
      setValue(field, action.text, 'input');
      if (action.leave) field.blur();
    } else {
      const button = controls(true).find((one) => nameOf(one).includes(action.click));
      if (!button) return missed(action.click);
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
    await settle();
  };
  const mount = async (log = false) => {
    if (situation.window === 'kreator') {
      // Zmiany odłożone za odmówionym zapisem leżą w module, nie w magazynie —
      // wypłynęłyby przy „Utwórz postać” w zupełnie innej sytuacji.
      scope.__held.answers = {};
      await stores.creation!.getState().reload();
    }
    scope.__held.answers = situation.answers ?? {};
    (document.activeElement as HTMLElement | null)?.blur?.();
    for (const [name, state] of untouched) stores[name]!.setState(state);
    stores.creation!.setState({ open: false });
    stores.chromeClinic!.setState({ surgeonTokenId: null });
    stores.selection!.setState({ tokenId: null, focusTokenId: null, dismissed: true });
    stores.hud!.setState({ activeWeapon: null, jump: null, form: null, collapsed: false });
    await pause(1);
    apply(situation.stores ?? {});
    await settle();
    // Wyjątek w rysowaniu zdejmuje całe drzewo Reacta — reszta zapisów byłaby pusta.
    if (!document.getElementById('root')?.childElementCount)
      throw new Error(`Aplikacja padła przy: ${situation.window} ${situation.name}`);
    // Punkt odniesienia skutków: magazyny po otwarciu, z tym, co okno samo wzięło do ręki.
    let was = dump();
    if (log) {
      record[situation.name] = was;
      if (!root() !== Boolean(situation.closed)) missed('okno');
    }
    for (const [index, action] of (situation.script ?? []).entries()) {
      before = new Map(touched.map((name) => [name, { ...stores[name]!.getState() }]));
      scope.__held.log.length = 0;
      await perform(action);
      if (!log) continue;
      const now = dump();
      record[`${situation.name} · ${index} ${JSON.stringify(action).slice(0, 80)}`] = {
        sent: plain(scope.__held.log),
        okno: diff(was, now),
        stores: changes(),
      };
      was = now;
    }
    before = new Map(touched.map((name) => [name, { ...stores[name]!.getState() }]));
    scope.__held.log.length = 0;
  };
  /** Otwarcie, po którym okno stoi dokładnie tak, jak za pierwszym razem. */
  const remount = async (base: string[], what: string) => {
    await mount();
    for (let i = 0; i < 40; i += 1) {
      if (!diff(base, dump())) return;
      await pause(10);
    }
    missed(`${what}: inny start`);
  };
  const step = (base: string[]) => ({
    sent: plain(scope.__held.log),
    okno: diff(base, dump()),
    stores: changes(),
  });

  /** Dymki belki: po najechaniu na każdy guzik. */
  const tips = async (): Promise<Record<string, string>> => {
    const said: Record<string, string> = {};
    // Otwarty formularz wjeżdża w widok klatkę później, a przewinięcie zamyka dymek.
    if (situation.script) await pause(500);
    const over = (one: Element, type: string) =>
      one.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse' }));
    for (const [index, one] of Array.from(root()?.querySelectorAll('button') ?? []).entries()) {
      over(one, 'pointerover');
      const shown = () => document.querySelector('.hud-tip');
      for (let i = 0; i < 25 && !shown(); i += 1) await pause(4);
      const tip = shown();
      if (tip) {
        said[`${index} ${nameOf(one)}`] = Array.from(tip.querySelectorAll('*'))
          .map((part_) => `${part_.className}: ${part_.textContent}`)
          .join(' | ');
      }
      over(one, 'pointerout');
      for (let i = 0; i < 25 && shown(); i += 1) await pause(4);
    }
    return said;
  };

  scope.__held.on = true;
  await mount(part[0] === 0);
  if (situation.window === 'belka' && part[0] === 0) {
    record[`${situation.name} · dymki`] = await tips();
    await mount();
  }
  if (situation.controls) {
    const base = dump();
    const list = controls().map((one) => ({ name: nameOf(one), variants: variantsOf(one) }));
    const steps = list.flatMap((one, at) =>
      one.variants.map((variant) => ({ ...one, at, variant })),
    );
    for (const [number, { at, name, variant }] of steps.entries()) {
      if (number % part[1] !== part[0]) continue;
      await remount(base, `${at} ${name} ${variant}`);
      const seen = controls().map(nameOf);
      const label = `${situation.name} → ${at} ${name} ${variant}`;
      const target = controls()[at];
      if (!target || nameOf(target) !== name) {
        record[label] = 'ZNIKŁ';
        continue;
      }
      await run(target, variant);
      record[label] = step(base);
      if (situation.controls !== 'deep') continue;
      const next = controls().map((one) => ({ name: nameOf(one), variants: variantsOf(one) }));
      const counts = new Map<string, number>();
      for (const one of seen) counts.set(one, (counts.get(one) ?? 0) + 1);
      for (const [n, one] of next.entries()) {
        const left = counts.get(one.name) ?? 0;
        counts.set(one.name, left - 1);
        if (left > 0) continue;
        for (const second of one.variants) {
          await remount(base, `${at} ${name} ${variant} drugi raz`);
          const again = controls()[at];
          if (!again || nameOf(again) !== name) {
            missed(`${name} drugi raz`);
            break;
          }
          await run(again, variant);
          const fresh = controls()[n];
          if (!fresh || nameOf(fresh) !== one.name) continue;
          await run(fresh, second);
          record[`${label} → ${n} ${one.name} ${second}`] = step(base);
        }
      }
    }
  }

  watcher.disconnect();
  Element.prototype.scrollIntoView = scrollIntoView;
  window.fetch = realFetch;
  scope.__held.on = false;
  scope.__held.answers = {};
  (document.activeElement as HTMLElement | null)?.blur?.();
  for (const [name, state] of untouched) stores[name]!.setState(state);
  await pause(5);
  window.requestAnimationFrame = nextFrame;
  (window as any).setTimeout = later;
  return record;
}

/** Ładunek kubka: magazyny, w których stoi, i to, co z nim zrobić. */
export interface CupSituation {
  name: string;
  stores?: StorePatch;
  /** Rzut z własnym zdarzeniem — `fire` jest funkcją, więc dokłada go strona. */
  direct?: Record<string, unknown>;
}

/** Kubek: wygląd, dźwięk, rzut, `Esc`, menu i przestawianie — dla każdego ładunku. */
export async function sweepCup(situations: CupSituation[]): Promise<WindowRecord> {
  const scope = globalThis as any;
  const stores = scope.__vttE2E.stores as Record<
    string,
    { getState(): any; setState(state: any): void }
  >;
  const record: WindowRecord = {};
  const touched = [
    'roll',
    'chat',
    'character',
    'token',
    'combat',
    'creation',
    'settings',
    'notice',
  ];
  const untouched = new Map(touched.map((name) => [name, { ...stores[name]!.getState() }]));
  const pause = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
  const random = Math.random;
  const nextFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = (draw) =>
    window.setTimeout(() => draw(performance.now()), 200) as unknown as number;
  const clock = performance.now.bind(performance);
  let frozen: number | null = null;
  performance.now = () => frozen ?? clock();
  const sounds: string[] = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...rest: any[]) {
    sounds.push(`dzwonek ${this.buffer?.duration.toFixed(2)}`);
    return (start as any).apply(this, rest);
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    sounds.push(`grzechot ${this.src.split('/').at(-1)} ${this.volume.toFixed(3)}`);
    return Promise.resolve();
  };

  const cup = () => document.querySelector<HTMLElement>('.dice-cup');
  const menu = () => document.querySelector<HTMLElement>('.dice-cup-menu');
  const html = (one: HTMLElement | null) =>
    one
      ? one.outerHTML
          .replace(/<svg.*?<\/svg>/s, '<svg/>')
          // Drgania gasną z zegarem, więc liczba zależy od chwili odczytu.
          .replace(/ ?--rattle: [\w.]+;/, '')
          .replace(/style=" /, 'style="')
          .replace(/ style=""/, '')
      : null;
  const isPlain = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype;
  const merged = (was: unknown, patch: unknown): unknown => {
    if (!isPlain(patch)) return patch;
    if ('__set' in patch) return patch.__set;
    const out: Record<string, unknown> = isPlain(was) ? { ...was } : {};
    for (const [key, value] of Object.entries(patch)) out[key] = merged(out[key], value);
    return out;
  };
  const rollState = (): Record<string, unknown> => {
    const state = stores.roll!.getState() as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(state)) {
      if (typeof value === 'function') continue;
      out[key] = value instanceof Set ? Array.from(value as Iterable<unknown>) : value;
    }
    return JSON.parse(JSON.stringify(out)) as Record<string, unknown>;
  };
  let campaigns = 0;
  const load = async (situation: CupSituation) => {
    for (const [name, state] of untouched) stores[name]!.setState(state);
    await pause(1);
    // Nowa kampania zeruje pamięć dzwonka, więc każdy ładunek dzwoni od nowa.
    const chat = stores.chat!.getState();
    campaigns += 1;
    stores.chat!.setState({ campaign: { ...chat.campaign, id: `kampania-${campaigns}` } });
    for (const [name, fields] of Object.entries(situation.stores ?? {})) {
      const state = stores[name]!.getState();
      const next: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(fields)) next[key] = merged(state[key], value);
      stores[name]!.setState(next);
    }
    if (situation.direct) {
      stores.roll!.setState({
        direct: {
          ...situation.direct,
          fire: (gesture: unknown, luck: number) =>
            scope.__held.log.push(['fire', { gesture, luck }]),
        },
      });
    }
    scope.__held.log.length = 0;
    await pause(6);
  };
  const pointer = (target: EventTarget, type: string, x: number, y: number, button = 0) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, button, clientX: x, clientY: y }),
    );
  // Klawisz trafia w stronę, jak prawdziwy: skróty mapy czytają `target.closest`.
  const press = (name: string) =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
    );
  /** Potrząśnięcie z zegarem w ręku: ta sama droga i czas dają ten sam gest i entropię. */
  let current = '';
  const shake = async (stepPx: number, end: 'puść' | 'przerwij' | 'Escape', hold = 0) => {
    Math.random = () => 0.37;
    frozen = 1_000;
    pointer(cup()!, 'pointerdown', 300, 400);
    // Nasłuch ruchu i puszczenia React podpina dopiero po tym zdarzeniu: bez
    // przerwy co drugi rzut się nie odbywał, a kończył w następnej sytuacji.
    await pause(4);
    const held = stores.roll!.getState().cupHeld as boolean;
    for (let i = 1; i <= 14; i += 1) {
      frozen += 16;
      pointer(window, 'pointermove', 300 + stepPx * i, 400 - Math.round((stepPx * i) / 3));
    }
    await pause(4);
    const shaken = html(cup());
    frozen += hold;
    if (end === 'puść') pointer(window, 'pointerup', 300 + stepPx * 14, 400);
    else if (end === 'przerwij') pointer(window, 'pointercancel', 0, 0);
    else press('Escape');
    frozen = null;
    await pause(12);
    Math.random = random;
    if (!held || cup()?.classList.contains('dice-cup--shaking'))
      record[`BRAK ${current}: potrząśnięcie, ${end}`] = [];
    return { held, shaken };
  };
  /** Dźwięki jednego rodzaju; dzwonek gra dopiero po wczytaniu próbki. */
  const heard = (kind: 'dzwonek' | 'grzechot') =>
    sounds.splice(0).filter((one) => one.startsWith(kind));
  const quiet = async () => {
    for (let last = -1; last !== sounds.length;) {
      last = sounds.length;
      await pause(40);
    }
  };
  /** Bez doczytywania historii czatu — to panel obok, nie kubek. */
  const taken = () =>
    (JSON.parse(JSON.stringify(scope.__held.log)) as [string, unknown][]).filter(
      ([event]) => event !== 'chat:history',
    );

  scope.__held.on = true;
  scope.__held.answers = {};
  for (const situation of situations) {
    const say = (what: string, value: unknown) => {
      record[`${situation.name} · ${what}`] = value;
    };
    current = situation.name;
    await quiet();
    sounds.length = 0;
    await load(situation);
    await quiet();
    say('wygląd', { kubek: html(cup()), dzwonek: heard('dzwonek') });
    say('ładunek', rollState());
    if (!cup()) continue;

    // Rzut na „niby” rysuje kości — wystarczy raz.
    const speeds = [2, 9, 40] as const;
    for (const speed of speeds) {
      await load(situation);
      sounds.length = 0;
      const { held, shaken } = await shake(speed, 'puść');
      const thrown = { held, shaken, sent: taken(), po: rollState(), draft: '' as string };
      thrown.draft = stores.chat!.getState().draft as string;
      say(`rzut ${speed}`, { ...thrown, dźwięk: heard('grzechot'), kubek: html(cup()) });
    }
    await load(situation);
    await shake(9, 'puść', 400);
    say('rzut z postojem', taken());
    for (const end of ['przerwij', 'Escape'] as const) {
      await load(situation);
      const { shaken } = await shake(9, end);
      say(`potrząśnięcie, ${end}`, { shaken, sent: taken(), po: rollState(), kubek: html(cup()) });
    }
    await load(situation);
    press('Enter');
    press('Escape');
    await pause(6);
    say('Esc', { po: rollState(), kubek: html(cup()) });

    await load(situation);
    pointer(cup()!, 'pointerdown', 60, 800, 2);
    cup()!.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 500 }),
    );
    await pause(4);
    say('menu', html(menu()));
    const pips = () => Array.from(menu()?.querySelectorAll('.dice-cup-menu-luck-pip') ?? []);
    if (pips().length > 1) {
      (pips()[1] as HTMLElement).click();
      await pause(4);
      say('menu, Szczęście 2', { menu: html(menu()), kubek: html(cup()), po: rollState() });
      press('Escape');
      await pause(4);
      if (cup()) await shake(9, 'puść');
      say('rzut ze Szczęściem', { sent: taken(), po: rollState() });
    }
    // Otwarte menu zasłania kubek i zjada pierwszy `Esc` następnego ładunku.
    if (menu()) press('Escape');
    await pause(4);
  }

  // Przestawianie: menu odblokowuje, chwyt przesuwa, `Esc` wraca, menu odstawia do rogu.
  const first = situations[0]!;
  await load(first);
  const item = (text: string) =>
    Array.from(menu()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []).find((one) =>
      one.textContent!.includes(text),
    );
  const openMenu = async () => {
    cup()!.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 500 }),
    );
    await pause(4);
  };
  const say = (what: string, value: unknown) => {
    record[`przestawianie · ${what}`] = value;
  };
  await openMenu();
  item('Odblokuj')!.click();
  await pause(4);
  say('odblokowany', html(cup()));
  const drag = async (toX: number, toY: number, end: 'puść' | 'Escape') => {
    const box = cup()!.getBoundingClientRect();
    pointer(cup()!, 'pointerdown', box.left + 20, box.top + 20);
    await pause(4);
    pointer(window, 'pointermove', box.left + 21, box.top + 21);
    await pause(2);
    const still = html(cup());
    pointer(window, 'pointermove', toX, toY);
    await pause(2);
    const moving = { html: html(cup()), held: stores.roll!.getState().cupHeld as boolean };
    if (end === 'puść') pointer(window, 'pointerup', toX, toY);
    else press('Escape');
    await pause(4);
    return { still, moving, po: html(cup()), sent: taken(), ładunek: rollState() };
  };
  say('w lewo, Esc', await drag(400, 300, 'Escape'));
  say('w lewo', await drag(400, 300, 'puść'));
  say('w prawo', await drag(1300, 300, 'puść'));
  say('za ekran', await drag(5000, 5000, 'puść'));
  await openMenu();
  say('menu przestawionego', html(menu()));
  item('Zablokuj')!.click();
  await pause(4);
  say('zablokowany w prawym rogu', html(cup()));
  await openMenu();
  item('Wróć')!.click();
  await pause(4);
  say('w rogu', html(cup()));
  // Sesja zamknięta przy otwartym menu.
  await openMenu();
  stores.chat!.setState({ synced: false });
  await pause(4);
  say('bez połączenia', { kubek: html(cup()), menu: html(menu()) });
  stores.chat!.setState({ synced: true });
  await pause(4);
  say('po powrocie', { kubek: html(cup()), menu: html(menu()) });

  scope.__held.on = false;
  for (const [name, state] of untouched) stores[name]!.setState(state);
  window.requestAnimationFrame = nextFrame;
  performance.now = clock;
  AudioBufferSourceNode.prototype.start = start;
  HTMLMediaElement.prototype.play = play;
  return record;
}
