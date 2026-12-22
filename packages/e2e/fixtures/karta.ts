import { DatabaseSync } from 'node:sqlite';
import { DATABASE_FILE } from '../instance/paths.ts';
import {
  cpredAnimalSheet,
  cpredCasingRow,
  createCpredContainer,
  createDefaultCharacterData,
  createDefaultStatBlock,
  type CpredArmorRow,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredGearRow,
  type CpredWeaponRow,
} from '../../shared/src/index.ts';

/**
 * Karty do zapisu karty postaci (etap 92h). Razem mają każdy rodzaj wiersza,
 * jaki karta umie narysować: broń zaciętą, podwieszaną i z wszczepu, pancerz
 * spod skóry i z ręki, prowizorkę, rany łatane i czasowe, dawki, dek, komplet
 * paneli Ról. Piszą je wprost do bazy przy zatrzymanym serwerze, bo połowy tych
 * stanów nie da się założyć łatą — robi je silnik po rzutach.
 */

const weapon = (id: string, name: string, more: Partial<CpredWeaponRow> = {}): CpredWeaponRow => ({
  id,
  name,
  damage: '2k6',
  ammoCurrent: 0,
  ammoMax: 0,
  ammoType: '',
  rof: '2',
  notes: '',
  ...more,
});

const armor = (id: string, name: string, more: Partial<CpredArmorRow> = {}): CpredArmorRow => ({
  id,
  name,
  sp: 11,
  spCurrent: 11,
  location: 'body',
  notes: '',
  ...more,
});

const gear = (id: string, name: string, more: Partial<CpredGearRow> = {}): CpredGearRow => ({
  id,
  name,
  qty: 1,
  notes: '',
  ...more,
});

const chrome = (
  id: string,
  name: string,
  entry: string,
  more: Partial<CpredCyberwareRow> = {},
): CpredCyberwareRow => ({
  id,
  name,
  compendiumId: `cyberware.${entry}`,
  type: 'cyberlimb',
  notes: '',
  ...more,
});

const WEAPONS: CpredWeaponRow[] = [
  weapon('w-karabin', 'Karabin', {
    compendiumId: 'weapon.assault-rifle',
    damage: '5k6',
    ammoCurrent: 12,
    ammoMax: 25,
    ammoType: 'Karabinowa',
    rof: '1',
    attachmentIds: ['attachment.underbarrel-grenade-launcher'],
    attachmentAmmo: { 'attachment.underbarrel-grenade-launcher': 0 },
    notes: 'ten dobry',
  }),
  weapon('w-strzelba', 'Strzelba', {
    compendiumId: 'weapon.shotgun',
    damage: '5k6',
    ammoCurrent: 0,
    ammoMax: 4,
    ammoType: 'Śrut',
    rof: '1',
    attachmentIds: ['attachment.bayonet'],
  }),
  weapon('w-zaciety', 'Zacięty', {
    compendiumId: 'weapon.dai-lung-streetmaster',
    ammoCurrent: 6,
    ammoMax: 12,
    ammoType: 'Ś. Pistolet',
    jammed: true,
  }),
  weapon('w-noc', 'Nocny', {
    compendiumId: 'weapon.gunmart-midnight-defender',
    damage: '3k6',
    ammoCurrent: 8,
    ammoMax: 8,
    ammoType: 'C. Pistolet',
  }),
  weapon('w-granat', 'Granat', {
    compendiumId: 'weapon.grenade',
    damage: '6k6',
    ammoType: 'Granaty',
    rof: '1',
  }),
  weapon('w-noz', 'Nóż', { compendiumId: 'weapon.light-melee', damage: '1k6' }),
  weapon('w-noz2', 'Drugi nóż', { compendiumId: 'weapon.light-melee', damage: '1k6' }),
  weapon('w-obcy', 'Bez wpisu', { damage: 'dużo' }),
];

const ARMOR: CpredArmorRow[] = [
  armor('a-kurtka', 'Kurtka', { spCurrent: 7, coversHead: true, penalty: -2 }),
  armor('a-helm', 'Hełm', { location: 'head', sp: 7, spCurrent: 5, notes: 'pęknięty' }),
  armor('a-tarcza', 'Tarcza kuloodporna', {
    compendiumId: 'armor.bulletproof-shield',
    location: 'shield',
    sp: 10,
    spCurrent: 10,
    equipped: false,
  }),
  armor('a-tarcza2', 'Tarcza zapasowa', {
    compendiumId: 'armor.bulletproof-shield',
    location: 'shield',
    sp: 10,
    spCurrent: 4,
    equipped: false,
  }),
  armor('a-kevlar', 'Kevlar (korpus)', {
    compendiumId: 'armor.kevlar',
    sp: 7,
    spCurrent: 7,
    equipped: false,
  }),
];

const GEAR: CpredGearRow[] = [
  gear('g-lina', 'Lina', { qty: 3, notes: '20 m' }),
  gear('g-latarka', 'Latarka', { compendiumId: 'gear.latarka' }),
  gear('g-flara', 'Flara alarmowa', { compendiumId: 'gear.flara-alarmowa', lit: true }),
  gear('g-gogle', 'Gogle noktowizyjne', { compendiumId: 'gear.gogle-noktowizyjne' }),
  gear('g-egzo', 'Ramownica linearna Sigma', {
    compendiumId: 'gear.ramownica-linearna-sigma',
    connected: true,
  }),
  gear('g-skaner', 'Skaner medyczny', { compendiumId: 'gear.skaner-medyczny' }),
  gear('g-naboje', 'Naboje', {
    qty: 40,
    ammo: { ammoId: null, calibre: 'Karabinowa', pattern: 'bullet' },
  }),
  gear('g-granaty', 'Granaty dymne', {
    qty: 2,
    ammo: { ammoId: 'ammo.smoke', calibre: 'Granaty', pattern: 'grenade' },
  }),
  gear('g-smart', 'Dodatek', { compendiumId: 'attachment.smartgun-link' }),
  gear('g-beben', 'Bęben', { compendiumId: 'attachment.drum-magazine' }),
  gear('g-stym', 'Stym', { qty: 2, consumable: 'pharma.stym' }),
  gear('g-grzmot', 'Grzmot', { qty: 1 }),
  gear('g-piwo', 'Alkohol', { qty: 0 }),
  gear('g-strzykawka', 'Strzykawka bezigłowa', { compendiumId: 'gear.strzykawka-beziglowa' }),
  gear('g-fiolka', 'Fiolka trucizny', { qty: 1, compendiumId: 'gear.fiolka-trucizny' }),
  gear('g-dek', 'Dek zapasowy', { compendiumId: 'gear.cyberdek-zwyklej-jakosci' }),
  gear('g-program', 'Program', { qty: 2, compendiumId: 'program.miecz' }),
  gear('g-czip', 'Czip Umiejętności', { compendiumId: 'cyberware.czip-umiejetnosci' }),
  gear('g-brudny', 'Rosomaki', { compendiumId: 'cyberware.rosomaki', dirty: true }),
  gear('g-pompa', 'Kriopompa', { compendiumId: 'gear.kriopompa' }),
];

const CHROME: CpredCyberwareRow[] = [
  chrome('c-reka', 'Cyberręka', 'cyberreka', {
    foundation: true,
    slots: 4,
    limb: 'arm',
    bodySlot: 'armRight',
  }),
  chrome('c-tarcza', 'Wysuwana tarcza', 'wysuwana-tarcza', {
    slotCost: 3,
    limb: 'arm',
    bodySlot: 'armRight',
  }),
  chrome('c-pazury', 'Rosomaki', 'rosomaki', {
    limb: 'arm',
    bodySlot: 'armLeft',
  }),
  chrome('c-pancerz', 'Pancerz podskórny', 'pancerz-podskorny', { type: 'external' }),
];

const line = (text: string) => ({ id: `l-${text}`, name: text, note: `${text} — opis` });

/** Karta, na której stoi prawie wszystko — kładzie się na postaci gracza. */
function everything(base: CpredCharacterData): CpredCharacterData {
  return {
    ...base,
    stats: { ...base.stats, body: 6, will: 6, luck: 6 },
    hpCurrent: 12,
    luckCurrent: 3,
    humanityCurrent: 18,
    roleId: 'solo',
    roleAbilityRank: 4,
    formerRoles: ['medtech', 'tech', 'lawman', 'exec', 'rockerboy', 'fixer', 'nomad', 'media']
      .concat('netrunner')
      .map((roleId) => ({ roleId, rank: 4 })),
    combatAwareness: {},
    fabrication: { repair: 3 },
    skills: { ...base.skills, 'local-expert': 3, science: 2 },
    skillSpecialties: { 'local-expert': 'Watson' },
    weapons: WEAPONS,
    armor: ARMOR,
    gear: GEAR,
    cyberware: CHROME,
    criticalInjuries: [
      {
        id: 'injury.body-zlamana-reka',
        name: 'Złamana ręka',
        effect: 'Boli.',
        rolled: 6,
        conditionalPenalty: { value: -4, condition: 'broń w tej ręce' },
        quickFix: 'Pierwsza pomoc PT 13',
        treatment: 'Ratownictwo medyczne PT 15 lub Chirurgia PT 13',
      },
      {
        id: 'injury.head-peknieta-czaszka',
        name: 'Pęknięta czaszka',
        effect: 'Głowa.',
        assigned: true,
        deathSavePenalty: 1,
        headDamageMultiplier: 3,
        quickFix: 'Ratownictwo medyczne PT 15',
        treatment: 'Nd.',
        patched: { skill: 'Ratownictwo medyczne', by: 'Iskra' },
      },
    ],
    statEffects: [
      { id: 'e1', stat: 'ref', value: -3, source: 'Lisz', rolled: '1k6', durationS: 3600 },
      { id: 'e2', stat: 'tech', value: 2, source: 'MG', durationS: 86_400 },
    ],
    woundSuspension: { id: 's1', source: 'Stym', durationS: 3600 },
    chems: {
      doses: [
        { id: 'd1', substanceId: 'drug.dopalacz', source: 'Dopalacz', durationS: 14_400 },
        {
          id: 'd2',
          substanceId: 'drug.czarna-szpryca',
          source: 'Czarna szpryca',
          durationS: 86_400,
          humanityLost: 5,
        },
      ],
      addictions: ['drug.grzmot'],
      lastTaken: {},
      coatings: [{ id: 'k1', weaponRowId: 'w-noz', toxinId: 'toxin.trucizna', durationS: 1800 }],
    },
    recovery: { stabilized: true, antibioticDays: 3 },
    eddies: 1234,
    lifestyle: { level: 'kibble', housing: 'container' },
    reputationSources: [
      { id: 'r1', level: 3, note: 'koncert', at: '2045-01-02' },
      { id: 'r2', level: 4, note: 'zdrada', notorious: true },
    ],
    notes: 'notatka',
    addictions: 'kawa',
    style: 'skóra',
    ammoStock: '×16',
    aliases: 'Młot',
    improvementPoints: 120,
    lifepath: {
      ...base.lifepath,
      friends: [line('Ala')],
      tragicLoves: [line('Bea')],
      enemies: [
        {
          id: 'n1',
          name: 'Rekin',
          who: 'eks',
          cause: 'dług',
          resources: 'gang',
          revenge: 'pobije',
        },
      ],
      roleAnswers: [{ id: 'q1', question: 'Kim byłeś?', answer: 'Żołnierzem' }],
    },
    cyberdeck: {
      compendiumId: 'gear.cyberdek-zwyklej-jakosci',
      name: 'Dek',
      slots: 7,
      installed: [
        {
          id: 'p1',
          name: 'Miecz',
          notes: '',
          kind: 'program',
          slotCost: 1,
          program: { programClass: 'attacker', atk: 1, def: 0, rez: 0 },
        },
        { id: 'p2', name: 'Sprzęt', notes: '', kind: 'hardware', slotCost: 1 },
      ],
    },
  };
}

/** Karty `t92-karta-postaci` w kolejności, w jakiej stoją w zapisie. */
export const SHEETS = [
  'Kowal',
  'Ranny',
  'Kriosen',
  'Czekający',
  'Kaptur',
  'Lada',
  'Maszyna',
  'Reks',
  'Skrzynia',
] as const;

/** Baza zatrzymanej instancji (między `restoreCheckpoint` a `startInstance`). */
export function seedSheets(playerName: string): void {
  const db = new DatabaseSync(DATABASE_FILE, { timeout: 5_000 });
  const owner = (db.prepare('SELECT id FROM User WHERE name = ?').get(playerName) as { id: string })
    .id;
  const kowal = db.prepare("SELECT * FROM Character WHERE name = 'Kowal'").get() as {
    id: string;
    campaignId: string;
    data: string;
  };
  db.prepare('UPDATE Character SET data = ? WHERE id = ?').run(
    JSON.stringify(everything(JSON.parse(kowal.data) as CpredCharacterData)),
    kowal.id,
  );
  const insert = db.prepare(
    `INSERT INTO Character (id, name, campaignId, ownerId, playReady, data, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const at = new Date('2026-12-22T10:00:00Z').toISOString();
  const add = (name: string, data: Partial<CpredCharacterData>, own = false, ready = true) =>
    insert.run(
      `karta-${name.toLowerCase()}`,
      name,
      kowal.campaignId,
      own ? owner : null,
      ready ? 1 : 0,
      JSON.stringify({ ...createDefaultCharacterData(), ...data }),
      at,
      at,
    );

  // Śmiertelnie ranny z łatami na pancerzu; druga strona gałęzi „w kriośnie”.
  const dying: Partial<CpredCharacterData> = {
    hpCurrent: 0,
    deathSaves: 1,
    roleId: 'tech',
    roleAbilityRank: 4,
    fabrication: { repair: 2 },
    armor: [
      armor('b-korpus', 'Zbroja', {
        spCurrent: 11,
        fieldRepair: { restoredFrom: 4, minutes: 20 },
      }),
      armor('b-glowa', 'Hełm', { location: 'head', spCurrent: 2, fieldRepairSpent: true }),
      armor('b-spod', 'Kamizelka', { sp: 4, spCurrent: 4 }),
      armor('b-tarcza', 'Tarcza', { location: 'shield', sp: 10, spCurrent: 6 }),
    ],
  };
  add('Ranny', dying, true);
  add('Kriosen', { ...dying, cryo: { by: 'Iskra', byCharacterId: 'x' } }, true);
  add('Czekający', { roleId: 'nomad', roleAbilityRank: 4 }, true, false);
  add('Kaptur', {
    roleId: 'netrunner',
    roleAbilityRank: 4,
    armor: [armor('k-kurtka', 'Kurtka z kapturem', { coversHead: true })],
    gear: [gear('k-dek', 'Dek', { compendiumId: 'gear.cyberdek-zwyklej-jakosci' })],
  });
  add('Lada', { medicalService: true, eddies: 500 });
  add('Maszyna', {
    statBlock: { ...createDefaultStatBlock(), hpMax: 30 },
    armor: [cpredCasingRow(9)!],
  });
  add('Reks', cpredAnimalSheet('dog', 'alert', kowal.id), true);
  add('Skrzynia', {
    container: createCpredContainer(),
    gear: [gear('s-lina', 'Lina')],
    eddies: 40,
  });
  db.close();
}
