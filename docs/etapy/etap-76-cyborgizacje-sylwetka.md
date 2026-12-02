# Etap 76 — Zakładka „Cyborgizacje”: sylwetka z oknami części ciała, ikony i opisy

Zlecenie MG z 02.12.2026: zakładka „Cyborgizacje” na karcie postaci jest dziś praktycznie
nieużywana. Ma pokazywać **wszystkie cyborgizacje postaci z ich wizualizacją**. Przykład MG:
kto ma wszczep w prawej ręce, widzi go w oknie „Prawa cyberręka”, a tam jest **ikona
cyborgizacji i jej opis**.

**Stan na dziś (diagnoza z kodu, 02.12).** Zakładka to `ChromePage` w `CharacterSheet.tsx`
(id strony `chrome`) i składa się z trzech warstw:

1. `CyberwareBody.tsx` rysuje sylwetkę SVG z ośmioma pudełkami (oczy, ręce, nogi, sprzęg
   neuralny, cyberaudio). W pudełkach są **same nazwy** wszczepów, a klik w nazwę tylko
   podświetla wiersz tabeli niżej. Pod sylwetką stoją cztery listy boczne (wewnętrzne,
   zewnętrzne, cybermoda, borgizacje), w nich też same nazwy.
2. `CyberwareSection` to tabela (gniazdo, UC, uwagi, usuwanie, czip Umiejętności, Ulepszanie)
   z licznikami pojemności rodzin. **Cała praca dzieje się w tabeli**, a sylwetka tylko ją
   powtarza.
3. Opisów z kompendium (96 wpisów w `data/private/cpred/compendium/cyberware.json`, pole
   `description`) karta nie pokazuje nigdzie. **Ikon cyborgizacji nie ma żadnych.**

Montaż odbywa się wyłącznie z Kompendium, a „które oko / która ręka” wybiera się dopiero po
montażu, w kolumnie „Gniazdo” tabeli. Pojemność serwer liczy na rodzinie, nie na ręce
(`cyberwareInstallRefusal`).

**Zależności:** 23a (cyborgizacje i Człowieczeństwo), 27c (sylwetka i `bodySlot`), 59a (chrom
zmieniający liczby, `CyberwareEffect`), 71d1 (Ulepszanie wszczepu), ikony `hud/` z 27h
i `itemicons.ts` z 24.09. Wszystkie ukończone.

## Decyzje MG (02.12)

1. **Układ: sylwetka + okna części ciała.** Sylwetka zostaje w środku, a wokół niej stoją
   okna: Prawe / Lewe cyberoko, Sprzęg neuralny, Cyberaudio, Prawa / Lewa cyberręka, Prawa /
   Lewa cybernoga, a także nowe strefy dla rodzin bez miejsca na ciele. Każde okno ma
   **siatkę gniazd**: zajęte gniazdo ma ikonę, puste jest wyszarzone, a wszczep na 2–3 gniazda
   zajmuje 2–3 kratki. Klik w ikonę otwiera **panel szczegółów** z opisem.
2. **Zakres: wszystkie zamontowane wszczepy + „+” na wolnym gnieździe.** Każdy wszczep stoi
   w swoim miejscu, również wewnętrzne, zewnętrzne, cybermoda i borgizacje. Wolne gniazdo (i okno
   bez podstawy) ma „+”, które otwiera Kompendium z pasującymi wszczepami. Montaż idzie
   **tą samą drogą co dziś**: serwer, Test montażu, Utrata Człowieczeństwa, prośba do Medyka.
3. **Ikony po funkcji, około 25–28 sylwetek z game-icons.net** (CC BY 3.0, jak broń i HUD).
   Przydział do wpisów leży w pliku poza repo, tak jak `weapon-icons.json`, a MG może podmienić
   ikonę w edytorze Kompendium.
4. **Tabela znika.** Gniazdo („które oko?”), uwagi, czip Umiejętności, Ulepszanie i usuwanie
   przechodzą do panelu szczegółów klikniętego wszczepu, a pojemność rodzin pokazują same
   kratki. Terapia MG oraz pule Człowieczeństwa, EMP i Cyberpsychozy zostają u góry strony.
   Jedno miejsce edycji, zgodnie z zasadą z 27a („jedno pole, jeden edytor”).

## Rozstrzygnięcia bez pytań (do słowa MG)

- **Nowe strefy dla rodzin bez miejsca na ciele.** Cztery okna pod sylwetką (albo w dolnym
  rzędzie wokół niej): **Wnętrze ciała** (wewnętrzne), **Pod skórą** (zewnętrzne),
  **Cybermoda**, **Borgizacje**. Trzy pierwsze mają po **7 kratek**, bo podręcznik ogranicza je
  liczbą sztuk (`CYBERWARE_POOL_LIMIT`, s. 111). Borgizacje nie mają kratek, tylko listę ikon:
  nie mają podstawy ani limitu (`cyberwareInstallRefusal`). Wiersz bez rodziny (sprzed 23a)
  trafia do „Wnętrza ciała”, tak jak dziś w `cyberwareBodyMap`.
- **Kratki to gniazda podstawy w tym oknie, nie w rodzinie.** Okno „Prawa cyberręka” ma tyle
  kratek, ile dają podstawy z `bodySlot = armRight` (Cyberręka = 4), i rysuje zajęte według
  `slotCost` (domyślnie 1). Rozbicie na pudełka liczy już dziś `cyberwareCapacity().places`,
  więc okno czyta je stamtąd, a nie liczy drugi raz. Przepełnienie (więcej zajętych niż kratek)
  rysuje nadmiarowe kratki na czerwono, a brak podstawy daje napis „nie ma w czym” w nagłówku,
  jak dziś `missingFoundation`.
- **Wszczepy za 0 gniazd** (Standardowa dłoń i stopa, pokrycia, czipy, System nasłuchowy)
  stoją w pasku pod kratkami okna jako małe ikony, a nie w kratkach. Inaczej dłoń „zajęłaby”
  gniazdo, którego nie zajmuje.
- **Sama podstawa (Cyberręka, Cyberoko, Sprzęg…) siedzi w nagłówku okna**: ikona i nazwa,
  klik otwiera jej szczegóły (usunięcie, Ulepszanie „Dodatkowe gniazdo”). Okno bez podstawy
  jest przygaszone i ma jedno „+”, które montuje podstawę.
- **Wszczepy parowane** (Poprawa obrazu, Przeciwoślepiacz, Wirtual, Widzenie w ciemności;
  Chwytna stopa, Dopalacz skoku, Rolki, Stopa z błoną) to już dziś **dwa wiersze**, po jednym na
  oko lub nogę (`chromestats.ts`, `requires.mods count: 2`). Okno rysuje każdy w swoim miejscu.
  Jeśli para jest niepełna, ikona dostaje bursztynowy znaczek „bez pary” z dymkiem, tak samo jak
  bursztynowa notka „Wymaga: …” z 59a. **Nie zmieniamy mechaniki**: sprawdzanie pary przy montażu
  zostaje w `POMYSLY.md` (pozycja z 24.10).
- **Wszczep bez wybranego miejsca** (oko albo kończyna bez `bodySlot`) stoi w pasku „Bez
  miejsca” nad sylwetką. Klik otwiera szczegóły z wyborem gniazda. Dziś ta informacja jest prozą
  pod rysunkiem, od teraz każdy taki wszczep ma ikonę.
- **Ręka czy noga.** Rodzina `cyberlimb` obejmuje ręce i nogi, a dziś karta pozwala wstawić
  Pazury w nogę. Wpis kompendium dostaje opcjonalne pole **`limb: 'arm' | 'leg' | 'any'`**, które
  ustawia `parse-manual.py` z kolumny „Wymaga” podręcznika („cyberręki” → arm, „cybernóg” → leg,
  „cyberręki lub cybernogi” → any; podstawy Cyberręka i Cybernoga z nagłówka sekcji). MG może je
  poprawić w edytorze Kompendium. Wiersz karty kopiuje je przy montażu (jak `type`
  i `slotCost`), a wybór gniazda w szczegółach i filtr „+” go czytają. Nazw ani id wpisów kod
  w repo nie zna (zasada z `itemicons.ts`). Wpis bez `limb` jest traktowany jak `any`, czyli tak
  jak dziś.
- **„+” montuje od razu w to miejsce.** Klik w „+” w oknie „Prawa cyberręka” przełącza boczny
  panel na Kompendium z kategorią „Cyborgizacje”, przefiltrowaną do pasujących wpisów (rodzina,
  `limb`, a przy pustym oknie tylko podstawy), z paskiem „Montaż: Prawa cyberręka — Kruk ✕”.
  `character:cyberware` z `action: 'install'` i prośba do Medyka (`requestSurgery`) dostają
  opcjonalne **`bodySlot`**. Serwer sprawdza, czy pasuje do rodziny i `limb`, a pojemność liczy
  **w tym pudełku**: `cyberwareInstallRefusal(rows, entry, bodySlot?)` z nowym kodem
  `NO_SLOTS_HERE` („W prawej cyberręce nie ma wolnych gniazd”). Montaż bez `bodySlot` (zwykła
  droga z Kompendium) działa jak dziś. Tryb „zakupy tylko u handlarzy” (`catalogShopping:
  'merchants'`) dalej odbiera graczowi zakup z Kompendium, więc „+” otwiera wtedy listę tylko do
  przeglądania, a dymek mówi dlaczego.
- **Panel szczegółów** stoi pod sylwetką na całą szerokość strony (bez nowego okna pływającego).
  Zawiera: dużą ikonę, nazwę, rodzinę · montaż · UC (`−N`), miejsce na ciele (wybór, jeśli jest
  z czego wybierać), **pełny opis z Kompendium** (po `compendiumId` z `useCompendiumStore`;
  wpis własny MG bez opisu pokazuje „Brak opisu w Kompendium”), „Wymaga: …”, skutek
  mechaniczny (`CyberwareEffect`, z wyborem Umiejętności czipu), Ulepszanie (`ItemUpgrade`),
  uwagi i dwustopniowe „Usuń wszczep” (blokowane w walce, `useCombatLocked`). Domyślnie panel
  pokazuje pierwszy wszczep albo, przy pustej karcie, podpowiedź „Kliknij gniazdo”.
- **Dymek na ikonie** (`HudTip`, jak w lewej belce) pokazuje nazwę i jednozdaniowy skutek albo
  pierwsze zdanie opisu. Pełny opis jest tylko w panelu, żeby dymek nie zasłaniał sylwetki.
- **Ikony** (`CPRED_CYBERWARE_ICONS` w nowym `shared/systems/cpred/cyberwareicons.ts`): około
  25–28 nazw sylwetek według funkcji, w `public/icons/hud/` (rysowane maską CSS przez `HudIcon`,
  więc kolor bierze się z motywu). Plan grup (pliki dobiera 76b):

  | grupa (id)       | co obejmuje (przykłady)                                           |
  | ---------------- | ----------------------------------------------------------------- |
  | `cw-neural`      | Sprzęg neuralny                                                   |
  | `cw-chip`        | Gniazdo czipów, czipy, Analizator biochemiczny, Edytor bólu       |
  | `cw-reflex`      | Kerenzikov, Sandevistan                                           |
  | `cw-interface`   | Złącza interfejsu, Uchwyt podskórny (istniejący `jack-plug`)      |
  | `cw-recorder`    | Rejestrator braindance’u, dźwięku, Mikrokamera, Kamera naramienna |
  | `cw-eye`         | Cyberoko                                                          |
  | `cw-scope`       | Celownik optyczny, Teleskop, Mikrooptyka (istniejący `scope`)     |
  | `cw-night`       | Widzenie w ciemności (istniejący `night-vision`)                  |
  | `cw-display`     | Wyświetlacz, Wirtual, Zmiantakty, Poprawa obrazu                  |
  | `cw-flare`       | Przeciwoślepiacz                                                  |
  | `cw-ear`         | Zestaw cyberaudio, Ulepszony słuch, Wygłuszacz, AudioVox          |
  | `cw-radio`       | Radio, Radiokomunikator, Koder, Odbiornik lokalizatora, Agent      |
  | `cw-detector`    | wykrywacze, Analizator stresu, Radar/Sonar (istniejący `scanner`) |
  | `cw-arm`         | Cyberręka, Stelaż na sztuczne ramiona                             |
  | `cw-hand`        | dłonie (standardowa, chwytna, z narzędziami), Uniwersalne mocowanie |
  | `cw-blade`       | Pazury, Rosomaki, Rozpruwacze, Szatkownica, broń biała, Stopaszpon |
  | `cw-gun`         | Wysuwana broń dystansowa, Pistolet strzałkowy, Wysuwany granatnik |
  | `cw-fist`        | Jebkłykcie (istniejący `fist`)                                     |
  | `cw-shield`      | Wysuwana tarcza, Pancerz podskórny, Wzmocniona osłona             |
  | `cw-leg`         | Cybernoga, stopy, Rolki, Dopalacz skoku                           |
  | `cw-skin`        | pokrycia, Splot skórny, Chemskóra                                 |
  | `cw-pocket`      | Kieszeń podskórna, Ukryta kabura                                  |
  | `cw-organ`       | Detoksykator, Filtry, Skrzela, Przeciwciała, Zapas powietrza, implanty |
  | `cw-muscle`      | Przeszczep splotu, Ramownice linearne                             |
  | `cw-fashion`     | Biomonitor, Henna EMP, Tatuaż świetlny, Techfryz, Zegarek         |
  | `cw-medscan`     | Skaner medyczny, Techskaner                                       |
  | `cw-deck`        | Cyberdek w ręce (istniejący `terminal` z `devices/` albo nowy)    |
  | `cw-frame`       | Stelaż multioptyki, System nasłuchowy                             |

  Gdy przydziału brak, ikona pochodzi **z pól wpisu, nie z nazwy**: podstawa danej rodziny ma
  swoją (`cw-eye`, `cw-arm` albo `cw-leg` według `limb`, `cw-ear`, `cw-neural`), a opcja dostaje
  ikonę swojej rodziny (`cw-organ`, `cw-pocket`, `cw-fashion`, `cw-frame`…). Konkretną ikonę
  daje `data/private/cpred/cyberware-icons.json` (id wpisu → grupa, poza gitem), wczytywany jak
  `weapon-icons.json` (public próbka z wymyślonymi wpisami + prywatny plik grupy, strażnik
  w `licensing.test.ts`), albo pole `icon` w edytorze Kompendium MG. Ta sama ikona pojawia się
  przy wpisie na liście Kompendium (`itemicons.ts`), bo pytanie „co to za wszczep” ma w VTT
  jedną odpowiedź.
- **Wąskie okno karty.** Układ opiera się na `@container` (karta to okno pływające o zmiennej
  szerokości). Poniżej progu (do ustalenia przy 76c, około 720 px) sylwetka znika, a okna
  układają się w dwie kolumny w kolejności głowa → ręce → nogi → strefy. Nic nie ginie, zmienia
  się tylko rysunek.
- **Widoczność bez zmian:** kartę widzi właściciel i MG, tak jak dziś. Żadne nowe dane nie
  wychodzą do innych graczy.

## Poza zakresem (do `POMYSLY.md`)

- Dodatkowe kończyny i oczy ze Stelaża na sztuczne ramiona / Stelaża multioptyki jako nowe okna
  na sylwetce (dziś stoją w oknie „Borgizacje”).
- Sprawdzanie pary przy montażu (pozycja z 24.10 w `POMYSLY.md`).
- Chrom na figurze na mapie, w lewej belce albo w podglądzie cudzej karty.
- Przeciąganie wszczepu między oknami (zmiana miejsca idzie wyborem w panelu szczegółów).

## Do sprawdzenia z podręcznikiem przy 76a

- **Gniazdo czipów ma w kompendium `slotCost: 0`**, a czipy zajmują „gniazda czipów”. Sprawdź
  s. 112: jeśli Gniazdo czipów zajmuje gniazdo Sprzęgu, popraw parser (a nie kod rysowania),
  a czipy narysuj w pasku pod kratkami Sprzęgu jako „w gnieździe czipów”.
- Uchwyt podskórny to `cyberlimb`, ale wymaga Sprzęgu i „zajmuje gniazdo modyfikacji
  cybersynaps”. Ustal, w którym oknie stoi (propozycja: w oknie ręki, z notką), i zapisz to
  w `decyzje-i-uproszczenia.md`.

## Podetapy

Każdy podetap to jedna sesja.

### 76a — `shared`, parser i serwer: model okien, `limb`, montaż z `bodySlot`

- [ ] `cyberwareBodyWindows(rows)` w `cyberware.ts`: dla 8 pudełek i 4 stref zwraca podstawę(y),
      kratki (`capacity`, rozkład `slotCost`, przepełnienie), pasek wszczepów za 0 gniazd,
      znaczek „bez pary”, a osobno listę „bez miejsca”. Liczby z `cyberwareCapacity().places`,
      bez drugiej arytmetyki. Test zgodności: suma okien = wiersze rodziny.
- [ ] `limb` na `CyberwareEntry` i `CpredCyberwareRow` (kopiowany przy montażu jak `slotCost`),
      `bodySlotsForRow(row)` zamiast `bodySlotsForType` tam, gdzie wybiera się gniazdo, walidacja
      łaty gracza (noga dla `limb: 'arm'` → odmowa). Parser: `parse-manual.py` ustawia `limb`,
      a `python tools/import/parse-manual.py` odświeża kompendium.
- [ ] `cyberwareInstallRefusal(rows, entry, bodySlot?)` + `NO_SLOTS_HERE`, `bodySlot`
      w `character:cyberware` (`install`) i w prośbie o operację, zapis `bodySlot` na nowym wierszu.
- [ ] `cyberwareicons.ts`: `CPRED_CYBERWARE_ICONS`, ikona z pól wpisu (fallback), `icon` na
      wpisie i w edytorze MG (walidacja jak `isCpredWeaponIcon`), loader
      `cyberware-icons.json` na serwerze, publiczna próbka + strażnik `licensing.test.ts`.
- [ ] Ustalenia „Do sprawdzenia z podręcznikiem” wpisane do `decyzje-i-uproszczenia.md`.
- [ ] Testy: `shared` (okna, `limb`, odmowa w pudełku, ikony z pól), serwer (montaż z `bodySlot`,
      odmowa `NO_SLOTS_HERE`, prośba do Medyka niesie `bodySlot`).

### 76b — Ikony: pliki SVG i przydział 96 wpisów

- [ ] Pobranie brakujących sylwetek z game-icons.net (czarne tło usunięte, jak reszta `hud/`),
      wiersze w `public/icons/ATTRIBUTION.md` (plik, oryginał, autor, „cyborgizacje (76)”).
- [ ] Test plików: każda nazwa z `CPRED_CYBERWARE_ICONS` ma plik (jak przy broni).
- [ ] `data/private/cpred/cyberware-icons.json`: przydział wszystkich 96 wpisów do grup,
      przejrzany na liście Kompendium (ikona przy wpisie). Plik poza gitem, a przed commitem
      sprawdź stage.
- [ ] Kompendium: ikona przy wpisach cyborgizacji (`itemicons.ts`).

### 76c — Karta: sylwetka z oknami, panel szczegółów, „+”, bez tabeli

- [ ] `CyberwareBody.tsx` przebudowany: okna części ciała wokół sylwetki (odnośniki zostają),
      nagłówek z podstawą i licznikiem `N / M`, kratki z ikonami (`HudIcon`), wyszarzone wolne,
      wielokratkowe wszczepy, pasek 0-gniazdowych, znaczek „bez pary”, pasek „Bez miejsca”,
      cztery strefy. Dymek `HudTip`. Klawiatura: kratki to przyciski z `aria-label`.
- [ ] Panel szczegółów (nowy komponent, np. `CyberwareDetails.tsx`) przejmuje wszystko
      z `CyberwareSection`: gniazdo (z `limb`), uwagi, czip, `ItemUpgrade`, usuwanie, opis
      z Kompendium, „Wymaga”, skutek.
- [ ] „+”: `useCompendiumStore` dostaje `installTarget: { characterId, bodySlot? , filter }`,
      `CompendiumPanel` filtruje listę i pokazuje pasek „Montaż: … ✕”, `install()` i prośba
      o operację wysyłają `bodySlot`. Przełączenie bocznego panelu na Kompendium.
- [ ] Usunięcie tabeli i liczników rodzin z `CyberwareSection`. Terapia MG zostaje pod pulami.
      Sprzątanie CSS (`.cyberware-capacity`, `.cp-slot*`, które nie są już używane).
- [ ] `@container`: wąska karta bez sylwetki, dwie kolumny okien.
- [ ] Oględziny w **Firefoksie** (Playwright) i w Chrome MG: postać z dwiema rękami, okiem
      z parą i bez pary, Sprzęgiem z czipem, wszczepem bez miejsca, motyw dzienny i nocny, wąska
      i szeroka karta. Zrzuty w notatce sesji.

### 76d — E2E i domknięcie

- [ ] Stała specyfikacja `packages/e2e/specs/54-cyborgizacje/t76-sylwetka.spec.ts` (`@szybkie`):
      MG montuje Cyberrękę przez „+” w oknie „Prawa cyberręka” → wiersz ma `bodySlot: armRight`,
      okno ma 4 kratki; Pazury przez „+” zajmują kratkę z ikoną; klik → panel z opisem
      (wpis z publicznej próbki kompendium); gracz zmienia miejsce w panelu; „+” przy pełnej ręce
      → odmowa `NO_SLOTS_HERE`; usunięcie z panelu zwalnia kratkę; wąska karta pokazuje okna bez
      sylwetki.
- [ ] Przegląd starych specyfikacji, które klikały tabelę cyborgizacji (`t6a-handel-rozwoj`,
      `t3a-kampania-postacie`, `t71-technik`, `t8a-ekrany`, `t75-noktowizja`): przepięcie na panel
      szczegółów.
- [ ] Umowa na górze `postac` (okna, `limb`, `bodySlot` przy montażu, ikony) i `karta` (strona
      „Cyborgizacje” bez tabeli). Pułapki, jeśli wyjdą.
- [ ] Wpisy „Poza zakresem” w `POMYSLY.md`.

## Kryteria ukończenia

- [ ] Każdy zamontowany wszczep postaci ma na stronie „Cyborgizacje” **ikonę w swoim miejscu**:
      w oknie części ciała, w strefie (wnętrze, pod skórą, moda, borg) albo w pasku „Bez miejsca”.
- [ ] Okno części ciała pokazuje **kratki gniazd** podstawy: zajęte z ikoną (wielokratkowe na kilku
      kratkach), wolne wyszarzone, przepełnienie i brak podstawy widoczne.
- [ ] Klik w ikonę pokazuje **opis z Kompendium**, skutek mechaniczny i wszystkie czynności,
      które dziś daje tabela. Tabeli nie ma.
- [ ] „+” w oknie montuje wszczep **w to miejsce** zwykłą drogą montażu (Test, Utrata
      Człowieczeństwa, prośba do Medyka), a serwer odmawia, gdy w tym pudełku brak gniazd.
- [ ] Ręce i nogi się nie mylą: wszczep „do ręki” nie da się umieścić w nodze (`limb`).
- [ ] Ikony z game-icons.net z atrybucją, przydział 96 wpisów poza repo, w repo nie ma nazw
      ani opisów z podręcznika (strażnik `licensing.test.ts` zielony).
- [ ] Testy `shared` i serwera przechodzą, E2E `54-cyborgizacje` zielone, stare specyfikacje
      przepięte; oględziny w Firefoksie zapisane w notatce sesji.
