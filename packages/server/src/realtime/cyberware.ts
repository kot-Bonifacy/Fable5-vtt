import type {
  CharacterCyberwarePayload,
  ChatMessageView,
  CompendiumEntry,
  CpredCharacterData,
  CpredChromeBuiltInLookup,
  CpredCyberwareRow,
  CyberwareBodySlot,
  CyberwareEntry,
  CyberwareSurgeon,
  HumanityTherapy,
  RollBreakdownEntry,
  RollFormula,
  RollGesture,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_ACTION_CHIP,
  cpredBuildInDeck,
  cpredChipKey,
  cpredChromeBuiltInChoice,
  cpredChromeBuiltInFor,
  cpredChromeCarrierSpecOf,
  cpredChromeWeaponRowId,
  cpredDestroyBuiltInDeck,
  cpredIsCyberdeckPiece,
  cpredMountChromeCarrier,
  cpredRowWeapon,
  isWeaponEntry,
  normalizeCharacterData,
  resolveWeapon,
  cpredIsSkillChip,
  cpredEffectiveStats,
  cpredGearRowOfEntry,
  cpredLandInGear,
  cpredApplyItemUpgrade,
  cpredUpgradedHumanityLoss,
  cpredUpgradeStampOf,
  type CpredUpgradeStamp,
  cpredTakeOneGear,
  CYBERWARE_INSTALL_COST,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_SURGEON_SKILL_MAX,
  CYBERWARE_TYPE_LABELS,
  HUMANITY_THERAPY_DEFINITIONS,
  ITEM_ROWS_MAX,
  ROLE_GM,
  cpredMedicineSkillLevel,
  cpredSkillLevel,
  CPRED_CLEAN_MINUTES,
  CPRED_CLEAN_SKILL_ID,
  cyberpsychosisFor,
  cyberwareAllowsSelfInstall,
  cyberwareFitsBodySlot,
  cyberwareInstallRefusal,
  cyberwareInstallRefusalMessage,
  cyberwareInstallationFrom,
  cyberwareNeedsSurgeon,
  cyberwarePlayerPlugsIn,
  entryPrice,
  formatEddies,
  humanityMaxWith,
  isCyberwareBodySlot,
  isHumanityTherapy,
  mergeCharacterData,
  parseCharacterData,
  parseRollNotation,
  resolveHumanityLoss,
  rollFormula,
} from '@vtt/shared';
import type { Character } from '../generated/prisma/client.js';
import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { requireRollableCharacter } from './rolls/roller.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { sanitizeGesture } from './chat.js';
import { createMixedRng } from './dice-rng.js';
import { applyBalance } from './economy.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { refuseAnimal } from './animal-guard.js';
import { characterFigure } from './character-figure.js';
import { campaignInCombat, refuseInCombat } from './combat-lock.js';
import { emitTokensOfCharacter } from './tokens.js';
import { shopCatalogFor } from './merchant.js';
import { requireTurnSpend } from './turn-spend.js';

/**
 * Chrome going in and coming out (stage 23a).
 *
 * Why this is a server event and not three sheet edits: the Humanity a piece of
 * cyberware costs is **rolled** („W trakcie gry Utratę Człowieczeństwa określa
 * się, rzucając tyloma kośćmi, ile widnieje w nawiasie", s. 111). A client that
 * could name the number could name a one, and the whole point of the stat is
 * that the player does not get to choose what the ripperdoc took.
 *
 * The three actions share one event because they are one accounting: install
 * lowers the ceiling and the pool, removal raises the ceiling only, therapy
 * refills the pool up to the ceiling. Splitting them would put the same
 * „re-read the sheet, save, broadcast, post a card" four times in a row.
 */

/** The catalogue entry, refused unless it is cyberware this campaign knows. */
export function requireCyberwareEntry(deps: RealtimeDeps, entryId: unknown): CyberwareEntry {
  if (typeof entryId !== 'string' || entryId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const entry: CompendiumEntry | undefined = deps.ctx.compendium.entryById.get(entryId);
  if (!entry || entry.category !== 'cyberware') throw new RealtimeError('ENTRY_NOT_FOUND');
  return entry;
}

/**
 * Pudełko sylwetki z żądania montażu (etap 76a: „+" w oknie „Prawa cyberręka").
 * Brak — montaż jak przed 76a. Pudełko, w którym ten wpis nie może siedzieć
 * (Pazury w nodze, czip w oku), to błąd żądania, a nie zasada s. 111, więc
 * odmawia się go także MG: wiersz i tak nie stanąłby w tym miejscu.
 */
export function requireInstallBodySlot(
  entry: CyberwareEntry,
  raw: unknown,
): CyberwareBodySlot | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isCyberwareBodySlot(raw)) throw new RealtimeError('BAD_REQUEST');
  if (!cyberwareFitsBodySlot(entry, raw)) throw new RealtimeError('BODY_SLOT_MISMATCH');
  return raw;
}

/** Row ids are short and random, exactly like the ones the sheet editor mints. */
function nextRowId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Rolls a Humanity cost written the way the tables write it.
 *
 * A flat cost still goes through the dice engine as a bare modifier, so the
 * card that lands on the chat looks the same whether the entry said „2k6" or
 * „0" — the table always shows what a piece took, even when it took nothing.
 */
function rollHumanityLoss(
  entry: CyberwareEntry,
  entropy: string | undefined,
  upgrade?: string,
): { loss: number; result: RollResult; notation: string; reduced: boolean } {
  // Etap 71d1 (G16): „Łagodniejsza cyborgizacja” Technika zdejmuje 1k6 (s. 148).
  const upgraded = cpredUpgradedHumanityLoss(entry, upgrade);
  const notation = upgraded.notation ?? String(entry.humanityLossFixed ?? 0);
  const parsed = parseRollNotation(notation);
  if (!parsed.ok) throw new RealtimeError('BAD_NOTATION');
  const formula: RollFormula = parsed.formula;
  const result = rollFormula(formula, createMixedRng(entropy), { checkRule: false });
  return {
    loss: resolveHumanityLoss(result.total, entry.humanityLossHalved === true),
    result,
    notation,
    reduced: upgraded.reduced,
  };
}

/** „Człowieczeństwo 43 / 58 · EMP 4" — the line every card here ends with. */
function humanityLine(data: CpredCharacterData): string {
  const max = humanityMaxWith(data.stats, data.cyberware);
  const state = cyberpsychosisFor(data.humanityCurrent);
  const psychosis = state.level === 'none' ? '' : ` · ${state.label}`;
  return `Człowieczeństwo ${data.humanityCurrent} / ${max} · EMP ${state.emp}${psychosis}`;
}

/** Writes the sheet, tells everyone who may see it, and hands back the row. */
export async function saveSheet(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  data: CpredCharacterData,
): Promise<void> {
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(data) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  // Humanity does not move HP, but the sheet is the token's source of truth and
  // a character upsert without the token refresh has bitten this project before.
  await emitTokensOfCharacter(deps, campaignId, saved);
}

/** Posts the card the table reads: what was rolled, and where it left the pool. */
async function postCard(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  result: RollResult,
  actor: ChatFigureRef = { characterId: character.id },
): Promise<number> {
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      // Etap 79d1 (B7, #94): chrom karty bez właściciela (statysta MG) widzi
      // tylko MG — karta statysty do graczy nie jedzie, więc jej chrom też nie.
      // Etap 79d2 (B6): postać przejętą przy cyberpsychozie gracz dalej ogląda.
      kind: character.ownerId === null && character.heldOwnerId === null ? 'gmroll' : 'roll',
      text: result.title ?? 'Człowieczeństwo',
      payload: JSON.stringify(result),
      figure: await chatFigure(deps, actor),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  const view: ChatMessageView = toChatMessageView(stored);
  await deliverRollMessage(deps, campaignId, user.id, view);
  return view.id;
}

export const characterCyberwareEvent = defineEvent<
  CharacterCyberwarePayload,
  { messageId: number | null }
>({
  name: 'character:cyberware',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const character = await requireRollableCharacter(deps, campaign.id, user, payload?.characterId);
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    // Etap 83c1: także MG nie wszczepi psu chromu (zlecenie MG z 11.12).
    refuseAnimal(data, 'chrome');
    const gesture: RollGesture | undefined = sanitizeGesture(payload?.gesture);

    // Etap 77 (decyzja MG z 03.12): gracz wszczepia, wyjmuje i leczy
    // Człowieczeństwo wyłącznie u Medyka z Chirurgią, stojąc obok jego figury
    // (`chrome:operate`, `realtime/chrome-clinic.ts`). To zdarzenie zostaje
    // drogą MG — i gracza z czipem „Bez operacji”, który wkłada się sam.
    refusePlayerChrome(deps, user, data, payload);

    // 21.10.2026: montaż i wyjęcie to zabieg na stole, nie Akcja w starciu.
    // Etap 79d1 (G17): czip gracza („Bez operacji”) wkłada się i wyjmuje
    // w walce za Akcję (s. 359) — płaci ją figura karty po wszystkich
    // odmowach, tuż przed skutkiem (`spendChipAction`).
    const playerChip = user.role !== ROLE_GM;
    if (!playerChip && (payload?.action === 'install' || payload?.action === 'remove')) {
      await refuseInCombat(deps.ctx.prisma, campaign.id, user);
    }
    const spendChipAction = playerChip
      ? async (name: string) => {
          if (!(await campaignInCombat(deps.ctx.prisma, campaign.id))) return;
          const found = await characterFigure(
            deps,
            campaign.id,
            character.id,
            undefined,
            socket.data.viewedSceneId,
          );
          if (!found) return;
          await requireTurnSpend(
            deps,
            campaign.id,
            found.scene,
            found.token.id,
            { kind: 'action', actionId: CPRED_ACTION_CHIP },
            user,
            CPRED_ACTION_CHIP,
            { silent: false, note: name },
          );
        }
      : undefined;

    switch (payload?.action) {
      case 'install':
        return installCyberware(
          deps,
          campaign.id,
          user,
          character,
          data,
          payload,
          gesture,
          spendChipAction,
        );
      case 'remove':
        return removeCyberware(
          deps,
          campaign.id,
          user,
          character,
          data,
          payload,
          user.role !== ROLE_GM,
          spendChipAction,
        );
      case 'therapy':
        return runTherapy(deps, campaign.id, user, character, data, payload, gesture);
      default:
        throw new RealtimeError('BAD_REQUEST');
    }
  },
});

/**
 * Co gracz robi tym zdarzeniem sam (zmiana decyzji MG z 03.12, etap 77a):
 * wkłada czip „Bez operacji” **z Wyposażenia** (kupuje się go do plecaka jak
 * każdy chrom — decyzja 3) i wyjmuje go z powrotem do Wyposażenia. Reszta —
 * montaż z PT, wyjęcie wszczepu, terapia — u Medyka (`CHROME_AT_MEDTECH`).
 */
function refusePlayerChrome(
  deps: RealtimeDeps,
  user: SessionUser,
  data: CpredCharacterData,
  payload: CharacterCyberwarePayload | undefined,
): void {
  if (user.role === ROLE_GM) return;
  if (payload?.action === 'install') {
    const entry = requireCyberwareEntry(deps, payload.entryId);
    if (!cyberwarePlayerPlugsIn(entry)) throw new RealtimeError('CHROME_AT_MEDTECH');
    if (payload.payment !== 'installOnly') throw new RealtimeError('CHIP_FROM_GEAR');
    return;
  }
  if (payload?.action === 'remove') {
    const row = data.cyberware.find((entry) => entry.id === payload.rowId);
    // Brak wiersza rozstrzyga wyjęcie (`ROW_NOT_FOUND`), jak u MG.
    if (!row || cyberwarePlayerPlugsIn(row)) return;
  }
  throw new RealtimeError('CHROME_AT_MEDTECH');
}

/**
 * The bill for fitting a piece of chrome (stage 23b).
 *
 * New chrome costs its price and nothing more: „Koszt operacji chirurgicznej
 * koniecznej do zainstalowania implantu jest wliczony w cenę" (s. 111). The
 * price list's own row, „Montaż znalezionej cyborgizacji" — 100 / 500 / 1000 ed
 * by where it is done (s. 375) — is for chrome pulled off a corpse, which costs
 * the ripperdoc's time and nothing else. Until 17.09.2026 a full install charged
 * both, so every new piece cost its fitting twice.
 *
 * A piece bought in the Compendium and carried to the surgeon in the backpack
 * has its operation paid for as well (`fittingPaid`, GM decision of 13.12).
 */
function installBill(
  entry: CyberwareEntry,
  payment: CharacterCyberwarePayload['payment'],
  user: SessionUser,
  fittingPaid: boolean,
): { cost: number; label: string } {
  const fitting = entry.install ? CYBERWARE_INSTALL_COST[entry.install] : 0;
  const fittingLabel = entry.install ? CYBERWARE_INSTALL_LABELS[entry.install] : 'montaż';
  if (payment === 'none') {
    // „Na koszt MG" — a gift, a job's payment in kind, a Trauma Team favour.
    if (user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
    return { cost: 0, label: `${entry.name} — bez opłaty` };
  }
  if (payment === 'installOnly') {
    if (fittingPaid) return { cost: 0, label: `${entry.name} — montaż opłacony` };
    return { cost: fitting, label: `${entry.name} — montaż (${fittingLabel})` };
  }
  const price = entryPrice(entry);
  if (price === null) throw new RealtimeError('NO_PRICE');
  return { cost: price, label: `${entry.name} — ${formatEddies(price)} ed (montaż w cenie)` };
}

/**
 * Kto operuje, po sprawdzeniu (04.09.2026) — albo nikt.
 *
 * Ripperdoc MG **nie ma karty postaci** i mieć nie musi: przy stole to zdanie
 * w opisie MG, a nie figura, więc jego stronę Testu opisuje jedna liczba.
 * Medyk gracza jest odwrotnie — jego Chirurgia stoi na karcie i tylko stamtąd
 * wolno ją czytać, bo inaczej gracz nazwałby swój własny bonus.
 */
export interface CyberwareSurgeonRoll {
  label: string;
  /** Karta Medyka — jego avatar stoi na karcie rzutu; ripperdoc MG jej nie ma. */
  characterId?: string;
  bonus: number;
  breakdown: RollBreakdownEntry[];
}

/**
 * Strona Testu montażu za Medyka z karty — TECHNIKA + Chirurgia, czytane
 * wyłącznie z jego karty. Kto może go wskazać, rozstrzyga wołający:
 * `resolveSurgeon` (ktoś, kto prowadzi obie karty) albo prośba o operację
 * z `surgery.ts` (#41, zgoda właściciela Medyka).
 */
export function surgeonRollFor(
  deps: RealtimeDeps,
  doctor: Character,
  patient: Character,
  entry: CyberwareEntry,
): CyberwareSurgeonRoll {
  // „Nie możesz sam sobie wszczepić cyborgizacji, chyba że jest to cyborgizacja
  // dostępna w galerii" (s. 226) — jedyne miejsce, w którym miejsce montażu
  // decyduje o czymś innym niż PT i cena.
  if (doctor.id === patient.id && !cyberwareAllowsSelfInstall(entry.install)) {
    throw new RealtimeError('SELF_INSTALL');
  }
  return surgeonSkillRoll(deps, doctor);
}

/**
 * TECHNIKA + Chirurgia z karty Medyka, bez pytania o pacjenta — montaż
 * (`surgeonRollFor`) i pozyskanie chromu z ciała (etap 79h2, G14: „sam sobie”
 * nie dotyczy ciała, które leży obok).
 */
export function surgeonSkillRoll(deps: RealtimeDeps, doctor: Character): CyberwareSurgeonRoll {
  const doctorData = parseCharacterData(doctor.data, deps.ctx.cpred);
  const surgery = cpredMedicineSkillLevel(doctorData, deps.ctx.cpred, 'medicine.surgery');
  // „PT montażu (Tylko Medycy)" (s. 226). Karta bez Chirurgii nie jest odmową
  // uznaniową — to ta sama Umiejętność, której podręcznik nie daje nikomu poza
  // Medykiem, a MG ma na tę operację ripperdoca.
  if (surgery < 1) throw new RealtimeError('NO_SURGERY_SKILL');
  // Etap 39: TECHNIKA **jak teraz** — operuje ta ręka, która operuje dzisiaj.
  const tech = cpredEffectiveStats(doctorData).tech;
  return {
    label: doctor.name,
    characterId: doctor.id,
    bonus: tech + surgery,
    breakdown: [
      { label: 'TECHNIKA', value: tech, kind: 'stat' },
      { label: 'Chirurgia', value: surgery, kind: 'skill' },
    ],
  };
}

/**
 * Rachunek za montaż. `payee` to Medyk-gracz z prośby o operację (#41): cała
 * kwota jedzie na jego kartę, a nie znika w sklepie.
 */
export interface CyberwareBill {
  cost: number;
  label: string;
  payee?: Character;
  /** Rodzaj wpisu w księdze pacjenta; domyślnie `cyberware` (etap 77: terapia — `therapy`). */
  kind?: 'cyberware' | 'therapy';
}

async function resolveSurgeon(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  patient: Character,
  entry: CyberwareEntry,
  surgeon: CyberwareSurgeon | undefined,
): Promise<CyberwareSurgeonRoll | null> {
  if (!surgeon || surgeon.kind === 'none') return null;
  // „Bez operacji" nie ma PT, bo nie ma czego oblać — chip wchodzi w gniazdo.
  if (!cyberwareNeedsSurgeon(entry.install)) return null;

  if (surgeon.kind === 'gm') {
    if (user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
    const skill = Math.round(surgeon.skill);
    if (!Number.isFinite(skill) || skill < 0 || skill > CYBERWARE_SURGEON_SKILL_MAX) {
      throw new RealtimeError('BAD_SURGEON');
    }
    return {
      label: 'Ripperdoc',
      bonus: skill,
      breakdown: [{ label: 'Chirurg (MG)', value: skill, kind: 'skill' }],
    };
  }

  // Medyk innego gracza nie przechodzi tędy (`CHARACTER_NOT_FOUND`) — jego
  // drogą jest prośba o operację (`cyberware:request`, #41).
  const doctor = await requireRollableCharacter(deps, campaignId, user, surgeon.characterId);
  if (doctor.campaignId !== campaignId) throw new RealtimeError('CHARACTER_NOT_FOUND');
  return surgeonRollFor(deps, doctor, patient, entry);
}

/**
 * Zapłata za montaż: pacjent płaci, a Medyk z prośby o operację (#41) dostaje
 * całość przelewem. Zwraca kartę pacjenta po zapisie.
 */
export async function payBill(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  bill: CyberwareBill,
  label: string,
): Promise<CpredCharacterData> {
  const updated = await applyBalance(
    deps,
    campaignId,
    character,
    data,
    {
      kind: bill.kind ?? 'cyberware',
      amount: -bill.cost,
      label,
      ...(bill.payee ? { counterpartyId: bill.payee.id } : {}),
    },
    user.id,
  );
  if (bill.payee) {
    // Karta Medyka czytana od nowa — między prośbą a operacją mogła się zmienić.
    const payee = await deps.ctx.prisma.character.findUnique({ where: { id: bill.payee.id } });
    if (payee) {
      await applyBalance(
        deps,
        campaignId,
        payee,
        parseCharacterData(payee.data, deps.ctx.cpred),
        {
          kind: 'transfer',
          amount: bill.cost,
          label: `od: ${character.name} · ${label}`,
          counterpartyId: character.id,
        },
        user.id,
      );
    }
  }
  return updated;
}

/**
 * Test montażu (s. 226) — jedyny rzut w tym module, którego stawką jest sprzęt,
 * a nie Człowieczeństwo.
 *
 * Zwraca id karty **porażki**, gdy operacja się nie udała, i `null`, gdy można
 * kroić dalej. Porażka jest droga i taka ma być: „jeśli Test się nie powiedzie,
 * cyborgizacja ulega zniszczeniu" — pieniądze schodzą z konta, wiersz nie
 * powstaje, a Człowieczeństwa nikt nie traci, bo nic nie zostało wszczepione.
 */
async function rollSurgery(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  input: {
    entry: CyberwareEntry;
    surgeon: CyberwareSurgeonRoll;
    bill: CyberwareBill;
    gesture: RollGesture | undefined;
    /** Etap 84a: dopisek rabatu Fixera na kartę nieudanego montażu. */
    extraNote?: string;
  },
): Promise<number | null> {
  const { entry, surgeon, bill, gesture, extraNote } = input;
  const dv = entry.install ? (CYBERWARE_INSTALL_DV[entry.install] ?? 0) : 0;
  const place = entry.install ? CYBERWARE_INSTALL_LABELS[entry.install] : '';
  const roll = rollFormula(
    {
      terms: [
        { kind: 'dice', sign: 1, count: 1, sides: 10 },
        { kind: 'modifier', sign: 1, value: surgeon.bonus },
      ],
    },
    createMixedRng(gesture?.entropy),
    { checkRule: true },
  );
  const success = roll.total > dv;
  roll.title = `Montaż — ${entry.name}`;
  roll.actor = surgeon.label;
  roll.breakdown = surgeon.breakdown;
  roll.outcome = {
    success,
    label: success ? 'Operacja udana' : 'Wszczep zniszczony',
    detail:
      `${roll.total} vs PT ${dv}${place ? ` (${place})` : ''} · ` +
      (success
        ? `pacjent: ${character.name}`
        : `pacjent: ${character.name} · cyborgizacja przepadła (s. 226)` +
          (extraNote ? ` · ${extraNote}` : '')),
  };
  if (gesture && gesture.strength > 0) roll.tossStrength = gesture.strength;
  if (gesture?.toss) roll.toss = gesture.toss;

  const messageId = await postCard(deps, campaignId, user, character, roll, {
    characterId: surgeon.characterId,
  });
  if (success) return null;

  // Rachunek płaci się i po nieudanej operacji — zapłacono za sprzęt, który
  // został na stole. Karta ekonomii mówi to wprost, żeby saldo dało się jutro
  // przeczytać bez pamiętania, co się stało.
  if (bill.cost > 0) {
    await payBill(deps, campaignId, user, character, data, bill, `${bill.label} — nieudany montaż`);
  }
  return messageId;
}

/**
 * „Montaż znalezionej cyborgizacji” (s. 375) — od etapu 48c (decyzja MG
 * z 10.10) znaleziony wszczep to wiersz Wyposażenia: z łupu, z wymiany albo
 * od MG („Do Wyposażenia” w Kompendium). Bez niego za samą robociznę nie
 * wszczepia się niczego.
 */
export function requireFoundCyberware(data: CpredCharacterData, entry: CyberwareEntry): void {
  if (!cpredGearRowOfEntry(data.gear, entry.id)) throw new RealtimeError('CYBERWARE_NOT_IN_GEAR');
}

async function installCyberware(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  payload: CharacterCyberwarePayload,
  gesture: RollGesture | undefined,
  /** Etap 79d1 (G17): Akcja czipu gracza w walce — po odmowach, przed skutkiem. */
  spendAction?: (name: string) => Promise<void>,
): Promise<{ messageId: number }> {
  const entry = requireCyberwareEntry(deps, payload.entryId);
  if (data.cyberware.length >= ITEM_ROWS_MAX) throw new RealtimeError('TOO_MANY_ROWS');

  // Czy w tym ciele jest jeszcze gdzie to wszczepić (s. 111). Do 04.09.2026 był
  // to wyłącznie czerwony chip na karcie: `cyberwareCapacity` liczyło brakującą
  // podstawę i zajęte gniazda, a montaż wchodził mimo to. MG idzie dalej — tak
  // samo jak przy blokadach ruchu i progach sklepu — ale karta to zapisuje,
  // żeby „skąd on ma trzecie cyberoko?" miało jutro odpowiedź.
  const bodySlot = requireInstallBodySlot(entry, payload.bodySlot);
  // Etap 79d1 (G8): Rana Krytyczna w pudełku — MG przechodzi, karta zapisuje.
  const refusal = cyberwareInstallRefusal(data.cyberware, entry, bodySlot, data.criticalInjuries);
  if (refusal && user.role !== ROLE_GM) throw new RealtimeError(refusal);

  // Od etapu 77 tędy montuje wyłącznie MG — także bez Testu i ripperdokiem.
  const surgeon = await resolveSurgeon(deps, campaignId, user, character, entry, payload.surgeon);

  // Money is checked before the dice: a refusal after the roll would mean the
  // table watched somebody lose Humanity to an operation that never happened.
  const fromGear = payload.payment === 'installOnly';
  // Sztuka z opłaconym montażem idzie pierwsza — MG nie wybiera tu wiersza.
  const fittingPaid =
    fromGear &&
    data.gear.some((row) => row.compendiumId === entry.id && !row.dirty && row.fittingPaid);
  const bill = installBill(entry, payload.payment, user, fittingPaid);
  if (data.eddies < bill.cost) throw new RealtimeError('NOT_ENOUGH_EDDIES');
  if (fromGear) requireFoundCyberware(data, entry);
  const skillId = requireChipSkill(deps, user, data, entry, payload.skillId, fromGear);
  // Etap 79e2: broń albo dek do wbudowania — obowiązkowe także u MG (decyzja z 05.12).
  const builtIn = await requireBuiltIn(deps, campaignId, data, entry, payload.builtInRowId);
  if (spendAction) await spendAction(entry.name);

  return performInstall(deps, campaignId, user, character, data, {
    entry,
    surgeon,
    bill,
    gesture,
    refusal,
    fromGear,
    ...(fittingPaid ? { fittingPaid: true, extraNote: FITTING_PAID_NOTE } : {}),
    ...(bodySlot ? { bodySlot } : {}),
    ...(skillId ? { skillId } : {}),
    ...(builtIn ? { builtIn } : {}),
  });
}

/**
 * Katalog rzeczy, które wszczep wbudowuje w rękę (etap 79e2): wpisy kampanii
 * (z własnymi MG) i broń wiersza tak, jak ją widzi stół (`cpredRowWeapon`).
 */
export function builtInLookupOf(
  deps: RealtimeDeps,
  entryOf: (id: string) => CompendiumEntry | undefined,
): CpredChromeBuiltInLookup {
  const weaponTypeById = deps.ctx.compendium.weaponTypeById;
  return {
    entryOf,
    resolveWeaponRow: (row) => {
      const entry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
      return entry && isWeaponEntry(entry)
        ? cpredRowWeapon(resolveWeapon(entry, { weaponTypeById }), row)
        : null;
    },
  };
}

/** Wybór rzeczy do wbudowania — źródło i katalog dla `performInstall`; `undefined`, gdy wszczep nic nie niesie. */
export function builtInChoice(
  data: CpredCharacterData,
  entry: CyberwareEntry,
  lookup: CpredChromeBuiltInLookup,
  raw: unknown,
): { source: string; lookup: CpredChromeBuiltInLookup } | undefined {
  const builtIn = cpredChromeBuiltInFor(data, entry, lookup);
  const choice = cpredChromeBuiltInChoice(builtIn, raw);
  if (!choice.ok) throw new RealtimeError(choice.error);
  return choice.source === undefined ? undefined : { source: choice.source, lookup };
}

async function requireBuiltIn(
  deps: RealtimeDeps,
  campaignId: string,
  data: CpredCharacterData,
  entry: CyberwareEntry,
  raw: unknown,
): Promise<{ source: string; lookup: CpredChromeBuiltInLookup } | undefined> {
  const piece = { compendiumId: entry.id, name: entry.name };
  if (!cpredChromeCarrierSpecOf(piece) && !cpredIsCyberdeckPiece(piece)) {
    return builtInChoice(
      data,
      entry,
      builtInLookupOf(deps, () => undefined),
      raw,
    );
  }
  const catalog = await shopCatalogFor(deps, campaignId);
  return builtInChoice(data, entry, builtInLookupOf(deps, catalog.entryOf), raw);
}

/**
 * Wbudowanie po udanym montażu (etap 79e2): broń z listy przechodzi w wiersz
 * cyberbroni, dek podpina się na stałe z gniazdem więcej. Zwraca też zdanie
 * na kartę czatu.
 */
function mountBuiltIn(
  data: CpredCharacterData,
  rowId: string,
  builtIn: { source: string; lookup: CpredChromeBuiltInLookup },
): { data: CpredCharacterData; line: string } {
  const row = data.cyberware.find((piece) => piece.id === rowId);
  if (row && cpredChromeCarrierSpecOf(row)) {
    const weapon = data.weapons.find((candidate) => candidate.id === builtIn.source);
    const mounted = cpredMountChromeCarrier(
      data,
      rowId,
      builtIn.source,
      builtIn.lookup.resolveWeaponRow,
    );
    if (!mounted.ok) throw new RealtimeError(mounted.error);
    return {
      data: normalizeCharacterData(mounted.data),
      line: `w ręce: ${weapon?.name ?? 'broń'}`,
    };
  }
  const deck = cpredBuildInDeck(data, rowId, builtIn.source, builtIn.lookup.entryOf, nextRowId);
  if (!deck.ok) throw new RealtimeError(deck.error);
  const built = deck.data.cyberdeck;
  return {
    data: deck.data,
    line: built ? `w ręce: ${built.name} (${built.slots} gniazd)` : 'dek w ręce',
  };
}

/**
 * Umiejętność czipu do montażu (etap 79d2, B8 — decyzja MG z 04.12: wybór
 * przed zapłatą). Gracz wkładający Czip Umiejętności musi ją nazwać, chyba że
 * czip z Wyposażenia ma ją już nagraną; MG może pominąć (nazwie ją potem
 * w panelu szczegółów). Wybrana Umiejętność przy czipie z plecaka musi
 * pasować do czipu nagranego na nią albo do pustego.
 */
export function requireChipSkill(
  deps: RealtimeDeps,
  user: SessionUser,
  data: CpredCharacterData,
  entry: CyberwareEntry,
  raw: unknown,
  fromGear: boolean,
): string | undefined {
  const skillId = readChipSkill(deps, raw);
  if (fromGear && skillId && !chipGearRow(data, entry, skillId)) {
    throw new RealtimeError('CYBERWARE_NOT_IN_GEAR');
  }
  if (user.role !== ROLE_GM && cpredIsSkillChip(entry)) {
    const resolved =
      skillId ?? (fromGear ? chipGearRow(data, entry, undefined)?.skillId : undefined);
    if (!resolved) throw new RealtimeError('CHIP_SKILL_REQUIRED');
  }
  return skillId;
}

/** Umiejętność czipu z ładunku — nieznana to błąd żądania, brak to brak. */
function readChipSkill(deps: RealtimeDeps, raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string' || !deps.ctx.cpred.skillIds.has(raw)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  return raw;
}

/** Dopisek karty montażu, za który zapłacono już przy zakupie albo oczyszczeniu. */
export const FITTING_PAID_NOTE = 'montaż opłacony wcześniej';

/**
 * Sztuka wpisu z Wyposażenia do montażu. Ulepszona idzie pierwsza (gracz,
 * który zapłacił Technikowi, nie wszczepia przez pomyłkę zwykłej z tego samego
 * stosu). Etap 79d1 (B4): przy Czipie Umiejętności z wybraną Umiejętnością —
 * czip nagrany na nią, a bez takiego świeży, jeszcze bez Umiejętności.
 */
function chipGearRow(
  data: CpredCharacterData,
  entry: CyberwareEntry,
  skillId: string | undefined,
  /** `true` / `false` — tylko sztuki z opłaconym montażem albo bez; brak — każda. */
  fittingPaid?: boolean,
): CpredCharacterData['gear'][number] | undefined {
  const rows = data.gear.filter(
    (row) =>
      row.compendiumId === entry.id &&
      !row.ammo &&
      !row.dirty &&
      (fittingPaid === undefined || (row.fittingPaid === true) === fittingPaid),
  );
  const pool = skillId
    ? [
        ...rows.filter((row) => row.skillId === skillId),
        ...rows.filter((row) => row.skillId === undefined),
      ]
    : rows;
  // Ulepszona sztuka idzie przed zwykłą, a najpierw ta, która obniża UC.
  return (
    pool.find((row) => row.upgrade === 'humanity') ?? pool.find((row) => row.upgrade) ?? pool[0]
  );
}

/**
 * Sam montaż, po wszystkich pytaniach „czy wolno" i „czy stać": Test montażu,
 * Utrata Człowieczeństwa, zapłata i karty czatu. Wspólny dla montażu
 * z Kompendium i prośby o operację (#41).
 */
export async function performInstall(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  input: {
    entry: CyberwareEntry;
    surgeon: CyberwareSurgeonRoll | null;
    bill: CyberwareBill;
    gesture: RollGesture | undefined;
    refusal: ReturnType<typeof cyberwareInstallRefusal>;
    /**
     * Znaleziony wszczep (etap 48c) schodzi z Wyposażenia — także przy
     * nieudanym Teście montażu, bo „cyborgizacja ulega zniszczeniu” (s. 226).
     */
    fromGear?: boolean;
    /**
     * MG 13.12: z Wyposażenia schodzi sztuka z opłaconym montażem (`true`) albo
     * bez (`false`) — ta, za którą policzono rachunek. Brak — dowolna.
     */
    fittingPaid?: boolean;
    /** Etap 76a: pudełko sylwetki, w które idzie wszczep — zapisane na wierszu. */
    bodySlot?: CyberwareBodySlot;
    /**
     * Etap 79d1 (B4): Umiejętność Czipu Umiejętności — wybrana przy montażu
     * albo zapisana na czipie z Wyposażenia (ta wygrywa).
     */
    skillId?: string;
    /**
     * Etap 79e2 (G3a, REK-03): broń albo dek do wbudowania w rękę — po udanym
     * Teście; przy porażce zostają w Wyposażeniu.
     */
    builtIn?: { source: string; lookup: CpredChromeBuiltInLookup };
    /**
     * Etap 84a: dodatkowa łata zapisywana z zabiegiem (np. czyszczenie targu
     * Fixera i `counterHaggle` przy zakupie z półki — także przy porażce Testu).
     */
    sheetPatch?: Partial<CpredCharacterData>;
    /** Etap 84a: dopisek rabatu Fixera na kartę czatu. */
    extraNote?: string;
  },
): Promise<{ messageId: number; failed: boolean }> {
  const { entry, surgeon, bill, gesture, refusal, extraNote } = input;
  const hasSheetPatch = input.sheetPatch !== undefined && Object.keys(input.sheetPatch).length > 0;
  if (hasSheetPatch) data = mergeCharacterData(data, input.sheetPatch!);
  /** Stempel Ulepszania ze znalezionej sztuki — czytany przy UC i jadący do ciała. */
  let stamp: CpredUpgradeStamp = {};
  let skillId = input.skillId;
  if (input.fromGear) {
    const found = chipGearRow(data, entry, input.skillId, input.fittingPaid);
    const taken = found ? cpredTakeOneGear(data, found.id) : null;
    if (!taken) throw new RealtimeError('CYBERWARE_NOT_IN_GEAR');
    data = taken.data;
    stamp = cpredUpgradeStampOf(found);
    if (found?.skillId) skillId = found.skillId;
  }
  if (surgeon) {
    const failed = await rollSurgery(deps, campaignId, user, character, data, {
      entry,
      surgeon,
      bill,
      gesture,
      ...(extraNote ? { extraNote } : {}),
    });
    if (failed !== null) {
      // Bez rachunku `rollSurgery` niczego nie zapisuje — a zniszczony wszczep
      // albo zużyty targ i tak muszą zejść z karty.
      if ((input.fromGear || hasSheetPatch) && bill.cost <= 0) {
        await saveSheet(deps, campaignId, character, data);
      }
      return { messageId: failed, failed: true };
    }
  }

  // Etap 79d1 (B4, #92): czip, za który ta postać już zapłaciła UC, wchodzi
  // ponownie bez rzutu (s. 359, FAQ) — pamięć po wpisie, a Czip Umiejętności
  // po wpisie i Umiejętności (decyzja MG z 04.12).
  const chipKey = cpredChipKey({
    name: entry.name,
    compendiumId: entry.id,
    ...(entry.chip ? { chip: true } : {}),
    ...(skillId ? { skillId } : {}),
  });
  const known = chipKey !== null && data.knownChips.includes(chipKey);
  const { loss, result, notation, reduced } = known
    ? rollHumanityLoss(
        { ...entry, humanityLoss: undefined, humanityLossFixed: 0 },
        gesture?.entropy,
      )
    : rollHumanityLoss(entry, gesture?.entropy, stamp.upgrade);
  const fitted: CpredCyberwareRow = {
    id: nextRowId(),
    name: entry.name,
    notes: '',
    compendiumId: entry.id,
    ...(entry.install ? { install: entry.install } : {}),
    ...cyberwareInstallationFrom(entry),
    ...(input.bodySlot ? { bodySlot: input.bodySlot } : {}),
    ...(skillId ? { skillId } : {}),
    humanityLoss: loss,
  };
  // 16.12: „tylko raz” (s. 148) dotyczy wszczepu, nie wiersza — stempel wchodzi
  // z nim do ciała, a „Dodatkowe gniazdo” wraca po wyjęciu i ponownym montażu.
  const row = stamp.upgrade
    ? cpredApplyItemUpgrade(fitted, stamp.upgrade, stamp.upgradeAmmoId)
    : fitted;
  // The patch carries both halves at once on purpose: `mergeCharacterData`
  // clamps the pool against the ceiling, and the ceiling has just moved.
  let withRow = mergeCharacterData(data, {
    cyberware: [...data.cyberware, row],
    humanityCurrent: data.humanityCurrent - loss,
    ...(chipKey !== null && !known ? { knownChips: [...data.knownChips, chipKey] } : {}),
  });
  let builtInLine = '';
  if (input.builtIn) {
    const mounted = mountBuiltIn(withRow, row.id, input.builtIn);
    withRow = mounted.data;
    builtInLine = `${mounted.line} · `;
  }
  // One write for the chrome and the money — `applyBalance` saves the sheet it
  // is handed, so a paid-for implant cannot end up on nobody's card.
  let updated = withRow;
  if (bill.cost > 0) {
    updated = await payBill(deps, campaignId, user, character, withRow, bill, bill.label);
  } else {
    await saveSheet(deps, campaignId, character, withRow);
  }

  result.title = `Utrata Człowieczeństwa — ${entry.name}`;
  result.actor = character.name;
  // No `breakdown`: it is a list of *modifiers*, and this roll has none — the
  // family belongs in the verdict line, where it reads as a word rather than
  // as „Cybersynapsy +0".
  result.outcome = {
    success: true,
    label: loss > 0 ? `−${loss} Człowieczeństwa` : 'Bez utraty Człowieczeństwa',
    detail:
      (entry.type ? `${CYBERWARE_TYPE_LABELS[entry.type]} · ` : '') +
      (known ? 'znany czip — UC tylko przy pierwszym użyciu (s. 359) · ' : '') +
      builtInLine +
      (reduced ? `Łagodniejsza cyborgizacja: ${entry.humanityLoss} → ${notation} · ` : '') +
      (entry.humanityLossHalved === true ? `${notation} / 2 w górę · ` : '') +
      (bill.cost > 0 ? `${formatEddies(bill.cost)} ed · ` : '') +
      (extraNote ? `${extraNote} · ` : '') +
      // Odmowa, przez którą MG przeszedł, zostaje na karcie — inaczej jedynym
      // śladem po trzecim cyberoku byłaby pamięć stołu.
      (refusal ? `${cyberwareInstallRefusalMessage(refusal, input.bodySlot)} (montaż MG) · ` : '') +
      humanityLine(updated),
  };
  const messageId = await postCard(deps, campaignId, user, character, result);
  return { messageId, failed: false };
}

async function removeCyberware(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  payload: CharacterCyberwarePayload,
  /** Gracz wyjmuje czip do Wyposażenia; „Usuń wszczep” MG wiersz kasuje. */
  toGear: boolean,
  /** Etap 79d1 (G17): Akcja czipu gracza w walce — po sprawdzeniu wiersza. */
  spendAction?: (name: string) => Promise<void>,
): Promise<{ messageId: number }> {
  if (spendAction) {
    const row = data.cyberware.find((entry) => entry.id === payload.rowId);
    if (!row) throw new RealtimeError('ROW_NOT_FOUND');
    await spendAction(row.name);
  }
  return performRemoval(deps, campaignId, user, character, data, payload.rowId, {
    toGear,
    bill: null,
  });
}

/**
 * Wyjęcie wszczepu — „Usuń wszczep” MG (wiersz znika) albo u Medyka (etap 77:
 * wiersz wraca do Wyposażenia jako znaleziony wszczep, płaci się robociznę
 * s. 375 na kartę Medyka). Bez Testu: podręcznik go nie podaje.
 */
export async function performRemoval(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  rowId: unknown,
  options: { toGear: boolean; bill: CyberwareBill | null },
): Promise<{ messageId: number }> {
  if (typeof rowId !== 'string' || rowId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const row = data.cyberware.find((entry) => entry.id === rowId);
  if (!row) throw new RealtimeError('ROW_NOT_FOUND');
  const { bill } = options;
  if (bill && data.eddies < bill.cost) throw new RealtimeError('NOT_ENOUGH_EDDIES');

  // Pulling the hardware raises the ceiling; it does **not** hand back the
  // points it cost. „Człowieczeństwa nie da się całkowicie odzyskać, nie
  // usuwając cyborgizacji" (s. 230) — removal makes the therapy worth paying
  // for, it is not the therapy.
  // Etap 79d1 (B4): wyjęty czip zostaje w pamięci karty — także taki, któremu
  // Umiejętność nazwano dopiero po montażu.
  const chipKey = cpredChipKey(row);
  // Etap 79e2: broń wbudowana wraca do listy broni sama (normalizacja karty),
  // a dek z Cyberdeku się psuje — Programy lądują w Wyposażeniu (s. 364).
  const carried = data.weapons.find((weapon) => weapon.id === cpredChromeWeaponRowId(row.id));
  const builtInNote =
    cpredChromeCarrierSpecOf(row) && carried ? `Broń wraca do Wyposażenia: ${carried.name} · ` : '';
  const deckGone = cpredDestroyBuiltInDeck(data, row.id, nextRowId);
  if (!deckGone.ok) throw new RealtimeError(deckGone.error);
  const deckNote = deckGone.destroyed
    ? `Dek ${deckGone.destroyed} zniszczony — Programy w Wyposażeniu · `
    : '';
  data = deckGone.data;
  let updated = mergeCharacterData(data, {
    cyberware: data.cyberware.filter((entry) => entry.id !== rowId),
    ...(chipKey !== null && !data.knownChips.includes(chipKey)
      ? { knownChips: [...data.knownChips, chipKey] }
      : {}),
  });
  if (options.toGear) {
    // Wyjęty wszczep to znaleziony wszczep (etap 48c): leży w plecaku, da się
    // go sprzedać, oddać albo wszczepić z powrotem za robociznę. Stempel
    // Ulepszania jedzie z nim, a Czip Umiejętności — z Umiejętnością w nazwie
    // (etap 79d2, B8: „Czip Umiejętności (Medycyna)” w Wyposażeniu i w Wymianie).
    const skillName = row.skillId
      ? deps.ctx.cpred.skills.find((skill) => skill.id === row.skillId)?.name
      : undefined;
    const landed = cpredLandInGear(
      updated,
      [
        {
          id: nextRowId(),
          name: skillName ? `${row.name} (${skillName})` : row.name,
          notes: '',
          qty: 1,
          ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
          ...cpredUpgradeStampOf(row),
          // Etap 79d1 (B4): Czip Umiejętności pamięta, na co go nagrano.
          ...(row.skillId ? { skillId: row.skillId } : {}),
        },
      ],
      nextRowId,
    );
    if (!landed) throw new RealtimeError('TOO_MANY_ROWS');
    updated = landed;
  }
  if (bill && bill.cost > 0) {
    updated = await payBill(deps, campaignId, user, character, updated, bill, bill.label);
  } else {
    await saveSheet(deps, campaignId, character, updated);
  }

  // A card with no dice: removal is surgery, not a roll — but it belongs on the
  // chat next to the install it undoes, and the roll card is the only shape the
  // chat has for „this happened to this character".
  const result: RollResult = {
    notation: '',
    terms: [],
    total: 0,
    criticalDamage: false,
    title: `Usunięcie cyborgizacji — ${row.name}`,
    actor: character.name,
    outcome: {
      success: true,
      label: options.toGear ? 'Wszczep wyjęty do Wyposażenia' : 'Wszczep usunięty',
      detail:
        (bill?.payee ? `${bill.payee.name} · ` : '') +
        (bill && bill.cost > 0 ? `${formatEddies(bill.cost)} ed · ` : '') +
        builtInNote +
        deckNote +
        `Maksymalne Człowieczeństwo wraca · ${humanityLine(updated)}`,
    },
  };
  const messageId = await postCard(deps, campaignId, user, character, result);
  return { messageId };
}

async function runTherapy(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  payload: CharacterCyberwarePayload,
  gesture: RollGesture | undefined,
): Promise<{ messageId: number }> {
  if (!isHumanityTherapy(payload.therapy)) throw new RealtimeError('BAD_REQUEST');
  const therapy = HUMANITY_THERAPY_DEFINITIONS[payload.therapy];
  // A week of a Medtech's time has a price (s. 375), and like the operation it
  // is checked before the dice. `none` is the GM waiving it.
  const cost = payload.payment === 'none' ? 0 : therapy.cost;
  if (payload.payment === 'none' && user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
  const { messageId } = await performTherapy(deps, campaignId, user, character, data, {
    therapy: payload.therapy,
    bill: { cost, label: therapy.label, kind: 'therapy' },
    test: null,
    gesture,
  });
  return { messageId };
}

/**
 * Strona Testu terapii (s. 230) za Medyka z karty — TECHNIKA + Technologia
 * Medyczna, czytane wyłącznie z jego karty (etap 77). Bez tej Umiejętności
 * Medyk terapii nie prowadzi (decyzja MG z 03.12).
 */
export function medtechRollFor(
  deps: RealtimeDeps,
  doctor: Character,
  patient: Character,
): CyberwareSurgeonRoll {
  if (doctor.id === patient.id) throw new RealtimeError('SELF_INSTALL');
  const doctorData = parseCharacterData(doctor.data, deps.ctx.cpred);
  const medtech = cpredMedicineSkillLevel(doctorData, deps.ctx.cpred, 'medicine.medtech');
  if (medtech < 1) throw new RealtimeError('NO_MEDTECH_SKILL');
  const tech = cpredEffectiveStats(doctorData).tech;
  return {
    label: doctor.name,
    characterId: doctor.id,
    bonus: tech + medtech,
    breakdown: [
      { label: 'TECHNIKA', value: tech, kind: 'stat' },
      { label: 'Technologia Medyczna', value: medtech, kind: 'skill' },
    ],
  };
}

/**
 * Tydzień terapii (s. 230): pula wraca o 2k6 / 4k6, nigdy ponad sufit.
 *
 * Z `test` (etap 77, terapia u Medyka) najpierw pada Test Technologii
 * Medycznej z karty Medyka przeciw PT terapii — porażka zostawia
 * Człowieczeństwo w miejscu, a pieniądze i tak schodzą (tydzień pracy się
 * odbył). Bez `test` — terapia MG, jak od etapu 23a.
 */
export async function performTherapy(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
  input: {
    therapy: HumanityTherapy;
    bill: CyberwareBill;
    test: CyberwareSurgeonRoll | null;
    gesture: RollGesture | undefined;
  },
): Promise<{ messageId: number; failed: boolean }> {
  const therapy = HUMANITY_THERAPY_DEFINITIONS[input.therapy];
  const { bill, gesture } = input;
  if (data.eddies < bill.cost) throw new RealtimeError('NOT_ENOUGH_EDDIES');
  const parsed = parseRollNotation(therapy.notation);
  if (!parsed.ok) throw new RealtimeError('BAD_NOTATION');

  if (input.test) {
    const check = rollFormula(
      {
        terms: [
          { kind: 'dice', sign: 1, count: 1, sides: 10 },
          { kind: 'modifier', sign: 1, value: input.test.bonus },
        ],
      },
      createMixedRng(gesture?.entropy),
      { checkRule: true },
    );
    const success = check.total > therapy.dv;
    check.title = `Terapia — ${therapy.label}`;
    check.actor = input.test.label;
    check.breakdown = input.test.breakdown;
    check.outcome = {
      success,
      label: success ? 'Terapia udana' : 'Terapia nieudana',
      detail:
        `${check.total} vs PT ${therapy.dv} · pacjent: ${character.name}` +
        (success ? '' : ' · Człowieczeństwo nie wraca, zapłata przepada'),
    };
    const messageId = await postCard(deps, campaignId, user, character, check, {
      characterId: input.test.characterId,
    });
    if (!success) {
      if (bill.cost > 0) {
        await payBill(deps, campaignId, user, character, data, bill, `${bill.label} — nieudana`);
      }
      return { messageId, failed: true };
    }
  }

  const result = rollFormula(parsed.formula, createMixedRng(gesture?.entropy), {
    checkRule: false,
  });
  const before = data.humanityCurrent;
  const healed = mergeCharacterData(data, { humanityCurrent: before + result.total });
  let updated = healed;
  if (bill.cost > 0) {
    updated = await payBill(deps, campaignId, user, character, healed, bill, bill.label);
  } else {
    await saveSheet(deps, campaignId, character, healed);
  }
  const regained = updated.humanityCurrent - before;

  result.title = `Terapia — ${therapy.label}`;
  result.actor = character.name;
  result.outcome = {
    success: true,
    label: `+${regained} Człowieczeństwa`,
    detail:
      (regained < result.total ? 'osiągnięto maksimum · ' : '') +
      (input.test ? '' : `PT Technologii medycznej ${therapy.dv} · `) +
      (bill.cost > 0 ? `${formatEddies(bill.cost)} ed · ` : '') +
      humanityLine(updated),
  };
  const messageId = await postCard(deps, campaignId, user, character, result);
  return { messageId, failed: false };
}

/** Pozyskanie trwa 4 h pracy; nieudane zabiera Medykowi 2 h (s. 226). */
const HARVEST_MINUTES = 240;
const HARVEST_FAILED_MINUTES = 120;

/**
 * Pozyskanie chromu z ciała (etap 79h2, G14; decyzje MG z 05.12) — Medyk
 * z Chirurgią przy ciele NPC-a, który leży albo nie żyje. Test TECHNIKA +
 * Chirurgia o PT montażu tego wszczepu (s. 226); sukces — wszczep do
 * Wyposażenia zamawiającego (`recipient`), porażka — wszczep zniszczony.
 * Wiersz schodzi z ciała w obu wypadkach. Rachunek (robocizna jak montaż,
 * Medyk-NPC) płaci się i przy porażce, jak przy montażu. Karta rzutu niesie
 * czas pracy dla MG (`clock`: 4 h, przy porażce 2 h).
 *
 * Broń wbudowana wraca do broni ciała (normalizacja), dek z Cyberdeku się
 * psuje, a zawartość schowka wypada do Wyposażenia ciała — wszystko to
 * zostaje w łupie.
 */
export async function performHarvest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  input: {
    body: Character;
    bodyName: string;
    bodyRowId: string;
    recipient: Character;
    recipientData: CpredCharacterData;
    surgeon: CyberwareSurgeonRoll;
    dv: number | null;
    place: string | undefined;
    bill: CyberwareBill;
  },
): Promise<{ messageId: number; failed: boolean }> {
  const { body, bodyName, recipient, surgeon, dv, place, bill } = input;
  // Ciało czytane od nowa — między ofertą a zabiegiem ktoś mógł je przeszukać.
  const fresh = await deps.ctx.prisma.character.findUnique({ where: { id: body.id } });
  if (!fresh) throw new RealtimeError('CHARACTER_NOT_FOUND');
  let bodyData = parseCharacterData(fresh.data, deps.ctx.cpred);
  const row = bodyData.cyberware.find((entry) => entry.id === input.bodyRowId);
  if (!row) throw new RealtimeError('ROW_NOT_FOUND');
  if (input.recipientData.eddies < bill.cost) throw new RealtimeError('NOT_ENOUGH_EDDIES');

  let success = true;
  const roll =
    dv === null
      ? null
      : rollFormula(
          {
            terms: [
              { kind: 'dice', sign: 1, count: 1, sides: 10 },
              { kind: 'modifier', sign: 1, value: surgeon.bonus },
            ],
          },
          createMixedRng(undefined),
          { checkRule: true },
        );
  if (roll) success = roll.total > dv!;

  // Ciało traci wiersz zawsze — wycięty albo zniszczony.
  const deckGone = cpredDestroyBuiltInDeck(bodyData, row.id, nextRowId);
  if (!deckGone.ok) throw new RealtimeError(deckGone.error);
  bodyData = mergeCharacterData(deckGone.data, {
    cyberware: deckGone.data.cyberware.filter((entry) => entry.id !== row.id),
  });
  await saveSheet(deps, campaignId, fresh, bodyData);

  let updated = input.recipientData;
  if (success) {
    const skillName = row.skillId
      ? deps.ctx.cpred.skills.find((skill) => skill.id === row.skillId)?.name
      : undefined;
    const landed = cpredLandInGear(
      updated,
      [
        {
          id: nextRowId(),
          name: skillName ? `${row.name} (${skillName})` : row.name,
          notes: '',
          qty: 1,
          ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
          ...cpredUpgradeStampOf(row),
          ...(row.skillId ? { skillId: row.skillId } : {}),
        },
      ],
      nextRowId,
    );
    if (!landed) throw new RealtimeError('TOO_MANY_ROWS');
    updated = landed;
  }
  if (bill.cost > 0) {
    updated = await payBill(
      deps,
      campaignId,
      user,
      recipient,
      updated,
      bill,
      success ? bill.label : `${bill.label} — wszczep zniszczony`,
    );
  } else if (success) {
    await saveSheet(deps, campaignId, recipient, updated);
  }

  const detail =
    `ciało: ${bodyName} · ` +
    (success ? `do Wyposażenia: ${recipient.name}` : 'cyborgizacja zniszczona (s. 226)') +
    (bill.cost > 0 ? ` · ${formatEddies(bill.cost)} ed` : '');
  const result: RollResult = roll ?? {
    notation: '',
    terms: [],
    total: 0,
    criticalDamage: false,
  };
  result.title = `Pozyskanie z ciała — ${row.name}`;
  result.actor = surgeon.label;
  if (roll) result.breakdown = surgeon.breakdown;
  result.outcome = {
    success,
    label: success ? 'Wszczep wyjęty z ciała' : 'Wszczep zniszczony',
    detail: roll ? `${roll.total} vs PT ${dv}${place ? ` (${place})` : ''} · ${detail}` : detail,
  };
  result.clock = {
    minutes: success ? HARVEST_MINUTES : HARVEST_FAILED_MINUTES,
    label: `Pozyskanie chromu: ${row.name}`,
  };
  const messageId = await postCard(deps, campaignId, user, recipient, result, {
    characterId: surgeon.characterId,
  });
  return { messageId, failed: !success };
}

/**
 * Strona Testu oczyszczenia (etap 80) — TECHNIKA + Cyberinżynieria z karty
 * Medyka. Cyberinżynieria to zwykła Umiejętność, więc Medyk bez niej rzuca
 * samą TECHNIKĄ (podręcznik nie zamyka jej przed nikim).
 */
export function cybertechRollFor(deps: RealtimeDeps, doctor: Character): CyberwareSurgeonRoll {
  const doctorData = parseCharacterData(doctor.data, deps.ctx.cpred);
  const level = cpredSkillLevel(doctorData, CPRED_CLEAN_SKILL_ID);
  const tech = cpredEffectiveStats(doctorData).tech;
  const name =
    deps.ctx.cpred.skills.find((skill) => skill.id === CPRED_CLEAN_SKILL_ID)?.name ??
    'Cyberinżynieria';
  return {
    label: doctor.name,
    characterId: doctor.id,
    bonus: tech + level,
    breakdown: [
      { label: 'TECHNIKA', value: tech, kind: 'stat' },
      { label: name, value: level, kind: 'skill' },
    ],
  };
}

/**
 * Oczyszczenie chromu wyciętego w terenie (etap 80, decyzje MG z 09.12) —
 * usługa okna Medyka. Test TECHNIKA + Cyberinżynieria o PT montażu: sukces
 * zdejmuje z jednej sztuki znak „brudny”, porażka ją niszczy. Rachunek
 * (połowa robocizny, MG 13.12) płaci się i przy porażce; oczyszczona sztuka ma
 * montaż już opłacony (`fittingPaid`). Karta rzutu niesie czas pracy dla MG (~1 h).
 */
export async function performClean(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  input: {
    patient: Character;
    patientData: CpredCharacterData;
    gearRowId: string;
    surgeon: CyberwareSurgeonRoll;
    dv: number | null;
    place: string | undefined;
    bill: CyberwareBill;
  },
): Promise<{ messageId: number; failed: boolean }> {
  const { patient, surgeon, dv, place, bill } = input;
  const row = input.patientData.gear.find((entry) => entry.id === input.gearRowId);
  if (!row || !row.dirty) throw new RealtimeError('ROW_NOT_FOUND');
  if (input.patientData.eddies < bill.cost) throw new RealtimeError('NOT_ENOUGH_EDDIES');

  const roll =
    dv === null
      ? null
      : rollFormula(
          {
            terms: [
              { kind: 'dice', sign: 1, count: 1, sides: 10 },
              { kind: 'modifier', sign: 1, value: surgeon.bonus },
            ],
          },
          createMixedRng(undefined),
          { checkRule: true },
        );
  const success = roll ? roll.total > dv! : true;

  // Jedna sztuka schodzi ze stosu brudnych — czysta wraca, zniszczona nie.
  const taken = cpredTakeOneGear(input.patientData, row.id);
  if (!taken) throw new RealtimeError('ROW_NOT_FOUND');
  let updated = taken.data;
  if (success) {
    const { dirty: _dirty, ...clean } = taken.row;
    const landed = cpredLandInGear(
      updated,
      [{ ...clean, id: nextRowId(), fittingPaid: true }],
      nextRowId,
    );
    if (!landed) throw new RealtimeError('TOO_MANY_ROWS');
    updated = landed;
  }
  if (bill.cost > 0) {
    updated = await payBill(
      deps,
      campaignId,
      user,
      patient,
      updated,
      bill,
      success ? bill.label : `${bill.label} — wszczep zniszczony`,
    );
  } else {
    await saveSheet(deps, campaignId, patient, updated);
  }

  const detail =
    (success ? `gotowe do montażu w cenie: ${patient.name}` : 'cyborgizacja zniszczona') +
    (bill.cost > 0 ? ` · ${formatEddies(bill.cost)} ed` : '');
  const result: RollResult = roll ?? { notation: '', terms: [], total: 0, criticalDamage: false };
  result.title = `Oczyszczenie — ${row.name}`;
  result.actor = surgeon.label;
  if (roll) result.breakdown = surgeon.breakdown;
  result.outcome = {
    success,
    label: success ? 'Wszczep oczyszczony i aktywny' : 'Wszczep zniszczony',
    detail: roll ? `${roll.total} vs PT ${dv}${place ? ` (${place})` : ''} · ${detail}` : detail,
  };
  result.clock = { minutes: CPRED_CLEAN_MINUTES, label: `Oczyszczenie chromu: ${row.name}` };
  const messageId = await postCard(deps, campaignId, user, patient, result, {
    characterId: surgeon.characterId,
  });
  return { messageId, failed: !success };
}
