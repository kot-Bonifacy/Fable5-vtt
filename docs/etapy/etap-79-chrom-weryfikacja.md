# Etap 79 — Weryfikacja chromu: ocena 96 wszczepów, bramka MG, doróbki, E2E zakupów i montaży

**Faza:** H — Świat CP RED · **Wymaga etapów:** 16h (EMP), 23a–23b (montaż, Utrata
Człowieczeństwa), 41 (prośba do Medyka), 48c (wszczep w Wyposażeniu), 59 (chrom zmieniający
liczby), 71 (Wytwarzanie i Ulepszanie Technika), 75 (noktowizja), 76 (sylwetka), 77 (chrom
u Medyka), 78 (dopasowanie przed zakupem) — wszystkie ukończone.

> **Projekt z 04.12.2026 (zlecenie MG).** Stan: 79a ✅, 79b ✅, 79c1 ✅, **bramka MG ✅ i 79c2 ✅ (04.12)**, **79d1 ✅ (04.12)**, **79d2 ✅ (05.12)**, **79e1 ✅ (05.12)**, **79e2 ✅ (05.12)**, **79f ✅ (05.12)**, **79g1 ✅ (05.12)**, **79g2 ✅ (05.12)**, **79h1 ✅ (05.12)**, **79h2 ✅ (05.12)**, **79z ✅ (09.12) — etap zamknięty**. Etap wielosesyjny wzorem etapu 71: audyt → stan
> dzisiejszy w przeglądarce → **jedna bramka MG** → doróbki według mechanizmów → zamknięcie.
> Zakres podetapów po bramce (79d…) jest **wstępny**, ostateczny ustala bramka po 79c.
> Etap testowy w `testy.md`: **T79**.

## Skąd ten etap

Katalog VTT ma **96 wszczepów** z podręcznika głównego (`data/private/cpred/compendium/cyberware.json`).
Etapy 76–78 dały im sylwetkę, zakup do Wyposażenia, montaż wyłącznie u Medyka i werdykt
„czy pasuje”. Nikt jednak nie sprawdził **każdego** wszczepu po kolei: co z jego opisu VTT
naprawdę liczy, co zostaje tekstem i czy da się go w ogóle kupić i wszczepić bez ręki MG.

Wstępny przegląd kodu z 04.12 (do potwierdzenia w 79a): wpisy nazwane w `chromestats.ts`,
`woundsuspension.ts`, `recovery.ts`, `barehands.ts` i `chromefit.ts` to **około 20 z 96**
(Cechy, Umiejętności, Inicjatywa, atak sytuacyjny, noktowizja i termowizja, Edytor bólu,
naprawa pancerza podskórnego, cyberręka w obrażeniach gołych rąk, Cyberdek). Pozostałe mają
tylko opis z Kompendium. Wiele z nich ma charakter fabularny i tak ma zostać. Każdy jednak ma
dostać ocenę, a tam, gdzie to rozsądne, propozycję włączenia do mechaniki.

Stałe E2E chromu (`54-cyborgizacje`: `t76-sylwetka`, `t77-chrom-u-medyka`) dotykają kilku
wpisów: Cyberoka, Biomonitora, Cyberręki i Cyberdeka. Pozostałych 92 żaden przebieg nie kupił
ani nie wszczepił.

## Decyzje MG z 04.12 (pytania na starcie projektu)

| pytanie                     | decyzja                                                                                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wynik etapu                 | **Audyt + bramka + doróbki** jak etap 71: macierz z oceną każdego wszczepu → jedna bramka MG (tak / nie / inaczej przy każdej propozycji) → sesje doróbek i stałe E2E |
| Skala oceny                 | **Dwie osie**: stan w VTT (znacznik) i użyteczność przy stole 1–5, jednozdaniowe uzasadnienie i propozycja z wyceną S/M/L (sekcja „Metoda”)                                |
| Pokrycie E2E                | **Hybryda**: wszystkie 96 kupione i wszczepione u Medyka szybką ścieżką przez gniazdo (pętla po katalogu z asercją skutku) + konfiguracje klikane w UI + rozegranie w Firefoksie |
| Próg „łatwe”                | **Każda propozycja z wyceną, MG wybiera** na bramce; ważne, choć większe (cyberbroń jako wiersz ataku, Sandevistan) też trafiają na listę                                  |
| Czyj chrom                  | **Postacie graczy + statyści z kartą** (chrom wszczepia MG; walka, Wartość bojowa, `statBlock`). **Boty LLM poza zakresem**                                               |
| Konfiguracje przekrojowe    | **Wszystkie cztery**: cyberpsychoza i terapia · EMP i wyłączony chrom · łup i wymiana chromu · Technik: Wytwarzanie i Ulepszanie wszczepu                                  |
| Opłacalność w ocenie        | **Nie — samo działanie.** Cena (cennik domowy ×10) i Utrata Człowieczeństwa nie wpływają na ocenę; cennika etap nie rusza                                                  |
| Zakres katalogu             | **Tylko 96 wpisów katalogu.** Chrom z DLC (`data/private/rulebook/text/`) — jedna lista braków w `POMYSLY.md`, bez oceny                                                    |

## Rozstrzygnięcia bez pytań (do słowa MG)

1. **Punkt startowy E2E `chrom-start` powstaje z `po-T6`**, jak `t77`: kampania „Nocna zmiana”,
   scena „Klinika weterynaryjna” ze wzorca (Doktor Wróbel, Medyk R8, półka „Łapa i Chrom”),
   Iskra (Ola, Medyk z Chirurgią). Do tego karty zakładane gniazdem MG (obsada niżej). Nie
   z `role-start`: tam nie ma Kliniki, a Role nie są przedmiotem tego etapu. **Uwaga:** `po-T6`
   jest sprzed etapu 77 (zaległość w `zaleglosci.md`), a Kowal ma w nim Cyberoko „bez miejsca”.
   79b zaczyna od sprawdzenia, czy to przeszkadza; jeśli tak, Kowal nie występuje w obsadzie.
2. **Pętla katalogu nie klika UI.** Zakup i montaż idą gniazdem gracza (`chrome:offer` /
   `chrome:operate` przy Wróbel, pieniądze od MG), kości ze `scriptDice`, wynik czytany z bazy.
   Klikanie UI sprawdzają konfiguracje (K01–K20), nie pętla.
3. **„Użyteczność” to wartość przy stole tego VTT, gdyby skutek był w pełni policzony**, a nie
   to, co VTT liczy dziś (to mówi oś „stan”). Wysoka użyteczność przy stanie 📜 albo 📝 to
   najmocniejszy kandydat do doróbki.
4. **Wpisy z bliźniakiem w Osprzęcie** (Skaner medyczny, Techskaner, Ramownice z `gear.*`) oceniamy
   jako wszczep. Osprzęt wchodzi tylko tam, gdzie wiąże się z chromem (Ramownica wymaga Złączy
   interfejsu).
5. **Netrunning nie jest przedmiotem etapu.** Złącza interfejsu i Cyberdek oceniamy jako wszczep
   (montaż, gniazda, podłączenie), a sam run pokrył etap 70 i T70.

## Cel

Po etapie każdy z 96 wpisów ma w `chrom-macierz.md` **udokumentowaną odpowiedź**: co z opisu
działa w VTT, jak bardzo przydaje się przy stole i czy (oraz jak tanio) da się go włączyć do
mechaniki. Wszystko zatwierdzone na bramce jest liczone przez serwer. Każdy wpis przeszedł
zakup i montaż w stałym E2E, a konfiguracje przekrojowe mają klikane specyfikacje i rozegranie
w przeglądarce innej niż Chrome MG.

## Metoda: macierz chromu

Sercem etapu jest **`docs/etapy/chrom-macierz.md`**: jedna tabela na rodzinę (Moda, Cybersynapsy,
Cyberoptyka, Cyberaudio, Wnętrze ciała, Pod skórą, Cyberkończyny — ręce, Cyberkończyny —
nogi i pokrycia, Borgizacje) i jeden wiersz na wpis katalogu. Do tego tabela **reguł
przekrojowych** (montaż, gniazda, limit 7, pary, czipy, UC, cyberpsychoza, EMP, wyjęcie, łup,
wytwarzanie, ulepszanie, terapia).

| kolumna        | treść                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| nr             | stały identyfikator, którym posługują się testy, commity i lista bramki: `OPT-03`, `KON-12`, `PRZ-05` (przekrojowe)           |
| wpis           | nazwa i `id` katalogu, strona polskiego wydania                                                                               |
| skutek         | **parafraza własnymi słowami**, sama mechanika („+2 do Inicjatywy”, „broń biała 3k6, ukryta bez Testu”) — patrz „Licencja”   |
| stan           | znacznik osi pierwszej (niżej)                                                                                                |
| użyteczność    | 1–5 (niżej) + jedno zdanie „dlaczego”                                                                                         |
| dowód          | `plik:funkcja`, test vitest albo id testu E2E; dla 📜 — wpis w `decyzje-i-uproszczenia.md` albo „opis z Kompendium”           |
| propozycja     | co dołożyć i **którym mechanizmem** (M1–M16 niżej), wycena S/M/L; „—”, gdy wpis zostaje fabułą                                |
| E2E            | krok pętli katalogu (`t79-katalog`) i ewentualnie konfiguracja `K..`                                                          |

**Oś 1 — stan w VTT:** ✅ liczy serwer · 🟡 częściowo albo świadomie uproszczone (jest decyzja) ·
📝 notka na karcie dla MG (`tableNote`, „Wymaga: …”) · 📜 tylko opis, fabuła · ⚠️ błąd (liczy źle,
nie da się kupić albo wszczepić, skutek nie znika, gdy powinien).

**Oś 2 — użyteczność przy stole (samo działanie, bez ceny i UC):**

| ocena | znaczy                                                                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- |
| 5     | zmienia przebieg walki albo kluczowych Testów **w niemal każdej sesji** (np. Inicjatywa, pancerz, cyberbroń)                 |
| 4     | częsta przewaga w scenach, które VTT obsługuje (walka, skradanie, ciemność, Sieć, leczenie, pościg, handel)                  |
| 3     | sytuacyjna — kilka razy na kampanię, gdy MG zbuduje okazję (gaz, woda, podsłuch)                                             |
| 2     | wąska nisza albo premia do Umiejętności, której stół rzadko używa                                                            |
| 1     | czysto fabularna albo kosmetyczna — liczy się dla postaci, nie dla mechaniki                                                 |

**Wycena:** S do godziny · M pół sesji · L sesja lub więcej (jak w etapie 71).

### Mechanizmy, którymi chrom może działać (klucz propozycji)

Propozycje grupuje się **według mechanizmu**, nie według wpisu, bo jedna doróbka mechanizmu
włącza naraz kilka wszczepów (tak samo etap 71 ciął doróbki według mechanizmów).

| M   | mechanizm                                            | gdzie dziś                                       | przykładowi kandydaci (wstępnie)                                                   |
| --- | ---------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| M1  | Cecha (+N z sufitem, „ustaw na”)                     | `chromestats.ts` `stat`                          | Przeszczep splotu, Ramownice ✅                                                    |
| M2  | Umiejętność +N, czip Umiejętności                    | `chromestats.ts` `skills`, `skillChip`           | Analizator stresu, AudioVox, Skaner ✅; Ulepszony słuch (dziś 📝)                  |
| M3  | Inicjatywa stała                                     | `chromestats.ts` `initiative`                    | Kerenzikov ✅                                                                      |
| M4  | premia do ataku w sytuacji                           | `chromestats.ts` `attack.when`                   | Celownik optyczny, Teleskop ✅                                                     |
| M5  | zmysły i wzrok na mapie                              | `ignoresObscurement`, `nightSight`, `thermal.ts` | Widzenie w ciemności ✅; Przeciwoślepiacz, Radar/Sonar, Mikrooptyka                |
| M6  | notka na karcie dla MG                               | `tableNote`                                      | najtańsza droga dla wszystkiego, co sytuacyjne                                     |
| M7  | zawieszenie kar ran                                  | `woundsuspension.ts`                             | Edytor bólu ✅                                                                     |
| M8  | pancerz z chromu (OB lokacji, naprawa po dobie)      | wiersz pancerza, `recovery.ts`                   | Pancerz podskórny, Splot skórny — do sprawdzenia, czy montaż daje OB              |
| M9  | **stały wiersz broni z chromu** (wzór `barehands.ts`) | brak                                             | Pazury, Rosomaki, Rozpruwacze, Szatkownica, Jebkłykcie, Wampirki, Cyberwąż, wysuwana broń, granatnik, Pistolet strzałkowy |
| M10 | efekt z terminem uruchamiany Akcją                   | `statEffects` (jak Stym)                         | Sandevistan                                                                        |
| M11 | ruch i budżet tury                                   | `turn.ts`                                        | Rolki, Dopalacz skoku, Chwytna stopa / Stopaszpon (wspinaczka)                     |
| M12 | odporność na środowisko i trucizny                   | `chems`, dym (`01-dym`), Test Odporności          | Detoksykator ✅; Filtry nosowe, Skrzela, Niezależny zapas powietrza, Ulepszone przeciwciała |
| M13 | schowek, którego nie widać przy przeszukaniu i łupie | depozyt broni, łup, `cpredInventoryView`         | Kieszeń podskórna, Ukryta kabura, Wampirki (fiolka)                                |
| M14 | leczenie i stan zdrowia                              | `recovery.ts`, klinika                           | Biomonitor (PW na karcie innych?), Ulepszone przeciwciała                          |
| M15 | Sieć i urządzenia                                    | etap 70                                          | Złącza interfejsu, Cyberdek ✅ (poza oceną runu)                                   |
| M16 | wyłączenie przez EMP                                 | status `emp` (16h)                               | **każdy wpis ✅** — czy skutek znika na minutę (wstępnie: `chromestats.ts` statusu nie czyta) |

### Licencja (KRYTYCZNE — repo jest publiczne)

`chrom-macierz.md` niesie **wyłącznie parafrazy skutku** z numerem strony. Opisów z
`cyberware.json` nie kopiuje się do repo ani do testów (testy porównują liczby i `id`, nie
zdania). Tak samo nazwy testów: identyfikator wiersza + krótka parafraza.

## Obsada `chrom-start` (wstępna, do potwierdzenia w 79b)

| kto                    | strona                 | po co                                                                                             |
| ---------------------- | ---------------------- | ------------------------------------------------------------------------------------------------- |
| Doktor Wróbel          | NPC, wzorzec Kliniki   | chirurg pętli katalogu i półka do poziomu 3; Test z jej karty                                     |
| Iskra (Ola)            | gracz, Medyk + Chirurgia | chirurg-gracz: „Operuję”, porażka Testu niszczy wszczep (K03)                                    |
| „Chromiarz” ×N         | gracze, nowe karty     | manekiny pętli katalogu: wysoka EMP (dużo Człowieczeństwa), zapas ed od MG; jedna karta na rodzinę albo partię, żeby limit 7 i UC nie zatrzymały pętli |
| Technik                | gracz, nowa karta      | Wytwarzanie i Ulepszanie wszczepu (K19)                                                           |
| „Psychol”              | gracz, nowa karta      | niska EMP — droga do cyberpsychozy (K16)                                                          |
| statysta z chromem     | NPC z kartą MG         | Kerenzikov, Pancerz podskórny, cyberbroń — walka z graczem (K15), Wartość bojowa                  |
| handlarz               | NPC z kartą            | skup wyjętego chromu i wymiana (K18)                                                              |

## Konfiguracje E2E klikane w UI (wstępna lista, ostateczna w 79c)

| K   | konfiguracja                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| K01 | zakup w Kompendium → montaż z plecaka u Wróbel w wybraną rękę / oko; robocizna, Test, UC, pieniądze na kartę Wróbel                               |
| K02 | półka „Łapa i Chrom”: wszczep z operacją w cenie, wpis poziomu 4 (Ramownica β) nie stoi                                                           |
| K03 | Medyk-gracz operuje, **porażka Testu niszczy wszczep**                                                                                            |
| K04 | dwie cyberręce z różnymi opcjami; opcja trafia do wskazanej ręki; brak gniazd w jednej ręce przy wolnych w drugiej                              |
| K05 | para cyberoczu: Poprawa obrazu działa dopiero w obu; jedno oko — notka „bez pary”                                                                 |
| K06 | limit 7 w rodzinie, brak podstawy, zajęte miejsce — odmowa serwera, werdykt 78 i „Kup mimo to”                                                    |
| K07 | Sprzęg + Gniazdo czipów + czipy: gracz wkłada czip sam, Czip Umiejętności działa w Teście, wyjęcie do Wyposażenia                                 |
| K08 | dopalacze: Kerenzikov w Inicjatywie; Sandevistan obok Kerenzikova (tylko jeden dopalacz naraz)                                                    |
| K09 | Borgizacje: Złącza interfejsu → Ramownica (BC ustawione), Stelaż na sztuczne ramiona, Stelaż multioptyki — gniazda i sylwetka                     |
| K10 | dwie cybernogi + Rolki / Dopalacz skoku (para), pokrycia kończyn                                                                                  |
| K11 | Pancerz podskórny i Splot skórny w walce: OB lokacji, uszkodzenie, naprawa po dobie                                                               |
| K12 | cyberbroń w walce (Rosomaki, Wysuwana broń dystansowa z wniesioną bronią) — **stan dzisiejszy**                                                  |
| K13 | Edytor bólu przy Poważnie rannym; noktowizja — odsyłacz do `53-wzrok/t75-noktowizja`, bez dublowania                                              |
| K14 | Kieszeń podskórna / Ukryta kabura przy depozycie broni w Klinice i przy łupie — **stan dzisiejszy**                                               |
| K15 | statysta MG z chromem: montaż przez MG, Wartość bojowa, Inicjatywa i OB w walce z graczem                                                         |
| K16 | **cyberpsychoza**: „Psychol” wszczepia do kolejnych progów (s. 232), skutki na karcie i w Testach na EMP, terapia u Wróbel                        |
| K17 | **EMP**: amunicja / granat EMP wyłącza dwa wszczepy na minutę — czy ich skutek (Inicjatywa, noktowizja, Umiejętność, cyberręka) naprawdę znika  |
| K18 | **łup i wymiana**: wyjęcie u Medyka → Wyposażenie → sprzedaż u handlarza, przekazanie, łup z ciała statysty → montaż „Znaleziony”                 |
| K19 | **Technik**: Wytwarzanie wszczepu, Ulepszanie (gniazdo, UC −1k6), montaż wytworzonego u Wróbel                                                    |
| K20 | wyjęcie podstawy z opcjami (cyberręka z Pazurami) — co dzieje się z opcjami, Wyposażenie, sylwetka                                                |

Konfiguracja, która dziś **nie działa** (np. K12, K14), dostaje specyfikację opisującą stan
dzisiejszy z `test.fail` tam, gdzie to błąd, i wiersz ⚠️ albo propozycję w macierzy — tak jak 71b
znaczył błędy #83–#85.

## Podetapy

### 79a — Audyt na papierze i w kodzie (bez zmian mechaniki)

- [x] Przeczytać rozdział Cyborgizacji z `data/private/rulebook/text/` (s. 110–120, 226–232 i opisy
      s. 358–366) oraz FAQ pod kątem chromu; DLC — tylko lista braków do `POMYSLY.md`
- [x] Założyć `chrom-macierz.md`: 96 wierszy w tabelach rodzin + tabela reguł przekrojowych;
      każdy wiersz ze stanem, oceną 1–5, uzasadnieniem, dowodem i propozycją (albo „—”)
- [x] Dowód każdego ✅ i 🟡 to **wskazany kod albo test**; gdzie testu brak — test charakteryzujący
      w `packages/shared/src/systems/cpred/chrome-matrix.test.ts` (testy wolno dodawać, mechaniki
      nie zmieniać)
- [x] Sprawdzić w kodzie wstępne podejrzenia: EMP a `chromestats.ts` (M16), czy montaż Pancerza
      podskórnego daje OB (M8), cyberbroń bez wiersza ataku (M9), dopalacze „tylko jeden naraz”
- [x] Rewizja wpisów `decyzje-i-uproszczenia.md` o chromie (sekcja „Chrom zmieniający liczby”
      z 59a, uchwyt i czipy z 76, decyzje 77–78): rubryka „powód nadal aktualny? tak / nie”
- [x] Błędy → `testy-rejestr.md` i wiersz ⚠️; naprawa po bramce, chyba że psują dane

**Kryteria 79a:** komplet 96 wierszy, żaden bez stanu, oceny i dowodu; `pnpm test` zielone;
w repo ani jednego zdania opisu z katalogu.

**79a ✅ 04.12.2026.** `chrom-macierz.md`: 96 wierszy (20 ✅, 9 🟡, 1 📝, 63 📜, 3 ⚠️) i 21 reguł
przekrojowych (7 ✅, 8 🟡, 3 📜, 3 ⚠️), rewizja 12 wpisów decyzji, lista braków DLC w `POMYSLY.md`.
Testy charakteryzujące: `chrome-matrix.test.ts` (14). Błędy #89–#93 w `testy-rejestr.md` (do triażu
MG na bramce). Odstępstwa od planu: (1) identyfikatory REK / NOG zamiast `KON-` (dziewięć tabel);
(2) nowy mechanizm **M17 — miejsce w ciele** (pary, ręka biologiczna, jeden dopalacz, pojemność
z Borgizacji, pamięć czipów, Rana Krytyczna); (3) wszystkie cztery podejrzenia z planu potwierdzone:
EMP nie wyłącza skutków (#90), Pancerz podskórny bez OB (#89), cyberbroń bez wiersza ataku (M9),
dwa dopalacze wchodzą naraz (PRZ-05).

### 79b — Punkt `chrom-start` i pętla katalogu

- [x] Fikstura `packages/e2e/fixtures/chrom.ts`: obsada, pieniądze od MG, pomocnicze
      `buyAndInstall(entryId, spot)` przez gniazdo przy Wróbel
- [x] `54-cyborgizacje/t79-00-start.spec.ts` buduje `chrom-start` z `po-T6` (wzór `t71-00-start`)
- [x] `54-cyborgizacje/t79-katalog.spec.ts`: **każdy z 96 wpisów** kupiony (Kompendium albo
      półka) i wszczepiony u Medyka w poprawne miejsce; asercja: wiersz w ciele, `bodySlot`, UC,
      ed, a dla wierszy ✅ — **skutek** (Cecha, Umiejętność, Inicjatywa, …) z bazy; partie po
      rodzinach, każda na własnej karcie „Chromiarza”
- [x] Wpisy, których nie da się kupić albo wszczepić, oznaczone `test.fail` + wiersz ⚠️
- [x] Czas przebiegu zapisany (cel: pętla poniżej ~5 min, poza `@szybkie`)

**79b ✅ 04.12.2026.** `chrom-start` (z `po-T6`, ~5 s budowy) i `t79-katalog`: **132 montaże
96 wpisów w 14 partiach, 86 s** (półka 60, Kompendium gracza 52, Kompendium MG 14 — wpisy ponad
poziomem sklepu kampanii, czip sam 6); pełne `54-cyborgizacje` 177 testów w 3,1 min. Każdy wpis
przeszedł — w pętli nie wyszedł ani jeden nowy wiersz ⚠️. Odstępstwa od planu: (1) **skutek
liczony kodem `shared`** (`chromestats.ts`, `recovery.ts`, `woundsuspension.ts` przez
`shared/src/index.ts`) na karcie z bazy — baza trzyma surowe wiersze, a pochodnych liczb serwer
nie zapisuje; sprawdzane jest więc to, co mogłoby się rozjechać: rozpoznanie wiersza zapisanego
przez montaż. (2) Przy każdym `test.fail` (#89, #91, #93) stoi zwykły test „stan dzisiejszy”, bo
`test.fail` przechodzi przy **dowolnym** błędzie. (3) Obsada konfiguracji 79c (Technik
„Lutownica”, „Wariat” z EMP 3, statysta „Rębajło”, handlarz „Szrot”) jest już w `chrom-start`,
bez chromu. (4) Opcje „jedyne w ręce biologicznej” pętla wszczepia w cyberrękę; ręka biologiczna
to osobny `test.fail` #91. (5) Kowal z Cyberokiem „bez miejsca” z `po-T6` pętli nie przeszkadza
(nie występuje w niej). Przy okazji `t76` krok „3 / 4” dostał 30 s (karta po animacjach UC,
pułapka 77d) — w pełnym folderze raz nie zdążył w 10 s.

### 79c — Konfiguracje w UI, rozegranie, lista bramki

**Podział na 79c1 / 79c2 (decyzja MG z 04.12, pytanie na starcie sesji):** „bramka najpierw” —
79c1 to rozegranie, konfiguracje przekrojowe i lista bramki, żeby MG mógł przejść bramkę od razu;
79c2 to reszta konfiguracji. **K05, K08, K11, K12, K14 i K17 nie powstają w wersji „stan
dzisiejszy”** (druga decyzja MG z 04.12): dotyczą rzeczy, które bramka prawie na pewno zmieni,
więc piszą się od razu w docelowym kształcie w podetapie doróbek swojego mechanizmu.

#### 79c1 — Rozegranie, konfiguracje przekrojowe, lista bramki

- [x] Specyfikacje K16 (cyberpsychoza), K18 (łup i wymiana), K19 (Technik) w wersji „stan
      dzisiejszy” (gracz Firefox, MG Chromium, kości ze `scriptDice`, wynik z bazy)
- [x] **Pierwsze rozegranie** przez Playwright MCP: „Dzień w Klinice” — gracz w Firefoksie kupuje
      i wszczepia zestaw (ręka z bronią, oko, czip, dopalacz), potem walka ze statystą z chromem;
      MG w czystym Chromium. Ocena w trzech punktach jak w 71b
- [x] Znaleziska do macierzy (błąd UI to też wiersz ⚠️ albo pozycja listy bramki)
- [x] **Lista bramki** na końcu `chrom-macierz.md`: propozycje pogrupowane według mechanizmu,
      każda z identyfikatorami wierszy, wyceną S/M/L, proponowanym podetapem i — gdzie trzeba —
      pytaniem z wariantami

**79c1 ✅ 04.12.2026.** Trzy specyfikacje (`t79-k16-cyberpsychoza`, `t79-k18-lup-wymiana`,
`t79-k19-technik`, 15 testów) zielone; pomocniki UI okna Medyka w `fixtures/chrom.ts`
(`openClinic`, `shelfInstall`, `rollCardAfter`). Rozegranie w Firefoksie i Chromium — ocena
w macierzy („Konfiguracje i rozegranie 79c1”). Nowe błędy **#94** (chrom statysty MG na publicznym
czacie) i **#95** (Czip Umiejętności bez wybranej Umiejętności). Lista bramki: B1–B8, G1–G17,
U1–U3, D1–D5. Odstępstwa: (1) walka rozegrania w „Klinice”, nie na „Poligonie bojowym” (ten jest
w `dev.db`); (2) starcie rozegrania MG założył gniazdem — zmiana postawy na „Wroga” w „Załóż
starcie” wciągnęła całą drużynę ze sceny (obserwacja w `zaleglosci.md`, nie chrom).

#### 79c2 — Reszta konfiguracji (po bramce albo równolegle z doróbkami)

- [x] Specyfikacje `t79-kNN-*` dla **K01–K04, K06, K09, K13, K15, K20** w wersji „stan
      dzisiejszy” (pomocniki z `fixtures/chrom.ts`); K07 i K10 przestawione bramką — do 79d / 79f

**79c2 ✅ 04.12.2026** (razem z bramką MG w tej samej sesji). Sześć specyfikacji, 20 testów,
gracze Firefox, MG Chromium: `t79-k01-k03-montaz` (Kompendium → plecak → lewa ręka; półka
z filtrem rodziny i operacją w cenie; Iskra oblewa Test — wszczep przepada, robocizna zapłacona,
bez UC), `t79-k04-k20-rece` (pełna prawa „nie wejdzie”, Pazury do lewej; wyjęcie: najpierw opcja,
potem podstawa), `t79-k06-odmowy` (brak podstawy z werdyktem 78 i „Kup mimo to”, zajęte oko, limit
7 Cyborgizacji wewnętrznych), `t79-k09-borgizacje` (ramownica ∑ bez przeszczepu: BC 12 i notka
„Wymaga”, stelaże bez nowych pudełek — G9), `t79-k13-edytor-bolu` („Poważnie ranny −2” i „Edytor
bólu +2” w jednym rozbiciu), `t79-k15-statysta` (MG wszczepia Rębajle z „+” sylwetki, Inicjatywa
REF 7 + Kerenzikov 2; #94 jako `test.fail` obok testu stanu dzisiejszego). Odstępstwa: (1) **K07
i K10 przeszły do 79d / 79f** — bramka zmienia czipy (B4, B8, G17) i nogi (G6, G7); (2) **K15 bez
Wartości bojowej** — ta należy do wzorców statystów z Kompendium (`statBlock`), a Rębajło ma pełną
kartę; (3) **K13: Test REF rzuca MG gniazdem** — gracz klikający Cechę na karcie prosi MG o Test
(etap 46), a nie rzuca; kartę rzutu gracz czyta na czacie; (4) `clinicItem` w `fixtures/chrom.ts`
ucieka nazwę wpisu (`escapeName`) — „(Sigma)” psuło wyrażenie.

**Bramka MG ✅ 04.12.** MG przechodzi listę (`AskUserQuestion` paczkami albo edycja pliku). Wynik
w sekcji „Decyzje bramki” niżej; podetapy 79d… przepisane pod zatwierdzony zakres.

### 79d… — Doróbki według mechanizmów (przepisane po bramce 04.12)

Zakres z „Decyzji bramki” niżej. Każda doróbka: `shared` z testami vitest, asercja
w `t79-katalog` albo konfiguracji (konfiguracja odłożona pisze się od razu w kształcie docelowym),
wiersz macierzy przestawiony na ✅ / 🟡, `test.fail` przy naprawionym błędzie zdjęty.

- **79d — błędy i okno Medyka:** B3 (opcja jedyna w kończynie biologicznej, #91), B4 (pamięć
  czipów — wpis + Umiejętność, #92), B5 (System nasłuchowy +5 miejsc, #93), B6 (ostra
  cyberpsychoza — decyzja w panelu MG), B7 (UC statysty tylko dla MG, #94), B8 (wybór
  Umiejętności czipu przed zapłatą, #95), U1–U3, G8 (Rana Krytyczna), G17 (czip w walce za
  Akcję). Konfiguracja **K07** (czipy) w kształcie docelowym; K04 i K09 dostają kroki ręki
  biologicznej i Systemu nasłuchowego; K15 zdejmuje `test.fail` #94. **Podzielony na 79d1
  (zasady w `shared` i na serwerze) i 79d2 (UI) — decyzja MG z 04.12, niżej.**
- **79e — M9 cyberbroń:** G3 (osiem cyberbroni jako stały wiersz broni, „w ręce”, gdy ręka pusta,
  bez guzika), G3a (wysuwana broń biała / dystansowa / granatnik z bronią z Wyposażenia), G3b
  (Pistolet strzałkowy: pistolet średni, 1 nabój), G4 (Wysuwana tarcza, „Rozłóż / Złóż” Akcją),
  REK-03 (Cyberdek zabiera dek z Wyposażenia, +1 gniazdo). Konfiguracja **K12**. Wycena L+ —
  wolno podzielić na 79e1 / 79e2.
- **79f — M10, M11, M17:** G5 (Sandevistan: „Włącz” Akcją przed walką i w trakcie, +3 do
  rzutu Inicjatywy przez minutę, godzina przerwy; drugi dopalacz — odmowa), G6 (Rolki, Dopalacz
  skoku), G7 (skutek „w parze” od drugiej sztuki). Konfiguracje **K05, K08, K10**.
- **79g — M8, M16:** G1 (pancerz z chromu, najwyższa OB źródeł, naprawa 1 OB / dobę), G2
  (EMP wyłącza skutki, ramownica wg FAQ) z Wzmocnioną osłoną. Konfiguracje **K11, K17**, krok OB
  w K15. **Podzielony na 79g1 (G1) i 79g2 (G2) — decyzja MG z 05.12, niżej.**
- **79h — tanie mechanizmy** (wolno podzielić na 79h1 / 79h2): G10 (sam Radar/Sonar), G11
  (Ulepszony słuch w Percepcji serwera), G12 (gaz: łzawiąca, usypiająca, biotoksyna i trucizna
  w granacie, dym — zasada domowa), G13 (schowek), G14 („Wyjmij chrom” z ciała, także NPC-Medyk
  za opłatą), G15 z ukrytym Testem MG Analizatora stresu, G16 (Sieć wymaga Złączy interfejsu).
  Konfiguracja **K14**; K18 dostaje krok „Wyjmij chrom” z ciała.

### 79d — podział i decyzje MG z 04.12 (pytania na starcie sesji 79d1)

| pytanie | decyzja |
| ------- | ------- |
| Podział 79d | **79d1 + 79d2**: 79d1 — B3, B4, B5, B7, G8, G17 + kroki K04, K09, K15; 79d2 — B6, B8, U1–U3 + K07 |
| B6 „przejmuje, kiedy chce” | **„Przejmij” odbiera graczowi sterowanie**: serwer odmawia mu ruchu figury i akcji z karty, MG steruje sam, karta zostaje u gracza do wglądu; „Oddaj” przywraca. Powrót Człowieczeństwa nad zero daje MG przypomnienie, sterowanie nie wraca samo (M) |
| G8 a rana bez strony | **Blokuje obie strony** — ręka obie ręce, noga obie nogi, oko oba oczy; ucho — cyberaudio, Uraz mózgu — Sprzęg; do wyleczenia rany; MG przechodzi jak przez każdą odmowę s. 111 |

#### 79d1 — Błędy chromu w zasadach (B3, B4, B5, B7, G8, G17)

- [x] B3 (#91): pole wpisu `bioLimb` (parser: „…jako jedyną cyborgizację w ręce / nodze
      biologicznej”, Standardowa dłoń i stopa), pudełko kończyny bez podstawy na jedną opcję
      (`CYBERWARE_BIO_LIMB_SLOTS`, odmowa `BIO_LIMB_FULL`), „Lewa ręka (biologiczna)” na
      sylwetce i w polu „Miejsce” okna Medyka, „+” pustej kończyny pokazuje też takie opcje
- [x] B4 (#92): `knownChips` na karcie (klucz `cpredChipKey`), montaż znanego czipu bez UC,
      wyjęcie dopisuje klucz; wyjęty Czip Umiejętności niesie `skillId` w Wyposażeniu;
      łata gracza `knownChips` — `FORBIDDEN`
- [x] B5 (#93): pola wpisu `extraSlots` / `extraSlotsFamily` (parser), cyberaudio 3 + 5
      (największa wartość), wyjęcie Systemu przy zajętych gniazdach — `HAS_OPTIONS`
- [x] B7 (#94): karta czatu chromu karty bez właściciela — `gmroll`
- [x] G8: `CYBERWARE_INJURY_BOXES`, odmowa `CRITICAL_INJURY` w oknie Medyka i u MG (karta czatu)
- [x] G17: `CPRED_ACTION_CHIP` — czip gracza w walce za Akcję w swojej turze, poza walką bez
      kosztu; przyciski czipu nie są już wyszarzone w walce
- [x] E2E: `t79-katalog` (MOD: Pazury w ręce biologicznej; OPT-D: System nasłuchowy 3 + 5),
      `t79-k04-k20-rece` (krok B3), `t79-k09-borgizacje` (krok B5), `t79-k15-statysta` bez
      `test.fail`

**79d1 ✅ 04.12.2026.** Odstępstwa od planu: (1) **dane katalogu z parsera** — `bioLimb`
i `extraSlots` dopisuje `parse-manual.py`, więc **przy wdrożeniu trzeba skopiować na VPS
`data/private/cpred/compendium/cyberware.json`** (wiersze w ciele uzupełnia `cyberware-backfill`
przy starcie); (2) serwer przyjmuje już `skillId` w `character:cyberware` (wybór Umiejętności
czipu z Wyposażenia) — UI tego wyboru to B8 w 79d2; (3) G17 płaci Akcję figurą karty
(`characterFigure`), a karta bez figury w walce zmienia czip bez kosztu, jak Wsparcie.

#### 79d2 — UI: panel MG, czip i okno Medyka (B6, B8, U1–U3, K07)

- [x] B6: pozycja „cyberpsychoza” w panelu decyzji MG, „Przejmij / Oddaj” (decyzja wyżej)
- [x] B8 (#95): wybór Umiejętności Czipu Umiejętności w oknie Medyka i przy „Włóż
      z Wyposażenia” przed zapłatą (bez wyboru guzik nieaktywny; serwer zna już `skillId`);
      Umiejętność czipu w Wyposażeniu widoczna w nazwie / dymku wiersza
- [x] U1: „W Kompendium →” w oknie Medyka; U2: nagłówki rodzin na półce; U3: dopisek rodziny
      przy „Zmiantaktach”
- [x] K07 (czipy) w kształcie docelowym: Sprzęg + Gniazdo + czipy, wybór Umiejętności,
      ponowne włożenie bez UC, czip w walce za Akcję

**Decyzje MG z 05.12 (pytania na starcie 79d2):** (1) „Przejmij” to **przepisanie postaci na MG**,
nie kopia karty (MG: „przez skopiowanie tej postaci … na konto MG?” — kopia rozjechałaby się
z oryginałem, więc zmiana właściciela z pamięcią gracza); (2) „Przejmij” **tylko przy ostrej
cyberpsychozie** (Człowieczeństwo poniżej zera), „Oddaj” zawsze, gdy postać jest przejęta.

**79d2 ✅ 05.12.2026.** B6: kolumna `Character.heldOwnerId` (migracja
`20261205100000_character_held_owner`), zdarzenie `character:gm-hold` (tylko MG; odmowy
`HOLD_NOT_PSYCHOTIC`, `HOLD_NOT_PLAYER`, `HOLD_NOT_HELD`) — właściciel na `null`, figury i pojazdy
za nim, a gracz dalej dostaje kartę (`characterAudience`, `fetchCharactersFor`) i patrzy oczami
figury (`fetchVisionTokens`); rodzaj `psychosis` w panelu decyzji (`hold:` / `release:`), pasek na
karcie, „Przejmij / Oddaj” w wierszu „Postacie”, notki u gracza. B8: `CpredChromeItem.chipSkill`,
`ChromeOperatePayload.skillId`, `requireChipSkill` (`CHIP_SKILL_REQUIRED` dla gracza),
`ChipSkillPicker` w oknie Medyka i w Kompendium; wyjęty czip „Czip Umiejętności (Broń krótka)”
w Wyposażeniu i na pozycji „Wyjmij”. U1–U3 w `ChromeClinicWindow.tsx` (`compendiumStore.reveal`).
Odstępstwa od planu: (1) wybór Umiejętności jest obowiązkowy **dla gracza**; MG może włożyć czip
bez niej (nazwie ją w panelu szczegółów, jak przed 79d2); (2) wpis „Czip Umiejętności” dopisany do
próbki `data/public` (wymyślony opis) — serwerowe testy B8 potrzebują go w katalogu globalnym;
(3) K16 przestawiony: po „Przejmij” terapię zleca MG, a drugą — znów Patryk.

### 79e — podział i decyzje MG z 05.12 (pytania na starcie sesji 79e1)

| pytanie | decyzja |
| ------- | ------- |
| Podział 79e | **79e1 + 79e2**: 79e1 — G3 (osiem cyberbroni) i G3b (Pistolet strzałkowy) + K12 dla nich; 79e2 — G3a (wysuwana broń biała / dystansowa / granatnik), G4 (Wysuwana tarcza), REK-03 (Cyberdek z dekiem z Wyposażenia) + reszta K12 |
| Kiedy cyberbroń w ręce jest pod ręką | **„Druga ręka wolna”**: jednoręczna broń w rękach nie blokuje (trzyma ją druga dłoń); blokuje broń dwuręczna albo tarcza razem z bronią. Usta, gardło, stopa i oko — zawsze |
| Jeden pocisk (granatnik, Pistolet strzałkowy) | **Wbudowane, przeładowanie Akcją jak każdej broni**: granatnik przychodzi z wszczepem (nie z Wyposażenia), ładuje się granatem; Pistolet strzałkowy nabojem średniego pistoletu |
| Ulepszanie cyberbroni (FAQ) | **Tak, w 79e** — Technik ulepsza cyberbroń jak każdą broń (stempel na wierszu broni z chromu) |

#### 79e1 — Cyberbroń jako stały wiersz broni (G3, G3b)

- [x] `shared/cyberweapons.ts`: tabela dziewięciu wszczepów-broni (typ broni, miejsce, obrażenia, LA,
      magazynek, jakość), wiersz broni `chrome:<id wszczepu>` z normalizacji karty (zapisany:
      magazynek, stempel Ulepszania, uwagi), `cpredChromeWeaponResolved` (jednoręczna, ukryta,
      bez gniazd dodatków, jakość z tabeli), `cpredRowWeapon` w miejsce `cpredUpgradedWeapon`
- [x] Reguła wolnej dłoni: `cpredHandsBusy`, `cpredChromeWeaponReady`, `CpredOutsideHands.handsOf`;
      odmowa planera `CHROME_HANDS_BUSY`, kafel paska `notDrawn: 'handsBusy'`
- [x] Cyberbroń nie jest przedmiotem: wymiana, łup, półka handlarza; łata gracza bez niej →
      `ITEM_LOCKED`; Ulepszanie Technika z pasmem ceny wszczepu
- [x] Karta: wiersze w „Używane → Ręce” z miejscem („w ręce”, „w ustach”…), „ręce zajęte”, bez kosza
- [x] E2E: `t79-katalog` sprawdza wiersz broni po każdym montażu, nowe `t79-k12-cyberbron`

**79e1 ✅ 05.12.2026.** Odstępstwa od planu: (1) wiersz cyberbroni jest **zapisany** na karcie (nie
dokładany przy odczycie jak gołe ręce) — inaczej magazynek Pistoletu strzałkowego i stempel
Ulepszania nie miałyby gdzie żyć; normalizacja przepisuje w nim tylko liczby z tabeli;
(2) Pistolet strzałkowy wychodzi z tabeli jako **broń egzotyczna** (bez gniazd dodatków), jak mówi
opis wszczepu; (3) Wampirki dostają wiersz broni teraz, a fiolkę w schowku — z G13 w 79h (🟡).

#### 79e2 — Broń wbudowana, tarcza, Cyberdek (G3a, G4, REK-03)

**Decyzje MG z 05.12 (pytania na starcie 79e2):**

| pytanie | decyzja |
| ------- | ------- |
| Broń w Wysuwanej broni białej / dystansowej | **Zawsze obowiązkowa** — gracz i MG wskazują broń z Wyposażenia przed zapłatą; bez pasującej broni pozycja okna Medyka stoi wyszarzona. Pustych wszczepów nie ma |
| Wymiana tarczy z ręki | **Tak, poza walką** — „Wymień tarczę” bierze Tarczę kuloodporną z Wyposażenia, zużyta wraca do Wyposażenia jako zwykła tarcza; bez Medyka |
| Skąd dek przy montażu Cyberdeku | **MG: „wg podręcznika”** — dek „dostarcza użytkownik”, a Programy przy wyjęciu „łatwo pozyskać”, więc źródłem jest **dek z plecaka albo podpięty** (ten wchodzi z Programami w gniazdach). Wbudowanego deku nie da się odpiąć ani podpiąć innego w jego miejsce |
| Dodatki granatnika z ręki | **Tylko Złącze smartguna** — zwykłym gestem dodatku; inne dodatki odmowa |

- [x] G3a: montaż Wysuwanej broni białej / dystansowej zabiera broń z Wyposażenia (wiersz
      cyberbroni z bronią wbudowaną), wyjęcie oddaje ją do Wyposażenia; Wysuwany granatnik
      wbudowany (1 granat, przeładowanie granatem)
- [x] G4: Wysuwana tarcza — stały wiersz tarczy, „Rozłóż / Złóż” Akcją, rozłożona zajmuje rękę
- [x] REK-03: Cyberdek zabiera dek z Wyposażenia, +1 gniazdo, wyjęcie niszczy dek (Programy do
      Wyposażenia)
- [x] K12: kroki wysuwanej broni, tarczy i Cyberdeku (`t79-k12b-wbudowane`)

**79e2 ✅ 05.12.2026.** Odstępstwa od planu: (1) **broń wniesiona to przeniesiony wiersz broni**,
nie wiersz z tabeli — `chrome:<id wszczepu>` niesie wpis, dodatki, stempel i naboje tej broni,
a po wyjęciu wszczepu normalizacja oddaje ją na listę pod `<id wszczepu>-bron`; Ulepszanie bierze
pasmo ceny tej broni; (2) **tarcza z ręki to wiersz pancerza** `chrome:` (Tarcza kuloodporna,
OB 10), a nie broni — „Rozłóż / Złóż” to istniejący gest tarczy `armor:wear`, nowe zdarzenie tylko
dla wymiany (`armor:shield-swap`); (3) wybór broni / deku ma także MG w karcie Kompendium
(`BuiltInPicker`) — decyzja „obowiązkowa” obejmuje oba miejsca; (4) próbka `data/public` dostała
trzy wymyślone wpisy (Wysuwana broń biała, Wysuwana tarcza, Cyberdek) pod testy serwera;
(5) pętla katalogu: brakującą broń i dek daje MG łatą (`giveBuiltIn`), a krok sprawdza wiersz broni
z ręki, dek w ręce i tarczę.

#### 79f — Sandevistan, ruch, pary (G5, G6, G7)

**Decyzje MG z 05.12 (pytania na starcie 79f):**

| pytanie | decyzja |
| ------- | ------- |
| Gdzie „Włącz” Sandevistana | **Kafel w „Akcjach” belki + guzik na karcie** (panel szczegółów wszczepu); kafel ikoną dopalaczy `cw-reflex` |
| Włączenie po założeniu starcia, przed własnym rzutem Inicjatywy | **Bez Akcji, +3 wchodzi do tego rzutu**; po rzucie — Akcja w swojej turze, premia od następnego rzutu (następnej walki w ciągu minuty) |
| Wiersze „w parze” bez miejsca (wpisane ręką, sprzed 76a) | **Dwie sztuki = para** — sztuka bez miejsca uzupełnia brakującą stronę; dwie w jednym oku parą nie są |

- [x] G5: `shared/sandevistan.ts` — stan na karcie (`CpredCharacterData.sandevistan`, łata —
      `FORBIDDEN`), terminy efektu (minuta, od rundy 1 także w rundzie 0) i godzina przerwy na
      zegarze świata, przemiatania obu zegarów (`expireSheetStatEffects`, „Sandevistan zgasł” w
      wierszu „Efekty wygasły”); `whileOn` w `chromestats.ts` — +3 w `cpredSheetInitiative`
- [x] G5: zdarzenie `character:sandevistan` (gracz i MG; MG `reset`), Akcja `CPRED_ACTION_SANDEVISTAN`
      tylko w walce po własnym rzucie Inicjatywy; karta czatu `recovery` (statysta — bez karty)
- [x] G5 / PRZ-05: `speedware` w tabeli chromu, odmowa `SPEEDWARE_TAKEN` w `cyberwareInstallRefusal`
      (okno Medyka, serwer, MG przechodzi), werdykt 78 `speedwareTaken` z nazwą dopalacza
- [x] G6: Rolki — `runBonusM` w przydziale ruchu i w budżecie tury (tylko po wzięciu Biegu,
      `cpredRunMetres` i pas Biegu na mapie); Dopalacz skoku — `cpredChromeJumpCost` (4 m)
      w `token:jump`, kaflu Skoku i podpisie „Skok — kliknij…”
- [x] G7: `pair: 'eyes' | 'legs'` w tabeli chromu — Poprawa obrazu, Widzenie w ciemności, Rolki,
      Dopalacz skoku działają od drugiej sztuki; notka „Wymaga: …” w panelu szczegółów
- [x] E2E: `t79-k05-k10-pary` (K05, K10), `t79-k08-dopalacze` (K08), skutki partii SYN-B i NOG-A
      w `t79-katalog`; `t75-noktowizja` z parą oczu

**79f ✅ 05.12.2026.** Odstępstwa od planu: (1) **godzina przerwy liczy się od włączenia** (minuta
działania + 60 min zegara świata), a zgaszony stan zostaje na karcie do jej końca — zegar świata
w walce stoi, więc termin rundowy gasi premię, a przerwę trzyma dopiero klik MG w zegar;
(2) odmowa drugiego dopalacza dotyczy **innego rodzaju** (drugi Kerenzikov — nie); (3) testy
noktowizji serwera i `t75` przepięte na parę oczu; (4) Przeciwoślepiacz, Wirtual, Chwytna stopa
i Stopa z błoną pławną zostają opisem ze znaczkiem „bez pary” jak dotąd — skutku VTT nie liczy.

### 79g — podział i decyzje MG z 05.12 (pytania na starcie sesji 79g1)

| pytanie | decyzja |
| ------- | ------- |
| Podział 79g | **79g1 + 79g2**: 79g1 — G1 pancerz z chromu + K11 i krok OB w K15; 79g2 — G2 EMP z Wzmocnioną osłoną i ramownicą wg FAQ + K17 |
| Naprawa pancerza z chromu przy pełnych PW | **Tylko w dniu leczenia PW** (jak dotąd) — „po ukończonym pełnym dniu naturalnego leczenia”; pełne PW = pancerz stoi zdarty |
| EMP a pancerz z chromu (do 79g2) | **Pancerz odporny** — EMP go nie losuje, OB działa zawsze |
| EMP a podstawa (do 79g2) | **Gaśnie z opcjami** — wyłączona Cyberręka, Cybernoga, Cyberoko, Zestaw cyberaudio albo Sprzęg gasi wszystkie swoje opcje (cyberręka: bez ciosu cyberręki, cyberbroni i broni wbudowanej, tarcza stoi, jak stała; cyberoko: bez noktowizji, Celownika itd.) |

#### 79g1 — Pancerz z chromu (G1)

- [x] `shared/chromeplating.ts`: tabela (Pancerz podskórny OB 11, Splot skórny OB 7), wiersze
      pancerza `chrome:<id>/head` i `…/body` z normalizacji karty (bieżące OB, Ulepszanie,
      Prowizorka i uwagi zostają; nazwa idzie za wszczepem), obok tarczy z ręki
- [x] Najwyższa OB lokacji (`effectiveArmor` jak dotąd), uszkodzenie wszystkich źródeł lokacji
      z chromem (`cpredArmorRowsToAblate`, serwer `applyDamageToSheet`, karta obrażeń `armorAlso`,
      „Cofnij” oddaje wszystkie)
- [x] Nie jest przedmiotem i nie schodzi: `armor:wear` → `CHROME_ARMOR_FIXED`, kurtka na wierzch
      także w walce (`cpredArmorSlotBlocker`), Wymiana / łup / łata gracza jak tarcza z ręki
- [x] Naprawa 1 OB po dniu leczenia PW — po pochodzeniu wiersza, z lokacją w nazwie na karcie
- [x] Karta: stała nazwa bez „Zdejmij” na głowie i korpusie, „Pod spodem … słabsza” pod kurtką
- [x] E2E: `t79-k11-pancerz` (K11), krok OB w `t79-k15-statysta`, `t79-katalog` WEW-A bez
      `test.fail` #89

**79g1 ✅ 05.12.2026.** Odstępstwa od planu: (1) **dwa wiersze na sztukę** (głowa i korpus, każdy
z własnym OB), nie jeden „kurtki z kapturem” — trafienie zdziera pancerz tylko tej lokacji, w którą
weszło; (2) **„uszkodzenie zjada wszystkie” tylko tam, gdzie jest chrom** — dwie zwykłe sztuki na
jednym miejscu zdzierają się pojedynczo jak dotąd (zdanie podręcznika stoi w opisie tych
wszczepów); (3) karta „Dzień odpoczynku” pisze lokację („Pancerz podskórny (głowa)”), bo dwa
wiersze mają jedną nazwę.

#### 79g2 — EMP wyłącza chrom (G2)

**Decyzje MG z 05.12 (pytania na starcie 79g2):**

| pytanie | decyzja |
| ------- | ------- |
| Wyłączona cyberręka / cybernoga / cyberoko | **Część ciała bezwładna** — cyberręka nie trzyma broni (dłoń zajęta jak tarczą), cybernoga jak Złamana noga (RUCH −4), dwa cyberoczy — status Oślepiony na ten sam czas |
| Z czego losuje się dwie cyborgizacje | **Cały chrom, jak dziś** (także ozdoby), poza pancerzem z chromu i osłoniętą kończyną; opcja w podstawie, która już padła, nie zjada drugiego losu |
| Cyberdek / Złącza interfejsu pod EMP | **Odłożone do 79h** (z G16) — w 79g2 tylko znak „wyłączone”; trwający run się nie przerywa |

- [x] Stan „wyłączone EMP” na karcie (`empOff`, wylosowane wiersze) obok nazw przy statusie;
      sprzątanie razem ze statusem (termin, „Minęła minuta”, „Cofnij”, zdjęcie ręką MG)
- [x] Skutki gasną: `chromestats.ts` (Cechy, Umiejętności, Inicjatywa, ataki, zmysły, Rolki, Skok,
      Sandevistan), czipy, Edytor bólu (D2), cios cyberręki, cyberbroń i broń wbudowana, tarcza
      z ręki, Złącze smartguna; podstawa gasi opcje
- [x] Ramownica wg FAQ: BC i Przeżywalność bez wszczepu, PW zostają
- [x] Losowanie pomija pancerz z chromu i kończynę z Wzmocnioną osłoną (z jej opcjami)
- [x] Część ciała bezwładna: ręka (dłoń zajęta), noga (RUCH −4), dwoje oczu (Oślepiony)
- [x] Karta i sylwetka: wyłączone wiersze widać (linia „EMP”, przygaszone kratki); E2E **K17**
      (`t79-k17-emp`, z Edytorem bólu pod EMP — D2)

**79g2 ✅ 05.12.2026.** Odstępstwa od planu: (1) **termin trzyma status figury, nie karta** — karta
ma tylko listę wierszy, a zdejmuje ją serwer, gdy żadna figura karty nie nosi już statusu EMP
(`releaseEmpOffOfToken` w `emitTokenUpsert` — jedno miejsce dla wszystkich dróg zdjęcia statusu);
(2) **Oślepionego z dwóch oczu** zdejmuje termin, „Minęła minuta” i „Cofnij”, ale nie samo zdjęcie
statusu EMP ręką MG (zwykły status, MG zdejmuje go tym samym gestem); (3) wyłączone Gniazdo czipów
nie gasi czipu (VTT nie wie, który czip siedzi w którym Gnieździe) — gaśnie z całym Sprzęgiem;
(4) statysta bez karty jak dotąd — dwie „cyborgizacje albo urządzenia” zostają MG.

### 79h — podział i decyzje MG z 05.12 (pytania na starcie sesji 79h1)

| pytanie | decyzja |
| ------- | ------- |
| Podział 79h | **79h1 + 79h2**: 79h1 — G10 Radar/Sonar, G11 Ulepszony słuch, G12 gaz i hukbłysk, G15 notki, G16 Sieć wymaga Złączy; 79h2 — G13 schowek (Kieszeń, Kabura, fiolka Wampirków), G14 „Wyjmij chrom” z ciała, K14 i krok K18 |
| G10: jak gracz dostaje pik | **Strzałka + czat** — na mapie przy jego figurze na kilka sekund strzałka w stronę ruchu (bez pozycji i nazwy), w czacie wiersz tylko dla niego i MG „📡 Radar/Sonar: ruch — północny wschód” |
| G10: co wywołuje pik | **Nowy kontakt** — pierwszy ruch niewidzianej figury w zasięgu; następny pik dopiero, gdy wyjdzie z 50 m (albo za ścianę) i wróci, albo gdy była widoczna i znów zniknęła |
| G15: wykrywacz kłamstw Analizatora stresu | **Tylko notka** na karcie (bez ukrytego Testu) — zmienia decyzję bramki „z ukrytym Testem MG” |

#### 79h1 — Zmysły, gaz, notki, Sieć (G10, G11, G12, G15, G16)

- [x] G11: Ulepszony słuch +2 w Percepcji serwera (skradanie, ukryte figury), notka dla innych Testów
- [x] G12: gaz (łzawiący, usypiający, biotoksyna i trucizna z granatu) — Filtry nosowe / Niezależny
      zapas powietrza: Test pominięty; dwoje cyberoczu — łzawiący bez Urazu oka; Przeciwoślepiacz
      i Wygłuszacz — hukbłysk bez Urazu oka / ucha; dym bez kary dla Filtrów i Zapasu (zasada domowa)
- [x] G15: notki Analizatora biochemicznego, Dopalacza zapachu i wykrywacza kłamstw
- [x] G16: `netrun:start` wymaga działających Złączy interfejsu, wbudowany Cyberdek pod EMP — odmowa
- [x] G10: Radar/Sonar — pik ze strzałką i wierszem czatu (nowy kontakt w 50 m, bez ściany)
- [x] E2E i macierz: wiersze AUD-09, WEW-05, WEW-08, OPT-01, OPT-08, AUD-10, SYN-02, SYN-06,
      AUD-03, SYN-12, WEW-10

**79h1 ✅ 05.12.2026.** Odstępstwa od planu: (1) **„ruszyła się” ma dwa źródła** — różnicę pozycji
od poprzedniego przebiegu i znak z `performTokenMove` (`markRadarMoved`), bo świeżo postawiona
figura nie ma poprzedniej pozycji, a jej pierwszy ruch ma pikać; (2) **figury drużyny nie pikają**,
a **ukryta przez MG — pika** (radar jest przeciw zasadzce); scena pościgu radaru nie ma;
(3) **Ulepszony słuch sumuje się z Poprawą obrazu** w Percepcji serwera (dwa zmysły, dwa wiersze);
(4) **gaz rozpoznaje lista id podręcznika** (`CPRED_GAS_AMMO_IDS`) albo pole wpisu `check.inhaled`
— `ammo.json` poza gitem nie wymaga zmiany ani kopii na VPS; próbki `data/public` dostały pole;
(5) **Sieć wymaga Złączy także przy Skanerze** (ta sama bramka `requireNetrunner`) i dla MG;
(6) systemy stref z gazem ochron nie znają (`POMYSLY.md` 05.12). E2E: nowe `t79-h1-zmysly` (4),
skutki partii WEW-B i OPT-C w `t79-katalog`; G11 w `server/src/sneak.test.ts` (Strażnik z
Ulepszonym słuchem), G16 w `server/src/netrun.test.ts`.

#### 79h2 — Schowek i chrom z ciała (G13, G14, K14, krok K18)

Decyzje MG z 05.12 (pytania na starcie sesji 79h2):

| pytanie | decyzja |
| ------- | ------- |
| G14: gdzie się zamawia, gdzie leży ciało | **Piąta usługa okna Medyka „Z ciała”** — lista ciał na wyciągnięcie ręki **Medyka** (u Wróbel ciało musi leżeć przy niej — figurę przesuwa MG); Medyk-gracz wycina sam dla siebie za darmo, inni zamawiają u niego jak montaż („Operuję”) |
| G14: z których ciał | **NPC-e martwi albo bez przytomności** — to samo „leży otworem” co Przeszukanie, tylko karty bez właściciela; ciał graczy nie |
| Czipy z ciała | **W Przeszukaniu, każdy** — bez Medyka i Testu, w walce za Akcję; Uniwersalne mocowanie (REK-15) zostaje opisem |
| G13: czy przeszukujący znajdzie schowek | **Nie widzi nigdy** — ani w łupie, ani przy wzięciu; MG i właściciel widzą znaczek |
| Kieszeń podskórna — co mieści | **Jedna sztuka z Wyposażenia** (ilość 1; rozmiar ocenia MG), bez broni i pancerza |
| Fiolka w Wampirkach | **Schowek + „Wstrzyknij”** — jedna fiolka trucizny / biotoksyny w schowku, „Wstrzyknij” bez Akcji zatruwa kły na czas fiolki (30 min) |

- [x] G13: `chromestash.ts` — pole `stash` wiersza Wyposażenia i broni, `character:stash`
      (schowaj / wyjmij za Akcję w walce, `CPRED_ACTION_STASH`; „Wstrzyknij” bez Akcji),
      normalizacja zdejmuje schowek bez wszczepu, łata gracza go nie zmieni
- [x] G13: przeszukanie nie widzi schowka (`exchange:counterparts`), `inventory:take` odmawia
      `ITEM_NOT_FOUND`; znaczek „w schowku” na kaflu u właściciela i MG; panel schowka na stronie
      „Cyborgizacje”
- [x] G14: usługa „Z ciała” (`harvest`) — `cpredChromeOffer(…, { bodies })`, `performHarvest`:
      Test TECHNIKA + Chirurgia o PT montażu, porażka niszczy, robocizna jak montaż, czas na karcie
      rzutu (4 h, przy porażce 2 h); okno grupuje pozycje ciałami
- [x] Czipy z ciała w Przeszukaniu (`cpredBodyChipViews`, `cpredPullBodyChips`), w walce za Akcję
- [x] E2E: **K14** `t79-k14-schowek` (5), krok G14 w **K18**; macierz ZEW-01, ZEW-04, WEW-13, PRZ-13

**79h2 ✅ 05.12.2026.** Odstępstwa od planu: (1) **depozyt broni w Klinice to zwykła skrzynia** —
gracz odkłada do niej sam, więc schowek nie ma tam czego „przepuszczać”; K14 sprawdza znaczek
schowka we własnym oknie Wymiany i przeszukanie ciała; (2) **broń w Kaburze jest schowana tylko
poza rękami** — schowanie zdejmuje ją z rąk, dobyta jest widoczna jak każda, a schowana znowu
siedzi w Kaburze; (3) **czip w ciele blokuje wyjęcie tylko tego, co daje mu Gniazda** — statysta MG
z czipem bez Gniazda nie zamykał wycięcia reszty chromu (`cyberwareRemovalBlock`, dotyczy też
wyjęcia u żywego); (4) przy wycięciu **Kieszeni z ciała jej zawartość wypada do łupu** (normalizacja),
a broń wbudowana wraca do broni ciała; (5) zmiana zegara z karty rzutu jak przy pracy Technika
(„⏩ Przesuń zegar”, MG), sam rzut zegara nie rusza.

### 79z — Zamknięcie

Decyzje MG z 09.12 (pytania na starcie sesji 79z): drugie rozegranie — **ten sam zestaw co 04.12
plus doróbki** (Pancerz podskórny z OB u Rębajły, granat EMP w walce); **K03 naprawić w 79z**;
**bez wdrożenia** w tej sesji.

- [x] Pełne `54-cyborgizacje` zielone (Firefox + Chromium); `t76`, `t77` bez regresji
- [x] Drugie rozegranie „Dnia w Klinice” po doróbkach, ocena w tych samych trzech punktach
- [x] Macierz przeliczona (tabela podsumowania: stan wyjściowy i po etapie), rewizja wpisów
      decyzji dopisana do `decyzje-i-uproszczenia.md`
- [x] Wiersz T79 w `testy.md` ✅, `POSTEP.md`, `archiwum/tabela-etapow.md`

**79z ✅ 09.12.2026 — etap 79 zamknięty (niewdrożony).** Macierz: 96 wpisów ✅ 20 → 54, 🟡 9 → 3,
📝 1 → 2, 📜 63 → 37, ⚠️ 3 → 0; przekrojowe ✅ 7 → 14, ⚠️ 3 → 0 („Podsumowanie po etapie 79”
w `chrom-macierz.md`). Drugie rozegranie (Firefox + Chromium) — sekcja „Rozegranie po doróbkach”
w macierzy. Rewizja decyzji — na górze `decyzje-i-uproszczenia.md`. Odstępstwa od planu:
(1) **poprawka aplikacji w zamknięciu** — przypomnienie EMP na początku tury i w pasku walki nazywa
zgaszony chrom zamiast „MG mówi które” (`cpredEmpReminder`; serwer tylko z karty gracza), znalezisko
rozegrania; (2) **K03 to był błąd testu** — kolejka prezentacji rzutów u klienta, nie kamera
(`clientSeesFigure` w `openClinic`); (3) walka rozegrania znów w „Klinice” (Poligon jest w `dev.db`).

## Testy w przeglądarce — szczegóły

- Instancja E2E (`pnpm test:e2e`, `e2e.db`), **nie `dev.db`**; rozegrania przez Playwright MCP na
  tej samej instancji z punktu `chrom-start`.
- Nazwy testów zaczynają się identyfikatorem wiersza macierzy (`KON-07 Rosomaki…`) albo
  konfiguracji (`K16 cyberpsychoza…`).
- Oględziny UI domyka co najmniej Firefox (CLAUDE.md); w notatce sesji — w czym oglądano.

## Poza zakresem

- Chrom z DLC (lista braków w `POMYSLY.md`), boty LLM korzystające z chromu, zmiany cennika
  i UC (opłacalność nie wchodzi do oceny — decyzja MG 04.12), sam run w Sieci (etap 70).
- Pozycje z `POMYSLY.md` z 03.12 (czas operacji na zegarze, skup chromu przez Medyka, galeria
  na sobie, chrom na figurze w belce, przeciąganie między oknami) — **chyba że** macierz pokaże,
  że któraś blokuje ocenę; wtedy idzie na listę bramki.

## Ryzyka

- **Pętla 96 wpisów może być wolna** — partie po rodzinach, gniazdo zamiast UI, `@szybkie` tylko
  dla jednej partii. Ponad ~5 min → osobny tag i poza domyślnym przebiegiem (jak `40-odpornosc`).
- **`po-T6` sprzed 77** (Kowal z Cyberokiem „bez miejsca”) — 79b sprawdza na starcie.
- **Lista bramki może być długa** (kilkadziesiąt propozycji): grupowanie według mechanizmu, żeby
  MG decydował o mechanizmach, a wpisy szły za nimi.
- **Licencja** — opisy katalogu są tuż obok; strażnik `licensing.test.ts` (etap 73) ich nie
  pilnuje w dokumentach, więc przed każdym commitem macierzy `git diff` czytany pod kątem cytatów.

## Decyzje bramki

**Bramka MG 04.12.2026** (pięć paczek `AskUserQuestion` na starcie sesji 79c2, lista z końca
`chrom-macierz.md`). Wszystkie propozycje rekomendowane przyjęte; „nie” tylko przy G9 i przy
Dopalaczu dotyku (część G10).

| poz. | decyzja MG |
| ---- | ---------- |
| B1 / G1 | **tak, najwyższa OB** — pancerz z chromu nie dodaje warstwy; lokacja liczy najwyższą OB źródeł, uszkodzenie zjada wszystkie |
| B2 / G2 | **tak, z Wzmocnioną osłoną** — EMP nie losuje chromu z osłoniętej kończyny; rozstrzyga D2 (Edytor bólu gaśnie pod EMP) |
| B3 | **tak** — pudełko ręki / nogi biologicznej mieści jedną opcję z polem wpisu „w kończynie biologicznej” |
| B4 | **tak, pamięć po wpisie + Umiejętności** — Czip Umiejętności z inną Umiejętnością to nowy czip (UC znowu), inne czipy po samym wpisie |
| B5 | **tak** — System nasłuchowy +5 miejsc cyberaudio |
| B6 | **(c)** — gracz steruje dalej, MG dostaje pozycję „cyberpsychoza” w panelu decyzji i przejmuje, kiedy chce |
| B7 | **tak** — karta UC na karcie bez właściciela tylko dla MG |
| B8 | **(a)** — wybór Umiejętności w oknie Medyka i przy wkładaniu z plecaka, przed zapłatą; bez wyboru guzik nieaktywny |
| G3 | **tak, bez Akcji i bez guzika** — cyberbroń jest „w ręce” zawsze, gdy ręka jest pusta |
| G3a, G3b, G4 | **tak** (G3b: pistolet średni, 1 nabój, ukryty) |
| G5 | **tak, przed walką i w trakcie** — włączony w walce działa od następnego rzutu Inicjatywy; drugi dopalacz — odmowa montażu |
| G6 | **tak** |
| G7 | **(a)** — montaż jednej sztuki wolny, skutek od drugiej, znaczek „bez pary”; rozstrzyga D1 |
| G8 | **tak** |
| G9 | **nie** — Stelaż multioptyki i Stelaż na sztuczne ramiona zostają jak dziś |
| G10 | **sam Radar/Sonar** — Dopalacz dotyku zostaje opisem |
| G11 | **tylko Percepcja serwera** (skradanie, ukryte figury); w zwykłym Teście zostaje notka |
| G12 | **gaz = łzawiąca, usypiająca, biotoksyna i trucizna (w granacie, nie w pocisku) oraz dym** — kara dymu znika posiadaczowi Filtrów nosowych / Niezależnego zapasu powietrza (**zasada domowa**, potwierdzona osobnym pytaniem: dym w CP RED nie ma Testu) |
| G13 | **tak** |
| G14 | **tak, także NPC-Medyk za opłatą** (cena jak robocizna montażu, Test z jego karty) |
| G15 | **tak, z ukrytym Testem MG** wykrywacza kłamstw Analizatora stresu (AUD-03, M) |
| G16 | **SYN-12 teraz, w 79h** (wejście do Sieci wymaga Złączy interfejsu i deka); **REK-03 tak** (w 79e, przy broni wbudowanej) |
| G17 | **tak** |
| U1–U3 | **tak** |
| D3, D4, D5 | **zostają bez zmian** |

**Konfiguracje po bramce:** K07 (czipy — B4, B8, G17) przechodzi do 79d, K10 (nogi — G6, G7) do
79f; obie piszą się od razu w kształcie docelowym. 79c2 = K01–K04, K06, K09, K13, K15, K20 w stanie
dzisiejszym, z krokami, które bramka dopiero zmieni, dopisywanymi w podetapach doróbek.
