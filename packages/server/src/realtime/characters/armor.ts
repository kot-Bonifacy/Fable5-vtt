import type {
  ArmorShieldSwapPayload,
  ArmorWearPayload,
  CharacterFieldRepairPayload,
  CharacterView,
} from '@vtt/shared';
import {
  ROLE_GM,
  cpredArmorWearActionId,
  cpredArmorWearChanges,
  cpredArmorWearProblem,
  cpredFieldRepairEnded,
  cpredSwapChromeShield,
  mergeCharacterData,
  parseCharacterData,
} from '@vtt/shared';
import { emitCharacterUpsert, refuseAwaitingGm, toCharacterView } from '../character-io.js';
import { requireCampaignCharacter } from '../character-rows.js';
import { characterFigure, requireTurnSpend } from '../combat-actions.js';
import { refuseInCombat } from '../combat-lock.js';
import { requireCampaignId } from '../combat-rows.js';
import { findCombatantForToken } from '../combat.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { emitTokensOfCharacter } from '../tokens.js';

/**
 * Pancerz na karcie: założenie, zdjęcie, tarcza w cyberręce i koniec łaty (etap 92k).
 */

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
