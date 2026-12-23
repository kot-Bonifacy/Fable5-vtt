/* eslint-disable @typescript-eslint/no-explicit-any -- magazyny klienta czytane w przeglądarce, bez typów aplikacji */

/**
 * Przejście po Kompendium (etap 92n) — **w przeglądarce**, bo wpisów jest
 * czterysta, a sytuacji kilkanaście. Stan (kto kupuje, za ile, czy trwa walka)
 * wkłada się wprost do magazynów, a zdarzenia zmieniające grę zatrzymuje
 * `holdSocket` (`karta-zapis.ts`), więc każdy krok startuje z tego samego
 * miejsca.
 */

export interface CompendiumStep {
  sent: [string, unknown][];
  /** Zmieniony kawałek panelu: od którego wiersza, ile zniknęło, co stoi zamiast. */
  panel: { at: number; gone: number; now: string[] } | null;
  /** Komunikaty nad mapą i to, co przycisk ruszył w magazynach. */
  stores: Record<string, unknown>;
}

export type CompendiumRecord = Record<string, unknown>;

export interface CompendiumSituation {
  name: string;
  /** Pola `compendiumStore` na czas sytuacji. */
  compendium?: Record<string, unknown>;
  /** Pola kart: id postaci → kawałek `data`. */
  sheets?: Record<string, Record<string, unknown>>;
  /** Do plecaka: każdy wszczep z katalogu, co drugi z opłaconym montażem. */
  chromeInPack?: string;
  /** Walka, która trwa na serwerze; inaczej magazyn jej nie widzi. */
  combat?: boolean;
  /** Serwer zgadza się na wszystko; inaczej odmawia. */
  agrees?: boolean;
  /** Rzadkie stany wpisów: dane niepełne, inteligentny nabój bez wymagań, auto w garażu. */
  odd?: boolean;
  /** Każdy wpis; inaczej po jednym na kształt (kategoria i zestaw pól). */
  every?: boolean;
  /** Grubszy dobór: kategoria, montaż, kończyna, podstawa — bez zestawu pól. */
  coarse?: boolean;
  /** Tylko wpisy tej kategorii. */
  only?: string;
  /**
   * Przyciski i pola, nie tylko sama karta: po jednym kroku albo (`deep`)
   * z drugim — po wyborze postaci, kalibru, chirurga.
   */
  controls?: boolean | 'deep';
}

export async function sweepCompendium(options: {
  situation: CompendiumSituation;
  part: [number, number];
  /** Karty wpisów, lista z filtrami albo edytor MG. */
  what: 'karty' | 'listy' | 'edytor';
}): Promise<CompendiumRecord> {
  const scope = globalThis as any;
  const stores = scope.__vttE2E.stores as Record<
    string,
    { getState(): any; setState(state: any): void }
  >;
  const compendium = stores.compendium!;
  const watched = ['compendium', 'help', 'notice', 'character'];
  const record: CompendiumRecord = {};
  const { situation, part, what } = options;

  // Zapis karty czeka 600 ms na koniec pisania — tu nikt nie pisze.
  const later = window.setTimeout;
  (window as any).setTimeout = (run: any, ms?: number, ...rest: any[]) =>
    later(run, ms === 600 ? 0 : ms, ...rest);
  const nextFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = (draw) => later(() => draw(performance.now()), 400);
  const random = Math.random;
  const pause = (ms: number) => new Promise((r) => later(r, ms));

  const panel = () => document.querySelector<HTMLElement>('.compendium-panel')!;
  if (!panel()) {
    const tab = Array.from(document.querySelectorAll<HTMLElement>('.side-tab')).find(
      (one) => one.textContent === 'Kompendium',
    )!;
    tab.click();
    await pause(100);
  }

  const dump = (root: Element): string[] => {
    const lines: string[] = [];
    const walk = (node: Node, depth: number): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent) lines.push(`${' '.repeat(depth)}${node.textContent}`);
        return;
      }
      if (!(node instanceof Element)) return;
      const attributes = Array.from(node.attributes)
        .map((entry) => `${entry.name}=${JSON.stringify(entry.value)}`)
        .sort();
      if (node instanceof HTMLInputElement) {
        attributes.push(`→ ${node.type === 'checkbox' ? node.checked : node.value}`);
      }
      if (node instanceof HTMLTextAreaElement) attributes.push(`→ ${node.value}`);
      if (node instanceof HTMLSelectElement) {
        const picked = Array.from(node.selectedOptions).map((option) => option.index);
        attributes.push(`→ ${picked.join(',')}`);
      }
      if (node.matches(':disabled')) attributes.push('off');
      lines.push(`${' '.repeat(depth)}<${node.tagName.toLowerCase()} ${attributes.join(' ')}>`);
      for (const child of Array.from(node.childNodes)) walk(child, depth + 1);
    };
    walk(root, 0);
    return lines;
  };
  const diff = (was: string[], now: string[]): CompendiumStep['panel'] => {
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

  // --- Sytuacja: magazyny ustawione raz, `before` to punkt powrotu. ---
  const untouched = new Map(
    [...watched, 'combat', 'vehicle'].map((name) => [name, { ...stores[name]!.getState() }]),
  );
  const catalog = compendium
    .getState()
    .order.map((id: string) => compendium.getState().entries[id]);
  const characters = { ...stores.character!.getState().characters };
  for (const [id, data] of Object.entries(situation.sheets ?? {})) {
    if (!characters[id]) continue;
    characters[id] = { ...characters[id], data: { ...characters[id].data, ...data } };
  }
  if (situation.chromeInPack && characters[situation.chromeInPack]) {
    const card = characters[situation.chromeInPack];
    const skills = stores.character!.getState().registry.skills as { id: string }[];
    const gear = catalog
      .filter((entry: any) => entry.category === 'cyberware')
      .map((entry: any, index: number) => ({
        id: `chrom-${index}`,
        name: entry.name,
        notes: '',
        qty: 1,
        compendiumId: entry.id,
        ...(index % 2 ? { fittingPaid: true } : {}),
        ...(index % 3 === 0 ? { skillId: skills[0]!.id } : {}),
      }));
    characters[situation.chromeInPack] = {
      ...card,
      data: { ...card.data, gear: [...card.data.gear, ...gear] },
    };
  }
  stores.character!.setState({ characters, openSheets: [] });
  stores.combat!.setState({ combat: situation.combat ? untouched.get('combat').combat : null });
  compendium.setState({
    query: '',
    selectedId: null,
    editing: null,
    installTarget: null,
    buyTargetId: '',
    ...situation.compendium,
  });
  if (situation.odd) {
    const entries = { ...compendium.getState().entries };
    for (const [index, entry] of catalog.entries()) {
      const { smart } = entry;
      entries[entry.id] = {
        ...entry,
        ...(index % 2 ? { incomplete: true } : {}),
        ...(smart ? { smart: { maxMiss: smart.maxMiss, bonus: smart.bonus } } : {}),
      };
    }
    compendium.setState({ entries });
    const owners = stores.character!.getState().order as string[];
    stores.vehicle!.setState({
      vehicles: Object.fromEntries(
        catalog
          .filter((entry: any) => entry.category === 'vehicle')
          .map((entry: any, index: number) => [
            `auto-${index}`,
            {
              id: `auto-${index}`,
              name: entry.name,
              ownerCharacterId: owners[index % 2],
              system: { catalogId: entry.id },
            },
          ]),
      ),
    });
  }
  await pause(100);
  const before = new Map(watched.map((name) => [name, { ...stores[name]!.getState() }]));

  const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null));
  const settle = async () => {
    for (let i = 0; i < 200; i += 1) {
      const saves = stores.character!.getState().pendingSaves as Record<string, number>;
      if (scope.__held.reading.size === 0 && Object.values(saves).every((count) => !count)) return;
      await pause(3);
    }
  };
  const reset = async () => {
    for (const [name, state] of before) stores[name]!.setState(state);
    await pause(0);
    scope.__held.log.length = 0;
  };
  const changes = (): Record<string, unknown> => {
    const changed: Record<string, unknown> = {};
    for (const [name, state] of before) {
      const now = stores[name]!.getState() as Record<string, unknown>;
      for (const key of Object.keys(now)) {
        if (typeof now[key] === 'function' || now[key] === state[key]) continue;
        // Karty wracają po odmowie; co miało na nie trafić, mówi `character:update`.
        if (name === 'character') continue;
        changed[`${name}.${key}`] = plain(now[key]);
      }
    }
    return changed;
  };

  const controlsOf = (root: Element): HTMLElement[] =>
    Array.from(root.querySelectorAll<HTMLElement>('button, input, select, textarea')).filter(
      (one) => !one.matches(':disabled'),
    );
  const nameOf = (one: HTMLElement): string =>
    [
      one.tagName.toLowerCase(),
      one.getAttribute('aria-label') ?? '',
      one.tagName === 'BUTTON' ? (one.textContent ?? '').trim().slice(0, 40) : '',
      (one.closest('label')?.firstChild?.textContent ?? '').slice(0, 40),
    ].join('|');
  const variantsOf = (one: HTMLElement): string[] => {
    if (!(one instanceof HTMLSelectElement)) return ['do'];
    const free = Array.from(one.options).filter((o) => !o.disabled && !o.selected);
    return [...new Set([free[0], free[Math.floor(free.length / 2)], free.at(-1)])]
      .filter((option) => option !== undefined)
      .map((option) => String(option.index));
  };
  const setValue = (one: HTMLElement, value: string, event: string) => {
    const proto = Object.getPrototypeOf(one) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(one, value);
    one.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const act = (one: HTMLElement, variant: string): void => {
    if (one instanceof HTMLSelectElement) {
      if (!one.options[Number(variant)]) return;
      if (one.multiple) one.options[Number(variant)]!.selected = true;
      else setValue(one, one.options[Number(variant)]!.value, 'change');
      if (one.multiple) one.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (one instanceof HTMLTextAreaElement) {
      setValue(one, `${one.value}x`, 'input');
    } else if (one instanceof HTMLInputElement && one.type !== 'checkbox') {
      if (one.type !== 'number') setValue(one, `${one.value}x`, 'input');
      else setValue(one, String(Number(one.value) + (one.max === '0' ? -2 : 2)), 'input');
    } else {
      one.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
  };
  /** Odpowiedź (odmowa) na zdarzenie wraca z `setTimeout`, a React rysuje po niej. */
  const run = async (one: HTMLElement, variant: string) => {
    Math.random = () => 0.5;
    try {
      act(one, variant);
      await pause(6);
      await settle();
      await pause(2);
    } finally {
      Math.random = random;
    }
  };

  scope.__held.on = true;
  scope.__held.ok = situation.agrees === true;
  await reset();

  const shapes = new Set<string>();
  const entries = catalog.filter((entry: any) => {
    if (situation.only && entry.category !== situation.only) return false;
    if (situation.every || what === 'edytor') return true;
    const flags = [
      ...['category', 'install', 'limb', 'defenseKind', 'forSale', 'chip', 'foundation'],
      ...(situation.coarse ? [] : ['quality', 'type']),
    ].map((key) => String(entry[key]));
    const keys = Object.keys(entry).filter(
      (key) => !['nameOriginal', 'descriptionOriginal', 'costCategory'].includes(key),
    );
    const shape = [...flags, ...(situation.coarse ? [] : keys.sort())].join();
    if (shapes.has(shape)) return false;
    shapes.add(shape);
    return true;
  });
  const mine = entries.filter((_: unknown, index: number) => index % part[1] === part[0]);

  // --- Karta wpisu i jej przyciski. ---
  const open = async (id: string, custom: boolean) => {
    const state = before.get('compendium');
    const entry = state.entries[id];
    compendium.setState({
      selectedId: null,
      entries: custom ? { ...state.entries, [id]: { ...entry, custom: true } } : state.entries,
    });
    await pause(0);
    compendium.setState({ selectedId: id });
    await pause(2);
  };
  const card = () => dump(panel());
  const step = async (base: string[]): Promise<CompendiumStep> => {
    await settle();
    const changed = changes();
    delete changed['compendium.selectedId'];
    delete changed['compendium.entries'];
    return {
      sent: plain(scope.__held.log) as [string, unknown][],
      panel: diff(base, card()),
      stores: changed,
    };
  };
  for (const [index, entry] of what === 'karty' ? mine.entries() : []) {
    // Co trzeci wpis udaje własny MG — ma wtedy „Edytuj” i „Usuń”.
    const custom = index % 3 === 0;
    const key = `${situation.name} ${entry.id}${custom ? ' (własny)' : ''}`;
    await open(entry.id, custom);
    const base = card();
    record[key] = base;
    if (!situation.controls) continue;
    const body = () => panel().querySelector('.compendium-card')!;
    const list = controlsOf(body()).map((one) => ({
      name: nameOf(one),
      variants: variantsOf(one),
    }));
    for (const [at, control] of list.entries()) {
      for (const variant of control.variants) {
        await reset();
        await open(entry.id, custom);
        const seen = controlsOf(body()).map(nameOf);
        await run(controlsOf(body())[at]!, variant);
        const label = `${key} → ${at} ${control.name} ${variant}`;
        record[label] = await step(base);
        if (situation.controls !== 'deep') continue;
        if (scope.__held.log.length > 0 || !document.querySelector('.compendium-card')) continue;
        // Pytanie, uzbrojone „Kup mimo to”, wybór ripperdoca: drugi krok na tym, co doszło,
        // a po zmianie listy (postać, kaliber, chirurg) — każdy przycisk jeszcze raz.
        const next = controlsOf(body());
        for (const [n, one] of next.entries()) {
          const name = nameOf(one);
          const fresh = seen[n] !== name || (n === at && one.tagName === 'BUTTON');
          const follow = control.name.startsWith('select') && one.tagName === 'BUTTON' && n > at;
          if (!fresh && !follow) continue;
          await reset();
          await open(entry.id, custom);
          await run(controlsOf(body())[at]!, variant);
          const target = controlsOf(body())[n];
          if (!target || nameOf(target) !== name) continue;
          await run(target, variantsOf(target)[0] ?? 'do');
          record[`${label} → ${n} ${name}`] = await step(base);
        }
        // Karta zostaje tym samym komponentem, gdy wpis zmienia się bez listy (odsyłacz).
        const after = mine[(index + 1) % mine.length];
        if (after.category !== entry.category) continue;
        await reset();
        await open(entry.id, custom);
        await run(controlsOf(body())[at]!, variant);
        compendium.setState({ selectedId: after.id, editing: null });
        await pause(3);
        record[`${label} → wpis ${after.id}`] = card();
      }
    }
    await reset();
  }
  await reset();

  // --- Lista: zakładki, frazy, kolejność, filtry. ---
  if (what === 'listy') {
    const tabs = () =>
      Array.from(panel().querySelectorAll<HTMLElement>('.compendium-category')).length;
    const shelves = [
      ...new Set(catalog.map((entry: any) => entry.category as string)),
      'chems',
      null,
    ] as (string | null)[];
    record[`${situation.name} zakładki`] = tabs();
    for (const category of shelves) {
      compendium.getState().setCategory(category);
      await pause(3);
      const base = card();
      record[`${situation.name} lista ${category}`] = base;
      for (const query of ['a', 'nóż', 'latarka', 'xyzzy']) {
        compendium.setState({ query });
        await pause(3);
        record[`${situation.name} lista ${category} „${query}”`] = diff(base, card());
      }
      compendium.setState({ query: '' });
      await pause(3);
      const list = controlsOf(panel()).filter(
        (one) => !one.matches('.compendium-row, .compendium-category'),
      );
      for (const [at, one] of list.map((it) => [nameOf(it), variantsOf(it)] as const).entries()) {
        for (const variant of one[1]) {
          const now = () =>
            controlsOf(panel()).filter(
              (it) => !it.matches('.compendium-row, .compendium-category'),
            );
          const target = now()[at];
          if (!target || nameOf(target) !== one[0]) continue;
          await run(target, variant);
          record[`${situation.name} lista ${category} → ${at} ${one[0]} ${variant}`] =
            await step(base);
          // Filtr typu broni jest stanem panelu, nie magazynu — zdejmuje go drugi klik.
          if (one[0].startsWith('button') && now()[at]) await run(now()[at]!, variant);
          await reset();
          compendium.getState().setCategory(category);
          await pause(3);
        }
      }
      await reset();
    }
    // Pustki, których nie robi sama fraza: filtry odsiały wszystko, baza bez wpisów.
    const state = before.get('compendium');
    const empty: [string, Record<string, unknown>][] = [
      [
        'cechy broni',
        { category: 'weapon', weaponTraits: { hands: 2, reach: null, concealable: true } },
      ],
      [
        'filtry chromu',
        {
          category: 'cyberware',
          chromeFilter: { family: 'borgware', foundationsOnly: true, fitsOnly: true },
        },
      ],
      ['brak wpisów', { category: 'weapon', order: [], entries: {} }],
      [
        'tylko poziom 5',
        {
          category: 'cyberware',
          shopTierOverrides: Object.fromEntries(state.order.map((id: string) => [id, 5])),
        },
      ],
    ];
    for (const [name, patch] of empty) {
      await reset();
      compendium.setState(patch);
      await pause(3);
      record[`${situation.name} pusto: ${name}`] = card();
      const action = panel().querySelector<HTMLElement>('.compendium-list .empty-state button');
      if (action) {
        await run(action, 'do');
        record[`${situation.name} pusto: ${name} → przycisk`] = await step([]);
      }
    }
    await reset();
    const tab = Array.from(panel().querySelectorAll<HTMLElement>('.compendium-category'));
    for (const at of [0, 0, 2, 2, 5]) {
      await run(tab[at]!, 'do');
      record[`${situation.name} klik w zakładkę ${at} ${Object.keys(record).length}`] =
        card().length;
    }
    await run(panel().querySelector<HTMLElement>('.compendium-row')!, 'do');
    record[`${situation.name} klik w wiersz`] = await step([]);
    await reset();
  }

  // --- Edytor: każdy wpis tam i z powrotem, potem każde pole nowego wpisu. ---
  if (what === 'edytor') {
    const dialog = () => document.querySelector<HTMLElement>('.compendium-editor')!;
    const edit = async (id: string | null) => {
      compendium.setState({ editing: null });
      await pause(0);
      if (id) compendium.setState({ editing: id });
      await pause(2);
    };
    const send = async () => {
      await run(dialog().querySelector<HTMLElement>('[type="submit"]')!, 'do');
      const sent = plain(scope.__held.log) as [string, unknown][];
      const issues = Array.from(dialog().querySelectorAll('.auth-error li')).map(
        (one) => one.textContent,
      );
      scope.__held.log.length = 0;
      return { sent, issues };
    };
    for (const entry of mine) {
      await edit(entry.id);
      record[`edytor ${entry.id}`] = dump(dialog());
      record[`edytor ${entry.id} zapis`] = await send();
    }
    const kinds = Array.from(
      (await edit('new'), dialog().querySelector('select')!).options,
      (option) => option.value,
    );
    /** Wartość, która przejdzie walidację, żeby widać było, dokąd pole trafia. */
    const good = (one: HTMLElement): string => {
      if (!(one instanceof HTMLInputElement)) return 'Opis';
      const hint = one.placeholder;
      if (one.type !== 'number') return hint && hint !== '-' ? hint.split(',')[0]! : 'Nazwa';
      const min = one.min === '' ? 0 : Number(one.min);
      const max = one.max === '' ? 9 : Number(one.max);
      return String(max <= 0 ? Math.max(min, -2) : Math.max(min, Math.min(max, 3)));
    };
    const fields = () =>
      controlsOf(dialog())
        .filter((one) => one.tagName !== 'BUTTON')
        .slice(1);
    const fill = async (skip: number, want: (one: HTMLElement, n: number) => boolean) => {
      // Pola dochodzą po zaznaczeniu innych, więc lista czyta się od nowa.
      for (let n = 0; n < fields().length; n += 1) {
        const one = fields()[n]!;
        if (n === skip || !want(one, n)) continue;
        if (one instanceof HTMLSelectElement) act(one, String(Math.min(1, one.options.length - 1)));
        else if (one instanceof HTMLInputElement && one.type === 'checkbox') act(one, 'do');
        else setValue(one, good(one), 'input');
        await pause(0);
      }
      await pause(1);
    };
    const start = async (kind: string) => {
      await edit('new');
      setValue(dialog().querySelector('select')!, kind, 'change');
      await pause(1);
    };
    for (const [index, kind] of kinds.entries()) {
      if (index % part[1] !== part[0]) continue;
      await start(kind);
      const base = dump(dialog());
      record[`nowy ${kind}`] = base;
      record[`nowy ${kind} pusty`] = await send();
      const texts = (one: HTMLElement) =>
        !(one instanceof HTMLSelectElement) &&
        !(one instanceof HTMLInputElement && one.type === 'checkbox');
      for (const [what, want] of [
        ['wszystko', () => true],
        ['same teksty', texts],
        ['co drugie', (one: HTMLElement, n: number) => n < 4 || n % 2 === 0 || texts(one)],
      ] as const) {
        await start(kind);
        await fill(-1, want);
        record[`nowy ${kind} ${what}`] = diff(base, dump(dialog()));
        record[`nowy ${kind} ${what} zapis`] = await send();
      }
      // Każde pole osobno, na formularzu z samymi tekstami: opcja po opcji.
      await start(kind);
      await fill(-1, texts);
      const count = fields().length;
      for (let n = 0; n < count; n += 1) {
        const probe = fields()[n];
        if (!probe) break;
        const options = probe instanceof HTMLSelectElement ? probe.options.length : 1;
        for (let option = 0; option < options; option += 1) {
          await start(kind);
          await fill(-1, texts);
          const one = fields()[n];
          if (!one) continue;
          const label = `nowy ${kind} → ${n} ${nameOf(one)} ${option}`;
          if (one instanceof HTMLSelectElement) act(one, String(option));
          else if (one instanceof HTMLInputElement && one.type === 'checkbox') act(one, 'do');
          else setValue(one, '', 'input');
          await pause(1);
          record[label] = diff(base, dump(dialog()));
          record[`${label} zapis`] = await send();
        }
      }
      // Zmiana kategorii nie gubi tego, co wpisano w innej.
      await start(kind);
      await fill(-1, () => true);
      const other = kinds[(index + 1) % kinds.length]!;
      setValue(dialog().querySelector('select')!, other, 'change');
      await pause(1);
      setValue(dialog().querySelector('select')!, kind, 'change');
      await pause(1);
      record[`nowy ${kind} tam i z powrotem`] = await send();
    }
    await edit(null);
  }

  for (const [name, state] of untouched) stores[name]!.setState(state);
  scope.__held.on = false;
  scope.__held.ok = false;
  (window as any).setTimeout = later;
  window.requestAnimationFrame = nextFrame;
  return record;
}
