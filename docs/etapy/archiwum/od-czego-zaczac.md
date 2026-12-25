# Od czego zacząć — akapity wyprowadzone z `POSTEP.md`

Wyprowadzone 10.09.2026, gdy `POSTEP.md` urósł do 107 KB. Były to pełne opisy etapów 33–40,
pisane w chwili ich zamknięcia — czytane rutynowo na starcie każdej sesji, choć potrzebne
wyłącznie wtedy, gdy ktoś wraca do świeżo zamkniętego etapu. **To, co z nich obowiązuje
w kodzie, mieszka w sekcjach obszarów `umowy-kodu.md` i `pulapki-dev.md`** — tu leży kontekst:
po co to powstało, co było przed, czego świadomie nie zrobiono.

## Etap 92 w toku (wyprowadzone 25.12.2026 przy zamknięciu etapu)

**Etap 92 — refaktoryzacja kodu (zlecenie MG z 21.12) — 🟨 w toku.** Ten sam VTT w mniejszych plikach, 92a–92q, jedna
część = jedna sesja; po 92k bramka MG, czy robimy resztę. **Zacznij od `etap-92-refaktoryzacja.md`**: tabela części, zasady,
bramka testów, lista plików. Kopia sprzed etapu: `C:\AI\web\VTT-kopie\przed-refaktorem`, tag `przed-refaktorem`. Nowe funkcje
MG zleca **między** częściami.

Stan: **92a ✅ 21.12** (kopia, punkt odniesienia testów), **92b ✅ 22.12** (bez importów w kółko w `shared` i kliencie, strażnik
kształtu kodu, martwy CSS), **92c ✅ 22.12** (wysyłanie i odmowy klienta w `client/src/socket/` po obszarach),
**92d ✅ 22.12** (odbiór zdarzeń w `client/src/socket/receive/`; `socket.ts` ma 88 wierszy), **92e ✅ 22.12** (rysowanie
w klasach warstw `client/src/map/*Layer.ts`), **92f ✅ 22.12** (gesty w klasach `client/src/map/*Gesture.ts`, wspólny stan
w `MapBoard`; `MapRenderer.ts` ma 987 wierszy i jest fasadą). **92g ✅ 22.12** (`MapArea` z haków
`client/src/components/map-area/`, pasek narzędzi w `map-tools/`). **92h ✅ 22.12** (karta postaci w `client/src/components/sheet/`).
**92i ✅ 22.12** (rzuty z karty: jedna rama w `character-rolls.ts`, rodzaje w `server/src/realtime/rolls/`).
**92j ✅ 22.12** (atak krokami w `server/src/realtime/attacks/`, broń w `realtime/weapons/`).
**92k ✅ 23.12** (figury w `realtime/tokens/`, karty w `realtime/characters/`; pełne E2E 963/963). **Rdzeń jest skończony
i wdrożony 23.12** (decyzja MG przy bramce: najpierw wdrożenie). **92l ✅ 23.12** (`shared`: atak w `systems/cpred/attacks/`, karta w
`systems/cpred/sheet/`). **92m ✅ 23.12** (`shared`: Role w `systems/cpred/roles/`, kreator w `systems/cpred/creation/`). **92n ✅ 23.12** (Kompendium
w `client/src/components/compendium/`). **92o ✅ 24.12** (kreator, okno Medyka, lewa belka i kubek
w `client/src/components/{creator,chrome-clinic,hud,cup}/`). **92p ✅ 24.12** (serwer bez
importów w kółko). 92l–92p niewdrożone. **Następna: 92q** (zamknięcie: pełne E2E, wydajność mapy, dokumenty).
Przy częściach klienta zapis „przed” robi test w przeglądarce, wzór: `t92-okna`,
`t92-kompendium` i `t92-karta-postaci` (pułapki `testy`). Czyste funkcje `shared` sprawdza porównanie z klonem starego kodu (pułapki `testy`). Przy dalszych częściach serwera zapis „przed”: `pnpm --filter @vtt/server trace przed` na czystym
`main` (11 minut; z klonu, wtedy w repo można już pracować), po podziale `trace po` (pułapki `testy`).
**Strażnik `code-shape.test.ts` (suita serwera) czerwieni po dopisaniu choćby wiersza do pliku z listy wyjątków** — także przy
nowych funkcjach między częściami; co wtedy: `pulapki-dev.md` → `testy`, wpis o `code-shape.test.ts`.

## Stan na 21.12 (wyprowadzone 21.12.2026 przy odchudzaniu `POSTEP.md` z 50 KB, etap 92a)

Dosłowna treść trzech miejsc `POSTEP.md`: akapity o etapach 66h–91, wiersz „otwarty” z tabeli stanu
i tabela obszarów z pełnym opisem, co obejmuje każda sekcja.

**Wygląd pancerzy i czytelny zakup (etap 91, zlecenie MG z 21.12) — ✅ 21.12, wdrożony 21.12, bez migracji.**
Sztuka na głowę i korpus stoi na karcie w jednym wierszu „Głowa i korpus” z jednym „Zdejmij” i ma jedną
z trzech sylwetek po OB (do 10, 11–14, od 15). Kompendium, sklep i kreator mówią „głowa + korpus”
i uprzedzają, gdy postać ma już taką samą. Plik `etap-91-wyglad-pancerzy.md`, umowa na górze `ekwipunek`.
Czeka na oko MG.

**Czytelny panel administratora (etap 90, zlecenie MG z 21.12) — ✅ 21.12, wdrożony 21.12, migracja
`20261221200000_campaign_ai_session`.** Panel ma zakładki Teraz / Konta MG / Zgłoszenia / Dziennik sesji /
Serwer. Na „Teraz” przy trwającej sesji stoi „Włącz AI” — do końca tej sesji, bez stałej zgody i bez
„Udostępniam AI”; gdy AI ma inna sesja, panel pyta i je przenosi (zastąpiło „Przejmij AI”). Gateway MG dalej
uruchamia na PC. Plik `etap-90-panel-administratora.md`, umowy na górze `serwer` i `ui`. Czeka na oko MG.

**Avatary figur na czacie (etap 89, zlecenie MG z 21.12) — ✅ 21.12, wdrożony 21.12, migracja
`20261221100000_chat_figure`.** Każdy wiersz podpisany figurą (wypowiedź, rzut, atak, obrażenia, Akcja,
leczenie) nosi jej obrazek z mapy. Gracz, który nie miał jej wtedy na mapie, widzi sylwetkę, także
w historii. Starsze wiersze zostają bez avatara. Plik `etap-89-avatary-na-czacie.md`, umowa na górze
`czat`. Czeka na oko MG.

**Pies „Samodzielnie” ciekawszy od odruchu (etap 88, zlecenie MG z 20.12) — ✅ 20.12 (88a–88c), wdrożony 20.12,
bez migracji.** 88a: agresywny gryzie Wroga, każdy goni tego, kto zranił pana, huk strzału i wybuchu słychać
od razu i w następnej turze. 88b: pies pamięta do 6 osób (lubi / boi się / nienawidzi) — z ran psa i pana,
leczenia, walki u boku pana i ręki MG; nienawidzonego gryzie sam, przed tym, kogo się boi, cofa się, a przy
spotkaniu kogoś z pamięci zawsze pyta model. Pamięć widzi i zmienia tylko MG: panel „Boty” → pies →
„Pamięć” (leży w profilu mózgu, nie na karcie). 88c: po 8–12 min spokoju pies sam obwąchuje drzwi, skrzynię
albo osłonę, podchodzi do swojego albo lubianego, albo ziewa, drapie się, przeciąga, otrząsa, tarza —
wybiera model, bez niego odruch; stół widzi to **tylko dymkiem** (bez czatu), MG — śladem decyzji. E2E
`55-towarzysze/t88-pies-samodzielny` (`@llm`) i `t83-pies-ai`. Plik `etap-88-pies-ciekawszy-kompan.md`,
umowy na górze `boty`. Czeka na stół MG.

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
i stanowisko Szpili startują ukryte — wdrożone 21.12, wstawiona scena dostaje to po „Resetuj”.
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

### Wiersz „otwarty” z tabeli stanu

**72** Przebudowa pościgu: prędkość, pasy ruchu i kokpit kierowcy (🟨 projekt 15.11, `etap-72-poscig-kokpit.md`; **72a ✅ 19.11** rdzeń w `shared`, **72b1 ✅ 19.11** serwer nowej jazdy z migracją `20261119200000_chase_speed_lanes`, **72b2 ✅ 20.11** grupa „Pojazd” w belce i bieżnia, **72c ✅ 20.11** Wyścig, **72d1 ✅ 20.11** belka w pełnym kształcie z migracją `20261120200000_chase_swerve_round`, **72d2 ✅ 20.11** mapa kokpitu, **72e ✅ 20.11** autopilot aut NPC-ów z migracją `20261120230000_chase_intent_gap`, **72f1 ✅ 20.11** kreator: pasy, prędkość startowa, goni / ucieka, zamiar, wzorzec i paczki, **72f2 ✅ 21.11** okno „Pościg” z migracją `20261121100000_chase_start_speed`, **72f3 ✅ 21.11** plan rund (bez migracji), **72g1 ✅ 21.11** nowa scena przykładowa pościgu „Reklamacja” (`etap-72g-reklamacja.md`) rozegrana w przeglądarce, **72g2 ✅ 21.11** stały E2E `t72g-reklamacja`, sprzątanie starego kodu jazdy, decyzje MG z rozegrania — **wszystkie podetapy zrobione, wdrożone 21.11, czeka na stół MG**); **73** Parafraza zdań podręcznika w reszcie kodu (⬜ decyzja MG 18.11, ~535 ciągów, plik etapu do napisania); **70** Przebudowa netrunningu: okno jednego piętra i przejęte urządzenia na mapie (🟨 zrobione 12–14.11, `etap-70-siec-przebudowa.md`: **70a** okno jednego piętra, **70b** przejęta wieżyczka i kamera, **70c** dron, oczy, pasek, **70d** obszar straży, Sieć ze sceny wg rodzaju, okienko strefy, **70e** automat LOD-u i Demona z hamulcem, **70f ✅ 14.11** wzorce 66b/66e pod nowe reguły i rozegranie; wdrożone, czeka na stół MG); **69** Lewa belka bez ramek (🟨 zrobione 11.11, czeka na oględziny MG przy stole); **68** Warsztat: ulepszenia auta za ed i naprawa (🟨 zrobione 06.11, czeka na oględziny MG przy stole); **67** Zakup pojazdu (🟨 zrobione 06.11, czeka na oględziny MG przy stole); **66j** Scena przykładowa „Zakład ripperdoca” (🟨 zrobione 09.12, `etap-66j-zaklad-ripperdoca.md`, czeka na stół MG); **66i** Scena przykładowa „Kryjówka Maelstromu” (🟨 zrobione 09.12, `etap-66i-kryjowka-maelstromu.md`, czeka na stół MG); **66h** Scena przykładowa „Klinika weterynaryjna” i plan testów leczenia (🟨 **66h1 ✅ 28.11** scena + plan, **66h2 ✅ 28.11** płatne leczenie u NPC-a, `etap-66h-klinika-weterynaryjna.md`; 66h3 stałe E2E otwarte); **66g** Scena przykładowa „Sklep Piotrówny” (🟨 zrobione 25.11, `etap-66g-sklep-piotrowny.md`, czeka na stół MG); **66f** Scena przykładowa „Hacienda Malcolma” (🟨 zrobione 24.11, `etap-66f-hacienda-malcolma.md`, czeka na stół MG); **66e** Scena przykładowa „Po zamknięciu” (🟨 zrobione 07.11, obejrzane w Firefoksie; rozegrana w przeglądarce do końca 07.11 — znaleziska w `zaleglosci.md` (27; pkt 18 i 19 nie, decyzja MG; 13 naprawionych 07.11); czeka na naprawę reszty, stół MG); **66** Sceny przykładowe (🟨 zrobione 31.10, czeka na oględziny MG przy stole; **66b** „Fabryka dronów” 🟨 zrobione 31.10, tak samo (netrunner obejrzany w przeglądarce 07.11, poprawki wdrożone 13.12)); **65** Scena pościgu i walka pojazdów (🟨 65a–65e ✅ 30–31.10, czeka na oględziny MG przy stole); **62** Sieć ze sceny (🟨 zrobione, czeka na oględziny MG na VPS po wdrożeniu); **61** Skradanie się (🟨 zrobione, czeka na słowo MG o rozstrzygnięciach); **28** Wdrożenie na VPS (🟨 działa na `https://vtt.tatanga.eu` z botami od 18.10; zostały off-site, utwardzenie, monitoring); **43b**, **43c** (UI walki); **60** Czytelny czat (zlecenie MG z 24.10; 🟨 60a–60c ✅, czeka na oględziny MG z pierwszego kryterium); T10; refaktoryzacja odłożona (MG 18.10)

### Tabela obszarów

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

## Etap 84 (wyprowadzone 12.12.2026 przy zamknięciu 84e)

**Cyborgizacja: intuicyjne zakupy w Kompendium, sklepie i u Medyka (etap 84, zlecenie MG z 11.12)
— ✅ 84a–84e 12.12 (bez migracji, niewdrożony).** Plik `etap-84-chrom-zakupy-ux.md`. **84a ✅ 12.12:**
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
oraz `? Poradnik` przy pulach Człowieczeństwa. **84e ✅ 12.12:** stałe E2E `54-cyborgizacje/t84-chrom-zakupy`
(8 scenariuszy), dostosowanie całej suity `54-cyborgizacje` (282/282 zielone), poprawka tła kartonowego
sekcji „Sklep” w `sheet.css` z oględzin Chromium. Umowy na górze `postac`, `ekwipunek`, `ui` i `karta`.

## Etap 83 (wyprowadzone 12.12.2026 przy zamknięciu 83f)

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
`postac`. **83d ✅ 12.12 (bez migracji):** mózg psa w walce — tryb „Ręcznie / Samodzielnie” na karcie
(`creature.mode`, gracz nie czyta nigdzie „AI”), rozkazy z belki i z czatu, w walce Test
właściciela (także za rozkaz MG; „Cicho” i „Wolny” bez Testu), tura psa rusza sama po 5 s na
„⏸ Wstrzymaj”, gryzie ręką właściciela i oddaje kolejkę, bez modelu działa odruchem. Z własnej
woli gryzie tylko napastnika psa albo pana. Umowy na górze `boty` i `ui`. **83e ✅ 12.12 (bez
migracji):** pies poza walką — samodzielny biegnie za panem już w trakcie jego marszu, rozkazy
wykonuje od razu („Bierz go” gryzie i zakłada starcie, „Szukaj” obchodzi okolicę), nowego obcego
ocenia raz (Neutralnego model, Wroga i Przyjaznego odruch), a węchem — w obu trybach i w walce —
ostrzega przed ukrytymi, nikogo nie odsłaniając. Umowa na górze `boty`, decyzje na górze
`decyzje-i-uproszczenia.md`. **Następny: 83f** (stałe E2E `55-towarzysze`, rozegranie, dokumenty).

## Etap 79 (wyprowadzone 09.12.2026 przy zamknięciu 79z)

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

## Etap 77 (wyprowadzone 04.12.2026 przy zamknięciu 77d)

**Chrom u Medyka (etap 77, zlecenie MG z 03.12) — 77a, 77b (03.12) i 77c (04.12) zrobione
(bez migracji), niewdrożone; następny 77d (Wróbel ze sklepem chromu we wzorcu, E2E).**
Gracz nie wszczepia, nie wyjmuje i nie leczy chromu przez `character:cyberware` (`CHROME_AT_MEDTECH`;
MG bez zmian; wyjątek: czip „Bez operacji” gracz wkłada sam z Wyposażenia i wyjmuje do niego) — tylko u Medyka z Chirurgią przy figurze: `chrome:offer` / `chrome:operate`
(`realtime/chrome-clinic.ts`, `shared/systems/cpred/chromeclinic.ts`, umowa na górze `postac`):
półka sklepu Medyka-NPC-a (kategoria asortymentu `cyberware`, katalog × `priceMul`), plecak
i wyjęcie za robociznę s. 375, terapia z Testem Technologii Medycznej; Testy z karty Medyka,
pieniądze na jego kartę. Medyk gracza zatwierdza zamówienie kartą `surgery` („Operuję”). Negocjacji
#41 nie ma. **Gracz kupuje chrom w Kompendium „Kup do Wyposażenia”** (`economy:buy` →
`cpredCatalogBoughtRow`, umowa na górze `ekwipunek`); „Zainstaluj” i wybór chirurga są już tylko
u MG. **Okno „🦾 Cyborgizacje…”** (`ChromeClinicWindow.tsx`, umowa na górze `postac`) otwiera menu
figury Medyka, „+” sylwetki gracza przy Medyku obok i „Wyjmij u Medyka…” w panelu szczegółów:
zakładki Z półki / Z plecaka / Wyjęcie / Terapia, pasek zamówienia z miejscem na ciele i ceną.
**E2E `t6a-handel-rozwoj` (6.3) i `t76-sylwetka` są czerwone do 77d.**

## Etap 76 (wyprowadzone 03.12.2026 przy zamknięciu 76d)

**Zakładka „Cyborgizacje” (etap 76, zlecenie MG z 02.12) — 76a ✅ 02.12, 76b ✅ 03.12, 76c ✅ 03.12, niewdrożone.** Model
okien sylwetki (`cyberwareBodyWindows`), `limb`, czipy w Gniazdach czipów, Uchwyt w Sprzęgu,
montaż z `bodySlot` i ikony są w `shared` i na serwerze (umowa na górze `postac`). 28 sylwetek
`hud/cw-*.svg` (game-icons, atrybucja) i przydział 96 wpisów w `data/private/cpred/cyberware-icons.json`
(poza gitem — **na VPS trzeba go skopiować przy wdrożeniu**). **Karta nie ma już tabeli**
(umowa na górze `karta`): okna części ciała wokół sylwetki z kratkami (ikona i krótka nazwa),
strefy, pasek „Bez miejsca”, panel szczegółów pod spodem, a „+” otwiera Kompendium zawężone do
miejsca (`cyberwareFitsSpot`) z paskiem „Montaż: … ✕”. **Następne: 76d** — stałe E2E
`54-cyborgizacje/t76-sylwetka`, przegląd starych specyfikacji, umowy, wpisy do `POMYSLY.md`.

## Stan na 20.11 (wyprowadzone 20.11.2026 przy odchudzaniu `POSTEP.md` ze 113 KB)

Cała dawna sekcja „Od czego zacząć” bez zmian: akapity o etapach i zleceniach MG od 26.09 do 20.11 (większość „czeka na wdrożenie”), stan testów przed betą, pełna historia liczników testów.

**Przebudowa pościgu (etap 72, zlecenie MG z 15.11) — 72a, 72b1 (19.11), 72b2 i 72c (20.11)
zrobione, następny 72d (kokpit w pełnym kształcie).** Plik `etap-72-poscig-kokpit.md`. **Serwer jeździ nowym modelem**
(`realtime/chase-drive.ts`, umowa na górze `mapa`): auto ma prędkość trwającą między turami i pas,
rusza się raz na rundę w turze kierowcy (`vehicle:drive` — gaz +50 / hamulec −100 mil/h, pas
o jeden, „Jedź”), a bez „Jedź” jedzie samo na koniec tury. Na początku rundy kadr sztywno stawia
auto drużyny na 30% od tyłu (albo od przodu przy `chaseRole: 'flee'`, bez przełącznika w UI do
72f), auta bez tury jadą od razu, a to, co wyjechało za krawędź, odpada; prędkość pościgu i suma
przesunięć idą do klientów w widoku sceny (`emitSceneView`), a droga przeskakuje razem z autami.
**Kierowca prowadzi z grupy „Pojazd” w lewej belce** (`HudVehicle.tsx`, umowa na górze `ui`):
kafel auta z grafiką modelu (klik — menu auta z Nitro, Manewrami, kolczatką i silnikiem do 72d),
„Po ruchu”, krzyżak jak na ekranie, „Jedź”; MG ma ten sam kokpit przy zaznaczonym kierowcy-NPC-u.
Zderzenie dalej pyta paskiem (do 72d). **Na początku każdej rundy kierowcy rzucają Wyścig**
(`realtime/chase-race.ts`, umowa na górze `mapa`): NPC-e od serwera jedną kartą czatu
`chaserace`, gracz kubkiem na wezwanie, a **runda stoi bez tury** (pas: „🏁 Wyścig — czekam
na: …”), aż rzuci; MG rzuca za gracza albo pomija go (karta, panel decyzji, „Następna tura”).
Zryw dolicza się do „Jedź”; słaby kierowca z pełną kartą (próg z Moto, NOM-03 ✅) oblewając traci
kontrolę. Testy z dwoma kierowcami, które nie są o Wyścigu, pomijają go drugim `combat:next`
(pułapka na górze `mapa`). Wbudowana droga jest jedna: Neonowa ulica (3 pasy). Wzorce 66c/66d
MG wkrótce przerobi — zakres 72g ustalić z MG. E2E: `48-poscig/t65-przeszkody`, `t72b-kokpit`
i `t72c-wyscig` zielone, `t65-kreator` czerwony od 18.11 (do 72f).

**Weryfikacja Ról (etap 71, zlecenie MG z 14.11) — ✅ ukończony 18.11, 71c0–71h2 czekają na
wdrożenie (bez migracji).** Stan Ról: `role-macierz.md` (139 ✅, 34 🟡, 19 📜, 2 ❌ poza etapem —
NOM-03 → 72, FIX-10 Nocny Targ osobno), co zostało prozą — `decyzje-i-uproszczenia.md` („Role po
weryfikacji”). Testy pojedynczych Zdolności: `52-role/t71-<rola>` (start z `role-start`),
`t8c-zdolnosci` — wieloklasowość. Od 71h2 rany każdej karty jadą na żetonie i gracz-Medyk leczy
ranę kolegi z podglądu figury (umowa na górze `statysta`). Parafraza zdań podręcznika w reszcie
kodu — **etap 73** (plik do napisania). Pełne akapity: `archiwum/od-czego-zaczac.md`.

**Przebudowa netrunningu (etap 70, zlecenie MG z 11.11) — 70a–70f zrobione (12–14.11), czeka
na wdrożenie (70d z migracją `20261113180000_net_scene_installations`) i stół MG.** Okno SIEĆ
pokazuje jedno piętro (karta piętra, wyjścia, ślad, zagrożenia, pasek „Oczy i urządzenia”,
cyberdek; szyb tylko u MG w „Planie Architektury”). Kontrola węzła **pożycza netrunnerowi figury
urządzeń**: wieżyczkę, kamerę i drona zaznacza się na mapie albo miniaturą paska, lewa belka
pokazuje „Urządzenie” (broń z trybami ognia, „Wyłącz”, u kamery „Obróć”, u drona „Ruch”).
Pierwsza czynność w Turze kosztuje 1 Akcję Sieciową, węzeł działa raz na Turę; poza walką nic nie
kosztuje. **Sieć ze sceny ma węzły wg rodzaju** („Monitoring”, „Obrona”, „Instalacje”; strefy
środowiskowe i drzwi „Sterowane z Sieci” tylko w Sieci złożonej ze sceny). **Wieżyczka i dron
mają „🛡 Obszar straży…” w menu MG**, a od 70f także **„⏻ Włącz / Wyłącz w Sieci”** (bez runu —
tak MG budzi uśpionego drona). Klik gracza w zauważoną strefę pyta okienkiem. **Obrona Sieci gra
sama** (wykrycie LOD-u, Demon, ich Tury w kolejce), hamulec MG to „Wstrzymaj obronę” w belce
okna runu. **Wzorce „Fabryka dronów” i „Po zamknięciu” przepisane pod te reguły (70f)**: węzły
wg rodzaju, obszary straży Sowy i wieżyczki, wieżyczka z karabinem przeciw Kucharzowi
w Kevlarze, notatki MG o sterowaniu z mapy; wyłączone urządzenie da się przeszukać. Rozegrane
w przeglądarce — znaleziska w `zaleglosci.md` (14.11). Rozstrzygnięcia i odstępstwa w pliku
etapu i w `decyzje-i-uproszczenia.md`; umowy i pułapki na górze `siec` (wzorzec — `mapa`).

**Wykrycie w Sieci zaczyna walkę (zlecenie MG z 14.11, ósma sesja) — czeka na wdrożenie (bez
migracji) i stół MG.** LOD, który wykrył netrunnera, Demon, który zaczyna ścigać, i ostatecznie
nieudane Maskowanie zakładają starcie „Przed walką” jak zauważenie wroga (pasek MG „Wykrycie
w Sieci”), a po „Rozpocznij walkę” LOD stoi na czele kolejki. Hamulec MG to wyłącza. Decyzje
w `decyzje-i-uproszczenia.md`, umowa na górze `siec`, E2E `47-siec/t70g`.

**Rzut Sieci na kubek (zlecenie MG z 14.11) — czeka na wdrożenie (bez migracji) i stół MG.**
Zdolność, atak, Ślizg i Skaner ładują kubek zamiast rzucać; gracz rzuca gestem i może dorzucić
Szczęście z menu kubka (serwer je przyjmuje i zdejmuje z puli). Menu kubka ma Szczęście jako
żetony, plakietka „+N” jest większa. E2E Sieci poza `T70a`/`T70b` nie puszczone po zmianie.

**Zwiad i Maskowanie (decyzje MG z 14.11) — czekają na wdrożenie (bez migracji).** Zwiad
podaje nazwy Programów za wyjściem, Maskowanie liczy się piętro po piętrze z próbami w jednej
Turze i zostawia znacznik na planie MG. Do słowa MG: Demon porównany Interfejsem. Od siódmej
sesji 14.11 piętra opuszczone bez zatartych śladów są **czerwone** — tylko u MG.

**Zaległości 18.11 („wykonaj kilka zaległości”) — czekają na wdrożenie (bez migracji).**
Kubek inicjatywy liczy modyfikator z karty na żywo, Ustabilizowanie nie podsuwa figur bez ran
(serwer odmawia), „Komu:” przy dawce bez własnej postaci, zamknięcie serwera dopisuje pamięć
eksploracji przed rozłączeniem bazy.

**Zaległości 14.11 (dwie sesje „wykonaj kilka zaległości”) — czekają na wdrożenie (bez
migracji).** Belka przejętego urządzenia bez czerwonego „ODMOWA” po strzale, okienko strefy mówi
o obszarze straży, łup z urządzenia „W urządzeniu”, czytelne przyciski karty i sekcja „Pojazdy”,
„Dodaj za darmo” w otwartą kartę, „Wróg w zasięgu wzroku” jednym paskiem; w drugiej sesji kadr
urządzenia wyjeżdża spod okna SIEĆ, karta „Wykrycie — …: ucieczka przed darmowym atakiem”,
bursztynowy alarm MG przy zauważeniu skradającego się, zdanie po marszu w ciemność, „Edycja
tokenu” bez pól statysty przy pełnej karcie, jeden pasek po ✕ walki; w trzeciej — w śladzie okna SIEĆ piętro pod stopami jest większe
i pulsuje, a przejęte węzły są zielone. Szczegóły w notatkach sesji.

**Lewa belka bez ramek (etap 69, zlecenie MG z 10.11) — czeka na wdrożenie (bez migracji)
i oględziny MG przy stole.** Wariant A z makiety: portret 16:15 gasnący w papier, PW jako
pociągnięcie pędzla, broń na dużych kaflach z obrażeniami, SS i przeładowaniem w rogu kafla,
Bieg / Skok / Skradanie na średnich, reszta akcji jako ikony; kropka na przycisku to Akcja,
skośna kreska to metry ruchu. Opis przycisku wychodzi w dymku po chwili (`HudTip`), koniec tury
stoi obok kubka (65 px). **Skrótów 1–9 nie ma** (MG 11.11). Plik etapu `etap-69-lewa-belka.md`,
umowa na górze `ui`.

**Grafika auta to model, miniatury w skali (zgłoszenie MG z 10.11) — czeka na wdrożenie (bez
migracji) i oględziny MG przy stole.** MG wybiera na karcie pojazdu grafikę modelu i auto staje
się tym modelem; „＋ Dodaj pojazd” to galeria modeli bez wyboru z góry; obrazki aut mają
długość proporcjonalną do prawdziwej. Auto Morte w `dev.db` jest już „Osą”. Doszły modele
„Szkarłat” (supermotocykl), „Fala”, „Barakuda” i „Perła” (łodzie), a jacht, żyrokopter,
helikopter, aerodyny i Aerozep wypadły z gry. Umowa na górze `ekwipunek`.

**Kubek do przestawiania i jego menu (zlecenie MG z 10.11) — czeka na wdrożenie (bez migracji)
i oględziny MG przy stole.** Prawy przycisk na kubku otwiera małe menu: Szczęście do
załadowanego rzutu (plakietka +N na kubku zamiast licznika nad nim), „Unik i Odskok
automatycznie” (przeniesione z lewego panelu), odblokowanie i powrót do rogu. Odblokowany kubek
tylko się przesuwa, stoi nad pływającymi oknami. Umowa na górze `ui`.

**Rozegranie „Po zamknięciu” w przeglądarce (zlecenie MG z 07.11) — skończone; teraz naprawa
znalezisk.** Iskra (Netrunner 6) zabiła Małego serią zza zniszczonego biurka, otworzyła szafkę
kluczem z łupu i wykończyła Kucharza przejętą wieżyczką z konsoli monitoringu (stan końcowy:
punkt E2E `po-zamknieciu-przebieg2`). **Zamknięte 07.11 (czekają na wdrożenie):** siódma sesja —
pkt 1, 2, 4, 15, 17 i 21 (nie oglądane w przeglądarce); ósma — pkt 5, 16, 20, 22, 26, 27 i 28
(oglądane w Firefoksie i Chromium): planer gracza przy kilku oczach (kamery, wspólny widok)
chodzi tylko krokami w jednym wielokącie, odcisk kamer po restarcie serwera przelicza widok,
slot broni pokazuje wybrany tryb, wrak osłony nie jest celem, czyste listy celów, „(osłona)”
zamiast „(Korpus)”, rozbrojona strefa bez „Wyłącz” w Sieci, bez „Dysocjacji” przy kamerach.
**Zostało** w `zaleglosci.md` (bez pkt 18 i 19 — decyzja MG) — najpierw 🔴: klik w zauważoną
strefę (pkt 3, wymaga projektu okienka). Projekt do decyzji MG: przejęta wieżyczka jako figura
netrunnera w „Postaciach” (`zaleglosci.md`).

**Scena przykładowa „Po zamknięciu” (etap 66e, zlecenie MG z 07.11) — czeka na stół MG
i wdrożenie (bez migracji; na VPS dojdzie `data/public/scenes/po-zamknieciu/` i nowy wpis próbki).**
Likwidacja na jednego netrunnera w knajpie „Pod Neonem” nocą: mapa i 46 odcinków ścian 1:1
z „Pierwszej sceny” MG (`dev.db`; porównania z VPS automat nie przepuścił), dwóch ochroniarzy,
pięć ukrytych kamer, wieżyczka w gabinecie, podłoga elektryczna przed jego drzwiami, szafka
z kluczem u Małego, dwa ukryte gniazda i Sieć 4 piętra (monitoring, zabezpieczenia z zamkiem
gabinetu, plik). Format wzorca dostał światła, zamki i klucze otworów, strefy (także jako
urządzenie węzła) i pojemniki — umowa na górze `mapa`, rozstrzygnięcia w
`etap-66e-po-zamknieciu.md`.

**Zaległości 07.11 („wykonaj zaległości”) — czekają na wdrożenie (bez migracji).** Klik MG
w jezdnię przy NPC-u w fotelu wyprowadzał go z auta (poprawka z 04.11 działała tylko u gracza):
od 07.11 z fotela wysadza wyłącznie przeciągnięcie (`dragged`), a marsz MG figurą w fotelu
dostaje odmowę „przeciągnij ją na jezdnię”. Okienko „Prośba o Test” w kolejce decyzji MG nie
pokazuje już konta gracza. Oględziny pościgu (stojące auto NPC-a, słaby kierowca z Nitro, okno
ulepszeń, kolczatka, prawy klik gracza) i poczekalni zamknięte w Firefoksie; umowa na górze
`mapa`, pułapki na górze `ogledziny`, wpis w `archiwum/zamkniete-zaleglosci.md`.

**Oględziny netrunnera w „Fabryce dronów” (zlecenie MG z 07.11) — czekają na wdrożenie (bez
migracji).** Przejęta kamera widzi w ciemności na swój zasięg, tylko dla netrunnera (decyzja MG);
przejęty dron z pełną kartą NPC-a strzela bronią w rękach (wcześniej `UNKNOWN_WEAPON`); odmowa
strzału z urządzenia zwraca Akcję Sieciową; okno Sieci i drzwi odmawiają po polsku; notatka
wzorca mówi o przeciąganiu figur graczy. Umowa na górze `siec`, decyzje w
`decyzje-i-uproszczenia.md`, resztki w `zaleglosci.md`, wyniki w `etap-66b-fabryka-dronow.md`.

**Zaległości 06.11 (szósta sesja, decyzje MG) — czekają na wdrożenie (bez migracji) i stół.**
**Jeden taran na turę kierowcy** w każdym pościgu (`RAM_USED`; pasek „Zderzenie” po taranie ma
tylko „Zatrzymaj się przed”), **udany Gwałtowny skręt z menu omija przeszkodę przed zderzakiem**,
a **spóźniony rzut inicjatywy w rundzie 1** (wyżej niż grający) gra zaraz po bieżącej turze.
Kadr gracza w pościgu zostaje (MG). Stały E2E kreatora pościgu (`48-poscig/t65-kreator`),
`t65-przeszkody` dostosowany do decyzji z 04–05.11, migoczące `surgery.test.ts`,
`chase-combat.test.ts` i T4b 4.8 naprawione (błędy testów). Decyzje w `decyzje-i-uproszczenia.md`, umowy
na górze `tura` i `mapa`.

**Scena przykładowa „Zastaw” (etap 66d, zlecenie MG z 06.11) — rozegrana w przeglądarce 06.11;
od 06.11 jeden taran na turę; czeka na stół MG i wdrożenie (bez migracji).** Pościg na 2 graczy na
Neonowej ulicy: kombi drużyny („Włóczęga” z Pługiem i Nitro) goni furgon Militechu (Brzoza, Hak,
skrępowany Śrubka), w rundzie 3 wjeżdża radiowóz NCPD. W przebiegu pościg skończył się w rundzie 3:
Nitro daje kierowcy 10 m, a taranowanie nie ma limitu na turę — trzy tarany Pługiem w jednej turze
zrobiły z furgonu wrak; Śrubka dostał Ranę ze skryptowego auta cywilnego. Zatrzymanie (tarcza,
koperta Wronki, Perswazje) zadziałało w 2 rundy. Wnioski i propozycje w `etap-66d-zastaw.md`
(„Rozegranie w przeglądarce”), notatka ⚠️ wzorca poprawiona. Przy okazji (zgłoszenie MG): figury
w stojącym aucie starej sceny siedziały na starym układzie foteli — serwer przesadza je przy
starcie (`reseatChasePassengers`).

**Grafiki MG w „Ostatnim zjeździe”, furgony na 6 foteli i auta widoczne w UI (zlecenie MG
z 06.11) — czeka na wdrożenie (bez migracji) i oględziny MG przy stole.** Wzorzec 66c: Wóz od
Matyldy „Nocny Neon”, eskorta „Rajdówka 77”, Rydwan „Widmo”, furgon to model „Militech —
furgon” (6 foteli, rzędy za kabiną; liczby bez zmian, wstęp opisuje nowe auta). Wszystkie cztery
furgony MG mają 6 foteli i bryłę furgonu (`van-6`), a `van-8` też siada za kabiną, nie na masce.
Auto widać bokiem: duża grafika na górze wpisu Kompendium, miniatury na liście, „W garażu” przy
modelu, który postać już ma, a „Pojazdy” na karcie stoją pod gotówką z paskiem PUK. Scena
założona z wzorca wcześniej zostaje przy starych grafikach i ośmiu fotelach. Umowy na górze
`mapa` i `ekwipunek`.

**Warsztat — ulepszenia kupionego auta i naprawa za ed (etap 68, zlecenie MG z 06.11) — czeka na
wdrożenie (bez migracji) i oględziny MG przy stole.** 19 ulepszeń z s. 163–165 to wpisy
Kompendium „Ulepszenia pojazdów” (`vehicle-upgrade.<id>`, cena pasma × 3: 3000 / 15 000 ed,
poziom 3 / 4). Gracz kupuje je do własnego auta spoza Taboru w Kompendium („Kup i zamontuj”,
postać + auto) albo w warsztacie okna „Wymiana” — u handlarza z nową kategorią asortymentu
„Ulepszenia pojazdów” (domyślnie „nie prowadzi”); montaż od razu, reguły jak w oknie MG.
Warsztat naprawia auto: 50 ed za brakujący PUK, szyby w cenie, wrak też. Karabin pokładowy po
zakupie działa jak z okna MG (65d2). Decyzje w `decyzje-i-uproszczenia.md`, umowa na górze
`ekwipunek`, opis w `etap-68-warsztat.md`.

**Zakup auta przez gracza (etap 67, zlecenie MG z 06.11) — czeka na wdrożenie (bez migracji;
na VPS dojdą `data/public/cpred/vehicle-models.json` i grafiki z repo) i oględziny MG przy
stole.** 16 grafik MG (`tools/art/vehicle-models.py`) to 16 modeli
(`vehicle-models.json`, tabele zatwierdzone przez MG): 12 na sprzedaż (w tym dwa furgony
i dwa motocykle), 4 służby tylko od MG.
Model bierze liczby z klasy podręcznika, wygląd i cenę ma swoje. Gracz kupuje go w Kompendium
(„Kup” z potwierdzeniem, poziomy sklepu, „tylko u handlarzy”) albo w salonie okna „Wymiana”
u handlarza z poziomem „Pojazdy” (domyślnie „nie prowadzi”); auto ląduje w „Pojazdach” karty,
gracz zmienia mu nazwę, nie wygląd. Sprzedaży nie ma (MG). Motocykl bez własnej grafiki ma
„Żądło” zamiast bryły, furgon — „Graty”. Umowa na górze `ekwipunek`.

**Zaległości 66c zamknięte w kodzie (05.11, czwarta sesja, decyzje MG) — czekają na wdrożenie
(bez migracji) i oględziny przy stole.** Ręka MG jest darmowa (przeciągnięcie, także wysiadka,
nie zjada metrów; marsz klikiem płaci), MG ma „Ucieka” w menu auta, auta mijają się o włos na
sąsiednich pasach, wrak za autem nie ląduje na aucie z tyłu, czat pisze „Zamiana broni”,
strzelba przy tarczy zostaje na pasku HUD wygaszona. Decyzje w `decyzje-i-uproszczenia.md`;
Esc na kubku MG zamknięte 07.11 (drabinka Esc: pierwsze zamyka okno Celowania).

**„Neonowa ulica” — piąta wbudowana droga i nowe tło „Ostatniego zjazdu” (zlecenie MG z 05.11) —
czeka na wdrożenie i oględziny przy stole.** Trzy mapy ulic MG sklejone w jedną pętlę ok. 238 kratek
(`tools/art/chase-neon-street.py`, źródła poza repo w `C:/AI/materialy/mapy`), przewijaną pod sceną
35 × 24 zamiast tła (`ChaseRoadPreset.strip`, umowa na górze `mapa`). Wzorzec 66c przeniesiony
z estakady (wszystko +3 kratki w dół, jezdnia 6–18), wstęp, okrzyki i bariery przepisane na ulicę;
liczby bez zmian. Scena z wzorca założona przed 05.11 zostaje na estakadzie.

**Rama pościgu i auto bez kierowcy (decyzja MG z 05.11) — czeka na wdrożenie (migracja
`20261105180000_chase_vehicle_momentum`) i oględziny przy stole (Firefox).** Przewijana droga
znaczy jazdę: kadr jedzie z autem drużyny, więc gdy ono stoi (bez kierowcy, zgaszone, wrak), stoi
droga, a jadące auta odjeżdżają mu do przodu; auto NPC-a bez kierowcy odpływa w tył. Kierowca,
który zniknie albo padnie, zostawia auto toczące się pędem, co rundę o połowę wolniej
(`SceneVehicle.momentum`). Jadące auto, które dryfem dojedzie do stojącego, pyta kierowcę o skręt
albo taran. Umowa na górze `mapa`, zasady w `decyzje-i-uproszczenia.md`. Od 05.11 (trzecia
sesja) stan kierowcy z karty i obrażeń od razu odświeża widok aut (liść `chase-crew.ts`).

**„Ostatni zjazd” rozegrany ponownie 05.11 po rebalansie — porażka o włos** (Wolt 10/35 PW na koniec
rundy 6, zdał oba Manewry) — **MG: balans w porządku**, liczby wzorca bez zmian. Wnioski
w `etap-66c-ostatni-zjazd.md` („Ponowne rozegranie”), znaleziska UI w `zaleglosci.md` (05.11). Notatka ⚠️ wzorca: barykada
w rundzie 5. `dev.db` zostaje po przebiegu; kopie: `dev.db.bak-20261104-66c` (przed rozegraniem),
`dev.db.bak-20261105-66c-po-przebiegu` (po przebiegu z 04.11).

**Kreator pościgu (zlecenie MG z 03.11) — czeka na wdrożenie i oględziny przy stole (Firefox).**
„Utwórz → Pościg” otwiera kreator: **Tło** (cztery wbudowane drogi — Autostrada, Ulica 2+2,
Estakada, Badlands — albo własna mapa MG), **Droga** (pas jezdni przeciągany wprost na mapie,
kierunek, tempo, kratka własnej mapy), **Auta** (drużyna i MG/NPC-e z „Na drogę” na wolnym
miejscu, wóz z katalogu) i **Gotowe**. Od 04.11 (MG) pościg domyślnie jedzie **w lewo**. Te same sekcje stoją na zakładce „Pościg” Edycji sceny,
na której scena pościgu się otwiera. Drogi rysuje `tools/art/chase-roads.py` z asfaltu CC0
(ambientCG). Umowa na górze `mapa`, zaległość w `zaleglosci.md`, opis w `etap-65-poscig.md`.

**Przegląd mechanik pościgu (zlecenie MG z 03.11) — czeka na wdrożenie (migracja bazy)
i oględziny przy stole (Firefox).** Test zwykłej jazdy idzie w ramach Akcji Ruchu (słaby kierowca
odpala Nitro i strzela), taranowanie pieszego bije tylko pieszego, wrak albo zgaszone auto,
które dryfem stanie przed jadącym, czeka na jego kierowcę jak przeszkoda („Gwałtowny skręt /
Taranuj”, auto bez kontroli wjeżdża samo), taranowany wrak ląduje za autem, utrata kontroli
naprawdę wjeżdża w przeszkodę, a MG przestawiający auto zwalnia przeszkodę. Tempo, dryf i budżet
bez zmian (MG potwierdził). Umowy na górze `mapa` i `tura`, zaległość w `zaleglosci.md`.

**Ulepszenia pojazdów po przeglądzie (zlecenie MG z 03.11) — czekają na wdrożenie i oględziny
przy stole (Firefox).** Ulepszenie foteli z okna MG dokłada fotele na mapie, Wzmocniona
konstrukcja dodaje 20 także do bieżących PUK, MG ma w menu auta „Uzupełnij Nitro i kolczatki”,
Stanowisko bardzo ciężkiej broni to „— opis”, a broń pokładowa spoza katalogu daje MG
ostrzeżenie zamiast cichego braku. Umowa na górze `mapa`, zaległość w `zaleglosci.md`.

**Ekwipunek „Używane” nad „Plecakiem” (zlecenie MG z 03.11, wzór z cRPG) — czeka na wdrożenie
i oględziny przy stole (Firefox).** Linijka „Schowane: …” z lewej belki HUD zniknęła. Zakładka
„Ekwipunek” zaczyna się sekcją „Używane” (czerwony brzeg): „Ręce” (broń dobyta i gołe ręce,
„Schowaj (Akcja)” / „Upuść”), „Na sobie” (Głowa, Korpus, Tarcza i słabsze „Pod spodem”)
i „Sprzęt w użyciu” (zapalona latarka, podłączony egzoszkielet). Pod nią „Plecak”: broń
z „Dobądź”, zdjęty pancerz z „Załóż”, wyposażenie bez rzeczy w użyciu, dawki. Okno „Wymiana”
znaczy kafle rzeczy w użyciu zielonym kółkiem (pięść / pancerz / dłoń). Mechanika bez zmian
(dwa stany broni). Umowy na górze `karta` i `ekwipunek`, pomysły (m.in. „Upuść” na ziemię)
w `POMYSLY.md`.

**Zaległości bez MG (03.11, czwarta sesja) — czekają na wdrożenie.** Okno „Wymiana” odświeża
listę, gdy zmienią się naklejki figur z listy: ciało, które wstało, nie zostaje łupem, a `Esc`
zamyka okno. Przy „Bijatyce” bez wpisu w kompendium stoi pięść, nie pistolet. T4b 4.8 czeka na
ostatnią klatkę marszu przed kością skryptu — zamknąć zaległość po zielonych przebiegach T4b.

**Przebieg ataku na czacie (sklejanie kart jednej mechaniki z `POMYSLY.md`, MG 03.11) — czeka
na wdrożenie i oględziny przy stole (Firefox).** Atak, rzut obrażeń i każde ich nałożenie (także
skutki gazu i EMP) to jedna karta, która stoi na miejscu najnowszego kroku. Rozliczona zwija się
sama do linii „Kowal · broń → cel · werdykt” z przebiciem, PW i ranami na każdym celu; klik
rozwija, „Zwiń” zwija. Starcie (Pochwycenie, Konfrontacja) też się zwija, Duszenie i Rzut zostają
osobno. Sklejanie robi klient — wiersze w bazie, historia, boty i eksport bez zmian; serwer tylko
wysyła karty skutków amunicji z Testem po karcie ataku i z jej id. Umowy na górze `czat` i `atak`.

**Gęsta karta rzutu na czacie (zlecenie MG z 03.11) — czeka na wdrożenie i oględziny przy stole
(Firefox).** Duża suma zniknęła (Test podaje ją w plakietce, reszta „= N” za kośćmi), tytuł rzutu
stoi w nagłówku obok postaci, kości i źródła modyfikatorów dzielą wiersz, wszystkie plakietki
(krytyk, wynik, werdykt ataku/starcia) — drugi; cele granatu i ognia zaporowego to kafle,
karta obrażeń płynie wierszem. Przy belce 620 px Test + obrażenia + granat z trzema celami
+ nałożenie obrażeń: 441 px zamiast 686. Umowa na górze `czat`, sklejanie kart — akapit wyżej.

**Wybór celu ze stosu figur (zlecenie MG z 03.11) — czeka na wdrożenie i oględziny przy stole.**
Klik celownika w pole, na którym stoi więcej niż jeden cel, nie strzela w figurę z wierzchu:
przy kursorze staje „Kilka celów na tym polu — w kogo?” z listą (nazwa, powtórzona z numerem,
stan ran), a wybór ładuje kubek jak klik w pojedynczą figurę (dalej okno Celowania). Umowa na
górze `atak`.

**Asortyment handlarza z kompendium (zlecenie MG z 02.11) — czeka na wdrożenie (migracja bazy)
i oględziny MG przy stole.** MG w sekcji „Sklep” karty NPC-a ustawia poziom dostępności dla
pozostałych kategorii i osobno dla Broni, Dodatków, Pancerza, Sprzętu, Używek i leków
i Programów; wpisy kompendium w zakresie stoją u gracza na półce jako „∞”, a skup bierze tylko
rzeczy z zakresu. Rozstrzygnięcia bez pytań — w notatce sesji. Umowa na górze `ekwipunek`.

**Sceny przykładowe (etap 66, zlecenie MG z 31.10) — czekają na oględziny MG przy stole
i na wdrożenie.** W panelu scen MG pod listą stoi zwijana sekcja „Przykładowe”: wzorce
z `data/public/scenes/<id>/scene.json`, wspólne dla każdego MG, a „Dodaj do kampanii” zakłada
własną kopię (scena, pojazdy MG, karty NPC-ów, figury w fotelach, notatki MG). Wzorzec niesie id
z alternatywami zamiast treści podręcznika. **Pierwszy wzorzec, „Pościg na wiadukcie”, MG skasował
04.11** („niedokończony projekt”). Jego następcą jest **66c „Ostatni zjazd”** (zrobiony 04.11,
`etap-66c-ostatni-zjazd.md`): pościg na 2–3 graczy na wbudowanej estakadzie. Drużyna goni
furgon z porwaną netrunnerką Iskrą (uśpiona, stan Nieprzytomna), są trzy auta wroga, a Rydwan
czeka w rezerwie (`status: behind`) do „Przywróć do pościgu”. Pięć notatek MG rozpisuje rundy,
skalowanie, teksty dla graczy i zakończenia. **Rozegrany w przeglądarce 04.11** (Rdza, Kosa, Szew
na `dev.db`, 7 rund, sukces z kosztem) i poprawiony wg decyzji MG: Rydwan bez karabinu
pokładowego, pistolet dla postaci bez broni w schowku Wozu (notatka ❓ pkt 9), NPC-e +1 do broni
(Szron i Kłoda +2). Kopia sceny w „Oględzinach 12.09” jest sprzed tych zmian. Z 11 błędów
z `zaleglosci.md` (04.11) pięć naprawionych 04.11 w piątej sesji, pasek „Zderzenie” i `/jako`
w szóstej; reszta drobiazgów UI pościgu czeka. Szczegóły w `etap-66c-ostatni-zjazd.md`
(„Rozegranie w przeglądarce”). Wzorzec umie od 66c tło z `CHASE_ROADS`, auto
w rezerwie i stany figur, a **załoga auta poza pościgiem nie istnieje dla gracza** (reguła ogólna,
decyzja MG). Testy serwera wzorców stoją na fiksturze `test-poscig`
(`ServerConfig.sceneTemplatesDir`). Plik etapu `etap-66-sceny-przykladowe.md`, umowy na górze
`mapa`. **Od 66b (31.10) wzorzec umie zwykłą mapę:** ciemność, ściany, drzwi, osłony,
figury z ikoną i kierunkiem, gniazda Sieci i Architekturę z uśpionymi urządzeniami. Drugi
wzorzec to „Fabryka dronów”: ciemna hala, drużyna (netrunner + bojowiec) wchodzi dolną bramą po
drzazgę z prototypu „Sowa” na prawym górnym lądowisku; patrol trzech dronów, 4 kamery, 11
uśpionych Szerszeni (alarm = MG włącza je w Sieci), 5 ukrytych gniazd. Plik etapu
`etap-66b-fabryka-dronow.md`, umowa na górze `mapa`.

**Etap 65 „Scena pościgu i walka pojazdów” (zlecenie MG z 30.10) zrobiony 30–31.10 (65a–65e)
— czeka na oględziny MG przy stole (szew bieżni na żywo, prawdziwy pas mapy wiaduktu) i na
wdrożenie (na VPS dograć `vehicles.json`).** Pojazd to `Vehicle` na karcie (katalog s. 190–191,
Moto jako prawdziwe pojazdy), scena „Pościg” przewija tło bez szwu, auta to `SceneVehicle`
z fotelami, kierowca jedzie z budżetu tury (`Ruch / 4`), auta dryfują o `(Ruch − tempo) / 4`
i odpadają za krawędzią. Auto jest celem ataku (OB kadłuba, PUK, wrak, słaby punkt, szyby
kuloodporne), ma Manewry, taranowanie i broń pokładową. Od 65e MG wypuszcza w walce przeszkody
z palety „Przeszkody” (ikona barierki na pasku narzędzi): przy przedniej krawędzi, na pasie pod
kursorem; przeszkoda jedzie co rundę w tył o `tempo / 4`, a przed autem staje i daje kierowcy
pasek „Gwałtowny skręt / Taranuj”. Wyrzutnia kolczatki z Moto: „Zrzuć kolczatkę” w menu auta,
Prowadzenie PT 17 albo 4k6 w słaby punkt. Plik etapu `etap-65-poscig.md` (decyzje MG
i rozstrzygnięcia każdego podetapu), zasady domowe w `decyzje-i-uproszczenia.md`, umowy na
górze `mapa`, `tura`, `atak`, `postac` i `kopie`, stały E2E `48-poscig/t65-przeszkody`
(`@szybkie`).

**Szybka wymiana wzorem BG3 (etap 64, zlecenie MG z 30.10) — czeka na wdrożenie i oględziny
przy stole.** Każda kolumna okna „Wymiana” to siatka kafli (`ItemGrid`): Ctrl/Shift+klik zaznacza
kilka rzeczy, przeciągnięcie albo dwuklik przenosi całe zaznaczenie jednym żądaniem, ilość stosu
stoi na pasku pod siatką. Handel u obu stron: mój ekwipunek | „Daję” nad „X daje”. Zapraszający
zgadza się z góry, a dok zaproszonego pokazuje „daje: …” i „Przyjmij” razem ze zgodą — prezent
to jedno kliknięcie po każdej stronie („Negocjuj” przyjmuje bez zgody). Plik etapu
`etap-64-szybka-wymiana.md`, umowy na górze `ekwipunek`.

**Wspólny widok drużyny to przełącznik sceny (zlecenie MG z 30.10) — czeka na wdrożenie i oględziny
przy stole.** „Gracze dzielą się widokiem” w Edycja sceny → Widoczność, domyślnie wyłączony
(także na starych scenach): gracz patrzy tylko własnymi figurami i pamięta tylko swój plan mapy.
Umowa na górze `mapa`, zaległość w `zaleglosci.md`.

**„Udostępniam AI” na czas (zgłoszenie MG z 29.10) — czeka na wdrożenie na VPS.** AI innego MG
gasło 2 min po zamknięciu karty panelu administratora (obecność właściciela z 44d; log VPS
z 25.10). Teraz przełącznik trzyma 2/4/8/24 h (domyślnie 4 h, „do HH:MM” obok), przeżywa
zamknięte karty, gaśnie po terminie i po restarcie. Obecność, karencja i `owner-absent` zniknęły.
Umowa w `serwer` (trasy AI właściciela). Do decyzji MG: flaga właściciela na koncie gracza
(`owner-link`) daje już tylko diagnostykę gatewaya.

**Etap 63 „Płynna walka gracza” (zlecenie MG z 28.10) zamknięty na 63a i 63b — 63c (karta
ataku z krokami na czacie, pasek „Krok X/3” nad kubkiem) MG kazał cofnąć 29.10; dalej etap 28,
potem T10.** Od 63b Unik i Odskok postaci gracza
rzuca serwer sam zaraz po karcie ataku (bez Szczęścia, kości 3D lecą), póki w menu kubka
zaznaczone jest „Unik i Odskok automatycznie” (domyślnie tak, `autoDodge` na karcie);
bot-towarzysz unika zawsze, NPC-e MG bez zmian. Karta niesie `autoEvasion`, więc nikt nie jest
o taki Unik wołany. Slot broni ma kropki ataków w Akcji (●● przy SS 2),
„Kończę turę” pulsuje, gdy z tury został najwyżej ruch, a pipsy „Ataki” gasną z Akcją. Sygnał
tury to od 28.10 krótka zapowiedź głosowa od MG (ttsMP3.com, `tools/audio/turn-voice.mp3`) —
jedyny wyjątek od naturalnych odgłosów. Decyzje MG 1–8 dla całego etapu w `etap-63-plynna-walka.md`, umowa na
górze `tura`.

**Jedna broń w rękach (zlecenie MG z 29.10):** karta trzyma najwyżej jedną broń — bez
deklaracji pierwszą z listy — a inną dobywa się z ekwipunku (przy pełnej ręce zamiana za Akcję).
Bijatyka, Sztuki walki i granat ręczny są zawsze pod ręką. Umowa na górze `atak`.

**Etap 62 „Sieć ze sceny” (zlecenie MG z 28.10) zrobiony — czeka na oględziny MG na VPS
(najpierw wdrożenie ikon urządzeń i tego etapu).** Figura z ikoną urządzenia (kamera, wieżyczka,
dron, robot, czujnik, terminal — nie mina) sama jest urządzeniem Sieci. Gniazdo bez Architektury
przy pierwszym podłączeniu składa „Sieć: <scena>” (wejście i węzeł kontrolny, PT „Standardowy”
albo 8) i zostaje do niej podpięte; do Architektury MG niepodpięte figury dochodzą w pierwszym
węźle z miejscem. Netrunner od podłączenia widzi „Urządzenia w tej Sieci” (nazwa stołu i rodzaj),
władzę daje dalej Kontrola. Umowa na górze `siec`.

**Ikony urządzeń na mapie (zlecenie MG z 28.10):** kamera, wieżyczka, dron, mina, czujnik, robot
i terminal stoją jako figury z sylwetką na krążku (`Token.glyph`). MG stawia je z sekcji
„Urządzenia” w „Grafikach” i zmienia w „🖼 Zmień grafikę…”. Umowa na górze `mapa`.

**Etap 61 „Skradanie się” (zlecenie MG z 28.10) zrobiony — czeka na słowo MG o rozstrzygnięciach
bez pytań (plik etapu); dalej etap 28, potem T10.** Gracz klika „Skradanie” w lewym pasku, MG
w panelu decyzji wybiera modyfikator (−4…+4) albo odmawia, gracz rzuca Skradanie kubkiem (w walce
za Akcję), a wynik to PT dla Percepcji NPC-ów. Figura w trybie jest półprzezroczysta. NPC-e
(poza Przyjaznymi) patrzą **własnymi oczami** (`tokenSightFor`) i rzucają raz na jedno skradanie;
zauważenie kończy tryb — Wrogi zakłada walkę z 56, Neutralny daje MG pasek. Póki ktoś się skrada,
walkę z 56 wyzwala wróg, który sam widzi figurę spoza trybu. Atak (cel bez Uniku), Bieg, zmiana
sceny i koniec sesji kończą tryb. Umowa na górze `tura`.

**Wszczep gracza tylko z Testem montażu (zlecenie MG z 25.10) — dalej etap 28, potem T10.**
Gracz montuje chrom z PT wyłącznie z Medykiem z Chirurgią (własnym albo prośbą do Medyka
innego gracza); bez Testu i ripperdokiem — tylko MG (`SURGEON_REQUIRED`). Umowa na górze `postac`.

**Eksploracja bez „Złap oddech” (zlecenie MG z 24.10):** marsz klikiem idzie do celu jednym
ciągiem, pula Eksploracji płaci już tylko lądowanie bez trasy i Skok. Czeka na oględziny
w przeglądarce (notatka sesji). Umowa na górze `tura`.

**Czytelny czat (etap 60, 24.10): 60a–60c zrobione, etap czeka na oględziny MG przy stole
(pierwsze kryterium) — dalej etap 28 i T10.** Karta czatu dostaje opakowanie `.chat-row`: „moje” (pasek i podkład), „do mnie”
(pasek i „▶ Ty”) albo „czeka na mnie” (do tego pulsująca bursztynowa obwódka). Rozstrzyga czysta
`chatInvolvement` w `shared/src/chat.ts` z pól, które wiersz już niesie, i figur gracza; u MG
„moje” to tylko to, co pisze sam (bez NPC-ów i kart serwera), a „do mnie” — szepty do MG, prośby
o Test, zgłoszone karty, propozycje botów. Piąty przycisk filtra „Ja” zwija resztę. MG
potwierdził: podświetlenie także u MG, kolor (60c) należy do gracza, nie do postaci. Od 60b
nagłówek karty zaczyna ikona rubryki filtra, a kolejna karta tego samego nagłówka w 2 min traci
go (`chat-grouping.ts`, biała lista `chatHeaderKey`; rzut, sprawa czekająca i „do mnie” stoją
osobno). Od 60c każdy gracz ma kolor (`CampaignMember.color`, paleta 8 nazw w `shared`, barwy
`--player-*` w motywie; MG — bursztyn tylko na tym, co pisze sam): pasek przy krawędzi wiersza.
**Imiona kont graczy nie pojawiają się w rozgrywce** (MG 24.10 — bez inicjału przy nicku, gracz bez
imienia w górnym pasku; reszta miejsc z kontem czeka na decyzję MG). **Wiersz ma najwyżej jeden
pasek** (uwagi MG z 24.10): biały „ja” wygrywa z kolorem autora, a karty czatu nie mają już
własnych kolorowych krawędzi. Kolor zmienia MG w „Graczach” (`chat:recolor` przemalowuje
karty na żywo). Rozstrzygnięcia bez pytań — w pliku etapu (sekcje 60a–60c). Umowy na górze `czat`.

**Prośba o Test wyskakuje MG panelem decyzji (zlecenie MG z 24.10) — dalej etap 28, potem T10.**
Prośba gracza o Test z karty (i o oględziny) nie jest już kaflem na 9 s: w prawym górnym rogu
mapy staje niemodalny panel z drabinką PT, „Ustaw…” i „Odmów”, po jednej sprawie z „+N czeka”;
„✕” odkłada (zostaje na czacie i w „Czeka na MG”). Panel jest wzorcem dla innych szybkich decyzji
MG — kandydaci w `POMYSLY.md`, umowa na górze `ui`.

**Etap 59 „Cechy z chromu i narkotyków” zamknięty 24.10 (59a–59c) — dalej etap 28, potem T10.**
Od 59b/59c narkotyki uliczne (Czarna szpryca, Błękitne szkło, Dopalacz, Grzmot, Syntkoka)
i alkohol (zasada domowa: −1 REF i +1 SW na godzinę, do trzech dawek) leżą na półkach
i zażywa się je z karty („Dawki” → „Zażyj” / „Wypij” / „Podaj”, Akcja w walce, bez bramki
Medyka); druga dawka wydłuża działanie. Cechy i Umiejętności liczą się jak efekt czasowy (sufit
10, pule bez zmian), a po końcu działania serwer rzuca na uzależnienie (kary, Człowieczeństwo
Szprycy, terapia guzikiem MG). Wszystko widzi tylko właściciel karty i MG (`gmrecovery`,
`gmroll` z adresatem). Przy okazji: fiolka trucizny na lekkie ostrze (30 min, trafienie = Test
zamiast obrażeń), limity „raz dziennie” farmaceutyków z zegara, Zryw z odliczaniem, Dynadetoks
zdejmuje narkotyki, termin rundowy efektów z 3 s. Stan karty: pole `chems` (`drugs.ts`).
Chrom z 59a: `CPRED_CHROME_MODS` (`chromestats.ts`). Umowy na górze `czas`, `ekwipunek`, `atak`,
`czat`; rozstrzygnięcia w `decyzje-i-uproszczenia.md`. Nowe `gear.json` i `ammo.json` są na
VPS od 24.10; farmaceutyki od 24.10 też do kupienia na półce „Używki i leki” (zasada domowa).

**Ciała leżą otworem jak otwarte skrzynie (zlecenie MG z 24.10) — dalej etap 28, potem T10.**
Martwą, leżącą, Ogłuszoną, Unieruchomioną albo Pochwyconą figurę — NPC-a **i postać gracza** —
przeszukuje każdy, kto stoi obok („Wymiana…” → łup). Bezbronne naklejki to flaga `searchable`
w `statuses.json`. Umowa na górze `ekwipunek`.

**Percepcja w drodze to ukryty rzut serwera (zlecenie MG z 24.10) — dalej etap 28, potem T10.**
Postać gracza w 4 m od ukrytej pułapki albo ukrytej figury MG rzuca Test Percepcji bez wezwania
i bez wiedzy gracza. Porażka nie zatrzymuje marszu, a wynik z nazwą rzeczy zna tylko MG. Sukces
zatrzymuje figurę przed tym, co zauważyła, i pokazuje graczowi kartę rzutu („Do MG i gracza”,
kości 3D), a po niej „X zauważa: …”. Wezwanie z kubka, blokada ruchu do rzutu
(`NOTICE_ROLL_PENDING`) i pasek „rzuć kubkiem” zniknęły. Umowa na górze `tura`.

**Kule, śrut i strzały się nie kończą (zlecenie MG z 23.10) — dalej etap 28, potem T10.** Zasada
domowa (podręcznik liczy każdy nabój, s. 94 i 169): magazynek dalej się opróżnia, ale Przeładowanie
napełnia go za darmo dowolnym pasującym rodzajem, także specjalnym; pudełek kul, śrutu i strzał nie
ma w ekwipunku, sklepach, kreatorze ani skrzyniach (stare zdejmuje odczyt karty i start serwera).
Granaty i rakiety dalej są sztukami w ekwipunku — u **wszystkich**, także NPC; „Licz amunicję”
zniknęło. Rozstrzyga `cpredWeaponAmmoCounted` (`ammo.ts`). Umowa na górze `ekwipunek`, wpis
w `decyzje-i-uproszczenia.md`.

**Etap 58 „Ukryte rzeczy, zamki i rozbrajanie pułapek” zamknięty 23.10 (58a–58d) — dalej etap
28, potem T10.** W 4 m od ukrytej pułapki albo ukrytej figury MG, której ta postać nie
sprawdzała, serwer rzuca Percepcję w ukryciu (od 24.10 — akapit wyżej; 22–23.10 było to wezwanie
z kubka). Przy figurze PT to rzut jej Skradania z chwili
rzutu (ZW + Skradanie + 1k10; figura bez karty — „PT Percepcji, gdy ukryta” od MG, bez niego
nikt jej sam nie zauważy). Zdany Test odsłania figurę **temu kontu** (`Token.sightings`,
`tokenHiddenFrom`), a jej ruch zabiera ją i daje nowy rzut. Od 58b gracz rozbraja widoczną
strefę z menu własnej figury („🛠 Rozbrój: …”), od 58c otwiera zamek drzwi, okna i bramy
(„Otwórz zamek: <Umiejętność>”, klucz przy klamce otwiera bez pytania). Rozstrzygnięcia bez pytań
z 58a–58d czekają na słowo MG (plik etapu). Umowy na górze `tura` (Percepcja w drodze, ukryte
figury), `mapa` (widoczność ukrytej figury, zamek drzwi) i `siec` (rozbrajanie).

**Etap 57 „Kopie kampanii” zamknięty 22.10 (57a–57c) — dalej etap 28, potem T10.** Zakładka
„Kopie” MG daje paczki ZIP z grafikami: kartę, scenę, sklep, bota, karty graczy i całą kampanię,
a jedno „Wczytaj z pliku…” (`POST /api/archive/import`) wczytuje każdy rodzaj jako **nowy**
(kampania nieotwarta, karta gracza spoza kampanii „czeka na gracza”, sklep zamknięty, bot
nieaktywny z relacjami po imieniu). Serwer sam odkłada kopie kampanii przy starcie i końcu sesji
oraz co godzinę (10 ostatnich sesji), a MG z nich **cofa kampanię** — te same id, gracze i czat
zostają, bieżący stan wyjeżdża do „(przed cofnięciem DD.MM)”, którą usuwa „Usuń…” w Panelu MG.
Gracz pobiera kopię własnej karty „⤓” na belce i w innej kampanii zgłasza ją „📂 Zgłoś kartę
z pliku…” w „Postaciach”; MG przyjmuje albo odrzuca na karcie czatu (i w „Czeka na MG”).
**Do wdrożenia:** `docker-compose.yml` montuje cały `vtt-data` raz — po `./deploy.sh` sprawdzić
`"linked": true` (lista na końcu `docs/DEPLOY.md`). Umowy na górze `kopie`, rozstrzygnięcia
w pliku etapu (sekcje 57a–57c).

**Inicjatywę gracza rzuca gracz (zlecenie MG z 22.10) — dalej etap 28, potem T10.** „Rzuć
wszystkim” i „⟳” MG rzucają tylko za NPC-e; gracz dostaje kubek załadowany inicjatywą, gdy jego
figura wchodzi do starcia, a 🎲 na pasie pulsuje do rzutu. Umowa na górze `tura`.

**Jedna ogólna osłona z PW i widocznością (zlecenie MG z 21.10) — dalej etap 28, potem T10.**
Paleta osłon ma pole PW i oko zamiast listy rodzajów z katalogu; ukrytej osłony gracz nie dostaje
wcale, a pierwszy jego strzał, który zatrzyma, ją odsłania. Umowa na górze `mapa`.

**Blokada rozwoju w walce (zlecenie MG z 21.10) — dalej etap 28, potem T10.** Póki w kampanii
stoi tracker walki (od „Załóż starcie”), gracz nie wydaje PD, nie zmienia Roli, Specjalizacji,
Taboru ani Poziomu życia, nie zakłada ani nie kończy nowej postaci, nie kupuje i nie prosi
o wszczep (`COMBAT_LOCKED`); MG bez zmian. Umowa na górze `postac`.

**Kamery i wieżyczki w Sieci (zlecenie MG z 20.10) — dalej etap 28, potem T10.** Kamera
z figurą na mapie patrzy stożkiem 90° wzdłuż grotu, a netrunner trzymający jej węzeł widzi jej
oczami (tylko on). „Obróć” wybiera jeden z ośmiu kierunków. Udana Kontrola przewozi kadr:
rzut oka na wieżyczki, potem kamera; nazwa urządzenia w oknie Sieci to przycisk kadru. Umowa
na górze `siec`.

**Etap 28 — VTT stoi na VPS od 18.10 (czwarta sesja): `https://vtt.tatanga.eu`, boty przez
Tailscale.** Kontenery `vtt-server` i `vtt-web` w `/opt/docker-apps/vtt`, dane w `/opt/docker-apps/vtt-data`,
NPM → `vtt-web:80`. Gateway na PC słucha na `0.0.0.0:8100` z kluczem (zapora: tylko 100.64.0.0/10);
klucz ma też lokalny serwer i E2E (pułapka na górze `boty`). **Źródłem prawdy jest VPS** — lokalny
`pnpm dev` niczego nie synchronizuje. Wydanie: push z PC, na VPS `./deploy.sh`. Zostało z etapu 28
(lista na końcu `docs/DEPLOY.md`): test odtworzenia na VPS (z MG, bez graczy), fail2ban i unattended-upgrades (VPS czeka
też na restart po aktualizacji jądra), monitoring. Już jest: SSH tylko kluczem (`ssh vps`), kopia
off-site na PC (`deploy/pull-backup.ps1`, zadanie „VTT pull backup”, `D:\kopie-vtt`). Potem T10 → T11.
Otwarta zaległość: jedno lokalne odtworzenie kopii padło (`zaleglosci.md`, 18.10).

**PD dla jednej postaci i komunikat o przyznaniu (zlecenie MG z 20.10) — dalej etap 28, potem
T10.** MG przyznaje PD całemu stołowi (Rytuały stołu) albo jednej postaci („✦ Przyznaj…” przy
liczniku na „Ścieżce Życia”), gracz wydaje je sam w „Awansie”. Właściciel dostaje pasek „Punkty
Doświadczenia” z „Rozwiń postać” — na żywo albo po wejściu (`seenAt` + potwierdzenie przeglądarki).
Umowa na górze `postac`.

**Test gracza tylko na wezwanie MG (zlecenie MG z 19.10) — dalej etap 28, potem T10.** Gracz
nie rzuci Testu Cechy ani Umiejętności, zanim MG nie ustali PT: klik w wiersz własnej karty to
prośba o Test, serwer bez wezwania odpowiada `CHECK_NEEDS_GM_DV`. MG i boty bez zmian. Umowa na
górze `kosci`.

**Etap 56 „Walka z zauważenia wroga” (zlecenie MG z 19.10) zamknięty 19.10 — dalej etap 28, potem
T10.** Figura ma postawę wzorem Foundry (Przyjazna / Neutralna / Wroga; NPC startuje Neutralny,
zna ją tylko MG — kolor obwódki, menu figury, pasek grupy, okno edycji). Gdy ktoś z drużyny
zobaczy wroga (ta sama miara, co lista figur gracza), serwer w trwającej sesji zakłada starcie
„Przed walką”, marsze drużyny stają na polu zauważenia, a gracze stoją (`COMBAT_PENDING`); MG ma
nad mapą „⚔ Rozpocznij walkę” / „Odwołaj”, a prawy panel sam przechodzi na „Walka” z „Dołącz do
walki” (wrogie na górze, wybór wielu). W trwającej walce zauważony wróg i NPC dołożony ręką
dostają inicjatywę od serwera. „Odwołaj” i koniec walki uspokajają widocznych wrogów, dopóki nie
znikną drużynie z oczu (pamięć w procesie). Plik etapu: `etap-56-walka-z-zauwazenia.md`, umowa na
górze `tura`, reszta w `POMYSLY.md`.

**Skok (zlecenie MG z 19.10) — dalej etap 28, potem T10.** Slot „Skok” w lewym pasku: dwie kratki
w jednym z ośmiu kierunków ponad barierą i osłoną za 8 m ruchu (w rundzie z dystansu tury, poza walką
z puli Eksploracji), pola lądowania liczy serwer (`token:jump-options`). Rozstrzygnięcia przyjęte bez
pytań (furtka blokuje, bez Akcji, przez wroga nie) czekają na słowo MG. Umowa na górze `tura`.

**Pytanie MG przed przekroczeniem budżetu tury (zlecenie MG z 19.10) — dalej etap 28, potem T10.**
Wydatek NPC-a MG, który nie mieści się w turze (Akcja, metry, LA, Bieg bez ruchu), staje: nad mapą
pasek „Poza budżetem tury” z „Wykonaj poza budżetem” / „Anuluj”, a „Wykonaj” powtarza intencję na
serwerze z licznikiem przekroczeń jak dawniej. Figura gracza w ręku MG i boty — bez pytania.
Umowa na górze `tura`.

**Zaległości zamknięte 18.10 (druga sesja) — dalej refaktoryzacja całości pod osłoną suity, potem
T10.** Pełny domyślny przebieg z gatewayem 370/379 (3 wpisy konsoli przy restarcie instancji, powtórka
zielona), `40-odpornosc` zielona, punkty `po-T3`…`po-T6` odbudowane **z krokami `@llm`**. Linia
bazowa refaktoryzacji to ten przebieg. Otwarta zaległość została jedna: paczka AI dla innych MG
(po becie). Pomiary marszu gracza w `t7c-mapa` liczą od 18.10 postoje puli Eksploracji.

**Plansza „Wszyscy zginęli” (zlecenie MG z 17.10) — dalej refaktoryzacja całości pod osłoną suity,
potem T10.** Gdy każda figura graczy na scenie ma stan Martwy, stół zasłania plakat logowania
ze sloganem „Night City nie wybacza.” i przyciskiem „Teraz możesz bezpiecznie
wyłączyć komputer” (gracza wylogowuje, MG zamyka planszę). Gdy w walce zginą wszyscy spoza
drużyny, MG dostaje nad mapą pasek „Przeciwnicy pokonani” z „Zakończ walkę” / „Jeszcze nie”
(walka sama się nie kończy). Umowy na górze `ui` i `tura`.

**Etap 55 „Komunikaty wzorem Foundry” (zlecenie MG z 17.10) zamknięty 17.10 (55a + 55b) — dalej
refaktoryzacja całości pod osłoną suity, potem T10.** Komunikat dla jednej osoby to pasek w jednej
kolumnie na górze-środku nad mapą (`notices.ts`: `notifyInfo` / `notifyRefusal` / `notifyChoice` /
`noteAck` / `clearNotices`, rysuje `NoticeColumn`), nie notka w czacie ani zdanie w oknie — w czacie
zostały boty i komendy `/…`. Od 55b odmowy i wyniki **kliknięć** w oknach (Wymiana, Sieć, karty
obiektów, panele karty, Kompendium, Kopie) też idą do kanału; na miejscu zostają tylko błędy
**formularzy z polami** i dialogów (`.auth-error` w skórze paska z nagłówkiem „Błąd”) oraz **stany**
(`InlineNotice`). Unik i „Czeka na MG” to bursztynowe paski-wezwania. Granica i lista okien —
„Rozstrzygnięcia 55b” w `etap-55-komunikaty.md`, umowa na górze `ui`.

**Nieprzytomny i Martwy oddają turę sami (zlecenie MG z 17.10) — dalej refaktoryzacja całości
pod osłoną suity, potem T10.** Po hookach startu tury serwer przekazuje kolejkę dalej, a czat
mówi „Tura oddana — Nieprzytomny/Martwy”; zaległy Test Przeżywalności najpierw pada. Umowa na górze
`tura`.

**Etap 54 „Ruch wzorem BG3” (zlecenie MG z 17.10) zamknięty 17.10 — następna jest
refaktoryzacja całości pod osłoną suity, potem T10.** Poza walką zaznaczenie nie rysuje trasy,
a jeden klik w podłoże rusza figurę (gracz i MG). W turze figury podgląd z pasami zostaje: zielony
— jeden klik, bursztyn — drugi klik **wydaje Akcję na Bieg** (`extra` w `token:walk` i lądowaniu,
serwer księguje Bieg dopiero, gdy metry wyjdą poza Ruch), szary i mgła — drugi klik idzie do
granicy zieleni. W cudzej turze nic. Odznaczanie `Esc` / prawy klik w puste. **E2E:** `walkOnMap`
/ `walkWorld` klikają drugi raz tylko przy `__vttE2E.walkTargetPending()`, a `clickWorld` czeka,
aż kamera stanie. Plik etapu: `etap-54-ruch-wzorem-bg3.md`, umowa na górze `tura`.

**Śmiertelnie Ranny i Ustabilizowanie (zlecenie MG z 17.10) poprawione 17.10 — dalej
refaktoryzacja całości pod osłoną suity, potem T10.** Śmiertelnie Ranny gra turę dopiero po
Teście Przeżywalności: gracz rzuca kubkiem (do tego czasu bez Akcji, Ruchu i „Kończę turę”),
NPC i boty dostają rzut od serwera na starcie tury. Trafienie atakiem daje mu Ranę Krytyczną
i +1 do Testów do Ustabilizowania. Runda trwa 3 s (minuta = 20 rund). Umowy na górze `tura`,
`atak`, `czas`.

**Etap 53 „Konto administratora” (zlecenie MG z 17.10) zamknięty 17.10 — następna jest
refaktoryzacja całości pod osłoną suity, potem T10.** Serwer prowadzi konto roli `ADMIN`
(**`pantosz`**, zakładane z `.env`: `VTT_ADMIN_LOGIN`/`VTT_ADMIN_PASSWORD`, hasło tymczasowe do
zmiany przy pierwszym wejściu, potem `.env` go nie nadpisuje). Nie siada przy stole: ma panel
z sesjami (trwające z graczami przy stole, „Zakończ sesję”, dziennik `GameSession`), kontami MG
(hasło tymczasowe z wymuszoną zmianą, link resetu, AI, blokada, usunięcie z kampaniami),
AI właściciela, przełącznikiem rejestracji i kopiami całej bazy. **Konto MG z `.env` już nie
zarządza** (decyzja MG): bez panelu kont, znaczka „AI” i kopii całej bazy, ale jego kampanie
mają AI zawsze. **`pantosz` w `dev.db` ma nietknięte hasło tymczasowe MG — nie loguj się nim do
oględzin** (pułapka na górze `ogledziny`; panel ogląda się na instancji E2E kontem `admin-e2e`).
Plik etapu: `etap-53-konto-administratora.md`, umowa na górze `serwer`.

**Etap 52 „Ruch gracza wyłącznie klikiem” (zlecenie MG z 15.10) zamknięty 15.10 — następna jest
refaktoryzacja całości pod osłoną suity, potem T10; zaległość: T5b i długie specyfikacje
odporności przy gatewayu (`zaleglosci.md`).** Gracz nie przeciąga figur: zaznacza figurę, klik
w podłoże wskazuje cel (podświetlone pole), drugi klik w to samo pole rusza (także MG i w walce;
`Esc` odwołuje). Serwer zatwierdza całą trasę z góry (`token:walk`), a klatki marszu gracza
rzutuje na nią, więc widzenie i pamięć mapy rosną tylko z legalnej drogi. Przez widoczną figurę
spoza drużyny nie przejdziesz, na zajętym polu nie staniesz. „Ruch graczy” ma **Stop
i Eksplorację** (Swobodny usunięty, migracja `free` → `explore`), a „Rozpocznij sesję” stawia
aktywną scenę w Stop. Marsz dłuższy niż pula łapie oddech na jej granicy i sam idzie dalej.
Plik etapu: `etap-52-ruch-gracza-klikiem.md`, umowa na górze `tura`, pułapka w `testy`.

**Etap 51 „Przegląd stref bronionych” (zlecenie MG z 15.10) zamknięty 15.10 — następna jest
refaktoryzacja całości pod osłoną suity, potem T10.** U MG ukryta strefa ma przerywany obrys
i „ukryta” w podpisie (kartę otwiera dwuklik przy narzędziu ⚠). Gracz dostaje strefę bez PW
i przełącznika, a pułapka, która go złapała, staje mu się widoczna. Efekt `area` bije wszystkich
na obszarze, zniszczony dywan puszcza, a wieżyczka z przypiętą figurą liczy PW na figurze.
Plik etapu: `etap-51-strefy-bronione-przeglad.md`, umowa w `siec`, reszta przeglądu w `POMYSLY.md`.

**Etap 50 „Start walki, prowadzenie figury i celowanie wzorem Foundry” (zlecenie MG z 10.10)
zamknięty 11.10 (50a–50c) — następna jest refaktoryzacja całości pod osłoną suity, potem T10.**
Od 50a starcie zakłada „⚔ Do starcia”, „⚔ Rozpocznij walkę” rzuca NPC-om inicjatywę; od 50b MG
w walce prowadzi jedną figurę (tura NPC-a ją daje, klik w inną celuje albo pokazuje, inną bierze
się z pasa albo „🕹 Prowadź tę figurę”). **Od 50c figura ma trwały cel:** `T` nad figurą albo
podwójny prawy klik (menu figury łapie drugi klik) — prowadzona figura mierzy w tamtą, jej grot
stale wskazuje cel każdemu, kto widzi obie figury, prowadzący ma bledsze narożniki na celu,
a broń z paska od razu ładuje kubek na cel (ponowny klik — kolejny strzał, `Esc` odkłada).
Cel należy do figury, nie do konta (decyzja MG 11.10), żyje w pamięci serwera
(`realtime/target.ts`, `token:target`, `targets` w `state:sync`) i schodzi ze zmianą sceny,
końcem walki i skasowaniem figury. Decyzje — `etap-50-walka-wzorem-foundry.md`, umowy w `tura`.

**Etap 49 „Szybkie tworzenie NPC-ów i wrogów przez MG” (zlecenie MG z 10.10) zamknięty 10.10
(49a + 49b) — następna jest refaktoryzacja całości pod osłoną suity, potem T10.** Od 49b okno ma
„🎲 Losuj z Roli” (wymaga Roli): 1k10 na wiersz Cech, Umiejętności z tabeli Ulicznika z rozrzutem,
broń, pancerz i tarcza z pakietu Roli (`creation:random-npc`, karta `gmroll`; dane `streetrat`
w `creation.json` — przepisane z PDF-a, `parse-creation.py` ich nie nadpisuje). Od 49a **rzuty
kreatora MG widzi tylko MG** (`gmroll`), a MG ma na górze „Postaci” jedno okno „＋ Nowa postać…”
(`NpcCreateWindow`) z typem: **Statysta** (karta-wzorzec — każda figura postawiona z niej
dostaje własną kopię karty „Nazwa 1, 2…”), **Nazwany NPC** (jedna karta) i **Postać gracza**
(kreator). Statblok buduje `cpredNpcSheet`; przełącznik wzorca „⧉” w wierszu NPC-a; grupy
„Wzorce statystów” i „Statyści z wzorców”. Formularz „Imię + Utwórz” usunięty. Przeciąganie
z listy niesie okrągły portret 56 px. Decyzje — `etap-49-npc-mg.md`, umowy w `statysta`.

**Etap 48 „Ekwipunek gracza: skąd przybywają rzeczy” zamknięty 10.10 (48a–48c) — następna jest
refaktoryzacja całości pod osłoną suity, potem T10.** **Od 48c karta nie ma pustych wierszy** —
także u MG: rzeczy przychodzą z zakupu, wymiany, łupu, kreatora i od MG („Dodaj za darmo”; rzecz
fabularną MG zakłada własnym wpisem w Kompendium, sekret pisze w uwagach wiersza — wpis widzi cały
stół). Gracz pisze tylko uwagi, wyrzuca, zużywa (ilość w dół), zakłada pancerz i umieszcza wszczep;
nazwa, Obrażenia, LA, OB, kara, ↻ i ⊕ Ulepszanie są MG. Serwer: `ITEM_LOCKED`
(`cpredPlayerItemPatchProblem`, `itemlocks.ts`) — **nowe pole wiersza, które gracz zmienia sam,
dopisz do listy `*_FREE`**. Dodatek do broni to towar (montaż z Wyposażenia, zdjęty wraca),
„Znaleziony — montaż” wszczepu wymaga wiersza w Wyposażeniu (MG: „Do Wyposażenia”). Od 48b dek
i Programy to towar (`character:deck`, umowa w `siec`); od 48a przypomnienie o zakupach w kreatorze
gracza i Zakwaterowanie Korpo wg Pracy Zespołowej. Decyzje — `etap-48-ekwipunek-gracza.md`, umowy
w `ekwipunek`, `siec`, `postac`, `ui`.

**Etap 47 „Cennik domowy” zamknięty 10.10 (47a + 47b) — następna jest refaktoryzacja całości pod
osłoną suity, potem T10.** Ed to mniej więcej euro: katalog z plików mnoży się **przy wczytaniu**
(`systems/cpred/pricing.ts`: sprzęt trwały ×10, amunicja i drobny sprzęt ×3; czynsz, Poziom
życia, wypłaty i gotówka startowa bez zmian; pasma i poziomy sklepu bez zmian). Kompletny Pakiet
dostaje **gratis wyposażenie Roli**, a Krawędziarzowi pakiet Roli daje MG „Dodaj za darmo”.
**Od 47b każda karta poza pojemnikiem ma stały wiersz „Bijatyka”** (i „Sztuki walki” od
Umiejętności 1) na końcu broni — nie da się go usunąć ani oddać (`barehands.ts`, umowy w `atak`
i `ekwipunek`). **Łańcuch E2E liczy w nowych cenach** (Kowal z pakietem Roli od MG, wypłata
1000 ed w T6a), `po-T3`…`po-T6` odbudowane 10.10; stare punkty w `.e2e/checkpoints-bak-47a`.
Zapis tabeli losowej nie czeka już na kości (#72). Decyzje w `etap-47-cennik.md`, cennik
z pozycjami: `data/private/cpred/cennik-x10.md`.

**Etap 46 „Wymiana, sklepy, amunicja, pojemniki” zamknięty 09.10 (46b2 ostatnia).** Pojemnik to karta NPC-a z polem `container`
i figurą: MG stawia skrzynię, bagażnik albo schowek narzędziem „📦” w pasku mapy (rodzaj, klik —
otwiera się kompaktowa karta: zamek, PT, Umiejętności, „Wydaj klucz”, „Pozwól spróbować znowu”,
zawartość); karty pojemników siedzą w „Postaciach” w zwiniętej grupie „Pojemniki”. Gracz podwójnym
klikiem albo „📦 Otwórz…” z menu figury dostaje okno „Wymiana” w trybie `container`: „Otwórz”,
„🔑 Otwórz kluczem” albo „Otwórz zamek” (wezwanie do Testu, kubek otwiera się sam, jedna próba na
postać), po otwarciu „←”, „Zabierz wszystko”, „→”. **„Stos”** powstaje z wiersza przeciągniętego
na mapę — z ikonki wiersza na karcie (cały wiersz) albo z „Mój ekwipunek” w oknie (ilość z pola)
— i znika pusty. Zawartość nieotwartego nie opuszcza serwera (kanarek w T2c i `t46b-`). Decyzje MG
i odstępstwa — w pliku etapu (sekcje 46b), umowy w `ekwipunek` i `mapa`.

**Etap 46c „Zapas amunicji” zamknięty 09.10 (46c1 + 46c2).** **Przeładowanie zużywa naboje z pudełek w ekwipunku** na kartach drużyny
(gracz, towarzysz-bot); NPC i statysta MG są „bez dna”, dopóki MG nie zaznaczy „Licz amunicję”.
Pudełko to wiersz wyposażenia z `ammo` (kaliber = pole „Amunicja” typu broni), kupowany paczkami
(10 kul / 1 granat) w Kompendium, w kreatorze i u handlarza; granat ręczny bez magazynka bierze
sztukę przy rzucie, gracz naboi ręką tylko odejmuje (`AMMO_LOCKED`). **Łańcuch E2E liczy amunicję
od 46c2:** Kowal kupuje w kreatorze 2 paczki zwykłej do B.C. Pistoletu (230 ed), po walce T4b
retest #82 (granat bez zapasu → `NO_AMMO`, pudełko od MG → 2/2), w T5a MG daje 2 paczki
przeciwpancernej z Kompendium, T5b 5.9 zmienia rodzaj z zapasu; **`po-T3`…`po-T6` odbudowane
pełnym przebiegiem 09.10**. Pudełka w E2E rozdaje `giveAmmo` z `fixtures/kompendium.ts`. **T3b i T5b
zakładają już „oczy drużyny” z etapu 45** (Ola widzi oczami Kowala; marsz Kowala obchodzi kuchnię
tarasem). Decyzje MG w pliku etapu (sekcja 46c), umowy w `atak` i `ekwipunek`. Jedno okno
„Wymiana” z 46a — kontekst w `archiwum/od-czego-zaczac.md`.

**Etap 44 „Konta MG” zrobiony i odebrany — T9b zamknięty 04.10** (`t9b-dwie-grupy` 15/15 dwa razy
— środkowy z trzech przebiegów padł tylko na filtrze konsoli, zero B0–B2, trzy B3 #79–#81 czekają na triaż MG; wynik w `testy.md` 6.5). **Następna jest
refaktoryzacja całości pod osłoną suity, potem T10.** T9b gra AI na atrapie gatewaya z dziennikiem
żądań (`fixtures/fake-gateway.ts`, tryb `reply`), a progi slotów i karencji skraca env. Kampanie i sesje jak w 44c
(kampania **otwarta** u MG, sesja zajmuje jeden z dwóch slotów, gracz bez sesji ma „Między
sesjami”). **AI właściciela:** zwykły MG prosi w Panelu MG, a decyduje **od etapu 53 administrator**
w swoim panelu (do 53 — każde konto z flagą przez znaczek „AI” w górnym pasku; konto gracza
dalej dostaje flagę w „Ustawienia → Konto” hasłem właściciela, ale daje ona już tylko obecność). AI dostaje kampania właściciela zawsze, a kampania MG
ze zgodą — gdy właściciel jest obecny i ma włączone „Udostępniam AI” (gaśnie samo 2 min po jego
ostatniej karcie i po restarcie). **AI trzyma jedna trwająca sesja** (pierwsza uprawniona; koniec
przekazuje dalej; „Przejmij AI” tylko dla własnej sesji właściciela), przygotowanie dostaje AI, gdy
nikt go nie trzyma. Każde żądanie AI idzie przez bramę kampanii (`campaignAi`, umowa w `boty`),
odmowa to `AI_UNAVAILABLE` z powodem. Decyzje MG z 04.10 na końcu `etap-44d-ai-wlasciciela.md`.
**W `dev.db` zostało konto MG `ogledziny-b` (hasło `ogledziny-b-haslo`) z kampanią „Oględziny 44d
(MG-B)”, zgodą na AI i graczem „Właściciel”** — śmieci z oględzin, wolno skasować.

**Kolejność (MG 03.10, korekty 08.10, 09.10 i 10.10): 44a → 44b → T9a → 44c → 44d → T9b → 45 → 46a1 → 46a2 → 46c1 → 46c2 → 46b1 → 46b2 → 47a → 47b → 48a → 48b → 48c → 49a → 49b → 50a → 50b → 50c → refaktoryzacja → T10 → 28 → T11.** (50a i 50b zamknięte 10.10, 50c — 11.10.) **Korekta MG 18.10: refaktoryzacja odłożona, najpierw próbne wdrożenie 28, potem T10 → T11.**

**Etap 43a zamknięty 26.09 (zlecenie MG spoza planu):** zakładka „Walka” to portrety z ranami od
dołu, ikonami efektów i akcjami grającego pod jego kartą; inicjatywa (rzut, remis, wpis, kubek
gracza, kolejność) żyje tylko na czarnym pasie; **odsetek PW widzi cały stół** (`hpShare`, decyzja
MG — obrączka na cudzych żetonach), „Postacie” w dwa wiersze. **43b** (animacja trafienia, iskry,
cięcie wręcz) i **43c** (plamy krwi na serwerze) rozpisane — MG wybrał „43a teraz, potem T4b”, więc
kolejność 43b/43c względem testów ustala MG. Umowy w `ui` i `mapa`.

**Otwarty jest tylko etap 28 (wdrożenie na VPS).** Przed nim idą **testy przed betą** (`testy.md`,
rejestr `testy-rejestr.md`): **T1, T2, T3a–T6c zamknięte** — **T6c 01.10: pełny przebieg od zera 196/196 dwa razy z rzędu (~31,5 min)** po dwóch poprawkach: kreator T3a skryptuje kości Cech Kowala, gateway ogranicza bufor promptów llama-server (`--cache-ram 2048`, wcześniej 8 GB w RAM-ie dusiło PC); T6b 30.09 (efekt na Cesze co do minuty, Ustabilizowanie obejściem krótką walką — **#42 B1: poza walką nie ma go w UI**, doba i odpoczynek, dziennik z kanarkiem, streszczenie i screamsheet botem, eksport, kopia z harmonogramu odtworzona na czystym katalogu, import na pustej instancji; nowe #42–#45, dopisek do Z10), T6a 29.09 (handel, sklep, Paser, PD,
Ola Medykiem operuje Kowala; zadanie Z10 — brak importu kampanii), T5b 27.09 (walka druga na „Bramie”: wieżyczka ze strefy, Demon, Kruk, przejęcie węzła, pad gatewaya w turze bota przez pośrednika TCP, F5 w Sieci, amunicja przeciwpancerna; sześć nowych błędów #34–#39), T5a 27.09 (przygotowanie „Bramy”, Skaner, run do Pliku; jego błędy #28–#33 naprawione i retestowane tego samego dnia), T4b 27.09 (granat, rana
krytyczna, Test Przeżywalności, Pochwycenie, wezwanie, łup i przekazanie; T4a przekalibrowany pod
obecne `po-T3`, retest #16, #19, #20 OK). **27.09 naprawione i retestowane:** #15, #17, #18, #23–#27
(`574cf4d`) oraz #28–#33 z T5a (`77e0f6f`; wagi w rejestrze dalej „do triażu MG”). **29.09 naprawione i retestowane #34–#39** (`8277386`), **30.09 — #40 i #41** (`21cbedd`:
gracz wskazuje po id tylko drużynę; operacja u Medyka innego gracza to prośba z ceną Medyka) oraz
retest #21 i #22. **01.10 naprawione i retestowane #10–#13 oraz #42–#45** (`a551f3a`) — #1–#45 zamknięte; **01/02.10 naprawione i retestowane #46 i #47** (`1e6f5dd`: limit odpowiedzi modelu w turze bota to `AI_TIMEOUT`, zapis karty nie cofa figury w marszu — umowy w `boty` i `mapa`) — **02.10 naprawione i retestowane #48 i #49** (`715df2b`: rzuty doganiają stół, karta niesie `revision` — umowy w `kosci` i `karta`), **02/03.10 naprawione i retestowane #50–#52** (`17f42a4`: figura łapie klik tylko na swoich polach, zmiana sceny zwalnia grafiki Pixi i pulę, kości zwalniają klony geometrii — umowy w `mapa` i `kosci`) — **rejestr bez otwartych błędów**; limity tempa, sesja gniazda i uploady za logowaniem (umowa w `serwer`), sesja i link zaproszenia ważne rok; zadania Z2–Z4, Z7 (reszta), Z9–Z11 dla etapów 28 i „Konta MG”. Suita `packages/e2e` (`pnpm test:e2e`)
stawia izolowaną instancję z `dist/` na :3101/:4173 i nie dotyka `dev.db`; **T6 podzielony na T6a/T6b/T6c** (decyzja MG z 29.09); **T7a zamknięty 01.10** (sieć, restart, dwie karty, degradacja AI — `pnpm test:e2e 40-odpornosc`,
poza domyślnym przebiegiem, od 02.10 z T7b i T7c 42 testy); **T7b zamknięty 02.10** (obciążenie stołu,
długi czat, rozmiar bazy — liczby w `testy.md` 6.3; **#48** stół minuty za serwerem przy częstych
rzutach, **#49** spóźnione echo zapisu karty gubi dopiski — triaż MG 02.10: B2 i B0, naprawione tego samego dnia); **T7c zamknięty 02.10**
(wydajność mapy na scenie 4096 i wyciek pamięci — `t7c-mapa`, `t7c-pamiec`, liczby w `testy.md` 6.3:
mapa 60 kl./s wszędzie poza Firefoksem gracza w marszu na Dynamicznej, serwer bez wycieku;
**#50** bufory Pixi po przełączeniu sceny, **#51** geometrie kości 3D, **#52** klik pod cudzą figurą
łapie jej podpis — to był „marsz Sowy”); **T8a zamknięty 03.10** (decyzja MG: T8 przed refaktoryzacją, podział T8a/T8b/T8c — `specs/50-przegladarki`,
macierz silników, ekrany 1920 × 1080 i 2560 × 1440, motyw, konsola; nowe #53–#55 — **03.10 triaż MG: #53 naprawiony** (szew sprite'a zasłony, `isRenderGroup`, umowa w `mapa`), **#54 i #55 odrzucone** — rejestr znów bez otwartych błędów);
**T8b zamknięty 03.10** (pierwszy kontakt: nowy gracz od linku do strzału w ~20 min bez pytań o UI; #56–#71 w rejestrze) i **tego samego dnia nowa zasada stołu (decyzja MG): obrażenia za kartę ataku rozliczają się same, Unik przed obrażeniami, jeden rzut na trafienie, grot za celownikiem** (`029cd36`, umowy w `atak` i `mapa`) — **03.10 (druga sesja): retest T5b → T6b z gatewayem zielony, triaż #57–#71 zrobiony (12 naprawionych w `120646b`, #66/#68/#71 B3 czekają), grot celowania widzi cały stół (`token:aim`, umowa w `mapa`), pełny przebieg 240/240**; **T8c zamknięty 03.10 (trzecia sesja)** — pobieżna regresja obszarów spoza scenariusza: `pnpm test:e2e t8c-` 31 testów z `po-T6` (mapa i „Lombard”, UI i ustawienia, tabele, asystent zasad, baza wiedzy, siedem Zdolności Ról, Reputacja, styl życia; lista w `testy.md` 6.4), nowe #72–#78; **03.10 (czwarta sesja) triaż MG i poprawki #66, #68, #71–#78** (`b9873e8`, retest `00-baseline` + `t8c-` 36/36) — **rejestr znów bez otwartych błędów**; **refaktoryzacja pod osłoną suity przesunięta za etap 44 (decyzja MG 03.10)** (pomiary T7b/T7c i T8a to jej linia bazowa). **Pełny przebieg puszczaj we własnym oknie konsoli, a gateway — w terminalu MG** (pułapka w `testy`).
Kolejność (decyzja MG z 26.09, korekta 01.10):
**T3–T6 → T7a–T7c → T8a–T8c (korekta 03.10) → 44a → 44b → T9a → 44c → 44d → T9b (korekta 03.10, piąta sesja) → 45 → 46a → 46c → 46b (korekta 08.10) → refaktoryzacja całości pod osłoną suity → T10 (z powtórką automatu T8a) → 28 → T11**.
Refaktoryzację odłożono 05.09 — od tamtej pory doszło sześć etapów i naprawa kreatora.
Nie proponuj makr (36 wycofany) ani głosu (12, 21, 22). Największe pliki do pocięcia przy
refaktoryzacji: `MapRenderer.ts` (294 KB), `CharacterSheet.tsx` (172 KB), `socket.ts` (152 KB),
`roleability.ts` (121 KB), `CharacterCreator.tsx` (111 KB) — czytaj je fragmentami (`grep` + zakres).

**Stan UI (20.09):** cały chrom i karta postaci są „starą kartką” — `chrome.css`, `sheet.css`,
tokeny papieru w `theme.css`, kafle UI z maski karty (`tools/art/chrome-paper.py`), wspólna paleta `--cp-*`; MG odrzuca
wszystko ciemniejsze od papieru („żadnego brudu”). Dzień od 24.09 w tonie tapety logowania,
z własną maską (wyblaknięcia + pognieciona kartka) i przypalonym brzegiem (`assety-chrom.md`). Poza skórą: Sieć, pasek mapy, screamsheet,
logowanie. **Od 25.09 kolejka inicjatywy to czarny pas nad mapą, a „Kończę turę” gracza stoi na
górze lewego panelu** (umowa w `ui`). **Od 25.09 (piętnasta) MG ma w prawym górnym rogu mapy
znacznik „Czeka na MG”** z listą spraw, kaflem i licznikiem w tytule karty, a baner portretu
ma własny kadr albo bierze kadr żetonu (umowy w `ui`). **Safari i iPada nie testujemy ani nie dostosowujemy** (decyzja MG z 25.09). **`styles.css` jest od
18.09 spisem `@import` 19 plików w `styles/`** — czytaj plik obszaru, nie całość (umowa w `ui`).

**Naprawa kreatora (`naprawa_karty_postaci.md`) zamknięta 18.09** (etapy 1, 2a–2c, 3a–3d, odbiór
obu metod). **Od 24.09 rzuty kreatora idą po jednej kości przez kubek** (zlecenie MG z 17.09 —
gracz rzuca Cechę raz, przerzut daje MG), a **nowa postać gracza wymaga zgody MG, przeczytanych
zasad i zatwierdzenia** („Przyjmij do gry” od 24.09 blokuje kartę); **od 25.09 zgoda niesie
warunki** — metodę, Rangę Postaci i pulę umiejętności (zasada domowa, podręcznik: 86). Dalsza praca przy kreatorze wychodzi z `POMYSLY.md`
i `zaleglosci.md`. Co obowiązuje w kodzie — sekcja `postac` w umowach; kontekst —
`archiwum/od-czego-zaczac.md`.

**Model lokalny to od 24.09 Qwen3.8-27B UD-Q3_K_XL** (build 10735 w `C:/AI/llm/llama-prism/`,
~50 tok/s, VRAM 15,5 / 16,3 GB przy 32k — na GPU nic nie dokładamy). Qwythos-9B jest skasowany
z dysku; pomiary obu w `ai-gateway/README.md`. Zaległości „na żywy model” zamknięte 24.09.

**Zaległości (24.10, trzecia sesja): paczka AI dla innych MG (po becie) i niespójne punkty kontrolne E2E** (przebudują się pełnym przebiegiem z gatewayem; tamże rozjazd pozycji w T7b do obserwacji) — reszta zamknięta 24.10 (archiwum). Co ocenia się tylko przy stole (kafel papieru,
sesja zero w kreatorze, pełny ekran, polszczyzna Qwen, Wsparcie 10) — pierwszy wpis `POMYSLY.md`.
**Playwright MCP jest włączony** (MG w Chromium, gracz w Firefoksie, stan sceny z konsoli przez
`await import('/src/socket.ts')` — pułapki w `ogledziny`). Kampania-śmieć „Oględziny 12.09” ma członka `Tester`;
**zaproszenie `tester-dev` jest unieważnione od 17.09** — wchodzi się ważnym zaproszeniem
aktywnej kampanii (`poligon.md`).

**Sceny testowe — pięć.** Aktywna **„StrefaPrzemysłowa”** (kratka 36,2 px, 40 × 30) z **włączonym
trybem turowym** (RUNDA 1: Marcin, Tony — decyzja MG z 12.09, wyłącza tylko jego ręka; „✕” woła
gołego `window.confirm`, pułapka w `ogledziny`). „Korytarza 16e” **nie kasuj** — jedyna scena
z widocznością Dynamiczną. Konta, współrzędne, procedura oględzin: `poligon.md`.

**Pułapki, które wracają przy stole:**

- „Gracz nie może chodzić” — najpierw znaczek „⚠” i przełącznik „Ruch graczy” w górnym pasku MG
  (`Scene.playerMove`: Stop / Eksploracja; nowa scena i **każdy start sesji** stawiają Stop, MG nie
  dotyczy), potem to, że gracz nie przeciąga figury (52), od 54 rusza ją **jednym klikiem**
  (w swojej turze poza zielonym pasem — dwoma), a przez widocznego wroga nie przejdzie; dalej ręczna mgła: od 14.09
  gracz chodzi tylko po odsłoniętym (`refuseWalkIntoFog`, umowa w `mapa`), potem `Token.ownerId`.
- `>=` przy PT jest błędem, nie wariantem (decyzja z 28.08 cofnięta; wyjątek: Test Lojalności,
  s. 154) — przeczytaj `decyzje-i-uproszczenia.md`, **zanim** to ruszysz.
- Kara za rany ma jedno miejsce: `cpredWoundPenaltyRows(cpredSheetWoundCondition(sheet))`; nowe
  zawieszenie kary dopisuje się w `cpredWoundSuspensionSource` (umowa w `kosci`).
- `requireCallableRequest` (`realtime/checks.ts`) to **biała lista** — nowe pole `CpredRollRequest`
  trzeba do niej dopisać, inaczej ginie po cichu między prośbą gracza a rzutem.
- `data/private/cpred/compendium/` bywa starsze niż parser — `python tools/import/parse-manual.py`
  przed szukaniem błędu. `shop-tiers.json` i `weapon-icons.json` (24.09) też są poza gitem i jadą na VPS z kompendium.
- Pozycje z `POMYSLY.md` sprawdź w kodzie, zanim je ruszysz (29.08 cztery były nieaktualne);
  triaż z 28.08 w `decyzje-i-uproszczenia.md` nie wraca jako nowe odkrycia.
- Karty czatu piszą alias figury (`Token.publicName`) wyłącznie przez `tokenTableName` (umowa
  w `czat`); odmowa broni spoza rąk idzie przez `cpredDrawFits` (umowa w `atak`).

**Git:** `main` na GitHubie zrównany z dyskiem 14.09. Push publikuje całą historię — przed każdym
`git log --name-only --format= origin/main..HEAD` nie może pokazać `data/private/`, `uploads/`,
`.env` ani baz.

**Testy na koniec ostatniej sesji:** 12.11 (70a): **3002** `shared`, **1765** serwer, **492** klient; E2E `47-siec` 15/15, T5a od `po-T4` 23/23, T5b nie ruszył bez gatewaya — szczegóły w notatce. Wcześniej 07.11, czwarta (66e): **2987** `shared`, **1761** serwer, klient nie ruszany (`tsc` czysty); E2E tylko tymczasowy spec oględzin 7/7. Wcześniej 06.11, szósta (zaległości): **2976** `shared`, **1757** serwer, **471** klient; E2E `48-poscig` 8/8 (nowy `t65-kreator`), T4b od `po-T4a` 3 × 20/20 — szczegóły w notatce. Wcześniej 24.10, jedenasta (etap 60c): **2728** `shared` (+9 `player-colors.test.ts`), **1649** serwer (+5 `player-color.test.ts`, izolacja z trasą koloru), **440** klient (+4 `player-palette.test.ts`); E2E `@szybkie` 67/68 (T9a „konsola” — znane zerwane gniazdo Firefoksa, powtórka `t9a-konta` **7/7**), oględziny w Firefoksie. Wcześniej 24.10, dziesiąta (etap 60b): **436** klient (+9 `chat-grouping.test.ts`), `shared` i serwer nie ruszane (**2719**, **1644**); E2E `@szybkie` 67/68 (T9a „konsola” — znane zerwane gniazdo Firefoksa, powtórka `t9a-konta` **7/7**), oględziny w Firefoksie. Wcześniej 24.10, siódma (etap 59b/59c): **2680** `shared` (+28 `drugs.test.ts`; `stateffects.test.ts` — godzina 1200 rund), **1644** serwer (+11 `chems.test.ts`; `recovery.test.ts` — druga dawka Stymu tej doby „bez skutku”, `stat-effects.test.ts` — minuta 20 rund, macierz izolacji z `character:coat-weapon` i `character:chems`), **423** klient; E2E nie puszczano, oględziny w Firefoksie. Wcześniej 24.10, trzecia (zaległości): `shared` i klient nie ruszane (**2610**, **421**), **1628** serwer; E2E z łańcucha T3a–T6b, `t8a-`, `t7b-obciazenie` (0,1) i `t46c-` zielone (szczegóły w notatce). Wcześniej 24.10, druga (ukryta Percepcja): **2610** `shared`, **1623** serwer, **421** klient; E2E T5b od `po-T5a` 24/25 (padł `5.10 @llm` — bez żywego gatewaya), oględziny tymczasowym specem. Wcześniej 23.10, trzecia (etap 58d): **2597** `shared`, **1609** serwer, **421** klient; E2E suity nie puszczano, oględziny tymczasowym specem (szczegóły w notatce). Wcześniej 23.10, druga (etap 58c): **2588** `shared`, **1602** serwer, **421** klient; E2E suity nie puszczano, oględziny tymczasowym specem (szczegóły w notatce). Wcześniej 23.10 (etap 58b): **2581** `shared`, **1595** serwer, **421** klient; E2E T5b z `po-T5a` 27/27. Wcześniej 22.10 (piąta — etap 57c): **2574** `shared` (+8 `archive-items.test.ts`), **1583** serwer (+9 `archive-items.test.ts`, macierz izolacji z trasami sklepu, bota i karty gracza), **421** klient (+1); E2E `t57c-karta-gracza` (`@szybkie`) 3/3, z `t57a-` i `t57b-` 9/9. Wcześniej 22.10 (czwarta — etap 57b): **2566** `shared` (+9 `campaign-copies.test.ts`), **1574** serwer (+11 `campaign-copies.test.ts`, macierz izolacji z `DELETE /api/campaigns/:id`), **420** klient; E2E `t57b-cofniecie` (`@szybkie`) 4/4. Wcześniej 22.10 (trzecia — etap 57a): **2557** `shared` (+29 `archive-package.test.ts`), **1563** serwer (+10 `archive-package.test.ts`, `archive.test.ts` i izolacja na trasie REST), **420** klient; E2E `t57a-kopie` 2/2, T6b 4/18 (6.6d — zaległość). Wcześniej 20.10 (druga — kamery): **2525** `shared` (+13), **1538** serwer (+6 `net-cameras.test.ts`), **417** klient; `tsc`, ESLint i Prettier czyste w zmienionych plikach; E2E — tylko tymczasowy spec oględzin w Firefoksie. Wcześniej 19.10 (trzecia — etap 56): **2512** `shared` (+4), **1507** serwer (+12 `foe-sighting.test.ts`, `combat.test.ts` — posiłki z inicjatywą), **416** klient (+3); `tsc`, ESLint, Prettier czyste w zmienionych plikach; E2E — tylko tymczasowy spec oględzin (żadna suita nie dotyka postawy; NPC dołożony w walce ma teraz inicjatywę — łańcuch T4b–T6b niepuszczony). Wcześniej 18.10 (druga — zaległości): **2492** `shared` (nie ruszany), **1481** serwer (+1 `walk-approval.test.ts` — koniec trasy przyciąga się jak lądowanie, rozszerzony `ai-access.test.ts` — #79; oba czerwone bez poprawki), **404** klient (+2 `chat-store.test.ts` — #81); `tsc` w kliencie, serwerze i e2e, ESLint i Prettier czyste w zmienionych plikach; E2E z gatewayem: T6b od `po-T6a` **18/18**, łańcuch T5b → T6a → T6b od `po-T5a` **59/59**, `t9b-` **15/15**, T3a od zera **17/17**, **pełny domyślny przebieg 370/379** (55,3 min; padły tylko wpisy konsoli przy restarcie instancji — 44d obrazek logowania w Firefoksie, dym 53 `NS_ERROR_CONNECTION_REFUSED`, T9a `ERR_CONNECTION_REFUSED`; 6 dalszych kroków dymu 53 nie poszło), powtórka `01-dym` + `t9a-izolacja` **35/35**; `40-odpornosc` **34 zielone** + `t7c-mapa` po poprawce `centreOn` **9/9** (pierwszy przebieg: 1 czerwony, 7 wariantów nie poszło). Punkty `po-T3`…`po-T6` zapisane na nowo **z krokami `@llm`**. Wcześniej 18.10 (zaległości): **2492** `shared` (separator U+00A0 w pięciu testach), **1480** serwer (+1 `bot-combat.test.ts` — przeładowanie innym rodzajem, +1 `tokens.test.ts` — naklejka rany przy postawieniu i przepięciu; oba czerwone bez poprawki), **402** klient (+1 `notices.test.ts`); `tsc` w kliencie i `shared`, ESLint i Prettier czyste w zmienionych plikach; E2E: T6a od `po-T5` **13/13** (1 `@llm` pominięty; 6.1 „Wymienione” i 6.3 kwoty; `po-T6a` zapisany na nowo), T6b od nowego `po-T6a` **3/18 — pada 6.6b** (`MOVE_PACE`, nowa zaległość, reszta nie poszła), `t46a-` + `t46b-` 25 zielonych + 46a.15 (znane migotanie menu Pasera; powtórka `t46a-` **17/17**), `@szybkie` **57/58** (T9a „konsola” — zerwane gniazdo Firefoksa; powtórka `t9a-konta` **7/7**); **T5b, T6b od 6.6b, `t7*` niepuszczone**. Wcześniej 17.10 (etap 55b): **401** klient (bez nowych — sam przepływ UI; `exchange-store.test.ts` bez `lastClosed`); `shared` i serwer nie ruszane; `tsc` w kliencie i e2e, ESLint, Prettier czyste; E2E `@szybkie` 57/58 (T9a „konsola” — znane zerwane gniazdo Firefoksa, powtórka `t9a-konta` **7/7**), `t46a-` + `t46b-` + `t46c-` + `t8c-zdolnosci` zielone (46a.2 padł raz na `chatLine` łapiącym kartę „Handel” — nowe asercje czytają wyłącznie `.notice`, powtórka `t46a-` + `t8c-zdolnosci` **30/30**); **T5a (#31 czyta `.notice[data-notice-topic="net"]`), T6a (6.1, 6.4, 6.5) i T6b (import kopii) przepięte, ale niepuszczone**. Wcześniej 17.10 (etap 55a): **401** klient (+8 `notices.test.ts`); `shared` i serwer nie ruszane; `tsc` w kliencie i e2e, ESLint, Prettier czyste; E2E `@szybkie` 57/58 (T9a „konsola” — zerwane gniazdo Firefoksa MG, znana pułapka; powtórka `t9a-konta` **7/7**), `t45-` + `t8c-mapa` + `t8c-narracja` **19/19** (2 `@llm` pominięte), T4a z `po-T3` zielone, T4b + T5a z `po-T4a` **43/43** (po poprawce wyścigu w `nextTurn` — martwy Zbir oddaje turę, zanim fikstura doczyta bazę; `po-T4`, `po-T5a` zapisane na nowo); **T5b, T6a, T6b, `t46*`, `t7*` niepuszczone**. Wcześniej 17.10 (oddawanie tury): **2478** `shared` (+1 `statuses.test.ts`), **1477** serwer (+2 `turn-effects.test.ts`, +1 `damage.test.ts`; `grapple.test.ts` — nieprzytomny bandzior nie dostaje już tury, przed chwytem MG przywraca mu PW); `tsc` w czterech pakietach, ESLint, Prettier czyste; E2E T4b z `po-T4a` **20/20** (4.7: Zbir ginie w Teście i oddaje turę sam; `po-T4` zapisany na nowo); reszty łańcucha nie puszczano. Wcześniej 17.10 (etap 54): **2477** `shared` (+3 Bieg z marszu w `turn.test.ts`), **1474** serwer (+1 `walk-approval.test.ts`; `turn-effects.test.ts` przestał migotać), **392** klient (+8 `walk-click.test.ts`); `tsc` w czterech pakietach, ESLint, Prettier czyste; E2E `00-baseline` + `01-dym` + `t45-` **33/33** (1 `@llm` pominięty; t45 z nowym testem jednego kliku), `t8a-macierz` **16/16** (marsz w walce w obu układach silników), T4a z `po-T3` zielone, T4b z `po-T4a` **20/20** (po poprawce kamery w `clickWorld` i 4.7 przepiętym na Test Przeżywalności od serwera — **4.7 był czerwony od `86b54be`**; `po-T4` zapisany na nowo), `t7c-marsz-pod-figura` + `t7a-walka-siec` + `t8c-` + `t46b-` **52/52** (2 `@llm` pominięte); **T3b, T5a, T5b (wymaga gatewaya), T6a, T6b, `t7b-`, `t7c-mapa`, `t46a-`, `t46c-` niepuszczone** — wołają `walkOnMap` w trybie `auto`. Wcześniej 17.10 (etap 53): **2471** `shared`, **1469** serwer (+10 `admin.test.ts`, +2 `ai-access`), **384** klient (+2 `admin-format.test.ts`); `tsc` w czterech pakietach, ESLint, Prettier czyste; E2E `00-baseline` + `01-dym` + `t2d-` zielone (1 `@llm` pominięty), `t53-` + `t9a-` + `t9b-` **42/42**; **`t6b-` i `t7b-` niepuszczone** (przepięte na administratora: 6.9a i kopia przez `adminApi()`); domyślny przebieg ma teraz **+6** testów (`t53-admin`). Wcześniej 15.10 (etap 52): **2470** `shared` (+19 `walk-route.test.ts`), **1457** serwer (+11 `walk-approval.test.ts`, `sessions.test.ts` — Stop na start; `paceTesting.off` w 11 plikach), **366** klient; `tsc` w czterech pakietach, ESLint, Prettier czyste; E2E: `00-baseline` + `01-dym` + `t45-` zielone (t45 8/8 z nowym testem UI), łańcuch od `po-T3a` T3b–T5a **56 + 23** zielone (`po-T3`…`po-T5a` odbudowane **bez `@llm`**, gateway wyłączony), T6a + T6b od starego `po-T5` **28/28** (4 `@llm` pominięte), `t46a- t46b- t46c- t8a- t8c- t9a- t9b- sesje` **152/152**, `t7c-marsz-pod-figura` + `t7a-handel-kreator` 5/5; **T5b, `t7a-walka-siec`, `t7b-`, `t7c-mapa` niepuszczone** (zaległość). Wcześniej 15.10 (gotowość stołu): **366** klient, **1446** serwer; E2E `sesje` 4/4, `t9a-izolacja` 14/14, `t9b-` 15/15 (szczegóły w notatce). Wcześniej 14.10 (komunikaty walki, kubek obrażeń): **2451** `shared`, **1442** serwer, **355** klient (+6 `attack-damage-call.test.ts`; `theme.test.ts` już zielony); `tsc` i ESLint czyste; E2E `t8a-macierz` **16/16** (oba układy), T4a + T4b **33/33** z `po-T3` (`po-T4a`, `po-T4` odbudowane 14.10); **T5b niepuszczony do końca — start wymaga AI Gateway** (przepięty #38 niesprawdzony). Wcześniej 11.10 (50c): **1442** serwer (+3 w `tokens.test.ts`: cel dla widzących obie figury i w `state:sync`, ukryta figura nie wycieka i odmowy, zejście z końcem walki; skasowanie figury zdejmuje cel; macierz izolacji z `token:target`), **347/348** klient (+6 `target-store.test.ts`; dalej tylko znany `theme.test.ts`); `shared` bez nowych testów (same typy); `tsc` w czterech pakietach, ESLint i Prettier czyste w zmienionych plikach; E2E `00-baseline` + `t8a-macierz` **21/21** (oba układy silników); łańcucha i pełnego przebiegu nie puszczano (bez celu nic się nie zmienia poza rozmiarem narożników celownika). Wcześniej 10/11.10 (50b): **341/342** klient (+12: `combat-steer.test.ts` 8, `map-click.test.ts` 4; dalej tylko znany `theme.test.ts`); serwer i `shared` nie ruszane; `tsc` w kliencie i e2e, ESLint i Prettier czyste w zmienionych plikach; E2E: 10/11.10 łańcuch T4a → T5b przeszedł (punkty `po-T4a`…`po-T5` zapisane 11.10, 00:13–00:29; czy z gatewayem — nie zapisano), a T6a 6.2 padł dwa razy — **nie przez 50b**: od `bcc3716` (10.10) gracz nie widzi na półce Kompendium rzeczy ponad poziom sklepu, a krok szukał wyszarzonego „Kup” przy Roninie; krok sprawdza teraz brak wiersza i odmowę gniazda. Po poprawce 11.10 bez gatewaya: T6a od `po-T5` **13/13** (1 `@llm` pominięty), T6b od nowego `po-T6a` **15/15** (3 `@llm` pominięte) — **`po-T6a` i `po-T6` odbudowane 11.10 bez kroków `@llm`**; specyfikacje z `po-T6` (`t46*`, `t8c-`) i pełnego przebiegu nie puszczano. Wcześniej 10.10 (50a): **1439** serwer (+2 w `combat.test.ts`: starcie z „Do starcia” z drużyną, inicjatywa NPC-ów przy starcie rundy 1), **329/330** klient (dalej tylko znany `theme.test.ts`); `shared` nie ruszany; `tsc` w kliencie, serwerze i e2e, ESLint i Prettier czyste w zmienionych plikach; E2E `t8a-macierz` **16/16** (oba układy silników, nowy `beginFight`); T4a, T5b, T6b i T7b przepięte na `beginFight`/„Załóż starcie”, ale nie puszczane. Wcześniej 10.10 (49b): **2451** `shared` (+6: `creation.test.ts` 4 — pakiety i losowanie, `npc.test.ts` 2 — tarcza i Ranga), **1437** serwer (+2 `npc-create.test.ts`; macierz izolacji z `creation:random-npc`), **329/330** klient (dalej tylko znany `theme.test.ts`); `tsc` w trzech pakietach, ESLint i Prettier czyste w zmienionych plikach; E2E nie puszczane (49b nie rusza ścieżek suity). Wcześniej 10.10 (49a): **2445** `shared` (+5 `npc.test.ts`), **1435** serwer (+4 nowy `npc-create.test.ts`; `creation.test.ts` — rzut Ścieżki Życia MG jest `gmroll` i nie dochodzi do gracza), **329/330** klient (pada tylko znany `theme.test.ts` — `--top-bar-control`, sprzed sesji); `tsc` w trzech pakietach i e2e, ESLint i Prettier czyste w zmienionych plikach; E2E: `t46c-amunicja` **10/10** (46c.8 otwiera kreator kontem MG — fikstura `openCreator` idzie przez „Nowa postać” → „Postać gracza”); łańcucha i pełnego przebiegu nie puszczano. Wcześniej 10.10 (siódma — zaległości): **2431** `shared` (+4: `combat.test.ts` 3, `merchant.test.ts` 1), **1430** serwer (+12: nowy `gm-care.test.ts` 11, `bot-combat.test.ts` +1), **330** klient; ESLint, Prettier i `tsc` czyste w zmienionych plikach; E2E: nowy `t8c-leczenie` 3/3, `t46a-` + `t46b-` + `t46c-` + `00-baseline` **41/41** z gatewayem (46c.9 na żywym modelu), po poprawce Bijatyki `t46a-` 17/17; domyślny przebieg ma teraz **+3** testy (`t8c-leczenie`), pełnego nie puszczano. Wcześniej 10.10 (48c): **2423** `shared` (+13 `itemlocks.test.ts`), **1417** serwer (+4: dodatek bez Wyposażenia i z niego, „Znaleziony” z Wyposażenia w montażu i w prośbie do Medyka; przygotowanie stanu łatą MG zamiast gracza w 5 plikach), **331** klient; ESLint, Prettier i `tsc` czyste; E2E z gatewayem: T3a **17/17** (nowy krok 3.8 — 48c), łańcuch od nowego `po-T3a`: T3b–T6a **112/112** + T6b **18/18** (pierwszy przebieg padł w T6b 6.6a — asercja czytała czat jednym odczytem przed wierszem „Efekty wygasły”; poprawiona na `expect.poll`, punkty `po-T3a`…`po-T6` odbudowane 10.10), `t46a-` + `t46b-` + `t46c-` **36/36**. Wcześniej 10.10 (48b): **2410** `shared` (+17: `cyberdeck.test.ts`, kreator z dekiem), **1413** serwer (+1 `character:deck` w `netrunning.test.ts`, kreator Netrunnera i macierz izolacji poprawione), **331** klient; ESLint (pakiety), Prettier i `tsc` czyste; E2E z gatewayem: T3a **16/16**, łańcuch T3b–T6b od nowego `po-T3a` **130/130** (punkty `po-T3a`…`po-T6` odbudowane 10.10), `t46a-` + `t46b-` + `t46c-` + `00-baseline` 40/41 (46a.15 — menu figury Pasera nie otworzyło się prawym klikiem, migotanie; powtórka `t46a-` 17/17, pułapka w `testy`). Wcześniej 10.10 (48a): **2393** `shared` (+5: przypomnienie o zakupach, Zakwaterowanie Korpo), **1412** serwer (+2: brak zakupów gracza, `HOUSING_LOCKED`; helper `allocateRemaining` zaznacza „Ruszam bez zakupów”), **331** klient; ESLint, Prettier i `tsc` czyste; E2E `@szybkie` 52/53 (T9a „konsola” — zerwane gniazdo Firefoksa, znana pułapka z 47a; powtórka `t9a-konta` 7/7); łańcucha i pełnego przebiegu nie puszczano (T3a kupuje w kreatorze, więc nowy brak go nie dotyczy). Wcześniej 10.10 (47b): **2388** `shared` (+11 `barehands.test.ts`), **1410** serwer (+1 gołe ręce w `inventory.test.ts`, asercje list broni w 6 plikach), **331** klient; ESLint, Prettier i `tsc` czyste w czterech pakietach (poza starymi ostrzeżeniami Prettiera w `e2e/fixtures/brama.ts` i `wydajnosc.ts`); łańcuch T3a–T6b zielony kawałkami z gatewayem (T3a 16/16, T3b–T4a, T4b–T5b, T6a + T6b 32/32), `t46a` + `t46b` + `t46c` 35/35 i `t46c` 10/10 po poprawce, `t7a-handel-kreator` 3/3; **pełny domyślny przebieg z gatewayem dwa razy** (369 testów): 365 + #72 + szew zasłony (migotanie), po poprawce #72 **366/369** (52,3 min; 6.9c — przerwany obrazek w Firefoksie, dwa testy za nim nie poszły), potem `t6b-` 18/18 i `00-baseline` + `t8c-` 37/37. Wcześniej 10.10 (47a): **2377** `shared` (+10: `pricing.test.ts`, wyposażenie Roli, zasady domowe asystenta), **1409** serwer (+3 wyposażenie Roli; kwoty w 8 plikach pod cennik domowy), **331** klient; ESLint i `tsc` czyste w czterech pakietach; E2E `@szybkie` 51/52 (T9a „konsola” — zerwane gniazdo Firefoksa, powtórka 7/7); **łańcuch T3a–T6b i specyfikacje z jego stanów czerwone do 47b**; domyślny przebieg bez nowych testów (**367**). Wcześniej 09.10 (46b2): **2367** `shared`, **1406** serwer, **331** klient (bez nowych testów jednostkowych — zmiany w kliencie i E2E); E2E `t46b-` **9/9 trzy razy z rzędu** (nowy `specs/46-wymiana/t46b-pojemniki`), `t46b-` + `t46a-` + `00-baseline` + `01-dym` + `t2c-` (nowy kanarek skrzyni) **50/50**; ESLint i `tsc` czyste w czterech pakietach; domyślny przebieg ma teraz **367** testów (+9 `t46b`), pełnego nie puszczano. Wcześniej 09.10 (46b1): **2367** `shared` (+18 `container.test.ts`), **1406** serwer (+11 `containers.test.ts`, macierz izolacji z pięcioma nowymi zdarzeniami), **331** klient; E2E `00-baseline` + `01-dym` **20/20**, `t46a-` **17/17**; ESLint, Prettier i `tsc` czyste; domyślny przebieg bez zmian (**358**). Wcześniej 09.10 (46c2): **pełny domyślny przebieg od zera z gatewayem
354/358** (49,5 min; padły 46c.9 ze zbyt ostrą asercją — poprawiona — i znane migotanie T8c #72,
dwa `@llm` T8c po nim nie poszły), potem od nowego `po-T6`: `t46c-` + `t8c-narracja` **16/16**
i `t46c-` **10/10 trzy razy z rzędu** (z 46c.9 na żywym modelu); wcześniej łańcuch kawałkami
(T3a 15/15, T3b–T4a, T4b–T5a, T5b 27/27); kodu aplikacji nie ruszano, więc jednostkowych nie
puszczano; domyślny przebieg ma teraz **358** testów (+#82 w T4b, +46c.9). Wcześniej 09.10 (46c1): **2349** `shared`, **1395** serwer, **331** klient; E2E `t46c-` **9/9 trzy razy z rzędu** (nowy `specs/46-wymiana/t46c-amunicja`), `00-baseline` + `01-dym` + `t46a-` 36 zielonych (1 pominięty bez gatewaya); **łańcucha T4a–T5b i pełnego przebiegu nie puszczano — do 46c2 są czerwone z założenia**; domyślny przebieg ma teraz **356** testów (+9 `t46c`). Wcześniej 08.10 (46a2): **2318** `shared`, **1386** serwer, **331** klient; E2E `t46a-` **17/17 trzy razy z rzędu** (plus kolejne zielone po poprawkach z oględzin), T4b od `po-T4a` 19/19 (zapisał na nowo `po-T4` — stan równoważny), T6a od `po-T5` 12/12 (1 `@llm` pominięty, bez bramki), `t7a-handel-kreator` 3/3, `00-baseline` + `01-dym` + `35-bezpieczenstwo` 89 zielonych + T9b krok 4 (szept między grupami — migotanie, powtórka T9b 15/15); pełnego przebiegu nie puszczano — domyślny przebieg ma teraz **347** testów (+17 `t46a`). Wcześniej 08.10 (46a1): **2317** `shared`, **1385** serwer, **321** klient; E2E `00-baseline` + `01-dym` 19/19 (jeden pominięty bez gatewaya), T2b + T9a **38/38** (12,5 min, macierz ról, śmieci i izolacja z nowymi zdarzeniami); domyślny przebieg ma tyle testów co po 45 (46a1 nie dodała E2E). Wcześniej 08.10 (etap 45): **2276** `shared`, **1369** serwer, **321** klient; E2E `00-baseline` + `01-dym` + `45-druzyna` 27/27 (jeden pominięty bez gatewaya), potem `45-druzyna` 8/8 drugi raz; pełnego przebiegu nie puszczano — domyślny przebieg ma teraz **330** testów (T3b, T5a i T9a ruszone tylko w miejscu blokady mapy, nieprzebiegnięte). Wcześniej 04.10 (jedenasta — T9b): E2E `t9b-` **15/15 dwa razy** (~5,5 min, atrapa gatewaya; przebieg pomiędzy padł tylko na filtrze konsoli — 500 pośrednika przy restarcie, poprawione); kodu aplikacji nie ruszano, więc jednostkowych i pełnego przebiegu nie puszczano — domyślny przebieg ma teraz **322** testy. Wcześniej 04.10 (dziesiąta — 44d): **2267** `shared`, **1358** serwer, **321** klient; **pełny domyślny przebieg E2E 307/307** z gatewayem (42,5 min, nowy `01-dym/t44d-ai-wlasciciela` 4). Wcześniej 04.10 (dziewiąta — 44c): **2267** `shared`, **1347** serwer, **321** klient; pełny przebieg E2E **303 testy** (300 zielonych + migotanie T8c #72, powtórka zielona). Wcześniej 04.10 (ósma sesja — T9a): **pełny domyślny przebieg E2E 299/299** z gatewayem w 41,5 min (nowe `t9a-konta` 7 i `t9a-izolacja` 14), kodu aplikacji nie ruszano. Wcześniej **2264** w `shared`, **1337** na serwerze, **319** u klienta (04.10, siódma sesja — 44b; E2E `00-baseline` + `01-dym` + `35-bezpieczenstwo` 59/59, `t3a-` 15/15; wcześniej 03.10, szósta sesja — 44a; E2E: `00-baseline` + `01-dym` + `35-bezpieczenstwo` z nowym `t2d-konta-mg`, domyślny przebieg ma teraz **278** testów); **63** w gatewayu (03.10, czwarta sesja: `00-baseline` + `t8c-` 36/36 z gatewayem po poprawkach #66–#78; domyślny przebieg ma teraz **272** testy — pełnego od zera z T8c jeszcze nie puszczano; trzecia — T8c — `t8c-` 31/31; E2E drugiej sesji: **pełny domyślny przebieg 240/240 w 36,4 min** z gatewayem, wcześniej T5b 27/27 i T6a + T6b 31/31; dalej stan starszy:)
**61** w gatewayu (01.10, `--cache-ram`), **240** E2E w domyślnym przebiegu (196 + 44 T8a z 03.10: `t8a-` 44/44 po poprawce #53; wcześniej 42/42 dwa razy, `@szybkie` 30/30) + **42** odporności T7a–T7c poza nim (02/03.10 po poprawkach #50–#52: `t7c-` 16/16 w 53,7 min z progami wycieku, `00-baseline` 5/5; 02.10 T7c: `t7c-mapa` 9/9, `t7c-pamiec` 4/4 w 43,7 min, `t7c-marsz-pod-figura` 2/2 z jednym `test.fail` #52, `00-baseline` 5/5; wcześniej 26 bez `test.fail`; po poprawkach #48/#49 `40-odpornosc` 26/26 w pełnej skali, 24,1 min) (02.10 T7b — `t7b-obciazenie` 3/3 w pełnej skali, `t7b-czat-baza` 5/5; 02.10 — `40-odpornosc` 17/17 dwa razy, T4a → T4b od `po-T3` 34/34; 01.10 T6c — pełny przebieg od zera 196/196 dwa razy z rzędu, 31,5 i 31,6 min; 01.10 — T2 od `po-T3` 41/41, T6b od `po-T6a` 18/18; 30.09 — T6b od `po-T6a` trzy razy, T6a → T6b od `po-T5` 30/30, T6a od `po-T5` 13/13 cztery razy, T2 od `po-T3` 41/41; 29.09 — T4a → T5b od `po-T3` 84/84; 27.09 system zabił procesy w tle z braku pamięci — przyczyną był bufor promptów llama-server) — sumy w starszych notatkach są zaniżone, nie poprawiaj ich w dół. ESLint, Prettier
i `tsc --noEmit` czyste w trzech pakietach. **Nie puszczaj `pnpm format` na `POSTEP.md`,
`POMYSLY.md` ani `00-przeglad.md`** — Prettier przelałby kilkaset wierszy szumu do commita.

## Etap 71 po 71h1 (wyprowadzone 18.11.2026, sesja 71h2)

**Weryfikacja Ról (etap 71, zlecenie MG z 14.11) — 71a–71h1 zrobione (14–18.11); następny
71h2: naprawa błędu #88 i zamknięcie etapu.** #88 (B2, z drugiego rozegrania 18.11): gracz-Medyk
nie uruchomi Chirurgii ani Leczenia na Ranie Krytycznej postaci innego gracza — podgląd figury
z kartą nie pokazuje ran, a `TreatInjury` na karcie pacjenta podsuwa leczących tylko
właściciela karty i MG; serwer (`resolveTreatInjuryRequest`) już to przyjmuje. Plan 71h2
w `etap-71-weryfikacja-rol.md` (decyzja MG 18.11). Stan Ról: `role-macierz.md` (138 ✅, 34 🟡,
19 📜, 2 ❌ poza etapem, 1 ⚠️ = MED-05 / #88; tabele „Rozegrania 71b” i „71h”), co zostało prozą
— `decyzje-i-uproszczenia.md` („Role po weryfikacji”). Testy pojedynczych Zdolności:
`52-role/t71-<rola>` (start z `role-start`), `t8c-zdolnosci` — tylko wieloklasowość. **71c0–71h1
czekają na wdrożenie, bez migracji** (pełny opis doróbek: `archiwum/od-czego-zaczac.md`,
„Etap 71 do 71g2”). Parafraza zdań podręcznika poza `roleability.ts` (~535 ciągów) — **osobny
etap 73** (decyzja MG 18.11, `zaleglosci.md`). Etap 71 nie dotyka sceny pościgu (styk z 72
w pliku etapu); Nocny Targ — osobny etap (`POMYSLY.md`).

## Etap 71 do 71g2 (wyprowadzone 18.11.2026, sesja 71h1)

**Weryfikacja Ról (etap 71, zlecenie MG z 14.11) — 71a–71d1 zrobione (15.11), 71d2, 71e i 71f
(16.11), 71g1 (17.11), 71g2 (18.11); następny 71h (zamknięcie: pełna suita, drugie
rozegranie dziewięciu scenek, sekcja „Role po weryfikacji”).** Macierz `role-macierz.md` (194 reguły z dowodami, rozegrania 71b, „Lista
bramki”) i plan w `etap-71-weryfikacja-rol.md` („Decyzje bramki”, tabela 71c0–71g2). **71c0 czeka
na wdrożenie (bez migracji):** Zdolności z karty płacą Akcję figurą, którą znajduje serwer
(`characterFigure`), Wykrycie słabości po mnożniku serii, **Prowizorka to Test przez kubek** (PT
z pasma ceny wpisu, moduł `repair.ts`), zużyta łata czeka na pełną naprawę, kafel Zmysłu Walki
czynny w rundzie 0. **71c1 też czeka na wdrożenie (bez migracji):** Tabor Rodziny jako stan na
aucie — „Biorę to auto” (wymiana przyjeżdża o 6:00), „Oddaj Rodzinie do naprawy” (wrak, 500 ed,
tydzień), Głowa Rodziny na Moto 10 („Do Taboru Rodziny”, „Rodzina montuje” za 10 000 ed), broń od
Rodziny przy pierwszym Stanowisku, Tabor tylko z tabeli s. 162 (moduły `fleet.ts`). **71c2 też
czeka na wdrożenie (bez migracji):** „Napraw” przy pancerzu i „Napraw (Test)” przy aucie dla
każdej postaci, roboty drużyny i „Zamontuj” ulepszenie z progu Moto 1 w panelu Twórcy — Testy
przez kubek; czas pracy to przycisk zegara MG na karcie rzutu (`roll:clock`), nie automat
(moduły `repair.ts`, `vehiclework.ts`, `realtime/repair-work.ts`). **71d1 też czeka na wdrożenie
(bez migracji):** Prowizorka puszcza sama z zegarem, skutki Ulepszania (czwarte gniazdo, dek,
jakość Doskonała, UC wszczepu −1k6) czyta `itemupgrade.ts`, a stempel wpisuje dziś MG menu
„Ulepszenie…” przy przedmiocie — **71d2 dokłada do tego Test Technika** (`cpredApplyItemUpgrade`);
Łatanie, Leczenie i partia farmaceutyków proponują MG zegar. **71d2 też czeka na wdrożenie (bez
migracji):** Ulepszanie rzeczy drużyny i Wytwarzanie z Kompendium to Testy przez kubek w robotach
drużyny panelu Twórcy (rodzaje `itemUpgrade`, `fabricate`; surowce w ed przy sukcesie, czas dla
zegara MG, moduł `fabrication.ts`), a kriopompa jest wierszem Wyposażenia z ładunkami — „Odbierz
kriopompę”, „Zamroź” (stan `cryo` na karcie pacjenta: tydzień bez rzutów przeciw śmierci),
„Rozmroź”, płyn (moduły `cryo.ts`, `realtime/cryo.ts`). **71e też czeka na wdrożenie (bez migracji):** druga strona targu przy ladzie to karta
handlarza, poza sklepem sumę podaje MG („Daj graczowi” w panelu Znajomości, jeden rzut ją
zużywa); handlarz-Fixer urywa przy skupie, dopóki sprzedający nie wygra rzutu („Targuj się”
w stopce okna „Wymiana”); targ procentowy działa też przy sprzedaży, szósta sztuka gratis,
„pół teraz, pół za miesiąc” to rata na karcie z terminem (po terminie targ zamknięty, wiersz
dla MG); zamknięcie sesji ścina Lojalność, proponuje MG −1 i przypomina o odejściu, następca
kosztuje 200 ed, pracownik staje obok Korpo (moduły `haggling.ts`, `teamloyalty.ts`,
`realtime/debts.ts`). **71f też czeka na wdrożenie (bez migracji):** fani Rockera są grupami na
karcie — udany Test „nowi fani” dopisuje grupę, prośba pada do grupy, odmowa zamyka ją na 7 dób
zegara świata, MG wpisuje fanów bez rzutu i zdejmuje blokadę; nowych fanów nie robi się w walce;
Media ma temat publikacji i rejestr na karcie, MG licznik Pogłosek w tygodniu („Pogłoski 1/2”)
z przypomnieniem po tygodniu bez dwóch rzutów, a „Szukaj pogłosek” wystawia Test z PT z tabeli;
funkcjonariusze wyższych kategorii Wsparcia mają drugą broń, a MG widzi licznik wezwań (moduły
`rolefans.ts`, `rolerumours.ts`, `backuplog.ts`, `realtime/role-records.ts`). **71g1 też czeka na wdrożenie (bez migracji):** Krawędziarz dostaje
pakiet Roli z kreatora (`edgerunnerKits` w prywatnym `creation.json`, wybory „lub” w kroku
„Wyposażenie”; strój do notatek, chrom wszczepia MG — cztery komórki zrzutu ❓ do sprawdzenia
przez MG w druku, `decyzje-i-uproszczenia.md`), listy Rockera i Medyka wg oryginału, powrót do
Roli z karty za 60 PD i „Zrób główną” przy Roli poprzedniej (u MG bez PD), Medyk wybiera środek
za punkt Farmaceutyków (`pharmaPicks`), awans Znajomości na 3 / 5 / 7 przypomina o języku,
Ulicznik Fixera z pistoletem i bronią białą. **71g2 też czeka na wdrożenie (bez migracji, bez
zmian mechaniki):** każde zdanie o regule w `roleability.ts` (dymki, drabiny, tabele, komentarze)
jest parafrazą ze stroną, a pilnuje tego `server/src/licensing.test.ts` (ciągi ≥ 6 słów
z prywatnym podręcznikiem, poza listami nazw); reszta kodu (~535 ciągów) czeka w
`zaleglosci.md` — do decyzji MG, czy w 71h, czy osobno. Specyfikacje startują z punktu `role-start` (fikstura `fixtures/role.ts`). **Etap 71 nie dotyka sceny pościgu** (styk z 72
w pliku etapu); Nocny Targ — osobny etap (`POMYSLY.md`).

## Etap 65 do 65d2 (wyprowadzone 31.10.2026)

**Etap 65 „Scena pościgu i walka pojazdów” (zlecenie MG z 30.10) w toku — 65a i 65b zrobione
30.10, 65c, 65d1 i 65d2 31.10, został 65e (przeszkody i ruch uliczny, kolczatka).** Od 65d2
kierowca ma w menu auta Manewry z PT (w walce za Akcję, porażka to utrata kontroli), a MG
„Wezwij do Manewru” — kierowca-gracz dostaje pasek z „Wykonaj Manewr” (bez kosztu). W walce droga
auta przez inne auto albo pieszego pyta „Zderzenie: Taranuj / Zatrzymaj się przed”; taranowanie
to jawne 6k6 dla obu stron (przez OB), Rana „Odgięciowy uraz…” dla jadących, Pług przodem chroni
taranującego, pod Nitro +2k6, pieszy uskakuje Testem PT 13. Dryf staje przy zderzaku. Broń
pokładowa (karabin, miotacz, rakiety, broń biała) stoi na pasku kierowcy jako wiersz składany
z ulepszenia, magazynek w aucie, przeładowanie tylko na postoju. Rozstrzygnięcia 65d2 w pliku
etapu, zasady domowe w `decyzje-i-uproszczenia.md`, umowy na górze `mapa` i `atak`. Od 65d1 auto jest celem
ataku: klik w kadłub z bronią w ręku ładuje kubek, a okno Celowania daje „Słaby punkt” (−8,
po OB ×2). Kadłub bierze obrażenia minus OB kadłuba, PUK 0 to wrak (stoi, dryfuje w tył,
`VEHICLE_WRECKED`). Szyby kuloodporne to osłona pasażera na burcie zwróconej do strzelca
(karta „Cel za szybą”). Cios bronią białą w jadące auto ma PT 13, w stojące trafia zawsze. Na
motocyklu z Ulepszonym zespoleniem unika kierowca (`evasionBy`). Panel auta pokazuje PUK, OB,
szyby i ulepszenia, a MG wpisuje PUK. Rozstrzygnięcia 65d1 w pliku etapu, zasady domowe
w `decyzje-i-uproszczenia.md`, umowa na górze `atak`. Od 65c kierowca sam ciągnie swoje auto: poza walką bez
budżetu, w walce z budżetu tury kierowcy (`Ruch / 4` kratek za Akcję Ruchu, bez Biegu, Nitro za
Akcję drugi raz), po serwerowym Teście zwykłej jazdy, gdy REF + Prowadzenie ≤ 9. Od rundy 2 auta
dryfują o `(Ruch − tempo) / 4`, a auto całe za krawędzią odpada (figury z kolejki, MG ma
„Przywróć”); kamera gracza jedzie za autem, menu auta ma stan, silnik i Nitro. Rozstrzygnięcia 65c
w pliku etapu, zasada domowa w `decyzje-i-uproszczenia.md`, umowy na górze `mapa` i `tura`. Od 65b scena ma
rodzaj „Pościg” (wybór przy „Utwórz”, zakładka „Pościg” w Edycji sceny: kierunek, tempo, pas
jezdni, „Droga jedzie”): tło przewija się w kółko bez szwu (`ChaseLayer`), auta to `SceneVehicle`
(MG daje je „Na drogę” albo przeciąga kartę pojazdu na mapę i przesuwa po pasie), a figury siedzą
w fotelach z prawdziwymi `x`, `y` — gracz klika wolny fotel, kierownica dla właściciela auta albo
za zgodą z menu auta, MG przesadza upuszczeniem. Grafiki aut: CC0 Unlucky Studio, motocykl bez
grafiki (zaległość). Rozstrzygnięcia 65b w pliku etapu, umowy na górze `mapa` i `kopie`.
Pojazd to wiersz `Vehicle` (bryła w rdzeniu,
liczby CP RED w `system`): MG daje go z katalogu w sekcji „Pojazdy” karty (Ekwipunek) albo
w zakładce MG „Pojazdy” i zmienia wszystko w „Edytuj…”, gracz nadaje nazwę. Katalog 14 pojazdów
z s. 190–191 to kategoria kompendium (`parse-vehicles.py` → `data/private`; **na VPS trzeba
dograć `vehicles.json`**). Wiersz „Pojazd” Taboru Nomady staje się prawdziwym pojazdem,
„Ulepszenie” ląduje w nim wg reguł s. 163–165; stare wiersze dostają pojazd przy starcie serwera.
Decyzje MG 1–12, podział i rozstrzygnięcia 65a w `etap-65-poscig.md`, umowy na górze `postac`
i `kopie`.

## Etap 59a (wyprowadzone 24.10.2026)

**Chrom i sprzęt zmieniają liczby karty (etap 59a, 24.10) — dalej 59b/59c po odpowiedziach MG,
etap 28, potem T10.** Przeszczep splotu daje BC +2 (do 10), ramownica wszczepiana BC 12/14 — z PW,
Progiem Ran i Przeżywalnością; egzoszkielet z „Podłącz” w „Ekwipunku” daje BC 12/14 tylko do
rzutów. Do tego stałe +2 do Umiejętności z chromu i sprzętu (największa premia, nie suma),
Kerenzikov +2 Inicjatywy, Celownik optyczny i Teleskop w ataku, Czip Umiejętności (poziom 3,
Umiejętność wybierana raz). Wszystko to wiersze `CPRED_CHROME_MODS` (`chromestats.ts`); poziom
Umiejętności w regułach czyta się `cpredSkillLevel`. Umowy na górze `postac` i `ekwipunek`,
rozstrzygnięcia w `decyzje-i-uproszczenia.md` („Chrom zmieniający liczby”), reszta chromu
w `POMYSLY.md`.

## Etap 57a i 57b (wyprowadzone 22.10.2026)

**Etap 57b „Automatyczne kopie i cofnięcie” zamknięty 22.10 — dalej 57c.** Serwer sam odkłada
kopię każdej kampanii przy starcie i końcu sesji oraz co godzinę w jej trakcie
(`<BACKUP_DIR>/campaigns/<id>/copy-…`, grafiki dowiązane, zostaje 10 ostatnich sesji). W zakładce
„Kopie” MG pobiera kopię albo **cofa kampanię** (bez sesji, z nazwą): te same id, gracze, czat
i zaproszenia zostają, a bieżący stan wyjeżdża do kampanii „(przed cofnięciem DD.MM)”, którą MG
usuwa „Usuń…” w Panelu MG. **Do wdrożenia:** `docker-compose.yml` montuje teraz cały `vtt-data`
raz (na VPS kopie bazy były pełnymi kopiami plików) — po `./deploy.sh` sprawdzić `"linked": true`
(lista na końcu `docs/DEPLOY.md`). Umowy na górze `kopie`, rozstrzygnięcia w pliku etapu (57b).

**Etap 57a „Paczka ZIP i wczytanie kampanii jako nowej” zamknięty 22.10.** „Kopie” MG: „Pobierz kartę / scenę / kampanię”
dają paczkę ZIP z grafikami (`manifest.json` ze skrótami, `data.json`, `files/`), a jedno
„Wczytaj z pliku…” idzie trasą `POST /api/archive/import` (także stare JSON-y z etapu 33). Kampania
z pliku wchodzi zawsze jako **nowa** (nieotwarta, komunikat z „Otwórz kampanię”), karta gracza
spoza kampanii — jako „czeka na gracza: <imię>” (pasek pod belką karty MG albo karta wybrana przy
„Nowy gracz”). Umowy na górze `kopie`, rozstrzygnięcia bez pytań — w pliku etapu (sekcja 57a).

## Etap 47a (wyprowadzone 10.10.2026)

**Etap 47a „Cennik domowy” zamknięty 10.10 — następny jest 47b (łańcuch E2E pod nowe ceny), potem
refaktoryzacja całości pod osłoną suity i T10.** Ed to mniej więcej euro: katalog z plików mnoży się
**przy wczytaniu** (`systems/cpred/pricing.ts`) — broń, pancerz, chrom, sprzęt Netrunnera i droższy
sprzęt ×10, amunicja i drobny sprzęt ogólny (10–50 ed) ×3, Komputer ×10; montaż znalezionego chromu
×10, terapia ×2, Farmaceutyki ×3, ulepszenie Moto ×10; czynsz, Poziom życia, wypłaty i gotówka
startowa bez zmian. **Pasma i poziomy sklepu się nie ruszają.** Kompletny Pakiet dostaje **gratis
wyposażenie Roli** (`roleKits` w `creation.json`, Solo wybiera broń, chrom wszczepia MG „Dodaj za
darmo”). Asystent zasad przelicza ceny z podręcznika. **Łańcuch E2E i specyfikacje z jego stanów
(`t46a`, `t46b`, `t46c`, `t7a`, `t6a`) mają jeszcze stare kwoty — to 47b.** Cennik z pozycjami:
`data/private/cpred/cennik-x10.md`; decyzje w `etap-47-cennik.md`, umowy w `postac`, `ekwipunek`, `dane`.

## Etap 45 (wyprowadzone 10.10.2026)

**Etap 45 „Ruch i widzenie drużyny” zamknięty 08.10 (zlecenie MG spoza planu, przed refaktoryzacją).**
O ruchu graczy decyduje **przełącznik „Ruch graczy: Stop / Eksploracja / Swobodny” w górnym pasku
MG** (`Scene.playerMove`, stan oglądanej sceny; zastąpił checkbox `playerMoveLocked` z edytora
sceny). Stop zatrzymuje każdego gracza, także w walce, a gracz widzi baner; Eksploracja poza walką
płaci z puli metrów (ruch z jednej tury według karty, pełna odnowa w 10 s, `MOVE_PACE`, kursor
„Złap oddech”); w walce zawsze rachunek Tury. **Nowa scena startuje w Stop i w Dynamicznej**
(stare zostały, migracja: zamknięta → Stop, otwarta → Swobodny). **Figura gracza to domyślnie
„oczy drużyny”** (`Token.sharedVision`, Observer z Foundry): koledzy widzą ją zawsze — w czerni
mgły, za ścianą, w ciemności — i w Dynamicznej patrzą jej oczami; MG przełącza to w karcie figury
(„Oczy drużyny”). Znaczek „⚠ N” obok przełącznika mówi, czemu drużyna i tak nie pójdzie (karta
bez figury na scenie, figura w czerni ręcznej mgły — z „Odsłoń całą mapę” i „Przełącz na
Dynamiczną”). Figura karty gracza bierze właściciela karty (było: gracz patrzył, a ruszyć nie mógł).
Umowy w `mapa` i `tura`, E2E `specs/45-druzyna`.

Kolejność jest ta sama, w jakiej stały w `POSTEP.md` (najnowsze pierwsze). Treść bez zmian.

## Wyprowadzone 09.10.2026 — etap 46c1

**Etap 46c1 zamknięty 09.10 — następna jest 46c2 (łańcuch E2E pod zapas amunicji), potem 46b
(pojemniki), wszystko przed refaktoryzacją.** **Przeładowanie zużywa naboje z pudełek w ekwipunku**
na kartach drużyny (gracz, towarzysz-bot); NPC i statysta MG są „bez dna”, dopóki MG nie zaznaczy
„Licz amunicję” (Ekwipunek karty). Pudełko to wiersz wyposażenia z `ammo` (kaliber = pole
„Amunicja” typu broni, więc granat pasuje do ręki i granatnika), kupuje się je paczkami (10 kul /
1 granat) w Kompendium i w kreatorze z wyborem kalibru, handluje i łupi jak każdą rzecz. Granat
ręczny bez magazynka bierze sztukę przy rzucie, zmiana rodzaju oddaje magazynek do zapasu, gracz
naboi ręką tylko odejmuje (`AMMO_LOCKED`). **#82 naprawiony.** Decyzje MG z 09.10 w pliku etapu
(sekcja 46c), umowy w `atak` i `ekwipunek`, odstępstwa w `decyzje-i-uproszczenia.md`. **Uwaga:
łańcuch T4a–T5b (i pełny przebieg) jest do 46c2 czerwony** — karty z `po-T3` nie mają pudełek,
więc przeładowania kończą się `NO_AMMO`. Jedno okno „Wymiana” z 46a (handel, łup, sklep, tryb MG,
dok „Sklepy (N)”) — kontekst w `archiwum/od-czego-zaczac.md`, umowy w `ui` i `ekwipunek`.

## Wyprowadzone 09.10.2026 — etap 46a (46a1 + 46a2)

**Etap 46a zamknięty 08.10 (46a1 + 46a2) — następna jest 46c (zapas amunicji), potem 46b
(pojemniki), wszystko przed refaktoryzacją.** Projekt całości w `etap-46-wymiana-sklepy.md`.
Jest **jedno okno „Wymiana”** (`components/exchange/`): wejście „🤝 Wymiana…” w menu figury
(gracz i MG), „Wymiana…” na zakładce Ekwipunek, dok w rogu mapy („Sklepy (N)” — sklepy zdalne),
przyciski sklepów na ekranie „Między sesjami” i podwójny klik gracza w handlarza albo ciało.
Tryb wynika z drugiej strony: kolega/NPC — handel 38c (wybór od razu zaprasza, „Wyślij bez
czekania” do drużyny), ciało — łup, handlarz — półka, koszyk, sprzedaż i jedno „Zapłać”, MG —
„Dokąd” na dowolną kartę. Stare okna (`InventoryWindow`, `TradeWindow`, `TradeDock`) i zdarzenia
`inventory:sources` / `trade:partners` są usunięte. Handlarza MG robi w karcie NPC-a (sekcja
„Sklep” w Ekwipunku), otwiera i zamyka z menu figury. Decyzje MG z 08.10 na końcu „Zakres 46a”
w pliku etapu; umowy w `ui` i `ekwipunek`, E2E `specs/46-wymiana/t46a-wymiana-sklepy` (17,
z `po-T6`). **Granat rzucany przeładowuje się bez końca (#82)** — naprawia 46c.

## Wyprowadzone 08.10.2026 — etap 46a1

**Następna jest 46a2 (okno „Wymiana”), potem 46c i 46b — przed refaktoryzacją.** Projekt całości
w `etap-46-wymiana-sklepy.md`; **46a podzielona 08.10 (decyzja MG) na 46a1 i 46a2**, zakres
każdej w sekcji „Zakres 46a”. **46a1 zamknięta 08.10:** handlarz to karta NPC-a z wierszem
`Merchant` (uchwyt `Merchant.id`, towar = ekwipunek karty, odkupiona rzecz od razu na półce),
zdarzenia `merchant:list/view/deal/config/row`, `exchange:counterparts` (jedna lista drugich stron
obok starych `inventory:sources` i `trade:partners`, które 46a2 usuwa razem ze starymi oknami),
`campaign:catalog-shopping` (dźwignia „Kup: wszędzie / u handlarzy” w Kompendium MG,
`CATALOG_CLOSED` w `economy:buy`), zapraszający kładzie rzeczy w pole handlu już w `invited`.
**Do sklepu nie ma jeszcze UI** — MG ustawia go dziś tylko z konsoli/testów; okno, dok, sekcja
„Sklep” w karcie NPC-a i E2E `t46a-` to 46a2. Umowy w `ekwipunek` i `serwer`. **Granat rzucany
przeładowuje się bez końca (#82)** — naprawia 46c.

## Wyprowadzone 04.10.2026 — etap 44c

**Etap 44c zamknięty 04.10 — następny jest 44d (AI właściciela), potem T9b.** Nie ma już jednej
aktywnej kampanii na serwer: MG ma kampanię **otwartą** (Panel MG „Otwórz”, przygotowanie bez
slotu), a gracze siedzą przy stole tylko w **trwającej sesji** — „Rozpocznij sesję” / „Zakończ
sesję” w górnym pasku MG, najwyżej **dwie sesje naraz** (`VTT_MAX_SESSIONS`), porzucona zwalnia
się sama po 15 min bez nikogo albo 3 h bez gry. Gracz bez sesji ma **widok „Między sesjami”**
(plakat logowania w miejscu mapy, karta, dziennik, handouty, czat do czytania, kreator, PD, sklep,
handel); resztę zdarzeń serwer odrzuca `SESSION_NOT_RUNNING` (biała lista `BETWEEN_SESSIONS_EVENTS`).
Czat napisany bez sesji widzi tylko MG. MG z trwającą sesją nie otworzy innej kampanii. Umowy:
`serwer` i `ui`; decyzje MG z 04.10 na końcu `etap-44c-sesje-sloty.md`. **W `dev.db` migracja
zamieniła „Test2” (dawniej aktywna) w trwającą sesję** — po 15 min bez gniazda zwolni się sama.
**Zostało sprzed 44d:** każdy MG ma dostęp do AI właściciela bez zgody. Punkt `po-T9a` (A w sesji,
B po sesji) to start T9b.

## Wyprowadzone 04.10.2026 — etapy 44a i 44b

**Etapy 44a i 44b zamknięte 04.10, T9a zamknięty 04.10 bez ani jednego błędu — następny jest 44c
(sesje i sloty).** Pełny domyślny przebieg z gatewayem: **299/299** (41,5 min). MG loguje się
**loginem** (`MG`) i hasłem, inni MG zakładają konta sami, właściciel ma „Konta MG”. Każdy MG widzi
i steruje tylko swoją kampanią (macierz serwera `campaign-isolation.test.ts` i macierz E2E
`t9a-izolacja` na rozegranym `po-T6`), pliki leżą w `uploads/campaigns/<id>/` i wydaje je tylko MG
i gracze tej kampanii, a **gracz wchodzi imiennym linkiem z Panelu MG** („Nowy gracz”, przy powrocie
z innego komputera — „Link odnowienia”; link działa raz, 7 dni). Aktywna kampania jest **dalej jedna
na serwer** — kampania MG-B zdejmuje stół grupie MG-A (44c), a MG-B ma dostęp do AI właściciela bez
zgody (44d). Rozpiska: `etap-44-konta-mg.md`, wynik T9a: `testy.md` 6.5; punkt `po-T9a` (A + B) to
start T9b.

## Wyprowadzone 18.09.2026 — cała sekcja sprzed skrócenia

Sekcja „Od czego zacząć" urosła do 15 KB i opisywała historię etapów 41–42c, sesji 12–14.09
i naprawy kreatora zamiast stanu na dziś. Poniżej jej pełna treść z 18.09 (przed skróceniem),
bez zmian. Co z niej obowiązuje w kodzie, stoi w sekcjach obszarów `umowy-kodu.md`
i `pulapki-dev.md`; nowa, krótka sekcja w `POSTEP.md` trzyma tylko to, co wraca przy stole.

**Od 18.09 cały chrom jest „starą kartką” — `chrome.css` + tokeny papieru w `theme.css`** (zlecenie
MG: „styl zbyt excelowy”). Dzień to pożółkły, wytarty papier (nie krem), noc — czarny karton karty
postaci; belki czarne z czerwoną kreską w obu motywach, okna ze ściętymi rogami, kroje Jost/Oswald.
Kafle z sieci (PD/CC0) buduje `tools/art/chrome-paper.py`; **„żadnego brudu”** — same wytarcia,
rysy, załamania. Poza skórą: karta i kreator, Sieć, pasek mapy, screamsheet, logowanie.
Obejrzane w Chrome przez automatykę (dzień/noc, ustawienia, Panel MG); **oględziny ręką MG
i Safari/iPad czekają** (`zaleglosci.md`). Umowa i źródła: `ui`, `docs/assety-chrom.md`.

**Naprawa kreatora postaci (`naprawa_karty_postaci.md`) ukończona 18.09 — etapy 1, 2a–2c, 3a–3d.**
Odbiór 3d przeszedł obie metody jako MG i gracz (Medyk, Korpo, Technik, Nomada; F5, zmiana
Roli/metody, brak aktywnej sceny, opóźnienie i zerwanie łącza przy „Utwórz postać”, portret, czytnik
ekranu) bez błędu zasad; trzy poprawki z odbioru: **`creation:peek`** daje zakładce „Postacie” etykietę
„Wznów szkic: Medyk „Igła” · Wyposażenie” (`creationResumeLabel`), kreator po „Przejdź”/„Pokaż kartę”
z ekranu końcowego **schodzi pod kartę** (`behind`, z-index 290) zamiast się zamykać, a `leftPhrase`
odmienia „Zostało 1 miejsce”. Dalsza praca przy kreatorze wychodzi już tylko z `POMYSLY.md` (kubek
na każdą pozycję) i `zaleglosci.md`; **powiększenie przeglądarki MG wykreślił z odbioru 18.09**.
**Od 3c kreator mówi, czego po
sobie nie kończy**: `cpredRoleChores` (`shared/…/readiness.ts`) liczy **z karty** siedem czynności
Ról (Zmysł Walki, Medycyna, Twórca, zespół, Tabor i Zakwaterowanie Nomady, cyberdek), a „Przejdź”
prowadzi do panelu przez `data-sheet-panel` + `characterStore.focusPanel`. Nowa decyzja Roli dokłada
gałąź tam, nie własną listę. **Gotowość do gry to kolumna `Character.playReady`** (migracja
`20260917210000`, zdarzenie `character:play-ready` tylko dla MG): czeka wyłącznie karta z kreatora
**mająca właściciela**, znacznik **niczego nie blokuje**, a znaczek na zakładce „Postacie” sumuje
szkice bez rangi i postaci czekające na przyjęcie. **MG zlecił 17.09 rozbicie rzutów kreatora na
pojedyncze kości przez kubek** (10 × 1k10 na Cechy, kubek na każdą tabelę Ścieżki Życia) — poza 3c,
opis i stan na dziś w `POMYSLY.md`, na górze pliku. **Od 3b poziom dostępności mówi, jak legalna jest rzecz, a nie ile kosztuje**
(`shopTierVerdict`: typ broni, OB, rodzina wszczepu, klasa Programu; cena tylko podnosi; nazwy
1 Uliczne / 2 Zawodowe / 3 **Wojskowe** / 4 Czarny rynek). Czego rodzaj nie rozstrzyga, stoi po id
w `data/private/cpred/shop-tiers.json` — **plik jest poza gitem, więc na VPS jedzie razem
z kompendium**. MG nadpisuje pojedynczy wpis w Kompendium (`Campaign.shopTierOverrides`), a sklep
kreatora to poziom 1 plus narzędzia własnej Roli do poziomu 2. **Od 3a** podsumowanie kreatora pokazuje kartę z `creationOutcome` — tę samą,
którą zapisze serwer (test to pilnuje), postać gracza dostaje Poziom życia z s. 105, a po „Utwórz
postać” okno zostaje na ekranie końcowym. **Nowy wszczep kosztuje od 17.09 samą cenę** — do tej pory
pełny montaż doliczał opłatę za montaż. **Od 2c karta postaci i kreator są „starą kartką”**
(`sheet-window--paper`): pożółkły papier w dzień, czarny karton w nocy, jasne wytarcia nad drukiem
i pęknięcia na czerwonych ramkach — tekstury z sieci (domena publiczna/CC0) budowane
`tools/art/sheet-paper.py`. **MG odrzucił wszystko, co ciemniejsze od papieru** (drobinki i plamy
„jak brud”) i przyjął, że wytarcia nad tekstem obniżają kontrast przygaszonych napisów w najbardziej
wytartych miejscach. Odbioru 4K/3440/2560 **nie ma** (decyzja MG z 16.09: skala odpowiada, gracze
zmieniają ją sami) — zostało tylko „powiększenie nie ucina nawigacji”. Umowa w `karta`, źródła
i kontrast w `docs/assety-karta-postaci.md`. **Od 2b** zmiana Roli albo metody, która coś zabiera,
pyta oknem kreatora z listą strat (`creationChangeEffect`), MG ustala rangi szkiców w zakładce
„Postacie”, a klawisze z przycisków kreatora i karty postaci nie sterują mapą (`data-owns-keys`).
**Od 2a** szkic trzyma minima podstawowych jako zwykłe poziomy (`skillMinimaAuto`), a gracz nie
wpisze Cech Kompletnego Pakietu przed rangą od MG. Szkice sprzed 2a (w `dev.db` m.in. Tony'ego)
dostają w kroku Umiejętności bilans i przycisk „Przydziel minima”. Minimum slangu ulicznego nadal
kosztuje 2 pkt we wspólnym wierszu „Język” (decyzja z 16.09).

**Etap 42 (bariery) ukończony: 42a ✅, 42b ✅, 42c ✅.**
Bariera to rodzaj ściany, przez który widać mapę, a nie da się przejść ani sięgnąć wręcz;
brama to jej otwór. **Od 42b bariera ma OB** — zasada domowa MG, nie błąd mechaniki
(`decyzje-i-uproszczenia.md`): strzał i wybuch tracą je przed pancerzem celu, a skąd bierze się
liczba na trafieniu, rozstrzyga jedna funkcja `barrierSpOfHit` (umowa w `atak`). **42c** (bariera
zasłaniająca figury, mgła za nią przy widocznej mapie, kara za niewidoczny cel) działa we wszystkich
trybach. Przyjęty wygląd: jak pamięć mapy; ręczne „Odsłoń” nie omija bariery (założenia opisane
w pliku etapu). Widok figur idzie przez `figurePolygons`, kara przez `cpredBarrierModifiers`. Nowa
rzecz, która zatrzymuje ciało, a nie wzrok, wchodzi przez `wallBlocksMovement` — umowa w `mapa`.

**13.09 (czwarta sesja): planer gracza zna ściany na każdej scenie**, nie tylko w Dynamicznej — poza
nią `blocker:sync` niesie wszystko, co zatrzymuje ciało, pod mgłą przycięte do odsłoniętej podłogi
(`revealedStretches`, decyzja MG; umowa w `mapa`). **Ta sama sesja naprawiła dwa regresy z 42c:**
gracz na mgle albo scenie otwartej tracił trasę kliknięciem po pierwszym `vision:sync` (usunięty
żeton, drzwi, lampa), a F5 obok bariery zasłaniającej gubił przeszkody planera. **Morał:** od 42c
`vision:sync` przychodzi w każdym trybie — o Dynamicznej rozstrzyga `scene.visibility`, nigdy samo
przyjście widoku (pułapka w `mapa`).

**13.09 (piąta sesja): oględziny 42c domknięte, a przerwany marsz nie cofa już figury za róg** —
przerwanie „ktoś w polu widzenia" ląduje na polu, w które figura wchodziła (`marchStopPoint`, umowa
w `mapa`). Jeśli marsz przy końcu bariery przerywa się dwa razy w tym samym miejscu, to ten objaw.

**Od 14.09 pod ręczną mgłą gracz chodzi tylko po odsłoniętym — planer i serwer** (decyzja MG).
Pola, na których figura stoi, są zwolnione, więc figura postawiona w czerni wychodzi na odsłonięte.
Serwer pyta o mgłę **przed** ścianami (`refuseWalkIntoFog`), żeby odmowa nie rysowała ściany schowanej
w czerni. **Skutek przy stole:** gracz nie wejdzie tam, czego MG nie odsłonił — klik w czerń nie daje
trasy nawet bez ściany. Jeśli „gracz nie może dojść", sprawdź mgłę zaraz po zamku sceny
(`playerMoveLocked`). Umowa w `mapa`; Dynamiczna bez zmian (wpis w `POMYSLY.md`).

**Etap 41 (oględziny wyposażenia) doszedł 10.09 ze zlecenia MG** — nie było go w planie 28
etapów. Zamknięty w jednej sesji; **cały jego UI czeka na oględziny ręką MG** (`zaleglosci.md`),
bo oba wejścia — menu figury i dymek pod celownikiem — są dla automatyki zamknięte.

**Pozostaje etap 28** (wdrożenie na VPS). Reszta jest
zamknięta albo wycofana — „37 przed 39" i „33 przed 28" spełnione.
**Refaktoryzacja całości przed etapem 28 czeka na osobną sesję**: MG odłożył ją 05.09, wybierając
etap z listy, i od tamtej pory doszło pięć etapów. To jest najtańszy moment, żeby ją zrobić — po
niej zostaje wyłącznie wdrożenie. **Etap 36 (makra i własny pasek) MG wycofał 05.09** — nie planuj
go i nie proponuj makr; pasek akcji z 16f zostaje generowany.

**Etap 41 ma odtąd działającą funkcję główną.** Do 12.09 „dokładne oględziny" **nie odsłaniały
niczego**: `requireCallableRequest` (`realtime/checks.ts`) wycinał `sightingTokenId` po drodze
prośba → zgoda → rzut. Naprawione i pokryte testami. **Morał szerszy niż ten jeden etap:** ta
funkcja jest **białą listą** — nowe pole w `CpredRollRequest` trzeba do niej dopisać, inaczej ginie
po cichu i funkcja „działa z wezwania, a z prośby gracza nie".

**Od 13.09 karty czatu piszą alias figury (`Token.publicName`) — u wszystkich, MG też** (decyzja
MG; pusty alias to „Nieznajomy", rzut z samej karty pisze nazwę karty). Nazwa figury wchodzi do
karty czatu **wyłącznie** przez `tokenTableName` — umowa w `czat`. Karty sprzed 13.09 zostają
z prawdziwą nazwą. **Cztery drobne usterki z oględzin 13.09 poprawiono tego samego dnia** (trzecia
sesja) — kodem i testami, **bez oględzin w przeglądarce** (pozycja w `zaleglosci.md`).

**Od 13.09 odmowa broni spoza rąk ma dwa zdania** — „dobądź ją (bez Akcji)" albo „schowaj tamto" —
i wybiera je `cpredDrawFits`, to samo porównanie, którym `weapon:draw` odmawia `HANDS_FULL`. Zajęte
ręce planer dostaje jako `handsHeld` od wołającego: nowe wejście do `planCpredAttack` bez tej liczby
powie graczowi z wolną ręką „schowaj tamto" (umowa w `atak`).

**Pięć ostatnich sesji zamknęło dziewięć etapów:** 40 (prośba gracza o Test), szlif karty postaci,
38b (przedmioty między kartami) i 34 (tabele losowe) — 06.09; 38a (statysta jako karta),
39 (efekty na Cechy), 37 (kalendarz), 35 (ping, ramka, kopie figur) i 33 (kopie zapasowe) — 05.09.
Co z nich obowiązuje w kodzie, stoi w sekcjach obszarów niżej; pełne akapity o każdym —
w `archiwum/od-czego-zaczac.md`.

**Od 12.09 (ósma sesja) jest pełny ekran z ustawień** (`fullscreen.ts`, ⚙ → Widok, wybór per
przeglądarka) — **nieobejrzany w widocznym oknie**, bo schowanej karcie automatyki Chrome odmawia.
Pierwsza rzecz przy stole: sześć kroków z `zaleglosci.md` ręką MG. Na `http://…:8088` Esc wychodzi
z pełnego ekranu od razu — to nie regres, Keyboard Lock wymaga HTTPS.

**Dług oględzin — 15 pozycji** (`zaleglosci.md`; pozycję 3c „Po kreatorze zostało” zamknął odbiór 3d 18.09 — czytnik ekranu i wiersz Korpo obejrzane, powiększenie przeglądarki MG wykreślił; piętnasta to skórka „stara kartka” z 2c — zostały Safari/iPad i przewijanie, portret obejrzany 18.09; dziesiąta to poprawki z trzeciej sesji 13.09, jedenasta — bariery 42a, dwunasta — OB bariery 42b, trzynasta — zbiorcze wgrywanie portretów z 14.09, czternasta — straże lądowania i pełny marsz pod mgłą z drugiej sesji 14.09; pozycję 42c zamknęła piąta sesja 13.09, a 42a i 42b zawęziła do resztek). Sesja 13.09 (druga) zamknęła „bez ran" u gracza
i zawęziła trzy inne do resztek: z 38a został **kosz grupowy**, z 41 — **dymek pod celownikiem**
(tylko ręka MG), z odmów montażu — `NO_SLOTS`/`POOL_FULL` i `SELF_INSTALL` (gracz potrzebuje
Medyka z Chirurgią). Większość reszty czeka na **żywy model** (19a–20b, 24c) albo na rękę MG
(pełny ekran, maszynopis). Kampania-śmieć „Oględziny 12.09" ma od 13.09 członka `Tester` —
**stałe zaproszenie `tester-dev` prowadzi na Poligon**, do śmiecia wpuszcza nowe (do 20.09).

**`main` na GitHubie zrównano z dyskiem ponownie 14.09 (druga sesja)** — wypchnięte piętnaście
commitów (galeria i biblioteka portretów, etapy 42a–42c, sesje 13.09 i 14.09). Do 12.09 `origin/main` stał na etapie 07
(18.07), a 206 commitów — cała praca od etapu 08 — istniało wyłącznie na tym dysku. Gałąź
`feat/vtt-campaign-calendar` (etapy 37–41 i poprawki) scalona do `main` i wypchnięta. **Push
publikuje całą historię, nie ostatni stan** — przed każdym przejrzyj niewypchnięte commity:
`git log --name-only --format= origin/main..HEAD` nie może pokazać `data/private/`, `uploads/`,
`.env` ani baz.

**Kara za rany ma od 12.09 JEDNO miejsce: `cpredWoundPenaltyRows(cpredSheetWoundCondition(sheet))`**
(umowa w `kosci`). Stan ran karty liczy się zawsze z jej maksimum PW (`cpredSheetWoundState`), nigdy
z BC i SW — do tej sesji Testy statysty z wydrukowanymi PW łamały to od 38a. Stym i Edytor bólu
zawieszają **karę**, nie stan: pole `woundSuspension` i wiersz „Stym +2" obok „Poważnie ranny −2".
Nowe źródło zawieszenia dopisuje się w `cpredWoundSuspensionSource`, nigdzie indziej.

**Ważne dla każdego, kto dotknie progu PT: `>=` przy PT jest błędem, nie wariantem.** Decyzja
z 28.08 („remis zdaje") została cofnięta — stała na cytacie, którego w polskim wydaniu nie ma.
Pełny zapis w `decyzje-i-uproszczenia.md`; przeczytaj go, **zanim** cokolwiek tu zmienisz, bo to
druga zmiana zdania w tej sprawie. **Wyjątek od 30c: Test Lojalności** zdaje się przy wyniku
_mniejszym_ od Lojalności (s. 154).

**Od 12.09 scena ma zamek na ruch graczy i NOWA SCENA WCHODZI ZAMKNIĘTA.**
`Scene.playerMoveLocked` — przełącznik „Ruch graczy po tej mapie" w edytorze sceny, działa od razu,
MG nie dotyczy nigdy. Sceny, które istniały przed tą zmianą, migracja **otworzyła**, ale każda nowa
(i każda wciągnięta z pliku) startuje zamknięta: gracz zobaczy mapę, a figurą nie ruszy, dopóki MG
nie odhaczy pola. Jeśli przy stole „gracz nie może chodzić", to jest pierwsze miejsce do sprawdzenia
— i pierwsza rzecz do zrobienia w każdym nowym teście serwera, który każe graczowi ruszyć figurą.

**Na „StrefiePrzemysłowej" został włączony tryb turowy (RUNDA 1: Marcin, Tony) — decyzją MG
z 12.09, do wyłączenia jego ręką.** Zostaw go, dopóki MG nie powie inaczej; „✕" przy kolejce woła
gołego `window.confirm`, więc z automatyki **nie da się go wyłączyć** bez wcześniejszego
przechwycenia (patrz `pulapki-dev.md`, sekcja `ogledziny`).

**Sceny testowe — pięć** (poprawione 12.09: ten akapit od 11.09 mówił o czterech i aktywnej
„Strzelnicy"). **Aktywna jest „StrefaPrzemysłowa"** — kratka 36,2 px (40 × 30) od 12.09;
„Strzelnica" to komplet pod Sieć; **„Korytarza 16e"
nie kasuj** — to jedyna stała scena z widocznością Dynamiczną. Konta, współrzędne, stan po sesji
i procedura oględzin Ról — `poligon.md`.

**Zanim ruszysz pozycję z `POMYSLY.md`, sprawdź ją w kodzie** — 29.08 cztery wpisy okazały się
nieaktualne; lista jest zapisem chwili, w której coś zauważono, a nie stanu repozytorium.
**Triaż z 28.08 zostaje w mocy**: siedem pozycji „nieosiągalnych z UI albo bez widocznej różnicy"
siedzi w `decyzje-i-uproszczenia.md` i **nie wciągaj ich z powrotem** jako nowych odkryć.

**`data/private/cpred/compendium/` bywa starsze niż parser** — pliki są poza repo, więc zmiana
`parse-manual.py` ich nie odświeża. Gdy kompendium zachowuje się dziwnie: najpierw
`python tools/import/parse-manual.py`, potem szukanie błędu.

**Sesja zerowa z drużyną** jest nadal najlepszym testem 25a+25b+25c i trzech stron karty naraz —
a od 30d pierwszym, przy którym każda Rola w drużynie gra inaczej niż reszta.

**Testy na koniec ostatniej sesji:** **2164** w `shared`, **1193** na serwerze, **232** u klienta —
zielone (liczby z 18.09; sumy w starszych notatkach są zaniżone, nie poprawiaj ich w dół).
ESLint i Prettier czyste na kodzie, `tsc --noEmit` czysty w trzech pakietach (od 05.09 obejmuje
też `packages/server/scripts/`). **Nie puszczaj `pnpm format` na `POSTEP.md`, `POMYSLY.md` ani
`00-przeglad.md`** — Prettier przeformatowałby je od dawna i przelał kilkaset wierszy szumu
do commita etapu.

## Wyprowadzone 10.09.2026 — etapy 33–40

**Gracz prosi od 06.09 o Test, a MG zgadza się jednym kliknięciem — do etapu 40 kierunek
gracz → MG nie istniał.** Etap **nie zbudował nowej mechaniki Testu**: zgoda woła
`createCheckCall`, tę samą funkcję, którą woła `check:call`, i powstaje z niej **zwykłe wezwanie
z 32** — z kartą, wołającym kubkiem, Szczęściem i werdyktem. Cała różnica siedzi w tym, czego
prośba **nie** niesie: **ani progu, ani widoczności**, bo jedno i drugie należy do MG, a przy
zgodzie Umiejętność bierze się z **zapisanej prośby**, nie z żądania MG (podmienia ją wyłącznie
„Ustaw…”, czyli `check:call` z `requestMessageId` — jedno żądanie zamyka prośbę i stawia
wezwanie). **Kubek nie zapala się na prośbę** i pilnuje tego strażnik źródłowy
`check-request-cup.test.ts`. Wejście z karty to **Alt+klik** w wiersz Cechy albo Umiejętności
(plus „Poproś MG” w oknie rzutu); swobodny rzut z 08 **działa jak przedtem**. Wiersz `request`
poszedł do `visibleTo` **tylko po stronie MG** — gracz widzi swoją przez `authorId`. Licznik
czekających próśb przy zakładce „Czat” nie jest ozdobą: prośba jest cicha i bez niego ginie
w feedzie. Sześć umów kodu i pięć pułapek w indeksach niżej. **Cały etap przeszedł oględziny
w dwóch sesjach naraz.**

**Karta postaci przeszła 06.09 szlif na wszystkich czterech zakładkach (zlecenie MG).**
Największa zmiana jest strukturalna: dziewięć paneli Ról z 30a–30d **wyszło z kolumny
tożsamości** (15 rem, nierozciągalna — umowa z 30a) do **pasa „Zdolność Specjalna”** pod trzema
kolumnami, tam gdzie leży „Broń i pancerz” z 27b. Bez tego kolumna była dwa razy wyższa od Cech
i Umiejętności, a pół strony pierwszej — pustym polem. Wyszły przy tym **cztery usterki układu**
(`.cp-slot` zdefiniowana dwa razy, `display: flex` na trzech `<td>`, typ naboju przelewający się
na kolumnę ŁA, pusta prawa kolumna „Ścieżki Życia”) i **jeden błąd mechaniczny**: kolumny CECHA
i BAZA liczyły się **bez efektów czasowych z 39**. Wszystko naprawione; szczegóły w pułapkach.

**Liczby na karcie zmienia się od 06.09 strzałkami, a nie wpisywaniem (zlecenie MG).**
`NumberStepper` zastąpił **14 pól**: Cechy, Szczęście bieżące, PW, poziom Umiejętności, rangi
Zdolności, magazynek, OB (bieżące i pełne), karę pancerza, gniazda dekera, poziom Reputacji oraz
dwa pola w panelach Ról. **Wpisywane zostają cztery**: Punkty Doświadczenia (do 99 999),
Człowieczeństwo (100), ILOŚĆ w wyposażeniu (999) i eurodolce — strzałki mają sens do dwóch cyfr.
Pole `readOnly` (poziom i ranga u gracza) pokazuje **samą liczbę bez strzałek**. Ta sama reguła
weszła do **okien gry**: okno rzutu (modyfikator, Szczęście), okno wezwania MG (PT, przeciwnik,
modyfikator), statysta z menu tokena (11 pól) i wirus w netrunie. Przełącznik bierze skórę
z kontekstu — pole z ramką w oknie, płaski napis na karcie. **Drugi wyjątek, obok liczb >99:
pola, w których puste znaczy coś innego niż zero** (OB celu „puste = z karty", inicjatywa,
generator sieci „puste = losuje serwer", sztuk w ekwipunku) — przełącznik zawsze ma liczbę,
więc odebrałby im ten stan.

Przy okazji naprawiona usterka z 40: przycisk „Poproś MG” w oknie rzutu **nie gasił tego okna**,
więc po wysłaniu prośby wracał pod nim guzik „Weź kubek” — gracz nie wiedział, czy zgodę dostał.
Prośba o Test i wezwanie mają **31 testów serwerowych** i sześć klienckich; szczegóły w notatce
sesji.

**MG może od 06.09 powiedzieć „losuj, co się dzieje" — do etapu 34 tabela losowa nie istniała
w żadnej postaci.** Tabela jest **rdzeniem VTT, nie mechaniką CP RED**: `shared/src/tables.ts`
nie importuje niczego z `systems/cpred`, a tabela z podręcznika jest zwykłymi **danymi**. Dwie
rzeczy niosą cały etap. Pierwsza: **losowanie z tabeli NIE dotyka kubka** — `rollStore` ma jeden
slot i każdy `load…Cup` rozsypuje przed sobą resztę, więc „Losuj" jest **rzutem serwera**
(`table:roll`), dokładnie jak `/r 1d10` wysłane Enterem; rzut wzięty do ręki u MG i wezwanie
czekające u gracza przeżywają dowolną liczbę losowań (pilnuje tego źródłowy strażnik
`tables-cup.test.ts`). Druga: **tabela nie jest Testem** — rzut idzie z `checkRule: false`
i `plain: true`, bo `1d10` jest formułą Testu od etapu 06 i bez tej flagi dziesiątka
eksplodowałaby dorzutem, a tabela dziesięciowierszowa dawałaby jedenastki. **Widoczność
rozstrzyga RODZAJ wiersza czatu, nie pole w payloadzie**: `rolltable` jest publiczny,
`gmrolltable` cichy, a „Pokaż stołowi" **dokłada** publiczny wiersz zamiast odsłaniać stary — bo
`visibleTo` jest białą listą rodzajów w zapytaniu do bazy. **Zakresy muszą pokryć całą formułę**
(ta sama funkcja w formularzu i przy zapisie), a **cykl i czwarty poziom podrzutu odmawia się przy
zapisie**, na grafie całej kampanii. Pipeline importu dowiózł **trzy podręcznikowe tabele Spotkań
Losowych** (s. 417–421, `1d100`) — plus jedną erratę polskiego wydania. Cztery umowy kodu i cztery
pułapki w indeksach niżej. Cały etap **przeszedł oględziny w dwóch sesjach naraz**.

**Przedmiot przechodzi od 06.09 z karty na kartę — do etapu 38b nie było na to żadnej drogi.**
Przenosi go **jedna czysta funkcja**, `cpredMoveItems(from, to, refs)`
(`shared/systems/cpred/inventory.ts`): bierze dwie karty i listę adresów wierszy, zwraca **obie**
— rozdzielenie jej na „zabierz" i „dołóż" pozwoliłoby zapisać połowę operacji. Wiersz jedzie
**w całości**, więc magazynek, `ammoId`, dodatki z 31 i zużyte OB z 15 przeżywają przeprowadzkę
bez ani jednej linijki o nich. **Pancerz przychodzi ZDJĘTY** — to jedyne pole, które funkcja
zmienia po drodze, i jest to reguła, nie szczegół. **Przekazanie na kartę z właścicielem jest
PROPOZYCJĄ** (wzorem wezwania z 32: nic się nie rusza do „Przyjmij", a wiersze czyta się
z zapisanej karty czatu, nie z żądania klienta); kartę **bez** właściciela nie ma kto potwierdzić,
więc tam idzie od ręki i ack mówi `pending: false`. **Łup nie czeka nigdy.** **Zasięg to długość
ramienia (`CPRED_MELEE_REACH_M`), mierzona wszystkim — MG włącznie**, wzorem Ustabilizowania
z 14e; przy `give` warunku nie ma, gdy karty nie stoją na wspólnej scenie, przy `take` tej furtki
nie ma. **Gracz przeszukuje wyłącznie kartę bez właściciela, leżącą albo martwą i w zasięgu.**
Klient **nie zna `characterId` cudzej figury** — łup adresuje się żetonem, a listę źródeł buduje
serwer. Osiem umów kodu i pięć pułapek w indeksach niżej. **Menu figury („🎒 Przeszukaj…") nie
było oglądane w przeglądarce** — pozycja w `zaleglosci.md`; reszta etapu przeszła oględziny.

**Figura ostatystykowana ma od 05.09 KARTĘ POSTACI — kolumna `Token.combatProfile` nie
istnieje.** Umowa etapu 16b („statysta nie jest osobą") została **cofnięta decyzją MG**: ganger,
funkcjonariusz Wsparcia, Demon i wieżyczka mają prawdziwy rekord `Character`, stoją w rosterze
obok Vex i mają zwykły ekwipunek — **i to jest jedyny powód**, dla którego etap 38b (przekazywanie
przedmiotów) da się w ogóle napisać. W silniku zasad **nie ma już gałęzi „to statysta"**. Trzy
liczby, których karta sama by nie utrzymała — **Wartość bojowa** (s. 158, sięga 16, a Umiejętność
karty ma sufit 10), **zakaz uniku przed pociskami** i **wydrukowane PW** — plus poziom broni
siedzą w `CpredCharacterData.statBlock`; wchodzą do liczb **wyłącznie** przez `sheetForRoll`.
**`hpMax(data.stats)` na pełnej karcie jest odtąd błędem** — jest `cpredSheetHpMax(data)`, ta sama
umowa co `cpredEffectiveStats` z 39, w drugim obszarze. Sześć pól menu figury pisze **`token:stat`**
(zakłada kartę i podpina ją jednym zdarzeniem), a **karta ginie z figurą tylko na pytanie** i tylko
gdy nie ma właściciela ani innej figury pod sobą. Migracja przepisała trzy figury poligonu w SQL-u
z zachowaniem PW, amunicji, ran i pancerza. Dziewięć umów kodu i cztery pułapki w indeksach niżej.
**Menu figury nie było oglądane w przeglądarce** — pozycja w `zaleglosci.md`.

**Cechy dają się od 05.09 obniżyć na godzinę — do etapu 39 nie było na to żadnej drogi.**
Efekt jest **wierszem karty** (`CpredCharacterData.statEffects`), nie gałęzią w kodzie: Cecha,
liczba **wylosowana raz i zapisana**, źródło, długość i **dwa terminy naraz** — runda walki (16h)
i minuta zegara świata (37). Wygasa **alternatywa**: schodzi ten, który dogonił pierwszy.
**Jedyna droga do liczby, na którą pada kość, to `cpredEffectiveStats(sheet)`** — od tej sesji
`data.stats[...]` znaczy „liczba wydrukowana na karcie". **Pule są wyjątkiem i liczą się z bazowej**
(maks. PW, pula SZ, sufit Człowieczeństwa) — inaczej godzina pod Nerwosolem zabrałaby punkty na
stałe przez `normalizeCharacterData`; to świadome odstępstwo od zdania „BC rusza PW" w opisie
etapu, zapisane w `decyzje-i-uproszczenia.md`. **Podłoga Cechy to 1, ale nigdy wyżej niż wartość
bazowa** — Empatia zerowa z cyberpsychozy ma zostać zerowa. **Czarny LOD nakłada Nerwosol, Lisz
i Skorpion sam** (`NET_PROGRAM_HOOKS_MANUAL` jest odtąd **pustą listą**), a `gametime.ts` dostał
**pierwszy i jedyny wyjątek** od „zegar podpowiada, nie rządzi": po skoku zdejmuje to, czego czas
minął. Osiem umów kodu i pięć pułapek w indeksach niżej. **UI etapu nie był oglądany
w przeglądarce** — pozycja w `zaleglosci.md`.

**Kampania ma od 05.09 własny zegar — do tej sesji czas istniał wyłącznie w rundach walki.**
`Campaign.gameTime` to **minuty od epoki, liczone w UTC** (nie `DateTime`: strefa maszyny nie ma
nic wspólnego z porą dnia w Night City), start to **1 stycznia 2045, 08:00**. Datę i godzinę
widzi cały stół w górnym pasku; MG klika chip i dostaje okno z czterema skokami
(**+10 min, +1 h, do rana, +1 dzień**) oraz **ustawieniem daty wprost** — jedyną drogą, którą da
się zegar cofnąć. Skok jedzie **identyfikatorem, nie liczbą minut**, i zostawia publiczną kartę
czatu (rodzaj `time`). **Zegar podpowiada, nie rządzi:** przekroczenie pierwszego dnia miesiąca
zapala kropkę przy zegarze i sekcję z gotowym „Rozlicz", skok o dobę podsuwa listę rannych
z guzikiem „Odpoczynek" — **żadne z tego nie dzieje się samo**. Wpis dziennika niesie odtąd datę
świata obok realnej (`JournalEntry.worldDate`, stemplowana przez serwer przy powstaniu wpisu).
**Gracz nie widzi tarczy zegara** — dostaje „15 marca 2045 · rano", bo godzina obiecywałaby
dokładność, której skok-na-kliknięcie nie dotrzyma; karta czatu traci minuty dla wszystkich.
Osiem umów kodu i osiem pułapek w indeksach niżej.

**Przy tym etapie wyszła klasa błędów, która przeżyła dwa etapy: `visibleTo` w `chat-io.ts` jest
BIAŁĄ LISTĄ rodzajów czatu.** Wiersza, którego na niej nie ma, historia nie zwraca — dociera
rozgłoszeniem na żywo i **znika przy pierwszym przeładowaniu**, a widzi go wyłącznie **autor**
(przez `{ authorId: user.id }`), więc z jednego konta wygląda na sprawny. Tak siedziały dwa
błędy naraz: `time` (37) i **`recovery` (30b)** — obie karty opisane w kodzie jako publiczne.
Naprawione, z dwoma testami patrzącymi **oczami gracza**. Przy okazji: **cztery rozgłoszenia
rysowały `seq`, a klient go nie konsumował** (`compendium:upsert`, `compendium:delete`,
`shop:tier`, `time:set`) — każde takie zdarzenie robiło lukę i zbędny `state:request` całemu
stołowi. Też naprawione. **Nowy rodzaj wiersza czatu ma odtąd PIĘĆ miejsc, nie cztery.**

**Mapa umie od 05.09 trzy rzeczy, których nie umiała przez trzydzieści cztery etapy:** wskazać
palcem (**`Alt`+klik = ping**, `Alt+Shift` u MG przyciąga wszystkim widok), wziąć **wiele figur
naraz** (**`Shift`+przeciągnięcie** = ramka, `Shift`+klik dokłada, **`Ctrl+A`** bierze wszystkie
sterowalne) i **skopiować figurę** (**`Alt`+przeciągnięcie**, „Ganger" → „Ganger 2"). Ramka
i `Ctrl+A` biorą **wyłącznie figury, którymi ten widz może sterować** — u gracza własne, u MG
wszystkie. Pasek operacji staje u dołu mapy **od dwóch figur**: ukryj/pokaż, naklejki, duplikuj,
do walki, kosz z pytaniem. **`Delete` figur nadal nie dotyka** i to zostaje. **Ruch grupowy
działa poza walką, w walce nie** (budżet metrów z 14c jest per figura). Atrapa `gm:ping`
z etapu 03 wreszcie zniknęła. Osiem umów kodu i cztery pułapki w indeksach niżej.

**Kopie zapasowe istnieją od 05.09 — do tej sesji cała kampania stała na jednym pliku
`packages/server/dev.db`.** Snapshot powstaje przy **starcie serwera i co godzinę** (`VACUUM INTO`,
bez zatrzymywania stołu), zostaje **24 ostatnich i 14 dób wstecz**, a `uploads/` idą do każdej
kopii **twardym dowiązaniem** — więc trzydzieści osiem samowystarczalnych kopii kosztuje 14 MB
grafik raz. Przywracanie **nie ma guzika i mieć nie będzie**: `pnpm --filter @vtt/server restore`
przy zatrzymanym serwerze, z kopią stanu sprzed przywrócenia. Doszła zakładka MG **„Kopie"**
(lista kopii, zrzut kampanii z przełącznikiem czatu, eksport i import karty oraz sceny).
**Uwaga na nazwę: „backup" w tym repo znaczy Zdolność Wsparcie z 30c** — kopie to `snapshot`
i `archive`. Wyszedł przy tym **jeden błąd**: polski znak w nazwie pliku wywracał pobieranie
błędem 500. Osiem umów kodu i cztery pułapki w indeksach niżej.

## Drobiazgi wyprowadzone razem z akapitami

**Import kompendium z 01.09.2026** dołożył plik `attachments.json` (osiem wpisów) i dwie kolumny
magazynków dziesięciu typom broni. Sama uwaga „`data/private/cpred/compendium/` bywa starsze niż
parser" została w `POSTEP.md`, bo obowiązuje nadal; ta liczba jest już tylko historią importu.
