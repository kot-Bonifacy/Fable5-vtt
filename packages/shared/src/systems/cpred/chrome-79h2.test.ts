/**
 * Etap 79h2 — schowek w ciele (G13) i chrom z ciała (G14, czipy w Przeszukaniu;
 * bramka MG z 04.12, decyzje z 05.12). Testy porównują liczby i `id`, nie zdania.
 */
import { describe, expect, it } from 'vitest';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  normalizeCharacterData,
  parseCharacterData,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredGearRow,
  type CpredRegistry,
  type CpredWeaponRow,
} from './character.js';
import {
  cpredBodyChipViews,
  cpredChromeBill,
  cpredChromeOffer,
  cpredIsBodyChipRef,
  cpredPullBodyChips,
} from './chromeclinic.js';
import {
  cpredFangsInject,
  cpredStashCandidates,
  cpredStashes,
  cpredStashHiddenRowIds,
  cpredStashKindOf,
  cpredStashPut,
  cpredStashTake,
} from './chromestash.js';
import type { CompendiumEntry } from './compendium.js';
import { CYBERWARE_INSTALL_COST } from './cyberware.js';
import { cpredInventoryView, cpredLandedRow } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';

const registry: CpredRegistry = buildCpredRegistry(
  { skills: [{ id: 'medicine-skill', name: 'Medycyna', stat: 'tech' }] },
  { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
);

function cw(
  id: string,
  compendiumId: string,
  name: string,
  extra: Partial<CpredCyberwareRow> = {},
) {
  return {
    id,
    name,
    notes: '',
    compendiumId,
    install: 'clinic',
    humanityLoss: 0,
    ...extra,
  } as CpredCyberwareRow;
}

function gear(id: string, name: string, qty = 1, extra: Partial<CpredGearRow> = {}): CpredGearRow {
  return { id, name, notes: '', qty, ...extra };
}

function weapon(id: string, name: string, extra: Partial<CpredWeaponRow> = {}): CpredWeaponRow {
  return {
    id,
    name,
    notes: '',
    damage: '2k6',
    ammoCurrent: 8,
    ammoMax: 8,
    ammoType: 'Pistolet',
    rof: '2',
    compendiumId: 'weapon.pistolet',
    ...extra,
  };
}

function sheet(patch: Partial<CpredCharacterData> = {}): CpredCharacterData {
  const base = createDefaultCharacterData();
  return normalizeCharacterData({
    ...base,
    stats: { ...base.stats, tech: 8, emp: 6 },
    humanityCurrent: 40,
    ...patch,
  });
}

const POCKET = cw('p', 'cyberware.kieszen-podskorna', 'Kieszeń podskórna', { type: 'external' });
const HOLSTER = cw('h', 'cyberware.ukryta-kabura', 'Ukryta kabura', { type: 'external' });
const FANGS = cw('f', 'cyberware.wampirki', 'Wampirki', { type: 'internal' });
const VIAL = gear('v', 'Fiolka trucizny', 3, { compendiumId: 'gear.fiolka-trucizny' });
const CHIP = gear('c', 'Kredytówka', 1);
const PISTOL = weapon('w', 'Pistolet średni');
const concealable = (row: CpredWeaponRow) => row.id === 'w';
let seq = 0;
const makeId = () => `n${++seq}`;

describe('ZEW-01 / ZEW-04 / WEW-13 G13 schowek w ciele', () => {
  it('rozpoznaje trzy schowki po wpisie i po nazwie', () => {
    expect(cpredStashKindOf(POCKET)).toBe('pocket');
    expect(cpredStashKindOf(HOLSTER)).toBe('holster');
    expect(cpredStashKindOf(FANGS)).toBe('fangs');
    expect(cpredStashKindOf({ name: 'kieszeń podskórna' })).toBe('pocket');
    expect(cpredStashKindOf({ name: 'Cyberoko', compendiumId: 'cyberware.cyberoko' })).toBeNull();
  });

  it('Kieszeń bierze jedną sztukę ze stosu — reszta zostaje w Wyposażeniu', () => {
    const data = sheet({ cyberware: [POCKET], gear: [VIAL] });
    const put = cpredStashPut(data, 'p', { list: 'gear', rowId: 'v' }, { concealable, makeId });
    expect(put.ok).toBe(true);
    if (!put.ok) return;
    const after = normalizeCharacterData(put.data);
    expect(after.gear.map((row) => [row.qty, row.stash])).toEqual([
      [2, undefined],
      [1, 'p'],
    ]);
    // Drugiej rzeczy schowek nie przyjmie.
    const again = cpredStashPut(after, 'p', { list: 'gear', rowId: 'v' }, { concealable, makeId });
    expect(again).toEqual({ ok: false, error: 'STASH_FULL' });
  });

  it('Kieszeń nie bierze broni, Kabura bierze tylko broń do ukrycia', () => {
    const data = sheet({
      cyberware: [POCKET, HOLSTER],
      weapons: [PISTOL, weapon('r', 'Karabin', { compendiumId: 'weapon.karabin' })],
    });
    expect(
      cpredStashPut(data, 'p', { list: 'weapons', rowId: 'w' }, { concealable, makeId }),
    ).toEqual({ ok: false, error: 'STASH_WRONG_ITEM' });
    expect(
      cpredStashPut(data, 'h', { list: 'weapons', rowId: 'r' }, { concealable, makeId }),
    ).toEqual({ ok: false, error: 'STASH_WRONG_ITEM' });
    expect(cpredStashCandidates(data, 'holster', concealable)).toEqual([
      { list: 'weapons', rowId: 'w' },
    ]);
    const put = cpredStashPut(data, 'h', { list: 'weapons', rowId: 'w' }, { concealable, makeId });
    expect(put.ok && put.data.weapons.find((row) => row.id === 'w')?.stash).toBe('h');
  });

  it('Wampirki biorą tylko fiolkę trucizny albo biotoksyny', () => {
    const data = sheet({ cyberware: [FANGS], gear: [CHIP, VIAL] });
    expect(cpredStashCandidates(data, 'fangs')).toEqual([{ list: 'gear', rowId: 'v' }]);
    expect(cpredStashPut(data, 'f', { list: 'gear', rowId: 'c' }, { concealable, makeId })).toEqual(
      { ok: false, error: 'STASH_WRONG_ITEM' },
    );
  });

  it('„Wstrzyknij” zużywa fiolkę ze schowka; pusty schowek — odmowa', () => {
    const put = cpredStashPut(
      sheet({ cyberware: [FANGS], gear: [VIAL] }),
      'f',
      { list: 'gear', rowId: 'v' },
      { concealable, makeId },
    );
    if (!put.ok) throw new Error(put.error);
    const injected = cpredFangsInject(put.data, 'f');
    expect(injected.ok).toBe(true);
    if (!injected.ok) return;
    expect(injected.toxin.id).toBe('toxin.trucizna');
    expect(injected.data.gear.map((row) => row.qty)).toEqual([2]);
    expect(cpredFangsInject(injected.data, 'f')).toEqual({ ok: false, error: 'STASH_EMPTY' });
  });

  it('wyjęcie zostawia rzecz w zwykłym Wyposażeniu', () => {
    const data = sheet({ cyberware: [POCKET], gear: [gear('c', 'Kredytówka', 1, { stash: 'p' })] });
    const taken = cpredStashTake(data, 'p');
    expect(taken.ok && taken.data.gear[0]?.stash).toBeUndefined();
    expect(cpredStashTake(sheet({ cyberware: [POCKET] }), 'p')).toEqual({
      ok: false,
      error: 'STASH_EMPTY',
    });
  });

  it('normalizacja zdejmuje schowek bez wszczepu, zły i drugi w tym samym miejscu', () => {
    const data = normalizeCharacterData({
      ...sheet(),
      cyberware: [POCKET],
      gear: [
        gear('a', 'Kredytówka', 1, { stash: 'p' }),
        gear('b', 'Agent', 1, { stash: 'p' }),
        gear('c', 'Czip', 1, { stash: 'gone' }),
        gear('d', 'Stos', 2, { stash: 'p' }),
      ],
    });
    expect(data.gear.map((row) => row.stash)).toEqual(['p', undefined, undefined, undefined]);
    // Wyjęta Kieszeń wysypuje zawartość.
    const out = normalizeCharacterData({ ...data, cyberware: [] });
    expect(out.gear.every((row) => row.stash === undefined)).toBe(true);
  });

  it('schowek przeżywa zapis i odczyt karty', () => {
    const data = sheet({ cyberware: [POCKET], gear: [gear('a', 'Kredytówka', 1, { stash: 'p' })] });
    const back = parseCharacterData(JSON.stringify(data), registry);
    expect(back.gear[0]?.stash).toBe('p');
  });

  it('przeszukanie nie widzi schowka; broń dobyta z Kabury jest widoczna', () => {
    const data = sheet({
      cyberware: [POCKET, HOLSTER],
      gear: [gear('a', 'Kredytówka', 1, { stash: 'p' }), gear('b', 'Agent', 1)],
      weapons: [{ ...PISTOL, stash: 'h' }],
      drawnWeaponRowIds: [],
    });
    expect([...cpredStashHiddenRowIds(data, new Set())].sort()).toEqual(['a', 'w']);
    expect([...cpredStashHiddenRowIds(data, new Set(['w']))]).toEqual(['a']);
    const views = cpredInventoryView(data);
    expect(views.find((view) => view.rowId === 'a')?.stash).toBe('Kieszeń podskórna');
    expect(views.find((view) => view.rowId === 'w')?.stash).toBe('Ukryta kabura');
    expect(views.find((view) => view.rowId === 'b')?.stash).toBeUndefined();
    const drawn = cpredInventoryView({ ...data, drawnWeaponRowIds: ['w'] });
    expect(drawn.find((view) => view.rowId === 'w')).toMatchObject({ equipped: 'hands' });
    expect(drawn.find((view) => view.rowId === 'w')?.stash).toBeUndefined();
  });

  it('rzecz oddana komuś ląduje bez schowka', () => {
    const landed = cpredLandedRow(gear('a', 'Kredytówka', 1, { stash: 'p' }), new Set(), makeId);
    expect(landed.stash).toBeUndefined();
  });

  it('łata gracza nie zmieni schowka', () => {
    const data = sheet({ cyberware: [POCKET], gear: [gear('a', 'Kredytówka', 1)] });
    expect(
      cpredPlayerItemPatchProblem(data, { gear: [gear('a', 'Kredytówka', 1, { stash: 'p' })] }),
    ).toBe('ITEM_LOCKED');
  });

  it('pokazuje schowki z zawartością', () => {
    const data = sheet({
      cyberware: [POCKET, FANGS],
      gear: [gear('a', 'Kredytówka', 1, { stash: 'p' })],
    });
    expect(cpredStashes(data).map((view) => [view.kind, view.content?.row.id ?? null])).toEqual([
      ['pocket', 'a'],
      ['fangs', null],
    ]);
  });
});

describe('PRZ-13 G14 chrom z ciała', () => {
  const arm = cw('arm', 'cyberware.cyberreka', 'Cyberręka', {
    type: 'cyberlimb',
    foundation: true,
    slots: 4,
    limb: 'arm',
    bodySlot: 'armLeft',
    install: 'hospital',
  });
  const claws = cw('cl', 'cyberware.pazury', 'Pazury', {
    type: 'cyberlimb',
    limb: 'arm',
    bodySlot: 'armLeft',
    slotCost: 1,
  });
  const chip = cw('ch', 'cyberware.czip-umiejetnosci', 'Czip Umiejętności', {
    type: 'neuralware',
    install: 'none',
    chip: true,
    skillId: 'medicine-skill',
  });
  const link = cw('nl', 'cyberware.sprzeg-nerwowy', 'Sprzęg nerwowy', {
    type: 'neuralware',
    foundation: true,
    slots: 5,
  });
  const socket = cw('so', 'cyberware.gniazdo-czipow', 'Gniazdo czipów', {
    type: 'neuralware',
    chipSockets: 1,
    slotCost: 1,
  });
  const body = sheet({ cyberware: [arm, claws, link, socket, chip] });
  const entryOf = (_id: string): CompendiumEntry | undefined => undefined;
  const offer = (selfInstall = false) =>
    cpredChromeOffer(sheet(), sheet(), [], registry, entryOf, {
      selfInstall,
      bodies: [{ tokenId: 't1', name: 'Zbir', data: body }],
    });

  it('pozycje „Z ciała”: PT montażu, robocizna, najpierw opcje, bez czipów', () => {
    const items = offer().items.filter((item) => item.service === 'harvest');
    expect(items.map((item) => [item.rowId, item.dv, item.price, item.blocked ?? null])).toEqual([
      ['arm', 17, CYBERWARE_INSTALL_COST.hospital, 'HAS_OPTIONS'],
      ['cl', 15, CYBERWARE_INSTALL_COST.clinic, null],
      ['nl', 15, CYBERWARE_INSTALL_COST.clinic, 'HAS_OPTIONS'],
      // Gniazdo z czipem w środku — czip najpierw z łupu.
      ['so', 15, CYBERWARE_INSTALL_COST.clinic, 'HAS_OPTIONS'],
    ]);
    expect(items[1]).toMatchObject({ bodyTokenId: 't1', bodyName: 'Zbir', id: 'harvest:t1:cl' });
  });

  it('czip bez Gniazda (statysta MG) nie zamyka wyjęcia reszty chromu', () => {
    const loose = sheet({ cyberware: [arm, claws, chip] });
    const items = cpredChromeOffer(sheet(), sheet(), [], registry, entryOf, {
      bodies: [{ tokenId: 't2', name: 'Ochroniarz', data: loose }],
    }).items.filter((item) => item.service === 'harvest');
    expect(items.map((item) => [item.rowId, item.blocked ?? null])).toEqual([
      ['arm', 'HAS_OPTIONS'],
      ['cl', null],
    ]);
  });

  it('Medyk sam dla siebie wycina za darmo', () => {
    const item = offer(true).items.find((entry) => entry.id === 'harvest:t1:cl');
    expect(item?.price).toBe(0);
    expect(item?.blocked).toBeUndefined();
  });

  it('rachunek pozycji z ciała nie bierze miejsca na ciele', () => {
    const bill = cpredChromeBill(offer(), 'harvest:t1:cl');
    expect(bill.ok && bill.bill.price).toBe(CYBERWARE_INSTALL_COST.clinic);
    expect(cpredChromeBill(offer(), 'harvest:t1:arm')).toEqual({ ok: false, error: 'HAS_OPTIONS' });
  });

  it('czip ciała stoi w łupie i wychodzi z Gniazda do Wyposażenia ciała', () => {
    const skillName = (id: string) => registry.skills.find((skill) => skill.id === id)?.name;
    const views = cpredBodyChipViews(body, skillName);
    expect(views.map((view) => [view.rowId, view.name])).toEqual([
      ['chip:ch', 'Czip Umiejętności (Medycyna)'],
    ]);
    expect(cpredIsBodyChipRef('chip:ch')).toBe(true);
    const pulled = cpredPullBodyChips(body, ['chip:ch'], skillName, () => 'g1');
    expect(pulled?.ids.get('chip:ch')).toBe('g1');
    expect(pulled?.data.cyberware.map((row) => row.id)).toEqual(['arm', 'cl', 'nl', 'so']);
    expect(pulled?.data.gear.at(-1)).toMatchObject({
      id: 'g1',
      qty: 1,
      skillId: 'medicine-skill',
      compendiumId: 'cyberware.czip-umiejetnosci',
    });
    // Pazurów w ten sposób się nie weźmie — tylko Medyk.
    expect(cpredPullBodyChips(body, ['chip:cl'], skillName, () => 'g2')).toBeNull();
  });
});
