/**
 * Chrom i sprzęt, które zmieniają liczby karty (etap 59a) — czysta arytmetyka.
 *
 * Do tej sesji montaż wszczepu odejmował wyłącznie Człowieczeństwo: Przeszczep
 * splotu mięśniowo-kostnego stał na karcie jak naklejka, a Kerenzikov nie
 * przesuwał figury w kolejce. Podręcznik każe im robić swoje — „Zwiększa
 * Budowę Ciała o 2” (s. 362), „+2 do Inicjatywy”, „+2 do Odporności na
 * tortury/narkotyki” — i ten moduł jest jedynym miejscem, które to wie.
 *
 * Pięć rozstrzygnięć niesie ten moduł.
 *
 * 1. **Dane, nie gałąź w kodzie.** `CPRED_CHROME_MODS` to tabela: wiersz na
 *    rzecz, rozpoznanie po wpisie kompendium **albo po nazwie** (wiersz z
 *    katalogu i wiersz wpisany ręką mają wspólną tylko nazwę — umowa
 *    `cpredHasAirhypo` i Edytora bólu), skutek jako liczby. Nowa rzecz to nowy
 *    wiersz tabeli, nie nowy `if` w planerze rzutu.
 *
 * 2. **Wszczep jest częścią bazy, egzoszkielet nie.** Podręcznik mówi o
 *    przeszczepie i ramownicy wszczepianej „zwiększa liczbę PW użytkownika,
 *    Próg Ran oraz wartość Przeżywalności”, a o ramownicy zewnętrznej — „Punkty
 *    Wytrzymałości ani rzut obronny przeciw śmierci nie zwiększają się”.
 *    Dlatego wszczep wchodzi do Cech **przed** Człowieczeństwem i efektami
 *    i rusza pule (`cpredChromeStats`), a podłączony egzoszkielet dopiero
 *    **po** efektach i tylko do rzutów (`cpredGearStatSteps`).
 *
 * 3. **Premie do Umiejętności się nie kumulują.** Każdy opis mówi to samo:
 *    „Instalacja kilku takich wszczepów nie powoduje zwiększenia premii”,
 *    „Premia nie kumuluje się z inną tego typu”, „Premie z różnych urządzeń
 *    nie kumulują się”. Na jedną Umiejętność liczy się więc **największa**
 *    premia, a nie suma — Techskaner w ręce i Techskaner w plecaku dają +2.
 *
 * 4. **Wymagań z opisu nie egzekwujemy** (decyzja MG z 24.10.2026) — z jednym
 *    wyjątkiem od etapu 79f (G7): opcja „w parze” działa dopiero w obu oczach
 *    albo nogach (`pair`), choć wszczepić jedną sztukę wolno. „Wymaga BC
 *    6 i przeszczepu splotu” montaż i tak przechodzi przez MG albo Medyka, więc
 *    karta pokazuje tylko notkę (`cpredChromeRequirementNotes`), a liczba rośnie.
 *
 * 5. **Premie zależne od zmysłu liczy stół** (decyzja MG z 24.10.2026). Serwer
 *    nie wie, czy Test Percepcji idzie wzrokiem, czy słuchem, więc Poprawa
 *    obrazu liczy się zawsze (jej trzy Testy prawie zawsze idą wzrokiem),
 *    a Ulepszony słuch i śpiew AudioVoksa dolicza MG modyfikatorem
 *    sytuacyjnym — karta mówi o nich notką (`tableNote`). Wyjątek od etapu
 *    79h1 (G11): Percepcję skradania i ukrytych figur rzuca serwer, który wie,
 *    że to nasłuch — tam Ulepszony słuch liczy się sam (`hearingPerception`).
 *
 * Moduł nie importuje karty: `character.ts` importuje `stateffects.ts`, a ten
 * — ten plik. Wiersze są więc strukturalne, jak w `cyberware.ts`.
 */

import { JUMP_COST_M } from '../../jump.js';
import { NIGHT_SIGHT_RANGE_M, type FigureSenses } from '../../lights.js';
import { cpredWorkingCyberware, type CpredEmpOffState } from './chromeemp.js';
import { CPRED_STAT_LABELS, CPRED_STAT_MAX, type CpredStatId, type CpredStats } from './stats.js';

/** Z której listy karty rzecz jest czytana. */
export type CpredChromeCarrier = 'cyberware' | 'gear';

/**
 * Zmiana jednej Cechy. `add` dokłada (każda sztuka osobno) aż do sufitu `cap`,
 * `setTo` podnosi do podanej liczby — „Wartość BC użytkownika wzrasta do 12”.
 */
export type CpredChromeStatMod =
  { stat: CpredStatId; add: number; cap: number } | { stat: CpredStatId; setTo: number };

/** Wymaganie z opisu — tylko do notki na karcie (akapit 4 w nagłówku). */
export interface CpredChromeRequirement {
  /** Cecha **bazowa** (z kreatora), nie podniesiona chromem. */
  stat?: { stat: CpredStatId; min: number };
  /** Inne rzeczy z tej tabeli, w podanej liczbie sztuk (także ta sama rzecz). */
  mods?: readonly { id: string; count: number }[];
  /** „BC 6 i przeszczep splotu mięśniowo-kostnego” — zdanie notki. */
  text: string;
}

/** Jeden wiersz tabeli. */
export interface CpredChromeMod {
  /** Własne id, stałe — `requires.mods` i `together` wskazują nim inne wiersze. */
  id: string;
  /** Nazwa w rozbiciu rzutu i na karcie. */
  label: string;
  carriers: readonly CpredChromeCarrier[];
  /** Wpisy kompendium (`cyberware.…`, `gear.…`), które to są. */
  compendiumIds: readonly string[];
  /** Nazwy, po których rozpoznaje się wiersz wpisany ręką. */
  names: readonly string[];
  stat?: CpredChromeStatMod;
  /** Stała premia do Umiejętności (id z `skills.json`). */
  skills?: { ids: readonly string[]; value: number };
  /** Premia do rzutu na Inicjatywę. */
  initiative?: number;
  /** Premia do ataku: `aimed` — przy Celowaniu, `telescope` — ≥ 51 m pojedynczym albo Celowanie. */
  attack?: { when: 'aimed' | 'telescope'; value: number };
  /**
   * Zeruje ujemne kary `obscurement` ataku — ciemność, półmrok, dym (29.11.2026):
   * „Zmniejsza do zera modyfikatory ujemne za strzelanie do celu ukrytego
   * w ciemności, dymie, mgle…” (s. 360). Ta sama brama co celownik noktowizyjny.
   */
  ignoresObscurement?: true;
  /**
   * Obraz mapy (etap 75): noktowizja — teren i figury w ciemności do 20 m —
   * i termowizja — sygnatury ciepła dalej. Od etapu 85 (MG 13.12) to także
   * odpowiedź, które tryby rządka „Wzrok” daje rzecz: jedno pole, jeden tryb.
   * Kary przy ataku zeruje `ignoresObscurement`, w trybie, który rzecz daje.
   */
  nightSight?: true;
  thermalSight?: true;
  /** Czip Umiejętności — wybrana Umiejętność na tym poziomie, chyba że wyuczona jest wyższa. */
  skillChip?: number;
  /** Ile sztuk trzeba mieć, zanim skutek zadziała („co najmniej trzy tatuaże”). */
  minCount?: number;
  /** Działa tylko razem z tym drugim wierszem („chemskórę i techfryz”). */
  together?: string;
  /** Wiersz wyposażenia działa tylko podłączony (egzoszkielet) albo założony (gogle). */
  needsConnected?: boolean;
  /**
   * Etap 85: to się zakłada na oczy, a nie podłącza — karta pisze „Załóż” /
   * „Zdejmij”, a naraz nosi się jedno takie (`cpredSetGearConnected`).
   */
  worn?: 'eyes';
  requires?: CpredChromeRequirement;
  /** To, czego VTT nie liczy samo — notka „MG dolicza modyfikatorem”. */
  tableNote?: string;
  /**
   * Etap 79f (G7, decyzja MG z 04.12 — wariant a): skutek działa dopiero
   * w parze — sztuka w każdym oku (`eyes`) albo w każdej nodze (`legs`).
   * Montaż jednej sztuki jest wolny, a karta rysuje jej znaczek „bez pary”.
   */
  pair?: 'eyes' | 'legs';
  /**
   * Etap 79f (G5, PRZ-05): dopalacz prędkości — w ciele mieści się jeden rodzaj
   * (s. 359). Montaż innego rodzaju obok — odmowa.
   */
  speedware?: true;
  /** Etap 79f (G5): skutek tylko włączony (Sandevistan — `sheet.sandevistan.on`). */
  whileOn?: true;
  /** Etap 79f (G6): metry dokładane do Akcji Biegu (Rolki: 6 m). */
  runBonusM?: number;
  /** Etap 79f (G6): Skok kosztuje tyle metrów zamiast `JUMP_COST_M` (Dopalacz skoku). */
  jumpCostM?: number;
  /**
   * Etap 79h1 (G11, decyzja bramki z 04.12): premia do Percepcji „na słuch”,
   * którą dolicza Percepcja rzucana przez serwer — skradanie i ukryte figury.
   * W innym Teście serwer nie wie, którym zmysłem idzie, więc zostaje notka.
   */
  hearingPerception?: number;
  /**
   * Etap 79h1 (G12): oddycha własnym powietrzem — gaz z granatu nie działa
   * (Test pominięty), a dym nie daje kary (zasada domowa z bramki 04.12).
   */
  cleanAir?: true;
  /** Etap 79h1 (G12): hukbłysk nie zostawia Urazu oka (`eyes`) albo ucha (`ears`). */
  flashProof?: 'eyes' | 'ears';
  /** Etap 79h1 (G10): radar — zasięg w metrach, w którym pika nowy ruch niewidzianej figury. */
  radarM?: number;
}

const REPAIR_SKILLS = [
  'basic-tech',
  'cybertech',
  'land-vehicle-tech',
  'sea-vehicle-tech',
  'air-vehicle-tech',
  'electronics-security',
  'weaponstech',
] as const;

const MEDICAL_SKILLS = ['first-aid', 'paramedic'] as const;

/** Id wiersza Złączy interfejsu — egzoszkielety i Sieć (etap 79h1, G16). */
export const CPRED_INTERFACE_PLUGS = 'interface-plugs';

/** Id wiersza przeszczepu — ramownice liczą go w swoich wymaganiach. */
export const CPRED_CHROME_MUSCLE_LACE = 'muscle-bone-lace';

/**
 * Wszystko, co VTT liczy z chromu i sprzętu. Same liczby i krótkie nazwy —
 * opisów z podręcznika tu nie ma (repozytorium jest publiczne).
 */
export const CPRED_CHROME_MODS: readonly CpredChromeMod[] = [
  {
    id: CPRED_CHROME_MUSCLE_LACE,
    label: 'Przeszczep splotu mięśniowo-kostnego',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.przeszczep-splotu-miesniowokostnego'],
    names: ['Przeszczep splotu mięśniowo-kostnego'],
    stat: { stat: 'body', add: 2, cap: CPRED_STAT_MAX },
  },
  {
    id: 'linear-frame-sigma',
    label: 'Implantowana ramownica linearna ∑',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.implantowana-ramownica-linearna-sigma'],
    names: [
      'Implantowana ramownica linearna ∑ (Sigma)',
      'Implantowana ramownica linearna Sigma',
      'Implantowana ramownica linearna ∑',
    ],
    stat: { stat: 'body', setTo: 12 },
    requires: {
      stat: { stat: 'body', min: 6 },
      mods: [{ id: CPRED_CHROME_MUSCLE_LACE, count: 1 }],
      text: 'BC 6 i przeszczep splotu mięśniowo-kostnego',
    },
  },
  {
    id: 'linear-frame-beta',
    label: 'Implantowana ramownica linearna ß',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.implantowana-ramownica-linearna-beta'],
    names: [
      'Implantowana ramownica linearna ß (Beta)',
      'Implantowana ramownica linearna Beta',
      'Implantowana ramownica linearna ß',
    ],
    stat: { stat: 'body', setTo: 14 },
    requires: {
      stat: { stat: 'body', min: 8 },
      mods: [{ id: CPRED_CHROME_MUSCLE_LACE, count: 2 }],
      text: 'BC 8 i dwa przeszczepy splotu mięśniowo-kostnego',
    },
  },
  {
    id: 'exo-frame-sigma',
    label: 'Ramownica linearna ∑',
    carriers: ['gear'],
    compendiumIds: ['gear.ramownica-linearna-sigma'],
    names: ['Ramownica linearna ∑ (Sigma)', 'Ramownica linearna Sigma', 'Ramownica linearna ∑'],
    stat: { stat: 'body', setTo: 12 },
    needsConnected: true,
    requires: {
      mods: [{ id: CPRED_INTERFACE_PLUGS, count: 1 }],
      text: 'złącza interfejsu',
    },
  },
  {
    id: 'exo-frame-beta',
    label: 'Ramownica linearna ß',
    carriers: ['gear'],
    compendiumIds: ['gear.ramownica-linearna-beta'],
    names: ['Ramownica linearna ß (Beta)', 'Ramownica linearna Beta', 'Ramownica linearna ß'],
    stat: { stat: 'body', setTo: 14 },
    needsConnected: true,
    requires: {
      mods: [{ id: CPRED_INTERFACE_PLUGS, count: 2 }],
      text: 'dwa złącza interfejsu',
    },
  },
  {
    // Liczy się w wymaganiach egzoszkieletów, a od 79h1 (G16) bez nich nie ma
    // podłączenia do Sieci (`cpredJackInProblem`).
    id: CPRED_INTERFACE_PLUGS,
    label: 'Złącza interfejsu',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.zlacza-interfejsu'],
    names: ['Złącza interfejsu'],
  },
  {
    id: 'kerenzikov',
    label: 'Kerenzikov',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.kerenzikov'],
    names: ['Kerenzikov'],
    initiative: 2,
    speedware: true,
  },
  {
    // Etap 79f (G5): +3 do rzutów na Inicjatywę przez minutę po włączeniu
    // (Akcja w walce), potem godzina przerwy — stan w `sandevistan.ts`.
    id: 'sandevistan',
    label: 'Sandevistan',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.sandevistan'],
    names: ['Sandevistan'],
    initiative: 3,
    speedware: true,
    whileOn: true,
  },
  {
    // Etap 79f (G6): +6 m przy Akcji Biegu, tylko w parze nóg.
    id: 'skates',
    label: 'Rolki',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.rolki'],
    names: ['Rolki'],
    runBonusM: 6,
    pair: 'legs',
  },
  {
    // Etap 79f (G6): Skok bez kary do ruchu — tyle metrów, ile dwie kratki
    // zwykłego marszu, zamiast `JUMP_COST_M`. Tylko w parze nóg.
    id: 'jump-booster',
    label: 'Dopalacz skoku',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.dopalacz-skoku'],
    names: ['Dopalacz skoku'],
    jumpCostM: JUMP_COST_M / 2,
    pair: 'legs',
  },
  {
    id: 'targeting-scope',
    label: 'Celownik optyczny',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.celownik-optyczny'],
    names: ['Celownik optyczny'],
    attack: { when: 'aimed', value: 1 },
  },
  {
    id: 'teleoptics',
    label: 'Teleskop',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.teleskop'],
    names: ['Teleskop'],
    attack: { when: 'telescope', value: 1 },
  },
  {
    id: 'low-light-infrared-uv',
    label: 'Widzenie w ciemności/podczerwieni/UV',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.widzenie-w-ciemnosci-podczerwieni-uv'],
    names: ['Widzenie w ciemności/podczerwieni/UV', 'Widzenie w ciemności'],
    ignoresObscurement: true,
    nightSight: true,
    thermalSight: true,
    pair: 'eyes',
  },
  // Etap 85 (MG 13.12): tańsze wszczepy z jednym trybem — wpisy z `optics.ts`.
  {
    id: 'night-vision',
    label: 'Noktowizja',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.noktowizja'],
    names: ['Noktowizja'],
    ignoresObscurement: true,
    nightSight: true,
    pair: 'eyes',
  },
  {
    id: 'thermal-vision',
    label: 'Termowizja',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.termowizja'],
    names: ['Termowizja'],
    ignoresObscurement: true,
    thermalSight: true,
  },
  {
    id: 'night-goggles',
    label: 'Gogle noktowizyjne',
    carriers: ['gear'],
    compendiumIds: ['gear.gogle-noktowizyjne'],
    names: ['Gogle noktowizyjne'],
    ignoresObscurement: true,
    nightSight: true,
    needsConnected: true,
    worn: 'eyes',
  },
  {
    id: 'thermal-goggles',
    label: 'Gogle termowizyjne',
    carriers: ['gear'],
    compendiumIds: ['gear.gogle-termowizyjne'],
    names: ['Gogle termowizyjne'],
    ignoresObscurement: true,
    thermalSight: true,
    needsConnected: true,
    worn: 'eyes',
  },
  {
    id: 'skill-chip',
    label: 'Czip Umiejętności',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.czip-umiejetnosci'],
    names: ['Czip Umiejętności'],
    skillChip: 3,
  },
  {
    id: 'toxin-binders',
    label: 'Detoksykator',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.detoksykator'],
    names: ['Detoksykator'],
    skills: { ids: ['resist-torture-drugs'], value: 2 },
  },
  {
    id: 'voice-stress-analyzer',
    label: 'Analizator stresu w głosie',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.analizator-stresu-w-glosie'],
    names: ['Analizator stresu w głosie'],
    skills: { ids: ['human-perception', 'interrogation'], value: 2 },
    // Etap 79h1 (G15, decyzja MG z 05.12): wykrywacz kłamstw zostaje notką.
    tableNote:
      'Akcją włącza wykrywacz kłamstw na minutę — wtedy MG rzuca za gracza Odczytywanie emocji i Przesłuchiwanie w ukryciu',
  },
  {
    id: 'audiovox',
    label: 'AudioVox',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.audiovox'],
    names: ['AudioVox'],
    skills: { ids: ['acting'], value: 2 },
    tableNote: '+2 do Gry na instrumencie przy śpiewie — dolicza MG',
  },
  {
    id: 'image-enhancement',
    label: 'Poprawa obrazu',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.poprawa-obrazu'],
    names: ['Poprawa obrazu'],
    skills: { ids: ['perception', 'lip-reading', 'conceal-reveal-object'], value: 2 },
    pair: 'eyes',
  },
  {
    id: 'amplified-hearing',
    label: 'Ulepszony słuch',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.ulepszony-sluch'],
    names: ['Ulepszony słuch'],
    hearingPerception: 2,
    tableNote: 'w innym Teście Percepcji słuchem +2 dolicza MG',
  },
  {
    // Etap 79h1 (G12): gaz z granatu i dym (zasada domowa) — `chromeair.ts`.
    id: 'nasal-filters',
    label: 'Filtry nosowe',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.filtry-nosowe'],
    names: ['Filtry nosowe'],
    cleanAir: true,
  },
  {
    id: 'independent-air',
    label: 'Niezależny zapas powietrza',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.niezalezny-zapas-powietrza'],
    names: ['Niezależny zapas powietrza'],
    cleanAir: true,
    tableNote: 'powietrze na 30 minut (pod wodą, w próżni) — pilnuje MG',
  },
  {
    // Etap 79h1 (G12): tylko w parze oczu, jak każda opcja „w parze” (G7).
    id: 'anti-dazzle',
    label: 'Przeciwoślepiacz',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.przeciwoslepiacz'],
    names: ['Przeciwoślepiacz'],
    flashProof: 'eyes',
    pair: 'eyes',
  },
  {
    id: 'level-damper',
    label: 'Wygłuszacz',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.wygluszacz'],
    names: ['Wygłuszacz'],
    flashProof: 'ears',
  },
  {
    // Etap 79h1 (G10): pik i kierunek — `realtime/radar.ts`.
    id: 'radar-sonar',
    label: 'Radar/Sonar',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.radar-sonar'],
    names: ['Radar/Sonar', 'Radar', 'Sonar'],
    radarM: 50,
  },
  {
    // Etap 79h1 (G15): czip — sama notka dla stołu.
    id: 'chem-analyzer',
    label: 'Analizator biochemiczny',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.analizator-biochemiczny'],
    names: ['Analizator biochemiczny'],
    tableNote: 'Akcją: MG mówi, co to za substancja',
  },
  {
    id: 'olfactory-boost',
    label: 'Dopalacz zapachu',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.dopalacz-zapachu'],
    names: ['Dopalacz zapachu'],
    tableNote: 'Tropienie także węchem — MG',
  },
  {
    id: 'medscanner',
    label: 'Skaner medyczny',
    carriers: ['cyberware', 'gear'],
    compendiumIds: ['cyberware.skaner-medyczny', 'gear.skaner-medyczny'],
    names: ['Skaner medyczny'],
    skills: { ids: MEDICAL_SKILLS, value: 2 },
  },
  {
    id: 'techscanner',
    label: 'Techskaner',
    carriers: ['cyberware', 'gear'],
    compendiumIds: ['cyberware.techskaner', 'gear.techskaner'],
    names: ['Techskaner'],
    skills: { ids: REPAIR_SKILLS, value: 2 },
  },
  {
    id: 'superchrome',
    label: 'Pokrycie Superchrom',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.pokrycie-superchrom'],
    names: ['Pokrycie Superchrom'],
    skills: { ids: ['wardrobe-style'], value: 2 },
  },
  {
    id: 'light-tattoo',
    label: 'Tatuaże świetlne',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.tatuaz-swietlny'],
    names: ['Tatuaż świetlny'],
    skills: { ids: ['wardrobe-style'], value: 2 },
    minCount: 3,
  },
  {
    id: 'chemskin',
    label: 'Chemskóra i techfryz',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.chemskora'],
    names: ['Chemskóra'],
    skills: { ids: ['personal-grooming'], value: 2 },
    together: 'techhair',
  },
  {
    id: 'techhair',
    label: 'Chemskóra i techfryz',
    carriers: ['cyberware'],
    compendiumIds: ['cyberware.techfryz'],
    names: ['Techfryz'],
    skills: { ids: ['personal-grooming'], value: 2 },
    together: 'chemskin',
  },
];

/* ------------------------------------------------------------------ *
 * Rozpoznanie
 * ------------------------------------------------------------------ */

/** Wiersz cyborgizacji oczami tego modułu. */
export interface CpredChromeRow {
  /** Etap 79g2 (G2): id wiersza — stan „wyłączone EMP” wskazuje wiersze nim. */
  id?: string;
  name: string;
  compendiumId?: string;
  /** Etap 79g2: rodzina, podstawa i rodzina gniazd — podstawa gasi opcje swojego miejsca. */
  type?: string;
  foundation?: boolean;
  slotFamily?: string;
  /** Czip Umiejętności: która Umiejętność (id z `skills.json`). */
  skillId?: string;
  /** Etap 79f (G7): oko albo noga — para liczy się po stronach ciała. */
  bodySlot?: string;
}

/** Wiersz wyposażenia oczami tego modułu. */
export interface CpredChromeGearRow {
  name: string;
  compendiumId?: string;
  qty: number;
  /** Egzoszkielet podłączony do użytkownika. */
  connected?: boolean;
}

/**
 * Karta oczami tego modułu. Obie listy opcjonalne: wołający z okrojonym widokiem
 * karty (sama BC i SW do PW) nie ma chromu i dostaje Cechy bez zmian.
 */
export interface CpredChromeSheet {
  cyberware?: readonly CpredChromeRow[];
  gear?: readonly CpredChromeGearRow[];
  /** Etap 79f (G5): Sandevistan włączony — skutki `whileOn` działają. */
  sandevistan?: { on: boolean } | null;
  /** Etap 79g2 (G2): wiersze wyłączone impulsem EMP (`chromeemp.ts`) — nie działają. */
  empOff?: CpredEmpOffState | null;
}

/**
 * „Przeszczep splotu mięśniowokostnego” i „mięśniowo-kostnego” to ta sama
 * rzecz: kompendium zgubiło łącznik, podręcznik go ma. Porównujemy więc same
 * litery i cyfry, małe, bez spacji, łączników i symboli (∑ znika, ß zostaje).
 */
export function normalizeChromeName(name: string): string {
  return name.toLocaleLowerCase('pl').replace(/[^\p{L}\p{N}]+/gu, '');
}

const NORMALIZED_NAMES = new Map(
  CPRED_CHROME_MODS.map((mod) => [mod.id, new Set(mod.names.map(normalizeChromeName))]),
);

function rowIs(mod: CpredChromeMod, row: { name: string; compendiumId?: string }): boolean {
  if (row.compendiumId && mod.compendiumIds.includes(row.compendiumId)) return true;
  return NORMALIZED_NAMES.get(mod.id)!.has(normalizeChromeName(row.name));
}

/** Rzecz z tabeli, którą jest ten wiersz, albo null. */
export function cpredChromeModOf(
  row: { name: string; compendiumId?: string },
  carrier: CpredChromeCarrier,
): CpredChromeMod | null {
  return CPRED_CHROME_MODS.find((mod) => mod.carriers.includes(carrier) && rowIs(mod, row)) ?? null;
}

/**
 * Klucz czipu w pamięci karty (`knownChips`, etap 79d1, B4 — decyzja MG
 * z 04.12): wpis Kompendium, a Czip Umiejętności — wpis **i** Umiejętność,
 * bo czip z inną Umiejętnością to inny czip. `null` — to nie czip, czip bez
 * wpisu albo Czip Umiejętności, któremu jeszcze nikt nie nazwał Umiejętności
 * (taki zawsze kosztuje UC, bo nie wiadomo, co się wkłada).
 */
export function cpredChipKey(row: {
  name: string;
  compendiumId?: string;
  chip?: boolean;
  skillId?: string;
}): string | null {
  if (row.chip !== true || !row.compendiumId) return null;
  if (cpredChromeModOf(row, 'cyberware')?.skillChip) {
    return row.skillId ? `${row.compendiumId}|${row.skillId}` : null;
  }
  return row.compendiumId;
}

/** Strony ciała, na których para się liczy (etap 79f, G7). */
const PAIR_SIDES: Record<NonNullable<CpredChromeMod['pair']>, readonly [string, string]> = {
  eyes: ['eyeLeft', 'eyeRight'],
  legs: ['legLeft', 'legRight'],
};

/**
 * Czy wiersze tej rzeczy tworzą parę (etap 79f, G7). Sztuka w lewym i sztuka
 * w prawym oku / nodze — para. Wiersz bez miejsca (wpisany ręką albo sprzed
 * etapu 76a) uzupełnia brakującą stronę: dwie sztuki, z których choć jedna
 * jest bez miejsca, też są parą (decyzja MG z 05.12). Dwie sztuki w jednym
 * oku parą nie są.
 */
function pairedRows(mod: CpredChromeMod, rows: readonly CpredChromeRow[]): boolean {
  const [left, right] = PAIR_SIDES[mod.pair!];
  let lefts = 0;
  let rights = 0;
  let loose = 0;
  for (const row of rows) {
    if (!rowIs(mod, row)) continue;
    if (row.bodySlot === left) lefts += 1;
    else if (row.bodySlot === right) rights += 1;
    else loose += 1;
  }
  if (lefts > 0 && rights > 0) return true;
  return loose > 0 && lefts + rights + loose >= 2;
}

/** Ile sztuk tej rzeczy karta ma — wszczepy wierszami, sprzęt sztukami. */
function countOf(mod: CpredChromeMod, sheet: CpredChromeSheet): number {
  // Para działa jak jedna rzecz: skutek „w parze” się nie dubluje.
  if (mod.pair) return pairedRows(mod, sheet.cyberware ?? []) ? 1 : 0;
  let count = 0;
  if (mod.carriers.includes('cyberware')) {
    for (const row of sheet.cyberware ?? []) if (rowIs(mod, row)) count += 1;
  }
  if (mod.carriers.includes('gear')) {
    for (const row of sheet.gear ?? []) {
      if (row.qty <= 0 || !rowIs(mod, row)) continue;
      if (mod.needsConnected && row.connected !== true) continue;
      count += mod.needsConnected ? 1 : row.qty;
    }
  }
  return count;
}

/** Rzecz, która **działa** na tej karcie, i w ilu sztukach. */
export interface CpredActiveChrome {
  mod: CpredChromeMod;
  count: number;
}

/**
 * Wszystko z tabeli, co działa teraz: jest na karcie, w wymaganej liczbie
 * sztuk, z parą (`together`) i — dla egzoszkieletu — podłączone.
 */
export function cpredActiveChrome(input: CpredChromeSheet): CpredActiveChrome[] {
  if ((input.cyberware?.length ?? 0) === 0 && (input.gear?.length ?? 0) === 0) return [];
  // Etap 79g2 (G2): chrom wyłączony impulsem EMP nie działa — ani sam, ani w parze.
  const sheet = input.empOff ? { ...input, cyberware: cpredWorkingCyberware(input) } : input;
  const counts = new Map(CPRED_CHROME_MODS.map((mod) => [mod.id, countOf(mod, sheet)]));
  const active: CpredActiveChrome[] = [];
  for (const mod of CPRED_CHROME_MODS) {
    const count = counts.get(mod.id) ?? 0;
    if (count === 0 || count < (mod.minCount ?? 1)) continue;
    if (mod.together && (counts.get(mod.together) ?? 0) === 0) continue;
    if (mod.whileOn && sheet.sandevistan?.on !== true) continue;
    active.push({ mod, count });
  }
  return active;
}

/* ------------------------------------------------------------------ *
 * Cechy
 * ------------------------------------------------------------------ */

/** Jeden krok chromu na jednej Cesze — wiersz rozbicia i dymka na karcie. */
export interface CpredChromeStatStep {
  stat: CpredStatId;
  /** „Przeszczep splotu mięśniowo-kostnego ×2” — co pisze wiersz rozbicia. */
  label: string;
  /** O ile ten krok **naprawdę** przesunął Cechę (po suficie). */
  value: number;
}

/**
 * Kroki chromu od podanych Cech: najpierw wszystko, co dokłada (każda sztuka
 * osobno, sufit `max(cap, bazowa)` — Cechy wyższej niż sufit przeszczep nie
 * obniża), potem wszystko, co podnosi „do” (`max(obecna, setTo)`). Kolejność
 * z podręcznika: ramownica wymaga przeszczepu, więc stoi na nim, a nie pod nim.
 */
function statSteps<T extends Partial<Record<CpredStatId, number>>>(
  stats: T,
  active: readonly CpredActiveChrome[],
): { stats: T; steps: CpredChromeStatStep[] } {
  const steps: CpredChromeStatStep[] = [];
  let result = stats;
  const apply = (entry: CpredActiveChrome, next: (now: number) => number) => {
    const mod = entry.mod.stat!;
    const now = result[mod.stat];
    if (now === undefined) return;
    const after = next(now);
    if (after === now) return;
    result = { ...result, [mod.stat]: after };
    steps.push({
      stat: mod.stat,
      label: entry.count > 1 ? `${entry.mod.label} ×${entry.count}` : entry.mod.label,
      value: after - now,
    });
  };
  for (const entry of active) {
    const mod = entry.mod.stat;
    if (!mod || !('add' in mod)) continue;
    apply(entry, (now) => {
      const ceiling = Math.max(mod.cap, now);
      return Math.min(ceiling, now + mod.add * entry.count);
    });
  }
  for (const entry of active) {
    const mod = entry.mod.stat;
    if (!mod || !('setTo' in mod)) continue;
    apply(entry, (now) => Math.max(now, mod.setTo));
  }
  return { stats: result, steps };
}

function implants(sheet: CpredChromeSheet, emp = true): CpredActiveChrome[] {
  return cpredActiveChrome({
    cyberware: sheet.cyberware ?? [],
    ...(emp && sheet.empOff ? { empOff: sheet.empOff } : {}),
  }).filter((entry) => entry.mod.stat);
}

function connectedGear(sheet: CpredChromeSheet): CpredActiveChrome[] {
  return cpredActiveChrome({ gear: sheet.gear ?? [] }).filter((entry) => entry.mod.stat);
}

/**
 * Cechy **z wszczepami** — baza puli PW, Progu Ran i Przeżywalności.
 *
 * Zwraca ten sam obiekt, gdy chrom niczego nie zmienił (umowa
 * `effectiveCpredStats`: planer porównuje przez wartość).
 */
export function cpredChromeStats<T extends Partial<Record<CpredStatId, number>>>(
  stats: T,
  sheet: CpredChromeSheet,
  options: { emp?: boolean } = {},
): T {
  // Etap 79g2 (G2, FAQ): pule PW liczą chrom bez EMP — wyłączona ramownica
  // zabiera BC z rzutów i Przeżywalności, ale PW zostają (`{ emp: false }`).
  const active = implants(sheet, options.emp !== false);
  return active.length === 0 ? stats : statSteps(stats, active).stats;
}

/** Wiersze rozbicia wszczepów dla jednej Cechy, liczone od Cech bazowych. */
export function cpredChromeStatSteps(
  stats: CpredStats,
  sheet: CpredChromeSheet,
  statId?: CpredStatId,
): CpredChromeStatStep[] {
  const steps = statSteps(stats, implants(sheet)).steps;
  return statId ? steps.filter((step) => step.stat === statId) : steps;
}

/**
 * Podłączony egzoszkielet nad Cechami „jak teraz” (po efektach) — wiersze
 * i Cechy wynikowe. Nie rusza pul: patrz akapit 2 w nagłówku.
 */
export function cpredGearStatSteps(
  stats: CpredStats,
  sheet: CpredChromeSheet,
): { stats: CpredStats; steps: CpredChromeStatStep[] } {
  const active = connectedGear(sheet);
  if (active.length === 0) return { stats, steps: [] };
  const { stats: next, steps } = statSteps(stats, active);
  return {
    stats: next,
    steps: steps.map((step) => ({ ...step, label: `${step.label} (podłączona)` })),
  };
}

/** „BC +2”, „BC do 12” — skutek wiersza w kilku znakach, na kartę. */
export function describeCpredChromeMod(
  mod: CpredChromeMod,
  skillName?: (id: string) => string,
): string {
  const parts: string[] = [];
  if (mod.stat) {
    const abbr = CPRED_STAT_LABELS[mod.stat.stat].abbr;
    parts.push(
      'add' in mod.stat
        ? `${abbr} +${mod.stat.add} (do ${mod.stat.cap})`
        : `${abbr} ${mod.stat.setTo}`,
    );
  }
  if (mod.skills) {
    const names = mod.skills.ids.map((id) => skillName?.(id) ?? id).join(', ');
    parts.push(`+${mod.skills.value}: ${names}`);
  }
  if (mod.initiative) parts.push(`Inicjatywa +${mod.initiative}`);
  if (mod.attack) {
    parts.push(
      mod.attack.when === 'aimed'
        ? `+${mod.attack.value} przy Celowaniu`
        : `+${mod.attack.value} przy strzale ≥ 51 m albo Celowaniu`,
    );
  }
  // Od 29.11.2026 (MG) działają w trybie z rządka „Wzrok”, domyślnie zwykłym;
  // od etapu 85 rzecz daje jeden tryb albo oba.
  if (mod.nightSight || mod.thermalSight) {
    const night = `noktowizja do ${NIGHT_SIGHT_RANGE_M} m`;
    parts.push(
      `${[mod.nightSight ? night : null, mod.thermalSight ? 'termowizja' : null]
        .filter(Boolean)
        .join(' albo ')} (rządek „Wzrok”)`,
    );
    if (mod.ignoresObscurement) {
      parts.push(
        mod.nightSight && mod.thermalSight
          ? 'w obu trybach bez kar za ciemność i dym'
          : 'w tym trybie bez kar za ciemność i dym',
      );
    }
  }
  if (mod.skillChip) parts.push(`wybrana Umiejętność na poziomie ${mod.skillChip}`);
  if (mod.runBonusM) parts.push(`+${mod.runBonusM} m przy Biegu`);
  if (mod.jumpCostM !== undefined) parts.push(`Skok za ${mod.jumpCostM} m ruchu`);
  if (mod.whileOn) parts.push('po włączeniu (Akcja), przez minutę, potem godzina przerwy');
  if (mod.hearingPerception) {
    parts.push(`Percepcja +${mod.hearingPerception} przy skradaniu i ukrytych figurach`);
  }
  if (mod.cleanAir) parts.push('gaz z granatu nie działa, dym bez kary');
  if (mod.flashProof) {
    parts.push(mod.flashProof === 'eyes' ? 'hukbłysk bez Urazu oka' : 'hukbłysk bez Urazu ucha');
  }
  if (mod.radarM) parts.push(`pik i kierunek ruchu niewidzianej figury do ${mod.radarM} m`);
  if (mod.pair) parts.push(mod.pair === 'eyes' ? 'w parze oczu' : 'w parze nóg');
  if (mod.minCount) parts.push(`od ${mod.minCount} sztuk`);
  if (mod.tableNote) parts.push(mod.tableNote);
  return parts.join(' · ');
}

/* ------------------------------------------------------------------ *
 * Umiejętności
 * ------------------------------------------------------------------ */

/**
 * Czy ten wpis albo wiersz to Czip Umiejętności — czip, któremu trzeba nazwać
 * Umiejętność (etap 79d2, B8: wybór przed zapłatą, nie po montażu).
 */
export function cpredIsSkillChip(row: { name: string; compendiumId?: string }): boolean {
  return Boolean(cpredChromeModOf(row, 'cyberware')?.skillChip);
}

/** Poziom z czipu dla tej Umiejętności albo 0, gdy żaden czip jej nie niesie. */
export function cpredSkillChipLevel(
  sheet: { cyberware?: readonly CpredChromeRow[]; empOff?: CpredEmpOffState | null },
  skillId: string,
): number {
  let level = 0;
  // Etap 79g2 (G2): czip wyłączony EMP (albo w wyłączonym Sprzęgu) nie gra.
  for (const row of cpredWorkingCyberware(sheet)) {
    if (row.skillId !== skillId) continue;
    const mod = cpredChromeModOf(row, 'cyberware');
    if (mod?.skillChip) level = Math.max(level, mod.skillChip);
  }
  return level;
}

/**
 * Poziom Umiejętności, którym karta **gra** — wyuczony albo z czipu, większy
 * z dwóch: „chyba że już jest lepiej wyszkolony … Wtedy czip nie ma żadnego
 * efektu”. Jedyna droga do liczby poziomu w regułach; `data.skills[id]` to
 * to, co postać kupiła za PD, i tylko awans ma prawo czytać je wprost.
 */
export function cpredSkillLevel(
  sheet: {
    skills: Readonly<Record<string, number>>;
    cyberware?: readonly CpredChromeRow[];
    empOff?: CpredEmpOffState | null;
  },
  skillId: string,
): number {
  const learned = sheet.skills[skillId] ?? 0;
  const chip = cpredSkillChipLevel(sheet, skillId);
  return Math.max(learned, chip);
}

/** Premia z chromu do jednej Umiejętności — największa, z nazwą źródła. */
export function cpredChromeSkillBonus(
  sheet: CpredChromeSheet,
  skillId: string,
): { label: string; value: number } | null {
  let best: { label: string; value: number } | null = null;
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (!mod.skills || !mod.skills.ids.includes(skillId)) continue;
    if (!best || mod.skills.value > best.value)
      best = { label: mod.label, value: mod.skills.value };
  }
  return best;
}

/* ------------------------------------------------------------------ *
 * Inicjatywa i atak
 * ------------------------------------------------------------------ */

/**
 * Premia do Inicjatywy z chromu. „Naraz można zainstalować tylko jeden rodzaj
 * dopalacza prędkości” — więc największa, nie suma. Od etapu 79f drugiego
 * rodzaju nie da się wszczepić (`cpredChromeSpeedwareClash`), a „największa”
 * zostaje dla kart sprzed tej odmowy. Sandevistan liczy się tylko włączony.
 */
export function cpredChromeInitiative(
  sheet: CpredChromeSheet,
): { label: string; value: number } | null {
  let best: { label: string; value: number } | null = null;
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (!mod.initiative) continue;
    if (!best || mod.initiative > best.value) best = { label: mod.label, value: mod.initiative };
  }
  return best;
}

/** Etap 79f (G6): metry, które chrom dokłada do Akcji Biegu (Rolki w parze). */
export function cpredChromeRunBonus(
  sheet: CpredChromeSheet,
): { label: string; metres: number } | null {
  let best: { label: string; metres: number } | null = null;
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (!mod.runBonusM) continue;
    if (!best || mod.runBonusM > best.metres) best = { label: mod.label, metres: mod.runBonusM };
  }
  return best;
}

/** Etap 79f (G6): ile metrów ruchu kosztuje tej karcie Skok (Dopalacz skoku w parze). */
export function cpredChromeJumpCost(sheet: CpredChromeSheet): number {
  let cost = JUMP_COST_M;
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (mod.jumpCostM !== undefined) cost = Math.min(cost, mod.jumpCostM);
  }
  return cost;
}

/**
 * Etap 79h1 (G11): wiersz premii „na słuch” do Percepcji rzucanej przez serwer
 * (skradanie, ukryte figury) — albo nic. Kilka sztuk się nie sumuje. Wiersz
 * sytuacyjny obok Umiejętności, bo Poprawa obrazu siedzi już w bazie Percepcji
 * (wzrok), a słuch to drugi zmysł tego samego nasłuchiwania.
 */
export function cpredChromeHearingModifiers(
  sheet: CpredChromeSheet,
): { label: string; value: number; kind: 'situational' }[] {
  let best: { label: string; value: number; kind: 'situational' } | null = null;
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (!mod.hearingPerception) continue;
    if (!best || mod.hearingPerception > best.value) {
      best = { label: mod.label, value: mod.hearingPerception, kind: 'situational' };
    }
  }
  return best ? [best] : [];
}

/** Etap 79h1 (G12): czym ta karta oddycha czystym powietrzem — nazwa wszczepu albo `null`. */
export function cpredChromeCleanAir(sheet: CpredChromeSheet): string | null {
  return cpredActiveChrome(sheet).find(({ mod }) => mod.cleanAir === true)?.mod.label ?? null;
}

/** Etap 79h1 (G12): co chroni przed błyskiem (`eyes`) i hukiem (`ears`) hukbłysku. */
export function cpredChromeFlashProof(sheet: CpredChromeSheet): {
  eyes: string | null;
  ears: string | null;
} {
  const active = cpredActiveChrome(sheet);
  return {
    eyes: active.find(({ mod }) => mod.flashProof === 'eyes')?.mod.label ?? null,
    ears: active.find(({ mod }) => mod.flashProof === 'ears')?.mod.label ?? null,
  };
}

/** Etap 79h1 (G10): zasięg radaru tej karty w metrach albo `null`. */
export function cpredChromeRadar(
  sheet: CpredChromeSheet,
): { label: string; rangeM: number } | null {
  let best: { label: string; rangeM: number } | null = null;
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (!mod.radarM) continue;
    if (!best || mod.radarM > best.rangeM) best = { label: mod.label, rangeM: mod.radarM };
  }
  return best;
}

/**
 * Etap 79f (G5, PRZ-05): dopalacz prędkości **innego rodzaju**, który już
 * siedzi w ciele, gdy wszczepia się ten — albo `null`. Jeden rodzaj dopalacza
 * prędkości naraz (s. 359).
 */
export function cpredChromeSpeedwareClash(
  installed: readonly { name?: string; compendiumId?: string }[],
  entry: { name?: string; compendiumId?: string; id?: string },
): CpredChromeMod | null {
  const incoming = cpredChromeModOf(
    { name: entry.name ?? '', compendiumId: entry.compendiumId ?? entry.id },
    'cyberware',
  );
  if (!incoming?.speedware) return null;
  for (const row of installed) {
    const mod = cpredChromeModOf(
      { name: row.name ?? '', compendiumId: row.compendiumId },
      'cyberware',
    );
    if (mod?.speedware && mod.id !== incoming.id) return mod;
  }
  return null;
}

/** Co o strzale musi wiedzieć chrom w oku. */
export interface CpredChromeShot {
  metres: number;
  single: boolean;
  aimed: boolean;
  melee: boolean;
  /**
   * Nazwy chromu, który dodatek na broni wyłączył w tym strzale (`conflictsWith`
   * lunety snajperskiej: „Teleskop”). Rozpoznawane jak wiersz karty, po nazwie.
   */
  blockedBy?: readonly string[];
}

/** Odległość, od której Teleskop pomaga pojedynczemu strzałowi (ta sama co lunety). */
export const CPRED_TELESCOPE_MIN_METRES = 51;

/**
 * Wiersze ataku z chromu: Celownik optyczny przy Celowaniu, Teleskop przy
 * pojedynczym strzale na ≥ 51 m albo Celowaniu z broni dystansowej. Każdy
 * raz, ile by sztuk nie było („Instalacja kilku takich wszczepów nie powoduje
 * zwiększenia premii”).
 */
export function cpredChromeAttackModifiers(
  sheet: CpredChromeSheet,
  shot: CpredChromeShot,
): { label: string; value: number }[] {
  const rows: { label: string; value: number }[] = [];
  const blocked = (shot.blockedBy ?? []).map((name) => ({ name }));
  for (const { mod } of cpredActiveChrome(sheet)) {
    if (!mod.attack || blocked.some((row) => rowIs(mod, row))) continue;
    if (mod.attack.when === 'aimed' && shot.aimed) {
      rows.push({ label: mod.label, value: mod.attack.value });
    }
    if (mod.attack.when === 'telescope' && !shot.melee) {
      const far = shot.single && shot.metres >= CPRED_TELESCOPE_MIN_METRES;
      if (far || shot.aimed) rows.push({ label: mod.label, value: mod.attack.value });
    }
  }
  return rows;
}

/**
 * Czy chrom w oku albo gogle tej karty widzą przez ciemność i dym **w tym
 * trybie** (etap 85) — wtedy planer ataku zrzuca kary `obscurement` jak przy
 * celowniku do ciemności. Od etapu 79f (G7) chrom „w parze” tylko w parze oczu.
 */
export function cpredChromeIgnoresObscurement(
  sheet: CpredChromeSheet,
  mode: 'night' | 'thermal',
): boolean {
  return cpredActiveChrome(sheet).some(
    ({ mod }) =>
      mod.ignoresObscurement === true &&
      (mode === 'night' ? mod.nightSight === true : mod.thermalSight === true),
  );
}

/**
 * Ekwipunek po podłączeniu / odłączeniu wiersza — egzoszkieletu albo gogli
 * (etap 85). Gogle są jedne na oczach: założenie drugich zdejmuje pierwsze.
 */
export function cpredSetGearConnected<
  R extends { id: string; name: string; compendiumId?: string; connected?: boolean },
>(gear: readonly R[], rowId: string, connected: boolean): R[] {
  const target = gear.find((row) => row.id === rowId);
  const worn = target && connected ? cpredChromeModOf(target, 'gear')?.worn : undefined;
  return gear.map((row) => {
    if (row.id === rowId) {
      if (connected) return { ...row, connected: true };
    } else if (!worn || row.connected !== true || cpredChromeModOf(row, 'gear')?.worn !== worn) {
      return row;
    }
    const { connected: _off, ...rest } = row;
    return rest as R;
  });
}

/**
 * Zmysły figury z tą kartą (etap 75) — czym chrom zmienia obraz mapy. Rdzeń
 * zna tylko `FigureSenses`; most `realtime/senses.ts` woła to dla każdej karty
 * stojącej na ciemnej scenie.
 */
export function cpredChromeSenses(sheet: CpredChromeSheet): FigureSenses {
  const active = cpredActiveChrome(sheet);
  return {
    night: active.some(({ mod }) => mod.nightSight === true),
    thermal: active.some(({ mod }) => mod.thermalSight === true),
  };
}

/* ------------------------------------------------------------------ *
 * Notki na karcie
 * ------------------------------------------------------------------ */

/**
 * „Brak wymagań: BC 6 i przeszczep splotu” przy wierszu tej rzeczy — albo
 * null, gdy wymagania są spełnione albo ich nie ma. Cecha **bazowa**, bo to
 * ona mówi, czy ciało udźwignie ramownicę.
 */
export function cpredChromeRequirementNote(
  mod: CpredChromeMod,
  sheet: CpredChromeSheet & { stats: CpredStats },
): string | null {
  // Etap 79f (G7): opcja „w parze” bez drugiej sztuki nic nie daje.
  if (mod.pair && countOf(mod, sheet) === 0) {
    return mod.pair === 'eyes'
      ? 'Wymaga: tej samej opcji w drugim cyberoku — bez pary nie działa'
      : 'Wymaga: tej samej opcji w drugiej cybernodze — bez pary nie działa';
  }
  const req = mod.requires;
  if (!req) return null;
  const statShort = req.stat && sheet.stats[req.stat.stat] < req.stat.min;
  const modsShort = (req.mods ?? []).some((need) => {
    const other = CPRED_CHROME_MODS.find((entry) => entry.id === need.id);
    return !other || countOf(other, sheet) < need.count;
  });
  return statShort || modsShort ? `Wymaga: ${req.text}` : null;
}
