/**
 * Etap 79e2 — broń wbudowana, tarcza z ręki i Cyberdek (G3a, G4, REK-03;
 * decyzje MG z 05.12). Testy porównują liczby i `id`, nie zdania opisu.
 */
import { describe, expect, it } from 'vitest';
import {
  CPRED_CHROME_CARRIERS,
  cpredChromeCarrierCandidates,
  cpredChromeCarrierFits,
  cpredChromeWeaponResolved,
  cpredChromeWeaponRowId,
  cpredMountChromeCarrier,
} from './cyberweapons.js';
import {
  CPRED_CHROME_SHIELD_SP,
  cpredChromeShieldSwapCandidates,
  cpredSwapChromeShield,
} from './chromeshield.js';
import {
  CPRED_PLUGGED_DECK_SOURCE,
  cpredBuildInDeck,
  cpredBuildInDeckOptions,
  cpredDestroyBuiltInDeck,
  cpredPlugDeck,
  cpredUnplugDeck,
} from './cyberdeck.js';
import {
  createDefaultCharacterData,
  cpredDrawnWeapons,
  cpredHandsBusy,
  mergeCharacterData,
  normalizeCharacterData,
  type CpredArmorRow,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredWeaponRow,
} from './character.js';
import { attachmentFitsWeapon } from './attachments.js';
import { cpredArmorWearProblem } from './armorwear.js';
import { cpredInventoryView, cpredTakeRows } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import { cpredChromeBuiltInChoice, cpredChromeOffer } from './chromeclinic.js';
import type { CompendiumEntry, ResolvedWeapon } from './compendium.js';
import { buildCpredRegistry, parseCharacterData } from './character.js';

function chrome(id: string, compendiumId: string, name: string): CpredCyberwareRow {
  return {
    id,
    name,
    notes: '',
    compendiumId,
    type: 'cyberlimb',
    install: 'clinic',
    humanityLoss: 7,
  } as CpredCyberwareRow;
}

const ARM = { ...chrome('cw-arm', 'cyberware.cyberreka', 'Cyberręka'), foundation: true, slots: 4 };
const BLADE = chrome('cw-blade', 'cyberware.wysuwana-bron-biala', 'Wysuwana broń biała');
const GUN = chrome('cw-gun', 'cyberware.wysuwana-bron-dystansowa', 'Wysuwana broń dystansowa');
const LAUNCHER = chrome('cw-gl', 'cyberware.wysuwany-granatnik', 'Wysuwany granatnik');
const SHIELD = chrome('cw-sh', 'cyberware.wysuwana-tarcza', 'Wysuwana tarcza');
const DECK = chrome('cw-deck', 'cyberware.cyberdek', 'Cyberdek');

function sheet(overrides: Partial<CpredCharacterData> = {}): CpredCharacterData {
  return normalizeCharacterData({ ...createDefaultCharacterData(), ...overrides });
}

function weapon(id: string, compendiumId: string, extra: Partial<CpredWeaponRow> = {}) {
  return {
    id,
    name: id,
    notes: '',
    compendiumId,
    damage: '2k6',
    ammoCurrent: 0,
    ammoMax: 0,
    ammoType: '',
    rof: '2',
    ...extra,
  } satisfies CpredWeaponRow;
}

const base = (extra: Partial<ResolvedWeapon>): ResolvedWeapon => ({
  damage: '2k6',
  magazine: null,
  rof: 2,
  hands: 1,
  concealable: false,
  attachmentSlots: 0,
  skillId: 'melee-weapon',
  melee: true,
  ...extra,
});
const RESOLVED: Record<string, ResolvedWeapon> = {
  'weapon.heavy-melee': base({ damage: '3k6' }),
  'weapon.very-heavy-melee': base({ damage: '4k6', hands: 2, rof: 1 }),
  'weapon.heavy-pistol': base({
    damage: '3k6',
    magazine: 8,
    melee: false,
    skillId: 'handgun',
    concealable: true,
    attachmentSlots: 3,
    quality: 'excellent',
  }),
  'weapon.assault-rifle': base({ melee: false, skillId: 'shoulder-arms', hands: 2, magazine: 25 }),
  'weapon.grenade': base({ melee: false, skillId: 'athletics', thrown: true }),
  'weapon.grenade-launcher': base({
    damage: '6k6',
    melee: false,
    skillId: 'heavy-weapons',
    hands: 2,
    magazine: 2,
    magazineExtended: 4,
    magazineDrum: 6,
    attachmentSlots: 3,
  }),
};
const resolve = (row: { compendiumId?: string }) =>
  (row.compendiumId ? RESOLVED[row.compendiumId] : undefined) ?? null;

describe('etap 79e2 — Wysuwany granatnik (REK-19)', () => {
  it('wbudowany wiersz granatnika: 6k6, jeden granat, przychodzi załadowany', () => {
    const data = sheet({ cyberware: [ARM, LAUNCHER] });
    const row = data.weapons.find((w) => w.id === cpredChromeWeaponRowId('cw-gl'));
    expect(row).toMatchObject({
      compendiumId: 'weapon.grenade-launcher',
      damage: '6k6',
      ammoMax: 1,
      ammoCurrent: 1,
      ammoType: 'Granaty',
      chromeWeapon: 'wysuwany-granatnik',
    });
  });

  it('jednoręczny, magazynek 1 bez bębna i wydłużonego, z dodatków tylko Złącze smartguna', () => {
    const resolved = cpredChromeWeaponResolved(RESOLVED['weapon.grenade-launcher']!, {
      chromeWeapon: 'wysuwany-granatnik',
    });
    expect(resolved.hands).toBe(1);
    expect(resolved.magazine).toBe(1);
    expect(resolved.magazineExtended).toBeUndefined();
    expect(resolved.magazineDrum).toBeUndefined();
    const smart = { id: 'attachment.smartgun-link', fit: {} };
    const drum = { id: 'attachment.drum-magazine', fit: {} };
    expect(attachmentFitsWeapon(smart, resolved)).toBe(true);
    expect(attachmentFitsWeapon(drum, resolved)).toBe(false);
  });
});

describe('etap 79e2 — broń wniesiona (REK-16, REK-17)', () => {
  it('tabela zna dwa wszczepy z bronią wniesioną', () => {
    expect(CPRED_CHROME_CARRIERS.map((spec) => [spec.key, spec.carries])).toEqual([
      ['wysuwana-bron-biala', 'melee'],
      ['wysuwana-bron-dystansowa', 'ranged'],
    ]);
  });

  it('pasuje jednoręczna broń biała i jednoręczna dystansowa; dwuręczna i rzucana — nie', () => {
    expect(cpredChromeCarrierFits('melee', RESOLVED['weapon.heavy-melee'])).toBe(true);
    expect(cpredChromeCarrierFits('melee', RESOLVED['weapon.very-heavy-melee'])).toBe(false);
    expect(cpredChromeCarrierFits('melee', RESOLVED['weapon.heavy-pistol'])).toBe(false);
    expect(cpredChromeCarrierFits('ranged', RESOLVED['weapon.heavy-pistol'])).toBe(true);
    expect(cpredChromeCarrierFits('ranged', RESOLVED['weapon.assault-rifle'])).toBe(false);
    expect(cpredChromeCarrierFits('ranged', RESOLVED['weapon.grenade'])).toBe(false);
    expect(cpredChromeCarrierFits('ranged', null)).toBe(false);
  });

  it('lista kandydatów pomija cyberbroń, gołe ręce i broń, która nie pasuje', () => {
    const data = sheet({
      cyberware: [ARM, LAUNCHER],
      weapons: [
        weapon('w-katana', 'weapon.heavy-melee'),
        weapon('w-zweihander', 'weapon.very-heavy-melee'),
        weapon('w-pistol', 'weapon.heavy-pistol'),
      ],
    });
    expect(cpredChromeCarrierCandidates(data.weapons, 'melee', resolve).map((r) => r.id)).toEqual([
      'w-katana',
    ]);
    expect(cpredChromeCarrierCandidates(data.weapons, 'ranged', resolve).map((r) => r.id)).toEqual([
      'w-pistol',
    ]);
  });

  it('montaż przenosi wiersz broni do ręki z dodatkami, nabojami i stemplem; z rąk wypada', () => {
    const pistol = weapon('w-pistol', 'weapon.heavy-pistol', {
      ammoCurrent: 5,
      ammoMax: 8,
      attachmentIds: ['attachment.smartgun-link'],
      upgrade: 'damage',
      notes: 'po dziadku',
    });
    const data = sheet({
      cyberware: [ARM, GUN],
      weapons: [pistol],
      drawnWeaponRowIds: ['w-pistol'],
    });
    const mounted = cpredMountChromeCarrier(data, 'cw-gun', 'w-pistol', resolve);
    expect(mounted.ok).toBe(true);
    if (!mounted.ok) return;
    const next = normalizeCharacterData(mounted.data);
    const row = next.weapons.find((w) => w.id === cpredChromeWeaponRowId('cw-gun'));
    expect(row).toMatchObject({
      name: 'w-pistol',
      compendiumId: 'weapon.heavy-pistol',
      ammoCurrent: 5,
      attachmentIds: ['attachment.smartgun-link'],
      upgrade: 'damage',
      notes: 'po dziadku',
      chromeWeapon: 'wysuwana-bron-dystansowa',
    });
    expect(next.weapons.some((w) => w.id === 'w-pistol')).toBe(false);
    expect(next.drawnWeaponRowIds).toEqual([]);
    // Normalizacja niczego nie zmienia przy drugim odczycie.
    expect(normalizeCharacterData(next).weapons).toEqual(next.weapons);
  });

  it('broń w ręce zostaje sobą: jakość i gniazda, ale jednoręczna, ukryta i z dodatkami na stałe', () => {
    const resolved = cpredChromeWeaponResolved(RESOLVED['weapon.heavy-pistol']!, {
      chromeWeapon: 'wysuwana-bron-dystansowa',
    });
    expect(resolved).toMatchObject({
      hands: 1,
      concealable: true,
      attachmentSlots: 3,
      quality: 'excellent',
      attachmentsFixed: true,
    });
  });

  it('montaż odmawia broni dwuręcznej, cudzego wszczepu i nieznanego wiersza', () => {
    const data = sheet({
      cyberware: [ARM, BLADE, LAUNCHER],
      weapons: [weapon('w-zweihander', 'weapon.very-heavy-melee')],
    });
    expect(cpredMountChromeCarrier(data, 'cw-blade', 'w-zweihander', resolve)).toEqual({
      ok: false,
      error: 'CARRIER_WEAPON_DOES_NOT_FIT',
    });
    expect(cpredMountChromeCarrier(data, 'cw-gl', 'w-zweihander', resolve)).toEqual({
      ok: false,
      error: 'NOT_A_CARRIER',
    });
    expect(cpredMountChromeCarrier(data, 'cw-blade', 'nie-ma', resolve)).toEqual({
      ok: false,
      error: 'CARRIER_WEAPON_NOT_FOUND',
    });
    const chromeRow = cpredChromeWeaponRowId('cw-gl');
    expect(cpredMountChromeCarrier(data, 'cw-blade', chromeRow, resolve)).toEqual({
      ok: false,
      error: 'CARRIER_WEAPON_NOT_FOUND',
    });
  });

  it('wyjęty wszczep oddaje broń jako zwykły wiersz pod stałym id', () => {
    const katana = weapon('w-katana', 'weapon.heavy-melee', { upgrade: 'damage' });
    const data = sheet({ cyberware: [ARM, BLADE], weapons: [katana] });
    const mounted = cpredMountChromeCarrier(data, 'cw-blade', 'w-katana', resolve);
    if (!mounted.ok) throw new Error(mounted.error);
    const removed = mergeCharacterData(normalizeCharacterData(mounted.data), {
      cyberware: [ARM],
    });
    const back = removed.weapons.find((w) => w.id === 'cw-blade-bron');
    expect(back).toMatchObject({
      name: 'w-katana',
      compendiumId: 'weapon.heavy-melee',
      upgrade: 'damage',
    });
    expect(back?.chromeWeapon).toBeUndefined();
    expect(removed.weapons.some((w) => w.id.startsWith('chrome:'))).toBe(false);
    // Wiersz wrócił na listę broni — można go dobyć, oddać i sprzedać.
    expect(cpredInventoryView(removed).some((view) => view.rowId === 'cw-blade-bron')).toBe(true);
  });

  it('bez broni wszczep nie ma wiersza (montaż bez wyboru nie istnieje)', () => {
    const data = sheet({ cyberware: [ARM, BLADE] });
    expect(data.weapons.some((w) => w.id === cpredChromeWeaponRowId('cw-blade'))).toBe(false);
  });
});

describe('etap 79e2 — Wysuwana tarcza (REK-18, G4)', () => {
  const bulletproof = (id: string, spCurrent: number): CpredArmorRow => ({
    id,
    name: 'Tarcza kuloodporna',
    notes: '',
    compendiumId: 'armor.bulletproof-shield',
    sp: 10,
    spCurrent,
    location: 'shield',
    equipped: false,
  });

  it('wszczep w ciele daje złożoną tarczę OB 10; wyjęty — tarcza znika', () => {
    const data = sheet({ cyberware: [ARM, SHIELD] });
    const row = data.armor.find((a) => a.id === 'chrome:cw-sh');
    expect(row).toMatchObject({
      name: 'Wysuwana tarcza',
      location: 'shield',
      sp: CPRED_CHROME_SHIELD_SP,
      spCurrent: CPRED_CHROME_SHIELD_SP,
      equipped: false,
    });
    expect(cpredHandsBusy(data)).toBe(0);
    const removed = mergeCharacterData(data, { cyberware: [ARM] });
    expect(removed.armor.some((a) => a.id === 'chrome:cw-sh')).toBe(false);
  });

  it('rozłożona zajmuje rękę; uszkodzenie i stan złożenia zostają przy odczycie', () => {
    const data = sheet({ cyberware: [ARM, SHIELD] });
    const deployed = mergeCharacterData(data, {
      armor: data.armor.map((a) =>
        a.id === 'chrome:cw-sh' ? { ...a, equipped: true, spCurrent: 4 } : a,
      ),
    });
    expect(deployed.armor.find((a) => a.id === 'chrome:cw-sh')).toMatchObject({
      equipped: true,
      spCurrent: 4,
    });
    expect(cpredHandsBusy(deployed)).toBe(1);
    // Czytnik karty gubi `equipped: true` („brak pola — założona”) — rozłożona zostaje rozłożona.
    const reread = parseCharacterData(
      JSON.stringify(deployed),
      buildCpredRegistry({ skills: [] }, { roles: [] }),
    );
    expect(reread.armor.find((a) => a.id === 'chrome:cw-sh')?.equipped).toBe(true);
  });

  it('bez PW ani się nie rozkłada, ani nie składa (SHIELD_BROKEN); zwykła tarcza bez PW — tak', () => {
    const data = sheet({ cyberware: [ARM, SHIELD], armor: [bulletproof('a-bp', 0)] });
    const broken = { ...data.armor.find((a) => a.id === 'chrome:cw-sh')!, spCurrent: 0 };
    expect(cpredArmorWearProblem(data.armor, broken, 'wear', false)).toBe('SHIELD_BROKEN');
    expect(cpredArmorWearProblem(data.armor, { ...broken, equipped: true }, 'remove', true)).toBe(
      'SHIELD_BROKEN',
    );
    expect(
      cpredArmorWearProblem(
        data.armor,
        data.armor.find((a) => a.id === 'a-bp')!,
        'wear',
        false,
      ),
    ).toBeNull();
  });

  it('nie jest przedmiotem: poza Wymianą, łupem i łatą gracza', () => {
    const data = sheet({ cyberware: [ARM, SHIELD] });
    expect(cpredInventoryView(data).some((view) => view.rowId === 'chrome:cw-sh')).toBe(false);
    expect(cpredTakeRows(data, [{ list: 'armor', rowId: 'chrome:cw-sh' }])).toEqual({
      ok: false,
      error: 'ITEM_NOT_FOUND',
    });
    expect(cpredPlayerItemPatchProblem(data, { armor: [] })).toBe('ITEM_LOCKED');
    expect(
      cpredPlayerItemPatchProblem(data, {
        armor: data.armor.map((a) => ({ ...a, equipped: true })),
      }),
    ).toBe('ITEM_LOCKED');
  });

  it('wymiana: ręka bierze liczby Tarczy kuloodpornej, zużyta wraca odłożona', () => {
    const data = sheet({ cyberware: [ARM, SHIELD], armor: [bulletproof('a-bp', 10)] });
    const worn = mergeCharacterData(data, {
      armor: data.armor.map((a) =>
        a.id === 'chrome:cw-sh' ? { ...a, spCurrent: 2, equipped: true } : a,
      ),
    });
    expect(cpredChromeShieldSwapCandidates(worn.armor).map((a) => a.id)).toEqual(['a-bp']);
    const swapped = cpredSwapChromeShield(worn, 'chrome:cw-sh', 'a-bp');
    if (!swapped.ok) throw new Error(swapped.error);
    const next = normalizeCharacterData(swapped.data);
    expect(next.armor.find((a) => a.id === 'chrome:cw-sh')).toMatchObject({
      spCurrent: 10,
      equipped: true,
    });
    expect(next.armor.find((a) => a.id === 'a-bp')).toMatchObject({
      spCurrent: 2,
      equipped: false,
    });
    expect(cpredSwapChromeShield(worn, 'chrome:cw-sh', 'chrome:cw-sh')).toEqual({
      ok: false,
      error: 'NOT_A_BULLETPROOF_SHIELD',
    });
    expect(cpredSwapChromeShield(worn, 'a-bp', 'a-bp')).toEqual({
      ok: false,
      error: 'CHROME_SHIELD_NOT_FOUND',
    });
  });
});

describe('etap 79e2 — Cyberdek (REK-03)', () => {
  const entries: CompendiumEntry[] = [
    { id: 'gear.dek-7', name: 'Dek zwykły', category: 'gear', cost: 500, deckSlots: 7 },
    { id: 'gear.dek-5', name: 'Dek tani', category: 'gear', cost: 100, deckSlots: 5 },
  ];
  const lookup = (id: string) => entries.find((entry) => entry.id === id);
  let counter = 0;
  const makeId = () => `id${(counter += 1)}`;
  const deckRow = (id: string, compendiumId: string) => ({
    id,
    name: lookup(compendiumId)!.name,
    notes: '',
    compendiumId,
    qty: 1,
  });
  const program = {
    id: 'p-1',
    name: 'Miecz',
    notes: '',
    compendiumId: 'program.miecz',
    kind: 'program' as const,
    slotCost: 1,
  };

  it('dek z plecaka wchodzi w rękę z gniazdem więcej; odpiąć ani podmienić go nie można', () => {
    const data = sheet({
      cyberware: [ARM, DECK],
      gear: [deckRow('g-dek', 'gear.dek-7'), deckRow('g-tani', 'gear.dek-5')],
    });
    expect(cpredBuildInDeckOptions(data, lookup).map((o) => o.source)).toEqual(['g-dek', 'g-tani']);
    const built = cpredBuildInDeck(data, 'cw-deck', 'g-dek', lookup, makeId);
    if (!built.ok) throw new Error(built.error);
    expect(built.data.cyberdeck).toMatchObject({
      name: 'Dek zwykły',
      slots: 8,
      builtIn: 'cw-deck',
    });
    expect(built.data.gear.map((g) => g.id)).toEqual(['g-tani']);
    expect(cpredUnplugDeck(built.data, makeId)).toEqual({ ok: false, error: 'DECK_BUILT_IN' });
    expect(cpredPlugDeck(built.data, 'g-tani', lookup, makeId)).toEqual({
      ok: false,
      error: 'DECK_BUILT_IN',
    });
    expect(cpredBuildInDeckOptions(built.data, lookup)).toEqual([]);
    // Odczyt karty zostawia wbudowany dek, póki wszczep jest w ciele.
    expect(normalizeCharacterData(built.data).cyberdeck?.builtIn).toBe('cw-deck');
  });

  it('podpięty dek wchodzi w rękę razem z Programami', () => {
    const data = sheet({
      cyberware: [ARM, DECK],
      cyberdeck: { compendiumId: 'gear.dek-5', name: 'Dek tani', slots: 5, installed: [program] },
    });
    expect(cpredBuildInDeckOptions(data, lookup)).toEqual([
      { source: CPRED_PLUGGED_DECK_SOURCE, label: 'Dek tani (podpięty)' },
    ]);
    const built = cpredBuildInDeck(data, 'cw-deck', CPRED_PLUGGED_DECK_SOURCE, lookup, makeId);
    if (!built.ok) throw new Error(built.error);
    expect(built.data.cyberdeck).toMatchObject({ slots: 6, builtIn: 'cw-deck' });
    expect(built.data.cyberdeck?.installed.map((p) => p.id)).toEqual(['p-1']);
  });

  it('wyjęcie Cyberdeku niszczy dek, a Programy lądują w Wyposażeniu', () => {
    const data = sheet({
      cyberware: [ARM, DECK],
      cyberdeck: { name: 'Dek tani', slots: 6, installed: [program], builtIn: 'cw-deck' },
    });
    const gone = cpredDestroyBuiltInDeck(data, 'cw-deck', makeId);
    if (!gone.ok) throw new Error(gone.error);
    expect(gone.destroyed).toBe('Dek tani');
    expect(gone.data.cyberdeck).toBeNull();
    expect(gone.data.gear.map((g) => g.compendiumId)).toEqual(['program.miecz']);
    // Inny wszczep niczego nie niszczy.
    expect(cpredDestroyBuiltInDeck(data, 'cw-arm', makeId)).toEqual({ ok: true, data });
  });

  it('dek „wbudowany” we wszczep, którego nie ma w ciele, odczyt robi zwykłym podpiętym', () => {
    const data = sheet({
      cyberware: [ARM],
      cyberdeck: { name: 'Dek tani', slots: 6, installed: [], builtIn: 'cw-deck' },
    });
    expect(data.cyberdeck?.builtIn).toBeUndefined();
    expect(data.cyberdeck?.slots).toBe(6);
  });
});

describe('etap 79e2 — okno Medyka: wybór przed zapłatą', () => {
  const registry = buildCpredRegistry(
    { skills: [{ id: 'medicine', name: 'Medycyna', stat: 'tech' }] },
    { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
  );
  const cyberEntry = (id: string, name: string): CompendiumEntry =>
    ({
      id,
      name,
      category: 'cyberware',
      type: 'cyberlimb',
      install: 'clinic',
      cost: 500,
      humanityLoss: '2k6',
      slotCost: 2,
      limb: 'arm',
    }) as CompendiumEntry;
  const shelf = [
    { entry: cyberEntry('cyberware.wysuwana-bron-biala', 'Wysuwana broń biała'), price: 5000 },
    { entry: cyberEntry('cyberware.cyberdek', 'Cyberdek'), price: 5000 },
  ] as never;
  const entryOf = (id: string) =>
    id === 'gear.dek-7'
      ? ({ id, name: 'Dek', category: 'gear', cost: 500, deckSlots: 7 } as CompendiumEntry)
      : undefined;

  it('bez broni i deku pozycje stoją wyszarzone z własnym powodem', () => {
    const patient = sheet({ cyberware: [{ ...ARM, bodySlot: 'armRight' }] as CpredCyberwareRow[] });
    const offer = cpredChromeOffer(patient, patient, shelf, registry, entryOf, {
      resolveWeaponRow: resolve,
    });
    const [blade, deck] = offer.items;
    expect(blade?.builtIn).toEqual({ kind: 'melee', options: [] });
    expect(blade?.blocked).toBe('NO_MELEE_TO_BUILD_IN');
    expect(deck?.builtIn).toEqual({ kind: 'deck', options: [] });
    expect(deck?.blocked).toBe('NO_DECK_TO_BUILD_IN');
  });

  it('z kataną i dekiem — opcje do wyboru, a wybór jest obowiązkowy', () => {
    const patient = sheet({
      cyberware: [{ ...ARM, bodySlot: 'armRight' }] as CpredCyberwareRow[],
      weapons: [weapon('w-katana', 'weapon.heavy-melee')],
      gear: [{ id: 'g-dek', name: 'Dek', notes: '', compendiumId: 'gear.dek-7', qty: 1 }],
    });
    const offer = cpredChromeOffer(patient, patient, shelf, registry, entryOf, {
      resolveWeaponRow: resolve,
    });
    const [blade, deck] = offer.items;
    expect(blade?.blocked).toBeUndefined();
    expect(blade?.builtIn?.options).toEqual([{ id: 'w-katana', label: 'w-katana' }]);
    expect(deck?.builtIn?.options).toEqual([{ id: 'g-dek', label: 'Dek' }]);
    expect(cpredChromeBuiltInChoice(blade?.builtIn, undefined)).toEqual({
      ok: false,
      error: 'BUILT_IN_REQUIRED',
    });
    expect(cpredChromeBuiltInChoice(blade?.builtIn, 'g-dek')).toEqual({
      ok: false,
      error: 'BUILT_IN_MISMATCH',
    });
    expect(cpredChromeBuiltInChoice(blade?.builtIn, 'w-katana')).toEqual({
      ok: true,
      source: 'w-katana',
    });
    // Pozycja bez `builtIn` nie bierze niczego.
    expect(cpredChromeBuiltInChoice(undefined, undefined)).toEqual({ ok: true, source: undefined });
    expect(cpredChromeBuiltInChoice(undefined, 'w-katana')).toEqual({
      ok: false,
      error: 'BUILT_IN_MISMATCH',
    });
  });
});

describe('etap 79e2 — ręce', () => {
  it('broń z ręki nie jest dobyta i nie liczy się w rękach', () => {
    const data = sheet({
      cyberware: [ARM, GUN],
      weapons: [weapon('w-pistol', 'weapon.heavy-pistol')],
    });
    const mounted = cpredMountChromeCarrier(data, 'cw-gun', 'w-pistol', resolve);
    if (!mounted.ok) throw new Error(mounted.error);
    const next = normalizeCharacterData(mounted.data);
    expect(cpredDrawnWeapons(next)).toEqual([]);
    expect(cpredHandsBusy(next)).toBe(0);
  });
});
