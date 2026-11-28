# Etap 66g — Scena przykładowa „Sklep Piotrówny” (sklep z bronią, dziupla, dozbrajanie aut)

**Faza:** przed betą (zlecenie MG z 25.11 spoza planu) · **Wymaga etapów:** 66/66b/66e/66f (wzorce
scen, Sieć, zamki, strefy, pojemniki, sklep na karcie figury), 67 (salon aut), 68 (warsztat),
70 (obszar straży, „Włącz / Wyłącz w Sieci”), 72g („Reklamacja” — Piotrówna) · **Stan:** 🟨
zrobione 25.11 (format, wzorzec, testy, oględziny w Firefoksie), czeka na wdrożenie (bez
migracji) i stół MG

## Skąd ten etap

MG (25.11): „zbuduj na podstawie tej mapy nową przykładową scenę. Ma to być scena o nazwie
»Sklep Piotrównej«. Ma to być sklep z bronią i dziupla samochodowa. Sklep specjalizujący się
w dozbrajaniu aut. Sprzedawcą w nim ma być postać »Piotrówna«, którą można znaleźć w przykładowej
scenie »Reklamacja«; popraw jej tylko nieco statystyki i wyposażenie w tej scenie, ma być ona
inżynierem na 10 lvl-u”. Mapa: `C:\AI\materialy\mapy\Pawn_Shop-24x18.png` (1448×1086, 24×18
kratek).

## Decyzje MG z 25.11 (pytania na starcie i w trakcie)

1. **Charakter: baza handlowa** — spokojne miejsce zakupów i warsztatu, z hakami na zlecenia,
   także jako nagroda po „Reklamacji”.
2. **Asortyment: broń i dodatki, ulepszenia aut z naprawą, sprzedaż aut, pancerz i sprzęt.**
3. **Cztery namalowane auta na ulicy to tylko osłony** — auta do kupienia są w salonie Piotrówny.
4. **Obsada: Piotrówna, mechanik z „Reklamacji”, wieżyczki i kamery** (bez Sieci z plikami).
5. **Mapa może być publiczna** (`data/public/scenes/sklep-piotrowny/map.webp`).
6. **Nazwa „Sklep Piotrówny”** — odmiana spójna z „Reklamacją” („dziupla Piotrówny”).

## Co powstało

- **Format wzorca (CP RED):**
  - `system.fabrication` — przydział Twórcy Technika (`{ repair, upgrade, fabricate, invent }`):
    okno „Nowa postać” daje Rangę, ale nie rozdziela punktów. `readCpredTemplateNpcExtras` czyta
    go wyrozumiale (`readCpredFabrication`), `cpredTemplateNpcFinish` kładzie na kartę, a
    `cpredTemplateProblems` łapie krzywy przydział i przydział ponad Rangę (`cpredFabricationProblem`).
  - `system.ownGearHidden` — własna broń i pancerz handlarza poza półką: serwer zakłada `Merchant`
    z nakładką `hidden` na każdym wierszu karty (`cpredTemplateMerchantRows`), tak jak MG robi to
    ręką w oknie „Wymiana”. Bez tego strzelba Piotrówny stała na półce obok katalogu.
- **Wzorzec `sklep-piotrowny`** (wieczór, widoczność dynamiczna, ciemno, start przed wejściem,
  ambient „Ulica”):
  - **Piotrówna** — Technik R10, Twórca: Ulepszanie 10, Naprawa 6, Wytwarzanie 2, Wynajdywanie 2;
    Cechy podniesione względem „Reklamacji” (TECH 9, REF 7, INT 7, CHA 7, SW 7, SZ 6, BC 6, PW 45),
    Naprawa pojazdów 9, Naprawa broni 9, Handel 7; strzelba, ciężki pistolet, średnia kurtka
    kuloodporna; plecak: klucz do zbrojowni, guzik paniki, narzędzia, notes z numerami seryjnymi;
    6000 ed. Ten sam portret (34). Stoi przy kasie na kratce lady.
  - **Sklep „U Piotra — broń i tuning”**: otwarty, na wyciągnięcie ręki, także Między sesjami,
    cena 100%, skup 50%; asortyment `{ base: 0, categories: { weapon: 3, attachment: 3, armor: 3,
    gear: 3, vehicle: 3, vehicleUpgrade: 4 } }` (od 25.11 wieczorem, MG: wszystko Wojskowe, warsztat Czarny rynek) — półka 150 pozycji (wcześniej 171), salon i warsztat z naprawą.
  - **Gwint** — młody mechanik z „Reklamacji” (Technik R2, Naprawa 2 / Ulepszanie 2), przy aucie
    na parkingu, portret 10.
  - **Obrona (tylko automaty):** wieżyczka sufitowa w hali i wieżyczka nad parkingiem — na starcie
    wyłączone w Sieci (godziny otwarcia, guzik paniki = MG „⏻ Włącz w Sieci”); ukryta wieżyczka
    w zbrojowni (karabin szturmowy) — włączona. 5 kamer (2 ukryte). Obszary straży ukryte.
  - **Sieć sklepu „U Piotra”** (kasa na ladzie, komputer w biurze): Hasło PT 8 → Monitoring PT 8
    (5 kamer) → Czarny LOD (Skorpion / próbka: Osa) → Hasło PT 10 → Obrona PT 10 → Instalacje
    PT 10 (4 drzwi „Sterowane z Sieci”). Bez plików.
  - **Ściany z mapy:** 37 łańcuchów — obrys, sala narad, toaleta, zbrojownia (PT 17), magazyn,
    biuro (PT 13), tylne drzwi na korytarz do garażu dziupli (PT 15), wejście (PT 13, otwarte do
    zamknięcia), okna fasady, pancerna lada (bariera z pancerzem 10) i furtka za nią (`gate`),
    gablota, regały (zasłaniają figury).
  - Skrzynia z logo Militechu w zbrojowni (PT 15, klucz u Piotrówny: 2 karabiny szturmowe,
    bardzo ciężki pistolet), kasetka pod ladą (2500 ed), 8 osłon (4 auta, 3 regały, lada),
    25 świateł, 8 notatek MG (o co chodzi i „po Reklamacji”, handel, Piotrówna, Gwint, obrona,
    Sieć, zaplecze, haki na zlecenia).

## Rozstrzygnięcia bez pytań (25.11)

1. **„Inżynier na 10 lvl-u” to Technik Rangi 10** — inżyniera CP RED nie zna, Twórca to jego
   Zdolność. Przydział Twórcy pod dozbrajanie aut: Ulepszanie 10.
2. **Dziupla leży poza mapą, za tylnym korytarzem** — pas przed ladą to dywanik (nie schody),
   a garażu na mapie nie ma. Auta czekające na przeróbkę stoją na ulicy.
3. **Piotrówna stoi przy kasie na kratce lady** — lada ma kratkę szerokości, a zasięg sklepu to
   2 m: klient na dywaniku (x 15,5) i handlarka (x 16,5) są sąsiadami. Bariera lady biegnie po jej
   zachodniej krawędzi, furtka po szklanej przegrodzie.
4. **Małą Sieć dostały same urządzenia** — MG nie chciał Sieci z plikami, ale wieżyczki
   i kamery „do zhakowania” wymagają Architektury.
5. **Wszystkie figury Neutralne** — wejście drużyny nie zakłada walki z zauważenia (jak w 66f).
6. **Notatki MG odsunięte od figur** — pinezka ⚠️ „Obrona” przykryła wieżyczkę hali.

## Kryteria ukończenia

- [x] Format: przydział Twórcy i własne rzeczy handlarza poza półką, testy `shared` (odczyt,
      odmowy, problemy).
- [x] Serwer: karta z przydziałem przechodzi zapis, sklep z nakładką `hidden`, kanarek gracza.
- [x] Wzorzec w repo, czytelny w teście „każdy wzorzec z repo”, Architektura przechodzi walidację.
- [x] Oględziny w Firefoksie (gracz) i Chromium (MG) — niżej.
- [x] Stały E2E `46-wymiana/t66g-sklep-piotrowny` (25.11): lada, salon i warsztat z Nomadą.
- [x] Stały E2E `46-wymiana/t66g-sklep-piotrowny-tuning` (27.11): auto z salonu i komplet ulepszeń.
- [x] Stały E2E `46-wymiana/t66g-sklep-piotrowny-motocykl` (28.11): motocykl z salonu i jego warsztat.
- [ ] Stół MG: ceny i poziomy asortymentu, czy Ranga 10 nie za mocna na bazę handlową.

## Oględziny (25.11)

Tymczasowy spec `99-sklep` (nie w repo), instancja E2E od `po-T6` z `data/private`: MG w Chromium,
Iskra (Ola) w **Firefoksie**, 4/4:

1. MG: „Przykładowe” → „Sklep Piotrówny”, bez braków kompendium, figury na miejscach; ściany,
   lada, furtka i osłony trafiają w rysunek (też nakładka ścian na PNG w scratchpadzie).
2. Gracz przed wejściem: wieczór, neony, wnętrze za zamkniętymi drzwiami ciemne; bez ukrytej
   wieżyczki, kamer zaplecza, skrzyni i kasetki w danych gracza.
3. Iskra na dywaniku przed ladą → prawy klik w Piotrównę → „🤝 Wymiana…”: „U Piotra — broń
   i tuning · 2 m”, asortyment „Broń 4 · Dodatki do broni 4 · Pancerz 3 · Sprzęt 2 · Pojazdy 3 ·
   Ulepszenia pojazdów 4”, 171 pozycji „∞”, bez strzelby i kurtki Piotrówny.
4. Kasa na ladzie → Backdoor PT 8 → Kontrola Monitoringu: 5 kamer w pasku „Oczy i urządzenia”.

## Stały E2E (25.11, trzecia sesja)

`packages/e2e/specs/46-wymiana/t66g-sklep-piotrowny.spec.ts` (`@szybkie`, punkt `role-start`):
MG w Chromium, Koleina (Nomada, gracz Damian) w **Firefoksie**, 8/8 w 36 s.

1. MG dodaje scenę z „Przykładowych” (UI, bez braków kompendium); Piotrówna na kratce lady,
   sklep otwarty 100% / 50%, nakładka `hidden` na każdym wierszu jej karty.
2. Z ulicy: „U Piotra — broń i tuning” wyszarzony „Za daleko”.
3. Koleina klika siebie, podchodzi pod drzwi, otwiera je klamką, wchodzi i staje na dywaniku —
   **jedno kliknięcie na odcinek** (decyzja MG z tego testu, niżej); półka 150 pozycji bez
   rzeczy Piotrówny, salon 13 aut (bez poziomu 4), warsztat „Postać nie ma auta”.
4. Sprzedaż ciężkiego pistoletu (skup 50% = 500 ed) i kupno pistoletu maszynowego w jednej
   transakcji; ed obu kart.
5. MG: „Cena %” 80 na karcie Piotrówny — półka i salon taniej u gracza od razu.
6. „Włóczęga” z salonu za 5040 ed (drugie kliknięcie potwierdza).
7. „Wzmocniona konstrukcja” za 2400 ed (3000 × 80%), `upgradeId: reinforced`.
8. MG rozbija kadłub o 20 PUK; naprawa 800 ed (20 × 50 × 80%), PUK 70/70.

**Decyzja MG z tego testu (25.11):** marsz przerywa tylko figura drugiej strony (Wroga ↔
Przyjazna), Neutralne nigdy — wcześniej kamery, wieżyczka i Piotrówna wyłaniające się zza
regałów cięły drogę do lady na cztery kliknięcia. Umowa na górze `mapa`.

## Stały E2E: komplet ulepszeń (27.11)

Zlecenie MG (27.11): „wchodząca postać kupuje auto, a następnie to auto jest modyfikowane przez
Piotrównę poprzez wstawienie w nim wszystkich możliwych ulepszeń”.
`packages/e2e/specs/46-wymiana/t66g-sklep-piotrowny-tuning.spec.ts` (`@szybkie`, punkt `role-start`,
ok. 1,1 min): MG w Chromium, Koleina (Nomada, gracz Damian) w **Firefoksie**, 6/6. Wspólne kroki
obu specy sklepu (dodanie sceny, wejście do hali, okno „Wymiana”) siedzą w
`packages/e2e/fixtures/sklep-piotrowny.ts`.

**„Piotrówna modyfikuje” = warsztat przy jej ladzie** (`vehicle:upgrade-buy` z `merchantId`):
gracz płaci, ed idą do kasy Piotrówny, ulepszenie od razu siedzi w aucie. Montaż Technikiem
(TEC-18) się nie nadaje — działa tylko dla aut kart drużyny, raz na auto i tylko z progu Moto 1.

1. MG dodaje scenę; Koleina (200 000 ed) na chodniku.
2. Koleina wchodzi do hali i kupuje „Bastion” (SUV pancerny, 13 500 ed, `car-6`) — warsztat bez auta był wygaszony.
3. Warsztat do samochodu: **18 ofert** (bez zespolenia motocykla), nazwy i ceny pasma (3000 / 15 000),
   wyrzutnia rakiet i stanowisko ciężkiej broni wygaszone „wymaga Wzmocnionej konstrukcji”.
4. **19 montaży za 129 000 ed** — Wzmocniona konstrukcja najpierw (od razu otwiera ciężkie),
   Szyby kuloodporne dwa razy (grube), reszta po razie; po każdym: ed z karty Koleiny do kasy
   Piotrówny, wiersz w aucie, karta „Zakup — …” na czacie; „tylko raz” gaśnie z powodem,
   wielokrotne (Nitro, broń pokładowa, kolczatka, fotele, skrytki, zakwaterowanie) zostają do kupienia.
5. Auto po komplecie: PUK 70/70 (50 + 20), OB kadłuba 13, szyby 30 PW, 8 foteli — bryła
   z samochodu robi się furgonem (`car-6` 3×5 → `van-8` 3×7); karta postaci gracza pokazuje to samo.
6. MG w oknie pojazdu (z karty Koleiny): „Z ulepszeniami: PUK 70, fotele 8, OB kadłuba 13, szyby
   30 PW.”, 19 wierszy, bez ostrzeżenia „Brak broni w katalogu” (kompendium E2E zna broń stanowisk).

**Jazda tym autem w „Reklamacji”** (MG 27.11: „sprawdź, czy tym autem można jechać w przykładowej
scenie pościgu”) — kroki 7–9 tego samego specu (razem 9/9, ok. 52 s):

7. MG dodaje „Reklamację”, zdejmuje z drogi kombi z dziupli i stawia Bastion na jego miejscu
   (`chase:remove`, `chase:place`), Koleina za kierownicą: bryła 3×7 mieści się na środkowym pasie
   (pas ma 4 kratki), PUK 70/70, OB 13, szyby 30, Nitro 1, kolczatka i cztery stanowiska broni —
   u MG i u gracza tak samo.
8. Runda 1: Wyścig (MG rzuca za Koleinę), kokpit z Nitro, kolczatką i Manewrem, na pasku cztery
   bronie pokładowe (karabin bierze się do ręki). Gaz wygaszony — Bastion od startu jedzie
   z maksymalną prędkością (100 mil/h). Nitro + „Jedź” dobija do furgonu 5,5 m przed zderzakiem,
   „Taranuj” Pługiem z Nitro: 32 obr., furgon 50 → 31 PUK, Bastion bez szwanku.
9. Runda 2: „Zrzuć kolczatkę” (Akcja) i „Pas wyżej” + „Jedź” (Akcja Ruchu) — Bastion na górnym
   pasie, furgon 7 kratek przed nim na środkowym (bryły nie zachodzą), kolczatka na drodze.

Zmiana pasa liczy się po skosie, więc auto tuż za furgonem nie wyprzedzi go zwykłym zjazdem
(pyta o zderzenie) — to model etapu 72 (wyprzedzenie tuż przed zderzakiem to Gwałtowny skręt).
Poduszkowiec i Silniki AV-4 w pościgu nic nie robią (ulepszenia „opisowe”, `combat: false`).

Wyrocznią jest lista ulepszeń spisana w teście z podręcznika (s. 163–165), nie `CPRED_VEHICLE_UPGRADES`.
Zakwaterowanie w kompakcie bez Wzmocnionej konstrukcji to świadome uproszczenie
(`decyzje-i-uproszczenia.md`), nie błąd.

**Znaleziony i naprawiony błąd:** okno pojazdu MG otwarte z karty postaci było przycięte do okna
karty (`clip-path`) — przy 19 ulepszeniach „Zapisz” / „Anuluj” / „Usuń pojazd” leżały poza
oknem. `VehicleEditor` idzie teraz portalem do `body`; pułapka na górze `ui`.

## Stały E2E: motocykl w warsztacie (28.11)

Zlecenie MG (28.11): montaż uzbrojenia i wyposażenia w motocyklach z ich ograniczeniami (decyzje
w `decyzje-i-uproszczenia.md`, „Motocykl: uzbrojenie jak w podręczniku, jadący bez osłony”).
`packages/e2e/specs/46-wymiana/t66g-sklep-piotrowny-motocykl.spec.ts` (`@szybkie`, punkt
`role-start`, ok. 40 s, 3/3): Koleina w **Firefoksie** kupuje w salonie motocykl „Żądło”; warsztat
pokazuje 13 ofert z s. 163–165 (bez Wzmocnionej konstrukcji, rakiet, stanowiska, pługa, kolczatki
i Zakwaterowania), dopiski o braku osłony przy pancerzu i szybach, szyby wygaszone do kosza;
karabin, miotacz i pancerz wchodzą od razu, po koszu (układ `car-4`) — szyby. Osłonę w jeździe
i zrzucenie z taranu sprawdzają testy serwera (`chase-combat.test.ts`, `chase-ram.test.ts`).
