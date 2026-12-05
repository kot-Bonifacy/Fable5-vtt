/**
 * Schowek w ciele (etap 79h2, G13; bramka MG z 04.12, decyzje z 05.12).
 *
 * Trzy wszczepy mają w sobie miejsce na rzecz, której nie widać:
 *
 *  - **Kieszeń podskórna** (s. 363) — jedna sztuka z Wyposażenia (fiolka,
 *    czip, kredytówka); o rozmiarze decyduje MG, VTT pilnuje tylko liczby;
 *  - **Ukryta kabura** (s. 363) — jedna broń, którą da się ukryć
 *    (`concealable` z katalogu); dobyta jest w rękach i widać ją jak każdą,
 *    schowana z powrotem znów siedzi w kaburze;
 *  - **Wampirki** (s. 362) — jedna fiolka trucizny albo biotoksyny; „Wstrzyknij”
 *    bez Akcji zużywa ją i zatruwa kły na czas fiolki (30 minut).
 *
 * Schowek to **pole wiersza** Wyposażenia albo broni: `stash` = id wiersza
 * wszczepu, w którym rzecz siedzi. Pisze je wyłącznie serwer
 * (`character:stash`); łata gracza go nie zmieni (`itemlocks.ts` — pole spoza
 * swobodnych), a normalizacja karty zdejmuje schowek, którego wszczepu już nie
 * ma (`cpredWithSettledStashes`) — wyjęta z ciała Kieszeń wysypuje zawartość
 * do zwykłego Wyposażenia.
 *
 * Przeszukanie ciała schowka **nie widzi nigdy** (decyzja MG z 05.12): serwer
 * wycina takie wiersze z łupu (`cpredStashHiddenRowIds`) i odmawia ich wzięcia;
 * MG widzi je ze znaczkiem „w schowku”.
 *
 * Moduł nie importuje karty w czasie działania (`character.ts` importuje jego).
 */

import type { CpredCyberwareRow, CpredGearRow, CpredWeaponRow } from './character.js';
import { normalizeChromeName } from './chromestats.js';
import { cpredBladeToxinOfRow, type CpredBladeToxin } from './drugs.js';

export type CpredStashKind = 'pocket' | 'holster' | 'fangs';

interface CpredStashSpec {
  kind: CpredStashKind;
  compendiumIds: readonly string[];
  names: readonly string[];
}

const CPRED_CHROME_STASHES: readonly CpredStashSpec[] = [
  {
    kind: 'pocket',
    compendiumIds: ['cyberware.kieszen-podskorna'],
    names: ['Kieszeń podskórna'],
  },
  { kind: 'holster', compendiumIds: ['cyberware.ukryta-kabura'], names: ['Ukryta kabura'] },
  { kind: 'fangs', compendiumIds: ['cyberware.wampirki'], names: ['Wampirki'] },
];

/** Jak schowek nazywa się na karcie i w łupie MG („w Kieszeni podskórnej”). */
export const CPRED_STASH_LABELS: Record<CpredStashKind, string> = {
  pocket: 'Kieszeń podskórna',
  holster: 'Ukryta kabura',
  fangs: 'Schowek Wampirków',
};

/** „Kieszeń podskórna pusta”, „schowek Wampirków pusty” — przymiotnik do rodzaju. */
export const CPRED_STASH_EMPTY: Record<CpredStashKind, string> = {
  pocket: 'pusta',
  holster: 'pusta',
  fangs: 'pusty',
};

/** Co do schowka wchodzi — podpowiedź przy pustym schowku. */
export const CPRED_STASH_FITS: Record<CpredStashKind, string> = {
  pocket: 'jedna sztuka z Wyposażenia (o rozmiarze decyduje MG)',
  holster: 'jedna broń, którą da się ukryć',
  fangs: 'jedna fiolka trucizny albo biotoksyny',
};

/** Rodzaj schowka wszczepu albo `null`, gdy wszczep schowka nie ma. */
export function cpredStashKindOf(piece: {
  compendiumId?: string;
  name: string;
}): CpredStashKind | null {
  const name = normalizeChromeName(piece.name);
  return (
    CPRED_CHROME_STASHES.find(
      (spec) =>
        (piece.compendiumId !== undefined && spec.compendiumIds.includes(piece.compendiumId)) ||
        spec.names.some((candidate) => normalizeChromeName(candidate) === name),
    )?.kind ?? null
  );
}

/** Rzecz w schowku: lista karty i wiersz. */
export type CpredStashContent =
  { list: 'gear'; row: CpredGearRow } | { list: 'weapons'; row: CpredWeaponRow };

export interface CpredStashView {
  /** Wiersz wszczepu ze schowkiem. */
  rowId: string;
  kind: CpredStashKind;
  content: CpredStashContent | null;
}

type StashSheet = {
  cyberware: readonly CpredCyberwareRow[];
  weapons: readonly CpredWeaponRow[];
  gear: readonly CpredGearRow[];
};

/** Wszystkie schowki w ciele, w kolejności karty, z zawartością. */
export function cpredStashes(data: StashSheet): CpredStashView[] {
  return data.cyberware.flatMap((row) => {
    const kind = cpredStashKindOf(row);
    if (!kind) return [];
    const gear = data.gear.find((item) => item.stash === row.id);
    const weapon = data.weapons.find((item) => item.stash === row.id);
    const content: CpredStashContent | null = gear
      ? { list: 'gear', row: gear }
      : weapon
        ? { list: 'weapons', row: weapon }
        : null;
    return [{ rowId: row.id, kind, content }];
  });
}

/** Napis schowka wiersza karty („Kieszeń podskórna”) albo `null`. */
export function cpredStashLabelOf(
  data: Pick<StashSheet, 'cyberware'>,
  row: { stash?: string },
): string | null {
  if (!row.stash) return null;
  const piece = data.cyberware.find((entry) => entry.id === row.stash);
  const kind = piece ? cpredStashKindOf(piece) : null;
  return kind ? CPRED_STASH_LABELS[kind] : null;
}

/** Czy ten wiersz Wyposażenia pasuje do schowka danego rodzaju. */
function gearFits(kind: CpredStashKind, row: CpredGearRow): boolean {
  if (kind === 'pocket') return true;
  if (kind === 'fangs') return cpredBladeToxinOfRow(row) !== null;
  return false;
}

/**
 * Schowki zgodne z ciałem — wołane przez `normalizeCharacterData` przy każdym
 * zapisie i odczycie. Schowek odpada, gdy jego wszczepu nie ma (wyjęty, wycięty
 * z ciała), gdy wiersz przestał pasować (dwie sztuki w Kieszeni, broń w Kieszeni)
 * albo gdy ten sam schowek zajmuje już wcześniejszy wiersz.
 */
export function cpredWithSettledStashes<G extends CpredGearRow, W extends CpredWeaponRow>(data: {
  cyberware: readonly CpredCyberwareRow[];
  weapons: readonly W[];
  gear: readonly G[];
}): { weapons: W[]; gear: G[] } {
  const kinds = new Map<string, CpredStashKind>();
  for (const row of data.cyberware) {
    const kind = cpredStashKindOf(row);
    if (kind) kinds.set(row.id, kind);
  }
  const taken = new Set<string>();
  const settle = <T extends { stash?: string }>(
    row: T,
    fits: (kind: CpredStashKind) => boolean,
  ) => {
    if (row.stash === undefined) return row;
    const kind = kinds.get(row.stash);
    if (kind && !taken.has(row.stash) && fits(kind)) {
      taken.add(row.stash);
      return row;
    }
    const { stash: _gone, ...rest } = row;
    return rest as T;
  };
  return {
    gear: data.gear.map((row) => settle(row, (kind) => row.qty === 1 && gearFits(kind, row))),
    weapons: data.weapons.map((row) => settle(row, (kind) => kind === 'holster')),
  };
}

/**
 * Wiersze, których przeszukanie nie widzi: w schowku i nie w rękach (broń
 * dobyta z Kabury jest w dłoni — widać ją jak każdą).
 */
export function cpredStashHiddenRowIds(
  data: Pick<StashSheet, 'weapons' | 'gear'>,
  drawn: ReadonlySet<string>,
): Set<string> {
  const hidden = new Set<string>();
  for (const row of data.gear) if (row.stash) hidden.add(row.id);
  for (const row of data.weapons) if (row.stash && !drawn.has(row.id)) hidden.add(row.id);
  return hidden;
}

export type CpredStashError =
  | 'NOT_A_STASH'
  | 'STASH_FULL'
  | 'STASH_EMPTY'
  | 'STASH_WRONG_ITEM'
  | 'ITEM_IN_STASH'
  | 'ITEM_NOT_FOUND'
  | 'NOT_FANGS';

export const CPRED_STASH_ERROR_MESSAGES: Record<CpredStashError, string> = {
  NOT_A_STASH: 'Ten wszczep nie ma schowka.',
  STASH_FULL: 'Schowek jest zajęty — najpierw wyjmij to, co w nim siedzi.',
  STASH_EMPTY: 'Schowek jest pusty.',
  STASH_WRONG_ITEM: 'Ta rzecz nie pasuje do tego schowka.',
  ITEM_IN_STASH: 'Ta rzecz siedzi już w innym schowku.',
  ITEM_NOT_FOUND: 'Tej rzeczy nie ma już na karcie.',
  NOT_FANGS: 'Wstrzyknąć da się tylko fiolkę ze schowka Wampirków.',
};

/** Rzecz do schowka: wiersz Wyposażenia albo broni. */
export interface CpredStashRef {
  list: 'gear' | 'weapons';
  rowId: string;
}

function stashOf(
  data: StashSheet,
  stashRowId: string,
): { ok: true; view: CpredStashView } | { ok: false; error: CpredStashError } {
  const view = cpredStashes(data).find((entry) => entry.rowId === stashRowId);
  return view ? { ok: true, view } : { ok: false, error: 'NOT_A_STASH' };
}

/**
 * Rzeczy, które da się schować w tym schowku — lista do wyboru na karcie.
 * `concealable` mówi, czy broń wiersza da się ukryć (katalog zna tylko serwer
 * i klient z Kompendium); bez niego Kabura nie przyjmuje niczego.
 */
export function cpredStashCandidates<D extends StashSheet>(
  data: D,
  kind: CpredStashKind,
  concealable: (row: CpredWeaponRow) => boolean = () => false,
): CpredStashRef[] {
  if (kind === 'holster') {
    return data.weapons
      .filter((row) => !row.stash && concealable(row))
      .map((row) => ({ list: 'weapons' as const, rowId: row.id }));
  }
  return data.gear
    .filter((row) => !row.stash && row.qty >= 1 && gearFits(kind, row))
    .map((row) => ({ list: 'gear' as const, rowId: row.id }));
}

/**
 * Chowa rzecz w schowku. Stos Wyposażenia oddaje jedną sztukę — nowy wiersz
 * z `stash`, reszta zostaje na miejscu. Broń z rąk odkłada wołający (serwer
 * zna ręce, ten moduł — nie).
 */
export function cpredStashPut<D extends StashSheet>(
  data: D,
  stashRowId: string,
  ref: CpredStashRef,
  options: { concealable: (row: CpredWeaponRow) => boolean; makeId: () => string },
): { ok: true; data: D; name: string } | { ok: false; error: CpredStashError } {
  const found = stashOf(data, stashRowId);
  if (!found.ok) return found;
  const { view } = found;
  if (view.content) return { ok: false, error: 'STASH_FULL' };

  if (ref.list === 'weapons') {
    const row = data.weapons.find((item) => item.id === ref.rowId);
    if (!row) return { ok: false, error: 'ITEM_NOT_FOUND' };
    if (row.stash) return { ok: false, error: 'ITEM_IN_STASH' };
    if (view.kind !== 'holster' || !options.concealable(row)) {
      return { ok: false, error: 'STASH_WRONG_ITEM' };
    }
    return {
      ok: true,
      name: row.name,
      data: {
        ...data,
        weapons: data.weapons.map((item) =>
          item.id === row.id ? { ...item, stash: stashRowId } : item,
        ),
      },
    };
  }

  const row = data.gear.find((item) => item.id === ref.rowId);
  if (!row || row.qty < 1) return { ok: false, error: 'ITEM_NOT_FOUND' };
  if (row.stash) return { ok: false, error: 'ITEM_IN_STASH' };
  if (!gearFits(view.kind, row)) return { ok: false, error: 'STASH_WRONG_ITEM' };
  if (row.qty === 1) {
    return {
      ok: true,
      name: row.name,
      data: {
        ...data,
        gear: data.gear.map((item) => (item.id === row.id ? { ...item, stash: stashRowId } : item)),
      },
    };
  }
  const taken = new Set(data.gear.map((item) => item.id));
  let id = options.makeId();
  while (taken.has(id)) id = options.makeId();
  const gear: CpredGearRow[] = [];
  for (const item of data.gear) {
    if (item.id !== row.id) {
      gear.push(item);
      continue;
    }
    gear.push({ ...item, qty: item.qty - 1 }, { ...item, id, qty: 1, stash: stashRowId });
  }
  return { ok: true, name: row.name, data: { ...data, gear } };
}

/** Wyjmuje rzecz ze schowka — zostaje w zwykłym Wyposażeniu (albo w broni). */
export function cpredStashTake<D extends StashSheet>(
  data: D,
  stashRowId: string,
): { ok: true; data: D; name: string } | { ok: false; error: CpredStashError } {
  const found = stashOf(data, stashRowId);
  if (!found.ok) return found;
  const content = found.view.content;
  if (!content) return { ok: false, error: 'STASH_EMPTY' };
  const strip = <T extends { id: string; stash?: string }>(item: T): T => {
    if (item.id !== content.row.id) return item;
    const { stash: _gone, ...rest } = item;
    return rest as T;
  };
  return {
    ok: true,
    name: content.row.name,
    data:
      content.list === 'gear'
        ? { ...data, gear: data.gear.map(strip) }
        : { ...data, weapons: data.weapons.map(strip) },
  };
}

/**
 * „Wstrzyknij” — fiolka ze schowka Wampirków schodzi z karty, a wołający
 * zatruwa wiersz broni Wampirków (`chrome:<id wszczepu>`) na czas fiolki.
 */
export function cpredFangsInject<D extends StashSheet>(
  data: D,
  stashRowId: string,
):
  | { ok: true; data: D; toxin: CpredBladeToxin; vialName: string }
  | { ok: false; error: CpredStashError } {
  const found = stashOf(data, stashRowId);
  if (!found.ok) return found;
  if (found.view.kind !== 'fangs') return { ok: false, error: 'NOT_FANGS' };
  const content = found.view.content;
  if (!content || content.list !== 'gear') return { ok: false, error: 'STASH_EMPTY' };
  const toxin = cpredBladeToxinOfRow(content.row);
  if (!toxin) return { ok: false, error: 'STASH_WRONG_ITEM' };
  return {
    ok: true,
    toxin,
    vialName: content.row.name,
    data: { ...data, gear: data.gear.filter((item) => item.id !== content.row.id) },
  };
}

/* ------------------------------------------------------------------ *
 * Protokół (`character:stash`)
 * ------------------------------------------------------------------ */

/**
 * Klient → serwer: schowaj rzecz (`put` z `item`), wyjmij ją (`take`) albo
 * wstrzyknij fiolkę z Wampirków (`inject`). Właściciel karty albo MG.
 */
export interface CharacterStashPayload {
  characterId: string;
  /** Wiersz wszczepu ze schowkiem. */
  stashRowId: string;
  action: 'put' | 'take' | 'inject';
  item?: CpredStashRef;
}
