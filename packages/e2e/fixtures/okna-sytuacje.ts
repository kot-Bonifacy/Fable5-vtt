import {
  CPRED_CREATION_METHODS,
  CPRED_CREATION_STEPS,
  CPRED_CHROME_SERVICES,
  CPRED_STAT_IDS,
  CYBERWARE_BODY_SLOTS,
  LIFEPATH_FIELD_TABLES,
  cpredCalibreOptions,
  cpredChromeOffer,
  cpredSkillNeedsSpecialty,
  createDefaultCharacterData,
  createDefaultCreationDraft,
  creationAvailableSkills,
  creationBasketKey,
  creationBudget,
  creationDataOf,
  creationIssues,
  creationKitPickSlots,
  creationRole,
  creationRoleKitChoices,
  creationShopVerdict,
  creationSkillPointsSpent,
  creationSkillPool,
  creationSkillRow,
  entryPrice,
  isAmmoEntry,
  isLifepathFieldTable,
  lifepathDataOf,
  lifepathRoleTables,
  resolveWeapon,
  toAmmoProfile,
  type ChromeOfferResult,
  type CheckCallEntry,
  type CompendiumEntry,
  type CpredCharacterData,
  type CpredCreationDraft,
  type CpredCreationMethod,
  type CpredRegistry,
  type CyberwareEntry,
  type NetRunView,
  type WeaponTypeDefinition,
} from '../../shared/src/index.ts';
import type { CupSituation, StorePatch, WindowSituation } from './okna-zapis.ts';

/**
 * Sytuacje do zapisu okien (etap 92o). Szkice i oferty liczy `shared`
 * z prawdziwego katalogu, a stany, których normalna gra nie stawia obok siebie
 * (zerwany zapis, pustki w danych, cudza tura), dokłada się ręką.
 */

/** To, co klient ma po wejściu do stołu — materiał na sytuacje. */
export interface World {
  registry: CpredRegistry;
  entries: Record<string, CompendiumEntry>;
  order: string[];
  weaponTypeById: Record<string, WeaponTypeDefinition>;
  roleTools: Record<string, unknown>;
  shopTierOverrides: Record<string, never>;
  sceneId: string;
  gridPx: number;
  /** Karty: nazwa → id. */
  ids: Record<string, string>;
  marek: string;
  gm: boolean;
  /** Karty, które ten widz dostał: id → dane. */
  sheets: Record<string, CpredCharacterData>;
  /** Dowolna karta ataku z historii czatu — kształt wiadomości. */
  attackMessage: Record<string, unknown>;
}

const steps = CPRED_CREATION_STEPS;

// ───────────────────────────── kreator ─────────────────────────────

type Fill = 'pusty' | 'pół' | 'pełny';

function skillsFor(world: World, draft: CpredCreationDraft, share: number): Record<string, number> {
  const data = creationDataOf(world.registry);
  let current = { ...draft, skills: { ...draft.skills } };
  const pool = Math.floor(creationSkillPool(data, draft) * share);
  for (let round = 0; round < 6; round += 1) {
    for (const id of creationAvailableSkills(draft, data, world.registry)) {
      const row = creationSkillRow(current, data, world.registry, id);
      if (row.free || row.up === null) continue;
      if (!row.basic && round > 0 && id.length % 3 !== round % 3) continue;
      const next = { ...current, skills: { ...current.skills, [id]: row.up } };
      if (creationSkillPointsSpent(next, data, world.registry) > pool) continue;
      current = next;
    }
  }
  return current.skills;
}

function purchasesFor(world: World, draft: CpredCreationDraft): Record<string, number> {
  const data = creationDataOf(world.registry);
  const rules = { roleTools: world.roleTools, overrides: {} } as never;
  const types = Object.values(world.weaponTypeById);
  let left = creationBudget(data, draft);
  const basket: Record<string, number> = {};
  for (const category of ['weapon', 'ammo', 'armor', 'gear', 'program', 'attachment']) {
    let taken = 0;
    for (const id of world.order) {
      const entry = world.entries[id]!;
      const price = entryPrice(entry);
      if (entry.category !== category || price === null || price === 0 || price > left / 2)
        continue;
      if (!creationShopVerdict(entry, draft.roleId, rules).allowed) continue;
      const calibre = isAmmoEntry(entry)
        ? cpredCalibreOptions(toAmmoProfile(entry), types)[0]
        : null;
      if (isAmmoEntry(entry) && !calibre) continue;
      basket[creationBasketKey(id, calibre?.weaponTypeId)] = taken === 0 && price < 60 ? 2 : 1;
      left -= price * (taken === 0 && price < 60 ? 2 : 1);
      taken += 1;
      if (taken === 2) break;
    }
  }
  return basket;
}

export function draftOf(
  world: World,
  method: CpredCreationMethod,
  roleId: string | null,
  fill: Fill,
): CpredCreationDraft {
  const data = creationDataOf(world.registry);
  const lifepathData = lifepathDataOf(world.registry);
  const draft: CpredCreationDraft = { ...createDefaultCreationDraft(data), method, roleId };
  if (fill === 'pusty') return draft;
  const half = fill === 'pół';
  const row = creationRole(data, roleId)?.statTemplates[4];
  const points = data.statRanks.find((rank) => rank.id === draft.statRankId)?.points ?? 62;
  CPRED_STAT_IDS.forEach((id, index) => {
    if (half && index % 3 === 1) return;
    const bought = Math.floor(points / 10) + (index < points % 10 ? 1 : 0);
    draft.stats[id] =
      method === 'edgerunner' && row ? row[data.statOrder.indexOf(id)]! : bought + (half ? 2 : 0);
    if (method === 'edgerunner') draft.statRolls[id] = 5;
  });
  draft.skills = skillsFor(world, draft, half ? 0.5 : 1);
  for (const id of Object.keys(draft.skills)) {
    if (cpredSkillNeedsSpecialty(id) && !half) draft.skillSpecialties[id] = `dziedzina ${id}`;
  }
  const path = draft.lifepath;
  for (const [index, table] of lifepathData.general.entries()) {
    if (!isLifepathFieldTable(table.id) || (half && index % 2 === 1)) continue;
    const field = LIFEPATH_FIELD_TABLES[table.id];
    path[field] =
      half && index === 2 ? 'Własnymi słowami' : table.entries[index % table.entries.length]!.text;
    if (table.id === 'culture' && !half) {
      path.language =
        table.entries.find((entry) => entry.text === path.culture)?.options?.[0] ?? 'polski';
    }
  }
  const text = (id: string) =>
    lifepathData.general.find((table) => table.id === id)?.entries[0]?.text;
  path.friends = [{ id: 'friend1', name: half ? '' : 'Vex', note: text('friend') ?? '' }];
  path.enemies = [
    {
      id: 'enemy1',
      name: 'Okoye',
      who: text('enemyWho') ?? '',
      cause: half ? 'własny powód' : (text('enemyCause') ?? ''),
      resources: '',
      revenge: '',
    },
    { id: 'enemy2', name: '', who: '', cause: '', resources: '', revenge: '' },
  ];
  if (!half) path.tragicLoves = [{ id: 'love1', name: 'Bea', note: text('tragicLove') ?? '' }];
  path.roleAnswers = lifepathRoleTables(lifepathData, roleId)
    .slice(0, half ? 1 : undefined)
    .map((table) => ({
      id: table.id,
      question: table.question ?? table.label,
      answer: half ? 'po swojemu' : table.entries[0]!.text,
    }));
  draft.purchases = purchasesFor(world, draft);
  if (half) {
    const closed = world.order.find((id) => {
      const entry = world.entries[id]!;
      return entry.category === 'weapon' && (entryPrice(entry) ?? 0) > 1_000;
    })!;
    draft.purchases = { ...draft.purchases, 'weapon.nie-ma-takiej': 2, [closed]: 1 };
    return draft;
  }
  draft.name = 'Zgrzyt';
  draft.portraitUrl = '/uploads/portraits/nie-ma.webp';
  const lookup = (id: string) => world.entries[id];
  draft.kitChoice = creationRoleKitChoices(draft, data, lookup)[0]?.entryId ?? null;
  for (const slot of creationKitPickSlots(draft, data, lookup))
    draft.kitPicks[String(slot.slot)] = 0;
  return draft;
}

const creatorStores = (
  draft: CpredCreationDraft | null,
  step: CpredCreationDraft['step'] = 'role',
  creation: Record<string, unknown> = {},
  more: StorePatch = {},
): StorePatch => ({
  ...more,
  creation: {
    open: true,
    draftId: 'szkic',
    revision: 3,
    pendingPatch: null,
    pendingGuard: null,
    rankApproved: true,
    error: null,
    busy: false,
    visited: { __set: { draftId: 'szkic', index: 6 } },
    focusField: null,
    draft: draft ? { __set: { ...draft, step } } : null,
    ...creation,
  },
});

export function creatorSituations(world: World): WindowSituation[] {
  const all: WindowSituation[] = [];
  const roles = [null, ...world.registry.roles.map((role) => role.id)];
  const add = (name: string, more: Omit<WindowSituation, 'name' | 'window'>) =>
    all.push({ name, window: 'kreator', ...more });
  for (const method of CPRED_CREATION_METHODS) {
    for (const role of roles) {
      for (const fill of ['pusty', 'pół', 'pełny'] as const) {
        const draft = draftOf(world, method, role, fill);
        for (const step of steps) {
          add(`${method} ${role} ${fill} ${step}`, { stores: creatorStores(draft, step) });
        }
      }
    }
  }
  // Guziki: Solo i Netrunner; nagłówek i stopka wystarczą na jednym szkicu.
  const frame = '.creator-steps *, .creator-footer *, .sheet-close';
  for (const method of CPRED_CREATION_METHODS) {
    for (const role of ['solo', 'netrunner']) {
      for (const fill of ['pół', 'pełny'] as const) {
        const draft = draftOf(world, method, role, fill);
        for (const step of steps) {
          const deep =
            (role === 'solo' && ['role', 'lifepath', 'summary'].includes(step)) ||
            (role === 'netrunner' && method === 'complete' && step === 'gear' && fill === 'pełny');
          add(`guziki ${method} ${role} ${fill} ${step}`, {
            stores: creatorStores(draft, step),
            controls: deep ? 'deep' : true,
            ...(role === 'solo' && fill === 'pół' ? {} : { skip: frame }),
          });
        }
      }
    }
  }
  const complete = draftOf(world, 'complete', 'solo', 'pełny');
  const edgerunner = draftOf(world, 'edgerunner', 'solo', 'pół');
  const half = draftOf(world, 'complete', 'tech', 'pół');
  add('bez szkicu', { stores: creatorStores(null), controls: true });
  add('start odmówiony', {
    stores: creatorStores(null, 'role', { error: 'Odmowa.' }),
    controls: true,
  });
  add('start w drodze', { stores: creatorStores(null, 'role', { error: 'Odmowa.', busy: true }) });
  add('bez danych', {
    stores: creatorStores(complete, 'role', {}, { character: { registry: { creation: null } } }),
  });
  add('bez Ścieżki', {
    stores: creatorStores(
      complete,
      'lifepath',
      {},
      { character: { registry: { lifepath: null } } },
    ),
  });
  for (const step of steps) {
    add(`zapis czeka ${step}`, {
      stores: creatorStores(half, step, {
        pendingPatch: { __set: { name: 'x' } },
        error: 'Odmowa.',
      }),
      controls: step === 'details' ? 'deep' : step === 'role',
    });
    add(`zajęty ${step}`, { stores: creatorStores(edgerunner, step, { busy: true }) });
    add(`Ranga nieustalona ${step}`, {
      stores: creatorStores(half, step, { rankApproved: false }),
      controls: step === 'stats' || step === 'summary',
      skip: frame,
    });
    add(`na początku ${step}`, {
      stores: creatorStores(half, step, { visited: { __set: { draftId: 'inny', index: 0 } } }),
    });
    add(`stary szkic ${step}`, {
      stores: creatorStores(
        {
          ...half,
          skillMinimaAuto: false,
          skills: { athletics: 1 },
          skillPool: 40,
          methodFixed: true,
        },
        step,
      ),
      controls: step === 'role' || step === 'skills',
      skip: `${frame}, .creator-skill *`,
    });
  }
  const walka = {
    id: 'w',
    sceneId: world.sceneId,
    round: 1,
    activeCombatantId: null,
    combatants: [],
  };
  add('w walce', {
    stores: creatorStores(complete, 'summary', {}, { combat: { combat: { __set: walka } } }),
  });
  add('poligon', {
    stores: creatorStores(complete, 'summary', {}, { auth: { activeCampaign: { sandbox: true } } }),
    script: world.gm ? [{ click: 'Wyrzuć szkic' }] : [],
  });
  for (const [name, purchases, skipPurchases] of [
    ['bez zakupów', {}, false],
    ['świadomie bez zakupów', {}, true],
  ] as const) {
    for (const step of ['gear', 'summary'] as const) {
      add(`${name} ${step}`, {
        stores: creatorStores({ ...complete, purchases, skipPurchases }, step),
        controls: step === 'gear',
        skip: `${frame}, .creator-shop *`,
      });
    }
  }
  add('bez grosza gear', {
    stores: creatorStores({ ...complete, purchases: { 'weapon.assault-rifle': 9 } }, 'gear'),
  });
  // Kubek w ręku: jedna Cecha, chodzenie po kolei, tabela Ścieżki.
  const cups: [string, CpredCreationDraft, 'stats' | 'lifepath', Record<string, unknown>][] = [
    ['Cecha', edgerunner, 'stats', { roll: { kind: 'stat', statId: 'ref' }, chain: undefined }],
    ['po kolei', edgerunner, 'stats', { roll: { kind: 'stat', statId: 'body' }, chain: 'stats' }],
    ['tabela', half, 'lifepath', { roll: { kind: 'lifepath', tableId: 'culture' } }],
    ['ilu', half, 'lifepath', { roll: { kind: 'lifepath-count', group: 'friends' } }],
    [
      'tabele po kolei',
      half,
      'lifepath',
      { roll: { kind: 'lifepath', tableId: 'enemyWho', index: 0 }, chain: 'lifepath' },
    ],
  ];
  for (const [name, draft, step, cup] of cups) {
    add(`kubek ${name}`, {
      stores: creatorStores(draft, step),
      script: [
        {
          stores: {
            roll: {
              creation: {
                __set: JSON.parse(JSON.stringify({ title: 'Kubek', notation: '1d10', ...cup })),
              },
            },
          },
        },
      ],
      controls: name === 'Cecha' || name === 'ilu',
      skip: `${frame}, .creator-lifepath-select, input`,
    });
  }
  // „Przejdź” do każdego braku: krok jest na ekranie, pole dostaje fokus i obrys.
  const data = creationDataOf(world.registry);
  const fields = creationIssues(half, data, world.registry, (id) => world.entries[id]).map(
    (it) => it.field,
  );
  for (const field of new Set([
    ...fields,
    'stats.body',
    'statRankId',
    'kitPicks',
    'kitChoice',
    'cos.innego',
  ])) {
    const head = field.split('.')[0]!;
    const step =
      (
        {
          roleId: 'role',
          statRankId: 'stats',
          stats: 'stats',
          skills: 'skills',
          skillSpecialties: 'skills',
          lifepath: 'lifepath',
          purchases: 'gear',
          kitChoice: 'gear',
          kitPicks: 'gear',
          name: 'details',
        } as Record<string, CpredCreationDraft['step']>
      )[head] ?? 'summary';
    add(`do pola ${field}`, {
      stores: creatorStores(half, step),
      script: [{ stores: { creation: { focusField: field } } }],
    });
  }
  // Pole pisane co klawisz: serwer oddaje starszy tekst w trakcie i po wyjściu.
  const typed = (text: string) => ({
    stores: { creation: { draft: { name: text, skillSpecialties: { science: text } } } },
  });
  add('pisanie ksywy', {
    stores: creatorStores(complete, 'details'),
    script: [
      { type: 'np. Zgrzyt', text: 'Zgrzyt Drugi' },
      typed('Zgrz'),
      { stores: { creation: { pendingPatch: null, error: null } } },
      { type: 'np. Zgrzyt', text: 'Zgrzyt Trzeci', leave: true },
      typed('Od serwera'),
      { stores: { creation: { pendingPatch: null, error: null } } },
      typed('Od serwera drugi'),
    ],
  });
  add('pisanie dziedziny', {
    stores: creatorStores({ ...complete, skills: { ...complete.skills, science: 3 } }, 'skills'),
    script: [
      { type: 'np. Fizyka', text: 'Chemia' },
      typed('Che'),
      { type: 'np. Fizyka', text: 'Biologia', leave: true },
      { stores: { creation: { pendingPatch: null, error: null } } },
      typed('Od serwera'),
    ],
  });
  add('szukanie Umiejętności', {
    stores: creatorStores(half, 'skills'),
    script: [
      { type: 'Szukaj umiejętności', text: 'wiedza' },
      { type: 'Szukaj umiejętności', text: 'WŁAM' },
      { click: 'Braki' },
      { type: 'Szukaj umiejętności', text: 'xyzzy' },
      { type: 'Szukaj umiejętności', text: '' },
      { click: 'Wybrane' },
      { click: 'Lista Roli' },
    ],
  });
  for (const shelf of ['Pancerz', 'Sprzęt', 'Elektronika', 'Programy', 'Dodatki', 'Amunicja']) {
    add(`półka ${shelf}`, {
      stores: creatorStores(draftOf(world, 'complete', 'netrunner', 'pełny'), 'gear'),
      script: [{ click: shelf }],
      controls: true,
      skip: `${frame}, .compendium-category, .creator-gear-cart *`,
    });
  }
  // Koniec: każdy los żetonu, przyjęta albo czekająca, ponowienie.
  const sheet = {
    ...createDefaultCharacterData(),
    roleId: 'solo',
    roleAbilityRank: 4,
    eddies: 1500,
  } as CpredCharacterData;
  for (const tokenStatus of ['not-requested', 'placed', 'no-scene', 'failed', 'awaiting-gm']) {
    for (const playReady of [true, false]) {
      const npc = tokenStatus === 'placed';
      const result = {
        id: 'karta-nowa',
        name: 'Zgrzyt',
        ownerId: null,
        portraitUrl: null,
        playReady,
        tokenStatus,
        data: npc ? sheet : { ...sheet, lifestyle: { level: 'kibble', housing: 'container' } },
      };
      add(`koniec ${tokenStatus} ${playReady ? 'przyjęta' : 'czeka'}`, {
        stores: creatorStores(complete, 'summary'),
        answers: { 'creation:finish': { ok: true, data: result } },
        script: [
          { click: 'Utwórz postać' },
          ...(playReady
            ? []
            : [
                {
                  stores: {
                    character: {
                      characters: { 'karta-nowa': { __set: { ...result, playReady: true } } },
                    },
                  },
                },
              ]),
          ...(tokenStatus === 'awaiting-gm'
            ? [
                {
                  stores: {
                    token: { tokens: { nowy: { __set: figure(world, 'nowy', 'karta-nowa') } } },
                  },
                },
              ]
            : []),
        ],
        controls: 'deep',
      });
    }
  }
  return all;
}

// ───────────────────────────── figury ─────────────────────────────

/** Figura złożona ręką; stoi w kratce `at` od rogu sceny. */
export function figure(
  world: World,
  id: string,
  characterId: string | null,
  more: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    sceneId: world.sceneId,
    name: `Figura ${id}`,
    imageUrl: null,
    x: 4 * world.gridPx,
    y: 4 * world.gridPx,
    size: 1,
    ownerId: null,
    hidden: false,
    statuses: [],
    characterId,
    hp: { current: 30, max: 40 },
    ...more,
  };
}

const tokens = (list: Record<string, unknown>[]): StorePatch => ({
  token: { tokens: { __set: Object.fromEntries(list.map((one) => [one.id, one])) } },
});

// ───────────────────────────── okno Medyka ─────────────────────────────

export function clinicSituations(world: World): WindowSituation[] {
  const all: WindowSituation[] = [];
  const kowal = world.ids.Kowal!;
  const patient = world.sheets[kowal]!;
  const catalog = world.order.map((id) => world.entries[id]!);
  const chrome = catalog.filter((entry): entry is CyberwareEntry => entry.category === 'cyberware');
  const surgeon: CpredCharacterData = {
    ...createDefaultCharacterData(),
    roleId: 'medtech',
    roleAbilityRank: 8,
    medicine: { surgery: 4, medtech: 4 },
  } as unknown as CpredCharacterData;
  const weaponTypes = new Map(Object.entries(world.weaponTypeById));
  const offerFor = (
    data: CpredCharacterData,
    options: {
      self?: boolean;
      discount?: boolean;
      dirty?: boolean;
      bodies?: boolean;
      shelf?: boolean;
    } = {},
  ): ChromeOfferResult => {
    const offer = cpredChromeOffer(
      options.discount
        ? { ...data, haggle: { dealId: 'ten', discount: 10, note: '19 vs 14' } as never }
        : data,
      surgeon,
      options.shelf === false
        ? []
        : chrome.map((entry) => ({ entry, price: entryPrice(entry) ?? 0 })),
      world.registry,
      (id) => world.entries[id],
      {
        selfInstall: options.self === true,
        merchantId: 'kram',
        catalog,
        resolveWeaponRow: (row) => {
          const entry = row.compendiumId ? world.entries[row.compendiumId] : undefined;
          return entry?.category === 'weapon'
            ? resolveWeapon(entry, { weaponTypeById: weaponTypes })
            : null;
        },
        bodies: options.bodies
          ? [
              { tokenId: 'cialo1', name: 'Trup', data },
              { tokenId: 'cialo2', name: 'Drugi trup', data },
            ]
          : [],
      },
    );
    return {
      ...offer,
      surgeonName: 'Łapa',
      patientName: 'Kowal',
      eddies: 900_000,
      approval: false,
    };
  };
  const packed = (data: CpredCharacterData, dirty: boolean): CpredCharacterData => ({
    ...data,
    gear: [
      ...data.gear.filter((row) => dirty || !row.dirty),
      ...chrome.map((entry, index) => ({
        id: `chrom-${index}`,
        name: entry.name,
        notes: '',
        qty: 1 + (index % 3 === 0 ? 1 : 0),
        compendiumId: entry.id,
        ...(index % 2 ? { fittingPaid: true as const } : {}),
        ...(index % 5 === 0 ? { skillId: world.registry.skills[index % 40]!.id } : {}),
      })),
    ],
  });
  const bare = { ...patient, cyberware: [], gear: [], criticalInjuries: [], humanityCurrent: 90 };
  // Po jednym wpisie na kształt — guziki idą na krótkiej liście.
  const shapes = new Set<string>();
  const short = (offer: ChromeOfferResult): ChromeOfferResult => {
    shapes.clear();
    return {
      ...offer,
      items: offer.items.filter((item) => {
        const shape = [
          item.service,
          item.blocked,
          item.slots?.length,
          item.chip,
          Boolean(item.chipSkill),
          item.builtIn?.options.length,
          item.pairedWarning,
          item.fittingPaid,
          item.canBuyToGear,
          item.missingFoundationIds?.length,
          item.bodyTokenId,
          item.slotCost,
        ].join();
        if (shapes.has(shape)) return false;
        shapes.add(shape);
        return true;
      }),
    };
  };
  const medyk = (more: Record<string, unknown> = {}) =>
    figure(world, 'medyk', 'karta-lada', { name: 'Łapa', chromeClinic: true, ...more });
  const kowalToken = figure(world, 'pacjent', kowal, {
    name: 'Kowal',
    ownerId: world.marek,
    x: 5 * world.gridPx,
  });
  const people = [medyk(), kowalToken];
  const base = (
    list = people,
    focus: Record<string, unknown> = {},
    more: StorePatch = {},
  ): StorePatch => ({
    ...tokens(list),
    ...more,
    chromeClinic: { surgeonTokenId: 'medyk', focus: { __set: focus }, nonce: 7 },
  });
  const add = (
    name: string,
    offer: ChromeOfferResult | null,
    more: Omit<WindowSituation, 'name' | 'window'> = {},
  ) =>
    all.push({
      name,
      window: 'medyk',
      stores: base(),
      ...more,
      answers: {
        ...(offer ? { 'chrome:offer': { ok: true, data: offer } } : {}),
        ...more.answers,
      },
    });
  const usual = offerFor(patient);
  const full = offerFor(packed(patient, true), { bodies: true });
  const naked = offerFor(bare);
  const discount = {
    ...offerFor(patient, { discount: true }),
    merchantId: world.ids.Lada!,
    buyBackPct: 40,
  };

  add('zwykła', usual, { controls: 'deep', skip: '.chrome-clinic-item' });
  const offers: [string, ChromeOfferResult][] = [
    ['zwykła', usual],
    ['pełny plecak', full],
    ['nago', naked],
    ['rabat', discount],
    ['sam sobie', offerFor(patient, { self: true })],
    ['Medyk gracza', { ...full, approval: true }],
    ['bieda', { ...full, eddies: 3, items: full.items.map((it) => ({ ...it })) }],
    ['pustki', { ...usual, items: [] }],
  ];
  for (const [name, offer] of offers) {
    for (const tab of CPRED_CHROME_SERVICES) {
      if (!offer.items.some((item) => item.service === tab) && name !== 'pustki') continue;
      add(`${name} ${tab}`, short(offer), {
        stores: base(people, { tab }),
        controls: ['pełny plecak', 'nago'].includes(name) ? 'deep' : true,
        skip: '.chrome-clinic-tab, .sheet-close, .chrome-clinic-help',
      });
      add(`${name} ${tab}, cała lista`, offer, { stores: base(people, { tab }) });
    }
  }
  // Każda pozycja zaznaczona: opis, miejsce, wybory, problem i napis zamówienia.
  for (const [name, offer] of [
    ['pełny plecak', full],
    ['nago', naked],
    ['Medyk gracza', { ...full, approval: true }],
  ] as const) {
    for (const item of offer.items) {
      add(`${name}: ${item.id}`, offer, {
        stores: base(people, { itemId: item.id, tab: item.service }),
      });
    }
  }
  for (const window of [
    'internal',
    'external',
    'fashionware',
    'borgware',
    ...CYBERWARE_BODY_SLOTS,
  ]) {
    for (const kind of ['foundation', 'option', 'chip', 'chipSocket']) {
      const spot = { window, kind };
      add(`miejsce ${window} ${kind}`, full, { stores: base(people, { spot }) });
      add(`miejsce ${window} ${kind}, bez plecaka`, short(naked), {
        stores: base(people, { spot }),
        controls: window === 'armRight' || window === 'neural',
        skip: '.chrome-clinic-tab, .sheet-close, .chrome-clinic-help',
      });
    }
  }
  const row = patient.cyberware[0]!.id;
  add('z karty: wyjęcie', usual, {
    stores: base(people, { rowId: row, tab: 'remove', characterId: kowal }),
  });
  // Zamówienie: zgoda, prośba do Medyka, zgoda z podstawą, po której wchodzą opcje.
  const operate = { 'chrome:operate': { ok: true, data: {} } };
  const pending = { 'chrome:operate': { ok: true, data: { pending: true } } };
  add('zamówienie przyjęte', short(naked), {
    answers: operate,
    controls: 'deep',
    skip: '.chrome-clinic-tab, .sheet-close, .chrome-clinic-help, input, select',
  });
  add(
    'prośba wysłana',
    { ...short(naked), approval: true },
    {
      answers: pending,
      controls: 'deep',
      skip: '.chrome-clinic-tab, .sheet-close, .chrome-clinic-help, input, select',
    },
  );
  const arm = chrome.find((entry) => entry.id === 'cyberware.cyberreka')!;
  const armRow = {
    id: 'nowa-reka',
    name: arm.name,
    compendiumId: arm.id,
    type: arm.type,
    notes: '',
    foundation: true,
    slots: 4,
    limb: 'arm',
    bodySlot: 'armRight',
  };
  const spot = { window: 'armRight', kind: 'foundation' };
  const empty = { character: { characters: { [kowal]: { data: { cyberware: [] } } } } };
  const installed = { character: { characters: { [kowal]: { data: { cyberware: [armRow] } } } } };
  for (const late of [true, false]) {
    add(`podstawa, potem opcje, karta ${late ? 'po' : 'przed'} odpowiedzią`, naked, {
      stores: {
        ...base(people, { spot, itemId: `shelf:${arm.id}` }),
        ...(late ? empty : installed),
      },
      answers: operate,
      script: [{ click: 'Kup i wszczep' }, ...(late ? [{ stores: installed }] : [])],
    });
  }
  // Kto może i kiedy.
  const iskra = figure(world, 'iskra', world.ids.Iskra!, { name: 'Iskra', x: 3 * world.gridPx });
  const far = { ...kowalToken, x: 40 * world.gridPx };
  add('dwoje pacjentów i sam Medyk', short(usual), {
    stores: base([medyk({ ownerId: world.marek }), kowalToken, { ...iskra, ownerId: world.marek }]),
    controls: true,
    skip: '.chrome-clinic-item',
  });
  add('za daleko', usual, { stores: base([medyk(), far]) });
  add('nie wszczepia', usual, { stores: base([medyk({ chromeClinic: false }), kowalToken]) });
  add('Medyka nie ma', usual, { stores: base([kowalToken]), closed: true });
  add('odmowa oferty', null);
  add('odmowa z powodem', null, {
    answers: { 'chrome:offer': { ok: false, error: 'CLINIC_CLOSED' } },
    controls: true,
  });
  const fight = { id: 'w', sceneId: world.sceneId, activeCombatantId: null, combatants: [] };
  for (const round of [0, 1]) {
    add(`walka, runda ${round}`, discount, {
      stores: base(people, {}, { combat: { combat: { __set: { ...fight, round } } } }),
    });
  }
  // Opcja parowana przy jednej podstawie: zdanie zależy od rodziny wszczepu.
  const inPair = (match: (entry: CyberwareEntry) => boolean) => {
    const item = naked.items.find((one) => {
      const entry = chrome.find((it) => it.id === one.entryId);
      return one.service === 'shelf' && entry && match(entry);
    })!;
    return { ...item, pairedWarning: true };
  };
  for (const [name, item] of [
    ['Cyberoko', inPair((entry) => entry.type === 'cyberoptics')],
    ['Cybernoga', inPair((entry) => entry.limb === 'leg')],
    ['inny', inPair((entry) => entry.type === 'fashionware')],
  ] as const) {
    add(
      `w parze: ${name}`,
      { ...naked, items: [item] },
      {
        stores: base(people, { itemId: item.id, tab: 'shelf' }),
      },
    );
  }
  for (const tab of ['shelf', 'backpack']) {
    add(
      `nic do miejsca, ${tab}`,
      { ...usual, items: [] },
      {
        stores: base(people, { tab, spot: { window: 'armRight', kind: 'option' } }),
      },
    );
  }
  add('szukanie na półce', full, {
    script: [
      { type: 'Szukaj na półce', text: 'cyber' },
      { click: 'Ukryj' },
      { type: 'Szukaj na półce', text: 'xyzzy' },
    ].filter((action) => !('click' in action)),
  });
  add(
    'wszystko zablokowane',
    {
      ...usual,
      items: usual.items.map((item) => ({ ...item, blocked: 'HAS_OPTIONS' as const })),
    },
    { controls: 'deep', skip: '.chrome-clinic-item, .chrome-clinic-tab, .sheet-close' },
  );
  return all;
}

// ───────────────────────────── lewa belka ─────────────────────────────

export function hudSituations(world: World): WindowSituation[] {
  const all: WindowSituation[] = [];
  const kowal = world.ids.Kowal!;
  const me = figure(world, 'moja', kowal, {
    name: 'Kowal',
    ownerId: world.marek,
    imageUrl: '/uploads/portraits/nie-ma.webp',
  });
  const foe = figure(world, 'wrog', world.ids.Kaptur ?? null, {
    name: 'Wróg',
    x: 9 * world.gridPx,
  });
  const held = (id: string) => ({ selection: { tokenId: id, focusTokenId: id, dismissed: false } });
  const seen = (id: string) => ({
    selection: { tokenId: null, focusTokenId: id, dismissed: false },
  });
  // Na belce stoi tylko broń dobyta: karabin ma tryby ognia, granatnik i magazynek.
  const drawn = (...drawnWeaponRowIds: string[]): StorePatch => ({
    character: { characters: { [kowal]: { data: { drawnWeaponRowIds } } } },
  });
  const add = (name: string, more: Omit<WindowSituation, 'name' | 'window'>) => {
    const { character, ...stores } = more.stores ?? {};
    const mine = character ? {} : drawn('w-karabin');
    all.push({
      name,
      window: 'belka',
      ...more,
      stores: { ...mine, ...(character ? { character } : {}), ...stores },
    });
  };
  const budget = (action: number, more: Record<string, unknown> = {}) => ({
    resources: [
      { id: 'move', label: 'Ruch', used: 0, max: 1 },
      { id: 'action', label: 'Akcja', used: action, max: 1 },
      { id: 'netAction', label: 'Akcje Sieciowe', used: 0, max: 3 },
    ],
    distance: { label: 'Dystans', used: 4, max: 12, unit: 'm' },
    ...more,
  });
  const row = (tokenId: string, more: Record<string, unknown> = {}) => ({
    id: `r-${tokenId}`,
    tokenId,
    name: tokenId === 'moja' ? 'Kowal' : 'Wróg',
    imageUrl: null,
    initiative: 12,
    tieBreak: 6,
    order: 0,
    ownerId: tokenId === 'moja' ? world.marek : null,
    ...more,
  });
  const fight = (
    round: number,
    active: string | null,
    mine: Record<string, unknown> = {},
  ): StorePatch => ({
    combat: {
      combat: {
        __set: {
          id: 'walka',
          sceneId: world.sceneId,
          round,
          activeCombatantId: active && `r-${active}`,
          combatants: [row('moja', { turn: budget(0), ...mine }), row('wrog', { turn: budget(0) })],
        },
      },
    },
  });
  const pair = tokens([me, foe]);
  const scene = (stores: StorePatch) => ({ ...pair, ...stores });

  add('nikt', { stores: scene({ selection: { dismissed: true } }), controls: true });
  add('bez postaci', {
    stores: {
      ...tokens([foe]),
      selection: { dismissed: true },
      character: { characters: { __set: {} }, order: [] },
    },
  });
  add('podgląd', { stores: scene(seen('moja')), controls: true });
  add('w ręku', { stores: scene(held('moja')), controls: 'deep' });
  for (const ids of [['w-strzelba'], ['w-zaciety', 'w-noz'], ['w-noc', 'w-noz2'], []]) {
    add(`dobyte ${ids.join(' i ')}`, {
      stores: scene({ ...held('moja'), ...drawn(...ids), target: { targets: { moja: 'wrog' } } }),
      controls: true,
    });
  }
  add('cel', { stores: scene({ ...held('moja'), target: { targets: { moja: 'wrog' } } }) });
  add('cel daleko', {
    stores: {
      ...tokens([me, { ...foe, x: 400 * world.gridPx }]),
      ...held('moja'),
      target: { targets: { moja: 'wrog' } },
    },
  });
  add('runda 0', { stores: scene({ ...held('moja'), ...fight(0, null) }), controls: true });
  add('moja tura', { stores: scene({ ...held('moja'), ...fight(1, 'moja') }), controls: 'deep' });
  add('moja tura, podgląd', {
    stores: scene({ ...seen('moja'), ...fight(1, 'moja') }),
    controls: true,
  });
  add('Akcja wydana', {
    stores: scene({
      ...held('moja'),
      ...fight(1, 'moja', { turn: budget(1, { note: 'Bieg', overspent: 1 }) }),
    }),
    controls: true,
  });
  add('cudza tura', { stores: scene({ ...held('moja'), ...fight(1, 'wrog') }), controls: true });
  add('ukryta tura', { stores: scene({ ...held('moja'), ...fight(2, null) }) });
  for (const role of ['holder', 'held']) {
    add(`Pochwycenie ${role}`, {
      stores: scene({
        ...held('moja'),
        ...fight(1, 'moja', { grapple: { role, otherId: 'r-wrog', otherName: 'Wróg' } }),
      }),
    });
  }
  add('poza walką, ale walka trwa', {
    stores: {
      ...tokens([me, foe, { ...me, id: 'druga', name: 'Druga' }]),
      ...held('druga'),
      ...fight(1, 'moja'),
    },
    controls: 'deep',
  });
  // Formularze: w walce, poza nią i dla figury spoza kolejki.
  for (const form of ['hold', 'grapple', 'stabilize', 'awareness', 'backup']) {
    const open = [{ stores: { hud: { form } } }];
    add(`formularz ${form}, walka`, {
      stores: scene({ ...held('moja'), ...fight(1, 'moja') }),
      script: open,
      controls: true,
      skip: '.hud-slot, .hud-collapse, .hud-slot-drawer',
    });
    add(`formularz ${form}, bez walki`, { stores: scene(held('moja')), script: open });
    add(`formularz ${form}, spoza kolejki`, {
      stores: {
        ...tokens([me, foe, { ...me, id: 'druga' }]),
        ...held('druga'),
        ...fight(1, 'moja'),
      },
      script: open,
    });
  }
  // Skok, skradanie, broń spoza belki, tryb ognia, zmiana figury.
  add('skok', {
    stores: scene(held('moja')),
    script: [{ stores: { hud: { jump: { __set: { tokenId: 'moja', options: [] } } } } }],
  });
  add('skrada się', {
    stores: { ...tokens([{ ...me, sneaking: true, sneakDv: 17 }, foe]), ...held('moja') },
    controls: true,
  });
  add('skrada się bez wyniku', {
    stores: { ...tokens([{ ...me, sneaking: true }, foe]), ...held('moja') },
  });
  const off = {
    tokenId: 'moja',
    slotId: 'weapon:nie-ma',
    weaponRowId: 'nie-ma',
    attachmentId: null,
    mode: 'single',
    name: 'Broń z karty',
    melee: false,
    pointTarget: false,
  };
  for (const [name, stores] of [
    ['', scene(held('moja'))],
    [', cudza tura', scene({ ...held('moja'), ...fight(1, 'wrog') })],
    [', skok', scene(held('moja'))],
  ] as const) {
    add(`broń spoza belki${name}`, {
      stores,
      script: [
        {
          stores: {
            hud: {
              activeWeapon: { __set: off },
              ...(name === ', skok' ? { jump: { __set: { tokenId: 'moja', options: [] } } } : {}),
            },
          },
        },
      ],
    });
  }
  add('szuflada i zmiana figury', {
    stores: scene(held('moja')),
    script: [
      { click: 'Tryb ognia' },
      { stores: { hud: { form: 'hold' } } },
      { stores: held('wrog') },
    ],
  });
  add('trafienie i leczenie', {
    stores: scene(held('moja')),
    script: [
      { stores: { token: { tokens: { moja: { hp: { current: 9, max: 40 } } } } } },
      { wait: 1_700 },
      { stores: { token: { tokens: { moja: { hp: { current: 12, max: 40 } } } } } },
      { stores: { token: { tokens: { moja: { hp: { current: 0, max: 40 } } } } } },
    ],
  });
  add('zwinięta', { stores: scene({ ...held('moja'), hud: { collapsed: true } }), controls: true });
  add('zwinięta, nikt', {
    stores: scene({ selection: { dismissed: true }, hud: { collapsed: true } }),
  });
  add('zwinięta, bez portretu', {
    stores: {
      ...tokens([{ ...foe, hp: { current: 5, max: 0 } }]),
      ...held('wrog'),
      hud: { collapsed: true },
    },
  });
  // Tożsamość: rany, naklejki, nazwy, pojemnik, cudza karta.
  const looks: [string, Record<string, unknown>][] = [
    ['ciężko ranny', { hp: { current: 9, max: 40 }, statuses: ['prone', 'stunned', 'nieznany'] }],
    ['martwy', { hp: { current: 0, max: 40 }, statuses: ['dead'] }],
    ['bez maksimum', { hp: { current: 0, max: 0 } }],
    ['PW ukryte', { hp: null, name: 'Dziewięcioznakowy' }],
    ['długa nazwa', { name: 'Stanisława Brzęczyszczykiewicz', imageUrl: null }],
    ['bez nazwy', { name: ' ', imageUrl: null }],
  ];
  for (const [name, more] of looks) {
    add(name, { stores: { ...tokens([{ ...me, ...more }, foe]), ...held('moja') } });
  }
  for (const lock of ['open', 'closed', 'locked']) {
    add(`pojemnik ${lock}`, {
      stores: {
        ...tokens([
          figure(world, 'skrzynia', world.ids.Skrzynia ?? null, {
            hp: null,
            container: { lock, pile: false },
          }),
        ]),
        ...held('skrzynia'),
      },
    });
  }
  const injuries = [
    { id: 'injury.body-zlamana-reka', name: 'Złamana ręka', effect: 'Boli.', rolled: 6 },
    {
      id: 'injury.x',
      name: 'Łatana',
      effect: 'Boli.',
      patched: { skill: 'Pierwsza pomoc', by: 'Iskra' },
    },
  ];
  add('figura bez karty', {
    stores: { ...tokens([figure(world, 'goly', null)]), ...held('goly') },
    controls: true,
  });
  add('cudza karta z ranami', {
    stores: {
      ...tokens([figure(world, 'obca', 'karta-nie-moja', { ownerId: world.marek, injuries }), me]),
      ...held('obca'),
    },
    controls: true,
  });
  for (const name of [
    'Kaptur',
    'Lada',
    'Maszyna',
    'Reks',
    'Ranny',
    'Kriosen',
    'Czekający',
    'Iskra',
  ]) {
    const id = world.ids[name];
    if (!id) continue;
    const own = ['Reks', 'Ranny', 'Kriosen', 'Czekający'].includes(name) ? world.marek : null;
    const token = figure(world, 'karta', id, { name, ownerId: own });
    add(`karta ${name}`, {
      stores: { ...tokens([token, foe]), ...held('karta') },
      controls: name === 'Reks',
    });
    add(`karta ${name}, walka`, {
      stores: {
        ...tokens([token, me, foe]),
        ...held('karta'),
        combat: {
          combat: {
            __set: {
              id: 'walka',
              sceneId: world.sceneId,
              round: 1,
              activeCombatantId: 'r-karta',
              combatants: [row('karta', { ownerId: own, turn: budget(0) }), row('moja')],
            },
          },
        },
      },
    });
  }
  // Role na karcie Kowala: każda dokłada swoje kafle.
  for (const role of world.registry.roles) {
    add(`rola ${role.id}`, {
      stores: scene({
        ...held('moja'),
        character: {
          characters: {
            [kowal]: { data: { roleId: role.id, roleAbilityRank: 5, formerRoles: [] } },
          },
        },
      }),
    });
  }
  add('bez broni', {
    stores: scene({
      ...held('moja'),
      character: { characters: { [kowal]: { data: { weapons: [], gear: [], cyberware: [] } } } },
    }),
  });
  // Przejęte urządzenia: stany aktywacji, ruch, obrót, strzał.
  // Run rysuje się obok w oknie „Sieć”, więc musi być cały.
  const run: NetRunView = {
    architectureId: 'arch',
    position: { floorId: 'f1' } as never,
    here: null,
    exits: { up: null, down: [] },
    trail: [],
    netActionsMax: 3,
    virus: null,
    viruses: [],
    combat: {
      deck: [],
      ice: [],
      glue: null,
      netActionDebt: 0,
      slideMarks: 0,
      slideRound: null,
      brainArmour: 0,
      slideTargets: [],
    },
    demons: [],
    spentAbilities: [],
    spentTries: 0,
  };
  const device = (deviceKind: string, state: string, more: Record<string, unknown> = {}) => ({
    netRun: {
      runs: {
        __set: [
          {
            runId: 'run',
            tokenId: 'moja',
            characterId: kowal,
            characterName: 'Kowal',
            accessPointId: 1,
            accessPointName: 'Punkt',
            interfaceRank: 4,
            gmView: false,
            run,
            operated: [
              {
                tokenId: 'urzadzenie',
                sceneId: world.sceneId,
                floorId: 'f1',
                deviceId: 'd1',
                deviceKind,
                name: 'Urządzenie',
                nodeLabel: 'Obrona',
                verbs: ['on', 'off', 'turn', 'open', 'fire'],
                state,
                hp: { current: 9, max: 15 },
                ...more,
              },
            ],
          },
        ],
      },
    },
  });
  const machine = figure(world, 'urzadzenie', null, { name: 'Wieżyczka', facing: 90 });
  const gun = world.sheets[kowal];
  for (const kind of ['camera', 'turret', 'drone', 'door']) {
    for (const state of ['ready', 'active', 'spent', 'node-used', 'free']) {
      const more = {
        ...(kind === 'drone' ? { moveM: 12, ...(state === 'active' ? { moveLeftM: 6 } : {}) } : {}),
        ...(kind === 'turret' || kind === 'drone' ? { sheet: gun, weaponRowId: 'w-karabin' } : {}),
      };
      add(`urządzenie ${kind} ${state}`, {
        stores: {
          ...tokens([me, foe, machine]),
          ...held('urzadzenie'),
          ...device(kind, state, more),
        },
        controls: state === 'ready' || state === 'spent',
      });
    }
  }
  add('urządzenie bez Wartości bojowej', {
    stores: {
      ...tokens([me, machine]),
      ...held('urzadzenie'),
      ...device('turret', 'ready', { noCombatValue: true, sheet: gun, hp: undefined }),
    },
  });
  add('urządzenie w cudzej turze', {
    stores: {
      ...tokens([me, foe, machine]),
      ...held('urzadzenie'),
      ...device('drone', 'ready', { moveM: 12 }),
      ...fight(1, 'wrog'),
    },
    controls: true,
  });
  return all;
}

// ───────────────────────────── kubek ─────────────────────────────

export function cupSituations(world: World): CupSituation[] {
  const kowal = world.ids.Kowal!;
  const reks = world.ids.Reks!;
  const pool = (luckCurrent: number) => ({
    character: { characters: { [kowal]: { data: { luckCurrent } } } },
  });
  const all: CupSituation[] = [{ name: 'pusty' }];
  const add = (name: string, roll: Record<string, unknown>, more: StorePatch = {}) =>
    all.push({
      name,
      stores: {
        ...pool(4),
        ...more,
        roll: Object.fromEntries(
          Object.entries(roll).map(([key, value]) => [
            key,
            typeof value === 'object' && value !== null ? { __set: value } : value,
          ]),
        ),
      },
    });
  for (const draft of ['/r 2d6+3', '/gr 1d10', '/tab Spotkania', '/r', 'cześć', '/w Marek hej']) {
    all.push({ name: `czat ${draft}`, stores: { chat: { draft } } });
  }
  const sheet = (kind: string, more: Record<string, unknown> = {}) => ({
    characterId: kowal,
    characterName: 'Kowal',
    kind,
    request: { kind, modifier: 0, luckSpent: 0, ...(more.request as object) },
    visibility: 'public',
    title: `Rzut ${kind}`,
    modifierTotal: 11,
    ...Object.fromEntries(Object.entries(more).filter(([key]) => key !== 'request')),
  });
  for (const kind of [
    ...['skill', 'stat', 'damage', 'deathSave', 'stabilize', 'treatInjury', 'charisma', 'repair'],
    ...['reliability', 'rumour', 'fieldRepair'],
  ]) {
    add(`karta ${kind}`, { pending: sheet(kind) });
  }
  add('karta do MG', { pending: sheet('skill', { visibility: 'gm', modifierTotal: -3 }) });
  add('karta ze Szczęściem', {
    pending: sheet('skill', { request: { luckSpent: 2 }, modifierTotal: 13 }),
    cupLuck: 2,
  });
  add('pusta pula', { pending: sheet('skill') }, pool(0));
  add('statysta', { pending: sheet('skill', { characterId: undefined, attackerTokenId: 'x' }) });
  const call = { messageId: 77, visibility: 'public', calledByName: 'MG' };
  add('wezwanie w ręku, PT', { pending: sheet('skill', { call: { ...call, dv: 15 } }) });
  add('wezwanie w ręku, przeciwstawne', {
    pending: sheet('skill', { call: { ...call, opponentBonus: 9 }, modifierTotal: -1 }),
  });
  add('wezwanie w ręku, bez progu', { pending: sheet('skill', { call }) });

  const me = figure(world, 'moja', kowal, { name: 'Kowal', ownerId: world.marek });
  const statist = figure(world, 'statysta', null, { name: 'Statysta' });
  const foreign = figure(world, 'obcy', 'karta-w-drodze', { name: 'Obcy' });
  const placed = tokens([me, statist, foreign]);
  const initiative = (tokenId: string | null) => ({
    initiative: { combatantId: 'r1', name: 'Kowal', tokenId },
  });
  for (const id of ['moja', 'statysta', 'obcy', 'nie-ma', null]) {
    add(`Inicjatywa ${id}`, initiative(id), placed);
  }
  const attack = (more: Record<string, unknown>) => ({
    attack: {
      characterId: kowal,
      characterName: 'Kowal',
      attackerTokenId: 'moja',
      targetName: 'Wróg',
      request: { weaponRowId: 'w-karabin', mode: 'single' },
      title: 'Karabin → Wróg',
      terms: ['PT 20', 'przez barierę'],
      modifierTotal: 13,
      ...more,
    },
  });
  add('atak w figurę', attack({ targetTokenId: 'wrog' }));
  add('atak w osłonę po ciemku', {
    ...attack({
      targetCoverId: 0,
      darkness: { label: 'Cel w półmroku', value: -1 },
      modifierTotal: -2,
    }),
    cupLuck: 3,
  });
  add('atak w pole', attack({ targetPoint: { x: 10, y: 20 }, characterId: undefined, terms: [] }));
  add('atak w auto', attack({ targetVehicleId: 'auto' }));
  add('atak w szybę', attack({ targetVehicleId: 'auto', targetWindow: 'front' }));
  const evasion = {
    messageId: 5,
    characterId: kowal,
    characterName: 'Kowal',
    title: 'Unik: Kowal',
    modifierTotal: 0,
  };
  add('Unik', { evasion });
  add('Unik figury', { evasion: { ...evasion, tokenId: 'moja', kind: 'evade' } });
  add('korekta smart', { evasion: { ...evasion, kind: 'smart', title: 'Korekta' } });
  add('korekta bez karty', { evasion: { ...evasion, kind: 'smart', characterId: null } });
  const duel = {
    characterId: kowal,
    characterName: 'Kowal',
    title: 'Pochwycenie',
    modifierTotal: 8,
  };
  add('Pochwycenie', {
    grapple: { ...duel, attempt: { targetTokenId: 'w', attackerTokenId: 'moja', intent: 'hold' } },
  });
  add('opór w Pochwyceniu', { grapple: { ...duel, resist: { messageId: 6 } } });
  add('Pojedynek spojrzeń', {
    facedown: { ...duel, attempt: { targetTokenId: 'w', challengerTokenId: 'moja' } },
  });
  add('opór w Pojedynku', { facedown: { ...duel, resist: { messageId: 7 } } });
  for (const [name, creation] of [
    ['Cecha', { title: 'Refleks', roll: { kind: 'stat', statId: 'ref' }, notation: '1d10' }],
    [
      'tabela',
      {
        title: 'Tabela',
        roll: { kind: 'lifepath', tableId: 'culture' },
        notation: '1d6',
        chain: 'lifepath',
      },
    ],
    [
      'ilu',
      {
        title: 'Ilu',
        roll: { kind: 'lifepath-count', group: 'friends' },
        notation: '1d10',
        quiet: true,
      },
    ],
  ] as const) {
    add(`kreator ${name}`, { creation });
  }
  for (const [name, more] of [
    ['z sumą', { modifierTotal: 7 }],
    ['ujemny', { modifierTotal: -7 }],
    ['Sieć', {}],
  ] as const) {
    all.push({
      name: `własne zdarzenie ${name}`,
      stores: pool(4),
      direct: { characterId: kowal, characterName: 'Kowal', title: 'Skaner', key: 'skan', ...more },
    });
  }
  // Wezwania z czatu: MG, Wyścig, Unik i obrażenia.
  const now = new Date().toISOString();
  const template = world.attackMessage;
  const message = (id: number, more: Record<string, unknown>) => ({
    type: 'message',
    message: { ...template, id, createdAt: now, ...more },
  });
  const check = (more: Partial<CheckCallEntry>) =>
    message(9001, {
      kind: 'check',
      text: '',
      roll: undefined,
      check: {
        characterId: kowal,
        characterName: 'Kowal',
        ownerId: null,
        rollLabel: 'Percepcja (INT)',
        visibility: 'public',
        system: { kind: 'skill', skillId: 'perception' },
        calledByName: 'MG',
        ...more,
      },
    });
  const items = (list: unknown[]) => ({ chat: { items: list } });
  for (const [name, more] of [
    ['PT', { dv: 15, dvLabel: 'Trudny', modifier: -2 }],
    ['przeciwstawne', { opponentBonus: 14, visibility: 'gm' as const }],
    ['bez progu, Cecha', { system: { kind: 'stat', statId: 'ref' } }],
    ['bez karty', { characterId: 'nie-ma', dv: 13 }],
    [
      'Wyścig',
      { rollLabel: 'Prowadzenie', system: { kind: 'skill', skillId: 'driving', chaseRace: {} } },
    ],
    ['Wyścig, PT', { dv: 10, rollLabel: 'Prowadzenie', system: { kind: 'skill', chaseRace: {} } }],
  ] as const) {
    all.push({
      name: `wezwanie ${name}`,
      stores: { ...pool(4), ...items([check({ ...more, ownerId: 'JA' } as never)]) },
    });
  }
  const roll = template.roll as Record<string, unknown>;
  const strike = (attackMeta: Record<string, unknown>) =>
    message(9002, {
      roll: {
        ...roll,
        total: 21,
        actor: 'Zbir',
        attack: { label: 'Atak', detail: '', system: { attackerTokenId: 'wrog' }, ...attackMeta },
      },
    });
  const dodge = strike({ targetTokenId: 'moja', evasionPending: ['moja'] });
  const area = (shape: string) =>
    strike({
      evasionPending: ['moja'],
      area: {
        sceneId: world.sceneId,
        shape,
        centre: { x: 0, y: 0 },
        sideM: 10,
        targets: [{ tokenId: 'moja', name: 'Kowal', canEvade: true }],
      },
    });
  const mine = figure(world, 'moja', reks, { name: 'Reks', ownerId: 'JA' });
  const standing = (token = mine) =>
    tokens([token, figure(world, 'wrog', null, { name: 'Zbir', ownerId: 'JA' })]);
  const damage = strike({
    damageNotation: '5d6',
    damageMultiplier: 2,
    system: { weaponRowId: 'w', weaponName: 'Karabin', attackerTokenId: 'strzelec', weakSpot: 2 },
  });
  const shooter = tokens([
    mine,
    figure(world, 'strzelec', kowal, { name: 'Strzelec', ownerId: 'JA' }),
  ]);
  all.push(
    { name: 'wezwanie do Uniku', stores: { ...standing(), ...items([dodge]) } },
    { name: 'wezwanie do Odskoku', stores: { ...standing(), ...items([area('blast')]) } },
    {
      name: 'wezwanie do Uniku przed stożkiem',
      stores: { ...standing(), ...items([area('cone')]) },
    },
    { name: 'obrażenia czekają', stores: { ...shooter, ...items([damage]) } },
    {
      name: 'obrażenia, wezwanie i czat',
      stores: { ...shooter, chat: { draft: '/r 1d10', items: [check({ ownerId: 'JA' }), damage] } },
    },
    {
      name: 'wezwanie i czat',
      stores: { chat: { draft: '/r 1d10', items: [check({ ownerId: 'JA' })] } },
    },
  );
  const waiting = { __set: { combatantId: 'r1', name: 'Reks', tokenId: 'moja' } };
  all.push(
    {
      name: 'Inicjatywa po Uniku',
      stores: { ...standing(), ...items([dodge]), roll: { initiative: waiting } },
    },
    {
      name: 'Inicjatywa po obrażeniach',
      stores: { ...shooter, ...items([damage]), roll: { initiative: waiting } },
    },
  );
  // Między sesjami gracz ma tylko kubek kreatora.
  const between = { chat: { campaign: { sessionStartedAt: null } } };
  all.push(
    { name: 'między sesjami', stores: between },
    {
      name: 'między sesjami, kreator',
      stores: {
        ...between,
        roll: {
          creation: {
            __set: { title: 'Refleks', roll: { kind: 'stat', statId: 'ref' }, notation: '1d10' },
          },
        },
      },
    },
  );
  return all;
}
