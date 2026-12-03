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

## Decyzje MG (02.12, druga runda) — czipy i Uchwyt podskórny

Pełny zapis w `decyzje-i-uproszczenia.md` („Gniazda czipów wg podręcznika głównego…”).

5. **Gniazda czipów wg podręcznika głównego.** Wariant z Edgerunners Mission Kit (2 wbudowane
   Gniazda) MG odrzucił po namyśle: za bardzo łagodzi koszt chromu w Człowieczeństwie. Sprzęg
   neuralny **nie ma wbudowanych Gniazd czipów**. Każde Gniazdo czipów zajmuje 1 z 5 gniazd
   Sprzęgu i daje 1 miejsce na czip. **Jedno Gniazdo to jeden czip.** Czipy
   nie zajmują gniazd Sprzęgu.
6. **Uchwyt podskórny (MG zostawił decyzję mnie):** zajmuje 1 gniazdo **Sprzęgu**, nie wymaga
   cyberręki i stoi w kratce okna „Sprzęg neuralny”.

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
- **Wszczepy za 0 gniazd** (Standardowa dłoń i stopa, pokrycia, System nasłuchowy) stoją
  w pasku pod kratkami okna jako małe ikony, a nie w kratkach. Inaczej dłoń „zajęłaby” gniazdo,
  którego nie zajmuje.
- **Okno „Sprzęg neuralny” ma dwa rzędy:** 5 kratek modyfikacji (w nich Gniazda
  czipów, Kerenzikov, Sandevistan, Złącza interfejsu, Uchwyt podskórny…) oraz rząd **„Gniazda
  czipów”** z jedną kratką za każde zamontowane Gniazdo czipów. Bez Gniazda rząd mówi „brak
  Gniazd czipów”, a jego „+” montuje Gniazdo.
  Czip siedzi w kratce tego rzędu z ikoną `cw-chip`. „+” na wolnym gnieździe czipu filtruje
  Kompendium do czipów, a „+” na wolnej kratce modyfikacji do opcji Sprzęgu.
- **Pola czipów na wpisie i wierszu** (parser z kolumny „Wymaga”, MG w edytorze):
  `chip: true` (siedzi w Gnieździe czipów, a nie w gnieździe Sprzęgu), `chipSockets: 1`
  (Gniazdo czipów), `slotFamily` (rodzina, której gniazda zajmuje wszczep: Uchwyt podskórny →
  `neuralware`). Nazw kod w repo dalej nie zna.
- **Stare wiersze** (Gniazdo czipów skopiowane z `slotCost: 0`, wiersze bez `chip`,
  `chipSockets`, `slotFamily` i `limb`) uzupełnia serwer z kompendium po `compendiumId`. Wiersz
  bez `compendiumId` (własny MG) zostaje, jak był. Dokładny mechanizm (jednorazowo z zapisem albo
  przy każdym odczycie) wybiera 76a i zapisuje w umowie `postac`.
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

## Podetapy

Każdy podetap to jedna sesja.

### 76a — `shared`, parser i serwer: model okien, `limb`, montaż z `bodySlot`

**✅ 02.12.2026.** Odstępstwa i doprecyzowania:

- **Doszło pole `paired`** (wpis, wiersz, edytor, parser z „sparowania” / „dwojga cyberoczu” /
  „dwóch cybernóg”, uzupełnianie starych wierszy). Bez niego `cyberwareBodyWindows` nie ma skąd
  wiedzieć, który wszczep potrzebuje pary, a nazw kod nie zna. Mechaniki pary dalej nie ma.
- **`limb` dla opcji bez „Wymaga”** (Pazury, Rosomaki, Stopaszpon…) parser bierze z bloku tabeli:
  opcja stoi pod ostatnią wydrukowaną podstawą (Cyberręka albo Cybernoga). Pokrycia i Wzmocniona
  osłona — „ręka lub noga” (brak pola).
- **Nowa odmowa `PLACE_TAKEN`** (druga podstawa w tym samym pudełku, tylko przy montażu
  z `bodySlot`) i **`BODY_SLOT_MISMATCH`** (pudełko nie do tego wpisu — błąd żądania, odmawiany
  także MG; również przy łacie gracza, która przestawia wiersz).
- **Stare wiersze:** uzupełnianie idempotentne (tylko brakujące pola), więc przy każdym starcie
  serwera i po każdym imporcie paczki, bez znacznika i bez daty eksportu
  (`server/src/cyberware-backfill.ts`).
- Publiczna próbka kompendium dostała 8 wymyślonych wpisów (ręka, noga, ostrza, dłoń, Gniazdo,
  czip, uchwyt, wkładka parowana) — pod testy serwera i E2E 76d.
- Karta (do czasu 76c) już wybiera gniazdo z `bodySlotsForRow` i pokazuje „Gniazda czipów: N / M”.

- [x] `cyberwareBodyWindows(rows)` w `cyberware.ts`: dla 8 pudełek i 4 stref zwraca podstawę(y),
      kratki (`capacity`, rozkład `slotCost`, przepełnienie), pasek wszczepów za 0 gniazd,
      znaczek „bez pary”, a osobno listę „bez miejsca”. Liczby z `cyberwareCapacity().places`,
      bez drugiej arytmetyki. Test zgodności: suma okien = wiersze rodziny.
- [x] `limb` na `CyberwareEntry` i `CpredCyberwareRow` (kopiowany przy montażu jak `slotCost`),
      `bodySlotsForRow(row)` zamiast `bodySlotsForType` tam, gdzie wybiera się gniazdo, walidacja
      łaty gracza (noga dla `limb: 'arm'` → odmowa). Parser: `parse-manual.py` ustawia `limb`,
      a `python tools/import/parse-manual.py` odświeża kompendium.
- [x] `cyberwareInstallRefusal(rows, entry, bodySlot?)` + `NO_SLOTS_HERE`, `bodySlot`
      w `character:cyberware` (`install`) i w prośbie o operację, zapis `bodySlot` na nowym wierszu.
- [x] `cyberwareicons.ts`: `CPRED_CYBERWARE_ICONS`, ikona z pól wpisu (fallback), `icon` na
      wpisie i w edytorze MG (walidacja jak `isCpredWeaponIcon`), loader
      `cyberware-icons.json` na serwerze, publiczna próbka + strażnik `licensing.test.ts`.
- [x] Czipy i Uchwyt podskórny (decyzje 5 i 6): `CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS = 0`
      (jedna stała na wypadek zmiany zdania),
      pola `chip`, `chipSockets`, `slotFamily` (wpis, wiersz, edytor MG, parser),
      `slotCost: 1` dla Gniazda czipów w parserze, pojemność czipów w `cyberwareCapacity`
      (wiersz „Gniazda czipów: N / M” w rodzinie Cybersynaps), Uchwyt liczony w Cybersynapsach,
      odmowa `NO_CHIP_SOCKET` w `cyberwareInstallRefusal` i jej komunikat. Uzupełnianie starych
      wierszy z kompendium. Zapis w `decyzje-i-uproszczenia.md` już jest (02.12).
- [x] Testy: `shared` (okna, `limb`, odmowa w pudełku, ikony z pól; czip bez Gniazda czipów →
      `NO_CHIP_SOCKET`, dwa Gniazda mieszczą dwa czipy i zajmują 2 z 5 gniazd Sprzęgu, Uchwyt bez cyberręki przechodzi, a bez Sprzęgu nie), serwer (montaż
      z `bodySlot`, odmowa `NO_SLOTS_HERE`, prośba do Medyka niesie `bodySlot`, stary wiersz
      Gniazda czipów uzupełniony z kompendium).

### 76b — Ikony: pliki SVG i przydział 96 wpisów

**✅ 03.12.2026.** Odstępstwa i doprecyzowania:

- **Zestaw zatwierdzony przez MG z arkusza porównawczego** (po 2–6 kandydatów na grupę). Od planu
  odbiegają: `cw-scope` to „Eye target” (oko z celownikiem) zamiast lunety dodatku broni,
  `cw-fist` to „Brass knuckles” zamiast pięści slotu bijatyki, `cw-arm` to „Gauntlet” (mechaniczne
  przedramię — ramiona przemysłowe z katalogu czytały się jak robot fabryczny). `cw-night`,
  `cw-detector` i `cw-interface` to te same sylwetki co `night-vision`, `scanner` i `jack-plug`,
  ale w osobnych plikach `cw-*`, żeby grupę dało się podmienić bez ruszania tamtych.
- **Decyzja MG 03.12:** wszczepy-broń we wnętrzu ciała (wąż w gardle, kły) dostają `cw-blade`, a nie
  `cw-organ` — ikona mówi, co wszczep robi, nie gdzie siedzi.
- Test plików to istniejący `client/src/item-icons.test.ts`: `CPRED_ITEM_ICONS` wylicza teraz
  także `CPRED_CYBERWARE_ICONS`, bo `CpredItemIcon` obejmuje grupy `cw-*`.
- Ikona stoi także na **półce kreatora** (krok Wyposażenie, kategoria Cyborgizacje) i w nagłówku
  karty wpisu w Kompendium (`cpredEntryIcon` z gałęzią `cyberware`).
- Oglądane w Firefoksie (Playwright) na liście i karcie wpisu Kompendium: 96 wierszy, 96 ikon,
  użyte wszystkie 28 grup.

- [x] Pobranie brakujących sylwetek z game-icons.net (czarne tło usunięte, jak reszta `hud/`),
      wiersze w `public/icons/ATTRIBUTION.md` (plik, oryginał, autor, „cyborgizacje (76)”).
- [x] Test plików: każda nazwa z `CPRED_CYBERWARE_ICONS` ma plik (jak przy broni).
- [x] `data/private/cpred/cyberware-icons.json`: przydział wszystkich 96 wpisów do grup,
      przejrzany na liście Kompendium (ikona przy wpisie). Plik poza gitem, a przed commitem
      sprawdź stage.
- [x] Kompendium: ikona przy wpisach cyborgizacji (`itemicons.ts`).

### 76c — Karta: sylwetka z oknami, panel szczegółów, „+”, bez tabeli

**✅ 03.12.2026.** Decyzje MG z początku sesji i odstępstwa:

- **Decyzja MG 03.12:** kratka ma **ikonę i krótką nazwę** (skróconą do linii), nie samą ikonę;
  panel szczegółów stoi **pod sylwetką** (po kliknięciu strona przewija się do niego).
- **Okna stoją w kolumnach siatki, a odnośniki liczy pomiar** (`useLeads`, `ResizeObserver`),
  nie procenty `viewBox` jak przed 76c — okna rosną z treścią, więc stałe wysokości pudełek by
  się rozjechały. Okno części ciała ma tyle kolumn, ile gniazd daje podstawa (`--cw-cols`),
  strefy zawijają 7 kratek po swojemu.
- **Filtr „+” to `cyberwareFitsSpot(entry, spot)` w `shared`** (nowe: `CyberwareInstallSpot`,
  rodzaje `foundation` / `option` / `chip` / `chipSocket`, `cyberwareSpotBodySlot`,
  `cyberwareSpotLabel`). Pojemności nie sprawdza — wpis za dużo gniazd zostaje na liście,
  a odmowę `NO_SLOTS_HERE` mówi serwer.
- **Tryb „zakupy tylko u handlarzy” nie dotyczy montażu wszczepów** — plan zakładał, że „+”
  otworzy wtedy listę tylko do przeglądania, ale „Zainstaluj” w Kompendium nigdy nie podlegało
  `catalogShopping` (serwer nie odmawia `CATALOG_CLOSED` przy `character:cyberware`). „+” działa
  więc tak samo jak zwykły montaż z Kompendium; zmiana tej zasady to osobna decyzja MG.
- Pasek montażu zostaje po montażu (kolejna kratka tej samej ręki), znika z „✕” i ze zmianą
  kategorii; karta wpisu, który do miejsca nie pasuje, mówi, że wejdzie bez miejsca.
- `HudTip` odbija dymek na lewo od ikony, gdy z prawej brakuje miejsca (dotąd znał tylko belkę).
- Wąska karta (`@container` ≤ 720 px): bez rysunku, dwie kolumny okien (prawa i lewa strona
  postaci obok siebie), bez trzeciego progu na jedną kolumnę — psułby kolejność głowa → ręce → nogi.
- Oglądane w **Firefoksie** (Playwright, dev, kampania-śmietnik „Oględziny 12.09”, postać
  „Oględziny Stym”): pasek „Bez miejsca” (Cyberoko, Mikrokamera, Wyświetlacz) → wybór miejsca
  w panelu; prawe oko z parą kratek (Mikrokamera na 2), lewe „nie ma w czym” z czerwoną kratką;
  „+” → Kompendium z paskiem i listą (oko: same opcje oka, pusta ręka: tylko Cyberręka, wolna
  kratka ręki: bez nóg i bez Uchwytu); montaż Mikrooptyki, Cyberręki, Pazurów, Standardowej
  dłoni (pasek za 0 gniazd), Sprzęgu, Gniazda czipów i czipu — wszystko w swoich miejscach;
  dymek, motyw dzienny i nocny, karta 1180 px i 640 px. W Chrome MG nie oglądane.

- [x] `CyberwareBody.tsx` przebudowany: okna części ciała wokół sylwetki (odnośniki zostają),
      nagłówek z podstawą i licznikiem `N / M`, kratki z ikonami (`HudIcon`), wyszarzone wolne,
      wielokratkowe wszczepy, pasek 0-gniazdowych, znaczek „bez pary”, pasek „Bez miejsca”,
      cztery strefy. Dymek `HudTip`. Klawiatura: kratki to przyciski z `aria-label`.
- [x] Panel szczegółów (nowy komponent, np. `CyberwareDetails.tsx`) przejmuje wszystko
      z `CyberwareSection`: gniazdo (z `limb`), uwagi, czip, `ItemUpgrade`, usuwanie, opis
      z Kompendium, „Wymaga”, skutek.
- [x] „+”: `useCompendiumStore` dostaje `installTarget: { characterId, bodySlot? , filter }`,
      `CompendiumPanel` filtruje listę i pokazuje pasek „Montaż: … ✕”, `install()` i prośba
      o operację wysyłają `bodySlot`. Przełączenie bocznego panelu na Kompendium.
- [x] Usunięcie tabeli i liczników rodzin z `CyberwareSection`. Terapia MG zostaje pod pulami.
      Sprzątanie CSS (`.cyberware-capacity`, `.cp-slot*`, które nie są już używane).
- [x] `@container`: wąska karta bez sylwetki, dwie kolumny okien.
- [x] Oględziny w **Firefoksie** (Playwright) ~~i w Chrome MG~~: postać z ręką (dwóch rąk nie
      montowano — ta sama ścieżka), okiem z parą i bez podstawy, Sprzęgiem z czipem, wszczepami
      bez miejsca, motyw dzienny i nocny, wąska i szeroka karta. Zrzuty w `.playwright-mcp/output/76c-ff-*.png`.

### 76d — E2E i domknięcie

**✅ 03.12.2026.** Odstępstwa i doprecyzowania:

- **E2E stoi na kompendium prywatnym, nie na próbce** — serwer ładuje jedno albo drugie, a instancja
  E2E bierze `data/private` (jak cała suita). Opis w panelu test porównuje z magazynem `compendium`
  klienta (dopisany do haka `window.__vttE2E`), więc treść podręcznika nie trafia do repo.
  Wymyślone wpisy próbki z 76a zostają dla testów serwera.
- **„+” przy pełnej ręce nie istnieje** (pełne okno nie ma wolnej kratki), więc odmowę `NO_SLOTS_HERE`
  sprawdza „+” **ostatniej** wolnej kratki i wpis na 2 gniazda (Skaner medyczny) — gracz, prośbą do
  Medyka Iskry; serwer odmawia, zanim prośba wyjdzie.
- **Czip bez Gniazda** idzie zwykłą drogą Kompendium (rząd czipów bez Gniazda ma tylko „+” montujące
  Gniazdo), gracz — Ola, czip „Bez operacji”.
- **Odmowa z „+” nazywa miejsce** („W prawej cyberręce nie ma wolnych gniazd (s. 111).”):
  `cyberwareErrorText` i `surgeryErrorText` w `socket.ts` dostały `bodySlot` i wołają
  `cyberwareInstallRefusalMessage`, jak karta czatu. Wcześniej notka mówiła „W tym miejscu na ciele…”.
- **Przegląd starych specyfikacji:** żadna nie klikała tabeli — `t6a`, `t3a`, `t71-technik` i `t75`
  montują gniazdem albo z Kompendium, `t8a-ekrany` tylko przełącza stronę „Cyborgizacje” do pomiaru
  zasięgu. Przepinać nie było czego. Poprawiona za to fixtura `openSheet` (`fixtures/walka.ts`):
  znaczek „EMP 0 · Cyberpsychoza” za imieniem w „Postaciach” psuł dopasowanie dokładne (pułapka
  na górze `testy`).
- Umowa `postac` była pełna od 76a–76b (okna, `limb`, `bodySlot`, ikony); `karta` dostała zdanie
  o odmowie z miejscem i o lokatorach E2E.

- [x] Stała specyfikacja `packages/e2e/specs/54-cyborgizacje/t76-sylwetka.spec.ts` (`@szybkie`):
      MG montuje Cyberrękę przez „+” w oknie „Prawa cyberręka” → wiersz ma `bodySlot: armRight`,
      okno ma 4 kratki; Pazury przez „+” zajmują kratkę z ikoną; klik → panel z opisem
      (wpis z publicznej próbki kompendium); gracz zmienia miejsce w panelu; „+” przy pełnej ręce
      → odmowa `NO_SLOTS_HERE`; czip bez Gniazda czipów → odmowa `NO_CHIP_SOCKET`, po
      montażu Gniazda czip wchodzi do jego kratki; usunięcie z panelu zwalnia kratkę; wąska karta pokazuje okna bez
      sylwetki.
- [x] Przegląd starych specyfikacji, które klikały tabelę cyborgizacji (`t6a-handel-rozwoj`,
      `t3a-kampania-postacie`, `t71-technik`, `t8a-ekrany`, `t75-noktowizja`): przepięcie na panel
      szczegółów.
- [x] Umowa na górze `postac` (okna, `limb`, `bodySlot` przy montażu, ikony) i `karta` (strona
      „Cyborgizacje” bez tabeli). Pułapki, jeśli wyjdą.
- [x] Wpisy „Poza zakresem” w `POMYSLY.md`.

## Kryteria ukończenia

- [x] Każdy zamontowany wszczep postaci ma na stronie „Cyborgizacje” **ikonę w swoim miejscu**:
      w oknie części ciała, w strefie (wnętrze, pod skórą, moda, borg) albo w pasku „Bez miejsca”.
- [x] Okno części ciała pokazuje **kratki gniazd** podstawy: zajęte z ikoną (wielokratkowe na kilku
      kratkach), wolne wyszarzone, przepełnienie i brak podstawy widoczne.
- [x] Klik w ikonę pokazuje **opis z Kompendium**, skutek mechaniczny i wszystkie czynności,
      które dziś daje tabela. Tabeli nie ma.
- [x] „+” w oknie montuje wszczep **w to miejsce** zwykłą drogą montażu (Test, Utrata
      Człowieczeństwa, prośba do Medyka), a serwer odmawia, gdy w tym pudełku brak gniazd.
- [x] Ręce i nogi się nie mylą: wszczepu „do ręki” nie da się umieścić w nodze (`limb`).
- [x] Gniazdo czipów zajmuje 1 z 5 gniazd Sprzęgu i mieści jeden czip (bez wbudowanych),
      czip bez wolnego Gniazda jest odmawiany, a Uchwyt podskórny zajmuje gniazdo Sprzęgu i nie
      wymaga cyberręki.
- [x] Ikony z game-icons.net z atrybucją, przydział 96 wpisów poza repo, w repo nie ma nazw
      ani opisów z podręcznika (strażnik `licensing.test.ts` zielony).
- [x] Testy `shared` i serwera przechodzą, E2E `54-cyborgizacje` zielone, stare specyfikacje
      przepięte; oględziny w Firefoksie zapisane w notatce sesji.
