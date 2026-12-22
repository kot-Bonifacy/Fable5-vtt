# Umowy kodu (gdzie dopisuje się nową rzecz)

Wyprowadzone z „Od czego zacząć" w `POSTEP.md` 22.08.2026, pocięte na obszary 10.09.2026.
Czytaj sekcję swojego obszaru, **zanim** dołożysz w nim cokolwiek — każdy wpis powstał po tym,
jak ktoś dołożył coś w złym miejscu. Umowa złamana znaczy zwykle błąd, który już raz kosztował
sesję.

Sekcje w tym pliku i w `pulapki-dev.md` **nazywają się tak samo** i są w tej samej kolejności,
więc `grep -n '^## <obszar>' docs/etapy/umowy-kodu.md docs/etapy/pulapki-dev.md` pokazuje obie
naraz. Wskaźnik „który obszar do czego" stoi w `POSTEP.md`.

Każda sekcja zaczyna się **indeksem** (jeden wiersz = jedna umowa), pod nim leżą pełne wersje
w tej samej kolejności co dotąd. Nową umowę dopisz do sekcji jej obszaru: wiersz na górę
indeksu i pełny wpis pod spodem.

## mapa — Figury, narzędzia i obiekty sceny

- **`MapArea` składa mapę z haków `components/map-area/`, a pasek narzędzi ma plik na narzędzie w `components/map-tools/` (22.12, etap 92g)** — **stan z magazynu do renderera** podaje wyłącznie `useStorePush(map, push, [magazyny], redo?)`: zapisuje raz, gdy mapa wstanie, i po każdej zmianie źródła, z pominięciem Reacta; `only(magazyn, wybór)` zawęża do jednego pola. `push` to zwykła funkcja modułu (`pushWalls`, `pushLights`, `pushTokens`…), a na liście źródeł stoi **każdy** magazyn, który czyta — brak jednego nie psuje niczego od razu, tylko spóźnia rysunek (#100: blask lamp nie słuchał ścian). Nowa warstwa sceny: wiersz w `useSceneLayers.ts`; `redo = scene` dostaje warstwa, którą `setScene` czyści. **Kolejność haków w `MapArea` jest kolejnością efektów** — nic, co zapełnia warstwy, nie staje przed `useSceneView`. Wywołania zwrotne mapy podpinają `wire-figures`, `wire-walk`, `wire-chase`, `wire-scene-tools` i `wire-scene-objects` (raz, w `useMapRenderer`), kolejność znaczeń gołego kliknięcia trzyma `clickOnMap`, klawisze — `useMapKeys.ts` (kroki `press…Key` i drabina `stepBack`). **Pasek:** guzik ze stanem to `ToolToggle`, bez stanu `ToolAction` (`map-tools/ToolButton.tsx`); nowe narzędzie = guzik w `GmTools` (albo w `MapTools`, gdy ma je i gracz), plik `…Options.tsx`, wiersz w `MapTools` i zdanie w `LayerHint`. Testy czytające te źródła jako tekst biorą cały katalog przez `componentSource('MapArea' | 'MapTools')`.
- **Gest mapy to klasa z własnym stanem w `client/src/map/`, a `MapRenderer` jest tylko fasadą dla `MapArea` (22.12, etap 92f)** — wspólny stan (scena, widz, figury, warstwy) i wszystkie gesty trzyma `MapBoard` (`map-board.ts`); gest dostaje go w konstruktorze i pyta sąsiadów przez `this.map.<gest>`, a `MapArea` woła przez `this.map.events` (`map-callbacks.ts`). Kto czego pilnuje: `MapPointer` — kolejność pierwszeństwa gestów i „ten klik już zużyty”; `map-tools.ts` — uzbrojone narzędzie i kursor; `SketchGesture` — mgła, rysunek, osłona, strefa, łańcuch ścian; `ScenePickGesture` — zaznaczanie i uchwyty obiektów sceny; `RulerGesture`; `TokenSelection` — figura prowadzona, grupa, ramka; `TokenDragGesture` — klik, przeciąganie i kopia figury; `FacingGesture` — grot i obwódka; `AimGesture` — celownik i trwałe cele; `AreaGesture` — wybuch i Skok; `ChaseGrabGesture`; marsz: `WalkPlanner` (trasa i budżet) → `WalkPreview` (podgląd, cel, zasięg) → `WalkOrder` (klik, klamka, „podejdź sam”) → `MarchGesture` (marsz i ślad), odciski w `FootprintTrail`; poza gestami `MapCamera`, `PingLayer`, `FigureFx` (zegary figur). **Nowy gest:** klasa z `begin` / `move` / `release` (dwie ostatnie mówią `false`, gdy nic nie trwa), pole w `MapBoard`, wiersz w `MapPointer.onDown` / `onMove` / `onRelease` w miejscu, które oddaje jego pierwszeństwo; nowe narzędzie dodatkowo w getterach `toolSpentThisClick` albo `mapToolArmed` (pilnuje `map-click.test.ts`). Panoramę wstrzymuje `pausePan`, a **każde** wyjście z gestu oddaje ją `resumePan`. Stan, który nie może przeżyć figury albo sceny, sprząta `forget` i `clear` gestu, wołane z `setTokens` i `clearTokens`. Gesty importują `MapBoard` wyłącznie przez `import type` — inaczej powstaje cykl (`code-shape.test.ts`). Test czytający źródło gestu bierze je przez `mapSource('NazwaPliku')` (`map/source-text.ts`).
- **To, co mapa rysuje, mieszka w klasie warstwy `client/src/map/<Nazwa>Layer.ts`, a mapa tylko ją stawia i karmi (22.12, etap 92e)** — `BackgroundLayer`, `GridLayer`, `DrawingLayer` (stół i warstwa MG), `CoverLayer`, `SmokeLayer`, `ZoneLayer`, `RangeLayer`, `NetPointLayer` (także znaki Skanera nad zasłoną), `GlowLayer`, `FogLayer`, `VisionLayer`, `WallLayer` (z klamkami), `LightMarkerLayer`, `NoteLayer` (z chorągiewką startu), obok starszych `ChaseLayer`, `ThermalLayer`, `RadarLayer`. **Nowa warstwa:** klasa z polem `layer`, metodami `set` i `draw`; scenę, rolę widza i zbliżenie czyta z `LayerView` (`layer-view.ts`), a uchwyt klikany na mapie pyta `HandleClicks.armed()`, czy klik nie należy do narzędzia; rysunek, który w uchwycie jest tylko miarką albo podpisem, dostaje `eventMode = 'none'` (#99). Dochodzą cztery miejsca: pole w `MapBoard`, `addChild` w `MapBoard.mount` (tam jest kolejność warstw i lista `eventMode = 'none'`), krótki setter w `MapRenderer` z `if (this.map.destroyed) return` i — gdy warstwa ma podpis albo kreskę w rozmiarze ekranowym — wywołanie w `MapBoard.refreshOverlays` (bez niego podpis rośnie z mapą, #97). Lista obiektów zostaje w warstwie (`this.wallLayer.walls`, `this.coverLayer.covers`), bo czyta ją też zaznaczanie. **Zasłona na całą scenę** to `VeilSheet`, a pociągnięcia pędzla `ShapePasses` (`veil-sheet.ts`); podpis obiektu — `mapLabel`; sprzątanie uchwytów — `dropMissing`. Stan gestów (prostokąt pod palcem, łańcuch ścian) trzyma `SketchGesture` i podaje warstwie funkcją. Czy mapa rysuje to samo, mówi `40-odpornosc/t92-drzewo-mapy` (pułapki `testy`).
- **„Podejdź sam” poza klamką: pozycja menu czynna z daleka, marsz zaznaczonej postaci, akcja po zatwierdzonym lądowaniu (20.12, zaległość; decyzje MG)** — wejście: `approachThen(target, run, walkerTokenId?)` z `map/map-approach.ts` (most jak `map-drop.ts`, `MapArea` ustawia `setMapApproacher(renderer)`; bez mapy `run` od razu). Most podaje zasięg `CPRED_MELEE_REACH_M`, bo rdzeń mapy go nie zna. Robota w `WalkOrder.approachThen`: MG → `run()` od razu; `walkerTokenId` podany (karta z dawką — figura tej karty, pasek medyka — figura z belki) → idzie ta figura; bez niego **tylko zaznaczona postać gracza**, a bez zaznaczenia `run()` tylko wtedy, gdy którakolwiek jego figura (zwierzęta poza) już sięga, inaczej notka `OPENING_PICK_NOTE`; zaznaczone zwierzę → `APPROACH_ANIMAL_NOTE`. Zasięg i pola docelowe to czysta geometria `map/approach.ts` (`reachesTarget`, `approachCandidates`): figura ↔ figura miarą serwera `metresForRules(reachMetresBetweenTokens(…))`, figura ↔ strefa — środek od prostokąta (`zone:disarm`); kandydaci leżą na siatce idącej figury, nigdy na celu, a `approachGoal` liczy trasę `planWalkRoute` do najbliższych `APPROACH_CANDIDATES_TRIED` (8) i bierze najkrótszą pełną (żadna pełna — najbliższy, marsz pójdzie, dokąd zdoła). „Już sięga” mierzy się z `node.token` (pozycja serwera — rysunek figury przestawionej przez MG bywa w drodze), meta marszu z `node.x/y` (stan dostanie lądowanie dopiero z ackiem). `run` dostaje id karty sięgającej figury — „Wymiana” podaje go `openExchangeAtToken(…, anchorCharacterId)`, Cyborgizacje — `focus.characterId`. Podpięte: menu gracza w `TokenContextMenu` (`📦 Otwórz…`, `🤝 Wymiana…`, `🩺 Leczenie…`, `🦾 Cyborgizacje…`, `🔧 Naprawa…`), `🛠 Rozbrój` w `ZoneAskMenu` (z daleka do krawędzi strefy, nie w nią), `Podaj`/`Siłą` w `DosesSection` karty, lista Ustabilizowania (`StabilizePicker`, `StabilizeNearbyPicker`: dalszy pacjent tej sceny tylko z **widocznymi** ranami, `· podejdzie`, nie w pościgu). W walce to zwykły marsz (decyzja MG „jak przy drzwiach”): bursztyn i szary chcą drugiego wyboru tej samej pozycji, ruch kosztuje, a akcja po dojściu kosztuje to co dotąd (sklep, lekarz, Medyk, warsztat i tak odmawiają w walce). Podwójny klik w handlarza / ciało / pojemnik **nie** podchodzi (`openExchangeAtToken(…, 'activate')` bez zmian). Serwer bez zmian. Duże figury sięgają od krawędzi (`reachMetresBetweenTokens` w `shared/measure.ts`, decyzja MG z 20.12) — ta sama miara u serwera, w oknach i w `approach.ts`. Nowa rzecz „na wyciągnięcie ręki” = `approachThen` przy jej wejściu, nie własny marsz.
- **Klik w klamkę z daleka: postać sama podchodzi, a otwór przełącza się dopiero po zatwierdzonym lądowaniu (20.12, decyzja MG)** — `WalkOrder.clickOpening`: MG → od razu `onOpeningToggle`. **Gracz: rusza się wyłącznie zaznaczona postać** (poprawka z 20.12 po E2E — pierwsza wersja bez zaznaczenia brała najbliższą figurę gracza, czyli także psa, wbrew umowie z 01.08, że figura tylko pokazana w belce nie chodzi). Zasięg (`isWallWithinReach`, ta sama miara co `isWallInReach` serwera): z zaznaczeniem — tylko środek zaznaczonej; bez zaznaczenia — środki **wszystkich** jego figur (pojemniki poza), jak u serwera. Sięga → od razu `onOpeningToggle`. Nie sięga i nic nie zaznaczone → notka `OPENING_PICK_NOTE` („Zaznacz postać, która ma tam podejść.”), nikt nie idzie. Zaznaczone zwierzę (`isAnimalToken` z `MapArea`, `isCreatureCard`) → notka `OPENING_ANIMAL_NOTE`, nie idzie (pies **stojący** przy drzwiach dalej je otwiera — reguła serwera bez zmian). Zaznaczona postać daleko idzie, nawet gdy inna figura gracza sięga, do `openingApproachPoint` (`shared/walls.ts`: najbliższy punkt otworu, odsunięty od zawiasów, pół figury w stronę idącego) przez **zwykłe** `walkTo` z zamiarem `landing` (`LandingIntent`: `reaches` + `run`, od 20.12 wspólny z resztą „podejdź sam” — wpis wyżej) — w turze bursztyn i szary chcą drugiego kliku, a ruch kosztuje jak klik w podłogę. `landing` jedzie `startWalk` → `beginMarch` → `MarchState`; doszły marsz (`tickMarch`, gałąź `done`) woła `armLanding`, który sprawdza zasięg na mecie i odkłada `landingAction`. `MapArea` w odpowiedzi na lądowanie (`onTokenMove`) bierze ją `takeLandingAction` i dopiero przy `ok` ją woła (tu: `onOpeningToggle` → `toggleOpeningAt`) — serwer mierzy zasięg od pozycji, którą już ma. Marsz przerwany, odmówiony albo nowy kasuje zamiar. Samo przełączenie nic nie kosztuje (bez zmian). Serwer bez zmian: odmowy `OPENING_OUT_OF_REACH` dalej istnieją (np. figura nie doszła).
- **Optyka NPC-ów i urządzeń: figura patrzy zmysłami przez `tokenSightFor` + `figureObserves`, a kto ma co, mówi `loadFigureSenses` (13.12, etap 86)** — `SceneVisionContext.senses` niesie od 86 **wszystkie** figury z optyką, także wrogów; gracz ich nie dostaje, bo `ownSense` pyta o właściciela. Rdzeń (`shared/tokens.ts`): `glyphHasNightSight` (kamera, wieżyczka, dron, dron naziemny — noktowizja z góry, też bez karty), `glyphWatchConeDeg` (kamera patrzy stożkiem 90° **także w świetle**), `DEVICE_SENSE_CONE_DEG = 90` i `FigureSenses.coneDeg` (brak = `SENSE_CONE_DEG`). `tokenSightFor`: `lighting` z noktowizją, `partyLighting` **bez** niej (pytanie „czy widać tylko dzięki optyce”), `thermalPolygons`. „Czy ta figura widzi tamtą” zadaje się **wyłącznie** przez `figureObserves(sight, punkt, overrides, warm)`, `warm` z `warmTokenIds` (`thermal.ts`; zbiór pusty bez zapytania, gdy nikt nie ma termowizji) — tak pytają skradanie, boty i pasek MG. Nowe „oczy figury” idą tą parą, nie samym `isPointObservable`. **NPC włącza optykę sam** (reguła CP RED: umowa na górze `atak`), więc celownik jego broni trzeba znaleźć w katalogu: `scope-sights.ts` wiąże katalog z bazą i rejestrem karty przy starcie (`bindScopeCatalog`), a wpisy własne MG dokłada `loadFigureSenses`. **Pasek MG** „Wróg widzi w ciemności”: `realtime/dark-watch.ts` (`sight:noticed`, tylko `gmRoom`), wołany z `sightOnce`; para wróg–figura milczy, dopóki nie minie 60 s bez kontaktu. **Kierunek w marszu** jedzie w `LivePosition.facing` (`marchFacing`), bo baza zna go dopiero na mecie. Znaczek gogli (`view.senses`) liczy `figureSensesView` z ciemności sceny, więc zmiana światła dosyła MG listę (`emitSceneTokensToGm`). Testy: `dark-watch.test.ts`, E2E `53-wzrok/t86-wzrok-npc`.
- **Gniazdo znalezione Skanerem świeci nad zasłoną — `NetAccessPoint.scanned` i `map/point-in-sight.ts` (12.12, decyzja MG)** — `netrun:scan` pisze `scanned: true` razem z `hidden: false`, ponowne ukrycie przez MG je zeruje, widok niesie `scanned` tylko przy nieukrytym. `NetPointLayer.drawScanned` rysuje przygaszony znak (`scannedLayer`, nad `visionLayer`, bez zdarzeń — klik bierze zwykły węzeł pod spodem) wyłącznie tam, gdzie `isPointCovered` mówi „gracz tego teraz nie widzi” (mgła, nadpisania MG, pole widzenia, światło — w tej kolejności). Gniazdo odsłonięte ręką MG nie świeci. Kolejny znacznik „wiesz gdzie, nie widzisz” idzie tą samą funkcją. E2E: `47-siec/t26b-skaner-znacznik`.
- **Klik w figurę pod grotem sąsiada należy do tej figury (12.12, etap 83f)** — grot zaznaczonej figury sięga środka sąsiedniego pola, a pies przy nodze stoi obok pana i patrzy na niego, więc jego uchwyt obrotu leżał na środku figury pana. `grabFacingKnob(point, screen, under)` zapamiętuje figurę pod kursorem (`rotating.under`), a puszczenie bez ruchu oddaje jej klik przez `clickFigure` — tę samą drogę, którą kończy się zwykłe puszczenie figury bez przeciągnięcia (podgląd cudzej, `steerLock` MG, zaznaczenie). To #36 dla figur: tam klik bez ruchu oddano polu. Nowa reakcja na klik w figurę idzie do `clickFigure`, nie do `onDragEnd`.
- **Kopia osłon dla graczy przy ukrytej osłonie niesie `gmCopyFollows: true`, a klient MG ją pomija (10.12, zaległość `t8c-mapa`)** — `emitCovers` (`realtime/covers.ts`) wysyła do pokoju kampanii listę bez ukrytych osłon (z `seq`), a zaraz za nią pełną listę do pokoju MG. MG dostawał obie: po pierwszej jego magazyn przez chwilę nie miał ukrytej osłony, więc karta obiektu (`SceneObjectCard`, „nie ma obiektu → zamknij”) zamykała się zaraz po odznaczeniu „Widoczna dla graczy”. Klient MG liczy `seq` tej kopii i czeka na pełną (`socket/receive/map.ts`, `cover:sync`). Nowy obiekt sceny z kopią „dla graczy + pełna dla MG” robi tak samo. Pole „Widoczna dla graczy” w `SceneCardCover` przestawia się od razu (`hiddenDraft`), nie dopiero z rozesłaniem. Test: `covers.test.ts` (ukryta osłona).
- **Na ciemnej scenie oświetlone miejsce w polu widzenia widać z każdej odległości, a nieoświetlone między nim a figurą zostaje czarne (10.12, decyzja MG: zostaje jak jest)** — `viewerSightFor` (`realtime/vision.ts`) pokazuje punkt, gdy leży w wielokącie wzroku (figura bez `visionRange` patrzy bez limitu, zatrzymują ją tylko ściany) **i** jest oświetlony (światła sceny albo krąg `darkSightM` wokół własnej figury). Neon przy Bolcu w „Kryjówce Maelstromu” widać spod latarni przez otwartą ulicę, a ciemny chodnik pomiędzy nie — jak w Foundry i jak nocą na ulicy. MG odrzucił 10.12 zarówno rysowanie „mroku w polu widzenia” jaśniej od mgły, jak i limit odległości dla oświetlonych miejsc. Nie „naprawiaj” tego bez słowa MG.
- **Osłony gracz widzi tylko pod kursorem — `map/cover-reveal.ts`, węzeł na osłonę w `CoverLayer.coverNodes` (10.12, zlecenie MG: imersja)** — gracz widzi osłonę, póki kursor nad nią stoi (geometria `coversAtPoint` w `pointermove`, nie trafienie Pixi — figura na osłonie się nie liczy jako zasłona), po zejściu jeszcze `COVER_LINGER_MS` (5 s), potem gaśnie (`COVER_FADE_IN_MS` 200 / `COVER_FADE_OUT_MS` 600, przy ograniczonym ruchu bez przejścia); `pointerleave` płótna liczy się jak zejście. MG (`viewerIsGm`) widzi osłony zawsze. Bez wyjątków (decyzja MG 10.12: ani trafienie w osłonę, ani celowanie jej same nie pokazują). Każda osłona ma własny `Container` (prostokąt, pasek PW, podpis), bo gaśnie osobno; `coverGraphics` został tylko na prostokąt MG w trakcie rysowania. Czysto wizualne — lista osłon dalej jedzie do gracza (`fetchCoversFor`), geometria strzału bez zmian. Licznik `coversShown` w `counts().pixi`, E2E `50-przegladarki/t8c-oslony-pod-kursorem`. Nowa rzecz na mapie, która ma się pokazywać graczowi pod kursorem, bierze ten sam moduł.
- **Chrom, cyberdek i Zmysł Walki NPC-a we wzorcu: `system.cyberware`, `system.cyberdeck`, `system.combatAwareness`; wszczep w skrzyni (09.12, etap 66i „Kryjówka Maelstromu”)** — wszczep to napis, lista alternatyw albo `{ ids, bodySlot }`; dek to `{ deck, programs }` z alternatywami. Kartę składa **`cpredTemplateChromeAndDeck` po `cpredTemplateNpcFinish`** (serwer dociąga wpisy `cpredTemplateChromeIds` przed pętlą, bo składanie w `shared` pyta synchronicznie): wiersz jak po montażu u Medyka (`cyberwareInstallationFrom`), pudełko tylko gdy `cyberwareFitsBodySlot`, Człowieczeństwo o **stałą** utratę (`humanityLossFixed`, nie rzut), sufit z `humanityMaxWith`; dek i Programy **drogą gracza** (wiersz Wyposażenia → `cpredPlugDeck` → `cpredInstallFromGear`) — nie składaj `cyberdeck` ręcznie, bo łup i odpięcie liczą na wiersze z Wyposażenia. Zmysł Walki Solo to lustro `fabrication` (`readCpredCombatAwareness`, problem przez `cpredCombatAwarenessProblem` z Rangą tylko przy `roleId: 'solo'`). Zawartość pojemników wzorca buduje `cpredCatalogBoughtRow` (chrom do Wyposażenia), nie `purchasedSheetRow`. Portrety dopisane po 28.11 idą skryptem `tools/art/sample-portraits.py --append` na koniec zestawu — pełny przebieg przenumerowałby portrety, po których wzorce szukają twarzy.
- **Radar/Sonar: `realtime/radar.ts` w kolejce `checkSighting`, ruch z `markRadarMoved` (05.12, etap 79h1, G10)** — `checkRadar` biegnie po `sightOnce` w tej samej kolejce sceny (`foe-sighting.ts`; błąd radaru tylko w logu), czyta karty z sitem `/radar/i` i zasięg z `cpredChromeRadar`, a kontakty liczy `radarStep` (`shared/radar.ts` — „nowy kontakt”: kontakt bez ruchu nie pika i nie wchodzi do zestawu). „Ruszyła się” = różnica pozycji od poprzedniego przebiegu **albo** `markRadarMoved(sceneId, tokenId)` z `performTokenMove` (pierwszy ruch świeżej figury). Kontakt: figura bez gracza (`controllerIds` puste), niewidziana przez konto (`fetchSceneTokensFor`), w zasięgu (`metresBetween`) i `hasClearShot` (ściany i osłony). Pik: `radar:ping` (`RadarPingBroadcast` — kąt i kierunek, bez id i pozycji figury) tylko do gniazd tego konta + wiersz `gmaction` z `speakerName` postaci przez `deliverChatMessageTo(…, [userId], true)`. Klient: `radarStore` → `MapRenderer.addRadarPings` → `RadarLayer` (nad zasłoną, gaśnie po `RADAR_PING_MS`), licznik `radarArrows` w `counts().pixi`. **Nowa droga ruchu figury, która nie idzie przez `performTokenMove`, zostaje zauważona dopiero różnicą pozycji przy następnym `checkSighting`.** Scena pościgu radaru nie ma.
- **Noktowizja i termowizja patrzą w stożku `SENSE_CONE_DEG` (45°) wzdłuż grotu figury (01.12, decyzja MG)** — zwykły wzrok zostaje dookolny (`computeVisionPolygon`), a zmysły nie: `nightSightSources` daje źródłu półmroku `cone: { facingDeg: token.facing ?? 0, spreadDeg: SENSE_CONE_DEG }` (maska światła tnie je przez `isWithinLightCone`, więc pamięć, drzwi i zauważenie dostają to samo), a `thermalPolygons` liczy `computeVisionCone` zamiast brać wielokąt figury. Figura bez grotu patrzy na północ, jak kamera. Obrót zmienia widok, więc `token:facing` i `turnTokenToward` (strzał) wołają `emitSightAfterTurn` (`realtime/tokens.ts`): przy włączonej noktowizji lub termowizji figury na ciemnej aktywnej scenie — `emitVisionToPlayers` + `emitSceneTokensToPlayers` (za listą figur idzie `thermal:sync`). Ruch obraca figurę i przelicza widok sam. Ulotne celowanie (`token:aim`) widoku nie rusza — liczy się grot zapisany. Klient nie rysuje ani granicy zasięgu, ani boków stożka (02.12, MG: „niepotrzebne”) — zasięg widać po zielonych kratkach. Dymki trybów w `VISION_MODE_HINTS` mówią o stożku. Testy serwera stawiają obserwatora `token:update { facing: 90 }` (na cele); test: `vision-senses.test.ts` / `vision-thermal.test.ts` › „01.12.2026: … w stożku 45°”.
- **„Stoisz w świetle” wycofane (02.12, MG)** — elipsa pod stopami własnej figury (etap 75d) i całe `standingLight` (`standingLightOf`, `lightStore.standing`, `TokenNode.drawStandingLight`) usunięte. Nie przywracaj bez słowa MG.
- **Gorące ślady termowizji i pasek wykrytych: `Token.hotUntilRound`, `realtime/heat.ts`, `map/detected.ts` (29.11, etap 75c)** — rdzeń w `shared/thermal.ts`: `heatOfToken` czyta `hotUntilRound` i `round` (runda walki sceny; poza walką ślad nic nie znaczy) oraz `wreck` (`isWreck`: dron, dron naziemny, wieżyczka, robot z PW ≤ 0). Kolejność: gorący ślad > ręka MG > wrak (ciepły `WRECK_WARM_ROUNDS` rund po gorących, potem zimny) > „samo”. Zapisy: `heatAfterShot` (do końca następnej rundy, `hotUntilAfterShot`) i `heatAfterWreck` (`hotUntilAfterWreck`: runda padnięcia + 3) — oba `raiseHotUntil`, nigdy nie skracają; `clearSceneHeat` / `clearSceneHeatAndEmit` przy `combat:start`, `combat:end` i `foundEncounter`; `refreshHeatOnRoundChange` z `writeTurnPointer` (tylko gdy jakaś figura ma ślad). Każda zmiana idzie `emitThermalToPlayers` (`tokens.ts`, wyeksportowane). Wrak robi **wyłącznie** `applyDamageToFigure` (ujście obrażeń figury) — ręczne PW MG nie; PW karty czyta `readSheetHpCurrent` (surowy JSON, bez rejestru). Nowa przyczyna śladu (wybuch, ogień) — nowy wołający `raiseHeat` przez funkcję w `heat.ts`, z regułą czasu w `shared`. Klient: `detectedEntries` (czyste; `null` = paska nie ma: MG, scena nie Dynamiczna i ciemna, brak własnej figury z `senses.thermal`) — widziane figury z postawą Wroga bez właściciela i sygnatury, najbliższe oczu pierwsze; `DetectedBar.tsx` w `MapArea` (klik → `framePoint`, najechanie → `setDetectedMark` → `ThermalLayer.setMark`, czerwone narożniki). Test: `vision-thermal.test.ts` › „gorące ślady”, `thermal.test.ts`, `detected.test.ts`.
- **Termowizja: `Token.heat`, sygnatury `thermal:sync` tylko dla posiadacza (29.11, etap 75b)** — rdzeń w `shared/thermal.ts`: `HeatLevel` (`cold` / `warm` / `hot`), `heatOfToken` (ręka MG z `Token.heat` albo „samo” `autoHeatOfToken`: kamera, mina, czujnik, terminal i pojemnik zimne, reszta — także dron, wieżyczka, robot i goła figura — ciepła), `thermalBlipSizeOf` (dron mały, 2+ pola duży), `ThermalBlip { id, x, y, size, heat }`, `ThermalSyncBroadcast { sceneId, blips, heat }`. Serwer: `ViewerSight.thermalPolygons` (wielokąty figur, które widz **sam prowadzi** i które mają `thermal` — `ownSense` w `vision.ts`, zasięg dzienny, ściany zatrzymują, szyba nie) → `realtime/thermal.ts` `thermalViewFor`: sygnatura = figura w tym polu, której widz nie widzi wprost (`concealedFrom`), bez: niezauważonej ukrytej (`tokenHiddenFrom`), pod pędzlem „ukryj”, za zasłoną figur, zimnej, figur graczy i „oczu drużyny”, foteli aut; widziane wprost ciepłe idą do `heat` (obwódka). Id sygnatury to HMAC id figury z sekretem procesu i kontem (`thermalBlipId`). Wysyłka: zrzut stanu `StateSyncPayload.thermal` (`null` u wszystkich bez termowizji) i `thermal:sync` z `emitSceneTokensToPlayers` (sygnatury idą za listą figur, bo `vision:sync` nie dochodzi do posiadacza przy ruchu cudzego NPC-a) i klatek marszu (`emitDragThermalFrames`, 10/s); `emitThermalTo` wysyła puste listy tylko gniazdu, które coś wcześniej dostało (`rememberThermalShown`). Ciepło zmienia MG łatą `token:update` (`TokenPatch.heat`, pole „Ciepło” w edytorze figury z wynikiem „samo” w nawiasie) — **nie** osobne `token:heat` z planu. Klient: `thermalStore` (blips, heat, „?”), `map/thermal-ghosts.ts` (czyste: „?” do końca następnej rundy, poza walką 10 s, znika przy widzianej figurze), `map/ThermalLayer.ts` (obwódki ciepła za oprawą figury — `furnitureRadius` — oraz plamy i „?”, wszystko nad zasłoną ciemności; oddech bez `prefers-reduced-motion`). Nowa przyczyna sygnatury — do `thermalViewFor`; nowe źródło ciepła (75c: strzał, wrak) — do `heatOfToken`. Test: `vision-thermal.test.ts`, `thermal.test.ts`, `thermal-ghosts.test.ts`.
- **Zmysły figury: `FigureSenses` w rdzeniu, skąd — mówi system; noktowizja to źródło półmroku dla jednego widza (29.11, etap 75a)** — `shared/lights.ts`: `FigureSenses { night, thermal }`, `NIGHT_SIGHT_RANGE_M = 20`, `LightSource.night` i `LightMask.night` (pary `[flaga, liczba]` komórek odsłoniętych **wyłącznie** noktowizją; w `runs` mają półmrok, więc stary klient rysuje je zwykłym półmrokiem). `buildLightMask` maluje źródła `night` na osobnym arkuszu. CP RED: flagi `nightSight` / `thermalSight` wiersza chromu (dziś tylko „Widzenie w ciemności/podczerwieni/UV”), `cpredChromeSenses` — od 29.11 przesiane przez tryb wzroku z rządka „Wzrok” (`cpredSheetSenses`, umowa na górze `atak`); `ignoresObscurement` (kara przy ataku) to osobna flaga — celownik noktowizyjny mapy nie zmienia. Most: `readSheetSenses` (`sheets.ts`, surowy JSON karty, bez rejestru) → `realtime/senses.ts` `loadFigureSenses` → `SceneVisionContext.senses` (tylko ciemna scena). `viewerSightFor` dokłada `nightSightSources` dla figur, które widz **sam prowadzi** (`Token.ownerId` albo właściciel karty — nie figura kolegi z `partySight`), do `ownLighting` (drzwi, planer, `concealedFrom` przez `lighting`, własna pamięć); `partyLighting` to to samo bez noktowizji i idzie do **pamięci drużyny** (`ViewerMemory.mask`; `personalMask` — do `PlayerExploration`, `recordSight`). Noktowizja nie wchodzi do `lightLevelForRules`, `lightSourcesOf` ani poświat. NPC-e i boty (`tokenSightFor`) bez zmian. `TokenView.senses` jedzie w prywatnej części (właściciel, MG): znaczek gogli `TokenNode.drawSensesMark` (prawy dolny róg, `hud/night-vision.svg`), granica zasięgu `MapRenderer.tickNightRange` (przerywany okrąg `min(20 m, visionRange)`, maska z pola widzenia), kratki `NIGHT_CELL_RGB` w `VisionLayer.updateUnlitSheet`. Nowy zmysł (gogle, hełm) — nowy wiersz chromu z flagami; nowe źródło „dla jednego widza” — do `ownLighting`, nigdy do `partyLighting`. Test: `vision-senses.test.ts`, `lights.test.ts` › „night sight”.
- **Drużyna idzie za aktywną sceną: `bringPartyToScene` (`realtime/tokens.ts`, 29.11, zlecenie MG)** — `scene:activate` po rozgłoszeniu przenosi figury postaci graczy (karta z `ownerId`) z **poprzednio aktywnej** sceny na miejsce startu nowej (`freeSpot`: spirala wokół `Scene.spawn`, bez niego środek mapy). Przenosiny to **nowy wiersz** z wyglądem starej figury (grafika, glif, rozmiar, nazwa dla stołu, wzrok, światło, stany, postawa) i skasowanie starej w tej samej transakcji; wszystko, co należy do sceny (fotel auta, skradanie, kto zauważył, miejsce w walce, obrót, `hidden`), zostaje ze starą. Postać, która **ma już figurę na nowej scenie**, stoi tam, gdzie postawił ją MG (np. w fotelu auta), a jej stara figura też zostaje. Kto dokłada kolumnę figury, która ma przechodzić między scenami, dopisuje ją w `bringPartyToScene`. Spec E2E, który po aktywacji robi `token:create` dla postaci gracza, dostaje drugą figurę — bierz przeniesioną.
- **Scena ze wzorca pamięta pochodzenie: `Scene.templateId` i `Scene.templateRows` (29.11, zlecenie MG „Resetuj scenę”)** — `instantiateSceneTemplate` zapisuje id kart (NPC-e i pojemniki), aut i Architektur Sieci, które założył **poza** sceną; `scene:reset` (`realtime/scene-templates.ts`) woła go z `{ replace }`, a `removeTemplateScene` w tej samej transakcji kasuje starą scenę i te wiersze (karta zostaje, gdy ma właściciela albo figurę na innej scenie; auto — gdy ma właściciela albo stoi gdzie indziej; sklep idzie kaskadą karty). Nowa kopia bierze nazwę, `createdAt` (miejsce na liście) i `active`; figury postaci graczy staną na starcie (`createCharacterToken`), widzowie starej sceny dostają `scene:view` nowej. W walce `COMBAT_ACTIVE`. **Nowy wiersz, który wzorzec zakłada poza sceną (z `campaignId`), dopisz do `TemplateRows` i `removeTemplateScene`.** Sklep figury z `betweenSessions`, gdy kampania ma już czynny pod tym szyldem (`sign` albo imię), wchodzi bez tej flagi i trafia do `quietShops`. Obie kolumny jadą w `SCENE_COLUMNS`; `templateRows` tylko z kampanią (przez `remap`).
- **Co stoi na jezdni pościgu, a nie w aucie, zostaje w tyle — `driftRoadside` (`realtime/chase-roadside.ts`, 28.11, zlecenie MG)** — figura bez `sceneVehicleId` (pieszy, pojemnik, urządzenie, ktoś po wysiadce albo zrzucony z motocykla) i chmura `Smoke` jadą w tył kadru: w walce raz w `startChaseRound` (sztywne przesunięcie kadru + `chaseObstacleDriftSquares` prędkości pościgu, czyli tyle co przeszkody; przy wyłączonym „Droga jedzie” tylko przesunięcie), poza walką co krok `chase-coast.ts` (tempo bieżni). Rachunek jednej rzeczy to `chaseRoadsideStep` w `shared/chase.ts`. Auta przenika (MG: bez potrącenia). Cała za tylną krawędzią: figura `hidden`, schodzi z kolejki walki, MG dostaje `gmaction` „Zostaje w tyle” (`logGmAction`, nazwa ukrytej figury nie trafia do graczy) i dalej nie jedzie; chmura znika. Krok zegara budzą: rozesłanie aut (`emitChase`), każde `emitTokenUpsert` figury pieszej na scenie pościgu i `placeSmoke` (`nudgeChaseCoast`), a od 28.11 także zmiana „Droga jedzie” / tempa w `scene:update`. U klienta figura cofająca się wyłącznie w tył drogi dojeżdża jak przeszkoda (`ChaseLayer.setLooseTokens`, klucze `t:` w `glides`, stawia ją `placeSeatedTokens`); każdy inny ruch figury skacze jak dotąd. Nowa rzecz „leżąca na jezdni” (np. rysunek MG, światło) — dopisz ją w `driftRoadside`, nie osobnym krokiem.
- **Zamek tylko na klucz: jawnie pusta lista `skills` (28.11, zlecenie MG)** — `readCpredLock` zostawia `skills: []` (brak listy albo same literówki dalej dają Otwieranie zamków), a `cpredLockOpening` bez klucza i bez MG odmawia `LOCK_KEY_ONLY` (przed `LOCK_TRIED` i `LOCK_SKILL`, nie zużywa próby). Wzorzec pisze `"skills": []` w `system` pojemnika; `container:config` i `opening:lock-config` przyjmują pustą listę, a MG odznacza obie Umiejętności w `ContainerSheet` / `OpeningLockFields`. Gracz w `ContainerPane` widzi przy takim zamku tylko zdanie „Zamek otworzy tylko klucz.”.
- **Medycyna, PW i Rany NPC-a we wzorcu: `system.medicine`, `system.hpCurrent`, `system.injuries` (28.11, etap 66h1 „Klinika weterynaryjna”)** — przydział Medycyny Medyka to lustro `system.fabrication`: `readCpredTemplateNpcExtras` czyta wyrozumiale (`readCpredMedicine`), `cpredTemplateNpcFinish` kładzie `medicine` i `pharmaPicks` w kolejności tabeli (`cpredLegacyPharmaPicks`), `cpredTemplateProblems` łapie kształt, przydział ponad Rangę (`cpredMedicineProblem`) i Medycynę poza `roleId: 'medtech'`. `hpCurrent` przycina się do `cpredSheetHpMax` **gotowej** karty (na końcu `cpredTemplateNpcFinish`). Rany to sloty alternatyw (najwyżej `CPRED_TEMPLATE_INJURIES_MAX`); **wiersze buduje serwer** w `instantiateSceneTemplate` przez `campaignEntry` + `namedCriticalInjuryRow` (rana „nadana”, jak „Nadaj ranę” MG) i podaje je czwartym argumentem `cpredTemplateNpcFinish`, nieznany slot idzie do `missing` pierwszym id. Próbka z repo nie ma ran ani farmaceutyków (te drugie `loadCompendium` dokłada tylko obok `data/private`), więc test serwera wpisuje ranę jako wpis kampanii. Nowe pole karty NPC-a ze wzorca — ten sam tor: czytnik w `readCpredTemplateNpcExtras`, ścisłość w `cpredTemplateProblems`, test w `scene-templates-map.test.ts`.
- **Zderzenie zrzuca jadących motocyklem — `throwOffMotorcycles` w `resolveRam` i `crashIntoConcrete` (`chase-ram.ts`, 28.11, zasada domowa MG)** — decyzję podejmuje `cpredRamThrowsOff(stats, occupantsHurt)` (`vehiclecombat.ts`: motocykl i jadący ranni — `rammerInjured` taranującego, uderzony zawsze). Figura ląduje obok fotela przez `exitPosition` (`chase.ts`, ta sama co `vehicle:exit`), dostaje `prone` (`addTokenStatus`), a wiersz walki ma `actionId: 'chase-thrown-off'`. Nowa droga zderzenia, która nie idzie przez `resolveRam`, musi wołać `throwOffMotorcycles` sama.
- **Jedna miara drogi pościgu: `CHASE_MOVE_PER_SQUARE` w `shared/chase.ts` (26.11, zlecenie MG — „tempo ×2”)** — tyle punktów Ruchu to kratka drogi na rundę (do 26.11 było 4, teraz 2). Z niej liczą się przewijanie tła (`chaseScrollSpeed`), dryf przeszkód (`chaseObstacleDriftSquares`), toczenie się stojących aut (`chase-coast.ts`), jazda aut bez tury (`chase-drive.ts`) i przez `CPRED_MOVE_PER_SQUARE` (alias w `systems/cpred/chase-drive.ts`) przesunięcie w turze, Nitro, prognozy i autopilot. Nowy rachunek drogi w kratkach bierze tę stałą, nigdy wpisanego `/ 4`. Zryw z Wyścigu (`CPRED_RACE_POINTS_PER_SQUARE`, sufit 5) jest w kratkach wprost i podwojenia nie dostał. Podpowiedzi Nitro w UI (`HudVehicle.tsx`, `ChaseVehicleMenu.tsx`) piszą liczbę tekstem — zmieniasz stałą, zmieniasz i je.
- **Żywa obwódka figury (w duchu „Dynamic Token Rings” z Foundry) — arytmetyka w `map/token-ring-fx.ts`, rysunek w `TokenNode.drawRing`, zegar `FigureFx.tickRings` (26.11, zlecenie MG)** — pas obwódki (`ownerRingRadius`/`ownerRingWidth`, geometria bez zmian poza jednym: **figura bez PW ma pas tak gruby jak z PW**) maluje się czterema warstwami: `ringGlow` (poświata), `ringWave` (fala, tylko Wroga NPC), `ringSweep` (gradient z `ringShades` + 6 nacięć, obracany jako całość — Pixi v8 nie ma gradientu stożkowego) i nieruchoma `ring` (ciemne krawędzie + blik u góry po lewej), nad nimi `ringFlash`. Tempo w `RING_MOTION`: spokojne 30 s na obrót, Wroga 14 s w drugą stronę z tętnem poświaty i falą, martwa (`still`) stoi; **pojemnik** (`TokenView.container`) nie ma pierścienia ani podstawki, tylko ikonę z cieniem (27.11, MG: „rzecz nie ma wyglądać na aktywną”); `prefers-reduced-motion` zatrzymuje obrót, tętno, falę i rozdęcie błysku. Błysk (`ringFlashColor`): rana czerwona, leczenie zielone, zmiana postawy nowym kolorem; pierwsze narysowanie nie błyska. Pierścień nie zmienia **znaczenia** koloru (`ringColor`) — gradient jaśnieje i ciemnieje w obrębie tej samej barwy. Pasek PW bez zmian (decyzja MG). Zaznaczenie (`drawSelectionRing`) dalej kładzie pełną pogrubioną obwódkę na wierzch. Test: `token-ring-fx.test.ts`.
- **Marsz przerywa tylko figura drugiej strony — `opposedSides` w `map-area/useMarchStops.ts` (25.11, decyzja MG z E2E „Sklepu Piotrówny”)** — u gracza nowa figura w magazynie **nie** przerywa już marszu: Wrogą zatrzymuje serwer (`foe-sighting.ts` → `token:halt`, umowa `tura`). U MG (oba wywołania: nowa figura w magazynie i zegar `tokensSeenFrom`) przerywa wyłącznie Wroga dla Przyjaznej i Przyjazna dla Wrogiej (`dispositionOf`); Neutralne — handlarz, kamera, wieżyczka — nigdy. Wcześniej każda nowa figura przerywała marsz i droga od drzwi do lady w 66g wymagała czterech kliknięć. Test: `46-wymiana/t66g-sklep-piotrowny` (jedno kliknięcie na odcinek).
- **Przydział Twórcy i własne rzeczy handlarza we wzorcu: `system.fabrication` i `system.ownGearHidden` (25.11, etap 66g „Sklep Piotrówny”)** — przydział Twórcy Technika czyta `readCpredTemplateNpcExtras` (`readCpredFabrication`, wyrozumiale) i kładzie na kartę `cpredTemplateNpcFinish`; ścisłość (kształt, Ranga z `roleRank` przez `cpredFabricationProblem`) pilnuje `cpredTemplateProblems`, a zapis karty i tak przechodzi przez `parseCharacterData`. Własne rzeczy handlarza poza półką to **nakładka `hidden`** na każdym wierszu `CPRED_ITEM_LISTS` (`cpredTemplateMerchantRows`), zapisana w `Merchant.rows` w tej samej transakcji co sklep — ta sama nakładka, którą MG stawia ręką w oknie „Wymiana”; flaga bez sklepu albo nie-boolean to problem wzorca. Nowe pole karty NPC-a wzorca dokładasz w `readCpredTemplateNpcExtras` + `cpredTemplateNpcFinish`, nie w `npcSheetFrom` (okno „Nowa postać”). Test: `scene-templates-map.test.ts` › „przydział Twórcy”, „własne rzeczy handlarza”, „sklep Piotrówny”; `scene-templates.test.ts` › „Sklep Piotrówny”.
- **Sklep na karcie figury wzorca: `figures[].merchant` w rdzeniu, `system.assortment` w CP RED (24.11, etap 66f „Hacienda Malcolma”)** — rdzeń czyta ustawienia sklepu **tym samym** `readMerchantSettingsPatch` co `merchant:config` (zły kształt, figura z ikoną urządzenia albo w fotelu auta — cały wzorzec odrzucony; brakujące pola biorą domyślne bazy), asortyment z kompendium (`{ base, categories }`) czyta `readCpredTemplateAssortment` (`readCpredAssortmentPatch`, zły — `null`), a `cpredTemplateProblems` łapie zły asortyment i asortyment bez sklepu. `instantiateSceneTemplate` zakłada `Merchant` w pętli figur, zaraz po karcie, w tej samej transakcji; `scene:from-template` woła wtedy `emitMerchantShops`. Towar karty NPC-a wzorca to wciąż wiersze plecaka bez kompendium (`gear`) — sprzedawalny towar daje asortyment. Test: `scene-templates-map.test.ts` › „sklep na karcie figury”, `scene-templates.test.ts` › „Hacienda Malcolma”.
- **Wysiadka gracza ze stojącego auta: `vehicle:exit`, miejsce z `vehicleExitCentres` (24.11, zlecenie MG)** — zdarzenie w `realtime/chase.ts` (gracz: własna, jawna figura; MG: każda) odmawia, gdy auto jedzie (`cpredSpeedMph(vehicleMotion(...).speed) > 0` → `VEHICLE_MOVING`) albo jest poza kadrem (`VEHICLE_NOT_RACING`). Pole liczy `exitPosition`: kolejne środki z `vehicleExitCentres` (`shared/chase.ts`: burta fotela na jego wysokości, druga burta, tył, przód), przyciągnięte do kratki, w całości na scenie i bez nachodzenia na żadne auto (po przyciągnięciu na burtę — o kratkę dalej); nic wolnego → `EXIT_BLOCKED`. W walce gracz płaci `CPRED_ACTION_MOVE` (s. 191: opuszczenie pojazdu to część Akcji Ruchu). Po zapisie `emitTokensById(..., { moved: true })` i `emitChase`. Klient: przycisk „Wysiądź” (MG „Wysadź: <imię>”) pod fotelami w `ChaseVehicleMenu.tsx`, wyszarzony przy jadącym aucie. Z jadącego auta wysadza nadal tylko przeciągnięcie MG (`movingVehicleExitReason`). Testy: `chase.test.ts` („gracz sam wysiada…”), `shared/chase.test.ts` (`vehicleExitCentres`), wiersz macierzy `campaign-isolation.test.ts`.
- **Zatrzymane auto poza walką zostaje w tyle za autem drużyny — `realtime/chase-coast.ts`; bez auta drużyny droga stoi (24.11, decyzja MG)** — `chaseFrameTempo` (`shared/chase.ts`) bez auta drużyny w kadrze zwraca 0 (wcześniej tempo sceny), więc gdy wszyscy wysiądą albo jeszcze nie wsiedli, bieżnia stoi. Gdy rama jedzie (jedzie auto graczy), auto o prędkości 0 w kadrze (`racing` albo `wrecked`: zgaszony silnik, bez kierowcy, wrak) co `CHASE_COAST_TICK_MS` (1 s) jedzie w tył o drogę bieżni (`tempo / CHASE_MOVE_PER_SQUARE` kratek na `CHASE_ROUND_SECONDS`, ta sama miara co `chaseScrollSpeed`), wiezie pasażerów (`carryPassengers`), a cała bryła za tylną krawędzią → `behind`, wiersz „Zostaje w tyle” kontem MG kampanii i `emitSceneTokensToPlayers`. Auta przez siebie przejeżdżają (jak szyk MG poza walką), piesi na jezdni się nie ruszają. W walce nic tu nie działa (robi to `startChaseRound`). Zegara nie ma: krok planuje hak `provideChaseAfterEmit` wołany na końcu każdego `emitChase`; krok bez ruchu niczego nie rozsyła i się nie ponawia, `stopChaseCoast` w `onClose`. Klient rozpoznaje krok sam (`ChaseLayer.coasting`: poza walką, prędkość 0, ruch tylko w tył drogi) i prowadzi go liniowo przez `CHASE_COAST_TICK_MS`. Przy okazji `settleSeatAfterGmDrop` (ręka MG sadza albo wysadza) kończy się `emitChase` — wcześniej stół do przeładowania widział auto prowadzone po wysiadce kierowcy. Testy: `chase.test.ts` („poza walką zatrzymane auto zostaje w tyle…”, „ręka MG sadza kierowcę…”), `shared/chase.test.ts` (rama).
- **„Mistrz prostej”: `vehicle:straight`, `SceneVehicle.straightRound`, kierowca poza Wyścigiem przez `straight` w `cpredRaceRollers` (21.11, zlecenie MG)** — zdarzenie w `realtime/chase-drive.ts` dzieli sprawdzenia z `vehicle:drive` (`requireDrivingTurn`), a do tego wymaga nietkniętej tury (`cpredTurnUntouched` w `systems/cpred/turn.ts` — bez Ruchu, metrów, Akcji i tarana), braku przeszkody przed zderzakiem i wezwania do Manewru (`STRAIGHT_TURN_SPENT`, `OBSTACLE_PENDING`, `MANEUVER_CALL_PENDING`). Zapisuje `straightRound = cpredStraightRound(round)`, jedzie od razu `mode: 'auto'` prosto (nie planem autopilota, więc koniec tury już auta nie rusza) i oddaje turę przez liść `chase-handoff.ts` (`provideStraightHandOff` z `combat-actions.ts`: `stepTurn` + `passForfeitedTurns` — zmienna w `chase-drive.ts` padała w TDZ cyklu z `chase-obstacles.ts`). `startChaseRace` daje kierowcy z `straightRound === round` flagę `straight`: `cpredRaceEntrants` / `cpredRaceRollers` go pomijają, `solo` liczy się z reszty, a wiersz karty `chaserace` ma `straight: true`, `bonus: 0` bez wezwania (`chaseRacePending` go nie czeka). Widok auta: `straightNext` (dopisek „Mistrz prostej — w następnej rundzie bez Wyścigu” w kokpicie). `resetChaseCombat` zeruje `straightRound` i `swerveRound` — rundy nowej walki liczą się od 1. Klient: przycisk obok „Jedź” (`StraightMaster` w `HudVehicle.tsx`, ikona `hud/road.svg`), odmowa z budżetu tury (`turn` z `HudContext`).
- **Grafika przeszkody z kilku (ruch uliczny) pomija wygląd aut sceny — `trafficArt` w `realtime/chase-obstacles.ts` (21.11, zlecenie MG)** — losowanie z `CHASE_OBSTACLE_PRESETS[kind].art` bez adresów `Vehicle.imageUrl` aut ustawionych na tej scenie (wszystkich, także w rezerwie); gdy pula po odjęciu jest pusta — cała pula. Grafika podana wprost (`imageUrl` w wypuszczeniu) wygrywa bez sprawdzania.
- **Zamiar „Jedź spokojnie” (`cruise`): auto trzyma prędkość, a pierwszy atak przełącza je na „Uciekaj” — `alertCruisingVehicles` (21.11, zlecenie MG)** — `CHASE_INTENTS` ma `cruise` bez celu (`chaseIntentNeedsTarget` → false). W `cpredChaseAutopilot` koszt położenia to odchyłka prędkości od obecnej (`|v − v₀| / 4`), więc auto jedzie bez pedału i przed przeszkodą woli zjechać na wolny pas niż hamować. Budzenie: `alertCruisingVehicles` (`realtime/chase-autopilot.ts`) woła `performAttackRoll` po karcie ataku (cel-auto, cel-figura w fotelu i figury z obszaru wybuchu — trafione czy nie) i `resolveRam` (taranowane auto albo pieszy); auto atakującego się nie budzi. `updateMany` tylko wierszy z `intent: 'cruise'` → `flee` i `emitChase`. Karta odmowy przy szybie kuloodpornej niczego nie budzi — nic nie wystrzelono. „Reklamacja”: furgon `cruise` ze `startSpeed: 10` (50 mil/h).
- **Menu auta pościgu tylko pod prawym przyciskiem; lewy w auto klika jak na zwykłej scenie (21.11, zlecenie MG)** — LPM w figurę w fotelu: zaznaczenie, dwuklik: karta (`onTokenActivate`), PPM w figurę: menu figury. Menu auta otwiera wyłącznie `vehicleMenuAt` (PPM w kadłub, `onMapContextMenu`) i kafel auta w grupie „Pojazd”. `vehicleClickAt` (`map-area/chase-clicks.ts`) przy LPM tylko sadza w wolnym fotelu albo strzela bronią w ręku, a poza tym zużywa klik bez skutku (żeby prowadzona figura nie ruszyła marszem na pole auta). `TokenDragGesture` po dwukliku w figurę ustawia `MapPointer.tokenActivateSpent`, a `clicked` zjada ten gest przed `onMapClick` — dwuklik w figurę nigdy nie jest klikiem w mapę. Nowa czynność „na aucie” idzie do menu auta albo kokpitu, nie pod LPM w kadłub.
- **Portret figury wzorca to plik zestawu przykładowego — `figures[].portrait`, `prepareTemplatePortraits` (21.11, zlecenie MG)** — `"portrait": "21.webp"` (wzór `SAMPLE_PORTRAIT_FILE_PATTERN` w `shared`, zły — rdzeń odmawia wzorca) wskazuje plik z `packages/server/assets/sample-portraits`, nigdy adres. `instantiateSceneTemplate` przed transakcją pyta `prepareTemplatePortraits` (`sample-portraits.ts`): wiersz puli kampanii o nazwie przykładu („Avatar 21”, także z kosza), a gdy go nie ma — kopia pliku do uploadów i wiersz `PortraitAsset` zakładany w transakcji wzorca. Adres idzie do `Character.portraitUrl` i `Token.imageUrl` figury. Bez zestawu (`samplePortraitsDir` pusty, instancja E2E) figury stają bez portretu po cichu; plik, którego `manifest.json` nie zna, idzie do `missing` jako `portrait:<plik>`. Twarz sceny przykładowej dobiera się z arkusza miniatur zestawu, „tylko MG” wolno (gracz dostaje adres przypisanego). **Każda twarz figury sceny przykładowej ma kadr żetonu w zestawie** (28.11, po uciętym czole Malcolma: środek pionowego portretu daje tors) — głowa i ramiona z odrobiną miejsca nad włosami; `sample-portraits.test.ts` porównuje listę kadrów z portretami wszystkich `data/public/scenes/*/scene.json`, więc nowa twarz w scenie bez wpisu w `CROPS` i migracji wywraca test. Własnego wgranego pliku wzorzec nie niesie — treść spoza repo nie jest jego częścią.
- **Plan rund pościgu: `Scene.chasePlan`, `chase-plan.ts` w rdzeniu i na serwerze, karta `chaseplan` tylko dla MG (21.11, etap 72f3)** — wiersze „runda N → zdarzenie” (`ChasePlanEvent`: `reinforce` / `obstacle` / `maneuver` / `note`, rdzeń `shared/chase-plan.ts` — Manewr to nieprzejrzysty id, sprawdza go serwer) ze stanem (`ChasePlanEntry`: `planned` / `asked` / `done` / `skipped`, `dueRound`, `messageId`) w JSON-ie `Scene.chasePlan` (kolumna od 72b1). MG zapisuje **cały plan** zdarzeniem `chase:plan` (`mergeChasePlan`: znane id zachowuje stan, wiersz `asked` nie zmienia się i nie znika; auta muszą być tej sceny). Na początku rundy `advanceTurn` woła `askChasePlan` **po `startChaseRound`, przed `startChaseRace`** — za każde `chasePlanDue` karta czatu `chaseplan` kontem MG kampanii (`campaignGmUser`, nie `user`, bo rundę rusza też gracz) doręczana `deliverChatMessageTo(…, [], true)`; **runda nie stoi** (decyzja MG 21.11). `chase:plan-answer` (`release` / `skip` / `defer`) wykonuje zdarzenie **tymi samymi funkcjami co okno**: `restoreToChase` (`chase-driving.ts`), `spawnObstacleOnLane` (`chase-obstacles.ts`), `callManeuver` — odmowa zostawia kartę otwartą. Koniec i start walki: `cancelChasePlanCards` (karty „Przerwane”), a `resetChaseCombat` zeruje stan planu (`resetChasePlan`). Plan to tajemnica MG: jedzie tylko w `chase:sync` do pokoju MG (`ChaseSyncBroadcast.plan`) i w `StateSyncPayload.scenePlan` (gracz — `[]`); klient trzyma go w `chaseStore.plan`. Wzorzec: `chase.plan` z kluczami aut (`remapChasePlan` + `freshChasePlanEntry` w `realtime/scene-templates.ts`), paczka: `chasePlan` w `SCENE_COLUMNS`, przy wczytaniu `remapChasePlan(…, placedIds)` i `resetChasePlan`. Klient: `ChasePlanEditor.tsx` (okno „Pościg”, sekcja „Plan rund”, i krok „Plan” kreatora), karta `ChasePlanCard.tsx` (`ChasePlanSummary` + `ChasePlanDecision` — także panel decyzji, rodzaj `plan` w `GM_DECISION_KINDS`). Nowy rodzaj zdarzenia: `CHASE_PLAN_KINDS` + gałąź w `readChasePlanEvent`, `chasePlanTitle`, `remapChasePlan` / `chasePlanVehicleRefs` (gdy wskazuje auto), `releaseEntry` w `realtime/chase-plan.ts` i pola w `ChasePlanForm`.

- **Okno „Pościg” MG: `ChaseWindow.tsx`, przeszkoda na pas i odległość, posiłki z pasem i stroną kadru, `startSpeed` auta (21.11, etap 72f2)** — jedno okno MG zamiast palety przeszkód i przełącznika autopilota na pasku: ikona `ChaseWindowButton` (prędkościomierz `IconChase`) na pasku narzędzi sceny pościgu, stan `chaseStore.windowOpen`, okno montuje się w `App` (`useWindowPlacement('chase')`). Nagłówek: runda i prędkość pościgu, „Kadr trzyma się” (`chase:anchor` — `Scene.chaseAnchorId`, działa od następnej rundy; „samo (…)” to `chaseAnchorVehicle` z `null`), „Drużyna goni / ucieka” (`scene:update` z `chase.role`), „Autopilot” (`chase:autopilot`). Auta od czoła do ogona (`chaseAlongFromRear`), odstęp środków od auta kadru, pole prędkości `SpeedField` (wysyła po Enterze / wyjściu z pola) — **w walce `chase:set-speed` zmienia `SceneVehicle.speed` (0…Ruch), przed walką własną prędkość startową `SceneVehicle.startSpeed` (`null` — ze sceny; migracja `20261121100000_chase_start_speed`)**, którą `startChaseRound` i `vehicleMotion` czytają jako `row.startSpeed ?? scene.chaseTempo`; wzorzec niesie `vehicles[].startSpeed`, paczka — kolumnę. **Posiłki to każde auto sceny poza kadrem** (`behind` / `escaped` — rezerwa wzorca, odpadłe, w przyszłości auta Wsparcia STR-12): `chase:restore` z `lane` i `side` stawia je `chaseEntryCentre` (środek pasa, od krawędzi kratka po kratce do wolnego miejsca), w walce z `speed` albo prędkością pościgu (bez tego rezerwa miałaby 0); bez pasa i strony — jak dawniej (menu auta). **Przeszkoda wychodzi wyłącznie z okna** (decyzja MG 21.11: klik w drogę zniknął, `obstacleClickAt` (`map-area/chase-clicks.ts`) tylko otwiera menu przeszkody): `chase:obstacle-spawn` niesie `lane` i opcjonalnie `beforeId` + `gapSq` (odstęp od przedniego zderzaka), środek liczy `chaseObstacleDropCentre` — **zawsze w kadrze** (za daleko — przycięta do przedniej krawędzi, auto bez miejsca przed sobą — `OBSTACLE_NO_ROOM`, granica `chaseObstacleMaxGapSq`). Prognoza w oknie: `cpredRoadSquaresPerRound` auta, ostrzeżenie, gdy dojedzie najpóźniej na początku następnej rundy; lista przeszkód z „Zdejmij” liczy `chaseObstacleEta` od auta kadru (te same słowa co mapa — `chaseRoundsText`). Nowe pole okna dopisuje się do `ChaseWindow.tsx`; nowa czynność MG na aucie — zdarzenie w `chase-driving.ts` i wiersz macierzy `campaign-isolation.test.ts`.

- **Pasy, rola i prędkość startowa w kreatorze: `chaseEffectiveLanes`, `lanesFromRoad`, auta zawsze na pasach (20.11, etap 72f1)** — liczba pasów sceny to `Scene.chaseLanes` (`null` — z drogi: wbudowana niesie namalowaną, własna mapa — szerokość jezdni / 4) i flaga widoku `ChaseSettings.lanesFromRoad`; **jedną funkcją** liczą ją serwer (`toChaseSettings`) i szkic klienta (`chaseEffectiveLanes` w `shared/chase-drive.ts`, `sceneLanes` w `ChaseSetup.tsx`), więc linie pasów w `ChaseLayer.drawBandEditor` idą za uchwytami jezdni na żywo. Łata: `chase.lanes` (liczba MG, gasi flagę), `chase.lanesFromRoad: true` (powrót), `chase.role`; serwer zeruje `chaseLanes` przy nowym tle i zawsze na wbudowanej drodze (pole w UI zablokowane). „Prędkość startowa” to pole w mil/h krokiem gazu nad kolumną `chaseTempo` w Ruchu (`cpredSpeedMph` / `cpredMphToSpeed`). **Auto stoi środkiem pasa:** `chaseFreeSpot` z `lanes` daje środki pasów (od środkowego na zewnątrz), `settleChaseAfterSceneChange` po każdej zmianie geometrii (pas, liczba pasów, tło, kratka) przyciąga auta `chaseSnapToLane`, wzorzec stawia auta tak samo. Zamiar przy aucie NPC-a w kroku „Auta” to ten sam `VehicleIntent` co w menu auta (`className` / `labelClassName` — w oknie bez paska nagłówka menu). Granice pasów i rola mieszkają w `chase.ts` (re-eksport z `chase-drive.ts`) — `chase.ts` nie importuje `chase-drive.ts` (pułapka `testy`, cykl w `tsx`).
- **Autopilot aut NPC-ów: zamiar w `SceneVehicle.intent`, plan w widoku MG, jazda w `chaseTurnEnd` (20.11, etap 72e)** — wybór pedału i pasa to czysta funkcja `cpredChaseAutopilot` (`systems/cpred/chase-autopilot.ts`: przegląd trzech rund, koszt położenia względem celu, kary za zderzenie; położenia w kratkach wzdłuż drogi, pasy numerami), a zamiary i podpisy — rdzeń (`CHASE_INTENTS`, `chaseIntentNeedsTarget`, `chaseIntentLabel` w `shared/chase-drive.ts`). Serwer (`realtime/chase-autopilot.ts`): `autopilotPlan` składa wejście z `chaseObstaclesFor` (auta z prędkością i tym, co jeszcze przejadą w rundzie; piesi i przeszkody z prędkością 0) i zwraca `null`, gdy autopilot nie prowadzi (`pilotDrives`: hamulec sceny `Scene.chaseAutopilot`, zamiar `manual`, auto już jechało, wrak, silnik, utrata kontroli, kierowca gracza albo niezdolny, przeszkoda przed zderzakiem). **Ten sam plan** idzie do MG w `placedViews(…, { gm: true })` jako `SceneVehicleView.intent.plan` (tylko auto, którego kierowca ma turę — `activeDriverVehicle`) i jest wykonywany w `chaseTurnEnd` (tryb `pilot` w `planDrive` / `contactDecision`: taran tylko w cel „Taranuj”, reszta jak `auto`). Zamiar to tajemnica MG: `emitChase` wysyła graczom `playerVehicleView`, `placedView` (odpowiedzi zdarzeń) go nie niesie wcale. Widok zależy od tury, więc `applyTurnPointer` po zmianie wskaźnika woła `refreshChaseOnTurn` (liść `chase-crew.ts`). Zdarzenia MG: `chase:intent` (cel — inne auto `racing` tej sceny, „Trzymaj dystans” zapisuje `intentGapSq` = odstęp środków z tej chwili; auto z graczem za kierownicą — `PLAYER_DRIVES`) i `chase:autopilot` (`ChaseSettings.autopilot`). Klient: kokpit ma plan wybrany, póki MG nie ruszy krzyżaka (`HudVehicle`, stan `chosen`), tag „Autopilot” zamiast „Po ruchu”; zamiar w menu auta MG jedną listą (`VehicleIntent`), przełącznik „Autopilot” od 72f2 w nagłówku okna „Pościg” (`ChaseWindow.tsx`; ikona na pasku zniknęła). Nowy zamiar dopisuje się do `CHASE_INTENTS`, `placeCost` w `cpredChaseAutopilot` i listy w `VehicleIntent`.
- **Mapa kokpitu: duch auta, dopiski pod podpisami i dojazd (20.11, etap 72d2)** — **duch** liczy grupa „Pojazd” (`HudVehicle.tsx`: `chaseDriveStep` z tym samym `advance` co „Po ruchu”, miarka `ghostRuler`) i kładzie do `chaseStore.ghost` (`ChaseGhost`: auto, środek, pas, miarka) tylko wtedy, gdy kokpit przyjąłby ruch; `MapArea` przekazuje go `MapRenderer.setChaseGhost` → `ChaseLayer.setGhost` (pas docelowy `laneGlow`, grafika auta z `GHOST_ALPHA`, miarka). Nikt poza kierowcą go nie dostaje — żadnego zdarzenia gniazda. **Dopiski** (prędkość aut, „N m · za N tur” przeszkód) liczy `chase-map-notes.ts` (`chaseMapNotes`, auto patrzącego `chaseViewerVehicle`; CP RED wolno tu, nie w `map/`) i podaje gotowe zdania `setChaseNotes`; podpis i dopisek stawia `placeCaption`. **Dojazd:** `ChaseLayer.setVehicles` / `setObstacles` zaczynają dojazd każdego węzła, który zmienił miejsce (`glides`, klucze `v:` / `o:`, `DRIVE_GLIDE_MS`), `followFrameShift` rozkłada przesunięcie drogi na `FRAME_GLIDE_MS` i przejmuje dojazdy z ostatnich `FRAME_SYNC_MS`. Figury w fotelach stawia renderer w fotelach auta takiego, jakie widać (`seatedTokenAt`, te same wzory co `seatPosition` serwera), a kamerę gracza prowadzi `setFollowedVehicle` klatka po klatce (`panBy` zniknęło). Nowy węzeł drogi, który ma dojeżdżać, dostaje własny prefiks w `glides`; nowy dopisek — pole w `ChaseMapNotes`.
- **Auto o prędkości 0 stoi na drodze jak przeszkoda; dwa pasy tylko po Gwałtownym skręcie (20.11, etap 72d1)** — w `driftObstaclesRound` przeszkoda, która dojedzie do zderzaka auta z `speed === 0`, staje przy nim **bez** `blockingId` i bez zderzenia (auto bez kontroli też — oba stoją); w `startChaseRound` auto cofające się bez tury staje przed takim autem bez pytania. Odpowiedź na to, co stoi przed zderzakiem, ma trzy wybory (`CHASE_OBSTACLE_CHOICES`: `swerve`, `stop`, `ram`), wspólny przebieg Manewru w `answerWithManeuver` (`chase-obstacles.ts`) dla przeszkody i stojącego auta; udane `stop` zeruje prędkość i zdejmuje `blockingId`. Udany Gwałtowny skręt z `vehicle:maneuver` zapisuje `SceneVehicle.swerveRound`, a `vehicle:drive` przyjmuje `laneDelta` ±2 (`ChaseLaneDelta`) tylko w tej rundzie (`SWERVE_NEEDED`); widok niesie `swerveReady` i `nitroArmed` (`placedViews` czyta Akcję tury aktywnego kierowcy). Nowa odpowiedź na przeszkodę dopisuje się do `CHASE_OBSTACLE_CHOICES`, `readObstacleChoice` i `BLOCKER_CHOICES` (klient).

- **Wyścig rundy pościgu: `realtime/chase-race.ts`, stan w `Scene.chaseRace` (20.11, etap 72c)** — hak `advanceTurn` zaraz po `startChaseRound` woła `startChaseRace` (raz na rundę: stan `{ round }` bez `race`); kierowcy to auta `racing` z silnikiem, nie wraki, z kierowcą zdolnym i w kolejce, a kto rzuca, mówi `cpredRaceRollers`. NPC (także bot i figura bez karty) rzuca od razu `rollRaceFor` (planer z karty albo czyste 1k10 — `cpredRaceRollMode`), gracz dostaje wezwanie `createCheckCall` z adresem `chaseRace: { sceneId, round, vehicleId }` po białej liście (PT 10 tylko u słabego kierowcy — `cpredRaceWeakDriver`). Gdy ktoś czeka, wskaźnik staje na `{ round, activeCombatantId: null }`, a runda rusza z `settleRace` przez `provideRaceResume` → `resumeAfterChaseRace` (`combat-actions.ts`: świeży budżet, `runTurnStart`, `passForfeitedTurns`). Rozliczenie kubka — `settleChaseRaceRoll` w `character-rolls.ts` (adres tylko z zapisanego wezwania); MG: `chase:race-roll`, `chase:race-skip`, a „Następna tura” przy czekającym Wyścigu woła `skipChaseRace`; `combat:end` — `cancelChaseRace`. Zryw idzie do `SceneVehicle.raceBonus`, porażka słabego kierowcy pisze `lostControl` i prędkość −10 **wprost** (nie `loseControl`, który przy starym wskaźniku pojechałby autem od razu). Odczyt stanu (`readRaceState`, `chaseRaceWaitView`, `chaseRacePaused`) mieszka w liściu `chase-offstage.ts`, bo czyta go widok sceny (`ChaseSettings.race`). Karta `chaserace` idzie `broadcastRedactedChatMessage` — rozbicie rzutu NPC-a przycina `redactChatMessage`. Nowa rzecz, która ma się dziać „po Wyścigu”, wpina się w `settleRace`, nie w `advanceTurn`.
- **Jazda etapu 72 na serwerze: `realtime/chase-drive.ts` (19.11, etap 72b1)** — `vehicle:drive` (pedał, `laneDelta` −1/0/+1, `onContact` `ram`/`slow`): najpierw `planDrive` (pas, `cpredDriveAdvance`, zderzenie: odcinek ruchu **i** sonda styku `TOUCH_PROBE_SQ` przed zderzakiem), zderzenie bez wyboru wraca jako `{ moved: false, contact }` **zanim** cokolwiek pójdzie z budżetu; potem Akcja Ruchu (`{ kind: 'move' }`, tylko pedał albo pas), Test zwykłej jazdy (do 72c) i `executeDrive` (`speed`, `movedRound`, `driveWithContacts(..., { free: true })` — wzdłuż bez przycięcia do sceny). Koniec tury bez „Jedź” — `chaseTurnEnd` (hak `advanceTurn`), auto bez kontroli — `lostControlDrive` (1k6), utrata kontroli z dowolnego miejsca — `loseControl` (prędkość −10 od razu; w `chase-obstacles.ts`, który nie może importować `chase-drive.ts`, wprost `cpredLostControlSpeed`). Początek rundy — `startChaseRound` (prędkości, auto kadru, sztywne przesunięcie, auta bez tury, przeszkody z `pursuit`, odpadanie); raz na rundę pilnuje `Scene.chaseRace.round` (`chaseRoundOf` w `chase.ts`), prędkość pościgu to `Scene.chasePursuitSpeed` (`null` poza walką — tak widok i bieżnia poznają „walka trwa”). Start i koniec walki zerują stan przez `resetChaseCombat` w liściu `chase-offstage.ts` (tracker nie może importować `chase-drive.ts`). Pomocnicze kierowcy (`driverOf`, `requireOwnDriver`, `requireControllable`, `requireRamLeft`, `driveWithContacts`) mieszkają w `chase-drive.ts`, a `chase-driving.ts` (silnik, Nitro, Manewry, ręka MG, przywracanie, ucieczka) importuje je stamtąd — nie odwrotnie. Widok: `lane`, `maxSpeed`, `raceBonus`, `moved`; `speed` w walce trwała, poza walką zapowiedź startowej (`cpredStartSpeed`); `ChaseSettings`: `lanes` (ustalone przez serwer), `role`, `anchorId`, `pursuitSpeed`, `shiftSq`. `chase:move` gracza w walce odmawia `USE_COCKPIT`. Kokpit to grupa „Pojazd” w lewej belce (`HudVehicle.tsx`, od 72b2 — umowa na górze `ui`); menu auta nie ma już pozycji „Jazda”. Stare sceny przyciąga do pasów `snapChaseVehiclesToLanes` przy starcie serwera.
- **Model jazdy etapu 72: geometria w rdzeniu `shared/chase-drive.ts`, liczby w `systems/cpred/chase-drive.ts` (19.11, etap 72a)** — rdzeń (bez liczb CP RED): pasy (`chaseLaneCentre`, `chaseLaneOf`, `chaseLaneSpanPx`, `chaseLaneTarget` — −1 to „Pas wyżej”, w stronę `road.from`; `chaseSnapToLane`; liczba pasów `chaseDefaultLanes` z `CHASE_ROADS[].lanes` albo `round(kratki jezdni / 4)`), krok ruchu `chaseDriveStep` (odcinek `from → to` do `chaseFirstContact`, wzdłuż bez przycięcia do sceny), kadr (`chaseAnchorShift` w kratkach wzdłuż, `CHASE_ANCHOR_FRACTION` 0,3 od tylnej krawędzi przy `pursue`, od przedniej przy `flee`; `chaseAnchorVehicle` — wskazane przez MG, auto drużyny z kierowcą, auto drużyny, najszybsze) i prognoza `chaseObstacleEta` (rundy z `roadSqPerRound`, które liczy system). System: pedały (`cpredPedalSpeed`, `cpredPedalProblem`, kroki `CPRED_GAS_STEP` / `CPRED_BRAKE_STEP`), `cpredSpeedMph` (×5 dla każdego pojazdu, decyzja MG 19.11), `cpredDriveAdvance`, Wyścig (`cpredRaceRollers` — jedno auto: rzuca tylko słaby kierowca; `cpredRaceBonuses`), słaby kierowca z Moto (`cpredSheetWeakDriver` czyta te same liczby co planer rzutu — nie licz progu ręką), `cpredLostControlMove` (RNG wstrzyknięty), „Zwolnij za nim”. Od 72b1 serwer jeździ tym modelem (wpis wyżej); `driftChaseRound` usunięty, `chase-budget.ts` zostaje tylko dla „kierowca bez Biegu” (`noRun`), a `cpredDrivingTestNeeded` — do 72c.
- **Wzorzec mapy od 70f: obszar straży figury, „Poza Siecią” i „Sterowane z Sieci” (14.11, etap 70f)** — `zones[].figure` (klucz figury wzorca; najwyżej jeden obszar na figurę, inaczej rdzeń odmawia całego wzorca) zakłada `DefenseZone.tokenId` z PW 0 na strefie — jak `zone:create` z `tokenId` w 70d, PW liczy karta figury; `zones[].netExcluded` → `DefenseZone.netExcluded`; `walls[].netControlled` (tylko otwory) → `Wall.netControlled`. `cpredTemplateProblems` pilnuje, że obszar straży stoi na figurze z ikoną wieżyczki albo drona i nie jest urządzeniem węzła (figurę wycisza w Sieci jej własne urządzenie). Wpis obszaru, który ma strzelać sam, to stanowisko z `effects.fires` (`defense.automatyczna-wiezyczka`, w próbce `defense.grzechot` — od 70f też z `fires`): wpisy dronów nie strzelają same. Węzły Architektur wzorców noszą nazwy rodzajów Sieci ze sceny („Monitoring”, „Obrona…”, „Instalacje”), a wieżyczka stoi w innym węźle niż zamek, który otwiera drogę do jej celu.
- **Klik gracza w podłoże najpierw pyta mapę o strefy — `MapRenderer.onWalkZoneAsk` (13.11, etap 70d, 66e pkt 3)** — `walkTo(worldX, worldY, options?)` (`WalkClickOptions`: `screen` — punkt klienta kliknięcia, `zoneWaived` — „Wejdź mimo to”) woła hak dwa razy: z `route: null` przed `walkRefusal` (klik w zauważoną strefę pyta także w cudzej turze) i z trasą marszu po planie i potwierdzeniu pasa. `true` znaczy „otworzyłem pytanie” — marszu nie ma, a `walkTarget` zostaje, więc `walkToWaived` przechodzi przez potwierdzenie bez drugiego kliku. Rdzeń mapy nie wie, co to strefa: regułę ma `MapArea` (`zonesOnWalk`, sekcja `siec`). Narzędzie „Strefy bronione” stawia od 70d same systemy środowiskowe, a `mapToolStore.zoneGuard` (obszar straży z menu figury) zdejmuje każda zmiana narzędzia.
- **Wzorzec mapy od 66e: światła, zamki, otwory z kluczem, strefy i pojemniki w tej samej transakcji (07.11, etap 66e)** — rdzeń `readSceneTemplate` zna `lights` (środek w kratkach, granice z `sanitizeLightPatch`, promienie przez `orderLightRadii`), `walls[].key` (tylko otwór z dwóch punktów; powstaje osobnym `tx.wall.create`, bo jego id wskaże urządzenie „drzwi”) i `walls[].lockRule` (nieprzejrzany obiekt → CP RED `cpredTemplateLockRule` → `Wall.lockRule` z pustą listą prób), `zones` (prostokąt w kratkach, `hidden` i `armed` domyślnie `true`, PT `null` = z wpisu, `system.entryIds` z alternatywami — strefa bez znanego wpisu `netDefense` nie powstaje, id idzie do `missing`) i `containers` (karta `createContainerSheet` + figura z grafiką rodzaju bez stosu; `system`: `lock`, `dv`, `skills`, `keyHolder` = klucz figury, która dostaje wiersz `cpredKeyRow`, `items` z alternatywami → `purchasedSheetRow`, `eddies`). Urządzenie węzła to **dokładnie jedno** z `figure` / `zone` (rodzaj `environment`, id `tpl-zone-<klucz>`, wiązanie wraca w `built.zones` i trafia do `DefenseZone.architectureId/floorId/deviceId`) / `wall` (rodzaj `door` z `wallId`). Kolejność w transakcji: figury → ściany → światła → pojemniki → Architektury → strefy → gniazda → notatki. NPC wzorca niesie gotówkę w `system.eddies`. **Ukryta figura z kartą nie bierze PT od MG** — jej PT zauważenia to rzut Skradania (58d), więc wzorzec stroi ukrytą kamerę ZW + Skradanie, a pola `figures[].spotDv` nie ma. `cpredTemplateProblems` pilnuje kluczy stref i otworów, zamków (PT ze skali, znane Umiejętności), pojemników i podwójnych wpięć.
- **Z fotela wysadza tylko przeciągnięcie — lądowanie bez `dragged` dostaje `IN_VEHICLE` także od MG (07.11, zaległość z 04.11)** — `performTokenMove` przepuszcza figurę w fotelu (`sceneVehicleId`) tylko z ręki MG (`hand`, nie `judged`), a jej lądowanie (`final`) musi mieć `dragged` — marsz klikiem MG idzie przez te same klatki `token:move` i bez tego wysadzał NPC-a na jezdnię. Klient: `WalkOrder.startWalk` przy figurze w fotelu pyta `onWalkApprove` (`token:walk`) także u MG, więc odmowa „przeciągnij ją na jezdnię” przychodzi przed pierwszym krokiem. Nowa droga ruchu figury, która ma wysadzać z auta, wysyła lądowanie z `dragged: true` (jak `onDragEnd` i ruch grupy).
- **Gwałtowny skręt z menu omija przeszkodę przed zderzakiem — `passObstacleAhead` (06.11, zaległość 66d)** — `vehicle:maneuver` po udanym Manewrze `CPRED_OBSTACLE_MANEUVER_ID` woła `passObstacleAhead` (`chase-obstacles.ts`): `firstChaseContact` pół kratki przed przód auta (kierunek z `chaseHeadingDeg`), a trafiona przeszkoda MG idzie przez `letPast` jak po pasku (znika, beton zostaje z autem na liście `passed`), na czacie „Gwałtowny skręt — omija: …”. Auta i piesi przed zderzakiem są pomijani. Inny Manewr, który ma coś robić z przeszkodą przed zderzakiem, wpina się w tę samą gałąź `vehicle:maneuver`.
- **Zmiana układu foteli przesadza figury przy starcie serwera — `reseatChasePassengers` (06.11, zgłoszenie MG „kierowca siedzi na masce”)** — `x`, `y` figury w fotelu są zapisane w bazie, a `carryPassengers` (`realtime/chase.ts`) woła tylko ruch auta. Po zmianie `VEHICLE_LAYOUTS` (06.11: furgony za kabiną) figury w stojącym aucie, np. we wraku, zostawały na starym miejscu, a kółka foteli rysowały się już z nowego układu. `buildApp` po `backfillFleetVehicles` woła `reseatChasePassengers(prisma)` — każde auto z pasażerami przechodzi przez `carryPassengers` (fotel, którego układ już nie ma, wysiada na miejscu). Nowa rzecz, która zmienia położenie fotela bez ruchu auta, nie potrzebuje własnej migracji — wystarczy restart serwera. Test: `chase.test.ts` („start serwera przesadza figury…”).
- **Furgon to bryła z wyglądu, nie tylko z liczby foteli — `CpredVehicleStats.van`, układ `van-6` (06.11, zlecenie MG)** — model z `"van": true` w `vehicle-models.json` daje wpisowi `VehicleEntry.van`, a `cpredVehicleFromCatalog` przenosi to do liczb auta (`system.van`, przeżywa łaty MG i Tabor). `vehicleBodyFor(bike, seats, van)` daje bryłę 3×7 także przy sześciu fotelach, a `vehicleLayoutFor('van', n)` wybiera `van-6` (trzy rzędy) albo `van-8`. Rzędy furgonów zaczynają się na 0,33–0,36 długości, za kabiną — grafiki MG mają przednią szybę między 0,2 a 0,45. **Nowy układ foteli sprawdzaj na grafikach w skali bryły** (fotel = koło 1 kratki), nie na liczbach: obrazek ma długość bryły, więc `y` fotela to ułamek wysokości pliku. Furgony MG mają 6 foteli (zasada domowa), 8 daje dopiero Ulepszenie foteli.
- **MG zdejmuje auto z pościgu — `chase:escape`, „Ucieka” w menu auta (05.11, zaległość 66c, decyzja MG)** — `chaseEscapeEvent` (`chase-driving.ts`) robi to, co wyjazd przednią krawędzią w `driftChaseRound`: `status: 'escaped'`, zdjęte `blockingId` (także stojących aut, które na nie czekały), figury z foteli wychodzą z kolejki (aktywna oddaje turę jak w `combat:remove`), `emitSceneTokensToPlayers` chowa załogę, czat „Ucieka — odpada z pościgu”. Auto zostaje w miejscu; „Przywróć do pościgu” (`chase:restore`) je cofa. Nowe zdarzenie auta idzie też do macierzy `campaign-isolation.test.ts`.
- **Otarcie to nie zderzenie — `GRAZE_FRACTION` w `chaseFirstContact` (05.11, zaległość 66c)** — bryły, które przez cały odcinek w przeszkodzie zachodzą na siebie w drugiej osi (nie tej, w której się czołowały) o mniej niż 0,1 połowy jadącego, tylko się mijają (auto szerokości 3 kratek: 0,15 kratki). Głębokość liczy się po całym odcinku `[wejście, min(wyjście, 1)]`, nie w chwili zetknięcia — skośny wjazd od rogu, który kończy się głęboko, dalej jest zderzeniem. Jedna funkcja dla dryfu, taranowania, paska „Zderzenie” u klienta i przeszkód.
- **Wrak za autem szuka wolnego miejsca — `chaseFreeSpotPastVehicle` (05.11, zaległość z 04.11)** — `pushVehicleBehind` (`chase-ram.ts`) nie stawia już auta wprost za tylnym zderzakiem (`chaseObstaclePastVehicle`), tylko cofa je dalej za każde auto (`racing`/`wrecked`), na które by wjechało; położenie w poprzek zostaje, więc auto z sąsiedniego pasa nie przeszkadza. Za tylną krawędzią zdejmie je dryf następnej rundy.
- **Grafika auta trzyma długość bryły; podpis figury z górnej połowy auta stoi nad nią (05.11, zaległości z 04.11)** — `ChaseLayer` skaluje obrazek `length / texture.height` i najwyżej zwęża go w poprzek do szerokości bryły (furgon 93×196 w bryle 3×7 był 0,7 kratki krótszy). `TokenNodeCtx.captionAbove` (`seatCaptionsAbove` w `map-area/useMapTokens.ts`): figura w fotelu, której środek leży nad środkiem auta, ma podpis nad oprawą (`anchor 0.5, 1`) — pod nią stoi fotel obok albo rząd za nią. `pushTokens` słucha też `useChaseStore`.
- **Stan kierowcy w fotelu odświeża auta z `emitTokenUpsert` — liść `realtime/chase-crew.ts` (05.11, zaległość ramy pościgu)** — `driverCapable` czyta stany figury w fotelu 0, a stany zmienia wiele dróg (rany z karty przez `syncWoundStatuses`, obrażenia, `token:update` MG, efekty tury). Każda kończy się `emitTokenUpsert`, więc tam stoi `refreshChaseForDriver` (pomija upserty z `moved` — dryf rozsyła auta sam). `tokens.ts` nie importuje `chase.ts` (cykl), dlatego `chase.ts` podaje `emitChase` przez `provideChaseEmitter` przy ładowaniu modułu. Nowa droga zmiany stanów figury nie potrzebuje własnego `emitChase`, o ile kończy się `emitTokenUpsert` bez `moved`. Test: `chase-driving.test.ts` („stan kierowcy z ręki MG…”).
- **Wbudowana droga może mieć długą pętlę — `ChaseRoadPreset.strip` (05.11, „Neonowa ulica”, zlecenie MG)** — tło (`url`) to wtedy stopklatka sceny (pierwsze 35 kratek pętli), a `ChaseLayer.setScene` przy jeździe w poziomie ładuje `strip` (`buildStripTexture`: kopia na płótnie, bo tekstury bieżni są niszczone, a tej z `Assets` nie wolno) i przewija ją w skali `background.height / texture.height` **bez przenikania szwu** — pętla jest zapętlona już w pliku. Jazda w pionie i własne mapy MG idą starą drogą (`buildSeamlessTexture`). Pętlę rysuje `tools/art/chase-neon-street.py` z map MG spoza repo (wysokość w kratkach = wysokość tła, szerokość ≤ 8192 px dla WebGL); nowa droga z pętlą to wiersz `CHASE_ROADS` z `extra: { height, strip }` i ten sam pas co w skrypcie. Test `chase-roads.test.ts` zwalnia drogę z pętlą z reguły „okres 32 + szew”.
- **Rama pościgu i auto bez kierowcy: `vehicleMotion` / `sceneMotion`, `chaseFrameTempo` tylko poza walką (05.11, decyzja MG; przepisane 21.11 po etapie 72)** — `vehicleMotion` / `sceneMotion` (`realtime/chase.ts`) to **jedyne** miejsce, które składa kierowcę (`control`: `driver` / `lost` / `none` — `driverCapable` figury w fotelu 0), drużynę (`party`: karta gracza właścicielem albo figura gracza w fotelu) i prędkość auta: w walce `SceneVehicle.speed` (od 72b1, dawne `momentum`), poza nią `cpredStartSpeed` z `startSpeed` auta albo `chaseTempo` sceny. Auto bez kierowcy albo ze zgaszonym silnikiem zwalnia o połowę na początku każdej rundy (`cpredCoastSpeed` w `startChaseRound`, poniżej `CPRED_COAST_MIN_SPEED` stoi). Rdzeń `chaseFrameTempo(tempo, auta)` (`shared/chase.ts`) został **tylko dla bieżni poza walką** (`ChaseLayer.tick`, `chase-driving.ts`): stojące auto drużyny zatrzymuje drogę, a bez auta drużyny droga stoi (24.11, wpis „Zatrzymane auto poza walką…”); w walce droga jedzie prędkością pościgu (`ChaseSettings.pursuitSpeed`, umowa „Jazda etapu 72 na serwerze”). **Nowa rzecz, która zmienia, czy auto jedzie (kierowca, silnik, stan figury w fotelu 0), musi skończyć się `emitChase`.** Dryf `driftChaseRound`, `startChaseMomentum` i `cpredVehicleSpeed` zniknęły w etapie 72 (72b1, sprzątanie 72g2).
- **Odgłos pościgu idzie za autem: warkot tylko w jadącym aucie, stojące słyszy ulicę (04.11, zlecenie MG)** — `chaseAmbienceFor` (`shared/music.ts`) podmienia u klienta `CHASE_AMBIENCE` (`car`) na `CHASE_STOPPED_AMBIENCE` (`street`), gdy słuchane auto ma `moving === false` (zgaszony silnik, pościg nie ruszył, wrak). Gracz słucha aut, w których siedzą jego figury; MG i gracz pieszo — aut drużyny (z `ownerCharacterId`), bez nich dowolnego auta. Inny odgłos MG gra bez zmian, a scena trzyma dalej `car`. `useSceneAmbience` czyta store'y wyłącznie selektorami zwracającymi prymitywy — hook siedzi w `App`, ruch figur nie może go przerysowywać.
- **Klik w auto pościgu: wolny fotel przed strzałem dla pieszego, prawy klik = menu; beton nie do rozbicia (04.11, piąta sesja, decyzje MG)** — `vehicleClickAt` (`map-area/chase-clicks.ts`): figura, która nie siedzi w żadnym aucie, klikiem w wolny fotel wsiada **przed** `shootVehicleAt`; z auta i w kadłub — strzał jak w 65d1. Prawy klik w podłoże idzie najpierw do `MapRenderer.onMapContextMenu` (world i client px, zwraca, czy zużyto) — `vehicleMenuAt` otwiera menu auta pod kursorem, dopiero potem renderer odwołuje cel marszu i odznacza. Nowa rzecz z menu na prawy klik poza figurą dopina się do tego samego haka. Przeszkoda z flagą `unbreakable` w `CHASE_OBSTACLE_PRESETS` (dziś Barykada, `chaseObstacleUnbreakable`) w `resolveRam` idzie do `crashIntoConcrete` (PUK 0, Rana Krytyczna jadących, przeszkoda z autem w `passed`, bez wezwania), a `letPast` jej nie kasuje; reszta przeszkód i kolczatka znikają po pierwszym aucie.
- **Załoga auta poza pościgiem nie istnieje dla gracza — `sceneVehicleOffstage` + liść `realtime/chase-offstage.ts` (04.11, etap 66c, decyzja MG)** — auto `behind` / `escaped` (odpadło za krawędzią albo stoi w rezerwie ze wzorca) chowa przed graczem także figury w swoich fotelach, poza tymi, które gracz prowadzi: `fetchSceneTokensFor` je pomija, a `emitTokenUpsert` wysyła je jak figurę w mgle (MG i kontrolujący). Taka załoga nie zakłada walki przez zauważenie (`eligibleFoes` w `foe-sighting.ts`) i `combat:start` pomija ją po cichu jak pojemnik; `combat:add` („Dołącz do walki”) zostaje ręką MG. **Przejście auta w ten stan i z powrotem odświeża listy graczy `emitSceneTokensToPlayers`** — robią to `driftChaseRound` (auto odpadło) i `chase:restore` (auto w rezerwie stało w kadrze, więc `carryPassengers` niczego nie rusza). Nowa droga, która zmienia `SceneVehicle.status`, robi to samo. **Wzorzec pościgu (66c):** tło może być wbudowaną drogą (`chaseRoadByUrl` w `readScene`, rozmiar z `CHASE_ROADS`, test „tło leży obok” szuka `/art/…` w `packages/client/public`), auto ma `status: 'racing' | 'behind'` (`SCENE_TEMPLATE_VEHICLE_STATUSES`), a figura — `statuses` (id stanów; serwer filtruje je `deps.ctx.statuses.ids`, nieznane idą do `missing` jako `status:<id>`, test `shared` sprawdza je z `data/public/cpred/statuses.json`).
- **Kreator pościgu i zakładka „Pościg” stoją na jednych sekcjach `ChaseSetup.tsx`; wbudowana droga to wpis `CHASE_ROADS` + plik w `public/art/roads/` (03.11, zlecenie MG; od 19.11 jedyna to Neonowa ulica)** — „Utwórz → Pościg” otwiera `ChaseWizard` (`sceneStore.chaseWizardOpen`; Tło → Droga → Auta → Gotowe), a Edycja sceny pościgu startuje na zakładce „Pościg” z tymi samymi sekcjami (`ChaseRoadPicker`, `ChaseRoadSection`, `ChaseDriveSection`, `ChaseGridSection`, `ChaseVehiclesSection`) — nowe pole pościgu dopisuje się tam raz. Wszystko poza autami pisze do szkicu sceny (`patchDraft`); kreator zapisuje szkic przy wejściu w „Auta” i przy zamknięciu, bo auta stawia serwer w **zapisanym** pasie (zakładka blokuje „Na drogę” przy niezapisanej drodze). **Nowa droga wbudowana:** grafika w `public/art/roads/` (długa pętla `strip` jak `tools/art/chase-neon-street.py`; skrypt `chase-roads.py` z czterema drogami z asfaltu CC0 MG usunął 19.11, etap 72a) i wiersz w `CHASE_ROADS` (`shared/chase-roads.ts`) z tym samym pasem jezdni i **liczbą pasów zgodną z namalowanymi liniami** (`lanes`, etap 72); serwer przyjmuje tło spoza uploadów **tylko** z tej listy (`chaseRoadByUrl` w `scene:update`, rozmiar z listy, nie z drutu). **Uchwyty pasa:** `sceneStore.chaseBandEdit` włącza zakładka/krok „Droga” → `MapRenderer.setChaseBandEdit` → `ChaseLayer.setBandEdit` (przyciemnienie poza pasem, uchwyty co 6 kratek, podgląd do puszczenia), krawędź liczy czysta `chaseRoadWithEdge`, a wynik idzie `onRoadBandChange` → `patchDraft`. **„Na drogę” liczy `chaseFreeSpot`** (sąsiedni pas, potem wzdłuż jezdni) — także karta pojazdu. **Kadr obok okna:** `useFrameBesideWindow` → `sceneStore.requestFrame` → `MapRenderer.frameScene(inset)`; `underflow: 'center'` w pixi-viewport centruje po `worldWidth`, nie po granicach `clamp`, więc `applyCameraBounds` poszerza oba o `frameInsetPx`, a zamknięte okno oddaje je `requestFrame(0, false)`. `Segmented` wydzielony do `components/Segmented.tsx`.
- **Stojące auto przed zderzakiem to blokada jak przeszkoda — `SceneVehicle.blockingId`, `chase:vehicle-answer` (03.11, przegląd pościgu; przepisane 21.11 po etapie 72)** — blokadę zakłada `startChaseRound` (`realtime/chase-drive.ts`): auto, które na początku rundy cofa się bez tury (wolniejsze od pościgu) i dojedzie do auta z kontrolą, staje przed nim, a tamto dostaje `blockingId` i wybór (auto o prędkości 0 — bez pytania, umowa 72d1; bez kontroli — `resolveRam` + `pushVehicleBehind`). `obstaclePendingFor` blokuje nim `vehicle:drive` (`OBSTACLE_PENDING`), widok niesie `blockingVehicleId`, gracz odpowiada w grupie „Pojazd” i pasku `useObstacleNotice`. **Auto, które coś zostawia „za sobą” po zderzeniu, przestawia `pushVehicleBehind` (`chase-ram.ts`).** **`moveSceneVehicle` po przesunięciu zwalnia wszystko, co czekało przed tym autem (`releaseBlocking`)** — nowa blokada dopisuje się tam; ucieczka i wypadnięcie z kadru zerują `blockingId` czekających.
- **Ulepszenia pojazdu: układ foteli, PUK i liczniki Nitro/kolczatki (03.11, przegląd ulepszeń)** — `vehicle:update` przelicza układ i bryłę z foteli po ulepszeniach, chyba że łata **zmienia** `layout` (albo `widthSq`/`lengthSq`) względem obecnego — okno MG wysyła je zawsze, więc wartość równa obecnej to „nie ruszałem”. Bieżące PUK po zmianie listy ulepszeń liczy `cpredVehicleHpAfterUpgrades` (Wzmocniona konstrukcja ±20, wrak zostaje wrakiem, demontaż najniżej 1): woła je `cpredVehiclePatch`, gdy łata nie niesie `hp`, `syncFleetVehicles` (Tabor) i okno MG przy „Zamontuj”/„✕” (bo jego łata niesie `hp`). **Nowa droga, która zmienia `upgrades`, przesuwa PUK tą funkcją.** Liczniki `SceneVehicle.nitroUsed`/`spikesUsed` zeruje wyłącznie `vehicle:refill` (MG, `chase-driving.ts`); widok niesie `refillable`. Broń pokładowa, której broni nie zna katalog, wypada z paska po cichu (`cpredMountWeaponRows`) — MG widzi ją w `cpredMissingMountWeapons` (klient: `missingMountWeaponsText` w `chase-mounts.ts`, okno pojazdu i menu auta).
- **Wzorzec zwykłej mapy: ściany, osłony, gniazda i Sieć idą tą samą transakcją co figury (31.10, etap 66b)** — rdzeń (`readSceneTemplate`) zna `dark`/`darkSightM`/`explore`/`partySight`, figurę z `key`/`glyph`/`facing`/`visionRange`, `walls` (łańcuchy punktów w kratkach → odcinki `Wall`), `covers` (prostokąt w kratkach, `typeId: generic`), `accessPoints` (klucz Architektury, domyślnie ukryte) i `system` całego wzorca; CP RED czyta `system.net` (`readCpredTemplateNets`, `cpredTemplateNetArchitecture` — urządzenie to figura po kluczu, rodzaj z `NET_DEVICE_KIND_BY_GLYPH`, `on: false` → `runtime.devices`, wynik przez `validateNetArchitecture`) i dodatki karty NPC-a (`readCpredTemplateNpcExtras`, `cpredTemplateNpcFinish` — wiersze plecaka, Wartość bojowa). **Architektury powstają po figurach** (id urządzenia to id figury), gniazda po Architekturach. **Punkt figury we wzorcu to środek kratki**; serwer stawia figurę poza autem lewym górnym rogiem o pół kratki wcześniej. Test `shared` woła `cpredTemplateProblems` i buduje każdą Architekturę z każdego wzorca z repo — klucz figury bez ikony urządzenia albo gniazdo bez Sieci pada w CI. Nowy rodzaj danych sceny (światła, dym, strefy bronione) to pole w `SceneTemplate` + gałąź w `instantiateSceneTemplate`, dane systemu — w `system`.
- **Sceny przykładowe to katalogi `data/public/scenes/<id>/` z `scene.json` — rdzeń `shared/scene-templates.ts`, CP RED w `systems/cpred/scene-template.ts`, serwer `realtime/scene-templates.ts` (31.10, etap 66)** — nowy wzorzec to nowy katalog (tło obok, adres `/public/scenes/<id>/…`), położenia w kratkach, auto to `catalogIds` z alternatywami + `upgrades`, NPC to statblok + sloty broni i pancerza z alternatywami (treść podręcznika nie wchodzi do repo). Test `shared` czyta każdy wzorzec z repo — zepsuty plik pada w CI. `scene:from-template` zakłada wszystko w jednej transakcji; nowa rzecz we wzorcu (światła, osłony, ściany) to pole w `SceneTemplate` + gałąź w `instantiateSceneTemplate`, nie osobne zdarzenie. **Katalog wzorców daje `sceneTemplatesRoot(config)`** (`server/scene-templates.ts`: `ServerConfig.sceneTemplatesDir` albo `<dataPublicDir>/scenes`, 04.11) — testy serwera biorą kopię scen z repo plus fiksturę `src/fixtures/scene-templates/test-poscig`, więc **wzorca z repo da się skasować bez przepisywania testów**; nowy test mechaniki wzorca stawiaj na fiksturze, test konkretnej sceny przykładowej — na jej id.
- **Przeszkody pościgu: wiersz `ChaseObstacle`, ruch i zderzenie w `realtime/chase-obstacles.ts` (31.10, etap 65e)** — rdzeń w `shared/chase-obstacles.ts` (rodzaje i `CHASE_OBSTACLE_PRESETS` z grafikami, `chaseObstacleSpawnCentre`, `chaseObstacleSweep` — **ruch względny** toru przeszkody i aut w rundzie, `chaseObstaclePastVehicle`, `chaseSpikesCrossed`), liczby CP RED w `systems/cpred/vehiclecombat.ts` (`CPRED_OBSTACLE_MANEUVER_ID`, `CPRED_SPIKES_DV`/`_DAMAGE`, `cpredVehicleSpikesLeft`, `cpredSpikesAffect`). Zdarzenia: `chase:obstacle-spawn` (MG, tylko w walce — `OBSTACLE_COMBAT_ONLY`), `chase:obstacle-remove`, `chase:obstacle-answer` (kierowca albo MG: `swerve` / `ram`), `vehicle:spikes` (Akcja kierowcy, `SceneVehicle.spikesUsed`). **Dryf przeszkód to `driftObstaclesRound` wołane z `driftChaseRound` po autach** z mapą `from → to` każdego auta w kadrze — nowa rzecz, która rusza auta na początku rundy, musi tę mapę uzupełnić. Przeszkoda czekająca na kierowcę ma `blockingId` (`SetNull` przy zdjęciu auta), jedzie przy zderzaku i blokuje `chase:move` gracza (`OBSTACLE_PENDING`); minięta albo ocalała po zderzeniu znika (`letPast`), kolczatka — po pierwszym aucie, które na nią wjedzie (decyzja MG z 04.11.2026); `passed` trzyma auta, na których przeszkodę wypuszczono. Kolizja w jeździe kierowcy: `chaseObstaclesFor` daje pudełka `obstacle:<id>` (`obstacleBoxId`, bez kolczatek), `resolveRam` zna rodzaj `obstacle` (`ramObstacle`: 6k6 w PW bez „Cofnij”), a `driveWithContacts` po każdym odcinku woła `crossSpikes`. Kolczatka bije w słaby punkt przez `rollRamDamage(…, { weakSpot: true })` — znacznik `damage.system.vehicleWeakSpot` stawia **tylko serwer** i czyta go `rollAimedAtWeakSpot` w `damage.ts`. Widok: `ChaseObstacleView` jedzie w `chase:sync.obstacles` (całe do wszystkich) i `state:sync.sceneObstacles`; zmiana przeszkody kończy się `emitChase`. Klient: `useChaseStore` (`obstacles`, `armed`, `palette`, `obstacleMenu`), rysunek pod autami w `ChaseLayer.drawObstacle`, od 72f2 okno „Pościg” MG (`ChaseWindow.tsx` — rodzaj, pas, odległość; paleta na pasku i klik w drogę zniknęły), klik MG w przeszkodę (`obstacleClickAt`) otwiera menu `ChaseObstacleMenu`, pasek kierowcy `useObstacleNotice` (temat `obstacle`), przeszkody w pytaniu „Zderzenie” (`chaseObstacleAhead`). Menu auta i przeszkody mają `z-index` nad kolumną komunikatów (`.context-menu.chase-menu`).
- **Manewr i taranowanie: zderzenie liczy rdzeń, rozstrzyga `chase-ram.ts` (31.10, etap 65d2)** — geometria w `shared/chase.ts` (`chaseFirstContact` — pierwsza przeszkoda na drodze `from → to`, metoda płyt, auto stojące przy przeszkodzie wjeżdża w nią od razu; `chaseHitsWithFront` — Pług). **Nowa droga, która przesuwa auto w walce, pyta `firstChaseContact` (`realtime/chase-ram.ts`) i bez zgody na taranowanie staje przed przeszkodą** — tak robi `chase:move` (`driveWithContacts` w `chase-driving.ts`, flaga `ram` z klienta) i dryf (`driftChaseRound`, bez obrażeń). Przeszkody to `chaseObstaclesFor`: auta w kadrze (także wraki) i jawne figury spoza foteli z kartą albo PW — przeszkody 65e dopisuje się tam. Zderzenie rozstrzyga **wyłącznie** `resolveRam` (log „Taranowanie”, Unik pieszego `rollServerSkillTest`, kości jako karta obrażeń + `applyDamageRollTo`, Rana przez `giveCriticalInjury` z `damage.ts`). Klient pyta tą samą geometrią (`chaseObstacleAhead` w `client/src/chase-ram.ts` → pasek „Zderzenie”). Manewr: `vehicle:maneuver` / `vehicle:maneuver-call` w `chase-driving.ts`, wezwanie w `SceneVehicle.maneuverCall`, lista i podpisy PT w widoku (`maneuvers`, `maneuverCall`), reguły w `systems/cpred/vehiclecombat.ts` (`cpredManeuversFor`, `cpredRamOutcome`).
- **Zdarzenia auta poza `vehicle:drive` mieszkają w `realtime/chase-driving.ts`; kierowca nie ma Biegu (31.10, etap 65c; przepisane 21.11 po etapie 72)** — `chase-driving.ts` trzyma `chase:move` (od 72b1 w walce tylko MG — gracz dostaje `USE_COCKPIT`; poza walką kierowca ciągnie auto myszą, `driverDragLimit` (`map-area/chase-clicks.ts`) → `MapRenderer.vehicleDragRule`), `vehicle:engine`, `vehicle:nitro`, `vehicle:refill`, `chase:restore` / `restoreToChase`, `chase:set-speed`, `chase:anchor`, `chase:escape`, `vehicle:control`, Manewry i `callManeuver`. Liść `realtime/chase-budget.ts` zostaje z dwiema funkcjami: `drivingMoveBudget` (tura kierowcy w całych Akcjach Ruchu, `metresPerMove: 0`, `noRun` — umowa „kierowca bez metrów” w `tura`; tracker nie może importować `chase.ts`) i `drivesMovingByHand` (kierowca jadącego auta bez złącz — `CpredAttackContext.drivingMoving`, kara za strzał i rzut liczona w `planCpredAttack` przez `cpredDrivingAttackModifier`, zasada domowa 21.11). Widok auta buduje wyłącznie `placedViews` / `placedView` (`realtime/chase.ts`). Budżet `Ruch / CHASE_MOVE_PER_SQUARE`, dryf i ich funkcje (`chaseMoveSquares`, `chaseDriftSquares`, `chaseDriftedCentre`, `chaseReturnCentre`, `cpredVehicleChase`) usunięte w 72g2 — jazdę w walce opisuje umowa „Jazda etapu 72 na serwerze”.
- **Scena pościgu: `Scene.kind = 'chase'`, auta to `SceneVehicle`, figura w fotelu ma prawdziwe `x`, `y` (30.10, etap 65b)** — rdzeń w `shared/src/chase.ts` (`ChaseSettings` w `SceneView.chase`, `vehicleSeatCentre`, `clampChaseVehicle`, `seatAtPoint`), serwer w `realtime/chase.ts`. **Każdy ruch auta przelicza figury z foteli i zapisuje je jak ruch** (`carryPassengers` → `emitTokensById(…, { moved: true })`), więc zasięg, linia strzału i boty nic o autach nie wiedzą — nowa droga, która przesuwa auto, idzie przez `moveSceneVehicle`. Fotel to `Token.sceneVehicleId` + `vehicleSeat` (`SetNull` przy zdjęciu auta), w `TokenView.vehicleSeat` zawsze, także `null`. Figura w fotelu: `token:move`/`token:walk` → `IN_VEHICLE`, wyjątek tylko ręka MG (`performTokenMove({ hand: true })` z `tokenMoveEvent`, potem `settleSeatAfterGmDrop`); **od 21.11 także nowa figura z `token:create`** (portret z panelu „Postacie”) — `settleSeatAfterGmDrop(…, dropCentre)` z punktem upuszczenia, bo pole po przyciągnięciu do kratki mija fotel. Zmiana pojazdu w kampanii przesadza auto i fotele sama — `emitVehicleUpsert` woła `refreshVehiclePlacement`, a `emitVehicleGone` — `refreshChaseScenes`; zmiana sceny (rodzaj, kierunek, pas, tło, kratka) — `settleChaseAfterSceneChange` w `scene:update`. Lista aut jedzie `chase:sync` per widz (gracz bez `behind`/`escaped`) i w `state:sync.sceneVehicles`. Klient: bieżnia i auta w `map/ChaseLayer.ts` (pod figurami), klik w auto w `MapArea` (`vehicleClickAt`: wolny fotel → `vehicle:seat`, reszta → `ChaseVehicleMenu`), ciągnięcie auta przez MG w `MapRenderer` (`vehicleGrab`).
- **Wspólny widok drużyny to przełącznik sceny — `Scene.partySight`, `scene:party-sight` (30.10, zlecenie MG)** — „Gracze dzielą się widokiem” w Edycja sceny → Widoczność (sekcja „Drużyna”, poza trybem „Otwarta”), **domyślnie wyłączony — także na scenach sprzed zmiany** (migracja `20261030120000_scene_party_sight`). Wyłączony: `tokenSharesVision` daje „samo” (`sharedVision: null`) figurze gracza tylko przy `partySight`, więc gracz patrzy wyłącznie własnymi figurami, a kolegę widzi dopiero, gdy go sam zobaczy; jawne `true` od MG działa na każdej scenie. **`sharesVision(token, linked, scene)` wymaga sceny**, a `toTokenView(..., scene)` wysyła `partyVision` tylko z nią (bez sceny klucz znika — rachunki geometrii nie zmieniają wartości u klienta); nowe miejsce, które buduje widok dla klienta, podaje scenę. Warunek w `fetchVisionTokens` (`vision.ts`) dalej jest kopią reguły. **Pamięć mapy gracza** (`PlayerExploration`, klucz scena + konto): serwer dopisuje wzrok gracza do pamięci drużyny i jego własnej naraz (`recordSight(prisma, scene, viewer, sight)`), a `explorationMaskFor(…, viewer)` / `emitExploration(…, { onlyUserIds })` dają graczowi własną, gdy scena nie dzieli widoku; MG i scena dzieląca widok — wspólną rozgłoską. Gracz bez wiersza zaczyna od czystej mapy (bez kopii pamięci drużyny w biegu — wniosłaby to, co kolega zobaczył chwilę wcześniej w tej samej pętli); dotychczasową pamięć drużyny migracja skopiowała każdemu członkowi kampanii. „Zapomnij” czyści obie; archiwum sceny niesie `partySight` i tylko pamięć drużyny. **E2E:** nowa scena ma `partySight = 0`; T3b włącza go w `createScene` przełącznikiem, T5b i T45 gniazdem MG (punkty kontrolne sprzed 30.10 mają go wyłączonego).
- **Urządzenie na mapie to figura z ikoną — `Token.glyph` i `TOKEN_GLYPHS` w `shared/tokens.ts` (28.10, zlecenie MG)** — osiem sylwetek (`camera`, `turret`, `drone`, `ground-drone` od 29.10, `mine`, `sensor`, `robot`, `terminal`; game-icons, CC BY 3.0, `client/public/icons/devices/<id>.svg`, atrybucja w `icons/ATTRIBUTION.md`) rysuje `TokenNode.updateGlyph` na grafitowym krążku w miejscu inicjału, z obwódką, PW, grotem i podpisem jak u każdej figury. **Strefa drona z kompendium rysuje tę samą sylwetkę na środku prostokąta (29.10): `netDefenseGlyph(wpis)` w `cpred/netscene.ts` (naziemny po nazwie wpisu → `ground-drone`, reszta dronów → `drone`), `pushZones` (`map-area/useSceneLayers.ts`) → `MapRenderer.setZones(zones, glyphs)`; dron bez Demona sam nie atakuje (s. 213, decyzja MG), karta strefy to mówi. System narzędzia stref wybiera się własną listą z ikonami `ZoneSystemPicker.tsx` (grupy według tabel, wieżyczka dla stanowisk z `fires`, kamera po nazwie, reszta trójkąt), nie `<select>` — w E2E `drawZone` klika przycisk „System obronny” i wiersz `option`.** **Ikona jest polem figury, nie pochodną Architektury Sieci** (decyzja MG: działa bez Sieci i nie zdradza, co jest podpięte) i jest **publiczna** jak `imageUrl` (`toTokenView` zawsze wysyła `glyph`, także `null`, bo klient scala widoki spreadem). Obrazek i ikona się wykluczają: „🖼 Zmień grafikę…” (`TokenImagePicker`) wysyła oba pola naraz, a gdyby przyszły oba, mapa rysuje ikonę. MG stawia urządzenie z sekcji „Urządzenia” w „Grafikach” (klik i klik na mapie albo przeciągnięcie; `TokenPlacement.glyph`, `token:create` z `glyph`). Kafelek w UI to `DeviceGlyph` (maska CSS). Nowy rodzaj: wpis w `TOKEN_GLYPHS` i `TOKEN_GLYPH_LABELS`, plik SVG bez czarnego tła i wiersz atrybucji; kolumna to zwykły tekst, więc bez migracji. Kopia figury i paczka kampanii (`archive.ts`, `sanitizeTokenGlyph`) niosą ikonę.
- **Ukryta figura istnieje dla konta, które ją zauważyło — `tokenHiddenFrom(token, userId)` w `shared/tokens.ts` (23.10, etap 58d)** — `Token.sightings` (JSON `{ users, tried }`, `readTokenSightings` / `writeTokenSightings`) i `Token.spotDv` (PT od MG dla figury bez karty). Gracz dostaje ukrytą figurę tylko z `users` i **jako zwykłą** (`hidden: false` w `fetchSceneTokensFor` — gracz nigdy nie dostaje widoku z `hidden: true`); mgła, ściany i ciemność dalej ją chowają. `emitTokenUpsert` ukrytej figury z zauważającymi rozsyła graczom `emitSceneTokensToPlayers`, kasowanie idzie do MG i zauważających (`deleteAudience`). Prywatny widok niesie `spotDv` i `spottedBy` (liczba, **także 0** — klient scala widoki spreadem, więc brak klucza zostawiłby stare „zauważona”). Ruch ukrytej figury (`performTokenMove`) i zmiana `hidden` w `token:update` zerują listę. **Nowa odmowa „takiej figury nie ma” dla gracza pyta `tokenHiddenFrom`, nie `token.hidden`** — dziś cel ataku, chwyt, `token:target`, grot (`aim.ts`), Konfrontacja, oględziny, Ustabilizowanie i leczenie; własne figury gracza (`token:move`, `token:walk`, walka) zostają przy `token.hidden`. Pas inicjatywy jest jeden dla stołu (`filterCombatForPlayer`), więc ukryta figura zostaje na nim niewidoczna także dla zauważającego.
- **Zamek drzwi, okna i bramy — `opening:pick` / `opening:lock-config`, reguła `systems/cpred/lock.ts` (23.10, etap 58c, decyzja MG 4)** — jedna reguła zamka dla pojemnika i otworu: `cpredLockOpening(stan, zamek, otwierający)`, `cpredLockTried`, `readCpredLock` (wyrozumiałe — brak zapisu to zamek domyślny); `container.ts` tylko je opakowuje (`cpredContainerOpening`, `cpredLockTestSettled`). Rdzeń zna wyłącznie rygiel (`Wall.locked`) i trzyma przy nim **nieprzezroczysty** zapis systemu `Wall.lockRule` (JSON: PT, Umiejętności, `keyId`, `tried`) → `WallView.lockRule`, który `playerOpeningView` i ack `opening:toggle` zerują graczowi; retyp na nie-otwór go kasuje, kopia sceny niesie go przez `remap`. Regułę woła serwer w `realtime/opening-locks.ts`. **Kolejność odmów `opening:toggle` zostaje** — `requirePlayerOpening` (`walls.ts`: `SCENE_NOT_VIEWED`, `FORBIDDEN`, `WALL_NOT_FOUND`, `OPENING_OUT_OF_REACH`) przechodzi też `opening:pick`, zanim cokolwiek powie o zamku; w kroku 4 klucz którejś z moich postaci przy klamce (`keyHolderAtOpening`, figura karty gracza na wyciągnięcie ręki — oczy drużyny nie wystarczą) zdejmuje rygiel i otwiera bez Testu, inaczej `OPENING_LOCKED`. Klient na tę odmowę stawia `notifyChoice` z „Otwórz zamek: <Umiejętność>” (`opening-lock.ts`; gracz nie zna Umiejętności zamka, zła to `LOCK_SKILL` bez zużycia próby) → `opening:pick` → wezwanie jawne z `lockWallId` dopisanym **po** białej liście (`createCheckCall`), kubek przez `takeCallCup`. Rozlicza `settleOpeningLockTest` z haka w `character-rolls.ts`: zdany — `locked = false`, `open = true`; niezdany — postać na `tried`. MG: sekcja „Zamek” na karcie zaryglowanego otworu (`OpeningLockFields.tsx`).
- **Osłona to jedna ogólna „Osłona” z PW od MG i flagą `hidden` (21.10, zlecenie MG; zastępuje rodzaj z katalogu s. 180 z 16c/27l)** — paleta (`map-tools/CoverOptions.tsx`) ma pole PW (`coverHp`) i oko (`coverHidden`), `cover:create` niesie `hpMax` + `hidden`, `cover:update` — `hidden` zamiast `typeId`. Ukryta osłona **nie wychodzi do gracza** (`fetchCoversFor` w `covers-io.ts` dla `state:sync`, `emitCovers` wysyła graczom `coversForPlayers`, a MG pełną listę na `gmRoom`), ale geometria serwera (`fetchSceneCovers`: strzał, ruch, wybuch) liczy ją zawsze. Pierwszy strzał **gracza**, który zatrzyma, ją odsłania (`attacks.ts`, przed kartą „osłona na drodze”). U MG rysuje się przerywaną linią z „(ukryta)”. Katalog materiałów (`systems/cpred/covers.ts`, `/api/cpred/covers`) zostaje na serwerze, ale UI go już nie czyta. Nowe miejsce, które wysyła listę osłon graczowi, bierze `fetchCoversFor`/`coversForPlayers`, nigdy `fetchSceneCovers`.
- **Figura, która dostaje kartę, od razu bierze naklejki ran z jej PW (18.10, zaległość z 17.10)** — `syncWoundStatuses(deps, token, linked.hp)` (`realtime/tokens.ts`) woła `token:create` z `characterId`, `createCharacterToken` (figura z kreatora i aktywacji sceny) i `token:update`, gdy łata zmienia `characterId`. Nowe miejsce, które stawia figurę karty albo przepina kartę na figurę, robi to samo przed `emitTokenUpsert` — inaczej figura karty z PW 0 stoi bez „Śmiertelnie ranny”, aż pierwszy zapis karty ją doklei. Statysta z szybkich statystyk ma pełne PW i tego nie potrzebuje.
- **Obrazek stojącej figury zmienia „🖼 Zmień grafikę…” w menu MG (15.10, zlecenie MG)** — `TokenImagePicker.tsx` wybiera z biblioteki zakładki „Grafiki” (dawniej „Tokeny”, id `tokens` bez zmian), portretu karty figury albo „Bez grafiki” i pisze zwykłe `token:update { imageUrl }` (serwer: `requireOwnUploadUrl`). Wgrywanie zostaje w zakładce — REST wgrywa plik, menu tylko wybiera. Nowe źródło obrazków figur (np. pula portretów) dokłada się jako kolejna pozycja `choices` w wybieraku, nie jako osobna pozycja menu.
- **Kto widzi siatkę — `gridShownTo` (15.10, zlecenie MG; zastępuje „Siatka wyłącznie dla MG” z 20.09)** — `map/grid-style.ts`: scena `gridless` i `grid.visible: false` („Nikt”) gaszą siatkę wszystkim, gracz dostaje ją tylko z `grid.players` („MG i gracze”, kolumna `Scene.gridPlayers`, domyślnie `false`). `GridLayer.draw` pyta wyłącznie tej funkcji; kontrast edytora (`GridLayer.contrast`) jedzie tylko u MG. Nowe pole siatki dopisujesz w czterech budowach `GridConfig` z wiersza bazy (`realtime/scenes.ts`, `tokens.ts`, `lights-io.ts`, `exploration.ts`), w `sanitizeScenePatch` i w `archive.ts`. Kratkę CSS poza mapą dalej usuwa `map-area--plain`.
- **Okręgi „ile zostało / jak daleko sięgasz” widzi tylko MG (11.10, zlecenie MG: imersja)** — okrąg zasięgu ruchu (Tura i pula Eksploracji) rysuje się, gdy `MoveAllowance.showReach` (`map-area/useMoveAllowance.ts` daje `isGm`); gracz zachowuje czerwone ślady i trasę przyciętą na budżecie. Przycisk „◎” pierścieni PT przy broni (`WeaponStrip`) ma tylko MG. Nowa podpowiedź-obszar wokół figury gracza domyślnie idzie za tym samym wzorem: MG tak, gracz nie, chyba że MG zdecyduje inaczej.
- **Kamera gracza: start 5 kratek promienia, oddalanie do 10 (11.10, zlecenie MG)** — `PLAYER_VIEW_SQUARES_AROUND = 5` (było 8), `PLAYER_MAX_VIEW_SQUARES_AROUND = 2 × start`; dolna granica zbliżenia gracza to `playerMinZoom` (większe z tego i `coverZoom`) w `applyCameraBounds`. MG bez zmian.
- **Upuszczenie wiersza na płótno idzie zdarzeniami wskaźnika przez `map/map-drop.ts` (09.10, etap 46b2)** — `MapArea` zgłasza renderer `setMapDropTarget`, a strona przeciągająca pyta `mapPointUnder(clientX, clientY)` (punkt tylko, gdy pod kursorem leży `.map-canvas-host`) i rysuje obrys `showMapDropGhost`. Hook okna `useExchangeDrag(onDrop, disabled, onMapDrop)` traktuje mapę jako strefę `map` dopiero, gdy pod kursorem nie ma strefy okna; ducha takiego przeciągania rysuje `DragGhost` w portalu (okna mają `clip-path`). HTML5 `TOKEN_DRAG_MIME` zostaje żetonom z panelu MG. **Narzędzie „📦 Pojemnik” nie jest `MapTool`** — to „żeton w ręku” `TokenPlacement.container` (rodzaj), więc `createPlacedToken` woła `container:create` i otwiera MG kartę; renderer nic o nim nie wie.
- **„Oczy drużyny” rozstrzyga `tokenSharesVision` (08.10, etap 45, wzór: Observer z Foundry)** — `shared/tokens.ts`: ukryta figura nigdy, `Token.sharedVision` `true`/`false` to ręka MG, `null` = „figura prowadzona przez gracza” (właściciel figury albo karty) — **od 30.10 tylko na scenie z `partySight`** (wpis na górze sekcji). Serwer pyta przez `sharesVision(token, linked)` (`realtime/tokens.ts`) w czterech miejscach: `concealedFrom` (figura nie znika koledze w mgle, za ścianą, w ciemności ani za zasłoną), `emitTokenUpsert` (gałąź mgły), gałąź mgły w `performTokenMove` i `emitDynamicMove` (ruch przelicza wzrok całej drużyny). Źródła wzroku gracza: `fetchVisionTokens` w `vision.ts` — warunek w zapytaniu jest **kopią** `tokenSharesVision`, zmiana reguły zmienia oba (pilnuje `party-move.test.ts`). Widok niesie `partyVision` (publicznie, wartość rozstrzygnięta) i `sharedVision` (surowa kolumna, prywatnie). Okienko w mgle klienta: `MapRenderer.cutsFogPeephole`. Nowe miejsce, które ukrywa figurę przed graczem, pyta `sharesVision` przed własnym warunkiem.
- **Figura karty gracza ma właściciela karty (08.10, etap 45)** — `token:create` z `characterId` bez `ownerId` bierze `character.ownerId`; `token:update` podpinający kartę gracza pod figurę bez właściciela też; zmiana właściciela karty przepisuje figury bez właściciela albo z poprzednim właścicielem (`moveCharacterTokensToOwner`). `token:move` pyta wyłącznie `Token.ownerId` — nowa droga, która wiąże figurę z kartą, ustawia `ownerId`, inaczej gracz patrzy oczami figury, a ruszyć jej nie może (`FORBIDDEN`).
- **Obwódka właściciela leży ZA obrączką PW i ma jej szerokość (03.10, #71, decyzja MG)** — od twarzy: koszulka i pasek PW (`hpRingRadius = extent/2 + koszulka + pasek/2`), potem obwódka (`ownerRingRadius(extent, hasHp)`, `ownerRingWidth(extent, hasHp)` = szerokość paska); figura bez PW — dawna kreska `RING_WIDTH` tuż przy portrecie. `furnitureRadius` to zewnętrzna krawędź obwódki, podstawka i cień liczą się dalej od brzegu portretu. Pogrubienie „prowadzę tę figurę” bierze `node.ownerRingWidth`. Kolor „czyja figura” jest najdalej od twarzy, bo przy stole wróg i sojusznik mieli tę samą zieloną obrączkę; pojęcia „wróg/sojusznik” VTT nie ma (MG odrzucił je jako osobny etap).
- **Grot strzelca idzie za celownikiem i widzi go cały stół (03.10, druga decyzja MG tego dnia)** — `AimGesture.turnShooterToAim` przy każdej zmianie `aimTokenId` obraca `showFacing` zaznaczonej figury na środek celu i zgłasza kąt przez `onAimFacing` (`null` = zejście celownika; także `destroy` i `dropAim` przy zmianie tury). `MapArea` podpina to pod `reportTokenAim` (`socket/tokens.ts`): ulotny `token:aim`, **najwyżej jeden na `TOKEN_AIM_INTERVAL_MS` (1 s)** — pierwsza zmiana od razu, reszta zbiera się w jedną wysyłkę na końcu okna, liczy się ostatni stan. Serwer (`realtime/aim.ts`) nie zapisuje kąta: rozsyła go tym, którzy **widzą figurę** (`concealmentFor`/`concealedFrom` per gniazdo, ukryta tylko MG, kontrolerzy zawsze), pamięta widownię w `liveAims` i do niej wysyła zdjęcie (`facing: null`) — przy nowym celu gniazda, przy `null` i przy rozłączeniu (`releaseSocketAim` w `disconnect`). Odbiór: `map-aim.ts` → `MapRenderer.showRemoteAim`, który ustępuje własnemu ruchowi figury (marsz, przeciąganie, gałka, własny celownik). Kierunek **zapisuje** dalej tylko strzał (`turnTokenToward`, 27j). Testy: `tokens.test.ts` › „sends the aim…”, „keeps the aim of a hidden figure…”, „takes the aim down…”.
- **Obraz mapy trzyma się strony, gdy przesuwa się jej krawędź (03.10, #70)** — `MapCamera.holdViewOnPage` po każdym `resize` przesuwa kamerę o tyle, o ile przesunął się lewy górny róg gospodarza (`cornerOf(host)`): pas inicjatywy z góry i zwijany lewy panel tylko zasłaniają albo odsłaniają pas mapy, nic nie jedzie. Pierwsza własna figura gracza, która przyszła po czasie (`CAMERA_REANCHOR_MS`), dostaje kadr, chyba że już stoi dobrze w widoku (`showsWell`, 20 % zapasu).
- **Legenda śladów stóp to linijka nad mapą, nie podpis na trasie (03.10, #69)** — `MapRenderer.onWalkPreview(tokenId | null)` mówi, czyją trasę rysuje `drawWalkPreview` (wynik w `finally`, bo podgląd ma kilka wyjść); `MapArea` pokazuje graczowi `map-placement-hint`, dopóki ta przeglądarka nie zobaczy pierwszego marszu **z narysowanej trasy** (`onWalkStateChange(tokenId, previewed)`, `vtt.walkPreviewLearned` w `localStorage`; od etapu 54 trasę rysuje tylko tura figury, więc legenda pojawia się dopiero w walce). Na samej trasie dalej nic (decyzja MG z 23.08).
- **Warstwy zasłon są grupami renderowania — `layer.isRenderGroup` w `FogLayer` i `VisionLayer` (03.10, #53)** — przekształcenie kamery liczy dla nich GPU, nie batcher; bez tego czworokąt sprite'a zasłony na płótnie z MSAA miał szew na przekątnej i przepuszczał mapę. Nowa nieprzezroczysta zasłona na całą scenę (sprite z teksturą renderowaną, np. przyszła warstwa poziomu) idzie do jednej z tych warstw albo dostaje własną grupę renderowania. Pilnuje `t8a-szew-zaslony` (`@szybkie`, oba silniki).
- **Figura łapie klik wyłącznie na swoich polach — `TokenNode.hitArea` (02.10, #52)** — prostokąt `size × kratka` od rogu figury, ustawiany w `update`. Pixi przycina nim też dzieci (`hitPruneFn`), więc podpis (pole niżej), cień i podstawka (wystają pod figurę) ani obrączka PW (na boki) nie zabierają kliku w środek sąsiedniego pola. Nowa ozdoba żetonu może wystawać poza kratkę bez własnego `eventMode = 'none'` — klikalna jest tylko na polach figury. Uchwyt, który ma działać poza figurą (jak grot), idzie przez nakładkę `MapRenderer`, nie przez dziecko żetonu.
- **Węzeł Pixi zdejmuje się z poddrzewem przez `destroy(DESTROY_TREE)` (02.10, #50)** — `map/pixi-destroy.ts`: `{ children: true, context: true }`, także `app.destroy(true, DESTROY_TREE)`. Samo `{ children: true }` zostawia `GraphicsContext` każdej grafiki-dziecka w rendererze razem z buforami WebGL (pułapka w `mapa`). W kliencie żaden `GraphicsContext` nie jest współdzielony między grafikami — kto wprowadzi wspólny kontekst, musi zmienić tę umowę, inaczej `context: true` zniszczy go pod innymi grafikami. Po zdjęciu starej sceny `setScene` woła `releasePooledGraphicsData()` (ten sam plik) — niszczy wolne `GraphicsContextRenderData` z `BigPool`, inaczej ich bufory rosną do największej grafiki, jaka je kiedykolwiek wzięła. Nowe miejsce, które hurtem zdejmuje duże grafiki (np. przyszły podział mapy na poziomy), woła je tak samo. Próg pilnuje `t7c-pamiec` (`SWITCH_LEAK_MB`).
- **Pozycję znanej figury zmienia `token:move`, nie `token:upsert` (01.10, #47)** — klient (`useTokenStore.upsert`) bierze z upsertu znanej figury wszystko poza `x`/`y`; pozycję przyjmuje tylko z `TokenUpsertBroadcast.moved` (dziś: Pochwycony ciągnięty za napastnikiem, `emitTokensById(…, { moved: true })`). Upsert po zapisie karty niesie pozycję z bazy, a w czasie marszu baza ma jeszcze pole startowe — każdy autozapis cofał figurę u całego stołu. Nowa ścieżka serwera, która **przesuwa** figurę upsertem, przekazuje `{ moved: true }` do `emitTokenUpsert`/`emitTokensById`; inaczej klienci, którzy figurę już mają, zostawią ją w starym miejscu. Lista `token:sync` (scena Dynamiczna, ściany zasłaniające figury) bierze z listy skład i pola figur, ale **nie** pozycję figury w marszu: `socket/receive/tokens.ts` zgłasza każdą klatkę `noteMoveFrame(id, final)`, a `applyTokens` trzyma `x`/`y` figury, która dostała klatkę pośrednią w ostatnich `WALK_FRAME_HOLD_MS` (3 s) i nie dostała końcowej. `state:sync` dalej podmienia wszystko. **Od 03.10 (reszta #47)** `applyTokens` trzyma też pozycję figury przez `WALK_LANDED_HOLD_MS` (2 s) po jej lądowaniu (`holdsPosition`): lista zbudowana przed zapisem końcowej pozycji, a wysłana po klatce końcowej, nie cofa figury na start.
- **Chwyt grota zaczyna obrót dopiero za progiem kliknięcia (29.09, #36)** — `rotating.moved` w `FacingGesture`: `onRotateMove` czeka, aż ręka ruszy się o `viewport.threshold`; puszczenie w miejscu nie wysyła `token:facing` ani nie stawia `dragEndedAt`, a `clicked` zwalnia chwyt i idzie jak zwykły klik (marsz). Nowy uchwyt, którego strefa chwytu sięga poza figurę, trzyma tę samą zasadę. Aureola tury (`turnRing`) ma `eventMode = 'none'` jak grot (#25) — wypełniony krążek sięgał środka sąsiedniego pola i w turze figury klik tam był klikiem w nią.
- **Klamki drzwi i bram gracza na scenie bez widzenia Dynamicznego daje `standingOpeningsFor` (27.09, #30)** — `realtime/blockers.ts`, obok `standingBlockersFor`: flaga `playerToggle`, na ręcznej mgle tylko otwory ze środkiem na odsłoniętym (`isPointRevealed`), na mapie otwartej wszystkie. Jedzie w `state:sync` (`openings`) i w `emitBlockersToPlayers` (`opening:sync` razem z `blocker:sync`). Każdy widok otworu dla gracza przechodzi przez `playerOpeningView` (`vision.ts`) — nowe pole tajne MG na ścianie wycina się tam.
- **Odmowa „mgła” i „przeszkoda” wraca do klienta własnym kodem (27.09, #29)** — `refuseWalkIntoFog` rzuca `MOVE_INTO_FOG`, `refuseWalkThroughSolid` — `MOVE_BLOCKED_BY_TERRAIN`, w walce i poza nią; karta odmowy (tylko w walce) dalej niesie zdanie. `MOVE_REFUSED` zostaje odmowom tury i stanu, gdzie karta jest zawsze. Nowa odmowa z kroku 3 `validateTokenMove` dostaje własny kod i zdanie w `moveErrorText` (`map-area/move-notes.ts`) i w `REFUSAL_TEXTS` botów.
- **Grot kierunku nie łapie kliknięć (27.09, #25)** — `TokenNode.nose.eventMode = 'none'`; obrót chwyta wyłącznie `grabFacingKnob` przy zaznaczonej figurze. Każde dziecko żetonu wystające na sąsiednie pole potrzebuje `eventMode = 'none'`, inaczej Pixi oddaje mu klik w sąsiada. Od 02.10 (#52) załatwia to dla całego żetonu `hitArea` — grot i aureola zostają przy `'none'` z ostrożności.
- **Ile figurze zostało PW, widzi cały stół — przez `TokenView.hpShare` (26.09, etap 43a, decyzja MG)** — widz bez prawa do `hp` dostaje od `toTokenView` ułamek i szczebel (`tokenHpShareOf`), nigdy liczby; `null` = figura bez PW (klient scala widoki spreadem). Nowe miejsce, które rysuje rany figury, czyta `tokenHpShare(token)` (pełne PW, a bez nich ułamek), nie `token.hp` — tak robią obrączka na mapie i portrety zakładki „Walka”. Publiczne rozgłoszenie żetonu musi dostać kartę (`toTokenView(token, false, linked)`), inaczej figura z kartą nie ma skąd wziąć ułamka. Figury ukryte i pod mgłą dalej nie jadą wcale.
- **Grot kierunku jest uchwytem obrotu; żeton z panelu przeciąga się na mapę (26.09)** — kształt grotu ma jedno źródło: `nosePolygon` / `noseLength` w `map/token-ring.ts` (figura i nakładka). Nowe źródło przeciągania żetonu woła `startTokenDrag(event, TokenPlacement)` z `map/token-drag.ts`; mapa przyjmuje tylko typ `TOKEN_DRAG_MIME` i stawia przez to samo `createPlacedToken` co klik.
- **Figury gracza leżą nad cudzymi (25.09)** — `tokenLayer` z `sortableChildren`, `node.zIndex = 1` dla figury, którą widz prowadzi, gdy nie jest MG. Stos na jednej kratce jest dozwolony, a Pixi oddaje klik figurze z wierzchu; u MG kolejność zostaje kolejnością wstawiania. Nowa warstwa w `tokenLayer` musi pamiętać o `zIndex`.
- **Siatka nie wystaje poza mapę u gracza (18.09)** — linie siatki liczy `gridLinePositions` w `map/grid-style.ts` i **pomija te na brzegu mapy** (tolerancja `GRID_EDGE_TOLERANCE_PX`); `GridLayer.draw` tylko je rysuje. Kratka stołu w tle `.map-area` gaśnie u gracza klasą `map-area--plain` (dawne `map-area--welcome`, teraz dla każdej sceny gracza); MG ją zachowuje.
- **Pod ręczną mgłą gracz chodzi tylko po odsłoniętym (14.09)** — jedno pytanie dla planera i serwera: `fogFloorPassable` (`shared/fog.ts`: odsłonięte albo pola, na których figura stoi) sprawdzane przez `firstClosedFloorStep` (`shared/pathfinding.ts`, próbka `everyRunCell` — ta sama co wygładzanie). Serwer: `refuseWalkIntoFog` **przed** `refuseWalkThroughSolid`. Klient: `walkFloorFor` → `'revealed'` i `setWalkPassable(passable, canStep, enforcedFloor)`; `enforcedFloor` pilnuje lądowań w `clipToBudget` i `marchLanding` i podaje się go **tylko** tam, gdzie serwer sam egzekwuje podłogę.

**Grot kierunku jest uchwytem obrotu; żeton z panelu przeciąga się na mapę (zlecenie MG, 26.09).**
Uchwyt obrotu zaznaczonej figury to od 26.09 **sam grot**: zniknął biały patyk od środka figury
do kropki (przecinał portret) i sama kropka (MG: „niepotrzebna”). Punkt chwytu liczy
`facingKnob` w połowie grotu, a strefa chwytu (`reach`, co najmniej 10 px ekranu) przy oddaleniu
wystaje **na zewnątrz**, nigdy w głąb figury — inaczej zabierałaby przeciąganie figury za brzeg.
Figura bez kierunku pokazuje po zaznaczeniu blady, pusty zarys grotu u góry (`drawSelectionRing`).
Grot jest większy niż w 27j (0,3 kratki długości, 0,4 rozpiętości) i ma wcięcie; jego wierzchołki
daje `nosePolygon`, a pilnuje ich `token-ring.test.ts` (cały grot za oprawą figury). Przeciąganie
z panelu: `startTokenDrag` (kafel biblioteki, „Postaw pusty” i wiersz postaci — wszystko
tylko u MG) → `onDragOver`/`onDrop` na `.map-area` → `MapRenderer.clientToWorld` +
`showDropGhost` (żółty obrys pola lądowania) → `createPlacedToken`. Przesuwanie figur graczy przez
MG było już wcześniej (`movable = isGm || właściciel`, serwer MG nie ogranicza).

**Siatka nie wystaje poza mapę u gracza (zlecenie MG, 18.09).** Na zrzucie widać było dwie rzeczy: kratkowany margines stołu za krawędzią mapy i linię siatki leżącą dokładnie na brzegu obrazu (przy `offset = 0` i gdy kratka dzieli mapę równo, np. 40 × 36,2 = 1448) — ta linia nie oddziela pól, tylko robi za ramkę. `gridLinePositions(offset, size, extent)` oddaje pozycje linii wzdłuż osi bez tych bliżej brzegu niż `GRID_EDGE_TOLERANCE_PX` (1 px świata, co zbiera też ułamki z sumowania kratki). Kamera gracza i tak nie wyjeżdża poza mapę (`coverZoom`, 11.09), ale tło `.map-area` u gracza dostaje `map-area--plain` (sam ciemny stół) na każdej scenie, nie tylko pod mapą powitalną — gdyby kadr kiedyś wyszedł poza mapę, kratki stołu nie zobaczy. MG zachowuje kratkę stołu (robocza) i linie liczone tą samą funkcją.

**Pod ręczną mgłą gracz chodzi tylko po odsłoniętym (14.09, decyzja MG z 13.09, serwer — decyzja
z 14.09).** Poza Dynamiczną planer uznawał każde pole za chodzące, więc trasa do celu za odsłoniętym
kawałkiem bariery schodziła w czerń. Teraz na scenie `fog` gracz planuje i chodzi wyłącznie po
odsłoniętej podłodze, a pola, na których zaznaczona figura stoi, są zwolnione — figura postawiona
przez MG w czerni wychodzi na odsłonięte i nie wchodzi głębiej. **Kolejność na serwerze jest
treścią umowy:** sprawdzenie ścian odmawia tylko tam, gdzie coś stoi, więc samo zdradzało ścianę
w czerni jedną odmową na klik; mgła pytana pierwsza odmawia każdego kroku w czerń tak samo
(`MOVE_INTO_FOG` na karcie MG od rundy 1). Serwer i klient pytają **tę samą próbkę co pół
kratki**, więc trasa narysowana przez planer nie wraca odmowy. `enforcedFloor` nie jest ustawiany
w Dynamicznej: serwer nie sprawdza tam pola widzenia, a widok, który przesunął się za maszerującą
figurą, cofałby każde przerwane lądowanie. Klient bierze pola stojącej figury z `useTokenStore`
w chwili pytania (domknięcie żyje dłużej niż zaznaczenie), a pamięć odpowiedzi mgły — z domknięcia,
które powstaje na nowo przy każdej zmianie `fog`. Subskrypcja `useFogStore` porównuje `fog`, nie
cały stan: podgląd pędzla MG zmienia magazyn na każdy ruch kursora.

- **Lądowanie przerwanego marszu (13.09)** — `MarchGesture.marchLanding`. Przerwanie „ktoś w polu widzenia” (oba wywołania w `MapArea`; od 25.11 tylko figura drugiej strony — wpis na górze) woła `interruptWalk(note, 'ahead')` i ląduje na polu, w które figura wchodziła (`marchStopPoint` w `map/march-landing.ts`), o ile krok do niego przechodzi `walkCanStep`; ręka, obrażenia i zmiana tury zostają przy `'nearest'`.

**Przerwany marsz nie cofa figury za róg (13.09, piąta sesja, oględziny 42c).** Do tej pory każde
przerwanie lądowało na `snapTokenPosition` bieżącej pozycji (`Math.round`). Figura, która w połowie
kroku wychyliła się za koniec bariery albo róg ściany i kogoś zobaczyła, wracała na pole, z którego
nikogo nie widać: serwer zabierał przybysza, a każdy następny marsz z tego pola przerywał się w tym
samym miejscu. Teraz przerwanie z powodu widzenia bierze punkt pół kratki dalej **wzdłuż odcinka
trasy** i dopiero go zaokrąga. Nie oś po osi: trasy są wygładzone, a osobne przesunięcie osi przy
odcinku mijającym koniec ściany dawało pole po drugiej stronie tego końca i odmowę serwera (złapane
podsłuchem `token:move`). Krok od ostatniego całego punktu trasy do lądowania musi przejść
`walkCanStep` — ta sama straż co w `clipToBudget` — inaczej zostaje zwykłe zaokrąglenie; budżet
tury nadal może cofnąć lądowanie. Nowy powód przerwania, który dotyczy **widzenia**, podaje
`'ahead'`; każdy inny zostaje przy domyślnym `'nearest'`.

- **Planer trasy gracza (13.09)** — gdzie wolno postawić krok, rozstrzyga `confinesWalkToSight(visibility, hasVision)` (`map/walk-sight.ts`); przeszkody niesie `blocker:sync`: w Dynamicznej `visibleWalkBlockersFor`, poza nią `movementSegments` przycięte do odsłoniętej mgły przez `revealedStretches`. `hasVision` znaczy „przyszedł widok”, nie „scena jest Dynamiczna”.

**Planer gracza zna ściany na każdej scenie (13.09, zaległość z 42a, decyzja MG).** Poza
Dynamiczną `standingBlockersFor` wysyła wszystko, co zatrzymuje ciało: na scenie otwartej całe
odcinki, pod ręczną mgłą tylko kawałki na odsłoniętej podłodze (`revealedStretches`: kawałek to pół
kratki, najwyżej `WALL_STRETCH_MAX` na odcinek, nawis poza odsłonięcie mniejszy niż kawałek). Nadal
gołe odcinki bez rodzaju i id. Listę odświeżają `afterWallChange` (ściany i otwory),
`afterFogChange` (pociągnięcie mgły, zmiana trybu) i pełna synchronizacja — w `sync.ts` o źródle
listy decyduje **tryb sceny**, nie obecność `vision`, bo od 42c widok przychodzi w każdym trybie.
Koszt liczony raz na zmianę: ~30 ms przy 400 ścianach i 300 pociągnięciach, ~300 ms przy 2000
ścian i 1000 pociągnięć. Skutek przycięcia: bariera odsłonięta kawałkiem jest dla planera tylko tym
kawałkiem, więc trasa może zejść w mgłę i przejść przez resztę — odmawia dopiero serwer.

- **Zasłona figur (42c)** — `figureBarriers` → `figurePolygonsOf` → `ViewerSight.figurePolygons` / `vision:sync`. Tę samą maskę czyta `concealedFrom` i przygaszenie renderera; `null` wyłącza zasłonę, `[]` znaczy brak widoku. Poza Dynamiczną nie wysyłaj `sight.polygons` (niosą zwykłe ściany). Efekty fizycznych figur filtrują zasłonę, wybuch/chmura/strefa pytają wyłącznie o mapę.

**Bariera zasłaniająca figury (13.09, etap 42c).** `Wall.hidesFigures` i `concealPenalty`
dotyczą wyłącznie bariery oraz zamkniętej bramy. `figureBarriers` wybiera przeszkody bez wyjątku
bliskiej szyby. `figurePolygonsOf` liczy drugi zestaw wielokątów: w Dynamicznej z przeszkodami
widoku mapy, w pozostałych trybach tylko z barierami i brzegiem sceny, bez limitu zasięgu.
Gracz bez źródła wzroku poza Dynamiczną dostaje `null`, a w Dynamicznej pustą listę.
Przygaszenie korzysta z `DIM_COVER_ALPHA`; mgła i ciemność nadal mogą całkiem zakryć mapę.

Każda droga emitująca figurę musi pytać tę maskę: pełny stan, aktualizacja, przeciąganie,
usunięcie źródła wzroku. `fetchSceneTokensFor` przyjmuje `liveOverride`, aby maska i lista figur
w połowie przeciągania opisywały tę samą pozycję. `tokenSightFor` daje maskę botowi;
oględziny dziedziczą `concealedFrom`, marsz MG używa `figureBarriers` w lokalnym raycaście.
`trimMapFxForViewer` ma osobne pytania o figurę i mapę; poświata noszonej lampy nie może oznaczać
pozycji schowanego właściciela. Pola bariery są zerowane w otworach wysyłanych graczowi.

- **Pancerz bariery** — `WallView.armor`: liczba tylko dla `barrier`/`gate` (retyp na cokolwiek innego zeruje ją w `wall:update`, a `toWallView` nie przepuszcza jej z żadnego innego wiersza). Sumuje ją **wyłącznie** `barrierArmorAlong` (odcinki stykające się w punkcie przecięcia liczą się raz); do gracza nie jedzie nigdy — zerują ją `visibleOpeningsFor` i ack `opening:toggle`. Rdzeń nie wie, że to OB.
- **Nowy rodzaj ściany** — `WALL_KINDS` w `shared/walls.ts` i **dwa** przełączniki: `wallBlocksSight` i `wallBlocksMovement` (`switch`, kompilator pilnuje kompletu); do tego `isOpening`/`isBarrier`, `WALL_COLORS` i `OPENING_GLYPHS` (renderer), `KIND_LABELS`/`KIND_HINTS` (karta segmentu), `WALL_TITLES` (`SceneObjectCard`), przycisk w `map-tools/WallOptions.tsx` i zdania w `OPENING_REFUSALS`. Co gracz ma omijać, liczą `walkOnlyWallsFor` (Dynamiczna) i `movementSegments` + `revealedStretches` (pozostałe tryby) → `blocker:sync` — nie nowa gałąź w planerze.
- **Kontrastowa siatka przy edycji sceny** — `sceneStore.gridContrast` (domyślnie wyłączony od 21.10, włącza przełącznik w oknie edycji, gasi jego zamknięcie; nigdy po sieci) → `MapRenderer.setGridContrast`. Jak siatka wygląda, rozstrzyga wyłącznie `gridStrokes` w `map/grid-style.ts`; obwódka liczy się w pikselach ekranu, więc `refreshOverlays` przerysowuje siatkę przy zoomie, póki tryb trwa.
- **Kratka ze skali mapy** — `gridSizeForColumns` / `gridCellsAlong` w `shared/scenes.ts`; liczy się z **kolumn** i z **szerokości obrazu tła**, wiersze tylko podpowiada. Czytają ją pole „Kratek w poziomie" (`GridColumnsField`) i mapa powitalna. Kratka bywa ułamkiem, więc żadne pole liczbowe siatki nie ma `step={1}`.
- **Ślad przebytej drogi to odciski butów, nie kreska** — `FootprintTrail.drawWalkedTrail` (jedna droga dla marszu, ciągnięcia i poświaty), kolory `TRAIL_COLOR` / `TRAIL_COLOR_OVER`, granicę czerwieni liczy `trailOverFrom` w metrach **gruntu**. Trzy pule `FootprintPool` i żadna nie pożycza sprite'ów sąsiadce: trasa, ziemia pod figurą, poświata. Zapasowa kreska zostaje tylko na wypadek niewczytanego glifu. **Gdzie stoi który but, liczy wyłącznie `placeFootprints` (`map/footprints.ts`, 26.09)**: chód idzie po wygładzonej kopii trasy (zakręt łukiem na `FOOTPRINT_TURN_RATIO` szerokości żetonu), a odstępy i pasy kolorów po trasie prawdziwej — nie wracaj do kierunku i boku branych z odcinka. Marsz podaje całą trasę i `untilPx` (ile już przeszedł), żeby odcisk za rogiem nie pełzał. **Poświata gaśnie od najstarszego odcisku** (`trailFadeStrength`, `TRAIL_HOLD`, `TRAIL_FADE_EDGE`), nie całą trasą naraz.
- **„Prowadzę tę figurę" mówi pogrubiona obwódka właściciela**, nie osobny okrąg — `drawSelectionRing` rysuje ją na nakładce, promieniem `node.ownerRingRadius` i kolorem `node.ownerRingTint`, z sufitem grubości liczonym z kratki. Uchwyt obrotu wisi dalej na `outerRadius + 22k` i nie potrzebuje okręgu pod sobą.
- **Okienko w mgle wokół własnej figury** — `fogPeepRadius` w `map/token-ring.ts` (wielkość), `FogLayer.drawPeepholes` (rysunek, ostatni przebieg kompozytu) i `refreshFogPeepholes` (trzy wejścia: `setTokens`, przeciąganie, krok marszu). Brzeg gaśnie gradientem z kanwy, nie pierścieniami.
- **Kadr portretu na mapie** — trzy liczby przy wierszu `PortraitAsset`, rachunek w `shared/portrait-crop.ts`, `TokenNode.fitImage` tylko go stosuje. Kadr jest cechą **obrazka**, pytany adresem pliku (`ctx.portraitCrops`), i musi być w podpisie figury, inaczej przestawienie go nie przerysuje żetonu.
  Kadr wolno wywieźć **poza obraz** — pustkę zamalowuje krążek tła (`PORTRAIT_BACKDROP`), rysowany zawsze.
- **Drabinka paska PW** — `tokenHpRung` w `shared/figures.ts`, jedna dla mapy i dla panelu postaci (cztery szczeble: `healthy`, `light`, `serious`, `mortal`). Kolory obrączki to nocne `--ok` / `--hurt-light` / `--warn` / `--err` przepisane do `HP_RUNG_COLORS`; rdzeń dalej nie woła `woundStateFromHp`, zgodności pilnują dwa testy.
- **Oprawa żetonu (obwódka właściciela, obrączka PW, aureola tury, klin kierunku, podpis)** — promienie liczy `map/token-ring.ts`, nie `TokenNode`. **Portret zajmuje całą kratkę** (`portraitRadius = extent / 2`), a obwódka właściciela i obrączka PW leżą **poza** nim; `furnitureRadius` jest jedyną odpowiedzią na „dokąd sięga figura", więc wszystko, co się o brzeg opiera, czyta tę funkcję.
- **Rozmiar płótna mapy** — `MapCamera.watchHostSize` (`ResizeObserver` → `app.queueResize`). `resizeTo` Pixi słucha **wyłącznie** `window.resize`, więc każdy nowy pasek zmieniający szerokość mapy bez ruszania oknem jedzie tędy i nie potrzebuje niczego własnego.
- **Kamera mapy** — reguły w `map/camera.ts` (`coverZoom`, `startCamera`, `partyStart`, stałe zoomu), nie w rendererze. Gracz ma kamerę **zamkniętą w mapie** (`setCameraLocked`), MG wolną; kadr startowy to `frameAround`, osobno od `fitScene`.
- **Miejsce startu graczy** — `Scene.spawnX/spawnY` → `SceneView.spawn` → `ScenePatch.spawn` (`null` kasuje) → `SCENE_COLUMNS` w `archive.ts`. Stawia je narzędzie mapy `spawn` (klawisz `G`, MG), chorągiewkę rysuje `setSpawn` **tylko MG**, a czyta ją kamera gracza bez figury.
- **Tło powitalne gracza** — `map/welcome-map.ts` jedzie **wyłącznie** do `MapRenderer.setScene`; `sceneStore` dalej trzyma `null`, więc żadne narzędzie, żadne zdarzenie i żaden zapis go nie widzą. Nowa droga „pokaż coś bez sceny" idzie tędy, a nie przez atrapę w store.
- **Klient nie zna `characterId` cudzej figury** — łup adresuje `fromTokenId`, listę źródeł buduje serwer (`inventory:sources`), a lista celów to same nazwy **drużyny** (od 30.09, #40 — `teamCardsWhere`), jak `payees` z 23b.
- **Dane przy naklejce żetonu** — `Token.statusData` trzyma `{ damage?, timer?, feared?, disabled? }`; `disabled` to **nazwy** cyborgizacji zdjętych Impulsem. Kasowanie jest wspólne (`writeSheetStatusTimer(…, null)`), więc każda ścieżka zdejmująca status musi je zawołać — „Cofnij" tego nie robiło.
- **Leżąca figura** — `CONDITION_TILT_DEG` w `TokenNode.ts`, 35° dla `down` i `dead`; obraca się **wyłącznie** portret (`image`, `initial`), a kąt dobiera się w przeglądarce przy zoomie stołu, nie w edytorze.
- **Nazwa figury dla graczy** — `Token.publicName` (null = prawdziwa, tekst = alias, `''` = bez etykiety); podmiana per widz w `toTokenView` i `filterCombatForPlayer`, a karty czatu od 13.09 piszą alias **u wszystkich** przez `tokenTableName` (umowa w `czat`). Nowa ścieżka do gracza filtruje nazwę u siebie.
- **Nowe narzędzie mapy** — dwa gettery `MapRenderer`: `toolSpentThisClick` i `mapToolArmed`. Pominięcie = klik płacony dwa razy (błąd #8 z 08.08); pilnuje `map-click.test.ts`.
- **Skrót klawiszowy** — `MAP_TOOL_KEYS` w `packages/client/src/shortcuts.ts` czyta i `MapArea`, i okno pomocy; pilnuje `shortcuts.test.ts`. Numery kroków liczy `shortcutGroupsFor`, nie treść wiersza.
- **Kierunek patrzenia** — `Token.facing` to stan serwera i publiczna część żetonu (`token:facing`); czytelność, nie mechanika — żadna reguła CP RED tego nie czyta.
- **Efekt mapy** — przycinany na serwerze per gniazdo (`trimMapFxForViewer` w `shared/src/fx.ts`), nie w `MapFxLayer`.
- **Stan figury na żetonie** — ✕ tylko dla `dead`, reszta mówi ikoną; `fallbackConditionStatusId` dokłada naklejkę, gdy stan wynika z samych PW.
- **Nowy rodzaj obiektu na mapie** — `SCENE_OBJECT_KINDS` w `shared/scene-objects.ts`; ta jedna lista trzyma `pickSceneObject`, `armedLayerKind`, `deleteSceneObject` (`switch`, więc kompilator pilnuje kompletu) i `restoreRows`. Kolejność wpisów = kolejność od wierzchu.
- **Kasowanie ze sceny** — `deleteSceneObject` w `map-area/scene-objects.ts` to jedyna droga; każda ścieżka sprawdza `ack` i mówi zdaniem. Cofanie odkłada `rememberDeletion` **przed** `delete`, całym wierszem; kosz hurtowy to jedna pozycja.
- **Ściana pod klikiem** — końcówka (`wallEndpointNear`, ≤ 12 px) rysuje łańcuch, środek zaznacza; trwający łańcuch wygrywa z obydwoma, tryby `lock`/`share` nie zaznaczają nic.
- **Podpowiedź nad mapą** — kolor pisma to `--map-ink`, nie `--text`: `--map-panel` jest ciemny w obu motywach, więc `--text` daje w dzień czarne na czarnym.
- **Nowa karta obiektu sceny** — gałąź w `findSceneObject` (`SceneObjectCard.tsx`, `switch`, więc kompilator pilnuje kompletu), ikona **ta sama, co narzędzie na pasku**, i gałąź w `moveSceneObject` w `map-area/scene-objects.ts`, jeśli obiekt da się przesunąć. Karta nie kasuje sama — `onDelete` prowadzi do `deleteSceneObject`.
- **`Esc` w karcie** — obsługiwany przez `onKeyDown` samej karty, bo globalna drabina odrzuca każdy klawisz naciśnięty w polu tekstowym, a karta notatki sama ustawia tam kursor.
- **Uchwyty obiektu** — geometria w `shared/scene-handles.ts` (trzy kształty na siedem rodzajów); renderer woła `onSceneTransform(ref, shape)` i **nie wysyła nic sam**. Róg wygrywa z wnętrzem; przyciąganie domyślne, `Ctrl` je wyłącza.
- **Nowa próbka dźwiękowa mapy** — cztery miejsca naraz: plik w `public/sfx/`, `MAP_FX_SOUNDS` w `shared/fx.ts`, `SFX_FILES` + `SFX_GAIN` i wiersz w `ATTRIBUTION.md` (odsłuch w ustawieniach usunięty 24.09). Którą broń co gra, rozstrzyga wyłącznie `ICON_FX`; kompletu pilnuje `sfx.test.ts`.
- **Nowy tryb kliknięcia w mapę** — do `mapToolStore`, obok `tool` i `tokenPlacement`: jedno pole na tryb, więc dwóch mieć się nie da. Pilnuje `map-mode.test.ts`.
- **Żeton postaci z UI** — przez `TokenPlacement.characterId` (+ `ownerId` z karty); bez tego powstaje pusty krążek o tej samej nazwie, nie figura postaci.
- **Klik w cudzą figurę** — `onTokenPreview` → `selectionStore.focus`: pasek ją opisuje, nikt nią nie steruje.
- **Zaznaczenie figur ma dwa wskaźniki** — `selectionStore.groupIds` obok `tokenId`; prywatne jak reszta, **nigdy po sieci**, i trzyma wyłącznie figury sterowalne przez tego widza (filtruje renderer, bo ma `movableTokens`). `select(null)` grupy **nie rusza** — leci przy każdym zakończonym marszu.
- **Bramka „figury albo sceneria" (27k) ma teraz dwa wejścia** — `sceneSelectionStore.select` woła `select(null)` **i** `clearGroup()`, a subskrypcja w drugą stronę reaguje i na `tokenId`, i na `groupIds`. Bez obu połówek `Delete` miałby pod ręką ścianę i sześć figur naraz.
- **Kotwicę grupy wybiera store, mapa wyrównuje się `syncSteering`** — nie `setSelection`, bo tamto odsyła `onSelectionChange` → `select(anchor)` → a ten zeruje grupę, czyli ramka kasowałaby sama siebie.
- **Ping to gest, nie stan** — `map:ping` zbudowany na `ruler.ts` (bez `seq`, bez zapisu, bez powtórki, `socket.to` pomija nadawcę), u klienta moduł `map-ping.ts`, nie store. `pull` przyznaje **wyłącznie serwer i wyłącznie MG**; prośba gracza ścina się do zwykłego pingu, nie do odmowy.
- **Kopia figury to zdarzenie serwera** (`token:duplicate`) — numeracja liczy się z **całej** sceny, `combatProfile` jedzie z oryginałem, `characterId` **nie**. Z karty bierze się sam **rozmiar** puli PW. Kopia jest świeża: pełne PW, bez naklejek, ran i listy „boi się"; `x`/`y` to życzenie, które i tak przechodzi przez `snapTokenPosition`.
- **Nazwa kopii powstaje z rdzenia, nie z pełnej nazwy** — `nextTokenCopyName`; ucina wyłącznie **końcową liczbę po spacji**, bierze **najniższą wolną**, a przy limicie długości przycina **rdzeń**, nigdy numer.
- **Operacja grupowa to pętla po zwykłych zdarzeniach figury** (wyjątek: `combat:add` bierze listę od 14) — pętla dziedziczy uprawnienia serwera zamiast powtarzać je u siebie; odmowa mówi **jednym zdaniem o całej paczce**.
- **Kosz figur pyta zawsze, także na poligonie** — `Ctrl+Z` cofa scenerię, nie figury; dlatego `Delete` figur nie dotyka i jedyna droga to guzik z pytaniem niosącym liczbę.

---

**Pancerz bariery to liczba rdzenia, której rdzeń nie rozumie (13.09, etap 42b).** `Wall.armor`
stoi przy ścianie jak `locked`: rdzeń ją przechowuje, waliduje (`sanitizeWallArmor`,
`WALL_ARMOR_MAX`) i **dodaje** to, co przetnie prosta (`barrierArmorAlong`) — a co ta suma robi
z obrażeniami, wie dopiero CP RED. Liczy się tylko bariera i **zamknięta** brama: ściana i zamknięte
drzwi odmawiają strzału w całości, okno nie ma OB (s. 180), otwarta brama jest dziurą. Dwie pułapki
geometrii rozstrzygnięte w tej jednej funkcji: końce odcinka nie leżą „na drodze" (reguły
`isSegmentClear`, stąd `segmentCrossingDistance` w `vision.ts`), a przecięcia bliżej niż 1 px to jedno
przecięcie — płot przyciągnięty do siatki ma węzły na przecięciach kratek i strzał po przekątnej brałby
przez nie OB dwa razy. Nowe miejsce, które potrzebuje „ile pancerza stoi na tej linii", woła tę
funkcję (serwer: `barrierArmorBetween` w `walls-io.ts`), nigdy własnej pętli po ścianach.

**Bariera i brama (13.09, etap 42a): trzecia odpowiedź — co zatrzymuje ciało.** Ściany odpowiadały
dotąd na dwa pytania: co zatrzymuje wzrok (`wallBlocksSight`, `sightSegmentsFor`) i co zatrzymuje
kulę (`fireSegmentsFor`, ta sama lista plus osłony). Bariera (siatka, krata, barierka) jest pierwszą
rzeczą, dla której trzecie pytanie — **co zatrzymuje ciało** — ma własną odpowiedź: nie ma jej na
żadnej z tamtych list, a stoi każdemu na drodze. Ta odpowiedź ma **jedno** miejsce:
`wallBlocksMovement` → `movementSegments`, i czytają ją wszyscy — planer MG, odmowa upuszczenia
(`refuseWalkThroughSolid`), podejście bota, atak wręcz i Pochwycenie (`isBodyBlocked`). Brama to
otwór (`isOpening`) jak drzwi: klamka, rygiel, zasięg ramienia — tylko przezierna w obu stanach.

**Gracz nie dostaje ścian, ale planer musi znać to, przez co patrzy.** Pole widzenia gracza było
granicą podłogi, po której wolno chodzić, dopóki wszystko, co zatrzymuje ciało, zatrzymywało też
wzrok. Bariera i zamknięte okno z bliska (18d) to łamią, więc serwer wysyła graczowi **gołe odcinki**
(`blocker:sync`, pole `blockers` w `state:sync`) — tylko tego, co zatrzymuje ciało, a nie wzrok,
i tylko tego, co gracz widzi. Przy Dynamicznej liczy to `visibleWalkBlockersFor` per źródło wzroku
(punkty wzdłuż odcinka, `wallSamplePoints`, przeciw wielokątowi **tego** źródła); przy mgle ręcznej
i scenie otwartej `standingBarriers` — bez okien, bo okno należy do planu budynku — a przy mgle
tylko bariery z choć jednym odsłoniętym punktem. Wysyłają: `emitVisionToPlayers` (Dynamiczna),
`emitBlockersToPlayers` z `afterWallChange` i `afterFogChange` (pozostałe tryby). Nowa rzecz, która
zatrzymuje ciało, a nie wzrok, wchodzi przez `wallBlocksMovement` i sama trafi na tę listę.

**`roomSegments` pomija barierę i bramę** — ogrodzenie nie robi z placu pokoju, a lampa dopasowana
do siatki świeciłaby na pas przy płocie.

**Siatka przy otwartym edytorze sceny jest kontrastowa — tylko u MG i tylko na czas edycji (12.09).**
Wymóg MG: kratka nie musi trafiać w mapę idealnie, ale MG ma **sam zauważyć** rozjazd przed aktywacją
sceny — a czarna siatka 35% na ciemnej mapie pod mgłą była ledwo widoczna. `gridStrokes(grid,
contrast, worldPerScreenPx)` oddaje kreski w kolejności rysowania: bez kontrastu jedną (kolor i krycie
sceny, `pixelLine`), z kontrastem obwódkę 3 px ekranu w kolorze przeciwnym (próg luminancji 0,179)
i kreskę sceny z kryciem co najmniej 0,9. Przełącznik „Kontrastowa siatka podczas edycji" pokazuje MG
wygląd zapisany — bez niego suwaka „Krycie" nie dałoby się ocenić. Gracze nigdy tego trybu nie widzą.

**Kratka ze skali mapy liczy się z kolumn i z obrazu — nie z obu osi i nie z obszaru gry (12.09).**
`gridSizeForColumns(imageWidthPx, columns)` oddaje kratkę przyciętą do `GRID_SIZE_MIN`–`GRID_SIZE_MAX`
albo `null`. Kolumny wygrywają decyzją MG: kratka jest kwadratowa, a pliki z paczek nie dzielą się
równo (2896 × 2176 przy 40 × 30 to 72,4 i 72,53 px), więc wiersze są podpowiedzią z `gridCellsAlong`,
a nie drugim wejściem. Szerokość bierze się z `scene.background.width`, bo skalę opisuje nazwa
**pliku**, a `scene.width` bywa innym obszarem gry. Serwer przyjmuje ułamek (`sanitizeScenePatch`
tylko przycina), więc 36,2 px jest zwykłą, zapisywalną wartością.

**Ślad za idącą figurą to odciski butów, a zielone kreski nie wracają (zlecenie MG, 12.09).**
MG zażądał dwóch rzeczy naraz: obie zielone kreski mają zniknąć — ta rysowana pod idącą figurą
i ta pod ciągniętą myszą — a zostawać mają **szare odciski**, te same, którymi 27j rysuje trasę
planowaną. Powód jest z czytania mapy: figura zostawia za sobą dokładnie to, co obiecywała przed
sobą, więc „tędy poszedł" i „tędy pójdzie" czyta się jednym odruchem, a różni je sam kolor.

Jedna droga na trzy przypadki: `drawWalkedTrail(pool, graphics, points, scene, half, overFrom,
alpha)`. Woła ją marsz (`drawMarchTrail`), ciągnięcie (`drawMoveOverlay`) i poświata po
zatrzymaniu (`drawTrail`). `graphics` jest **zapasowym wyjściem**, nie drugą warstwą rysunku:
glif buta leci „wystrzel i zapomnij", a ślad, którego nie widać, byłby gorszy niż kreska, którą
MG kazał zdjąć.

**Czerwień jest odpowiedzią na pytanie, a nie ozdobą.** Zlecenie brzmiało: „ślady mają być
zabarwiane na czerwono w trybie turowym, aby gracz wiedział, jak daleko dojdzie jego postać
w danej turze". Do 12.09 kreska ciągnięcia szła na czerwono **od końca do końca**, czyli mówiła
„za daleko" bez powiedzenia _gdzie_. Granica szarości i czerwieni jest tą odpowiedzią, a liczy ją
`trailOverFrom` w metrach **gruntu** (`metresLeft / costFactor`) — bo ślad leży na ziemi, a nie
w budżecie. Marsz nosi tę granicę w `MarchState.overFrom`, osobno od `budget`: tamten stoi na
`null` przy budżecie niewymuszanym (MG), a kolor śladu ma mówić prawdę także jemu.

**Trzy pule odcisków i żadna nie pożycza sprite'ów sąsiadce.** `FootprintPool` (warstwa +
`Sprite[]`, `visible` mówi ile jest w użyciu) stoi trzy razy: `routePrints` — trasa pod kursorem,
`trailPrints` — ziemia pod figurą idącą **albo** ciągniętą (te dwie się wykluczają: klik
w cokolwiek zatrzymuje marsz, a `updateWalkHover` odpuszcza przy `this.drag`), `fadingPrints` —
poświata, która marsz przeżywa. Do 12.09 pula była jedna i wystarczała, bo poświata była linią;
od kiedy i ona jest odciskami, jedna pula znaczyłaby, że najechanie myszą kasuje ślad dopiero co
przebytej drogi. `TRAIL_FADE_MS` urósł z 1600 do 5000 ms, a gaśnie dopiero na **ostatniej
ćwiartce** życia — ślad blaknący od pierwszej klatki przez większość swojego istnienia jest już
ledwie widoczny, a właśnie wtedy pada pytanie, dla którego leży.

**„Prowadzę tę figurę" mówi pogrubiona obwódka właściciela (zlecenie MG, 12.09).**
Biały przerywany okrąg zniknął — MG zauważył go jako czwarty krąg na żetonie i spytał, po co jest,
skoro figura ma już obwódkę. Odpowiedź brzmiała „to nie to samo": kolorowa obwódka mówi **czyja**
jest figura (zielona — moja, błękitna — cudza gracza, czerwona — NPC) i nosi ją każdy żeton przez
cały czas, a biały okrąg mówił **którą prowadzę**. MG zdecydował mimo to złożyć obie wiadomości
w jedną kreskę.

Rysuje ją `drawSelectionRing` — **na nakładce**, nie w `TokenNode`, i to jest jedyny sposób, w jaki
to może działać: wszystko w `TokenNode` liczy się w pikselach **świata**, a stół ogląda mapę 4096 px
w jednej piątej skali, gdzie kreska szeroka na trzy piksele świata ląduje na pół piksela ekranu
(komentarz na górze `TokenNode.ts` mówi to od 16e). Nakładka mnoży grubość przez `overlayScale()`,
więc obwódka przeżywa oddalenie — ale grubość ma **sufit liczony z kratki** (`extent * 0.14`),
bo bez niego przy oddaleniu zjadłaby cały portret. Ciemna koszulka po obu stronach, jak pod
obrączką PW: pogrubiona kreska leży wprost na rysunku mapy, a ten bywa i czarny, i piaskowy.
Uchwyt obrotu został tam, gdzie był (`outerRadius + 22k`) — kropka na patyku trzyma się sama.

**Kadr portretu na mapie mieszka przy obrazku, nie przy postaci (12.09).** Krążek żetonu jest
kwadratem przyciętym do koła, a portret prawie zawsze prostokątem w pionie z twarzą w górnej
trzeciej — więc ślepy środkowy kadr (`extent / min(w, h)`, kotwica 0,5) dawał tors. MG wybrał
wprost: kadr jest cechą **grafiki**, ustawianą raz przy dokładaniu portretu, i obowiązuje wszędzie,
gdzie ten plik stanie na mapie.

Podział ról jest sztywny i warto go nie mieszać:

- **`shared/portrait-crop.ts`** trzyma cały rachunek — `PortraitCrop { x, y, zoom }` (punkt obrazu
  lądujący na środku kratki plus mnożnik skali pokrywającej), `clampPortraitCrop` (krążek nigdy nie
  wyjeżdża poza obraz; granice zależą od boków grafiki, więc **wymiary są argumentem**),
  `sanitizePortraitCrop` dla drutu i `portraitCropPlacement` dla rysującego. Domyślne
  `{0,5; 0,5; 1}` daje **dokładnie** to, co mapa rysowała przed 12.09 — żadna figura nie drgnęła.
- **`PortraitAsset.cropX/cropY/cropZoom`** to jedyny magazyn. Kadru **nie wypala się w plik**:
  uploady są niezmienne (kopia zapasowa trzyma je na twardych dowiązaniach), a poza mapą oryginał
  ma być widoczny w całości.
- **`TokenNode.fitImage`** wyłącznie stosuje wynik: kotwica **jest** punktem kadru, a sprite stoi
  nią na środku kratki — dzięki temu leżąca figura dalej obraca się wokół środka krążka.
- **`TokenNodeCtx.portraitCrops`** to odwzorowanie **adres pliku → kadr**, bo pyta się o obrazek,
  a nie o figurę: ten sam portret na dwóch żetonach jest ujęty tak samo, a żeton z grafiką spoza
  puli po prostu nie ma wpisu i dostaje kadr domyślny.

**Kadr musi być w podpisie figury** (`signature` w `TokenNode.update`) — inaczej przestawienie go
przez MG nie przerysuje żetonu, bo nazwa, obrazek i PW są te same. To jest jedyna pułapka tej
umowy i ma własny test.

**Kadr wolno wywieźć poza obraz (poprawka z 12.09, tego samego dnia co pierwsza wersja).**
Pierwsze granice pilnowały, żeby krążek nie wyjechał poza grafikę — i MG zgłosił to przy
pierwszym użyciu: liczyły się do **kratki**, a widoczne koło było od kratki mniejsze o obwódkę
właściciela, więc górnych pikseli portretu nie dawało się wciągnąć w krążek. Dziś
`clampPortraitCrop` pilnuje jednego: **punkt kadru ma leżeć na obrazie** (`x`, `y` w `[0, 1]`).
Pustka na brzegu krążka jest wtedy zwykłym stanem, więc `TokenNode` rysuje pod portretem krążek
tła **zawsze** — `PORTRAIT_BACKDROP`, ta sama liczba, co `--map-token-backdrop` w `theme.css`
(pilnuje tego `portrait-crop.test.ts`). Okno kadrowania rysuje ten sam krążek pod podglądem
i pod miniaturą „Tak na mapie".

Kadruje się **wyłącznie mapa** (decyzja MG z 12.09): karta, kreator, czat i panel pokazują wgrany
plik w całości — `.cp-portrait img` ma `object-fit: contain` od 27a z tego samego powodu, a małe
okrągłe awatary zostają przy środkowym `cover`, bo w kółku 1,35 rem cały prostokąt byłby paskiem.

**Pasek PW ma jedną drabinkę na całą aplikację: `tokenHpRung` (12.09).** Gracz widzi dwa paski tej
samej postaci naraz — obrączkę wokół swojej figury i pasek w panelu postaci w lewym górnym rogu —
a do 12.09 mówiły dwoma językami: mapa liczyła **trzy** stopnie z ułamka (zielone > 50 %,
pomarańczowe > 25 %, dalej czerwone), panel **cztery**, ze stanu ran. Ta sama postać bywała więc
na mapie zielona, a w panelu żółta. Teraz obie strony pytają `tokenHpRung` w `shared/figures.ts`.

Progi wychodzą z `WOUNDED_HP_RATIO`, czyli z liczby, którą rdzeń już raz stamtąd wziął, i dają
**dokładnie** to, co `woundStateFromHp` w `systems/cpred` — ale rdzeń tamtego nie woła i wołać nie
może (mapa nie importuje modułów CP RED). Przecięcie jest zapisane w dwóch testach: `figures.test.ts`
sprawdza obie funkcje punkt po punkcie dla dziewięciu maksimów, a `token-ring.test.ts` sprawdza, że
`HP_RUNG_COLORS` w `TokenNode` niesie te same kolory, co nocna paleta `theme.css`.

**Kolory obrączki są przepisane z nocnej palety, nie czytane z CSS-a** — i to nie jest skrót:
płótno mapy zostaje nocne w obu motywach (etap 27e), więc w dzień pasek w panelu przyciemnia się
razem z interfejsem, a obrączka ma zostać jasna. Zmiana `--ok`, `--hurt-light`, `--warn` albo
`--err` w `theme.css` wymaga więc ruchu w `HP_RUNG_COLORS` — inaczej test to zgłosi.

**Promienie oprawy żetonu liczy `map/token-ring.ts`, nie `TokenNode` (12.09).** Ten sam powód, co
przy `camera.ts`: czysta arytmetyka osobno od pliku, który ciągnie Pixi, więc da się ją sprawdzić
liczbami (`token-ring.test.ts`). Trzyma cztery funkcje — `hpRingWidth`, `hpRingCasing`,
`hpRingRadius` i `furnitureRadius` — i jedną decyzję MG: **obrączka PW leży poza kołem portretu**
(do 12.09 biegła wewnątrz obwódki właściciela i zasłaniała twarz). Świadoma cena, wybrana przez MG
wprost: figura wystaje poza swoją kratkę o szerokość paska, więc dwie stojące ramię w ramię
potrafią się obrączkami zetknąć; odrzucony wariant — zwężenie portretu — kosztowałby ~12 %
średnicy twarzy na **każdej** figurze, także tej bez PW.

**Od drugiej poprawki z 12.09 obwódka właściciela też leży poza portretem.** MG napisał to
wprost: zielony okrąg ma mieć znaną grubość i wysuwać się poza grafikę portretu dokładnie o tę
grubość. Stąd `portraitRadius(extent) = extent / 2` (krążek portretu **jest** kratką),
`ownerRingRadius = extent / 2 + RING_WIDTH / 2`, a obrączka PW zaczyna się dopiero za obwódką.
Cena jest ta sama, co przy pasku PW, i MG zna ją z obu decyzji: figura wystaje poza kratkę
o całą oprawę — przy kratce 47 px to ok. 10 px promienia, więc sąsiedzi potrafią się oprawami
zetknąć.

`furnitureRadius(extent, hasHp)` jest jedyną odpowiedzią na pytanie „dokąd sięga figura" i czytają
ją trzy rysunki, każdy z innego powodu: **aureola tury** musi zostać na zewnątrz paska (leży pod
nim w kolejności rysowania, więc pasek by ją zamalował), **klin kierunku** musi się za paskiem
zaczynać (leży nad nim, więc wycinałby w nim dziurę), a **podpis figury** musi zejść pod niego.
Kto dokłada cokolwiek opartego o brzeg żetonu, pyta tę funkcję — nie `extent / 2` i nie
`RING_WIDTH`. W samym `TokenNode` zostaje pole `furniture`, bo klin rysuje się też poza `update`
(ze `showFacing`, w trakcie marszu).

**Płótno mapy nadąża za gospodarzem przez `watchHostSize`, a nie przez `resizeTo` (12.09).**
`resizeTo` w Pixi v8 mierzy się elementem, ale przelicza rozmiar **wyłącznie** na `window.resize`
— elementu nie obserwuje. Mapa stoi w rzędzie z paskami, które zmieniają szerokość, nie ruszając
oknem (lewy HUD zwija się do 2,6 rem, prawy panel ma uchwyt i pamięta szerokość), więc w
`MapRenderer.init` siedzi `ResizeObserver` na gospodarzu, wołający `app.queueResize()` —
`queueResize`, nie `resize`, bo przeliczenie ma iść na następną klatkę. Dalej wszystko jedzie
starą drogą: `renderer.on('resize')` → `viewport.resize` → `applyCameraBounds`. **Nowy pasek
zmieniający szerokość mapy nie potrzebuje niczego własnego** — ma tylko nie omijać gospodarza.
Kamera przy tym zostaje na miejscu (decyzja MG, 12.09): dochodzi sam pas mapy, a jedyne, co się
poprawia samo, to dolna granica zbliżenia u gracza.

**Reguły kamery mieszkają w `map/camera.ts`, a nie w rendererze (11.09).** `MapRenderer` ma 6 tys.
wierszy i ciągnie Pixi, więc arytmetyka kadru — `coverZoom`, `startCamera`, `partyStart` i stałe
`MAP_MIN_ZOOM` / `MAP_MAX_ZOOM` — siedzi obok, w pliku, który da się przetestować bez płótna
(`camera.test.ts`). Renderer z tego korzysta w dwóch miejscach i oba są publiczne:
`setCameraLocked(locked)` (gracz: ekran nigdy nie wychodzi poza mapę — `clamp` bez marginesu
**plus** dolna granica zbliżenia `playerMinZoom` — od 11.10 większe z `coverZoom` i kadru
na `PLAYER_MAX_VIEW_SQUARES_AROUND` kratek; MG: dawny `PAN_MARGIN`) oraz
`frameAround(point, squares)` — kadr startowy gracza, świadomie **osobny od `fitScene`**, bo
`fitScene` odpowiada „gdzie jest ta mapa", a `frameAround` „gdzie jesteś ty".
**Granice przykłada się ponownie przy każdej zmianie rozmiaru płótna** (`applyCameraBounds`
w obsłudze `resize`), bo `coverZoom` zależy od kształtu okna — inaczej rozciągnięte okno odsłania
czerń przy niezmienionym zoomie. Kto dokłada regułę kamery, dokłada ją tam, nie w `MapArea`.

**Kadr startowy wybiera `MapArea`, i robi to raz na scenę (11.09).** Kolejność jest wiążąca:
**własna figura gracza** na tej scenie → **miejsce startu** wyznaczone przez MG → **środek dolnej
krawędzi** mapy. Pamięć „tę scenę już kadrowałem" siedzi w `framedRef`, nie w stanie Reacta, bo
efekt kadrujący rusza także przy każdej edycji sceny przez MG — kamera odrzucana wtedy do punktu
startu wyrywałaby graczowi widok z ręki w środku walki. Jedyny dozwolony drugi kadr to poprawka
w ciągu `CAMERA_REANCHOR_MS` od wejścia: po `scene:activate` figury przyjeżdżają osobnym
`state:sync` chwilę po samej scenie, więc pierwszy kadr bywa robiony, zanim gracz „ma" tu figurę.

**Miejsce startu drużyny to pole sceny, nie obiekt na niej (11.09).** Dlatego nie ma go
w `SCENE_OBJECT_KINDS`, nie zaznacza się go, nie kasuje `Delete` i nie cofa `Ctrl+Z` — jest
**jeden na scenę** i mieszka w pięciu miejscach naraz: `Scene.spawnX/spawnY` (migracja
`scene_spawn_point`), `SceneView.spawn`, `ScenePatch.spawn` (`null` kasuje, brak pola nie mówi
nic), `SCENE_COLUMNS` w `archive.ts` (inaczej eksport sceny gubiłby punkt) i `setSpawn`
w rendererze. Stawia go narzędzie mapy `spawn` (klawisz `G`, tylko MG) **zwykłą łatką sceny**,
bez własnego zdarzenia gniazda. Chorągiewkę widzi **wyłącznie MG**, choć samo pole jedzie do
graczy — to ich kamera je czyta, więc ukrywanie go byłoby ukrywaniem przed właścicielem.

**Tło powitalne gracza jest obrazkiem, a nie sceną (11.09).** Gdy kampania nie ma aktywnej sceny,
gracz dostaje mapę (`uploads/art/welcome-map.webp`, 40 × 30 kratek) zamiast czarnego pola
z komunikatem — ale scena-atrapa z `map/welcome-map.ts` jedzie **wyłącznie** do
`MapRenderer.setScene`, a `sceneStore.effectiveScene` zostaje `null`. To jest cała bezpieczna
część pomysłu: wszystkie drogi, którymi coś wychodzi na sieć albo ląduje w bazie — stawianie
figur, rysowanie, linijka wysyłana innym, ping, efekty walki, mgła — pytają `effectiveScene`
i dostają `null`, więc odmawiają same z siebie, bez ani jednego nowego warunku. Dlatego tło nie
potrzebuje wiersza w bazie, migracji ani jednej linii na serwerze, a MG nie może go skasować.
Umowa na przyszłość: **cokolwiek ma się pokazać bez sceny, pokazuje się tą drogą** — atrapa
wpuszczona do `sceneStore` znaczy narzędzia uzbrojone nad niczym i żądania z nieistniejącym
`sceneId`. MG tła nie dostaje (`isGm` wyłącza sondę): jego „Brak sceny" to komunikat roboczy.
Kratkę atrapa liczy z **wymiarów wczytanego pliku** (`szerokość / 40`), więc podmiana mapy
40 × 30 nie wymaga kodu; nieobecność pliku (świeży klon, świeży VPS) to `null` i dawne zdanie.

**Klient nie zna `characterId` cudzej figury i nie ma poznać (06.09).** `TokenView.characterId`
jest częścią prywatną żetonu od etapu 05, więc `inventory:take` adresuje źródło **żetonem**
(`fromTokenId`), a listę kart, z których wolno brać, buduje serwer (`inventory:sources`). Lista
odbiorców to same nazwy kart drużyny (do 30.09 — wszystkich kart kampanii; #40, umowa w `ekwipunek`)
— ta sama umowa, co `payees` przy przelewie z 23b.

**Wszystko, co wisi przy naklejce żetonu, mieszka w `Token.statusData` i schodzi razem z nią (04.09).**
Kolumna trzyma `{ damage?, timer?, feared?, disabled? }` na status; `disabled` to nazwy
cyborgizacji zdjętych Impulsem EMP — **nazwy, nie id wierszy**, bo czyta je stół, a wiersz karty
może zniknąć, zanim minie minuta. Zapis idzie przez `writeSheetStatusDisabled`, odczyt przez
`readSheetStatusDisabled`, a **kasowanie jest wspólne**: `writeSheetStatusTimer(raw, id, null)`
zdejmuje cały wpis (zostawiając samo `damage`, czyli nastawienie MG). Ta jedna zasada jest
powodem, dla którego „Cofnij" w `realtime/damage.ts` musi po zdjęciu naklejki przelecieć
`statusesAdded` i wyczyścić dane — inaczej po cofniętym trafieniu zostaje zegar i następna walka
ogłasza „Minęła minuta" dla statusu, którego na żetonie już nie ma (błąd znaleziony 04.09).

**Stan figury czyta się z pozycji stołu, a nie z legendy (27j + 04.09).** Podstawka niesie kolor
stanu, naklejka — jego ikonę, ✕ zostaje trupowi, a od 04.09 **portret kładzie się na bok**
(`CONDITION_TILT_DEG` w `TokenNode.ts`) dla `down` **i** `dead`. Obraca się wyłącznie portret —
`image` i `initial`; pierścień, łuk PW, podstawka, imię i naklejki zostają pionowe, bo
przekrzywiony podpis to błąd, a przekrzywione koło to nic. Kąt jest w tabeli obok pozostałych
tabel stanu i **dobiera się go w przeglądarce, przy zoomie stołu**, nie na oko w edytorze:
dwadzieścia stopni wyglądało dobrze w kodzie i było niewidoczne na mapie.

**Co gracz może nazwać figurę, rozstrzyga serwer — od 03.09 przez `Token.publicName`.**
Trzy stany w jednej kolumnie nullable, więc żadna scena nie wymagała konwersji: `null` = gracz
widzi `name` (tak było zawsze), tekst = widzi ten tekst, `''` = nie widzi żadnej etykiety.
Podmiana siedzi **w dwóch miejscach i tylko tam**: `toTokenView` (`realtime/tokens.ts`) wpisuje
`includePrivate ? name : (publicName ?? name)` i sam alias wkłada **do gałęzi prywatnej** —
gracz nie ma się nawet dowiedzieć, że druga nazwa istnieje; `filterCombatForPlayer`
(`shared/combat.ts`) wymienia `name` w wierszu trackera, zdejmuje pole `publicName` i przy
okazji poprawia `grapple.otherName`, żeby Pochwycenie nie nazwało nikogo po prawdziwemu. Nowa
ścieżka, którą figura dociera do gracza, **filtruje nazwę u siebie** — nie w kliencie, i nie
przez trzecie miejsce, które trzeba pamiętać. **Czat wszedł do umowy 13.09, ale na innych
zasadach:** nazwa jest wpisana w **treść** zapisanej wiadomości, więc karta nie podmienia jej per
widz, tylko pisze alias **wszystkim, MG też** — patrz umowa o `tokenTableName` w sekcji `czat`.
Okno przeszukania (38b) filtruje per widz, jak `toTokenView` — do 13.09 pisało graczowi prawdziwą
nazwę.

**Nowe narzędzie mapy dopisuje się do dwóch getterów, nie do czterech list.** `MapRenderer`
pyta o narzędzia w ręku wyłącznie przez `toolSpentThisClick` (gest rozliczony na `pointerdown`
— ściany, lampy, gniazda, osłony, strefy) i `mapToolArmed` (wszystkie, pędzle włącznie).
Pominięcie ich znaczy klik płacony dwa razy: narzędziu i grze pod spodem (błąd #8 z 08.08).
Pilnuje tego `map-click.test.ts`, który czyta `MapRenderer.ts` jako tekst.

**Skróty klawiszowe mają jedno źródło i tak ma zostać.** `MAP_TOOL_KEYS` w
`packages/client/src/shortcuts.ts` czyta obsługa klawiatury w `MapArea` **i** okno pomocy —
nowe narzędzie mapy dopisuje się **tam**, nie w drabince `if`-ów. Pilnuje tego
`shortcuts.test.ts`, który czyta `MapArea.tsx` i `map-area/` jako tekst i przewraca się na literale
`toggleTool('...')` w obsłudze klawiszy.

**Kierunek patrzenia jest stanem serwera i publiczną częścią żetonu.** `Token.facing` (stopnie,
0 = góra, zgodnie ze wskazówkami) pisze drop ruchu, strzał i gałka na pierścieniu zaznaczenia
(`token:facing` — drugie po `token:light` zdarzenie tokenu, które wykonuje **gracz**). Ręczny kąt
trzyma się do następnego **ruchu**, który go nadpisuje. Żadna reguła CP RED tego nie czyta —
to czytelność, nie mechanika.

**Efekt mapy jest przycinany na serwerze, nie w rendererze.** `fx:play` jedzie **per gniazdo**:
kto nie widzi lufy, nie dostaje ani jej, ani dźwięku; kto nie widzi żadnego końca strzału, nie
dostaje niczego. Reguła jest czystą funkcją (`trimMapFxForViewer` w `shared/src/fx.ts`) i ma
własne testy — nowy rodzaj efektu dopisuje się tam, nie w `MapFxLayer`.

**Stan figury zawsze ma naklejkę — a przekreślenie zostaje śmierci.** Od 22.08 `down`
(Nieprzytomny, Śmiertelnie ranny albo samo zero PW) nie przygasza już portretu: mówi o sobie
ikoną statusu i ciemnoczerwoną podstawką, a wielki ✕ przez twarz ma **wyłącznie** `dead`.
Ponieważ `down` bierze się także z samych punktów życia, `fallbackConditionStatusId`
(`shared/src/figures.ts`) dokłada domyślną naklejkę figurze, której żaden status tego nie mówi
— statysta bez karty na zerze PW nie może wyglądać jak zdrowy. Pilnuje tego `figures.test.ts`.

**Nowy rodzaj obiektu na mapie dopisuje się do `SCENE_OBJECT_KINDS` w `shared/scene-objects.ts`
— i nigdzie indziej nie wolno zapomnieć (etap 27k).** Od 27k wszystko, co stoi na scenie,
kasuje się jednym gestem: warstwa → klik w obiekt → `Delete`, a `Ctrl+Z` cofa. Ta jedna lista
trzyma to razem w czterech miejscach naraz:

- `pickSceneObject` w `shared` odpowiada „co jest pod kursorem" — po **jednym rodzaju naraz**,
  bo wywołujący podaje tylko te kolekcje, których dotyczy jego uzbrojone narzędzie. To jest cała
  reguła „warstwa": narzędzie świateł nie złapie osłony, choćby leżała dokładnie pod kursorem.
  Kolejność wpisów w tablicy to kolejność **od wierzchu** (pinezka wygrywa z gniazdem, gniazdo
  z lampą, rysunek przegrywa ze wszystkim) i jest odwrotnością kolejności rysowania warstw
  w `MapRenderer`;
- `armedLayerKind()` w `MapRenderer` mapuje uzbrojone narzędzie na rodzaj; brak wpisu znaczy
  warstwę, która niczego nie łapie (linijka, mgła — nie zostawiają obiektów);
- `deleteSceneObject` w `map-area/scene-objects.ts` to **jedyna** droga kasowania i jest `switch`-em, nie drabinką
  warunków: ósmy rodzaj nie skompiluje się, dopóki nie dostanie tam swojej gałęzi. Każda ścieżka
  sprawdza `ack` i mówi zdaniem, gdy się nie udało — trzy gumki tego nie robiły i chybiony klik
  nie tłumaczył niczego (to był jeden z trzech błędów zamkniętych w 27k);
- `restoreRows` w `realtime/scene-undo.ts` odtwarza wiersz **z tym samym id**. Tam też dopisuje
  się emiter, którym nowy rodzaj rozsyła swoją zmianę.

**Cofanie żyje na serwerze, w pamięci procesu.** `rememberDeletion` (`realtime/undo-buffer.ts`)
wołane **przed** `delete`, z całym wierszem Prismy przepuszczonym przez `scalarRow`. Kosz hurtowy
odkłada całą grupę jako **jedną** pozycję, więc jedno `Ctrl+Z` cofa cały kosz — to zastąpiło okna
potwierdzenia, których kosze nie miały. `undo-buffer.ts` nie importuje **żadnego** modułu zdarzeń
i to jest jedyny powód jego istnienia: zapisuje do niego siedem plików naraz, a odtwarzanie
(które musi znać ich emitery) mieszka piętro wyżej w `scene-undo.ts`.

**Ściany: końcówka rysuje, środek zaznacza.** `wallEndpointNear` w `shared/walls.ts` rozstrzyga
klik przy narożniku (≤ `WALL_ENDPOINT_SNAP_PX`) na korzyść **rysowania łańcucha**, bo promień
trafienia w segment jest większy od promienia przyciągania i bez tego wyjątku nie dałoby się
zacząć nowej ściany dokładnie na rogu istniejącej. Trwający łańcuch wygrywa z jednym i drugim.
(Tryby `lock` i `share`, które do 27l nie zaznaczały nic, **przestały istnieć** — rygiel
i „gracze mogą otwierać" przeszły na kartę segmentu.)

**Podpowiedź nad mapą pisze się `--map-ink`, nie `--text`.** `--map-panel` jest ciemny w **obu**
motywach i taki ma zostać (Pixi rysuje pod nim białe podpisy żetonów), więc kolor pisma
aplikacji daje w dzień czarne na czarnym. Znalezione 23.08 przy 27k; dotyczyło wszystkich
podpowiedzi nad mapą.

**Nowa karta obiektu sceny — trzy miejsca, nie siedem** (etap 27l). Karta jest **jedna** dla
wszystkich rodzajów: ramkę, belkę, zamykanie, `Esc` i kosz daje `SceneObjectCard`, a rodzaj
dokłada wyłącznie **treść** (`SceneCardWall`, `SceneCardCover`, …). Dopisując rodzaj:

- gałąź w `findSceneObject` w `SceneObjectCard.tsx` — `switch` po `SceneObjectKind`, więc
  kompilator nie przepuści braku; tam też zapada, czy karta ma kosz i kto ją w ogóle widzi;
- ikona w `ICONS` — **ta sama, którą nosi narzędzie na pasku**, bo karta ma się czytać jako
  „to, co przed chwilą kliknąłem tamtym narzędziem";
- gałąź w `moveSceneObject` w `map-area/scene-objects.ts`, jeśli obiekt da się przesunąć.

Karta **nie kasuje sama**: `onDelete` przychodzi z `MapArea` i prowadzi do `deleteSceneObject`,
czyli tej samej jedynej drogi, którą idzie `Delete` (umowa z 27k). Okno ma **jeden** klucz
`useWindowPlacement('scene-object')` — karta lampy otwiera się tam, gdzie MG zostawił kartę
ściany, i to jest część zdania „to samo okno" z kryteriów etapu.

**`Esc` wewnątrz karty zamyka kartę na miejscu.** Globalna drabina `Esc` w `MapArea` odrzuca
**każdy** klawisz naciśnięty w polu tekstowym (pierwszy warunek jej obsługi), a karta notatki
sama ustawia kursor w treści — więc karta ma własny `onKeyDown` na `<section>`. Do 27l robił to
prywatny listener `NoteEditor`; przy scalaniu kart trzeba go było przenieść, nie skasować.

**Uchwyty przesuwania i skalowania: geometria w `shared`, decyzja u klienta** (etap 27l).
`shared/scene-handles.ts` sprowadza siedem rodzajów do **trzech kształtów** (punkt, prostokąt,
odcinek) i odpowiada na dwa pytania: `pickSceneHandle` („co kursor złapał") i `dragSceneShape`
(„gdzie to wyląduje"). Renderer nie wysyła nic sam — woła `onSceneTransform(ref, shape)`, a to
`MapArea` wie, którym zdarzeniem obiekt danego rodzaju się zapisuje. Reguły, które łatwo złamać:
róg wygrywa z wnętrzem (inaczej prostokąta nie da się przeskalować), rogi ma tylko to, co da się
rozciągnąć (rysunek jest w prostokąt **wpisany**, więc dostaje sam ruch), a przyciąganie jest
domyślne i wyłącza je `Ctrl` na czas gestu.

### Nowa próbka dźwiękowa mapy

Dźwięk mapy żyje w **czterech** miejscach i wszystkie cztery muszą się zgadzać, bo trzy z nich nie
mają typu, który by tego pilnował:

1. **plik** w `packages/client/public/sfx/` (`.wav` albo `.ogg` — paczki się różnią),
2. `MapFxSound` i `MAP_FX_SOUNDS` w `packages/shared/src/fx.ts` — rdzeń zna nazwę dźwięku, nie
   nazwę pliku,
3. `SFX_FILES` **i** `SFX_GAIN` w `packages/client/src/sfx.ts` (`Record<MapFxSound, …>`, więc te
   dwa pilnuje kompilator),
4. wiersz w `public/sfx/ATTRIBUTION.md` z paczką, autorem i licencją.

Który dźwięk gra która broń, rozstrzyga **jedna tabela** — `ICON_FX` w
`shared/src/systems/cpred/fx.ts`, indeksowana ikoną z `cpredWeaponIcon`. Nie dokładaj drugiego
rozgałęzienia „czy to strzelba" po stronie klienta: renderer ma nie wiedzieć, co to Cyberpunk.

Kompletu pilnuje `packages/client/src/sfx.test.ts` (dźwięk bez pliku i plik-sierota wywalają
test) — tak wyszedł zapomniany `bowstring.ogg` po wymianie próbki cięciwy na `bowstring.wav` 28.08.
Rządek przycisków odsłuchu w „⚙ Ustawienia" usunięto 24.09 na życzenie MG — nie przywracaj go.

**„Jedno kliknięcie w mapę trafia w jedną rzecz" — a to znaczy jedno pole na tryb.**
`mapToolStore` trzyma i `tool`, i `tokenPlacement` (żeton czekający na postawienie), bo to jest
**jedna** odpowiedź na pytanie „co zrobi następny klik w mapę": `setTool`/`toggleTool` odkładają
żeton, `setTokenPlacement` odkłada narzędzie, a `pointer` z pustą ręką jest stanem „ręce wolne".
Do 28.08 żeton mieszkał w `tokenStore`, obok wyboru narzędzia zamiast w nim — i przy oględzinach
26b jeden klik postawił **i** punkt dostępu, **i** żeton. Naprawa z 22.08 (`toolSpentThisClick`)
zdjęła podwójny skutek, ale zostawiła gorszy objaw: żeton wisiał w ręku niewidzialnie, każdy klik
szedł na narzędzie i nic tego nie tłumaczyło. Dokładając trzeci tryb kliknięcia, dopisz go **do
tego samego store'a**, nie obok. Pilnuje `map-mode.test.ts`; kolejność znaczeń w samym rendererze
— `map-click.test.ts`.

**Nowy sposób postawienia żetonu postaci przechodzi przez `TokenPlacement`.** Pole `characterId`
(plus `ownerId` przepisany z karty) niesie wiązanie do `token:create`; bez niego powstaje pusty
krążek o tej samej nazwie, a nie figura postaci — różnica widoczna dopiero w menu żetonu
(„📄 Otwórz kartę postaci") i w pasku PW liczonym z karty. Serwer przyjmował `characterId` od
zawsze; do 28.08 nikt go z UI nie podawał i jedyną drogą do drugiej figury była konsola.

**Klik w figurę, której ten widz nie prowadzi, opisuje ją w pasku i nic więcej (31.08).**
`MapRenderer.onTokenPreview` → `selectionStore.focus(tokenId)` rusza wyłącznie `focusTokenId`;
`tokenId` (sterowanie), ring i podgląd marszu zostają przy figurze prowadzonej. Pasek rozróżniał
opis od sterowania od 27h (`HudContext.steering`) — brakowało tylko drogi, którą cudza figura
mogła do niego trafić, i przez to publiczne rany były dla gracza nieosiągalne.

**Zaznaczenie figur ma dwa wskaźniki, a bramka z 27k zamyka oba (05.09).**
`selectionStore` trzymał do etapu 35 dwie rzeczy: `tokenId` („kto chodzi, gdy klikam podłogę")
i `focusTokenId` („kogo opisuje lewa szyna"). Doszedł trzeci — `groupIds`, czyli zaznaczenie
grupowe. Jest **prywatny jak tamte**: ramka to wskaźnik jednej przeglądarki, nie stan stołu,
i nigdy nie jedzie po sieci. Trzy zdania, które trzeba znać, zanim się go dotknie:

- **Trzyma wyłącznie figury, którymi ten widz może sterować.** Filtruje `MapRenderer`
  (`tokensInMarquee`, `selectAllSteerable`), bo tylko on ma `movableTokens`; u MG przechodzi
  wszystko. Na tej jednej linijce stoi całe „gracz z ramką na całą mapę dostaje pod kontrolę
  wyłącznie swoje figury" — nie ma drugiego sprawdzenia w operacjach grupowych i nie ma go tam
  potrzeby, bo każda z nich i tak idzie zwykłym zdarzeniem figury.
- **Pojedynczy wybór zeruje grupę, ale `select(null)` jej nie rusza.** `select(null)` leci przy
  **każdym** zakończonym marszu; gdyby zerował, marsz jednej figury z zaznaczonej szóstki
  gubiłby pozostałe pięć. Zerowanie siedzi więc w gałęzi „wybrano figurę", nie na wejściu.
- **Bramka wykluczająca ze scenerią (27k) ma teraz dwa wejścia.** `sceneSelectionStore.select`
  woła `select(null)` **i** `clearGroup()`, a subskrypcja w drugą stronę reaguje i na nowe
  `tokenId`, i na nowe `groupIds`. Bez obu połówek `Delete` miałby pod ręką ścianę i sześć
  figur naraz — dokładnie tę niejednoznaczność, której umowa z 27k zabrania.

**Kotwicę grupy wybiera store, a renderer wyrównuje się do niej `syncSteering` (05.09).**
Przy pojedynczym wyborze źródłem jest **renderer**: `setSelection` ustawia pierścień i odsyła
`onSelectionChange`, a store jest lustrem. Przy grupie jest odwrotnie — co ostatecznie wyszło
z `Shift`+kliknięcia, wie tylko store, więc to on wyznacza kotwicę (pierwsza figura listy).
Wyrównanie mapy nie może iść przez `setSelection`, bo tamto odesłałoby `onSelectionChange` →
`select(anchor)` → a ten świadomie zeruje grupę: ramka kasowałaby sama siebie. Stąd
`syncSteering(tokenId)` — ta sama robota bez zgłaszania zmiany z powrotem. Nowa droga, która
ustala prowadzoną figurę **poza** rendererem, ma używać jej, a nie `setSelection`.

**Ping jest gestem, nie stanem — i dlatego nie ma store'a (05.09).**
`map:ping` (`realtime/ping.ts`) jest zbudowany na `ruler.ts` co do joty: bez zapisu w bazie, bez
`seq`, bez powtórki przy resynchronizacji, do pokoju sceny i **z pominięciem nadawcy**
(`socket.to`), bo pingujący rysuje kółko u siebie od razu. U klienta idzie przez moduł
`map-ping.ts` — nie przez zustanda — z tego samego powodu, dla którego modułem jest `map-fx.ts`:
nic tutaj nie przeżywa klatki, a subskrybent store'a przeliczałby drzewo komponentów za rzecz,
która już się stała. `pull` („przyciągnij widok") przyznaje **wyłącznie serwer i wyłącznie MG**;
prośba gracza nie jest odmową — ścina się do zwykłego pingu, żeby gest zrobił mniej, a nie padł.

**Kopia figury to zdarzenie serwera, nie pętla `token:create` u klienta (05.09).**
`token:duplicate` istnieje z trzech powodów naraz, i każdy z nich sam by wystarczył:
numeracja liczy się **z całej sceny** (klient trzyma tylko figury, które wolno mu widzieć, więc
kopia zrobiona z jego listy nazwałaby się tak samo jak ukryta figura MG); `combatProfile` jest
kolumną, której klient nie dostaje w całości; a `characterId` **nie jedzie** — dwie figury na
jednej karcie to dwa paski PW nad jednym zestawem punktów. Z karty bierze się jedno: **rozmiar**
puli PW, żeby kopia figury związanej z NPC-em miała pasek tej samej wysokości. Kopia jest
**świeżą figurą**: pełne PW, bez naklejek, ran i listy „boi się". Miejsce upuszczenia jedzie
opcjonalnie (`x`, `y`) i jest życzeniem, nie rozkazem — `snapTokenPosition` przyciąga je do
kratki i zawraca w granice sceny.

**Nazwa kopii powstaje z rdzenia, nie z pełnej nazwy** — `nextTokenCopyName` w
`shared/src/tokens.ts`. Ucinana jest wyłącznie **końcowa liczba oddzielona spacją** („Ganger 2"
→ rdzeń „Ganger"), więc „MOX-7" i „Ganger 2.0" zostają w całości. Bierze **najniższą wolną**
liczbę, nie „ostatnia + 1", żeby po skasowaniu „Gangera 2" numery nie rosły w nieskończoność.
Przy limicie `TOKEN_NAME_MAX_LENGTH` przycinany jest **rdzeń**, nigdy numer: kopia bez numeru
przestałaby być rozróżnialna, a o to w tym całym chodzi.

**Operacja grupowa to pętla po zwykłych zdarzeniach figury (05.09).**
`TokenGroupBar` nie ma ani jednego własnego zdarzenia poza `combat:add` (to bierze listę od
etapu 14, bo kolejka inicjatywy jest jednym stanem i przepisanie jej sześć razy pod rząd byłoby
sześcioma przetasowaniami). Reszta — ukrycie, naklejka, kosz, kopia — jedzie po jednym
`token:update` / `token:delete` / `token:duplicate` na figurę, i **to jest cała ochrona
uprawnień**: pętla dziedziczy odpowiedzi serwera zamiast powtarzać je u siebie. Przy jednej
aktywnej sesji koszt sześciu zdarzeń zamiast jednego nie ma znaczenia (umowa o skali z
`CLAUDE.md`). Odmowy mówią **jednym zdaniem o całej paczce** („nie udało się przy 2 z 6"),
nie sześcioma o każdej figurze — inaczej jedna zerwana operacja zalewałaby czat.

**Kosz grupowy pyta zawsze, także na poligonie.** `confirmDestructive` z 23.08 dotyczy
obiektów sceny, które wracają `Ctrl+Z`; figury nie wracają — ich id noszą inicjatywa i runy
Sieci. Dlatego `Delete` figur nadal nie dotyka (odstępstwo od Foundry zostaje w mocy), a jedyna
droga do usunięcia paczki prowadzi przez guzik z pytaniem niosącym liczbę.

## czat — Rodzaje wierszy, widoczność, filtr

- **Nowa karta podpisana figurą zapisuje `figure: await chatFigure(deps, { tokenId | combatantId | characterId })` (21.12, etap 89)** — bez tego wiersz nie ma avatara i nic tego nie zgłosi. Stempel (`ChatMessage.figure`, `realtime/chat-figure.ts`) niesie obrazek i `seenBy`: graczy, którzy mieli NPC-a na mapie w chwili wpisu (liczy `fetchSceneTokensFor`, żadnej drugiej reguły). `redactChatMessage` zamienia resztę na `concealed` i zdejmuje `seenBy` każdemu, także MG. **Portret figury wkładany do treści karty obok (jak `portraitUrl` bota i psa) trzeba dopisać do `redactFigure`**, inaczej wyjdzie bokiem. Rozgłoszenie przez `broadcastChatMessage` jest bezpieczne (`emitPerViewer`), surowy `io.to(room).emit('chat:message')` — nie. W kliencie `ChatAvatar` w `.chat-message-meta`; inicjał w atrybucie, nie w tekście. Wiersze Sieci, stref, Wsparcia i leczenia biorą `ChatFigureRef` jako argument; LOD, Demon, pojazd i strefa podają `{}`.
- **Głosem i gestem psa gracz nie steruje: `animal:voice` ma `role: ROLE_GM`, a pies w ręku odzywa się odruchem (13.12, zlecenie MG)** — `AnimalVoiceBar` stoi w `CombatHud` tylko przy `isGm`. `attacks.ts` (atak bez `autoDamage`) i `applyDamageToFigure` (figura stała na nogach i straciła PW) wołają `animalFightVoice` ze szwu `animal-hooks.ts`, a `animals.ts` dobiera dźwięk i gest: `defaultCreatureExpression('bite', …)` albo `creaturePainExpression`. Rana odzywa tylko psa w trybie `manual`, ugryzienie — każdego, którym ruszyła ręka (także po „Wstrzymaj”). Figura schowana przez MG milczy, „cicho” obowiązuje. Nowy powód do głosu w walce to kolejny `AnimalFightMoment`, nie drugi wiersz składany na boku.
- **Głos psa słychać: `receiveCreatureVoice` → `playCreatureSound` (`sfx.ts`), ujęcia z `CREATURE_SFX`, pliki robi `tools/audio/dog-voices/build.py` (12.12, zlecenie MG)** — dźwięk gra przy każdym świeżym wierszu `animal` według `animal.sound`, także bez figury na mapie (psa za ścianą słychać), nigdy dwa razy z rzędu to samo ujęcie. Pliki `public/sfx/<gatunek>/<dźwięk>-<n>.ogg` **nie powstają ręcznie**: wymiana głosu to `pick` w `candidates.json`, `build.py`, liczba `takes` w `CREATURE_SFX` i wiersz w `ATTRIBUTION.md`; zgodności pilnuje `sfx.test.ts`. Nowy gatunek = nowy katalog i wpis w `CREATURE_SFX`. Kły mają własny dźwięk mapy `bite` (`ICON_FX.fangs`), który gra też przy chybieniu.
- **Obszar na karcie ataku u gracza ma zawsze `ownOnly`, a stożek także `struck` (12.12, zaległość)** — `redactChatMessage` obcina `area.targets` do własnych figur widza, więc pusta lista znaczy „nikt z twoich”, nie „nikogo nie było”: zdania „W stożku nikogo nie było” i „Wybuch nikogo nie dosięgnął” czyta tylko MG. `ownOnly` idzie także przy liście nieobciętej (inaczej sam znacznik zdradzałby obcą figurę). Werdykt karty i zwiniętej linii bierze `coneStruck` (`chat-attack-thread.ts`), nigdy samą listę.
- **Wiersz `animal` w kliencie: `AnimalRow` (`ChatPanel.tsx`) i dymek nad figurą (`creature-voice.ts` → `map/CreatureBubbles.ts`) (11.12, etap 83c2)** — wiersz to podpis imieniem psa z portretem (bez portretu — sylwetka `hud/dog.svg`), tekst przez `InlineMarkdown` (kursywa = opis dźwięku i mowa ciała), **bez konta gracza nawet w podpowiedzi**. Dymek odgrywa tylko **świeży** wiersz (`fresh` w obsłudze `chat:message` → `receiveCreatureVoice`; historia i resynchronizacja nie), a rysuje go `MapRenderer.showCreatureBubble` wyłącznie przy figurze, którą klient ma u siebie (serwer nie wysyła figur spoza pola widzenia — szczekanie zza ściany zostaje samym wierszem). Dymek jest zdarzeniem jak ping: warstwa nakładek nad mgłą, stały rozmiar na ekranie (`overlayScale`), jedzie za figurą 3,2 s, nowy głos tej samej figury zastępuje stary, zmiana sceny czyści. Tekst dymka — `bubbleTextOf` (podkreślniki precz, sam opis kursywą).
- **`animal` — głos psa, jawny jak `say` (11.12, etap 83c1)** — `AnimalLogEntry` (`shared/creatures/protocol.ts`: karta, figura, gatunek, `sound`, `body`, portret), tekst wiersza składa **wyłącznie** serwer (`composeCreatureLine` w `animal:voice`; żądanie nie ma pola tekstu), podpis `speakerName` = imię psa, autor = konto, które nacisnęło. Siedem miejsc z umowy niżej: `ChatKind`, `chatCategoryOf` (`talk`), `toChatMessageView`, `visibleTo` w **obu** gałęziach, `BY_KIND` (`mine` u właściciela); `FullMessageRow` i dymek to 83c2 (do tego czasu wiersz rysuje się domyślnym wierszem rozmowy). Kronikarz i boty go nie czytają (biorą tylko `say`). `/jako` za figurę-psa odmawia `ANIMAL_NO_SPEECH` (`sceneNpcSpeakers` zna `creature`).
- **`chaseplan` — pytanie planu rund pościgu, wyłącznie dla MG (21.11, etap 72f3)** — `ChasePlanLogEntry` (`shared/chase-plan.ts`), siedem miejsc z umowy niżej, przy czym `visibleTo` ma rodzaj **tylko w gałęzi MG** (wzorem `gmrolltable`), a autorem jest konto MG kampanii — gracz nie dostaje karty ani na żywo (`deliverChatMessageTo` z `includeGm`), ani w historii. Rubryka „Walka”, `isPending`, dopóki `status: 'waiting'`; rodzaj `plan` w „Czeka na MG” (`gmAttentionItems`, `GM_DECISION_KINDS`, `GM_DECISION_BODIES`). Karta zmienia się `chat:update` tylko do MG (`updateCard` w `realtime/chase-plan.ts`). Kronikarz i boty jej nie czytają (biorą wyłącznie `say`).
- **`chaserace` — karta Wyścigu rundy pościgu, jawna (20.11, etap 72c)** — `ChaseRaceLogEntry` (`shared/chase.ts`), siedem miejsc z umowy niżej plus `redactChatMessage` (kości i rozbicie wiersza z `ownerId: null` — kierowcy-NPC-a — tylko u MG) i rodzaj `race` w „Czeka na MG” (`gmAttentionItems`, `GM_DECISION_KINDS`, `GM_DECISION_BODIES`; treść z `ChaseRaceSummary` + `ChaseRaceDecision` z `ChaseRaceCard.tsx`). Karta zmienia się `chat:update` (`updateRaceCard`); `isPending` trzyma ją nad filtrem, dopóki `status: 'waiting'`.
- **Karta rzutu mówi postacią — bez konta gracza (05.11, decyzja MG)** — `RollRow` (`ChatPanel.tsx`) pisze `roll.actor`, a konto, które rzucało (`message.authorName`), dostaje tylko MG w podpowiedzi „Rzucał: …” (tak jak prośba o Test z 04.11). Dawny dopisek `(Konto)` (`.chat-roll-actor-by`) usunięty. Nowa karta czatu z postacią i kontem robi to samo; rzut `/r` z czatu bez postaci dalej podpisuje konto (nierozstrzygnięte).
- **`/jako <imię>` mówi za bota albo za NPC-a z figury na scenie MG (04.11, zaległość 66c)** — `persistAndEmitAsBot` (`realtime/chat.ts`) najpierw szuka bota (`speakAsBot`, portret bota), a bez niego figury sceny, którą MG ogląda, bez gracza (`sceneNpcSpeakers`: `ownerId` figury i karty puste). Wiersz NPC-a to zwykły `say` konta MG z `speakerName` = imię dla stołu (`tokenTableName` — `publicName` wygrywa, ale MG może wpisać też prawdziwe), bez `botId` i portretu; boty słyszą go jak wiersz `gm_as_bot`. Imiona figur dochodzą do `parseChatInput` tylko dla poleceń MG, więc wielowyrazowe imię działa bez cudzysłowu.
- **Przebieg ataku to widok, nie wiersz — `foldAttackThreads` (`client/src/chat-attack-thread.ts`) (03.11, zlecenie MG)** — atak, rzut obrażeń za niego (`RollDamageMeta.attackMessageId`), każde nałożenie tego rzutu (`DamageLogEntry.sourceMessageId`) i skutek amunicji z Testem (`DamageLogEntry.attackMessageId`) zostają **osobnymi wierszami w bazie**; `ChatPanel` składa je w jedną kartę (`AttackThreadRow`), która stoi na miejscu **najnowszego** kroku. Rozliczony przebieg (`attackThreadSettled`) zwija się do linii z werdyktem i skutkiem (`attackThreadSummary`), klik rozwija; zwinięte karty zostają w DOM-ie pod `hidden` (E2E liczy `.chat-roll` i czyta `data-total` jak dawniej). Atak i starcie (`isCombatThreadRoot`) stoją przy „Rzutach” **albo** „Walce”; „to dotyczy mnie” przebiegu to najmocniejsze z jego kroków. Nowy krok przebiegu (karta wynikająca z ataku) → pole z id karty ataku i gałąź w `parentIdOf`; nowy stan „czeka na kogoś” na karcie ataku → gałąź w `attackThreadSettled`, inaczej przebieg zwinie przyciski.
- **Karta rzutu jest gęsta: tytuł w nagłówku, kości z modyfikatorami w jednym wierszu, jeden wiersz plakietek (03.11, zlecenie MG)** — `RollRow` (`ChatPanel.tsx`) kładzie tytuł i formułę w `.chat-message-meta` (zawija się, godzina trzyma prawą krawędź), `RollDice` + `RollBreakdown` w `.chat-roll-line`, a plakietki rzutu (krytyk, Fumble, Rana krytyczna, wynik) zbiera w tablicę i oddaje `AttackRow` / `OpposedRow` jako `leadBadges` — stoją w jednym wierszu z werdyktem. **Dużej sumy nie ma:** „= N” za kośćmi pisze `rollShowsTotal` (`chat-roll-total.ts`), chyba że `outcome.detail` zaczyna się tą sumą (Test, „21 > PT 15”); nowy wynik serwera nie musi o tym wiedzieć — w najgorszym razie suma stoi dwa razy. **E2E czyta sumę z `data-total` karty `.chat-roll`** (`rollTotals`), nie z tekstu. Nowa plakietka rzutu → do tablicy `badges`, nie osobny `.chat-roll-badges`. Cele obszaru i ognia zaporowego (`.chat-attack-checks`) to kafle w linii, karta obrażeń (`.chat-damage-body`) płynie wierszem — plakietki i opisy ran zawsze od nowej linii.
- **„Wyczyść czat” MG to `chat:clear` z `confirm: true` (24.10)** — `chatClearEvent` (`realtime/chat.ts`, `role: ROLE_GM`) kasuje `deleteMany` wszystkie wiersze kampanii, rozsyła `chat:clear` (`ChatClearedPush`, bez `seq`, jak `chat:recolor`) do stołu i poczekalni i odświeża licznik streszczenia (`emitJournalPending`). Klient: `clearFeed` w `chatStore` (wiersze, wstrzymane rzuty, notki, `botTraces`; szkic zostaje). Bez `confirm: true` — `BAD_REQUEST`, żeby byle wywołanie (np. sonda bezpieczeństwa E2E) nic nie usunęło. Przycisk z koszem na końcu `.chat-filter-bar` tylko u MG, pytanie w `ConfirmDialog` (`.chat-panel` ma `position: relative`). Nowy magazyn karmiony wierszami czatu, który nie liczy się z `items`, potrzebuje gałęzi w obsłudze `chat:clear`.
- **Kolor autora to `authorColor` wpisany w `toChatMessageView` (24.10, etap 60c)** — `chatAuthorColor` (`shared/chat.ts`): gracz zawsze swój, MG `gm` tylko na tym, co pisze sam (`gmWroteItself`), NPC i karty serwera bez koloru. Członkowie kampanii jadą w `INCLUDE_CHAT_NAMES` (`campaign.members`) — **nowe zapytanie budujące widok czatu bierze tę stałą**, inaczej `tsc` odmówi. Paleta to nazwy (`PLAYER_COLORS`, `playerColors` po `joinedAt`), barwy `--player-*` w `theme.css` (noc i dzień, `player-palette.test.ts`); wiersz wybiera barwę `[data-author-color]` → `--player`. Wiersz ma **najwyżej jeden** pasek: przy krawędzi `--self` dla moje/do mnie, inaczej `--player`, a karty czatu **nie mają własnej kolorowej lewej krawędzi** (MG 24.10 — nowa karta też nie; stan karty niesie napis albo przygaszenie); **bez inicjału gracza przy nicku** — imiona kont nie pojawiają się w rozgrywce (MG 24.10). Zmiana MG: `POST …/players/:userId/color` → `chat:recolor` → `recolorAuthor`.
- **Grupy kart i ikona rubryki liczy `chat-grouping.ts` i opakowanie, nie karta (24.10, etap 60b)** — karta doklejona do poprzedniej dostaje `.chat-row--cont` (CSS chowa jej `.chat-message-meta`, godzina w `title`), a sklejają się tylko rodzaje z białej listy `chatHeaderKey` (klucz = wszystko, co pokazuje nagłówek). Nowy rodzaj, którego nagłówek to sam mówiący, dopisuje się tam; bez wpisu zostaje przy pełnym nagłówku. Ikonę rubryki podaje `FeedRow` zmienną `--chat-kind-icon` z `CATEGORY_BUTTONS`, a rysuje `.chat-message-meta::after` — **karta ma dalej dokładnie jeden nagłówek `.chat-message-meta`**, inaczej dostanie dwie ikony i schowa niewłaściwy.
- **„To dotyczy mnie” liczy `chatInvolvement` w `shared/src/chat.ts`, nie karta (24.10, etap 60a)** — `'mine' | 'forMe' | 'awaitingMe' | null` z pól, które wiersz już niesie, porównanych z własnym id (+ figury gracza z `tokenStore`; u MG pusto). Klasę `.chat-row--mine` / `--for-me` / `--awaiting-me` daje opakowanie w `FeedRow` (`ChatPanel.tsx`), a pasek, podkład i „▶ Ty” rysuje CSS (`02-chat-dice.css`, tokeny `--self*`) — karta nie wie, kto na nią patrzy. Nowe pole z właścicielem albo adresatem → gałąź w `awaitsMe`/`concernsMe` i wiersz w `chat-involvement.test.ts`. Filtr „Ja” to `mineOnly` w `chatFilterStore` (klucz `vtt.chat.mineOnly`); `isPending` **i** `awaitingMe` wygrywają z każdym filtrem.
- **`gmrecovery` — prywatna karta „zastrzyku” (24.10, etap 59b)** — ten sam `RecoveryLogEntry` co `recovery`, ale tylko autor, `recipientId` (właściciel celu) i każdy MG (`visibleTo` MG; gracz przez `authorId`/`recipientId`); doręcza `postPrivateRecoveryCard` (`realtime/chems.ts`) przez `deliverChatMessageTo`. Rysuje `RecoveryRow`, rubryka „Stół”. Narkotyk, alkohol, trucizna, koniec działania — zawsze tym rodzajem.
- **Notka lokalna pamięta swoje miejsce w kanale — `afterId` (18.10, #81 z T9b)** — `addNote` zapisuje id najnowszego wiersza serwera (`null` przy pustym czacie), a `applySync` odbudowuje kanał przez `mergeNotes` (`stores/chatStore.ts`): każda notka staje za ostatnim wierszem o id ≤ kotwicy, więc po restarcie serwera albo zerwanym gnieździe nie zjeżdża pod nowsze wiadomości. Nowe miejsce, które wkłada do `items` coś lokalnego, idzie przez `addNote`, nie przez ręczne `{ type: 'note' }`.
- **Czat w poczekalni: gracz pisze, MG przygotowuje dalej po cichu (10.10, decyzja MG)** — `chat:send` jest na `BETWEEN_SESSIONS_EVENTS`, a sam handler (`inLobby` = `socket.data.atTable !== true`) odmawia `/r` i `/tab` (`SESSION_NOT_RUNNING`) i nie daje botów (ani odpowiedzi, ani szeptu). `say` z poczekalni zapisuje się z jawnym `prep: false` (`NewChatMessage.prep` nadpisuje domyślne z `db.ts`) i idzie `broadcastChatMessage(…, lobby = true)` — do stołu i do całego `lobbyRoom`. Każdy inny wiersz bez sesji to dalej przygotowanie MG; nowa droga, która ma dotrzeć do poczekalni, musi zrobić oba kroki, inaczej zniknie z historii pozostałych graczy.
- **Gracz mówi postacią (01.10, #45)** — `say` i szept do bota gracza zapisują `speakerName` = imię postaci (`playerSpeakerName` w `realtime/chat.ts` → `speakingCharacter`); MG i gracz bez postaci — `null` (nazwa konta). Widok niesie wtedy `accountName` (konto w podpowiedzi autora). Po zapisie wypowiedzi `say` (gracz, MG, NPC) idzie `emitJournalPending` → `journal:pending` do pokoju MG (#43).
- **Co gracz może zobaczyć z karty czatu, przycina `redactChatMessage` — w historii I w dostarczeniu (30.09, #40)** — `deliverChatMessageTo` (karty prywatne, `chat:update`) woła ją per gniazdo od 30.09; wcześniej przycinała tylko historia i `broadcastRedactedChatMessage`, więc karta przekazania niosła graczowi na żywo id karty NPC-a. Nowe pole tajne dla gracza — gałąź w `redactChatMessage`, typ widoku z polem opcjonalnym (wzór `InventoryMoveView`).
- **Nazwa figury w karcie czatu idzie przez `tokenTableName(token, realName)`** (`shared/tokens.ts`, 13.09) — alias u wszystkich, MG też; `''` → „Nieznajomy". Rzut z samej karty (bez żetonu) pisze nazwę karty. Uczestnik kolejki: `combatantTableName`, nie `combatantName`.
- **Widoczność wyniku to RODZAJ wiersza czatu**: `rolltable` publiczny, `gmrolltable` cichy — wzorem `roll`/`gmroll`. „Pokaż stołowi” **dokłada** publiczny wiersz (treść z zapisanej karty, nie z żądania), bo `visibleTo` jest białą listą rodzajów w zapytaniu do bazy.
- **Nowy rodzaj wiersza czatu** — `chatCategoryOf` w `shared/src/chat.ts` + `toChatMessageView` + gałąź `FullMessageRow`. Pominięcie = wiersz w grupie „Stół".
- **Nowy rodzaj wiersza czatu** — `chatCategoryOf` w `shared/src/chat.ts` (grupa filtra); wiersz czekający na decyzję jest wyjęty spod filtra przez `isPending` w `ChatPanel`.
- **Nowy rodzaj wiersza czatu ma SIEDEM miejsc (od 60a, 24.10)** — `ChatKind`, `chatCategoryOf`, `toChatMessageView`, **`visibleTo` w `chat-io.ts`** (biała lista rodzajów: wiersz spoza niej znika z historii i widzi go tylko autor; rodzaj publiczny do **obu** gałęzi, gracza i MG), `FullMessageRow`, `isPending` (gdy czeka na decyzję) i **wpis w `BY_KIND` w `chat-involvement.test.ts`** — `satisfies Record<ChatKind, …>` nie skompiluje się bez niego, a gałąź w `chatInvolvement` dopisuje się, gdy wiersz ma właściciela albo adresata.

---

**Przebieg ataku na czacie (03.11, zlecenie MG z `POMYSLY.md`).** Atak, Unik, rzut obrażeń
i ich nałożenie były czterema wpisami, a przy granacie — jednym atakiem i kartą nałożenia na
każdy cel. Notatka w `POMYSLY.md` zakładała wiersz-matkę na serwerze; MG wybrał (03.11) sklejanie
po stronie klienta, bo wiersze w bazie są czytane przez historię, boty, kronikarza, eksport
i „Cofnij”, a karta nałożenia niesie PW przycinane per widz (`redactChatMessage`). Klient składa
więc to, co widz i tak dostał: widz bez karty-matki (atak MG rzucony w ukryciu, starsza historia
niewczytana) widzi kroki osobno, jak przed zmianą. Decyzje MG: przebieg **zjeżdża na dół** —
stoi tam, gdzie jego najnowszy krok; rozliczony **zwija się sam** do linii „strzelec → cel,
werdykt, przebicie i PW, rany i stan ran” (bez kości), klik rozwija, „Zwiń” zwija; widać go
przy „Rzutach” lub „Walce”; zakres — strzał, cios, obszar, ogień zaporowy, zwarcie
i Konfrontacja. Unik, „Broń się” i „Postaw się” już przepisywały kartę w miejscu, więc starcie
nie ma kroków — tylko się zwija. Duszenie i Rzut to nowe Akcje w kolejnych rundach i zostają
osobnymi kartami (decyzja MG). Jedyna zmiana serwera: karty skutków gazu, łzawiącego i EMP
powstawały **przed** kartą ataku i bez powiązania — teraz `resolveAmmoChecks` zbiera je
(`AmmoFailureCard`), a `performAttackRoll` wysyła je po karcie ataku z `attackMessageId`
(`postAmmoFailureCards`; gdy karta ataku nie powstała, idą bez id, bo PW i stany już zeszły).
Przy okazji przestały wyprzedzać kości ataku. Rozliczenie: Unik czeka (`evasionPending`),
„Popraw strzał” czeka (`smart`), trafienie czeka na rzut i na żywy wpis nałożenia tego rzutu
(„Cofnij” otwiera przebieg z powrotem), wybuch, który wszystkich ominął, nie czeka. Ikona
rubryki i „▶ Ty” stoją tylko na karcie ataku (`.chat-thread-step` je chowa) i na zwiniętej linii
(`.chat-thread-head`) — tymi samymi regułami, co `.chat-message-meta`.

**Gęsta karta rzutu (03.11, zlecenie MG).** Gracze rozciągają prawą belkę, a karta rzutu
układała wszystko w pionie: nagłówek, tytuł z dużą sumą (2,1 rem), kości, źródła modyfikatorów,
każda plakietka osobno, potem kreska i werdykt ataku. Teraz przy szerokiej belce Test to trzy
linie (nagłówek z tytułem, kości z modyfikatorami, plakietki), a przy wąskiej zawija się jak
dawniej. Decyzje MG: dużą sumę usunąć (Test ma ją w plakietce, reszta „= N” za kośćmi), w jednym
wierszu nagłówek z tytułem, kości ze źródłami, wszystkie plakietki, a cele obszaru jako kafle;
zakres — rzuty i karty walki; sklejanie kart jednej mechaniki odłożone (`POMYSLY.md`).
`.chat-attack` nie ma już kreski nad sobą (`display: contents`), a pusty `.chat-roll-badges`
znika (`:empty`), bo karta obrażeń rysuje go zawsze.

**Kolor gracza na czacie (24.10, etap 60c).** Kolor jest wspólny dla stołu, więc liczy go serwer,
nie klient — przy budowie widoku, przed przycięciem per widz; historia, rozgłoszenie i dostarczenie
dostają go tą samą drogą, a gracz nieobecny ma kolor jak obecny. Domyślny kolor zależy od kolejności
dołączenia **wszystkich** członków, dlatego `INCLUDE_CHAT_NAMES` dociąga członków kampanii (Prisma
robi to jednym zapytaniem na stronę historii). MG zmienia kolor trasą REST zarejestrowaną po
gniazdach (`registerPlayerColorRoute`), która rozsyła `chat:recolor` do stołu i poczekalni; eksport
kampanii niesie `members[].color`, cofnięcie członków nie rusza. Uwaga MG z 24.10: najwyżej jeden
pasek przy krawędzi wiersza — biały „ja” wygrywa z kolorem autora.

**Grupy kart czatu (24.10, etap 60b).** Kolejna karta tego samego nagłówka w 2 min od
poprzedniej traci nagłówek — rozstrzyga `chatContinuations(rows, breaksGroup)` w
`client/src/chat-grouping.ts`, liczone w `ChatPanel` na `feed` (po filtrach; `null` za separatorem)
i osobno w każdej grupie ukrytych wierszy. „Ten sam nagłówek” to `chatHeaderKey` — biała lista, bo
karty serwera mają autora MG, a nagłówek o kimś innym (obrażenia celu, akcja działającego). Przerywa
`isPending` i `forMe`/`awaitingMe` po obu stronach. Ikonę rubryki rysuje
`.chat-row .chat-message-meta::after` z maską `--chat-kind-icon` (`order: -1`, przed „▶ Ty”
z `::before`); token jest na liście lokalnych w `theme.test.ts`.

**Podpis wypowiedzi gracza i licznik streszczenia (01.10, #45 i #43).** `speakerName` jest
jednocześnie autorem na czacie, podpisem w historii bota i w transkrypcie kronikarza
(`speakerName ?? author.name`), więc postać wpisuje się **przy zapisie**, a nie przy odczycie
(decyzja MG: „Kowal” wszędzie, konto w podpowiedzi). Lista „przy stole” w prompcie
(`campaignParticipants`) pomija konta, które mają postać; szept bota idzie do postaci
(`whisperWith`). Nowe miejsce, które zapisuje wypowiedź `say`, woła `emitJournalPending` —
inaczej licznik „Zakończ sesję i streść (N)” u MG stoi do wejścia w zakładkę.

**Nazwa figury w karcie czatu idzie przez `tokenTableName`, nigdy wprost z `token.name` (13.09).**
Alias `Token.publicName` (03.09) zasłaniał nazwę na mapie i w kolejce, a ponad pięćdziesiąt miejsc
w `realtime/` wpisywało `token.name` w treść kart: atak, obrażenia, zwarcie, Konfrontacja, strefy,
Sieć, dziennik Akcji, „Minęła minuta". Karta jest zapisana raz i każda historia zwraca ją taką
samą, więc podmiana per widz nie wchodzi w grę — **decyzja MG: alias u wszystkich, także u MG**
(edytor figury i tak pokazuje obie nazwy). `tokenTableName(token, realName)` dostaje to, co karta
napisałaby bez aliasu — nazwę karty gracza albo żetonu figury MG — i rozstrzyga wyłącznie alias;
pusty daje „Nieznajomy" (`TOKEN_UNLABELLED_TABLE_NAME`). Uczestnika kolejki nazywa
`combatantTableName`; `combatantName` zostaje dla widoku trackera, który podmienia
`filterCombatForPlayer`. **Rzut z samej karty** (bez żetonu: cyborgizacje, ekonomia, wezwania,
Wsparcie, rzut z karty statysty) pisze nazwę karty — alias należy do żetonu (decyzja MG). Zawężony
typ `Pick<Token, …>` bez `publicName` nie przepuści aliasu — `tsc` to łapie, tak było w `netice.ts`.
Karty zapisane przed 13.09 zostają z prawdziwą nazwą. Ślad bota (`bot-combat.ts`) i dziennik decyzji
zostają przy prawdziwej — to nie są karty czatu. Pilnuje tego `ammo-effects.test.ts` (karta gazu
i „Minęła minuta" oczami gracza).

**Widoczność wyniku losowania to RODZAJ wiersza czatu, nie pole w payloadzie.** `visibleTo`
w `realtime/chat-io.ts` filtruje **po `kind`, w zapytaniu do bazy**, więc jawny wynik zapisuje się
jako `rolltable`, a cichy jako `gmrolltable` — wzorem `roll`/`gmroll` z etapu 06 i
`action`/`gmaction` z 14b. Z tego samego powodu **„Pokaż stołowi" DOKŁADA publiczny wiersz**
zamiast odsłaniać istniejący: wiersz raz zapisany jako `gmrolltable` nigdy nie wejdzie graczowi
do historii, choćby doleciał rozgłoszeniem. Treść nowego wiersza czyta się **z zapisanej karty**,
nie z żądania klienta (ta sama umowa, co obrażenia po ataku z 16 i wezwanie z 32), a stara karta
dostaje `shown: true` przez `chat:update`, więc przycisk znika i drugie kliknięcie odbija się
o `ALREADY_SHOWN`. Obie kategorie idą do grupy filtra **„Stół", nie „Rzuty"**: kość tam pada, ale
patrzy się na treść wiersza, a zgaszone „Rzuty" mają schować testy, nie losowanie fabularne.

**Nowy rodzaj wiersza czatu dopisuje się w PIĘCIU miejscach, nie w czterech (poprawka z 05.09).**
Trzy pierwsze były w umowie od 01.09: dwie czyste funkcje w `shared/src/chat.ts`
(`chatCategoryOf`, `chatCompactLine`), `toChatMessageView` po stronie serwera i jedna gałąź
`FullMessageRow` u klienta. **Piątym jest `visibleTo` w `realtime/chat-io.ts` — i to ono jest
jedynym, którego pominięcie widać dopiero z drugiego konta.** `visibleTo` to **biała lista
rodzajów**: wiersz, którego na niej nie ma, dociera do stołu rozgłoszeniem na żywo i znika przy
pierwszym przeładowaniu, bo zapytanie o historię go nie zwraca. Widzi go wtedy wyłącznie **autor**
(klauzula `{ authorId: user.id }`), czyli przy oględzinach z jednego konta wszystko wygląda
dobrze. Tak przeżyły dwa etapy dwa błędy naraz: `recovery` (30b) i `time` (37) — obie karty
opisane w kodzie jako **publiczne**, obie niewidoczne dla nikogo poza tym, kto je wystawił.
Pilnują tego odtąd dwa testy patrzące **oczami gracza** (`recovery.test.ts`, `gametime.test.ts`).
Kto pominie dwie czyste funkcje, dostanie wiersz wpadający do grupy „Stół", którego nie da się
ścisnąć — to nadal prawda, tyle że jest łagodniejszą z dwóch kar.

**Nowy rodzaj wiersza czatu przydziela się do grupy filtra (01.09, trzecia sesja; tryb zwarty
usunięty 06.09.2026).** Filtry czatu stoją na `chatCategoryOf` w `shared/src/chat.ts` — funkcja
ma wyczerpujący `switch` po `ChatKind`, więc nowy rodzaj **nie skompiluje się** bez przydziału
do grupy. Pasek filtrów to wyłącznie cztery przełączniki kategorii: gęstość feedu, skrót
„solo" pod Alt+klikiem i przycisk „Pokaż wszystko" zostały wycofane razem z `chatCompactLine`
(nikt ich nie używał, a każdy nowy rodzaj wiersza wymagał drugiego streszczenia).

Cztery rzeczy, które łatwo zepsuć przy dokładaniu:

- **Biała lista widoczności (`visibleTo`) jest osobnym krokiem i najgroźniejszym** — patrz umowa
  wyżej. Rodzaj publiczny dopisuje się do **obu** gałęzi (gracza i MG); gałąź MG nie jest
  zbędna, bo bez niej MG traci karty wystawione z drugiego konta MG.

- **Filtr nie chowa pytań.** `isPending` w `ChatPanel.tsx` wyjmuje spod filtra nierozstrzygniętą
  propozycję bota i notatkę z przyciskami (16c). Nowy wiersz, który czeka na czyjeś kliknięcie,
  dopisuje się tam — inaczej schowa się pod separatorem w środku cudzej tury.
- **Ukryte nie znaczy skasowane.** Odfiltrowane wiersze zwijają się w klikalny separator
  („⋯ 4 ukryte wiersze ⋯"), a nie znikają: czat jest logiem sesji. Odmianę liczebnika robi
  `hiddenLabel`.
- **Nastawienie jest lokalne.** `chatFilterStore` trzyma wybór w `localStorage` (klucz
  `vtt.chat.categories`) i **nigdy** nie jedzie zdarzeniem Socket.IO — to samo rozstrzygnięcie,
  co przy głośnościach z 27d.

## serwer — Baza, protokół gniazda, pliki

- **Nowe zdarzenie z serwera odbiera plik obszaru w `client/src/socket/receive/`, nie `socket.ts` (22.12, etap 92d)** — `connectSocket` otwiera już tylko gniazdo i woła po kolei `register…(wire)`. Pliki: `creation`, `session` (gniazdo i logowanie), `state-sync`, `exchange`, `campaign`, `bots`, `ai`, `library` (baza wiedzy, tabele, Sieć), `journal`, `compendium` (także ustawienia MG i zegar), `characters`, `chat`, `scenes`, `tokens` (także kolejka tury), `map-signals` (ulotne: ping, linijka, efekty), `alerts` (paski dla jednej osoby), `map` (obiekty sceny i wzrok). **Drogę zdarzenia wybiera się z `Wire` (`receive/wire.ts`):** `onPresented` — domyślna, za kośćmi; `onSequenced` — za kośćmi i z `seq` (luka = `state:request`, a `apply` nie biegnie; kopia celowana bez `seq` przechodzi), więc rozgłoszenie, które na serwerze rysuje `seq`, idzie tędy; `onDial` — ustawienie MG, od razu i drugi raz w kolejce; `live.on` — tylko to, co nie zdradza wyniku rzutu. Kolejkę kości zatrzymuje wyłącznie `receive/chat.ts` (`holdForDice`). Wspólne czytanie stanu (`chat`, `tokens`, `viewer`, `viewingScene`, `watchGmAttention`) jest w `wire.ts`. Listy zdarzeń, ich kolejności i drogi pilnuje `socket-events.test.ts` (pułapki `testy`).
- **Nowa wysyłka i jej odmowa idą do pliku obszaru w `client/src/socket/`, nie do `socket.ts` (22.12, etap 92c)** — `socket.ts` trzyma już tylko `connectSocket` i przekierowania `export *`. Obszary: `chat`, `checks`, `attacks`, `combat`, `map`, `scenes`, `tokens`, `characters`, `recovery`, `role-abilities`, `advancement`, `economy`, `exchange`, `vehicle-trade`, `chase`, `animals`, `chrome`, `npc-services`, `netrun`, `tables`, `ai`, `bots`, `journal`, `campaign`, `creation`. **Odmowa to wiersz w tabeli `…_REFUSALS: RefusalTable`** obok wysyłki, a funkcja `…ErrorText` szuka przez `refusalText(code, TABELA, CPRED_…_PROBLEMS)` (wygrywa pierwsza tabela, która zna kod) i kończy na funkcji niższego obszaru albo zdaniu z kodem. Zdanie wspólne dla kilku obszarów stoi w `COMMON_REFUSALS` (`socket/refusal-texts.ts`), a obszar wymienia je z nazwy: `...common('CHARACTER_AWAITING_GM', 'UNKNOWN_SKILL')` — kod niewymieniony pada na zdanie domyślne. **Uwaga na `??` przed `?:`** — `refusalText(…) ?? code === undefined ? a : b` liczy się jako `(… ?? …) ? a : b`. Wysyłka (`socket/connection.ts`): `emitSceneAck` — odpowiedź za kośćmi, brak gniazda `NOT_CONNECTED`; `emitEconomy` — za kośćmi, `OFFLINE`; `emitTableAck` — od razu, `NOT_CONNECTED`; `emitDirect` — od razu, `OFFLINE`; `fetchInto` — pobranie listy do magazynu. Pary kod → zdanie pilnuje `refusal-texts.test.ts` (pułapki `testy`).
- **Klient gniazda bez importów w kółko: `client/src/socket/` (22.12, etap 92b)** — `socket/connection.ts` trzyma samo gniazdo (`socket`, żywe powiązanie: po rozłączeniu `undefined`), `openSocket`, `disconnectSocket`, `emitSceneAck` i notkę o limicie tempa; `socket/creation.ts` — wysyłkę i odmowy kreatora, reszta plików to obszary (wpis wyżej). `socket.ts` wszystko przekierowuje, więc komponenty importują jak dotąd. **Magazyn (`stores/`) i moduł, z którego `socket.ts` korzysta, importuje z `socket/…`, nigdy z `socket.ts`.** W `socket/receive/` nasłuch rejestruje się na `live` z `Wire`, a wysyłka w środku idzie przez `socket?.emit` — zdarzenie wstrzymane za kośćmi nie może trafić w rozłączone gniazdo. Z tego samego powodu poza komponentami stoją `chaseErrors.ts` (`chaseErrorText`) i `cup-calls.ts` (`loadCallCup`, `isChaseRaceCall`), a w `shared` liście `costbands.ts` i `scopesight.ts`.
- **AI jednej sesji: `Campaign.aiSession`, `POST /api/admin/sessions/:campaignId/ai` (21.12, etap 90)** — wybór administratora `on` / `off` stoi w `aiEntitlement` (`ai/access.ts`) **przed** kontem właściciela, zgodą i „Udostępniam AI”; `off` daje powód `session-off`. Kolumna znaczy coś tylko przy trwającej sesji: zerują ją `claimSlot` i `endSession`, a brama czyta ją wyłącznie przy `sessionStartedAt` i niezablokowanym MG — nowa droga startu albo końca sesji też musi ją zerować. Nie jedzie w eksporcie kampanii. Przeniesienie AI to `AiAccess.handOver` (zastąpił `takeOver` i trasę `/api/admin/ai/take`); ciało trasy niesie `takeFrom` — sesję, której administrator zgodził się zabrać AI, inaczej `409 AI_HELD`. Stan w panelu: `AdminRunningSession.ai` (`holds`, `reason` z `verdict`), bez stanu gatewaya. „Cofnij zgodę” (`revoke`) zdejmuje też `on` z kampanii tego MG. Nowy powód odmowy AI dopisuje się w `AiAccessReason`, `aiAccessReasonText`, obu listach w `shared/ai.ts` i w `aiBadgeText` klienta.
- **Zgłoszenia błędów i pomysłów — `routes/reports.ts`, model `Report` (26.11, etap 74b)** — wysyła każdy zalogowany (`POST /api/reports`, multipart: `kind`, `text`, `context` JSON, opcjonalny plik), czyta, przestawia status i kasuje wyłącznie administrator (`/api/admin/reports…`). Autor i kampania są **kopiowane** do wiersza (bez relacji), jak dziennik sesji. Zrzut idzie przez `sharp` do WebP ≤ 2560 px w `uploads/reports/` — **ten katalog nie jest plikiem stołu**: strażnik `/uploads/` w `app.ts` daje tam 404 każdemu, a zrzut wydaje tylko `GET /api/admin/reports/:id/screenshot`. `uploads-gc.ts` go nie zna; plik znika razem ze zgłoszeniem (`DELETE`). Nowe pole kontekstu — w `ReportContext` (`shared/reports.ts`) **i** na białej liście `parseContext` w trasie. Nowe zgłoszenie i zmiana statusu wołają `notifyAdmins`.
- **Tablica nowego MG — `User.introSeenAt`, `SessionUser.introPending` (26.11, etap 74a)** — puste pole = MG, który nie zamknął tablicy „Jak działa VTT”; `toSessionUser` daje wtedy `introPending: true` (tylko rola GM), `POST /api/auth/intro-seen` stawia znacznik raz. Konto właściciela z `.env` (`ensureGmUser`) i MG z kampanią przy migracji dostają znacznik od razu — dlatego MG instancji E2E tablicy nie widzi.
- **Przykładowe portrety w puli każdej kampanii — `src/sample-portraits.ts`, `Campaign.samplePortraitsSeeded` (21.11, zlecenie MG)** — zestaw avatarów MG (49 sztuk, „Avatar 01”…, 10 „tylko MG” — od 21.11 także 34, Piotrówna) robi `tools/art/sample-portraits.py` do `packages/server/assets/sample-portraits/` (`NN.webp` do 1024 px + `manifest.json`) — **poza `data/public/`**, bo ten katalog serwer wydaje każdemu jako `/public/`, a twarze „tylko MG” mają iść wyłącznie przez strażnika plików kampanii. `POST /api/campaigns` i start serwera (`seedPendingSamplePortraits`, kampanie z flagą `false`) kopiują pliki do `uploads/campaigns/<id>/portraits/` i zakładają zwykłe wiersze `PortraitAsset`, więc kadr, kosz, eksport i kopie działają jak przy wgranych ręcznie; galeria (`createdAt desc`) dostaje je pod portretami, które kampania już miała. Flaga mówi „już były”: skasowane nie wracają, a import paczki stawia ją od razu (pula przychodzi z paczki). Katalog wskazuje `ServerConfig.samplePortraitsDir` (`SAMPLE_PORTRAITS_DIR`, domyślnie `assets/sample-portraits` względem `packages/server`; pusty — bez zestawu). Testy serwera go nie ustawiają (poza `scene-templates.test.ts` — portrety „Reklamacji”), a instancja E2E podaje pusty, bo suita liczy pule od zera — zestaw sprawdza `sample-portraits.test.ts`. Nowy przykładowy portret: plik w źródłach MG i przebieg skryptu; zmiana listy „tylko MG” albo kadru — `GM_ONLY` / `CROPS` w skrypcie (klucz to nazwa pliku źródłowego, nie numer; kadr idzie do `manifest.json` jako `crop` i do kolumn `crop*` wiersza puli), a stare kampanie dostają zmianę **migracją danych** po nazwie i rozmiarze pliku, kadr tylko tam, gdzie jest domyślny (wzór: `20261121200000_sample_portrait_34_gm_only`, test w `sample-portraits.test.ts`) — drugi raz zestawu nie dostaną. **Wyjątek od 11.12 (83a): fala** — portret, który ma dostać każda istniejąca pula (owczarki 56–57), niesie w manifeście `wave` (`APPENDED_WAVES` w skrypcie), a start serwera dokłada kampaniom z niższą `Campaign.samplePortraitsWave` brakujące po nazwie (także z kosza), bez migracji danych. Twarze NPC-ów scen fali nie mają — przychodzą z wzorcem. **Przed ponownym przebiegiem skryptu porównaj katalog źródeł z `manifest.json`** (28.11): od 21.11 leży w nim plik spoza zestawu („Nocna uczta miejskich strażników(1)”), który przesunąłby numerację od „Avatar 45” w górę — a pule kampanii i sceny przykładowe trzymają twarze po numerze.
- **Usunięta postać zabiera figury z mapy (31.10, decyzja MG)** — `character:delete` woła `removeCharacterFigures` (`realtime/tokens.ts`) **przed** skasowaniem karty (potem `SetNull` odpina figury i nie da się ich znaleźć po karcie); pomocnik kasuje figury na wszystkich scenach kampanii i odświeża widzenie, listy figur i walkę każdej dotkniętej sceny. Do 31.10 figury zostawały odpięte z własnymi PW. Samą figurę bez karty zdejmuje `token:delete`. Pusty stos (`removeCardWithFigures`) idzie tą samą drogą.
- **Podgląd mapy pod adresem pliku z `?preview` (20.10)** — `mapPreviewUrl(url)` (`shared/src/uploads.ts`) daje stratny WebP do `MAP_PREVIEW_MAX_SIDE` px. Zaczep `onRequest` w `app.ts` stoi **po** strażniku `/uploads/`, więc podgląd dostaje tylko ten, kto może czytać sam plik — nowa forma tego samego pliku idzie tą drogą, nie własną trasą z własnym sprawdzaniem. Podglądy robi i trzyma w pamięci `MapPreviews` (`src/map-preview.ts`, 64 sztuki, jedno kodowanie na plik dla wszystkich naraz); na dysk nie trafiają, więc sprzątanie i eksport ich nie znają. Klient: `BackgroundLayer.update` zdejmuje starą mapę od razu, pokazuje podgląd, a pełny plik liczy bajtami (`fetchWithProgress`, `map/background-load.ts`) i ładuje przez `Assets.load`; stan idzie przez `onBackgroundLoad` do `MapLoading` (plakat bez podglądu, pigułka „Mapa się wyostrza” z nim).
- **PNG z uploadu zapisuje się jako bezstratny WebP (20.10)** — mapy, grafiki figur i handoutów: `storedImage` w `routes/uploads.ts` woła `pngAsLosslessWebp` (`src/lossless-webp.ts`), a adres pliku dostaje wtedy `.webp`. WebP zostaje tylko, gdy jest mniejszy **i** dekoduje się do tych samych pikseli co PNG (z kanałem alfa; `exact: true` trzyma kolor pod pełną przezroczystością). PNG zostaje, gdy plik ma mniej niż 64 KB, ponad 25 mln pikseli, 16 bitów na kanał, jest animowany albo `sharp` się wywróci — upload nie zależy od konwersji. JPG i WebP idą bez zmian; portrety mają własną drogę (`preparePortraitImage`). Duży PNG do testu: `patternPng()` (`src/test-images.ts`).
- **Administrator i hasło tymczasowe (17.10, etap 53)** — zarządzanie serwerem to rola `ADMIN` (`requireAdmin`), **nie** flaga `owner`: trasy `/api/admin/…` (`routes/admin.ts` — konta, sesje, ustawienia, kopie całej bazy; `routes/ai-access.ts` — `/api/admin/ai…`). Flaga `owner` znaczy od 53 już tylko „AI właściciela jest jego”: kampanie konta MG z `.env` mają AI zawsze, gniazdo każdego konta z flagą (także admina) to obecność. `requireOwner` i zdarzenia `archive:list`/`archive:snapshot` usunięte — nowa rzecz panelu to trasa `/api/admin/…`, nie `ownerOnly` na zdarzeniu. Gniazdo admina nie siada przy stole (`realtime/index.ts`: pokój `ADMIN_ROOM`, bez `registerEvents`), panel słyszy `admin:changed` (`notifyAdmins` po zmianie konta albo sesji) i `ai-access:owner` (tylko gniazda `ADMIN`). **Hasło tymczasowe** (`User.mustChangePassword`): zaczep `onRequest` w `app.ts` przepuszcza tylko `TEMPORARY_PASSWORD_ROUTES` (`auth/guards.ts`) — nowa trasa wejścia, która nie czyta zalogowanego konta, idzie na tę listę; gniazdo odbija się w `io.use`. Przełącznik serwera z panelu: wiersz `ServerSetting` wygrywa z `.env` (`server-settings.ts`). Dziennik sesji: `session-log.ts` (start/koniec/gracz) — **nowa droga końca sesji idzie przez `endSession`** z powodem z `SessionEndReason`, inaczej wpis zostanie otwarty. Testy dymne z adminem: `...TEST_ADMIN` w konfiguracji i `adminCookie(built)` (`src/test-admin.ts`); E2E — `cast.admin()` / `adminApi()`.
- **Sklepy w eksporcie i na białej liście (08.10, etap 46a1)** — `Merchant` jedzie w eksporcie kampanii (`CampaignArchive.merchants`, archiwum bez pola = brak sklepów), `Campaign.catalogShopping` w kolumnach kampanii i w `state:sync`. Między sesjami gracz ma `exchange:counterparts`, `merchant:list`, `merchant:view`, `merchant:deal` (zdarzenia MG sklepu tam nie trafiają — MG siedzi przy stole zawsze); handler sam odmawia `SESSION_NOT_RUNNING` sklepowi bez znacznika. `economy:buy` gracza przy „tylko u handlarzy” — `CATALOG_CLOSED` przed portfelem i progiem.
- **AI właściciela — trasy, nie zdarzenia (04.10, etap 44d)** — prośba MG (`GET`/`POST /api/ai-access…`, `requireGm`), panel właściciela (`/api/owner/ai…`, `requireAnyOwner` — **każde** konto z flagą, także gracz) i flaga gracza (`/api/auth/owner-link`) są w `routes/ai-access.ts`. Zgoda to `User.aiAccess` + daty; przełącznik i dzierżawa — w pamięci `AiAccess`. Od 29.10 „Udostępniam AI” to termin (`POST /api/admin/ai/sharing` z `{ hours }` z `AI_SHARING_HOURS` = 2/4/8/24 albo `null`; `OwnerAiState.sharingUntil`/`sharingHours`, zegar w `AiAccess.setSharing`), a obecność właściciela (gniazda kont z flagą, 2 min karencji, `VTT_AI_OWNER_GRACE_SECONDS`, powód `owner-absent`) zniknęła — gasiła AI MG-B zaraz po zamknięciu karty panelu. Zmiana flagi na żywym koncie przestawia `socket.data.user.owner` od razu. `ai:status` liczy się **per gniazdo** (`sendAiStatus`, z kampanii gniazda) i po zmianie bramy idzie tylko tam, gdzie status się zmienił (`aiStatusKey`) — rozgłoszenie do wszystkich stukałoby u obcych stołów.
- **Sesje i sloty (04.10, etap 44c)** — nie ma globalnej „aktywnej kampanii”: MG ma kampanię **otwartą** (`User.openCampaignId`, zdarzenie `campaign:open` — przenosi wyłącznie gniazda tego MG, odmowa `SESSION_RUNNING`, gdy ma trwającą sesję gdzie indziej), a sesja to `Campaign.sessionStartedAt` (`session:start` / `session:end`, `realtime/sessions.ts`). Slot zajmuje **jedno** warunkowe `UPDATE` w `claimSlot` (limit `VTT_MAX_SESSIONS` i „jeden MG — jedna sesja” w tym samym zapytaniu), odmowa `SESSION_SLOTS_FULL`. Gniazdo sadza wyłącznie `seatSocket`: MG zawsze przy stole (`campaignRoom` + `gmRoom`), gracz przy stole tylko w sesji, inaczej w `lobbyRoom` z `socket.data.atTable = false`. Rozgłoszenie stołu idzie do `campaignRoom`; dostarczenie **do konkretnego użytkownika** (karta, szept, handout, dziennik, handel) — przez `campaignMemberSockets` (stół + poczekalnia). Gracz między sesjami może tylko to, co stoi w `BETWEEN_SESSIONS_EVENTS` (`realtime/session-clock.ts`) — nowe zdarzenie gracza jest tam zamknięte, dopóki go świadomie nie dopiszesz (`sessions.test.ts` sprawdza wszystkie z `EVENTS`). Wiersz czatu bez trwającej sesji dostaje `prep = true` w rozszerzeniu Prismy (`db.ts`) i gracz go nie widzi (`visibleTo`), chyba że jest jego albo do niego. Zegar bezczynności (`SessionClock`, co minutę `sweepSessions`) liczy w pamięci; zdarzenie gry to każde udane zdarzenie przy stole poza odczytami (`isPassiveEvent`). Testy dymne bez sekcji `config.sessions` mają kampanię grającą od `POST /api/campaigns`; test sesji podaje sekcję i sztuczny zegar (`buildApp(config, { clock })`, `built.realtime.sweepSessions()`), E2E — `createCampaign(mg, nazwa)` z sesją albo `{ session: false }`.
- **Izolacja kampanii — macierz zdarzeń (04.10, etap 44b)** — nowe zdarzenie gniazda dostaje wpis w `CASES` w `campaign-isolation.test.ts` (`foreign` z ładunkiem z obiektami kampanii A albo `own` z powodem), inaczej wywraca test „każde zdarzenie ma przypadek”. Obiekt z ładunku szuka się **w kampanii gniazda** (`requireCampaign…`), obcy daje ten sam kod co nieistniejący (`*_NOT_FOUND`); drugi identyfikator w ładunku (karta na figurze, adresat, figury walki) też tylko z tej kampanii — przypadek do `MIXED`. Właściciel karty/figury to **członek kampanii** (`requireValidOwner`), adresaci `/w` — gracze i MG **tej** kampanii (`getRoster` → `campaignGmUser`). Kwerenda bez warunku kampanii (`findMany({})`) w eksporcie czy stanie to przeciek do innego MG.
- **Pliki kampanii (04.10, etap 44b)** — nowy plik idzie przez `campaignUploadTarget(uploadsDir, campaignId, katalog, nazwa)` (`src/campaign-uploads.ts`), adres ma kształt `/uploads/campaigns/<id>/<katalog>/<plik>` (`campaignUploadUrl`/`parseCampaignUploadUrl` w `shared/src/uploads.ts`). Strażnik w `app.ts` wydaje plik tylko MG kampanii i jej graczom (grafikę handoutu — graczom, którym go udostępniono); obcy — 404. Zdarzenie zapisujące adres obrazka woła `requireOwnUploadUrl(url, campaignId)` (odmowa `UPLOAD_NOT_FOUND`). Wspólne zostają `uploads/art/` i `/public/`. Import pliku wymiany przechodzi przez `localizeArchiveUploads` (kopiuje pliki kampanii, które importujący MG może czytać). Nowa kolumna z adresem: lista w `uploads-gc.ts` **i** w `migrateFlatUploads`.
- **Imienne linki graczy (04.10, etap 44b)** — link wystawia MG: `POST /api/campaigns/:id/invitations` `{ name }` (nowy gracz) albo `…/players/:userId/renewal` (to samo konto, inne urządzenia zostają). **Od 24.10 link jest stałym kluczem gracza:** pierwsze użycie zakłada konto (`usedAt`, `userId`), każde następne wpuszcza na nie; domyślnie bez terminu (`expiresAt` null — termin tylko z jawnym `expiresInHours` ≤ `INVITATION_TTL_HOURS`, i tylko póki link nieużyty). Link odnowienia unieważnia **wszystkie** poprzednie linki gracza. Wygasły — 410, nieznany i unieważniony — 404. Imię unikalne w kampanii (`playerNameTaken`: gracze, czekające linki, MG). Test dymny wchodzi graczem przez `joinUrl(built, campaignId, imię)` (`src/test-join.ts`), E2E — przez `playerLink`/`createInvitation(mg, kampania, imię)`.
- **Konta MG i właściciel (03.10, etap 44a)** — MG loguje się loginem (`User.login`, małe litery, `normalizeGmLogin`) i hasłem; reguły loginu i hasła oraz polskie zdania odmów są w `shared/src/auth.ts` (`gmLoginError`, `gmPasswordError`, `gmAccountErrorText`) — formularz i trasa sprawdzają to samo. Właściciel to flaga `User.owner` na koncie z `GM_NAME` (`ensureGmUser`), nie rola: trasa tylko dla niego — `requireOwner`, zdarzenie — `role: ROLE_GM` **plus** `ownerOnly: true` (macierz ról E2E czyta samą rolę). Kampania należy do `Campaign.gmId`: trasa o kampanii po id sprawdza `campaignRunBy` (cudza = 404 jak nieistniejąca), aktywna kampania z REST to **zawsze** `getUserActiveCampaign(prisma, user)` (globalnego `getActiveCampaign` już nie ma). Konto, którym pisze system (linie botów, „Czas”, strefy), to `campaignGmUser(prisma, campaignId)` — nigdy „pierwszy MG w bazie”. Koniec sesji konta (zmiana hasła, reset, blokada) — `endUserSessions` z powodem `password`/`blocked`.
- **Prośba o portret przy wyczerpanej puli — w pamięci procesu (03.10, #68)** — `portrait:want` (gracz; odmowa `PORTRAIT_AVAILABLE`, gdy `hasFreePlayerPortrait`), `portrait:wanted` (MG, lista przy wejściu), rozgłoszenie `portrait:wanted-sync` do `gmRoom`. Listę trzyma `portraits.ts` (`addPortraitWanted`/`clearPortraitWanted`), bo to prośba, nie stan gry. Czyści ją każdy nowy portret w puli graczy: trasa uploadu (bez `io` — klient MG czyści się sam po udanym wgraniu) i `portrait:visibility` → gracze (z rozgłoszeniem).
- **Ulotne zdarzenie „stanu chwili” z widownią po widoczności — wzór `token:aim` (03.10)** — bez zapisu, bez `seq`, bez powtórki; widownię liczy się per gniazdo z `concealmentFor`/`concealedFrom` (jak `fetchSceneTokensFor`), z pominięciem nadawcy, a stan żyjący dłużej niż jedna wiadomość (tu: kto celuje) siedzi w mapie modułu po `socket.id` i sprząta go `disconnect` w `realtime/index.ts`. Zdjęcie idzie **tylko** do tych, którzy dostali stan — nie wycieka id figury, której ktoś nie widzi. Sprawdzenie „gracz trzyma tę figurę” to `requireTokenControl` (`tokens.ts`, wspólne z `token:facing`).
- **Gniazdo żyje tyle, co sesja; limity tempa w `registerEvents` i trasach logowania (01.10, #11–#13)** — `socket.data.sessionId`/`sessionExpiresAt` z handshake'u, pokój `sessionRoom(id)`; wylogowanie woła `endSessionSockets(io, id, 'logout')`, wygaśnięcie — zegar `armSessionExpiry` i odmowa `SESSION_ENDED`. Limit per konto (`SocketRateLimiter`, 20/s z zapasem 60, bez acku 40/s po cichu) i złe hasła/zaproszenia per IP (`LoginAttemptLimiter`, 10 / 15 min, 429 z `Retry-After`) w `src/rate-limit.ts`; włącza je `config.rateLimits` (domyślnie tak, testy dymne bez). `/uploads/` tylko dla zalogowanych (zaczep `onRequest` w `app.ts`), aktywna kampania z REST przez `getUserActiveCampaign`.
- **Błąd walidacji Prismy to `BAD_REQUEST`, nie `INTERNAL` (27.09, #15)** — `registerEvents` łapie `Prisma.PrismaClientValidationError` (id `1e308`, ułamek, zły typ) i loguje go na `warn`. Pole tekstowe handler sprawdza `typeof … === 'string'` przed `.trim()`. `junk-payloads.test.ts` puszcza śmieci przez każde zdarzenie z `EVENTS` z gniazda gracza i MG.
- **Zdarzenie gniazda istnieje tylko w `EVENTS` (26.09, T2)** — `realtime/index.ts` eksportuje tę listę, a macierz ról i śmieciowe ładunki E2E (`packages/e2e/fixtures/security.ts`, `realtimeEvents()`) czytają ją stamtąd. Zdarzenie tylko dla MG stoi na `role: ROLE_GM` — **odmowa wewnątrz handlera nie wchodzi do macierzy**, więc sprawdzanie roli „ręką” zostaw dla zdarzeń, które gracz woła legalnie o własne rzeczy. Id z ładunku sprawdzaj co do typu, zanim trafi do Prismy — inaczej śmieć kończy się `INTERNAL` zamiast odmowy (#15).
- **Portret NPC — `PortraitAsset.gmOnly` (23.09)** — gracz nie dostaje portretów NPC; noszony jedzie do niego jako sam adres i kadr bez nazwy (`playerPortraitView`). Rozgłoszenia puli idą dwiema emisjami z **jednym** `seq` (`emitPortraitAsset`: `gmRoom` pełny wiersz, reszta pokoju wersję gracza albo `removedId`). Klient dociąga pulę na nieznany adres figury (`portraitStore.notice`).
- **Figury idą za portretem karty (23.09)** — `character:update` z nowym `portraitUrl` przestawia figury tej karty, które nosiły stary portret albo nie miały obrazu; grafika z biblioteki żetonów zostaje.
- **Emisja skutku rzutu nie wyprzedza jego kości (22.09)** — `defineEvent` obejmuje handler przez `withPresentation`; `performCharacterRoll` i `performAttackRoll` robią to również dla wywołań botów. Funkcje wysyłające widok wyniku używają `deferView` (karty, figury, walka, Sieć, osłony, dym, efekty i nierzutowe komunikaty czatu). Mutacje wykonują się od razu, emisje po handlerze, także przy błędzie. Numery `seq` nadaje dopiero emisja. Nie odkładaj mutacji wewnątrz funkcji udającej samą emisję.
- **Biblioteka portretów MG (14.09)** — `PortraitPicker manage` w panelu postaci dodaje wiele plików bez kadrowania. `preparePortraitImage` w serwerze egzekwuje wspólne limity i zapisuje WebP; `PortraitAsset.retired` usuwa z wyboru bez utraty kadru, `includeRetired=true` służy rendererowi i edytorowi kadru.

**Portrety po ustaleniach MG z 14.09:** pula pozostaje osobna dla każdej kampanii. Upload
przyjmuje JPG/PNG/WebP do 10 MB, minimum 256 px na każdym boku i do 20 mln pikseli;
`sharp` dekoduje cały obraz, uwzględnia EXIF, zmniejsza proporcjonalnie do 2048 px
dłuższego boku bez powiększania i zapisuje WebP z jakością 85. Nie kadruje ani nie
przepisuje wcześniej wgranych plików. Kadrowanie pozostaje przy wyborze na karcie.

**Ten zapis zastępuje starsze reguły 8 MB / 2048 px na wejściu i kasowania wiersza puli.**
Kosz ustawia `retired=true`, zachowując plik i kadr także po restarcie; backfill widzi
wycofany wiersz i nie przywraca go do wyboru. Zwykły GET pomija wycofane wpisy,
`portraitStore` pobiera je do kadrowania przez `includeRetired=true`, a galeria filtruje
je z wyboru. Własna rezerwacja szkicu pozostaje ważna; nowy wybór gracza sprawdza
`retired=false` na serwerze. Kolejka wysyła oczekiwane `campaignId`, a serwer odmawia
po zmianie kampanii; klient czyści pulę i unieważnia starsze odczyty przy przełączeniu.

- **Blokada ruchu graczy po mapie** — `Scene.playerMoveLocked` (nowa scena **zamknięta**, migracja otworzyła stare), zwykłe pole `ScenePatch` (nie własne zdarzenie, bo niczego graczom nie zabiera), odmowa `MOVE_LOCKED` w `performTokenMove` **przed** `validateTokenMove` — żeby ścinała też klatkę pośrednią. MG nie jest nią związany nigdy.
- **Przełączenie kampanii** — od 44c zdarzenie `campaign:open` (przenosi gniazda **tego MG** i odsyła im `campaign:switch`), nigdy sam zapis w bazie; start i koniec sesji — `session:start`/`session:end` (`session:changed` do wszystkich gniazd kampanii).
- **Limity wgrywanego obrazu** — `shared/src/uploads.ts` (serwer re-eksportuje); odmowa zawsze z pełnym wymaganiem, `accept` i sprawdzenie przed wysyłką z tego samego miejsca.
- **Portret w nowym miejscu** — `PortraitPicker`: przycisk → duża galeria → kadr po potwierdzonym zapisie; pliki wgrywa wyłącznie MG. `usedPortraitUrls` liczy zajętość po stronie serwera, szkic gracza rezerwuje twarz transakcyjnie.
- **Kadr portretu** — `portrait:crop` (gniazdo, rozgłasza cały wiersz puli). Nie stoi na `role: ROLE_GM`: gracz kadruje ten jeden portret, który nosi jego własna karta, i sprawdza to serwer.
- **Kosz w bibliotece, która stoi na scenie** — zdarzenie gniazda (`token:asset-delete`), nie trasa REST: zdjęta grafika schodzi też z żetonów (`emitTokensById` → `token:upsert`), a ack mówi `clearedTokens`. REST wgrywa plik, gniazdo zmienia stan stołu.
- **Komunikat zależny od zewnętrznej usługi** niesie kod odmowy (`journalStore.fail(msg, code)`), a powrót usługi go zdejmuje (`ai:status` → `clearAiError`) — inaczej wisi do następnej akcji MG; pilnuje `journal-error.test.ts`.
- **Rozgłoszenie, które rysuje `seq`, musi go u klienta skonsumować** — `if (chat().applySeq(broadcast.seq)) { socket?.emit('state:request'); return; }`. Pominięcie robi lukę i zbędny pełny resync całemu stołowi.

---

**Sesja, limity i pliki za logowaniem (01.10, poprawki #10–#13 z T2).**

- **Sesja gniazda.** `io.use` zapisuje w `socket.data` `sessionId` i `sessionExpiresAt`, gniazdo
  wchodzi do pokoju `sessionRoom(sessionId)` (`realtime/session-guard.ts`). `POST /api/auth/logout`
  woła `endSessionSockets(io, id, 'logout')` — `auth:ended` i rozłączenie każdej karty tej sesji.
  Wygaśnięcie: `armSessionExpiry` (zegar nastawiany co ≤ 23 doby, bo `setTimeout` nie sięga roku)
  i odmowa `SESSION_ENDED` w `registerEvents`. Klient na `auth:ended` i na `connect_error`
  `UNAUTHORIZED` woła `sessionEnded(reason)` — ekran logowania z notką (`endedNote`).
  **Sesja i link zaproszenia żyją rok** (decyzja MG z 01.10; `SESSION_TTL_DAYS`, `DEFAULT_INVITATION_TTL_HOURS`).
- **Limit tempa gniazda** stoi w `registerEvents` **przed rolą i przed bazą**: `deps.rateLimiter`
  (`SocketRateLimiter`, klucz = konto, wszystkie jego gniazda razem). Zdarzenie z ackiem — 20/s,
  zapas 60, nadmiar `RATE_LIMITED`; bez acku (klatka przeciągania, miarka) — 40/s, nadmiar
  przepada po cichu. Klient: `emitSceneAck` i `chatErrorText` dają notkę „Za szybko…”.
  E2E: `emitAck` i `probe` ponawiają `RATE_LIMITED` — surowy zalew mierzy tylko 6.2.4.
- **Złe hasła i zaproszenia** liczy `ctx.loginLimiter` (`LoginAttemptLimiter`) per `request.ip`:
  10 porażek w oknie 15 min → 429 z `Retry-After` **także na dobre hasło**; inne adresy i otwarte
  sesje działają, udane wejście zeruje licznik. Nowa trasa wejścia: `refuseRateLimited` przed
  sprawdzeniem sekretu, `fail` przy porażce. Za Caddy potrzebny `TRUST_PROXY=1` (etap 28, Z11).
- **Oba limity włącza `config.rateLimits`** — pole opcjonalne: `loadConfig` daje `true`
  (`RATE_LIMITS=0` wyłącza), a konfiguracje testów dymnych go nie mają, więc tam limitów nie ma.
  Test limitu ustawia `rateLimits: true` sam (`security.test.ts`).
- **`/uploads/` za logowaniem** — zaczep `onRequest` w `app.ts` (sesja rozpoznawana też
  w `onRequest`, przed wtyczką statyczną; sprawdza trasę, nie surowy adres). Członkostwo w kampanii
  pliku i nieudostępnione handouty zostają w Z7 („Konta MG”).
- **Aktywna kampania z REST** dla gracza tylko, gdy jest członkiem: `getUserActiveCampaign`
  (`routes/helpers.ts`; `resolveSocketCampaign` woła to samo). Nowa trasa REST o kampanii gracza
  bierze kampanię stamtąd, nie z `getActiveCampaign`.

**Portrety NPC są w tej samej puli, z flagą `gmOnly` (zlecenie MG z 23.09).** Twarz i nazwa
portretu zdradzają, kogo drużyna dopiero spotka, a pula była publiczna dla każdego zalogowanego —
razem z nazwami i wycofanymi wpisami. Osobna biblioteka zdublowałaby kadr, kosz i backfill, więc
MG dostał w `PortraitPicker` dwie zakładki („Dla graczy”, „NPC — tylko MG”), wgranie idzie do
otwartej (`?gmOnly=true`), a kafelek przenosi `portrait:visibility` (tylko MG). Karta bez
właściciela otwiera galerię na zakładce NPC (`npc` w `sheet/identity-panels.tsx`).

Gracz **potrzebuje** kadru portretu NPC, który stoi przed nim na mapie, więc szczelność jest
kompromisem przyjętym przez MG: `GET /api/portrait-assets` oddaje graczowi wiersz `gmOnly` tylko
wtedy, gdy coś go nosi (`usedPortraitUrls`), z pustą nazwą — adres twarzy ukrytej figury da się
wydłubać z narzędzi przeglądarki, nieprzypisanych twarzy już nie. Pełna szczelność wymagałaby
kadru w widoku figury (57 miejsc `toTokenView`) — odrzucona jako zbyt droga.

Rozgłoszenie wiersza puli (`portrait:crop`, `portrait:visibility`) robi **`emitPortraitAsset`**:
`gmRoom` dostaje pełny wiersz, `campaignRoom` bez `gmRoom` — `playerPortraitView` albo
`{ removedId }` (gracz ma zapomnieć), **z tym samym numerem `seq`**. Każdy klient słyszy
dokładnie jedną z dwóch emisji, więc ciąg numerów w pokoju kampanii nie ma luki (luka to pełny
resync stołu). Nowe zdarzenie puli idzie tą funkcją, nie gołym `io.to(room).emit`.

Pula gracza nie dowie się o portrecie NPC nadanym po jej wczytaniu (wgranie niczego nie rozgłasza),
więc `pushTokens` w `map-area/useMapTokens.ts` woła `portraitStore.notice(adresy figur)`: nieznany adres spod
`/uploads/portraits/` dociąga pulę **raz** (`noticed` pamięta, o co już pytano — stary plik bez
wiersza nie może wywołać pętli). Kreator odmawia graczowi nowego wyboru portretu `gmOnly`
(`PORTRAIT_NOT_AVAILABLE`), tak jak wycofanego.

**Figury idą za portretem karty (decyzja MG z 23.09).** Do tej pory portret karty trafiał na
figurę wyłącznie przy jej postawieniu (`createCharacterToken`), a obrazu stojącej figury nie
zmieniało nic w UI — nowy portret NPC-a wymagał postawienia figury od nowa. `character:update`
przestawia teraz `Token.imageUrl` figur tej karty, które nosiły **stary portret albo nie miały
obrazu**, i odsyła je `emitTokensOfCharacter`. Grafika wybrana z biblioteki żetonów zostaje: to
wybór MG dla tej jednej figury.

**Blokada ruchu graczy po mapie jest polem sceny, nie własnym zdarzeniem (zlecenie MG, 12.09).**
Powód jest z sesji, nie z reguł: drużyna, która dostanie mapę przed rozpoczęciem gry, obejdzie ją
własną figurą i pozna zanim MG cokolwiek powie — a przy widoczności dynamicznej zdejmie przy okazji
mgłę. `Scene.playerMoveLocked` jedzie więc zwykłą łatą `scene:update`, a **nie** własnym zdarzeniem
jak `visibility`, `dark` czy `explore`: tamte trzy **odbierają graczom figury** w chwili
przełączenia i muszą przefiltrować listy tokenów, a ta niczego nie zabiera i niczego nie pokazuje.
Zmienia tylko odpowiedź na pytanie „wolno mi tę figurę podnieść".

**Nowa scena wchodzi zamknięta, stare zostały otwarte.** Kolumna ma `@default(true)`, ale migracja
`20260912154000_scene_player_move_lock` robi po niej `UPDATE "Scene" SET "playerMoveLocked" = false`
— mapa dopiero budowana nie jest mapą, po której drużyna ma chodzić, ale zmiana zasad przy stole
z dnia na dzień nie była tym, o co MG prosił. **Import sceny z pliku też wchodzi zamknięty**
(`archive.ts`): mapa z archiwum jest dla stołu tak samo nieznana, jak dopiero narysowana. To samo
domyślne ustawienie kosztowało 57 czerwonych testów w dziewięciu zestawach serwera — każdy, który
każe graczowi ruszyć figurą, musi teraz **otworzyć scenę zaraz po `scene:create`**.

**Odmowa stoi w `performTokenMove`, nie w `validateTokenMove`** (`realtime/tokens.ts`), tuż za
sprawdzeniem właściciela. Tamto pyta o Turę i o ściany, więc odpowiada dopiero na upuszczeniu
(`final`) — a blokada ma odrzucić **także pojedynczą klatkę ciągnięcia**, inaczej mapę dałoby się
przejść bez ani jednego `final`. Kod odmowy to `MOVE_LOCKED`; zdanie („MG nie otworzył jeszcze tej
mapy do ruchu.") stoi u klienta w trzech miejscach naraz — `moveErrorText`, tabela `COMBAT_REFUSALS` (`socket/combat.ts`)
i stała `MOVE_LOCKED_NOTE` w rendererze — bo kursor mówi „nie" jeszcze przed kliknięciem.

**Kampanię u MG przełącza `campaign:open`, nie zapis w bazie (od 44c; do 44b `campaign:activate`
przenosiło cały serwer).** Zdarzenie przenosi gniazda **tego MG** (pokoje, scena, `state:sync`)
i odsyła im `campaign:switch`; formularz „Nowa kampania” woła je zaraz po utworzeniu, żeby
„utwórz" i „Otwórz" szły jedną drogą. Przycisk „Otwórz" jest w Panelu MG przy każdej nieotwartej
kampanii i czeka (wyszarzony), dopóki MG ma trwającą sesję gdzie indziej.

**Limity wgrywanych obrazów mieszkają w `shared/src/uploads.ts` — i tylko tam.** Cztery pary
liczb (mapa 40 MB / 16384 px, token i portret 8 MB / 2048 px, handout 12 MB / 4096 px) czyta
serwer (`routes/uploads.ts` re-eksportuje je pod starymi nazwami) i klient. Zdanie odmowy
buduje `uploadRejectionText`, a nie prywatna kopia `switch`-a w panelu: **każda odmowa niesie
pełne wymaganie** (format · rozdzielczość · waga), bo „nieobsługiwany format" zostawia człowieka
z pytaniem „to jaki mam podać". Nowy `<input type="file">` bierze `accept` z
`UPLOAD_ACCEPT_ATTRIBUTE`, podpowiedź z `uploadRequirementText(kind)` i sprawdza plik przez
`fileRejectionText` **przed** wysyłką. Pilnuje tego `shared/src/uploads.test.ts` (12 testów).

**Pula portretów kampanii — pliki portretów dokłada wyłącznie MG (23.08).** `PortraitAsset`
jest bliźniakiem `TokenAsset` (model, trasy, kosz dwustopniowy), z jedną różnicą: listę
`GET /api/portrait-assets` widzi **każdy zalogowany**, bo to z niej gracz wybiera portret swojej
postaci — biblioteka żetonów zostaje przy `requireGm`. Wspólny komponent to `PortraitPicker` —
używają go i karta postaci, i kreator; nowe miejsce z portretem bierze jego, nie własnego
`<input type="file">`.

**Od 12.09 portret ma jedną trasę: `POST /api/uploads/portrait-assets`.** Stała obok niej
`POST /api/uploads/portraits` (wgranie wprost na kartę, w kreatorze i w edytorze bota) kładła sam
plik, **bez wiersza w bazie** — a portret bez wiersza nie ma gdzie trzymać kadru na mapie i nikomu
drugi raz się nie przyda. Trasa zniknęła, wszystkie trzy miejsca wgrywają do puli, a pliki wgrane
przed tą zmianą wciąga do niej `portrait-backfill.ts` przy starcie serwera (obok zbieracza sierot,
w tle, idempotentnie) — bez tego nowa funkcja nie działałaby dokładnie dla tych postaci, które
naprawdę stoją na mapie. Lista klienta mieszka w `portraitStore`, nie w komponencie: kadru
potrzebuje też renderer, a dwie kopie tej samej puli rozjechałyby się przy pierwszej zmianie.

**Kadr zmienia się gniazdem (`portrait:crop`), bo dotyka wszystkich ekranów naraz** — patrz reguła
„REST wgrywa plik, gniazdo zmienia stan stołu" niżej. Jest jednak **jedynym** zdarzeniem puli bez
`role: ROLE_GM`: portret wybiera się raz, przy tworzeniu postaci (decyzja MG z 12.09), i w trakcie
rozgrywki gracz go nie zmienia — ale kadr własnej figury zmienić może. Warunek sprawdza serwer
(`ownsPortrait`: karta tego gracza nosi ten adres albo jego szkic rezerwuje wolny portret), nie przycisk.

**Od 13.09 wybór portretu otwiera osobną dużą galerię, potem kadrowanie.** `onPick` zwraca wynik
zapisu — odmowa pozostawia galerię otwartą. `GET /api/portrait-assets` dodaje `assigned`, bez nazw
i identyfikatorów właścicieli; `usedPortraitUrls` obejmuje karty, boty, figury wszystkich scen
(także ukryte) i cudze szkice. Otwarta galeria odświeża listę co 3 s. Własny wybór jest oznaczony
osobno, zajęte portrety są czarno-białe; MG może celowo powtórzyć portret.
`creation:patch` sprawdza pulę i zajętość razem z zapisem w transakcji, `creation:finish` ponawia
sprawdzenie i atomowo przenosi przypisanie ze szkicu do karty. Zmiana/usunięcie portretu albo
odrzucenie szkicu zwalnia rezerwację; samo zamknięcie kreatora jej nie zwalnia. `character:update`
odrzuca zmianę portretu gracza także na serwerze — wcześniej zakaz był wyłącznie w UI.

**Kasowanie z biblioteki, które rusza scenę, jest zdarzeniem gniazda** (kosz grafik żetonów,
27.08). Biblioteka grafik i pula portretów wyglądają jak bliźniaki — wgrywanie i listę mają
w `routes/uploads.ts` — ale ich kosze **muszą się różnić** i różnią się świadomie:

- **portret** zdjęty z puli zostaje na karcie, która go wybrała („nie proponuj tego dalej" to co
  innego niż „odbierz komuś obrazek"), więc wystarcza `DELETE /api/portrait-assets/:id`;
- **grafika żetonu** schodzi też z **żetonów na scenie** (`Token.imageUrl` → `null`, figura wraca
  do krążka), bo inaczej `uploads-gc` zabrałby plik spod stojącej figury i na mapie zostałby
  zepsuty obrazek. Skoro zmiana rusza żetony, musi dojechać do wszystkich ekranów **tą samą
  drogą co każda inna zmiana żetonu** — stąd `token:asset-delete` w `realtime/tokens.ts`
  (`emitTokensById` → `token:upsert`), a nie trasa REST obok `GET /api/token-assets`: trasy nie
  mają `io` (jest tworzone po ich rejestracji) ani liczników `RoomSequences`.

Reguła ogólna: **REST wgrywa plik, gniazdo zmienia stan stołu.** Nowy kosz w bibliotece czegoś,
co leży na scenie, dokłada zdarzenie i mówi w acku, ilu figur dotknął (`clearedTokens`) — panel
powtarza tę liczbę zdaniem, bo „usunięto" nie mówi, że komuś właśnie zniknęła twarz z mapy.

**Komunikat o błędzie, który może przestać być prawdą, niesie kod odmowy.** Dziennik trzyma błąd
u siebie (`journalStore.error`), a nie w statusie z serwera, więc nic go sam z siebie nie
odświeża — „Brak połączenia z AI Gateway" wisiał po powrocie gatewaya do następnej akcji MG.
Od 28.08 `fail(message, code)` zapisuje też `errorCode`, a odbiór `ai:status` z
`available: true` woła `clearAiError()`, który zdejmuje **wyłącznie** `AI_UNAVAILABLE` —
„nie ma czego streścić" ma wisieć, dopóki nie ma. Dokładając komunikat, który zależy od stanu
zewnętrznej usługi, dołóż kod i sprzątanie w tym samym miejscu; pilnują tego trzy testy
w `journal-error.test.ts`.

**Rozgłoszenie, które rysuje `seq`, musi go u klienta skonsumować (05.09, poprawka).**
`deps.seqs.next(room)` na serwerze podnosi numer pokoju dla **wszystkich**, więc handler
u klienta, który go zignoruje, zostawia dziurę: następna wiadomość czatu wygląda jak luka
i cały stół idzie w zbędny `state:request`. Wzorzec jest jeden i widać go w `scene:update`:
`if (chat().applySeq(broadcast.seq)) { socket?.emit('state:request'); return; }`. Do 05.09
łamały go **cztery** zdarzenia naraz — `compendium:upsert`, `compendium:delete` (etap 13),
`shop:tier` (25c) i świeżo dopisany `time:set` (37), który wzorzec po prostu odziedziczył po
sąsiadach. Nowe rozgłoszenie z `seq` w typie zaczyna się od tych trzech linii, nie od `apply…`.

## ui — Okna, motyw, style, dostępność

- **Panel administratora: zakładki w `AdminPage.tsx`, jedna sprawa w jednym miejscu (21.12, etap 90)** — `TABS` (nazwa w adresie `?zakladka=`), liczniki spraw do decyzji w `waiting`. „Teraz”: `AdminModel` (gateway, „Udostępniam AI”), `AdminRunning` (AI i koniec sesji przy samej sesji), `AdminAiRequests` (tylko czekające prośby). Stałą zgodę nadaje i cofa się przy koncie (`AdminAccounts`), rzadkie czynności konta są pod „Zarządzaj”. Zdanie o AI sesji liczy `sessionAiText` (`admin-format.ts`). Każdy push `ai-access:owner` dociąga wszystkie trasy panelu — wiersz sesji nie ma własnego pusha. E2E przechodzi między zakładkami `adminTab(admin, …)` (`fixtures/admin.ts`); `cast.admin()` staje na „Teraz”.
- **Prowizorka Technika stoi w „Akcjach” belki, gdy jest co łatać — slot `field-repair` z `armorRowId` (12.12, decyzja MG)** — `fieldRepairSlots` (`shared/systems/cpred/hotbar.ts`) daje jeden slot na **noszoną**, startą sztukę, którą `cpredFieldRepairProblem` przepuszcza; nic do łatania — nie ma slotu. `activateSlot` ładuje kubek (`loadFieldRepairCup`), Akcję bierze serwer przy rzucie. Nowa ikona slotu to trzy miejsca: `CpredSlotIcon`, tabela w `systems/cpred/fx.ts` i plik w `public/icons/hud/` z wierszem w `ATTRIBUTION.md`. E2E: `52-role/t71-technik` (TEC-04).
- **„Sterowanie” i „Rozkaz” psa: `HudAnimalOrders.tsx` nad „Głosem”, stan tury w `animalTurnStore` (12.12, etap 83d)** — `AnimalModeSwitch` jest wspólny dla belki i karty psa; rząd znika przy psie bez gracza. „Bierz go” ustawia `animalTurnStore.picking`: mapa wchodzi w celownik (`setTargeting`), a `fireAtToken` oddaje klik rozkazowi **przed** strzałem, `Esc` zdejmuje go pierwszym szczeblem. Klik obok figury jest wtedy zużyty (`handleMapClick`): nie strzela w osłonę i nie rusza marszem. Ikony rozkazów mają rozmiar `.hud-slot--icon`, po cztery w rzędzie (MG 12.12). Odliczanie liczy się od odbioru (`remainingMs` → `endsAt`), nie z zegara serwera. Trafienia z `attack.autoDamage` nie wołają kubka (`attackAwaitsDamage`).
- **Most „Wymiana” ↔ „🦾 Cyborgizacje…” i odnowione okno Medyka (12.12, etap 84b)** — dwuklik gracza na figurze ripperdoca (`openExchangeAtToken` w `exchange/open.ts`, `isChromeOnlyMerchant` w `chrome-clinic-ui.ts`) otwiera od razu `ChromeClinicWindow`, gdy asortyment sklepu to wyłącznie `cyberware` (nawet po odkupieniu pojedynczych sztuk) albo półka „Wymiany” jest pusta. Most w obie strony zostawia oba okna otwarte (`windowStackStore`): `MerchantPane` dostaje `merchantTokenId` z `ExchangeWindow` i przy `categories.cyberware > 0` + `token.chromeClinic` rysuje `.trade-chrome-banner` bezpośrednio w `.trade-zone` (obok `ItemGrid`), a `ChromeClinicWindow` w nagłówku ma `🤝 Sprzedaj chrom…` (przy `buyBackPct > 0`, przez `openMerchantAtToken` w `exchange/open.ts`) oraz `?` (`helpStore.openTab('chrome')`). `ItemInfoPopover` bierze `characterId` i dla brudnego/katalogowego chromu rysuje `InlineNotice` (`tile.dirty`), `ChromeFitLine` (z `onLink = reveal`, a `useChromeFit` zasila `cpredChromeFitBuiltInSources`) i notę robocizny. `MerchantSection` (MG) liczy półkę chromu `cpredAssortmentCyberware` i ostrzega przy `remote` / `betweenSessions`. `CounterHaggle` przyjmuje `onlyBuyDiscount` (tylko rabaty z `deal.discount`, do `Z półki` w oknie Medyka). `ChromeClinicWindow` ma ~35 rem + `WindowResizeGrip`, 4 stałe zakładki + dynamiczne `Oczyszczenie`/`Z ciała` (`visibleChromeClinicTabs`, reset zakładki dopiero przy `offer !== null`), `Ukryj zablokowane`, `sortChromeShelfItems` (dostępne nad zablokowanymi), `Kup do plecaka` dla `canBuyToGear`, `.chrome-clinic-risk` i `.chrome-clinic-shortcuts` poza `.chrome-clinic-test`/`.chrome-clinic-problem` (zgodność z E2E), oraz przejście `spot` z `foundation` na `option` (`chromeClinicStore.setSpot`) po udanym montażu podstawy.
- **Pies w kliencie: oferta `AnimalOffer.tsx` z oknem „Nowy pies”, rządek „Głos” `HudAnimal.tsx`, karta `AnimalPage` w `sheet/AnimalPage.tsx` (11.12, etap 83c2)** — zwierzę kupuje się jak auto, ale **jedną** kartą oferty dla Kompendium (`EntryCard`, gałąź `isAnimalEntry`) i lady hodowcy (`MerchantPane`, `MerchantView.animals`, sekcja „Hodowla — zwierzęta”); „Kup” otwiera portal `.dialog-backdrop` + `.dialog.animal-buy-dialog` (na liście `:has(…)` z `z-index: 400`, bo lada stoi w oknie „Wymiana” 300+), a imię i charakter jadą w `buyAnimal` (`animal:buy`) — okno nie zamyka się po odmowie. „Ma psa: X” i wyłączone „Kup” liczy klient z `creature.ownerCharacterId`. **Głos** to rządek jak „Wzrok” pod tożsamością w `CombatHud` (od 13.12 **tylko MG**, klucz figury): trzy dźwięki z `MAIN_SOUNDS` i łapa z szufladą `.hud-modes` (reszta dźwięków + mowa ciała), klik wysyła sam klucz `animalVoice`. Nowy dźwięk na wierzchu — `MAIN_SOUNDS` i plik `public/icons/hud/voice-*.svg` z atrybucją. **Karta psa** to trzecia gałąź okna karty obok pojemnika (`data.creature` → `AnimalPage`: `AnimalIdentity` z portretem wyłącznie od MG z puli NPC, imieniem do 40 znaków i charakterem MG przez `setAnimalTemperament`; `StatColumn`; `AnimalSkills` — tylko Umiejętności z poziomem > 0 i panel Kłów). Nowe pole psa na karcie stoi w `AnimalIdentity`, nie w `FrontPage`. Wiersz „Sterowanie” (✋ / 🧠) dochodzi w 83d (decyzja MG z 11.12). **Od etapu 87** `AnimalOffer` żyje tylko w „Wymianie” (zwierzęta nad kolumnami towaru) i pokazuje cały portret egzemplarza (`AnimalPortrait`), „Nowy pies” pyta wyłącznie o imię, a Kompendium psa nie sprzedaje.
- **Poradnik pod „?”: `HelpWindow.tsx` z zakładkami (`helpStore.tab`), poradnik chromu `ChromeGuide.tsx`, stan podstaw z `shared/chromeguide.ts` (10.12, etap 81)** — nowy rozdział Poradnika to wpis w `HELP_TABS` / `HELP_TAB_LABELS` (`helpStore.ts`) i gałąź w `HelpWindow`; zakładka zapamiętana w `localStorage` (`vtt.help.tab`), okno ma `aria-label` „Poradnik”, a przycisk na pasku „Poradnik: … (?)”. Stan podstaw chromu liczy wyłącznie `cpredChromeFoundationGuide` (wpisy po polach `foundation` / `type` / `limb`, nigdy po id ani nazwie), a odsyłacz `CompendiumLink` woła `reveal` tylko dla wpisu obecnego w magazynie Kompendium klienta — inaczej rysuje tekst. Treść poradnika to własna parafraza, nie zdania podręcznika; liczby (PT, robocizna, limit, sufit) bierze ze stałych `shared`. Punkty pudełek sylwetki (`BODY_SLOT_POINTS`) mieszkają w `body-silhouette.ts` — karta i poradnik biorą je stamtąd (poradnik rozsuwa pinezki głowy własną mapą `PIN_POINTS`).
- **Sprawa panelu decyzji MG może wynikać z karty postaci, nie z karty czatu — `GmAttentionItem.characterId` (05.12, etap 79d2)** — rodzaj `psychosis` (`gm-attention.ts`) liczy się z magazynu postaci (`GmAttentionSources.characters` niesie `ownerId`, `heldOwnerId`, `data`), więc zapowiada go `watchGmAttention` przy `character:upsert`; treść panelu czyta kartę po `item.characterId`. Odsyłacz z innego okna do karty wpisu Kompendium to `useCompendiumStore.getState().reveal(entryId)` — panel boczny przełącza się na Kompendium po `revealNonce` (`SidePanel.tsx`).
- **Karta postaci, „Wymiana”, klinika i warsztat dzielą kolejkę „kto na wierzchu” — `windowStackStore.ts` (02.12, zlecenie MG: karta otwarta w trakcie zakupów u Piotrówny)** — `z-index` tych okien daje `useWindowLayer(klucz)` (`sheet:<id>` / `exchange` / `clinic` / `repairshop` / `chromeclinic` od 77c, przedział 300–319, pod handoutami i dymkiem rzeczy 331). Na wierzch wyciągają akcje otwarcia w magazynach (`openSheet` / `focusSheet`, `openWindow` / `openTrade` / samootwarcie handlu, `open` kliniki i warsztatu), a w oknach — `onPointerDown`; zamknięcie woła `drop`. Nowe okno, które ma stawać nad kartą i pod nią, bierze własny klucz i te same dwa wywołania, a nie stały `z-index`.
- **Okno „Wymiana” nie rośnie razem z siatkami — każda siatka przewija się sama (29.11, zgłoszenie graczy: 20 rzeczy w koszyku Piotrówny)** — przy wybranej drugiej stronie `ExchangeWindow` dokłada klasy `exchange-window--pane` i `exchange-window--<tryb>`. Wtedy (`19-figures-exchange.css`) `.exchange-columns` dzieli wysokość okna (`grid-template-rows: minmax(0, 1fr)`), a w kolumnie (`.trade-column`) i polu (`.trade-zone`) ustępują wyłącznie `.item-grid-wrap` i zagnieżdżone `.trade-zone` — `.item-grid-frame` ma `overflow-y: auto`. Wszystko inne (podpis, gotówka, szukajka, pasek pod siatką) zostaje w całości. Nowa rzecz w kolumnie stoi więc **obok** siatki jako bezpośrednie dziecko kolumny albo pola, nie owija `ItemGrid` własnym `div`em (owinięta siatka przestanie się przewijać). Sklep (`exchange-window--merchant`) ma stałą wysokość, a kolumny, salon i warsztat leżą w `.exchange-scroll` (`container-type: size`, kolumny `height: max(100cqh, 18rem)`). Stopka `.trade-footer` z „Zapłać” stoi poza nim i nie ucieka. Nowa sekcja sklepu pod kolumnami idzie do `.exchange-scroll`, nie za stopkę. Przy ≤ 720 px kolumny stoją jedna pod drugą, przewija się całość, a siatka ma sufit 20 rem.
- **„Jak działa VTT” i „Zgłoś” (26.11, etap 74, zlecenie MG)** — `IntroWindow.tsx` otwiera się sam raz na konto (`introPending`), zamknięcie woła `/api/auth/intro-seen` i `adoptUser`; wraca z okna skrótów (`IntroLink`, tylko MG). Treść tablicy mówi o krokach z nazwami przycisków („Sceny” → „Przykładowe”, „Panel MG” → „Nowy gracz” → „Kopiuj link”, „Rozpocznij sesję”) — **zmiana tych nazw = poprawka tablicy**. `ReportWindow.tsx` / `ReportButton` na górnym pasku (MG i gracz): zrzut wklejony (nasłuch `paste` na `window`, póki okno otwarte), upuszczony albo z dysku; kontekst (`ReportContext`) okno dokłada samo. Stany obu okien żyją w `helpStore` (`introOpen`, `reportOpen`). Przyciski w prawym dolnym rogu pływającego okna potrzebują `padding-right`, bo tam siedzi `WindowResizeGrip`.
- **Panel MG: sesja na górze, kampanie zwinięte, gracz to jeden wiersz z „Kopiuj link” (26.11, zlecenie MG)** — `GmPanel.tsx` dzieli kampanie na „Trwa sesja” (`sessionStartedAt`) i resztę (otwarta pierwsza). Rozwinięta sama z siebie jest kampania z sesją, a bez sesji — otwarta; klik MG przestawia to w `toggled`. Nagłówek karty to `h2 > button.gm-campaign-toggle` (nazwa = nazwa nagłówka, E2E klika go przed akcjami zwiniętej kampanii), „Oznacz jako poligon” i „Usuń…” stoją w stopce rozwiniętej. `CampaignPlayers.tsx` dopasowuje linki do graczy po `InvitationSummary.userId` (od 26.11 w API), „Kopiuj link” bierze **najnowszy** ważny link konta (MG 26.11), a bez ważnego linku stoi „Wystaw link” (odnowienie). Wszystko inne (kolor, data, wszystkie linki z adresem, „Link odnowienia”) jest pod „⋯” — `.seat-details` z atrybutem `hidden`, więc `code.invite-url` jest w DOM także zwinięty (E2E czyta `textContent`, ale nie `toBeVisible`). Link bez konta przy stole to wiersz `.seat--waiting.invite-row` z pustym kółkiem i „Unieważnij” pod „⋯”. Gracz niesie `characters` (imiona postaci) — to panel MG, nie gra, więc imię konta zostaje. Nowa rzecz przy graczu idzie do `.seat-details`, nie do głównego wiersza. **„Usuń…” pyta tylko „Na pewno?”** (`.gm-campaign-confirm`, „Tak, usuń” / „Anuluj”, MG 26.11) — nazwy nikt nie przepisuje, ale `DELETE /api/campaigns/:id` dalej chce jej w `confirm` (bezpiecznik API), więc panel wysyła `campaign.name` sam.
- **Opis rzeczy z kompendium rysuje `CompendiumEntryInfo` (`CompendiumPanel.tsx`) — dymek przedmiotu w sklepie (25.11, zlecenie MG)** — karta wpisu kompendium to `CompendiumEntryInfo` (nazwa, statystyki, cena i dostępność, zasięgi, opis, źródło) + przyciski w `EntryCard`. W oknie „Wymiana” u handlarza zwykły klik w kafel (bez Ctrl/Shift, także zablokowany) woła `ItemGrid` `onInspect`, a `MerchantPane` pokazuje `ItemInfoPopover` (`exchange/ItemInfoPopover.tsx`): portal do `body`, przy boku `.exchange-window` (z prawej, z lewej albo na brzegu okna), `tierChoice={false}`; klik w tło siatki, Esc w siatce albo w dymku i ✕ go zdejmują. Kafel niesie `compendiumId` z `useItemTile`; rzecz spoza kompendium dostaje nazwę i szczegóły. Nowe miejsce z opisem rzeczy (łup, pojemnik, karta postaci) używa tego samego komponentu, nie kopii statystyk. Pusta kratka siatki (`.item-tile--slot`) zdejmuje zaznaczenie jak tło.
- **Grupa „NPC” w „Postaciach” to NPC-e oglądanej sceny, reszta w „NPC poza sceną” (21.11, zlecenie MG)** — karty są kampanijne, więc każda scena przykładowa dokładała swoich NPC-ów do jednej listy. `CharacterPanel.tsx` dzieli `npcs`: na wierzchu ten, kto ma figurę na oglądanej scenie (`onScene` z `tokenStore`) albo otwarty sklep zdalny (`exchangeStore.shops`, `access: 'remote'`, `open`), reszta w zwiniętej `CharacterGroup` `npcs-away`. Dopisek „· na mapie” został tylko przy Drużynie. Nowy sposób, w jaki NPC „działa” bez figury (np. kontakt, bot), dopisuje się do tego warunku, nie jako osobna grupa. Pomocnik E2E `dragCharacterToMap` sam rozwija zwiniętą grupę wiersza.
- **Za kierownicą w walce belka nie ma portretu (20.11, etap 72d2, MG)** — `CombatHud` podaje `IdentityCard` `imageUrl: null`, gdy `useCockpitVehicle(token)` zwraca auto: karta wygląda jak postaci bez portretu, twarz zastępuje kafel auta. Dzięki temu grupa „Pojazd” mieści się przy 900 px wysokości (pomiar w Firefoksie). Kolejna rzecz dokładana do grupy „Pojazd” albo nad nią: zmierz `.hud-rail` (`scrollHeight` vs `clientHeight`) przy 1600 × 900 z bronią w ręku.
- **Grupa „Pojazd” w pełnym kształcie: decyzje kierowcy i rządek akcji auta (20.11, etap 72d1)** — w `HudVehicle.tsx` pod kaflem auta stoją **wiersze decyzji** (`DecisionRow`: dopisek `.hud-armed` + odpowiedzi jako `.hud-mode` w `.hud-modes`, `data-decision` = `blocker` / `maneuver-call` / `contact`), pod „Jedź” — rządek ikon `ToolSlot` (`hud-slot--icon`, liczba w `.hud-slot-count`, `data-vehicle-tool`) i szuflada Manewrów (`.hud-vehicle-maneuvers`). To, co stoi przed zderzakiem, liczy wyłącznie `blockerFor` (`ChaseObstacleMenu.tsx`) — z niego czyta i pasek `useObstacleNotice` (alarm, MG 20.11), i wiersz w belce, a odpowiada `answerBlocker` z listy `BLOCKER_CHOICES`. Pytanie o zderzenie po „Jedź” jest stanem komponentu (`contact`), nie paskiem. Menu auta w walce u kierowcy-gracza nie ma akcji auta (`acts` w `ChaseVehicleMenu`), MG ma wszystkie. Nowa akcja kierowcy — kolejny `ToolSlot` w `.hud-vehicle-tools`, nowa decyzja — kolejny `DecisionRow`; ikona z game-icons do `public/icons/hud/` i wiersz w `ATTRIBUTION.md`.

- **Grupa „Pojazd” w lewej belce — `HudVehicle.tsx` (20.11, etap 72b2)** — `useCockpitVehicle(token)` (figura w fotelu 0 auta `racing` na scenie pościgu w walce, czyli `chase.pursuitSpeed !== null`) włącza grupę w `CombatHud` zaraz po „Broni” i zdejmuje średnie kafle Biegu, Skoku i Skradania. Wyłącznie części belki z etapu 69: kafel auta to `hud-slot-row hud-slot--vehicle hud-slot--armed` z `hud-slot--large` (grafika modelu, nie sylwetka — MG 20.11 — obrócona przodem w kierunku jazdy przez `--hud-vehicle-turn`; klik otwiera `ChaseVehicleMenu` przez `chaseStore.openMenu`), krzyżak to średnie kafle `DriveTile` w siatce `.hud-drive-pad` z obszarami `up` / `left` / `right` / `down` — kafel stoi po tej stronie, w którą wskazuje jego strzałka (gaz w `chase.direction`, pas „wyżej” w stronę `road.from`), a „Jedź” to `.hud-drive-go` (tusz z kreską jak koniec tury). Wybór pedału i pasa jest stanem komponentu do „Jedź” (zdejmują go `moved`, zmiana auta i nowa prędkość pościgu); odmowa nie wyłącza przycisku — klik mówi powód w temacie `chase`, dymek `HudTip` od razu. Od 72d1 zderzenie, decyzje i akcje auta — wpis wyżej. Bieżnia: `ChaseLayer.followFrameShift` przesuwa teksturę o różnicę `chase.shiftSq` skokiem, razem z autami (MG 20.11); pierwszy widok sceny tylko zapamiętuje sumę.
- **Szczęście w menu kubka to żetony — `LuckPicker` w `DiceCupMenu.tsx` (14.11, MG)** — jeden żeton na punkt w puli, klik ustawia wartość, klik w ostatni zapalony gasi; grupa ma `role="slider"` z nazwą „Szczęście do tego rzutu” (strzałki, Home/End), stąd E2E. `NumberStepper` w menu kubka już nie stoi. Plakietka `.dice-cup-luck-badge` ma 0,95rem i cyfry mono.
- **„Wróg w zasięgu wzroku” zawsze przez `noteCombatPending` (`walk-halt.ts`) — jeden pasek w temacie `move` (14.11, zaległość 66e pkt 25)** — zatrzymanie marszu (`token:halt`), odmowa `COMBAT_PENDING` marszu (`noteMove` w `map-area/move-notes.ts`) i skoku (`noteJumpRefusal` w `jump.ts`) idą tym samym tematem i tonem `warn`, więc podmieniają się zamiast piętrzyć. Nowa droga, która dostaje `COMBAT_PENDING`, woła `noteCombatPending`, nie `notifyRefusal` z własnym tematem. Przy okazji (66e pkt 7): przycisk karty z czerwonym tłem przy najechaniu ustawia też `color: var(--cp-on-red)` — ogólna reguła `.sheet-window :where(button…):hover` daje czerwony napis, a napisy wprost na czerwonym `cp-panel` biorą `--cp-on-red-soft`, nie `--text-dim`.
- **Lewa belka jest bez ramek: tusz, trzy rozmiary przycisków, koszt na przycisku (11.11, etap 69, zlecenie MG)** — `CombatHud.tsx` rysuje broń jako `WeaponTile` (duży kafel; `reload:` i `clear-jam:` tej broni to `IconSlot` w rogu kafla, dopasowane po kluczu z id grupy), akcje z `MEDIUM_ACTION_IDS` jako `MediumSlot`, resztę jako `IconSlot` (sama ikona, nazwa w `.hud-slot-label` z klasą `visually-hidden`). Nowy przycisk belki nie dostaje tła ani obwódki: klasa `hud-slot` daje podświetlenie (`--hud-hover`), a opis idzie przez `useHudTip` (`HudTip.tsx`, dymek obok belki po 450 ms), nie przez `title`. Slot z `shared` niesie `cost` (`CpredSlotCost`; znaczek `.hud-cost`), a broń także `damage`, `rof` i `rangeDv` — „W ręku” pod kaflem liczy z nich PT do trwałego celu (`HudContext.target`). Kreska sekcji to maska `--hud-stroke`, poszarpane belki — `--hud-rag`; zmienne belki stoją na `.hud-rail` i na liście `local` w `theme.test.ts`. Portret ma kadr 16:15 — `aspect-ratio` w `12-hud.css` musi zgadzać się z `PORTRAIT_BANNER_ASPECT`. Stopka `.hud-foot` trzyma miejsce na kubek (`--hud-cup` = `CUP_SIZE_PX`, 65 px) i koniec tury obok niego. Budżet tury w belce bierze kształt żetonu z `data-resource` (kropka: `action`, `attacks`; kreska: reszta) — to skóra w `11-actions.css`, komponent dalej nie zna zasobów. **Skrótów `1`–`9` nie ma** (pole `key` zniknęło ze slotów i grup). Zastępuje w części wpisy niżej o budżecie tury (17.10), banerze portretu (25.09), końcu tury (16.10) i rezerwie 4,6 rem na kubek (10.11).
- **Kubek można przestawić, a jego menu stoi pod prawym przyciskiem (10.11, zlecenie MG)** — `DiceCupMenu.tsx` (Szczęście, „Unik i Odskok automatycznie” figury z lewego panelu, blokada, powrót do rogu), pozycja w `cup-placement.ts` (`localStorage` na użytkownika, sprowadzana na ekran; bez pozycji róg ustawia CSS; blokady nie zapisujemy, po F5 kubek rzuca). Odblokowany kubek tylko się przesuwa, także z załadowanym rzutem. Lewy panel trzyma u dołu 4,6 rem na kubek w rogu, a `body:has(.dice-cup--moved) .hud-rail` oddaje to miejsce. Kubek leży nad pływającymi oknami (345, okna do 340), pod dialogami (400); nowe pływające okno nad 345 zasłoni przestawiony kubek. Kolejny przełącznik „do rzutu” dopisuje się w tym menu, nie w panelu.
- **Esc zamyka menu kontekstowe przez `useMenuEscape` (05.11)** — hak w `TokenContextMenu.tsx` (nasłuch w fazie przechwytywania na `window`, `stopPropagation`), bo drabinka Esc mapy pomija pola formularzy, więc menu z checkboksem w fokusie zostawało otwarte. Używają go menu auta i menu przeszkody; nowe menu na mapie woła ten sam hak. **Kolumna komunikatów schodzi pod otwarty wiersz opcji narzędzia** (`.map-area:has(.map-tools .map-tool-options) .notice-column`, `--map-tools-bottom` mierzy `map-tools/useToolbarBottom.ts` przez `ResizeObserver`) — nowy wiersz opcji pod paskiem narzędzi dostaje to za darmo, jeśli ma klasę `map-tool-options`.
- **Szybka decyzja MG wyskakuje panelem decyzji, nie kaflem (24.10, zlecenie MG)** — `GmDecisionQueue` (`GmDecisionQueue.tsx`) w kolumnie „Czeka na MG” w `.map-corner`: niemodalny, jedna sprawa naraz z „+N czeka”, „✕” odkłada (`gmAttentionStore.setAside`; sprawa zostaje na czacie i na liście, panel już jej sam nie pokaże), leży pod `.dialog-backdrop`. Kolejkę karmi ten sam push co kafle (`announce` dzieli po `GM_DECISION_KINDS`), więc F5 nie wyskakuje historią. Nowy rodzaj: wpis w `GM_DECISION_KINDS` (`gm-attention.ts`) i w `GM_DECISION_BODIES`, a treść **z tych samych komponentów, co karta czatu** (wzór: `CheckRequestSummary` + `CheckRequestDecision` w `CheckRequest.tsx`) — bez drugiej kopii logiki zgody.
- **Plansza „Wszyscy zginęli” (17.10, zlecenie MG)** — `PartyWipe` (montaż w `GameView`, poza „Między sesjami”) pyta wyłącznie `partyWiped` (`shared/figures.ts`): każda figura z `ownerId` na scenie ma stan `dead` (towarzysze-boty i NPC-e się nie liczą, 0 PW to jeszcze nie śmierć). Liczy klient z jawnych stanów figur, bez zdarzenia serwera — zdjęcie „Martwego” chowa planszę samo. Przycisk „Teraz możesz bezpiecznie wyłączyć komputer” gracza wylogowuje, MG tylko zamyka planszę do następnego pogromu. Leży na plakacie logowania (`.auth-screen.party-wipe`, `z-index: 2000`), więc kotwica ramki celownika z `03-entry.css` obowiązuje i tu.
- **Budżet tury w lewym panelu: świeci = masz (17.10, zlecenie MG, wzorem BG3)** — `TurnBudget` (`variant="rail"`) rysuje każdy zasób jako kolumnę ściętych żetonów: pełny złoty to jednostka do wydania, wydana gaśnie do `--veil` (klasa `--spent` dalej znaczy „wydane”, odwrócona jest tylko skóra). Belka metrów to **zapas** (wypełnienie maleje z krokiem, liczba pogrubiona to „zostało”), po przekroczeniu (NPC MG) czerwona i pełna z „przebyte / maks.”. Zasób z `blocked` ma przekreślony napis i powód w `title`. Panel budżetu stoi na liście „Belki” w `theme.css` (nocne tokeny w obu skórach). Kolor żetonu nie zależy od `id` zasobu — rdzeń nie zna znaczenia „move”/„action”. Pasek PW na banerze ma liczbę **w** pasku (`.hud-hp-value` wewnątrz `.hud-hp-track`), różnicę PW w czarnej plakietce; `IdentityCard` ma `key={token.id}`, żeby przełączenie figury nie udawało leczenia.
- **Odmowa po kliknięciu w oknie idzie do kanału, błąd pola i stan zostają na miejscu w skórze kanału (17.10, etap 55b)** — nowe okno przy stole nie trzyma własnego `useState` na komunikat: `noteAck(temat, ack, tekst)` zamyka albo podmienia odmowę, wynik to `notifyInfo`. Na miejscu zostaje tylko (1) błąd **formularza z polami** albo **dialogu** — akapit z klasą `.auth-error` (nagłówek „Błąd” i czerwony pasek daje `21-notices.css`; nowa klasa błędu pola dopisuje się do tej listy i do listy pęknięć w `chrome.css`, nie dostaje własnego koloru) — i (2) **stan** w oknie — `InlineNotice` (`NoticeColumn.tsx`, `tone` + `title`, bez ✕). Funkcja, która zwraca zdanie i na sukces, i na odmowę, zwraca `{ ok, text }` (wzór: `ItemNote` w `compendium-items.ts`). Nowa nakładka-wezwanie (jak Unik, „Czeka na MG”) bierze klasy `.notice notice--warn` + `.notice-title`/`.notice-text`/`.notice-action`, nie własną ramkę. Granica kanał / miejsce i lista przepiętych okien — `etap-55-komunikaty.md`, „Rozstrzygnięcia 55b”.
- **Komunikat dla jednej osoby — wyłącznie kanał nad mapą (17.10, etap 55, wzór: `ui.notifications` z Foundry)** — `notices.ts`: `notifyInfo` (znika sama po 4–10 s, najechanie wstrzymuje — od 18.10 nie w pierwszych 800 ms po pojawieniu się, `HOVER_ARM_MS` w `NoticeColumn.tsx`; klik w pasek bez przycisków go zamyka, jak w Foundry), `notifyRefusal(temat, …)` (stoi do następnej próby w tym temacie; `tone: 'warn'` dla „kliknij jeszcze raz”, postoju, przerwania; od 18.10 `fades: true` — relacja „co się stało” bez czekania na gracza, np. „Marsz przerwany.”, znika sama jak informacja), `notifyChoice(temat, …, przyciski)` (stoi do wyboru), `noteAck(temat, ack, tekst)` (zgoda zdejmuje odmowy i pytania tematu, ale **nie informację** — od 18.10 przez `settleTopic`, bo potwierdzenie ostatniej zgody w handlu przychodzi po „Wymienione: …” i gasiło je; odmowa staje) i `clearNotices(temat)` (zdejmuje wszystko). Tematy — `NoticeTopic` w `stores/noticeStore.ts`; nowa próba, która może odmówić, bierze istniejący temat albo dopisuje nowy. Rysuje `NoticeColumn` na górze-środku `.map-area` (i na plakacie „Między sesjami”); stany nad mapą (stawianie, celowanie, legenda śladów) to przypięte wiersze — „Ruch graczy: Stop” od 18.10 już nie: znikający komunikat w temacie `player-move` przy włączeniu Stopu, wejściu na zatrzymaną scenę i każdej próbie ruchu (zlecenie MG, wisiał bez końca) z `mapPinnedNotices` w `map-area/pinned-notices.ts` — nowy stan dopisz tam, nie własnym `position: absolute`. Skóra: `styles/21-notices.css`, kolory `--notice-*` w bloku „MAPA — zawsze noc”. Dźwięk tylko odmowa (`refusal.wav`) i pytanie (`request.wav`). **`chatStore.addNote` zostaje tylko dla botów i komend `/…`.** Marsz mówi przez `MapRenderer.onWalkNote(text | null, 'warn'?, fades?)` (koniec marszu znika sam, postój na granicy puli stoi) — `null`, gdy figura ruszyła albo cel odwołano. E2E: `chatLine` łapie też `.notice`, magazyn `notice` w haku, `noticeWith(aktor, tekst)` w `fixtures/regresja.ts`.
- **Gotowość stołu przed „Rozpocznij sesję” (15.10, zlecenie MG)** — braki liczy wyłącznie `sessionReadinessIssues` (`session-readiness.ts`) z magazynów MG: aktywna scena bez miejsca startu (`SceneSummary.hasSpawn`, lista scen odświeża się też po zmianie `spawn`) albo jej brak, gracz kampanii bez postaci przyjętej do gry (rodzaje `no-character` / `permit` / `creating` / `pending`). Gracze kampanii (także nieobecni) — `campaignPlayersStore` (REST `/api/campaigns`, ponowny odczyt w `SessionControl` przy zmianie obecności), z niego czyta też wybór właściciela w „Postaciach”. Trzy miejsca: `SessionControl` rozwija listę pod przyciskiem z „Rozpocznij mimo to” (bez braków startuje od razu), „Czeka na MG” dostaje braki tylko w przygotowaniu przez `readinessForAttention` (bez `permit` i `pending` — mają własne wiersze; „Przejdź” przy braku startu pokazuje scenę i bierze narzędzie `spawn`), a „Aktywuj” w trakcie sesji pyta drugim kliknięciem o scenę bez startu. Nowy brak — gałąź w `sessionReadinessIssues`, nie osobny warunek w komponencie. E2E klika start wyłącznie przez `clickStartSession` (`fixtures/table.ts`). Gracz bez figury na scenie Dynamicznej (nikt mu nie daje oczu) dostaje `NoFigurePoster` — plakat `.between-sessions--map` nad mapą, nie czarne płótno.
- **Edycja sceny to pływające okno `SceneConfigWindow` z zakładkami Mapa / Siatka / Widoczność (15.10, wzór: Scene Configuration z Foundry)** — otwiera je `sceneStore.setEditorOpen(true)` (panel „Sceny”: „Edytuj”, „Utwórz”), montuje się w `App` obok zegara, chrom okna ustawień (`settings-window scene-config-window scene-editor`). **Mapa i Siatka to szkic** (`patchDraft`, „Zapisz”, kropka „•” na zakładce ze zmianami), **Widoczność działa od razu** (`scene:visibility`, `scene:lighting`, `scene:explore`) i mówi to na górze. Nowe pole sceny: szkicowe do zakładki Mapa/Siatka i do `tabIsDirty`, natychmiastowe — do Widoczności. Kilka wartości w rzędzie to `Segmented` (`.scene-seg`), wyjaśnienia w `title`. Tryb widoczności to karty-radio `input[name=scene-visibility]` z opisem i `VisibilityGuide` (kroki z ikonami z `MapIcons`) — nowy tryb dostaje wpis w `VISIBILITY_MODES` i gałąź w przewodniku, teksty piszemy dla MG, który pierwszy raz siada do VTT. E2E klika zakładkę (`getByRole('tab', { name: 'Siatka' })`) przed polem z innej zakładki, a tryb wybiera `click()` na radiu (nie `check()` — stan wraca z serwera).
- **Każda kontrolka karty i górnej belki reaguje na najechanie (10.10, zlecenie MG)** — na karcie podłoga na końcu `sheet.css`: `.sheet-window :where(button, select, summary, a[href]):hover` daje czerwony napis i krawędź z wagą 0-1-0, więc guzik ze skórą w regule kontekstu (np. `.cp-identity .cp-portrait-actions .small-button`) jej nie dostaje i potrzebuje **własnego** `:hover`. Na belce kafel się odwraca (`--text` w tło, `--bg-panel` w napis) — nowy element belki staje na liście reguły w `04-panels.css`, a nie dostaje szarego `--border-strong`, którego przy najechaniu nie widać.
- **Portret w pasie inicjatywy ma kadr banera (10.10, etap 48a)** — `ChipPortrait` w `CombatBar.tsx`: ramka `.combat-chip-portrait` (kwadrat, `overflow: hidden`), obraz z `usePortraitFrameStyle(url, 1)` jak baner lewej belki (4:3) i portrety zakładki „Walka” (1,2). Nowe miejsce z portretem postaci bierze kadr tym samym hookiem, nie `object-fit: cover` ze środka.
- **Jedno okno „Wymiana” (08.10, etap 46a2)** — `components/exchange/`: `ExchangeWindow` (nagłówek: moja karta ⇄ druga strona) i panele `TradePane` / `LootPane` / `MerchantPane` / `GmPane`, dok `ExchangeDock`, sekcja MG `MerchantSection` w zakładce Ekwipunek karty NPC-a. Stan: `exchangeStore` (handle, okno, sklepy, półki). Tryb wynika z klucza `selected`: `live:<id>` handel, `merchant:<id>` sklep, `loot:<token>` łup, `gm:any` / `gm:<token>` tryb MG; wybór `trade:*` od razu zaprasza (`startTrade`). **Nowe drzwi do okna dopisuje się w `exchange/open.ts`**, nie własnym `openWindow`. Przeciąganie — `useExchangeDrag` + `data-exchange-drop`. Stopkę sklepu liczy `merchantQuote` (`exchange-quote.ts`) wyłącznie z `cpredMerchantQuote`.
- **AI właściciela w UI (04.10, etap 44d; `OwnerAiButton`, `OwnerAiWindow` i `OwnerAiPanel` już nie ma — zob. panel administratora, etap 90)** — konto z flagą `owner` (MG albo gracz) ma w górnym pasku `OwnerAiButton` (licznik czekających próśb) i okno `OwnerAiWindow` z chromem okna ustawień (`settings-window owner-ai-window`); ta sama treść (`OwnerAiPanel`) stoi w Panelu MG właściciela, a zwykły MG ma tam `AiAccessRequest`. Stan: `ownerAiStore` (REST na wejściu, push `ai-access:owner` / `ai-access:mine`), nowa prośba to notatka czatu z akcją „Otwórz AI właściciela”. Plakietka i zdanie o stanie botów w panelach MG — `aiBadgeText` / `aiReasonLine` (`ai-status.ts`), nie gołe `status.available`. Gracz łączy konto z właścicielem w „Ustawienia → Konto” (`OwnerLink`).
- **Widok gracza między sesjami i stan sesji MG (04.10, etap 44c)** — o tym, czy gracz siedzi przy stole, decyduje `useBetweenSessions()` (`session-view.ts`, z `chatStore.campaign` — `state:sync` i `session:changed`), nie REST. `GameView` podmienia wtedy `CombatHud` + mapę na `BetweenSessions` (plakat logowania z napisami w ramce celownika — kotwica jak `.auth-screen`, ale w jednostkach kontenera `cqw`/`cqh`), `SidePanel` chowa „Walkę”, `ChatPanel` wyłącza pole, `DiceCup` pokazuje się tylko z rzutem kreatora. Nowy element stołu, którego gracz nie ma widzieć bez sesji, sprawdza ten sam hak. Gracz **nigdy** nie dostaje pustej planszy (decyzja MG z 04.10). Stan sesji MG to `SessionControl` w górnym pasku („przygotowanie” / „sesja · od …”, „Zakończ sesję” pyta drugim kliknięciem, nie `window.confirm`); kody odmów obszaru tłumaczy `sessionErrorText` (`shared/sessions.ts`). Obecność ma `atTable` — gracz poza stołem to pusty pierścień (`status-dot--waiting`).
- **„Czeka na MG” ma piąte źródło: `portrait` (03.10, #68)** — `portraitStore.wanted` → `gmAttentionItems`, klucz `portrait:<userId>`, wiersz z `data-attention` stoi nad „Portrety — biblioteka MG” (`PortraitPicker manage`). Gracz przy wyczerpanej puli dostaje w oknie zdanie i „Poproś MG o portret”, okno `portrait-gallery--exhausted` rośnie z treścią; nazw plików portretów gracz nie widzi (zostają w `aria-label`).
- **Pierwsze położenie okna, które nie może stać na chromie stołu, liczy się w chwili otwarcia (29.09, #34)** — `NetRunWindow` montuje ciało (`NetRunWindowBody`) dopiero z runem, a `netRunFallback` mierzy `.map-area`, `.combat-bar` i `.gm-attention-badge`, rezerwując pas kolejki i znacznik także wtedy, gdy ich jeszcze nie ma (walka przyjdzie później i zepchnie mapę). Wysokość okna bez własnego rozmiaru przycina `maxHeight` od tego położenia, inaczej `clampPlacement` podciąga je z powrotem na pas.
- **Zakładka „Walka” to portrety z ranami, a inicjatywa żyje wyłącznie na czarnym pasie (26.09, etap 43a)** — `CombatPanel` rysuje `CombatantCard` z `WoundPortrait`: odsetek ran barwi portret od dołu (kopia obrazu w szarości + `--wound-tint` przez `multiply`, przycięta `clip-path` z `--wound`), trup (`tokenCondition` = `dead`) jest czarno-biały; ikony na portrecie składa `portraitMarks` (naklejki bez stanów ran, efekty na Cechach, chwyt, wstrzymana Akcja, `owes`). Akcje grającego (`CombatActions`) stoją pod **jego** kartą, nie pod listą. Rzut/przerzut, remis, ręczny wpis (klik w liczbę żetonu, `ChipInitiative`), kubek gracza i przeciąganie kolejności są w `CombatBar` — do zakładki nie wracają. Kolory portretu mają własny blok w `theme.css` bez pary dziennej (to zdjęcie, nie chrom). Kadr portretu w dowolnej ramce: `usePortraitFrameStyle(url, aspect)`.
- **„Postacie” u MG: pasek, zwinięte „Rytuały stołu” i lista w grupach (przebudowa 15.10, zlecenie MG; karty w dwa wiersze od 26.09)** — `CharacterPanel.tsx`: pasek `.character-toolbar` („＋ Nowa postać…”, szkic, `PortraitPicker manage`), `TableRituals` (Szczęście, PD po sesji, miesiąc — `<details>` zwinięte, stan otwarcia w `localStorage` widza) i `CharacterGroup` z `data-character-group` = `party` / `npcs` / `templates` / `copies` / `containers` (pusta grupa się nie rysuje). Nowa grupa — kolejny `CharacterGroup`, nowa czynność całego stołu — wiersz `.character-ritual` w `TableRituals`, nie przycisk nad listą. Wiersz `character-row--card` (klasy bazowe dzieli panel botów, więc wygląd idzie przez modyfikator): kartą jest cały `<li>`, z lewej przycisk (klik — karta, przeciągnięcie — figura u MG), z prawej `.character-row-side` — akcje u góry (✕ widać dopiero pod kursorem/fokusem), właściciel (`OwnerPicker`, słowo, lista po kliknięciu) u dołu; „· na mapie” z figur oglądanej sceny. **Figurę postaci stawia się wyłącznie przeciągnięciem wiersza** — „⊕ Postaw na scenie” (28.08) zniknął 15.10; E2E: `dragCharacterToMap` i `openTableRituals` w `fixtures/scene.ts`. Gracz widzi płaską listę swoich postaci, bez grup.
- **`window.__vttE2E` istnieje tylko w buildzie `vite build --mode e2e` (26.09, T1 testów; liczniki `counts()` od 02.10, T7c)** — `e2e-hook.ts`: kamera (`worldToClient`), magazyny i liczniki Pixi/kości/DOM do odczytu; oba wejścia owinięte w `import.meta.env.MODE === 'e2e'`, więc w zwykłym buildzie to martwy kod. Test `00-baseline` pilnuje, że napisu nie ma w paczce produkcyjnej. Nowy magazyn dla testów dopisuje się do `stores` w haku (`fixtures/vtt-e2e.d.ts` ma `Record<string, …>`, więc tam nic). Od 03.10 (T8c) w `stores` są też `drawing`, `selection`, `music`, `settings`, `cover`, `light`, `table`.
- **Sprawa czekająca na MG — gałąź w `gmAttentionItems` (`gm-attention.ts`) + `data-attention` na wierszu decyzji (25.09)** — klucz wyłącznie z `gmAttentionKey`. Lista jest liczona z magazynów źródłowych, nie prowadzona osobno; kafel i dźwięk daje tylko **push** owinięty w `watchGmAttention` (`socket/receive/wire.ts`) (odpowiedzi po synchronizacji milczą, więc F5 nie dzwoni historią). Prośba o Test nie dzwoni już z `chatNotification`.
- **Prawy górny róg mapy to kolumna `.map-corner` (25.09)** — „Czeka na MG” nad dokiem handli; nowa nakładka w tym rogu staje w kolumnie, a nie dostaje własnego `position: absolute`.
- **Portret ma dwa kadry: żetonu i banera lewego panelu (25.09)** — `PortraitAsset.bannerX/Y/Zoom` (puste = „jak żeton”), baner rysuje wyłącznie `portraitBannerFor` (`shared/portrait-crop.ts`) przez `bannerImageStyle` (`portrait-banner.ts`); okno kadru ma zakładki „Żeton” / „Baner”, a `portrait:crop` niesie `bannerCrop` (brak — bez zmian, `null` — „jak żeton”) z tymi samymi prawami co kadr żetonu: MG wszystko, gracz portret własnej postaci. Karta, kreator i czat pokazują plik w całości.
- **Tło menu kontekstowego zamyka prawym przyciskiem tylko po `pointerdown` na sobie (25.09)** — `MenuBackdrop` w `TokenContextMenu.tsx`; nowe menu z tłem bierze ten komponent, nie gołe `onContextMenu={onClose}`. Na Windows `contextmenu` gestu otwierającego przychodzi po `mouseup` i trafia w tło pod ściętym rogiem.
- **Pole bez własnej klasy dostaje papier z `:where(input[type='number'], select, textarea)` i `::file-selector-button` w `03-entry.css` (25.09)** — zerowa specyficzność, więc każda reguła klasy wygrywa; nowe pole z własnym wyglądem pisze go klasą, a nie zdejmuje bazowej. `search` stoi obok `text` w regule z paddingiem.
- **`.dialog` ma wysokość przyciętą do okna i przewija się w środku (25.09)** — `max-height: calc(100dvh - 2rem)` + `overflow-y: auto` w `05-tokens.css` dla wszystkich dialogów naraz; `clip-path` ściętego rogu i tak obcinał wszystko poza ramką, więc przewijanie niczego nie chowa. Dialog, który ma własny limit (`.creator-dialog`, `.portrait-gallery`), nadpisuje go swoją regułą — nie zdejmuj bazowej.
- **Główny ekran od 25.09: portret w lewym panelu to baner, filtry czatu — czarny pas pod zakładkami.** Imię, Rola i PW figury leżą **na** portrecie (`.hud-portrait-caption`, nocne tokeny z bloku „Belka”); nowa informacja o figurze idzie pod baner, nie na obraz. Filtry czatu to `.chat-filter-bar` na liście belek w `chrome.css` i w „Belce” — nowy filtr dostaje sylwetkę z `public/icons/hud/` przez `HudIcon`, nie emoji. Nad zakładkami stoi `PresenceList` w jednym wierszu; zakładki są szerokie według nazwy i zawijają się, zamiast ucinać.
- **Kolejka inicjatywy to czarny pas nad mapą, a koniec tury — dół lewego panelu (25.09, od 16.10 dół i także dla MG).** `CombatBar` stoi w `.map-column` nad `MapArea` i istnieje tylko w trybie turowym; czerwony pasek trzyma wyłącznie `TurnModeSlot` („Włącz tryb turowy” MG). Pas bierze nocne tokeny z bloku „Belka” w `theme.css` (`.combat-bar` na liście) i czarne tło z listy belek w `chrome.css`. Przycisk to `HudEndTurn` / `HudEndTurnCompact` (`HudEndTurn.tsx`), niezależny od zaznaczenia — gracz ma „Kończę turę” w swojej turze, MG „Następna tura” przez całą walkę (runda > 0); na pasie MG ma tylko „⚔ Rozpocznij walkę”; nowy element pasa dostaje `flex: none`, a ustępuje wyłącznie kolejka i przypomnienie.
- **Audio stołu (21.09):** `cup-notification.ts` sygnalizuje tożsamość aktywnego
  kubka; wezwanie i załadowany Test dzielą klucz. `music-player.ts` ma jeden
  odtwarzacz niezależny od otwarcia okna. Dźwięki nowe mają być naturalne;
  `game-notifications.ts` adresuje nowe zdarzenia, `Scene.ambience` wybiera otoczenie.
  YouTube służy wyłącznie do importu MP3 (`music-import.ts`, `tools/audio`), bez wideo.
  Głośności powiadomień, otoczenia i muzyki nie zależą od animacji. Pełna umowa i źródła:
  `docs/assety-audio.md`.

- **`styles.css` jest spisem `@import` — 19 plików `styles/NN-obszar.css` w kolejności kaskady** (od 18.09). Nową regułę dopisuj do pliku swojego obszaru, nowy obszar to nowy plik wpięty do spisu tam, gdzie stałby w dawnym pliku; `theme.test.ts` bierze listę plików ze spisu. Nie łącz plików z powrotem i nie zmieniaj kolejności — `.small-button--primary` musi stać po `.small-button`.
- **Skóra chromu „stara kartka” mieszka w `chrome.css` + tokenach `--paper-*`, `--notch*`, `--font-ui*`** — nowa duża powierzchnia (panel, okno, dialog) dopisuje się do list w `chrome.css` (kafel, ścięty róg, belka), nie dostaje własnego `background-image`; czerwony nagłówek musi stać na **obu** listach: w `chrome.css` i w bloku „Belka” w `theme.css`. Źródła kafli i granice: `docs/assety-chrom.md`.
- **Okno, w którym klawisze należą do niego, nosi `data-owns-keys`** — nasłuch mapy w `MapArea` pomija zdarzenia z jego wnętrza (Tab, Delete, litery narzędzi, Esc). Od 2b mają go kreator i karta postaci; znacznik mówi „gdzie jest fokus”, nie „czy okno jest otwarte”.
- **Pełny ekran — wyłącznie przez `fullscreen.ts`**, nigdy gołe `requestFullscreen`: nowe wejście do gry woła `enterPreferredFullscreen()` **przed** pierwszym `await` w obsłudze gestu, a automat po F5 i tłumik przytrzymanego Esc żyją w `useFullscreen` w korzeniu `App`. Kolejność pilnuje `fullscreen.test.ts`.
- **Naklejka statusu poza mapą** — wyłącznie `StatusIcon` (`HudIcon.tsx`), nigdy `<img>`: maska z `mask-mode: luminance` (`.status-icon`) gasi czarny podkład pliku i barwi sylwetkę kolorem tekstu. Rozmiar daje kontekst w CSS, nie atrybuty. Mapa rysuje te same pliki jako sprite'y **z** podkładem i tak zostaje.
- **Ekran wejścia (`.auth-screen`) stoi na plakacie** — formularz nie ma tła i kotwiczy się do ramki **narysowanej w obrazie**, nie do środka okna. Zmiana pliku tapety = przemierzenie ułamków (`docs/assety-logowanie.md`); zdjęcie kotwicy = oddanie formularzowi tła.
- **Okno otwierane znad karty postaci potrzebuje `z-index: 400`** — dopisz jego klasę do listy `.dialog-backdrop:has(…)` obok `.roll-dialog`; `.sheet-window` ma 300–319 (kolejka `windowStackStore`), a backdrop 50.
- **Nowe pływające okno** — hook `useWindowPlacement` (`window-placement.ts`) + `<WindowResizeGrip />`; uchwyt 13 px od krawędzi, bo róg jest wycięty.
- **Kolor** — wyłącznie w `packages/client/src/theme.css`; pilnuje `theme.test.ts` (literał w `styles/*.css`/`sheet.css`, token bez odbiorcy, token chromu bez pary dziennej).
- **Ikonowy przycisk** — `title` + `aria-label`, gdy treścią jest znak; ikony SVG są `aria-hidden`, więc tam wystarczy `title`. Pilnuje `a11y.test.ts`.
- **Nowy element górnego paska** — do prawej grupy tylko `flex: none`; miejsce oddają wyłącznie tytuł i nazwa kampanii (wielokropek), a środek (`.top-bar-turn`) ma `min-width: min-content`, żeby nie malować przycisków po sąsiadach.
- **Czynność, której nic nie cofa** — `confirmDestructive` (`confirm.ts`), nie gołe `window.confirm`: poza poligonem pytanie niesie nazwę kampanii. Nie kłóci się z „kasowanie nie pyta" z 23.08 — tamto dotyczy obiektów sceny, które wracają `Ctrl+Z`.
- **Zdanie „czego brakuje" w pasku postaci** — `HudContext.sheetNotMine`, renderowane **niezależnie** od `slots.length`: Akcje z katalogu nie potrzebują karty, więc pasek gracza nigdy nie jest pusty.

**Karta postaci i „Wymiana” naraz (02.12.2026, zlecenie MG).** Oba okna mogły stać otwarte
już wcześniej — nic ich nawzajem nie zamyka — ale karty brały `300 + miejsce w openSheets`,
a „Wymiana” (i bliźniacze okna kliniki i warsztatu) stałe 330 z CSS, więc sklep zawsze przykrywał kartę i klik w kartę nic nie zmieniał.
Teraz `stores/windowStackStore.ts` trzyma jedną kolejkę (`order`, od spodu), a `windowLayer`
zamienia miejsce w niej na `300 + min(miejsce, 19)`. `stackIndex` karty dalej ustala tylko
**przesunięcie** nowo otwartej karty, nie warstwę. Klucz znika z kolejki przy `closeSheet`;
okno spoza kolejki stoi na spodzie warstwy. Strażnik: `window-stack.test.ts`.

**Jedno okno „Wymiana” (08.10.2026, etap 46a2).** Trzy okna z 38b/38c (`InventoryWindow`,
`TradeWindow` z wyborem partnera, `TradeDock`) i ich magazyny (`inventoryStore`, `tradeStore`)
są usunięte. Wejście jest jedno — „🤝 Wymiana…” w menu figury (gracz i MG), „Wymiana…” na
zakładce Ekwipunek, dok w rogu mapy („Sklepy (N)” u gracza), przyciski sklepów na ekranie
„Między sesjami” i podwójny klik gracza w handlarza albo ciało — a każde idzie przez
`exchange/open.ts`: tam mieszka odpowiedź na „którą kartą gracz podchodzi” (`anchorNear`:
najbliższa figura) i „co znaczy wybór kolegi” (`startTrade`: zaproszenie od razu, decyzja MG
z 08.10). MG z menu figury dostaje okno na karcie tej figury w trybie MG (`gm:any`), jak dawne
„Przeszukaj”; handel jako NPC wybiera w nagłówku. Lista drugich stron przychodzi z serwera
(`exchange:counterparts`) i odświeża się przy zapisie mojej karty i przy fokusie listy.

Handel w oknie to ten sam stan serwera co w 38c, z jedną różnicą: strona drużyny niesie
`team`, więc gracz zna id karty kolegi i „Wyślij bez czekania” wysyła pole zapraszającego
propozycją z 38b (`inventory:give`), po czym wycofuje zaproszenie. Handel, który ruszył,
otwiera okno sam wyłącznie temu, kto okna nie ma — kto przegląda półkę, dostaje „Otwórz”
w doku (decyzja MG z 08.10). Koniec handlu zamyka okno, które go pokazywało (jak w 38c — okno
zostawione bez strony stało nad kartą postaci); okno patrzące gdzie indziej zostaje.

Półka żyje w `exchangeStore.shelves` i przychodzi wyłącznie z serwera (`merchant:view`,
`merchant:update`, `merchant:gone`). Serwer zapomina oglądających przy rozłączeniu, więc
`refreshMerchants` po `state:sync` ogląda je jeszcze raz — nowy magazyn trzymający cudzy stan
serwera potrzebuje tego samego. Odmowa „Zapłać” (`QUOTE_CHANGED`, `MERCHANT_CLOSED`,
`OUT_OF_STOCK`) zawsze pobiera półkę od nowa.

---

**Panel decyzji MG zamiast kafla (24.10.2026, zlecenie MG).**
Prośba gracza o Test (od 19.10 jedyna droga do Testu z karty) dzwoniła kaflem „Czeka na MG”,
który po 9 s znikał i miał tylko „Przejdź” — MG szedł na czat, żeby ustalić PT. Teraz prośba
(także o oględziny) wyskakuje panelem z drabinką PT, „Ustaw…” i „Odmów” w miejscu kafla.
Decyzje MG: niemodalny panel w prawym górnym rogu (mapa i czat dalej działają), kolejka po
jednej z licznikiem, „✕” odkłada bez odmowy i bez powrotu, szczebel drabinki = wezwanie jawne,
rzut przeciwstawny tylko przez „Ustaw…”, a panel ma być **wzorcem dla innych szybkich decyzji**
(kandydaci w `POMYSLY.md`). Logika zgody wyszła z `CheckRequestRow` do `CheckRequestDecision`,
którego używają karta czatu i panel — obie drogi rozstrzygają tę samą prośbę tym samym
żądaniem. Pole odmowy ma `useId`, bo prośba stoi naraz w dwóch miejscach. Testy:
`gm-attention-store.test.ts`, `gm-attention.test.ts` › „decision queue”.

**Hak testów `window.__vttE2E` — tylko build `--mode e2e`, tylko odczyt (26.09.2026, T1 testów bety).**
Zgoda MG z 26.09 (`testy.md` 4.3). `installE2EHook()` z `main.tsx` wystawia magazyny, a `MapArea`
rejestruje renderer przez `exposeMapToE2E` (i wyrejestrowuje przy sprzątaniu); `MapRenderer.worldToClient`
przelicza punkt sceny na `clientX/Y`, żeby automat klikał w płótno z kamery, nie z pikseli zrzutu.
Każde wejście jest owinięte w `if (import.meta.env.MODE === 'e2e')` — Vite podmienia to na stałą
i minifikator wycina całość z buildu produkcyjnego; **nie** zamieniaj tego na wczesny `return`, bo
martwy kod za nim nie zawsze wypada. Hak niczego nie zmienia — stan rusza się przez UI albo gniazdo.
Kształt powtórzony w `packages/e2e/fixtures/vtt-e2e.d.ts`: zmiana w jednym = zmiana w drugim.
**Od 02.10 (T7c, zgoda MG) hak ma też `counts()`** — liczniki do szukania wycieku: `MapRenderer.e2eCounts()`
(węzły drzewa Pixi, napisy, tekstury z `renderer.texture.managedTextures` z wagą RGBA, wpisy `Cache`
`Assets`, figury), `diceE2ECounts()` z `dice3d.ts` (geometrie i tekstury three.js, ciała fizyki,
kolejka) i DOM. Obie funkcje istnieją w każdym buildzie, ale woła je wyłącznie blok `MODE === 'e2e'`;
czytają pola bez typów (`_cache`, `renderer.info`), więc po aktualizacji `pixi.js` albo
`@3d-dice/dice-box-threejs` licznik może dać `-1` — to sygnał do poprawki haka, nie aplikacji.

**„Czeka na MG” — wyraźne powiadomienie o decyzjach MG (25.09, zlecenie MG poza etapami).** Dotąd
każda sprawa miała własną cyfrę na własnej zakładce, a prośba o zgodę na nową postać nie dzwoniła
wcale. Rozstrzygnięcia MG: **cztery źródła** (zgoda na postać; szkic czekający na Rangę i karta
czekająca na „Przyjmij do gry”; prośby o Test i oględziny; propozycje botów, które rozstrzyga
tylko MG — `controllerUserId === null`), **trwały znacznik + wyskakujący kafel**, kliknięcie
**przenosi** do miejsca decyzji (zgoda na postać niesie warunki, więc decyzja zostaje w panelu),
**licznik w tytule karty** i **dźwięk `request` dla każdej nowej sprawy**; powiadomienia systemowe
Windows — odrzucone. Znacznik stoi w `.map-corner` nad dokiem handli, kafel żyje 9 s, lista
rozwija się pod znacznikiem, „Przejdź” ustawia `focus` w `gmAttentionStore`, a `SidePanel`
przełącza zakładkę i po dwóch klatkach przewija do `[data-attention]` z błyskiem
`.attention-flash`. Nowe źródło: gałąź w `gmAttentionItems`, klucz w `gmAttentionKey`, atrybut na
wierszu i — jeśli przychodzi nowym zdarzeniem — `watchGmAttention` wokół jego obsługi.

**Kadr portretu w banerze lewego panelu (25.09, zlecenie MG).** Kadr robiony pod żeton trafia też do
banera 4:3: punkt kadru na środku szerokości, a **górna krawędź krążka żetonu u góry banera** (poprawka
MG z 25.09 — pierwsza wersja stawiała punkt kadru na 40 % wysokości i ucinała czubki głów; portret
bez kadru trzyma się góry grafiki, `object-position: 50% 0%`, zamiast 22 %), skala taka,
że to, co krążek pokazuje na całej średnicy, zajmuje 2/3 wysokości banera (decyzja MG: „szerzej,
więcej postaci”) — ale nigdy mniejsza niż pokrycie ramki, więc przy wąskim portrecie bez
przybliżenia baner wychodzi tak szeroki jak sam obraz. Przy krawędzi obrazu kadr się dosuwa zamiast
odsłaniać pusty pas (na mapie zamalowuje go tło żetonu, w panelu nie ma czym).

**Własny kadr banera (25.09, zlecenie MG: „właściciel tokena sam kadruje oba wystąpienia”).** Portret
w puli ma drugi kadr — trzy puste kolumny `bannerX/Y/Zoom`, dopóki nikt go nie ustawi; wtedy baner
liczy się z kadru żetonu jak wyżej. Własny kadr ma inne znaczenie liczb niż żetonowy: punkt kadru
na **środku** ramki, `zoom` 1 = obraz dokładnie pokrywa baner, a ramka **nie** wyjeżdża poza obraz
(`clampPortraitBannerCrop`). Rozstrzygnięcia MG: **dwie zakładki w jednym oknie**, baner bez kadru
**wylicza się z żetonu** („Jak żeton” wraca do automatu), wejście **z dotychczasowych miejsc**
(przycisk przemianowany na „Kadr portretu”). Zakładka „Baner” rusza od tego, co już widać
(`portraitBannerCropOf`), więc pierwsze przeciągnięcie nie przeskakuje.

**Menu figury gasło w chwili otwarcia — `MenuBackdrop` (25.09, trzynasta sesja).** Menu otwiera się
na `pointerdown` prawego przycisku na mapie, a jego lewy górny róg stoi pod kursorem. Od skórki
z 18.09 ten róg jest ścięty (`clip-path` z listy okien w `chrome.css`), więc piksel pod kursorem
należy do tła. Na Windows `contextmenu` przychodzi dopiero po `mouseup` — trafiał w tło, a tło
zamykało menu. Automat (Playwright, Chromium i Firefox) widział to za każdym razem; syntetyczne
`PointerEvent` z pułapki 12.09 omijały problem, bo wysyłały `contextmenu` wprost na `canvas`.
Tło pamięta teraz, czy prawy przycisk wciśnięto **na nim**, i tylko wtedy zamyka menu; zabłąkany
`contextmenu` połyka. Dotyczy obu wersji menu (MG i gracza).

**Pola formularzy bez klasy — papier zamiast gołej kontrolki (25.09, decyzja MG).** Globalny styl pól
obejmował tylko `text` i `password`, więc wyszukiwarki, listy, pola liczbowe i wybór pliku bez własnej
reguły rysowały się jak kontrolki systemu — w motywie dziennym białe na kartce (zgłoszone
z oględzin Firefoksem). `search` dołączył do reguły z paddingiem; `number`, `select` i `textarea`
dostały tło, kolor i ramkę przez `:where(...)`, bez paddingu, żeby nie ruszać rozmiarów pól, które
opierały się na natywnych. Lista postaci pod wpisem Kompendium ma dodatkowo własną regułę
(`.compendium-assign select`).

**Główny ekran: baner portretu, pas filtrów czatu, zwarty nagłówek panelu (25.09, zlecenie MG
poza etapami).** MG chciał większego portretu i filtrów czatu, które nie wiszą „doczepione” przy
belce. Rozstrzygnięcia MG: **portret na całą szerokość karty w kadrze 4:3**, a imię, Rola i PW na
czarnym przejściu u dołu obrazu — to odwraca wybór z 12.09 („portret obok imienia, karta nie
rośnie w dół”), karta rośnie o ~4 rem; chipy SP/RUCH/EMP w jednym rzędzie pod banerem; bez
portretu niski pasek z inicjałem zamiast pustego kadru. **Belka „Czat” zdjęta** (powtarzała
zakładkę), **filtry to czarny pas na całą szerokość** z czterema równymi przełącznikami
(sylwetki game-icons zamiast emoji, bo emoji nie bierze `currentColor`); włączony — biały napis
i czerwona kreska jak zakładka, wyłączony — przygaszony, ale widoczny. Pas ma własny kontener
(`chat-filters`), a nie `.side-panel`: `container-type` na panelu zrobiłby z niego blok
zawierający dla `position: fixed` okienek z paneli. **Obecni w jednym wierszu** z nazwą kampanii;
**zakładki szerokie według nazwy** (`flex: 1 1 auto`) i zawijane w wąskim panelu, rząd MG na
papierze z czarnym kaflem otwartej zakładki. **Pole i „Wyślij” to jedna listwa**; pusty szkic
gasi przycisk do papieru (półprzezroczysta czerwień dawała róż). Belki BROŃ/AKCJE w lewym panelu
mają ścięty róg jak belki karty, a kreska `::after` sprzed czarnego tła zniknęła.

**Koniec tury na dole lewego panelu, także dla MG (16.10, zlecenie MG).** ▶ zniknął z pasa
kolejki: `HudEndTurn` jest ostatnim dzieckiem `.hud-rail` (`margin-top: auto` + `position:
sticky; bottom: 0`) i u MG pokazuje „Tura · <aktywna figura>” z „Następna tura”, u gracza jak
dotąd „Kończę turę”. Przyklejenie liczy się od krawędzi treści panelu (Firefox i Chromium), więc
blok sam staje nad dolną rezerwą na kubek — nie dawaj mu ujemnego marginesu w tę rezerwę.
Zwinięty panel: ▶/✓ na dole paska. Pomocnik E2E `nextTurn` klika „Następna tura” w panelu.
Poniższy wpis z 25.09 w części „MG prowadzi kolejkę ◀ ▶ z pasa” i „góra panelu” jest nieaktualny.

**Pas kolejki inicjatywy i „Kończę turę” (25.09, zlecenie MG poza etapami).** Kolejka wyszła
z czerwonego paska (tam od 01.08) do własnej czarnej belki między paskiem a mapą — **tylko nad
kolumną mapy**, panele boczne zostają pełnej wysokości. Pas pojawia się wyłącznie w trybie
turowym; Pixi mierzy `.map-area` obserwatorem, więc płótno po prostu się skraca. Powody MG:
złoto `--warn` na czerwieni było nieczytelne, a „Kończę turę” miało wagę przypomnienia.
Rozstrzygnięcia MG: paleta ta sama, role barw wolno przestawić; **tło pasa czarne**;
**„Kończę turę” tylko w lewym panelu**, zawsze w turze gracza (także bez zaznaczonej figury;
zastępuje napis „Twoja tura”, baner „Tura tej figury” został u MG); **MG prowadzi kolejkę
◀ ▶ z pasa**, bez przycisku w panelu. Wygląd: aktywny żeton w czerwieni karty z pęknięciami,
większy; ci, którzy już grali w tej rundzie, przygaszeni (`combat-chip--done`, po kolejności
w liście); portrety kwadratowe ze ściętym rogiem jak w panelu; ◀ ▶ ✕ jednym stylem, ✕ na końcu
pasa. Wąski pas (`@container`, poniżej 44 rem) chowa imiona poza aktywnym, a przypomnienie
zwija się do ⚠ wcześniej niż kolejka. Przycisk w panelu blokuje drugie kliknięcie do ruchu
kolejki albo odmowy serwera — inaczej podwójny klik oddawałby też turę drugiej figury gracza.

**`styles.css` pocięty na 19 plików w `styles/` (18.09).** Jeden plik miał 11 530 linii (242 KB)
i każde przeczytanie go w całości kosztowało ~60 k tokenów kontekstu. Podział poszedł **po granicach
sekcji i bez zmiany kolejności** — zbudowany przez Vite arkusz jest bajt w bajt ten sam, bo
`postcss-import` wkleja `@import` w kolejności spisu. Pliki: `01-base` (kroje, mapa, panel),
`02-chat-dice`, `03-entry`, `04-panels`, `05-tokens`, `06-sheet-window`, `07-ai-compendium`,
`08-readiness`, `09-turn`, `10-map-combat`, `11-actions`, `12-hud`, `13-handouts`, `14-windows`,
`15-screamsheet`, `16-creator`, `17-net`, `18-check-calls`, `19-figures-exchange`; nagłówek każdego
mówi, co zawiera. Trzy rzeczy do pilnowania:

- **Szukaj selektora `grep`-em po `styles/`**, a czytaj tylko trafiony plik — to cały sens podziału.
- **Kolejność to kaskada.** Reguła, która musi wygrać z inną, stoi w pliku o wyższym numerze albo
  niżej w tym samym; nie przenoś reguł między plikami „dla porządku”, bo `.small-button--on`
  i `.dialog-backdrop:has(…)` zależą od miejsca (pułapki w `ui` i `karta`).
- **`chrome.css` i `sheet.css` zostają osobno** i ładują się po spisie — nie wpinaj ich do niego.

**Skóra UI — wspólna z kartą postaci (20.09).** `chrome.css` używa palety
`--cp-*` przez aliasy `--bg-*`, `--border*`, `--text*`. Kafle `--paper-tile` są
przezroczystą wersją maski karty; `tools/art/chrome-paper.py` czyta kolory i krycie
z `theme.css`. Po zmianie `--cp-wear`, `--cp-wear-alpha` albo maski uruchom generator.
Skala `--paper-size` jest aliasem `--cp-wear-size`. Bez `soft-light`.

Nowe powierzchnie dopisuj do list w `chrome.css`; czerwone nagłówki okien także
do listy „Belka” w `theme.css`, która zapewnia jasny tekst w obu motywach.

**Od 24.09 każda skóra ma własną maskę wytarć** (`--cp-wear-mask`; dzień:
`paper-wear-day.jpg` z `day_mask` w `sheet-paper.py`), a `chrome-paper.py` czyta ją
z motywu. Nowa duża powierzchnia dostaje z listy w `chrome.css` także przypalony brzeg
(`box-shadow: var(--paper-edge)`, w nocy `none`). Jaśniejsza wklejka na panelu bierze
`--paper-card`, a nie `--cp-paper` wprost, bo w nocy ma zostać kartonem. Siła wytarć
nad kartą to `--cp-wear-print`, osobno od `--cp-wear-alpha` kafli.
Sekcje i zakładki mają czarne belki. Karta/kreator, mapa, Sieć, screamsheet i ekran
wejścia zachowują własne reguły. Ścięte rogi i uchwyty 13 px od brzegu bez zmian.
Szczegóły, źródła i polecenie generatora: `docs/assety-chrom.md`.

---

**Klawisze z wnętrza okna nie sterują mapą, jeśli okno ma `data-owns-keys` (16.09, naprawa 2b).**
Nasłuch klawiatury mapy (`MapArea`, `window`) omijał tylko pola tekstowe, więc fokus na
**przycisku** okna oddawał mapie wszystko: `Tab` robił `preventDefault` i przełączał figury zamiast
przejść do następnego pola, `Delete`/`Backspace` kasowały zaznaczony obiekt sceny, litery zmieniały
narzędzie. Kreator i karta postaci mają odtąd `data-owns-keys` na `<section>`, a strażnik
w `MapArea` sprawdza `closest('[data-owns-keys]')`. Znacznik dotyczy **miejsca fokusu**: klik
w mapę albo w niefokusowalne tło okna oddaje klawisze mapie, więc MG nadal przełącza narzędzia
z otwartą kartą obiektu sceny (pułapka z 24.08 w `ui`). Skutek uboczny przyjęty przez MG: cyfry paska
akcji nie działają, póki fokus stoi na przycisku karty. Nowe okno z przyciskami, po których chodzi
się klawiaturą, dostaje ten sam atrybut; bez niego `Tab` po jego przyciskach nie działa. Okno
potwierdzenia w kreatorze (`CreatorDialog`) trzyma `Tab` w sobie, zaczyna od „Anuluj” i zamyka się
`Esc` z `stopPropagation`, żeby nie odłożyć przy okazji kubka.

**Pełny ekran ma jedno miejsce: `fullscreen.ts` (12.09, zlecenie MG poza etapami).**
Życzenie leży w `settingsStore.fullscreen` (`vtt.view.fullscreen`, prywatne dla przeglądarki), ale
samo pole niczego nie włącza — robi to moduł, bo przeglądarka wpuszcza w pełny ekran wyłącznie
w odpowiedzi na gest. Wejścia są trzy: przełącznik (`setFullscreenPreference`), formularze logowania
i dołączania (`enterPreferredFullscreen()` **przed** `await` — Firefox nie uzna gestu po odpowiedzi
serwera) oraz automat po odświeżeniu strony w `useFullscreen` (korzeń `App`, bo MG ląduje też
w `/gm`). Automat działa **raz na wczytanie strony** i gaśnie po odmowie przeglądarki — kto sam
wyszedł, nie zostaje wciągnięty z powrotem; wylogowanie (`leaveFullscreenOnLogout`) wychodzi
i odnawia automat. W pełnym ekranie Esc idzie pod Keyboard Lock (Chrome, Edge, tylko HTTPS
i localhost), a powtórzenia przytrzymanego Esc tłumi nasłuch w fazie przechwytywania na `window`.
**Nowy nasłuch Esc nie musi o tym wiedzieć**, byle nie dopinał się w przechwytywaniu na `window`
przed `App`. Gołe `requestFullscreen` gdzie indziej zużyje gest i rozjedzie stan automatu.

**Naklejka statusu w interfejsie to maska z jasności — nie `<img>` i nie maska z alfy (12.09).**
Pliki z `data/public/cpred/status-icons/` mają pod białą sylwetką nieprzezroczysty czarny kwadrat:
na mapie potrzebny (biel bez podkładu ginie na jasnym żetonie), w panelu obcy motywowi. `StatusIcon`
podaje adres pliku w `--hud-icon`, jak `HudIcon`, a `.status-icon` przełącza maskę na `luminance`.
Rozmiar ustawia kontekst (`.hud-status .status-icon`, `.context-menu-status .status-icon`,
`.token-group-statuses .status-icon`) — nowe miejsce ze statusem poza mapą dopisuje tylko własny
rozmiar.

**Ekran wejścia stoi na plakacie i kotwiczy się do obrazu, nie do okna (11.09).**
`.auth-screen` (logowanie MG, dołączanie gracza, ekran startowy) ma tłem
`public/art/login-poster.webp`. Plakat ma pośrodku **narysowaną czerwoną ramkę celownika** i to
ona jest ramką formularza — dlatego formularz **nie ma własnego tła ani obwódki**, tylko napisy
wprost na papierze. Wolno tak wyłącznie dlatego, że jest kotwica: `translate` podnosi formularz
o 11,16% wysokości plakatu, bo środek tej ramki leży na 38,8% wysokości pliku, a nie na 50%.
Wyliczenie odtwarza geometrię `background-size: cover`, więc trzyma się przy każdym kształcie
okna — sprawdzone na 1907 × 1024, 430 × 880 i 1500 × 460.

Trzy rzeczy, o które trzeba tu zahaczyć:

- **Podmiana pliku tapety wymaga przemierzenia ułamków.** Współrzędne ramki, barwy i kontrasty
  siedzą w `docs/assety-logowanie.md`; nowy obraz to nowe liczby w `styles.css` i `theme.css`.
- **Zdjęcie kotwicy wymaga oddania formularzowi tła.** To kotwica gwarantuje, że pod napisami
  jest równy kremowy papier. Bez niej napisy wylądują na sylwetce punka albo na neonach.
- **Wyliczenie siedzi w miejscu, nie we własnej zmiennej CSS** — `theme.test.ts` wymaga, żeby
  każdy `var(--…)` w `styles.css` był zdefiniowany w motywie, a to geometria kadru, nie kolor.

Kolory idą w `--login-*` i **nie mają pary dziennej**: plakat jest fikcją, nie chromem aplikacji,
tak samo jak mapa, Sieć i screamsheet.

**Okno otwierane znad karty postaci potrzebuje `z-index: 400` (06.09, etap 40).**
`.sheet-window` ma 300, a `.dialog-backdrop` — 50. Okno prośby i okno wezwania dopisały się do
listy `:has()` obok `.roll-dialog`, bo obydwa otwiera się przy rozłożonym arkuszu: prośbę
Alt+klikiem w wiersz, wezwanie przyciskiem „Ustaw…" na karcie czatu. Bez tego okno **powstaje,
ale nie widać niczego** — ekran przygasa scrimem, a treść zostaje pod arkuszem.

**Pływające okno bierze się z `useWindowPlacement`, nie z własnego `dragRef`.** Nowe okno
dostaje hook (`window-placement.ts`) plus `<WindowResizeGrip />` w rogu — i tyle. Uchwyt siedzi
**13 px od krawędzi**, bo róg okna jest wycięty (`clip-path` karty z 27a, zaokrąglenie
pozostałych okien) i uchwyt dosunięty do rogu przepuszcza kliknięcie na mapę pod spodem.

**Ikonowy przycisk potrzebuje `title` i `aria-label`, ale tylko wtedy, gdy jego treścią jest
znak.** Ikony SVG (`MapIcons`, `UiIcons`) są `aria-hidden`, więc tam `title` wystarcza za nazwę
dostępną. Pilnuje tego `a11y.test.ts`.

**Kolor dokłada się tylko w `theme.css` — i pilnuje tego test.** `packages/client/src/theme.test.ts`
(pierwszy test w tym pakiecie) przewraca się, gdy w `styles.css` albo `sheet.css` pojawi się
literał koloru, gdy ktoś sięgnie po token, którego nie ma, gdy token zostanie bez odbiorcy albo
gdy tokenowi chromu zabraknie pary dziennej. Wszystkie cztery ścieżki sprawdzone celowym
psuciem plików, nie samym „przechodzi".

**Nowy element w górnym pasku ma nie kurczyć się w nieskończoność.** `.top-bar` to trzy grupy:
tytuł, `.combat-bar` i `.top-bar-right`. Miejsce oddają **tylko** te, które mogą (tytuł
i nazwa kampanii — wielokropkiem); przyciski i stan połączenia są `flex: none`, a kolejka
inicjatywy ma `min-width: min-content`, żeby nie zwinąć się do zera i nie wypuścić swoich
przycisków na sąsiadów (tak powstało nachodzenie przy ~900 px). Dokładając coś do prawej grupy,
sprawdź pasek przy ~900 px — poniżej 1000 px tytuł aplikacji znika i to jest cały zapas.

**Czynność, której nic nie cofa, pyta przez `confirmDestructive`** (`packages/client/src/confirm.ts`),
nie przez gołe `window.confirm`. Na kampanii oznaczonej jako poligon zdanie zostaje krótkie;
przy stole, przy którym ktoś naprawdę gra, dochodzi **nazwa kampanii** — bo pomyłka, którą to
ma łapać, to kliknięcie w dobrą rzecz w złej kampanii. Dotyczy kasowania postaci, sceny i bota.
**To nie jest cofnięcie decyzji z 23.08 („kasowanie nie pyta — cofa się `Ctrl+Z`")**: tamta
dotyczy obiektów sceny, które wracają z bufora cofania; te trzy nie wchodzą do żadnego bufora.

**Zdanie „czego tu brakuje" należy do paska, nie do pustego paska.** `HudContext.sheetNotMine`
mówi „ta figura ma kartę, ale nie twoją" i renderuje się **niezależnie** od `slots.length`:
Akcje z katalogu (Ustabilizowanie, Bieg) nie potrzebują karty, więc pasek gracza nigdy nie jest
pusty i wygląda po prostu jak figura bez broni. Pierwsza wersja tej poprawki wisiała pod
`slots.length === 0` i **nie pokazywała się nigdy** — wyszło dopiero w przeglądarce.

## kosci — Kości, Testy i wezwania

- **Ustawienie MG, które nie zdradza wyniku, rejestruje się przez `onDial` (`socket/receive/wire.ts`), a nie `onPresented` (16.12, zaległość `t84`)** — rzut wstrzymuje kolejkę na 5–7 s, a dorzut (10 albo 1) na 9–13 s, więc poziom sklepu dochodził do gracza po kościach. `onDial` nakłada zmianę od razu, gdy kolejka stoi (`rollPresentation.waiting`), i **drugi raz na swoim miejscu w kolejce**: tam zużywa `seq`, a czekający `state:sync` ze starą wartością nie ma ostatniego słowa. Funkcja `apply` musi więc znieść dwa wywołania. Idą tędy: poziom sklepu i wyjątek wpisu, dźwignia zakupów, wpisy Kompendium, kadr i pula portretu. Karta postaci, figura, walka, zegar — dalej `onPresented`.
- **Kości: limit 10 s liczy się na falę, schowana karta nie czeka, pudełko wczytuje się z góry (16.12)** — `dice3d.ts`: `rearmLimit` przed `dice.roll` i `dice.add` (dwie fale dorzutu trwały w Firefoksie do 10,7 s, wspólny limit ucinał drugą kość); `pump` pomija rzut przy `document.hidden`, a `visibilitychange` przerywa ten w locie — karta wychodzi od razu; `warmDice` woła `DiceCup` w wolnej chwili po wejściu do stołu (pierwszy rzut w Firefoksie ruszał po 2,4 s, teraz po 0,2 s).
- **Rzut z własnym zdarzeniem gniazda czeka na kubek jako `PendingDirect` (`rollStore.direct`, 14.11 Sieć, 16.12 targ i leki — decyzja MG)** — wołający zostawia `fire(gest, Szczęście)`, kubek nie zna protokołu; `modifierTotal` dopisuje sumę ze Szczęściem do napisu. Ładują go `net-cup.ts` oraz `own-check-cup.ts` (`loadHaggleCup`, `loadPharmaCup`), a sumę i wiersze karty liczą `cpredHaggleCheck` / `cpredPharmaCraftCheck` (`rolls.ts`) — ten sam rachunek u serwera. Serwer: `luckOf` → `requireLuck` **po wszystkich odmowach, przed kosztem** → `spendCharacterLuck` przed kośćmi → `luckRows` (`realtime/roll-luck.ts`). Handler, który potem zapisuje kartę z odczytanego wcześniej `data`, musi odjąć te punkty i tam, inaczej zapis je odda.
- **Ładunek kubka, który traci przedmiot poza kubkiem, zdejmuje strażnik przy `main.tsx` — wzór `initiative-cup.ts` (27.11, zaległość z E2E „Reklamacji”)** — rzut inicjatywy ładowany sam przez `CombatBar` zostawał po ręcznym wpisie MG i wygrywał w `mode` (`DiceCup.tsx`) z każdym wezwaniem. `installInitiativeCupWatch` słucha `useCombatStore` i `useRollStore` i czyści wyłącznie pole `initiative`, gdy `initiativeCupStale`. Nowy ładunek kubka, który może się zdezaktualizować przez cudzą zmianę (wpis MG, koniec walki, zdjęta figura), dostaje taki strażnik — nie efekt w komponencie, który znika razem z walką.
- **Wezwanie do Wyścigu żyje u gracza tylko na kubku — `isChaseRaceCall` (`cup-calls.ts`, 21.11, zlecenie MG)** — wezwanie z `chaseRace` w `entry.system`: chwyt kubka od razu potrząsa (bez `openCallDialog`), rzut buduje `raceCallRequest` (Umiejętność z wezwania, modyfikator MG, Szczęście z menu kubka — `luckSheetOf` zwraca kartę z wezwania), etykieta „Wyścig: …” (PT tylko u słabego kierowcy). Kubek woła próbką `turn` (głos jak początek tury) zamiast `cup-ready` — trzeci argument `useCupNotification`. `ChatPanel` nie rysuje karty takiego wezwania u gracza (MG ją widzi — „Rzuć za…”); stan Wyścigu niesie karta `chaserace`. Zwykłe wezwania do Testu bez zmian: okno rzutu i karta w czacie.
- **Wezwanie Wyścigu niesie `CpredRollRequest.chaseRace` po białej liście (20.11, etap 72c)** — wystawia je wyłącznie `startChaseRace` (`createCheckCall({ chaseRace })`), a `performCharacterRoll` czyta adres z `call.entry.system`: werdykt rzutu to „Wyścig” (bez PT) albo „Panuje nad autem” / „Utrata kontroli” (PT 10 słabego kierowcy), a po karcie `settleChaseRaceRoll`. Karta wezwania (`CheckCall.tsx`, `checkCallVerdict`) mówi tym samym słowem. MG zamyka wezwanie bez kubka (`resolved` z id karty Wyścigu przy „Rzuć za…”, `cancelled` przy „Pomiń”) — `closeRowCall`.
- **Szczęście deklaruje się w menu kubka (prawy przycisk, do 10.11 licznik nad kubkiem), a pula ubywa w JEDNYM miejscu — `spendCharacterLuck` (22.10, decyzja MG)** — `character-rolls.ts`; wołają je Test z karty, Unik i Odskok (`attack:evade`), poprawka naboju (`attack:smart`), obie strony Pochwycenia i Konfrontacji. Czyta kartę świeżo z bazy, więc dwa rzuty naraz nie wydadzą tych samych punktów. Które rzuty przyjmują Szczęście, mówi `cpredRollTakesLuck` (`rolls.ts`: nie obrażenia, Rzut na Śmierć i Rzetelność); kubek pyta `luckSheetOf` (`DiceCup.tsx`) i trzyma liczbę w `rollStore.cupLuck` (zerowanej każdym ładunkiem; okno rzutu wnosi tam swój wybór). Inicjatywa jest bez Szczęścia (decyzja MG). Pulę odnawia `refreshLuckForSession` przy `startSession`, z wierszem na czacie; gracz ręką tylko ją uszczupla (`character:update` odmawia podniesienia), ↻ na karcie jest tylko u MG. Nowy rzut-Test z kubka podaje `luckSpent` w payloadzie i woła `spendCharacterLuck` po planie, przed kośćmi.
- **Test Umiejętności i Cechy gracza pada wyłącznie na wezwanie MG (19.10, decyzja MG)** — `requireGmFramedCheck` w `performScopedRoll` (`character-rolls.ts`): `character:roll` gracza z `kind` `skill`/`stat` bez `callMessageId` dostaje `CHECK_NEEDS_GM_DV`. Klik gracza w wiersz własnej karty (także z Shiftem) otwiera prośbę o Test, okno rzutu nie ma już „Poproś MG”. MG i boty (konto MG) rzucają swobodnie. Nowa droga, którą gracz rzuca Test, idzie przez wezwanie (`createCheckCall`), nie obok niego.
- **Potwierdzenie przez `emitSceneAck` / `onPresented` czeka, aż stół dokręci kości (10.10, #72)** — tak ma być dla wszystkiego, co mogłoby zdradzić wynik przed animacją. Zapis, który wyniku nie niesie i dotyczy tylko MG (tabele losowe: `emitTableAck`, rozgłoszenia `table:upsert`/`table:delete` przez `socket.on`), idzie z pominięciem kolejki — inaczej formularz stoi otwarty kilka sekund po jawnym losowaniu. Losowanie z tabeli (`table:roll`, `table:show`) zostaje w kolejce.
- **Wezwanie wystawione przez serwer niesie adres skutku po białej liście (09.10, 46b1)** — `createCheckCall({ containerTokenId, calledByName })`: pole dopisuje się **po** `requireCallableRequest`, a rzut czyta je z `call.entry.system`, nigdy z żądania. Tak samo każdy przyszły „Test, który coś otwiera”.
- **Notacja kości na ekranie to „k” — `displayDiceNotation` (03.10, #65)** — `shared/src/dice.ts`; karty czatu (`ChatPanel`), etykiety kubka (`DiceCup`), okno rzutu, tabele losowe. Parser i kości 3D dalej mówią „d”; nowe miejsce, które pokazuje `roll.notation` albo formułę, przepuszcza ją przez tę funkcję. Wpis rozbicia z `lookup: true` (Cecha z tabeli Roli w kreatorze) rysuje się „SW: rzut 8 → 6”, nie „+6”.
- **Modyfikator inicjatywy z karty to `cpredSheetInitiative` (03.10, #61)** — `shared/systems/cpred/initiative.ts`: REF z efektami i karą pancerza + Błyskawiczna reakcja (remis tylko REF). Czyta go `readSheetInitiative` (serwer, `combat:roll`) i kubek gracza (`CombatBar` → `initiativeModifierOf`); figura bez karty rzuca gołe 1k10.
- **Klon geometrii z wymuszonej ścianki zwalnia `installGeometryRelease` (02.10, #51)** — `dice3d.ts` owija na instancji kubka `swapDiceFace` (zwalnia klon wyparty drugą podmianą tej samej kości) i `clearDice` (zwalnia klony kości zdejmowanych ze stołu); geometrie `DiceFactory.geometries` są wspólne dla typu kości i zostają. Nowa łatka biblioteki, która podmienia kości `geometry` albo `material`, zwalnia to, co wypiera. Strażnik: `dice3d.test.ts` › „#51”, próg w `t7c-pamiec` (`ROLL_LEAK_GEOMETRIES`).
- **Rzut, który czekał w kolejce prezentacji > 3 s, wychodzi kartą bez animacji (02.10, #48)** — `CATCH_UP_LAG_MS` w `socket/receive/chat.ts`, opóźnienie mierzy `rollPresentation.lagMs()` (czas od przyjścia z gniazda do obsługi). Pauza 2,5 s przed kartą urywa się, gdy za rzutem czeka następny (`untilRollWaiting`); rzut znakuje trzeci argument `onPresented`. Reszta ruchu dalej czeka za kośćmi (umowa z 22.09 bez zmian), ale stół jest najwyżej kilka sekund za serwerem.
- **Skrypt kości E2E — `VTT_DICE_SCRIPT` czyta WYŁĄCZNIE `createMixedRng` (26.09, T1 testów)** — `realtime/dice-script.ts`: plik z kolejką ścianek, każda kość serwera zdejmuje pierwszą; pusta kolejka = zwykłe losowanie. `NODE_ENV=production` wyłącza go bez wyjątku. Nowe losowanie na serwerze idzie przez `createMixedRng`, inaczej scenariusz E2E go nie wymusi.
- **Wynik czeka na animację we wszystkich widokach (22.09)** — `rollPresentation` (`roll-presentation.ts`; `socket/receive/wire.ts`, `socket/connection.ts`, `socket/creation.ts`) zachowuje kolejność komunikatów, odpowiedzi kreatora i odczytów stanu. Nowy odbiornik widoku rejestruj przez `onPresented`, a odpowiedź z wynikiem przez `rollPresentation.deliver`. `playRollAnimation` kończy obie fale; timeout najpierw zatrzymuje i usuwa kości. Chwyt kubka nie przerywa prawdziwego rzutu.
- **Kara za rany w rozbiciu rzutu składa się w JEDNYM miejscu — `cpredWoundPenaltyRows(cpredSheetWoundCondition(sheet))`** (`rolls.ts`); woła ją `finishCheck` i atak, a rachunki ręczne (kubek Ustabilizowania i Leczenia, targowanie, napis na karcie) biorą `cpredSheetWoundCheckPenalty`. Zawieszenie (Stym, Edytor bólu) to **własny wiersz obok kary**, nie brak kary; `woundCheckPenalty(woundState(hp, stats))` na karcie to regres z 38a.
- **Wezwanie do Testu powstaje w JEDNYM miejscu — `createCheckCall`** (`realtime/checks.ts`); wołają je `check:call` i zgoda na prośbę z 40, a ramę MG (próg, modyfikator, widoczność) czyta wspólne `parseCheckFrame`. Druga kopia rozjedzie się przy pierwszej zmianie wezwania.
- **Prośba o Test nie zna progu ani widoczności** — `CheckRequestPayload` to `CheckCallPayload` bez tego, co należy do MG. Przy zgodzie Umiejętność idzie z **zapisanej prośby**; podmienić ją da się wyłącznie przez „Ustaw…”, czyli `check:call` z `requestMessageId`.
- **Prawo do prośby czytaj z bazy, nie z karty czatu** — `askedById` służy do rysowania; `check:request` sprawdza `character.ownerId`, a `check:request-cancel` — `authorId` zapisanej wiadomości. Postaci, której już nie ma, odpowiada **odmowa ze śladem na karcie**, nie cisza.
- **Kubek nie woła na prośbę, i rozstrzyga to RODZAJ wiersza** — `openCheckCallFor` pomija `kind !== 'check'` wprost; przy prośbie progu jeszcze nie ma. Strażnik źródłowy: `check-request-cup.test.ts`.
- **Prośba o Test zamyka okno rzutu — naraz stoi jedno okno** — `askForCheck` gasi `rollStore` przed otwarciem prośby, w jednym miejscu dla obu wejść. Strażnik: `check-request-dialogs.test.ts`.
- **Losowanie z tabeli nie dotyka `rollStore`** — „Losuj” i `/tab` idą przez `table:roll`/`chat:send`, jak `/r` od etapu 03; kubek ma jeden slot i każdy `load…Cup` czyści resztę. Pilnuje tego strażnik źródłowy `tables-cup.test.ts`.
- **Rzut z tabeli idzie z `checkRule: false` i `plain: true`** (`rollRandomTable`) — `1d10` jest formułą Testu, więc bez tego dziesiątka eksploduje dorzutem i tabela dziesięciowierszowa daje 11. `plain` gasi malowanie skrajnych oczek na karcie.
- **Zakresy i graf podrzutów sprawdza się przy ZAPISIE, na całej kampanii** (`randomTableCoverageIssues`, `randomTableNestingIssue`) — ta sama funkcja w formularzu i w handlerze; limit trzech poziomów łamie też tabela, której nikt w tej chwili nie edytuje.
- **Rzut przeciwstawny z fikcją po drugiej stronie** bierze od MG **jedną liczbę** (`opponentBonus`) i sam losuje jej 1k10 obok kości gracza; remis wygrywa druga strona.
- **Rzut, który nie jest Testem** (Rzut na Śmierć, Test Rzetelności), omija `finishCheck`: bez Cechy, Umiejętności, kary za rany i eksplozji, `checkRule: false`. Wszystko, co Testem **jest**, przez `finishCheck` przechodzi — także Efekt Charyzmy z samą rangą w rozbiciu.
- **Podgląd rzutu** bierze z karty to, co z niej widać (kary z ran przez `cpredInjuryModifiers`); serwerowi zostaje to, co wie tylko świat (Zwarcie).
- **Rzut na wezwanie MG** — `payloadFromCall` podmienia **cały** payload na zapisaną kartę wezwania (postać, Umiejętność, modyfikator MG, widoczność); z żądania klienta zostaje Szczęście i gest. Wezwanie zamyka `resolveAnsweredCall` + `emitCheckCallUpdate`, werdykt liczy `cpredCheckOutcome` (remis nie zdaje).
- **Kubek wołający wezwaniem** — `openCheckCallFor` czyta feed czatu (nie drugi magazyn stanu), a widzi je **tylko właściciel karty**; chwyt kubka otwiera okno rzutu, nie potrząsanie.

---

**Szczęście na kubku i odnowienie przy starcie sesji (22.10.2026, zlecenie MG).**
Przegląd mechaniki Szczęścia: silnik liczył je poprawnie (+1 za punkt, deklaracja przed rzutem,
pula spada także przy porażce, nie dla obrażeń, Rzutu na Śmierć i Testu Rzetelności), ale klient
pozwalał je wydać tylko w Testach z okna rzutu. Atak miał `luckSpent` w silniku i na serwerze, a
klient go nie wysyłał; Unik i obrona przed Pochwyceniem i Konfrontacją nie miały pola w protokole;
próba Pochwycenia i Konfrontacji doliczała punkty do wyniku, **nie zdejmując ich z puli**. Decyzje
MG: jeden licznik „Szczęście +N z M” nad kubkiem dla każdego rzutu, który je przyjmuje (osobny
element obok `.dice-cup`, bo chwyt kubka potrząsa); Inicjatywa bez Szczęścia; gracz pulę ręką
tylko zmniejsza; pula odnawia się sama na starcie sesji. Unik z figury prowadzonej żetonem (bez
`characterId`) puli nie ma — prośba z punktami odbija się od planera (`NOT_ENOUGH_LUCK`). Karta
ataku po Uniku, Odskoku i poprawce dopisuje „(Szczęście N)” przy wyniku (`luckNote`), obrona
w Pochwyceniu tak samo, Konfrontacja ma je w rozbiciu. Testy: `rolls.test.ts` ›
`cpredRollTakesLuck`, `character-rolls.test.ts` › „lets a player lower the Luck pool”,
`attacks.test.ts` › „lets the defender contest a hit”, `grapple.test.ts` › „answers a
Pochwycenie”, `sessions.test.ts` › „start sesji odnawia pule Szczęścia”.

---

**Test gracza tylko na wezwanie MG z progiem (19.10.2026, zlecenie MG).**
Do 19.10 gracz mógł rzucić Test z karty sam (okno rzutu „bez progu”, Shift + klik), a prośba
o Test (etap 40) była opcją pod Alt. MG chce, żeby gracz czekał, aż ustali Poziom Trudności,
i żeby nie dało się tego ominąć. Serwer odmawia `character:roll` gracza z `kind` `skill` albo
`stat` bez wezwania (`CHECK_NEEDS_GM_DV`, sprawdzane **po** prawie do karty, więc cudza karta
dalej odpowiada `CHARACTER_NOT_FOUND`). Wezwanie zawsze niesie PT albo drugą stronę rzutu
przeciwstawnego (`parseCheckFrame`), więc rzut na wezwanie jest rzutem z progiem MG. Poza
regułą: obrażenia, Rzut na Śmierć, Ustabilizowanie, Leczenie, Efekt Charyzmy, Test Rzetelności
(próg z zasad albo nie Test) oraz MG i boty — decyzja MG: boty bez zmian, bez przełącznika
w ustawieniach. Klient: klik gracza w wiersz Cechy/Umiejętności własnej karty = `askForCheck`,
Shift go nie omija. Testy: `character-rolls.test.ts` › „refuses a player Check without the GM’s
call”, `check-request-dialogs.test.ts`, `shortcuts.test.ts`; E2E t4a 4.3 i t6b.

**Dogonienie rzutów: najwyżej kilka sekund za serwerem (02.10, poprawka #48 z T7b, decyzja MG).**
Klient odtwarza rzuty po jednym (lot ~3,5 s + 2,5 s pauzy przed kartą), a od 22.09 cały ruch
gniazda czeka za nimi. Pięć osób rzucających co kilka sekund wyprzedzało animacje: w T7b stół
zgadzał się z bazą po 14–19 min, mowa innego gracza dochodziła z medianą ~6 min. MG wybrał
„dogonienie” (nie rzuty naraz ani przyspieszanie) i zostawił czekanie reszty ruchu za kośćmi.
Dwie reguły w obsłudze `chat:message`: (1) rzut obsługiwany po ponad `CATCH_UP_LAG_MS` = 3 s od
przyjścia nie dostaje animacji — karta od razu, efekty mapy od razu; (2) pauza po wylądowaniu
kości to wyścig `CARD_REVEAL_DELAY_MS` z `rollPresentation.untilRollWaiting()`. Przy zwykłym tempie
nic się nie zmienia; przy rzucie inicjatywy kubkiem naraz animuje się pierwszy rzut (czasem dwa),
reszta wychodzi kartami. Testy: `socket-roll-presentation.test.ts` › „#48”, E2E `t7b-obciazenie`
(zgodność stołu po końcu obciążenia < 60 s).

**Skrypt kości E2E tylko przez `createMixedRng` i nigdy w produkcji (26.09.2026, T1 testów bety).**
Zgoda MG z 26.09 (`testy.md` 4.2). `VTT_DICE_SCRIPT` wskazuje plik z liczbami (spacje, przecinki,
nowe wiersze, `#` komentarz); `takeScriptedDie` zdejmuje pierwszą przy każdej kości i zapisuje
resztę, więc test dopisuje kolejkę do pliku przy żywym serwerze (`scriptDice` w `packages/e2e`).
Kolejność to kolejność losowania: dopisek Krytyka po 10 na k10 jest następną kością. Ścianka
większa od liczby ścian wysadza rzut — cichy powrót do losowania dałby test przechodzący przez
inną gałąź. Start serwera loguje ostrzeżenie w obu przypadkach („dice are forced from …” albo
„ignored in production”). Testy: `dice-script.test.ts`; losowanie z pominięciem `createMixedRng`
byłoby jedynym miejscem, którego scenariusz nie wymusi.

**Kara za rany składa się w JEDNYM miejscu: `cpredWoundPenaltyRows` (12.09).**
Do 12.09 wiersz „Poważnie ranny −2" dopisywały osobno `finishCheck` i `planCpredAttack`, a trzy
miejsca liczyły karę ręcznie — `haggle.ts`, podgląd kubka Ustabilizowania i Leczenia w `rollStore.ts`
i napis na karcie — **i każde z BC i SW**, choć umowa 38a mówi o maksimum karty. Statysta
z wydrukowanymi PW dostawał więc −2 w ataku i zero w Teście. Od teraz stan i to, co karę zawiesza,
podróżują razem (`CpredWoundCondition` z `cpredSheetWoundCondition`), wiersze składa
`cpredWoundPenaltyRows`, a liczbę dla rachunku ręcznego — `cpredSheetWoundCheckPenalty`. **Nowe
źródło zawieszenia dopisuje się w `cpredWoundSuspensionSource` (`woundsuspension.ts`) i nigdzie
indziej.** Zawieszana jest wyłącznie kara Poważnie Rannego; stan (PT Ustabilizowania, naklejka,
próg) zostaje, a −4 Śmiertelnie Rannego nie schodzi.

**Wezwanie do Testu powstaje w JEDNYM miejscu: `createCheckCall` (06.09, etap 40).**
Do etapu 40 całe wystawianie wezwania siedziało w ciele handlera `check:call` — walidacja postaci,
`planCpredRoll`, `rollLabel`, `cpredDifficultyRungAt`, wstawienie wiadomości i dostarczenie jej
wzorem szeptu. Zgoda na prośbę gracza kończy się **dokładnie takim samym wezwaniem**, więc funkcja
wyszła z handlera i ma dziś dwóch wołających (`check:call` i `check:request-resolve`), a handler
czyta wyłącznie payload. Druga kopia tej logiki rozjechałaby się z oryginałem w pierwszym etapie,
który dołoży wezwaniu cokolwiek nowego — dokładnie tak, jak rzut na wezwanie świadomie jedzie
istniejącym `character:roll`, zamiast mieć własne zdarzenie. **Ramę MG** (próg albo przeciwnik,
modyfikator, widoczność) czyta z payloadu jedna funkcja `parseCheckFrame`, też wspólna dla obu
dróg — inaczej widełki PT rozeszłyby się przy pierwszej zmianie drabinki.

**Prośba o Test nie zna ani progu, ani widoczności (06.09, etap 40).**
`CheckRequestPayload` jest lustrem `CheckCallPayload` **pomniejszonym o wszystko, co należy do
MG**: zostaje karta, czym rzucić i zdanie „po co". Gracz, który mógłby nazwać PT, ustalałby
trudność wymyślonego przez MG wydarzenia — to ta sama umowa, którą wezwanie trzyma od 32, tylko
z drugiej strony stołu. Przy zgodzie serwer bierze Umiejętność **z zapisanej prośby**, nie
z żądania MG; jedyną drogą do jej podmiany jest pełne okno wezwania („Ustaw…"), które idzie przez
`check:call` i zamyka prośbę polem `requestMessageId` w tym samym żądaniu.

**Prawo do prośby czytaj z bazy, nie z karty czatu (06.09, etap 40).**
`askedById` w `CheckRequestEntry` służy do **rysowania**, a nie do wpuszczania: `check:request`
sprawdza `character.ownerId === user.id` w bazie, a `check:request-cancel` porównuje `authorId`
zapisanej wiadomości. Między prośbą a kliknięciem MG może minąć scena — karta zmienia właściciela
albo znika — więc `characterId` z karty służy do **znalezienia** postaci, a nie do
uwierzytelnienia (ten sam wzorzec, co `bot:proposal` z 20a). Postać, której już nie ma, zamyka
prośbę **odmową ze śladem na karcie**, a nie cichą bezczynnością.

**Kubek nie woła na prośbę, i rozstrzyga to RODZAJ wiersza (06.09, etap 40).**
`openCheckCallFor` (`stores/chatStore.ts`) pomija `kind !== 'check'` **wprost**, a nie przez to,
że prośba akurat nosi payload w innym polu. Kubek zapalony nad prośbą dałby graczowi rzut przed
zgodą, czyli dokładnie to, czego ten etap miał się pozbyć — a przy prośbie progu jeszcze **nie
ma**. Pilnuje tego strażnik źródłowy `check-request-cup.test.ts`, wzorem `tables-cup.test.ts`
z etapu 34.

**Tabela losowa nie dotyka kubka — i to jest cały etap 34.** `rollStore.ts` trzyma siedem pól
(`pending`, `initiative`, `attack`, `evasion`, `grapple`, `facedown`, `creation`), a każdy
`load…Cup` rozsypuje przed sobą `EMPTY_CUP`, czyli **czyści wszystkie pozostałe**. Gdyby „Losuj"
ładowało kubek, MG straciłby wzięty do ręki rzut Percepcji NPC-a w chwili kliknięcia, a graczowi
zdmuchnęłoby czekające wezwanie do Testu z 32. Dlatego losowanie jest **rzutem serwera**:
`table:roll` z panelu i `/tab <nazwa>` przez `chat:send` — dokładnie tą samą drogą, którą od
etapu 03 chodzi `/r 1d10` wysłane Enterem (bez gestu, `rollFormula` bierze zwykły RNG serwera,
żaden slot nie jest zajęty). W drabince `CupMode` tryb `randtable` stoi na **tym samym szczeblu,
co `roll`** — na samym dole, pod wezwaniem — więc nic nie traci pierwszeństwa. Reguła jest
niewidoczna w kodzie (łamie ją dopiero **dopisanie** wywołania, którego dziś nie ma), dlatego
pilnuje jej strażnik źródłowy `tables-cup.test.ts`: żaden plik tabel u klienta nie ma prawa
wspomnieć o `rollStore`.

**Rzut z tabeli idzie z `checkRule: false` i `plain: true`, i pada to w jednym miejscu.**
`rollFormula` **wnioskuje** regułę Testu z formuły (`isCheckFormula`), a `1d10` jest formułą
Testu w rozumieniu etapu 06 — bez jawnego wyłączenia dziesiątka rozsadza rzut dorzutem i tabela
dziesięciowierszowa wypluwa jedenastki. `plain: true` jest drugą połową tej samej prawdy: karta
czatu ma **nie malować** skrajnych oczek, bo dziesiątka znaczy „wiersz dziesiąty", a nie krytyk
(ta sama umowa, co rzuty kreatora z 27d). Oba ustawienia siedzą w `rollRandomTable`
(`shared/src/tables.ts`) i nowa droga do losowania ma iść przez tę funkcję, a nie obok niej.

**Zakresy i graf podrzutów sprawdza się przy ZAPISIE, na całej kampanii.** Pokrycie liczy
`randomTableCoverageIssues` — **ta sama funkcja** w formularzu (podpowiedź po każdym znaku)
i w handlerze (odmowa), więc oba mówią to samo zdanie; klient nie zgaduje, co się uda. Graf
podrzutów sprawdza `randomTableNestingIssue` na **wszystkich** tabelach kampanii z tą jedną
podmienioną, bo dopisanie podrzutu w „broni" potrafi przekroczyć limit „łupu", którego nikt
w tej chwili nie edytuje — i odmowa musi paść tam, gdzie ktoś naprawdę klika zapis. Limit to
`RANDOM_TABLE_NESTING_MAX` = 3; czwarty poziom zamieniłby jedno kliknięcie w cztery karty naraz.
Losowanie ma **drugi** bezpiecznik w `rollRandomTable` (zbiór odwiedzonych plus licznik kroków),
bo baza może nieść graf sprzed tej reguły — import wchodzi do niej z boku.

**Rzut przeciwstawny z fikcją po drugiej stronie** bierze **jedną liczbę od MG**, a kość rzuca
sam: `character:haggle` dostaje `opponentBonus` (CHA + Handel + Znajomości drugiej strony)
i losuje jej 1k10 obok kości Fixera. Sprzedawca nie ma karty, więc pytanie o trzy składniki
osobno byłoby pytaniem trzy razy o jedno. Remis wygrywa druga strona — jak w każdym rzucie
przeciwstawnym w tym projekcie.

**Rzut, który nie jest Testem**, planuje się z pominięciem `finishCheck`: bez Cechy, bez
Umiejętności, bez kary za rany, bez eksplodującej dziesiątki i z `checkRule: false`. Tak jedzie
Rzut na Śmierć i tak jedzie Test Rzetelności z 30d (`plan.reliability` niesie szansę, pod którą
ma się zmieścić goła kość). Wszystko, co **jest** Testem, przechodzi przez `finishCheck` — także
Efekt Charyzmy, który ma w rozbiciu **samą rangę** zamiast pary Cecha + Umiejętność.

**Podgląd rzutu bierze tę część kontekstu, którą widać na karcie.** `RollDialog` woła
`planCpredRoll` z `modifiers: cpredInjuryModifiers(...)`, bo płaskie kary z ran są policzalne
z samej karty — bez tego okno obiecywało sumę, którą serwer po cichu obniżał (znalezione
w przeglądarce 30.08 przy ranie za −1). Serwerowi zostaje to, czego karta nie wie: Zwarcie jest
faktem o scenie, nie o postaci.

**Wezwanie do Testu jest jedynym źródłem prawdy o tym, co zaraz padnie (etap 32).** Rzut
odpowiadający na wezwanie jedzie zwykłym `character:roll` z jednym dodatkowym polem
(`callMessageId`), a `payloadFromCall` w `character-rolls.ts` **podmienia cały payload** na to,
co stoi w zapisanej karcie wezwania: kartę postaci, Umiejętność albo Cechę, modyfikator MG
i widoczność wyniku. Z żądania klienta zostają dokładnie dwie rzeczy — **zadeklarowane Szczęście
i gest kubka**. To ta sama umowa, którą od etapu 16 mają obrażenia po ataku („notacja i mnożnik
z zapisanej wiadomości, nigdy z żądania"), i z tego samego powodu: klient nazywający własne PT
ustalałby trudność wydarzenia, które wymyślił MG.

Podmiana stoi **na początku** `performCharacterRoll` świadomie: od tej linii w dół działa
wszystko, co ta funkcja umie od etapu 08 (kary z ran, Zwarcie, wydanie Szczęścia, skórka kości,
wstrzymanie karty do końca animacji 3D). Osobne zdarzenie musiałoby to powtórzyć i rozjechałoby
się z oryginałem przy pierwszej zmianie w rzutach.

Trzy szczegóły, które łatwo przeoczyć:

- **Wezwanie zamyka się dokładnie raz.** `resolveAnsweredCall` sprawdza `isCheckCallOpen`
  i uprawnienie (`mayAnswerCheckCall`: właściciel karty albo MG), a po rzucie `emitCheckCallUpdate`
  dopisuje `resolved` i rozsyła kartę przez `chat:update` — nie drugą wiadomość.
- **Samo wezwanie jedzie wzorem szeptu** (MG + wezwany), niezależnie od wybranej widoczności:
  to prośba do jednej osoby. Widoczność dotyczy **karty rzutu**. Wezwanie z widocznością
  „MG + wezwany", na które rzucił MG w zastępstwie, dostaje `recipientId = ownerId` — bez tego
  wypadłoby graczowi z historii po przeładowaniu (`visibleTo` przepuszcza po adresacie).
- **Werdykt liczy CP RED, nie rdzeń.** `cpredCheckOutcome` obsługuje obie drogi z s. 130: przeciw
  PT (`>`, remis nie zdaje) i przeciw drugiej stronie (jej 1k10 też eksploduje, remis wygrywa
  Broniący). `CheckCallEntry` w `shared/src/checks.ts` niesie same etykiety i stan, a żądanie
  systemu trzyma jako nieprzezroczyste `system` — jak `RollOpposedMeta.system` od 14d.

**Kubek woła wezwaniem, czytając feed czatu (etap 32).** `openCheckCallFor` w `chatStore.ts`
szuka **ostatniego otwartego** wezwania, którego właścicielem jest ten użytkownik — bez drugiego
magazynu stanu, bo dwa źródła prawdy o tym, czy MG jeszcze czeka, rozjechałyby się przy pierwszym
„Odwołaj". Kubek w tym trybie **nie potrząsa się od razu**: chwyt otwiera okno rzutu, żeby dało
się zadeklarować Szczęście, a dopiero „Weź kubek" ładuje Test i drugi chwyt jest tym prawdziwym.
Świadomie widzi je **wyłącznie właściciel karty** — MG z pięcioma wystawionymi wezwaniami miałby
kubek migający bez przerwy, a jego „Rzuć za nią" stoi na karcie czatu.

**Prośba o Test zamyka okno rzutu — naraz stoi jedno okno (06.09, poprawka do etapu 40).**
`askForCheck` gasi `rollStore` **zanim** otworzy prośbę, i robi to w jednym miejscu dla obu
wejść (Alt+klik w wiersz karty i przycisk „Poproś MG" w oknie rzutu). Bez tego okno rzutu
zostawało **pod** oknem prośby i po jej wysłaniu wracało na wierzch z guzikiem „Weź kubek",
czyli z przyciskiem znaczącym „rzuć bez zgody MG" — stojącym tam przez cały czas oczekiwania
i po zgodzie także. To ta sama zasada, którą `openRequest` i `openCall` trzymają między sobą
od 40; okno rzutu jest jej trzecim uczestnikiem. Strażnik źródłowy w `check-request-dialogs.test.ts`
pilnuje, że `RollDialog` prosi **wyłącznie** przez `askForCheck` — `openRequest` wołane wprost
przywróciłoby usterkę tą samą drogą, którą przyszła.

## tura — Tura, akcje, ruch w walce

- **Posiłki w drodze pokazuje pas kolejki — `reinforcementNotice` (`client/reinforcements.ts`) (16.12, decyzja MG)** — „🚨 Wsparcie za 2 Rundy (+1)” u całego stołu, nazwy grup w dymku (na pasie ucinały liczbę Rund). Ten sam `reinforcementEta` pisze wiersz w zakładce „Walka”.
- **„Raz na Rundę” oddaje się, gdy nic nie dało, a zużycie czyta `roundOnceSpent` (`realtime/round-once.ts`) (16.12)** — cios zatrzymany przez pancerz nie zużywa Redukcji obrażeń Solo; następny cios po zużyciu niesie `reductionSpent` i karta mówi „Redukcja obrażeń już poszła w tej Rundzie”.
- **Atak poza walką zakłada starcie — `realtime/attack-encounter.ts` (10.12, etap 82, decyzje MG)** — jedna droga `bringAttackIntoFight(deps, { campaignId, scene, attackerTokenId, targetTokenIds })`, wołana **po karcie** na końcu `performAttackRoll` (cel-figura i figury z `attack.area.targets`; strzał z urządzenia — `device` albo `operated` — daje `attackerTokenId: null`) i `grapple:attempt`; błąd tylko w logu, atak zostaje. Liczy tylko na aktywnej scenie trwającej sesji (`encounterCanStart`). Do starcia idą figury z tej samej miary co `eligibleFoes` (bez pojemników, urządzeń wyłączonych/przejętych w Sieci, załogi auta poza pościgiem i stanów z `sheetTurnForfeit`) — strzał w trupa niczego nie zakłada. Bez walki → `foundEncounter(scene, [atakujący, cele], { spotterIds: [], foeIds: [], attacks: [{ attackerId, targetIds }] })` + `haltPartyMarches`; runda 0 → brakujący dochodzą, `sighting.attacks` rośnie (także w starciu z „⚔ Do starcia”, które od tej chwili ma `sighting`); runda ≥ 1 → `rollJoinedInitiative` i `combat:joined` do MG. Postawa (`rouse`): strona drużyny (figura gracza albo Przyjazny NPC) trafiająca Neutralnego NPC-a robi z niego Wroga, Neutralny NPC atakujący drużynę staje się Wrogiem; zapis + `emitTokenUpsert`. „Odwołaj” jak dotąd (`calmVisibleFoes`). **Gracz nie atakuje ani nie chwyta w rundzie 0 z `sighting`**: `refuseActBeforeSightedFight` (alias `refuseMoveBeforeSightedFight`) w `performAttackRoll` (poza `device`) i `grapple:attempt` → `COMBAT_PENDING`, klient `attackAckErrorText` → `combatErrorText`. Pasek MG: `attackSightingText` w `useSightingNotice` (tytuł „Atak poza walką”, „Morte → Mama Rdza.”); starcie z samego ataku nie przełącza prawego panelu MG na „Walka” (`useSightingTabSwitch`), bo na czacie czeka rzut obrażeń. **Kubek gracza: otwarty Unik i własny rzut obrażeń wygrywają z załadowaną Inicjatywą** (`DiceCup` — starcie z ataku ładuje Inicjatywę samo, `CombatBar`, w chwili gdy atak czeka na Unik obrońcy albo obrażenia strzelca); Inicjatywa zostaje w magazynie (rzut obrażeń ją przywraca po `clearCup`), a Esc w tym trybie odkłada tylko Unik/obrażenia. **Zestawy testów, które strzelają seriami poza walką na aktywnej scenie, wyłączają automat `vi.mock('./realtime/attack-encounter.js', …)`** — nowy taki zestaw robi to samo albo strzela w walce; zachowanie sprawdza `attack-encounter.test.ts`.
- **Metry Biegu z chromu to `CpredTurnState.runBonusM` z przydziału ruchu, a liczy je wyłącznie `metresCap` / `cpredRunMetres` (05.12, etap 79f)** — `readSheetMoveBudget` dokłada `runBonusM` z `cpredChromeRunBonus` (Rolki w parze, 6 m), `freshCpredTurn` i `withCpredMoveAllowance` go przepisują, a pula tury rośnie o nie **tylko po wzięciu Biegu** (`action.id === 'run'`), także przy marszu w pas Biegu (`extra`). Koszt Skoku karty — `cpredChromeJumpCost` (`readSheetJumpCost` w `token:jump`, `jumpCostM` na kaflu); `JUMP_COST_M` jest już tylko wartością domyślną.
- **Fotel z ręki MG kosztuje figurę Akcję jak gracza — `chargeGmSeatDrop` (`realtime/chase.ts`, 24.11, zlecenie MG: „przesiadanie NPC-ów powinno kosztować akcje, również jak robi to MG”)** — w trwającej walce przesiadka w tym samym aucie i wysiadka na jezdnię to Akcja Ruchu, wejście z jezdni albo z innego auta to Akcja „Wejście do pojazdu” (`seatActionId`) — **niezależnie od tego, kto sadza**: `vehicle:seat` i `vehicle:exit` płacą także u MG, a przeciągnięcie MG na scenie pościgu płaci w `performTokenMove` **przed** zapisem lądowania (to samo rozstrzygnięcie upuszczenia co `settleSeatAfterGmDrop` — `gmDropOutcome`; powrót na swój fotel nic nie kosztuje). NPC poza swoją turą albo ponad budżet pyta paskiem „Poza zasadami” (`applySpend`), figura gracza w ręku MG płaci bez pytania. Wyjątek od „Ręka MG jest darmowa” niżej: darmowe zostają metry, nie fotele. Menu auta odbiera odmowę przez `noteAck` (bez drugiego komunikatu obok paska). Test `chase-cockpit.test.ts` („przesiadka NPC-a ręką MG…”).
- **Pasek „Poza zasadami” — jedno ostrzeżenie MG przed ręką spoza zasad: `OverspendAsk` (21.11, zlecenie MG)** — przekroczenie budżetu tury (19.10), Akcja NPC-a MG poza jego turą (`applySpend`, ruch nie pyta — przestawianie NPC-ów w cudzej turze i przeciągnięcie są darmowe) i wysiadka z jadącego auta na jezdnię (`movingVehicleExitReason` w `realtime/chase.ts`, pyta `performTokenMove` przed zapisem lądowania; auto stojące albo upuszczenie na kadłub nie pyta) rzucają ten sam `OverspendAsk({ actorName, reason })`. Klient pokazuje `${actorName}: ${reason} Wykonać mimo to?` pod tytułem „Poza zasadami”, przycisk „Wykonaj mimo to” (`combat:overspend`) powtarza zdarzenie bez pytania. Pyta tylko MG przy stole (`asksBeforeOverspend`), nie bot jego kontem. Nowa czynność MG, która łamie zasady, ale ma przejść, rzuca `OverspendAsk` ze zdaniem, które dostałby gracz — nie dokłada własnego paska. Testy: `chase.test.ts` („wysiadka z jadącego auta…”), `grapple.test.ts` („lets an aimed shot over the top”).
- **Inicjatywa rzucona albo wpisana grającemu w jego turze nie cofa kolejki — `keepQueueForActiveSeat` (21.11, etap 72g1, rozegranie „Reklamacji”)** — figura bez inicjatywy dostaje turę na końcu kolejki, a jej rzut w tej turze przesadza ją wyżej; `nextTurn` liczyłby potem od nowego miejsca i oddał rundę komuś, kto już grał (MG: „występowało już wcześniej”). `combat:roll` i `combat:set-initiative` (`realtime/combat.ts`) **przed** zapisem wartości aktywnemu w rundzie ≥ 1 zapisują `resumeCombatantId`/`resumeRound` = `nextTurn` ze starej kolejki (gdy `resume` jest już ustawione — zostawiają). To ten sam wzór co `lateRoundOneTurn` i Wstrzymana Akcja: nowe przestawienie kolejki w trakcie tury idzie przez `resume`, nie przez poprawianie `nextTurn`. Test `combat.test.ts` („an initiative rolled in its own turn…”).
- **Kierowca w pościgu nie ma metrów w turze (20.11, etap 72d1)** — `drivingMoveBudget` (`chase-budget.ts`) daje za kierownicą uruchomionego auta w kadrze `metresPerMove: 0` i `noRun`: budżet liczy całe Akcje Ruchu jak statysta bez karty, więc `TurnBudgetView.distance` znika (bez paska „Dystans”) i Biegu nie ma. Nic poza `vehicle:drive` nie wydaje Akcji Ruchu kierowcy.

- **Runda bez tury: `activeCombatantId: null` w rundzie ≥ 1 to „runda czeka” (20.11, etap 72c)** — `advanceTurn` stawia taki wskaźnik, gdy Wyścig czeka na kubki; `nextTurn` daje z niego pierwszego w kolejce **tej samej** rundy, więc `startChaseRound` nie rusza drugi raz. W tym stanie gracz nie ma tury (`vehicle:drive` → `NOT_YOUR_TURN`), „Następna tura” MG pomija Wyścig, „Cofnij” odmawia `RACE_PENDING`, a pas inicjatywy pisze „🏁 Wyścig — czekam na: …” (`ChaseSettings.race`). Nowy powód, by runda czekała na graczy, idzie tą samą drogą: wskaźnik bez tury + własny hak wznowienia, nie blokada w `requireTurnSpend`.
- **Kierowca w pościgu: pedał i pas to Akcja Ruchu w `vehicle:drive`, ruch na koniec tury to hak `chaseTurnEnd` w `advanceTurn` (19.11, etap 72b1)** — gaz, hamulec albo zmiana pasa wydają `{ kind: 'move' }` (cała Akcja Ruchu, bez metrów), jazda prosto nic. Hak stoi **przed** `runTurnEnd` (strefy i ogień pytają, gdzie figura stoi na końcu tury), dostaje `combat.round` (tura starej rundy, cofnięta i ponowiona, nie jedzie) i odpala się, gdy wskaźnik ruszył: `activeCombatantId !== leaving.id || round !== combat.round` — przy jednym uczestniku walki nowa runda wskazuje tę samą osobę. Nitro (Akcja) dolicza się tylko przed „Jedź” (`NITRO_AFTER_DRIVE`).
- **„Następna tura” niesie turę, którą widzi nadawca — `CombatNextPayload`, odmowa MG `TURN_MOVED_ON` (13.11, etap 70e)** — klient pokazuje kolejkę za kośćmi (`rollPresentation`), więc gdy Tura LOD-u albo Demona jeszcze się u MG toczy, wskaźnik na serwerze stoi już dalej. `nextCombatTurn` (`socket/combat.ts`) wysyła `activeCombatantId` i `round` z `useCombatStore`, a `combat:next` odmawia **MG** kroku z innej tury (`TURN_MOVED_ON`, „Kolejka poszła już dalej…”); gracza nie porównuje (i tak kończy tylko własną turę), żądanie bez pól (surowe gniazda, testy) też nie. Nowe wywołanie `combat:next` z klienta idzie przez `nextCombatTurn`, nie przez gołe `emitSceneAck`; E2E klikające „Następna tura” MG idą przez `nextTurn(mg)` (`fixtures/walka.ts`), który najpierw czeka, aż kolejka MG dogoni bazę.
- **Krok planera gracza mieści się w jednym oku — `sightStepTest` (`client/map/walk-sight.ts`, 07.11, 66e pkt 16)** — planer gracza nie zna ścian i bierze brzeg wielokąta widoku za ścianę; przy kilku wielokątach (przejęte kamery, wspólny widok drużyny) suma tej własności nie ma. `pushWalkPassable` (`map-area/useWalkGround.ts`) przy podłodze `sight` dokłada do `canStep` test: krok i wyprostowany odcinek (próbki co pół kratki) leżą w całości w **jednym** wielokącie. Przy jednym wielokącie test nie istnieje (`undefined`). Nowe źródło oczu gracza (kolejny rodzaj pożyczonego widoku) niczego tu nie dopisuje — wystarczy, że trafi do `polygons`.
- **Percepcja w drodze patrzy przez linię wzroku — `rectSeenFrom` / `rectSeenAlongPath` (`shared/zones.ts`, 07.11, 66e pkt 2)** — strefa i ukryta figura są „w zasięgu Percepcji” tylko, gdy są w 4 m **i** widać z drogi choć jeden z sześciu punktów prostokąta (najbliższy, środek, cztery rogi wsunięte o piksel) przez `fetchSightBlockers` (`walls-io.ts`: ściany i zamknięte drzwi, `wallBlocksSight`). Pytają o to wszystkie cztery miejsca: `zonesNoticeDue` i `spotHiddenZones` (`zones.ts`), `hiddenFiguresNoticeDue` i `spotHiddenFigures` (`hidden-figures.ts`) — klatka marszu i lądowanie muszą odpowiadać tak samo, inaczej rzut wraca w każdej klatce. Nowy rodzaj ukrytej rzeczy bierze ten sam filtr.
- **Raz na turę bez kosztu: pole budżetu i `TurnBudgetView.onceUsed` (06.11, jeden taran na turę, decyzja MG)** — `CpredTurnState.rammed` (`cpredMarkRammed`, `turn.ts`): czyta je `readCpredTurn`, nowa tura gubi. `cpredTurnBudget` wystawia je rdzeniowi jako `onceUsed: [TURN_ONCE_RAM]` (`shared/combat.ts`), a klient pyta o nie, zanim coś zaproponuje (`chaseRamUsedThisTurn` w `client/src/chase-ram.ts` → pasek „Zderzenie” bez „Taranuj”). Serwer: `requireRamLeft` przed wydatkiem w `chase:move` (gracz i MG), `markRammed` w `driveWithContacts` tuż przed `resolveRam`; oba patrzą tylko na turę kierowcy z fotela 0 (`driverTurnRow`), więc ręka MG poza nią i `chase:vehicle-answer` / `chase:obstacle-answer` limitu nie mają. Następna rzecz „raz na turę”, którą klient ma znać, dostaje własne pole budżetu i własne `TURN_ONCE_*`.
- **Spóźniony rzut w rundzie 1 gra jako następny — `lateRoundOneTurn` (06.11, decyzja MG)** — czysta funkcja w `shared/combat.ts`: runda 1, figura (`tokenId`), w grze, z inicjatywą, bez `turn` (tura jeszcze się nie zaczęła) i **nad** aktywnym w kolejności. `stepTurn` (`combat-actions.ts`) pyta o nią po wstrzymanych Akcjach: daje jej turę (`advanceTurn`, świeży budżet i haki) i zapisuje `resumeCombatantId`/`resumeRound` = zwykły następny, więc nikt nie gra rundy drugi raz. Bezcielesny uczestnik (Demon, LOD) ma `turn` pusty na zawsze — dlatego warunek figury. Nowy wyjątek od zwykłej kolejki wpina się w `stepTurn` tym samym wzorem (`advanceTurn` + `resume`), nie w `nextTurn`.
- **Ręka MG jest darmowa — `TokenMovePayload.dragged` (05.11, decyzja MG)** — klient dokłada `dragged: true` do upuszczenia z przeciągnięcia (`MapRenderer` → `onTokenMove(…, dragged)` → `sendTokenMove`), a `performTokenMove` przy MG z `hand` i `dragged` pomija `validateTokenMove` (wszystkie jego odmowy i tak MG przepuszczają) — przeciągnięcie, także wysiadka z auta, nie zdejmuje figurze metrów ani nie pyta o przekroczenie metrów (fotele auta w walce płacą Akcję — `chargeGmSeatDrop`, 24.11). Marsz MG klikiem (bez `dragged`) i bot na koncie MG (bez `hand`) płacą jak dotąd; graczowi flaga nic nie daje.
- **Napis wiersza Akcji bywa inny niż pozycja katalogu — `requireTurnSpend(…, { actionName })` (05.11, zaległość 66c)** — `settleSpend` bierze `options.actionName ?? sheetActionName(actionId)`. Zamiana broni (`weapon:draw` przy pełnej ręce) płaci `CPRED_ACTION_HOLSTER`, ale czat pisze „Zamiana broni — Strzelba → Pistolet” (`spendCharacterAction` w `attacks.ts` przekazuje opcje dalej).
- **Test zwykłej jazdy słabego kierowcy to rzut Wyścigu na początku rundy (03.11, przegląd pościgu; przepisane 21.11 po etapie 72)** — od 72c słaby kierowca (`cpredSheetWeakDriver`, próg z Moto) rzuca Test PT 10 razem z Wyścigiem, także sam w kadrze (`cpredRaceRollers`, `realtime/chase-race.ts`); porażka to utrata kontroli. Flaga tury `drivingTested` i `requireDrivingTest` z `chase:move` zniknęły w 72b1–72c; `vehicle-drive` w katalogu akcji (`CPRED_ACTION_DRIVE_TEST`) zostaje tylko do nazwy. Nowa rzecz „raz na turę, bez kosztu” dopisuje się polem budżetu jak `rammed` (wpis „Raz na turę bez kosztu”), nie Akcją.
- **Kierowca nie ma Biegu — `noRun` w budżecie ruchu, `CpredTurnState.runBlocked` (31.10, etap 65c)** — `SheetMoveBudget.noRun` → `CpredMoveAllowance.noRun` → `runBlocked` w stanie tury (przelicza je każde `applyMoveBudget`, więc idzie za fotelem, nie za turą). Odmowa `RUN_BLOCKED` przy akcji `run`, `cpredRunMetres` = 0 (drugi pas znika, `extra` w marszu nic nie kupi). Inne źródło „bez Biegu” dopisuje się tym samym polem, nie nowym kodem odmowy. Akcje pojazdu `vehicle-start|vehicle-stop|vehicle-drive|vehicle-nitro` są `handledElsewhere` (płaci `chase-driving.ts`).
- **„Czy mam jeszcze atak” pyta budżet tury — `CpredHotbarWeaponSlot.attacks` i `cpredTurnExhausted` (28.10, etap 63a, zlecenie MG)** — kropki na slocie broni liczy `weaponAttacksLeft` z `CpredHotbarInput.turn` (`actionSpent`, `attackOpen`, blokady), nie z odmowy slotu: pusty magazynek nie gasi kropek. „Kończę turę” pulsuje z `cpredTurnExhausted(mine.turn)` **i** pustego kubka gracza (`useTurnDone` w `HudEndTurn.tsx`: obrażenia za trafienie, Unik, załadowany atak, Test). Nowy zasób tury, który daje coś poza ruchem, dopisz do `cpredTurnExhausted`, inaczej przycisk zapulsuje przed czasem. Pipsy „Ataki” w budżecie mają `used = max`, gdy Akcja poszła na co innego.
- **Skradanie figury gracza — `Token.sneak`, `realtime/sneak.ts` (28.10, etap 61, decyzje MG)** — stan w rdzeniu (`shared/sneak.ts`: `{ dv, modifier, tried }`, `readTokenSneak`), reguła w `systems/cpred/sneak.ts` (`cpredSneakNoticed`: Percepcja > PT, remis dla skradającego się). `TokenView.sneaking` jedzie **publicznie** (zawsze, także `false` — figura w trybie rysuje się z `SNEAK_ALPHA` w `TokenNode`), `sneakDv` prywatnie. Wejście: slot `sneak` (`CPRED_HOTBAR_SNEAK_ACTION_IDS`, tylko z `CpredHotbarInput.sneak` — figura gracza z kartą; w trybie ten sam slot to „Przestań się skradać” i nie wyszarza go cudza tura) → `sneak:request` → prośba o Test przez `insertCheckRequest` (`checks.ts`) z `sneakTokenId` w `system` → zgoda MG `check:request-resolve` z samym `modifier` (bez PT, widoczność „MG i gracz”; `check:call` z prośby o skradanie to `BAD_REQUEST`) → `createCheckCall` dopisuje `sneakTokenId` **po** białej liście → `character:roll` na wezwanie: `requireSneakStart` przed kośćmi (w rundzie Akcja przez `requireTurnSpend`), `settleSneakTest` po karcie (zapis + `checkSighting`). Klient: `watchSneakApproval` (`client/src/sneak.ts`) otwiera okno rzutu po zgodzie. Patrzą NPC-e bez gracza, nie Przyjazne, nie pojemniki, zdolne do działania, z kartą (`watchersOnScene`), **własnymi oczami** (`observes` = `tokenSightFor` + `isPointObservable`, jak boty) — `runSneakSpotting` na wejściu `sightOnce` w `foe-sighting.ts`, raz na NPC-a na jedno skradanie (`tried`), wiersz MG `gmaction`. Zauważenie kończy tryb (`endSneak` → upsert, `sneak:ended` do właściciela); Wrogi wchodzi do starcia z 56 nawet bez wzajemnej widoczności (`applySneaking`), Neutralny daje MG `sneak:noticed`. Póki ktoś na scenie się skrada, 56 zostawia tylko wrogów, którzy sami widzą figurę drużyny spoza trybu (`foesAwareOfParty`; bez skradających się — `null`, stara reguła). Koniec trybu: `sneak:stop` (gracz, MG z menu figury), atak (`attacks.ts`: `noEvade` celu i `endSneak` po karcie), Bieg (`combat:action` i marsz z `tookExtra` w `movement.ts`), `scene:activate` i `endSession` (`endCampaignSneaks`). Bot-wróg nie widzi skradającego się (`bot-combat.ts`). **Nowa droga, która powinna zdradzać skradającego się, woła `endSneak` z powodem z `SneakEndReason`** (zdanie dla gracza w `sneakEndedText`).
- **Marsz klikiem w Eksploracji nie płaci z puli — `MoveIntent.marched` (24.10, zlecenie MG)** — postój „Złap oddech” co ~12 m (pula 12 m odrastała 1,2 m/s, figura idzie 3 m/s) rwał eksplorację. `validateTokenMove` (`realtime/movement.ts`) pomija `chargePace`/`checkPace`, gdy `intent.marched`; ustawiają go `token:walk` (zatwierdzenie na sucho), klatka zatrzymania Percepcją i lądowanie marszu w `performTokenMove` (zmienna `marched` — fałsz, gdy lądowanie odjechało od trasy i ocenia się samo). Z puli płacą dalej lądowanie bez trasy i Skok (`jump.ts`). Klient nie daje puli do budżetu marszu (`paceAllowanceOf` usunięte z `MapArea`, kursor nie mówi „Złap oddech”), a w `MapRenderer` nie ma już postoju i dalszego ciągu (`walkResume`, `tryResumeWalk`, `MoveAllowance.refills`/`fullM`). Tempa marszu serwer nie mierzy (decyzja MG: zaufane grono). Nowy rodzaj ruchu po zatwierdzonej trasie ustawia `marched`, ruch „z ręki” — nie.
- **Percepcja w drodze to ukryty rzut serwera — `rollHiddenNotice` / `showHiddenSpots` w `realtime/hidden-notice.ts` (24.10, zlecenie MG; zastępuje wezwanie z kubka z 22.10)** — klatka marszu gracza, której pole wchodzi w zasięg ukrytej rzeczy (`hiddenNoticeDue`), najpierw sprawdza `validateTokenMove` na sucho, potem **rzuca** (`rollHiddenNotice` → `spotHiddenZones` w `zones.ts` i `spotHiddenFigures` w `hidden-figures.ts`; strażnik `noticeRolling` w `tokens.ts` nie puszcza drugiej klatki tej figury do rzutu). Rzut to `rollSecretPerception` (`character-rolls.ts`) — ten sam plan co rzut z karty (`planCpredRoll`, rany, Zwarcie), bez Szczęścia, z werdyktem `cpredCheckOutcome` przeciw PT strefy albo rzutowi Skradania figury. Każdy rzut wpisuje postać na `tried`, a MG dostaje wiersz `gmaction` z wynikiem i nazwą. **Porażka nie zatrzymuje** i nie idzie do gracza wcale. **Sukces** zamienia klatkę w lądowanie (jak dotąd: Tura albo pula płacą przebyty kawałek, `markWalkHalted`), a po rozesłaniu lądowania lecą w tej kolejności: `token:halt { reason: 'notice' }` (klient nic nie mówi — paska „rzuć kubkiem” już nie ma), karta `gmroll` ręką MG z `recipientId` właściciela (zostaje w jego historii, kości 3D), odsłonięcie (`HiddenSpot.reveal`: `emitZones` albo `emitTokenUpsert`) i jedno `hidden:spotted`. Lądowanie bez trasy (MG, skok) rzuca w hakach `runZonesAfterMove` / `runHiddenFiguresAfterMove` z całej drogi i pokazuje sukcesy tak samo, bez zatrzymania. Nie ma już `refuseWhileNoticePending`, `NOTICE_ROLL_PENDING` ani rozliczeń `settleSpotTest` / `settleSpotFigureTest`; pola `hiddenZoneId` / `hiddenTokenId` / `noticeTokenId` w `CpredRollRequest` zostają tylko dla starych kart w historii (redakcja w `redactChatMessage`). Nowy rodzaj ukrytej rzeczy: warunek w `hiddenNoticeDue` i rzut w `rollHiddenNotice`, oba z tymi samymi pominięciami.
- **Ukryta figura w Percepcji w drodze — `realtime/hidden-figures.ts` (23.10, etap 58d, decyzja MG 7; od 24.10 bez wezwania — wpis wyżej, opis wezwania niżej jest historią)** — drugi dostawca `hiddenNoticeDue` (po strefach; **pies gracza jest pominięty** — od 83e ma węch, umowa w `boty`): `hiddenFiguresNoticeDue` pyta o ukryte figury MG (nie pojemniki, nie figury graczy) z kartą albo z `spotDv` w 4 m od pola, za którymi postać jeszcze nie rzucała; lądowanie woła `runHiddenFiguresAfterMove` obok `runZonesAfterMove` (z całej drogi). **Rzut przeciwstawny jest wezwaniem z PT:** `callSpotFigure` wpisuje postać na `tried`, rzuca Skradanie figury (`cpredHidingDv`, `systems/cpred/hiding.ts`: ZW + Skradanie + 1k10 z regułą Testu, figura bez karty — `spotDv`) i wystawia `createCheckCall` z tym PT i adresem `hiddenFigure` po białej liście (`CpredRollRequest.hiddenTokenId` + `noticeTokenId`; `redactChatMessage` zdejmuje oba graczowi). Karta nie mówi „przeciwstawny” — wygląda jak każde wezwanie MG. Rozlicza `settleSpotFigureTest` z haka w `character-rolls.ts` (PT z zapisanego wezwania): wiersz `gmaction` dla MG, przy sukcesie konto do `users`, `emitTokenUpsert` (MG i listy graczy, a `checkSighting` na ich końcu zakłada walkę z 56) i `hidden:spotted`. `noticeRollPending` trzyma figurę także przy `hiddenTokenId`. Figura gracza bez karty — rzut serwera w ukryciu (`serverSpot`).
- **Percepcja w drodze — `realtime/hidden-notice.ts` (22.10, etap 58a, decyzje MG; od 24.10 ukryty rzut, zatrzymanie tylko po sukcesie — wpis na górze; wezwanie, blokada ruchu do rzutu i pasek „rzuć kubkiem” opisane niżej już nie istnieją)** — klatka marszu gracza (`performTokenMove`, gałąź `walk && !final`), której przyciągnięte pole (`snapTokenPosition`) wchodzi w zasięg ukrytej rzeczy, za którą ta postać jeszcze nie rzucała (`hiddenNoticeDue` → `zonesNoticeDue`), **zamienia się w lądowanie**: najpierw `validateTokenMove` na sucho do pola zatrzymania (ścieżka `routeWaypointsBefore(route, hit.distance)`, Bieg z `ApprovedWalk.extra`), potem bez `await` pomiędzy `isCurrentWalk` + `endWalk` + `markWalkHalted` (równoległa klatka przegrywa), dalej zwykła gałąź `final` — Tura albo pula płacą przebyty kawałek, a `runZonesAfterMove` rzuca. Inaczej niż `haltParty` z 56, które stawia figurę zapisem bez rachunku. Po rozesłaniu lądowania idzie `token:halt { reason: 'notice' }` do kontrolujących (klient `walk-halt.ts`: pasek „X: Test Percepcji — rzuć kubkiem.”). **Rzuca gracz z kubka (zmiana MG z 22.10):** `callSpotZone` (`zones.ts`) wpisuje postać na `tried` i wystawia `createCheckCall` (Percepcja, PT strefy, `visibility: 'gm'`; **bez promptu, wzywa MG** — wygląda jak każde wezwanie MG, uwaga MG z 23.10: „coś przykuło uwagę” i „Otoczenie” zdradzały ukrytą rzecz przed zdanym Testem) z adresem `hiddenZone` dopisanym po białej liście (`CpredRollRequest.hiddenZoneId` / `noticeTokenId`, jak `containerTokenId` zamka); `redactChatMessage` zdejmuje oba pola graczowi. Rozlicza `settleSpotTest` z haka w `character-rolls.ts` (adres tylko z zapisanego wezwania): wiersz `gmaction` z nazwą strefy dla MG, a przy sukcesie `sightings.users` i `hidden:spotted` do właściciela. Do rzutu figura stoi: `refuseWhileNoticePending` (`NOTICE_ROLL_PENDING`) w `token:walk`, w lądowaniu bez trasy i w skoku (`jumpRefusalFor`); MG nie jest związany. Figura bez karty nie ma kubka — rzuca za nią serwer w ukryciu (`trySpotZone`). Lądowanie bez trasy w `WALK_HALT_GUARD_MS` po zatrzymaniu to `MOVE_HALTED` (klient dobiegł do celu przed `token:halt`), nowe `token:walk` zdejmuje blokadę. `runZonesAfterMove` liczy zasięg z całej drogi (`zoneWithinReachOfPath`), nie z pola lądowania. **Nowy rodzaj ukrytej rzeczy (58d) dopisuje się w `hiddenNoticeDue`** i rzuca w haku lądowania; warunki „należy się rzut” muszą być lustrem warunków samego rzutu, inaczej figura staje na nic.
- **Inicjatywę gracza rzuca gracz — `combat:roll-all` tylko za figury bez właściciela, kubek ładuje się sam (22.10, zlecenie MG)** — „Rzuć wszystkim” i „⟳” (`combatRollAllEvent` w `realtime/combat.ts`) biorą uczestnika z figurą i `combatantOwnerId === null`, jak `rollNpcInitiative` i `rollJoinedInitiative`; pas MG pokazuje „Rzuć wszystkim” tylko przy NPC-u bez wartości (`unrolled` w `CombatBar`). Figurę gracza MG dalej może wpisać ręcznie (`combat:set-initiative`), rzucić za nią `combat:roll` albo przerzucić remis. U gracza `CombatBar` ładuje kubek inicjatywą własnego uczestnika bez wartości, gdy kubek jest pusty (`cupEmpty`) — raz na uczestnika w tej karcie (`offeredInitiative`), więc `Esc` odkłada rzut na dobre, a 🎲 na pasie (`.combat-chip-initiative--roll`) pulsuje, póki gracz nie rzuci. Nowa droga, która rzuca inicjatywę hurtem po stronie serwera, pomija figury graczy tak samo.
- **MG pytany przed wydatkiem poza budżetem tury — `OverspendAsk` (19.10, zlecenie MG)** — `applySpend` (`realtime/combat.ts`) dla MG przy NPC-u (figura bez `ownerId` albo bez figury), bez przepustki i nie na sucho, sprawdza wydatek bez `force`; gdy nie pasuje, rzuca `OverspendAsk` (kod `GM_OVER_BUDGET` z `shared/combat.ts`, zdanie odmowy gracza: `overspendReason`). Rejestr (`registry.ts`) zapamiętuje na gnieździe **jedno** zdarzenie do powtórki (`pendingOverspend`, 2 min), wysyła MG `combat:overspend-ask` (`CombatOverspendAsk`) i odpowiada kodem; `combat:overspend { askId }` (`combat-actions.ts`) powtarza zdarzenie poza `overspendAsker`, więc wydatek przechodzi jak dawniej (licznik `overspent`, plakietka na czacie) i zwraca jego wynik. Kogo się pyta, rozstrzyga `AsyncLocalStorage` z obiektem `SessionUser` gniazda: bot gra kontem MG, ale z własnym obiektem (`botActorUser`), więc nie jest pytany. Figura gracza w ręku MG (odłączenie netrunnera, odwołane wezwanie, przestawienie) przechodzi bez pytania. Klient: pasek `notifyChoice('overspend', …)` w `socket/receive/alerts.ts` („Wykonaj poza budżetem” / „Anuluj”), `noteAck` i lądowanie w `MapArea` milczą na `GM_OVER_BUDGET`. Nowa ścieżka wydatku Tury nie potrzebuje niczego — pyta sama, o ile idzie przez `applySpend`; ścieżka, która łapie `RealtimeError` i zamienia go w coś innego, musi przepuścić `OverspendAsk` dalej.
- **Walka z zauważenia wroga — `realtime/foe-sighting.ts` (19.10, etap 56, decyzje MG wzorem Foundry)** — postawa figury to `Token.disposition` (`friendly` | `neutral` | `hostile`, `null` — samo: `tokenDisposition` daje graczowi Przyjazną, NPC-owi Neutralną), **jawna** w `TokenView` od 26.11.2026 (decyzja MG: jednolita czerwień każdego NPC-a u gracza myliła neutralną Piotrównę z wrogiem — teraz cały stół widzi kolor postawy w obwódce NPC-a, `TokenNode.ringColor`), ustawiana tylko przez MG `token:update` (menu figury, pasek grupy, okno edycji — `client/src/disposition.ts`). `checkSighting(deps, campaignId, scene, live?)` woła się po każdej zmianie tego, co widzą gracze: każda klatka i lądowanie w `performTokenMove` (klatka jako `live`), koniec `emitSceneTokensToPlayers` (mgła, ściany, światła, upserty na scenach dynamicznych), `token:update` z `disposition`/`hidden`/`statuses`, `token:duplicate`. Liczy tylko w trwającej sesji (`Campaign.sessionStartedAt`) na aktywnej scenie; „widzi” = `concealmentFor` + `concealedFrom` dla każdego właściciela figury na scenie (także niepodłączonego). Wróg: `ownerId` null, nie ukryty, nie pojemnik, bez stanu z `noAction` (`sheetTurnForfeit`). Bez walki → `foundEncounter` (wspólne z „⚔ Do starcia”) z `Combat.sighting` (`{ spotterIds, foeIds }`, tylko w widoku MG), w rundzie 0 → dopisanie do starcia i `sighting`, od rundy 1 → dołączenie z `rollJoinedInitiative` (to samo robi `combat:add` w trwającej walce) i `combat:joined` do MG. Starcie z zauważenia zatrzymuje marsze drużyny (`haltParty`: idący — `sightedStand`, przyciągnięte pole klatki albo następne pole trasy, z którego wroga widać; reszta — `pointAlongRoute(walk.reached)`, zapis, lądowanie `emitTokenMoveFrame(…, final)` dla całego stołu — upsert nie przesunąłby figury w marszu, pułapka w `tura` — potem `token:halt` do prowadzącego — klient `walk-halt.ts` → `MapRenderer.haltWalk` kończy marsz bez lądowania), a w rundzie 0 z `sighting` gracz dostaje `COMBAT_PENDING` na klatce, lądowaniu, `token:walk` i skoku (`refuseMoveBeforeSightedFight` / `sightedFightPending`). Uspokojenie jest trwałe (decyzja MG z 24.10): `combat:end` (też „Odwołaj”) woła `calmVisibleFoes`, `combat:remove` — `calmFoe`; oba zapisują wrogiej figurze MG `disposition: 'neutral'` i wysyłają upsert, a walkę wyzwoli znowu dopiero ręczne przełączenie na Wroga (`token:update` woła `checkSighting`). Sprawdzenia jednej sceny idą po kolei (ogon obietnic), a wywołanie z wnętrza sprawdzenia (zatrzymanie samo woła listy graczy) rozpoznaje `AsyncLocalStorage` i wraca od razu; klatka gracza, która przeszła bramkę, zanim równoległa klatka zauważenia założyła starcie, rozsyła stołowi pole z bazy jako lądowanie i dostaje `COMBAT_PENDING`. Klient MG: `useSightingNotice` (pasek „⚔ Rozpocznij walkę” / „Odwołaj”), `useSightingTabSwitch` (prawy panel na „Walka” raz na starcie), „Dołącz do walki” (`JoinFightPicker`: wrogie na górze, wybór wielu). Nowe miejsce, które zmienia widoczność figur dla graczy bez `emitSceneTokensToPlayers` ani ruchu, woła `checkSighting` samo.
- **Skok — `token:jump-options` / `token:jump`, `realtime/jump.ts` (19.10, zlecenie MG)** — dwie kratki (`JUMP_CELLS`) w jednym z ośmiu kierunków (`JUMP_DIRECTIONS`) za stałe `JUMP_COST_M` = 8 m ruchu, bez Akcji: w trwającej rundzie `spendTurnForCombatant({ kind: 'move', metres: 8, hard: false })` (i wiersz z samym „Skok” na czacie, bez kosztu — decyzja MG; nie przy ukrytej figurze), poza walką i w rundzie 0 `chargePace` gracza w Eksploracji. Geometria w rdzeniu (`shared/jump.ts`, `judgeJumpGeometry`): linia środków po pasach całej figury przez `jumpBlockingSegments` (wszystko z `wallBlocksMovement` **poza `barrier`** — furtka `gate` blokuje jak drzwi), osłona przeskakiwana, ale lądowanie w stojącej osłonie odpada, figury jak w marszu (`firstFigureBlock`), skok przycięty krawędzią mapy nie istnieje. Serwer dokłada mgłę (`firstClosedFloorStep`) i w widzeniu dynamicznym `isPointObservable` środka lądowania (bez `figurePolygons` — zasłona chowa ludzi, nie ziemię). MG: zwolniony ze Stop, stanu, mgły, widzenia i odmowy budżetu, **nie** z geometrii. Lądowanie zapisuje `performTokenMove(…, { judged: true })` (bez trasy i `validateTokenMove`), więc strefy, Sieć, ciągnięty Trzymany i widzenie działają jak po marszu. Klient nie zna rodzaju ścian, więc pyta `token:jump-options` i rysuje tylko zwrócone pola (`MapRenderer.setJumpTargets`); stan „Skok w ręku” to `hudStore.jump` (`client/src/jump.ts`: `armJump`, `jumpAtPoint`, `disarmJump`), klik obok pól, `Esc` (szczebel po formularzu, przed bronią), inna figura, jej ruch, marsz i nowa tura odkładają skok. Slot: `CPRED_ACTION_JUMP` w `CPRED_HOTBAR_ACTION_IDS`, odmowa `jumpRefusal` (stan/rana na Ruchu, potem `moveMetresLeft` < 8 — w rundzie reszta dystansu tury, poza walką **pełna** pula, bo pasek nie przerysowuje się z zegarem). Nowa przeszkoda „do przeskoczenia” to zmiana w `jumpBlockingSegments`, nie gałąź w serwerze.
- **Wstrzymanie Akcji = obniżona inicjatywa na tę Rundę (19.10, decyzje MG)** — wstrzymujący nigdy nie działa poza swoją turą (`applySpend` nie zwalnia już z `NOT_YOUR_TURN`); dostaje turę wstawioną przez `dueHold` (`realtime/combat.ts`) w `stepTurn` z trzech powodów: „Działam teraz” (`combat:hold-release`, gracz-właściciel albo MG → `Combatant.heldReady`, wchodzi zaraz po bieżącej turze, nikogo nie przerywa; we własnej turze zdejmuje wstrzymanie), zejście kolejki poniżej zadeklarowanej wartości i koniec Rundy (niewykorzystana Akcja gra ostatnia, nie przepada). `fireHeldAction(…, resume)` **nie zmienia inicjatywy** (od następnej Rundy stare miejsce) i zapisuje `Combat.resumeCombatantId`/`resumeRound` — turę, przed którą weszła wstrzymana Akcja; `upcomingTurn` liczy następnego od niej (`turnFrom` w `shared/combat.ts`), nie od miejsca wstrzymującego — inaczej wszyscy pomiędzy dostawali drugą świeżą turę. Każde `applyTurnPointer` czyści `resume`. Tura zakończona tuż przed wstrzymaną Akcją dalej odpala hooki końca tury (`runTurnEnd` w `stepTurn` — ogień pali). Nowe miejsce, które ustawia `activeCombatantId` poza `applyTurnPointer`, musi zdecydować o `resume`. Czyszczenie wstrzymania — wyłącznie `CLEARED_HOLD`.
- **`token:walk` przyciąga koniec trasy jak lądowanie (18.10, T6b 6.6b)** — punkty trasy jadą po drucie zaokrąglone do piksela (`sanitizeTokenPath`), a `polylineMetres` zaokrągla do 0,1 m, więc na kratce o ułamkowym boku (490/11 px w „Knajpie”) przekątna do (356, 356) dawała „2,9 m” zamiast „2,8 m” i dalszy ciąg marszu po „Złap oddech” dostawał `MOVE_PACE`. Handler stawia ostatni punkt przez `snapTokenPosition` (punkty pośrednie dalej tylko `clampTokenPosition`), więc na sucho ocenia się trasę, za którą lądowanie zapłaci. Test: `walk-approval.test.ts` › „koniec trasy przyciąga się jak lądowanie”.
- **„Przeciwnicy pokonani” — wezwanie MG do końca walki (17.10, zlecenie MG)** — `foesDefeated` (`shared/combat.ts`): trwa runda, jest choć jeden uczestnik spoza drużyny i każdy taki ma `out` (Martwy; Nieprzytomny się nie liczy). Drużynę niesie `CombatantView.party`, które stawia serwer (`combatantInParty` w `realtime/combat.ts`: właściciel albo towarzysz-bot na karcie — ta sama drużyna co `teamCardsWhere`; `COMBAT_INCLUDE` dociąga `character.bots`). Klient MG: `useFoesDefeatedNotice` (`foes-defeated.ts`) → przypięty pasek z przyciskami w `NoticeColumn` („Zakończ walkę” / „Jeszcze nie”); przypięty wiersz z `actions` łapie klik (`.notice--pinned:has(.notice-actions)`). Walka **nie** kończy się sama.
- **Martwy schodzi z kolejki — `CombatantView.out` (17.10, zlecenie MG)** — `toCombatantView` stawia `out`, gdy status figury ma w tabeli `outOfFight` (`sheetOutOfFight` → `cpredOutOfFight`; dziś tylko `dead`, Nieprzytomny nie — rzuca Testy i może się ocknąć). `nextTurn` / `previousTurn` w `shared/combat.ts` przeskakują takie wiersze (następny liczony od miejsca aktywnego, więc zmarły we własnej turze oddaje ją sąsiadowi; wszyscy martwi → wskaźnik `null`), a `CombatBar` ich nie rysuje — u klienta z żywych statusów figury (`tokenStore`), bo zmiana naklejki nie rozsyła walki. Wiersz zostaje w bazie z inicjatywą: zdjęcie „Martwy” przywraca go na stare miejsce. Zakładka „Walka” dalej pokazuje wszystkich. `turn-forfeit` pada więc tylko przy Nieprzytomnym i przy śmierci we własnej turze.
- **Nieprzytomny i Martwy oddają turę sami — `passForfeitedTurns` (17.10, decyzja MG)** — po każdym kroku kolejki (`combat:next` → `stepTurn`, czyli po hookach startu tury) i po Teście Przeżywalności z kubka (`character:roll` → `passForfeitedTurnOf`) serwer patrzy na aktywnego: figura ze statusem z `noAction` (`sheetTurnForfeit` → `cpredTurnForfeit`, nazwa najgorszego) i bez zaległego Testu dostaje na czacie „Tura oddana — <stan>” (`actionId: 'turn-forfeit'`, ukryta figura — `gmaction` tylko dla MG), a kolejka idzie dalej. Najwyżej jedno okrążenie. Nieprzytomny Śmiertelnie Ranny najpierw rzuca (gracz kubkiem, NPC serwer), potem tura przechodzi. Nowy stan, który ma zabierać całą turę, dostaje `noAction` w tabeli statusów — nie nową gałąź tutaj.
- **Ruch wzorem BG3: podgląd tylko w turze figury, pas celu rozstrzyga klik (17.10, etap 54, decyzje MG)** — `WalkPreview.walkPreviewShown()` (budżet Tury, który nie odrasta — `walkInTurn()` — albo punkty trasy z `Shift` + klik) bramkuje `trackWalkHover` i `drawWalkPreview`: poza walką i w cudzej turze pod kursorem nic, a `walkTo` sam planuje trasę (`planWalkRoute`) i od razu woła `startWalk(node, goal, plan, …)`. W turze figury pas celu liczy `walkClickBand` (`map/walk-click.ts`, te same metry gruntu co kolory śladów): `move` rusza, `extra` (bursztyn), `beyond` (szary) i `unknown` (trasa urwana mgłą) ustawiają `walkTarget` ze zdaniem, drugi klik w to samo pole rusza — tylko przy `walkInTurn()`, więc punkty trasy poza walką niczego nie potwierdzają. Szary idzie do granicy zieleni (Akcji nie wydaje nic poza bursztynem). **Bursztyn:** marsz trasą `WalkPlan.extraWalk` (przycięta Ruchem + `extraMetres`), `token:walk { extra: true }` na sucho i lądowanie `token:move { final, extra: true }` (`MarchState.extra`); serwer: `MoveIntent.extra` → `{ kind: 'move', metres, extra: true }` → `spendMove` bierze Bieg (`takeRunForMove`) **dopiero, gdy metry wychodzą poza pulę Ruchu** — marsz przerwany przed bursztynem Akcji nie wydaje, a RAW „Bieg po Akcji Ruchu” spełnia ten sam krok. Zaksięgowany Bieg pada na czacie jak z paska (`TurnSpendOutcome.tookExtra` → `logSpentAction` w `settleMovementSpend`). Zdanie o koszcie mówi system (`TurnDistanceView.extra.hint` → `MoveAllowance.extraHint`, mapa nie zna słowa „Bieg”). Odznaczanie: `Esc` (drabina: marsz → cel, postój i punkty trasy `cancelWalkTarget` → celowanie → formularz → broń w ręku → … → zaznaczenie) i prawy klik w puste (najpierw `cancelWalkTarget`, potem zaznaczenie). E2E: `walkOnMap` / `walkWorld(page, punkt, 'auto' | 'one' | 'confirm')` — drugi klik pada tylko przy `__vttE2E.walkTargetPending()`, bo w trakcie marszu by go zatrzymał.
- **Tura Śmiertelnie Rannego otwiera się z zaległym Testem Przeżywalności — `CpredTurnState.deathSavePending` (17.10, decyzje MG, s. 187)** — ustawia go `sheetTurnOpening` (`sheets.ts`) przez `turnOpeningForCombatant` w `applyTurnPointer` i w `combat:reset-turn` (rdzeń dokleja go do carry bez czytania). Do rzutu każdy wydatek odmawia `DEATH_SAVE_PENDING` (przed raną z `blockedAction`), budżet niesie `TurnBudgetView.pendingRoll` (z niego baner `death-save.ts`), a gracz nie zakończy tury (`combat:next`). Rzut gracza bramkuje `requireDeathSaveDue` (`character-rolls.ts`: `NOT_MORTALLY_WOUNDED`, w walce `DEATH_SAVE_NOT_DUE`), rozlicza `settleDeathSaveTurn` (flaga zdjęta + stempel `deathSave` w `turnEffects`, więc cofnięcie kolejki nie pyta drugi raz). Uczestnikowi bez właściciela rzuca serwer w `runTurnStart` (`rollOwedDeathSave`: bot jawnie, NPC dla MG). MG nie jest blokowany nigdy.
- **Inicjatywę rzuca się raz na walkę — `combat:roll` gracza tylko przy `initiative === null` (16.10, zlecenie MG, wzorem Foundry i s. 168)** — nowa runda nie przerzuca ani nie kasuje wartości (`nextTurn` tylko przesuwa wskaźnik; test „walks the turn order…” pilnuje kolejki po zawinięciu). Gracz z wartością dostaje `INITIATIVE_ALREADY_ROLLED`, a kafel pasa pokazuje mu samą liczbę (🎲 tylko bez wartości). Przerzut to decyzja MG: „⟳” (`combat:roll-all { rerollAll }`, od 22.10 tylko NPC-e), remis (`combat:reroll-tie`) albo wyczyszczenie pola (`combat:set-initiative null`) — wtedy gracz rzuca kubkiem znowu. Nowa droga rzutu inicjatywy przez gracza trzyma ten sam warunek.
- **Ruch gracza idzie po trasie zatwierdzonej przez serwer — `token:walk`, `realtime/walks.ts` (15.10, etap 52, decyzje MG)** — gracz nie przeciąga figur (`onDragMove` u nie-MG zostawia chwyt chwytem i mówi „Figury nie przeciągasz…”); marsz klikiem najpierw woła `token:walk { tokenId, route }` (`MapRenderer.onWalkApprove` → `requestTokenWalk`), serwer sprawdza **całą** trasę `validateTokenMove(…, { dryRun: true })` (Stop, mgła, ściany, figury, statusy, Tura przez `spendTurnForCombatant(…, { dryRun })`, pula przez `checkPace`) i zapamiętuje ją (`approveWalk`). Klatka pośrednia gracza bez trasy to `MOVE_NOT_PLANNED`, z trasą — pozycja **rzutowana na trasę** (`projectOntoRoute`, `shared/walk-route.ts`), więc widzenie i pamięć odkrytego rosną tylko z legalnej drogi. Lądowanie: do kratki od trasy (`WALK_LANDING_SLACK_CELLS`) liczy się po punktach trasy (`routeWaypointsBefore`), dalej trasa przepada i lądowanie ocenia się samo; lądowanie bez trasy (gniazdo, testy) dalej przechodzi pełne `validateTokenMove`. MG i boty (konto MG) bez zmian. **Figury na drodze:** `refuseWalkThroughFigures` (po statusach, przed budżetem) pyta o listę, którą gracz **widzi** (`fetchSceneTokensFor`): przez figurę spoza drużyny (`ownerId === null`, bez `partyVision`, nie leżącą — `sheetActionBlock`) nie przejdziesz, na żadnej nie staniesz, pojemniki nie liczą się wcale, trzymany w Pochwyceniu nie blokuje napastnika; geometria `firstFigureBlock` (cała figura, bez ścinania rogu). Klient pyta o to samo: `figureBlocksPassage` (ustawia `MapArea`), `walkRulesFor` / `canStandAt` w planerze, zasięgu, cięciu budżetu i lądowaniu marszu (`pointInFigure`, `laneHitsFigure` — pole po polu, ta sama geometria). **Nowy powód, dla którego figura blokuje, dopisujesz w obu predykatach naraz.** **Dwa kliknięcia (od etapu 54 tylko w turze figury i poza zielonym pasem — umowa wyżej):** `walkTarget` w rendererze — pierwszy klik zamraża podgląd i podświetla pole lądowania (samo wypełnienie, bez kresek), drugi w to samo pole rusza, `Esc` (`cancelWalkTarget`) i zmiana figury zdejmują. **Postój na granicy puli:** marsz przycięty budżetem, który odrasta (`MoveAllowance.refills` / `fullM` z `paceAllowanceOf`), zapisuje `walkResume`; `tryResumeWalk` (z każdego `setMoveAllowance`) rusza dalej, gdy reszta drogi się mieści albo pula jest pełna — każdy klik, `Esc`, odmowa, Stop i walka go kasują. „Rozpocznij sesję” przestawia aktywną scenę na Stop (`stopPlayerMoveOnStart` w `realtime/sessions.ts`, przed posadzeniem graczy).
- **Trwały cel figury — `token:target`, pamięć serwera w `realtime/target.ts` (11.10, etap 50c, decyzje MG wzorem Foundry)** — cel należy do figury-strzelca (`liveTargets` po id strzelca, jeden na figurę), nie trafia do bazy ani do `seq`. Rozgłoszenie idzie do gniazd, które widzą **obie** figury (`sceneAudience` z `aim.ts` — wspólna miara z grotem), zdjęcie do tych, którzy cel znali (`audience`); `state:sync` niesie `targets` (pary z figur w `tokens` widza, `targetsForSync` dopisuje gniazdo do widowni). Schodzi: `releaseSceneTargets` (`combat:end`), `releaseTargetsOffScene` (`scene:activate`), `releaseTokenTargets` (skasowanie figury, obok `forgetPace`) — nowe miejsce, które kończy walkę albo kasuje figurę, woła je tak samo. Klient: `targetStore` (`targetOf` sprawdza, czy cel stoi na mapie), `toggleTarget` w `hud.ts` (reguła `nextTarget`), `T` w `MapArea` z `renderer.tokenUnderPointer()`, podwójny prawy klik w menu figury (`useDoubleRightTarget`). Mapa: `setTargets` → `applyTargetFacings` obraca groty strzelców na cele, a `restFacingOf` jest kątem „spoczynkowym” (cel, inaczej kąt z serwera) — **każde oddanie grotu po celowniku, cudzym grocie czy gałce idzie przez `restFacingOf`, nie `token.facing`**. Broń z paska przy celu: `fireAtStandingTarget` w `activateSlot` (okno Celowania przy celu przez `setTokenLocator`).
- **MG w walce prowadzi jedną figurę — `steerLock` w `MapRenderer`, reguła w `combat-steer.ts` (10.10, etap 50b, decyzje MG wzorem Foundry)** — od rundy 1 (`gmSteerLocked`) klik MG w figurę inną niż prowadzona nie zaznacza (wyjątek: NPC w turze — `isTurnNpc`): bez broni `onTokenPreview` (pasek ją pokazuje), z bronią — cel bez `Alt`, rozstrzygany **przy puszczeniu** w `endDrag` (`aimsOnRelease`), bo chwyt dalej przeciąga figurę. Przejście tury w tej samej walce (`isTurnChangeInFight`) woła w `MapArea` `steerTurnForGm` → `gmTurnSteer`: tura NPC-a (uczestnik bez właściciela, nie pojemnik) = `setSelection` + `frameToken` (zawsze środek, `FRAME_TOKEN_MS`), tura gracza = zaznaczenie schodzi, pasek pokazuje figurę gracza w podglądzie. Świadome wzięcie: `takeFigure(tokenId, frame)` w `hud.ts` (kafel pasa inicjatywy — z kadrem, „🕹 Prowadź tę figurę” w menu — bez), a także `Shift`, ramka, `Tab`, slot paska. Nowe miejsce, które ma „brać” figurę u MG w walce, idzie przez `takeFigure`, nie przez klik na mapie. E2E: MG bierze figurę `takeFigure(mg, punkt)` z `fixtures/walka.ts` (menu figury); `aim(…, alt = true)` robi to sam. **Gracz (17.10, zlecenie MG):** w turze swojej postaci (`playerTurnSteer` — figura uczestnika z `ownerId` gracza, od rundy 1) dostaje ją tak samo: grupa schodzi, `setSelection` + `frameToken`; tura cudza nie rusza mu zaznaczenia ani kamery. E2E pilnuje tego T4a (4.1, 4.2).
- **Starcie wzorem Foundry — `combat:add` bez walki zakłada rundę 0 z drużyną, start rundy 1 rzuca NPC-om (10.10, etap 50a)** — `combat:add` na scenie bez walki tworzy kolejkę z figurami graczy (`Token.ownerId`, bez pojemników) i dodanymi; „⚔ Do starcia” w menu figury i pasku grupy idzie przez `toggleEncounter` (`client/src/combat-encounter.ts`: wszystkie w kolejce → zdejmuje, inaczej dokłada brakujące; figura z zaznaczonej grupy przełącza całą grupę). `combat:next` przy `round === 0` woła najpierw `rollNpcInitiative` (`combat.ts`: uczestnik z figurą, bez właściciela, bez inicjatywy — ręcznie wpisanej nie rusza), potem liczy wskaźnik z przeładowanej kolejki. Pas w rundzie 0 ma „⚔ Rozpocznij walkę” zamiast ▶ (bez NPC-a pierwszy klik tylko ostrzega, `START_ARM_MS`); zakładka „Walka” zakłada starcie („Załóż starcie”). Znaczek „⚔” na figurach w kolejce rysuje `TokenNode.drawCombatMark` z `TokenNodeCtx.combatTokenIds` (pusty zbiór u gracza). E2E klika start przez `beginFight` (`fixtures/walka.ts`).
- **„Ruch graczy” to `Scene.playerMove` — `stop` | `explore` (08.10, etap 45; `free` — „Swobodny” — usunięty w etapie 52, migracja i import archiwum dają `explore`)** — zastąpił `playerMoveLocked`. `stop` odmawia w `performTokenMove` (`MOVE_LOCKED`) **każdej** klatki gracza, także w walce; `explore` poza walką płaci z puli w `validateTokenMove` → `chargePace` (`realtime/pace.ts`, `MOVE_PACE`) — od 24.10 tylko lądowanie bez trasy i Skok, marsz klikiem nie (wpis na górze sekcji), w walce rachunek prowadzi Tura i pula milczy. MG i boty (konto MG) nie są związani nigdy. Rachunek puli: `shared/pace.ts` (dług + znacznik czasu, `PACE_REFILL_MS` = 10 s, rdzeń zna tylko metry), wielkość z karty (`LinkedSheet.moveM` = `readSheetMoveBudget().metresPerMove`, w widoku prywatne `paceCapM`), stan w pamięci serwera (restart = pełna), do graczy figury `token:pace` → `paceStore`. Klient (do 24.10): pula wchodziła jako `MoveAllowance` (`paceAllowanceOf` w `MapArea`) i odmowa kursora `paceRefusal` — oba usunięte. Przełącznik MG: `PlayerMoveSwitch` w `TurnModeSlot`, działa na oglądanej scenie; nowa scena startuje w `stop`, archiwum sprzed 45 czyta `playerMoveLocked` (`importedPlayerMove`).
- **Wydana Akcja to nie koniec ataków — `attackOpen` w wejściu paska (03.10, #62)** — `cpredTurnRefusalInput` czyta z budżetu `attacks` (`used > 0 && used < max`), a `hotbarSlotsFor` zostawia wtedy żywą broń o SS ≥ 2, gdy jedyną odmową jest wydany budżet (`ACTION_SPENT_REFUSAL`); status i rana dalej mówią „nie”, przeładowanie dalej kosztuje Akcję. Ta sama reguła co `spendAttack` na serwerze. Boty nadal biorą tylko pierwszy atak (`POMYSLY.md`).
- **Przed pierwszą rundą odmowa mówi „walka jeszcze się nie zaczęła” (03.10, #63)** — `hudTurnRefusal` przy `combat.round === 0`; pasek pod odmową tury pisze samo „W ręku: X.” bez „kliknij cel”.
- **Ustabilizowanie poza walką (01.10, #42)** — `form === 'stabilize' && !combat` rysuje `StabilizeNearbyPicker` (`CombatForms.tsx`): medyk i widoczne figury w zasięgu ramienia (`reachMetresBetweenTokens` ≤ `CPRED_MELEE_REACH_M`), bez kosztu Akcji (serwer: `spendStabilizeAction` bez walki nic nie pobiera). W walce bez zmian — `StabilizePicker` z uczestników. Oba rysują tę samą `StabilizeTargetList`.
- **Widok walki w odpowiedzi (ack) idzie przez `emitReloadedFor(…, user)` (26.09, #19)** — ack trafia do jednego gniazda z pominięciem filtra pokoi, więc handler zwracający `CombatView` oddaje widok **pytającego** (`filterCombatForPlayer` dla gracza), nigdy pełny widok MG. `emitReloaded` tylko rozgłasza i zwraca `void` — nowy handler nie ma czego zwrócić przez pomyłkę.
- **Powód odmowy Akcji ma JEDNO źródło** — `cpredActionRefusal(actionId, { statuses, turn, isGm })` w `hotbar.ts`; wołają je **oba** wejścia (pasek mapy i zakładka „Walka"). Akcja o koszcie `move` odmawia z budżetu ruchu, nie Akcji. Budżet tury czyta `cpredTurnRefusalInput(turn)`, nie ręczne `resources.find`.
- **Ruch przez przeszkodę** — `refuseWalkThroughSolid` w `realtime/movement.ts`; nowe nieprzenikalne coś dokłada segmenty w `movementSegments`/`coverMovementSegments`, nie nową gałąź walidacji. Sprawdzana jest **cała figura**, nie jej środek. Pod ręczną mgłą **przed nim** stoi `refuseWalkIntoFog` (14.09) — nowa odmowa, która mogłaby zdradzić coś schowanego w czerni, idzie za mgłą, nie przed nią (umowa w `mapa`).
- **Powód odmowy Akcji** — jedzie na `TurnResourceView.blocked`, nie w prozie obok; kolejność: status → rana zapisana na turze → budżet.
- **Akcja tylko dla części figur** — `CPRED_HOTBAR_NETRUNNER_ACTION_IDS` (nie lista dla każdego); slot z własnym zdarzeniem obsługuje się w `activateSlot` **bez** `spendCombatAction`.
- **Drugi pas zasięgu tury** — `TurnDistanceView.extra` (`{ label, max, hint? }`) wystawia system (`cpredRunMetres`), mapa maluje bursztyn i nie zna słowa „Bieg". Od etapu 54 klik w bursztyn bierze handel (`extra` w ruchu, umowa na górze).
- **Podgląd trasy** — same ślady butów: kolor = pas, odstęp = metr. Żadnych liczb, kresek granicznych ani ✖; rozmiar śladu liczony szerokością tokenu, nie `overlayScale()`.
- **„Pierwsze w tej Rundzie"** stempluje `CpredTurnLedger` (`Combatant.turnEffects`) przez `claimRoundOnce` — jedyną drogę, bo pyta i księguje naraz; `turnState` jest wydawany na nowo przy każdym starcie tury. „Cofnij" oddaje stempel przez `releaseRoundOnce`.
- **Stan gry dotyczący całej walki** (nie uczestnika) mieszka w `Combat.systemState` — nieprzezroczystej kolumnie jak `turnState`; tłumaczy ją `reinforcementsOf` na `ReinforcementView`. Umiera razem z walką i to jest jej sens.

---

**Martwy znika z paska inicjatywy od 17.10 (zlecenie MG).** Oddawanie tury niżej działało, ale
martwy wisiał na pasku i co rundę dostawał na czacie „Tura oddana — Martwy”. Teraz kolejka go
przeskakuje bez słowa, a pasek nie rysuje; wiersz uczestnika zostaje, więc ożywienie (zdjęcie
naklejki) wraca go z tą samą inicjatywą. Nieprzytomny zostaje na pasku i dalej oddaje turę.

**Nieprzytomny i Martwy oddają turę od 17.10 (decyzja MG).** Status bez Akcji zostawiał figurze
pełną turę, którą MG albo gracz musiał ręcznie przekazać dalej. Teraz kolejka robi to sama po
hookach startu tury — ogień dalej pali, a Test Przeżywalności dalej pada (zaległy Test zatrzymuje
oddanie do rzutu), więc nieudany Test z kubka albo od serwera kończy się „Tura oddana — Martwy”.
Zdanie i nazwa stanu idą z tej samej kolumny `noAction`, co odmowa Akcji, więc się nie rozjadą.

**Ruch wzorem BG3 od 17.10 (etap 54, decyzje MG).** Po etapie 52 każde zaznaczenie figury
ciągnęło ślady butów za kursorem — także wtedy, gdy figurę brało się, żeby obejrzeć kartę albo
wycelować — a każdy marsz wymagał dwóch kliknięć. MG wybrał wzór BG3: poza walką klik w podłoże
od razu rusza, bez podglądu; w turze figury podgląd zostaje, a drugi klik jest potrzebny tylko
tam, gdzie ruch coś kosztuje albo nie dojdzie do celu. Bursztyn przestał być samą informacją:
drugi klik w niego **wydaje Akcję na Bieg** w tym samym geście, bo „Dash” z jednego kliknięcia
jest tym, czego gracz się spodziewa. Flaga nazywa się w rdzeniu `extra` (handel z drugiego pasa),
a słowo „Bieg” zna tylko system — tak jak przy samym pasie. Bieg księguje się na lądowaniu i tylko
wtedy, gdy metry rzeczywiście wyszły poza Ruch, więc zatrzymany marsz nie płaci za drogę, której
nie przeszedł.

**Test Przeżywalności rządzi turą od 17.10 (decyzje MG).** Do tej pory baner w pasku walki był
samym przypomnieniem: Śmiertelnie Ranny mógł strzelać bez rzutu, rzucać kilka razy na turę albo
wcale, a boty nie rzucały nigdy. Podręcznik mówi „Jeśli rzucisz mniej niż wartość twojej Budowy
Ciała, żyjesz i **możesz odbyć swoją Turę**" (s. 187) — więc Test jest bramą tury, nie zakazem
działania. Gracz dalej rzuca kubkiem, ale budżet otwiera się z `deathSavePending`, który zamyka
Akcję, Ruch i „Kończę turę". Flaga, a nie zdanie w `blockedAction`, bo Uraz kręgosłupa może zabrać
tę samą Akcję i musi przeżyć zdany Test. Stempel `deathSave` w `CpredTurnLedger` (obok
`damageReduction`) jest z tego samego powodu co stemple hooków: świeży budżet po „wstecz → dalej"
wytarłby wszystko, co trzyma się w nim. Kto nie ma kubka (NPC MG, statysta z kartą, bot), dostaje
rzut od serwera tą samą drogą (`performCharacterRoll`, kontem MG) — bot jawnie, NPC za zasłoną,
bo karta drukuje BC.

**Ustabilizowanie poza walką (01.10, #42, decyzja MG).** Bez kolejki nie ma listy uczestników,
więc pacjentami są medyk („w tym siebie”, s. 222) i widoczne figury sceny w zasięgu ramienia —
tym samym, który mierzy `requireStabilizeReach`. Slot paska otwiera formularz jak w walce, a
`CombatHud` wybiera `StabilizeNearbyPicker`, gdy walki nie ma; odmowa „wymaga trwającej walki”
nie dotyczy tej akcji. Nowa akcja, która ma działać i w walce, i poza nią, idzie tym wzorem
(formularz przed blokiem wymagającym `context.combatant`), jak Zmysł Walki i radio.

**Ruch gracza jest od 21.08 sprawdzany geometrią na serwerze.** `refuseWalkThroughSolid`
w `realtime/movement.ts` odrzuca trasę przez ścianę, zamknięte okno i stojącą osłonę — **także
poza walką**, i **odmowa nie nazywa przeszkody** (gracz nie może mapować budynku, wchodząc w nią).
MG jest zwolniony. Nowe narzędzie, które stawia coś nieprzenikalnego, dokłada segmenty
w `movementSegments`/`coverMovementSegments`, nie w nowej gałęzi walidacji.
**Od 22.08 sprawdzana jest cała figura, nie jej środek**: `firstBlockedStep` prowadzi jedną
linię na każde pole footprintu — te same punkty, które sprawdza planer u klienta (`isNodeOpen`),
więc serwerowa odmowa i narysowana trasa nie mają jak się rozjechać.

**Drugi pas zasięgu tury jedzie jako `TurnDistanceView.extra`, a rdzeń nie zna słowa „Bieg".**
Podgląd trasy maluje dwa progi: ile figura przejdzie z Akcji Ruchu i dokąd sięgnie, oddając
za to Akcję. Nazwę tego handlu i liczbę metrów wystawia **system**: `cpredRunMetres`
w `systems/cpred/turn.ts` dokłada `distance.extra = { label, max }`, a `combat.ts` opisuje pole
jako „ile jeszcze da się dokupić, oddając coś innego" — bez CP RED w typie. `MapRenderer`
dostaje z `MapArea` samo `extraMetres`/`extraLabel` i maluje bursztyn, nigdy nie pytając, co za
to płaci; separacja rdzeń/system trzyma się tu na jednym polu, więc nowy system RPG dokłada
własne `extra`, a mapa nie zmienia ani linijki. Uwaga na jeden szczegół: `cpredRunMetres`
**nie** sprawdza `requiresSpentMove` — dojście za pierwszą Akcję Ruchu wydaje ją po drodze,
więc próg widać, zanim Bieg stanie się klikalny. Zeruje go dopiero wydana Akcja albo blokada
(rana, status).

**Podgląd trasy nie pisze liczb i nie stawia znaczników.** Trasa mówi **wyłącznie** śladami
butów: kolor = pas zasięgu, odstęp = metr, kierunek = dokąd idzie figura. Etykiety metrów
(noga, suma, „Bieg: +X"), kreski na granicach pasów i ✖ na kratce lądowania były po kolei
dokładane i po kolei zdjęte (MG, 23.08) — każde z nich mówiło drugi raz to, co mówi kolor,
z dokładnością, do której nikt nie planuje tury. Dokładny metr daje linijka. Ślad skaluje się
**szerokością tokenu** (`FOOTPRINT_*_RATIO`), nie `overlayScale()`, więc trzyma rozmiar przy
każdym przybliżeniu; pilnuje tego `walk-bands.test.ts`.

**Odmowa Akcji ma jedno źródło i dwoje drzwi (12.09).** `cpredActionRefusal(actionId, input)`
w `systems/cpred/hotbar.ts` jest jedyną odpowiedzią na pytanie „czemu ten guzik jest szary", a woła
ją **i** pasek na mapie (`hotbarSlotsFor`), **i** zakładka „Walka" (`CombatActions.tsx`). Do 12.09
zakładka pytała o jedno (`action.cost === 'action' && actionSpent`), a pasek szedł przez prywatne
`actionSlotRefusal`, więc Bieg bywał w zakładce klikalny, a na pasku wyszarzony — i odwrotnie:
formularze („Wstrzymanie Akcji…", „Ustabilizowanie…") zostawały żywe po zużytej Akcji. Zasady były
bezpieczne, bo serwer odmawiał w obu przypadkach; psuła się **obietnica interfejsu**.

Dwie rzeczy, o które trzeba tu zahaczyć:

- **Akcja o koszcie `move` odmawia z drugiego zasobu.** Zakładka ma przycisk „Akcja Ruchu",
  którego pasek nie ma (na mapie ruch robi się ciągnięciem figury) — wspólna odmowa bez gałęzi
  o koszcie gasiłaby go zdaniem o wykorzystanej Akcji, czyli o zasobie, którego ten przycisk
  nie dotyka.
- **Budżet tury czyta się `cpredTurnRefusalInput(turn)`**, nie własnym `resources.find('action')`.
  Dwa odręczne odczyty tego samego widoku to dokładnie sposób, w jaki oba wejścia się rozjechały.

**Powód odmowy jedzie na zasobie tury, nie w prozie obok niej.** `TurnResourceView.blocked`
niesie zdanie, którym rana albo status zabrały Akcję (14e), a `hotbarSlotsFor` stawia je
**przed** „Akcja w tej turze już wykorzystana". Kolejność prawdy jest trzystopniowa: status,
potem rana zapisana na turze, dopiero na końcu budżet — jedyne z tych zdań, które naprawdę
mówi o wydawaniu. Nowy powód odmowy dopisuje się tam, nie w komponencie.

**Akcja, którą ma tylko część figur, dopisuje się do `CPRED_HOTBAR_NETRUNNER_ACTION_IDS`**
(26b: Skaner) — nie do `CPRED_HOTBAR_ACTION_IDS`, którą dostaje każdy. Warunek liczy `shared`
z karty, a klient tylko go podaje (`netrunner` w `CpredHotbarInput`); slot z własnym zdarzeniem
obsługuje się w `activateSlot`, **bez** `spendCombatAction` — serwer księguje swoją Akcję sam.

**„Pierwsze w tej Rundzie" mieszka w `CpredTurnLedger`, nie w `turnState`.** Redukcja obrażeń
i Wykrycie słabości (30a) stemplują `Combatant.turnEffects` numerem Rundy przez
`claimRoundOnce` (`realtime/round-once.ts`) — jedyną drogą, bo pyta i księguje w jednym wywołaniu.
Budżet tury jest wydawany na nowo przy każdym starcie tury (a „start" obejmuje cofanie kolejki
przez MG), więc ledger w nim zostałby wytarty dokładnie przez to, co ma przetrwać. Stempel jest
numerem Rundy, nie flagą: stary wpis sam przestaje obowiązywać. „Cofnij" na karcie obrażeń oddaje
stempel przez `releaseRoundOnce`.

**Stan gry dotyczący całej walki, a nie uczestnika**, mieszka w `Combat.systemState` — kolumnie
nieprzezroczystej dla trackera, bliźniaku `Combatant.turnState` z 14b. Rdzeń przechowuje string
i nie czyta z niego pola; tłumaczy go `reinforcementsOf` w `sheets.ts` na `ReinforcementView`
(etykieta, liczba figur, runda, opcjonalne pytanie do MG). Kolumna **umiera razem z walką**, i to
jest jej sens: „za 4 Rundy" mierzy w jednostce, która poza walką nie istnieje. Poza walką nic się
nie zapisuje — grupa staje od razu.

## atak — Broń, atak, obrażenia, rany

- **Suma na kubku ataku to `attackSituation` (`client/attack-situation.ts`) — nowa kara z `modifiers` w `attack:roll` musi mieć tam odpowiednik (16.12, decyzja MG)** — kubek pokazuje „PT 13 · +10 (cel w półmroku −1)” (`PendingAttack.terms`; broń, cel i odległość tylko w dymku, `title`), więc podgląd zna Trzymanie, rany krytyczne, strach z Konfrontacji, dym przy strzelcu, jazdę za kierownicą i ciemność przy celu. Bariery zna tylko MG; gracz dostaje „przez barierę”. Światło u widza czyta `lightLevelForPreview` (`light-at.ts`): MG z lamp i ścian jak serwer, gracz ze swojej maski przez `lightLevelInMask` (`shared/lights.ts`). Źródło, które światłem nie jest (krąg „po omacku”, oczy przejętego urządzenia), dostaje `LightSource.felt` i wraca jako `LightMask.felt`, bo w `runs` ma półmrok, a cel w nim stoi w ciemności. `null` = gracz tego miejsca nie widzi i kubek nic nie mówi. Światło ukrytej figury liczy tylko serwer, więc tam kubek i karta mogą się różnić.
- **O szybę kuloodporną pyta klient przed kubkiem — `paneBeforeTarget` w `planAttackPreview`, geometria `vehicleGlassBefore` (`shared/chase.ts`) (16.12)** — pytanie pada po odmowach planera, granat nie pyta; `windowBlockFor` serwera zostaje i rozstrzyga. Pytania i odmowy tematu `attack` gasną, gdy tura przejdzie dalej (`turnPassed` w `game-notifications.ts`, wołane przy `combat:update`).
- **Czy nabój wolno załadować, mówi `cpredAmmoLoadable` (`ammostock.ts`), a czy wolno nim strzelić — `ammoFitsWeapon` (16.12, decyzja MG)** — pierwsza dokłada s. 347 (broń z `ResolvedWeapon.exotic` bierze tylko amunicję bez efektów), druga pyta o sam kształt, więc naboje sprzed zmiany da się wystrzelać. Lista na karcie (`ammoOptionsFor`), pasek i `weapon:reload` (`EXOTIC_AMMO_ONLY`) pytają pierwszą. `exotic` stawia `resolveWeapon` (zero gniazd w katalogu) i `cpredChromeWeaponResolved` — samo zero gniazd nie wystarcza, bo granatnik podwieszany też je ma. Wyjątek z opisu broni to wiersz `EXOTIC_AMMO_BY_ID` (`compendium.ts`). Nabój z Ulepszania: `CpredItemRow.upgradeAmmoId` → `exoticAmmoId`, wybór z `cpredExoticAmmoChoices`.
- **Kto patrzy przez celownik, mówi `CpredSightUser { device, auto }` — NPC i urządzenie na ciemnej scenie włączają optykę same (13.12, etap 86, decyzja MG)** — `cpredCurrentVisionMode(sheet, dostępne, user)` (`nightsight.ts`): przy `auto` bierze zapisany tryb, jeśli jest czym tak patrzeć, inaczej najlepszy (termowizja przed noktowizją); bez `auto` (postać gracza) działa jak dotąd. „Zwykłe” wybrane NPC-owi zapisuje się wprost (`visionMode: 'normal'`), bo brak pola znaczy u niego „sam”. `device` daje tylko zwykłe i noktowizję, bez patrzenia na kartę. Trzy miejsca budują `user` i muszą mówić to samo: `loadFigureSenses` (mapa), `attackerSightUser` (`realtime/attacks.ts` → `CpredAttackContext.sight`, zerowanie kary za ciemność) i `hudSightUser` (`client/hud.ts`, rządek „Wzrok”). NPC to `isNpcSheet`: bez `ownerId` i bez `heldOwnerId` — postać gracza zabrana przy cyberpsychozie patrzy trybem gracza. `auto` wolno ustawić tylko na ciemnej scenie. Rzecz we wzorcu sceny, która ma działać od początku: `system.gear[]` z `compendiumId` i `worn: true`.
- **Kły psa to stały wiersz `natural.fangs` na wpisie Bijatyki, a ROF 1, stałe 2k6 i ominięcie pancerza nakłada wyłącznie `cpredNaturalWeaponResolved` wewnątrz `cpredRowWeapon` (i kafla paska) (11.12, etap 83b)** — własny typ `weapon-type.fangs`, więc `attackDamageNotation` czyta obrażenia z wiersza, a nie z tabeli BC pięści; ikona do 83c — pięść. **Ominięcie pancerza (12.12.2026)** to flaga `ignoresArmor` na `ResolvedWeapon`: jedzie kartą ataku tą samą drogą co `halvesArmor` (klient jej nie poda — `resolveRollRequest` ją kasuje), w planie obrażeń staje się `ignoreArmor`, a wpis na czacie dostaje `armorIgnored`. `halvesArmor` zostaje obok, bo rozlicza ugryziony pojazd.
- **Pancerz z chromu to wiersze pancerza `chrome:<id wszczepu>/head` i `…/body`, które dokłada i zdejmuje wyłącznie `cpredWithChromePlating` w `normalizeCharacterData`, a zdzieranie wszystkich źródeł lokacji liczy `cpredArmorRowsToAblate` (05.12, etap 79g1, `systems/cpred/chromeplating.ts`)** — tabela `CPRED_CHROME_PLATING` (Pancerz podskórny OB 11, Splot skórny OB 7; rozpoznanie po wpisie albo nazwie wszczepu). Wiersz bierze nazwę wszczepu, a przy odczycie zachowuje bieżące OB, Ulepszanie, Prowizorkę i uwagi; zawsze założony, bez kary. Rozpoznanie: `cpredIsChromePlatingRow` (prefiks `chrome:` i miejsce inne niż `shield` — **tarcza z ręki to też `chrome:`**, więc `cpredWithChromeShields` przepuszcza wiersze pancerza z chromu, a ten moduł — tarcze). Gest: `armor:wear` → `CHROME_ARMOR_FIXED`; `cpredArmorSlotBlocker` go pomija (kurtka na wierzch także w walce). Trafienie: `applyDamageToSheet` zdziera najlepszą sztukę jak dotąd, a gdy wśród założonych źródeł lokacji jest chrom — **każde z nich o tyle samo** (`DamageLogEntry.armorAlso`, „Cofnij” oddaje wszystkie). Naprawa po dobie: `recovery.ts` rozpoznaje wiersz także po pochodzeniu (`cpredIsChromePlatingRow`), z lokacją w nazwie na karcie. Nowy pancerz z chromu = nowy wiersz tabeli.
- **Broń wbudowana w cyberrękę i tarcza z ręki to też wiersze `chrome:<id wszczepu>` — broń wniesioną przenosi do ręki wyłącznie `cpredMountChromeCarrier` przy montażu, a tarczę dokłada `cpredWithChromeShields` w `normalizeCharacterData` (05.12, etap 79e2, `cyberweapons.ts`, `chromeshield.ts`)** — `CPRED_CHROME_CARRIERS` (Wysuwana broń biała / dystansowa, `carries: 'melee' | 'ranged'`) nie ma liczb: wiersz jest wierszem broni z Wyposażenia (wpis, dodatki, stempel, naboje), z kluczem `chromeWeapon` wszczepu; pasuje broń jednoręczna (`cpredChromeCarrierFits`: biała z Umiejętnością Broń biała, dystansowa nierzucana). Gdy wszczepu w ciele nie ma, normalizacja **oddaje broń na listę** pod id `<id wszczepu>-bron` (nie kasuje jej). `cpredChromeWeaponResolved` daje broni wniesionej `attachmentsFixed` (serwer `weapon:attachment` → `ATTACHMENT_FIXED`), a granatnikowi z tabeli `attachmentsOnly` (czyta `attachmentFitsWeapon`). Miejsce na karcie: `cpredChromeWeaponSiteOf` (obie tabele). Tarcza z ręki: wiersz pancerza `location: 'shield'`, OB 10 Tarczy kuloodpornej, świeży złożony (`equipped: false`); „Rozłóż / Złóż” to `armor:wear` (odmowa `SHIELD_BROKEN` bez PW, `cpredChromeShieldFoldProblem`), wymiana poza walką — `armor:shield-swap` (`cpredSwapChromeShield`). Nie jest przedmiotem: `cpredIsChromeArmorRow` w Wymianie, łupie, półce i `itemlocks.ts`.
- **Cyberbroń to zapisany wiersz broni `chrome:<id wszczepu>` z kluczem `chromeWeapon`, który dokłada i zdejmuje wyłącznie `cpredWithChromeWeapons` w `normalizeCharacterData`, a broń wiersza rozwiązuje się `cpredRowWeapon` (05.12, etap 79e1, `systems/cpred/cyberweapons.ts`)** — tabela `CPRED_CHROME_WEAPONS` (dziewięć wszczepów: osiem cyberbroni z FAQ i Pistolet strzałkowy; rozpoznanie po wpisie albo nazwie wszczepu) mówi: wpis typu broni (`weapon.heavy-melee` itd.), miejsce (`arm` / `leg` / `mouth` / `throat` / `eye`), obrażenia, LA, magazynek, jakość. Normalizacja przepisuje w wierszu tylko te liczby — **magazynek, `ammoId`, stempel `upgrade`, `jammed` i uwagi zostają** — a wiersz po wyjętym wszczepie znika razem z trucizną na ostrzu (`chems.coatings` liczone po normalizacji). Wiersz stoi **poza limitem rąk** (`cpredWeaponOutsideHands`, `weapon:draw` to no-op), ale cyberbroń w ręce wymaga wolnej dłoni: `cpredChromeWeaponReady` → `cpredHandsBusy` (broń w rękach 1 albo 2 ręce z `CpredOutsideHands.handsOf`, który dokłada `cpredGrenadesOutsideHands`, plus tarcza); planer odmawia `CHROME_HANDS_BUSY`, kafel paska `notDrawn: 'handsBusy'` (`CPRED_CHROME_HANDS_BUSY_REFUSAL`). **Każde miejsce, które rozwiązuje broń z wiersza karty, woła `cpredRowWeapon(resolveWeapon(...), row)`** (chrom: jednoręczna, ukryta, bez gniazd dodatków, jakość z tabeli; potem Ulepszanie) — pasek robi to sam w `weaponOptionsOf`. Nie jest przedmiotem: `cpredInventoryView` i `cpredTakeRows` go pomijają, półka handlarza też; łata gracza bez niego → `ITEM_LOCKED` (`itemlocks.ts`), MG, który go skasuje, dostaje go z powrotem świeżego. Ulepszanie Technika (`repair-work.ts` `itemSubject`) bierze pasmo ceny **wszczepu**. Nowa cyberbroń = nowy wiersz tabeli (79e2: wysuwana broń, granatnik).
- **Tryb wzroku postaci — `CpredCharacterData.visionMode`, zdarzenie `vision:mode`, rządek ikon „Wzrok” pod PANCERZ · RUCH · EMP (slot `vision`), `systems/cpred/nightsight.ts` (29.11, zlecenie MG; zastąpił włącznik noktowizora broni z tego samego dnia, a rządek — kafel w „Akcjach”)** — postać patrzy w trybie zwykłym (brak pola, domyślny — **także z cyberokiem**), `night` albo `thermal`. Tryby są **rozłączne**: `cpredSheetSenses` daje `{ night }` albo `{ thermal }`, nigdy oba (termowizja = same plamy ciepła, także tuż obok; noktowizja = kratki do 20 m bez plam). **Od etapu 85 (MG 13.12) każde źródło daje swój tryb, a nie oba**: celownik — pole `sight` dodatku (`attachmentSights`; `ignoresObscurement` bez `sight` to noktowizja), chrom i gogle — `nightSight` / `thermalSight` wiersza w `CPRED_CHROME_MODS`. Broń z oboma trybami nosi dwa celowniki (Starshot). Kto co daje — nagłówek `nightsight.ts` i `etap-85-podzial-optyki.md`. Zapisany tryb bez źródła działa jak zwykły (`cpredEffectiveVisionMode`), więc schowanie broni gasi noktowizję, a dobycie ją przywraca. Kary `obscurement` przy ataku zeruje `cpredSeesThroughObscurement`: tylko w noktowizji / termowizji i tylko rzeczą, która ten tryb daje — chrom i gogle z każdej broni, celownik ze swojej. **Flaga `CpredWeaponRow.sightOn` niesie nazwę trybu** (do etapu 85 `nightSightOn: true`; zmysły liczy się bez katalogu): ustawia ją wyłącznie serwer przez `cpredScopeFlagFor` — `vision:mode` (na broni w rękach z celownikiem tego trybu, z reszty wierszy zdejmuje) i `weapon:draw`; zdejmują `weapon:attachment` przy zdjęciu celownika i `cpredTakeRows`. Nie ma jej w `WEAPON_FREE` (łata gracza = `ITEM_LOCKED`), a `visionMode` w łacie karty to `FORBIDDEN` dla wszystkich (`characters.ts`). `vision:mode` (`attacks.ts`): `requireRollableCharacter`, katalog przez `resolveWeaponRow` dla broni w rękach, odmowa `VISION_MODE_UNAVAILABLE`, kończy się `emitTokensOfCharacter`; `weapon:draw` przelicza wzrok, gdy zmienią się zmysły. Pasek: `visionSlotOf` w `hotbar.ts` daje slot `vision` (`mode`, `options` — dostępne tryby z ikoną `plain-sight` / `night-vision` / `thermal-vision`, nazwą i dymkiem; koszt `free`) tylko przy ≥ 2 dostępnych trybach. **Wzrok nie stoi w „Akcjach”** (MG 29.11: ikony trybów wśród czynności mylą): `CombatHud` wyjmuje slot z grup i rysuje `VisionBar` — rządek samych ikon pod `IdentityCard` (`role="radiogroup"`, `data-testid="hud-sight"`, przyciski `role="radio"` z `data-mode`, CSS `.hud-sight*`), bieżący tryb podświetlony, klik → `pickVisionMode(tokenId, mode)` → `setVisionMode`; zostaje za kierownicą, znika przy przejętym urządzeniu; `activateSlot` slot `vision` pomija, `hudSlotsUnderRefusal` go nie gasi. Nowy tryb wzroku = nowa pozycja w `CPRED_VISION_MODES`, ikona i dymek w `hotbar.ts` — nie kafel w „Akcjach”. Znaczek na figurze: `TokenNode.drawSensesMark` z ikoną i odcieniem trybu. Testy: `nightsight.test.ts`, `weapon-night-sight.test.ts`, `vision-senses.test.ts`, `vision-thermal.test.ts`, E2E `53-wzrok/t75-noktowizja` i `t75-noktowizor-broni`.
- **Strzał podgrzewa strzelca — `cpredShotHeatsShooter` (`fx.ts`) → `heatAfterShot` po karcie ataku (29.11, etap 75c)** — `performAttackRoll` po `turnTokenToward` pyta system o broń, którą naprawdę strzelono (`weapon.secondary ?? weapon.resolved` — dodatek podlufowy też), i woła rdzeń. Grzeje każda palna, miotacz ognia, wyrzutnia i rakieta; łuk, kusza, broń biała i rzut (`thrown`) nie. Nowa broń o innej ikonie — dopisz ją do `HEATS_SHOOTER` albo zostaw zimną świadomie. Test: `fx.test.ts` › `cpredShotHeatsShooter`.
- **Ciemność przy celu to kara `obscurement` z oświetlenia sceny — `cpredDarknessModifiers` (`environment.ts`) + `lightLevelForRules` (`realtime/vision.ts`) (29.11, zlecenie MG „dodaj mechanikę noktowizji”)** — tabela okoliczności s. 130: cel w ciemności −4 („Ograniczona widoczność”), w półmroku −1 („Noc lub słabe oświetlenie”). Serwer liczy światło **w punkcie ataku** (`aimPoint`: środek figury, krawędź osłony, punkt auta, pole), nie u strzelca, tylko na scenie `usesDarkness` (Dynamiczna + ciemna); poza nią `null` i nic. Liczą się lampy włączone i światła niesione przez figury — **także ukryte** (to fizyka, nie widok gracza), a **nie** liczy się krąg „po omacku” (`darkSightM`), więc cel tuż obok w czarnym pokoju jest „w ciemności”. Oba wiersze mają rodzaj `CPRED_OBSCUREMENT_KIND`, więc zeruje je jedna brama w planerze (`seesThroughObscurement`): dodatek z `ignoresObscurement` (celownik noktowizyjny, także wbudowany — Gunmart Midnight Defender) **albo** chrom z `CpredChromeMod.ignoresObscurement` (`cpredChromeIgnoresObscurement`: Widzenie w ciemności/podczerwieni/UV, wymagań dwojga cyberoczu nie sprawdzamy — akapit 4 `chromestats.ts`); od 29.11 obie **tylko w trybie wzroku innym niż zwykły** (`cpredSeesThroughObscurement`, wpis wyżej). Nowe źródło „nie widać celu” dokłada wiersz `obscurement` do `modifiers` w `attack:roll`; nowa rzecz widząca w ciemności — flagę na dodatku albo wierszu chromu, nie gałąź w planerze. Podgląd klienta (kubek) tej kary nie zna (jak dymu) — widać ją dopiero na karcie rzutu. Testy Umiejętności ciemności nie liczą (`decyzje-i-uproszczenia.md`: modyfikator MG przy zgodzie).
- **Dodatek wbudowany w model to `WeaponEntry.builtInAttachmentIds` → `ResolvedWeapon.builtInAttachmentIds`, a montuje go wyłącznie `fittedAttachmentsFor` (29.11, decyzja MG: „wbudowane dodatki powinny być tak samo traktowane jak dołożone”)** — wbudowane idą pierwsze z `builtIn: true`, bez sprawdzania gniazd (DLC drukuje `attachmentSlots` już bez nich; `attachmentSlotsUsed` je pomija), działają jak zamontowane (premie, noktowizor, magazynek, broń doczepiona) i blokują drugi egzemplarz oraz drugi magazynek. Na wierszu karty ich nie ma: `weapon:attachment` odmawia zdjęcia (`ATTACHMENT_BUILT_IN`) i zapisuje `attachmentIds` bez nich. Karta rysuje je chipem bez ✕ (`weapon-slot-chip--built-in`). Wbudowany magazynek siedzi **też** w `magazine` wpisu (parser: `apply_built_in_magazines`), bo sklep, łup i kopie czytają `resolved.magazine`. Listę daje parser DLC wyłącznie ze zdania „comes equipped with an installed …” (`extract_built_in_attachments` w `parse-compendium.py`) — sama wzmianka w opisie (Arasaka WSS) to nie dodatek.
- **Atak w auto bez Celowania idzie w szybę, figurę albo kadłub — `vehiclePlainShot` (`shared/chase.ts`) (29.11, zasada domowa MG)** — klik w karoserię z bronią w ręku (`shootVehicleAt(id, click)` w `hud.ts`) pyta `vehicleShotAt` (`attack-targeting.ts`): figura w fotelu najbliżej kliknięcia; za szybą kuloodporną burty zwróconej do strzelca z PW > 0 → `{ kind: 'vehicle', window }`; puste auto → kadłub. Które fotele szyby nie osłaniają, mówi widokowi serwer (`SceneVehicleView.unglazedSeats`, `unglazedSeatsOf` w `realtime/chase.ts` z `cpredVehicleSeatBehindGlass`) — nowy rodzaj pojazdu z częściową osłoną nie potrzebuje zmian w kliencie. Kubek ładuje `loadAttackFor(intent, plain, { viaVehicle })`: przy pojedynczym strzale otwiera się okno auta (`AimOffer.plain`), w którym „Bez celowania” przeładowuje `plain`, a słaby punkt i koło — kadłub. Ogień ciągły, śrut i broń biała idą w `plain` bez okna. Serwer niczego tu nie wybiera: przewidzenie szyby po stronie klienta myli się najwyżej wtedy, gdy serwer i tak odmówi `window` i pokaże kartę „Cel za szybą”.
- **Stożek śrutu rozstrzyga każdego osobno — `CpredAttackMeta.coneDvTable` (`cpredSpreadDvTable`) i `judgeCone` (`realtime/attacks.ts`) (28.11, zasada domowa MG)** — planer buduje tabelę PT stożka (1. przedział = `spread.dv`, dalej tabela broni, za `spread.coneRangeM` `null`), a `meta.dv` to PT figury, w którą mierzono. Serwer liczy stożek **zawsze** (nie tylko przy `outcome.hit`): `judgeCone` porównuje jeden `result.total` z PT odległości każdego celu i nieprzebitych oznacza `RollAreaTarget.spared: 'missed'` (bez `canEvade`), a PT kładzie w `RollAreaTarget.dv`. Obszar trafia na kartę, gdy trafiony jest cel główny albo ktokolwiek w stożku. Każda droga, która pyta „kto obrywa z obszaru”, filtruje `spared === undefined`, więc `'missed'` wypada z obrażeń, z Testów amunicji i z Uniku bez osobnej gałęzi. Klient: werdykt stożka to „ktokolwiek nieoszczędzony” (`AttackControls`, `attackVerdict`). Remis Uniku obszarowego rozstrzyga `cpredAreaEvasionClears(shape, …)`: stożek `>=`, wybuch `>`. Kafel broni dostaje `rangeDv` = tabela stożka, więc `aimText` podaje PT śrutu jak przy kuli.
- **Czy szyba osłania figurę w pojeździe, mówi `cpredVehicleSeatBehindGlass(stats, seat)` — nie samo `cpredVehicleWindows` (28.11, zlecenie MG)** — w motocyklu szyby ma tylko kosz: fotele od `stats.seats` w górę (`cpredVehicleSeatInSidecar`), kierowca i tandem zawsze bez osłony. `windowBlockFor` (`vehicle-targets.ts`) pyta o fotel celu, zanim sięgnie po burty. Montaż szyb w motocyklu wymaga kosza (`UPGRADE_NEEDS_SIDECAR` w `cpredVehicleUpgradeProblem`); ulepszenia-podstawy (Wzmocniona konstrukcja, Ulepszenie foteli) ustawia na początek listy `basesFirst` — nowe ulepszenie, od którego zależy inne, dopisz tam, inaczej kolejność wierszy zacznie mieć znaczenie. Dopisek o osłonie jadących przy ofercie warsztatu i w oknie MG daje `cpredVehicleUpgradeKindNote`.
- **Koło auta to `CpredAttackRequest.wheel` → `CpredAttackMeta.vehicleWheel`, a sufit prędkości auta czyta wyłącznie `cpredVehicleTopSpeed` (24.11, zlecenie MG)** — planer bierze koło tą samą bramą co słaby punkt (`aimsAtCar`) plus `CpredAttackTarget.vehicle.wheelsLeft` (serwer: `vehicleAttackTarget`, klient: `vehicleAim` z `SceneVehicleView.wheels`) i koło wygrywa ze słabym punktem. Skutek rozlicza `applyDamageToVehicleRow` → `applyWheelHit` (`damage.ts`; `rollAimedVehiclePart` czyta znacznik z karty ataku): `Vehicle.system.wheelsShot` +1, w walce `SceneVehicle.speed`, przed walką `startSpeed` (`cpredVehicleWheelHit`), wpis `DamageLogEntry.vehicleWheel` (z `startSpeedBefore` poza walką) — z niego „Cofnij”. Kartę na czacie poznaje `isWheelShotEntry` (`chat-attack-thread.ts`: skrót przebiegu i `DamageRow`). **Każde miejsce, które ogranicza prędkość auta (gaz, autopilot, Nitro, poprawka MG, posiłki, prędkość startowa, `maxSpeed` widoku), woła `cpredVehicleTopSpeed(stats)`, nie `stats.move`** — inaczej przestrzelone koło nie zabierze maksimum. Naprawa (`cpredVehicleRepaired`) zeruje `wheelsShot`, łata MG przyjmuje `wheelsShot`. **Od 27.11 Test kierowcy:** `applyWheelHit` najpierw woła `rollWheelHold` (`damage.ts`: kierowca z fotela 0, `driverCapable`, `rollServerSkillTest` z `cpredVehicleSkillId` przeciw `CPRED_VEHICLE_WHEEL_HOLD_DV` = 15, karta „Przestrzelone koło (<auto>): …” przez `postServerRoll`; brak kierowcy = oblany), wynik idzie trzecim argumentem do `cpredVehicleWheelHit(stats, speed, held)`. Zdany: `Vehicle.system.wheelsHeld` +1 (zawsze ≤ `wheelsShot`, `readCpredVehicle` przycina), prędkość bez zmian, maksimum −5 Ruchu (`CPRED_VEHICLE_WHEEL_HELD_SPEED_LOSS`); wpis ma `vehicleWheel.held`, z którego „Cofnij” zdejmuje też `wheelsHeld`. `cpredVehicleTopSpeed` liczy oba pola — zerując opony, zeruj oba (`cpredVehicleRepaired`).
- **Broń dwuręczna w rękach przy tarczy zostaje na pasku, wygaszona — `CpredWeaponOption.heldBlocked` (05.11, zaległość 66c)** — domyślne „pierwsza broń z karty” (`cpredDrawnWeapons`) nie pyta o tarczę, więc karta pokazuje strzelbę w „Rękach”. `weaponOptionsOf` daje jej `notDrawn: 'shield'` (odmowa `CPRED_SHIELD_TWO_HANDED_REFUSAL`) i `heldBlocked`, a `outOfHand` jest wtedy fałszem — `cpredHotbarInHand` jej nie zdejmuje. Schowana broń dwuręczna znika z paska jak każda.
- **Ikona gołych rąk nie zależy od kompendium — `cpredBareHandsIcon` (`barehands.ts`) (03.11, pytanie MG)** — stałe wiersze `bare-hands.*` (i wpisy `weapon.brawling` / `weapon.martial-arts`) dają pięść i sylwetkę sztuk walki na pasku (`hotbarSlotsFor`, gdy `resolved` jest `null`) i w wierszu karty (`cpredItemRowIcon`). Bez tego publiczna próbka kompendium (instancja E2E) rysowała przy „Bijatyce” pistolet — ostatni szczebel `cpredWeaponIcon`. Wpis w kompendium dalej wygrywa (ikona modelu z edytora MG).
- **Karty skutków amunicji z Testem idą po karcie ataku, z jej id — `postAmmoFailureCards` (03.11, przebieg ataku)** — `resolveAmmoChecks` nie wysyła kart, tylko wkłada je do `AmmoFailureCard[]` od wołającego; `performAttackRoll` wysyła je zaraz po `deliverRollMessage` z `DamageLogEntry.attackMessageId`, a gdy karta ataku nie powstała (wyjątek po rozliczeniu Testów) — w `catch`, bez id. Nowy skutek ataku zapisywany przed kartą ataku idzie tą samą drogą, inaczej klient nie włoży go do przebiegu (umowa na górze `czat`).
- **Klik celownika w figurę idzie przez `emitTokenTarget` (`MapRenderer`) — stos to pytanie „w kogo?” (03.11, zlecenie MG)** — Pixi oddaje klik figurze z wierzchu, więc wrogowie na jednym polu (kratka albo heks) byli nieosiągalni poza górnym. `emitTokenTarget` zbiera figury pod punktem kliknięcia czystą `stackedTargetsAt` (`map/stacked-targets.ts`, kliknięta pierwsza, reszta od wierzchu) z regułą `aimTargetFor`; bez strzelca, a u gracza bez własnych figur (chyba że `Alt`). Więcej niż jedna i brak ładunku obszarowego (`areaPreview`) → `onTokenTargetChoice` → `useTargetPickStore` → `TargetPickMenu` przy kursorze (nazwa, powtórzona z numerem, stan ran); wybór wraca przez `fireAtToken` w `map-area/token-clicks.ts` — tę samą funkcję co `onTokenTarget`, więc kubek, `AimMenu` i odmowy są wspólne. Nowa droga „klik w figurę = cel” woła `emitTokenTarget`, nie `onTokenTarget` wprost (pilnuje `map-click.test.ts`).
- **Pasek HUD rysuje tylko broń w rękach — `cpredHotbarInHand` (02.11, zlecenie MG)** — filtr w `hud.ts` zdejmuje z `groups` broń z `outOfHand` razem z jej `reload:` i `clear-jam:` (grupy powstają z tego, co widać; klawisze 1–9 zniknęły 11.11). `slots` i `hotbarSlotsFor` zostają pełne (kursor, sygnatura, boty). Dobywa się wyłącznie na karcie. **Od 03.11 (MG) pasek nie wymienia schowanej broni wcale** — linijka „Schowane: … — dobądź na karcie postaci” i `HudContext.holstered` zniknęły; co jest w rękach, a co w plecaku, mówi „Ekwipunek” karty (umowa na górze `karta`). `cpredHotbarInHand` dalej zwraca `holstered` (test), klient go nie czyta.
- **Broń pokładowa to wiersz broni składany z ulepszenia auta, nie wiersz karty (31.10, etap 65d2)** — id `mount:<pojazd>:<wiersz ulepszenia>` (`mountrows.ts`, liść — pyta o nie `cpredWeaponOutsideHands`), wiersz z `cpredMountWeaponRows` (`vehiclecombat.ts`, broń z katalogu po `CPRED_VEHICLE_MOUNTS`), magazynek w `Vehicle.system.mountAmmo`. **Serwer dokłada wiersz do listy kierowcy na czas strzału** (`mountedShotFor` → `buildCharacterSource(…, mounted)`, reguły ulepszenia `requireMountedShotAllowed`, zapis naboi `saveMountedAmmo` obok `spendAttackCosts`, rzut obrażeń `mountRowForDamage` w `performScopedRoll`), klient — do karty na pasku i w celowaniu (`withTokenMounts` w `chase-mounts.ts`). Nowe miejsce, które szuka wiersza broni po `weaponRowId`, musi przejść przez jedno z nich, inaczej powie `UNKNOWN_WEAPON`. Przeładowanie — osobne `vehicle:mount-reload` (`vehicle-mounts.ts`), nie `weapon:reload`.
- **Auto na scenie pościgu to czwarty cel ataku — `targetVehicleId` (+ `targetWindow`) (31.10, etap 65d1)** — obok figury, osłony i pola. Serwer: `realtime/vehicle-targets.ts` (`requireTargetVehicle`, `vehicleAimPoint` — najbliższy punkt bryły, `vehicleAttackTarget` → `CpredAttackTarget.vehicle`, `windowBlockFor` → `AttackBlocked.kind = 'window'`, `evasionDefenderFor`), obrażenia w `applyDamageToVehicleRow` (`damage.ts`: kadłub `cpredVehicleHit` albo szyba `cpredVehicleWindowHit`, zapis `Vehicle.system` i `emitVehicleUpsert`, „Cofnij” przez `entry.targetVehicleId`). Adres idzie **z serwera**: karta ataku → `resolveRollRequest` (drut wycina `targetVehicleId`/`targetWindow`) → `RollDamageMeta` → `namedTargetsOf`. Słaby punkt (`CpredAttackRequest.weakSpot` → `CpredAttackMeta.vehicleWeakSpot`) czyta rozliczenie z zapisanej karty ataku (`rollAimedAtWeakSpot`), nie z rzutu obrażeń. Kto unika, mówi **wyłącznie** `evasionDefenderFor` (auto — nikt, motocykl z Ulepszonym zespoleniem — kierowca, `RollAttackMeta.evasionBy`); nowe miejsce, które pyta „czyj Unik”, czyta `evasionBy ?? targetTokenId` (`performEvasion`, `attack:no-evade`, `AttackControls`, `attack-evasion-call.ts`). Wrak to PUK 0 (`cpredVehicleWrecked`), nie kolumna — widok liczy `status: 'wrecked'` w `toSceneVehicleView`. Klient: `AttackTargetRef.kind = 'vehicle'`, `vehicleAim`, `shootVehicleAt` (klik w kadłub z bronią przed fotelem i menu), okno Celowania z `AimOffer.target` (dla auta „Słaby punkt”), `offerWindowChoice`.
- **Strach z Konfrontacji schodzi w JEDNYM miejscu — `releaseFear` (`realtime/facedown.ts`) (30.10, decyzja MG)** — zdejmuje jednego przeciwnika z listy `feared` figury (naklejkę „Onieśmielony” dopiero przy pustej liście). Wołają ją `clearFacedownFear` (przeciwnik spada do 0 PW, ścieżka obrażeń z „Cofnij” przez `restoreFacedownFear`) i `facedown:concede` (zwycięzca rewanżu przestaje bać się przegranego — przy wyborze przegranego, nie przy rzucie, bo „Postaw się” może jeszcze odwrócić wynik). Nowe „pokonanie wroga” dopisuj przez nią. Reputację liczy wyłącznie `cpredReputation` (lista po kolei: wyższy wyczyn albo zły na dobrą sławę przejmuje).
- **W rękach jedna broń — `CPRED_DRAWN_WEAPONS_MAX` (29.10, decyzja MG)** — `cpredDrawnWeapons` zwraca najwyżej jeden wiersz, a karta bez `drawnWeaponRowIds` **trzyma pierwszą broń i reszty zabrania** (odwrócona decyzja z 10.09). Poza limitem, zawsze pod ręką i bez guzików rąk: Bijatyka, Sztuki walki i granat ręczny (`cpredWeaponOutsideHands`; granat rozpoznaje katalog wołającego przez `cpredGrenadesOutsideHands` → `CpredOutsideHands`; od 31.10 `cpredIsHandGrenade`, więc także granat z magazynkiem z własnego wpisu MG, serwer: `outsideHandsOf` w `realtime/attacks.ts`). `weapon:draw` przy pełnej ręce to **zamiana** za Akcję `CPRED_ACTION_HOLSTER`; `HANDS_FULL` zostaje tylko dla broni dwuręcznej przy tarczy. Planer dostaje `outsideHands` zamiast `handsHeld`; slot paska `notDrawn: 'holstered' | 'swap' | 'shield'`. Testy serwera strzelające z kilku broni jednej karty kładą broń do ręki `holdFiredWeapon` (`src/test-hands.ts`) w swoim `emitAck`.
- **Unik i Odskok rzuca serwer sam — `RollAttackMeta.autoEvasion` + `runAutoEvasions` (28.10, etap 63b, decyzje MG 4–7)** — po `evasionPendingOf` `markAutoEvasions` (`attacks.ts`) pyta `autoEvasionHandsOf` (`realtime/auto-evasion.ts`): bot-towarzysz (karta przypięta do nieusuniętego `BotProfile`, ręka MG) zawsze, postać gracza (karta z `ownerId`, ręka właściciela) przy `cpredAutoDodge` (`CpredCharacterData.autoDodge`, **brak pola = tak**), NPC MG nigdy. Lista idzie na kartę **przed zapisem**, a po karcie i huku `runAutoEvasions` woła `performEvasion` (wydzielone z `attack:evade`, ta sama droga: bez Szczęścia, kości 3D przez `inPlaceDice`). Odmowa zdejmuje figurę z `autoEvasion` (`dropAutoEvasion`) — wtedy woła ją kubek jak dawniej. Klient pomija `autoEvasion` w `evasionCallsOf`, w guzikach `AttackRow` i w „czeka na mnie” (`chatInvolvement`). Nowa droga, która dokłada `evasionPending` (jak `attack:smart`), woła `markAutoEvasions` przed zapisem i `runAutoEvasions` po emisji. Checkbox: `AutoDodgeToggle` w `DiceCupMenu` (właściciel albo MG, tylko karta z właścicielem), zapis zwykłą łatą karty.
- **Trucizna na ostrzu to profil naboju bez obrażeń — `weapon.coating` w `planCpredAttack` (24.10, etap 59b)** — `resolveWeaponRow` podaje `coating` z `cpredCoatingOf` → `cpredCoatingAmmoProfile` (puste `patterns`, `noDamage`, `check`); planer bierze go zamiast `ammo` przy ciosie samą bronią i nie pyta `ammoFitsWeapon`. Trafienie rozlicza `resolveAmmoChecks` jak strzałę zatrutą (bez Uniku przed Testem). Trucizna czytana bez zegara, zdejmowana przemiataniem — umowa efektu czasowego.
- **Bariera na linii strzału w podglądzie — `AttackPreview.barrier` (19.10, zlecenie MG)** — `barrierOnLine` w `attack-targeting.ts` mierzy tę samą linię co serwer (środek strzelca → środek figury albo bliska krawędź osłony; punkt na ziemi pomija). MG liczy z `walls` funkcjami serwera (`barrierArmorAlong`, `barrierConcealPenaltyAlong`) i podaje planerowi `modifiers` + `barrierSp`, więc kubek i dymek mają liczby werdyktu; gracz dostaje tylko `{ known: false }` z flagi `WalkBlocker.barrier` na liście `blockers` (`walkBlockerOf` — bariera i zamknięta furtka; OB i kara dalej nie jadą). Dymek: wiersz „Bariera”; kubek: „· przez barierę [OB n]”. **Karta ataku na czacie dalej milczy o OB** (decyzja 8 z 42b potwierdzona 19.10). Nowa lista odcinków dla gracza z barierami — przez `walkBlockerOf`, a cięcie (`revealedStretches`) flagę zachowuje.
- **Trafienie Śmiertelnie Rannego atakiem to Rana Krytyczna i +1 do Testu Przeżywalności — `SheetDamageRequest.fromAttack` (17.10, decyzje MG, s. 187)** — ustawia go **tylko** `applyDamageCard` (karta obrażeń to zawsze broń); strefy, ogień i trucizna go nie niosą. `applyDamageToSheet` przy PW < 1 i co najmniej 1 punkcie przez pancerz losuje osobną ranę (`DamageLogEntry.injuryMortal`, obok ewentualnej z dwóch szóstek), dokłada `deathSaveHits` (`mortalHit`), „Cofnij” zdejmuje oba. Nabój bez ran krytycznych zabiera ranę, +1 zostaje. Kara żyje w polu karty `deathSaveHits` i kasuje się z `deathSaves` przy PW ≥ 1 (`mergeCharacterData`); całość modyfikatora liczy **wyłącznie** `cpredDeathSaveModifier`.
- **Trafienie rysuje się na figurze — `MapFxEffect` `hit` (17.10, zlecenie MG)** — `damageMapFx` (`realtime/damage.ts`) wysyła `hit` (środek figury, `size` w kratkach, `weight`: `armor` / `wound` / `crit`, `strength` = utracone PW ÷ max), nie `spark`; `MapFxLayer.drawHit` maluje błysk na cały żeton (krytyk — złoty rdzeń) i rozprysk (iskry przy pancerzu), **bez fal** (MG 17.10) i drga figurą przez `MapFxLayer.shake` → `FigureFx.shakeFigure` (**`pivot`**, nie `position`; figura szukana po `at`, bo efekt nie niesie id żetonu — ukryta figura nie oddaje id graczowi). `spark` zostaje dla przeładowania. Unik (`dodge` / `evasion` w `DiceCup`) **nie dzwoni** (17.10, MG). Kolor obrączki PW **i** paska PW w panelu (`CombatHud`, klasy `hud-hp--healthy|light|orange|red`) daje jedna funkcja `hpRingTone` (`map/token-ring.ts`): ponad 50% ran `--hurt-heavy`, ponad 75% `--err`.
- **Unik woła obrońcę sam — `attack-evasion-call.ts` + `EvasionPrompt` (17.10, decyzja MG)** — `openEvasionCallsFor` czyta feed czatu (karty z `evasionPending`, bez `damageRollId`, młodsze niż 2 h) i zwraca Uniki, na które odpowiada **ten** widz: właściciel karty albo żetonu celu, figury bez właściciela — MG (kubek MG za gracza nie woła). `DiceCup` ma tryb `dodge` przed `damage` (chwyt od razu potrząsa → `attack:evade`, `Esc` odkłada tylko kubek — `skippedEvasionCalls`), a `EvasionPrompt` (w `App` obok kubka) stoi, dopóki serwer czeka — bez limitu czasu. **„Bez uniku” (`attack:no-evade`) mówi wyłącznie MG** (`FORBIDDEN` dla gracza, decyzja MG z 17.10: Unik po znanym trafieniu nic nie kosztuje); gracz widzi „Unik” na karcie ataku tylko przy `evasionPending`, MG zawsze (orzeka, że cel widział strzał).
- **Rzut obrażeń po trafieniu woła kubek, nie guzik na czacie — `attack-damage-call.ts` (14.10, decyzja MG)** — `openDamageCallFor` (najnowsza karta ataku z `attackAwaitsDamage`: jest `damageNotation`, nie ma `damageRollId`, pusty `evasionPending`; karty starsze niż 2 h milczą) daje `DiceCup` tryb `damage` na szczeblu przed wezwaniem MG; chwyt od razu potrząsa (bez okna — obrażenia nie mają Szczęścia), `Esc` odkłada (`skippedDamageCalls` w `rollStore`). Woła **tylko prowadzącego strzelca** (`attackShooterFor(...).leads`: operator wieżyczki, właściciel karty gracza albo figury, figura bez właściciela → MG) — nie autora karty, bo strzał bronionej strefy wystawia serwer. Karta ataku nie ma guzika „Obrażenia”: pisze „czekają na kubku”, a odłożone albo cudze (MG za gracza) bierze „Na kubek”. Kto może rzucić za strzelca, mówi **jedna** funkcja `attackShooterFor` — karta i kubek jej nie dublują. E2E: `damageToCup` / `cupHoldsDamage` w `fixtures/walka.ts`. Plakietka stanu ran na karcie obrażeń to stan **po** ciosie („Teraz lekko ranny”, `woundTransitionLabel`), nie para ze strzałką.
- **Tarcza w ręce zajmuje rękę — `cpredShieldInHand` / `cpredShieldHands` (`character.ts`) (10.10, decyzja MG)** — założony wiersz pancerza z `location: 'shield'` (także zniszczony, PW 0) od 29.10 blokuje już tylko dobycie broni dwuręcznej (`weapon:draw` → `HANDS_FULL`). Broń dwuręczna (nosiciel, `hands: 2`) przy tarczy: planer odmawia `SHIELD_TWO_HANDED` **przed** odmową „spoza rąk” i **także przy niezadeklarowanych rękach**, pasek gasi slot `notDrawn: 'shield'` (`CPRED_SHIELD_TWO_HANDED_REFUSAL`, boty widzą to przez `disabled`). Ruchu tarcza nie zmienia.
- **Gołe ręce z urzędu — stały wiersz broni z `systems/cpred/barehands.ts` (10.10, etap 47b, decyzja MG)** — Bijatyka (`bare-hands.brawling`, wpis `weapon.brawling`) na każdej karcie poza pojemnikiem, Sztuki walki (`bare-hands.martial-arts`) od Umiejętności `martial-arts` ≥ 1. Dokłada je **wyłącznie** `normalizeCharacterData` (`cpredWithBareHands`: na końcu listy, obrażenia z BC i cyberręki, kupiony dawniej wiersz tego wpisu znika, a ręce przechodzą na stały); łata karty ich nie niesie (`collectCharacterDataPatch` je zdejmuje), więc nie da się ich przemianować ani skasować. „Czy to pięść” pyta `cpredIsBareHandsRow` (po id), „czy wpis to pięść” — `cpredIsBareHandsEntry`. Domyślna broń w rękach (`cpredDrawnWeapons` bez deklaracji) i `statistQuick` je pomijają. Asercja na liście broni w teście liczy się z Bijatyką na końcu albo idzie przez `cpredWithoutBareHands`.
- **Przeładowanie i rzut granatem biorą z zapasu — `planStockReload` / `planThrowFromStock` (`realtime/ammo-stock.ts`) (09.10, etap 46c)** — czysta reguła to `cpredReloadFromStock` w `shared/.../ammostock.ts` (tyle, ile jest; zmiana rodzaju oddaje magazynek do zapasu), czy broń liczy — **wyłącznie** `cpredWeaponAmmoCounted` (`ammo.ts`; od 23.10 tylko granaty i rakiety, każda karta, `cpredTracksAmmo` i „Licz amunicję” zniknęły). `NO_AMMO` pada **przed** `spendCharacterAction` / `requireTurnSpend`. Nowa droga ładowania (broń, dodatek, granatnik) woła plan i zapisuje broń z ekwipunkiem **jednym** zapisem (`saveWeaponRow(…, extra)`); `null` z planu znaczy „bez dna”. Pasek dostaje zapas przez `stockGear` w `hotbarSlotsFor` (tura bota też).
- **Obrażenia za kartę ataku rozliczają się same, raz na trafienie, po Uniku (03.10, decyzja MG po T8b, #56)** — rzut z `attackMessageId` niesie go w `RollDamageMeta.attackMessageId`, a `performCharacterRoll` po karcie rzutu znakuje kartę ataku (`RollAttackMeta.damageRollId`, `rewriteAttackCard`) i woła `settleDamageRoll` (`damage.ts`): cel, osłona albo każdy niezasłonięty z obszaru, jedną drogą z „Zastosuj” (`applyDamageRollTo`), z `afterMessageId` = rzut obrażeń, więc iskra i liczba czekają na kości. Drugi rzut → `DAMAGE_ALREADY_ROLLED` (także dwa naraz: `damageRollsInFlight`); znacznik zdejmuje dopiero „Cofnij” **wszystkich** rozliczeń tego rzutu (`reopenAttackAfterUndo`). Kto jeszcze może uniknąć, stoi w `evasionPending` (`evasionPendingOf` w `attacks.ts`: obszar — wiersze `canEvade`; pojedynczy cel — figura z kartą, REF 8+ przy dystansowym, zawsze wręcz, bez odmów `attack:evade`); rzut obrażeń odmawia `AWAITING_EVASION`, aż Unik albo `attack:no-evade` (od 17.10 tylko MG) zdejmie figurę z listy. Panel „Zastosuj” u MG znika, gdy na czacie jest żywe rozliczenie tego rzutu — wraca po „Cofnij”. Rzut bez karty ataku (przycisk „OBR.” na karcie postaci) dalej czeka na „Zastosuj”. Od 14.10 rzut ładuje kubek sam (wpis wyżej).
- **Strzelca karty ataku wskazuje `attackerTokenId`, nigdy id wiersza broni (27.09, #23/#27)** — `statist-weapon` powtarza się na każdym statyście. Klient (`AttackRow`) bierze kartę z żetonu strzelca: karta gracza rzuca obrażenia po `characterId`, karta NPC-a po `attackerTokenId` (alias i `statBlock`); po wierszu szuka tylko na kartach bez żetonu (sprzed 16b). Serwer (`requireAttackShooter`, `character-rolls.ts`) odmawia `NOT_THE_SHOOTER`, gdy karta rzutu nie jest kartą figury z karty ataku.
- **Karta obrażeń trafia jeden cel raz (27.09, #26)** — `damage:apply` odmawia `DAMAGE_ALREADY_APPLIED`, gdy istnieje niecofnięty wpis `damage` z tym `sourceMessageId` i tym celem (`requireNotApplied`); dwa kliknięcia naraz rozdziela `appliesInFlight`. Kto chce rozliczyć kartę od nowa, najpierw ją cofa.
- **Zasięg ręki mierzy `reachMetresBetweenTokens` (27.09, #24)** — po polach ze skosami (sąsiad po skosie = 2 m), osobno od `metresBetweenTokens`, które zostaje dla przedziałów zasięgu. Planer czyta `CpredAttackTarget.reachMetres` przy ataku wręcz; Pochwycenie, Ustabilizowanie, zastrzyk, przekazanie i handel (`metresBetweenPlaced`) mierzą tą samą funkcją. Nowe „sięgam ręką” też.
- **Arkusz do rzutu ≠ karta w bazie — `AttackSource.data` i `AttackSource.stored` (26.09, #16)** — strzał statysty rzuca się z `sheetForRoll` (poziom broni z `statBlock.weaponSkill`, Wartość bojowa zeruje Cechy) **na obu ścieżkach**: po żetonie (`buildFigureSource`) i po `characterId` (`buildCharacterSource`, tak strzelają klient i boty). Amunicja, Szczęście i zacięcie zapisują się na `stored`, nigdy na `data` — zapis arkusza do rzutu utrwalał podstawiony poziom w `skills` i edytor przestawał działać po pierwszym strzale.
- **Kursor paska trzyma tylko broń w rękach — `outOfHand` na slocie broni (25.09)** — `cpredHotbarSlots` znaczy broń schowaną lub wypchniętą z rąk (`notDrawn`) osobno od przejściowych odmów; efekt auto-uzbrojenia w `CombatHud.tsx` wybiera na nowo tylko wtedy, gdy uzbrojony slot ma `outOfHand` albo zniknął. Pole jest w `hudSignature`.
- **Wybór Celowania (`AimMenu`) stoi nad kursorem, dymek celownika (`TargetTooltip`) pod nim (25.09)** — dymek niesie „Głowa bez ochrony”, czyli to, na co patrzy się przy strzale w głowę; pod kursor okienko schodzi tylko przy górnej krawędzi ekranu. Nowy element przy kursorze celownika nie może siadać na żadnym z nich.
- **Zastrzyk siłą (s. 150) nie idzie przez planer ataku (25.09, decyzja MG)** — `character:use-dose` z `hostile: true`: `rollHostileDose` (`realtime/recovery.ts`) rzuca ZW + Broń biała przeciw **prawdziwemu** rzutowi ZW + Unik celu (bierne PT, gdy cel nie może unikać; PT 13 dla figury bez karty), karta czatu to zwykły rzut. Strzykawkę w ekwipunku sprawdza `cpredHasAirhypo` **po nazwie**. Pudło płaci Akcję, dawka zostaje. Gdyby strzykawka miała kiedyś wejść na pasek i pod celownik, to nowa droga ataku, nie rozbudowa tej.
- **Kara bariery (42c)** — `barrierConcealPenaltyAlong` wybiera najgorszą przeciętą zasłonę, `cpredBarrierModifiers` daje nazwany wiersz `situational`, którego optyka nie usuwa. Dostępność celu sprawdza `fetchSceneTokensFor` przed linią strzału: niewidoczny i nieistniejący cel dają `TOKEN_NOT_FOUND` w każdym trybie.

- **OB bariery na trafieniu** — trzy źródła i jedna kolejka zaufania w `barrierSpOfHit` (`realtime/damage.ts`): wiersz obszaru (`RollAreaTarget.barrierArmor`), karta strzału dla celu, który atak nazwał (`CpredAttackMeta.barrierSp` → `readAttackContext` → `RollDamageMeta.system`), a dla każdego innego celu pomiar na żywo od `barrierFrom`. Do silnika wchodzi jako `SheetDamageRequest.barrierSp` → `resolveCpredDamage`, **przed** pancerzem. Nowa droga obrażeń z mapy podaje je tą samą funkcją.
- **Zasięg ręki przez przeszkodę** — `isBodyBlocked` (`realtime/walls-io.ts`, lista `movementSegments`). Atak wręcz podaje planerowi `reachBlocked` (odmowa `MELEE_BLOCKED` **po** `NO_LINE_OF_FIRE`, **przed** zasięgiem; rzucona broń jej nie dostaje), Pochwycenie odmawia `GRAPPLE_BLOCKED`. Nowe „sięgam ręką" pyta tę samą funkcję.
- **Odmowa broni spoza rąk ma dwa zdania** — `WEAPON_HOLSTERED` („dobądź ją", puste ręce) i `WEAPON_NOT_DRAWN` („zamiana kosztuje Akcję", inna broń w ręku). Granaty karty planer dostaje jako `outsideHands` od wołającego — nowe wejście do `planCpredAttack` musi je podać.
- **Co postać trzyma w rękach, to `drawnWeaponRowIds`** — lista id wierszy (liczy się pierwszy); **brak pola** znaczy „pierwsza broń z karty” (od 29.10 to reguła), `[]` znaczy puste ręce. Czyta się przez `cpredDrawnWeapons` i `cpredWeaponInHands`, nigdy wprost.
- **Ręce zmienia wyłącznie `weapon:draw`** (dobycie za darmo, przy pełnej ręce zamiana za Akcję, schowanie za Akcję `CPRED_ACTION_HOLSTER`, upuszczenie za darmo); `character:update` z tym polem odpada `FORBIDDEN` **dla wszystkich, także MG** — jak `combatAwareness`.
- **Guzik „Obrażenia" na karcie ataku** rysuje się z `attack.damageNotation !== undefined`, nigdy z „trafił albo obszar" — o tym, czy jest co rzucać, rozstrzyga serwer (`ammoDealsDamage`). Amunicja bez obrażeń z 16h dostawała guzik z pustą kością.
- **Tożsamość broni na pasku to wiersz + dodatek** — `weaponOptionKey(rowId, attachmentId)` w `hotbar.ts`; kluczują na niej id slotu, id przeładowania, grupowanie panelu i `fireModeKey` u klienta. Katalog dodatków wchodzi opcjonalnie — bez niego pasek jest ten sprzed 01.09 (tura bota).
- **Zdanie o tym, co się komuś stało** — nie nosi id z pliku danych; etykiety są parametrem obowiązkowym (`describeAmmoFailure`), nazwy ran daje `criticalInjuryNames` w `shared`.
- **Nowy punkt Celowania** — `CPRED_AIM_POINTS` w `shared/.../locations.ts` (+ `hitLocationForAim`); skutek dokłada się w `applyDamageToSheet` **i** `applyDamageToTokenHp`, a rana nadana z celowania idzie w `injuryAimed`, nie w `injury`. `CpredHitLocation` zostaje przy dwóch wartościach.
- **Rana nadana z nazwy** szuka się przez `criticalInjuryAt(pool, tabela, wynik)`, nigdy po id — id powstaje z polskiej nazwy przy imporcie i ginie, gdy MG przepisze wiersz.
- **Cecha ataku czytana dopiero przy obrażeniach** (`ammo`, `aimedAt`, `halvesArmor`) jedzie kartą ataku: `CpredAttackMeta` → `RollAttackMeta.system` → `readAttackContext` → `RollDamageMeta.system` → `SheetDamageRequest`. Nigdy żądaniem klienta.
- **Skutek rany dotykający cudzego rachunku** to liczba na wierszu rany (`headDamageMultiplier`, `conditionalPenalty`), nie stała w silniku; dopisuje się w czterech miejscach: wpis kompendium, wiersz karty, `toCriticalInjuryRow` i `parse-manual.py`.
- **Kara, której VTT nie umie sprawdzić**, nie jest odejmowana — `conditionalPenalty` stoi jako chip przy ranie i guzik w oknie rzutu; do sumy wchodzi tylko `actionPenalty`.
- **Zdanie z tabeli ran o leczeniu** (`quickFix`/`treatment`) jedzie **na wierszu rany** jak każdy inny jej skutek; czyta je `cpredParseCare`. Nowa droga leczenia = jeden wpis w `CARE_SKILLS`, nigdy nowe pole kompendium.
- **Skutek rany** czyta się przez `cpredActiveInjuries` (filtr siedzi **w** funkcjach liczących skutek, nie u wołających); lista na karcie zostaje niefiltrowana, bo załatana rana wciąż jest raną.
- **Droga leczenia to tryb, nie ścieżka** — `CpredCareMode` w żądaniu (`treatMode`) i planie; kolumnę tabeli wybiera `cpredCareOptions`, trwałość `cpredCarePermanent`, a `treatPermanent` wypełnia serwer. Łatać można siebie, leczyć nie (`SELF_TREATMENT`).
- **Nowa droga ataku** kończy się w `loadAttackFor` — i tylko stamtąd wychodzi wybór Celowania przy kursorze (`AimMenu`, warunek `mayAimShot`). Wybór nie jest lepki: przeładowuje kubek tym samym `AttackIntent` z dopisanym `aimedAt`.
- **Broń na karcie** powstaje z wpisu katalogu przez `purchasedSheetRow` — nigdy z wolnego tekstu i **nigdy z dopasowania po nazwie**. Wiersz bez `compendiumId` nie strzela i mówi to chipem, nie dopiero odmową planera.
- **Rana nazwana, nie wyrzucona** (gaz, granat hukowy, strefa, Celowanie w nogę, ręka MG) idzie przez `namedCriticalInjuryRow`: bez `rolled`, z `assigned` → chip „nadana".
- **Nowy dodatek do broni** — wiersz kompendium (`AttachmentEntry`: `fit` + flagi skutku), nie gałąź w kodzie; każdą flagę przepisuje się **ręcznie** w `toAttachmentProfile`, pominięta ginie po cichu.
- **Kolumny tabeli magazynków** (`magazineExtended`/`magazineDrum`) siedzą na **typie broni**, nie na dodatku — jeden bęben, dziesięć odpowiedzi; obie idą też na białą listę `schema_fields`.
- **Druga broń doczepiona do wiersza** to **id typu broni** (`CpredAttachmentWeapon`), nigdy kopia jego liczb; planer podmienia broń raz i dalej działa każda reguła o broni.
- **Magazynek broni podwieszanej** jest jej własny (`CpredWeaponRow.attachmentAmmo`); `weapon:reload` z `attachmentId` napełnia ten licznik, demontaż go zabiera.
- **Reguły montażu dodatku** stoją po stronie **odczytu** (`fittedAttachmentsFor` sądzi listę przy każdym czytaniu), bo `attachmentIds` jedzie zwykłą łatą karty; zdarzenie `weapon:attachment` zostaje dla `ammoMax`, przycięcia naboi i odmowy zdaniem.
- **Bonus warunkowany chromem** pyta kartę przez `hasRequiredCyberware` — po **nazwach**, nie id; tą jedną funkcją idą +1 smartguna i odmowa `AMMO_NEEDS_CYBERWARE` naboju inteligentnego.
- **Kara „nie widzę celu"** nosi `CPRED_OBSCUREMENT_KIND`, nie `situational` — noktowizor kasuje ujemne wiersze tego rodzaju, nie kompensuje ich plusem.
- **Atak drugą bronią** jedzie `attachmentId` przez żądanie → intencję → celownik; obie strony rozwiązują go `resolveAttachmentWeapon` z tego samego katalogu.
- **Nabój broni podwieszanej** — `attachmentAmmoId` na wierszu **plus** wejście planera `secondaryAmmo` (bez obu naraz nie działa nic: planer zerował profil dla każdego strzału dodatkiem); `weapon:reload` pasuje nabój do **broni podwieszanej**, nie do tej, która ją niesie.
- **Intencja uzbrojonego celownika** — jedna funkcja `intentFromTargeting` na obie drogi (klik ładujący kubek i dymek wyceniający strzał); nowe pole `AttackTargeting` dopisuje się tam, nie u wołających.
- **Kara z pancerza** — `cpredArmorPenalty` (RUCH) i `cpredArmorStatPenalty` (REF/ZW) w `character.ts`, bo czytają je i `rolls.ts`, i `attacks.ts`; bierze **jedną najgorszą sztukę**, nie schodzi poniżej zera i wchodzi **nazwanym wierszem** wszędzie, gdzie jest rozbicie (w Inicjatywie i biernym PT Uniku — w sumie i w etykiecie).
- **Jakość broni** — `quality` jedzie z **wpisu** kompendium, nie z typu; `poor` po Krytycznej Porażce zapala `CpredWeaponRow.jammed`, a usterkę zdejmuje **własna Akcja** (`weapon:clear-jam`), nie `weapon:reload`. Nie zacina się dodatek podwieszany, statysta ani porażka pominięta przez „Wyjście z opresji".

---

**Pięść przy „Bijatyce” także bez wpisu w kompendium (03.11.2026, pytanie MG).** MG zobaczył na
zrzucie z instancji E2E pistolet przy Bijatyce. Instancja E2E i kontener chmurowy nie mają
`data/private`, a publiczna próbka nie zna `weapon.brawling`, więc wiersz rozwiązywał się do
`null`. Przy stole z prywatnym kompendium typ „brawling” dawał pięść i tak.

**Trafienie Śmiertelnie Rannego (17.10, decyzje MG).** Tabela progów ran (s. 187, 220) mówi:
„Gdy śmiertelnie ranna postać otrzyma obrażenia z ataku bronią białą lub dystansową, otrzymuje
także Ranę Krytyczną oraz modyfikator +1 do Testów Przeżywalności" — i do 17.10 kod tego nie
robił. „Otrzyma obrażenia" czytamy jak przy celowanym strzale: co najmniej punkt przez pancerz,
bo PW leżą już na podłodze i nie pokażą niczego. Kara trwa do Ustabilizowania (decyzja MG), więc
mieszka obok `deathSaves` i kasuje się tym samym warunkiem. Statysta bez karty dostaje tylko zdanie
„ranę krytyczną rozstrzyga MG". Nowe źródło modyfikatora Testu dopisujesz w
`cpredDeathSaveModifier`, nie w planerze ani w banerze — te dwa rozjechały się już raz („+1" na
banerze, „+2" na karcie).

**Kursor paska trzyma tylko broń w rękach (25.09, zaległości).** Slot broni niesie `outOfHand`
(`option.notDrawn !== undefined`) obok `disabled`. Rozróżnienie jest celowe: pusty magazynek,
wydana Akcja czy blokada tury też szarzeją slot, ale wtedy gracz ma przeładować albo poczekać, więc
kursor zostaje przy jego broni. Schowanie albo dobycie czegoś, co wypycha broń z rąk, zdejmuje ją
z kursora i efekt w `CombatHud.tsx` bierze pierwszą użyteczną. Przed poprawką pasek pisał „W ręku:
Nóż testowy” pod wyszarzonym nożem, gdy w rękach był już karabin. Pole jest w `hudSignature`, bo
przy wydanej Akcji schowanie broni nie zmienia zdania odmowy.

**OB bariery jedzie kartą, a przestawione „Zastosuj" mierzy od nowa (13.09, etap 42b).** Zasada
domowa MG (`decyzje-i-uproszczenia.md`): siatka odejmuje swoje OB od obrażeń, zanim dotrą do
pancerza celu. Liczba powstaje **na serwerze w chwili strzału** — `realtime/attacks.ts` mierzy linię
do środka figury albo do bliższego brzegu samochodu i podaje ją planerowi w
`CpredAttackContext.barrierSp`, a planer wpisuje ją do karty tylko strzałowi z jednym celem (cios
przez barierę nie sięga, ogień zaporowy nie rani, a wybuch i stożek mierzą linię **per figura**
w `areaTargets` → `RollAreaTarget.barrierArmor`). Dalej ta sama szyna co `halvesArmor`:
`readAttackContext` → `RollDamageMeta.system.barrierSp`. **Decyzja MG, która tę szynę łamie
celowo:** „Zastosuj" przestawione na figurę, której atak nie nazwał, nie bierze liczby z karty,
tylko mierzy linię na żywo od `barrierFrom` — krateru wybuchu albo **żetonu** strzelca, czyli
miejsca, w którym stoi teraz. Kolejność (wiersz obszaru → karta dla nazwanego celu → pomiar) jest
w jednej funkcji, `barrierSpOfHit`, i tylko tam. Silnik odejmuje OB bariery przed pancerzem, nigdy
go nie zużywa, nie połowi, a przy `ignoreArmor` pomija razem z pancerzem. Karta obrażeń mówi
„− bariera OB n"; **karta ataku milczy** (decyzja MG).

**Ręka nie sięga tam, gdzie nie przejdą nogi (13.09, etap 42a).** Atak wręcz i Pochwycenie pytają
o przeszkodę **listą ruchu**, nie listą strzału: `isBodyBlocked(prisma, sceneId, from, to)` bierze
`movementSegments`, więc zatrzymuje je bariera, zamknięta brama, zamknięte drzwi **i zamknięte
okno** — także z odległości ramienia, z której szyba nie jest już „firanką" dla wzroku i kuli. Do
13.09 przez takie okno dało się uderzyć, a Pochwycenie w ogóle nie patrzyło na ściany (dało się
pochwycić przez mur). W planerze `reachBlocked` stoi za `NO_LINE_OF_FIRE` — mur zachowuje własną
odmowę — i przed `MELEE_OUT_OF_REACH`, bo przeszkoda jest ważniejszą prawdą niż odległość. Flaga
jest serwerowa jak `lineOfFire`: podgląd u klienta jej nie zna i niczego nie odmawia. Rzucony nóż
jej nie dostaje, bo `melee` jest już wtedy fałszem (s. 177). **Strzał przez barierę przechodzi bez
zmian** — jej OB to etap 42b.

**Ręce postaci: `drawnWeaponRowIds` i jedna broń w rękach (etap 41, decyzja MG z 29.10).**
Brak pola znaczy „nikt nie pytał” i wtedy w rękach jest **pierwsza broń z karty**, `[]` znaczy
„puste ręce”, lista — tę broń (liczy się najwyżej `CPRED_DRAWN_WEAPONS_MAX` = 1; starsze karty
z dwiema trzymają pierwszą). Do 29.10 domysł tylko pokazywał, a planer niczego nie zabraniał
(decyzja z 10.09, po 39 wywróconych testach serwera); MG odwrócił ją: pozostałe bronie trzeba
dobyć z ekwipunku. Testy serwera, które strzelają z kilku broni jednej karty, nie są o rękach —
ich `emitAck` przed `attack:roll` woła `holdFiredWeapon` (`src/test-hands.ts`), który kładzie broń
do ręki wprost w bazie (bez Akcji, która rozjechałaby budżet tury).

**Poza limitem: Bijatyka, Sztuki walki i granat ręczny** — zawsze pod ręką, nigdy w rękach, bez
guzików „Dobądź / Schowaj” na karcie, a `weapon:draw` na nich nic nie zmienia. Pięść rozpoznaje
wiersz (`cpredIsBareHandsRow`), granat — katalog (`cpredThrowsFromStock`), więc funkcje rąk biorą
opcjonalne `CpredOutsideHands` od wołającego (`cpredGrenadesOutsideHands(resolve)`; serwer
`outsideHandsOf`). Bez niego granat liczy się jak broń — i pierwszy na liście zająłby rękę.

**Dobycie przy pełnej ręce to zamiana**: poprzednia broń wraca do ekwipunku, a `weapon:draw`
księguje Akcję `CPRED_ACTION_HOLSTER` (poza walką nie ma czego obciążyć). Ręce są dalej dwie
(`CPRED_HANDS`) tylko dla tarczy: broni dwuręcznej przy tarczy się nie dobywa (`HANDS_FULL`)
ani z niej nie strzela (`SHIELD_TWO_HANDED`).

**`WEAPON_NOT_DRAWN` i `WEAPON_HOLSTERED` sprawdzają się na wierszu NOSICIELA**, dokładnie jak
`WEAPON_JAMMED` obok: bagnet i granatnik podwieszany są częścią broni, którą figura trzyma, więc
trzymanie karabinu jest trzymaniem obu. Zdania są dwa: puste ręce — `CPRED_HOLSTERED_REFUSAL`
(„dobądź ją (bez Akcji)”), inna broń w ręku — `CPRED_NOT_DRAWN_REFUSAL` („zamiana kosztuje
Akcję”). Pada je planer i slot paska (`option.notDrawn`: `holstered` / `swap`); wiersz karty ma
własne guziki „Dobądź” albo „Dobądź (Akcja)”.

**O tym, czy karta ataku ma guzik „Obrażenia", rozstrzyga serwer — klient tylko go rysuje (04.09).**
Serwer liczy `damages = (trafienie || obszar) && ammoDealsDamage(ammo)` i **nie wysyła
`damageNotation`**, gdy odpowiedź brzmi „nie" — komentarz przy tej linii mówi wprost
„no button, no notation, nothing to apply". Klient ma więc jeden warunek:
`attack.damageNotation !== undefined`. Warunek „trafił albo obszar" powtórzony po jego
stronie kosztował guzik z pustą kością na każdej karcie amunicji bez obrażeń z 16h (dym, gaz
łzawiący, hukbłyskowa, EMP, usypiająca). Nowa cecha ataku, która ma coś **odebrać** karcie,
odbiera to samo w tym jednym miejscu na serwerze, nie drugą gałęzią w `AttackControls.tsx`.

**Zdanie o tym, co się komuś stało, nie nosi id z pliku danych.** `describeAmmoFailure` wymaga
teraz etykiet (parametr obowiązkowy), a nazwy ran daje `criticalInjuryNames` w `shared`. Nowy
wołający, który zapomni podać nazw, zobaczy brak członu — nigdy `injury.head-uraz-oka`.

**Nowy punkt Celowania to `CPRED_AIM_POINTS`, a jego skutek — dwa miejsca w `sheets.ts`.**
Lista w `shared/systems/cpred/locations.ts` trzyma trzy cele Akcji Celowania (s. 170) i jest
źródłem dla etykiet, dla podpowiedzi na banerze i dla `hitLocationForAim` — to ona mówi, czy
trafienie liczy się przeciw pancerzowi głowy, czy ciała. **`CpredHitLocation` zostaje przy dwóch
wartościach i tak ma być**: noga i trzymany przedmiot mają pancerz ciała, więc trzecia lokacja
trafień byłaby pancerzem, którego nikt nie nosi. Skutek dokłada się w `applyDamageToSheet`
(karta postaci) **i** w `applyDamageToTokenHp` (statysta — tam może być tylko zdanie, bo nie ma
gdzie zapisać rany); rana nadana z celowania idzie w `injuryAimed`, a nie w `injury`, żeby
„Cofnij" zdjęło wszystkie trzy naraz, gdy ten sam strzał wylosował ranę **i** złamał nogę.

**Rana nadana z nazwy szuka się po tabeli i wyniku, nie po id.** `criticalInjuryAt(pool, 'body', 8)`
znajduje „Złamaną nogę", bo „ósemka w tabeli korpusu" to adres z podręcznika, a `id` powstaje
z polskiej nazwy przy imporcie i ginie, gdy MG przepisze wiersz w edytorze kompendium. Brak
wiersza jest **zdaniem na karcie**, nie cichym pominięciem połowy reguły.

**Cecha ataku, którą czyta dopiero rozliczenie obrażeń, jedzie kartą ataku — nigdy żądaniem
klienta.** Od 29.08 dotyczy to trzech pól: `ammo` (16g), `aimedAt` (s. 170) i `halvesArmor`
(s. 176). Droga jest jedna i cała: `planCpredAttack` wpisuje pole do `CpredAttackMeta`, meta ląduje
w `RollAttackMeta.system`, `readAttackContext` (`character-rolls.ts`) czyta je z **zapisanej**
wiadomości do `CpredRollRequest`, plan obrażeń przekłada je do `RollDamageMeta.system`,
a `realtime/damage.ts` odczytuje z powrotem do `SheetDamageRequest`. Powód jest ten sam za każdym
razem: „Zastosuj" klika się kwadrans po ciosie, kompendium mogło się w międzyczasie zmienić,
a klient nazywający własną przebijalność pancerza wybierałby, ile warta jest kamizelka celu.

**Skutek rany krytycznej, który dotyka _cudzego_ rachunku, jest liczbą na wierszu rany — nie
stałą w silniku.** `movePenalty` (14c), `actionPenalty` (14e), a od 29.08 `headDamageMultiplier`
(„Pęknięta czaszka" mnoży trafienia w głowę ×3, s. 188) i `conditionalPenalty` (liczba + warunek
słowami podręcznika). Silnik pyta o wartość przez `cpredHeadDamageMultiplier`
/ `cpredInjuryConditionalModifiers` w `statuses.ts` i **nie zna żadnej nazwy rany**, więc wiersz
napisany ręką MG działa dokładnie tak, jak drukowany. Nowe pole dopisuje się w **czterech**
miejscach naraz: `CriticalInjuryEntry`, `CpredCriticalInjuryRow`, `toCriticalInjuryRow`
(kopiuje ranę z kompendium na kartę) i `parse-manual.py`. Pominięcie `toCriticalInjuryRow`
oznacza pole, które istnieje w katalogu i nigdy nie dociera do rannego.

**Kara, której VTT nie umie sprawdzić, nie jest odejmowana — jest podawana.** `actionPenalty`
wchodzi do sumy rzutu (`cpredInjuryModifiers` → `sheetSituationModifiers`); `conditionalPenalty`
**nigdy** tam nie trafia, bo silnik nie wie, w której ręce jest broń („Strzaskane palce −4 do
Akcji wykonywanych tą ręką") ani czy ten Test wymaga mówienia („Złamana szczęka"). Kara stoi jako
chip przy ranie na karcie i jako guzik w oknie rzutu, który wpisuje liczbę do modyfikatora
sytuacyjnego. Błędne automatyczne −4 jest gorsze niż widoczne przypomnienie (decyzja MG z 29.08).

**Zdanie z tabeli ran o leczeniu** (`quickFix`, `treatment`) jedzie **na wierszu rany**, jak
każdy inny jej skutek: kopiuje je `toCriticalInjuryRow`, przepuszcza walidacja wiersza, a czyta
`cpredParseCare`/`cpredTreatmentOptions` w `treatment.ts`. Nowa droga leczenia (nowa Umiejętność
w zdaniu) dopisuje się **do jednej listy** `CARE_SKILLS` razem z odmianami, których podręcznik
używa; nigdzie indziej. Nie ma pola strukturalnego w kompendium — parser czyta prozę, żeby rana
wpisana ręką MG działała jak drukowana.

**Skutek rany czyta się przez `cpredActiveInjuries`, nigdy z listy wprost.** Od etapu 15 (Łatanie)
wiersz rany może być **załatany** (`patched`: kto i czym) — rana zostaje na karcie, a jej skutki
milczą do końca dnia (s. 223). Jeden filtr przepuszcza wszystkie odczyty **skutku**: kary płaskie
i warunkowe (`cpredInjuryModifiers`, `cpredInjuryConditionalModifiers`), blokadę Uniku, haki końca
tury (`cpredInjuryTurnEnd`), Test Przeżywalności (`injuryDeathSavePenalty`), mnożnik trafień
w głowę i karę do RUCH-u (`injuryMovePenalty`, `cpredMoveBudget`). Filtr siedzi **wewnątrz** tych
funkcji, więc dziesięć miejsc, które je wołają, nie musiało się zmienić — i nowe wywołanie też nie
będzie musiało. Lista na karcie jest celowo **niefiltrowana**: załatana ręka wciąż jest złamana
i karta ma to mówić.

**Droga leczenia rany to tryb, nie osobna ścieżka.** `CpredCareMode` (`quickFix` | `treatment`)
jedzie w żądaniu jako `treatMode` i w planie jako `mode`; która kolumna tabeli jest czytana,
rozstrzyga `cpredCareOptions`, a to, czy sukces zdejmuje ranę czy tylko ją ucisza —
`cpredCarePermanent` (trzy rany drukują „Łatanie trwale usuwa Efekt tej Rany" i wtedy łatanie
**jest** leczeniem). Serwer wypełnia `treatPermanent` sam, jak `treatDv`: klient nie obiecuje sobie
trwałego wyleczenia z minutowej łaty. Brak `treatMode` znaczy „Leczenie" — starszy klient robi to,
co robił. Reguła „można łatać samego siebie, nie można leczyć samego siebie" (s. 223) stoi w obu
warstwach: pacjent wypada z listy leczących u klienta, a serwer odmawia `SELF_TREATMENT`.

**Nowa droga ataku kończy się w `loadAttackFor` — i stamtąd wychodzi Celowanie (31.08).**
Uzbroić broń da się z kafla paska (`hudStore.activeWeapon`), z wiersza karty i z menu żetonu
(`attackStore.targeting`), a strzał w osłonę wraca jeszcze kartą odmowy — ale **każda** z tych
dróg kończy się jednym wywołaniem `loadAttackFor` w `attack-targeting.ts`. Dlatego to ono, a nie
żaden baner, otwiera przy kursorze wybór lokacji trafienia (`AimMenu`, warunek `mayAimShot`:
pojedynczy strzał w figurę). Nowa droga ataku dostaje Celowanie za darmo; droga, która by go nie
miała, musiałaby ominąć ładowanie kubka. Wybór **nie jest lepki** — nie mieszka przy uzbrojonej
broni, tylko przeładowuje kubek tym samym `AttackIntent` z dopisanym `aimedAt`. Adres, pod którym
staje okno, zostawia ten, kto zna ekran (`onTokenTarget` → `aimMenuStore.placeAt`); bez adresu
okno się nie pokazuje, bo strzał wywołany z czatu nie ma kursora.

**Broń na karcie powstaje z wpisu katalogu, nigdy z wolnego tekstu (31.08).** Wiersz musi nieść
`compendiumId` wpisu (`weapon.*`), bo dopiero on prowadzi do typu broni (`weapon-type.*`), a typ
niesie tabelę zasięgów — bez niej planer odmawia `UNKNOWN_WEAPON`. „+ Broń z katalogu" buduje
wiersz przez `purchasedSheetRow` w `shared/shopping.ts`, czyli tą samą funkcją, co zakup
i „Dodaj za darmo": łup, zakup i ręka MG mają być tym samym wierszem. **Dopasowania po nazwie nie
ma i mieć nie ma** — „Pistolet" pasuje do kilkunastu modeli i cicho przypina zły PT na każdym
dystansie. Wiersz bez wiązania mówi to sam (chip „⚠ Wskaż broń z katalogu" i wyszarzony „Atak"),
a wiązanie zostawia nazwę i uwagi użytkownika, biorąc z katalogu tylko liczby.

**Rana, której nikt nie wyrzucił, powstaje przez `namedCriticalInjuryRow` (31.08).** Gaz łzawiący,
granat hukowy, broniona strefa, Celowanie w nogę i „Nadaj ranę" w ręku MG **nazywają** wiersz
tabeli, zamiast go losować — więc rana nie niesie `rolled` (karta nie drukuje „2k6 = N", którego
nie było) i niesie `assigned`, z którego karta robi chip „nadana". Jedna funkcja w `shared`, nie
trzy kopie `delete row.rolled`: dokładnie dlatego, że kopia przy Celowaniu tę zasadę znała,
a dwie ścieżki wymuszonej porażki nie.

**Nowy dodatek do broni to wiersz kompendium, nie gałąź w kodzie (01.09).** `AttachmentEntry`
niesie `fit` („Pasuje do:" z podręcznika — lista Umiejętności, lista zakazanych, „musi liczyć
naboje") i flagi skutku (`slots`, `magazine`, `attackBonus`, `rangedBonus`, `ignoresObscurement`,
`blocksConcealment`, `secondary`, `exclusiveGroup`). Ta sama decyzja, co przy amunicji w 16g
i ranach krytycznych w 14e: MG wpisujący własny dodatek dostaje go egzekwowanego dokładnie tak,
jak drukowany, a kod walki nigdy nie uczy się słowa „bagnet". Każdą flagę trzeba **przepisać
ręcznie** w `toAttachmentProfile` — pominięta tam jest regułą, której mechanika nigdy nie zobaczy
(ta sama lekcja, którą zapisał `toAmmoProfile`).

**Kolumny tabeli magazynków siedzą na typie broni, nie na dodatku (01.09).**
`magazineExtended`/`magazineDrum` w `WeaponTypeDefinition`, bo tabela z s. 344 czyta się bronią:
jeden magazynek bębnowy, dziesięć różnych odpowiedzi. Dodatek mówi tylko, **którą kolumnę**
wybrać (`magazine: 'extended' | 'drum'`), a liczbę podaje `weaponMagazineWith`. Typ, którego
w tabeli nie ma, zostaje przy zwykłym magazynku — to uczciwa odpowiedź, nie zgadywanie.
Obie kolumny musiały trafić na białą listę `schema_fields` w `parse-manual.py` (umowa o nowym
polu typu broni).

**Druga broń doczepiona do wiersza to id typu broni, nigdy kopia jego liczb (01.09).**
`CpredAttachmentWeapon.weaponTypeId` (+ opcjonalny `magazine`), a pełny profil składa
`resolveAttachmentWeapon`. „Trzymaną oburącz broń można wykorzystać jako Granatnik z tylko jednym
granatem w magazynku" (s. 343) to cały profil granatnika z jednym zmienionym polem; skopiowanie
reszty zostawiłoby bagnet, którego obrażenia przestają się zgadzać z Lekką bronią białą, gdy MG
poprawi tabelę. Planer podmienia broń **raz**, w `planCpredAttack`, i od tego miejsca w dół każda
reguła (zasięg, zwarcie, tryby ognia, połowa pancerza) działa, bo dotyczy broni — nie dlatego,
że ktoś dopisał gałąź o podwieszanych.

**Magazynek broni podwieszanej jest jej własny (01.09).** `CpredWeaponRow.attachmentAmmo`
(id dodatku → naboje). Bez tego jeden granat kosztowałby dwadzieścia pięć naboi karabinowych:
`spendAttackCosts` czyta `meta.attachmentId` i pisze do właściwego licznika, `weapon:reload`
z polem `attachmentId` napełnia ten licznik za tę samą Akcję, a demontaż zabiera go z karty razem
z dodatkiem. Broń doczepiona przychodzi **załadowana** — nikt nie kupuje pustego granatnika,
a alternatywą jest wyrzutnia wymagająca Akcji, zanim w ogóle wystrzeli.

**Reguły montażu stoją po stronie odczytu, nie zapisu (01.09).** `attachmentIds` jest zwykłym
polem karty i jedzie `character:update` jak nazwa broni, więc gracz może tam wpisać trzy bębny
albo złącze smartguna na łuku. `fittedAttachmentsFor` sądzi listę **przy każdym odczycie**
(`attachmentMountProblem` wobec tego, co już zachowano): to, czego nie dałoby się zamontować,
po prostu nie daje nic. Sprawdzanie przy zapisie trzeba by powtórzyć w każdej ścieżce piszącej
kartę — tak jest jedno miejsce do zapomnienia, a karta, pod którą MG zmienił kompendium, leczy
się sama. Zdarzenie `weapon:attachment` zostaje mimo to, bo robi trzy rzeczy, których łata nie
policzy: przepisuje `ammoMax` z tabeli, przycina naboje przy demontażu i **odmawia** drugiej
kopii zdaniem, zamiast milczeć.

**Bonus dodatku warunkowany chromem pyta kartę przez `hasRequiredCyberware` (01.09).**
`requiresCyberware` niesie **nazwy** cyborgizacji, nie id — id powstają z polskich nazw przy
imporcie i giną, gdy MG przepisze wiersz (ta sama umowa, co przy ranach przez `criticalInjuryAt`
i broni Wsparcia w 30c). Dopasowanie na `trim().toLowerCase()`. Przez tę jedną funkcję idą oba
tory z podręcznika: +1 złącza smartguna („musisz być z nim połączony za pomocą złączy interfejsu
lub uchwytu podskórnego", s. 344) i odmowa strzału amunicją inteligentną („z powodów
bezpieczeństwa … nie wystrzeli", s. 347, kod `AMMO_NEEDS_CYBERWARE`). Do 23a modelu chromu nie
było, więc drugie z tych zdań stało jako proza na karcie.

**Kara „nie widzę celu" ma własny `kind`, żeby dało się ją zdjąć (01.09).**
`CPRED_OBSCUREMENT_KIND` w `environment.ts` zamiast `situational`: „Celownik noktowizyjny …
zmniejsza do zera modyfikatory ujemne za strzelanie do celu ukrytego w ciemności, dymie, mgle"
(s. 343), a noktowizor musi odróżnić chmurę od Trzymania — po polskiej etykiecie się nie
rozgałęzia. Kasowane są **wyłącznie ujemne** wiersze tego rodzaju i **kasowane**, nie
kompensowane plusem: podręcznik mówi, że kara przestaje istnieć, a „Dym −4 · Noktowizor +4"
na karcie byłoby teatrem arytmetycznym.

**Nowa droga ataku z drugiej broni kończy się `attachmentId` w żądaniu (01.09).**
`CpredAttackRequest.attachmentId` → `AttackIntent.attachmentId` → `AttackTargeting.attachmentId`;
podgląd u klienta i werdykt serwera rozwiązują dodatek **z tego samego katalogu**
(`resolveAttachmentWeapon`), więc bąbelek pod kursorem i karta na czacie nie mają jak się
rozjechać. Karta niesie `attachmentId` + `attachmentName`, bo jest czytana długo po strzale
i „czym to było" musi odpowiadać także po edycji kompendium.

**Tożsamość broni na pasku to wiersz PLUS dodatek (01.09, druga sesja).**
`weaponOptionKey(rowId, attachmentId)` w `hotbar.ts` — bagnet i karabin, w który jest wkręcony,
dzielą **ten sam** `rowId`, więc od chwili, w której pasek pokazuje broń podwieszaną, sam
`rowId` przestał być tożsamością. Klucza używają **cztery** miejsca i pominięcie któregokolwiek
zlepia dwie bronie w jedno pudełko: id slotu (`weapon:<klucz>:<tryb>`), id przeładowania
(`reload:<klucz>`), grupowanie panelu w `cpredHotbarGroups` i pamięć trybu ognia u klienta
(`fireModeKey` bierze **id grupy**, nie `weaponRowId`). Katalog dodatków wchodzi do
`hotbarSlotsFor` polem `attachments` i jest **opcjonalny**: kto go nie poda — jak tura bota —
dostaje pasek sprzed tej zmiany, czyli same bronie z karty.

**Nabój broni podwieszanej ma własne pole i własne wejście planera (02.09).** Magazynek dodatku
jest jego własny od etapu 31 (`attachmentAmmo`), a od 02.09 własny jest też **nabój**:
`CpredWeaponRow.attachmentAmmoId` (`id dodatku → id naboju`) i wejście planera
`secondaryAmmo`, rozwiązywane przez wołającego dokładnie tak, jak `ammo` — serwer w
`resolveWeaponRow`, klient w `planAttackPreview`. Bez obu naraz nie działa nic: samo pole karty
nie wystarczy, bo `planCpredAttack` **zerował** profil dla każdego strzału dodatkiem
(`firedWith ? null : weapon.ammo`), a samo wejście planera nie ma skąd wziąć naboju. Ładuje go
`weapon:reload` z `attachmentId` **i** `ammoId`; pasowanie idzie po **broni podwieszanej**
(`requireLoadableAmmo` z parametrem `against`), nigdy po broni, która ją niesie — karabin bierze
kule, a wiszący pod nim granatnik granaty. Demontaż zabiera dodatkowi **oba** pola.
Skutek, dla którego to powstało: bez tego z granatnika podwieszanego nie dało się wystrzelić dymu
ani gazu, czyli jedynej drogi, jaką podręcznik daje tym nabojom.

**Intencję uzbrojonego celownika buduje jedna funkcja.** `intentFromTargeting`
(`attack-targeting.ts`) obsługuje **obie** drogi: klik, który ładuje kubek (`loadAttackAtToken`),
i dymek, który wycenia strzał chwilę wcześniej (`TargetTooltip`). Wcześniej każda miała własną
kopię tego samego przepisywania i dymek zgubił w niej `attachmentId` — chmurka nad celem mówiła
„Militech Dragon", gdy baner i karta ataku mówiły „Bagnet". Pole dołożone do `AttackTargeting`
dopisuje się **tu**, nie u wołających; gałąź paska akcji czyta swoje pola z `HudActiveWeapon`.

**Kara z pancerza mieszka w `character.ts` i ma jednego liczącego (03.09).** Ciężki pancerz
zabiera podręcznikowo (s. 185) trzy rzeczy naraz: RUCH, REF i ZW. RUCH liczy `cpredArmorPenalty`,
Testy — `cpredArmorStatPenalty(armor, statId, statValue)`; **obie siedzą w
`shared/systems/cpred/character.ts`**, bo czytają je `rolls.ts` i `attacks.ts`, a `movement.ts`
importuje `rolls.ts` — postawienie ich w `rolls.ts` albo `movement.ts` domknęłoby cykl. Trzy
reguły funkcji, każda kosztowała test: bierze **jedną najgorszą sztukę**, nie sumę; pomija
zdjęty pancerz (`equipped === false`); i **nie schodzi poniżej zera** — Cecha 2 pod pancerzem −4
traci 2, nie 4, a wynik zerowy zwraca `0`, nigdy `-0`. Wchodzi jako **nazwany wiersz rozbicia**
(`CPRED_ARMOR_PENALTY_LABEL`, `kind: 'situational'`) wszędzie, gdzie rozbicie istnieje: Test
Cechy, Test Umiejętności, atak. Tam, gdzie rozbicia nie ma — **bierny PT Uniku i Inicjatywa** —
liczba wchodzi w sumę, a Inicjatywa dokleja ją do etykiety („Refleks (REF) 5 Pancerz −2"). To
świadomy kontrast z Człowieczeństwem, które obniża EMP **wewnątrz** własnej etykiety Cechy.

**Zacięcie broni to flaga wiersza karty i osobna Akcja (03.09).** Jakość broni (s. 244) jedzie
z **wpisu** kompendium, nigdy z typu broni: `ResolvedWeapon.quality` wychodzi z `resolveWeapon`
tylko wtedy, gdy nie jest `standard`. `excellent` dokłada wiersz rozbicia
`CPRED_EXCELLENT_ATTACK_BONUS` (+1); `poor` po Krytycznej Porażce zapala
`CpredWeaponRow.jammed` (`jamPoorWeapon` w `realtime/attacks.ts`). Zacięta broń **odmawia
zdaniem** (`CPRED_JAM_REFUSAL`, problem `WEAPON_JAMMED`) — z tego samego napisu korzysta pasek
akcji, wyszarzając wszystkie tryby ognia. Usterkę zdejmuje **własna Akcja**
(`CPRED_ACTION_CLEAR_JAM` + zdarzenie `weapon:clear-jam`), nie przeciążone `weapon:reload`:
RAW to dwie różne Akcje, a broń bez magazynka nie ma kafelka przeładowania, który dałoby się
pożyczyć. Trzy granice są celowe i pilnują ich testy: zacina się **broń niosąca**, nigdy
podwieszany dodatek (składa się go z **typu** broni, więc jakości nie ma), nigdy statysta (profil
bojowy nie ma wpisu katalogu), i nigdy Krytyczna Porażka **pominięta** (`critical.ignored`)
przez „Wyjście z opresji" Solo.

## statysta — Figura ostatystykowana i jej karta

- **Rany każdej karty jadą na żetonie, także pusta lista — `toTokenView` (18.11, 71h2, #88)** — `TokenView.injuries` niesie rany karty niezależnie od właściciela (do 71h2 tylko karty bez właściciela), a przy figurze z kartą klucz jest **zawsze**, bo klient scala widoki spreadem i brak klucza zostawiał wyleczoną ranę na ekranie. Klient bierze rany z żetonu, gdy **karty tej figury nie ma w sklepie** (`hud.ts`: `character ? [] : …`), więc gracz widzi w podglądzie figury rany postaci kolegi i leczy je `FigureInjuries` → `TreatInjury` z leczącym spośród **własnych** postaci; MG i właściciel opatrują na karcie. Nowe miejsce, które pokazuje cudze rany, czyta `token.injuries`, nie kartę.
- **Pełna karta NPC-a nie dostaje sześciu pól — `cpredStatistQuickFits` (14.11, 66e pkt 13)** — `false`, gdy karta ma pancerz spoza `STATIST_ARMOR_ROW_IDS` albo broń bez wiersza `STATIST_WEAPON_ROW_ID` (poza gołymi rękami): NPC z wzorca, z „Nowej postaci”, dopisany na karcie. Okno „Edycja tokenu” pokazuje wtedy zdanie i „📄 Otwórz kartę” zamiast `StatistProfileFields`, a zapis dalej woła `token:stat` z liczbami odczytanymi z karty — `applyStatistQuick` pisze z nich tylko PW z paska. Nowe pole szybkiego edytora, które ma sens także przy pełnej karcie, wymaga zmiany tej reguły, nie obejścia w oknie.
- **Szybki edytor pisze tylko zmienione grupy — `applyStatistQuick` (07.11, 66e pkt 1)** — porównuje odesłane pola z `statistQuick(data)` i zostawia na karcie nietknięte grupy, które wróciły bez zmian: blok statystyk (`skillLevel`, `combatValue`, `noBulletDodge`, `hpMax`), Umiejętności (`skills`, `evasion`), broń (pięć pól broni) i pancerz (`armorSp`). Cechy i `hpCurrent` pisze zawsze (odczyt jest bezstratny). Powód: `statistQuick` jest stratne — NPC z Kevlarem z wzorca odsyłał „Pancerz 7” i dostawał wiersze statysty na głowę i korpus oraz `weaponSkill: 0` przy każdym zapisie okna „Edycja tokenu”. Pełny zapis dla karty, która dopiero powstaje, to prywatne `writeStatistQuick` (`createStatistSheet`). Nowe pole edytora dopisuje się do jednej z grup w `applyStatistQuick` (albo własnej), nie do ślepego zapisu.
- **Losowy NPC z Roli: `cpredRandomNpc` (`systems/cpred/npc.ts`, 10.10, etap 49b)** — dane to `CpredCreationData.streetrat` (pakiety Ulicznika w `creation.json`, sekcja przepisana ręką z s. 86–87 i 98, `parse-creation.py` przenosi ją bez zmian jak `roleKits`). Wiersz Cech z 1k10, Umiejętności z tabeli Ulicznika + `CPRED_NPC_RANDOM_SHIFTS` przesunięć tylko między Umiejętnościami tej samej ceny (koszt 86 i widełki 2–6 zostają), alternatywy „lub” losuje ten sam RNG, `null` w slocie = granat (amunicja, poza decyzją MG). Serwer: `creation:random-npc` (tylko MG) rzuca i oddaje statblok, karta `gmroll` przez `publishRoll`; kartę zakłada dopiero `character:create`. Nowa rzecz z pakietu Roli (amunicja, sprzęt) to nowe pole `CpredNpcInput` + gałąź w `cpredNpcSheet`, nie drugi tor zakładania karty.
- **Wzorzec statysty i jego kopie (10.10, etap 49a)** — `Character.template` (wzorzec, tylko bez właściciela) i `Character.templateId` (kopia). `token:create` z kartą-wzorcem zakłada kopię (`createTemplateCopy` w `realtime/tokens.ts`, numer z kart całej kampanii przez `nextTokenCopyName(…, 1)`) i stawia figurę na niej — wzorzec na mapę nie wchodzi. `token:duplicate` kopii przenosi `templateId`. Figura kopii zabiera kartę bez pytania (`askAboutFigureCard`). Nowa droga stawiania figury z karty idzie przez `token:create`, nie własne `character:create` + `token:create`.
- **Statblok z okna „Nowa postać” → karta: `cpredNpcSheet` (`systems/cpred/npc.ts`, 10.10, etap 49a)** — wejście naprawia `sanitizeNpcInput`, broń i pancerz to `purchasedSheetRow` (te same wiersze co „Dodaj za darmo”), pancerz na miejscu wskazanym przez MG, PW wydrukowane do `statBlock.hpMax`. Serwer (`npcSheetFrom` w `characters.ts`) bierze wpisy kampanii przez `campaignEntry` i przepuszcza kartę przez `parseCharacterData`. Rdzeń niesie statblok jako nieprzejrzane `CharacterCreatePayload.npc`.
- **Rzut kreatora MG to `gmroll` (10.10, etap 49a)** — `publishRoll` w `realtime/creation.ts` wybiera rodzaj wiersza po roli autora; nowy rzut kreatora idzie przez `publishRoll`, nie własny `chatMessage.create`.
- **Rzut figury bez karty** — `RollSource` w `character-rolls.ts` (bliźniak `AttackSource`); statysta wchodzi przez `sheetFromCombatProfile`, o gałąź pyta **tylko to, co pisze**, a adres strzelca niesie `CpredAttackMeta.attackerTokenId` wypełniane na serwerze. Przez `character:roll` statysta rzuca wyłącznie na obrażenia.
- **Statysta nosi rany** w `CpredCombatProfile.criticalInjuries` (pole opcjonalne); `combatProfileSheet` podaje je syntetycznej karcie, więc reguły działają bez gałęzi „czy to statysta". Żeton bez profilu dostaje samo zdanie.
- **Umiejętność figury bez karty** — `CpredCombatProfile.skills` (id → poziom), wpisana liczba to **cały** modyfikator (Cechy idą do zera), rzucać wolno tylko tym, co na liście (`combatProfileRollableSkills`). Sufit to `STATIST_SKILL_LEVEL_MAX`, nie limit karty.
- **Znacznik o cudzych ranach orzeka o WIEDZY, nie o jej braku** — `observedWoundState({ hp, statuses })` w `damage.ts` ma trzy wartości (`healthy` / `wounded` / `unknown`), bo cudze PW nie opuszczają serwera. „Bez ran" wolno napisać **tylko** przy `healthy`; naklejki ran są dowodem rany, ale ich brak nie jest dowodem zdrowia (Lekko ranny naklejki nie ma).
- **Rany figury** jadą publicznie (`TokenView.injuries`; od 71h2 także karty gracza, patrz góra sekcji), reszta karty zostaje prywatna; klient czyta cudze rany **tylko** z tego pola.
- **Figura ostatystykowana MA KARTĘ** — `Token.combatProfile` nie istnieje od 38a, a w silniku zasad nie ma gałęzi „to statysta". Kółko z paskiem PW i bez karty ma własny, chudy tor: same PW, żadnego pancerza, żadnych ran.
- **Wartość bojowa, zakaz uniku, wydrukowane PW i poziom broni to `statBlock`** — cztery liczby, których karta sama by nie utrzymała. **Nie jest to kategoria karty**: nazwanemu NPC-owi wolno je mieć tak samo.
- **Maksimum PW karty to `cpredSheetHpMax(data)`** (od 59a z BC po wszczepach — widok bez `cyberware` liczy bez nich), stan ran to `cpredSheetWoundState(sheet)`, próg na karcie `cpredSheetSeriousWoundThreshold`; `hpMax(data.stats)` i `woundState(hp, stats)` zostają **wyłącznie** kreatorowi, który karty jeszcze nie ma. Do 12.09 łamały to Testy, PT Ustabilizowania, targowanie, kubek i karta (patrz `kosci`).
- **Wartość bojowa wchodzi do liczb w jednym miejscu: `sheetForRoll`** — tam, gdzie do 38a wołało się `sheetFromCombatProfile`, i nigdzie indziej. Umiejętność wpisana na karcie wygrywa z poziomem broni.
- **Sześć pól menu figury pisze `token:stat`**, nie `token:update`: karta i podpięcie powstają jednym zdarzeniem. `applyStatistQuick` nie rusza niczego poza tymi polami.
- **Karta ginie z figurą tylko na pytanie** i tylko gdy nie ma właściciela ani innej figury pod sobą; kopia figury MG dostaje **własną** kartę, kopia figury gracza zostaje bez podpięcia.
- **Karta jedzie też do właściciela FIGURY**, nie tylko karty — inaczej gracz sterowałby gangerem, którego statystyk nie widzi.
- **Cecha zero jest legalna na karcie (`CPRED_SHEET_STAT_MIN`), ale nie w kreatorze** — figura z Wartością bojową ma wyzerowane REF, ZW i SW, żeby rozbicie rzutu nie doliczyło Cechy dwa razy.

---

**Figura bez karty rzuca przez `RollSource`, a jej adres niesie karta ataku** (naprawa 26.08).
Statysta jest „kartą postaci uszytą na jedną walkę" (`systems/cpred/statist.ts`) i tak wchodzi
do każdej mechaniki: `sheetFromCombatProfile` daje `CpredCharacterData`, więc planer, rozbicie
i karta na czacie **nigdy nie dowiadują się, że statyści istnieją**. Nowe wejście do mechaniki
dokłada się dwoma krokami, oboma po istniejącym wzorcu:

- **na serwerze** — union `kind: 'character' | 'statist'` (`AttackSource` w `attacks.ts`,
  `RollSource` w `character-rolls.ts`). Gałęzi pyta **wyłącznie to, co pisze**: Szczęście,
  Test Przeżywalności, Ustabilizowanie, magazynek. Wszystko, co tylko czyta, bierze `source.data`
  i nie zagląda głębiej. Odmowy reużywają kodów ścieżki z kartą (`CHARACTER_NOT_FOUND` dla
  cudzej figury), żeby tablica błędów u klienta nie rosła o drugie słownictwo na tę samą
  odpowiedź;
- **na karcie** — adres figury jedzie w `CpredAttackMeta` i jest **wypełniany na serwerze**
  (`buildAttackMeta`), nigdy przyjmowany od klienta. `attackerTokenId` powstał dokładnie
  dlatego, że go nie było: klient szukał strzelca po wierszu broni, a statysta nie ma karty,
  w której ten wiersz by leżał — więc przycisk „Obrażenia" po prostu nie istniał.

Statysta rzuca przez `character:roll` **tylko na obrażenia** (`STATIST_CANNOT_ROLL_THIS`).
Nie z ostrożności: jego atak ma `attack:roll`, jego Unik `attack:evade`, a Szczęścia i Testu
Przeżywalności nie ma gdzie zapisać. Nowy rodzaj rzutu dla figury bez karty dostaje własne
zdarzenie albo rozszerza tę listę świadomie.

**Znacznik o cudzych ranach mówi o wiedzy, nie o zdrowiu (12.09).** `tokenStore` kasuje `hp`
każdego żetonu, którego gracz nie jest właścicielem — i słusznie, bo serwer tych liczb nie wysyła.
Brak danych łatwo jednak zamienia się w twierdzenie: `hp === null` dawało w `StabilizePicker`
`wounded === false`, czyli znacznik **„bez ran"** przy każdej cudzej figurze, także przy konającej.
Lista, która istnieje po to, żeby wybrać konającego, ogłaszała graczowi, że nikt nie jest ranny.

`observedWoundState({ hp, statuses })` (`systems/cpred/damage.ts`) zwraca **trzy** wartości, i to
jest cała poprawka: PW wygrywają, gdy są; bez nich czyta się publiczne naklejki ran
(`CPRED_MANAGED_WOUND_STATUS_IDS`), a gdy i one milczą — `unknown`, przy którym nie pisze się nic.
Naklejki pokrywają tylko dwa dolne progi, więc ich brak **niczego nie dowodzi**: Lekko ranny
naklejki nie ma. Nowy widok, który chce powiedzieć coś o cudzych ranach, pyta tę funkcję.

**Statysta nosi rany krytyczne od 29.08 — profil bojowy to nie „karta uboga w pola".** Etap 16b
świadomie zostawił rany poza `CpredCombatProfile` („to opisuje osobę z historią"); powód przestał
być prawdziwy, gdy 16h i 26f zaczęły rany **nadawać z zasady**. Rany siedzą w
`CpredCombatProfile.criticalInjuries` (pole opcjonalne — nietknięty profil ma się serializować
bajt w bajt tak, jak w 16b), a `combatProfileSheet` podaje je syntetycznej karcie, więc
`cpredInjuryDodgeBlock` i `cpredInjuryModifiers` działają bez jednej gałęzi „czy to statysta".
Żeton **bez** profilu nadal dostaje samo zdanie na czacie: nie ma gdzie zapisać.

**Figura bez karty ma rany w profilu, a Umiejętności — na osobnej liście (31.08).**
`CpredCombatProfile.skills` (id → poziom) jest odwrotnością jednej liczby `skillLevel`: tamta
należy do broni i milczy o wszystkim innym, ta mówi „ta figura umie **to**, i tyle". Wpisana
liczba jest **całym** modyfikatorem — `combatProfileSheetForSkill` zeruje wtedy Cechy, bo Wartość
bojowa „reprezentuje sumę Cechy i Umiejętności" (s. 158) i doliczona INT policzyłaby ją drugi raz.
Wolno rzucać wyłącznie Umiejętnością z tej listy (`combatProfileRollableSkills`; reszta wraca
`STATIST_CANNOT_ROLL_THIS`), a rzut idzie przez `character:roll` z `attackerTokenId` — tym samym
adresem, którym statysta rzuca na obrażenia. Sufitem poziomu jest `STATIST_SKILL_LEVEL_MAX`,
nie `SKILL_LEVEL_MAX`: dziesiątka ogranicza Umiejętność postaci, a nie Wartość bojową.

**Rany figury bez karty jadą do klienta publicznie, reszta profilu nie (31.08).** `TokenView.injuries`
stoi obok `statuses`, a nie w prywatnej połówce z `combatProfile`: przy stole widać, że ktoś ma
odciętą dłoń, a Medyk gracza ma mieć co załatać — natomiast broń, pancerz i Wartość bojowa to
rzeczy, których gracz uczy się, dostając w twarz. Rdzeń VTT niesie blob (`TokenInjuryRow`),
wyjmuje go z profilu warstwa systemu (`readSheetTokenInjuries` w `sheets.ts`, obok
`readSheetFearedTokens`), a klient czyta rany figury bez karty **wyłącznie** z tego pola —
`combatProfile.criticalInjuries` zostaje dla mechaniki serwera.

**Figura ostatystykowana MA KARTĘ POSTACI — `Token.combatProfile` nie istnieje (05.09, etap 38a).**
Umowa etapu 16b („statysta nie jest osobą, jego liczby siedzą w kolumnie JSON żetonu") została
**cofnięta** decyzją MG. Od 38a każdy ganger, funkcjonariusz Wsparcia, Demon i wieżyczka mają
prawdziwy rekord `Character` — stoją w rosterze obok Vex, otwierają się jak każda karta i mają
zwykły ekwipunek. W silniku zasad **nie ma już ani jednej gałęzi „to statysta"**: `AttackSource`
ma jedno ramię, `cpredWeaponOptions` czyta wiersze karty, obrażenia jadą przez
`applyDamageToSheet`, a rana zapisuje się przez `applyForcedFailureToSheet`. Kółko z paskiem PW
i **bez** karty nadal istnieje (rdzeń VTT sprzed CP RED) i ma własny, chudy tor: same PW, żaden
pancerz, żadne rany — bo nie ma ich gdzie zapisać.

**Trzy liczby, których karta sama by nie utrzymała, mieszkają w `statBlock` (05.09, etap 38a).**
`CpredCharacterData.statBlock` (`shared/src/systems/cpred/statblock.ts`) trzyma **Wartość bojową**
(„suma Cechy i Umiejętności", s. 158 — sięga 16, a Umiejętność karty ma sufit 10), **zakaz uniku
przed pociskami** (s. 158) i **wydrukowane PW** (C-SWAT ma 35 przy BC 4, z Cech wyszłoby 20) oraz
**poziom broni** (`weaponSkill`). `null` na karcie postaci. **To nie jest kategoria karty** — MG
odrzucił 05.09 znacznik odróżniający statystę w rosterze; to trzy liczby z podręcznika, które
nazwanemu NPC-owi wolno mieć tak samo.

**Maksimum PW karty to `cpredSheetHpMax(data)`, nigdy `hpMax(data.stats)` (05.09, etap 38a).**
Ta sama umowa co `cpredEffectiveStats` z etapu 39, w drugim obszarze: `hpMax` liczy z BC i SW
i zostaje **wyłącznie** dla kreatora, który karty jeszcze nie ma. Wszystko, co dostaje kartę,
czyta `cpredSheetHpMax` — inaczej `normalizeCharacterData` ścina funkcjonariuszowi piętnaście
punktów przy pierwszym zapisie, a próg poważnej rany wypada w złym miejscu. Stan ran karty liczy
`cpredSheetWoundState(sheet)`, nie `woundState(hp, stats)`.

**Wartość bojowa wchodzi do liczb w JEDNYM miejscu: `sheetForRoll` (05.09, etap 38a).**
`cpredSheetRollSheet(data, skillId)` zeruje Cechy i podstawia Wartość bojową (albo poziom broni
z `statBlock.weaponSkill` pod Umiejętność, której karta sama nie wymienia). Woła się je tam, gdzie
do 38a wołało się `sheetFromCombatProfile` — przy ataku, przy biernym PT Uniku i przy Teście
figury — i **nigdzie indziej**: karta _zapisana_ trzyma to, co wydrukowano, a nie to, co z tego
wychodzi w rzucie. Umiejętność **wpisana** na karcie wygrywa z poziomem broni, bo to deklaracja MG.

**Sześć pól menu żetonu pisze `token:stat`, nie `token:update` (05.09, etap 38a).**
Jedno zdarzenie zakłada kartę **i** podpina ją do figury (albo poprawia tę, którą figura ma) —
trzy kroki z trzema okazjami do zerwania zostawiłyby figurę bez karty albo kartę bez figury.
Szybkość z 16b zostaje: MG nadal wpisuje sześć liczb, a nie wypełnia karty. Projekcję w obie
strony robią `statistQuick` i `applyStatistQuick` (`statist.ts`) — i **`applyStatistQuick` nie
rusza niczego poza tymi polami**, bo ta sama figura bywa edytowana raz szybkim polem, a raz pełną
kartą.

**Karta ginie z figurą tylko na pytanie, i tylko gdy nie ma po niej kto płakać (05.09, etap 38a).**
Bez znacznika w bazie serwer nie ma po czym poznać, którą kartę skasować — więc pyta klient
(`figure-cards.ts`), a serwer sprawdza jeszcze raz dwa warunki: karta **bez właściciela** i **bez
innej figury** pod sobą. Karta gracza nie ginie nigdy, choćby klient poprosił. Ta sama reguła
rządzi klonowaniem: kopia figury MG dostaje **własną** kartę (inaczej dwa żetony dzieliłyby jedne
PW), a kopia figury gracza zostaje bez podpięcia, jak od etapu 35.

**Karta jedzie też do właściciela FIGURY, nie tylko do właściciela karty (05.09, etap 38a).**
Trzecia droga w `character-io.ts`, dopisana dlatego, że zniknął profil bojowy: gracz, któremu MG
oddał gangera, dostawał jego liczby w prywatnej części żetonu, a teraz mieszkają one na karcie.
Bez tego sterowałby figurą, której statystyk nie widzi, a podgląd rzutu liczyłby się z niczego.

**Cecha zero jest legalna na karcie, ale nie w kreatorze (05.09, etap 38a).**
`CPRED_SHEET_STAT_MIN` to 0, `CPRED_STAT_MIN` zostaje jedynką. Powód jest jeden: figura
z Wartością bojową ma **wyzerowane** REF, ZW i SW, żeby rozbicie rzutu nie doliczyło Cechy drugi
raz („Broń długa 14", bez Cechy). Walidator karty odrzucał wtedy całą mapę Cech i figura wracała
jako przeciętny człowiek po pięć — błąd znaleziony przy pierwszym uruchomieniu testów 38a.

## karta — Karta postaci: układ, panele, pola

- **Karta postaci mieszka w `components/sheet/`, a `CharacterSheet.tsx` to samo okno (22.12, etap 92h)** — strona albo sekcja ma własny plik (`FrontPage`, `IdentityColumn`, `GearTab`, `ChromePage`, `LifepathPage`, `AnimalPage`…), wspólne propsy to `TabProps` (`tab-props.ts`), a nową sekcję stawia się w pliku i woła ze strony. **Zapis pola** idzie przez `saveData(łata, klucz)` z `useSheetSaves` (`sheet-window-state.ts`: walidacja i zdania w pasku „issues”), usunięcie przez `useAskRemoval` i `latestData` (`ask-removal.tsx`), rzut z wiersza przez `useStartRoll` (`start-roll.ts`). **Broń:** `useWeaponDesk` (`weapon-desk.ts`) liczy raz na pas to, co wspólne (wpis z katalogu, zapas, ręce, celownik), `weaponRowFacts` to, co wiadomo o wierszu, a `WeaponRow.tsx` ma komponent na komórkę; nowa cecha broni idzie do `weaponRowFacts`, nie do JSX. **Pancerz:** `ArmorRow.tsx` z `WornArmorRow` (trzy miejsca wydruku) i `SpareArmorRow` (reszta), wspólne kawałki obok. **Rana:** `InjuryRow.tsx`. PW, próg i Przeżywalność postaci i psa to jedno `HitPointPools`. Usługa karty NPC-a (leczenie, naprawy) to `ServiceSwitch` w `GearTab`. Test, który czyta kartę jako tekst, bierze ją przez `componentSource('CharacterSheet')`. Czy karta robi to samo, mówi `40-odpornosc/t92-karta-postaci` (pułapki `testy`).
- **Chrom i czipy z plecaka na karcie postaci: `chrome-backpack-ui.ts` + `BackpackChrome.tsx` + `chromeClinicStore.focus.itemId` (12.12, etap 84d)** — jedno źródło klasyfikacji wierszy Wyposażenia (`classifyBackpackChromeRow` / `backpackChromeItems` w `chrome-backpack-ui.ts`: `'chip' | 'implant' | 'dirty'`, `skillChip`, `recordedSkillId`, `chipRefusal`, `chipBlockShort`, `labourPrice`, `icon`) karmi oba miejsca karty: `BackpackChromeRowControls` w `below` tabeli `GearTab` (Plecak) i `ChromeBackpackBar` („W plecaku (czeka na montaż)”, `data-testid="chrome-backpack"`) stojący nad sylwetką w `ChromePage` (obok `.cp-chrome-head` z `? Poradnik` otwierającym `helpStore.openTab('chrome')`). Czip „Bez operacji” wkłada się stąd przez `sendCyberwareAction({ action: 'install', payment: 'installOnly', skillId })` (dla nagranego Czipu Umiejętności z `row.skillId` bez `ChipSkillPicker`, dla pustego z wyborem); przy odmowie gniazd (`MISSING_FOUNDATION` / `NO_CHIP_SOCKET` / `CRITICAL_INJURY`) przycisk gracza jest wyszarzony z krótkim powodem obok, u MG aktywny. Czyste i brudne wszczepy przy stojącym obok Medyku (`useSurgeonNear`) otwierają `ChromeClinicWindow` z `focus.itemId` (`chromeBackpackItemId` = `gear:<entryId>` na `backpack`, `chromeCleanItemId` = `clean:<rowId>` na `clean`; `chromeClinicFocusItemId` zachowuje zgodność z `focus.rowId` dla `remove:`), a bez Medyka MG dostaje `W Kompendium →` (`setBuyTarget(characterId)` + `reveal(entryId)`). `ChromeClinicWindow` zeruje starą ofertę przy zmianie Medyka/pacjenta i trzyma `loadingOffer`, więc dynamiczna zakładka `clean` nie spada przed odpowiedzią `chrome:offer`. W `sheet.css` select `ChipSkillPicker` w tabeli Plecaka nosi prefiks `.sheet-window .cp-chrome-chip-actions .chip-skill-picker select` (wygrywa z `.sheet-gear .cp-table select`) wraz z własnym `:hover:not(:disabled)`.
- **Strona „Cyborgizacje” to okna sylwetki, a jedynym edytorem wszczepu jest panel szczegółów — tabeli nie ma (03.12, etap 76c)** — `CyberwareBody.tsx` rysuje okna z `cyberwareBodyWindows` (kratki: ikona i krótka nazwa, wolne z „+”, odnośniki z pomiaru `useLeads`), `CyberwareDetails.tsx` trzyma miejsce na ciele (`bodySlotsForRow`), uwagi, czip Umiejętności, `ItemUpgrade`, „Usuń wszczep” i opis z Kompendium; pule (`CyberwarePools`) i terapia MG stoją nad sylwetką, całość w `HudTipLayer`. Nową czynność na wszczepie dokładasz do panelu szczegółów, nie do okna. „+” woła `useCompendiumStore.startCyberwareInstall(characterId, spot)`: boczny panel przeskakuje na Kompendium (`installTarget.nonce` w `SidePanel`), lista filtruje się `cyberwareFitsSpot` (`shared`), pasek „Montaż: … ✕” (`InstallTargetBar`), a `install`, prośba o operację i „Dodaj za darmo” niosą `bodySlot` z `cyberwareSpotBodySlot`. Nowa droga montażu z Kompendium też musi go przekazać. Odmowa gniazd przy montażu z „+” mówi, gdzie („W prawej cyberręce nie ma wolnych gniazd”, 76d): `cyberwareErrorText(code, bodySlot)` i `surgeryErrorText(code, bodySlot)` w `socket/chrome.ts` wołają `cyberwareInstallRefusalMessage` — tę samą funkcję, którą pisze karta czatu. **E2E `54-cyborgizacje/t76-sylwetka`** czyta okno po `data-cw-window`, licznik z `.cw-head-count`, kratki po `aria-label` („Pazury — Prawa cyberręka”, „…, 2 gniazda”), panel jako `region` „Szczegóły: …”, a opis porównuje z magazynem `compendium` haka E2E (treść podręcznika nie idzie do repo) — zmiana tych napisów to zmiana testu.
- **Czynność, którą serwer rozstrzyga z karty zapisanej, czeka na autozapis — `characterSaved(characterId)` (15.11, etap 71d1, G40)** — `flushCharacterSave` śle bufor od razu, a `characterSaved` czeka na potwierdzenie (najwyżej 5 s); handlery serwera nie czekają na siebie, więc samo `flushCharacterSave` przed zdarzeniem nie gwarantuje kolejności zapisu. Woła ją `craftPharmaceutical`; nowa czynność czytająca świeżo klikniętą liczbę karty — też.
- **„Ekwipunek” to „Używane” nad „Plecakiem” — miejsce na karcie mówi, co jest w użyciu (03.11, zlecenie MG, wzór z cRPG)** — `GearTab`: sekcja `.cp-loadout--equipped` (czerwony brzeg i podkład) ze slotami „Ręce” (`WeaponStrip scope="hands"`: broń z `cpredDrawnWeapons` + gołe ręce, „Schowaj (Akcja)” / „Upuść”, pusty slot pisze, gdzie szukać broni), „Na sobie” (`ArmorStrip scope="worn"`: trzy sloty wydruku i „Pod spodem” — noszone słabsze, z „Zdejmij”) i „Sprzęt w użyciu” (`GearInUse`: zapalona latarka, podłączony egzoszkielet — `cpredGearInUse`); pod nią `.cp-loadout--pack` „Plecak”: `WeaponStrip scope="pack"` (z „Dobądź”, granat z plakietką „pod ręką”, „+ Broń z katalogu” MG), `ArmorStrip scope="pack"` (zdjęte, „Załóż”), tabela wyposażenia **bez wierszy w użyciu** (zapis przez `withRowsInUse`, które wkłada je z powrotem na ich miejsca), dawki, sprzęt z premią. Rzecz zmienia sekcję tylko czynnością (`weapon:draw`, `equipped`, `lit`, `connected`) — **nowy stan „w użyciu” dopisuj do obu sekcji naraz** (filtr `scope` i `cpredGearInUse`) oraz do `cpredInventoryView` (znaczek w „Wymianie”, umowa na górze `ekwipunek`). Pas `.cp-arsenal` i komponent `Arsenal` zniknęły; dwie kolumny od 1350 px niesie `.cp-loadout`.
- **Usunięcie przedmiotu z karty pyta w oknie karty, kosz to `RemoveItemButton` (24.10, zlecenie MG)** — broń, pancerz (oba stoły) i wyposażenie w „Ekwipunku” usuwa `useAskRemoval()(nazwa, usuń, ilość?)`: pytanie `ConfirmDialog` (`components/ConfirmDialog.tsx`, wydzielone z `CreatorDialog` kreatora — fokus na „Anuluj”, `Tab` w środku, `Esc` i klik w tło zamykają) montuje się na `<section>` okna przez `SheetAskContext`, nie w przewijanym `.sheet-body`. Funkcja usuwania liczy listę **w chwili „Usuń”** (`latestData` / `rowsNow`), nie z chwili pytania. Kosz: `.cp-remove` — czerwona sylwetka `hud/trash-can.svg` na tle komórki (**bez czarnego kwadratu**, decyzja MG), pod kursorem czerwone pole ze ściętymi rogami. Czynności pancerza to plakietki z napisem (`small-button`), nie znaki: „Zdejmij” / „Załóż” / „słabsza” stoją **pod nazwą sztuki, wcięte do ikony** (`.armor-wear`), jak „Dobądź” pod nazwą broni; +1 OB, Prowizorka i kosz zostają w kolumnie czynności. Nowy przedmiot do usunięcia na karcie bierze ten sam kosz i to samo pytanie.
- **Szeroka karta rozkłada się w kolumny, a szerokość kolumn tabel to procenty (10.10)** — pas „Broń i pancerz” (`.cp-arsenal`) to siatka: od 1350 px kontenera pancerz stoi obok broni; wiersze paneli Zdolności (`.cp-ability-card`) i Awansu (`.cp-advance`) idą w kolumny ~30 rem, lista Umiejętności Awansu od 1100 px łamie się kolumnami wielołamowymi bez `max-height`. Kolumna „Atak”, „Pancerz” i nazwa w Wyposażeniu mają szerokość w `%`, nigdy w `rem` (rem w tabeli `auto` to minimum kolumny i wypycha tabelę poza wąskie okno).
- **Widok karty niesie `revision`; starszy od posiadanego klient odrzuca (02.10, #49)** — kolumnę `Character.revision` podbija **rozszerzenie klienta Prismy w `db.ts`** przy każdym `update`/`updateMany`/`upsert`, więc handler nic nie dopisuje (i nie może zapomnieć). `characterStore` sprawdza numer w `applyUpsert`, w acku (`endSave` bierze nowszy z acku i cienia) i w `applySync` — poza pierwszą synchronizacją po połączeniu, która bierze bazę w całości (kopia przywrócona przy zatrzymanym serwerze ma mniejsze numery). Nowy sposób zapisu karty z pominięciem klienta Prismy (surowy SQL) musi podbić numer sam.
- **Karta czekająca na MG jest u właściciela wyłączona jednym `<fieldset disabled>` (`.sheet-lock`, 25.09)** — owija treść wszystkich czterech stron wewnątrz `.sheet-body`; zakładki i ✕ są poza nim. Nowa kontrolka karty musi być `<button>`/`<input>`/`<select>`, żeby blokada ją objęła — `onClick` na `<span>` przeszedłby obok. Warunek (`!isGm && !playReady && właściciel`) jest lustrem `refuseAwaitingGm` na serwerze.
- **Panel karty, do którego da się skoczyć z zewnątrz, nosi `data-sheet-panel`** — `characterStore.focusPanel(id, zakładka, panel)` otwiera kartę, przełącza zakładkę i podświetla go; okno kasuje żądanie po obsłużeniu, inaczej wracałoby przy każdym otwarciu karty. Pas „Po kreatorze zostało” (`.cp-readiness`) stoi pierwszy w siatce strony pierwszej i znika, gdy nie ma czego powiedzieć.
- **Okno „na papierze” to klasa `sheet-window--paper`** (karta postaci i kreator; edytor botów i okna Sieci celowo nie) — przestawia chrom na papier (`theme.css`), kładzie wytarcia jako `::after` jedynego dziecka `.sheet-body`, a pęknięcia jako tło czerwieni na końcu `sheet.css`. Nowy przyklejony albo stały element nad przewijaną treścią dostaje własne `::after` i `z-index` wyżej; nic ciemniejszego od papieru (decyzja MG).
- **Wielkość liczby na karcie ustawia się z prefiksem `.sheet-window`** — skóra przełącznika (`.sheet-window .cp-step`, 0-2-0) niesie `font: inherit`, więc goła klasa pola (0-1-0) przegrywa kaskadę i liczba zostaje przy 16 px. Cechy: `.cp-stats { align-self: stretch }` + `.cp-stat { flex: 1 }` ciągną kolumnę na całą stronę, a wąskie okno ma **własny** blok `@container` **pod** regułami bazowymi.
- **Lista czytana z serwera odświeża się na STEMPEL karty, nie na liczbę, która ją opisuje** — rejestry (awansów z 29a, eurodolców z 23b) czyta `useEffect` na `[characterId, open, savedAt]`, gdzie `savedAt` to `character.updatedAt`. Saldo wyprzedza żądanie (optymistyczna łata), a warunek `history === null` gubi wiersze dopisane przez MG. Strażnik: `advancement-history.test.ts`.
- **Liczbę na karcie i w oknach gry zmienia się strzałkami, nie wpisywaniem** — `NumberStepper` (wartość jako napis, strzałki w pionie przy niej, przytrzymanie powtarza); skóra z kontekstu: pole z ramką w oknie, płaski napis na karcie. Wpisywane zostają liczby >99 (PD, ILOŚĆ, PW tokenu, eurodolce, edytory) **oraz pola, w których puste znaczy coś innego niż zero** (OB celu, inicjatywa, generator sieci, sztuk w ekwipunku).
- **Nowy panel Zdolności Roli dopisuje się do `ROLE_ABILITY_PANEL_IDS`** — pas „Zdolność Specjalna” idzie przez całą szerokość siatki strony pierwszej (`grid-column: 1 / -1`), jak „Broń i pancerz”; w kolumnie tożsamości (15 rem, nierozciągalna) panele stać nie mogą.
- **Panel Zdolności Roli mieszka w kolumnie 15 rem** (`.cp-identity`) i w pasku akcji (`.hud-form`) — obie wąskie i obu nie da się rozciągnąć. Nazwa idzie własną linią (`.awareness-name { flex: 1 0 100% }`), a guzik z napisem ma `min-width`, nie `width`.
- **Odmowa zapisu karty** — `characterStore.serverViews` (cień widoku serwera) przywraca kartę, gdy nic nie jest w locie, a `saveErrors` + `characterSaveErrorText` piszą powód w pasku „issues"; zdania kodów silnika mieszkają w `shared` obok typu problemu.

---

**Szeroka karta: kolumny zamiast pustego papieru (10.10, zlecenie MG spoza etapów).** Zgłoszenie:
„zbyt małe czcionki” i „dużo wolnych przestrzeni”, potem „rozbij niektóre rzeczy na większą ilość
kolumn” i „ikony powinny być większe”. Przy oknie 1600 px wiersz Specjalizacji Medycyny stawiał
„— ± ” 1400 px od nazwy, Awans miał tak samo 66 wierszy w okienku 16 rem, a tabela pancerza
dawała pół szerokości na „Skóry”. Co obowiązuje:

- **`.cp-arsenal` to siatka**, nie flex: jedna kolumna, a w `@container (min-width: 1350px)`
  `1.5fr 1fr` — broń po lewej, pancerz (z „Kara dotyczy…” i „Resztą pancerza”) po prawej. Belka
  „Broń i pancerz” idzie przez obie (`grid-column: 1 / -1`). Klasy pasów: `cp-weapons`, `cp-armor`.
- **Szerokość kolumny tabeli karty w `%`** (`.weapon-actions-head` 14%, `.armor-name-head` 30%,
  w dwóch kolumnach 52%, nazwa w Wyposażeniu `width: '35%'`). Kolumny bez szerokości dzielą
  resztę po równo, a `rem` w tabeli `table-layout: auto` jest minimum kolumny.
- **Panele Zdolności i Awansu na karcie** mają własne reguły pod `.cp-ability-card` i `.cp-advance`
  w `sheet.css` (krój 0,95 rem, lista w siatce `minmax(min(100%, 28rem), 1fr)`, nazwa się łamie,
  kreska pod każdym wierszem). **Pasek akcji (`.hud-form`) ich nie dostaje** — tam jest 254 px.
- **Lokacja pancerza i nazwa w jednym wierszu:** `.armor-slot-cell .item-name-cell` jest
  `inline-flex` (blokowy flex spychał nazwę pod „Korpus”).
- **Zdania stanu piszą się zwykłym pismem** („bez ran krytycznych”, „nic tu nie chroni”) —
  kapitaliki zostają etykietom pól. Ikony-guziki na karcie: `.sheet-window .cp-mini-button` 1 rem,
  znak w guziku tabeli (`⟳`, `◎`) klasą `small-button--icon`, miniatury w tabelach 1,6 rem.

**Numer zapisu karty: `revision` (02.10, poprawka #49 z T7b).** Rozgłoszenia czekają za animacją
rzutu (`rollPresentation`), a acki nie — echo zapisu A przychodziło po acku zapisu B, gdy nic nie
było już w locie, i `applyUpsert` cofał kartę do A; następny autozapis wysyłał pole z A + C i B
ginęło w bazie (pod obciążeniem T7b u trzech z czterech graczy). Odtąd `CharacterView.revision`
rośnie przy każdym zapisie wiersza, a klient traktuje mniejszy numer jak historię: echo, ack
i ponowna synchronizacja na żywym połączeniu nie cofają karty. Równy numer przechodzi (echo tego
samego zapisu). Wyjątek: pierwszy `state:sync` po (ponownym) połączeniu — `socket/receive/state-sync.ts` przekazuje
`fresh`, bo po `restore` przy zatrzymanym serwerze numery w bazie są mniejsze niż w pamięci klienta.
Licznik siedzi w `createPrisma` (rozszerzenie `query.character`), nie w handlerach — tych jest
ponad dwadzieścia plików. Testy: `character-revision.test.ts` (klient), `characters.test.ts` › „#49”
(serwer), E2E `t7b-zapis-karty`.

**Okno na papierze: `sheet-window--paper` (16.09, naprawa kreatora 2c).** Karta postaci i kreator
wyglądają jak wydruk na starej kartce. Trzy rzeczy obowiązują dalej:

- **Kolory przez tokeny.** Klasa przestawia w oknie chrom aplikacji (`--bg-*`, `--border*`,
  `--text*`) na `--cp-paper`, `--cp-back`, `--cp-inset*`, `--cp-line*` i tusz (blok
  `.sheet-window--paper` w `theme.css`). Przyciski, pola i opisy w środku stają na papierze bez
  osobnych reguł. `.sheet-window` bez tej klasy (edytor botów, okna Sieci) zostaje przy chromie.
- **Wytarcia leżą nad treścią.** Nośnikiem jest jedyne dziecko `.sheet-body` (`position:
relative`, `flex: 1 0 auto`, `::after` z `inset: -0.7rem`), a nie samo `.sheet-body`: warstwa
  absolutna w przewijanym kontenerze ma wymiar okna przewijania. Element, który stoi w miejscu
  nad przewijaną treścią (`.creator-sticky`), ma własne `::after` i `z-index: 4`, inaczej
  wytarcia przesuwałyby się po nim jak po szybie. Zdjęcia (portret) mają `z-index: 4`.
- **Pęknięcia to obraz tła** czerwonych nośników (`--cp-cracks`), dopisany na KOŃCU `sheet.css`,
  bo `background` wyżej zeruje obraz. Nie na czarnych belkach ani przy drobnym białym napisie.
  Pliki niosą kolor papieru: zmiana `--cp-paper` = zmiana `PAPER_DAY`/`PAPER_NIGHT`
  w `tools/art/sheet-paper.py` i przebudowa (pilnuje `theme.test.ts`).

MG odrzucił wszystko, co ciemniejsze od papieru (drobinki, kropki, miękkie plamy — „zabrudzenia”).
Nowa tekstura w tym oknie może tylko rozjaśniać albo pękać. Źródła, obróbka i przyjęty koszt
kontrastu: `docs/assety-karta-postaci.md`.

**Liczby na karcie mają wypełniać swoje pola, a ustawia się je z prefiksem `.sheet-window`
(zlecenie MG, 12.09).** Zgłoszenie brzmiało: „liczba określająca wartość INT, mimo że ma w polu
dużo miejsca, jest niewspółmiernie mała". Pomiar to potwierdził — pudełko Cechy miało 77 × 39 px,
liczba stała w 16 px, czyli **mniej niż etykieta pola obok**, a cała kolumna Cech kończyła się
w połowie karty, zostawiając pod sobą pół tysiąca pikseli czerwieni.

Trzy rzeczy z tej naprawy obowiązują dalej:

- **Kolumna Cech ciągnie się na całą wysokość strony.** `.cp-stats { align-self: stretch }` łamie
  `align-items: start` siatki `.sheet-page` **tylko dla tej jednej kolumny**, a `.cp-stat
{ flex: 1 1 auto }` rozdziela zysk po równo. Pudełko ma dziś ~94 px, liczba 2,6 rem.
- **Wąskie okno ma własny blok `@container (max-width: 700px)` — i musi stać POD regułami
  bazowymi.** Cechy schodzą tam w rząd z zawijaniem (kafel ~4,2 rem) i liczba schodzi do 1,5 rem,
  bo 2,6 rem nie zmieściłoby się obok strzałek, a pole ma `overflow: hidden`, więc obcięłoby ją
  bez śladu. Blok z góry pliku przegrywał z bazą przy równej wadze selektora.
- **Liczba w polu = `.sheet-window .cp-nazwa`, nigdy samo `.cp-nazwa`.** Patrz pułapka obok:
  skóra przełącznika liczbowego niesie `font: inherit` i wygrywa kaskadę.

Przy okazji poszły w górę pozostałe liczby, które stały w polu z zapasem: pule
(`.cp-pool-value` 1,15 → 1,7 rem, szerokość pola w `em`, żeby rosła razem z krojem), progi
(`.cp-pool--flat` 1 → 1,35 rem), komórki Umiejętności (0,8 → 0,95 rem, BAZA 0,85 → 1,05 rem),
pola tekstowe arkusza (0,85 → 0,95 rem), tabele (0,82 → 0,88 rem), belki i zakładki.
**Nazwy Umiejętności zostały przy 0,8 rem** i to jest decyzja: wypełniają swoje pole na szerokość,
a większy krój kończyłby „Odporność na tortury/narkotyki" wielokropkiem.

**Lista czytana z serwera odświeża się na stempel karty, nie na liczbę, która ją opisuje (09.09, oględziny 29a).**
Rejestr awansów z 29a i rejestr eurodolców z 23b są tą samą rzeczą: krótką listą, którą serwer
zwraca na żądanie, wyświetlaną obok licznika, który zmienia się **z trzech różnych stron**.
Wzorzec jest jeden i wygląda tak: `useEffect` na `[characterId, open, savedAt]`, gdzie `open`
mówi, czy `<details>` jest rozwinięte, a `savedAt` to **`character.updatedAt` — stempel
serwera**.

Dwie rzeczy w tym zdaniu są nieprzypadkowe i obie kosztowały już błąd.

Po pierwsze **stempel, nie saldo**. Własna łata karty ląduje w składzie optymistycznie
(`localPatch`), więc licznik zna nową liczbę, **zanim żądanie wyjdzie** — lista czytana na
saldzie poszłaby do serwera o moment za wcześnie i wróciłaby bez wiersza, który dopiero
powstaje. Komentarz przy rejestrze eurodolców mówi to wprost od 23b i tam trzeba było to
odkryć raz.

Po drugie **wyzwalaczem jest cokolwiek, co ruszy kartę** — nie tylko własny zakup. PD dopisuje
przede wszystkim nie ta karta: pulę po sesji wpisuje MG (`character:xp-award`), korektę też
(`character:update`). Etap 29a dał rejestrowi jedno wywołanie, w `buy()`, i przez to otwarty
u gracza rejestr zostawał przy liście sprzed przyznania, a warunek `history === null` sprawiał,
że zamknięcie i ponowne otwarcie **nic nie dawało**. Jedyną drogą do prawdy było przeładowanie
strony — akurat wtedy, gdy gracz patrzy na rejestr najczęściej.

Stąd trzecia część umowy: **ręcznego wywołania po własnej akcji się nie dopisuje.** Jedna droga
obsługuje wiersz własny i ten od MG; druga droga znaczy, że jeden przypadek działa, a drugi cicho
nie. Strażnikiem jest `advancement-history.test.ts` (test źródłowy, bo klient nie ma DOM-u
w testach) i pilnuje wszystkich trzech rzeczy naraz.

**Nowy panel Zdolności Roli dopisuje się do `ROLE_ABILITY_PANEL_IDS` (06.09).**
Lista w `sheet/FrontPage.tsx` mówi paskowi „Zdolność Specjalna", czy ma co pokazać, jednym
warunkiem zamiast dziewięciu; dziesiąty panel dopisuje się w niej **i** w gałęzi niżej. Sam pas
idzie przez całą szerokość siatki strony pierwszej (`grid-column: 1 / -1`), jak „Broń i pancerz"
z 27b — w kolumnie tożsamości panele stać nie mogą, bo ta ma 15 rem i rozciągnąć się nie da
(umowa z 30a), więc ciągnęły ją dwa razy niżej niż Cechy i Umiejętności.

**Odmowa zapisu karty wraca do widoku serwera i mówi, dlaczego.** `characterStore` trzyma cień
`serverViews` — to, co serwer ostatnio powiedział o każdej karcie — aktualizowany przez
`applySync`, `applyUpsert` (**także wtedy, gdy optymistyczny stan wygrywa**) i udany zapis.
Przy odmowie `endSave` przywraca z niego kartę, gdy nic już nie jest w locie; warunek jest
lustrem tego, który adoptuje widok przy sukcesie, bo zapis czekający w buforze sam rozstrzygnie
prawdę. Cień jest potrzebny, bo odmowa **nie niesie widoku** (`{ ok: false, error }`), a
broadcast nie idzie — nic się przecież nie zmieniło. Powód odmowy jedzie osobno: `saveErrors`
niesie kod, a `characterSaveErrorText` tłumaczy go na zdanie do paska „issues" na dole karty.
Zdania kodów silnika mieszkają w `shared` obok typu problemu (`CPRED_ROLES_PROBLEMS`,
`CPRED_SPECIALTY_PROBLEMS`, `CPRED_FLEET_PROBLEMS`) — ta sama tabela wyszarza guzik i tłumaczy
odmowę.

**Panel Zdolności Roli mieszka w dwóch wąskich kolumnach i obie są sztywne (04.09).**
Osiem paneli 30a–30d renderuje się w `.cp-field.cp-awareness` wewnątrz `.cp-identity`, czyli
w pierwszej kolumnie `.sheet-page` — a ta ma **`15rem` na stałe**, więc rozciąganie okna karty
nic jej nie daje. `CombatAwarenessPanel` ma drugi dom: pudełko „Zmysł Walki" w pasku akcji
(`.hud-form` w `.hud-rail`, ~254 px). W obu wiersz `.awareness-row` przestaje być siatką
i układa się **flexem z zawijaniem**: nazwa bierze całą pierwszą linię (`flex: 1 0 100%`,
`white-space: normal`), a wartość, koszt i guziki schodzą do drugiej, z `.awareness-steps`
dosuniętym do prawej (`flex: none` **obok** `margin-left: auto` — bez tego automatyczny
margines zjada wolną przestrzeń i ściska guzik do minimum). Poza tymi dwoma miejscami wiersz
zostaje jednolinijkową siatką: rejestr awansów (`.cp-advance`) stoi w polu `cp-span2` i ma dość
miejsca. **Guzik w `.awareness-steps` ma `min-width: 1.6rem`, nie `width`** — ± mają być
kwadratowe i równe, ale w tym samym rządku siedzą „Wezwij", „Targuj" i „Podnieś".

**Liczbę na karcie postaci zmienia się strzałkami, nie wpisywaniem (06.09, decyzja MG).**
Nowe pole liczbowe na karcie to `NumberStepper`, a nie `<input type="number">`: wartość jest
**napisem**, a jedyną drogą do jej zmiany są dwie strzałki w pionie, tuż na prawo od liczby.
Powód jest z gry, nie z estetyki — kartę się **gra**, a nie wypełnia: PW spadają o kilka,
amunicja o jeden, OB o jeden przy każdym przebiciu, i przy każdej takiej zmianie wpisywanie
znaczyło zaznacz–skasuj–wpisz. Przy okazji znika cała klasa sprzątania: pole `type="number"`
przyjmuje puste i „7e3", więc każdy `onChange` miał własny `parseNumberInput` i własne klamry;
przełącznik pilnuje zakresu sam i nie ma stanu pośredniego.

**Ta sama reguła obowiązuje w oknach gry (rozszerzone 06.09 na prośbę MG):** okno rzutu
(modyfikator, Szczęście), okno wezwania MG (PT, przeciwnik, modyfikator), statysta z menu tokena
(Cechy, poziom broni, Unik, OB, Wartość bojowa, amunicja, poziomy Umiejętności) i wirus
w netrunie (PT, Akcji Sieciowych). Skórę przełącznik bierze z kontekstu: baza w `styles.css`
rysuje **pole z ramką**, a `.sheet-window .cp-step` spłaszcza je do napisu — tak samo, jak
`.cp-field input` spłaszcza pola na karcie.

**Wyjątek pierwszy: liczby, które przekraczają 99.** Wpisywanymi polami zostają **Punkty
Doświadczenia** (do 99 999), **Człowieczeństwo** (EMP 10 × 10 = 100), **ILOŚĆ** w wyposażeniu
(do 999), **PW tokenu** (do 999), **eurodolce** (wyłączone ze zlecenia wprost) oraz wszystko
w edytorach: ceny w ed, zasięgi w metrach, wymiary scen, zakresy tabel 1–100.

**Wyjątek drugi, mniej oczywisty: pola, w których PUSTE znaczy coś innego niż zero.**
Przełącznik zawsze ma liczbę, więc odebrałby im ten stan. Dotyczy to OB celu bez karty w oknie
obrażeń („puste = OB z karty postaci", a 0 to „bez pancerza" — dwie różne rzeczy), inicjatywy
akcji przygotowanej („puste = czeka na zdarzenie, nie na inicjatywę"), pięter i odgałęzień
generatora sieci („puste = losuje serwer 3k6") oraz sztuk i gotówki w ekwipunku („puste =
wszystkie"). Zanim zamienisz pole na przełącznik, sprawdź, czy jego `placeholder` albo zdanie
obok nie opisuje właśnie pustego stanu.

Pole tylko do odczytu (poziom Umiejętności i ranga Zdolności u gracza — kupuje się je PD)
dostaje `readOnly` i pokazuje **samą liczbę bez strzałek**; pole, w które klik nic nie robi,
jest gorsze niż napis.

**Przytrzymanie powtarza i liczy od WŁASNEJ liczby.** Bez wpisywania OB 18 to osiemnaście
kliknięć, więc `startHold` po 400 ms uruchamia powtarzanie co 70 ms — ale kolejne kroki liczą
się od wartości zapamiętanej w domknięciu, a nie od `value` z propsów. Karta jest duża, jej
render potrafi nie nadążyć za tikiem, a wtedy dwa tiki z rzędu policzyłyby tę samą liczbę
i przytrzymanie stanęłoby w miejscu.

## postac — Kreator, PD, Role, cyborgizacje

- **Zwierzę przypina się do karty pana przez `creature.ownerCharacterId` — pomocniki `animalsOf`, `animalMasterId`, `animalsUnderMasters` w `creature-cards.ts` (20.12, zlecenie MG)** — psa nie wybiera się jak postaci: ekran „Między sesjami” go pomija (jak plakat „Poza sceną”) i pisze go dopiskiem „+ pies Reks” pod przyciskiem pana, karta pana ma wiersz „Pies” (`MasterAnimals`), karta psa wiersz „Właściciel” (`AnimalMaster`), oba to `.cp-card-link` otwierające drugą kartę, a „Postacie” stawiają psa wcięty (`.character-row--pet`) zaraz pod panem. Pan niewidoczny u tego widza (`animalMasterId` = `null`) — wiersza nie ma, pies zostaje na swoim miejscu listy. Nowe miejsce, które wypisuje „postacie gracza”, pomija psa (`data.creature`) i — jeśli ma o nim mówić — bierze go z `animalsOf(pan)`.
- **Którą kwaterę firma daje Korpo, mówi `cpredHousingOffers(obecna, karta, rejestr)` (`roleability.ts`, 16.12, decyzja MG)** — tylko najwyższy próg rangi (na 10 dwie), pusta lista, gdy postać już w niej mieszka. `LifestyleFields` rysuje z niej podpowiedź z przyciskiem; przeprowadzka to zwykła łata `lifestyle`, serwer pilnuje jej `cpredHousingAllowed` jak dotąd. Automatu nie ma.
- **Umiejętność naprawy sztuki pancerza wybiera wyłącznie `cpredArmorRepairSkillId(row)`, a jej definicję i nazwę dają `cpredRepairSkill` / `cpredRepairSkillName` (`repair.ts`, 16.12, decyzja MG)** — pancerz z chromu (`cpredIsChromePlatingRow`) to Cyberinżynieria, reszta Podstawowe naprawy. Pytają o nią zwykła naprawa i lista robót (`repair-work.ts`), Prowizorka (`planFieldRepairRoll`), oferta technika-NPC-a (`repairshop.ts`), Ulepszanie (`cpredItemTechSkillId`), dymki karty i belki. `CPRED_ARMOR_REPAIR_SKILL_ID` to już tylko domyślna wartość planera — nie wpisuj jej w nowym miejscu. Rejestr bez tych Umiejętności (Easy Mode) dostaje zapas z `CPRED_REPAIR_SKILL_FALLBACK_NAMES`.
- **Stempel Ulepszania przepisuje się wyłącznie `cpredUpgradeStampOf(row)` (`upgradestamp.ts`), a stempluje `cpredStampItemRow(lista, id, …)` (16.12)** — każde miejsce, które robi z rzeczy nowy wiersz (wyjęcie i montaż wszczepu, czip, chrom z ciała), bierze `upgrade` i `upgradeAmmoId` tą funkcją; pole przepisane ręką gubiło zapłacone ulepszenie i pozwalało ulepszyć drugi raz. `cpredStampItemRow` wydziela ze stosu jedną sztukę (Test Technika i menu MG; limit `ITEM_ROWS_MAX` sprawdza wołający). Stempel cyberbroni i pancerza z chromu **mieszka na wszczepie**: `cpredChromeWithStamps` (`chromestamps.ts`, wołane w `normalizeCharacterData`) przenosi go z wiersza `chrome:`, a `cyberweapons.ts` i `chromeplating.ts` czytają z wszczepu. Broń wniesiona i tarcza z ręki mają własny stempel na wierszu.
- **Opłacony montaż to `fittingPaid` na wierszu Wyposażenia: stawia go zakup (`cpredWithFittingPaid` w `economy:buy`) i `performClean`, a pozycja „Z plecaka” ma wtedy id `gear-paid:<wpis>` i cenę 0 (13.12, poprawka etapu 84)** — nowe źródło chromu domyślnie płaci robociznę; znacznik dostaje tylko to, za co zapłacono cenę katalogową. Sam `cpredCatalogBoughtRow` (skrzynia wzorca, Wytwarzanie) go nie stawia. Cenę Oczyszczenia liczy `cpredChromeCleanPrice`, id pozycji — `cpredChromeGearItemId(wpis, fittingPaid)`; nie składaj `gear:` ręką. Sztuki opłacone i nieopłacone nie sklejają się w stos i stoją w oknie Medyka osobno, a `performInstall` zdejmuje tę, za którą policzono rachunek (`input.fittingPaid`). Wyjęcie i „Z ciała” tworzą wiersz bez znacznika. Widoki rzeczy (`CpredItemView`, półka handlarza, `GridTile`) niosą go jak `dirty`, bo dymek pisze cenę tego egzemplarza.
- **Imię psa zmienione na karcie idzie też na jego figurę (12.12, etap 83f)** — `character:update` przy karcie z `creature` przepisuje `Token.name` figur, które nosiły **stare** imię karty; imię nadane figurze osobno przez MG zostaje. Tylko pies: gracz przemianowuje go sam, a figury nie edytuje, więc mapa, kolejka walki i „Rozkaz: Bierz go → …” zostawały przy starym imieniu. Figury ludzi dalej nazywa MG.
- **Kompendium cyborgizacji 84c: opis `Mechaniki` ze wszystkich modułów VTT (`chromemechanics.ts`), sortowanie `UC ↑`, filtry `ChromeCatalogFilterBar`, portfel i robocizna (12.12, etap 84c)** — wiersz `Mechanika` w `CompendiumEntryInfo` (wspólny dla Kompendium i `ItemInfoPopover`) składa wyłącznie `cpredDescribeCyberwareMechanics(entry, skillName)` (`shared/systems/cpred/chromemechanics.ts`): łączy `CPRED_CHROME_MODS` (w tym `together` i `CPRED_INTERFACE_PLUGS`), cyberbroń (`cpredChromeWeaponSpecOf`), broń wbudowaną (`cpredChromeCarrierSpecOf`), Cyberdek (`cpredIsCyberdeckPiece`), Wysuwaną tarczę (`cpredIsChromeShieldPiece`), pancerz z chromu (`cpredChromePlatingOf`), schowki (`cpredStashKindOf`), Edytor bólu, Ulepszone przeciwciała, Uchwyt podskórny, Wzmocnioną osłonę (`cpredEmpIsShielding`), `chipSockets`, `extraSlots` i podstawy; `null` daje wyłącznie dla wpisów czysto fabularnych („opis przy stole — VTT tego nie liczy”). Nowy mechaniczny skutek chromu poza `CPRED_CHROME_MODS` dopisujesz też tutaj. Sortowanie po UC: `cpredCyberwareUcStat` w `catalogsort.ts` (wspólne z `chrome-clinic-ui.ts`), `cpredEntryStat` zwraca liczbę dla `cyberware` (0 przy braku UC), `statLabelOf('cyberware')` = `'UC'`, a `cpredDefaultSortDirection('stat', 'cyberware')` = `'asc'` (`UC ↑`). Filtry nad listą (`ChromeCatalogFilterBar` w `CatalogFilters.tsx`, stan `compendiumStore.chromeFilter` czyszczony w `startCyberwareInstall`, czysta logika i skrót wiersza `shortCyberwareStats` oraz blokada poziomu `spotBlockedMinTier` w `compendium-chrome-ui.ts`): kompaktowy `<select>` rodzin + `Podstawy` + `Pasuje do postaci` + `? Poradnik`. W `EntryCard` (i `CompendiumUpgradeBuy`): saldo `Portfel: X ed` i wyszarzanie płatnych przycisków przy `price > eddies` dla gracza i MG (`Dodaj za darmo` i `Do Wyposażenia` zawsze aktywne); pod `Kup do Wyposażenia` stoi „Operacja (PT N) jest w cenie” (od 13.12, wcześniej kwota robocizny); `ChromeRequirementStats` przekazuje cały `entry` do `cpredChromeExtraRequirements`. Przy zamkniętym katalogu (`catalogShopping === 'merchants'`) etykieta `+` na sylwetce (`CyberwareBody.tsx`) używa `via = 'browse'` („zobacz w Kompendium (zakup u Medyka)”).
- **Zakupy chromu 84a: brudna podstawa i `builtIn` w `ChromeFit`, czipy „do plecaka” (`toGear`) oraz targ Fixera wyłącznie na `Z półki` Medyka-NPC-a (12.12, etap 84a, E2E 84e)** — `cpredChromeFitBody` pomija `row.dirty` przy `withGear` i zbiera brudne podstawy/Gniazda do `dirtyGear` → werdykt `dirtyFoundation` (`confirm: true` dla podstawy, `false` dla brudnego Gniazda czipów); opcjonalne `builtIn` (liczone raz przez `cpredChromeFitBuiltInSources`) daje `missingBuiltIn` (`ok: false`, `confirm: false`) dla Cyberdeku i Wysuwanej broni białej/dystansowej (wykrywane po `cpredChromeCarrierSpecOf` / `cpredIsCyberdeckPiece`, podobnie jak `cpredChromeExtraRequirements`); `bioLimb` pojawia się w `cpredChromeRequirementText` i w komunikacie `fits`. `cyberwareInstallRefusalMessage('MISSING_FOUNDATION', bodySlot)` nazywa brakującą podstawę bez tautologii miejscownika. `cpredChromeOffer` i `ChromeOfferResult` niosą `humanityCurrent`/`humanityMax`/`emp`, `merchantId`/`buyBackPct`, `haggleDiscount`/`haggleDealName` (tylko przy otwartym sklepie Medyka-NPC-a i wyłącznie na `shelf`), wolne gniazda w `CpredChromeSlotChoice` (`slotsUsed`/`slotsCapacity` przy opcjach; podstawy zachowują czystą etykietę), `slotsProvided`/`slotCost`/`chip`, `listedPrice`, `canBuyToGear`, `pairedWarning`, `missingFoundationIds` i `foundationInGear`. `cpredChromeBill(…, { toGear: true })` i `ChromeOperatePayload.toGear` działają **wyłącznie** na `shelf` z `canBuyToGear: true` (odmowa `CANNOT_BUY_TO_GEAR`), pomijając blokady ciała i bez rzutu na UC (`performChipToGear` przez `cpredCatalogBoughtRow` + `cpredLandInGear` + `postEconomyCard`). Każda transakcja `shelf` czyści w tym samym zapisie zużyty `haggle` (także po nieudanym Teście montażu) oraz pasujący `counterHaggle`, dopisując linię `Targ: …` na kartę czatu; pozostałe usługi Medyka targu nigdy nie naliczają ani nie zużywają. Wzorzec `zaklad-ripperdoca` ma `ownGearHidden: true` u Doktora Kostki. E2E całej ścieżki: `54-cyborgizacje/t84-chrom-zakupy` (`po-T6`, „Zakład ripperdoca”); selektor pola `Miejsce` z licznikiem gniazd idzie przez pomocnik `pickClinicSlot` w `fixtures/chrom.ts`.
- **„Moja postać” w kliencie pomija psa — `data.creature` na widoku karty, `creature-cards.ts` (`isCreatureCard`, `peopleFirst`) (11.12, etap 83c2)** — pies ma ten sam `ownerId` co postać, więc każde miejsce klienta, które wybiera kartę albo figurę gracza po właścicielu, filtruje go albo stawia na końcu: domyślna figura belki (`defaultFocusTokenId`), kadr na start sceny (`frameStart` w `MapArea`), plakat „Poza sceną”, strona wymiany (`ownCards` w `exchange/open.ts`), kupujący w Kompendium (`targets` i `useBuyTarget`), Poradnik chromu. Panel „Postacie” psa **pokazuje** w drużynie z podpisem „Pies · charakter”. Odmowy `ANIMAL_*`, `NOT_AN_ANIMAL`, `BAD_NAME`, `TOO_FAST` tłumaczy `animalRefusalText` (`animal-errors.ts`), wołane na początku funkcji błędów ścieżek, które pies blokuje (ekonomia, handel, ekwipunek, chrom, Sieć, fotele, PD, łata karty, czat) — nowa ścieżka z blokadą psa dostaje te same dwie linie. Kły mają własną sylwetkę `fangs` (`cpredNaturalWeaponResolved` ustawia `icon`; `CpredWeaponIcon` zna `fangs`).
- **Pies na stole: zakup `animal:buy`, głos `animal:voice`, charakter `animal:temperament` (MG) w `realtime/animals.ts`, blokady przez `realtime/animal-guard.ts` (11.12, etap 83c1)** — pies to karta z `creature` i **tym samym `ownerId` co karta, która zapłaciła**, a `creature.ownerCharacterId` mówi, czyj (jeden na postać — `CPRED_ANIMALS_PER_OWNER`, liczone po JSON-ie kart z `"creature"`). Zakup (od etapu 87 **tylko z lady**, konkretny egzemplarz — umowa na górze `ekwipunek`) płaci przez `payAtCounter`, imię (`readCreatureName`) jedzie w żądaniu, a portret i charakter ma egzemplarz; figura staje `createCharacterToken(…, near)` obok figury kupującego na aktywnej scenie, bez niej karta czeka (`tokenId: null`). Widok lady niesie `MerchantView.animals`. **Ścieżka, której pies nie przechodzi, woła `refuseAnimal(sheet, act)` / `refuseAnimalCard(registry, card, act)`** — dziś: portfel (`economy:buy`, `economy:transfer` w obie strony, `vehicle:*`), przekazanie i łup (`inventory:give` w obie strony, `inventory:take`, `container:open/put`, `inventory:drop`, `merchant:deal`, `trade:invite`, `exchange:counterparts` — a lista drugiej strony psa pomija), chrom (`requirePatientInReach` w oknie Medyka, `character:cyberware` także u MG, `chrome:cut`), Sieć (`requireNetrunner`), kierownica (`vehicle:seat` fotel 0), PD (`character:advance`, `character:role-change`, `character:xp-award` wprost; „wszystkim” psa pomija), łata karty (`creature` — `FORBIDDEN` dla wszystkich jak `container`; niepuste broń / pancerz / Wyposażenie / chrom / dek — `ANIMAL_*` także u MG). **Gdzie serwer szuka „postaci gracza” po `ownerId`, pomija psa `characterDataIsCreature(raw)`** (rdzeń, `shared/creatures/species.ts`): `speakingCharacter` (podpis `say` i relacje botów), PD „wszystkim”, karty handlu. `bringPartyToScene` psa **bierze** (idzie z drużyną). Nowe takie miejsce — ten sam filtr.
- **Pies to karta z polem `creature` (`CpredCreature`, `systems/cpred/animals.ts`), a gatunek, charakter, rozkazy, głos i odruch to rdzeń `shared/creatures/` — nowa liczba psa idzie do `animals.ts`, nowe słowo albo rozkaz do `creatures/` (11.12, etap 83b)** — `creature` pisze wyłącznie serwer (zakup, rozkaz, MG), łata karty ma je odrzucać jak `container` (83c). Kartę nowego psa składa tylko `cpredAnimalSheet(species, temperament)` (`animalsheet.ts` — osobno, bo potrzebuje `character.ts`). `normalizeCharacterData` zdejmuje zwierzęciu pancerz, chrom, Wyposażenie, dek i ręce (`cpredAnimalBody`), a Kły dokłada `cpredBareHandsRows` zamiast pięści — `cpredIsBareHandsRow` zna id `natural.fangs`, więc Kły nie jadą łatą, handlem, łupem ani do skrzyni. Ścieżki serwera, których zwierzę nie przechodzi, pytają `cpredAnimalRefusal(sheet, act)` i odmawiają kodem `ANIMAL_*` (`CPRED_ANIMAL_REFUSALS`). Rozkaz w walce: `cpredCommandGate` (`free` / `test` / `settled` — jeden Test na rundę, wynik na `creature.orderCheck`), sukces wyłącznie `cpredCommandObeyed` (`>`). Węch: `cpredScentInRange` (metry **drogi**), `cpredScentRequest`, `cpredScentDetects`. Wiersz czatu psa składa tylko `composeCreatureLine` ze słownika gatunku — model wybiera klucze `CREATURE_SOUNDS` / `CREATURE_BODY`, nigdy tekst. Wpis „Pies bojowy” to kategoria Kompendium `animal` (`AnimalEntry`, poza `COMPENDIUM_ITEM_CATEGORIES`) z pliku `CPRED_ANIMAL_COMPENDIUM_FILE`, mnożnik cennika 1; do 83c klient chowa półkę i opcję edytora `animal`.
- **Chrom wycięty w terenie to `chrome:cut` (`realtime/field-harvest.ts`) + `systems/cpred/fieldharvest.ts`, a Oczyszczenie — szósta usługa okna Medyka `clean` (`performClean`) (09.12, etap 80)** — „🔪 Wytnij” stoi w oknie Przeszukania: `exchange:counterparts` niesie przy łupie z ciała NPC-a pole `chrome` (`fieldCutViewsFor`, ta sama lista co `cpredFieldCutCheck`, więc powody wyszarzenia `IN_COMBAT` / `ALREADY_TRIED` / `HAS_OPTIONS` nie rozjeżdżają się z serwerem). Ciało do wycięcia to wyłącznie `isHarvestBody` (karta bez właściciela i bez `heldOwnerId`, nie pojemnik, `searchableBody`); walka to walka **na scenie ciała** (`sceneInCombat`). `chrome:cut` nie rzuca — wystawia wezwanie `createCheckCall` (Umiejętność `CPRED_FIELD_CUT_SKILL_ID`, PT montażu) z adresem `fieldCut` **po białej liście**, jak Test zamka; jedno otwarte wezwanie na postać i ciało (`openCutCall`). Werdykt rozlicza `settleFieldCut` z `character-rolls.ts` po karcie rzutu (adres wyłącznie z zapisanego wezwania): sukces — `cpredFieldCutApply` (zmiana ciała jak przy `performHarvest`, normalizacja przez `mergeCharacterData`) i karta łupu `take`, porażka — `cpredFieldCutFailed` (pole ciała `harvestTried`). Karta rzutu dostaje etykietę „Wycina / Nie daje rady” i przy sukcesie `clock` 30 min. Oczyszczenie: pozycje `clean:<wiersz Wyposażenia>` z brudnych wierszy pacjenta (brudne **nie** stoją w „Z plecaka”), Test `cybertechRollFor` (TECHNIKA + Cyberinżynieria z karty Medyka, bez progu Umiejętności), robocizna jak montaż, Medyk sam sobie — 0; porażka zdejmuje sztukę.
- **Przypomnienie statusu, które może nazwać chrom, dostaje kartę opcją `cpredTurnReminders(statuses, { empSheet })`, a serwer podaje ją wyłącznie z karty z właścicielem (09.12, etap 79z)** — tekst nazw liczy `cpredEmpReminder` (`chromeemp.ts`) z `empOff`; bez karty albo bez wylosowanych wierszy zostaje zdanie ogólne ze `CPRED_STATUS_EFFECTS`. `sheetTurnReminders(statuses, card, registry)` w `realtime/turn-effects.ts` dostaje kartę tylko przy `ownerId` — wiersz „Początek tury” idzie na jawny czat, a chrom statysty MG to jego tajemnica (jak B7). Pasek walki (`CombatBar.tsx`) bierze kartę z `useCharacterStore`, więc widz widzi tylko to, co i tak ma. Nowe przypomnienie zależne od karty — tą samą opcją, nie drugą funkcją.
- **Chrom z ciała to piąta usługa okna Medyka `harvest` („Z ciała”): ciała zbiera serwer (`bodiesAt` w `realtime/chrome-clinic.ts`), pozycje liczy `cpredChromeOffer(…, { bodies })`, zabieg — wyłącznie `performHarvest` (`realtime/cyberware.ts`) (05.12, etap 79h2, G14)** — ciało: figura z kartą bez właściciela (i bez `heldOwnerId`), `searchableBody`, na wyciągnięcie ręki **Medyka**, nie pacjent i nie Medyk; pozycja `harvest:<figura>:<wiersz>` z `bodyTokenId`, `bodyName`, PT montażu (`CYBERWARE_INSTALL_DV`), robocizną (`cpredChromeLabourPrice`; `selfInstall` — 0) i `HAS_OPTIONS` z `cyberwareRemovalBlock`; czipy („Bez operacji”, `cpredHarvestable` = false) idą łupem. Test z karty Medyka `surgeonSkillRoll` (bez pytania o „sam sobie”), wiersz schodzi z ciała zawsze (`cpredDestroyBuiltInDeck`, normalizacja oddaje broń wbudowaną i wysypuje schowek), sukces — do Wyposażenia zamawiającego, rachunek płaci się i przy porażce, karta rzutu ma `clock` (240 / 120 min). Karta zamówienia `surgery` u Medyka gracza zna `service: 'harvest'` (plakietki w `surgery.ts`). **`cyberwareRemovalBlock` blokuje czipami tylko wyjęcie wiersza, który daje Gniazda** (statysta z czipem bez Gniazda).
- **Odporności i zmysły z chromu to pola wiersza `CPRED_CHROME_MODS` czytane przez `chromeair.ts` i serwer (05.12, etap 79h1, G11, G12, G15, G16)** — `hearingPerception` (Ulepszony słuch: `cpredChromeHearingModifiers` → `rollSecretPerception(…, { hearing: true })` w `sneak.ts` i `hidden-figures.ts`; nowe miejsce, gdzie serwer rzuca Percepcję **na słuch**, podaje `hearing`), `cleanAir` (Filtry nosowe, Zapas powietrza: `cpredSmokeIgnoredBy` w karze dymu `attacks.ts`), `flashProof` (Przeciwoślepiacz w parze, Wygłuszacz), `radarM`, a notki — `tableNote`. Amunicję z Testem przesiewa `cpredAmmoGuard(sheet, ammo, { viaArea })` w `resolveAmmoChecks` (`viaArea` = obszar granatu z `attacks.ts`): `immune` → wiersz „bez Testu — …”, `dropInjuries` → porażka bez tych ran. Gaz to `CPRED_GAS_AMMO_IDS` albo pole wpisu `check.inhaled` (próbki `data/public` je mają). **Nowa ochrona przed amunicją = pole w tabeli + gałąź w `cpredAmmoGuard`, nie `if` w serwerze.** Sieć: `cpredJackInProblem` (`netrun.ts`) w `requireNetrunner` — `NET_NO_PLUGS` / `NET_CHROME_EMP`; **testy serwera z netrunnerem dają mu wiersz „Złącza interfejsu”**.
- **Chrom wyłączony EMP to pole karty `empOff` (wylosowane id wierszy), które pisze wyłącznie trafienie Impulsem (`realtime/ammo-effects.ts`, `cpredEmpDraw`), a zdejmuje wyłącznie `releaseEmpOffOfToken` w `emitTokenUpsert`, gdy żadna figura karty nie nosi już statusu `emp`; skutek chromu czyta się **tylko** z `cpredWorkingCyberware` (05.12, etap 79g2, `systems/cpred/chromeemp.ts`)** — `cpredActiveChrome` filtruje sam (Cechy, Umiejętności, Inicjatywa, ataki, zmysły, Rolki, Skok, Sandevistan), a poza tabelą przez `cpredWorkingCyberware` idą czip (`cpredSkillChipLevel`), Edytor bólu (`cpredWoundSuspensionSource`), szczebel pięści (`hasCyberarm` w `barehands.ts`, `attacks.ts`, `hud.ts`), Złącze smartguna i Złącza interfejsu w ataku z jazdy. **Nowy skutek chromu poza `CPRED_CHROME_MODS` musi brać wiersze z `cpredWorkingCyberware`, nie z `data.cyberware`.** Podstawa gasi wiersze swojego miejsca (`cpredEmpPlace` — strukturalny bliźniak `cyberwarePlacedSlot`, bo `chromeemp.ts` nie może importować `cyberware.ts`: cykl przez `chromestats.ts`). Pule PW: `cpredChromeStats(…, { emp: false })` w `cpredSheetHpMax` (FAQ). Ciało: `cpredBlockedHands` (tarcza + martwe cyberręce) w `cpredHandsBusy`, odmowa `cpredHandsRefusal` → `ARM_EMP_OFF` (planer, pasek `notDrawn: 'armEmp'`, `weapon:draw`); cyberbroń `cpredChromeWeaponEmpOff` → `CHROME_EMP_OFF` (pasek `'empOff'`); tarcza z ręki → `armor:wear` `CHROME_EMP_OFF`; Sandevistan → stan `{ kind: 'emp' }` i `SANDEVISTAN_EMP`; RUCH → `cpredEmpMoveModifiers` jako `extra` w `readSheetMoveBudget` i `hud.ts`; dwa oczy → status `blinded` dołożony do statusów tej porażki (ten sam termin). **Kolejność w `applyAmmoFailure`: statusy na figurę przed zapisem karty** — inaczej rozesłanie figur zdjęłoby świeży stan. Łata karty z `empOff` — `FORBIDDEN` dla wszystkich. UI: `CyberwareBody` (`cw-emp`, `cw-cell--emp`).
- **Skutek „w parze”, dopalacz prędkości i Sandevistan to pola tabeli `CPRED_CHROME_MODS` (`pair`, `speedware`, `whileOn`), a stan Sandevistana pisze wyłącznie `character:sandevistan` i zegar (05.12, etap 79f)** — para liczy się po stronach ciała w `chromestats.ts` (`pairedRows`: lewe + prawe oko / noga; wiersz bez miejsca uzupełnia stronę), drugi rodzaj dopalacza to `SPEEDWARE_TAKEN` w `cyberwareInstallRefusal` (`cpredChromeSpeedwareClash`), a `CpredCharacterData.sandevistan` (`sandevistan.ts`) gaśnie w `expireSheetStatEffects`. Pełny wpis niżej.
- **Wszczep, który wbudowuje rzecz pacjenta, ma w ofercie Medyka pole `builtIn`, a montaż bierze `builtInRowId` — w `chrome:operate`, w karcie zamówienia (`SurgeryRequestEntry`) i w `character:cyberware` MG (05.12, etap 79e2, `chromeclinic.ts`)** — `cpredChromeBuiltInFor(pacjent, wpis, { entryOf, resolveWeaponRow })` zwraca `{ kind: 'melee' | 'ranged' | 'deck', options }` (broń z listy albo dek: wiersz Wyposażenia lub `CPRED_PLUGGED_DECK_SOURCE`), pusta lista wyszarza pozycję (`NO_*_TO_BUILD_IN`), a `cpredChromeBuiltInChoice` odmawia `BUILT_IN_REQUIRED` / `BUILT_IN_MISMATCH` **także MG**. Serwer składa katalog przez `builtInLookupOf` i wbudowuje w `performInstall` **po udanym Teście** (`mountBuiltIn`); porażka zostawia broń i dek w Wyposażeniu. Cyberdek: `CpredCyberdeck.builtIn` = id wiersza wszczepu, `cpredBuildInDeck` (+1 gniazdo), `cpredPlugDeck` / `cpredUnplugDeck` → `DECK_BUILT_IN`; `performRemoval` woła `cpredDestroyBuiltInDeck` (dek ginie, zawartość gniazd do Wyposażenia), a normalizacja zdejmuje `builtIn` z deku bez wszczepu. UI: `BuiltInPicker` w oknie Medyka i w karcie Kompendium MG.
- **Postać przejęta przez MG to `Character.heldOwnerId` przy `ownerId: null`, a Umiejętność Czipu Umiejętności przechodzi wyłącznie przez `requireChipSkill` (05.12, etap 79d2)** — „Przejmij / Oddaj” (B6) zmienia właściciela **tylko** zdarzeniem `character:gm-hold` (MG; przejęcie wyłącznie przy `cyberpsychosisFor(…).level === 'severe'`), a figury i pojazdy idą za kartą wspólnym `followNewOwner` (`realtime/characters.ts`, ten sam, co zmiana właściciela w `character:update`, która `heldOwnerId` czyści). Przejęta karta jedzie dalej do gracza z `heldOwnerId` (`characterAudience`, `fetchCharactersFor`) i jego oczy patrzą przez jej figury (`fetchVisionTokens`); nowe miejsce, które pyta „czyja to postać dla gracza”, czyta `ownerId ?? heldOwnerId` tylko do **widoku**, nigdy do prawa działania — odmowy właściciela działają same, bo właścicielem jest MG. Klient: rodzaj `psychosis` w panelu decyzji (`gmAttentionKey.hold` / `.release`, treść `GmHoldDecision` z `GmHold.tsx`), pasek `GmHoldStrip` i `sheet-lock` u gracza. Czip (B8): pozycja oferty Medyka niesie `chipSkill` (`recorded`, `blank` — `cpredChromeOffer`), wybór idzie `skillId` w `chrome:operate` i `character:cyberware`, a serwer rozstrzyga go `requireChipSkill` (`CHIP_SKILL_REQUIRED` dla gracza, `CYBERWARE_NOT_IN_GEAR` przy nagranym na inną Umiejętność); klient — `ChipSkillPicker` (`chipSkillsInGear`, `defaultChipSkill`). Czip Umiejętności rozpoznaje **tylko** `cpredIsSkillChip`.
- **Ręka biologiczna, gniazda z innej rodziny, pamięć czipów i rana w pudełku to pola wpisu i karty czytane wyłącznie funkcjami `cyberware.ts` / `chromestats.ts` (04.12, etap 79d1)** — opcję „jedyną w kończynie biologicznej” znaczy pole wpisu `bioLimb` (parser), a pudełko kończyny bez podstawy rozpoznaje **tylko** `cyberwareIsBioBox(wiersze, pudełko)`; opcja w nim siedząca (`cyberwareInBioLimb`) nie zajmuje gniazd cyberkończyn i ma jedno miejsce (`CYBERWARE_BIO_LIMB_SLOTS`, odmowa `BIO_LIMB_FULL`); `cyberwareCapacity` daje takiemu pudełku `places[].bio`, okno sylwetki `bio` i etykietę `CYBERWARE_BIO_LIMB_LABELS`, pole „Miejsce” okna Medyka — `cpredChromeSlotLabel(choice)` (`CpredChromeSlotChoice.bio`). Gniazda dokładane innej rodzinie (System nasłuchowy) to `extraSlots` + `extraSlotsFamily` na wpisie i wierszu, liczone `cyberwareExtraSlots` (największa wartość, tylko przy podstawie rodziny); `cyberwareRemovalBlock` pilnuje, żeby ich wyjęcie nie zostawiło opcji bez gniazd. Nowe pole miejsca wszczepu dopisuje się w czterech miejscach naraz: `CyberwareInstallation` / `CyberwareSlotFields`, `cyberwarePlacementFields` (montaż i `cyberware-backfill`), czytnik wiersza w `character.ts`, `CyberwareEntry` + walidacja w `compendium.ts` i `slotFieldsOf` w `chromefit.ts`. Rana Krytyczna zamyka pudełka wyłącznie przez `CYBERWARE_INJURY_BOXES` (id wpisu rany → pudełka) — czwarty argument `cyberwareInstallRefusal(…, injuries)`, odmowa `CRITICAL_INJURY`; okno Medyka podaje `patient.criticalInjuries`, montaż MG — `data.criticalInjuries`. Pamięć czipów to `CpredCharacterData.knownChips` z kluczami **wyłącznie** `cpredChipKey(wiersz)` (wpis; Czip Umiejętności — `wpis|Umiejętność`, bez Umiejętności `null`), pisze ją `performInstall` (znany klucz → UC 0, dopisek „znany czip” na karcie) i `performRemoval`; łata gracza z `knownChips` — `FORBIDDEN`, MG może. Wyjęty Czip Umiejętności niesie `skillId` na wierszu Wyposażenia (`CpredGearRow.skillId`, tylko przy `skillChip`, poza `GEAR_FREE`, nie skleja się z innym), a `character:cyberware` przyjmuje `skillId` (wybór sztuki z plecaka: nagrana na tę Umiejętność, potem świeża). Czip gracza w walce płaci Akcję `CPRED_ACTION_CHIP` figurą karty (`characterFigure` + `requireTurnSpend` po odmowach, przed skutkiem); MG dalej `refuseInCombat`. Karta czatu chromu karty bez właściciela to `gmroll` (`postCard`). Testy: `chrome-79d.test.ts`, `cyberware.test.ts` › „etap 79d1”.
- **Werdykt dopasowania chromu w Kompendium pokazują wyłącznie `ChromeFitLine` i `ChromeFitBadge` z `components/ChromeFit.tsx` (hook `useChromeFit(postać)`), a postać zakupu dla listy i karty wpisu wybiera jeden `useBuyTarget` (`CompendiumPanel.tsx`) ze stanu `compendiumStore.buyTargetId` (04.12, etap 78b)** — kolejność postaci: z „+” na sylwetce, wybrana w karcie wpisu (`setBuyTarget`), karta na wierzchu, pierwsza z drużyny; nie wracaj do lokalnego `useState` w `EntryCard`, bo znaczek ✓/⚠ na liście i linia na karcie mówiłyby o różnych postaciach. Linia stoi nad rzędem zakupu (gracz i MG), odsyłacze `links` otwierają wpis podstawy (`select`). **„Kup mimo to”**: przy `fit.confirm` u gracza pierwsze kliknięcie „Kup do Wyposażenia” tylko uzbraja przycisk (`armedFor` = `wpis|postać`, więc zmiana wpisu lub postaci rozbraja bez efektu), drugie kupuje; MG kupuje od razu (decyzja MG 1). Znaczek stoi **poza** `.compendium-row-name` — nazwa wiersza zostaje nazwą wpisu (fikstury E2E `compendiumEntry`, `listNames` w `t76`); podstawy znaczka nie mają. „Wymaga” i „Do tego” (dopiski Cyberdeka) w `CompendiumEntryInfo` idą z `ChromeRequirementStats` — także w dymku przedmiotu sklepu. E2E: ostatni krok `54-cyborgizacje/t77-chrom-u-medyka`.
- **Czy chrom pasuje do ciała przed zakupem, liczy wyłącznie `cpredChromeFit(cpredChromeFitBody(wszczepy, wyposażenie, katalog), wpis)` (`systems/cpred/chromefit.ts`), a „Wymaga” — `cpredChromeRequirementText` (04.12, etap 78a)** — ciało do werdyktu liczy się **raz na postać** (`cpredChromeFitBody`): wszczepy plus **podstawy i Gniazda czipów z Wyposażenia** posadzone w pierwszym wolnym pudełku (opcji z plecaka nie liczy — decyzja MG 04.12); werdykt wpisu to odmowa Medyka (`cyberwareInstallRefusal`) w **najlepszym pudełku** rodziny, więc nie rozjedzie się z oknem „🦾 Cyborgizacje…”. Werdykty: `fits` / `fitsAfterGear` (`viaGear` — nazwy z plecaka) / `missingFoundation` / `noSlots` / `poolFull` / `noChipSocket` / `placeTaken` / `needsPair`; **`confirm` („Kup mimo to”) ma wyłącznie `missingFoundation`** (decyzja MG 04.12), `ok` (znaczek ✓) — `fits` i `fitsAfterGear`; `links` to wpisy podstawy z katalogu (czip bez Sprzęgu — Sprzęg i Gniazdo czipów). `null` dla Borgizacji, wpisu bez rodziny i spoza chromu — bez znaczka. Zdania gracza (`message`) składa moduł, nie UI. „Wymaga” z pól wpisu („Cyberręka (podstawa) · 3 gniazda”, „Para cyberoczu · 1 gniazdo w każdym”, „Gniazdo czipów”); Borgizacje, rodziny bez podstawy i wpisy MG zostają przy surowym `requires`. Wymaganie spoza gniazd, które VTT tylko pokazuje, dopisujesz do `CPRED_CHROME_EXTRA_REQUIREMENTS` (klucz — id wpisu, dziś Cyberdek), nie do UI. `economy:buy` się nie zmienia. Testy: `chromefit.test.ts`.
- **Medyk-NPC z półką chromu we wzorcu to cztery rzeczy na figurze: `merchant`, `system.assortment` z `cyberware`, `system.medicalService` i Chirurgia w `system.medicine` (04.12, etap 77d; od 09.12 Doktor Kostka w „Zakładzie ripperdoca”, etap 66j)** — okno „🦾 Cyborgizacje…” pojawia się przy figurze tylko z `medicalService: true` i Chirurgią ≥ 1 (`cpredSurgeonOffers`), terapię daje Technologia Medyczna z przydziału Farmaceutyków / Kriosystemów (`cpredSurgeonTreatsHumanity`), a półka bierze się **wyłącznie** z asortymentu sklepu przy jej karcie (`figures[].merchant` + `system.assortment`, umowa „Sklep na karcie figury wzorca” na górze `mapa`): `{ base: 0, categories: { cyberware: N } }` to sam chrom do poziomu N bez innych towarów i bez skupu, cena = katalog × `priceMul`. Bez sklepu Medyk-NPC robi tylko plecak, wyjęcie i terapię. „Zakład ripperdoca” ma ten kształt (Kostka: `cyberware: 3`, `priceMul: 100`); **Wróbel od 09.12 (MG) sklepu nie ma** — E2E chromu stawia jej dawną półkę ręką MG (`openDoctorShelf` w `fixtures/chrom.ts`, wołane z `buildChromeStart` i `t77`); notatka sceny opisuje okno, nie „ripperdoka MG”. **E2E całej drogi gracza to `54-cyborgizacje/t77-chrom-u-medyka`** (`po-T6`, gracze w Firefoksie: zakup w Kompendium → montaż z plecaka u Wróbel, półka, „Wyjmij u Medyka…”, terapia, odmowy z daleka, Iskra z „Operuję”); T6a 6.3 idzie tą samą drogą u Iskry, a `t76-sylwetka` sprawdza „+” u gracza przy Medyku obok. Test wzorca: `scene-templates.test.ts` › „Klinika weterynaryjna”.
- **Okno „🦾 Cyborgizacje…” to `ChromeClinicWindow.tsx` + `chromeClinicStore`, a „Medyk obok” liczy wyłącznie `surgeonNear` / `useSurgeonNear` (`chrome-reach.ts`) (04.12, etap 77c)** — okno otwiera menu figury z `TokenView.chromeClinic` (gracz — także własna figura Medyka, sam sobie z galerii; MG — każda), „+” na sylwetce gracza (`CyberwareBody`, poza kratką czipu) i „Wyjmij u Medyka…” w panelu szczegółów (`CyberwareDetails`) — zawsze przez `useChromeClinicStore.open(figuraMedyka, { characterId, tab, spot, rowId })`; każde otwarcie podbija `nonce`, a okno ustawia od niego pacjenta, zakładkę i zaznaczenie. Zakładki to `CPRED_CHROME_SERVICES` z oferty serwera (pozycje wyszarzone na końcu listy, powód z `chromeErrorText(item.blocked)`), półkę zawęża szukanie, rodzina (`entry.type`) i miejsce z „+” (`cyberwareFitsSpot`, pasek „Miejsce: … ✕”); rachunek i `expectPrice` z **tej samej** `cpredChromeBill`, pudełko z `item.slots` (z „+” — `cyberwareSpotBodySlot`). `chromeOffer` idzie **bez kolejki kości** (`emitTableAck` — pytanie nie czeka na animację montażu), `chromeOperate` z kolejką; potwierdzenie, które przyjdzie po ponownym otwarciu okna (inny `nonce`), niczego w nim nie zmienia. Gracz: etykiety „+” mówią „wszczep u Medyka” / „kup w Kompendium” (`VIA_WORDS`), pasek Kompendium „Pasuje do:” zamiast „Montaż:”, panel szczegółów bez „Usuń wszczep” — czip „Bez operacji” ma „Wyjmij do Wyposażenia”, reszta „Wyjmij u Medyka…” tylko przy Medyku obok. Nowe wejście do okna — przez `open` z `focus`, nie przez własny stan. Test: `chrome-reach.test.ts`.
- **Chrom gracza wszczepia, wyjmuje i leczy wyłącznie Medyk z Chirurgią przy figurze — `systems/cpred/chromeclinic.ts` + `realtime/chrome-clinic.ts` (`chrome:offer`, `chrome:operate`) (03.12, etap 77a)** — `character:cyberware` odmawia graczowi `CHROME_AT_MEDTECH` (install / remove / therapy; MG bez zmian) — **poza czipem „Bez operacji”** (`cyberwarePlayerPlugsIn`, zmiana decyzji MG 03.12): ten gracz wkłada sam z Wyposażenia (`installOnly`; inna płatność → `CHIP_FROM_GEAR`) i wyjmuje do Wyposażenia (`refusePlayerChrome` w `cyberware.ts`), a `cyberware:surgeons` / `cyberware:request` (negocjacja #41) nie istnieją. Kto jest Medykiem-chirurgiem, mówi **wyłącznie** `cpredSurgeonOffers(karta, rejestr, owned)` (Chirurgia ≥ 1; NPC dodatkowo `medicalService`), terapię prowadzi tylko `cpredSurgeonTreatsHumanity` (Technologia Medyczna ≥ 1, MG 03.12); figura niesie to publicznie jako `TokenView.chromeClinic` (`LinkedSheet.chromeClinic`, karta gracza tylko `playReady`). Ofertę i rachunek liczy **jedna** para: `cpredChromeOffer(pacjent, medyk, półka, rejestr, entryOf, { selfInstall })` (pozycje `shelf:<wpis>` / `gear:<wpis>` / `remove:<wiersz>` / `therapy:<rodzaj>`, każda z ceną, PT, pudełkami `slots` z odmową s. 111 i powodem `blocked` — także `HAS_OPTIONS` z `cyberwareRemovalBlock`, `HUMANITY_FULL`, `NO_MEDTECH_SKILL`, `SELF_INSTALL`) i `cpredChromeBill(oferta, itemId, bodySlot)` (`BODY_SLOT_REQUIRED` przy kilku pudełkach). Ceny: półka = katalog × `priceMul` sklepu Medyka-NPC-a (`cpredAssortmentCyberware`, MG 03.12), plecak i wyjęcie = `cpredChromeLabourPrice` (s. 375, cennik domowy; „Bez operacji” 0), terapia = `HUMANITY_THERAPY_DEFINITIONS`. Serwer: zasięg ręki jak klinika (`CHROME_OUT_OF_REACH`), `expectPrice` ≠ cena → `QUOTE_CHANGED`, brak ed przed kośćmi, `refuseInCombat`; zabieg **wyłącznie** przez `performInstall` (Test `surgeonRollFor`), `performRemoval({ toGear: true })` (wiersz do Wyposażenia ze stemplem Ulepszania, bez Testu) i `performTherapy({ test: medtechRollFor })` (porażka: pieniądze schodzą, Człowieczeństwo stoi) z `cyberware.ts`, pieniądze `payBill` z `payee` = karta Medyka. Medyk **gracza** (bez półki): gdy zamawia ktoś inny niż jego właściciel i nie MG, `chrome:operate` kładzie kartę czatu `surgery` (`SurgeryRequestEntry` z `itemId`, `service`, `price`, `surgeonTokenId`, `bodySlot`) i zwraca `pending`; `cyberware:respond` `operate` (Medyk / MG) woła `operateRequest`, które składa wizytę, ofertę i rachunek **od nowa** (cena z karty = `expectPrice`); `decline` / `cancel` zamykają. Karta bez `itemId` (#41 sprzed 03.12) da się tylko zamknąć. Nowa usługa Medyka — pozycja w `cpredChromeOffer` + gałąź `performService`, nie nowe zdarzenie. Test: `chromeclinic.test.ts` (shared), `chrome-clinic.test.ts` (serwer).
- **Miejsce wszczepu na sylwetce liczy `cyberwareSlotFamily` + `bodySlotsForRow`, a okna strony „Cyborgizacje” — `cyberwareBodyWindows` (02.12, etap 76a)** — rodzina gniazd to `slotFamily ?? type` (Uchwyt podskórny: `cyberlimb` w Sprzęgu), ręka czy noga to `limb` (`arm`/`leg`, brak = oba); gniazdo do wyboru zawsze z `bodySlotsForRow(row)`, nigdy z `bodySlotsForType`. Czip (`chip`) siedzi w Gnieździe czipów (`chipSockets`), nie w gnieździe Sprzęgu (`cyberwareSlotsTaken` = 0), pojemność `cyberwareCapacity().chips`; wbudowanych Gniazd zero (`CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS`). Montaż w pudełko: `bodySlot` w `character:cyberware` i `cyberware:request`, `requireInstallBodySlot` (pudełko nie do tego wpisu → `BODY_SLOT_MISMATCH`, także MG), `cyberwareInstallRefusal(rows, entry, bodySlot)` → `NO_SLOTS_HERE` / `PLACE_TAKEN` / `NO_CHIP_SOCKET` (MG przechodzi, karta czatu zapisuje zdaniem `cyberwareInstallRefusalMessage`). Nowe pole miejsca/czipu: wpis (`validateCyberware`), wiersz (`validateCharacterDataPatch`), `cyberwarePlacementFields` (kopia przy montażu **i** `cyberwareBackfillRow`), edytor Kompendium, parser. Stare wiersze uzupełnia `server/src/cyberware-backfill.ts` — idempotentnie, przy każdym starcie i po każdym imporcie paczki (bez znacznika i daty). Ikona: `cpredCyberwareIcon` / `cpredCyberwareRowIcon` (`cyberwareicons.ts`) — `icon` wpisu z `cyberware-icons.json` albo edytora MG, bez niego z pól, nigdy z nazwy.
- **Test E2E pojedynczej Zdolności Roli mieszka w `52-role/t71-<rola>.spec.ts`, a `t8c-zdolnosci` pilnuje tylko wieloklasowości (18.11, etap 71h1)** — nowa mechanika Roli dostaje test w pliku swojej Roli (start z `role-start`, fikstura `fixtures/role.ts`, `@szybkie`), z nazwą zaczynającą się identyfikatorem wiersza `role-macierz.md` albo pozycji bramki (`TEC-16 G16 …`): klik w UI, skutek z bazy (`cardData`, `rollAfter`), odmowa z gniazda gracza. Ranga wyższa niż 4 z `role-start` — MG podnosi ją łatą `roleAbilityRank` w teście (jak `STR-13 G31`, `SOL` ranga 8). `t8c-zdolnosci` (karta „Wielorak”, siedem Ról) zostaje przy rzeczach, które istnieją tylko na karcie wieloklasowej: panele z rangami dawnych Ról, próg Moto z rangi dawnej Roli, siatka paneli (#76, #77) — nie dokładaj tam asercji jednej Zdolności.
- **Zdania o regułach w `roleability.ts` to parafraza ze stroną, a pilnuje tego `licensing.test.ts` (18.11, etap 71g2, G37)** — nowy opis Zdolności, szczebel drabiny, wiersz tabeli albo komentarz o regule piszesz **własnymi słowami** (komentarz po angielsku) z `s. N`; dosłownie wolno tylko nazwy i listy nazw. Test „no rulebook sentences in committed code” (`packages/server/src/licensing.test.ts`) porównuje pliki z listy `guarded` z prywatnym podręcznikiem (ciągi ≥ 6 słów) i dopuszcza wyłącznie `NAME_LISTS`; bez `data/private` się pomija. Nowa lista nazw — dopisz do `NAME_LISTS`; nowo przepisany plik — do `guarded`. Miara i granice — `decyzje-i-uproszczenia.md` („Parafraza zdań podręcznika…”).
- **Pakiet Roli Krawędziarza to `edgerunnerKits` w `creation.json`, a wybory „lub” to `CpredCreationDraft.kitPicks` (17.11, etap 71g1)** — slot to lista alternatyw, alternatywa to lista rzeczy `{ id, qty, weaponType }` (`CpredKitItem`; amunicja w paczkach z typem broni jak klucz koszyka). Wszystko idzie przez **te same** funkcje co wyposażenie Kompletnego Pakietu: `creationRoleKit` (linie z `qty`, `count`, `weaponTypeId`; dla Krawędziarza sloty stałe + wybrane), `creationKitSheetRows` (broń i pancerz sztuka po sztuce, sprzęt jednym wierszem z licznikiem, amunicja pudełkiem), `creationKitEntryIds` (co `purchaseLookup` pobiera przy `creation:finish`). Kreator rysuje wybory z `creationKitPickSlots`; brak to `kitPicks` w `creationIssues` (krok „Wyposażenie”), łata niesie całą mapę (`readKitPicks` — zła para unieważnia łatę, przy odczycie szkicu wypada), zmiana Roli i metody czyści ją w `mergeCreationDraft` i mówi o tym `creationChangeEffect`. Strój idzie prozą do `notes` (`creationKitClothingNote` w `creationToCharacterData`). Nowa rzecz pakietu to wiersz danych, nie kod; parser przenosi sekcję bez zmian (`existing_section`).
- **Środek za punkt Farmaceutyków to `pharmaPicks` na karcie, pisane wyłącznie przez `character:pharma-pick` (17.11, etap 71g1, D2)** — dostęp liczy **zawsze** `cpredPharmaAccess(punkty, pharmaPicks)` (pierwsze N wyborów), wybór `cpredPickPharma`, zdjęcie (tylko MG, `remove`) `cpredUnpickPharma`; `character:update` odmawia łaty z `pharmaPicks` każdemu. Karta zapisana bez pola dostaje w `parseCharacterData` środki z kolejności tabeli (`cpredLegacyPharmaPicks`) — nowa karta zaczyna od `[]`, więc punkty wpisane ręką MG też czekają na wybór. Kto sprawdza dostęp do środka w nowym miejscu, podaje `pharmaPicks`.
- **Zamiana Roli ręką MG to `character:role-change` z `gmSwap` (17.11, etap 71g1, G35)** — `planCpredRoleChange(…, { gmSwap: true })`: tylko Rola z `formerRoles` (`NOT_HELD`), bez bramki i bez PD; od gracza `FORBIDDEN`. Powrót gracza do Roli z karty kosztuje 60 PD jak nowa Rola (D3) i zachowuje rangę. Przycisk „Zrób główną” przy wierszu Roli poprzedniej w Awansie woła to samo zdarzenie (gracz — zakup, MG — `gmSwap`).
- **Zasoby narracyjne Ról to cztery pola karty pisane wyłącznie przez `realtime/role-records.ts` (16.11, etap 71f)** — `fans` (`rolefans.ts`), `rumourWeek` i `publications` (`rolerumours.ts`), `backupCalls` (`backuplog.ts`); `character:update` odmawia łaty z każdym z nich **także MG** (`FORBIDDEN`), a czytniki `readCpred…` przyjmują starą kartę bez pola. Rzut dokłada do nich przez dwa haki w `performScopedRoll`: `requireCharismaStart` **przed kośćmi** (nowi fani nie w walce, grupa nie pamięta odmowy — planer nie zna zegara, więc blokadę czasu sprawdza tylko serwer) i `settleCharisma` / `settlePublication` / `countRumourRoll` **po nich** (dopisek do `outcome.detail`). Prośba Rockera niesie `charismaFanGroupId` (bez grupy tej wielkości planer zwraca `NO_FAN_GROUP`), publikacja `reliabilityTopic` (+ `reliabilityNewInfo`); kto wysyła `kind: 'charisma'` / `'reliability'` z nowego miejsca, musi je podać. Ręka MG: `character:fans` (`add` / `remove` / `unblock`; `rename` także właściciel) i `character:publication` (`remove`). Nowy zasób Roli z terminem albo licznikiem dopisuje się tu, nie w `roleability.ts`. Druga broń funkcjonariusza Wsparcia to `CpredBackupTier.secondWeapon` → `createStatistToken({ extraWeapons })` (wiersze `statist-extra-N` obok wiersza szybkiego profilu).
- **Lojalność na zamknięciu sesji liczy `teamloyalty.ts`, a woła ją `endSession` (`closeTeamsForSession`) (16.11, etap 71e)** — dodatnia zmiana z tabeli zapisuje na wierszu zespołu `grew` (`cpredTeamMemberChanged`), zamknięcie sesji (każda droga: MG, zegar, administrator) ścina ponad 10, stawia `neglectDue` pracownikom bez wzrostu i zbiera ujemnych (`cpredTeamAfterSession`) — jeden wiersz `gmaction` na Korpo. Propozycję −1 przyjmuje wiersz tabeli `CPRED_LOYALTY_NEGLECT_ID`, odrzuca `character:team-loyalty` z `dismissNeglect`; pola `endSession` w ładunku już nie ma. Następca (`replacement`) płaci `CPRED_LOYALTY_REPLACEMENT_FEE` przez `applyBalance` w tym samym zapisie co roster (odmowa `NOT_ENOUGH_EDDIES` przed kośćmi). Nowy pracownik staje na aktywnej scenie obok figury Korpo (`placeBesideEmployer` → `createCharacterToken(…, near)`); błąd stawiania nie psuje zatrudnienia. Test: `teamloyalty.test.ts`, `trade71e.test.ts`.
- **Praca Twórcy to rodzaje rzutu `itemUpgrade` i `fabricate` na rurze naprawy, a reguły mieszkają w `fabrication.ts` (16.11, etap 71d2)** — rodzaje pracy Technika zbiera `CPRED_WORK_ROLL_KINDS` (`isCpredWorkRollKind` w planerze, w `resolveRequest` serwera i w `loadWorkCup`); cel to `CpredRepairTarget` z dwoma nowymi rodzajami: `{ kind: 'item', characterId, list, rowId }` (wiersz karty drużyny, `CPRED_WORK_ITEM_LISTS`) i `{ kind: 'entry', entryId }` (wpis Kompendium), klucz listy i `data-*` — `cpredWorkTargetKey`. Planer (`planWorkRoll`) pilnuje, który cel pasuje do której pracy (`WORK_TARGET_KINDS`) i dokłada **własną** Specjalizację (Ulepszanie / Wytwarzanie), nigdy Naprawy (TEC-03). Warunki pracy wpisuje `resolveWorkRequest` (`realtime/repair-work.ts`): PT i czas `cpredFabricationWorkTask` z pasma, Umiejętność `cpredItemTechSkillId` / `cpredEntryTechSkillId`, surowce `cpredUpgradeMaterialsCost` / `cpredFabricateMaterialsCost`, odmowy `cpredTechItemUpgradeProblem` / `cpredFabricateProblem` (tablica `CPRED_FABRICATION_PROBLEMS`), a Wytwarzanie gracza przechodzi `requireUnlockedTier` jak zakup. Skutek po kościach: `upgradeItem` (stempel `cpredApplyItemUpgrade`, ta sama co menu MG) i `fabricateItem` (`cpredFabricatedRow` = `purchasedSheetRow`, wszczep do Wyposażenia), opłata i zapis karty jednym ruchem `payAndSave`. Lista rzeczy do Ulepszania przychodzi w `repair:targets` (pole `items`, tylko dla karty z Ulepszaniem). Planer `fabrication.ts` **nie importuje** — warunki wpisuje serwer, a moduł ciągnie za sobą `shopping.ts` i `itemupgrade.ts` (ostrożnie z cyklami, pułapka z 15.11 na górze `testy`). UI: `ItemUpgradeWork` i `FabricateWork` w `TeamWorkshop` (`RepairWork.tsx`). Nowa praca Technika = nowy rodzaj w `CPRED_WORK_ROLL_KINDS`, `WORK_TARGET_KINDS`, `WORK_TITLES` (planer), `WORK_CLOCK_LABELS` (serwer) i `WORK_CUP_TITLES` (kubek).
- **Kriopompa to wiersz Wyposażenia z `cryoUsed`, pacjent w kriośnie to pole karty `cryo` — `cryo.ts` + `realtime/cryo.ts` (16.11, etap 71d2)** — pompę rozpoznaje **wyłącznie** `cpredIsCryopump` (wpis `gear.kriopompa` albo nazwa), ładunki `cpredCryopumpCharges` (pojemność z Obsługi kriosystemów **trzymającego** Medyka); `cryoUsed` czytnik zostawia tylko na pompie (`readCpredCryoUsed`), a łata gracza go nie zmieni (`ITEM_LOCKED`, pole spoza `GEAR_FREE`). Cztery czynności jednym zdarzeniem `character:cryo` (`grant` / `freeze` / `thaw` / `refill`, odmowy `CPRED_CRYO_PROBLEMS`); zamrożenie płaci Akcję `CPRED_ACTION_CRYO` przez `requireTurnSpend` przed skutkiem i bierze cel `resolveDoseTarget` (zasięg ramienia, jak dawka). `cryo` i `cryoPumpGranted` pisze tylko to zdarzenie — `character:update` odmawia `cryo` **u wszystkich**, `cryoPumpGranted` u gracza. „Czy rzuca przeciw śmierci” mówi `sheetOwesDeathSave` (`cryo` → nie), a rzut `deathSave` na zamrożonej karcie odmawia `IN_CRYO`. UI: `CryoGrantButton` (panel Medycyny), `CryoPumpSection` (pod dawkami), `CryoPatientNote` (pod ranami).
- **Skutki Ulepszania Technika czyta się z `CpredItemRow.upgrade` funkcjami `itemupgrade.ts` (15.11, etap 71d1)** — co wolno czym: `cpredItemUpgradeProblem` / `cpredUpgradesForTarget` (podmiot `CpredUpgradeSubject`: broń z `resolved`, pancerz, Wyposażenie z wpisem, wszczep); stempel: `cpredApplyItemUpgrade` (zmienia raz liczby zapisane w wierszu: +1 OB, gniazdo opcji wszczepu bazowego). Odczyt: **broń z karty to `cpredUpgradedWeapon(resolveWeapon(entry), row.upgrade)`** — tak czyta planer ataku i montaż dodatków na serwerze (`attacks.ts`) i podgląd ataku oraz karta u klienta; nowe miejsce, które czyta gniazda, jakość albo „do ukrycia” broni gracza, robi to samo. Dek: `cpredPlugDeck` dolicza gniazdo, `CpredCyberdeck.upgrade` wraca na wiersz przy odpięciu. UC: `cpredUpgradedHumanityLoss` w `performInstall` (znaleziona sztuka ze stemplem idzie pierwsza). Stempel wpisuje dziś MG (`ItemUpgrade.tsx`, łata karty — gracz `ITEM_LOCKED`); Test Technika z 71d2 stempluje tą samą `cpredApplyItemUpgrade`. Sufit gniazd broni: `CPRED_WEAPON_SLOTS_CEILING` (4), nie `CPRED_ATTACHMENT_SLOTS_MAX` (ile zjada jeden dodatek).
- **Zwykła naprawa i montaż Technikiem to rodzaje rzutu `repair` i `vehicleUpgrade`, a cel i warunki pracy zna tylko serwer — `realtime/repair-work.ts` (15.11, etap 71c2)** — żądanie niesie `repairTarget` (`{ kind: 'armor', characterId, armorRowId }` albo `{ kind: 'vehicle', vehicleId }`), `repairSkillId` (podgląd kubka) i przy montażu `vehicleUpgradeId`; `resolveWorkRequest` sprawdza cel (karta drużyny — `requireTeamCard`, auto karty drużyny), wpisuje Umiejętność z celu i `work` (PT, minuty, nazwa celu, cena surowców) — `work` z ładunku klienta wycina `resolveRollRequest`. Planer `planWorkRoll` (`rolls.ts`) dokłada Naprawę albo Ulepszanie i Moto; `requireWorkStart` odmawia w walce (`COMBAT_LOCKED`) i bez surowców (`NOT_ENOUGH_EDDIES`), `settleWork` po kościach zapisuje skutek i stawia `RollResult.clock`. Reguły bez pojazdów mieszkają w `repair.ts` (czyta go planer), z pojazdami — w `vehiclework.ts` (**nie importuj pojazdów ani warsztatu do `repair.ts`** — cykl importów, pułapka na górze `testy`). Pełna naprawa pancerza to `cpredArmorRepaired` (pełne OB, bez łaty i śladu), auta — `cpredVehicleRepaired`; montaż Technikiem stempluje wiersz ulepszenia `techUpgrade` („raz na auto”, `cpredTechVehicleUpgradeProblem`). Lista robót drużyny: `repair:targets` (`TeamWorkshop` w panelu Twórcy); przyciski na karcie: `ArmorRepairButton`, `VehicleRepairButton` (`RepairWork.tsx`), kubek: `loadWorkCup`. Nowa praca Twórcy (71d2: Ulepszanie przedmiotu, Wytwarzanie) to nowy `task` w `CpredWorkPlan` tą samą drogą, z czasem przez `RollResult.clock`.
- **Tabor Rodziny jako stan: `systems/cpred/fleet.ts` + `realtime/fleet.ts` (15.11, etap 71c1)** — stan auta Taboru siedzi **na pojeździe**, nie na karcie: `CpredVehicleStats.inUseFrom` / `inUseUntil` / `familyRepairUntil` (minuty zegara świata) i `fleetJoined` (auto dołożone przez Głowę Rodziny), czyta je `readCpredVehicle`, a łata MG `cpredVehiclePatch` przenosi je przez `...current`. **„Czy auto jest w Taborze” mówi wyłącznie `cpredIsFleetVehicle`** (wiersz awansu albo `fleetJoined`) — sam `fleetRowId` sprawdza się tylko tam, gdzie chodzi o wiersz karty (przekazanie auta, usunięcie, wiersze ulepszeń z awansu). Zdarzenia `vehicle:fleet-use`, `vehicle:family-repair`, `vehicle:fleet-join`, `vehicle:family-upgrade` i `character:fleet-gift` sprawdzają kartę **właściciela auta** przez `requireWallet` (gracz własną, MG każdą); odmowy z tablic `CPRED_FLEET_USE_PROBLEMS`, `CPRED_FAMILY_REPAIR_PROBLEMS`, `CPRED_FLEET_GIFT_PROBLEMS`, w kliencie `fleetErrorText`. `fleetGift` na karcie pisze tylko `character:fleet-gift` — łata gracza z tym polem dostaje `FORBIDDEN`. Wybór wiersza „Pojazd” spoza tabeli s. 162 odmawia `character:update` (`NOT_FLEET_VEHICLE`, `cpredFleetVehicleEntry`). UI: `FleetVehicleControls` na karcie auta, prezent od Rodziny w `MotoPanel`.
- **Zdolność z karty płaci Akcję figurą, którą znajduje serwer — `characterFigure` (15.11, etap 71c0, #84)** — `combat-actions.ts`: `tokenId` z ładunku wskazuje figurę wprost (musi być tej karty), a bez niego serwer bierze figurę karty grającą w walce od rundy 1, potem figurę na oglądanej scenie; `null` = karta działa „w fikcji”. Woła ją Zmysł Walki, Wsparcie i Prowizorka (`character-rolls.ts`). **Nowa Zdolność, która kosztuje Akcję, idzie tą funkcją**, nigdy warunkiem `payload.tokenId !== undefined` — panel karty go nie zna, a podrobione zdarzenie bez niego było darmowe.
- **Prowizorka to rzut `fieldRepair`, naprawa przedmiotów mieszka w `repair.ts` (15.11, etap 71c0, #85/#86)** — planer `planFieldRepairRoll` (`rolls.ts`), odmowy z `cpredFieldRepairProblem` (te same kody na guziku, w planerze i na serwerze), PT wpisuje serwer (`resolveFieldRepairRequest` → `cpredRepairDv` z pasma wpisu Kompendium, pole `fieldRepairDv` wycinane z żądania). Skutek pisze `applyFieldRepair` po rzucie; `character:field-repair` zostało tylko „Koniec prowizorki” (`undo`) i stawia `fieldRepairSpent`. Ślad schodzi w `cpredSettledArmorRow` (`normalizeCharacterData`) przy pełnym OB bez łaty — nowa droga pełnej naprawy (71c2) nie musi o nim pamiętać, wystarczy, że odda pełne OB.

- **Prośba o operację zamyka się wynikiem Testu — `SurgeryResolutionKind` `failed` (31.10)** — `performInstall` (`realtime/cyberware.ts`) zwraca `{ messageId, failed }`, `operate` w `realtime/surgery.ts` oddaje `'operated' | 'failed'`, a `close` zapisuje ten rodzaj (pieniądze i tak zeszły, więc `price` zostaje). Klient: `failed` to czerwona plakietka `chat-inventory-badge--failed`, karta nie przygasa jak odmowa. Nowy wynik operacji = rodzaj w `SurgeryResolutionKind` + napis w `SURGERY_RESOLUTION_LABELS`.
- **Człowieczeństwo gracz ręką tylko traci, a łata listy przedmiotów ma unikalne id (31.10, zlecenie MG)** — `character:update` odmawia graczowi `FORBIDDEN`, gdy `humanityCurrent` rośnie (jak `luckCurrent` z 22.10); pole na karcie ma u gracza `max` = bieżąca wartość. Wzrost dają tylko terapia i wyjęcie wszczepu (`character:cyberware`) oraz MG. `validateCharacterDataPatch` odrzuca `weapons`/`armor`/`gear`/`cyberware` z powtórzonym id — inaczej łata `[B, B]` zamiast `[A, B]` przechodziła `cpredPlayerItemPatchProblem` i dublowała wszczep bez montażu i Utraty. Sprawdzenie stoi w ścieżce łaty, **nie** w `validateRows`: `parseCharacterData` jest tolerancyjny i nie może zgubić listy. Testy: `character-rolls.test.ts` › „lower Humanity…”, `character.test.ts` › „two rows sharing an id”.
- **Pojazd to wiersz `Vehicle`, a Tabor Rodziny jest jego źródłem (30.10, etap 65a)** — rdzeń (`shared/src/vehicles.ts`) zna bryłę (rozmiar w kratkach, układ foteli `VEHICLE_LAYOUTS`), liczby CP RED leżą w `Vehicle.system` i czyta je **wyłącznie** `readCpredVehicle` (`systems/cpred/vehicles.ts`); sufity z ulepszeń liczy `cpredVehicleDerived`, reguły montażu `cpredVehicleUpgradeProblem`/`…UpgradesProblem`. Wiersz Taboru `vehicle` niesie `compendiumId` + `vehicleId`, `upgrade` — `vehicleId` + `upgradeId`; kategorię wiersza daje `cpredFleetRowLevel` (klient i serwer). Serwer w `character:update` woła `prepareFleet` (po wszystkich odmowach, przed zapisem) i `syncFleetVehicles` (po zapisie) z `server/src/vehicles.ts` — ulepszenia z Taboru siedzą w pojeździe z `fleetRowId` i okno MG ich nie rusza. Nowe ulepszenie: wiersz `CPRED_VEHICLE_UPGRADES`; nowy pojazd z podręcznika: lista w `tools/import/parse-vehicles.py`.
- **Gracz wszczepia tylko z Testem montażu (24.10, zlecenie MG)** — _od 03.12 (77a) gracz nie montuje przez `character:cyberware` wcale — wpis na górze sekcji; to niżej dotyczy już tylko montażu MG._ czy wpis wymaga chirurga, mówi **wyłącznie** `cyberwareNeedsSurgeon` (`systems/cpred/cyberware.ts`: każde miejsce z PT; „Bez operacji” i wpis bez miejsca — nie). `installCyberware` odmawia graczowi `SURGEON_REQUIRED`, gdy `resolveSurgeon` nie dał chirurga (także przy „Znaleziony”), **po** odmowach gniazd z s. 111, przed pieniędzmi i kośćmi. Drogi gracza: własny Medyk z Chirurgią (`surgeon.kind: 'character'`) albo prośba do Medyka innego gracza (`cyberware:request`, zawsze z Testem); bez Testu i ripperdokiem montuje **tylko MG**. Klient: u gracza lista chirurgów zaczyna się wyłączonym „Kto operuje?”, a `surgeonMissing` wyszarza „Zainstaluj” i „Znaleziony” z podpowiedzią. Nowa droga montażu dla gracza też przechodzi przez tę odmowę.
- **Chrom i sprzęt, które zmieniają liczby, to wiersz `CPRED_CHROME_MODS` (`systems/cpred/chromestats.ts`) (24.10, etap 59a)** — nowy wszczep albo sprzęt z premią to wiersz tabeli (rozpoznanie: `compendiumIds` albo `names` przez `normalizeChromeName`; nośnik `cyberware`/`gear`), nigdy `if` w planerze. Cechy: wszczepy wchodzą **przed** Człowieczeństwem i efektami (`cpredChromeStats`, rusza PW/Próg Ran/Przeżywalność przez `cpredSheetHpMax` i `cpredSheetDeathSaveTarget`), podłączony egzoszkielet **po** efektach i tylko do rzutów (`cpredGearStatSteps`, `cpredEffectiveStats(sheet, { gear: false })` go pomija). Wiersze rozbicia Cechy daje **wyłącznie** `cpredStatModifierRows` (Test i atak). Poziom Umiejętności w regułach to **`cpredSkillLevel`** (wyuczony albo czip), nie `data.skills[id]` — wprost czyta je tylko awans i kreator. Premia z chromu do Umiejętności: `cpredChromeSkillBonus` (największa, nie suma), wiersz w `skillBreakdown`, w sumie `cpredCheckBase` i w kubku ręcznym (`loadStabilizeCup`, `loadTreatInjuryCup`). Wymagań z opisu nie egzekwujemy — `cpredChromeRequirementNote` dla karty.
- **Awans to koszyk, a wpis rejestru cofa MG (24.10, zlecenie MG)** — „Podnieś” w `AdvancementPanel` tylko dokłada krok do koszyka; ceny, poziomy i stan karty „po zmianach” liczy **wyłącznie** `planCpredAdvances` (`systems/cpred/advancement.ts`), ta sama funkcja, którą `character:advance { steps }` przyjmuje koszyk (całe albo wcale, wiersz rejestru na krok, łata kroku z `cpredAdvanceSheetPatch`). Każdy nowy zapis do puli PD, który zmienia kartę, niesie `AdvancementChange.revert` (`AdvancementRevert`: szczebel albo trójka pól Roli przed/po) — inaczej MG go nie cofnie (`UNDO_UNKNOWN`). Cofnięcie: `character:xp-undo` (MG) → `planAdvancementUndo` (karta musi stać tam, gdzie wpis ją zostawił; przyznanie tylko z PD w puli) → `undoneAt` warunkowym `updateMany` (dwa kliki nie zwrócą dwa razy) i nowy wiersz rodzaju `undo`. Historia u MG niesie `undo` (`'ok'` albo kod odmowy) liczone tą samą funkcją; gracz go nie dostaje. Nowy rodzaj wpisu dopisz w `ADVANCEMENT_KINDS` **i** w gałęziach `planAdvancementUndo`.
- **W walce gracz nie rozwija postaci ani nie kupuje (21.10, zlecenie MG)** — `refuseInCombat` (`realtime/combat-lock.ts`) odmawia `COMBAT_LOCKED`, póki na **aktywnej scenie** stoi `Combat` (od „Załóż starcie”, runda 0 też; starcie na innej scenie nie blokuje od 13.12, decyzja MG — wcześniej blokował każdy `Combat` kampanii); MG i boty (konto MG) przechodzą. Woła ją `character:advance`, `character:role-change`, `creation:start` (tylko nowy szkic) i `creation:finish`, `economy:buy`, `merchant:deal`, `character:haggle` (bez `clear`), `cyberware:request`, `cyberware:respond` (`operate`/`approve`) oraz `character:cyberware` (`install`/`remove`). `character:update` pyta **scaloną** kartę `cpredDevelopmentChanged` (Specjalizacje, Tabor bez uwag, Zakwaterowanie i Poziom życia) — pole odesłane bez zmian przechodzi. Klient wyszarza guziki hookiem `useCombatLocked` (`combatStore.ts`, tracker własnej sceny) z `COMBAT_LOCKED_HINT`; odmowa tłumaczy się `COMBAT_LOCKED_TEXT` w każdym tłumaczu błędów tych zdarzeń. **Nowa droga rozwoju albo wydatku woła `refuseInCombat` przed pierwszym zapisem.**
- **Komunikat o przyznanych PD idzie z `seenAt` i potwierdzeniem przeglądarki (20.10, zlecenie MG)** — `character:xp-award` (Rytuały stołu „Przyznaj wszystkim” i „✦ Przyznaj…” przy liczniku PD na karcie u MG) z kwotą dodatnią woła `deliverXpAwards` (`realtime/advancement.ts`): każde gniazdo właściciela dostaje `character:xp-awarded` osobnym `emit` z `timeout`, a `AdvancementEntry.seenAt` zapisuje **pierwsze potwierdzenie** (klient woła `ack` od razu, przed kolejką prezentacji). Bez potwierdzenia wiersze czekają, a klient gracza po każdym `state:sync` pyta `character:xp-unseen` (biała lista między sesjami) — przegapione przyznania łączą się w jeden komunikat na postać. Komunikat mówi **tylko o przyznaniu** (decyzja MG): kwota ujemna i korekta MG w polu karty — nic. Wiersz bez tematu (`topic: null`, stoi do kliknięcia) z „Rozwiń postać” → `focusPanel(id, 'bio', 'advance')` (`data-sheet-panel="advance"`). Migracja i import archiwum stawiają `seenAt` starym wierszom — nowa droga, która **dopisuje** przyznania hurtem (np. odtworzenie), też je oznacza, inaczej gracz dostanie komunikat o każdej sesji kampanii. Testy: `advancement.test.ts` › „komunikat o przyznanych PD”.
- **Przypomnienie o zakupach to brak `purchases` tylko dla szkicu gracza (10.10, etap 48a)** — `creationIssues(…, { requirePurchases })`: klient podaje `!isGm`, `creation:finish` — `user.role !== ROLE_GM`. Pusty koszyk bez `CpredCreationDraft.skipPurchases` („Ruszam bez zakupów” w kroku „Wyposażenie”, łata `creation:patch`) jest brakiem; MG budujący NPC-a go nie ma. Helper `allocateRemaining` w `server/src/creation.test.ts` ustawia `skipPurchases: true` — test, który ma sprawdzać koszyk, zdejmuje je sam.
- **Zakwaterowanie korporacyjne wg Pracy Zespołowej (10.10, etap 48a)** — `HousingDefinition.teamworkRank` (konap 2, dom 7, McPosiadłość i `corpoPenthouse` 10), sprawdza **jedno** `cpredHousingAllowed` (`roleability.ts`, ranga z każdej Roli na karcie). `character:update` odmawia graczowi przeprowadzki poza rangę (`HOUSING_LOCKED`; bieżące Zakwaterowanie zostaje) i wypisania z rachunku (`lifestyle: null` przy rozliczanej karcie → `FORBIDDEN`). Lista na karcie gracza pokazuje dozwolone plus bieżące; MG ustawia wszystko.
- **Wyposażenie Roli gratis Kompletnego Pakietu to `roleKits` w `creation.json` (10.10, etap 47a)** — `CpredRoleKit` (`entries` zawsze, `choose` jedna rzecz do wyboru, Solo: broń), wybór w szkicu `kitChoice` (łata `creation:patch`, sprawdzany w `mergeCreationDraft` **i** `parseCreationDraft`, kasowany zmianą Roli i metody, strata w `creationChangeEffect`, brak w `creationIssues` pod polem `kitChoice` → krok `gear`). Listę daje **wyłącznie** `creationRoleKit`, wiersze karty **wyłącznie** `creationKitSheetRows` — woła ją `creationOutcome` i `creation:finish` (bez wiersza w historii eurodolców). Chrom z listy (`onSheet: false`) idzie do `creationLeftOutside(…, kit)`, nie na kartę. Nowa Rola z gratisem — wpis w obu `creation.json`; `parse-creation.py` przenosi `roleKits` z nadpisywanego pliku.
- **Wpis zespołu Korpo niesie imię pracownika (03.10, #74)** — `CpredTeamMember.name` (opcjonalne, `readCpredTeam` przycina do 64), zapisane przy `character:team-hire` i odświeżane przez `syncTeamMemberName` przy zmianie nazwy karty NPC (`character:update`). Karta pracownika dalej jedzie tylko do MG; `TeamPanel` czyta `sheet?.name ?? member.name`, a guziki Lojalności pokazuje wyłącznie MG (#75). Stare wpisy bez imienia dostaną je przy pierwszej zmianie nazwy karty.
- **Braki kreatora liczą się po sprawie, nie po polu (03.10, #71)** — `summaryLines` zwija nieustalone Cechy i umiejętności podstawowe poniżej minimum w po jednej linii; licznik w stopce i plakietki kroków liczą linie, więc nowa grupa braków dopisuje się tam, nie w `creationIssues`.
- **Operacja u Medyka innego gracza to prośba, nie montaż (30.09, #41)** — _zastąpione 03.12 (77a): negocjacji ceny nie ma, `cyberware:surgeons` i `cyberware:request` usunięte, karta `surgery` to zamówienie z okna Medyka (wpis na górze sekcji)._ `cyberware:surgeons` / `cyberware:request` / `cyberware:respond` w `realtime/surgery.ts`, stan na karcie czatu `surgery` (`SurgeryRequestEntry`, reguły w `shared/src/surgery.ts`). Pacjent prosi, Medyk podaje cenę (od domyślnej z guzika, zero dozwolone), wyższą zatwierdza pacjent; cała kwota na kartę Medyka (`CyberwareBill.payee`). Sam montaż — **wyłącznie** `performInstall` z `cyberware.ts`, Chirurgię czyta `surgeonRollFor`. `character:cyberware` z cudzym Medykiem zostaje `CHARACTER_NOT_FOUND`; MG montuje wprost i prośby nie składa (`FORBIDDEN`).
- **Warunki zgody MG: metoda, ranga, pula umiejętności (25.09)** — `CreationTerms` w `CampaignMember.creationTerms` (JSON, czyta `readTerms`); `creation:start` zakłada szkic z `method` + `methodFixed`, rangą w kolumnie szkicu (od razu zatwierdzoną) i `skillPool`. Pulę umiejętności czytaj **wyłącznie** przez `creationSkillPool(data, draft)` — `data.skillPoints` to tylko podręcznikowe 86. Zmiana w trakcie: `creation:terms` (MG), push `creation:terms-changed`.
- **Nowa postać gracza = zgoda MG, zasady, zatwierdzenie (24.09)** — zgoda w `CampaignMember.creationPermit` (`requested`/`granted`) + `creationRulesAcceptedAt`; `creation:start` zakłada szkic graczowi tylko przy obu (istniejący szkic zawsze się otwiera). Zgodę zużywa `creation:finish`, a zdejmuje ją razem ze szkicem wyłącznie `creation:discard-player` (MG) — gracz `creation:discard` dostaje `FORBIDDEN`. Lista MG: `creation:permits-sync`.
- **Karta gracza przed „Przyjmij do gry” jest tylko do podglądu (24.09)** — `refuseAwaitingGm` (`character-io.ts`) odmawia `CHARACTER_AWAITING_GM`; **nowy handler, który pisze do karty gracza albo z niej rzuca, woła go** (odczyty — historia PD i portfela — nie). Żeton z kreatora staje przy przyjęciu (`placeApprovedCreationToken`), a postać zrobiona ręką MG jest gotowa od razu.
- **Żeton z kreatora to dług: `playReady && !creationTokenDone && creationDraftId` (26.09, #9)** — bez aktywnej sceny spłaca go `placeOwedCreationTokens` przy **każdym** `scene:activate`, a ręczny `token:create` z tą kartą stempluje `creationTokenDone`. Figura staje przy `Scene.spawn` (gdy jest), inaczej na środku. Nowa droga stawiania figury postaci gracza też spłaca dług, inaczej aktywacja postawi drugą. Ekran końcowy kreatora czyta `playReady` i figurę **na żywo** ze sklepów (#8).
- **Rzut kreatora to jedna kość na pozycję, przez kubek (24.09)** — `PendingCreation.roll` mówi, co kubek rzuca (Cecha, tabela Ścieżki, „ilu”), `chain` każe po rzucie wziąć następną pozycję (`nextCreationCup`). Gracz rzuca Cechę **raz** (`STAT_ALREADY_ROLLED`), przerzut daje tylko MG (`creation:reroll`); **`statRolls` przeżywają zmianę Roli i metody**, a Cechy Krawędziarza liczy z nich `creationRolledStats`. Zbiorcze rzuty (bez `statId`, wiele tabel) są wyłącznie skrótem MG.
- **Szkic widoczny poza kreatorem idzie z `creation:peek` (naprawa 3d)** — nagłówek własnego szkicu (ksywa, Rola, metoda, krok), pytany po każdym `state:sync`; `creationStore.peek` ustępuje `draft`, gdy okno go wczyta, a zakończenie i „Wyrzuć szkic” czyszczą oba. Etykietę składa `creationResumeLabel` (`CharacterPanel.tsx`). Kreator po „Przejdź”/„Pokaż kartę” z ekranu końcowego **schodzi pod karty** (`behind` → z-index 290) zamiast się zamykać.
- **Co zostaje po kreatorze, mówi `cpredRoleChores` (naprawa 3c)** — liczone **z karty**, nie z zapisanego stanu: nowa decyzja Roli dokłada gałąź tam i `data-sheet-panel` w karcie, a nie checkbox w bazie. Gotowość do gry to osobna kolumna `Character.playReady` i osobne zdarzenie `character:play-ready` (tylko MG), które **niczego nie blokuje**.
- **Podsumowanie kreatora czyta `creationOutcome` (naprawa 3a)** — kartę, którą zapisze `creation:finish`: wiersze zakupów, resztę, Poziom życia (`creationLifestyle`). Nowa rzecz, którą zakończenie dopisuje na kartę, wchodzi do `creationToCharacterData` albo `creationOutcome`, a test serwera „writes exactly the sheet the summary computed” pilnuje zgodności.
- **To, czego kreator świadomie nie wydaje, mówi jedna lista `creationLeftOutside`** — krok Wyposażenie, podsumowanie i ekran końcowy renderują ją tym samym `CreatorLeftOutside`. Nowe uproszczenie wyposażenia dopisuje tam wiersz, nie zdanie w komponencie.
- **Nowy wszczep kosztuje samą cenę (17.09)** — `installBill` dolicza `CYBERWARE_INSTALL_COST` wyłącznie przy `installOnly` (znaleziony wszczep, s. 375); operacja jest w cenie (s. 111).
- **Co zabiera zmiana Roli albo metody, mówi `creationChangeEffect` (naprawa 2b)** — liczy stratę z tego samego `mergeCreationDraft`, który stosuje serwer; kreator pyta oknem tylko przy niepustym `lost`. Nowe pole kasowane w `mergeCreationDraft` dokłada tam swój wiersz, inaczej zniknie bez pytania.
- **Lista rang MG jedzie `creation:ranks-sync` do `gmRoom`** — `broadcastCreationRanks` po każdej operacji, która zmienia metodę, ksywę, rangę albo istnienie szkicu gracza; tylko szkice graczy w Kompletnym Pakiecie i tylko metadane. Nowe zdarzenie o takim skutku woła ją samo.
- **Pole kreatora pisane co klawisz idzie przez `useDraftFieldText(…, pole).write`** — kolejka łączy zapisy tego samego pola (`patch(…, { field })`), a pole nie słucha serwera, dopóki jego zapisy są w drodze albo czeka odrzucona łata.
- **Minima podstawowych w szkicu (naprawa 2a)** — pole `skillMinimaAuto` (w `mergeCreationDraft` **i** `parseCreationDraft`); `mergeCreationDraft` kończy się `creationWithSkillMinima` **po** filtrze listy Roli. Szkic bez pola jest stary i zmienia go tylko łata `{ skillMinimaAuto: true }` po bilansie `creationMissingSkillMinima`.
- **Wiersz umiejętności kreatora liczy `creationSkillRow`** — poziom, minimum, wymóg czy lista Roli, koszt, brakujące punkty, Cecha + poziom i następny poziom „+”/„−” (przeskok przez 1). Komponent niczego z tego nie liczy sam, a przycisk czyta wiersz z najnowszego szkicu w kolejce.
- **Brak z `creationIssues` ma krok i pole** — krok daje `creationIssueStep(field)`, pole atrybut `data-creation-field`; nowe pole walidacji dokłada gałąź i atrybut. Zakładki, stopka i podsumowanie liczą tę samą zwiniętą listę (`summaryLines`).
- **Cechy Kompletnego Pakietu czekają na rangę** — `creation:patch` z `stats` odmawia graczowi `CREATION_RANK_PENDING`, dopóki MG nie zatwierdzi rangi; MG nie dotyczy, zapisane wcześniej Cechy zostają.
- **Pole kreatora zapisywane co klawisz** trzyma tekst przez `useDraftFieldText` (`CharacterCreator.tsx`), nigdy `value` prosto ze szkicu serwera — inaczej React cofa znak do czasu odpowiedzi i przy opóźnieniu giną litery. Od 2b pisze też przez jego `write` z nazwą pola.
- **Punkty umiejętności kreatora liczy `creationSkillPointsSpent`** — razem z opłatą za minimum slangu we wspólnym wierszu języka (`creationFreeLanguageCharge`); licznik, walidacja i testy nie dodają jej osobno.
- **Szkic kreatora od 15.09:** aktualizację zależną od innych pól buduj funkcją w kolejce `creationStore.patch`; `draftId` + `revision` chronią inne okna, `requestId` rozpoznaje ponowienie. Ranga pochodzi z kolumny zatwierdzanej przez MG (jej zmiana **nie** podbija `revision`), a zakończenie i naprawa żetonu używają tego samego `draftId`.
- **Notka o skutku `character:cyberware` czeka na odpowiedź serwera** — `sendCyberwareAction` zwraca obietnicę zdania odmowy albo `null`; guzik piszący „Instaluję…" przed nią kłamie przy każdej odmowie montażu.
- **Sprzęt pakietu BN-a, bez którego karta nie działa, jest polem pakietu, nie zdaniem w `gear`** — jak `cyberdeck` netrunnera Korpo; składa go czysta funkcja z kompendium po **nazwie**, a czego katalog nie zna, wraca w `missing` do notatek.
- **Kto operuje przy montażu** — `CharacterCyberwarePayload.surgeon` w trzech wariantach: `none` (bez Testu), `gm` (ripperdoc bez karty, jedna liczba od MG), `character` (Medyk z kampanii, Chirurgia czytana z karty). PT zawsze z `CYBERWARE_INSTALL_DV`, porażka **niszczy wszczep** (s. 226).
- **Odmowa montażu** — jedna czysta funkcja `cyberwareInstallRefusal` (brak podstawy / brak gniazda / limit 7) i jedna tabela zdań `CYBERWARE_INSTALL_REFUSAL_MESSAGES`; liczy **na rodzinie**, a od 76a z `bodySlot` także w tym pudełku sylwetki (`NO_SLOTS_HERE`, `PLACE_TAKEN`; czipy `NO_CHIP_SOCKET`), wpisu bez rodziny nie odmawia, a Borgizacji nie liczy do rodzin z podstawą. MG przechodzi, karta czatu zapisuje.
- **Sakiewka Zdolności bez Zdolności** — `cpredDropOrphanedRolePurses` zdejmuje `medicine`/`fabrication`/`fleet`, gdy scalona karta straciła Zdolność; woła się **przed** walidacjami w `character:update`. Nowa sakiewka zależna od rangi dopisuje się tam, nie w walidatorze.
- **Nowe pole w szkicu kreatora** — dopisz je do **obu** funkcji w `creation.ts`: `applyCreationPatch` (zapis) i `parseCreationDraft` (odczyt). Pominięte w odczycie wraca puste bez żadnego błędu — tak zginęły `skillSpecialties`. Walidacja to jedna funkcja wołana przez obie strony.
- **Zdolność Specjalna Roli** poznaje się po **nazwie** (`cpredRoleAbilityRank`), nie po id Roli — id przychodzą z `roles.json`; brak Zdolności to `null`, nie zero. Nowa Zdolność = nowa sekcja w `roleability.ts`, nie gałąź w istniejącej.
- **Efekt Zdolności liczony z samej karty** wchodzi wprost do planera (`planCpredAttack`, `skillBreakdown`), nie kontekstem: podgląd klienta i werdykt serwera dochodzą do tej samej liczby. Kontekst zostaje dla tego, co wie świat.
- **Zdolność, której zapis coś kosztuje**, ma własne zdarzenie i wypada z `character:update` (`FORBIDDEN`) — jak `eddies` od 23b. Kody odmowy są kodami silnika, żeby klient tłumaczył je tą samą tabelą, którą wyszarza guziki.
- **Nowa Zdolność Roli z punktami do rozdzielenia** — sekcja Specjalizacji w `roleability.ts`: lista `CpredSpecialtyDefinition` + dwie liczby `CpredSpecialtyRules` (`perRank`, `across`). Żadnej własnej walidacji; `SpecialtyPanel.tsx` obsłuży ją bez zmian.
- **Przydział Specjalizacji** jedzie **zwykłą łatą karty** (awans nie ma czym zapłacić Akcji), ale rozmiar sakiewki sprawdza `cpredSpecialtiesProblem` **na scalonej karcie** w `character:update` — dzięki temu awans i wydanie punktów mieszczą się w jednej łacie.
- **Umiejętność dostępna tylko przez Zdolność Roli** (Chirurgia, Technologia Medyczna) **nie trafia do `skills.json`** — mieszka w `CPRED_MEDICINE_SKILLS`, poziom liczy `cpredMedicineSkillLevel`, a rzut nią rozstrzyga gałąź `isCpredMedicineSkillId` w planerze.
- **Zdolność stawiająca cudze figury** (Wsparcie) idzie przez trzy warstwy: dane `CpredBackupTier`, czysty `cpredBackupCall`, serwerowy `backup.ts`. **Broń szuka się po nazwie w kompendium**, nigdy po id — jak rany przez `criticalInjuryAt`.
- **Zespół Korpo to karty postaci** (`ownerId: null`), a **Lojalność siedzi na karcie pracodawcy** (`CpredCharacterData.team`): to cecha układu, nie osoby. Kasowanie karty sprząta wiersz przez `dropFromTeams` — JSON nie kaskaduje.
- **Cyborgizacje pakietu BN-a z gotowymi Cechami zostają prozą** — prawdziwe wiersze chromu policzyłyby Człowieczeństwo drugi raz („Wzięto to już pod uwagę", s. 155).
- **Drabina rang Zdolności** — `CpredAbilityTier` (`id`, `min`, `max`, `page`) plus `cpredAbilityTierAt`/`cpredAbilityTiersUpTo`; podręcznik paruje poziomy do dziewiątki, więc szczeblem jest przedział, nie liczba. Nowa Zdolność z drabiną dokłada tabelę, nie własną funkcję szukającą.
- **Zdolność Roli, która zmienia cenę**, pisze na kartę wyłącznie z własnego zdarzenia i wypada z `character:update` (`FORBIDDEN`) — jak `eddies` z 23b. Dobity targ (`haggle`) zapisuje `character:haggle`, zdejmuje `economy:buy` albo ręka Fixera.
- **Lista wpisów kupowanych awansem** (Tabor 30d, Specjalizacje 30b) jedzie zwykłą łatą, a pulę sprawdza `cpredFleetSheetProblem`/`cpredSpecialtiesProblem` na **scalonej** karcie — `applyCharacterPatch` nie widzi rangi, którą ta sama łata podnosi.
- **Cena poziomu** — trzy drabinki z s. 411 i `planCpredAdvance` w `advancement.ts`; przez tę jedną funkcję idzie panel (wyszarza guzik) i serwer (odmawia). Poziom docelowy jedzie w żądaniu, bo dwa kliknięcia w wyścigu kupiłyby dwa poziomy za jedną cenę.
- **Pole karty, którego zmiana ma cenę**, wypada z `character:update` **u gracza**, a u MG zostaje polem: od 29a `improvementPoints`, `skills`, `roleAbilityRank` i `roleId` (ten razem z rangą — Rola pod zachowaną rangą to darmowa Zdolność), **od 26.09 (#2) także `stats`** — Cechę rzuca się w kreatorze raz, przerzut daje MG; `luckCurrent` zostaje u gracza. Na karcie gracza pole jest `readOnly`. Ręczna zmiana MG ląduje jako wiersz `adjust`.
- **Drugi audyt przy karcie** (rejestr awansów) to osobna tabela, nie nowy `kind` w `LedgerEntry`; `applyImprovementPoints` przesuwa licznik i zmienia kartę **jednym zapisem** (pole `sheet`).
- **Zdolność Roli czyta się przez `CpredRoleSheet`** (`roleId` + `roleAbilityRank` + `formerRoles`), nigdy przez `roleId` wprost: `cpredRoleAbilityRank` pyta o **każdą** Rolę z listy, a bieżąca — pierwsza w `cpredRoleRanks` — jest tą, przez którą widzi cię Ulica.
- **Zmiana Roli** to `character:role-change` + `planCpredRoleChange`: bramka na Zdolności **bieżącej** Roli ≥ 4, nowa Rola 60 PD od poziomu 1, powrót do Roli z karty też 60 PD z zachowaną rangą (od 71g1, D3) i **bramki nie omija**; MG zamienia bez bramki i PD przez `gmSwap`. Rejestr ma własny rodzaj `role`; `formerRoles` wypada z `character:update` u gracza, a `cpredRolesProblem` sądzi **scaloną** kartę.
- **Półkę sklepu kreatora rozstrzyga `creationShopVerdict` (naprawa 3b)** — poziom 1 dla wszystkich plus narzędzia własnej Roli do `CREATION_ROLE_TOOL_TIER`; listy narzędzi są danymi (`roleTools` w `shop-tiers.json`), nie kodem. Ta sama funkcja filtruje półkę, odmawia `creation:buy` (`CREATION_SHOP_LOCKED:poziom:czyNarzędzie`), sądzi koszyk w `creationIssues` i czyści go przy zmianie Roli (`creationBasketForRole`).
- **Nazwa Roli z `roles.json` wchodzi do zdania tylko w mianowniku** — po dwukropku albo na końcu. Odmiany nazwy z pliku danych nie da się zgadnąć („zostań Nomada").

---

**Pary, dopalacze prędkości i Sandevistan (05.12, etap 79f).** Wiersz tabeli
`CPRED_CHROME_MODS` z `pair: 'eyes' | 'legs'` działa dopiero przy sztuce w lewym **i** prawym oku
(nodze) — `countOf` zwraca dla pary 0 albo 1, więc skutek się nie dubluje; wiersz bez `bodySlot`
uzupełnia brakującą stronę (decyzja MG z 05.12), dwie sztuki w jednym oku parą nie są. Nowa opcja
„w parze” = `pair` w tabeli, nie `if` w regule; notkę „Wymaga: …” daje `cpredChromeRequirementNote`.
`speedware: true` (Kerenzikov, Sandevistan) — odmowa montażu innego rodzaju `SPEEDWARE_TAKEN`
liczy `cyberwareInstallRefusal` po nazwie i wpisie (wiersze i wpis niosą `name` / `compendiumId`
/ `id`), werdykt 78 to `speedwareTaken`. `whileOn: true` wycina wiersz z `cpredActiveChrome`, dopóki
`sheet.sandevistan.on` nie jest prawdą — **pytanie „czy ma w ciele” zadaje `cpredHasSandevistan`**,
nie `cpredActiveChrome`. Stan `CpredSandevistanState` (`on`, `expiresAtRound`, `expiresAtMinute`,
`readyAtMinute`) stawia `cpredSandevistanOn(clock)` (runda 0 liczy się jak 1), gasi
`cpredSandevistanSweep` w obu przemiataniach (zgaszony zostaje z minutą gotowości, znika po
przerwie); `character:update` z `sandevistan` — `FORBIDDEN` u wszystkich. Koszt liczy serwer
(`realtime/sandevistan.ts`): Akcja `CPRED_ACTION_SANDEVISTAN` tylko w walce po własnym rzucie
Inicjatywy figury karty. Kafel w Akcjach (`hotbarSlotsFor` › `sandevistan`, darmowy przechodzi przez
`hudSlotsUnderRefusal`) i guzik w `CyberwareDetails` (`SandevistanControl`, MG — „Zdejmij”).

**Okna sylwetki, `limb`, czipy i montaż w miejsce (02.12, etap 76a).**
`cyberwareBodyWindows(rows)` zwraca osiem okien pudełek i cztery strefy (Wnętrze ciała, Pod skórą,
Cybermoda, Borgizacje) oraz pasek „Bez miejsca”. Każdy wiersz trafia dokładnie raz: do nagłówka
(podstawa), do kratek (`span` = `slotCost`, min. 1), do paska za 0 gniazd (`strip`), do rzędu
czipów Sprzęgu (`chips`), do strefy albo do `unplaced`. **Liczby okna bierze z `cyberwareCapacity`**
(`places` dla oczu i kończyn, wiersz rodziny dla Sprzęgu i Cyberaudio) — karta 76c nie liczy gniazd
drugi raz. Strefy liczą sztuki (7), Borgizacje nie mają kratek (`capacity: null`). Znaczek
„bez pary” (`unpaired`) dostaje wiersz z `paired`, gdy w bliźniaczym oku/nodze nie ma tego samego
wpisu — pole `paired` doszło w 76a (parser: „sparowania”, „dwojga cyberoczu”, „dwóch cybernóg”),
bo bez niego okno nie miałoby skąd wiedzieć, a nazw kod nie zna. Mechaniki pary nie ma (`POMYSLY.md`).

`limb` ustawia parser: podstawa z nazwy (ręka/noga), opcja z „Wymaga” („cyberręki”, „cybernóg”,
oba → `any`), a bez niej — z bloku tabeli pod ostatnią podstawą (Pazury pod Cyberręką, Stopaszpon
pod Cybernogą). `any` nie jest zapisywane. Odmowa montażu z `bodySlot` liczy najpierw pudełko
(podstawa w nim, wolne gniazda), potem rodzinę jak przed 76a; bez `bodySlot` — sama rodzina.

**Ikona wszczepu (03.12, etap 76b)** to zawsze `cpredCyberwareIcon` (wpis) albo
`cpredCyberwareRowIcon` (wiersz karty, przez wpis): pole `icon` z `cyberware-icons.json` (publiczna
próbka + prywatny przydział 96 wpisów, `data/private/cpred/`, poza gitem) albo z edytora MG, a bez
niego — z pól. Lista Kompendium i półka kreatora dostają ją z `cpredEntryIcon` (gałąź
`cyberware`), więc **`CpredItemIcon` obejmuje grupy `cw-*`**, a `CPRED_ITEM_ICONS` je wylicza (test
plików `item-icons.test.ts`). Nowa grupa: nazwa w `CPRED_CYBERWARE_ICONS` + etykieta, plik
`public/icons/hud/cw-<nazwa>.svg` bez czarnego tła i wiersz w `ATTRIBUTION.md`; podmiana sylwetki
to sam plik.

**Warunki zgody MG: metoda, ranga, pula umiejętności (25.09, decyzje MG).**
MG udziela zgody **na warunkach** (`CreationTerms`): metoda (Krawędziarz / Kompletny Pakiet),
Ranga Postaci (pula Cech Kompletnego Pakietu, 50–80) i pula umiejętności — **zasada domowa**:
podręcznik daje zawsze 86, MG wpisuje dowolną liczbę 1–300 (`isCreationSkillPool`), dla obu
metod. Zgoda bez poprawnych warunków → `BAD_TERMS`; ponowna zgoda na niewykorzystaną zgodę
nadpisuje warunki. `creation:start` przenosi je na szkic: `method` z `methodFixed: true` (łata
gracza zmieniająca metodę → `mergeCreationDraft` zwraca `null`), ranga w kolumnie
`CharacterDraft.statRankId` (więc `rankApproved` od razu), `skillPool` (null = 86). Pola
`skillPool` i `methodFixed` nie przychodzą z łaty nigdy. MG zmienia warunki w trakcie
(`creation:terms`): zmiana metody idzie przez `mergeCreationDraft` z chwilowo zdjętym
`methodFixed` (odpada to, czego nowa metoda nie opłaci; kości zostają), `revision` rośnie, a
gracz dostaje `creation:terms-changed` i kreator wczytuje szkic od nowa. Rozdzielone punkty nie
przepadają — kreator pokazuje nadwyżkę albo brak. Szkice sprzed zmiany nie mają warunków do
pierwszego „Zapisz warunki” w panelu (i do tego czasu metodę wybiera gracz). Panel MG
(`CreationRankPanel`) ma jeden edytor warunków (`TermsEditor`) dla próśb i szkiców; osobne
„Zatwierdź” rangi zniknęło z UI (zdarzenie `creation:set-rank` zostaje w protokole).

**Nowa postać gracza: zgoda MG, zasady, zatwierdzenie (24.09, decyzje MG).**
Gracz bez szkicu nie otwiera kreatora sam. W zakładce „Postacie” ma „✋ Poproś MG o stworzenie
postaci” (`creation:request`, z `cancel` — wycofanie); MG widzi prośbę w „Szkicach postaci
graczy” (`creation:permits` / push `creation:permits-sync`, plakietka zakładki liczy prośby) i
odpowiada `creation:permit` — zgoda albo odmowa; odmowę gracz dostaje jednorazowo
(`creation:permit-state` z `refused`). Po zgodzie pierwszy klik pokazuje okno zasad
(`CreationGate.tsx`: Cechy raz, szkicu nie wyrzucisz, gotową postać zatwierdza MG), a dopiero
„Rozumiem, zaczynam” (`creation:accept-rules`) pozwala `creation:start` założyć szkic. Stan
siedzi w dwóch kolumnach `CampaignMember` (`creationPermit`, `creationRulesAcceptedAt`) — jedna
zgoda na gracza w kampanii, tak jak jeden szkic. **Szkic, który już istnieje, otwiera się bez
pytania** (szkice sprzed zmiany, m.in. Mary w „Test2”, nie utknęły). Zgodę zużywa
`creation:finish`; zgodę niewykorzystaną MG cofa `creation:permit` z `grant: false`, a zgodę
w użyciu kończy tylko wyrzucenie szkicu przez MG (`creation:discard-player`, push
`creation:discarded` zamyka kreator u gracza). Gracz nie wyrzuci własnego szkicu
(`creation:discard` → `FORBIDDEN`; w kreatorze zamiast przycisku napis „Szkic wyrzuca tylko MG”).
**Zatwierdzenie odwraca decyzję z 17.09:** `playReady` przestał być samym znacznikiem. Do
„Przyjmij do gry” karta gracza z kreatora jest tylko do podglądu — `refuseAwaitingGm` stoi
w `requireRollableCharacter`, obu `requireOwnCharacter`, `character:update`,
`combat-awareness`, `field-repair`, `backup-call`, `haggle`, `team-hire`, `check:request`,
`character:advance`, `role-change`, `economy:buy` i `economy:transfer` — a żeton, o który
prosił kreator, staje na aktywnej scenie dopiero przy przyjęciu (`tokenStatus: 'awaiting-gm'`,
potem `placeApprovedCreationToken` w `character:play-ready`). Postać skończona ręką MG (także
dla gracza) wychodzi gotowa — MG zatwierdził ją, robiąc ją. Klient tłumaczy odmowę jednym
zdaniem `CHARACTER_AWAITING_GM_TEXT` we wszystkich `*ErrorText`.

**Rzut kreatora: jedna kość na pozycję, przez kubek (24.09, zlecenie MG z 17.09).**
Do 24.09 `creation:roll` rzucał komplet 10k10 jedną kartą, a Ścieżka Życia miała „🎲 Rzuć całą
Ścieżkę” i kostki przy wierszach bez kubka. Teraz każda pozycja to osobny rzut z gestem kubka:
`creation:roll` z `statId`, `creation:lifepath-roll` z **jedną** tabelą, `creation:lifepath-count`
— wszystkie trzy przyjmują `gesture`. Slot kubka `PendingCreation` niesie opis rzutu
(`CreationCupRoll`) i notację; rzut wykonuje `rollCreationFromCup` (`creationStore.ts`), nie
`DiceCup`. „Weź kubek” w nagłówku kroku ładuje kubek z `chain`, więc po odpowiedzi serwera kubek
sam czeka z następną Cechą albo tabelą bez odpowiedzi (`nextCreationCup`, `lifepathUnanswered`) —
chyba że okno zamknięto albo ręka wzięła coś innego. Kubek przy wierszu rzuca tylko ten wiersz.
**Decyzje MG z 24.09:** gracz rzuca każdą Cechę **raz** — serwer odmawia `STAT_ALREADY_ROLLED`,
a przerzut (jednej Cechy albo wszystkich) daje wyłącznie MG zdarzeniem `creation:reroll` z panelu
„Szkice postaci graczy” (`CreationRankPanel`; lista od 24.09 obejmuje też Krawędziarzy, z
`method` i `rolledStats`, a `rankApproved` Krawędziarza jest zawsze `true`, żeby nie liczył się do
plakietki). Właściciel dostaje `creation:rerolled` i zdejmuje te Cechy u siebie. Żeby przerzutu
nie dało się wymusić zmianą Roli tam i z powrotem, **`statRolls` przeżywają zmianę Roli i metody**
(`mergeCreationDraft`), a Cechy Krawędziarza są czystą funkcją Roli i rzutów
(`creationRolledStats`); okno strat (`creationChangeEffect`) mówi o tym w `notes`, nie w `lost`.
MG zachował skróty bez kubka: „🎲 Rzuć brakujące” przy Cechach (`creation:roll` bez `statId`)
i przy Ścieżce (wiele tabel naraz) — gracz dostaje na nie `FORBIDDEN`. Tabele Ścieżki wolno
przerzucać każdemu, bo podręcznik i tak pozwala wynik zmienić ręcznie.

**Szkic widoczny poza kreatorem i kreator ustępujący karcie (naprawa 3d, 18.09).** Po F5 zakładka
„Postacie” pokazywała gołe „Kreator postaci…”, bo klient dowiadywał się o szkicu dopiero z odpowiedzi
`creation:start` — czyli po otwarciu okna. Nowe zdarzenie `creation:peek` oddaje sam **nagłówek**
własnego szkicu (`CreationDraftPeek`: ksywa, nazwa Roli, metoda, krok, `updatedAt`) i **niczego nie
zakłada** — w odróżnieniu od `creation:start`, które tworzy szkic, gdy go nie ma (test na serwerze).
Klient pyta o niego po każdym `state:sync` tą samą kolejką co MG o listę rang, więc odpowiedź nie
wyprzedzi pushy. `creationStore.peek` jest źródłem etykiety tylko wtedy, gdy `draft` jest pusty;
udane `creation:finish` czyści `peek` **i** `draft` od razu (ekran końcowy czyta `finished.draft`),
a `discard` czyści oba. Etykietę „Medyk „Igła” · Wyposażenie” składa wyłącznie `creationResumeLabel`
(eksport z `CharacterPanel.tsx`, test w `creation-resume.test.ts`) — nowe pole nagłówka dopisuje się
tam, nie w JSX. Osobna decyzja z tej samej sesji: „Przejdź” i „Pokaż kartę” na ekranie końcowym
otwierały kartę **pod** kreatorem (karty stoją na `300 + stackIndex`, kreator na 320), więc przy
oknie 1456 px CSS obiecany panel był zasłonięty. Kreator dostał stan `behind` (z-index 290) zamiast
zamykania — na ekranie końcowym zostaje ponowienie żetonu — i wraca na wierzch przy pierwszym
`pointerdown` w siebie; `RoleChoresList` woła `onGo` **po** `focusPanel`, więc lista MG i pasek karty
(bez `onGo`) niczego nie zmieniają.

---

**Co zostaje po kreatorze i gotowość do gry (naprawa 3c, 17.09).** Kreator stawia rangę Zdolności
Specjalnej na 4 i tam kończy — punktów Zmysłu Walki nie rozdziela, zespołu Korpo nie obsadza, Taboru
Nomady nie wybiera, a Netrunner wychodzi bez wskazanego deku. Mówi o tym jedna czysta funkcja
`cpredRoleChores(data, registry)` w `shared/systems/cpred/readiness.ts`, a **liczy ją z samej karty**:
rozdzielone punkty zdejmują wiersz same, więc nie ma stanu, który mógłby się z kartą rozjechać, i nie
ma czego odhaczać (decyzja MG). Wiersz niesie zakładkę karty (`tab`) i nazwę panelu (`panel`); po
drugiej stronie panel nosi `data-sheet-panel` o tej samej nazwie, a `characterStore.focusPanel`
otwiera kartę, przełącza zakładkę i podświetla go (`cp-panel--flash`). **Nowa decyzja wynikająca
z Roli dokłada gałąź w `cpredRoleChores` i atrybut w karcie** — nie własną listę i nie pole w bazie;
strażnik `role-chores.test.ts` u klienta pilnuje, że każda nazwa panelu z listy naprawdę w karcie
stoi. Jeden komponent `RoleChoresList` renderuje ją w czterech miejscach: zapowiedź w podsumowaniu
kreatora, ekran końcowy, pas „Po kreatorze zostało” na stronie pierwszej karty i lista MG
w zakładce „Postacie”.

Gotowość do gry jest **kolumną, nie polem arkusza**: `Character.playReady` (domyślnie `true`,
migracja `20260917210000`) i zdarzenie `character:play-ready` tylko dla MG — ta sama umowa, co
`eddies` z 23b: decyzja MG nie jedzie autozapisem karty. `false` niesie wyłącznie karta z
`creation:finish`, która ma właściciela (`playReady: ownerId === null`); karta ręczna, z importu,
z pliku kampanii i statysta są gotowe od razu, żeby MG nie dostał listy całej kampanii. Znacznik
**niczego nie blokuje** (decyzja MG z 17.09) — nie dotyka inicjatywy, żetonu ani rzutów. Gotowość
cofa się z samej karty, bo lista MG pokazuje tylko czekających. Znaczek na zakładce „Postacie” to
jedna plakietka o dwóch powodach: szkice bez rangi z 2b plus postaci czekające na gotowość, liczone
u klienta wprost z magazynu postaci (MG widzi wszystkie karty kampanii, więc drugi tor
synchronizacji tylko by się rozjeżdżał).

Zdanie z liczbą składa **jedna** funkcja `leftPhrase`, razem z czasownikiem: „Został 1 wpis”,
„Zostały 4 wpisy”, „Zostało 9 punktów”. Pierwsza wersja sklejała stałe „Zostało” z odmienianym
rzeczownikiem i napisała „Zostało 4 wpisy” (wyszło przy oględzinach 17.09).

**Dostępność wyposażenia po części 3b naprawy (17.09).** Poziom mówi, **jak legalna** jest rzecz,
a nie ile kosztuje: `kindTier` czyta typ broni (`WEAPON_TYPE_TIERS`, doskonała jakość +1), OB
pancerza, rodzinę wszczepu, klasę Programu i sprzęt cyberdeku, a cena wyłącznie **podnosi** wynik
(1000 ed → min. 2, 5000 ed → 4). Kto dokłada nową kategorię wpisu, dokłada jej gałąź w `kindTier` —
bez niej wpis spada na starą drabinę cenową, co jest świadomym zapasem dla własnych wpisów MG.
Wyjątek MG siedzi w `Campaign.shopTierOverrides` (JSON `{ id: 1–4 }`, czytany `readShopTierOverrides`),
jedzie `state:sync` i rozgłoszeniem `shop:entry-tier`, a eksport kampanii zabiera kolumnę. W kreatorze
poziom 1 ma każdy, a narzędzia własnej Roli do poziomu 2 — `creationShopVerdict`; serwer liczy to
z `creationShopRules` (`deps.ctx.shopRules.roleTools` + wyjątki kampanii) i tą samą funkcją odmawia,
waliduje koszyk i czyści go przy zmianie Roli.

**Kreator po części 3a naprawy (17.09).** Podsumowanie nie opisuje szkicu, tylko pokazuje kartę,
którą zapisze serwer: `creationOutcome(draft, data, registry, lookup, { weaponTypeById }, owned)`
składa ją z `creationToCharacterData` (z Poziomem życia z `creationLifestyle`), wierszy
`purchasedSheetRow` dla każdej sztuki koszyka i reszty eurodolców, przepuszczając wynik przez
`mergeCharacterData`. Serwer liczy to samo krokami (wiersz rejestru na linię koszyka), ale z tych
samych klocków — test w `creation.test.ts` porównuje obie karty bez identyfikatorów wierszy. Kto
dokłada coś do zakończenia (np. znacznik gotowości z 3b), dopisuje to w `creationToCharacterData`,
inaczej podsumowanie znów zacznie obiecywać inną kartę. `owned` rozstrzyga rachunki: gracz zawsze
jest właścicielem, MG zależnie od listy „Właściciel”, a NPC zostaje z `lifestyle: null`.
Uproszczenia wyposażenia z 25c (pakiet Krawędziarza, Moda, cyborgizacje, amunicja) mówi
`creationLeftOutside` — jedna lista dla sklepu (zwinięta), podsumowania i ekranu końcowego.
Po udanym `creation:finish` okno zostaje na ekranie końcowym (`CreatorFinishedScreen`) z wynikiem
żetonu i ponowieniem tym samym `draftId`; szkic w magazynie czyści dopiero „Zamknij kreator”.

**Opłata za montaż wszczepu (17.09).** `installBill` w `realtime/cyberware.ts`: `full` = cena wpisu,
`installOnly` = `CYBERWARE_INSTALL_COST`, `none` = zero (MG). Do 17.09 `full` pobierał cenę i opłatę
za montaż naraz, choć „koszt operacji chirurgicznej […] jest wliczony w cenę” (s. 111), a pozycja
cennika „Montaż znalezionej cyborgizacji” (s. 375) dotyczy wyłącznie wszczepu, który postać już ma.

**Kreator po części 2b naprawy (16.09).** Zmiana Roli albo metody, która coś zabiera, pyta oknem
w samym kreatorze (`CreatorDialog`), a treść pytania liczy `creationChangeEffect` w `shared`:
przepuszcza szkic przez `mergeCreationDraft` i porównuje przed i po — Cechy (wylosowane albo
rozdzielone), obniżone i zdjęte umiejętności, koszyk z cenami, odpowiedzi Ścieżki Życia Roli; obok
w `notes` nowe minima, poziomy 1 niedozwolone w Krawędziarzu, zmiana puli i pieniędzy. Dzięki temu
okno nie obieca mniej, niż zrobi zapis — **pole, które `mergeCreationDraft` zacznie kiedyś kasować,
dopisuje wiersz w `creationChangeEffect`**. Bez strat zmiana idzie od razu. To samo okno pyta
o „Wyrzuć szkic” i „Wczytaj zapis serwera”; `window.confirm` w kreatorze już nie ma.
Zmiana Roli w Kompletnym Pakiecie **nadal kasuje Cechy** — decyzja MG z 16.09, okno o tym mówi.

Rangi szkiców MG ustala w zakładce „Postacie” (`CreationRankPanel`), bez otwierania kreatora.
Serwer rozsyła całą listę `creation:ranks-sync` do `gmRoom` (`broadcastCreationRanks`) po starcie
szkicu gracza, zmianie metody lub ksywy, `creation:set-rank`, zakończeniu i wyrzuceniu; klient MG
pyta `creation:ranks` przy każdym `state:sync`. Lista ma wyłącznie szkice **graczy** w Kompletnym
Pakiecie, oczekujące pierwsze, i pole `rankApproved`, które liczy znaczek na zakładce. Rangę
zatwierdza przycisk, nie `change` listy — strzałki na zamkniętym `select` zatwierdzałyby po drodze
każdą pulę.

Pole kreatora pisane co klawisz (imię, Cechy Kompletnego Pakietu, dziedzina) wysyła przez
`useDraftFieldText(tekst, szkic, 'nazwa.pola').write`. Kolejka `creationStore.patch(łata, { field })`
podmienia zapis tego pola, który jeszcze nie wyszedł (także odłożony za odrzuconą łatą — na jego
dawnym miejscu), więc szybkie pisanie przy opóźnieniu wysyła dwie ramki zamiast dwudziestu.
Hook liczy swoje zapisy w drodze i nie idzie za serwerem, dopóki nie wrócił ostatni albo czeka
`pendingPatch` — inaczej po wyjściu z pola odtwarzał pośrednie stany.

**Kreator po części 2a naprawy (16.09).** Minima podstawowych umiejętności są zwykłymi poziomami
w `skills`, a nie wyliczeniem w locie: dzięki temu koszt jest na rachunku raz i ponowne otwarcie
szkicu niczego nie dolicza. Pilnuje ich flaga `skillMinimaAuto` — nowy szkic ma `true`,
a `mergeCreationDraft` po każdej łacie podnosi do minimum każdą podstawową, którą metoda pozwala
kupić (Krawędziarz dostaje je dopiero z listą Roli). Szkic sprzed 2a czyta się z `false`
i zostaje nietknięty, dopóki gracz nie przyjmie bilansu (`creationMissingSkillMinima` → łata
`{ skillMinimaAuto: true }`); wyłączyć flagi się nie da. Darmowy język nie wchodzi na listę:
jego minimum slangu jest już opłatą `creationFreeLanguageCharge`.

Wszystko, co pokazuje wiersz umiejętności, pochodzi z `creationSkillRow` — także następny poziom
dla „+” i „−”. Poziom 1 umiejętności z minimum 2 nie jest legalnym przystankiem, więc przyciski go
przeskakują, a podstawowej nie da się zejść poniżej minimum. Przycisk buduje łatę funkcją w kolejce,
która liczy wiersz od nowa na najnowszym szkicu (dwa szybkie kliknięcia = dwa kroki).

Każdy brak z `creationIssues` ma krok (`creationIssueStep`) i element z `data-creation-field`
o tej samej nazwie. „Przejdź” w podsumowaniu woła `goToField`, a okno po wyrenderowaniu kroku
skupia pole przez `focusCreationField`, skracając nazwę po kropkach, gdy dokładnego elementu nie ma
(`stats.body` u Krawędziarza → `stats`). Zakładki kroków oceniają tylko kroki odwiedzone
(`visited` w magazynie, bez zapisu w szkicu).

**Kreator po domknięciu etapu 1 naprawy (16.09).** Pola Cech, dziedziny umiejętności i imienia
wysyłają łatę co zmianę, ale wyświetlają własny tekst z `useDraftFieldText`: podczas edycji
pole nie słucha serwera, poza nią idzie za każdym szkicem, który przyszedł (wczytanie zapisu,
drugie okno, ponowienie). Nowe pole tekstowe albo liczbowe w kreatorze idzie tą samą drogą.
`creation:set-rank` nie zmienia `revision` — ranga ma własną kolumnę, a podbicie odrzucało zapis
gracza w drodze jako `DRAFT_CHANGED` bez wyjścia poza utratą zmiany. `retry()` wysyła odrzuconą
łatę i wszystkie wstrzymane intencje w **jednej** turze kolejki (`sendPatch` działa tylko w niej).
Minimum slangu ulicznego (podstawowa) dzieli wiersz z darmowym językiem kultury i kosztuje 2 pkt
w `creationSkillPointsSpent` (decyzja w `decyzje-i-uproszczenia.md`).

**Niezawodność kreatora (15–16.09).** `defineCreationEvent` szereguje wszystkie jego
operacje w kampanii (jeden proces serwera). Nowy zapis szkicu zwiększa `revision`;
`lastPatchId` pozwala oddać wynik powtórzonej łaty bez ponownego zastosowania.
Nie buduj zestawu Cech, umiejętności ani Ścieżki Życia ze starych propsów: przekaż
funkcję czytającą bieżący szkic dopiero wewnątrz kolejki. Odmowa zachowuje łatę i późniejsze
intencje; jawne ponowienie używa tych samych identyfikatorów. Konflikt drugiego okna
wymaga świadomego wczytania stanu serwera. Zakupu lub rzutu po timeout nie powtarza się
automatycznie — najpierw odczyt szkicu.

`CharacterDraft.statRankId` to wybór MG; JSON nie jest autorytetem puli. Stare szkice
graczy czekają na zatwierdzenie, ich rozdzielone punkty zostają. `creation:finish`
obejmuje kartę, `applyBalance` z klientem transakcyjnym, wyposażenie, rejestr i usunięcie
szkicu jedną transakcją. `Character.creationDraftId` (unikalne) i `creationUserId`
identyfikują wynik ponowienia; status żetonu jest oddzielny. Wstawienie żetonu zapisuje
`creationTokenDone` w tej samej transakcji co figurę, przed rozgłoszeniem.

**Zdanie o skutku montażu pisze się dopiero po odpowiedzi serwera (13.09).** `sendCyberwareAction`
(`socket/chrome.ts`) zwraca `Promise<string | null>`: zdanie odmowy — to samo, które ląduje notatką na
czacie — albo `null`, gdy serwer przyjął intencję. Obie drogi instalacji w kompendium („Zainstaluj"
w `CompendiumPanel.tsx` i „Dodaj za darmo" w `compendium-items.ts`) czekają na nią i przy odmowie
wpisują pod guzikiem tamto zdanie. Do 13.09 notka „Instaluję…" stała przed odpowiedzią, więc
`MISSING_FOUNDATION` zostawiało kartę wpisu i czat w sprzeczności. Wołający, którzy żadnej notki
nie piszą (usunięcie wszczepu i terapia na karcie), mogą obietnicę pominąć. Ta sama zasada, co
`InventoryGiveResult.pending` w `ekwipunek`: o skutku mówi się dopiero wtedy, gdy serwer go potwierdzi.

**Sprzęt pakietu, bez którego karta nie spełnia swojej funkcji, jest polem pakietu (13.09).**
Pakiety zespołu Korpo trzymają osprzęt jako prozę (`CpredTeamProfession.gear`), a na wiersze karty
zamieniają tylko to, co bez wiersza nie działa: pancerz, pistolet i od 13.09 **cyberdek netrunnera**
(`cyberdeck: CpredTeamCyberdeck | null` — nazwa, wydrukowana liczba gniazd, Programy po nazwie).
Czysta funkcja `cpredTeamCyberdeck` w `roleability.ts` szuka w kompendium **po nazwie** (jak
pistolet, bo grupa może zmienić slugi), kopiuje Programy tym samym `netProgramProfileOf`, którym
karta wkłada je ręcznie, i **niczego nie zgaduje**: nazwa bez wpisu albo Program, który się już nie
mieści, wraca w `missing`, a `team.ts` pisze ją w notatkach karty. Przepełniony deck oblałby
`validateCyberdeck` i zniknąłby po cichu przy następnym odczycie — dlatego funkcja pilnuje gniazd
sama. Kolejny taki przedmiot (np. pojazd Szofera, jeśli kiedyś stanie się danymi) dopisuje się jako
kolejne pole pakietu i kolejna funkcja obok, a to, co zostaje wierszem, **schodzi z `gear`**.

**Kto operuje przy montażu, jest jednym polem protokołu — nie kartą NPC (04.09).**
`CharacterCyberwarePayload.surgeon` ma trzy warianty i tyle ich będzie: `none` (montaż bez Testu,
czyli zachowanie sprzed tej sesji — „cena montażu cyborgizacji wliczona jest w ich cenę"), `gm`
(**ripperdoc bez karty**: MG podaje jedną liczbę „TECHNIKA + Chirurgia", serwer dorzuca 1k10)
i `character` (Medyk z kampanii — jego Chirurgię czyta `cpredMedicineSkillLevel` z karty, nigdy
klient). Wariant `gm` jest decyzją MG z tej sesji i ma konkretny powód: ripperdoc przy stole jest
zdaniem w opisie, a nie figurą, więc wymaganie dla niego karty postaci zamieniłoby jeden rzut
w pół godziny pracy. Nowy sposób montażu dopisuje się **do tej unii**, a nie jako drugi tor
w `installCyberware`: PT bierze się zawsze z `CYBERWARE_INSTALL_DV[entry.install]`, a porażka
zawsze niszczy wszczep (s. 226) — pieniądze schodzą, wiersz nie powstaje, Człowieczeństwo zostaje
nietknięte, bo nic nie zostało wszczepione.

**Czy jest gdzie wszczepić, rozstrzyga jedna czysta funkcja (04.09).** `cyberwareInstallRefusal`
w `systems/cpred/cyberware.ts` zwraca `MISSING_FOUNDATION`, `NO_SLOTS`, `POOL_FULL` albo `null`
i jest **jedynym** źródłem tych trzech odmów — ten sam kod wraca do klienta jako klucz w
`CYBERWARE_INSTALL_REFUSAL_MESSAGES`, więc zdanie po polsku jest w jednym miejscu. Liczy się
**na rodzinie, nie na pudełku sylwetki**: pudełko („które oko?") wybiera się dopiero po montażu,
więc pytanie o wolne gniazdo w prawej ręce nie ma jeszcze odpowiedzi. Trzy rzeczy, które łatwo
tu zepsuć: wpis **bez rodziny** nie jest odmawiany (wiersze sprzed 23a jej nie mają, a odmowa
blokowałaby import); **podstawa wchodzi zawsze** (to ona dopiero robi gniazda); a rodzin
wymagających podstawy jest **cztery** — `CYBERWARE_FOUNDATION_TYPES` — i Borgizacje do nich nie
należą, bo ramownica jest podstawą sama dla siebie. **MG przechodzi przez odmowę** (jak przez
blokady ruchu i progi sklepu), ale karta czatu wtedy ją zapisuje.

### Nowe pole w szkicu kreatora postaci

Szkic kreatora przechodzi przez **dwie** funkcje w `shared/systems/cpred/creation.ts` i nowe
pole trzeba dopisać do **obu**:

- `applyCreationPatch` — zapis, czyli co wolno przysłać klientowi;
- `parseCreationDraft` — odczyt, czyli co wraca do klienta z bazy.

`parseCreationDraft` składa szkic z domyślnego (`createDefaultCreationDraft`) i przepisuje pola
**po nazwie**, więc pominięte pole nie wywołuje żadnego błędu — po prostu wraca puste przy
każdym odczycie. Tak zginęły `skillSpecialties` (naprawione 27.08): zapis działał, w bazie
wartość siedziała, a pola „w czym?" nie dało się wypełnić, bo ack zawsze przynosił `{}`.
Objaw jest mylący — wygląda jak zepsute pole tekstowe, nie jak zgubiony odczyt.

Walidacja ma być **jedną funkcją wołaną przez obie strony** (wzór: `readSkillSpecialties`),
a nie skopiowaną pętlą — inaczej zapis i odczyt rozjadą się przy pierwszej zmianie reguł.

**Zdolność Specjalna Roli poznaje się po _nazwie_, nie po id Roli.** `cpredRoleAbilityRank(data,
registry, nazwa)` w `roleability.ts` — bliźniak `cpredInterfaceRank` z 26a, i z tego samego
powodu: id Ról przychodzą z `roles.json`, pliku danych, który grupa może przemianować albo
przetłumaczyć inaczej. Zwraca **null**, a nie zero, gdy postać tej Zdolności nie ma: zero
czytałoby się jak „Solo, które jest w tym słabe", a każdy wołający musi odróżnić jedno od
drugiego, żeby wiedzieć, czy w ogóle coś rysować. Nowa Zdolność (30b–30d) dokłada tu stałą
z nazwą i własną sekcję — nie gałąź w istniejącej.

**Efekt Zdolności liczony z samej karty wchodzi wprost do planera, nie kontekstem.** Precyzyjny
atak (`planCpredAttack`) i Wyczucie zagrożenia (`skillBreakdown` w `rolls.ts`) czytają
`cpredSheetCombatAwareness(data, registry)` — dzięki temu podgląd u klienta i werdykt serwera
dochodzą do tej samej liczby bez obiektu kontekstu podróżującego między nimi. Kontekst
(`CpredAttackContext.modifiers`) zostaje dla tego, co wie **świat**: Trzymanie, dym, Konfrontacja.

**Zdolność, której zapis coś kosztuje, ma własne zdarzenie i wypada z łaty karty.** Przydział
Zmysłu Walki jedzie `character:combat-awareness`, a `character:update` odmawia go przez
`FORBIDDEN` — tak samo jak `eddies` od 23b. Cena z bramą obok nie jest ceną, a autozapis karty
nie ma czym zapłacić Akcji. Kody odmowy **są** kodami silnika (`NO_ABILITY`, `BAD_STEP`,
`NOT_ENOUGH_POINTS`, `BAD_VALUE`), żeby klient tłumaczył je tą samą tabelą
(`CPRED_COMBAT_AWARENESS_PROBLEMS`), którą wyszarza guziki panelu.

**Nowa Zdolność Roli z punktami do rozdzielenia** (29.08, czwarta, etap 30b) idzie przez wspólną
maszynerię Specjalizacji w `roleability.ts`: `CpredSpecialtyDefinition` (nazwa, opis słowami
podręcznika, własny sufit, strona) plus `CpredSpecialtyRules` (`perRank`, `across`). Sakiewkę
liczy `cpredSpecialtyPool`, sufit jednej Specjalizacji — `cpredSpecialtyCap`, legalność —
`cpredSpecialtyProblem`. Nowa Zdolność tego kształtu **nie dostaje własnej walidacji**: dostaje
listę definicji i dwie liczby reguł. Panel `SpecialtyPanel.tsx` obsługuje ją wtedy bez zmian.

**Przydział Specjalizacji jedzie zwykłą łatą karty**, w przeciwieństwie do Zmysłu Walki z 30a:
awans nie ma czym zapłacić Akcji, więc nie ma za co zamykać drogi. Rozmiar sakiewki zależy
jednak od rangi, której `applyCharacterPatch` nie widzi — dlatego `character:update` woła
`cpredSpecialtiesProblem` **na scalonej karcie**, tuż przed zapisem. Dzięki temu podniesienie
rangi i wydanie nowych punktów mieszczą się w jednej łacie. Nowe pole tego rodzaju dopisuje się
w trzech miejscach: typ i domyślna wartość w `CpredCharacterData`, blok walidacji kształtu
w `applyCharacterPatch`, gałąź w `cpredSpecialtiesProblem`.

**Nowa Umiejętność dostępna tylko przez Zdolność Roli** (Chirurgia, Technologia Medyczna) **nie
trafia do `skills.json`** — jej poziom jest funkcją przydziału, a nie liczbą, którą ktoś wpisuje.
Mieszka w `CPRED_MEDICINE_SKILLS` w `roleability.ts`, poziom liczy `cpredMedicineSkillLevel`,
a rzut nią rozstrzyga gałąź `isCpredMedicineSkillId` w planerze — nigdy `registry.skills`.

**Nowa Zdolność Roli, która stawia na mapie cudze figury** (Wsparcie, 30c) idzie przez trzy
warstwy i **żadna z nich nie zna dwóch pozostałych**. Dane: `CpredBackupTier` w `roleability.ts`
— liczby z tabeli plus `unit` (nazwa jednej figury) i `weapon` (nazwa, nie id). Silnik:
`cpredBackupCall(rank, level, callRoll, arrivalRoll)`, czyste, obie kości z zewnątrz. Serwer:
`backup.ts` — `spawnBackup` robi żetony i wiersze inicjatywy, `scheduleBackup` decyduje, czy
grupa czeka, czy staje od razu. **Broń szuka się po nazwie w kompendium** (`weaponFor`), nigdy
po id: id powstają przy imporcie z polskiej nazwy i giną przy regeneracji — ta sama umowa, którą
`criticalInjuryAt` ma dla ran. Broń nieznaleziona degraduje do pięści z zachowaną nazwą wiersza.

**Zespół Korpo to karty postaci, nie profile bojowe.** „Członkowie zespołu zbudowani są tak samo
jak Postacie Graczy" (s. 154), a Korporacyjny Netrunner ma w pakiecie cyberdek — statysta nie ma
gdzie go trzymać. Pracownik powstaje jako zwykły `Character` bez właściciela (`ownerId: null`),
a **Lojalność siedzi na karcie pracodawcy** (`CpredCharacterData.team`), bo to cecha układu, nie
osoby: ten sam ochroniarz u innego Korpo zaczyna od nowa na 1k6+1. Kasowanie karty pracownika
sprząta wiersz przez `dropFromTeams` — lista jest JSON-em, więc baza nie ma czego kaskadować.

**Cyborgizacje pakietu zespołu zostają prozą.** „Nie musisz obniżać Empatii tej Postaci z uwagi
na Utratę Człowieczeństwa […] Wzięto to już pod uwagę" — prawdziwe wiersze chromu policzyłyby
Człowieczeństwo drugi raz. Ta sama zasada obowiązuje każdy przyszły pakiet BN-a z gotowymi
Cechami: chrom opisuje się w notatkach, a liczby zostają takie, jakie wylosowała tabela.

**Drabina rang Zdolności Roli** (etap 30d) to `CpredAbilityTier`: `id`, `min`, `max`, `page`.
Podręcznik paruje poziomy („POZIOMY 7 I 8") aż do dziewiątki, więc szczeblem jest **przedział**,
nie liczba — wiersz na każdy poziom byłby czterema kopiami tego samego zdania. Cztery tabele
30d dziedziczą po tym interfejsie, a `cpredAbilityTierAt` i `cpredAbilityTiersUpTo` są ich
jedyną drogą odczytu; nowa Zdolność z drabiną dokłada tabelę, nie własną funkcję szukającą.

**Zdolność Roli, która zmienia cenę**, zapisuje skutek na karcie **wyłącznie z własnego
zdarzenia** i wypada z `character:update` (`FORBIDDEN`) — tak jak `eddies` od 23b, przydział
Zmysłu Walki od 30a i zespół od 30c. Dobity targ Fixera (`CpredCharacterData.haggle`) pisze
tylko `character:haggle` po wygranym rzucie przeciwstawnym, a zdejmuje go zakup
(`economy:buy`) albo ręka Fixera. Zniżka z drzwiami bez rzutu obok nie jest zniżką.

**Lista wpisów kupowanych awansem** (Tabor Rodziny z 30d, Specjalizacje z 30b) jedzie **zwykłą
łatą karty**, a rozmiar puli sprawdza się na **scalonej** karcie w `character:update`
(`cpredFleetSheetProblem` obok `cpredSpecialtiesProblem`) — bo `applyCharacterPatch` nie widzi
rangi, którą ta sama łata może właśnie podnosić. Niezmiennik zamiast historii awansów: wpisów
najwyżej tyle, ile poziomów, i żaden nie z kategorii wyższej niż poziom.

**Cena poziomu** mieszka wyłącznie w `advancement.ts` (`shared/systems/cpred`) — trzy drabinki
z s. 411 stoją tam jako tablice, a jedyną drogą do zakupu jest `planCpredAdvance`, przez którą
przechodzi **i** panel karty (żeby wyszarzyć guzik), **i** serwer (żeby odmówić). Nowa rzecz
kupowana za PD dokłada drabinkę i gałąź w tej jednej funkcji, nigdy własnego liczenia u klienta:
zapalony guzik i odmowa serwera muszą wychodzić z tego samego rachunku. Poziom docelowy
(`to`) jedzie w żądaniu, bo dwa kliknięcia w wyścigu inaczej kupiłyby dwa poziomy za cenę
pokazaną raz.

**Pole karty, którego zmiana ma cenę**, wypada z `character:update` u **gracza**, a u MG zostaje
polem (bo sędzia musi móc naprawić kartę). Od 29a tak jedzie czwórka: `improvementPoints`,
`skills`, `roleAbilityRank` i `roleId` — ten ostatni razem z rangą, bo Rola przełączona pod
zachowaną rangą oddaje inną Zdolność Specjalną na tym samym poziomie za darmo. Ręczna zmiana
licznika przez MG **nie jest wyjątkiem od audytu**: ląduje jako wiersz `adjust`, scalany w oknie
minuty, dokładnie jak korekta salda z 23b.

**Drugi audyt przy karcie** (rejestr awansów z 29a) to **osobna tabela**, nie nowy `kind`
w `LedgerEntry`: pieniądze i doświadczenie są audytami dwóch różnych rzeczy, a wspólna lista
rodzajów uczyniłaby „Zakup" legalnym powodem punktu Percepcji. Wzorzec jest ten sam co w 23b —
`applyImprovementPoints` przesuwa licznik i zapisuje powód **jednym zapisem**, a to, co ten
sam zapis zmienia na karcie (nowy poziom, nowa ranga), jedzie w jego `sheet`.

**Zdolność Roli czyta się przez `CpredRoleSheet`, nigdy przez `roleId` wprost.** Od 29b karta
niesie **listę** Ról: `roleId` + `roleAbilityRank` to Rola **bieżąca** (ta, przez którą widzi cię
Ulica — Reputacja, tytuł karty, wiersz w „Postaciach", `hud.ts`), a wszystko zdobyte wcześniej
siedzi w `formerRoles`. Trzy pola razem tworzą alias `CpredRoleSheet` i to on jest parametrem
każdego wyszukania Zdolności; `cpredRoleAbilityRank` pyta o **każdą** Rolę z listy, więc dziesięć
paneli etapu 30 i `cpredInterfaceRank` z 26a zaczęły działać obok siebie **bez jednej zmiany
w nich samych**. Nowe wyszukanie Zdolności bierze `CpredRoleSheet`, nie własny `Pick<…>` —
dwanaście takich literałów to dwanaście miejsc, o których zapomni się przy następnym polu.
Kolejność listy jest znacząca: `cpredRoleRanks` zwraca bieżącą pierwszą.

**Zmiana Roli** idzie wyłącznie przez `character:role-change` i `planCpredRoleChange`, jak każdy
zakup z 29a: bramka to Zdolność Specjalna **bieżącej** Roli ≥ `CPRED_MULTICLASS_MIN_RANK` (4,
s. 143) — i to ona sprawia, że trzecia Rola pyta o drugą, a nie o pierwszą. Nowa Rola kosztuje
pierwszy szczebel drabinki Zdolności (60 PD) i startuje od 1; powrót do Roli już posiadanej jest
darmowy, ale bramki **nie omija** (decyzja MG, 30.08.2026). Zapis na karcie liczy czysty
`cpredRoleChangeSheet`, a rejestr dostaje własny rodzaj `role` — „Awans: 0 PD" przy darmowym
powrocie czytałoby się jak błąd. `formerRoles` wypada z `character:update` u gracza, a to, czy
karta może nieść daną Rolę (`cpredRolesProblem`: `ROLE_TWICE`, `UNKNOWN_ROLE`), rozstrzyga się na
**scalonej** karcie — jak Specjalizacje z 30b i Tabor z 30d.

**Nazwa Roli z `roles.json` stoi w zdaniu wyłącznie w mianowniku**, po dwukropku albo na końcu:
plik danych niesie „Nomada", a odmiany nazwy, którą grupa może sobie przetłumaczyć inaczej, nie
da się zgadnąć — „zostań Nomada" i „widzi cię jako Nomada" to nie są zdania po polsku. Tak samo
z nazwami Zdolności. (Znalezione przy oględzinach 29b.)

**Sakiewka Zdolności bez Zdolności schodzi z karty, zanim ktokolwiek ją osądzi (04.09).**
`character:update` waliduje **scaloną** kartę trzema funkcjami (`cpredSpecialtiesProblem`,
`cpredFleetSheetProblem`, `cpredRolesProblem`), bo rozmiar sakiewki zależy od rangi, której
łata może dopiero nadawać. Problem w tym, że ta sama łata potrafi **zabrać Zdolność**: `roleId`
jest od 29a u MG zwykłym polem, a zmiana Roli bez odłożenia starej do `formerRoles` zostawia
`medicine`, `fabrication` albo `fleet` bez właściciela. Walidator odrzucał wtedy nie tylko tę
łatę, ale **każdą następną** — Medyka z wydanymi punktami Specjalizacji nie dało się zrobić
niczym innym, a zdanie odmowy mówiło o Specjalizacji, której nikt nie dotykał. Dlatego
`cpredDropOrphanedRolePurses` (`systems/cpred/roleability.ts`) czyści osierocone sakiewki
**przed** walidacją: pyta o Zdolność przez `cpredRoleAbilityRank`, więc przy wieloklasowości
(stara Rola w `formerRoles`) nie zdejmuje nic, a pustej sakiewki nie rusza w ogóle i zwraca ten
sam obiekt. Nowa sakiewka zależna od rangi dopisuje się **w tej funkcji**, nie w walidatorze —
inaczej odziedziczy dokładnie ten sam potrzask.

## ekwipunek — Ekwipunek i przedmioty między kartami

- **Sylwetkę pancerza wybiera wyłącznie `cpredArmorIcon(lokacja, coversHead, sp)` (`itemicons.ts`), a „już masz” — `cpredHasHoodedArmor` / `cpredHoodedArmorSpareText` (`shopping.ts`) (21.12, etap 91)** — progi OB 11 i 15 dają `armor-light` / `armor-medium` / `armor-heavy`, sama głowa `armor-head`, chrom pod skórą zawsze `armor`. Wiersz bierze OB z wpisu Kompendium, bez wpisu z `sp` widoku. **Bez OB wychodzi neutralna kamizelka** — tak rysuje rzut oka na figurę, który OB nie zdradza; nie podstawiaj tam domyślnej liczby. Na karcie sztuka chroniąca obie lokacje stoi raz (`printedArmor` w `sheet/ArmorStrip.tsx`). Nowe miejsce zakupu pancerza pokazuje `ARMOR_HEAD_AND_BODY_SHORT` i to samo zdanie o drugiej sztuce.
- **Zwierzę na ladzie to egzemplarz w `Merchant.animals`, a nie wpis „∞” — `systems/cpred/animalstock.ts`, `takeAnimalFromCounter` i `merchant:animal` w `realtime/merchant.ts` (13.12, etap 87)** — wiersz: wpis Kompendium (gatunek, cena), charakter, portret, własna cena. Czyta go wyłącznie `readCpredAnimalStock`, cenę liczy `cpredAnimalQuote` (własna bez „Cena %”), a czy gracz je widzi — `cpredAnimalOnCounter` (asortyment: poziom „Zwierzęta”; bez asortymentu — wszystko). Zakup zdejmuje wiersz w tej samej transakcji co zapłata, pod `withCampaignLock`, więc drugi kupujący dostaje `ANIMAL_SOLD`, a nieudana zapłata oddaje zwierzę na ladę. **Portret jest jeden**: `stockedPortraitUrls` (lada) stoi osobno od `usedPortraitUrls` (noszone), bo gracz nie ma się z galerii dowiedzieć o psie na ladzie — nowe pytanie „czy portret wolny” sprawdza oba. We wzorcu: `system.animals` przy figurze z `merchant` (`portrait` to plik zestawu); portret, który ktoś już nosi, pomija zwierzę i trafia do `takenAnimals`. Wspólne bramki lady (dostęp, otwarcie, zasięg) ma `requireOpenCounter`. Testy, którym chodzi o psa, a nie o sklep, biorą go z `test-animals.ts` (`dogForSale`) i `stockDog` w `fixtures/pies.ts`.
- **Gogle to wiersz Wyposażenia z `connected`, a „Załóż” zamiast „Podłącz” daje pole `worn` w `CPRED_CHROME_MODS` (13.12, etap 85)** — `cpredSetGearConnected` przełącza wiersz i pilnuje, że na oczach są jedne gogle (egzoszkieletu nie rusza). Zmysły na mapie czyta `readSheetSenses` (`sheets.ts`) z surowego JSON-u: bierze tylko wiersze z `connected` i chrom po `empOff`. Nowa rzecz na oczy = wiersz tabeli z `needsConnected` i `worn: 'eyes'`, bez ruszania karty.
- **Sklep ripperdoca (półka chromu bez prywatnego sprzętu, `MerchantSection` i dymek brudnego chromu w „Wymianie”, 12.12, etap 84)** — wzorzec Medyka-handlarza z samą półką chromu (Doktor Kostka, `zaklad-ripperdoca/scene.json`) nosi `ownGearHidden: true`, więc prywatna broń i pancerz z jego karty nie stoją na półce „Wymiany” (u MG w `MerchantSection` są odznaczone jako ukryte); przy `categories.cyberware > 0` `MerchantSection` osobno zlicza pozycje w „Wymianie” i wszczepy w oknie Medyka (`cpredAssortmentCyberware`) i ostrzega przy trybie zdalnym lub między sesjami. W oknie „Wymiana” `ItemInfoPopover` dla kafelka chromu (w tym brudnego z odkupów) pokazuje ostrzeżenie o brudnym chromie (`tile.dirty`), `ChromeFitLine` i kwotę robocizny montażu z plecaka. Dwuklik na ripperdocu i obustronny most okien — na górze `ui`; reguły oferty i targu Fixera na `Z półki` — na górze `postac`.
- **Brudny chrom to pole `dirty: true` na wierszu Wyposażenia z wpisem, które pisze wyłącznie `chrome:cut`, a zdejmuje wyłącznie usługa Medyka „Oczyszczenie” (09.12, etap 80)** — normalizacja trzyma je tylko przy wierszu z `compendiumId`, `itemlocks.ts` nie puszcza zmiany łatą gracza (pole spoza `GEAR_FREE`), `stacksWith` nie skleja brudnego z czystym, a `cpredGearRowOfEntry` brudnego nie zwraca — więc żaden montaż z Wyposażenia (okno Medyka, „Znaleziony” MG) go nie weźmie. Cena: `cpredRowCatalogPrice` daje połowę, więc skup, półka handlarza (`merchantViewFor` niesie `dirty`) i każda wycena idą z tego jednego miejsca. Widok rzeczy niesie `dirty` (`cpredItemView`, `CpredItemViewWire`) — kafel ma nóż (`.item-tile-dirty`), karta postaci linijkę pod wierszem (`cp-gear-dirty`). Nowe miejsce, które wycenia albo montuje chrom z Wyposażenia, ma iść tymi funkcjami, a nie czytać `compendiumId` wprost.
- **Schowek w ciele to pole `stash` (id wiersza wszczepu) na wierszu Wyposażenia albo broni, które pisze wyłącznie `character:stash`, a czyta `systems/cpred/chromestash.ts` (05.12, etap 79h2, G13)** — rodzaj schowka po wpisie (`cpredStashKindOf`: Kieszeń podskórna, Ukryta kabura, Wampirki), co pasuje — `cpredStashCandidates` / `cpredStashPut` (Kieszeń: jedna sztuka, stos oddaje jedną; Kabura: broń `concealable`; Wampirki: fiolka trucizny), wyjęcie `cpredStashTake`, wstrzyknięcie `cpredFangsInject`. Normalizacja karty zdejmuje schowek bez wszczepu i nadmiarowy (`cpredWithSettledStashes`), `cpredLandedRow` zdejmuje go z rzeczy, która ląduje na innej karcie, a `itemlocks.ts` nie puszcza zmiany łatą gracza. **Przeszukanie schowka nie widzi:** każde miejsce, które pokazuje albo zdejmuje rzeczy ciała komuś innemu niż MG, filtruje `cpredStashHiddenRowIds(karta, dobyte)` (dziś `exchange:counterparts` dla `loot` i `inventory:take`); `cpredInventoryView` niesie `stash` (napis) do znaczka na kaflu u właściciela i MG. **Czip z Gniazda ciała NPC-a stoi w łupie jako wiersz `chip:<id wszczepu>`** (`cpredBodyChipViews`), a `inventory:take` przed przeniesieniem wyjmuje go z ciała `cpredPullBodyChips` (w walce Akcja `CPRED_ACTION_CHIP`).
- **Chrom z Kompendium kupuje się do Wyposażenia — `economy:buy` przez `cpredCatalogBoughtRow` (03.12, etap 77b)** — zakup z Kompendium (gracz i MG, „Kup do Wyposażenia”) i Wytwarzanie Technika (`cpredFabricatedRow`) budują wiersz **jedną** funkcją `cpredCatalogBoughtRow` (`shopping.ts`): wszczep to wiersz Wyposażenia z `compendiumId` (jak znaleziony chrom 48c), reszta katalogu = `purchasedSheetRow`. **Nie dopisuj chromu do `purchasedSheetRow`** — z niego buduje się półka „Wymiany”, kreator i wzorce, a chrom sprzedaje tylko okno Medyka. Karta wpisu u gracza (`CompendiumPanel.tsx`) nie ma „Zainstaluj”, wyboru chirurga ani „Znaleziony — montaż”; czip „Bez operacji” (`cyberwarePlayerPlugsIn`) leżący w Wyposażeniu ma „Włóż z Wyposażenia” (`installOnly`, chirurg `none`). Tryb „tylko u handlarzy” pisze przy chromie „Kupisz u Medyka”. W edytorze asortymentu pusta opcja „Cyborgizacje” to „nie wszczepia” (skup bez osobnego poziomu dalej poziomem pozostałych). Test: `shopping.test.ts`, `economy.test.ts`.
- **Półka chromu to kategoria asortymentu `cyberware`, wystawiana wyłącznie w oknie Medyka — `cpredAssortmentCyberware` (03.12, etap 77a)** — „Cyborgizacje” są w `CPRED_ASSORTMENT_CATEGORIES`, ale półkę daje **tylko** osobny poziom kategorii (`categories.cyberware`; „pozostałe” jej nie obejmują), a skup chromu idzie dalej `cpredAssortmentLevel` (kategoria albo „pozostałe”, jak przed 77). `purchasedSheetRow` chromu nie zna, więc „Wymiana” go nie wystawia; okno Medyka-NPC-a (`chrome:offer`) bierze półkę z **otwartego** sklepu jego karty, cena `cpredShelfPrice(entryPrice, —, priceMul)`, przez `shopCatalogFor` (własne wpisy MG i nadpisania poziomów kampanii). Umowa całości — na górze `postac`.
- **Filtry cech broni i kolejność list towaru — `systems/cpred/catalogsort.ts` + `CatalogFilters.tsx` (Kompendium) i `exchange/ShelfFilters.tsx` (półka sklepu) (01.12, zlecenie MG)** — czy broń pasuje do cech (jedno- / dwuręczna, dystansowa / wręcz, do ukrycia), mówi wyłącznie `cpredWeaponTraits` (cechy z typu przez `resolveWeapon`, nigdy z nazwy) + `cpredMatchesWeaponTraits`; kolejność — `cpredSortCatalog` (klucze `CPRED_CATALOG_SORTS`, `default` zostawia kolejność wołającego — broń typami przez `cpredSortWeapons`; brak liczby zawsze na końcu, remis nazwą), „OBR. / OB” to `cpredEntryStat` (średnia z kości, OB pancerza; tylko kategorie z `statLabelOf`). Kompendium trzyma wybór w `compendiumStore` (`weaponTraits`, `sort`, `sortDirection`), półka — w stanie okna. Półka ma typ i sortowanie listami rozwijanymi (`CatalogSortSelect`), bo pigułki zgniatały siatkę towaru; siatka pod filtrami ma `min-height`. Nowa cecha broni do filtrowania — pole w `CpredWeaponTraitFilter` i pigułka w `TRAIT_CHIPS`; nowy klucz sortowania — `CPRED_CATALOG_SORTS` i `SORT_DIRECTION_WORDS`. Test: `catalogsort.test.ts`.
- **Pancerz zakłada i zdejmuje wyłącznie `armor:wear` — `systems/cpred/armorwear.ts` + `realtime/characters.ts` (29.11, zlecenie MG)** — w trwającej walce (runda ≥ 1, figura karty z `characterFigure`) każdy gest to Akcja: `armor-on` / `armor-off`, a tarcza `shield` („Przygotuj/upuść tarczę”); Akcja księguje się **przed** zapisem (`requireTurnSpend`). W walce „Załóż” na miejsce zajęte inną założoną sztuką (kaptur `coversHead` zajmuje głowę i korpus, obudowa też się liczy) to odmowa `ARMOR_SLOT_TAKEN`; poza walką oba gesty są darmowe, a „słabsza” pod spodem zostaje. Łata karty (`character:update`) zmieniająca `equipped` wiersza, który już był, to `ARMOR_WEAR_VIA_EVENT` **dla wszystkich, także MG** (`cpredArmorWearPatched`); nowy wiersz (zakup, MG) i wyrzucenie dalej idą łatą. Nowa droga zakładania pancerza (np. przeciąganie na sylwetkę) — przez `armor:wear`, nie przez `equipped` w łacie. Testy `armorwear.test.ts`, `armor-wear.test.ts`.
- **Płatna naprawa u technika-NPC-a — `systems/cpred/repairshop.ts` + `realtime/repairshop.ts` (`repairshop:offer`, `repairshop:repair`), pole karty `repairService` (29.11, zlecenie MG)** — bliźniak kliniki: pole **karty CP RED** NPC-a (`repairService: true`, bez migracji; we wzorcu `system.repairService`, u MG checkbox „Przyjmuje naprawy” w panelu „Naprawy” karty), figura niesie je publicznie jako `TokenView.repairShop` (`LinkedSheet.repairShop`, tylko karta bez właściciela), w menu figury „🔧 Naprawa…” (`RepairShopWindow.tsx`, `repairShopStore`). Ofertę i rachunek liczy **jedna** para: `cpredRepairShopOffer({ armor, vehicles, priceMul }, rejestr)` (każdy wiersz pancerza z `cpredArmorNeedsRepair`: PT i czas `cpredArmorRepairTask`, cena `cpredRepairShopArmorPrice` = połowa ceny katalogowej × „Cena %”; każde auto klienta z `cpredVehicleRepairQuote` — cena warsztatu z etapu 68, PT i czas `cpredVehicleRepairTask`) i `cpredRepairShopBill` (suma). Serwer doczytuje cenę wpisu przez `campaignEntry` + `entryPrice` (wiersz bez wpisu — pasmo `CPRED_REPAIR_SHOP_UNKNOWN_CATEGORY`), auta po `ownerCharacterId`, „Cena %” z `Merchant` technika, jeśli ma sklep. Zapłata z góry (rodzaj księgi `repair`, lustro u technika), potem **każda rzecz Testem `performCharacterRoll` kontem MG z żądaniem `repair` + `repairTarget`** — ten sam planer, `resolveWorkRequest`, `settleWork` i propozycja zegara na każdej karcie co kubek Technika drużyny; porażka = rzut od nowa, po `CPRED_REPAIR_SHOP_ATTEMPTS` (5) zwrot ceny tej rzeczy i karta „… się poddaje”. Nowa rzecz naprawialna za ed (np. broń, gdy dostanie stan uszkodzenia) — nowa gałąź `cpredRepairShopOffer` i `CpredRepairTarget`, nie osobne zdarzenie. Test: `repairshop.test.ts` (shared i serwer), oględziny `99-naprawa/naprawa.spec.ts`.
- **Zasięg ręki między kartami mierzy się tylko na jednej scenie — `closestMetres(prisma, a, b, sceneId)` + `reachSceneOf(socket.data)` (28.11, uwaga MG z kliniki)** — scena to oglądana przy stole, `null` między sesjami (bez mapy nie ma zasięgu ani metrów). Figury, które postać zostawiła na starych scenach, nie mierzą niczego: lista „Druga strona” (`exchange:counterparts`) bierze sąsiadów tylko z oglądanej sceny, kolega z drużyny spoza niej stoi bez metrów i bez „Za daleko” (przerwa między scenami), a `inventory:give` i `trade:invite` mierzą tą samą sceną. Handel zapamiętuje ją w `TradeState.sceneId` przy zaproszeniu (`trade:respond` i wykonanie mierzą tam, gdzie się umówiono). Nowe miejsce mierzące rękę między kartami podaje scenę jawnie — bez niej lista zdradzała „U Piotra · 4 m” i apteczkę z innych scen. Test: `merchant.test.ts` › „na innej scenie lista nie zdradza sklepu”.
- **Płatne leczenie u lekarza-NPC-a — `systems/cpred/clinic.ts` + `realtime/clinic.ts` (`clinic:offer`, `clinic:treat`), pole karty `medicalService` (28.11, etap 66h2)** — klinika to pole **karty CP RED** NPC-a (`medicalService: true`, bez migracji; we wzorcu `system.medicalService`, u MG checkbox „Przyjmuje pacjentów” w panelu „Leczenie” karty), a figura niesie je publicznie jako `TokenView.clinic` (`LinkedSheet.clinic`, tylko karta bez właściciela). Ofertę i rachunek liczy **jedna** para: `cpredClinicOffer(pacjent, lekarz, rejestr)` (Ustabilizowanie, gdy pacjent ranny i nieustabilizowany albo na zerze; każda Rana gałęzią `cpredTreatmentOptions` z największym zapasem `modifierTotal − PT` lekarza, remis — niższe PT; Rana bez gałęzi albo z odmową `cpredCareRefusal` → `skipped`) i `cpredClinicBill(oferta, zaznaczone, noc)` (cena = próg `CPRED_CLINIC_PRICE_TIERS` najwyższego PT, nocleg `CPRED_CLINIC_NIGHT_PRICE` osobno). Okno klienta (`ClinicWindow.tsx`, `clinicStore`) woła tę samą `cpredClinicBill` i wysyła `expectTotal` — inna suma na serwerze to `QUOTE_CHANGED`. Serwer: zasięg ramienia pacjent↔lekarz (`CLINIC_OUT_OF_REACH`, mierzone wszystkim), brak ed → `NOT_ENOUGH_EDDIES` (bez długu), zapłata **przed** Testami (`applyBalance` rodzaju `medical` u obu stron, karta `economy` do płacącego i MG), potem Testy **przez `performCharacterRoll` kontem MG** z kartą lekarza (te same karty rzutu, zapis skutku i zasięg co kubek), opcja `clock` daje jedną propozycję 4 h na wizytę (przy ostatnim Leczeniu), nocleg to `performRestDay` (wyciągnięte z `character:rest`, karta „Noc w klinice”). Gracz w walce nie leczy się (`refuseInCombat`). Nowa usługa NPC-a za ed (np. inny zabieg) — nowa pozycja w `cpredClinicOffer`, nie osobne zdarzenie. Test: `clinic.test.ts` (shared i serwer).
- **Pojemnik nie ma rąk — `cpredDrawnWeapons` i `cpredWeaponInHands` dają pustkę dla karty z `container` (27.11, zlecenie MG z „Po zamknięciu”)** — domysł „karta, której nikt nie pytał, trzyma pierwszą broń” robił z szafki ochrony figurę „uzbrojoną” w pistolet maszynowy (oględziny, znaczek `hands` na kaflu, pasek akcji). Broń w pojemniku to zawartość, nie broń w rękach; nawet gołe ręce nie są „pod ręką”. Nowe miejsce pytające o ręce karty woła te dwie funkcje z całą kartą (albo z `container` w obiekcie), nie czyta `drawnWeaponRowIds` wprost. Test: `sighting.test.ts` › „pojemnik nie ma rąk”.
- **Pancerz maszyny to wbudowana obudowa — wiersz pancerza o id `casing` (`systems/cpred/casing.ts`, 26.11, zlecenie MG)** — wieżyczka i dron nie noszą ludzkiego pancerza. `cpredCasingRow(sp)` daje wiersz „Pancerna obudowa” na korpusie z `coversHead` (jedno OB na całą maszynę), więc obrażenia, ablacja, naprawa i Prowizorka działają bez nowej gałęzi. Przedmiotem nie jest, tak jak gołe ręce: `cpredTakeRows` → `ITEM_NOT_FOUND`, `cpredInventoryView` i `cpredMerchantShelf` go pomijają (bez łupu, handlu, skrzyni i mapy), a `cpredPlayerItemPatchProblem` nie pozwala go wyrzucić, zdjąć ani przełożyć. Oględziny: `CpredSightingArmor.casing` → sekcja „Obudowa” i „Uzbrojenie” zamiast „Na sobie” i „W rękach”; karta: bez „Zdejmij” i uchwytu „na mapę”; ikona `hud/casing.svg` (`cpredItemRowIcon` po id wiersza). We wzorcu sceny `system.casing: <OB>` zamiast `armorBody` (`cpredTemplateNpcFinish`); `cpredTemplateProblems` odrzuca OB spoza 1–30 i obudowę razem z `armorHead`/`armorBody`. Sceny przykładowe: wieżyczki OB 11, drony naziemne 11, latające 4 (decyzje MG). Nowe miejsce wyliczające przedmioty karty pomija obudowę przez `cpredIsCasingRow`. Test: `casing.test.ts`, `scene-templates-map.test.ts` › „obudowa maszyny”.
- **Targ i pieniądze Fixera mieszkają w `systems/cpred/haggling.ts`; serwer to `realtime/haggle.ts` + `realtime/debts.ts` (16.11, etap 71e)** — druga strona targu: przy ladzie `merchantCounterBonus` z karty handlarza (`requireHaggleCounter` — te same bramki co „Zapłać”), poza sklepem `haggleOpponent` od MG (`character:haggle` z `opponent`, tylko MG; rzut go zużywa). Wynik rzutu przy ladzie to `counterHaggle` (blokada `ALREADY_HAGGLED` do transakcji; zdejmuje go `cpredMerchantDeal` przy tej ladzie albo MG przez `clear`), targ dobity przy ladzie niesie `merchantId` i działa tylko tam — **czy targ działa w danym miejscu, mówi wyłącznie `cpredHaggleUsableAt` / `cpredHaggleDiscountAt`** (okno „Wymiana”, Kompendium `null`, salon i warsztat `Counter.merchantId`, klient tak samo). Co targ robi z koszykiem, liczy **jedno** `cpredHaggleOnDeal` wewnątrz `cpredMerchantQuote` (`haggleOff`, `haggleUp`, `deferred`, `paid`, `haggleSpent`); cięcie skupu handlarza-Fixera to `CpredMerchantQuoteInput.saleCut` z `LoadedMerchant.saleCut` (`MerchantView.saleCut` dla klienta, `exchange-quote.ts`). Rata (`debts`) powstaje w `merchant:deal`, termin `cpredDebtDue`, spłata i umorzenie `character:debt`, termin mija w przemiataniu zegara (`markDebtsOverdue` na początku `expireOne` w `stat-effects.ts`: `overdue`, `halfLaterClosed`, wiersz dla MG). Cztery pola (`haggleOpponent`, `counterHaggle`, `debts`, `halfLaterClosed`) `character:update` odrzuca każdemu. `character:haggle` i `character:debt` są w `BETWEEN_SESSIONS_EVENTS`. Test: `haggling.test.ts`, `trade71e.test.ts`, `t71-fixer`.
- **Grafika auta to model — `vehicle:rename` MG przestawia pojazd na model o tej grafice (`cpredVehicleToModel`, `cpredVehicleModelByArt`), a miniatury rysują auto w skali `VehicleArtEntry.lengthM` (10.11, zlecenie MG)** — MG wybiera na karcie pojazdu grafikę modelu („Model”) i auto bierze z jego wpisu rodzaj, PUK, fotele, Ruch i `van`, a bryłę i układ z `vehicleBodyColumns`; ulepszenia, których nowy rodzaj nie przyjmuje, wypadają (klient mówi które), uszkodzenia zostają (wrak zostaje wrakiem), nazwa równa nazwie starego wpisu bierze nazwę modelu. Okno pojazdu (`vehicle:update`) zostaje ręczną zmianą pól — tam grafika jest tylko obrazkiem. **Gracz** dostaje tylko modele swojej klasy z tymi samymi fotelami i `van` (ten sam wóz w innym lakierze, liczby bez zmian), auto z modelu ma dalej zamknięty wygląd (`VEHICLE_LOOK_LOCKED`); pojazd Taboru zmienia lakier, ale nie model (`VEHICLE_IN_FLEET`). „＋ Dodaj pojazd” MG (`AddFromCatalog`) to galeria modeli grupami (Motocykle, Auta, Furgony, Służby) plus zwinięte „Inne z podręcznika”, **bez wyboru z góry** — stara lista alfabetyczna podsuwała Aerozep i tak powstały auta „statek powietrzny, Ruch 20, 2 fotele”. Skala: `VEHICLE_ART` niesie `lengthM` (od 21.11 jedyna lista grafik aut — paczkę CC0 i `VEHICLE_ART_LEGACY` usunięto, stare adresy w bazie przepisała migracja `20261121180000_vehicle_art_mg_only`) (szacunek z wyglądu, nie podręcznik), `vehicleArtScale(url, layout?)` daje ułamek ramki (najdłuższa grafika = 1, obca grafika — długość z bryły układu), `VehicleArt` wystawia go jako `--vehicle-art-scale`; ramka ma stały rozmiar. Nowa grafika auta potrzebuje `lengthM`, inaczej test `vehicles.test.ts` › „grafika = model” jej nie przepuści. Mapa pościgu bez zmian (obrazek w bryle). **Ramka to stała `VEHICLE_ART_FRAME_M` = 6,4 m** (najdłuższy pojazd drogowy) — łodzie dłuższe od niej wypełniają ją całą. **Nowy model na nowej klasie** (10.11: `superbike`, `jetski`, `motorboat`, `cabin`): klasa w `CPRED_VEHICLE_CLASSES` i `CPRED_VEHICLE_CLASS_IDS` (ostatni id to wymyślony wpis z `sample.json` — inaczej świeży klon gubi model), grafika w `tools/art/vehicle-models.py` (`NOSE_UP` dla źródła narysowanego dziobem do góry), wiersz w `VEHICLE_ART` z `lengthM`, grupa w `MODEL_GROUPS` (`VehiclePanel.tsx`). Pojazd wycięty z gry dopisuje się do `CPRED_VEHICLE_RETIRED_IDS`.
- **Kto zrobił ruch na karcie przekazania — `inventoryActorName` (`realtime/inventory.ts`, 07.11, 66e pkt 21)** — `actorName` i `resolution.byName` kart „Przekazanie”, „Łup”, „Handel” i pojemników to postać gracza (pierwsza z podanych kart, której jest właścicielem), MG zostaje `user.name`. Nowe miejsce piszące te pola woła tę funkcję, nie `user.name` (zasada z 24.10: gracz to postać).
- **Zasięg ręki do figury spoza siatki — `reachMetresBetweenTokens` (`shared/measure.ts`, 07.11, 66e pkt 15)** — na scenie z siatką każda figura stoi na najbliższym polu, na które zachodzi (`axisGap`: `floor`/`ceil` położenia w polach, środki z rozmiarem); figura na siatce liczy się jak dawniej, scena `gridless` — prosto od środka. Dotyczy wszystkiego, co mierzy rękę: łupu, przekazania, Ustabilizowania, chwytu i walki wręcz.
- **Auto pokazuje się bokiem przez `VehicleArt` (`components/VehicleArt.tsx`), kto ma model — `useModelOwners` (06.11, zlecenie MG)** — jedna grafika w trzech rozmiarach (`row` wiersz Kompendium, `card` oferta i karta pojazdu, `hero` góra wpisu Kompendium), przodem w lewo na ciemnym asfalcie niezależnie od motywu (CSS obraca plik rysowany przodem do góry; `--len` to długość auta). Nowe miejsce z autem bierze ten komponent, nie własne `<img>`. „W garażu” liczy auta z `system.catalogId` równym wpisowi: oferta — dla wybranej postaci, lista i wpis Kompendium — dla wszystkich kart, które klient widzi (gracz swoje, MG wszystkie). Znaczek „w garażu” w wierszu Kompendium zna fiksturę `compendiumEntry` (`ROW_TAGS`). Sekcja „Pojazdy” karty stoi zaraz pod gotówką, z licznikiem i paskiem PUK.
- **Ulepszenie auta i naprawa za ed — `vehicle:upgrade-buy` i `vehicle:repair` (`realtime/vehicle-shop.ts`), ulepszenie to wpis kompendium `vehicleUpgrade` (06.11, etap 68)** — wpisy `vehicle-upgrade.<id>` robi `cpredVehicleUpgradeEntries` z `CPRED_VEHICLE_UPGRADES` (`systems/cpred/vehicle-upgrade-shop.ts`), a dopisuje je `withVehicleUpgradeEntries` w `loadCompendium` **po** cenniku domowym i modelach aut; wpis o tym samym id z pliku grupy albo MG wygrywa (nazwa, cena, poziom), mechanikę daje zawsze `upgradeId`. „Czy da się kupić do tego auta” mówi **wyłącznie** `cpredVehicleUpgradeBuyProblem` (Tabor → `VEHICLE_IN_FLEET`, dalej `cpredVehicleUpgradeProblem`), cenę — `cpredVehicleQuote` (ta sama co auto), naprawę — `cpredVehicleRepairQuote` / `cpredVehicleRepaired` (klient i serwer). Zapłata wszystkich trzech zdarzeń (`vehicle:buy` też) idzie przez `payAtCounter` w jednej transakcji; lada `requireVehicleCounter` przyjmuje wpis auta, wpis ulepszenia albo `'repair'`. Warsztat to kategoria asortymentu `vehicleUpgrade` w `CPRED_ASSORTMENT_OPT_IN` (`cpredAssortmentVehicleUpgrades`, `cpredMerchantRepairsVehicles` → `MerchantView.vehicleUpgrades` / `repairsVehicles`). Układ i bryłę po Ulepszeniu foteli liczy `vehicleSeatColumns` (`server/src/vehicles.ts`) — **ta sama funkcja co w `vehicle:update`**; nowa droga zmieniająca `upgrades` woła ją i `cpredVehiclePatch` (PUK z Wzmocnionej konstrukcji). Klient: `VehicleWorkshop.tsx` (Kompendium `CompendiumUpgradeBuy`, okno „Wymiana” `MerchantWorkshop`). Test: `vehicles.test.ts` › „etap 68”, `vehicle-upgrade-shop.test.ts`.
- **Auto kupuje się z modelu — `vehicle:buy` (`realtime/vehicle-shop.ts`), model z `vehicle-models.json` (06.11, etap 67)** — model to `VehicleEntry` z `art`, `classId`, `forSale` (`systems/cpred/vehicle-models.ts`): `withVehicleModels` dopisuje go w `loadCompendium` **po** cenniku domowym (cena modelu jest już w ed stołu), liczby bierze z klasy `CPRED_VEHICLE_CLASS_IDS` (plik w repo podaje `class: compact/sport/super`, nigdy id katalogu — `licensing.test.ts`). „Czy da się kupić” pyta **wyłącznie** `cpredVehicleForSale`, cenę liczy **wyłącznie** `cpredVehicleQuote` (klient i serwer; lada = × `priceMul`, targ Fixera schodzi). Pojazd nie jest wierszem karty, więc **nie** idzie przez `economy:buy` ani koszyk `merchant:deal`: salon to `MerchantView.vehicles` (`cpredAssortmentVehicles`), a lada sprawdza `requireVehicleCounter` (`merchant.ts`, te same bramki co „Zapłać”). Kategoria asortymentu `vehicle` jest w `CPRED_ASSORTMENT_OPT_IN` — bez osobnego poziomu handlarz jej nie prowadzi. Auto z modelu ma wygląd modelu; gracz zmienia nazwę, wyglądu nie (`VEHICLE_LOOK_LOCKED`, `cpredVehicleIsModel`). Klasy modelu: compact, sport, super, bike. Nowy model = wpis w JSON + plik w `/art/vehicles/` (`tools/art/vehicle-models.py`) + wiersz `VEHICLE_ART`. Test: `vehicles.test.ts` › „etap 67”, `vehicle-models.test.ts`.
- **Kafel rzeczy w użyciu ma znaczek — `CpredItemView.equipped` z `cpredInventoryView(data, outside?)` (03.11, zlecenie MG)** — `hands` (broń z `cpredDrawnWeapons`), `worn` (pancerz bez `equipped: false`), `in-use` (`lit` albo `connected`); pole jest też na drucie (`CpredItemViewWire.equipped`). `ItemGrid` rysuje zielone kółko w lewym górnym rogu (`fist` / `armor` / `grab`), zielony dolny brzeg i słowo na pasku (`ITEM_EQUIPPED_LABELS`). `outside` to granaty spoza limitu rąk: klient bierze je z `useOutsideHands()` (`outside-hands.ts`), serwer w `exchange:counterparts` z `outsideHandsOf` liczonego raz na żądanie — bez tego granat pierwszy na liście karty, której nikt nie pytał o ręce, dostałby znaczek. Nowa kolumna okna pokazująca ekwipunek karty woła `cpredInventoryView` z `outside`; `cpredItemView` (pojedynczy wiersz, karty czatu, półki) znaczka nie nadaje.
- **Okno „Wymiana” odświeża listę po zmianie naklejek figur z listy (03.11, zaległość z 31.10)** — `ExchangeWindow` podpisuje naklejki (`TokenView.statuses`) figury, od której otwarto okno, i każdej figury z listy drugich stron; zmiana u figury widzianej wcześniej woła `refresh`. Gdy po odświeżeniu wybrany `loot:<tokenId>` znika (ciało wstało), okno schodzi do wyboru drugiej strony z informacją — handlu samo nie zaczyna, bo wybór handlu zaprasza. `Esc` w oknie (`tabIndex={-1}`, klik w puste miejsce bierze fokus) zamyka okno, chyba że siatka kafli zjadła go czyszczeniem zaznaczenia. Nowy stan, który zmienia rodzaj drugiej strony, musi siedzieć na figurze albo przyjść nowym odświeżeniem — cudza karta do gracza nie jedzie.
- **Asortyment handlarza z kompendium — `Merchant.assortment` + `systems/cpred/assortment.ts` (02.11, zlecenie MG)** — `{ base, categories }`: poziom dostępności 0–4 (0 = nie handluje) dla „pozostałych” i osobno dla `CPRED_ASSORTMENT_CATEGORIES` (Broń, Dodatki, Pancerz, Sprzęt, Używki i leki, Programy; `chems` rozpoznaje `cpredIsChemEntry` jak półka Kompendium). Zakres rozstrzyga **jedno** `cpredAssortmentCovers` (poziom wpisu z `shopTierOf` z nadpisaniami MG kampanii; poziomu odblokowanego w kampanii **nie** czyta). Półka: `cpredAssortmentOffers` buduje wiersze `purchasedSheetRow` z id `kat:<wpis>` (`cpredCatalogRowId`), a `cpredMerchantShelf` / `cpredMerchantDeal` dostają je w `catalog` — wiersz `catalog: true` jest zawsze „∞”, kupiony dostaje świeże id, karta handlarza się nie zmienia. Skup: `CpredPriceContext.buysBack` → `NOT_IN_RANGE` (serwer `merchantPricing` w `realtime/merchant.ts`, klient `merchantPriceContext` w `exchange-quote.ts`). `null` = sklep jak od 46a. Ustawia `merchant:config` z polem `assortment` (brak — bez zmian, `null` — wyłącz; zły kształt — `BAD_REQUEST`), widz dostaje go w `MerchantView.assortment`. Amunicji z kompendium półka nie wystawia (kaliber, 46c). Kopie: kolumna jedzie w paczce sklepu i kampanii. Test: `assortment.test.ts`, `merchant.test.ts` › „asortyment z kompendium…”.
- **Latarka w ręce to wiersz wyposażenia z `lit`, a karta steruje światłem figury (31.10, zgłoszenie MG)** — co świeci, mówi **jedno** `cpredGearLightProfile` (`systems/cpred/lightgear.ts`: wpisy `gear.latarka`, `gear.latarka-taktyczna`, `gear.flara-alarmowa`, `gear.swiatlo-chemiczne`, ręczne wiersze po nazwie); `lit` zostaje przy zapisie tylko na takim wierszu, jest w `GEAR_FREE`, `cpredTakeRows` go zdejmuje, `stacksWith` nie skleja zapalonej ze zgaszoną. Rdzeń widzi to jako `LinkedSheet.light` (`readSheetLight` w `sheets.ts`), a `syncSheetLight` (`realtime/tokens.ts`) nakłada je na figurę w `emitTokensOfCharacter`, `token:create` i stawianiu figury z karty: karta z latarką daje figurze lampę (zgaszoną, żeby był przycisk „Zapal latarkę”), zapalenie bierze promienie przedmiotu. `token:light` u figury z taką kartą pisze `lit` przez `writeSheetLight` zamiast samego żetonu. Gdy w plecaku nic nie świeci, lampa o kształcie przedmiotu (`cpredIsGearLightShape`) znika, a lampa MG z „Edytuj…” zostaje. Nowa droga zapisu karty, która może zabrać latarkę, musi kończyć się `emitTokensOfCharacter`. Karta: „Dobądź” / „Schowaj” pod nazwą wiersza wyposażenia, jak przy broni (`GearLightHands` przez `below` w `RowTable`; do 31.10 osobna sekcja „Światło” pod tabelą, której MG nie umiał znaleźć); dobycie jednej chowa pozostałe. Test: `server/src/light-gear.test.ts`.
- **Figura wskazana klikiem mówi za swoją kartę w `exchange:counterparts` (31.10)** — `realtime/exchange.ts`: dla każdej karty lista bierze najbliższą parę figur, **z wyjątkiem** figury z `payload.tokenId`, która wygrywa zawsze. Postać gracza stoi zwykle na kilku scenach, a stan (Ogłuszony, Pochwycony) jest naklejką figury — bez wyjątku najbliższa para ze starej sceny dawała handel zamiast łupu, a `openExchangeAtToken` szuka wpisu po id klikniętej figury. Test: `inventory.test.ts` › „figura wskazana klikiem…”.
- **Każda kolumna okna „Wymiana” to `ItemGrid` z `useGridSelection` (30.10, etap 64)** — `components/exchange/ItemGrid.tsx`: kafel (`useItemTile`, torba `hud/swap-bag.svg` bez sylwetki), zaznaczanie Ctrl/Shift/Ctrl+A/Esc, dwuklik i Enter = `action.run(keys)`, przeciągnięcie niesie `selection.carry(key)`, pole ilości i przycisk na pasku pod siatką. Kolumna podaje akcję, `qty` i `drag(keys)` — siatka niczego nie wysyła. Nowa kolumna albo tryb okna = ta siatka, nie lista wierszy z „→”; grupa to **jedno** żądanie (`trade:offer`, `inventory:take`, `inventory:drop`…). E2E klikają `.item-tile[data-item-name="…"]`.
- **Zapraszający zgadza się z góry, a „Przyjmij” w doku niesie zgodę (30.10, etap 64a)** — `mayAcceptTrade` (`shared/trade.ts`); `trade:respond` z `agree` + `version` przyjmuje i zgadza się w jednym kroku przez wspólne `settleAccept` (`realtime/trade.ts`). Nowa droga do zgody idzie przez `setTradeAccept` + `settleAccept`, nigdy przez osobne wykonanie.
- **Narkotyk, alkohol i fiolka to zwykły wiersz wyposażenia (24.10, etap 59b)** — rozpoznaje go `cpredDrugOfRow` / `cpredBladeToxinOfRow` (`consumable` → wpis kompendium → nazwa przez `normalizeChromeName`), więc z półki, łupu i handlu przychodzi bez nowego pola. Wpisy pisze `parse-gear.py` (`gear.czarna-szpryca`…`gear.alkohol-doskonalej-jakosci`); `consumable` przyjmuje też id `drug.*`. Karta: sekcja „Dawki” (`DosesSection`) — „Zażyj”/„Wypij”/„Podaj” i „Nałóż na: …” (`coatWeapon`); lekką broń białą rozstrzyga **wyłącznie** `cpredCoatableWeapon` (klient i serwer).
- **Egzoszkielet to wiersz wyposażenia z `connected` (24.10, etap 59a)** — `CpredGearRow.connected` zostaje przy zapisie tylko na wierszu, który `CPRED_CHROME_MODS` zna jako `needsConnected`; gracz przełącza go łatą (`GEAR_FREE`), `cpredTakeRows` zdejmuje flagę z oddawanej sztuki, a `stacksWith` nie skleja podłączonego z odłączonym. Sprzęt z premią (Skaner medyczny, Techskaner) działa z plecaka przy `qty > 0`; karta pokazuje go w sekcji „Sprzęt z premią” (`GearChromeSection`). Czip Umiejętności: `CpredCyberwareRow.skillId`, gracz wpisuje raz (`CYBERWARE_FREE` + warunek w `cpredPlayerItemPatchProblem`), zmienia MG.
- **Ciało leży otworem jak otwarta skrzynia — `bodySearchable` (`shared/src/exchange.ts`) / `searchableBody` (`realtime/inventory.ts`) (24.10, zlecenie MG)** — martwe, leżące (`down`: Nieprzytomny, Śmiertelnie ranny, zero PW) albo z naklejką, którą rejestr statusów znaczy `"searchable": true` (`StatusDefinition.searchable`; dziś Ogłuszony, Unieruchomiony, Pochwycony w `data/public/cpred/statuses.json`). **Także postać gracza** — `exchangeOptionsFor` daje graczowi łup przed handlem, a `inventory:take` nie zna już `NOT_YOURS` (stojący gracz → `STILL_STANDING`). Zasięg ramienia i scena bez zmian, karta czatu łupu idzie też do okradanego. Nowy bezbronny stan = flaga w JSON-ie, nie gałąź w kodzie; `ExchangeFacts.condition` zastąpiło `searchable`.
- **Kule, śrut i strzały się nie kończą — `cpredAmmoPatternCounted` / `cpredWeaponAmmoCounted` (`systems/cpred/ammo.ts`) (23.10, zasada domowa MG)** — pudełka (`CpredGearRow.ammo`) są wyłącznie na `CPRED_COUNTED_AMMO_PATTERNS` (granat, rakieta) i liczy je **każda** karta, NPC też; „bez dna” jest tylko figura bez karty. Nowe miejsce, które pyta „czy ta broń bierze z zapasu”, pyta `cpredWeaponAmmoCounted(resolved)`, nie kartę. Pudełka innych kształtów zdejmują `normalizeCharacterData` (odczyt) i `dropBottomlessAmmo` (`server/src/ammo-sweep.ts`, start serwera); zakup, kreator i skrzynia odsiewają je przez `cpredCalibreOptions` / `cpredPurchasedAmmoRow`.
- **Rzecz do pojemnika z jego karty: „+ Z katalogu…” → `ContainerItemPicker` (15.10)** — `components/exchange/ContainerItemPicker.tsx`, otwierany z paska „Zawartość” `ContainerSheet`. Wiersz składa **ta sama** `addCompendiumItemToCharacter` co „Dodaj za darmo” w Kompendium (łata karty od MG, serwer bez nowej drogi); amunicja przez kaliber i paczki (`AmmoChoice`, jak w Kompendium), a cyborgizacja **zawsze** przez `addFoundCyberwareToCharacter` — `addCompendiumItemToCharacter` próbowałaby ją wszczepić skrzyni. Nowy rodzaj przedmiotu, który ma trafiać do skrzyni, dopisz do `CONTAINER_CATEGORIES`.
- **Kwota w oknie „Wymiana” to `formatEd` (10.10, zaległość z 47b)** — `components/exchange/items.ts`: „1 200 ed” z grupowaniem tysięcy (`formatEddies` z `pricing.ts` + „ ed”) we wszystkich trybach okna (handlarz, wymiana, łup, pojemnik, MG) i w sekcji „Sklep” karty NPC-a. Wiersz „Gotówka: …” kart czatu łupu i transakcji (`entryLines`, `dealLines`) też idzie przez `formatEddies`. Nowa kwota w oknie — `formatEd`, nie `${n} ed`. Asercje E2E piszą kwotę ze spacją („Płacisz 1 344 ed”). Od 18.10 także prośba do Medyka (`SurgeryRequest`, `surgeryResolutionLabel`) i przyciski instalacji w Kompendium. **Separator to zwykła twarda spacja U+00A0** (decyzja MG z 18.10) — wąska U+202F znikała w Firefoksie przy małym kroju; Playwright i tak zrównuje obie ze spacją.
- **Łata karty gracza niczego nie dokłada — `cpredPlayerItemPatchProblem` → `ITEM_LOCKED` (10.10, etap 48c)** — `systems/cpred/itemlocks.ts`, wołane w `character:update` dla `!isGm` przed `AMMO_LOCKED`. Wiersz gracza zmienia wyłącznie pola z list `*_FREE` (uwagi; magazynek i nabój broni — dalej umowa 46c; `equipped`/`location` i `spCurrent` w dół u pancerza; `qty` w dół u wyposażenia; `bodySlot` u wszczepu); nowy wiersz, wyjęty wszczep albo inne pole → odmowa. **Nowe pole wiersza, które gracz ma zmieniać sam, dopisz do listy `*_FREE`** — inaczej każda jego łata z tym polem dostanie `ITEM_LOCKED`. Karta nie ma guzików „+ wiersz” (także u MG): rzecz przychodzi przez `purchasedSheetRow` (zakup, „Dodaj za darmo”, kreator), wymianę, łup albo własny wpis MG w Kompendium. U gracza pola nazwy i liczb są `readOnly` (nie znikają — E2E i czytniki czytają je jak dotąd).
- **Dodatek do broni i znaleziony wszczep to wiersze Wyposażenia (10.10, etap 48c)** — `purchasedSheetRow` daje `attachment` → `gear` (zakup, kreator: półka „Dodatki”). `weapon:attachment` montuje z Wyposażenia (`cpredTakeAttachmentFromGear`, odmowa `ATTACHMENT_NOT_IN_GEAR`) i zdejmuje do niego (`cpredReturnAttachmentToGear`, `TOO_MANY_ROWS`) tym samym zapisem co broń — także u MG. „Znaleziony — montaż” (`payment: 'installOnly'` w `character:cyberware` i `cyberware:request`) wymaga wiersza z `compendiumId` wszczepu (`requireFoundCyberware` → `CYBERWARE_NOT_IN_GEAR`), a `performInstall({ fromGear })` zdejmuje go także przy nieudanym Teście montażu. Wiersz znalezionego wszczepu kładzie MG guzikiem „Do Wyposażenia” (`addFoundCyberwareToCharacter`); `purchasedSheetRow` cyborgizacji nadal nie zna. Wspólne narzędzia plecaka: `cpredGearRowOfEntry`, `cpredTakeOneGear`, `cpredLandInGear` (`inventory.ts`, przeniesione z `cyberdeck.ts`).
- **Gołe ręce nie są przedmiotem (10.10, etap 47b)** — `cpredTakeRows` odmawia ich `ITEM_NOT_FOUND`, `cpredInventoryView` ich nie pokazuje, a półka handlarza odsiewa je w `cpredMerchantShelf` (od sesji siódmej 10.10, wcześniej widać je było u Pasera za 0 ed), więc nie jadą w handlu, łupie, sklepie, do skrzyni ani na mapę. Kompendium i półka kreatora nie mają przy tych wpisach „Kup” / „Dodaj za darmo”. Umowa wiersza — w `atak`.
- **Cena wpisu to cennik domowy (10.10, etap 47a)** — katalog z plików mnoży **raz** `cpredScaleCatalogPrices` w `loadCompendium` (`systems/cpred/pricing.ts`: sprzęt trwały ×10, amunicja i sprzęt ogólny z pasm Tanie–Drogie ×3, Komputer ×10); wpisy MG z bazy są już w nowej walucie i nikt ich nie mnoży. Cenę czytaj **wyłącznie** `entryPrice` (cena z samego pasma = drabina podręcznika × `cpredCatalogPriceScale` wpisu). **Pasmo się nie zmienia**, a progi poziomów sklepu porównują cenę cofniętą do podręcznika (`rulebookPrice` w `shop.ts`). Nowa stała w ed z podręcznika (opłata, usługa) mnoży się `CPRED_PRICE_SCALE_DURABLE` / `_CONSUMABLE` przy definicji, z komentarzem, którą grupą jest. Kwoty pokazuje `formatEddies` (teraz w `pricing.ts`).
- **Pojemnik w kliencie: tryb `container` okna „Wymiana” i „Stos” z upuszczenia (09.10, etap 46b2)** — `ContainerPane` (zamek: „Otwórz”, „🔑 Otwórz kluczem”, „Otwórz zamek” → wezwanie z `container:open`, kubek otwiera się sam przez `openCallDialog`; otwarty: „←”, „Zabierz wszystko”, „→”) odświeża listę, gdy w magazynie zmieni się **obiekt** figury pojemnika (każdy zapis jego karty rozsyła figurę — cudza karta do gracza nie jedzie). Wiersz na mapę niesie **jedna** droga `dropOnMap` (`exchange/map-drop-item.tsx`, punkt → lewy górny róg pola jak `createPlacedToken`) z dwóch wejść: `MapDropHandle` na ikonce wiersza karty (cały wiersz) i `OwnInventoryColumn` okna (ilość z pola). Kolumna „Mój ekwipunek” trybów bez zgody (pojemnik, łup, okno bez drugiej strony) to zawsze `OwnInventoryColumn`. Karta pojemnika u MG to `ContainerSheet` zamiast stron arkusza (`data.container` w `CharacterSheetWindow`); karty pojemników w „Postaciach” idą do zwiniętej grupy `data-character-group="containers"`. Kliencka lista figur pomija pojemnik po `TokenView.container` (gracz nie ma ich kart).
- **Pojemnik = karta z polem `container` i figura (09.10, etap 46b1)** — skrzynia, bagażnik, schowek i stos to NPC-e z `CpredCharacterData.container` (`systems/cpred/container.ts`: zamek, PT, Umiejętności, uchwyt klucza, lista prób). „Czy to pojemnik” pyta **jedno** `isContainerCard` (arkusz) / `isContainerCardJson` → `sheetIsContainer` (serwer, bez parsowania) / `containerTokenIds` (`realtime/containers.ts`, lista figur) — wołają je walka (`combat:start`/`add` pomijają), cel ataku i Zwarcia (`NOT_A_TARGET`), wybuch i ogień zaporowy, tura bota, oględziny (`sighting: null`), rozliczenie miesiąca, odbiorcy przelewu, `trade:invite`, `merchant:config`. Nowa lista figur pyta tą samą funkcją — także lista kart w UI: od 10.10 pomijają pojemniki „Postacie”, wybór karty bota i „Nastawienie do postaci” (`BotEditor`), odpoczynek w oknie zegara, archiwum, leczący w „Lecz ranę” (`TreatInjury`) i wybór karty w ustawieniach figury (`TokenContextMenu`, z wyjątkiem karty już podpiętej). Stan zamka pisze **wyłącznie serwer** (`container:*`, `settleLockTest`); `character:update` z `container` → `FORBIDDEN` dla wszystkich. Zawartość jedzie graczowi tylko otwartego (`exchange:counterparts`), stan zamka publicznie na `TokenView.container`. Pusty stos zdejmuje `sweepEmptyPile` — woła je każda droga, która coś z karty wyjmuje.
- **Amunicja to pudełko — wiersz wyposażenia z `ammo: { ammoId, calibre, pattern }` (09.10, etap 46c)** — `qty` liczy naboje, kaliber to pole „Amunicja” typu broni (`ResolvedWeapon.ammoType`, porównanie `cpredCalibreKey`), `ammoId: null` to zwykła (wpis bez efektów też — `cpredStockAmmoId`). Skleja się po rodzaju i kalibrze (`cpredSameAmmo` w `stacksWith`), nie po wpisie. Zakup buduje je **tylko** `cpredPurchasedAmmoRow` (paczka z `CPRED_AMMO_PACK_SIZE`, kaliber z `weaponTypeId`), dokładanie — `cpredPutAmmo`. Cena sztuki na półce i w odkupie: `cpredRowCatalogPrice` dzieli cenę wpisu przez paczkę. Koszyk kreatora trzyma amunicję pod kluczem `wpis@typ broni` (`creationBasketKey` / `creationBasketEntry`). Gracz łatą karty naboi tylko ubywa — każdej broni, także kul (`cpredAmmoPatchRaises` → `AMMO_LOCKED`). Od 23.10 pudełka są wyłącznie na granaty i rakiety (umowa wyżej).
- **Strona handlu drużyny niesie `team` (08.10, etap 46a2)** — `TradeSideState.team` ustawia `trade:invite` przez `isTeamCard` (`team-cards.ts`, ta sama definicja co `teamCardsWhere`), a `tradeViewFor` daje wtedy `characterId` także graczowi po drugiej stronie. Karta NPC-a — dalej bez id (#40). Dok sklepów odświeża też zapis karty handlarza (`emitMerchantShops` w odświeżaczu półki), a `MerchantListItem.open` dostaje tylko MG.
- **Sklep = karta NPC-a + wiersz `Merchant` (08.10, etap 46a)** — ustawienia w tabeli (nie w arkuszu), uchwytem jest `Merchant.id`, towarem ekwipunek karty. Półkę dla widza składa **wyłącznie** `merchantViewFor` (`realtime/merchant.ts`, pole po polu: gracz bez ukrytych wierszy, bez wierszy bez ceny, bez `priceOverride` i bez id karty). Cenę i przenoszenie liczy **jedna** para funkcji: `cpredMerchantQuote` (stopka okna i suma serwera) i `cpredMerchantDeal` (woła quote sama; obie strony zdejmują, potem kładą). Nakładka MG kluczem `lista:id` (`merchantRowKey`), przycinana `pruneMerchantRows` przy każdej transakcji i zmianie wiersza.
- **Transakcja sklepu: `withCampaignLock` + `$transaction`, suma z klienta (08.10, 46a)** — karty czyta się w transakcji, a transakcje sklepów kampanii idą jedna po drugiej (wyścig o ostatnią sztukę = jedna sprzedaż i `OUT_OF_STOCK`, nie `SQLITE_BUSY`). Klient wysyła `expectTotal`; inna suma serwera to `QUOTE_CHANGED`. Gotówka przez `applyBalance({ tx, emit: false })`: `purchase`/`sale` u kupującego, lustro u handlarza (nic przy `cashInfinite`), emisje po transakcji.
- **Rodzaj drugiej strony to `exchangeOptionsFor` (08.10, 46a)** — `exchange:counterparts` buduje listę (`realtime/exchange.ts`) i woła tę jedną regułę: drużyna → `trade`, leżący NPC → `loot` (także martwy handlarz; od 24.10 każde ciało z `bodySearchable`, także gracza, i przed `trade`), handlarz → `merchant`, żywy NPC → `trade`; MG — `gm` zawsze, plus handel jako NPC z graczem i otwarty sklep. Sklep przy figurze widać z daleka wyszarzony (`OUT_OF_REACH`), handel i łup gracza poza zasięgiem — nie.
- **Półka odświeża się z `emitCharacterUpsert` (08.10, 46a)** — `notifyMerchantCard` (`merchant-watch.ts`, osobny plik przeciw cyklowi importów) woła odświeżenie u gniazd, które ją oglądają (`merchant:view` zapisuje widza, `disconnect` sprząta). Nowa droga zapisu karty handlarza nie potrzebuje własnej emisji półki, o ile kończy się `emitCharacterUpsert`.
- **Zapraszający kładzie rzeczy w pole od razu (08.10, 46a)** — `mayEditTradeOffer` (`shared/trade.ts`): w `invited` tylko strona 0, w `open` obie; zgód w `invited` nie ma. Pod „Wyślij bez czekania” z 46a2.
- **Gracz wskazuje po id wyłącznie drużynę (30.09, #40)** — karty graczy i towarzyszy-botów (profil `companion`, nie w archiwum). Listę buduje `teamCardsWhere`, odbiorcę sprawdza `requireTeamCard` (`realtime/team-cards.ts`) — przelew, przekazanie i każda nowa lista „komu” gracza idą przez nie. NPC-a spoza drużyny gracz wskazuje **figurą**; id karty ciała przy łupie (`InventorySourceView.characterId`) i id kart w karcie czatu przekazania (`InventoryMoveView`) dostaje tylko MG.
- **Id `statist-weapon` nie jedzie z łupem (27.09, #27)** — `landedRow` nadaje wierszowi z `STATIST_WEAPON_ROW_ID` nowe id zawsze, także bez kolizji; inaczej gracz z pistoletem zdobytym na statyście „był” strzelcem ataków wszystkich statystów.
- **Miniatura rodzaju przedmiotu na liście to `cpredEntryIcon` / `cpredItemRowIcon` (`systems/cpred/itemicons.ts`)**, a w kliencie `ItemIcon` / `useEntryIcon` / `useRowIcon` z `ItemIcons.tsx` — nowe miejsce z listą przedmiotów nie składa sylwetki samo. Rodzaj czyta się z pól maszyny (typ broni, `patterns`, efekt dodatku, lokacja pancerza), nigdy z nazwy ani id; model, któremu typ kłamie (rewolwer), dostaje `WeaponEntry.icon` z `cpred/weapon-icons.json` albo z edytora MG. Listy broni sortuje `cpredSortWeapons`, filtruje `WeaponTypeFilter`.
- **Handel (38c) to stan w pamięci serwera (`realtime/trade.ts`) + czyste reguły w `shared/src/trade.ts`** — wymianę wykonuje wyłącznie `cpredSwapItems` w jednej transakcji z `applyBalance({ tx, emit: false })`; każda zmiana pola kasuje obie zgody (`setTradeOffer`), zgoda niesie `version`, a oferta sprawdza się z kartą jeszcze raz przy wykonaniu (`OFFER_STALE`). Stronę NPC-a prowadzi MG, strony gracza — tylko gracz.
- **Poziom dostępności liczy `shopTierVerdict` (naprawa 3b)** — kolejno: wyjątek MG na kampanii, `tier` wpisu, reguła rodzaju (typ broni, OB, rodzina wszczepu, klasa Programu, sprzęt deku) podniesiona ceną, na końcu stara drabina cenowa. Każde miejsce pokazujące poziom woła ją z `ShopTierContext` (wyjątki MG + nazwy typów broni), inaczej lista i serwer rozjadą się o to, co zablokowane.
- **Rzecz, której poziomu nie wyczyta rodzaj, przypisuje się po id w `shop-tiers.json`** — nie gałęzią w kodzie: sprzęt, amunicja, dodatki, bojowy chrom i broń egzotyczna. Publiczna próbka w `data/public/cpred`, prawdziwa lista w `data/private/cpred` (wygrywa po id i po Roli); strażnik licencji pilnuje, żeby w repo stały wyłącznie wymyślone identyfikatory.
- **Co widać na cudzej figurze, składa `cpredSighting`** (`systems/cpred/sighting.ts`, moduł czysty) — dwie warstwy w **jednym kształcie**: rzut oka bez liczb, oględziny z liczbami. Nazwę typu broni podaje wołający, moduł nie chodzi do katalogu.
- **Rzut oka jedzie `sighting:look`, nie na `TokenView`** — składa się go z kompendium, a synchronizacja sceny nie ma po co na to czekać. Warstwę szczegółową dowozi **karta czatu** rodzaju `sighting` po zdanym Teście; żądanie nie ma pola, którym dałoby się o nią poprosić.
- **Widoczność figury rozstrzyga `concealedFrom`**, ta sama, którą mapa decyduje o rysowaniu żetonu — oględziny nie mają własnej definicji „widzę". Odmowa to `TOKEN_NOT_FOUND`, nie `FORBIDDEN`.
- **Chrom widać rodziną, nie flagą wpisu** — `CPRED_VISIBLE_CYBERWARE_TYPES` (sześć z ośmiu); wiersz bez rodziny jest **niewidoczny**. Pancerz liczy się wyłącznie założony (`equipped !== false`), jak w etapie 15.
- **Przedmiot z karty na kartę to `cpredMoveItems(from, to, refs)`** (`systems/cpred/inventory.ts`) — zwraca **obie** karty naraz; wiersz jedzie w całości (magazynek, dodatki, zużyte OB). Cyborgizacje nie jadą nigdzie.
- **Przeniesiony pancerz przychodzi ZDJĘTY** (`equipped: false`) — jedyne pole, które przenoszenie zmienia po drodze; inaczej łup po cichu zmieniałby OB odbiorcy.
- **Wyposażenie skleja się po `compendiumId`, nigdy po nazwie** (`stacksWith` — plus nazwa, uwagi, `consumable`, `upgrade`); dwa ręcznie wpisane „Notatnik" mogą być czymkolwiek.
- **Id wiersza ekwipunku jest unikalne w obrębie KARTY, nie kampanii** — kopia figury z 35 niesie ten sam `rowId`; kolizję rozstrzyga `landedRow` nowym id, nie nadpisaniem.
- **Przekazanie na kartę Z WŁAŚCICIELEM to propozycja** (`inventory:give` → karta czatu bez `resolution`, ruch dopiero w `inventory:respond`); wiersze czyta się z **zapisanej karty**, nie z żądania. Karta bez właściciela idzie od ręki, a ack mówi `pending: false`.
- **Zasięg przenoszenia to `CPRED_MELEE_REACH_M`, mierzony wszystkim — MG włącznie** (jak Ustabilizowanie z 14e). Brak wspólnej **oglądanej** sceny znosi warunek przy `give`; przy `take` nie znosi nic (`NOT_ON_SCENE`).
- **Gracz przeszukuje tylko kartę leżącą albo martwą i w zasięgu** — w `inventory:take` i na liście drugich stron. ~~Bez właściciela~~: od 24.10 także kartę gracza i także Ogłuszonego / Unieruchomionego / Pochwyconego (umowa na górze sekcji).
- **Przedmiot zużywalny** — `CpredGearRow.consumable` + `qty` na wierszu ekwipunku, katalog w `systems/cpred/pharma.ts` (moduł **bez importów**). Nowy środek = wpis w `CPRED_PHARMACEUTICALS` + gałąź w `applyDose`.

---

**Łup wraca do wyboru po zdjęciu naklejki (03.11.2026, zaległość z 31.10).** Rodzaj drugiej
strony (łup czy handel) rozstrzyga serwer z naklejek figury, a okno pytało o listę tylko przy
zapisie mojej karty i przy fokusie pola. MG zdejmował Kowalowi „Ogłuszony”, a okno Oli dalej
stało w trybie `loot` z „Zabierz wszystko”, na które serwer odpowiadał `STILL_STANDING`. Teraz
naklejki figur z listy są częścią tego, na co okno patrzy (tak samo w drugą stronę: ogłuszenie
kogoś z listy przynosi łup bez ruszania pola). Sprawdzone tymczasowym specem Chromium (MG zdejmuje
i nakłada naklejkę NPC-owi przy otwartym oknie gracza, `Esc` zamyka).

**Okno „Wymiana” to siatki kafli (30.10.2026, etap 64).** MG chciał szybciej oddawać wiele rzeczy
jednej osobie, wzorem BG3. Każda kolumna okna — mój ekwipunek, pole wymiany, ciało, pojemnik,
półka, „Skąd” MG — rysuje `ItemGrid`, a zaznaczenie trzyma `useGridSelection` u kolumny. Siatka
zna tylko trzy rzeczy z zewnątrz: `action` (dwuklik, Enter, przycisk na pasku), `qty` (pole
ilości stosu na pasku, z `show`/`max`, bo pole wymiany nie ma sufitu, a półka ma) i `drag(keys)`
z `useExchangeDrag`. Co znaczy „upuścić tutaj”, wie tryb okna, więc grupa zawsze idzie jednym
żądaniem — pięć rzeczy w polu wymiany to jedno `trade:offer` i jedno zdjęcie zgód, nie pięć.
Strefę `own` (`OWN_DROP_ZONE`) ma kolumna mojego ekwipunku: tam `TakeGrid` ciała i pojemnika
oddaje rzeczy przeciągnięciem. Handel u obu stron stoi w tej samej kolejności (mój ekwipunek |
„Daję” nad „X daje”) — do 30.10 zaproszony miał pola zamienione miejscami.

**Zgoda z góry (30.10.2026, etap 64a).** Zapraszający zgadza się już w stanie `invited`
(`mayAcceptTrade`), a dok zaproszonego pokazuje „daje: …” i „Przyjmij”, które wysyła
`trade:respond` z `agree` i wersją widzianą w doku. Przy zgodzie zapraszającego prezent kończy się
w tym samym kroku (`settleAccept`, ta sama ścieżka co `trade:accept`, z blokadą `executing`).
Zgoda na nieaktualną wersję odpada (`TRADE_CHANGED`), ale zaproszenie zostaje przyjęte — okno
pokaże zmianę. „Negocjuj” przyjmuje bez zgody.

**Kule, śrut i strzały się nie kończą (23.10.2026, zasada domowa MG).** Podręcznik liczy każdy
nabój (s. 94: „10 ed za 10 sztuk”, s. 169: Przeładowanie), ale MG nie chce przy stole księgowości
naboi. Od 23.10 magazynek broni dalej się opróżnia, ogień ciągły dalej zjada 10 naboi, a
Przeładowanie (w walce za Akcję) napełnia go **za darmo** — dowolnym pasującym rodzajem, także
specjalnym. Liczą się wyłącznie granaty i rakiety, które podręcznik każe kupować na sztuki
(„nie zaliczają się do amunicji zwykłej”, s. 94); te liczy **każda** karta, także NPC i statysta,
więc przełącznik „Licz amunicję” (`ammoTracked`) zniknął. Jedno pytanie, jedna funkcja:
`cpredWeaponAmmoCounted(resolved)` — serwer (`planStockReload`, `planThrowFromStock`), pasek
(`cpredWeaponOptions`) i karta (`stockOf`, `AmmoPicker`) pytają ją, nie kartę. Pudełka kul, śrutu
i strzał sprzed zasady znikają dwiema drogami: `normalizeCharacterData` przy każdym odczycie
(także kopie, import i półki handlarzy — półka to ekwipunek karty) i `dropBottomlessAmmo` przy
starcie serwera (surowy JSON w bazie, bez normalizacji reszty arkusza). Linia koszyka kreatora
sprzed zasady przestaje kosztować (`creationPurchases`), zamiast odmawiać „Utwórz postać”.
Gracz dalej nie podniesie magazynka łatą karty (`AMMO_LOCKED`) — magazynek napełnia Przeładowanie.

**Gracz wskazuje po id wyłącznie drużynę (30.09.2026, #40, decyzja MG).** Do 30.09 lista odbiorców
przelewu (`economy:history`, „lista nie kurczy się o nikogo” z 12.09) i lista celów przekazania
(`inventory:sources`) niosły graczowi **wszystkie** karty kampanii — z id i prawdziwymi nazwami, więc
umowa handlu („id karty NPC-a gracz nie poznaje”) nie ukrywała niczego. Teraz gracz dostaje drużynę:
karty z właścicielem i karty towarzyszy-botów (`BotProfile` typu `companion`, niezarchiwizowany —
mówi na czacie pod swoim imieniem, przy grze solo stoi obok gracza). NPC z głosem bota (Paser, typ
`npc`) drużyną **nie jest**. `economy:transfer` i `inventory:give` odmawiają karty spoza drużyny
tym samym `CHARACTER_NOT_FOUND`, co karty spoza kampanii — NPC-owi płaci się i daje przez okno
handlu z figurą. MG widzi wszystko (filtr pusty). Karta czatu przekazania i łupu traci u gracza oba
id (`redactChatMessage`), a `deliverChatMessageTo` przycina per widz tak samo jak historia (umowa
w `czat`).

**Miniatura rodzaju: jedna odpowiedź w całym VTT (24.09.2026).** Sylwetka broni na liście
sklepu, na karcie, w wymianie i na pasku broni panelu postaci pochodzi z tego samego
`cpredWeaponIcon` — `cpredEntryIcon` tylko rozszerza go o amunicję (kształt naboju; kilka
kształtów to skrzynka, a nie pierwszy z brzegu), dodatki (doczepiona broń swoją sylwetką,
ostrze bagnetem, reszta po efekcie) i pancerz (tarcza albo kamizelka). **Rewolwer nie jest
typem broni** w podręczniku, więc nie wynika z żadnego pola: mówi go `WeaponEntry.icon`,
wpisywany z `cpred/weapon-icons.json` (jak `shop-tiers.json`: publiczna próbka z wymyślonymi
id, prywatny plik wygrywa; strażnik w `licensing.test.ts`) albo polem „Miniatura na listach”
w edytorze wpisu MG. `ResolvedWeapon.icon` wygrywa z typem, więc pasek broni i dźwięk strzału
idą za modelem. Widok wymiany (`CpredItemView`) niesie `compendiumId` i `armorLocation`, bo
klient nie ma cudzej karty; oględziny niosą gotowe `icon`. Nowa sylwetka = nazwa w
`CPRED_WEAPON_ICONS` albo `CPRED_GEAR_ICONS`, plik w `public/icons/hud/` (pilnuje
`item-icons.test.ts`), wiersz w `ATTRIBUTION.md`; nowa sylwetka broni także w `ICON_FX`.

**Handel: negocjacje w pamięci, wymiana w jednej transakcji (23.09, etap 38c).** Otwarty handel nie jest faktem świata, więc nie ma tabeli: `trades` w `realtime/trade.ts` znika z restartem, a klient odtwarza listę `trade:list` po każdym `state:sync`. Reguły — kto prowadzi stronę, wersja, zgody, widok per widz — to czyste funkcje w `shared/src/trade.ts`; serwer tylko je woła. **Wymianę robi `cpredSwapItems`, nigdy dwa `cpredMoveItems` po kolei** (stos po drodze połknąłby cudze sztuki, a limit wierszy liczyłby się na stanie pośrednim). Obie karty i wszystkie wpisy historii zapisuje **jedna** `$transaction` (`applyBalance` z `tx` i `emit: false`, emisje dopiero po niej). Oferta przechowuje adresy z **jawną** ilością i gotowe widoki; przy wykonaniu `cpredOfferViews` liczy je z bazy od nowa, a różnica zdejmuje zgody (`OFFER_STALE`) zamiast wysłać rzecz w innym stanie. Gracz nie dostaje `characterId` karty NPC-a ani w liście partnerów, ani w widoku handlu — tą samą umową, co `inventory:sources`.

**Oględziny: dwie warstwy, jeden kształt (10.09, etap 41).** `cpredSighting` zwraca ten sam typ
w obu warstwach, a różni je to, czy pola liczbowe są wypełnione. To jest decyzja, nie skrót:
klient rysuje **jedną** listę, więc „hełm" i „hełm bojowy OB 7/11" nie mogą się rozjechać w dwa
widoki trzymane potem w zgodzie. O tym, **czy** wolno pokazać warstwę szczegółową, rozstrzyga
wołający, a wołających jest dokładnie dwóch: `sighting:look` (zawsze `false`) i zdany Test
Percepcji w `character-rolls.ts` (`true`). Trzeciego być nie powinno.

**Warstwa szczegółowa jedzie kartą czatu, nie odpowiedzią na zapytanie**, i to z dwóch powodów
naraz. Pierwszy: rzut bywa jawny, a **treść** oględzin należy do postaci, która ją zdobyła —
doklejona do wyniku pojechałaby całemu stołowi tą samą drogą, co liczba na kości. Drugi: karta
zostaje, więc po przeładowaniu strony gracz nadal ma to, co wypatrzył, bez rzucania po raz drugi.
Okno oględzin czyta ją z czatu po `targetTokenId` i przedkłada nad rzut oka.

**Rany czyta się z żetonu, nie z oględzin** — jadą publicznie w `TokenView.injuries` od 31.08,
a drugi dom dla jednego faktu byłby drugim miejscem do poprawienia.

**Przedmiot przenosi się JEDNĄ czystą funkcją: `cpredMoveItems(from, to, refs)` (06.09, etap 38b).**
`shared/src/systems/cpred/inventory.ts` bierze dwie karty i listę adresów wierszy, a zwraca
**obie** karty naraz. Rozdzielenie tego na „zabierz" i „dołóż" pozwoliłoby wywołującemu zapisać
połowę operacji — a przedmiot, który zniknął z jednej karty i nie pojawił się na drugiej, jest
gorszy niż przedmiot, którego nie dało się przenieść. Wiersz jedzie **w całości**: magazynek,
`ammoId`, `attachmentIds`, `attachmentAmmo`, zużyte OB i „prowizorka" siedzą na wierszu od etapów
16/16g/31/30b, więc kto dołoży broni nowe pole, dostanie je tutaj za darmo. **Cyborgizacje nie
jadą nigdzie** — wszczep zdejmuje `character:cyberware` z 23a, z Testem i ceną.

**Pancerz przeniesiony przychodzi ZDJĘTY (`equipped: false`) — 06.09.** Jedyne pole, które
`cpredMoveItems` zmienia po drodze, i to jest reguła, nie szczegół: podniesiona kurtka inaczej
zmieniałaby OB odbiorcy w tej samej chwili, w której ląduje na karcie, a o tym, co się nosi,
decyduje właściciel karty. Broń nie ma odpowiednika tej decyzji, bo samo jej trzymanie nie zmienia
na karcie żadnej liczby.

**Dwa wiersze wyposażenia sklejają się po `compendiumId`, nigdy po nazwie (06.09).**
`stacksWith` żąda zgodnego wpisu katalogu **oraz** nazwy, uwag, `consumable` i `upgrade` — dwie
fiolki z tej samej pozycji kompendium są nierozróżnialne, a dwa ręcznie wpisane „Notatnik" mogą
być czymkolwiek. Bez sklejania trzy stimpaki z trzech ciał zjadłyby trzy z czterdziestu wierszy
(`ITEM_ROWS_MAX`).

**Id wiersza ekwipunku jest unikalne w obrębie KARTY, nie kampanii (06.09).** Kopia figury
z etapu 35 dostaje kartę z przepisanym ekwipunkiem, więc dwie karty naprawdę potrafią nieść ten
sam `rowId`; `landedRow` mintuje nowe id przy kolizji. Każdy nowy kod przenoszący cokolwiek
między kartami ma ten sam problem — nie zakładaj, że id z jednej karty jest wolne na drugiej.

**Przekazanie na kartę Z WŁAŚCICIELEM jest propozycją, nie przelewem (06.09, decyzja MG z 05.09).**
`inventory:give` wystawia wiersz czatu rodzaju `inventory` bez `resolution` i **nic nie rusza**,
dopóki odbiorca (albo MG w jego zastępstwie) nie kliknie „Przyjmij"; dopiero `inventory:respond`
woła `cpredMoveItems`. Kartę **bez** właściciela nie ma kto potwierdzić, więc tam operacja
wykonuje się od ręki, a ack niesie `pending: false` — klient nie zgaduje tego z listy odbiorców,
której gracz i tak nie widzi w całości. Wiersze do przeniesienia czyta się **z zapisanej karty
czatu** (`entry.system.items`), nie z żądania klienta — ta sama umowa, którą wezwanie do Testu
trzyma Umiejętność i próg od etapu 32.

**Zasięg przy przenoszeniu to długość ramienia, mierzona WSZYSTKIM — MG włącznie (06.09).**
`CPRED_MELEE_REACH_M`, ten sam, którym `Ustabilizowanie` mierzy się od 14e, i ten sam wyjątek od
zwyczaju „MG omija blokady": MG podaje przedmiot figurą, która stoi na mapie. **Przy `give`
warunku nie ma, gdy karty nie stoją na żadnej wspólnej scenie** — nie ma czego mierzyć, a to jest
przerwa między scenami. **Przy `take` tej furtki nie ma**: figura biorącego musi stać na scenie
ciała (`NOT_ON_SCENE`), bo nie da się przeszukać kogoś, przy kim się nie stoi.

**Gracz przeszukuje wyłącznie kartę BEZ właściciela, i tylko leżącą albo martwą (06.09).**
_Od 24.10.2026 nieaktualne co do właściciela — zlecenie MG: ciało każdej postaci, które leży
otworem (`bodySearchable`), przeszukuje każdy obok; poniżej stan sprzed zmiany._
Trzy warunki razem, w `inventory:take` i w `inventory:sources`: `ownerId === null`,
`tokenCondition` = `down`/`dead` (liczone tak, jak rysuje to mapa od 27j) i zasięg. Z karty innego
**gracza** przenosi wyłącznie MG — „pierwsza kłótnia przy stole nie rozgrywa się przez interfejs".
Lista źródeł **nie pokazuje** tego, czego nie wolno wziąć, więc odmowa jest wyłącznie zabezpieczeniem
przed podrobionym żądaniem.

**Przedmiot, który da się zużyć, jest wierszem ekwipunku — nie tabelą obok niego (03.09).**
`CpredGearRow.consumable` niesie id z `systems/cpred/pharma.ts`, a `qty` liczy sztuki tak samo,
jak liczyło je zawsze. Dawka **jest** przedmiotem: waży, kupuje się ją, oddaje i gubi razem
z plecakiem, więc osobna lista rozjechałaby się z ekwipunkiem przy pierwszym „daję Rico dwie
fiolki". Nowy rodzaj środka dopisuje się **wyłącznie** do `CPRED_PHARMACEUTICALS` (nazwa, zdanie
z podręcznika, `applies`, ewentualne „raz dziennie") i do jednej gałęzi `applyDose`
w `realtime/recovery.ts`. `pharma.ts` **nie importuje niczego** — to warunek, nie przypadek:
walidacja karty (`character.ts`) sprawdza przeciw tym id, a `roleability.ts` bierze z karty typy.

**Handlarze: karta NPC-a, tabela ustawień i jedna arytmetyka (08.10.2026, etap 46a1).** Sklep to
NPC z wierszem `Merchant` (szyld, „Otwarte”, przy figurze / zdalny, „między sesjami”, mnożnik ceny,
odkup, kasa „bez dna”, nakładka MG na wiersze). Ustawienia nie siedzą w arkuszu, bo to decyzja MG,
która nie ma jechać autozapisem karty (umowa `eddies`, `playReady`), a publicznym uchwytem jest
`Merchant.id` — gracz kupuje też w sklepie zdalnym bez figury i nie może poznać id karty NPC-a
(#40). Towarem jest ekwipunek karty, więc łup, handel, przekazanie i limit 40 wierszy działają na
nim bez nowej gałęzi; odkupiona rzecz ląduje na półce od razu (decyzja MG z 08.10).

**Cena ma jedno miejsce.** `cpredRowCatalogPrice` (katalog z `entryPrice`, broń z dodatkami,
pancerz proporcjonalnie do OB — także na półce, nie tylko przy odkupie), `cpredShelfPrice`
(nakładka MG wygrywa i **nie** mnoży się przez `priceMul`), `cpredBuyBackPiece` (w dół).
`cpredMerchantQuote` liczy koszyk, pole sprzedaży, targ Fixera (tylko od zakupów, raz na
transakcję) i listę powodów odmowy — klient rysuje nią stopkę, serwer porównuje z `expectTotal`.
`cpredMerchantDeal` woła quote sama i nie ma drugiej arytmetyki. Wiersz „∞” daje kopię z nowym
id (broń i pancerz — osobne kopie, wyposażenie — jeden stos), zwykły ubywa, a jego nakładka znika
razem z nim (przycinanie **po** zdjęciu i **przed** położeniem, inaczej odkupiona rzecz z tym samym
id odziedziczyłaby cudze „ukryty”).

**Kto widzi półkę (`mayOpenMerchant`, `requireMerchantAccess`).** MG — każdą. Gracz przy stole:
zdalną zawsze (zamknięta pokazuje „Zamknięte”), przy figurze — gdy handlarz stoi jawnie na scenie
którejś z jego figur. Między sesjami — tylko oznaczoną; nieoznaczona daje `SESSION_NOT_RUNNING`,
reszta braku dostępu — `MERCHANT_NOT_FOUND`. Zakup przy figurze mierzy zasięg ramienia **bez**
furtki „brak wspólnej sceny”; między sesjami zasięgu nie ma (nie ma mapy). Handlarz leżący albo
martwy zamyka sklep (`merchantClosedReason`) w tej samej chwili, w której staje się łupem.

**Pojemniki: karta z zamkiem, a nie nowy rodzaj obiektu sceny (09.10.2026, etap 46b1).** Decyzja
MG 13 z 08.10: pojemnik dziedziczy po figurze z kartą mgłę, ukrycie przez MG, zasięg ręki, łup
i limit 40 wierszy, więc zawartość przenosi `moveBetweenCards` z 38b — `inventory:take`
(z otwartego), `container:put` (do otwartego), `inventory:drop` (stos na polu w zasięgu ręki,
dokładanie do stosu na tym samym polu). Karta pojemnika nie ma właściciela, więc
`character:upsert` jedzie tylko do MG; graczowi zostaje `TokenView.container` (`lock`, `pile`)
bez paska PW. **Test zamka to wezwanie do Testu** (`createCheckCall` z `containerTokenId`
dopisanym **po** `requireCallableRequest`, więc prośba gracza z etapu 40 go nie przeniesie);
rzut na takie wezwanie rozlicza `settleLockTest` w `character-rolls.ts`, czytając adres
z zapisanego wezwania. Jedna próba na postać (`tried`, decyzja MG z 09.10), „Pozwól spróbować
znowu” to `container:config { resetTries }`. Klucz to wiersz wyposażenia z `key` = losowy
`keyId` pojemnika (nie id karty, #40), wydaje go `container:config { issueKeyTo }`. Żetony
domyślne: `/public/tokens/containers/*.svg` (adres figury musi przejść `sanitizeTokenImageUrl`
— `/icons/` by nie przeszedł).

## czas — Czas świata, kalendarz, efekty czasowe

- **Limit „w tygodniu” liczy się numerem tygodnia kalendarza — `gameWeekIndex` (16.11, etap 71f)** — tydzień świata zaczyna się w poniedziałek (`shared/gametime.ts`); licznik Pogłosek (`rumourWeek: { week, rolls }`) i licznik wezwań Wsparcia porównują numery, nie odliczają 10 080 minut. Przypomnienie o tygodniu bez dwóch rzutów idzie z `expireOne` (`remindRumourWeek` obok `markDebtsOverdue`) — jeden wiersz `gmaction` tylko dla MG, tylko dla kart z właścicielem; skok o kilka tygodni daje jedno. Blokada fanów Rockera (`blockedUntilMinute`) **nie ma przemiatania** — czyta ją `cpredFanGroupBlocked(group, now)` na serwerze i w panelu (`useGameTimeStore`).
- **Tydzień w kriośnie schodzi w przemiataniach efektów — `cryo.expiresAtMinute` (16.11, etap 71d2)** — termin stawia `character:cryo` (`freeze`) z `effectClockForCharacter`, zdejmuje `expireSheetStatEffects` (`cryo: true` w wyniku, „kriostaza minęła — znów rzuty przeciw śmierci” w wierszu „Efekty wygasły”, `isPublicSweep`). Status „Nieprzytomny” zostaje — zdejmuje go tylko „Rozmroź” (`addedUnconscious`).
- **Prowizorka puszcza w przemiataniach efektów — `fieldRepair.expiresAtRound/expiresAtMinute` (15.11, etap 71d1)** — terminy stawia `applyFieldRepair` (`character-rolls.ts`) z `effectClockForCharacter` + `cpredStatEffectDeadlines`, zdejmuje `expireSheetStatEffects` (`patches` w wyniku, „Prowizorka puściła: …” w wierszu „Efekty wygasły”). Koniec łaty — wyłącznie `cpredFieldRepairEnded` (zegar i guzik). Od 71d1 propozycję zegara (`RollResult.clock`) stawiają też Łatanie i Leczenie (`CPRED_QUICK_FIX_MINUTES`, `CPRED_TREATMENT_MINUTES`, każda próba) i partia farmaceutyków (godzina).
- **Czas pracy z rzutu to propozycja dla MG — `RollResult.clock` i `roll:clock` (15.11, etap 71c2)** — rzut, który rozstrzyga pracę trwającą godziny (naprawa, montaż; od 71d czas zabiegu i Praca Twórcy), stawia na karcie `clock: { minutes, label }`; MG klika „⏩ Przesuń zegar o …” (`RollClockRow` w `ChatPanel`), serwer stempluje `clock.applied` (drugi klik — `CLOCK_ALREADY_MOVED`) i woła `moveGameClock` (`realtime/gametime.ts`: karta „Czas” z tytułem „Minęło … — …” i przemiatanie efektów jak `time:set`). **Zegara nie przesuwa sam żaden rzut** — wyjątek z 58b (rozbrajanie, minuty) zostaje wąski. Napis czasu: `formatWorkDuration`.
- **Narkotyk, alkohol i Zryw to dawka w `CpredCharacterData.chems` (24.10, etap 59b/59c)** — `chems.doses` niesie terminy z `cpredStatEffectDeadlines` i schodzi tymi samymi przemiataniami (`expireSheetStatEffects` zwraca `doses` i `coatings`); po zapisie `expireOne` woła `settleExpiredChems` (`realtime/chems-expiry.ts`, rzut na uzależnienie, karty prywatne) — publiczny „Efekty wygasły” idzie tylko przy efekcie albo Stymie (`isPublicSweep`). Cechy z dawek i uzależnień liczy `cpredChemStatEffects` **wewnątrz** `cpredEffectiveStats` (ta sama podłoga i sufit, wiersze rozbicia), Umiejętności — `cpredChemSkillRows`. `chems` pisze wyłącznie silnik: `character:use-dose`, `character:coat-weapon`, `character:chems` (MG) i przemiatania; `character:update` → `FORBIDDEN` u wszystkich. Nowa substancja = wiersz `CPRED_DRUGS`, nie gałąź. Limity farmaceutyków („raz dziennie”) — `CPRED_PHARMA_LIMIT_MINUTES` + `chems.lastTaken`.
- **Runda to 3 s, minuta to 20 rund — `CPRED_ROUND_SECONDS = 3` (17.10, s. 168)** — do 17.10 stało 10 s (minuta = 6 rund), liczba, której podręcznik nie drukuje. Każdy efekt „na minutę” (gaz, EMP, nieprzytomność po Ustabilizowaniu) i każdy termin rundowy `statEffects` liczy się z tej stałej; testy podają rundy przez `cpredRoundsFor`, nie liczbą wpisaną z ręki.
- **Data startu kampanii to `time:set` z `minutes` i `start: true` (26.09, #3)** — jedyna droga poza `economy:settle`, która przestawia `settledMonth` (na miesiąc startu, także wstecz); karta czatu „Początek kampanii”, `days: 0`, bez `backwards`. Z `step` → `BAD_REQUEST`. W oknie zegara to pole „Data startu kampanii” przy „Ustaw”.
- **Stym to pole karty `woundSuspension`, nie wiersz `statEffects`** — terminy z `cpredStatEffectDeadlines`, nakłada `applyWoundSuspension` (z `character:use-dose`), zdejmuje `character:stat-effect` po `effectId`, wygasza `expireSheetStatEffects` obydwoma przemiataniami; `character:update` odmawia **u wszystkich**. Druga dawka nadpisuje termin.
- **Cecha „jak teraz" to `cpredEffectiveStats(sheet)`** (`stateffects.ts`), nigdy `data.stats[...]` — tamto jest liczbą **wydrukowaną**. Wyjątkiem są **pule** (maks. PW, SZ, sufit Człowieczeństwa) i tempo leczenia: te czytają bazową.
- **Efekt na Cesze w rozbiciu rzutu to własny wiersz** (`cpredStatEffectRows`), jak kara z pancerza — a gdy podłoga przycina sumę, wiersze zwijają się w jeden zbiorczy. Nie składaj ich u wołającego.
- **`statEffects` pisze wyłącznie `character:stat-effect`** — wypada z `character:update` (`FORBIDDEN`) **u wszystkich, także u MG**: nałożenie ma cenę (rzut 1k6 + dwa terminy), a łata nie ma czym zapłacić.
- **Efekt niesie DWA terminy, a światowy stawia się ZAWSZE** (`cpredStatEffectDeadlines`); wygasa **alternatywa**, nie koniunkcja. Bez terminu świata efekt przeżyłby koniec walki i wisiał do tej samej rundy następnej.
- **Liczba efektu pada RAZ, przy nałożeniu** — `value` + `rolled` (sam napis). `value` i `formula` naraz to `BAD_VALUE`, nie cichy wybór jednego.
- **Wygaszanie ma DWA przemiatania**: rundowe po **żetonach sceny** (`timed-effects.ts`, `minutes: null`), światowe po **kartach kampanii** (`stat-effects.ts` z `gametime.ts`).
- **Zegar świata zdejmuje efekty — jedyny wyjątek od „zegar podpowiada, nie rządzi"**, bo nie ma tu czego wybierać. Nowa rzecz wołana z `gametime.ts` musi przejść to samo pytanie.
- **Powrót do zdrowia liczy serwer** — `cpredRestDay` w `systems/cpred/recovery.ts` jest jedynym źródłem tempa; klient wysyła samo „minął dzień". Nowe źródło = wiersz w `cpredHealRate`. `recovery.stabilized` pisze **wyłącznie** udane Ustabilizowanie.
- **Czas świata to jedna liczba: minuty od epoki, liczone w UTC** (`Campaign.gameTime`, `shared/src/gametime.ts`) — nie `DateTime` i nie tekst. Cała arytmetyka przez `getUTC*`/`Date.UTC`; `new Date('2045-03-15T08:00')` to czas **lokalny** i przesunąłby granicę doby. `GAME_TIME_DEFAULT` i `@default` kolumny muszą być tą samą liczbą.
- **Skok zegara jedzie identyfikatorem, nie liczbą minut** — `time:set` bierze albo `step` z `GAME_TIME_STEPS`, albo `minutes`, nigdy oba. Nowy skok = wiersz w katalogu + gałąź w `applyGameTimeStep`. Ustawienie daty wprost to jedyne wejście z liczbą i jedyna droga cofnięcia.
- **Monit rozliczenia to różnica dwóch kluczy miesiąca**, nie licznik dni (`settleDue`) — stempluje go wyłącznie prawdziwe `economy:settle` przez `markMonthSettled` (i data startu, wpis wyżej), nigdy podgląd. `settledMonth === null` znaczy „nie pytaj", dlatego nowa kampania stempluje miesiąc startowy.
- **Zegar podpowiada, nie rządzi** — `realtime/gametime.ts` nie ma ani jednego wywołania ekonomii ani leczenia i nie wie, czym są PW. Listę rannych składa okno zegara u klienta, leczy `character:rest`.
- **`JournalEntry.worldDate` stempluje serwer przy powstaniu wpisu** i edycja jej nie rusza; stoi **obok** `sessionDate`, nie zamiast. Data świata w łacie klienta pozwoliłaby przedatować kronikę.
- **Polska liczba mnoga ma trzy formy** — `gameDaysLabel`/`gameDaysPassed` w rdzeniu (1 → „doba", końcówka 2–4 **poza 12–14** → „doby", reszta → „dób"). Ternary w komponencie daje „13 doby".
- **Zegar świata: gracz widzi dobę i porę dnia, MG godzinę** (`formatGameDayTime` / `formatGameClock`). To **nie filtr** — minuta jedzie do wszystkich; to szczerość etykiety, bo zegar rusza się tylko na kliknięcie MG. Karta czatu jest bez minut **dla wszystkich**.

---

**Runda trwa 3 sekundy (17.10).** „Czas bitewny mierzy się w Turach, a każda z nich to około
3 sekund … jedna Runda to także około 3 sekund" (s. 168). Etap 16h przyjął 10 s bez źródła i przez
dwa miesiące nieprzytomność po Ustabilizowaniu („Ten stan zawsze trwa minutę", s. 223) schodziła po
sześciu rundach zamiast dwudziestu. Opis etapu 16h dalej mówi o sześciu rundach — to historia.

**Stym jest polem karty z terminami efektu, a nie efektem na Cesze (12.09).**
`CpredCharacterData.woundSuspension` — jedno na kartę, `null` bez zastrzyku. Osobne pole, bo
`CpredStatEffect` wymaga Cechy, a Stym żadnej nie przesuwa; wspólne z efektem jest **wszystko, co
liczy czas**: terminy daje ta sama `cpredStatEffectDeadlines`, wygaszanie ta sama
`cpredStatEffectExpired` (parametr poszerzony do samych terminów), a zdejmuje go to samo
`expireSheetStatEffects`. Dzięki temu oba przemiatania — rundowe z `timed-effects.ts` i światowe
z `gametime.ts` — działają bez jednej nowej linii, a wiersz „Efekty wygasły" wymienia Stym z nazwy.
Guzik MG to ten sam `character:stat-effect` z `effectId`: handler szuka najpierw efektu, potem
zawieszenia. Druga dawka **nadpisuje** zapis (termin liczy się od nowego zastrzyku). **Edytor bólu
nie mieszka w tym polu** — działa z wiersza cyborgizacji po nazwie (`cpredWoundSuspensionSource`).

**Cecha „jak teraz" czyta się jedną funkcją: `cpredEffectiveStats(sheet)` (05.09, etap 39).**
Od tego etapu `data.stats[...]` **nie jest** liczbą, którą cokolwiek rozstrzyga — jest liczbą
**wydrukowaną na karcie**. To, czym pada kość, liczy `cpredEffectiveStats` w
`shared/src/systems/cpred/stateffects.ts`: bazowa Cecha, poprawka Człowieczeństwa z 23a, suma
efektów czasowych i przycięcie do podłogi i sufitu. Przez tę jedną funkcję idą Testy, atak, Unik,
Inicjatywa, RUCH, Rzut na Śmierć, Zwarcie, Koncentracja, Konfrontacja, obrażenia wręcz i podgląd
kubka u klienta. **Wyjątkiem, i jedynym, są PULE**: maksymalne PW, pula Szczęścia i sufit
Człowieczeństwa czytają Cechę bazową (powód w `decyzje-i-uproszczenia.md`) — jak i tempo
naturalnego leczenia, bo dobowy rachunek nie ma nic wspólnego z godzinnym efektem. Nowe miejsce,
które czyta Cechę, wybiera jedną z tych dwóch stron **świadomie**; jeśli modyfikator wejdzie do
rzutu, ale nie do wartości pochodnej (albo odwrotnie), karta i kości zaczną mówić dwie różne
rzeczy, a przy stole wyjdzie to po trzech sesjach.

**Efekt na Cesze w rozbiciu rzutu to WŁASNY WIERSZ, nie mniejsza liczba przy Cesze (05.09).**
`cpredStatEffectRows(sheet, statId)` zwraca po jednym wierszu na efekt („Lisz −3"), a wiersz
Cechy zostaje przy wartości z karty — dokładnie tak, jak od 15 działa kara z pancerza i z tego
samego powodu: modyfikator jest **czasowy i zdejmowalny**, a gracz, który czyta „REF 8 · Lisz −3",
wie, że za godzinę będzie rzucał inaczej. **Gdy podłoga Cechy przycina sumę, funkcja zwija
wiersze w jeden zbiorczy** z nazwami wszystkich źródeł i przyciętą liczbą — inaczej rozbicie
sumowałoby się do REF −2, czyli do czegoś, czym nikt nie rzuca. Nowe miejsce rysujące rozbicie
woła tę funkcję, nigdy nie składa wierszy samo.

**`CpredCharacterData.statEffects` pisze wyłącznie `character:stat-effect` (05.09).** Pole wypada
z `character:update` z kodem `FORBIDDEN` **u wszystkich, także u MG** — inaczej niż Reputacja,
która MG zostaje. Powód: nałożenie ma **cenę**, której łata karty nie ma czym zapłacić —
wylosować 1k6, zapisać wynik i policzyć oba terminy z bieżącej rundy i zegara świata. Lista
wpisana ręką byłaby listą efektów **bez terminu**, czyli takich, które nie zejdą nigdy. Ta sama
furtka, którą `eddies` zamknęło w 23b.

**Efekt czasowy niesie DWA terminy naraz, a zegar świata stawia się ZAWSZE (05.09).**
`cpredStatEffectDeadlines(clock, durationS)` daje `expiresAtRound` (tylko gdy trwa walka)
**i** `expiresAtMinute` (zawsze, bo od 37 każda kampania ma zegar). Wygasanie jest **alternatywą,
nie koniunkcją**: schodzi ten, który dogonił pierwszy. Termin świata jest obowiązkowy, bo tylko on
przeżywa koniec walki — efekt z samym terminem rundowym, nałożony w rundzie 8 walki, która się
skończyła, wisiałby do ósmej rundy **następnej** walki (ta pułapka siedzi w `CpredTimedEffect`
z 16h do dziś).

**Liczba efektu pada RAZ, przy nałożeniu (05.09).** „1k6" z opisu Nerwosolu jest instrukcją dla
chwili nałożenia, a nie formułą efektu: serwer rzuca, zapisuje wynik na wierszu (`value`) i notację
obok (`rolled`, sam napis, do podpowiedzi). Efekt trzymający formułę przeliczałby się przy każdym
odczycie i karta zmieniałaby się sama, ilekroć ktoś na nią spojrzy — ta sama umowa, którą wiersz
broni ma wobec kompendium. Żądanie z `value` **i** `formula` naraz jest odmową (`BAD_VALUE`), a nie
cichym wyborem jednego z nich.

**Wygaszanie efektów ma DWA przemiatania i chodzą po dwóch różnych listach (05.09).** Rundowe
(`sweepTimedEffects` w `realtime/timed-effects.ts`) chodzi po **żetonach sceny**, bo naklejka jest
własnością żetonu, i woła `expireStatEffectsOfCharacter` z `{ round, minutes: null }` — minuta
świata nie rusza się na granicy tury i podanie jej tam zdjęłoby „na godzinę" po sześciu
sekundach. Światowe (`sweepStatEffects` w `realtime/stat-effects.ts`, wołane z `gametime.ts`)
chodzi po **kartach kampanii**, bo efekt jest wierszem karty i postać, która przespała noc poza
sceną, ma prawo obudzić się bez Nerwosolu. Nowy efekt czasowy dopisuje się do obu, albo świadomie
do jednego.

**Zegar świata zdejmuje efekty czasowe — i to jedyny wyjątek od „zegar podpowiada, nie rządzi"
(05.09).** `realtime/gametime.ts` nadal nie woła ekonomii ani leczenia i nadal nie wie, czym są
PW; woła jedną funkcję z `stat-effects.ts`. Wyjątek broni się tym, że **nie ma tu czego
wybierać**: „na godzinę" jest terminem zapisanym przy nałożeniu, tak samo jak „do rundy 9"
z 16h, które granica tury zdejmuje sama od dawna. Czynsz i odpoczynek MG **wybiera** (ile, komu,
czy w ogóle) — i te zostają za guzikiem. Nowa rzecz wołana z `gametime.ts` musi przejść ten sam
test: czy MG ma tu jakikolwiek wybór.

**Powrót do zdrowia liczy serwer, a karta deklaruje tylko „minął dzień" (03.09).** `cpredRestDay`
w `shared/systems/cpred/recovery.ts` jest jedynym miejscem, które wie, ile PW wraca; klient wysyła
`character:rest` z samym `strained` i dostaje kartę czatu z **rozbiciem** (`rate.sources`), bo
liczba bez powodu nie da się sprawdzić przy stole. Nowe źródło tempa (chrom, środek, warunki)
dokłada wiersz w `cpredHealRate`, nie mnożnik w wywołaniu. Warunek „po udanej stabilizacji"
mieszka w `CpredCharacterData.recovery.stabilized` i **pisze go wyłącznie udane Ustabilizowanie**
(`applyStabilization`) — na każdym progu ran, nie tylko przy zerze.

**Czas świata to jedna liczba: minuty od epoki uniksowej, liczone w UTC (05.09, etap 37).**
`Campaign.gameTime` jest `Int`-em, a nie `DateTime`, i cała arytmetyka w `shared/src/gametime.ts`
idzie przez `getUTC*` / `Date.UTC`. Dwa powody, oba kosztowałyby cichy błąd. Po pierwsze strefa
czasowa maszyny nie ma nic wspólnego z porą dnia w Night City — gdyby gdziekolwiek wszedł czas
lokalny, granica doby przesunęłaby się o kilka godzin między dev-em na Windows a VPS-em, a wraz
z nią „minęła doba" i klucz miesiąca. Po drugie po tekście nie da się dodać dziesięciu minut ani
porównać dwóch chwil. `new Date('2045-03-15T08:00')` (bez `Z`) przeglądarka czyta jako czas
**lokalny** — dlatego `gameTimeFromInput` składa datę ręcznie z `Date.UTC`, a nie parsowaniem.
Liczba `GAME_TIME_DEFAULT` w `shared` i `@default` kolumny **muszą być tą samą liczbą**.

**Skok zegara jedzie identyfikatorem, nie liczbą minut (05.09, etap 37).** `time:set` przyjmuje
albo `step` z katalogu `GAME_TIME_STEPS`, albo `minutes` — nigdy obu naraz. „+1 h" jest
**intencją**, a arytmetykę robi serwer (`applyGameTimeStep`), tak samo jak rzut kośćmi. Jedynym
wejściem niosącym liczbę jest ustawienie daty wprost, i to jedyna droga, którą da się zegar
cofnąć. Nowy skok = wiersz w `GAME_TIME_STEPS` (z `label`, `title` i `past` na kartę czatu)
plus gałąź w `applyGameTimeStep`; kompilator pilnuje kompletu, bo `switch` jest wyczerpujący.

**Monit rozliczenia miesiąca to różnica dwóch kluczy, nie licznik dni (05.09, etap 37).**
`settleDue` porównuje `gameMonthKey(minutes)` z `Campaign.settledMonth`, więc pierwszy dzień
miesiąca przekroczony jednym skokiem o kwartał i dwoma po dziesięć minut daje **dokładnie jeden**
monit. Stempluje wyłącznie **prawdziwe** `economy:settle` (`markMonthSettled`), nigdy podgląd.
Kampania z `settledMonth === null` monitu nie dostaje — świeży stół nie zaczyna od zaległego
czynszu — dlatego tworzenie kampanii stempluje miesiąc startowy, a kampanie sprzed etapu 37
dostały go migracją danych.

**Zegar podpowiada, nie rządzi (05.09, etap 37).** W `realtime/gametime.ts` **nie ma** ani
jednego wywołania `economy:settle`, ani jednego leczenia i żadnego tykania w tle. Serwerowy
moduł zegara nie wie, czym są PW ani eurodolce, i to jest jego reguła architektoniczna: listę
„komu doba odpoczynku coś da" składa okno zegara u klienta z kart, które i tak ma, a leczy
`character:rest`. Serwer, który sam sobie przesuwa zegar, obudziłby się po nocy z rozliczonym
miesiącem, którego nikt nie rozegrał.

**Data świata przy wpisie dziennika stempluje się przy powstaniu i nie wędruje (05.09, etap 37).**
`JournalEntry.worldDate` wypełnia **serwer** z zegara kampanii przy `create`, nigdy klient
w łacie: gdyby przychodziła w żądaniu, kronikę dałoby się przedatować. Edycja wpisu jej nie rusza
— poprawka literówki w streszczeniu sprzed miesiąca nie ma prawa przenieść tej sesji
w kalendarzu Night City. Stoi **obok** `sessionDate`, nie zamiast: jedna mówi, kiedy drużyna
grała, druga — kiedy to się działo.

**Polska liczba mnoga ma trzy formy i mieszka w rdzeniu (05.09, etap 37).** `gameDaysLabel`
i `gameDaysPassed` w `shared/src/gametime.ts`: 1 → „doba", końcówka 2–4 **poza 12–14** → „doby",
reszta → „dób". Warunek na nastolatki jest całą treścią tej funkcji — bez niego wychodzi
„13 doby". Każdy następny rzeczownik liczony w UI (godziny, tygodnie, naboje) dostaje własną
funkcję tam samo, nie ternary w komponencie.

**Zegar świata pokazuje graczowi dobę i porę dnia, MG godzinę (05.09, etap 37).**
`formatGameDayTime` kontra `formatGameClock` — rozstrzygnięcie MG, i **nie jest to filtr
ani tajemnica**: minuta jedzie w `state:sync` do wszystkich, bo z godziny nikt nic nie ugra,
a trzymanie jej w ładunku znaczy, że zmiana zdania kosztuje jedną funkcję zamiast zmiany
protokołu i migracji. Powód jest inny: zegar rusza się **wyłącznie na kliknięcie MG**, a rundy
walki nie dotykają go wcale (czterdzieści rund to dwie minuty świata, których nikt nie wklepie),
więc godzina pokazana graczowi obiecuje dokładność, której nie da się dotrzymać. Etykieta
grubsza niż dryf czyta się jak działający zegar. Kartę czatu — cezurę („minęła noc") — traktuje
się tak samo i **dla wszystkich**, bo zostaje w dzienniku sesji na zawsze. Pora dnia zostaje,
bo nie jest ozdobą: nocą ulica należy do kogo innego, a ciemność jest mechaniką od 18b.

## siec — Sieć (netrunning)

- **Przejęte urządzenie widzi w ciemności tyle co wrogie: 20 m w stożku 90° wzdłuż grotu (13.12, etap 86, decyzja MG)** — `borrowedDarkSightSources` (`vision.ts`) przez `nightSourceOf`; oświetlone miejsca widać jak dotąd (kamera stożkiem na cały zasięg, dron i wieżyczka dookoła). `BorrowedSight.night` jest `false`, gdy MG wybrał na karcie urządzenia zwykłe widzenie. Grot drona ustawia marsz, wieżyczki — strzał; obrotu wieżyczki z belki nie ma (`POMYSLY.md`). Test, który liczył na wzrok drona dookoła w ciemności, musi go obrócić (`net-drone.test.ts`).
- **Każda Akcja Sieciowa w runie płaci przez `spendNetAction` (`realtime/netcombat.ts`), także zdolność i odłączenie (12.12, zaległość)** — tylko ta droga liczy dług po Mózgoklepie (`netActionDebt`) i spłaca go przy otwarciu paczki; `netActionsForRun` bez czwartego argumentu pokazuje pełną liczbę i nadaje się wyłącznie do rangi. Do 12.12 `netrun:ability` i `netrun:leave` wołały `requireTurnSpend` same, więc kradzież Akcji nie ruszała zdolności, a okno gracza mówiło co innego niż serwer. Rekord Maskowania niesie `CpredNetCloak.maxTries` — limit Tury, w której zaczęto próby (`netCloakLimit`); bez pola (rekord sprzed 12.12) obowiązuje liczba bieżąca. Test: `net-encounter.test.ts`, `netrun.test.ts`.
- **Obrót przejętej kamery: przytrzymane „W lewo” / „W prawo”, kroki `turnBy` + `quiet`, dalsze obroty aktywacji za darmo; przejęte figury nad zasłoną (10.12, zlecenia MG)** — `netDeviceVerbSlots` (`shared/systems/cpred/netdevices.ts`) zamienia czynność `turn` na dwa przyciski z `turnDirection` (∓1; `data-device-verb="turn-left"` / `"turn-right"` w `CombatHud`); klik w mapę („Obróć” z 70b, `useDeviceAimStore`, `turnDeviceAt`, `lookAt`) zniknął. **Klient** (`net-operated.ts`): `startDeviceTurn` / `stopDeviceTurn` z `DeviceVerbTile` (wskaźnik przechwytywany, Enter/spacja trzymane, odmontowanie kafla puszcza) — obrót `NET_CAMERA_TURN_RATE_DEG_S` (30°/s), grot co klatkę przez `useDeviceTurnPreview` → `MapRenderer.holdTokenFacing` (wygrywa z `token.facing` z serwera do końca obrotu), co `TURN_SEND_MS` (200 ms) krok `turnBy` z `quiet: true`, po puszczeniu krok końcowy bez `quiet` (krótki klik = min. 5°); kroki idą po kolei, jeden obrót naraz. **Serwer:** `netrun:device` z `turnBy` → `netCameraFacingAfterTurn(current, facing, turnBy)` (przycięte do ±180°); krok `quiet` obraca i przelicza widok, ale nie pisze czatu (`emitRuns` tylko przy zmianie księgi). **Księga:** kamera z figurą płaci `netDeviceUse({ use: 'turn' })` — pierwszy krok zużywa czynność aktywacji i znaczy `CpredNetDeviceTurn.turning`, kolejne kroki przechodzą bez kosztu (`NetOperatedFigure.turning` → przyciski obrotu `free` mimo stanu `spent`, „Wyłącz” po obrocie odmawia). Tura netrunnera gasi przyciski przez `operatedRunnerRefusal`. **Warstwa:** `MapBoard.operatedLayer` nad `visionLayer` — figura z `operatedTokens` (nie u MG) przenosi się tam w `setTokens`, bo kamera stoi w wierzchołku własnego stożka i pół figury leżało pod czernią; nic nie wycieka, dane figury gracz już ma. E2E: `t70c-dron-oczy` krok 4b.
- **Podłączenie wymaga działających Złączy interfejsu (05.12, etap 79h1, G16)** — `requireNetrunner` (`realtime/netrun.ts`, `netrun:start` i `netrun:scan`) po Interfejsie i deku woła `cpredJackInProblem` (`shared/netrun.ts`): brak Złączy — `NET_NO_PLUGS`, Złącza / Sprzęg / wbudowany Cyberdek pod EMP — `NET_CHROME_EMP` (teksty w `NET_RUN_PROBLEM_MESSAGES`). Trwającego runu bramka nie rusza. Postać testowa netrunnera (serwer i E2E) musi mieć wiersz „Złącza interfejsu” — Iskra z `po-T6` ma go z T3a.
- **Wykrycie w Sieci zakłada starcie — `realtime/net-encounter.ts` (14.11, zlecenie MG)** — jedna droga `bringNetIntoFight(deps, { campaignId, scene, runnerTokenId, foes, traces?, queue?, paused })`: bez walki i bez hamulca, na aktywnej scenie trwającej sesji (`encounterCanStart` z `foe-sighting.ts`) → `foundEncounter(scene, [netrunner], sighting)` z `CombatSightingView.net = { foes: nazwy, traces }` (`spotterIds` = figura netrunnera, `foeIds` puste) i `haltPartyMarches`; walka w rundzie 0 → netrunner dołącza, `sighting.net` się scala, drużyna staje; potem `pushNetFoeIntoQueue` (przeniesione tu z `netcombat.ts`) dla każdego wroga i zwrot `combatantId` po id Programu — wołający zapisuje go w stanie runu. Z hamulcem (`netDefensePausedOf(architecture.runtime)`) zachowanie sprzed 14.11: tylko kolejka trwającej walki. Wołają: `iceDetects` (`queue: false`, gdy darmowy atak wyrzucił z Sieci — nazwa idzie na pasek), `demonDetects`, a Maskowanie przez `raiseTracesAlarm(deps, { campaignId, runId, floorIds })` (sam sprawdza hamulec, dokłada tylko **ścigających** na tych piętrach): `cloakFloor` przy `outcome === 'failed'` oraz `netrun:move` i udany Ślizg przez `netLeaveFloors` (`netrun-io.ts`: `netLeaveCloaks` + `netRememberVisited` + `netNewlyFailedCloaks` ze `shared`, zwraca piętra, których porażka właśnie zapadła). „Rozpocznij walkę” (`stepTurn` w rundzie 0, po `rollNpcInitiative`) woła `liftNetFoesToTop` — wiersze bez figury z `netIceId` nad najwyższą inicjatywę. `netrun:move` gracza w rundzie 0 z `sighting` → `COMBAT_PENDING` (`refuseMoveBeforeSightedFight`), klient `netErrorText`. Pasek MG: `useSightingNotice` → `netSightingText` („Wykrycie w Sieci”). Nowe miejsce, w którym Sieć „wie o intruzie”, woła `bringNetIntoFight` (albo `raiseTracesAlarm`), nie `pushNetFoeIntoQueue`. Testy: `net-encounter.test.ts`, E2E `47-siec/t70g`.
- **Czerwone ślady — `NetFloorView.traces` / `NetTrailStep.traces` i `CpredNetMemory.visited` (14.11, zlecenie MG)** — `netRunView` liczy znacznik w `marksOf` (plan MG, karta piętra, ślad) **tylko przy `options.gm`** — w ładunku gracza pola nie ma (MG 14.11), E2E `T70a` krok 8 pilnuje tego podsłuchem: piętro z `options.visited` ∪ `state.entered`, nie zamaskowane — opuszczone daje `unmasked` (bez rekordu) albo `failed`, pod stopami tylko `failed` (`netCloakStatusOf`). Odwiedzone piętra zapisuje `netRememberVisited(runtime, kto, state.entered)` w `leaveCloaks` (`netrun:move`) i przy udanym Ślizgu (`netcombat.ts`), a `netRememberRun` je zachowuje; ładunek bierze `netVisitedOf`. `netRestoreRun` **nie** składa `visited` do `entered` — ślad gracza ma zostać tym, co było. Nowe miejsce zmiany pozycji runu: `netLeaveCloaks` **i** `netRememberVisited`. Klient: `TRACES_LABELS` / `TRACES_TITLES` (`net-glyphs.ts`), klasy `net-run-floor--traces`, `net-run-floor-flag--traces`, `net-trail-step--traces`, barwa `--net-traces`.
- **„Zapomnij” sceny czyści też Sieć — `net:forget-scene` i `netForgetScene` (14.11, zlecenie MG)** — przycisk w Edycja sceny → Widoczność wysyła dwa zdarzenia: `explore:forget` (rdzeń, tylko w trybie „Pole widzenia”, bo tylko tam okno pokazuje pamięć mapy) i `net:forget-scene` (CP RED, w `netrun.ts`) — rdzeń `exploration.ts` nie importuje Sieci. `netForgetScene(runtime, sceneId)` zdejmuje z `runtime` **każdej** Architektury kampanii wpisy z kluczem sceny: `memories`, `spentTries`, `cloaks`; Wirusy i stany urządzeń zostają (to zmiany w samej Architekturze). Ack `NetForgetSceneResult` = `{ forgotten, liveRuns }`; trwający run na scenie nie jest cofany (jego `data` dalej trzyma odkryte piętra, a `rememberRun` przy następnym sukcesie zapisze je z powrotem), klient mówi o tym w komunikacie „Zapomniano”. Poza „Polem widzenia” przycisk stoi w sekcji „Pamięć Sieci”. Nowy wpis runtime z kluczem sceny dopisz do `netForgetScene`.
- **Rzut Sieci czeka na kubek — `loadNetRoll` / `loadScanRoll` (`net-cup.ts`) i ładunek `rollStore.direct` (14.11, zlecenie MG; nazwy od 16.12)** — klik zdolności, ataku (Paf, Agresor), Ślizgu i Skanera nie wysyła zdarzenia: ładuje `PendingDirect` z domknięciem `fire(gest, Szczęście)`, kubek świeci (`dice-cup--sheet`, dzwonek `direct:<key>`), a rzut woła `fire` z `luckForThrow`. Bez kubka idą tylko kroki pisania Wirusa, które nie są ostatnie (`view.virus`). Serwer: `luckSpent` w `NetRunAbilityPayload` / `NetRunAttackPayload` / `NetRunSlidePayload` / `NetScanPayload`; `requireLuck` **przed** Akcją Sieciową, `spendCharacterLuck` tuż przed kośćmi, wiersz `luckRows` (`kind: 'luck'`) w `performInterfaceRoll` i `rollExchange({ luck })` (`roll-luck.ts`). Nowy rzut netrunnera ma iść tą samą drogą. Rzuty obrony Sieci (LOD, Demon, automat 70e) zostają bez kubka.
- **Maskowanie piętro po piętrze — `CpredNetRuntime.cloaks` i `cloakFloor` (14.11, decyzje MG)** — rekord `CpredNetCloak` (postać + scena + piętro: `attempts`, `round` Tury, `outcome` `masked`/`failed`, `total`) w runtime Architektury, obok `spentTries`; `cloak` **wypadło z `NET_TRY_LIMITS`**. Stan czyta się leniwie: `netCloakStatusOf(rekord, runda teraz, Akcje Sieciowe)` — rekord „w toku” ze starą rundą albo z wyczerpanymi próbami **jest** porażką, nikt go nie zamiata. `netrun:ability` odmawia `NET_CLOAK_DONE` / `NET_CLOAK_FAILED` przed `requireTurnSpend`, potem gałąź `cloak` idzie do `cloakFloor` (nie do `applyAbility`): `netCloakWatcher(piętro, state.ice, state.demons)` wybiera najczujniejszy żywy Program (LOD — PER, Demon — Interfejs); jest — `rollExchange(netCloakPlan(…))`, nie ma — `performInterfaceRoll` z łatwym PT (`netDifficultyDv('basic')` albo `NET_CLOAK_EASY_DV`). Zapis `netRecordCloak` przez `updateRuntime`, karta `postExchange` (MG + netrunner). **Każdy ruch windy woła `netLeaveCloaks`** (`netrun:move` przez `leaveCloaks`, udany Ślizg w `netcombat.ts`) — nowe miejsce zmiany pozycji runu musi zrobić to samo. Widok: `netRunView({ cloaks: netCloaksOf(…) })` daje piętrom `cloak` / `cloakTotal` / `cloakTriesLeft` (karta gracza, plan MG) i dokłada `cloak` do `spentAbilities` na zamkniętym piętrze. `netClearTries` („Oddaj próby”) zdejmuje nieudane i rozpoczęte, zamaskowane zostawia. Stare `maskDv` / `maskedBy` tylko się czyta.
- **Nazwy Programów za wyjściem — `NetExitView.programs` przez `programNameOf` (14.11, decyzja MG)** — `netRunView` dokleja nazwy do wyjścia tylko, gdy jest znane (`scouted` / `entered`, u MG zawsze); nazwy podaje serwer (`runPayloadFor` w `netrun-io.ts` czyta `campaignEntry` dla pięter bezpośrednio pod stopami), bo czysta funkcja nie czyta kompendium. `id` katalogu i statystyki nie wychodzą. Klient: `NetExits` (napis „— Piekielny Ogar” i dymek „Czeka tam: …”).
- **Barwy śladu Sieci: cyjan tylko dla „tu jesteś”, zieleń dla przejętego węzła (14.11, zlecenie MG)** — `--net-here` (cyjan) nosi wyłącznie piętro pod stopami (`.net-trail-step--here`: większe, ramka 2 px, puls `net-trail-here-pulse`, wyłączony przy `prefers-reduced-motion`), a przejęty węzeł — w śladzie (`.net-trail-step--held`) i chip „przejęty · PT” (`net-run-floor-flag--held` na karcie piętra i w szybie MG) — `--net-held` / `--net-held-bg` (zieleń z `theme.css`). `--net-rezzed` zostaje dla wgranych Programów. Nowy stan piętra w śladzie nie bierze cyjanu; gdy piętro pod stopami jest też przejęte, wygrywa „tu jesteś”, a przejęcie mówi chip karty.
- **Kadr urządzenia obok okna Sieci poszerza granicę kamery — `clearOfRunWindow` i `MapRenderer.setSideInsets` (14.11, zaległość 70f pkt 1)** — `clearOfRunWindow(map, panel)` (`map-frame.ts`, czysta) zwraca przesunięcie punktu na środek wolnego pasa **i** zapas `{ left, right }` (zasłonięta szerokość + pół wolnego pasa) po stronie okna; `framePoint(x, y, offset, insets)` przykłada go przed przejazdem, `applyCameraBounds` dokłada `sideInsetPx / scale` do `clamp.left` / `clamp.right` (bez ruszania `worldWidth`, inaczej niż `frameInsetPx` kreatora pościgu). Zamknięcie okna Sieci (`NetRunWindow`, `run` → brak) woła `releaseRunWindowInsets()`. Nowe okno, które ma odsłaniać kadr przy brzegu sceny, idzie tą samą parą, nie własnym `clamp`.
- **Czerwone pole belki przejętego urządzenia to tylko odmowa tury — `operatedRailRefusal` (14.11, zaległość 70f pkt 2)** — `hudContextFor` daje urządzeniu `refusal` przepuszczone przez `operatedRailRefusal` (`net-operated.ts`): „czynność wykonana” (`NET_DEVICE_SPENT`) i „węzeł użyty” (`NET_NODE_USED`) to stan aktywacji, który mówi wiersz „przez: …” (`DEVICE_STATE_TEXT`), a nie `.hud-refusal`. Kafle i przyciski urządzenia gasną dalej pełną odmową (`operatedTurnRefusal`, `operatedVerbSlots`, `operatedWalkRefusal`). Nowy stan aktywacji, który nie jest błędem, dopisz do tego filtra. Pozycja łupu z figury-urządzenia niesie `ExchangeCounterpartView.device` (`netDevicesOfToken` w `exchange:counterparts`) — okno nie mówi wtedy o ciele.
- **Stan urządzenia z menu MG — `net:device:switch` (`realtime/netdevices.ts`), a „Wyłączony” da się przeszukać (14.11, etap 70f)** — „⏻ Włącz / Wyłącz w Sieci” w menu MG figury z ikoną urządzenia (`NetDeviceSwitchItem` w `GuardAreaPanel.tsx`, pod „🛡 Obszar straży…”) pisze `on` urządzenia we **wszystkich** Architekturach kampanii, które wskazują żeton (`netDevicesOfToken` w `net-control.ts`), bez runu i bez Akcji Sieciowej; naklejki i wyciszenie robi jak zawsze `emitRuns` (odcisk stanów). Figura spoza Sieci dostaje `NET_DEVICE_NOT_WIRED`. To jedyna droga MG do budzenia uśpionego drona — od 70c wyłączona figura milczy (tura, straż, oczy), a `netrun:device` wymaga runu i trzymanego węzła. `scene:from-template` z Architekturą woła `refreshNetCameraSight`, więc uśpione urządzenia wzorca mają naklejkę od założenia sceny, a nie od pierwszego podłączenia. Stan `net-off` ma w `statuses.json` `searchable` — wyłączone urządzenie przeszukuje się łupem z ciała (drzazga Sowy bez ręcznego „Unieruchomiony”, pomysł z 31.10). Nowe miejsce, które zmienia `runtime.devices` poza runem, kończy się `emitRuns`, a nie własnym nakładaniem naklejek.
- **Automat obrony Sieci: `netDefenseAutoStep` mówi co, `realtime/net-defense.ts` robi, hamulec MG to `CpredNetRuntime.defensePaused` (13.11, etap 70e)** — czysta funkcja w `shared/systems/cpred/netdemons.ts`: `NetDefenseCue` (`entered` — piętra, na których netrunner stanął; `controlled` — przejęty węzeł; `turn` — wskaźnik na wierszu LOD-u albo Demona) → lista `NetDefenseMove` (`detect-ice`, `wake-demon`, `ice-turn`, `demon-turn`, `pass`), pusta przy `paused`. **Serwer:** `answerNetDefense` (`netrun:start` z piętrem wejścia, `netrun:move` z piętrami trasy, `netrun:slide` po udanym Ślizgu, `netrun:ability` po udanej Kontroli — każdy ruch na świeżo czytanym runie, run może zniknąć po darmowym ataku) i `playNetFoeTurn` (woła `passForfeitedTurns` dla wiersza bez figury z `netRunId` / `netIceId`; `wait` zostawia wskaźnik dla MG, `played` / `passed` → `handNetSeatOn`: `stepTurn`, a gdy run i jego wiersze zniknęły w trakcie Tury — `pointerPastGone`, następne istniejące miejsce w starej kolejności). Wykonuje się **tymi samymi funkcjami co przyciski MG** — `iceDetects`, `iceTakesTurn` (`netcombat.ts`), `demonDetects`, `demonTakesTurn` (`netdemons.ts`); odmowy zostają w zdarzeniach, run bez sprawdzania ręki daje `loadRun`, ręka to `systemHand` (#39). **Kolejność na drucie:** przed ruchem obrony `flushPresentation` (`presentation.ts`) wysyła odłożone widoki, a `playNetFoeTurn` najpierw rozsyła kolejkę ze wskaźnikiem na LOD-zie — „pauza na kości” to kolejka prezentacji klienta, nie zegar serwera. **Hamulec:** `netrun:defense:pause` (MG, `{ runId, paused }`, `updateRuntime` Architektury runu), `defensePausedOf`, `NetRunView.defensePaused` tylko w kroju MG; zdjęcie niczego nie nadrabia. Nowe zdarzenie runu, na które obrona ma odpowiadać, to nowy `NetDefenseCue` + gałąź w `netDefenseAutoStep` + jedno wywołanie `answerNetDefense`, nie osobny automat. **Klient:** `NetDefenseBrake` w belce stanu `NetRunWindow.tsx` (checkbox „Wstrzymaj obronę”, tylko gdy `defensePaused` przyszło), `setNetDefensePaused` w `socket/netrun.ts`; E2E `defenseBrake(actor)` z `fixtures/siec.ts`. Testy serwera przycisków MG zaciągają hamulec zaraz po `netrun:start` (`netcombat.test.ts`, `netdemons.test.ts`), automat ma `net-defense.test.ts`.
- **Sieć ze sceny wg rodzaju, strefy i drzwi jako urządzenia, obszar straży od figury, okienko strefy (13.11, etap 70d)** — **Składanie:** `netSceneArchitecture` / `netAdoptSceneDevices` (`shared/systems/cpred/netscene.ts`) biorą `NetSceneParts` (`figures`, `zones`, `doors`) i grupę z `netSceneGroupOf` (ikona przed rodzajem: czujnik — „Monitoring”, terminal — „Instalacje”); węzeł grupy ma id `scene-<grupa>-<n>` i etykietę z `NET_SCENE_GROUP_LABELS` („Monitoring 2” przy nadmiarze), a `netSceneNodeGroup` rozpoznaje go po id i etykiecie — węzeł MG i stary „Węzeł kontrolny” grupy nie mają i biorą wszystko. Id urządzeń: `scene-<tokenId>`, `zone-<zoneId>` (`netSceneZoneDeviceId`), `wall-<wallId>` (`netSceneWallDeviceId`); `placed` z dopinania mówi, gdzie co trafiło. **Serwer** (`realtime/net-scene.ts`): strefy (`DefenseZone.netExcluded` = „Poza Siecią”) i drzwi (`Wall.netControlled`, tylko otwory) dochodzą **wyłącznie do Architektury złożonej ze sceny** (`netIsSceneArchitecture` — trzon zaczyna `NET_SCENE_ENTRY_FLOOR_ID`); strefa jest wolna, gdy jej wiązanie #33 nie wskazuje istniejącego urządzenia (`netHasDevice`), a `bindZones` zapisuje jej `architectureId` / `floorId` / `deviceId` — dalej działa `zoneDisarmedByNetrunner`. `adoptSceneDeviceLive(deps, campaignId, sceneId, glyph?)` bez `glyph` woła strefa (`zone:create` systemu środowiskowego, odhaczenie „Poza Siecią”) i drzwi (`wall:update` z `netControlled`); `releaseSceneDevice(deps, campaignId, deviceId, zoneId?)` zdejmuje urządzenie ze wszystkich Architektur kampanii (węzeł zostaje — pozycje runów) przy odhaczeniu, „Poza Siecią”, `zone:delete` / `zone:clear` i `wall:delete`. Nowe źródło urządzeń sceny to pole `NetSceneParts` + gałąź w `netScenePartDevices`, nie osobna funkcja składania. **Widok:** `deviceViewsOf` dokłada `NetDeviceView.zoneId` z `zoneDevicesOf` (strefy związane z urządzeniami tej Architektury) — tylko trzymane węzły, jak cała lista. **Obszar straży:** `zone:create` z `tokenId` (figura na tej scenie, `TOKEN_NOT_FOUND`) zeruje PW strefy i daje figurze bez paska PW wpisu (`giveFigureEntryHp`); `zone:figure` („Postaw figurę urządzenia”, `ZONE_HAS_FIGURE`, `ZONE_NO_FIGURE_KIND`) stawia figurę z `netDefenseFigureGlyph` na środku strefy z PW strefy. **Klient:** `GuardAreaPanel.tsx` (menu MG figury z `hasGuardArea` — ikona wieżyczki albo drona) uzbraja `mapToolStore.zoneGuard` (narzędzie stref na jeden prostokąt, `onZoneRect` w `MapArea` wysyła `tokenId`); pasek narzędzia stref podaje `ZoneSystemPicker` same wpisy `environment`. Okienko strefy: `MapRenderer.onWalkZoneAsk` (klik — przed odmową marszu, trasa — po planie; „Wejdź mimo to” = `walkToWaived`) → `MapArea` liczy `zonesOnWalk` (`client/src/zone-ask.ts`, własna figura gracza, nie przejęta) i otwiera `useZoneAskStore` → `ZoneAskMenu.tsx` („Rozbrój” z `zonesWithinReach`, „Wyłącz / Włącz” z `zoneNetSwitch` — urządzenie z `zoneId` w `heldNodes` runów gracza → `operateNetDevice`). E2E: `getByRole('dialog', { name: 'Strefa na drodze' })`, `drawGuardArea` (`fixtures/brama.ts`), `[data-device-id="wall-<id>"]` na pasku.
- **Marsz przejętego drona, oczy urządzeń, figury wyciszone i pasek „Oczy i urządzenia” (13.11, etap 70c)** — **Marsz:** `token:walk` i `performTokenMove` (`tokens.ts`) pytają `operatedMoveFor` (`netdevices.ts`) dla figury, której gracz nie jest właścicielem: przejęta, która nie jeździ → `NET_DEVICE_STATIONARY`, dron bez RUCH-u → `NET_DEVICE_NO_MOVE`, inaczej obiekt `OperatedMove` idzie jako `intent.operated` do `validateTokenMove` (`movement.ts`): mgła, ściany i figury jak u każdego, a metry zamiast Tury figury liczy `netDeviceUse` z `use: 'move'` — na sucho `check` (z `spendTurnForCombatant(…, { dryRun })` netrunnera przy aktywacji), przy lądowaniu `bill` (`billOperatedUse` ze `spendM`). Ukryta przejęta figura nie odmawia operatorowi `TOKEN_NOT_FOUND`. Marsz drona nie woła `runZonesAfterMove`, `runHiddenFiguresAfterMove` ani `hiddenNoticeDue`. RUCH: `netDeviceMoveMetres` (wpis systemu obronnego → `readSheetMoveBudget` karty), a `operatedUse` podaje `moveM` **każdej** aktywacji urządzenia, które jeździ — także strzałem. Klatki: `operatorIdsOf` (`net-control.ts`) dokłada operatora do odbiorców w `emitDynamicMove`, gałęzi ukrytej (z `emitDragVision`) i mgły w `emitTokenMoveFrame`. **Oczy:** `loadNetDeviceSights` (`net-cameras.ts`) — każdy rodzaj z `NET_DEVICE_FIGURE_PROFILES[kind].sight` (kamera stożek, wieżyczka i dron koło); `BorrowedSight.moves` niesie dron do `ViewerSight.borrowedEyes`, a `visibleWalkBlockersFor` dokłada bariery widziane okiem, które jeździ. Nowy rodzaj oczu to wpis `sight` w tabeli, nie gałąź. **Wyciszone:** `netSilencedTokenIds` / `netSilencedOnScene` (`net-control.ts`: przejęte + wyłączone z `loadNetSwitchedOffTokenIds`) — jedno pytanie dla `passForfeitedTurns` („wyłączona w Sieci”), stref (`runZonesAfterMove`, `runZonesAtTurnEnd`), `watchersOnScene` (skradanie) i `eligibleFoes` (walka z 56). **Naklejka `net-off`** („Wyłączony”, `statuses.json` z `dims: true` → `StatusDefinition.dims` → `TokenNodeCtx.dimmedStatuses` szarzy figurę bez wiedzy rdzenia o Sieci) nakłada i zdejmuje `syncSeizedFigures` razem z `net-seized`; odcisk `netGrantSignature(grants, switchedOff)`. **Księga** `nodeUse` / `deviceTurns` zeruje się w `combat:start` i `combat:end` (`resetNetLedgersOnScene`). **Klient:** `netOperatedMoveLeft` i `netDeviceMoveSlot` (`shared`), `operatedWalkRefusal`, `operatedMoveMetresLeft`, `operatedMoveSlot` (`net-operated.ts`) → `walkRefusalFor` i `moveAllowanceOf` (`map-area/useWalkGround.ts` i `useMoveAllowance.ts`, zasięg z zaznaczonej figury) oraz kafel „Ruch” (`DeviceMoveTile`, `HudDevice.move`). Pasek `components/netrun/NetEyesStrip.tsx` (`heldNodes` — piętro pod stopami i ślad z `devices`) zastąpił `NetNodeDevices` i sekcję „Przejęte węzły”: oko = urządzenie z figurą na tej mapie w `operated` (klik `takeFigure` + `showNetDevice`, „◂ ▸”, „⌂” = `showNetRunner`), przełączniki tylko dla tego, czego belka nie ma (drzwi, instalacje, kamera bez figury, „Włącz”). E2E: `.net-eye`, `[data-eye]`, `[data-eye-state]`, `getByTestId('net-eyes')`.
- **Przejęta figura urządzenia: prawo pyta `operatorOf`, czynność księguje `netDeviceUse`, widok jedzie w `NetRunPayload.operated` (12.11, etap 70b)** — `realtime/net-control.ts` (`loadNetDeviceGrants`: węzeł w `controlled`, urządzenie z `tokenId`, włączone, strefa nierozbrojona → `tokenId → NetDeviceGrant` z `operatorIds`; czyta tylko bazę i `shared`, bo woła go widzenie) jest **jedynym** miejscem, które mówi, kto prowadzi figurę przez węzeł; `Token.ownerId` się nie zmienia. `operatorOf` (gracz-operator; MG nigdy — prowadzi zwykłą drogą), `seizedGrantOf` (figura w czyichkolwiek rękach, także NPC-netrunnera MG), `loadNetCameraGrants` to dziś wycinek tego samego. **Strzał** idzie zwykłym `attack:roll` bez `characterId`: `performAttackRoll` pyta `operatedShotFor` (`netdevices.ts`), nadpisuje `weaponRowId` (`deviceWeaponRowId`) i `luckSpent`, podaje `hands` z `combatValue` / `requireValue` do `buildFigureSource` (odmowa `NET_DEVICE_NO_COMBAT_VALUE`), a w miejscu `requireTurnSpend` woła `operated.bill()` — po wszystkich odmowach i pytaniu o osłonę. Karta dostaje `operatorUserId` (obrażenia rzuca operator, #38). **Księga:** `netDeviceUse` (`shared`, `CpredNetRunState.deviceTurns` + `nodeUse`) — pierwsza czynność w rundzie `charge` (jedna `spendNetAction`), druga `NET_DEVICE_SPENT`, inne urządzenie węzła `NET_NODE_USED`; tą samą księgą idzie `netrun:device` z okna (przełączniki, drzwi, obrót kamery krokiem `turnBy`), a `fire` odmawia tam `NET_DEVICE_FIRES_FROM_MAP`. Nowa czynność figury (marsz drona w 70c) woła `netDeviceUse` z `use: 'move'` i `billOperatedAction`, nie własny licznik. **Widok:** `operatedFiguresOf` dokłada do ładunku runu figury z `state` (`netOperatedState`), `verbs` (`NET_DEVICE_FIGURE_PROFILES`), PW i — tylko graczowi — `sheet`: sama lufa i liczby rzutu (Wartość bojowa w `statBlock`), reszta karty figury nie jedzie. Figura przejęta trafia na listę figur operatora także ukryta i za ścianą (`operatedTokenIdsOf` w `fetchSceneTokensFor`). **Naklejka** `net-seized` („Przejęty w Sieci”, `statuses.json`) nakłada i zdejmuje wyłącznie `syncSeizedFigures` (`netrun-io.ts`, przy zmianie odcisku `netGrantSignature` w `refreshNetCameraSight`) — tam też wiersz „wraca do obrony”; kolejka i straż pytają węzeł, nie naklejkę (`passForfeitedTurns`, `runZonesAfterMove`). **Klient:** `client/src/net-operated.ts` (`operatedFigureOf`, `myOperatedTokenIds`, `operatedTurnRefusal` — liczy się tura netrunnera, `activateDeviceVerb`, `dropLostOperated`) to jedno źródło dla mapy (`TokenNodeCtx.operatedTokenIds` → zaznaczanie bez uchwytu obrotu, `walkRefusalFor`), belki (`HudContext.device`, `operatedHudContext` — tylko kafel broni z kosztem `net` i przyciski `DeviceVerbTile`), podglądu strzału (`statistFighter`) i sekcji „Przejęte” (`NetOperatedList`). Miejsce, które pyta „czy ta figura jest moja”, a ma objąć przejęte, pyta `operatedFigureOf`, nie `ownerId`.
- **Gracz dostaje jedno piętro — `netRunView` w kroju `here` / `exits` / `trail`, szyb tylko dla MG (12.11, etap 70a)** — `shared/systems/cpred/netrun.ts`: ładunek gracza to piętro pod stopami (`here`, z `depth` i `virusAllowed` liczonym przez `netIsBottom`), wyjścia z niego (`exits.up` — pozycja rodzica albo brak; `exits.down` — po jednym `NetExitView` na dziecko: `to`, `knowledge` `unknown` / `scouted` / `entered`, rodzaj i etykieta dopiero od Zwiadu, `blocked` przy niezłamanym haśle pod stopami) i ślad (`trail` — wyłącznie piętra z `entered`, `onPath` znaczy drogę od wejścia; krok niesie `devices` przejętego węzła do 70c). **Pól `branches` i `sightedDevices` nie ma**; `shaft` wkłada się tylko przy `gm: true`. Nowe pole widoku runu, które mówi cokolwiek o piętrze spoza tych trzech, jest wyciekiem — dopisuje się je do `shaft` albo do `here`. `nodeDevices` (nazwa stołu i rodzaj) idzie tylko na piętrze węzła jeszcze nietrzymanego (`sightedDevicesOf(prisma, floor)` w `netrun-io.ts`). **Serwer nie jest wyrocznią szybu:** `netrun:move` gracza pyta `netMoveAllowedFor` (ślad albo bezpośrednie wyjście) **przed** `netCanMove` i odmawia `NET_NO_SUCH_FLOOR` jak piętru zmyślonemu; `netrun:device` sprawdza `NET_NODE_NOT_HELD` po samym `floorId` przed szukaniem piętra; MG rusza bez ograniczeń. Nowe zdarzenie z `floorId` albo pozycją od gracza idzie tą samą drogą: najpierw „czy to znasz”, jedna odmowa. Klient: `NetRunWindow.tsx` to powłoka (belka stanu z `NetActionDots`, `guard`, `operate`), a sekcje mieszkają w `components/netrun/` — `NetTrail`, `NetFloorCard` (zdolności filtrowane po `floorKind` i `virusAllowed`, `floorHint`), `NetExits`, `NetThreats` (LOD i Demony, tu Ślizg i Paf), `NetNodeDevices`, `NetDeckSection`, `NetGmShaft` („Plan Architektury”, klik = ręka MG). Kolejność sekcji jest stała, pusta sekcja nie istnieje; nowa sekcja to nowy plik w `netrun/`, nie gałąź w powłoce. Ciało okna to ekran cyberdeka na `--net-screen` / `--net-text` / `--net-text-dim` (`theme.css`, te same w dzień i w nocy); szerokość 360 px, z planem MG 680 (`NET_RUN_WIDTH`, `NET_PLAN_WIDTH` muszą zgadzać się z `17-net.css`); klucz położenia `net-run-70`. Testy serwera szukają piętra w ładunku przez `runFloor` (`server/src/test-net.ts`), E2E chodzą po oknie pomocnikami z `e2e/fixtures/siec.ts` (`floorCard`, `takeExit`, `exitsDown`, `trailSteps`, `planFloors`, `buildNetScene`).
- **Pełny wiersz czatu zastępuje skrót u adresata — `CombatActionLogEntry.shadows` (12.11, etap 70a, 66e pkt 23)** — `logNetLineWithSecret` wkłada do wiersza `gmaction` id publicznego skrótu, a `dropShadowedRows` (`client/src/chat-grouping.ts`, wołane w `ChatPanel`) pomija u gracza skrót, którego pełniejszy zastępca przyszedł; MG zostaje przy obu. To porządek czytania, nie filtr danych — skrót i tak dotarł. Inna para „skrót dla stołu + pełny wiersz dla adresata” ustawia to samo pole.
- **Strefa rozbrojona na mapie wyłącza swoje urządzenie w Sieci — `disarmedZoneDevicesOf` (`netrun-io.ts`, 07.11, 66e pkt 27)** — `deviceViewsOf` dostaje zbiór `deviceId` stref z `armed = false` (Test rozbrojenia albo przełącznik MG) i wysyła je jako `on: false`, `disarmed: true`, `operations: []`; okno pisze „rozbrojona na miejscu”. Z Sieci strefy się nie uzbraja — to przełącznik MG. Inny stan „na miejscu”, który odbiera urządzeniu sens obsługi, dopisuje się do tego samego zbioru.
- **Widok runu odświeża się z rundą — `emitRunsOnRoundChange` (`netrun-io.ts`, 07.11, 66e pkt 17)** — `nodeUsed` liczy się z rundy w chwili wysyłki, więc `applyTurnPointer` (`combat.ts`, zmiana `round`) i koniec walki (`combat:end` w `combat-actions.ts`) rozsyłają runy na nowo, gdy kampania ma choć jeden. Nowe pole widoku liczone z rundy albo z walki nie potrzebuje własnej wysyłki.
- **Strefa odpala wyłącznie marsz gracza jego własną figurą (07.11, decyzja MG, 66e pkt 4)** — `runZonesAfterMove` wychodzi przed pętlą systemów, gdy `controllerOf(token) !== user.id` (NPC, ręka MG na figurze gracza), a `runZonesAtTurnEnd` dla figury bez kontrolera. Percepcja w drodze i zdejmowanie „Spowolnionego” zostają dla każdego ruchu. Efekt obszarowy wyzwolony przez gracza dalej bije wszystkich na obszarze. Testy, które wyzwalały system figurą NPC-a, chodzą figurą gracza (`zones.test.ts`).
- **Strzał z urządzenia: broń trzymana przez kartę i zwrot Akcji Sieciowej przy odmowie (07.11, oględziny „Fabryki dronów”)** — `fireDevice` (`realtime/netdevices.ts`) pyta `deviceWeaponRowId`: wiersz statysty (`SHEET_STATIST_WEAPON_ROW_ID`), gdy karta figury go ma, inaczej broń w rękach (`cpredDrawnWeapons` z `outsideHandsOf`) — dron z pełną kartą NPC-a (wzorce 66b) odmawiał wcześniej każdego strzału `UNKNOWN_WEAPON`. `buildFigureSource` (`attacks.ts`) bierze w pierwszym przejściu wiersz z `request.weaponRowId`, jeśli karta go ma. `netrun:device` z `fire` zapamiętuje uczestnika walki przed `spendNetAction` i przy `RealtimeError` z `fireDevice` przywraca jego `turnState` (`emitCombatOfScene`); osłona na linii (`blocked`) nie rzuca, więc dalej kosztuje. Okno Sieci tłumaczy kody ataku przez `CPRED_ATTACK_PROBLEM_MESSAGES` w `netErrorText`. Nowy rodzaj strzelającego urządzenia nie potrzebuje niczego, o ile idzie przez `fireDevice`.
- **Jedna próba na zdolność i pamięć sukcesów — `CpredNetRuntime.spentTries` i `memories` (02.11, zlecenia MG)** — oba w runtime Architektury, nie w runie, bo odłączenie i ponowne wejście ma ich nie zerować; klucz postać + scena. **Ile prób:** tabela `NET_TRY_LIMITS` (`shared/systems/cpred/netrun.ts`) — Backdoor, Ajdi, Kontrola i Wirus raz na piętro, zużywa je porażka; Zwiad raz na piętro, zużywa go każdy rzut (`netTrySpentBy`); Maskowanie od 14.11 poza tabelą (umowa wyżej). Nowa zdolność z limitem to wiersz tabeli. `netrun:ability` odmawia `NET_HACK_FAILED` (zdolność z `floorKind`) albo `NET_TRY_SPENT` **przed** `requireTurnSpend` i przed `advanceVirus`; próbę zapisuje po `applyAbility` przez `updateRuntime` (świeży wiersz). **Pamięć:** każdy sukces i `netrun:copy` wołają `rememberRun` (`netRememberRun`: złamane, rozpoznane, skopiowane, ze Zwiadu, przejęte węzły z PT odebrania), a `netrun:start` składa ją do świeżego runu (`netRestoreRun`; węzła trzymanego teraz przez inny run nie oddaje, oddanemu zdejmuje Demona `releaseDemonHold`). Węzeł odebrany przez rywala znika z jego pamięci (`netForgetHold`). Widok: `NetRunView.spentAbilities` (wyszarzone przyciski), `spentTries` (licznik MG), `NetFloorView.hackFailed` (chip „próba zużyta”). MG: `netrun:hacks:reset` („Oddaj próby”) zeruje próby postaci na scenie, pamięci nie rusza. Wirus rzuca się od 02.11 na PT z `state.virus.dv` — wcześniej `abilityDv` dawało null i Wirus nie mógł się nie udać.
- **Figura z ikoną urządzenia jest urządzeniem Sieci — `realtime/net-scene.ts` w `netrun:start` (28.10, etap 62)** — `sceneNetArchitecture` woła się **po** wszystkich odmowach podłączenia: gniazdo bez Architektury dostaje `netSceneArchitecture` („Sieć: <scena>”, wejście + węzeł kontrolny, PT `netDifficultyDv('standard')` albo `NET_SCENE_CONTROL_DV`) zapisane jako zwykły wiersz `NetArchitecture` i podpięte do gniazda; gotowa Architektura dostaje `netAdoptSceneDevices` (pierwszy węzeł z miejscem, nadmiar → nowy węzeł na dole trzonu). Pomija figury z `netWiredTokenIds` **wszystkich** Architektur kampanii. Rodzaj z ikony: `NET_DEVICE_KIND_BY_GLYPH` (`shared/systems/cpred/netscene.ts`, mina poza Siecią) — nowa ikona urządzenia to wpis tam. Urządzenie ze sceny ma id `scene-<tokenId>`. Lista od podłączenia: `NetRunView.sightedDevices` (`sightedDevicesOf` w `netrun-io.ts`, nazwa stołu jak `publicDeviceName`, ukryta figura — rodzaj); węzeł, przyciski i `at` zostają za Kontrolą. **Figura z ikoną urządzenia postawiona albo przemalowana w trakcie runu** (`token:create`, `token:update` ze zmianą `glyph`, `token:duplicate`) dochodzi od razu przez `adoptSceneDeviceLive` (29.10, zgłoszenie MG) — do Architektury runu na tej scenie, potem `emitRuns`; bez runu na scenie czeka na najbliższe `netrun:start`. Nowa droga tworząca figurę z ikoną woła to samo.
- **PT strefy bronionej ustawia MG — `DefenseZone.spotDv` i `disarmDv` (23.10, zlecenie MG)** — obie kolumny `null` = PT z wpisu kompendium. Pasek narzędzia strefy (`map-tools/ZoneOptions.tsx`, „PT 👁” i „PT 🛠”, puste — wpis w podpowiedzi) wysyła je w `zone:create`, karta strefy (`SceneCardZone.tsx`) zmienia przez `zone:update` (null wraca do wpisu); walidacja `zoneDvOf` (`zones.ts`, zakres wezwania). **Każde miejsce, które pyta o PT zauważenia strefy, bierze `row.spotDv ?? profile.spotDv`** — dziś Percepcja w drodze (`zones.ts`, pętla „Perception, once per character per zone”), `zonesNoticeDue` i domyślne `hidden` przy stawianiu. Obie kolumny są planem MG (`toZoneView` tylko dla `gm`) i jadą w kopii kampanii.
- **Gracz rozbraja strefę — `zone:disarm`, reguła `systems/cpred/trapdisarm.ts` (23.10, etap 58b, decyzje MG)** — wzorem zamka pojemnika: `zoneDisarmEvent` (`zones.ts`) sprawdza po kolei strefę widzianą przez gracza (ukryta bez `sightings.users` → `ZONE_NOT_FOUND`, jak nieistniejąca — **żadna odmowa nie może pójść przed tą**), figurę karty na scenie strefy (`NOT_ON_SCENE`), zasięg ręki od krawędzi (`distanceToRect` ze środka × `metresPerPixel` ≤ `CPRED_MELEE_REACH_M`, `OUT_OF_REACH`; klient liczy to samo w `zone-disarm.ts`, `zonesWithinReach`), a dalej regułę `cpredTrapDisarmOpening` (PT = `cpredTrapDisarmDv(row.disarmDv, entry.disableDv)`, `ZONE_NO_DISARM` / `DISARM_IN_COMBAT` przy `campaignInCombat` / `DISARM_TRIED`). Wezwanie `gm` z `disarmZone` dopisanym **po** białej liście (`CpredRollRequest.disarmZoneId` / `disarmTokenId`), otwarte wezwanie tej postaci do tej strefy wraca zamiast nowego (`openDisarmCall`). Rozlicza `settleDisarmTest` z haka w `character-rolls.ts` (PT z zapisanego wezwania): `cpredTrapDisarmOutcome` → `armed = false` + `dropZoneFromQueue`, albo `disarmTried` (`cpredTrapDisarmTried`), a przy porażce o 5+ `fireZone` z `cause: 'nieudane rozbrajanie'` — tylko gdy system dalej działa. Wiersz MG `gmaction`; poza walką `advanceGameTime` (`gametime.ts`, bez karty „Minęło…”) o `disableMinutes`. Gracz dalej nie dostaje `armed` ani PW. MG: `zone:update` z `disarmDv` (null = wpis) i `resetDisarmTries`; obie kolumny jadą w kopii kampanii (`archive.ts`, `archive-campaign.ts` z `remap` listy prób). Kubek po czynności, która wystawia wezwanie, otwiera `takeCallCup` (`client/src/call-cup.ts`, wspólny z zamkiem).
- **Kamera przejęta w Sieci patrzy oczami swojej figury — `BorrowedSight` (20.10, zlecenie MG)** — `realtime/net-cameras.ts` (`loadNetCameraGrants`: piętro w `controlled` runu, urządzenie `camera` z `tokenId`, włączone — `netCameraSees`; patrzy właściciel figury albo karty runu, NPC-netrunner MG nikomu) → `SceneVisionContext.borrowed` → `viewerSightFor` dokłada **na końcu** `polygons` stożek `computeVisionCone` (`shared/vision.ts`; `NET_CAMERA_CONE_DEG` = 90°, oś = `Token.facing`, zasięg = `visionRange`), a `borrowedCount` mówi, ile ich jest. Pożyczony wzrok tylko pokazuje: nie otwiera drzwi, nie planuje marszu, nie świeci w ciemności, nie zasila pamięci mapy (`memoryOf` / `ownPolygonsOf`) i nie zakłada walki z zauważenia (`concealmentFor(…, { borrowed: false })` w `foe-sighting.ts`). **Od 07.11 (decyzja MG) kamera widzi w ciemności:** `borrowedDarkSightSources` dokłada do `ViewerSight.lighting` przyćmione światło w stożku (`LightSource.cone`, `isWithinLightCone` w `shared/lights.ts`), od etapu 86 na 20 m w stożku 90° (do 13.12 na cały zasięg kamery), tylko dla tego widza; `ViewerSight.ownLighting` (bez kamer) czytają drzwi (`visibleOpeningsFor`, także w `walls.ts`), planer (`visibleWalkBlockersFor`) i pamięć mapy (`memoryOf`). Nowy konsument światła widza wybiera świadomie: to, co widać (`lighting`), czy to, co robią własne figury (`ownLighting`). **Kod, który paruje polygon ze źródłem po indeksie, czyta tylko pierwsze `sources.length`.** Zmianę tego, kto przez co patrzy (Kontrola, odebranie, Włącz/Wyłącz, koniec runu), łapie `emitRuns` → `refreshNetCameraSight` (odcisk `netCameraSignature`, `force` przy obrocie); ruch figury kamery dokłada jej widzów do `sightOwners` w `emitDynamicMove`, ręczny obrót ukrytej figury przelicza widok w `token:facing`. „Obróć” kamery z figurą ustawia `Token.facing` (`netCameraFacingAfterTurn`: `payload.turnBy` z belki od 10.12, inaczej `payload.facing`, bez obu +90°), kamera bez figury zostaje przełącznikiem `turned`. Widok urządzenia niesie `at` (środek figury i scena) i `facing` (`devicePlacesOf` w `netrun-io.ts`). Kadr: `client/src/map-frame.ts` — `showNetDevices` po udanej Kontroli (wieżyczki rzutem oka na `GLANCE_MS`, kamera zostaje w kadrze, bez kamery powrót na netrunnera), `showNetDevice` po kliknięciu nazwy (zostaje) i po strzale (rzut oka); punkt ląduje w pasie mapy obok okna Sieci (`clearOfRunWindow`), znacznik z nazwą rysuje `addPing`. Nowy rodzaj pożyczonych oczu (dron, cyberoko kolegi) to kolejny dostawca obok `loadNetCameraSights`, nie gałąź w `viewerSightFor`.
- **Strefa broniona: kopia gracza bez PW i przełącznika, odsłonięcie po trafieniu, PW stanowiska na figurze (15.10, etap 51)** — `toZoneView` (`zones-io.ts`) daje graczowi `armed: true`, `hidden: false`, PW 0/0; podpis gracza to sama nazwa (`zoneLabel(zone, gm)`), MG ma „· ukryta” i przerywany obrys. Kogo `fireZone` złapał (poza przepustką), temu strefa trafia do `sightings.users` (`revealZoneTo`); `sightings` czyta się świeżo z bazy, nie z wiersza wołającego. Efekt `area` bije wszystkich na obszarze (`tokensInsideZone`), `drainEndsWithSystem` zdejmuje „Spowolniony” przy PW 0 (`stuckOnAny`, `releaseDrainOnDestroyed`). Przypięcie figury do strefy z `fires` zeruje PW strefy, odpięcie oddaje PW z wpisu; „stoi czy nie” mówi `emplacementDown` (PW karty albo żetonu). Nowa flaga efektu → `readNetDefenseEffects`, `describeNetDefenseEffects`, formularz w `CompendiumEditor`, `parse-netrunning.py`.
- **Cyberdek i Programy to towar — `character:deck`, nie łata karty (10.10, etap 48b)** — dek podpina się z wiersza Wyposażenia (wpis z `deckSlots`), Program i Ulepszenie (`deckSlotCost`) wkłada się z niego po sztuce, a wyjęte i odpięte wracają do Wyposażenia (`systems/cpred/cyberdeck.ts`: `cpredPlugDeck`, `cpredUnplugDeck`, `cpredInstallFromGear`, `cpredUninstallToGear`, `cpredSetDeckSlots`). Serwer: `realtime/deck.ts`; gniazda tylko MG (`FORBIDDEN`), przepięcie deku w runie — `NET_RUN_ACTIVE`; łata `cyberdeck` gracza → `FORBIDDEN` (MG zostaje furtka sędziego, jego UI też idzie przez Wyposażenie). Zakup Programu to wiersz `gear` z `purchasedSheetRow`. Kreator woła `cpredFitDeckFromGear` w `creationOutcome` **i** na końcu `payStartingKit` — nowa droga tworząca kartę z ekwipunkiem woła to samo.
- **Wiersz dziennika Sieci z zawartością Architektury idzie przez `logNetLineWithSecret` (29.09, #37)** — `netrun-io.ts`: stół dostaje skrót (`logNetLine`, „węzeł kontrolny”, urządzenie jako `publicDeviceName` — nazwa figury z mapy albo rodzaj), MG i netrunner dodatkowo pełny wiersz `gmaction` z `recipientId` = `runnerOwnerOf(row)` (znaczek „poufne” w czacie). Etykieta piętra, nazwa urządzenia z edytora i nazwa Pliku nigdy nie idą przez gołe `logNetLine`.
- **Obrażenia za strzał z urządzenia rzuca operator z karty (29.09, #38)** — `performAttackRoll` z `device.operator` stempluje `operatorUserId` w `attack.system`; `resolveRollSource` (`operatedThisShot`) wpuszcza to konto tylko do rzutu `damage` za tę kartę i tę figurę, klient pokazuje „Obrażenia” w `AttackControls` (`operatedTurret`: adres wprost z karty, bo netrunner zwykle nie widzi figury wieżyczki). Strzał Demona i strefy go nie ma — rzuca MG.
- **System strefy odpala się kontem MG, nie konta, które ruszyło figurą (29.09, #39)** — `systemHand` (`zone-effects.ts`) w `runZonesAfterMove` i `runZonesAtTurnEnd`: strzał, karta obrażeń i wiersz strefy idą pierwszym kontem MG. Percepcja na ukrytą strefę zostaje rzutem gracza.
- **Nazwa Architektury jedzie tylko do MG (27.09, #32)** — `netRunView` wkłada `architectureName` wyłącznie przy `gm: true` (pole opcjonalne); okno runu gracza pisze „SIEĆ”. Tak samo `toAccessPointView`.
- **Hasło, na którym netrunner stoi, blokuje zjazd niżej (27.09, #31)** — `netCanMove` dokłada pozycję startową do sprawdzanych pięter, gdy cel leży pod nią (`ancestry(to)` zawiera start); wspinaczka w górę z niezłamanego hasła jest wolna.
- **Strefę bronioną wiąże się z urządzeniem węzła kontrolnego polem „Węzeł kontrolny” na karcie strefy (27.09, #33)** — `SceneCardZone.tsx` dociąga pełne Architektury (`net:get`) i wysyła `architectureId/floorId/deviceId` naraz; rozbrojenie przez netrunnera liczy `zoneDisarmedByNetrunner`.
- **Hak Programu, którego silnik nie rozlicza, idzie do `NET_PROGRAM_HOOKS_MANUAL`** — lista jest od 39 **pusta**, ale ani jej, ani gałęzi `netHookIsManual` nie kasuj.

---

**Cyberdek jako towar (10.10.2026, etap 48b, decyzje MG).** Od 26a pole `cyberdeck` wypełniała
lista z całego kompendium, a Programy wkładało się za darmo — gracz miał w ten sposób Czarny LOD za
0 ed. Teraz plecak jest jedynym źródłem: dek i każdy Program **przychodzą z Wyposażenia i do niego
wracają**, więc zakup, łup, handel, sklep, skrzynie, stos na mapie i limit 40 wierszy działają na
nich bez jednej nowej gałęzi. Odpięcie oddaje dek i każdą rzecz z gniazd osobnym wierszem (decyzja
MG — dek w plecaku nie pamięta zawartości), sklejonym z takimi samymi (`cpredLandRows`). Liczby
Programu kopiuje `netProgramProfileOf` przy włożeniu, jak w 26a; REZ w runie i tak żyje w stanie
runu, więc wyjęcie i włożenie niczego nie gubi (poza ręcznymi poprawkami MG na wierszu gniazda).
**MG nie ma na karcie listy z kompendium** (decyzja z 10.10) — daje dek i Programy „Dodaj za
darmo” i podpina je jak gracz; testy serwera zakładają deki łatą MG, bo to furtka sędziego, nie UI.
Sekcję „Cyberdek” karta pokazuje, gdy dek jest podpięty, leży w Wyposażeniu albo postać ma
Interfejs (lista „Do zrobienia” prowadzi tam Netrunnera bez deku).

**Hak Programu, którego silnik nie umie rozliczyć, idzie do `NET_PROGRAM_HOOKS_MANUAL` (05.09).**
Lista jest od etapu 39 **pusta** — `statDrain` i `moveDrain` przeszły na automat — i pusta ma
zostać, dopóki nie dojdzie Program, którego skutku VTT nie umie policzyć. Nie kasuj jej i nie
kasuj gałęzi `netHookIsManual` w `netice.ts`: to jest to jedno miejsce, dzięki któremu dołożenie
takiego Programu jest zmianą jednej linijki, a nie nową gałęzią w pętli efektów.

## boty — Boty, AI Gateway, RAG

- **Inicjatywa psa w spokoju: zegar w `animal-roam.ts` (`animalStirred`), pętla i wybór w `animal-idle.ts`, reguły w `shared/creatures/idle.ts` (20.12, etap 88c)** — spokój liczy się od ostatniego `animalStirred` (woła go `startErrand` na starcie i końcu sprawy oraz `speakAsDog`), a jedna pętla (`startAnimalIdle` w `setupRealtime`, co 10 s) sprawdza `calmDog` i po 8–12 min woła model (`askAnimal<CreatureIdleDecision>` — `askAnimal` jest generyczny) albo `creatureIdleReflex`. Nogi idą sprawą przez `actOnIdle` (`visit` = `reaction`, nowa `explore`), nie własnym marszem; dymek idzie **bez wiersza czatu** zdarzeniem `animal:bubble` do `sceneRoom`, a klient gra dźwięk tylko przy figurze na mapie (`receiveCreatureBubble`, `showCreatureBubble` oddaje `boolean`). Miejsca do obwąchania czyta `placesAround` z `DogScene.vision` i `DogScene.sees` — **tylko to, co gracz zna** (drzwi i bramy z `playerToggle`, pojemniki z widoku gracza, jawne osłony), a etykieta idzie do promptu, nigdy do dymka. Nowy bodziec, który ma przerywać spokój, woła `animalStirred`; nowa czynność to `CREATURE_IDLE_ACTS` + waga w `REFLEX_WEIGHTS` + zdania w `CREATURE_IDLE_PHRASES`. Testy i E2E sterują spokojem plikiem `VTT_ANIMAL_IDLE_SCRIPT` (`config.animalIdleScript`, poza produkcją; pusty = bez inicjatywy, E2E: `scriptAnimalIdle(ms | null)`).
- **Pamięć osób psa żyje w profilu mózgu (`BotAnimal.memory`), dopisują ją haki zdarzeń w `animal-memory.ts` (20.12, etap 88b)** — nie na karcie: kartę psa dostaje właściciel, a pamięć widzi tylko MG (profil idzie do `gmRoom`). Rdzeń w `shared/creatures/memory.ts` (klucz osoby `creatureMemoryKey`: `c:<karta>` przeżywa scenę, `t:<figura>` — nie; `rememberPerson` z limitem 6, `creatureFeelingAfter` z charakteru). Źródła: `animalSeesHurt` w `logDamage` (sprawcę daje `damageAttacker` z `animal-fight.ts` — ta sama droga co `fightWounders`), `animalWasHealed` po udanym Ustabilizowaniu i Leczeniu w `character-rolls.ts`, zdarzenie MG `animal:memory`. **`syncAnimalBrain` przenosi `memory` dalej** — nowe pole `BotAnimal` też musi, inaczej zmiana charakteru je zmaże; a `validateBotDataPatch` czyta pamięć łagodnie (`readCreatureMemory`), bo jeden błąd odczytu zrzuca cały profil do domyślnego. Pamięć wchodzi do figur w `lookAround` (`CreatureSituationFigure.memory`), stamtąd do zębów (`mayBite`, odruch), promptów i spotkania (`CreatureStranger.memory`). Nowe zdarzenie, które ma zostać psu w pamięci: hak w miejscu zdarzenia + `rememberForDog`, nie drugi magazyn.
- **Przymus psa to `creatureCompelledAction`, nowy bodziec poza turą to hak po zdarzeniu + `animal-heard.ts` (20.12, etap 88a)** — co pies musi zrobić, zanim model wybierze (zdany rozkaz, a bez niego zemsta na tym, kto zranił pana — `creatureVengeance`, każdy charakter, „Wolny” jej nie zdejmuje), liczy `creatureCompelledAction` w `shared`; model dostaje wtedy jedną akcję w enumie i wybiera tylko głos. Kto zabrał figurze PW w tej walce, mówi `fightWounders` (`animal-fight.ts`: wpis `damage` → rzut obrażeń `damage.attackMessageId` albo wprost `attackMessageId` → `attackerTokenId` karty ataku); `lookAround` znaczy figurę `woundedOwner` i `foe` (postawa Wróg; agresywny gryzie Wroga z własnej woli — `mayBite` w `brain.ts` i odruch obok). Huk (palna albo obszar) idzie hakiem `animalHearsNoise` z `attacks.ts` po karcie ataku do `animal-noise.ts`: pies „Samodzielnie” w 20 m odzywa się od razu (model w tle, `detached`, przerwa 5 s; testy czekają `animalNoiseSettled`), a zdanie trafia do `rememberHeard` i do promptu jego tury (`CreatureBrainState.heard`), czyszczone po turze. Nowy bodziec poza turą: hak w miejscu zdarzenia, reakcja głosem przez `askAnimal` + odruch w `shared`, pamięć do tury przez `animal-heard.ts` — nie ruch poza turą.
- **Pies chodzi wyłącznie przez `walkDogRoute` (`realtime/animal-walk.ts`), w turze i poza walką (13.12, zgłoszenie MG)** — samo lądowanie (`performTokenMove` z `final: true`) klient pokazuje jako skok na miejsce. Pętla zatwierdza trasę (`approveWalk` kontem właściciela), śle klatki 20 Hz z prędkością `CREATURE_RUN_M_PER_S` i ląduje; metry pobiera lądowanie. `false` znaczy, że marsz przejęła ręka albo zatrzymał serwer, a odmowa zasad leci wyjątkiem: tura zapisuje ją w śladzie MG, spacer (`walkLeg`) zamienia na `false`. `interrupted` („Wstrzymaj”, nowa sprawa, zapach) stawia psa na najbliższym wolnym polu trasy. Test serwera z psem ustawia `animalFrameMs: 5`.
- **Droga psa do ofiary kończy się tam, skąd sięgną kły — `planDogRoute` z `prey`, zasięg liczy `DogScene.reaches` (12.12, zgłoszenie MG)** — `planWalk` oddaje pole najbliższe w linii prostej, a to bywa po złej stronie stolika. Gdy z jego końca pies nie dosięgnie, `reachableCells` daje wszystkie dostępne pola i wygrywa najtańsze z zasięgiem (pole, na którym figura wchodzi w ścianę, kosztuje dwa kroki więcej). Z `prey` planuje się całą drogę, nie tylko promień jednej tury. Gdy żadnego pola nie ma, pies podbiega najbliżej, jak umie, a powód widzi tylko MG (decyzja MG). `reaches` zadaje te same pytania co `attack:roll` (zasięg, siatka, ściana, osłona) i z niego bierze się `adjacent` figury: nowy warunek ataku wręcz dopisz też tutaj. Meble pies obchodzi, nie wskakuje na nie (decyzja MG).
- **E2E psa: `55-towarzysze/t83-*` na scenie „Podwórze 83” z `fixtures/pies.ts`, decyzje modelu z atrapy (12.12, etap 83f)** — `buildYard` stawia z `po-T6` jasną scenę bez ścian, Kowal ma Opiekę nad zwierzętami 4, więc Test rozkazu to 10 + kość przeciw PT 13. Atrapa gatewaya (`FakeGateway.replyTo`) dostaje treść żądania i składa odpowiedź z enumów `json_schema` tego pytania; celowo niesie też zdanie, którego podsłuch nie ma prawa zobaczyć u gracza. Tekst każdego wiersza psa sprawdza `fromDictionary` tą samą funkcją, którą składa go serwer — nowy dźwięk albo gest wchodzi do testu sam. Część `@llm` czyta `bot-decisions.jsonl` (`kind: 'animal'`). Nowe zachowanie psa: reguła w `shared` i na serwerze, a w E2E tylko to, co klika albo widzi człowiek.
- **Pies poza walką: nogi w `animal-roam.ts`, nos i oczy w `animal-alert.ts`, reguły w `shared/creatures/peace.ts` (12.12, etap 83e)** — wszystko, co samodzielny pies robi nogami poza walką, jest **sprawą** (`startErrand`, jedna naraz na figurę: `follow`, `attack`, `search`, `visit`, `shelter`); nowa sprawa przerywa poprzednią, a ta dochodzi do najbliższego wolnego pola. Sprawa idzie odcinkami `walkLeg`: `planDogRoute` (wspólny z walką; omija zauważone strefy, stado przepuszcza, ale na nikim nie staje) → `approveWalk` kontem właściciela → klatki `performTokenMove` 20 Hz → lądowanie; przed każdym odcinkiem `standing` pyta `roamingDog`, czy pies wciąż żyje sam (tryb, mózg, pan przy stole, Stop, „Przed walką”, runda ≥ 1). Pana wyprzedza się w bazie: jego pozycję w marszu daje `liveOwner` (trasa z `walks.ts`). Haki są w `animal-hooks.ts`: `animalOwnerMoved` (klatka i lądowanie w `performTokenMove`, koniec skradania w `endSneak`), `animalHandMoved` (ręka przy stole — `token:walk`, `token:move` — kończy sprawę), `animalAlert` (koniec kolejki `checkSighting`). Rozkaz przyjęty poza walką wykonuje `animalOrdered`. **Węch** (`sniff`) działa dla każdego psa gracza, w obu trybach i w walce; próby siedzą w `Token.sightings.tried` pod `cpredScentKey` (osobno zwykła i z „Szukaj”), a `sightings.users` się nie zmienia. `hidden-figures.ts` psa pomija (`spotterIsAnimal`). **Obcy** (`meetStrangers`) — tylko samodzielny pies; model przez wspólne `askAnimal` (`animal-mind.ts`, także tura z 83d), reszta `creatureMeetingReflex`. Nowe zachowanie psa poza walką = nowy rodzaj sprawy, nie drugi timer.
- **Mózg psa: tryb i rozkaz na karcie, profil bota jest kopią, tura w `animal-turn.ts` (12.12, etap 83d)** — źródłem prawdy jest `creature` na karcie (`mode`, `order`, `quiet`); profil (`data.animal`) zakłada i dociąga `syncAnimalBrain`, a MG zmienia w nim tylko lekcje i „w sesji” (`ANIMAL_BOT_LOCKED` na resztę). Bot z `data.animal` **nie rozmawia**: nowe miejsce, które zbiera boty do rozmowy, relacji albo `/jako`, odsiewa go `botDataIsAnimal`. Zapis stanu psa — wyłącznie `updateCreature` (czyta świeżą kartę). Tura: `runTurnStart` → `animalTurnStarts` (szew `animal-hooks.ts`) → odliczanie → `playTurn` → `endTurnFor`; pies działa **kontem właściciela** (`animalOwnerUser`), nie `botActorUser`, więc blokady ruchu i widoczność gracza go obowiązują. Rozkaz zdany wykonuje kod (`creatureOrderedAction`), model wybiera tylko głos; każda porażka modelu kończy się `creatureReflex`, nigdy wyjątkiem. Nowa akcja psa = `CREATURE_ACTIONS` + gałąź w `creatureReflex`, `parseCreatureDecision` i `actAsDog`. Rozkaz w walce to wezwanie z `animalOrder` dopisanym **po** białej liście (`createCheckCall`), rozlicza je `settleAnimalOrder`. Zdania dla gracza nie mówią „AI” (decyzja MG) — powód odruchu (`detail`) idzie tylko do MG.
- **Silnik LLM wybiera `GATEWAY_ENGINE`, a próbkowanie wypowiedzi NPC-a ustawia gateway (11.12, etap 83a)** — `basalt` (domyślny w `.env` od 11.12) albo `llama`; reszta gatewaya i serwer VTT silnika nie rozróżniają (pole `llama` w `/health` zostaje nazwą stanu, `engine` mówi który). Konfigurację Basalta pisze gateway (`LlamaSupervisor.basalt_config` → `ai-gateway/.basalt/vtt.json`) — nowe ustawienie silnika to pole `basalt_*` w `config.py` plus wpis w tym słowniku, nie ręczna edycja pliku. Wypowiedź NPC-a (`purpose: npc`, bez `json_schema` i myślenia) dostaje `npc_top_p` i `npc_presence_penalty`; decyzje JSON, zasady i asystent MG — domyślne bez kary. Nowe miejsce, które woła model swobodnym tekstem za postać, idzie z `purpose: 'npc'`; to, co ma oddać JSON albo cytat zasad — nie. Temperaturę bota trzyma profil (`defaultBotGeneration`, 0,6 od 83a).
- **`bot:notice` idzie za wierszem, który zawołał bota, a powód bramy AI tylko do MG (18.10, #79 z T9b)** — `notice()` w `realtime/bot-turns.ts` zaczyna od `deferView` (wiersz czatu z `broadcastChatMessage` czeka na koniec obsługi zdarzenia, notka za nim), a `detail`, który jest zdaniem bramy (`aiAccessReasonOfText`: „poproś o dostęp w Panelu MG”, „AI zajęte przez inną sesję”…), dostaje wyłącznie MG — wołający gracz ma sam kod i widzi „nie odpowiada — model jest zajęty albo jeszcze niegotowy”. Nowa notka bota dla gracza idzie przez `notice()`, nie przez własne `socket.emit`.
- **Przeładowanie bota bierze rodzaj naboju z pola „Przeładuj” paska (18.10, zaległość z 17.10)** — `buildTacticalStep` zbiera sloty `reload` paska (bez dodatków) do `TacticalStep.reloadAmmo` (wiersz → `ammoId` z `stockSwap`), a `executeDecision` dokłada je do `weapon:reload`. Zapas broni w menu modelu (`BotCombatWeapon.stock`) też idzie z pola przeładowania (`stockOf`). Od 23.10 kule się nie kończą, więc zapas niesie tylko broń na granaty i rakiety — a tej (`pointTarget`) bot w menu nie ma; ścieżka czeka na bota rzucającego granatami. Nowa wiedza paska o przeładowaniu dochodzi do bota tą samą drogą, nie własnym liczeniem zapasu.
- **„Podejście” bota tylko do figury dalej niż na wyciągnięcie ręki (10.10, zaległość z 46c2)** — `buildTacticalStep` (`realtime/bot-combat.ts`) znaczy figurę `adjacent`, gdy `reachMetresBetweenTokens` ≤ `CPRED_MELEE_REACH_M` (ta sama miara co Pochwycenie i łup). `availableBotCombatActions` pomija „podejście”, gdy **każda** widoczna figura jest `adjacent`, a prompt dopisuje przy niej „tuż obok ciebie”. Enum celu jest wspólny dla ataku, podejścia i odwrotu, więc sąsiad zostaje w menu; wybrany do podejścia dostaje odmowę serwera `ALREADY_IN_PLACE` i jedną poprawkę. **Pas w poprawce to `outcome: 'pass'`** (ślad z `refusal` i `retried`, wynik tury `pass`); `refused` zostaje dla dwóch odmów i dla modelu, który nie oddał decyzji.
- **Każde żądanie AI idzie przez bramę kampanii (04.10, etap 44d)** — `ctx.ai` to `AiAccess` (`src/ai/access.ts`), nie `AiGateway`: kod gry woła `campaignAi(deps, campaignId)` albo `socketAi(deps, socket)` (`realtime/ai.ts`) i dostaje `CampaignAi` z tym samym API (`streamChat`, `searchRules`, `indexDocuments`, `countTokens`, …). Bez prawa do AI żądanie nie wychodzi: strumień oddaje `{ type: 'error', code: 'AI_UNAVAILABLE', detail: <zdanie powodu> }`, RAG — porażkę o tym samym kodzie, `getStatus().available` jest `false` z `reason` (`offline`, `busy`, `no-consent`, `sharing-off`, od etapu 90 `session-off`; `owner-absent` zniknął 29.10). Utrata prawa w trakcie strumienia przerywa go tym samym zdarzeniem (tura bota wraca do MG jak przy padzie gatewaya). Brama przepuszcza wyłącznie kolekcje RAG tej kampanii (`campaign:<id>`, `journal:<id>`) i `rulebook`. Prawo, dzierżawa i przełącznik żyją w pamięci; po zmianie sesji, zgody albo kampanii woła się `ctx.ai.refresh()` (start/koniec sesji, nowa kampania, decyzja, blokada konta). Po `ctx.ai.gateway` sięga tylko zdrowie gatewaya — test „jedna brama” w `ai-access.test.ts` wywraca każde inne użycie. Zdanie o odmowie: `aiAccessReasonText` (shared), u klienta `aiUnavailableMessage` (`ai-status.ts`).
- **Własny limit `AI_REQUEST_TIMEOUT_MS` to zdarzenie `AI_TIMEOUT`, nie wyjątek (01.10, #46)** — `streamChat` bez sygnału wołającego (dziś „Graj turę”) oddaje `{ type: 'error', code: 'AI_TIMEOUT', detail: '120 s' }`, także gdy nagłówki nie przyszły w limicie; `botFailureText` mówi „Model nie odpowiedział w 120 s — zagraj tę turę ręką albo kliknij „Graj turę” jeszcze raz.”. Wołający z **własnym** sygnałem (rozmowa bota, dziennik, screamsheet) dostaje przerwanie dalej wyjątkiem i rozpoznaje je po `signal.aborted`.
- **Zerwany strumień SSE to zdarzenie `AI_UNREACHABLE`, nie wyjątek (29.09, #35)** — `AiGateway.streamChat` łapie błąd pętli `parseSse`; wyjątek leci dalej tylko przy przerwanym sygnale (stop MG, limit czasu — wołający rozpoznają je po `signal.aborted`). Kod odmowy „Graj turę” zamienia na zdanie `botTurnErrorText` (`socket/bots.ts`); nowy przycisk bota, który pokazuje odmowę gniazda, bierze zdanie stamtąd, nie gołe `ack.error`.
- **Odpowiedź na kartę propozycji bota bierze blokadę przed pierwszym `await` (26.09, #20)** — `proposalsInFlight` w `realtime/bot-actions.ts`: drugi klik w trakcie zatwierdzania dostaje `PROPOSAL_ALREADY_RESOLVED`, zanim przeczyta kartę. Nowe zdarzenie, które wykonuje coś i dopiero potem zapisuje „zrobione", trzyma tę samą kolejność.
- **Zdanie o nieudanym pytaniu do modelu daje `botFailureText(kod, powód)` (26.09, #21)** — `realtime/bot-runtime.ts`: `AI_UNREACHABLE` = brak połączenia, `AI_UNAVAILABLE` (503: pełna kolejka, model się ładuje) = „zajęty, spróbuj za chwilę" z powodem od gatewaya (`fastApiDetail` wyjmuje go z `{"detail": …}`). Nie wpisuj jednego zdania na oba kody.
- **Bot mówi do postaci, nie do konta (01.10, #45; zastępuje umowę z 24.09)** — wiersze gracza nosi imię postaci (umowa w `czat`), więc `relationForSpeaker` nie oddaje już `speakerName`, a `relationPromptLines` nie dokleja „na czacie podpisuje się…” (`BOT_PROMPT_VERSION` 5). Lista „przy stole” pomija konta z postacią, szept bota idzie do postaci. Notatkę relacji MG pisze do bota w drugiej osobie.
- **Reindeks RAG-u** — `knowledge:reindex`/`journal:reindex` rozsyłają **odświeżone wpisy** (`*:upsert` do pokoju MG), nie sam status: chip „nieaktualny" siedzi na wierszu. Status licz raz, wpisy czytaj z bazy **po** `markIndexed`.

---

### Silnik i próbkowanie (11.12, etap 83a)

`GATEWAY_ENGINE` przełącza nadzorowany proces: `basalt serve --config <plik pisany przez gateway>`
albo `llama-server` z argumentami jak dotąd. Oba mówią `/v1/chat/completions`, `/tokenize`,
`/props` i `timings` w kształcie llama.cpp, więc `llama_client.py` jest wspólny; różnią się
gotowością (Basalt: 200 z `"loaded": false` w trakcie wczytywania) i drzewem procesów (Basalt
zamyka się `taskkill /T`). Budżet myślenia jedzie trzema polami (`reasoning_budget`,
`thinking_budget_tokens`, `reasoning_budget_tokens` — tę ostatnią czyta Basalt).

Próbkowanie wypowiedzi NPC-a (0,6 / `top_p` 0,8 / `top_k` 20 / `presence_penalty` 1,5) wynika
z porównania na tych samych rozmowach (README gatewaya): przy niższej karze Qwen4 zaczynał
mówić za postać gracza („Lena:”). Kara za obecność **nie** idzie do decyzji JSON — powtarzalne
klucze i cudzysłowy to tokeny, które musi powtarzać. Boty zapisane z dawną 0,85 przestawiła
migracja danych `20261211110000_bot_npc_temperature` (NPC i towarzysz; ręczna wartość zostaje).

### Relacja: postać, konto i ton (24.09) — cofnięte 30.09, #45

**MG cofnął tę decyzję 30.09 (sesja T6b), poprawka #45 weszła 01.10:** wypowiedź gracza jest podpisana postacią, którą mówi — na czacie, w historii bota i w transkrypcie kronikarza; dopisek „na czacie podpisuje się…” zniknął z promptu. Opis niżej to historia (stan kodu 24.09–30.09).

Historia czatu podpisuje gracza nazwą **konta** („Tester”), a relacja zna imię **postaci**
(„Oględziny Stym”). Bez połączenia 27B mówił do gracza o jego własnej postaci jak o kimś obok.
`relationForSpeaker` zwraca więc `speakerName`, a `relationPromptLines` dokleja „(na czacie
podpisuje się „X” — to ta sama osoba)”, gdy podpis różni się od imienia. Kotwica
(`buildRoleAnchor`) mówi „Twoje nastawienie do postaci X: <etykieta> — okazujesz jej
życzliwość / niechęć”: etykiety ±3 są rzeczownikami, więc stoją po dwukropku, a kierunek tonu
jest dopisany, bo sama etykieta „oddany przyjaciel” przegrywała z wrogą historią czatu.

### Reindeks RAG-u (dziennik, baza wiedzy)

`knowledge:reindex` i `journal:reindex` **rozsyłają odświeżone wpisy**, nie tylko status indeksu.
Chip „⟳ nieaktualny" siedzi na **wierszu**, a nie w nagłówku, więc sam `KnowledgeIndexStatus`
w acku zdejmuje licznik „czeka na indeks" i zostawia czerwone chipy aż do przeładowania strony.
Klient obsługuje `knowledge:upsert`/`journal:upsert` od 19b, więc wystarczy je wysłać do pokoju
MG. Dwie rzeczy, które łatwo zrobić źle: status licz **raz** dla całej paczki (`emitUpsert`
liczyłby go per wpis, czyli N zapytań pod rząd), a wpisy czytaj z bazy **po** `markIndexed` —
doklejenie `stale: false` do kopii sprzed zapisu wysyła wiersz z `indexedAt: null`.

## dane — Kompendium, parsery, dane podręcznika

- **Optyka do ciemności: wpisy domowe i poprawki katalogu w `optics.ts`, nie w `data/private` (13.12, etap 85)** — `CPRED_OPTICS_COMPENDIUM_FILE` dokłada `loadCompendium` obok danych grupy (nie do próbki), jak farmaceutyki; `withCpredOptics` zmienia wpisy z importu (nazwa i opis celownika noktowizyjnego, drugi celownik Starshota), bo plik importera nadpisałby każdą ręczną poprawkę. Wołany **przed** `cpredScaleCatalogPrices`, więc ceny są w skali podręcznika. Broń z DLC spoza importera ma własny plik w `data/private/cpred/compendium/` (`weapons-gunmas.json`) — loader czyta wszystkie `*.json`. Próbka ma `attachment.sample-thermal-sight` do testów.
- **Zakładka Kompendium to półka, nie kategoria (24.10, „Używki i leki”)** — `COMPENDIUM_SHELVES` i `shelfOf` w `compendiumStore.ts`; nową półkę z istniejącej kategorii dokłada się tam, bez ruszania danych i serwera.
- **Półka „Elektronika” w sklepie kreatora (10.10)** — `GearEntry.electronics`, czytane przez `isElectronicsGear` (dek z gniazdami liczy się sam). Flagę ustawia `parse-gear.py` po nazwie z listy `ELECTRONICS` — nowa elektronika z podręcznika idzie na tę listę, rzecz domowa MG dostaje checkbox w edytorze. Pole czyta tylko `GearStep` w kreatorze.
- **Opis wpisu kompendium ma do 2000 znaków (10.10)** — `COMPENDIUM_DESCRIPTION_MAX_LENGTH` w `compendium.ts` i `DESCRIPTION_MAX` w `parse-manual.py`, `parse-gear.py`, `parse-netrunning.py` zmieniają się razem; pole „Opis” w edytorze czyta stałą. Podstawowy wpis broni (`base_weapon_entries`) bierze opis swojego typu.
- **Ceny w JSON-ach kompendium zostają cenami podręcznika (10.10, etap 47a)** — cennik domowy nakłada się przy wczytaniu, nie w danych; importer nadpisałby każdą ręczną zmianę. Zmiana cennika = `pricing.ts`, nie `data/private`. Wyjątki od reguły pasm (dziś Komputer) — po id w `DURABLE_GEAR_IDS`.
- **Zrzut podręcznika odzyskuje inicjały nagłówków (03.10, #78)** — `dropLetterSpaced` (`tools/rulebook/build-manual.mjs`) zostawia wielkie litery z końca rozstrzelonego ciągu małych liter, gdy z wyrazem za nimi tworzą wyraz (`capsJoinable`: korpus albo odmiana, a reszta nie pada w żadnym zdaniu małymi literami — `LOWER_VOCAB`). Po każdej zmianie skryptu: przebudowa do katalogu tymczasowego, `diff -r` z obecnym zrzutem, wszystkie parsery na nowym zrzucie z porównaniem `data/private/cpred` i reindeks RAG („Zasady” → „Zaindeksuj ponownie”). Śródtytuły w parserach szukaj z `\s*` między inicjałem a resztą („A GRESORZY” → „AGRESORZY”).
- **Typ broni bez wiersza w tabeli podręcznika też ma wpis (27.09, #17/#18)** — `base_weapon_entries` (`parse-manual.py`) daje Bijatyce i Sztukom walki wpis za 0 ed (`UNARMED_TYPES`), a typom z `weaponTypesExtra` wpis, gdy override podaje `cost`; broń rzucana bez magazynka dostaje `magazine: 1` (granat kupuje się na sztuki). Cena granatu stoi w prywatnym `manual-overrides.json`.
- **Kompendium to `data/private` ALBO próbka, nigdy obie (26.09, #5)** — `loadCompendium` czyta `data/private/cpred/compendium`, a `sample.json` z `data/public` tylko wtedy, gdy prywatny katalog nie dał ani jednego pliku danych. Testy serwera jadą na próbce (`fixtures/no-private-data`); coś, co ma działać przy stole, nie może zakładać wpisów próbki. Zjazd na próbkę loguje się **raz przy starcie** (Z1): nowy plik, który pisze import podręcznika, ładuje się w `loadCpredRegistry` przez `load(nazwa, true)`, inaczej jego brak przejdzie po cichu.
- **Nowe pole typu broni idzie w TRZY miejsca**: `CpredWeaponTypeInput`, `manual-overrides.json` **i** biała lista `schema_fields` w `parse-manual.py`. Pominięta lista wycina pole po cichu (tak zginęły `explosive`, `ammoPatterns`, a potem `thrown`, `maxRangeM`, `ammoIds`); od 04.09 parser ostrzega o każdym wyciętym polu.
- **Nowe pole typu broni** — dopisz je **razem** do `CpredWeaponTypeInput` i do białej listy `schema_fields` w `tools/import/parse-manual.py`; pominięta lista wycina pole po cichu (tak zginęły `explosive` i `ammoPatterns`).

---

**Zakładka Kompendium to półka klienta, nie kategoria danych (24.10).** Narkotyki, alkohol
i fiolki trucizny zostają w danych wpisami `gear` (importer, sklep, kreator, skrzynie i serwer
czytają je jak dotąd), a panel odkłada je na półkę „Używki i leki” przez `shelfOf` →
`cpredIsChemEntry` (`drugs.ts`: wpis z `compendiumIds` albo nazwa). Nowy narkotyk czy fiolka
trafia na półkę sam, gdy ma wiersz w `CPRED_DRUGS` / `CPRED_BLADE_TOXINS`. Farmaceutyki są
wpisami od 24.10 (zasada domowa): `CPRED_PHARMA_COMPENDIUM_FILE` z `pharma.ts` dokłada
`loadCompendium` obok danych z `data/private` (nie do próbki), a `purchasedSheetRow` daje z nich
wiersz z `consumable` — tę samą dawkę, którą wytwarza Medyk. Dawkę bez `consumable` (półka
handlarza) rozpoznaje `cpredPharmaOfRow` po wpisie, nigdy po nazwie. Nowa kategoria
w `COMPENDIUM_CATEGORIES` dostaje półkę automatycznie.

**Nowe pole typu broni dopisuje się w TRZECH miejscach, nie w dwóch (04.09).** Do
`CpredWeaponTypeInput`, do wpisu w `manual-overrides.json` — **i do białej listy `schema_fields`
w `tools/import/parse-manual.py`**. Ta lista tnie przy zapisie wszystko, czego na niej nie ma,
i robi to po cichu: tak zginęły najpierw `explosive` i `ammoPatterns`, a potem `thrown`,
`maxRangeM` oraz `ammoIds` — granat przestał być „rzucany" i latał bez zasięgu
maksymalnego, a miotacz ognia przyjmował cudzy śrut. Od 04.09 parser **mówi o tym na głos**:
każde pole spoza listy (poza `cost`, `costCategory` i `features`, które jadą do wpisu
kupowalnego) wychodzi jako ostrzeżenie importu. Ostrzeżenia czyta się przy każdym
`python tools/import/parse-manual.py`.

**Pole typu broni musi trafić na białą listę importera.** `tools/import/parse-manual.py`
zapisuje `weapon-types.json` przez filtr `schema_fields` — zbiór nazw pól, które przechodzą.
Pole spoza zbioru ginie **po cichu**, także wtedy, gdy dopisał je `manual-overrides.json`.
Kosztowało to całą mechanikę obszaru: `explosive` (Granatnik, Wyrzutnia rakiet) i `ammoPatterns`
(dobór naboi do broni) były w overrides od początku, a filtr wycinał je przy każdym imporcie,
więc w kampanii nic nie wybuchało i żaden nabój nie pasował do żadnej broni — mimo gotowego
kodu z etapów 16d i 16g i mimo testów, które przechodziły na **publicznej** próbce
(`data/public/.../sample.json` ma `explosive`). Dokładając pole do `CpredWeaponTypeInput`
w `shared/src/systems/cpred/compendium.ts`, dołóż je **w tej samej zmianie** do `schema_fields`.

## kopie — Kopie zapasowe, eksport i import

- **Ciepło figury w paczce i wzorcu (29.11, etap 75b)** — `Token.heat` jedzie w `exportScene` (`archive.ts`, `select`) i wraca przez `sanitizeHeatLevel` (zła wartość — `null`, czyli „samo”); wzorzec sceny czyta `figures[].heat` (`readSceneTemplate`, `SceneTemplateFigure.heat`), `instantiateSceneTemplate` pisze je w figurę, a kopia figury (`token:duplicate`) i przenosiny drużyny (`bringPartyToScene`) je przenoszą. „Fabryka dronów”: prototyp „Sowa” `"heat": "cold"`. Test: `archive-package.test.ts`, `scene-templates.test.ts`.
- **Pościg w paczce: pasy, rola, auto kadru, autopilot i zamiary aut (20.11, etap 72f1)** — `SCENE_COLUMNS` niesie `chaseLanes`, `chaseRole`, `chaseAnchorId`, `chaseAutopilot`, a `sceneVehicles` — `intent`, `intentTargetId`, `intentGapSq`. Id w nich wskazują **inne auto tej sceny**, więc `insertScene` przepina je drugim przebiegiem po postawieniu wszystkich aut (`placedIds`): zamiar, którego cel nie wjechał, zostaje „Ręcznie”, auto kadru bez auta — `null`. Pojedyncza scena w innej kampanii (bez aut) wjeżdża z pasami i rolą, bez zamiarów. Nowa kolumna pościgu wskazująca auto — ten sam drugi przebieg.
- **Przeszkody pościgu nie jadą w paczkach ani kopiach (31.10, etap 65e)** — `ChaseObstacle` to chwilowy stan walki (dryfuje co rundę, czeka na kierowcę), więc `exportScene` go nie pisze, a cofnięcie kampanii zdejmuje go kaskadą sceny. `chase → map` w `settleChaseAfterSceneChange` kasuje przeszkody sceny. Gdyby MG chciał je zachowywać — eksport obok `sceneVehicles`, z `blockingId` przez mapę id aut.
- **Auta na scenie pościgu jadą tylko z kampanią (30.10, etap 65b)** — `exportScene` pisze `sceneVehicles` (z id) i fotele figur (`sceneVehicleId`, `vehicleSeat`), a `insertScene` wstawia auta **przed** figurami tylko z `options.vehicleId` (wczytanie kampanii; id aut przez `claim`). Pojedyncza scena w innej kampanii wjeżdża bez aut, figury bez foteli. Kolumny pościgu sceny (`kind`, `chase*`) są w `SCENE_COLUMNS`.
- **Pojazdy jadą w paczce karty i kampanii (30.10, etap 65a)** — `exportVehicles`/`importVehicles`/`remapFleetVehicles` w `server/src/vehicles.ts`: karta niesie swoje pojazdy (`CharacterArchive.vehicles`) i po wczytaniu przepina Tabor na nowe id; kampania nadaje id z góry (`claim`, więc `remap` przepisuje `vehicleId` w `data`), a `clearCampaignContent` kasuje `Vehicle`. Wiersz „Pojazd” bez pojazdu w pliku dostaje go przy starcie serwera (`backfillFleetVehicles`) albo przy następnym zapisie Taboru.
- **Rejestr PD w paczce niesie `revert` i `undoneAt` (24.10, zaległość)** — `exportCharacter` pisze w `advancement` zmianę wiersza jako obiekt i chwilę cofnięcia, a oba wczytania (karta w `archive.ts`, kampania i cofnięcie w `archive-campaign.ts`) czytają je jednym `advancementUndoColumns`. Brak pól (plik sprzed 24.10) = wiersz „nie pamięta” (`UNDO_UNKNOWN`). Nowa kolumna `AdvancementEntry`, którą MG ma zachować po kopii, idzie do eksportu **i** do `advancementUndoColumns`.
- **Zbieracz `uploads-gc` rusza tylko katalogi kampanii, które baza zna (24.10, zaległość z 18.10)** — `sweptDirectories` filtruje `campaigns/<id>` po wierszach `Campaign`, a przy bazie bez żadnej kampanii nie ogląda nic (także płaskich katalogów sprzed 44b). Usunięcie kampanii kasuje jej katalog samo (trasa MG, panel administratora, cofnięcie), więc katalog bez wiersza to zła albo pusta baza, nie sieroty.
- **Odtworzenie kopii podmienia bazę jednym `rename` (24.10, zaległość z 18.10)** — `restoreSnapshot` kopiuje `db.sqlite` do `<baza>.restoring` obok bazy, dopiero potem kasuje `-wal`/`-shm` i przemianowuje. Przerwane kopiowanie zostawia starą bazę z jej WAL-em; nowy krok, który pisze w miejscu żywej bazy, idzie tą samą drogą.
- **Zgłoszenie karty przez gracza to karta czatu `cardsubmission` + poczekalnia na dysku (22.10, 57c)** — `POST /api/archive/submissions` (tylko `PLAYER`, `COMBAT_LOCKED`, jedno otwarte na gracza) rozpakowuje paczkę do `<CARD_SUBMISSIONS_DIR>/<id>/` (`card-submissions.ts`, domyślnie `data/private/submissions`, w testach katalog tymczasowy) — **nie** do `uploads/`. MG rozstrzyga `POST …/:messageId/respond` (`accept` = `importCharacter` z `ownerId` gracza i `playReady: true`, `refuse` = katalog schodzi); podgląd portretu idzie trasą `…/:id/portrait`. Termin (`CARD_SUBMISSION_TTL_HOURS`) stoi w pliku i na karcie; „Czeka na MG” liczy kartę z czatu (rodzaj `card`). Nowa prośba gracza z plikiem — ten sam wzór, nie stan w pamięci.
- **Sklep, bot i karty graczy to rodzaje paczki `shop` / `bot` / `characters` (22.10, 57c)** — `archive-items.ts` (eksport i import), trasy `GET /api/archive/{shop,bot}/:id` i `/api/archive/players`, wczytanie tym samym `POST /api/archive/import`. **Bot i jego relacje wskazują karty po imieniu** (`matchArchiveName`, tylko jednoznacznie) — id kart w innej kampanii są inne. Sklep wchodzi zamknięty, bot nieaktywny i bez sceny. `/api/archive/character/:id` jest od 57c dla MG kampanii **i właściciela karty** (cudza = 404). Nowy rodzaj paczki: wpis w `ARCHIVE_KINDS` + etykieta, gałąź w `POST /api/archive/import` i `KIND_DONE` u klienta.
- **Kopie kampanii to rozłożone paczki 57a (22.10, 57b)** — `CampaignCopies` (`campaign-copies.ts`, `ctx.copies`, brak = proces bez kopii): `<BACKUP_DIR>/campaigns/<id>/copy-RRRRMMDD-GGMMSS-mmm-<powód>/` z `manifest.json` (+ `copy`: powód, chwila, start sesji), `data.json` (bez czatu, **z walkami** — `includeCombat`) i `files/` jako dowiązania. Katalog powstaje jako `.partial`, manifest pisze się ostatni. Wyzwalacze: `startSession` (odczyt **przed** Stopem i Szczęściem, zapis w tle), `endSession` (każda droga końca), `sweepSessions` → `tick` co `BACKUP_CAMPAIGN_INTERVAL_MINUTES`. Rotacja `planCampaignCopyRotation`: kopie jednej sesji = jedna pozycja. Błąd → dziennik i `archive:copy-failed` do `gmRoom`; zapis → `archive:copies`.
- **Cofnięcie = `importCampaign` w trybie `replace` (22.10, 57b)** — `campaign-rollback.ts`: kopia bezpieczeństwa (`rollback`), bieżąca zawartość jako nowa kampania „(przed cofnięciem DD.MM)” (droga 57a, grafiki dowiązane), potem kopia **pod tymi samymi id** w jednej transakcji: `clearCampaignContent` (lista modeli — **nowy model z `campaignId` dopisz też tam**), wskazania czatu na sceny i boty przez tabelę tymczasową, karty z `revision` wyższą od bieżącej (#49). Po cofnięciu trasa zrzuca pamięć procesu (`dropExplorationCache`, `releaseSceneTargets`, `forgetCampaignUndo`) i przesadza gniazda MG (`reseatCampaignGms`) — bez `campaign:switch`.
- **„Usuń kampanię” MG (22.10, 57b)** — `DELETE /api/campaigns/:id { confirm }`, rejestrowana po gniazdach (`registerCampaignDeleteRoute`). Najpierw własność (cudza = 404, także bez ciała), potem `SESSION_ACTIVE`, `CAMPAIGN_OPEN`, `CONFIRM_MISMATCH` (`confirmsCampaignName`). Odchodzą gracze tylko tej kampanii (jak przy usunięciu konta MG); kopie kampanii zostają w `BACKUP_DIR`.
- **Paczka ZIP i jedno „Wczytaj z pliku…” (22.10, 57a)** — pobranie karty, sceny i kampanii oddaje paczkę (`sendArchivePackage` w `archive-package.ts`: `manifest.json` z `entries` — ścieżka, adres, bajty, SHA-256 — `data.json`, `files/<katalog>/<plik>`); wczytanie to **trasa** `POST /api/archive/import` (multipart, `ARCHIVE_IMPORT_PATH`), zdarzeń `archive:character`/`archive:scene` już nie ma. Paczka idzie przez `stageArchiveUpload` (zip slip, zip bomb, lista i skrót z manifestu — czyste reguły w `shared/archive.ts`) do katalogu tymczasowego, potem `placeStagedFiles` → `rewriteUploadUrls` → `localizeArchiveUploads` (stary JSON z 33 idzie tą samą trasą, bez grafik). Grafiki wybiera `UPLOAD_URL_PATTERN` z danych — nowa kolumna z adresem pliku jedzie sama, wspólne `/uploads/art/` nie jadą.
- **Wczytanie kampanii = nowa kampania, mapa id z góry (22.10, 57a)** — `importCampaign` (`archive-campaign.ts`) nadaje każdemu wierszowi nowe id **przed** zapisem (`newRowId`), klucze obce przepisuje wprost, a id w kolumnach JSON — jedno głębokie `makeRemap` (napis równy id, cuid w tekście, JSON zapisany tekstem; liczbowe `wallId` drzwi Sieci ma własną mapę). Całość w jednej transakcji, grafiki do `uploads/campaigns/<nowe id>` przed nią (sprzątane, gdy padnie). **Nowy model z `campaignId` dopisz do `exportCampaign` i `importCampaign` albo do `CAMPAIGN_ARCHIVE_OMITTED` z powodem**; nowe **liczbowe** id w JSON-ie potrzebuje własnej mapy jak `wallId`. Czat, walki, przebiegi Sieci, członkowie i szkice kreatora nie wjeżdżają; wiedza i dziennik tracą `indexedDigest`.
- **„Czeka na gracza” (22.10, 57a)** — karta z pliku, której gracza nie ma w kampanii: `Character.pendingOwnerName` (+ `pendingOwnerId` **tylko** gracza kampanii tego samego MG — `knownPlayers`; id gracza innego MG to przeciek w teście izolacji). Każde `ownerId` w `character:update` (także „NPC”) czyści obie kolumny. Przypisanie: pasek `PendingOwnerStrip` pod belką karty MG albo `Invitation.characterId` przy „Nowy gracz” (`POST …/invitations { characterId }`; wejście z linku przypisuje kartę i przenosi figury — `registerJoinRoutes` dostaje gniazda funkcją `late.deps`).
- **„Backup" znaczy Wsparcie (30c), nie kopię zapasową** — kopie to `snapshot` (`snapshots.ts`, `archive:list`/`archive:snapshot`), pliki wymiany to `archive` (`shared/src/archive.ts`, `ArchivePanel.tsx`). Słowa „backup" nie używa się na nic poza Zdolnością Roli.
- **Kopia bazy to `VACUUM INTO`, nigdy `copyFile`** — WAL trzyma świeży stan obok `.db`. `vacuumInto` otwiera bazę drugim, tylko-do-odczytu połączeniem; ten sam kod chodzi przy działającym serwerze i przy zatrzymanym.
- **`uploads/` w kopii to twarde dowiązania** (`linkTree`, z ucieczką do `copyFile`) — bezpieczne **wyłącznie** dlatego, że plik uploadu jest niezmienny. Zapis w miejscu = zamiana dowiązań na kopie.
- **Rotacja liczy się z NAZW katalogów**, nie z czasu pliku (`planSnapshotRotation`); **nazwa spoza schematu nie ginie nigdy** — to furtka na kopię „na zawsze" i dla `przed-przywroceniem-*`.
- **Eksport = wiersze z wypisanymi kolumnami, nie widoki** (widok gubi prawdziwą nazwę żetonu); kolumny JSON-owe jadą jako prawdziwy JSON. **Import normalizuje przez `parseCharacterData`, więc round-trip NIE jest bajt w bajt** — nic nie ginie, dochodzą domyślne pola.
- **Import nigdy nie odtwarza cudzych id**, ale swoje utrzymuje: `ownerId`/`characterId` przeżywają po sprawdzeniu w bazie (`survivingIds`), reszta → `null` plus zdanie w `note`. `MapDrawing.authorId` przejmuje ten, kto stawia scenę.
- **Nazwa pliku w `Content-Disposition` musi być ASCII** — `archiveContentDisposition` składa ogonki i dokłada `filename*=UTF-8''…`. Polski znak wprost w `filename` to 500, nie brzydka nazwa.
- **`ServerConfig.backups` jest opcjonalne i to jest wyłącznik kopii** — brak sekcji znaczy „ten proces kopii nie robi"; tak stoją wszystkie 54 zestawy testów dymnych, bez zmian w ich konfiguracjach.

---

**„Backup" w tym repozytorium znaczy Wsparcie, nie kopię zapasową (05.09).**
`realtime/backup.ts`, `characterBackupCallEvent` i `BackupPanel.tsx` to Zdolność Roli **Wsparcie**
z etapu 30c — wezwanie posiłków na mapę. Kopie zapasowe nazywają się `snapshot` (praca na dysku:
`snapshots.ts`, zdarzenia `archive:list` / `archive:snapshot`), a pliki wymiany — `archive`
(`shared/src/archive.ts`, `server/src/archive.ts`, `ArchivePanel.tsx`). Nowa rzecz w tym obszarze
dopisuje się do jednej z tych dwóch rodzin; słowa „backup" nie używa się na nic poza Wsparciem.

**Kopia zapasowa nie kopiuje pliku bazy — robi `VACUUM INTO` (05.09).** SQLite w trybie WAL
trzyma część świeżego stanu w pliku `-wal` obok bazy, więc `copyFile` na `.db` w trakcie zapisu
daje kopię niespójną albo starszą, niż wygląda. `vacuumInto` w `snapshots.ts` otwiera bazę
**drugim połączeniem, tylko do odczytu**, i to jest cała sztuczka: ten sam kod chodzi w timerze
przy działającym serwerze i w skrypcie przy zatrzymanym. Nowa droga do kopii woła `vacuumInto`,
nigdy `copyFile`.

**Pliki `uploads/` w kopii to twarde dowiązania, nie kopie — i to zależy od ich niezmienności
(05.09).** `linkTree` dowiązuje każdy plik (z ucieczką do `copyFile`, gdy się nie da), dzięki
czemu trzydzieści osiem samowystarczalnych kopii kosztuje 14 MB grafik **raz**, a nie
trzydzieści osiem razy. Jest to bezpieczne wyłącznie dlatego, że trasy `/api/uploads/*` zapisują
plik raz, pod losową nazwą, i nigdy go nie nadpisują. **Jeśli kiedykolwiek zaczną pisać
w miejscu — dowiązania trzeba zamienić na kopie**, bo inaczej podmiana grafiki zmieni ją we
wszystkich kopiach naraz.

**Rotacja liczy się z NAZW katalogów, nigdy z czasu pliku (05.09).** `planSnapshotRotation`
w `shared/src/archive.ts` sortuje leksykalnie (`snapshot-2026-09-05-1430` — format tak dobrany,
że porządek nazw jest porządkiem czasu) i dobę bierze wprost z nazwy, więc strefa czasowa nie ma
tu nic do rzeczy. **Nazwa spoza schematu nie jest kasowana nigdy** i to jest funkcja, a nie
niedopatrzenie: kopię, która ma przeżyć wszystko, przemianowuje się (`przed-refaktorem`).
Tą samą furtką idą kopie bezpieczeństwa spod `restore` (`przed-przywroceniem-<ISO>`).

**Eksport wypisuje wiersze z wypisanymi kolumnami, import normalizuje (05.09).** Kopia zapasowa
ma być prawdą o bazie, więc `exportCharacter`/`exportScene` **nie** idą przez widoki —
`toTokenView` podmienia nazwę figury na `publicName`, a kopia gubiąca prawdziwą nazwę żetonu nie
jest kopią. Kolumny wypisuje się ręką (nigdy `select` hurtem): nowa kolumna ma tu wymusić
decyzję, czy jedzie. Kolumny JSON-owe (`data`, `statuses`, `combatProfile`…) jadą jako **prawdziwy
JSON**, żeby plik dało się przeczytać w edytorze. W drugą stronę `importCharacter` przepuszcza
kartę przez `parseCharacterData` — ten sam parser, którym czyta ją reszta serwera — więc karta
sprzed etapu 30b wraca z dopisanymi domyślnymi polami. **Round-trip nie jest więc bajt w bajt
i nie ma być**; nic nie ginie, dochodzą wartości domyślne.

**Import nigdy nie odtwarza cudzych id, ale swoje utrzymuje (05.09).** Każdy wiersz z pliku
dostaje nowe `cuid`. Odnośniki do kogoś (`Token.ownerId`, `Token.characterId`) przeżywają
**tylko po sprawdzeniu, że taki wiersz naprawdę stoi w tej kampanii** (`survivingIds`); reszta
schodzi do `null`, a `ArchiveImportResult.note` mówi ile. `MapDrawing.authorId` jest kluczem
obcym z kaskadą i nie może być pusty, więc rysunki przejmuje ten, kto stawia scenę.

**Nazwa pliku w `Content-Disposition` musi być ASCII (05.09).** Nagłówek HTTP jedzie jako
latin-1: „Bezpański" wprost w `filename` wywraca całą odpowiedź (`ERR_INVALID_CHAR`, 500 zamiast
pobrania). `archiveContentDisposition` składa polskie znaki do gołych liter i dokłada prawdziwą
nazwę parametrem `filename*=UTF-8''…` (RFC 5987). Każdy nowy nagłówek z nazwą od użytkownika
idzie tą samą drogą.

**Kopie są sekcją opcjonalną w konfiguracji i to jest ich wyłącznik (05.09).**
`ServerConfig.backups` może nie istnieć — wtedy proces kopii nie robi. Tak stoją wszystkie
54 zestawy testów dymnych, bez ani jednej linijki zmiany w ich konfiguracjach, i tak samo
działa `snapshotPathsFor`. Osobna flaga „wyłącz kopie" byłaby drugim sposobem na to samo.
