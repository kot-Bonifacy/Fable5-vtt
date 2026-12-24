import type { CreatureAttitude, CreatureMeeting, CreatureStranger, ScenePoint } from '@vtt/shared';
import {
  CPRED_SCENT_BONUS,
  CPRED_SCENT_RANGE_M,
  CPRED_SCENT_SKILL_ID,
  CREATURE_FOLLOW_DISTANCE_M,
  CREATURE_LEASH_M,
  CREATURE_STRANGER_COOLDOWN_MS,
  buildMeetingSchema,
  compileMeetingPrompt,
  coverMovementSegments,
  cpredHidingDv,
  cpredHidingDvText,
  cpredScentDetects,
  cpredScentInRange,
  cpredScentKey,
  creatureFollowsOwner,
  creatureMainStranger,
  creatureMeetingNeedsBrain,
  creatureMeetingReflex,
  creatureScentExpression,
  describeCreatureDecision,
  isMachineGlyph,
  isTokenDisposition,
  isSegmentClear,
  metresBetweenTokens,
  metresForRules,
  metresPerPixel,
  movementSegments,
  parseCharacterData,
  parseMeetingDecision,
  planWalk,
  readTokenSightings,
  routeLengths,
  sanitizeTokenGlyph,
  tokenCentre,
  tokenDisposition,
  tokenTableName,
  walkGridForScene,
  writeTokenSightings,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { sheetTurnForfeit } from '../sheets.js';
import { animalOwnerUser, detached } from './animal-brain.js';
import { provideAnimalAlert } from './animal-hooks.js';
import { askAnimal } from './animal-mind.js';
import {
  actOnMeeting,
  animalCaughtScent,
  animalOnErrand,
  animalSearching,
  roamingDog,
  speakAsDog,
  traceRoaming,
  type RoamingDog,
} from './animal-roam.js';
import { lookAround } from './animal-senses.js';
import { normalizeOffset } from './turn-numbers.js';
import { logBotDecision } from './bot-runtime.js';
import { campaignGmHand } from './campaign-gm.js';
import { loadCombat, readTokenStatuses } from './combat-rows.js';
import { rollServerSkillTest } from './rolls/situation.js';
import { fetchSceneCovers } from './covers-io.js';
import { createMixedRng } from './dice-rng.js';
import { outsideSighting, type LivePosition } from './foe-sighting.js';
import { hidersOnScene, stealthOf } from './hidden-figures.js';
import type { RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import { toTokenView } from './token-rows.js';
import { turnTokenToward } from './tokens/facing.js';
import { fetchSceneWalls } from './walls-io.js';
import { logGmZoneLine } from './zone-log.js';

/**
 * Nos i oczy psa (etap 83e, decyzje MG z 11.12 i 12.12.2026) — wołane z kolejki
 * `checkSighting`, czyli po każdej zmianie tego, gdzie kto stoi.
 *
 * **Węch** działa w obu trybach i także w walce: ukryta figura MG w 6 m drogi
 * (przez ścianę nie) → raz na kryjówkę ukryta Percepcja psa +2 przeciw Skradaniu
 * albo `spotDv`. Sukces niczego nie odsłania — pies staje, obraca się w tamtą
 * stronę i warczy, a wynik zna MG. Zwykłej Percepcji w drodze przeciw ukrytym
 * figurom pies nie rzuca wcale (`hidden-figures.ts`).
 *
 * **Obcy** to sprawa psa samodzielnego poza walką: nowa figura w jego polu
 * widzenia, raz na figurę, najwyżej co 30 s. Neutralnego ocenia model, Wroga
 * i Przyjaznego — odruch od razu (`creatures/peace.ts`).
 */

type DogRow = Token & { character: Character };

/**
 * Kogo ten pies już poznał i w jakiej postawie — pamięć procesu, jak marsze
 * i tury. Figura przestawiona na postawę groźniejszą jest znów nowa (88b);
 * uspokojenie (Wróg → Neutralna po walce) spotkania nie budzi.
 */
const known = new Map<string, Map<string, CreatureAttitude>>();
const ATTITUDE_DANGER: Record<CreatureAttitude, number> = { hostile: 0, neutral: 1, friendly: 2 };
const reactedAt = new Map<string, number>();
const lookedAt = new Map<string, number>();
/** Wyczuł w marszu: obróci się dopiero po lądowaniu, bo lądowanie ustawia grot. */
const turnAfterLanding = new Map<string, ScenePoint>();

/** W klatkach marszu pies rozgląda się najwyżej co tyle. */
const LOOK_GAP_MS = 500;

/** Zapomina, kogo psy widziały — dla testów. */
export function forgetStrangers(): void {
  known.clear();
  reactedAt.clear();
  lookedAt.clear();
  turnAfterLanding.clear();
}

/** Mija 30 s od ostatniej reakcji, ale psy pamiętają, kogo znają — dla testów. */
export function forgetStrangerCooldown(): void {
  reactedAt.clear();
}

provideAnimalAlert(async (deps, campaignId, scene, live) => {
  if (scene.kind === 'chase') return;
  const rows = await deps.ctx.prisma.token.findMany({
    where: {
      sceneId: scene.id,
      sceneVehicleId: null,
      character: { ownerId: { not: null }, data: { contains: '"creature":{' } },
    },
    include: { character: true },
  });
  if (rows.length === 0) return;
  const session = await deps.ctx.prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { sessionStartedAt: true },
  });
  if (!session?.sessionStartedAt) return;
  for (const row of rows) {
    if (!row.character || sheetTurnForfeit(readTokenStatuses(row.statuses)) !== null) continue;
    const dog = row as DogRow;
    const moving = live?.tokenId === dog.id;
    const aim = turnAfterLanding.get(dog.id);
    if (aim && !moving) {
      turnAfterLanding.delete(dog.id);
      await turnTokenToward(deps, campaignId, scene, dog, aim);
    }
    await sniff(deps, campaignId, scene, moving ? { ...dog, x: live.x, y: live.y } : dog, live);
    await meetStrangers(deps, campaignId, scene, dog, live);
  }
});

async function ownerSneaks(
  deps: RealtimeDeps,
  scene: Scene,
  creature: { ownerCharacterId: string | null },
): Promise<boolean> {
  if (!creature.ownerCharacterId) return false;
  const owner = await deps.ctx.prisma.token.findFirst({
    where: { sceneId: scene.id, characterId: creature.ownerCharacterId, sneak: { not: null } },
    select: { id: true },
  });
  return owner !== null;
}

// ── Węch ─────────────────────────────────────────────────────────────────

/** Metry drogi nosem: ściany, zamknięte drzwi i osłony trzeba obejść. `null` — nie da się. */
async function scentPathMetres(
  deps: RealtimeDeps,
  scene: Scene,
  from: Pick<Token, 'x' | 'y'>,
  to: Pick<Token, 'x' | 'y'>,
): Promise<number | null> {
  const sceneView = toSceneView(scene);
  const cell = scene.gridSizePx;
  const perPixel = metresPerPixel(sceneView);
  if (cell <= 0 || perPixel <= 0) return null;
  const [walls, covers] = await Promise.all([
    fetchSceneWalls(deps.ctx.prisma, scene.id),
    fetchSceneCovers(deps.ctx.prisma, scene.id),
  ]);
  const solid = [...movementSegments(walls), ...coverMovementSegments(covers)];
  const plan = planWalk(from, to, {
    grid: walkGridForScene(
      sceneView,
      normalizeOffset(scene.gridOffsetX, cell),
      normalizeOffset(scene.gridOffsetY, cell),
    ),
    isPassable: () => true,
    canStep: (a, b) => isSegmentClear(a, b, solid),
    size: 1,
    radiusCells: Math.ceil(CPRED_SCENT_RANGE_M / (cell * perPixel)) + 1,
    smooth: false,
  });
  if (!plan || plan.truncated) return null;
  return metresForRules((routeLengths(plan.points).at(-1) ?? 0) * perPixel);
}

async function sniff(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  dog: DogRow,
  live: LivePosition | undefined,
): Promise<void> {
  const ownerId = dog.character.ownerId;
  if (!ownerId) return;
  const sceneView = toSceneView(scene);
  const extras = animalSearching(dog.id) ? [false, true] : [false];
  const reach: { hider: Token; key: string }[] = [];
  for (const hider of await hidersOnScene(deps, scene.id, dog)) {
    // Przestawiana ręką MG kryje się dopiero tam, gdzie stanie; kamera nie pachnie.
    if (hider.id === live?.tokenId || isMachineGlyph(sanitizeTokenGlyph(hider.glyph))) continue;
    const { users, tried } = readTokenSightings(hider.sightings);
    if (users.includes(ownerId)) continue;
    const key = extras
      .map((extra) => cpredScentKey(dog.character.id, extra))
      .find((candidate) => !tried.includes(candidate));
    if (!key) continue;
    // Droga nigdy nie jest krótsza niż linia prosta — planer dopiero potem.
    const straight = metresBetweenTokens(
      toTokenView(dog, true),
      toTokenView(hider, true),
      sceneView,
    );
    if (metresForRules(straight) > CPRED_SCENT_RANGE_M) continue;
    if (!cpredScentInRange(await scentPathMetres(deps, scene, dog, hider))) continue;
    reach.push({ hider, key });
  }
  if (reach.length === 0) return;

  const hand = await campaignGmHand(deps, campaignId);
  let found: Token | null = null;
  for (const { hider, key } of reach) {
    const hiding = cpredHidingDv(
      { stealth: await stealthOf(deps, hider), spotDv: hider.spotDv },
      createMixedRng(),
    );
    if (!hiding) continue;
    const { users, tried } = readTokenSightings(hider.sightings);
    await deps.ctx.prisma.token.update({
      where: { id: hider.id },
      data: { sightings: writeTokenSightings({ users, tried: [...tried, key] }) },
    });
    const roll = await rollServerSkillTest(deps, dog, CPRED_SCENT_SKILL_ID, hiding.dv, {
      extra: () => [{ label: 'Węch', value: CPRED_SCENT_BONUS }],
    });
    const success = roll !== null && cpredScentDetects(roll.total, hiding.dv);
    if (hand) {
      await logGmZoneLine(
        deps,
        campaignId,
        hand,
        tokenTableName(dog, dog.name),
        { tokenId: dog.id },
        'Węch — ukryta figura w pobliżu',
        `${roll ? `wynik ${roll.total}` : 'bez rzutu'} vs ${cpredHidingDvText(hiding)} — ${
          success ? 'wyczuwa' : 'nie wyczuwa'
        }: ${hider.name}`,
      );
    }
    if (success) found ??= hider;
  }
  if (!found) return;

  const owner = await animalOwnerUser(deps, dog.character);
  const creature = parseCharacterData(dog.character.data, deps.ctx.cpred).creature;
  if (!owner || !creature) return;
  animalCaughtScent(deps, dog.id);
  const aim = tokenCentre(toTokenView(found, true), sceneView);
  if (live?.tokenId === dog.id) turnAfterLanding.set(dog.id, aim);
  else await turnTokenToward(deps, campaignId, scene, dog, aim);
  await speakAsDog(
    deps,
    { card: dog.character, creature, owner, token: dog, scene },
    creatureScentExpression(creature.temperament, await ownerSneaks(deps, scene, creature)),
  );
}

// ── Obcy ─────────────────────────────────────────────────────────────────

async function meetStrangers(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  row: DogRow,
  live: LivePosition | undefined,
): Promise<void> {
  const creature = parseCharacterData(row.character.data, deps.ctx.cpred).creature;
  if (creature?.mode !== 'auto') return;
  const now = Date.now();
  if (live && now - (lookedAt.get(row.id) ?? 0) < LOOK_GAP_MS) return;
  const met = known.get(row.id) ?? new Map<string, CreatureAttitude>();
  known.set(row.id, met);
  const others = await deps.ctx.prisma.token.findMany({
    where: { sceneId: scene.id, ownerId: null },
    select: { id: true, glyph: true, disposition: true },
  });
  const attitudeOf = new Map(
    others.map((token) => [
      token.id,
      tokenDisposition({
        disposition: isTokenDisposition(token.disposition) ? token.disposition : null,
        playerControlled: false,
      }),
    ]),
  );
  const fresh = new Set(
    others
      .filter((token) => {
        if (isMachineGlyph(sanitizeTokenGlyph(token.glyph))) return false;
        const seenAs = met.get(token.id);
        return (
          seenAs === undefined ||
          ATTITUDE_DANGER[attitudeOf.get(token.id)!] < ATTITUDE_DANGER[seenAs]
        );
      })
      .map((token) => token.id),
  );
  if (fresh.size === 0) return;
  // Kogo pies widział w walce, ten po niej nie jest już nowy.
  const combat = await loadCombat(deps.ctx.prisma, scene.id);
  if (combat && combat.round >= 1) {
    for (const seat of combat.combatants) {
      if (seat.tokenId) met.set(seat.tokenId, attitudeOf.get(seat.tokenId) ?? 'neutral');
    }
    return;
  }
  if (now - (reactedAt.get(row.id) ?? 0) < CREATURE_STRANGER_COOLDOWN_MS) return;
  lookedAt.set(row.id, now);
  // Skradający się pan: pies milczy, a obcego zauważy dopiero potem.
  if (await ownerSneaks(deps, scene, creature)) return;
  const dog = await roamingDog(deps, campaignId, row.id);
  const view = dog
    ? await lookAround(deps, dog.owner, {
        campaignId,
        sceneId: scene.id,
        tokenId: row.id,
        fight: null,
        ...(live?.tokenId === row.id ? { live: { x: live.x, y: live.y } } : {}),
      })
    : null;
  if (!dog || !view) return;
  const sceneView = toSceneView(scene);
  const strangers: CreatureStranger[] = [];
  for (const figure of view.figures) {
    if (figure.pack || !fresh.has(figure.id)) continue;
    const token = view.seen.find((other) => other.id === figure.id);
    if (!token) continue;
    const fromOwner = view.ownerToken
      ? metresForRules(metresBetweenTokens(view.ownerToken, token, sceneView))
      : 0;
    strangers.push({
      id: figure.id,
      label: figure.label,
      distanceM: figure.distanceM,
      attitude: tokenDisposition({ disposition: token.disposition, playerControlled: false }),
      approachable: !figure.adjacent && fromOwner <= CREATURE_LEASH_M,
      ...(figure.memory ? { memory: figure.memory } : {}),
    });
  }
  if (strangers.length === 0) return;
  for (const stranger of strangers) met.set(stranger.id, stranger.attitude);
  reactedAt.set(row.id, now);

  const ownerM = view.ownerToken
    ? metresForRules(metresBetweenTokens(view.view, view.ownerToken, sceneView))
    : null;
  const meeting: CreatureMeeting = {
    name: dog.card.name,
    temperament: creature.temperament,
    quiet: creature.quiet,
    guarding: creature.order?.kind === 'guard' && creature.order.obeys,
    canMove: dog.canWalk && creatureFollowsOwner(creature.order),
    owner:
      ownerM === null
        ? null
        : { distanceM: ownerM, adjacent: ownerM <= CREATURE_FOLLOW_DISTANCE_M },
    strangers,
    lessons: dog.brain.data.lessons.filter((lesson) => lesson.enabled).map((lesson) => lesson.text),
  };
  // Model odpowiada dłużej niż klatka marszu, a kolejka zauważenia nie czeka na psa.
  outsideSighting(() => {
    void react(detached(deps), campaignId, dog, meeting).catch((error: unknown) =>
      deps.log.warn({ err: error, tokenId: row.id }, 'animal meeting failed'),
    );
  });
}

async function react(
  deps: RealtimeDeps,
  campaignId: string,
  seen: RoamingDog,
  meeting: CreatureMeeting,
): Promise<void> {
  const asked = creatureMeetingNeedsBrain(meeting)
    ? await askAnimal(deps, {
        campaignId,
        botId: seen.brain.row.id,
        prompt: compileMeetingPrompt(meeting),
        schema: buildMeetingSchema(meeting),
        parse: (raw) => parseMeetingDecision(raw, meeting),
        signal: new AbortController().signal,
      })
    : null;
  const decision = asked?.decision ?? creatureMeetingReflex(meeting);
  const main = creatureMainStranger(meeting.strangers);
  // Zanim model odpowiedział, pies mógł wejść w walkę albo stracić pana.
  const dog = await roamingDog(deps, campaignId, seen.token.id);
  if (!decision || !main || !dog) return;
  if (!animalOnErrand(dog.token.id)) {
    const target = await deps.ctx.prisma.token.findUnique({ where: { id: main.id } });
    if (target) {
      const aim = tokenCentre(toTokenView(target, true), toSceneView(dog.scene));
      await turnTokenToward(deps, campaignId, dog.scene, dog.token, aim);
    }
  }
  await speakAsDog(deps, dog, decision);
  if (dog.canWalk && creatureFollowsOwner(dog.creature.order)) actOnMeeting(deps, dog, decision);

  const labelOf = (id: string) => meeting.strangers.find((row) => row.id === id)?.label;
  const reason = `Nowa figura: ${main.label}`;
  traceRoaming(deps, dog, {
    decision: decision.action,
    optionLabel: describeCreatureDecision(decision, labelOf),
    reason: asked && !asked.decision ? `${reason} · odruch: ${asked.detail}` : reason,
    decisionMs: asked?.tookMs ?? 0,
    retried: asked?.retried ?? false,
  });
  void logBotDecision(deps, {
    kind: 'animal-meeting',
    campaignId,
    botId: dog.brain.row.id,
    botName: dog.brain.row.name,
    strangers: meeting.strangers.map(
      (row) =>
        `${row.label} (${row.attitude}${row.memory ? `, ${row.memory.feeling}` : ''}) ${row.distanceM} m`,
    ),
    raw: asked?.raw ?? '',
    error: asked?.error ?? null,
    reflex: asked?.decision ? false : (asked?.detail ?? true),
    decision,
    tookMs: asked?.tookMs ?? 0,
  });
}
