"""Nadzór nad procesem silnika LLM: llama-server albo Basalt (etap 83a).

Odpowiedzialności:
- start procesu z argumentami z konfiguracji (albo tryb „external" — proces stoi obok),
- cykliczny health-check (`GET /health` silnika),
- restart po padzie procesu lub po serii nieudanych health-checków,
- raportowanie statusu dla `GET /health` gatewaya.

Gotowość: llama-server w trakcie wczytywania odpowiada 503, a Basalt — 200
z `"loaded": false` (i chwilę wcześniej `"status": "starting"`). Oba stany to
„wczytuje się”, a nie awaria: nie liczą się do serii przed restartem, dopóki
nie miną `llama_startup_timeout` sekund.
"""

from __future__ import annotations

import asyncio
import json
import logging
import shlex
import subprocess
import sys
import time
from contextlib import suppress
from enum import Enum

import httpx

from .config import Settings
from .schemas import LlamaStatus

log = logging.getLogger(__name__)


class Health(Enum):
    READY = "ready"
    LOADING = "loading"
    FAILED = "failed"


class LlamaSupervisor:
    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._settings = settings
        self._client = client
        self._process: subprocess.Popen[bytes] | None = None
        self._status = LlamaStatus.STOPPED
        self._monitor: asyncio.Task[None] | None = None
        self._consecutive_failures = 0
        self._restarts = 0
        self._last_error: str | None = None
        self._model_name: str | None = None
        self._context_size: int | None = None
        # Od kiedy silnik odpowiada „wczytuję” — po `llama_startup_timeout` to już awaria.
        self._loading_since: float | None = None
        # Zamknięcie gatewaya nie może wyglądać jak pad procesu.
        self._shutting_down = False

    # --- stan ---

    @property
    def status(self) -> LlamaStatus:
        return self._status

    @property
    def restarts(self) -> int:
        return self._restarts

    @property
    def last_error(self) -> str | None:
        return self._last_error

    @property
    def model_name(self) -> str | None:
        return self._model_name

    @property
    def context_size(self) -> int | None:
        return self._context_size

    @property
    def is_ready(self) -> bool:
        return self._status in (LlamaStatus.READY, LlamaStatus.EXTERNAL)

    # --- cykl życia ---

    async def start(self) -> None:
        self._shutting_down = False
        if self._settings.manages_llama:
            self._spawn()
            self._status = LlamaStatus.STARTING
        else:
            # Proces zewnętrzny: nie startujemy, tylko sprawdzamy czy odpowiada.
            self._status = LlamaStatus.UNHEALTHY
        self._monitor = asyncio.create_task(self._monitor_loop(), name="llama-monitor")

    async def stop(self) -> None:
        self._shutting_down = True
        if self._monitor is not None:
            self._monitor.cancel()
            with suppress(asyncio.CancelledError):
                await self._monitor
            self._monitor = None
        self._terminate()
        self._status = LlamaStatus.STOPPED

    async def wait_until_ready(self, timeout: float | None = None) -> bool:
        """Czeka aż llama-server odpowie na health-check. False = przekroczono limit."""
        limit = timeout if timeout is not None else self._settings.llama_startup_timeout
        deadline = time.monotonic() + limit
        while time.monotonic() < deadline:
            if self.is_ready:
                return True
            await asyncio.sleep(0.5)
        return False

    # --- proces ---

    def _build_command(self) -> list[str]:
        if self._settings.engine == "basalt":
            return self._build_basalt_command()
        return self._build_llama_command()

    def basalt_config(self) -> dict[str, object]:
        """Konfiguracja `basalt serve --config` z ustawień gatewaya.

        Jeden model, jeden slot (kolejkę trzyma gateway, jak przy `--parallel 1`
        llama-server), adres z `llama_url`. Liczniki tokenów Basalta nie są
        potrzebne — gateway mierzy sam (`totals-file: none`).
        """
        s = self._settings
        assert s.basalt_model is not None
        host, port = _split_url(s.llama_url)
        engine: dict[str, object] = {
            "ple-io": s.basalt_ple_io,
            "vram-reserve-mib": s.basalt_vram_reserve_mib,
            "script-filter": s.basalt_script_filter,
        }
        if s.basalt_resident_budget_gib > 0:
            engine["resident-budget-gib"] = s.basalt_resident_budget_gib
        return {
            "version": 2,
            "models": [
                {
                    "model": str(s.basalt_model),
                    "alias": "vtt",
                    "gpu": "0",
                    "kv": s.basalt_kv,
                    "max-context": s.basalt_ctx_size,
                }
            ],
            "engine": engine,
            "server": {"host": host, "port": port, "totals-file": "none"},
        }

    def _build_basalt_command(self) -> list[str]:
        s = self._settings
        assert s.basalt_binary is not None
        path = s.basalt_config_path.resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", encoding="utf-8", newline="") as handle:
            handle.write(json.dumps(self.basalt_config(), ensure_ascii=False, indent=2) + "\n")
        cmd = [str(s.basalt_binary), "serve", "--config", str(path)]
        if s.basalt_extra_args.strip():
            cmd += shlex.split(s.basalt_extra_args)
        return cmd

    def _build_llama_command(self) -> list[str]:
        s = self._settings
        assert s.llama_binary is not None and s.llama_model is not None
        host, port = _split_url(s.llama_url)
        cmd = [
            str(s.llama_binary),
            "--model",
            str(s.llama_model),
            "--host",
            host,
            "--port",
            str(port),
            "--ctx-size",
            str(s.llama_ctx_size),
            "--n-gpu-layers",
            str(s.llama_gpu_layers),
            # Kolejkę trzymamy w gatewayu — llama-server obsługuje jedno żądanie naraz.
            "--parallel",
            "1",
            # Bloki think sterowane per żądanie (chat_template_kwargs), nie globalnie.
            "--jinja",
            "--reasoning-format",
            "deepseek",
            "--cache-ram",
            str(s.llama_cache_ram_mb),
        ]
        if s.llama_load_mode.strip():
            cmd += ["--load-mode", s.llama_load_mode.strip()]
        if s.llama_flash_attn:
            cmd += ["--flash-attn", "on"]
        if s.llama_extra_args.strip():
            cmd += shlex.split(s.llama_extra_args)
        return cmd

    def _spawn(self) -> None:
        cmd = self._build_command()
        log.info("uruchamiam %s: %s", self._settings.engine_label, " ".join(cmd))
        creation_flags = 0
        if sys.platform == "win32":
            # Własna grupa procesów: Ctrl+C w konsoli gatewaya nie ubija silnika
            # w pół zdania, zamykamy go świadomie w _terminate().
            creation_flags = subprocess.CREATE_NEW_PROCESS_GROUP
        self._process = subprocess.Popen(  # noqa: S603 - polecenie z zaufanej konfiguracji
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creation_flags,
        )

    def _terminate(self) -> None:
        proc = self._process
        if proc is None:
            return
        if proc.poll() is None:
            if sys.platform == "win32" and self._settings.engine == "basalt":
                # `basalt serve` to drzewo: basalt.exe → python (serwer) → basalt.exe
                # (silnik z wagami na karcie). Sam korzeń nie może zostawić silnika,
                # który trzyma 15 GB VRAM — zamykamy całe drzewo.
                subprocess.run(  # noqa: S603, S607 - stałe polecenie systemowe
                    ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
            else:
                proc.terminate()
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                proc.kill()
        self._process = None

    # --- monitor ---

    async def _monitor_loop(self) -> None:
        while True:
            try:
                await self._tick()
            except asyncio.CancelledError:
                raise
            except Exception:  # pragma: no cover - monitor nigdy nie może się wywrócić
                log.exception("błąd w pętli monitorującej silnik")
            await asyncio.sleep(self._settings.health_interval)

    async def _tick(self) -> None:
        if self._shutting_down:
            return

        # Pad procesu wykrywamy natychmiast, bez czekania na serię health-checków.
        if self._settings.manages_llama and self._process is not None:
            code = self._process.poll()
            if code is not None:
                self._last_error = f"{self._settings.engine_label} zakończył się kodem {code}"
                log.warning("%s — restartuję", self._last_error)
                await self._restart()
                return

        health = await self._check_health()
        if health is Health.READY:
            self._consecutive_failures = 0
            self._loading_since = None
            self._status = (
                LlamaStatus.READY if self._settings.manages_llama else LlamaStatus.EXTERNAL
            )
            return
        if health is Health.LOADING:
            now = time.monotonic()
            if self._loading_since is None:
                self._loading_since = now
            if now - self._loading_since < self._settings.llama_startup_timeout:
                self._consecutive_failures = 0
                self._status = LlamaStatus.STARTING
                return
            self._last_error = (
                f"{self._settings.engine_label} wczytuje model dłużej niż "
                f"{int(self._settings.llama_startup_timeout)} s"
            )

        self._consecutive_failures += 1
        if self._status in (LlamaStatus.READY, LlamaStatus.EXTERNAL) or health is Health.LOADING:
            self._status = LlamaStatus.UNHEALTHY
        if (
            self._settings.manages_llama
            and self._consecutive_failures >= self._settings.health_failures_before_restart
        ):
            log.warning(
                "%s nie odpowiada (%d nieudanych sprawdzeń) — restartuję",
                self._settings.engine_label,
                self._consecutive_failures,
            )
            await self._restart()

    async def _check_health(self) -> Health:
        label = self._settings.engine_label
        try:
            response = await self._client.get(
                f"{self._settings.llama_url}/health",
                timeout=httpx.Timeout(5.0),
            )
        except httpx.HTTPError as exc:
            self._last_error = str(exc)
            return Health.FAILED
        try:
            body = response.json()
        except ValueError:
            body = None
        if response.status_code != 200:
            self._last_error = f"health-check {label}: HTTP {response.status_code}"
            # llama-server wczytujący model odpowiada 503 „Loading model”.
            return Health.LOADING if _says_loading(body) else Health.FAILED
        if _says_loading(body):
            self._last_error = None
            return Health.LOADING
        self._last_error = None
        if self._model_name is None:
            await self._load_model_info()
        return Health.READY

    async def _load_model_info(self) -> None:
        """Pobiera nazwę modelu i rozmiar kontekstu z llama-server (best effort)."""
        try:
            response = await self._client.get(
                f"{self._settings.llama_url}/props",
                timeout=httpx.Timeout(5.0),
            )
            data = response.json()
        except (httpx.HTTPError, ValueError):
            return
        model_path = data.get("model_path") or data.get("model")
        if isinstance(model_path, str):
            self._model_name = model_path.replace("\\", "/").rsplit("/", 1)[-1]
        ctx = data.get("n_ctx") or data.get("default_generation_settings", {}).get("n_ctx")
        if isinstance(ctx, int):
            self._context_size = ctx

    async def _restart(self) -> None:
        self._consecutive_failures = 0
        self._loading_since = None
        self._model_name = None
        self._context_size = None
        self._terminate()
        if not self._settings.manages_llama:
            self._status = LlamaStatus.UNHEALTHY
            return
        self._restarts += 1
        self._status = LlamaStatus.STARTING
        self._spawn()


def _says_loading(body: object) -> bool:
    """Czy odpowiedź `/health` mówi „model się wczytuje”.

    Basalt: `{"loaded": false, "loading": true, "percent": 42}` (200), a przed
    startem wczytywania `{"status": "starting"}`. llama-server: 503
    `{"error": {"message": "Loading model"}}`.
    """
    if not isinstance(body, dict):
        return False
    if body.get("loaded") is False:
        return True
    if body.get("status") in ("starting", "loading"):
        return True
    error = body.get("error")
    message = error.get("message") if isinstance(error, dict) else error
    return isinstance(message, str) and "loading" in message.lower()


def _split_url(url: str) -> tuple[str, int]:
    """http://127.0.0.1:8080 → ("127.0.0.1", 8080)."""
    without_scheme = url.split("://", 1)[-1].rstrip("/")
    host, _, port = without_scheme.partition(":")
    return host or "127.0.0.1", int(port or 8080)
