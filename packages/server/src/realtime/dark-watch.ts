import type { SightNoticedBroadcast } from '@vtt/shared';
import { readTokenSneak, tokenCentre, tokenTableName } from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import type { LivePosition } from './foe-sighting.js';
import type { RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import { gmRoom } from './state.js';
import { warmTokenIds } from './thermal.js';
import { toTokenView } from './token-rows.js';
import {
  figureObserves,
  isPointObservable,
  loadVisionContext,
  tokenSightFor,
  usesDarkness,
} from './vision.js';

/**
 * Wróg z optyką widzi w ciemności figurę drużyny, a drużyna jego nie (etap 86,
 * decyzja MG z 13.12.2026): MG dostaje pasek i sam decyduje o starciu. Gracze
 * nie dowiadują się niczego — starcie z zauważenia (etap 56) dalej zakładają
 * tylko oczy drużyny.
 *
 * Liczy się wyłącznie to, co widać **dzięki optyce**: kogoś w świetle widzi
 * każdy wróg i o tym pasek milczy jak dotąd. Skradających się pilnuje osobny
 * rzut (`runSneakSpotting`).
 */

/** Po tylu ms bez kontaktu ta sama para daje nowy pasek. */
const RENOTICE_AFTER_MS = 60_000;

/** Scena → „wróg|figura” → od kiedy wróg jej nie widzi (`null` — widzi teraz). */
const watched = new Map<string, Map<string, number | null>>();

export async function noticeFromDark(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  input: {
    /** Wrogowie zdolni patrzeć, których nie ma w walce ani w oczach drużyny. */
    foes: readonly Token[];
    live: LivePosition | undefined;
  },
): Promise<void> {
  if (!usesDarkness(scene)) return;
  const pairs = await darkPairs(deps, scene, input.foes, input.live);
  const known = watched.get(scene.id) ?? new Map<string, number | null>();
  const now = Date.now();
  const current = new Set(pairs.map(({ foe, member }) => `${foe.id}|${member.id}`));
  for (const [key, lostAt] of known) {
    if (current.has(key)) continue;
    if (lostAt === null) known.set(key, now);
    else if (now - lostAt > RENOTICE_AFTER_MS) known.delete(key);
  }
  const fresh = new Map<string, { member: Token; foes: Token[] }>();
  for (const { foe, member } of pairs) {
    const key = `${foe.id}|${member.id}`;
    if (!known.has(key)) {
      const entry = fresh.get(member.id) ?? { member, foes: [] };
      entry.foes.push(foe);
      fresh.set(member.id, entry);
    }
    known.set(key, null);
  }
  if (known.size > 0) watched.set(scene.id, known);
  else watched.delete(scene.id);

  if (fresh.size === 0) return;
  // Jeden pasek na sprawdzenie: następny tego samego tematu zastąpiłby poprzedni.
  const lines = [...fresh.values()].map(({ member, foes }) => {
    const names = foes.map((foe) => foe.name).join(', ');
    const verb = foes.length > 1 ? 'widzą' : 'widzi';
    return `${names} ${verb} w ciemności: ${tokenTableName(member, member.name)}.`;
  });
  deps.io.to(gmRoom(campaignId)).emit('sight:noticed', {
    sceneId: scene.id,
    pairs: [...fresh.values()].flatMap(({ member, foes }) =>
      foes.map((foe) => ({ observerId: foe.id, targetId: member.id })),
    ),
    text: `${lines.join(' ')} Drużyna o tym nie wie.`,
  } satisfies SightNoticedBroadcast);
}

/** Pary wróg–figura drużyny, w których wróg widzi tylko dzięki optyce. */
async function darkPairs(
  deps: RealtimeDeps,
  scene: Scene,
  foes: readonly Token[],
  live: LivePosition | undefined,
): Promise<{ foe: Token; member: Token }[]> {
  if (foes.length === 0) return [];
  const prisma = deps.ctx.prisma;
  const party = (
    await prisma.token.findMany({
      where: { sceneId: scene.id, ownerId: { not: null }, sceneVehicleId: null },
    })
  ).filter((member) => !readTokenSneak(member.sneak));
  if (party.length === 0) return [];
  const context = await loadVisionContext(prisma, scene);
  const watchers = foes.filter((foe) => context.senses.has(foe.id));
  if (watchers.length === 0) return [];
  const warm = await warmTokenIds(prisma, scene.id, context);
  const sceneView = toSceneView(scene);
  const at = (token: Token) =>
    live?.tokenId === token.id ? { ...token, ...placeOf(live) } : token;

  const pairs: { foe: Token; member: Token }[] = [];
  for (const foeRow of watchers) {
    const foe = at(foeRow);
    const sight = tokenSightFor(scene, foe, context);
    for (const memberRow of party) {
      const centre = tokenCentre(toTokenView(at(memberRow), true), sceneView);
      if (!figureObserves(sight, centre, context.overrides, warm.has(memberRow.id))) continue;
      const plain = isPointObservable(
        centre,
        sight.polygons,
        sight.partyLighting,
        context.overrides,
        sight.figurePolygons,
      );
      if (!plain) pairs.push({ foe: foeRow, member: memberRow });
    }
  }
  return pairs;
}

/** Miejsce i kierunek figury w marszu, których baza jeszcze nie zna. */
export function placeOf(live: LivePosition): Pick<Token, 'x' | 'y'> & { facing?: number } {
  return {
    x: live.x,
    y: live.y,
    ...(live.facing !== undefined ? { facing: live.facing } : {}),
  };
}
