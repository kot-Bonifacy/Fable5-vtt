import type { TokenWalkPayload } from '@vtt/shared';
import { ROLE_GM, clampTokenPosition, sanitizeTokenPath, snapTokenPosition } from '@vtt/shared';
import { animalHandMoved } from '../animal-hooks.js';
import { requireCampaignId } from '../combat-rows.js';
import { refuseMoveBeforeSightedFight } from '../foe-sighting.js';
import { validateTokenMove } from '../movement.js';
import { operatedMoveFor } from '../netdevices.js';
import { refuseMoveWhileJackedIn } from '../netrun-io.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { requireCampaignToken, toSnapScene } from '../token-rows.js';
import { approveWalk } from '../walks.js';

/**
 * „Idę tędy” (etap 52) — trasa marszu gracza zgłoszona przed pierwszym krokiem.
 *
 * Sprawdzana w całości tak samo jak lądowanie (`validateTokenMove` na sucho:
 * Stop, mgła, ściany, figury, statusy, Tura — z kartą odmowy w walce),
 * ale bez płacenia: metry pobiera lądowanie, za przebyty kawałek. Puli
 * Eksploracji marsz nie pyta (24.10) — idzie do celu jednym ciągiem. Przyjęta trasa
 * czeka w `walks.ts` na klatki marszu, które `performTokenMove` na nią rzutuje.
 *
 * MG może ją zgłosić bez skutku — jego klatek nic nie pilnuje.
 */
export const tokenWalkEvent = defineEvent<TokenWalkPayload, { tokenId: string }>({
  name: 'token:walk',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    const isGm = user.role === ROLE_GM;
    // Etap 70c: dron przejęty w Sieci jeździ ręką netrunnera (`operatorOf`),
    // choć `ownerId` się nie zmienia — także ukryty, bo operator go widzi.
    const operated =
      !isGm && token.ownerId !== user.id
        ? await operatedMoveFor(deps, campaignId, user, token.id)
        : null;
    if (!isGm && token.hidden && !operated) throw new RealtimeError('TOKEN_NOT_FOUND');
    if (!isGm && token.ownerId !== user.id && !operated) throw new RealtimeError('FORBIDDEN');
    if (!isGm && scene.playerMove === 'stop') throw new RealtimeError('MOVE_LOCKED');
    // Etap 65b: figura w fotelu jedzie z autem, nie chodzi — także u MG
    // (04.11.2026: przypadkowy klik w jezdnię wyprowadzał NPC-a z fotela przez
    // barierę). Wysiadka zostaje przeciągnięciem ręką MG (`performTokenMove`).
    if (token.sceneVehicleId !== null) throw new RealtimeError('IN_VEHICLE');
    // 02.11.2026 (MG): podłączony netrunner stoi, dopóki się nie odłączy.
    await refuseMoveWhileJackedIn(deps.ctx.prisma, token.id, isGm);
    await refuseMoveBeforeSightedFight(deps, scene.id, user);
    const points = sanitizeTokenPath(payload?.route);
    if (!points) throw new RealtimeError('BAD_REQUEST');

    const snapScene = toSnapScene(scene);
    const from = { x: token.x, y: token.y };
    const legs = points.map((point) => clampTokenPosition(point.x, point.y, token.size, snapScene));
    // Koniec trasy przyciąga się tak, jak przyciągnie go lądowanie: punkty
    // jadą po drucie zaokrąglone do piksela, a na kratce o ułamkowym boku
    // przekątna do (356, 356) zamiast (356,36, 356,36) to „2,9 m” zamiast
    // „2,8 m” — dość, żeby budżet policzony u klienta co do metra odmówił
    // (T6b 6.6b, 18.10). Ocenia się trasę, za którą lądowanie zapłaci.
    const last = legs[legs.length - 1]!;
    const to = snapTokenPosition(last.x, last.y, token.size, snapScene);
    legs[legs.length - 1] = to;
    if (!isGm) {
      await validateTokenMove(
        deps,
        campaignId,
        user,
        {
          scene,
          token,
          from,
          to,
          path: legs,
          marched: true,
          ...(payload.extra === true && !operated ? { extra: true } : {}),
          ...(operated ? { operated } : {}),
        },
        { dryRun: true },
      );
    }
    approveWalk(token.id, {
      userId: user.id,
      sceneId: scene.id,
      route: [from, ...legs],
      ...(payload.extra === true ? { extra: true } : {}),
    });
    animalHandMoved(token.id);
    return { tokenId: token.id };
  },
});
