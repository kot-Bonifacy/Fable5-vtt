import { cpredChromeWeaponSpecOf } from './cyberweapons.js';
import { cpredChromePlatingOf } from './chromeplating.js';
import { describe, expect, it } from 'vitest';
import { cpredEmpDisabled } from './ammo.js';
import { hasRequiredCyberware } from './attachments.js';
import {
  cpredActiveChrome,
  cpredChromeIgnoresObscurement,
  cpredChromeInitiative,
  cpredChromeModOf,
  cpredChromeSenses,
  cpredChromeSkillBonus,
  type CpredChromeRow,
} from './chromestats.js';
import type { CyberwareEntry } from './compendium.js';
import {
  cyberwareInstallRefusal,
  cyberwareInstallationFrom,
  type CyberwareBodySlot,
  type CyberwareInstallation,
} from './cyberware.js';

/**
 * Testy charakteryzujące etapu 79a (weryfikacja chromu, `chrom-macierz.md`).
 *
 * Opisują **stan dzisiejszy**, także tam, gdzie macierz ma wiersz ⚠️ albo
 * propozycję — nie zmieniają mechaniki. Gdy doróbka po bramce MG przestawi
 * zachowanie, test zmienia się razem z wierszem macierzy, a jego nazwa mówi,
 * który to wiersz. Wpisy są wymyślone na wzór tabel (rodzina, gniazda, para,
 * ręka) — `id` katalogu tylko tam, gdzie rozpoznaje po nim `chromestats.ts`.
 * Opisów z podręcznika tu nie ma (repo jest publiczne).
 */

function chrome(id: string, patch: Partial<CyberwareEntry>): CyberwareEntry {
  return { id, name: id, category: 'cyberware', cost: 500, humanityLoss: '2k6', ...patch };
}

/** Wiersz ciała z wpisu, opcjonalnie w pudełku sylwetki. */
function fitted(entry: CyberwareEntry, bodySlot?: CyberwareBodySlot): CyberwareInstallation {
  return { ...cyberwareInstallationFrom(entry), ...(bodySlot ? { bodySlot } : {}) };
}

/** Wiersz karty oczami `chromestats.ts` — nazwa i `id` katalogu. */
function row(entry: CyberwareEntry): CpredChromeRow {
  return { name: entry.name, compendiumId: entry.id };
}

const neuralLink = chrome('cyberware.sprzeg-neuralny', {
  name: 'Sprzęg neuralny',
  type: 'neuralware',
  foundation: true,
  slots: 5,
});
const kerenzikov = chrome('cyberware.kerenzikov', { name: 'Kerenzikov', type: 'neuralware' });
const sandevistan = chrome('cyberware.sandevistan', { name: 'Sandevistan', type: 'neuralware' });
const cybereye = chrome('cyberware.cyberoko', {
  name: 'Cyberoko',
  type: 'cyberoptics',
  foundation: true,
  slots: 3,
});
const imageEnhancement = chrome('cyberware.poprawa-obrazu', {
  name: 'Poprawa obrazu',
  type: 'cyberoptics',
  paired: true,
});
const lowLight = chrome('cyberware.widzenie-w-ciemnosci-podczerwieni-uv', {
  name: 'Widzenie w ciemności/ podczerwieni/UV',
  type: 'cyberoptics',
  paired: true,
  slotCost: 2,
});
const audioSuite = chrome('cyberware.zestaw-cyberaudio', {
  name: 'Zestaw cyberaudio',
  type: 'cyberaudio',
  foundation: true,
  slots: 3,
});
const audioOption = (n: number) =>
  chrome(`cyberware.audio-${n}`, { name: `Opcja audio ${n}`, type: 'cyberaudio' });
const stressAnalyzer = chrome('cyberware.analizator-stresu-w-glosie', {
  name: 'Analizator stresu w głosie',
  type: 'cyberaudio',
});
const audiovox = chrome('cyberware.audiovox', { name: 'AudioVox', type: 'internal' });
const subdermalArmor = chrome('cyberware.pancerz-podskorny', {
  name: 'Pancerz podskórny',
  type: 'external',
});
const cyberarm = chrome('cyberware.cyberreka', {
  name: 'Cyberręka',
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
  limb: 'arm',
});
const wolvers = chrome('cyberware.rosomaki', {
  name: 'Rosomaki',
  type: 'cyberlimb',
  limb: 'arm',
  bioLimb: true,
});
const subdermalGrip = chrome('cyberware.uchwyt-podskorny', {
  name: 'Uchwyt podskórny',
  type: 'cyberlimb',
  slotFamily: 'neuralware',
});
const cyberleg = chrome('cyberware.cybernoga', {
  name: 'Cybernoga',
  type: 'cyberlimb',
  foundation: true,
  slots: 3,
  limb: 'leg',
});
const skates = chrome('cyberware.rolki', {
  name: 'Rolki',
  type: 'cyberlimb',
  limb: 'leg',
  paired: true,
});
const multiOptic = chrome('cyberware.stelaz-multioptyki', {
  name: 'Stelaż multioptyki',
  type: 'borgware',
});
const audioHarness = chrome('cyberware.system-nasluchowy', {
  name: 'System nasłuchowy',
  type: 'borgware',
  slotCost: 0,
  extraSlots: 5,
  extraSlotsFamily: 'cyberaudio',
});

describe('chrom-macierz 79a: montaż (PRZ)', () => {
  it('REK-08 / PRZ-04 Rosomaki bez cyberręki (79d1, #91): w ręce biologicznej wolno, bez pudełka — MISSING_FOUNDATION', () => {
    expect(cyberwareInstallRefusal([], wolvers)).toBe('MISSING_FOUNDATION');
    expect(cyberwareInstallRefusal([], wolvers, 'armLeft')).toBe(null);
    expect(cyberwareInstallRefusal([fitted(cyberarm, 'armRight')], wolvers, 'armRight')).toBe(null);
  });

  it('REK-14 Uchwyt podskórny siedzi w Sprzęgu: bez cyberręki przechodzi, bez Sprzęgu nie', () => {
    expect(cyberwareInstallRefusal([fitted(neuralLink, 'neural')], subdermalGrip)).toBe(null);
    expect(cyberwareInstallRefusal([], subdermalGrip)).toBe('MISSING_FOUNDATION');
  });

  it('NOG-05 / PRZ-03 Rolki w jednej nodze: montaż przechodzi (79f, G7 wariant a — skutek od drugiej)', () => {
    const body = [fitted(cyberleg, 'legRight'), fitted(cyberleg, 'legLeft')];
    expect(cyberwareInstallRefusal(body, skates, 'legRight')).toBe(null);
  });

  it('SYN-11 / PRZ-05 Sandevistan obok Kerenzikova: odmowa SPEEDWARE_TAKEN (79f, G5)', () => {
    const withNames = (entry: CyberwareEntry) => ({
      ...fitted(entry, 'neural'),
      name: entry.name,
      compendiumId: entry.id,
    });
    const body = [withNames(neuralLink), withNames(kerenzikov)];
    expect(cyberwareInstallRefusal(body, sandevistan, 'neural')).toBe('SPEEDWARE_TAKEN');
    expect(cyberwareInstallRefusal(body, kerenzikov, 'neural')).toBe(null);
    // Karta sprzed odmowy: Sandevistan wyłączony nic nie daje, włączony daje +3.
    const sheet = { cyberware: [row(neuralLink), row(kerenzikov), row(sandevistan)] };
    expect(cpredChromeInitiative(sheet)).toEqual({ label: 'Kerenzikov', value: 2 });
    expect(cpredChromeInitiative({ ...sheet, sandevistan: { on: true } })).toEqual({
      label: 'Sandevistan',
      value: 3,
    });
  });

  it('BOR-03 Stelaż multioptyki nie daje pudełek: trzecie cyberoko — PLACE_TAKEN', () => {
    const body = [fitted(cybereye, 'eyeRight'), fitted(cybereye, 'eyeLeft'), fitted(multiOptic)];
    expect(cyberwareInstallRefusal(body, cybereye, 'eyeRight')).toBe('PLACE_TAKEN');
    expect(cyberwareInstallRefusal(body, cybereye, 'eyeLeft')).toBe('PLACE_TAKEN');
  });

  it('BOR-05 System nasłuchowy (79d1, #93): +5 gniazd cyberaudio — czwarta opcja wchodzi, dziewiąta nie', () => {
    const body = [
      fitted(audioSuite, 'cyberaudio'),
      fitted(audioHarness),
      ...[1, 2, 3].map((n) => fitted(audioOption(n), 'cyberaudio')),
    ];
    expect(cyberwareInstallRefusal(body, audioOption(4), 'cyberaudio')).toBe(null);
    const full = [...body, ...[4, 5, 6, 7, 8].map((n) => fitted(audioOption(n), 'cyberaudio'))];
    expect(cyberwareInstallRefusal(full, audioOption(9), 'cyberaudio')).toBe('NO_SLOTS_HERE');
    expect(cyberwareInstallRefusal(full, audioOption(9))).toBe('NO_SLOTS');
    expect(cyberwareInstallRefusal(body, audioHarness)).toBe(null);
  });
});

describe('chrom-macierz 79a: skutki liczone dziś', () => {
  it('OPT-07 Poprawa obrazu: jedno oko nic, para +2 (79f, G7)', () => {
    const eye = (bodySlot: string) => ({ ...row(imageEnhancement), bodySlot });
    const one = { cyberware: [row(cybereye), eye('eyeLeft')] };
    expect(cpredChromeSkillBonus(one, 'perception')).toBe(null);
    const two = { cyberware: [row(cybereye), eye('eyeLeft'), eye('eyeRight')] };
    expect(cpredChromeSkillBonus(two, 'perception')).toEqual({ label: 'Poprawa obrazu', value: 2 });
  });

  it('OPT-10 Widzenie w ciemności: jedno oko nic, para noktowizja i zero kar (79f, G7)', () => {
    const eye = (bodySlot: string) => ({ ...row(lowLight), bodySlot });
    const one = { cyberware: [row(cybereye), eye('eyeRight')] };
    expect(cpredChromeSenses(one)).toEqual({ night: false, thermal: false });
    expect(cpredChromeIgnoresObscurement(one, 'night')).toBe(false);
    const two = { cyberware: [row(cybereye), eye('eyeRight'), eye('eyeLeft')] };
    expect(cpredChromeSenses(two)).toEqual({ night: true, thermal: true });
    expect(cpredChromeIgnoresObscurement(two, 'night')).toBe(true);
    expect(cpredChromeIgnoresObscurement(two, 'thermal')).toBe(true);
  });

  it('AUD-03 Analizator stresu: +2 do Odczytywania emocji i Przesłuchiwania, wykrywacz kłamstw notką (79h1)', () => {
    const sheet = { cyberware: [row(audioSuite), row(stressAnalyzer)] };
    expect(cpredChromeSkillBonus(sheet, 'human-perception')?.value).toBe(2);
    expect(cpredChromeSkillBonus(sheet, 'interrogation')?.value).toBe(2);
    // Etap 79h1 (G15, decyzja MG z 05.12): wykrywacz kłamstw to notka dla stołu.
    expect(cpredChromeModOf(row(stressAnalyzer), 'cyberware')?.tableNote).toMatch(/MG/);
  });

  it('WEW-01 AudioVox: +2 do Aktorstwa liczy serwer, śpiew zostaje notką dla MG', () => {
    const sheet = { cyberware: [row(audiovox)] };
    expect(cpredChromeSkillBonus(sheet, 'acting')?.value).toBe(2);
    expect(cpredChromeSkillBonus(sheet, 'play-instrument')).toBe(null);
    expect(cpredChromeModOf(row(audiovox), 'cyberware')?.tableNote).toMatch(/MG/);
  });

  it('REK-14 / SYN-12 smartgun pyta o Uchwyt podskórny albo Złącza interfejsu — po nazwie', () => {
    const need = ['Złącza interfejsu', 'Uchwyt podskórny'];
    expect(hasRequiredCyberware(need, ['Uchwyt podskórny'])).toBe(true);
    expect(hasRequiredCyberware(need, ['Złącza interfejsu'])).toBe(true);
    expect(hasRequiredCyberware(need, ['Cyberręka'])).toBe(false);
  });
});

describe('chrom-macierz 79a: czego tabela chromu nie zna', () => {
  it('ZEW-02 Pancerz podskórny nie jest wierszem tabeli chromu — od 79g1 OB daje wiersz pancerza', () => {
    expect(cpredChromeModOf(row(subdermalArmor), 'cyberware')).toBe(null);
    expect(cpredActiveChrome({ cyberware: [row(subdermalArmor)] })).toEqual([]);
    // Etap 79g1 (G1, #89): skutek to wiersze pancerza z `chromeplating.ts`.
    expect(cpredChromePlatingOf(row(subdermalArmor))?.sp).toBe(11);
  });

  it('REK-09 cyberbroń (Rosomaki) nie jest wierszem tabeli chromu — od 79e1 jest bronią', () => {
    expect(cpredChromeModOf(row(wolvers), 'cyberware')).toBe(null);
    // Etap 79e1 (M9): wiersz broni daje `cyberweapons.ts`, a nie tabela chromu.
    expect(cpredChromeWeaponSpecOf(row(wolvers))?.weaponId).toBe('weapon.heavy-melee');
  });

  it('PRZ-11 EMP losuje dwie nazwy, a od 79g2 wyłączony chrom przestaje działać (#90)', () => {
    const rows = [row(neuralLink), row(kerenzikov)];
    // Kość zawsze wskazuje ostatni wiersz puli: najpierw Kerenzikov, potem Sprzęg.
    const disabled = cpredEmpDisabled(rows, (sides) => sides);
    expect(disabled).toEqual(['Kerenzikov', 'Sprzęg neuralny']);
    expect(cpredChromeInitiative({ cyberware: rows })).toEqual({ label: 'Kerenzikov', value: 2 });
    // Etap 79g2 (G2): stan karty `empOff` gasi skutek — Inicjatywy już nie ma.
    const ids = rows.map((piece, index) => ({ ...piece, id: `r${index}` }));
    expect(cpredChromeInitiative({ cyberware: ids, empOff: { rowIds: ['r1'] } })).toBe(null);
  });
});
