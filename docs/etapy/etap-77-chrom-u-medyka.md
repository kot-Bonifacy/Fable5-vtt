# Etap 77 — Chrom u Medyka: wszczepia się tylko u chirurga stojącego obok

Zlecenie MG z 03.12.2026 (po zamknięciu etapu 76). Gracz ma kupować chrom jak każdy towar,
ale **wszczepiać go wyłącznie u Medyka z rozwiniętą Chirurgią, stojąc obok jego figury** —
u NPC-a (np. Doktor Wróbel ze sceny „Klinika weterynaryjna”) albo u postaci gracza z tą Rolą.
MG pomylił się, sądząc, że CP RED ma osobną Rolę „ripperdoc”; ripperdoc to po prostu Medyk
z Chirurgią (specjalność Zdolności „Medycyna”).

**Stan na dziś (diagnoza z kodu, 03.12).**

- Gracz montuje chrom z Kompendium („Zainstaluj”): własny Medyk z Chirurgią (`surgeon.kind:
  'character'`) albo prośba do Medyka innego gracza (`cyberware:request`, negocjacja ceny na
  czacie, `realtime/surgery.ts`). Odległość się nie liczy. MG montuje wprost, także „ripperdokiem
  MG” (jedna liczba).
- Wyjęcie wszczepu to „Usuń wszczep” w panelu szczegółów karty (76c): wszczep znika, nic nie
  wraca do Wyposażenia, nic nie kosztuje.
- Terapia Człowieczeństwa (s. 229) to przycisk MG pod pulami na stronie „Cyborgizacje”
  (`runTherapy`, cennik domowy ×2, Test Technologii Medycznej rzuca MG ręką).
- Klinika NPC-a (66h2, `medicalService`, `realtime/clinic.ts`, „🩺 Leczenie…” w menu figury)
  leczy wyłącznie Rany i PW; zasięg ręki (`CLINIC_OUT_OF_REACH`), Testy z karty lekarza.
- Asortyment handlarza (`Merchant.assortment`, `CPRED_ASSORTMENT_CATEGORIES`) **nie ma kategorii
  Cyborgizacje** — żaden sklep nie sprzedaje chromu.
- Notatka Doktor Wróbel w scenie mówi: „Montaż chromu: okno montażu w Kompendium gracza,
  operuje ripperdoc MG z liczbą 16” — obejście, które ten etap zastępuje.

**Zależności:** 23a/23b (montaż, cena, Utrata Człowieczeństwa), 41 (prośba do Medyka), 48c
(znaleziony wszczep w Wyposażeniu), 66h2 (klinika NPC-a), asortyment handlarza (02.11), 76
(sylwetka, `bodySlot`). Wszystkie ukończone.

## Decyzje MG (03.12)

1. **Usługi u Medyka:** wszczep z jego półki, montaż przyniesionego (z Wyposażenia), wyjęcie
   wszczepu, terapia Człowieczeństwa.
2. **Test montażu rzuca serwer z karty Medyka** (TECH + Chirurgia + 1k10 przeciw PT miejsca,
   s. 226); porażka niszczy wszczep — słaby chirurg to ryzyko.
3. **Gracz kupuje chrom w Kompendium, ale wszczepia tylko u Medyka.** „Zainstaluj” u gracza znika;
   kupiony wszczep ląduje w Wyposażeniu.
4. **Trzeba stać obok figury Medyka** (gracza albo NPC-a).
5. **Ripperdoc = Medyk z rozwiniętą Chirurgią** (np. Doktor Wróbel), nie osobna Rola.
6. **Wyjęcie: wszczep wraca do Wyposażenia, płaci się robociznę** (jak montaż znalezionego,
   s. 375).
7. **Medyk-gracz działa jak NPC:** pacjent otwiera okno przy jego figurze (cennik bez negocjacji),
   a Medyk tylko zatwierdza „Operuję”. Negocjacja ceny z #41 odchodzi.
8. **Montaż z plecaka zawsze kosztuje robociznę s. 375** (100 / 500 / 1000 ed × cennik domowy),
   także za wszczep kupiony w Kompendium — bez znacznika „operacja opłacona”. Wszczep z półki
   Medyka kosztuje cenę katalogową z operacją w cenie (s. 111), więc półka wychodzi taniej niż
   Kompendium + montaż.
9. **Półkę chromu ustawia MG w asortymencie:** nowa kategoria „Cyborgizacje” (poziom 0–4)
   w `Merchant.assortment`, a Medyk-NPC ma przy karcie sklep jak Piotrówna. Medyk-gracz półki nie
   ma — tylko montaż przyniesionego, wyjęcie i terapia.
10. **Osobne okno „🦾 Cyborgizacje…”** w menu figury Medyka-chirurga — nie zakładka w „🩺 Leczenie…”
    (MG 03.12, druga runda). Okno leczenia Ran zostaje bez zmian.

## Decyzje MG (03.12, sesja 77a)

11. **Czip „Bez operacji” gracz wkłada i wyjmuje sam, bez Medyka** (MG 03.12, zmiana decyzji
    z początku sesji 77a): `character:cyberware` przepuszcza gracza przy wpisie `install: 'none'`
    (`cyberwarePlayerPlugsIn`) — montaż **z Wyposażenia** (`installOnly`, 0 ed; „Zainstaluj” za cenę
    → `CHIP_FROM_GEAR`, bo chrom kupuje się do plecaka — decyzja 3), wyjęcie do Wyposażenia. U Medyka
    czip też da się włożyć (0 ed, bez Testu). Galeria zostaje u Medyka z Testem PT 13; wyjątek s. 226:
    Medyk sam sobie wszczepi chrom z galerii.
12. **Półka: katalog × mnożnik sklepu** (`priceMul`), jak każda półka handlarza.
13. **Terapia tylko u Medyka z Technologią Medyczną ≥ 1** — bez niej pozycja wyszarzona
    (`NO_MEDTECH_SKILL`), a nie Test z poziomem 0.

## Rozstrzygnięcia bez pytań (do słowa MG)

- **Kto jest Medykiem-chirurgiem:** karta z Rolą Medyk i Chirurgią ≥ 1 (`medicine.surgery`);
  NPC dodatkowo „Przyjmuje pacjentów” (`medicalService`), jak klinika. Jedna funkcja w `shared`
  (`cpredSurgeonOffers(card)`), także dla Medyka-gracza. Sam sobie nikt nie wszczepi (`SELF_INSTALL`
  zostaje — poza galerią potrzebny ktoś drugi, s. 226).
- **Okno „🦾 Cyborgizacje…”** (decyzja 10) ma sekcje **Z półki** · **Z plecaka** · **Wyjęcie**
  · **Terapia** (terapia trafia tu, bo leczy skutki chromu, nie Rany). Pozycja w menu figury jest
  tylko przy Medyku z Chirurgią (NPC z „Przyjmuje pacjentów”); zasięg ręki jak w klinice
  (`CPRED_MELEE_REACH_M`). Figura niesie to publicznie jak `TokenView.clinic` (nowe pole, np.
  `TokenView.chromeClinic`), osobny magazyn i komponent (`ChromeClinicWindow.tsx`).
- **Miejsce na ciele wybiera się w oknie** (`bodySlotsForRow`, jak w panelu szczegółów 76c);
  serwer sprawdza je tą samą odmową co dziś (`cyberwareInstallRefusal(rows, entry, bodySlot)`).
- **Pieniądze idą na kartę Medyka** (NPC i gracz), wpisem w księdze jak w klinice.
- **Wyjęcie nie ma Testu** (podręcznik go nie podaje) i jest blokowane, dopóki w podstawie siedzą
  opcje (najpierw wyjmuje się opcje). Wyjęty wiersz trafia do Wyposażenia jako znaleziony
  wszczep (`cpredGearRowOfEntry`), a sufit Człowieczeństwa wraca jak dziś przy „Usuń wszczep”.
- **Terapia u Medyka:** tydzień terapii z cennikiem domowym (`HUMANITY_THERAPY_DEFINITIONS`), Test
  Technologii Medycznej rzuca serwer z karty Medyka przeciw PT 15 / 17; porażka — pieniądze
  przepadają, Człowieczeństwo nie wraca. Zegar świata się nie przesuwa (czas zostaje opisem jak
  w klinice).
- **„Usuń wszczep” w panelu szczegółów zostaje tylko u MG** (gracz wyjmuje u Medyka).
  „Kup” chromu w Kompendium podlega trybowi „Zakupy z katalogu: tylko u handlarzy” jak każdy towar.
- **„+” na sylwetce u gracza** otwiera Kompendium zawężone do miejsca z „Kup do Wyposażenia”
  i dopiskiem, że wszczepia się u Medyka. Gdy gracz stoi obok Medyka-chirurga, „+” otwiera jego
  okno „🦾 Cyborgizacje…” z tym miejscem.
- **MG** montuje, wyjmuje i prowadzi terapię jak dotąd (Kompendium, panel, „ripperdoc MG”).
- **Scena „Klinika weterynaryjna”:** Wróbel dostaje sklep z chromem (asortyment Cyborgizacje)
  i nową notatkę usług zamiast obejścia z „ripperdokiem MG”.

## Poza zakresem (do `POMYSLY.md`)

- Czas operacji i terapii na zegarze świata (tydzień terapii, doba w szpitalu).
- Skup chromu przez Medyka (odkup wyjętego wszczepu).
- Negocjacja ceny z Medykiem-graczem (odeszła z decyzją 7).

## Podetapy

### 77a — `shared` i serwer: Medyk-chirurg, oferta, montaż, wyjęcie i terapia przy figurze

- [x] `shared`: `cpredSurgeonOffers(card)`, `cpredChromeOffer(pacjent, medyk, półka, rejestr)`
      (półka z asortymentu, plecak z robocizną s. 375, wyjęcia z blokadą podstawy, terapie)
      i `cpredChromeBill`; testy.
- [x] Serwer `realtime/chrome-clinic.ts`: `chrome:offer`, `chrome:operate` (zasięg, odmowy gniazd
      z `bodySlot`, Test z karty Medyka, Utrata Człowieczeństwa, pieniądze na kartę Medyka),
      `chrome:remove` (do Wyposażenia), `chrome:therapy`; Medyk-gracz zatwierdza kartą czatu.
- [x] Gracz: `character:cyberware` `install`/`remove`/`therapy` odmawiane (`CHROME_AT_MEDTECH`),
      MG bez zmian; `cyberware:request` (negocjacja) usunięte.
- [x] Testy dymne serwera.

**Odstępstwa przy 77a (03.12):**

- **Jedno zdarzenie zamówienia dla czterech usług** — `chrome:operate` z `itemId` (`shelf:` /
  `gear:` / `remove:` / `therapy:`) zamiast osobnych `chrome:remove` i `chrome:therapy`, wzorem
  `clinic:treat`: oferta i rachunek są jedne, więc i zdarzenie. Zamówienie to jedna pozycja naraz.
- **Karta zatwierdzenia to dalej rodzaj czatu `surgery`** — `SurgeryRequestEntry` dostał `itemId`,
  `service`, `price`, `surgeonTokenId` (pola #41 zostały opcjonalne dla starych kart), akcja
  `approve` i wycena zniknęły. `SurgeryRequest.tsx` przerobiony już teraz (guziki „Operuję” /
  „Odmawiam” / „Wycofaj”), bo stary kształt nie kompilował się z nowym typem — **nieoglądany**,
  zamówienia u Medyka gracza nie da się jeszcze złożyć z UI (77c).
- **Zrobione z wyprzedzeniem:** flaga figury `TokenView.chromeClinic` (serwer, pod menu z 77c)
  i kategoria `cyberware` w `CPRED_ASSORTMENT_CATEGORIES` (`shared`, półka `cpredAssortmentCyberware`
  — tylko osobny poziom kategorii, skup bez zmian). Edytor asortymentu MG pokaże „Cyborgizacje”
  sam z listy; jego oględziny i „Kup do Wyposażenia” w Kompendium — 77b.
- **Kompendium gracza:** z listy chirurgów zniknęli „Medycy innych graczy · poproś” (zdarzeń nie
  ma). „Zainstaluj” u gracza zostaje do 77b i kończy się odmową `CHROME_AT_MEDTECH` z polskim zdaniem.
- **Testy serwera:** `surgery.test.ts` usunięty (cała negocjacja), zastąpił go
  `chrome-clinic.test.ts` (11 testów: półka, plecak, wyjęcie z blokadą opcji, terapia z porażką,
  Medyczka gracza z „Operuję” i wycofaniem, odmowy). W `cyberware.test.ts` montaże kontem gracza
  przeszły na MG, a odmowy gniazd gracza sprawdza teraz okno Medyka.
- **E2E czerwone do 77d:** `30-rozgrywka/t6a-handel-rozwoj` (krok 6.3 — prośba do Iskry) i
  `54-cyborgizacje/t76-sylwetka` (montaż gracza z „+” i prośba) — przepięcie jest w planie 77d.

### 77b — Asortyment „Cyborgizacje” i półka chromu Medyka-NPC-a

- [x] Kategoria `cyberware` w `CPRED_ASSORTMENT_CATEGORIES` (edytor asortymentu MG), półka
      w oknie Medyka, nie w „Wymianie”.
- [x] Kompendium gracza: „Kup do Wyposażenia” zamiast „Zainstaluj” (tryb „tylko u handlarzy”).

**Decyzje MG i odstępstwa przy 77b (03.12):**

- **Karta wpisu u gracza (MG 03.12):** „Kup do Wyposażenia — X ed” i jedna linijka pod nią
  „Wszczepia Medyk z Chirurgią — podejdź do jego figury.”; wybór chirurga, „Zainstaluj”
  i „Znaleziony — montaż” zniknęły. Czip „Bez operacji” linijki nie ma, a gdy leży w Wyposażeniu
  wybranej postaci — dostaje „Włóż z Wyposażenia” (bez opłaty i Testu, decyzja 11). W trybie
  „tylko u handlarzy” przy chromie stoi „Kupisz u Medyka” (Wymiana chromu nie sprzedaje).
- **MG też ma płatne „Kup do Wyposażenia”** (MG 03.12), obok „Zainstaluj”, „Znaleziony —
  montaż”, darmowego „Do Wyposażenia” i „Dodaj za darmo” — jak przy każdym towarze.
- **Edytor asortymentu (MG 03.12):** pusta opcja „Cyborgizacje” pisze „nie wszczepia” (nie „jak
  pozostałe”), a opis pod siatką mówi, że półkę wystawia okno „🦾 Cyborgizacje…” Medyka
  z Chirurgią i że skup chromu bez osobnego poziomu idzie poziomem pozostałych.
- **Serwer:** `economy:buy` przyjmuje wszczep — wiersz Wyposażenia z nowej `cpredCatalogBoughtRow`
  (`shopping.ts`), z której korzysta też Wytwarzanie (`cpredFabricatedRow`). `purchasedSheetRow`
  dalej chromu nie zna (Wymiana, kreator, wzorce). Test `economy.test.ts` „kupiony wszczep ląduje
  w Wyposażeniu” zastąpił „cyborgizacji nie kupuje się tą drogą”.
- **Półka Medyka i „Wymiana”** — zrobione już w 77a (`cpredAssortmentCyberware`), tu tylko
  obejrzany edytor.
- **Oględziny:** tymczasowy spec na instancji E2E (`po-T6`, nie w repo) — MG w Chromium (edytor
  asortymentu Pasera, karta Cyberoka), Marek w **Firefoksie** (Cyberoko: zakup do Wyposażenia
  i linijka; Czip pamięci: zakup, „Włóż z Wyposażenia”, odmowa bez Gniazda czipów na czacie).

### 77c — Klient: okno „🦾 Cyborgizacje…” przy figurze Medyka, „+” u gracza

- [x] Pozycja „🦾 Cyborgizacje…” w menu figury, okno z sekcjami (półka, plecak, wyjęcie, terapia),
      wybór miejsca, cena, „Operuj” / prośba do Medyka-gracza.
- [x] „+” na sylwetce u gracza (Kompendium z „Kup” albo okno Medyka obok), panel szczegółów bez
      „Usuń wszczep” u gracza.
- [x] Oględziny w Firefoksie.

**Decyzje MG i odstępstwa przy 77c (04.12):**

- **Układ okna (MG 04.12):** cztery zakładki usług z licznikami (Z półki · Z plecaka · Wyjęcie ·
  Terapia; pusta wyszarzona), lista pozycji (ikona, nazwa, miejsce montażu i PT, cena) i pasek
  zamówienia pod nią: nazwa z UC i pierwszym zdaniem opisu, miejsce na ciele (lista pudełek,
  zajęte z dopiskiem „nie wejdzie”), „Test Medyka PT N” / „bez Testu”, gotówka i przycisk ze
  słowem usługi („Kup i wszczep” / „Wszczep” / „Wyjmij” / „Terapia — X ed”; u Medyka gracza
  „Poproś Medyka — X ed” i dopisek, że zamówienie czeka na „Operuję”).
- **Półka (MG 04.12):** pole szukania i lista rodzin; „+” z sylwetki zawęża półkę i plecak do
  miejsca (pasek „Miejsce: … ✕”) i otwiera plecak, gdy coś w nim pasuje.
- **Niedostępne (MG 04.12):** wyszarzone na końcu swojej listy, cena przekreślona, powód w dymku
  i w pasku zamówienia (to samo zdanie co odmowa serwera).
- **Panel szczegółów gracza (MG 04.12):** zamiast „Usuń wszczep” — „Wyjmij u Medyka…” tylko przy
  Medyku z Chirurgią obok (okno na zakładce Wyjęcie z tym wszczepem); daleko od Medyka nic.
  Czip „Bez operacji” — „Wyjmij do Wyposażenia” (decyzja 11). MG bez zmian.
- **Bez pytań:** „+” kratki czipu u gracza idzie zawsze do Kompendium („Włóż z Wyposażenia”, czip
  wkłada się samemu); etykiety „+” u gracza mówią „wszczep u Medyka” albo „kup w Kompendium”,
  a pasek Kompendium „Pasuje do:” zamiast „Montaż:” — **E2E `t76-sylwetka` szuka starych
  napisów u Marka (przepięcie w 77d)**. Pozycja w menu stoi także przy własnej figurze Medyka
  (sam sobie z galerii) i u MG; okno MG ma wybór pacjenta (z Medykiem na końcu, „sam sobie”).
- **`chromeOffer` bez kolejki kości** (`emitTableAck`): okno otwarte z panelu karty tuż po
  zabiegu stało puste, dopóki kości montażu się nie dokręciły, a spóźnione potwierdzenie
  poprzedniego zamówienia kasowało nowe zaznaczenie (oba złapane na oględzinach; potwierdzenie
  z innego otwarcia okna nic już nie zmienia).
- **Oględziny:** tymczasowy spec na `po-T6` (usunięty) — „Klinika weterynaryjna” ze wzorca,
  Wróbel ze sklepem (asortyment Cyborgizacje 4); Marek (Kowal) w **Firefoksie**: menu, półka
  (szukanie, rodzina, wyszarzona opcja z powodem), wszczep z półki z Testem z karty Wróbel,
  „Wyjmij u Medyka…” → Wyjęcie do Wyposażenia, plecak z miejscem, terapia, „+” prawego oka;
  Medyczka gracza Iskra (Ola, Firefox): „Poproś Medyka” → karta czatu → „Operuję”; MG w Chromium.
  Ikony półki w Firefoksie dochodzą po ~1–2 s przy pierwszym otwarciu (pierwsze wczytanie masek).

### 77d — Scena „Klinika weterynaryjna”, E2E i domknięcie

- [x] Wróbel: sklep z chromem i nowa notatka usług; wzorzec i paczka.
- [x] E2E `54-cyborgizacje/t77-chrom-u-medyka` (kupno w Kompendium → montaż u Wróbel z Testem,
      półka, wyjęcie do Wyposażenia, terapia, odmowa z daleka, Medyk-gracz z „Operuję”); przepięcie
      `t6a-handel-rozwoj` (6.3: prośba do Iskry), `t76-sylwetka` (odmowa przez prośbę; u Marka etykiety „+” „kup w Kompendium” i pasek „Pasuje do:” od 77c), `t71-technik`.
- [x] Umowy (`postac`, `ekwipunek`), `POMYSLY.md`.

**Decyzje MG i odstępstwa przy 77d (04.12):**

- **Półka Wróbel (MG 04.12):** chrom **do poziomu 3** (asortyment `{ base: 0, categories:
  { cyberware: 3 } }` — poziom 4, czyli borgware i Cyberwąż z nadpisania, na półkę nie wchodzi),
  cena **100% katalogu**, sklep „Łapa i Chrom — chrom po godzinach” przy figurze (`access: reach`,
  bez „między sesjami”). Innych towarów i skupu nie ma (pozostałe 0).
- **Notatka „USŁUGI I CENY”:** obejście z „ripperdokiem MG” zastąpione opisem okna „🦾
  Cyborgizacje…” (półka, plecak z robocizną Galeria 1000 / Klinika 5000 / Szpital 10 000 ed,
  wyjęcie, terapia). **Odwyk od uzależnień zostaje u MG** (MG 04.12) — tydzień terapii z karty
  postaci, Test rzuca MG za Doktor.
- **Punkty kontrolne (MG 04.12):** T6a przebiegnięte od `po-T5` tylko jako sprawdzenie (6.2 `@llm`
  pominięte bez bramy AI), a **`po-T6a` i `po-T6` zostały stare** (kopia odłożona i przywrócona).
  `t76` i `t77` jadą na dotychczasowym `po-T6` (Cyberoko Kowala bez miejsca); odświeżenie łańcucha
  — w `zaleglosci.md`.
- **T6a 6.3 po nowemu:** `character:cyberware` gracza → `CHROME_AT_MEDTECH`; MG dopłaca Kowalowi
  robociznę (5000 ed, `economy:adjust`), Marek kupuje Cyberoko w Kompendium, Kowal podchodzi od
  baru do Iskry (8, 8), „🦾 Cyborgizacje…” → Z plecaka → prawe oko → „Poproś Medyka — 5 000 ed”,
  Ola „Operuję”; potem Kowal wraca do baru (T6b zaczyna od marszu stamtąd).
- **`t76` po nowemu:** „+” ostatniej kratki u Marka (Iskra obok) otwiera jej okno z miejscem —
  Skaner medyczny z plecaka (kładzie MG) wyszarzony, serwer odmawia `NO_SLOTS_HERE` bez karty
  prośby; gracz nie ma „Usuń wszczep”, tylko „Wyjmij u Medyka…”, kratkę zwalnia MG; czip Oli
  kupiony do Wyposażenia, bez Gniazda — odmowa przy „Włóż z Wyposażenia”, z Gniazdem — wchodzi
  bez opłaty. **`t71-technik` bez zmian** (montaż MG zielony).
- **Wyścig w `t76` (złapany przy 77d):** łata miejsca Cyberoka od Marka wysłana, zanim jego karta
  dostała `humanityLoss` Techskanera po animacji rzutu UC, kończyła się `ITEM_LOCKED` — test czeka
  teraz, aż karta klienta zrówna się z bazą (pułapka na górze `testy`).
- **Oględziny:** gracze E2E jeżdżą w **Firefoksie** (`t77`, `t76`), MG w Chromium; UI nie zmieniało
  się od 77c, więc bez osobnego przebiegu oględzin.

## Kryteria ukończenia

- [x] Gracz nie wszczepi chromu inaczej niż u Medyka z Chirurgią, stojąc obok jego figury.
- [x] U Medyka działają: wszczep z półki (cena z operacją), montaż z plecaka (robocizna s. 375),
      wyjęcie do Wyposażenia (robocizna), terapia — Testy z karty Medyka, pieniądze na jego kartę.
- [x] Medyk-gracz: pacjent otwiera okno przy jego figurze, Medyk zatwierdza „Operuję”.
- [x] MG ustawia półkę chromu w asortymencie („Cyborgizacje”), Doktor Wróbel ją ma w scenie.
- [x] Gracz kupuje chrom w Kompendium do Wyposażenia; MG montuje jak dotąd.
- [x] Testy `shared` i serwera, E2E zielone; oględziny w Firefoksie w notatce sesji.
