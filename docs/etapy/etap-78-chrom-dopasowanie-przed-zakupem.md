# Etap 78 — Chrom: dopasowanie do ciała widać przed zakupem

Zlecenie MG z 04.12.2026 (po zamknięciu etapu 77). Gracz kupił w Kompendium Cyberdek do
Wyposażenia, a dopiero u Medyka dowiedział się: „W prawej cyberręce nie ma cyborgizacji
podstawowej, w którą można to wszczepić (s. 111).” Gracz ma się dowiedzieć **przed zapłatą**,
czy chrom pasuje do jego postaci, a zakup w złej kolejności ma wymagać świadomego potwierdzenia.

**Stan na dziś (diagnoza z kodu, 04.12).**

- „Kup do Wyposażenia” (`CompendiumPanel.tsx`, karta wpisu) nie patrzy na ciało wybranej postaci.
  Zgodność sprawdza dopiero okno Medyka (`cyberwareInstallRefusal` w `cpredChromeOffer`), kiedy
  pieniądze już zeszły z konta.
- Wymaganie widać tylko jako stat „Wymaga” z surowym tekstem importu: „cyberręki i zajmuje
  3 gniazda modyfikacji”, „dwojga cyberoczu i sparowania”, „gniazda czipów”. Pod przyciskiem
  stoi tylko „Wszczepia Medyk z Chirurgią — podejdź do jego figury.”
- Problem dotyczy **56 z 96** wpisów chromu (opcje do Sprzęgu neuralnego, Cyberoka, Zestawu
  cyberaudio, Cyberręki, Cybernogi i Gniazda czipów). Podstawy: Sprzęg neuralny (5 gniazd),
  Cyberoko (3), Zestaw cyberaudio (3), Cyberręka (4), Cybernoga (3).
- Cyberdek (s. 364) ma dwa dodatkowe wymagania, których VTT nie sprawdza: zwykły cyberdek trzeba
  przynieść na montaż, a do działania potrzebne są Złącza interfejsu i Sprzęg neuralny.

## Decyzje MG (04.12)

1. **Zakup bez podstawy wymaga potwierdzenia:** ostrzeżenie nad przyciskiem, a przycisk zmienia
   się w „Kup mimo to” i zakup wchodzi dopiero po drugim kliknięciu. Gracz, który świadomie kupuje
   na zapas, nadal może. MG kupuje bez potwierdzenia.
2. **Bez zakupu „w zestawie”.** Werdykt podaje odsyłacz do wpisu podstawy („Najpierw kup
   Cyberrękę →”), a gracz kupuje obie rzeczy osobno i u Medyka robi dwie operacje.
3. **Dodatkowe wymagania Cyberdeka tylko pokazujemy** (przynieś cyberdek; do działania Złącza
   interfejsu i Sprzęg neuralny). Montażu nie blokują.
4. **Już kupiony Cyberdek zostaje w plecaku.** Gracz dokupi Cyberrękę (np. z półki Doktor Wróbel)
   i wszczepi dek z plecaka. Bez zwrotów i bez naprawy danych.

5. **(78a, pytania na starcie)** „Kup mimo to” wymaga **wyłącznie brak podstawy**. Brak wolnych gniazd,
   limit 7, brak wolnego Gniazda czipów i zajęte miejsce na podstawę (trzecia cyberręka) to
   ostrzeżenie bez drugiego kliknięcia, tak jak brak pary.
6. **(78a)** Z Wyposażenia liczą się **tylko podstawy i Gniazda czipów**. Opcje z plecaka nie zajmują
   gniazd w werdykcie (Tarcza przy Cyberręce i Cyberdeku w plecaku pokaże „pasuje”).

## Rozstrzygnięcia bez pytań (do słowa MG)

- **Podstawa w Wyposażeniu się liczy.** Werdykt liczy tak, jakby wszczepy podstawowe z Wyposażenia
  już siedziały w ciele: zakup w kolejności „Cyberręka, potem Cyberdek” nie ostrzega. Werdykt mówi
  wtedy „pasuje, gdy Medyk wszczepi Cyberrękę z plecaka”.
- **Jedna funkcja w `shared`**, np. `cpredChromeFit(rows, gearRows, entry)`, oparta na
  `cyberwareInstallRefusal` (bez `bodySlot`: najlepsze pudełko rodziny). Zwraca werdykt
  (`fits` / `fitsAfterGear` / `missingFoundation` / `noSlots` / `poolFull` / `noChipSocket` /
  `needsPair`) i wpis podstawy do odsyłacza. Testy vitest dla każdej rodziny.
- **Para cyberoczu i cybernóg** (`paired`): przy jednej podstawie ostrzeżenie „działa dopiero przy
  dwojgu cyberoczu” (jak `unpaired` na sylwetce), bez potwierdzenia. Montaż i dziś to przepuszcza.
- **Czytelne „Wymaga”** złożone z danych (rodzina, `limb`, `slotCost`, `paired`, `chip`) zamiast
  surowego `entry.requires`: „Cyberręka (podstawa) · 3 gniazda”, „Para cyberoczu · 1 gniazdo
  w każdym”, „Gniazdo czipów”. Surowy tekst zostaje dla wpisów, których rodziny nie da się
  odczytać (wpisy MG). Dopiski Cyberdeka z decyzji 3 idą z jednej stałej przy `cyberware.cyberdek`.
- **Wybrana postać** to `target`, czyli ta sama, dla której już działa „Kup do Wyposażenia”. Bez
  wybranej postaci (MG bez karty) werdyktu nie ma.
- **Znaczek dopasowania na liście Kompendium** przy chromie (✓ pasuje · ⚠ nie ma w czym / brak
  gniazd), z dymkiem o tej samej treści co werdykt. Wpisy podstaw znaczka nie mają.
- Serwer `economy:buy` się nie zmienia: ostrzeżenie dotyczy UI, a nie zasady.

## Poza zakresem

- Zwrot albo odsprzedaż niewszczepionego chromu (`POMYSLY.md` — skup chromu, etap 77).
- Zakup w zestawie podstawa + opcja (decyzja 2).
- Egzekwowanie dostarczenia cyberdeku przy montażu Cyberdeka (decyzja 3).

## Podetapy

### 78a — `shared`: werdykt dopasowania i czytelne „Wymaga”

- [x] `cpredChromeFit` z podstawami z Wyposażenia i wpisem podstawy do odsyłacza; testy (każda
      rodzina, para, czip, Gniazdo czipów, podstawa w plecaku, limit 7).
- [x] Opis wymagań z pól wpisu (`cpredChromeRequirementText`) i dopiski Cyberdeka; testy.

**78a ✅ 04.12** (`systems/cpred/chromefit.ts`, 33 testy w `chromefit.test.ts`). Odstępstwa od planu:

- Sygnatura w dwóch krokach: `cpredChromeFitBody(wszczepy, wyposażenie, katalog)` liczy ciało raz
  na postać (lista Kompendium pyta o ~96 wpisów), `cpredChromeFit(body, wpis)` — werdykt wpisu.
- Werdykt ma pola `ok` (znaczek ✓: `fits`, `fitsAfterGear`), `confirm` (tylko `missingFoundation`),
  gotowe zdanie `message`, `viaGear` (nazwy z plecaka) i `links` (może być kilka: pokrycie kończyny
  odsyła do Cyberręki i Cybernogi, czip bez Sprzęgu — do Sprzęgu i Gniazda czipów).
- Doszedł werdykt `placeTaken` (podstawa, gdy jej miejsca są zajęte: drugi Sprzęg, trzecia ręka) —
  ta sama odmowa, którą da Medyk. Bez potwierdzenia (decyzja 5).
- `null` (bez werdyktu i bez znaczka) dla Borgizacji: jej wymagań (BC, przeszczep splotu) VTT nie
  liczy, więc „pasuje” byłoby obietnicą bez pokrycia. „Wymaga” zostaje tam przy surowym tekście.
- Para domknięta okiem z plecaka daje `fitsAfterGear` z tym okiem w `viaGear`.
- Sprawdzone na prawdziwym katalogu (96 wpisów): w pustym ciele 29 pasuje, 62 bez podstawy, 5 bez
  werdyktu (Borgizacje); z Cyberręką w plecaku opcje ręki i pokrycia → `fitsAfterGear`.

### 78b — Kompendium: werdykt, „Kup mimo to”, znaczek na liście

- [x] Karta wpisu: linia werdyktu nad przyciskami zamiast samego „Wszczepia Medyk…”, odsyłacz do
      podstawy, „Wymaga” z 78a.
- [x] „Kup do Wyposażenia” → „Kup mimo to” przy braku podstawy (drugie kliknięcie, reset przy
      zmianie wpisu lub postaci); MG bez zmian.
- [x] Znaczek dopasowania na liście chromu.
- [x] Oględziny w Firefoksie (gracz) i Chromium (MG); E2E krok w `54-cyborgizacje` (Cyberdek bez
      ręki → ostrzeżenie i „Kup mimo to”; Cyberręka w plecaku → bez ostrzeżenia).

**78b ✅ 04.12** (`components/ChromeFit.tsx`, `CompendiumPanel.tsx`, `compendiumStore.buyTargetId`;
bez zmian w `shared` i na serwerze). Odstępstwa od planu:

- Postać zakupu wybiera jeden `useBuyTarget` (z „+”, wybrana w karcie, karta na wierzchu, pierwsza
  z drużyny), a wybór w karcie wpisu przeszedł z lokalnego stanu do `compendiumStore.buyTargetId` —
  inaczej znaczek na liście mówiłby o innej postaci niż linia na karcie.
- Linię werdyktu widzi też MG (bez „Kup mimo to”) — mówi, czy MG kupuje graczowi coś, czego się nie
  wszczepi. Zdanie „Wszczepia Medyk z Chirurgią…” zostaje pod przyciskami u gracza.
- Linia stoi tuż nad rzędem zakupu, czyli **pod opisem** — przy długim opisie widać ją po
  przewinięciu karty, razem z przyciskiem. Znaczek ✓/⚠ na liście widać od razu.
- Uzbrojenie „Kup mimo to” to klucz `wpis|postać` zamiast resetu efektem: odsyłacz zmienia wpis
  w tym samym komponencie karty, więc stan bez klucza przeżyłby zmianę wpisu.
- Znaczek stoi w nazwie wiersza na prawym końcu pierwszej linii, a symbol rysuje CSS (`::after`):
  tekst nazwy wiersza zostaje nazwą wpisu (fikstury E2E). Dymek — zdanie werdyktu z imieniem postaci.
- Dopiski Cyberdeka to stat „Do tego” w opisie wpisu (`ChromeRequirementStats`), więc widać je też
  w dymku przedmiotu w sklepie; „Wymaga” na całą szerokość, gdy zdanie dłuższe niż 20 znaków.
- E2E to ostatni krok `t77-chrom-u-medyka` (9/9), nie osobny plik: ta sama scena, Marek i Kowal.

## Kryteria ukończenia

- [x] Gracz widzi przed zapłatą, czy chrom pasuje do wybranej postaci i czego brakuje, z odsyłaczem
      do podstawy.
- [x] Zakup bez podstawy wymaga drugiego kliknięcia „Kup mimo to”; MG kupuje jak dotąd.
- [x] Podstawa w Wyposażeniu nie wywołuje ostrzeżenia.
- [x] „Wymaga” czyta się bez surowego tekstu importu; Cyberdek pokazuje dodatkowe wymagania.
- [x] Testy `shared`, E2E zielone; oględziny w Firefoksie w notatce sesji.

**Etap 78 ✅ 04.12** (78a–78b), niewdrożony, bez migracji.
