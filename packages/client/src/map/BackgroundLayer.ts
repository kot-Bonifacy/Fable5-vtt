import { Assets, Sprite, Texture } from 'pixi.js';
import { mapPreviewUrl, type SceneView } from '@vtt/shared';
import { fetchWithProgress, type BackgroundLoad } from './background-load.js';

/** Mapa sceny pod wszystkim: podgląd od razu, pełny plik z licznikiem bajtów (20.10). */
export class BackgroundLayer {
  readonly sprite = new Sprite();
  private url: string | null = null;
  /** Stops the byte count of a map nobody waits for any more (scene changed). */
  private fetch: AbortController | null = null;

  private destroyed = false;

  constructor(private readonly onLoad: (load: BackgroundLoad | null) => void) {}

  update(scene: SceneView): void {
    const url = scene.background?.url ?? null;
    if (scene.background) {
      this.sprite.width = scene.background.width;
      this.sprite.height = scene.background.height;
    }
    if (url === this.url) return;
    this.url = url;
    this.fetch?.abort();
    this.fetch = null;

    // The old map goes at once. Left in place it took the new scene's size
    // and stood, stretched, under the new scene's figures until the new file
    // arrived — on a slow link for seconds (20.10).
    this.sprite.texture = Texture.EMPTY;
    this.sprite.visible = false;
    if (!url) {
      this.onLoad(null);
      return;
    }
    const show = (texture: Texture) => {
      this.sprite.texture = texture;
      this.sprite.visible = true;
    };
    // Back to a scene seen before: the texture is still in memory.
    if (Assets.cache.has(url)) {
      show(Assets.get<Texture>(url));
      this.onLoad(null);
      return;
    }

    const current = () => !this.destroyed && this.url === url;
    const load: BackgroundLoad = { preview: false, loaded: 0, total: null };
    const report = () => {
      if (current()) this.onLoad({ ...load });
    };
    report();
    let full = false;
    const previewUrl = mapPreviewUrl(url);
    Assets.load<Texture>(previewUrl)
      .then((texture) => {
        if (full || !current()) return;
        show(texture);
        load.preview = true;
        report();
      })
      .catch(() => {
        // No preview (an old link, a file outside /uploads/) — the full map still comes.
      });

    const controller = new AbortController();
    this.fetch = controller;
    fetchWithProgress(url, controller.signal, (loaded, total) => {
      load.loaded = loaded;
      load.total = total;
      report();
    })
      .catch(() => undefined)
      .then(() => (current() ? Assets.load<Texture>(url) : null))
      .then((texture) => {
        if (!texture || !current()) return;
        full = true;
        show(texture);
      })
      .catch(() => {
        // A preview on screen is better than nothing; without it the board stays empty.
        if (current() && !load.preview) this.sprite.visible = false;
      })
      .finally(() => {
        if (this.fetch === controller) this.fetch = null;
        // The preview has done its job (or its scene is gone); its few dozen kB
        // go back. `unload` waits for a load still on its way.
        if (full || !current()) void Assets.unload(previewUrl).catch(() => undefined);
        if (current()) this.onLoad(null);
      });
  }

  /** Stół bez sceny. */
  clear(): void {
    this.url = null;
    this.sprite.visible = false;
    this.fetch?.abort();
    this.onLoad(null);
  }

  destroy(): void {
    this.destroyed = true;
    this.fetch?.abort();
  }
}
