/**
 * Etap 79f — Sandevistan, Rolki, Dopalacz skoku i skutek „w parze” (G5, G6,
 * G7; decyzje MG z 04.12 i 05.12). Testy porównują liczby i `id`, nie zdania
 * opisu z podręcznika.
 */
import { describe, expect, it } from 'vitest';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  normalizeCharacterData,
  parseCharacterData,
  type CpredCharacterData,
  type CpredCyberwareRow,
} from './character.js';
import {
  cpredChromeInitiative,
  cpredChromeJumpCost,
  cpredChromeModOf,
  cpredChromeRequirementNote,
  cpredChromeRunBonus,
  cpredChromeSkillBonus,
  cpredChromeSpeedwareClash,
} from './chromestats.js';
import { cpredChromeFit, cpredChromeFitBody } from './chromefit.js';
import type { CyberwareEntry } from './compendium.js';
import { cyberwareInstallRefusal } from './cyberware.js';
import { cpredSheetInitiative } from './initiative.js';
import {
  CPRED_SANDEVISTAN_BONUS,
  cpredSandevistanOn,
  cpredSandevistanRefusal,
  cpredSandevistanStatus,
  cpredSandevistanSweep,
  readCpredSandevistan,
} from './sandevistan.js';
import { hotbarSlotsFor, type CpredHotbarActionSlot } from './hotbar.js';
import {
  CPRED_ACTION_JUMP,
  CPRED_ACTION_RUN,
  CPRED_ACTION_SANDEVISTAN,
  cpredMetresLeft,
  cpredRunMetres,
  freshCpredTurn,
  readCpredTurn,
  spendCpredTurn,
  withCpredMoveAllowance,
  type CpredTurnState,
} from './turn.js';
import { JUMP_COST_M } from '../../jump.js';

let nextId = 0;
function row(name: string, compendiumId: string, extra: Partial<CpredCyberwareRow> = {}) {
  nextId += 1;
  return { id: `c${nextId}`, name, notes: '', compendiumId, ...extra } as CpredCyberwareRow;
}

function sheet(overrides: Partial<CpredCharacterData> = {}): CpredCharacterData {
  return normalizeCharacterData({ ...createDefaultCharacterData(), ...overrides });
}

const NEURAL = () =>
  row('Sprzęg neuralny', 'cyberware.sprzeg-neuralny', {
    type: 'neuralware',
    foundation: true,
    slots: 5,
    bodySlot: 'neural',
  });
const KEREN = () =>
  row('Kerenzikov', 'cyberware.kerenzikov', { type: 'neuralware', bodySlot: 'neural' });
const SANDY = () =>
  row('Sandevistan', 'cyberware.sandevistan', { type: 'neuralware', bodySlot: 'neural' });
const SKATES = (bodySlot?: 'legLeft' | 'legRight') =>
  row('Rolki', 'cyberware.rolki', {
    type: 'cyberlimb',
    paired: true,
    ...(bodySlot ? { bodySlot } : {}),
  });
const BOOSTER = (bodySlot?: 'legLeft' | 'legRight') =>
  row('Dopalacz skoku', 'cyberware.dopalacz-skoku', {
    type: 'cyberlimb',
    paired: true,
    slotCost: 2,
    ...(bodySlot ? { bodySlot } : {}),
  });
const ENHANCE = (bodySlot?: 'eyeLeft' | 'eyeRight') =>
  row('Poprawa obrazu', 'cyberware.poprawa-obrazu', {
    type: 'cyberoptics',
    paired: true,
    ...(bodySlot ? { bodySlot } : {}),
  });

const registry = buildCpredRegistry(
  { skills: [{ id: 'perception', name: 'Percepcja', stat: 'int' }], roles: [] },
  [],
);

describe('G7 — skutek „w parze” (wariant a)', () => {
  it('sztuka w lewym i prawym oku — para; dwie w jednym oku — nie', () => {
    expect(cpredChromeSkillBonus(sheet({ cyberware: [ENHANCE('eyeLeft')] }), 'perception')).toBe(
      null,
    );
    expect(
      cpredChromeSkillBonus(
        sheet({ cyberware: [ENHANCE('eyeLeft'), ENHANCE('eyeRight')] }),
        'perception',
      )?.value,
    ).toBe(2);
    expect(
      cpredChromeSkillBonus(
        sheet({ cyberware: [ENHANCE('eyeLeft'), ENHANCE('eyeLeft')] }),
        'perception',
      ),
    ).toBe(null);
  });

  it('wiersz bez miejsca uzupełnia brakującą stronę (decyzja MG z 05.12)', () => {
    expect(
      cpredChromeSkillBonus(sheet({ cyberware: [ENHANCE('eyeLeft'), ENHANCE()] }), 'perception')
        ?.value,
    ).toBe(2);
    expect(
      cpredChromeSkillBonus(sheet({ cyberware: [ENHANCE(), ENHANCE()] }), 'perception')?.value,
    ).toBe(2);
    expect(cpredChromeSkillBonus(sheet({ cyberware: [ENHANCE()] }), 'perception')).toBe(null);
  });

  it('karta pisze notkę przy sztuce bez pary, a przy parze milczy', () => {
    const mod = cpredChromeModOf({ name: 'Rolki' }, 'cyberware')!;
    const one = sheet({ cyberware: [SKATES('legLeft')] });
    expect(cpredChromeRequirementNote(mod, one)).toMatch(/cybernodze/);
    const two = sheet({ cyberware: [SKATES('legLeft'), SKATES('legRight')] });
    expect(cpredChromeRequirementNote(mod, two)).toBe(null);
  });
});

describe('G6 — Rolki i Dopalacz skoku', () => {
  it('Rolki w parze dają +6 m przy Biegu, w jednej nodze nic', () => {
    expect(cpredChromeRunBonus(sheet({ cyberware: [SKATES('legLeft')] }))).toBe(null);
    expect(
      cpredChromeRunBonus(sheet({ cyberware: [SKATES('legLeft'), SKATES('legRight')] })),
    ).toEqual({ label: 'Rolki', metres: 6 });
  });

  it('Dopalacz skoku w parze: Skok za połowę metrów', () => {
    expect(cpredChromeJumpCost(sheet())).toBe(JUMP_COST_M);
    expect(cpredChromeJumpCost(sheet({ cyberware: [BOOSTER('legLeft')] }))).toBe(JUMP_COST_M);
    expect(
      cpredChromeJumpCost(sheet({ cyberware: [BOOSTER('legLeft'), BOOSTER('legRight')] })),
    ).toBe(JUMP_COST_M / 2);
  });

  it('budżet tury: Bieg z Rolkami dokłada 6 m ponad dwie Akcje Ruchu', () => {
    const allowance = { metresPerMove: 12, runBonusM: 6 };
    let turn: CpredTurnState = freshCpredTurn(allowance);
    expect(cpredRunMetres(turn)).toBe(18);
    expect(cpredMetresLeft(turn)).toBe(12);
    // Bieg bez wcześniejszej Akcji Ruchu odmawia — najpierw marsz.
    const ran = spendCpredTurn(turn, { kind: 'action', actionId: CPRED_ACTION_RUN });
    expect(ran.ok).toBe(false);
    const walked = spendCpredTurn(turn, { kind: 'move', metres: 12 });
    expect(walked.ok).toBe(true);
    if (!walked.ok) return;
    turn = walked.state;
    const run = spendCpredTurn(turn, { kind: 'action', actionId: CPRED_ACTION_RUN });
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(cpredMetresLeft(run.state)).toBe(18);
    const far = spendCpredTurn(run.state, { kind: 'move', metres: 18 });
    expect(far.ok).toBe(true);
    const tooFar = spendCpredTurn(run.state, { kind: 'move', metres: 18.5 });
    expect(tooFar.ok).toBe(false);
  });

  it('marsz w pas Biegu („extra”) liczy Rolki; bez Biegu 6 m nie ma', () => {
    const turn = freshCpredTurn({ metresPerMove: 12, runBonusM: 6 });
    expect(spendCpredTurn(turn, { kind: 'move', metres: 30, extra: true }).ok).toBe(true);
    expect(spendCpredTurn(turn, { kind: 'move', metres: 30.5, extra: true }).ok).toBe(false);
    expect(spendCpredTurn(turn, { kind: 'move', metres: 13 }).ok).toBe(false);
  });

  it('Rolki zdjęte w trakcie tury znikają z budżetu; zapis przeżywa odczyt', () => {
    const turn = freshCpredTurn({ metresPerMove: 12, runBonusM: 6 });
    expect(readCpredTurn(JSON.parse(JSON.stringify(turn))).runBonusM).toBe(6);
    const without = withCpredMoveAllowance(turn, { metresPerMove: 12 });
    expect(without.runBonusM).toBeUndefined();
    expect(cpredRunMetres(without)).toBe(12);
  });
});

describe('G5 — jeden dopalacz prędkości (PRZ-05)', () => {
  const entry = (id: string, name: string): CyberwareEntry => ({
    id,
    name,
    category: 'cyberware',
    cost: 500,
    type: 'neuralware',
    install: 'clinic',
    humanityLoss: '2k6',
  });
  const sandevistan = entry('cyberware.sandevistan', 'Sandevistan');
  const kerenzikov = entry('cyberware.kerenzikov', 'Kerenzikov');

  it('Sandevistan obok Kerenzikova i odwrotnie — odmowa; ten sam rodzaj i pusty Sprzęg — nie', () => {
    expect(cyberwareInstallRefusal([NEURAL(), KEREN()], sandevistan)).toBe('SPEEDWARE_TAKEN');
    expect(cyberwareInstallRefusal([NEURAL(), SANDY()], kerenzikov, 'neural')).toBe(
      'SPEEDWARE_TAKEN',
    );
    expect(cyberwareInstallRefusal([NEURAL()], sandevistan)).toBe(null);
    expect(cpredChromeSpeedwareClash([KEREN()], { name: 'Kerenzikov' })).toBe(null);
    // Wiersz wpisany ręką rozpoznaje się po nazwie.
    expect(cpredChromeSpeedwareClash([{ name: 'kerenzikov' }], { name: 'Sandevistan' })?.id).toBe(
      'kerenzikov',
    );
  });

  it('werdykt przed zakupem mówi, który dopalacz już siedzi', () => {
    const neural = {
      ...entry('cyberware.sprzeg-neuralny', 'Sprzęg neuralny'),
      foundation: true,
      slots: 5,
    };
    const body = cpredChromeFitBody([NEURAL(), KEREN()], [], [neural, sandevistan, kerenzikov]);
    const fit = cpredChromeFit(body, sandevistan);
    expect(fit?.verdict).toBe('speedwareTaken');
    expect(fit?.ok).toBe(false);
    expect(fit?.confirm).toBe(false);
    expect(fit?.message).toMatch(/Kerenzikov/);
  });
});

describe('G5 — Sandevistan', () => {
  const owner = () => sheet({ cyberware: [NEURAL(), SANDY()] });

  it('wyłączony nic nie daje, włączony +3 do Inicjatywy (do sumy, nie do remisu)', () => {
    const off = cpredSheetInitiative(owner(), registry);
    const on = cpredSheetInitiative(
      { ...owner(), sandevistan: cpredSandevistanOn({ round: null, minutes: 1000 }) },
      registry,
    );
    expect(on.modifier).toBe(off.modifier + CPRED_SANDEVISTAN_BONUS);
    expect(on.tieBreak).toBe(off.tieBreak);
    expect(on.label).toContain('Sandevistan 3');
    expect(cpredChromeInitiative(owner())).toBe(null);
  });

  it('włączenie: minuta działania, godzina przerwy od zgaśnięcia', () => {
    const state = cpredSandevistanOn({ round: 4, minutes: 1000 });
    expect(state).toEqual({
      on: true,
      expiresAtRound: 24,
      expiresAtMinute: 1001,
      readyAtMinute: 1061,
    });
    // Runda 0 (starcie przed rundą 1) liczy się jak runda 1.
    expect(cpredSandevistanOn({ round: 0, minutes: 5 }).expiresAtRound).toBe(21);
    expect(cpredSandevistanOn({ round: null, minutes: 5 }).expiresAtRound).toBeUndefined();
  });

  it('stan i odmowy: brak, działa, przerwa, gotowy', () => {
    expect(cpredSandevistanRefusal(sheet(), 0)).toBe('NO_SANDEVISTAN');
    expect(cpredSandevistanStatus(owner(), 0)).toEqual({ kind: 'ready' });
    const on = { ...owner(), sandevistan: cpredSandevistanOn({ round: null, minutes: 1000 }) };
    expect(cpredSandevistanRefusal(on, 1000)).toBe('SANDEVISTAN_ON');
    const off = { ...owner(), sandevistan: { on: false, readyAtMinute: 1061 } };
    expect(cpredSandevistanStatus(off, 1030)).toEqual({ kind: 'cooldown', readyAtMinute: 1061 });
    expect(cpredSandevistanRefusal(off, 1030)).toBe('SANDEVISTAN_COOLDOWN');
    expect(cpredSandevistanRefusal(off, 1061)).toBe(null);
  });

  it('przemiatanie: gaśnie po terminie (runda albo minuta), znika po przerwie', () => {
    const state = cpredSandevistanOn({ round: 3, minutes: 1000 });
    expect(cpredSandevistanSweep(state, { round: 10, minutes: null })).toBeUndefined();
    expect(cpredSandevistanSweep(state, { round: 23, minutes: null })).toEqual({
      on: false,
      readyAtMinute: 1061,
    });
    expect(cpredSandevistanSweep(state, { round: null, minutes: 1001 })).toEqual({
      on: false,
      readyAtMinute: 1061,
    });
    const off = { on: false, readyAtMinute: 1061 };
    expect(cpredSandevistanSweep(off, { round: null, minutes: 1060 })).toBeUndefined();
    expect(cpredSandevistanSweep(off, { round: null, minutes: 1061 })).toBe(null);
    expect(cpredSandevistanSweep(null, { round: 1, minutes: 1 })).toBeUndefined();
  });

  it('czytnik karty: zły zapis odpada, wyłączony bez minuty gotowości też', () => {
    expect(readCpredSandevistan({ on: true, expiresAtMinute: 5, readyAtMinute: 65 })).toEqual({
      on: true,
      expiresAtMinute: 5,
      readyAtMinute: 65,
    });
    expect(readCpredSandevistan({ on: false })).toBe(null);
    expect(readCpredSandevistan('x')).toBe(null);
    expect(
      parseCharacterData(
        JSON.stringify({ ...createDefaultCharacterData(), sandevistan: { on: 'tak' } }),
        registry,
      ).sandevistan,
    ).toBe(null);
  });
});

describe('79f — kafle belki', () => {
  const base = {
    sheet: null,
    resolve: () => null,
    statuses: [] as string[],
    isGm: false,
  };
  const slotOf = (input: Parameters<typeof hotbarSlotsFor>[0], actionId: string) =>
    hotbarSlotsFor(input).find((slot) => slot.kind === 'action' && slot.actionId === actionId) as
      CpredHotbarActionSlot | undefined;

  it('Sandevistan: bez karty z nim — brak kafla; przed rzutem darmowy, po rzucie za Akcję', () => {
    expect(slotOf({ ...base, turn: null }, CPRED_ACTION_SANDEVISTAN)).toBeUndefined();
    const ready = { status: { kind: 'ready' as const }, minutes: 0, rolled: false };
    const free = slotOf({ ...base, turn: null, sandevistan: ready }, CPRED_ACTION_SANDEVISTAN);
    expect(free).toMatchObject({ cost: 'free', disabled: null, icon: 'cw-reflex' });
    const spent = { actionSpent: true, moveSpent: false };
    const paid = slotOf(
      { ...base, turn: spent, sandevistan: { ...ready, rolled: true } },
      CPRED_ACTION_SANDEVISTAN,
    );
    expect(paid?.cost).toBe('action');
    expect(paid?.disabled).toMatch(/Akcj/);
  });

  it('Sandevistan działa albo odpoczywa — kafel szary ze zdaniem', () => {
    const on = slotOf(
      {
        ...base,
        turn: null,
        sandevistan: { status: { kind: 'on', expiresAtRound: 21 }, minutes: 0, rolled: true },
      },
      CPRED_ACTION_SANDEVISTAN,
    );
    expect(on?.label).toBe('Sandevistan działa');
    expect(on?.disabled).toMatch(/do rundy 21/);
    const rest = slotOf(
      {
        ...base,
        turn: null,
        sandevistan: {
          status: { kind: 'cooldown', readyAtMinute: 100 },
          minutes: 70,
          rolled: false,
        },
      },
      CPRED_ACTION_SANDEVISTAN,
    );
    expect(rest?.disabled).toMatch(/za 30 min/);
  });

  it('Skok z Dopalaczem kosztuje 4 m — kafel liczy z tej liczby', () => {
    const jump = slotOf(
      { ...base, turn: null, moveMetresLeft: 5, jumpCostM: 4 },
      CPRED_ACTION_JUMP,
    );
    expect(jump).toMatchObject({ moveCostM: 4, disabled: null });
    const plain = slotOf({ ...base, turn: null, moveMetresLeft: 5 }, CPRED_ACTION_JUMP);
    expect(plain?.disabled).toMatch(/8 m/);
  });
});
