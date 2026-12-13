import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from './actors.ts';
import { query, queryOne } from './db.ts';
import { apiGm, apiPlayer, characterId, cookieHeader, invite } from './nocna-zmiana.ts';
import { dataOf, gmSocket, userIdOf } from './role.ts';
import { centreCamera, clickOnMap } from './scene.ts';
import { DEAD_GATEWAY, rawSocket } from './security.ts';
import { emitAck } from './socket.ts';
import {
  hasCheckpoint,
  pendingDice,
  restoreCheckpoint,
  saveCheckpoint,
  scriptDice,
  startInstance,
} from '../instance/instance.ts';
import { DATA_PRIVATE_DIR } from '../instance/paths.ts';
import {
  humanityMaxWith,
  resolveHumanityLoss,
  type CyberwareBodySlot,
} from '../../shared/src/index.ts';

/**
 * Etap 79b — punkt kontrolny `chrom-start` i pętla katalogu chromu
 * (`etap-79-chrom-weryfikacja.md`, macierz `chrom-macierz.md`).
 *
 * Punkt powstaje z `po-T6` (kampania „Nocna zmiana”) w `t79-00-start.spec.ts`:
 * scena „Klinika weterynaryjna” ze wzorca (Doktor Wróbel, Medyk R8; półkę
 * „Łapa i Chrom” do poziomu 3 stawia jej `openDoctorShelf`), czternaście kart „Chromiarzy” — każda z własnym
 * graczem, wysoką EMP i zapasem ed — oraz obsada konfiguracji 79c: Technik,
 * „Psychol” z niską EMP, statysta z kartą i handlarz. Kowal i Iskra idą za
 * aktywną sceną jak zawsze (Kowal ma z `po-T6` Cyberoko bez miejsca — pętli to
 * nie przeszkadza, bo Kowal w niej nie występuje).
 *
 * **Pętla nie klika UI** (rozstrzygnięcie 2 etapu): zakup gniazdem gracza
 * (`economy:buy`, wpis ponad poziomem sklepu kampanii kupuje MG na kartę gracza)
 * albo z półki Wróbel, montaż `chrome:offer` / `chrome:operate` przy jej figurze,
 * czip „Bez operacji” gracz wkłada sam (`character:cyberware`). Kości ze
 * `scriptDice`: dziewiątka na Test montażu, jedynki na Utratę Człowieczeństwa.
 *
 * Każda karta to **partia** wpisów dobranych tak, żeby ani limit 7 rodzin puli,
 * ani gniazda podstaw nie zatrzymały pętli: Sprzęg ma pięć gniazd, a każdy czip
 * zajmuje osobne Gniazdo czipów; cyberręka cztery, noga i oko po trzy; zestaw
 * cyberaudio jest jeden. Kerenzikov i Sandevistan stoją na różnych kartach, żeby
 * pętla nie zależała od rozstrzygnięcia PRZ-05 (jeden dopalacz naraz). Opcje
 * „w parze” idą w oba oczy albo obie nogi.
 *
 * Nazwy kart i kroków zawierają identyfikatory wierszy macierzy. Opisów
 * z podręcznika tu nie ma (repo jest publiczne) — katalog czyta się z
 * `data/private/` w chwili przebiegu, tylko dla liczb.
 */

export const CHROME_CHECKPOINT = 'chrom-start';
export const CHROME_SCENE = 'Klinika weterynaryjna';
export const DOCTOR = 'Doktor Wróbel';
/** Kratka „Kliniki weterynaryjnej” (px). */
export const G = 64;
/** Mnożnik cennika domowego dla chromu (s. 111 × 10, `CPRED_PRICE_SCALE_DURABLE`). */
export const PRICE_SCALE = 10;
/** Robocizna s. 375 × cennik domowy (`CYBERWARE_INSTALL_COST`). */
export const LABOUR = { gallery: 1_000, clinic: 5_000, hospital: 10_000, none: 0 } as const;
/** Zapas każdego „Chromiarza” — dość na całą partię z robocizną. */
export const CHROME_WALLET = 2_000_000;
/**
 * Półka chromu Wróbel na potrzeby E2E. Od 09.12 (MG) Wróbel ze wzorca „Kliniki
 * weterynaryjnej” chromu nie sprzedaje (od 87 tylko zwierzę) — robi to Kostka z „Zakładu
 * ripperdoca” — ale pętla katalogu i `t77` dalej kupują „Z półki” u Wróbel,
 * więc MG stawia jej ten sam sklep, który wzorzec miał do 09.12.
 */
export async function openDoctorShelf(gm: Socket, characterId: string): Promise<void> {
  dataOf(
    await emitAck(gm, 'merchant:config', {
      characterId,
      merchant: {
        sign: 'Łapa i Chrom — chrom po godzinach',
        open: true,
        access: 'reach',
        betweenSessions: false,
        priceMul: 100,
        buyBackPct: 50,
        cashInfinite: false,
      },
      assortment: { base: 0, categories: { cyberware: 3 } },
    }),
    'merchant:config (półka Wróbel)',
  );
}

/** Kość Testu montażu: Wróbel TECH 8 + Chirurgia 8 (przydział 4 w Medycynie) + 9 = 25, przechodzi i szpital (PT 17). */
const SURGERY_FACE = 9;

type Install = keyof typeof LABOUR;

/** Wpis katalogu — tylko liczby i pola miejsca, bez opisu. */
export interface ChromeEntry {
  id: string;
  name: string;
  type: string;
  install?: Install;
  cost: number;
  humanityLoss?: string;
  humanityLossHalved?: boolean;
  chip?: boolean;
  foundation?: boolean;
  paired?: boolean;
}

let catalogCache: Map<string, ChromeEntry> | null = null;

/** Katalog chromu z `data/private/` (poza gitem) — 96 wpisów. */
export function chromeCatalog(): Map<string, ChromeEntry> {
  if (!catalogCache) {
    const file = join(DATA_PRIVATE_DIR, 'cpred/compendium/cyberware.json');
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { entries: ChromeEntry[] };
    catalogCache = new Map(raw.entries.map((entry) => [entry.id, entry]));
  }
  return catalogCache;
}

export function chromeEntry(slug: string): ChromeEntry {
  const entry = chromeCatalog().get(`cyberware.${slug}`);
  if (!entry) throw new Error(`E2E: no cyberware.${slug} in the catalogue`);
  return entry;
}

/** Kostki Utraty Człowieczeństwa wpisu („2k6” → 2) — brak pola: bez rzutu. */
export function humanityDice(entry: ChromeEntry): number {
  const match = /^(\d+)k6$/.exec(entry.humanityLoss ?? '');
  return match ? Number(match[1]) : 0;
}

/** UC przy samych jedynkach — tyle, ile pętla każe wyrzucić. */
export function scriptedLoss(entry: ChromeEntry): number {
  const dice = humanityDice(entry);
  return dice === 0 ? 0 : resolveHumanityLoss(dice, entry.humanityLossHalved === true);
}

/* ------------------------------------------------------------------ *
 * Obsada
 * ------------------------------------------------------------------ */

/** Jeden montaż pętli: wiersz macierzy, wpis i (gdy trzeba) pudełko sylwetki. */
export interface ChromeStep {
  nr: string;
  slug: string;
  slot?: CyberwareBodySlot;
  /** Id rzeczy z `CPRED_CHROME_MODS`, po której `chromestats.ts` rozpoznaje wiersz. */
  mod?: string;
}

export interface ChromeBatch {
  /** Imię karty i figury. */
  card: string;
  /** Konto gracza (w grze go nie widać). */
  player: string;
  /** Budowa Ciała (Ramownice liczą od niej). */
  body?: number;
  steps: ChromeStep[];
}

const s = (nr: string, slug: string, slot?: CyberwareBodySlot, mod?: string): ChromeStep => ({
  nr,
  slug,
  ...(slot ? { slot } : {}),
  ...(mod ? { mod } : {}),
});

/** Para: ta sama opcja w prawym i lewym pudełku. */
const pair = (
  nr: string,
  slug: string,
  right: CyberwareBodySlot,
  left: CyberwareBodySlot,
  mod?: string,
): ChromeStep[] => [s(nr, slug, right, mod), s(nr, slug, left, mod)];

const eyes = (nr: string, slug: string, mod?: string) => pair(nr, slug, 'eyeRight', 'eyeLeft', mod);
const legs = (nr: string, slug: string, mod?: string) => pair(nr, slug, 'legRight', 'legLeft', mod);
const arms = () => pair('REK-01', 'cyberreka', 'armRight', 'armLeft');
const neural = (count: number) => [
  s('SYN-01', 'sprzeg-neuralny', 'neural'),
  ...Array.from({ length: count }, () => s('SYN-08', 'gniazdo-czipow', 'neural')),
];
const audio = () => s('AUD-01', 'zestaw-cyberaudio', 'cyberaudio');

/**
 * Czternaście partii — razem 96 wpisów katalogu, każdy co najmniej raz.
 * Kolejność w partii: podstawa, potem opcje.
 */
export const CHROME_BATCHES: readonly ChromeBatch[] = [
  {
    card: 'Chrom MOD',
    player: 'Adam',
    steps: [
      s('MOD-02', 'chemskora', undefined, 'chemskin'),
      s('MOD-06', 'techfryz', undefined, 'techhair'),
      s('MOD-04', 'tatuaz-swietlny', undefined, 'light-tattoo'),
      s('MOD-04', 'tatuaz-swietlny', undefined, 'light-tattoo'),
      s('MOD-04', 'tatuaz-swietlny', undefined, 'light-tattoo'),
      s('MOD-01', 'biomonitor'),
      s('MOD-03', 'henna-emp'),
    ],
  },
  {
    card: 'Chrom WEW-A',
    player: 'Basia',
    steps: [
      s('MOD-05', 'zmiantakty'),
      s('MOD-07', 'zegarek-podskorny'),
      s('WEW-01', 'audiovox', undefined, 'audiovox'),
      s('WEW-02', 'cyberwaz'),
      s('WEW-03', 'dama-nocy-implant-seksualny'),
      s('WEW-04', 'detoksykator', undefined, 'toxin-binders'),
      s('WEW-05', 'filtry-nosowe', undefined, 'nasal-filters'),
      s('WEW-06', 'implant-antykoncepcyjny'),
      s('WEW-07', 'mr-drag-implant-seksualny'),
      s('ZEW-01', 'kieszen-podskorna'),
      s('ZEW-02', 'pancerz-podskorny'),
      s('ZEW-03', 'splot-skorny'),
      s('ZEW-04', 'ukryta-kabura'),
    ],
  },
  {
    card: 'Chrom WEW-B',
    player: 'Cezary',
    body: 6,
    steps: [
      s('WEW-08', 'niezalezny-zapas-powietrza', undefined, 'independent-air'),
      s('WEW-09', 'przeszczep-splotu-miesniowokostnego', undefined, 'muscle-bone-lace'),
      s('WEW-09', 'przeszczep-splotu-miesniowokostnego', undefined, 'muscle-bone-lace'),
      s('WEW-10', 'radar-sonar', undefined, 'radar-sonar'),
      s('WEW-11', 'skrzela'),
      s('WEW-12', 'ulepszone-przeciwciala'),
      s('WEW-13', 'wampirki'),
      s('BOR-01', 'implantowana-ramownica-linearna-sigma', undefined, 'linear-frame-sigma'),
      s('BOR-02', 'implantowana-ramownica-linearna-beta', undefined, 'linear-frame-beta'),
      s('BOR-03', 'stelaz-multioptyki'),
      s('BOR-04', 'stelaz-na-sztuczne-ramiona'),
    ],
  },
  {
    card: 'Chrom SYN-A',
    player: 'Dorota',
    steps: [
      ...neural(3),
      s('SYN-09', 'kerenzikov', 'neural', 'kerenzikov'),
      s('SYN-10', 'rejestrator-braindance-u', 'neural'),
      s('SYN-03', 'czip-umiejetnosci', 'neural', 'skill-chip'),
      s('SYN-07', 'edytor-bolu', 'neural'),
      s('SYN-02', 'analizator-biochemiczny', 'neural', 'chem-analyzer'),
    ],
  },
  {
    card: 'Chrom SYN-B',
    player: 'Edek',
    steps: [
      ...neural(3),
      s('SYN-11', 'sandevistan', 'neural', 'sandevistan'),
      s('REK-14', 'uchwyt-podskorny', 'neural'),
      s('SYN-04', 'czip-pamieci', 'neural'),
      s('SYN-05', 'dopalacz-dotyku', 'neural'),
      s('SYN-06', 'dopalacz-zapachu', 'neural', 'olfactory-boost'),
    ],
  },
  {
    card: 'Chrom OPT-A',
    player: 'Franek',
    steps: [
      ...eyes('OPT-01', 'cyberoko'),
      ...eyes('OPT-10', 'widzenie-w-ciemnosci-podczerwieni-uv', 'low-light-infrared-uv'),
      ...eyes('OPT-07', 'poprawa-obrazu', 'image-enhancement'),
      audio(),
      s('AUD-02', 'agent-wewnetrzny', 'cyberaudio'),
      s('AUD-03', 'analizator-stresu-w-glosie', 'cyberaudio', 'voice-stress-analyzer'),
      s('AUD-04', 'koder-dekoder', 'cyberaudio'),
    ],
  },
  {
    card: 'Chrom OPT-B',
    player: 'Grażyna',
    steps: [
      ...eyes('OPT-01', 'cyberoko'),
      ...eyes('OPT-08', 'przeciwoslepiacz', 'anti-dazzle'),
      ...eyes('OPT-11', 'wirtual'),
      s('OPT-02', 'celownik-optyczny', 'eyeRight', 'targeting-scope'),
      s('OPT-09', 'teleskop', 'eyeLeft', 'teleoptics'),
      audio(),
      s('AUD-05', 'odbiornik-lokalizatora', 'cyberaudio'),
      s('AUD-06', 'radio-odtwarzacz-muzyki', 'cyberaudio'),
      s('AUD-07', 'radiokomunikator', 'cyberaudio'),
    ],
  },
  {
    card: 'Chrom OPT-C',
    player: 'Henio',
    steps: [
      ...eyes('OPT-01', 'cyberoko'),
      s('OPT-06', 'pistolet-strzalkowy', 'eyeRight'),
      s('OPT-05', 'mikrokamera', 'eyeLeft'),
      s('OPT-04', 'mikrooptyka', 'eyeLeft'),
      audio(),
      s('AUD-08', 'rejestrator-dzwieku', 'cyberaudio'),
      s('AUD-09', 'ulepszony-sluch', 'cyberaudio', 'amplified-hearing'),
      s('AUD-10', 'wygluszacz', 'cyberaudio', 'level-damper'),
    ],
  },
  {
    card: 'Chrom OPT-D',
    player: 'Irek',
    steps: [
      s('OPT-01', 'cyberoko', 'eyeRight'),
      s('OPT-03', 'wyswietlacz', 'eyeRight'),
      s('OPT-12', 'wykrywacz-promieniowania', 'eyeRight'),
      s('OPT-13', 'zmiantakty-cyberoptics', 'eyeRight'),
      audio(),
      s('AUD-11', 'wykrywacz-podsluchu', 'cyberaudio'),
      s('AUD-12', 'wykrywacz-radaru', 'cyberaudio'),
      s('BOR-05', 'system-nasluchowy'),
    ],
  },
  {
    card: 'Chrom REK-A',
    player: 'Jola',
    steps: [
      s('SYN-01', 'sprzeg-neuralny', 'neural'),
      s('SYN-12', 'zlacza-interfejsu', 'neural', 'interface-plugs'),
      ...arms(),
      s('REK-03', 'cyberdek', 'armRight'),
      s('REK-04', 'chwytna-dlon', 'armRight'),
      s('REK-07', 'kamera-naramienna', 'armLeft'),
      s('REK-11', 'skaner-medyczny', 'armLeft', 'medscanner'),
    ],
  },
  {
    card: 'Chrom REK-B',
    player: 'Kuba',
    steps: [
      ...arms(),
      s('REK-13', 'techskaner', 'armRight', 'techscanner'),
      s('REK-16', 'wysuwana-bron-biala', 'armRight'),
      s('REK-17', 'wysuwana-bron-dystansowa', 'armLeft'),
      s('REK-19', 'wysuwany-granatnik', 'armLeft'),
    ],
  },
  {
    card: 'Chrom REK-C',
    player: 'Lena',
    steps: [
      ...arms(),
      s('REK-18', 'wysuwana-tarcza', 'armRight'),
      s('REK-08', 'pazury', 'armRight'),
      s('REK-09', 'rosomaki', 'armLeft'),
      s('REK-10', 'rozpruwacze', 'armLeft'),
      s('REK-12', 'szatkownica', 'armLeft'),
      s('REK-06', 'jebklykcie', 'armLeft'),
    ],
  },
  {
    card: 'Chrom NOG-A',
    player: 'Mietek',
    steps: [
      ...legs('NOG-01', 'cybernoga'),
      ...legs('NOG-04', 'dopalacz-skoku', 'jump-booster'),
      ...legs('NOG-05', 'rolki', 'skates'),
      s('REK-01', 'cyberreka', 'armRight'),
      s('REK-05', 'dlon-z-narzedziami', 'armRight'),
      s('REK-15', 'uniwersalne-mocowanie', 'armRight'),
      s('REK-02', 'standardowa-dlon', 'armRight'),
    ],
  },
  {
    card: 'Chrom NOG-B',
    player: 'Nina',
    steps: [
      ...legs('NOG-01', 'cybernoga'),
      ...legs('NOG-03', 'chwytna-stopa'),
      ...legs('NOG-06', 'stopa-z-blona-plawna'),
      s('NOG-07', 'stopaszpon', 'legRight'),
      s('NOG-02', 'standardowa-stopa', 'legLeft'),
      s('NOG-11', 'wzmocniona-oslona', 'legLeft'),
      s('NOG-08', 'pokrycie-plastikowe', 'legLeft'),
      s('NOG-09', 'pokrycie-realskinn', 'legLeft'),
      s('NOG-10', 'pokrycie-superchrom', 'legLeft', 'superchrome'),
    ],
  },
];

/** Obsada konfiguracji 79c — karty bez chromu, figury na parkingu. */
export const CHROME_EXTRAS = {
  tech: { card: 'Lutownica', player: 'Olek' },
  psycho: { card: 'Wariat', player: 'Patryk' },
  /** Statysta z kartą MG (bez właściciela) — chrom wszczepia mu MG. */
  npc: { card: 'Rębajło' },
  merchant: { card: 'Szrot' },
} as const;

const BASE_STATS = {
  int: 6,
  ref: 6,
  dex: 6,
  tech: 6,
  cool: 6,
  will: 6,
  luck: 5,
  move: 6,
  body: 6,
  emp: 10,
};
const BASE_SKILLS = {
  athletics: 2,
  brawling: 2,
  concentration: 2,
  conversation: 2,
  education: 2,
  evasion: 2,
  'first-aid': 2,
  'human-perception': 2,
  'local-expert': 2,
  perception: 2,
  persuasion: 2,
  stealth: 2,
  language: 4,
};

function sheet(extra: {
  stats?: Partial<typeof BASE_STATS>;
  skills?: Record<string, number>;
  roleId?: string;
  rank?: number;
}): Record<string, unknown> {
  const stats = { ...BASE_STATS, ...extra.stats };
  return {
    eddies: 0,
    lifestyle: { level: 'kibble', housing: 'container' },
    stats,
    hpCurrent: 10 + 5 * Math.ceil((stats.body + stats.will) / 2),
    luckCurrent: stats.luck,
    humanityCurrent: stats.emp * 10,
    skills: { ...BASE_SKILLS, ...extra.skills },
    roleId: extra.roleId ?? 'solo',
    roleAbilityRank: extra.rank ?? 2,
  };
}

/* ------------------------------------------------------------------ *
 * Odczyty
 * ------------------------------------------------------------------ */

export interface ChromeRow {
  id: string;
  name: string;
  compendiumId?: string;
  bodySlot?: CyberwareBodySlot;
  install?: string;
  humanityLoss?: number;
  skillId?: string;
  [key: string]: unknown;
}

export interface ChromeCard {
  eddies: number;
  humanityCurrent: number;
  stats: typeof BASE_STATS;
  cyberware: ChromeRow[];
  gear: { id: string; name: string; compendiumId?: string; qty: number }[];
  armor: { name: string; sp?: number; compendiumId?: string }[];
  [key: string]: unknown;
}

export const cardOf = (name: string): ChromeCard =>
  JSON.parse(
    queryOne<{ data: string }>('SELECT data FROM Character WHERE name = ?', name)!.data,
  ) as ChromeCard;

export function tokenOn(name: string): { id: string; characterId: string; x: number; y: number } {
  const row = queryOne<{ id: string; characterId: string; x: number; y: number }>(
    'SELECT t.id, t.characterId, t.x, t.y FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?',
    CHROME_SCENE,
    name,
  );
  if (!row) throw new Error(`E2E: no token "${name}" on ${CHROME_SCENE}`);
  return row;
}

export const gearCount = (card: ChromeCard, entryId: string): number =>
  card.gear.filter((row) => row.compendiumId === entryId).reduce((sum, row) => sum + row.qty, 0);

/** Miejsce pacjenta tuż przy Doktor (jak Kowal w `t77`). */
export function besideDoctor(): { x: number; y: number } {
  const doctor = tokenOn(DOCTOR);
  return { x: doctor.x + G, y: doctor.y };
}

/** Parking figur poza zasięgiem ręki — dolne rzędy Kliniki. */
function parking(index: number): { x: number; y: number } {
  return { x: (1 + (index % 14)) * G, y: (21 + Math.floor(index / 14)) * G };
}

/* ------------------------------------------------------------------ *
 * Budowa `chrom-start`
 * ------------------------------------------------------------------ */

async function createCard(
  gm: Socket,
  name: string,
  data: Record<string, unknown>,
  ownerId?: string,
): Promise<string> {
  const created = dataOf<{ id: string }>(
    await emitAck(gm, 'character:create', { name, ...(ownerId ? { ownerId } : {}) }),
    `character:create ${name}`,
  );
  dataOf(
    await emitAck(gm, 'character:update', { characterId: created.id, patch: { data } }),
    `character:update ${name}`,
  );
  return created.id;
}

async function placeFigure(
  gm: Socket,
  sceneId: string,
  name: string,
  characterIdValue: string,
  at: { x: number; y: number },
  ownerId?: string,
): Promise<void> {
  dataOf(
    await emitAck(gm, 'token:create', {
      sceneId,
      name,
      ...at,
      characterId: characterIdValue,
      ...(ownerId ? { ownerId } : {}),
    }),
    `token:create ${name}`,
  );
}

/**
 * Budowa `chrom-start` z `po-T6` — gniazdem i trasami MG, potem kopia. Wołane
 * z `t79-00-start.spec.ts` i samo z `startFromChromeStart`, gdy punktu nie ma.
 */
export async function buildChromeStart(): Promise<void> {
  test.skip(!hasCheckpoint('po-T6'), 'brak punktu po-T6 — najpierw pełny przebieg T3–T6b');
  await restoreCheckpoint('po-T6');
  await startInstance(DEAD_GATEWAY);
  const api = await apiGm();
  const players = [
    ...CHROME_BATCHES.map((batch) => batch.player),
    CHROME_EXTRAS.tech.player,
    CHROME_EXTRAS.psycho.player,
  ];
  // Gracze wchodzą z imiennych linków — konto powstaje przy wejściu (etap 44b).
  for (const player of players) await apiPlayer(player, await invite(api, player));
  await api.dispose();

  const gm = await gmSocket();
  try {
    const { sceneId } = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'klinika-weterynaryjna' }),
      'scene:from-template',
    );
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    await openDoctorShelf(gm, tokenOn(DOCTOR).characterId);

    let slot = 0;
    for (const batch of CHROME_BATCHES) {
      const ownerId = userIdOf(batch.player);
      const id = await createCard(
        gm,
        batch.card,
        sheet({ stats: { body: batch.body ?? 6 } }),
        ownerId,
      );
      dataOf(
        await emitAck(gm, 'economy:adjust', { characterId: id, balance: CHROME_WALLET }),
        `economy:adjust ${batch.card}`,
      );
      await placeFigure(gm, sceneId, batch.card, id, parking(slot++), ownerId);
    }

    const tech = await createCard(
      gm,
      CHROME_EXTRAS.tech.card,
      sheet({
        roleId: 'tech',
        rank: 4,
        stats: { tech: 8 },
        skills: { 'basic-tech': 6, cybertech: 6, 'electronics-security': 4 },
      }),
      userIdOf(CHROME_EXTRAS.tech.player),
    );
    const psycho = await createCard(
      gm,
      CHROME_EXTRAS.psycho.card,
      sheet({ stats: { emp: 3 } }),
      userIdOf(CHROME_EXTRAS.psycho.player),
    );
    const npc = await createCard(
      gm,
      CHROME_EXTRAS.npc.card,
      sheet({ stats: { ref: 7, body: 7 }, skills: { brawling: 6, 'melee-weapon': 6 } }),
    );
    const merchant = await createCard(
      gm,
      CHROME_EXTRAS.merchant.card,
      sheet({ stats: { cool: 6 }, skills: { trading: 4 } }),
    );
    for (const id of [tech, psycho]) {
      dataOf(
        await emitAck(gm, 'economy:adjust', { characterId: id, balance: CHROME_WALLET }),
        'economy:adjust',
      );
    }
    dataOf(
      await emitAck(gm, 'economy:adjust', { characterId: merchant, balance: 200_000 }),
      'economy:adjust handlarz',
    );
    dataOf(
      await emitAck(gm, 'merchant:config', {
        characterId: merchant,
        merchant: { open: true, sign: 'Szrot — skup chromu', priceMul: 100, buyBackPct: 50 },
      }),
      'merchant:config',
    );
    await placeFigure(
      gm,
      sceneId,
      CHROME_EXTRAS.tech.card,
      tech,
      parking(slot++),
      userIdOf(CHROME_EXTRAS.tech.player),
    );
    await placeFigure(
      gm,
      sceneId,
      CHROME_EXTRAS.psycho.card,
      psycho,
      parking(slot++),
      userIdOf(CHROME_EXTRAS.psycho.player),
    );
    await placeFigure(gm, sceneId, CHROME_EXTRAS.npc.card, npc, parking(slot++));
    await placeFigure(gm, sceneId, CHROME_EXTRAS.merchant.card, merchant, parking(slot++));
  } finally {
    gm.close();
  }
  saveCheckpoint(CHROME_CHECKPOINT);
}

/** Start specyfikacji chromu: odtworzenie `chrom-start` (albo budowa, gdy go nie ma). */
export async function startFromChromeStart(): Promise<void> {
  test.setTimeout(4 * 60_000);
  if (!hasCheckpoint(CHROME_CHECKPOINT)) {
    await buildChromeStart();
    return;
  }
  await restoreCheckpoint(CHROME_CHECKPOINT);
  await startInstance(DEAD_GATEWAY);
}

/* ------------------------------------------------------------------ *
 * Gniazda graczy i krok pętli
 * ------------------------------------------------------------------ */

/** Surowe gniazdo gracza z imiennego linku (bez przeglądarki). */
export async function playerSocket(
  gmApi: APIRequestContext,
  player: string,
): Promise<{ socket: Socket; api: APIRequestContext }> {
  const api = await apiPlayer(player, await invite(gmApi, player));
  const { socket, error } = await rawSocket(await cookieHeader(api));
  if (!socket) throw new Error(`E2E: ${player} socket: ${error}`);
  return { socket, api };
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }): boolean =>
  Math.abs(a.x - b.x) <= G / 2 && Math.abs(a.y - b.y) <= G / 2;

/** Postawienie figury pacjenta przy Doktor, a poprzedniego z powrotem na parking. */
export async function bringToDoctor(gm: Socket, card: string): Promise<void> {
  const spot = besideDoctor();
  const index = CHROME_BATCHES.findIndex((batch) => batch.card === card);
  for (const other of CHROME_BATCHES) {
    const token = tokenOn(other.card);
    if (other.card === card || !near(token, spot)) continue;
    const back = parking(CHROME_BATCHES.indexOf(other));
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: token.id, ...back, final: true }),
      `token:move ${other.card} na parking`,
    );
  }
  dataOf(
    await emitAck(gm, 'token:move', { tokenId: tokenOn(card).id, ...spot, final: true }),
    `token:move ${card} (${index})`,
  );
  // `token:move` dociąga do siatki, a figura Doktor ze wzorca stoi na pół kratki.
  await expect.poll(() => near(tokenOn(card), spot)).toBe(true);
}

type OfferItem = {
  id: string;
  service: string;
  entryId?: string;
  price: number;
  dv: number | null;
  slots?: { slot: CyberwareBodySlot; refusal: string | null }[];
  blocked?: string;
  /** Etap 79e2: broń albo dek, które Medyk wbudowuje w rękę. */
  builtIn?: { kind: 'melee' | 'ranged' | 'deck'; options: { id: string; label: string }[] };
};

/**
 * Co MG daje karcie, gdy wszczep wbudowuje rzecz pacjenta (etap 79e2): duża
 * broń biała, ciężki pistolet albo dek zwykłej jakości — wpisy katalogu.
 */
export const BUILT_IN_GIFTS = {
  melee: { list: 'weapons', compendiumId: 'weapon.heavy-melee', name: 'Duża broń biała' },
  ranged: { list: 'weapons', compendiumId: 'weapon.heavy-pistol', name: 'Ciężki pistolet' },
  deck: {
    list: 'gear',
    compendiumId: 'gear.cyberdek-zwyklej-jakosci',
    name: 'Cyberdek zwykłej jakości',
  },
} as const;

/** MG dopisuje karcie broń albo dek do wbudowania (łata sędziego, bez ed). */
export async function giveBuiltIn(
  gm: Socket,
  card: string,
  kind: keyof typeof BUILT_IN_GIFTS,
): Promise<string> {
  const gift = BUILT_IN_GIFTS[kind];
  const sheet = cardOf(card) as unknown as {
    weapons: Record<string, unknown>[];
    gear: Record<string, unknown>[];
  };
  const id = `e2e-${kind}-${Date.now().toString(36)}`;
  const patch =
    gift.list === 'weapons'
      ? {
          weapons: [
            ...sheet.weapons.filter((row) => !String(row.id).startsWith('bare-hands.')),
            {
              id,
              name: gift.name,
              notes: '',
              compendiumId: gift.compendiumId,
              damage: '3k6',
              ammoCurrent: kind === 'ranged' ? 8 : 0,
              ammoMax: kind === 'ranged' ? 8 : 0,
              ammoType: kind === 'ranged' ? 'C. Pistolet' : '',
              rof: '2',
            },
          ],
        }
      : {
          gear: [
            ...sheet.gear,
            { id, name: gift.name, notes: '', compendiumId: gift.compendiumId, qty: 1 },
          ],
        };
  dataOf(
    await emitAck(gm, 'character:update', {
      characterId: characterId(card),
      patch: { data: patch },
    }),
    `character:update ${card}: ${gift.name}`,
  );
  return id;
}

export async function chromeOffer(socket: Socket, card: string): Promise<OfferItem[]> {
  return dataOf<{ items: OfferItem[] }>(
    await emitAck(socket, 'chrome:offer', {
      surgeonTokenId: tokenOn(DOCTOR).id,
      characterId: characterId(card),
    }),
    `chrome:offer ${card}`,
  ).items;
}

/** Umiejętność, z którą pętla wkłada Czip Umiejętności (B8, etap 79d2). */
export const CHIP_SKILL = 'handgun';

/** Jak pętla kupiła i wszczepiła — do adnotacji przebiegu. */
export type ChromeRoute = 'półka' | 'Kompendium' | 'Kompendium (MG)' | 'czip sam';

/**
 * Zakup do Wyposażenia z Kompendium kartą gracza; wpis ponad poziomem sklepu
 * kampanii (`SHOP_TIER_LOCKED`) kupuje MG na tę samą kartę i z jej portfela.
 */
async function buyToGear(
  gm: Socket,
  socket: Socket,
  card: string,
  entry: ChromeEntry,
): Promise<'Kompendium' | 'Kompendium (MG)'> {
  const payload = { characterId: characterId(card), entryId: entry.id };
  const before = cardOf(card);
  const ack = await emitAck(socket, 'economy:buy', payload);
  let route: 'Kompendium' | 'Kompendium (MG)' = 'Kompendium';
  if (!ack.ok) {
    expect(ack.error, `${entry.name}: zakup gracza`).toMatch(/^SHOP_TIER_LOCKED:/);
    dataOf(await emitAck(gm, 'economy:buy', payload), `economy:buy MG ${entry.name}`);
    route = 'Kompendium (MG)';
  }
  const after = cardOf(card);
  expect(gearCount(after, entry.id), `${entry.name} w Wyposażeniu`).toBe(
    gearCount(before, entry.id) + 1,
  );
  expect(after.eddies, `${entry.name}: cena katalogowa × 10`).toBe(
    before.eddies - entry.cost * PRICE_SCALE,
  );
  return route;
}

/**
 * Jeden krok pętli: zakup i montaż wpisu `step` na karcie `card`, która stoi
 * już przy Doktor. `preferShelf` — wpis z półki Wróbel idzie „Kup i wszczep”,
 * inaczej z Kompendium do plecaka i „Wszczep” bez dopłaty (MG 13.12: operacja
 * w cenie obiema drogami; pętla je przeplata). Zwraca nowy wiersz cyborgizacji i drogę.
 */
export async function buyAndInstall(
  gm: Socket,
  socket: Socket,
  card: string,
  step: ChromeStep,
  preferShelf: boolean,
): Promise<{ row: ChromeRow; route: ChromeRoute; builtIn?: string }> {
  const entry = chromeEntry(step.slug);
  let builtIn: string | undefined;
  const before = cardOf(card);
  const doctorBefore = cardOf(DOCTOR).eddies;
  const loss = scriptedLoss(entry);
  const ones = Array.from({ length: humanityDice(entry) }, () => 1);
  let route: ChromeRoute;
  let paid: number;

  if (entry.chip === true) {
    // Czip „Bez operacji”: kupuje się do plecaka i wkłada samemu (77a).
    await buyToGear(gm, socket, card, entry);
    route = 'czip sam';
    scriptDice(ones);
    dataOf(
      await emitAck(socket, 'character:cyberware', {
        characterId: characterId(card),
        action: 'install',
        entryId: entry.id,
        payment: 'installOnly',
        ...(step.slot ? { bodySlot: step.slot } : {}),
        // Etap 79d2 (B8): Czip Umiejętności wchodzi z Umiejętnością albo wcale.
        ...(step.mod === 'skill-chip' ? { skillId: CHIP_SKILL } : {}),
      }),
      `character:cyberware ${entry.name}`,
    );
    paid = entry.cost * PRICE_SCALE;
  } else {
    let items = await chromeOffer(socket, card);
    const onShelf = items.some((item) => item.id === `shelf:${entry.id}`);
    let itemId: string;
    if (onShelf && preferShelf) {
      route = 'półka';
      itemId = `shelf:${entry.id}`;
    } else {
      route = await buyToGear(gm, socket, card, entry);
      itemId = `gear-paid:${entry.id}`;
      items = await chromeOffer(socket, card);
    }
    let item = items.find((candidate) => candidate.id === itemId);
    expect(item, `${entry.name}: pozycja ${itemId} w oknie Wróbel`).toBeDefined();
    // Etap 79e2: wszczep, który wbudowuje broń albo dek — bez nich pozycja stoi.
    if (item?.builtIn && item.builtIn.options.length === 0) {
      expect(item.blocked, `${entry.name}: bez rzeczy do wbudowania`).toMatch(/_TO_BUILD_IN$/);
      await giveBuiltIn(gm, card, item.builtIn.kind);
      items = await chromeOffer(socket, card);
      item = items.find((candidate) => candidate.id === itemId);
    }
    builtIn = item?.builtIn?.options[0]?.id;
    expect(item!.blocked, `${entry.name}: pozycja nie jest wyszarzona`).toBeUndefined();
    expect(item!.price, `${entry.name}: cena w oknie`).toBe(
      route === 'półka' ? entry.cost * PRICE_SCALE : 0,
    );
    if (step.slot) {
      const choice = item!.slots?.find((candidate) => candidate.slot === step.slot);
      expect(choice, `${entry.name}: pudełko ${step.slot}`).toBeDefined();
      expect(choice!.refusal, `${entry.name}: odmowa w ${step.slot}`).toBeNull();
    } else {
      expect(item!.slots ?? [], `${entry.name}: bez pudełka sylwetki`).toEqual([]);
    }
    scriptDice([...(item!.dv === null ? [] : [SURGERY_FACE]), ...ones]);
    const result = dataOf<{ pending: boolean }>(
      await emitAck(socket, 'chrome:operate', {
        surgeonTokenId: tokenOn(DOCTOR).id,
        characterId: characterId(card),
        itemId,
        ...(step.slot ? { bodySlot: step.slot } : {}),
        ...(builtIn ? { builtInRowId: builtIn } : {}),
        expectPrice: item!.price,
      }),
      `chrome:operate ${entry.name}`,
    );
    expect(result.pending, 'Medyk-NPC operuje od razu').toBe(false);
    paid = item!.price + (route === 'półka' ? 0 : entry.cost * PRICE_SCALE);
    expect(cardOf(DOCTOR).eddies - doctorBefore, `${entry.name}: zapłata na kartę Wróbel`).toBe(
      item!.price,
    );
  }

  expect(pendingDice(), `${entry.name}: wszystkie kości zużyte`).toBe('');
  const after = cardOf(card);
  const known = new Set(before.cyberware.map((row) => row.id));
  const added = after.cyberware.filter((row) => !known.has(row.id));
  expect(
    added.map((row) => row.compendiumId),
    `${entry.name}: jeden nowy wiersz`,
  ).toEqual([entry.id]);
  const row = added[0]!;
  if (step.slot) expect(row.bodySlot, `${entry.name}: miejsce`).toBe(step.slot);
  expect(row.humanityLoss, `${entry.name}: UC na wierszu`).toBe(loss);
  expect(gearCount(after, entry.id), `${entry.name}: plecak pusty po montażu`).toBe(
    gearCount(before, entry.id),
  );
  expect(after.eddies, `${entry.name}: ed`).toBe(before.eddies - paid);
  const ceiling = humanityMaxWith(after.stats, after.cyberware as never);
  expect(after.humanityCurrent, `${entry.name}: Człowieczeństwo`).toBe(
    Math.min(before.humanityCurrent - loss, ceiling),
  );
  return { row, route, ...(builtIn ? { builtIn } : {}) };
}

/** Wiersze cyborgizacji karty po wpisie. */
export const rowsOf = (card: ChromeCard, slug: string): ChromeRow[] =>
  card.cyberware.filter((row) => row.compendiumId === `cyberware.${slug}`);

/** Karty „Chromiarzy” po nazwie partii (do asercji w specyfikacji). */
export const batchOf = (card: string): ChromeBatch =>
  CHROME_BATCHES.find((batch) => batch.card === card)!;

/** Liczba wierszy wszystkich partii — 96 wpisów plus powtórzenia (pary, podstawy). */
export const chromeSteps = (): number =>
  CHROME_BATCHES.reduce((sum, batch) => sum + batch.steps.length, 0);

export { query };

/* ------------------------------------------------------------------ *
 * UI konfiguracji 79c (K..) — okno Medyka i karty rzutu
 * ------------------------------------------------------------------ */

/** Środek figury na „Klinice” — do kliknięć w mapę. */
export function centreOfFigure(name: string): { x: number; y: number } {
  const token = tokenOn(name);
  return { x: token.x + G / 2, y: token.y + G / 2 };
}

/**
 * Czeka, aż klient aktora zna figurę tam, gdzie stoi w bazie (79z, K03). Klient
 * wstrzymuje zdarzenia stołu na czas animacji rzutu (`rollPresentation`), więc
 * figura przestawiona gniazdem MG tuż po rzucie (Test montażu, UC) bywa u gracza
 * jeszcze na starym miejscu albo w ogóle niewidoczna — prawy klik trafiał wtedy
 * w puste płótno i menu się nie otwierało.
 */
async function clientSeesFigure(page: Page, name: string): Promise<void> {
  const token = tokenOn(name);
  await expect
    .poll(
      () =>
        page.evaluate(
          ({ id, x, y }) => {
            const state = window.__vttE2E?.stores.token?.getState() as
              { tokens: Record<string, { x: number; y: number }> } | undefined;
            const seen = state?.tokens[id];
            return seen !== undefined && seen.x === x && seen.y === y;
          },
          { id: token.id, x: token.x, y: token.y },
        ),
      { timeout: 20_000, message: `${name}: klient zna figurę w miejscu z bazy` },
    )
    .toBe(true);
}

/** Menu figury Medyka → „🦾 Cyborgizacje…” → okno tego Medyka. */
export async function openClinic(actor: Actor, surgeon = DOCTOR): Promise<Locator> {
  const page = actor.page;
  await clientSeesFigure(page, surgeon);
  await page.keyboard.press('Escape');
  await centreCamera(page, centreOfFigure(surgeon));
  await page.waitForTimeout(500);
  await clickOnMap(page, centreOfFigure(surgeon), 'right');
  await expect(page.locator('.context-menu')).toBeVisible();
  await page
    .locator('.context-menu')
    .getByRole('button', { name: /Cyborgizacje…/ })
    .click();
  const window = page.getByRole('region', { name: `Cyborgizacje: ${surgeon}` });
  await expect(window).toBeVisible();
  return window;
}

export const clinicTab = (window: Locator, label: string): Locator =>
  window.getByRole('tab', { name: new RegExp(`^${label}`) });
/** Nazwa wpisu jako początek wyrażenia — „(Sigma)” i „ß” bez znaczenia specjalnego. */
export const escapeName = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const clinicItem = (window: Locator, name: string): Locator =>
  window.getByRole('option', { name: new RegExp(`^${escapeName(name)}`) });

export async function closeClinic(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: 'Zamknij cyborgizacje' });
  if (await close.isVisible().catch(() => false)) await close.click();
}

/** Kwota przycisków okna („5 000 ed”, twarda spacja jak `formatEddies`). */
export const edLabel = (amount: number): string =>
  `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ed`;

/**
 * Wybór pudełka w polu „Miejsce” okna Medyka: pasuje zarówno do czystej nazwy
 * podstawy („Prawa cyberręka”), jak i do etykiety opcji z licznikiem wolnych
 * gniazd (etap 84a/84b: „Prawa cyberręka (2/4 wolne)”, „Lewa ręka (biologiczna, 1 wolne)”),
 * bez łapania pozycji „— nie wejdzie”.
 */
export async function pickClinicSlot(window: Locator, slotLabel: string): Promise<void> {
  const select = window.getByRole('combobox', { name: 'Miejsce' });
  const base = slotLabel.endsWith(')') ? slotLabel.slice(0, -1) : slotLabel;
  const option = select.locator('option', {
    hasText: new RegExp(`^${escapeName(base)}(?:\\)|\\s*\\([^)]*\\)|,[^)]*\\))?$`),
  });
  const value = await option.first().getAttribute('value');
  if (!value) throw new Error(`E2E: no Miejsce option matching "${slotLabel}"`);
  await select.selectOption(value);
}

/**
 * „Z półki” → wpis → miejsce → „Kup i wszczep” w oknie Wróbel, kości ze skryptu
 * (Test montażu, potem UC). Czeka na nowy wiersz wpisu na karcie.
 */
export async function shelfInstall(
  actor: Actor,
  card: string,
  slug: string,
  dice: number[],
  slotLabel?: string,
): Promise<ChromeRow> {
  const entry = chromeEntry(slug);
  const before = rowsOf(cardOf(card), slug).length;
  const window = await openClinic(actor);
  await clinicTab(window, 'Z półki').click();
  await window.getByRole('searchbox', { name: 'Szukaj na półce' }).fill(entry.name);
  await clinicItem(window, entry.name).first().click();
  if (slotLabel) {
    await pickClinicSlot(window, slotLabel);
  }
  scriptDice(dice);
  await window
    .getByRole('button', { name: `Kup i wszczep — ${edLabel(entry.cost * PRICE_SCALE)}` })
    .click();
  await expect.poll(() => rowsOf(cardOf(card), slug).length, { timeout: 20_000 }).toBe(before + 1);
  expect(pendingDice(), `${entry.name}: wszystkie kości zużyte`).toBe('');
  await closeClinic(actor.page);
  return rowsOf(cardOf(card), slug).at(-1)!;
}

export interface RollCard {
  id: number;
  text: string;
  total?: number;
  title?: string;
  actor?: string;
  breakdown?: { label: string; value: number; kind?: string }[];
  outcome?: { success?: boolean; label?: string; detail?: string };
}

export const lastChatId = (): number =>
  queryOne<{ id: number | null }>('SELECT max(id) AS id FROM ChatMessage')!.id ?? 0;

/** Karty rzutu po `since` (payload karty czatu). */
export function rollCardsAfter(since: number): RollCard[] {
  return query<{ id: number; text: string; payload: string | null }>(
    "SELECT id, text, payload FROM ChatMessage WHERE id > ? AND kind = 'roll' ORDER BY id",
    since,
  ).map((row) => {
    let payload: Omit<RollCard, 'id' | 'text'> = {};
    try {
      payload = row.payload ? (JSON.parse(row.payload) as typeof payload) : {};
    } catch {
      // Karta bez JSON-u.
    }
    return { id: row.id, text: row.text, ...payload };
  });
}

/** Pierwsza karta rzutu po `since`, której tytuł zaczyna się od `title`. */
export async function rollCardAfter(since: number, title: string): Promise<RollCard> {
  let found: RollCard | undefined;
  await expect
    .poll(
      () => {
        found = rollCardsAfter(since).find((card) => (card.title ?? card.text).startsWith(title));
        return found !== undefined;
      },
      { message: `karta „${title}” po ${since}` },
    )
    .toBe(true);
  return found!;
}
