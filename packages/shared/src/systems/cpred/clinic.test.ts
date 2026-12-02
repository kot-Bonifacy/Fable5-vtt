import { describe, expect, it } from 'vitest';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  parseCharacterData,
  validateCharacterDataPatch,
  type CpredCharacterData,
  type CpredCriticalInjuryRow,
  type CpredRegistry,
} from './character.js';
import {
  CPRED_CLINIC_NIGHT_PRICE,
  cpredClinicBill,
  cpredClinicOffer,
  cpredClinicPrice,
  cpredOffersMedicalService,
} from './clinic.js';
import { cpredSheetHpMax } from './statblock.js';
import { CPRED_SURGERY_SKILL_ID } from './treatment.js';

/**
 * Płatne leczenie u lekarza-NPC-a (etap 66h2, s. 225): cennik wg najwyższego
 * PT, oferta z kart pacjenta i lekarza (która gałąź zdania, czy trzeba
 * Ustabilizowania) i rachunek za zaznaczone pozycje z nocą.
 */

const registry: CpredRegistry = buildCpredRegistry(
  {
    skills: [
      { id: 'first-aid', name: 'Pierwsza pomoc', stat: 'tech' },
      { id: 'paramedic', name: 'Ratownictwo medyczne', stat: 'tech' },
    ],
  },
  { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
);

function sheet(patch: Partial<CpredCharacterData> = {}): CpredCharacterData {
  const base = createDefaultCharacterData();
  return { ...base, stats: { ...base.stats, tech: 8, body: 6, will: 6 }, ...patch };
}

/** Doktor Wróbel w pigułce: TECH 8, Pierwsza pomoc 8, Ratownictwo 6, Chirurgia 4 pkt. */
function doctor(patch: Partial<CpredCharacterData> = {}): CpredCharacterData {
  return sheet({
    roleId: 'medtech',
    roleAbilityRank: 8,
    medicine: { surgery: 4 },
    skills: { 'first-aid': 8, paramedic: 6 },
    ...patch,
  });
}

function injury(id: string, quickFix: string, treatment: string): CpredCriticalInjuryRow {
  return { id, name: id, effect: '', quickFix, treatment } as CpredCriticalInjuryRow;
}

describe('cennik leczenia szpitalnego (s. 225)', () => {
  it('płaci się za najwyższe PT wizyty, nie za sumę zabiegów', () => {
    expect(cpredClinicPrice([10])).toBe(50);
    expect(cpredClinicPrice([13])).toBe(100);
    expect(cpredClinicPrice([15])).toBe(500);
    expect(cpredClinicPrice([17])).toBe(1000);
    expect(cpredClinicPrice([19])).toBe(1000);
    expect(cpredClinicPrice([13, 15, 10])).toBe(500);
  });

  it('PT między progami bierze niższy próg', () => {
    expect(cpredClinicPrice([12])).toBe(50);
    expect(cpredClinicPrice([14])).toBe(100);
    expect(cpredClinicPrice([16])).toBe(500);
  });

  it('wizyta bez zabiegów nic nie kosztuje', () => {
    expect(cpredClinicPrice([])).toBe(0);
  });
});

describe('oferta lekarza', () => {
  it('zdrowy pacjent bez ran nie ma czego leczyć', () => {
    const patient = sheet();
    patient.hpCurrent = cpredSheetHpMax(patient);
    expect(cpredClinicOffer(patient, doctor(), registry)).toEqual({ items: [], skipped: [] });
  });

  it('ranny bez stabilizacji dostaje Ustabilizowanie z PT progu ran i lepszą Umiejętnością', () => {
    const patient = sheet({ hpCurrent: 15 }); // 40 PW, próg Poważnie Rannego 20
    const offer = cpredClinicOffer(patient, doctor(), registry);
    expect(offer.items).toEqual([
      {
        id: 'stabilize',
        kind: 'stabilize',
        label: 'Ustabilizowanie',
        skillId: 'first-aid',
        skillName: 'Pierwsza pomoc',
        dv: 13,
      },
    ]);
    const better = cpredClinicOffer(
      patient,
      doctor({ skills: { 'first-aid': 2, paramedic: 7 } }),
      registry,
    );
    expect(better.items[0]!.skillId).toBe('paramedic');
  });

  it('ustabilizowany ranny nie płaci drugi raz, leżący na zerze zawsze', () => {
    const stable = sheet({ hpCurrent: 30, recovery: { stabilized: true, antibioticDays: 0 } });
    expect(cpredClinicOffer(stable, doctor(), registry).items).toEqual([]);
    const dying = sheet({ hpCurrent: 0, recovery: { stabilized: true, antibioticDays: 0 } });
    expect(cpredClinicOffer(dying, doctor(), registry).items[0]).toMatchObject({
      kind: 'stabilize',
      dv: 15,
    });
  });

  it('Rana idzie gałęzią z największym zapasem; remis — niższe PT', () => {
    const patient = sheet({
      hpCurrent: 40,
      criticalInjuries: [
        // Ratownictwo 8 + 6 = 14 vs 15 (−1), Chirurgia 8 + 8 = 16 vs 13 (+3).
        injury('zebra', 'Pierwsza pomoc PT 13', 'Ratownictwo medyczne PT 15 lub Chirurgia PT 13'),
      ],
    });
    const offer = cpredClinicOffer(patient, doctor(), registry);
    expect(offer.items).toEqual([
      {
        id: 'injury:zebra',
        kind: 'treatment',
        label: 'zebra',
        skillId: CPRED_SURGERY_SKILL_ID,
        skillName: 'Chirurgia',
        dv: 13,
        injuryId: 'zebra',
      },
    ]);
    // Lekarz bez Chirurgii bierze to, co ma.
    const nurse = cpredClinicOffer(patient, doctor({ medicine: {} }), registry);
    expect(nurse.items[0]).toMatchObject({ skillId: 'paramedic', dv: 15 });
  });

  it('„Łatanie trwale usuwa Efekt” leczy zdaniem z kolumny Łatania', () => {
    const patient = sheet({
      hpCurrent: 40,
      criticalInjuries: [
        injury('cialo-obce', 'Pierwsza pomoc PT 13', 'Łatanie trwale usuwa Efekt tej Rany.'),
      ],
    });
    expect(cpredClinicOffer(patient, doctor(), registry).items[0]).toMatchObject({
      skillId: 'first-aid',
      dv: 13,
    });
  });

  it('Rana bez drogi i Chirurgia u lekarza bez niej idą do pominiętych z powodem', () => {
    const patient = sheet({
      hpCurrent: 40,
      criticalInjuries: [
        injury('ramie', 'Nd.', 'Nd.'),
        injury('pluco', 'Ratownictwo medyczne PT 15', 'Chirurgia PT 15'),
      ],
    });
    const offer = cpredClinicOffer(patient, doctor({ roleId: null, medicine: {} }), registry);
    expect(offer.items).toEqual([]);
    expect(offer.skipped.map((row) => row.label)).toEqual(['ramie', 'pluco']);
    expect(offer.skipped[1]!.reason).toMatch(/Chirurgia/);
  });
});

describe('rachunek', () => {
  const patient = sheet({
    hpCurrent: 15,
    criticalInjuries: [injury('pluco', 'Ratownictwo medyczne PT 15', 'Chirurgia PT 15')],
  });
  const offer = cpredClinicOffer(patient, doctor(), registry);

  it('całość płaci wg najwyższego PT, Ustabilizowanie idzie pierwsze', () => {
    const result = cpredClinicBill(offer, ['injury:pluco', 'stabilize'], false);
    if (!result.ok) throw new Error(result.error);
    expect(result.bill.items.map((item) => item.id)).toEqual(['stabilize', 'injury:pluco']);
    expect(result.bill).toMatchObject({ topDv: 15, carePrice: 500, nightPrice: 0, total: 500 });
  });

  it('odznaczona operacja zostawia tańsze Ustabilizowanie', () => {
    const result = cpredClinicBill(offer, ['stabilize'], false);
    if (!result.ok) throw new Error(result.error);
    expect(result.bill.total).toBe(100);
  });

  it('nocleg dolicza się osobno i może być jedyną pozycją', () => {
    const both = cpredClinicBill(offer, ['stabilize'], true);
    if (!both.ok) throw new Error(both.error);
    expect(both.bill.total).toBe(100 + CPRED_CLINIC_NIGHT_PRICE);
    const night = cpredClinicBill(offer, [], true);
    if (!night.ok) throw new Error(night.error);
    expect(night.bill).toMatchObject({
      topDv: null,
      carePrice: 0,
      total: CPRED_CLINIC_NIGHT_PRICE,
    });
  });

  it('pusta wizyta i pozycja spoza oferty to odmowa', () => {
    expect(cpredClinicBill(offer, [], false)).toEqual({ ok: false, error: 'NOTHING_SELECTED' });
    expect(cpredClinicBill(offer, ['injury:noga'], false)).toEqual({
      ok: false,
      error: 'UNKNOWN_CLINIC_ITEM',
    });
  });
});

describe('pole karty `medicalService`', () => {
  it('brak pola znaczy nie, łata przyjmuje tylko tak / nie, odczyt je zachowuje', () => {
    expect(cpredOffersMedicalService(createDefaultCharacterData())).toBe(false);
    const patchOf = (input: Record<string, unknown>) => {
      const result = validateCharacterDataPatch(input, registry);
      return result.ok ? result.patch : null;
    };
    expect(patchOf({ medicalService: 'tak' })).toEqual({});
    expect(patchOf({ medicalService: true })).toEqual({
      medicalService: true,
    });
    const stored = JSON.stringify({ ...createDefaultCharacterData(), medicalService: true });
    expect(cpredOffersMedicalService(parseCharacterData(stored, registry))).toBe(true);
  });
});
