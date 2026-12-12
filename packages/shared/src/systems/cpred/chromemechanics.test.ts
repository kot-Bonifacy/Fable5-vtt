import { describe, expect, it } from 'vitest';
import type { CyberwareEntry } from './compendium.js';
import { cpredDescribeCyberwareMechanics } from './chromemechanics.js';

function chrome(
  id: string,
  name: string,
  extra: Partial<Omit<CyberwareEntry, 'id' | 'name' | 'category'>> = {},
): CyberwareEntry {
  return { id, name, category: 'cyberware', cost: 100, ...extra };
}

const skillName = (id: string) =>
  ({
    'personal-grooming': 'Atrakcyjność',
    perception: 'Percepcja',
    'lip-reading': 'Czytanie z ruchu warg',
    'conceal-reveal-object': 'Ukrycie/Znalezienie przedmiotu',
  })[id] ?? id;

describe('cpredDescribeCyberwareMechanics (etap 84c)', () => {
  it('opisuje wpisy z tabeli CPRED_CHROME_MODS (Cechy, Umiejętności, Inicjatywa, pary, razem)', () => {
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.kerenzikov', 'Kerenzikov'), skillName),
    ).toBe('Inicjatywa +2');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.poprawa-obrazu', 'Poprawa obrazu'),
        skillName,
      ),
    ).toContain('+2: Percepcja, Czytanie z ruchu warg, Ukrycie/Znalezienie przedmiotu');
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.chemskora', 'Chemskóra'), skillName),
    ).toContain('działa razem z: Techfryz');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.zlacza-interfejsu', 'Złącza interfejsu'),
        skillName,
      ),
    ).toContain('wymagane do Sieci');
  });

  it('opisuje cyberbroń, broń wbudowaną, Cyberdek, Wysuwaną tarczę, pancerz i schowki', () => {
    expect(cpredDescribeCyberwareMechanics(chrome('cyberware.rosomaki', 'Rosomaki'))).toContain(
      'cyberbroń w karcie (3k6, LA 2)',
    );
    const fangs = cpredDescribeCyberwareMechanics(chrome('cyberware.wampirki', 'Wampirki'));
    expect(fangs).toContain('cyberbroń w karcie (1k6, LA 2, doskonała (+1 do ataku))');
    expect(fangs).toContain('schowek na fiolkę trucizny');

    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.wysuwana-bron-biala', 'Wysuwana broń biała'),
      ),
    ).toContain('wbudowuje jednoręczną broń białą');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.wysuwana-bron-dystansowa', 'Wysuwana broń dystansowa'),
      ),
    ).toContain('wbudowuje jednoręczną broń dystansową');
    expect(cpredDescribeCyberwareMechanics(chrome('cyberware.cyberdek', 'Cyberdek'))).toContain(
      '+1 gniazdo deku',
    );
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.wysuwana-tarcza', 'Wysuwana tarcza')),
    ).toContain('tarcza kuloodporna OB 10');
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.pancerz-podskorny', 'Pancerz podskórny')),
    ).toContain('pancerz OB 11');
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.kieszen-podskorna', 'Kieszeń podskórna')),
    ).toContain('schowek niewidoczny w przeszukaniu');
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.ukryta-kabura', 'Ukryta kabura')),
    ).toContain('broń, którą da się ukryć');
  });

  it('opisuje Edytor bólu, Przeciwciała, Uchwyt podskórny, Wzmocnioną osłonę, gniazda i podstawy', () => {
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.edytor-bolu', 'Edytor bólu')),
    ).toContain('Poważnie rannego');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.ulepszone-przeciwciala', 'Ulepszone przeciwciała'),
      ),
    ).toContain('BC × 2 PW');
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.uchwyt-podskorny', 'Uchwyt podskórny')),
    ).toContain('smartguna');
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.wzmocniona-oslona', 'Wzmocniona osłona')),
    ).toContain('EMP');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.gniazdo-czipow', 'Gniazdo czipów', { chipSockets: 1 }),
      ),
    ).toContain('1 miejsce na czip');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.system-nasluchowy', 'System nasłuchowy', {
          extraSlots: 5,
          extraSlotsFamily: 'cyberaudio',
        }),
      ),
    ).toBe('+5 dodatkowych gniazd dla: Cyberaudio');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.cyberreka', 'Cyberręka', {
          type: 'cyberlimb',
          limb: 'arm',
          foundation: true,
          slots: 4,
        }),
      ),
    ).toContain('pięść w bijatyce min. 2k6');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.cyberoko', 'Cyberoko', {
          type: 'cyberoptics',
          foundation: true,
          slots: 3,
        }),
      ),
    ).toContain('gazem łzawiącym');
    expect(
      cpredDescribeCyberwareMechanics(
        chrome('cyberware.sprzeg-neuralny', 'Sprzęg neuralny', {
          type: 'neuralware',
          foundation: true,
          slots: 5,
        }),
      ),
    ).toBe('podstawa (5 gniazd)');
  });

  it('zwraca null dla wpisów czysto fabularnych', () => {
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.biomonitor', 'Biomonitor')),
    ).toBeNull();
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.zmiantakty', 'Zmiantakty')),
    ).toBeNull();
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.wyswietlacz', 'Wyświetlacz')),
    ).toBeNull();
    expect(
      cpredDescribeCyberwareMechanics(chrome('cyberware.czip-pamieci', 'Czip pamięci')),
    ).toBeNull();
  });
});
