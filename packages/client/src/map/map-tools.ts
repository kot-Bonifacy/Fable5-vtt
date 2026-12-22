import type { DrawingStyle, SceneObjectKind, WallKind } from '@vtt/shared';
import type { MapBoard } from './map-board.js';

/** The fog tool's current setting, pushed in from the toolbar. */
export interface FogBrushSettings {
  /** Painting fog is off while this is null. */
  armed: boolean;
  mode: 'reveal' | 'hide';
  shape: 'brush' | 'rect';
  radius: number;
}

/** Which shape the drawing tool produces (stage 17b). */
export type DrawToolKind = 'pencil' | 'line' | 'rect' | 'ellipse' | 'text';

/** The drawing tool's current setting, pushed in from the toolbar. */
export interface DrawSettings {
  armed: boolean;
  tool: DrawToolKind;
  style: DrawingStyle;
  /** GM layer: the shape is sent with `gmOnly`, and previewed dashed. */
  gmOnly: boolean;
  /** Label height in scene pixels — a drawing's text belongs to the map. */
  fontSize: number;
}

/** The wall tool's current setting, pushed in from the toolbar (stages 18a, 18d). */
export interface WallSettings {
  armed: boolean;
  /** Od 27k bez `erase`: kasuje się zaznaczeniem i `Delete`, jak wszędzie. */
  kind: WallKind;
  snapGrid: boolean;
}

/**
 * The cover tool's current setting (stage 16c). Which preset a new rectangle
 * becomes is deliberately absent for the reason the lamp's parameters are: the
 * renderer reports the gesture, and the caller — which holds the toolbar — turns
 * it into an intent.
 */
export interface CoverSettings {
  armed: boolean;
}

/**
 * The defended-zone tool's current setting (stage 26f). The same two modes the
 * cover tool has, and for the same reason: a trapped floor is dragged out to the
 * size of the floor, and removing one has to be deliberate.
 */
export interface ZoneSettings {
  armed: boolean;
}

/**
 * The light tool's current setting (stage 18b). The lamp's own parameters are
 * deliberately absent: the renderer only reports *where* the click landed, and
 * the caller — which already holds the toolbar state — decides whether that
 * means „place a new lamp with these settings" or „retune the one under the
 * pointer".
 */
export interface LightSettings {
  armed: boolean;
}

export interface AccessPointSettings {
  armed: boolean;
}

/** Które narzędzie mapy jest w ręku i co mówi o tym kursor (92f). */
export class MapTools {
  /** Ruler tool armed: the map measures instead of panning. */
  rulerMode = false;
  /** Crosshair armed by „Atakuj": the next token click reports a target. */
  targeting = false;
  /** Note tool armed: the next click on empty map drops a pin. */
  notePlacing = false;
  /** Narzędzie miejsca startu: następny klik w mapę wyznacza punkt (11.09). */
  spawnPlacing = false;
  /** Fog brush settings; `armed` decides whether a drag paints. */
  fogBrush: FogBrushSettings = {
    armed: false,
    mode: 'reveal',
    shape: 'brush',
    radius: 120,
  };
  /** Drawing tool settings; `armed` decides whether a drag draws. */
  draw: DrawSettings = {
    armed: false,
    tool: 'pencil',
    style: { color: '#22d3ee', width: 6, filled: false },
    gmOnly: false,
    fontSize: 48,
  };
  /** Wall tool settings; `armed` decides whether a click traces or erases. */
  wall: WallSettings = { armed: false, kind: 'wall', snapGrid: true };
  /** Light tool settings; `armed` decides whether a click places or removes. */
  light: LightSettings = { armed: false };
  netPoint: AccessPointSettings = { armed: false };
  /** Cover tool settings (stage 16c); a drag draws, a click erases. */
  cover: CoverSettings = { armed: false };
  /** Zone tool settings (stage 26f); a drag draws, a click erases. */
  zone: ZoneSettings = { armed: false };
  /**
   * The tools whose click is answered on `pointerdown` and ends in a `return`
   * there — walls, lamps, sockets, covers and zones. `viewport` still emits
   * `clicked` on the release of that very gesture, so every one of them has to
   * be named here or the click is spent twice: once on the tool, once on the
   * game underneath. That was bug #8 of the 08.08 combat session — erasing a
   * wreck sent the selected figure marching out of its turn budget, and erasing
   * a car loaded the dice cup with an attack on it. Covers were the tool that
   * showed it; zones (stage 26f) and sockets (stage 26b) arrived later with the
   * same shape and the same hole.
   *
   * The brush-like tools (ruler, fog, drawing, eraser) are **not** here: their
   * gesture ends on pointerup, and `clicked` refuses them a few lines further
   * down instead.
   */
  get toolSpentThisClick(): boolean {
    return (
      this.wall.armed ||
      this.light.armed ||
      this.netPoint.armed ||
      this.cover.armed ||
      this.zone.armed
    );
  }
  /**
   * „A map tool owns the pointer" — every tool, brushes included. The wider
   * half of the same rule: while one of these is in hand the pointer is not
   * aiming, not planning a walk and not picking figures up, because that
   * gesture is already spoken for. Four places asked this question with four
   * hand-written lists before the repair session of 22.08, and three of them
   * had drifted — which is how the cover tool ended up drawing a route under
   * the cursor and dragging the figure it was erasing scenery around.
   */
  get mapToolArmed(): boolean {
    return (
      this.rulerMode ||
      this.notePlacing ||
      this.spawnPlacing ||
      this.fogBrush.armed ||
      this.draw.armed ||
      this.toolSpentThisClick ||
      // Kubek w dłoni (17.10): ruch wskaźnika potrząsa kośćmi, nie wskazuje mapy.
      this.cupHeld
    );
  }
  /** Ręka trzyma kubek z kośćmi — patrz `setCupHeld`. */
  private cupHeld = false;

  constructor(private readonly map: MapBoard) {}

  /**
   * Arms or disarms the ruler. While it is armed the viewport stops panning on
   * the left button — dragging measures instead — and the cursor says so.
   */
  setRulerMode(active: boolean): void {
    if (this.rulerMode === active) return;
    this.rulerMode = active;
    if (!active) this.map.ruler.finishRuler();
    this.applyMapCursor();
  }

  /** Arms the crosshair: the next click on a token reports it as a target. */
  setTargeting(active: boolean): void {
    if (this.targeting === active) return;
    this.targeting = active;
    if (!active) this.map.aim.clearAim();
    this.applyMapCursor();
  }

  /** Arms the note tool: a click on empty map asks for a new pin. */
  setNotePlacing(active: boolean): void {
    if (this.notePlacing === active) return;
    this.notePlacing = active;
    this.applyMapCursor();
  }

  /** Uzbraja narzędzie miejsca startu: klik w mapę wyznacza punkt (11.09). */
  setSpawnPlacing(active: boolean): void {
    if (this.spawnPlacing === active) return;
    this.spawnPlacing = active;
    this.applyMapCursor();
  }

  /**
   * Arms or disarms fog painting. Like the ruler it takes the left button off
   * the viewport, because a drag has to mean one thing at a time.
   */
  setFogBrush(settings: FogBrushSettings): void {
    const wasArmed = this.fogBrush.armed;
    this.fogBrush = settings;
    if (wasArmed && !settings.armed) this.map.sketch.cancelFogGesture();
    this.applyMapCursor();
  }

  /**
   * Arms or disarms drawing. Like the ruler and the fog brush it takes the left
   * button off the viewport — a drag has to mean one thing at a time.
   */
  setDrawMode(settings: DrawSettings): void {
    const wasArmed = this.draw.armed;
    this.draw = settings;
    if (wasArmed && !settings.armed) this.map.sketch.cancelDrawGesture();
    this.applyMapCursor();
  }

  /**
   * The pointer says what the click will do. Tools come first — an armed brush
   * means the same thing everywhere — and the walk cursor fills the gap left
   * when none of them is holding the button (stage 16e): a hand over ground the
   * figure can reach, the „that way" arrow over the dark, and the barred circle
   * when the selected token may not move at all.
   */
  applyMapCursor(): void {
    const canvas = this.map.app.canvas;
    if (!canvas) return;
    // The reticle outranks everything: it is the most specific thing the
    // pointer can be doing, and it is already filtered against every armed
    // tool (`aimTargetFor`).
    if (this.map.aim.aimTokenId) {
      canvas.style.cursor = 'crosshair';
      return;
    }
    // Skok w ręku: dłoń nad polem, na które da się skoczyć, i nic poza nim.
    if (this.map.area.jumpTargets) {
      canvas.style.cursor = this.map.area.jumpHover >= 0 ? 'pointer' : '';
      return;
    }
    if (this.map.walkPreview.walkCursor && !this.targeting && !this.mapToolArmed) {
      canvas.style.cursor = this.map.walkPreview.walkCursor;
      return;
    }
    // Obiekt pod kursorem na uzbrojonej warstwie wygrywa z kształtem samego
    // narzędzia (etap 27k). To jedno załatwia „nie wiedziałem, że to jest
    // klikalne" — dłoń nad gniazdem mówi, że klik czegoś dotyczy, zanim
    // ktokolwiek przeczyta podpowiedź pod paskiem.
    if (this.map.scenePick.sceneHovered) {
      canvas.style.cursor = 'pointer';
      return;
    }
    canvas.style.cursor = this.targeting
      ? 'crosshair'
      : this.fogBrush.armed
        ? 'crosshair'
        : this.draw.armed
          ? 'crosshair'
          : this.wall.armed
            ? 'crosshair'
            : this.cover.armed
              ? 'crosshair'
              : this.zone.armed
                ? 'crosshair'
                : this.light.armed
                  ? 'copy'
                  : this.netPoint.armed
                    ? 'copy'
                    : this.notePlacing
                      ? 'copy'
                      : this.spawnPlacing
                        ? 'copy'
                        : this.rulerMode
                          ? 'cell'
                          : '';
  }

  // ─────────────── sceneria: zaznaczanie, obrys i dwuklik (27k) ───────────────

  /**
   * Która warstwa jest uzbrojona — a więc co wolno pod nią złapać.
   *
   * To jest **cała** reguła „warstwa" z etapu 27k, zapisana w jednym miejscu:
   * narzędzie świateł nie zaznaczy osłony, choćby leżała dokładnie pod
   * kursorem. Wskaźnik (`pointer`) nie łapie niczego i to też jest decyzja —
   * klik w puste pole przy zaznaczonej figurze jest rozkazem marszu, a warstwa
   * scenerii pod wskaźnikiem odbierałaby ten klik w połowie sesji walki.
   */
  armedLayerKind(): SceneObjectKind | null {
    if (this.wall.armed) return 'wall';
    if (this.cover.armed) return 'cover';
    if (this.zone.armed) return 'zone';
    if (this.light.armed) return 'light';
    if (this.netPoint.armed) return 'netpoint';
    if (this.notePlacing) return 'note';
    if (this.draw.armed) return 'drawing';
    return null;
  }

  /**
   * Ręka chwyciła kubek albo go puściła (17.10). Pixi słucha ruchu wskaźnika na
   * całym dokumencie, więc bez tego potrząsanie kubkiem nad mapą rysowało ślady
   * butów ku kubkowi i celownik na mijanych figurach.
   */
  setCupHeld(held: boolean): void {
    if (this.map.destroyed || this.cupHeld === held) return;
    this.cupHeld = held;
    this.map.walkPreview.walkHover = null;
    this.map.walkPreview.walkCursor = '';
    this.map.walkPreview.drawWalkPreview();
    if (held) this.map.aim.clearAim();
    // Cel wskazany pierwszym kliknięciem (etap 52) wraca od razu, bez czekania
    // na ruch ręki.
    else if (this.map.walkPreview.walkTarget)
      this.map.walkPreview.trackWalkHover(this.map.walkPreview.walkTarget);
    this.applyMapCursor();
  }

  /**
   * Arms or disarms the cover tool (stage 16c). Leaving it mid-drag drops the
   * rectangle rather than storing half of it.
   */
  setCoverTool(settings: CoverSettings): void {
    this.cover = settings;
    if (!settings.armed) this.map.sketch.cancelCoverRect();
    this.applyMapCursor();
  }

  /**
   * Arms or disarms the defended-zone tool (stage 26f) — the cover tool's own
   * bargain, including dropping a half-dragged rectangle on the way out.
   */
  setZoneTool(settings: ZoneSettings): void {
    this.zone = settings;
    if (!settings.armed) this.map.sketch.cancelZoneRect();
    this.applyMapCursor();
  }

  /**
   * Arms or disarms the wall tool. Like every other map tool it takes the left
   * button off the viewport — a drag has to mean one thing at a time.
   */
  setWallTool(settings: WallSettings): void {
    const wasArmed = this.wall.armed;
    this.wall = settings;
    // Putting the tool away drops the chain being traced. Half a wall left
    // hanging while the next click means something else also leaves the map
    // un-draggable, because tracing pauses the drag plugin.
    if (wasArmed && !settings.armed) this.map.sketch.cancelWallChain();
    this.map.wallLayer.draw();
    this.applyMapCursor();
  }

  /**
   * Arms or disarms the light tool. Like every other map tool it takes the left
   * button off the viewport — a click has to mean one thing at a time.
   */
  setLightTool(settings: LightSettings): void {
    this.light = settings;
    this.applyMapCursor();
  }

  /**
   * Arms or disarms the access point tool (stage 26b) — GM only, like the lamps.
   */
  setAccessPointTool(settings: AccessPointSettings): void {
    this.netPoint = settings;
    this.applyMapCursor();
  }
}
