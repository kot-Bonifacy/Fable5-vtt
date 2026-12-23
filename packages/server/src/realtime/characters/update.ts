import type {
  CharacterDeleteBroadcast,
  CharacterUpdatePayload,
  CharacterView,
  VehicleEntry,
} from '@vtt/shared';
import {
  ROLE_GM,
  characterDataIsCreature,
  cpredAmmoPatchRaises,
  cpredArmorWearPatched,
  cpredDevelopmentChanged,
  cpredDropOrphanedRolePurses,
  cpredFleetRowLevel,
  cpredFleetSheetProblem,
  cpredFleetVehicleEntry,
  cpredHousingAllowed,
  cpredIsBareHandsRow,
  cpredPlayerItemPatchProblem,
  cpredRolesProblem,
  cpredSpecialtiesProblem,
  mergeCharacterData,
  parseCharacterData,
  readCpredFleet,
  sanitizeCharacterName,
  sanitizeTokenImageUrl,
  validateCharacterDataPatch,
} from '@vtt/shared';
import { requireOwnUploadUrl } from '../../campaign-uploads.js';
import { prepareFleet, syncFleetVehicles, vehicleCatalog } from '../../vehicles.js';
import { applyImprovementPoints } from '../advancement.js';
import { syncAnimalBrain } from '../animal-brain.js';
import { refuseAnimal } from '../animal-guard.js';
import { emitCharacterUpsert, refuseAwaitingGm, toCharacterView } from '../character-io.js';
import { requireCampaignCharacter, requireValidOwner } from '../character-rows.js';
import { refuseInCombat } from '../combat-lock.js';
import { requireCampaignId } from '../combat-rows.js';
import { applyBalance } from '../economy.js';
import { emitRuns } from '../netrun-io.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { emitToCampaignUser } from '../state.js';
import { syncTeamMemberName } from '../team.js';
import { emitTokensOfCharacter } from '../tokens.js';
import { emitVehicleGone, reseatCharacterVehicles } from '../vehicles.js';
import { followNewOwner } from './owner.js';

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
