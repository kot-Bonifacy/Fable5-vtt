import type { CpredCharacterData, CpredRegistry } from '@vtt/shared';
import {
  cpredAmmoPatchRaises,
  cpredArmorWearPatched,
  cpredDevelopmentChanged,
  cpredFleetSheetProblem,
  cpredHousingAllowed,
  cpredIsBareHandsRow,
  cpredPlayerItemPatchProblem,
  cpredRolesProblem,
  cpredSpecialtiesProblem,
} from '@vtt/shared';
import { refuseAnimal } from '../animal-guard.js';
import { refuseInCombat } from '../combat-lock.js';
import { RealtimeError } from '../registry.js';
import type { CardUpdate } from './patch-sheet.js';

/** Łata arkusza po walidacji, bez pól księgi (`eddies`, PD). */
export type SheetPatch = Partial<Omit<CpredCharacterData, 'eddies' | 'improvementPoints'>>;
type SheetField = keyof SheetPatch;

/** Pola, które łatą zmienia tylko MG — sędzia musi móc naprawić kartę. */
const GM_FIELDS: readonly SheetField[] = [
  // Stage 29a: the two things PD buys. A player who can type „Percepcja 7"
  // pays nothing for the level, which would make all three ladders of s. 411
  // decoration. `roleId` travels with the rank for the same reason: a Role
  // swapped under a kept rank would hand out a different Special Ability at
  // the same level, for free.
  'skills',
  'roleAbilityRank',
  'roleId',
  // 26.09.2026 (#2, triaż MG): w kreatorze gracz rzuca każdą Cechę raz,
  // a przerzut daje MG (`creation:reroll`) — łata karty po „Przyjmij do gry"
  // byłaby darmowym przerzutem bez kości. Pula `luckCurrent` idzie obok.
  'stats',
  // Stage 29b: taking up a new Role costs 60 PD and is gated on a rank
  // (s. 143); a player who can type the list makes both free.
  'formerRoles',
  // Stage 23c: „Reputacja zawsze zależy od czynów i działań Postaci, i
  // przydziela ją MG" (s. 193). Unlike eddies it stays on this path — there
  // is no ledger to write, only a door to close.
  'reputationSources',
  // Etap 71d2 (G19): łata z `false` dałaby graczowi drugą pompę za darmo.
  'cryoPumpGranted',
  // Etap 79d1 (B4): pamięć czipów pisze montaż i wyjęcie — dopisany klucz
  // dałby mu czip bez Utraty Człowieczeństwa.
  'knownChips',
  // Etap 48b (decyzja MG z 10.10): dek i jego gniazda zmienia
  // `character:deck` — dek podpina się z Wyposażenia, Program wkłada się
  // z niego, więc plecak i gniazda muszą się zmienić jednym zapisem. Łata
  // gracza byłaby darmowym katalogiem z 26a.
  'cyberdeck',
  // Etap 71c1 (G9): prezent Rodziny wpisuje `character:fleet-gift` — `null`
  // oddałby graczowi drugą broń za darmo.
  'fleetGift',
];

/**
 * Pola, których łatą nie zmienia **nikt, także MG**: ich zmiana ma cenę albo
 * termin (Akcja, rzut, pieniądze, zegar), a łata karty nie ma czym zapłacić.
 * Każde ma własne zdarzenie, którego MG też używa.
 */
const EVENT_FIELDS: readonly SheetField[] = [
  // Stage 30a: podział Zmysłu Walki może kosztować Akcję (s. 146) —
  // `character:combat-awareness`.
  'combatAwareness',
  // Stage 30c: hiring rolls dice, replacing costs 200 ed and a Loyalty Test
  // is the GM's — `character:team-*`.
  'team',
  // Stage 30d: a discount reachable without the opposed roll that buys it is
  // a discount nobody rolled for. Etap 71e: suma drugiej strony, rzut przy
  // ladzie, raty i zamknięty targ „pół teraz” — `character:haggle`,
  // `merchant:deal`, `character:debt`, zegar.
  'haggle',
  'haggleOpponent',
  'counterHaggle',
  'debts',
  'halfLaterClosed',
  // Etap 39: nałożenie efektu na Cechę losuje 1k6 i liczy oba terminy —
  // lista wpisana ręką byłaby listą efektów, które nie zejdą nigdy. MG ma na
  // to `character:stat-effect`; tym samym zdejmuje Stym (12.09).
  'statEffects',
  'woundSuspension',
  // Etap 59b: dawki, uzależnienia, limity farmaceutyków, trucizna na ostrzu —
  // bez terminu i rzutu na uzależnienie. MG ma na to `character:chems`.
  'chems',
  // Etap 71d2 (G19): stan „w kriośnie” pisze `character:cryo` i zegar —
  // wpisany łatą nie miałby terminu ani statusu „Nieprzytomny”.
  'cryo',
  // Etap 79f (G5): `character:sandevistan` i zegar — terminy i godzina przerwy.
  'sandevistan',
  // Etap 79g2 (G2): chrom wyłączony EMP pisze trafienie Impulsem, a zdejmuje
  // zejście statusu figury.
  'empOff',
  // Etap 71g1 (D2): środek za punkt Farmaceutyków wybiera się raz, przy
  // punkcie — `character:pharma-pick`.
  'pharmaPicks',
  // Etap 71f: fani, licznik Pogłosek, rejestr publikacji i licznik wezwań
  // Wsparcia zapisuje rzut albo zegar. Łata dałaby fanów bez Testu i zdjęła
  // blokadę bez MG.
  'fans',
  'rumourWeek',
  'publications',
  'backupCalls',
  // Etap 41: ręce zmienia wyłącznie `weapon:draw` — schowanie broni kosztuje
  // Akcję (s. 168).
  'drawnWeaponRowIds',
  // Tryb wzroku (29.11.2026) zmienia wyłącznie `vision:mode`, które sprawdza
  // chrom i noktowizor w rękach — łata dałaby termowizję bez cyberoka.
  'visionMode',
  // Etap 46b: zamek, PT, klucz i listę prób pisze `container:*` i rozliczenie
  // Testu zamka. Autozapis karty skrzyni u MG zamknąłby zamek, który gracz
  // właśnie otworzył.
  'container',
  // Etap 83c1: stan psa (gatunek, charakter, rozkaz, Test rundy, właściciel)
  // pisze zakup, rozkaz i `animal:temperament` — autozapis karty MG
  // nadpisałby rozkaz.
  'creature',
];

/** Czyje jest pole — odmowa, zanim ktokolwiek spojrzy na dzisiejszą kartę. */
export function refuseLockedFields(sheet: SheetPatch, isGm: boolean): void {
  const locked = isGm ? EVENT_FIELDS : [...EVENT_FIELDS, ...GM_FIELDS];
  if (locked.some((field) => sheet[field] !== undefined)) throw new RealtimeError('FORBIDDEN');
}

/** Odmowy wobec dzisiejszej karty, wspólne dla gracza i MG. */
export function refuseAgainstCard(current: CpredCharacterData, sheet: SheetPatch): void {
  // Etap 83c1: psu nikt — także MG — nie dopisze broni, pancerza,
  // Wyposażenia, chromu ani deku. Normalizacja i tak by je zdjęła, ale po
  // cichu; odmowa mówi, dlaczego wiersz nie został. Puste listy przechodzą
  // (autozapis karty psa niesie je bez zmian), Kły nie jadą łatą.
  if (current.creature) {
    if (sheet.weapons?.some((row) => !cpredIsBareHandsRow(row))) {
      refuseAnimal(current, 'weapon');
    }
    if (sheet.armor && sheet.armor.length > 0) refuseAnimal(current, 'armor');
    if (sheet.gear && sheet.gear.length > 0) refuseAnimal(current, 'gear');
    if (sheet.cyberware && sheet.cyberware.length > 0) refuseAnimal(current, 'chrome');
    if (sheet.cyberdeck) refuseAnimal(current, 'net');
  }
  // 29.11.2026 (zlecenie MG): pancerz zakłada i zdejmuje wyłącznie
  // `armor:wear` — w walce to Akcja, a łata karty nie ma czym jej zapłacić.
  // Dla wszystkich, także dla MG (jego karta woła to samo zdarzenie). Nowy
  // wiersz i wyrzucenie sztuki zostają łacie.
  if (sheet.armor && cpredArmorWearPatched(current.armor, sheet.armor)) {
    throw new RealtimeError('ARMOR_WEAR_VIA_EVENT');
  }
}

/** Czego gracz nie zrobi własnej karcie ręką — MG tu nie wchodzi. */
export function refusePlayerGains(current: CpredCharacterData, sheet: SheetPatch): void {
  // Etap 48c (decyzje MG z 10.10): rzeczy z mechaniką przybywają graczowi
  // tylko z zakupu, wymiany, łupu, kreatora i od MG — łatą karty nie
  // dopisze wiersza, sztuki ani punktu OB, nie zmieni liczb broni
  // i pancerza, nie wpisze ani nie wyjmie wszczepu. Uwagi, wyrzucenie,
  // zużycie, zakładanie pancerza i miejsce na sylwetce zostają jego.
  const locked = cpredPlayerItemPatchProblem(current, sheet);
  if (locked) throw new RealtimeError(locked);
  // 22.10.2026 (decyzja MG): pulę Szczęścia gracz ręką tylko uszczupla —
  // np. po punktach wydanych ustnie przy stole. Odnawia ją start sesji
  // (`refreshLuckForSession`) albo MG; inaczej ↻ na karcie byłoby darmowym
  // odnowieniem w środku walki.
  if (sheet.luckCurrent !== undefined && sheet.luckCurrent > current.luckCurrent) {
    throw new RealtimeError('FORBIDDEN');
  }
  // 31.10.2026: Człowieczeństwo tak samo — gracz ręką tylko je traci.
  // Wpisanie starej liczby po montażu zerowało Utratę Człowieczeństwa
  // (s. 229); odzyskuje się je terapią (`character:cyberware`), wyjęciem
  // wszczepu albo decyzją MG.
  if (sheet.humanityCurrent !== undefined && sheet.humanityCurrent > current.humanityCurrent) {
    throw new RealtimeError('FORBIDDEN');
  }
  // Etap 46c (decyzja MG 6 z 09.10): gracz naboi ręką tylko ubywa —
  // magazynek napełnia Przeładowanie (w walce za Akcję, od 23.10 kulami
  // za darmo), a granatów przybywa z zakupu, wymiany, łupu i od MG.
  if (
    (sheet.weapons !== undefined || sheet.gear !== undefined) &&
    cpredAmmoPatchRaises(current, sheet)
  ) {
    throw new RealtimeError('AMMO_LOCKED');
  }
}

/** Karta taka, jaka będzie: pule, Tabor, Role i rozwój w walce. */
export async function refuseMergedCard(
  ask: CardUpdate,
  current: CpredCharacterData,
  merged: CpredCharacterData,
): Promise<void> {
  const { deps, campaignId, user } = ask;
  // Stage 30b: the two Specialty purses stay on this path (a level-up has
  // no Action to charge), but their size depends on a rank the patch
  // validator cannot see. Judged here, against the sheet as it will be —
  // so raising the rank and spending the new points in one patch works.
  const specialties = cpredSpecialtiesProblem(merged, deps.ctx.cpred);
  if (specialties !== null) throw new RealtimeError(specialties);
  // Stage 30d: the Nomada's Tabor is counted the same way and for the same
  // reason — „jedna z dwóch rzeczy" per level is a count, and a count needs
  // the rank the patch may have just changed.
  const fleet = cpredFleetSheetProblem(merged, deps.ctx.cpred);
  if (fleet !== null) throw new RealtimeError(fleet);
  // Stage 29b: „is this Role already on the sheet" cannot be answered by
  // either half of a patch that moves `roleId` and `formerRoles` at once —
  // and the same Role standing twice under two ranks would make
  // `cpredRoleAbilityRank` pick one of them for reasons nobody can see.
  const roles = cpredRolesProblem(merged, deps.ctx.cpred);
  if (roles !== null) throw new RealtimeError(roles);
  // 21.10.2026 (zlecenie MG): w walce gracz nie rozwija postaci — także
  // Specjalizacjami, Taborem i przeprowadzką, które jadą tą łatą.
  if (cpredDevelopmentChanged(current, merged)) {
    await refuseInCombat(deps.ctx.prisma, campaignId, user);
  }
}

/**
 * Etap 48a (decyzja MG z 10.10): rachunek miesiąca to cena, więc gracz
 * nie wypisze się z niego sam („— nie rozliczam —” zostaje MG), a do
 * kwaterunku od Korporacji (czynsz 0 ed) potrzebuje rangi Pracy
 * Zespołowej. Zakwaterowanie, które karta już ma, zostaje — odmowa
 * dotyczy wyłącznie przeprowadzki.
 */
export function refuseFreeHousing(
  registry: CpredRegistry,
  sheet: SheetPatch,
  current: CpredCharacterData,
  merged: CpredCharacterData,
): void {
  if (sheet.lifestyle === undefined) return;
  if (sheet.lifestyle === null && current.lifestyle !== null) {
    throw new RealtimeError('FORBIDDEN');
  }
  const housing = sheet.lifestyle?.housing;
  if (
    housing !== undefined &&
    housing !== current.lifestyle?.housing &&
    !cpredHousingAllowed(housing, merged, registry)
  ) {
    throw new RealtimeError('HOUSING_LOCKED');
  }
}
