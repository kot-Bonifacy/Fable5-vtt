import type { CpredCreature } from '../animals.js';
import type { CpredEmpOffState } from '../chromeemp.js';
import type { CpredContainer } from '../container.js';
import type { CpredCryoState } from '../cryo.js';
import { humanityMaxWith } from '../cyberware.js';
import { hpMax } from '../derived.js';
import { cpredEmptyChems, type CpredChems } from '../drugs.js';
import type { CpredLifestyle } from '../economy.js';
import type { CpredCounterHaggle, CpredDebt, CpredHaggleOpponent } from '../haggling.js';
import { createDefaultLifepath, type CpredLifepath } from '../lifepath.js';
import type { CpredPharmaceuticalId } from '../pharma.js';
import type {
  CpredCombatAwareness,
  CpredFabrication,
  CpredFleetRow,
  CpredHaggleStruck,
  CpredMedicine,
  CpredRoleRank,
  CpredTeamMember,
} from '../roleability.js';
import type { CpredFanGroup } from '../rolefans.js';
import type { CpredPublication, CpredRumourWeek } from '../rolerumours.js';
import type { CpredSandevistanState } from '../sandevistan.js';
import type { CpredStatBlock } from '../statblock.js';
import type { CpredStatEffect } from '../stateffects.js';
import { CPRED_STAT_IDS, type CpredStats } from '../stats.js';
import type { CpredWoundSuspension } from '../woundsuspension.js';
import { CPRED_SCHEMA_VERSION, ROLE_RANK_MIN } from './limits.js';
import type {
  CpredArmorRow,
  CpredCriticalInjuryRow,
  CpredCyberdeck,
  CpredCyberwareRow,
  CpredGearRow,
  CpredReputationSource,
  CpredWeaponRow,
} from './rows.js';

/**
 * Gdzie postać jest w procesie naturalnego leczenia (s. 222–223).
 *
 * Dwa pola, a nie dwa luźne wiersze karty, bo obu dotyczy ta sama reguła
 * kasowania: rana, która otwiera się na nowo, zabiera i ustabilizowanie,
 * i tydzień antybiotyku — proces zaczyna się od zera.
 */
export interface CpredRecovery {
  /**
   * „Aby rozpocząć proces naturalnego leczenia, musisz zostać ustabilizowany"
   * (s. 222). Ustawia je udane Ustabilizowanie — na **każdym** progu ran,
   * nie tylko przy Śmiertelnie Rannym, bo PT ustabilizowania podręcznik podaje
   * dla wszystkich trzech progów.
   */
  stabilized: boolean;
  /**
   * Ile dni działania Antybiotyku zostało (0–7, s. 150). Liczone w **dniach
   * odpoczynku**, nie w kalendarzu — projekt nie ma jeszcze zegara świata
   * (etap 37), a jedyny czytelnik tej liczby i tak odlicza je po jednym.
   * „Efekty kilku antybiotyków nie kumulują się": druga dawka ustawia licznik
   * z powrotem na siedem, a nie na czternaście.
   */
  antibioticDays: number;
}

/** Czy serwer rzuca za tę kartę Unik i Odskok sam (etap 63b) — brak pola to tak. */
export function cpredAutoDodge(data: Pick<CpredCharacterData, 'autoDodge'>): boolean {
  return data.autoDodge !== false;
}

export interface CpredCharacterData {
  schemaVersion: typeof CPRED_SCHEMA_VERSION;
  stats: CpredStats;
  /** Clamped to [0, hpMax(stats)] on every merge. */
  hpCurrent: number;
  /** Clamped to [0, stats.luck]. */
  luckCurrent: number;
  /**
   * Clamped to [HUMANITY_MIN, humanityMaxWith(stats, cyberware)]. Unlike every
   * other pool this one may go **below zero** — „Ostra cyberpsychoza" is a state
   * the rules name (s. 232), not an impossible number.
   */
  humanityCurrent: number;
  /**
   * The **current** Role — the one the Street sees. One of the registry's role
   * ids; null = no role picked yet.
   */
  roleId: string | null;
  roleAbilityRank: number;
  /**
   * Roles this character used to be, with the ranks their Special Abilities
   * reached (stage 29b, s. 143). `[]` on almost every sheet: multiclassing
   * starts at rank 4 of the first Role, which is a campaign or two of play.
   *
   * A former Role is not a memory — „cały czas możesz podnosić poziom
   * Zdolności Specjalnej poprzedniej Roli i korzystać z oferowanych przez nią
   * korzyści" — so `cpredRoleAbilityRank` reads this list beside `roleId`, and
   * every one of the ten stage-30 abilities goes through that one function.
   */
  formerRoles: CpredRoleRank[];
  /**
   * How a Solo has divided their Zmysł Walki points between the six combat
   * abilities of s. 146 (stage 30a). `{}` on every sheet whose Role has a
   * different Special Ability — which is nine Roles out of ten.
   *
   * Written **only** through `character:combat-awareness`, never by an
   * ordinary sheet patch: „w trakcie walki (w ramach Akcji)" is a price, and a
   * price with a back door beside it is decoration — the same reason `eddies`
   * left the patch path in 23b.
   */
  combatAwareness: CpredCombatAwareness;
  /**
   * How a Medyk has divided their Medycyna points between Chirurgia and the two
   * Technologia Medyczna Specialties (s. 149, stage 30b), and how a Technik has
   * divided Twórca between Naprawa, Ulepszanie, Wytwarzanie and Wynajdywanie
   * (s. 147). `{}` on every sheet whose Role has a different Special Ability.
   *
   * Unlike `combatAwareness` these two stay on the ordinary patch path: they
   * are chosen at level-up, and a level-up has no Action to charge. What the
   * patch cannot judge is whether the allocation fits the rank — that is
   * decided against the merged sheet, where the rank is known.
   */
  medicine: CpredMedicine;
  /**
   * Etap 71g1 (D2, bramka 15.11): środki, które Medyk wybrał za kolejne punkty
   * Farmaceutyków, w kolejności wyboru (`cpredPharmaAccess`). Karta sprzed
   * wyboru dostaje przy odczycie środki z kolejności tabeli — tyle, ile ma
   * punktów (`parseCharacterData`) — i dopiero następne wybiera. Pisze
   * wyłącznie `character:pharma-pick`.
   */
  pharmaPicks: CpredPharmaceuticalId[];
  fabrication: CpredFabrication;
  /**
   * The Korpo's team (s. 154, stage 30c): who HR has assigned and how loyal
   * they are. `[]` on every sheet whose Role has a different Special Ability.
   *
   * The employees themselves are ordinary `Character` rows — „Członkowie
   * zespołu zbudowani są tak samo jak Postacie Graczy" — so only an id lives
   * here. What does live here is Loyalty, because it is a property of the
   * *relationship*, not of the person: the same employee working for somebody
   * else would start again at 1k6+1.
   *
   * Written only through the `character:team-*` events, never by a sheet patch:
   * hiring rolls dice, replacing costs 200 ed, and a Loyalty test is the GM's
   * roll — three prices, and a patch has no way to pay any of them.
   */
  team: CpredTeamMember[];
  /**
   * The Nomada's Tabor Rodziny (s. 161, stage 30d): one row per level of Moto,
   * each either a vehicle the Family lends or an upgrade fitted to one of them.
   * `[]` on every sheet whose Role has a different Special Ability.
   *
   * Rows, not prose, because the rulebook counts them — „Zawsze, gdy Nomada
   * podnosi poziom […] może zrobić jedną z dwóch rzeczy" — and a count is
   * exactly what a paragraph cannot be checked against. What they are *not* is
   * a vehicle simulation: this project has no vehicles, so a row is a name, a
   * band and a line of notes.
   *
   * Ordinary patch path, like the Specialties of 30b: a level-up has no Action
   * to charge, so a separate event would be decoration.
   */
  fleet: CpredFleetRow[];
  /**
   * The Fixer's struck bargain waiting to be spent (s. 159, stage 30d), or null
   * — „w czasie jednej transakcji można dobić tylko jednego targu", so one.
   *
   * Written **only** by `character:haggle` after a won opposed roll and cleared
   * by the purchase that spends it: a discount with an unrolled door beside it
   * is not a discount. Same bargain `eddies` made in 23b.
   */
  haggle: CpredHaggleStruck | null;
  /**
   * Etap 71e (G20): suma drugiej strony targu podana przez MG (poza sklepem).
   * Pisze ją MG przez `character:haggle` (`opponent`), zużywa jeden rzut.
   */
  haggleOpponent: CpredHaggleOpponent | null;
  /**
   * Etap 71e (G20, FIX-14): wynik rzutu spornego przy ladzie handlarza —
   * blokuje drugi rzut u niego do transakcji, wygrana zdejmuje cięcie skupu
   * handlarza-Fixera. Pisze `character:haggle`, zdejmuje `merchant:deal`.
   */
  counterHaggle: CpredCounterHaggle | null;
  /**
   * Etap 71e (G23, FIX-06): raty „pół teraz, pół za miesiąc”. Pisze je
   * wyłącznie silnik (`merchant:deal`, `character:debt`, przemiatanie zegara).
   */
  debts: CpredDebt[];
  /** Etap 71e (G23): niespłacona rata zamknęła targ „pół teraz, pół za miesiąc” na zawsze. */
  halfLaterClosed: boolean;
  /**
   * Etap 71c1 (NOM-14): broń, którą Rodzina podarowała przy pierwszym
   * Stanowisku bardzo ciężkiej broni (id wpisu Kompendium). Pisze ją wyłącznie
   * `character:fleet-gift`; raz wzięta — „kolejne bronie Nomada musi zdobyć
   * samodzielnie” (s. 164).
   */
  fleetGift: string | null;
  /**
   * Etap 71d2 (G19, MED-17): kriopompa z pierwszego punktu Obsługi
   * kriosystemów już odebrana. Pisze ją wyłącznie `character:cryo` (`grant`).
   */
  cryoPumpGranted: boolean;
  /**
   * Etap 79d1 (B4, #92): czipy, za które ta postać już zapłaciła
   * Człowieczeństwem — klucze `cpredChipKey` (wpis, a Czip Umiejętności także
   * Umiejętność). Ponowne włożenie znanego czipu nie rzuca UC (s. 359, FAQ).
   * Pisze serwer przy montażu i wyjęciu; łata gracza tego pola nie zmienia.
   */
  knownChips: string[];
  /**
   * Etap 80 (MG 09.12): postacie, które nie dały rady wyciąć chromu z tego
   * ciała w terenie (Test WOLA + Koncentracja) — drugi raz nie próbują.
   * Pisze wyłącznie serwer (`fieldharvest.ts`); pole ciała NPC-a.
   */
  harvestTried?: string[];
  /**
   * Etap 71d2 (G19): ta postać leży w kriośnie — nie rzuca przeciw śmierci,
   * dopóki stan trwa (s. 353). Pisany wyłącznie przez silnik, jak
   * `woundSuspension`: `character:cryo` i przemiatanie zegara świata.
   */
  cryo: CpredCryoState | null;
  /**
   * Etap 79f (G5): Sandevistan — włączony z terminami albo zgaszony z minutą
   * gotowości (`sandevistan.ts`). Pisze wyłącznie silnik (`character:sandevistan`
   * i przemiatania zegarów); łata karty — `FORBIDDEN`.
   */
  sandevistan: CpredSandevistanState | null;
  /**
   * Etap 79g2 (G2): chrom wyłączony impulsem EMP — wylosowane wiersze
   * (`chromeemp.ts`), dopóki figura karty nosi status EMP. Pisze wyłącznie
   * serwer (trafienie Impulsem i zejście statusu); łata karty — `FORBIDDEN`.
   */
  empOff: CpredEmpOffState | null;
  /**
   * Etap 71f (G27, ROC-08, ROC-09): grupy fanów Rockera z blokadami próśb.
   * Pisze je wyłącznie silnik: udany Test „nowi fani”, nieudana prośba
   * (`character:roll`) i `character:fans` (MG dodaje, usuwa, zdejmuje blokadę).
   */
  fans: CpredFanGroup[];
  /**
   * Etap 71f (G28, MDA-04): rzuty Pogłosek MG w tygodniu kalendarza świata.
   * Pisze rzut `rumour` i przemiatanie zegara.
   */
  rumourWeek: CpredRumourWeek | null;
  /**
   * Etap 71f (G30, MDA-10): rejestr publikacji Media. Dopisuje Test
   * Rzetelności, wpis usuwa MG (`character:publication`).
   */
  publications: CpredPublication[];
  /**
   * Etap 71f (G32, STR-14): minuty zegara świata, w których ktoś odpowiedział
   * na wezwanie Wsparcia. Pisze `backup:call`.
   */
  backupCalls: number[];
  /** skillId → level 1–10; untrained skills are simply absent. */
  skills: Record<string, number>;
  /**
   * skillId → the field that level was bought in, for the skills the rulebook
   * makes you name: „Zawsze, gdy podnosisz tę Umiejętność, musisz wybrać, którą
   * specjalizację rozwijasz" (Nauka, s. 81) and the same sentence under Wiedza
   * lokalna, Gra na instrumencie and Sztuki walki.
   *
   * Free text, because the rulebook's lists („Geologia, Matematyka, Fizyka…")
   * are examples, not an enum — and a closed list is exactly what stage 25b
   * refused for the whole Lifepath chapter.
   *
   * **One field per skill, not many.** A character who knows both Karate and
   * Judo has one row here; RAW would give them two separate skills, and that is
   * a different data model (`skills` keyed by more than an id). What this map
   * fixes is the sheet that said „Nauka 4" and would not say of what.
   *
   * `language` is deliberately absent: its name has lived in `lifepath.language`
   * since 25b, next to the Culture of Origin it comes from. Read both through
   * `cpredSkillSpecialty`, never straight off this map.
   */
  skillSpecialties: Record<string, string>;
  weapons: CpredWeaponRow[];
  /**
   * Broń, którą ta postać ma **w rękach** (etap 41) — id wierszy z `weapons`.
   *
   * Trzy stany, nie dwa, i to jest cała subtelność tego pola:
   *
   *  - **brak pola** — nikt tej figury nigdy nie pytał. W rękach jest wtedy
   *    **pierwsza broń z karty** (poza Bijatyką, Sztukami walki i granatami),
   *    a pozostałe trzeba dobyć — od 29.10.2026 to reguła, nie domysł oględzin
   *    (decyzja MG; do tej pory brak pola niczego nie zabraniał),
   *  - **`[]`** — **puste ręce**, i to świadomie: ktoś schował broń albo ją upuścił,
   *  - **lista id** — ta konkretna broń. Najwyżej jedna
   *    (`CPRED_DRAWN_WEAPONS_MAX`, 29.10.2026); starsze karty z dwiema trzymają
   *    pierwszą z nich.
   *
   * Czyta się je wyłącznie przez `cpredDrawnWeapons` i `cpredWeaponInHands`,
   * nigdy wprost.
   *
   * Pisane **tylko** przez `weapon:draw`, nigdy łatą karty: schowanie broni kosztuje
   * Akcję (s. 168), a cena z furtką obok jest ozdobą — ta sama umowa, którą
   * `combatAwareness` zawarło w 30a, a `eddies` w 23b.
   */
  drawnWeaponRowIds?: string[];
  /**
   * Tryb wzroku postaci (zlecenie MG z 29.11.2026): noktowizja albo
   * termowizja; brak pola to zwykłe widzenie. Działa tylko, gdy postać ma
   * czym tak patrzeć (`cpredSheetSenses`, `nightsight.ts`). Pisane **tylko**
   * przez `vision:mode`, które sprawdza chrom i noktowizor broni w rękach —
   * łata karty z tym polem to `FORBIDDEN`. `normal` zapisuje się tylko NPC-owi
   * (etap 86): MG wyłączył mu optykę, którą na ciemnej scenie włącza sam.
   */
  visionMode?: 'normal' | 'night' | 'thermal';
  /**
   * „Unik i Odskok automatycznie” (etap 63b, decyzja MG z 28.10) — checkbox
   * w menu kubka. **Brak pola znaczy tak**: domyślnie zaznaczony, więc
   * karty sprzed etapu unikają same bez migracji. `false` — gracz rzuca Unik
   * kubkiem sam (np. żeby dorzucić Szczęście). Czytaj przez `cpredAutoDodge`.
   * Liczy się tylko na karcie gracza; bot-towarzysz unika zawsze, NPC MG nigdy.
   */
  autoDodge?: boolean;
  /**
   * Płatne leczenie u tego NPC-a (etap 66h2, s. 225) — lekarz kliniki przyjmuje
   * pacjentów: gracz przy jego figurze płaci i dostaje Ustabilizowanie
   * i Leczenie Ran Testem z tej karty (`clinic.ts`, `clinic:treat`). Brak pola
   * znaczy nie. Liczy się tylko na karcie bez właściciela; przełącza MG.
   */
  medicalService?: boolean;
  /**
   * Płatna naprawa u tego NPC-a (29.11.2026) — technik przyjmuje zlecenia:
   * gracz przy jego figurze płaci i dostaje zwykłą naprawę pancerza i aut
   * Testem z tej karty (`repairshop.ts`, `repairshop:repair`). Brak pola
   * znaczy nie. Liczy się tylko na karcie bez właściciela; przełącza MG.
   */
  repairService?: boolean;
  armor: CpredArmorRow[];
  gear: CpredGearRow[];
  cyberware: CpredCyberwareRow[];
  /** Critical Injuries suffered right now (stage 15). */
  criticalInjuries: CpredCriticalInjuryRow[];
  /**
   * Efekty czasowe siedzące na Cechach (etap 39) — Nerwosol, Lisz, Skorpion,
   * ręka MG. `[]` na każdej karcie, której nikt niczym nie potraktował.
   *
   * Pisane **wyłącznie przez silnik**: `character:stat-effect` u MG i Czarny
   * LOD po trafieniu. Wypadają z `character:update` u wszystkich — gracz, który
   * może wpisać sobie listę, zdejmuje z siebie narkotyk bez rzutu, a MG, który
   * może ją wpisać, omija losowanie 1k6 i zapis terminu. Ta sama furtka, którą
   * `eddies` zamknęło w 23b.
   */
  statEffects: CpredStatEffect[];
  /**
   * Stym na karcie (12.09.2026): godzina bez kar Poważnie Rannego, z tymi samymi
   * dwoma terminami co `statEffects`. `null` na każdej karcie bez zastrzyku.
   *
   * Pisane **wyłącznie przez silnik** — `character:use-dose` nakłada,
   * `character:stat-effect` u MG zdejmuje, przemiatania zegarów wygaszają —
   * i z tego samego powodu co `statEffects` wypada z `character:update`
   * u wszystkich: zawieszenie wpisane łatą nie miałoby terminu i nie zeszłoby
   * nigdy. Edytor bólu **nie** mieszka tutaj — działa z wiersza cyborgizacji.
   */
  woundSuspension: CpredWoundSuspension | null;
  /**
   * Chemia na karcie (etap 59b/59c): działające dawki narkotyków, alkoholu
   * i Zrywu, uzależnienia, ostatnie skuteczne dawki farmaceutyków z limitem
   * i trucizna na ostrzach. Pisane **wyłącznie przez silnik** — `character:use-dose`,
   * `character:coat-weapon`, przemiatania zegarów i `character:chems` u MG —
   * i z tego samego powodu co `statEffects` wypada z `character:update`
   * u wszystkich: narkotyk wpisany łatą nie miałby terminu ani rzutu na
   * uzależnienie. Moduł: `drugs.ts`.
   */
  chems: CpredChems;
  /**
   * Death Saves already taken since going Mortally Wounded. Each one makes the
   * next harder (+1); regaining a single HP resets the counter (RAW:
   * modifiers accumulate „dopóki nie zostaniesz ustabilizowany").
   */
  deathSaves: number;
  /**
   * Trafienia atakiem przyjęte jako Śmiertelnie Ranny — każde to +1 do Testu
   * Przeżywalności („Gdy śmiertelnie ranna postać otrzyma obrażenia z ataku …
   * otrzymuje także Ranę Krytyczną oraz modyfikator +1", s. 187). Kasuje się
   * razem z `deathSaves`, gdy postać odzyska PW (decyzja MG z 17.10.2026:
   * „do Ustabilizowania").
   */
  deathSaveHits: number;
  /** Gdzie postać jest w procesie naturalnego leczenia (s. 222–223). */
  recovery: CpredRecovery;
  /**
   * Eurodollars. From stage 23b this number is written **only by the server**:
   * a purchase, a transfer, the monthly settlement or a GM correction, each of
   * them leaving a ledger row. A player's sheet patch carrying `eddies` is
   * refused — the audit is worth nothing with a back door next to it.
   */
  eddies: number;
  /**
   * Lifestyle and Accommodation (s. 376). Null means „ta postać nie prowadzi
   * rachunków" and the monthly settlement skips it — most NPCs and every
   * mannequin on a test scene never want a rent line.
   */
  lifestyle: CpredLifestyle | null;
  /**
   * What the Street knows this character for (stage 23c). The *list* is stored
   * and the number is derived from it (`cpredReputation`), because RAW replaces
   * a Reputation only with a higher one — a separately typed value would be a
   * second home for one fact.
   *
   * Written by the GM alone: „Reputacja zawsze zależy od czynów i działań
   * Postaci, i przydziela ją MG" (s. 193). A player's sheet patch carrying it is
   * refused, the same way `eddies` is.
   */
  reputationSources: CpredReputationSource[];
  notes: string;
  /**
   * Addictions the character carries (stage 27b) — the sheet prints them right
   * under the Critical Injuries, and for the same reason: both are things done
   * to the body that the table has to keep in view.
   *
   * Prose, not a row list. „Uzależnienie od dorpha, dwa razy dziennie" has no
   * machine meaning in CP RED — no roll reads it — and a table of empty columns
   * would be a worse home for it than one line.
   */
  addictions: string;
  /**
   * How the character dresses and carries themselves („Styl" on page two).
   * Fiction the Konfrontacja and Wygląd lean on at the table, never a modifier.
   */
  style: string;
  /**
   * Spare ammunition carried outside the magazines („Amunicja" on page two),
   * e.g. „9 mm × 60, śrut × 12".
   *
   * Deliberately free text and deliberately *not* wired to `ammoCurrent`: the
   * rules track rounds in the gun (s. 344) and leave the backpack to the table,
   * so a counter here would be a second, disagreeing truth about reloading.
   */
  ammoStock: string;
  /**
   * The Lifepath (stage 25b) — page two of the printed sheet: Culture of
   * Origin and its language, style, family, friends, enemies, tragic loves,
   * life goal and the Role's own questions.
   *
   * All prose, on purpose. „Jeśli wylosujesz coś, co nie pasuje do twojej wizji
   * Postaci, odpowiednio zmień wynik" (s. 44) is the rule the whole chapter is
   * written under, so nothing here may be a closed enum the GM cannot overrule.
   * The one exception is the language, which stage 25a grants as a skill level
   * and had nowhere to name — that name lives here.
   */
  lifepath: CpredLifepath;
  /**
   * „Pseudonimy" — the header of page two (stage 27c): the other names this
   * character answers to, beside the one on page one.
   *
   * One line rather than a list, because that is what the sheet prints and
   * because nothing reads it: a ksywa on the street is fiction the table uses,
   * never a key anything is looked up by.
   */
  aliases: string;
  /**
   * „Gdy zdobywasz jakieś PD, zapisz ich liczbę na karcie postaci, w okienku
   * Punkty Doświadczenia" (s. 408) — the box, and only the box.
   *
   * The sheet keeps the running total and nothing else: what a point may be
   * spent on is a conversation between player and GM (s. 411), so an automatic
   * ledger here would be a rule the book does not have. Plain and editable, as
   * on paper; the GM awards, the player spends and writes the difference.
   */
  improvementPoints: number;
  /**
   * The cyberdeck this character is jacked into, with what sits in its slots
   * (stage 26a). Null for everyone who is not a Netrunner — which is most of
   * the table, and the reason this is one nullable field rather than three
   * empty lists on every sheet.
   *
   * „Netrunner może być podłączony tylko do jednego cyberdeku naraz" (s. 196),
   * so one deck, not a list of them. A second deck in the backpack is an
   * ordinary `gear` row until it is the one being used.
   */
  /**
   * Wydrukowany blok statystyk (etap 38a) — Wartość bojowa, zakaz uniku przed
   * pociskami i wydrukowane PW. `null` na karcie postaci, czyli prawie zawsze.
   *
   * Nosi go figura, której podręcznik podaje gotowe liczby zamiast Cech
   * i Umiejętności: funkcjonariusz Wsparcia (s. 158), Demon (s. 212),
   * wieżyczka (s. 214), ganger ostatystykowany szybkim edytorem w menu żetonu.
   * **Nie jest kategorią karty** — MG odrzucił 05.09 znacznik statysty
   * w rosterze, a nazwanemu NPC-owi wolno mieć Wartość bojową tak samo.
   *
   * Trzy pola zamiast trzech osobnych kolumn na karcie, bo to jeden fakt:
   * „tej figury nie liczy się, tylko czyta". Szczegóły w `statblock.ts`.
   */
  statBlock: CpredStatBlock | null;
  cyberdeck: CpredCyberdeck | null;
  /**
   * Pojemnik (etap 46b) — `null` na każdej karcie postaci. Karta z tym polem
   * jest skrzynią, bagażnikiem, schowkiem albo stosem: jej ekwipunek to
   * zawartość, a Cechy, PW i inicjatywa nie istnieją dla stołu
   * (`isContainerCard`). Pisze je wyłącznie serwer (`container:*`), nigdy łata
   * karty — inaczej autozapis MG zamknąłby zamek, który gracz właśnie otworzył.
   */
  container: CpredContainer | null;
  /**
   * Zwierzę (etap 83b) — `null` na każdej karcie postaci. Karta z tym polem
   * jest psem: gatunek, charakter, stały rozkaz i pamięć Testu rozkazu
   * (`animals.ts`). Normalizacja daje jej same Kły i zdejmuje pancerz, chrom,
   * Wyposażenie i dek. Pisze je wyłącznie serwer (zakup, rozkaz, przełącznik
   * charakteru MG), nigdy łata karty — jak `container`.
   */
  creature: CpredCreature | null;
}

export function createDefaultCharacterData(): CpredCharacterData {
  const stats = Object.fromEntries(CPRED_STAT_IDS.map((id) => [id, 5])) as CpredStats;
  return {
    schemaVersion: CPRED_SCHEMA_VERSION,
    stats,
    hpCurrent: hpMax(stats),
    luckCurrent: stats.luck,
    // A fresh sheet has no chrome, so the ceiling is the bare EMP × 10.
    humanityCurrent: humanityMaxWith(stats, []),
    roleId: null,
    roleAbilityRank: ROLE_RANK_MIN,
    formerRoles: [],
    combatAwareness: {},
    medicine: {},
    pharmaPicks: [],
    fabrication: {},
    team: [],
    fleet: [],
    haggle: null,
    haggleOpponent: null,
    counterHaggle: null,
    debts: [],
    halfLaterClosed: false,
    fleetGift: null,
    cryoPumpGranted: false,
    knownChips: [],
    cryo: null,
    sandevistan: null,
    empOff: null,
    fans: [],
    rumourWeek: null,
    publications: [],
    backupCalls: [],
    skills: {},
    skillSpecialties: {},
    weapons: [],
    armor: [],
    gear: [],
    cyberware: [],
    criticalInjuries: [],
    statEffects: [],
    woundSuspension: null,
    chems: cpredEmptyChems(),
    deathSaves: 0,
    deathSaveHits: 0,
    recovery: { stabilized: false, antibioticDays: 0 },
    eddies: 0,
    lifestyle: null,
    reputationSources: [],
    notes: '',
    addictions: '',
    style: '',
    ammoStock: '',
    lifepath: createDefaultLifepath(),
    aliases: '',
    improvementPoints: 0,
    statBlock: null,
    cyberdeck: null,
    container: null,
    creature: null,
  };
}
