import { describe, expect, it } from 'vitest';
import { cpredAssortmentCyberware } from './assortment.js';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredRegistry,
} from './character.js';
import {
  cpredChromeBill,
  cpredChromeLabourPrice,
  cpredChromeOffer,
  cpredSurgeonOffers,
  cpredSurgeonTreatsHumanity,
  cyberwarePlayerPlugsIn,
  cyberwareRemovalBlock,
  type CpredChromeShelfEntry,
} from './chromeclinic.js';
import type { CompendiumEntry, CyberwareEntry } from './compendium.js';
import {
  CYBERWARE_INSTALL_COST,
  HUMANITY_THERAPY_DEFINITIONS,
  humanityMaxWith,
  type CyberwareBodySlot,
} from './cyberware.js';

/**
 * Chrom u Medyka (etap 77a): kto jest Medykiem-chirurgiem, oferta okna
 * „🦾 Cyborgizacje…” (półka, plecak, wyjęcie, terapia), rachunek za pozycję
 * i blokada wyjęcia podstawy z opcjami.
 */

const registry: CpredRegistry = buildCpredRegistry(
  { skills: [] },
  { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
);

function sheet(patch: Partial<CpredCharacterData> = {}): CpredCharacterData {
  const base = createDefaultCharacterData();
  return {
    ...base,
    stats: { ...base.stats, tech: 8, emp: 6 },
    humanityCurrent: 40,
    ...patch,
  };
}

/** Doktor Wróbel w pigułce: Chirurgia 4 pkt (poziom 8), Farmaceutyki 2, Kriosystemy 2. */
function surgeon(patch: Partial<CpredCharacterData> = {}): CpredCharacterData {
  return sheet({
    roleId: 'medtech',
    roleAbilityRank: 8,
    medicine: { surgery: 4, pharma: 2, cryo: 2 },
    medicalService: true,
    ...patch,
  });
}

const cyberarm: CyberwareEntry = {
  id: 'cw.arm',
  name: 'Cyberręka',
  category: 'cyberware',
  cost: 500,
  type: 'cyberlimb',
  install: 'hospital',
  foundation: true,
  slots: 4,
  limb: 'arm',
  humanityLoss: '2k6',
};
const claws: CyberwareEntry = {
  id: 'cw.claws',
  name: 'Pazury',
  category: 'cyberware',
  cost: 500,
  type: 'cyberlimb',
  install: 'clinic',
  limb: 'arm',
  humanityLoss: '2k6',
};
const biomonitor: CyberwareEntry = {
  id: 'cw.bio',
  name: 'Biomonitor',
  category: 'cyberware',
  cost: 100,
  type: 'internal',
  install: 'gallery',
};
const chip: CyberwareEntry = {
  id: 'cw.chip',
  name: 'Czip Umiejętności',
  category: 'cyberware',
  cost: 500,
  type: 'neuralware',
  install: 'none',
  chip: true,
};
const entries: CompendiumEntry[] = [cyberarm, claws, biomonitor, chip];
const entryOf = (id: string) => entries.find((entry) => entry.id === id);

let seq = 0;
function row(entry: CyberwareEntry, bodySlot?: CyberwareBodySlot): CpredCyberwareRow {
  seq += 1;
  return {
    id: `r${seq}`,
    name: entry.name,
    notes: '',
    compendiumId: entry.id,
    ...(entry.type ? { type: entry.type } : {}),
    ...(entry.install ? { install: entry.install } : {}),
    ...(entry.foundation ? { foundation: true, slots: entry.slots ?? 0 } : {}),
    ...(entry.limb ? { limb: entry.limb } : {}),
    ...(entry.chip ? { chip: true } : {}),
    ...(bodySlot ? { bodySlot } : {}),
  } as CpredCyberwareRow;
}

describe('kto jest Medykiem-chirurgiem', () => {
  it('NPC z Chirurgią i „Przyjmuje pacjentów”', () => {
    expect(cpredSurgeonOffers(surgeon(), registry, false)).toBe(true);
    expect(cpredSurgeonOffers(surgeon({ medicalService: false }), registry, false)).toBe(false);
  });

  it('Medyk gracza nie potrzebuje „Przyjmuje pacjentów”', () => {
    expect(cpredSurgeonOffers(surgeon({ medicalService: false }), registry, true)).toBe(true);
  });

  it('bez Chirurgii — nikt, nawet Medyk z Farmaceutykami', () => {
    expect(cpredSurgeonOffers(surgeon({ medicine: { pharma: 2 } }), registry, true)).toBe(false);
    expect(cpredSurgeonOffers(sheet({ medicalService: true }), registry, false)).toBe(false);
  });

  it('terapię prowadzi tylko Medyk z Technologią Medyczną', () => {
    expect(cpredSurgeonTreatsHumanity(surgeon(), registry)).toBe(true);
    expect(cpredSurgeonTreatsHumanity(surgeon({ medicine: { surgery: 4 } }), registry)).toBe(false);
  });
});

describe('czip „Bez operacji” gracz wkłada sam', () => {
  it('„Bez operacji” i stary wiersz czipu — tak; galeria i reszta — u Medyka', () => {
    expect(cyberwarePlayerPlugsIn(chip)).toBe(true);
    expect(cyberwarePlayerPlugsIn({ chip: true })).toBe(true);
    expect(cyberwarePlayerPlugsIn(biomonitor)).toBe(false);
    expect(cyberwarePlayerPlugsIn(claws)).toBe(false);
    expect(cyberwarePlayerPlugsIn({})).toBe(false);
  });
});

describe('wyjęcie: najpierw opcje, potem podstawa', () => {
  it('ręka z Pazurami w tym samym pudełku — odmowa; same Pazury — wolno', () => {
    const arm = row(cyberarm, 'armRight');
    const blade = row(claws, 'armRight');
    expect(cyberwareRemovalBlock([arm, blade], arm.id)).toBe('HAS_OPTIONS');
    expect(cyberwareRemovalBlock([arm, blade], blade.id)).toBeNull();
  });

  it('druga ręka bez opcji wychodzi, choć w pierwszej siedzą Pazury', () => {
    const right = row(cyberarm, 'armRight');
    const left = row(cyberarm, 'armLeft');
    const blade = row(claws, 'armRight');
    expect(cyberwareRemovalBlock([right, left, blade], left.id)).toBeNull();
    expect(cyberwareRemovalBlock([right, left, blade], right.id)).toBe('HAS_OPTIONS');
  });

  it('podstawa bez pudełka: liczy gniazda całej rodziny', () => {
    const arm = row(cyberarm);
    const blade = row(claws);
    expect(cyberwareRemovalBlock([arm, blade], arm.id)).toBe('HAS_OPTIONS');
  });

  it('Gniazdo czipów z czipem — odmowa', () => {
    const link = {
      id: 'link',
      name: 'Sprzęg',
      notes: '',
      type: 'neuralware',
      foundation: true,
      slots: 5,
    } as CpredCyberwareRow;
    const socket = {
      id: 'sock',
      name: 'Gniazdo',
      notes: '',
      type: 'neuralware',
      chipSockets: 1,
    } as CpredCyberwareRow;
    const inserted = row(chip);
    expect(cyberwareRemovalBlock([link, socket, inserted], socket.id)).toBe('HAS_OPTIONS');
    expect(cyberwareRemovalBlock([link, socket, inserted], inserted.id)).toBeNull();
    expect(cyberwareRemovalBlock([link, socket], socket.id)).toBeNull();
  });
});

describe('oferta okna „🦾 Cyborgizacje…”', () => {
  const shelf: CpredChromeShelfEntry[] = [
    { entry: cyberarm, price: 600 },
    { entry: biomonitor, price: 120 },
  ];

  it('półka: cena z serwera, PT miejsca, pudełka do wyboru', () => {
    const offer = cpredChromeOffer(sheet(), surgeon(), shelf, registry, entryOf);
    const arm = offer.items.find((item) => item.id === 'shelf:cw.arm')!;
    expect(arm).toMatchObject({ service: 'shelf', price: 600, dv: 17, place: 'Szpital' });
    expect(arm.slots).toEqual([
      { slot: 'armRight', refusal: null },
      { slot: 'armLeft', refusal: null },
    ]);
    expect(arm.blocked).toBeUndefined();
    const bio = offer.items.find((item) => item.id === 'shelf:cw.bio')!;
    expect(bio).toMatchObject({ price: 120, dv: 13, slots: [] });
  });

  it('plecak: robocizna s. 375 (cennik domowy), sztuki zliczone po wpisie', () => {
    const patient = sheet({
      gear: [
        { id: 'g1', name: 'Pazury', notes: '', compendiumId: 'cw.claws', qty: 1 },
        {
          id: 'g2',
          name: 'Pazury',
          notes: '',
          compendiumId: 'cw.claws',
          qty: 1,
          upgrade: 'humanity',
        },
        { id: 'g3', name: 'Łom', notes: '', qty: 1 },
      ],
      cyberware: [row(cyberarm, 'armRight')],
    } as Partial<CpredCharacterData>);
    const offer = cpredChromeOffer(patient, surgeon(), [], registry, entryOf);
    const backpack = offer.items.filter((item) => item.service === 'backpack');
    expect(backpack).toHaveLength(1);
    expect(backpack[0]).toMatchObject({
      id: 'gear:cw.claws',
      qty: 2,
      price: CYBERWARE_INSTALL_COST.clinic,
      dv: 15,
    });
    expect(backpack[0]!.slots).toEqual([
      { slot: 'armRight', refusal: null },
      { slot: 'armLeft', refusal: 'MISSING_FOUNDATION' },
    ]);
  });

  it('opcja tylko do cyberręki (bez `bioLimb`) bez ręki: wszystkie pudełka odmawiają, pozycja wyszarzona', () => {
    const patient = sheet({
      gear: [{ id: 'g1', name: 'Pazury', notes: '', compendiumId: 'cw.claws', qty: 1 }],
    } as Partial<CpredCharacterData>);
    const offer = cpredChromeOffer(patient, surgeon(), [], registry, entryOf);
    expect(offer.items.find((item) => item.id === 'gear:cw.claws')!.blocked).toBe(
      'MISSING_FOUNDATION',
    );
  });

  it('wyjęcie: robocizna z miejsca montażu wiersza, bez Testu, podstawa z opcjami zablokowana', () => {
    const arm = row(cyberarm, 'armRight');
    const blade = row(claws, 'armRight');
    const offer = cpredChromeOffer(
      sheet({ cyberware: [arm, blade] }),
      surgeon(),
      [],
      registry,
      entryOf,
    );
    const removeArm = offer.items.find((item) => item.id === `remove:${arm.id}`)!;
    const removeBlade = offer.items.find((item) => item.id === `remove:${blade.id}`)!;
    expect(removeArm).toMatchObject({
      price: CYBERWARE_INSTALL_COST.hospital,
      dv: null,
      blocked: 'HAS_OPTIONS',
    });
    expect(removeBlade).toMatchObject({ price: CYBERWARE_INSTALL_COST.clinic, dv: null });
    expect(removeBlade.blocked).toBeUndefined();
  });

  it('czip „Bez operacji”: montaż i wyjęcie bez robocizny i bez Testu', () => {
    expect(cpredChromeLabourPrice('none')).toBe(0);
    expect(cpredChromeLabourPrice(undefined)).toBe(0);
  });

  it('terapia: cennik domowy, PT 15 / 17; sufit i brak Technologii Medycznej wyszarzają', () => {
    const offer = cpredChromeOffer(sheet(), surgeon(), [], registry, entryOf);
    const ordinary = offer.items.find((item) => item.id === 'therapy:ordinary')!;
    expect(ordinary).toMatchObject({
      price: HUMANITY_THERAPY_DEFINITIONS.ordinary.cost,
      dv: 15,
    });
    expect(ordinary.blocked).toBeUndefined();
    expect(offer.items.find((item) => item.id === 'therapy:extreme')!.dv).toBe(17);

    const healthy = sheet();
    healthy.humanityCurrent = humanityMaxWith(healthy.stats, healthy.cyberware);
    const full = cpredChromeOffer(healthy, surgeon(), [], registry, entryOf);
    expect(full.items.find((item) => item.id === 'therapy:ordinary')!.blocked).toBe(
      'HUMANITY_FULL',
    );

    const noMedtech = cpredChromeOffer(
      sheet(),
      surgeon({ medicine: { surgery: 4 } }),
      [],
      registry,
      entryOf,
    );
    expect(noMedtech.items.find((item) => item.id === 'therapy:ordinary')!.blocked).toBe(
      'NO_MEDTECH_SKILL',
    );
  });

  it('sam sobie: tylko galeria (s. 226), bez wyjęć i terapii', () => {
    const me = surgeon({ cyberware: [row(biomonitor)] });
    const offer = cpredChromeOffer(me, me, shelf, registry, entryOf, { selfInstall: true });
    expect(offer.items.find((item) => item.id === 'shelf:cw.arm')!.blocked).toBe('SELF_INSTALL');
    expect(offer.items.find((item) => item.id === 'shelf:cw.bio')!.blocked).toBeUndefined();
    expect(
      offer.items.filter((item) => item.service !== 'shelf').map((item) => item.blocked),
    ).toEqual(['SELF_INSTALL', 'SELF_INSTALL', 'SELF_INSTALL']);
  });
});

describe('rachunek', () => {
  const shelf: CpredChromeShelfEntry[] = [
    { entry: cyberarm, price: 600 },
    { entry: biomonitor, price: 120 },
  ];
  const offer = cpredChromeOffer(sheet(), surgeon(), shelf, registry, entryOf);

  it('pozycja spoza oferty — odmowa', () => {
    expect(cpredChromeBill(offer, 'shelf:cw.nope')).toEqual({
      ok: false,
      error: 'UNKNOWN_CHROME_ITEM',
    });
  });

  it('kilka pudełek — trzeba wskazać jedno, i to pasujące', () => {
    expect(cpredChromeBill(offer, 'shelf:cw.arm')).toEqual({
      ok: false,
      error: 'BODY_SLOT_REQUIRED',
    });
    expect(cpredChromeBill(offer, 'shelf:cw.arm', 'legLeft')).toEqual({
      ok: false,
      error: 'BODY_SLOT_MISMATCH',
    });
    const billed = cpredChromeBill(offer, 'shelf:cw.arm', 'armLeft');
    expect(billed.ok && billed.bill).toMatchObject({ bodySlot: 'armLeft', price: 600 });
  });

  it('wszczep bez pudełka i terapia nie biorą miejsca', () => {
    const bio = cpredChromeBill(offer, 'shelf:cw.bio');
    expect(bio.ok && bio.bill.price).toBe(120);
    expect(cpredChromeBill(offer, 'therapy:ordinary', 'armLeft')).toEqual({
      ok: false,
      error: 'BODY_SLOT_MISMATCH',
    });
  });

  it('pudełko z odmową s. 111 — odmowa jej kodem; wyszarzona pozycja — jej powodem', () => {
    const arm = row(cyberarm, 'armRight');
    const withArm = cpredChromeOffer(
      sheet({ cyberware: [arm] }),
      surgeon(),
      shelf,
      registry,
      entryOf,
    );
    expect(cpredChromeBill(withArm, 'shelf:cw.arm', 'armRight')).toEqual({
      ok: false,
      error: 'PLACE_TAKEN',
    });
    const healthy = sheet();
    healthy.humanityCurrent = humanityMaxWith(healthy.stats, healthy.cyberware);
    const full = cpredChromeOffer(healthy, surgeon(), [], registry, entryOf);
    expect(cpredChromeBill(full, 'therapy:ordinary')).toEqual({
      ok: false,
      error: 'HUMANITY_FULL',
    });
  });
});

describe('półka chromu z asortymentu', () => {
  it('tylko osobny poziom „Cyborgizacji” — „pozostałe” jej nie obejmują', () => {
    expect(cpredAssortmentCyberware(entries, { base: 4, categories: {} })).toEqual([]);
    expect(cpredAssortmentCyberware(entries, null)).toEqual([]);
    const shelf = cpredAssortmentCyberware(entries, { base: 1, categories: { cyberware: 4 } });
    expect(shelf.map((entry) => entry.id)).toEqual(['cw.arm', 'cw.claws', 'cw.bio', 'cw.chip']);
  });

  it('poziom tnie droższy chrom', () => {
    const cheap = cpredAssortmentCyberware(entries, { base: 1, categories: { cyberware: 1 } });
    expect(cheap.every((entry) => (entry.cost ?? 0) <= 500)).toBe(true);
  });
});
