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
| ⬜ otwarty   | **79** Weryfikacja chromu: ocena 96 wszczepów, bramka MG, doróbki, E2E zakupów i montaży (🟨 projekt 04.12, `etap-79-chrom-weryfikacja.md`; **79a ✅ 04.12** audyt — `chrom-macierz.md`; **79b ✅ 04.12** punkt `chrom-start` i pętla `t79-katalog`; **79c1 ✅ 04.12** rozegranie, K16/K18/K19, lista bramki; **bramka MG ✅ 04.12**; **79c2 ✅ 04.12** K01–K04, K06, K09, K13, K15, K20; **79d1 ✅ 04.12** B3, B4, B5, B7, G8, G17; **79d2 ✅ 05.12** B6, B8, U1–U3, K07 (migracja `20261205100000_character_held_owner`); **79e1 ✅ 05.12** cyberbroń G3, G3b, K12; **79e2 ✅ 05.12** broń wbudowana, tarcza, Cyberdek, K12b; **79f ✅ 05.12** Sandevistan, Rolki, Dopalacz skoku, pary, K05/K08/K10; **79g1 ✅ 05.12** pancerz z chromu, K11; **79g2 ✅ 05.12** EMP wyłącza chrom, K17; **79h1 ✅ 05.12** Radar/Sonar, słuch, gaz, notki, Sieć wymaga Złączy; **79h2 ✅ 05.12** schowek i chrom z ciała; następne **79z** — zamknięcie); **72** Przebudowa pościgu: prędkość, pasy ruchu i kokpit kierowcy (🟨 projekt 15.11, `etap-72-poscig-kokpit.md`; **72a ✅ 19.11** rdzeń w `shared`, **72b1 ✅ 19.11** serwer nowej jazdy z migracją `20261119200000_chase_speed_lanes`, **72b2 ✅ 20.11** grupa „Pojazd” w belce i bieżnia, **72c ✅ 20.11** Wyścig, **72d1 ✅ 20.11** belka w pełnym kształcie z migracją `20261120200000_chase_swerve_round`, **72d2 ✅ 20.11** mapa kokpitu, **72e ✅ 20.11** autopilot aut NPC-ów z migracją `20261120230000_chase_intent_gap`, **72f1 ✅ 20.11** kreator: pasy, prędkość startowa, goni / ucieka, zamiar, wzorzec i paczki, **72f2 ✅ 21.11** okno „Pościg” z migracją `20261121100000_chase_start_speed`, **72f3 ✅ 21.11** plan rund (bez migracji), **72g1 ✅ 21.11** nowa scena przykładowa pościgu „Reklamacja” (`etap-72g-reklamacja.md`) rozegrana w przeglądarce, **72g2 ✅ 21.11** stały E2E `t72g-reklamacja`, sprzątanie starego kodu jazdy, decyzje MG z rozegrania — **wszystkie podetapy zrobione, wdrożone 21.11, czeka na stół MG**); **73** Parafraza zdań podręcznika w reszcie kodu (⬜ decyzja MG 18.11, ~535 ciągów, plik etapu do napisania); **70** Przebudowa netrunningu: okno jednego piętra i przejęte urządzenia na mapie (🟨 zrobione 12–14.11, `etap-70-siec-przebudowa.md`: **70a** okno jednego piętra, **70b** przejęta wieżyczka i kamera, **70c** dron, oczy, pasek, **70d** obszar straży, Sieć ze sceny wg rodzaju, okienko strefy, **70e** automat LOD-u i Demona z hamulcem, **70f ✅ 14.11** wzorce 66b/66e pod nowe reguły i rozegranie; czeka na wdrożenie (70d z migracją `20261113180000_net_scene_installations`) i stół MG); **69** Lewa belka bez ramek (🟨 zrobione 11.11, czeka na wdrożenie i oględziny MG przy stole); **68** Warsztat: ulepszenia auta za ed i naprawa (🟨 zrobione 06.11, czeka na wdrożenie i oględziny MG przy stole); **67** Zakup pojazdu (🟨 zrobione 06.11, czeka na wdrożenie i oględziny MG przy stole); **66h** Scena przykładowa „Klinika weterynaryjna” i plan testów leczenia (🟨 **66h1 ✅ 28.11** scena + plan, **66h2 ✅ 28.11** płatne leczenie u NPC-a, `etap-66h-klinika-weterynaryjna.md`; 66h3 stałe E2E otwarte); **66g** Scena przykładowa „Sklep Piotrówny” (🟨 zrobione 25.11, `etap-66g-sklep-piotrowny.md`, czeka na wdrożenie i stół MG); **66f** Scena przykładowa „Hacienda Malcolma” (🟨 zrobione 24.11, `etap-66f-hacienda-malcolma.md`, czeka na wdrożenie i stół MG); **66e** Scena przykładowa „Po zamknięciu” (🟨 zrobione 07.11, obejrzane w Firefoksie; rozegrana w przeglądarce do końca 07.11 — znaleziska w `zaleglosci.md` (27; pkt 18 i 19 nie, decyzja MG; 13 naprawionych 07.11); czeka na naprawę reszty, stół MG i wdrożenie); **66** Sceny przykładowe (🟨 zrobione 31.10, czeka na oględziny MG przy stole i wdrożenie; **66b** „Fabryka dronów” 🟨 zrobione 31.10, tak samo (netrunner obejrzany w przeglądarce 07.11, poprawki czekają na wdrożenie)); **65** Scena pościgu i walka pojazdów (🟨 65a–65e ✅ 30–31.10, czeka na oględziny MG przy stole); **62** Sieć ze sceny (🟨 zrobione, czeka na oględziny MG na VPS po wdrożeniu); **61** Skradanie się (🟨 zrobione, czeka na słowo MG o rozstrzygnięciach); **28** Wdrożenie na VPS (🟨 działa na `https://vtt.tatanga.eu` z botami od 18.10; zostały off-site, utwardzenie, monitoring); **43b**, **43c** (UI walki); **60** Czytelny czat (zlecenie MG z 24.10; 🟨 60a–60c ✅, czeka na oględziny MG z pierwszego kryterium); T10; refaktoryzacja odłożona (MG 18.10) |
| ✅ ukończone | 01–11, 13–20b, 23a–27f, 27h–27l, 29a–30d, 31–35, 37–42c, 43a, 44a–44d, 45, 46a1, 46a2, 46c1, 46c2, 46b1, 46b2, 47a, 47b, 48a, 48b, 48c, 49a, 49b, 50a, 50b, 50c, 51, 52, 53, 54, 55, 56, 57 (57a–57c), 58 (58a–58d), 59 (59a–59c), 63 (63a–63b; 63c wycofane 29.10), 64 (64a–64c), 71 (71a–71h2), 74 (74a–74b), 75 (75a–75d), 76 (76a–76d), 77 (77a–77d), 78 (78a–78b) (ostatni zamknięty: 78, 2026-12-04, niewdrożony) |
| ⛔ wycofane  | 12, 21, 22 (głos), 27g (wydajność), 36 (makra), 66c i 66d (wzorce pościgu skasowane 21.11, MG — zastąpiła je „Reklamacja” z 72g1); 27, 29, 30, 38 rozdzielone na etapy literowane |

Pełna tabela z nazwami i datami: `archiwum/tabela-etapow.md`.

## Od czego zacząć

**Weryfikacja chromu (etap 79, zlecenie MG z 04.12) — 🟨 79a–79h2 i bramka MG ✅, następne 79z.**
Wzorem etapu 71. **Macierz `chrom-macierz.md`** (96 wierszy, reguły przekrojowe, lista bramki), wynik
bramki w „Decyzje bramki” `etap-79-chrom-weryfikacja.md`. **Następne: 79z** — zamknięcie (pełne
`54-cyborgizacje`, drugie rozegranie „Dnia w Klinice”, macierz przeliczona, T79 ✅; checklista
w pliku etapu). Działa już (niewdrożone):
z 79d1 (bez migracji) opcja „jedyna w ręce / nodze biologicznej” (`bioLimb`), System nasłuchowy
+5 cyberaudio, pamięć czipów (`knownChips`), karta UC statysty tylko dla MG, Rana Krytyczna
zamyka pudełko, czip w walce za Akcję; z 79d2 (**migracja**
`20261205100000_character_held_owner`) „Przejmij / Oddaj” przy ostrej cyberpsychozie (panel
decyzji MG, postać przepisana na MG, gracz ogląda kartę), Umiejętność Czipu Umiejętności przed
zapłatą, „W Kompendium →” i rodziny na półce Medyka — umowy na górze `postac` i `ui`; z 79e1 (bez
migracji) **cyberbroń jako zapisany wiersz broni `chrome:<id wszczepu>`** (`cyberweapons.ts`, poza
limitem rąk, „druga ręka wolna”, Ulepszanie Technika) — umowa na górze `atak`; z 79e2 (bez migracji)
**broń wbudowana w rękę** (broń z Wyposażenia przechodzi w wiersz `chrome:` przy montażu, wraca po
wyjęciu; wybór obowiązkowy w oknie Medyka i u MG w Kompendium — `BuiltInPicker`), Wysuwany granatnik,
**tarcza z ręki** (wiersz pancerza `chrome:`, „Rozłóż / Złóż”, `armor:shield-swap`) i **Cyberdek**
(`cyberdeck.builtIn`, +1 gniazdo, wyjęcie niszczy dek) — umowy na górze `atak` i `postac`; z 79f (bez
migracji) **opcje „w parze” od drugiej sztuki** (`pair`), **Sandevistan** (kafel w Akcjach i guzik na
karcie, `character:sandevistan`, stan `sandevistan` na karcie, godzina przerwy na zegarze świata),
**jeden dopalacz** (`SPEEDWARE_TAKEN`), Rolki +6 m przy Biegu (`runBonusM`), Skok za 4 m z Dopalaczem
skoku — umowy na górze `postac` i `tura`; z 79g1 (bez migracji) **pancerz z chromu** — Pancerz
podskórny i Splot skórny to wiersze pancerza `chrome:<id>/head` i `…/body` (`chromeplating.ts`),
lokacja bierze najwyższą OB, trafienie zdziera każde źródło lokacji z chromem (`armorAlso` na
karcie obrażeń), 1 OB po dniu leczenia PW — umowa na górze `atak`; z 79g2 (bez migracji) **EMP
wyłącza chrom** — stan karty `empOff` (wylosowane wiersze, `chromeemp.ts`) do zejścia statusu EMP
figury (sprząta `releaseEmpOffOfToken` w `emitTokenUpsert`), skutki czytają `cpredWorkingCyberware`,
podstawa gaśnie z opcjami, pancerz z chromu i osłonięta kończyna odporne, ręka bezwładna (dłoń
zajęta), noga RUCH −4, dwoje oczu — Oślepiony, ramownica wg FAQ — umowa na górze `postac`; z 79h1
(bez migracji) **Radar/Sonar** — pik „nowego kontaktu” strzałką przy figurze i wierszem czatu
(`realtime/radar.ts`, umowa na górze `mapa`), **Ulepszony słuch +2** w Percepcji skradania
i ukrytych figur, **gaz z granatu** pomijany Filtrami nosowymi / Zapasem powietrza, dym bez kary dla
nich (zasada domowa), cyberoczy i Przeciwoślepiacz / Wygłuszacz przeciw łzawiącemu i hukbłyskowi
(`chromeair.ts`), notki wykrywacza kłamstw, Analizatora biochemicznego i Dopalacza zapachu,
**Sieć wymaga Złączy interfejsu** (`NET_NO_PLUGS`, pod EMP `NET_CHROME_EMP`) — umowy na górze
`postac` i `siec`; z 79h2 (bez migracji) **schowek w ciele** — pole `stash` wiersza (Kieszeń
podskórna: jedna sztuka, Ukryta kabura: broń do ukrycia, Wampirki: fiolka i „Wstrzyknij” bez Akcji;
`chromestash.ts`, `character:stash`), przeszukanie go nie widzi, i **chrom z ciała** — usługa „Z ciała”
okna Medyka (NPC leży albo nie żyje przy Medyku, Test o PT montażu, porażka niszczy, robocizna,
`performHarvest`), czipy z ciała w Przeszukaniu — umowy na górze `ekwipunek` i `postac`. **Przy wdrożeniu skopiuj na VPS `data/private/cpred/compendium/cyberware.json`**
(nowe pola z `parse-manual.py`). E2E: punkt `chrom-start`, pętla `t79-katalog`, konfiguracje
`54-cyborgizacje/t79-k*` (od 79d2 także `t79-k07-czipy`, od 79e1 `t79-k12-cyberbron`, od 79e2 `t79-k12b-wbudowane`, od 79f `t79-k05-k10-pary` i `t79-k08-dopalacze`, od 79g1 `t79-k11-pancerz`, od 79g2 `t79-k17-emp`, od 79h1 `t79-h1-zmysly`, od 79h2 `t79-k14-schowek`); T79 w `testy.md`. Otwartych `test.fail` etapu 79 nie ma (#89, #90 naprawione).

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
„Operuję”. **Doktor Wróbel** („Klinika weterynaryjna”) ma sklep „Łapa i Chrom” z półką chromu do
poziomu 3 po cenie katalogowej. Umowy na górze `postac` (także kształt Medyka-NPC-a we wzorcu)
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
- Model: Qwen3.8-27B UD-Q3_K_XL (~50 tok/s, VRAM 15,5 / 16,3 GB — na GPU nic nie dokładamy).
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
- Liczby testów — w notatce ostatniej sesji niżej (05.12, 79h2: `shared` 3692, serwer 2043,
  klient 562; serwer spadł przy 77a, bo `surgery.test.ts` (#41) odszedł). Sumy w starszych notatkach są zaniżone, nie poprawiaj ich w dół.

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
| `mapa`      | figury, zaznaczanie, narzędzia, obiekty sceny, ściany, efekty, zamek drzwi, ukryta figura zauważona, ikony urządzeń, wspólny widok drużyny, okienko strefy przy marszu gracza, scena pościgu, jazda kierowcy i dryf, Manewr i taranowanie, przeszkody pościgu, sceny przykładowe, wzorzec zwykłej mapy, ulepszenia pojazdu, stojące auto na drodze, kreator pościgu i wbudowane drogi, załoga auta poza pościgiem, rama pościgu i pęd auta bez kierowcy, długa pętla drogi, ucieczka auta ręką MG, otarcie brył, wrak za autem, podpis w fotelu, furgon z wyglądu (`van-6`), przesadzanie foteli przy starcie, skręt z menu przed przeszkodą, wysiadka z jadącego tylko przeciągnięciem MG, światła, zamki, strefy i pojemniki we wzorcu, obszar straży we wzorcu, model jazdy etapu 72 (`chase-drive.ts`), jazda 72 na serwerze (`realtime/chase-drive.ts`) i sonda styku, widok sceny po rundzie pościgu (`emitSceneView`), Wyścig rundy (`realtime/chase-race.ts`), auto o prędkości 0 i skręt o dwa pasy, mapa kokpitu (duch, dopiski, dojazd), autopilot aut NPC-ów (`chase-autopilot.ts`), pasy, rola i prędkość startowa w kreatorze (`chaseEffectiveLanes`), okno „Pościg” MG (`ChaseWindow.tsx`, `startSpeed`, posiłki, przeszkoda na pas), plan rund pościgu (`chase-plan.ts`, karta `chaseplan`), portret figury wzorca (`figures[].portrait`), „Mistrz prostej” (`vehicle:straight`), zatrzymane auto zostające w tyle poza walką (`chase-coast.ts`), wysiadka gracza ze stojącego auta (`vehicle:exit`), sklep na karcie figury wzorca (`figures[].merchant`), reset sceny ze wzorca (`scene:reset`), przydział Twórcy i rzeczy handlarza poza półką we wzorcu, marsz przerywa tylko druga strona, miara drogi pościgu (`CHASE_MOVE_PER_SQUARE`), zderzenie zrzuca jadących motocyklem, Medycyna, PW i Rany NPC-a we wzorcu, drużyna za aktywną sceną (`bringPartyToScene`), zmysły figury i noktowizja (`FigureSenses`), termowizja (`Token.heat`, `thermal.ts`, `thermal:sync`), gorące ślady i pasek wykrytych (`heat.ts`, `DetectedBar.tsx`), „Stoisz w świetle” (`standingLight`), stożek noktowizji i termowizji (`SENSE_CONE_DEG`), Radar/Sonar (`realtime/radar.ts`, `markRadarMoved`, `radar:ping`) | 126  | 34      |
| `czat`      | rodzaje wierszy, `visibleTo`, filtr, `seq`, `gmrecovery`, „to dotyczy mnie”, grupy kart, kolor gracza, czyszczenie, gęsta karta rzutu, przebieg ataku, `/jako` za NPC-a, karta rzutu bez konta, karta Wyścigu (`chaserace`), karta planu rund tylko dla MG (`chaseplan`) | 19   | 3       |
| `serwer`    | Prisma i migracje, zdarzenia gniazda, zapisy karty, uploady, przykładowe portrety, tablica nowego MG (`introSeenAt`), zgłoszenia (`Report`, zrzut poza `/uploads/`) | 29   | 21      |
| `ui`        | okna pływające, `z-index`, motyw, skróty, dostępność, wejście, panel decyzji MG, kubek przestawiany i jego menu (Szczęście jako żetony), lewa belka bez ramek i dymek `HudTip`, grupa „Pojazd” w belce (`HudVehicle.tsx`) i jej decyzje kierowcy, portret za kierownicą, NPC-e sceny w „Postaciach”, Panel MG z „Kopiuj link”, tablica „Jak działa VTT” i okno „Zgłoś”, kolejka „kto na wierzchu” (`windowStackStore`), sprawa panelu decyzji z karty postaci (`characterId`), odsyłacz do Kompendium (`reveal`) | 51   | 17      |
| `kosci`     | kubek, `rollFormula`, wezwania i prośby o Test, tabele losowe, PT od MG, wezwanie Wyścigu | 27   | 2       |
| `tura`      | budżet Akcji i metrów, kolejka, trasa, ruch przez ściany, skok, walka z zauważenia, inicjatywa rzucona we własnej turze, pytanie MG o przekroczenie, Percepcja w drodze (z linią wzroku), ukryte figury, skradanie, kropki ataków, kierowca bez Biegu, Test jazdy w Akcji Ruchu, darmowa ręka MG, napis wiersza Akcji, taran raz na turę, spóźniona inicjatywa rundy 1, krok planera w jednym oku, „Następna tura” z widzianą turą, kierowca: Akcja Ruchu w `vehicle:drive` i hak końca tury, runda bez tury (Wyścig), kierowca bez metrów, pasek „Poza zasadami” (budżet, poza turą, wysiadka z jadącego auta), metry Biegu z Rolek i koszt Skoku z chromu (`runBonusM`, `cpredChromeJumpCost`) | 49   | 9       |
| `atak`      | broń i dodatki, amunicja, obrażenia, pancerz, rany krytyczne, trucizna na ostrzu, auto-unik, strach z Konfrontacji, auto jako cel, broń pokładowa, wybór celu ze stosu, skutki amunicji po karcie ataku, ikona gołych rąk, broń dwuręczna w rękach przy tarczy, strzał w koło i sufit prędkości (`cpredVehicleTopSpeed`), szyby motocykla tylko w koszu, stożek śrutu per cel (`judgeCone`), atak w auto bez Celowania (`vehiclePlainShot`), dodatki wbudowane (`builtInAttachmentIds`), ciemność przy celu i noktowizja (`cpredDarknessModifiers`), strzał podgrzewa strzelca (`cpredShotHeatsShooter`), włącznik noktowizora broni (`nightSightOn`, `weapon:night-sight`), cyberbroń jako wiersz broni (`cyberweapons.ts`, `chrome:`, wolna dłoń), broń wbudowana i tarcza z ręki (`cpredMountChromeCarrier`, `chromeshield.ts`), pancerz z chromu i zdzieranie wszystkich źródeł (`chromeplating.ts`, `armorAlso`) | 68   | 9       |
| `statysta`  | figura z kartą, `statBlock`, Wartość bojowa, `token:stat` (tylko zmienione grupy), wzorce, pełna karta bez sześciu pól, rany każdej karty na żetonie | 20   | 3       |
| `karta`     | strony i zakładki, panele, `sheet.css`, walidacja list, usuwanie przedmiotu, „Używane” i „Plecak”, czekanie na autozapis (`characterSaved`), strona „Cyborgizacje” bez tabeli i „+” do Kompendium | 14   | 13      |
| `postac`    | kreator, PD i awanse, koszyk i cofanie awansów, Role i Zdolności, cyborgizacje, chrom zmieniający liczby, ekonomia, Test montażu gracza, pojazdy i Tabor, Tabor jako stan auta (`fleet.ts`), naprawa i montaż Technikiem (`repair-work.ts`), skutki Ulepszania na wierszu (`itemupgrade.ts`), Praca Twórcy (`fabrication.ts`), kriopompa (`cryo.ts`), Lojalność na zamknięciu sesji (`teamloyalty.ts`), zasoby narracyjne Ról (`role-records.ts`: fani, Pogłoski, publikacje, wezwania), pakiet Krawędziarza (`edgerunnerKits`, `kitPicks`), wybór Farmaceutyków (`pharmaPicks`), zamiana Roli MG (`gmSwap`), testy Ról w `52-role`, okna sylwetki, `limb`, czipy i montaż w miejsce (`cyberwareBodyWindows`, etap 76a), chrom tylko u Medyka przy figurze (`chromeclinic.ts`, `chrome:*`, etap 77a), okno „🦾 Cyborgizacje…” (`ChromeClinicWindow.tsx`, `surgeonNear`, etap 77c), Medyk-NPC z półką chromu we wzorcu i E2E `t77` (etap 77d), czy chrom pasuje przed zakupem (`chromefit.ts`, etap 78a), werdykt i „Kup mimo to” w Kompendium (`ChromeFit.tsx`, `useBuyTarget`, etap 78b), ręka biologiczna, System nasłuchowy, pamięć czipów i rana w pudełku (`bioLimb`, `extraSlots`, `knownChips`, `CYBERWARE_INJURY_BOXES`, etap 79d1), „Przejmij / Oddaj” i Umiejętność czipu przed zapłatą (`heldOwnerId`, `character:gm-hold`, `requireChipSkill`, etap 79d2), broń i dek do wbudowania w oknie Medyka, Cyberdek w ręce (`builtIn`, etap 79e2), pary, dopalacz prędkości i Sandevistan (`pair`, `speedware`, `sandevistan.ts`, etap 79f), chrom wyłączony EMP (`empOff`, `chromeemp.ts`, `cpredWorkingCyberware`, etap 79g2), słuch, gaz, hukbłysk i Złącza z chromu (`chromeair.ts`, `cpredAmmoGuard`, `hearingPerception`, `cpredJackInProblem`, etap 79h1), chrom z ciała (usługa `harvest`, `performHarvest`, etap 79h2) | 82   | 4       |
| `ekwipunek` | płatne leczenie u lekarza-NPC-a (`clinic.ts`), wiersze wyposażenia, przekazanie, łup (także ciała graczy), handel, sklepy, asortyment handlarza z kompendium, zasięg, półka chromu Medyka (`cpredAssortmentCyberware`), amunicja bez dna, egzoszkielet, latarka z ekwipunku, narkotyki i fiolki, siatka okna „Wymiana”, zgoda z góry, odświeżanie po naklejkach, znaczek „w użyciu”, zakup auta z modelu, warsztat (ulepszenia i naprawa auta), auto bokiem i „w garażu”, grafika auta to model i skala miniatur, postać na karcie przekazania, zasięg ręki do figury spoza siatki, targ przy ladzie i raty Fixera (`haggling.ts`), obudowa maszyny (`casing.ts`), pancerz w walce za Akcję (`armorwear.ts`), filtry i sortowanie Kompendium i półki (`catalogsort.ts`), chrom z Kompendium do Wyposażenia (`cpredCatalogBoughtRow`), schowek w ciele i czipy z ciała w łupie (`chromestash.ts`, `stash`, `chip:`, etap 79h2) | 58   | 3       |
| `czas`      | zegar świata, kalendarz, `statEffects`, leczenie po dobie, dawki i uzależnienia (`chems`), czas pracy z karty rzutu (`roll:clock`), Prowizorka w przemiataniach i czas zabiegu, tydzień w kriośnie, tydzień kalendarza (`gameWeekIndex`) | 23   | 2       |
| `siec`      | Programy, LOD, demony, piętra architektury, dek jako towar, strefy bronione, kamery (także w ciemności), rozbrajanie, Sieć ze sceny, jedna próba i pamięć sukcesów, strzał z urządzenia, strefa tylko z marszu gracza, widok runu z rundą, strefa rozbrojona w Sieci, okno jednego piętra i ładunek bez szybu, pełny wiersz czatu zamiast skrótu, przejęta figura urządzenia (`operatorOf`, `netDeviceUse`), marsz drona, oczy urządzeń, figury wyciszone (`net-off`), pasek „Oczy i urządzenia”, Sieć ze sceny wg rodzaju, strefy i drzwi w „Instalacjach”, obszar straży od figury, okienko strefy, automat obrony Sieci i hamulec MG, „Włącz / Wyłącz w Sieci” MG i przeszukanie wyłączonego, Maskowanie piętro po piętrze, czerwone ślady bez Maskowania, Programy za wyjściem, rzut Sieci na kubek ze Szczęściem, „Zapomnij” sceny czyści Sieć, wykrycie w Sieci zakłada starcie, podłączenie wymaga Złączy interfejsu (`NET_NO_PLUGS`) | 34   | 12      |
| `boty`      | llama-server, RAG, reindeks, dziennik i baza wiedzy, brama AI  | 10   | 10      |
| `dane`      | `parse-manual.py`, kompendium poza repo, tabele z podręcznika  | 9    | 12      |
| `kopie`     | `snapshot`, `archive`, paczki ZIP, wczytanie kampanii, „czeka na gracza”, kopie kampanii i cofnięcie, sklep i bot w paczce, zgłoszenie karty gracza, pojazdy w paczce, auta na scenie pościgu, przeszkody poza paczką, pasy i zamiary aut w paczce, ciepło figury we wzorcu i paczce | 24   | 6       |
| `ogledziny` | CDP i Playwright MCP, zrzuty, dwie sesje, `window.confirm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 0    | 131     |
| `testy`     | vitest, migotanie, `tsc --noEmit`, środowisko dev                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 0    | 173     |


## Notatki z dwóch ostatnich sesji

Starsze — w całości w `archiwum/dziennik-sesji.md`.

### Sesja 05–06.12 (osiemnasta) — etap 79h2: schowek i chrom z ciała (G13, G14, K14, krok K18)

**Zrobione (`shared`, serwer, klient, E2E; bez migracji).** Pytania na starcie (sześć): G14 —
**piąta usługa okna Medyka „Z ciała”**, ciało na wyciągnięcie ręki **Medyka**, tylko **NPC-e martwi
lub bez przytomności**; **czipy z ciała w Przeszukaniu, każdy** (w walce Akcja); schowek —
**przeszukanie nie widzi nigdy**; Kieszeń — **jedna sztuka z Wyposażenia**; Wampirki — **schowek
+ „Wstrzyknij”** bez Akcji. Decyzje w pliku etapu („79h2”) i w `decyzje-i-uproszczenia.md`
(„Schowek w ciele i chrom z ciała”).

- G13: `shared/chromestash.ts` — pole `stash` wiersza Wyposażenia / broni, `character:stash`
  (`realtime/chrome-stash.ts`: schowaj, wyjmij — w walce `CPRED_ACTION_STASH`; „Wstrzyknij”
  zatruwa wiersz `chrome:<Wampirki>` przez `cpredCoatBlade`), normalizacja `cpredWithSettledStashes`,
  `cpredLandedRow` zdejmuje schowek; łup filtruje `cpredStashHiddenRowIds` (`exchange.ts`,
  `inventory:take`). Klient: panel schowka w `CyberwareDetails` (`StashControl`), znaczek suwaka
  na kaflu (`.item-tile-stash`, właściciel i MG). Umowa na górze `ekwipunek`.
- G14: usługa `harvest` w `cpredChromeOffer(…, { bodies })`, `bodiesAt` + `performHarvest`
  (`surgeonSkillRoll`, PT montażu, porażka niszczy, robocizna, `clock` 240 / 120 min); okno grupuje
  ciała; czipy w łupie `chip:<id>` (`cpredBodyChipViews`, `cpredPullBodyChips`). Poprawka przy okazji:
  `cyberwareRemovalBlock` blokuje czipami tylko wyjęcie wiersza z Gniazdami. Umowa na górze `postac`.
- **E2E:** nowe `t79-k14-schowek` (5), krok G14 w `t79-k18-lup-wymiana` (6). Pełne
  `54-cyborgizacje`: **263 zielone, 1 czerwony** — K03 (znana zaległość, `openClinic` Iskry, ten sam
  `.context-menu`). Oglądane w **Firefoksie** (Adam: panel Wampirków, znaczek schowka w Wymianie;
  Kuba: zakładka „Z ciała” u Wróbel — zrzuty z E2E; poprawione po oględzinach: odmiana „pusty /
  pusta” i znaczek bez kółka, który czytał się jak „i”) i **Chromium** (MG, w E2E).
- Testy: `shared` **3692** (`chrome-79h2.test.ts`, 17), serwer **2043** (`chrome-clinic.test.ts` ›
  „79h2”, 7; macierz izolacji z `character:stash`), klient **562**.
- **Następne: 79z** — zamknięcie etapu 79.

### Sesja 05.12 (siedemnasta) — etap 79h1: Radar/Sonar, słuch, gaz, notki, Sieć (G10, G11, G12, G15, G16)

**Zrobione (`shared`, serwer, klient, E2E; bez migracji).** Pytania na starcie: 79h **dzielony na
79h1 / 79h2**; pik radaru — **strzałka przy figurze + wiersz czatu** dla gracza i MG; wyzwalacz —
**nowy kontakt**; wykrywacz kłamstw Analizatora stresu — **tylko notka** (zmienia bramkę). Decyzje
w pliku etapu („79h — podział i decyzje MG z 05.12”) i w `decyzje-i-uproszczenia.md` („Zmysły, gaz
i Sieć z chromu”).

- G10: `shared/radar.ts` (`radarStep`, róża kierunków), `realtime/radar.ts` w kolejce
  `checkSighting` + `markRadarMoved` z `performTokenMove`; `radar:ping` → `radarStore` →
  `RadarLayer` (zielona strzałka z falą, 5 s, nad zasłoną). Umowa na górze `mapa`.
- G11: `hearingPerception` + `rollSecretPerception(…, { hearing: true })` w skradaniu i ukrytych
  figurach. G12: `chromeair.ts` (`cpredAmmoGuard`, `CPRED_GAS_AMMO_IDS`, pole `check.inhaled`)
  w `resolveAmmoChecks` z `viaArea`; dym bez kary dla Filtrów / Zapasu (`cpredSmokeIgnoredBy`).
  G15: trzy `tableNote`. G16: `cpredJackInProblem` w `requireNetrunner` (`NET_NO_PLUGS`,
  `NET_CHROME_EMP`); netrunnerzy testów serwera dostali Złącza. Umowy na górze `postac` i `siec`.
- **Bez kopii danych na VPS** — gaz rozpoznaje lista id, `ammo.json` bez zmian.
- **E2E:** nowe `t79-h1-zmysly` (4), skutki WEW-B i OPT-C w `t79-katalog`. Pełne
  `54-cyborgizacje` **zielone** (K03 z zaległości tym razem przeszedł). `47-siec`: **3 czerwone
  także na czystym `main`** (t70c, t70e, t70g) → `zaleglosci.md`. Oglądane w **Firefoksie**
  (gracz Edek: strzałka radaru na mapie i wiersz czatu, panel Radaru na stronie „Cyborgizacje” —
  zrzuty z E2E) i **Chromium** (MG, w E2E).
- Testy: `shared` **3675** (`chrome-79h.test.ts`, 16), serwer **2036** (`radar.test.ts` 5,
  `netrun.test.ts` › „79h1 G16”, `ammo-effects.test.ts` › „79h1 G12” 2; Strażnik w
  `sneak.test.ts` z Ulepszonym słuchem), klient **562**.
- **Następne: 79h2** — G13 schowek i G14 „Wyjmij chrom” z ciała, K14, krok K18.

