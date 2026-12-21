# Etap 66i — Scena przykładowa „Kryjówka Maelstromu” (negocjacje z gangiem, chrom i Sieć)

**Faza:** przed betą (zlecenie MG z 09.12 spoza planu) · **Wymaga etapów:** 66/66b/66e/66g/66h
(wzorce scen, Sieć, zamki, pojemniki), 23a/76/79 (chrom na karcie, sylwetka, Złącza do Sieci),
48b (cyberdek jako towar) · **Stan:** 🟨 zrobione 09.12 (format, wzorzec, portrety, testy,
oględziny w Firefoksie), czeka na wdrożenie (bez migracji) i stół MG

## Skąd ten etap

MG (09.12): „dodaj nową przykładową scenę. Ma to być scena »Kryjówka maelstromu« oparta na mapie
i tymi portretami maelstromowców. mealstrom1_mama to szefowa tego małoletniego gangu (najlepiej
uzbrojona i zaczynająca scenę w pomieszczeniu znajdującym się w rogu prawej-górnej strony bazy).
Scena ma się zaczynać przed bazą, u jej wejścia czeka dwóch młodocianych, a wewnątrz mają się
odbyć negocjacje o pakunek/skrzynkę, w której ma się znaleźć jakiś bardzo cenny cybernetyczny
przedmiot. Graczy będzie dwóch, ale będą oni dobrze uzbrojeni w karabiny automatyczne i kamizelki
kuloodporne. Powinny być elementy netrunningu i wszczepów u każdego maelstromowca.”

- Mapa: `C:\AI\materialy\mapy\Neonowa kryjówka z spiralnym graffiti.png` (1536 × 1024, bez siatki).
- Portrety: `C:\AI\materialy\avatary\nowe\mealstrom1_mama.png`, `mealstrom_4` … `mealstrom_7`.
- W trakcie (09.12): **„avatary wymienione niech będą w bazie tylko MG”** — wszystkie pięć
  `gmOnly`.

## Co powstało

- **Format wzorca (CP RED, `systems/cpred/scene-template.ts`):**
  - `system.cyberware` — wszczepy NPC-a: napis, lista alternatyw albo `{ ids, bodySlot }`
    (najwyżej `CPRED_TEMPLATE_CHROME_MAX` = 16). Wiersz jak po montażu u Medyka
    (`cyberwareInstallationFrom`, `install`, `compendiumId`), pudełko sylwetki tylko gdy pasuje
    (`cyberwareFitsBodySlot`), **utrata Człowieczeństwa stała z tabeli** (`humanityLossFixed`,
    wartość sprzed nawiasu — jak przy tworzeniu postaci, s. 111), sufit liczony z chromem
    (`humanityMaxWith`).
  - `system.cyberdeck` — `{ deck, programs }`: dek i Programy drogą gracza (wiersz Wyposażenia →
    `cpredPlugDeck` → `cpredInstallFromGear`), więc łup i odpięcie działają bez wyjątków.
    Program, który się nie mieści, zostaje w Wyposażeniu; bez deku Programy leżą w Wyposażeniu.
  - `system.combatAwareness` — Zmysł Walki Solo, lustro `system.fabrication` z 66g: okno „Nowa
    postać” daje Rangę, ale nie rozdziela punktów (karta Mamy w oględzinach czekała z „Zostało
    6 punktów”). Problemy: kształt, pół progu, ponad Rangę, poza Solo.
  - Składa to `cpredTemplateChromeAndDeck` (po `cpredTemplateNpcFinish`); id do sprawdzenia daje
    `cpredTemplateChromeIds`; `cpredTemplateProblems` łapie nieczytelny chrom (także złe
    `bodySlot`) i dek.
  - **Skrzynia wzorca przyjmuje wszczep** — `instantiateSceneTemplate` buduje zawartość
    pojemników przez `cpredCatalogBoughtRow` (chrom ląduje w Wyposażeniu, do montażu u Medyka),
    a nie `purchasedSheetRow`, który chromu nie zna.
- **Portrety 50–54** dopisane na koniec zestawu (`tools/art/sample-portraits.py --append`), bez
  przenumerowania 1–49, wszystkie **tylko MG**, z kadrem głowy i ramion: 50 Mama Rdza, 51 Bolec,
  52 Złom, 53 Głośnik, 54 Szpila. Kampanie założone wcześniej dostają twarz przy dodaniu sceny
  (`prepareTemplatePortraits` kopiuje plik i zakłada wiersz) — migracja niepotrzebna.
- **Wzorzec `kryjowka-maelstromu`** (noc, widoczność dynamiczna, ciemno, siatka 64 px = 24 × 16
  kratek po 2 m, start na ulicy przed wejściem, bez ambientu):
  - **Mama Rdza** — Solo R6, karabin szturmowy, ciężki pistolet, granat, średnia kurtka
    kuloodporna; chrom: Sprzęg neuralny, Złącza interfejsu, Kerenzikov, Cyberoko z celownikiem
    optycznym (lewe oko). Zmysł Walki: Precyzyjny atak 3, Błyskawiczna reakcja 2, Wyczucie
    zagrożenia 1. Siedzi za biurkiem w biurze w prawym górnym rogu; klucz do skrzynki.
    EMP 6 − 38 stałej utraty = 22 Człowieczeństwa — **„Na granicy”** (celowo, notatka MG).
  - **Bolec** i **Głośnik** — pod drzwiami na ulicy. Bolec: cyberręka z Rosomakami, pistolet
    maszynowy. Głośnik: Netrunner R2, Zestaw cyberaudio z ulepszonym słuchem i radiem, tani dek
    (Miecz, Mam cię!, Pancerz).
  - **Złom** — prawa ręka Mamy przy dywanie: cyberręka z Jebkłykciami, Techfryz, strzelba,
    ciężki pistolet. **Szpila** — Netrunner R5 przy biurku z monitorami: cyberaudio z
    koderem/dekoderem, tatuaż świetlny, dek zwykłej jakości z sześcioma Programami (Miecz,
    Piekielny pocisk, Mam cię!, Gumka, Pancerz, Robak).
  - **Każdy z piątki ma Sprzęg neuralny i Złącza interfejsu.** Dzieciaki w lekkich kurtkach
    kuloodpornych (OB 11), EMP 6, Człowieczeństwo 32–37.
  - **Sieć kryjówki** (stanowisko Szpili na widoku, ukryta skrzynka przyłączowa w prawym zaułku):
    Hasło PT 6 → Kamery PT 6 (wejście, hala, ukryta w biurze) → Czarny LOD (Piekielny ogar /
    próbka: Osa) → Plik z nagraniami PT 8 → Obrona i drzwi PT 8 (wieżyczka hali, drzwi wejściowe,
    drzwi biura — obie „Sterowane z Sieci”).
  - **Wieżyczka sufitowa hali** włączona, bez obszaru straży — strzela, gdy każe MG.
  - **Skrzynka kurierska Arasaki** w biurze (PT 17, klucz u Mamy): Sandevistan (próbka: przykładowe
    cyberoko). **Skrytka pod kanapą** (ukryta): 2 granaty, 900 ed.
  - Ściany: obrys budynku, drzwi wejściowe (zamknięte na zamek PT 13), biuro Mamy ze ściętym rogiem
    i drzwiami (PT 15). 15 osłon, 16 świateł (neony z rysunku), 8 notatek MG (o co chodzi,
    negocjacje z liczbami, Mama, dzieciaki, Sieć, skrzynka, strzelanina, rampa w dół).

## Rozstrzygnięcia bez pytań (09.12)

1. **„Bardzo cenny cybernetyczny przedmiot” to Sandevistan z konwoju Arasaki** — wpis katalogu,
   który drużyna może potem wszczepić u Medyka; numer seryjny daje hak fabularny.
2. **„Elementy netrunningu u każdego” = Sprzęg + Złącza interfejsu u całej piątki**, dwoje
   prawdziwych netrunnerów z dekami (Głośnik R2, Szpila R5) i Sieć kryjówki z kamerami,
   wieżyczką, zamkami drzwi i plikiem. NPC nie prowadzi runu przeciw graczom (tego VTT nie ma) —
   Szpila działa przez Sieć ręką MG.
3. **Wszystkie figury Neutralne** — wejście drużyny nie zakłada walki z zauważenia (jak 66f, 66g).
4. **Wieżyczka bez obszaru straży** — na negocjacjach nie strzela sama; „Trudniej” w notatce.
5. **Siatka 64 px (24 × 16)** — skala jak w klinice; drzwi i meble w rozmiarze figury.
6. **Ściana dolna po wewnętrznej krawędzi** (y 11,65) — gruby mur z wnęką wejścia to jedna linia;
   kamera wejścia stoi we wnęce, strażnicy na ulicy.
7. **Mama „Na granicy”** — EMP 6 przy 38 punktach chromu; dzieciaki z EMP 6 bez zaburzeń.
8. **Portrety dopisane, nie przenumerowane** — pełny przebieg skryptu i tak by się nie powtórzył
   (źródła 45–49 leżą dziś w podkatalogu `nowe`), a sceny trzymają portrety po numerze.
9. **Mapa publiczna** (`data/public/scenes/kryjowka-maelstromu/map.webp`), jak każda poprzednia.

## Kryteria ukończenia

- [x] Format: chrom i cyberdek NPC-a, wszczep w skrzyni; testy `shared` (odczyt, budowa karty,
      problemy) i serwera (próbka: braki, karty, dek, skrzynia).
- [x] Portrety 50–54 tylko MG z kadrem, test zestawu.
- [x] Wzorzec w repo, czytelny w teście „każdy wzorzec z repo”, Architektura przechodzi walidację.
- [x] Oględziny w Firefoksie (gracz) i Chromium (MG) — niżej.
- [ ] Stół MG: siła gangu przeciw dwóm postaciom z karabinami, ceny w negocjacjach.

## Oględziny (09.12)

Tymczasowy spec `99-kryjowka` (nie w repo), instancja E2E od `po-T6` z `data/private`: MG
w **Chromium**, Iskra (Ola) w **Firefoksie**, 3/3; nakładka ścian, osłon i figur na PNG mapy
w scratchpadzie przed pierwszym przebiegiem.

1. MG: „Kryjówka Maelstromu” z „Przykładowych” **bez braków kompendium**. Karty: Mama — Sprzęg,
   Złącza, Kerenzikov, Cyberoko i Celownik w lewym oku, Człowieczeństwo 22 („Na granicy”),
   karabin szturmowy, ciężki pistolet, granat, średnia kurtka 12; Bolec — cyberręka z Rosomakami
   w prawej ręce (Rosomaki jako broń na karcie); Złom — Jebkłykcie jako broń; Głośnik — dek
   niskiej jakości 5 gniazd z 3 Programami; Szpila — dek zwykłej jakości 7 gniazd z 6 Programami;
   skrzynka — Sandevistan w Wyposażeniu. Znalezisko: karta Mamy „Po kreatorze zostało — Zmysł
   Walki, 6 punktów” → `system.combatAwareness`, drugi przebieg bez tego wiersza.
2. Gracz na ulicy: noc, neony fasady, kamera we wnęce wejścia, Bolec i Głośnik; wnętrze ciemne;
   w danych gracza bez notatek MG, `lockRule`, ukrytej skrzynki przyłączowej i kamery biura.
3. MG otwiera drzwi, Iskra przed biurkiem Mamy: biuro oświetlone lampą, Mama i skrzynka widoczne.

Na instancji E2E nie ma zestawu portretów (figury z inicjałem) — portrety sprawdza test serwera
zestawu i kadry obejrzane na podglądzie krążków.

## Poprawka 21.12 (zlecenie MG): urządzenia hali ukryte

Wieżyczka sufitowa hali (Skradanie 6, jak u ripperdoca), kamera hali (Skradanie 8, jak kamera biura)
i gniazdo „Stanowisko Szpili” startują ukryte; na widoku zostaje tylko kamera wejścia. **Oba** wejścia
do Sieci są więc ukryte: znajduje je Skaner albo odsłania MG. Notatki MG poprawione. Test:
`scene-templates.test.ts`. Bez oględzin w przeglądarce (zmiana samych flag wzorca).
