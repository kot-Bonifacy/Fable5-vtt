import { useCallback, useEffect } from 'react';
import { type CombatView, conditionRegistry, ROLE_GM, type TokenView } from '@vtt/shared';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { activeTokenIdOf, useCombatStore } from '../../stores/combatStore.js';
import { usePortraitStore } from '../../stores/portraitStore.js';
import { dropLostOperated, myOperatedTokenIds, operatedEntries } from '../../net-operated.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { useChaseStore } from '../../stores/chaseStore.js';
import type { MapRendererRef } from './map-ref.js';

const NO_COMBAT_TOKENS: ReadonlySet<string> = new Set();

/**
 * Figury w fotelach nad środkiem swojego auta (zaległość z 04.11) — ich podpis
 * staje nad figurą, żeby nie wchodził na fotel obok albo rząd za nią.
 */
function seatCaptionsAbove(tokens: readonly TokenView[], gridSizePx: number): ReadonlySet<string> {
  const vehicles = useChaseStore.getState().vehicles;
  if (vehicles.length === 0) return EMPTY_IDS;
  const centreOf = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.y]));
  const above = new Set<string>();
  for (const token of tokens) {
    if (!token.vehicleSeat) continue;
    const carY = centreOf.get(token.vehicleSeat.sceneVehicleId);
    if (carY === undefined) continue;
    const half = (Math.max(1, token.size) * gridSizePx) / 2;
    if (token.y + half < carY - 1) above.add(token.id);
  }
  return above;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

/** Figury w kolejce inicjatywy, które dostają znaczek „⚔” — wyłącznie u MG (etap 50a). */
function combatTokenIdsFor(combat: CombatView | null, isGm: boolean): ReadonlySet<string> {
  if (!isGm || !combat) return NO_COMBAT_TOKENS;
  return new Set(combat.combatants.flatMap((c) => (c.tokenId ? [c.tokenId] : [])));
}

/** Figury z magazynu do renderera — jedna funkcja dla subskrypcji i dla zmiany sceny. */
export function usePushTokens(rendererRef: MapRendererRef): () => void {
  // The token layer bypasses React: the renderer diffs store snapshots
  // directly, so 20 Hz drag updates never re-render the component tree.
  return useCallback(() => {
    const tokenState = useTokenStore.getState();
    const current = useSceneStore.getState().effectiveScene;
    // Portret NPC (23.09) dochodzi do gracza, dopiero gdy coś go nosi — figura
    // z nieznanym plikiem dociąga pulę raz, po kadr.
    usePortraitStore.getState().notice(Object.values(tokenState.tokens).map((t) => t.imageUrl));
    const user = useAuthStore.getState().user;
    rendererRef.current?.setTokens(current ? Object.values(tokenState.tokens) : [], {
      gridSizePx: current?.grid.sizePx ?? 100,
      myUserId: user?.id ?? null,
      isGm: user?.role === ROLE_GM,
      statusIcons: new Map(tokenState.statuses.map((s) => [s.id, s.icon])),
      // What a sticker does to the figure comes from the same registry the
      // icon does (stage 27j) — the map never learns what „unconscious" means.
      conditions: conditionRegistry(tokenState.statuses),
      // Etap 70c: „Wyłączony” z Sieci szarzy figurę — rejestr mówi które.
      dimmedStatuses: new Set(
        tokenState.statuses.filter((status) => status.dims).map((status) => status.id),
      ),
      activeTokenId: activeTokenIdOf(useCombatStore.getState().combat),
      // Znaczek „⚔ W starciu” (etap 50a) — tylko u MG.
      combatTokenIds: combatTokenIdsFor(useCombatStore.getState().combat, user?.role === ROLE_GM),
      // Kadr portretu (12.09) jest cechą obrazka, więc jedzie tu jako
      // odwzorowanie adres → ujęcie, a nie polem figury: ten sam plik na dwóch
      // żetonach ma być ujęty tak samo.
      portraitCrops: usePortraitStore.getState().crops,
      captionAbove: seatCaptionsAbove(
        Object.values(tokenState.tokens),
        current?.grid.sizePx ?? 100,
      ),
      operatedTokenIds: myOperatedTokenIds(useNetRunStore.getState().runs),
    });
  }, []);
}

/** Figury i ich zaznaczenie grupowe; reguły ruchu są w `useWalkGround`. */
export function useMapTokens(
  rendererRef: MapRendererRef,
  ready: boolean,
  pushTokens: () => void,
): void {
  /**
   * Zaznaczenie grupowe do renderera (etap 35) — obwódki na mapie.
   *
   * Bez React state: obwódki rysuje Pixi, a lista zmienia się przy każdym
   * `Shift`+kliknięciu. Ta sama umowa, co przy żetonach kilkaset linijek wyżej.
   */
  useEffect(() => {
    if (!ready) return;
    const push = () => {
      const selection = useSelectionStore.getState();
      const renderer = rendererRef.current;
      renderer?.setGroupSelection(selection.groupIds);
      // Kotwicę grupy wybiera **store** (tylko on wie, co wyszło z `Shift`
      // +kliknięcia), więc mapa musi się do niej wyrównać — i musi to zrobić
      // drogą, która nie odsyła zmiany z powrotem, bo zwykły wybór figury
      // świadomie zeruje grupę.
      if (selection.groupIds.length > 0) renderer?.syncSteering(selection.tokenId);
    };
    push();
    return useSelectionStore.subscribe(push);
  }, [ready]);

  /**
   * Czy wolno teraz ciągnąć całą grupę naraz (rozstrzygnięcie MG z 05.09).
   *
   * Poza walką tak, w walce nie: budżet metrów z 14c jest per figura, a grupowy
   * chwyt byłby jedyną drogą, która go nie widzi. Bramka stoi u klienta, bo to
   * jest **gest**, a nie reguła — serwer i tak sądzi każdy `token:move` osobno,
   * więc żadna dziura w zasadach się tu nie otwiera.
   */
  useEffect(() => {
    if (!ready) return;
    const push = () =>
      rendererRef.current?.setGroupDragAllowed(useCombatStore.getState().combat === null);
    push();
    return useCombatStore.subscribe(push);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    pushTokens();
    const unsubTokens = useTokenStore.subscribe(pushTokens);
    const unsubScene = useSceneStore.subscribe(pushTokens);
    const unsubCombat = useCombatStore.subscribe(pushTokens);
    // MG przestawia kadr w oknie puli — figury mają zmienić ujęcie od razu,
    // a nie po przeładowaniu strony.
    const unsubPortraits = usePortraitStore.subscribe(pushTokens);
    // Podpisy figur w fotelach (04.11) zależą od położenia auta.
    const unsubChase = useChaseStore.subscribe(pushTokens);
    // Etap 70b: przejęte figury jadą z runem — nowa kontrola daje zaznaczanie,
    // utracona zdejmuje je i oddaje belkę netrunnerowi.
    let operatedBefore = myOperatedTokenIds(useNetRunStore.getState().runs);
    let runnerOf = new Map(
      operatedEntries(useNetRunStore.getState().runs).map((entry) => [
        entry.figure.tokenId,
        entry.run.tokenId,
      ]),
    );
    const unsubRuns = useNetRunStore.subscribe((state, previous) => {
      if (state.runs === previous.runs) return;
      const now = myOperatedTokenIds(state.runs);
      const lostRunner = runnerOf;
      dropLostOperated(
        operatedBefore,
        now,
        (tokenId) => lostRunner.get(tokenId) ?? null,
        (tokenId) => rendererRef.current?.setSelection(tokenId),
      );
      operatedBefore = now;
      runnerOf = new Map(
        operatedEntries(state.runs).map((entry) => [entry.figure.tokenId, entry.run.tokenId]),
      );
      pushTokens();
    });
    // Pula jest publiczna dla każdego zalogowanego, więc gracz czyta kadry tą
    // samą drogą co MG. Nieudane pobranie nie psuje mapy: bez wpisu figura
    // dostaje kadr domyślny.
    void usePortraitStore.getState().load();
    return () => {
      unsubTokens();
      unsubScene();
      unsubCombat();
      unsubPortraits();
      unsubChase();
      unsubRuns();
    };
  }, [ready, pushTokens]);
}
