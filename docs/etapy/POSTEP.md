# Postęp prac

Aktualizowany na koniec każdej sesji. Statusy: ⬜ nierozpoczęty · 🟨 w toku · ✅ ukończony · ⛔ wycofany.

**Ten plik czytasz w całości na starcie każdej sesji, więc ma zostać krótki.** Szczegóły mieszkają
w plikach obok — czytaj je **na żądanie, nigdy rutynowo**:

| plik                               | co w nim                                                           | kiedy czytać                                           |
| ---------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------ |
| `umowy-kodu.md`                    | gdzie dopisuje się nową rzecz — sekcja na obszar, każda z indeksem | **zanim** dołożysz coś w danym obszarze                |
| `pulapki-dev.md`                   | pułapki, które kosztowały czas — sekcje o tych samych nazwach      | **zanim** zaczniesz szukać błędu w danym obszarze      |
| `zaleglosci.md`                    | otwarte zaległości (dług oględzin, drobne braki)                   | gdy odhaczasz zaległości albo ruszasz etap z tej listy |
| `poligon.md`                       | stan sceny testowej „Poligon bojowy" i procedura oględzin          | przed oględzinami w przeglądarce                       |
| `decyzje-i-uproszczenia.md`        | świadome odstępstwa od podręcznika — **to nie są zaległości**      | gdy coś wygląda na błąd w mechanice CP RED             |
| `POMYSLY.md`                       | pomysły spoza zakresu etapów                                       | gdy masz pomysł do zapisania albo szukasz drobiazgu    |
| `archiwum/tabela-etapow.md`        | pełna tabela etapów (numer, nazwa, status, data), wyprowadzona 18.09 | gdy chcesz wiedzieć, co kryje się pod numerem etapu    |
| `archiwum/od-czego-zaczac.md`      | pełne akapity o zamkniętych etapach, wyprowadzane stąd (10.09, 18.09) | gdy wracasz do świeżo zamkniętego etapu                |
| `archiwum/dziennik-sesji.md`       | pełne notatki starszych sesji                                      | gdy potrzebujesz szczegółu konkretnej sesji            |
| `archiwum/zamkniete-zaleglosci.md` | zamknięte zaległości z diagnozą i opisem naprawy                   | gdy wraca coś, co już raz naprawiono                   |
| `archiwum/uwagi-etapow.md`         | kolumna „Uwagi" z tabeli niżej (jedno zdanie na etap, do 28)       | gdy chcesz szybkie „co było w etapie N"                |

| stan         | etapy                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------- |
| ⬜ otwarty   | **84** Cyborgizacja: intuicyjne zakupy w Kompendium, sklepie i u Medyka (🟨 projekt 11.12, `etap-84-chrom-zakupy-ux.md`; **84a ✅ 12.12** `shared`, serwer i wzorzec Kostki; **84b ✅ 12.12** sklep ripperdoca, most „Wymiana” ↔ „🦾 Cyborgizacje…” i odnowione okno Medyka; **84c ✅ 12.12** Kompendium: filtry cyborgizacji, sortowanie `UC ↑`, `shortStats`, pełna `Mechanika`, robocizna, portfel i komunikaty; **84d ✅ 12.12** karta postaci: czipy i chrom w plecaku + skróty do Poradnika + fokus `itemId` w oknie Medyka; następny **84e** E2E i domknięcie); **83** Pies: towarzysz gracza sterowany ręką albo lokalnym modelem, cały VTT na Basalcie (🟨 projekt i pomiar silnika 11.12, `etap-83-pies-towarzysz-ai.md`; **83a 🟨 11.12** gateway na Basalcie, czeka na bramkę MG z polszczyzną i skasowanie starego modelu; **83b ✅ 11.12** pies w `shared`; **83c podzielony (MG): 83c1 ✅ 11.12** pies na serwerze, **83c2 ✅ 11.12** pies w kliencie; następny **83d** mózg psa w walce); **72** Przebudowa pościgu: prędkość, pasy ruchu i kokpit kierowcy (🟨 projekt 15.11, `etap-72-poscig-kokpit.md`; **72a ✅ 19.11** rdzeń w `shared`, **72b1 ✅ 19.11** serwer nowej jazdy z migracją `20261119200000_chase_speed_lanes`, **72b2 ✅ 20.11** grupa „Pojazd” w belce i bieżnia, **72c ✅ 20.11** Wyścig, **72d1 ✅ 20.11** belka w pełnym kształcie z migracją `20261120200000_chase_swerve_round`, **72d2 ✅ 20.11** mapa kokpitu, **72e ✅ 20.11** autopilot aut NPC-ów z migracją `20261120230000_chase_intent_gap`, **72f1 ✅ 20.11** kreator: pasy, prędkość startowa, goni / ucieka, zamiar, wzorzec i paczki, **72f2 ✅ 21.11** okno „Pościg” z migracją `20261121100000_chase_start_speed`, **72f3 ✅ 21.11** plan rund (bez migracji), **72g1 ✅ 21.11** nowa scena przykładowa pościgu „Reklamacja” (`etap-72g-reklamacja.md`) rozegrana w przeglądarce, **72g2 ✅ 21.11** stały E2E `t72g-reklamacja`, sprzątanie starego kodu jazdy, decyzje MG z rozegrania — **wszystkie podetapy zrobione, wdrożone 21.11, czeka na stół MG**); **73** Parafraza zdań podręcznika w reszcie kodu (⬜ decyzja MG 18.11, ~535 ciągów, plik etapu do napisania); **70** Przebudowa netrunningu: okno jednego piętra i przejęte urządzenia na mapie (🟨 zrobione 12–14.11, `etap-70-siec-przebudowa.md`: **70a** okno jednego piętra, **70b** przejęta wieżyczka i kamera, **70c** dron, oczy, pasek, **70d** obszar straży, Sieć ze sceny wg rodzaju, okienko strefy, **70e** automat LOD-u i Demona z hamulcem, **70f ✅ 14.11** wzorce 66b/66e pod nowe reguły i rozegranie; czeka na wdrożenie (70d z migracją `20261113180000_net_scene_installations`) i stół MG); **69** Lewa belka bez ramek (🟨 zrobione 11.11, czeka na wdrożenie i oględziny MG przy stole); **68** Warsztat: ulepszenia auta za ed i naprawa (🟨 zrobione 06.11, czeka na wdrożenie i oględziny MG przy stole); **67** Zakup pojazdu (🟨 zrobione 06.11, czeka na wdrożenie i oględziny MG przy stole); **66j** Scena przykładowa „Zakład ripperdoca” (🟨 zrobione 09.12, `etap-66j-zaklad-ripperdoca.md`, czeka na wdrożenie i stół MG); **66i** Scena przykładowa „Kryjówka Maelstromu” (🟨 zrobione 09.12, `etap-66i-kryjowka-maelstromu.md`, czeka na wdrożenie i stół MG); **66h** Scena przykładowa „Klinika weterynaryjna” i plan testów leczenia (🟨 **66h1 ✅ 28.11** scena + plan, **66h2 ✅ 28.11** płatne leczenie u NPC-a, `etap-66h-klinika-weterynaryjna.md`; 66h3 stałe E2E otwarte); **66g** Scena przykładowa „Sklep Piotrówny” (🟨 zrobione 25.11, `etap-66g-sklep-piotrowny.md`, czeka na wdrożenie i stół MG); **66f** Scena przykładowa „Hacienda Malcolma” (🟨 zrobione 24.11, `etap-66f-hacienda-malcolma.md`, czeka na wdrożenie i stół MG); **66e** Scena przykładowa „Po zamknięciu” (🟨 zrobione 07.11, obejrzane w Firefoksie; rozegrana w przeglądarce do końca 07.11 — znaleziska w `zaleglosci.md` (27; pkt 18 i 19 nie, decyzja MG; 13 naprawionych 07.11); czeka na naprawę reszty, stół MG i wdrożenie); **66** Sceny przykładowe (🟨 zrobione 31.10, czeka na oględziny MG przy stole i wdrożenie; **66b** „Fabryka dronów” 🟨 zrobione 31.10, tak samo (netrunner obejrzany w przeglądarce 07.11, poprawki czekają na wdrożenie)); **65** Scena pościgu i walka pojazdów (🟨 65a–65e ✅ 30–31.10, czeka na oględziny MG przy stole); **62** Sieć ze sceny (🟨 zrobione, czeka na oględziny MG na VPS po wdrożeniu); **61** Skradanie się (🟨 zrobione, czeka na słowo MG o rozstrzygnięciach); **28** Wdrożenie na VPS (🟨 działa na `https://vtt.tatanga.eu` z botami od 18.10; zostały off-site, utwardzenie, monitoring); **43b**, **43c** (UI walki); **60** Czytelny czat (zlecenie MG z 24.10; 🟨 60a–60c ✅, czeka na oględziny MG z pierwszego kryterium); T10; refaktoryzacja odłożona (MG 18.10) |
| ✅ ukończone | 01–11, 13–20b, 23a–27f, 27h–27l, 29a–30d, 31–35, 37–42c, 43a, 44a–44d, 45, 46a1, 46a2, 46c1, 46c2, 46b1, 46b2, 47a, 47b, 48a, 48b, 48c, 49a, 49b, 50a, 50b, 50c, 51, 52, 53, 54, 55, 56, 57 (57a–57c), 58 (58a–58d), 59 (59a–59c), 63 (63a–63b; 63c wycofane 29.10), 64 (64a–64c), 71 (71a–71h2), 74 (74a–74b), 75 (75a–75d), 76 (76a–76d), 77 (77a–77d), 78 (78a–78b), 79 (79a–79z), 80 (80a–80b), 81, 82 (ostatni zamknięty: 82, 2026-12-10, niewdrożony) |
| ⛔ wycofane  | 12, 21, 22 (głos), 27g (wydajność), 36 (makra), 66c i 66d (wzorce pościgu skasowane 21.11, MG — zastąpiła je „Reklamacja” z 72g1); 27, 29, 30, 38 rozdzielone na etapy literowane |

Pełna tabela z nazwami i datami: `archiwum/tabela-etapow.md`.

## Od czego zacząć

**Cyborgizacja: intuicyjne zakupy w Kompendium, sklepie i u Medyka (etap 84, zlecenie MG z 11.12)
— 🟨 84a–84d ✅ 12.12 (bez migracji, niewdrożony).** Plik `etap-84-chrom-zakupy-ux.md`. **84a ✅ 12.12:**
reguły w `shared` (`chromefit.ts`: brudny chrom → `dirtyFoundation`, `bioLimb` w „Wymaga” i `fits`,
`missingBuiltIn` i dopiski `builtIn` po cechach; `cyberware.ts`: `MISSING_FOUNDATION` bez tautologii;
`chromeclinic.ts`: Człowieczeństwo/EMP, wolne gniazda w `CpredChromeSlotChoice`, `slotsProvided` /
`slotCost`, `canBuyToGear`, `pairedWarning`, `missingFoundationIds`/`foundationInGear`, `merchantId` /
`buyBackPct`, rabat Fixera na `Z półki`, `cpredChromeBill(..., { toGear })`), serwer
(`realtime/chrome-clinic.ts`: nowe pola oferty, zakup czipu „Bez operacji” z półki do plecaka,
rabat Fixera i zużycie `haggle`/`counterHaggle` wyłącznie przy `Z półki` — także po nieudanym Teście
montażu) i `ownGearHidden: true` u Doktora Kostki (`zaklad-ripperdoca/scene.json`). **84b ✅ 12.12:**
dwuklik na ripperdocu otwierający od razu `🦾 Cyborgizacje…` (zawsze przy asortymencie wyłącznie
`cyberware` albo pustej półce „Wymiany”), most `MerchantPane` ↔ `ChromeClinicWindow` (oba okna
zostają otwarte), `ItemInfoPopover` (brudny chrom + `ChromeFitLine` z `builtIn` + robocizna),
`MerchantSection` MG (osobny licznik chromu i ostrzeżenie przy zdalnym / między sesjami),
`CounterHaggle` z `onlyBuyDiscount`, odnowione okno `ChromeClinicWindow` (~35 rem, `WindowResizeGrip`,
4 stałe + dynamiczne `Oczyszczenie`/`Z ciała`, `Kup do plecaka`, `Ukryj zablokowane`, sortowanie,
Człowieczeństwo/EMP, gniazda, ryzyko porażki, notka parowania, skrót do brakującej podstawy,
przejście `podstawa → opcje`, `?` do Poradnika). **84c ✅ 12.12:** Kompendium (`ChromeCatalogFilterBar`
z kompaktowym `<select>` rodzin, `Podstawy`, `Pasuje do postaci` i `? Poradnik`; sortowanie `UC ↑`/`↓`
z `cpredCyberwareUcStat`; bogatsze `shortCyberwareStats` w `.compendium-row-meta`; pełny wiersz
`Mechanika` z `cpredDescribeCyberwareMechanics` w `shared/chromemechanics.ts`; poprawione dymki
`Montaż`, `Utrata człowieczeństwa` i `Do tego`; kwota robocizny pod `Kup do Wyposażenia`; saldo
`Portfel: X ed` i wyszarzanie płatnych przycisków przy braku ed dla obu ról; blokada poziomu sklepu
przy `+` na sylwetce przez `spotBlockedMinTier`; sprzątanie starych tekstów w `CompendiumPanel`,
`CyberwareBody` i `socket.ts`). **84d ✅ 12.12:** karta postaci (`chrome-backpack-ui.ts` +
`BackpackChrome.tsx` w `GearTab` i `ChromePage`): czipy „Bez operacji” z `Włóż do Gniazda` wprost
z karty (z `ChipSkillPicker` dla pustych Czipów Umiejętności, etykietą `Nagrana:` dla nagranych;
wyszarzone z powodem u gracza przy braku Sprzęgu/Gniazda, aktywne u MG), pasek `W plecaku (czeka na
montaż)` nad sylwetką na zakładce „Cyborgizacje”, `Wszczep u Medyka…` i `Oczyść u Medyka…` w obu
zakładkach z pre-selekcją `focus.itemId` w `ChromeClinicWindow` (a u MG bez Medyka `W Kompendium →`)
oraz `? Poradnik` przy pulach Człowieczeństwa. Umowy na górze `postac`, `ui` i `karta`. **Następny:
84e** (stałe E2E `54-cyborgizacje/t84-chrom-zakupy`, dostosowanie `54-cyborgizacje` i domknięcie 84).

**Pies — towarzysz gracza, ręką albo modelem; cały VTT na Basalcie (etap 83, zlecenie MG
z 11.12) — 🟨 83a zrobione 11.12, czeka na bramkę MG.** Plik `etap-83-pies-towarzysz-ai.md`.
**Gateway stoi na Basalcie** (`GATEWAY_ENGINE=basalt` w `ai-gateway/.env`, decyzja MG „od razu”;
powrót na 27B — `GATEWAY_ENGINE=llama`): konfigurację silnika pisze gateway, limit ekspertów
w RAM-ie 8 GiB (bez niego suita E2E traciła instancję), filtr pisma, próbkowanie NPC-ów
0,6 / 0,8 / 1,5 z migracją danych botów (umowa na górze `boty`, pułapki tamże). **Bramka MG:**
polszczyzna Qwen4 dalej z potknięciami (pojedyncze anglicyzmy, odmiana) — MG czyta wypowiedzi
przy stole; dopiero po jego „tak” kasujemy `C:/AI/llm/models/Qwen3.8-27B-UD-Q3_K_XL.gguf`
i `C:/AI/llm/llama-prism/`. Przy 83a doszły **portrety psów** Avatar 56–57 (tylko MG) do puli
każdej kampanii — fala `wave` w zestawie, migracja `20261211100000_campaign_sample_portrait_wave`;
**przy wdrożeniu** jadą z obrazem serwera. **83b ✅ 11.12 (bez migracji):** pies w zasadach —
rdzeń `shared/creatures/` (charakter, rozkazy z czatu, słownik głosu, odruch) i
`systems/cpred/animals.ts` (karta z polem `creature`, Kły `natural.fangs`, wpis „Pies bojowy”
w kategorii `animal` za 10 000 ed, Test rozkazu, węch, blokady `ANIMAL_*`); liczby przyjęte na
bramce MG, zasady domowe na górze `decyzje-i-uproszczenia.md`, umowy na górze `postac` i `atak`.
**83c1 ✅ 11.12 (bez migracji):** pies na serwerze — `animal:buy` (Kompendium i lada
z kategorią „Zwierzęta”, imię i charakter w żądaniu, jeden na postać, figura obok kupującego),
`animal:voice` (wiersz czatu `animal`, tekst tylko ze słownika), `animal:temperament` (MG),
blokady `ANIMAL_*` na ~20 ścieżkach, pies pominięty jako „postać gracza” (umowy na górze
`postac` i `czat`). Decyzje MG: portret nadaje MG, karta psa uproszczona, imię gracz /
charakter MG, w belce 3 ikony + rozwijane, poziom 4 z ceny.
**83c2 ✅ 11.12 (bez migracji):** pies w kliencie — półka „Zwierzęta” (gracz ją widzi przy sklepie
od poziomu 4) i lada hodowcy z ofertą `AnimalOffer` i oknem „Nowy pies” (imię, charakter, zapłata),
wiersz czatu `animal` i dymek nad figurą (`CreatureBubbles`), rządek „Głos” w belce
(`HudAnimal.tsx`), uproszczona karta psa (`AnimalPage`), Kły z własną sylwetką, zdania odmów
`animalRefusalText`, „moja postać” bez psa (`creature-cards.ts`). Umowy na górze `ui`, `czat`,
`postac`. Wiersz „Sterowanie” przeniesiony do 83d (MG). **Następny: 83d** (mózg psa w walce).

**Atak poza walką zakłada starcie (etap 82, zlecenie MG z 10.12) — ✅ 10.12, niewdrożony, bez
migracji.** Pytanie MG: Śmiertelnie Ranna Mama Rdza trafiana poza trybem turowym nie umiera —
zgodne z RAW (śmierć tylko z Testu Przeżywalności w Turze), ale poza walką Tur nie było. Teraz
atak na figurę zakłada „Przed walką” (pasek MG „Atak poza walką”), gracz czeka na decyzję MG
także z bronią, Neutralny trafiony staje się Wrogiem. Umowa na górze `tura`, decyzje na górze
`decyzje-i-uproszczenia.md`. Czeka na wdrożenie i stół MG.

**Poradnik pod „?” (etap 81, zlecenie MG z 10.12) — ✅ 10.12, niewdrożony, bez migracji.** Okno
„?” nazywa się „Poradnik” i ma zakładki „Cyborgizacja” (pięć podstaw na sylwetce ze stanem
postaci z karty i odsyłaczem do Kompendium, droga wszczepu, gniazda, rodziny bez podstawy,
Człowieczeństwo) i „Skróty klawiszowe”. Umowa na górze `ui`, E2E `54-cyborgizacje/t81-poradnik`,
plik `etap-81-poradnik-cyborgizacji.md`. Czeka na wdrożenie i oko MG.

**Osłony gracza tylko pod kursorem (zlecenie MG z 10.12) — zrobione 10.12, niewdrożone, bez
migracji.** Gracz widzi osłonę, póki kursor nad nią stoi, i 5 s po zejściu; MG zawsze. Umowa na
górze `mapa`, E2E `50-przegladarki/t8c-oslony-pod-kursorem`. Czeka na wdrożenie i stół MG.

**Scena przykładowa „Zakład ripperdoca” (etap 66j, zlecenie MG z 09.12) — 🟨 zrobione 09.12,
niewdrożona, bez migracji.** Doktor Kostka (Medyk R9) sam przy ladzie: operacje, leczenie, terapia
i sklep z chromem do poziomu 3 (Wojskowe) po cenie katalogowej; hak — dług 46 000 ed u bukmachera
Maelstromu, czytelny z Sieci zakładu (plik za Czarnym LOD-em). **Doktor Wróbel („Klinika
weterynaryjna”) od 09.12 nie sprzedaje chromu** (decyzja MG); E2E chromu stawia jej dawną półkę
z fixture'a (`openDoctorShelf`, umowa na górze `postac`). Portret 55 (tylko MG) jedzie przy
wdrożeniu z obrazem serwera. Czeka na stół MG.

**Scena przykładowa „Kryjówka Maelstromu” (etap 66i, zlecenie MG z 09.12) — 🟨 zrobione 09.12,
niewdrożona, bez migracji.** Mama Rdza (Solo R6) w biurze w prawym górnym rogu, Bolec i Głośnik pod
drzwiami, Złom i netrunnerka Szpila w środku, skrzynka kurierska Arasaki z Sandevistanem, Sieć
kryjówki. Wzorzec umie teraz chrom (`system.cyberware`), cyberdek z Programami (`system.cyberdeck`)
i Zmysł Walki Solo (`system.combatAwareness`), a skrzynia wzorca — wszczep; umowa na górze `mapa`.
Portrety 50–54 (tylko MG) dopisane skryptem `--append`. **Przy wdrożeniu** jadą z obrazem serwera
(`packages/server/assets/sample-portraits`). Czeka na stół MG.

**Chrom wycięty w terenie (etap 80, zlecenie MG z 09.12) — ✅ 09.12 (80a–80b), niewdrożony, bez
migracji.** W oknie Przeszukania ciała NPC-a (leży albo nie żyje) pod łupem stoi „Chrom w ciele”
z „🔪 Wytnij”: Test WOLA + Koncentracja o PT montażu (zasada domowa — czy czyn nie jest dla postaci
zbyt brutalny), tylko poza walką, porażka zamyka to ciało tej postaci (`harvestTried`). Wycięty
wszczep jest **brudny** (`dirty`, nóż na kaflu): nie wszczepi się, handlarz daje połowę, a czyści
go Medyk szóstą usługą okna „Oczyszczenie” (TECHNIKA + Cyberinżynieria, porażka niszczy). Decyzje
na górze `decyzje-i-uproszczenia.md`, umowy na górze `postac` i `ekwipunek`, E2E
`54-cyborgizacje/t80-wyciecie`. Plik `etap-80-chrom-wyciety-w-terenie.md`.

**Weryfikacja chromu (etap 79, zlecenie MG z 04.12) — ✅ 09.12 (79a–79z), niewdrożona;
jedna migracja `20261205100000_character_held_owner` (79d2).** Każdy z 96 wpisów katalogu ma ocenę
w `chrom-macierz.md` („Podsumowanie po etapie 79”: ✅ 54, 🟡 3, 📝 2, 📜 37, ⚠️ 0), zatwierdzone
na bramce działa na serwerze: ręka biologiczna, pamięć czipów, „Przejmij / Oddaj”, cyberbroń
i broń wbudowana jako wiersze `chrome:`, tarcza z ręki, Cyberdek, Sandevistan, Rolki, pary,
pancerz z chromu, EMP gaszące chrom (z nazwami w przypomnieniu tury od 79z), Radar/Sonar, słuch,
gaz, Sieć wymaga Złączy, schowek w ciele i chrom z ciała. Co z tego jest zasadą domową albo
uproszczeniem — sekcje 79d1–79h2 i „Rewizja decyzji o chromie” na górze
`decyzje-i-uproszczenia.md`; umowy — sekcje `postac`, `atak`, `ekwipunek`, `mapa`, `siec`.
**Przy wdrożeniu skopiuj na VPS `data/private/cpred/compendium/cyberware.json`** (nowe pola
z `parse-manual.py`) i `cyberware-icons.json` (76b). E2E: punkt `chrom-start`, pętla
`t79-katalog`, konfiguracje `54-cyborgizacje/t79-k*` i `t79-h1-zmysly`; T79 ✅ w `testy.md`.
Pełny akapit z 79h2: `archiwum/od-czego-zaczac.md`.

**Chrom: dopasowanie przed zakupem (etap 78, zlecenie MG z 04.12) — ✅ 04.12 (78a–78b),
niewdrożone, bez migracji.** Karta wpisu chromu w Kompendium ma nad rzędem zakupu linię „✓/⚠
<postać>: …” z odsyłaczem do podstawy („Cyberręka →”), lista — znaczek ✓/⚠ przy opcjach; gracz
bez podstawy kupuje dopiero drugim kliknięciem „Kup mimo to” (MG od razu), a podstawa
w Wyposażeniu liczy się jak wszczepiona. Werdykt i zdania liczy `shared` (`chromefit.ts`), UI to
`ChromeFit.tsx` + `useBuyTarget` (umowy na górze `postac`). E2E: ostatni krok `t77-chrom-u-medyka`.

**Chrom u Medyka (etap 77, zlecenie MG z 03.12) — ✅ 04.12 (77a–77d), niewdrożone, bez migracji.**
Gracz kupuje chrom w Kompendium do Wyposażenia, a wszczepia, wyjmuje i leczy terapią wyłącznie
u Medyka z Chirurgią stojąc obok jego figury: okno „🦾 Cyborgizacje…” (`chrome:offer` /
`chrome:operate`), Testy z karty Medyka, pieniądze na jego kartę; Medyk gracza zatwierdza
„Operuję”. Półkę chromu do poziomu 3 po cenie katalogowej ma od 09.12 **Doktor Kostka**
(„Zakład ripperdoca”, 66j); Doktor Wróbel do 09.12, dziś już nie. Umowy na górze `postac` (także kształt Medyka-NPC-a we wzorcu)
i `ekwipunek`; E2E `54-cyborgizacje/t77-chrom-u-medyka`, T6a 6.3 i `t76` przepięte. **Punkty
`po-T6a` / `po-T6` są sprzed 77** (decyzja MG, `zaleglosci.md`). Pełny akapit z 77c:
`archiwum/od-czego-zaczac.md`.

**Przebudowa pościgu (etap 72, zlecenie MG z 15.11) — wszystkie podetapy zrobione (72a–72g2,
19–21.11); czeka na wdrożenie i stół MG** (otwarte kryteria: balans „Reklamacji” i oględziny
przy stole). Stary model jazdy (dryf, budżet `Ruch / 4`, pęd) jest usunięty także z `shared`. **Jedyna scena przykładowa pościgu to „Reklamacja”**
(`data/public/scenes/reklamacja/`, decyzja MG 21.11: „Ostatni zjazd” i „Zastaw” skasowane):
drużyna kombi z dziupli goni furgon Militechu ze skutą Piotrówną, radiowóz NCPD z planu rund;
stałe E2E `48-poscig/t72g-reklamacja` (Wyścig, kolczatka, plan, autopilot) i `t72g-reklamacja-walka` (szyba, taran z Nitro, kierowca pada; dwoje graczy) — punkt `role-start`, Nomada Koleina za kierownicą.
Plik `etap-72-poscig-kokpit.md`. **Serwer jeździ nowym modelem**
(`realtime/chase-drive.ts`, umowa na górze `mapa`): auto ma prędkość trwającą między turami i pas,
rusza się raz na rundę w turze kierowcy (`vehicle:drive` — gaz +50 / hamulec −100 mil/h, pas
o jeden, „Jedź”), a bez „Jedź” jedzie samo na koniec tury. Na początku rundy kadr sztywno stawia
auto drużyny na 30% od tyłu (albo od przodu przy „Drużyna ucieka” z kreatora i zakładki
„Pościg”, `chaseRole: 'flee'`), auta bez tury jadą od razu, a to, co wyjechało za krawędź, odpada; prędkość pościgu i suma
przesunięć idą do klientów w widoku sceny (`emitSceneView`), a droga przeskakuje razem z autami.
**Kierowca prowadzi z grupy „Pojazd” w lewej belce** (`HudVehicle.tsx`, umowa na górze `ui`):
kafel auta z grafiką modelu (klik — panel auta: fotele, kadłub), decyzje kierowcy wierszem pod
kaflem (przeszkoda: Gwałtowny skręt / Nagłe zatrzymanie / Taranuj; wezwanie do Manewru;
zderzenie po „Jedź”), „Po ruchu” z dystansem do celu, krzyżak, „Jedź” i rządek ikon Nitro /
Manewr (szuflada) / Kolczatka / Silnik. Menu auta w walce u gracza nie ma już akcji (MG — ma).
Udany Gwałtowny skręt daje w tej rundzie zjazd o dwa pasy; auto o prędkości 0 stoi na drodze
jak przeszkoda (umowa na górze `mapa`); kierowca nie liczy metrów (umowa na górze `tura`).
MG ma ten sam kokpit przy zaznaczonym kierowcy-NPC-u. **Na mapie** (umowa na górze `mapa`): kierowca
widzi ducha auta po „Jedź”, pas docelowy i miarkę do celu (`chaseStore.ghost`, tylko u niego),
każde auto ma prędkość drugą linią podpisu, przeszkoda — „N m · za N tur” od auta patrzącego
(`chase-map-notes.ts`), a auta, figury w fotelach, przeszkody i droga dojeżdżają płynnie
(~0,6 s, najazd kadru ~0,8 s). Za kierownicą w walce belka chowa portret (MG, 900 px). Obok „Jedź” stoi **„Mistrz prostej”** (zasada domowa 21.11: cała tura za brak Wyścigu w następnej rundzie, `vehicle:straight`). Kierowca jadącego auta bez złącz strzela i rzuca z karą −1 (jednoręczna) / −4 (dwuręczna), wręcz i broń pokładowa bez kary (zasada domowa 21.11, `decyzje-i-uproszczenia.md`).
**Auta NPC-ów jadą same z zamiarem** (`realtime/chase-autopilot.ts`, umowa na górze `mapa`):
MG wybiera w menu auta „Zamiar” (Ręcznie, Uciekaj, Goń / Trzymaj dystans / Taranuj / Blokuj
auto X), w turze kierowcy-NPC-a kokpit MG ma plan autopilota wybrany z góry („Autopilot”
zamiast „Po ruchu”, duch na mapie), a **bez „Jedź” auto jedzie planem na koniec tury**.
Zamiaru gracze nie widzą. **Okno „Pościg” MG** (`ChaseWindow.tsx`, umowa na górze `mapa`;
ikona prędkościomierza na pasku narzędzi sceny pościgu; pierwsze otwarcie po lewej, za belką): runda, „Kadr trzyma się” (`chase:anchor`),
goni / ucieka, „Autopilot”; auta od czoła z polem prędkości (`chase:set-speed` — w walce prędkość,
przed walką własna prędkość startowa `SceneVehicle.startSpeed`), posiłki z pasem, stroną kadru
i prędkością (`chase:restore`), **przeszkody wyłącznie z okna** — pas i odległość przed autem,
zawsze w kadrze (klik w drogę zniknął).
**Plan rund** (`realtime/chase-plan.ts`, `shared/chase-plan.ts`, umowa na górze `mapa`): MG
wpisuje „runda N → posiłki / przeszkoda / Manewr na wezwanie / notatka” w oknie „Pościg” albo
w kroku „Plan” kreatora (`chase:plan`, `Scene.chasePlan`); na początku rundy serwer pyta kartą
czatu `chaseplan` **tylko dla MG**, którą panel decyzji pokazuje od razu („Wypuść / Odłóż o rundę
/ Pomiń”), a **runda nie stoi**; bez odpowiedzi zdarzenie czeka dalej. Nowa walka zaczyna plan od
nowa; wzorzec zna `chase.plan` (auta kluczami), paczka niesie plan bez stanu.
**Kreator i zakładka „Pościg” bez tempa** (`ChaseSetup.tsx`, umowa na górze `mapa`): „Liczba
pasów” (na Neonowej ulicy zablokowana — 3 namalowane; na własnej mapie z szerokości jezdni,
linie pasów na mapie przy edycji), „Prędkość startowa” w mil/h, „Drużyna goni / ucieka”, zamiar
przy aucie NPC-a w kroku „Auta”; auta stoją zawsze na środkach pasów. Wzorzec zna `chase.lanes`,
`chase.role` i `vehicles[].intent`, paczka — pasy, rolę, kadr, autopilota i zamiary (umowa `kopie`).
**Na początku każdej rundy kierowcy rzucają Wyścig**
(`realtime/chase-race.ts`, umowa na górze `mapa`): NPC-e od serwera jedną kartą czatu
`chaserace`, gracz kubkiem na wezwanie, a **runda stoi bez tury** (pas: „🏁 Wyścig — czekam
na: …”), aż rzuci; MG rzuca za gracza albo pomija go (karta, panel decyzji, „Następna tura”).
Zryw dolicza się do „Jedź”; słaby kierowca z pełną kartą (próg z Moto, NOM-03 ✅) oblewając traci
kontrolę. Testy z dwoma kierowcami, które nie są o Wyścigu, pomijają go drugim `combat:next`
(pułapka na górze `mapa`). Figury piesze i dym na jezdni zostają w tyle z drogą i znikają graczom za tylną krawędzią (`chase-roadside.ts`, 28.11). Wbudowana droga jest jedna: Neonowa ulica (3 pasy). E2E: cały `48-poscig` zielony (46/46 od 27.11 — z `t72g-reklamacja-walka` i naprawą kubka inicjatywy).

**Zakładka „Cyborgizacje” (etap 76, zlecenie MG z 02.12) — ✅ 03.12 (76a–76d), niewdrożone, bez migracji.**
Karta pokazuje chrom oknami części ciała wokół sylwetki (kratki z ikoną i krótką nazwą, „+”
montujące w to miejsce, panel szczegółów z opisem z Kompendium), tabeli nie ma (umowy na górze
`postac` i `karta`). **Przy wdrożeniu skopiuj na VPS `data/private/cpred/cyberware-icons.json`**
(poza gitem; bez niego ikony idą z pól wpisu). E2E `54-cyborgizacje/t76-sylwetka` (`@szybkie`, `po-T6`).
Plik etapu `etap-76-cyborgizacje-sylwetka.md`, rzeczy poza zakresem w `POMYSLY.md` (03.12).

**Klinika weterynaryjna (etap 66h, zlecenie MG z 28.11) — 66h1 i 66h2 zrobione 28.11, niewdrożone.**
Scena przykładowa `data/public/scenes/klinika-weterynaryjna/` (Doktor Wróbel Medyk R8, ranny
Kolec na stole, depozyt broni, bez Sieci) i plan testów leczenia (30 kroków) w pliku etapu.
**Płatne leczenie u NPC-a działa** (umowa na górze `ekwipunek`): karta NPC-a z `medicalService`
(u MG „Przyjmuje pacjentów” w panelu „Leczenie”, we wzorcu `system.medicalService`), gracz przy
figurze → „🩺 Leczenie…” → zabiegi z PT do odznaczenia i nocleg, cena = próg najwyższego PT (s. 225),
zapłata z góry bez zwrotów, Testy rzuca serwer z karty lekarza. **Następne: 66h3** — stałe E2E
`49-leczenie/t66h-*` wg macierzy w pliku etapu (wzór przebiegu: `99-klinika/leczenie.spec.ts`).
Bliźniak kliniki od 29.11: **płatna naprawa u technika-NPC-a** (`repairService`, „🔧 Naprawa…”,
Piotrówna przyjmuje; umowa na górze `ekwipunek`), niewdrożona.
Od 29.11 **„Resetuj” przy scenie ze wzorca** wstawia ją od nowa i kasuje karty, sklepy, auta
i Sieć starej kopii (`scene:reset`, umowa na górze `mapa`), niewdrożone (migracja).
Od 29.11 **cel w ciemności daje −4, w półmroku −1 do ataku**, a noktowizor (dodatek, wbudowany,
cyberoko) je zeruje (umowa na górze `atak`), niewdrożone. **Tryb wzroku wybiera rządek trzech ikon „Wzrok”** w lewej belce pod PANCERZ · RUCH · EMP
(zwykłe / noktowizja / termowizja, klik wybiera tryb od razu; jest tylko przy postaci, która ma czym patrzeć): **oba tryby z cyberoka albo z noktowizora broni w rękach** (co ma
noktowizję, ma i termowizję — CP RED łączy je w jedną mechanikę); tryby rozłączne, oba zerują kary za ciemność i dym, **domyślnie zwykłe — także
z cyberokiem** (umowa na górze `atak`), niewdrożony.

**Noktowizja i termowizja na mapie (etap 75) — ✅ 29.11, niewdrożone** (migracje
`20261129200000_token_heat` i `20261129230000_token_hot_until_round`). Posiadacz cyberoka
„Widzenie w ciemności/podczerwieni/UV” na ciemnej scenie widzi — wg trybu z rządka „Wzrok” —
w noktowizji teren i figury do 20 m zielonymi kratkami, a w termowizji ciepłe figury jako plamy
bez nazwy (`thermal:sync`, „?” po zgubionej), ma pasek
wykrytych przy prawej krawędzi (plama „Stoisz w świetle” i granica zasięgu noktowizji
usunięte 02.12, MG). Wszystko tylko u niego, także przy wspólnym widoku. Umowy na górze
`mapa`, E2E `53-wzrok/t75-noktowizja`. Czeka na wdrożenie i stół MG; dwie uwagi z rozegrania
(kolejka „Przed walką” u kolegi, korytarz za taśmociągiem) w `zaleglosci.md`.
Od 29.11 **zmiana pancerza w walce kosztuje Akcję za gest** (`armor:wear`, zasada domowa na górze
`decyzje-i-uproszczenia.md`), niewdrożona.

**Tablica nowego MG i zgłoszenia (etap 74) — ✅ 26.11, niewdrożone** (dwie migracje). Zgłoszenia
czyta administrator w panelu; plik `etap-74-tablica-zgloszenia.md`.

**Weryfikacja Ról (etap 71) — ✅ 18.11.** Stan Ról: `role-macierz.md`, co zostało prozą —
`decyzje-i-uproszczenia.md` („Role po weryfikacji”). Testy Zdolności: `52-role/t71-<rola>`.
Parafraza zdań podręcznika w reszcie kodu — **etap 73** (plik do napisania).

**Na VPS stoi cały `main` (trzecie wdrożenie 21.11, `d59d2e28`, 109 migracji, ostatnia
`20261121220000_chase_straight_round`; kopia `"linked": true`).** Etapy 65–72 i sceny przykładowe
66–66e czekają już tylko na stół MG. Przed kolejnym wdrożeniem porównaj `git log` na VPS z `main`
i po `./deploy.sh` sprawdź `"linked": true` najnowszej kopii (lista na końcu `docs/DEPLOY.md`).
Z etapu 28 zostało: test odtworzenia na VPS, fail2ban, unattended-upgrades, monitoring; potem T10 → T11.
Oględziny MG przy stole czekają przy etapach wymienionych w tabeli stanu wyżej.

**Stała wiedza na start:**

- VTT stoi na `https://vtt.tatanga.eu` (od 18.10), boty przez Tailscale; **źródłem prawdy jest
  VPS**, lokalny `pnpm dev` niczego nie synchronizuje. Wydanie: push z PC, na VPS `./deploy.sh`.
- Model (od 11.12): Qwen4-35B-A3B NVFP4 na Basalcie (~150 tok/s, VRAM ~15,2 / 16,3 GB, RAM silnika
  ~11,6 GB — na GPU nic nie dokładamy, przy E2E pilnuj wolnego RAM-u).
- Sceny testowe i konta: `poligon.md`. „Korytarza 16e” nie kasuj (jedyna widoczność Dynamiczna).
  Zaproszenie `tester-dev` unieważnione — wchodzi się zaproszeniem aktywnej kampanii.
- Największe pliki (`MapRenderer.ts`, `CharacterSheet.tsx`, `socket.ts`, `roleability.ts`,
  `CharacterCreator.tsx`) czytaj fragmentami (`grep` + zakres). Refaktoryzacja odłożona (MG 18.10).
- Nie proponuj makr (36) ani głosu (12, 21, 22). Safari i iPada nie testujemy.
- „Gracz nie może chodzić” — najpierw znaczek „⚠” i przełącznik „Ruch graczy” w górnym pasku MG
  (każdy start sesji stawia Stop), potem mgła (`refuseWalkIntoFog`) i `Token.ownerId`.
- `>=` przy PT jest błędem, nie wariantem (wyjątek: Test Lojalności) — `decyzje-i-uproszczenia.md`.
- `requireCallableRequest` (`realtime/checks.ts`) to biała lista — nowe pole `CpredRollRequest`
  trzeba do niej dopisać.
- `data/private/cpred/compendium/` bywa starsze niż parser — `python tools/import/parse-manual.py`
  przed szukaniem błędu; `shop-tiers.json` i `weapon-icons.json` są poza gitem.
- Pozycje z `POMYSLY.md` sprawdź w kodzie, zanim je ruszysz.
- **Git:** push publikuje całą historię — przed każdym `git log --name-only --format= origin/main..HEAD`
  nie może pokazać `data/private/`, `uploads/`, `.env` ani baz.
- **Nie puszczaj `pnpm format` na `POSTEP.md`, `POMYSLY.md` ani `00-przeglad.md`.**
- Liczby testów — w notatce ostatniej sesji niżej (12.12, 84d: `shared` 3808, serwer 2071,
  klient 596; serwer spadł przy 77a, bo `surgery.test.ts` (#41) odszedł). Sumy w starszych notatkach są zaniżone, nie poprawiaj ich w dół.

## Zanim dotkniesz obszaru — co przeczytać

Indeksy umów kodu i pułapek dev **wyprowadzone stąd 10.09.2026** (ważyły 62 KB ze 107 KB tego
pliku i rosły z każdym etapem). `umowy-kodu.md` i `pulapki-dev.md` są pocięte na **te same sekcje,
w tej samej kolejności**, a każda sekcja zaczyna się własnym indeksem — czytasz **jedną sekcję**,
nie cały plik:

```
grep -n '^## atak' docs/etapy/umowy-kodu.md docs/etapy/pulapki-dev.md
```

Umowa mówi, **gdzie dopisuje się nową rzecz** — czytaj przed dokładaniem czegokolwiek w obszarze.
Pułapka mówi, **gdzie już raz zniknął czas** — czytaj, zanim zaczniesz szukać błędu. Nową umowę
albo pułapkę dopisujesz do sekcji jej obszaru (wiersz na górę indeksu, pełny wpis pod spodem),
a nie do tego pliku.

| obszar      | co obejmuje                                                    | umów | pułapek |
| ----------- | -------------------------------------------------------------- | ---- | ------- |
| `mapa`      | figury, zaznaczanie, narzędzia, obiekty sceny, ściany, efekty, zamek drzwi, ukryta figura zauważona, ikony urządzeń, wspólny widok drużyny, okienko strefy przy marszu gracza, scena pościgu, jazda kierowcy i dryf, Manewr i taranowanie, przeszkody pościgu, sceny przykładowe, wzorzec zwykłej mapy, ulepszenia pojazdu, stojące auto na drodze, kreator pościgu i wbudowane drogi, załoga auta poza pościgiem, rama pościgu i pęd auta bez kierowcy, długa pętla drogi, ucieczka auta ręką MG, otarcie brył, wrak za autem, podpis w fotelu, furgon z wyglądu (`van-6`), przesadzanie foteli przy starcie, skręt z menu przed przeszkodą, wysiadka z jadącego tylko przeciągnięciem MG, światła, zamki, strefy i pojemniki we wzorcu, obszar straży we wzorcu, model jazdy etapu 72 (`chase-drive.ts`), jazda 72 na serwerze (`realtime/chase-drive.ts`) i sonda styku, widok sceny po rundzie pościgu (`emitSceneView`), Wyścig rundy (`realtime/chase-race.ts`), auto o prędkości 0 i skręt o dwa pasy, mapa kokpitu (duch, dopiski, dojazd), autopilot aut NPC-ów (`chase-autopilot.ts`), pasy, rola i prędkość startowa w kreatorze (`chaseEffectiveLanes`), okno „Pościg” MG (`ChaseWindow.tsx`, `startSpeed`, posiłki, przeszkoda na pas), plan rund pościgu (`chase-plan.ts`, karta `chaseplan`), portret figury wzorca (`figures[].portrait`), „Mistrz prostej” (`vehicle:straight`), zatrzymane auto zostające w tyle poza walką (`chase-coast.ts`), wysiadka gracza ze stojącego auta (`vehicle:exit`), sklep na karcie figury wzorca (`figures[].merchant`), reset sceny ze wzorca (`scene:reset`), przydział Twórcy i rzeczy handlarza poza półką we wzorcu, marsz przerywa tylko druga strona, miara drogi pościgu (`CHASE_MOVE_PER_SQUARE`), zderzenie zrzuca jadących motocyklem, Medycyna, PW i Rany NPC-a we wzorcu, drużyna za aktywną sceną (`bringPartyToScene`), zmysły figury i noktowizja (`FigureSenses`), termowizja (`Token.heat`, `thermal.ts`, `thermal:sync`), gorące ślady i pasek wykrytych (`heat.ts`, `DetectedBar.tsx`), „Stoisz w świetle” (`standingLight`), stożek noktowizji i termowizji (`SENSE_CONE_DEG`), Radar/Sonar (`realtime/radar.ts`, `markRadarMoved`, `radar:ping`), kopia osłon dla graczy przy ukrytej (`gmCopyFollows`) | 128  | 34      |
| `czat`      | rodzaje wierszy, `visibleTo`, filtr, `seq`, `gmrecovery`, „to dotyczy mnie”, grupy kart, kolor gracza, czyszczenie, gęsta karta rzutu, przebieg ataku, `/jako` za NPC-a, karta rzutu bez konta, karta Wyścigu (`chaserace`), karta planu rund tylko dla MG (`chaseplan`) | 21   | 3       |
| `serwer`    | Prisma i migracje, zdarzenia gniazda, zapisy karty, uploady, przykładowe portrety, tablica nowego MG (`introSeenAt`), zgłoszenia (`Report`, zrzut poza `/uploads/`) | 29   | 21      |
| `ui`        | okna pływające, `z-index`, motyw, skróty, dostępność, wejście, panel decyzji MG, kubek przestawiany i jego menu (Szczęście jako żetony), lewa belka bez ramek i dymek `HudTip`, grupa „Pojazd” w belce (`HudVehicle.tsx`) i jej decyzje kierowcy, portret za kierownicą, NPC-e sceny w „Postaciach”, Panel MG z „Kopiuj link”, tablica „Jak działa VTT” i okno „Zgłoś”, kolejka „kto na wierzchu” (`windowStackStore`), sprawa panelu decyzji z karty postaci (`characterId`), odsyłacz do Kompendium (`reveal`), Poradnik pod „?” (`HelpWindow.tsx`, `ChromeGuide.tsx`), most „Wymiana” ↔ „🦾 Cyborgizacje…” i odnowione okno Medyka (84b) | 54   | 17      |
| `kosci`     | kubek, `rollFormula`, wezwania i prośby o Test, tabele losowe, PT od MG, wezwanie Wyścigu | 27   | 2       |
| `tura`      | budżet Akcji i metrów, kolejka, trasa, ruch przez ściany, skok, walka z zauważenia, inicjatywa rzucona we własnej turze, pytanie MG o przekroczenie, Percepcja w drodze (z linią wzroku), ukryte figury, skradanie, kropki ataków, kierowca bez Biegu, Test jazdy w Akcji Ruchu, darmowa ręka MG, napis wiersza Akcji, taran raz na turę, spóźniona inicjatywa rundy 1, krok planera w jednym oku, „Następna tura” z widzianą turą, kierowca: Akcja Ruchu w `vehicle:drive` i hak końca tury, runda bez tury (Wyścig), kierowca bez metrów, pasek „Poza zasadami” (budżet, poza turą, wysiadka z jadącego auta), metry Biegu z Rolek i koszt Skoku z chromu (`runBonusM`, `cpredChromeJumpCost`) | 50   | 9       |
| `atak`      | broń i dodatki, amunicja, obrażenia, pancerz, rany krytyczne, trucizna na ostrzu, auto-unik, strach z Konfrontacji, auto jako cel, broń pokładowa, wybór celu ze stosu, skutki amunicji po karcie ataku, ikona gołych rąk, broń dwuręczna w rękach przy tarczy, strzał w koło i sufit prędkości (`cpredVehicleTopSpeed`), szyby motocykla tylko w koszu, stożek śrutu per cel (`judgeCone`), atak w auto bez Celowania (`vehiclePlainShot`), dodatki wbudowane (`builtInAttachmentIds`), ciemność przy celu i noktowizja (`cpredDarknessModifiers`), strzał podgrzewa strzelca (`cpredShotHeatsShooter`), włącznik noktowizora broni (`nightSightOn`, `weapon:night-sight`), cyberbroń jako wiersz broni (`cyberweapons.ts`, `chrome:`, wolna dłoń), broń wbudowana i tarcza z ręki (`cpredMountChromeCarrier`, `chromeshield.ts`), pancerz z chromu i zdzieranie wszystkich źródeł (`chromeplating.ts`, `armorAlso`) | 69   | 9       |
| `statysta`  | figura z kartą, `statBlock`, Wartość bojowa, `token:stat` (tylko zmienione grupy), wzorce, pełna karta bez sześciu pól, rany każdej karty na żetonie | 20   | 3       |
| `karta`     | strony i zakładki, panele, `sheet.css`, walidacja list, usuwanie przedmiotu, „Używane” i „Plecak”, czekanie na autozapis (`characterSaved`), strona „Cyborgizacje” bez tabeli i „+” do Kompendium, chrom i czipy z plecaka na karcie (`BackpackChrome.tsx`, `chrome-backpack-ui.ts`, `focus.itemId`) | 15   | 13      |
| `postac`    | kreator, PD i awanse, koszyk i cofanie awansów, Role i Zdolności, cyborgizacje, chrom zmieniający liczby, ekonomia, Test montażu gracza, pojazdy i Tabor, Tabor jako stan auta (`fleet.ts`), naprawa i montaż Technikiem (`repair-work.ts`), skutki Ulepszania na wierszu (`itemupgrade.ts`), Praca Twórcy (`fabrication.ts`), kriopompa (`cryo.ts`), Lojalność na zamknięciu sesji (`teamloyalty.ts`), zasoby narracyjne Ról (`role-records.ts`: fani, Pogłoski, publikacje, wezwania), pakiet Krawędziarza (`edgerunnerKits`, `kitPicks`), wybór Farmaceutyków (`pharmaPicks`), zamiana Roli MG (`gmSwap`), testy Ról w `52-role`, okna sylwetki, `limb`, czipy i montaż w miejsce (`cyberwareBodyWindows`, etap 76a), chrom tylko u Medyka przy figurze (`chromeclinic.ts`, `chrome:*`, etap 77a), okno „🦾 Cyborgizacje…” (`ChromeClinicWindow.tsx`, `surgeonNear`, etap 77c), Medyk-NPC z półką chromu we wzorcu i E2E `t77` (etap 77d), czy chrom pasuje przed zakupem (`chromefit.ts`, etap 78a), werdykt i „Kup mimo to” w Kompendium (`ChromeFit.tsx`, `useBuyTarget`, etap 78b), ręka biologiczna, System nasłuchowy, pamięć czipów i rana w pudełku (`bioLimb`, `extraSlots`, `knownChips`, `CYBERWARE_INJURY_BOXES`, etap 79d1), „Przejmij / Oddaj” i Umiejętność czipu przed zapłatą (`heldOwnerId`, `character:gm-hold`, `requireChipSkill`, etap 79d2), broń i dek do wbudowania w oknie Medyka, Cyberdek w ręce (`builtIn`, etap 79e2), pary, dopalacz prędkości i Sandevistan (`pair`, `speedware`, `sandevistan.ts`, etap 79f), chrom wyłączony EMP (`empOff`, `chromeemp.ts`, `cpredWorkingCyberware`, etap 79g2), słuch, gaz, hukbłysk i Złącza z chromu (`chromeair.ts`, `cpredAmmoGuard`, `hearingPerception`, `cpredJackInProblem`, etap 79h1), chrom z ciała (usługa `harvest`, `performHarvest`, etap 79h2), przypomnienie EMP z nazwami chromu (`cpredEmpReminder`, karta tylko gracza, etap 79z), chrom wycięty w terenie i Oczyszczenie (`fieldharvest.ts`, `chrome:cut`, usługa `clean`, etap 80), zakupy chromu 84a (`dirtyFoundation`, `missingBuiltIn`, `toGear`, targ Fixera na półce Medyka), kompendium chromu 84c (`chromemechanics.ts`, `ChromeCatalogFilterBar`, `compendium-chrome-ui.ts`, portfel i robocizna) | 89   | 4       |
| `ekwipunek` | płatne leczenie u lekarza-NPC-a (`clinic.ts`), wiersze wyposażenia, przekazanie, łup (także ciała graczy), handel, sklepy, asortyment handlarza z kompendium, zasięg, półka chromu Medyka (`cpredAssortmentCyberware`), amunicja bez dna, egzoszkielet, latarka z ekwipunku, narkotyki i fiolki, siatka okna „Wymiana”, zgoda z góry, odświeżanie po naklejkach, znaczek „w użyciu”, zakup auta z modelu, warsztat (ulepszenia i naprawa auta), auto bokiem i „w garażu”, grafika auta to model i skala miniatur, postać na karcie przekazania, zasięg ręki do figury spoza siatki, targ przy ladzie i raty Fixera (`haggling.ts`), obudowa maszyny (`casing.ts`), pancerz w walce za Akcję (`armorwear.ts`), filtry i sortowanie Kompendium i półki (`catalogsort.ts`), chrom z Kompendium do Wyposażenia (`cpredCatalogBoughtRow`), schowek w ciele i czipy z ciała w łupie (`chromestash.ts`, `stash`, `chip:`, etap 79h2), brudny chrom (`dirty`, połowa ceny, etap 80) | 59   | 3       |
| `czas`      | zegar świata, kalendarz, `statEffects`, leczenie po dobie, dawki i uzależnienia (`chems`), czas pracy z karty rzutu (`roll:clock`), Prowizorka w przemiataniach i czas zabiegu, tydzień w kriośnie, tydzień kalendarza (`gameWeekIndex`) | 23   | 2       |
| `siec`      | Programy, LOD, demony, piętra architektury, dek jako towar, strefy bronione, kamery (także w ciemności), rozbrajanie, Sieć ze sceny, jedna próba i pamięć sukcesów, strzał z urządzenia, strefa tylko z marszu gracza, widok runu z rundą, strefa rozbrojona w Sieci, okno jednego piętra i ładunek bez szybu, pełny wiersz czatu zamiast skrótu, przejęta figura urządzenia (`operatorOf`, `netDeviceUse`), marsz drona, oczy urządzeń, figury wyciszone (`net-off`), pasek „Oczy i urządzenia”, Sieć ze sceny wg rodzaju, strefy i drzwi w „Instalacjach”, obszar straży od figury, okienko strefy, automat obrony Sieci i hamulec MG, „Włącz / Wyłącz w Sieci” MG i przeszukanie wyłączonego, Maskowanie piętro po piętrze, czerwone ślady bez Maskowania, Programy za wyjściem, rzut Sieci na kubek ze Szczęściem, „Zapomnij” sceny czyści Sieć, wykrycie w Sieci zakłada starcie, podłączenie wymaga Złączy interfejsu (`NET_NO_PLUGS`) | 35   | 12      |
| `boty`      | silnik (Basalt / llama-server) i próbkowanie NPC-ów, RAG, reindeks, dziennik i baza wiedzy, brama AI | 11   | 14      |
| `dane`      | `parse-manual.py`, kompendium poza repo, tabele z podręcznika  | 9    | 12      |
| `kopie`     | `snapshot`, `archive`, paczki ZIP, wczytanie kampanii, „czeka na gracza”, kopie kampanii i cofnięcie, sklep i bot w paczce, zgłoszenie karty gracza, pojazdy w paczce, auta na scenie pościgu, przeszkody poza paczką, pasy i zamiary aut w paczce, ciepło figury we wzorcu i paczce | 24   | 6       |
| `ogledziny` | CDP i Playwright MCP, zrzuty, dwie sesje, `window.confirm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 0    | 131     |
| `testy`     | vitest, migotanie, `tsc --noEmit`, środowisko dev                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 0    | 176     |


## Notatki z dwóch ostatnich sesji

Starsze — w całości w `archiwum/dziennik-sesji.md`.

### Sesja 12.12 (czwarta) — etap 84d: karta postaci — czipy i chrom w plecaku + skróty do Poradnika

**Zrobione (klient, testy klienta, dokumenty; bez migracji, niewdrożone).** Decyzje MG z pytań
uzupełniających na starcie 84d: pełne akcje z plecaka dla **obu ról (gracz i MG)**, a u MG przy
braku Medyka obok dodatkowo **`W Kompendium →`** (z ustawieniem tej postaci jako celu); pełna
symetria dla brudnego chromu — **`Oczyść u Medyka…`** także w tabeli Plecaka (`GearTab`); przycisk
**`Włóż do Gniazda`** wyszarzony u gracza z krótkim powodem obok przy braku Sprzęgu/wolnego Gniazda
czipów, a **aktywny u MG**; pasek **`W plecaku (czeka na montaż)`** na zakładce „Cyborgizacje” stoi
**nad sylwetką** (ukryty, gdy w plecaku brak chromu).

- **Fokus okna Medyka (`chromeClinicStore.ts`, `chrome-clinic-ui.ts`, `ChromeClinicWindow.tsx`):**
  pole `focus.itemId` + pomocniki `chromeBackpackItemId` (`gear:<entryId>`), `chromeCleanItemId`
  (`clean:<rowId>`) i `chromeClinicFocusItemId` (z zachowaniem zgodności z `focus.rowId` dla
  `remove:`); reset `chipSkillPick`/`builtInPick` na nowym `nonce`; strażnik `loadingOffer` oraz
  czyszczenie `offer` przy zmianie Medyka/pacjenta, żeby dynamiczna zakładka `Oczyszczenie` nie
  zerowała się przed odpowiedzią `chrome:offer`.
- **Chrom i czipy z plecaka (`chrome-backpack-ui.ts`, `BackpackChrome.tsx`, `CharacterSheet.tsx`,
  `sheet.css`):** wspólna klasyfikacja wierszy Wyposażenia (`chip` / `implant` / `dirty`,
  `skillChip`, `recordedSkillId`, `chipRefusal`, `chipBlockShort`, `labourPrice`, `icon`) karmi:
  - `BackpackChromeRowControls` w `below` tabeli Plecaka (`GearTab`): `Włóż do Gniazda`
    (+ `ChipSkillPicker` dla pustego Czipu Umiejętności, etykieta `Nagrana:` dla nagranego),
    `Wszczep — czeka na montaż u Medyka` + `Wszczep u Medyka…`, brudny chrom z `Oczyść u Medyka…`,
    a u MG bez Medyka `W Kompendium →`;
  - `ChromeBackpackBar` (`W plecaku (czeka na montaż)`, `data-testid="chrome-backpack"`) nad
    sylwetką w `ChromePage` oraz `.cp-chrome-head` z przyciskiem **`? Poradnik`** przy pulach
    Człowieczeństwa (`helpStore.openTab('chrome')`).
- Testy: `shared` 3808, serwer 2071, klient **596** (+5: 3 w `chrome-backpack-ui.test.ts`, +2 w
  `chrome-clinic-ui.test.ts`; `theme.test.ts` 30/30 i `a11y.test.ts` 1/1 zielone); `tsc --noEmit`
  trzech pakietów, ESLint (`packages/client/src`), Prettier i `pnpm build` czyste. **Oglądane**
  tymczasową specyfikacją na instancji E2E (`po-T6`, scena „Zakład ripperdoca”): gracze Marek/Kowal
  i Ola/Iskra w **Firefoksie**, MG w **Chromium** (3/3 zielone + zrzuty ekranu, zero błędów konsoli)
  — `GearTab` i `ChromeBackpackBar` nad sylwetką, pre-selekcja `Z plecaka` i `Oczyszczenie` w oknie
  Kostki, `? Poradnik` po zamknięciu na „Skrótach klawiszowych”, wkładanie Czipu pamięci, pustego
  i nagranego Czipu Umiejętności wprost z karty, wyszarzenie bez Sprzęgu u gracza vs aktywny u MG,
  `W Kompendium →` u MG bez Medyka i znikanie paska po opróżnieniu plecaka; stałe regresje
  `t76-sylwetka` (7/7) i `t81-poradnik` (4/4) zielone (`t80-wyciecie` 3/4 — końcowa asercja
  `toBeDisabled` na ukrytej od 84b zakładce `Oczyszczenie` czeka na dostosowanie w 84e). Tymczasowa
  specyfikacja usunięta.
- **Następne:** 84e (stałe E2E `54-cyborgizacje/t84-chrom-zakupy`, dostosowanie `54-cyborgizacje`
  i domknięcie etapu 84).

### Sesja 12.12 (trzecia) — etap 84c: Kompendium — filtry cyborgizacji, skróty na liście, `Mechanika`, robocizna i komunikaty

**Zrobione (`shared`, klient, testy `shared` i klienta, dokumenty; bez migracji, niewdrożone).**
Decyzje MG z pytań uzupełniających na starcie 84c: filtr 8 rodzin cyborgizacji jako **kompaktowy
`<select>`** w jednym rzędzie z przełącznikami `Podstawy`, `Pasuje do postaci` i `? Poradnik`;
wiersz **`Mechanika`** składa pełny opis ze wszystkich modułów VTT (nie tylko `CPRED_CHROME_MODS`),
a *„opis przy stole — VTT tego nie liczy”* pojawia się wyłącznie przy ~37 naprawdę fabularnych
wpisach; domyślny kierunek sortowania **`UC` rosnąco (`UC ↑`)**; saldo **`Portfel: X ed`**
i wyszarzanie płatnych przycisków przy braku gotówki działa **dla obu ról (gracz i MG)**.

- **`shared` (`catalogsort.ts`, `chromeemp.ts`, `chromemechanics.ts`):** `cpredCyberwareUcStat`
  wspólne dla Kompendium i okna Medyka (`chrome-clinic-ui.ts`), `cpredEntryStat` dla `cyberware`,
  `cpredDefaultSortDirection('stat', 'cyberware')` = `'asc'`; `cpredEmpIsShielding` w `chromeemp.ts`;
  nowy moduł `chromemechanics.ts` (`cpredDescribeCyberwareMechanics`) obejmujący `CPRED_CHROME_MODS`
  (z `together` i `CPRED_INTERFACE_PLUGS`), cyberbroń, broń wbudowaną, Cyberdek, Wysuwaną tarczę,
  pancerz z chromu, schowki, Edytor bólu, Ulepszone przeciwciała, Uchwyt podskórny, Wzmocnioną
  osłonę, gniazda czipów, dodatkowe gniazda i podstawy.
- **Lista Kompendium (`compendiumStore.ts`, `compendium-chrome-ui.ts`, `CatalogFilters.tsx`,
  `CompendiumPanel.tsx`, `ShelfFilters.tsx`, `07-ai-compendium.css`):** `ChromeCatalogFilterBar`
  (rodzina `<select>` z licznikami, `Podstawy`, `Pasuje do postaci`, `✕`, `? Poradnik`), sortowanie
  `UC ↑`/`↓` (`statLabelOf('cyberware') = 'UC'`, kierunki „od najniższej / od najwyższej” w
  `CatalogSortSelect`), `shortCyberwareStats` w `.compendium-row-meta` (odróżnia m.in. dwa wpisy
  *Zmiantaktów* bez zmieniania `.compendium-row-name`), osobny pusty stan filtrów cyborgizacji oraz
  `spotBlockedMinTier` wyjaśniający blokadę poziomu sklepu 1 przy `+` z sylwetki.
- **Karta wpisu i sprzątanie tekstów (`CompendiumPanel.tsx`, `VehicleWorkshop.tsx`,
  `CyberwareBody.tsx`, `socket.ts`, `08-readiness.css`):** wiersz `Mechanika` w `CompendiumEntryInfo`
  (działa też w `ItemInfoPopover`), poprawione dymki `Montaż`, `Utrata człowieczeństwa` i `Do tego`
  (`cpredChromeExtraRequirements(entry)`), kwota robocizny pod `Kup do Wyposażenia`, `Portfel: X ed`
  i wyszarzenie płatnych przycisków przy braku ed dla gracza i MG (także w ofertach aut, zwierząt
  i ulepszeń), `? Poradnik` w nagłówku karty chromu, prawdziwe komunikaty gracza w `InstallTargetBar`
  (zachowane `aria-label` pod `t76`) i `EntryCard`, `via = 'browse'` w `CyberwareBody.tsx` przy
  `catalogShopping === 'merchants'`, ogólne `NOT_PURCHASABLE` w `socket.ts`.
- Testy: `shared` 3808 (+5: `catalogsort.test.ts`, `chromemechanics.test.ts`), serwer 2071
  (`licensing.test.ts` 10/10), klient 591 (+3: `compendium-chrome-ui.test.ts`; `theme.test.ts`
  i `a11y.test.ts` zielone); `tsc --noEmit` trzech pakietów, ESLint, Prettier i `pnpm build` czyste.
  **Oglądane** tymczasową specyfikacją na instancji E2E (`po-T6`): gracz Marek/Kowal w **Firefoksie**,
  MG w **Chromium** — filtry rodziny/podstaw/dopasowania, `UC ↑`/`↓`, dwa *Zmiantakty*, `Mechanika`
  (Cyberręka, Rosomaki, Biomonitor), dymki `Montaż`/`UC`/`Do tego`, robocizna, `Portfel` i wyszarzenie
  u gracza i MG, `? Poradnik` z listy i z karty, blokada poziomu sklepu 1 przy `+` na sylwetce oraz
  etykieta `+` przy `catalogShopping === 'merchants'` + stałe regresje `t76-sylwetka` (7/7)
  i `t81-poradnik` (4/4), zero błędów konsoli. Tymczasowa specyfikacja usunięta (stałe E2E to 84e).
- **Następne:** 84d (karta postaci: czipy i chrom w plecaku + skróty do Poradnika).
