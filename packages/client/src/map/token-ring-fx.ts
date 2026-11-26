/**
 * Żywa obwódka figury — odpowiednik „Dynamic Token Rings” z Foundry VTT
 * (zlecenie MG, 26.11.2026).
 *
 * Do 26.11 obwódka była jednym kolorem pociągniętym w okrąg i przy stole
 * czytała się „generycznie”. MG zamówił wygląd w duchu pierścieni Foundry:
 * wypukły pasek barwiony postawą, gradient koloru, który powoli obiega figurę,
 * mocniejsze życie u wrogów i błysk przy zmianie. Grafiki Foundry są ich
 * zastrzeżonym zasobem, więc pierścień jest rysowany od zera w Pixi — tutaj
 * leży jego arytmetyka (kolory, tempo, rodzaj błysku), w `TokenNode` samo
 * rysowanie.
 *
 * Geometria pasa się **nie zmienia**: pierścień maluje dokładnie ten sam pas,
 * co dawna obwódka (`ownerRingRadius` / `ownerRingWidth`), więc aureola tury,
 * grot i podpis zostają tam, gdzie były. Poza pas wychodzą tylko poświata,
 * fala wroga i błysk — same rysunki bez kliknięć.
 */

/** Rozkłada kolor 0xRRGGBB na składowe. */
function channels(color: number): [number, number, number] {
  return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
}

/** Mieszanka dwóch kolorów: `t = 0` — pierwszy, `t = 1` — drugi. */
export function mixColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ca = channels(a);
  const cb = channels(b);
  const out = ca.map((v, i) => Math.round(v + (cb[i]! - v) * k));
  return (out[0]! << 16) | (out[1]! << 8) | out[2]!;
}

/**
 * Odcienie gradientu pierścienia z koloru postawy.
 *
 * Cień nie schodzi do czerni, a światło nie do bieli — w obu końcach pas ma
 * dalej **mówić kolorem**: wróg zostaje czerwony na całym obwodzie, tylko
 * jaśnieje i ciemnieje. To jest warunek, pod którym MG odebrał zamówienie:
 * gradient nie może zjeść znaczenia koloru.
 */
export function ringShades(tint: number): { shadow: number; base: number; light: number } {
  return {
    shadow: mixColor(tint, 0x000000, 0.45),
    base: tint,
    light: mixColor(tint, 0xffffff, 0.55),
  };
}

/** Na ile łuków dzieli się pas gradientu — dość, by nie widać było schodków. */
export const RING_GRADIENT_STEPS = 48;
/** Nacięcia na pasie, obracające się razem z gradientem. */
export const RING_NOTCHES = 6;

/**
 * Jasność pasa pod kątem `angle` (radiany, względem początku gradientu):
 * 0 — cień, 1 — pełne światło. Jedno światło na obwodzie, gładko gasnące
 * ku przeciwnej stronie, plus słabszy odblask naprzeciw — tak wygląda
 * światło na wypukłym metalu, a nie pasek „od do”.
 */
export function ringGradientAt(angle: number): number {
  const main = 0.5 + 0.5 * Math.cos(angle);
  const back = 0.5 + 0.5 * Math.cos(angle + Math.PI);
  return Math.max(main ** 2.2, 0.35 * back ** 3);
}

export type RingMood = 'calm' | 'hostile' | 'still';

/**
 * Tempo życia pierścienia.
 *
 * MG wybrał **subtelnie**: ruch widać, gdy się patrzy, ale mapa nie mruga.
 * Spokojne figury obracają światło raz na pół minuty; wroga dwa razy szybciej,
 * w drugą stronę, i oddycha poświatą z falą — „wrogowie mocniej”. Figura
 * martwa stoi (`still`): pierścień kręcący się wokół trupa czyta się jak żywy.
 */
export const RING_MOTION: Readonly<
  Record<RingMood, { spinPeriodMs: number; direction: 1 | -1; pulsePeriodMs: number }>
> = {
  calm: { spinPeriodMs: 30_000, direction: 1, pulsePeriodMs: 0 },
  hostile: { spinPeriodMs: 14_000, direction: -1, pulsePeriodMs: 2_200 },
  still: { spinPeriodMs: 0, direction: 1, pulsePeriodMs: 0 },
};

/** Fala wroga: co ile rozchodzi się od pierścienia i jak daleko (ułamek kratki). */
export const RING_WAVE_PERIOD_MS = 3_200;
export const RING_WAVE_REACH = 0.22;

/** Kąt obrotu gradientu w chwili `nowMs`; `seed` rozsynchronizowuje figury. */
export function ringSpinAngle(mood: RingMood, nowMs: number, seed: number): number {
  const motion = RING_MOTION[mood];
  const base = seed * Math.PI * 2;
  if (motion.spinPeriodMs === 0) return base;
  return base + motion.direction * ((nowMs / motion.spinPeriodMs) % 1) * Math.PI * 2;
}

/** Oddech poświaty: 0..1, stałe 0 dla figur bez tętna. */
export function ringPulse(mood: RingMood, nowMs: number, seed: number): number {
  const period = RING_MOTION[mood].pulsePeriodMs;
  if (period === 0) return 0;
  return 0.5 + 0.5 * Math.sin((nowMs / period + seed) * Math.PI * 2);
}

/** Stały ułamek 0..1 z identyfikatora figury — każda kręci się od innego miejsca. */
export function ringSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 0x1_0000_0000;
}

/** Kolory błysku jak w Foundry: rana czerwona, leczenie zielone. */
export const RING_FLASH_DAMAGE = 0xff3b30;
export const RING_FLASH_HEAL = 0x34c759;
export const RING_FLASH_MS = 750;

/**
 * Czy i jakim kolorem błysnąć po przerysowaniu figury.
 *
 * Pierwsze narysowanie nigdy nie błyska (`prev === null`) — wejście na scenę
 * zapaliłoby inaczej całą mapę naraz. Rana i leczenie wygrywają ze zmianą
 * postawy: „dostał” jest ważniejsze niż „zmienił stronę”.
 */
export function ringFlashColor(
  prev: { tint: number; hpRatio: number | null } | null,
  next: { tint: number; hpRatio: number | null },
): number | null {
  if (prev === null) return null;
  if (prev.hpRatio !== null && next.hpRatio !== null) {
    if (next.hpRatio < prev.hpRatio - 1e-6) return RING_FLASH_DAMAGE;
    if (next.hpRatio > prev.hpRatio + 1e-6) return RING_FLASH_HEAL;
  }
  if (prev.tint !== next.tint) return next.tint;
  return null;
}

/** Przebieg błysku: jasność (gaśnie z kwadratem) i rozdęcie pierścienia błysku. */
export function ringFlashFrame(elapsedMs: number): { alpha: number; scale: number } | null {
  if (elapsedMs < 0 || elapsedMs >= RING_FLASH_MS) return null;
  const p = elapsedMs / RING_FLASH_MS;
  return { alpha: (1 - p) ** 2, scale: 1 + 0.12 * p };
}
