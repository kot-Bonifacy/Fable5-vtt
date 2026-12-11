import { describe, expect, it } from 'vitest';
import { createDefaultCharacterData } from './character.js';
import {
  cpredChromeExtraRequirements,
  cpredChromeFit,
  cpredChromeFitBody,
  cpredChromeFitBuiltInSources,
  cpredChromeRequirementText,
  type CpredChromeFitGearRow,
} from './chromefit.js';
import type { CompendiumEntry, CyberwareEntry, ResolvedWeapon } from './compendium.js';
import { CYBERWARE_POOL_LIMIT, type CyberwareInstallation } from './cyberware.js';

/**
 * Chrom: dopasowanie przed zakupem (etap 78a). Wpisy wymyślone na wzór tabel
 * s. 111 (rodzina, gniazda, `limb`, para, czip) — bez treści podręcznika.
 */

function chrome(id: string, patch: Partial<CyberwareEntry>): CyberwareEntry {
  return { id, name: id, category: 'cyberware', cost: 500, humanityLoss: '2k6', ...patch };
}

const neuralLink = chrome('cw.link', {
  name: 'Sprzęg neuralny',
  type: 'neuralware',
  foundation: true,
  slots: 5,
});
const chipSocket = chrome('cw.socket', {
  name: 'Gniazdo czipów',
  type: 'neuralware',
  chipSockets: 1,
  requires: 'sprzęgu neuralnego',
});
const sandevistan = chrome('cw.sandy', { name: 'Sandevistan', type: 'neuralware' });
const chipware = chrome('cw.chip', {
  name: 'Czip pamięci',
  type: 'neuralware',
  chip: true,
  slotCost: 0,
  install: 'none',
});
const cybereye = chrome('cw.eye', {
  name: 'Cyberoko',
  type: 'cyberoptics',
  foundation: true,
  slots: 3,
});
const teleoptics = chrome('cw.tele', { name: 'Teleskop', type: 'cyberoptics' });
const lowlight = chrome('cw.lowlight', {
  name: 'Noktowizja',
  type: 'cyberoptics',
  paired: true,
  slotCost: 2,
});
const audio = chrome('cw.audio', {
  name: 'Zestaw cyberaudio',
  type: 'cyberaudio',
  foundation: true,
  slots: 3,
});
const radio = chrome('cw.radio', { name: 'Radio', type: 'cyberaudio' });
const cyberarm = chrome('cw.arm', {
  name: 'Cyberręka',
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
  limb: 'arm',
});
const cyberleg = chrome('cw.leg', {
  name: 'Cybernoga',
  type: 'cyberlimb',
  foundation: true,
  slots: 3,
  limb: 'leg',
});
const cyberdeck = chrome('cyberware.cyberdek', {
  name: 'Cyberdek',
  type: 'cyberlimb',
  limb: 'arm',
  slotCost: 3,
  requires: 'tekst importu',
});
const shield = chrome('cw.shield', { name: 'Tarcza', type: 'cyberlimb', limb: 'arm', slotCost: 3 });
const skates = chrome('cw.skates', { name: 'Rolki', type: 'cyberlimb', limb: 'leg', paired: true });
const plating = chrome('cw.plating', { name: 'Pokrycie', type: 'cyberlimb', slotCost: 0 });
const holster = chrome('cw.holster', {
  name: 'Uchwyt podskórny',
  type: 'cyberlimb',
  slotFamily: 'neuralware',
});
const tattoo = chrome('cw.tattoo', { name: 'Tatuaż', type: 'fashionware' });
const frame = chrome('cw.frame', {
  name: 'Ramownica',
  type: 'borgware',
  requires: 'BC 6 i przeszczepu',
});
const homebrew = chrome('cw.homebrew', { name: 'Wpis MG', requires: 'czegoś' });

const catalog: CompendiumEntry[] = [
  neuralLink,
  chipSocket,
  sandevistan,
  chipware,
  cybereye,
  teleoptics,
  lowlight,
  audio,
  radio,
  cyberarm,
  cyberdeck,
  shield,
  cyberleg,
  skates,
  plating,
  holster,
  tattoo,
  frame,
  homebrew,
];

/** Wszczep, jak go zapisuje karta: pola wpisu i pudełko sylwetki. */
function installed(entry: CyberwareEntry, bodySlot?: CyberwareInstallation['bodySlot']) {
  const { type, foundation, slots, slotCost, limb, chip, chipSockets, slotFamily, paired } = entry;
  return {
    type,
    foundation,
    slots,
    slotCost,
    limb,
    chip,
    chipSockets,
    slotFamily,
    paired,
    ...(bodySlot ? { bodySlot } : {}),
  } satisfies CyberwareInstallation;
}

function gear(...entries: (CyberwareEntry | [CyberwareEntry, number])[]): CpredChromeFitGearRow[] {
  return entries.map((item) =>
    Array.isArray(item)
      ? { compendiumId: item[0].id, qty: item[1] }
      : { compendiumId: item.id, qty: 1 },
  );
}

function fit(
  entry: CompendiumEntry,
  rows: CyberwareInstallation[] = [],
  backpack: CpredChromeFitGearRow[] = [],
) {
  return cpredChromeFit(cpredChromeFitBody(rows, backpack, catalog), entry);
}

describe('cpredChromeFit — brak podstawy (zgłoszenie z 04.12: Cyberdek bez ręki)', () => {
  it('Cyberdek bez cyberręki: missingFoundation, potwierdzenie i odsyłacz do Cyberręki', () => {
    const result = fit(cyberdeck);
    expect(result).toMatchObject({
      verdict: 'missingFoundation',
      ok: false,
      confirm: true,
      links: [{ entryId: 'cw.arm', name: 'Cyberręka' }],
    });
    expect(result!.message).toContain('najpierw kup Cyberrękę');
  });

  it('cyberręka w ciele — pasuje, bez potwierdzenia', () => {
    expect(fit(cyberdeck, [installed(cyberarm, 'armRight')])).toMatchObject({
      verdict: 'fits',
      ok: true,
      confirm: false,
      links: [],
      viaGear: [],
    });
  });

  it('cybernoga nie jest podstawą opcji ręki', () => {
    expect(fit(cyberdeck, [installed(cyberleg, 'legRight')])).toMatchObject({
      verdict: 'missingFoundation',
      links: [{ entryId: 'cw.arm' }],
    });
  });

  it('każda rodzina z podstawą odsyła do swojej podstawy', () => {
    expect(fit(sandevistan)?.links).toEqual([{ entryId: 'cw.link', name: 'Sprzęg neuralny' }]);
    expect(fit(teleoptics)?.links).toEqual([{ entryId: 'cw.eye', name: 'Cyberoko' }]);
    expect(fit(radio)?.links).toEqual([{ entryId: 'cw.audio', name: 'Zestaw cyberaudio' }]);
    expect(fit(radio)?.message).toContain('najpierw kup Zestaw cyberaudio');
  });

  it('pokrycie kończyny (ręka albo noga) odsyła do obu podstaw', () => {
    const result = fit(plating);
    expect(result?.links.map((link) => link.entryId)).toEqual(['cw.arm', 'cw.leg']);
    expect(result?.message).toContain('Cyberrękę albo Cybernogę');
    expect(fit(plating, [installed(cyberleg, 'legLeft')])?.verdict).toBe('fits');
  });

  it('Uchwyt podskórny liczy się w Sprzęgu, nie w ręce', () => {
    expect(fit(holster, [installed(cyberarm, 'armRight')])).toMatchObject({
      verdict: 'missingFoundation',
      links: [{ entryId: 'cw.link' }],
    });
    expect(fit(holster, [installed(neuralLink)])?.verdict).toBe('fits');
  });
});

describe('cpredChromeFit — podstawa w Wyposażeniu', () => {
  it('Cyberręka w plecaku: fitsAfterGear bez ostrzeżenia, z nazwą z plecaka', () => {
    const result = fit(cyberdeck, [], gear(cyberarm));
    expect(result).toMatchObject({
      verdict: 'fitsAfterGear',
      ok: true,
      confirm: false,
      viaGear: ['Cyberręka'],
    });
    expect(result!.message).toBe('Pasuje, gdy Medyk wszczepi z plecaka: Cyberręka.');
  });

  it('opcje z plecaka nie zajmują gniazd (decyzja MG z 04.12)', () => {
    // Ręka ma 4 gniazda, Cyberdek i Tarcza po 3 — werdykt liczy tylko podstawy.
    expect(fit(shield, [], gear(cyberarm, cyberdeck))?.verdict).toBe('fitsAfterGear');
  });

  it('podstawa z plecaka siada w wolnym pudełku: druga ręka obok zajętej', () => {
    const arm = installed(cyberarm, 'armRight');
    const deck = installed(cyberdeck, 'armRight');
    // Prawa ręka ma 1 wolne gniazdo, Tarcza potrzebuje 3 — wejdzie do lewej z plecaka.
    expect(fit(shield, [arm, deck], gear(cyberarm))).toMatchObject({
      verdict: 'fitsAfterGear',
      viaGear: ['Cyberręka'],
    });
  });

  it('trzecia ręka z plecaka nie ma gdzie siąść i nic nie daje', () => {
    const rows = [
      installed(cyberarm, 'armRight'),
      installed(cyberdeck, 'armRight'),
      installed(cyberarm, 'armLeft'),
      installed(cyberdeck, 'armLeft'),
    ];
    expect(fit(shield, rows, gear([cyberarm, 2]))).toMatchObject({
      verdict: 'noSlots',
      confirm: false,
    });
  });

  it('wiersz amunicji, wiersz bez wpisu i zero sztuk nie liczą się', () => {
    const rows: CpredChromeFitGearRow[] = [
      { compendiumId: 'cw.arm', qty: 1, ammo: { pattern: 'x' } },
      { qty: 1 },
      { compendiumId: 'cw.arm', qty: 0 },
      { compendiumId: 'nie.ma', qty: 1 },
    ];
    expect(fit(cyberdeck, [], rows)?.verdict).toBe('missingFoundation');
  });

  it('ręka w plecaku nie pomaga opcji nogi i nie trafia do viaGear', () => {
    const result = fit(plating, [installed(cyberleg, 'legRight')], gear(cyberarm));
    expect(result).toMatchObject({ verdict: 'fits', viaGear: [] });
  });
});

describe('cpredChromeFit — gniazda i limity (ostrzeżenie bez potwierdzenia)', () => {
  it('pełna ręka: noSlots w najbardziej konkretnej odmowie', () => {
    const rows = [installed(cyberarm, 'armRight'), installed(cyberdeck, 'armRight')];
    const result = fit(shield, rows);
    expect(result).toMatchObject({ verdict: 'noSlots', ok: false, confirm: false, links: [] });
    expect(result!.message).toContain('3 gniazda');
  });

  it('opcja bez gniazda (pokrycie) wchodzi do pełnej ręki', () => {
    const knuckles = chrome('cw.knuckles', { type: 'cyberlimb', limb: 'arm' });
    const rows = [
      installed(cyberarm, 'armRight'),
      installed(cyberdeck, 'armRight'),
      installed(knuckles, 'armRight'),
    ];
    // Ręka ma 4 gniazda i wszystkie zajęte — pokrycie żadnego nie potrzebuje.
    expect(fit(knuckles, rows)?.verdict).toBe('noSlots');
    expect(fit(plating, rows)?.verdict).toBe('fits');
  });

  it(`rodzina bez podstawy: limit ${CYBERWARE_POOL_LIMIT} sztuk`, () => {
    const six = Array.from({ length: CYBERWARE_POOL_LIMIT - 1 }, () => installed(tattoo));
    expect(fit(tattoo, six)?.verdict).toBe('fits');
    expect(fit(tattoo, [...six, installed(tattoo)])).toMatchObject({
      verdict: 'poolFull',
      confirm: false,
    });
  });

  it('druga podstawa w jednym pudełku: placeTaken (Sprzęg), druga ręka pasuje', () => {
    expect(fit(neuralLink, [installed(neuralLink)])).toMatchObject({
      verdict: 'placeTaken',
      confirm: false,
    });
    expect(fit(cyberarm, [installed(cyberarm, 'armRight')])?.verdict).toBe('fits');
    expect(
      fit(cyberarm, [installed(cyberarm, 'armRight'), installed(cyberarm, 'armLeft')])?.verdict,
    ).toBe('placeTaken');
  });
});

describe('cpredChromeFit — czipy i Gniazdo czipów', () => {
  it('czip bez Sprzęgu: brak podstawy, odsyłacz do Sprzęgu i Gniazda', () => {
    const result = fit(chipware);
    expect(result).toMatchObject({ verdict: 'missingFoundation', confirm: true });
    expect(result!.links.map((link) => link.entryId)).toEqual(['cw.link', 'cw.socket']);
    expect(result!.message).toContain('najpierw kup Sprzęg neuralny i Gniazdo czipów');
  });

  it('czip ze Sprzęgiem bez Gniazda: noChipSocket bez potwierdzenia, odsyłacz do Gniazda', () => {
    expect(fit(chipware, [installed(neuralLink)])).toMatchObject({
      verdict: 'noChipSocket',
      confirm: false,
      links: [{ entryId: 'cw.socket', name: 'Gniazdo czipów' }],
    });
  });

  it('czip z wolnym Gniazdem pasuje, z zajętym — nie', () => {
    const rows = [installed(neuralLink), installed(chipSocket)];
    expect(fit(chipware, rows)?.verdict).toBe('fits');
    expect(fit(chipware, [...rows, installed(chipware)])?.verdict).toBe('noChipSocket');
  });

  it('Sprzęg i Gniazdo w plecaku (w dowolnej kolejności) liczą się dla czipu', () => {
    expect(fit(chipware, [], gear(chipSocket, neuralLink))).toMatchObject({
      verdict: 'fitsAfterGear',
      viaGear: ['Sprzęg neuralny', 'Gniazdo czipów'],
    });
  });

  it('Gniazdo w plecaku bez Sprzęgu nigdzie nie siada', () => {
    expect(fit(chipware, [], gear(chipSocket))?.verdict).toBe('missingFoundation');
  });

  it('samo Gniazdo czipów to opcja Sprzęgu za jedno gniazdo', () => {
    expect(fit(chipSocket)).toMatchObject({
      verdict: 'missingFoundation',
      links: [{ entryId: 'cw.link' }],
    });
    expect(fit(chipSocket, [installed(neuralLink)])?.verdict).toBe('fits');
  });
});

describe('cpredChromeFit — para', () => {
  it('jedno cyberoko: needsPair bez potwierdzenia, odsyłacz do Cyberoka', () => {
    const result = fit(lowlight, [installed(cybereye, 'eyeRight')]);
    expect(result).toMatchObject({
      verdict: 'needsPair',
      ok: false,
      confirm: false,
      links: [{ entryId: 'cw.eye' }],
    });
    expect(result!.message).toContain('dwojgu cyberoczu');
  });

  it('dwoje oczu (jedno z plecaka) — para pełna', () => {
    expect(fit(lowlight, [installed(cybereye, 'eyeRight')], gear(cybereye))).toMatchObject({
      verdict: 'fitsAfterGear',
      viaGear: ['Cyberoko'],
    });
    expect(
      fit(lowlight, [installed(cybereye, 'eyeRight'), installed(cybereye, 'eyeLeft')])?.verdict,
    ).toBe('fits');
  });

  it('bez oczu brak podstawy wygrywa z parą', () => {
    expect(fit(lowlight)?.verdict).toBe('missingFoundation');
  });

  it('para nóg', () => {
    const result = fit(skates, [installed(cyberleg, 'legLeft')]);
    expect(result).toMatchObject({ verdict: 'needsPair', links: [{ entryId: 'cw.leg' }] });
    expect(result!.message).toContain('dwóch cybernogach');
  });
});

describe('cpredChromeFit — bez werdyktu', () => {
  it('Borgizacja, wpis bez rodziny i wpis spoza chromu', () => {
    expect(fit(frame)).toBeNull();
    expect(fit(homebrew)).toBeNull();
    const gun = { id: 'w.gun', name: 'Pistolet', category: 'gear', cost: 50 } as CompendiumEntry;
    expect(fit(gun)).toBeNull();
  });

  it('podstawa w pustym ciele pasuje', () => {
    expect(fit(cyberarm)?.verdict).toBe('fits');
    expect(fit(cybereye)?.verdict).toBe('fits');
  });
});

describe('cpredChromeRequirementText', () => {
  it('opcje kończyn, oka, audio i Sprzęgu z gniazdami', () => {
    expect(cpredChromeRequirementText(cyberdeck)).toBe('Cyberręka (podstawa) · 3 gniazda');
    expect(cpredChromeRequirementText(teleoptics)).toBe('Cyberoko (podstawa) · 1 gniazdo');
    expect(cpredChromeRequirementText(radio)).toBe('Zestaw cyberaudio (podstawa) · 1 gniazdo');
    expect(cpredChromeRequirementText(sandevistan)).toBe('Sprzęg neuralny (podstawa) · 1 gniazdo');
    expect(cpredChromeRequirementText(plating)).toBe(
      'Cyberręka lub cybernoga (podstawa) · bez gniazda',
    );
    expect(cpredChromeRequirementText(holster)).toBe('Sprzęg neuralny (podstawa) · 1 gniazdo');
    expect(cpredChromeRequirementText(chipSocket)).toBe('Sprzęg neuralny (podstawa) · 1 gniazdo');
  });

  it('para, czip i podstawa', () => {
    expect(cpredChromeRequirementText(lowlight)).toBe('Para cyberoczu · 2 gniazda w każdym');
    expect(cpredChromeRequirementText(skates)).toBe('Para cybernóg · 1 gniazdo w każdej');
    expect(cpredChromeRequirementText(chipware)).toBe('Gniazdo czipów');
    expect(cpredChromeRequirementText(cyberarm)).toBeNull();
  });

  it('pięć i więcej gniazd', () => {
    const big = chrome('cw.big', { type: 'cyberlimb', limb: 'leg', slotCost: 5 });
    expect(cpredChromeRequirementText(big)).toBe('Cybernoga (podstawa) · 5 gniazd');
  });

  it('Borgizacja, Cybermoda i wpis MG zostają przy surowym tekście', () => {
    expect(cpredChromeRequirementText(frame)).toBe('BC 6 i przeszczepu');
    expect(cpredChromeRequirementText(homebrew)).toBe('czegoś');
    expect(cpredChromeRequirementText(tattoo)).toBeNull();
  });
});

describe('cpredChromeExtraRequirements', () => {
  it('Cyberdek: przynieś dek, do działania Złącza i Sprzęg', () => {
    const notes = cpredChromeExtraRequirements('cyberware.cyberdek');
    expect(notes).toHaveLength(2);
    expect(notes.join(' ')).toContain('cyberdek');
    expect(notes.join(' ')).toContain('Złącza interfejsu');
    expect(cpredChromeExtraRequirements('cw.arm')).toEqual([]);
  });

  it('Wysuwana broń biała / dystansowa i własne wpisy rozpoznawane po cechach (etap 84a)', () => {
    expect(cpredChromeExtraRequirements('cyberware.wysuwana-bron-biala').join(' ')).toContain(
      'broń białą',
    );
    expect(cpredChromeExtraRequirements('cyberware.wysuwana-bron-dystansowa').join(' ')).toContain(
      'broń dystansową',
    );
    expect(
      cpredChromeExtraRequirements({ id: 'custom.melee', name: 'Wysuwana broń biała' }).join(' '),
    ).toContain('broń białą');
    expect(
      cpredChromeExtraRequirements({ id: 'custom.ranged', name: 'Wysuwana broń dystansowa' }).join(
        ' ',
      ),
    ).toContain('broń dystansową');
    expect(
      cpredChromeExtraRequirements({ id: 'custom.deck', name: 'Cyberdek' }).join(' '),
    ).toContain('Złącza interfejsu');
  });
});

describe('etap 84a: brudny chrom, bioLimb i wbudowana rzecz w ChromeFit', () => {
  const claws = chrome('cw.claws', {
    name: 'Pazury',
    type: 'cyberlimb',
    limb: 'arm',
    bioLimb: true,
  });
  const talonFoot = chrome('cw.talon', {
    name: 'Stopaszpon',
    type: 'cyberlimb',
    limb: 'leg',
    bioLimb: true,
  });
  const popupMelee = chrome('cyberware.wysuwana-bron-biala', {
    name: 'Wysuwana broń biała',
    type: 'cyberlimb',
    limb: 'arm',
    slotCost: 2,
  });
  const popupRanged = chrome('cyberware.wysuwana-bron-dystansowa', {
    name: 'Wysuwana broń dystansowa',
    type: 'cyberlimb',
    limb: 'arm',
    slotCost: 2,
  });
  const customPopupMelee = chrome('gm.wlasna-wysuwana', {
    name: 'Wysuwana broń biała',
    type: 'cyberlimb',
    limb: 'arm',
    slotCost: 2,
  });

  it('brudna Cyberręka w plecaku nie daje fitsAfterGear, tylko dirtyFoundation z potwierdzeniem', () => {
    const dirtyArm: CpredChromeFitGearRow[] = [{ compendiumId: cyberarm.id, qty: 1, dirty: true }];
    const result = fit(cyberdeck, [], dirtyArm);
    expect(result).toMatchObject({
      verdict: 'dirtyFoundation',
      ok: false,
      confirm: true,
      links: [{ entryId: cyberarm.id, name: 'Cyberręka' }],
    });
    expect(result!.message).toContain('Podstawa w plecaku jest brudna (Cyberręka)');
    expect(result!.message).toContain('Oczyszczenie u Medyka');
  });

  it('gdy obok brudnej leży czysta Cyberręka, czysta wygrywa (fitsAfterGear)', () => {
    const mixed: CpredChromeFitGearRow[] = [
      { compendiumId: cyberarm.id, qty: 1, dirty: true },
      { compendiumId: cyberarm.id, qty: 1 },
    ];
    expect(fit(cyberdeck, [], mixed)).toMatchObject({
      verdict: 'fitsAfterGear',
      ok: true,
      viaGear: ['Cyberręka'],
    });
  });

  it('brudne Gniazdo czipów przy zamontowanym Sprzęgu daje dirtyFoundation bez potwierdzenia', () => {
    const dirtySocket: CpredChromeFitGearRow[] = [
      { compendiumId: chipSocket.id, qty: 1, dirty: true },
    ];
    const result = fit(chipware, [installed(neuralLink)], dirtySocket);
    expect(result).toMatchObject({
      verdict: 'dirtyFoundation',
      ok: false,
      confirm: false,
      links: [{ entryId: chipSocket.id, name: 'Gniazdo czipów' }],
    });
    expect(result!.message).toContain('Gniazdo czipów w plecaku jest brudne');
  });

  it('bioLimb: „Wymaga” mówi o zwykłej kończynie, a werdykt fits nazywa kończynę biologiczną', () => {
    expect(cpredChromeRequirementText(claws)).toBe(
      'Cyberręka (podstawa) · 1 gniazdo — lub jako jedyna opcja w zwykłej ręce',
    );
    expect(cpredChromeRequirementText(talonFoot)).toBe(
      'Cybernoga (podstawa) · 1 gniazdo — lub jako jedyna opcja w zwykłej nodze',
    );
    const bioArm = fit(claws);
    expect(bioArm).toMatchObject({
      verdict: 'fits',
      ok: true,
      message: 'Pasuje do zwykłej (biologicznej) ręki — zajmie jedyne miejsce.',
    });
    const bioLeg = fit(talonFoot);
    expect(bioLeg).toMatchObject({
      verdict: 'fits',
      ok: true,
      message: 'Pasuje do zwykłej (biologicznej) nogi — zajmie jedyne miejsce.',
    });
    // Z cyberręką w ciele pasuje jak zwykła opcja.
    expect(fit(claws, [installed(cyberarm, 'armRight')])?.message).toBe(
      'Pasuje — jest gdzie to wszczepić.',
    );
  });

  it('missingBuiltIn: ostrzega bez potwierdzenia dla Cyberdeku i wysuwanej broni', () => {
    const arm = [installed(cyberarm, 'armRight')];
    const noSources = cpredChromeFitBody(arm, [], catalog, {
      builtIn: { melee: false, ranged: false, deck: false },
    });
    expect(cpredChromeFit(noSources, cyberdeck)).toMatchObject({
      verdict: 'missingBuiltIn',
      ok: false,
      confirm: false,
    });
    expect(cpredChromeFit(noSources, cyberdeck)!.message).toContain('cyberdeku');
    expect(cpredChromeFit(noSources, popupMelee)).toMatchObject({
      verdict: 'missingBuiltIn',
      ok: false,
      confirm: false,
    });
    expect(cpredChromeFit(noSources, popupMelee)!.message).toContain('jednoręcznej broni białej');
    expect(cpredChromeFit(noSources, popupRanged)!.message).toContain(
      'jednoręcznej broni dystansowej',
    );
    expect(cpredChromeFit(noSources, customPopupMelee)?.verdict).toBe('missingBuiltIn');

    // Brak podstawy bije brak rzeczy do wbudowania (bo wymaga „Kup mimo to”).
    const noArmNoDeck = cpredChromeFitBody([], [], catalog, {
      builtIn: { melee: false, ranged: false, deck: false },
    });
    expect(cpredChromeFit(noArmNoDeck, cyberdeck)).toMatchObject({
      verdict: 'missingFoundation',
      confirm: true,
    });

    // Opcja per-wpis `hasBuiltInSource` nadpisuje wynik.
    const withDeck = cpredChromeFitBody(arm, [], catalog, {
      builtIn: { melee: true, ranged: true, deck: true },
    });
    expect(cpredChromeFit(withDeck, cyberdeck)?.verdict).toBe('fits');
    expect(cpredChromeFit(withDeck, cyberdeck, { hasBuiltInSource: false })?.verdict).toBe(
      'missingBuiltIn',
    );
  });

  it('cpredChromeFitBuiltInSources wylicza dostępność broni białej, dystansowej i deku z karty', () => {
    const deckEntry: CompendiumEntry = {
      id: 'gear.deck',
      name: 'Cyberdek',
      category: 'gear',
      cost: 500,
      deckSlots: 7,
    };
    const knife: ResolvedWeapon = {
      damage: '1k6',
      rof: 2,
      hands: 1,
      melee: true,
      concealable: true,
      skillId: 'melee-weapon',
      magazine: null,
      attachmentSlots: 0,
    };
    const rifle: ResolvedWeapon = {
      ...knife,
      hands: 2,
      melee: false,
      skillId: 'shoulder-arms',
    };
    const pistol: ResolvedWeapon = {
      ...rifle,
      hands: 1,
      skillId: 'handgun',
    };
    const empty = createDefaultCharacterData();
    const lookup = {
      entryOf: (id: string) => (id === deckEntry.id ? deckEntry : undefined),
      resolveWeaponRow: (row: { id: string }) =>
        row.id === 'k1' ? knife : row.id === 'r1' ? rifle : row.id === 'p1' ? pistol : null,
    };
    expect(cpredChromeFitBuiltInSources(empty, lookup)).toEqual({
      melee: false,
      ranged: false,
      deck: false,
    });

    const equipped = {
      ...empty,
      weapons: [
        {
          id: 'k1',
          name: 'Nóż',
          notes: '',
          damage: '1k6',
          ammoCurrent: 0,
          ammoMax: 0,
          ammoType: '',
          rof: '2',
        },
        {
          id: 'r1',
          name: 'Karabin',
          notes: '',
          damage: '5k6',
          ammoCurrent: 25,
          ammoMax: 25,
          ammoType: '',
          rof: '1',
        },
      ],
      gear: [{ id: 'g1', name: 'Cyberdek', notes: '', compendiumId: deckEntry.id, qty: 1 }],
    };
    // Dwuręczny karabin nie liczy się jako jednoręczna broń dystansowa.
    expect(cpredChromeFitBuiltInSources(equipped, lookup)).toEqual({
      melee: true,
      ranged: false,
      deck: true,
    });
  });
});
