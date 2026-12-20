# Zamknięte zaległości — archiwum

Pozycje, które **przeszły** z sekcji „Otwarte zaległości" w `POSTEP.md`: naprawione błędy
i odklikane ścieżki, każda z diagnozą i opisem naprawy. Przeniesione tu 2026-08-22, żeby
`POSTEP.md` (czytany w całości na starcie każdej sesji) wrócił do rozmiaru, w którym da się
go czytać.

**Tego pliku nie czyta się rutynowo.** Sięgaj po niego, gdy szukasz, _jak_ coś naprawiono,
albo gdy chcesz sprawdzić, czy pozycja, która wygląda na nową, nie jest wracającą starą.
Treść wpisów jest niezmieniona — łącznie z datami i odsyłaczami do notatek sesji.

## Zamknięte 2026-12-20 (zaległości, sesja czwarta)

**20.12.2026 — „podejdź sam” dla reszty rzeczy na wyciągnięcie ręki (decyzja MG).** Od 20.12 klik w drzwi,
okno albo bramę z daleka prowadzi postać pod otwór i dopiero wtedy go otwiera (umowa na górze `mapa`).
Reszta dalej odmawia i każe podejść: **pojemnik** (otwarcie i zamek), **handlarz** i „Wymiana” z postacią
(`OUT_OF_REACH`, „Podejdź bliżej”), **lekarz-NPC** (`CLINIC_OUT_OF_REACH`), **Medyk z Chirurgią**
(`CHROME_OUT_OF_REACH`, „🦾 Cyborgizacje…”), **technik / warsztat** (`REPAIR_SHOP_OUT_OF_REACH`), **dawka
narkotyku dla kogoś** (`DOSE_OUT_OF_REACH`), **Ustabilizowanie** (`STABILIZE_OUT_OF_REACH`) i **krawędź strefy**
przy rozbrajaniu. Każde ma przejść na ten sam wzór: cel przy figurze lub obiekcie, marsz `walkTo`, akcja po
zatwierdzonym lądowaniu; idzie **tylko zaznaczona postać**, nigdy zwierzę (decyzje MG z 20.12). Do ustalenia z MG przy każdym: co w turze walki (koszt ruchu jak przy drzwiach?).
**Zamknięte 20.12 (sesja czwarta):** wspólny zamiar marszu `LandingIntent` (klamka przeszła na niego) i
`MapRenderer.approachThen` z mostem `map/map-approach.ts`; podpięte menu gracza (pojemnik, „Wymiana”, Leczenie,
Cyborgizacje, Naprawa), „🛠 Rozbrój” w okienku strefy, dawka z karty i lista Ustabilizowania. W walce jak przy
drzwiach (decyzja MG z 20.12), pozycja menu ta sama (decyzja MG z 20.12). Umowa na górze `mapa`, decyzje na górze
`decyzje-i-uproszczenia.md`, resztki w `zaleglosci.md` (20.12).

## Zamknięte 2026-12-16 (zaległości, sesja czwarta)

**Smuga strzału z furgonu — nie do odtworzenia.** Trzy strzały Kamienia z furgonu w Koleinę w kombi na instancji E2E
(MG w Chromium, klatki co ~30 ms): punkty `fx:play` równe środkom figur w bazie i w sklepie klienta, smuga idzie
prosto do celu. Przyczyny z 21.11 nie ustalono; jeśli wróci, zapisz ramkę `fx:play` i położenia obu figur.
**„Cel za szybą”:** pytanie pada przy wyborze celu, przed kubkiem, i gaśnie z turą (umowa na górze `atak`).
**Kubek i ciemność (83f):** kubek ataku nie pokazywał dotąd żadnej sumy; teraz pokazuje ją razem z karą za ciemność.
**Drobiazgi Ról (71h):** karta obrażeń mówi, że Redukcja Solo już poszła, karta Rockera niesie „prośba: „…””,
a odliczanie Wsparcia stoi na pasie kolejki. Przy okazji: cios zatrzymany przez pancerz nie zużywa już Redukcji.

Pierwotny wpis z 21.11:

**21.11.2026 — drobiazgi z rozegrania „Reklamacji” (72g1).** (1) Smuga strzału Kamienia
z furgonu do kombi (R1, MG w Chromium) poleciała w górę mapy, a nie w cel — trafienie policzone
dobrze, zła tylko animacja; sprawdzić, czy smuga bierze położenie z przed przesunięcia kadru.
(2) „Cel za szybą”: przy strzale w figurę za kuloodporną szybą pierwsze potrząśnięcie kubkiem
otwiera okienko wyboru zamiast rzutu, a okienko zostaje otwarte po „Kończę turę” i wisi w następnej
turze gracza. ~~(3) „Po ruchu” mierzy do najbliższego wrogiego auta, także z tyłu~~ — MG 21.11 (72g2):
zostaje najbliższe, inny cel gracz ustawia trwałym celem `T`. (4) Gracz po wejściu do gry ma kadr
tak przybliżony, że furgon 8 m przed kombi jest poza ekranem — trzeba oddalić kółkiem (kadr bez
zmian od decyzji MG z 06.11, tylko do oceny przy stole).

## Zamknięte 2026-12-16 (zaległości)

**Diagnoza `t84` krok 4 (zmierzone w Firefoksie i Chromium):** kolejka się nie zacinała. Percepcja Kowala wypadała
czasem z dorzutem, a dorzut to dwie fale kości i pauza — 9–13 s, w których czekało wszystko, co przyszło po rzucie.
Pierwszy rzut w Firefoksie tracił jeszcze ~2 s na wczytanie kości, a wspólny limit 10 s potrafił uciąć drugą falę.
**Naprawa:** ustawienia MG omijają kolejkę (`onDial`, poziom sklepu u gracza po ~10 ms zamiast 5–13 s), kości
wczytują się zawczasu, limit liczy się na falę, schowana karta nie czeka. Umowy na górze `kosci`.

**13.12.2026 — `t84-chrom-zakupy` krok 4 padł dwa razy na siedem przebiegów, przyczyna częściowo znana.**
Po `shop:tier 1` od MG panel Kompendium Marka przez 10 s dalej pokazuje „Sklep: Zawodowe” (poziom 2).
Artefakty drugiego razu: `.e2e/zachowane/t84-krok4-1312`. **Obalone:** katalog nie nadpisuje poziomu — ramka
`tier:1` doszła (16:40:00.456) i do końca testu nic po niej nie przyszło. **Nowe przypuszczenie, niesprawdzone:**
32 ms wcześniej doszedł rzut Percepcji Kowala (test przestawia go tam, skąd zauważa wieżyczkę), a `shop:tier`
idzie przez `onPresented`, więc czeka, aż skończy się animacja kości (`roll-presentation.ts`). Nie wiadomo,
dlaczego czekał ponad 10 s. (16.12: w `t79-k19b` karta Firefoksa czekała 12 s za trzema rzutami, po czym ruszyła
sama — limit 10 s liczy się na rzut, więc kilka rzutów z rzędu sumuje czekanie.) Jeśli kolejka potrafi tak stanąć, gracz przy stole widzi wtedy stary stan wszystkiego,
co przez nią idzie — zacznij od zmierzenia `hold()` w Firefoksie.

**18.11.2026 — z drugiego rozegrania Ról (71h), trzy drobiazgi.** (1) Partia farmaceutyków i targ rzucały bez kubka,
więc bez Szczęścia — decyzja MG: oba kubkiem (`own-check-cup.ts`). (2) Kwaterunek Korpo nie przestawiał
Zakwaterowania — decyzja MG: podpowiedź z przyciskiem, bez automatu (`cpredHousingOffers`). (3) „HR szuka…” ok. 10 s —
to czas własnej kości tego rzutu, nie serwera; skrócił się o wczytywanie kości.

## Zamknięte 2026-12-16, decyzją MG

MG: ma iść Cyberinżynierią. Zmienione we wszystkich trzech miejscach — wybór robi `cpredArmorRepairSkillId` (`repair.ts`).

**16.12.2026 — naprawa Pancerza podskórnego i Splotu skórnego idzie Podstawowymi naprawami, a Ulepszanie już
Cyberinżynierią.** Podręcznik daje naprawę cyborgizacji Cyberinżynierii (s. 140). Zmiana dotyka zwykłej naprawy,
Prowizorki i płatnej naprawy u NPC-a (`CPRED_ARMOR_REPAIR_SKILL_ID` w `repair-work.ts`, `rolls.ts`,
`repairshop.ts`, `RepairWork.tsx`) — do słowa MG, bo przegląd z 16.12 obejmował samo Ulepszanie.

## Zamknięte 2026-12-13, wdrożeniem na VPS (`eb4fe415`)

Pliki wgrane przed restartem, sumy MD5 zgodne z PC, migracja przeszła.

**13.12.2026 — wdrożenie: migracja `20261213120000_merchant_animals` (etap 87).**
Jedzie sama z `./deploy.sh`. „Klinika weterynaryjna” wstawiona wcześniej nie ma sklepu ze zwierzęciem —
MG klika przy niej „Resetuj”.

**13.12.2026 — wdrożenie: `weapons-gunmas.json` na VPS (etap 85).**
Nowy plik z Mustang Arms ARS-5 — przy wdrożeniu skopiować do
`/opt/docker-apps/vtt-data/private/cpred/compendium/`. Bez niego brakuje tylko tej jednej broni;
reszta podziału jedzie z kodem.

**03.12.2026 — wdrożenie: `cyberware-icons.json` na VPS (etap 76b).**
`data/private/cpred/cyberware-icons.json` (przydział 96 wpisów do grup ikon `cw-*`) jest poza gitem.
Przy wdrożeniu skopiować na VPS do `/opt/docker-apps/vtt-data/private/cpred/` (obok `weapon-icons.json`) i
zrestartować serwer — bez niego wpisy rysują ikonę z pól (podstawa — część ciała, reszta — rodzina),
czyli np. Pazury jako dłoń, a nie ostrze.

**02.12.2026 — wdrożenie: `cyberware.json` z `limb`, czipami i parami na VPS (etap 76a).**
`data/private/cpred/compendium/cyberware.json` przeparsowany 02.12: `limb` przy kończynach,
`chip` przy czipach, `chipSockets: 1` i domyślne gniazdo Sprzęgu przy Gnieździe czipów,
`slotFamily: neuralware` przy Uchwycie podskórnym, `paired` przy wszczepach parowanych. Przy
wdrożeniu skopiować na VPS do `vtt-data/private/cpred/compendium/` **przed** restartem — stare
wiersze kart uzupełnia serwer przy starcie z tego pliku (`cyberware-backfill.ts`), a bez niego
Gniazda czipów zostaną za 0 gniazd.

**29.11.2026 — wdrożenie: `weapons.json` z wbudowanymi dodatkami na VPS.**
`data/private/cpred/compendium/weapons.json` ma od 29.11 `builtInAttachmentIds` przy 17 broniach
DLC i powiększony `magazine` przy wbudowanych magazynkach — przy wdrożeniu skopiować na VPS do
`vtt-data/private/cpred/compendium/`. Wiersze broni kupione wcześniej (np. Nomad .357) mają stary
`ammoMax`; poprawia go dopiero ręka MG albo ponowny zakup.

## Zamknięte 2026-12-12, po pełnym przebiegu E2E

**12.12.2026 — cztery wady testów z pełnego przebiegu E2E (nie błędy aplikacji).**
(1) `t4b` 4.9 i `t46a` 46a.11 zależą od losu: Rzeźnik „uciekł”, ale tylko ukryty — stoi dalej na „Knajpie”,
więc Iskra obok niego rzuca Percepcję kością spoza skryptu. Zauważony zakłada starcie (`COMBAT_PENDING`,
drużyna stoi), a sama kość 3D wstrzymuje karcie odpowiedzi serwera do 10 s (`MAX_ROLL_MS`), czyli tyle, ile
czeka `expect`. Lek: po ucieczce odstawić figury daleko albo je skasować. Czerwone T4b zabiera ze sobą T5a–T6b.
(2) `t2d-konta-mg` nie woła `cast.closeAll()` w `afterAll`, więc jego Admin przeżywa do `t9a-izolacja` i łapie
w konsoli `ERR_CONNECTION_REFUSED` przy restarcie instancji; osobno `t9a` jest zielony.
(3) `99-kubek/szczescie-ataku` (10.11) liczy sumę z kubka; rzut jest o 1 niższy, najpewniej przez karę −1 za
półmrok z 29.11, której podgląd kubka z założenia nie zna (wiersza kary nie widziano, ramki są ucięte).
(4) `99-zapomnij` czeka na wyszarzone „Zapomnij” przy wyłączonej pamięci, a od 14.11 przycisk czyści też Sieć
i zostaje aktywny. Poza tym `99-klinika`, `99-naprawa` i `99-pancerz` zostawiają zrzuty PNG w `packages/e2e`.

**Naprawa (12.12):** (1) `t4b` po końcu walki odstawia Rzeźnika i Cienia pod wschodnią krawędź (pętla
„przystanęła” usunięta), `t46a` odstawia Rzeźnika po 46a.5; (2) `t2d` woła `cast.closeAll()`; (3) test kubka
zapala światło i po każdym strzale odwołuje starcie (etap 82) — suma z kubka zgadza się z rzutem, więc −1
było karą za półmrok; (4) `99-zapomnij` oczekuje aktywnego przycisku, zrzuty idą do `.e2e/pomiary/ogledziny`.

## Zamknięte 2026-12-12, sesja zaległości

**12.12.2026 — migotanie `net-encounter.test.ts` (serwer).** „nieudane Maskowanie pod okiem Strażnika”
padło 2 razy na 10 uruchomień w izolacji; `cloakUntilFailed` rzuca losowymi kośćmi, bez skryptu. Dać
`VTT_DICE_SCRIPT` jak w `animal-brain.test.ts`.

**Zamknięte 12.12.2026 (zaległości).** To był błąd, nie kości Maskowania. Pech Kolca przy wykryciu oddaje Strażnikowi darmowy atak, ten kradnie Akcję Sieciową, a `netrun:ability` (i `netrun:leave`) liczyły limit Tury **bez** tego długu: kradzież nie działała na zdolności, okno gracza mówiło „nieudane”, a starcie się nie zakładało. Obie drogi płacą dziś przez `spendNetAction`, a rekord Maskowania pamięta limit swojej Tury (`maxTries`). Test ma skrypt kości i sprawdza właśnie ten układ — bez poprawki pada zawsze.

**12.12.2026 — `30-rozgrywka` rozjechała się z listopadowymi zmianami (sesja 83f).** Od zera na
Basalcie: T3a i T3b całe zielone (pierwszy raz od 11.12; podgląd :4173 nie padł), T4a do 4.4 włącznie
(4.2 naprawione: półmrok −1 i dłuższa animacja dorzutu). Dalej stare oczekiwania: **T4a #16** — MG
strzela Zbirem poza jego turą, rzut się nie pojawia (pewnie pasek „Poza zasadami”, niesprawdzone);
**T5b 5.4** od `po-T5a` — po etapie 70g wykrycie w Sieci samo zakłada walkę (niesprawdzone), więc
**5.6 i 5.10 `@llm` wciąż nieodpalone na Basalcie**. T6a od `po-T5` 13/13, T6b od `po-T6a` 17/17 (bez
kroków „punkt kontrolny”, żeby nie ruszyć starych punktów). Punkty `po-T3a` i `po-T3` są nowe z tego
przebiegu, kopia poprzednich: `.e2e/checkpoints-kopia-83f/`. Dalej czerwone z listy 11.12: `t45` (limit
3 min) i `t8c-ui` pływające okno. `pnpm lint` z korzenia wchodzi do `.e2e/` (11 tys. błędów zbudowanych
plików) — brakuje wpisu w `ignores`; w `t66g-sklep-piotrowny` jeden prawdziwy (twarda spacja).

**Zamknięte 12.12.2026 (zaległości).** Cały łańcuch T4a → T6b zielony na Basalcie (odcinkami od `po-T3`, `po-T4a`, `po-T4`, `po-T5a`, `po-T5`), ze wszystkimi `@llm`, także **5.6 i 5.10**. Produkt był w porządku, zmieniły się reguły stołu: pasek „Poza zasadami” (T4a #16), ciemność −4 i półmrok −1 oraz kaptur kurtki przy strzale w głowę (T4b, rana 29 zamiast 33 PW), drużyna idąca za aktywną sceną (T5a, T6a, T6b #44), starcie założone strzałem wieżyczki i okienko strefy (T5b). `t45` tak samo (drużyna na nowej scenie). **`t8c-ui` znalazł błąd:** okno puszczone poza oknem przeglądarki jeździło za kursorem (`window-placement.ts`). `pnpm lint` z korzenia czysty (`.e2e/**` w `ignores`, spacja w `t66g`). Punkty `po-T4a`, `po-T4`, `po-T5a` i `po-T5` są świeże; `po-T6a` i `po-T6` nietknięte.

**11.12.2026 — pełne E2E na Basalcie przerwane, 15 czerwonych bez związku z silnikiem (sesja 83a).**
Przebieg od zera ubił Claude Code przy ~846. teście (brak pamięci w systemie przy bezczynnej
sesji; Basalt ~10–12 GB): 692 ok, 15 x, 139 pominiętych. Z `@llm` przeszedł tylko asystent
zasad (`t8c-narracja`). Czerwone: **T3a #5** — `data/public/cpred/compendium/sample.json` ma od
79d2/79e2/79h1 wpisy `cyberware.cyberdek`, `czip-umiejetnosci`, `wysuwana-bron-biala`,
`wysuwana-tarcza` o id prawdziwego kompendium; **T3b start** — `ERR_CONNECTION_REFUSED` na :4173
przy restarcie z `po-T3a`, za nim cały łańcuch `30-rozgrywka` (wszystkie `@llm` T3b–T6b
nieodpalone); **46a.15 / 46c.7** — po zabiciu Pasera poza walką wisi starcie z etapu 82
(`COMBAT_LOCKED` zamiast `AMMO_CALIBRE_REQUIRED`); `t9a` konsola (odmowa proxy gniazda),
`t45` limit 3 min na `.player-move-issues`, `t8a` panel „Kopie” przewija się o 49 px, `t8c-ui`
pływające okno, `t8c-zdolnosci` Konfrontacja. **Do zrobienia:** pojedyncze powtórki, 46a/46c pod etap 82,
potem `30-rozgrywka` od `po-T3a` z gatewayem — tak bramka 83a dostanie `@llm` na Basalcie.
**Dopisane tego samego dnia:** #5 naprawiony w teście (przeciek poznaje się po wymyślonej treści
`description`, nie po id; plus warunek, że opisy w synchronizacji są) — sam przechodzi. Ale
`E2E_FROM=po-T3a pnpm test:e2e 30-rozgrywka` dwa razy z rzędu **bez Basalta i bez braku
pamięci** gubił `vite preview` (:4173) w trakcie T3a (`ERR_CONNECTION_REFUSED` na fontach w 3.8
kanarki, potem przy #5), a za nim padał start T3b i cały łańcuch (124 „did not run”). Serwer
(:3101) żył. To uprząż E2E, nie 83a: zacząć od tego, kto zamyka podgląd po restarcie z punktu
(`restoreCheckpoint` → `startInstance` w 3.8) i czy restart procesu roboczego Playwrighta po
porażce nie zabiera dzieci `launch` (`spawn` bez `detached`).
**Dopisane 11.12 (sesja 31):** 46c.7 naprawiony — chybiony granat z 46c.5 odskakiwał w figurę i zakładał starcie (etap 82), test rzuca dziś z wymuszonym trafieniem w puste pole i sprawdza brak starcia. 46a.15 (limit 2 min na „🤝 Wymiana…” w menu Marka) się nie powtórzył: 4 przebiegi 46a zielone; z etapem 82 nie ma związku (w 46a nikt nie atakuje). Przy powtórkach wyszedł i jest naprawiony migający 46a.11 — okno „Wymiana” nie przeliczało „Za daleko” po ruchu figury (błąd klienta).

**Zamknięte 12.12.2026 (zaległości).** Reszta listy: `t9a` i `t8a` (49 px w „Kopie”) przechodzą bez zmian — wtedy brakowało pamięci; Konfrontacja w `t8c-zdolnosci` miała za krótkie czekanie na dorzut Pecha. Podgląd :4173 w tej sesji nie padł ani razu, także po restartach z punktu. Jednego pełnego przebiegu całej suity nie było — zostaje jako krok przed wdrożeniem (`POSTEP.md`).

**24.11.2026 — kurtka z kapturem: oględziny ikony w Firefoksie.** Ikonę `armor-hood` oglądano
tylko w Chromium (Playwright): Firefox MCP nie wystartował (timeout, Firefox MG otwarty).
Pkt 1 (stare kopie kampanii) zamknięty 01.12 — `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 12.12.2026 (zaległości).** Obejrzane w **Firefoksie** (instancja E2E, Kompendium gracza, Kevlar): ikona stoi przy nazwie i przy „Zakładasz na — głowę i korpus”. Pojawia się ułamek sekundy po otwarciu wpisu (wczytanie maski).

**21.11.2026 — oględziny: wezwanie do Manewru chowa się u auta bez kontroli (poprawka po 72g2).** Zmiana klienta (`useManeuverCallNotice` w `ChaseVehicleMenu.tsx`, wiersz „MG wzywa” w `HudVehicle.tsx`) nieobejrzana. Najprościej na „Zastawie 2” kampanii MG, gdzie „Kombi drużyny” ma dalej w bazie `lostControl` + `maneuverCall`: gracz za kierownicą (Morte) nie może dostać paska; po „Oddaj kierowcy kontrolę” (menu auta MG) pasek wraca i „Wykonaj Manewr” rzuca. Oglądać gracza w Firefoksie.

**Zamknięte 12.12.2026 (zaległości).** Obejrzane w **Firefoksie** na scenie pościgu instancji E2E (auto z `lostControl` i `maneuverCall` naraz w bazie): bez kontroli paska nie ma, po „Oddaj kierowcy kontrolę” z menu MG wraca, „Wykonaj Manewr” rzuca. Konsola czysta.

**20.11.2026 — `48-poscig/t65-przeszkody` migocze: pusta mapa MG w pierwszym teście (72e).**
W przebiegu `--grep "T72e|T72b|T72c|T72d|T65e"` zaraz po buildzie test „MG wypuszcza barykadę
z palety…” padł na `clickWorld`: „E2E: the map is not on screen (no __vttE2E camera)” — u MG
sama siatka bez tła „Wiaduktu”, choć scena aktywna i widziana. `T65e` osobno zaraz potem 4/4.
Przy następnym czerwonym przebiegu obejrzeć `MG-ramki.txt` (czy `scene:view` przyszło przed
`scene:activate`) i dodać czekanie na kamerę w `beforeAll`, jeśli to wyścig wczytania tła.

**Zamknięte 12.12.2026 (zaległości).** Nieodtworzony: pięć przebiegów z rzędu 4/4, w tym pierwszy zaraz po buildzie. Jeśli wróci, najpierw `MG-ramki.txt` (kolejność `scene:view` i `scene:activate`).

**12.11.2026 — T5b po przebudowie okna Sieci (70a) niepuszczony do końca.** Spec przepięty na
kartę piętra i wyjścia (`.net-floor-card`, `.net-exit--down`), ale pierwszy krok wymaga
żywego AI Gatewaya — bez niego przeszły tylko asercje startowe (okno Oli na Pliku, położenie
okien). Do sprawdzenia z gatewayem: `E2E_FROM=po-T5a pnpm test:e2e 30-rozgrywka/t5b` — zjazd
do Kruka i na węzeł wyjściem „Niżej”, F5 w Sieci, strzał i „Wyłącz” wieżyczki z listy,
`tuckRunWindow(mg)` przy oknie MG z planem (680 px zwijane uchwytem do 280). `po-T5a` zapisany
na nowo 12.11 przez zielone T5a. **13.11 (70c):** krok 5.5 przepięty z listy urządzeń na pasek
„Oczy i urządzenia” (miniatura wieżyczki → „Wyłącz” na belce, kropka `[data-eye-state="off"]`)
— też niepuszczony, z tego samego powodu. **13.11 (70e):** w 5.4 MG zaznacza „Wstrzymaj obronę”
w oknie runu, zanim kliknie „Demon wykrywa intruza” — T5b gra obroną Sieci ręką MG, a automat
ma własny spec `47-siec/t70e`; też niepuszczone.

**Zamknięte 12.12.2026 (zaległości).** T5b 27/27 z żywym gatewayem: zjazd wyjściem „Niżej”, F5 w Sieci, strzał i „Wyłącz” wieżyczki z paska „Oczy i urządzenia”, hamulec obrony.

**12.12.2026 — Karta śrutu i wybuchu u gracza kłamie o pustym obszarze (znalezione przy oględzinach śrutu).** Gracz po trafieniu czytał „W stożku nikogo nie było”, po granacie „Wybuch nikogo nie dosięgnął”, a gdy mierzony cel był chybiony, a śrut trafił innego — „Pudło”.

**Zamknięte 12.12.2026 (zaległości).** `redactChatMessage` obcina listę celów do własnych figur widza i wysyłał pustą bez znaku, że jest obcięta. Kopia gracza ma teraz `ownOnly`, a stożek także `struck` (werdykt). Obejrzane w **Firefoksie**.

**07.11.2026 (piąta) — pkt 6: gniazdo znalezione Skanerem poza wzrokiem nie ma znacznika u gracza.**

**Zamknięte 12.12.2026 (zaległości, decyzja MG: znacznik w miejscu).** Przygaszona ikona z nazwą nad zasłoną, teren wokół zostaje zakryty; migracja `20261212100000_net_point_scanned`. E2E `47-siec/t26b-skaner-znacznik` (Ola w **Firefoksie**). Czeka na wdrożenie.

**18.11.2026 — rozegranie Ról (71h): w walce Prowizorki nie ma na belce.**

**Zamknięte 12.12.2026 (zaległości, decyzja MG: gdy jest co łatać).** Slot „Prowizorka: <sztuka>” w Akcjach Technika przy noszonym, startym pancerzu; klik ładuje kubek, Akcję bierze rzut. E2E `52-role/t71-technik` (Bartek w **Firefoksie**). Czeka na wdrożenie.

## Zamknięte 2026-12-10, sesja zaległości

**10.12.2026 — E2E `t8c-mapa` pada na kroku „Lombard: … aktywacja przenosi stół”.**
Na `po-T6` Marek po przeciągnięciu Kowala i Iskry na Lombard ma w magazynie figur po dwie sztuki (`['Iskra', 'Iskra', 'Kowal', 'Kowal']` zamiast `['Iskra', 'Kowal']`). Stan sprzed zmiany osłon (sprawdzone na `git stash` 10.12), więc to nie skutek osłon pod kursorem. Do zbadania: czy dubel to stara figura z punktu `po-T6` (drużyna idzie za aktywną sceną, `bringPartyToScene` z 29.11) plus nowa z przeciągnięcia, czy dwa `token:create`. Reszta suity za tym krokiem przez to nie biegnie.

**Zamknięte 10.12.2026 (zaległości).** Diagnoza: dubel to przeniesiona figura plus nowa z przeciągnięcia — od 29.11 `scene:activate` przenosi drużynę na nową aktywną scenę (`bringPartyToScene`), a spec po aktywacji przeciągał Kowala i Iskrę z „Postaci” MG. Spec przeciąga teraz przeniesione figury na pola (8,12) i (9,12). Dalej suita stanęła na dwóch błędach aplikacji, oba naprawione: (1) pole „Widoczna dla graczy” w karcie osłony było sterowane tylko stanem z serwera, więc po kliknięciu wracało na czas drogi do serwera (`hiddenDraft` w `SceneCardCover`); (2) karta obiektu MG zamykała się po ukryciu osłony, bo MG dostawał najpierw kopię dla graczy bez tej osłony — kopia ma teraz `gmCopyFollows`, a klient MG ją pomija (umowa na górze `mapa`). `t8c-mapa` **7/7** (10.12).

**24.11.2026 — `48-poscig` w pełnym przebiegu: kubek gracza „Inicjatywa +7” zamiast „Wyścig: …”.**
Cały `pnpm test:e2e packages/e2e/specs/48-poscig` padł trzy razy z rzędu na jednym teście Wyścigu
(raz `t72c` „Ola rzuca kubkiem…”, dwa razy `t72g` „runda 1: Wyścig…”): `.dice-cup-label` u gracza
(Firefox) trzyma kubek Inicjatywy z dołączenia do starcia, wezwanie Wyścigu go nie zastępuje.
Sam plik zwykle przechodzi (`t72c` 4/4, `t72g` 2 z 3). **Pada też bez zmian z 24.11** (sprawdzone na `233cd326`), więc to
stan sprzed dnia — podejrzenie: kolejność kubków, gdy przed walką gracz dostał już kubek Inicjatywy.

**Zamknięte 10.12.2026 (zaległości).** To ten sam błąd co wpis z 27.11 (nieaktualny kubek inicjatywy zasłania wezwanie do Wyścigu), naprawiony wtedy strażnikiem `initiative-cup.ts`; zamknięto wówczas tylko wpis z 27.11. Pełne `48-poscig` 10.12: **46/46** (Firefox + Chromium).

**15.11.2026 — drobiazgi UI z rozegrań Ról (71b), spoza listy bramki.** ~~(1) „Inicjatywa +0”
na kubku~~ i ~~(3) Ustabilizowanie figury „bez ran”~~ — zamknięte 18.11 (zaległości), czekają
na wdrożenie. (2) Klik w wiersz listy „Ustabilizuj” potrafi przełączyć belkę gracza na cudzą
figurę; odmowa mówi wtedy „Ten uczestnik nie ma karty postaci”, choć ma (zła figura, nie brak
karty) — przyczyny nie ustalono, do złapania w przeglądarce. Oglądane w Firefoksie (gracz)
i Chromium (MG), instancja E2E z `role-start`.

**Zamknięte 10.12.2026 (zaległości), pkt 2 nieodtworzony.** Tymczasowy spec z `po-T6` (Marek–Kowal w **Firefoksie**, ranny NPC obok): poza walką i w turze Kowala klik w nazwę wiersza, w brzeg wiersza i w „Ustabilizuj” zostawia belkę na Kowalu (`focusTokenId` bez zmian), kubek ładuje „Ustabilizowanie → Ranny”, odmowy brak. Formularz belki zamyka się przy zmianie figury (`CombatHud`, od 16f), więc odmowa „nie ma karty postaci” wymaga, żeby belka przeskoczyła wcześniej — jeśli wróci przy stole, nowy wpis z tym, co kliknięto przed listą.

**07.11.2026 (szósta) — pkt 29 z dokończenia „Po zamknięciu”: etykiety w biurze i gabinecie nachodzą na siebie, a po śmierci Kucharza licznik rund skoczył z 7 na 9.**

**Zamknięte 10.12.2026 (zaległości).** Etykiety: zrzut MG w **Firefoksie** pokazał cały rząd zbitych podpisów (Biurko, Konsola, Mały, Szafka, Kucharz, Stół, strefa straży). Decyzja MG: tylko wzorzec, bez zmian w rendererze. Przestawione wg grafiki (`scene.json`): Mały na dolne krzesło przy biurku (x17,9 / y8,7), Szafka na dolną, ciemną szafę (x20,5 / y8,5), Konsola monitoringu na półkę nad biurkiem (x19,2 / y6,5), Kucharz wyżej za stołem (y6,6). Zostaje „Stół 20/20” pod podpisem strefy straży i podpis Szafki na skraju pierścienia ukrytej kamery gabinetu. Dotyczy nowych kopii sceny — założona wcześniej zostaje, póki MG jej nie zresetuje. Licznik rund: nieodtworzony (decyzja MG — zamknąć); od 13.11 (70e) „Następna tura” MG wysyła widzianą turę, a serwer odmawia kroku z nieaktualnej (`TURN_MOVED_ON`), a przejęta wieżyczka gra dziś z tury netrunnera.

## Zamknięte 2026-12-09, sesja zaległości

**05.12.2026 — E2E `47-siec`: trzy testy padają także na czystym `main` (sprawdzone w 79h1).**
`t70c-dron-oczy` krok 2 (strzał drona — kubek nie daje rzutu w 20 s), `t70e-automat-lod` krok 1
(Iskra dwa razy w kolejce: `[Kruk 70e, Iskra, Iskra]`), `t70g-wykrycie-walka` krok 1 (kolejka
`[Kowal, Iskra, Iskra]` zamiast `[Iskra]`); dalsze kroki tych plików się nie uruchamiają (10).
Wspólny trop: druga figura Iskry / Kowal na scenie z punktu startowego Sieci — zacząć od tego,
na czym te pliki stają (`fixtures/siec.ts` `buildNetScene` stawia Iskrę, a punkt może ją już mieć).
Ostatni pełny zielony przebieg `47-siec` przed 79h1 nie jest zapisany. Przy pełnym `vitest`
serwera pod obciążeniem raz migotał też `net-encounter.test.ts` (Maskowanie, prawdziwe kości);
osobno i drugi pełny przebieg — zielone.

**Zamknięte 09.12.2026 (zaległości).** Diagnoza: od 29.11 `scene:activate` przenosi figury drużyny
na nową aktywną scenę (`bringPartyToScene`), a `buildNetScene` po aktywacji dokładał netrunnera
`token:create` — Iskra stała dwa razy, a Kowal wchodził do kolejki. Naprawa w fixture: przeniesione
figury postaci graczy schodzą, netrunner staje jak dawniej. Pełne `47-siec` **43/43** (09.12).
Pułapka na górze sekcji `testy`.

**05.12.2026 — 79g2: stan „wyłączone EMP” zostaje na karcie, gdy figurę z EMP skasowano.**
`empOff` zdejmuje `releaseEmpOffOfToken` przy rozesłaniu figury bez statusu `emp`; figura
skasowana (albo przeniesiona razem z kartą na inną kampanię) w trakcie minuty takiego rozesłania
nie ma, więc chrom karty zostaje wyłączony do następnego ruchu stanów jakiejkolwiek jej figury
(np. MG nada i zdejmie EMP na nowej figurze). Rzadkie; naprawa — to samo sprawdzenie
w `token:delete` dla karty usuwanej figury.

**Zamknięte 09.12.2026 (zaległości).** `token:delete` przy figurze z EMP (karta zostaje) woła
`releaseEmpOffOfCharacter` (`realtime/tokens.ts`, rdzeń wyjęty z `releaseEmpOffOfToken`): gdy żadna
inna figura karty nie nosi EMP, chrom wraca od razu. Przeniesienia karty na inną kampanię nie
ruszano (rzadsze, karta i tak jedzie paczką). Test: `ammo-effects.test.ts` › „skasowanie figury
z EMP oddaje chrom karty” (bez naprawy czerwony).

**04.12.2026 — rozegranie 79c1: dwie obserwacje spoza chromu i urwany opis w danych.**
(1) W zakładce „Walka” MG zmiana postawy statysty na „Wroga” w liście „Załóż starcie” założyła
od razu starcie z **całą** drużyną na scenie (Kowal, Iskra, 14 „Chromiarzy”…), choć zaznaczone
były dwie figury; lista przestawia też wiersze po każdym zaznaczeniu, więc klik trafia w sąsiedni
wiersz. Sprawdzić, czy to zamierzona „walka z zauważenia”, czy błąd listy. (2) Przycisk
„Zakończ walkę” w panelu MG po kliknięciu automatu nie zakończył starcia (może czeka na
`window.confirm`, którego Playwright nie widzi — sprawdzić przy ręce MG). (3) Obszar `dane`: opis
„Czip Umiejętności” w `data/private/cpred/compendium/cyberware.json` kończy się w pół zdania
(„… 500 ed (Kosztowny) lub”) — parser ucina akapit; sprawdzić `parse-manual.py` na s. 359.

**Zamknięte 09.12.2026 (zaległości).** (1) Zmiana postawy na „Wroga” zakładająca starcie z drużyną
to walka z zauważenia z etapu 56 (figurę widział ktoś z drużyny), nie błąd listy — opisuje ją dymek
przełącznika; zapisane w `decyzje-i-uproszczenia.md`. Przeskakiwanie wierszy było błędem: lista
sortowała się po postawie przy każdym rysunku. Teraz `settledDispositionOrder` (`disposition.ts`)
trzyma kolejność, póki lista jest otwarta; nowe figury wchodzą do swojej grupy postawy (obie listy
w `CombatPanel.tsx`; test `disposition.test.ts`). (2) „Zakończ walkę” działa — pyta paskiem „Koniec
walki” („Tak, zakończ / Anuluj”) u góry mapy, którego automat nie kliknął. Obie rzeczy obejrzane
w **Firefoksie** (MG, tymczasowy spec na instancji E2E, skasowany). (3) Parser: wiersz z dwiema
cenami („500 ed (Kosztowny) lub 1000 ed (B. kosztowny)”) zostawiał pierwszą w opisie;
`CYBERWARE_ALT_PRICE` w `parse-manual.py` ją wycina, cena wpisu zostaje 1000 ed (decyzja 59a).
Po przebudowie kompendium zmienił się tylko ten opis — **przy wdrożeniu `cyberware.json` na VPS**
(i tak w planie wdrożenia 79).

**03.12.2026 — `net-drone.test.ts` migocze na Kontroli (wyszło przy 77a).**
W pełnym przebiegu serwera 7 testów `przejęty dron i oczy urządzeń (etap 70c)` padło na
`netrun:ability failed: NET_HACK_FAILED`; osobno 3 × 10/10. Ta sama przyczyna co w pułapce z 14.11
(`net-scene.test.ts`, sekcja `testy`): naturalna 1 na k10 przegrywa Kontrolę mimo niskiego PT.
Naprawa jak tam — rzut Kontroli ze skryptu (`VTT_DICE_SCRIPT`, `scriptDice([9])`).

**Zamknięte 09.12.2026 (zaległości).** Kontrola ze skryptu kości (`scriptDice([9])`, plik skryptu
w `beforeAll`, jak `net-scene.test.ts`), pętla ponowień zniknęła — i tak nie działała, bo druga próba
dostaje `NET_HACK_FAILED` (jedna próba). Plik 3 × 10/10, pełny serwer 2044/2044.

**29.11.2026 — kolejka „Przed walką” zdradza koledze wroga, którego widzi tylko noktowizja (etap 75d).**
W rozegraniu „Fabryki dronów” starcie założone, gdy Iskra z cyberokiem zobaczyła Szerszenia
z 16 m, wpisało go do kolejki — i Marek (Kowal obok, w ciemności) czyta „Szerszeń patrolowy”
w pasie „Przed walką” i dostaje jego figurę w `combat:update`, choć na mapie go nie ma. To stara
reguła (kolejka filtruje tylko ukryte przez MG, nie „niewidziane przeze mnie”) i tak samo działa
z latarką jednego gracza, ale decyzja MG 3 z 29.11 („obraz noktowizji ma tylko posiadacz”) tu
przecieka. Decyzja MG: zostawić (drużyna wie, że jest walka i z kim) albo pokazywać koledze
uczestnika jako „?” do czasu, aż sam go zobaczy.

**Zamknięte 09.12.2026 — decyzja MG: zostawić.** Drużyna wie, że jest walka i z kim; wpis
w `decyzje-i-uproszczenia.md` („Zaległości zamknięte jako zamierzone”).

**28.11.2026 — podpowiedź „Droga jedzie” mówi, że „w walce droga i tak jedzie”, a nie jedzie.**
Przy wyłączonym przełączniku (`Scene.chaseRunning = false`) w walce bieżnia u klienta stoi
(`ChaseLayer.tick`), przeszkody nie dryfują (`chaseObstacleDriftSquares(…, running)`), a od 28.11
tak samo figury piesze i dym — zostaje tylko sztywne przesunięcie kadru. Albo poprawić podpowiedź
w `ChaseSetup.tsx`, albo w walce liczyć drogę bez względu na przełącznik — decyzja MG. Wyszło przy
oględzinach sceny „Zastaw” (miała przełącznik wyłączony).

**Zamknięte 09.12.2026 — decyzja MG: poprawić podpowiedź.** Zachowanie zostaje (wyłączona droga
stoi też w walce, przeskakuje tylko kadr), podpowiedź w `ChaseSetup.tsx` mówi to wprost.

## Zamknięte 2026-12-09, etap 79z

**05.12.2026 — E2E `t79-k01-k03-montaz` K03 pada stale (także na czystym `main` sprzed 79g2).**
`openClinic(jola, Iskra)`: po `place()` Iskry trzy kratki pod Doktor kamera Joli (Firefox) nie
centruje się na figurze — Iskra stoi na skraju widzenia, prawy klik w `centreOfFigure` trafia
w ciemność i `.context-menu` się nie otwiera (zrzut: zegar „15 marca 2045 · noc”). W 79g1 i 79f
K03 przechodził (79f: raz czerwony, powtórka zielona). Podejrzenie: `centreCamera` albo widzenie
nocą po przesunięciu figury; zacząć od `fixtures/chrom.ts` `openClinic` i `fixtures/table.ts`
`centreCamera`. W 79h2 (06.12) pełne `54-cyborgizacje`: znów tylko K03 czerwony, ten sam
`.context-menu`.

**Zamknięte 09.12.2026 (79z).** Diagnoza: to nie kamera ani noc, tylko kolejka prezentacji klienta —
`rollPresentation` wstrzymuje zdarzenia stołu (`token:move`, `token:sync`) do końca animacji rzutu,
a K03 przestawiał Iskrę i Jolę gniazdem MG tuż po rzutach K02 (Test montażu i UC Techskanera). Magazyn
figur Joli w chwili kliku miał stare pozycje i nie miał Iskry, więc prawy klik trafiał w puste płótno.
Naprawa w teście: `openClinic` czeka na `clientSeesFigure` (`fixtures/chrom.ts`) — figura Medyka u aktora
w miejscu z bazy. Pełne `54-cyborgizacje` 264/264 (09.12). Pułapka na górze sekcji `testy`.

## Zamknięte 2026-12-01, testy E2E i kopie kampanii sprzed kaptura

**28.11.2026 — `net-cameras.test.ts` migocze w pełnej suicie serwera (`NET_HACK_FAILED`).**
„po Kontroli netrunner widzi przez kamerę…” rzuca Kontrolę bez `VTT_DICE_SCRIPT` i ponawia do 6
razy, a po nieudanej próbie serwer odmawia kolejnej (`NET_HACK_FAILED`, reguła „jedna próba”) —
pięć testów pliku pada łańcuchem. Osobno 3/3 zielone; wyszło w sesji 66h2, kod 66h2 tego nie
dotyka. Do przepisania na skrypt kości (jak `chase-obstacles.test.ts`).

**Naprawa (01.12):** Kontrola idzie ze skryptu kości (`scriptDice([9])`, plik skryptu w `beforeAll`,
jak `net-scene.test.ts`), pętla ponowień zniknęła. Pełna suita serwera 1995/1995.

**26.11.2026 — `t71-nomada` NOM-01, `t71-solo` SOL-13, `t71-technik` TEC-02 czekają na dialog „Weź kubek”.**
Commit `60dcc3b6` (wezwanie MG ładuje Test prosto na kubek, bez dialogu) poprawił część specyfikacji,
ale te trzy dalej klikają `.dialog … „Weź kubek”` i kończą na limicie 120 s. Do przepisania na nowy
przebieg (kubek od razu z wezwania). Wyszło w szybkiej suicie z sesji etapu 74; kod 74 tego nie dotyka.

**Naprawa (01.12):** wspólny `calledTest` w `fixtures/role.ts` nie klika już okna „Weź kubek” —
po „Rzuć” czeka, aż `.dice-cup-label` pokaże `PT N`, i potrząsa kubkiem. `t71-nomada`, `t71-solo`
i `t71-technik` 32/32.

**26.11.2026 — `t9a` „konsola bez nowych błędów” w szybkiej suicie: zerwane gniazdo Firefoksa.**
MG (Firefox) zgłosił „connection … was interrupted while the page was loading” na `/socket.io/`
po przeładowaniu w trakcie testu; w osobnym przebiegu `t9a` tej samej sesji zielony w całości.
Filtr konsoli `t9a` nie zna tego zdania (`t9b` ma `socketDropped`) — dołożyć ten sam filtr.

**Naprawa (01.12):** zgłoszony przebieg to `t9a-konta` (MG w Firefoksie przechodzi na `/gm`
w trakcie ładowania, `ws://…/socket.io/… was interrupted`). Filtr `serverEndedSocket` działa
teraz dla każdego aktora, nie tylko „Bartek-Firefox”; `t9a-izolacja` ma filtr bez wymogu `ws://`
(łapie też long-polling). `t9a-konta` 7/7.

**26.11.2026 — `t9a` 9.7 „eksport kampanii MG-B bez niczego z A” czyta paczkę jak tekst.**
Test sprawdza `toContain('Ochroniarz Rezydencji')` na treści odpowiedzi eksportu, a od etapu
kopii (22.10, paczki ZIP) przychodzi ZIP (`manifest.json` + `data.json` w środku) — trzeba go
rozpakować przed szukaniem. Przez seryjny opis po nim nie biegną 9.2 „dwie sesje naraz”, konsola
i 9.7 kopia administratora. Stan sprzed sesji 26.11 (druga); tamta sesja poprawiła tylko 9.3
(`/api/archive/character` daje graczowi 404 od 57c — oczekiwanie testu było nieaktualne).

**Naprawa (01.12):** `readPackageBuffer` w `fixtures/archive.ts` (paczka prosto z `response.body()`),
test szuka w manifeście i `data.json`. Po drodze wyszły dwie inne przyczyny czerwieni: nowy MG po
rejestracji dostaje tablicę „Jak działa VTT” (etap 74), która zasłania „Utwórz” — spec zamyka ją
„Zaczynamy”; nagłówek „Zrzut całej kampanii” w „Kopiach” to dziś „Pobierz kopię” z przyciskiem
„Pobierz kampanię”. `t9a-izolacja` 14/14.

**24.11.2026 — kurtka z kapturem: kopia kampanii sprzed zasady i oględziny w Firefoksie.**
(1) Wczytanie kopii kampanii (`archive-campaign.ts`) z kartami sprzed 24.11 zostawia stare pary
pancerza (korpus + „(głowa)”) — migracja `armor-hood.ts` biegnie raz, przy starcie. Jeśli MG
wczytuje stare kopie, podpiąć `withHoodedArmor` pod import. (2) Ikonę `armor-hood` oglądano
tylko w Chromium (Playwright): Firefox MCP nie wystartował (timeout, Firefox MG otwarty).

**Naprawa pkt 1 (01.12):** `hoodArchiveCharacters` (`armor-hood.ts`) scala pary pancerza w kartach,
które weszły z paczki — kopia kampanii, cofnięcie do kopii (`campaign-rollback.ts`), karta i karty
graczy (`routes/archive.ts`) — **tylko gdy `manifest.exportedAt` jest sprzed 24.11**; w nowszej
paczce kurtka bez kaptura to wybór MG. Test `archive.test.ts` („kartę z paczki sprzed 24.11…”).
Pkt 2 (Firefox) zostaje w `zaleglosci.md`.

## Zamknięte 2026-11-29, mechanika noktowizji

**29.11.2026 — ciemność nie daje kary do ataku, więc noktowizor działa tylko w dymie.**
„Celownik noktowizyjny (podczerwień)” (dokładany i wbudowany, np. Gunmart Midnight Defender)
zeruje kary rodzaju `obscurement` (`attachmentIgnoresObscurement` → planer), ale kary takiego
rodzaju daje dziś wyłącznie dym (`cpredSmokeModifiers`). Ciemna scena („Dynamiczna”, światła)
niczego nie odejmuje strzelcowi, więc „ułatwia strzelanie w ciemności” nie ma czego ułatwiać.
Do zrobienia: kara za cel w ciemności z oświetlenia sceny (rodzaj `obscurement`), wtedy
noktowizor zadziała sam. Zgłoszone przez MG przy sprawdzaniu lunety na Midnight Defenderze.

**Naprawa (29.11, sesja siódma):** serwer dokłada do ataku „Cel w ciemności −4” / „Cel w półmroku −1”
(rodzaj `obscurement`, s. 130) z oświetlenia sceny w punkcie celu (`lightLevelForRules`,
`cpredDarknessModifiers`); noktowizor zeruje je istniejącą bramą planera, a od tej sesji także
cyberoko Widzenie w ciemności/podczerwieni/UV. Umowa na górze `atak`.

## Zamknięte 2026-11-27, E2E „Reklamacji” (walka o furgon)

**27.11.2026 — kubek inicjatywy gracza zostaje załadowany, gdy MG wpisze inicjatywę ręcznie, i zasłania wezwanie do Wyścigu (błąd; przyczyna migania `t72c` i `t72g-reklamacja`).**
Po `combat:start` `CombatBar.tsx` (efekt „Gracz rzuca inicjatywę sam”, ok. wiersza 322) ładuje
graczowi kubek inicjatywy, bo jego uczestnik ma `initiative === null`. MG wpisuje potem liczbę
(`combat:set-initiative`), ale `rollStore.initiative` nikt nie czyści, a w `DiceCup.tsx`
(`mode`, ok. wiersza 443) `initiative` wygrywa z `call` — wezwanie do Wyścigu (i każde inne)
nie pokazuje się, kubek stoi na „Inicjatywa +7”. Czy kubek zdąży się załadować przed wpisem MG,
zależy od kolejności zdarzeń: `t72c-wyscig` i `t72g-reklamacja` padają tak w ok. połowie
przebiegów (27.11: 2 z 4 razem, oba zielone osobno). Notatka sesji 26.11 (trzecia) przypisała to
cudzym zmianom w `DiceCup.tsx` — to nie one. Przy stole: gracz, któremu MG wpisał inicjatywę,
ma na kubku nieaktualny rzut, póki nie naciśnie `Esc`. Naprawa do decyzji MG: czyścić
`initiative` w kubku, gdy uczestnik z `pending.combatantId` dostanie liczbę (albo walka
zniknie), i test klienta na tę kolejność. Nowy `t72g-reklamacja-walka` omija to rzutem MG „Rzuć za: …”.

**Naprawa (27.11):** `initiative-cup.ts` — `initiativeCupStale` (rzut z `combatantId`, którego uczestnik
ma już liczbę, zniknął z kolejki albo walki nie ma) i `installInitiativeCupWatch` (subskrypcja
`useCombatStore` i `useRollStore`, wołana raz w `main.tsx`, nie w `CombatBar`, bo ten znika razem
z walką): zdejmuje z kubka sam `initiative`, inny ładunek zostaje. Test `initiative-cup.test.ts`
(7). Po naprawie `t72c-wyscig` + `t72g-reklamacja` 3 z 3 zielone, `48-poscig` 46/46.

## Zamknięte 2026-11-21, etap 72g2 (sprzątanie pościgu)

**Okno „Pościg” zasłaniało panel decyzji — naprawione.** Decyzja MG (21.11, 72g2): okno staje
przy pierwszym otwarciu przy lewej krawędzi mapy, za lewą belką i pod paskiem narzędzi
(`ChaseWindow.tsx`, `useWindowPlacement('chase', …)`: `x` = prawa krawędź `.hud-rail` + 16,
`y` = 176), więc prawy górny róg zostaje panelowi decyzji. Okno raz przesunięte przez MG pamięta
swoje miejsce (stara pozycja w przeglądarce MG zostaje, dopóki jej nie przesunie). Wpis
w chwili zamknięcia:

**21.11.2026 — okno „Pościg” w domyślnym miejscu zasłania panel decyzji (72f3).** Okno staje
przy prawej krawędzi (`x = szerokość − 560`, `y = 120`), a panel decyzji siedzi w prawym górnym
rogu mapy — pytanie planu rund wyskakuje pod oknem (widać z niego lewą połowę). Wiersz „pyta
teraz” w oknie ma te same przyciski, a okno da się przesunąć, więc nic nie blokuje. Do decyzji
MG przy 72g: inne domyślne miejsce okna albo panel nad oknem.

**Oględziny starego modelu jazdy — zdezaktualizowane etapem 72.** Trzy wpisy opisywały oględziny
dryfu, tempa, pędu i czterech dróg kreatora, których od etapu 72 (72a–72b1, sprzątanie 72g2)
już nie ma: jazda to prędkość i pasy (`realtime/chase-drive.ts`), wbudowana droga jest jedna
(Neonowa ulica), a stojące auto przed zderzakiem zakłada `startChaseRound`. Migracje z tych
wpisów (`20261103210000_chase_vehicle_blocking`, `20261105180000_chase_vehicle_momentum`) stoją
na liście migracji w `POSTEP.md` i wjadą z `./deploy.sh`. Treść wpisów w chwili zamknięcia:

**05.11.2026 — rama pościgu i auto bez kierowcy: wdrożenie (migracja
`20261105180000_chase_vehicle_momentum`) i oględziny przy stole.** Oglądane w Firefoksie i Chromium
na `dev.db`: bez kierowcy Wozu droga stoi u MG i graczy, rusza po siadaniu za kierownicę, menu
auta „bez dryfu · bez kierowcy — stoi”; w dogrywce furgon bez Wolta miał pęd 20 → 10 (dryf −7,5)
i wjechał w barykadę jako wrak. Luka ze stanem kierowcy zamknięta 05.11
(trzecia sesja, `archiwum/zamkniete-zaleglosci.md`). E2E `48-poscig` puszczone 06.11 (szósta
sesja): `t65-przeszkody` dostosowany (kolczatkę bierze auto z kurierem, bo puste stoi), 8/8.

**03.11.2026 — kreator pościgu: oględziny przy stole, wdrożenie.** Od 06.11 stały E2E
`48-poscig/t65-kreator` (MG w Firefoksie, gracz w Chromium; wpis w archiwum). Przy stole: „Utwórz → Pościg” — kreator, każda z czterech dróg
w kafelku i na mapie (czy przewija się bez szwu na żywo i czy wygląd pasuje do stołu), „Wgraj
własną mapę”, przeciągnięcie obu krawędzi pasa w kroku „Droga”, „Na drogę” dla trzech aut
(nie lądują na sobie), „Pełna edycja sceny…” otwiera zakładkę „Pościg”. Na VPS pliki
`/art/roads/*.webp` jadą w obrazie klienta (bez migracji).

**03.11.2026 — przegląd mechanik pościgu: wdrożenie (migracja
`20261103210000_chase_vehicle_blocking`) i resztka oględzin.** Stojące auto NPC-a przed autem
gracza, „Za kierowcę” w menu MG i słaby kierowca z Nitro obejrzane 07.11 (Ola w Firefoksie,
wpis w archiwum). **Nie widziane w przeglądarce:** wrak (PUK 0) dryfujący przed zderzak — sprawdza
go `chase-review.test.ts`.

## Zamknięte 2026-11-21, etap 72g1 (wzorce 66c i 66d skasowane)

MG skasował oba wzorce jako testowe i niezweryfikowane; ich miejsce zajęła scena „Reklamacja” w nowym
modelu jazdy (`etap-72g-reklamacja.md`). Treść wpisów w chwili zamknięcia:

**06.11.2026 — „Zastaw” (66d): stół MG i wdrożenie.** Rozegrany 06.11 (piąta sesja): pościg
skończył się w rundzie 3 przez trzy tarany w jednej turze — od 06.11 (szósta sesja, decyzja MG)
jeden taran na turę, wpis w archiwum. Zostaje do oceny przy stole propozycja 2 z „Wniosków
z balansu” w `etap-66d-zastaw.md`: Śrubka dostaje Ranę ze skryptowego auta cywilnego w R2, zanim
gracze coś wybiorą (auto cywilne na pasie kombi zamiast furgonu?). Bez migracji.

**04.11.2026 — „Ostatni zjazd” (66c): przebieg przy stole i wdrożenie.** Technicznie przejechany
specem oględzin (MG w Chromium, Marek i Ola w Firefoksie, `data/private`), a 04.11 (czwarta
sesja) rozegrany w przeglądarce 7 rund na `dev.db` — wynik balansu w pliku etapu
(„Rozegranie w przeglądarce”). Decyzje balansu MG wprowadzone we wzorcu tego samego dnia (Rydwan
bez karabinu, pistolet w schowku Wozu, NPC-e celniejsi). Zostaje dla MG: balans przy
prawdziwym stole, wygląd podpisów i portrety. Na VPS
wzorzec jedzie z repo (bez migracji); kopie skasowanego „Pościgu na wiadukcie” w kampaniach na
VPS — nie sprawdzone (zostaną bez tła). Reguła „załoga auta poza pościgiem” (umowa na górze
`mapa`) dotyczy też aut, które odpadły w zwykłym pościgu — warto rzucić okiem przy stole, czy
nikogo nie dziwi, że załoga znika razem z autem.

## Zamknięte 2026-11-20, etap 72f1 (kreator pościgu)

**18.11.2026 — `48-poscig/t65-kreator` pada stale: „＋ Dodaj pojazd” w kroku „Auta” jest
wyszarzony (test „dwa wozy z katalogu stają „Na drogę” obok siebie”, 120 s czekania na
przycisk).** Wyszło w pełnej suicie `@szybkie` w 71h1 i w osobnym przebiegu; zmiany 71h1 kreatora
pościgu nie dotykały. **Do etapu 72 (72f przebudowuje kreator — uwaga MG z 18.11)**, nie
naprawiane osobno. Ten sam przebieg: T9a „konsola bez nowych błędów” raz złapał dwa błędy
WebSocketu, w powtórce zielony (migotanie).

**Naprawione 20.11 (72f1):** spec był nieaktualny, nie kreator — od 10.11 galeria „＋ Dodaj
pojazd” niczego nie wybiera z góry (zlecenie MG: dawna lista podsuwała Aerozep), więc przycisk
czeka na klik w model. `t65-kreator` najpierw wybiera model (kafel galerii albo „Inne
z podręcznika”), potem dodaje; przy okazji sprawdza nowe pola kroku „Droga” (pasy, prędkość
startowa, rola) i zamiar w kroku „Auta”. Pełnej suity `@szybkie` (i T9a) w 72f1 nie puszczano — tylko `48-poscig`.

## Zamknięte 2026-11-18, czwarta sesja („wykonaj kilka zaległości”, bez migracji)

- **15.11 pkt 1 — kubek pisze „Inicjatywa +0” zaraz po wejściu gracza do gry (powtórzone 18.11,
  Odznaka).** Diagnoza: `CombatBar` ładował kubek z modyfikatorem policzonym w chwili
  załadowania (`initiativeModifierOf`), a automatyczne załadowanie po dopisaniu do walki
  przychodzi często przed kartą postaci — brak karty dawał 0 i liczba zostawała na kubku do
  rzutu. Serwer liczył dobrze. Naprawa: `PendingInitiative` niesie `tokenId` zamiast liczby,
  `DiceCup` liczy modyfikator z karty przy każdym rysowaniu (`initiativeCupModifier`); póki karta
  jest w drodze, kubek pisze samo „Inicjatywa”, statysta bez karty — „+0” jak na serwerze.
- **15.11 pkt 3 — Ustabilizowanie wolno rzucić na figurę „bez ran”.** Lista podsuwała figurę
  z plakietką „BEZ RAN”, kubek rzucał, a sukces nic nie zmieniał. Naprawa: `StabilizeTargetList`
  pomija figury, o których wiadomo, że są bez ran (cudze „nie wiadomo” zostaje), pusta lista
  mówi „Nikt na wyciągnięcie ręki nie jest ranny…”; serwer odmawia `STABILIZE_NOT_WOUNDED`
  („Ta figura nie jest ranna — nie ma czego stabilizować.”), test w `recovery.test.ts`.
- **18.11 (71h) — „Komu:” przy dawce ma „sobie” i własną postać.** Naprawa: lista figur
  w `DosesPanel` (`CharacterSheet.tsx`) pomija figury tej karty.
- **14.11 — `walls.test.ts` zostawia zapis pamięci eksploracji po zamknięciu testu.** Diagnoza:
  zapis z timera `schedulePersist` szedł `void` po `app.close()`, gdy baza testu była już
  zwinięta (`P2021`, „Unhandled Errors” przy zielonej suicie). Naprawa:
  `flushExplorationWrites(prisma)` w `onClose` (`app.ts`, przed `$disconnect`) wysyła
  zaplanowane zapisy tej bazy od razu i czeka na te w locie; nieudany zapis idzie do
  `console.error`. Przy okazji zwykły restart serwera nie gubi ostatniej sekundy odkrytej mapy.

## Zamknięte 2026-11-18, etap 71h (zamknięcie weryfikacji Ról)

**15.11.2026 — `t8c-zdolnosci` klika „Dołóż wpis” w panelu Moto, a przycisk od 65a nazywa się
„Dołóż pojazd” / „Dołóż ulepszenie”.** Wyszło przy pisaniu `52-role/t71-nomada` (71b): w kliencie
nie ma już „Dołóż wpis”, więc test Moto w T8c nie przejdzie. Nie poprawiane w 71b — plan etapu 71
przepina T8c na test wieloklasowości w 71h; wtedy też tę etykietę.

**Naprawa (71h):** `t8c-zdolnosci` przepięty na test wieloklasowości (siedem paneli z rangami na
jednej karcie, próg Moto z rangi dawnej Roli, układ siatki #76 / #77): Moto klika „Dołóż pojazd”
i „Dołóż ulepszenie”; duplikaty pojedynczych Zdolności wypadły (są w `52-role/t71-*`), a #74
i #75 przeszły do `t71-korpo`.

## Zamknięte 2026-11-14, druga sesja („wykonaj kilka zaległości”, bez migracji)

- **14.11 pkt 1 — urządzenie przy krawędzi sceny ląduje pod oknem SIEĆ.** Diagnoza: kadr
  (`framePoint` z przesunięciem na wolny pas) przycinał `clamp` kamery do brzegów sceny, więc
  Sowa przy prawej krawędzi „Fabryki” zostawała pod oknem. Naprawa: `clearOfRunWindow`
  (`map-frame.ts`) zwraca też zapas po stronie okna (zasłonięta szerokość + pół wolnego pasa),
  `MapRenderer.setSideInsets` dokłada go do granicy kamery, a zamknięcie okna Sieci go zdejmuje
  (`releaseRunWindowInsets`). Test `map-frame.test.ts`; w przeglądarce nie oglądane.
- **14.11 pkt 4 — „Wykrycie — Kruk · Udane” brzmi jak „nie wykrył”.** Werdykt karty dotyczy
  rzutu netrunnera (wygrana = bez darmowego ataku). Naprawa: tytuł z `netDetectionPlan`
  „Wykrycie — Kruk: ucieczka przed darmowym atakiem”; testy `shared`, serwera i specy E2E
  (`t70e`, `t5b`) szukają nowego tytułu.
- **07.11 (piąta) pkt 11 — zauważenie przez kamerę daje MG tylko poufny wiersz czatu.**
  Diagnoza: `sneak:noticed` szedł u MG czarną informacją, która gaśnie po kilku sekundach.
  Naprawa: bursztynowy pasek z dzwonkiem „Skradanie — zauważony” stoi do „Rozumiem”
  (`notifyChoice` w `socket.ts`). W przeglądarce nie oglądane.
- **07.11 (piąta) pkt 12 — marsz w ciemności kończy się pod ścianą bez komunikatu.** Planer zna
  tylko to, co figura widzi, więc trasa jest ucięta (`WalkPlan.truncated`); poza turą figura
  ruszała bez słowa. Naprawa: `MarchState.blind`, a koniec takiego marszu mówi
  `WALK_BLIND_STOP_NOTE` („Postać nie widzi drogi do samego celu — staje najbliżej, jak się
  dało…”). W przeglądarce nie oglądane.
- **07.11 (piąta) pkt 13 — okno „Edycja tokenu” NPC-a z pełną kartą pokazuje „Umiejętność 0”
  i pancerz statysty.** Diagnoza: `statistQuick` czyta poziom broni z `statBlock.weaponSkill`
  (pełna karta ma go w wierszu Umiejętności), a zmiana broni czy OB dopisałaby wiersze statysty
  obok prawdziwych. Naprawa: `cpredStatistQuickFits` (`shared`); przy pełnej karcie okno
  pokazuje zdanie i „📄 Otwórz kartę”, PW z paska zapisują się jak dotąd. Test w
  `statist.test.ts`; oglądane w **Firefoksie** (Playwright MCP, `dev.db`, MG, Hak ze „Zastawu”).
- **07.11 (piąta) pkt 14 — „Przeciwnicy pokonani” i „Koniec walki” naraz po ✕.** Naprawa: póki
  wisi pytanie „Koniec walki”, pasek „Przeciwnicy pokonani” ustępuje (`useFoesDefeatedNotice`).
  W przeglądarce nie oglądane.

## Zamknięte 2026-11-14 („wykonaj kilka zaległości”, bez migracji)

- **14.11 pkt 2 — „ODMOWA” na belce przejętego urządzenia zaraz po udanym strzale.** Diagnoza:
  `operatedTurnRefusal` łączy odmowę tury netrunnera ze stanem aktywacji (`spent`,
  `node-used`), a całość szła do `HudContext.refusal`, czyli na czerwone pole `.hud-refusal`.
  Naprawa: `operatedRailRefusal` (`net-operated.ts`) przepuszcza na pole tylko odmowę tury;
  stan aktywacji mówi wiersz „przez: … · czynność wykonana” pod portretem, a kafle broni,
  „Obróć”, „Wyłącz” i „Ruch” gasną dalej pełną odmową (dron po strzale jedzie). Test
  `hud-refusal.test.ts`; w przeglądarce nie oglądane.
- **14.11 pkt 3 — okienko strefy przy obszarze straży nie mówi, że tam się strzela.** Naprawa:
  `zoneGuardNote` (`zone-ask.ts`) czyta `defenseKind` wpisu katalogu (`emplacement` / `drone`)
  — gracz ma wpis i tak, figura obszaru (`tokenId`) zostaje u MG — i okienko pisze pod nazwą
  „Obszar straży wieżyczki / drona — strzela do każdego, kto tu wejdzie.” (`.zone-ask-note`,
  bursztyn). Test `zone-ask.test.ts`; w przeglądarce nie oglądane.
- **14.11 pkt 5 — łup z wyłączonego drona „Przy ciele” i „Ciało przeszukuje się od ręki”.**
  Naprawa: `exchange:counterparts` dopisuje do pozycji łupu `device: true`, gdy figura jest
  urządzeniem którejś Architektury (`netDevicesOfToken` — także zniszczona wieżyczka), a
  `LootPane` pisze „W urządzeniu: …” i „Unieszkodliwione urządzenie przeszukuje się od ręki”.
  W przeglądarce nie oglądane.
- **07.11 (piąta) pkt 7 — tekst przycisków karty po najechaniu w kolorze tła; „Postać nie ma
  pojazdu” czerwone na czerwonym.** Diagnoza: ogólna reguła „czerwony napis przy najechaniu”
  (`.sheet-window :where(button…):hover`) ustawia kolor, a `.cp-add:hover` i `.cp-table
  .small-button:hover` dawały tylko czerwone tło. Naprawa: oba dostały `color: var(--cp-on-red)`;
  napisy sekcji „Pojazdy” leżące wprost na czerwonym panelu (zdanie o braku pojazdu, podpisy grup
  galerii MG, „Inne z podręcznika”, zdanie przy „Dodaj pojazd”) — `--cp-on-red-soft`. Oglądane
  w **Firefoksie** (tymczasowy spec na `po-T6` i Playwright MCP na `dev.db`, MG): „+ Broń
  z katalogu” i „Dobądź (Akcja)” białe na czerwonym.
- **07.11 (piąta) pkt 8 — „Dodaj za darmo” w Kompendium celuje w pierwszą postać drużyny.**
  Naprawa: bez ręcznego wyboru odbiorcą jest karta na wierzchu (`openSheets`, ostatnia otwarta
  z listy), dopiero potem pierwsza postać. Oglądane w Firefoksie: otwarta Iskra → „Iskra”
  (`po-T6`), otwarta Szew → „Szew” przy „Oględziny Stym” na początku listy (`dev.db`).
- **07.11 (szósta) pkt 25 — ta sama „Wróg w zasięgu wzroku” trzy razy naraz.** Diagnoza:
  zatrzymanie marszu szło w temacie `player-move` (żółte), odmowa następnego kliku (`token:walk`
  / `token:move`) w `move` (czerwone), skoku — w `action`. Naprawa: `noteCombatPending`
  (`walk-halt.ts`) — jedno zdanie, temat `move`, bursztyn, tytuł „Walka”; tak samo z
  `noteMove` i odmowy skoku, więc kolejne podmieniają pasek. Stan na pasku HUD („Walka jeszcze
  się nie zaczęła”) zostaje — to opis figury, nie komunikat. W przeglądarce nie oglądane.

## Zamknięte 2026-11-14, etap 70f (wzorce pod nowe reguły Sieci)

- **07.11 (szósta) — projekt do decyzji MG: przejęte urządzenie jako figura netrunnera.** Ocena
  z rozegrania „Po zamknięciu”: wieżyczka sterowana wyłącznie z okna Sieci (cel z listy, bez
  trybu ognia, dalej w inicjatywie jako wróg, po odłączeniu bez znaku). Zrealizowane etapem 70:
  Kontrola pożycza figury (70b — wieżyczka i kamera na mapie, strzał Wartością bojową z trybem
  ognia, tura przejętej figury pomijana, sekcja „Przejęte” w „Postaciach”; 70c — dron w ruchu,
  oczy, pasek, naklejka „Wyłączony”), a 70f przepisał oba wzorce pod sterowanie z mapy
  i rozegrał je w przeglądarce (notatka sesji 70f).
- **66e — balans przejętej wieżyczki przeciw Kucharzowi** (pojedynczo 2k6 przebijało OB 11 tylko
  przy 6+6). Wieżyczka ma karabin szturmowy (5k6, wpis podręcznika podaje go jako pierwszy)
  i Wartość bojową 14 z obszaru straży, Kucharz Kevlar (OB 7) zamiast lekkiej kurtki. Symulacja
  (pojedynczy strzał, ablacja, krytyki): Kucharz pada od samej wieżyczki w 4. rundzie w połowie
  przebiegów, w 6. w 9 na 10; sam zestrzeliwuje ją strzelbą w 4–5 rundach. Rozegrane w 70f: −14
  i −25 PW w dwóch rundach (skrypt kości). Notatka „Gabinet” mówi, że Kucharz może ostrzelać
  wieżyczkę.
- **66e (wdrożenie), pkt 3 — strzał przejętej wieżyczki tylko pojedynczy.** Od 70b strzela się
  z mapy, a tryb ognia wybiera szuflada na kaflu broni belki urządzenia.
- **66b (oględziny netrunnera), pkt 3 — wyłączony w Sieci dron bez znacznika na mapie.** 70c dało
  naklejkę „Wyłączony” (szara figura, bez tury, straży i oczu); 70f — naklejkę od założenia sceny
  ze wzorca (`refreshNetCameraSight` w `scene:from-template`), przeszukanie wyłączonej figury
  (`searchable` stanu `net-off`) i „⏻ Włącz / Wyłącz w Sieci” w menu MG figury.

## Zamknięte 2026-11-13, etap 70d (edycja mapy, strefy, Sieć ze sceny)

- **66e pkt 3 — 🔴 klik gracza w zauważoną strefę był marszem na nią bez pytania** (Iskra −10 PW
  na podłodze, którą widziała; rozbrojenie było tylko w menu prawego kliku). Mapa pyta teraz
  przed marszem (`MapRenderer.onWalkZoneAsk`): klik w strefę i marsz przez nią do punktu za nią
  otwierają przy kursorze okienko „Strefa na drodze” — „Wejdź mimo to”, „Rozbrój” (w zasięgu
  ręki) i u netrunnera trzymającego jej węzeł „Wyłącz / Włącz” (`ZoneAskMenu.tsx`,
  `zone-ask.ts`). Strefa, na której figura stoi, nie pyta. Testy: `zone-ask.test.ts`, E2E
  `t70d-edycja-straz-strefy` (krok 3). Czeka na wdrożenie.

## Zamknięte 2026-11-12, etap 70a (okno SIEĆ jednego piętra)

- **66e pkt 23 — podwójne wiersze akcji Sieci u netrunnera (jawny + „POUFNE”).** Stół dostaje
  skrót, netrunner i MG dodatkowo pełny wiersz — netrunner czytał oba. Pełny wiersz niesie teraz
  `action.shadows` z id skrótu, a `dropShadowedRows` (`chat-grouping.ts`) pomija skrót u gracza;
  MG zostaje przy obu. Test serwera w `netrun.test.ts`, klienta w `chat-grouping.test.ts`.
- **66e pkt 24 — jasnoniebieskie podpisy w oknie Sieci nieczytelne na beżu.** Ciało okna to
  ekran cyberdeka z własnym tłem i tuszem (`--net-screen`, `--net-text`, `--net-text-dim`),
  takim samym w dzień i w nocy; oglądane w Firefoksie i Chromium w obu motywach. Przy okazji
  nazwa postaci w nagłówku okna dostała tusz nagłówka (w dzień ginęła na czerwonej belce).

## Zamknięte 2026-11-07, ósma sesja („zrób kilka zaległości”)

Siedem punktów z dokończenia rozegrania „Po zamknięciu” (66e). Oglądane na instancji E2E
z `po-zamknieciu-przebieg2` (Iskra w Firefoksie, MG w Chromium) — szczegóły w
`etap-66e-po-zamknieciu.md` („Naprawy 07.11 (ósma sesja)”). Bez migracji; czekają na wdrożenie.

- **(szósta, 16) 🔴 Planer nie wyprowadzał figury z biura.** Diagnoza: planer gracza bierze brzeg
  wielokąta widoku za ścianę, a przy kilku wielokątach (kamery, wspólny widok) suma nie ma ścian
  na brzegu — krok z pola widzianego przez Iskrę na pole widziane przez kamerę szedł przez mur,
  serwer odmawiał. Na odtworzonym punkcie po odłączeniu klient miał 6 wielokątów, bo
  `refreshNetCameraSight` po restarcie serwera brał brak odcisku w pamięci za „bez kamer”.
  Naprawa: `sightStepTest` (`client/map/walk-sight.ts`) — krok i wyprostowany odcinek w jednym
  wielokącie; odcisk kamer bez wpisu zawsze przelicza widok. Test: `walk-sight.test.ts`.
- **(piąta, 5) 🟠 Slot pisał „pojedynczy” przy ogniu ciągłym.** Szuflada zapisywała tryb pod
  `weaponRowId`, kafel czytał pod `group.id` (`CombatHud.tsx`).
- **(szósta, 20) 🟠 Wrak osłony był celem kliku z bronią.** `shootCoverAt` pomija osłonę bez PW.
- **(szósta, 22) 🟡 Listy celów bez filtra.** Cel wieżyczki w Sieci bez pojemników, martwych
  i figur-urządzeń z przejętych węzłów; „Dołącz do walki” bez martwych.
- **(szósta, 26) 🟡 „(Korpus)” przy rzucie w osłonę.** `planDamageRoll` pisze „osłona”,
  „pojazd” albo „szyba”. Test: `rolls.test.ts`.
- **(szósta, 27) 🟡 „Wyłącz” przy podłodze rozbrojonej ręcznie.** `deviceViewsOf` dostaje
  urządzenia stref z `armed = false` (`disarmedZoneDevicesOf`) i wysyła je wyłączone, bez
  obsługi, z `disarmed: true`. Test: `netdevices.test.ts`.
- **(szósta, 28) 🟡 „EMP 1 · Dysocjacja” przy kamerach.** Plakietka na liście „Postacie” tylko
  przy utracie Człowieczeństwa (`humanityCurrent` < `humanityMax(stats)`).

## Zamknięte 2026-11-07, siódma sesja („zrób kilka zaległości”)

Sześć punktów z rozegrania „Po zamknięciu” (66e), zamkniętych w kodzie i testach (`shared`,
serwer). **Nie oglądane w przeglądarce** — sprawdzić przy wznowieniu przebiegu albo przy stole.
Bez migracji; czekają na wdrożenie.

- **(piąta, 1) 🔴 Zapis „Edycji tokenu” dopisywał NPC-owi pancerz statysty.** Diagnoza: okno
  zawsze wysyła `token:stat` z polami `statistQuick(karta)`, a ten odczyt jest stratny — Kevlar
  z wzorca wraca jako „Pancerz 7”, brak `statBlock` jako „Umiejętność 0”. `applyStatistQuick`
  pisał wszystko ślepo: wiersze statysty OB 7 na głowę i korpus obok Kevlaru i `weaponSkill: 0`.
  Naprawa: `applyStatistQuick` porównuje z `statistQuick(data)` i zostawia grupy, które wróciły
  bez zmian (blok, Umiejętności, broń, pancerz); pełny zapis został tylko zakładaniu karty
  (`writeStatistQuick`). Test: `statist.test.ts` („odesłane bez zmian pola…”).
- **(piąta, 2) 🔴 Percepcja w drodze zauważała przez ściany.** Diagnoza: `zonesNoticeDue`,
  `hiddenFiguresNoticeDue`, `spotHiddenZones` i `spotHiddenFigures` pytały tylko o 4 m.
  Naprawa: `rectSeenFrom` / `rectSeenAlongPath` (`shared/zones.ts`) z `fetchSightBlockers`
  (ściany i zamknięte drzwi) we wszystkich czterech miejscach. Test: `zones.test.ts` (shared).
- **(piąta, 4) 🟠 Strefa odpalała na NPC-ach i przy ręce MG** — decyzja MG wdrożona:
  `runZonesAfterMove` odpala systemy tylko, gdy ruszający jest kontrolerem figury;
  `runZonesAtTurnEnd` pomija figury bez kontrolera. Cztery testy `zones.test.ts` (serwer)
  wyzwalały system figurą NPC-a — chodzą teraz Kolcem (w teście windy MG stawia go przed
  windą, zdejmuje „Powalony” po ślizgawce i leczy).
- **(szósta, 15) 🔴 Ciało spoza siatki poza zasięgiem ręki.** Diagnoza: Mały na 17,3 / 6,8 pola,
  zasięg od środka do środka 2,6 m → 3 m z każdego wolnego pola. Naprawa:
  `reachMetresBetweenTokens` stawia figurę spoza siatki na najbliższym polu, na które zachodzi
  (scena z siatką; figury na siatce bez zmian). Test: `measure.test.ts`.
- **(szósta, 17) 🔴 „Węzeł użyty w tej Turze” nie gasł po zmianie rundy.** Diagnoza: `nodeUsed`
  liczone przy wysyłce, a nowa runda niczego nie wysyłała. Naprawa: `emitRunsOnRoundChange`
  z `applyTurnPointer` (zmiana rundy) i `combat:end`. Test: `netdevices.test.ts` (`netrun:sync`
  po nowej rundzie bez `nodeUsed`).
- **(szósta, 21) 🟠 Karta „Łup” pokazywała konto gracza.** Naprawa: `inventoryActorName`
  w przekazaniu, łupie, odpowiedzi na propozycję, pojemnikach i handlu — postać gracza, MG
  zostaje „MG”.

## Zamknięte 2026-11-07 („wykonaj zaległości”)

Oględziny tymczasowymi specami E2E (`99-ogledziny`, skasowane): MG w Chromium, Ola i Marek
w **Firefoksie**; zmiany klienta tej sesji obejrzane jeszcze raz z MG w Firefoksie.

**04.11.2026 (piąta sesja) — „Zostało” z oględzin pościgu i czatu — wszystko zamknięte.**

- Kolczatka po pierwszym aucie znika, a beton zostaje — stały `48-poscig/t65-przeszkody`
  (nowa asercja po kurierze), Firefox.
- Prawy klik gracza w auto otwiera menu auta — nowy krok w `t65-przeszkody` (Ola, Firefox).
- Prośba o Test u MG podaje postać, konto w podpowiedzi — karta czatu tak. **Znalezione:**
  okienko „Prośba o Test” w kolejce decyzji MG nad mapą zaczynało się wierszem z kontem gracza
  („Ola”). Naprawa: wiersz zniknął (podsumowanie i tak zaczyna się od postaci), konto jest
  w podpowiedzi „Prosi: …” (`GmDecisionQueue.tsx`, `.gm-decision-request`).
- Lista obecności w poczekalni odświeża się na żywo — Marek (Firefox) między sesjami widzi, jak
  Ola wchodzi i wychodzi.
- Odmowa marszu MG z fotela. **Błąd, nie przeciągnięcie:** przy stojącej kamerze klik MG
  w jezdnię przy Gangerze w fotelu wyprowadził go z auta i poszedł (6,9 m z budżetu). Diagnoza:
  poprawka z 04.11 odmawiała `IN_VEHICLE` tylko w `token:walk`, a marsz MG nigdy o nią nie pyta —
  jego klatki idą przez `token:move` jako ręka MG (`hand`), a lądowanie bez `dragged` wysadzało
  na jezdnię (`settleSeatAfterGmDrop`). Naprawa: `performTokenMove` odmawia lądowania figury
  w fotelu bez `dragged` także MG, a `MapRenderer.startWalk` pyta serwer o trasę, gdy MG maszeruje
  figurą w fotelu — odmowa „przeciągnij ją na jezdnię” przychodzi przed pierwszym krokiem. Test
  w `chase.test.ts` (wysiadka MG wymaga `dragged`).

**04.11.2026 — Esc na kubku MG raz odłożył atak, dwa razy nie.** Nie odtwarzane ponownie;
przyczyna potwierdzona kodem i pułapką z 24.10 (`testy`, T4b 4.8): `AimMenu` łapie `keydown`
w fazie capture na `window` i robi `stopPropagation`, więc przy otwartym oknie Celowania pierwsze
Esc zamyka tylko je, a dopiero drugie zdejmuje atak z kubka. To zamierzony szczebel drabinki Esc
(„nie celuję” zdejmuje okno, nie rozbraja broni) — bez zmian w kodzie.

**03.11.2026 — przegląd mechanik pościgu: oględziny (bez wraku).** Ola w Firefoksie, MG
w Chromium: MG gasi silnik Wozu Maelstromu z menu auta w turze Gangera; w rundzie 2 Wóz stoi przed
zderzakiem Strzały Iskry i Ola dostaje pasek „Na drodze: Wóz Maelstromu (stoi na drodze)”
z „Gwałtowny skręt / Taranuj”, a MG w menu stojącego auta ma „Za kierowcę: Strzała Iskry”. Po
udanym skręcie Wóz stoi za tylnym zderzakiem. Słaby kierowca (Iskra, REF 7 + Prowadzenie 0): Nitro
z menu auta, potem przeciągnięcie auta o 15 kratek (Ruch 40 = 10 kratek na Akcję Ruchu) — jedna
karta „Zwykła jazda” na czacie. Wrak przed zderzakiem zostaje w `zaleglosci.md`.

**03.11.2026 — przegląd ulepszeń pojazdów: oględziny.** MG w oknie pojazdu Strzały Iskry:
„Zamontuj” Wzmocnioną konstrukcję — „PUK teraz” 50 → 70, Ulepszenie foteli — po zapisie układ
`car-4` → `car-6` i sześć foteli na mapie, PUK 70/70 w karcie. Menu auta MG po zużytym Nitro ma
„Uzupełnij Nitro i kolczatki” i przywraca zbiornik. Ostrzeżenie „Brak broni w katalogu” nie ma
powodu: wszystkie cztery bronie z `CPRED_VEHICLE_MOUNTS` (`weapon.assault-rifle`,
`weapon.miotacz-ognia`, `weapon.rocket-launcher`, `weapon.very-heavy-melee`) stoją
w `weapons-base.json` lokalnie i na VPS.

Treść zamkniętych wpisów sprzed zamknięcia:

**04.11.2026 (piąta sesja) — oględziny w przeglądarce zmian pościgu i czatu.** Zmiany
sprawdzone tylko testami (serwer, klient) i buildem, bez przeglądarki. Przy stole (Firefox):
pieszy z bronią w ręku klikiem w wolny fotel Wozu wsiada, a klikiem w kadłub strzela; prawy
klik w auto (MG i gracz) otwiera menu auta; klik MG w jezdnię przy NPC-u w fotelu daje odmowę
„przeciągnij ją na jezdnię”; kolczatka i przeszkoda znikają po pierwszym aucie; Barykada —
podpowiedź „beton” w palecie, menu i pasku kierowcy, taran = wrak; prośba o Test u MG podaje
postać (konto w podpowiedzi). Lista obecności gracza w poczekalni odświeża się na żywo.
**05.11 (ponowny przebieg 66c, Firefox):** potwierdzone — pieszy z bronią w ręku wsiada klikiem w
wolny fotel (Rdza z pistoletem, Kosa z karabinem), prawy klik MG w auto otwiera menu, podpowiedzi
palety (Barykada „beton… wrak… zostaje na drodze”, kolczatka „potem znika”), auto bez kontroli
w barykadzie = wrak, a barykada zostaje. **Zostało:** kolczatka po pierwszym aucie (nikt na nią
nie wjechał), prawy klik gracza, prośba o Test, lista obecności w poczekalni, odmowa marszu MG
z fotela (Szron wysiadł z eskorty po kliku w trakcie ruchu kamery — pewnie przeciągnięcie, nie
marsz; do powtórki przy stojącej kamerze).

**04.11.2026 — drobiazgi z przebiegu 66c (UI pościgu i czatu).** Zamknięte 05.11 (czwarta
sesja) i 06.11 (szósta — kamera gracza, decyzja MG: zostaje), `archiwum/zamkniete-zaleglosci.md`,
poza jednym:

- Esc z fokusem na kubku MG raz odłożył atak, dwa razy nie (Playwright). W kodzie przyczyny nie
  widać — wszystkie Esc kubka słuchają na `window` (`DiceCup.tsx`); do odtworzenia w przeglądarce.
  06.11 (szósta sesja): najpewniej okno Celowania — `AimMenu` łapie `keydown` w fazie capture
  i robi `stopPropagation`, więc pierwsze Esc zamyka tylko Celowanie (pułapka z 24.10 w `testy`).
  Próba w Firefoksie nie załadowała ataku (klik w auto z fotela kierowcy otwiera menu auta).

**03.11.2026 — przegląd mechanik pościgu: oględziny w przeglądarce i wdrożenie (migracja
`20261103210000_chase_vehicle_blocking`).** Z kontenera nie oglądane (brak punktu `po-T6`, mapy
wiaduktu z `C:\AI\materialy` i Firefoksa; Playwright MCP niepodłączony); E2E
`48-poscig/t65-przeszkody` zielony od 06.11 (szósta sesja). Przy stole (Firefox): zgaś silnik
auta NPC-a przed autem gracza w tym samym pasie — w następnej rundzie gracz dostaje pasek „Na
drodze: … (stoi na drodze)” z „Gwałtowny skręt / Taranuj”, a po wyborze auto NPC-a stoi za
tylnym zderzakiem; to samo z wrakiem (PUK 0) i menu MG „Za kierowcę: …” na stojącym aucie. Słaby kierowca (REF + Prowadzenie ≤ 9): Nitro, potem jazda — karta „Zwykła jazda”
raz, auto jedzie podwójny budżet.

**03.11.2026 — przegląd ulepszeń pojazdów: oględziny w przeglądarce i wdrożenie.** Z kontenera
nie oglądane (brak punktu `po-T6`, Playwright MCP niepodłączony). Przy stole (Firefox):
w oknie pojazdu „Zamontuj” Wzmocnioną konstrukcję — „PUK teraz” rośnie o 20; Ulepszenie foteli
— po zapisie auto na scenie pościgu ma 6 foteli; menu auta MG po zrzucie kolczatki albo Nitro
pokazuje „Uzupełnij Nitro i kolczatki”; czy przy którejś broni pokładowej stoi ostrzeżenie
„Brak broni w katalogu” (jeśli tak — id wpisu do poprawy w `CPRED_VEHICLE_MOUNTS`). Bez migracji.

## Zamknięte 2026-11-06, szósta sesja („wykonaj zaległości”, decyzje MG)

**06.11.2026 — drobiazgi z przebiegu 66d (oba).**

- „Rozpocznij walkę”, zanim gracze rzucą inicjatywę: Kosa (14) przy turze Haka (11) lądował
  „po turze” i tracił rundę 1. Diagnoza: `nextTurn` liczy od miejsca aktywnego, a wyższy rzut
  wpada nad nie. Naprawa (decyzja MG — „spóźniony rzut wchodzi przed aktywnego”):
  `lateRoundOneTurn` w `shared/combat.ts` znajduje w rundzie 1 figurę z inicjatywą nad aktywnym,
  która jeszcze nie grała, a `stepTurn` daje jej turę jako następnej i zapisuje `resume` na
  zwykłego następnego. Bezcielesny Demon (bez figury) jest wyłączony — pierwsza wersja dała mu
  drugą turę w rundzie (`netdemons.test.ts`). Testy: `combat.test.ts` w `shared` i serwerze.
- Gwałtowny skręt z menu auta przy przeszkodzie wprost przed zderzakiem zużywał Akcję i nic nie
  robił z przeszkodą. Naprawa (bez pytania, notatki obu wzorców pościgu to zakładały): udany skręt
  z menu woła `passObstacleAhead` (`chase-obstacles.ts`) — przeszkoda MG pół kratki przed przodem
  auta idzie przez `letPast` jak po pasku. Test w `chase-obstacles.test.ts`, notatka R2 „Zastawu”
  poprawiona.

**06.11.2026 — „Zastaw” (66d): pościg w 3 rundach przez trzy tarany w jednej turze.** Decyzja MG:
jeden taran na turę (zasada ogólna). `CpredTurnState.rammed` + `TurnBudgetView.onceUsed`, odmowa
`RAM_USED` w `chase:move`, pasek „Zderzenie” po taranie tylko z „Zatrzymaj się przed”. Testy:
`turn.test.ts`, `chase-ram.test.ts`. Reszta wpisu (auto cywilne w R2, stół, wdrożenie) zostaje
otwarta.

**04.11.2026 — kamera gracza w pościgu nie mieści furgonu i auta drużyny.** Decyzja MG: zostaje
jak jest — gracz sam oddala widok kółkiem.

**04.11.2026 — `surgery.test.ts` migocze pod pełną suitą serwera; `chase-combat.test.ts` raz
padł.** Odtworzone sześcioma równoległymi przebiegami (1 na 6). Diagnoza: `surgery.test.ts`
czytał kolektor `chat:message` pacjenta zaraz po ack Medyka, a karta rzutu idzie innym gniazdem
i pod obciążeniem dochodzi po ack (`test` = `undefined`). Naprawa: `waitForSurgeryRoll` czeka na
kartę „Montaż…”. `chase-combat.test.ts` strzelał w słaby punkt (−8) bez skryptu kości, więc
Krytyczna Porażka pudłowała ok. 2 % przebiegów — Broń krótka strzelca 5 → 9. Potem 16 przebiegów
pod obciążeniem zielonych.

**31.10.2026 — T4b 4.8 „pięść, która trafia” raz spudłowała.** Poprawka z 03.11 (czekanie na
klatkę `final`) nie wystarczyła: 06.11 jeden z trzech przebiegów od `po-T4a` znów padł. Karta
w bazie: pięść dostała skryptowane 8 (16), a „Unik Rzeźnik: 18 vs 16 → unik udany” — serwer rzuca
Unik obrońcy sam po karcie ataku (`runAutoEvasions`) następną, nieskryptowaną kością. Naprawa:
`scriptDice([8, 2])` (ZW 5 + Unik 5 + 2 = 12). Potem T4b od `po-T4a` 3 × 20/20.

**03.11.2026 — stały E2E kreatora pościgu.** `48-poscig/t65-kreator` (`@szybkie`, 5 kroków): MG
w Firefoksie przechodzi Tło → Droga → Auta → Gotowe na „Neonowej ulicy”, dwa auta z katalogu „Na
drogę” nie lądują na sobie, „Pełna edycja sceny…” otwiera zakładkę „Pościg”, gracz w Chromium
widzi drogę i auta. Przy okazji `t65-przeszkody` dostosowany do decyzji z 04–05.11 (kierunek
w lewo, beton zostaje po skręcie, auto bez kierowcy stoi — kolczatkę bierze auto z kurierem).

## Zamknięte 2026-11-05, czwarta sesja („wykonaj zaległości”, decyzje MG)

**05.11.2026 — znaleziska z ponownego przebiegu 66c (ostatnie trzy z dziewięciu).**

- Auta na sąsiednich pasach zahaczały przy wyprzedzaniu (eskorta y = 9,03 obok Wozu y = 12,
  bryły szerokości 3). Diagnoza: `chaseFirstContact` brał każde zachodzenie brył w poprzek za
  zderzenie, nawet o 3 px. Naprawa: otarcie (`GRAZE_FRACTION`, 0,1 połowy jadącego) przez cały
  odcinek w przeszkodzie się nie liczy; skośny wjazd, który kończy się głęboko, dalej tak. Testy
  w `vehiclecombat.test.ts`.
- „Dobądź” pistoletu przy strzelbie pisało na czacie „Schowanie broni”. Diagnoza: zamiana płaci
  `CPRED_ACTION_HOLSTER` (decyzja z 29.10), a wiersz brał napis z katalogu. Naprawa:
  `requireTurnSpend(…, { actionName, note })` — czat pisze „Zamiana broni — Strzelba → Ciężki
  pistolet”. Strzelba bez paska HUD: Szew ma tarczę (`dev.db`), a broń dwuręczna przy tarczy
  dostawała `notDrawn: 'shield'` i `cpredHotbarInHand` zdejmował ją z paska, choć karta
  (`cpredDrawnWeapons`, „pierwsza z karty”) trzymała ją w rękach. Naprawa: `heldBlocked` — zostaje
  na pasku wygaszona z odmową tarczy. Testy w `combat-actions.test.ts` i `hotbar.test.ts`.
- Karty NPC-ów zostające po usunięciu kopii sceny — decyzja MG: celowe („mogą się przydać”),
  zapisane w `decyzje-i-uproszczenia.md`.

**04.11.2026 — resztki z naprawionych zaległości 66c.** (1) Przeciągnięcie MG w turze figury
zjadało jej metry — decyzja MG: ręka MG jest darmowa; klient dokłada `dragged` do upuszczenia
z przeciągnięcia, `performTokenMove` pomija wtedy `validateTokenMove` (test w
`movement.test.ts`). (2) Wrak po taranowaniu lądował za tylnym zderzakiem także na aucie jadącym
tuż za taranującym — `chaseFreeSpotPastVehicle` cofa go dalej za każde auto, na które by wjechał.
(3) Podpis figury z przedniego fotela nachodził na pierścień figury z fotela obok —
`TokenNodeCtx.captionAbove`: figura nad środkiem auta ma podpis nad sobą (Firefox, Eskorta).

**04.11.2026 — drobiazgi z przebiegu 66c (pięć z siedmiu).** Bryła `van-8` dłuższa od grafiki
o 0,6 kratki: grafika 93×196 wpisana w 3×7 z zachowaniem proporcji wychodziła 6,3 kratki długa;
`ChaseLayer` skaluje teraz po długości bryły i najwyżej zwęża w poprzek (Firefox). („Zatrzymaj się
przed” przy zderzeniu od pierwszego kroku słusznie nie rusza auta — już stoi przy przeszkodzie.)
Kubek z licznikiem Szczęścia zasłaniał „Następna tura”: rezerwa `.hud-rail` liczyła sam kubek;
przy liczniku rośnie do 7,2 rem (Firefox: 73,6 → 115,2 px). „Cofnij” przywracający przyciski
obrażeń — decyzja MG: zostaje. Brak „Ucieka” w menu auta MG — nowe zdarzenie `chase:escape`
(test w `chase-driving.test.ts`, Firefox). EMP 2 NPC-ów wzorca — decyzja MG: EMP 3 we wzorcu.

## Zamknięte 2026-11-05, trzecia sesja („napraw kilka zaległości”)

**05.11.2026 — rama pościgu: stan kierowcy z karty albo z obrażeń nie odświeżał aut.**
Diagnoza: `driverCapable` czyta stany figury w fotelu 0, a stany zmieniają `syncWoundStatuses`,
`token:update` MG, obrażenia i efekty tury — żadna z tych dróg nie wołała `emitChase`, więc menu
auta i rama u klienta pokazywały „kierowca prowadzi” do następnego dryfu. `tokens.ts` nie mógł
zaimportować `chase.ts` (cykl). Naprawa: liść `realtime/chase-crew.ts` — `emitTokenUpsert` woła
`refreshChaseForDriver` (figura w fotelu 0 na scenie pościgu, upsert bez `moved`), a `chase.ts`
podaje `emitChase` przez `provideChaseEmitter`. Test `chase-driving.test.ts` („stan kierowcy z ręki
MG odświeża auta bez ruszania nimi”) pada bez poprawki. Umowa na górze `mapa`.

**05.11.2026 — znaleziska z ponownego przebiegu 66c (sześć z dziewięciu).** Obejrzane
w **Firefoksie** tymczasowym specem E2E (MG, wiadukt, `po-T6`, skasowany):

- Paleta przeszkód zostawała uzbrojona po postawieniu, a klik MG w cel strzału stawiał kolejną
  przeszkodę. Naprawa: `obstacleClickAt` (`MapArea.tsx`) odkłada przeszkodę z ręki po każdym
  kliku (`arm(null)`), paleta zostaje otwarta. Drugi klik w drogę — nadal jedna przeszkoda.
- Pasek przeszkody MG zasłaniał paletę: kolumna komunikatów stoi na górze-środku mapy, a wiersz
  opcji paska narzędzi sięga do środka. Naprawa: `MapTools` mierzy dolną krawędź paska
  (`--map-tools-bottom`, `ResizeObserver`), a przy otwartym `.map-tool-options` kolumna zjeżdża
  pod pasek (`21-notices.css`). W Firefoksie pasek „Na drodze: Barykada” stanął 6 px pod paletą,
  „Wrak” klikalny.
- Menu auta nie zamykało się Esc z fokusem na checkboksie — w praktyce ani menu auta, ani menu
  przeszkody nie miały własnej obsługi Esc, a drabinka Esc mapy pomija pola formularzy. Naprawa:
  `useMenuEscape` (`TokenContextMenu.tsx`, faza przechwytywania jak w menu figury) w obu menu.
- Karta Rany bez rzutu (taranowanie, Rana z ręki MG) mówiła „Pancerz zatrzymał cios (0 obr.,
  OB 0)”. Naprawa: `DamageRow` rozpoznaje ranę bez rzutu (`injury`, rzut 0, OB 0, bez pancerza)
  i pisze „Rana krytyczna bez obrażeń” bez wiersza rachunku.
- „Ustabilizowanie” w walce wyliczało wszystkich uczestników (w pościgu — wrogów z innych aut),
  choć serwer i tak odrzucał dalszych (`requireStabilizeReach`). Naprawa: `StabilizePicker`
  filtruje jak `StabilizeNearbyPicker` — sam medyk i figury w zasięgu ramienia. Tylko `tsc`,
  w przeglądarce nie oglądane.
- Barykada (beton) miała na mapie podpis „Barykada · 30 PW”. Naprawa: `ChaseLayer` pisze PW tylko
  przy przeszkodach do rozbicia (`chaseObstacleUnbreakable`), jak menu przeszkody.

## Zamknięte 2026-11-05 (ponowny przebieg 66c w przeglądarce)

**04.11.2026 (szósta sesja) — oględziny paska „Zderzenie” i `/jako` za NPC-a.** Sprawdzone
testami i buildem, bez przeglądarki. Przy stole (Firefox): przeciągnięcie Wozu z Pługiem
przodem w furgon — pasek mówi „Pług bojowy przodem… Twoje auto nic nie bierze”, bokiem — „Pług
nie zadziała”, w pieszego, przeszkodę i beton — własne zdania; pasek przeszkody gracza i menu MG
mówią to samo. `/jako Kłoda …` u MG — wiersz z imieniem Kłody u gracza, bez portretu.
**Zamknięte 05.11:** obejrzane w Firefoksie przy ponownym przebiegu — Wóz z Pługiem przodem w eskortę:
„Pług bojowy przodem: uderzone auto bierze 6k6 (pod Nitro +2k6), a jego jadący Ranę Krytyczną.
Twoje auto nic nie bierze.”; eskorta w furgon/Wóz bez Pługa (MG): „Po 6k6 dla obu aut i Rana
Krytyczna dla wszystkich jadących.”; przeszkoda u MG: „Przeszkoda bierze 6k6 w PW, auto 6k6,
a jadący Ranę Krytyczną.”; pasek przeszkody gracza: „Taranuj: Pług bojowy: przeszkoda bierze 6k6
w PW (pod Nitro +2k6), auto nic.” `/jako Szron Celuj w koła!` i `/jako Wolt …` u MG dały u gracza
wiersz „Szron · Celuj w koła!” bez portretu.

## Zamknięte 2026-11-04, szósta sesja (drobiazgi z przebiegu 66c)

**04.11.2026 — pasek „Zderzenie” nie mówił, kto ile bierze (z „drobiazgów z przebiegu 66c”).**
Wpis: pasek zawsze pisał „6k6 dla obu stron i Rana Krytyczna dla jadących” — bez Pługa przodem
(Wóz nic nie bierze), bez Pługa bokiem (nie działa), pasek przeszkody gracza nie wspominał
Pługa, a rzut 6k6 w przeszkodę dostawał plakietkę „Rana krytyczna!”. **Diagnoza:** tekst był
stałym napisem w `MapArea.tsx`, `ChaseObstacleMenu.tsx` i `ChaseVehicleMenu.tsx`, a klient nie
wiedział o Pługu. Plakietkę dawał `rollWoundsCritically` — rzut `ramObstacle` nie ma
`damage`, więc dwie szóstki liczyły się jak w ciało. **Naprawa:** widok auta niesie `ramPlow`
(`cpredVehicleHasPlow`), zdanie składa `chaseRamText` (`client/src/chase-ram.ts`) wg rodzaju
uderzonego (auto, pieszy, przeszkoda, beton), Pługa i przodu (`chaseHitsWithFront`, jak
`firstChaseContact`); `chaseObstacleAhead` zwraca `{ name, text }`. `ramObstacle` zeruje
`criticalDamage`. Uwaga do wpisu: przy przeszkodzie **bez** Pługa jadący taranującym dostają
Ranę (kod i `decyzje-i-uproszczenia.md` — „6k6 i Rana zostają przy zderzeniu z autem
i przeszkodą”); nie ma jej przeszkoda. Testy: `chase-ram.test.ts` (klient), asercja w
`chase-obstacles.test.ts`.

**04.11.2026 — `/jako` tylko dla botów (z „drobiazgów z przebiegu 66c”).** NPC z karty sceny nie
mówił na czacie. **Naprawa:** `/jako <imię>` bez bota szuka figury bez gracza na scenie MG
(`sceneNpcSpeakers`) i zapisuje `say` konta MG z `speakerName` (umowa na górze `czat`);
komunikaty błędów mówią „bota albo NPC-a ze sceny”. Notatki 💬 i ❓ wzorca „Ostatni zjazd”
poprawione (okrzyki przez `/jako`; klik w fotel z bronią w ręku wsiada od piątej sesji).
Test: `bot-session.test.ts` („speaks for a scene NPC without a bot…”).

## Zamknięte 2026-11-04, piąta sesja (zaległości z przebiegu 66c)

**04.11.2026 — lista obecności gracza między sesjami nie widzi nowych osób.** Przy
przygotowaniu przebiegu 66c (kampania w PRZYGOTOWANIU) Tester wszedł pierwszy i do końca
widział tylko „MG, Tester”, Handlarz — „MG, Handlarz, Tester” (bez Oli, która weszła po nim);
MG widział wszystkich. `broadcastPresence` (`server/src/realtime/presence.ts`) wysyła
`presence:update` tylko do pokoju stołu (`campaignRoom`), a gracze między sesjami siedzą
w `lobbyRoom` i dostają listę raz, przy wejściu. Naprawa: wysyłać też do lobby kampanii
(i test w `sessions.test.ts`). Nie blokuje przebiegu — po „Rozpocznij sesję” wszyscy są przy
stole.
**Naprawa (04.11, piąta sesja):** `broadcastPresence` wysyła listę także do `lobbyRoom` —
bez `seq` (`PresenceBroadcast.seq` opcjonalne), jak każde dostarczenie poza stołem. Test
w `sessions.test.ts`; stary test „przenoszą się tylko gniazda tego MG” przepuszcza teraz
`presence:update` u gracza w poczekalni (MG zniknął z jego listy — to prawda).

**04.11.2026 — przypadkowy klik MG w jezdnię wyprowadza NPC-a z fotela marszem, także przez
barierę do przepaści (przebieg 66c).** W rundzie 7 klik w jezdnię przy zaznaczonej Lutce (fotel
eskorty) dał `token:walk`: Lutka wysiadła i przeszła 3,2 m za cyjanową barierę. `token:walk`
(`realtime/tokens.ts`) zwalnia MG z `IN_VEHICLE` (`!isGm && …`), a `token:move` — tylko rękę
MG (`hand`). Naprawa: `IN_VEHICLE` także dla MG w `token:walk` (wysiadka zostaje przeciągnięciem).
Przy okazji: przeciągnięcie MG w turze figury zjada jej metry (tak liczyło Kłodzie i Lutce).
**Naprawa (04.11, piąta sesja):** `token:walk` odmawia `IN_VEHICLE` także MG (test w
`chase.test.ts`), a MG dostaje zdanie „żeby wysiadła, przeciągnij ją na jezdnię” (`moveErrorText`).
Wysiadka zostaje przeciągnięciem. Wątek „przeciągnięcie MG zjada metry” — w otwartej zaległości
„resztki z naprawionych zaległości 66c”.

**04.11.2026 — klik w wolny fotel z bronią w ręku celuje w auto zamiast sadzać (przebieg 66c).**
Gracz po zaznaczeniu figury ma broń „w ręku” (jedna broń w rękach z 29.10), więc pierwszy klik
w fotel Wozu ładował kubek „Ciężki pistolet → Wóz od Matyldy”, a u Szew (gołe ręce) dawał
odmowę „Do ataku wręcz cel musi być nie dalej niż 2 m”. `vehicleClickAt` w `MapArea.tsx` pyta
`shootVehicleAt` **przed** fotelem i nie odróżnia auta drużyny. To samo u MG: klik w Rydwan przy
zaznaczonej figurze tury (Lutka z PM) celował w Rydwan zamiast otworzyć menu. Obejście (wpisane
w notatkę 2 wzorca): klik w slot broni zdejmuje ją z ręki. Do decyzji MG: fotel przed strzałem,
gdy figura nie siedzi w żadnym aucie (i auto nie jest wrogie)?
**Naprawa (04.11, piąta sesja, decyzja MG):** `vehicleClickAt` w `MapArea.tsx` pyta o wolny
fotel **przed** strzałem, gdy zaznaczona figura nie siedzi w żadnym aucie — pieszy wsiada,
w auto strzela klikiem w kadłub poza wolnym fotelem albo w zajęty fotel; z auta strzela się
jak dawniej. Dla MG: **prawy klik w auto zawsze otwiera menu auta** (u MG i gracza) —
`MapRenderer.onMapContextMenu` przed odznaczeniem, `vehicleMenuAt` w `MapArea.tsx`.
Bez oględzin w przeglądarce (zaległość „oględziny w przeglądarce zmian pościgu i czatu”).

**04.11.2026 — przeszkoda za autem ląduje na aucie, które stoi tuż za nim (65e, widziane
w przebiegu 66c).** Furgon bez kontroli staranował auto cywilne, a to wylądowało za jego tylnym
zderzakiem — pod Wozem drużyny, który pchał furgon (przeszkody rysują się pod autami, więc jej
nie widać). `chaseObstaclePastVehicle` nie pyta, czy miejsce jest wolne. Do oceny MG: czy
przeszkoda ma wtedy zniknąć, przesunąć się dalej, czy uderzyć w auto za nim. Przy okazji:
podpis figury z przedniego fotela nachodzi na pierścień figury z fotela obok (`car-4`, `van-8`).
**Naprawa (04.11, piąta sesja, decyzja MG):** przeszkoda reaguje tylko z pierwszym autem
i znika (`letPast` w `chase-obstacles.ts`, także po taranowaniu w jeździe kierowcy w
`chase-driving.ts`); kolczatka tak samo — rzuca na pierwsze auto i znika (MG: wyglądała, jakby
tkwiła przy aucie). Wyjątek: **Barykada to beton** (`CHASE_OBSTACLE_PRESETS.barricade.unbreakable`,
`chaseObstacleUnbreakable`) — `crashIntoConcrete` w `chase-ram.ts` robi z auta wrak z Raną
Krytyczną dla jadących, a beton zostaje na drodze z autem w `passed`. Zasady domowe
w `decyzje-i-uproszczenia.md`. Podpis figury nachodzący na pierścień — w otwartych resztkach.

**04.11.2026 — prośba o Test u MG z nazwą konta (przebieg 66c).** „Tester prosi o Test”,
„rzucał: Tester” — nazwa konta zamiast postaci (Rdza).
**Naprawa (04.11, piąta sesja, decyzja MG: u MG też postać):** karta prośby (`CheckRequest.tsx`)
i pasek uwagi MG (`gm-attention.ts`) podają `characterName` (konto w podpowiedzi nagłówka),
„wycofał:” — postać, a „rzucał:” na wezwaniu serwer wpisuje postać, gdy rzuca gracz
(`character-rolls.ts`; MG zostaje MG). Stare wiersze w bazie mają dalej konto w „rzucał:”.

## Zamknięte 2026-11-03, czwarta sesja (zaległości bez MG i bez VPS)

**31.10.2026 — Otwarte okno łupu nie wraca do handlu po zdjęciu naklejki.** Oględziny łupu
z ciała gracza (sesja siódma, Ola w **Firefoksie**): MG zdejmuje Kowalowi „Ogłuszony”, a okno
Oli dalej stoi w trybie „loot” z „Zabierz wszystko” (serwer i tak odmówi `STILL_STANDING`).
Okno nie odświeża listy drugich stron, gdy zmienia się naklejka figury; `Esc` go nie zamyka.
Drobne — ponowne otwarcie z menu figury daje handel.
**Naprawa (03.11):** okno pytało o listę drugich stron tylko przy zapisie własnej karty i przy
fokusie pola, a naklejka stanu siedzi na figurze, nie na karcie. `ExchangeWindow` podpisuje
naklejki figury, od której otwarto okno, i figur z listy — zmiana u figury widzianej wcześniej
odświeża listę. Gdy wybrany `loot:<tokenId>` znika, okno schodzi do „wybierz, z kim” z informacją
„X już nie leży — przeszukanie się skończyło.” (handlu samo nie zaczyna). `Esc` w oknie zamyka
okno (`tabIndex={-1}`, żeby klik w puste miejsce brał fokus). Umowa na górze `ekwipunek`.
Sprawdzone tymczasowym specem Chromium na instancji E2E; Firefox przy stole.

## Zamknięte 2026-10-31, siódma sesja (zaległości bez MG i bez VPS, druga tura)

**31.10.2026 — Karta prośby o operację mówi „Zoperowane” po nieudanym Teście montażu.**
Oględziny netrunnerki (spec `99-ogledziny/t99-netrunner-chrom`, A6, Ola w **Firefoksie**): Iskra
operuje Kowala (Wyświetlacz, galeria, PT 13), kość 2 → 11. Karta rzutu poprawnie: „Wszczep
zniszczony · pacjent: Kowal · cyborgizacja przepadła (s. 226)”, pieniądze zeszły, wiersza brak.
Ale karta prośby (`SurgeryRequest`) zamyka się zieloną plakietką „ZOPEROWANE — 1 000 ED — OLA”
u obojga graczy — `close('operated', price)` w `realtime/surgery.ts` nie zna wyniku Testu,
a `SurgeryResolutionKind` nie ma rodzaju „nieudana”. Do decyzji MG: osobny rodzaj (np.
„Operacja nieudana — wszczep zniszczony”, czerwona plakietka) czy tylko inny kolor.
**Zamknięte:** osobny rodzaj `failed` w `SurgeryResolutionKind` („Nieudana, wszczep zniszczony”,
czerwona plakietka `chat-inventory-badge--failed`, karta nie gaśnie jak odmowa). `performInstall`
zwraca `failed`, `operate` w `realtime/surgery.ts` zamyka prośbę tym rodzajem. Test
`surgery.test.ts` › „nieudany Test montażu…”; oglądane w **Firefoksie** (A6 `t99-netrunner-chrom`).
Wybrane bez pytania MG (osobny rodzaj zamiast samego koloru) — łatwo zmienić napis w
`SURGERY_RESOLUTION_LABELS`.

**24.10.2026 — oględziny łupu z ciała gracza.** Zmiana z sesji piątej 24.10 (ciała leżą otworem)
ma testy serwera, ale nie była oglądana. Do sprawdzenia w Firefoksie (Playwright) obok Chrome MG:
MG daje figurze gracza „Ogłuszony”, drugi gracz obok niej — „Wymiana…” i podwójny klik otwierają
łup („Weź”, „Zabierz wszystko”), okradany dostaje kartę czatu; po zdjęciu naklejki znów handel.
**Zamknięte:** oględziny (spec `99-ogledziny/t99-lup-gracza`, skasowany; Ola w **Firefoksie**,
Marek w Chromium) znalazły błąd: dwuklik w Ogłuszonego Kowala dawał podpowiedź zamiast łupu.
`exchange:counterparts` wybierał dla karty najbliższą parę figur, a postaci graczy stoją na kilku
scenach — przy remisie wygrywała figura ze starej sceny bez naklejki, a klient szukał wpisu po
id klikniętej figury. Teraz figura wskazana w żądaniu (`tokenId`) zawsze mówi za swoją kartę
(`realtime/exchange.ts`), test `inventory.test.ts` › „figura wskazana klikiem…” (bez poprawki
pada). Po poprawce: dwuklik otwiera łup, dwuklik w kafel zabiera rzecz, Marek dostaje kartę
„Łup · Kowal → Iskra · Zabrane”. Okno po zdjęciu naklejki — nowa zaległość.

**31.10.2026 (z wpisu 65d1) — Ikony okna Celowania nie rysują się na zrzutach Firefoksa.**
Maska ma dobry adres (`/icons/hud/aim-body.svg`) i kolor, a kafel jest pusty — sprawdzić przy
stole w Firefoksie i Chrome, zanim ktoś zacznie szukać błędu w kodzie.
**Zamknięte (nie odtworzone):** w Firefoksie (Playwright, instancja E2E od `po-T6`) prawdziwe
okno Celowania przy strzale w figurę rysuje wszystkie sylwetki od pierwszej klatki; to samo
okno wstrzyknięte nad płótno mapy i osobna strona z tym CSS i SVG — też. Wariant dla auta
używa tego samego `HudIcon`. Pusty kafel z 31.10 to najpewniej zrzut w złej chwili.

**30.10.2026 — T4b pada na granacie (4.6), niezależnie od etapu 64.** `E2E_FROM=po-T4a`,
dwa przebiegi pod rząd: Marek rzuca granat w Zbira i Ochroniarza, a karta „Granat odłamkowy →
wybrane pole” nie przychodzi w 20 s (`rollAndWait`, `t4b-walka-knajpa-lup.spec.ts:356`). Krok
dotyka rzutu granatem, nie okna wymiany; podejrzany „jedna broń w rękach” (`6ab9f2c2`, 29.10 —
granat ręczny poza limitem). Dalszych 15 kroków T4b (w tym przekazanie pistoletu kaflem) nie
uruchomiono; ten sam przepływ wymiany sprawdza zielone `t46a` 46a.3.
**Zamknięte w sesji piątej 31.10** (`cpredIsHandGrenade`, wpis wyżej) — w sesji siódmej zdjęte
z listy otwartych, gdzie zostało przez pomyłkę.

## Zamknięte 2026-10-31, piąta sesja (zaległości bez MG i bez VPS)

**30.10.2026 — T4b pada na granacie (4.6), niezależnie od etapu 64.** `E2E_FROM=po-T4a`,
dwa przebiegi pod rząd: Marek rzuca granat w Zbira i Ochroniarza, a karta „Granat odłamkowy →
wybrane pole” nie przychodzi w 20 s (`rollAndWait`, `t4b-walka-knajpa-lup.spec.ts:356`). Krok
dotyka rzutu granatem, nie okna wymiany; podejrzany „jedna broń w rękach” (`6ab9f2c2`, 29.10 —
granat ręczny poza limitem). Dalszych 15 kroków T4b (w tym przekazanie pistoletu kaflem) nie
uruchomiono; ten sam przepływ wymiany sprawdza zielone `t46a` 46a.3.

*Zamknięte 31.10 (piąta sesja):* granat Kowala w `po-T4a` to własny wpis MG z Kompendium
(`weapon.granat-odlamkowy`, typ „Granat”, **magazynek 2**, z T4a). `cpredGrenadesOutsideHands`
uznawał za „poza rękami” tylko granat bez magazynka (`cpredThrowsFromStock` wymaga `ammoMax <= 0`),
więc serwer odmawiał rzutu „W ręku masz inną broń — dobądź tę z ekwipunku” — przy stole tak samo
z każdym granatem z magazynkiem. Teraz rozpoznaje go `cpredIsHandGrenade` (broń rzucana z kształtem
naboju, bez względu na magazynek), test w `ammostock.test.ts`. T4b od `po-T4a` 20/20 (przebieg
zapisał na nowo `po-T4`).

**31.10.2026 — `t8a-szew-zaslony` (Firefox) pada sprzed etapu 65e.** „Gracz bez figury
w firefox: przekątna sceny zostaje czarna” liczy 708 jasnych pikseli zamiast 0 — tak samo na
kliencie z `HEAD` (`fd078a9d`, zmiany 65e schowane), więc to nie przeszkody pościgu. Chromium
w tym samym specu zielony. Zacząć od pułapki #53 w sekcji `mapa` `pulapki-dev.md` (szew sprite'a)
i od tego, który commit od 03.10 ruszał zasłonę albo `MapRenderer`. W tym samym przebiegu
`@szybkie` raz padł `t9a-konta` „konsola bez nowych błędów” (dwa błędy WebSocketu Firefoksa przy
zamkniętej sesji — pułapka w `ogledziny`); powtórka zielona.

*Zamknięte 31.10 (piąta sesja):* to nie szew. Od 30.10 („Gracze dzielą się widokiem”, domyślnie
wyłączone; `po-T4a` ma `partySight = 0`) gracz bez figury w „Knajpie” nie ma czyimi oczami
patrzeć, więc dostaje plakat „Jeszcze bez postaci” (`NoFigurePoster`), a `brightPixelsAlong`
liczył jasne piksele plakatu. Chromium przechodził tylko pozornie — w `describe.serial` po porażce
Firefoksa nie ruszał (sam pierwszy w kolejce też dostaje plakat: 719). Spec włącza teraz
przełącznik gniazdem MG (`scene:party-sight`), jak było przed 30.10, i sprawdza, że plakatu nie
ma. Zielony w obu silnikach.

## Zamknięte 2026-10-24, trzecia sesja (zaległe przebiegi E2E)

**23.10.2026 — E2E po „kule się nie kończą”: T5b 5.9, T3a 3.7–3.8 i 46c.9 nieprzepuszczone.**
T5b staje na starcie bez bramy AI („MG widzi boty dostępne”), więc zmieniony krok 5.9 (wybór
przeciwpancernej bez liczby zapasu) nie przeszedł ani razu. W T3a krok 3.6 (Kowal bez kul,
„Ruszam bez zakupów”) jest zielony, ale 3.7 (Iskra w Firefoksie) przekroczył 8 min na klikaniu
„Podnieś” umiejętności i reszta pliku nie ruszyła — z amunicją niezwiązane, do sprawdzenia
przy najbliższym pełnym przebiegu. 46c.9 (`@llm`) pominięty bez gatewaya. Punkty `po-T3a`…`po-T6`
są sprzed zasady (pudełka kul zdejmuje start serwera) — przebudują się przy pełnym przebiegu.

**22.10.2026 — E2E: T4a, T6b, T7b i T8a nieprzepuszczone po poprawce klika 🎲 inicjatywy.**
Klik w pulsujący „Rzuć inicjatywę” (`click({ force: true })`, pułapka na górze `testy`)
sprawdzony tylko w T5b (27/27, sesja 58a). W pozostałych czterech poprawka jest ta sama, ale
przebiegu nie było — przy najbliższym pełnym przebiegu sprawdzić, czy kubek załadowany sam
(`offeredInitiative`) nie gryzie się z klikiem.

**22.10.2026 — E2E: „kreator Kuby (Na skróty)” w `t8a-ekrany` pada na blokadzie rozwoju w walce.**
Spec startuje z `po-T4a` (trwająca walka), a od 21.10 bramka ma „🧬 Stwórz postać” wyszarzone
(`COMBAT_LOCKED`, „W trakcie walki — poczekaj na koniec starcia.”) — klik czeka do limitu we
wszystkich czterech zestawach ekranów. Do przepięcia: kreator przed walką albo zakończenie walki
w kroku przygotowania. Ta sama okazja dla `t8a-macierz` „walka: inicjatywa kubkiem” (pole „Zbir”
w „Załóż starcie” — punkt z 19.10 niżej).

**22.10.2026 (etap 57a) — E2E: T6b 6.6d pada na pulsującym 🎲 inicjatywy.** Od `ced46d1` (22.10,
gracz rzuca inicjatywę sam) kubek gracza ładuje się inicjatywą sam przy wejściu do starcia, a 🎲 na
pasie pulsuje — `rollInitiative` w 6.6d klika „Rzuć inicjatywę: Kowal” i Playwright czeka na
stabilny element do limitu 4 min. Do przepięcia: potrząśnięcie załadowanym kubkiem zamiast kliku
w 🎲 (ta sama funkcja w T4a 4.1 i T8a-macierz). Przez to **6.8a/6.8b (eksport i import paczek ZIP)
nie przeszły jeszcze łańcuchem T6b** — 57a sprawdzają testy dymne serwera i `t57a-kopie` (`@szybkie`).

**19.10.2026 — E2E: okno „Załóż starcie” nie ma już pól wyboru figur, których szukają T4a i T6b.**
*22.10 (57a): przyczyna — od etapu 56 w etykiecie pola siedzi lista postawy, więc nazwa pola to nie
samo imię. Selektor `fightPick` (`fixtures/walka.ts`) przepięty w T4a 4.1, T5b, T6b 6.6d i
T8a-macierz; T6b przechodzi już przez „Załóż starcie” (pada dalej — punkt wyżej), T4a/T5b/T8a
niepuszczone.*
`t4a-walka-knajpa` 4.1 (`getByRole('checkbox', { name: /^Zbir$/ })`) i `t6b-czas-kopie` 6.6d
(„Tylko postacie graczy” → pole „Kowal”) czekają na pola, których nie ma. Na kodzie sprzed sesji
z 19.10 (szósta) t6b pada identycznie, więc to nie skutek pilnowania PT. Prawdopodobnie panel
„Walka” z etapu 56 („Dołącz do walki”, wrogie na górze) zmienił okno. Reszta T4a za 4.1 nie
ruszyła — do przepięcia specyfikacji na nowe okno i powtórki T4a/T4b/T6b.

*Zamknięte 24.10 (trzecia sesja), przebiegi bez zmian w aplikacji poza `character:create`:* T4a od `po-T3` 13/13 (+2 `@llm` pominięte, w tym 4.1 z `fightPick` i 🎲 `force`), T4b od nowego `po-T4a` 20/20 (cztery nieaktualne kroki przepięte: MG stawia Rzeźnika przez `combat:overspend` — `emitAckOverBudget`; drugi `Esc` po oknie Celowania; marsz Iskry dalej po zatrzymaniu ukrytą Percepcją; zakładka Ekwipunek po ponownym otwarciu karty), T5b od `po-T5a` 27/27 z gatewayem (5.9, 5.10 `@llm`), T3a od zera 17/17, T6b od `po-T6a` 15/15 (+3 `@llm`; 6.6d, 6.8a — od 57c właściciel pobiera kopię swojej karty, cudza to 404 — i 6.8b), `t8a-ekrany` 24/24 (kreator Kuby po `combat:end` przez gniazdo MG), `t8a-macierz` 16/16, `t7b-obciazenie` 3/3 w skali 0,1 (wcześniej rozjazd `weapons` świeżych kart Lisa i Sowy: `character:create` zapisywał surowy szablon bez Bijatyki — poprawione, test w `inventory.test.ts`), `t46c-` 10/10 z 46c.9 na żywym modelu.

## Zamknięte 2026-10-24, trzecia sesja (kopie i odtworzenie)

**24.10.2026 — Kopie kart i kampanii nie niosą `AdvancementEntry.revert` ani `undoneAt`.**
`exportCharacter` (`archive.ts`) i wczytanie kampanii (`archive-campaign.ts`) przenoszą tylko
rodzaj, kwotę, saldo i opis, więc po wczytaniu kopii albo cofnięciu kampanii MG nie cofnie
awansów sprzed kopii (`UNDO_UNKNOWN`), a cofnięte wiersze stracą przekreślenie. Do dopisania
w `CharacterLedgerRow` dla rejestru PD, jeśli MG będzie tego potrzebował.
*Zamknięte 24.10:* `CharacterLedgerRow` ma opcjonalne `revert` (obiekt `AdvancementRevert`) i `undoneAt`; `exportCharacter` je pisze, a wczytanie karty (`archive.ts`) i kampanii — także cofnięcie 57b (`archive-campaign.ts`) — czyta je wspólnym `advancementUndoColumns`. Plik bez tych pól wchodzi jak dotąd („nie pamięta”). Testy: `archive.test.ts` („niesie w rejestrze PD…”, z plikiem bez pól) i asercja w `campaign-copies.test.ts` (cofnięcie) — obie czerwone bez poprawki. Umowa na górze `kopie`.

**18.10.2026 (etap 28) — kopie na VPS nie dowiązują `uploads/` (`"linked": false`).** `db`, `uploads`
i `backups` są w `deploy/docker-compose.yml` osobnymi bind mountami, a twarde dowiązanie między
montowaniami pada (EXDEV), więc `linkTree` kopiuje pliki: każda kopia godzinowa to pełne ~66 MB,
przy rotacji 24 + 14 ok. 2,5 GB dysku VPS (wolne 185 GB — bez pośpiechu). Naprawa: jeden mount
`vtt-data:/data` zamiast czterech (zmienia ścieżki w compose i entrypoincie, wymaga redeployu).
*Zamknięte 24.10:* naprawione w 57b (22.10 — jedno montowanie `vtt-data:/data`); po wdrożeniu sprawdzone na VPS tylko odczytem: `docker inspect vtt-server` pokazuje jedno `/opt/docker-apps/vtt-data->/data`, najnowsza kopia `snapshot-2026-10-24-0857` ma `"linked": true`, `backups` 992 MB.

**18.10.2026 (etap 28) — jedno odtworzenie kopii padło w kontenerze.** W Docker Desktop na Windows
`scripts/restore.ts` raz zakończył się stosem błędu po zrobieniu kopii `przed-przywroceniem-…`
(stos nie zachowany; cztery powtórki udane). Serwer wstał potem na pustej bazie, a `uploads-gc`
skasował 189 z 190 plików starszych niż godzina. Startowa kopia w tej samej minucie nadpisała kopię
o tej samej nazwie (`takeSnapshot` celowo zastępuje kopię z tej samej minuty). Bezpiecznik
w `deploy/server-entrypoint.sh` zatrzymuje ten łańcuch na VPS. Do zrobienia: odtworzyć awarię
(prawdopodobnie bind mount Docker Desktop) i rozważyć, czy `uploads-gc` powinien w ogóle ruszać,
gdy baza nie ma żadnej kampanii.
*Zamknięte 24.10 — skutki zablokowane, przyczyny nie potwierdzono.* Awarii nie odtworzono (stosu brak, Docker Desktop). Dwa nowe bezpieczniki obok tego w `server-entrypoint.sh`: (1) `restoreSnapshot` kopiuje bazę do `<baza>.restoring` i podmienia ją `rename` dopiero po pełnej kopii, a `-wal`/`-shm` kasuje po kopii — przerwane kopiowanie zostawia starą bazę nietkniętą (`snapshots.test.ts`, „przerwane kopiowanie…”); (2) `uploads-gc` sprząta tylko katalogi kampanii, które są w bazie, a przy bazie bez kampanii nie rusza niczego (`uploads-gc.test.ts`, dwa testy). Wszystkie trzy czerwone bez poprawki. Umowy na górze `kopie`.

## Zamknięte 2026-10-18, druga sesja (T6b 6.6b, T5b z gatewayem, #79–#81)

**T6b 6.6b: dalszy ciąg marszu po „Złap oddech” dostawał `MOVE_PACE` (18.10).** Punkty trasy
jadą po drucie zaokrąglone do piksela (`sanitizeTokenPath`), a `token:walk` nie przyciągał końca
trasy do kratki (lądowanie przyciąga). Na kratce 490/11 px „Knajpy” przekątna z (400,9; 400,9)
do zaokrąglonego (356, 356) miała 2,851 m, czyli po `polylineMetres` (0,1 m) „2,9 m” zamiast
„2,8 m”, a pula Kowala miała w tej chwili 2,77 m (+0,05 luzu). Diagnoza logiem `[pace-debug]`
w przebiegu T6b od `po-T6a`. Poprawka: `token:walk` stawia ostatni punkt przez
`snapTokenPosition` — na sucho ocenia się trasę, za którą lądowanie zapłaci (`ffd9905`). Test:
`walk-approval.test.ts` („koniec trasy przyciąga się jak lądowanie”; bez poprawki czerwony).
T6b od `po-T6a` 18/18 z gatewayem. Umowa na górze `tura`.

**T5b i łańcuch z gatewayem po etapie 52 (15.10).** T5b → T6a → T6b od `po-T5a` 59/59 z gatewayem
(kroki `@llm` też), `po-T5`, `po-T6a`, `po-T6` zapisane na nowo. Po drodze dwa nieaktualne kroki
T5b: wynik „Miecz trafia…” (etap 55b — wynik akcji w Sieci idzie do kanału) stał nad listą pięter
okna Sieci i łapał klik (`closeNotices` w `fixtures/table.ts`; w aplikacji klik w pasek go zamyka,
a najechanie w pierwszych 800 ms nie wstrzymuje zegara), a 5.9 szukał przycisku Testu
Przeżywalności u MG, który od 17.10 rzuca serwer (rzut jawny — Strażnik to figura bota). Pułapki
w `testy`. Pełny przebieg i `40-odpornosc` — notatka sesji 18.10 (druga) w `POSTEP.md`.

**#79–#81 z T9b (triaż MG 18.10: naprawić).** #79: powód bramy AI tylko do MG, notka bota za
wierszem, który ją wywołał (`notice()` w `bot-turns.ts`, `deferView`); #81: notka lokalna
pamięta `afterId` i wraca na miejsce po ponownym połączeniu (`mergeNotes`); #80 nieaktualny od
etapu 53. `748487e`, T9b 15/15. Szczegóły w `testy-rejestr.md`, umowy w `boty` i `czat`.

## Zamknięte 2026-10-18 (zaległości z 10.10, 15.10 i 17.10)

**Bot przeładowuje tylko bieżący rodzaj naboju (17.10).** `buildTacticalStep`
(`realtime/bot-combat.ts`) zbiera pola „Przeładuj” paska do `TacticalStep.reloadAmmo`
(wiersz → `ammoId` ze `stockSwap`), a `executeDecision` dokłada je do `weapon:reload`. Zapas broni
w menu modelu bierze się z pola przeładowania (`stockOf`) — wcześniej przy samym śrucie w plecaku
broń miała `stock: 0`, więc „przeładowanie” znikało z menu, zanim w ogóle doszło do `NO_AMMO`.
Test: `bot-combat.test.ts` („reloads another kind of round…”, przy pustym zwykłym ładuje
przeciwpancerną z plecaka; bez poprawki czerwony).

**Figura rannej karty bez naklejki rany do pierwszego zapisu karty (17.10).** `token:create`
z `characterId`, `createCharacterToken` i przepięcie karty w `token:update` wołają teraz
`syncWoundStatuses` z PW karty przed rozgłoszeniem. Test: `tokens.test.ts` („stawia figurę
rannej karty…”, oba wejścia; bez poprawki czerwony). Umowa na górze `mapa`.

**Menu figury MG wychodzi poza dół okna (15.10).** `TokenContextMenu` mierzy menu po
wyrenderowaniu (`useMenuTop`: `ResizeObserver`, bo rozwinięte „🎯 Atak…” zmienia wysokość) —
menu, które nie mieści się pod kursorem, staje nad nim; wyższe od okna przewija się
(`max-height` + `flex-shrink: 0` w `05-tokens.css`). Oględziny: tymczasowy spec z `po-T6`,
MG w **Firefoksie** 1920 × 1080, Iskra w dolnym rzędzie „Knajpy” — menu z rozwiniętym „Atak…”
i statusami w całości w oknie, „🗑 Usuń” widoczne.

**Kwoty bez grupowania tysięcy poza oknem „Wymiana” (10.10).** `formatEd` w `SurgeryRequest`
(cena domyślna, wycena, „Wyceń na”, „Operuję za”, „Zgadzam się na”), `surgeryResolutionLabel`
(`formatEddies`) i w Kompendium (prośba do Medyka, montaż, instalacja, „Zainstaluj — …”,
„Znaleziony — montaż …”); „Dołóż — …” w kreatorze. Asercje T6a 6.3 poprawione („1 000 ed”,
„1 100 ed”), T6a od `po-T5` 13/13.

**Separator tysięcy w Firefoksie znika przy małym kroju (10.10).** Triaż MG 18.10: zwykła twarda
spacja. `formatEddies` grupuje U+00A0 zamiast wąskiej U+202F (pięć testów jednostkowych
przepiętych). Oględziny: Kompendium gracza w **Firefoksie** — „1 000 ed (Premium)”, „Zainstaluj —
1 000 ed”, „Znaleziony — montaż 5 000 ed” z wyraźnym odstępem.

**Przy okazji — „Wymienione: …” ginęło u tego, kto domknął handel (z etapu 55b, znalezione
w T6a 6.1).** Potwierdzenie ostatniej zgody (`trade:accept`) przychodzi po rozgłoszeniu
`trade:update` ze stanem `done`, a udane `noteAck('exchange')` zdejmowało cały temat razem ze
świeżą informacją. `noteAck` woła teraz `settleTopic` (zdejmuje odmowy i pytania, informacja żyje
swój czas), test w `notices.test.ts`; T6a 6.1 sprawdza komunikat od razu po zgodzie, bo żyje 4 s.

## Zamknięte 2026-10-10 (sesja siódma, zaległości spoza etapów)

**Testy leczenia i efektów nakładanych ręcznie przez MG.** Nowy `server/src/gm-care.test.ts`
(11 testów, MG i gracz na żywych gniazdach): (1) `character:update` z `hpCurrent` na karcie
gracza — echo karty i paska figury u gracza bez przeładowania, naklejki „Poważnie / Śmiertelnie
ranny” zakładane i zdejmowane na progach, PW ponad maksimum przycięte, ujemne → `INVALID_DATA`;
(2) `token:update { hp }` figury bez karty — przycięcie do 0–max, naklejki, gracz dostaje tylko
`hpShare`, gracz nie wpisze PW żadnej figurze (`FORBIDDEN`); (3) `character:rest` i
`character:use-dose` przez MG za postać gracza; (4) MG zakłada i zdejmuje stan na figurze
gracza, gracz nie (`FORBIDDEN`). (5) E2E `specs/50-przegladarki/t8c-leczenie` (3 testy z
`po-T6`): MG leczy strzałką PW na karcie, Marek (Firefox) widzi liczbę i pasek, efekt z „Efektów
czasowych” na karcie Marka. **Diagnoza przy okazji:** właściciel figury dostaje dwie paczki
`token:upsert` — publiczną (odsetek) i zaraz prywatną (liczby); test musi czekać na prywatną.
Triaż MG: ręczna zmiana PW **bez śladu** na czacie (`decyzje-i-uproszczenia.md`).

**Kwoty bez grupowania tysięcy w oknie handlarza (47b).** `formatEd` w
`components/exchange/items.ts` dla wszystkich trybów okna „Wymiana” i sekcji „Sklep” karty
NPC-a; „Gotówka: …” w kartach czatu łupu (`entryLines`) i transakcji (`dealLines`) przez
`formatEddies`. Asercje `t46a` poprawione („1 200 ed”, „Płacisz 1 344 ed”, „Płacisz 1 000 ed”).
Prośba do Medyka i przyciski instalacji w Kompendium zostały — nowa, węższa zaległość.

**Listy kart, które nie pomijały pojemników (46b2).** Decyzja MG: ukryć wszędzie, także w
archiwum. `isContainerCard` dopisane w wyborze karty bota i „Nastawieniu do postaci”
(`BotEditor`), w liście odpoczynku okna zegara (`ClockWindow`), w archiwum (`ArchivePanel`), a
poza listą z zaległości także w leczących „Lecz ranę” (`TreatInjury`) i w wyborze karty
w ustawieniach figury (`TokenContextMenu`; karta już podpięta zostaje widoczna).

**„Bijatyka 0 ed” na półce handlarza (znalezione 10.10 na zrzucie `t46a` 7-sklep-koszyk).**
Umowa 47b mówi, że gołe ręce nie jadą do sklepu, ale `cpredMerchantShelf` czytało listę broni
handlarza wprost, więc stały wiersz „Bijatyka” Pasera stał na półce za 0 ed (kupno i tak by nie
przeszło — `cpredTakeRows` odmawia). Poprawka: `cpredIsBareHandsRow` → `continue` dla gracza i dla
MG; test w `shared/systems/cpred/merchant.test.ts`, retest `t46a-` 17/17 i zrzut bez wiersza.

**Bot „podchodzi” do figury, przy której stoi (46c2, E2E 46c.9).** Decyzja MG: sąsiad nie jest
celem podejścia. `BotCombatFigure.adjacent` (zasięg ręki jak Pochwycenie), „podejście” znika
z menu, gdy każda widoczna figura jest obok, prompt dopisuje „tuż obok ciebie”. Sąsiada nadal
da się wybrać, gdy ktoś inny stoi dalej (enum celu wspólny), a wtedy serwer odmawia
`ALREADY_IN_PLACE` i bot ma poprawkę, jak dotąd. **„Przy okazji”:** pas w poprawce to teraz
`outcome: 'pass'` ze śladem odmowy („pasuje po odmowie”), nie druga odmowa. Testy: 3 w
`shared/bots/combat.test.ts`, 1 nowy i 1 poprawiony w `server/src/bot-combat.test.ts`.

Wpisy w brzmieniu sprzed zamknięcia:

**10.10.2026 — brak testów leczenia i efektów nakładanych ręcznie przez MG (do dopisania).**
Przegląd kodu potwierdził, że MG może to wszystko robić, ale testy pokrywają tylko część. Pokryte są
`character:stat-effect` (`stat-effects.test.ts`) i `token:effect` (`turn-effects.test.ts`). Brakuje:
(1) MG zmienia `hpCurrent` cudzej karty przez `character:update`: przycięcie do 0–max, naklejki ran
zdjęte po przejściu przez próg, nowy pasek PW figury u gracza bez przeładowania;
(2) MG zmienia PW figury bez karty z menu kontekstowego (`token:update`);
(3) MG wywołuje `character:rest` i `character:use-dose` za postać gracza (`requireOwnCharacter`
wpuszcza MG);
(4) MG włącza i wyłącza stany żetonu (`token:update { statuses }`), a gracz tego nie może zrobić;
(5) E2E: MG leczy z karty i nakłada efekt z panelu „Efekty czasowe”, a gracz widzi oba skutki.
Przy okazji do triażu MG: ręczna zmiana PW nie zostawia śladu na czacie.

**10.10.2026 — okno handlarza pisze kwoty bez grupowania tysięcy (47b, drobiazg).** Kompendium
i kreator pokazują „1 200 ed” (`formatEddies`, 47a), a `MerchantPane` (półka, koszyk, stopka
„Płacisz … ed”, kasa handlarza) i karty czatu operacji — surowe „1200 ed”. Przy cenniku domowym
czterocyfrowe kwoty są na porządku dziennym. Przy zmianie poprawić asercje `t46a` („1200 ed”,
„Płacisz 1344 ed”).

**09.10.2026 — listy kart, które jeszcze nie pomijają pojemników (46b2, do triażu MG).** Karty skrzyń
i stosów to karty NPC-ów, więc wpadają na listy, gdzie są szumem: wybór karty bota (`BotEditor`),
okno zegara z efektami czasowymi (`ClockWindow`) i archiwum (`ArchivePanel`). „Postacie”, walka,
Szczęście i rozliczenie miesiąca już je pomijają. Wiersz „Pięści” z okna „Wymiana” zniknął 10.10 (47b): Bijatyka jest teraz stałym wierszem
z urzędu, którego nie ma w oknach wymiany (własny wpis MG „Pięści” z T4a wypadł z łańcucha).

**09.10.2026 — menu tury bota proponuje „podejście” do figury, przy której bot już stoi (46c2, E2E 46c.9).**
Towarzysz „Kumpel” stał obok Pasera z pustym pistoletem; model wybrał „Podejście do: Paser”, serwer odmówił
`ALREADY_IN_PLACE` („Już tam stoisz…”), a w poprawce bot spasował — tura stracona, choć mógł ciąć bronią białą.
`availableBotCombatActions` (`shared/bots/combat.ts`) wpuszcza „podejście”, gdy tylko są figury i metry; nie
odsiewa celów w zasięgu ręki. Do triażu MG: przyciąć menu celów podejścia (figury dalej niż sąsiednie pole).
Przy okazji: `runStep` zgłasza `outcome: refused` także wtedy, gdy druga decyzja po odmowie to pas.

## Zamknięte 2026-10-10 (etap 47b)

**#72 „Dodaj tabelę” (T8c).** Diagnoza potwierdzona w kodzie: `saveRandomTable` i
`deleteRandomTable` szły przez `emitSceneAck`, więc potwierdzenie czekało w
`rollPresentation.deliver` na koniec animacji kości z wcześniejszego jawnego losowania. 10.10
padało już stale (3 razy z rzędu na nowym `po-T6`). Decyzja MG: zapis tabeli bez czekania —
`emitTableAck` w `socket.ts`, a rozgłoszenia `table:upsert` / `table:delete` idą `socket.on`, nie
`onPresented` (tabele widzi tylko MG, więc kolejność względem kości nie ma znaczenia; samo
losowanie zostaje w kolejce). Retest: `t8c-narracja` 6/6, `00-baseline` + `t8c-` 37/37. Wpis
w brzmieniu sprzed zamknięcia:

**04.10.2026 — migotanie T8c „#72 Dodaj tabelę” (pełny przebieg po 44c).** Serwer potwierdził
`table:upsert` po 13 ms, a formularz nie zamknął się w 3 s; chwilę wcześniej leciały kości 3D
jawnego losowania tabeli. Prawdopodobnie potwierdzenie czeka w `rollPresentation.deliver` na koniec
animacji (`emitSceneAck` w `socket.ts`) — nie sprawdzone. Powtórka pliku: 6/6. Do triażu MG: czy
formularz MG ma czekać na kości, czy test ma dłuższy limit.

## Zamknięte 2026-10-04 (T9b: odbiór etapu 44 „Konta MG”)

Pozycje 1, 2 i 4 zrobione w etapach 44a–44d i odebrane testem T9b (`testy.md` 6.5:
`t9b-dwie-grupy` 15/15 dwa razy, zero B0–B2, B3 #79–#81 w rejestrze). Pozycja 3 (paczka AI dla
innych MG) zostaje w `zaleglosci.md` — po becie. Wpis w brzmieniu sprzed zamknięcia:

**26.09.2026 — Wiele grup i wielu MG (decyzje MG przy projekcie testów, `testy.md`).** Kontekst:
VTT ma być serwerem dla kilku grup, każda z własnym MG. Dziś jest jedno konto MG (`User.role`
globalne) i jedna aktywna kampania dla wszystkich (`campaign:activate` przenosi każdego
połączonego gracza), a CLAUDE.md mówi „jedna aktywna sesja, nie optymalizuj pod multi-tenant” —
do poprawienia razem z etapem, który to zmieni. Cztery pozycje:

**03.10.2026 — pozycje 1, 2 i 4 rozpisane jako etap 44 „Konta MG” (44a–44d)** w sesji projektowej:
decyzje MG i podział w `etap-44-konta-mg.md` rozstrzygają wszystkie „do ustalenia w etapie” niżej
(próg bezczynności, zgoda per konto MG, kto zajmuje AI, konta osobne). Pozycje zostają otwarte do
ukończenia etapu; pozycja 3 dalej po becie.
**04.10.2026 — 44b zrobione** (izolacja kampanii, uploady per kampania, imienne linki): z pozycji 1
zostaje aktywna kampania per MG (44c), z pozycji 2 — 44c, z pozycji 4 — 44d.
**04.10.2026 — 44c zrobione** (kampania otwarta per MG, sesje i sloty, limit dwóch, bezczynność,
widok między sesjami; `CLAUDE.md` „Skala” poprawione): pozycje 1 i 2 czekają już tylko na odbiór
w T9b, z pozycji 4 zostaje 44d.
**04.10.2026 — 44d zrobione** (prośba o AI, zgoda per konto MG, „Udostępniam AI” z obecnością
i karencją 2 min, dzierżawa jednej sesji, „Przejmij AI”, brama przed gatewayem): pozycje 1, 2 i 4
czekają już tylko na odbiór w T9b; pozycja 3 dalej po becie.

1. **Osobne konta MG z otwartą rejestracją — WARUNEK BETY.** Każdy MG zakłada konto sam (otwarta
   rejestracja, własne hasło), widzi i steruje tylko swoimi kampaniami, botami, architekturami Sieci
   i scenami. Do zaprojektowania jako nowy etap przed 28. Testy: `testy.md`, etap T9. Uwaga
   z projektu testów: bez aktywnej kampanii **per MG** drugi MG, aktywując swoją kampanię,
   przeniesie graczy pierwszego — przy otwartej rejestracji to wyciek i sabotaż (waga B1), więc
   minimum izolacji aktywacji prawdopodobnie wchodzi już tutaj, nawet bez równoległej gry.
   **Rozstrzygnięcia MG z 26.09 (druga tura):** aktywna kampania **per MG wchodzi** do tego etapu;
   każdy MG ma własne hasło, gracze wchodzą **indywidualnymi (imiennymi) linkami**; pliki wgrane
   w kampanii są **za logowaniem**, tylko dla jej członków; boty innych MG są w becie
   **niedostępne** (gateway właściciela obsługuje tylko jego kampanie); **kompendium z
   `data/private/` na VPS jest wspólne** dla wszystkich MG i graczy.
   **Korekta MG z 26.09 (trzecia tura):** boty innych MG przestają być z góry niedostępne —
   MG może poprosić właściciela o dostęp do jego AI (pozycja 4).
2. **Równoległa gra najwyżej dwóch grup — WCHODZI DO BETY, do etapu „Konta MG” (decyzja MG
   z 26.09, trzecia tura; wcześniej „po becie”).** Serwer prowadzi **najwyżej dwie sesje naraz**
   (dwie aktywne kampanie różnych MG). **Slot zajmuje start gry, nie logowanie:** trzeci MG loguje
   się i przygotowuje swoją kampanię (sceny, karty, boty), a przy „Aktywuj kampanię” dostaje
   komunikat, że wszystkie miejsca są zajęte i serwer nie obsłuży większej liczby sesji
   równocześnie. Slot zwalnia MG, kończąc sesję, oraz serwer po bezczynności (próg do ustalenia
   w etapie; bez tego porzucona sesja blokuje miejsce na zawsze). Limit w konfiguracji (env,
   domyślnie 2), bo to granica VPS (8 GB / 4 vCPU), nie zasada gry. Wspólna karta GPU — pozycja 4.
3. **Paczka instalacyjna AI dla innych MG — PO BECIE.** Gateway + llama-server + model na PC MG
   z RTX serii 5000 i co najmniej 16 GB VRAM, łatwe uruchomienie; VPS nie ma GPU, więc bez tego
   inni MG nie mają botów (VTT degraduje się łagodnie). Ustalone: **RAG podręcznika buduje się
   lokalnie z własnego PDF-a MG** — paczka nie zawiera treści podręcznika ani `data/private/`.
   Do rozstrzygnięcia przy etapie: jak PC MG łączy się z VPS (VPS ma stały publiczny IPv4; domowe
   PC zwykle za NAT-em — kierunek do oceny: gateway sam otwiera połączenie wychodzące do VPS
   z kluczem konta MG) i jak VTT kieruje żądania AI kampanii do gatewaya jej MG. Oddzielone od
   testów bety decyzją MG z 26.09. Inni MG mają mieć możliwość **pobrania paczki** (np. odnośnik w panelu
   MG), która łatwo skonfiguruje ich komputer pod lokalne AI dla własnej sesji VTT.
4. **Prośba MG o dostęp do AI właściciela (decyzja MG z 26.09, trzecia tura) — do etapu „Konta MG”
   albo osobnego etapu zaraz po nim.** MG bez własnego AI wysyła z panelu MG prośbę do
   **właściciela instancji** o udostępnienie jego AI (gateway + llama-server na PC właściciela),
   żeby nie instalować paczki z pozycji 3. Ustalenia:
   - **Właściciel to osobna flaga konta, nie rola MG.** Domyślnie właściciel jest **graczem**
     w kampanii innego MG; prośbę widzi, gdy jest zalogowany (dowolna rola), i ją zatwierdza,
     odrzuca albo później cofa. Prośba czeka w bazie, dopóki właściciel nie wejdzie.
   - **Zatwierdzenie jest per kampania** (albo per konto MG — do ustalenia w etapie); tylko
     zatwierdzone kampanie wysyłają żądania do gatewaya właściciela, reszta ma boty niedostępne
     jak dziś (T9, punkt 8, zmieniony).
   - **AI obsługuje najwyżej jedną kampanię naraz** (jedno GPU, `--parallel 1`). Druga zatwierdzona
     kampania, gdy pierwsza gra, ma boty niedostępne z komunikatem „AI zajęte przez inną sesję”
     i działa w pełni bez AI (łagodna degradacja). Do ustalenia w etapie: kto zajmuje AI (pierwszy
     start sesji?) i czy własna kampania właściciela ma pierwszeństwo.
   - **Kanał: Tailscale, jak w etapie 28** — VPS woła gateway po adresie tailnetowym, gateway nie
     słucha na publicznym adresie, mimo że PC właściciela jest poza NAT-em.
   - Kolekcje RAG pamięci i bazy wiedzy są per kampania, więc dane jednej kampanii nie trafiają do
     botów drugiej — sprawdzić w etapie. RAG podręcznika jest wspólny, jak kompendium (pozycja 1).

## Zamknięte 2026-10-03 (czwarta sesja: poprawki #66, #68, #71–#78)

Zlecenie MG: „napraw błędy z rejestru”. Wszystkie dziesięć naprawione i retestowane w `b9873e8`;
rozstrzygnięcia MG i retest — notatka pod tabelą w `testy-rejestr.md`. Wpis w brzmieniu sprzed
zamknięcia:

**03.10.2026 — po T8c: triaż siedmiu nowych B3 i trzy potwierdzone B3 z T8b.** T8c (pobieżna
regresja) zamknięty 03.10 — `testy.md` 6.4. Zostaje:

1. **Triaż MG #72–#78 (B3, T8c)** — formularz tabeli losowej gubi pierwszy klik (#72), mylące zdania
   odmowy `/tab` (#73) i Lojalności u gracza (#75), pracownik Korpo bez imienia u gracza (#74), ✕ Taboru
   poza kartą w Firefoksie (#76), czerwone puste pola siatki Zdolności (#77), cytaty asystenta zasad bez
   inicjałów nagłówków (#78) — `testy-rejestr.md`; testy `test.fail` w `t8c-narracja` i `t8c-zdolnosci`.
2. **#66, #68, #71 (B3, potwierdzone, poza sesją poprawek 03.10)** — nagłówek tabeli wklejony do dwóch
   odpowiedzi Ścieżki Życia (`parse-manual.py`), wybór portretu przy wyczerpanej puli bez zdania
   „poproś MG”, drobiazgi kreatora i wejścia — `testy-rejestr.md`.

Potem refaktoryzacja pod osłoną suity (T8a–T8c w niej).

## Zamknięte 2026-10-03 (sesja po T8b: retest, triaż, wyścig listy figur)

Zlecenie MG: „zrób zaległości z `zaleglosci.md`” i grot celowania widoczny dla całego stołu.

- **Retest T5b → T6b z nową zasadą obrażeń — zielony.** Gateway w terminalu MG, przebieg we własnym
  oknie konsoli: `E2E_FROM=po-T5a pnpm test:e2e t5b- t6` — T5b 27/27, T6a padł na wyścigu w samym
  specu („Otwórz” w doku klikane, zanim okno handlu MG zdążyło wyskoczyć; obie strony miały okno na
  zrzutach). Poprawka specu (`openTradeWindow`: czeka na okno albo przycisk), potem `E2E_FROM=po-T5`
  T6a + T6b 31/31. #56 w rejestrze: retest OK.
- **Triaż #57–#71 — decyzje MG z 03.10:** wagi jak w propozycji (#62 B2, reszta B3); w tej sesji
  naprawione #57–#65, #67, #69, #70; #66, #68, #71 potwierdzone i zostają w `zaleglosci.md`; T8c —
  osobna sesja.
- **Wyścig listy `token:sync` (reszta #47) — zamknięty po stronie klienta.** Zamiast znacznika wersji
  pozycji: `applyTokens` trzyma pozycję figury jeszcze `WALK_LANDED_HOLD_MS` (2 s) po klatce końcowej
  (`holdsPosition` w `tokenStore.ts`). Lista nigdy celowo nie przesuwa figury, którą klient już ma —
  pozycja należy do `token:move` i do upsertu z `moved` — więc chwila wstrzymania nic nie kosztuje,
  a okno wyścigu to kilka `await`. Test: `token-store.test.ts` › „lista zbudowana przed zapisem
  lądowania…”.

- **llama-server i RAM — `--load-mode none` (zgoda MG na zatrzymanie gatewaya na czas pomiaru).**
  Te ~15,5 GB to zmapowany GGUF: przy domyślnym `auto` (= mmap) zbiór roboczy 12,2 GB, przy `none`
  i `dio` 1,1 GB, wolny RAM PC 12 → 23 GB, generacja bez zmian (52,1 tok/s), start 3–5 s z pamięci
  podręcznej systemu. Gateway podaje `--load-mode` z `GATEWAY_LLAMA_LOAD_MODE` (domyślnie `none`),
  tabela w `ai-gateway/README.md`. Pamięć prywatna (commit) zostaje ~16 GB — to zobowiązanie, nie
  rezydentna. Gateway po pomiarach uruchomiony ponownie we własnym oknie konsoli.

Treść wpisów sprzed zamknięcia:

**03.10.2026 — dokończenie po T8b i poprawce obrażeń (`029cd36`).** Trzy rzeczy na następną sesję:

1. **Retest T5b → T6c z nową zasadą obrażeń** (rozliczanie bez „Zastosuj”, Unik przed obrażeniami,
   #56). T5b pada na starcie bez gatewaya, więc najpierw gateway w terminalu MG
   (`pwsh ai-gateway/scripts/start-gateway.ps1`), potem we własnym oknie konsoli
   `E2E_FROM=po-T5a pnpm test:e2e t5b- t6`. Spec T5b jest już przestawiony (`noDodge`, bez
   „Zastosuj”), ale nie przeszedł ani razu. Po zielonym przebiegu: status #56 w `testy-rejestr.md`
   na „retest OK”, ten punkt do archiwum.
2. **Triaż MG #57–#71** (z T8b; #62 proponowany jako B2) — `testy-rejestr.md`.
3. **T8c** (pobieżna regresja obszarów) — `testy.md` 6.4, potem refaktoryzacja pod osłoną suity.

**01.10.2026 — Lista `token:sync` odczytana przed zapisem końcowej pozycji (reszta #47, niepotwierdzone).**
Po #47 klient nie bierze z listy pozycji figury w marszu (`noteMoveFrame`/`isWalking`
w `tokenStore.ts`), a upsert znanej figury rusza ją tylko z `moved`. Zostaje wyścig, którego
żaden przebieg nie pokazał: lista zbudowana po zapisie karty (`emitSceneTokensToPlayers`,
`findMany` przed `token.update` końcowego ruchu), a wysłana **po** końcowej klatce, ustawi
figurę z powrotem na starcie u gracza na scenie Dynamicznej — do następnego ruchu albo F5.
Okno to kilka `await` między odczytem a wysyłką; kierunek, gdyby wrócił: znacznik wersji
pozycji (licznik serwera stemplowany po zapisie końcowego ruchu i przed odczytem listy),
a klient odrzuca pozycję z listy starszej niż ostatni ruch figury.

**01.10.2026 — llama-server trzyma ~15,5 GB RAM-u, choć model jest w całości na GPU (T6c).**
Tuż po starcie, przy `--n-gpu-layers 999` i bez bufora promptów, pamięć prywatna procesu to
~15,5 GB, a sam plik GGUF waży 13,1 GB. Wygląda to na kopię wag w RAM-ie (tryb wczytywania
`--load-mode`, dawniej `--mmap`, build 10735). Na PC 32 GB to połowa pamięci, a przy stole MG
ma jeszcze VTT, przeglądarkę i Discorda. Do sprawdzenia: `--load-mode` / `--no-mmap` / `--mlock`
i czy RAM spada bez straty tok/s; wynik do `ai-gateway/README.md` (pomiary Qwen).

## Zamknięte 2026-09-25 (czternasta sesja — ostatnie pozycje, `zaleglosci.md` wyczyszczony)

Zlecenie MG: dokończyć zaległości albo — gdy ich nie ma — wyczyścić plik, żeby nie zjadał tokenów.
Wszystkie pozycje czekały na rękę, ucho albo decyzję MG; rozstrzygnięcia MG z tej sesji:

- **Dźwięk „kubek gotowy” w łańcuchu kreatora — wyciszony.** Gra przy pierwszym „Weź kubek”
  i przy każdym ręcznym wzięciu kubka, a nie przy kubkach ładowanych przez łańcuch po rzucie
  (pole `quiet` w `PendingCreation`, ustawiane w `rollCreationFromCup`; `DiceCup` daje mu klucz
  powiadomienia `null`). Sprawdzone w Chromium (Playwright MCP, MG, „Test2”): podsłuch
  `AudioBufferSourceNode.prototype.start` — łańcuch INT → REF → ZW → TECH → CHA dał jeden dźwięk,
  odłożenie i ponowne „Weź kubek” — drugi. Szkic MG wyrzucony, szkic Mary nietknięty.
- **Tempo maszynopisu (15 zn/s, limit 12 s) — MG: dobrze, zostaje.**
- **Płynność przewijania karty i kroku Umiejętności — zmierzona automatem, bez zastrzeżeń.**
  Chromium, okno 1500 × 900, monitor 160 Hz, kółko po 60 px co 16 ms, `Emulation.setCPUThrottlingRate`:
  karta Portosa (`.sheet-body`, 1854 px) i krok Umiejętności (`.creator-body`, 1168 px) w nocy i w dzień
  — przy 1×, 4× i 6× **160 kl./s, p95 6,3 ms, zero klatek > 50 ms**; przy 10× p95 6,4 ms; przy 20×
  średnio 117–135 kl./s, p95 12–25 ms, najwyżej 2 klatki > 50 ms (dzień odrobinę ciężej niż noc).
  Zastrzeżenie: dławione jest tylko CPU, nie GPU — gdyby na słabym laptopie gracza przy stole jednak
  szarpało, winna będzie raczej warstwa z maską (kompozycja), a nie JavaScript.
- Reszta (siła kafla papieru, tempo sesji zero i gest ręką w kreatorze, pełny ekran (2) i (5),
  polszczyzna Qwen, wsparcie 10) przeszła do `POMYSLY.md` jako krótka lista „przy stole”; decyzje
  z 11.09 do `decyzje-i-uproszczenia.md` („Zakres VTT”), wskazówka z 20a do pułapek `boty`.

### Dawna treść `zaleglosci.md` w chwili wyczyszczenia (bez zmian)

**Zamknięte 25.09 (trzynasta sesja): karta czekająca na MG, okno z bliska (42a), kadr portretu,
reszta skóry chromu z automatu i trzy drobiazgi z `POMYSLY.md`.** Kreator przeszedł do końca
(`Tester`, Firefox) — pas „Czeka na MG”, 197 wyłączonych kontrolek i „Przyjmij do gry” odblokowujące
kartę na żywo z żetonem na scenie. Planer gracza obchodzi zamknięte okno z bliska w Dynamicznej.
Po drodze **błąd spoza listy: menu figury gasło w chwili otwarcia** (Chromium i Firefox, obie role)
— naprawione. Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 25.09 (dwunasta sesja): kolejka, handel, drobne odmowy, sklep 3b — i Safari/iPad poza zakresem.**
**Decyzja MG z 25.09: Safari i iPada nie testujemy ani nie dostosowujemy** — wszystkie pozycje
„Safari/iPad” zdjęte z tej listy, nie wracaj do nich. Playwright MCP (MG w Chromium, `Tester`
i „Handlarz” w dwóch przeglądarkach) domknął: podwójny klik „Kończę turę” przy dwóch figurach gracza
pod rząd i pas 13 uczestników, **handel dwóch graczy** (przeciągnięcie myszą w Firefoksie ląduje za
pierwszym razem), `SELF_INSTALL`, „Zainstaluj” gracza bez podstawy, pistolet przy karabinie
w rękach (slot i dymek pod celownikiem), **kosz grupowy** z kartami, całe 3b (motyw dzienny karty
wpisu, wąskie okno, zakup przy wyjątku MG) i baner bez portretu. Po drodze **trzy błędy spoza
listy**: pas kolejki ucinał aktywnego na pierwszym miejscu, kursor paska trzymał schowaną broń,
a kosz grupowy pisał „2 kart”. Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 25.09 (jedenasta sesja): favicona i oględziny, których automat z Chrome nie umiał.**
Playwright (biblioteka, prawdziwy kursor, okno na wierzchu) budzi `onAimHover` i nie dławi marszu,
więc domknął **dymek pod celownikiem z 41**, **całe 42b** (karta „Bariera zatrzymała cios” i napis
„BARIERA”), **całe 14.09** (przycięcie budżetem pod mgłą, przerwanie „ktoś w polu widzenia”, marsz
do końca) i odmowę wręcz przez siatkę z 42a. Z pełnego ekranu i zgody MG odhaczona większość.
Po drodze **błąd spoza listy**: okienko wyboru miejsca trafienia siadało na dymku celownika i zasłaniało
„Głowa bez ochrony” — od dziś stoi nad kursorem. Stos figur na jednej kratce to **decyzja MG, nie
błąd** (`decyzje-i-uproszczenia.md`). Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

Lista rzeczy **otwartych**, przenoszona między etapami; wyprowadzona z `POSTEP.md` 22.08.2026,
żeby nie obciążała pliku czytanego na starcie każdej sesji. Czytaj ją, gdy siadasz do
odhaczania zaległości albo dotykasz etapu, który tu występuje — nie rutynowo.

Zamknięte pozycje — z całą diagnozą i opisem naprawy — są w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 25.09 (dziewiąta sesja): strzykawka bezigłowa, `ruff format`, wyszarzona karta
czekająca na MG.** Zastrzyk siłą (s. 150) działa z karty guzikiem „Siłą” — obejrzany na
kampanii-śmieciu (pudło, dawka została). Po drodze wyszedł **błąd spoza listy**: okno edycji
żetonu z rozwiniętymi „Statystykami bojowymi” miało ~1100 px i chowało „Zapisz” pod krawędzią
ekranu — naprawione dla wszystkich dialogów (`.dialog` z limitem wysokości i przewijaniem).
Wsparcie 10 zostaje decyzją MG. Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 24.09 (druga sesja): zaległości lokalnego LLM — na nowym modelu Qwen3.8-27B.**
MG przełączył model z Qwythos-9B Q8_0 na **Qwen3.8-27B UD-Q3_K_XL** (build 10735); wszystkie
oględziny poszły na nim. Odhaczone na żywym modelu: 19a (obie), 19b, 19c (obie — map-reduce na
sztucznym logu 2432 linii), 20a (tryb kontrolowany), **cały 20b** i 24c (obie ścieżki).
Znalezione i naprawione **trzy błędy**: gateway nie egzekwował budżetu myślenia na nowym buildzie
(pytanie o zasady — 30 s i pusta odpowiedź), **bot w walce przechodził przez ściany i siatki
stojące na liniach kratki** (podwójne pół kratki w `canStep` od 23.08) oraz niegramatyczna kotwica
relacji przy ±3. Do tego dwie poprawki promptów z A/B na żywo (relacja + podpis konta gracza,
zakaz powtarzania zdań) i nagłówek screamsheetu zwykłą pisownią (decyzja MG). Maszynopis zawężony
do tempa. Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 13.09 (piąta sesja): zasłona figur 42c w komplecie i przerwany marsz cofający figurę
za róg.** Oględziny 42c domknięte na „Test Brak sceny": obejście końca bariery pod mgłą
i w Dynamicznej, odznaczenie „Zasłania figury" z karty. Po drodze wyszedł błąd spoza listy —
przerwanie „ktoś w polu widzenia" zaokrąglało figurę wstecz za róg, więc gracz utykał na końcu
bariery; naprawione (lądowanie na polu, w które figura wchodziła) i obejrzane. Z 42a i 42b
odhaczone: klamka bramy u gracza (z daleka, na kłódkę, otwarcie i zamknięcie), trasa
w Dynamicznej, zmiana rodzaju z karty segmentu i wygląd otwartej bramy na warstwie MG, brak pola OB
na karcie ściany, drzwi i okna. Decyzja MG do `POMYSLY.md`: planer gracza pod mgłą ma chodzić tylko
po odsłoniętym (kod na inną sesję). Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 13.09 (czwarta sesja): planer gracza bez zwykłych ścian poza Dynamiczną.** Ściany jadą do
planera, pod mgłą przycięte do odsłoniętej podłogi (decyzja MG). Oględziny 42a–42c w tej samej sesji
wykazały **dwa regresy z 42c** — gracz na mgle albo scenie otwartej tracił trasę kliknięciem, a F5
obok bariery zasłaniającej gubił przeszkody planera — i usterkę układu pola „Zasłania figury";
wszystko naprawione i obejrzane. Trzy pozycje barier zawężone niżej (pozycja 42c przeniesiona z tego
nagłówka do „Pozycji"). Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**11.09 — decyzje MG do rzeczy zgłoszonych po sesji kamery (żeby nie wracały jako pytania):**

- **„Ani piksela czerni" zostaje.** Gracz przy maksymalnym oddaleniu nie obejmie całej mapy
  40 × 30 na szerokim oknie i **tak ma być** — „może sobie poprzesuwać albo odpowiednio rozciągnąć
  okno". Nie proponuj powrotu do wariantu „cała mapa z czarnymi pasami".
- **Mapa powitalna zostaje bez wyznaczanego punktu startu** — zawsze środek dolnej krawędzi.
  Tło nie ma wiersza w bazie, w którym MG mógłby punkt zapisać, i nikomu to nie przeszkadza.
- **Czarne pole gracza pod nieodsłoniętą mgłą jest zachowaniem, nie usterką** — ale czyta się jak
  awaria: MG sam „miał obawy, że jest zepsuta", patrząc na własną scenę z widocznością `fog`.
  Nic z tym nie robimy; warto o tym pamiętać przy oględzinach i przy pierwszej sesji z drużyną.
- **Usterka „MG widzi «Brak sceny» po własnej aktywacji" zostaje na tej liście** (wpis niżej) —
  MG ją przyjął; **naprawiona i obejrzana 12.09** — zamknięta, opis w archiwum.
- **Pełny plik „StrefyPrzemysłowej" (2896 × 2176) — nie teraz (decyzja MG z 12.09).** Siatka jest
  poprawiona wpisem „40 kolumn" (36,2 px) na obecnym pliku 1448 × 1086. Wgranie większego pliku
  **przesunie całą scenę**: wgranie ustawia rozmiar sceny na wymiary pliku, a figury, ściany, mgła,
  rysunki i światła leżą w pikselach świata — bez przeskalowania ×2 wszystko zjedzie do lewej
  górnej ćwiartki. Do tego ten plik nie dzieli się równo (72,4 px w poziomie, 72,53 w pionie).

**Zamknięte 13.09 (trzecia sesja): cztery drobne usterki z oględzin 13.09 i jeden błąd spoza listy.**
Odmowa strzału bronią spoza rąk ma dwa zdania — „Broń jest w kaburze — dobądź ją (bez Akcji)", gdy
broń mieści się w wolnych rękach (także obok jednoręcznej broni w drugiej ręce), i dotychczasowe, gdy
trzeba coś odłożyć (decyzja MG). Notka „Instaluję…" w kompendium czeka na odpowiedź serwera, a przy
odmowie mówi to samo co czat — dotyczy też „Dodaj za darmo". Drugi szkic screamsheetu nadpisuje pola,
ale pustym leadem niczego nie kasuje (decyzja MG). Szybki edytor 38a mówi prawdę o PW bez „Paska HP"
i przy Wartości bojowej blokuje Umiejętność, Unik i poziomy Testów — **Cechy zostają**, bo REF liczy
Inicjatywę. Spoza listy: okno edycji żetonu zawieszało „Zapisywanie…" po odmowie zasięgu widzenia.
**Nic z tego nie było oglądane w przeglądarce** — nowa pozycja niżej. Diagnozy w
`archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 13.09 (druga sesja): nazwa figury w kartach czatu, zdanie „Minęła minuta" i „bez ran"
u gracza.** Karty czatu piszą alias figury u wszystkich, MG też (decyzja MG), a przy pustym aliasie
„Nieznajomy"; przy okazji okno przeszukania przestało pisać graczowi prawdziwą nazwę, a Czarny LOD
gubił alias przez zawężony typ żetonu. Zdanie „Minęła minuta … wraca: …" ma test na żywych gniazdach.
„Bez ran" obejrzane z konta Tony'ego w jego turze na „StrefiePrzemysłowej" — kolejka nieruszona.
Tej samej sesji na kampanii-śmieciu obejrzane: alias na czacie oczami gracza, szybki edytor 38a
z koszem pojedynczym, wyszarzony slot z 41 i odmowa `MISSING_FOUNDATION` u gracza — pozycje 38a,
41 i odmów montażu zostają otwarte z zawężonym zakresem. Cztery nowe drobne usterki w „Pozycjach".
Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 13.09: cyberdek netrunnera Korpo i „Dodaj za darmo".** Pracownik z HR-u dostaje
prawdziwy deck z Programami z kompendium, a Programy bez wpisu lądują w notatkach karty. „Dodaj za
darmo" przy cyborgizacji zostaje, jak jest (decyzja MG), a tooltip mówi, że wszczep wchodzi bez Testu
montażu, ale z rzutem na Utratę Człowieczeństwa. Diagnozy w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 12.09 (siódma sesja): Stym** — razem z Edytorem bólu (decyzja MG) i z błędem spoza
listy: stan ran statysty liczony z BC i SW zamiast z wydrukowanych PW. Oba obejrzane w przeglądarce
na kampanii-śmieciu; diagnozy w `archiwum/zamkniete-zaleglosci.md`. **Żadna nowa pozycja nie została
otwarta.** Dwie istniejące dostały dopisek z weryfikacji: „Dodaj za darmo" (w dużej części
nieaktualne) i cyberdek netrunnera Korpo (w bazie nie ma zespołów).

**12.09 (pełny ekran, zlecenie MG poza etapami): zostały (2) i (5) — ręką MG.** 25.09 (jedenasta) Playwright w widocznym oknie odhaczył (1), (3) i (4) w Chromium oraz (6) w Firefoksie — szczegóły w archiwum. Syntetyczne Esc z automatu nie dochodzi do obsługi przytrzymania w samej przeglądarce, a `window.confirm` automat zamyka sam, więc (2) i (5) zostają dla MG. Przełącznik
„Pełny ekran" (⚙ Ustawienia → Widok, `fullscreen.ts`) jest zrobiony i pokryty testami. W przeglądarce
odklikane: pole, podpowiedź w wariancie „przytrzymaj Esc", zapis w `localStorage`, guzik „⛶ Wróć do
pełnego ekranu" oraz wywołania `requestFullscreen` z automatu (klik i klawisz) przy aktywnym geście.
**Samego pełnego ekranu claude-in-chrome nie zobaczy** — Chrome odmawia schowanej karcie (pułapka
w `ogledziny`); Playwright (okno na wierzchu) widzi go normalnie. Lista kontrolna:
(1) zaznaczenie pola wchodzi od razu, odznaczenie wychodzi;
(2) krótkie Esc zamyka rzeczy w VTT (np. zdejmuje zaznaczenie figury), a przytrzymane wychodzi
z pełnego ekranu **bez** schodzenia po całej drabinie — **krótkie Esc sprawdzone 25.09** (przerwało
marsz w pełnym ekranie Chromium); **przytrzymane zostaje dla MG**;
(3) F5 → pierwszy klik wraca do pełnego ekranu, ale po wyjściu przytrzymanym Esc kolejne kliknięcia
**nie** wciągają z powrotem;
(4) wylogowanie wychodzi, zalogowanie i dołączenie wchodzą;
(5) okno `window.confirm` i wybór pliku portretu — czy zdejmują pełny ekran (niesprawdzone, może
zależeć od przeglądarki) — **zostaje dla MG**;
(6) Firefox: Esc wychodzi od razu, a podpowiedź pola mówi to wprost.
Na `http://217.154.210.181:8088` Keyboard Lock nie działa (brak HTTPS) i Esc wychodzi od razu —
to nie regres; zadziała na `vtt.tatanga.eu` po etapie 28.

**05.09 (etap 39 — efekty czasowe na Cechach):** etap **zamknięty w komplecie z oględzinami**
w tej samej sesji — pozycja „nie był oglądany" żyła kilkanaście minut. Przez przeglądarkę przeszły
wszystkie trzy kawałki UI (panel na karcie, małe pole „z" pod Cechą, chipy w pasku figury), obie
role (MG i `Tester` przez `[::1]:5173`), obie drogi liczby (wpisana i notacja `−1k6`), podłoga
Cechy, zdejmowanie ⌫, wygasanie skokiem zegara i **przeliczanie odliczania przy ruchu zegara**.
Znaleziona i naprawiona **jedna usterka układu**: pole „ile" miało 4,5 rem, przez co podpowiedź
„−2 albo −1k6" ucinała się na „−1k" — czyli gubiła dokładnie tę połowę, która mówi, że wolno
wpisać notację. **Żadna nowa pozycja nie została otwarta.** Ścieżka Czarnego LOD-u (Nerwosol
nakładający się sam) **nie była klikana w przeglądarce** — stoi na teście na żywych gniazdach
w `netcombat.test.ts`, a obejrzenie jej wymagałoby zbudowania na poligonie Sieci architektury
z Programem `statDrain`; uznane za nieopłacalne wobec pokrycia testem.

**05.09 (etap 33 — kopie zapasowe):** **żadna nowa pozycja nie została otwarta**, a etap
zamknięto w komplecie z oględzinami. Naprawiony po drodze **jeden błąd** (polski znak w nazwie
pobieranego pliku wywracał trasę eksportu błędem 500) i **jedna usterka układu** (polecenie
`restore` w podpowiedzi łamało się w środku słowa). Do sprzątnięcia ręką MG: dwa katalogi
`przed-przywroceniem-*` w `data/private/backups/`, zostawione po teście przywracania — kosz na
nie został w trakcie sesji odrzucony.

**04.09 (trzecia sesja):** zamknięte **trzy pozycje z `POMYSLY.md`** o cyborgizacjach — PT
montażu z Testem Chirurgii, odmowy „nie ma w co tego wszczepić" i EMP nazywający dwie wyłączone
cyborgizacje. Otwarte **dwie** pozycje, obie niżej: odmowy nieoglądane na koncie gracza oraz
„Dodaj za darmo", które omija cały montaż. Naprawione przy okazji **dwa błędy**: Borgizacje
liczone jak rodzina wymagająca podstawy (karta pisała nad Ramownicą „brak cyborgizacji
podstawowej") i **„Cofnij" zostawiające zegar statusu w `statusData`** po zdjętej naklejce.

**Zamknięte 04.09 (druga sesja):** paczka **„oczy i uszy"** — **wybuch i chmura gazu na mapie**,
**rzut obrażeń obszaru z 16d**, **„usuń wszystkie osłony" z 16c** i **przechylenie figury dla
stanu „nieprzytomny"**. Piąta pozycja — **dźwięki walki** — jest zmierzona, ale czeka na ucho MG
i została w `POMYSLY.md`. Przy okazji naprawiono **dwa błędy** (guzik „Obrażenia" przy amunicji
bez obrażeń; importer wycinający `thrown`, `maxRangeM` i `ammoIds`) oraz **jedno losowe
migotanie testu** (`bot-actions.test.ts` porównywał cuid z „bot"). Diagnozy i opisy napraw —
w `archiwum/zamkniete-zaleglosci.md`; **żadna nowa pozycja nie została otwarta**.

**Zamknięte 04.09:** **wszystkie cztery pozycje „etap 30x nie był oglądany w przeglądarce"**
— 30a, 30b, 30c i 30d przeszły przez przeglądarkę w komplecie, jedną kartą („Frank")
przestawianą kolejno na dziewięć Ról. Sześć znalezionych błędów naprawiono w tej samej sesji;
diagnozy i opisy napraw w `archiwum/zamkniete-zaleglosci.md`. Jedna pozycja została otwarta —
**cyberdek pracownika Korpo**, niżej.

**Zamknięte 03.09 (trzecia sesja tego dnia):** **farmaceutyki bez zapasu dawek**
i **Ustabilizowanie bez zasięgu**. Przy okazji doszło naturalne leczenie PW, którego projekt nie
miał wcale (wpis z `POMYSLY.md`). Diagnozy i opisy napraw w `archiwum/zamkniete-zaleglosci.md`;
jedna pozycja została otwarta — **Stym**, niżej.

**Zamknięte 03.09 (druga sesja tego dnia):** oba długi higieny — **czerwony `tsc --noEmit`**
na serwerze i **losowo padający zestaw testów**. Migotanie miało **cztery** przyczyny, nie jedną;
diagnozy i opisy napraw w `archiwum/zamkniete-zaleglosci.md`.

**Zamknięte 02.09 (druga sesja tego dnia):** trzy błędy z oględzin etapów 31 i 32 — wybór
amunicji dla broni podwieszanej, nazwa dodatku w chmurce nad celem i odmowa `character:update`
zostawiająca na karcie wartość, której nie ma w bazie. Wszystkie naprawione **i obejrzane
w przeglądarce**; diagnozy i opisy napraw w `archiwum/zamkniete-zaleglosci.md`.

#### Pozycje

- **24.09: rzuty kreatora przez kubek — do oceny MG przy stole.** Obejrzane automatem (łańcuch
  Cech i Ścieżki, przerzut MG, skrót MG). **Zostają ręką MG:** (1) **dźwięk „kubek gotowy” po
  każdym rzucie łańcucha** — gra przy każdym ponownym załadowaniu, czyli ~10 razy przy Cechach;
  jeśli męczy, wyciszyć go dla `chain` w `DiceCup.tsx` (`notificationKey`); (2) tempo sesji zero
  z ~25 osobnymi kartami na czacie (10 Cech + ~15 tabel Ścieżki); (3) prawdziwy gest ręką —
  automat rzucał jednym przeciągnięciem.

- **18.09: skóra chromu „stara kartka” — obejrzana tylko automatyką.** W Chrome (MG, Poligon,
  1568×781): dzień i noc, okno ustawień, Panel MG, górny pasek z kolejką inicjatywy. 25.09
  (dwunasta) w Firefoksie: okno handlu, Kompendium w obu motywach, pasek gracza, dialogi `confirm`.
  25.09 (trzynasta) w obu motywach: handout i okno oględzin (Firefox, gracz), menu figury (gracz
  w Firefoksie, MG w Chromium), karta obiektu sceny (Chromium — belka czerwona z pęknięciami także
  w dzień, pola liczbowe od tej sesji na papierze). **Zostało ręką MG:** siła kafla
  (`DAY`/`NIGHT` w `tools/art/chrome-paper.py`).

- **16.09: skórka „stara kartka” karty i kreatora (naprawa 2c) — została płynność.**
  Obejrzane w Chrome: karta (4 zakładki), kreator (7 kroków, okno strat), oba motywy, okna 1708×882
  i 1102×576; **18.09 (odbiór 3d):** portret na papierze w obu motywach — wytarcia go omijają.
  Zostało: **płynność przewijania** długiej karty i kroku Umiejętności na słabszym laptopie gracza
  (warstwa z maską nad całą stroną). Prawdziwe powiększenie przeglądarki 125/150% ręką MG —
  **zdjęte 18.09 decyzją MG** („ze zmian w tym elemencie rezygnuję”).

- **Wsparcie poziomu 10 nie pamięta „tej samej sprawy". 25.09: MG — zostaje na liście, nie ruszamy.** RAW: „po tym pierwszym wezwaniu na
  kolejne przybywają **ci sami** dwaj funkcjonariusze, dopóki wezwanie dotyczy tej samej
  »sprawy«, aż do jej zamknięcia lub śmierci tych funkcjonariuszy" (s. 159). VTT stawia za
  każdym razem nowe figury z pełnymi PW. Wymaga pojęcia „sprawy", którego projekt nie ma —
  najbliżej jest wątek dziennika kampanii z 24b. Zapisane, bo to jedyna kategoria, w której
  ciągłość jest zasadą, a nie kolorytem.

- **Maszynopis wypowiedzi NPC-a (09.08) — zostało tylko tempo, do oceny MG.** Obejrzane 24.09
  automatem w widocznej karcie MG (kampania-śmieć, Qwen3.8-27B): tekst przyrasta porcjami po
  kilka–kilkanaście znaków, czyli całymi wyrazami (2); przy dwóch botach wezwanych jednym zdaniem
  druga wypowiedź stoi pusta, dopóki pierwsza się nie dopisze (3); po F5 linie z historii mają
  pełną długość od pierwszej klatki (4). **Zostaje (1) tempo** — 15 zn/s z limitem
  `MAX_DURATION_MS` = 12 s na linię; wypowiedź 27B (300–450 znaków) pisała się 8–9 s. Jeśli przy
  stole za wolno albo za szybko, zmienia się `CHARS_PER_SECOND` w `packages/client/src/typewriter.ts`.

- **24.09: polszczyzna Qwen3.8-27B UD-Q3_K_XL — do obserwacji przy stole, nie kodu.** Wyraźnie
  lepsza niż w 9B (streszczenie 2432 linii bez jednego błędu), ale Q3 zostawia potknięcia odmiany
  i słowa-widma: „z mojej baru”, „ten piwo”, „serce Babcie Ruth”, „to cywil, a nie targe”,
  „ty szkodzie”; w screamsheecie (T 0,9) „zdołały odparta atak”, „kulebionych pocisków”,
  „zwykła napad”. Obniżka temperatury screamsheetu do 0,7 pomagała niewiele (A/B po 3 próbki),
  więc została 0,9; nagłówek pisze się od 24.09 zwykłą pisownią (decyzja MG). Dźwignie, gdyby
  przeszkadzało: lekcja bota („Mów poprawną polszczyzną”), mocniejszy kwant, gdy zwolni się VRAM.
  Notatkę relacji pisz **do bota w drugiej osobie** („Stym uratował ci bar”) — model przepisuje
  notatkę w trzeciej osobie i potrafi mówić o rozmówcy jak o kimś obok.

- **Etap 20a — gdy bot „nie chce rzucić", zajrzyj do dziennika decyzji.** Przy oględzinach „Kolec, rzuć
  na Wygadanie" wróciło jako „rozmowa" — i słusznie: **„Wygadanie" nie jest umiejętnością CP RED**, a Kaya
  nie ma żadnej umiejętności perswazji. `data/private/bot-decisions.jsonl` (gitignore, jedna linia JSON
  na decyzję) ma pole `options` z pełnym menu, które bot dostał — to zwykle wystarcza za diagnozę.

- **⚠️ ZANIM ODHACZYSZ COKOLWIEK NIŻEJ: przeczytaj `docs/testy/sesja-testow-walki-2026-08-08.md`.**
  Sesja 08.08 zbudowała **gotowy poligon testowy** (kampania „Poligon bojowy", scena
  „Strzelnica", pięć uzbrojonych figur — nie buduj go od nowa) i **odklikała dużą część list
  poniżej**: całe 16d (**wraz z rzutem obrażeń obszaru — odklikanym 04.09**), punkty 1–6 z 16g, tryb turowy u MG, ruch
  i budżet, atak z mapy, PT z odległości, obrażenia, ablację pancerza, „Cofnij", ogień ciągły
  i zaporowy oraz menu kontekstowe tokenu. Plik zawiera też **plan dokończenia** (16h, osłony,
  zwarcie, Test Przeżywalności, strona gracza), trzy znalezione błędy i — ważne — **korektę
  dwóch „pułapek dev"**: menu kontekstowe _działa_ (nie dowozi go tylko `right_click` z CDP),
  a `window.confirm` da się przechwycić i nie zawiesza sterowania.
  **Druga sesja tego samego dnia** domknęła: resztę 16h (usypiająca, EMP, dym, „Minęła
  minuta", poprawka naboju inteligentnego, formularz amunicji w kompendium), **całe osłony
  16c u MG** (**wraz z „usuń wszystkie" — odklikanym 04.09, z Ctrl+Z**), **etap 15 — śmiertelne rany, Test Przeżywalności,
  śmierć i Ustabilizowanie od zera**, **Pochwycenie z „Broń się"** z 14d, monity początku
  tury z 14e i zakładkę „AI". Doszły błędy **#7** (etykieta odchylenia granatu) i **#8**
  (klik narzędziem osłon przecieka do warstwy gry) — **oba naprawione 22.08**.
  Ustalenie ważne dla reszty list: **odmowy statusowe są u MG niesprawdzalne** —
  `realtime/movement.ts:216` zwalnia MG z blokad, więc wszystko, co „ma odmówić ruchu",
  trzeba oglądać na koncie gracza.
  **Odklikane 27.08 na koncie `Tester`:** żeton gracza ze statusem **Nieprzytomny** nie ruszył
  się z miejsca, na czacie stanęło „Nieprzytomny token nie może się poruszać.", a wszystkie
  Akcje w panelu postaci były wyszarzone.

## Zamknięte 2026-09-25 (trzynasta sesja — karta czekająca na MG, okno z bliska, skóra, drobiazgi)

Narzędzie: **Playwright MCP** — MG w Chromium, `Tester` w Firefoksie (kampania „Oględziny 12.09”,
scena „Test Brak sceny”), potem `avatar9` w Firefoksie na Poligonie („Korytarz 16e”). Stan
ustawiany osobnym gniazdem `socket.io-client` z konsoli MG (`campaign:activate`, `scene:activate`,
`wall:create`, `token:update`, `character:update`). Na koniec aktywna wróciła na „Test2”.

- **Karta czekająca na MG — żywa, od kreatora do przyjęcia.** Szkic `Testera` z warunkami
  (Kompletny Pakiet, 62 pkt Cech, 86 pkt umiejętności) przeszedł wszystkie kroki: Solo, Cechy 7/7/6×8,
  pula umiejętności do zera, dziedzina Nauki, język z listy, ksywa „Kruk”. Po „Utwórz postać”:
  karta z pasem „Po kreatorze zostało → Czeka na MG”, `<fieldset disabled>` z 197 kontrolkami,
  zakładki i ✕ żywe; w stopce kreatora „Szkic wyrzuca tylko MG” już nie wchodzi pod uchwyt okna
  (prawy margines stopki 2 rem, sprawdzone prostokątami: napis kończy się 5 px przed uchwytem).
  Panel MG: sekcja „Nowe postaci: gotowość do gry 1” z „Pokaż kartę / Przyjmij do gry”. Po przyjęciu
  u gracza bez przeładowania: `fieldset` włączony, pas zniknął, żeton „Kruk” stanął na (1300, 1300).
- **Okno z bliska w Dynamicznej (42a).** Tymczasowe zamknięte okno x = 3900, y 2000–2900 na lewej
  krawędzi pola `avatar9` (środek figury 1 m od szyby). Podgląd trasy na punkt za oknem prowadzi
  ślady wzdłuż szyby i dookoła jej dolnego końca — nie przez okno. Okno o pole dalej (3 m) zasłania
  wzrok, więc druga strona jest wtedy ciemna (pułapka w `ogledziny`). Okna usunięte.
- **Kadr portretu 4:3.** Obrazy testowe wgrane na żeton „Kruk”: 300 × 900 (1:3) — kadr pokazuje pas
  ok. 16–41% wysokości, „twarz” na 22% cała w kadrze, górne ~16% obrazu ucięte (portret całej
  postaci z głową przy samej górze straci czubek głowy); 1200 × 300 — środek w poziomie, cała
  wysokość, twarz widoczna. Zachowanie zgodne z `object-position: 50% 22%`; obraz zdjęty z żetonu.
- **Menu figury gasło w chwili otwarcia — błąd spoza listy.** Prawy klik Playwrighta (Chromium u MG,
  Firefox u gracza) nie zostawiał menu. Podsłuch zdarzeń: `pointerdown` na `canvas` otwierał menu,
  a `pointerup` i `contextmenu` szły już w `.context-menu-backdrop`, bo lewy górny róg menu (pod
  kursorem) jest od 18.09 ścięty `clip-path`. Tło zamykało menu na `contextmenu`. Sprawdzone, że to
  nie zmiana z tej sesji (cofnięta na czas próby). Naprawa: `MenuBackdrop` zamyka prawym przyciskiem
  tylko po `pointerdown` na sobie. Po naprawie: menu MG („Paser Oględzin”, PW, karta) i gracza
  („Przyjrzyj się… / Handluj…”) otwierają się prawdziwym klikiem, prawy klik obok zamyka.
  **Niepotwierdzone przy stole** — MG nie pamięta, czy menu działało mu ostatnio ręką.
- **Skóra chromu z automatu.** Handout (Markdown z nagłówkiem, listą, cytatem) i okno oględzin
  w obu motywach (Firefox), menu figury w obu motywach, karta obiektu sceny (bariera) w obu —
  belka czerwona z pęknięciami także w dzień. Białe pola liczbowe na karcie bariery i goły wybór
  pliku w handoucie poprawione regułą `:where(...)` (decyzja MG: globalnie, bez ryzyka).
- **Trzy drobiazgi z `POMYSLY.md` (25.09, dwunasta).** (1) Pole „Szukaj przedmiotu…” i lista postaci
  pod wpisem w Firefoksie — papier w obu motywach (`input[type='search']` w globalnej regule,
  `.compendium-assign select`). (2) Lista chirurgów: pacjent wyszarzony jako „… — to pacjent”
  z podpowiedzią „Poza galerią potrzebny jest ktoś drugi (s. 226).”; wybrany wcześniej chirurg,
  który stał się pacjentem, wraca na „Bez Testu montażu” (sprawdzone na Stymie z chwilową Chirurgią 3,
  przywrócone Farmaceutyki 3). (3) Stos figur: u gracza własne figury leżą nad cudzymi (`zIndex`),
  klik w stos Styma i „Za bramą” zaznaczył Styma; u MG kolejność bez zmian.

## Zamknięte 2026-09-25 (dwunasta sesja — kolejka, handel, drobne odmowy, sklep 3b)

Narzędzie: **Playwright MCP** (od tej sesji włączony). MG w Chromium (`localhost:5173`, hasło
z `secrets.env`), `Tester` w Firefoksie, drugi gracz „Handlarz” w drugiej karcie Chromium
(`[::1]:5173`). Kampania „Oględziny 12.09 — do usunięcia”, scena „Test Brak sceny”. Stan ustawiany
z konsoli przez moduły Vite (`await import('/src/socket.ts')`, pułapka w `ogledziny`).
**Decyzja MG: Safari i iPada nie testujemy ani nie dostosowujemy** — pozycje „Safari/iPad” (pas
kolejki, pas filtrów czatu, przeciąganie palcem w handlu, maska karty, `background-blend-mode`)
zdjęte bez oglądania.

- **Pas kolejki przy 13 uczestnikach — błąd spoza listy.** Tura Styma (inicjatywa 20, pierwszy
  w kolejce), a pas przewinięty o 135 px: z kafla zostało „ym 20”. `CombatBar.tsx` liczył środek
  z `chip.offsetLeft`, a `offsetParent` kafla to `<body>` (pas nie jest pozycjonowany), więc do
  wyniku wpadało 341 px lewego brzegu pasa. Naprawa: pozycja z `getBoundingClientRect()` względem
  pasa plus `scrollLeft`. Po naprawie: pierwszy aktywny przy krawędzi (`scrollLeft` 0), piąty
  z kolei dokładnie na środku (623/623 u MG, 620/620 u gracza, także po przewinięciu kółkiem na
  koniec). Kółko przewija pas (300 → 240 px, dojazd do końca = `scrollWidth − clientWidth`).
- **Podwójny klik „Kończę turę” przy dwóch figurach gracza pod rząd.** `dblclick` w Firefoksie
  zakończył tylko turę Styma, a tura przeszła na „Drugiego Testera”. Pilnuje tego `pending`
  w `useEndTurn` (`HudEndTurn.tsx`), zdejmowany dopiero, gdy kolejka ruszy.
- **Handel dwóch graczy (38c).** `Tester` (Firefox) → „Handel…” z ekwipunku → lista partnerów
  („Oględziny Korpo · 2 m”) → „Zaproś”; „Handlarz” (Chromium) dostał pasek „proponuje handel —
  Przyjmij / Odrzuć”. Przeciągnięcie kabla **myszą** wylądowało w polu za pierwszym razem
  (wątpliwość z 23.09 o `startDrag` się nie potwierdziła), ilość 2 → 1, gotówka 500, zgody obu
  stron, karta „Handel” na czacie, dymek „Wymienione”. Baza: Stym 4490 → 3990 ed i kabel 2 → 1,
  Korpo 0 → 500 ed i kabel 1.
- **`SELF_INSTALL` u gracza.** Lista chirurgów pokazuje tylko karty z Chirurgią, a Stym miał całą
  Medycynę w Farmaceutykach — na czas oględzin przestawiony na Chirurgię 1 + Farmaceutyki 2
  i z powrotem. Cyberoko (Klinika), pacjent i chirurg Stym: „Sam sobie tego nie wszczepisz — poza
  galerią potrzebny jest ktoś drugi (s. 226).” Pieniądze nietknięte (3990 ed). Próg sklepu na
  czas oględzin „Zawodowe”, bo wszystkie wszczepy z „Ulicznych” to cybermoda z galerii.
- **„Zainstaluj” gracza bez podstawy.** Chwytna Dłoń bez cyberręki: pod guzikiem „Nie ma w co
  tego wszczepić — ta rodzina wymaga najpierw cyborgizacji podstawowej (s. 111).”
- **Pistolet przy karabinie w rękach (13.09, trzecia sesja).** Slot pistoletu szary z „Masz
  w rękach co innego — schowaj tamto (Akcja) albo upuść, a potem dobądź tę broń.”; pistolet
  uzbrojony przyciskiem „Atak” z karty daje to samo zdanie w dymku pod celownikiem nad Paserem.
- **Kursor paska trzymał schowaną broń — błąd spoza listy.** Po „Schowaj” noża i „Dobądź”
  karabinu slot noża był jednocześnie uzbrojony (czerwona ramka) i wyszarzony, a pod paskiem
  stało „W ręku: Nóż testowy — kliknij cel na mapie”. Efekt auto-uzbrojenia w `CombatHud.tsx`
  kończył pracę, gdy kursor miał już jakąkolwiek broń tej figury. Naprawa: slot broni niesie
  `outOfHand` (`shared/hotbar.ts`, test), efekt wybiera na nowo, gdy uzbrojony slot wyszedł z rąk
  albo zniknął — pusty magazynek i wydana Akcja kursora nie ruszają. Obejrzane: schowanie noża →
  kursor pusty, dobycie karabinu → karabin, zamiana na pistolet → pistolet.
- **Kosz grupowy z kartami (38a) — i błąd językowy.** MG zaznaczył 12 figur (9 „Kolejka”, „Drugi
  Tester”, „Kosz A”, „Kosz B” z kartami NPC): „Usunąć ze sceny 12 figur? … nie można cofnąć.”,
  potem jedno pytanie o karty — „Usunąć też **2 kart** tych figur?”. Odmiana poprawiona przez
  `plural()` (1 kartę / 2 karty / 5 kart). Figury i obie karty usunięte.
- **Sklep 3b w komplecie.** Motyw dzienny karty wpisu w Kompendium (Firefox, `data-theme="day"`,
  `--cp-paper` #f4e2c8): kafle statystyk, tabela PT, „Dostępność: 1 — Uliczne (ustawione przez
  MG w tej kampanii)”. Zakup przy wyjątku MG: „Ciężki pistolet” (Zawodowe) z wyjątkiem na
  „Uliczne”, `Tester` „Kup — 100 ed” → 3990 → 3890 ed, broń na karcie. Okno 1102 × 576:
  plakietki kategorii i filtr typów zawijają się, wiersze z plakietką progu bez przepełnienia.
  Chipy filtru bez ikon przy pierwszym wyrenderowaniu to doczytywanie masek SVG, nie błąd.
- **Baner figury bez portretu** (ósma sesja) — na żywo w Firefoksie: inicjał w kółku, nazwa,
  pasek PW; u gracza pod „Kończę turę”.

## Zamknięte 2026-09-25 (jedenasta sesja — favicona i oględziny Playwrightem)

Narzędzie: biblioteka `playwright` ze skryptu w scratchpadzie (serwery MCP były wyłączone
w `settings.local.json`), MG w Chromium, `Tester` w Firefoksie, kampania „Oględziny 12.09 — do
usunięcia”, scena „Test Brak sceny”. Obie karty na wierzchu (`visibilityState: visible`),
kursor prawdziwy (`page.mouse`), Alt przez `keyboard.down('Alt')`.

- **Brak favicony (25.09).** Każde wczytanie strony zostawiało 404 `/favicon.ico`. Doszło
  `packages/client/public/favicon.svg` (kość d10 w `--cp-red` na polu `--cp-bar`) i
  `<link rel="icon" type="image/svg+xml">` w `index.html`. Sprawdzone w Chromium i Firefoksie:
  zero odpowiedzi ≥ 400 przy wczytaniu. Safari starsze niż 26 nie pokaże ikony SVG — bez 404,
  bo przeglądarka nie szuka `/favicon.ico`, gdy strona deklaruje ikonę.
- **Dymek pod celownikiem (etap 41, 12.09).** Pułapka „kursor automatu nie budzi `onAimHover`”
  dotyczy tylko claude-in-chrome — `page.mouse.move` Playwrighta budzi go w obu silnikach.
  `Tester` z nożem przy Paserze: „Paser Oględzin · Nóż testowy · Dystans 2 m · PT 13 · Głowa:
  **Głowa bez ochrony** (wyróżniona) · W rękach: Coś w rękach” (pistolet bez wpisu katalogu —
  zgodnie z `GLANCE_WEAPON_UNKNOWN`). U MG (Chromium, Alt) dymek nad Stymem pisze „W rękach: Lekka
  broń biała”. Dwie rzeczy, które wyglądały na usterkę, a nie są: linijki rzutu oka znikają przy
  odmowie („Do ataku wręcz cel musi być nie dalej niż 2 m.”) — pokazuje je tylko `preview.ok`;
  broń z ⚠ „Wskaż broń z katalogu” w ogóle nie uzbraja celownika.
- **Odmowa wręcz przez siatkę (42a).** Stym (1600, 1100) i Paser (1700, 1100) po obu stronach
  bariery OB 7: dymek wycenia cios (PT 13 — klient nie widzi ścian, z założenia), kubek się ładuje,
  a rzut kończy serwer: „Między wami stoi przeszkoda — wręcz przez nią nie sięgniesz.”
- **Karta obrażeń i napis bariery (42b).** Paser (X-9MM) strzela w Styma przez barierę OB 7.
  Pierwszy strzał z karą „Cel zasłonięty barierą −6” spudłował; na czas dalszych strzałów
  barierze 70 zdjęto „Zasłania figury” (OB zostaje) i przywrócono po oględzinach. Trafienie
  2k6 = 3 → na mapie napis **„BARIERA”** nad Stymem, na czacie „**Bariera zatrzymała cios (3 obr.,
  bariera OB 7)**” i „rzut 3 − bariera OB 7 · bez pancerza · PW 10 → 10”.
- **Pod ręczną mgłą tylko po odsłoniętym (14.09) — wszystkie trzy punkty.** (2) Marsz od
  zachodu bariery przerwał się na (1700, 800) zdaniem „Ktoś pojawił się w polu widzenia — marsz
  przerwany.” — kratka odsłonięta, serwer przyjął. (3) Marsz do końca: trasa dookoła ściany
  i bariery do drugiego prostokąta, 7,9 s w widocznym oknie, lądowanie (2100, 1500) w bazie.
  (1) W walce (RUNDA 1, budżet 10 m) cel na drugim końcu mapy: podgląd trasy niebieski do budżetu,
  pomarańczowy dalej; marsz stanął po 8,5 m na (1800, 1300), odsłonięte, zdanie „Koniec ruchu
  w tej turze — postać zatrzymuje się.” Stym stanął przy tym **na polu figury „Za bramą”** —
  stos figur to decyzja MG, nie błąd (`decyzje-i-uproszczenia.md`).
- **Pełny ekran (12.09) — (1), (3), (4), (6).** Chromium: pole wchodzi i wychodzi; po F5 pierwszy
  klik wraca do pełnego ekranu, a po wyjściu (`document.exitFullscreen` w roli przeglądarki)
  kolejny już nie wciąga, za to „⛶ Wróć do pełnego ekranu” w ustawieniach wraca; wylogowanie
  wychodzi, zalogowanie Enterem wchodzi; krótkie Esc w pełnym ekranie przerwało marsz. Firefox:
  podpowiedź pola w wariancie „pierwsze Esc wychodzi…”, Esc wychodzi od razu. Okna ustawień Esc
  nie zamyka — w pełnym ekranie i poza nim tak samo, więc to nie regres.
- **Błąd spoza listy: okienko Celowania zasłaniało dymek celownika.** `AimMenu` stało 14 px
  pod kursorem, a `TargetTooltip` 18 px pod nim, więc cztery sylwetki siadały na tytule dymku
  i na linijce „Głowa bez ochrony” — dokładnie w chwili wyboru strzału w głowę. Od dziś okienko
  stoi nad kursorem (pod kursor schodzi tylko przy górnej krawędzi ekranu). Obejrzane
  w Firefoksie: okienko y 469–503, dymek od y 545, kursor 527.

## Zamknięte 2026-09-25 (dziewiąta sesja — strzykawka, ruff, karta czekająca, dialogi)

- **Strzykawka bezigłowa jako atak nie istnieje.** „Jeśli cel sprzeciwia się zabiegowi, Medyk może
  w ramach Akcji wykonać pojedynczy Atak Bronią Białą (strzykawką bezigłową). W przypadku
  trafienia, Atak zamiast obrażeń wstrzykuje celowi dawkę farmaceutyku" (s. 150). `character:use-dose`
  podaje dawkę **bez rzutu**, bo przy stole niemal zawsze podaje się ją komuś przytomnemu
  i chętnemu. Wrogi cel wymagałby broni „strzykawka" w kompendium i gałęzi w `planCpredAttack`,
  która zamiast obrażeń woła podanie dawki — czyli tej samej roboty co amunicja bez obrażeń
  z 16h, tylko od drugiej strony.

**Zamknięte 25.09 (decyzje MG).** Zastrzyk siłą **z karty**, nie z mapy: w sekcji „Farmaceutyki”
guzik „Siłą” pojawia się przy cudzej figurze, gdy w ekwipunku leży „Strzykawka bezigłowa”
(`cpredHasAirhypo`, po nazwie). `character:use-dose` z `hostile: true` płaci Akcję, a
`rollHostileDose` rzuca ZW + Broń biała + 1k10 (kary ran i pancerza z `planCpredRoll`) przeciw
prawdziwemu ZW + Unik + 1k10 celu. Trafienie idzie dalej zwykłą drogą dawki, a pudło zostawia
dawkę. Testy: `pharma.test.ts` (shared) i nowy przypadek w `recovery.test.ts` (brak strzykawki,
cel = ja, trafienie zjada dawkę, pudło nie). Obejrzane w przeglądarce jako `Tester` na „Test Brak
sceny”: Stym → Paser Oględzin, karta „Strzykawka bezigłowa → Paser Oględzin · 1d10+3”
z rozbiciem (ZW +5, Broń biała nietrenowana +0, Poważnie ranny −2, krytyk +4) i werdyktem „Pudło
— dawka zostaje · 17 vs Unik Paser Oględzin: 24”; „Siłą” znika przy „sobie” i przy własnej
figurze. Trafienie widział tylko test serwera.

- **24.09: `ruff format --check` w `ai-gateway/` zgłasza 4 pliki** (m.in. `rag/chunker.py`) —
  dryf sprzed sesji, `ruff check` czysty. Jednym `uv run ruff format src tests` przy okazji
  najbliższej zmiany w gatewayu.

**Zamknięte 25.09.** `uv run ruff format .` przeformatował 4 pliki (`chunker.py`,
`embeddings.py`, `service.py`, `test_rag_store.py`); `ruff check` i 59 testów gatewaya zielone.

- **Karta czekająca na MG nie była wyszarzona (znane ograniczenie z 24.09).** Gracz mógł klikać
  rzuty i pola, a serwer odmawiał zdaniem `CHARACTER_AWAITING_GM`.

**Zamknięte 25.09 (decyzja MG: wyszarzyć).** Treść karty jest owinięta `<fieldset
className="sheet-lock" disabled={awaitingGm}>`; warunek jest lustrem `refuseAwaitingGm`.
Zakładki i ✕ leżą poza nim. `.sheet-lock` przejął rolę jedynego dziecka `.sheet-body` (nośnik
wytarć). Reguła `cursor: not-allowed` była próbowana i zdjęta — łapała tylko część pól, bo
reguły karty są bardziej szczegółowe. Sprawdzone atrapą w DOM (182 kontrolki wyłączone); żywa
karta czekająca na MG nieobejrzana — pozycja zgody MG w `zaleglosci.md` zostaje.

- **Błąd spoza listy: dialog wyższy od okna chował „Zapisz” (znaleziony 25.09).** Okno edycji
  żetonu z rozwiniętymi „Statystykami bojowymi” miało 1105 px przy oknie 1036 px: nagłówek
  wystawał górą, „Zapisz” dołem, a `.dialog` nie miał ani `max-height`, ani przewijania. Na
  laptopie gracza (768 px) guzik byłby nieosiągalny.

**Zamknięte 25.09.** `.dialog` w `05-tokens.css`: `max-height: calc(100dvh - 2rem)` (z `100vh`
jako zapasem), `overflow-y: auto`, `overscroll-behavior: contain`. Obejrzane: edycja żetonu mieści
się (16–1020 px) i przewija do „Zapisz”; okno rzutu (459 px) bez zmian, bez paska przewijania.

- **13.09 (trzecia sesja): cztery poprawki nieobejrzane w przeglądarce.** Testy pokrywają tylko
  silnik (odmowa rąk: planer, pasek, gniazda serwera); reszta to UI. Do sprawdzenia na koncie
  `Tester` i u MG: (1) **odmowa rąk** — po „Schowaj (Akcja)" jedynej broni podpowiedź wyszarzonego
  slotu i odmowa pod celownikiem mówią „Broń jest w kaburze — dobądź ją (bez Akcji)", a z karabinem
  w rękach pistolet dostaje stare „schowaj tamto"; (2) **„Zainstaluj"** w kompendium na karcie bez
  cyberoka — pod guzikiem ta sama odmowa co na czacie, nie „Instaluję…" (to samo przy „Dodaj za
  darmo" u MG); (3) **szybki edytor 38a** — bez „Paska HP" podpowiedź pisze liczby PW karty, przy
  „Wartości bojowej" Umiejętność, Unik i poziomy Testów tracą strzałki; (4) **okno edycji żetonu** —
  zły „Zasięg widzenia" (np. `0`) pokazuje błąd, a „Zapisz" zostaje aktywne. Screamsheet czeka na
  model — patrz 24c (4).

**Zawężone 25.09** — obejrzane (1) podpowiedź slotu schowanej broni, (3) szybki edytor, (4) okno
edycji żetonu i „Dodaj za darmo” u MG; nowa, węższa pozycja została w `zaleglosci.md`. Przy
„Dodaj za darmo” Mikrokamery Pasera (bez cyberoka) wszczep **wszedł** — to zamierzone: MG omija
odmowy montażu (`installCyberware`), a karta Utraty Człowieczeństwa zapisuje „Nie ma w co tego
wszczepić … (montaż MG)”.

## Zamknięte 2026-09-24 (druga sesja — zaległości lokalnego LLM na Qwen3.8-27B)

- **Etap 19a — dwie ścieżki nieodklikane po poprawce.** ~~Degradacja panelu~~ — **odklikana
  27.08** (chip „brak indeksu", czerwone „brak połączenia z AI Gateway (fetch failed)",
  podpowiedź „Model offline — uruchom AI Gateway"), patrz archiwum.
  (1) **Powtórka bez rozumowania**: pytanie, przy którym model przemyśli całą pulę tokenów, ma teraz wrócić z odpowiedzią i przypisem „rozumowanie zajęło cały limit… pytanie poszło jeszcze raz bez rozumowania" — poprawka weszła po tym, jak błąd się pokazał, i nie została obejrzana na żywym modelu (pokryta testem `rules.test.ts`). Pytanie, które to wywołało: „Jak działa korzystanie z osłony w walce i co daje osłona?". (2) Kosmetyka: pytanie o **PT strzału z odległości** to jedyne z zestawu pomiarowego, które nie trafia w tabelę PT — tabela jest w indeksie, ale wygrywają z nią sąsiednie akapity.

**Odhaczone 24.09 (druga sesja) na Qwen3.8-27B.** (1) „Jak działa korzystanie z osłony w walce
i co daje osłona?” — **21,4 s, odpowiedź od razu z rozumowaniem, bez powtórki**; treść zgodna
z podręcznikiem (brak częściowej osłony, PW osłony, tarcza). Po drodze wyszedł błąd: nowy build
llama-server (10735) nadal nie egzekwuje `reasoning_budget` z żądania — model przemyślał cały limit
1536 tokenów i oddał pustą odpowiedź po 30 s. Pilnuje dopiero `thinking_budget_tokens`; gateway
wysyła teraz oba pola (`llama_client.py`, test w `test_app.py`). Samej ścieżki „powtórka bez
rozumowania” nie dało się już wywołać — zostaje na teście `rules.test.ts`. (2) „Jaki jest PT
strzału z pistoletu na odległość 20 metrów?” — **trafia w tabelę PT (s. 173)** i podaje PT 20
dla 13–25 m, 5,7 s.

- **Etap 19b — jedna ścieżka nieodklikana.** ~~Degradacja z martwym gatewayem~~ i ~~kosz przy
  wpisie~~ — **odklikane 27.08**, przy okazji naprawiony błąd (reindeks nie zdejmował chipów
  z wierszy); patrz archiwum. Zostaje: **Filtr tagów u bota**: sprawdzone, że bot **bez** dostępu nic nie dostaje i że bot **z** dostępem dostaje wpis; nieoglądany przypadek pośredni — bot z tagiem, który nie pasuje do żadnego wpisu (test to pokrywa).

**Odhaczone 24.09 (druga sesja), kampania-śmieć.** Wpis wiedzy z tagiem `watson` i trzy boty:
bez źródeł → „Bot nie ma dostępu do żadnego źródła”; tag `watson` → 1 fragment; **tag `heywood`
(żaden wpis go nie ma) → 0 fragmentów** i zdanie „Nic w bazie wiedzy nie pasuje…”. Na żywym
modelu bot bez pasującego tagu nie zmyśla hasła z wpisu, bot z tagiem je podaje.

- **Etap 19c — dwie ścieżki nieodklikane; obie wymagają żywego modelu.** ~~Kosz przy wpisie
  i „+ Wpis ręcznie"~~ oraz ~~degradacja „Zakończ sesję"~~ — **odklikane 27.08**, patrz archiwum.
  (1) **Mapowanie-redukcja na żywym modelu**: w przeglądarce log miał 4 wypowiedzi, czyli jedną porcję; podział na porcje jest pokryty testem serwera z ciasnym kontekstem (`journal.test.ts`, atrapa raportuje 2048 tokenów) i testem czystej funkcji w `shared`, ale na 32k modelu wymagałoby kilku tysięcy linii czatu. (2) **Relacja u gracza**: sprawdzona na żywym modelu skryptem A/B na tym samym prompcie (wrogi / przyjazny / bez relacji — odpowiedzi różnią się tonem nie do pomylenia) i testem serwera, ale **nie z konta gracza w przeglądarce** — wszystkie postacie w kampanii to „NPC (MG)", a relacja wiąże się z postać gracza.

**Odhaczone 24.09 (druga sesja).** (1) Sztuczna sesja 2400 linii (MG + `Tester`, 20 faktów
fabularnych rozsianych w wypełniaczu) — „Zakończ sesję” na kontekście 32k: **2 porcje, 57,6 s**
(29 s + 16 s mapowania, 10 s redukcji, 1,5 s relacji); streszczenie zawiera wszystkie 20 faktów
z obu porcji. Szkic nie został zapisany. (2) Relacja z konta gracza (gniazdo `Tester`, bez
przeglądarki — relacja jest po stronie serwera): wróg (−3) słychać od razu, przyjaciel (+3)
przegrywał z historią czatu pełną obelg innych NPC-ów. Dwie poprawki promptu z A/B na żywo:
kotwica była niegramatyczna dokładnie przy ±3 („jest wobec niej oddany przyjaciel”) — teraz
„Twoje nastawienie do postaci X: oddany przyjaciel — okazujesz jej życzliwość…”; a sekcja relacji
mówi, pod jakim podpisem konta pisze ta postać (bez tego bot mówił do Styma „trzymaj się blisko
Styma”). Po poprawkach przyjaciel pożycza pieniądze, wróg wyrzuca z baru.

- **Etap 20a — jedna ścieżka nieodklikana.** **Tryb „kontrolowany"** — bot ma tylko mówić i nie
  dotykać mechaniki; pokryte testem (przebieg decyzyjny w ogóle nie dociera do modelu), w przeglądarce
  nieoglądane. ~~Sterowanie propozycją przez gracza i „Odrzuć"~~ — **odklikane 10.08**: gracz
  zatwierdził propozycję rzutu na Percepcję i **odrzucił** propozycję rzutu na Atletykę ze swojego
  ekranu (linie „ZATWIERDZONE — AVATAR9" i „ODRZUCONE — AVATAR9" na czacie).

**Odhaczone 24.09 (druga sesja).** Bot „Paser” w trybie kontrolowanym: „🤖 Graj turę” jest
wyszarzony z podpowiedzią, gniazdo odmawia „mechanikę wykonuje człowiek”, a prośby gracza
„rzuć na Percepcję” i „strzel do tego gościa” kończą się samą wypowiedzią (4–4,6 s) — bez rzutu
i bez karty propozycji.

- **Etap 20b — CAŁY etap nieodklikany w przeglądarce i niezmierzony na żywym modelu.** Kod jest
  pokryty 20 testami serwera na żywych gniazdach i 29 w `shared`, ale atrapa gatewaya odpowiada
  natychmiast i zawsze poprawnym JSON-em, więc **nie wie się nic o jakości decyzji 9B**. Do
  sprawdzenia przy stole, po kolei: (1) **„🤖 Graj turę"** — przycisk pojawia się sam obok ▶
  w górnym pasku i w wierszu zakładki „Walka", ale **tylko przy figurze, której karta postaci
  jest przypisana do bota**; na Poligonie trzeba więc najpierw komuś (np. Kai) podpiąć bota.
  (2) **Czy bot wybiera sensownie** — czy podchodzi, zanim strzeli, i czy nie strzela do
  sojusznika; strona bota to `data/private/bot-decisions.jsonl` z polami `figures` i `weapons`,
  czyli dokładnie tym, co model dostał w menu. (3) **Dwa kroki tury** — pierwszy ruch, drugi
  atak; w śladzie MG widać „krok 1 z 2" i „krok 2 z 2". (4) **Tryb propozycja** — karta na
  czacie z podsumowaniem („Atak: Rico — Zgrzyt 9"), a po „Zatwierdź" **druga karta na krok 2**.
  (5) **Czas całej tury** — jedyne kryterium etapu, którego nie da się odhaczyć bez GPU;
  szacunek to ~2 s (dwa przebiegi po 0,50–1,10 s z 20a), limit z etapu 11 to 20 s.
  (6) **Ruch po ścianach** — trasa liczy się A-gwiazdką na serwerze z `movementSegments`, więc
  bot nie powinien przejść przez mur; na Strzelnicy nie ma ścian, trzeba oglądać na scenie,
  która je ma. ~~(7) Strona gracza~~ — **odklikane 10.08**: gracz zatwierdził propozycję bojową
  bota ze swojego ekranu (linia „ZATWIERDZONE — AVATAR9" na czacie).

**Odhaczone 24.09 (druga sesja), „Test Brak sceny” na kampanii-śmieciu.** (1) Przycisk stoi obok
▶ i odpala turę z UI. (2) Jedyna widoczna figura to sojusznik → bot pasuje „aby nie strzelić do
sojusznika”; cel za barierą zasłaniającą nie trafia do menu. (3) Dwa kroki: atak, potem podejście
(krok 1 z 2, krok 2 z 2). (4) Propozycja → „Zatwierdź” → rzut + **karta kroku 2** → „Zatwierdź” →
ruch. (5) **Cała tura 3,4–6,6 s**, decyzja 1,4–1,9 s (limit 20 s). (6) **Znaleziony błąd: bot
przechodził przez siatkę narysowaną na linii kratki** — `planWalk` od 23.08 podaje `canStep`
środki pól, a `walkTowards` dokładał drugie pół kratki, więc sprawdzana linia biegła po liniach
siatki, po których stoją ściany, a styk liczył się jako „czysto”. Serwer tego nie złapał, bo bot
rusza się kontem MG zwolnionym z blokad. Naprawione (test „walks around a barrier drawn on a grid
line”) i obejrzane: Paser obchodzi siatkę dołem. Taktyka (strzał z 24 m zamiast najpierw podejść,
pas mimo ruchu) — w `POMYSLY.md`. Dopisek: broń wpisana ręcznie bez typu z kompendium jest w menu,
a strzał kończy się `UNKNOWN_WEAPON` („Nie masz przy sobie tej broni”); podwojone zdanie odmowy
w śladzie MG usunięte.

- **Etap 24c — zostały dwie ścieżki, obie wymagają modelu.** ~~(1) Zdjęcie prasowe~~
  i ~~(3) edycja zapisanego screamsheetu przez ✎~~ — **odklikane 28.08**, patrz
  `archiwum/zamkniete-zaleglosci.md`. Zostają: (2) **„Przerwij" w trakcie generacji** — przycisk
  pojawia się na czas pisania (`screamsheet:cancel`, pokryty ścieżką serwera), model odpowiadał
  jednak w 7 s i nie było czego przerywać. (4) **Drugi generator pod rząd** — szkic nadpisuje
  nagłówek, lead i treść, ale pustym polem niczego nie kasuje (decyzja MG z 13.09; do tego dnia pusty
  lead wymazywał poprawiony przez MG).

**Odhaczone 24.09 (druga sesja), w Chrome u MG.** (2) Generacja trwa na 27B ~7,7 s, więc
„Przerwij” jest widoczny; kliknięty po 2 s zostawia pola nietknięte i nie pokazuje błędu, gateway
wolny po 0,1 s. (Serwer loguje przerwanie jako `error` „This operation was aborted” — kosmetyka,
w `POMYSLY.md`.) (4) Drugi przebieg nadpisuje nagłówek, lead i treść.

- **Etap 24c — polszczyzna 9B, nie kod.** W artykule z oględzin padło „tłumek zmyślonych
  bogaczy" i „krzyki prosić o pomoc" — model gubi odmianę w dłuższych zdaniach. Przy
  temperaturze 0,9 (świadomie wysokiej: brukowiec ma zmyślać) będzie się to zdarzać częściej
  niż u kronikarza z 19c. Jeśli przeszkadza, pierwszą rzeczą do ruszenia jest
  `SCREAMSHEET_TEMPERATURE` w `packages/shared/src/screamsheets.ts`.

**Zamknięte 24.09 (druga sesja) zmianą modelu i decyzją MG.** A/B T 0,9 vs 0,7 po 3 próbki:
obie mają błędy, niższa niewiele pomaga — temperatura zostaje. Najgorsze błędy siedziały
w nagłówkach pisanych WERSALIKAMI („TYGRSY UROCZYSTE ZAMIAST ZŁAMU”, „KRAŻDŻ”); prompt prosi teraz
o zwykłą pisownię (wersaliki robi CSS) — błędne nagłówki 2/6 → 1/6. Dalsza obserwacja polszczyzny:
pozycja „24.09: polszczyzna Qwen3.8-27B” w `zaleglosci.md`.

- **Jakość polszczyzny modelu, nie kodu:** przy sprawdzaniu odpowiedzi bez wiedzy model powiedział „w moim pamięci nic mi o tym nie mówi" i „w moim wymiarze pojęcia…". To 9B, nie błąd promptu — ale jeśli takie potknięcia będą się powtarzać przy stole, warto rozważyć wniosek MG („Mów poprawną polszczyzną") jako lekcję albo wzmocnić zasadę 3.

**Zamknięte 24.09 (druga sesja) zmianą modelu.** Qwen3.8-27B nie popełnia potknięć tego rodzaju
w odpowiedziach bez wiedzy; zostały drobniejsze błędy odmiany — pozycja „24.09: polszczyzna
Qwen3.8-27B” w `zaleglosci.md`. Przy okazji wyszło powtarzanie całych zdań z własnej poprzedniej
wypowiedzi — kotwica ma od 24.09 ogólny zakaz (decyzja MG), obejrzany na żywo.

## Zamknięte 2026-09-23 (trzecia sesja — portrety NPC i oględziny automatem)

- **14.09: biblioteka portretów MG — nieobejrzane samo wgrywanie.** Sesja portretów obejrzała
  w Chrome tylko wejście z panelu postaci i okno z wymaganiami oraz istniejącą pulą; ścieżki są
  pokryte testami serwera, ale w przeglądarce nikt ich nie przeszedł. Do sprawdzenia: (1) wybór
  **kilku plików naraz** i kolejka z podsumowaniem; (2) **błąd osobno dla pliku** — za mały
  (poniżej 256 × 256 px), za duży (ponad 10 MB albo 20 mln pikseli), zły format — a reszta kolejki
  przechodzi; (3) plik z obrotem w **EXIF** stoi prosto; (4) **kosz** wycofuje portret z wyboru, a
  karta i figura, które go używają, zachowują obraz i kadr, także po restarcie serwera;
  (5) **zmiana kampanii** w trakcie kolejki przerywa dodawanie. Dopisane 14.09 przy przeglądzie
  zaległości — sesja portretów nie otworzyła tej pozycji.

**Odhaczone 23.09 (trzecia sesja), kampania „Oględziny 12.09”, MG + `Tester`.** (1) Sześć plików
naraz w zakładce „NPC — tylko MG”: „Dodano: 3 z 6. Nie dodano: 3.” (2) Odmowa osobno dla pliku —
za mały (200 × 200), zły format (GIF), za dużo pikseli (5000 × 4200, odmowa serwera) i ponad 10 MB
(plik złożony w przeglądarce, odmowa przed wysyłką) — każda z pełnym wymaganiem, reszta kolejki
przeszła. (3) JPEG z EXIF `orientation 6` stoi prosto. (4) Kosz „NPC Ochrona”, który nosiła karta
i figura „Pasera Oględzin”: znika z wyboru, figura zachowuje obraz i kadr ×2 — także po restarcie
serwera (backfill nie przywrócił wpisu) i po F5 u gracza. **(5) zmiana kampanii w trakcie kolejki —
nieobejrzana**, automat nie przełączy kampanii w środku wysyłki; pokrywa ją test serwera
(`CAMPAIGN_CHANGED`) i straż klienta w `PortraitPicker.upload`. Po drodze: portrety NPC
(`gmOnly`) i figury idące za portretem karty — patrz notatka sesji w `POSTEP.md`.

- **Odmowy montażu u gracza — obejrzana jedna z pięciu.** (Druga połowa tej pozycji — zdanie
  „Minęła minuta … wraca" — zamknięta 13.09 testem, patrz archiwum.)
  Trzy odmowy z s. 111 (`MISSING_FOUNDATION`, `NO_SLOTS`, `POOL_FULL`) i dwie z s. 226
  (`SELF_INSTALL`, `NO_SURGERY_SKILL`) mają testy dymne na żywych gniazdach, ale **MG jest z nich
  zwolniony** — a ripperdoc, którym MG operuje, jest jedyną drogą przez UI, więc przy oględzinach
  04.09 nie było jak zobaczyć czerwonego zdania w czacie. To ta sama sytuacja co przy odmowach
  ruchu: trzeba konta gracza. **13.09 obejrzana `MISSING_FOUNDATION` z konta `Tester`:** Kompendium
  → „Celownik optyczny" → „Zainstaluj — 1000 ed" na karcie bez cyberoka daje w czacie notatkę „Nie
  ma w co tego wszczepić…" (szarą i lokalną, nie czerwony wiersz), a karta zostaje z 5000 ed i bez
  wszczepu. **Zostają:** `NO_SLOTS` i `POOL_FULL` (zdania z tej samej tablicy, co obejrzane) oraz
  `SELF_INSTALL`, do którego gracz potrzebuje Medyka z Chirurgią. `NO_SURGERY_SKILL` jest z UI
  nieosiągalne z założenia: lista chirurgów w Kompendium pokazuje wyłącznie karty z Chirurgią.

**Odhaczone 23.09 (trzecia sesja), konto `Tester`, karta „Oględziny Stym”.** `POOL_FULL`: gracz
kupił z Kompendium siedem wszczepów Cybermody (galeria, bez Testu), ósmy („Techfryz”) dał pod
guzikiem i w czacie szarą notatkę „Ciało mieści tylko 7 cyborgizacji tej rodziny (s. 111).”
`NO_SLOTS`: MG dodał za darmo Cyberoko (3 gniazda), Mikrokamerę (2) i Wyświetlacz (1), a „Zainstaluj
— 500 ed” przy Celowniku optycznym dało „Brak wolnych gniazd modyfikacji w tej rodzinie (s. 111).”
Saldo po odmowach bez zmian (4540 ed).

## Zamknięte 2026-09-23 (druga sesja — kopia startowa i Prettier)

**Start serwera — snapshot i sprzątanie uploads (20.09).** Podczas sprawdzenia
uruchomienia serwera `snapshot failed` zgłosił ENOENT w `linkTree` (`snapshots.ts:142`)
przy kopiowaniu mapy; równolegle `swept orphaned uploads` usunął jeden plik.
Sprawdzić możliwy wyścig snapshotu ze sprzątaniem. Serwer dalej odpowiada `/health`.
**Potwierdzone 23.09:** ten sam objaw przy starcie (sprzątanie usunęło osierocone MP3 68 MB z `uploads/music`, snapshot padł na tym pliku). Przyczyna w `linkTree`: komentarz przewiduje „plik zniknął w międzyczasie”, ale zapasowe `copyFile` też rzuca ENOENT i przerywa **cały** snapshot. Lekarstwo: pominąć ENOENT w gałęzi zapasowej (albo sprzątać dopiero po snapshocie startowym).

**Prettier: `packages/client/src/aim-preview.test.ts` niesformatowany w repo (zauważone 23.09)** — plik spoza zmian handlu, zostawiony; `prettier --write` na nim i osobny commit.

**Naprawa (23.09, druga sesja).** Kopia startowa: `linkTree` w `snapshots.ts` pomija plik, który
zniknął między listą katalogu a dowiązaniem (ENOENT w zapasowym `copyFile`), zamiast przerywać
całą kopię; manifest liczy tylko odłożone pliki, a zniknięty plik nie zdejmuje flagi `linked`.
Kolejności startu (sprzątanie po kopii) nie ruszano — kopia i tak łapie stan sprzed sprzątania
tam, gdzie zdąży dowiązać, a hard link trzyma treść po `unlink`. Test w `snapshots.test.ts`
kasuje plik dokładnie w tej szczelinie (atrapa `link` przez `vi.mock`); bez poprawki pada tym
samym ENOENT co dziennik serwera. Kopia startowa po restarcie dev (22:41) przeszła: 83 pliki.
Prettier: `aim-preview.test.ts` **był w repo sformatowany** — na dysku miał tylko CRLF (git nie
widział różnicy treści). Tak samo 14 innych plików (`git ls-files --eol | grep w/crlf`);
wszystkie wypakowane od nowa z LF, commit niczego nie zmienia. Pułapka w `testy`.

## Zamknięte 2026-09-18 (naprawa kreatora 3d — odbiór obu metod)

- **17.09: „Po kreatorze zostało” i gotowość do gry (naprawa 3c) — trzy rzeczy nieobejrzane.**
  Obejrzane w Chrome na `.creation-ui.db` (MG `localhost`, gracz `[::1]`, 2084×1172 CSS): pełne
  przejście gracza Nomadą, zapowiedź w podsumowaniu, ekran końcowy, „Przejdź” na obie zakładki,
  pas na karcie, panel i znaczek u MG, „Przyjmij do gry” i „Cofnij gotowość” na żywo, znikający sam
  wiersz Zakwaterowania, wiersze Solo, Medyka i Netrunnera, oba motywy, okno karty zwężone do
  620 px CSS. **Zostają:** (1) **prawdziwe powiększenie przeglądarki** 125/150% ręką MG — automat
  udaje je rozmiarem okna (pułapka w `ogledziny`); (2) **czytnik ekranu** na pasku karty i liście MG
  (nagłówki, `aria-label`, kolejność czytania wiersza z guzikiem „Przejdź”); (3) **wiersz zespołu
  Korpo** — jedyna czynność, której nie wywołano w przeglądarce (wymaga Korpo na randze ≥ 3;
  pokryta testem w `shared`).

  **Zamknięcie (18.09, odbiór 3d):** (1) prawdziwe powiększenie — **MG zrezygnował** („ze zmian
  w tym elemencie rezygnuję”), bez odbioru; (2) czytnik ekranu — Narrator ręką MG na pasku
  „Po kreatorze zostało” karty „Cień z Glen” i liście MG ze „Śrubką”: „czyta sensownie”, bez zmian
  w kodzie; (3) wiersz zespołu Korpo — wywołany Krawędziarzem Korpo („Krawat z Arasaki”, ranga 4):
  na liście stał, ale z błędem odmiany „Został 1 miejsce” — `leftPhrase` bierze odtąd formę jedynki
  razem z czasownikiem, test pilnuje „Zostało 1 miejsce”.

## Zamknięte 2026-09-13 (piąta sesja — oględziny barier 42a–42c, przerwany marsz)

**13.09 (piąta sesja, spoza listy): przerwany marsz cofał figurę za róg.** Pozycja otwarta
i zamknięta tej samej sesji. Objaw na oględzinach 42c w Dynamicznej (scena „Test Brak sceny"):
figura `Tester` szła za koniec bariery, na czacie stawało „Ktoś pojawił się w polu widzenia — marsz
przerwany.", a figura stała na (1600, 1700) i nikogo nie widziała; drugi marsz przerwał się w tym
samym miejscu. **Diagnoza:** gracz dostaje wyłącznie widoczne żetony, więc nowy klucz
w `useTokenStore` przerywa marsz (`MapArea`, 16e). Serwer liczy widok z pośrednich klatek
`token:move`, a środek figury w połowie wygładzonego odcinka mijał koniec bariery o kilka pikseli —
„Za bramą" przychodziło, marsz stawał, a `marchLanding` bez budżetu tury wysyłał `snapTokenPosition`
bieżącej pozycji: `Math.round` cofał na pole sprzed kroku. Serwer zabierał żeton, a następny marsz
startował z tego samego pola. **To nie szczelina w barierze** — `rayHitDistance` liczy końce odcinków
włącznie. **Naprawa:** `interruptWalk(note, 'ahead')` dla obu przerwań „w polu widzenia";
`marchStopPoint` (`map/march-landing.ts`) bierze punkt pół kratki dalej wzdłuż odcinka trasy,
a `marchLanding` przyjmuje go tylko wtedy, gdy krok od ostatniego całego punktu trasy przechodzi
`walkCanStep`. **Pierwsza wersja naprawy była błędna:** przesuwała osie osobno w stronę następnego
narożnika i przy odcinku mijającym koniec bariery lądowała po drugiej stronie tego końca
((1700, 1600)), czego serwer odmawiał w `refuseWalkThroughSolid`. Złapane podsłuchem
`WebSocket.prototype.send` (trasa [(1600, 1700), (1700, 1600)]). Testy: 9 w `march-landing.test.ts`,
w tym przypadek z podsłuchu. **Obejrzane w Chrome:** ten sam marsz ląduje na (1700, 1700), serwer go
przyjmuje, „Za bramą" zostaje widoczne, a dokończenie marszu do (1800, 1200) przechodzi bez
przerwania.

**13.09 (etap 42c): zasłona figur — obejście końca bariery i Dynamiczna.** Wpis brzmiał: „Zostają:
(1) obejście końca bariery figurą gracza (marsz na drugą stronę i pojawienie się figur); (2) to samo
przy widoczności Dynamicznej; (3) odznaczenie „Zasłania figury" z karty segmentu." **Obejrzane 13.09
(piąta sesja)** na „Test Brak sceny", MG i `Tester` naraz: (1) pod ręczną mgłą figura gracza obeszła
dolny koniec bariery — „Za bramą" pojawiło się, gdy linia wzroku minęła koniec, i zniknęło po
powrocie; (2) w Dynamicznej trasa kursorem omija siatkę dołem, a marsz za koniec bariery pokazuje
„Za bramą" (po naprawie przerwanego marszu wyżej); (3) odznaczenie „Zasłania figury" na karcie bramy
pokazuje graczowi „Za bramą" przy zamkniętej bramie (`hidesFigures = 0` w bazie, kara −4
zapamiętana), a ponowne zaznaczenie chowa je z powrotem.

## Zamknięte 2026-09-13 (czwarta sesja — planer gracza i ściany poza Dynamiczną, dwa regresy 42c)

**13.09 (etap 42a): planer gracza nie znał zwykłych ścian poza widocznością Dynamiczną.** Wpis
brzmiał: „Przy mgle ręcznej i na scenie otwartej `pushWalkPassable` dostaje od serwera tylko osłony
i bariery, więc trasa rysuje się prosto przez mur, a odmowa „Nie tędy" przychodzi dopiero po
kliknięciu. […] albo odcinki ścian w **odsłoniętej** części mapy (jak bariery przy mgle — ale to plan
budynku), albo przyjęcie, że na takich scenach MG nie rysuje ścian. Decyzja MG." **Decyzja MG
z 13.09:** ściany jadą do planera, przycięte do mgły. **Naprawa:** `standingBlockersFor`
(`realtime/blockers.ts`) wysyła poza Dynamiczną `movementSegments` — na scenie otwartej w całości,
pod mgłą pocięte nową `revealedStretches` (`shared/walls.ts`) na kawałki stojące na odsłoniętej
podłodze, z dokładnością do pół kratki. Bariery z 42a przeszły na ten sam sposób (wcześniej szła cała
bariera, gdy odsłonięto choć jej kawałek). Testy: 9 w `walls-revealed.test.ts`, dwa przepisane
w `walls.test.ts`. **Obejrzane w Chrome** na kampanii „Oględziny 12.09", MG i `Tester` naraz: pod
ręczną mgłą gracz dostał ścianę, górną barierę i bramę w całości, a dolną barierę przyciętą do
odsłoniętych 100 px; trasa kursorem omija znany kawałek siatki. **Skutek decyzji:** za przyciętym
kawałkiem trasa potrafi zejść w mgłę i przejść przez nieodsłoniętą resztę bariery — odmawia dopiero
serwer.

**Spoza listy — dwa regresy z 42c, znalezione na oględzinach tej sesji.** (1) Od 42c `vision:sync`
przychodzi w każdym trybie (niesie maskę figur), a `pushWalkPassable` przy `hasVision` przycinał
planer do pustych wielokątów: na scenie z mgłą albo otwartej gracz tracił trasę kliknięciem po
pierwszym takim wysłaniu (usunięty żeton, przełączone drzwi, lampa, zmiana trybu), a obok bariery
zasłaniającej od razu po F5. Potwierdzone próbą A/B w przeglądarce — zdjęcie samej flagi przywracało
odciski butów. Naprawa: `confinesWalkToSight` (`client/src/map/walk-sight.ts`, 3 testy). (2) `sync.ts`
brał `blockers` z `vision`, gdy tylko istniał, więc F5 obok bariery zasłaniającej zostawiał planer
bez przeszkód. Naprawa: o źródle listy decyduje tryb sceny; test w `walls.test.ts` pada bez poprawki
(„expected [] to have a length of 9"). Obie obejrzane po poprawce. Pułapka w `pulapki-dev.md`,
sekcja `mapa`.

**Przy okazji:** pole „Zasłania figury" na pasku ścian stało 90 px od swojego napisu, który łamał się
w dwie linie — klasa suwaka `map-tool-slider` dawała polu `width: 7rem`, a napisowi wyrównanie do
prawej. Własna klasa `map-tool-check`; obejrzane po poprawce.

## Zamknięte 2026-09-13 (trzecia sesja — cztery drobne usterki z oględzin i zawieszony zapis żetonu)

**13.09 (etap 41): odmowa „nie w rękach" przy pustych rękach mówiła o „tamtym".** Wpis brzmiał:
„`CPRED_NOT_DRAWN_REFUSAL` ma jedno zdanie: „Masz w rękach co innego — schowaj tamto (Akcja) albo
upuść, a potem dobądź tę broń." Postać, która schowała **jedyną** broń, ma puste ręce, a podpowiedź
slotu i odmowa planera każą jej wydać Akcję na chowanie czegoś, czego nie trzyma". **Diagnoza
szersza niż wpis:** zdanie było złe także przy **jednej** wolnej ręce (pistolet w dłoni, drugi
w kaburze) — `weapon:draw` pozwala wtedy dobyć za darmo, bo `HANDS_FULL` pada dopiero przy braku
miejsca. **Decyzja MG z 13.09:** o zdaniu rozstrzyga to, czy broń mieści się w wolnych rękach, a nie
to, czy ręce są puste. **Naprawa:** `cpredDrawFits(handsHeld, handsNeeded)` i `cpredHandsHeld`
w `character.ts` — jedno porównanie, którym `weapon:draw` odmawia `HANDS_FULL`, a planer wybiera
między nowym problemem `WEAPON_HOLSTERED` („Broń jest w kaburze — dobądź ją (bez Akcji).") i starym
`WEAPON_NOT_DRAWN`. Zajęte ręce planer dostaje od wołającego (`handsHeld`: serwer przez `handsInUse`,
dymek u klienta z katalogu); bez tej liczby przy czymkolwiek w rękach daje zdanie ostrożniejsze. Pasek
niesie powód w `CpredWeaponOption.notDrawn` (`holstered` / `handsFull`). Po drodze: typ
`CpredHotbarInput.sheet` nie znał `drawnWeaponRowIds`, choć pasek czyta je od etapu 41 — działało
wyłącznie dzięki typowaniu strukturalnemu. Testy: pięć w `attacks.test.ts`, trzy w `hotbar.test.ts`,
gniazda w `sighting.test.ts` (puste ręce → `WEAPON_HOLSTERED`, karabin w rękach → `WEAPON_NOT_DRAWN`).

**13.09 (etap 23a/23b): notka „Instaluję …" zostawała na karcie wpisu po odmowie.** `install()`
w `CompendiumPanel.tsx` pisała notkę przed odpowiedzią serwera, więc po `MISSING_FOUNDATION` karta
mówiła co innego niż czat. Ten sam błąd miała droga „Dodaj za darmo" (`compendium-items.ts`), której
wpis nie wymieniał. **Naprawa:** `sendCyberwareAction` zwraca obietnicę zdania odmowy albo `null`;
obie drogi czekają na nią, a przy odmowie notka jest tym samym zdaniem, które idzie na czat.

**13.09 (etap 24c): drugi szkic screamsheetu kasował lead poprawiony przez MG.** `takeDraft`
(`HandoutPanel.tsx`) wpisywał nagłówek i treść tylko niepuste, a lead zawsze. **Decyzja MG z 13.09:**
szkic nadpisuje pola, ale pustym niczego nie kasuje. **Naprawa:** warunek `draft.lead.length > 0`.

**13.09 (etap 38a): dwie uwagi do słów szybkiego edytora.** (1) „PW bierze się z paska powyżej" stało
także przy odznaczonym „Pasku HP" — **ustalone**: karta dostaje wtedy PW z profilu (25/25 dla nowej
figury, dotychczasowe dla istniejącej karty). Podpowiedź pisze teraz te liczby i mówi, że zaznaczenie
paska pozwala wpisać inne. (2) Przy „Wartości bojowej" `cpredSheetRollSheet` podstawia ją pod
Umiejętność broni, Unik i Umiejętność Testu, a REF, ZW i SW zeruje. **Umiejętność, Unik i poziomy
Testów** dostają `readOnly` (bez strzałek, przygaszone) i zdanie w podpowiedzi. **Cech nie
zablokowano**, choć wariant wybrany przez MG to zakładał: REF liczy Inicjatywę wprost z karty
(`sheets.ts`), a ZW i SW nie zostały sprawdzone pod kątem odczytów spoza rzutu.

**Spoza listy: okno edycji żetonu zawieszało „Zapisywanie…".** `save()` w `TokenContextMenu.tsx`
ustawiało `saving` przed walidacją zasięgu widzenia, a odmowa wychodziła bez zdjęcia flagi — guzik
„Zapisz" zostawał wyszarzony do zamknięcia okna. **Naprawa:** flaga dopiero po walidacji.

**Nic z powyższego nie było oglądane w przeglądarce** — pozycja w `zaleglosci.md`.

## Zamknięte 2026-09-13 (druga sesja — alias w kartach czatu, „Minęła minuta", „bez ran")

**03.09 (etap 35): nazwa figury nadal jechała do graczy w kartach czatu.** Wpis brzmiał: „Alias
`Token.publicName` (03.09) zasłania prawdziwą nazwę **na mapie i w Kolejce Inicjatywy** — obie
ścieżki filtruje serwer (`toTokenView`, `filterCombatForPlayer`), obie obejrzane w przeglądarce.
**Czat zostaje nieszczelny:** ponad trzydzieści miejsc w `realtime/` wpisuje `token.name` w **treść**
wiadomości („Snajper Arasaki → Rudy Kwiatkowski"), a wiadomość jest zapisana w bazie i rozsyłana
wszystkim tak samo". Miejsc było w rzeczywistości około sześćdziesięciu w 21 plikach, bo część kart
brała nazwę z karty postaci (`character.name`), a nie z żetonu. **Decyzje MG z 13.09:** alias
u wszystkich, także u MG (bez drugiej kopii wiadomości); pusty alias pisze „Nieznajomy"; rzut z samej
karty, bez żetonu, pisze nazwę karty. **Naprawa:** `tokenTableName(token, realName)` w
`shared/tokens.ts` (plus `TOKEN_UNLABELLED_TABLE_NAME`) i `combatantTableName` w `realtime/combat.ts`;
podpięte w atakach, obrażeniach, zwarciu, Konfrontacji, amunicji bez obrażeń, strefach, Sieci
(netrun, LOD, demony, urządzenia), dzienniku Akcji, turze i zamiataniu efektów. Podpowiedź w edytorze
figury mówi teraz, co karta napisze. **Dwa błędy znalezione po drodze:** okno przeszukania (38b)
pisało graczowi prawdziwą nazwę figury — łamało umowę `mapa` („nowa ścieżka do gracza filtruje nazwę
u siebie") — i od 13.09 filtruje per widz; `damageBrain` i `IceEffectInput` w `netice.ts` brały żeton
jako `Pick<Token, 'id' | 'name' | 'ownerId'>`, więc alias w ogóle by do nich nie doszedł (`tsc`).
Karty zapisane wcześniej zostają z prawdziwą nazwą. Testy: trzy w `shared/tokens.test.ts`, karta gazu
i „Minęła minuta" oczami gracza w `ammo-effects.test.ts`. **Obejrzane 13.09 w przeglądarce** na kampanii-śmieciu:
figura z aliasem „Ochroniarz" rzuciła inicjatywę, a u gracza `Tester` karta rzutu i kolejka pisały
„Ochroniarz", tekst całej strony nie zawierał prawdziwej nazwy; edytor figury pokazuje nową
podpowiedź „Karty na czacie piszą „Ochroniarz" u wszystkich, także u MG…".

**04.09 (trzecia sesja): zdanie „Minęła minuta … wraca: Kerenzikov, Cyberoko" bez testu.** Druga
połowa pozycji o odmowach montażu: „zdanie dopisuje `sweepTimedEffects`, czyli zamiatanie, które
chodzi wyłącznie w trybie turowym; żeby je zobaczyć, trzeba przepuścić sześć rund walki. Sama
zawartość zapisu jest pokryta testem (`sheets.test.ts`), niepokryte jest **zdanie**". **Naprawa:**
test w `ammo-effects.test.ts` → „po minucie walki „Minęła minuta" mówi, co wraca po Impulsie" —
walka z jedną figurą, Impuls EMP do skutku, osiem rund, a karta odebrana **gniazdem gracza** ma
zawierać `wraca: <te same dwie cyborgizacje, które wypisała karta ataku>`. Pierwsza połowa pozycji
(odmowy montażu u gracza) zostaje otwarta.

**10.09/12.09 (etap 14b/30b): „bez ran" naprawione, ale nieobejrzane u gracza.** Wpis kończył się:
„Do obejrzenia przy najbliższej walce, w której gracz ma turę — patrzy się na listę Ustabilizowania
przy cudzej figurze: znacznika ma nie być wcale (a nie „bez ran")". **Obejrzane 13.09:** kolejka na
„StrefiePrzemysłowej" stała już na turze Tony'ego, więc nie trzeba było jej ruszać. Z konta Tony'ego
(`[::1]:5173`) otwarty formularz Ustabilizowania: przy „Marcin" guzik „Ustabilizuj" i **żadnego
znacznika**. Formularz zamknięty bez zatwierdzenia, budżet tury nietknięty.

## Zamknięte 2026-09-13 (cyberdek netrunnera Korpo i „Dodaj za darmo")

**04.09 (etap 30c): Korporacyjny netrunner miał cyberdek wyłącznie w prozie.** Pracownik z HR-u
wychodził z Rolą Netrunner rangi 2, ale z `cyberdeck: null` i zdaniem „Cyberdek (7 gniazd: Miecz,
Zabójca, Robak, Pancerz)" w notatkach — a `requireNetrunner` (`realtime/netrun.ts`) odmawia karcie
bez deku (`NET_NO_DECK`). Czyli jedyny zawód, dla którego pracownik w ogóle jest pełną kartą, nie
mógł sieciować, dopóki MG nie złożył mu decku ręką. Sprawdzone przy okazji: wszczepy pakietu
zapisane prozą (Gniazda interfejsu) **niczego nie blokują** — Sieć pyta wyłącznie o rangę Interfejsu
i o deck. **Naprawa:** pakiet ma pole `cyberdeck` (`CpredTeamCyberdeck`: nazwa, wydrukowane 7 gniazd,
Programy po nazwie), a czysta funkcja `cpredTeamCyberdeck` (`roleability.ts`) składa z kompendium
`CpredCyberdeck`, kopiując Programy tym samym `netProgramProfileOf`, którym karta wkłada je ręcznie.
Deck znaleziony po nazwie dostaje `compendiumId`, bez wpisu i tak powstaje z 7 gniazdami. Programu
bez wpisu — albo takiego, który MG powiększył ponad wolne gniazda — funkcja **nie zgaduje**: nazwa
wraca w `missing`, a `team.ts` pisze ją w notatkach karty („Programy z pakietu, których HR nie włożył
do deku…"). Zdanie o decku zeszło z `gear`. Karty zatrudnione wcześniej zostają bez decku (12.09
w `dev.db` nie było ani jednej). Testy: sześć w `teamwork.test.ts` (z odczytem karty przez
`parseCharacterData`) i asercje decku w `backup.test.ts` → „Zespół Korpo".

**04.09 (etap 23b): „Dodaj za darmo" omija cały montaż.** Wpis był w dużej części nieaktualny od
09.08 (sprawdzone 12.09 i ponownie 13.09): guzik przy cyborgizacji woła `character:cyberware`
z `payment: 'none'` i bez chirurga (`compendium-items.ts`), więc Utrata Człowieczeństwa **jest**
rzucana, odmowy z s. 111 omija wyłącznie MG (na każdej drodze), a jedyna różnica wobec zwykłego
montażu to brak Testu montażu. **Decyzja MG z 13.09: zachowanie zamierzone** — furtka na łup
i nagrodę za zlecenie. **Naprawa:** tooltip guzika przy cyborgizacji mówi to wprost: „Wszczep wchodzi
bez Testu montażu, ale z rzutem na Utratę Człowieczeństwa" (`CompendiumPanel.tsx`); przy innych
kategoriach tooltip bez zmian.

## Zamknięte 2026-09-12 (siódma sesja — Stym, Edytor bólu i stan ran statysty)

**03.09 (farmaceutyki, 30b): Stym nie zawieszał kar Poważnie Rannego — robił to MG.** Wpis odkładał
naprawę „do etapu 39", który zamknięto 05.09 bez niej, więc pozycja nie miała już na co czekać.
**Przepis z wpisu był niepełny:** zakładał, że wystarczy nauczyć `sheetSituationModifiers` (siedem
wywołań), a karę za rany liczyły poza nim jeszcze `haggle.ts`, podgląd kubka Ustabilizowania
i Leczenia (`rollStore.ts`) i napis na karcie — poprawka według przepisu rozjechałaby kubek
z wynikiem. Do tego naklejki liczą czas wyłącznie rundami, a godzinę świata zna tylko `CpredStatEffect`
z etapu 39, który wymaga Cechy. **Naprawa:** pole karty `woundSuspension` (`shared/woundsuspension.ts`)
z terminami z `cpredStatEffectDeadlines`; nakłada `applyStym` → `applyWoundSuspension`, wygasza to samo
`expireSheetStatEffects` (oba zegary, z nazwą w wierszu „Efekty wygasły"), zdejmuje guzik ⌫ efektu
(`character:stat-effect` po `effectId`), a `character:update` odmawia u wszystkich. Wiersze kary
składa jedna funkcja `cpredWoundPenaltyRows` — „Poważnie ranny −2 · Stym +2"; −4 Śmiertelnie Rannego
zostaje. **Decyzją MG doszedł Edytor bólu** — wpis kompendium mówi to samo zdanie, a w kodzie nie było
go wcale; działa po nazwie wiersza chromu. Testy: 20 w `shared` (`woundsuspension.test.ts`) i dwa na
żywych gniazdach (`recovery.test.ts`: dawka → Test → odmowa łaty → ⌫ → Śmiertelnie Ranny → skok
zegara; PT Ustabilizowania z wydruku).

**Znalezione przy tej samej robocie, nie było na liście: stan ran statysty liczony z Cech (etap 38a).**
Umowa 38a mówi, że stan ran karty to `cpredSheetWoundState` (z wydrukowanego maksimum PW) — a tak
liczył wyłącznie atak. Z BC i SW liczyły: wszystkie Testy (`planCpredRoll`), PT Ustabilizowania celu
(`character-rolls.ts`), targowanie, podgląd kubka oraz napis i próg na karcie. Statysta z PW 35 przy
BC 6 i SW 0 (Wartość bojowa zeruje SW) miał przy 15 PW −2 w ataku i zero w Teście, a Medyk stabilizował
go z PT 10 zamiast 13. **Naprawa:** wszystkie te miejsca idą przez `cpredSheetWoundCondition`,
`cpredSheetWoundCheckPenalty` i `cpredSheetSeriousWoundThreshold`.

## Zamknięte 2026-09-12 (szósta sesja — kratka z liczby kolumn, naklejki bez kwadratu)

**11.09 (etap 04): edytor sceny pytał o piksele, a nie o liczbę kratek.** Rozmiar kratki ustawiał
wyłącznie suwak w pikselach, więc trafienie w skalę mapy było zgadywanką — „StrefaPrzemysłowa" miała
47 px zamiast 36,2 (1448 / 40). **Naprawa:** `gridSizeForColumns` i `gridCellsAlong`
w `shared/scenes.ts` (pięć testów), pole „Kratek w poziomie (skala mapy)" pod suwakiem
(`GridColumnsField` w `ScenePanel.tsx`), widoczne przy wgranym tle; mapa powitalna liczy tym samym
helperem. **Wpis proponował dwa pola — zostało jedno, decyzją MG:** kratka jest kwadratowa, a pliki
z paczek nie dzielą się równo (2896 × 2176 przy 40 × 30 to 72,4 i 72,53 px), więc dwa pola dawałyby
dwie różne odpowiedzi. Wiersze są podpowiedzią („W pionie wychodzi równo 30" albo „… 23,11 — ostatni
rząd rozjeżdża się o 5 px"). Dwie rzeczy, których zgłoszenie nie przewidziało: pole trzyma wpisywany
tekst na czas pisania (inaczej „4" w drodze do „40" przeskakiwało na wynik kratki 362 px), a pole
pikseli dostało `step="any"` (przy kroku 1 kratka 36,2 była `:invalid`). **Obejrzane i zapisane
na żywo** na „StrefiePrzemysłowej": 47 → 36,2 px, 40 × 30 równo, budżet walki Marcina nietknięty
(66,5 m / 12 m). Czy linie siadają co do piksela na pasach parkingowych — do oceny okiem MG.

**11.09 (etap 27e/27h): naklejka statusu wnosiła do interfejsu czarny kwadrat — a przepis
z zaległości by go nie zdjął.** Wpis kazał rysować statusy maską jak `HudIcon`, bo „maska bierze
alfę, czarne tło jest nieistotne". Nieprawda: pliki statusów zaczynają się od
`<path d="M0 0h512v512H0z"/>` bez `fill`, czyli **nieprzezroczystym** czarnym kwadratem, więc maska
z alfy dałaby pełny kwadrat w kolorze chipu. Sprawdzone w pliku przed kodem. **Naprawa:**
`StatusIcon` (`HudIcon.tsx`) z tą samą zmienną `--hud-icon` plus `.status-icon { mask-mode:
luminance }` — czerń znika, biała sylwetka bierze `currentColor`. Przepięte trzy miejsca (chip
w `CombatHud`, wybierak w `TokenContextMenu`, pasek grupy w `TokenGroupBar`); mapa bez zmian.
**Obejrzane** w menu figury w obu motywach: 17 ikon, zero `<img>`, sylwetki jasne nocą i ciemne
w dzień. Chipu w panelu postaci i paska grupy nie oglądano — wymagałyby nadania statusu albo
zaznaczenia grupy w walce trwającej na „StrefiePrzemysłowej"; to ten sam komponent i ta sama
reguła CSS.

**11.09 (etap 04): MG, który połączył się przy braku aktywnej sceny, po własnej aktywacji widział
dalej „Brak sceny".** Serwer przenosił gniazdo MG do pokoju sceny (`data.viewedSceneId === null`
w `scene:activate`), a klient wołał `applyScene`, które milczy, gdy lokalna scena jest `null`.
Przepis z wpisu — samo `setScene` w gałęzi MG — był niepełny: dałby mapę **bez figur**, bo figury
nowej sceny przychodzą dopiero z `state:sync`. **Naprawa:** `sceneStore.followActivation(scene,
isGm)` — MG bez sceny na ekranie idzie za aktywacją jak gracz, a `true` każe gniazdu wysłać
`state:request`; cztery testy w `client/src/scene-activation.test.ts`. **Obejrzane na żywo za zgodą
MG** na kampanii-śmieciu „Oględziny 12.09 — do usunięcia" (serwer nie ma trasy usuwania kampanii,
a stan „MG nie ogląda niczego" powstaje wyłącznie w świeżej kampanii, bo tworzenie sceny z panelu od
razu ustawia jej podgląd): scena „Test Brak sceny" z mapą Night City i pustym żetonem „Figura
testowa" → przeładowanie karty → „Brak sceny — utwórz i aktywuj…" → „Aktywuj" → mapa **z figurą**
od razu, bez przeładowania i bez „Pokaż".

## Zamknięte 2026-09-12 (piąta sesja — interfejs, który nie kłamie)

**10.09 (etap 14b/16f): zakładka „Walka" oferowała przyciski, które pasek na mapie wyszarzał —
i odwrotnie.** `CombatActions.tsx` pytał o jedno (`!isGm && action.cost === 'action' &&
actionSpent`), a pasek szedł przez prywatne `actionSlotRefusal` w `hotbar.ts` i pytał o wszystko:
blokady z 14e, statusowe (`cpredActionBlock` / `cpredMovementBlock`) i regułę katalogu „druga Akcja
Ruchu dopiero po pierwszej". **Naprawa:** `actionSlotRefusal` wyprowadzone jako
**`cpredActionRefusal(actionId, { statuses, turn, isGm })`**, wołane z obu wejść, plus
`cpredTurnRefusalInput(turn)` — jedno czytanie budżetu tury zamiast dwóch odręcznych
`resources.find('action')` (to one się rozjechały). Formularze („Wstrzymanie Akcji…",
„Ustabilizowanie…") przestały być wyjęte z warunku i gasną razem z resztą.

**Gałąź, której nie było w zgłoszeniu, a bez której naprawa byłaby regresem:** zakładka ma przycisk
**„Akcja Ruchu"** (koszt `move`), którego pasek nie ma — wspólna odmowa gasiłaby go zdaniem
o wykorzystanej **Akcji**, czyli o zasobie, którego ten przycisk nie dotyka. Stąd gałąź po koszcie
z katalogu. Sześć testów w `hotbar.test.ts`; **obejrzane na żywo** przez status „Powalony" nadany
Marcinowi (status blokuje też MG, więc nie trzeba było ruszać kolejki): oba wejścia dają odtąd
**identyczne zdanie** „Powalony token musi najpierw wstać (Akcja „Wstanie")", Wstanie zostaje żywe
w obu, Akcja Ruchu gaśnie blokadą ruchu. Status zdjęty, stan stołu przywrócony co do liczby.

**11.09 (ekran logowania): hasło podstawione z menedżera haseł nie odblokowywało „Zaloguj się" —
a sama naprawa przycisku byłaby gorsza od błędu.** `LoginPage.tsx` pytał o stan Reacta
(`disabled={busy || password.length === 0}`), a autofill pisze prosto do DOM-u, bez zdarzenia
`input`. Diagnoza ze zgłoszenia była trafna tylko w połowie: pole pełne, przycisk martwy — ale
odblokowanie guzika wysłałoby **pusty stan** przy pełnym polu, czyli „nieprawidłowe hasło" na
oczach użytkownika patrzącego na swoje hasło. **Naprawa:** `useAutofillableField`
(`client/src/autofill-field.ts`) — `read()` bierze wartość **z węzła** przy wysyłce, a efekt po
zamontowaniu przepisuje do stanu to, co już tam stoi; warunek o długości zszedł z przycisku,
bo autofill nie ma pewnego momentu. To samo na ekranie dołączania (`JoinPage.tsx`), gdzie pustkę
odbija „Wpisz imię.". **Obejrzane na żywo** na `[::1]:5173`: pusta wysyłka odbiła zdaniem,
a wartość podstawiona natywnym setterem **bez zdarzenia** zalogowała konto Tony'ego.

**06.09 (etap 23b): lista odbiorców przelewu zawierała statystów — rozstrzygnięta przez MG
12.09: „zostaw jak jest, ale posortuj".** Od 38a statyści **są** kartami, więc w „przelew do…"
stały „Ganger", „Cel 23x", „Automatyczna wieżyczka" i Demony. Nic się nie psuło (przelew do NPC-a
bywa całym sensem sceny), ale lista szumiała. **Naprawa:** `economy:history` niesie na każdym
odbiorcy `player: boolean` (czy karta ma właściciela), a karta rozdziela listę na dwa `<optgroup>`:
**„Postacie graczy"** i **„NPC i figury MG"**. Nikogo nie ubyło. Okno „Wymiana" z 38b **zostawione
bez zmian** — buduje listę tak samo, ale tam wieżyczka bywa sensownym celem, więc filtr jest
decyzją per lista (uwaga ze zgłoszenia, utrzymana). Test w `economy.test.ts`; **obejrzane na żywo**
z konta gracza: Marcin / Test 27x / avatar9 w pierwszej grupie, trzy statystyki i Frank w drugiej.

**10.09 (etap 41): dokładne oględziny NIE DZIAŁAŁY — błąd znaleziony dopiero oględzinami.**
Pozycja brzmiała „cały UI etapu nieoglądany w przeglądarce" i szacowała ryzyko na średnie.
Było wyższe: **jedyna droga gracza do dokładnych oględzin była przerwana**.
`requireCallableRequest` (`realtime/checks.ts`) przepisuje żądanie Testu **pole po polu** i wycinał
`sightingTokenId` — a to on mówi, na co gracz patrzy. Klient go słał (`SightingWindow.tsx`), serwer
go czytał (`character-rolls.ts:1138`), między nimi ginął po cichu: zdany Test Percepcji nie
odsłaniał **niczego**, bez błędu i bez odmowy. **Żaden test nie dotykał tego pola** — ani 15
w `shared`, ani 13 na gniazdach. **Naprawa:** pole dopisane do białej listy (adres jest bezpieczny,
bo o prawo do patrzenia pyta dopiero `revealSighting`), plus dwa testy na żywych gniazdach
przechodzące **pełną** drogę prośba → zgoda → rzut; sprawdzone, że bez poprawki padają.

**Odklikane przy okazji (41 i 38b), tą samą drogą — menu figury z automatyki:** „🔍 Przyjrzyj
się…" u MG („Oględziny — Marcin": głowa bez ochrony, Granatnik w rękach) i u gracza (z przyciskiem
prośby, którego MG nie dostaje); pełna ścieżka **prośba → drabinka PT u MG → zgoda → wezwanie →
kubek → rzut** (14 > PT 9) → **karta „Oględziny" z liczbami** („2k6 · 30/30", czyli to, czego
zwykłe spojrzenie nie pokazuje) i „Pokaż wszystko" otwierające okno z nagłówkiem „Przyjrzałeś się
dokładnie"; **„🎒 Przeszukaj…"** (38b) z właściwym zdaniem „Przeszukać można figurę, która leży
albo nie żyje i nie ma właściciela"; guziki **„Dobądź / Schowaj (Akcja) / Upuść"** przy wierszach
broni.

## Zamknięte 2026-09-12 (trzecia sesja — okienko w mgle)

**12.09 (etap 17a, znalezione przy oględzinach widoczności żetonów): gracz nie widzi pod mgłą
nawet własnej figury — serwer obiecuje co innego niż rysuje renderer.** `concealedFrom`
(`realtime/tokens.ts`) zwalnia z filtra mgły każdego, kto steruje figurą, i mówi to wprost
w komentarzu: „a player must never lose their own character off the map… losing sight of your own
token reads as a bug, not as suspense". Figura **przyjeżdża** do gracza — sprawdzone w `tokenStore`
— ale `fogSprite` leży nad `tokenLayer` i przy `visibility = 'fog'` bez odsłoniętych kształtów jest
czarny i nieprzezroczysty, więc zamalowuje ją razem z mapą. Objaw: gracz wchodzi na scenę
i widzi **czarny ekran bez niczego**, choć jego kamera jest wykadrowana dokładnie na nim.
To jest **coś innego** niż „czarne pole pod nieodsłoniętą mgłą", które MG zamknął 11.09 jako
zachowanie: tam chodziło o mapę, tu o obietnicę serwera, której klient nie dotrzymuje.
**Możliwa naprawa (do decyzji MG, bo to zmiana w tym, co gracz widzi):** wyciąć w masce mgły
kółko wokół figur, które ten widz kontroluje — mgła zostaje wszędzie indziej, ale gracz widzi
siebie i kawałek podłoża pod sobą. Kompozyt mgły już umie wycinać (`setFog` maluje kształty
z `blendMode: 'erase'`), więc to jedna pętla po `movableTokens`, nie nowa warstwa.

**Zamknięte tego samego dnia, po decyzji MG: okienko jest.** `MapRenderer.drawFogPeepholes`
wycina w kompozycie mgły krąg wokół każdej figury, którą steruje ten widz — ostatnim
przebiegiem, więc wygrywa także z zamalowaniem pędzlem (`hide`), tak jak na serwerze. Wielkość
wybrał MG: **około trzech kratek średnicy** (`fogPeepRadius` w `map/token-ring.ts`), a przy
figurze większej niż 1 × 1 promień rośnie tak, żeby pełne wycięcie objęło całą figurę z oprawą.
Okienko jedzie z figurą także **poza store** — `refreshFogPeepholes` wisi na `setTokens`,
na przeciąganiu i na kroku marszu — więc gracz nie idzie przez czerń do mety.

**Pierwsza wersja brzegu została odrzucona przez MG i to jest tu najciekawsze.** Rozmycie
złożone z pięciu pierścieni o malejącej alfie widać na mapie jako **koncentryczne okręgi**;
zanik idzie więc gradientem wypalonym na kanwie (`fogPeepTexture`), tą samą drogą, co światło
z 18b i pamięć mapy z 18c. Wpis w `pulapki-dev.md`.

**Czego okienko nie zdradza:** cudzych figur. `concealedFrom` nie wypuszcza ich z serwera, więc
pod okienkiem może się pojawić wyłącznie rysunek mapy. Nowa informacja dla gracza to sam kawałek
podłoża wokół jego postaci — i na to MG się zgodził wprost.

## Przeniesione 2026-09-04 (druga sesja — paczka „oczy i uszy")

Pięć pozycji z `POMYSLY.md` i z ostatniego akapitu `zaleglosci.md`, wybranych przez MG jako
jedna sesja klikania bez modelu: **wybuch i chmura gazu na mapie**, **rzut obrażeń obszaru
(16d)**, **„usuń wszystkie osłony" (16c)**, **dźwięki walki dobrane bez odsłuchu** i
**przechylenie figury dla stanu „nieprzytomny"**. Cztery zamknięte, jedna została częściowo
(dźwięki — zmierzone, ale ocena brzmienia należy do ucha MG).

**Wybuch i chmura gazu — obejrzane, arkusze pocięte dobrze.** Oba arkusze wczytują się
(`/fx/explosion.png` 1024², `/fx/smoke.png` 1280×768) i klatki idą po nich w kolejności
wiersz po wierszu: dla wybuchu 8×8 = 64 klatki po 128 px, dla chmury 5×3 = 15 klatek po 256 px.
Ognista kula wyszła na mapie w pełnym rozmiarze (11,5 m ≈ 575 px sceny, tryb `add`), a chmura
gazu — zielonkawą mgłą nad polem. **Zrzutem ekranu tego się nie łapie** (efekt trwa 1,1 s,
a runda zrzutu bywa dłuższa); sposób, który zadziałał, jest w pułapkach dev.

**Rzut obrażeń obszaru (16d) — odklikany.** Granatnik podwieszany avatar9 w pole między dwie
figury: karta ataku wypisała obie z odległością od środka, jeden guzik „Obrażenia 6k6" dał
**jeden** rzut (6k6 = 20), a „Zastosuj wszystkim (2)" wystawiło **dwie osobne karty obrażeń**
— „testowy 2x2: przebicie 7 (rzut 20 − OB 13), PW 35 → 28, Ciężka kurtka kuloodporna OB 13 → 12"
i „Automatyczna wieżyczka: przebicie 20, bez pancerza, PW 25 → 5". Ten sam rzut, różny wynik
przez pancerz — dokładnie „Każdy cel otrzymuje tyle samo obrażeń" (s. 174). Obie karty
cofnięte „Cofnij"; PW i ablacja pancerza wróciły.

**„Usuń wszystkie osłony" (16c) — odklikane, z Ctrl+Z.** Dwie osłony postawione, kosz je zdjął
(licznik „osłon: 2" → „brak osłon", guzik wyszarzony), a **Ctrl+Z przywrócił obie naraz**
(„Przywrócono 2 osłony"). Przy okazji drobiazg naprawiony w tej samej sesji: **kosze hurtowe
osłon, ścian, rysunków i stref nie mówiły o Ctrl+Z**, choć bliźniacze kosze świateł i punktów
dostępu mówiły — a wszystkie sześć zdarzeń `*:clear` woła `rememberDeletion`. Teraz mówią
wszystkie.

**Przechylenie figury dla „nieprzytomny" — zrobione (35°, nie 20°).** `down` czytał się gorzej
niż `dead`: trup ma wielkie ✕, szary portret i czarną podstawkę, nieprzytomny — ciemnoczerwoną
podstawkę i naklejkę wielkości paznokcia. Odtąd portret kładzie się na bok (`CONDITION_TILT_DEG`
w `TokenNode.ts`), i **dotyczy to obu stanów**: figura martwa też leży, a „nieprzytomny leży,
martwy stoi" byłoby gorsze niż brak przechylenia. **Kąt z pomysłu (20°) sprawdzono
w przeglądarce przeciwko pionowej kopii tej samej twarzy i podniesiono do 35°** — różnica przy
20° była, ale przy zoomie stołu nikt by jej nie zauważył. Obraca się wyłącznie portret
(`image` i `initial`); pierścień, łuk PW, podstawka, imię i naklejki zostają pionowe.

**Dźwięki walki — zmierzone, nie ocenione.** Ucho MG rozstrzyga, czy próbka pasuje; kod może
powiedzieć tylko, co w pliku jest. Dwanaście plików WAV przeliczono na obwiednie (szczyt, RMS,
liczba ataków, cisza na starcie i końcu) — nic nie okazało się dwoma zdarzeniami, jak
`shot-rifle` sprzed pół roku. **`bowstring.wav` jest w 65% ciszą** (dźwięk kończy się w 160 ms
przy pliku 460 ms) i ma najniższy RMS z całego zestawu (−24,5 dBFS) — co zgadza się z notatką
MG, że to najsłabsze dopasowanie. Pełna tabela — w notatce sesji. **Pozycja zostaje otwarta**
w `POMYSLY.md` do odsłuchu przy stole; do wymiany wystarczy plik w `public/sfx/` i wiersz
w `SFX_FILES` (plus cztery inne miejsca — patrz umowa „nowa próbka dźwiękowa mapy").

**Dwa błędy znalezione po drodze i naprawione** — opisane w notatce sesji: amunicja bez obrażeń
wystawiała guzik „Obrażenia" z pustą kością, a importer podręcznika po cichu wycinał
`thrown`, `maxRangeM` i `ammoIds` z typów broni.

## Przeniesione 2026-09-04 (oględziny Zdolności Ról 30a–30d)

Wszystkie cztery pozycje brzmiały tak samo — „Etap 30x nie był oglądany w przeglądarce.
Mechanika jedzie w testach (…), ale żadnego z tych ekranów nikt nie kliknął" — i wszystkie
cztery zamknięto jedną sesją, jedną kartą („Frank") przestawianą kolejno na dziewięć Ról.
Zamiast czterech osobnych wpisów: **co odklikano** i **sześć błędów, które przy tym wyszły**.

**Odklikane w komplecie.** 30a: panel sześciu zdolności z progami i wyszarzeniami, pudełko
„Zmysł Walki" w pasku akcji (tylko u Solo), koszt Akcji przy zmianie przydziału w trakcie tury
(z wierszem logu „Redukcja obrażeń 1 (2 pkt), Precyzyjny atak 1 (3 pkt)") i darmowy zapis tej
samej wartości, „− 1 (Redukcja obrażeń)" na karcie obrażeń **tylko przy pierwszym ciosie
Rundy** (drugi cios: 7 przez pancerz, bez redukcji), kafel „Fumble zignorowany (Wyjście
z opresji)" i wiersze „Precyzyjny atak 1" / „Wyczucie zagrożenia 1" w rozbiciu rzutu.
30b: panel Medycyny z sufitem 5 na Specjalizację, wiersz „Chirurgia 10 · Technologia Medyczna 3",
bloki farmaceutyków (guzik „Wytwórz" tylko przy środkach w zasięgu) i drabina kriosystemów;
panel Twórcy z sakiewką 2 pkt/poziom, dziesięcioma skutkami Ulepszania i tabelą PT/czasu;
⚒ Prowizorka (OB 7 → 11 na 30 min) z kończącym ją ⌫ oraz ⊕ +1 OB znikający po użyciu.
30c: sześć kategorii Wsparcia z tabelą, karta „Ktoś odpowiada · 7 ≤ 10 · … za 3 Rundy", wiersz
„w drodze" z guzikami MG, przybycie czterech Korpogliniarzy przy wzywającym z rzuconą
inicjatywą, odmowa Uniku; panel Korpo od „Poproś HR o pracownika" po Test Lojalności
(„1 < Lojalność 7 → Wykonuje polecenie"), z kartą pracownika zgodną z tabelą (Lekka kurtka
OB 11, B.C. pistolet 4k6, Rola Netrunner rangi 2, cyborgizacje w notatkach).
30d: panel Efektu Charyzmy z „To żart, prawda?" przy randze 2, karta „Odmowa · 6 ≤ PT 10 …
nie poprosisz ich przez 7 dni", Znajomości z dobitym targiem i zakupem o 10% taniej, Moto
z „+3 do Testów: …" i wyczerpanym Taborem, Wiarygodność ze zmianą szansy po dowodach (4 → 7 na 10) i szeptaną kartą Pogłosek z nazwą pobitego progu.

- **Nazwa Zdolności ścinała się do 15 px w ośmiu panelach naraz. ZAMKNIĘTE — naprawione 04.09.**
  Sześć zdolności Zmysłu Walki czytało się jako „R..", „W.", „B..", „P..", „W.", „W.". Dane były
  całe (pełne nazwy, pełne podpowiedzi) — układ nie. `.awareness-row` to siatka
  `1fr auto auto auto`, a `.awareness-name` ma `overflow: hidden`, więc jej minimum wynosi zero;
  w kolumnie tożsamości karty, która ma **sztywne 15 rem** (`.sheet-page`), wartość (4,5 rem),
  koszt (3,5 rem) i dwa guziki zjadały 201 z 216 px. Rozciąganie okna karty nic nie dawało, bo
  ta kolumna nie rośnie. Naprawa: w `.cp-awareness` i `.hud-form` wiersz przestaje być siatką,
  nazwa bierze całą pierwszą linię, reszta schodzi do drugiej. **Drugi dom tego samego panelu**
  — pudełko „Zmysł Walki" w pasku akcji — miał to samo (52 px na 102 potrzebne) i wymagał
  drugiego selektora; rejestr awansów w `.cp-advance` zostaje jednolinijkowy, bo ma miejsce.

- **MG nie mógł zmienić Roli Medykowi z wydanymi punktami Specjalizacji. ZAMKNIĘTE —
  naprawione 04.09.** Objaw: wybór Roli na karcie wracał na starą wartość, a na dole stało
  „Błąd zapisu!" i „Ta postać nie ma tej Zdolności Specjalnej" — zdanie o Specjalizacji, choć
  zmieniano Rolę. Diagnoza: `character:update` waliduje **scaloną** kartę
  (`cpredSpecialtiesProblem`), bo rozmiar sakiewki zależy od rangi; ta sama łata potrafi jednak
  **zabrać Zdolność**, bo `roleId` jest od 29a u MG zwykłym polem, a zmiana Roli bez odłożenia
  starej do `formerRoles` zostawia `medicine` bez właściciela. `cpredSpecialtyProblem` przy
  `rank === null` i niepustym przydziale zwraca `NO_ABILITY` — czyli odrzucał **tę łatę i każdą
  następną**. Ten sam potrzask miał Tabor Nomady (`cpredFleetProblem`). Naprawa:
  `cpredDropOrphanedRolePurses` zdejmuje sakiewkę bez Zdolności **przed** trzema walidacjami;
  przy wieloklasowości nie schodzi nic, bo `cpredRoleAbilityRank` pyta też o `formerRoles`.
  Pokryte testem czystej funkcji (trzy przypadki) i testem serwera na gnieździe.

- **Guzik z napisem w rządku ± był ścinany do 1,6 rem. ZAMKNIĘTE — naprawione 04.09.**
  „Wezwij" Wsparcia czytało się jako „Wezw", bo `.awareness-steps button { width: 1.6rem }` —
  reguła pisana dla kwadratowych „+"/„−" — trafia też w guziki z napisem. **To drugie spotkanie
  z tym samym błędem:** 29b naprawiło go wąsko dla `.advance-buy` („Podn" zamiast „Podnieś"),
  zostawiając regułę, która go powodował. Tym razem `width` ustąpił `min-width` dla wszystkich,
  a obejście z 29b zeszło jako martwe.

- **Licznik figur Wsparcia padał dwa razy. ZAMKNIĘTE — naprawione 04.09.** Kolejka Inicjatywy
  pisała „Korporacyjne służby bezpieczeństwa ×4 ×4": `describeBackupPending` doklejało `×count`
  do etykiety, a `CombatPanel` maluje `{row.label} ×{row.count}` z własnego pola widoku.
  Etykieta nazywa odtąd wyłącznie „kto" — zgodnie z komentarzem przy `ReinforcementView.label`
  („the system's own words for who is coming").

- **Odmowa Uniku wracała jako surowy kod. ZAMKNIĘTE — naprawione 04.09.** Na czacie stawało
  „Błąd ataku: BACKUP_CANNOT_DODGE" zamiast „Funkcjonariusze Wsparcia nie mogą Unikać pocisków".
  Mylące, bo zdanie **istniało** — w ogólnym `ackErrorText`, a `attack:evade` idzie przez
  `attackAckErrorText`, gdzie brakowało wszystkich trzech kodów tej ścieżki
  (`BACKUP_CANNOT_DODGE`, `SHIELD_CANNOT_DODGE`, `DODGE_BLOCKED`). Zdanie Ludzkiej tarczy wzięto
  z `CPRED_GRAPPLE_PROBLEM_MESSAGES`, zgodnie z umową „zdania kodów silnika mieszkają w shared".

- **Guzik „Kup" pisał cenę sprzed dobitego targu. ZAMKNIĘTE — naprawione 04.09.** Przy targu
  Fixera („−10% od najbliższego zakupu") guzik mówił „Kup — 20 ed", a z konta schodziło 18;
  prawdę mówiła dopiero karta ekonomii po zakupie („Targ: Dziesięć procent −10% · cena
  z katalogu 20 ed"). Klient liczy teraz cenę tą samą funkcją, co serwer
  (`cpredHaggledPrice`), z tym samym warunkiem `discount > 0`, a podpowiedź guzika nazywa
  cenę katalogową.

## Przeniesione 2026-09-03 (zestaw A — leczenie, regeneracja i środki zużywalne, trzecia sesja)

- **Farmaceutyki nie miały zapasu dawek. ZAMKNIĘTE — zrobione 03.09.** Pierwotny wpis: „Panel
  drukuje pięć środków słowami podręcznika i mówi, ilu Medyk ma dostęp, ale który wybrał,
  wytworzenie dawki (Test PT 13, surowce za 200 ed) i podanie jej (Akcja) prowadzi MG. Brakuje
  modelu przedmiotu zużywalnego — wiersz ekwipunku to wolny tekst bez licznika."
  **Diagnoza była o jedno zdanie za surowa:** `CpredGearRow` miał `qty` od dawna, brakowało
  wyłącznie tego, co **zużycie sztuki oznacza**. Naprawa dodaje więc jedno pole, nie tabelę:
  `CpredGearRow.consumable` niesie id środka z nowego, bezzależnościowego modułu `pharma.ts`,
  a dwa zdarzenia robią resztę — `character:craft-pharma` (rzut TECH + Technologia Medyczna vs
  PT 13; **surowce za 200 ed schodzą z konta także po porażce**, bo tak mówi zdanie „W przypadku
  porażki surowce przepadają", a udany Test daje tyle dawek, ile wynosi Umiejętność) oraz
  `character:use-dose` (Akcja, zasięg ramienia, bramka „Postać niebędąca Medykiem nie potrafi
  poprawnie podawać farmaceutyków"). Cztery z pięciu środków rozlicza silnik; Stym został otwarty
  i ma własny wpis w `zaleglosci.md` z gotowym przepisem. Obejrzane w przeglądarce: wytworzenie
  (3 dawki, −200 ed), wiersz „Antybiotyk × 3" z guzikiem „Podaj", podanie sobie i komuś innemu.

- **Ustabilizowanie nie sprawdzało, czy medyk sięga do pacjenta. ZAMKNIĘTE — zrobione 03.09.**
  Pierwotny wpis (z `POMYSLY.md`, 30.07): „RAW nie podaje zasięgu tej Akcji, więc serwer wymaga
  tylko, żeby cel był widocznym tokenem kampanii; przy stole »ratuję go z drugiego końca ulicy«
  jest oczywistym nadużyciem." Naprawa: `requireStabilizeReach` w `realtime/character-rolls.ts`
  mierzy `metresBetweenTokens` przeciw `CPRED_MELEE_REACH_M` — **ten sam** zasięg, który mierzy
  Pochwycenie, bo czynnością jest dotknięcie rannego. Trzy rozstrzygnięcia warto zapisać:
  zasięg obowiązuje **wszystkich, MG włącznie** (wyjątek od zwyczaju „MG omija blokady", bo MG
  stabilizuje figurą stojącą na mapie); medyk bez żetonu na scenie pacjenta dostaje odmowę
  `STABILIZE_NOT_ON_SCENE`, a nie zwolnienie; a sprawdzenie idzie **przed** `spendStabilizeAction`,
  żeby odmowa „za daleko" nie kosztowała tury. Obejrzane w przeglądarce na obu gałęziach.

- **PW nie wracały nigdy. ZAMKNIĘTE — zrobione 03.09** (wpis z `POMYSLY.md`, 03.09). `treatment.ts`
  umiał zdjąć Ranę Krytyczną, `damage.ts` odjąć PW, a drogi w drugą stronę nie było wcale poza
  wpisaniem liczby ręką. Nowy moduł `shared/systems/cpred/recovery.ts` liczy **dzień odpoczynku**
  (s. 222–223): BC punktów, podwójne przy chromie „Ulepszone przeciwciała" (s. 362), plus 2 za
  Antybiotyk (s. 150), do maksimum; „Splot skórny" i „Pancerz podskórny" odzyskują przy tym 1 OB
  (s. 363). Warunek „po udanej stabilizacji" siedzi w nowym `CpredCharacterData.recovery`, a
  **udane Ustabilizowanie ustawia go na każdym progu ran** — do tej sesji rzut na stojącego
  pacjenta nie robił **nic**, więc PT 10 i PT 13 z tabeli progów były PT donikąd. Nadwyrężenie
  („Jeśli pacjent przesadzi…") zabiera dzień, ustabilizowanie i tydzień antybiotyku naraz.
  **Uwaga na jedno odstępstwo od wpisu:** „opieki jako mnożnika tempa" w podręczniku nie ma —
  szpital zmienia cenę (s. 225), nie szybkość.

## Przeniesione 2026-09-03 (dwa długi higieny, obie z drugiej sesji tego dnia)

- **`tsc --noEmit` na serwerze miał jeden błąd, którego vitest ani ESLint nie widziały.
  ZAMKNIĘTE — naprawione 03.09.** `attacks.test.ts:1941` — `expect(card.system.ammo?.id)` przy
  `Property 'id' does not exist on type '{}'`. Diagnoza dokładna: lokalny interfejs `AttackCard`
  opisywał `system` jako `Record<string, unknown>`, a przy `noUncheckedIndexedAccess`
  `card.system.ammo` to `unknown` — optional chaining zawęża je do `{}`, na którym nie ma
  żadnego pola. Naprawa **nie** przez rzut w miejscu asercji: `system` dostał prawdziwy kształt
  `CpredAttackMeta & { margin: number; multiplier?: number }` (planer plus dwie liczby, które
  dokłada serwer w `realtime/attacks.ts`), a trzynaście rozsianych po pliku rzutów
  `as AttackCard` zastąpiły dwa pomocniki: `attackCard()` i `requireAttackCard()`. **Jedyny
  rzut w pliku siedzi teraz w `attackCard()`** — i jest tam konieczny, bo `RollAttackMeta.system`
  w `dice.ts` jest `Record<string, unknown>` **świadomie**: silnik kości nie wolno mu wiedzieć,
  czym jest CP RED (separacja rdzeń/system). Testu w `shared` nie zmieniano. Sprawdzone:
  `tsc --noEmit` czysty w **całym monorepo** (`shared`, `server`, `client`).

- **Zestaw testów serwera padał losowo pod równoległością. ZAMKNIĘTE — naprawione 03.09.**
  Dwie przyczyny, obie potwierdzone w kodzie, nie zgadnięte:
  1. **`waitFor` bierze pierwszą wiadomość, jaka przyjdzie.** Publiczny rzut dociera także do
     gniazda MG, a jego kopia potrafi wylądować już **po** tym, jak test, który go wywołał,
     wrócił na kopii gracza — wtedy `waitFor` następnego testu rozwiązuje się na karcie
     poprzedniego. Naprawa: dopasowanie po treści. `roles30d.test.ts` dostał `waitForMatch`
     i `waitForRoll(socket, title)`; sześć oczekiwań na `chat:message` czeka teraz na swoją
     kartę po tytule („Pogłoski", „Targowanie się", „Efekt Charyzmy", „Test Rzetelności",
     „Prowadzenie pojazdów") albo po obecności rozliczenia ekonomii. `netdemons.test.ts` dostał
     własne `waitForRoll` — tam kolidowały karta wykrycia Demona i trzy karty Tury Demona;
     dopasowanie idzie po tytule wymiany („Miecz → Mur", bo `plan.label` to
     `${program.name} → ${demon.name}`) i po „Kontrola".
  2. **Rzut, od którego zależy pięć testów niżej — i który przegrywa raz na sto.** To była
     **główna** przyczyna, a zapis zaległości jej nie znał: kaskada wyglądała na wyścig, bo
     padało zawsze kilka testów naraz. Netrunner przejmuje węzeł kontrolny Testem Interfejsu
     10 przeciw **PT 1 wypisanemu na piętrze**. Naturalna jedynka każe dorzucić kość i ją
     **odjąć** (dorzut sam już nie wybucha), więc najniższy możliwy wynik to **równo 1** —
     a Test wymaga „więcej niż PT". Zmierzone na milionie rzutów: **0,998 %**. Gdy trafi,
     w `netdevices.test.ts` pięć następnych testów wraca z `NET_NODE_NOT_HELD`, a
     w `netdemons.test.ts` Demon nie ma czego odebrać, więc „odebrany" nie pada i PT węzła
     nigdy nie rośnie do 31. **Wzorzec naprawy istniał w repo od dawna** — `netrun.test.ts`
     ma na to pętlę dziesięciu podejść; brakowało jej w dwóch pozostałych plikach. Dołożona:
     w `netdevices.test.ts` do sześciu podejść (walka zaczyna się dopiero niżej, a poza walką
     `spendTurnForToken` zwraca „not-in-combat", więc budżetu Akcji Sieciowych nie ma),
     w `netdemons.test.ts` **jedna** powtórka — walka trwa, ranga 10 daje pięć Akcji na Rundę,
     trzy poszły na ataki wyżej, więc drugie podejście to piąta Akcja i na trzecie budżetu już
     nie ma. Dwa podejścia znoszą 1 % do 0,01 %.
  3. **`zones.test.ts` mierzył spadek PW od stanu, który mógł już być zerem.** Kolec ma 50 PW
     (BC 8, SW 8), podłoga elektryczna bije 6k6 za wejście, a **przy zerze serwer odmawia
     graczowi ruchu w ogóle** (`realtime/movement.ts`) — więc walk się nie odbywa, spadek jest
     0 → 0 i test pada na `expected 0 to be less than 0`, obwiniając asercję zamiast stanu.
     Naprawa: pomocnik `healUp()` stawia kartę na pełni i **zwraca** tę liczbę; cztery testy
     mierzące PW zaczynają od niego, a piąty (rozliczenie na koniec Tury) dostał go zamiast
     ręcznej łaty `hpCurrent: 50` wpisanej tam wcześniej — jej komentarz „Kolec leży na zerze"
     był zresztą pierwszym śladem tej diagnozy.

  4. **Pięć plików miało `beforeAll` bez podniesionego limitu czasu.** Wyszło dopiero
     w pomiarze po trzech poprawkach wyżej: jeden przebieg na dwanaście padł
     w `screamsheets.test.ts`, i to **na poziomie pliku** (`FAIL src/screamsheets.test.ts
[ src/screamsheets.test.ts ]`), a nie na asercji — czyli w haku, nie w teście. Hak robi
     `npx prisma migrate deploy` (osobny proces CLI Prismy) i podnosi Fastify z Socket.IO,
     a pod pełną równoległością nie mieści się w domyślnych **10 s** vitesta. Wszystkie
     pozostałe pliki dymne mają `}, 60_000);` — te pięć (`compendium`, `netcombat`, `netrun`,
     `netrunning`, `screamsheets`) go nie miało. Dopisane. To jest wreszcie **ta** przyczyna,
     którą stary wpis w `pulapki-dev.md` opisywał jako „testy dymne pękają na limicie czasu";
     nowy plik dymny musi dostać ten limit razem z hakiem.

  Sprawdzone po wszystkich czterech naprawach: **piętnaście pełnych przebiegów `vitest run`
  pod rząd, 918/918 za każdym razem** — zero porażek. Dla porównania: przed czwartą naprawą
  dwanaście przebiegów dało jedną (`screamsheets.test.ts` na limicie haka).

## Przeniesione 2026-09-02 (trzy błędy z oględzin etapów 31 i 32)

- **Broń podwieszana nie miała wyboru amunicji (01.09). ZAMKNIĘTE — naprawione i obejrzane
  02.09.** Diagnoza była głębsza niż zapis zaległości: brakowało nie tylko listy w wierszu `↳`,
  ale i **pola, w którym nabój miałby siedzieć**, i **gałęzi w planerze, która by go czytała**.
  `secondaryWeaponRow` ustawiała broni podwieszanej `ammoId: undefined` z komentarzem „nabój
  w magazynku hosta należy do hosta", a `planCpredAttack` i tak zerował profil
  (`const ammo = firedWith ? null : weapon.ammo`) — czyli **żaden** nabój specjalny nie miał jak
  wyjść z granatnika, choćby wpisać go ręką w bazie. Naprawa w czterech miejscach: nowe pole
  karty `attachmentAmmoId` (mapa `id dodatku → id naboju`, obok `attachmentAmmo`), nowe wejście
  planera `secondaryAmmo` (rozwiązywane przez wołającego, jak `ammo`), `weapon:reload`
  z `attachmentId` przyjmujące `ammoId` i pasujące nabój **do broni podwieszanej**, nie do
  karabinu (`requireLoadableAmmo` z parametrem `against`), oraz `AmmoPicker` w wierszu `↳`.
  Demontaż dodatku zabiera teraz i magazynek, i załadowany nabój. **Obejrzane w przeglądarce
  02.09** na „Militech Dragonie" avatar9: lista przy granatniku pokazała **wyłącznie granaty**
  (dymna, EMP, hukbłyskowa, gaz łzawiący, usypiająca…), a lista przy samym karabinie — wyłącznie
  kule, czyli sprawdzenie naprawdę idzie po broni podwieszanej. Wybór „Amunicji dymnej" napełnił
  magazynek 0/1 → 1/1 **nie ruszając 25/25 karabinu**, dymek nad celem wycenił strzał z linii
  granatnika („0–6 m · PT 16 · 1 → 0"), a strzał postawił na mapie **prostokąt „Dym −4"** —
  z kartą „nabój: Amunicja dymna · obszar 10×10 m · odchylenie…". Zwykłe ⟳ dolewa magazynek
  i **zachowuje** wybrany nabój. Testy: 3 w `shared`, 4 na serwerze.

- **Podgląd broni nad żetonem pokazywał wiersz, nie dodatek (01.09). ZAMKNIĘTE — naprawione
  i obejrzane 02.09.** Przyczyna nie leżała w planerze (ten obsługuje `attachmentId` od etapu 31)
  ani w banerze, tylko w tym, że `TargetTooltip` budował intencję **własną kopią** kodu
  z `loadAttackAtToken` i przy przepisywaniu zgubił `attachmentId` (a przy okazji `thrown`).
  Naprawa usuwa kopię: jeden `intentFromTargeting` w `attack-targeting.ts` obsługuje obie drogi,
  a gałąź paska akcji dostała `attachmentId` ze slotu. **Obejrzane 02.09**: chmurka nad Rudym
  Kwiatkowskim powiedziała „Granatnik podwieszany" i policzyła jego magazynek. Testy: 4 u klienta.

- **Odmowa serwera przy ręcznej łacie karty zostawiała pole z wartością, której nie ma w bazie
  (02.09). ZAMKNIĘTE — naprawione i obejrzane tego samego dnia.** Potwierdzona diagnoza z zapisu:
  `endSave` adoptował widok serwera **tylko** przy `ok === true`, a przy odmowie zapalał sam stan
  `error` — optymistyczna łata zostawała na ekranie do przeładowania strony. Przy odmowie ack
  nie niesie widoku (`{ ok: false, error }`) i broadcast nie idzie (bo nic się nie zmieniło), więc
  nie było **do czego** wracać; naprawa dokłada w `characterStore` cień `serverViews`
  (aktualizowany przez `applySync`, `applyUpsert` — także wtedy, gdy optymistyczny stan wygrywa —
  i udany zapis), z którego odmowa przywraca kartę, gdy nic już nie jest w locie. Druga połowa to
  powód: `saveErrors` niesie kod odmowy, a `characterSaveErrorText` tłumaczy go na zdanie do paska
  „issues" na dole karty (i na `title` nagłówka). Nowa tabela `CPRED_ROLES_PROBLEMS` w `shared`
  dopisuje zdania dla `ROLE_TWICE` i `UNKNOWN_ROLE`. **Obejrzane 02.09** na „Franku"
  z podstawionym `formerRoles: [solo]`: wybór Roli „Solo" wrócił do „— brak —", tytuł został
  „FRANK" (bez „FRANK SOLO"), a na dole karty stanęło „Ta Rola już jest na karcie — jedna Rola
  stoi na niej tylko raz.". Dotyczy **każdej** odmowy `character:update`. Testy: 4 u klienta.

## Przeniesione 2026-09-02 (oględziny rozwoju postaci — 29a i 29b)

- **Etap 29a — reszta pięciu ścieżek. ZAMKNIĘTE — odklikane 02.09.** Nośnikiem był **„Frank"**
  (pusta karta poligonu, na czas sesji własność konta `Tester`, Nomada z Moto 4 i 100 PD);
  po sesji przywrócony do stanu sprzed. (1) **„Podnieś"** — Atletyka 2 → 3 za 60 PD: licznik
  spadł 100 → 40, wiersz w panelu przeskoczył na „3 → 4 · 80 PD", strona pierwsza pokazała
  Atletykę 3, a rejestr — świeży wiersz „Atletyka 2 → 3 · −60 PD · 40 PD" **bez przeładowania**.
  (2) **Filtr „tylko na które mnie stać"** — przy 40 PD z 66 szczebli zostały 62, wyłącznie po
  20 i 40 PD; wiersze po 60, 80, 120 i 300 PD zniknęły. (3) **Brak PD** — guziki wyszarzone
  z podpowiedziami „Brakuje 200 PD" (Moto 4 → 5) i „Brakuje 20 PD" (Ogień ciągły 2 → 3).
  (4) **Tylko do odczytu u gracza** — „Poziom: Atletyka", „Ranga: Moto" i „Punkty Doświadczenia"
  mają `readOnly`; **wpisane z klawiatury „9" i „8" nie weszły** przy ognisku w polu, a wybór
  Roli jest `disabled`. U MG te same trzy pola przyjęły wpis (ranga Zmysłu Walki 1 → 4 ręką MG
  weszła i **odświeżyła panel gracza na żywo**). (5) **„✦ Przyznaj wszystkim"** — 20 PD z powodem
  „sesja oględzin 02.09" dostało **pięć postaci graczy z kampanii** (Tony, avatar9, Test 27x,
  Marcin, Frank), a **żaden BN** (Rudy Kwiatkowski 0) i **żadna postać z innej kampanii**;
  każda dostała wiersz rejestru z powodem. Zabranie −20 PD wróciło wszystkim do zera i
  **nie zeszło poniżej** (Frank stał na 0 i na 0 został).

- **Etap 29a — komunikat „Przyznano N PD" liczył postaci dwa razy. ZAMKNIĘTE — naprawione
  02.09.** Po przyznaniu stanęło **„Przyznano 20 PD — 5 5 postaci."**: `awardPoints`
  w `CharacterPanel.tsx` składało zdanie z `plural(awarded, …)`, które samo dokleja liczbę,
  i doklejało `awarded` jeszcze raz przed nim. Naprawa: `pluralWord` (dodany w 27f właśnie dla
  miejsc formatujących liczbę osobno) — sprawdzone w przeglądarce: „Zabrano 20 PD — 5 postaci."
  Drugie użycie `plural` w tym samym pliku (odnowienie Szczęścia) jest poprawne i zostaje.

- **Etap 29b — trzy ścieżki od strony MG. ZAMKNIĘTE — odklikane 02.09.** (1) **Darmowy powrót
  do posiadanej Roli** — Frank (Nomada 4) kupił za 60 PD **Solo**, MG podniósł mu Zmysł Walki
  do 4, a wtedy lista w panelu pokazała **„Nomada — powrót (Moto 4)"** i guzik obiecał „za darmo,
  Moto wraca na poziom 4". Powrót przy **0 PD w zapasie** przeszedł, kosztował **0** i zostawił
  w rejestrze wiersz „Nomada — powrót do Roli (Moto 4) · +0 PD"; powrót w drugą stronę (do Solo)
  też. (2) **Rzut ze Zdolności poprzedniej Roli** — u Franka **będącego Solo** (Nomada
  poprzednia, Moto 4) okno rzutu Prowadzeniem pojazdów pokazało „Refleks (REF) +5 ·
  Prowadzenie pojazdów +4 · **Moto 4 +4** · 1k10 + 13", a karta na czacie ten sam chip „Moto 4 +4"
  przy wyniku 20. (3) **Ręka MG** — obie rangi (`Ranga: Zmysł Walki`, `Ranga: Moto`) są u MG
  edytowalne i u gracza tylko do odczytu; odmowy sprawdzone na żywym gnieździe:
  **`ROLE_TWICE`** przy wpisaniu bieżącej Roli w `formerRoles` i przy wybraniu poprzedniej Roli
  w polu „Rola", **`UNKNOWN_ROLE`** przy nieznanej Roli w `formerRoles`. **Ustalenie:** nieznane
  `roleId` **bieżącej** Roli nie dochodzi do `cpredRolesProblem` — parser karty odrzuca je
  wcześniej jako `INVALID_DATA`, więc `UNKNOWN_ROLE` wychodzi wyłącznie z `formerRoles`.

## Przeniesione 2026-09-01 (druga sesja — pasek dodatków i domknięcie etapu 31)

- **Broń podwieszana i bagnet są nieosiągalne z paska akcji (01.09). ZAMKNIĘTE — naprawione.**
  `cpredHotbarSlots` budowało sloty wyłącznie z `sheet.weapons`, więc z granatnika
  podwieszanego i z bagnetu strzelało się tylko z karty postaci. Naprawa: `cpredWeaponOptions`
  bierze katalog dodatków i typy broni, a `weaponOptionKey` (wiersz + dodatek) niesie tożsamość
  do czterech miejsc, które dotąd kluczowały na samym `rowId` — id slotu, id przeładowania,
  grupowanie panelu i pamięć trybu ognia u klienta. Osiem nowych testów w `hotbar.test.ts`.
  Odklikane: pasek avatar9 pokazał „Bagnet" (3) i „Granatnik podwieszany" (4) osobnymi
  klawiszami, przeładowanie granatnika z paska zmieniło 0/1 na 1/1 **nie ruszając** magazynka
  karabinu (25/25), strzał z granatnika załadował kubek na pole z obszarem 10×10 m, a karta
  ataku bagnetem powiedziała „Militech Dragon · Bagnet" i policzyła go **Bronią białą**
  (nie Bronią ciężką karabinu) z odmową „Do ataku wręcz cel musi być nie dalej niż 2 m"
  powyżej dwóch metrów.

- **Etap 31 — oglądnięte sześć rzeczy z ośmiu (01.09). ZAMKNIĘTE — komplet odklikany.**
  Trzy brakujące:
  (1) **noktowizor kasujący karę za dym** — ten sam strzał avatar9 → Automatyczna wieżyczka
  (4 m, PT 15, ta sama chmura): **bez** „Celownika noktowizyjnego" rozbicie miało
  `Refleks +5 · Broń krótka +10 · Test łaty 15 −1 · Dym −4 · Złącze smartguna +1` (= +11),
  **z nim** `… bez wiersza „Dym"` (= +15). Kara **znika z rozbicia**, a nie jest równoważona
  dodatnim wierszem — dokładnie tak, jak zapowiada komentarz w `attacks.ts`.
  (2) **luneta snajperska** — w VTT nazywa się **„Luneta dalekiego zasięgu"**; strzał
  z Celowaniem (noga) z 19 m dopisał wiersz **„Luneta dalekiego zasięgu +1"**, choć do 51 m
  brakowało — czyli bonus wszedł z tytułu Celowania, nie odległości.
  (3) **demontaż przycinający naboje** — Arasaka Minami 10 przeładowana do **50/50**, po zdjęciu
  chipa „Magazynek bębnowy" pokazała **30/30**, nie 50/30.

- **Celowanie w statystę — „zdanie zamiast rany". ZAMKNIĘTE — odklikane 01.09.**
  Strzał z Celowaniem (noga) w **Automatyczną wieżyczkę** (figura bez karty, OB 0): trafienie
  17 vs PT 15, obrażenia 2k6 = 8, a karta zastosowania powiedziała „Przebicie: 8 obr. · rzut 8 ·
  bez pancerza · PW 25 → 17" z chipami **„Bez ran → Lekko ranny"** i **„Celowanie (noga):
  Złamana noga"** oraz zdaniem „−4 do Ruchu (minimum 1)". Rana jest **nazwana**, nie losowana
  z tabeli 2k6.
  **Uwaga na przyszłość:** drugiego statysty, „testowy 2x2", tą drogą nie sprawdzisz — ma
  **OB 13**, a 2k6 nigdy tyle nie przebije, więc rana krytyczna nie ma jak powstać.

## Przeniesione 2026-09-01 (wraz z wycofaniem etapu 27g)

- **Etap 27i — pomiar fps nie objął sceny ze światłami i mgłą. ZAMKNIĘTE — bez pomiaru.**
  Pozycja czekała na etap 27g (decyzja MG z 28.08). **01.09 MG wycofał etap 27g**, bo
  wydajność sprawdził samodzielnie poza sesją — a razem z adresem znika powód, dla którego
  pozycja stała otwarta. Treść oryginalnego wpisu, bez zmian:

  - **Etap 27i — pomiar fps nie objął sceny ze światłami i mgłą.** „Strzelnica" ma widoczność
    `open`, więc 160,1 → 161,2 fps mierzy **samą warstwę efektów**, a nie najgorszy przypadek
    z kryterium etapu. Warstwa rysuje na klatkę kilka ścieżek `Graphics` i najwyżej jeden sprite,
    więc rezerwa jest duża — ale liczby dla sceny z dynamiczną widocznością nadal nie ma.
    **Decyzja MG z 28.08: pomiar idzie do etapu 27g**, a nie do najbliższej sesji zaległości —
    scena, na której się go robi, już stoi („Korytarz 16e", widoczność Dynamiczna).

## Przeniesione 2026-08-31 (pasek figury bez karty: rany, Testy, przeładowanie)

Trzy pozycje długu oględzin, wszystkie z jednego obszaru — paska figury bez karty postaci —
plus dwa błędy znalezione przy okazji i naprawione tą samą sesją.

- **Statysta nie miał skąd być załatany ani wyleczony. ZAMKNIĘTE — panel „Rany" w pasku.**
  Diagnoza z 30.08 była trafna w całości: serwer umiał leczyć figurę bez karty od 29.08
  (`treatableInjuries` czyta `combatProfile`, `applyTreatment` pisze do niego z powrotem),
  a `loadTreatInjuryCup` od początku brał **adres żetonu**, nie karty. Brakowało wyłącznie
  ekranu. Doszła sekcja `FigureInjuries` w pasku (nowy komponent, klasa `cp-injuries`, więc
  wiersz rany wygląda identycznie jak na karcie) i refaktor `TreatInjury`: pacjentem jest
  **figura** (`{ tokenId, name, characterId? }`), a nie id karty, którego statysta nie ma.
  Odklikane 31.08 na wieżyczce z poligonu: „Złamane żebra" nadane ręką MG, załatane
  Ratownictwem 23 vs PT 13 („efekt milczy do końca dnia"), potem wyleczone 19 vs PT 15
  („schodzi z karty") — z zapisem w `combatProfile` żetonu i kartami na czacie.

- **Ręka MG nad ranami figury bez karty — dołożona przy okazji.** Do 31.08 rana wchodziła
  staty­ście **wyłącznie regułą** (gaz, granat hukowy, broniona strefa, Celowanie w nogę);
  MG nie miał jak jej nadać ani zdjąć bez edycji bazy. `character:injury` przyjmuje teraz
  `tokenId` zamiast `characterId` i idzie tą samą funkcją, co gaz
  (`applyForcedFailureToTokenHp`) — więc rana niesie karę do RUCH-u, dopłatę do Testu
  Przeżywalności i zabraną Akcję z 14e, a karta na czacie jest zwykłą kartą obrażeń
  i „Cofnij" działa bez jednej nowej linijki.

- **Wsparcie poziomu 10 nie rzucało Wartością bojową w piętnastu Umiejętnościach.
  ZAMKNIĘTE — lista Umiejętności w profilu.** Zrobione ogólniej niż sama zaległość:
  `CpredCombatProfile.skills` (id → poziom) niesie **dowolna** figura bez karty, agent
  federalny dostaje swoje piętnaście automatem przy postawieniu
  (`cpredBackupSkillLevels`), a MG dopisuje ręcznie w edytorze profilu. Rzut idzie przez
  `character:roll` z `attackerTokenId` i jest przyjmowany **tylko** dla Umiejętności z tej
  listy (`STATIST_CANNOT_ROLL_THIS` dla reszty) — jedna liczba `skillLevel` nie czyni
  gangera biegłym w Kryptografii. Odklikane 31.08: „Percepcja (INT) · 1k10+12 = 17"
  z rozbiciem „Inteligencja (INT) +0 · Percepcja +12".

- **Przeładowanie statysty w trwającej walce. ZAMKNIĘTE — odklikane 31.08.** Pudełko
  „Przeładuj: Karabin szturmowy 9/25" napełniło magazynek do 25/25, zgasło z podpowiedzią
  „Magazynek jest pełny", a `turnState` wieżyczki zapisał `action: { id: 'reload' }` —
  czyli Akcja została policzona.

- **Błąd znaleziony przy okazji: cztery z sześciu kategorii Wsparcia biły jak krawężnicy.**
  `sanitizeCombatProfile` klampowało `skillLevel` i `evasion` do `SKILL_LEVEL_MAX` (10),
  a to jest limit **Umiejętności postaci**. Profil statysty trzyma w tym polu Wartość
  bojową, czyli sumę Cechy i Umiejętności (s. 158) — 14, 16, 15 i 14 u czterech kategorii
  i 14 u wszystkich pięciu Demonów. Zapis do bazy szedł poprawny, ale **każdy odczyt**
  ścinał go do 10. Sufitem jest teraz `STATIST_SKILL_LEVEL_MAX` (= CPRED_STAT_MAX +
  SKILL_LEVEL_MAX). Nie wyszło wcześniej, bo 30c nie było oglądane, a testy sprawdzały
  `cpredBackupProfile` — czystą funkcję **przed** sanityzacją.

- **Błąd znaleziony przy okazji: jedna z piętnastu Umiejętności nigdy się nie dopasowywała.**
  Tabela w `roleability.ts` pisze „Ukrycie/znalezienie przedmiotu", a `skills.json` ma
  „Ukrycie/Znalezienie przedmiotu". Dopasowanie po nazwie ignoruje teraz wielkość liter.

- **Migotanie `specialties.test.ts` — naprawione.** Plik padał mniej więcej co dziesiąty
  przebieg i zabierał ze sobą dwa sąsiednie testy. Nie był to błąd kodu, tylko reguła:
  naturalna 1 odejmuje 1k10 (s. 165), więc TECH 8 + Chirurgia 10 schodzi do 9–18 i przegrywa
  z PT 17. Modyfikatora, który przebije fumble, na karcie zbudować się nie da (sufity to 10
  i 10), więc cztery rzuty leczenia powtarzają się w pętli do skutku — tak, jak zrobiłby to
  Medyk przy stole.

## Przeniesione 2026-08-31 (Celowanie, broń z katalogu, prowieniencja rany)

Cztery pozycje: trzy naprawy kodu w jednym obszarze („mechanika gotowa, nieosiągalna z UI")
i jedno sprawdzenie zakończone wpisem do `decyzje-i-uproszczenia.md`.

- **Celowanie było nieosiągalne z paska akcji. ZAMKNIĘTE — wybór przeniesiony do kursora.**
  Diagnoza się potwierdziła: baner z guzikami „Głowa / Trzymany przedmiot / Noga" wisiał na
  `attackStore.targeting`, a pasek uzbraja broń **własnym** stanem (`hudStore.activeWeapon`), więc
  figura wybrana na mapie strzelała bez możliwości Celowania. Naprawa nie dokłada drugiej
  kontrolki, tylko przenosi wybór **do jedynego miejsca, przez które przechodzą wszystkie drogi
  ataku**: `loadAttackFor` po załadowaniu kubka otwiera przy kursorze okno `AimMenu` (cztery
  sylwetki: korpus, głowa, trzymany przedmiot, noga). Dzięki temu trzeciej drogi, która by
  o Celowaniu nie wiedziała, nie da się dopisać bez ominięcia ładowania kubka. Wybór nie jest
  lepki — przeładowuje kubek tym samym zamiarem z dopisanym `aimedAt`, więc nic nie jest jeszcze
  rzucone ani zapłacone. **Odklikane 31.08 obiema drogami**: kafel paska u statysty („testowy
  2x2") i „Atak" z wiersza karty (avatar9); na karcie rzutu stanęło „Celowanie (głowa) −8".

- **Broń wpisana ręcznie na karcie nie strzelała. ZAMKNIĘTE — wiersz powstaje z katalogu.**
  „+ Broń" dokładało pusty wiersz z samą nazwą, a taki nie ma `compendiumId`, więc planer nie
  dochodzi do typu broni ani do tabeli zasięgów i odmawia („Ta broń nie ma tabeli zasięgów").
  Pole nazwy wyglądało przy tym jak pole z podpowiedziami, a nim nie było. Teraz „+ Broń
  z katalogu" otwiera wyszukiwarkę kompendium, a wiersz buduje ten sam `purchasedSheetRow`,
  którym buduje go zakup i „Dodaj za darmo". **Dopasowania po nazwie świadomie nie ma** (decyzja
  MG 31.08): „Pistolet" pasowałby do kilkunastu modeli i po cichu przypiąłby złą tabelę zasięgów,
  czyli zły PT na każdym dystansie. Wiersze **już wpisane ręką** dostają czerwony chip
  „⚠ Wskaż broń z katalogu" i **wyszarzony guzik „Atak"** — karta mówi to, co dotąd mówił dopiero
  planer w chwili nieudanego strzału; wiązanie zostawia nazwę i uwagi, a bierze obrażenia,
  magazynek i szybkostrzelność. **Odklikane 31.08** na karcie „Frank": dopisanie „Zgrzyt 9”
  z wyszukiwarki i związanie wiersza „Rura z parkingu” z „Dużą bronią białą” (3k6, LA 2).

- **Rana nadana ręką MG gubiła prowieniencję. ZAMKNIĘTE — ale nie tak, jak mówiła zaległość.**
  Zapisane w zaległości „wpisz `roll` z wpisu kompendium zamiast `rolled: 0`" **byłoby błędem**:
  ten sam plik trzy funkcje dalej (gałąź Celowania w nogę) robi odwrotnie i tłumaczy dlaczego —
  „the aim named it, so the sheet must not print a 2k6 that never happened" — i **kasuje** pole.
  Rana z ręki MG, z gazu, z granatu hukowego i z bronionej strefy to ten sam przypadek. Decyzja MG
  z 31.08: zamiast zmyślonego rzutu wiersz niesie własny znacznik `assigned`, a karta pokazuje
  przy takiej ranie chip **„nadana"** zamiast „2k6 = N". Wszystkie cztery miejsca (dwie ścieżki
  wymuszonej porażki i dwie gałęzie Celowania w nogę) idą teraz przez jedną funkcję
  `namedCriticalInjuryRow` w `shared` — bo to właśnie kopia nr 1 znała zasadę, a nr 2 i 3 nie.
  **Odklikane 31.08**: „Nadaj ranę → Korpus 3: Odcięta dłoń" na karcie „Frank" pokazało chip.
  Uwaga: rany nadane **przed** tą sesją znacznika nie mają i nie pokażą nic (np. „Test łaty 15”
  na karcie avatar9) — to nie regres, tylko brak danych w starych wierszach.

- **Prowizorka pancerza pracownika zespołu. ZAMKNIĘTE — sprawdzone i zapisane jako świadome.**
  Sufit „Najcięższym pancerzem […] jest Lekka kurtka kuloodporna. Taka polityka Korporacji"
  (s. 154) **nie jest egzekwowany** i tak ma być: karta pracownika jest zwykłą kartą, więc MG
  podnosi jej OB jak każdej innej. Sprawdzone 31.08 na zatrudnionym „Firmowym ochroniarzu":
  OB 11 → 18 przyjęte bez odmowy, zdanie z podręcznika zostaje na wierszu jako uwaga. Pełny zapis
  w `decyzje-i-uproszczenia.md`.

## Przeniesione 2026-08-30 (czwarta sesja — rany krytyczne)

Pięć pozycji: trzy naprawy kodu i dwa pakiety oględzin. Wszystko w jednym obszarze — wiersz rany
krytycznej, jej pola i to, kto ją zdejmuje.

- **Ustabilizowanie i Leczenie porównywały `>`, reszta `>=`. ZAMKNIĘTE — na `>` przeszło wszystko.**
  Rozjazd był trójstronny i okazał się rozstrzygalny w podręczniku: polskie wydanie drukuje zasadę
  ogólną dwa razy i oba razy ostro („wynik będzie **większy** od PT", s. 130; „Jeśli wynik Testu jest
  **wyższy** od PT, udało ci się!", s. 131). Decyzja z 28.08, która wprowadziła `>=`, powoływała się na
  zdanie „równy lub wyższy = sukces" i na s. 132 — takiego zdania w tym wydaniu nie ma, a s. 132 to
  lista Umiejętności. Naprawione w trzech miejscach: `cpredAmmoCheckOutcome` (przez nie idą pociski
  bez obrażeń, efekty stref i wypatrywanie strefy), Efekt Charyzmy z 30d (`character-rolls.ts`,
  razem z `≥`/`<` w zdaniu karty) i `cpredRumourHeard`. Ustabilizowanie i Leczenie zostały bez
  zmian — były jedynym miejscem zgodnym z podręcznikiem. Pełny zapis w `decyzje-i-uproszczenia.md`;
  **widać to na żywym rzucie**: łatanie „13 vs PT 13" wróciło z czatu jako „Nie udało się".

- **Edytor kompendium nie umiał zapisać połowy pól rany krytycznej. ZAMKNIĘTE.** Dołożone sześć
  brakujących pól: `movePenalty` („Kara do RUCH-u"), `actionPenalty` („Kara do rzutów") i cztery
  flagi tury z 14e jako pudełka („Brak Akcji w następnej Turze", „Nie może Unikać", „Bieg zabiera
  RUCH w następnej Turze", „Bieg otwiera ranę na końcu Tury") — w `EditorForm`, `toForm`, `fromForm`
  i w formularzu. Odklikane od końca do końca: rana własna MG („Test łaty 15", −3 RUCH-u, −1 do
  rzutów, brak Uniku, DoT po biegu) zapisała się, **wróciła kompletna przy ponownej edycji**,
  a nadana z karty weszła na nią ze wszystkimi skutkami i jej −1 stanęło w rozbiciu rzutu na czacie.
  Przy okazji poprawiony układ: cztery pudełka zawijały się nierówno w dwóch wierszach, teraz stoją
  jedną kolumną (`.injury-flags`).

- **Łatanie nie znosiło efektu rany. ZAMKNIĘTE.** „Łatanie niweluje efekt rany do końca dnia"
  (s. 223) działa: wiersz rany dostał pole `patched` (kto i czym), a **jeden filtr**
  `cpredActiveInjuries` przepuszcza wszystkie odczyty skutków — kary płaskie i warunkowe, blokadę
  Uniku, haki końca tury, Test Przeżywalności, mnożnik trafień w głowę i karę do RUCH-u. Rana
  zostaje na karcie z chipem „załatana" i przekreślonym efektem; ⌫ przy chipie kończy łatę
  („minął dzień"). Rzut jedzie tą samą drogą co Leczenie (`treatMode`), czyta **własne zdanie**
  z tabeli, a `cpredCarePermanent` rozstrzyga trzy rany, przy których łatanie leczy na stałe.
  Doszła przy tym reguła, której 30b nie miało: „można łatać samego siebie, nie można leczyć
  samego siebie" (s. 223) — pacjent wypada z listy leczących, a serwer odmawia `SELF_TREATMENT`.
  Odklikane: łata na „Złamanej nodze" i „Strzaskanych palcach", zniknięcie i powrót kary warunkowej
  w oknie rzutu, chip, ⌫ i odmowa drugiej łaty (`INJURY_ALREADY_PATCHED`).

- **Celowanie (s. 170) nieoglądane w przeglądarce. ZAMKNIĘTE.** Wszystkie cztery punkty
  odklikane na „Strzelnicy": guziki „Głowa / Trzymany przedmiot / Noga" stoją na banerze przy
  strzale pojedynczym i **znikają przy serii**; klikają się mimo `pointer-events: none` na banerze;
  wybór trzyma się do strzału i wchodzi do rozbicia jako „Celowanie (noga) −8"; karta obrażeń po
  trafieniu w nogę mówi „Celowanie (noga): Złamana noga" **bez „2k6 = …"**. Nie sprawdzony został
  jeden przypadek poboczny — Celowanie w **statystę** (ma dać zdanie zamiast rany); trzy strzały
  poszły w wieżyczkę i wszystkie były pudłem. Przy okazji wyszło, że baner z guzikami pojawia się
  **tylko** przy uzbrojeniu z karty postaci albo z menu żetonu — nowa pozycja w zaległościach.

- **Zmiany z 29.08 nieoglądane w przeglądarce. ZAMKNIĘTE (4 z 5 punktów).** (1) **Cięcie ostrzem**:
  karta obrażeń powiedziała „rzut 11 **− OB 7 (połowa pancerza)**", a wiersz pancerza spadł
  **13 → 12**, czyli o pełną ablację, nie o połowę. (2) **Chip kary warunkowej** stoi przy ranie
  („−4 · wszystkich Akcji wykonywanych tą ręką"), a **guzik** w oknie rzutu wpisuje −4 do
  modyfikatora i drugim kliknięciem cofa. (3) **Przeładowanie statysty**: pudełko „Przeładuj:
  Karabin szturmowy 25/25" stoi na pasku figury bez karty i gaśnie przy pełnym magazynku — koszt
  Akcji w trwającej walce **nie był** sprawdzony. (4) **Rana krytyczna statysty**: dwie szóstki na
  4k6 przeciw wieżyczce dały „Rana krytyczna (2k6 = 3): **Odcięta dłoń**" z pełnym opisem i
  „+ 5 za ranę krytyczną" w rachunku obrażeń; rana siedzi w `combatProfile.criticalInjuries`.
  (5) **Pola rany w edytorze kompendium** — patrz pozycja wyżej.

## Przeniesione 2026-08-28 (odsłuch dźwięków mapy)

Czwarta sesja tego dnia, jedna pozycja.

- **Etap 27i — zostały same dźwięki. ZAMKNIĘTE.** MG przesłuchał wszystkie szesnaście próbek
  przyciskami odsłuchu w „⚙ Ustawienia" — czyli dokładnie tak, jak ta pozycja od trzech tygodni
  zakładała, i to jedyny sposób, w jaki mogła zostać zamknięta. Dziesięć próbek przeszło bez
  uwag; sześć poszło do poprawki:
  (1) **Karabin strzelał dwa razy** — nie dobór próbki, tylko wada pliku: w `sks.wav` padają
  dwa strzały, drugi w 0,315 s. Przycięte, nie podmienione — reszta rodziny huków jest z tej
  samej sesji strzelnicy i sprawdzono obwiednią, że każdy ma po jednym strzale.
  (2) **Trafienie**, (3) **Rykoszet**, (4) **Gaz** i (5) **Przeładowanie** — nowe źródła.
  (6) **Wyładowanie** zostało w swojej paczce, ale na pliku `continuousspark` zamiast `spark`:
  MG chciał kilku iskier zamiast jednej.
  Przy okazji **przeładowanie rozdzieliło się na dwie próbki** (`reload-pistol` dwutaktowy,
  `reload-rifle` czterotaktowy, wybierane po ikonie broni przez `cpredReloadSound`), a **rykoszet
  po raz pierwszy w ogóle się odzywa** — do tej sesji był martwym wpisem, słyszalnym wyłącznie
  z przycisku odsłuchu. Licencje i opis obróbki: `packages/client/public/sfx/ATTRIBUTION.md`.

## Przeniesione 2026-08-28 (pakiet A+B+D+E — ruch i mgła, screamsheet, brakujące drzwi w UI)

Trzecia sesja tego dnia. Pięć pozycji zamkniętych w całości, dwie połówki i trzy pozycje zdjęte
decyzją MG. Oględziny szły na dwóch sesjach naraz: MG na `[::1]:5173`, gracz **avatar9**
na `localhost:5173`.

- **Etap 16e — dwie ostatnie ścieżki z dziesięciu. ZAMKNIĘTE.** Scena **„Korytarz 16e"**
  zbudowana od nowa (widoczność Dynamiczna, mur w kształcie litery L, pamięć eksploracji)
  i **zostawiona na stałe** — decyzja MG z 28.08, bo dynamicznej widoczności brakowało w całym
  poligonie i płaciliśmy za jej odtwarzanie drugi raz.
  (1) **Odsłanianie mgły w trakcie marszu**: żeton avatar9 przeszedł ~16 m wzdłuż muru, a cień
  rzucany przez ścianę miał w trzech kolejnych chwilach marszu **trzy różne kształty** (prawy
  skraj cofał się kolejno z x≈985 przez x≈838 do x≈790) — mgła przelicza się na bieżąco, nie
  jednym skokiem po dojściu.
  (2) **Przerwanie marszu przez NPC wychodzącego zza rogu**: gracz ruszył w długi marsz, a MG
  w tym samym czasie przeciągnął figurę „Rudy Kwiatkowski" zza muru w jego pole widzenia.
  Na czacie stanęło **„Ktoś pojawił się w polu widzenia — marsz przerwany."**, figura stanęła
  w połowie zaplanowanej trasy (zielona linia biegła dalej do porzuconego celu), a NPC był na
  ekranie gracza widoczny dopiero od chwili, w której wyszedł zza rogu.

- **Regresja hit-testu z 18a — sprawdzona i martwa.** Ta sama sesja: gracz na scenie
  z **dynamiczną widocznością** normalnie klikał swój żeton (pasek wypełnił się kartą avatar9),
  zaznaczał go i wysyłał w marsz. Naprawa z 16e trzyma; pozycja „warto powtórzyć zaległości
  z tego okresu" traci powód.

- **Etap 24c — zdjęcie prasowe.** Do screamsheetu „Kto zostawił krążek na Poligonie?" wgrana
  grafika 256×256; podgląd rysuje ją jako odbitkę gazetową — `.screamsheet-photo` ma policzony
  `filter: grayscale(0.75) contrast(1.15)`. Handout został na Poligonie jako dowód (opis
  w `poligon.md`).

- **Etap 24c — edycja zapisanego screamsheetu przez ✎.** Po zapisaniu i ponownym otwarciu przez
  ✎ formularz wrócił **jako screamsheet**: pola „Brukowiec" (KURIER POLIGONU), „Data w stopce",
  „Lead" i przycisk generatora były na miejscu, wypełnione zapisanymi wartościami, razem
  z grafiką. Rodzaj przyszedł z handoutu (`handout?.kind ?? …`), nie z przycisku, którym się go
  tworzyło. Przy okazji potwierdzona **degradacja generatora bez modelu**: „Generator jest
  niedostępny — AI Gateway nie odpowiada. Szablon wypełnisz ręcznie."

- **Katalog `ai-gateway/src/vtt_gateway/tts/` — pozycja była martwa od rana.** Skasowany
  w drugiej sesji 28.08 (patrz sekcja niżej), ale wiersz został na liście otwartych i zawyżał
  ją o jeden: `grep -c` liczył 18 pozycji, otwartych było 17. Zdjęty.

- **Zdjęte decyzją MG (28.08), bez roboty.** (1) **Etap 09 — zakładka „AI" u MG
  niezweryfikowana wizualnie**: późniejsze etapy oglądały u MG panele AI wielokrotnie, ostatnio
  w pakiecie B tego samego dnia (wiersz stanu indeksu w czterech panelach) — zaległość martwa.
  (2) **Ślad ścieżki przy przeciąganiu żetonu**: efekt czysto wizualny, nikt go nie zgłosił jako
  problem od 22.08, a łamana z licznikiem metrów nadal jest w kodzie (`drawMoveOverlay`
  w `MapRenderer`) i jest czymś innym niż ślady butów z 27j. Do kosza, nie do roboty.

## Przeniesione 2026-08-28 (pakiet A+B — ekonomia, chrom, kreator, kosmetyka UI)

Druga sesja tego dnia. Cztery pozycje w całości; wszystko na kampanii „Poligon bojowy",
guinea pigi: **avatar9** (zakupy i chrom) i **Tony** (sprzęt). Kopia wszystkich kart sprzed
sesji leży w `data/private/backups/characters-2026-08-28.json` — jednym `UPDATE` wraca stan
sprzed zakupów.

- **Etap 23b — zakup pancerza i sprzętu.** Kupiona **„Ciężka kurtka kuloodporna"** (500 ed,
  Kosztowne) dla avatar9: saldo **1550 → 1050**, karta na czacie („Zakup — … · −500 ed ·
  saldo 1050 ed"), a wiersz pancerza na karcie ma komplet — **OB 13 z 13**, **KARA −2**,
  lokacja **Korpus** (wpis chroni Głowę i Korpus, więc `purchasedSheetRow` sadza go na
  korpusie) i `compendiumId`. Sprzęt sprawdzony osobno: **„Apteczka polowa"** (50 ed) dla
  Tony'ego, który miał **dokładnie 50 ed** — przeszło, saldo zeszło do zera, wiersz
  „Apteczka polowa · ILOŚĆ 1" stanął w tabeli WYPOSAŻENIE. Drugie kliknięcie tego samego
  przycisku wróciło z **„Za mało eurodolców."** w panelu.

- **Etap 23b — wpis bez ceny liczbowej.** Jedyny taki wpis w kompendium kampanii to
  **„Faisal's Onlychance"** (`cost: null`, bez pasma): karta pokazuje **CENA —**, przycisk
  **„Kup" jest wyszarzony** z tytułem „Ten wpis nie ma ceny — uzupełnij ją w kompendium.",
  a MG nadal ma „Dodaj za darmo". Drugiej połowy tej pozycji (**cena z pasma**, czyli
  `cost: null` + `costCategory`) **nie da się dziś odkliknąć** — w całych danych kampanii nie
  ma ani jednego takiego wpisu; szczegóły przeniesione do `decyzje-i-uproszczenia.md`.

- **Etap 23b — „Znaleziony — montaż N ed".** Cyberręka ma montaż **szpitalny (1000 ed)**, więc
  przycisk pełny mówi „Zainstaluj — 1500 ed", a znaleziony „Znaleziony — montaż 1000 ed".
  Kliknięty **dwa razy** (dwie ręce): saldo schodziło po 1000 ed, nie po 1500, a rzut na Utratę
  Człowieczeństwa poszedł na czat (−8 i −7). Pełnopłatna ścieżka odklikana przy okazji na
  dodatkach: „Pazury" (200 ed) i „Chwytna Dłoń" (600 ed).

- **Etap 27c — rozbicie gniazd per pudełko sylwetki.** Po wszczepieniu **dwóch cyberrąk**
  sylwetka najpierw powiedziała czerwonym paskiem **„Bez gniazda: Cyberręka, Cyberręka. Wskaż je
  w kolumnie »Gniazdo«…"** (rozbicie liczyło wtedy „bez przypisanego miejsca: 2"), a po wskazaniu
  gniazd w tabeli wiersz rodziny rozpisał się dokładnie tak, jak obiecywała poprawka z 22.08:

  ```
  Cyberkończyny: 2 / 8
    Prawa cyberręka: 2 / 4
    Lewa cyberręka: 0 / 4
    Prawa cybernoga: 0 / 0
    Lewa cybernoga: 0 / 0
  ```

  Dwójka w prawej ręce to „Pazury" (1 gniazdo) i „Chwytna Dłoń" (1 gniazdo); w pudełkach
  sylwetki stoją nazwy wszczepów, puste pudełka nadal piszą „PUSTE". Przy okazji widać było
  księgę Człowieczeństwa z 23a: **50/50 → 28/44**, EMP w grze **5 → 2** i chip „EMP 2 · Na
  granicy" przy postaci na liście.

- **Etap 25a — Rangi Postaci inne niż „początkująca".** Selektor w kroku 2 („Kompletny Pakiet")
  ma pięć pozycji: **Podrzędna postać tła 50**, **Postać początkująca 62**, **Ważna postać tła
  70**, **Podrzędny bohater 75**, **Znaczący bohater 80**. Wybrany „Znaczący bohater" przestawił
  licznik na **„Punkty Cech: 0 z 80"**, a rozdanie po 8 na wszystkie dziesięć Cech dało
  **„80 z 80"** i przeliczone PW 50 / Poważnie ranny 25 / Przeżywalność 8 / Człowieczeństwo 80.
  Zejście rangą na „Podrzędną postać tła" przy tych samych Cechach zapaliło **czerwone
  „Punkty Cech: 80 z 50"** i podniosło licznik braków (14 → 15), czyli ranga naprawdę steruje
  walidacją, nie tylko podpisem. Ranga **nie wchodzi na kartę** — `statRankId` żyje w szkicu
  i gaśnie razem z nim, więc to cała jej rola.

- **Trzy drobiazgi UI z sesji 27.08 — wszystkie naprawione i obejrzane.** (1) **Wiersz stanu
  indeksu** (`.ai-status-main`, wspólny dla czterech paneli AI) nie zawijał się, więc trzy
  elementy plus przycisk ściskały się do jednego słowa w linijce; teraz zawija **całymi
  elementami** (`flex-wrap` + `flex-basis: 11rem`) i „3 wpisy czekają na indeks" stoi w jednej
  linii. (2) **Górny pasek nachodził sam na siebie przy ~900 px** — nie z braku miejsca, tylko
  dlatego, że tytuł i prawa grupa miały `flex: none`, a `.combat-bar` z `flex-basis: 0` kurczyła
  się do zera i wypuszczała „Włącz tryb turowy" na sąsiadów. Teraz kolejka nie schodzi poniżej
  swojej treści (`min-width: min-content`), nazwa kampanii i tytuł oddają miejsce wielokropkiem,
  a poniżej 1000 px tytuł znika. (3) **Czerwone „Brak połączenia z AI Gateway — streszczanie
  wymaga modelu." wisiało po powrocie gatewaya** — błąd dziennika żyje u klienta i nic go nie
  odświeżało. Teraz `journal:error` niesie **kod**, a `ai:status` z `available: true` woła
  `clearAiError()`, który zdejmuje wyłącznie `AI_UNAVAILABLE`. Odklikane bez modelu: atrapa
  `/health` na :8100 (opis w `pulapki-dev.md`) — zdanie zniknęło samo, bez żadnej akcji MG.

## Przeniesione 2026-08-28 (pakiet A — strefy i efekty walki)

Sześć ścieżek w jednej sesji, wszystkie na **„Strzelnicy"** i wszystkie na pięciu strefach
postawionych narzędziem ⚠ (opis i współrzędne w `poligon.md` — strefy **zostają** na scenie).
Guinea pig: **Tony**, właściciel wieżyczki: **Rudy Kwiatkowski**; stan obu przywrócony po sesji.

- **Etap 27i — wyładowanie strefy.** Żeton wchodzi na ⚠ „Podłogę elektryczną" i przez cały
  prostokąt strefy przelatuje **niebieska błyskawica**, a nad żetonem wypływa czerwona liczba
  obrażeń. Sprawdzone dwa razy: raz z wejścia (`Przebicie: 14 obr. · rzut 14 · bez pancerza ·
PW 35 → 21 · system: Podłoga elektryczna · wejście na obszar`, „Bez ran → Lekko ranny"),
  raz przyciskiem **„Odpal system"** z karty strefy (`Tura systemu`, 6k6 = 19). Obie karty mają
  „Cofnij" i obie cofnięto. Efekt złapany zrzutem przy spowolnionym `rAF` — patrz `pulapki-dev.md`.

- **Etap 27i — chmura gazu.** Tony dostał (na czas oględzin) Granatnik **Tsunami Arms Type-18**
  i **Amunicję z gazem łzawiącym**; strzał w pole rysuje **zieloną chmurę** wielkości pola
  wybuchu (10×10 m), a mechanika 16h jedzie za nią: `Tony — 3 m · Odporność na
tortury/narkotyki 7+5 = 12 vs PT 13 · Uraz oka · na minutę`. **Ostrzeżenie o fałszywym
  alarmie:** przy mocno spowolnionym `rAF` chmura rozlewa się na całe płótno — to artefakt
  pomiaru, nie błąd rozmiaru (opis w `pulapki-dev.md`).

- **Etap 26f — Ślizgawka i wymuszony Test.** Ruch na obszarze wymusza Test Atletyki:
  `Ślizgawka — Ruch na bronionym obszarze — Tony — Atletyka 5+10 = 15 vs PT 15 — nie oparł się ·
Tony: Powalony`, naklejka „Powalony" ląduje na żetonie. **Uwaga do rachunku:** remis
  (15 vs PT 15) liczy się jako **porażkę** — to świadoma reguła z 16g (`resisted: total > dv`,
  test „ties going to the round"), a nie pomyłka w tej sesji.

- **Etap 26f — kara do RUCH-u (Maź) widziana na ekranie.** Wejście na ⚠ „Maź" daje
  `Tony: RUCH −10 · Spowolniony`, na żetonie staje **druga naklejka** (ikona `slowed.svg` obok
  „Powalonego"), a w panelu postaci wiersz **DYSTANS** pokazuje `0 m / 2 m` z podpowiedzią
  **„Dystans: Spowolniony −10 (RUCH minimum 1)"** — czyli dokładnie ta liczba, która dotąd
  istniała wyłącznie w testach. Zejście z obszaru zdejmuje status samo.

- **Etap 26f — strzał stanowiska.** ⚠ „Automatyczna wieżyczka" związana z żetonem wieżyczki
  (pole „Stanowisko" na karcie strefy) strzeliła sama, gdy Rudy wszedł na obszar:
  `Karabin szturmowy → Rudy Kwiatkowski · 1d10+14 = 22 · Trafienie · 16 m (13–25 m) · PT 15 ·
magazynek 23/25`, modyfikator opisany jako **„Broń długa +14"**, czyli podstawiona Wartość
  bojowa z 26e. Magazynek przywrócony do 25/25.

- **Etap 26f — winda z gazem w Kolejce Inicjatywy.** Wejście na ⚠ „Windę z gazem usypiającym"
  wstawia do kolejki **wiersz bez figury**: `Winda z gazem usypiającym — Pułapka wchodzi do
Kolejki Inicjatywy — pierwsze miejsce, inicjatywa 1 — odpal ją w jej Turze`. W górnym pasku
  stoi jako pierwszy chip „W", a w bazie jako `Combatant` z `tokenId = NULL`, `zoneId = 6`
  i `order = -1`. W **rundzie 2** kolejka faktycznie zatrzymała się na nim.

- **Etap 25c — pozycja była już pusta.** Obie ścieżki („wgranie portretu", „druga sztuka
  przedmiotu") zamknięto 23.08 i 22.08; wpis został w `zaleglosci.md` przez przeoczenie
  i zdjęto go przy triażu 28.08.

## Przeniesione 2026-08-27 (pakiet D+A — dziennik, wiedza, degradacja i okna karty)

Trzynaście ścieżek w jednej sesji: osiem z pakietu D (dziennik, baza wiedzy, degradacja przy
zgaszonym gatewayu) i cztery z pakietu A (okna karty postaci), plus tłumaczenie 70 opisów broni
zrobione ręcznie zamiast modelem. **Sesja z kodem** — po drodze wyszły trzy błędy i wszystkie
naprawiono; opisy przy pozycjach, których dotyczą.

- **Etap 19a — degradacja panelu zasad.** Panel z zgaszonym gatewayem pokazuje chip
  **„brak indeksu"**, czerwone **„brak połączenia z AI Gateway (fetch failed)"** i pole pytania
  z podpowiedzią **„Model offline — uruchom AI Gateway"** — a nie pustą kartę. Zostają w
  `zaleglosci.md` dwie ścieżki wymagające żywego modelu (powtórka bez rozumowania, PT strzału).

- **Etap 19b — degradacja, chip „⟳ nieaktualny" i „Zaindeksuj wszystko".** Odklikana cała pętla:
  przy zgaszonym gatewayu zapis wpisu zostawia chip i licznik (**„1 wpis czeka na indeks"**,
  poprawna liczba pojedyncza), a po powrocie gatewaya **„Zaindeksuj wszystko"** chip zdejmuje.
  **Za pierwszym razem nie zdejmował** — patrz błąd niżej.
  **BŁĄD #1 (naprawiony): reindeks odsyłał sam status, nie wpisy.** `knowledge:reindex`
  i `journal:reindex` zwracały wyłącznie `KnowledgeIndexStatus`/`JournalIndexStatus`, więc
  licznik „czeka na indeks" znikał, a chip „⟳ nieaktualny" zostawał **na każdym wierszu aż do
  przeładowania strony** — MG widział zielony nagłówek nad czerwonymi wierszami. Klient od 19b
  umie broadcast `knowledge:upsert`/`journal:upsert`, więc naprawa to rozesłanie odświeżonych
  wpisów do pokoju MG; status liczony **raz**, nie per wpis. Wpisy czytane z bazy **po**
  `markIndexed`, bo doklejanie `stale: false` do kopii sprzed zapisu dawało `indexedAt: null`
  (złapał to test, nie oględziny). Dwa testy serwera.

- **Etap 19b — kosz przy wpisie bazy wiedzy.** Dwustopniowy („Usunąć?" → „Tak, usuń" / „Anuluj"),
  a po skasowaniu indeks zszedł z **„3 wpisy · 3 fragmenty"** na **„2 wpisy · 2 fragmenty"** —
  czyli wpis wyszedł też z pamięci botów. Zostaje pośredni przypadek filtra tagów u bota.

- **Etap 19c — kosz przy wpisie dziennika i „+ Wpis ręcznie".** Formularz ręcznego wpisu
  wypełniony i zapisany (tytuł, data sesji, widoczność, treść); kosz dwustopniowy tak samo jak
  w bazie wiedzy, indeks zszedł z „3 sesje · 3 fragmenty" na „2 sesje · 2 fragmenty".

- **Etap 19c — „Zakończ sesję" przy leżącym gatewayu.** Wraca po polsku:
  **„Brak połączenia z AI Gateway — streszczanie wymaga modelu."**, nie surowym kodem.

- **Etap 24b — trzy ścieżki nieodklikane.** (1) **Oś czasu przez granicę miesiąca i roku** —
  przy wpisach z 2026-09-02, 2026-08-08 i 2025-12-20 stanęły trzy nagłówki grup,
  **WRZESIEŃ 2026 / SIERPIEŃ 2026 / GRUDZIEŃ 2025**, od najnowszego. (2) **Powtórne odsłonięcie**
  zostawia **drugą** linię na czacie (21:16 i 21:17) — **z poprawką do treści pozycji: przycisk
  jest przełącznikiem** (`sharedWithPlayers: !entry.sharedWithPlayers`), więc „powtórne
  odsłonięcie" to **trzy** kliknięcia, a schowanie linii nie zostawia. (3) **Limit 12
  przypiętych materiałów** — sprawdzony na 13 handoutach.
  **BŁĄD #2 (naprawiony): limit milczał.** Po przypięciu dwunastego trzynasty chip przestawał
  reagować **bez słowa** — bez wyszarzenia, bez tooltipa, bez komunikatu (`togglePinned`
  zwracał `previous`). MG widział martwy przycisk. Teraz chip ponad limit jest `disabled`
  (jest już na to CSS), ma tytuł „Przypięto już 12 materiałów — odepnij któryś, żeby dodać ten",
  a pod chipami staje zdanie „Przypięto 12 z 12 — więcej materiałów wpis nie przyjmie.".

- **Etap 27b — wiersz rany krytycznej.** Panel „Krytyczne Urazy" stoi w kolumnie tożsamości
  strony pierwszej — dokładnie tam, gdzie drukuje go oficjalna karta (to jest „wydruk"
  z kryterium etapu; **aplikacja nie ma funkcji drukowania ani `@media print`**, więc innego
  wydruku nie ma czego oglądać). W motywie dziennym wiersz czyta się bez zarzutu: nazwa czarna,
  „+1 do Testu Przeżywalności" czerwone, pełny efekt szary, ✕ widoczne.

- **Etap 27c — dwie ścieżki skrajne.** (1) **Postać prosto z kreatora** — „Rudy Kwiatkowski"
  (Fixer) przeszedł wszystkie siedem kroków i strona druga pokazała **komplet 17 odpowiedzi**:
  12 ogólnych (kultura, język, osobowość, ubiór, fryzura, znak szczególny, najważniejsza osoba,
  co cenisz, stosunek do ludzi, najważniejszy przedmiot, tło rodzinne, kryzys, środowisko, cel)
  i 5 z „Ścieżki Życia Roli" Fixera. (2) **Wąskie okno** — uchwyt zwęził kartę do **521 px**
  (poniżej progu `@container 560px`): rubryki złożyły się do jednej kolumny, cechy stanęły jedna
  pod drugą, nic nie wyszło poza okno.
  **BŁĄD #3 (naprawiony, najpoważniejszy): kreator gubił specjalizacje umiejętności.**
  `applyCreationPatch` zapisywał `skillSpecialties` poprawnie (widać było w `CharacterDraft`
  w bazie), ale `parseCreationDraft` przepisuje pola ze składowanego szkicu **po nazwie**
  i `skillSpecialties` **nie było na tej liście** — więc odczyt zawsze zwracał `{}`. Skutkiem
  pola „w czym?" **nie dało się wypełnić**: znak wpadał, patch szedł na serwer, ack wracał pusty.
  Wiedza lokalna jest podstawowa i nie blokuje, ale **postaci z poziomem w Nauce, Sztukach walki
  albo Grze na instrumencie nie dawało się skończyć w kreatorze** — kryterium etapu 25a.
  Naprawa: `readSkillSpecialties` wyciągnięte z gałęzi patcha, używane przez zapis i odczyt.
  Test w `creation.test.ts`. To wyjaśnia też notatkę z 27.08 o „normalizacji zapisu"
  (`skillSpecialties: {}` na karcie „Test 27x") — to nie była normalizacja, tylko ten błąd.

- **Etap 27f — okno większe od przeglądarki.** Okno zapisane jako **4000 × 3000 na pozycji
  (9000, 6000)** wraca jako **970 × 361 w punkcie (16, 16)**: `clampPlacement` przycina rozmiar
  do `innerWidth/innerHeight − 16`, więc gwarancja jest **mocniejsza niż „róg do złapania"** —
  okno wraca całe, z belką i uchwytem w zasięgu. Gałąź „zmierzona treść szersza niż viewport"
  jest dla karty **nieosiągalna**, bo `.sheet-window` ma `min(1180px, 100vw − 32px)`.

- **70 broni markowych po angielsku — przetłumaczone ręcznie, bez GPU.** Zamiast przebiegu
  przez lokalny model 35 brakujących opisów przetłumaczono w sesji i wpisano do
  `translations-override.json` (to miejsce z założenia bije model i pamięć podręczną).
  Terminologia zgodna z pozostałymi 35 ręcznymi wpisami: „złącze smartguna", „wydłużony
  magazynek", „magazynek bębnowy", „dodatki magazynkowe", „4. Wojny Korporacji". `--check`
  mówi teraz „Nic do tłumaczenia"; 70 wpisów `weapons.json` ma polski `description` i angielski
  `descriptionOriginal`. Przy okazji `translate-descriptions.py` przestał wymagać llama-servera,
  gdy wszystko pokrywają ręczne tłumaczenia i pamięć podręczna.

## Przeniesione 2026-08-27 (pakiet Sieci A+B — dług oględzin 26a–26e)

Dwanaście ścieżek odklikanych w jednej sesji runu na „Strzelnicy": pięć sprzed walki i siedem
w rozpoczętej walce (RUNDA 1–4). Cztery pozycje zamknięte w całości (26a, 26b, 26c, 26e),
piąta (26d) skurczona do dwóch odmów nieosiągalnych z UI. Treść pozycji zostawiona bez zmian;
pod każdą, wcięte, to, co ją zamknęło.

- **Etap 26b — dwie ścieżki nieodklikane; „Sieć 1/4" domknięte 15.08 przy 26c.** (1) **Ściana
  między netrunnerem a gniazdem** (`NET_WALL_BLOCKS`) — Poligon nie ma ścian na scenie
  „Strzelnica"; geometria to `hasLineOfFire` z 16b, ta sama, którą 16b odklikało. (2) **Odmowy
  `NET_NO_INTERFACE` i `NET_NO_DECK` w przeglądarce** — pokryte testami serwera, u MG nieoglądane
  (przycisk „Podłącz się" po prostu wraca z odmową).

  **Odklikane 27.08.** Zdanie „Poligon nie ma ścian" było **nieaktualne** — od 23.08 na
  Strzelnicy leży ściana w kształcie L (3 segmenty, x = 1700, y = 1900–2900). Postawione zostało
  gniazdo **„Gniazdo za ścianą"** (id 10, world 1600 × 2400, odsłonięte, podpięte do „siec klub")
  po zachodniej stronie muru, a żeton **„Kolec"** po wschodniej — 5,1 m, czyli w zasięgu 6 m.
  Karta gniazda u gracza (avatar9) odpowiedziała: **„Między tobą a punktem dostępu stoi
  ściana."** — czyli `netAccessVerdict` sprawdza mur, choć klient gracza ścian nie widzi.
  **`NET_NO_INTERFACE`**: ten sam formularz z wybraną figurą **avatar9** (Solo, 3,2 m) →
  **„Ta postać nie ma zdolności Interfejs — bez niej nie da się sieciować."** — kolejność
  sprawdzeń w `netRunStartEvent` stawia kartę **przed** geometrią, więc ściana w tym wariancie
  nie ma znaczenia. **`NET_NO_DECK`**: z karty „Test 27x" zdjęto cyberdek przyciskiem ✕
  („Odłącz cyberdek od tej postaci", zakładka „Ekwipunek”) → **„Ta postać nie ma cyberdeku.
  Bez deku nie ma czym się podłączyć."**; dek przywrócono w komplecie ze zrzutu (6 Programów:
  Gumka, Pancerz, Miecz, Młot na wroga, Superklej, Szabloząb).

- **Etap 26a — jedna ścieżka nieodklikana.** Zostaje (3) **pasek „Uwagi" pod szybem**
  (`netArchitectureAdvice`) — hasło bez PT i piętro LOD-u bez wpisu; generator zawsze wypełnia
  oba, więc do tego stanu trzeba dojść ręczną edycją.

  **Odklikane 27.08.** W edytorze „siec klub" dołożono piętro 5 rodzaju **Hasło** z pustym PT
  i piętro 6 rodzaju **Czarny LOD** bez wpisu. Pasek „Uwagi" pod „+ Odgałęzienie" wypisał
  w bursztynie trzy wiersze naraz: „Trzon, piętro 5: **Hasło bez PT**.", „Trzon, piętro 6:
  **Czarny LOD bez wpisu**." i wiersz budżetu Demonów (niżej). Edytor **zamknięto bez zapisu** —
  architektura wróciła do czterech pięter.

- **Etap 26e — trzy ścieżki nieodklikane; reszta sprawdzona 16.08.**
  (1) **„Ten Demon miał już swoją Turę w tej Rundzie"** — na Poligonie tryb turowy jest wyłączony,
  więc rund nie ma i odmowa nie ma jak paść; pokryta testem serwera. (2) **Wstawka Demona do
  Kolejki Inicjatywy** — z tego samego powodu: bez rozpoczętej walki nie ma do czego wstawiać
  (test serwera sprawdza inicjatywę „o jeden punkt wyżej" i wiersz bez figury). (3) **Uwaga
  „jeden Demon na sześć pięter"** — Architektura Poligonu ma cztery piętra i jednego Demona.

  **Odklikane 27.08** (walka rozpoczęta, RUNDA 2). (2) Przycisk MG **„Demon wykrywa intruza"**
  zmienił chip Diablika z „czuwa" na **„ściga"** i **wstawił do kolejki wiersz „D Diablik 1"** —
  przed Tonym, z inicjatywą **1**, gdy pozostali mają „—" (kolejka zakładana bez rzutu), czyli
  „o jeden punkt wyżej" zgadza się. (3) Do „Serca sieci" dołożono **Chochlika** obok Diablika:
  pasek „Uwagi" napisał **„Demonów jest 2, a Architektura ma 6 pięter — podręcznik radzi jednego
  Demona na 6 pięter (s. 218)."** (1) Po pierwszym kliknięciu **„Tura Demona"** (rzut poszedł,
  kość spadła) drugie kliknięcie w tej samej Rundzie wróciło z **„Ten Demon miał już swoją Turę
  w tej Rundzie."**

- **Etap 26c — cztery ścieżki nieodklikane; reszta sprawdzona 15.08.**
  (1) **Superklej i „Zdejmij" u MG** — hak `glue` ma test w `shared`, a w przeglądarce do niego
  nie doszło: trzeba wrogiego LOD-a z tym efektem (Kraken) albo Superkleju w cudzym
  deku. (2) **Paf** — sprawdzony testem serwera, w oknie klikany był tylko Miecz. (3) **LOD
  przeciwprogramowy** (bije w losowy zrezowany Program zamiast w mózg) — cały przypadek pokryty
  testami, nieoglądany. (4) **Zderezowanie LOD-a przez gracza** i wypadnięcie go z kolejki —
  w oględzinach LOD schodził do REZ 10, nie do zera.

  **Odklikane 27.08 — cała czwórka.** (2) **Paf** na Piekielnym ogarze: „Paf trafia: 1k6 = 5 —
  Piekielny ogar REZ 15." (REZ 20 → 15); przycisk pojawia się dopiero, gdy LOD stanie w szybie —
  wcześniej okno pisze „Ślizg i Paf czekają na Czarnego LOD-a". (3) **LOD przeciwprogramowy**:
  na piętro 2 dołożono **Zabójcę** (`target: antiProgram`), gracz zrezował **Pancerz**, a MG
  kliknął „LOD wykrywa intruza" → **„Zabójca wyprowadza darmowy atak: Pancerz: 4k6 = 17 —
  zniszczony."** Program dostał chip „zużyty na to wejście", mózg netrunnera nie oberwał wcale.
  (4) **Zderezowanie**: Miecz (3k6 Czarnym LOD-om) sprowadził Zabójcę 20 → 16 → 8 → **0/20**,
  chip zmienił się na **„zderezowany"**, a **wiersz „Z Zabójca 2" zniknął z Kolejki Inicjatywy**
  (został sam „D Diablik 1"). Uwaga na różnicę: **Szabloząb „niszczy zamiast derezować"** —
  Piekielny ogar zszedł nim do 0/20 z chipem **„zniszczony"**, nie „zderezowany".
  (1) **Klej**: Superklej jest **przeciwbiałkowy** i w oknie **nie pojawia się** ani przy Czarnym
  LOD-zie, ani przy Demonie — Demon liczy się jak Program, więc listę ataków na niego zapełniają
  same agresory przeciwprogramowe. Hak `glue` obejrzano więc drugą dozwoloną drogą: na piętro 1
  wstawiono **Krakena** (`hooks: ["glue"]`), MG zagrał „Turę LOD-a" i padło **„Kraken trafia:
  3k6 = 8 bezpośrednio w mózg. Kraken przykleił netrunnera na 1 — ani niżej, ani bezpiecznego
  odłączenia."** Nad szybem stanął pas **„Kraken: ani niżej, ani bezpiecznego odłączenia — do
  rundy 5. Awaryjne odłączenie wciąż działa."** z przyciskiem **„Zdejmij"** widocznym **tylko
  u MG** — kliknięcie zdjęło pas.

- **Etap 26d — ścieżka „drzwi z 18d" (2).** Na „Strzelnicy" nie ma ani jednych drzwi; ścieżka
  jest kopią `opening:toggle` i ma test serwera, w oknie Sieci klikane były kamera i wieżyczka.

  **Odklikane 27.08.** Na scenie postawiono segment **drzwi #59** (world 2400 × 1900–2200)
  i podpięto go do „Węzła ochrony" jako trzecie urządzenie **„Brama serwerowni"** (rodzaj
  „Drzwi lub winda", selektor „— wskaż drzwi na scenie —" → „Drzwi #59"). Gracz przejął węzeł
  **Kontrolą** („Węzeł przejęty — PT odebrania go tobie: 13"), po czym **„Otwórz"** wróciło
  z **„Brama serwerowni — otwarte."**, a w bazie `Wall#59.open` przeskoczyło na `true` — czyli
  okno Sieci naprawdę rusza drzwiami z 18d, nie własną kopią stanu.
  Pozostałe dwie podpozycje 26d **zostają otwarte** (odmowy nieosiągalne z UI) — patrz
  `zaleglosci.md`.

## Przeniesione 2026-08-27 (pakiet A+B+X1 — konto testowe, kosz biblioteki, tabela ran)

Jedna zrobiona funkcja, jeden bezpiecznik i cztery ścieżki odklikane z konta gracza. Treść
pozycji zostawiona bez zmian; pod każdą, wcięte, to, co naprawdę ją zamknęło.

- **Etap 27l — strona gracza nieodklikana (drugi raz z tego samego powodu).** Gracz widzi
  dokładnie dwie karty obiektu: **gniazdo** („podłączyć się?") i **własny rysunek**. Żadnej nie
  kliknięto, bo sesja na `[::1]:5173` jest zalogowana jako MG, a dołączenie nowym imieniem
  zakłada konto-śmiecia (ten sam powód, co przy 27k niżej). Pokryte testami serwera:
  `drawing:update` odmawia cudzego rysunku (`FORBIDDEN`), a warstwy MG graczowi nie odda
  (`gmOnly` zostaje `false`).

  **Odklikane 27.08 na koncie `Tester`** (seed opisany w `poligon.md`). Gracz dostał **kartę
  własnego rysunku** — nagłówek „Prostokąt", sześć próbek koloru, suwak grubości, „Wypełnienie",
  „Usuń… albo klawisz Delete. Ctrl+Z cofa." — i **zmienił z niej kolor** (cyjan → zielony), czyli
  `drawing:update` na własnym rysunku przechodzi. Karta **gniazda** też się otworzyła, ale
  w wariancie odmownym: „Nie ma tu figury z kartą postaci, którą dałoby się podłączyć." — konto
  testowe nie ma postaci ani żetonu z Interfejsem. Wariant „podłączyć się?" należy do pakietu
  Sieci (26a–26b) i tam czeka.

- **Etap 27k — strona gracza nieodklikana.** Gracz ma zaznaczać i kasować **własny** rysunek,
  a cudzego nie. Sesja na `[::1]:5173` jest dziś zalogowana jako MG, a dołączenie do stołu nowym
  imieniem zakłada w kampanii konto-śmiecia — więc ścieżki nikt nie kliknął. Pokryta z dwóch
  stron testami: filtr autorstwa u klienta (`shared/scene-objects.test.ts`, „gracz sięga przez
  cudzą kreskę do własnej pod nią") i cofanie własnego usunięcia na żywych gniazdach
  (`server/scene-undo.test.ts`, „gracz cofa własny rysunek; usunięcie MG zostaje MG").
  **Uwaga przy odklikiwaniu:** serwerowej odmowy `FORBIDDEN` **nie da się** wywołać z UI i to
  jest zamierzone — filtr u klienta nie pozwala gracza nawet zaznaczyć cudzej kreski, tak jak
  nie pozwalał jej zetrzeć gumką od 17b. Odmowa istnieje dla klienta, który by o tym nie
  wiedział, i ma test.

  **Odklikane 27.08 na koncie `Tester`.** Trzy kroki gramatyki 27k po kolei: klik zaznaczył
  **własny** rysunek (bursztynowy obrys, pasek „Zaznaczono: rysunek · Delete usuwa · Ctrl+Z
  cofa"), `Delete` go skasował („Usunięto rysunek — Ctrl+Z cofa." na czacie), `Ctrl+Z` przywrócił
  („Przywrócono rysunek."). Klik w **cudzy** rysunek (MG, warstwa wspólna) nie zaznaczył niczego —
  dokładnie tak, jak zapowiadała pozycja: serwerowej odmowy `FORBIDDEN` z UI nie da się wywołać.
  Przy okazji potwierdzone, że rysunek MG z **warstwy MG** do gracza w ogóle nie dociera.

- **Biblioteka grafik tokenów nie ma kosza.** Raz wgrana grafika zostaje w zakładce „Tokeny"
  na zawsze — nie da się jej usunąć z UI, a plik zostaje w `uploads/tokens`. Przy oględzinach
  22.08 trzeba było skasować wpis wprost w bazie (`tokenAsset`) i plik z dysku. **Odłożone
  świadomie 23.08** (decyzja MG: „w tej sesji nie robimy"). Wzorzec jest już gotowy do
  przepisania: pula portretów z tego samego dnia ma kosz dwustopniowy i trasę
  `DELETE /api/portrait-assets/:id`, a plik z dysku i tak zbiera `uploads-gc`.

  **Zrobione 27.08 — z jedną świadomą różnicą wobec puli portretów.** Kosz jest dwustopniowy
  („✕" → „Tak, usuń" / „Anuluj"), ale zdjęcie grafiki **schodzi też z żetonów**, które ją noszą
  (decyzja MG: wariant „kasujemy, a tokeny lecą na domyślną grafikę"). Dlatego to **zdarzenie
  gniazda** `token:asset-delete`, a nie trasa REST obok `GET /api/token-assets`: zmiana rusza
  scenę, więc musi dojechać do wszystkich ekranów przez `emitTokensById` → `token:upsert`.
  Ack niesie `clearedTokens`, a panel powtarza tę liczbę zdaniem („Zdjęto „Test kosza"; 1 żeton
  wrócił do krążka."). Trzy testy w `tokens.test.ts` (kasowanie z żetonem, odmowy: gracz →
  `FORBIDDEN`, drugi przebieg → `ASSET_NOT_FOUND`, pusty payload → `BAD_REQUEST`, brak adresu
  w stanie po usunięciu). Odklikane u MG w obie strony: z żetonem (wrócił do krążka) i bez
  („Zdjęto „Test układu" z biblioteki."). Plik z dysku zbiera `uploads-gc`, bo nikt go już nie
  wymienia.

- **Etap 27f — pusty stan listy postaci u gracza nieodklikany.** `'Nie masz jeszcze żadnej
postaci.'` jest sprawdzony w kodzie i mówi tym samym językiem co pustka handoutów, ale na
  ekranie go nie było: avatar9 ma dwie postacie, a Tony i Marcin też mają swoje. Do zobaczenia
  trzeba dołączyć do stołu **nowym imieniem**, czyli założyć konto-śmiecia.

  **Odklikane 27.08.** Konto `Tester` nie ma żadnej postaci, więc zakładka „Postacie" pokazała
  „Nie masz jeszcze żadnej postaci." nad „Kreator postaci…" i polem „Imię nowej postaci" — bez
  zakładania konta-śmiecia, bo konto testowe jest stałym mieszkańcem kampanii.

- **`tabela-ran-krytycznych.md` poza repo — pozycja okazała się w połowie nieaktualna.**
  Pierwotne zdanie („na czystej maszynie trzeba go dostarczyć albo wpisać tabelę głowy
  w edytorze") opisywało stan sprzed importu podręcznika głównego. **Sprawdzone 27.08:**
  `critical-injuries.json` ma dziś 22 wpisy — 11 korpusu i 11 głowy — wszystkie ze źródłem
  „podręcznik główny, s. 187–188", czyli z `parse-manual.py`. Ręczna tabela jest potrzebna
  **wyłącznie** temu, kto ma sam Easy Mode.

  **Prawdziwy problem był inny i został naprawiony:** oba skrypty piszą pod **ten sam adres**,
  a `parse-critical-injuries.py` (Easy Mode) po cichu zastąpiłby oficjalne 22 wpisy uboższym
  zestawem — brak ręcznego pliku też przechodził **bez słowa**. Od 27.08 skrypt czyta `source`
  zastanego pliku i odmawia nadpisania czegoś spoza Easy Mode bez `--force`, a brak (albo pusty
  odczyt) ręcznej tabeli wypisuje ścieżkę, wzór i alternatywę. Wzór formatu — z wymyślonymi
  ranami, bo repo jest publiczne — leży w `data/public/cpred/tabela-ran-krytycznych.wzor.md`
  i jest sprawdzony parserem (3 wiersze, `movePenalty` i `deathSavePenalty` rozpoznane).

## Przeniesione 2026-08-26 (pakiet P1 — karta ataku i obrażeń)

Jedna naprawa i pięć ścieżek zamkniętych testem. Treść pozycji zostawiona bez zmian; pod
każdą, wcięte, to, co naprawdę ją zamknęło.

- **🐞 BŁĄD — statysta trafia, ale nie ma czym zadać obrażeń (znalezione 23.08).**
  `AttackControls.tsx:38` szuka atakującego wyłącznie wśród **kart postaci**
  (`characters.find(c => c.data.weapons.some(w => w.id === weaponRowId))`), a przycisk
  „Obrażenia" wisi na warunku `(attack.hit || attack.area) && attacker`. Figura z **profilem
  bojowym** (statysta bez karty — na Poligonie „Zbir", na scenie testowej „Strzelec 23x") nie
  ma takiej karty, więc jej karta ataku pokazuje trafienie i listę objętych obszarem, ale
  **żadnego rzutu na obrażenia**; MG musi liczyć ręcznie i wpisywać PW skrótami ±5 z menu
  żetonu. To ta sama luka, którą 22.08 zamknięto po stronie **obrony** (`statistDefender`
  w tym samym pliku, komentarz „Figura bez karty też się uchyla") — strona atakująca została
  nietknięta.

  **Naprawione 26.08.** Diagnoza z pozycji była trafna, ale niepełna: **brakowało adresu**.
  Karta ataku nie niosła żadnego wskazania na strzelca — `CpredAttackMeta` miała
  `targetTokenId`, nie miała `attackerTokenId` — więc klient nie miał czego szukać, gdy szukanie
  po wierszu broni zawodziło. Naprawa w czterech miejscach, wzorcem `statistDefender`:
  (1) `CpredAttackMeta.attackerTokenId` w `shared`, wypełniane **na serwerze** w `buildAttackMeta`
  (obie gałęzie: zwykła i ogień zaporowy) — jak każdy inny adres na tej karcie;
  (2) `CharacterRollPayload.characterId` stało się opcjonalne, a obok stanął `attackerTokenId`
  — dokładnie tak, jak wygląda `AttackRollPayload` od 16b;
  (3) `performCharacterRoll` dostał `RollSource` (`character` | `statist`) w kształcie
  `AttackSource` z `attacks.ts`: statysta wchodzi z `sheetFromCombatProfile`, a trzy miejsca,
  które **piszą** (Szczęście, Test Przeżywalności, Ustabilizowanie), pytają, którą to gałęzią;
  statysta rzuca **wyłącznie** na obrażenia (`STATIST_CANNOT_ROLL_THIS`), bo wszystko inne ma
  własne zdarzenie;
  (4) `AttackControls` szuka strzelca najpierw wśród kart, potem wśród żetonów z profilem —
  z tym samym sprawdzeniem właściciela, co obrona.
  **Serwer nie wymagał niczego więcej:** `resolveRollRequest` czytał notację, mnożnik, lokację
  i cel ze **zapisanego ataku** już wcześniej, więc karta atakującego nie była mu do niczego
  potrzebna — blokował wyłącznie klient.
  Przy okazji `tokenHpOf` z `attacks.ts` przeniesione do `sheets.ts` jako `sheetTokenHp`
  (czwarta kopia reguły „figura bez paska ma 1/1" byłaby o jedną za dużo).
  **Siedem testów serwera** w `attacks.test.ts` („damage from a figure that has no sheet"):
  żeton na karcie, rzut bez karty postaci, „Zastosuj" schodzące z PW, odmowa rzutu innego niż
  obrażenia, żeton bez profilu, cudzy statysta u gracza.
  **Odklikane 26.08** na scenie „Efekty 23x": „Strzelec 23x" rzucił Granatnikiem w „Cel 23x"
  (21 vs PT 17, obszar 10×10 m), karta pokazała **„Obrażenia 6k6"**, kubek wrócił kartą
  **„Strzelec 23x — Granatnik — obrażenia (Korpus) · 6d6 = 23 · Rana krytyczna!"**,
  a „Zastosuj wszystkim (1)" zdjęło **PW 33 → 11** i pancerz OB 6 → 5. „Cofnij" przywróciło
  jedno i drugie. Stara karta z 21:24 leży na czacie tuż nad nową i nadal ma sam „Unik" —
  różnicę widać w jednym oknie.

- **Etap 16d — odklikany poza jednym punktem.** Zostaje „zasłonięty: Samochód" na liście
  trafionych obszarem — wymaga granatu i figury za osłoną.

  **Zamknięte 26.08 testem** (kryterium MG z tej sesji: test pokrywający ścieżkę wystarczy).
  `server/areas.test.ts` sprawdza dokładnie ten wiersz na żywych gniazdach:
  `expect(hider?.spared).toBe('cover')` i `expect(hider?.sparedBy).toBe('Samochód')`.

- **Etap 16g — odklikany 08.08 poza dwoma punktami.** Zostają: (6) linia „pancerz −2" na
  karcie obrażeń i (7) **Podpalony** po amunicji zapalającej wraz z „Cofnij" gaszącym status.

  **Zamknięte 26.08 testami.** (6) `server/ammo.test.ts` — `entry.ammo?.notes` na karcie
  obrażeń zawiera „pancerz −2", a `shared/systems/cpred/ammo.test.ts` pilnuje samego zdania
  („names the extra point of ablation rather than hiding it"). (7) `server/ammo.test.ts`,
  „an incendiary round sets the target alight at its own intensity": status `on-fire` ląduje
  na żetonie, karta mówi „Podpalony", a `damage:undo` ogień gasi — cały wariant z „Cofnij".

- **Etap 16h — odklikany 08.08 poza jednym punktem.** Zostaje wyłącznie chip „na minutę — do
  rundy N" **na karcie postaci** (na karcie obrażeń jest).

  **Zamknięte 26.08 nowym testem.** Chip rysuje `describeCpredTimer(injury.timed)`
  (`CharacterSheet.tsx`), więc jedyne, czego brakowało, to dowód, że **wiersz rany na karcie
  postaci** w ogóle niesie `timed` — bez tego pola komponent nie ma czego narysować.
  `server/ammo-effects.test.ts`, „writes the timer onto the sheet's injury row — the chip's
  only source": w rundzie 1 nabój z `durationS: 60` kładzie ranę na kartę, a wiersz wraca
  z `expiresAtRound: 7` i napisem **„na minutę — do rundy 7"** — tą samą funkcją, którą woła
  klient.

- **Etap 14d — została odmowa Uniku Ludzkiej tarczy**: zostaje `SHIELD_CANNOT_DODGE`
  („Ludzka tarcza nie może unikać ataków dystansowych") — wymaga **trzeciej figury na scenie**:
  ktoś musi strzelić do trzymającego, żeby tarcza w ogóle dostała przycisk „Unik".

  **Zamknięte 26.08 — okazało się pokryte z obu stron.** `server/grapple.test.ts` ma trzy
  figury i obie połowy mechanizmu: „stops a bullet aimed at whoever is holding the shield"
  (strzał w trzymającego wraca `blocked: { kind: 'shield' }` i nazywa tarczę) oraz „forbids
  a Ludzka tarcza to dodge an incoming bullet" (`attack:evade` na tarczy → `SHIELD_CANNOT_DODGE`).
  Odmowa nie zależy od tego, **kto** strzela — `attack:evade` czyta stan zwarcia celu — więc
  trzecia figura zmienia drogę do przycisku, nie sprawdzaną gałąź.

## Przeniesione 2026-08-23 (etap 27k — edycja sceny)

Wszystkie trzy poniższe zamknął etap 27k razem z przepisaniem gramatyki kasowania. Treść
pozycji zostawiona bez zmian; pod nią, wcięte, to, co naprawdę je zamknęło.

- **Trzy błędy edycji sceny — objęte etapem 27k** (`etap-27k-edycja-sceny.md`, dopisany 23.08).
  Zostawione tutaj na wypadek, gdyby etap się przesunął, bo każdy da się naprawić osobno.
  (1) **Ciche gumki:** `MapArea.tsx:584, 728, 762` — `deleteWall`, `deleteLight`
  i `removeNetAccessPoint` idą bez sprawdzenia `ack` i bez słowa przy chybieniu, więc klik obok
  obiektu nie robi nic i nie tłumaczy dlaczego (osłony i strefy robią to poprawnie).
  (2) **Brak koszy dla świateł i gniazd:** nie ma zdarzeń `light:clear` ani `netpoint:clear`,
  choć ściany, osłony, strefy i rysunki mają swoje — scena zaśmiecona lampami wymaga klikania
  ich po jednej. (3) **`zone` i `netpoint` nie są w `MAP_TOOL_KEYS`** (`shortcuts.ts:52`), więc
  nie mają skrótu i **nie pokazują się w oknie pomocy `?`** — narzędzie punktów dostępu jest
  jedynym, o którym pomoc milczy, i to była bezpośrednia przyczyna pytania MG z 23.08.

  **Zamknięte 23.08 przez 27k.** (1) Ciche gumki zniknęły razem z gumkami: kasowanie idzie
  jedną drogą (`deleteSceneObject` w `MapArea.tsx`), która sprawdza `ack` i mówi zdaniem przy
  każdej odmowie — pilnuje tego `client/scene-edit.test.ts`. (2) `light:clear` i `netpoint:clear`
  dopisane na serwerze wraz z koszami w pasku; obydwa odkładają całą grupę jako jedną pozycję
  cofania (`server/scene-undo.test.ts`). (3) `zone` (`S`) i `netpoint` (`P`) weszły do
  `MAP_TOOL_KEYS`, więc pojawiły się w oknie `?` same z siebie; nowy test „każde narzędzie mapy
  ma klawisz i wiersz w pomocy" przewraca się, gdy ktoś doda narzędzie i o wpisie zapomni.

- **Kosz „usuń wszystkie osłony" kasuje bez pytania i bez cofnięcia.** `MapTools.tsx` woła
  `clearCovers(sceneId)` prosto z `onClick`, a scena potrafi mieć kilkanaście osłon budowanych
  przez pół sesji. Wszystkie inne kosze w aplikacji (wpis dziennika, handout, scena) pytają
  dwustopniowo. Sprawdzone 22.08: jeden klik zdjął „Samochód 25/25" i licznik od razu pokazał
  „brak osłon". **Rozwiązanie zaplanowane w 27k** i inne, niż zakładała ta pozycja: nie okno
  potwierdzenia, tylko `Ctrl+Z` — kosz odkłada całą grupę jako **jedną** pozycję cofania.

  **Zamknięte 23.08 przez 27k, innym rozwiązaniem, niż zakładała pozycja.** Nie okno
  potwierdzenia, tylko `Ctrl+Z`: `cover:clear` odkłada wszystkie osłony sceny jako **jedną**
  pozycję w serwerowym buforze cofania, więc jedno wciśnięcie klawisza przywraca je razem —
  z bieżącymi PW, których `cover:create` nie przyjmuje. Odklikane 23.08 na „Strzelnicy"
  (na gniazdach, bo to była większa grupa: kosz zdjął 6, `Ctrl+Z` oddał 6).

## Przeniesione 2026-08-23 (sesja triażu zaległości: kompendium, portrety, kości, wybuch)

- **🐞 BŁĄD — „Usuń" przy własnym wpisie kompendium kasował bez pytania.** `CompendiumPanel.tsx`
  wołał `deleteCompendiumEntry` prosto z `onClick`, więc wpis MG ginął jednym kliknięciem, choć
  wszystkie inne kosze w aplikacji (dziennik, handout, scena, architektura Sieci) pytają
  dwustopniowo. **Naprawione 23.08** tym samym wzorcem co reszta: „Usunąć?" → „Tak, usuń" /
  „Anuluj". **Odklikane 23.08** na wpisie „Kosz testowy 23x": pierwszy klik pyta, „Anuluj"
  cofa i zostawia wpis, „Tak, usuń" kasuje (wyszukiwarka pokazuje wtedy „Nic nie pasuje").

- **🕳 Wgranie portretu w kreatorze (25c) — rozwiązane inaczej, niż zakładała pozycja.**
  Zamiast odklikać wgrywanie po stronie gracza, MG zdecydował 23.08, że **pliki portretów
  dokłada wyłącznie MG**, a gracz wybiera z puli kampanii. Powstała biblioteka `PortraitAsset`
  (bliźniak `TokenAsset`) z pickerem `PortraitPicker` na karcie postaci i w kreatorze; MG
  zachował też wgranie wprost na kartę. **Odklikane 23.08**: dwa portrety wgrane do puli
  przyciskiem „+ Dodaj", wybór z puli podświetlił kafelek i przeżył przeładowanie strony
  (portret karty = adres wybranego kafelka). Opis umowy w `umowy-kodu.md`.

- **Etap 27d — kości 3D odklikane w całości 23.08.** (1) **Złoty dorzut krytyka** — złapany na
  stole: kremowa dziesiątka i **złota** kość obok, a na czacie „17 = 10 + 5 + 2 · Krytyk!
  dorzut +2" w zielonej ramce. (2) **Wyłączenie animacji i głośność 0** — przy odznaczonej
  „Animacji 3D" stół zostaje pusty, a karta rzutu jest na czacie natychmiast; suwaki zeszły do 0.
  (3) **Rzut Cech w kreatorze bez zielonych dziesiątek** — w jednym rzucie 10k10 padła naturalna
  **10** (RUCH) i naturalna **1** (BC), a żadna kość nie zmieniła koloru i nic się nie dorzuciło,
  czyli flaga `plain` działa. Metoda łapania rzutów opisana w `pulapki-dev.md`.

- **Etap 27i — wybuch i liczba obrażeń nad figurą odklikane 23.08.** Liczba: nad „Celem 23x"
  stanęło czerwone **„−2"** i popłynęło w górę (karta obrażeń: „Przebicie: 2 obr. · rzut 9 − OB 7
  · PW 35 → 33 · Pancerz: OB 7 → 6"). Wybuch: pocisk poleciał wzdłuż trasy i rozbłysnął w kwadracie
  10×10 m na celu — ale dopiero **po naprawie danych** (patrz pozycja niżej), bo wcześniej granatnik
  w ogóle nie tworzył obszaru. Zostają: chmura gazu, wyładowanie strefy i dźwięki.

- **🐞 BŁĄD (dane + importer) — granaty i granatniki nie wybuchały, a naboje nie pasowały do broni.**
  `tools/import/parse-manual.py` zapisuje `weapon-types.json` przez białą listę `schema_fields`,
  w której **nie było** `explosive` ani `ammoPatterns`. `manual-overrides.json` ustawiał obie
  flagi Granatnikowi i Wyrzutni rakiet od początku, a filtr wycinał je przy każdym imporcie —
  w kampanii MG żaden z 20 typów broni nie miał `explosive`, więc mechanika obszaru z 16d była
  martwa mimo gotowego kodu i zielonych testów (testy przechodzą na **publicznej** próbce, która
  `explosive` ma). **Naprawione 23.08**: pola dopisane do białej listy w importerze, flagi
  uzupełnione w danych kampanii z overrides (`weapon-type.grenade` dostał wpis w overrides,
  bo go nie miał), kopie zapasowe obok plików (`*.bak-23x`). Po restarcie serwera granatnik
  od razu rysuje kwadrat obszaru, a karta ataku pisze „obszar 10×10 m" z listą trafionych.

## Przeniesione 2026-08-23 (sesja pasów zasięgu na trasie ruchu)

- **🐞 BŁĄD — figura 2×2 planuje trasę **przez** ściany (klient, 22.08).** Na scenie testowej
  ze ścianą pionową ta sama droga wygląda inaczej dla dwóch figur: żeton **1×1** obchodzi mur
  (38 m wzdłuż niego, potem 16,1 m do celu), a żeton **2×2** dostaje podgląd trasy **przecinający
  obie ściany na wylot** (30 m · 2,8 m · 15,6 m). Serwer trzyma się zasad — marsz 2×2 kończy się
  po ułamku metra zamiast przejść — więc **kłamie sam podgląd**, a figura zatrzymuje się bez
  wyjaśnienia. `planWalk` w `shared` przechodzi test na tę sytuację (sprawdzone osobnym testem
  z ścianą na krawędzi kratek, oba rozmiary zdały), więc szukać trzeba **po stronie klienta**:
  `planWalkRoute`/`updateReach` w `MapRenderer.ts` (kotwica footprintu, `radiusCells`, wygładzanie)
  albo w tym, co `MapArea` podaje jako `canStep`. Blokuje ostatni punkt 16e (2×2 w metrowych
  drzwiach).

  **Naprawione 23.08.** Winny był **planer w `shared`**, nie klient. `canStep` — test krawędzi,
  który klient podaje jako `isSegmentClear` po ścianach i osłonach — był wołany **jedną linią,
  od środka figury do środka figury**. Dla żetonu 1×1 ta linia jest całym ciałem, ale środek
  figury 2×2 trzyma się o całą kratkę od ściany, więc połowa tokenu przechodziła przez mur.
  Serwer tego problemu nie miał: `firstBlockedStep` od 21.08 prowadzi po jednej linii na każde
  pole footprintu (`footprintLanes`) — i właśnie dlatego marsz kończył się po ułamku metra, choć
  podgląd rysował drogę na wylot. Poprawka to nowe `laneClear` w `pathfinding.ts`, które robi
  u planera dokładnie to samo, w trzech miejscach: krok A*, zalew zasięgu i wygładzanie trasy
  (`isRunOpen`). Pasy liczone są raz na wywołanie, nie na każdego sąsiada.

  Trzy testy w `pathfinding.test.ts` odtwarzają geometrię: ściana wysoka tylko na górny pas
  figury 2×2, którą jej środek mija. Bez poprawki padają dwa z nich (trasa i zalew), a trzeci —
  że figurze 1×1 ta sama ściana nie przeszkadza poniżej jej końca — przechodzi w obu wersjach.

  **Odklikane 23.08 — przez MG, nie automatem.** Zbudowania sceny nie dało się zrobić z poziomu
  automatyzacji (narzędzie ścian nie przyjmuje syntetycznych zdarzeń wskaźnika, z płótna Pixi nie
  odczytasz pikseli, żeton bez karty postaci nie przyjmuje rozkazu marszu — szczegóły
  w `pulapki-dev.md`), więc sprawdził to MG ręcznie. Werdykt: figura 2×2 **obchodzi ściany**,
  zamiast przez nie przechodzić. Została jedna rzecz: przechodzi **odrobinę za blisko** muru —
  świadoma konsekwencja tego, że planer i serwer pytają o **środki kratek**, a nie o obrys figury.
  MG uznał to za akceptowalne; pozycja o marginesie została w `zaleglosci.md`.

## Przeniesione 2026-08-22 (sesja naprawcza, triaż 1–8 — piąta sesja tego dnia)

Zamknięte przy oględzinach z konta MG i gracza (`localhost` + `[::1]`) oraz trzema poprawkami
w kodzie. Treść wpisów zostawiona bez zmian; co dokładnie widziano na ekranie, mówi notatka
sesji w `POSTEP.md`.

- **Etap 27j — dwie ścieżki nieodklikane; reszta sprawdzona 21.08 (patrz notatka sesji w `archiwum/dziennik-sesji.md`).**
  (Strona gracza → odklikana 22.08, patrz `archiwum/zamkniete-zaleglosci.md`.)
  (1) **Zacienienie zasięgu wokół ściany** — na „Strzelnicy" widoczność jest `open`, więc zalew nie miał czego omijać; że omija,
  wiadomo z testu w `shared` („nie zacienia drugiej strony ściany"), nie z ekranu. (2) **Figura
  2×2 lub większa** — suma kwadratów i test footprintu mają pokrycie w `shared`, ale na Poligonie
  nie ma żetonu większego niż 1×1. Od 22.08 **kolizje ruchu** takiej figury mają test na żywych
  gniazdach (`walls.test.ts`); nieoglądane zostaje to, jak wygląda na mapie.

- **Etap 27j — `down` czyta się słabiej niż `dead` i to jest świadomy kompromis.** Martwy dostaje
  wielki czerwony ✕ przez portret, nieprzytomny tylko ciemnoczerwoną podstawkę i przyciemniony
  portret (`tint` mnoży, więc nie odbarwia — Pixi nie da odsycenia bez filtra na figurę). Przy
  zoomie stołowym oba są rozpoznawalne, ale ✕ widać z drugiego końca stołu, a podstawkę trzeba
  chwilę poszukać. Gdyby przy stole wyszło, że to za mało, najtańszym krokiem jest **przechylenie
  figury** dla `down` — z tym, że obrót kontenera obróciłby też imię i naklejki, więc trzeba by
  przechylać sam portret.

- **Etap 27j — figura na zerze PW zacienia jedno pole i wygląda to jak podświetlenie.** Przy
  `metresLeft = 0` zalew zwraca samą kratkę startową, więc pod figurą pojawia się blady kwadrat
  znaczący „nie masz jak stąd wyjść". To prawda, ale czyta się jak zaznaczenie. Do rozważenia
  **27f jej nie ruszył** — stany puste tego etapu dotyczyły list w panelach, nie mapy. Wraca
  przy pierwszej sesji, na której ktoś stanie na zerze budżetu.

- **Etap 27e — pułapka, która wróci: gołe `button` maluje się jak przycisk główny.** W `styles.css`
  selektor `button` ustawia `background: var(--accent)` i biały napis, więc każdy nowy przycisk,
  który podmieni tło i **zapomni o `color`**, dostanie biały tekst. W ciemnym motywie to niewidoczne;
  w dziennym to białe na kremowym. Tak powstały dwa z czterech błędów tego etapu.
  **Zamknięte w 27f**: umowa jest odwrócona (`button` neutralny, `.primary-button` czerwony),
  a test motywu pilnuje, żeby przycisk z mocnym tłem nie zapominał o kolorze napisu.

- **Etap 24a — odmowy uploadu nieodklikane.** Plik > 12 MB, obraz > 4096 px na bok i format
  spoza PNG/JPG/WebP mają wrócić po polsku z `uploadErrorText`; sprawdzony był wyłącznie
  poprawny PNG. Ścieżka jest kopią routingu portretów z etapu 07.

- **Etap 23a — jedna ścieżka nieodklikana.** ~~(1) Chip cyberpsychozy na liście postaci~~ —
  **odklikany 22.08** na liście gracza przy „Test 27x": „EMP 2 · Na granicy" (na karcie ten sam
  stan stoi w nagłówku sylwetki jako „Cyberpsychoza: Na granicy"). Zostaje (2) **Edytor MG wpisu
  cyborgizacji** z nowymi polami (rodzina, montaż, UC stałe i kostkowe, „Połowa, w górę", gniazda,
  „Wymaga") — formularz nie był otwierany.

- **Z ośmiu błędów sesji testów 08.08 nie został żaden nienaprawiony.** #2 i #3 padły tego samego
  dnia, #4, #5, #6, #7 i #8 — 22.08 (sesja naprawcza), #1 razem z brakującym przełącznikiem
  kampanii. Plik `docs/testy/sesja-testow-walki-2026-08-08.md` dalej jest wart czytania przed
  odhaczaniem czegokolwiek, ale wyłącznie dla **poligonu i listy sprawdzonych ścieżek** — jego
  rozdział „Znalezione błędy" jest już historią.

- **Górny pasek tury (01.08, poza etapami) — strona MG odklikana 08.08 poza jednym punktem.** Przy resecie walki po wpadce z 19a sprawdziły się trzy z czterech: **„Włącz tryb turowy"** w pustej belce zakłada kolejkę z figur sceny jednym klikiem (wyszła piątka: Rico, Kaya, Manekin, Brutus, Zbir, stan „PRZED WALKĄ", inicjatywa nierzucona); **✕** rzeczywiście pyta „Wyłączyć tryb turowy?" i kasuje kolejkę; **żeton ukryty** (Zbir) jest przygaszony i widoczny tylko u MG. **Zostaje:** strzałki **◀ ▶** przesuwające turę **bez zaznaczonego tokenu** — to była główna przyczyna, dla której zostały na górze. Potwierdzone przy okazji: `window.confirm` da się przechwycić (`window.confirm = () => true`) i nie zawiesza sterowania przez CDP; przycisku wyszarzonego na scenie bez tokenów nie sprawdzano.

- **Lewy pasek (01.08, poza etapami) — dwie ścieżki nieodklikane.** (1) **Przejęcie sterowania klikiem w slot**: sprawdzone na Vexie, ale wszystkie jego sloty były odmówione („Akcja w tej turze już wykorzystana"), a odmówiony slot celowo sterowania **nie** przejmuje — do powtórzenia na figurze z wolną Akcją (po naciśnięciu slotu ma zniknąć linia „Podgląd", a na tokenie ma pojawić się przerywany pierścień). (2) **Zmiana sceny**: pasek ma wtedy wczytać figurę zapamiętaną na nowej scenie, a nie zostać przy starej — ścieżka `SelectionChange = 'scene'`. Strona MG jest z założenia nietknięta (sama pamięć, bez domyślnej figury), więc u MG wystarczy sprawdzić, że pasek nadal zachowuje się jak przed zmianą.

- **Etap 16c — strona MG odklikana 08.08.** Postawienie osłony przeciągnięciem, presety, gumka, dwustopniowy `Esc`, karta wyboru „Ostrzelaj osłonę / Strzelaj mimo osłony", obrażenia osłony z „Cofnij", wrak i to, że wrak **przestaje zasłaniać** — wszystko działa (szczegóły w pliku testów). **Zostało:** kosz **„usuń wszystkie osłony"**. Z gumki wyszedł **błąd #8**.

- **Etap 16f — formularze paska nieodklikane**: Ustabilizowanie, Pochwycenie i Wstrzymanie Akcji otwierają w pasku **te same** komponenty co zakładka „Walka" (`CombatForms.tsx`), ale przez pasek nie były klikane — sprawdzone tylko to, że sloty się pojawiają i mają skróty.

- **Etap 13 — UI kompendium odklikane tylko powierzchownie**: 30.07 (przy oględzinach 14b) potwierdzona sama zakładka „Kompendium" — chipy kategorii z licznikami (Broń 103, Pancerz 11, Sprzęt 5, Cyborgizacje 3, Rany krytyczne 22) i lista wpisów z obrażeniami i ceną. ~~karta przedmiotu z tabelą PT~~ — **odklikana 22.08** z konta gracza (Arasaka Wss Sniper System: obrażenia, magazynek, chwyt, jakość, gniazda, dostępność i pełny rządek PT 30/25/25/20/15/16). **Nadal nieodklikane:** edytor MG i dodanie przedmiotu na kartę postaci. Ścieżki serwerowe pokryte testami.

## Przeniesione 2026-08-22 (sesja naprawcza, grupy z triażu 1–6)

- ~~**ZBIORCZA — dług oględzin „strona gracza": 15 etapów, jedna sesja z drugiego konta.**~~
  **Odklikane 22.08** (trzecia sesja tego dnia) — MG na `http://localhost:5173/`, gracz **avatar9**
  na `http://[::1]:5173/join/<token>`, obie sesje w jednym oknie Chrome. Z szesnastu pozycji
  **czternaście przeszło bez zastrzeżeń**, dwie zostały (niżej). Sesja wyprodukowała przy okazji
  **dwa naprawione błędy** (biały ekran przy wejściu do Panelu MG, dziura w numeracji drabinki
  `Esc` u gracza) i **cztery znaleziska** dopisane do `POMYSLY.md`.

  Odklikane: **27f** (okno `?` ma u gracza 3 narzędzia mapy zamiast 11; pusty stan handoutów
  „Mistrz Gry nie dał ci jeszcze żadnego materiału."), **27j** (wskaźniki kierunku rysują się
  także dla cudzych figur; `Nieprzytomny` = ciemna podstawka, `Martwy` = wielki ✕ — różnica
  czytelności potwierdzona na ekranie), **27i** (smuga pocisku i napis „PUDŁO" złapane
  spowolnionym `rAF` — patrz „Pułapki dev"), **27c** (obie strony karty; Reputacja u gracza jest
  **do odczytu**, bez „+ Wyczyn" — notatka mówiąca „pole tylko dla MG" była nieprecyzyjna),
  **26a** (rząd zakładek gracza ma 6 pozycji, bez „Sieć" i bez rzędu MG), **26b–26e** (run
  z konta gracza: trzon pokazuje odwiedzone piętro, resztę jako „? ?"; Czarny LOD ma u gracza
  **sam REZ 20/20**, bez ATK/OBR/PER/PRĘ), **26f** (strefa „Podłoga elektryczna" jest u MG,
  u gracza jej nie ma), **25c** („Kup" wyszarzony z powodem „Poziom 3 (Korporacyjne) — kampania
  ma odblokowany 2 (Zawodowe)."; cały krok wyposażenia w kreatorze wraz z chipem „×2"),
  **23b** (karta „Przelew" u odbiorcy, z oboma saldami), **23c** („Postaw się" / „Wycofaj się" /
  „Nie ustępuj (−2)" trafiły do **przegranego gracza**, a karta zaktualizowała się na
  „avatar9 nie ustąpił — −2 do Akcji przeciw Tony"), **18d/18e** (ikona 🪟, „Za daleko — podejdź
  do okna (na jedną kratkę).", otwarcie okna, „Okno zamknięte na skobel — nie ustąpi."),
  **16b** (klik w token ładuje kubek — **CDP to dowozi**, wbrew dopiskowi „wymaga myszy"; dymek
  celowania z chipem naboju „30 → 29"), **14e** (karta rany krytycznej dociera do gracza z pełnym
  opisem efektu).

  Domknięte przy okazji, spoza tej listy: **27e** (ekran `/join/<token>` i okno runa od środka),
  **23a** (chip cyberpsychozy „EMP 2 · Na granicy" na liście postaci gracza), **27b** (wiersz rany
  krytycznej z nazwą, efektem i koszem), **13** (karta przedmiotu z tabelą PT), **16e** (marsz po
  kliknięciu w podłoże — i to, że **marsz przestawia `facing`**), **27j** (zalew zasięgu ruchu
  **omija okno** — zacienienie za przeszkodą, którego na scenie `open` nie było jak zobaczyć),
  oraz potwierdzenie, że **przełącznik poziomu sklepu pokazuje 2 („Zawodowe"), a nie 1**.

  - [ ] **27f** — pusty stan **listy postaci** u gracza (`'Nie masz jeszcze żadnej postaci.'`).
        Sprawdzony w kodzie i mówi tym samym językiem co pustka handoutów, ale na ekranie go nie
        było: avatar9 ma dwie postacie, a Tony i Marcin też mają swoje. Do zobaczenia trzeba
        dołączyć do stołu **nowym imieniem**, czyli założyć konto-śmiecia.
  - [ ] **26e** — **atak na Demona** (`NET_DEMON_UNKNOWN`). Demon Poligonu siedzi na piętrze 4,
        a gracz nie widzi pięter, na których nie stanął — więc z UI nie ma jak go zaatakować.
        Pokryte testem serwera; do obejrzenia trzeba przejść run do końca.

  **Ustalenia, które unieważniają część starych dopisków.** (1) Notatka „netrunnerem Poligonu jest
  „Test 27x", która należy do MG" była **nieprawdziwa** — karta należy do avatar9; przepinania nie
  było trzeba. (2) Żeton **„Kolec" nie miał właściciela** (`ownerId = null`), więc gracz nie mógł
  nim ani skanować, ani się podłączyć mimo posiadania karty — **przepisany 22.08 na avatar9**.
  (3) Punkt dostępu miał w bazie `hidden = 1`, choć notatka mówiła „stoi odsłonięty" —
  **odsłonięty 22.08** przyciskiem „Odsłoń graczom" i taki zostaje. (4) „Potrzeba trzeciego hosta"
  przy 23b **nie była potrzebna**: przelew robi się z karty postaci, więc MG wysłał go z karty
  Tony'ego, a odbiorcą był zalogowany gracz.

- ~~**Etap 26f — pułapka z własną Turą nie wstawia się do Kolejki sama.**~~
  **Naprawione 22.08.** Wejście na obszar pułapki z wyzwalaczem `turn` (winda z gazem, s. 216)
  **zakłada jej wiersz w Kolejce Inicjatywy** — `pushZoneIntoQueue` w `zones.ts`, wzorowane na
  `pushNetFoeIntoQueue` z 26c: wiersz bez figury (`Combatant.zoneId`, nowa kolumna + migracja),
  inicjatywa o punkt wyżej od najwyższej, `order: -1`. **Odpalenie zostaje klikiem MG** — linia
  26c/26e („nic nie rusza się samo") się nie zmienia; zniknęła tylko papierkowa robota.
  Trzy przypadki milczenia, każdy świadomy: nie ma walki, pułapka już w kolejce stoi, albo
  **runda 0 („PRZED WALKĄ")** — tam inicjatywy są nierzucone, więc „o punkt wyżej" dałoby
  pułapce 1, czyli po rzutach miejsce **ostatnie**. Wiersz znika przy rozbrojeniu, rozstrzelaniu
  i usunięciu strefy. Test w `zones.test.ts`.

- ~~**Etap 26d — strzał z wieżyczki za osłoną nie ma czym odpowiedzieć.**~~ **Naprawione 21.08**
  (sesja naprawcza). `request.ignoreCover` jechało w payloadzie i **nikt go stamtąd nie ustawiał**
  — `NetRunWindow.tsx` w ogóle nie znało tego pola. Odmowa jest teraz **kodem**
  (`NET_SHOT_COVERED` / `NET_SHOT_BLOCKED` w `NET_DEVICE_MESSAGES`), a nie gotowym zdaniem, więc
  okno rozpoznaje ją i podstawia przycisk **„Strzelaj mimo osłony"**, powtarzający operację
  z `ignoreCover`. `fireDevice` zwraca `blocked` jako `{ code, text }`: kod dla okna, zdanie dla
  logu Demona (26e) i strefy (26f), które wstawiają je wprost na czat. **Druga Akcja Sieciowa
  nadal się należy** — jej zwrot to osobny, świadomy wpis w `POMYSLY.md` (15.08).

- ~~**Etap 26a — szybka sekwencja zmian na karcie gubi część edycji.**~~ **Naprawione 21.08**
  (sesja naprawcza). Przyczyna leżała o krok dalej, niż mówiła notatka: strażniki
  `pendingSaves > 0` **były** i w `endSave`, i w `applyUpsert`, ale liczyły wyłącznie zapisy
  **wysłane** — łatka czekająca w buforze debounce nie liczyła się wcale, więc ack poprzedniego
  zapisu adoptował widok serwera i kasował ją ze store'a. Następny klik budował listę z okrojonego
  stanu i wiersz przepadał bez śladu. Teraz `beginSave` idzie przy **kolejkowaniu**, nie przy
  flushu (jeden bufor = jeden zapis). Ta sama poprawka w ścieżce botów, która miała identyczny
  błąd. Pilnuje `packages/client/src/character-save.test.ts` — trzy testy na podstawionym
  gnieździe, sprawdzone celowym cofnięciem poprawki.

- ~~**Etap 27c — cztery gniazda kończyn dzielą jedną pulę.**~~ **Naprawione 22.08** — i taniej,
  niż mówiła notatka: model danych **był już gotowy**, bo `bodySlot` (27c) siedzi na wierszu od
  dawna i tylko arytmetyka go ignorowała. `cyberwareCapacity` liczy teraz **także per pudełko
  sylwetki**: „Cyberkończyny 2 / 8" dostaje pod spodem „Prawa cyberręka: 2 / 4 · Lewa: 0 / 4".
  Wiersz rodziny **zostaje nagłówkiem** i nie zmienia się ani o punkt — to jego liczbę czyta
  rachunek Człowieczeństwa. Rozbicie (`places`) dostają wyłącznie rodziny z **więcej niż jednym**
  pudełkiem (Cyberoptyka, Cyberkończyny); przy Cyberaudio powtarzałoby wiersz rodziny.
  Wszczepy, których nikt nie umieścił, liczą się raz w `unplaced`, żeby obie sumy się zgadzały —
  i **nie** wpadają do żadnej kończyny po cichu. Nowość, której licznik per rodzina nie umiał
  złapać: modyfikacja w ręce, której nie ma („nie ma w czym"), gdy druga ręka jest cybernetyczna.
  Cztery testy w `cyberware.test.ts`. **Nieodklikane w przeglądarce** — do obejrzenia na karcie
  z chromem w obu rękach.

- ~~**Etap 25a — nazwa umiejętności wielokrotnej nie ma gdzie zamieszkać.**~~
  **Naprawione 22.08.** Karta ma `skillSpecialties` (skillId → dziedzina), a czyta się je
  **wyłącznie** przez `cpredSkillSpecialty` / `cpredSkillLabel` w `shared` — bo Język odpowiada
  z `lifepath.language`, gdzie mieszka od 25b, a pozostałe z nowej mapy. Etykieta „Nauka (Fizyka)"
  idzie na kartę, w tytuł rzutu i w rozbicie na czacie. Kreator **pyta** i nie skończy postaci
  bez odpowiedzi.
  **Umiejętności są cztery, nie trzy** — do „Nauki", „Gry na instrumencie" i „Wiedzy lokalnej"
  doszły **„Sztuki walki"** („każdego stylu musisz się uczyć osobno", s. 81), które notatka
  pomijała.
  **Dwa świadome ograniczenia.** (1) **Jedna dziedzina na umiejętność, nie wiele** — postać
  znająca karate i judo ma tu jeden wiersz; RAW dałoby dwie osobne umiejętności, a to inny model
  danych (`skills` kluczowane czymś więcej niż id). (2) **Umiejętność podstawowa nie blokuje
  kreatora** — „Wiedza lokalna" jest na liście każdej Roli, więc twardy wymóg byłby podatkiem
  od **każdego** NPC-a, a etap 25a wprost chroni ścieżkę „pięciu NPC-ów w jeden wieczór". Pole
  i tak stoi w kreatorze i na karcie, tylko nie zatrzymuje. Jeśli przy stole wyjdzie, że ma
  zatrzymywać — to jeden `if` w `creationIssues`.

- ~~**Etap 27b — rana krytyczna w nowym panelu nieobejrzana.**~~ **Odklikane 22.08.** MG nadał
  avatar9 „Uraz kręgosłupa" listą + „Nadaj"; wiersz pokazał nazwę, „+1 do Testu Przeżywalności",
  pełny efekt („W swojej kolejnej Turze nie możesz wykonać Akcji…") i kosz, który ranę zdjął.
  Nieoglądane zostaje to samo **na wydruku** i w motywie dziennym.

- ~~**Etap 24a — grafika po usunięciu handoutu zostaje na dysku.**~~ **Naprawione 22.08**
  (sesja naprawcza) i szerzej: sprzątacza nie miał **żaden** z czterech katalogów. `uploads-gc.ts`
  chodzi w tle przy starcie serwera i kasuje plik **tylko** wtedy, gdy żadna kolumna go nie
  wymienia i jest starszy niż godzina (portret w kreatorze powstaje, zanim istnieje postać).
  Odnośniki zbierane są z kolumn z adresem **i** wyrażeniem regularnym z kolumn JSON (szkic
  kreatora, ładunek czatu, dane karty) — **nowa kolumna z adresem musi trafić na tę listę**,
  inaczej znaczy skasowany plik. Przebieg na sucho na żywych danych: 10 plików, 0 sierot.

- ~~**Etap 23c — „Cofnij" na karcie obrażeń nie przywraca strachu.**~~ **Naprawione 21.08**
  (sesja naprawcza). Wpis był w dodatku **mylący**: komentarz w `realtime/damage.ts` obiecywał,
  że powrotem jest ręczne zaznaczenie „Onieśmielonego" w menu tokenu — a to nie działa, bo
  `clearFacedownFear` kasuje **i naklejkę, i adres** w `statusData`, a `token:update` `statusData`
  nigdy nie pisze. Karta obrażeń zapisuje teraz listę uwolnionych (`fearCleared` w
  `DamageLogEntry`), a „Cofnij" woła `restoreFacedownFear`. Test w `facedown.test.ts` dowodzi
  powrotu **rzutem**, nie samą naklejką — bo naklejka to połowa kary.

- ~~**Etap 23c — status „Onieśmielony" zaznaczony ręcznie nic nie liczy.**~~
  **Naprawione 22.08.** Kara nadal wymaga **dwóch** rzeczy naraz (naklejki i adresu przeciwnika
  w `Token.statusData`) i tak ma zostać — dzięki temu zdjęcie naklejki jest pełnym „zdejmij karę".
  Zmieniło się to, że **drugą połowę da się wreszcie dopisać ręcznie**: pod statusami w menu
  żetonu stoi lista **„Boi się:"** z figurami sceny (`token:feared`, MG-only), a nagłówek mówi
  wprost „nikogo, więc −2 nie działa". `token:update` był złą drogą i nią nie jest — pisze
  kolumny, którymi figura **jest**, a nigdy `statusData`. Lista jedzie w prywatnej części
  `TokenView` (`feared`) — MG i właściciel, jak PW. Trzy testy w `facedown.test.ts`: kara
  schodzi z rzutu dopiero po wskazaniu kogo, zdjęcie naklejki ją wyłącza mimo zapisanego adresu,
  gracz nie dopisze nikomu niczego.

- ~~**Etap 20b — `NO_ROUTE` mówi „droga jest zablokowana", choć zwykle nie jest.**~~
  **Naprawione 22.08.** Rozdzielone na trzy kody, bo powody były trzy — i przy okazji wyszło,
  że stary komunikat kłamał **częściej**, niż mówiła notatka: `planWalk` **nigdy nie odmawia**
  celu nie do osiągnięcia (oddaje trasę do najbliższego pola z `truncated`), więc „droga jest
  zablokowana" nie było prawdą właściwie nigdy. Dziś: `NO_ROUTE` (figura naprawdę zamurowana —
  najlepszym polem jest to, na którym stoi, a cel jest gdzie indziej), `NO_ROUTE_BUDGET`
  („za mało metrów ruchu w tej turze") i `ALREADY_IN_PLACE` („już tam stoisz — podejście niczego
  nie zmieni"). Zdanie idzie do modelu jako powód do poprawki, więc każde podpowiada **inny**
  następny ruch. Rozróżnienie „już tam stoję" od „zamurowany" robi porównanie pola startowego
  z docelowym (`walkCellOf` w `bot-combat.ts`). Testy w `bot-combat.test.ts`.

- ~~**Osłona nie blokuje ruchu po stronie serwera**~~ — **naprawione 21.08** (sesja naprawcza), i szerzej, niż mówiła notatka: serwer nie sprawdzał **żadnej** geometrii ruchu, więc ściany też nie blokowały przeciągnięcia. `validateTokenMove` woła teraz `refuseWalkThroughSolid` (ściany + zamknięte okna + stojące osłony, `firstBlockedStep` w `shared/pathfinding.ts`), **także poza walką**; MG jest zwolniony, jak wszędzie w tym module. Odmowa nie nazywa przeszkody — gracz nie może mapować budynku, wchodząc w ściany. Testy: `covers.test.ts` (przez samochód, dookoła niego, MG bez blokady) i `walls.test.ts` (drzwi zamknięte vs otwarte). Stara treść wpisu; `validateTokenMove` dalej liczy sam dystans. Wraca razem z kolizjami ruchu (POMYSLY, 30.07).
- ~~**Etap 16b — statysta nie może aktywnie unikać**~~ — **naprawione 22.08** (sesja naprawcza).
  `attack:evade` czyta obrońcę z zapisanej karty ataku, a kartę postaci bierze **tylko wtedy, gdy
  cel ją ma**; figura z samym profilem bojowym rzuca tą samą syntezą (`sheetFromCombatProfile`),
  którą policzone było jej bierne PT — więc obie liczby nie mają jak się rozjechać. Przycisk
  dostaje MG albo właściciel żetonu, czyli ci, którym serwer i tak wysyła profil. Testy
  w `attacks.test.ts` (Unik statysty przepisuje kartę; gracz nie uniknie za cudzą figurę).
