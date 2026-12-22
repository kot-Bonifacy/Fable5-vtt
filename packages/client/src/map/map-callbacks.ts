import type {
  DrawingShape,
  FogShape,
  SceneObjectRef,
  SceneObjectShape,
  ScenePoint,
  SceneVehicleView,
  TokenView,
} from '@vtt/shared';
import type { BackgroundLoad } from './background-load.js';
import type { SelectionChange } from './selection-change.js';

/** Zgłoszenia mapy do `MapArea` i pytania, na które odpowiada system gry. */
export abstract class MapCallbacks {
  /** Reports background loading (preview, bytes so far); null once it is over. */
  onBackgroundLoad: ((load: BackgroundLoad | null) => void) | null = null;
  /** Streams drag positions; `final` marks the drop (authoritative snap). */
  onTokenMove:
    | ((
        tokenId: string,
        x: number,
        y: number,
        final: boolean,
        path?: ScenePoint[],
        extra?: boolean,
        /** Lądowanie przeciągnięcia ręką, nie marszu (05.11.2026). */
        dragged?: boolean,
      ) => void)
    | null = null;
  /** Right-click on a token; coordinates are browser client px (for the menu). */
  onTokenMenu: ((tokenId: string, clientX: number, clientY: number) => void) | null = null;
  /**
   * Plain click on the map (world px) — used by token placement mode. Returns
   * whether the click was consumed: from stage 16e the same click may mean
   * „walk here", and exactly one of the two has to win it.
   */
  onMapClick: ((x: number, y: number) => boolean) | null = null;
  /**
   * Prawy klik w mapę poza figurą (world px i client px) — przed odznaczeniem.
   * Zwraca, czy klik zużyto (04.11.2026: prawy klik w auto pościgu = jego menu).
   */
  onMapContextMenu: ((x: number, y: number, clientX: number, clientY: number) => boolean) | null =
    null;
  /** MG puścił przeciągnięte auto (etap 65b) — środek bryły po przycięciu do pasa. */
  onVehicleMove: ((sceneVehicleId: string, x: number, y: number) => void) | null = null;
  /** MG puścił krawędź pasa jezdni (kreator pościgu, 03.11) — nowy pas w kratkach. */
  onRoadBandChange: ((road: { from: number; to: number }) => void) | null = null;
  /**
   * Czy gracz może ciągnąć to auto (65c): `false` — nie, `null` — bez limitu
   * (poza walką), liczba — budżet tury kierowcy w pikselach sceny. MG ciągnie
   * każde auto bez pytania.
   */
  vehicleDragRule: ((vehicle: SceneVehicleView) => number | null | false) | null = null;
  /** The steered token changed (stage 16e); null means nothing is selected. */
  onSelectionChange: ((tokenId: string | null, reason: SelectionChange) => void) | null = null;
  /**
   * Klik w figurę, której ten widz nie prowadzi (31.08) — pasek ma ją opisać,
   * nikt nie bierze jej do ręki. Osobny callback, nie `onSelectionChange`
   * z nowym powodem, bo tamten mówi o **sterowaniu**, a to jest jego brak.
   */
  onTokenPreview: ((tokenId: string) => void) | null = null;
  /**
   * Ramka zamknięta na pustym tle (etap 35) — lista figur, które w niej stanęły.
   *
   * Renderer podaje **wyłącznie te, którymi ten widz może sterować**: ma pod
   * ręką `movableTokens`, a wołający nie. Stąd „gracz z ramką na całą mapę
   * dostaje pod kontrolę wyłącznie swoje figury" jest zdaniem o tej jednej
   * linijce filtra, a nie o sześciu sprawdzeniach rozsypanych po operacjach.
   */
  onGroupSelect: ((tokenIds: string[]) => void) | null = null;
  /** `Shift`+klik w figurę: dołóż ją do zaznaczenia albo odejmij (etap 35). */
  onGroupToggle: ((tokenId: string) => void) | null = null;
  /**
   * Ping w to miejsce (etap 35). `pull` znaczy „i przyciągnij tam widok" —
   * renderer o uprawnieniach nie wie nic, przekazuje sam gest.
   */
  onPing: ((x: number, y: number, pull: boolean) => void) | null = null;
  /** Alt+przeciągnięcie figury: postaw jej kopię tam, gdzie ją upuszczono. */
  onTokenDuplicate: ((tokenId: string, x: number, y: number) => void) | null = null;
  /**
   * Zdanie o marszu do kanału komunikatów (etap 55; do 55 notka na czacie):
   * odmowa bez `tone`, „kliknij jeszcze raz”, postój i przerwanie z `warn`,
   * `null` — figura ruszyła albo cel odwołany, więc zdanie już nie obowiązuje.
   */
  onWalkNote: ((text: string | null, tone?: 'warn', fades?: boolean) => void) | null = null;
  /**
   * Zgoda serwera na trasę marszu gracza (etap 52, `token:walk`) — `null`, gdy
   * wolno iść, albo zdanie odmowy. Pytana przed pierwszym krokiem, bo klatek
   * marszu bez zatwierdzonej trasy serwer gracza nie przyjmuje. MG nie pyta.
   */
  onWalkApprove:
    ((tokenId: string, route: ScenePoint[], extra: boolean) => Promise<string | null>) | null =
    null;
  /**
   * Okienko strefy (etap 70d): klik w zauważoną strefę (`route` null — przed
   * odmową i planem) albo trasa przez nią do punktu za nią (`route` — położenia
   * figury od startu). `true` — `MapArea` otworzyło pytanie i marszu nie ma;
   * „Wejdź mimo to” wraca przez `walkToWaived`. Mapa nie wie, co to strefa.
   */
  onWalkZoneAsk:
    | ((ask: {
        tokenId: string;
        goal: ScenePoint;
        route: readonly ScenePoint[] | null;
        screen: ScenePoint | null;
      }) => boolean)
    | null = null;
  /**
   * Czy przez tę figurę nie da się przejść (etap 52) — rozstrzyga system gry
   * (leżącego bez przytomności się przekracza). Bez niego: każda figura spoza
   * drużyny. Na zajętym polu nie staje się nigdy. Ustawia `MapArea`.
   */
  figureBlocksPassage: ((token: TokenView) => boolean) | null = null;
  /**
   * Czy figura to zwierzę (pies gracza, etap 83) — takie nie podchodzi samo
   * do klamki (20.12.2026). Rozstrzyga karta, więc ustawia `MapArea`.
   */
  isAnimalToken: ((token: TokenView) => boolean) | null = null;
  /**
   * A march began (token id) or ended (null) — the caller watches for
   * interruptions. `previewed`: the march set off from a drawn route (etap 54:
   * only in the figure's turn), which is what teaches the footprint legend.
   */
  onWalkStateChange: ((tokenId: string | null, previewed?: boolean) => void) | null = null;
  /**
   * Podgląd trasy pod kursorem pojawił się albo zniknął (#69, T8b) — figura,
   * której to trasa, albo null. Ślady stóp nie mają podpisu (decyzja MG
   * z 23.08), więc legendę dla nowego gracza pokazuje mapa nad płótnem.
   */
  onWalkPreview: ((tokenId: string | null) => void) | null = null;
  /** „Turn this figure by hand" (stage 27j) — the knob on the selection ring. */
  onTokenFacing: ((tokenId: string, facing: number) => void) | null = null;
  /** Double-click on a token — opens its character sheet (stage 08). */
  onTokenActivate: ((tokenId: string) => void) | null = null;
  /**
   * Click on a token while the crosshair is armed (stage 16).
   *
   * Niesie też pozycję kliknięcia — od 31.08 zaraz po wskazaniu celu wyskakuje
   * przy kursorze wybór Celowania, a renderer jest jedynym, kto wie, gdzie ten
   * kursor był (ta sama umowa, co przy `onTokenMenu`).
   */
  onTokenTarget: ((tokenId: string, clientX: number, clientY: number) => void) | null = null;
  /**
   * Klik celownika w stos figur (03.11, zlecenie MG): pod kursorem stoi więcej
   * niż jeden cel, więc zamiast strzelać w figurę z wierzchu mapa pyta, w którą.
   * `tokenIds` idą od klikniętej (wierzch stosu); bez tego wywołania — albo bez
   * słuchacza — klik idzie do `onTokenTarget` jak dawniej.
   */
  onTokenTargetChoice: ((tokenIds: string[], clientX: number, clientY: number) => void) | null =
    null;
  /**
   * Grot figury poszedł za celownikiem albo wrócił (03.10) — `facing: null`
   * znaczy „już nie celuje”. Woła się przy każdej zmianie, a dławi nadawca
   * (`reportTokenAim`), bo to on wie, kiedy ostatnio coś poszło do stołu.
   */
  onAimFacing: ((tokenId: string, facing: number | null) => void) | null = null;
  /** The local ruler changed; null means the measurement ended. */
  onRulerChange: ((points: ScenePoint[] | null) => void) | null = null;
  /** A fog stroke/rectangle is being drawn (preview); null ends the gesture. */
  onFogPreview: ((shape: FogShape | null) => void) | null = null;
  /** The GM finished a fog gesture — send it to the server. */
  onFogPaint: ((shape: FogShape) => void) | null = null;
  /** Click on the map with the note tool armed (world px). */
  onNotePlace: ((x: number, y: number) => void) | null = null;
  /** Click on an existing GM note pin. */
  onNoteActivate: ((noteId: string) => void) | null = null;
  /** Klik w mapę z uzbrojonym narzędziem miejsca startu (world px, 11.09). */
  onSpawnPlace: ((x: number, y: number) => void) | null = null;
  /** A drawing gesture finished — send it to the server (stage 17b). */
  onDrawingCreate: ((shape: DrawingShape) => void) | null = null;
  /** Click with the text tool armed: the caller asks for the words (world px). */
  onDrawingTextPlace: ((x: number, y: number) => void) | null = null;
  /** A wall chain was closed — send its points to the server (stage 18a). */
  onWallChain: ((points: ScenePoint[]) => void) | null = null;
  /** Click on a door or window glyph — open or close it. */
  onOpeningToggle: ((wallId: number) => void) | null = null;
  /** Click with the light tool armed: place a lamp, or retune the one here. */
  onLightPlace: ((x: number, y: number) => void) | null = null;
  onAccessPointPlace: ((x: number, y: number) => void) | null = null;
  /** Clicking a socket with no tool armed: the GM edits it, a player jacks in. */
  onAccessPointOpen: ((id: number) => void) | null = null;
  /** Click on a lamp marker with no tool armed — switch it on or off. */
  onLightToggle: ((lightId: number) => void) | null = null;
  /** A cover rectangle was dragged out (stage 16c) — world pixels. */
  onCoverRect: ((rect: { x: number; y: number; width: number; height: number }) => void) | null =
    null;
  /**
   * Click on a cover with no tool armed (stage 16c) — „ostrzelaj samochód".
   *
   * Returns whether the click was consumed, exactly like `onMapClick`: with no
   * weapon in hand a car is scenery and the click has to fall through to the
   * walk planner underneath.
   */
  onCoverClick: ((coverId: number) => boolean) | null = null;
  /** A defended-zone rectangle was dragged out (stage 26f) — world pixels. */
  onZoneRect: ((rect: { x: number; y: number; width: number; height: number }) => void) | null =
    null;
  /**
   * Zaznaczono obiekt scenerii na uzbrojonej warstwie (etap 27k). Renderer
   * maluje obrys sam; wywołanie jest po to, żeby store i pasek narzędzi
   * wiedziały, co `Delete` skasuje.
   */
  onSceneSelect: ((ref: SceneObjectRef | null) => void) | null = null;
  /** Dwuklik w obiekt: otwórz jego kartę tam, gdzie taka istnieje. */
  onSceneActivate: ((ref: SceneObjectRef) => void) | null = null;
  /** Obiekt pod kursorem — służy wyłącznie podpowiedzi pod paskiem narzędzi. */
  onSceneHover: ((ref: SceneObjectRef | null) => void) | null = null;
  /**
   * Uchwyt puszczony (etap 27l): obiekt ma stanąć tam, gdzie pokazuje kształt.
   *
   * Renderer nie wysyła niczego sam — to samo rozdzielenie, które ma reszta
   * gestów mapy: renderer wie, gdzie jest kursor, a wywołujący wie, którym
   * zdarzeniem się to zapisuje.
   */
  onSceneTransform: ((ref: SceneObjectRef, shape: SceneObjectShape) => void) | null = null;
}
