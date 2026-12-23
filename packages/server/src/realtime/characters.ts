import type {
  CharacterCreatePayload,
  CharacterIdPayload,
  CharacterView,
  CompendiumEntry,
  CpredCharacterData,
} from '@vtt/shared';
import {
  ROLE_GM,
  characterDataIsCreature,
  cpredNpcSheet,
  createDefaultCharacterData,
  isContainerCard,
  mergeCharacterData,
  parseCharacterData,
  sanitizeCharacterName,
  sanitizeNpcInput,
  sanitizeTokenImageUrl,
} from '@vtt/shared';
import { requireOwnUploadUrl } from '../campaign-uploads.js';
import { dropAnimalBrain } from './animal-brain.js';
import { emitCharacterDelete, emitCharacterUpsert, toCharacterView } from './character-io.js';
import { requireCampaignCharacter, requireValidOwner } from './character-rows.js';
import { requireCampaignId } from './combat-rows.js';
import { campaignEntry } from './compendium.js';
import { nextRowId } from './economy.js';
import type { RealtimeDeps } from './registry.js';
import { RealtimeError, defineEvent } from './registry.js';
import { dropFromTeams } from './team.js';
import { emitTokensOfCharacter, removeCharacterFigures } from './tokens.js';
import { reseatCharacterVehicles } from './vehicles.js';

// Stary adres: treść stoi w `characters/` (etap 92k).
export { characterGmHoldEvent, characterPlayReadyEvent } from './characters/owner.js';
export { characterUpdateEvent } from './characters/update.js';
export { characterCombatAwarenessEvent } from './characters/combat-awareness.js';
export {
  armorShieldSwapEvent,
  armorWearEvent,
  characterFieldRepairEvent,
} from './characters/armor.js';
export { characterBackupCallEvent } from './characters/backup-call.js';

/**
 * Character event handlers. Delivery and view mapping live in
 * `character-io.ts`; sheet changes also refresh the HP bars of every token
 * linked to the character (stage 08 — the sheet is the source of truth).
 */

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
