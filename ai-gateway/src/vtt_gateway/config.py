"""Konfiguracja gatewaya — wszystko przez zmienne środowiskowe / plik .env."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_prefix="GATEWAY_",
        extra="ignore",
    )

    # --- gateway ---
    host: str = "127.0.0.1"
    port: int = 8100
    # Klucz wymagany w nagłówku X-API-Key. Pusty = brak autoryzacji (tylko dev na localhost).
    api_key: str = ""
    log_level: str = "INFO"

    # --- silnik LLM (etap 83a) ---
    # `basalt` — Basalt Engine z paczką `.basalt` (od 11.12.2026 cały VTT, decyzja MG);
    # `llama` — llama-server z GGUF-em (do 11.12). Oba mówią API zgodnym z llama.cpp,
    # więc reszta gatewaya ich nie rozróżnia — różni się tylko start i gotowość.
    engine: Literal["llama", "basalt"] = "llama"
    # Adres silnika, którykolwiek stoi (nazwa zmiennej z czasów samego llama-server).
    llama_url: str = "http://127.0.0.1:8080"

    # --- llama-server ---
    # Pusta ścieżka binarki = gateway nie zarządza procesem, tylko łączy się z llama_url.
    llama_binary: Path | None = None
    llama_model: Path | None = None
    # 32k mieści się w 16 GB VRAM z zapasem — pomiary w README.
    llama_ctx_size: int = 32768
    llama_gpu_layers: int = 999
    llama_flash_attn: bool = True
    # Bufor promptów llama-server w RAM (`--cache-ram`, MiB). Domyślne 8 GB builda 10735
    # zjadały pamięć PC razem z przeglądarkami testów E2E; 0 wyłącza, -1 bez limitu.
    llama_cache_ram_mb: int = 2048
    # Tryb wczytywania wag (`--load-mode`). Domyślne „auto” (mmap) trzymało ~11 GB
    # zmapowanego GGUF-a w pamięci rezydentnej, choć wagi siedzą na GPU; „none” czyta
    # plik raz i zwalnia — ten sam tok/s (pomiary 03.10.2026 w README). Pusty = auto.
    llama_load_mode: str = "none"
    # Dodatkowe argumenty llama-server, rozdzielone spacją (np. "--cache-type-k q8_0").
    llama_extra_args: str = ""
    # --- Basalt (etap 83a) ---
    # `basalt.exe` z katalogu wydania (obok niego biblioteki CUDA 13 i `.venv` serwera).
    # Pusta ścieżka binarki = gateway nie zarządza procesem, tylko łączy się z llama_url.
    basalt_binary: Path | None = None
    basalt_model: Path | None = None
    # Konfigurację silnika gateway pisze sam przed startem (`basalt serve --config`).
    basalt_config_path: Path = Path(".basalt/vtt.json")
    basalt_ctx_size: int = 32768
    # KV int8 i `ple-io direct` — pomiar z 11.12 (etap 83): `ple-io ram` zablokowałby
    # dodatkowe 10,7 GiB RAM, a na 32 GB nie ma ich skąd wziąć.
    basalt_kv: str = "int8"
    basalt_ple_io: str = "direct"
    # Ile VRAM zostawić wolnego (pulpit, przeglądarki). Mniej = więcej ekspertów
    # na karcie, mniej w RAM.
    # 12.12 (83f): z 700 silnik stawał na 5–50 s, gdy obok rysowały przeglądarki,
    # a RAG trzymał bge-m3 w RAM-ie — 3 z 4 przebiegów. Z 1800: 0 z 2, te same
    # ~160 tok/s (README, „Zacięcia przy ciasnym RAM-ie”).
    basalt_vram_reserve_mib: int = 1800
    # Górny limit ekspertów w RAM-ie (GiB). Bez niego Basalt bierze przy starcie cały
    # wolny RAM minus 2 GiB rezerwy — 11.12 to było 13,1 GB, a pełna suita E2E zeszła
    # do ~1 GB wolnego i straciła instancję. Na karcie mieści się ~5,7 z 10,2 tys.
    # ekspertów (9,7 GiB), reszta to ~7,6 GiB — 8 trzyma je wszystkie. 0 = automat Basalta.
    basalt_resident_budget_gib: float = 8.0
    # Kara za pismo, którego nie ma w prompcie (CJK, cyrylica…): Qwen4 w pierwszym
    # teście przez gateway (11.12) wtrącił chiński znak w odpowiedź asystenta MG.
    # `auto` — logit −10 dla pism spoza promptu; `ban-cjk` — twardy zakaz CJK; `off`.
    basalt_script_filter: str = "auto"
    # Dodatkowe argumenty `basalt serve`, rozdzielone spacją.
    basalt_extra_args: str = ""

    # Ile sekund czekać na wstanie silnika po starcie/restarcie (Basalt wczytuje
    # 19,6 GiB wag ~35 s; dłuższe ładowanie liczy się już jako awaria).
    llama_startup_timeout: float = 180.0
    # Co ile sekund odpytywać llama-server o zdrowie.
    health_interval: float = 5.0
    # Po ilu nieudanych health-checkach uznajemy proces za martwy i restartujemy.
    health_failures_before_restart: int = 3

    # --- generacja ---
    default_max_tokens: int = 512
    # Rozumowanie zjada ten sam budżet co odpowiedź, więc żądania z think dostają
    # wyższy limit — inaczej model „przemyśli" całą pulę i odda pustą odpowiedź.
    reasoning_max_tokens: int = 1536
    # Twardy limit tokenów samego bloku think (llama.cpp domyka go po jego przekroczeniu).
    reasoning_budget: int = 640
    default_temperature: float = 0.6
    default_top_p: float = 0.95
    default_top_k: int = 20
    # Wypowiedzi NPC-ów (purpose `npc`, bez schematu i myślenia) — próbkowanie spod
    # pomiaru Qwen4 z 11.12: przy `top_p` 0,8 i `presence_penalty` 1,5 anglicyzmy
    # prawie znikają, a rodzaj się zgadza. Decyzje JSON, zasady i asystent MG
    # zostają przy domyślnych (kara za obecność psułaby powtarzalne klucze JSON-a).
    npc_top_p: float = 0.8
    npc_presence_penalty: float = 1.5
    # Twardy limit czasu pojedynczej generacji (sekundy).
    generation_timeout: float = 120.0
    # Ile żądań może czekać w kolejce zanim gateway zacznie odrzucać (503).
    max_queue_length: int = 16

    # --- RAG (pamięć długoterminowa, etap 19a) ---
    rag_enabled: bool = True
    # bge-m3 | multilingual-e5-large. Wybór zapadł pomiarem, nie z dokumentacji:
    # na 10 polskich pytaniach o zasady bge-m3 daje 10/10 trafień w top-5, e5 — 9/10.
    # Pełna tabela w README („Pomiary RAG").
    rag_model: str = "bge-m3"
    # Embeddingi liczą się na CPU: 0 GB VRAM, więc cała karta zostaje modelowi
    # językowemu. Decyzja MG z 08.08 — uzasadnienie w opisie etapu 19a.
    # 0 = domyślna liczba wątków onnxruntime.
    rag_threads: int = 0
    rag_batch_size: int = 8
    # Baza wektorowa jest pochodną materiału źródłowego — nie backupujemy jej.
    rag_db_path: Path = Path("C:/AI/vtt-rag/rag.sqlite3")
    # Pusty = domyślny cache HuggingFace (~/.cache/huggingface).
    rag_cache_dir: Path | None = None
    # Ścieżka względna wobec katalogu ai-gateway (stamtąd startuje skrypt).
    rag_rulebook_dir: Path = Path("../data/private/rulebook/manual/CPRED-podrecznik")
    # Zrzuty PDF-a (etap 19b) — płaski tekst bez nagłówków, cytowany jako „tytuł, s. N".
    rag_text_dir: Path = Path("../data/private/rulebook/text")
    # `plik.txt|Tytuł`, rozdzielone przecinkami. Domyślnie tylko materiały polskie:
    # angielskie DLC przebijają polskie akapity w wyszukiwaniu pełnotekstowym
    # (decyzja MG z 08.08), a karta postaci to formularz bez treści zasad.
    rag_text_files: str = (
        "CPRED-FAQ_1.txt|Cyberpunk RED FAQ,"
        "CPRED-DLC_01_Stara-giwera.txt|DLC: Stara giwera nigdy nie umiera,"
        "CPRED-DLC_02_Czerwony-chrom.txt|DLC: Czerwony chrom"
    )
    # Fragmenty 300–600 tokenów z zakładką — liczone tokenizerem modelu, nie na oko.
    rag_chunk_tokens: int = 420
    rag_chunk_overlap: int = 60
    rag_top_k: int = 5
    # Wagi fuzji RRF. Semantyka prowadzi, pełny tekst dokłada nazwy własne zasad.
    # 0,3 zmierzone: przy 0,15 znika trafienie, które daje tylko pełny tekst
    # (9/10), a przy 0,7 trafień jest tyle samo co przy 0,3, ale właściwy fragment
    # ląduje niżej w prompcie (MRR 0,595 vs 0,770).
    rag_dense_weight: float = 1.0
    rag_keyword_weight: float = 0.3

    @property
    def manages_llama(self) -> bool:
        """Czy gateway sam uruchamia proces silnika (llama-server albo Basalt)."""
        if self.engine == "basalt":
            return self.basalt_binary is not None and self.basalt_model is not None
        return self.llama_binary is not None and self.llama_model is not None

    @property
    def engine_label(self) -> str:
        """Nazwa silnika w dzienniku i komunikatach błędów."""
        return "Basalt" if self.engine == "basalt" else "llama-server"

    @property
    def rag_text_sources(self) -> list[tuple[str, str]]:
        """`rag_text_files` rozłożone na pary (plik, tytuł do cytatu)."""
        sources: list[tuple[str, str]] = []
        for item in self.rag_text_files.split(","):
            entry = item.strip()
            if not entry:
                continue
            name, _, title = entry.partition("|")
            sources.append((name.strip(), title.strip() or Path(name.strip()).stem))
        return sources


def load_settings() -> Settings:
    return Settings()
