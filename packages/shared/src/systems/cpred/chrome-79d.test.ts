import { describe, expect, it } from 'vitest';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  parseCharacterData,
  readCpredKnownChips,
  type CpredCharacterData,
  type CpredCyberwareRow,
} from './character.js';
import { cpredChromeOffer, cpredChromeSlotLabel, cyberwareRemovalBlock } from './chromeclinic.js';
import { cpredChromeFit, cpredChromeFitBody } from './chromefit.js';
import { cpredChipKey } from './chromestats.js';
import type { CompendiumEntry, CyberwareEntry } from './compendium.js';
import {
  CYBERWARE_INJURY_BOXES,
  cyberwareBodyWindows,
  cyberwareCapacity,
  cyberwareFitsSpot,
  cyberwareInBioLimb,
  cyberwareInstallRefusal,
  cyberwareInstallRefusalMessage,
  cyberwareInstallationFrom,
  type CyberwareBodySlot,
  type CyberwareInstallation,
} from './cyberware.js';
import { cpredLandInGear } from './inventory.js';
import { CPRED_ACTIONS, CPRED_ACTION_CHIP } from './turn.js';

/**
 * Etap 79d1 — błędy chromu z bramki MG (04.12): B3 (opcja jedyna w kończynie
 * biologicznej, #91), B4 (pamięć czipów, #92), B5 (System nasłuchowy, #93),
 * G8 (Rana Krytyczna zamyka pudełko) i G17 (Akcja czipu w katalogu Akcji).
 * Wpisy wymyślone na wzór tabel — bez opisów z podręcznika.
 */

function chrome(id: string, patch: Partial<CyberwareEntry>): CyberwareEntry {
  return { id, name: id, category: 'cyberware', cost: 500, humanityLoss: '2k6', ...patch };
}

function fitted(entry: CyberwareEntry, bodySlot?: CyberwareBodySlot): CyberwareInstallation {
  return { ...cyberwareInstallationFrom(entry), ...(bodySlot ? { bodySlot } : {}) };
}

let rowSeq = 0;
function sheetRow(entry: CyberwareEntry, bodySlot?: CyberwareBodySlot): CpredCyberwareRow {
  rowSeq += 1;
  return {
    id: `r${rowSeq}`,
    name: entry.name,
    notes: '',
    compendiumId: entry.id,
    ...fitted(entry, bodySlot),
  };
}

const cyberarm = chrome('cyberware.cyberreka', {
  name: 'Cyberręka',
  type: 'cyberlimb',
  install: 'hospital',
  foundation: true,
  slots: 4,
  limb: 'arm',
});
const cyberleg = chrome('cyberware.cybernoga', {
  name: 'Cybernoga',
  type: 'cyberlimb',
  install: 'hospital',
  foundation: true,
  slots: 3,
  limb: 'leg',
});
const claws = chrome('cyberware.pazury', {
  name: 'Pazury',
  type: 'cyberlimb',
  install: 'clinic',
  limb: 'arm',
  bioLimb: true,
});
const standardHand = chrome('cyberware.standardowa-dlon', {
  name: 'Standardowa dłoń',
  type: 'cyberlimb',
  install: 'clinic',
  limb: 'arm',
  slotCost: 0,
  bioLimb: true,
});
const camera = chrome('cyberware.kamera-naramienna', {
  name: 'Kamera naramienna',
  type: 'cyberlimb',
  install: 'clinic',
  limb: 'arm',
  slotCost: 2,
});
const footClaw = chrome('cyberware.stopaszpon', {
  name: 'Stopaszpon',
  type: 'cyberlimb',
  install: 'clinic',
  limb: 'leg',
  bioLimb: true,
});
const cybereye = chrome('cyberware.cyberoko', {
  name: 'Cyberoko',
  type: 'cyberoptics',
  install: 'clinic',
  foundation: true,
  slots: 3,
});
const audioSuite = chrome('cyberware.zestaw-cyberaudio', {
  name: 'Zestaw cyberaudio',
  type: 'cyberaudio',
  install: 'clinic',
  foundation: true,
  slots: 3,
});
const audioOption = (n: number) =>
  chrome(`cyberware.audio-${n}`, {
    name: `Opcja audio ${n}`,
    type: 'cyberaudio',
    install: 'clinic',
  });
const audioHarness = chrome('cyberware.system-nasluchowy', {
  name: 'System nasłuchowy',
  type: 'borgware',
  install: 'clinic',
  slotCost: 0,
  extraSlots: 5,
  extraSlotsFamily: 'cyberaudio',
});
const neuralLink = chrome('cyberware.sprzeg-neuralny', {
  name: 'Sprzęg neuralny',
  type: 'neuralware',
  install: 'clinic',
  foundation: true,
  slots: 5,
});

describe('79d1 B3 (#91): opcja jedyna w ręce lub nodze biologicznej', () => {
  it('Pazury wchodzą w pustą rękę, a nie w nogę ani bez pudełka', () => {
    expect(cyberwareInstallRefusal([], claws, 'armRight')).toBe(null);
    expect(cyberwareInstallRefusal([], claws, 'armLeft')).toBe(null);
    expect(cyberwareInstallRefusal([], claws)).toBe('MISSING_FOUNDATION');
    expect(cyberwareInstallRefusal([], footClaw, 'legLeft')).toBe(null);
  });

  it('ręka biologiczna mieści jedną opcję; Standardowa dłoń się nie liczy', () => {
    const body = [fitted(claws, 'armLeft')];
    expect(cyberwareInstallRefusal(body, claws, 'armLeft')).toBe('BIO_LIMB_FULL');
    expect(cyberwareInstallRefusal(body, standardHand, 'armLeft')).toBe(null);
    expect(cyberwareInstallRefusal(body, claws, 'armRight')).toBe(null);
    const withHand = [fitted(standardHand, 'armRight')];
    expect(cyberwareInstallRefusal(withHand, claws, 'armRight')).toBe(null);
  });

  it('opcja bez `bioLimb` dalej wymaga cyberręki', () => {
    expect(cyberwareInstallRefusal([], camera, 'armRight')).toBe('MISSING_FOUNDATION');
    expect(cyberwareInstallRefusal([fitted(claws, 'armRight')], camera, 'armRight')).toBe(
      'MISSING_FOUNDATION',
    );
  });

  it('Pazury w ręce biologicznej nie zajmują gniazd cyberręki w drugiej ręce', () => {
    const body = [
      fitted(cyberarm, 'armRight'),
      fitted(camera, 'armRight'),
      fitted(camera, 'armRight'),
      fitted(claws, 'armLeft'),
    ];
    expect(cyberwareInBioLimb(body[3]!, body)).toBe(true);
    // Prawa pełna (4 / 4), ale rodzina nie liczy Pazurów z lewej ręki.
    expect(cyberwareInstallRefusal(body, claws, 'armRight')).toBe('NO_SLOTS_HERE');
    const limbs = cyberwareCapacity(body).find((row) => row.type === 'cyberlimb')!;
    expect(limbs).toMatchObject({ capacity: 5, used: 5, missingFoundation: false });
    expect(limbs.places!.find((place) => place.slot === 'armLeft')).toMatchObject({
      capacity: 1,
      used: 1,
      missingFoundation: false,
      bio: true,
    });
  });

  it('cyberręka wchodzi w rękę biologiczną z Pazurami — Pazury zostają w niej opcją', () => {
    const body = [fitted(claws, 'armLeft')];
    expect(cyberwareInstallRefusal(body, cyberarm, 'armLeft')).toBe(null);
    const after = [...body, fitted(cyberarm, 'armLeft')];
    expect(cyberwareInBioLimb(after[0]!, after)).toBe(false);
    const place = cyberwareCapacity(after)
      .find((row) => row.type === 'cyberlimb')!
      .places!.find((row) => row.slot === 'armLeft')!;
    expect(place).toMatchObject({ capacity: 4, used: 1, missingFoundation: false });
    expect(place.bio).toBeUndefined();
  });

  it('okno sylwetki: „Lewa ręka (biologiczna)” z jedną kratką, bez „nie ma w czym”', () => {
    const { windows } = cyberwareBodyWindows([sheetRow(claws, 'armLeft')]);
    const left = windows.find((window) => window.id === 'armLeft')!;
    expect(left).toMatchObject({
      label: 'Lewa ręka (biologiczna)',
      bio: true,
      capacity: 1,
      used: 1,
      free: 0,
      overflow: 0,
      missingFoundation: false,
    });
    expect(left.items).toHaveLength(1);
    expect(windows.find((window) => window.id === 'armRight')!.label).toBe('Prawa cyberręka');
  });

  it('„+” pustej kończyny pokazuje podstawę i opcję `bioLimb`, nie inne opcje', () => {
    const spot = { window: 'armRight' as const, kind: 'foundation' as const };
    expect(cyberwareFitsSpot(cyberarm, spot)).toBe(true);
    expect(cyberwareFitsSpot(claws, spot)).toBe(true);
    expect(cyberwareFitsSpot(camera, spot)).toBe(false);
    expect(cyberwareFitsSpot(footClaw, spot)).toBe(false);
  });

  it('okno Medyka: pudełko biologiczne podpisane po ludzku, cyberręka bez zmian', () => {
    const patient: CpredCharacterData = {
      ...createDefaultCharacterData(),
      gear: [{ id: 'g1', name: 'Pazury', notes: '', compendiumId: claws.id, qty: 1 }],
      cyberware: [sheetRow(cyberarm, 'armRight')],
    };
    const doctor: CpredCharacterData = {
      ...createDefaultCharacterData(),
      roleId: 'medtech',
      roleAbilityRank: 8,
      medicine: { surgery: 4, pharma: 0, cryo: 0 },
      medicalService: true,
    };
    const registry = buildCpredRegistry(
      { skills: [] },
      { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
    );
    const entries = new Map<string, CompendiumEntry>([[claws.id, claws]]);
    const offer = cpredChromeOffer(patient, doctor, [], registry, (id) => entries.get(id));
    const item = offer.items.find((entry) => entry.id === `gear:${claws.id}`)!;
    expect(item.blocked).toBeUndefined();
    expect(item.slots!.map(cpredChromeSlotLabel)).toEqual([
      'Prawa cyberręka (4/4 wolne)',
      'Lewa ręka (biologiczna, 1 wolne)',
    ]);
  });

  it('werdykt przed zakupem: Pazury bez cyberręki pasują', () => {
    const body = cpredChromeFitBody([], [], [cyberarm, claws]);
    expect(cpredChromeFit(body, claws)).toMatchObject({ verdict: 'fits', ok: true });
    const full = cpredChromeFitBody(
      [fitted(claws, 'armRight'), fitted(claws, 'armLeft')],
      [],
      [cyberarm, claws],
    );
    expect(cpredChromeFit(full, claws)).toMatchObject({ verdict: 'noSlots', ok: false });
  });
});

describe('79d1 B5 (#93): System nasłuchowy dokłada gniazda cyberaudio', () => {
  it('pojemność cyberaudio 3 + 5, a bez zestawu nic nie daje', () => {
    const body = [fitted(audioSuite, 'cyberaudio'), fitted(audioHarness)];
    expect(cyberwareCapacity(body).find((row) => row.type === 'cyberaudio')).toMatchObject({
      capacity: 8,
    });
    expect(cyberwareInstallRefusal([fitted(audioHarness)], audioOption(1), 'cyberaudio')).toBe(
      'MISSING_FOUNDATION',
    );
  });

  it('dwa systemy nie sumują się (takiego ma się jeden)', () => {
    const body = [fitted(audioSuite, 'cyberaudio'), fitted(audioHarness), fitted(audioHarness)];
    expect(cyberwareCapacity(body).find((row) => row.type === 'cyberaudio')!.capacity).toBe(8);
  });

  it('wyjęcie systemu, gdy opcje zajmują jego gniazda — najpierw opcje', () => {
    const suite = sheetRow(audioSuite, 'cyberaudio');
    const harness = sheetRow(audioHarness);
    const options = [1, 2, 3, 4].map((n) => sheetRow(audioOption(n), 'cyberaudio'));
    expect(cyberwareRemovalBlock([suite, harness, ...options], harness.id)).toBe('HAS_OPTIONS');
    expect(cyberwareRemovalBlock([suite, harness, ...options.slice(0, 3)], harness.id)).toBe(null);
  });

  it('okno sylwetki cyberaudio ma osiem kratek', () => {
    const { windows } = cyberwareBodyWindows([
      sheetRow(audioSuite, 'cyberaudio'),
      sheetRow(audioHarness),
      sheetRow(audioOption(1), 'cyberaudio'),
    ]);
    expect(windows.find((window) => window.id === 'cyberaudio')).toMatchObject({
      capacity: 8,
      used: 1,
      free: 7,
    });
  });
});

describe('79d1 G8: Rana Krytyczna zamyka swoje pudełko', () => {
  const brokenArm = [{ id: 'injury.body-zlamana-reka' }];

  it('złamana ręka blokuje obie ręce (rana nie ma strony), nogi i oczy nie', () => {
    const body = [fitted(cyberarm, 'armRight')];
    expect(cyberwareInstallRefusal(body, camera, 'armRight', brokenArm)).toBe('CRITICAL_INJURY');
    expect(cyberwareInstallRefusal([], cyberarm, 'armLeft', brokenArm)).toBe('CRITICAL_INJURY');
    expect(cyberwareInstallRefusal([], claws, 'armLeft', brokenArm)).toBe('CRITICAL_INJURY');
    expect(cyberwareInstallRefusal([], cyberleg, 'legLeft', brokenArm)).toBe(null);
    expect(cyberwareInstallRefusal([], cybereye, 'eyeLeft', brokenArm)).toBe(null);
  });

  it('oko, ucho i mózg — swoje pudełka; rana spoza tabeli i bez pudełka — nic', () => {
    expect(
      cyberwareInstallRefusal([], cybereye, 'eyeRight', [{ id: 'injury.head-utrata-oka' }]),
    ).toBe('CRITICAL_INJURY');
    expect(
      cyberwareInstallRefusal([], audioSuite, 'cyberaudio', [{ id: 'injury.head-uraz-ucha' }]),
    ).toBe('CRITICAL_INJURY');
    expect(
      cyberwareInstallRefusal([], neuralLink, 'neural', [{ id: 'injury.head-uraz-mozgu' }]),
    ).toBe('CRITICAL_INJURY');
    expect(cyberwareInstallRefusal([], cyberarm, 'armLeft', [{ id: 'gm.wlasna-rana' }])).toBe(null);
    expect(cyberwareInstallRefusal([], cyberarm, undefined, brokenArm)).toBe(null);
  });

  it('każda rana z tabeli wskazuje istniejące pudełka; zdanie odmowy mówi o leczeniu', () => {
    for (const boxes of Object.values(CYBERWARE_INJURY_BOXES))
      expect(boxes.length).toBeGreaterThan(0);
    expect(cyberwareInstallRefusalMessage('CRITICAL_INJURY', 'armLeft')).toMatch(/wyleczyć/);
  });

  it('okno Medyka: pudełka ręki odmawiają, pozycja wyszarzona', () => {
    const patient: CpredCharacterData = {
      ...createDefaultCharacterData(),
      gear: [{ id: 'g1', name: 'Cyberręka', notes: '', compendiumId: cyberarm.id, qty: 1 }],
      criticalInjuries: [{ id: 'injury.body-odcieta-reka', name: 'Odcięta ręka', effect: '' }],
    };
    const doctor: CpredCharacterData = {
      ...createDefaultCharacterData(),
      roleId: 'medtech',
      roleAbilityRank: 8,
      medicine: { surgery: 4, pharma: 0, cryo: 0 },
      medicalService: true,
    };
    const registry = buildCpredRegistry(
      { skills: [] },
      { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
    );
    const offer = cpredChromeOffer(patient, doctor, [], registry, (id) =>
      id === cyberarm.id ? cyberarm : undefined,
    );
    const item = offer.items.find((entry) => entry.id === `gear:${cyberarm.id}`)!;
    expect(item.blocked).toBe('CRITICAL_INJURY');
    expect(item.slots!.every((slot) => slot.refusal === 'CRITICAL_INJURY')).toBe(true);
  });
});

describe('79d1 B4 (#92): pamięć czipów', () => {
  it('klucz: wpis, a Czip Umiejętności — wpis i Umiejętność', () => {
    expect(
      cpredChipKey({ name: 'Czip pamięci', compendiumId: 'cyberware.czip-pamieci', chip: true }),
    ).toBe('cyberware.czip-pamieci');
    expect(
      cpredChipKey({
        name: 'Czip Umiejętności',
        compendiumId: 'cyberware.czip-umiejetnosci',
        chip: true,
        skillId: 'handgun',
      }),
    ).toBe('cyberware.czip-umiejetnosci|handgun');
    // Bez Umiejętności nie wiadomo, co się wkłada — zawsze UC.
    expect(
      cpredChipKey({
        name: 'Czip Umiejętności',
        compendiumId: 'cyberware.czip-umiejetnosci',
        chip: true,
      }),
    ).toBe(null);
    // Nie czip, czip bez wpisu.
    expect(cpredChipKey({ name: 'Kerenzikov', compendiumId: 'cyberware.kerenzikov' })).toBe(null);
    expect(cpredChipKey({ name: 'Czip', chip: true })).toBe(null);
  });

  it('karta czyta pamięć bez powtórzeń i śmieci', () => {
    expect(readCpredKnownChips(['a', 'a', 7, '', 'b'])).toEqual(['a', 'b']);
    expect(readCpredKnownChips('a')).toEqual([]);
    expect(createDefaultCharacterData().knownChips).toEqual([]);
  });

  it('czip w Wyposażeniu niesie Umiejętność; różne Umiejętności się nie sklejają', () => {
    const registry = buildCpredRegistry(
      { skills: [{ id: 'handgun', name: 'Broń krótka', stat: 'ref' }] },
      { roles: [] },
    );
    const parsed = parseCharacterData(
      JSON.stringify({
        ...createDefaultCharacterData(),
        knownChips: ['cyberware.czip-umiejetnosci|handgun'],
        gear: [
          {
            id: 'g1',
            name: 'Czip Umiejętności',
            notes: '',
            qty: 1,
            compendiumId: 'cyberware.czip-umiejetnosci',
            skillId: 'handgun',
          },
          // Na zwykłym przedmiocie Umiejętność odpada.
          { id: 'g2', name: 'Łom', notes: '', qty: 1, skillId: 'handgun' },
        ],
      }),
      registry,
    );
    expect(parsed.knownChips).toEqual(['cyberware.czip-umiejetnosci|handgun']);
    expect(parsed.gear[0]!.skillId).toBe('handgun');
    expect(parsed.gear[1]!.skillId).toBeUndefined();

    const fresh = {
      id: 'x',
      name: 'Czip Umiejętności',
      notes: '',
      qty: 1,
      compendiumId: 'cyberware.czip-umiejetnosci',
    };
    const landed = cpredLandInGear(parsed, [fresh], () => 'g3')!;
    expect(landed.gear.filter((row) => row.compendiumId === fresh.compendiumId)).toHaveLength(2);
  });
});

describe('79d1 G17: czip w walce za Akcję', () => {
  it('katalog Akcji zna „Czip” za Akcję, obsługiwany poza paskiem', () => {
    expect(CPRED_ACTIONS.find((action) => action.id === CPRED_ACTION_CHIP)).toMatchObject({
      cost: 'action',
      handledElsewhere: true,
    });
  });
});

describe('79d2 B8 (#95): Czip Umiejętności w ofercie Medyka', () => {
  const skillChip = chrome('cyberware.czip-umiejetnosci', {
    name: 'Czip Umiejętności',
    type: 'neuralware',
    install: 'none',
    chip: true,
  });
  const otherChip = chrome('cyberware.czip-pamieci', {
    name: 'Czip pamięci',
    type: 'neuralware',
    install: 'none',
    chip: true,
  });
  const doctor: CpredCharacterData = {
    ...createDefaultCharacterData(),
    roleId: 'medtech',
    roleAbilityRank: 8,
    medicine: { surgery: 4, pharma: 0, cryo: 0 },
    medicalService: true,
  };
  const registry = buildCpredRegistry(
    { skills: [{ id: 'handgun', name: 'Broń krótka', stat: 'ref' }] },
    { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
  );
  const entries = new Map<string, CompendiumEntry>([
    [skillChip.id, skillChip],
    [otherChip.id, otherChip],
  ]);
  const offerFor = (patient: CpredCharacterData) =>
    cpredChromeOffer(
      patient,
      doctor,
      [
        { entry: skillChip, price: 5000 },
        { entry: otherChip, price: 5000 },
      ],
      registry,
      (id) => entries.get(id),
    );

  it('półka: Czip Umiejętności pyta o Umiejętność, inny czip — nie', () => {
    const offer = offerFor(createDefaultCharacterData());
    expect(offer.items.find((item) => item.id === `shelf:${skillChip.id}`)?.chipSkill).toEqual({
      recorded: [],
      blank: true,
    });
    expect(offer.items.find((item) => item.id === `shelf:${otherChip.id}`)?.chipSkill).toBe(
      undefined,
    );
  });

  it('plecak: nagrane Umiejętności i pusty czip zebrane z wierszy jednego wpisu', () => {
    const row = (id: string, skillId?: string) => ({
      id,
      name: 'Czip Umiejętności',
      notes: '',
      compendiumId: skillChip.id,
      qty: 1,
      ...(skillId ? { skillId } : {}),
    });
    const recordedOnly = offerFor({
      ...createDefaultCharacterData(),
      gear: [row('g1', 'handgun')],
    }).items.find((item) => item.id === `gear:${skillChip.id}`);
    expect(recordedOnly?.chipSkill).toEqual({ recorded: ['handgun'], blank: false });
    const both = offerFor({
      ...createDefaultCharacterData(),
      gear: [row('g1', 'handgun'), row('g2')],
    }).items.find((item) => item.id === `gear:${skillChip.id}`);
    expect(both?.chipSkill).toEqual({ recorded: ['handgun'], blank: true });
    expect(both?.qty).toBe(2);
  });

  it('wyjęcie: Czip Umiejętności z nazwą Umiejętności', () => {
    const patient: CpredCharacterData = {
      ...createDefaultCharacterData(),
      cyberware: [{ ...sheetRow(skillChip, 'neural'), skillId: 'handgun' }],
    };
    const item = offerFor(patient).items.find((entry) => entry.service === 'remove');
    expect(item?.label).toBe('Czip Umiejętności (Broń krótka)');
  });
});
