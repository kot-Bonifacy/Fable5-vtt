import type {
  CpredAmmoCheck,
  CpredAmmoProfile,
  CpredCharacterData,
  CpredRegistry,
  CpredTimedInjury,
  DamageLogEntry,
  RollForcedCheck,
  TokenHp,
} from '@vtt/shared';
import {
  CPRED_EMP_STATUS_ID,
  cpredAmmoCheckOutcome,
  cpredAmmoGuard,
  createDefaultCharacterData,
  cpredCheckBase,
  CPRED_BLINDED_STATUS_ID,
  cpredEmpBlind,
  cpredEmpDraw,
  cpredEmpOffWith,
  cpredEmpRowLabel,
  criticalInjuryNames,
  describeAmmoFailure,
  formatMetres,
  parseCharacterData,
  parseRollNotation,
  rollFormula,
  tokenTableName,
} from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import {
  applyForcedFailureToSheet,
  applyForcedFailureToTokenHp,
  describeSheetTimer,
  sheetExpiryRound,
  sheetWoundStatuses,
  writeSheetStatusDisabled,
  writeSheetStatusTimer,
  type SheetForcedFailure,
} from '../sheets.js';
import { chatFigure } from './chat-figure.js';
import { buildCompendiumSync } from './compendium.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { INCLUDE_CHAT_NAMES, broadcastRedactedChatMessage, toChatMessageView } from './chat-io.js';
import { emitCombatOfScene } from './combat-view.js';
import { createMixedRng } from './dice-rng.js';
import { statusName } from '../statuses.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { emitTokensById, emitTokensOfCharacter } from './tokens/emit.js';
import { oweCarryToToken } from './turn-effects.js';
import { activeRoundOfScene } from './timed-effects.js';

/**
 * Ammunition that hurts nobody directly (stage 16h).
 *
 * Seven rows of the rulebook's table — biotoxin, poison, sleep, tear gas,
 * flashbang, EMP and smoke — replace the damage roll with **a check the round
 * forces on whoever it reaches**. This module is that mechanism, and the reason
 * it is one mechanism rather than seven is that everything which differs
 * between those rows is in the catalogue entry: the skill, the DV, and what
 * failing costs.
 *
 * Three decisions from the session shape it:
 *
 *  - **the server rolls.** The check runs the moment the shot lands, exactly as
 *    suppressive fire has since stage 16. Waiting for seven players to press a
 *    button would leave a grenade unresolved, and a bot has no button to press;
 *  - **the failure lands like any other damage.** One `damage` card per victim,
 *    in the stage 15 shape — so „Cofnij" takes back the 3k6, the statuses and
 *    the wounds together, and the absolute HP stay redacted to the GM and the
 *    owner;
 *  - **the rows are filtered per viewer.** A card that names figures is a card
 *    that leaks the dark room it was thrown into (the bug 16d found and this
 *    stage closes for suppressive fire as well) — every row carries its owner.
 */

/** Somebody the round reached, and how far from it they were standing. */
export interface AmmoCheckTarget {
  token: Token;
  metres: number;
}

/**
 * Rolls the check for every target the round reached, applies what the failures
 * cost, and returns the rows the chat card lists.
 *
 * `source` is the round's own name — it ends up on the damage card, on the
 * status timer and in the GM's expiry prompt, so a minute later „skąd on to
 * ma?" has an answer without anybody remembering.
 */
export async function resolveAmmoChecks(
  deps: RealtimeDeps,
  campaignId: string,
  registry: CpredRegistry,
  scene: Scene,
  ammo: CpredAmmoProfile,
  targets: readonly AmmoCheckTarget[],
  /**
   * Karty skutków zbiera tu, zamiast je wysyłać (03.11, przebieg ataku na
   * czacie): karta ataku jeszcze nie istnieje, a skutek ma nieść jej id
   * i przyjść po niej — `postAmmoFailureCards`.
   */
  cards: AmmoFailureCard[],
  /**
   * Etap 79h1 (G12): granat (chmura), a nie pocisk w jedną osobę — tylko wtedy
   * gazowa amunicja jest gazem, przed którym chronią Filtry nosowe.
   */
  options: { viaArea: boolean } = { viaArea: false },
): Promise<RollForcedCheck[]> {
  const check = ammo.check;
  if (!check) return [];
  const rng = createMixedRng();
  const round = await activeRoundOfScene(deps, scene.id);
  const timed: CpredTimedInjury | null = check.failure.durationS
    ? {
        source: ammo.name,
        durationS: check.failure.durationS,
        ...(() => {
          const expires = sheetExpiryRound(round, check.failure.durationS);
          return expires === null ? {} : { expiresAtRound: expires };
        })(),
      }
    : null;

  // Loaded once: the injury table is campaign data and every failure reads the
  // same rows out of it.
  const needsInjuries = (check.failure.injuries ?? []).length > 0;
  const compendium = needsInjuries ? (await buildCompendiumSync(deps, campaignId)).entries : [];

  const rows: RollForcedCheck[] = [];
  for (const target of targets) {
    const sheet = await sheetOf(deps, registry, target.token);
    // Etap 79h1 (G12): Filtry nosowe przed gazem z granatu, cyberoczy przed
    // łzawiącym, Przeciwoślepiacz i Wygłuszacz przed hukbłyskiem.
    const guard = sheet ? cpredAmmoGuard(sheet, ammo, options) : null;
    if (guard?.immune) {
      rows.push({
        name: tokenTableName(target.token, target.token.name),
        detail: `${formatMetres(target.metres)} · bez Testu — ${guard.immune}`,
        success: true,
        ownerId: await controllerOf(deps, target.token),
      });
      continue;
    }
    const base = cpredCheckBase(sheet ?? createDefaultCharacterData(), registry, check);
    const outcome = cpredAmmoCheckOutcome(rng(10), base.total, check.dv);
    const guardNote = guard && guard.notes.length > 0 ? ` · ${guard.notes.join(' · ')}` : '';
    const detail = `${formatMetres(target.metres)} · ${base.label} ${outcome.die}+${
      outcome.modifier
    } = ${outcome.total} vs PT ${check.dv}${guardNote}`;

    if (outcome.resisted) {
      rows.push({
        name: tokenTableName(target.token, target.token.name),
        detail: `${detail} — oparł się`,
        success: true,
        ownerId: await controllerOf(deps, target.token),
      });
      continue;
    }

    const guarded: CpredAmmoCheck =
      guard && guard.dropInjuries.length > 0
        ? {
            ...check,
            failure: {
              ...check.failure,
              injuries: (check.failure.injuries ?? []).filter(
                (id) => !guard.dropInjuries.includes(id),
              ),
            },
          }
        : check;
    const applied = await applyAmmoFailure(deps, campaignId, scene, {
      token: target.token,
      ammo,
      check: guarded,
      timed,
      compendium,
      rng,
      cards,
    });
    rows.push({
      name: tokenTableName(target.token, target.token.name),
      detail,
      success: false,
      ownerId: await controllerOf(deps, target.token),
      effect: applied,
    });
  }
  return rows;
}

/**
 * Karta celu — albo `null` dla figury bez karty, która rzuca kartą zastępczą
 * zwykłego człowieka (wszystkie Cechy po pięć, żadnych Umiejętności; do 38a
 * rolę tę pełnił pusty profil bojowy) i nie ma chromu.
 */
async function sheetOf(
  deps: RealtimeDeps,
  registry: CpredRegistry,
  token: Token,
): Promise<CpredCharacterData | null> {
  if (!token.characterId) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  return character ? parseCharacterData(character.data, registry) : null;
}

/** Who may read a row naming this figure — its owner, or its sheet's owner. */
async function controllerOf(deps: RealtimeDeps, token: Token): Promise<string | null> {
  if (token.ownerId) return token.ownerId;
  if (!token.characterId) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
    select: { ownerId: true },
  });
  return character?.ownerId ?? null;
}

/**
 * Applies one failure and posts the card that can take it back.
 *
 * Returns the one-line summary the attack card prints beside the roll, so the
 * table reads „nie oparł się — 3k6 bezpośrednich · na minutę" without opening
 * anything.
 */
async function applyAmmoFailure(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  input: {
    token: Token;
    ammo: CpredAmmoProfile;
    check: CpredAmmoCheck;
    timed: CpredTimedInjury | null;
    compendium: Awaited<ReturnType<typeof buildCompendiumSync>>['entries'];
    rng: (sides: number) => number;
    cards: AmmoFailureCard[];
  },
): Promise<string> {
  const { token, ammo, check, timed, compendium, rng, cards } = input;
  const tableName = tokenTableName(token, token.name);
  const failure: SheetForcedFailure = {
    damage: rollFailureDamage(check.failure.damage, rng),
    ...(check.failure.injuries ? { injuryIds: check.failure.injuries } : {}),
    ...(timed ? { timed } : {}),
  };

  const notes: string[] = [];
  if (check.biologicalOnly) notes.push('tylko cele biologiczne');
  if (timed) notes.push(describeSheetTimer(timed));

  let log: DamageLogEntry;
  let characterId: string | null = null;
  let ownerId: string | null = token.ownerId;
  /** Nazwy ran figury bez karty — nigdzie nie zapisane, więc liczone tutaj. */
  let statistInjuries: string[] = [];

  /**
   * Co Impuls EMP wyłączył temu celowi (04.09.2026, s. 345–347).
   *
   * Losowane raz, tu, i tym samym RNG co rzut — karta czatu, zapis przy
   * statusie i monit „Minęła minuta" mają mówić o tych samych dwóch sztukach,
   * a nie o trzech różnych parach.
   */
  let empDisabled: string[] = [];
  /**
   * Etap 79g2 (G2): wylosowane wiersze idą na kartę (`empOff`) i gaszą skutki
   * do zejścia statusu; dwa wyłączone cyberoczy dokładają Oślepionego na ten
   * sam czas (decyzja MG z 05.12 — „część ciała bezwładna”).
   */
  const failureStatuses = [...(check.failure.statuses ?? [])];
  // Statuses go on the token whether or not it has a sheet, and they carry the
  // timer: „Powalony i Nieprzytomny na minutę" is two rows in the data and one
  // sentence at the table.
  const putStatuses = () =>
    applyFailureStatuses(
      deps,
      campaignId,
      token.id,
      failureStatuses,
      {
        source: ammo.name,
        durationS: check.failure.durationS ?? 0,
        ...(timed?.expiresAtRound !== undefined ? { expiresAtRound: timed.expiresAtRound } : {}),
      },
      empDisabled,
    );
  let added: string[];

  if (token.characterId) {
    const character = await deps.ctx.prisma.character.findUnique({
      where: { id: token.characterId },
    });
    if (!character) throw new RealtimeError('CHARACTER_NOT_FOUND');
    let empOffRowIds: string[] = [];
    if (failureStatuses.includes(CPRED_EMP_STATUS_ID)) {
      const sheet = parseCharacterData(character.data, deps.ctx.cpred);
      const drawn = cpredEmpDraw(sheet, rng);
      empOffRowIds = drawn.map((row) => row.id);
      empDisabled = drawn.map((row) => cpredEmpRowLabel(sheet.cyberware, row));
      const after = {
        cyberware: sheet.cyberware,
        empOff: cpredEmpOffWith(sheet.empOff, empOffRowIds),
      };
      if (!cpredEmpBlind(sheet) && cpredEmpBlind(after)) {
        failureStatuses.push(CPRED_BLINDED_STATUS_ID);
      }
    }
    // Etap 79g2: status EMP stoi na figurze **przed** zapisem karty — rozesłanie
    // figur po zapisie zdejmuje `empOff` karcie, której żadna figura go nie nosi.
    added = await putStatuses();
    const applied = applyForcedFailureToSheet(
      character,
      deps.ctx.cpred,
      empOffRowIds.length > 0 ? { ...failure, empOffRowIds } : failure,
      compendium,
    );
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: applied.data },
    });
    characterId = saved.id;
    ownerId = saved.ownerId;
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    await emitTokensOfCharacter(deps, campaignId, saved);
    // A wound drawn now may owe the *next* turn its Action (14e's spine rule) —
    // and a gas grenade lands on somebody else's turn as often as not.
    if (applied.carry) {
      await oweCarryToToken(deps, token.sceneId, token.id, applied.carry);
      await emitCombatOfScene(deps, campaignId, scene);
    }
    log = {
      ...applied.log,
      targetTokenId: token.id,
      targetName: tableName,
      characterId,
      targetOwnerId: ownerId,
    };
  } else {
    // Kółko na mapie bez karty: obrażenia spadają, a rana zostaje **nazwana**,
    // bo nie ma jej gdzie zapisać. Figura ostatystykowana ma od 38a kartę
    // i jedzie gałęzią wyżej — tą samą, co postać gracza.
    const hp: TokenHp | null =
      token.hpMax === null ? null : { current: token.hpCurrent ?? 0, max: token.hpMax };
    const applied = applyForcedFailureToTokenHp(hp, failure, compendium);
    if (applied.hp) {
      await deps.ctx.prisma.token.update({
        where: { id: token.id },
        data: {
          hpCurrent: applied.hp.current,
          statuses: JSON.stringify(
            sheetWoundStatuses(readTokenStatuses(token.statuses), applied.hp),
          ),
        },
      });
    }
    added = await putStatuses();
    // Nazwy ran do zdania na czacie — dla figury bez karty to jedyny ślad.
    statistInjuries = criticalInjuryNames(compendium, failure.injuryIds ?? []);
    log = {
      ...applied.log,
      targetTokenId: token.id,
      targetName: tableName,
      characterId: null,
      targetOwnerId: ownerId,
    };
  }

  const statusLabels = failureStatuses.map((id) => statusName(deps.ctx.statuses, id));
  const sheetInjuries = [log.injury?.name, log.injuryExtra?.name].filter(
    (name): name is string => typeof name === 'string',
  );
  const injuryLabels = sheetInjuries.length > 0 ? sheetInjuries : statistInjuries;
  const summary = describeAmmoFailure(check.failure, {
    statuses: statusLabels,
    ...(injuryLabels.length > 0 ? { injuries: injuryLabels } : {}),
  });
  // „Wyłączone: Kerenzikov, Cyberoko Kiroshi" — po stronie karty czatu to
  // jedyna różnica między „oblał Test" a wiedzą, czego mu w tej minucie brakuje.
  const disabledNote = empDisabled.length > 0 ? `wyłączone: ${empDisabled.join(', ')}` : '';
  if (disabledNote) notes.push(disabledNote);

  // What the GM's „Minęła minuta" button will lift. Only what this hit actually
  // put on: a status the target already carried is not this round's to end.
  const timedInjuryIds = [log.injury?.id, log.injuryExtra?.id].filter(
    (id): id is string => typeof id === 'string',
  );
  const entry: DamageLogEntry = {
    ...log,
    ammo: { name: ammo.name, ...(notes.length > 0 ? { notes } : {}) },
    ...(added.length > 0 ? { statusesAdded: added } : {}),
    ...(timed && (added.length > 0 || timedInjuryIds.length > 0)
      ? {
          timed: {
            ...(added.length > 0 ? { statusIds: added } : {}),
            ...(timedInjuryIds.length > 0 ? { injuryIds: timedInjuryIds } : {}),
            label: describeSheetTimer(timed),
          },
        }
      : {}),
  };
  cards.push({ entry, text: `${tableName} — ${ammo.name}` });
  return disabledNote ? `${summary} · ${disabledNote}` : summary;
}

/**
 * Rolls the direct damage a failure costs, or 0 when the round only wounds.
 *
 * Rolled here rather than offered as a follow-up on purpose: „albo otrzymują
 * 3k6 obrażeń bezpośrednich" is the *consequence* of a check the server already
 * made, and splitting it across a button would leave a card that says somebody
 * failed and never says what it cost them.
 */
function rollFailureDamage(notation: string | undefined, rng: (sides: number) => number): number {
  if (!notation) return 0;
  const parsed = parseRollNotation(notation);
  if (!parsed.ok) return 0;
  return rollFormula(parsed.formula, rng).total;
}

/** Statuses this failure put on the token — the ones „Cofnij" takes off again. */
async function applyFailureStatuses(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
  statusIds: readonly string[],
  timer: { source: string; durationS: number; expiresAtRound?: number },
  empDisabled: readonly string[] = [],
): Promise<string[]> {
  if (statusIds.length === 0) return [];
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
  if (!token) return [];
  const statuses = readTokenStatuses(token.statuses);
  const added: string[] = [];
  let statusData = token.statusData;
  for (const id of statusIds) {
    // An id this campaign does not know would sit on the token forever with no
    // badge to click and no rule to enforce it.
    if (!deps.ctx.statuses.ids.has(id)) continue;
    if (!statuses.includes(id)) {
      statuses.push(id);
      added.push(id);
    }
    if (timer.durationS > 0) statusData = writeSheetStatusTimer(statusData, id, timer);
    if (id === CPRED_EMP_STATUS_ID && empDisabled.length > 0) {
      statusData = writeSheetStatusDisabled(statusData, id, empDisabled);
    }
  }
  await deps.ctx.prisma.token.update({
    where: { id: tokenId },
    data: { statuses: JSON.stringify(statuses), statusData },
  });
  await emitTokensById(deps, campaignId, [tokenId]);
  return added;
}

/** Karta skutku, która czeka na kartę ataku (03.11) — wysyła ją `postAmmoFailureCards`. */
export interface AmmoFailureCard {
  entry: DamageLogEntry;
  text: string;
}

/**
 * The undoable cards, in the stage 15 shape „Cofnij" already understands.
 *
 * Posted after the attack card and stamped with its id (03.11, przebieg ataku
 * na czacie): the client folds them into that card, and — like the damage of
 * a hit — they now queue behind its dice instead of arriving before them.
 * `attackMessageId` is absent only when the card was never stored.
 */
export async function postAmmoFailureCards(
  deps: RealtimeDeps,
  campaignId: string,
  authorId: string,
  cards: readonly AmmoFailureCard[],
  attackMessageId?: number,
): Promise<void> {
  for (const { entry, text } of cards) {
    const linked: DamageLogEntry =
      attackMessageId === undefined ? entry : { ...entry, attackMessageId };
    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId,
        kind: 'damage',
        text,
        payload: JSON.stringify(linked),
        figure: await chatFigure(deps, { tokenId: linked.targetTokenId }),
      },
      include: INCLUDE_CHAT_NAMES,
    });
    await broadcastRedactedChatMessage(deps, campaignId, toChatMessageView(stored));
  }
}

/** A failure that cost no hit points still needs a card to carry the wound. */
function readTokenStatuses(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
