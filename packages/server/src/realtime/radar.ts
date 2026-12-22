import {
  ROLE_GM,
  cpredChromeRadar,
  metresBetween,
  parseCharacterData,
  radarAngleDeg,
  radarCompass,
  radarStep,
  tokenCentre,
  type RadarCandidate,
  type RadarPingBroadcast,
  type SessionUser,
} from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import { sheetIsContainer } from '../sheets.js';
import { chatFigure } from './chat-figure.js';
import { deliverChatMessageTo, insertChatMessage } from './chat-io.js';
import { campaignRoom } from './state.js';
import type { RealtimeDeps } from './registry.js';
import { controllerIds, fetchSceneTokensFor, loadLinkedSheets } from './token-rows.js';
import { hasClearShot, loadVisionContext, toMeasureScene } from './vision.js';

/**
 * Radar/Sonar (etap 79h1, G10; decyzje MG z 05.12) — sygnał i kierunek ruchu.
 *
 * Woła go `checkSighting` po każdej zmianie tego, co gracze mogą widzieć (ruch
 * figury, klatka marszu), w tej samej kolejce sceny. Dla każdego gracza, który
 * ogląda scenę i prowadzi figurę z radarem, liczy kontakty: figury bez gracza,
 * w zasięgu radaru, bez ściany ani osłony po drodze (`hasClearShot` — wiązka
 * nie przechodzi przez osłony) i **niewidziane przez tego gracza**. Nowy
 * kontakt, który się ruszył, pika: strzałka przy figurze (`radar:ping`, tylko
 * jego gniazda) i wiersz czatu dla niego i MG (`gmaction` — gracz widzi go
 * w historii przez `authorId`).
 *
 * Stan kontaktów i ostatnie pozycje figur żyją w pamięci procesu: restart
 * serwera zaczyna radar od zera, co najwyżej przemilcza jeden ruch.
 * Scena pościgu radaru nie ma — wszystko na niej jedzie.
 */

/** Kontakty: scena → (konto + figura z radarem) → figury już zgłoszone. */
const contacts = new Map<string, Map<string, Set<string>>>();
/** Ostatnie znane pozycje figur sceny — z nich wiadomo, kto się ruszył. */
const lastPositions = new Map<string, Map<string, { x: number; y: number }>>();

/**
 * Figury, które ruszyły się ruchem (`performTokenMove`) od poprzedniego
 * przebiegu — także te, których poprzedniej pozycji radar jeszcze nie zna
 * (świeżo postawione, pierwszy ruch po starcie serwera).
 */
const marked = new Map<string, Set<string>>();

/** Ruch figury — woła `performTokenMove` przed `checkSighting`. */
export function markRadarMoved(sceneId: string, tokenId: string): void {
  const set = marked.get(sceneId) ?? new Set<string>();
  set.add(tokenId);
  marked.set(sceneId, set);
}

/** Tani sit przed parsowaniem karty: wpis i nazwa radaru mają to słowo. */
const RADAR_HINT = /radar/i;

/** Pozycja na żywo z klatki marszu, która jeszcze nie leży w bazie. */
export interface RadarLivePosition {
  tokenId: string;
  x: number;
  y: number;
}

/** Zapomina scenę (testy i dezaktywacja nie potrzebują, ale porządek jest tani). */
export function forgetRadarScene(sceneId: string): void {
  contacts.delete(sceneId);
  lastPositions.delete(sceneId);
  marked.delete(sceneId);
}

export async function checkRadar(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  live?: RadarLivePosition,
): Promise<void> {
  if (!scene.active || scene.kind === 'chase') {
    forgetRadarScene(scene.id);
    return;
  }
  const prisma = deps.ctx.prisma;
  const rows = (await prisma.token.findMany({ where: { sceneId: scene.id } })).map((row) =>
    live && live.tokenId === row.id ? { ...row, x: live.x, y: live.y } : row,
  );

  const before = lastPositions.get(scene.id);
  const moved = new Set(
    rows
      .filter((row) => {
        const was = before?.get(row.id);
        return was !== undefined && (was.x !== row.x || was.y !== row.y);
      })
      .map((row) => row.id),
  );
  for (const id of marked.get(scene.id) ?? []) moved.add(id);
  marked.delete(scene.id);
  lastPositions.set(scene.id, new Map(rows.map((row) => [row.id, { x: row.x, y: row.y }])));

  const characters = await prisma.character.findMany({
    where: { id: { in: rows.map((row) => row.characterId).filter((id): id is string => !!id) } },
  });
  const byId = new Map(characters.map((character) => [character.id, character]));

  /** Figury z działającym radarem i ich zasięg. */
  const radars = new Map<string, { label: string; rangeM: number }>();
  for (const row of rows) {
    const character = row.characterId ? byId.get(row.characterId) : undefined;
    // Woła się przy każdej klatce marszu: kartę bez słowa „radar” nie ma po co parsować.
    if (!character || !RADAR_HINT.test(character.data) || sheetIsContainer(character)) continue;
    const radar = cpredChromeRadar(parseCharacterData(character.data, deps.ctx.cpred));
    if (radar) radars.set(row.id, radar);
  }
  const sceneContacts = contacts.get(scene.id) ?? new Map<string, Set<string>>();
  contacts.set(scene.id, sceneContacts);
  if (radars.size === 0) {
    sceneContacts.clear();
    return;
  }
  const linked = await loadLinkedSheets(prisma, deps.ctx.cpred, rows);

  const measure = toMeasureScene(scene);
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  const viewers = new Map<string, SessionUser>();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== scene.id) continue;
    viewers.set(data.user.id, data.user);
  }

  const context = await loadVisionContext(prisma, scene);
  const alive = new Set<string>();
  for (const user of viewers.values()) {
    const holders = rows.filter(
      (row) =>
        radars.has(row.id) &&
        controllerIds(row, row.characterId ? linked.get(row.characterId) : undefined).has(user.id),
    );
    if (holders.length === 0) continue;
    const seen = new Set(
      (
        await fetchSceneTokensFor(
          prisma,
          deps.ctx.cpred,
          scene,
          user,
          context,
          live ? { tokenId: live.tokenId, x: live.x, y: live.y } : undefined,
        )
      ).map((view) => view.id),
    );
    for (const holder of holders) {
      const radar = radars.get(holder.id)!;
      const key = `${user.id}\u0000${holder.id}`;
      alive.add(key);
      const from = tokenCentre(holder, measure);
      const candidates: RadarCandidate[] = [];
      const centres = new Map<string, { x: number; y: number }>();
      for (const row of rows) {
        if (row.id === holder.id || !blipworthy(row, byId, linked)) continue;
        const to = tokenCentre(row, measure);
        centres.set(row.id, to);
        const contact =
          !seen.has(row.id) &&
          metresBetween(from, to, measure) <= radar.rangeM &&
          hasClearShot(context, from, to);
        candidates.push({ id: row.id, contact, moved: moved.has(row.id) });
      }
      const step = radarStep(sceneContacts.get(key) ?? new Set(), candidates);
      sceneContacts.set(key, step.next);
      for (const id of step.pings) {
        await sendPing(deps, campaignId, scene, user, holder, radar.label, from, centres.get(id)!);
      }
    }
  }
  // Gracz wyszedł albo figura straciła radar — jego kontakty przepadają.
  for (const key of [...sceneContacts.keys()]) if (!alive.has(key)) sceneContacts.delete(key);
}

/** Czy ta figura może pikać: ma się czym ruszać i nie jest drużyną. */
function blipworthy(
  row: Token,
  characters: Map<string, { data: string }>,
  linked: Awaited<ReturnType<typeof loadLinkedSheets>>,
): boolean {
  const character = row.characterId ? characters.get(row.characterId) : undefined;
  if (character && sheetIsContainer(character)) return false;
  // Figury graczy to drużyna — widać je na liście i radar o nich nie mówi.
  if (controllerIds(row, row.characterId ? linked.get(row.characterId) : undefined).size > 0) {
    return false;
  }
  return true;
}

async function sendPing(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  user: SessionUser,
  holder: Token,
  label: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const angleDeg = radarAngleDeg(from, to);
  const direction = radarCompass(angleDeg);
  const ping: RadarPingBroadcast = { sceneId: scene.id, tokenId: holder.id, angleDeg, direction };
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser };
    if (data.user.id === user.id) member.emit('radar:ping', ping);
  }
  const speaker = holder.characterId
    ? (
        await deps.ctx.prisma.character.findUnique({
          where: { id: holder.characterId },
          select: { name: true },
        })
      )?.name
    : null;
  const message = await insertChatMessage(deps.ctx.prisma, {
    campaignId,
    authorId: user.id,
    kind: 'gmaction',
    text: `📡 ${label}: ruch — ${direction}`,
    speakerName: speaker ?? holder.name,
    figure: await chatFigure(deps, { tokenId: holder.id }),
    sceneId: scene.id,
  });
  await deliverChatMessageTo(deps, campaignId, message, [user.id], true);
}
