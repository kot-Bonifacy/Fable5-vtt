/**
 * Etap 79h1 — zmysły, gaz, notki, Sieć (G10, G11, G12, G15, G16; bramka MG
 * z 04.12, decyzje z 05.12). Testy porównują liczby i `id`, nie zdania opisu.
 */
import { describe, expect, it } from 'vitest';
import type { CpredAmmoCheck } from './ammo.js';
import type { CpredCyberwareRow } from './character.js';
import {
  CPRED_EAR_INJURY_ID,
  CPRED_EYE_INJURY_ID,
  cpredAmmoGuard,
  cpredAmmoIsGas,
  cpredSmokeIgnoredBy,
  cpredTwoCyberEyes,
} from './chromeair.js';
import {
  CPRED_CHROME_MODS,
  cpredChromeHearingModifiers,
  cpredChromeModOf,
  cpredChromeRadar,
  describeCpredChromeMod,
} from './chromestats.js';
import { cpredJackInProblem } from './netrun.js';
import { radarAngleDeg, radarCompass, radarStep } from '../../radar.js';

function cw(
  id: string,
  compendiumId: string,
  name: string,
  extra: Partial<CpredCyberwareRow> = {},
): CpredCyberwareRow {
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

const AUDIO = cw('au', 'cyberware.zestaw-cyberaudio', 'Zestaw cyberaudio', {
  type: 'cyberaudio',
  foundation: true,
});
const HEARING = cw('h', 'cyberware.ulepszony-sluch', 'Ulepszony słuch', { type: 'cyberaudio' });
const DAMPER = cw('d', 'cyberware.wygluszacz', 'Wygłuszacz', { type: 'cyberaudio' });
const FILTERS = cw('f', 'cyberware.filtry-nosowe', 'Filtry nosowe', { type: 'internal' });
const AIR = cw('a', 'cyberware.niezalezny-zapas-powietrza', 'Niezależny zapas powietrza', {
  type: 'internal',
});
const RADAR = cw('r', 'cyberware.radar-sonar', 'Radar/Sonar', { type: 'internal' });
const eye = (side: 'eyeLeft' | 'eyeRight') =>
  cw(`e-${side}`, 'cyberware.cyberoko', 'Cyberoko', {
    type: 'cyberoptics',
    foundation: true,
    bodySlot: side,
  });
const dazzle = (side: 'eyeLeft' | 'eyeRight') =>
  cw(`ad-${side}`, 'cyberware.przeciwoslepiacz', 'Przeciwoślepiacz', {
    type: 'cyberoptics',
    bodySlot: side,
  });
const LINK = cw('n', 'cyberware.sprzeg-neuralny', 'Sprzęg neuralny', {
  type: 'neuralware',
  foundation: true,
});
const PLUGS = cw('pl', 'cyberware.zlacza-interfejsu', 'Złącza interfejsu', {
  type: 'neuralware',
});

function gasCheck(failure: CpredAmmoCheck['failure']): Pick<CpredAmmoCheck, 'failure'> {
  return { failure };
}
const TEAR = { id: 'ammo.tear-gas', check: gasCheck({ injuries: [CPRED_EYE_INJURY_ID] }) };
const BIOTOXIN = { id: 'ammo.biotoxin', check: gasCheck({ damage: '3k6' }) };
const SLEEP_SAMPLE = {
  id: 'ammo.sample-sleeper',
  check: { inhaled: true, failure: { statuses: ['prone', 'unconscious'] } },
};
const FLASH = {
  id: 'ammo.flashbang',
  check: gasCheck({ injuries: [CPRED_EAR_INJURY_ID, CPRED_EYE_INJURY_ID] }),
};
const EMP = { id: 'ammo.emp', check: gasCheck({ statuses: ['emp'] }) };

describe('79h1 G11 — Ulepszony słuch w Percepcji serwera', () => {
  it('daje jeden wiersz +2, także z dwóch sztuk', () => {
    expect(cpredChromeHearingModifiers({ cyberware: [AUDIO, HEARING] })).toEqual([
      { label: 'Ulepszony słuch', value: 2, kind: 'situational' },
    ]);
    expect(
      cpredChromeHearingModifiers({ cyberware: [AUDIO, HEARING, { ...HEARING, id: 'h2' }] }),
    ).toHaveLength(1);
  });

  it('nic bez wszczepu i nic pod EMP', () => {
    expect(cpredChromeHearingModifiers({ cyberware: [AUDIO] })).toEqual([]);
    expect(
      cpredChromeHearingModifiers({ cyberware: [AUDIO, HEARING], empOff: { rowIds: ['h'] } }),
    ).toEqual([]);
  });
});

describe('79h1 G12 — gaz i hukbłysk', () => {
  it('gazem jest wpis z listy albo z polem `inhaled`, i tylko z granatu', () => {
    expect(cpredAmmoIsGas(TEAR, true)).toBe(true);
    expect(cpredAmmoIsGas(BIOTOXIN, true)).toBe(true);
    expect(cpredAmmoIsGas(BIOTOXIN, false)).toBe(false);
    expect(cpredAmmoIsGas(SLEEP_SAMPLE, true)).toBe(true);
    expect(cpredAmmoIsGas(FLASH, true)).toBe(false);
    expect(cpredAmmoIsGas(EMP, true)).toBe(false);
  });

  it('Filtry nosowe i Niezależny zapas powietrza pomijają Test gazu z granatu', () => {
    expect(cpredAmmoGuard({ cyberware: [FILTERS] }, BIOTOXIN, { viaArea: true }).immune).toBe(
      'Filtry nosowe',
    );
    expect(cpredAmmoGuard({ cyberware: [AIR] }, SLEEP_SAMPLE, { viaArea: true }).immune).toBe(
      'Niezależny zapas powietrza',
    );
    // Strzała z biotoksyną wstrzykuje — filtr nic nie da.
    expect(cpredAmmoGuard({ cyberware: [FILTERS] }, BIOTOXIN, { viaArea: false }).immune).toBe(
      null,
    );
    // EMP nie jest gazem.
    expect(cpredAmmoGuard({ cyberware: [FILTERS] }, EMP, { viaArea: true }).immune).toBe(null);
  });

  it('Filtry wyłączone EMP nie filtrują', () => {
    const sheet = { cyberware: [FILTERS], empOff: { rowIds: ['f'] } };
    expect(cpredAmmoGuard(sheet, BIOTOXIN, { viaArea: true }).immune).toBe(null);
    expect(cpredSmokeIgnoredBy(sheet)).toBe(null);
    expect(cpredSmokeIgnoredBy({ cyberware: [FILTERS] })).toBe('Filtry nosowe');
  });

  it('dwoje cyberoczu — gaz łzawiący bez Urazu oka, więc bez Testu', () => {
    const two = { cyberware: [eye('eyeLeft'), eye('eyeRight')] };
    expect(cpredTwoCyberEyes(two)).toBe(true);
    expect(cpredAmmoGuard(two, TEAR, { viaArea: true }).immune).toBe('Cyberoczy');
    const one = { cyberware: [eye('eyeLeft')] };
    expect(cpredTwoCyberEyes(one)).toBe(false);
    expect(cpredAmmoGuard(one, TEAR, { viaArea: true }).immune).toBe(null);
    // Wyłączone EMP cyberoczy dalej nie są biologiczne.
    expect(
      cpredAmmoGuard({ ...two, empOff: { rowIds: ['e-eyeLeft'] } }, TEAR, { viaArea: true }).immune,
    ).toBe('Cyberoczy');
  });

  it('Wygłuszacz zdejmuje hukbłyskowi Uraz ucha, Test zostaje', () => {
    const guard = cpredAmmoGuard({ cyberware: [AUDIO, DAMPER] }, FLASH, { viaArea: true });
    expect(guard.immune).toBe(null);
    expect(guard.dropInjuries).toEqual([CPRED_EAR_INJURY_ID]);
    expect(guard.notes).toHaveLength(1);
  });

  it('Przeciwoślepiacz działa w parze; z Wygłuszaczem hukbłysk nie ma Testu', () => {
    const single = { cyberware: [eye('eyeLeft'), eye('eyeRight'), dazzle('eyeLeft')] };
    expect(cpredAmmoGuard(single, FLASH, { viaArea: true }).dropInjuries).toEqual([]);
    const pair = {
      cyberware: [eye('eyeLeft'), eye('eyeRight'), dazzle('eyeLeft'), dazzle('eyeRight')],
    };
    expect(cpredAmmoGuard(pair, FLASH, { viaArea: true }).dropInjuries).toEqual([
      CPRED_EYE_INJURY_ID,
    ]);
    const both = { cyberware: [...pair.cyberware, AUDIO, DAMPER] };
    expect(cpredAmmoGuard(both, FLASH, { viaArea: true }).immune).toBe(
      'Przeciwoślepiacz i Wygłuszacz',
    );
  });
});

describe('79h1 G15 — notki dla stołu', () => {
  it('Analizator biochemiczny, Dopalacz zapachu i wykrywacz kłamstw mają notkę', () => {
    for (const id of [
      'cyberware.analizator-biochemiczny',
      'cyberware.dopalacz-zapachu',
      'cyberware.analizator-stresu-w-glosie',
    ]) {
      const mod = cpredChromeModOf({ name: '', compendiumId: id }, 'cyberware');
      expect(mod?.tableNote, id).toBeTruthy();
      expect(describeCpredChromeMod(mod!)).toContain(mod!.tableNote!);
    }
  });

  it('każdy wiersz tabeli ma unikalne id', () => {
    const ids = CPRED_CHROME_MODS.map((mod) => mod.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('79h1 G16 — Sieć wymaga Złączy interfejsu', () => {
  it('bez Złączy odmowa, ze Złączami przechodzi', () => {
    expect(cpredJackInProblem({ cyberware: [LINK] })).toBe('NET_NO_PLUGS');
    expect(cpredJackInProblem({ cyberware: [LINK, PLUGS] })).toBe(null);
  });

  it('Złącza albo Sprzęg pod EMP — odmowa EMP', () => {
    expect(cpredJackInProblem({ cyberware: [LINK, PLUGS], empOff: { rowIds: ['pl'] } })).toBe(
      'NET_CHROME_EMP',
    );
    expect(cpredJackInProblem({ cyberware: [LINK, PLUGS], empOff: { rowIds: ['n'] } })).toBe(
      'NET_CHROME_EMP',
    );
  });

  it('wbudowany Cyberdek pod EMP — odmowa, choć Złącza działają', () => {
    const deck = cw('dk', 'cyberware.cyberdek', 'Cyberdek', {
      type: 'cyberlimb',
      bodySlot: 'armLeft',
      slotFamily: 'cyberlimb',
    });
    const sheet = { cyberware: [LINK, PLUGS, deck], cyberdeck: { builtIn: 'dk' } };
    expect(cpredJackInProblem(sheet)).toBe(null);
    expect(cpredJackInProblem({ ...sheet, empOff: { rowIds: ['dk'] } })).toBe('NET_CHROME_EMP');
  });
});

describe('79h1 G10 — Radar/Sonar', () => {
  it('zasięg 50 m z wszczepu, nic pod EMP', () => {
    expect(cpredChromeRadar({ cyberware: [RADAR] })).toEqual({ label: 'Radar/Sonar', rangeM: 50 });
    expect(cpredChromeRadar({ cyberware: [RADAR], empOff: { rowIds: ['r'] } })).toBe(null);
  });

  it('kierunek: góra mapy to północ', () => {
    const o = { x: 0, y: 0 };
    expect(radarCompass(radarAngleDeg(o, { x: 10, y: 0 }))).toBe('wschód');
    expect(radarCompass(radarAngleDeg(o, { x: 0, y: -10 }))).toBe('północ');
    expect(radarCompass(radarAngleDeg(o, { x: 10, y: -10 }))).toBe('północny wschód');
    expect(radarCompass(radarAngleDeg(o, { x: -10, y: 10 }))).toBe('południowy zachód');
  });

  it('nowy kontakt pika raz; stojący nie pika; zgubiony i odzyskany pika znowu', () => {
    let state = new Set<string>();
    const run = (contact: boolean, moved: boolean) => {
      const step = radarStep(state, [{ id: 'x', contact, moved }]);
      state = step.next;
      return step.pings;
    };
    expect(run(true, false)).toEqual([]); // stoi w zasięgu — cisza
    expect(run(true, true)).toEqual(['x']); // ruszył się — pik
    expect(run(true, true)).toEqual([]); // dalej idzie — bez pików
    expect(run(false, true)).toEqual([]); // wyszedł z zasięgu / widać go
    expect(run(true, true)).toEqual(['x']); // wrócił — pik
  });
});
