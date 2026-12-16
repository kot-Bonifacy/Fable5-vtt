/**
 * 3D dice visualization (@3d-dice/dice-box-threejs). The dice NEVER decide
 * anything — real rolls are computed on the server and the animation replays
 * their results via the library's predetermined-outcome notation
 * (`1d10+2d6@7,3,5`). "Fun" rolls (dice cup with no roll command) are local
 * physics-only toys: no forced result, nothing sent anywhere.
 *
 * Degrades gracefully: when WebGL/init fails, rolls simply show as chat
 * cards without an animation.
 */
import type { DiceSkinId, RollResult, RollToss } from '@vtt/shared';
import { DEFAULT_DICE_SKIN } from '@vtt/shared';
import type DiceBoxClass from '@3d-dice/dice-box-threejs';
import type { DiceMesh } from '@3d-dice/dice-box-threejs';
import { DICE_SKINS, FUMBLE_COLORSET, type DiceColorset } from './dice-skins.js';
import { useSettingsStore } from './stores/settingsStore.js';

/** Die sizes the library can render — anything else is skipped. */
const RENDERABLE_SIDES = new Set([4, 6, 8, 10, 12, 20, 100]);

const OVERLAY_ID = 'dice-overlay';
/** Dice linger after settling until just past the chat-card reveal (~2.5 s). */
const FADE_OUT_DELAY_MS = 3200;
/**
 * Beat between the first wave settling and the crit/fumble die rolling in
 * (stage 27d). Long enough that the table reads the natural 10 before the
 * extra die lands on it, short enough that nobody reaches for the mouse.
 */
const EXTRA_DIE_DELAY_MS = 550;
/**
 * A failed renderer must be stopped before any result is released. 10 s
 * (decyzja MG z 24.09, było 30 s), counted **per wave** since 16.12: one wave
 * settles in 3–6 s, but a crit's two waves took up to 10.7 s in Firefox, and
 * with the box still loading the limit cut the extra die off in mid-air. A
 * hidden tab, where the dice never land, does not wait at all (`pump`).
 */
const MAX_ROLL_MS = 10_000;

/**
 * Builds the predetermined-outcome notation for a server roll: dice groups
 * joined with `+`, then `@` and every die value in spawn order. The cup's
 * shake strength maps to the library's `!` toss boost. Returns null when the
 * roll contains no renderable dice.
 *
 * The crit/fumble die is **not** here: since stage 27d it rolls as its own
 * wave, after this one settles (`extraNotation`).
 */
export function toAnimationNotation(roll: RollResult): string | null {
  const groups: string[] = [];
  const values: number[] = [];
  for (const term of roll.terms) {
    if (term.kind !== 'dice' || !RENDERABLE_SIDES.has(term.sides)) continue;
    groups.push(`${term.count}d${term.sides}`);
    values.push(...term.rolls);
  }
  if (groups.length === 0) return null;
  const boost = '!'.repeat(Math.min(Math.max(roll.tossStrength ?? 0, 0), 3));
  return `${boost}${groups.join('+')}@${values.join(',')}`;
}

/** The crit/fumble die of a check, thrown as the second wave. */
export function extraNotation(roll: RollResult): string | null {
  return roll.critical ? `1d10@${roll.critical.extraRoll}` : null;
}

interface DiceJob {
  notation: string;
  fun: boolean;
  /** Cup release direction + point — dice continue the hand's motion. */
  toss: RollToss | undefined;
  /** Shake strength 0–3 scaling the directed throw's speed. */
  strength: number;
  /** Which dice are tumbling: the roller's skin, not the viewer's. */
  skin: DiceSkinId;
  /** Second wave: a crit die in the roller's skin, a fumble die in its own. */
  extra?: { notation: string; type: 'crit' | 'fumble' };
  resolve: (played: boolean) => void;
}

/** Colour set currently loaded into the box — switching costs a theme reload. */
let activeColorset: string | null = null;

let box: DiceBoxClass | null = null;
let initPromise: Promise<DiceBoxClass | null> | null = null;
let overlay: HTMLDivElement | null = null;
let funBadge: HTMLDivElement | null = null;
let fadeTimer: number | undefined;
/** Roll currently animating on the table (null when settled/cleared). */
let current: DiceJob | null = null;
/** Bumped by every throw — lets a superseded roll detect it lost the table. */
let rollGeneration = 0;
const jobs: DiceJob[] = [];
let pumping = false;
let cancelCurrent: (() => void) | null = null;
/** Restarts the `MAX_ROLL_MS` limit — called as each wave leaves the hand. */
let rearmLimit: (() => void) | null = null;

interface PendingThrow {
  toss: RollToss;
  strength: number;
}

/** Consumed by the patched `startClickThrow` on the very next `roll()`. */
let pendingThrow: PendingThrow | null = null;

/**
 * Patches the instance's `startClickThrow` so a queued cup throw continues
 * the hand's motion: dice spawn at the release point and fly along the
 * gesture's direction, faster for stronger shakes. Without a pending throw
 * the library's random toss runs unchanged.
 */
function installDirectedThrow(dice: DiceBoxClass): void {
  const randomThrow = dice.startClickThrow.bind(dice);
  dice.startClickThrow = (notation: string) => {
    const pending = pendingThrow;
    pendingThrow = null;
    if (!pending) return randomThrow(notation);
    if (dice.rolling) {
      dice.clearDice();
      dice.rolling = false;
    }

    const { display } = dice;
    const { dirX, dirY, originX, originY } = pending.toss;
    // Shake strength 0–3 → throw speed. The library's own throws use
    // |vector| ≈ 0–1.5 × the half-diagonal; this range sits inside it.
    const reach =
      Math.hypot(display.currentWidth, display.currentHeight) * (0.35 + 0.45 * pending.strength);
    // Screen y grows downward, world y upward.
    const throwVector = { x: dirX * reach, y: -dirY * reach };
    const magnitude = reach + 100;
    const boost = (Math.random() * 0.8 + 2.6) * magnitude * dice.strength;
    const vectors = dice.getNotationVectors(notation, throwVector, boost, magnitude);
    if (!vectors) return vectors;

    // Spawn at the release point (clamped inside the walls at ±0.93),
    // trailing dice staggered behind it as if pouring out of the cup.
    const clampX = (x: number) =>
      Math.min(Math.max(x, -0.85 * display.containerWidth), 0.85 * display.containerWidth);
    const clampY = (y: number) =>
      Math.min(Math.max(y, -0.85 * display.containerHeight), 0.85 * display.containerHeight);
    const origin = {
      x: clampX((originX * 2 - 1) * display.containerWidth),
      y: clampY((1 - originY * 2) * display.containerHeight),
    };
    const back = { x: -dirX, y: dirY };
    const spacing = display.scale * 0.9;
    vectors.vectors.forEach((die, index) => {
      const lateral = (Math.random() - 0.5) * spacing;
      die.pos.x = clampX(origin.x + back.x * spacing * index - back.y * lateral);
      die.pos.y = clampY(origin.y + back.y * spacing * index + back.x * lateral);
      // die.pos.z stays as rolled by the library (200–400): a hand-height drop.
    });
    return vectors;
  };
}

/**
 * Zwalnia geometrie, które biblioteka klonuje dla wymuszonego wyniku (#51, 02.10).
 *
 * Każdy rzut z serwera wymusza ściankę przez `swapDiceFace`, a ta podmienia
 * kości geometrię na `geometry.clone()` z przestawionymi grupami materiałów.
 * `clearDice` zdejmuje potem kość ze sceny bez `dispose()`, więc klon zostawał
 * w rendererze three.js razem z buforami karty graficznej — ~1,4 geometrii na
 * rzut u każdego widza. Geometrii wspólnych fabryki (`DiceFactory.geometries`)
 * nie ruszamy: z nich rodzi się następna kość tego typu.
 */
function installGeometryRelease(dice: DiceBoxClass): void {
  const release = (geometry: DiceMesh['geometry']) => {
    if (!Object.values(dice.DiceFactory.geometries).includes(geometry)) geometry.dispose();
  };
  const swapFace = dice.swapDiceFace.bind(dice);
  dice.swapDiceFace = (die, value) => {
    const before = die.geometry;
    swapFace(die, value);
    // Druga podmiana tej samej kości (dorzut, przerzut) wypiera pierwszy klon.
    if (die.geometry !== before) release(before);
  };
  const clearDice = dice.clearDice.bind(dice);
  dice.clearDice = () => {
    for (const die of dice.diceList) release(die.geometry);
    clearDice();
  };
}

function ensureOverlay(): HTMLDivElement {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  overlay.className = 'dice-overlay';
  funBadge = document.createElement('div');
  funBadge.className = 'dice-overlay-fun-badge';
  funBadge.textContent = 'Rzut na niby — bez znaczenia dla gry';
  overlay.appendChild(funBadge);
  document.body.appendChild(overlay);
  return overlay;
}

async function ensureBox(): Promise<DiceBoxClass | null> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      ensureOverlay();
      const { default: DiceBox } = await import('@3d-dice/dice-box-threejs');
      // The box boots in this viewer's own skin; every roll then switches it
      // to the roller's before the dice spawn (stage 27d).
      const own = DICE_SKINS[useSettingsStore.getState().skin] ?? DICE_SKINS[DEFAULT_DICE_SKIN];
      const instance = new DiceBox(`#${OVERLAY_ID}`, {
        assetPath: '/dice/',
        theme_customColorset: own.colorset,
        sounds: true,
        volume: useSettingsStore.getState().soundVolume,
        light_intensity: 0.9,
        shadows: true,
      });
      await instance.initialize();
      installDirectedThrow(instance);
      installGeometryRelease(instance);
      activeColorset = own.colorset.name;
      box = instance;
      return instance;
    } catch (error) {
      console.warn('3D dice unavailable, falling back to chat cards only', error);
      return null;
    }
  })();
  return initPromise;
}

/**
 * Loads a colour set into the box, skipping the reload when it is already
 * there. `updateConfig` reaches only the theme — the library's own
 * `Object.apply(this, config)` does nothing, so volume is assigned on the
 * instance directly (see `applyVolume`).
 *
 * `loadSounds` afterwards is **not** optional. The box loads exactly one set
 * of dice-hit samples at start-up — the one matching its material — and its
 * collision handler indexes that set without checking. Switch a metal skin
 * onto a box that booted on plastic and every single collision throws
 * `Cannot read properties of undefined (reading 'length')`. `loadSounds`
 * re-derives the material from the freshly loaded theme and fills the gap;
 * it is a no-op once a material has been heard.
 */
async function applyColorset(dice: DiceBoxClass, colorset: DiceColorset): Promise<void> {
  if (activeColorset === colorset.name) return;
  await dice.updateConfig({ theme_customColorset: colorset });
  await dice.loadSounds();
  activeColorset = colorset.name;
}

/** Volume follows the slider live — the box reads it at playback time. */
function applyVolume(dice: DiceBoxClass): void {
  const volume = useSettingsStore.getState().soundVolume;
  dice.volume = volume;
  dice.sounds = volume > 0;
}

/**
 * Plays one queued throw. A later throw cannot release an unfinished roll.
 * The promise resolves only after both waves settle, or after the renderer
 * has been stopped and cleared on failure.
 *
 * A check that exploded rolls in **two waves** (stage 27d): the ordinary dice
 * first, then — once they have settled — the crit or fumble die. The crit die
 * keeps the roller's skin (decyzja MG z 12.12, wcześniej złota); the fumble
 * die switches to its own, which only a separate wave allows, because the
 * library keeps one theme for the whole table.
 */
async function play(job: DiceJob): Promise<void> {
  const generation = ++rollGeneration;
  const dice = await ensureBox();
  if (!dice || !overlay) {
    job.resolve(false);
    return;
  }
  if (generation !== rollGeneration) {
    // Swept or superseded while the box was still initializing.
    job.resolve(false);
    return;
  }
  window.clearTimeout(fadeTimer);
  overlay.classList.add('dice-overlay--active');
  overlay.classList.toggle('dice-overlay--fun', job.fun);
  let played = true;
  try {
    const skin = DICE_SKINS[job.skin] ?? DICE_SKINS[DEFAULT_DICE_SKIN];
    applyVolume(dice);
    await applyColorset(dice, skin.colorset);
    if (generation !== rollGeneration) return;
    pendingThrow = job.toss ? { toss: job.toss, strength: job.strength } : null;
    rearmLimit?.();
    await dice.roll(job.notation);
    if (job.extra && generation === rollGeneration) {
      await new Promise((wait) => window.setTimeout(wait, EXTRA_DIE_DELAY_MS));
      if (generation === rollGeneration) {
        if (job.extra.type === 'fumble') {
          await applyColorset(dice, FUMBLE_COLORSET);
          if (generation !== rollGeneration) return;
        }
        // `add` throws onto the table instead of sweeping it, so the first
        // wave stays where it landed and the extra die drops among it.
        // No `pendingThrow`: this die falls out of a hand that already threw.
        rearmLimit?.();
        await dice.add(job.extra.notation);
      }
    }
  } catch (error) {
    console.warn('3D dice roll failed', error);
    played = false;
    dice.clearDice();
    dice.rolling = false;
    overlay.classList.remove('dice-overlay--active', 'dice-overlay--fun');
  }
  // Superseded mid-flight — the newer roll owns the table and the fade.
  if (generation !== rollGeneration) return;
  current = null;
  job.resolve(played);
  fadeTimer = window.setTimeout(() => {
    overlay?.classList.remove('dice-overlay--active', 'dice-overlay--fun');
    // Let the fade-out transition finish before removing the dice.
    window.setTimeout(() => {
      if (generation === rollGeneration && current === null) box?.clearDice();
    }, 400);
  }, FADE_OUT_DELAY_MS);
}

/**
 * Loads the dice box before anybody throws (16.12). The first roll used to pay
 * for it — 2 s in Firefox — while the whole table's state waited behind it.
 */
export function warmDice(): void {
  void ensureBox();
}

function enqueue(job: Omit<DiceJob, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    jobs.push({ ...job, resolve });
    void pump();
  });
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    while (jobs.length) {
      const job = jobs.shift()!;
      // Nobody is watching, and a hidden tab draws no frames: the dice would
      // hang in the air until the limit, with every later state behind them.
      if (document.hidden) {
        job.resolve(false);
        continue;
      }
      current = job;
      await new Promise<void>((done) => {
        const resolve = job.resolve;
        let finished = false;
        const finish = (played: boolean) => {
          if (finished) return;
          finished = true;
          window.clearTimeout(timeout);
          document.removeEventListener('visibilitychange', onVisibility);
          cancelCurrent = null;
          rearmLimit = null;
          current = null;
          resolve(played);
          done();
        };
        const cancel = () => {
          rollGeneration++;
          clearTable();
          finish(false);
        };
        const onVisibility = () => {
          if (document.hidden) cancel();
        };
        let timeout = window.setTimeout(cancel, MAX_ROLL_MS);
        rearmLimit = () => {
          window.clearTimeout(timeout);
          timeout = window.setTimeout(cancel, MAX_ROLL_MS);
        };
        document.addEventListener('visibilitychange', onVisibility);
        cancelCurrent = cancel;
        void play({ ...job, resolve: finish }).catch(cancel);
      });
    }
  } finally {
    pumping = false;
  }
}

function clearTable(): void {
  window.clearTimeout(fadeTimer);
  pendingThrow = null;
  overlay?.classList.remove('dice-overlay--active', 'dice-overlay--fun');
  box?.clearDice();
  if (box) box.rolling = false;
}

/** Picking up the cup may clear a toy, but never interrupt a real roll. */
export function sweepDice(): void {
  if ((current && !current.fun) || jobs.some((job) => !job.fun)) return;
  cancelCurrent?.();
  clearTable();
}

/** Disconnect/logout: remove dice before releasing their pending promises. */
export function cancelDiceAnimations(): void {
  for (const job of jobs.splice(0)) job.resolve(false);
  cancelCurrent?.();
  clearTable();
}

/**
 * Plays the 3D animation of a server roll. Call for live `chat:message`
 * broadcasts only — history and resyncs must not replay old rolls. Resolves
 * (true = animation actually played) once the dice have settled.
 */
export function playRollAnimation(roll: RollResult): Promise<boolean> {
  const notation = toAnimationNotation(roll);
  if (!notation) return Promise.resolve(false);
  const extra = extraNotation(roll);
  return enqueue({
    notation,
    fun: false,
    toss: roll.toss,
    strength: roll.tossStrength ?? 0,
    // Whose dice the table sees: the roller's, stamped by the server. A skin
    // this build does not know falls back to the default rather than failing.
    skin: roll.skin ?? DEFAULT_DICE_SKIN,
    ...(extra && roll.critical ? { extra: { notation: extra, type: roll.critical.type } } : {}),
  });
}

/**
 * Local physics-only toy roll from the dice cup (no roll command active):
 * nothing is sent to the server and no chat card appears.
 */
export function playFunRoll(notation: string, strength: number, toss?: RollToss): Promise<boolean> {
  const boost = '!'.repeat(Math.min(Math.max(strength, 0), 3));
  return enqueue({
    notation: `${boost}${notation}`,
    fun: true,
    toss,
    strength,
    // A toy roll is this browser's own — nobody else sees it, so it uses
    // this viewer's dice rather than anyone else's.
    skin: useSettingsStore.getState().skin,
  });
}

/**
 * Preview throw for the settings window (stage 27d): two dice in the chosen
 * skin, physics only, nothing sent anywhere.
 */
export function previewSkin(skin: DiceSkinId): Promise<boolean> {
  return enqueue({ notation: '!1d10+1d6', fun: true, toss: undefined, strength: 1, skin });
}

/**
 * Liczniki stołu kości dla haka testów E2E (`e2e-hook.ts`, T7c: wyciek pamięci).
 * Czyta pola biblioteki bez typów (`renderer.info`, `meshes`, świat fizyki) —
 * wołane wyłącznie z bloku `MODE === 'e2e'`, więc poza tym buildem wypada.
 */
export function diceE2ECounts(): Record<string, number> | null {
  if (!box) return null;
  const inner = box as unknown as {
    renderer?: { info?: { memory?: { geometries: number; textures: number } } };
    scene?: { children: unknown[] };
    world?: { bodies: unknown[] };
    meshes?: unknown[];
  };
  return {
    geometries: inner.renderer?.info?.memory?.geometries ?? -1,
    textures: inner.renderer?.info?.memory?.textures ?? -1,
    sceneChildren: inner.scene?.children.length ?? -1,
    bodies: inner.world?.bodies.length ?? -1,
    meshes: inner.meshes?.length ?? -1,
    queuedJobs: jobs.length,
  };
}
