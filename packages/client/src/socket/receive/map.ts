import type {
  BlockerSyncBroadcast,
  ChaseSyncBroadcast,
  CoverSyncBroadcast,
  DefenseZoneSyncBroadcast,
  DrawingClearBroadcast,
  DrawingDeleteBroadcast,
  DrawingUpsertBroadcast,
  ExplorationSyncBroadcast,
  FogPaintBroadcast,
  FogSyncBroadcast,
  LightSyncBroadcast,
  NoteDeleteBroadcast,
  NoteUpsertBroadcast,
  OpeningSyncBroadcast,
  RadarPingBroadcast,
  SmokeSyncBroadcast,
  ThermalSyncBroadcast,
  TokenSyncBroadcast,
  VisionSyncBroadcast,
  WallSyncBroadcast,
} from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useChaseStore } from '../../stores/chaseStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { useCoverStore } from '../../stores/coverStore.js';
import { useDrawingStore } from '../../stores/drawingStore.js';
import { useExplorationStore } from '../../stores/explorationStore.js';
import { useFogStore } from '../../stores/fogStore.js';
import { useLightStore } from '../../stores/lightStore.js';
import { useNoteStore } from '../../stores/noteStore.js';
import { useRadarStore } from '../../stores/radarStore.js';
import { useSmokeStore } from '../../stores/smokeStore.js';
import { useThermalStore } from '../../stores/thermalStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { useZoneStore } from '../../stores/zoneStore.js';
import { socket } from '../connection.js';
import type { Wire } from './wire.js';
import { chat, tokens, viewer, viewingScene } from './wire.js';

/** Obiekty i widoczność sceny: mgła, rysunki, ściany, wzrok, światła, osłony, dym, strefy, notatki. */
export function registerMapEvents({ onPresented }: Wire): void {
  // Fog of war (stage 17). The mask is campaign-wide state on the active
  // scene, so it is sequenced like tokens; a GM previewing another map gets
  // targeted, seq-less copies which must not be gap-checked.
  const fog = () => useFogStore.getState();
  onPresented('fog:paint', (broadcast: FogPaintBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      fog().append(broadcast.sceneId, broadcast.shape, broadcast.override === true);
    }
  });
  onPresented('fog:sync', (broadcast: FogSyncBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.fog.sceneId)) fog().setFog(broadcast.fog);
  });

  // Repainting the fog can both add and remove tokens for one viewer, so the
  // server sends the whole filtered list instead of a stream of deltas.
  onPresented('token:sync', (broadcast: TokenSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) tokens().applyTokens(broadcast.tokens, viewer());
  });

  // Map drawings (stage 17b). Public ones are campaign-wide state and carry a
  // seq; the GM layer arrives targeted at the GM room, so — like whispers and
  // note pins — those must never be gap-checked.
  const drawings = () => useDrawingStore.getState();
  onPresented('drawing:upsert', (broadcast: DrawingUpsertBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.drawing.sceneId)) drawings().upsert(broadcast.drawing);
  });
  onPresented('drawing:delete', (broadcast: DrawingDeleteBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) drawings().remove(broadcast.drawingId);
  });
  onPresented('drawing:clear', (broadcast: DrawingClearBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    // The sweep carries a rule, not a list: „drop this author's drawings" (or
    // all of them) lands correctly on every client, each of which already
    // holds only what it may see.
    drawings().clear(broadcast.sceneId, broadcast.authorId);
  });

  // Walls, openings and the field of view (stage 18a). All three are targeted —
  // walls at the GM room, vision and openings at one player's socket — so none of
  // them carries a seq and none may be gap-checked.
  onPresented('wall:sync', (broadcast: WallSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useWallStore.getState().setWalls(broadcast.sceneId, broadcast.walls);
    }
  });
  onPresented('vision:sync', (broadcast: VisionSyncBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    // One event, two stores: the server computes the field of view and the light
    // inside it in a single pass, and splitting the payload here would only mean
    // two chances for the map to draw a mask that belongs to another position.
    useWallStore.getState().setVision(broadcast.polygons, broadcast.figurePolygons);
    useLightStore.getState().setVisionLight(broadcast.light ?? null, broadcast.glows ?? []);
  });
  // Termowizja (etap 75b) — celowana w gniazdo posiadacza, bez seq jak wzrok.
  onPresented('thermal:sync', (broadcast: ThermalSyncBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    const round = useCombatStore.getState().combat?.round ?? null;
    useThermalStore.getState().setThermal(broadcast, { round, now: Date.now() });
  });
  // Radar/Sonar (etap 79h1, G10) — pik celowany w gniazda posiadacza, bez seq.
  onPresented('radar:ping', (broadcast: RadarPingBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    useRadarStore.getState().addPing(broadcast, Date.now());
  });
  // Lamp rows are GM-only and targeted at the GM room — no seq, like walls.
  onPresented('light:sync', (broadcast: LightSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useLightStore.getState().setLights(broadcast.sceneId, broadcast.lights);
    }
  });
  // Cover is the one scene object every viewer receives (stage 16c), so unlike
  // `wall:sync` this one goes to the room and carries a seq on the active
  // scene — a missed edit would leave somebody planning a route through a car
  // that is no longer there.
  onPresented('cover:sync', (broadcast: CoverSyncBroadcast & { seq?: number }) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    // The players' copy with the GM's full list behind it (10.12.2026): the
    // GM keeps the seq and waits for the list that has the hidden covers.
    if (broadcast.gmCopyFollows && useAuthStore.getState().user?.role === ROLE_GM) return;
    if (viewingScene(broadcast.sceneId)) {
      useCoverStore.getState().setCovers(broadcast.sceneId, broadcast.covers);
    }
  });
  // Smoke rides with the covers (stage 16h) and for the same reason: everybody
  // sees the cloud, and a missed edit would leave a player rolling -4 for a
  // square that has been clear for a round.
  // Auta na scenie pościgu (65b) — celowane per widz (gracz nie widzi aut,
  // które odpadły z pościgu), więc bez seq, jak `zone:sync`.
  onPresented('chase:sync', (broadcast: ChaseSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useChaseStore
        .getState()
        .setVehicles(broadcast.sceneId, broadcast.vehicles, broadcast.obstacles, broadcast.plan);
    }
  });
  onPresented('smoke:sync', (broadcast: SmokeSyncBroadcast & { seq?: number }) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      useSmokeStore.getState().setSmoke(broadcast.sceneId, broadcast.smoke);
    }
  });
  // Strefy bronione (26f) jadą per gniazdo, nie do pokoju: to, czy gracz ma
  // pułapkę w payloadzie, zależy od tego, czy jego postać ją zauważyła — więc
  // jeden broadcast dla wszystkich byłby wyciekiem. Bez `seq` z tego samego
  // powodu, dla którego nie ma go `vision:sync`.
  onPresented('zone:sync', (broadcast: DefenseZoneSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useZoneStore.getState().setZones(broadcast.sceneId, broadcast.zones);
    }
  });
  onPresented('opening:sync', (broadcast: OpeningSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) useWallStore.getState().setOpenings(broadcast.openings);
  });
  // What the route planner walks round although the player sees past it (stage
  // 42a) — per socket like the openings, and never the walls themselves.
  onPresented('blocker:sync', (broadcast: BlockerSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) useWallStore.getState().setBlockers(broadcast.segments);
  });
  // The party's memory of the map (stage 18c). One broadcast for everybody —
  // exploration is shared, so unlike `vision:sync` it is not composed per
  // socket — and no seq, because a missed one is corrected by the next
  // discovery rather than by a resync.
  onPresented('explore:sync', (broadcast: ExplorationSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useExplorationStore.getState().setExploration(broadcast.mask);
    }
  });

  // GM layer notes are targeted at the GM room — no seq, like whispers.
  onPresented('note:upsert', (broadcast: NoteUpsertBroadcast) => {
    if (viewingScene(broadcast.note.sceneId)) useNoteStore.getState().upsert(broadcast.note);
  });
  onPresented('note:delete', (broadcast: NoteDeleteBroadcast) => {
    useNoteStore.getState().remove(broadcast.noteId);
  });
}
