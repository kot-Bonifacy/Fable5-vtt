# Etap 66j — Scena przykładowa „Zakład ripperdoca” (zakupy chromu, operacje i dług u Maelstromu)

**Faza:** przed betą (zlecenie MG z 09.12 spoza planu) · **Wymaga etapów:** 66/66b/66e/66g/66h/66i
(wzorce scen, Sieć, zamki, pojemniki, chrom NPC-a we wzorcu), 77 (chrom u Medyka, półka
z asortymentu), 66h2 (płatne leczenie u NPC-a) · **Stan:** 🟨 zrobione 09.12 (wzorzec, portret,
testy, oględziny w Firefoksie), czeka na wdrożenie (bez migracji) i stół MG

## Skąd ten etap

MG (09.12): „dodaj nową przykładową scenę rozgrywającą się w zakładzie ripperdoca, który to poza
tym, że umożliwia tu przeprowadzanie zabiegów przez doświadczonego ripperdoca, to również prowadzi
sklep z cybernetyką na poziomie wojskowym.”

- Mapa: `C:\AI\materialy\mapy\Klinika.png` (1536 × 1024, bez siatki).
- Portret: `C:\AI\materialy\avatary\nowe\ripperdoc.jpeg`.

Odpowiedzi MG na pytania z początku sesji (09.12):

1. **Półka:** poziom 3 (Wojskowe), **a u Wróbel ma nie być już sprzedaży chromu**.
2. **Ceny:** katalogowe (100%).
3. **Obsada:** nikt poza ripperdokiem.
4. **Charakter:** usługa + hak — ripperdoc okazuje się zadłużonym u Maelstromu hazardzistą,
   a informacje można wydobyć netrunningiem z komputera.

## Co powstało

- **Portret 55** dopisany na koniec zestawu (`tools/art/sample-portraits.py --append`), tylko MG
  (jak każdy dopisany — twarz NPC-a sceny), kadr głowy i ramion.
- **Wzorzec `zaklad-ripperdoca`** (noc, widoczność dynamiczna, ciemno, siatka 64 px = 24 × 16
  kratek po 2 m, start na ulicy przed wejściem, bez ambientu):
  - **Doktor Kostka** (Bogusław Kostecki) — Medyk R9, Medycyna: Chirurgia 5, Farmaceutyki 2,
    Kriosystemy 2; Cybertechnika 9, Hazard 7. Chrom jak na portrecie: Sprzęg neuralny, Złącza
    interfejsu, prawe Cyberoko z Mikrooptyką, prawa cyberręka z dłonią z narzędziami i skanerem
    medycznym (Człowieczeństwo 30 z EMP 7). Ciężki pistolet, strzelba pod ladą, lekka kurtka
    kuloodporna. Przyjmuje pacjentów (`medicalService`), sklep „Kostka — chrom z demobilu”:
    `{ base: 0, categories: { cyberware: 3 } }`, `priceMul` 100, skup 50%, 600 ed na karcie.
    Stoi przy ladzie — gracz przed ladą ma go w zasięgu ręki (okno „🦾 Cyborgizacje…”,
    „🩺 Leczenie…”, „🤝 Wymiana…”).
  - **Sieć zakładu** (dwa wejścia: terminal recepcji na oczach Kostki i stanowisko w warsztacie):
    Hasło PT 6 → Plik: kartoteka PT 6 (dzieciaki Maelstromu z chromem „na poczet odsetek”) →
    Kamery PT 6 → Czarny LOD Skorpion (próbka: Osa) → **Plik: zakłady i weksle PT 8** (46 000 ed
    u bukmachera Maelstromu, termin w piątek — etykieta pliku to treść, którą widzi netrunner) →
    Obrona i drzwi PT 8 (ukryta wieżyczka poczekalni, drzwi wejściowe, drzwi magazynu).
  - **Skrzynia z demobilu** w magazynie (PT 15, klucz u Kostki): pancerz podskórny, wysuwana broń
    dystansowa, Kerenzikov — rata dla „Księgowego”. **Kasetka pod ladą** (ukryta): 350 ed.
  - Ściany: obrys budynku, drzwi wejściowe (otwarte, zamek PT 13 na noc, z Sieci), warsztat,
    przeszklone drzwi sali operacyjnej na skosie, łazienka, magazyn (zamknięty, PT 15, z Sieci).
    10 osłon, 34 światła (sala, warsztat, neon lady, gablota, wejście i ulica), 8 notatek MG
    (o co chodzi, usługi i ceny, Kostka, hak, Sieć, magazyn, sala operacyjna, strzelanina).
- **„Klinika weterynaryjna”: Doktor Wróbel bez sklepu.** Wzorzec stracił `merchant`
  i `system.assortment`; montaż z plecaka, wyjęcie, Oczyszczenie i terapia zostają (sklep do nich
  niepotrzebny). Notatka „Usługi i ceny” odsyła po gotowe wszczepy do Kostki.
- **E2E chromu dalej kupuje z półki Wróbel:** `openDoctorShelf` w `fixtures/chrom.ts` stawia jej
  ręką MG (`merchant:config`) sklep, który wzorzec miał do 09.12 — wołają go `buildChromeStart`
  (punkt `chrom-start`) i `t77-chrom-u-medyka`. Istniejący punkt `chrom-start` ma półkę w bazie.

## Rozstrzygnięcia bez pytań (09.12)

1. **„Doświadczony” = Medyk R9** (Wróbel ma R8); Chirurgia 5 to sufit (poziom 10).
2. **Kostka stoi przy ladzie, nie na krześle za nią** — lada na mapie ma 1,5 kratki głębokości,
   a okna Medyka i sklepu wymagają sąsiedniego pola (`reachMetresBetweenTokens`, 2 m).
3. **Dług łączy się z „Kryjówką Maelstromu”** — w kartotece Rosomaki Bolca i Jebkłykcie Złoma są
   z tego zakładu „na poczet odsetek”; scena działa też bez tamtej.
4. **Wieżyczka ukryta, bez obszaru straży** — sklep z wojskowym towarem się broni, ale nie strzela
   sam; „Trudniej” w notatce.
5. **Skup 50% i mało gotówki** — handlarz chromu odkupuje, ale za większy wszczep zapłaci „jutro”
   (hak); rabat z szantażu MG daje mnożnikiem ceny sklepu.
6. **Portret tylko MG** — jak wszystkie dopisane (`APPENDED_GM_ONLY`); gracze widzą twarz na
   figurze.
7. **Mapa publiczna** (`data/public/scenes/zaklad-ripperdoca/map.webp`), jak każda poprzednia.

## Kryteria ukończenia

- [x] Wzorzec w repo, czytelny w teście „każdy wzorzec z repo”, bez problemów CP RED; test
      `shared` (Kostka, sklep, Sieć z długiem za LOD-em, skrzynia) i serwera (próbka: braki,
      karta, sklep, skrzynia, gniazda, drzwi).
- [x] Portret 55 z kadrem, test zestawu.
- [x] Wróbel bez sklepu (wzorzec, test, notatka), E2E chromu z półką z fixture'a — `t77` 9/9.
- [x] Oględziny w Firefoksie (gracz) i Chromium (MG) — niżej.
- [ ] Stół MG: czy hak z długiem gra, ceny i skup.

## Oględziny (09.12)

Tymczasowy spec `99-zaklad` (nie w repo), instancja E2E od `po-T6` z `data/private`: MG
w **Chromium**, Iskra (Ola) w **Firefoksie**, 3/3; nakładka ścian, osłon i figur na PNG mapy
w scratchpadzie przed pierwszym przebiegiem.

1. MG: „Zakład ripperdoca” z „Przykładowych” **bez braków kompendium**. Karta Kostki: siedem
   wierszy chromu (oko i ręka w prawych pudełkach), Człowieczeństwo 30, Medycyna 5/2/2,
   Farmaceutyki Antybiotyk i Dynadetoks; skrzynia z trzema wszczepami, klucz u Kostki.
2. Gracz na ulicy: pierwszy przebieg — ulica prawie czarna (światła tylko w lewym rogu), dołożone
   pięć świateł ulicy; drugi — pas chodnika w neonach, wnętrze ciemne; w danych gracza bez notatek
   MG, `lockRule`, kasetki, wieżyczki ani „Księgowego”.
3. Iskra przed ladą: menu Kostki „Przyjrzyj się / Wymiana / Leczenie / Cyborgizacje”, okno
   „Cyborgizacje — Doktor Kostka” z półką 90 wszczepów (bez Borgizacji).

Na instancji E2E nie ma zestawu portretów (figura z inicjałem) — portret sprawdza test serwera
zestawu i kadr obejrzany na podglądzie krążka.
