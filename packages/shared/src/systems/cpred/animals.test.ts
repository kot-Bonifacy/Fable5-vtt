import { describe, expect, it } from 'vitest';
import { applyCreatureCommand } from '../../creatures/index.js';
import {
  CPRED_ANIMAL_COMPENDIUM_FILE,
  CPRED_ANIMAL_REFUSALS,
  CPRED_COMMAND_DV,
  CPRED_COMMAND_DV_HURT,
  CPRED_DOG_ENTRY_ID,
  CPRED_DOG_HP,
  CPRED_DOG_PRICE,
  CPRED_FANGS_ROW_ID,
  CPRED_FANGS_TYPE_ID,
  CPRED_SCENT_BONUS,
  CPRED_SCENT_RANGE_M,
  cpredAnimalEntrySpecies,
  cpredAnimalRefusal,
  cpredCommandGate,
  cpredCommandObeyed,
  cpredFangsRow,
  cpredIsAnimalSheet,
  cpredScentDetects,
  cpredScentInRange,
  cpredScentRequest,
  cpredWithCommandCheck,
  readCpredCreature,
} from './animals.js';
import { cpredAnimalSheet } from './animalsheet.js';
import { attackDamageNotation } from './attacks.js';
import { cpredBareHandsIcon, cpredIsBareHandsRow } from './barehands.js';
import { cpredWeaponIcon } from './hotbar.js';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  mergeCharacterData,
  parseCharacterData,
  validateCharacterDataPatch,
  type CpredWeaponRow,
} from './character.js';
import {
  COMPENDIUM_ITEM_CATEGORIES,
  buildCompendium,
  validateCompendiumEntry,
  type ResolvedWeapon,
} from './compendium.js';
import { cpredInventoryView } from './inventory.js';
import { cpredRowWeapon } from './itemupgrade.js';
import { cpredCatalogPriceScale, cpredScaleCatalogPrices } from './pricing.js';
import { cpredSheetHpMax } from './statblock.js';
import { cpredSheetWoundState } from './rolls.js';

const registry = buildCpredRegistry(
  {
    skills: [
      { id: 'brawling', name: 'Bijatyka', stat: 'dex' },
      { id: 'perception', name: 'Percepcja', stat: 'int' },
      { id: 'tracking', name: 'Tropienie', stat: 'int' },
      { id: 'evasion', name: 'Unik', stat: 'dex' },
      { id: 'athletics', name: 'Atletyka', stat: 'dex' },
      { id: 'stealth', name: 'Skradanie się', stat: 'dex' },
      { id: 'endurance', name: 'Wytrwałość', stat: 'will' },
      { id: 'concentration', name: 'Koncentracja', stat: 'will' },
      { id: 'animal-handling', name: 'Opieka nad zwierzętami', stat: 'int' },
    ],
  },
  { roles: [] },
);

const pistol: CpredWeaponRow = {
  id: 'w1',
  name: 'Zgrzyt 9',
  notes: '',
  compendiumId: 'weapon.zgrzyt-9',
  damage: '2k6',
  ammoCurrent: 12,
  ammoMax: 12,
  ammoType: 'Pistoletowa',
  rof: '2',
};

/** Wpis Bijatyki tak, jak go rozwiązuje katalog — Kły na nim stoją. */
const brawling: ResolvedWeapon = {
  damage: '1k6',
  magazine: null,
  rof: 2,
  hands: 1,
  concealable: true,
  attachmentSlots: 0,
  skillId: 'brawling',
  melee: true,
  typeId: 'weapon-type.brawling',
  typeName: 'Bijatyka',
};

describe('karta psa bojowego (bramka MG 11.12)', () => {
  const dog = cpredAnimalSheet('dog', 'aggressive');

  it('carries the agreed stats, skills and printed HP', () => {
    expect(dog.stats).toEqual({
      int: 2,
      ref: 6,
      dex: 7,
      tech: 0,
      cool: 5,
      will: 4,
      luck: 0,
      move: 8,
      body: 5,
      emp: 3,
    });
    expect(dog.skills).toMatchObject({
      perception: 6,
      tracking: 6,
      brawling: 6,
      evasion: 6,
      athletics: 6,
      stealth: 4,
      endurance: 4,
      concentration: 2,
    });
    expect(cpredSheetHpMax(dog)).toBe(CPRED_DOG_HP);
    expect(dog.hpCurrent).toBe(25);
    expect(dog.luckCurrent).toBe(0);
    expect(dog.creature).toEqual({
      kind: 'animal',
      mode: 'manual',
      species: 'dog',
      temperament: 'aggressive',
      order: null,
      quiet: false,
      ownerCharacterId: null,
    });
    expect(cpredAnimalSheet('dog', 'alert', 'c-iskra').creature?.ownerCharacterId).toBe('c-iskra');
    expect(cpredIsAnimalSheet(dog)).toBe(true);
    expect(cpredIsAnimalSheet(createDefaultCharacterData())).toBe(false);
  });

  it('has Fangs and nothing else to fight with — no fist rows', () => {
    expect(dog.weapons).toEqual([cpredFangsRow()]);
    expect(dog.weapons[0]).toMatchObject({ name: 'Kły', damage: '2k6', rof: '1' });
    expect(cpredIsBareHandsRow(CPRED_FANGS_ROW_ID)).toBe(true);
  });

  it('survives a round trip through the stored JSON', () => {
    const stored = JSON.parse(JSON.stringify(dog));
    const parsed = parseCharacterData(stored, registry);
    expect(parsed.creature).toEqual(dog.creature);
    expect(parsed.weapons).toEqual([cpredFangsRow()]);
    expect(parsed.skills.endurance).toBe(4);
  });

  it('normalisation strips weapons, armour, chrome, gear and deck that slipped through', () => {
    const merged = mergeCharacterData(dog, {
      weapons: [pistol],
      armor: [
        {
          id: 'a1',
          name: 'Kurtka',
          notes: '',
          sp: 11,
          spCurrent: 11,
          location: 'body',
          penalty: 0,
        } as never,
      ],
      gear: [{ id: 'g1', name: 'Agent', notes: '', qty: 1 }],
      drawnWeaponRowIds: ['w1'],
    });
    expect(merged.weapons).toEqual([cpredFangsRow()]);
    expect(merged.armor).toEqual([]);
    expect(merged.gear).toEqual([]);
    expect(merged.cyberware).toEqual([]);
    expect(merged.cyberdeck).toBeNull();
    expect(merged.drawnWeaponRowIds).toEqual([]);
  });

  it('a sheet patch never carries the Fangs, and the inventory does not show them', () => {
    const result = validateCharacterDataPatch(
      { weapons: [{ ...cpredFangsRow(), name: 'Pazury' }] },
      registry,
    );
    expect(result.ok && result.patch.weapons).toEqual([]);
    expect(cpredInventoryView(dog)).toEqual([]);
  });

  it('a broken creature record is a validation issue, a missing one is no animal', () => {
    expect(validateCharacterDataPatch({ creature: { kind: 'animal' } }, registry).ok).toBe(false);
    expect(parseCharacterData({}, registry).creature).toBeNull();
  });
});

describe('Kły', () => {
  it('fight as Brawling with ROF 1, past the armour and a fixed 2k6', () => {
    const resolved = cpredRowWeapon(brawling, cpredFangsRow());
    expect(resolved).toMatchObject({
      skillId: 'brawling',
      rof: 1,
      halvesArmor: true,
      ignoresArmor: true,
      melee: true,
      damage: '2k6',
      typeId: CPRED_FANGS_TYPE_ID,
    });
    // Własny typ — obrażeń nie liczy tabela BC, więc osłabiony pies dalej gryzie 2k6.
    expect(attackDamageNotation(cpredFangsRow(), { body: 2 }, resolved.typeId)).toBe('2k6');
  });

  it('draw their own picture on the rail, not a fist (83c2)', () => {
    const resolved = cpredRowWeapon(brawling, cpredFangsRow());
    expect(cpredWeaponIcon(resolved)).toBe('fangs');
    expect(cpredBareHandsIcon(cpredFangsRow().id)).toBe('fangs');
    expect(cpredWeaponIcon(brawling)).toBe('fist');
  });

  it('leave every other weapon alone, including a fist', () => {
    expect(cpredRowWeapon(brawling, { id: 'bare-hands.brawling' })).toEqual(brawling);
  });
});

describe('wpis „Pies bojowy”', () => {
  const [entry] = CPRED_ANIMAL_COMPENDIUM_FILE.entries;

  it('validates as an animal entry and is not a sheet row', () => {
    const result = validateCompendiumEntry(entry);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entry).toMatchObject({
      id: CPRED_DOG_ENTRY_ID,
      category: 'animal',
      species: 'dog',
      name: 'Pies bojowy',
      costCategory: 'superLuxury',
    });
    expect(cpredAnimalEntrySpecies(result.entry)).toBe('dog');
    expect(COMPENDIUM_ITEM_CATEGORIES).not.toContain('animal');
  });

  it('costs 10 000 ed after the house price scale', () => {
    const scaled = cpredScaleCatalogPrices(buildCompendium([CPRED_ANIMAL_COMPENDIUM_FILE]));
    expect(scaled.entryById.get(CPRED_DOG_ENTRY_ID)?.cost).toBe(CPRED_DOG_PRICE);
    expect(CPRED_DOG_PRICE).toBe(10_000);
    expect(cpredCatalogPriceScale({ category: 'animal', costCategory: 'superLuxury' })).toBe(1);
  });

  it('an animal entry without a species is refused', () => {
    const result = validateCompendiumEntry({ ...entry, species: 'cat' });
    expect(result.ok).toBe(false);
  });
});

describe('Test rozkazu', () => {
  const creature = cpredAnimalSheet('dog', 'alert').creature!;
  const combat = { combatKey: 'c1', round: 2 };

  it('is free outside combat', () => {
    expect(cpredCommandGate(creature, null, 'healthy')).toEqual({ kind: 'free' });
  });

  it('in combat asks the owner for INT + Opieka nad zwierzętami at DV 13, 15 when badly hurt', () => {
    expect(cpredCommandGate(creature, combat, 'healthy')).toEqual({
      kind: 'test',
      statId: 'int',
      skillId: 'animal-handling',
      dv: CPRED_COMMAND_DV,
    });
    expect(CPRED_COMMAND_DV).toBe(13);
    expect(cpredCommandGate(creature, combat, 'light')).toMatchObject({ dv: 13 });
    expect(cpredCommandGate(creature, combat, 'serious')).toMatchObject({
      dv: CPRED_COMMAND_DV_HURT,
    });
    expect(CPRED_COMMAND_DV_HURT).toBe(15);
  });

  it('„Cicho” and „Wolny” never ask for a Test (decyzja MG 12.12)', () => {
    expect(cpredCommandGate(creature, combat, 'healthy', 'quiet')).toEqual({ kind: 'free' });
    expect(cpredCommandGate(creature, combat, 'healthy', 'free')).toEqual({ kind: 'free' });
    expect(cpredCommandGate(creature, combat, 'healthy', 'release').kind).toBe('test');
  });

  it('only one Test per round — a second command takes the same result', () => {
    const tested = cpredWithCommandCheck(creature, combat, false);
    expect(cpredCommandGate(tested, combat, 'healthy')).toEqual({ kind: 'settled', obeys: false });
    expect(cpredCommandGate(tested, { ...combat, round: 3 }, 'healthy').kind).toBe('test');
    expect(cpredCommandGate(tested, { combatKey: 'c2', round: 2 }, 'healthy').kind).toBe('test');
  });

  it('succeeds only above the DV', () => {
    expect(cpredCommandObeyed(14, 13)).toBe(true);
    expect(cpredCommandObeyed(13, 13)).toBe(false);
  });

  it('the remembered Test and order survive the stored JSON', () => {
    const tested = cpredWithCommandCheck(
      applyCreatureCommand(creature, 'attack', { targetId: 't1', obeys: false }),
      combat,
      false,
    );
    expect(readCpredCreature(JSON.parse(JSON.stringify(tested)))).toEqual(tested);
  });

  it('the dog wound state drives the DV', () => {
    const dog = cpredAnimalSheet('dog', 'alert');
    expect(cpredSheetWoundState({ ...dog, hpCurrent: 13 })).toBe('serious');
    expect(cpredSheetWoundState({ ...dog, hpCurrent: 14 })).toBe('light');
  });
});

describe('węch', () => {
  it('reaches 6 m of path and never through a wall', () => {
    expect(CPRED_SCENT_RANGE_M).toBe(6);
    expect(cpredScentInRange(6)).toBe(true);
    expect(cpredScentInRange(6.5)).toBe(false);
    expect(cpredScentInRange(null)).toBe(false);
  });

  it('rolls Perception +2 and wins only above the hidden DV', () => {
    expect(CPRED_SCENT_BONUS).toBe(2);
    expect(cpredScentRequest()).toEqual({ kind: 'skill', skillId: 'perception', modifier: 2 });
    expect(cpredScentDetects(15, 14)).toBe(true);
    expect(cpredScentDetects(14, 14)).toBe(false);
  });
});

describe('blokady', () => {
  const dog = cpredAnimalSheet('dog', 'alert');

  it('refuse chrome, weapons, armour, gear, Net, the wheel, PD and speech for an animal', () => {
    expect(cpredAnimalRefusal(dog, 'chrome')).toBe('ANIMAL_NO_CHROME');
    expect(cpredAnimalRefusal(dog, 'weapon')).toBe('ANIMAL_NO_WEAPONS');
    expect(cpredAnimalRefusal(dog, 'armor')).toBe('ANIMAL_NO_ARMOR');
    expect(cpredAnimalRefusal(dog, 'gear')).toBe('ANIMAL_NO_GEAR');
    expect(cpredAnimalRefusal(dog, 'net')).toBe('ANIMAL_NO_NET');
    expect(cpredAnimalRefusal(dog, 'drive')).toBe('ANIMAL_NO_DRIVING');
    expect(cpredAnimalRefusal(dog, 'advance')).toBe('ANIMAL_NO_ADVANCEMENT');
    expect(cpredAnimalRefusal(dog, 'speak')).toBe('ANIMAL_NO_SPEECH');
  });

  it('leave every other sheet alone', () => {
    expect(cpredAnimalRefusal(createDefaultCharacterData(), 'chrome')).toBeNull();
  });

  it('every refusal has a Polish sentence', () => {
    for (const sentence of Object.values(CPRED_ANIMAL_REFUSALS)) {
      expect(sentence.length).toBeGreaterThan(10);
    }
  });
});
