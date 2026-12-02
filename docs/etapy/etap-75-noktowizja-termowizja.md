# Etap 75 — Noktowizja i termowizja na mapie (wzorem gier izometrycznych)

Zlecenie MG z 29.11.2026, po dodaniu kary za cel w ciemności (−4 / −1) i noktowizji, która ją
zeruje. Mechanika działa dziś **tylko w rzucie**: posiadacz cyberoka „Widzenie w ciemności/
podczerwieni/UV” widzi w „Fabryce dronów” to samo co reszta — czerń i krąg „po omacku” 4 m
(`darkSightM`). Ten etap daje mu **inny obraz mapy**.

Wzór to taktyczne gry izometryczne (UFO: Enemy Unknown / X-COM, Jagged Alliance 2), a **nie**
filtr na ekranie: noktowizja nie barwi monitora na zielono, tylko zmienia, **które kratki i które
figury widać**, a gra mówi to umownym znakiem — poziomem kratek, punktem na „skanerze”,
ponumerowanym znacznikiem przy krawędzi ekranu.

**Zależności:** 18b (ciemność i maska światła), 18c (pamięć mapy), 45 i „wspólny widok drużyny”
(`Scene.partySight`, 30.10), 70c (oczy przejętej kamery — wzór źródła światła dla jednego widza),
66b (scena „Fabryka dronów”), zmiana z 29.11 (`cpredDarknessModifiers`, `ignoresObscurement`).
Wszystkie ukończone.

## Decyzje MG (29.11)

1. **Zasięg noktowizji: 20 m** (10 kratek „Fabryki dronów”), nie dalej niż własny zasięg wzroku
   figury (`visionRange`).
2. **Zasięg termowizji: dalej — tak jak w dzień**, czyli zwykły zasięg wzroku figury (`visionRange`,
   `null` = bez limitu), ograniczony ścianami.
3. **Bez wspólnego widoku:** obraz noktowizji i termowizji ma **wyłącznie gracz, który prowadzi
   figurę z tą technologią**. Także na scenie z „Gracze dzielą się widokiem” (`partySight`)
   kolega nie widzi ani kratek odsłoniętych noktowizją, ani sygnatur, ani figur widzianych tylko
   dzięki nim.

## Rozstrzygnięcia bez pytań (do słowa MG)

- **Źródło obu trybów:** wiersz chromu `low-light-infrared-uv` (`chromestats.ts`) dostaje dwie
  nowe flagi, `nightSight` i `thermalSight`, obok `ignoresObscurement`. Kara przy ataku i obraz
  mapy to dwie różne rzeczy, więc nie czytają jednej flagi. Przyszłe gogle albo hełm to nowy
  wiersz z tymi flagami (kompendium nie ma dziś samej termowizji — `POMYSLY.md`).
- **Celownik noktowizyjny (dodatek broni, także wbudowany jak w Midnight Defenderze) nie zmienia
  mapy.** Działa przy jednym strzale, więc zostaje przy zerowaniu kary w rzucie (stan z 29.11).
  „Wizjer” przy celowaniu — `POMYSLY.md`.
- **Tylko scena Dynamiczna i ciemna** (`usesDarkness`). Na jasnej scenie oba tryby nic nie
  zmieniają, bo wszystko w polu widzenia i tak widać.
- **Bez przełącznika w belce.** Oba tryby działają naraz i same: noktowizja do 20 m odsłania teren
  i figury, termowizja dalej pokazuje sygnatury. Najmniej kontrolek, zgodnie z gustem MG
  (`vtt_minimal_settings`). Przełącznik dopiero, gdyby obraz okazał się za gęsty przy stole.
- **Noktowizja to nie światło.** Nie rusza `lightLevelForRules` (rzut liczy prawdziwe światło),
  nie oświetla nikogo innym i nie zdradza figury. To źródło półmroku **dla jednego widza**, jak
  krąg „po omacku” (`darkSightSources`) i oczy kamery (`borrowedDarkSightSources`).
- **Pamięć mapy:** kratki odsłonięte noktowizją trafiają do **własnej** pamięci gracza
  (`PlayerExploration` konta), **nigdy do pamięci drużyny** — wynika to z decyzji 3.
- **Drzwi i planer marszu** widzą przez noktowizję (to oko ciała, nie kamera): drzwi w 20 m
  w ciemności da się otworzyć, a planer omija to, co noktowizja pokazała.
- **NPC-e i boty patrzą jak dotąd** (`tokenSightFor` bez zmian). Dron i wróg z cyberokiem widzący
  w ciemności — `POMYSLY.md`.
- **Szyba przepuszcza termowizję** tak jak wzrok w ciemności (reguła „firanki” jest wyłączona na
  ciemnej scenie). Realistyczne „szkło zatrzymuje podczerwień” — `POMYSLY.md`.
- **Ciepło figury** to rzecz rdzenia, nie CP RED (każdy system może mieć termowizję): `Token.heat`
  (`null` = samo, `cold`, `warm`, `hot`). „Samo” czyta `glyph`: `camera` zimna; `drone`,
  `ground-drone`, `turret` i figura z kartą ciepłe; pojemnik zimny; goła figura bez karty i bez
  ikony ciepła. MG zmienia to w menu figury, wzorzec — polem `figures[].heat`.
- **Znaczek gogli** przy podstawce widzi tylko właściciel figury i MG (decyzja 3: obraz jest
  prywatny; drużyna wie, kto ma cyberoko, z kart postaci).
- **Sygnatura nie mówi, kto to jest:** bez nazwy, portretu, naklejek i nastawienia (termowizja nie
  rozpoznaje swój / obcy). Niesie tylko pozycję, rozmiar (mały / średni / duży) i ciepło. Id
  sygnatury jest nieprzezroczysty (skrót id figury z sekretem procesu i kontem widza), więc nie da
  się go zestawić z id figur z innych zdarzeń.

## 75a — Noktowizja na mapie

- [x] `shared` (rdzeń): `NIGHT_SIGHT_RANGE_M = 20`, typ `FigureSenses { night: boolean;
      thermal: boolean }`, pole `night?` w `LightMask` (komórki odsłonięte **wyłącznie**
      noktowizją: z noktowizją ≥ półmrok, bez niej ciemno); testy budowy maski.
- [x] `shared` (CP RED): flagi `nightSight` / `thermalSight` w wierszu chromu,
      `cpredChromeSenses(sheet)`, test.
- [x] Serwer: most `realtime/senses.ts` (strona systemu, jak `net-cameras.ts`) — `loadFigureSenses
      (prisma, scene)` → `Map<tokenId, FigureSenses>` z kart figur; `SceneVisionContext.senses`.
- [x] Serwer: `viewerSightFor` dokłada źródło półmroku 20 m (nie dalej niż `visionRange`) dla
      figur, które **widz sam prowadzi** (właściciel figury albo karty — nie figury kolegi
      z `partySight`) i które mają `night`. Wchodzi do oświetlenia widza, drzwi i planera; do
      pamięci drużyny nie (`memoryOf` / `recordSight`).
- [x] Serwer: `concealedFrom` i reszta ukrywania czyta to samo oświetlenie — figura w ciemności
      w 20 m od posiadacza trafia do jego widoku i tylko do jego.
- [x] Klient (`MapRenderer`): komórki `night` w osobnym odcieniu (chłodna, odbarwiona zieleń pod
      tą samą przezroczystością co półmrok), cienka przerywana granica 20 m wokół własnej figury
      przycięta do pola widzenia *(usunięta 02.12, MG)*, znaczek gogli przy podstawce (ikona z darmową licencją
      z `public/icons/`, wpis w `ATTRIBUTION.md`).
- [x] Testy serwera (`vision-senses.test.ts`): posiadacz widzi figurę w ciemności w 15 m, nie
      w 25 m; ten sam gracz bez cyberoka nie widzi; kolega przy `partySight` nie widzi; pamięć
      drużyny bez kratek z noktowizji, pamięć własna z nimi; drzwi w 20 m w ciemności na liście
      otwieranych; lampa ukrytej figury dalej niewidoczna.

## 75b — Termowizja: sygnatury („skaner ruchu”)

- [x] Migracja `Token.heat` (TEXT, `null`); `shared` (rdzeń): `HeatLevel`, `heatOfToken` („samo”
      z `glyph` i karty), `ThermalBlip { id, x, y, size, heat }`; testy.
- [x] Wzorzec sceny: `figures[].heat` (`readSceneTemplate`, `instantiateSceneTemplate`, paczka
      kampanii — umowa `kopie`); **„Fabryka dronów”: prototyp „Sowa” `"heat": "cold"`** (chłodzony,
      widać go tylko noktowizją albo kamerą), notatka MG w scenie.
- [x] Serwer: widz z `thermal` dostaje *(osobnym `thermal:sync` i w zrzucie stanu, nie
      w `vision:sync` — ten nie dochodzi do posiadacza, gdy rusza się cudzy NPC)* listę `blips` — figury ciepłe i gorące
      w polu widzenia **własnych** figur z termowizją (zasięg dzienny, ściany zatrzymują), których
      nie widzi wprost wyłącznie z powodu ciemności. Bez sygnatury: figura ukryta przez MG
      (`hidden`), pod pędzlem MG „ukryj”, zimna, własna drużyny, w fotelu auta (auta i pościg poza etapem).
- [x] Serwer: widz z `thermal` dostaje też `heat: { tokenId, level }[]` figur, które widzi wprost
      (ciepłe i gorące) — pod obwódkę ciepła. Inni widzowie nie dostają ani jednego, ani drugiego.
- [x] Klient: sygnatura jako pulsująca plama (paleta „żelaza”: ciepła pomarańcz, gorąca biel
      z żółtym halo; rozmiar z `size`), rysowana nad zasłoną ciemności jak znaczki drzwi; bez
      pulsu przy `prefers-reduced-motion`. Obwódka ciepła pod podstawką widzianej figury.
- [x] Klient: ostatnia znana pozycja — sygnatura, która znikła z listy, zostawia wyblakłe „?” do
      końca następnej rundy (poza walką 10 s). Liczy klient z tego, co już dostał (nic nowego nie
      wycieka); „?” nie powstaje, gdy w tym miejscu pojawiła się widziana figura.
- [x] MG: „Ciepło” w menu figury (Samo · Zimna · Ciepła · Gorąca, przy „Samo” w nawiasie wynik),
      `token:heat`, tylko MG. *(Zrobione polem „Ciepło” w edytorze figury i łatą `token:update`
      — `TokenPatch.heat`, tylko MG — zamiast osobnego zdarzenia.)*
- [x] Testy serwera: sygnatura ciepłej figury w ciemności poza 20 m i w zasięgu dziennym; brak
      za ścianą, przy `hidden`, pod pędzlem „ukryj”, dla zimnej kamery i „Sowy”; kolega
      z `partySight` nie dostaje `blips` ani `heat`; w sygnaturze nie ma nazwy ani id figury.

## 75c — Pasek wykrytych i gorące ślady

- [x] *(29.11: `map/detected.ts` + `DetectedBar.tsx`; pełny kwadrat — widziany wróg, pusty — sygnatura; najbliższy oczu ma „1”; pusty pasek się nie pokazuje)* Klient: pasek przy prawej krawędzi mapy (czerwone ponumerowane kwadraty jak w X-COM) —
      jeden na każdą widzianą wrogą figurę i każdą sygnaturę; klik centruje kamerę
      (`map/camera.ts`), najechanie podświetla cel na mapie. Pokazuje się **u posiadacza
      termowizji na ciemnej scenie** (pasek dla wszystkich — `POMYSLY.md`).
- [x] *(29.11: migracja `20261129230000_token_hot_until_round`, rdzeń `shared/thermal.ts` + `realtime/heat.ts`; wrak: 3 rundy gorący po bieżącej, 3 ciepły, potem zimny; poza walką strzał nie grzeje)* Migracja `Token.hotUntilRound` (INT, `null`): strzał z broni palnej podgrzewa strzelca do
      `hot` do końca następnej rundy; maszyna (dron, wieżyczka) zniszczona do 0 PW jest gorącym
      wrakiem przez 3 rundy, potem ciepła, potem zimna. Koniec walki czyści pole. Zasady są
      w rdzeniu (runda, PW figury), CP RED tylko woła „strzał oddany” z `attack:roll`.
- [x] *(`vision-thermal.test.ts` › „gorące ślady”)* Testy serwera: strzelec w ciemności daje gorącą sygnaturę w tej i następnej rundzie;
      wrak stygnie runda po rundzie; koniec walki czyści.

## 75d — „Stoisz w świetle”, oględziny i rozegranie

> **02.12.2026: „Stoisz w świetle” wycofane na życzenie MG** — elipsa pod figurą i `standingLight` usunięte z kodu i testów.

- [x] *(29.11: `VisionSyncBroadcast.standingLight` z lampami widocznymi dla widza — lampa ukrytej figury się nie liczy, żeby nie zdradzać czatownika; elipsa pod stopami od brzegu oprawy, bo podstawka ginie pod portretem)* Klient: figura, którą gracz prowadzi, na ciemnej scenie ma obwódkę podstawki wg światła
      w jej punkcie (jasno — żółta, półmrok — przygaszona, ciemno — brak). Dostaje ją tylko
      właściciel; poziom liczy serwer (`lightLevelForRules` w punkcie figury), wysyła go w jej
      widoku tylko jemu.
- [x] *(29.11: 6 testów, ~30 s; Szerszeń przeniesiony 16 m przed Iskrę, „Sowa” i ciepły Strażnik 36 m; podsłuch ramek Marka)* E2E `53-wzrok/t75-noktowizja` (dwie sesje graczy + MG na „Fabryce dronów”): posiadacz
      widzi Szerszenia w 20 m i sygnatury dalej, kolega przy `partySight` — nie; „Sowa” bez
      sygnatury. Skrót `@szybkie` (bez LLM).
- [x] *(29.11: tymczasowy spec E2E — Ola posiadaczka w Firefoksie, Marek w Chromium, MG w Chromium)* Oględziny w **Firefoksie** (Playwright MCP) i Chromium — skrypt `playwright` z dwoma
      kontekstami (posiadacz i kolega obok siebie); zrzuty kratek noktowizji, sygnatur, „?”,
      paska i obwódki.
- [x] *(29.11: Kowal (Solo, Firefox) klikami w Eksploracji, Iskra bez cyberoka przy bramie; starcia kończył MG — bez strzelania; uwagi w `zaleglosci.md`)* Rozegranie „Fabryki dronów” bojowcem z cyberokiem od dolnej bramy do lądowiska Sowy;
      znaleziska do `zaleglosci.md`.

## Kryteria ukończenia

- [x] Gracz, którego postać ma cyberoko „Widzenie w ciemności/podczerwieni/UV”, na ciemnej scenie
      widzi teren i figury do 20 m (odrębnym odcieniem kratek), a ciepłe figury dalej jako
      sygnatury bez nazwy; drugi gracz — także przy wspólnym widoku drużyny — widzi tylko to, co
      przed etapem.
- [x] Żadna dana z noktowizji ani termowizji nie trafia do gniazda innego widza ani do pamięci
      drużyny (testy serwera, podgląd ruchu w narzędziach przeglądarki kolegi).
- [x] „Sowa” w „Fabryce dronów” nie daje sygnatury; kamery są zimne; Szerszenie i Pająki ciepłe.
- [x] Pasek wykrytych centruje kamerę; ślady ciepła stygną runda po rundzie.
- [x] Testy `shared` i serwera, E2E `t75-noktowizja`, oględziny w Firefoksie i Chromium.
- [x] Umowy: `mapa` (zmysły figury, ciepło, sygnatury, pasek), `atak` (strzał podgrzewa),
      `kopie` (`heat` we wzorcu i paczce).

## Poza zakresem (w `POMYSLY.md`)

Raca do rzucenia (nocne misje X-COM), „wizjer” celownika noktowizyjnego w planerze ataku,
gogle i hełm z samą termowizją, NPC-e i drony widzące w ciemności, szkło zatrzymujące
podczerwień, pasek wykrytych dla wszystkich graczy.
