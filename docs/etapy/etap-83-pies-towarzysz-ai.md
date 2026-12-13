# Etap 83 — Pies: towarzysz gracza, sterowany ręką albo lokalnym modelem (VTT na Basalcie)

Zlecenie MG z 11.12.2026: „przygotuj projekt nowego etapu, który umożliwiał graczom sterowanie
innymi tokenami za pomocą lokalnego modelu llm (na tę chwilę tym innym tokenem będzie pies, który ma
się porozumiewać tylko tak jak typowy pies, czyli może szczekać, warczeć lub skomleć). Pies ma mieć
dwa tryby kierowania nim przez właściciela: jeden — pełna kontrola (podobnie jak swoim tokenem lub
innym), drugi — sterowany przez model (Basalt Engine + pakiety `.basalt`). […] Pies ma być
uzbrojony tylko we własne kły i nie będzie podlegał żadnym cybernetycznym modyfikacjom”.

**Stan na dziś (diagnoza z kodu, 11.12).** Gracz może posiadać kilka figur (`Token.ownerId`)
i dostaje w walce turę każdej z nich (`combatantOwnerId`), więc „pełna kontrola” nad drugą figurą
już działa — brakuje psa jako istoty (karta, Kły, blokady, głos). Boty mają tryby `auto` /
`proposal` / `controlled` (20a), gracza sterującego (`controllerUserId`), turę w walce (20b, „Graj
turę” klika MG) i jedną bramę AI (44d). CP RED **nie ma statystyk zwierząt** (podręcznik i DLC
w `data/private` — tylko Umiejętność „Opieka nad zwierzętami”, `animal-handling`, INT), więc pies
jest w całości zasadą domową.

## Decyzje MG (11.12, pytania na starcie)

| pytanie                    | decyzja                                                                                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Silnik AI                  | **Cały VTT na Basalt** — Qwen4-35B-A3B zamiast Qwen3.8-27B w llama-server, dla wszystkich botów (zmiana stosu z `CLAUDE.md`). Basalt i 27B nie mieszczą się naraz na 16 GB  |
| Pomiar                     | **Przed projektem, w tej sesji** — wyniki niżej, w „Pomiar silnika”                                                                                                         |
| Paczka                     | „Użyj Blackwell”: **NVFP4** (natywny format FP4 Blackwella) z `--ple-io direct`; MG prosił o sprawdzenie trzech twierdzeń — patrz pomiar                                    |
| Stary model                | **„Stary można skasować”** — GGUF Qwen3.8-27B i llama-prism schodzą z dysku na końcu 83a, gdy gateway działa już na Basalcie (wcześniej skasowanie wyłączyłoby boty na VPS) |
| Głos psa                   | **Dźwięk na czacie + mowa ciała + dymek nad figurą.** Nigdy słowa                                                                                                           |
| Tura psa w walce (tryb AI) | **Rusza sama**, gdy przyjdzie kolej psa                                                                                                                                     |
| Posłuszeństwo              | **Test tylko w walce**: rozkaz w walce to Test INT + Opieka nad zwierzętami właściciela, porażka = pies robi po swojemu; poza walką słucha. Rozkaz nie kosztuje Akcji       |
| Poza walką (tryb AI)       | **Chodzi za właścicielem, reaguje na obcych i wyczuwa węchem ukrytych** (nie odsłania ich na mapie)                                                                         |
| Skąd pies                  | **Gracz kupuje psa** (Kompendium albo handlarz), sam go nazywa i wybiera charakter                                                                                          |
| Cena psa                   | **10 000 ed** (Superluksusowe) — decyzja MG po projekcie, 11.12                                                                                                             |
| Uzbrojenie (zlecenie)      | **Tylko własne kły**, żadnego chromu                                                                                                                                        |

## Pomiar silnika (11.12)

Ten sam zestaw zadań na obu silnikach, po kolei na wolnej karcie (RTX 5070 Ti, sterownik 621.40,
compute capability 12.0; w tle Firefox i Discord, jak przy stole). Prompty NPC-ów to prawdziwe prompty
systemowe VTT (`compileBotPrompt` z szablonów Fikserki, Barmana i Dzieciaka ulicy, tryb `chat`,
~1000 tokenów), decyzje psa i Gangera — schematy z enumami pod `json_schema`. Skrypt:
`ai-gateway/scripts/bench-engine.py` (opis w nagłówku pliku).

|                                      | llama-server b10735 + Qwen3.8-27B UD-Q3_K_XL (dziś) | Basalt 0.7.3 + Qwen4-35B-A3B NVFP4, `ple-io direct`, KV int8, 32k      |
| ------------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------- |
| wczytanie                            | ~6 s                                                | 33 s (19,6 GiB wag: 11,8 na karcie, 7,8 w RAM)                         |
| VRAM                                 | 15,7 / 16,3 GB                                      | 15,2 / 16,3 GB                                                         |
| RAM fizyczny silnika                 | ~1,1 GB (`--load-mode none`, pomiar z 03.10)        | **~13,6 GB** — wolny RAM spadł z 17,1 do 3,4 GB, commit 44,6 / 45,4 GB |
| generacja (600 tokenów prozy)        | 37 tok/s (24.09: 50 — dziś karta pełna po brzegi)   | **152 tok/s**                                                          |
| wypowiedź NPC-a                      | 1,2–8,5 s (pierwsza w scenie czeka ~5 s na prompt)  | **0,6–1,4 s**                                                          |
| prompt                               | ~200 tok/s (8 975 tokenów w 44,7 s)                 | **5–11 tys. tok/s** (8 986 tokenów w 0,87 s)                           |
| decyzja JSON (pies ×5, Ganger)       | 1,7–2,8 s, 6/6 poprawnych                           | **0,23–0,45 s** (240–426 tok/s), 6/6 poprawnych                        |
| asystent MG z myśleniem (budżet 640) | 7,5 s                                               | 0,9 s (Basalt zamienia budżet 640 na wysiłek `low`)                    |

**Trzy twierdzenia, które MG kazał sprawdzić:**

1. _„RTX 5070 Ti natywnie przyspiesza NVFP4”_ — **prawda.** Karta to Blackwell sm_120 — FP4
   w rdzeniach tensorowych to cecha tej generacji, a Basalt jest pisany wyłącznie pod nią. Z paczką
   NVFP4 generuje 148–165 tok/s, choć 7,8 GiB ekspertów siedzi w RAM.
2. _„Basalt bije Ollamę i llama.cpp, setki tok/s przy structured output”_ — **na tym PC prawda,
   z zastrzeżeniem.** JSON idzie 240–426 tok/s, proza ~150 tok/s, czyli 4–5× szybciej niż dziś,
   a prompt 25–50× szybciej. Porównanie dotyczy jednak dwóch **różnych modeli** (MoE z 3B aktywnych
   kontra gęsty 27B), więc dużą część przewagi daje sam model. Qwen4 na llama.cpp nie da się
   postawić obok — GGUF IQ4_XS ma 29,6 GiB.
3. _„`--ple-io direct`: strata ~2%, nie zapchasz pamięci”_ — **w połowie.** `direct` to domyślne
   ustawienie Basalta i na 32 GB jedyne możliwe: `ram` zablokowałby dodatkowe 10,7 GiB, a przy
   działającym Basalcie zostały 3,4 GB wolnego i commit 44,6 / 45,4 GB. Dlatego **2% nie dało się
   zmierzyć**. „Nie zapchasz pamięci” **nie jest prawdą**: nawet z `direct` Basalt bierze ~13,6 GB
   RAM, bo na karcie 16 GB część ekspertów zostaje w RAM-ie (dziś llama-server bierze ~1,1 GB).

**Polszczyzna — Qwen4 słabszy niż 27B.** JSON i szybkość bez zarzutu, ale w wypowiedziach NPC-ów
przy obecnym próbkowaniu gatewaya (0,85 / 0,95 / 40) Qwen4:

- wtrąca angielskie słowa („face'a”, „Exactly”, „something”, „smoke”, „Watson Runtime”),
- myli rodzaj: fikserka Vex mówi „Znalazłem ci ludzi” (27B poprawnie: „nie słyszałam”),
- miewa błędy odmiany („te konkretny pliki”, „w moja stronę”, „płac”),
- w 4 z 7 kwestii zaczyna od „Vex:” — to już ucina `sanitizeBotReply`,
- mówi dłużej (72–147 tokenów wobec 36–101).

Przy spokojniejszym próbkowaniu (temp. 0,6, `top_p` 0,8, `top_k` 20, `presence_penalty` 1,5) anglicyzmy prawie znikają i rodzaj się zgadza („sprawdziła”), ale
potknięcia odmiany zostają („nie za van”, „Nic konkretnego mi nie powiem”). 27B też się myli
(„widaćł”, didaskalia „Wbijam szklankę na bar”), tylko rzadziej. **Pies tego ryzyka nie dziedziczy**:
jego wiersze składa kod ze słownika.

**Rzeczy dla 83a z pomiaru:**

- **Gramatyka:** `json_schema` jest wymuszany domyślnie (`GRAMMAR_DEFAULT = True`).
- **Myślenie:** `reasoning_budget: 0` i `chat_template_kwargs.enable_thinking: false` wyłączają
  je także w Basalcie (0 znaków myślenia w każdym takim żądaniu).
- **Zgodność z llama-server:** `/health` ma pole `loaded`, są też `/tokenize`, `/props`,
  `timings` i `reasoning_content` w kształcie llama.cpp.
- **CUDA:** biblioteki CUDA 13 skopiowane obok `basalt.exe` wystarczają, bez `PATH`.
- **Windows:** dokumentacja Basalta mówi wprost, że jakości na Windowsie nie mierzą.
- **Odrzucone warianty:**
  - Basalt z Qwen3.8-27B (`jesdga/Qwen3.8-27B-Basalt`) — 14 GiB na karcie bez KV, nie zmieści się
    obok pulpitu.
  - `SC117` abliterated — jest tylko NVFP4 34 GB.
  - BlackwellBoy BE — RTX 5090 i 27–51 GB RAM.

  Nieocenzurowany `nokeepai/Qwen4-35B-A3B-Unbound-Basalt` ma ten sam format i rozmiar (32 GiB),
  więc da się go podmienić jedną ścieżką w konfiguracji, gdyby oficjalny model odmawiał treści.
  W pomiarze nie odmówił: Vex na „uciszyć Kostkę na dobre” odpowiedziała w roli.

## Rozstrzygnięcia bez pytań (do słowa MG)

### Model danych i podział rdzeń / system

- **„Inny token sterowany modelem” to ogólny mechanizm, pies jest pierwszym gatunkiem.** Rdzeń VTT
  zna towarzysza-zwierzę: gatunek, charakter, słownik dźwięków i mowy ciała gatunku, rodzaj czatu
  `animal`, dymek, rozkazy, chodzenie za właścicielem i przełącznik trybu. CP RED zna kartę psa
  (Cechy, Kły, Umiejętności), wpis i cenę, Test rozkazu, Percepcję węchem i blokady (chrom, broń,
  pancerz, Sieć). Rdzeń nie importuje niczego z `systems/cpred` — liczby dostaje przez ten sam
  interfejs systemu co reszta mechaniki.
- **Mózg psa to profil bota typu `companion`, zakładany automatycznie przy zakupie**
  (`BotProfileData.animal = { species: 'dog', temperament }`, `controllerUserId` = właściciel,
  `characterId` = karta psa). Dzięki temu pies dostaje bez nowego kodu: bramę AI (`campaignAi`),
  kolejkę „jedna tura bota naraz”, ślad decyzji u MG (`bot:action-trace`), dziennik
  `bot-decisions.jsonl` i miejsce w drużynie (`combatantInParty`). MG widzi go na liście botów,
  może go zatrzymać, poprawić charakter i dać mu lekcję. Profil nie ma persony mówiącej — prompt
  składa `compileAnimalPrompt` (gatunek, imię, charakter, sytuacja).
- **Tryb gracza „✋ Ręcznie / 🧠 AI” to `autonomy`** `controlled` / `auto`; przełącza właściciel
  (i MG) w belce i na karcie psa. `proposal` nie jest dostępne dla zwierząt (MG chciał, żeby tura
  ruszała sama).
- **Karta psa:** pole `CpredCharacterData.creature` (`kind: 'animal'`, `species: 'dog'`,
  `temperament`, `order`) w JSON-ie karty, **bez migracji**. `order` (bieżący rozkaz) żyje na
  karcie, więc przeżywa restart serwera.
- **Bez migracji w całym etapie**: karta i profil to JSON, rodzaj czatu to napis.

### Model nigdy nie pisze tekstu psa

- Decyzja psa to **JSON z samymi enumami** pod gramatyką (`json_schema`; Basalt wymusza schemat
  domyślnie — `GRAMMAR_DEFAULT = True` w `serve/config.py` 0.7.3): `action` (`follow`, `stay`,
  `approach`, `bite`, `retreat`, `guard`, `sniff`), `target` (enum: `none`, `owner` i figury, które
  pies widzi albo czuje), `sound` (`none`, `bark`, `bark_loud`, `growl`, `growl_low`, `whine`,
  `yelp`, `howl`), `body` (`none`, `wag`, `hackles`, `ears_back`, `teeth`, `sniff_air`,
  `tail_tucked`, `crouch`).
- **Wiersz czatu i dymek składa kod ze słownika gatunku** (`shared/creatures/dog.ts`):
  „Hau! Hau!”, „HAU! HAU! HAU!”, „Wrrr…”, „_warczy nisko_”, „_skomli_”, „_skowyczy z bólu_”,
  „_wyje_”; mowa ciała kursywą („_jeży sierść_”, „_kładzie uszy po sobie_”, „_szczerzy kły_”…),
  w kilku wariantach na dźwięk, losowanych RNG serwera. Polszczyzna psa nie zależy więc od modelu.
- **Rozkaz zdany wykonuje kod, nie model.** Lekcja z pomiaru (11.12): Qwen3.8-27B na „Reks, bierz
  go!” ze zdanym Testem wybrał „guard” i skowyt. Model decyduje wyłącznie tam, gdzie pies ma wolną
  wolę: brak rozkazu na tę sytuację, rozkaz niezdany (`obeys: false`), reakcja na bodziec (obcy,
  zapach, ból). Dźwięk i mowę ciała wybiera model zawsze (bez AI — domyślne dla akcji
  i charakteru).

### Rozkazy

- **Dwie drogi, jak w 20a:** czat — wiersz właściciela zaczynający się od imienia psa („Reks, do
  nogi!”), rozpoznawany wąskim detektorem `shared/creatures/commands.ts` (do nogi / za mną; zostań,
  siad, waruj; pilnuj; bierz go, bierz, atakuj; puść, zostaw; szukaj; cicho; wolny, luz) — oraz
  **wiersz „Rozkaz” w lewej belce** (ścieżka pewna, ikony). „Bierz go” z belki prosi o wskazanie
  figury; z czatu cel to figura zaznaczona przez właściciela albo ostatnio przez niego atakowana,
  a gdy takiej nie ma — model wybiera z figur, które pies widzi.
- **Rozkazy przyjmuje tylko od właściciela** (i od MG). Cudze „Reks, bierz go!” pies ignoruje.
- **Rozkaz trwa** (`creature.order`), aż przyjdzie inny; „wolny” zdejmuje go.
- **Test w walce:** rozkaz w trwającej walce wystawia właścicielowi wezwanie do Testu INT + Opieka
  nad zwierzętami (kubek, droga wezwań z 32/46b, rozliczenie w `character-rolls.ts`), PT 13,
  PT 15, gdy pies jest Poważnie Ranny (propozycja). Jeden Test rozkazu na rundę. Do rzutu pies
  działa według poprzedniego rozkazu; porażka = do następnego rozkazu `obeys: false`.

### Tura psa w walce (tryb AI)

- **`runTurnStart` → `runAnimalTurn`** (wzór `runBotCombatTurn`, ta sama kolejka): po ~1 s na
  „⏸ Wstrzymaj” (właściciel i MG) pies gra turę i **sam ją kończy** (`combat:next`). Wstrzymana tura
  czeka na rękę właściciela jak w trybie ręcznym.
- **Pies działa ręką właściciela, nie MG.** Bot z 20b rusza się kontem MG, które `movement.ts`
  zwalnia z blokad (pułapka w `boty`); pies idzie przez `token:move` / `attack:roll` z prawami
  gracza, więc ściany, mgła, budżet metrów i Akcji pilnują go same.
- **Rzuty psa w trybie AI rzuca serwer** (atak Kłami, obrażenia, Unik) — jak u NPC-a; w trybie
  ręcznym — kubek właściciela, jak każda jego figura.
- **Odruch bez AI** (gateway padł, brama zamknięta, odpowiedź po limicie): pies wykonuje bieżący
  rozkaz regułą — gryzie cel, gdy stoi obok, podchodzi, gdy nie; bez rozkazu zostaje i warczy;
  bez rozkazu gryzie tylko tego, kto zaatakował jego albo właściciela. Właściciel dostaje notkę
  „Reks działa odruchowo — AI niedostępne”; stół nie czeka.
- **Właściciel poza sesją** → pies jest zwykłą figurą bez gracza (prowadzi go MG).

### Poza walką (tryb AI)

- **Za właścicielem — kod, bez modelu.** Po wylądowaniu marszu właściciela (`token:move`), gdy
  pies stoi dalej niż 2 m, serwer planuje mu marsz na wolne pole tuż za właścicielem (`planWalk`
  po terenie, który pies zna; `canStep` przyjmuje środki pól — pułapka w `boty`). Rozkazy
  „zostań” i „pilnuj” to wyłączają.
- **Obcy — model wybiera reakcję.** Nowa figura spoza drużyny w polu widzenia psa (widoczność per
  figura z 18a) → raz na figurę i scenę, nie częściej niż co 30 s na psa: decyzja z `action`
  ∈ {`stay`, `approach`, `retreat` (za właściciela), `follow`} plus dźwięk i mowa ciała. Pies wie
  tylko to, co widać: dystans, czy figura idzie do właściciela, czy kogoś zaatakowała. **Postawy
  zna** (decyzja MG 12.12; pierwotnie nie znał — tajemnica MG, ale kolor postawy stół widzi od 26.11).
- **Węch.** Ukryta figura (`Token.hidden` z kartą albo `spotDv`, skradający się NPC) w zasięgu
  6 m drogi (planer; przez ścianę nie) → raz na figurę na scenę Test Percepcji psa (+2 za węch,
  zasada domowa) przeciw Skradaniu albo `spotDv`, rzut ukryty (`gmroll`). Sukces: pies obraca się
  w jej stronę i warczy (wiersz `animal` + dymek); figura zostaje ukryta (`sightings.users` bez
  zmian) — co z tym zrobić, decyduje gracz (np. własny Test Percepcji). Działa też w walce.

### Głos, czat, dymek

- **Wiersz „Głos” w lewej belce** (od 13.12 tylko u MG, gracz głosem psa nie steruje) przy figurze psa: trzy ikony (Szczeknij, Warknij, Zaskowycz)
  i rozwijana mowa ciała; `animal:voice { sound, body }` — serwer **nie przyjmuje tekstu**, składa
  wiersz ze słownika. Działa w obu trybach (właściciel może „przekrzyczeć” AI). `/jako` za psa
  i zwykły czat jako pies są zablokowane.
- **Rodzaj czatu `animal`** — jawny dla sceny jak `say` (szczekanie słychać, nawet gdy psa nie
  widać), podpis imieniem i portretem psa, mowa ciała kursywą.
- **Dymek nad figurą** (~3 s, Pixi) — rysuje go tylko ten, kto widzi figurę psa.
- **Wiersz „Sterowanie”** (✋ Ręcznie / 🧠 AI) i bieżący rozkaz z celem stoją w belce osobnym
  wierszem stanu (nie w Akcjach — `vtt_hud_frameless_direction`).

### Karta psa i blokady (CP RED)

- **Statystyki** (propozycja do bramki MG, zasada domowa w `decyzje-i-uproszczenia.md`):

  | Cecha       | INT | REF | ZW  | TECH | FAJ | WOLA | SZ  | RUCH | BC  | EMP |
  | ----------- | --- | --- | --- | ---- | --- | ---- | --- | ---- | --- | --- |
  | Pies bojowy | 2   | 6   | 7   | 0    | 5   | 4    | 0   | 8    | 5   | 3   |

  PW wydrukowane w `statBlock` (25), bez pancerza. Umiejętności (id z `skills.json`): Percepcja 6
  (`perception`), Tropienie 6 (`tracking`), Bijatyka 6 (`brawling`), Unik 6 (`evasion`), Atletyka 6
  (`athletics`), Skradanie się 4 (`stealth`), Wytrwałość 4 (`endurance`), Koncentracja 2
  (`concentration`). **Kły** — wiersz broni natywnej na Bijatyce, 2k6, ROF 1, połowa pancerza jak
  broń biała (od 12.12 **pancerz ominięty w całości**, decyzja MG). Szczęście 0, więc kubek nie proponuje żetonów. Unik przed kulami dalej wymaga
  REF 8+ (rozdział 10, „Przeprowadzanie ataków w walce dystansowej”) — pies z REF 6 unika tylko
  ciosów.

- **Blokady na serwerze** (kody odmowy, zdania po polsku): chrom (`chrome:offer`, `chrome:operate`,
  zakup chromu „do” psa w Kompendium — `ANIMAL_NO_CHROME`), broń i pancerz (tylko Kły; nie do
  zdjęcia, przekazania ani łupu), Wyposażenie (pies nic nie nosi w tej wersji), Sieć, fotel
  kierowcy (pasażer — tak), awanse za PD, kreator postaci.
- **Leczenie** jak każdej figury (Pierwsza pomoc, Medycyna, Test Przeżywalności) — weterynarii CP
  RED nie zna, więc zasada domowa: te same Testy.

### Zakup

- **Wpis „Pies bojowy”** na nowej półce Kompendium „Zwierzęta” — wpis domowy w kodzie
  (`shared/systems/cpred/animals.ts`, wzór Farmaceutyków `CPRED_PHARMA_COMPENDIUM_FILE`), cena
  **10 000 ed** (Superluksusowe, decyzja MG 11.12). Kupuje się go jak auto: **`animal:buy`** wzorem
  `vehicle:buy` (portfel karty, `refuseInCombat`, `requireCatalogPurchase` albo lada handlarza
  z asortymentem „Zwierzęta”).
- **Zakup zakłada** kartę psa (właściciel = gracz), profil mózgu i figurę na wolnym polu obok figury
  kupującego na aktywnej scenie (bez niej — karta czeka w „Postaciach”). Od razu otwiera się okno
  „Nowy pies”: imię i charakter — **czujny**, **agresywny**, **lękliwy**, **przylepny** (wpływa na
  prompt i domyślne dźwięki, nie na liczby).
- **Jeden pies na postać** w tej wersji (obciążenie AI i belki).

## Podetapy

### 83a — Basalt jako silnik całego VTT

- [x] Basalt 0.7.3 (`windows-x64`) w `C:/AI/llm/basalt/basalt-v0.7.3-windows-x64/`, paczka
      `C:/AI/llm/models/basalt/Qwen4-35B-A3B-NVFP4.basalt` (SHA-256 zgodny z HF), biblioteki CUDA 13
      (`cudart64_13.dll`, `cublas64_13.dll`, `cublasLt64_13.dll`) **obok `basalt.exe`**, `.venv`
      z `requirements.txt` w katalogu wydania, konfiguracja pomiaru `C:/AI/llm/basalt/vtt-direct.json`
      (zrobione 11.12 przy pomiarze)
- [x] gateway: `GATEWAY_ENGINE=basalt|llama` na czas przejścia; nadzór procesu
      `basalt.exe serve --config vtt.json` (kv `int8`, kontekst 32 768, `ple-io direct`,
      `vram-reserve-mib`), gotowość z pola `loaded` w `/health`, restart po padzie
      (11.12: konfigurację pisze gateway do `ai-gateway/.basalt/vtt.json`, drzewo procesów
      zamyka `taskkill /T`, wczytywanie nie liczy się jako awaria do 180 s; doszedł
      `script-filter: auto` — Qwen4 wstawił chiński znak w odpowiedź asystenta MG)
- [x] gateway: budżet myślenia `reasoning_budget_tokens` (nazwa Basalta) obok obecnych pól;
      wyłączenie myślenia bez zmian (Basalt czyta `reasoning_budget: 0`
      i `chat_template_kwargs.enable_thinking`); `/tokenize` i `/props` sprawdzone na kształt
- [x] próbkowanie NPC-ów pod Qwen4 (z pomiaru: temp. 0,6, `top_p` 0,8, `top_k` 20,
      `presence_penalty` 1,5 — anglicyzmy prawie znikają); domyślne gatewaya i
      `defaultBotGeneration` przestawione razem, `presence_penalty` przepuszczane przez gateway
      (11.12: tylko dla wypowiedzi NPC-a, nie dla JSON-a i zasad; porównanie czterech wariantów
      po trzy ziarna — jedynie kara 1,5 nie mówiła za postać gracza; migracja danych
      `20261211110000_bot_npc_temperature` przestawiła boty z 0,85 na 0,6 — decyzja MG)
- [x] **budżet RAM**: Basalt bierze ~13,6 GB, a PC ma 32 GB. Zmierzyć pełne E2E (trzy
      przeglądarki, serwer dev) przy działającym Basalcie. Pułapka `boty`: przy < 1 GB wolnego
      Claude Code ubijał procesy w tle. Dźwignie: `vram-reserve-mib` niżej (więcej ekspertów na
      karcie), mniejszy kontekst, większy plik stronicowania (commit), `--resident-budget-gib`
      (11.12: bez limitu Basalt wziął 13,1 GB na ekspertów, suita zeszła do ~1 GB wolnego
      i straciła instancję; `resident-budget-gib` 8 — wszystkie eksperci spoza karty, to samo
      tempo — zestaw roboczy 15,5 → 11,6 GB; wynik pełnej suity w notatce sesji)
- [x] testy pytest (atrapa silnika: oba kształty `/health`), `uv run ruff check .`
      (`tests/test_engine.py`, 10 testów; `conftest.py` wyłącza `.env`)
- [x] polszczyzna: rozmowy NPC-ów na Basalcie — **przyjęta przez MG 12.12** (pytanie na starcie 83f)
- [x] E2E `@llm` na Basalcie — wszystkie zielone 12.12: 3.14, 4.4, 6.2, 6.7b, 6.7d, 6.7e, 46c.9, dwa
      z `t8c-narracja`, pies (`t83-pies-ai`), a w sesji zaległości **5.6 i 5.10** (`t5b` 27/27). Łańcuch
      szedł odcinkami z punktów kontrolnych, nie jednym przebiegiem całej suity
- [x] **bramka MG — przyjęta 12.12** („Przyjmuję Basalta”). Projekt: MG czyta wypowiedzi NPC-ów z Basalta (pomiar + sesja próbna) i decyduje.
      Jeśli polszczyzny nie przyjmie, zostaje llama-server z 27B, a pies i tak działa: schemat
      decyzji, odruch i słownik dźwięków nie zależą od silnika
- [x] dokumenty: `CLAUDE.md` (wiersz LLM w stosie, budżet VRAM **i RAM**), `00-przeglad.md`
      („Ryzyka”), `ai-gateway/README.md` (pomiary z tego pliku), umowy i pułapki `boty`
- [x] **na koniec, po bramce** (decyzja MG 11.12 „stary można skasować”, potwierdzona i wykonana 12.12):
      `C:/AI/llm/models/Qwen3.8-27B-UD-Q3_K_XL.gguf` i `C:/AI/llm/llama-prism/`. Biblioteki CUDA
      są już skopiowane obok `basalt.exe`

**Portrety psów (zlecenie MG z 11.12, przy 83a).** Owczarki niemieckie z
`C:/AI/materialy/avatary/nowe/` to Avatar 56 i 57 zestawu przykładowego, **tylko MG**, z kadrem
łba z uszami. Dostaje je pula **każdej** kampanii, także istniejącej (decyzja MG): wiersz
manifestu ma `wave: 1`, a start serwera dokłada fale, których kampania nie miała
(`Campaign.samplePortraitsWave`, migracja `20261211100000_campaign_sample_portrait_wave`) — po
nazwie, więc portret z kosza albo z paczki nie wraca drugi raz. W 83c portret psa gracza
przypisuje serwer albo MG (gracz puli „tylko MG” nie widzi). Przy 83b MG potwierdził, że to są
te portrety psów (Avatar 56 na białym tle, 57 na czarnym) — nic nowego nie doszło.

### 83b — Pies w zasadach (`shared`) — ✅ 11.12

- [x] `creature` na karcie (normalizacja, walidacja), wiersz Kłów, statystyki psa
      (`systems/cpred/animals.ts`, karta nowego psa `animalsheet.ts`; normalizacja zdejmuje
      zwierzęciu pancerz, chrom, Wyposażenie, dek i ręce, Kły `natural.fangs` zamiast pięści)
- [x] wpis „Pies bojowy”, półka „Zwierzęta”, cena (kategoria Kompendium `animal`,
      `CPRED_ANIMAL_COMPENDIUM_FILE`, mnożnik cennika 1 → 10 000 ed; serwer dołoży plik i klient
      pokaże półkę w 83c — do tego czasu klient ją chowa)
- [x] słownik dźwięków i mowy ciała psa, skład wiersza, detektor rozkazów (rdzeń
      `shared/creatures/`: `species.ts`, `voice.ts` zamiast `dog.ts` — słownik jest per gatunek,
      `commands.ts`, `reflex.ts`)
- [x] Test rozkazu (PT, jeden na rundę), Percepcja węchem (+2, zasięg), odruch bez AI
      (czysta funkcja: rozkaz + sytuacja → akcja) — drugi rozkaz w tej samej rundzie bierze
      wynik pierwszego Testu (`cpredCommandGate` → `settled`)
- [x] reguły blokad (chrom, broń, pancerz, Wyposażenie, Sieć, kierownica; też PD, kreator, mowa)
      — `cpredAnimalRefusal` i kody `ANIMAL_*`; serwer wpina je w 83c
- [x] testy vitest (`creatures/creatures.test.ts` 37, `animals.test.ts` 22); **bramka MG** na
      liczbach — przyjęte 11.12 „tak, jak w projekcie” (statystyki, Kły, PT 13 / 15, węch 6 m i +2)

### 83c — Pies na stole, tryb „Ręcznie”

**Decyzje MG z 11.12 (pytania na starcie 83c):** portret psa **przypisuje MG** (pies startuje
z glifem, gracz puli „tylko MG” nie widzi); karta psa **uproszczona** — chowa Cyborgizacje,
Ekwipunek poza Kłami, Rolę, Sieć i PD; **imię zmienia gracz** (jak u swojej postaci),
**charakter tylko MG**; wiersz „Głos” w belce — **trzy ikony** (Szczeknij, Warknij, Zaskomlij)
**i jedno rozwijane menu** z resztą dźwięków i mową ciała. **83c podzielony na dwa podetapy**
(MG 11.12): 83c1 serwer, 83c2 klient.

**Poziom psa (MG 11.12, przy 83c1):** zostaje **4 (Czarny rynek)** z ceny — gracz kupi psa
w Kompendium przy odblokowanym poziomie 4, u lady decyduje poziom „Zwierzęta” hodowcy.

#### 83c1 — serwer i `shared` — ✅ 11.12

- [x] serwer: `animal:buy` (Kompendium i lada), karta + figura; imię i charakter w żądaniu
      (`realtime/animals.ts`; jeden pies na postać — `creature.ownerCharacterId`; figura obok
      kupującego na aktywnej scenie, bez niej `tokenId: null`; lada — kategoria asortymentu
      `animal` na życzenie MG, `MerchantView.animals`; plik Kompendium psa także obok próbki)
- [x] serwer: blokady z 83b na ścieżkach chromu, ekwipunku, łupu, handlu, Sieci, foteli
      (`realtime/animal-guard.ts`; lista ścieżek — umowa na górze `postac`; łata karty: `creature`
      `FORBIDDEN` dla wszystkich, broń / pancerz / Wyposażenie / chrom / dek — `ANIMAL_*` także MG)
- [x] serwer: `animal:voice` → wiersz `animal`; `/jako` za psa zablokowane (sito 1 s
      `TOO_FAST`, leżący pies milczy `ANIMAL_SILENT`, tylko przy stole); `animal:temperament` MG
- [x] pies nie jest „postacią gracza”: podpis `say` i relacje botów (`speakingCharacter`), PD
      „wszystkim”, lista handlu (`characterDataIsCreature`); z drużyną na nową scenę idzie
- [x] testy dymne serwera (`animals.test.ts` 7, macierz izolacji kampanii), `shared` (+6)

#### 83c2 — klient — ✅ 11.12

**Decyzje MG z 11.12 (pytania na starcie 83c2):** wiersz „Sterowanie” (✋ Ręcznie / 🧠 AI)
**chowa się do 83d** — dochodzi razem z działającym AI, bez martwego przycisku; imię
i charakter wybiera się w **oknie „Nowy pies” po „Kup”** (nie polami na karcie oferty).

- [x] klient: półka „Zwierzęta” (zdjęte ukrycie z 83b; gracz widzi ją przy sklepie od poziomu 4
      — pies ma poziom Czarnego rynku), okno „Nowy pies” przed „Zapłać” (Kompendium i lada
      hodowcy — `AnimalOffer.tsx`, sekcja „Hodowla — zwierzęta” w `MerchantPane`), wiersz czatu
      `animal` (`AnimalRow`), dymek nad figurą (`map/CreatureBubbles.ts`, tylko świeży wiersz
      i tylko u tego, kto ma figurę psa)
- [x] klient: wiersz belki „Głos” (`HudAnimal.tsx`: Szczeknij, Warknij, Zaskomlij + łapa
      z resztą dźwięków i mową ciała; ikony game-icons z atrybucją); „Sterowanie” → 83d
      (decyzja MG wyżej)
- [x] klient: uproszczona karta psa (`AnimalPage` w `CharacterSheet.tsx` — portret tylko od MG
      z puli NPC, imię gracz, charakter MG przez `animal:temperament`, PW, Cechy, osiem
      Umiejętności, Kły); Kły z własną sylwetką `fangs` na kaflu belki; oględziny
      w **Firefoksie** (gracz) i Chromium (MG) na instancji E2E
- [x] klient: zdania po polsku dla kodów `ANIMAL_*`, `NOT_AN_ANIMAL`, `BAD_NAME`, `TOO_FAST`
      (`animalRefusalText` w funkcjach błędów ścieżek z blokadą psa); „moja postać” bez psa
      (`creature-cards.ts`: domyślna figura belki, kadr sceny, plakat „Poza sceną”, strona
      wymiany, kupujący w Kompendium, Poradnik chromu); w „Postaciach” pies to „Pies · charakter”

### 83d — Mózg psa w walce — ✅ 12.12

**Decyzje MG z 12.12 (pytania na starcie 83d):** z własnej woli (bez rozkazu albo po niezdanym
Teście) pies gryzie **tylko tego, kto w tej walce zaatakował jego albo pana**, drużyny nigdy;
**„Cicho” i „Wolny” bez Testu** także w walce, pozostałe sześć z Testem; świeży i stary pies
startuje w trybie **„Ręcznie”**; drugi tryb nazywa się **„Samodzielnie”** — skrót „AI” psuje
imersję, więc gracz nie widzi go nigdzie przy psie; **5 s** na „⏸ Wstrzymaj” przed ruchem psa
(projekt miał ~1 s); **rozkaz MG w walce też wymaga Testu właściciela**.

- [x] wiersz belki „Sterowanie” (✋ Ręcznie / 🐾 Samodzielnie) i przełącznik na karcie psa
      (`HudAnimalOrders.tsx`, `animal:mode`)
- [x] profil zwierzęcia (`BotProfileData.animal`), `compileAnimalPrompt`, schemat decyzji
      (`shared/creatures/brain.ts`; profil zakłada i synchronizuje serwer — `animal-brain.ts`)
- [x] rozkazy z czatu (detektor) i z wiersza „Rozkaz” w belce; Test kubkiem w walce
      (`animal-orders.ts`; „Bierz go” z belki czeka na klik w figurę, z czatu bierze cel pana
      albo figurę, którą pan ostatnio atakował)
- [x] `runAnimalTurn` z `runTurnStart`, „⏸ Wstrzymaj”, koniec tury przez psa; ręka właściciela
      (`animal-turn.ts`, `animal-senses.ts`, szew `animal-hooks.ts`; jest też „▶ Dalej”)
- [x] odruch bez AI z notką; ślad MG z menu figur, rozkazem i wynikiem Testu (gracz: „Reks działa
      odruchowo.”, powód zna tylko MG)
- [x] testy serwera z wymuszoną złą odpowiedzią modelu (`animal-brain.test.ts`, 16), `shared`
      (`creatures/brain.test.ts`), klient (`animal-orders.test.ts`)

**Odstępstwa od projektu:** (1) tryb trzyma **karta** (`creature.mode`), a `autonomy` profilu jest
jego kopią — gracz nie dostaje profili botów, więc przełącznik czytany z profilu byłby mu
niewidoczny; (2) „Wstrzymaj” dostało parę „Dalej”, żeby w te 5 s dało się wydać rozkaz i puścić
psa; (3) obrażenia Kłów rzuca serwer dopiero po odpowiedzi obrońcy (`attack.autoDamage`).
**Model na żywo (Basalt, 12.12):** 8 sytuacji × 4 — 32/32 poprawne, ~0,1 s na decyzję: lękliwy
cofa się i skomli, napastnika gryzie, obcego, który nie atakował, tylko obwarkuje.

### 83e — Mózg psa poza walką — ✅ 12.12

**Decyzje MG z 12.12 (pytania na starcie 83e):** „Bierz go” poza walką — **dobiega i gryzie od
razu** (ugryzienie zakłada starcie, etap 82); gdy pan **się skrada**, pies **czeka na miejscu**
i milczy wobec obcych; pies **tylko węszy** — zwykłej Percepcji w drodze przeciw ukrytym figurom nie
rzuca w żadnym trybie; pies **zna postawy** figur (gracze widzą ich kolor od 26.11); **rusza
w trakcie marszu** pana; „Pilnuj” poza walką **pilnuje miejsca**; „Szukaj” daje **jedną dodatkową
próbę** węchu na kryjówkę; gracz widzi **tylko zachowanie psa**, bez paska.

- [x] za właścicielem (w trakcie marszu, „zostań” i „pilnuj” wyłączają; `animal-roam.ts`)
- [x] obcy w polu widzenia psa (raz na figurę i scenę, przerwa 30 s; `animal-alert.ts`,
      `shared/creatures/peace.ts`)
- [x] węch: Test ukryty, obrót i warknięcie bez odsłonięcia (w obu trybach, także w walce)
- [x] rozkazy poza walką wykonywane od razu („Bierz go”, „Szukaj”, „Do nogi”, „Zostań”…)
- [x] testy serwera (`animal-peace.test.ts`, 18), `shared` (`creatures/peace.test.ts`, 10)

**Odstępstwa od projektu:** (1) pies rusza w trakcie marszu pana, nie po lądowaniu; (2) zna postawy,
więc o reakcji na Wroga i Przyjaznego decyduje odruch, a model ocenia tylko Neutralnego; (3) nie
liczy, „czy figura idzie do właściciela”; (4) głos przy zapachu wybiera kod, nie model — warknięcie to
jedyny znak dla gracza, więc nie może wypaść „none”; (5) wynik węchu idzie do MG wierszem
`gmaction`, jak Percepcja w drodze, nie kartą `gmroll`. **Model na żywo (Basalt, 12.12):** cztery
charaktery × cztery sytuacje × 4 — 64/64 poprawne, ~0,1 s na decyzję.

### 83f — E2E, rozegranie, dokumenty — ✅ 12.12

**Decyzje MG z 12.12 (pytania na starcie 83f):** **Basalt przyjęty** (bramka 83a); w tej sesji psy
i testy `@llm`, a pełna suita po domknięciu 84e; rozegranie na „Kryjówce Maelstromu”.

- [x] E2E `55-towarzysze/t83-pies-reka` (5, `@szybkie`: półka i „Nowy pies”, karta, blokady, „Głos”
      z dymkiem, tura ręką) i `t83-pies-ai` (5 `@szybkie` na atrapie: rozkaz z czatu i z belki, cudzy
      rozkaz, za panem, Test oblany i zdany, „Wstrzymaj / Dalej” myszą, odruch; 1 `@llm` na żywym
      silniku) — 11/11 dwa razy z rzędu; fixture `pies.ts`, atrapa z `replyTo`
- [x] rozegranie w przeglądarce: Marek z Reksem w **Firefoksie**, MG w Chromium, „Kryjówka
      Maelstromu”, żywy Basalt — zakup, za panem, reakcje na obcych, „siad” i „do nogi” z czatu,
      „Bierz go” na Bolca → ugryzienie → starcie → tura psa sama; decyzje 0,3–0,9 s, bez odruchów
- [x] dokumenty: umowy `boty`, `postac`, `mapa`, pułapki `testy`, `POMYSLY.md`; decyzje psa stały
      w `decyzje-i-uproszczenia.md` od 83b–83e

**Znalezione i naprawione przy 83f:** (1) figura psa nie szła za nowym imieniem z karty; (2) klik
w pana łapał grot psa przy nodze i zamiast wziąć pana prowadził psa — układ domyślny od 83e;
(3) Basalt stawał na 5–50 s przy ciasnym RAM-ie (przeglądarki + RAG) — domyślna rezerwa VRAM 700 → 1800
(pomiary: `ai-gateway/README.md`). **Nieoglądane w 83f:** węch w przeglądarce (czujkę zauważył
wcześniej sam Kowal; oglądany w 83e, testy serwera są).

## Poza zakresem (do `POMYSLY.md`)

- Inne gatunki i inne „mówiące” figury sterowane modelem (dron, najemnik) — mechanizm jest gotowy,
  gatunek to słownik i karta.
- Kamizelka kuloodporna dla psa, utrzymanie (karma, styl życia), tresura za PD, sprzedaż psa.
- Pies niosący przedmioty, aportowanie, przeszukiwanie ciał.
- Pies prowadzony przez MG (NPC-owy pies stróżujący) w trybie AI — dziś MG prowadzi go ręką.

## Kryteria ukończenia

- Wszystkie boty VTT działają na Basalcie (Qwen4-35B-A3B NVFP4): E2E `@llm` zielone, polszczyzna
  NPC-ów przyjęta przez MG na bramce 83a, VRAM i RAM w budżecie zapisanym w `CLAUDE.md`, stary
  model skasowany. Jeśli MG na bramce zostanie przy llama-server, ten punkt zamyka jego decyzja
  zapisana w `POSTEP.md`.
- Gracz kupuje psa, nazywa go i wybiera charakter; psa nie da się uzbroić, opancerzyć ani
  schromować.
- Tryb ręczny: gracz prowadzi psa jak własną figurę (ruch, Kły, własna tura), szczeka, warczy
  i skomli z belki — wiersz czatu i dymek, nigdy tekst.
- Tryb AI: rozkaz z czatu i z belki działa; w walce wymaga Testu, porażka daje psa „po swojemu”;
  tura psa rusza sama; poza walką pies idzie za właścicielem, reaguje na obcych i wyczuwa ukrytych,
  nie odsłaniając ich.
- Bez AI pies działa odruchem i stół nie czeka.
- Testy `shared`, serwera i gatewaya, E2E `55-towarzysze` zielone; oglądane w Firefoksie.
