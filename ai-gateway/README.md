# AI Gateway

Usługa Python 3.12 + FastAPI spinająca lokalne AI dla VTT:

- **LLM** — od 11.12.2026 (etap 83a) **Qwen4-35B-A3B NVFP4 przez Basalt 0.7.3** (`C:/AI/llm/basalt/`), API zgodne z OpenAI i llama.cpp; silnik wybiera `GATEWAY_ENGINE` (`basalt` \| `llama`). Do 11.12 — Qwen3.8-27B (GGUF UD-Q3_K_XL) przez `llama-server` (build 10735 w `C:/AI/llm/llama-prism/`), a do 24.09.2026 Qwythos-9B-v2 Q8_0 (pomiary niżej zostają dla porównania),
- **RAG** — pamięć botów i wiedza z kompendium — **działa od etapu 19**.

Głosu tu nie ma: TTS (etap 12) i STT (etap 21) zostały wycofane 09.08.2026 — patrz
`docs/etapy/archiwum/wycofane/`.

Uruchamiana na PC z GPU (RTX 5070 Ti), nie na VPS. Serwer VTT łączy się z nią po HTTP; gdy gateway nie odpowiada, VTT działa normalnie, a funkcje botów są wyszarzone.

## Szybki start

```powershell
# jednorazowo: uv (menedżer środowiska i zależności Pythona)
winget install astral-sh.uv

cp ai-gateway/.env.example ai-gateway/.env   # i popraw ścieżki do silnika oraz modelu
pwsh ai-gateway/scripts/start-gateway.ps1    # ściąga Pythona 3.12, zależności i startuje wszystko
```

Skrypt uruchamia gateway, a ten sam startuje i nadzoruje silnik: przy `GATEWAY_ENGINE=basalt` — Basalta (o ile w `.env` są `GATEWAY_BASALT_BINARY` i `GATEWAY_BASALT_MODEL`; konfigurację `basalt serve --config` gateway pisze sam do `ai-gateway/.basalt/vtt.json`), przy `GATEWAY_ENGINE=llama` — `llama-server` (`GATEWAY_LLAMA_BINARY`, `GATEWAY_LLAMA_MODEL`). Zostaw ścieżki puste, jeśli wolisz odpalać silnik osobno — gateway wtedy tylko się do niego podłączy pod `GATEWAY_LLAMA_URL` (status `external`). **Powrót z Basalta na 27B to jedna linia: `GATEWAY_ENGINE=llama`** (póki GGUF leży na dysku).

Testy: `uv run pytest` (w katalogu `ai-gateway/`).

## Czego potrzebujesz na dysku

| Element   | Skąd                                                                                                                      | Domyślna ścieżka w `.env`                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Basalt    | wydanie 0.7.3 `windows-x64` (github `jesdga95/basalt`); **obok `basalt.exe`** biblioteki CUDA 13 (`cudart64_13.dll`, `cublas64_13.dll`, `cublasLt64_13.dll`), w katalogu wydania `.venv` z jego `requirements.txt` — `basalt serve` bierze go sam | `C:/AI/llm/basalt/basalt-v0.7.3-windows-x64/bin/basalt.exe` |
| Model     | Qwen4-35B-A3B NVFP4 (`.basalt`, 32 GiB na dysku, SHA-256 zgodny z HF) — wymaga karty Blackwell (sm_120)                      | `C:/AI/llm/models/basalt/Qwen4-35B-A3B-NVFP4.basalt` |
| llama.cpp | build 10735 (`842b18804`, CUDA 13.3) — tylko przy `GATEWAY_ENGINE=llama`; **starszy b10107 nie wystarczy**, patrz „Bloki `think`” | `C:/AI/llm/llama-prism/llama-server.exe`   |
| Model     | Qwen3.8-27B, kwantyzacja Unsloth Dynamic `UD-Q3_K_XL` → `Qwen3.8-27B-UD-Q3_K_XL.gguf` (13,1 GB) — tylko przy `llama`        | `C:/AI/llm/models/Qwen3.8-27B-UD-Q3_K_XL.gguf` |

**Wiersze `llama` z tabeli skasowano z dysku 12.12.2026** (decyzja MG po przyjęciu Basalta). `GATEWAY_ENGINE=llama` zadziała dopiero po ponownym pobraniu obu.

Wersję CUDA dobierz do sterownika (`nvidia-smi` → „CUDA UMD Version”). Wariant `-MTP-` modelu pomijamy — llama.cpp nie korzysta z głowicy multi-token prediction.

## API

| Endpoint                              | Opis                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                         | stan silnika (pole `llama`, nazwa z czasów samego llama-server) i jego rodzaj (`engine`), długość kolejki, VRAM (`nvidia-smi`), restarty                     |
| `POST /chat`                          | generacja ze strumieniowaniem SSE                                                                                                                               |
| `GET /rag/status`                     | model embeddingów, kolekcje, postęp indeksowania (etap 19a)                                                                                                     |
| `POST /rag/search`                    | wyszukiwanie hybrydowe → fragmenty z cytatem; `tags` i `visibility` filtrują uprawnieniami (19b); `collections` obejmuje kilka kolekcji jednym rankingiem (19c) |
| `POST /rag/index`                     | indeksowanie dokumentów przysłanych przez serwer VTT (baza wiedzy kampanii)                                                                                     |
| `POST /rag/index/rulebook`            | indeksowanie podręcznika i zrzutów PDF z **lokalnego dysku gatewaya** (w tle)                                                                                   |
| `POST /rag/forget`                    | zapomnienie wskazanych dokumentów (wpis skasowany w edytorze MG)                                                                                                |
| `GET /rag/collections/{name}/sources` | co kolekcja ma zaindeksowane — po tym poznaje się sieroty                                                                                                       |
| `DELETE /rag/collections/{name}`      | skasowanie kolekcji                                                                                                                                             |
| `POST /admin/restart`                 | ręczny restart silnika (diagnostyka; ustawienia z `.env` czyta tylko start gatewaya)                                                                            |

`POST /chat` przyjmuje `messages`, `purpose` (`npc` \| `gm_assistant` \| `test`), `bot_id`, `reasoning`, `max_tokens`, `temperature`, `top_p`, `top_k`, `presence_penalty`, `stop`, `seed`, `json_schema`. **Wypowiedź NPC-a** (`npc` bez schematu i myślenia) dostaje domyślnie `top_p` `GATEWAY_NPC_TOP_P` (0,8) i `presence_penalty` `GATEWAY_NPC_PRESENCE_PENALTY` (1,5) — pomiar Qwen4 niżej; reszta (`GATEWAY_DEFAULT_TOP_P`, kara 0). Odpowiada zdarzeniami SSE:

| Zdarzenie | Dane          | Kiedy                                            |
| --------- | ------------- | ------------------------------------------------ |
| `queue`   | `{position}`  | żądanie czeka w kolejce (pozycja maleje do 1)    |
| `start`   | `{reasoning}` | model zaczyna generować                          |
| `think`   | `{text}`      | fragment rozumowania — **tylko gdy `reasoning`** |
| `delta`   | `{text}`      | fragment odpowiedzi                              |
| `done`    | `{usage}`     | koniec + tokeny/s, czas, liczba tokenów          |
| `error`   | `{message}`   | błąd generacji                                   |

Nagłówek `X-API-Key` jest wymagany, gdy ustawisz `GATEWAY_API_KEY` (obowiązkowe po etapie 28 — gateway będzie osiągalny z VPS przez Tailscale). `GET /health` celowo zostaje bez klucza: serwer VTT odpytuje go cyklicznie, żeby pokazywać status botów.

## Bloki `think`

Model **domyślnie zawsze** otwiera odpowiedź blokiem rozumowania. Gateway steruje tym per żądanie:

- `reasoning: false` (domyślne dla `npc` i `test`) → `reasoning_budget: 0` + `chat_template_kwargs.enable_thinking = false`; blok think w ogóle nie powstaje,
- `reasoning: true` (domyślne dla `gm_assistant`) → budżet `GATEWAY_REASONING_BUDGET` tokenów na myślenie i wyższy limit odpowiedzi (`GATEWAY_REASONING_MAX_TOKENS`).

**Budżet myślenia egzekwuje `thinking_budget_tokens`, nie `reasoning_budget` (zmierzone 24.09.2026 na buildzie 10735).** Pole `reasoning_budget` w żądaniu llama-server przyjmuje bez błędu, ale pilnuje tylko 0 i −1. Qwen3.8-27B z samym `reasoning_budget: 300` przemyślał cały limit 1536 tokenów i oddał **pustą** odpowiedź po 30 s; z `thinking_budget_tokens: 300` — ~300 tokenów myślenia i pełną odpowiedź po 10,6 s. Gateway wysyła oba pola z tą samą wartością. Starszy build (b10107) ignoruje oba, więc ścieżka „pusta odpowiedź → powtórka bez rozumowania” w `realtime/rules.ts` zostaje.

Rozdzielenie budżetów jest konieczne: przy wspólnym limicie 400 tokenów model przemyślał całą pulę i zwrócił **pustą** odpowiedź. Rozumowanie nigdy nie trafia do `content` — llama-server wystawia je osobno (`--reasoning-format deepseek`), więc nie wycinamy go regexem.

Uwaga: model rozumuje po angielsku, nawet gdy odpowiada po polsku. To wyłącznie treść pod przyciskiem „Pokaż rozumowanie” w panelu MG.

## Pomiary Basalt 0.7.3 + Qwen4-35B-A3B NVFP4 (2026-12-11, etap 83, RTX 5070 Ti 16 GB, sterownik 621.40)

Pełny pomiar porównawczy z 27B i werdykt trzech twierdzeń MG: `docs/etapy/etap-83-pies-towarzysz-ai.md` („Pomiar silnika”). Skrypt: `scripts/bench-engine.py` (`--seed`, `--only npc,violence` od 83a) z promptami z `scripts/bench-prompts.ts`.

|                                      | llama-server b10735 + Qwen3.8-27B UD-Q3_K_XL | Basalt 0.7.3 + Qwen4-35B-A3B NVFP4, `ple-io direct`, KV int8, 32k |
| ------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------- |
| wczytanie                            | ~6 s                                         | 33 s na zimno, ~20 s z ciepłym cache dysku (19,6 GiB wag: 11,8 na karcie, 7,8 w RAM) |
| VRAM                                 | 15,7 / 16,3 GB                               | 15,1–15,2 / 16,3 GB                                               |
| RAM silnika                          | ~1,1 GB (`--load-mode none`)                 | **~11,6 GB** z limitem ekspertów 8 GiB (bez limitu 13,6–15,5 GB)  |
| generacja (600 tokenów prozy)        | 37 tok/s (karta pełna po brzegi)             | **~150 tok/s** (88 przy równoległych testach serwera na CPU)      |
| wypowiedź NPC-a                      | 1,2–8,5 s                                    | **0,6–1,5 s**                                                     |
| prompt                               | ~200 tok/s                                   | **5–11 tys. tok/s**                                               |
| decyzja JSON                         | 1,7–2,8 s                                    | **0,23–0,45 s**                                                   |

**Zacięcia przy ciasnym RAM-ie (12.12.2026, etap 83f).** Silnik, który obok siebie miał trzy przeglądarki E2E rysujące mapę i kości, potrafił nie oddać ani tokena przez 5–50 s — także na pytanie spoza VTT, przy karcie zajętej w ~10%. Warunkiem był wczytany do RAM-u `bge-m3` (pierwsze użycie RAG-u, ~2 GB procesu Pythona) i wolny RAM schodzący pod ~2 GB (minimum 585 MB). Pomiar: ten sam zestaw E2E na atrapie gatewaya, obok pytanie kontrolne wprost do :8080 co ~0,7 s.

| rezerwa VRAM | RAG w RAM-ie | przebiegi z zacięciem | najdłuższe | tok/s   |
| ------------ | ------------ | --------------------- | ---------- | ------- |
| 700          | nie          | 0 z 1                 | —          | 154–169 |
| 700          | tak          | **3 z 4**             | > 30 s     | 153–166 |
| 1800         | nie          | 0 z 1                 | —          | 147–163 |
| 1800         | tak          | **0 z 2**             | —          | 156–161 |

Stąd domyślne `GATEWAY_BASALT_VRAM_RESERVE_MIB` 1800 (do 12.12 — 700). Próba jest mała, a mechanizm nie jest wyjaśniony do końca: gdyby zacięcia wróciły, następną dźwignią jest mniejszy kontekst albo zamknięcie czegoś, co trzyma RAM. VTT to znosi — pies gra wtedy odruchem po 8 s, a NPC odpowiada później.

**Próbkowanie NPC-ów (83a).** Przy dawnym 0,85 / 0,95 / 40 Qwen4 wtrąca angielskie słowa i myli rodzaj. Porównanie na tych samych sześciu rozmowach NPC-ów, trzy ziarna na wariant (18 wypowiedzi): `temp` 0,6, `top_p` 0,8, `top_k` 20, `presence_penalty` 1,5 to **jedyny wariant bez wypowiedzi za cudzą postać** (prefiks „Lena:” — przy karze 0 / 0,5 / 1,0 zdarzał się 1–3 razy) i bez słów z listy anglicyzmów; potknięcia odmiany i pojedyncze anglicyzmy spoza listy („seriousznie”, „w air”) zostają. Stąd domyślne gatewaya dla wypowiedzi NPC-a i `defaultBotGeneration` 0,6 (migracja `20261211110000_bot_npc_temperature` przestawiła boty z dawną 0,85). Decyzje JSON, zasady i asystent MG kary nie dostają — psułaby powtarzalne klucze JSON-a i nazwy zasad.

**Filtr pisma (`GATEWAY_BASALT_SCRIPT_FILTER=auto`).** W pierwszym teście przez gateway Qwen4 wstawił chiński znak (`说`) w odpowiedź asystenta MG. `script-filter: auto` daje logit −10 pismom, których nie ma w prompcie (CJK, cyrylica…) — po włączeniu 0 z 6 takich odpowiedzi.

## Pomiary Qwen3.8-27B UD-Q3_K_XL (2026-09-24, RTX 5070 Ti 16 GB, build 10735, CUDA 13.3)

Generacja **~50 tok/s** (45–52), prompt processing **~1300–1600 tok/s**. Wczytanie modelu: ~5 s. VRAM przy kontekście 32 768: **15,5 / 16,3 GB** (z pulpitem, Chrome i Discordem na GPU — ~700 MB zapasu). Kontekst 64k wczytuje się, ale nie ma już zapasu; **zostajemy przy 32k**. Gdyby karta zaczęła się przelewać do pamięci współdzielonej (objaw: tok/s spada kilkukrotnie), pierwsze cięcie to `--cache-type-k q8_0 --cache-type-v q8_0`, drugie — kontekst 16k.

Czasy na żywym VTT (oględziny 24.09):

| Ścieżka                                            | Czas                     |
| -------------------------------------------------- | ------------------------ |
| wypowiedź NPC na czacie (60–110 tokenów)            | 1,8–4,6 s                |
| decyzja taktyczna bota (JSON)                      | 1,4–1,9 s; cała tura 3,4–6,6 s |
| pytanie o zasady z rozumowaniem (budżet 640)       | 5,7–21 s                 |
| streszczenie sesji, 2432 linie = 2 porcje          | 57,6 s                   |
| screamsheet                                        | 7,7 s                    |

**RAM, nie tylko VRAM (zmierzone 01.10, T6c).** llama-server tuż po starcie ma **~15,5 GB pamięci
prywatnej** w RAM-ie, choć wszystkie warstwy siedzą na GPU. Do tego build 10735 domyślnie trzyma
**do 8 GB bufora promptów** w RAM-ie (`--cache-ram 8192`). Przez długą sesję botów bufor rósł do
~21 GB prywatnej i razem z trzema przeglądarkami suity E2E zostawiał na 32-gigabajtowym PC poniżej
1 GB wolnego. Od 01.10 gateway podaje `--cache-ram` z `GATEWAY_LLAMA_CACHE_RAM_MB` (domyślnie 2048).

**`--load-mode` (zmierzone 03.10, build 10735, `--cache-ram 2048`, 32k, flash-attn).** Te ~15,5 GB to
w większości zmapowany plik GGUF: przy domyślnym `auto` (= mmap) llama-server trzyma go w pamięci
rezydentnej, choć wagi są już na GPU. Jedno uruchomienie na wariant, generacja 256 tokenów:

| `--load-mode`  | pamięć prywatna | zbiór roboczy | wolny RAM PC (32 GB) | tok/s (generacja / prompt) |
| -------------- | --------------- | ------------- | -------------------- | -------------------------- |
| auto (= mmap)  | 15,6 GB         | 12,2 GB       | 12,0 GB              | 52,1 / 160                 |
| mmap           | 15,6 GB         | 12,2 GB       | 12,1 GB              | 52,1 / 161                 |
| **none**       | 16,1 GB         | **1,1 GB**    | **23,2 GB**          | 52,1 / 165                 |
| dio            | 16,2 GB         | 1,1 GB        | 23,2 GB              | 52,1 / 169                 |

Pamięć prywatna to zobowiązanie (commit), nie rezydentna — przy `none` system jej nie trzyma w RAM-ie.
Start z pliku w pamięci podręcznej systemu: 3–5 s w każdym wariancie. Od 03.10 gateway podaje
`--load-mode` z `GATEWAY_LLAMA_LOAD_MODE` (domyślnie `none`; pusty = domyślne llama-server).

Polszczyzna jest wyraźnie lepsza niż w 9B, ale Q3 zostawia potknięcia odmiany („z mojej baru”, „zdołały odparta”) — przy stole to zadanie dla lekcji bota, nie dla kodu.

## Pomiary Qwythos-9B-v2 Q8_0 (2026-07-24, RTX 5070 Ti 16 GB, sterownik 610.62, llama.cpp b10107, CUDA 13.3) — poprzedni model

Generacja: **~80 tokenów/s** (76–83 w kilkunastu próbach), prompt processing **~1440 tok/s**. Wczytanie modelu: ~3,5 s. Typowa odpowiedź bota NPC (35–85 tokenów) wraca w **0,5–1,5 s** — z zapasem poniżej limitu 15 s z ankiety. Odpowiedź asystenta MG z rozumowaniem (848 tokenów łącznie): ~10,5 s.

VRAM (całkowite zajęcie karty; sam Windows z pulpitem zajmuje ~2,8 GB):

| Kontekst | Karta łącznie | Sam llama-server | Wolne   |
| -------- | ------------- | ---------------- | ------- |
| 16 384   | 11,7 GB       | ~8,7 GB          | ~4,5 GB |
| 32 768   | 12,3 GB       | ~9,2 GB          | ~4,0 GB |
| 65 536   | 13,3 GB       | ~10,3 GB         | ~3,0 GB |

KV cache jest zaskakująco tani — ~32 MB na 1000 tokenów kontekstu — bo model ma architekturę hybrydową (3:1 bloki Gated-DeltaNet SSM do bloków pełnej uwagi). Dzięki temu podniesienie kontekstu z 16k do 64k kosztuje tylko ~1,6 GB.

**Domyślny kontekst to 32 768** i po wycofaniu głosu (09.08.2026) te ~4,0 GB wolnego VRAM nie są już nikomu obiecane — embeddingi RAG liczą się na CPU, więc na karcie stoi wyłącznie llama-server. Gdyby przyszło dołożyć coś na GPU, kolejność cięć bez zmian: kontekst 16k → `--cache-type-k q8_0 --cache-type-v q8_0`.

## Mowa botów (etap 12) — wycofana 09.08.2026

Gateway syntezował wypowiedzi NPC-ów Piperem (CPU, 0 GB VRAM) i oddawał rytm ujawniania tekstu
liczony z alignmentu fonemów. Cały moduł został usunięty razem z decyzją o rezygnacji z głosu —
pomiary, wybór silnika i uzasadnienia są w historii gita oraz w
`docs/etapy/archiwum/wycofane/`. Zwolniona rezerwa VRAM wraca do puli opisanej wyżej.

## RAG — pamięć długoterminowa (etap 19a, zmierzone 2026-08-08)

Embeddingi liczą się **na CPU** przez `onnxruntime`: model na GPU zabrałby połowę rezerwy, która trzyma kontekst 32k przy życiu, a indeksowanie i tak jest jednorazowe. Zmierzone na żywym gatewayu: zajęcie VRAM w trakcie indeksowania **nie drgnęło** (12,5 GB przed i po, czyli sam llama-server z pulpitem).

### Wybór modelu

Oba kandydatury mają na HuggingFace gotowy eksport ONNX, więc `torch` nie był potrzebny. Zestaw: 10 pytań MG zadanych naturalną polszczyzną, oczekiwana strona podręcznika (`data/private/rag/bench-questions.json`, poza repo — próbka o tym samym kształcie w `data/public/rag/`). Skrypt: `uv run python scripts/bench-embeddings.py`.

| Tryb wyszukiwania         | bge-m3              | multilingual-e5-large |
| ------------------------- | ------------------- | --------------------- |
| same wektory              | 9/10 · MRR 0,900    | 10/10 · MRR 0,717     |
| sam pełny tekst (FTS5)    | 7/10 · MRR 0,415    | 7/10 · MRR 0,415      |
| hybryda 1,0 / 0,15        | 9/10 · MRR 0,783    | 9/10 · MRR 0,775      |
| **hybryda 1,0 / 0,30**    | **10/10 · 0,770**   | 9/10 · MRR 0,703      |
| hybryda 1,0 / 0,50        | 10/10 · MRR 0,770   | 9/10 · MRR 0,637      |
| hybryda 1,0 / 0,70        | 10/10 · MRR 0,595   | 9/10 · MRR 0,587      |
| indeksowanie (1264 frag.) | 409 s (3,1 frag./s) | 490 s (2,6 frag./s)   |
| zapytanie (mediana)       | 38 ms               | 36 ms                 |

**Wybrany: bge-m3, wagi 1,0 / 0,3.** Jako jedyny dochodzi do kompletu trafień, indeksuje o 20% szybciej i nie wymaga prefiksów `query:`/`passage:` (jeden sposób mniej, żeby się pomylić).

Trzy rzeczy widać w tabeli i warto o nich pamiętać:

- **Hybryda naprawdę dokłada trafienie** — bge-m3 sam z wektorów daje 9/10, dopiero pełny tekst dociąga pytanie, w którym liczy się nazwa własna zasady. Uzasadnienie decyzji z opisu etapu jest zmierzone, nie założone.
- **Za duża waga słów psuje kolejność.** Przy 0,7 trafień jest tyle samo co przy 0,3, ale właściwy fragment ląduje niżej w prompcie (MRR 0,595 vs 0,770). Dla modelu 9B to różnica między odpowiedzią z fragmentu 1 a z fragmentu 4.
- **Dla e5 hybryda pogarsza wynik** (10/10 → 9/10): fuzja potrafi wypchnąć z piątki trafienie, które miały same wektory. Wagi są zestrojone pod wybrany model i po jego zmianie trzeba je przemierzyć.

### Chunkowanie i magazyn

Podręcznik z etapu 13 (21 plików MD) daje **1264 fragmenty** po 300–600 tokenów liczonych tokenizerem modelu. Nagłówek zaczyna nowy fragment, tabela jedzie w całości, a pierwsza linia fragmentu to jego ścieżka („rozdział › sekcja (s. N)") — dzięki temu cytat bierze się z materiału, a FTS5 łapie nazwę sekcji tak samo jak słowa z akapitu.

**Nie ma tu sqlite-vec ani Chromy.** Przy 1264 fragmentach po 1024 wymiary cała kolekcja to macierz 5 MB, a kosinus „każdy z każdym" to jedno mnożenie — zmierzone **38 ms na całe zapytanie razem z embeddingiem pytania**. Indeks ANN kupowałby zero, a kosztował natywne rozszerzenie SQLite, którego `enable_load_extension` nie musi być dostępne w każdej instalacji Pythona.

Zmiana `GATEWAY_RAG_MODEL` unieważnia indeks (wektory dwóch modeli nie leżą w jednej przestrzeni): gateway wykrywa to, mówi o tym w `/rag/status`, a przy najbliższym indeksowaniu czyści kolekcje i buduje je od nowa.

### Płaski tekst i uprawnienia (etap 19b, zmierzone 2026-08-08)

Doszedł **drugi tryb chunkowania**: zrzuty PDF-a bez nagłówków (`chunk_plain_text`). Strony rozpoznaje po `=== page N ===`, skleja przeniesione wyrazy (`zauwa-` + `żymy`) i wyrzuca żywą paginę — linię powtórzoną na co najmniej połowie stron, bo taka trafiałaby we **wszystkie** zapytania o cokolwiek z tego dokumentu. Cytat schodzi tu do „tytuł, s. N", bo więcej z materiału nie da się uczciwie wyczytać.

Które pliki wchodzą, mówi `GATEWAY_RAG_TEXT_FILES` (pary `plik.txt|Tytuł`). Domyślnie tylko materiały polskie — FAQ i dwa DLC. Angielskie dodatki są świadomie poza: w wyszukiwaniu pełnotekstowym przebijałyby polskie akapity, a ich statbloki są spoza kanonu kampanii. Zmierzone: podręcznik + trzy zrzuty = **24 dokumenty, 1297 fragmentów, 367 s** indeksowania na CPU.

Uprawnienia botów są **filtrem SQL przed mnożeniem wektorów**, nie obcięciem wyników po fakcie: `visibility` siedzi w kolumnie `chunks`, tagi w indeksowanej tabeli `chunk_tags`, a `/rag/search` przyjmuje jedno i drugie. Kolekcja, do której bot nie ma prawa, nie kosztuje go ani jednego mnożenia.

Zmierzone na kolekcji kampanii (8 wpisów, `pnpm --filter @vtt/server exec tsx scripts/bot-context-budget.ts`):

| Co                                           | Ile                                   |
| -------------------------------------------- | ------------------------------------- |
| indeksowanie 8 wpisów bazy wiedzy            | 738 ms                                |
| wyszukiwanie dla bota (mediana z 5)          | 60 ms                                 |
| prompt bota: profil + 18 wypowiedzi historii | 1252 tok                              |
| ten sam prompt z 3 fragmentami               | 1677 tok (**+425**, ~142 na fragment) |
| cała tura (wyszukiwanie + generacja)         | mediana 0,62 s, najgorsza 1,14 s      |

Limit z etapu 11 to 20 s, więc RAG zjada z niego ~0,3%. Na żywej kampanii (`bot:trace`) wyszukiwanie mieści się w **33–51 ms** — kolekcja kampanii ma kilka fragmentów, więc kosztuje ją wyłącznie embedding pytania.

### Dziennik jako trzecia kolekcja (etap 19c)

Kolekcje są trzy: `rulebook` (asystent zasad), `campaign:<id>` (baza wiedzy) i `journal:<id>`
(streszczenia sesji). Bot czyta te, na które MG mu pozwolił — i czyta je **jednym zapytaniem**:
`/rag/search` przyjmuje `collections`, a `WHERE c.collection IN (…)` obejmuje je wszystkie przed
mnożeniem wektorów. Dwa osobne wyszukiwania dałyby dwa rankingi RRF, których pozycji nie ma jak
uczciwie zesłać (pozycja 1 w kolekcji o pięciu fragmentach nie znaczy tego samego co w kolekcji
o tysiącu), i drugi przebieg embeddera na CPU. Fragmenty z obu źródeł mają konkurować o te same
trzy miejsca w prompcie, a nie dostać po trzy każde.

Streszczanie sesji jest po stronie serwera VTT (`realtime/journal.ts`), nie gatewaya: to zwykły
ciąg wywołań `/chat` — jedno na porcję zapisu (mapowanie), potem składanie (redukcja) i jedno na
propozycje relacji. Gateway nie musi wiedzieć, czym jest sesja.

## Structured output — decyzje botów (etap 20a, zmierzone 2026-08-08)

`POST /chat` przyjmuje opcjonalne `json_schema`. Gateway przekłada je na `response_format`
llama-servera, a llama.cpp kompiluje schemat do gramatyki GBNF i próbkuje **wyłącznie tokeny,
które ją spełniają**. Dla botów znaczy to jedno: lista dozwolonych umiejętności wpisana w `enum`
jest gwarancją, a nie kontrolą — model nie ma jak wypisać nazwy, której na liście nie ma.

Gramatyka **wyłącza rozumowanie**, niezależnie od tego, o co poprosił wołający. Powód jest
w sekcji o `reasoning_budget` niżej: budżet think jest nieegzekwowalny, więc model potrafi
przemyśleć cały `max_tokens` i oddać pustą odpowiedź — a pusta odpowiedź w przebiegu decyzyjnym
to akcja, której nie ma.

| Co                                              | Wynik                              |
| ----------------------------------------------- | ---------------------------------- |
| Decyzja bota (schemat z 8 opcjami, 160 tokenów) | **0,50–1,10 s** (mediana ~0,9 s)   |
| Ta sama decyzja bez gramatyki                   | 0,50–0,64 s                        |
| Dopłata do zwykłej wypowiedzi NPC-a (etap 11)   | +~0,9 s, tylko na liniach z prośbą |

Dwie rzeczy zmierzone na żywym modelu, które kosztowałyby dzień szukania:

1. **Pole opcjonalne 9B po prostu pomija.** Przy `required: ["akcja", "powod"]` model odpowiadał
   `{"akcja":"rzut","powod":"…"}` — bez wskazania umiejętności, czyli każdy rzut wracał jako
   odrzucony. Pole musi być w `required` **zawsze**, gdy menu istnieje, i być ignorowane przy
   decyzji „rozmowa". Warunku nie da się tu wyrazić: konwerter JSON Schema → GBNF w llama.cpp nie
   obsługuje `if`/`then`.
2. **Bez przykładu model wpisuje w pole tekstowe arytmetykę.** Uzasadnienie wychodziło jako
   „Percepcja (0) + INT (5) = 5" zamiast zdania. Jedna linijka przykładu w prompcie to naprawia.

### Uwaga o `reasoning_budget` (znalezione 08.08)

`llama-server` **przyjmuje** dowolną liczbę w `reasoning_budget` bez błędu, ale egzekwuje wyłącznie `0` (wyłącz rozumowanie) i `-1` (bez limitu). Nasze `640` nie robi nic. Skutek zaobserwowany na żywym modelu: przy pytaniu o osłony model wygenerował **1536 tokenów samego rozumowania i pustą odpowiedź** — przy komplecie poprawnych cytatów. Komentarz w `llama_client.py` obiecywał coś przeciwnego od etapu 09; jest poprawiony. Wołający musi mieć własną ścieżkę na pustą odpowiedź — serwer VTT powtarza wtedy pytanie raz, bez rozumowania (`realtime/rules.ts`).

## Nadzór nad silnikiem

Gateway pilnuje procesu i podnosi go po padzie: health-check co 5 s, natychmiastowa reakcja na zakończenie procesu, restart po 3 nieudanych sprawdzeniach. Zmierzone: po `taskkill /IM llama-server.exe /F` gateway zauważył pad w ~5 s i miał model z powrotem w gotowości po kolejnych ~4 s (licznik `restarts` w `/health` rośnie).

**Wczytywanie to nie awaria (83a).** Basalt w trakcie wczytywania wag odpowiada na `/health` kodem 200 z `"loaded": false` (a chwilę wcześniej `"status": "starting"`), llama-server — 503 „Loading model”. Oba stany to `starting` i nie liczą się do serii przed restartem, dopóki nie minie `GATEWAY_LLAMA_STARTUP_TIMEOUT` (180 s); dopiero dłuższe wczytywanie jest awarią.

**Basalt to drzewo procesów:** `basalt.exe serve` → `python -m serve.server` → `basalt.exe --serve` (silnik z wagami, ~15 GB). Gateway zamyka je `taskkill /T /F` od korzenia — samo `terminate()` korzenia mogłoby zostawić silnik z zajętą kartą (w próbie z 11.12 drzewo zeszło razem z korzeniem, ale na tym nie polegamy).

Kolejka jest po stronie gatewaya (FIFO, jedna generacja naraz: `--parallel 1` w llama-server, jeden slot w Basalcie) — dzięki temu znamy pozycję każdego żądania i możemy ją pokazać w UI.

## Znane ograniczenia

- **Model zmyśla zasady Cyberpunk RED, gdy pyta się go bez RAG** (np. „Sztuka Klatki (Parkour), DC 15–16” zamiast Atletyki i DV). Dotyczy to wolnego pytania z zakładki „AI”. Zakładka „Zasady” (etap 19a) odpowiada wyłącznie z zaindeksowanych fragmentów i podaje przy każdym twierdzeniu numer cytatu.
- **Pierwsze uruchomienie RAG pobiera ~2,3 GB wag** modelu embeddingów z HuggingFace, a pierwsze indeksowanie podręcznika trwa ~7 minut na CPU. Panel „Zasady” pokazuje postęp rozdziałami.
- Silnik (`llama-server` i Basalt) startuje bez własnego klucza API, ale słucha tylko na `127.0.0.1` — z zewnątrz jest nieosiągalny. Nie wystawiaj jego portu.
- **Basalt bierze ~11,6 GB RAM** (eksperci, którzy nie mieszczą się na 16 GB karty, plus bufory). Bez `resident-budget-gib` (`GATEWAY_BASALT_RESIDENT_BUDGET_GIB`, 8) bierze przy starcie cały wolny RAM minus 2 GiB — 11.12 było to 13,1 GB samych ekspertów, a pełna suita E2E zeszła do ~1 GB wolnego i straciła instancję. Dokumentacja Basalta mówi wprost, że jakości na Windowsie nie mierzą.
