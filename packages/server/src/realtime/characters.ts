import type {
  ArmorWearPayload,
  ArmorShieldSwapPayload,
  CharacterBackupCallPayload,
  CharacterCombatAwarenessPayload,
  CharacterCreatePayload,
  CharacterDeleteBroadcast,
  CharacterFieldRepairPayload,
  CharacterGmHoldPayload,
  CharacterIdPayload,
  CharacterPlayReadyPayload,
  CharacterUpdatePayload,
  CharacterView,
  CompendiumEntry,
  CpredCharacterData,
} from '@vtt/shared';
import {
  CPRED_ACTION_BACKUP,
  cpredFieldRepairEnded,
  cpredArmorWearActionId,
  cpredArmorWearChanges,
  cpredArmorWearProblem,
  cpredSwapChromeShield,
  cpredArmorWearPatched,
  CPRED_ACTION_COMBAT_AWARENESS,
  CPRED_BACKUP_ABILITY,
  CPRED_COMBAT_AWARENESS_ABILITY,
  ROLE_GM,
  cpredBackupCall,
  cpredBackupTier,
  cpredBackupTierAt,
  cpredCombatAwarenessProblem,
  cpredAmmoPatchRaises,
  cpredDropOrphanedRolePurses,
  cpredRoleAbilityRank,
  cpredFleetRowLevel,
  cpredFleetVehicleEntry,
  cpredFleetSheetProblem,
  cpredDevelopmentChanged,
  cpredRolesProblem,
  cpredHousingAllowed,
  cpredPlayerItemPatchProblem,
  cpredSpecialtiesProblem,
  createDefaultCharacterData,
  cyberpsychosisFor,
  cpredNpcSheet,
  describeCombatAwareness,
  isContainerCard,
  mergeCharacterData,
  parseCharacterData,
  readCpredCombatAwareness,
  readCpredFleet,
  sanitizeCharacterName,
  sanitizeNpcInput,
  rollFormula,
  sanitizeTokenImageUrl,
  validateCharacterDataPatch,
  type VehicleEntry,
  cpredIsBareHandsRow,
  characterDataIsCreature,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Character, Scene } from '../generated/prisma/client.js';
import { chatFigure } from './chat-figure.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { dropAnimalBrain, syncAnimalBrain } from './animal-brain.js';
import { refuseAnimal } from './animal-guard.js';
import { requireOwnUploadUrl } from '../campaign-uploads.js';
import { applyBalance, nextRowId } from './economy.js';
import { campaignEntry } from './compendium.js';
import { applyImprovementPoints } from './advancement.js';
import { refuseInCombat } from './combat-lock.js';
import { emitToCampaignUser } from './state.js';
import {
  emitCharacterDelete,
  emitCharacterUpsert,
  toCharacterView,
  refuseAwaitingGm,
} from './character-io.js';
import { emitRuns } from './netrun-io.js';
import { prepareFleet, syncFleetVehicles, vehicleCatalog } from '../vehicles.js';
import { emitVehicleGone, reseatCharacterVehicles } from './vehicles.js';
import {
  emitTokensOfCharacter,
  moveCharacterTokensToOwner,
  removeCharacterFigures,
} from './tokens.js';
import { characterFigure, requireTurnSpend } from './combat-actions.js';
import { findCombatantForToken } from './combat.js';
import { scheduleBackup } from './backup.js';
import { recordBackupCall } from './role-records.js';
import { dropFromTeams, syncTeamMemberName } from './team.js';
import { placeApprovedCreationToken } from './creation.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { sanitizeGesture } from './chat.js';
import { createMixedRng } from './dice-rng.js';

/**
 * Character event handlers. Delivery and view mapping live in
 * `character-io.ts`; sheet changes also refresh the HP bars of every token
 * linked to the character (stage 08 — the sheet is the source of truth).
 */

function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

/**
 * „Pula punktów Szczęścia odnawia się na początku każdej sesji" (s. 74) —
 * wołane przez `startSession` (decyzja MG z 22.10.2026), zanim gracze usiądą
 * przy stole, więc ich pierwszy `state:sync` ma już pełne pule. Pojemniki nie
 * są postaciami i nie mają czego odnawiać. Zwraca liczbę odnowionych kart.
 */
export async function refreshLuckForSession(
  deps: RealtimeDeps,
  campaignId: string,
): Promise<number> {
  const registry = deps.ctx.cpred;
  const rows = await deps.ctx.prisma.character.findMany({ where: { campaignId } });
  let refreshed = 0;
  for (const row of rows) {
    const data = parseCharacterData(row.data, registry);
    if (isContainerCard(data) || data.luckCurrent >= data.stats.luck) continue;
    const saved = await deps.ctx.prisma.character.update({
      where: { id: row.id },
      data: {
        data: JSON.stringify(mergeCharacterData(data, { luckCurrent: data.stats.luck })),
      },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, registry));
    await emitTokensOfCharacter(deps, campaignId, saved);
    refreshed += 1;
  }
  return refreshed;
}

async function requireCampaignCharacter(
  prisma: PrismaClient,
  campaignId: string,
  characterId: unknown,
): Promise<Character> {
  if (typeof characterId !== 'string' || characterId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const character = await prisma.character.findUnique({ where: { id: characterId } });
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  return character;
}

/** A character owner must be a member of the campaign (players only). */
export async function requireValidOwner(
  prisma: PrismaClient,
  campaignId: string,
  ownerId: string | null | undefined,
): Promise<void> {
  if (ownerId === null || ownerId === undefined) return;
  const membership = await prisma.campaignMember.findUnique({
    where: { campaignId_userId: { campaignId, userId: ownerId } },
  });
  if (!membership) throw new RealtimeError('OWNER_NOT_FOUND');
}

export const characterCreateEvent = defineEvent<CharacterCreatePayload, CharacterView>({
  name: 'character:create',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const name = sanitizeCharacterName(payload?.name);
    if (name === null) throw new RealtimeError('INVALID_NAME');

    // GM only: the one-line blank sheet is the GM's quick NPC. A player's
    // character goes through the creator (`creation:*`), which holds the
    // rulebook's point budgets — a blank sheet would sidestep them.
    if (user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
    const ownerId = payload?.ownerId ?? null;
    await requireValidOwner(deps.ctx.prisma, campaignId, ownerId);
    const portraitUrl = sanitizeTokenImageUrl(payload?.portraitUrl ?? null);
    if (portraitUrl === undefined) throw new RealtimeError('BAD_REQUEST');
    requireOwnUploadUrl(portraitUrl, campaignId);

    // Etap 49a: okno „Nowa postać” przysyła statblok — karta powstaje z niego
    // od razu, a broń i pancerz to te same wiersze co z „Dodaj za darmo”.
    const sheet =
      payload?.npc === undefined || payload.npc === null
        ? createDefaultCharacterData()
        : await npcSheetFrom(deps, campaignId, payload.npc);

    const character = await deps.ctx.prisma.character.create({
      data: {
        campaignId,
        name,
        ownerId,
        portraitUrl,
        // Wzorzec ma sens tylko bez właściciela: kopie stawia MG.
        template: payload?.template === true && ownerId === null,
        // Zapis jak każdy inny (`mergeCharacterData`): baza trzyma tę samą kartę,
        // którą widzi stół — z Bijatyką z urzędu (47b), nie surowy szablon.
        data: JSON.stringify(mergeCharacterData(sheet, {})),
      },
    });
    const view = toCharacterView(character, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    return view;
  },
});

/** Statblok z okna „Nowa postać” → karta (etap 49a); wpisy kampanii wygrywają z plikiem. */
export async function npcSheetFrom(
  deps: RealtimeDeps,
  campaignId: string,
  raw: unknown,
): Promise<CpredCharacterData> {
  const input = sanitizeNpcInput(raw, {
    skillIds: deps.ctx.cpred.skillIds,
    roleIds: deps.ctx.cpred.roleIds,
  });
  const ids = [
    ...input.weaponIds,
    input.armorHeadId,
    input.armorBodyId,
    input.armorShieldId,
  ].filter((id): id is string => id !== null);
  const entryById = new Map<string, CompendiumEntry>();
  for (const id of ids) {
    const entry = await campaignEntry(deps, campaignId, id);
    if (entry) entryById.set(id, entry);
  }
  const built = cpredNpcSheet(
    input,
    { entryById, weaponTypeById: deps.ctx.compendium.weaponTypeById },
    nextRowId,
  );
  // Przez ten sam odczyt co każda zapisana karta — dokłada gołe ręce i ścina,
  // czego karta by nie przyjęła.
  return parseCharacterData(built, deps.ctx.cpred);
}

export const characterUpdateEvent = defineEvent<CharacterUpdatePayload, CharacterView>({
  name: 'character:update',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    // Non-owners must not learn the character exists.
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);

    const patch = payload?.patch;
    if (typeof patch !== 'object' || patch === null) throw new RealtimeError('BAD_REQUEST');

    const data: Record<string, unknown> = {};
    if ('name' in patch) {
      const name = sanitizeCharacterName(patch.name);
      if (name === null) throw new RealtimeError('INVALID_NAME');
      data.name = name;
    }
    if ('portraitUrl' in patch) {
      const portraitUrl = sanitizeTokenImageUrl(patch.portraitUrl ?? null);
      if (portraitUrl === undefined) throw new RealtimeError('BAD_REQUEST');
      if (!isGm && portraitUrl !== character.portraitUrl) throw new RealtimeError('FORBIDDEN');
      requireOwnUploadUrl(portraitUrl, campaignId);
      data.portraitUrl = portraitUrl;
    }
    if ('template' in patch) {
      if (!isGm) throw new RealtimeError('FORBIDDEN');
      if (typeof patch.template !== 'boolean') throw new RealtimeError('BAD_REQUEST');
      data.template = patch.template;
    }
    if ('ownerId' in patch) {
      if (!isGm) throw new RealtimeError('FORBIDDEN');
      if (patch.ownerId !== null && typeof patch.ownerId !== 'string') {
        throw new RealtimeError('BAD_REQUEST');
      }
      await requireValidOwner(deps.ctx.prisma, campaignId, patch.ownerId);
      data.ownerId = patch.ownerId;
      // Etap 57a: decyzja MG o właścicielu (także „NPC”) kończy czekanie na gracza.
      data.pendingOwnerName = null;
      data.pendingOwnerId = null;
      // Etap 79d2 (B6): nowy właściciel z ręki MG kończy też „Przejmij”.
      data.heldOwnerId = null;
    }
    // Stage 23b: eddies leave this path entirely. The GM's own number field is
    // still a number field, but it lands as a correction with a ledger row —
    // an audit with an unlogged back door next to it is decoration.
    let adjustBalance: number | undefined;
    let adjustPoints: number | undefined;
    let fleetCatalog: VehicleEntry[] | null = null;
    let fleetPrepared: Awaited<ReturnType<typeof prepareFleet>> | null = null;
    if ('data' in patch) {
      const result = validateCharacterDataPatch(patch.data, deps.ctx.cpred);
      if (!result.ok) throw new RealtimeError('INVALID_DATA');
      const { eddies, improvementPoints, ...sheet } = result.patch;
      // Etap 65a: wiersz Taboru dostaje kategorię tego, co wybrano (próg pojazdu
      // z s. 162, poziom ulepszenia z s. 163–165), zanim policzy się
      // `LEVEL_ABOVE_RANK` niżej — supersamochód z Moto 4 ma odpaść tu.
      if (sheet.fleet !== undefined) {
        fleetCatalog = await vehicleCatalog(deps.ctx.prisma, deps.ctx.compendium, campaignId);
        const byId = new Map(fleetCatalog.map((entry) => [entry.id, entry] as const));
        sheet.fleet = sheet.fleet.map((row) => ({
          ...row,
          level: cpredFleetRowLevel(row, (id) => byId.get(id) ?? null),
        }));
      }
      if (eddies !== undefined) {
        if (!isGm) throw new RealtimeError('FORBIDDEN');
        adjustBalance = eddies;
      }
      // Stage 29a: the PD box goes the same way and for the same reason. The
      // GM's number field stays a number field, but it lands as a correction
      // with a row of its own — an audit with an unlogged back door beside it
      // is decoration.
      if (improvementPoints !== undefined) {
        if (!isGm) throw new RealtimeError('FORBIDDEN');
        adjustPoints = improvementPoints;
      }
      // Stage 29a: and so do the two things PD buys. A player who can type
      // „Percepcja 7" pays nothing for the level, which would make all three
      // ladders of s. 411 decoration; the GM keeps both fields, because a
      // referee has to be able to fix a card. `roleId` travels with the rank
      // for the same reason: a Role swapped under a kept rank would hand out a
      // different Special Ability at the same level, for free.
      if (!isGm && (sheet.skills !== undefined || sheet.roleAbilityRank !== undefined)) {
        throw new RealtimeError('FORBIDDEN');
      }
      if (!isGm && sheet.roleId !== undefined) throw new RealtimeError('FORBIDDEN');
      // 26.09.2026 (#2, triaż MG): Cechy też. W kreatorze gracz rzuca każdą
      // raz, a przerzut daje MG (`creation:reroll`) — łata karty po „Przyjmij
      // do gry" byłaby darmowym przerzutem bez kości. MG zostaje polem, bo
      // sędzia musi móc naprawić kartę; pula `luckCurrent` idzie obok.
      if (!isGm && sheet.stats !== undefined) throw new RealtimeError('FORBIDDEN');
      // Stage 29b: and the list of previous Roles goes with it. Taking up a new
      // Role costs 60 PD and is gated on a rank (s. 143); a player who can type
      // the list makes both free. The GM keeps it — a referee has to be able to
      // undo a change of Role the table decided against.
      if (!isGm && sheet.formerRoles !== undefined) throw new RealtimeError('FORBIDDEN');
      // Stage 23c: „Reputacja zawsze zależy od czynów i działań Postaci, i
      // przydziela ją MG" (s. 193). Unlike eddies it stays on this path — there
      // is no ledger to write, only a door to close.
      if (sheet.reputationSources !== undefined && !isGm) throw new RealtimeError('FORBIDDEN');
      // Stage 30a: the Solo's allocation leaves this path entirely, the way
      // `eddies` did. Saving it can cost an Action („w trakcie walki (w ramach
      // Akcji)", s. 146), and a sheet patch has no Action to charge.
      if (sheet.combatAwareness !== undefined) throw new RealtimeError('FORBIDDEN');
      // Stage 30c: and neither does the Korpo's roster. Hiring rolls dice,
      // replacing costs 200 ed and a Loyalty Test is the GM's — three prices,
      // and a sheet patch has no way to pay any of them.
      if (sheet.team !== undefined) throw new RealtimeError('FORBIDDEN');
      // Stage 30d: nor does a struck bargain. It changes what a purchase costs,
      // and a discount reachable without the opposed roll that buys it is a
      // discount nobody rolled for — the same door `eddies` closed in 23b.
      if (sheet.haggle !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 71e: suma drugiej strony, rzut przy ladzie, raty i zamknięty targ
      // „pół teraz” — cztery pola z ceną (rzut, pieniądze, termin), więc tylko
      // silnik: `character:haggle`, `merchant:deal`, `character:debt`, zegar.
      if (
        sheet.haggleOpponent !== undefined ||
        sheet.counterHaggle !== undefined ||
        sheet.debts !== undefined ||
        sheet.halfLaterClosed !== undefined
      ) {
        throw new RealtimeError('FORBIDDEN');
      }
      // Etap 39: efekty czasowe na Cechach też. Nałożenie ma cenę — wylosować
      // 1k6, zapisać wynik i policzyć oba terminy z rundy i zegara świata —
      // a łata karty nie ma czym żadnej z nich zapłacić. Odmowa jest **dla
      // wszystkich, także dla MG**, inaczej niż przy Reputacji: MG ma na to
      // `character:stat-effect`, a lista wpisana ręką byłaby listą efektów bez
      // terminu, czyli takich, które nie zejdą nigdy.
      if (sheet.statEffects !== undefined) throw new RealtimeError('FORBIDDEN');
      // 12.09.2026: Stym z tego samego powodu — zawieszenie kar wpisane łatą nie
      // miałoby terminu, a zdejmuje je MG tym samym `character:stat-effect`.
      if (sheet.woundSuspension !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 59b: chemię (dawki, uzależnienia, limity farmaceutyków, trucizna na
      // ostrzu) z tego samego powodu — narkotyk wpisany łatą nie miałby terminu
      // ani rzutu na uzależnienie. MG ma na to `character:chems`.
      if (sheet.chems !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 71d2 (G19): stan „w kriośnie” pisze `character:cryo` i zegar —
      // wpisany łatą nie miałby terminu ani statusu „Nieprzytomny”; MG
      // rozmraża tym samym zdarzeniem. Odebraną pompę też — łata gracza
      // z `cryoPumpGranted: false` dałaby mu drugą za darmo.
      if (sheet.cryo !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 79f (G5): stan Sandevistana pisze `character:sandevistan` i zegar —
      // łata nie ma terminów ani godziny przerwy.
      if (sheet.sandevistan !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 79g2 (G2): chrom wyłączony EMP pisze trafienie Impulsem, a zdejmuje
      // zejście statusu figury — łata nie ma ani rzutu, ani terminu.
      if (sheet.empOff !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 71g1 (D2): środek za punkt Farmaceutyków wybiera się raz, przy
      // punkcie — `character:pharma-pick`; łata przestawiłaby wybory za darmo.
      if (sheet.pharmaPicks !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 71f: fani, licznik Pogłosek, rejestr publikacji i licznik wezwań
      // Wsparcia — cztery pola, które zapisuje rzut albo zegar. Łata z nimi
      // dałaby fanów bez Testu i zdjęła blokadę bez MG.
      if (
        sheet.fans !== undefined ||
        sheet.rumourWeek !== undefined ||
        sheet.publications !== undefined ||
        sheet.backupCalls !== undefined
      ) {
        throw new RealtimeError('FORBIDDEN');
      }
      if (!isGm && sheet.cryoPumpGranted !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 79d1 (B4): pamięć czipów pisze montaż i wyjęcie — łata gracza
      // z dopisanym kluczem dałaby mu czip bez Utraty Człowieczeństwa.
      if (!isGm && sheet.knownChips !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 41: co postać trzyma w rękach, zmienia wyłącznie `weapon:draw`.
      // Schowanie broni kosztuje Akcję (s. 168), a łata karty nie ma czym jej
      // zapłacić — ta sama umowa, co przy Zmyśle Walki. Odmowa jest **dla
      // wszystkich, także dla MG**: MG przestawia ręce figury tym samym
      // zdarzeniem, którym robi to gracz, więc niczego mu to nie odbiera.
      if (sheet.drawnWeaponRowIds !== undefined) throw new RealtimeError('FORBIDDEN');
      // Tryb wzroku (29.11.2026) zmienia wyłącznie `vision:mode`, które sprawdza
      // chrom i noktowizor w rękach — łata dałaby termowizję bez cyberoka.
      if (sheet.visionMode !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 46b: stan pojemnika (zamek, PT, klucz, lista prób) pisze wyłącznie
      // serwer — `container:*` i rozliczenie Testu zamka. Dla wszystkich, także
      // dla MG: jego autozapis karty skrzyni zamknąłby zamek, który gracz właśnie
      // otworzył, a MG ma na to `container:config`.
      if (sheet.container !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 83c1: stan psa (gatunek, charakter, rozkaz, Test rundy, właściciel)
      // pisze wyłącznie serwer — zakup, rozkaz, `animal:temperament` MG. Dla
      // wszystkich, jak `container`: autozapis karty MG nadpisałby rozkaz.
      if (sheet.creature !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 48b (decyzja MG z 10.10): dek i jego gniazda zmienia
      // `character:deck` — dek podpina się z Wyposażenia, Program wkłada się
      // z niego, więc plecak i gniazda muszą się zmienić jednym zapisem. Łata
      // gracza z `cyberdeck` byłaby darmowym katalogiem z 26a. MG zostaje
      // furtka sędziego na naprawę karty (jego UI też idzie przez Wyposażenie).
      if (!isGm && sheet.cyberdeck !== undefined) throw new RealtimeError('FORBIDDEN');
      // Etap 71c1 (G9): prezent Rodziny wpisuje `character:fleet-gift` — łata
      // gracza z `fleetGift: null` oddałaby mu drugą broń za darmo.
      if (!isGm && sheet.fleetGift !== undefined) throw new RealtimeError('FORBIDDEN');
      const current = parseCharacterData(character.data, deps.ctx.cpred);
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
      // Etap 48c (decyzje MG z 10.10): rzeczy z mechaniką przybywają graczowi
      // tylko z zakupu, wymiany, łupu, kreatora i od MG — łatą karty nie
      // dopisze wiersza, sztuki ani punktu OB, nie zmieni liczb broni
      // i pancerza, nie wpisze ani nie wyjmie wszczepu. Uwagi, wyrzucenie,
      // zużycie, zakładanie pancerza i miejsce na sylwetce zostają jego.
      if (!isGm) {
        const locked = cpredPlayerItemPatchProblem(current, sheet);
        if (locked) throw new RealtimeError(locked);
      }
      // 22.10.2026 (decyzja MG): pulę Szczęścia gracz ręką tylko uszczupla —
      // np. po punktach wydanych ustnie przy stole. Odnawia ją start sesji
      // (`refreshLuckForSession`) albo MG; inaczej ↻ na karcie byłoby darmowym
      // odnowieniem w środku walki.
      if (!isGm && sheet.luckCurrent !== undefined && sheet.luckCurrent > current.luckCurrent) {
        throw new RealtimeError('FORBIDDEN');
      }
      // 31.10.2026: Człowieczeństwo tak samo — gracz ręką tylko je traci.
      // Wpisanie starej liczby po montażu zerowało Utratę Człowieczeństwa
      // (s. 229); odzyskuje się je terapią (`character:cyberware`), wyjęciem
      // wszczepu albo decyzją MG.
      if (
        !isGm &&
        sheet.humanityCurrent !== undefined &&
        sheet.humanityCurrent > current.humanityCurrent
      ) {
        throw new RealtimeError('FORBIDDEN');
      }
      // Etap 46c (decyzja MG 6 z 09.10): gracz naboi ręką tylko ubywa —
      // magazynek napełnia Przeładowanie (w walce za Akcję, od 23.10 kulami
      // za darmo), a granatów przybywa z zakupu, wymiany, łupu i od MG.
      if (
        !isGm &&
        (sheet.weapons !== undefined || sheet.gear !== undefined) &&
        cpredAmmoPatchRaises(current, sheet)
      ) {
        throw new RealtimeError('AMMO_LOCKED');
      }
      // A patch that changes `roleId` — the GM's plain field since 29a — can
      // take an Ability off the sheet and leave its purse behind. Emptied here,
      // before the three checks below, because otherwise the first of them
      // refuses the very patch that changed the Role (and every patch after
      // it) with a sentence about a Specialty nobody was editing.
      const merged = cpredDropOrphanedRolePurses(
        mergeCharacterData(current, sheet),
        deps.ctx.cpred,
      );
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
      // Etap 48a (decyzja MG z 10.10): rachunek miesiąca to cena, więc gracz
      // nie wypisze się z niego sam („— nie rozliczam —” zostaje MG), a do
      // kwaterunku od Korporacji (czynsz 0 ed) potrzebuje rangi Pracy
      // Zespołowej. Zakwaterowanie, które karta już ma, zostaje — odmowa
      // dotyczy wyłącznie przeprowadzki.
      if (!isGm && sheet.lifestyle !== undefined) {
        if (sheet.lifestyle === null && current.lifestyle !== null) {
          throw new RealtimeError('FORBIDDEN');
        }
        const housing = sheet.lifestyle?.housing;
        if (
          housing !== undefined &&
          housing !== current.lifestyle?.housing &&
          !cpredHousingAllowed(housing, merged, deps.ctx.cpred)
        ) {
          throw new RealtimeError('HOUSING_LOCKED');
        }
      }
      // Etap 65a: każdy wiersz „Pojazd” z prawdziwym pojazdem, ulepszenia
      // sprawdzone na pojazdach — po wszystkich odmowach wyżej, bo tu powstają
      // wiersze `Vehicle`. Także wtedy, gdy Tabor wyczyściła zmiana Roli.
      if (
        sheet.fleet !== undefined ||
        JSON.stringify(merged.fleet) !== JSON.stringify(current.fleet)
      ) {
        fleetCatalog ??= await vehicleCatalog(deps.ctx.prisma, deps.ctx.compendium, campaignId);
        // Etap 71c1 (G38, NOM-06): nowy wybór wiersza „Pojazd” tylko z tabeli
        // s. 162 — wpisy z progiem Moto. Stary wpis zostaje, dopóki nikt go nie rusza.
        const before = new Map(current.fleet.map((row) => [row.id, row.compendiumId] as const));
        const catalogById = new Map(fleetCatalog.map((entry) => [entry.id, entry] as const));
        for (const row of readCpredFleet(merged.fleet)) {
          if (row.kind !== 'vehicle' || !row.compendiumId) continue;
          if (before.get(row.id) === row.compendiumId) continue;
          const entry = catalogById.get(row.compendiumId);
          if (entry && !cpredFleetVehicleEntry(entry)) {
            throw new RealtimeError('NOT_FLEET_VEHICLE');
          }
        }
        fleetPrepared = await prepareFleet(
          deps.ctx.prisma,
          fleetCatalog,
          campaignId,
          character.id,
          readCpredFleet(merged.fleet),
        );
        merged.fleet = fleetPrepared.rows;
      }
      data.data = JSON.stringify(merged);
    }

    let updated = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data,
    });
    if (adjustBalance !== undefined) {
      const current = parseCharacterData(updated.data, deps.ctx.cpred);
      const delta = adjustBalance - current.eddies;
      if (delta !== 0) {
        // `emit: false` — the upsert two lines down carries the new balance
        // anyway, and two upserts for one edit is how a sheet flickers.
        await applyBalance(
          deps,
          campaignId,
          updated,
          current,
          // „Korekta MG: ręczna zmiana salda" — the kind already says who, so
          // the label says what, rather than repeating the word twice.
          { kind: 'adjust', amount: delta, label: 'ręczna zmiana salda' },
          user.id,
          { merge: true, emit: false },
        );
        updated = await deps.ctx.prisma.character.findUniqueOrThrow({
          where: { id: character.id },
        });
      }
    }
    if (adjustPoints !== undefined) {
      const current = parseCharacterData(updated.data, deps.ctx.cpred);
      const delta = adjustPoints - current.improvementPoints;
      if (delta !== 0) {
        await applyImprovementPoints(
          deps,
          campaignId,
          updated,
          current,
          { kind: 'adjust', amount: delta, label: 'ręczna zmiana licznika' },
          user.id,
          { merge: true, emit: false },
        );
        updated = await deps.ctx.prisma.character.findUniqueOrThrow({
          where: { id: character.id },
        });
      }
    }
    // Figury karty idą za jej portretem (decyzja MG z 23.09) — inaczej nowy
    // portret NPC-a dostałaby dopiero figura postawiona od nowa. Tylko te,
    // które nosiły stary portret albo nie miały obrazu: grafika z biblioteki
    // żetonów to wybór MG dla tej jednej figury i zostaje.
    const portraitMoved = 'portraitUrl' in patch && updated.portraitUrl !== character.portraitUrl;
    if (portraitMoved) {
      await deps.ctx.prisma.token.updateMany({
        where: {
          characterId: character.id,
          OR: [
            { imageUrl: null },
            ...(character.portraitUrl ? [{ imageUrl: character.portraitUrl }] : []),
          ],
        },
        data: { imageUrl: updated.portraitUrl },
      });
    }
    // Etap 83f: psa przemianowuje gracz na karcie, a figury nie edytuje — bez tego
    // mapa, kolejka i rozkazy zostawały przy starym imieniu. Imię, które MG dał
    // figurze osobno, zostaje.
    if (updated.name !== character.name && characterDataIsCreature(updated.data)) {
      await deps.ctx.prisma.token.updateMany({
        where: { characterId: character.id, name: character.name },
        data: { name: updated.name },
      });
    }
    const view = toCharacterView(updated, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    // Etap 83d: nowe imię psa dochodzi do profilu jego mózgu u MG.
    if (characterDataIsCreature(updated.data)) await syncAnimalBrain(deps, updated);
    if (fleetPrepared) {
      const synced = await syncFleetVehicles(deps.ctx.prisma, character.id, fleetPrepared.rows);
      const touched = new Set([
        ...fleetPrepared.created.map((row) => row.id),
        ...fleetPrepared.rebased,
        ...synced.updated.map((row) => row.id),
      ]);
      for (const id of synced.deleted) touched.delete(id);
      await reseatCharacterVehicles(deps, campaignId, [...touched], null);
      for (const id of synced.deleted) {
        await emitVehicleGone(deps, campaignId, id, updated.ownerId);
      }
    }
    // #74: a renamed employee has to reach the Korpo's roster, which is the
    // only place their player can read the name from.
    if ('name' in patch && updated.name !== character.name && updated.ownerId === null) {
      await syncTeamMemberName(deps, campaignId, updated.id, updated.name);
    }
    if ('ownerId' in patch) await followNewOwner(deps, campaignId, character, updated);
    // HP and stats drive the bars of every token bound to this sheet.
    if ('data' in patch || 'ownerId' in patch || 'name' in patch || portraitMoved) {
      await emitTokensOfCharacter(deps, campaignId, updated);
    }
    // The run window paints this sheet's cyberdeck (stage 26c), so a Program
    // put in or taken out has to reach it — otherwise a netrunner mid-run sees
    // a rack that is one save out of date.
    if (
      'data' in patch &&
      (await deps.ctx.prisma.netRun.count({ where: { characterId: character.id } })) > 0
    ) {
      await emitRuns(deps, campaignId);
    }
    // A reassigned character vanishes from the previous owner's list.
    if (character.ownerId && character.ownerId !== updated.ownerId) {
      await emitToCampaignUser(deps.io, campaignId, character.ownerId, 'character:delete', {
        characterId: character.id,
      } satisfies CharacterDeleteBroadcast);
    }
    return view;
  },
});

export const characterDeleteEvent = defineEvent<CharacterIdPayload>({
  name: 'character:delete',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    if (user.role !== ROLE_GM) {
      if (character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
      // A card taken into play carries history the GM answers for — deleting
      // it is the GM's call, like its Stats and priced fields (#14). The ✕ in
      // the panel is the GM's alone; a player may only drop a card that still
      // waits for „Przyjmij do gry".
      if (character.playReady) throw new RealtimeError('FORBIDDEN');
    }
    // 31.10.2026 (decyzja MG): usunięta postać znika całkowicie, także
    // z mapy — figury idą przed kartą, bo potem baza je odpina (`SetNull`).
    // Samą figurę bez karty zdejmuje „Usuń” w menu figury.
    await removeCharacterFigures(deps, campaignId, character.id);
    const vehicles = await deps.ctx.prisma.vehicle.findMany({
      where: { ownerCharacterId: character.id },
      select: { id: true },
    });
    // Etap 83d: mózg psa idzie razem z kartą — zanim baza odepnie profil (`SetNull`).
    if (characterDataIsCreature(character.data)) await dropAnimalBrain(deps, character);
    await deps.ctx.prisma.character.delete({ where: { id: character.id } });
    await emitCharacterDelete(
      deps,
      campaignId,
      character.id,
      character.ownerId ?? character.heldOwnerId,
    );
    // Etap 65a: pojazdy zostają w świecie jako pojazdy MG (`SetNull`).
    await reseatCharacterVehicles(
      deps,
      campaignId,
      vehicles.map((row) => row.id),
      character.ownerId,
    );
    // Stage 30c: a Korpo's roster points at sheets by id, and JSON has nothing
    // for the database to cascade — so the row goes when the person does.
    await dropFromTeams(deps, campaignId, character.id);
  },
});

/**
 * Znacznik gotowości do gry (naprawa 3c, decyzja MG z 17.09).
 *
 * Postać wychodząca z kreatora z właścicielem czeka na MG: on widzi w zakładce
 * „Postacie", co po Roli jeszcze zostało (`cpredRoleChores` liczy to z karty),
 * i przyjmuje ją do gry przyciskiem. Do 24.09 znacznik niczego nie blokował;
 * **od decyzji MG z 24.09 blokuje**: dopóki MG nie przyjmie postaci, gracz ma
 * kartę tylko do podglądu (`refuseAwaitingGm`), a żeton z kreatora staje na
 * mapie dopiero przy przyjęciu (`placeApprovedCreationToken`).
 *
 * Zdarzenie jest osobne, a nie polem `character:update`, z tego samego powodu,
 * co `eddies` z 23b: to decyzja MG, a nie wartość, którą zapisuje autozapis
 * karty. Cofnięcie idzie tą samą drogą — MG bywa szybszy niż gracz.
 */
export const characterPlayReadyEvent = defineEvent<CharacterPlayReadyPayload, CharacterView>({
  name: 'character:play-ready',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    if (typeof payload?.ready !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    if (character.playReady === payload.ready) {
      return toCharacterView(character, deps.ctx.cpred);
    }
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { playReady: payload.ready },
    });
    if (payload.ready) await placeApprovedCreationToken(deps, campaignId, saved);
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    return view;
  },
});

/**
 * Figury i pojazdy karty idą za jej nowym właścicielem — wspólne dla zmiany
 * właściciela z ręki MG (`character:update`) i dla „Przejmij / Oddaj” (B6).
 */
async function followNewOwner(
  deps: RealtimeDeps,
  campaignId: string,
  before: Character,
  after: Character,
): Promise<void> {
  if (after.ownerId !== before.ownerId) {
    // Etap 65a: pojazdy karty idą za nią do nowego gracza.
    const vehicles = await deps.ctx.prisma.vehicle.findMany({
      where: { ownerCharacterId: before.id },
      select: { id: true },
    });
    await reseatCharacterVehicles(
      deps,
      campaignId,
      vehicles.map((row) => row.id),
      before.ownerId,
    );
  }
  await moveCharacterTokensToOwner(deps, campaignId, before.id, before.ownerId, after.ownerId);
}

/**
 * „Przejmij” / „Oddaj” (etap 79d2, B6 — decyzje MG z 04.12): przy ostrej
 * cyberpsychozie (Człowieczeństwo poniżej zera, s. 232) „MG przejmuje kontrolę
 * nad Postacią”. Przejęcie to zmiana właściciela na MG — karta i figury stają
 * się jego jak NPC-a, więc każde sprawdzenie właściciela w serwerze odmawia
 * graczowi samo — z zapamiętanym graczem (`heldOwnerId`), który dalej dostaje
 * kartę do wglądu i patrzy oczami figury (`fetchVisionTokens`). „Oddaj”
 * przepisuje postać z powrotem; powrót Człowieczeństwa nad zero niczego sam
 * nie oddaje — MG dostaje tylko przypomnienie w panelu decyzji.
 */
export const characterGmHoldEvent = defineEvent<CharacterGmHoldPayload, CharacterView>({
  name: 'character:gm-hold',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    if (typeof payload?.hold !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    let data: { ownerId: string | null; heldOwnerId: string | null };
    if (payload.hold) {
      if (character.ownerId === null) throw new RealtimeError('HOLD_NOT_PLAYER');
      const sheet = parseCharacterData(character.data, deps.ctx.cpred);
      // Decyzja MG z 05.12: „Przejmij” tylko przy ostrej cyberpsychozie.
      if (cyberpsychosisFor(sheet.humanityCurrent).level !== 'severe') {
        throw new RealtimeError('HOLD_NOT_PSYCHOTIC');
      }
      data = { ownerId: null, heldOwnerId: character.ownerId };
    } else {
      if (character.heldOwnerId === null) throw new RealtimeError('HOLD_NOT_HELD');
      await requireValidOwner(deps.ctx.prisma, campaignId, character.heldOwnerId);
      data = { ownerId: character.heldOwnerId, heldOwnerId: null };
    }
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data,
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    await followNewOwner(deps, campaignId, character, saved);
    await emitTokensOfCharacter(deps, campaignId, saved);
    if (characterDataIsCreature(saved.data)) await syncAnimalBrain(deps, saved);
    return view;
  },
});

/**
 * Rearranging a Solo's Zmysł Walki (stage 30a).
 *
 * „Poza walką, gdy rozpoczyna się walka albo w trakcie walki (w ramach Akcji)
 * Solo może rozdzielić punkty Zmysłu Walki pomiędzy różne zdolności bojowe"
 * (s. 146). Three moments, one of them priced — so the price is charged where
 * the tracker can see it, against the figure that is actually in the fight.
 *
 * A sheet standing on no scene, or on a scene with no combat running, pays
 * nothing: `requireTurnSpend` passes such a token straight through, which is
 * exactly „poza walką".
 */
export const characterCombatAwarenessEvent = defineEvent<
  CharacterCombatAwarenessPayload,
  CharacterView
>({
  name: 'character:combat-awareness',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);

    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const rank = cpredRoleAbilityRank(data, deps.ctx.cpred, CPRED_COMBAT_AWARENESS_ABILITY);
    const allocation = readCpredCombatAwareness(payload?.allocation);
    // The refusal codes *are* the engine's own (`NO_ABILITY`, `BAD_STEP`,
    // `NOT_ENOUGH_POINTS`, `BAD_VALUE`), so the client translates them with the
    // same table the panel greys its buttons out from — one list of sentences,
    // not two that can disagree.
    const problem = cpredCombatAwarenessProblem(allocation, rank);
    if (problem !== null) throw new RealtimeError(problem);
    // An unchanged allocation is not a reallocation, and must not cost an
    // Action: „Jeśli Solo nie zmieni przydziału tych punktów, zakłada się
    // przydział taki, jaki był do tej pory" (s. 146). Opening the panel and
    // closing it is free.
    const unchanged =
      JSON.stringify(readCpredCombatAwareness(data.combatAwareness)) === JSON.stringify(allocation);

    // Figurę w walce znajduje serwer (#84): ładunek bez `tokenId` nie omija Akcji.
    const figure = unchanged
      ? null
      : await characterFigure(
          deps,
          campaignId,
          character.id,
          payload?.tokenId,
          socket.data.viewedSceneId,
        );
    if (figure) {
      const { token, scene } = figure;
      await requireTurnSpend(
        deps,
        campaignId,
        scene,
        token.id,
        { kind: 'action', actionId: CPRED_ACTION_COMBAT_AWARENESS },
        user,
        CPRED_ACTION_COMBAT_AWARENESS,
        // The action log already says „Zmysł Walki"; the sentence below adds
        // what it was divided into, which is the part the table wants to read.
        { silent: false, note: describeCombatAwareness(allocation) },
      );
    }

    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(mergeCharacterData(data, { combatAwareness: allocation })) },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    // Błyskawiczna reakcja moves initiative and Precyzyjny atak moves every
    // attack, so the bar and the tracker both read a sheet that just changed.
    await emitTokensOfCharacter(deps, campaignId, saved);
    return view;
  },
});

/**
 * Koniec Prowizorki Technika (stage 30b, s. 147; od 71c0 tylko koniec).
 *
 * Łatę zakłada od etapu 71c0 Test przez kubek (`character:roll`, rodzaj
 * `fieldRepair`, #85) — to zdarzenie już jej nie robi. Zostało „Koniec
 * prowizorki”: przedmiot „wraca do stanu, w którym był”, a wiersz zapamiętuje,
 * że łata już raz puściła (`fieldRepairSpent`, #86) — „nie można go ponownie
 * tymczasowo naprawić, dopóki nie zostanie zupełnie naprawiony w zwykły
 * sposób”. Ślad schodzi sam przy pełnym OB (`cpredSettledArmorRow`).
 *
 * Od 71d1 (G12) łata puszcza też sama — z terminami rundy i zegara świata
 * (przemiatania `stat-effects.ts`); guzik zostaje na „puściło wcześniej”.
 */
export const characterFieldRepairEvent = defineEvent<CharacterFieldRepairPayload, CharacterView>({
  name: 'character:field-repair',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);
    // Łatę zakłada Test (71c0) — ścieżka bez rzutu nie istnieje.
    if (payload?.undo !== true) throw new RealtimeError('FIELD_REPAIR_NEEDS_ROLL');

    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const row = data.armor.find((entry) => entry.id === payload?.armorRowId);
    if (!row) throw new RealtimeError('UNKNOWN_ARMOR');
    if (!row.fieldRepair) throw new RealtimeError('NOT_PATCHED');
    // Ta sama funkcja, którą zegar zdejmuje łatę (71d1) — OB sprzed łaty.
    const armor = data.armor.map((entry) =>
      entry.id === row.id ? cpredFieldRepairEnded(entry) : entry,
    );

    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(mergeCharacterData(data, { armor })) },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    // The armour bar on the figure's card reads the sheet, so it has to hear.
    await emitTokensOfCharacter(deps, campaignId, saved);
    return view;
  },
});

/**
 * Założenie albo zdjęcie sztuki pancerza (zlecenie MG z 29.11.2026, `armorwear.ts`).
 *
 * Jedyna droga zmiany `equipped` — łata karty jej odmawia, bo nie ma czym
 * zapłacić Akcji. W trwającej walce (od rundy 1) każdy gest kosztuje Akcję
 * figury tej karty — także w ręku MG, który za NPC-a poza jego turą dostaje
 * pasek „Poza zasadami” — a założenie na miejsce zajęte inną sztuką jest
 * odmową. Akcja księguje się **przed** zapisem, jak przy schowaniu broni.
 * Poza walką i bez figury na scenie gest jest darmowy.
 */
export const armorWearEvent = defineEvent<ArmorWearPayload, CharacterView>({
  name: 'armor:wear',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);
    const mode = payload?.mode;
    if (mode !== 'wear' && mode !== 'remove') throw new RealtimeError('BAD_REQUEST');

    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const row = data.armor.find((entry) => entry.id === payload?.armorRowId);
    if (!row) throw new RealtimeError('UNKNOWN_ARMOR');
    // Omyłkowy gest (już założona / już zdjęta) nie jest Akcją.
    if (!cpredArmorWearChanges(row, mode)) return toCharacterView(character, deps.ctx.cpred);

    const figure = await characterFigure(
      deps,
      campaignId,
      character.id,
      undefined,
      socket.data.viewedSceneId,
    );
    const inCombat =
      figure !== null &&
      (await findCombatantForToken(deps.ctx.prisma, figure.scene.id, figure.token.id)) !== null;
    const problem = cpredArmorWearProblem(data.armor, row, mode, inCombat, data);
    if (problem) throw new RealtimeError(problem);
    if (figure && inCombat) {
      const actionId = cpredArmorWearActionId(row, mode);
      await requireTurnSpend(
        deps,
        campaignId,
        figure.scene,
        figure.token.id,
        { kind: 'action', actionId },
        user,
        actionId,
        { silent: false, note: row.name },
      );
    }

    const armor = data.armor.map((entry) =>
      entry.id === row.id
        ? mode === 'wear'
          ? { ...entry, equipped: true }
          : { ...entry, equipped: false }
        : entry,
    );
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(mergeCharacterData(data, { armor })) },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    // Pasek pancerza na karcie figury i kara do RUCH-u czytają kartę.
    await emitTokensOfCharacter(deps, campaignId, saved);
    return view;
  },
});

/**
 * Wymiana tarczy z ręki na Tarczę kuloodporną z Wyposażenia (etap 79e2, G4;
 * decyzja MG z 05.12): „tarczę montowaną w cyberręce można łatwo wymienić”
 * (s. 364) — poza walką, bez Medyka i bez kosztu. Zużyta wraca do Wyposażenia
 * jako zwykła tarcza (`cpredSwapChromeShield`).
 */
export const armorShieldSwapEvent = defineEvent<ArmorShieldSwapPayload, CharacterView>({
  name: 'armor:shield-swap',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);
    await refuseInCombat(deps.ctx.prisma, campaignId, user);
    if (typeof payload?.armorRowId !== 'string' || typeof payload.shieldRowId !== 'string') {
      throw new RealtimeError('BAD_REQUEST');
    }
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const swapped = cpredSwapChromeShield(data, payload.armorRowId, payload.shieldRowId);
    if (!swapped.ok) throw new RealtimeError(swapped.error);
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(mergeCharacterData(swapped.data, {})) },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    await emitTokensOfCharacter(deps, campaignId, saved);
    return view;
  },
});

/**
 * „Wezwanie Wsparcia" — the Lawman's radio (stage 30c, s. 158).
 *
 * Two dice and an Action, in that order and always in that order: the Action is
 * charged **whether or not anybody answers**, which is the sentence that makes
 * the rule a gamble rather than a button („Jeśli nikt nie odpowie na twoje
 * wezwanie, w kolejnej Turze możesz znów spróbować").
 *
 * The 1k10 lands on chat like every other roll that matters (stage 08), with
 * the verdict on the card: a player who has just spent their Action on a radio
 * that nobody picked up should be able to point at the die.
 */
export const characterBackupCallEvent = defineEvent<
  CharacterBackupCallPayload,
  { answered: boolean; rounds: number | null; tierId: string | null; secondGroup: boolean }
>({
  name: 'character:backup-call',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);

    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const rank = cpredRoleAbilityRank(data, deps.ctx.cpred, CPRED_BACKUP_ABILITY);
    if (rank === null) throw new RealtimeError('NO_ABILITY');
    const level = typeof payload?.level === 'number' ? Math.round(payload.level) : 0;
    const tier = cpredBackupTierAt(level);
    // „grupę Wsparcia o poziomie równym lub niższym wartości Zdolności
    // Specjalnej" — the ceiling is on *calling*, and it is checked here rather
    // than trusted from the client for the reason every ceiling in this project
    // is: the panel greys the button out, the server decides.
    if (!tier || level > rank) throw new RealtimeError('BACKUP_LEVEL_TOO_HIGH');

    // The figure standing on the map: it pays the Action and the officers turn
    // up beside it. A sheet on no scene calls for help in the fiction alone.
    // Panel karty nie zna figury — serwer szuka jej sam (#84).
    let scene: Scene | null = null;
    let callerTokenId: string | null = null;
    let callerAt: { x: number; y: number } | null = null;
    const found = await characterFigure(
      deps,
      campaignId,
      character.id,
      payload?.tokenId,
      socket.data.viewedSceneId,
    );
    if (found) {
      scene = found.scene;
      callerTokenId = found.token.id;
      callerAt = { x: found.token.x, y: found.token.y };
      // The Action first, so a refusal costs no dice. `requireTurnSpend` waves
      // through a token that is not in a running fight — exactly „poza walką".
      await requireTurnSpend(
        deps,
        campaignId,
        found.scene,
        found.token.id,
        { kind: 'action', actionId: CPRED_ACTION_BACKUP },
        user,
        CPRED_ACTION_BACKUP,
        { silent: false, note: `poziom ${level}: ${tier.name}` },
      );
    }

    const gesture = sanitizeGesture(payload?.gesture);
    const rng = createMixedRng(gesture?.entropy);
    // A flat 1k10 against the rank, and a flat 1k6 for the wait. Neither is a
    // Skill Check, so neither explodes: „wyrzucić na 1k10 tyle, ile wynosi twój
    // poziom […] lub mniej" is a number to be under, not a total to beat.
    const call = rollFormula({ terms: [{ kind: 'dice', sign: 1, count: 1, sides: 10 }] }, rng, {
      checkRule: false,
    });
    const wait = rollFormula({ terms: [{ kind: 'dice', sign: 1, count: 1, sides: 6 }] }, rng, {
      checkRule: false,
      plain: true,
    });
    const outcome = cpredBackupCall(rank, level, call.total, wait.total);
    const arriving = outcome.tierId ? cpredBackupTier(outcome.tierId) : null;

    call.title = `Wezwanie Wsparcia (poziom ${level})`;
    call.actor = character.name;
    call.outcome = {
      success: outcome.answered,
      label: outcome.answered ? 'Ktoś odpowiada' : 'Cisza w eterze',
      detail: outcome.answered
        ? `${call.total} ≤ ${rank} · ${arriving?.name ?? ''} za ${outcome.rounds} ` +
          `${roundsWord(outcome.rounds ?? 0)}${outcome.escalated ? ' · szóstka!' : ''}`
        : `${call.total} > ${rank} — spróbuj ponownie w kolejnej Turze`,
    };
    if (gesture && gesture.strength > 0) call.tossStrength = gesture.strength;
    if (gesture?.toss) call.toss = gesture.toss;

    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId: user.id,
        kind: 'roll',
        text: 'Wezwanie Wsparcia',
        payload: JSON.stringify(call),
        figure: await chatFigure(deps, { tokenId: callerTokenId, characterId: character.id }),
        ...(scene ? { sceneId: scene.id } : {}),
      },
      include: INCLUDE_CHAT_NAMES,
    });
    await deliverRollMessage(deps, campaignId, user.id, toChatMessageView(stored));

    if (!outcome.answered || !arriving) {
      return { answered: false, rounds: null, tierId: null, secondGroup: false };
    }
    // Etap 71f (G32): licznik wezwań, na które ktoś odpowiedział — dla MG.
    await recordBackupCall(deps, campaignId, character.id);
    // Nobody to arrive *to*: a sheet standing on no scene still gets its roll
    // and its chat card, and the GM places whatever the fiction needs.
    if (!scene) {
      return {
        answered: true,
        rounds: outcome.rounds,
        tierId: arriving.id,
        secondGroup: outcome.secondGroup,
      };
    }
    await scheduleBackup(deps, campaignId, scene, arriving, {
      rounds: outcome.rounds ?? 1,
      near: callerAt,
      callerTokenId,
      callerName: character.name,
      caller: { tokenId: callerTokenId, characterId: character.id },
      user,
      ...(outcome.secondGroup ? { awaitingSecond: true } : {}),
    });
    return {
      answered: true,
      rounds: outcome.rounds,
      tierId: arriving.id,
      secondGroup: outcome.secondGroup,
    };
  },
});

/** „za 1 Rundę" / „za 4 Rundy" / „za 5 Rund" — Polish counts three ways. */
function roundsWord(count: number): string {
  if (count === 1) return 'Rundę';
  const tens = count % 100;
  const ones = count % 10;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return 'Rundy';
  return 'Rund';
}
