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
| ⬜ otwarty   | **72** Przebudowa pościgu: prędkość, pasy ruchu i kokpit kierowcy (🟨 projekt 15.11, `etap-72-poscig-kokpit.md`; **72a ✅ 19.11** rdzeń w `shared`, **72b1 ✅ 19.11** serwer nowej jazdy z migracją `20261119200000_chase_speed_lanes`, **72b2 ✅ 20.11** grupa „Pojazd” w belce i bieżnia, **72c ✅ 20.11** Wyścig, **72d1 ✅ 20.11** belka w pełnym kształcie z migracją `20261120200000_chase_swerve_round`, **72d2 ✅ 20.11** mapa kokpitu, **72e ✅ 20.11** autopilot aut NPC-ów z migracją `20261120230000_chase_intent_gap`, **72f1 ✅ 20.11** kreator: pasy, prędkość startowa, goni / ucieka, zamiar, wzorzec i paczki, **72f2 ✅ 21.11** okno „Pościg” z migracją `20261121100000_chase_start_speed`, **72f3 ✅ 21.11** plan rund (bez migracji), **72g1 ✅ 21.11** nowa scena przykładowa pościgu „Reklamacja” (`etap-72g-reklamacja.md`) rozegrana w przeglądarce, **72g2 ✅ 21.11** stały E2E `t72g-reklamacja`, sprzątanie starego kodu jazdy, decyzje MG z rozegrania — **wszystkie podetapy zrobione, wdrożone 21.11, czeka na stół MG**); **73** Parafraza zdań podręcznika w reszcie kodu (⬜ decyzja MG 18.11, ~535 ciągów, plik etapu do napisania); **70** Przebudowa netrunningu: okno jednego piętra i przejęte urządzenia na mapie (🟨 zrobione 12–14.11, `etap-70-siec-przebudowa.md`: **70a** okno jednego piętra, **70b** przejęta wieżyczka i kamera, **70c** dron, oczy, pasek, **70d** obszar straży, Sieć ze sceny wg rodzaju, okienko strefy, **70e** automat LOD-u i Demona z hamulcem, **70f ✅ 14.11** wzorce 66b/66e pod nowe reguły i rozegranie; wdrożone, czeka na stół MG); **69** Lewa belka bez ramek (🟨 zrobione 11.11, czeka na oględziny MG przy stole); **68** Warsztat: ulepszenia auta za ed i naprawa (🟨 zrobione 06.11, czeka na oględziny MG przy stole); **67** Zakup pojazdu (🟨 zrobione 06.11, czeka na oględziny MG przy stole); **66j** Scena przykładowa „Zakład ripperdoca” (🟨 zrobione 09.12, `etap-66j-zaklad-ripperdoca.md`, czeka na stół MG); **66i** Scena przykładowa „Kryjówka Maelstromu” (🟨 zrobione 09.12, `etap-66i-kryjowka-maelstromu.md`, czeka na stół MG); **66h** Scena przykładowa „Klinika weterynaryjna” i plan testów leczenia (🟨 **66h1 ✅ 28.11** scena + plan, **66h2 ✅ 28.11** płatne leczenie u NPC-a, `etap-66h-klinika-weterynaryjna.md`; 66h3 stałe E2E otwarte); **66g** Scena przykładowa „Sklep Piotrówny” (🟨 zrobione 25.11, `etap-66g-sklep-piotrowny.md`, czeka na stół MG); **66f** Scena przykładowa „Hacienda Malcolma” (🟨 zrobione 24.11, `etap-66f-hacienda-malcolma.md`, czeka na stół MG); **66e** Scena przykładowa „Po zamknięciu” (🟨 zrobione 07.11, obejrzane w Firefoksie; rozegrana w przeglądarce do końca 07.11 — znaleziska w `zaleglosci.md` (27; pkt 18 i 19 nie, decyzja MG; 13 naprawionych 07.11); czeka na naprawę reszty, stół MG); **66** Sceny przykładowe (🟨 zrobione 31.10, czeka na oględziny MG przy stole; **66b** „Fabryka dronów” 🟨 zrobione 31.10, tak samo (netrunner obejrzany w przeglądarce 07.11, poprawki wdrożone 13.12)); **65** Scena pościgu i walka pojazdów (🟨 65a–65e ✅ 30–31.10, czeka na oględziny MG przy stole); **62** Sieć ze sceny (🟨 zrobione, czeka na oględziny MG na VPS po wdrożeniu); **61** Skradanie się (🟨 zrobione, czeka na słowo MG o rozstrzygnięciach); **28** Wdrożenie na VPS (🟨 działa na `https://vtt.tatanga.eu` z botami od 18.10; zostały off-site, utwardzenie, monitoring); **43b**, **43c** (UI walki); **60** Czytelny czat (zlecenie MG z 24.10; 🟨 60a–60c ✅, czeka na oględziny MG z pierwszego kryterium); T10; refaktoryzacja odłożona (MG 18.10) |
| ✅ ukończone | 01–11, 13–20b, 23a–27f, 27h–27l, 29a–30d, 31–35, 37–42c, 43a, 44a–44d, 45, 46a1, 46a2, 46c1, 46c2, 46b1, 46b2, 47a, 47b, 48a, 48b, 48c, 49a, 49b, 50a, 50b, 50c, 51, 52, 53, 54, 55, 56, 57 (57a–57c), 58 (58a–58d), 59 (59a–59c), 63 (63a–63b; 63c wycofane 29.10), 64 (64a–64c), 71 (71a–71h2), 74 (74a–74b), 75 (75a–75d), 76 (76a–76d), 77 (77a–77d), 78 (78a–78b), 79 (79a–79z), 80 (80a–80b), 81, 82, 83 (83a–83f), 84 (84a–84e), 85, 86, 87, 88 (88a–88c), 89, 90, 91 (ostatnie zamknięte: 91, 2026-12-21, niewdrożony) |
| ⛔ wycofane  | 12, 21, 22 (głos), 27g (wydajność), 36 (makra), 66c i 66d (wzorce pościgu skasowane 21.11, MG — zastąpiła je „Reklamacja” z 72g1); 27, 29, 30, 38 rozdzielone na etapy literowane |

Pełna tabela z nazwami i datami: `archiwum/tabela-etapow.md`.

## Od czego zacząć

**Wygląd pancerzy i czytelny zakup (etap 91, zlecenie MG z 21.12) — ✅ 21.12, niewdrożony, bez migracji.**
Sztuka na głowę i korpus stoi na karcie w jednym wierszu „Głowa i korpus” z jednym „Zdejmij” i ma jedną
z trzech sylwetek po OB (do 10, 11–14, od 15). Kompendium, sklep i kreator mówią „głowa + korpus”
i uprzedzają, gdy postać ma już taką samą. Plik `etap-91-wyglad-pancerzy.md`, umowa na górze `ekwipunek`.
Czeka na wdrożenie (razem z 88–90) i oko MG.

**Czytelny panel administratora (etap 90, zlecenie MG z 21.12) — ✅ 21.12, niewdrożony, migracja
`20261221200000_campaign_ai_session`.** Panel ma zakładki Teraz / Konta MG / Zgłoszenia / Dziennik sesji /
Serwer. Na „Teraz” przy trwającej sesji stoi „Włącz AI” — do końca tej sesji, bez stałej zgody i bez
„Udostępniam AI”; gdy AI ma inna sesja, panel pyta i je przenosi (zastąpiło „Przejmij AI”). Gateway MG dalej
uruchamia na PC. Plik `etap-90-panel-administratora.md`, umowy na górze `serwer` i `ui`. Czeka na wdrożenie
(razem z 88 i 89) i oko MG.

**Avatary figur na czacie (etap 89, zlecenie MG z 21.12) — ✅ 21.12, niewdrożony, migracja
`20261221100000_chat_figure`.** Każdy wiersz podpisany figurą (wypowiedź, rzut, atak, obrażenia, Akcja,
leczenie) nosi jej obrazek z mapy. Gracz, który nie miał jej wtedy na mapie, widzi sylwetkę, także
w historii. Starsze wiersze zostają bez avatara. Plik `etap-89-avatary-na-czacie.md`, umowa na górze
`czat`. Czeka na wdrożenie (razem z 88) i oko MG.

**Pies „Samodzielnie” ciekawszy od odruchu (etap 88, zlecenie MG z 20.12) — ✅ 20.12 (88a–88c), niewdrożony,
bez migracji.** 88a: agresywny gryzie Wroga, każdy goni tego, kto zranił pana, huk strzału i wybuchu słychać
od razu i w następnej turze. 88b: pies pamięta do 6 osób (lubi / boi się / nienawidzi) — z ran psa i pana,
leczenia, walki u boku pana i ręki MG; nienawidzonego gryzie sam, przed tym, kogo się boi, cofa się, a przy
spotkaniu kogoś z pamięci zawsze pyta model. Pamięć widzi i zmienia tylko MG: panel „Boty” → pies →
„Pamięć” (leży w profilu mózgu, nie na karcie). 88c: po 8–12 min spokoju pies sam obwąchuje drzwi, skrzynię
albo osłonę, podchodzi do swojego albo lubianego, albo ziewa, drapie się, przeciąga, otrząsa, tarza —
wybiera model, bez niego odruch; stół widzi to **tylko dymkiem** (bez czatu), MG — śladem decyzji. E2E
`55-towarzysze/t88-pies-samodzielny` (`@llm`) i `t83-pies-ai`. Plik `etap-88-pies-ciekawszy-kompan.md`,
umowy na górze `boty`. Czeka na wdrożenie i stół MG.

**Niepowtarzalne zwierzęta u handlarza (etap 87, zlecenie MG z 13.12) — ✅ 13.12, wdrożony 13.12,
migracja `20261213120000_merchant_animals`.** Doktor Wróbel („Klinika weterynaryjna”) sprzedaje spod lady
jednego owczarka (Avatar 57, czujny, 10 000 ed); portret i charakter widać przed zakupem, gracz nadaje
imię, kupiony znika z lady i nie wraca z „Resetuj scenę”. Psa kupuje się **tylko u handlarza**, wpis
Kompendium już nie sprzedaje. Następne zwierzęta wykłada MG na karcie handlarza („Sklep” → „＋ Dodaj
zwierzę”). Plik `etap-87-zwierzeta-na-ladzie.md`, umowa na górze `ekwipunek`. **Klinika wstawiona
wcześniej nie ma sklepu** — „Resetuj” wstawia nową. Czeka na stół MG.

**Wzrok NPC-ów, dronów i kamer w ciemności (etap 86, zlecenie MG z 13.12) — ✅ 13.12, wdrożony 13.12, bez
migracji.** Kamera, wieżyczka i dron mają z góry noktowizję (20 m, stożek 90°, także po przejęciu
w Sieci), NPC włącza na ciemnej scenie optykę ze swojej karty sam, a MG zmienia ją rządkiem „Wzrok”.
Ciemność nie chroni skradającego się przed optyką, kamera nie widzi za sobą także w świetle, a wróg,
który dojrzy w mroku nieskradającą się postać, daje pasek **tylko MG**. Optyka znosi też wrogom karę
−4 za ciemność. Plik `etap-86-wzrok-npc-w-ciemnosci.md`, umowy na górze `mapa`, `atak` i `siec`.
Sceny wstawione wcześniej mają stare karty Mamy i Bolca — „Resetuj” wstawia nowe. Czeka na stół MG.

**Noktowizja albo termowizja (etap 85, zlecenie MG z 13.12) — ✅ 13.12, wdrożony 13.12, bez migracji.**
Rzecz daje jeden tryb „Wzroku”: noktowizję — celownik noktowizyjny, Midnight Defender i Hunter,
wszczep „Noktowizja”, gogle noktowizyjne; termowizję — celownik termowizyjny, ARS-5, wszczep
„Termowizja”, gogle termowizyjne; oba — Starshot i wszczep łączony. Gogle zakłada się z karty
(„Załóż”). Tabela z cenami: `etap-85-podzial-optyki.md`, umowy na górze `atak` i `dane`.
`weapons-gunmas.json` (ARS-5) wgrany na VPS 13.12.

**Cyborgizacja: intuicyjne zakupy w Kompendium, sklepie i u Medyka (etap 84, zlecenie MG z 11.12)
— ✅ 12.12 (84a–84e), wdrożony 13.12, bez migracji.** Dwuklik na ripperdocu otwiera wprost
`🦾 Cyborgizacje…`, Kostka ma `ownGearHidden: true`, a „Wymiana” ↔ okno Medyka mają obustronny
most (`🦾 Otwórz Cyborgizacje` ↔ `🤝 Sprzedaj chrom…`); odnowione okno Medyka (~35 rem, 4 stałe
+ dynamiczne `Oczyszczenie`/`Z ciała`, Człowieczeństwo/EMP, gniazda, ryzyko porażki, skrót do
podstawy, przejście `podstawa → opcje`, czipy „Bez operacji” z półki do plecaka i targ Fixera
wyłącznie na `Z półki`); Kompendium ma filtry rodzin/podstaw/dopasowania, `UC ↑`, pełny wiersz
`Mechanika`, robociznę, `Portfel` i blokadę poziomu sklepu przy `+`; z karty wkłada się czipy
wprost z Plecaka / paska „W plecaku” nad sylwetką, a `Wszczep`/`Oczyść u Medyka…` pre-selekcjonują
wszczep u Medyka. Umowy na górze `postac`, `ekwipunek`, `ui` i `karta`, E2E
`54-cyborgizacje/t84-chrom-zakupy` (`54-cyborgizacje` 282/282), plik `etap-84-chrom-zakupy-ux.md`.
**Od 13.12 operacja jest w cenie zakupu także w Kompendium** („montaż opłacony”, `fittingPaid`), a Oczyszczenie
kosztuje pół robocizny z montażem w cenie.
Pełny opis podetapów: `archiwum/od-czego-zaczac.md`. Czeka na stół MG.

**Pies — towarzysz gracza, ręką albo modelem; cały VTT na Basalcie (etap 83, zlecenie MG
z 11.12) — ✅ 12.12 (83a–83f), wdrożony 13.12.** Plik
`etap-83-pies-towarzysz-ai.md`. Pies działa w całości: zakup z imieniem i charakterem, tryb „Ręcznie”,
tryb „Samodzielnie” w walce i poza nią, głos tylko ze słownika, stałe E2E `55-towarzysze` (11).
**MG przyjął Basalta 12.12** (bramka 83a), stary model i llama-prism skasowane tego dnia, więc
`GATEWAY_ENGINE=llama` nie ma czego uruchomić. Kły biją od 12.12 **2k6 z ominięciem pancerza** (MG). Wszystkie testy `@llm` zielone na Basalcie (12.12). Domyślna rezerwa VRAM
silnika to od 12.12 **1800 MiB** (zacięcia przy ciasnym RAM-ie, pułapka na górze `boty`). **Przy
wdrożeniu** migracje `20261211100000_campaign_sample_portrait_wave` i `20261211110000_bot_npc_temperature`,
portrety psów 56–57 z obrazem serwera.

**Atak poza walką zakłada starcie (etap 82, zlecenie MG z 10.12) — ✅ 10.12, wdrożony 13.12, bez
migracji.** Pytanie MG: Śmiertelnie Ranna Mama Rdza trafiana poza trybem turowym nie umiera —
zgodne z RAW (śmierć tylko z Testu Przeżywalności w Turze), ale poza walką Tur nie było. Teraz
atak na figurę zakłada „Przed walką” (pasek MG „Atak poza walką”), gracz czeka na decyzję MG
także z bronią, Neutralny trafiony staje się Wrogiem. Umowa na górze `tura`, decyzje na górze
`decyzje-i-uproszczenia.md`. Czeka na stół MG.

**Poradnik pod „?” (etap 81, zlecenie MG z 10.12) — ✅ 10.12, wdrożony 13.12, bez migracji.** Okno
„?” nazywa się „Poradnik” i ma zakładki „Cyborgizacja” (pięć podstaw na sylwetce ze stanem
postaci z karty i odsyłaczem do Kompendium, droga wszczepu, gniazda, rodziny bez podstawy,
Człowieczeństwo) i „Skróty klawiszowe”. Umowa na górze `ui`, E2E `54-cyborgizacje/t81-poradnik`,
plik `etap-81-poradnik-cyborgizacji.md`. Czeka na oko MG.

**Osłony gracza tylko pod kursorem (zlecenie MG z 10.12) — zrobione 10.12, wdrożone 13.12, bez
migracji.** Gracz widzi osłonę, póki kursor nad nią stoi, i 5 s po zejściu; MG zawsze. Umowa na
górze `mapa`, E2E `50-przegladarki/t8c-oslony-pod-kursorem`. Czeka na stół MG.

**Scena przykładowa „Zakład ripperdoca” (etap 66j, zlecenie MG z 09.12) — 🟨 zrobione 09.12,
wdrożona 13.12, bez migracji.** Doktor Kostka (Medyk R9) sam przy ladzie: operacje, leczenie, terapia
i sklep z chromem do poziomu 3 (Wojskowe) po cenie katalogowej; hak — dług 46 000 ed u bukmachera
Maelstromu, czytelny z Sieci zakładu (plik za Czarnym LOD-em). **Doktor Wróbel („Klinika
weterynaryjna”) od 09.12 nie sprzedaje chromu** (decyzja MG); E2E chromu stawia jej dawną półkę
z fixture'a (`openDoctorShelf`, umowa na górze `postac`). Portret 55 (tylko MG) jedzie przy
wdrożeniu z obrazem serwera. Czeka na stół MG.

**Scena przykładowa „Kryjówka Maelstromu” (etap 66i, zlecenie MG z 09.12) — 🟨 zrobione 09.12,
wdrożona 13.12, bez migracji.** Mama Rdza (Solo R6) w biurze w prawym górnym rogu, Bolec i Głośnik pod
drzwiami, Złom i netrunnerka Szpila w środku, skrzynka kurierska Arasaki z Sandevistanem, Sieć
kryjówki. Wzorzec umie teraz chrom (`system.cyberware`), cyberdek z Programami (`system.cyberdeck`)
i Zmysł Walki Solo (`system.combatAwareness`), a skrzynia wzorca — wszczep; umowa na górze `mapa`.
Portrety 50–54 (tylko MG) dopisane skryptem `--append`. **Przy wdrożeniu** jadą z obrazem serwera
(`packages/server/assets/sample-portraits`). **21.12 (MG):** wieżyczka hali, kamera hali
i stanowisko Szpili startują ukryte — niewdrożone, wstawiona scena dostaje to po „Resetuj”.
Czeka na stół MG.

**Chrom wycięty w terenie (etap 80, zlecenie MG z 09.12) — ✅ 09.12 (80a–80b), wdrożony 13.12, bez
migracji.** W oknie Przeszukania ciała NPC-a (leży albo nie żyje) pod łupem stoi „Chrom w ciele”
z „🔪 Wytnij”: Test WOLA + Koncentracja o PT montażu (zasada domowa — czy czyn nie jest dla postaci
zbyt brutalny), tylko poza walką, porażka zamyka to ciało tej postaci (`harvestTried`). Wycięty
wszczep jest **brudny** (`dirty`, nóż na kaflu): nie wszczepi się, handlarz daje połowę, a czyści
go Medyk szóstą usługą okna „Oczyszczenie” (TECHNIKA + Cyberinżynieria, porażka niszczy). Decyzje
na górze `decyzje-i-uproszczenia.md`, umowy na górze `postac` i `ekwipunek`, E2E
`54-cyborgizacje/t80-wyciecie`. Plik `etap-80-chrom-wyciety-w-terenie.md`.

**Weryfikacja chromu (etap 79, zlecenie MG z 04.12) — ✅ 09.12 (79a–79z), wdrożona 13.12;
jedna migracja `20261205100000_character_held_owner` (79d2).** Każdy z 96 wpisów katalogu ma ocenę
w `chrom-macierz.md` („Podsumowanie po etapie 79”: ✅ 54, 🟡 3, 📝 2, 📜 37, ⚠️ 0), zatwierdzone
na bramce działa na serwerze: ręka biologiczna, pamięć czipów, „Przejmij / Oddaj”, cyberbroń
i broń wbudowana jako wiersze `chrome:`, tarcza z ręki, Cyberdek, Sandevistan, Rolki, pary,
pancerz z chromu, EMP gaszące chrom (z nazwami w przypomnieniu tury od 79z), Radar/Sonar, słuch,
gaz, Sieć wymaga Złączy, schowek w ciele i chrom z ciała. Co z tego jest zasadą domową albo
uproszczeniem — sekcje 79d1–79h2 i „Rewizja decyzji o chromie” na górze
`decyzje-i-uproszczenia.md`; umowy — sekcje `postac`, `atak`, `ekwipunek`, `mapa`, `siec`.
`cyberware.json` (nowe pola z `parse-manual.py`) i `cyberware-icons.json` (76b) wgrane na VPS 13.12. E2E: punkt `chrom-start`, pętla
`t79-katalog`, konfiguracje `54-cyborgizacje/t79-k*` i `t79-h1-zmysly`; T79 ✅ w `testy.md`.
Pełny akapit z 79h2: `archiwum/od-czego-zaczac.md`.

**Chrom: dopasowanie przed zakupem (etap 78, zlecenie MG z 04.12) — ✅ 04.12 (78a–78b),
wdrożone 13.12, bez migracji.** Karta wpisu chromu w Kompendium ma nad rzędem zakupu linię „✓/⚠
<postać>: …” z odsyłaczem do podstawy („Cyberręka →”), lista — znaczek ✓/⚠ przy opcjach; gracz
bez podstawy kupuje dopiero drugim kliknięciem „Kup mimo to” (MG od razu), a podstawa
w Wyposażeniu liczy się jak wszczepiona. Werdykt i zdania liczy `shared` (`chromefit.ts`), UI to
`ChromeFit.tsx` + `useBuyTarget` (umowy na górze `postac`). E2E: ostatni krok `t77-chrom-u-medyka`.

**Chrom u Medyka (etap 77, zlecenie MG z 03.12) — ✅ 04.12 (77a–77d), wdrożone 13.12, bez migracji.**
Gracz kupuje chrom w Kompendium do Wyposażenia, a wszczepia, wyjmuje i leczy terapią wyłącznie
u Medyka z Chirurgią stojąc obok jego figury: okno „🦾 Cyborgizacje…” (`chrome:offer` /
`chrome:operate`), Testy z karty Medyka, pieniądze na jego kartę; Medyk gracza zatwierdza
„Operuję”. Półkę chromu do poziomu 3 po cenie katalogowej ma od 09.12 **Doktor Kostka**
(„Zakład ripperdoca”, 66j); Doktor Wróbel do 09.12, dziś już nie. Umowy na górze `postac` (także kształt Medyka-NPC-a we wzorcu)
i `ekwipunek`; E2E `54-cyborgizacje/t77-chrom-u-medyka`, T6a 6.3 i `t76` przepięte. **Punkty
`po-T6a` / `po-T6` są sprzed 77** (decyzja MG, `zaleglosci.md`). Pełny akapit z 77c:
`archiwum/od-czego-zaczac.md`.

**Przebudowa pościgu (etap 72, zlecenie MG z 15.11) — wszystkie podetapy zrobione (72a–72g2,
19–21.11); czeka na stół MG** (otwarte kryteria: balans „Reklamacji” i oględziny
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

**Zakładka „Cyborgizacje” (etap 76, zlecenie MG z 02.12) — ✅ 03.12 (76a–76d), wdrożone 13.12, bez migracji.**
Karta pokazuje chrom oknami części ciała wokół sylwetki (kratki z ikoną i krótką nazwą, „+”
montujące w to miejsce, panel szczegółów z opisem z Kompendium), tabeli nie ma (umowy na górze
`postac` i `karta`). `cyberware-icons.json` (poza gitem) wgrany na VPS 13.12. E2E `54-cyborgizacje/t76-sylwetka` (`@szybkie`, `po-T6`).
Plik etapu `etap-76-cyborgizacje-sylwetka.md`, rzeczy poza zakresem w `POMYSLY.md` (03.12).

**Klinika weterynaryjna (etap 66h, zlecenie MG z 28.11) — 66h1 i 66h2 zrobione 28.11, wdrożone 28.11.**
Scena przykładowa `data/public/scenes/klinika-weterynaryjna/` (Doktor Wróbel Medyk R8, ranny
Kolec na stole, depozyt broni, bez Sieci) i plan testów leczenia (30 kroków) w pliku etapu.
**Płatne leczenie u NPC-a działa** (umowa na górze `ekwipunek`): karta NPC-a z `medicalService`
(u MG „Przyjmuje pacjentów” w panelu „Leczenie”, we wzorcu `system.medicalService`), gracz przy
figurze → „🩺 Leczenie…” → zabiegi z PT do odznaczenia i nocleg, cena = próg najwyższego PT (s. 225),
zapłata z góry bez zwrotów, Testy rzuca serwer z karty lekarza. **Następne: 66h3** — stałe E2E
`49-leczenie/t66h-*` wg macierzy w pliku etapu (wzór przebiegu: `99-klinika/leczenie.spec.ts`).
Bliźniak kliniki od 29.11: **płatna naprawa u technika-NPC-a** (`repairService`, „🔧 Naprawa…”,
Piotrówna przyjmuje; umowa na górze `ekwipunek`), wdrożona 13.12.
Od 29.11 **„Resetuj” przy scenie ze wzorca** wstawia ją od nowa i kasuje karty, sklepy, auta
i Sieć starej kopii (`scene:reset`, umowa na górze `mapa`), wdrożone 13.12 (migracja).
Od 29.11 **cel w ciemności daje −4, w półmroku −1 do ataku**, a noktowizor (dodatek, wbudowany,
cyberoko) je zeruje (umowa na górze `atak`), wdrożone 13.12. **Tryb wzroku wybiera rządek ikon „Wzrok”** w lewej belce pod PANCERZ · RUCH · EMP
(zwykłe / noktowizja / termowizja, klik wybiera tryb od razu; są tylko tryby, które postać ma czym
włączyć — podział od etapu 85 wyżej); tryby rozłączne, oba zerują kary za ciemność i dym, **domyślnie zwykłe — także
z cyberokiem** (umowa na górze `atak`), wdrożony 13.12.

**Noktowizja i termowizja na mapie (etap 75) — ✅ 29.11, wdrożone 13.12** (migracje
`20261129200000_token_heat` i `20261129230000_token_hot_until_round`). Posiadacz cyberoka
„Widzenie w ciemności/podczerwieni/UV” na ciemnej scenie widzi — wg trybu z rządka „Wzrok” —
w noktowizji teren i figury do 20 m zielonymi kratkami, a w termowizji ciepłe figury jako plamy
bez nazwy (`thermal:sync`, „?” po zgubionej), ma pasek
wykrytych przy prawej krawędzi (plama „Stoisz w świetle” i granica zasięgu noktowizji
usunięte 02.12, MG). Wszystko tylko u niego, także przy wspólnym widoku. Umowy na górze
`mapa`, E2E `53-wzrok/t75-noktowizja`. Czeka na stół MG; dwie uwagi z rozegrania
(kolejka „Przed walką” u kolegi, korytarz za taśmociągiem) w `zaleglosci.md`.
Od 29.11 **zmiana pancerza w walce kosztuje Akcję za gest** (`armor:wear`, zasada domowa na górze
`decyzje-i-uproszczenia.md`), wdrożona 13.12.

**Tablica nowego MG i zgłoszenia (etap 74) — ✅ 26.11, wdrożone 28.11** (dwie migracje). Zgłoszenia
czyta administrator w panelu; plik `etap-74-tablica-zgloszenia.md`.

**Weryfikacja Ról (etap 71) — ✅ 18.11.** Stan Ról: `role-macierz.md`, co zostało prozą —
`decyzje-i-uproszczenia.md` („Role po weryfikacji”). Testy Zdolności: `52-role/t71-<rola>`.
Parafraza zdań podręcznika w reszcie kodu — **etap 73** (plik do napisania).

**Na VPS stoi kod z 13.12 (wieczór, `d57b1415`), bez trzech sesji z 16.12: przeglądu Ulepszania, naprawy pancerza z chromu i zaległości (główne wdrożenie: `eb4fe415`, 120 migracji, ostatnia
`20261213120000_merchant_animals`; poprzednio `f9aa68e7` z 28.11).** `data/private/cpred` na VPS zgodne
z PC co do sumy. Stan sprzed: baza `snapshot-2026-12-13-1756`, dane
`vtt-data/backups/private-przed-2026-12-13.tgz`. Sceny przykładowe wstawione wcześniej mają stare karty
i sklepy — MG klika „Resetuj”. Boty po wdrożeniu niesprawdzone (gateway na PC był wyłączony). Przed kolejnym wdrożeniem porównaj `git log` na VPS z `main`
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
- Liczby testów — w notatce ostatniej sesji niżej (16.12: `shared` 3877, serwer 2135,
  klient 619; 20.12: `shared` 3914, serwer 2152, klient 641; serwer spadł przy 77a, bo `surgery.test.ts` (#41) odszedł). Sumy w starszych notatkach są zaniżone, nie poprawiaj ich w dół.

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
| `mapa`      | figury, zaznaczanie, narzędzia, obiekty sceny, ściany, efekty, zamek drzwi, ukryta figura zauważona, ikony urządzeń, wspólny widok drużyny, okienko strefy przy marszu gracza, scena pościgu, jazda kierowcy i dryf, Manewr i taranowanie, przeszkody pościgu, sceny przykładowe, wzorzec zwykłej mapy, ulepszenia pojazdu, stojące auto na drodze, kreator pościgu i wbudowane drogi, załoga auta poza pościgiem, rama pościgu i pęd auta bez kierowcy, długa pętla drogi, ucieczka auta ręką MG, otarcie brył, wrak za autem, podpis w fotelu, furgon z wyglądu (`van-6`), przesadzanie foteli przy starcie, skręt z menu przed przeszkodą, wysiadka z jadącego tylko przeciągnięciem MG, światła, zamki, strefy i pojemniki we wzorcu, obszar straży we wzorcu, model jazdy etapu 72 (`chase-drive.ts`), jazda 72 na serwerze (`realtime/chase-drive.ts`) i sonda styku, widok sceny po rundzie pościgu (`emitSceneView`), Wyścig rundy (`realtime/chase-race.ts`), auto o prędkości 0 i skręt o dwa pasy, mapa kokpitu (duch, dopiski, dojazd), autopilot aut NPC-ów (`chase-autopilot.ts`), pasy, rola i prędkość startowa w kreatorze (`chaseEffectiveLanes`), okno „Pościg” MG (`ChaseWindow.tsx`, `startSpeed`, posiłki, przeszkoda na pas), plan rund pościgu (`chase-plan.ts`, karta `chaseplan`), portret figury wzorca (`figures[].portrait`), „Mistrz prostej” (`vehicle:straight`), zatrzymane auto zostające w tyle poza walką (`chase-coast.ts`), wysiadka gracza ze stojącego auta (`vehicle:exit`), sklep na karcie figury wzorca (`figures[].merchant`), reset sceny ze wzorca (`scene:reset`), przydział Twórcy i rzeczy handlarza poza półką we wzorcu, marsz przerywa tylko druga strona, miara drogi pościgu (`CHASE_MOVE_PER_SQUARE`), zderzenie zrzuca jadących motocyklem, Medycyna, PW i Rany NPC-a we wzorcu, drużyna za aktywną sceną (`bringPartyToScene`), zmysły figury i noktowizja (`FigureSenses`), termowizja (`Token.heat`, `thermal.ts`, `thermal:sync`), gorące ślady i pasek wykrytych (`heat.ts`, `DetectedBar.tsx`), „Stoisz w świetle” (`standingLight`), stożek noktowizji i termowizji (`SENSE_CONE_DEG`), Radar/Sonar (`realtime/radar.ts`, `markRadarMoved`, `radar:ping`), kopia osłon dla graczy przy ukrytej (`gmCopyFollows`), optyka NPC-ów i urządzeń (`figureObserves`, `dark-watch.ts`, `scope-sights.ts`), „podejdź sam” (`approachThen`, `map/approach.ts`) | 133  | 34      |
| `czat`      | rodzaje wierszy, `visibleTo`, filtr, `seq`, `gmrecovery`, „to dotyczy mnie”, grupy kart, kolor gracza, czyszczenie, gęsta karta rzutu, przebieg ataku, `/jako` za NPC-a, karta rzutu bez konta, karta Wyścigu (`chaserace`), karta planu rund tylko dla MG (`chaseplan`), avatar figury (`chatFigure`, `redactFigure`) | 24   | 3       |
| `serwer`    | Prisma i migracje, zdarzenia gniazda, zapisy karty, uploady, przykładowe portrety, tablica nowego MG (`introSeenAt`), zgłoszenia (`Report`, zrzut poza `/uploads/`), AI jednej sesji (`Campaign.aiSession`) | 30   | 21      |
| `ui`       | okna pływające, `z-index`, motyw, skróty, dostępność, wejście, panel decyzji MG, kubek przestawiany i jego menu (Szczęście jako żetony), lewa belka bez ramek i dymek `HudTip`, grupa „Pojazd” w belce (`HudVehicle.tsx`) i jej decyzje kierowcy, portret za kierownicą, NPC-e sceny w „Postaciach”, Panel MG z „Kopiuj link”, tablica „Jak działa VTT” i okno „Zgłoś”, kolejka „kto na wierzchu” (`windowStackStore`), sprawa panelu decyzji z karty postaci (`characterId`), odsyłacz do Kompendium (`reveal`), Poradnik pod „?” (`HelpWindow.tsx`, `ChromeGuide.tsx`), most „Wymiana” ↔ „🦾 Cyborgizacje…” i odnowione okno Medyka (84b), „Sterowanie” i „Rozkaz” psa w belce (`HudAnimalOrders.tsx`, 83d), zakładki panelu administratora (`AdminPage.tsx`) | 57   | 19      |
| `kosci`     | kubek, `rollFormula`, wezwania i prośby o Test, tabele losowe, PT od MG, ustawienia MG poza kolejką kości (`onDial`), rzut z własnym zdarzeniem (`PendingDirect`: Sieć, targ, leki), wezwanie Wyścigu | 30   | 3       |
| `tura`      | budżet Akcji i metrów, kolejka, trasa, ruch przez ściany, skok, walka z zauważenia, inicjatywa rzucona we własnej turze, pytanie MG o przekroczenie, Percepcja w drodze (z linią wzroku), ukryte figury, skradanie, kropki ataków, kierowca bez Biegu, Test jazdy w Akcji Ruchu, darmowa ręka MG, napis wiersza Akcji, taran raz na turę, spóźniona inicjatywa rundy 1, krok planera w jednym oku, „Następna tura” z widzianą turą, kierowca: Akcja Ruchu w `vehicle:drive` i hak końca tury, runda bez tury (Wyścig), kierowca bez metrów, pasek „Poza zasadami” (budżet, poza turą, wysiadka z jadącego auta), metry Biegu z Rolek i koszt Skoku z chromu (`runBonusM`, `cpredChromeJumpCost`) | 52   | 9       |
| `atak`      | broń i dodatki, amunicja, obrażenia, pancerz, rany krytyczne, trucizna na ostrzu, auto-unik, strach z Konfrontacji, auto jako cel, broń pokładowa, wybór celu ze stosu, skutki amunicji po karcie ataku, ikona gołych rąk, broń dwuręczna w rękach przy tarczy, strzał w koło i sufit prędkości (`cpredVehicleTopSpeed`), szyby motocykla tylko w koszu, stożek śrutu per cel (`judgeCone`), atak w auto bez Celowania (`vehiclePlainShot`), dodatki wbudowane (`builtInAttachmentIds`), ciemność przy celu i noktowizja (`cpredDarknessModifiers`), strzał podgrzewa strzelca (`cpredShotHeatsShooter`), włącznik noktowizora broni (`nightSightOn`, `weapon:night-sight`), cyberbroń jako wiersz broni (`cyberweapons.ts`, `chrome:`, wolna dłoń), broń wbudowana i tarcza z ręki (`cpredMountChromeCarrier`, `chromeshield.ts`), pancerz z chromu i zdzieranie wszystkich źródeł (`chromeplating.ts`, `armorAlso`) | 73   | 10       |
| `statysta`  | figura z kartą, `statBlock`, Wartość bojowa, `token:stat` (tylko zmienione grupy), wzorce, pełna karta bez sześciu pól, rany każdej karty na żetonie | 20   | 3       |
| `karta`     | strony i zakładki, panele, `sheet.css`, walidacja list, usuwanie przedmiotu, „Używane” i „Plecak”, czekanie na autozapis (`characterSaved`), strona „Cyborgizacje” bez tabeli i „+” do Kompendium, chrom i czipy z plecaka na karcie (`BackpackChrome.tsx`, `chrome-backpack-ui.ts`, `focus.itemId`) | 15   | 13      |
| `postac`    | kreator, PD i awanse, koszyk i cofanie awansów, Role i Zdolności, cyborgizacje, chrom zmieniający liczby, ekonomia, Test montażu gracza, pojazdy i Tabor, Tabor jako stan auta (`fleet.ts`), naprawa i montaż Technikiem (`repair-work.ts`), skutki Ulepszania na wierszu (`itemupgrade.ts`), Praca Twórcy (`fabrication.ts`), kriopompa (`cryo.ts`), Lojalność na zamknięciu sesji (`teamloyalty.ts`), zasoby narracyjne Ról (`role-records.ts`: fani, Pogłoski, publikacje, wezwania), pakiet Krawędziarza (`edgerunnerKits`, `kitPicks`), wybór Farmaceutyków (`pharmaPicks`), zamiana Roli MG (`gmSwap`), testy Ról w `52-role`, okna sylwetki, `limb`, czipy i montaż w miejsce (`cyberwareBodyWindows`, etap 76a), chrom tylko u Medyka przy figurze (`chromeclinic.ts`, `chrome:*`, etap 77a), okno „🦾 Cyborgizacje…” (`ChromeClinicWindow.tsx`, `surgeonNear`, etap 77c), Medyk-NPC z półką chromu we wzorcu i E2E `t77` (etap 77d), czy chrom pasuje przed zakupem (`chromefit.ts`, etap 78a), werdykt i „Kup mimo to” w Kompendium (`ChromeFit.tsx`, `useBuyTarget`, etap 78b), ręka biologiczna, System nasłuchowy, pamięć czipów i rana w pudełku (`bioLimb`, `extraSlots`, `knownChips`, `CYBERWARE_INJURY_BOXES`, etap 79d1), „Przejmij / Oddaj” i Umiejętność czipu przed zapłatą (`heldOwnerId`, `character:gm-hold`, `requireChipSkill`, etap 79d2), broń i dek do wbudowania w oknie Medyka, Cyberdek w ręce (`builtIn`, etap 79e2), pary, dopalacz prędkości i Sandevistan (`pair`, `speedware`, `sandevistan.ts`, etap 79f), chrom wyłączony EMP (`empOff`, `chromeemp.ts`, `cpredWorkingCyberware`, etap 79g2), słuch, gaz, hukbłysk i Złącza z chromu (`chromeair.ts`, `cpredAmmoGuard`, `hearingPerception`, `cpredJackInProblem`, etap 79h1), chrom z ciała (usługa `harvest`, `performHarvest`, etap 79h2), przypomnienie EMP z nazwami chromu (`cpredEmpReminder`, karta tylko gracza, etap 79z), chrom wycięty w terenie i Oczyszczenie (`fieldharvest.ts`, `chrome:cut`, usługa `clean`, etap 80), zakupy chromu 84a (`dirtyFoundation`, `missingBuiltIn`, `toGear`, targ Fixera na półce Medyka), kompendium chromu 84c (`chromemechanics.ts`, `ChromeCatalogFilterBar`, `compendium-chrome-ui.ts`, portfel i robocizna), opłacony montaż (`fittingPaid`, `gear-paid:`), kwatera firmy dla Korpo (`cpredHousingOffers`), zwierzę przy karcie pana (`animalsOf`, `animalMasterId`) | 95   | 4       |
| `ekwipunek` | płatne leczenie u lekarza-NPC-a (`clinic.ts`), wiersze wyposażenia, przekazanie, łup (także ciała graczy), handel, sklepy, asortyment handlarza z kompendium, zasięg, półka chromu Medyka (`cpredAssortmentCyberware`), amunicja bez dna, egzoszkielet, latarka z ekwipunku, narkotyki i fiolki, siatka okna „Wymiana”, zgoda z góry, odświeżanie po naklejkach, znaczek „w użyciu”, zakup auta z modelu, warsztat (ulepszenia i naprawa auta), auto bokiem i „w garażu”, grafika auta to model i skala miniatur, postać na karcie przekazania, zasięg ręki do figury spoza siatki, targ przy ladzie i raty Fixera (`haggling.ts`), obudowa maszyny (`casing.ts`), pancerz w walce za Akcję (`armorwear.ts`), filtry i sortowanie Kompendium i półki (`catalogsort.ts`), chrom z Kompendium do Wyposażenia (`cpredCatalogBoughtRow`), schowek w ciele i czipy z ciała w łupie (`chromestash.ts`, `stash`, `chip:`, etap 79h2), brudny chrom (`dirty`, połowa ceny, etap 80), sklep ripperdoca (`ownGearHidden`, `MerchantSection`, `ItemInfoPopover`, etap 84), zwierzęta na ladzie (`animalstock.ts`, `merchant:animal`, etap 87) | 63   | 3       |
| `czas`      | zegar świata, kalendarz, `statEffects`, leczenie po dobie, dawki i uzależnienia (`chems`), czas pracy z karty rzutu (`roll:clock`), Prowizorka w przemiataniach i czas zabiegu, tydzień w kriośnie, tydzień kalendarza (`gameWeekIndex`) | 23   | 2       |
| `siec`      | Programy, LOD, demony, piętra architektury, dek jako towar, strefy bronione, kamery (także w ciemności), rozbrajanie, Sieć ze sceny, jedna próba i pamięć sukcesów, strzał z urządzenia, strefa tylko z marszu gracza, widok runu z rundą, strefa rozbrojona w Sieci, okno jednego piętra i ładunek bez szybu, pełny wiersz czatu zamiast skrótu, przejęta figura urządzenia (`operatorOf`, `netDeviceUse`), marsz drona, oczy urządzeń, figury wyciszone (`net-off`), pasek „Oczy i urządzenia”, Sieć ze sceny wg rodzaju, strefy i drzwi w „Instalacjach”, obszar straży od figury, okienko strefy, automat obrony Sieci i hamulec MG, „Włącz / Wyłącz w Sieci” MG i przeszukanie wyłączonego, Maskowanie piętro po piętrze, czerwone ślady bez Maskowania, Programy za wyjściem, rzut Sieci na kubek ze Szczęściem, „Zapomnij” sceny czyści Sieć, wykrycie w Sieci zakłada starcie, podłączenie wymaga Złączy interfejsu (`NET_NO_PLUGS`) | 37   | 13      |
| `boty`     | silnik (Basalt / llama-server) i próbkowanie NPC-ów, RAG, reindeks, dziennik i baza wiedzy, brama AI, mózg psa: profil, rozkazy i tura „Samodzielnie” (83d), pies poza walką: sprawy, obcy, węch (83e), przymus, Wróg, rana pana i huk (88a), pamięć osób (`animal-memory.ts`, 88b), inicjatywa w spokoju i dymek bez czatu (`animal-idle.ts`, `animal:bubble`, 88c) | 19   | 22      |
| `dane`      | `parse-manual.py`, kompendium poza repo, tabele z podręcznika  | 10    | 12      |
| `kopie`     | `snapshot`, `archive`, paczki ZIP, wczytanie kampanii, „czeka na gracza”, kopie kampanii i cofnięcie, sklep i bot w paczce, zgłoszenie karty gracza, pojazdy w paczce, auta na scenie pościgu, przeszkody poza paczką, pasy i zamiary aut w paczce, ciepło figury we wzorcu i paczce | 24   | 6       |
| `ogledziny` | CDP i Playwright MCP, zrzuty, dwie sesje, `window.confirm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 0    | 133     |
| `testy`     | vitest, migotanie, `tsc --noEmit`, środowisko dev                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 0    | 191     |


## Notatki z dwóch ostatnich sesji

Starsze — w całości w `archiwum/dziennik-sesji.md`.

### Sesja 21.12 (trzecia) — etap 91: wygląd pancerzy i czytelny zakup

**Zrobione (`shared` + serwer + klient, bez migracji, niewdrożone; decyzje MG na starcie: jedna sztuka zostaje,
trzy sylwetki po OB, nowe ikony zamiast rysunku MG).** Zakup był pojedynczy od 24.11 — mylił dwukrotny wiersz
na karcie i ikona bez osłony głowy. Widok rzeczy (`CpredItemView`) niesie teraz `sp`. Rozstrzygnięcia do słowa
MG: `etap-91-wyglad-pancerzy.md`.

- Testy: `shared` 3914, serwer 2160, klient 643, ESLint, `tsc`. E2E: nowy `99-pancerz/wyglad` 4/4, regresja
  46a, 66g, K11, K15, `99-obudowa`, `99-pancerz/pancerz` 39/39.
- Oglądane w Firefoksie (karta, Kompendium, sklep Piotrówny) i Chromium (kreator), zrzuty z E2E. **Nie
  obejrzane:** okno oględzin figury i karta wieżyczki („Cała maszyna”).
- **Następne:** wdrożenie razem z 88–90; oko MG na ikony.

### Sesja 21.12 (druga) — etap 90: czytelny panel administratora

**Zrobione (`shared` + serwer + klient, migracja `20261221200000_campaign_ai_session`, niewdrożone; decyzje MG na
starcie: tylko dostęp sesji do AI, bez startu silnika z panelu; na jedną sesję; przeniesienie po potwierdzeniu;
zakładki ze startem na „Teraz”).** Wybór administratora `Campaign.aiSession` wygrywa ze zgodą, „Udostępniam AI”
i kontem właściciela, leży w bazie, więc przeżywa restart. „Przejmij AI” i trasa `/api/admin/ai/take` usunięte.
Rozstrzygnięcia do słowa MG: `etap-90-panel-administratora.md`.

- Testy: `shared` 3914, serwer 2160 (+4 w `ai-access.test.ts`), klient 643 (+2), ESLint, `tsc` wszystkich
  pakietów. E2E: nowy `01-dym/t90-ai-sesji`, przepięte i zielone t53, t44d, t74, t2d, t9a-konta, t9b (22/22
  z t9a), z `t6b` tylko krok 6.9a od `po-T6a` (reszta nie dotyka panelu, a pełny przebieg nadpisuje punkt
  `po-T6`). Jeden krok t44d pominięty — wymaga żywego gatewaya.
- Oglądane w Firefoksie (zrzuty E2E, 1280 i 420 px). **Nie obejrzane:** panel z działającym modelem (plakietka
  „działa”, zielone „AI włączone”) i prawdziwa odpowiedź bota po „Włącz AI” — na atrapie gatewaya sprawdza ją
  `ai-access.test.ts`.
- **Następne:** wdrożenie razem z 88 i 89; oko MG na panel.
