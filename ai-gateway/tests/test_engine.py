"""Etap 83a: Basalt jako silnik — konfiguracja, gotowość, próbkowanie NPC-ów.

Basalt mówi API zgodnym z llama-server, więc testy stoją na tej samej atrapie
(`httpx.MockTransport`) co `test_app.py`; różni się kształt `/health` w trakcie
wczytywania wag (~35 s): 200 z `"loaded": false` zamiast 503.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx

from vtt_gateway.app import create_app
from vtt_gateway.config import Settings
from vtt_gateway.llama_client import build_payload
from vtt_gateway.schemas import ChatRequest, LlamaStatus
from vtt_gateway.supervisor import LlamaSupervisor, _says_loading

from .test_app import FakeLlama, _client, _settings


def _basalt(tmp_path: Path, **overrides: object) -> Settings:
    base: dict[str, object] = {
        "engine": "basalt",
        "basalt_binary": Path("C:/AI/llm/basalt/bin/basalt.exe"),
        "basalt_model": Path("C:/AI/llm/models/basalt/Qwen4-35B-A3B-NVFP4.basalt"),
        "basalt_config_path": tmp_path / "vtt.json",
        "llama_url": "http://127.0.0.1:8080",
    }
    base.update(overrides)
    return Settings(**base)  # type: ignore[arg-type]


def test_basalt_command_points_at_a_config_the_gateway_writes(tmp_path: Path) -> None:
    settings = _basalt(tmp_path)
    cmd = LlamaSupervisor(settings, httpx.AsyncClient())._build_command()
    config_path = (tmp_path / "vtt.json").resolve()
    assert cmd == [str(settings.basalt_binary), "serve", "--config", str(config_path)]
    config = json.loads(config_path.read_text(encoding="utf-8"))
    # Pomiar z 11.12: KV int8, 32k, `ple-io direct` (`ram` nie mieści się w 32 GB).
    assert config["models"] == [
        {
            "model": str(settings.basalt_model),
            "alias": "vtt",
            "gpu": "0",
            "kv": "int8",
            "max-context": 32768,
        }
    ]
    assert config["engine"] == {
        "ple-io": "direct",
        "vram-reserve-mib": 1800,
        # Chiński znak w odpowiedzi asystenta MG z pierwszego testu przez gateway.
        "script-filter": "auto",
        # Bez limitu Basalt zabrał 13,1 GB RAM i suita E2E straciła instancję.
        "resident-budget-gib": 8.0,
    }
    assert config["server"] == {"host": "127.0.0.1", "port": 8080, "totals-file": "none"}


def test_basalt_settings_reach_its_config_and_command(tmp_path: Path) -> None:
    settings = _basalt(
        tmp_path,
        basalt_ctx_size=16384,
        basalt_vram_reserve_mib=400,
        basalt_extra_args="--debug",
        llama_url="http://127.0.0.1:8091",
    )
    supervisor = LlamaSupervisor(settings, httpx.AsyncClient())
    assert supervisor._build_command()[-1] == "--debug"
    config = supervisor.basalt_config()
    assert config["models"][0]["max-context"] == 16384  # type: ignore[index]
    assert config["engine"]["vram-reserve-mib"] == 400  # type: ignore[index]
    assert config["server"]["port"] == 8091  # type: ignore[index]
    automatic = LlamaSupervisor(
        _basalt(tmp_path, basalt_resident_budget_gib=0), httpx.AsyncClient()
    ).basalt_config()
    assert "resident-budget-gib" not in automatic["engine"]  # type: ignore[operator]


def test_engine_choice_decides_what_the_gateway_manages(tmp_path: Path) -> None:
    # Ścieżki llama-server w .env nie uruchamiają niczego, gdy silnikiem jest Basalt.
    llama_only = _basalt(
        tmp_path,
        basalt_binary=None,
        llama_binary=Path("llama-server.exe"),
        llama_model=Path("model.gguf"),
    )
    assert llama_only.manages_llama is False
    assert _basalt(tmp_path).manages_llama is True
    assert _basalt(tmp_path).engine_label == "Basalt"
    assert Settings(llama_binary=Path("a"), llama_model=Path("b")).manages_llama is True


def test_loading_shapes_of_both_engines() -> None:
    # Basalt w trakcie wczytywania wag i tuż przed nim.
    assert _says_loading({"status": "ok", "loaded": False, "loading": True, "percent": 42})
    assert _says_loading({"status": "starting", "service": "basalt"})
    # llama-server: 503 „Loading model”.
    assert _says_loading({"error": {"code": 503, "message": "Loading model"}})
    assert _says_loading({"error": "loading model"})
    # Gotowe.
    assert not _says_loading({"status": "ok", "loaded": True, "max_context": 32768})
    assert not _says_loading({"status": "ok"})
    assert not _says_loading(None)
    assert not _says_loading({"error": {"message": "server error"}})


class FakeBasalt(FakeLlama):
    """Basalt: 200 z `loaded` w `/health`, `/props` w kształcie llama.cpp."""

    def __init__(self) -> None:
        super().__init__()
        self.loaded = False

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/health":
            return httpx.Response(
                200,
                json={
                    "status": "ok",
                    "loaded": self.loaded,
                    "loading": not self.loaded,
                    "max_context": 32768 if self.loaded else 0,
                    "service": "basalt",
                },
            )
        if request.url.path == "/props":
            return httpx.Response(
                200,
                json={
                    "model_path": "C:\\AI\\llm\\models\\basalt\\Qwen4-35B-A3B-NVFP4.basalt",
                    "default_generation_settings": {"n_ctx": 32768},
                    "basalt": {"version": "0.7.3"},
                },
            )
        return super().handler(request)


async def test_basalt_loading_is_not_ready_and_not_a_failure():
    fake = FakeBasalt()
    app = create_app(
        _settings(engine="basalt", health_failures_before_restart=2),
        client_factory=lambda: httpx.AsyncClient(transport=httpx.MockTransport(fake.handler)),
    )
    async for client in _client(app):
        # Kilka sprawdzeń z `loaded: false` — więcej niż próg restartu.
        await asyncio.sleep(0.3)
        payload = (await client.get("/health")).json()
        assert payload["status"] == "degraded"
        assert payload["llama"] == LlamaStatus.STARTING.value
        assert payload["engine"] == "basalt"
        assert payload["restarts"] == 0
        refused = await client.post(
            "/chat", json={"messages": [{"role": "user", "content": "Hej"}], "purpose": "npc"}
        )
        assert refused.status_code == 503

        fake.loaded = True
        for _ in range(40):
            payload = (await client.get("/health")).json()
            if payload["status"] == "ok":
                break
            await asyncio.sleep(0.05)
        assert payload["llama"] == "external"
        assert payload["model"] == "Qwen4-35B-A3B-NVFP4.basalt"
        assert payload["context_size"] == 32768


async def test_endless_loading_counts_as_failure_after_the_startup_limit():
    fake = FakeBasalt()
    app = create_app(
        _settings(engine="basalt", llama_startup_timeout=0.1),
        client_factory=lambda: httpx.AsyncClient(transport=httpx.MockTransport(fake.handler)),
    )
    async for client in _client(app):
        payload: dict = {}
        for _ in range(40):
            payload = (await client.get("/health")).json()
            if payload["llama"] == "unhealthy":
                break
            await asyncio.sleep(0.05)
        assert payload["llama"] == "unhealthy"
        assert "dłużej niż" in (payload["last_error"] or "")


def _payload(**fields: object) -> dict:
    request = ChatRequest(messages=[{"role": "user", "content": "Hej"}], **fields)  # type: ignore[arg-type]
    return build_payload(request, Settings())


def test_npc_line_gets_the_calm_sampling_measured_for_qwen4():
    sent = _payload(purpose="npc", temperature=0.6)
    assert sent["top_p"] == 0.8
    assert sent["top_k"] == 20
    assert sent["presence_penalty"] == 1.5
    assert sent["temperature"] == 0.6


def test_decisions_rules_and_assistant_keep_plain_sampling():
    # Kara za obecność psułaby powtarzalne klucze JSON-a i nazwy zasad.
    decision = _payload(purpose="npc", json_schema={"type": "object"})
    assert decision["presence_penalty"] == 0.0
    assert decision["top_p"] == 0.95
    assert _payload(purpose="test")["presence_penalty"] == 0.0
    assistant = _payload(purpose="gm_assistant")
    assert assistant["presence_penalty"] == 0.0
    assert assistant["top_p"] == 0.95


def test_request_sampling_wins_over_npc_defaults():
    sent = _payload(purpose="npc", top_p=0.9, presence_penalty=0.0)
    assert sent["top_p"] == 0.9
    assert sent["presence_penalty"] == 0.0


def test_thinking_budget_goes_under_basalt_name_too():
    sent = _payload(purpose="gm_assistant")
    assert sent["reasoning_budget_tokens"] == 640
    assert sent["thinking_budget_tokens"] == 640
    assert sent["reasoning_budget"] == 640
    off = _payload(purpose="npc")
    assert "reasoning_budget_tokens" not in off
    assert off["reasoning_budget"] == 0
    assert off["chat_template_kwargs"] == {"enable_thinking": False}
