import { useCallback, useEffect, useRef, useState } from 'react';
import { ROLE_GM, type SceneView, tokenCentre } from '@vtt/shared';
import { partyStart } from '../../map/camera.js';
import { loadWelcomeScene } from '../../map/welcome-map.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useDeviceTurnPreview } from '../../net-operated.js';
import { peopleFirst } from '../../creature-cards.js';
import { pushTokens } from './useMapTokens.js';
import type { MapHandle } from './map-ref.js';

/**
 * Ile czasu po wejściu na scenę kadr wolno jeszcze przesunąć na figurę gracza,
 * która przyjechała chwilę po samej scenie (`frameStart`). Dwie i pół sekundy
 * to z zapasem jedna wymiana `state:request` → `state:sync` przez internet;
 * po tym czasie widok należy do gracza i nikt mu go nie rusza.
 */
const CAMERA_REANCHOR_MS = 2500;

/**
 * Oglądana scena w rendererze: tło powitalne, kadr startowy, siatka, pas jezdni
 * i obrót przejętej kamery. Zwraca scenę powitalną (trzy stany, niżej).
 */
export function useSceneView(
  map: MapHandle,
  scene: SceneView | null,
  isGm: boolean,
): SceneView | null | undefined {
  /**
   * Mapa powitalna gracza w trzech stanach: `undefined` — sonda jeszcze
   * w drodze, `null` — pliku nie ma, scena — jest co postawić. Trzy, a nie dwa,
   * bo inaczej przez czas wczytywania obrazu mrugałby komunikat „Brak aktywnej
   * sceny", czyli dokładnie to, co ta mapa ma z ekranu zdjąć.
   */
  const [welcome, setWelcome] = useState<SceneView | null | undefined>(undefined);

  // Mapa powitalna gracza (11.09): gdy MG nie aktywował niczego, gracz dostaje
  // zwykłą mapę zamiast czarnego pola z komunikatem. Sonda rusza dopiero, gdy
  // naprawdę nie ma czego pokazać — MG nie pyta o nią nigdy, bo swoją pustkę ma
  // widzieć. Wynik siedzi w `welcome` i **nie wchodzi do `sceneStore`**:
  // wszystko poza rendererem ma dalej wiedzieć, że sceny nie ma.
  useEffect(() => {
    if (isGm || scene) return;
    let cancelled = false;
    void loadWelcomeScene().then((backdrop) => {
      if (!cancelled) setWelcome(backdrop);
    });
    return () => {
      cancelled = true;
    };
  }, [isGm, scene]);

  /** Co widzi renderer: scena serwera, a pod jej nieobecność tło powitalne. */
  const displayScene = scene ?? (isGm ? null : (welcome ?? null));

  /**
   * Kadr startowy gracza (11.09): przybliżenie na osiem kratek wokół **jego**
   * figury, a gdy jej tu nie ma — wokół miejsca startu wyznaczonego przez MG
   * albo środka dolnej krawędzi mapy.
   *
   * Ref, a nie stan, bo to jest pamięć „tę scenę już kadrowałem": efekt niżej
   * rusza też przy każdej edycji sceny przez MG (zmiana kratki, nazwy, tła),
   * a kamera odrzucona wtedy do punktu startu byłaby dla gracza wyrwaniem
   * widoku z ręki w środku walki.
   */
  const framedRef = useRef<{ sceneId: string; onOwnToken: boolean; at: number } | null>(null);

  const frameStart = useCallback((displayed: SceneView | null) => {
    const renderer = map.ref.current;
    if (!renderer || !displayed) return;
    const user = useAuthStore.getState().user;
    // MG zostaje z `fitScene`: on ogląda całą mapę, bo ma nią zarządzać.
    if (!user || user.role === ROLE_GM) return;
    // Etap 83c2: kadr staje na postaci, nie na jej psie.
    const mine = peopleFirst(
      Object.values(useTokenStore.getState().tokens).filter(
        (token) => token.sceneId === displayed.id && token.ownerId === user.id,
      ),
    )[0];
    const framed = framedRef.current;
    if (framed?.sceneId === displayed.id) {
      // Już kadrowana. Wolno poprawić kadr **raz**: po `scene:activate` figury
      // przyjeżdżają osobnym `state:sync` chwilę po samej scenie, więc pierwszy
      // kadr może trafić na „nie masz tu figury". Po paru sekundach widok
      // należy już do gracza i nikt mu go nie przesuwa.
      if (framed.onOwnToken || !mine) return;
      // Pierwsza własna figura przychodzi też dużo później — nowy gracz dostaje
      // ją dopiero po „Przyjmij do gry” (#70, T8b). Wtedy kadr idzie na nią,
      // chyba że gracz ma ją już dobrze w widoku: niczego mu nie zabieramy,
      // bo do tej pory nie miał na mapie nic swojego.
      if (
        Date.now() - framed.at > CAMERA_REANCHOR_MS &&
        renderer.showsWell(tokenCentre(mine, displayed))
      ) {
        framedRef.current = { ...framed, onOwnToken: true };
        return;
      }
    }
    renderer.frameAround(
      mine ? tokenCentre(mine, displayed) : partyStart(displayed, displayed.spawn),
    );
    framedRef.current = { sceneId: displayed.id, onOwnToken: mine !== undefined, at: Date.now() };
  }, []);

  // Kontrastowa siatka przy otwartym edytorze sceny (12.09) — stan tej karty,
  // włączany przez `SceneEditor`; renderer przerysowuje tylko siatkę.
  const gridContrast = useSceneStore((s) => s.gridContrast);
  useEffect(() => {
    if (!map.ready) return;
    map.ref.current?.setGridContrast(gridContrast);
  }, [map.ready, gridContrast]);

  // Prośba o kadr całej sceny (kreator pościgu) — z marginesem na jego okno.
  const frameRequest = useSceneStore((s) => s.frameRequest);
  useEffect(() => {
    if (!map.ready || !frameRequest) return;
    map.ref.current?.frameScene(frameRequest.inset, frameRequest.refit);
  }, [map.ready, frameRequest]);

  // Obrót przejętej kamery przytrzymanym przyciskiem belki (10.12): grot
  // kręci się co klatkę, zanim serwer potwierdzi krok.
  useEffect(() => {
    if (!map.ready) return;
    return useDeviceTurnPreview.subscribe((state, previous) => {
      const renderer = map.ref.current;
      if (!renderer) return;
      if (previous.tokenId && previous.tokenId !== state.tokenId) {
        renderer.holdTokenFacing(previous.tokenId, null);
      }
      if (state.tokenId) renderer.holdTokenFacing(state.tokenId, state.facing);
    });
  }, [map.ready]);

  // Uchwyty pasa jezdni (kreator pościgu, 03.11) — włącza je zakładka „Pościg”
  // albo krok „Droga” kreatora.
  const chaseBandEdit = useSceneStore((s) => s.chaseBandEdit);
  useEffect(() => {
    if (!map.ready) return;
    map.ref.current?.setChaseBandEdit(chaseBandEdit);
  }, [map.ready, chaseBandEdit]);

  useEffect(() => {
    if (!map.ready) return;
    const renderer = map.ref.current;
    renderer?.setScene(displayScene);
    // Kamera gracza nie wyjeżdża poza mapę (decyzja MG, 11.09); MG zostaje
    // z marginesem, bo ścianę na krawędzi rysuje się, mając dokąd wyjechać.
    renderer?.setCameraLocked(!isGm);
    // Chorągiewkę miejsca startu widzi wyłącznie MG — gracz ma z niej tylko
    // kadr, w którym się budzi.
    renderer?.setSpawn(isGm ? (displayScene?.spawn ?? null) : null);
    // A scene change wipes the token layer, and the store subscription below
    // may have already delivered this scene's tokens (state:sync fills the
    // stores before React runs this effect) — re-push, or the map stays empty
    // until the next token event.
    if (renderer) pushTokens(renderer);
    frameStart(displayScene);
    // Figury bywają o krok za sceną (patrz `frameStart`), więc kadr dostaje
    // jeszcze jedną szansę, gdy przyjadą.
    return useTokenStore.subscribe(() => frameStart(displayScene));
  }, [map.ready, displayScene, isGm, frameStart]);

  return welcome;
}
