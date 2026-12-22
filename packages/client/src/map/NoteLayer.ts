import { Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import type { MapNoteView, ScenePoint } from '@vtt/shared';
import type { HandleClicks, LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/** Pinezki MG (etap 14) i chorągiewka miejsca startu (11.09) — gracz nie dostaje żadnej. */
export class NoteLayer {
  readonly layer = new Container();
  private readonly nodes = new Map<string, Container>();
  notes: MapNoteView[] = [];
  /** Znacznik miejsca startu drużyny — rysowany wyłącznie u MG (11.09). */
  private spawnNode: Container | null = null;
  spawn: ScenePoint | null = null;

  constructor(
    private readonly view: LayerView,
    private readonly clicks: HandleClicks<string>,
  ) {}

  /** Draws the GM's note pins. Players never receive notes, so this stays empty. */
  set(notes: MapNoteView[]): void {
    this.notes = notes;
    const k = this.view.scale();
    const seen = new Set<string>();

    for (const note of notes) {
      seen.add(note.id);
      let node = this.nodes.get(note.id);
      if (!node) {
        node = new Container();
        const glyph = new Text({
          text: note.icon,
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 28 },
        });
        glyph.anchor.set(0.5, 1);
        node.addChild(glyph);
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // Przy uzbrojonym narzędziu notatek klik należy do warstwy (27k):
          // pierwszy zaznacza pinezkę, dwuklik otwiera jej kartę. Bez wypuszcz-
          // enia zdarzenia dalej `pointerdown` na widoku nigdy by go nie
          // zobaczył — dokładnie ta sama umowa, którą mają gniazda i lampy.
          if (this.clicks.armed()) return;
          event.stopPropagation();
          this.clicks.click(note.id);
        });
        this.nodes.set(note.id, node);
        this.layer.addChild(node);
      }
      const glyph = node.children[0] as Text;
      if (glyph.text !== note.icon) glyph.text = note.icon;
      node.position.set(note.x, note.y);
      node.scale.set(k);
    }

    for (const [id, node] of this.nodes) {
      if (seen.has(id)) continue;
      this.nodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
  }

  /**
   * Znacznik miejsca startu drużyny (11.09) — chorągiewka tam, gdzie MG
   * postawił punkt, z kropką na samym punkcie.
   *
   * Rysuje go **wyłącznie MG**: gracz punkt zna (jego kamera z niego korzysta),
   * ale chorągiewka na mapie byłaby rekwizytem, którego przy stole nie ma.
   * Jak pinezka notatki jest skalowany do ekranu, nie do świata, i nie łapie
   * kliknięć — przestawia się go tym samym narzędziem, którym się go stawia.
   */
  setSpawn(point: ScenePoint | null): void {
    this.spawn = point;
    if (!point) {
      this.spawnNode?.destroy(DESTROY_TREE);
      this.spawnNode = null;
      return;
    }
    if (!this.spawnNode) {
      const node = new Container();
      const dot = new Graphics();
      dot.circle(0, 0, 4).fill({ color: 0xfacc15, alpha: 0.95 });
      dot.circle(0, 0, 4).stroke({ color: 0x0b1220, width: 1.5, alpha: 0.9 });
      const glyph = new Text({
        text: '🚩',
        style: { fontFamily: 'system-ui, sans-serif', fontSize: 24 },
      });
      // Drzewce chorągiewki stoi w punkcie, a płótno powiewa w prawo i w górę.
      glyph.anchor.set(0.15, 1);
      node.addChild(dot);
      node.addChild(glyph);
      node.eventMode = 'none';
      this.spawnNode = node;
      this.layer.addChild(node);
    }
    this.spawnNode.position.set(point.x, point.y);
    this.spawnNode.scale.set(this.view.scale());
  }

  destroy(): void {
    this.nodes.clear();
  }
}
