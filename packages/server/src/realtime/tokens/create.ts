import type { TokenCreatePayload, TokenDuplicatePayload, TokenView } from '@vtt/shared';
import {
  ROLE_GM,
  nextTokenCopyName,
  sanitizeTokenGlyph,
  sanitizeTokenHp,
  sanitizeTokenImageUrl,
  sanitizeTokenName,
  sanitizeTokenSize,
  snapTokenPosition,
} from '@vtt/shared';
import { requireOwnUploadUrl } from '../../campaign-uploads.js';
import type { Character } from '../../generated/prisma/client.js';
import { toLinkedSheet, writeSheetHp } from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { findLinkedCharacter, requireValidOwner } from '../character-rows.js';
import { settleSeatAfterGmDrop } from '../chase.js';
import { requireCampaignId } from '../combat-rows.js';
import { checkSighting } from '../foe-sighting.js';
import { adoptSceneDeviceLive } from '../net-scene.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { requireCampaignScene } from '../scenes.js';
import { requireCampaignToken, toSnapScene, toTokenView } from '../token-rows.js';
import { emitTokenUpsert } from './emit.js';
import { syncSheetLight, syncWoundStatuses } from './sheet-marks.js';

/**
 * Nowa figura z ręki MG i jej kopia (etap 92k).
 */

export const tokenCreateEvent = defineEvent<TokenCreatePayload, TokenView>({
  name: 'token:create',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, payload?.sceneId);

    const name = sanitizeTokenName(payload?.name);
    if (name === null) throw new RealtimeError('INVALID_NAME');
    const imageUrl = sanitizeTokenImageUrl(payload?.imageUrl ?? null);
    if (imageUrl === undefined) throw new RealtimeError('BAD_REQUEST');
    requireOwnUploadUrl(imageUrl, campaignId);
    const glyph = sanitizeTokenGlyph(payload?.glyph ?? null);
    if (glyph === undefined) throw new RealtimeError('BAD_REQUEST');
    const size = sanitizeTokenSize(payload?.size ?? 1);
    if (size === null) throw new RealtimeError('BAD_REQUEST');
    const hp = sanitizeTokenHp(payload?.hp ?? null);
    if (hp === undefined) throw new RealtimeError('BAD_REQUEST');
    if (typeof payload?.x !== 'number' || typeof payload?.y !== 'number') {
      throw new RealtimeError('BAD_REQUEST');
    }
    if (payload.characterId !== undefined && payload.characterId !== null) {
      if (typeof payload.characterId !== 'string') throw new RealtimeError('BAD_REQUEST');
    }
    const picked = await findLinkedCharacter(deps.ctx.prisma, campaignId, payload.characterId);
    // Etap 49a: wzorzec statysty nie staje na mapie — figura dostaje własną
    // kopię karty („Ganger 1”, „Ganger 2”…), jak niepowiązany aktor w Foundry.
    const character =
      picked && picked.template && picked.ownerId === null
        ? await createTemplateCopy(deps, campaignId, picked)
        : picked;
    // Figura karty gracza bez wskazanego właściciela bierze rękę właściciela
    // karty (etap 45): inaczej gracz patrzył jej oczami, a ruszyć nie mógł.
    const ownerId = payload.ownerId ?? character?.ownerId ?? null;
    await requireValidOwner(deps.ctx.prisma, campaignId, ownerId);

    const { x, y } = snapTokenPosition(payload.x, payload.y, size, toSnapScene(scene));
    const token = await deps.ctx.prisma.token.create({
      data: {
        sceneId: scene.id,
        name: character !== picked && character ? character.name : name,
        imageUrl,
        glyph,
        x,
        y,
        size,
        ownerId,
        characterId: character?.id ?? null,
        hidden: payload.hidden === true,
        hpCurrent: hp?.current ?? null,
        hpMax: hp?.max ?? null,
      },
    });
    // #9 (26.09): figura postawiona ręką MG spłaca żeton obiecany w kreatorze —
    // inaczej najbliższa aktywacja sceny postawiłaby drugą.
    if (character && !character.creationTokenDone && character.creationDraftId !== null) {
      await deps.ctx.prisma.character.update({
        where: { id: character.id },
        data: { creationTokenDone: true },
      });
    }
    const linked = character ? toLinkedSheet(character, deps.ctx.cpred) : null;
    // Figura rannej karty staje z naklejką rany od razu, a nie dopiero przy
    // pierwszym zapisie karty (zaległość z 17.10).
    const placed = linked
      ? await syncSheetLight(deps, await syncWoundStatuses(deps, token, linked.hp), linked.light)
      : token;
    await emitTokenUpsert(deps, campaignId, scene, placed, linked);
    await adoptSceneDeviceLive(deps, campaignId, scene.id, placed.glyph);
    // Scena pościgu (21.11, zgłoszenie MG): portret upuszczony na wolny fotel
    // sadza figurę w aucie, jak przeciągnięcie figury z mapy (`token:move`).
    if (scene.kind === 'chase') {
      const half = (size * scene.gridSizePx) / 2;
      await settleSeatAfterGmDrop(deps, campaignId, scene, placed.id, {
        x: payload.x + half,
        y: payload.y + half,
      });
      const seated = await deps.ctx.prisma.token.findUnique({ where: { id: placed.id } });
      return toTokenView(seated ?? placed, true, linked, scene);
    }
    return toTokenView(placed, true, linked, scene);
  },
});

/**
 * Kopia karty-wzorca dla nowej figury (etap 49a, decyzja MG z 10.10).
 *
 * Numer liczy się z kart całej kampanii, nie ze sceny: kopie wzorca żyją
 * w rosterze obok siebie, a dwa „Ganger 1” na dwóch scenach byłyby nie do
 * odróżnienia na liście. Karta jak u kopii figury z etapu 35 — pełne PW.
 */
async function createTemplateCopy(
  deps: RealtimeDeps,
  campaignId: string,
  template: Character,
): Promise<Character> {
  const names = await deps.ctx.prisma.character.findMany({
    where: { campaignId },
    select: { name: true },
  });
  const name = nextTokenCopyName(
    template.name,
    names.map((row) => row.name),
    1,
  );
  const hpMax = toLinkedSheet(template, deps.ctx.cpred).hp.max;
  const copy = await deps.ctx.prisma.character.create({
    data: {
      campaignId,
      name,
      ownerId: null,
      portraitUrl: template.portraitUrl,
      templateId: template.id,
      data: writeSheetHp(template, hpMax ?? 0, deps.ctx.cpred).data,
    },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(copy, deps.ctx.cpred));
  return copy;
}

/**
 * Kopia figury obok oryginału (etap 35, `token:duplicate`).
 *
 * Powstała z jednego rachunku przy stole: postawienie sześciu tych samych
 * gangerów to dziś sześć razy „nowy żeton", sześć razy wybór grafiki i sześć
 * razy wpisana nazwa — a potem i tak wszyscy nazywają się tak samo.
 *
 * Trzy rozstrzygnięcia, które robią z tego zdarzenie serwera, a nie pętlę
 * `token:create` u klienta:
 *
 * 1. **Numeracja liczy się z całej sceny** (`nextTokenCopyName`), a klient
 *    trzyma wyłącznie figury, które wolno mu widzieć — kopia zrobiona z listy
 *    gracza nazwałaby się tak samo jak ukryta figura MG.
 * 2. **Profil bojowy statysty jedzie z oryginału**, a jest to kolumna, której
 *    klient nie dostaje w całości (`toTokenView` filtruje ją jak każdą inną
 *    tajemnicę). Bez tego kopia gangera nie umiałaby strzelać.
 * 3. **`characterId` NIE jedzie.** Dwie figury na jednej karcie postaci to dwa
 *    paski PW nad jednym zestawem punktów — i dwie rany zapisane w tym samym
 *    miejscu. Kopia bierze z karty jedno: **rozmiar** puli PW, żeby figura
 *    dorobiona z NPC-a miała nad sobą pasek tej samej wysokości.
 *
 * Kopia jest **świeżą figurą** (decyzja MG z 05.09): pełne PW, bez naklejek,
 * bez ran i bez listy „boi się". Klonuje się po to, żeby postawić kolejnego
 * przeciwnika, a nie kolejnego trupa — a kopia poturbowanego gangera z naklejką
 * „Krwawiący" byłaby dokładnie tym drugim.
 */
export const tokenDuplicateEvent = defineEvent<TokenDuplicatePayload, TokenView>({
  name: 'token:duplicate',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );

    const siblings = await deps.ctx.prisma.token.findMany({
      where: { sceneId: scene.id },
      select: { name: true },
    });
    const name = nextTokenCopyName(
      token.name,
      siblings.map((row) => row.name),
    );

    // Miejsce upuszczenia, gdy gest je podał (Alt+przeciągnięcie), a w
    // przeciwnym razie **obok** oryginału: kopia postawiona pod nim wygląda jak
    // brak reakcji. Tak czy tak przechodzi przez `snapTokenPosition`, więc
    // przyciąga do kratki i zawraca w granice sceny — klient prosi, serwer
    // rozstrzyga, jak przy każdym innym ruchu figury.
    const snapScene = toSnapScene(scene);
    const wantedX =
      typeof payload?.x === 'number' && Number.isFinite(payload.x)
        ? payload.x
        : token.x + token.size * snapScene.grid.sizePx;
    const wantedY =
      typeof payload?.y === 'number' && Number.isFinite(payload.y) ? payload.y : token.y;
    const { x, y } = snapTokenPosition(wantedX, wantedY, token.size, snapScene);

    // PW kopii: własne oryginału, a przy figurze związanej z kartą — rozmiar
    // puli z tej karty. `hpCurrent` zawsze pełne (patrz „świeża figura").
    const linkedOrigin = token.characterId
      ? await deps.ctx.prisma.character.findUnique({ where: { id: token.characterId } })
      : null;
    const origin = linkedOrigin?.campaignId === campaignId ? linkedOrigin : null;
    const hpMax = origin ? toLinkedSheet(origin, deps.ctx.cpred).hp.max : token.hpMax;

    /**
     * Kopia figury MG dostaje **własną kartę** (etap 38a).
     *
     * Do 38a kopiował się profil bojowy z kolumny żetonu i kopia była od razu
     * osobną figurą; gdyby zamiast tego przejęła podpięcie, dwa żetony dzieliłyby
     * jedne PW i strzał w jednego gangera kładłby drugiego. Karta **gracza** się
     * nie kopiuje — dwie figury Vex to nadal jedna Vex, i tak działa to od 35.
     */
    const copiedCharacter =
      origin && origin.ownerId === null
        ? await deps.ctx.prisma.character.create({
            data: {
              campaignId,
              name,
              ownerId: null,
              portraitUrl: origin.portraitUrl,
              // Etap 49a: kopia kopii należy do tego samego wzorca.
              templateId: origin.templateId,
              // Świeża figura (decyzja MG przy etapie 35): pełne PW. Reszta
              // karty jedzie jak stała — łącznie z ranami, bo tak samo
              // kopiował się profil bojowy do 38a.
              data: writeSheetHp(origin, hpMax ?? 0, deps.ctx.cpred).data,
            },
          })
        : null;
    if (copiedCharacter) {
      await emitCharacterUpsert(deps, campaignId, toCharacterView(copiedCharacter, deps.ctx.cpred));
    }

    const copy = await deps.ctx.prisma.token.create({
      data: {
        sceneId: scene.id,
        name,
        publicName: token.publicName,
        imageUrl: token.imageUrl,
        glyph: token.glyph,
        x,
        y,
        size: token.size,
        ownerId: token.ownerId,
        hidden: token.hidden,
        disposition: token.disposition,
        heat: token.heat,
        ...(copiedCharacter
          ? { characterId: copiedCharacter.id, hpCurrent: null, hpMax: null }
          : { hpCurrent: hpMax, hpMax }),
        facing: token.facing,
        visionRange: token.visionRange,
        lightBrightM: token.lightBrightM,
        lightDimM: token.lightDimM,
        lightColor: token.lightColor,
        lightFlicker: token.lightFlicker,
        lightOn: token.lightOn,
      },
    });
    const copyLinked = copiedCharacter ? toLinkedSheet(copiedCharacter, deps.ctx.cpred) : null;
    await emitTokenUpsert(deps, campaignId, scene, copy, copyLinked);
    await adoptSceneDeviceLive(deps, campaignId, scene.id, copy.glyph);
    // Kopia wroga postawiona drużynie przed oczami (etap 56).
    await checkSighting(deps, campaignId, scene);
    return toTokenView(copy, true, copyLinked, scene);
  },
});
