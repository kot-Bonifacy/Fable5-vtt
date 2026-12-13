# Etap 84 — Cyborgizacja: intuicyjne zakupy w Kompendium, sklepie i u Medyka

**Faza:** przed betą (zlecenie MG z 11.12.2026 po przeglądzie UX cyborgizacji) · **Wymaga etapów:**
76 (sylwetka cyborgizacji), 77 (chrom u Medyka), 78 (dopasowanie przed zakupem), 79 (weryfikacja
chromu, `bioLimb`, `builtIn`, `paired`), 80 (brudny chrom), 81 (Poradnik pod „?”), 66j („Zakład
ripperdoca”), 71e (targ przy ladzie handlarza) — wszystkie ukończone / gotowe · **Migracje bazy:**
brak (wyłącznie `shared`, serwer, klient, wzorzec sceny, testy) · **Stan:** ✅ ukończony (12.12.2026: `84a`–`84e` ✅, niewdrożony, bez migracji).

## Cel etapu i diagnoza stanu na dziś (11.12.2026)

Mechanicznie chrom jest w VTT spójny, ale z perspektywy gracza ścieżka zakupu i montażu ma
kilka wyraźnych punktów tarcia — zwłaszcza na styku **Kompendium ↔ sklep („Wymiana”) ↔ okno
Medyka („🦾 Cyborgizacje…”)** oraz w obsłudze plecaka:

1. **Ślepa uliczka w sklepie ripperdoca:** dwuklik na figurze Doktora Kostki (etap 66j) otwiera
   okno **„Wymiana”** (`openExchangeAtToken`), które wypisuje `Asortyment: Cyborgizacje 3 ·
   pozostałe —`, a na półce nie ma ani jednej cyborgizacji z asortymentu (`purchasedSheetRow` nie
   zwraca chromu). Co więcej, wzorzec `zaklad-ripperdoca/scene.json` nie ma flagi `ownGearHidden`,
   więc Kostka wystawia na sprzedaż własną broń i pancerz. Nawet z `ownGearHidden` półka w „Wymianie”
   jest pusta i nie odsyła do „🦾 Cyborgizacje…”, a kupno (okno Medyka) i sprzedaż („Wymiana”)
   u tego samego NPC-a nie linkują do siebie.
2. **Ukryta pułapka cenowa w Kompendium:** zakup w Kompendium (`economy:buy`) pobiera 100% ceny
   katalogowej, wrzuca chrom do Wyposażenia, a montaż u Medyka („Z plecaka”) dolicza osobną robociznę
   (1 000 / 5 000 / 10 000 ed), podczas gdy z półki Medyka operacja jest w cenie. Pod przyciskiem
   w `CompendiumPanel.tsx` stoi dziś tylko ogólne *„Wszczepia Medyk z Chirurgią — podejdź do jego
   figury”*, a dymek przy statystyce `Montaż` pisze wręcz *„operacja wliczona w cenę”*. Brakuje też
   salda gotówki przy przycisku „Kup”.
3. **Słaba nawigacja w ~96 wpisach Kompendium:** w przeciwieństwie do „Broni”, kategoria
   `Cyborgizacje` nie ma filtra rodziny, filtra ani plakietki 5 podstaw, filtra „Pasuje do postaci”,
   sortowania po Utracie Człowieczeństwa (UC), skrótu parametrów na liście (`shortStats` pokazuje
   wyłącznie cenę, więc np. dwoje *Zmiantaktów* wygląda tak samo) ani wiersza `Mechanika` na karcie
   wpisu (choć dymek `W Kompendium →` w oknie Medyka obiecuje *„pełny opis i to, co VTT z niego
   liczy”*).
4. **Ciasne i zbyt skąpe okno Medyka (`ChromeClinicWindow.tsx`):** sztywne `27rem` bez zmiany
   rozmiaru, 6 zakładek w jednym rzędzie bez zawijania przy ~90 pozycjach na półce Kostki; brak
   Człowieczeństwa/EMP pacjenta, liczby gniazd wpisu i wolnych gniazd w `Miejsce`, widocznego
   ostrzeżenia o zniszczeniu wszczepu przy porażce Testu, ostrzeżenia o parowaniu (`paired`) oraz
   klikalnego linku do brakującej podstawy. Komunikat `MISSING_FOUNDATION` przy użyciu
   `CYBERWARE_BODY_SLOT_LOCATIVE` daje tautologie typu *„W Sprzęgu neuralnym nie ma cyborgizacji
   podstawowej…”*. Po wszczepieniu podstawy filtr `spot` zostaje na `kind: 'foundation'` zamiast
   przejść do opcji.
5. **Trzy rozjazdy `ChromeFit` z serwerem:** (a) `cpredChromeFitBody` nie pomija brudnych sztuk
   (`row.dirty`), więc brudna Cyberręka z terenu daje fałszywe `✓ Pasuje` w Kompendium;
   (b) `cpredChromeRequirementText` ignoruje `bioLimb`, tworząc sprzeczność na jednej karcie
   (`Wymaga: Cyberręka (podstawa)` + `✓ Pasuje` dla postaci bez cyberręki); (c) wszczepy wbudowujące
   broń lub dek (`builtIn`: *Cyberdek*, *Wysuwana broń biała/dystansowa*) pokazują `✓ Pasuje` bez
   wymaganej rzeczy w ekwipunku, a dymek `Do tego` w Kompendium wciąż błędnie twierdzi, że VTT tego
   nie sprawdza.
6. **Plecak i czipy „Bez operacji”:** czysty chrom w „Ekwipunku” nie ma żadnego oznaczenia ani
   skrótu do Medyka; zakładka „Cyborgizacje” nie pokazuje chromu czekającego w plecaku; czip „Bez
   operacji” kupiony do Wyposażenia trzeba wkładać wracając do Kompendium (podczas gdy Programy,
   Dodatki i Egzoszkielet obsługuje się bezpośrednio z karty).
7. **Drobne potknięcia między przepływami:** klik `+` w pustym pudełku przy poziomie sklepu 1
   wypisuje *„Nic w Kompendium nie pasuje do miejsca…”* zamiast wskazać poziom 2 (Zawodowe);
   Poradnik pod `?` nie ma żadnego linku z karty, Kompendium ani okna Medyka; `ItemInfoPopover`
   gubi flagę `dirty` dla chromu na półce „Wymiany”; `MerchantSection` pokazuje `0 pozycji na półce`
   dla sklepu z samym chromem; w kodzie zostały pojedyncze napisy sprzed etapu 77.

---

## Decyzje MG (11.12, pytania na starcie)

| # | Pytanie | Decyzja MG |
| - | ------- | ---------- |
| 1 | **Zakup z półki Medyka „na wynos” (do plecaka)** | **Tylko dla czipów „Bez operacji”** — dodatkowy przycisk `Kup do plecaka` po cenie z półki (katalog × mnożnik, z ewentualnym rabatem Fixera), działający także bez wolnego Gniazda czipów. Reszta chromu z półki Medyka zostaje wyłącznie „Kup i wszczep” (z operacją w cenie). |
| 2 | **Targ Fixera w oknie Medyka (`CounterHaggle` / `data.haggle`)** | **Tak, tylko na zakładce `Z półki` u Medyka-NPC-a** (rabaty procentowe `−10%` / `−20%`, zarówno przy `Kup i wszczep`, jak i przy `Kup do plecaka` dla czipów). Robocizna montażu z plecaka, wyjęcia, oczyszczenia, pozyskania z ciała oraz terapia idą zawsze po stałym cenniku i nie zużywają targu. |
| 3 | **Układ zakładek w oknie Medyka (`ChromeClinicWindow`)** | **Poszerzyć okno (~35 rem + `WindowResizeGrip`) i ukrywać puste zakładki `Oczyszczenie` oraz `Z ciała`.** Zawsze widoczne 4 zakładki (`Z półki`, `Z plecaka`, `Wyjęcie`, `Terapia`); `Oczyszczenie` i `Z ciała` pojawiają się dynamicznie, gdy ich licznik ≥ 1. |
| 4 | **Różnica kosztów Kompendium vs półka Medyka** | **Uchylone 13.12 — patrz „Poprawka 13.12” na końcu.** Wcześniej: **Zostaje zasada z etapu 77** (półka Medyka tańsza o robociznę), tylko wyraźnie wypisujemy kwotę robocizny montażu w Kompendium (pod przyciskiem `Kup do Wyposażenia` i w poprawionym dymku `Montaż`, bez mylącego „operacja wliczona w cenę”). |
| 5 | **Chrom w Kreatorze Postaci** | **Poza zakresem etapu 84** — w Kompendium tylko wygładzamy mylący dymek o stałej UC przy tworzeniu postaci, żeby jasno mówił, że w VTT chrom kupuje się już w grze. |
| 6 | **Przełączanie okien mostem (84b, 12.12)** | **Oba okna zostają otwarte** — nowe wychodzi na wierzch przez `windowStackStore`. |
| 7 | **Dwuklik na ripperdocu po odkupie rzeczy (84b, 12.12)** | **Zawsze otwieraj `🦾 Cyborgizacje…`**, jeśli asortyment sklepu to wyłącznie `cyberware` (nawet gdy gracz wcześniej sprzedał mu przedmiot i ten leży na półce „Wymiany”). |
| 8 | **Przycisk `🤝 Sprzedaj chrom…` w oknie Medyka (84b, 12.12)** | **W nagłówku okna** (obok `?` i `✕`), bez tłoku w stopce przy `Kup i wszczep` / `Kup do plecaka`. |
| 9 | **Zablokowane przy sortowaniu półki Medyka (84b, 12.12)** | **Dostępne na górze, zablokowane na dole** — oba bloki posortowane wybranym kluczem (`Nazwa` / `Cena` / `UC`). |
| 10 | **Układ filtra rodzin cyborgizacji w Kompendium (84c, 12.12)** | **Kompaktowy `<select>` rodzin w jednym rzędzie z przełącznikami `Podstawy`, `Pasuje do postaci` i `? Poradnik`** — oszczędza wysokość listy w wąskim panelu bocznym. |
| 11 | **Zakres wiersza `Mechanika` na karcie cyborgizacji (84c, 12.12)** | **Pełny opis ze wszystkich modułów VTT** (`CPRED_CHROME_MODS` + cyberbroń, broń wbudowana, Cyberdek, Wysuwana tarcza, pancerz z chromu, schowki, Edytor bólu, Przeciwciała, Złącza, Uchwyt podskórny, Wzmocniona osłona, gniazda i podstawy) — *„opis przy stole — VTT tego nie liczy”* wyłącznie dla wpisów czysto fabularnych. |
| 12 | **Domyślny kierunek sortowania po `UC` w Kompendium (84c, 12.12)** | **Rosnąco (`UC ↑`, od najniższej utraty Człowieczeństwa)** — jak `Cena` i okno Medyka; drugi klik odwraca na `UC ↓`. |
| 13 | **Saldo `Portfel` i wyszarzanie przy braku ed dla MG (84c, 12.12)** | **Dla obu ról (gracz i MG)**, spójnie z serwerem oraz ofertami aut/psów — MG zawsze ma obok aktywne `Dodaj za darmo` i `Do Wyposażenia`. |
| 14 | **Akcje chromu i czipów z plecaka na karcie dla MG (84d, 12.12)** | **Pełne akcje dla obu ról** (`Włóż do Gniazda` dla czipów, `Wszczep u Medyka…` / `Oczyść u Medyka…` gdy Medyk obok), a u MG przy braku Medyka dodatkowo skrót `W Kompendium →` (ustawiający od razu postać jako cel). |
| 15 | **Brudny chrom w tabeli Plecaka (`Ekwipunek`, 84d, 12.12)** | **Pełna symetria z zakładką „Cyborgizacje”** — przycisk `Oczyść u Medyka…` pojawia się również w tabeli Plecaka tuż obok komunikatu z nożem, gdy Medyk stoi obok (a u MG bez Medyka `W Kompendium →`). |
| 16 | **Przycisk `Włóż do Gniazda` przy braku wolnego Gniazda czipów (84d, 12.12)** | **Wyszarzony u gracza z krótkim powodem obok** (*„Brak Sprzęgu neuralnego”* / *„Brak wolnego Gniazda czipów”* / *„Rana krytyczna blokuje miejsce”*), natomiast **u MG aktywny** (serwer pozwala MG pominąć limit gniazd). |
| 17 | **Położenie sekcji „W plecaku (czeka na montaż)” na zakładce „Cyborgizacje” (84d, 12.12)** | **Nad sylwetką** (pod pulami Człowieczeństwa / terapią MG, jak pasek EMP i „Bez miejsca”) — od razu widoczna bez przewijania, ukryta gdy w plecaku brak chromu. |

---

## Rozstrzygnięcia techniczne i UX

### 1. Most „Wymiana” ↔ „🦾 Cyborgizacje…” i wzorzec Doktora Kostki

- **Doktor Kostka (`data/public/scenes/zaklad-ripperdoca/scene.json`):** dostaje `"ownGearHidden": true`
  w `system` (ta sama flaga, którą ma Piotrówna z etapu 66g). Jego pistolet, strzelba i kurtka nie
  stoją już na półce „Wymiany”.
- **Dwuklik na figurze ripperdoca (`openExchangeAtToken` / `MapArea.tsx`):** gdy figura ma
  `token.chromeClinic === true`, a jej półka w „Wymianie” nie ma żadnego towaru (sklep wyłącznie
  z asortymentem `cyberware`, np. Kostka) — podwójny klik otwiera **`🦾 Cyborgizacje…`** zamiast
  pustej „Wymiany”. Jeśli NPC ma zarówno zwykły towar (np. leki/broń), jak i chrom, dwuklik
  otwiera „Wymianę” jak dotąd, a w środku stoi wyraźny baner z przejściem do „🦾 Cyborgizacje…”.
- **Wzajemne linkowanie obu okien:**
  - W `MerchantPane.tsx`: jeśli `view.assortment?.categories.cyberware` > 0 i przy figurze stoi
    `chromeClinic`, nad półką (a przy pustej półce zamiast samego *„Półka jest pusta.”*) pojawia się
    kafelek/baner: *„Cyborgizacje z operacją w cenie — otwórz okno Medyka”* z przyciskiem
    **`🦾 Otwórz Cyborgizacje`**, który otwiera `ChromeClinicWindow` dla tej figury.
  - W `ChromeClinicWindow.tsx`: jeśli Medyk-NPC ma otwarty sklep ze skupem (`buyBackPct > 0`,
    `merchantId` w `ChromeOfferResult`), w nagłówku lub stopce stoi dyskretny przycisk
    **`🤝 Sprzedaj chrom…`**, który otwiera „Wymianę” z tą figurą (zakładka sklepu).
- **Panel MG (`MerchantSection.tsx`):**
  - Licznik asortymentu pokazuje osobno chrom, gdy `categories.cyberware > 0` (np. *„0 pozycji w
    Wymianie · 90 wszczepów w oknie Cyborgizacje”* zamiast mylącego *„0 pozycji na półce”*).
  - Przy zaznaczeniu `zdalny` albo `Między sesjami` na sklepie z ustawioną kategorią `cyberware`
    wyświetla się ostrzeżenie: *„Półka chromu działa wyłącznie przy figurze na mapie (okno
    Cyborgizacje) — nie w doku zdalnym ani między sesjami”*.
- **Chrom z odzysku w „Wymianie” (`ItemInfoPopover.tsx`):**
  - Gdy `tile.dirty === true`, dymek pokazuje nad opisem pasek ostrzegawczy: *„Brudny chrom — przed
    wszczepieniem wymaga Oczyszczenia u Medyka (z ryzykiem zniszczenia)”*.
  - Gdy oglądany kafel na półce „Wymiany” jest wpisem `cyberware` (np. odkupiony przez pasera albo
    położony ręką MG), dymek pokazuje także linię `ChromeFitLine` dla kupującej postaci oraz dopisek
    o dodatkowej robociźnie montażu u Medyka.

### 2. Spójność `ChromeFit` z serwerem i czytelne odmowy

- **Brudny chrom w `cpredChromeFitBody` (`shared/systems/cpred/chromefit.ts`):**
  - Wiersze z `row.dirty === true` nie trafiają do `withGear` (nie liczą się jako gotowa podstawa).
  - Jeśli brakuje podstawy, ale gracz ma w Wyposażeniu **brudną** sztukę właściwej podstawy, werdykt
    to **`dirtyFoundation`** (`ok: false`, `confirm: true`, komunikat: *„Podstawa w plecaku jest
    brudna (<nazwa>) — najpierw Oczyszczenie u Medyka”*, z linkiem do czystej podstawy w Kompendium).
- **Opcje `bioLimb` (`chromefit.ts`):**
  - `cpredChromeRequirementText` dla wpisu z `bioLimb: true` składa opis:
    *„Cyberręka (podstawa) · 1 gniazdo — lub jako jedyna opcja w zwykłej ręce”* (analogicznie dla
    nogi).
  - Gdy postać bez cyberkończyny pasuje wyłącznie dzięki kończynie biologicznej, komunikat `fits`
    mówi wprost: *„Pasuje do zwykłej (biologicznej) ręki — zajmie jedyne miejsce”*.
- **Wszczepy wbudowujące rzecz pacjenta (`builtIn`, etap 79e2):**
  - `CPRED_CHROME_EXTRA_REQUIREMENTS` obejmuje poza `cyberware.cyberdek` także *Wysuwaną broń
    białą* i *Wysuwaną broń dystansową* (wykrywane po `cpredChromeCarrierSpecOf` /
    `cpredIsCyberdeckPiece`, nie po sztywnych id, więc działa i dla własnych/przykładowych wpisów).
  - `cpredChromeFit` dostaje opcjonalny stan broni/deku postaci (albo pomocniczą flagę
    `hasBuiltInSource`) i przy braku rzeczy do wbudowania zwraca ostrzeżenie **`missingBuiltIn`**
    (`ok: false`, `confirm: false`, z komunikatem spójnym z `CPRED_CHROME_BLOCK_MESSAGES`:
    *„Na montaż potrzebujesz jeszcze: jednoręcznej broni białej / dystansowej / cyberdeku”*).
  - Z `CompendiumPanel.tsx:1953` znika nieaktualny dymek *„VTT tego nie sprawdza — pilnuje MG”*
    (zastąpiony opisem, co sprawdza Medyk, a co pilnuje MG przy stole — np. Złącza interfejsu).
- **Koniec tautologii w `cyberwareInstallRefusalMessage` (`shared/systems/cpred/cyberware.ts`):**
  - Dla `MISSING_FOUNDATION` przy `bodySlot` zdanie nie używa już miejscownika pudełka
    (*„W Sprzęgu neuralnym nie ma cyborgizacji podstawowej”*), tylko nazywa brakującą podstawę:
    - `neural`: *„Brak podstawy: Sprzęg neuralny — najpierw wszczep Sprzęg neuralny (s. 111).”*
    - `cyberaudio`: *„Brak podstawy: Zestaw cyberaudio — najpierw wszczep Zestaw cyberaudio (s. 111).”*
    - `eyeRight` / `eyeLeft`: *„W prawym/lewym oku nie ma Cyberoka — najpierw wszczep Cyberoko (s. 111).”*
    - `armRight` / `armLeft`: *„W prawej/lewej ręce nie ma Cyberręki — najpierw wszczep Cyberrękę (s. 111).”*
    - `legRight` / `legLeft`: *„W prawej/lewej nodze nie ma Cybernogi — najpierw wszczep Cybernogę (s. 111).”*

### 3. Okno Medyka (`ChromeClinicWindow.tsx` + `chromeclinic.ts` + `chrome-clinic.ts`)

- **Rozszerzenie `ChromeOfferResult` / `CpredChromeItem` (`shared/systems/cpred/chromeclinic.ts`):**
  - Na poziomie oferty: `humanityCurrent`, `humanityMax`, `emp`, opcjonalny `merchantId` +
    `buyBackPct` (jeśli Medyk-NPC ma otwarty sklep) oraz `haggleDiscount?: number` +
    `haggleDealName?: string` (z `cpredHaggleDiscountAt(patientData.haggle, merchant.id)` — działa
    zarówno dla targu dobitego przy ladzie tego Medyka, jak i ogólnego targu nadanego przez MG).
  - Na poziomie `CpredChromeSlotChoice`: `slotsUsed`, `slotsCapacity` (dla pudełek z podstawą lub
    biologicznych), dzięki czemu lista `Miejsce` pokazuje `Prawa cyberręka (2/4 wolne)` albo
    `Prawa ręka (biologiczna, 1 wolne)`. Dla montażu samej podstawy (np. `Cyberoko`) etykieta
    zostaje czysta (`Lewe cyberoko`), co zachowuje czytelność i zgodność z istniejącymi selektorami.
  - Na poziomie `CpredChromeItem`:
    - `slots` (dla podstawy: ile daje gniazd) / `slotCost` (dla opcji: ile zajmuje);
    - `listedPrice?: number` (cena przed rabatem Fixera na `Z półki`, gdy `haggleDiscount > 0`;
      `price` to już cena po rabacie z `cpredHaggledPrice`);
    - `canBuyToGear?: boolean` — `true` wyłącznie dla `service === 'shelf'` i czipów
      `cyberwarePlayerPlugsIn(entry)` (`install === 'none'`, decyzja MG #1);
    - `pairedWarning?: boolean` (gdy `paired` i pacjent ma tylko 1 podstawę w tej parze);
    - `missingFoundationIds?: string[]` (id wpisów podstaw z katalogu — do klikalnego skrótu na
      półce albo do zakładki `Z plecaka`, gdy podstawa już leży w plecaku), `foundationInGear?: boolean`.
- **Kupno czipu „Bez operacji” do plecaka z półki Medyka (decyzja MG #1):**
  - `ChromeOperatePayload` dostaje opcjonalne `toGear?: boolean`, a `cpredChromeBill(offer, itemId,
    bodySlot, { toGear })` przyjmuje `toGear: true` wyłącznie dla pozycji z `service === 'shelf'`
    i `canBuyToGear === true`.
  - Tryb `toGear: true` **pomija** blokady miejsca w ciele (`NO_CHIP_SOCKET`, `MISSING_FOUNDATION`),
    nie wymaga `bodySlot` ani `skillId` (Umiejętność Czipu wybiera się dopiero przy wkładaniu),
    sprawdza limit wierszy `ITEM_ROWS_MAX`, pobiera `bill.price` na kartę Medyka, dopisuje czip do
    `patient.gear` (`cpredCatalogBoughtRow`), nie rzuca na UC i wysyła kartę ekonomii na czat.
  - W `ChromeClinicWindow.tsx` dla wybranej pozycji `shelf` z `canBuyToGear: true` stoi obok
    `Kup i wszczep` drugi przycisk **`Kup do plecaka — X ed`** (aktywny, gdy `!busy && canAfford`,
    nawet jeśli `Kup i wszczep` jest wyszarzone przez brak wolnego Gniazda czipów).
- **Targowanie Fixera na półce Medyka-NPC-a (decyzja MG #2):**
  - W `ChromeClinicWindow.tsx` na zakładce `Z półki`, gdy oferta zwraca `merchantId` (otwarty sklep
    Medyka-NPC-a, nie Medyk gracza), nad listą wyświetla się pasek **`<CounterHaggle>`** z
    `saleCut={0}` i nową opcją `onlyBuyDiscount` (filtrującą menu targów do `percent10` i
    `percent20`, żeby Fixer nie spalił jedynego rzutu przy ladzie na targ nieobsługiwany przy
    pojedynczym wszczepie, np. „6. sztuka gratis”). Dla postaci bez Zdolności Fixera komponent
    zwraca `null` i nie zajmuje miejsca.
  - Po zmianie `patient.data.haggle` na karcie klienta `ChromeClinicWindow` odświeża `chrome:offer`,
    więc ceny na `Z półki` natychmiast spadają o 10% / 20% (z przekreśloną ceną katalogową
    `listedPrice` obok `price`).
  - Przy realizacji **dowolnej** transakcji z `Z półki` (`Kup i wszczep` — także gdy Test montażu
    nie wyjdzie, bo zakup wszczepu został dokonany — oraz `Kup do plecaka`), jeśli `haggleDiscount > 0`,
    serwer w tym samym zapisie karty pacjenta czyści `haggle: null` oraz pasujące `counterHaggle`
    (`merchantId`), a na karcie czatu dopisuje linię rabatu (`Targ: <nazwa> −X% · cena z półki Y ed`).
  - Usługi `backpack`, `clean`, `remove`, `therapy` i `harvest` nigdy nie naliczają ani nie
    zużywają targu Fixera.
- **Ergonomia, rozmiar i zakładki okna (`ChromeClinicWindow.tsx`, `19-figures-exchange.css`, decyzja MG #3):**
  - Szerokość domyślna `min(35rem, calc(100vw - 24px))`, dodany **`<WindowResizeGrip>`** (jak
    w `ExchangeWindow` i `HelpWindow`), lista pozycji rośnie z wysokością okna (`flex: 1 1 auto`,
    `min-height: 12rem`).
  - **Zakładki:** zawsze widoczne 4 podstawowe (`Z półki`, `Z plecaka`, `Wyjęcie`, `Terapia` —
    `Z półki` nadal widoczna jako wyszarzona u Medyka bez sklepu, co zachowuje zgodność z `t77`);
    zakładki **`Oczyszczenie`** i **`Z ciała`** renderują się wyłącznie, gdy mają ≥ 1 pozycję
    (jeśli ostatnia sztuka w aktywnej zakładce `Oczyszczenie` / `Z ciała` zniknie po zabiegu,
    okno przełącza się automatycznie na pierwszą dostępną zakładkę).
  - Nad półką: obok szukajki i listy rodzin — checkbox **`Ukryj zablokowane`** oraz lista
    **`Sortuj:`** (Domyślnie rodzinami / Nazwa / Cena / UC).
  - W pasku zamówienia:
    - Wiersz informacyjny o pacjencie: **`Gotówka: X ed · Człowieczeństwo: Y / Z (EMP E)`**.
    - Metadane wybranej pozycji: **UC** (z `humanityLoss` albo `humanityLossFixed`, plus kara do
      sufitu `−2` / `−4` maks. Człowieczeństwa), **gniazda** (`daje 4 gniazda` / `zajmuje 2 gniazda`
      / `w Gnieździe czipów`), pełniejszy opis (pierwsze zdanie + rozwijane `Więcej` lub przewijany
      blok) + `W Kompendium →`.
    - Wyraźna linia ryzyka dla usług z Testem (`shelf`, `backpack`, `clean`, `harvest`):
      `Test Medyka PT 15` + dopisek *(porażka niszczy wszczep, bez zwrotu)*. Uwaga: element
      `.chrome-clinic-test` zachowuje sam tekst `Test Medyka PT N`, a ostrzeżenie stoi w osobnym
      elemencie obok — nie łamie asercji w `t77`.
    - Przy zablokowanej pozycji (`MISSING_FOUNDATION` / `NO_CHIP_SOCKET`): jeśli brakująca podstawa
      leży już w zakładce **`Z plecaka`**, przycisk **`Przejdź do „Z plecaka”: Cyberręka →`**;
      jeśli jest na półce Medyka — przycisk **`Wybierz na półce: Cyberręka →`** (od razu zaznacza
      ją na liście półki i czyści ewentualny filtr szukania).
    - Przy wszczepie parowanym bez drugiej podstawy (`pairedWarning`): bursztynowa notka
      *„Działa dopiero w parze (drugie Cyberoko / druga Cybernoga)”* — bez blokowania montażu.
    - W nagłówku okna: mały przycisk **`?`** otwierający Poradnik na zakładce „Cyborgizacja”.
- **Płynne przejście filtra `spot` po montażu podstawy:**
  - `cyberwareSpotLabel` rozróżnia etykietę podstawy od opcji, albo pasek w oknie Medyka pokazuje
    `Miejsce: Prawa cyberręka (podstawa)` / `Miejsce: Prawa cyberręka (opcje)`.
  - Po udanym zabiegu montażu podstawy przy aktywnym `spot.kind === 'foundation'` w tym pudełku
    `ChromeClinicWindow` automatycznie przełącza `spot` na `{ window: spot.window, kind: 'option' }`,
    dzięki czemu gracz od razu widzi opcje pasujące do świeżo wszczepionej kończyny/oka/Sprzęgu.

### 4. Kompendium — filtry, skróty, uczciwa cena robocizny i porządek komunikatów

- **Filtry kategorii `Cyborgizacje` (`CompendiumPanel.tsx`, `CatalogFilters.tsx`):**
  - Gdy wybrana kategoria to `cyberware` (i brak aktywnej karty wpisu):
    - Filtr **rodziny** (`Wszystkie`, `Cybersynapsy`, `Cyberoptyka`, `Cyberaudio`, `Cyberkończyny`,
      `Wewnętrzne`, `Zewnętrzne`, `Cybermoda`, `Borgizacje` — w układzie kompaktowego `<select>`
      lub zawijanych pigułek z licznikami).
    - Dwa szybkie przełączniki: **`Tylko podstawy`** (`foundation === true`) oraz **`Pasuje do
      postaci`** (`fit?.ok === true`, aktywny, gdy wybrana jest postać).
    - W `CatalogSortBar`: dla kategorii `cyberware` `statLabelOf('cyberware')` zwraca **`UC`**
      (sortowanie po średniej/stałej Utracie Człowieczeństwa z `cpredEntryStat`).
  - Przycisk **`? Poradnik`** w nagłówku listy/paska kategorii `cyberware`, otwierający `HelpWindow`
    na zakładce `chrome`.
- **Czytelniejsza lista (`shortStats` w `CompendiumPanel.tsx`):**
  - Dla `cyberware` zwraca: `[podstawa · ]Rodzina · [N gniazd / −N gn.] · [UC X] · Cena` (np.
    `Podstawa · Cyberkończyny · 4 gniazda · UC 2k6 · 5 000 ed` albo `Cyberoptyka · 1 gn. · UC 1k6 ·
    1 000 ed`).
  - Dzięki umieszczeniu `Podstawa` i rodziny w `.compendium-row-meta` (a nie w `.compendium-row-name`)
    tekst nazwy wiersza pozostaje czystą nazwą wpisu (zgodność z selektorami `t76` i `t77`),
    a jednocześnie od razu rozwiązuje problem identycznych nazw w różnych rodzinach (*Zmiantakty*).
- **Karta wpisu (`CompendiumEntryInfo` i `EntryCard`):**
  - Nowy wiersz **`Mechanika`** w `CompendiumEntryInfo` dla `cyberware`: wynik
    `describeCpredChromeMod(cpredChromeModOf(entry, 'cyberware'), skillName)` albo (dla wpisów
    czysto narracyjnych) *„opis przy stole — VTT tego nie liczy”* — dokładnie tak jak w
    `VehicleUpgradeStats`.
  - **Uczciwa informacja o robociźnie i dymek UC (decyzje MG #4 i #5):**
    - W `CompendiumEntryInfo` dymek `Montaż` zmienia się z *„operacja wliczona w cenę”* na
      *„PT montażu N. Z półki Medyka operacja w cenie; montaż chromu z Wyposażenia kosztuje dodatkowo
      robociznę X ed (s. 375).”*
    - W `CompendiumEntryInfo` dymek `Utrata człowieczeństwa` zmienia się z mylącego *„Stała wartość
      przy tworzeniu Postaci, rzut kośćmi w trakcie gry (s. 111).”* na *„Podczas gry przy wszczepianiu
      rzucasz kośćmi (wartość w nawiasie); pierwsza liczba to stała podręcznikowa z tworzenia
      postaci (s. 111) — w VTT chrom kupuje się już w grze.”* (Kreator Postaci pozostaje bez zmian).
    - Pod przyciskiem `Kup do Wyposażenia` u gracza (gdy `!playerChip`) widoczna linijka mówi:
      *„Wszczepia Medyk z Chirurgią — podejdź do jego figury. Montaż z Wyposażenia kosztuje
      dodatkowo X ed robocizny (PT N); z półki Medyka operacja jest w cenie.”* (zachowuje frazę
      *„Wszczepia Medyk z Chirurgią — podejdź do jego figury.”*, żeby nie łamać semantyki ani
      istniejącego wzorca).
    - Obok rzędu zakupu w Kompendium (dla wszystkich towarów, w tym chromu) wyświetlane jest saldo
      gotówki wybranej postaci (`Portfel: X ed`), a przy `ammoPayable > eddies` przycisk „Kup” jest
      wyszarzony z jasnym dymkiem *„Za mało eurodolców (masz X ed)”*.
- **Poziom sklepu 1 i `+` z sylwetki (`CompendiumPanel.tsx:315–319`):**
  - Gdy `installTarget` daje 0 wyników na `shelf`, ale w pełnym `order` (powyżej `shopTier`) istnieją
    pasujące wpisy, wylicza najniższy wymagany poziom `minTier` i wyświetla:
    *„Cyborgizacje w miejsce „Prawa cyberręka” wymagają poziomu sklepu 2 (Zawodowe) — kampania ma
    odblokowany 1 (Uliczne).”*
- **Sprzątanie przeterminowanych tekstów:**
  - `CompendiumPanel.tsx:479` i `897–900`: osobne, prawdziwe teksty dla gracza (*„Zwykłe Kompendium
    — zdejmij filtr miejsca”* / *„Ten wpis nie pasuje do miejsca „…” — kupisz go do Wyposażenia”*)
    zamiast *„wszczep wejdzie bez wskazanego miejsca”*.
  - `CyberwareBody.tsx:330`: gdy `catalogShopping === 'merchants'` i daleko od Medyka, etykieta `+`
    mówi *„zobacz w Kompendium (zakup u Medyka)”* zamiast *„kup w Kompendium”*.
  - `packages/client/src/socket.ts:5567`: `NOT_PURCHASABLE` poprawiony na ogólne *„Tego wpisu nie
    kupuje się w ten sposób.”*

### 5. Karta postaci — czipy i chrom w plecaku + skróty do Poradnika

- **`useHelpStore.openTab(tab: HelpTab)` (`stores/helpStore.ts`):** nowa akcja otwierająca okno
  „Poradnik” zawsze na wskazanej zakładce (i zapamiętująca ją).
- **Zakładka „Cyborgizacje” (`ChromePage` / `CyberwareBody.tsx`):**
  - Przycisk **`? Poradnik`** w wierszu nad sylwetką (przy `CyberwarePools`).
  - Kompaktowa sekcja **„W plecaku (czeka na montaż)”** (widoczna wyłącznie, gdy w `data.gear` jest
    co najmniej 1 wiersz wpisu `cyberware`):
    - Czysty wszczep z operacją: nazwa, ilość, ikona `cw-*` + jeśli Medyk stoi obok (`useSurgeonNear`)
      przycisk **`Wszczep u Medyka…`** (otwiera `ChromeClinicWindow` na zakładce `Z plecaka`
      z wybranym tym wszczepem!); jeśli daleko — podpowiedź *„Podejdź do Medyka z Chirurgią”*.
    - Brudny wszczep (`row.dirty`): nazwa + ikona noża + jeśli Medyk obok, przycisk
      **`Oczyść u Medyka…`** (otwiera `ChromeClinicWindow` na zakładce `Oczyszczenie` z tym wierszem).
    - Czip „Bez operacji” (`cyberwarePlayerPlugsIn`): dla gracza przycisk **`Włóż do Gniazda`**
      bezpośrednio w tym wierszu (z `ChipSkillPicker` dla Czipu Umiejętności), wysyłający to samo
      `sendCyberwareAction({ characterId, action: 'install', entryId, payment: 'installOnly', skillId })`
      co Kompendium!
- **Zakładka „Ekwipunek” → Plecak (`CharacterSheet.tsx`, `GearTab`):**
  - W `below` wiersza tabeli `gear` (tuż obok istniejącego komunikatu dla `row.dirty`):
    - Dla czystego wszczepu (`entry?.category === 'cyberware' && !row.dirty`):
      - czip „Bez operacji”: przycisk **`Włóż do Gniazda`** (+ `ChipSkillPicker` dla Czipu
        Umiejętności) bezpośrednio w wierszu plecaka;
      - zwykły wszczep: etykieta *„Wszczep — czeka na montaż u Medyka”* + jeśli Medyk stoi obok,
        przycisk **`Wszczep u Medyka…`**.

---

## Podetapy

### 84a — `shared`, serwer i wzorzec Kostki: spójne reguły, oferta Medyka, czipy „do plecaka”, targ Fixera i `ownGearHidden`

- [x] `shared/systems/cpred/chromefit.ts`: pomijanie `row.dirty` + werdykt `dirtyFoundation`,
      opis `bioLimb` w `cpredChromeRequirementText`, ostrzeżenie `missingBuiltIn` i dopiski
      dla *Wysuwanej broni białej / dystansowej* (po cechach, nie sztywnych id); testy `chromefit.test.ts`.
- [x] `shared/systems/cpred/cyberware.ts`: poprawa `cyberwareInstallRefusalMessage` dla
      `MISSING_FOUNDATION` (koniec z tautologią „w Sprzęgu neuralnym nie ma podstawy”); testy
      `cyberware.test.ts`.
- [x] `shared/systems/cpred/chromeclinic.ts`: rozszerzenie `CpredChromeOffer` / `ChromeOfferResult`
      o stan Człowieczeństwa/EMP, wolne gniazda w `CpredChromeSlotChoice`, `slotsProvided`/`slotCost`
      (pole `slots` zajęte przez pudełka `CpredChromeSlotChoice[]`), `listedPrice`, `canBuyToGear`
      (dla czipów `install === 'none'` na półce), `pairedWarning`, `missingFoundationIds`,
      `foundationInGear`, `merchantId`/`buyBackPct`, `haggleDiscount` / `haggleDealName`; rozszerzenie
      `cpredChromeBill` o `{ toGear?: boolean }` pomijające blokady ciała wyłącznie dla `canBuyToGear`;
      testy `chromeclinic.test.ts`.
- [x] `packages/server/src/realtime/chrome-clinic.ts` + `chromeclinic.ts` (typy protokołu): zasilenie
      nowych pól `chrome:offer`, naliczanie `cpredHaggleDiscountAt` na `shelf`, obsługa
      `ChromeOperatePayload.toGear` dla czipów „Bez operacji” (dodanie do `gear`, przelew na kartę
      Medyka, bez rzutu na UC) oraz zużywanie `haggle` i `counterHaggle` w tym samym zapisie przy
      transakcjach `shelf` (nigdy przy robociźnie/terapii); testy dymne serwera (`chrome-clinic.test.ts`).
- [x] `data/public/scenes/zaklad-ripperdoca/scene.json`: dodanie `"ownGearHidden": true` u Doktora
      Kostki; weryfikacja `scene-templates-map.test.ts` i testu wzorca na serwerze.

### 84b — Sklep ripperdoca, most „Wymiana” ↔ „🦾 Cyborgizacje…” i odnowione okno Medyka

- [x] Dwuklik na figurze ripperdoca z pustą półką „Wymiany” lub z asortymentem wyłącznie
      `cyberware` (`open.ts`, `chrome-clinic-ui.ts`, `MapArea.tsx`) otwiera od razu
      `🦾 Cyborgizacje…`.
- [x] Most w `MerchantPane.tsx` (baner + przycisk `🦾 Otwórz Cyborgizacje`) i w
      `ChromeClinicWindow.tsx` (`🤝 Sprzedaj chrom…` w nagłówku przy `buyBackPct > 0`, przez
      `openMerchantAtToken` w `open.ts`; oba okna zostają otwarte przez `windowStackStore`).
- [x] `ItemInfoPopover.tsx`: ostrzeżenie dla `tile.dirty` + `ChromeFitLine` (z `builtIn` w
      `useChromeFit` i linkiem przez `reveal`) i nota o robociźnie dla chromu w „Wymianie”.
- [x] `MerchantSection.tsx` (MG): osobny licznik półki chromu i ostrzeżenie przy `zdalny` /
      `Między sesjami`.
- [x] `CounterHaggle.tsx`: opcjonalna flaga `onlyBuyDiscount` filtrująca listę targów Fixera do
      rabatów procentowych (`percent10` / `percent20`) dla półki Medyka.
- [x] `ChromeClinicWindow.tsx` + `19-figures-exchange.css`: szersze okno (~35 rem) z
      `WindowResizeGrip`, 4 stałe zakładki + dynamiczne ukrywanie pustych `Oczyszczenie` i
      `Z ciała` (z powrotem na dostępną zakładkę po wyczyszczeniu ostatniej pozycji), pasek
      `CounterHaggle` na `Z półki` u Medyka-NPC-a (odświeżający `chrome:offer` po zmianie `haggle`
      i pokazujący przekreśloną cenę bazową), przycisk `Kup do plecaka — X ed` przy czipach
      `canBuyToGear`, filtr `Ukryj zablokowane`, sortowanie (`Domyślnie` / `Nazwa` / `Cena` / `UC`,
      dostępne nad zablokowanymi), pasek Człowieczeństwa/EMP, gniazda wpisu i wolne gniazda
      w `Miejsce`, wyraźna nota o zniszczeniu przy porażce, ostrzeżenie `paired`, klikalny skrót
      do brakującej podstawy (na półce albo w `Z plecaka`), automatyczne przejście `spot` z
      `foundation` na `option` po montażu, przycisk `?` (Poradnik na zakładce `chrome`).

### 84c — Kompendium: filtry cyborgizacji, skróty na liście, `Mechanika`, robocizna i komunikaty

- [x] `CompendiumPanel.tsx`, `CatalogFilters.tsx`, `compendiumStore.ts`, `compendium-chrome-ui.ts`,
      `07-ai-compendium.css`: kompaktowy `<select>` rodzin, przełączniki `Podstawy` i `Pasuje do
      postaci`, `? Poradnik`, sortowanie po `UC` (`cpredCyberwareUcStat` w `catalogsort.ts`, domyślnie
      rosnąco `UC ↑`), bogatsze `shortStats` (`shortCyberwareStats` — podstawa, rodzina, gniazda/czip,
      UC, cena w `.compendium-row-meta`).
- [x] `CompendiumEntryInfo`: wiersz `Mechanika` (`cpredDescribeCyberwareMechanics` w
      `shared/systems/cpred/chromemechanics.ts` obejmujący wszystkie moduły VTT / „opis przy stole —
      VTT tego nie liczy” wyłącznie dla wpisów czysto fabularnych), poprawione dymki `Montaż`
      (robocizna z Wyposażenia vs operacja w cenie z półki Medyka), `Utrata człowieczeństwa` (bez
      mylącego obiecywania chromu w Kreatorze Postaci) i `Do tego` (`cpredChromeExtraRequirements(entry)`).
- [x] `EntryCard`: widoczna kwota robocizny montażu pod `Kup do Wyposażenia` (z uwagą o półce
      Medyka), saldo `Portfel: X ed` i wyszarzenie płatnych przycisków przy braku ed dla obu ról
      (także w ofertach aut, zwierząt i ulepszeń), przycisk `? Poradnik` w nagłówku karty chromu.
- [x] Czytelny komunikat pustej listy po `+` na poziomie sklepu 1 (`spotBlockedMinTier` → wymagany
      poziom 2), osobny pusty stan dla filtrów cyborgizacji oraz sprzątanie przeterminowanych tekstów
      (`CompendiumPanel.tsx`, `CyberwareBody.tsx`, `socket.ts`).

### 84d — Karta postaci: czipy i chrom w plecaku + skróty do Poradnika

- [x] `stores/helpStore.ts`: `openTab('chrome')` (zrobione przy 84b dla przycisku `?` w oknie Medyka).
- [x] `CharacterSheet.tsx` (`GearTab` — Plecak) + `BackpackChrome.tsx` / `chrome-backpack-ui.ts`:
      `Włóż do Gniazda` (+ `ChipSkillPicker` dla pustego Czipu Umiejętności, etykieta `Nagrana:` dla
      nagranego; wyszarzenie z powodem u gracza przy braku Sprzęgu/Gniazda, aktywne u MG), plakietka
      `Wszczep — czeka na montaż u Medyka` + `Wszczep u Medyka…` przy czystych wszczepach,
      `Oczyść u Medyka…` przy brudnych (symetrycznie, decyzja MG #15) oraz `W Kompendium →` dla MG
      przy braku Medyka obok (decyzja MG #14).
- [x] `CharacterSheet.tsx` (`ChromePage`) + `BackpackChrome.tsx` + `sheet.css`: pasek
      `W plecaku (czeka na montaż)` nad sylwetką (decyzja MG #17: czyste, brudne, czipy z akcjami
      w jednym miejscu) oraz przycisk `? Poradnik` przy pulach Człowieczeństwa.
- [x] `chromeClinicStore.ts` + `chrome-clinic-ui.ts` + `ChromeClinicWindow.tsx`: obsługa focusu
      `tab: 'backpack' | 'clean'` z pre-selekcją wybranego wiersza (`itemId` → `gear:<entryId>` /
      `clean:<rowId>`) oraz strażnik `loadingOffer` chroniący przed wyzerowaniem zakładki przez starą
      ofertę.

### 84e — E2E (`54-cyborgizacje/t84-chrom-zakupy.spec.ts`), przepięcie istniejących speców i oględziny

- [x] Nowa stała specyfikacja **`packages/e2e/specs/54-cyborgizacje/t84-chrom-zakupy.spec.ts`**
      (`@szybkie`, na punkcie `po-T6`, scena „Zakład ripperdoca”, gracze w **Firefoksie**, MG
      w **Chromium**). Scenariusze:
  1. **Sklep Kostki bez prywatnego sprzętu + dwuklik + most okien:**
     - sprawdzenie w „Wymianie” (otwartej z menu figury), że osobista broń i kurtka Kostki nie stoją
       na półce;
     - widoczny baner-most kierujący do `🦾 Cyborgizacje…`, klik otwiera okno Medyka;
     - dwuklik na figurze Kostki otwiera od razu `🦾 Cyborgizacje…` (nie „Wymianę”);
     - klik `🤝 Sprzedaj chrom…` w oknie Medyka otwiera „Wymianę” i pozwala sprzedać wyjęty/kupiony
       wszczep za 50% ceny.
  2. **Kompendium — nawigacja, `Mechanika`, portfel i cena robocizny:**
     - filtr rodziny (*Cyberoptyka*), przełącznik `Podstawy` (dokładnie 5 podstaw z opisem w meta),
       przełącznik `Pasuje do postaci`, sortowanie po `UC`;
     - dwa wpisy o tej samej nazwie (*Zmiantakty*) odróżnialne już na liście po rodzinie;
     - karta wpisu pokazuje wiersz `Mechanika`, widoczną robociznę montażu pod `Kup do Wyposażenia`
       oraz saldo portfela (przycisk wyszarzony, gdy postać ma mniej ed niż cena);
     - klik `? Poradnik` w Kompendium otwiera Poradnik na zakładce „Cyborgizacja”.
  3. **Spójność `ChromeFit` z serwerem:**
     - brudna Cyberręka w plecaku (`dirty: true`) daje przy Cyberdeku ostrzeżenie o brudnej
       podstawie (nie `✓ Pasuje`);
     - *Pazury* (`bioLimb`) pokazują w `Wymaga` dopisek o ręce biologicznej spójny z werdyktem `✓`;
     - *Wysuwana broń biała* bez jednoręcznej broni białej w ekwipunku ostrzega przed zakupem.
  4. **Poziom sklepu 1 i `+` z sylwetki:**
     - po obniżeniu poziomu sklepu kampanii do 1 klik `+` na pustej prawej cyberręce wypisuje
       komunikat o wymaganym poziomie 2 (Zawodowe), a nie *„Nic w Kompendium nie pasuje”* (po
       kroku powrót na poziom kampanii).
  5. **Okno Medyka — kontekst decyzji, ukryte puste zakładki, skrót do podstawy i `podstawa → opcje`:**
     - w oknie Kostki na czystej wizycie widoczne są 4 zakładki (`Z półki`, `Z plecaka`, `Wyjęcie`,
       `Terapia`), a `Oczyszczenie` i `Z ciała` są ukryte; gdy gracz dostanie brudny wszczep do
       plecaka, zakładka `Oczyszczenie` pojawia się automatycznie;
     - widoczne Człowieczeństwo i EMP pacjenta, gniazda wpisu, ostrzeżenie o ryzyku zniszczenia
       oraz wolne gniazda w `Miejsce`;
     - klik zablokowanej opcji (np. *Cyberdek* bez ręki) pokazuje czytelny komunikat bez tautologii
       oraz przycisk skoku do `Cyberręki` na półce (a po jej kupnie do plecaka — skok do `Z plecaka`);
     - po kliknięciu `+` w pustej prawej ręce i zamontowaniu Cyberręki u Kostki filtr `Miejsce`
       przechodzi automatycznie na opcje tej ręki i pokazuje opcje gotowe do montażu;
     - przy jednym Cyberoku opcja parowana pokazuje notkę o parze.
  6. **Czipy „do plecaka” z półki Medyka + targ Fixera na półce (decyzje MG #1 i #2):**
     - postać bez Gniazda czipów wybiera na `Z półki` Kostki *Czip pamięci* (`Bez operacji`):
       `Kup i wszczep` jest zablokowane, ale `Kup do plecaka` jest aktywne i dodaje czip do
       Wyposażenia bez utraty Człowieczeństwa (natomiast przy zwykłym wszczepie przycisk
       `Kup do plecaka` nie pojawia się);
     - Fixer na `Z półki` Kostki widzi pasek `CounterHaggle` (tylko rabaty procentowe); z dobitym
       targiem `−10%` ceny na `Z półki` spadają o 10% (widać cenę przekreśloną i po rabacie),
       natomiast robocizna w `Z plecaka` zostaje po pełnym cenniku; po zakupie z półki rabat
       schodzi z karty i znika z cennika.
  7. **Plecak, czipy z karty i skróty do Poradnika:**
     - kupiony Czip pamięci oraz Czip Umiejętności (z wyborem Umiejętności) trafiają do Wyposażenia
       i gracz wkłada je **bezpośrednio z karty postaci** (Plecak / pasek „W plecaku” na zakładce
       Cyborgizacje), bez wracania do Kompendium;
     - czysty wszczep w plecaku ma skrót `Wszczep u Medyka…` otwierający okno Medyka na `Z plecaka`
       z zaznaczonym wszczepem;
     - skróty `? Poradnik` na karcie postaci i w oknie Medyka otwierają zakładkę „Cyborgizacja”
       (nawet jeśli wcześniej otwarto „Skróty klawiszowe”).
  8. **MG i brudny chrom z odzysku w „Wymianie”:**
     - MG w `MerchantSection` Kostki widzi licznik pozycji chromu (nie `0 pozycji`);
     - po sprzedaży brudnego wszczepu handlarzowi klik w kafel w „Wymianie” pokazuje w
       `ItemInfoPopover` ostrzeżenie o brudnym chromie oraz `ChromeFitLine`.
- [x] Przegląd i dostosowanie istniejących testów w `packages/e2e/specs/54-cyborgizacje/`:
      `t76-sylwetka.spec.ts`, `t77-chrom-u-medyka.spec.ts`, `t77b-zaklad-ripperdoca.spec.ts`,
      `t80-wyciecie.spec.ts`, `t81-poradnik.spec.ts` oraz `t79-k01-k03-montaz`, `t79-k04-k20-rece`,
      `t79-k06-odmowy`, `t79-k12b-wbudowane`, `t79-k18-lup-wymiana`, `t79-katalog` i `fixtures/chrom.ts`
      (pełna suita `54-cyborgizacje` zielona: 282/282).
- [x] Oględziny w przeglądarce: **Firefox** (gracz) i **Chromium** (MG).
- [x] Dokumentacja: umowy w `docs/etapy/umowy-kodu.md` (`postac`, `ekwipunek`, `ui`, `karta`), odhaczenie
      wpisu z 04.12 w `docs/etapy/POMYSLY.md`, wpis w `docs/etapy/POSTEP.md` i
      `docs/etapy/archiwum/tabela-etapow.md`.

---

## Kryteria ukończenia

- [x] Podwójny klik na ripperdocu z samą półką chromu (Doktor Kostka) otwiera `🦾 Cyborgizacje…`;
      „Wymiana” nie wystawia prywatnej broni/pancerza Kostki i ma przycisk-most do `🦾 Cyborgizacje…`,
      a okno Medyka linkuje z powrotem do skupu w „Wymianie”.
- [x] Gracz kupujący chrom w Kompendium widzi przed kliknięciem pełny koszt robocizny (i porównanie
      z półką Medyka), saldo gotówki, wiersz `Mechanika`, skrót parametrów na liście oraz filtry
      rodziny, podstaw i dopasowania.
- [x] Okno `ChromeClinicWindow` jest rozciągalne (~35 rem), ukrywa puste zakładki `Oczyszczenie`
      i `Z ciała`, pozwala kupić czip „Bez operacji” z półki do plecaka oraz skorzystać z targu
      Fixera na `Z półki` u Medyka-NPC-a (bez rabatu na robociźnie/terapii), pokazuje
      Człowieczeństwo/EMP, wolne gniazda, ryzyko zniszczenia, ostrzeżenie o parowaniu, sensowne
      komunikaty braku podstawy z klikalnym skrótem do niej i płynnie przechodzi z podstawy do
      opcji po montażu.
- [x] `ChromeFit` zgadza się z serwerem dla brudnego chromu, `bioLimb` i `builtIn`; `+` na
      poziomie sklepu 1 tłumaczy blokadę poziomu zamiast pisać „Nic nie pasuje”.
- [x] Czip „Bez operacji” da się włożyć bezpośrednio z karty postaci, a czysty i brudny chrom
      w plecaku mają widoczny status i skrót do Medyka; Poradnik jest dostępny jednym kliknięciem
      z karty, Kompendium i okna Medyka.
- [x] Testy jednostkowe `shared`, testy dymne serwera, nowa specyfikacja E2E `t84-chrom-zakupy`
      oraz cała suita `54-cyborgizacje` przechodzą na zielono; zmiany obejrzane w Firefoksie
      i Chromium.

---

## Poprawka 13.12 — cena chromu (pytania po etapie, decyzje MG)

| Pytanie | Decyzja MG |
| ------- | ---------- |
| Cyberręka 15 000 ed z Kompendium i 5 000 ed z półki | Pomyłka. Operacja jest w cenie zakupu także w Kompendium. |
| Czy wycinanie chromu ma się opłacać | Tak: Oczyszczenie za pół robocizny, z późniejszym montażem w cenie. |
| Co dostaje Medyk-gracz za opłacony montaż | Nic, jak NPC. |
| Ekrany graczy | Co najmniej 2K, nikt na laptopie — filtry i sortowanie bez zmian. |
| Czy ktoś przeszedł ścieżkę przy stole | Jeszcze nikt; przejście w przeglądarce 2560×1440 w tej poprawce. |

- [x] `shared`: `fittingPaid` na wierszu Wyposażenia, `cpredWithFittingPaid`, `cpredChromeCleanPrice`,
      osobna pozycja `gear-paid:` w ofercie Medyka.
- [x] Serwer: znacznik przy `economy:buy` i po Oczyszczeniu, montaż za 0 ed u NPC-a, Medyka-gracza i MG.
- [x] Klient: „montaż opłacony” albo kwota przy wszczepie w plecaku, na pasku karty, w oknie Medyka
      i w dymku; teksty Kompendium i Poradnika, w tabeli Poradnika kolumna z ceną Oczyszczenia.
- [x] Testy jednostkowe i serwera, E2E `54-cyborgizacje` i T6a pod nowe ceny.
