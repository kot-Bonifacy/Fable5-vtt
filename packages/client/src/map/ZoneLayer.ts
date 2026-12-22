import { Assets, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import {
  zoneLabel,
  zoneStanding,
  type DefenseZoneView,
  type Rect,
  type ScenePoint,
  type TokenGlyph,
} from '@vtt/shared';
import { strokeDashedRect } from './dashed-rect.js';
import type { LayerView } from './layer-view.js';

/**
 * Defended zones (stage 26f). Hazard amber, deliberately the only warm colour in
 * this half of the palette: a cover and a cloud are things the world put in your
 * way, and a trapped floor is a thing that will *do something to you*. A
 * disarmed one keeps the shape and loses the heat.
 */
const ZONE_FILL_COLOR = 0xd97706;
const ZONE_STROKE_COLOR = 0xfbbf24;
const ZONE_IDLE_COLOR = 0x9a8866;

/** Ikona urządzenia w strefie — bursztyn podpisu strefy. */
const ZONE_GLYPH_TINT = 0xffe2b0;

/** Strefy bronione (etap 26f) — pod figurami, bo mają pokazać, kto w nich stoi. */
export class ZoneLayer {
  /**
   * Defended zones (stage 26f). Under the tokens like the covers and the smoke:
   * the point of the layer is showing *who is standing in it*, and burying the
   * figure would cost exactly that.
   */
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  private readonly labels = new Map<number, Text>();
  /** Ikona urządzenia strefy (29.10) — dron; id strefy → sylwetka. */
  private readonly glyphSprites = new Map<number, { glyph: TokenGlyph; sprite: Sprite }>();
  private glyphs: ReadonlyMap<number, TokenGlyph> = new Map();
  zones: DefenseZoneView[] = [];

  constructor(
    private readonly view: LayerView,
    /** Prostokąt spod palca MG, póki go nie puści. */
    private readonly pending: () => Rect | null,
  ) {
    this.layer.addChild(this.graphics);
  }

  /**
   * The defended-zone layer (stage 26f).
   *
   * A zone has to read as „the ground here will do something to you", which is a
   * different statement from a cover's „this will stop a bullet" and from smoke's
   * „this makes things harder". So: hazard amber, a dashed edge, and no fill
   * heavy enough to hide the floor — plus two states worth telling apart at a
   * glance. A **disarmed** zone is drawn pale, because a switched-off trap is
   * still a thing the GM has to see. Since stage 51 a zone still **hidden from
   * the players** has a broken edge on the GM's screen and „ukryta" in its
   * label — before that the only way to tell was to open each card. A player
   * never gets that flag (the server sends `hidden: false`), and reads the name
   * alone: body points and the switch are the GM's.
   */
  set(zones: DefenseZoneView[], glyphs: ReadonlyMap<number, TokenGlyph> = new Map()): void {
    this.zones = zones;
    this.glyphs = glyphs;
    this.draw();
  }

  /**
   * Sylwetka urządzenia na środku strefy (29.10, zlecenie MG) — ten sam komplet
   * `icons/devices/` co ikony figur, w bursztynie podpisu strefy. Bok to kratka
   * sceny, ale nigdy więcej niż mieści prostokąt. Zwraca bok ikony (0 = brak).
   */
  private drawGlyph(zone: DefenseZoneView, centre: ScenePoint, live: boolean): number {
    const glyph = this.glyphs.get(zone.id);
    if (!glyph) return 0;
    let entry = this.glyphSprites.get(zone.id);
    if (!entry || entry.glyph !== glyph) {
      entry?.sprite.destroy();
      const sprite = new Sprite(Texture.EMPTY);
      sprite.anchor.set(0.5);
      sprite.eventMode = 'none';
      sprite.visible = false;
      entry = { glyph, sprite };
      this.glyphSprites.set(zone.id, entry);
      this.layer.addChild(sprite);
      const loading = entry;
      Assets.load<Texture>(`/icons/devices/${glyph}.svg`)
        .then((texture) => {
          if (loading.sprite.destroyed || this.glyphSprites.get(zone.id) !== loading) return;
          loading.sprite.texture = texture;
          loading.sprite.visible = true;
          this.draw();
        })
        .catch(() => undefined);
    }
    const square = this.view.scene()?.grid.sizePx ?? 50;
    const side = Math.max(16, Math.min(square * 0.8, zone.width * 0.8, zone.height * 0.8));
    entry.sprite.position.set(centre.x, centre.y);
    if (entry.sprite.texture !== Texture.EMPTY) entry.sprite.setSize(side, side);
    entry.sprite.tint = ZONE_GLYPH_TINT;
    entry.sprite.alpha = live ? 0.9 : 0.45;
    return side;
  }

  draw(): void {
    const k = this.view.scale();
    this.graphics.clear();
    const seen = new Set<number>();

    for (const zone of this.zones) {
      seen.add(zone.id);
      const standing = zoneStanding(zone);
      const live = standing && zone.armed;
      const edge = {
        color: live ? ZONE_STROKE_COLOR : ZONE_IDLE_COLOR,
        width: (live ? 3 : 2) * k,
        alpha: live ? 0.9 : 0.5,
      };
      this.graphics
        .rect(zone.x, zone.y, zone.width, zone.height)
        .fill({ color: ZONE_FILL_COLOR, alpha: live ? 0.22 : 0.08 });
      if (this.view.isGm() && zone.hidden) {
        strokeDashedRect(this.graphics, zone, 14 * k, 9 * k, edge);
      } else {
        this.graphics.rect(zone.x, zone.y, zone.width, zone.height).stroke(edge);
      }

      // Diagonal hatching, drawn only while the system is live: it is the one
      // mark that survives at table zoom without a legend, and it stops a
      // disarmed zone from looking like an armed one at a glance.
      if (live) {
        const step = 22 * k;
        const span = zone.width + zone.height;
        for (let offset = 0; offset < span; offset += step) {
          const x1 = zone.x + Math.min(offset, zone.width);
          const y1 = zone.y + Math.max(0, offset - zone.width);
          const x2 = zone.x + Math.max(0, offset - zone.height);
          const y2 = zone.y + Math.min(offset, zone.height);
          this.graphics
            .moveTo(x1, y1)
            .lineTo(x2, y2)
            .stroke({ color: ZONE_STROKE_COLOR, width: 1 * k, alpha: 0.28 });
        }
      }

      let label = this.labels.get(zone.id);
      if (!label) {
        label = new Text({
          text: '',
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            fill: 0xffe2b0,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 0.5);
        this.labels.set(zone.id, label);
        this.layer.addChild(label);
      }
      label.text = zoneLabel(zone, this.view.isGm());
      // Zawijany do szerokości prostokąta (etap 51): sąsiednie strefy nie
      // zachodzą na siebie podpisami, a „ukryta" nie wypada za krawędź.
      label.style.wordWrap = true;
      label.style.wordWrapWidth = Math.max(60, zone.width / k);
      label.style.align = 'center';
      label.scale.set(k);
      label.alpha = live ? 0.95 : 0.55;
      const centre = { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
      const iconSide = this.drawGlyph(zone, centre, live);
      // Z ikoną podpis schodzi pod nią, żeby jej nie zasłaniać.
      if (iconSide > 0) {
        label.anchor.set(0.5, 0);
        label.position.set(centre.x, centre.y + iconSide / 2 + 2 * k);
      } else {
        label.anchor.set(0.5, 0.5);
        label.position.set(centre.x, centre.y);
      }
    }

    for (const [id, label] of this.labels) {
      if (seen.has(id)) continue;
      this.labels.delete(id);
      label.destroy();
    }
    for (const [id, entry] of this.glyphSprites) {
      if (seen.has(id) && this.glyphs.has(id)) continue;
      this.glyphSprites.delete(id);
      entry.sprite.destroy();
    }

    const pending = this.pending();
    if (pending) {
      this.graphics
        .rect(pending.x, pending.y, pending.width, pending.height)
        .fill({ color: ZONE_FILL_COLOR, alpha: 0.18 })
        .stroke({ color: ZONE_STROKE_COLOR, width: 2 * k, alpha: 0.8 });
    }
  }
}
