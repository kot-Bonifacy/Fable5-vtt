import { CPRED_MELEE_REACH_M, type Rect } from '@vtt/shared';

/**
 * „Podejdź sam” z menu, okien i karty (20.12.2026, zaległość; decyzje MG) —
 * most do renderera mapy, jak `map-drop.ts`. Pozycja menu („📦 Otwórz…”,
 * „🤝 Wymiana…”, „🩺 Leczenie…”, „🛠 Rozbrój”, „Podaj”, pacjent
 * Ustabilizowania) jest czynna także z daleka: postać sama podchodzi na
 * wyciągnięcie ręki i dopiero wtedy robi to, po co szła. Szczegóły, kto idzie
 * i co w turze walki: `MapRenderer.approachThen`.
 *
 * Zasięg ręki to `CPRED_MELEE_REACH_M` — ta sama liczba, którą mierzy serwer
 * (`OUT_OF_REACH`, `CLINIC_OUT_OF_REACH`, …). Rdzeń mapy jej nie zna, więc
 * podaje ją ten most.
 */
export interface MapApproacher {
  approachThen(
    target: { tokenId: string } | { rect: Rect },
    reachM: number,
    run: (characterId: string | undefined) => void,
    walkerTokenId?: string,
  ): void;
}

let approacher: MapApproacher | null = null;

/** `MapArea` po zbudowaniu renderera i `null` przy jego zdjęciu. */
export function setMapApproacher(next: MapApproacher | null): void {
  approacher = next;
}

/**
 * Podejdź do figury albo strefy i zrób `run`. Bez mapy (ekran „Między
 * sesjami”) — `run` od razu, a zasięg rozstrzyga serwer jak dotąd. `run`
 * dostaje kartę figury, która sięga (zaznaczonej albo idącej), albo
 * `undefined`, gdy wybór karty zostaje po staremu.
 */
export function approachThen(
  target: { tokenId: string } | { rect: Rect },
  run: (characterId: string | undefined) => void,
  walkerTokenId?: string,
): void {
  if (!approacher) {
    run(undefined);
    return;
  }
  approacher.approachThen(target, CPRED_MELEE_REACH_M, run, walkerTokenId);
}
