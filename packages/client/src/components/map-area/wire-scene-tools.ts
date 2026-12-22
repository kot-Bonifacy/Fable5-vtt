import { ROLE_GM } from '@vtt/shared';
import type { MapRenderer } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import {
  createCover,
  createDrawing,
  createLight,
  createWalls,
  createZone,
  paintFog,
  placeNetAccessPoint,
  toggleOpening,
  updateLight,
  updateScene,
} from '../../socket.js';
import { offerLockPick } from '../../opening-lock.js';
import { useFogStore } from '../../stores/fogStore.js';
import { useDrawingStore } from '../../stores/drawingStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { useSceneCardStore } from '../../stores/sceneCardStore.js';
import {
  coverErrorText,
  drawingErrorText,
  lightErrorText,
  openingErrorText,
  sceneErrorText,
  wallErrorText,
} from '../../mapErrors.js';
import { useLightStore } from '../../stores/lightStore.js';
import { netErrorText } from '../../netErrors.js';
import { noteAck, notifyRefusal } from '../../notices.js';
import {
  currentDrawingStyle,
  currentPlayerToggle,
  currentWallArmor,
  useMapToolStore,
} from '../../stores/mapToolStore.js';

/** Narzędzia sceny: co uzbrojony gest stawia na mapie i jakim zdarzeniem. */
export function wireSceneTools(renderer: MapRenderer): void {
  renderer.onFogPreview = (shape) => {
    // The preview is local only: the server hears about the stroke once,
    // when the GM lets go, rather than at pointer speed.
    useFogStore.getState().setPending(shape ? { ...shape, id: -1 } : null);
  };
  renderer.onFogPaint = (shape) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    void paintFog(current.id, shape).then((ack) => {
      // A rejected stroke (limit reached, lost GM role) must not linger as
      // a preview that suggests it worked.
      if (!ack.ok) useFogStore.getState().setPending(null);
    });
  };
  renderer.onNotePlace = (x, y) => useSceneCardStore.getState().startNoteDraft({ x, y });
  // Miejsce startu drużyny (11.09) jedzie zwykłą łatką sceny — to jedno pole
  // sceny, a nie obiekt na niej, więc nie potrzebuje własnego zdarzenia.
  renderer.onSpawnPlace = (x, y) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    void updateScene(current.id, { spawn: { x, y } }).then((ack) => {
      noteAck('scene', ack, sceneErrorText);
    });
  };
  renderer.onNoteActivate = (noteId) =>
    useSceneCardStore.getState().openCard({ kind: 'note', id: noteId });
  renderer.onDrawingCreate = (shape) => {
    const current = useSceneStore.getState().effectiveScene;
    // Podgląd kreski żyje do odpowiedzi serwera — a gdy sceny nie ma, żadna
    // odpowiedź nie przyjdzie i szkic zostałby na ekranie na zawsze. Skrótem
    // `R` narzędzie da się uzbroić mimo wyłączonego guzika w pasku.
    if (!current) {
      renderer.clearDrawingPreview();
      return;
    }
    const tools = useMapToolStore.getState();
    const gmOnly = useAuthStore.getState().user?.role === ROLE_GM && tools.drawGmOnly;
    void createDrawing(current.id, shape, currentDrawingStyle(tools), gmOnly).then((ack) => {
      // The preview lives on until the server answers — either the real
      // drawing has arrived by broadcast, or the attempt failed and the
      // sketch must not linger as if it had worked.
      renderer.clearDrawingPreview();
      noteAck('scene', ack, drawingErrorText);
    });
  };
  renderer.onDrawingTextPlace = (x, y) => useDrawingStore.getState().setTextDraft({ x, y });
  renderer.onWallChain = (points) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    const tools = useMapToolStore.getState();
    void createWalls(
      current.id,
      points,
      tools.wallKind,
      currentPlayerToggle(tools),
      currentWallArmor(tools),
      tools.wallHidesFigures,
      tools.wallConcealPenalty,
    ).then((ack) => {
      noteAck('scene', ack, wallErrorText);
    });
  };
  renderer.onOpeningToggle = (wallId) => toggleOpeningAt(wallId);
  function toggleOpeningAt(wallId: number): void {
    const state = useWallStore.getState();
    const kind = [...state.walls, ...state.openings].find((wall) => wall.id === wallId)?.kind;
    void toggleOpening(wallId).then((ack) => {
      // Zaryglowane przy klamce (58c): zamiast samej odmowy — wytrych. MG tej
      // odmowy nie dostaje nigdy.
      if (!ack.ok && ack.error === 'OPENING_LOCKED') {
        offerLockPick(wallId, kind);
        return;
      }
      noteAck('scene', ack, (code) => openingErrorText(code, kind));
    });
  }
  // Cover (stage 16c). The rectangle is the whole gesture; the body points
  // and the visibility are what the palette is set to (21.10.2026).
  renderer.onCoverRect = (rect) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    const tools = useMapToolStore.getState();
    void createCover(current.id, tools.coverHp, tools.coverHidden, rect).then((ack) => {
      noteAck('scene', ack, coverErrorText);
    });
  };
  // Strefa broniona (26f) — jak osłona: klient wysyła sam prostokąt i wpis,
  // a PW, Wartość bojową i efekt czyta serwer z kompendium.
  renderer.onZoneRect = (rect) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    const tools = useMapToolStore.getState();
    // Obszar straży figury urządzenia (etap 70d) — jeden prostokąt z menu
    // figury, potem narzędzie wraca do ręki.
    const guard = tools.zoneGuard;
    if (guard) {
      tools.setTool('pointer');
      void createZone(current.id, guard.entryId, rect, {
        tokenId: guard.tokenId,
        hidden: true,
        ...(guard.spotDv !== null ? { spotDv: guard.spotDv } : {}),
      }).then((ack) => {
        noteAck('scene', ack, netErrorText);
      });
      return;
    }
    if (!tools.zoneEntryId) {
      notifyRefusal('scene', 'Wybierz system obronny w pasku narzędzi.', { tone: 'warn' });
      return;
    }
    void createZone(current.id, tools.zoneEntryId, rect, {
      hidden: tools.zoneHidden,
      ...(tools.zoneSpotDv !== null ? { spotDv: tools.zoneSpotDv } : {}),
      ...(tools.zoneDisarmDv !== null ? { disarmDv: tools.zoneDisarmDv } : {}),
    }).then((ack) => {
      noteAck('scene', ack, netErrorText);
    });
  };
  renderer.onLightPlace = (x, y) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    const tools = useMapToolStore.getState();
    const spec = {
      brightM: tools.lightBrightM,
      dimM: tools.lightDimM,
      color: tools.lightColor,
      flicker: tools.lightFlicker,
    };
    // „Light this room" (stage 18c): the radii are worked out on the server,
    // because that is where the walls are. The colour and the flicker still
    // come from the panel — those are taste, not measurement.
    //
    // Zawsze **nowa** lampa: od 27k renderer woła to dopiero wtedy, gdy pod
    // kursorem nic nie było. Klik w istniejącą lampę ją zaznacza, a
    // przestrojenie do ustawień z paska przeszło na dwuklik
    // (`onSceneActivate`).
    void createLight(current.id, x, y, { ...spec, fitRoom: tools.lightFitRoom }).then((ack) => {
      noteAck('scene', ack, lightErrorText);
    });
  };
  renderer.onLightToggle = (lightId) => {
    const light = useLightStore.getState().lights.find((entry) => entry.id === lightId);
    if (!light) return;
    void updateLight(lightId, { enabled: !light.enabled }).then((ack) => {
      noteAck('scene', ack, lightErrorText);
    });
  };
  // Punkty dostępu do Sieci (26b). Stawia i kasuje wyłącznie MG; klik bez
  // uzbrojonego narzędzia otwiera panel gniazda — u MG edytor, u gracza
  // „Podłącz się", jeśli stoi w zasięgu.
  renderer.onAccessPointPlace = (x, y) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    const tools = useMapToolStore.getState();
    void placeNetAccessPoint({
      sceneId: current.id,
      x,
      y,
      hidden: tools.netPointHidden,
      architectureId: tools.netPointArchitectureId || null,
    }).then((ack) => {
      noteAck('scene', ack, netErrorText);
    });
  };
  renderer.onAccessPointOpen = (id) => {
    // Klik w gniazdo **bez** uzbrojonego narzędzia — jedyna karta obiektu,
    // którą otwiera także gracz („podłączyć się?"). Zaznaczenia nie stawia,
    // bo obrys i `Delete` należą do warstwy (27k).
    useSceneCardStore.getState().openCard({ kind: 'netpoint', id });
  };
}
