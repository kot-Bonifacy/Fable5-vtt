import type { ChatFigureStamp } from '@vtt/shared';
import { ROLE_GM, sanitizeTokenGlyph } from '@vtt/shared';
import { toSessionUser } from '../auth/sessions.js';
import type { Token } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';
import { fetchSceneTokensFor } from './token-rows.js';
import { loadVisionContext } from './vision.js';

/**
 * Figura, którą podpisany jest wiersz czatu (etap 89).
 *
 * Stempel powstaje przy zapisie: obrazek figury z mapy i lista graczy, którzy
 * ją wtedy widzieli. Kto nie widział, dostaje sylwetkę — także z historii, bo
 * lista jest zapisana razem z wierszem (decyzja MG z 21.12.2026). O tym, kto
 * widzi, rozstrzyga `fetchSceneTokensFor`, ta sama lista, którą gracz ma na
 * mapie; druga reguła obok rozjechałaby się z nią przy pierwszej zmianie.
 */

/** Wskazanie działającego — wystarczy jedno pole, wygrywa pierwsze podane. */
export interface ChatFigureRef {
  tokenId?: string | null;
  combatantId?: string | null;
  characterId?: string | null;
}

type Deps = Pick<RealtimeDeps, 'ctx'>;

const WITH_SHEET = {
  character: { select: { ownerId: true, heldOwnerId: true, portraitUrl: true } },
} as const;

/** Wartość kolumny `ChatMessage.figure`; `null` — wiersz bez avatara. */
export async function chatFigure(deps: Deps, ref: ChatFigureRef): Promise<string | null> {
  const { prisma } = deps.ctx;
  let tokenId = ref.tokenId ?? null;
  if (!tokenId && ref.combatantId) {
    const row = await prisma.combatant.findUnique({
      where: { id: ref.combatantId },
      select: { tokenId: true },
    });
    tokenId = row?.tokenId ?? null;
  }
  const token = tokenId
    ? await prisma.token.findUnique({ where: { id: tokenId }, include: WITH_SHEET })
    : ref.characterId
      ? // Karta bez wskazanej figury: ta z aktywnej sceny, inaczej którakolwiek.
        await prisma.token.findFirst({
          where: { characterId: ref.characterId },
          include: WITH_SHEET,
          orderBy: [{ scene: { active: 'desc' } }, { createdAt: 'desc' }],
        })
      : null;
  if (token) {
    const imageUrl = token.imageUrl ?? (token.glyph ? null : token.character?.portraitUrl) ?? null;
    const playerOwned =
      token.ownerId ?? token.character?.ownerId ?? token.character?.heldOwnerId ?? null;
    return stamp(
      imageUrl,
      sanitizeTokenGlyph(token.glyph) ?? null,
      playerOwned ? null : await playersSeeing(deps, token),
    );
  }
  if (!ref.characterId) return null;
  const card = await prisma.character.findUnique({
    where: { id: ref.characterId },
    select: { ownerId: true, heldOwnerId: true, portraitUrl: true },
  });
  if (!card) return null;
  // NPC bez figury na żadnej scenie: gracze nie mają go na mapie.
  return stamp(card.portraitUrl, null, card.ownerId || card.heldOwnerId ? null : []);
}

/**
 * Bot rozmawia portretem z profilu, także bez figury (przez telefon) — wtedy
 * nic go nie zasłania. Figura na aktywnej scenie podlega zwykłej regule.
 */
export async function chatFigureOfBot(deps: Deps, botId: string): Promise<string | null> {
  const token = await deps.ctx.prisma.token.findFirst({
    where: { scene: { active: true }, character: { bots: { some: { id: botId } } } },
    select: { id: true },
  });
  return token ? chatFigure(deps, { tokenId: token.id }) : null;
}

function stamp(
  imageUrl: string | null,
  glyph: ChatFigureStamp['glyph'],
  seenBy: string[] | null,
): string {
  return JSON.stringify({
    imageUrl,
    glyph,
    ...(seenBy ? { seenBy } : {}),
  } satisfies ChatFigureStamp);
}

/** Gracze, którzy mają tę figurę na swojej mapie; `null` — wszyscy. */
async function playersSeeing(deps: Deps, token: Token): Promise<string[] | null> {
  const { prisma, cpred } = deps.ctx;
  const scene = await prisma.scene.findUnique({ where: { id: token.sceneId } });
  // Gracze oglądają wyłącznie aktywną scenę.
  if (!scene?.active) return [];
  const members = await prisma.campaignMember.findMany({
    where: { campaignId: scene.campaignId },
    include: { user: true },
  });
  const players = members
    .map((member) => toSessionUser(member.user))
    .filter((user) => user.role !== ROLE_GM);
  // Bez graczy lista zostaje pusta, a nie „wszyscy”: kto dołączy, nie widział.
  if (players.length === 0) return [];
  const context = await loadVisionContext(prisma, scene);
  const seeing: string[] = [];
  for (const user of players) {
    const views = await fetchSceneTokensFor(prisma, cpred, scene, user, context);
    if (views.some((view) => view.id === token.id)) seeing.push(user.id);
  }
  return seeing.length === players.length ? null : seeing;
}
