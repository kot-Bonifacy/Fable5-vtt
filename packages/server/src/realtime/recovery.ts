/**
 * Powrót do zdrowia poza walką: dzień odpoczynku, partia dawek i zastrzyk.
 *
 * Trzy zdarzenia w jednym module, bo są jednym łańcuchem podręcznika (s. 150,
 * 222–223): Ustabilizowanie otwiera proces, dzień odpoczynku go posuwa,
 * a farmaceutyk Medyka go przyspiesza. Rozdzielenie ich po plikach rozdzieliłoby
 * też komentarze, które i tak tłumaczą jedno zdanie z dwóch stron.
 *
 * Wszystkie trzy liczą po stronie serwera z tego samego powodu co reszta
 * mechaniki: PW, eurodolce i dawki to trzy liczby, które klient miałby ochotę
 * sobie ustawić, a każda z nich ma tu swoją księgę — karta czatu, wiersz
 * ekwipunku i `LedgerEntry`.
 */

import type {
  CharacterCraftPharmaPayload,
  CharacterPharmaPickPayload,
  CharacterView,
  CharacterRestPayload,
  CharacterUseDosePayload,
  CpredGearRow,
  CpredPharmaceutical,
  RecoveryLogEntry,
  RollGesture,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_ACTION_DOSE,
  CPRED_AIRHYPO_NAME,
  CPRED_EVASION_SKILL_ID,
  CPRED_EVERYDAY_DV,
  CPRED_MELEE_REACH_M,
  CPRED_PHARMA_BATCH_COST,
  CPRED_PHARMA_BATCH_HOURS,
  cpredDosesLabel,
  CPRED_PHARMA_CRAFT_DV,
  CPRED_POISONED_STATUS_ID,
  CPRED_REST_REFUSALS,
  ROLE_GM,
  cpredApplyAntibiotic,
  cpredCanCraftPharma,
  cpredPickPharma,
  cpredUnpickPharma,
  cpredHasAirhypo,
  cpredHealRate,
  cpredDrugOfRow,
  cpredPharmaOfRow,
  cpredPharmaCraftCheck,
  cpredPharmaceutical,
  cpredRestDay,
  cpredSheetMedicine,
  cpredSheetHpMax,
  cpredSheetWoundState,
  cpredWoundSuspensionSource,
  CPRED_HOUR_S,
  mergeCharacterData,
  reachMetresBetweenTokens,
  metresForRules,
  parseCharacterData,
  passiveEvasionDv,
  planCpredRoll,
  resolveCpredAttack,
  rollFormula,
  tokenTableName,
} from '@vtt/shared';
import type { CpredCharacterData } from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { applyBalance } from './economy.js';
import { emitCharacterUpsert, toCharacterView, refuseAwaitingGm } from './character-io.js';
import {
  emitTokensById,
  emitTokensOfCharacter,
  requireCampaignToken,
  toTokenView,
} from './tokens.js';
import { toSceneView } from './scenes.js';
import { requireTurnSpend } from './combat-actions.js';
import { removeTokenStatus } from './grapple-state.js';
import {
  INCLUDE_CHAT_NAMES,
  broadcastChatMessage,
  deliverRollMessage,
  toChatMessageView,
} from './chat-io.js';
import { sanitizeGesture } from './chat.js';
import { createMixedRng } from './dice-rng.js';
import { spendCharacterLuck } from './character-rolls.js';
import { luckOf, luckRows, requireLuck } from './roll-luck.js';
import { applyWoundSuspension, effectClockForCharacter } from './stat-effects.js';
import { readTokenStatuses } from './combat.js';
import {
  applyDrugDose,
  cleanseDrugs,
  markPharmaTaken,
  pharmaLimitRefusal,
  postPrivateRecoveryCard,
} from './chems.js';
import { sheetDodgeBlock, sheetForRoll } from '../sheets.js';

/** Umiejętność ataku strzykawką — „Atak bronią białą" (s. 150). */
const MELEE_WEAPON_SKILL_ID = 'melee-weapon';

function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

/**
 * Karta, którą wolno ruszać: właściciel albo MG.
 *
 * Ta sama bramka co przy Prowizorce i wezwaniu Wsparcia. Dzień odpoczynku
 * **nie jest** zarezerwowany dla MG, choć zmienia PW: to gracz decyduje, że
 * jego postać przez dzień leży, a jedyna liczba, jaką przy tym wpisuje, to
 * zero — resztę liczy `cpredRestDay`.
 */
async function requireOwnCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  characterId: unknown,
): Promise<Character> {
  if (typeof characterId !== 'string' || characterId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const character = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  if (user.role !== ROLE_GM && character.ownerId !== user.id) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  refuseAwaitingGm(character, user);
  return character;
}

/**
 * `character:pharma-pick` (etap 71g1, D2 z bramki 15.11): Medyk wybiera środek
 * za punkt Farmaceutyków, który na wybór czeka; MG może wybór zdjąć (`remove`)
 * i punkt znów czeka. Poza walką i w walce tak samo — to decyzja przy awansie,
 * nie czynność w turze.
 */
export const characterPharmaPickEvent = defineEvent<CharacterPharmaPickPayload, CharacterView>({
  name: 'character:pharma-pick',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireOwnCharacter(deps, campaignId, user, payload?.characterId);
    if (payload?.remove === true && user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const points = cpredSheetMedicine(data, deps.ctx.cpred).pharma;
    const id = typeof payload?.pharmaId === 'string' ? payload.pharmaId : '';
    const result =
      payload?.remove === true
        ? cpredUnpickPharma(points, data.pharmaPicks, id)
        : cpredPickPharma(points, data.pharmaPicks, id);
    if (!result.ok) throw new RealtimeError(result.problem);
    const next = mergeCharacterData(data, { pharmaPicks: result.picks });
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(next) },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    return view;
  },
});

/** Karta powrotu do zdrowia na czacie — publiczna, bez bezwzględnych PW. */
export async function postRecoveryCard(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  entry: RecoveryLogEntry,
  sceneId: string | null,
  figure: ChatFigureRef,
): Promise<void> {
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'recovery',
      text: entry.title,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, figure),
      ...(sceneId ? { sceneId } : {}),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  broadcastChatMessage(deps, campaignId, toChatMessageView(stored));
}

/**
 * „Po każdym pełnym dniu odpoczynku…" (s. 222) — jeden dzień, jedna karta.
 *
 * Zdarzenie zamiast łatki karty, bo cała wartość jest w liczeniu: BC, chrom
 * i antybiotyk sumują się w `cpredRestDay`, a warunek „po udanej stabilizacji"
 * jest tam, gdzie nikt go nie ominie. Odmowa też dostaje kartę — dzień, który
 * niczego nie dał, jest informacją, a nie ciszą.
 */
export const characterRestEvent = defineEvent<
  CharacterRestPayload,
  { healed: number; hpCurrent: number; refusal: string | null }
>({
  name: 'character:rest',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireOwnCharacter(deps, campaignId, user, payload?.characterId);
    return performRestDay(deps, campaignId, user, character, {
      strained: payload?.strained === true,
      sceneId: socket.data.viewedSceneId,
    });
  },
});

/**
 * Jeden dzień odpoczynku z kartą na czacie — `character:rest` i noc w klinice
 * (etap 66h2, `clinic:treat`). `title` nadpisuje nagłówek karty („Noc
 * w klinice”), reszta liczy się tak samo.
 */
export async function performRestDay(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  options: { strained?: boolean; sceneId: string | null; title?: string; lead?: string },
): Promise<{ healed: number; hpCurrent: number; refusal: string | null }> {
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  const result = cpredRestDay(data, { strained: options.strained === true });

  let saved = character;
  if (Object.keys(result.patch).length > 0) {
    saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(mergeCharacterData(data, result.patch)) },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    // Pasek PW figury czyta kartę (etap 08), więc musi usłyszeć o dniu, który
    // zdjął postać z progu „Poważnie ranny".
    await emitTokensOfCharacter(deps, campaignId, saved);
  }

  const lines = result.rate.sources.map((row) => `${row.label} · +${row.value} PW`);
  if (result.armorRepaired.length > 0) {
    for (const row of result.armorRepaired) {
      lines.push(`${row.name}: nanomaszyny zrastają OB ${row.from} → ${row.to}`);
    }
  }
  if (result.antibioticEnded) lines.push('Antybiotyk się skończył — tydzień minął.');
  await postRecoveryCard(
    deps,
    campaignId,
    user,
    {
      actor: character.name,
      title: options.title ?? 'Dzień odpoczynku',
      hp: result.healed,
      lines: result.refusal
        ? options.lead
          ? [options.lead]
          : []
        : [...(options.lead ? [options.lead] : []), ...lines],
      ...(result.refusal ? { note: CPRED_REST_REFUSALS[result.refusal] } : {}),
      tone: result.refusal ? 'warn' : 'success',
    },
    options.sceneId,
    { characterId: character.id },
  );

  return {
    healed: result.healed,
    hpCurrent: result.hpAfter,
    refusal: result.refusal,
  };
}

/**
 * „Z surowców wartych 200 ed w ciągu godziny Medyk potrafi wytworzyć liczbę
 * dawek równą wartości swojej Umiejętności Technologia Medyczna" (s. 150).
 *
 * Kolejność jest kolejnością zdania i ma znaczenie przy porażce: **surowce
 * schodzą z konta zawsze** („W przypadku porażki surowce przepadają"), a dawki
 * tylko po zdanym Teście o PT 13. Ta asymetria jest całą treścią reguły — bez
 * niej wytwarzanie byłoby przyciskiem, a nie ryzykiem.
 *
 * Rzut idzie na czat jak każdy inny (etap 08): Medyk, który właśnie spalił
 * dwie stówy, ma prawo zobaczyć kość.
 */
export const characterCraftPharmaEvent = defineEvent<
  CharacterCraftPharmaPayload,
  { doses: number; balance: number }
>({
  name: 'character:craft-pharma',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireOwnCharacter(deps, campaignId, user, payload?.characterId);
    const data = parseCharacterData(character.data, deps.ctx.cpred);

    const drug = cpredPharmaceutical(payload?.pharmaId);
    if (!drug) throw new RealtimeError('UNKNOWN_PHARMA');
    const medicine = cpredSheetMedicine(data, deps.ctx.cpred);
    // „Zawsze, gdy przydzielasz punkt do Farmaceutyków, zyskujesz dostęp do
    // jednego z poniższych środków" — bez punktu nie ma do czego sięgnąć.
    if (!cpredCanCraftPharma(medicine.pharma, drug.id, data.pharmaPicks)) {
      throw new RealtimeError('PHARMA_NOT_UNLOCKED');
    }
    if (medicine.medtechSkill < 1) throw new RealtimeError('NO_MEDTECH_SKILL');
    if (data.eddies < CPRED_PHARMA_BATCH_COST) throw new RealtimeError('NOT_ENOUGH_EDDIES');

    const gesture = sanitizeGesture(payload?.gesture);
    const rng = createMixedRng(gesture?.entropy);
    // Szczęście z kubka (decyzja MG z 16.12): po wszystkich odmowach, przed kośćmi.
    const luck = luckOf(payload?.luckSpent);
    await requireLuck(deps, character.id, luck);
    await spendCharacterLuck(deps, campaignId, character.id, luck);
    // Karta zapisana niżej wychodzi z `data`, więc musi już nie mieć tych punktów.
    const sheet = luck > 0 ? { ...data, luckCurrent: data.luckCurrent - luck } : data;
    // Test Umiejętności jak każdy inny: rachunek z `shared` + 1k10, z wybuchającą
    // dziesiątką.
    const check = cpredPharmaCraftCheck(data, deps.ctx.cpred);
    const bonus = check.bonus + luck;
    const roll = rollFormula(
      {
        terms: [
          { kind: 'dice', sign: 1, count: 1, sides: 10 },
          { kind: 'modifier', sign: 1, value: bonus },
        ],
      },
      rng,
      { checkRule: true },
    );
    roll.title = `Technologia Medyczna — ${drug.name}`;
    roll.actor = character.name;
    roll.breakdown = [...check.rows, ...luckRows(luck)];
    const success = roll.total > CPRED_PHARMA_CRAFT_DV;
    const doses = success ? medicine.medtechSkill : 0;
    roll.outcome = {
      success,
      label: success ? `Wytworzone: ${cpredDosesLabel(doses)}` : 'Surowce przepadły',
      detail: success
        ? `${roll.total} vs PT ${CPRED_PHARMA_CRAFT_DV} · ${CPRED_PHARMA_BATCH_HOURS} h pracy · −${CPRED_PHARMA_BATCH_COST} ed`
        : `${roll.total} vs PT ${CPRED_PHARMA_CRAFT_DV} · −${CPRED_PHARMA_BATCH_COST} ed i nic z tego`,
    };
    // Etap 71d1: „w ciągu godziny” (s. 150) — propozycja zegara dla MG, jak
    // przy naprawie i zabiegu; porażka też zjada godzinę pracy.
    roll.clock = {
      minutes: CPRED_PHARMA_BATCH_HOURS * 60,
      label: `Wytwarzanie: ${drug.name}`,
    };
    if (gesture && gesture.strength > 0) roll.tossStrength = gesture.strength;
    if (gesture?.toss) roll.toss = gesture.toss;

    // Surowce najpierw i bez względu na wynik — tak mówi zdanie o porażce.
    let next = await applyBalance(
      deps,
      campaignId,
      character,
      sheet,
      {
        kind: 'purchase',
        amount: -CPRED_PHARMA_BATCH_COST,
        label: `Surowce — ${drug.name}`,
      },
      user.id,
      // Jedno powiadomienie na całą czynność: karta postaci poleci niżej razem
      // z dawkami, a dwa `character:upsert` pod rząd migają panelem.
      { emit: doses === 0 },
    );

    if (doses > 0) {
      next = mergeCharacterData(next, { gear: addDoses(next.gear, drug, doses) });
      const saved = await deps.ctx.prisma.character.update({
        where: { id: character.id },
        data: { data: JSON.stringify(next) },
      });
      await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    }

    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId: user.id,
        kind: 'roll',
        text: `Wytwarzanie: ${drug.name}`,
        figure: await chatFigure(deps, { characterId: character.id }),
        payload: JSON.stringify(roll),
        ...(socket.data.viewedSceneId ? { sceneId: socket.data.viewedSceneId } : {}),
      },
      include: INCLUDE_CHAT_NAMES,
    });
    await deliverRollMessage(deps, campaignId, user.id, toChatMessageView(stored));

    return { doses, balance: next.eddies };
  },
});

/**
 * Dawki na kartę: do istniejącego wiersza albo do nowego.
 *
 * Wiersz jest rozpoznawany po `consumable`, nie po nazwie — Medyk, który
 * przemianuje „Antybiotyk" na „ampułki od Zeda", nadal dokłada do tego samego
 * stosu, a wiersz o nazwie „Antybiotyk" bez `consumable` (wpisany ręką jako
 * notatka) zostaje notatką.
 */
function addDoses(
  gear: readonly CpredGearRow[],
  drug: CpredPharmaceutical,
  doses: number,
): CpredGearRow[] {
  // Dawka kupiona bywa bez `consumable` (półka handlarza) — liczy się wpis.
  const existing = gear.find((row) => cpredPharmaOfRow(row)?.id === drug.id);
  if (existing) {
    return gear.map((row) =>
      row.id === existing.id ? { ...row, qty: row.qty + doses } : { ...row },
    );
  }
  return [
    ...gear.map((row) => ({ ...row })),
    {
      // Krótkie id, bo walidacja wiersza tnie je na 32 znakach — `gear-` plus
      // id środka plus znacznik czasu mieściło się przy „Antybiotyku" i nie
      // mieściło przy „Turbo uzdrawiaczu", więc **cała** lista ekwipunku
      // wracała z odczytu pusta. Ta sama długość co `newRowId` u klienta.
      id: Math.random().toString(36).slice(2, 10),
      name: drug.name,
      notes: drug.effect,
      qty: doses,
      consumable: drug.id,
    },
  ];
}

/**
 * „Wstrzyknięcie jednej dawki środka farmakologicznego zajmuje Akcję" (s. 150).
 *
 * Dawka schodzi z ekwipunku **podającego**, a skutek ląduje na **celu** — dwie
 * różne karty postaci, i dlatego to jedno zdarzenie, a nie dwie łatki: między
 * zdjęciem dawki a jej podaniem nie ma miejsca, w którym wolno się rozjechać.
 *
 * Bramka Medyka jest twarda: „Postać niebędąca Medykiem nie potrafi poprawnie
 * podawać farmaceutyków. Nie są to narkotyki uliczne, a dobranie odpowiednich
 * dawek wymaga odpowiedniego wyszkolenia". Nosić fiolkę może każdy — wbić ją
 * komuś umie Medyk z punktem w Farmaceutykach.
 */
export const characterUseDoseEvent = defineEvent<
  CharacterUseDosePayload,
  { qtyLeft: number; healed: number; hit?: boolean }
>({
  name: 'character:use-dose',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const medic = await requireOwnCharacter(deps, campaignId, user, payload?.characterId);
    const medicData = parseCharacterData(medic.data, deps.ctx.cpred);

    const row = medicData.gear.find((entry) => entry.id === payload?.gearRowId);
    // Etap 59b: narkotyk i alkohol rozpoznaje się także po wpisie kompendium
    // i po nazwie — z półki handlarza przychodzą bez `consumable`.
    const street = row ? cpredDrugOfRow(row) : null;
    // 24.10: farmaceutyk z półki rozpoznaje się też po wpisie kompendium.
    const pharma = !row || street ? null : cpredPharmaOfRow(row);
    if (!row || (!row.consumable && !street && !pharma)) {
      throw new RealtimeError('NOT_A_CONSUMABLE');
    }
    if (row.qty < 1) throw new RealtimeError('NO_DOSES_LEFT');
    if (!street && !pharma) throw new RealtimeError('UNKNOWN_PHARMA');
    // Bramka Medyka tylko przy farmaceutykach: „Nie są to narkotyki uliczne”.
    if (pharma && cpredSheetMedicine(medicData, deps.ctx.cpred).pharma < 1) {
      throw new RealtimeError('NOT_A_MEDIC');
    }
    const drug = (pharma ?? street)!;
    const hostile = payload?.hostile === true;
    if (hostile && !cpredHasAirhypo(medicData.gear)) throw new RealtimeError('NO_AIRHYPO');

    // Kto dostaje zastrzyk. Brak żetonu znaczy „sobie" — najczęstszy przypadek
    // przy stole i jedyny, który nie potrzebuje mapy.
    const target = await resolveDoseTarget(deps, campaignId, medic, payload?.targetTokenId);
    // Siłą wbija się igłę komuś **innemu**, kto stoi na mapie — samemu sobie
    // nikt się nie opiera, a bez żetonu nie ma czyjego Uniku rzucić.
    if (hostile && (!target.token || target.character?.id === medic.id)) {
      throw new RealtimeError('HOSTILE_DOSE_TARGET');
    }

    // Akcja przed skutkiem, tak jak przy Ustabilizowaniu: odmowa „nie masz już
    // Akcji" nie ma prawa zjeść dawki. Poza walką `requireTurnSpend` przepuszcza.
    if (target.token && target.scene) {
      const injector = await deps.ctx.prisma.token.findFirst({
        where: { characterId: medic.id, sceneId: target.scene.id },
      });
      if (injector) {
        await requireTurnSpend(
          deps,
          campaignId,
          target.scene,
          injector.id,
          { kind: 'action', actionId: CPRED_ACTION_DOSE },
          user,
          CPRED_ACTION_DOSE,
          {
            silent: true,
            // Narkotyk nie ma nazwy w dzienniku walki — ten czyta cały stół.
            note: `${hostile ? `${CPRED_AIRHYPO_NAME}: ` : ''}${street ? 'dawka' : drug.name} → ${tokenTableName(target.token, target.token.name)}`,
          },
        );
      }
    }

    // Atak strzykawką: Akcja już zapłacona, a pudło zostawia dawkę w komorze
    // (decyzja MG z 25.09 — podręcznik mówi tylko „jeśli trafisz, wstrzykujesz").
    if (hostile) {
      const hit = await rollHostileDose(
        deps,
        campaignId,
        user,
        medic,
        medicData,
        street ? { name: 'dawka' } : drug,
        target,
        payload?.gesture,
        socket.data.viewedSceneId,
      );
      if (!hit) return { qtyLeft: row.qty, healed: 0, hit: false };
    }

    // Dawka schodzi z ekwipunku niezależnie od tego, co środek zrobi: fiolka
    // jest pusta także wtedy, gdy Turbo uzdrawiacz trafił na Śmiertelnie
    // Rannego, któremu podręcznik go odmawia.
    const qtyLeft = row.qty - 1;
    const medicSaved = await deps.ctx.prisma.character.update({
      where: { id: medic.id },
      data: {
        data: JSON.stringify(
          mergeCharacterData(medicData, {
            gear: medicData.gear.map((entry) =>
              entry.id === row.id ? { ...entry, qty: qtyLeft } : { ...entry },
            ),
          }),
        ),
      },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(medicSaved, deps.ctx.cpred));

    // Medyk podający **sobie**: cel to ta sama karta, którą właśnie zapisano.
    // Bez tej podmiany `applyDose` scaliłby skutek środka na wiersz sprzed
    // zapisu i cofnął zdjętą dawkę — fiolka zostawała pełna po zastrzyku
    // (znalezione w oględzinach 03.09).
    const effectTarget: DoseTarget =
      target.character?.id === medic.id ? { ...target, character: medicSaved } : target;
    // „Antybiotyk — od: Frank" ma sens tylko wtedy, gdy podaje ktoś inny.
    // Medyk kłujący sam siebie dostawał kartę „Frank / Antybiotyk — od:
    // Frank", co przy stole czytało się jak pomyłka.
    const title =
      effectTarget.character?.id === medic.id ? drug.name : `${drug.name} — od: ${medic.name}`;

    // Etap 59b: narkotyk i alkohol — karta prywatna (decyzja MG z 24.10.2026).
    if (street) {
      const applied = await applyDrugDose(deps, campaignId, street, effectTarget);
      await postPrivateRecoveryCard(
        deps,
        campaignId,
        user.id,
        effectTarget.character?.ownerId ?? null,
        {
          actor: effectTarget.name,
          title,
          hp: 0,
          lines: [street.effect, ...(street.narrative ? [street.narrative] : [])],
          ...(applied.note ? { note: applied.note } : {}),
          tone: applied.tone ?? 'success',
        },
        effectTarget.scene?.id ?? socket.data.viewedSceneId,
        { tokenId: effectTarget.token?.id, characterId: effectTarget.character?.id },
      );
      return { qtyLeft, healed: 0, ...(hostile ? { hit: true } : {}) };
    }

    const applied = await applyDose(deps, campaignId, pharma!, effectTarget);
    await postRecoveryCard(
      deps,
      campaignId,
      user,
      {
        actor: effectTarget.name,
        title,
        hp: applied.healed,
        lines: [pharma!.effect, ...(pharma!.limit ? [pharma!.limit] : [])],
        ...(applied.note ? { note: applied.note } : {}),
        // Zabarwienie mówi `applyDose`, a nie „czy jest przypis": Antybiotyk
        // działa **i** ma co powiedzieć, a karta pomarańczowa przy udanym
        // zastrzyku czytała się jak odmowa (poprawione w oględzinach 03.09).
        tone: applied.tone ?? 'success',
      },
      effectTarget.scene?.id ?? socket.data.viewedSceneId,
      { tokenId: effectTarget.token?.id, characterId: effectTarget.character?.id },
    );

    return { qtyLeft, healed: applied.healed, ...(hostile ? { hit: true } : {}) };
  },
});

/**
 * „Jeśli cel nie chce przyjąć środka, w ramach Akcji wykonujesz jeden Atak
 * bronią białą i jeśli trafisz, zamiast zadać obrażenia, wstrzykujesz"
 * (opis strzykawki bezigłowej, s. 150).
 *
 * Wręcz podręcznik rozgrywa jako rzut przeciwstawny: ZW + Broń biała + 1k10
 * przeciw ZW + Unik + 1k10 obrońcy. Ścieżka ataku z mapy zastępuje drugą kość
 * biernym PT, bo czeka na drugiego gracza; tu serwer rzuca **obie** strony od
 * razu (decyzja MG z 25.09 — „z karty, jeden rzut"). Obrońca, który unikać nie
 * może (Nieprzytomny, odcięta noga), dostaje bierne PT jak na mapie; figura
 * bez karty — Codzienne PT 13, jak w planerze ataku.
 *
 * Karta na czacie to zwykły rzut z kubka (kości 3D pokazują atak); wynik obrony
 * stoi w jej szczegółach. Zwraca, czy igła weszła.
 */
async function rollHostileDose(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  medic: Character,
  medicData: CpredCharacterData,
  /** Nazwa na karcie ataku — przy narkotyku „dawka” (karta jest publiczna). */
  drug: { name: string },
  target: DoseTarget,
  rawGesture: unknown,
  viewedSceneId: string | null | undefined,
): Promise<boolean> {
  const registry = deps.ctx.cpred;
  const planned = planCpredRoll(sheetForRoll(medicData, MELEE_WEAPON_SKILL_ID), registry, {
    kind: 'skill',
    skillId: MELEE_WEAPON_SKILL_ID,
  });
  if (!planned.ok) throw new RealtimeError(planned.error);

  const gesture: RollGesture | undefined = sanitizeGesture(rawGesture);
  const rng = createMixedRng(gesture?.entropy);
  const roll = rollFormula(planned.plan.formula, rng, { checkRule: true });
  const defence = hostileDoseDefence(registry, target, rng);
  const outcome = resolveCpredAttack(roll.total, defence.total);

  roll.title = `${CPRED_AIRHYPO_NAME} → ${target.name}`;
  roll.actor = medic.name;
  roll.breakdown = planned.plan.breakdown;
  roll.outcome = {
    success: outcome.hit,
    label: outcome.hit ? `Trafienie — wstrzyknięto: ${drug.name}` : 'Pudło — dawka zostaje',
    detail: `${roll.total} vs ${defence.label}`,
  };
  if (gesture && gesture.strength > 0) roll.tossStrength = gesture.strength;
  if (gesture?.toss) roll.toss = gesture.toss;

  const sceneId = target.scene?.id ?? viewedSceneId;
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'roll',
      text: roll.title,
      figure: await chatFigure(deps, { characterId: medic.id }),
      payload: JSON.stringify(roll),
      ...(sceneId ? { sceneId } : {}),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverRollMessage(deps, campaignId, user.id, toChatMessageView(stored));
  return outcome.hit;
}

/** Druga strona rzutu przeciwstawnego: ile musi przebić atak strzykawką. */
function hostileDoseDefence(
  registry: RealtimeDeps['ctx']['cpred'],
  target: DoseTarget,
  rng: ReturnType<typeof createMixedRng>,
): { total: number; label: string } {
  if (!target.character) {
    return { total: CPRED_EVERYDAY_DV, label: `PT ${CPRED_EVERYDAY_DV}` };
  }
  const data = sheetForRoll(
    parseCharacterData(target.character.data, registry),
    CPRED_EVASION_SKILL_ID,
  );
  const blocked = target.token
    ? sheetDodgeBlock(readTokenStatuses(target.token.statuses), data.criticalInjuries)
    : null;
  const planned = blocked
    ? null
    : planCpredRoll(data, registry, { kind: 'skill', skillId: CPRED_EVASION_SKILL_ID });
  if (!planned?.ok) {
    const dv = passiveEvasionDv(data, registry);
    return { total: dv, label: `PT ${dv} (${target.name} nie unika)` };
  }
  const evasion = rollFormula(planned.plan.formula, rng, { checkRule: true });
  return { total: evasion.total, label: `Unik ${target.name}: ${evasion.total}` };
}

export interface DoseTarget {
  name: string;
  character: Character | null;
  token: Token | null;
  scene: Scene | null;
}

/**
 * Komu wjeżdża igła — i czy podający w ogóle do niego sięga.
 *
 * Zasięg jest ten sam co przy Ustabilizowaniu (długość ramienia), z tego samego
 * powodu: zastrzyk to dotknięcie. Sprawdzany tylko wtedy, gdy obaj stoją na
 * mapie — Medyk bez żetonu na tej scenie podaje w fikcji, a nie w geometrii,
 * i to jedyny wyjątek, bo bez żetonu nie ma też Akcji do zapłacenia.
 */
export async function resolveDoseTarget(
  deps: RealtimeDeps,
  campaignId: string,
  medic: Character,
  targetTokenId: unknown,
): Promise<DoseTarget> {
  if (typeof targetTokenId !== 'string' || targetTokenId.length === 0) {
    return { name: medic.name, character: medic, token: null, scene: null };
  }
  const { token, scene } = await requireCampaignToken(deps.ctx.prisma, campaignId, targetTokenId);
  const injector = await deps.ctx.prisma.token.findFirst({
    where: { characterId: medic.id, sceneId: scene.id },
  });
  if (injector && injector.id !== token.id) {
    const metres = metresForRules(
      reachMetresBetweenTokens(
        toTokenView(injector, true),
        toTokenView(token, true),
        toSceneView(scene),
      ),
    );
    if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('DOSE_OUT_OF_REACH');
  }
  const character = token.characterId
    ? await deps.ctx.prisma.character.findUnique({ where: { id: token.characterId } })
    : null;
  return { name: tokenTableName(token, character?.name ?? token.name), character, token, scene };
}

/**
 * Co dawka robi celowi.
 *
 * Trzy z pięciu środków rusza tu mechaniką (Antybiotyk, Turbo uzdrawiacz i od
 * 12.09.2026 Stym — `applyStym`), jeden zdejmuje naklejkę (Dynadetoks), a jeden
 * (Zryw) zostaje zdaniem na karcie.
 */
async function applyDose(
  deps: RealtimeDeps,
  campaignId: string,
  drug: CpredPharmaceutical,
  target: DoseTarget,
): Promise<{ healed: number; note?: string; tone?: 'success' | 'warn' }> {
  if (drug.applies === 'cleanse') {
    // Etap 59b: „oczyszcza z narkotyków … i alkoholu” — bez rzutu na
    // uzależnienie (decyzja MG z 24.10.2026).
    const cleansed = target.character ? await cleanseDrugs(deps, campaignId, target.character) : [];
    const gone =
      cleansed.length > 0
        ? ` Zeszło: ${[...new Set(cleansed.map((dose) => dose.source))].join(', ')}.`
        : '';
    if (!target.token) {
      return {
        healed: 0,
        note: `Nie ma figury na mapie — status zdejmuje MG.${gone}`,
        tone: 'warn',
      };
    }
    await removeTokenStatus(deps, campaignId, target.token.id, CPRED_POISONED_STATUS_ID);
    return { healed: 0, note: `Zatrucie zeszło.${gone}` };
  }
  // Etap 59b: „Skuteczny tylko raz dziennie” — od zegara świata (etap 37)
  // egzekwowane. Fiolka i tak pustoszeje.
  const limit = await pharmaLimitRefusal(deps, campaignId, drug, target);
  if (limit.refusal) return { healed: 0, note: limit.refusal, tone: 'warn' };
  const mark = async (zrywS?: number) => {
    if (target.character && limit.clock) {
      await markPharmaTaken(deps, campaignId, target.character.id, drug, limit.clock, zrywS);
    }
  };
  if (drug.applies === 'narrative') {
    // Zryw: doba bez snu — chip z odliczaniem na karcie (etap 59b).
    await mark(drug.id === 'pharma.zryw' ? 24 * CPRED_HOUR_S : undefined);
    return { healed: 0, note: 'Bez skutku w mechanice — reszta należy do stołu.' };
  }
  if (drug.applies === 'ignoreSeriousWound') {
    const result = await applyStym(deps, campaignId, drug, target);
    await mark();
    return result;
  }
  if (!target.character) {
    return {
      healed: 0,
      note: 'Figura bez karty postaci nie ma gdzie zapisać tego środka.',
      tone: 'warn',
    };
  }

  const data = parseCharacterData(target.character.data, deps.ctx.cpred);
  if (drug.applies === 'antibiotic') {
    const saved = await deps.ctx.prisma.character.update({
      where: { id: target.character.id },
      data: {
        data: JSON.stringify(
          mergeCharacterData(data, { recovery: cpredApplyAntibiotic(data.recovery) }),
        ),
      },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    const rate = cpredHealRate({ ...data, recovery: cpredApplyAntibiotic(data.recovery) });
    return data.recovery.stabilized
      ? { healed: 0, note: `Przez tydzień dzień odpoczynku daje ${rate.perDay} PW.` }
      : {
          healed: 0,
          note: 'Zadziała, gdy ktoś wykona Ustabilizowanie — antybiotyk wspiera proces, nie zaczyna go.',
          tone: 'warn',
        };
  }

  // Turbo uzdrawiacz: „o ile cel nie jest Śmiertelnie Ranny".
  if (data.hpCurrent < 1) {
    return {
      healed: 0,
      note: 'Cel jest Śmiertelnie Ranny — Turbo uzdrawiacz na niego nie działa.',
      // Zmarnowana fiolka to ostrzeżenie, jak Stym przy −4 — nie zielony sukces.
      tone: 'warn',
    };
  }
  const gain = data.stats.body + data.stats.will;
  const hpAfter = Math.min(cpredSheetHpMax(data), data.hpCurrent + gain);
  const saved = await deps.ctx.prisma.character.update({
    where: { id: target.character.id },
    data: { data: JSON.stringify(mergeCharacterData(data, { hpCurrent: hpAfter })) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  if (target.token) await emitTokensById(deps, campaignId, [target.token.id]);
  await mark();
  return { healed: hpAfter - data.hpCurrent };
}

/**
 * Stym: godzina bez kar Poważnie Rannego (s. 150), zapisana na karcie celu
 * (12.09.2026 — do tej daty karta czatu odsyłała z tym do MG).
 *
 * Zapis idzie **zawsze**, niezależnie od stanu celu: zawieszona jest kara, nie
 * stan, więc Stym podany Śmiertelnie Rannemu zadziała, gdy Medyk w ciągu tej
 * godziny wyciągnie go do Poważnie Rannego. Przypis mówi, co z tego wynika
 * **teraz** — „bez skutku" przy −4 czytałoby się jak zmarnowana fiolka.
 */
async function applyStym(
  deps: RealtimeDeps,
  campaignId: string,
  drug: CpredPharmaceutical,
  target: DoseTarget,
): Promise<{ healed: number; note?: string; tone?: 'success' | 'warn' }> {
  if (!target.character) {
    return {
      healed: 0,
      note: 'Figura bez karty postaci nie ma gdzie zapisać tego środka.',
      tone: 'warn',
    };
  }
  const clock = await effectClockForCharacter(
    deps,
    campaignId,
    target.character.id,
    target.scene?.id,
  );
  const saved = await applyWoundSuspension(
    deps,
    campaignId,
    target.character,
    { source: drug.name, durationS: CPRED_HOUR_S },
    clock,
  );
  const data = parseCharacterData(saved.data, deps.ctx.cpred);
  const source = cpredWoundSuspensionSource(data);
  if (source !== null && source !== drug.name) {
    return {
      healed: 0,
      note: `Kary Poważnie Rannego i tak zawiesza ${source} — Stym zapisany na godzinę.`,
    };
  }
  const state = cpredSheetWoundState(data);
  if (state === 'mortal') {
    return {
      healed: 0,
      note:
        'Śmiertelnie Ranny: kary −4 Stym nie zdejmuje. Zadziała, jeśli w ciągu godziny ' +
        'cel wróci do Poważnie Rannego.',
      tone: 'warn',
    };
  }
  return {
    healed: 0,
    note:
      state === 'serious'
        ? 'Kary Poważnie Rannego zawieszone na godzinę.'
        : 'Zapisany na godzinę — zadziała, jeśli cel zostanie Poważnie Ranny.',
  };
}
