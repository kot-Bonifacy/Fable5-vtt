import type {
  CpredScopeSight,
  CpredWeaponRow,
  VisionModePayload,
  WeaponClearJamPayload,
  WeaponDrawPayload,
} from '@vtt/shared';
import {
  CPRED_ACTION_CLEAR_JAM,
  CPRED_ACTION_HOLSTER,
  CPRED_DRAWN_WEAPONS_MAX,
  cpredDrawnWeapons,
  cpredHandsRefusal,
  cpredScopeFlagFor,
  cpredSheetSenses,
  cpredShieldInHand,
  cpredStoredVisionMode,
  cpredVisionModesAvailable,
  cpredWeaponOutsideHands,
  glyphHasNightSight,
  mergeCharacterData,
  parseCharacterData,
} from '@vtt/shared';
import { isNpcSheet } from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { requireCampaignId } from '../combat-rows.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { requireRollableCharacter } from '../rolls/roller.js';
import { emitTokensOfCharacter } from '../tokens.js';
import { spendCharacterAction } from './reload.js';
import { outsideHandsOf, resolveWeaponRow, saveWeaponRow } from './rows.js';

/**
 * Broń w rękach (etap 92j): dobycie i schowanie, usunięcie usterki, tryb wzroku
 * z celownika.
 */

/**
 * „Dopóki w ramach Akcji nie usuniesz usterki, broń nie nadaje się do użytku.
 * Usunięcie problemu nie wymaga Testu" (s. 244).
 *
 * An Action and a flag, and deliberately nothing else: no roll to plan, no card
 * to deliver, no sound on the map. The one thing worth saying about the order
 * is that the Action is booked *before* the flag is cleared — a character with
 * nothing left in the turn must not end up with a working gun and an unpaid
 * Action, which is the bargain `weapon:reload` strikes one function below.
 */
export const weaponClearJamEvent = defineEvent<WeaponClearJamPayload, { jammed: boolean }>({
  name: 'weapon:clear-jam',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const row = data.weapons.find((weapon) => weapon.id === payload?.weaponRowId);
    if (!row) throw new RealtimeError('UNKNOWN_WEAPON');
    // A gun nobody jammed costs nothing: the click was a misfire, not an
    // Action — the same answer a full magazine gets from a reload.
    if (row.jammed !== true) return { jammed: false };
    await spendCharacterAction(
      deps,
      campaignId,
      socket.data.viewedSceneId,
      character,
      user,
      CPRED_ACTION_CLEAR_JAM,
    );
    await saveWeaponRow(deps, campaignId, character, data, row.id, { jammed: undefined });
    return { jammed: false };
  },
});

/* ------------------------------------------------------------------ *
 * weapon:draw — co postać bierze do rąk (etap 41)
 * ------------------------------------------------------------------ */

/**
 * Dobycie, schowanie i upuszczenie broni — trzy gesty, jedno zdarzenie.
 *
 * Ceny są podręcznikowe (s. 168) i to one różnią gesty: dobycie i upuszczenie
 * nic nie kosztują, schowanie kosztuje Akcję. Akcja księguje się **przed**
 * zapisem, tym samym rachunkiem sumienia, co przy usuwaniu usterki: postać,
 * której nie starczyło tury, nie ma prawa skończyć z pustą kaburą i niezapłaconą
 * Akcją.
 *
 * Od 29.10.2026 (decyzja MG) w rękach jest najwyżej jedna broń. Dobycie innej
 * przy pełnej ręce jest **zamianą**: poprzednia wraca do ekwipunku, a za jej
 * schowanie idzie Akcja. Bijatyki, Sztuk walki i granatów się nie dobywa —
 * są zawsze pod ręką, więc gest na nich niczego nie zmienia.
 *
 * Punktem wyjścia jest `cpredDrawnWeapons` — przy karcie, której nikt nie
 * pytał, pierwsza broń z karty: co stół widział, to postać miała.
 */
export const weaponDrawEvent = defineEvent<WeaponDrawPayload, { hands: string[] }>({
  name: 'weapon:draw',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const row = data.weapons.find((weapon) => weapon.id === payload?.weaponRowId);
    if (!row) throw new RealtimeError('UNKNOWN_WEAPON');
    const mode = payload?.mode ?? 'draw';
    if (mode !== 'draw' && mode !== 'holster' && mode !== 'drop') {
      throw new RealtimeError('BAD_REQUEST');
    }

    const outside = await outsideHandsOf(deps, campaignId, data);
    const before: string[] = cpredDrawnWeapons(data, outside).map((weapon) => weapon.id);
    // Pięść i granat są zawsze pod ręką — nie ma czego dobywać ani chować.
    if (cpredWeaponOutsideHands(row, outside)) return { hands: before };
    let hands: string[];
    if (mode === 'draw') {
      // Już w rękach — gest był omyłkowy, nie Akcją. Ta sama odpowiedź, którą
      // pełny magazynek daje przeładowaniu i sprawna broń usuwaniu usterki.
      if (before.includes(row.id)) return { hands: before };
      // Tarcza zajmuje rękę (s. 183): broni dwuręcznej przy niej się nie dobywa.
      // Ile rąk zajmuje broń, wie katalog — a katalog należy do serwera.
      const needed = (await resolveWeaponRow(deps, campaignId, data, row.id)).resolved?.hands ?? 1;
      if (needed === 2 && cpredShieldInHand(data)) throw new RealtimeError('HANDS_FULL');
      // Etap 79g2 (G2): cyberręka wyłączona EMP nie złapie broni (jak tarcza — dłoń zajęta).
      if (cpredHandsRefusal(data, needed === 2 ? 2 : 1) === 'armEmp') {
        throw new RealtimeError('ARM_EMP_OFF');
      }
      // Zamiana: poprzednia broń idzie do ekwipunku, a schowanie kosztuje Akcję.
      if (before.length >= CPRED_DRAWN_WEAPONS_MAX) {
        // Płaci się „Schowanie broni", ale stół widzi zamianę (zaległość 05.11).
        const previous = data.weapons.find((weapon) => weapon.id === before[0]);
        await spendCharacterAction(
          deps,
          campaignId,
          socket.data.viewedSceneId,
          character,
          user,
          CPRED_ACTION_HOLSTER,
          {
            actionName: 'Zamiana broni',
            ...(previous ? { note: `${previous.name} → ${row.name}` } : {}),
          },
        );
      }
      hands = [row.id];
    } else {
      if (!before.includes(row.id)) return { hands: before };
      if (mode === 'holster') {
        await spendCharacterAction(
          deps,
          campaignId,
          socket.data.viewedSceneId,
          character,
          user,
          CPRED_ACTION_HOLSTER,
        );
      }
      hands = before.filter((id) => id !== row.id);
    }

    // Noktowizja albo termowizja (29.11.2026): dobyta broń z celownikiem tego
    // trybu patrzy od razu — ten sam stan, który `vision:mode` daje broni już
    // trzymanej. Flaga z innego trybu (broń schowana przed zmianą) schodzi.
    let weapons = data.weapons;
    const visionMode = cpredStoredVisionMode(data);
    if (mode === 'draw' && visionMode !== 'normal' && row.sightOn !== visionMode) {
      const { attachments } = await resolveWeaponRow(deps, campaignId, data, row.id);
      const sightOn = cpredScopeFlagFor(visionMode, attachments);
      if (sightOn !== row.sightOn) {
        weapons = data.weapons.map((weapon) =>
          weapon.id === row.id ? withScopeFlag(weapon, sightOn) : weapon,
        );
      }
    }
    const next = mergeCharacterData(data, { drawnWeaponRowIds: hands, weapons });
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(next) },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    // Noktowizor wchodzi do rąk albo z nich wychodzi (29.11.2026) — figura
    // zaczyna albo przestaje widzieć w ciemności, więc widok sceny liczy się
    // na nowo (figura na scenie dynamicznej przelicza wzrok graczy).
    const sensesBefore = cpredSheetSenses(data);
    const sensesAfter = cpredSheetSenses(next);
    // NPC patrzy celownikiem bez flagi na wierszu (etap 86), więc porównanie
    // zmysłów z karty nic o nim nie mówi.
    if (
      isNpcSheet(character) ||
      sensesBefore.night !== sensesAfter.night ||
      sensesBefore.thermal !== sensesAfter.thermal
    ) {
      await emitTokensOfCharacter(deps, campaignId, saved);
    }
    return { hands };
  },
});

/** Wiersz broni z flagą celownika (`sightOn`) albo bez niej. */
function withScopeFlag(row: CpredWeaponRow, sightOn: CpredScopeSight | undefined): CpredWeaponRow {
  const { sightOn: _off, ...rest } = row;
  return sightOn ? { ...rest, sightOn } : rest;
}

/**
 * vision:mode — tryb wzroku postaci (zlecenie MG z 29.11.2026): zwykłe,
 * noktowizja albo termowizja, z kafla „Wzrok” w lewej belce.
 *
 * Za darmo i bez wpisu na czacie, jak latarka: to pstryczek, nie Akcja.
 * Tryb musi mieć źródło — chrom w oku, założone gogle albo celownik (wbudowany
 * albo dołożony, `fittedAttachmentsFor` w `resolveWeaponRow`) na broni w rękach;
 * co daje który tryb, mówi etap 85 (`nightsight.ts`); zwykłe wolno zawsze.
 * Noktowizja i termowizja zapalają flagę `sightOn` na każdej broni w rękach,
 * która ma celownik tego trybu (zmysły czyta się bez katalogu), a z reszty
 * wierszy ją zdejmują.
 *
 * NPC i urządzenie (etap 86) włączają optykę same, więc „zwykłe” zapisuje się
 * u nich wprost — inaczej karta wróciłaby do samoczynnego trybu. Kamera,
 * wieżyczka i dron mają noktowizję z góry i żadnej innej optyki.
 */
export const visionModeEvent = defineEvent<VisionModePayload, { mode: VisionModePayload['mode'] }>({
  name: 'vision:mode',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const mode = payload?.mode;
    if (mode !== 'normal' && mode !== 'night' && mode !== 'thermal') {
      throw new RealtimeError('BAD_REQUEST');
    }
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    // Które bronie w rękach mają celownik tego trybu — o to pyta się katalogu.
    const outside = await outsideHandsOf(deps, campaignId, data);
    const flags = new Map<string, CpredScopeSight>();
    for (const row of cpredDrawnWeapons(data, outside)) {
      const { attachments } = await resolveWeaponRow(deps, campaignId, data, row.id);
      const sightOn = cpredScopeFlagFor(mode, attachments);
      if (sightOn) flags.set(row.id, sightOn);
    }
    const figures = await deps.ctx.prisma.token.findMany({
      where: { characterId: character.id },
      select: { glyph: true },
    });
    const device = figures.some((figure) => glyphHasNightSight(figure.glyph));
    if (!cpredVisionModesAvailable(data, [...flags.values()], { device }).includes(mode)) {
      throw new RealtimeError('VISION_MODE_UNAVAILABLE');
    }
    const weapons = data.weapons.map((row) =>
      row.sightOn === flags.get(row.id) ? row : withScopeFlag(row, flags.get(row.id)),
    );
    const next = mergeCharacterData(data, {
      weapons,
      visionMode: mode === 'normal' && !device && !isNpcSheet(character) ? undefined : mode,
    });
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(next) },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    await emitTokensOfCharacter(deps, campaignId, saved);
    return { mode };
  },
});
