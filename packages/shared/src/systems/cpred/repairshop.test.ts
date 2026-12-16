import { describe, expect, it } from 'vitest';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  validateCharacterDataPatch,
  type CpredArmorRow,
  type CpredRegistry,
} from './character.js';
import {
  cpredOffersRepairService,
  cpredRepairShopArmorPrice,
  cpredRepairShopBill,
  cpredRepairShopOffer,
} from './repairshop.js';
import { cpredVehicleFromCatalog, readCpredVehicle } from './vehicles.js';

/**
 * Płatna naprawa u technika-NPC-a (decyzje MG z 29.11): pancerz za połowę
 * ceny katalogowej z „Cena %” sklepu, auto ceną warsztatu, PT i czas z s. 140
 * i s. 147, rachunek jako suma zaznaczonych.
 */

const registry: CpredRegistry = buildCpredRegistry(
  {
    skills: [
      { id: 'basic-tech', name: 'Podstawowe naprawy', stat: 'tech' },
      { id: 'land-vehicle-tech', name: 'Naprawa pojazdów lądowych', stat: 'tech' },
    ],
  },
  { roles: [{ id: 'tech', name: 'Technik', ability: 'Twórca' }] },
);

const jacket = (extra: Partial<CpredArmorRow> = {}): CpredArmorRow => ({
  id: 'a1',
  name: 'Lekka kurtka kuloodporna',
  notes: '',
  sp: 11,
  spCurrent: 7,
  location: 'body',
  ...extra,
});

const car = (hp: number) =>
  readCpredVehicle({
    ...cpredVehicleFromCatalog({
      id: 'vehicle.test',
      vehicleKind: 'car',
      hp: 50,
      seats: 4,
      move: 20,
    }),
    hp,
  });

describe('cena naprawy pancerza', () => {
  it('to połowa ceny katalogowej, bez względu na zużycie', () => {
    expect(cpredRepairShopArmorPrice(100)).toBe(50);
    expect(cpredRepairShopArmorPrice(500)).toBe(250);
  });

  it('liczy „Cena %” sklepu technika i nigdy nie spada do zera', () => {
    expect(cpredRepairShopArmorPrice(100, 80)).toBe(40);
    expect(cpredRepairShopArmorPrice(0)).toBe(1);
  });
});

describe('oferta technika', () => {
  it('bierze starty pancerz z PT i czasem pasma ceny (s. 140)', () => {
    const offer = cpredRepairShopOffer(
      {
        armor: [
          { row: jacket(), category: 'premium', price: 100 },
          {
            row: jacket({ id: 'a2', name: 'Cała', spCurrent: 11 }),
            category: 'premium',
            price: 100,
          },
        ],
        vehicles: [],
      },
      registry,
    );
    expect(offer.items).toEqual([
      {
        id: 'armor:a1',
        kind: 'armor',
        targetId: 'a1',
        label: 'Lekka kurtka kuloodporna',
        state: 'OB 7/11',
        skillId: 'basic-tech',
        skillName: 'Podstawowe naprawy',
        dv: 17,
        minutes: 24 * 60,
        price: 50,
      },
    ]);
  });

  it('pancerz z chromu technik naprawia Cyberinżynierią (16.12)', () => {
    const offer = cpredRepairShopOffer(
      {
        armor: [
          {
            row: jacket({ id: 'chrome:cw-1/head', name: 'Splot skórny', location: 'head' }),
            category: 'premium',
            price: 100,
          },
        ],
        vehicles: [],
      },
      registry,
    );
    expect(offer.items[0]).toMatchObject({ skillId: 'cybertech', skillName: 'Cyberinżynieria' });
  });

  it('łata Prowizorki też idzie do zwykłej naprawy', () => {
    const offer = cpredRepairShopOffer(
      {
        armor: [
          {
            row: jacket({ spCurrent: 11, fieldRepair: { restoredFrom: 4, minutes: 20 } }),
            category: 'costly',
            price: 50,
          },
        ],
        vehicles: [],
      },
      registry,
    );
    expect(offer.items[0]).toMatchObject({ state: 'OB 11/11 (prowizorka)', dv: 13, price: 25 });
  });

  it('auto klienta wycenia jak warsztat, PT i czas ze stopnia uszkodzeń (s. 147)', () => {
    const offer = cpredRepairShopOffer(
      {
        armor: [],
        vehicles: [
          { id: 'v1', name: 'Włóczęga', stats: car(20) },
          { id: 'v2', name: 'Całe', stats: car(50) },
        ],
        priceMul: 80,
      },
      registry,
    );
    expect(offer.items).toHaveLength(1);
    expect(offer.items[0]).toMatchObject({
      id: 'vehicle:v1',
      kind: 'vehicle',
      skillId: 'land-vehicle-tech',
      skillName: 'Naprawa pojazdów lądowych',
      dv: 13,
      minutes: 24 * 60,
      // 30 brakujących PUK × 50 ed × 80%.
      price: 1200,
    });
    expect(offer.items[0]!.state).toContain('PUK 20/50');
  });
});

describe('rachunek', () => {
  const offer = cpredRepairShopOffer(
    {
      armor: [{ row: jacket(), category: 'premium', price: 100 }],
      vehicles: [{ id: 'v1', name: 'Włóczęga', stats: car(40) }],
    },
    registry,
  );

  it('sumuje zaznaczone w kolejności oferty, bez dubli', () => {
    const billed = cpredRepairShopBill(offer, ['vehicle:v1', 'armor:a1', 'armor:a1']);
    expect(billed.ok && billed.bill.items.map((item) => item.id)).toEqual([
      'armor:a1',
      'vehicle:v1',
    ]);
    expect(billed.ok && billed.bill.total).toBe(50 + 500);
  });

  it('odmawia pustego zlecenia i pozycji spoza oferty', () => {
    expect(cpredRepairShopBill(offer, [])).toEqual({ ok: false, error: 'NOTHING_SELECTED' });
    expect(cpredRepairShopBill(offer, ['armor:zz'])).toEqual({
      ok: false,
      error: 'UNKNOWN_REPAIR_ITEM',
    });
  });
});

describe('pole karty `repairService`', () => {
  it('brak znaczy nie, pojemnik nie naprawia', () => {
    const base = createDefaultCharacterData();
    expect(cpredOffersRepairService(base)).toBe(false);
    expect(cpredOffersRepairService({ ...base, repairService: true })).toBe(true);
    expect(
      cpredOffersRepairService({
        ...base,
        repairService: true,
        container: { locked: false } as never,
      }),
    ).toBe(false);
  });

  it('zapis karty przyjmuje tylko wartość logiczną', () => {
    const ok = validateCharacterDataPatch({ repairService: true }, registry);
    expect(ok.ok && ok.patch.repairService).toBe(true);
    const junk = validateCharacterDataPatch({ repairService: 'tak' } as never, registry);
    expect(junk.ok && 'repairService' in junk.patch).toBe(false);
  });
});
