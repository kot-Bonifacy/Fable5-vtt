# Etap 66h — Scena przykładowa „Klinika weterynaryjna” i plan testów leczenia

**Faza:** przed betą (zlecenie MG z 28.11 spoza planu) · **Wymaga etapów:** 66/66e/66g (wzorce
scen, zamki, pojemniki, przydział Specjalizacji we wzorcu), 30b (Medycyna, leczenie Ran
Krytycznych), 71 (Medyk po weryfikacji: farmaceutyki, kriopompa, Chirurgia na cudzej karcie),
23a/23b (montaż chromu, terapia), 37 (zegar świata) · **Stan:** 🟨 **66h1 ✅ 28.11** (scena +
plan testów), **66h2 ✅ 28.11** (płatne leczenie u NPC-a), 66h3 otwarte

## Skąd ten etap

MG (28.11): „na bazie tej mapy zbuduj nową przykładową scenę. Ma to być klinika weterynaryjna,
ale też ma ona świadczyć usługi dla półświatka przestępczego. Ma w niej być recepcjonistka, pani
lekarz weterynarii (która będzie w gabinecie czekała) i jakiś mężczyzna w poczekalni (który nie
będzie miał w rękach broni). Poza projektem sceny wykonaj też projekt testowania tej sceny na
potrzeby różnego typu leczenia graczy”. Mapa: `C:\AI\materialy\mapy\Cyberpunkowa klinika
weterynaryjna.png` (1024×1536, bez siatki).

## Decyzje MG z 28.11 (pytania na starcie)

1. **Mężczyzna w poczekalni to cywil z cyberpsem** — przypadkowy świadek, bez broni i chromu.
2. **Lekarka: Medyk Rangi 8** — gwiazda czarnego rynku, operuje pewnie nawet na PT 17.
3. **Usługi poza leczeniem ran: kriokomora i łóżko, terapia i odwyk, montaż chromu.** Apteki
   (sklepu z lekami) **nie ma**.
4. **Płatność za Ustabilizowanie i leczenie Ran Krytycznych — nowa mechanika** (cennik s. 225),
   osobny podetap.
5. **Projekt testowania: plan + stałe E2E** (jak przy „Sklepie Piotrówny”), gracz w Firefoksie.
6. **Bez obrony** — żadnych automatów ani Sieci; strefę neutralną chroni reputacja.
7. **Dodatki: pacjent na stole operacyjnym i depozyt broni** (cyberpies **nie** jest figurą).
8. **Mapa publiczna** (`data/public/scenes/klinika-weterynaryjna/map.webp`).
9. **Podział: 66h1 scena + plan testów, 66h2 płatne leczenie u NPC-a, 66h3 stałe E2E.**

## Podetapy

| podetap | zakres                                                                                         | stan     |
| ------- | ---------------------------------------------------------------------------------------------- | -------- |
| 66h1    | format wzorca (Medycyna, PW i Rany na starcie), wzorzec kliniki, testy, oględziny, plan testów | ✅ 28.11 |
| 66h2    | płatne leczenie u lekarki-NPC-a (cennik wg najwyższego PT, s. 225), nocleg                     | ✅ 28.11 |
| 66h3    | stałe E2E wg planu niżej (`49-leczenie/t66h-*`)                                                | ⬜       |

## 66h1 — co powstało (28.11)

- **Format wzorca (CP RED, `systems/cpred/scene-template.ts`):**
  - `system.medicine` — przydział Medycyny Medyka (`{ surgery, pharma, cryo }`), lustro
    `system.fabrication` z 66g: `readCpredTemplateNpcExtras` czyta wyrozumiale
    (`readCpredMedicine`), `cpredTemplateNpcFinish` kładzie na kartę razem z `pharmaPicks`
    w kolejności tabeli (`cpredLegacyPharmaPicks`), `cpredTemplateProblems` łapie krzywy
    przydział, przydział ponad Rangę i Medycynę poza Medykiem.
  - `system.hpCurrent` — PW na starcie (ranny NPC); przycinane do maksimum gotowej karty.
  - `system.injuries` — Rany Krytyczne na starcie, każda z alternatywami id kompendium (najwyżej
    4). Serwer (`realtime/scene-templates.ts`) zamienia pierwszą znaną na wiersz „nadany”
    (`namedCriticalInjuryRow`, ta sama droga co „Nadaj ranę” MG); nieznana idzie do `missing`.
- **Wzorzec `klinika-weterynaryjna`** (noc, widoczność dynamiczna, ciemno, start na ulicy przed
  wejściem, ambient „Ulica”, siatka 64 px = 16 × 24 kratek po 2 m):
  - **Doktor Wróbel** — Medyk R8, Medycyna: Chirurgia 4 (poziom 8), Farmaceutyki 2 (Antybiotyk,
    Dynadetoks), Obsługa kriosystemów 2 (kriopompa, dostęp do kriozbiornika); TECH 8, Pierwsza
    pomoc 8, Ratownictwo medyczne 8, Opieka nad zwierzętami 8; bez broni i pancerza; 2500 ed.
    Czeka w gabinecie, portret 41.
  - **Mira** — recepcjonistka bez Roli (Pierwsza pomoc 5, Ludzka percepcja 7), za ladą, portret 39;
    klucz do depozytu broni.
  - **Tadeusz Grzyb** — cywil na kanapie w poczekalni, bez broni; jego cyberpies Bruno leży
    w kojcu (fabularnie, nie figura). Portret 25.
  - **Kolec** (Valentinos) — na stole operacyjnym, **nieprzytomny, 6 / 40 PW, nieustabilizowany**,
    Rany: Zapadnięte płuco (leczy tylko Chirurgia) i Ciało obce (Łatanie usuwa trwale). Broń
    w depozycie. Portret 24 („tylko MG”).
  - **Ściany z mapy:** 26 łańcuchów — obrys ze ściętymi rogami, wejście (PT 13, otwarte
    w godzinach przyjęć), laboratorium (PT 15, z sali), sala operacyjna (drzwi z recepcji),
    szklana ściana kojców z drzwiami, kraty kojców, gabinet, sterylizatornia, magazyn leków
    (PT 13), ściana poczekalni, lada recepcji (bariera).
  - **Pojemniki:** depozyt broni za ladą (otwarty dla wszystkich, bez klucza — od 28.11: ciężki pistolet i nóż Kolca), szafa
    z lekami w magazynie (PT 13, klucz u Doktor: 3 Antybiotyki, 2 Turbo uzdrawiacze, 2 Stymy,
    Dynadetoks, torba medyka, skaner medyczny).
  - 7 osłon (lada × 2, stoły, kanapa, stolik, kriokomora), 24 światła, 8 notatek MG (o co
    chodzi, usługi i ceny, Doktor, Mira, Grzyb, Kolec, zaplecze, haki).
- **Testy:** `scene-templates-map.test.ts` (format: Medycyna, PW, rany, problemy; wzorzec z repo
  przechodzi walidację), `scene-templates.test.ts` › „Klinika weterynaryjna” (serwer na próbce:
  karta Doktor z przydziałem, Kolec ranny z raną z wpisu kampanii, druga rana i farmaceutyki
  w `missing`, bez Sieci i stref, klucze u obsady).

## Rozstrzygnięcia bez pytań (28.11)

1. **Siatka 64 px (16 × 24)** — mapa nie ma siatki; skala jak w poprzednich scenach (figura
   wielkości fotela), nie metry rysunku.
2. **Pokoje z rysunku:** laboratorium (lewy górny, wejście tylko z sali), sala operacyjna,
   kojce (szklana ściana z drzwiami od sali), gabinet, sterylizatornia (łóżko na noc), magazyn
   leków z dużą kriokomorą, recepcja i poczekalnia otwarte na korytarz.
3. **Przydział Doktor: Chirurgia 4 / Farmaceutyki 2 / kriosystemy 2.** Chirurgia 8 przechodzi
   PT 17 w 9 przypadkach na 10 (TECH 8 + 8 + k10 musi przebić PT), kriosystemy 2 to dokładnie „zarejestrowany Technik kriozbiorników” —
   kriokomora kliniki jest tym zbiornikiem. Turbo uzdrawiacza i Stymu Doktor sama nie robi —
   leżą w szafie (kupione).
4. **Kolec nieustabilizowany** — Doktor nie operuje bez potwierdzenia zapłaty od gangu; dzięki
   temu jest gotowym pacjentem dla Medyka drużyny.
5. **Na próbce z repo** (bez `data/private`) Kolec ma same PW bez ran, a szafa — apteczki
   zamiast leków (farmaceutyki serwer dokłada tylko obok danych z podręcznika). Na E2E
   i u MG braków nie ma.
6. **Do 66h2 ceny rozlicza MG ręką** (notatka „Usługi i ceny”: Testy z karty Doktor, ed przez
   „Wymianę”, montaż chromu jako „ripperdoc MG” z liczbą 16). _Od 66h2 leczenie ran i nocleg idą
   oknem „🩺 Leczenie…”; montaż chromu, terapia i odwyk dalej jak wyżej._

## Oględziny 66h1 (28.11)

Tymczasowy spec `packages/e2e/specs/99-klinika/klinika.spec.ts`, instancja E2E od `po-T6`
z `data/private`: MG w **Chromium**, Iskra (Ola, Medyk) w **Firefoksie**, 3/3 w 34 s:

1. MG: „Klinika weterynaryjna” z „Przykładowych” **bez braków kompendium**; ściany, drzwi, lada,
   kraty i osłony trafiają w rysunek (nakładka ścian na PNG w scratchpadzie i zrzut MG);
   Doktor `medicine` `{ surgery: 4, pharma: 2, cryo: 2 }`, Kolec 6 PW z Zapadniętym płucem
   i Ciałem obcym, stan „nieprzytomny”; karta Kolca u MG: „Poważnie Ranny”, „Naturalne leczenie
   nie ruszyło”.
2. Iskra na ulicy: noc, neon wejścia, wnętrze nieodkryte; w danych gracza bez notatek MG
   i `lockRule`.
3. Iskra przy stole operacyjnym: pasek akcji → „Ustabilizowanie” → pacjenci „Iskra, Kolec” →
   kubek: Pierwsza pomoc 18 vs PT 13, „Ustabilizowany”, `recovery.stabilized` Kolca `true`.

## Plan testów leczenia (projekt dla 66h3)

**Po co:** klinika jest jedynym miejscem, w którym przy jednym stole stoją lekarka-NPC Medyk R8,
pacjent-NPC z dwiema różnymi ranami, szafa z lekami i kriokomora. Specy 66h3 mają przejść
**każdą drogę leczenia postaci gracza** w tej scenie, z trzema „kto leczy”: lekarka-NPC (ręką
MG), Medyk drużyny, sama postać (Pierwsza pomoc, dawka, odpoczynek).

**Obsada i punkt startu:** punkt `po-T6` (jak oględziny): **Iskra** (Medyk, Ola, Firefox)
i **Kowal** (Solo, Marek, Firefox) jako pacjent; MG w Chromium gra Doktor Wróbel i Mirę. Rany
graczy zadaje MG ręką („Nadaj ranę”, PW strzałką) przed każdym krokiem — test nie zależy od
walki. Kości z `scriptDice`, zegar świata przestawia MG (`time:set`). Każdy spec kończy
kanarek: gracz nie widzi notatek MG, zamków, zawartości depozytu ani PW NPC-ów (tylko odsetek).

**Pokrycie dziś** — czego specy kliniki **nie** powtarzają: Specjalizacje Medyka w kreatorze
i partia farmaceutyków (`52-role/t71-medyk`, MED-01…MED-17), Ustabilizowanie Kowala poza walką
i odpoczynek przed nim (`30-rozgrywka/t6b`, 6.6b/6.6c), limity dawek i koniec tygodnia
kriozbiornika (`recovery.test.ts`, `work-cryo.test.ts`). Klinika dokłada **scenę, NPC-ów
i drogi między kartami**.

### Macierz (wiersz = krok specu)

| id  | droga leczenia                    | kto → komu                      | co sprawdza                                                                                                       | spec                 |
| --- | --------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------- |
| L01 | Ustabilizowanie poza walką        | Iskra → Kolec (NPC)             | pasek akcji, lista pacjentów w zasięgu ramienia, PT 13 Poważnie Rannego, `recovery.stabilized`                    | `t66h-stabilizacja`  |
| L02 | Ustabilizowanie siebie            | Kowal → Kowal                   | Pierwsza pomoc, lekko ranny PT 10, „w tym siebie” (s. 222)                                                        | `t66h-stabilizacja`  |
| L03 | Ustabilizowanie w walce           | Iskra → Kowal 0 PW              | koszt Akcji, PT 15 Śmiertelnie Rannego, Test Przeżywalności przed i po (oczekiwania z s. 222 spisać przed specem) | `t66h-stabilizacja`  |
| L04 | odmowy Ustabilizowania            | Iskra → zdrowy / za daleko      | `STABILIZE_NOT_WOUNDED`, `STABILIZE_OUT_OF_REACH`, lista bez zdrowych                                             | `t66h-stabilizacja`  |
| L05 | lekarka-NPC stabilizuje gracza    | MG (Doktor) → Kowal             | MG gra NPC-em z karty: Pierwsza pomoc 8 + TECH 8, karta na czacie z jej imieniem                                  | `t66h-stabilizacja`  |
| L06 | Łatanie Ciała obcego              | Iskra → Kolec                   | Pierwsza pomoc PT 13 „trwale usuwa Efekt”, wiersz rany znika, zegar 1 min                                         | `t66h-rany`          |
| L07 | Leczenie Złamanych żeber          | Iskra → Kowal                   | dwie gałęzie zdania (Ratownictwo PT 15 / Chirurgia PT 13), zegar 4 h                                              | `t66h-rany`          |
| L08 | Chirurgia tylko dla Medyka        | Kowal (bez) / Iskra (z)         | gracz bez Chirurgii nie ma gałęzi; Iskra operuje Zapadnięte płuco Kolca z podglądu figury (MED-05)                | `t66h-rany`          |
| L09 | nieudane Leczenie                 | Iskra → Kowal                   | rana zostaje, druga próba możliwa, PW bez zmian                                                                   | `t66h-rany`          |
| L10 | lekarka-NPC operuje gracza        | MG (Doktor) → Kowal             | Chirurgia 8 z karty NPC-a, Odcięta dłoń PT 17 (16 + k10, 9 na 10), rana zdjęta                                    | `t66h-rany`          |
| L11 | Antybiotyk                        | Iskra → Kowal                   | dawka podana przez Medyka, +2 PW do dnia odpoczynku przez tydzień                                                 | `t66h-farmaceutyki`  |
| L12 | Turbo uzdrawiacz                  | Iskra → Kowal                   | natychmiast BC + SW PW, druga dawka tego dnia — limit zegara                                                      | `t66h-farmaceutyki`  |
| L13 | Stym                              | Iskra → Kowal (Poważnie Ranny)  | rzut bez −2 przez godzinę, kara wraca po `time:set` +1 h                                                          | `t66h-farmaceutyki`  |
| L14 | Dynadetoks                        | Iskra → Kowal (zatruty / dawka) | zdejmuje truciznę i działającą dawkę                                                                              | `t66h-farmaceutyki`  |
| L15 | szafa z lekami                    | MG (klucz Doktor) → Iskra       | zamek PT 13, klucz w plecaku Doktor, leki z kompendium na kartę Iskry jako dawki                                  | `t66h-farmaceutyki`  |
| L16 | Doktor wytwarza partię            | MG (Doktor)                     | `character:craft-pharma` z karty NPC-a: Antybiotyk i Dynadetoks, bez Turbo                                        | `t66h-farmaceutyki`  |
| L17 | odpoczynek przed Ustabilizowaniem | Kowal                           | „Dzień odpoczynku” wyszarzony, serwer `notStabilized`                                                             | `t66h-odpoczynek`    |
| L18 | dzień odpoczynku                  | Kowal                           | +BC PW; z Antybiotykiem +2; z „Ulepszonymi przeciwciałami” BC × 2                                                 | `t66h-odpoczynek`    |
| L19 | nadwyrężenie                      | Kowal                           | „Nadwyrężyła się”: dzień bez PW, stabilizacja zdjęta                                                              | `t66h-odpoczynek`    |
| L20 | kriopompa                         | MG (Doktor) → Kowal 0 PW        | zamrożenie w zasięgu ramienia, rozmrożenie, płyn (Obsługa kriosystemów 2)                                         | `t66h-odpoczynek`    |
| L21 | montaż chromu w klinice           | Kowal, „ripperdoc MG” 16        | PT 15 „Klinika”, Człowieczeństwo rzucone, cena montażu                                                            | `t66h-chrom-terapia` |
| L22 | nieudany montaż                   | Kowal, ripperdoc 16, kość 1     | wszczep zniszczony, ed zeszły (s. 226)                                                                            | `t66h-chrom-terapia` |
| L23 | operacja u Medyka gracza (#41)    | Kowal prosi → Iskra przyjmuje   | karta `surgery`, cena, „Operuję”                                                                                  | `t66h-chrom-terapia` |
| L24 | terapia Człowieczeństwa           | Kowal, MG za Doktor             | zwykła 2k6 PT 15 / ekstremalna 4k6 PT 17, cena tygodnia                                                           | `t66h-chrom-terapia` |
| L25 | odwyk                             | Kowal uzależniony, MG           | zdjęcie uzależnienia (`character:chems`), Dynadetoks na bieżącą dawkę                                             | `t66h-chrom-terapia` |
| L26 | płatne Ustabilizowanie (66h2)     | Kowal prosi → Doktor            | cena PT 13 z karty Kowala do kasy kliniki, Test z karty Doktor                                                    | `t66h-platne`        |
| L27 | płatne leczenie pakietem (66h2)   | Kowal z dwiema ranami → Doktor  | płaci się tylko najwyższe PT (s. 225), reszta w cenie                                                             | `t66h-platne`        |
| L28 | brak pieniędzy (66h2)             | Kowal z 0 ed                    | odmowa `NOT_ENOUGH_EDDIES`, ed nietknięte, „Zapłać” wyszarzone                                                    | `t66h-platne`        |
| L29 | nocleg w klinice (66h2)           | Kowal                           | cena nocy, dzień odpoczynku w klinice                                                                             | `t66h-platne`        |
| L30 | pacjent na stole jako cel         | Iskra → Kolec                   | po L01, L06 i L08 Kolec bez ran; dzień odpoczynku NPC-a u MG                                                      | `t66h-rany`          |

### 66h2 — decyzje MG (28.11) i projekt

Rdzeń: lekarka-NPC (figura z kartą Medyka) **świadczy usługę**, gracz za nią **płaci**, a cena
idzie z najwyższego PT zabiegów, które ta wizyta obejmuje (s. 225).

**Decyzje MG z 28.11 (odpowiedzi na pytania szkicu):**

1. **Test rzuca serwer** z karty lekarki, od razu po zapłacie (bez kubka MG).
2. **Płatność przed zabiegiem, bez zwrotów** przy nieudanym Teście.
3. **Ceny z podręcznika** (s. 225), bez cennika domowego i bez dopłaty dla półświatka.
4. **Brak ed — odmowa** (bez długu i rat).
5. **Gdzie MG włącza usługę — „zrób jak uważasz, byle podobnie jak w podręczniku”.**

**Projekt do 66h2 (rozstrzygnięcie pkt 5, do potwierdzenia przy kodzie):**

- Usługa leczenia to **pole karty CP RED NPC-a** (np. `medicalService: { open }`), a nie nowy model
  rdzenia — klinika jest pojęciem CP RED (separacja rdzeń/system), bez migracji. We wzorcu
  `system.medicalService`, u MG przełącznik na karcie NPC-a (jak sklep), u Doktor Wróbel włączony.
- Jak w podręczniku „idziesz do szpitala i płacisz”: gracz przy lekarce (zasięg jak sklep
  „na wyciągnięcie ręki”) → menu figury „🩺 Leczenie…” → okno z pakietem: Ustabilizowanie (gdy
  potrzebne, PT wg stanu ran) i Leczenie każdej Rany Krytycznej (gałąź, którą lekarka umie
  najlepiej — `cpredTreatmentOptions` / `cpredCareRefusal`), **cena = próg najwyższego PT
  pakietu** (PT 10 / 13 / 15 / 17+), reszta w cenie. „Zapłać i lecz”.
- Serwer: brak ed → odmowa; ed z karty pacjenta do gotówki karty lekarki; potem po kolei Testy
  z karty lekarki tymi samymi funkcjami co Ustabilizowanie i Leczenie z kubka; sukces stosuje
  skutek, porażka zostawia ranę; karty rzutu na czacie z imieniem lekarki i jedna karta
  „Rachunek kliniki”. Rana bez leczenia („Nd.” w obu zdaniach) poza pakietem.
- Nocleg (s. 225: cena za noc, Premium) — opcjonalnie w tym samym oknie: zapłata + dzień
  odpoczynku (`character:rest`). Do decyzji przy kodzie, czy wchodzi do 66h2.
- Liczby progów cen to mechanika — wolno je mieć w `shared` (bez przepisywania tabeli prozą).

### 66h2 — co powstało (28.11)

**Decyzje MG z rozmowy na starcie 66h2 (28.11):** gracz **odznacza** pozycje pakietu (wszystko
zaznaczone na start, cena z najwyższego PT zaznaczonych); **płaci tylko pacjent** ze swojej karty
(MG może zlecić za każdego); **nocleg wchodzi** — w tym samym oknie, jako dzień odpoczynku.

- **`shared` (`systems/cpred/clinic.ts`):** `CPRED_CLINIC_PRICE_TIERS` (PT 17+ / 15 / 13 / niżej →
  1000 / 500 / 100 / 50 ed; PT między progami bierze niższy), `CPRED_CLINIC_NIGHT_PRICE` 100 ed,
  `cpredClinicPrice`, `cpredClinicOffer` (Ustabilizowanie z progu ran pacjenta lepszą z Pierwszej
  pomocy i Ratownictwa lekarza; każda Rana gałęzią z największym zapasem nad PT, remis — niższe
  PT; „Nd.” i Chirurgia bez Specjalizacji → „nie leczy” z powodem), `cpredClinicBill`, pole karty
  `medicalService`, wzorzec `system.medicalService`, rodzaj wpisu księgi `medical` („Leczenie”).
- **Serwer (`realtime/clinic.ts`):** `clinic:offer` i `clinic:treat` — lekarz to karta NPC-a
  z `medicalService`, pacjent na wyciągnięcie ręki (mierzone wszystkim), w walce gracz się nie
  leczy, suma z okna (`QUOTE_CHANGED`), brak ed — odmowa. Zapłata przed Testami (pacjent →
  gotówka lekarki, karta „Leczenie — Doktor Wróbel” do płacącego i MG), potem Testy
  `performCharacterRoll` kontem MG z karty lekarki (zwykłe karty rzutu na czacie), jedna
  propozycja zegara 4 h na wizytę, nocleg — `performRestDay` („Noc w klinice”).
- **Klient:** „🩺 Leczenie…” w menu figury lekarki (gracz poza walką i MG), okno
  `ClinicWindow.tsx` (pacjent przy lekarce, zabiegi z PT, nocleg, gotówka, „Zapłać i lecz — N ed”,
  wyszarzone bez ed), panel „Leczenie” z „Przyjmuje pacjentów” na karcie NPC-a u MG.
- **Wzorzec kliniki:** Doktor Wróbel z `medicalService: true`; notatka MG „Usługi i ceny” mówi
  o oknie zamiast ręcznego rozliczania.

**Rozstrzygnięcia bez pytań (66h2):** Ustabilizowanie w ofercie tylko rannemu bez rozpoczętego
leczenia albo leżącemu na zerze; Łatanie poza ofertą (szpital leczy na stałe); zasięg i odmowa
w walce jak w sklepie; nieudany Test nie zwraca ed i zostawia Ranę — nowa wizyta to nowa zapłata.

## Kryteria ukończenia

66h1:

- [x] Format: przydział Medycyny, PW i Rany na starcie, testy `shared` (odczyt, problemy).
- [x] Serwer: rany „nadane” z kompendium kampanii, nieznane do `missing`, test sceny na próbce.
- [x] Wzorzec w repo, czytelny w teście „każdy wzorzec z repo”.
- [x] Oględziny w Firefoksie (gracz) i Chromium (MG).
- [x] Plan testów leczenia (wyżej).

66h2:

- [x] Decyzje MG z pytań szkicu (28.11, wyżej).
- [x] Mechanika w `shared` z testami, serwer, UI, oględziny w Firefoksie.

66h3:

- [ ] Stałe E2E `49-leczenie/t66h-*` wg macierzy, zielone.
- [ ] Stół MG: Kolec jako hak, ceny, czy R8 nie za mocna na klinikę.
