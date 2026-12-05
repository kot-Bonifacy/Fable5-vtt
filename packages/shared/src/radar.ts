/**
 * Radar figury (etap 79h1, G10 — Radar/Sonar; decyzje MG z 05.12) — czysta
 * logika rdzenia, bez systemu RPG: zasięg przychodzi z zewnątrz (most
 * `realtime/radar.ts` czyta go z chromu karty).
 *
 * Radar daje sygnał z kierunkiem, gdy w zasięgu **pojawi się nowy ruch** —
 * nie pozycję, nie nazwę. W VTT to figura, której widz nie widzi, w zasięgu
 * i bez ściany ani osłony po drodze, która właśnie się ruszyła. Raz zgłoszona
 * („kontakt”) nie pika przy każdym kroku; pika znowu dopiero, gdy wyszła
 * z zasięgu, zza ściany albo była widoczna — i wróciła (decyzja MG z 05.12:
 * „nowy kontakt”).
 */

/** Jak długo strzałka stoi na mapie, w ms. */
export const RADAR_PING_MS = 5000;

/** Pik radaru dla jednego widza: figura z radarem i kierunek ruchu. */
export interface RadarPingBroadcast {
  sceneId: string;
  /** Figura, przy której rysuje się strzałkę (posiadacz radaru). */
  tokenId: string;
  /** Kąt na mapie w stopniach: 0 — w prawo (wschód), 90 — w dół (południe). */
  angleDeg: number;
  /** „północny wschód” — to samo zdanie, co w wierszu czatu. */
  direction: string;
}

const COMPASS = [
  'wschód',
  'południowy wschód',
  'południe',
  'południowy zachód',
  'zachód',
  'północny zachód',
  'północ',
  'północny wschód',
] as const;

/** Kąt od `from` do `to` w stopniach mapy (y rośnie w dół), 0–360. */
export function radarAngleDeg(
  from: { x: number; y: number },
  to: { x: number; y: number },
): number {
  const deg = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return Math.round(((deg % 360) + 360) % 360);
}

/** Róża ośmiu kierunków; góra mapy to północ. */
export function radarCompass(angleDeg: number): string {
  const sector = Math.round((((angleDeg % 360) + 360) % 360) / 45) % 8;
  return COMPASS[sector]!;
}

/** Jedna figura oczami radaru w jednym przebiegu. */
export interface RadarCandidate {
  id: string;
  /** W zasięgu, bez ściany po drodze i niewidziana przez widza. */
  contact: boolean;
  /** Ruszyła się od poprzedniego przebiegu. */
  moved: boolean;
}

/**
 * Przebieg radaru: które figury pikają teraz i jaki zestaw kontaktów zostaje
 * na następny raz. Kontakt bez ruchu nie pika i nie wchodzi do zestawu — pika,
 * kiedy się ruszy.
 */
export function radarStep(
  previous: ReadonlySet<string>,
  candidates: readonly RadarCandidate[],
): { pings: string[]; next: Set<string> } {
  const pings: string[] = [];
  const next = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate.contact) continue;
    if (previous.has(candidate.id)) {
      next.add(candidate.id);
      continue;
    }
    if (!candidate.moved) continue;
    pings.push(candidate.id);
    next.add(candidate.id);
  }
  return { pings, next };
}
