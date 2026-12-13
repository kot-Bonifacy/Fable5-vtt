import type {
  SceneIdPayload,
  SceneTemplate,
  SceneTemplateCreatePayload,
  SceneTemplateCreateResult,
  SceneTemplateSummary,
  SceneViewBroadcast,
} from '@vtt/shared';
import {
  CONTAINER_PRESET_LOOKS,
  NET_SCENE_CONTROL_DV,
  ROLE_GM,
  chaseLaneOf,
  freshChasePlanEntry,
  remapChasePlan,
  chaseRoadByUrl,
  chaseSnapToLane,
  clampChaseVehicle,
  cpredCatalogBoughtRow,
  cpredKeyRow,
  cpredTemplateChromeAndDeck,
  cpredTemplateChromeIds,
  cpredTemplateContainerSheet,
  cpredTemplateLockRule,
  cpredTemplateNetArchitecture,
  cpredTemplateNetProgramIds,
  cpredTemplateNpcEntryIds,
  cpredTemplateNpcFinish,
  cpredTemplateNpcInput,
  cpredTemplateVehicleStats,
  isCriticalInjuryEntry,
  isNetDefenseEntry,
  namedCriticalInjuryRow,
  isVehicleEntry,
  mergeCharacterData,
  netDifficultyDv,
  netrunningDataOf,
  readCpredAnimalStock,
  readCpredTemplateAnimals,
  readCpredTemplateAssortment,
  cpredTemplateMerchantRows,
  readCpredTemplateContainer,
  readCpredTemplateNets,
  readCpredTemplateNpc,
  readCpredTemplateNpcExtras,
  readCpredTemplateVehicle,
  readCpredTemplateZone,
  resolveWeapon,
  sceneTemplatePoint,
  sceneTemplateSummary,
  seatedTokenPosition,
  vehicleSeatCentre,
  type CompendiumEntry,
  type CpredAnimalForSale,
  type CpredCharacterData,
  type CpredCriticalInjuryRow,
  type CpredTemplatePlacedFigure,
  type PurchasedRow,
} from '@vtt/shared';
import { randomBytes } from 'node:crypto';
import type { Character, Prisma, Scene, Vehicle } from '../generated/prisma/client.js';
import { loadSamplePortraits, prepareTemplatePortraits } from '../sample-portraits.js';
import { loadSceneTemplate, loadSceneTemplates, sceneTemplatesRoot } from '../scene-templates.js';
import { vehicleBodyColumns, vehicleCatalog } from '../vehicles.js';
import { emitCharacterDelete, emitCharacterUpsert, toCharacterView } from './character-io.js';
import { npcSheetFrom } from './characters.js';
import { chaseBodyOf, chaseGeometry } from './chase.js';
import { chaseKeepGapSq } from './chase-autopilot.js';
import { campaignEntry } from './compendium.js';
import { nextRowId } from './economy.js';
import { emitMerchantShops } from './merchant.js';
import { emitList as emitNetList } from './netrunning.js';
import { refreshNetCameraSight } from './netrun-io.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { emitSceneList, requireCampaignScene, switchViewedScene, toSceneView } from './scenes.js';
import { endCampaignSneaks } from './sneak.js';
import { sceneRoom } from './state.js';
import { releaseTargetsOffScene } from './target.js';
import { createCharacterToken } from './tokens.js';
import { forgetScene } from './undo-buffer.js';
import { emitVehicleGone, emitVehicleUpsert } from './vehicles.js';

/**
 * Sceny przykładowe (etap 66): lista wzorców z repo i założenie kopii
 * w kampanii MG. Kopia jest zwykłą sceną kampanii — z jej autami (pojazdy MG
 * bez właściciela), kartami NPC-ów, notatkami warstwy MG, od 66b także
 * ścianami, osłonami, gniazdami Sieci i Architekturami, a od 66e światłami,
 * zamkami otworów, strefami bronionymi i pojemnikami — więc dalej żyje jak
 * każda inna: edycja, paczka, kopia zapasowa, usunięcie.
 */

function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

export const sceneTemplatesEvent = defineEvent<void, SceneTemplateSummary[]>({
  name: 'scene:templates',
  role: ROLE_GM,
  handler: async ({ deps, socket }) => {
    requireCampaignId(socket.data);
    const templates = await loadSceneTemplates(sceneTemplatesRoot(deps.ctx.config), deps.log);
    return templates.map(sceneTemplateSummary);
  },
});

export const sceneFromTemplateEvent = defineEvent<
  SceneTemplateCreatePayload,
  SceneTemplateCreateResult
>({
  name: 'scene:from-template',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    if (typeof payload?.templateId !== 'string') throw new RealtimeError('BAD_REQUEST');
    const template = await loadSceneTemplate(
      sceneTemplatesRoot(deps.ctx.config),
      payload.templateId,
      deps.log,
    );
    if (!template) throw new RealtimeError('TEMPLATE_NOT_FOUND');
    const created = await instantiateSceneTemplate(deps, campaignId, template);
    await emitSceneList(deps, campaignId);
    await emitTemplateRows(deps, campaignId, created);
    return {
      sceneId: created.scene.id,
      missing: created.missing,
      quietShops: created.quietShops,
      takenAnimals: created.takenAnimals,
    };
  },
});

/**
 * „Resetuj scenę” (29.11, zlecenie MG): scena ze wzorca wraca do stanu
 * z pliku. MG wstawiał dotąd wzorzec drugi raz, a stara kopia zostawiała karty
 * NPC-ów i czynny sklep — gracz widział między sesjami dwa razy „U Piotra”.
 * Nowa kopia stoi pod tą samą nazwą i w tym samym miejscu listy; figury graczy
 * wracają na miejsce startu, jak przy pierwszym wejściu. Działa także na
 * scenie aktywnej (gracze dostają świeżą od razu), ale nie w trakcie walki.
 */
export const sceneResetEvent = defineEvent<SceneIdPayload, SceneTemplateCreateResult>({
  name: 'scene:reset',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const old = await requireCampaignScene(prisma, campaignId, payload?.sceneId);
    if (old.templateId === null) throw new RealtimeError('NOT_FROM_TEMPLATE');
    if (await prisma.combat.findUnique({ where: { sceneId: old.id }, select: { id: true } })) {
      throw new RealtimeError('COMBAT_ACTIVE');
    }
    const template = await loadSceneTemplate(
      sceneTemplatesRoot(deps.ctx.config),
      old.templateId,
      deps.log,
    );
    if (!template) throw new RealtimeError('TEMPLATE_NOT_FOUND');
    const players = await prisma.character.findMany({
      where: { campaignId, ownerId: { not: null }, tokens: { some: { sceneId: old.id } } },
      orderBy: { createdAt: 'asc' },
    });

    const created = await instantiateSceneTemplate(deps, campaignId, template, { replace: old });
    forgetScene(campaignId, old.id);
    const scene = created.scene;
    for (const id of created.removed.characters) {
      await emitCharacterDelete(deps, campaignId, id, null);
    }
    for (const id of created.removed.vehicles) {
      await emitVehicleGone(deps, campaignId, id, null);
    }
    for (const character of players) {
      await createCharacterToken(deps, campaignId, scene, character);
    }
    // Kto patrzył na starą scenę (przy aktywnej — cały stół), patrzy na nową.
    const view = toSceneView(scene);
    for (const viewer of await deps.io.in(sceneRoom(old.id)).fetchSockets()) {
      await switchViewedScene(viewer, scene.id);
      const broadcast: SceneViewBroadcast = { scene: view };
      viewer.emit('scene:view', broadcast);
    }
    if (scene.active) {
      releaseTargetsOffScene(deps, campaignId, scene.id);
      await endCampaignSneaks(deps, campaignId);
    }
    await emitSceneList(deps, campaignId);
    await emitTemplateRows(deps, campaignId, created, created.removed.architectures > 0);
    return {
      sceneId: scene.id,
      missing: created.missing,
      quietShops: created.quietShops,
      takenAnimals: created.takenAnimals,
    };
  },
});

/** Rozsyła to, co kopia wzorca założyła poza sceną: auta, karty, Sieć, sklepy. */
async function emitTemplateRows(
  deps: RealtimeDeps,
  campaignId: string,
  created: Awaited<ReturnType<typeof instantiateSceneTemplate>>,
  netChanged = false,
): Promise<void> {
  for (const vehicle of created.vehicles) await emitVehicleUpsert(deps, campaignId, vehicle);
  for (const character of created.characters) {
    await emitCharacterUpsert(deps, campaignId, toCharacterView(character, deps.ctx.cpred));
  }
  if (created.architectures > 0 || netChanged) {
    await emitNetList(deps, campaignId);
    // Uśpione drony wzorca (urządzenia z `on: false`) dostają naklejkę
    // „Wyłączony” od razu, a nie przy pierwszym podłączeniu (70f).
    await refreshNetCameraSight(deps, campaignId);
  }
  // Reset mógł zdjąć sklep starej kopii, choćby nowa żadnego nie założyła.
  if (created.merchants > 0 || created.removed.characters.length > 0) {
    await emitMerchantShops(deps, campaignId);
  }
}

/** Id wierszy, które kopia wzorca założyła poza sceną (`Scene.templateRows`). */
interface TemplateRows {
  characters: string[];
  vehicles: string[];
  architectures: string[];
}

interface TemplateRowsRemoved {
  characters: string[];
  vehicles: string[];
  architectures: number;
}

function readTemplateRows(raw: string | null): TemplateRows {
  const ids = (value: unknown) =>
    Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  try {
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return {
      characters: ids(parsed.characters),
      vehicles: ids(parsed.vehicles),
      architectures: ids(parsed.architectures),
    };
  } catch {
    return { characters: [], vehicles: [], architectures: [] };
  }
}

/**
 * Kasuje scenę ze wzorca i to, co wzorzec założył poza nią. Karta zostaje,
 * gdy MG dał ją graczowi albo postawił jej figurę na innej scenie; auto —
 * gdy ma właściciela albo stoi na innej scenie. Sklep idzie kaskadą karty.
 */
async function removeTemplateScene(
  tx: Prisma.TransactionClient,
  campaignId: string,
  scene: Scene,
): Promise<TemplateRowsRemoved> {
  const rows = readTemplateRows(scene.templateRows);
  await tx.scene.delete({ where: { id: scene.id } });
  const characters = (
    await tx.character.findMany({
      where: { id: { in: rows.characters }, campaignId, ownerId: null, tokens: { none: {} } },
      select: { id: true },
    })
  ).map((row) => row.id);
  if (characters.length > 0) await tx.character.deleteMany({ where: { id: { in: characters } } });
  const vehicles = (
    await tx.vehicle.findMany({
      where: {
        id: { in: rows.vehicles },
        campaignId,
        ownerCharacterId: null,
        placement: { is: null },
      },
      select: { id: true },
    })
  ).map((row) => row.id);
  if (vehicles.length > 0) await tx.vehicle.deleteMany({ where: { id: { in: vehicles } } });
  const architectures = await tx.netArchitecture.deleteMany({
    where: { id: { in: rows.architectures }, campaignId },
  });
  return { characters, vehicles, architectures: architectures.count };
}

/**
 * Czyj jest ten portret: imię karty albo szyld handlarza, u którego stoi takie
 * samo zwierzę. Zwierzę jest niepowtarzalne, więc kupione (pies gracza) ani
 * wyłożone w drugiej kopii sceny nie staje na ladzie po raz drugi.
 */
async function portraitHolder(
  tx: Prisma.TransactionClient,
  campaignId: string,
  url: string,
): Promise<string | undefined> {
  const card = await tx.character.findFirst({
    where: { campaignId, portraitUrl: url },
    select: { name: true },
  });
  if (card) return card.name;
  const shops = await tx.merchant.findMany({
    where: { campaignId },
    select: { sign: true, animals: true, character: { select: { name: true } } },
  });
  const shop = shops.find((row) =>
    readCpredAnimalStock(row.animals).some((animal) => animal.portraitUrl === url),
  );
  return shop ? shop.sign || shop.character.name : undefined;
}

/** Nazwa kopii: nazwa wzorca, a gdy już jest w kampanii — z numerem („… 2”). */
async function freeSceneName(
  deps: RealtimeDeps,
  campaignId: string,
  name: string,
): Promise<string> {
  const taken = new Set(
    (await deps.ctx.prisma.scene.findMany({ where: { campaignId }, select: { name: true } })).map(
      (row) => row.name,
    ),
  );
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) {
    const candidate = `${name} ${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Zakłada scenę ze wzorca. Wszystko, co wymaga kompendium (auta z katalogu,
 * karty NPC-ów), liczy się przed transakcją; sama transakcja tylko pisze, więc
 * nieudany wzorzec nie zostawia pół sceny.
 */
export async function instantiateSceneTemplate(
  deps: RealtimeDeps,
  campaignId: string,
  template: SceneTemplate,
  /**
   * „Resetuj scenę” (29.11): ta scena i to, co jej wzorzec założył poza nią
   * (`Scene.templateRows`), schodzą w tej samej transakcji, a nowa kopia
   * dostaje jej nazwę, miejsce na liście (`createdAt`) i aktywność.
   */
  options: { replace?: Scene } = {},
): Promise<{
  scene: Scene;
  vehicles: Vehicle[];
  characters: Character[];
  /** Ile Architektur Sieci założono (biblioteka MG do odświeżenia). */
  architectures: number;
  /** Ile sklepów założono na kartach figur (lista sklepów do odświeżenia). */
  merchants: number;
  /** Sklepy założone bez „między sesjami”, bo kampania ma już czynny pod tym szyldem. */
  quietShops: string[];
  /** Kto nosi już portret zwierzęcia z lady wzorca — ono na nią nie trafiło (etap 87). */
  takenAnimals: string[];
  /** Co reset skasował poza sceną — do rozesłania klientom. */
  removed: TemplateRowsRemoved;
  missing: string[];
}> {
  const replace = options.replace ?? null;
  const prisma = deps.ctx.prisma;
  const missing = new Set<string>();

  const catalog = await vehicleCatalog(prisma, deps.ctx.compendium, campaignId);
  const vehicleSpecs = template.vehicles.map((vehicle) => {
    const built = cpredTemplateVehicleStats(readCpredTemplateVehicle(vehicle.system), (id) =>
      catalog.find((entry) => entry.id === id && isVehicleEntry(entry)),
    );
    built.missing.forEach((id) => missing.add(id));
    return { vehicle, stats: built.stats };
  });

  const npcs = template.figures.map((figure) => readCpredTemplateNpc(figure.system));
  const known = new Set<string>();
  for (const id of new Set(npcs.flatMap(cpredTemplateNpcEntryIds))) {
    if (await campaignEntry(deps, campaignId, id)) known.add(id);
  }
  // Chrom i cyberdek (09.12, „Kryjówka Maelstromu”): wpisy dociągnięte przed
  // pętlą, bo składanie karty w `shared` pyta o nie synchronicznie.
  const npcExtras = template.figures.map((figure) => readCpredTemplateNpcExtras(figure.system));
  const chromeEntries = new Map<string, CompendiumEntry>();
  for (const id of new Set(npcExtras.flatMap(cpredTemplateChromeIds))) {
    const entry = await campaignEntry(deps, campaignId, id);
    if (entry) chromeEntries.set(id, entry);
  }
  const sheets: Awaited<ReturnType<typeof npcSheetFrom>>[] = [];
  for (const [index, npc] of npcs.entries()) {
    const { input, missing: lacking } = cpredTemplateNpcInput(npc, (id) => known.has(id));
    lacking.forEach((id) => missing.add(id));
    const sheet = await npcSheetFrom(deps, campaignId, input);
    const extras = npcExtras[index]!;
    // Rany na starcie (28.11, pacjent kliniki): pierwsza znana alternatywa jako
    // rana „nadana” — tą samą funkcją co „Nadaj ranę” MG; nieznana do `missing`.
    const injuries: CpredCriticalInjuryRow[] = [];
    for (const slot of extras.injuries) {
      let row: CpredCriticalInjuryRow | null = null;
      for (const id of slot) {
        const entry = await campaignEntry(deps, campaignId, id);
        if (entry && isCriticalInjuryEntry(entry)) {
          row = namedCriticalInjuryRow(entry);
          break;
        }
      }
      if (row) injuries.push(row);
      else missing.add(slot[0]!);
    }
    const chromed = cpredTemplateChromeAndDeck(
      cpredTemplateNpcFinish(sheet, extras, nextRowId, injuries),
      extras,
      (id) => chromeEntries.get(id),
      nextRowId,
    );
    chromed.missing.forEach((id) => missing.add(id));
    sheets.push(chromed.sheet);
  }

  // Sieć: Programy LOD-u sprawdza się przed transakcją jak broń NPC-ów.
  const nets = readCpredTemplateNets(template.system);
  const knownPrograms = new Set<string>();
  for (const id of new Set(cpredTemplateNetProgramIds(nets))) {
    if (await campaignEntry(deps, campaignId, id)) knownPrograms.add(id);
  }
  const netData = netrunningDataOf(deps.ctx.cpred);

  // Strefy bronione (66e): pierwszy znany wpis „Obrony Sieci” z alternatyw.
  // Strefa bez wpisu nie powstaje (prostokąt bez liczb nic by nie robił),
  // a urządzenie węzła, które ją wskazuje, wypada do `missing` jak figura.
  const zoneEntries = new Map<string, CompendiumEntry>();
  const zoneSpecs = [] as { zone: (typeof template.zones)[number]; entry: CompendiumEntry }[];
  for (const zone of template.zones) {
    const { entryIds } = readCpredTemplateZone(zone.system);
    let entry: CompendiumEntry | undefined;
    for (const id of entryIds) {
      const found = zoneEntries.get(id) ?? (await campaignEntry(deps, campaignId, id));
      if (found && isNetDefenseEntry(found)) {
        zoneEntries.set(id, found);
        entry = found;
        break;
      }
    }
    if (entry) zoneSpecs.push({ zone, entry });
    else missing.add(entryIds[0] ?? `zone:${zone.key ?? zone.name ?? '?'}`);
  }

  // Pojemniki (66e): zawartość z kompendium jak zakup, klucz u figury wzorca
  // (wiersz plecaka jak z „Wydaj klucz”), wszystko przed transakcją.
  const figureIndex = new Map(
    template.figures.flatMap((figure, index) => (figure.key ? [[figure.key, index]] : [])),
  );
  const containerSheets: CpredCharacterData[] = [];
  for (const container of template.containers) {
    const spec = readCpredTemplateContainer(container.system);
    const rows: { row: PurchasedRow; qty: number }[] = [];
    for (const item of spec.items) {
      let entry: CompendiumEntry | undefined;
      for (const id of item.ids) {
        entry = await campaignEntry(deps, campaignId, id);
        if (entry) break;
      }
      const resolved =
        entry?.category === 'weapon'
          ? resolveWeapon(entry, { weaponTypeById: deps.ctx.compendium.weaponTypeById })
          : null;
      // Wszczep (09.12) leży w skrzyni jak kupiony chrom — w Wyposażeniu,
      // do montażu u Medyka (`cpredCatalogBoughtRow`).
      const row = entry ? cpredCatalogBoughtRow(entry, resolved, nextRowId()) : null;
      if (row) rows.push({ row, qty: item.qty });
      else missing.add(item.ids[0]!);
    }
    let keyId: string | null = null;
    if (spec.keyHolder !== null) {
      const holder = figureIndex.get(spec.keyHolder);
      if (holder === undefined) {
        missing.add(`figure:${spec.keyHolder}`);
      } else {
        keyId = randomBytes(12).toString('base64url');
        const sheet = sheets[holder]!;
        sheets[holder] = {
          ...sheet,
          gear: [...sheet.gear, cpredKeyRow(nextRowId(), keyId, container.name)],
        };
      }
    }
    containerSheets.push(cpredTemplateContainerSheet(spec, rows, keyId));
  }

  // Stany figur (66c) z listy systemu, jak `token:update` — nieznany id do `missing`.
  const figureStatuses = template.figures.map((figure) =>
    figure.statuses.filter((id) => {
      if (deps.ctx.statuses.ids.has(id)) return true;
      missing.add(`status:${id}`);
      return false;
    }),
  );

  // Portrety figur (21.11) z zestawu przykładowego: pliki kopiują się przed
  // transakcją, wiersze puli zakłada ona — przerwana zostawia najwyżej pliki
  // bez wiersza dla `uploads-gc`, jak przy zakładaniu kampanii.
  const portraitFiles = template.figures.flatMap((figure) => [
    ...(figure.portrait ? [figure.portrait] : []),
    // Zwierzęta na ladzie (etap 87) pokazują portret, zanim ktoś zapłaci.
    ...readCpredTemplateAnimals(figure.system).map((animal) => animal.portrait),
  ]);
  const portraits =
    portraitFiles.length > 0
      ? await prepareTemplatePortraits(
          prisma,
          {
            uploadsDir: deps.ctx.config.uploadsDir,
            samplesDir: deps.ctx.config.samplePortraitsDir,
            samples: await loadSamplePortraits(deps.ctx.config.samplePortraitsDir, deps.log),
          },
          campaignId,
          portraitFiles,
        )
      : { urls: new Map<string, string>(), rows: [], missing: [] };
  portraits.missing.forEach((id) => missing.add(id));

  const name = replace ? replace.name : await freeSceneName(deps, campaignId, template.name);
  const t = template.scene;
  const point = (at: { x: number; y: number }) => sceneTemplatePoint(t, at);

  const result = await prisma.$transaction(async (tx) => {
    const removed = replace
      ? await removeTemplateScene(tx, campaignId, replace)
      : { characters: [], vehicles: [], architectures: 0 };
    if (portraits.rows.length > 0) await tx.portraitAsset.createMany({ data: portraits.rows });
    // Sklep „między sesjami” pod szyldem, który kampania już ma czynny (29.11):
    // druga kopia tego samego wzorca dawała graczom dwa identyczne przyciski.
    const liveShops = new Set(
      (
        await tx.merchant.findMany({
          where: { campaignId, betweenSessions: true },
          select: { sign: true, character: { select: { name: true } } },
        })
      ).map((row) => row.sign || row.character.name),
    );
    const quietShops: string[] = [];
    const scene = await tx.scene.create({
      data: {
        campaignId,
        name,
        ...(replace ? { createdAt: replace.createdAt } : {}),
        active: replace?.active ?? false,
        templateId: template.id,
        backgroundUrl: t.backgroundUrl,
        backgroundWidth: t.backgroundWidth,
        backgroundHeight: t.backgroundHeight,
        width: t.width,
        height: t.height,
        gridSizePx: t.gridSizePx,
        gridOffsetX: t.gridOffsetX,
        gridOffsetY: t.gridOffsetY,
        gridVisible: t.gridVisible,
        gridPlayers: t.gridPlayers,
        metersPerSquare: t.metersPerSquare,
        visibility: t.visibility,
        dark: t.dark,
        darkSightM: t.darkSightM,
        explore: t.explore,
        partySight: t.partySight,
        playerMove: t.playerMove,
        ambience: t.ambience,
        spawnX: t.spawn ? point(t.spawn).x : null,
        spawnY: t.spawn ? point(t.spawn).y : null,
        kind: t.kind,
        ...(t.chase
          ? {
              chaseDirection: t.chase.direction,
              chaseTempo: t.chase.tempo,
              chaseRunning: t.chase.running,
              chaseRoadFrom: t.chase.road?.from ?? null,
              chaseRoadTo: t.chase.road?.to ?? null,
              // Etap 72f1: na wbudowanej drodze pasy są namalowane — z drogi.
              chaseLanes: chaseRoadByUrl(t.backgroundUrl) ? null : t.chase.lanes,
              chaseRole: t.chase.role,
            }
          : {}),
      },
    });

    const { settings, frame } = chaseGeometry(scene);
    const vehicles: Vehicle[] = [];
    const placed = new Map<string, { id: string; vehicle: Vehicle; x: number; y: number }>();
    for (const { vehicle: spec, stats } of vehicleSpecs) {
      const vehicle = await tx.vehicle.create({
        data: {
          campaignId,
          ownerCharacterId: null,
          name: spec.name,
          imageUrl: spec.imageUrl,
          ...vehicleBodyColumns(stats),
          system: JSON.stringify(stats),
        },
      });
      vehicles.push(vehicle);
      // Auto staje na środku najbliższego pasa (72f1), jak przy starcie serwera.
      const clamped = clampChaseVehicle(point(spec), chaseBodyOf(vehicle), settings, frame);
      const lane = chaseLaneOf(clamped, settings.lanes, settings, frame);
      const centre = clampChaseVehicle(
        chaseSnapToLane(clamped, lane, settings.lanes, settings, frame),
        chaseBodyOf(vehicle),
        settings,
        frame,
      );
      // Auto w rezerwie (66c) stoi w kadrze, ale poza pościgiem: gracz go nie
      // widzi, a MG wprowadza je „Przywróć do pościgu” w tym samym miejscu.
      const row = await tx.sceneVehicle.create({
        data: {
          sceneId: scene.id,
          vehicleId: vehicle.id,
          x: centre.x,
          y: centre.y,
          status: spec.status,
          startSpeed: spec.startSpeed,
        },
      });
      placed.set(spec.key, { id: row.id, vehicle, x: centre.x, y: centre.y });
    }
    // Zamiar autopilota (72f1) — cel wskazuje inne auto wzorca, więc dopiero
    // po postawieniu wszystkich; „Trzymaj dystans” bierze odstęp z wzorca.
    for (const { vehicle: spec } of vehicleSpecs) {
      if (!spec.intent) continue;
      const self = placed.get(spec.key)!;
      const target = spec.intent.target ? placed.get(spec.intent.target) : undefined;
      await tx.sceneVehicle.update({
        where: { id: self.id },
        data: {
          intent: spec.intent.kind,
          intentTargetId: target?.id ?? null,
          intentGapSq:
            spec.intent.kind === 'keep' && target
              ? chaseKeepGapSq(self, target, scene, settings)
              : null,
        },
      });
    }
    // Plan rund (72f3) wskazuje auta kluczami wzorca.
    if (template.scene.chase && template.scene.chase.plan.length > 0) {
      const ids = new Map([...placed].map(([key, row]) => [key, row.id]));
      await tx.scene.update({
        where: { id: scene.id },
        data: {
          chasePlan: JSON.stringify(
            remapChasePlan(template.scene.chase.plan, ids).map(freshChasePlanEntry),
          ),
        },
      });
    }

    const characters: Character[] = [];
    let merchants = 0;
    const takenAnimals: string[] = [];
    const placedFigures = new Map<string, CpredTemplatePlacedFigure>();
    for (const [index, figure] of template.figures.entries()) {
      const portraitUrl = (figure.portrait && portraits.urls.get(figure.portrait)) ?? null;
      const character = await tx.character.create({
        data: {
          campaignId,
          name: figure.name,
          ownerId: null,
          portraitUrl,
          data: JSON.stringify(mergeCharacterData(sheets[index]!, {})),
        },
      });
      characters.push(character);
      // Sklep figury (24.11, „Hacienda Malcolma”): wiersz jak po `merchant:config`
      // MG, asortyment z kompendium w zapisie systemu.
      if (figure.merchant) {
        const assortment = readCpredTemplateAssortment(figure.system);
        const shopName = figure.merchant.sign || figure.name;
        const quiet = figure.merchant.betweenSessions === true && liveShops.has(shopName);
        if (quiet) quietShops.push(shopName);
        const animals: CpredAnimalForSale[] = [];
        for (const { portrait, ...animal } of readCpredTemplateAnimals(figure.system)) {
          const animalPortrait = portraits.urls.get(portrait) ?? null;
          const holder = animalPortrait
            ? await portraitHolder(tx, campaignId, animalPortrait)
            : undefined;
          if (holder !== undefined) {
            takenAnimals.push(holder);
            continue;
          }
          animals.push({
            id: randomBytes(9).toString('base64url'),
            ...animal,
            portraitUrl: animalPortrait,
          });
        }
        await tx.merchant.create({
          data: {
            campaignId,
            characterId: character.id,
            ...figure.merchant,
            ...(quiet ? { betweenSessions: false } : {}),
            assortment: assortment ? JSON.stringify(assortment) : null,
            animals: JSON.stringify(animals),
            // 25.11: własna broń i pancerz handlarza poza półką, gdy wzorzec tak chce.
            rows: JSON.stringify(
              cpredTemplateMerchantRows(
                figure.system,
                JSON.parse(character.data) as CpredCharacterData,
              ),
            ),
          },
        });
        merchants += 1;
      }
      const car = figure.vehicle ? placed.get(figure.vehicle.key) : undefined;
      const seatCentre =
        car && figure.vehicle
          ? vehicleSeatCentre(
              car,
              chaseBodyOf(car.vehicle),
              figure.vehicle.seat,
              settings.direction,
              scene.gridSizePx,
            )
          : null;
      // Fotel, którego układ auta nie ma (mniejszy pojazd z próbki), — figura
      // staje obok na jezdni, jak przy przesiadce do mniejszego auta.
      const at = seatCentre
        ? seatedTokenPosition(seatCentre, 1, scene.gridSizePx)
        : car
          ? { x: car.x, y: car.y }
          : point(figure);
      // `point()` daje środek kratki, a figura stoi lewym górnym rogiem.
      const corner = car ? at : { x: at.x - scene.gridSizePx / 2, y: at.y - scene.gridSizePx / 2 };
      const token = await tx.token.create({
        data: {
          sceneId: scene.id,
          name: figure.name,
          // Figura nosi portret karty, jak postawiona z listy (`createCharacterToken`).
          imageUrl: portraitUrl,
          x: corner.x,
          y: corner.y,
          size: 1,
          hidden: figure.hidden,
          ownerId: null,
          characterId: character.id,
          disposition: figure.disposition,
          glyph: figure.glyph,
          facing: figure.facing,
          visionRange: figure.visionRange,
          heat: figure.heat,
          statuses: JSON.stringify(figureStatuses[index]!),
          ...(seatCentre && car && figure.vehicle
            ? { sceneVehicleId: car.id, vehicleSeat: figure.vehicle.seat }
            : {}),
        },
      });
      if (figure.key) {
        placedFigures.set(figure.key, {
          tokenId: token.id,
          name: figure.name,
          glyph: figure.glyph,
        });
      }
    }

    // Ściany: łańcuch wzorca → odcinki, jak gest edytora. Zamek (66e) to zapis
    // CP RED w `lockRule`, jak po „Zamek…” MG; otwór z kluczem powstaje sam,
    // bo jego id wskaże urządzenie „drzwi” w Architekturze.
    const wallRows = template.walls.map((wall) =>
      wall.points.slice(1).map((end, at) => {
        const from = point(wall.points[at]!);
        const to = point(end);
        return {
          sceneId: scene.id,
          kind: wall.kind,
          open: wall.open,
          playerToggle: wall.playerToggle,
          locked: wall.locked,
          armor: wall.armor,
          hidesFigures: wall.hidesFigures,
          netControlled: wall.netControlled,
          lockRule:
            wall.lockRule === null ? null : JSON.stringify(cpredTemplateLockRule(wall.lockRule)),
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
        };
      }),
    );
    const keyedWalls = new Map<string, { wallId: number }>();
    for (const [index, wall] of template.walls.entries()) {
      if (!wall.key) continue;
      const row = await tx.wall.create({ data: wallRows[index]![0]! });
      keyedWalls.set(wall.key, { wallId: row.id });
    }
    const plainWalls = template.walls.flatMap((wall, index) => (wall.key ? [] : wallRows[index]!));
    if (plainWalls.length > 0) await tx.wall.createMany({ data: plainWalls });

    if (template.lights.length > 0) {
      await tx.mapLight.createMany({
        data: template.lights.map((light) => ({
          sceneId: scene.id,
          ...point(light),
          brightM: light.brightM,
          dimM: light.dimM,
          color: light.color,
          flicker: light.flicker,
          enabled: light.enabled,
        })),
      });
    }

    // Pojemniki (66e): karta z polem `container` i figura z grafiką rodzaju,
    // jak „📦” w pasku mapy — tylko od razu z zamkiem i zawartością.
    for (const [index, container] of template.containers.entries()) {
      const card = await tx.character.create({
        data: {
          campaignId,
          name: container.name,
          ownerId: null,
          data: JSON.stringify(mergeCharacterData(containerSheets[index]!, {})),
        },
      });
      characters.push(card);
      const at = point(container);
      await tx.token.create({
        data: {
          sceneId: scene.id,
          name: container.name,
          imageUrl: CONTAINER_PRESET_LOOKS[container.preset].imageUrl,
          x: at.x - scene.gridSizePx / 2,
          y: at.y - scene.gridSizePx / 2,
          size: 1,
          hidden: container.hidden,
          ownerId: null,
          characterId: card.id,
        },
      });
    }

    for (const cover of template.covers) {
      const corner = point(cover);
      await tx.cover.create({
        data: {
          sceneId: scene.id,
          typeId: 'generic',
          name: cover.name,
          x: corner.x,
          y: corner.y,
          width: cover.width * scene.gridSizePx,
          height: cover.height * scene.gridSizePx,
          hpMax: cover.hp,
          hpCurrent: cover.hp,
          hidden: cover.hidden,
        },
      });
    }

    // Architektury po figurach i otworach — urządzenie to id figury albo
    // `Wall` na tej scenie; strefy (66e) dostają wiązanie z węzłem po Architekturze.
    const zonesByKey = new Map(
      zoneSpecs.flatMap((spec) =>
        spec.zone.key
          ? [[spec.zone.key, { name: spec.zone.name ?? spec.entry.name.slice(0, 40) }]]
          : [],
      ),
    );
    const zoneLinks = new Map<
      string,
      { architectureId: string; floorId: string; deviceId: string }
    >();
    const architectureIds = new Map<string, string>();
    for (const net of nets) {
      const built = cpredTemplateNetArchitecture(net, {
        figure: (key) => placedFigures.get(key),
        zone: (key) => zonesByKey.get(key),
        wall: (key) => keyedWalls.get(key),
        defaultDv: netDifficultyDv(net.difficulty, netData) || NET_SCENE_CONTROL_DV,
        knownProgram: (id) => knownPrograms.has(id),
      });
      built.missing.forEach((id) => missing.add(id));
      const row = await tx.netArchitecture.create({
        data: {
          campaignId,
          name: built.architecture.name,
          difficulty: built.architecture.difficulty,
          data: JSON.stringify({ ...built.architecture, id: undefined }),
          runtime: JSON.stringify(
            built.devices.length > 0 ? { viruses: [], devices: built.devices } : { viruses: [] },
          ),
        },
      });
      architectureIds.set(net.key, row.id);
      for (const link of built.zones) {
        zoneLinks.set(link.zone, {
          architectureId: row.id,
          floorId: link.floorId,
          deviceId: link.deviceId,
        });
      }
    }

    for (const { zone, entry } of zoneSpecs) {
      const corner = point(zone);
      // Obszar straży figury (70f, jak `zone:create` z `tokenId` w 70d): PW liczy
      // figura, do niej się strzela, a strefa ma zero. Figura wzorca ma kartę,
      // więc PW wpisu jej się nie dokłada.
      const guard = zone.figure ? placedFigures.get(zone.figure) : undefined;
      const hp = guard ? 0 : isNetDefenseEntry(entry) ? (entry.hp ?? 0) : 0;
      await tx.defenseZone.create({
        data: {
          sceneId: scene.id,
          entryId: entry.id,
          name: zone.name ?? entry.name.slice(0, 40),
          x: corner.x,
          y: corner.y,
          width: zone.width * scene.gridSizePx,
          height: zone.height * scene.gridSizePx,
          armed: zone.armed,
          hidden: zone.hidden,
          hpMax: hp,
          hpCurrent: hp,
          spotDv: zone.spotDv,
          disarmDv: zone.disarmDv,
          notes: zone.notes,
          netExcluded: zone.netExcluded,
          ...(guard ? { tokenId: guard.tokenId } : {}),
          ...(zone.key ? (zoneLinks.get(zone.key) ?? {}) : {}),
        },
      });
    }
    for (const access of template.accessPoints) {
      await tx.netAccessPoint.create({
        data: {
          sceneId: scene.id,
          architectureId: access.net ? (architectureIds.get(access.net) ?? null) : null,
          name: access.name,
          ...point(access),
          hidden: access.hidden,
          notes: access.notes,
        },
      });
    }

    for (const note of template.notes) {
      await tx.mapNote.create({
        data: { sceneId: scene.id, ...point(note), icon: note.icon, text: note.text },
      });
    }
    const rows: TemplateRows = {
      characters: characters.map((row) => row.id),
      vehicles: vehicles.map((row) => row.id),
      architectures: [...architectureIds.values()],
    };
    const stamped = await tx.scene.update({
      where: { id: scene.id },
      data: { templateRows: JSON.stringify(rows) },
    });
    return {
      scene: stamped,
      vehicles,
      characters,
      architectures: architectureIds.size,
      merchants,
      quietShops,
      takenAnimals,
      removed,
    };
  });

  return { ...result, missing: [...missing] };
}
