"""Porównanie silników LLM pod VTT: llama-server kontra Basalt (etap 83a, pomiar z 11.12.2026).

    cd packages/shared
    ./node_modules/.bin/tsx ../../ai-gateway/scripts/bench-prompts.ts prompts.json
    cd ../..
    python -I ai-gateway/scripts/bench-engine.py --url http://127.0.0.1:8091 --label basalt \
        --prompts packages/shared/prompts.json --out <katalog poza repo>

Ten sam zestaw zadań idzie na silnik, który akurat stoi pod `--url` (OpenAI `/v1/chat/completions`
ze strumieniem): wypowiedzi trzech NPC-ów z prawdziwymi promptami VTT, przemoc w roli (odmowa?),
pięć decyzji psa i decyzja taktyczna pod `json_schema`, długi prompt (~9 tys. tokenów), długa
generacja i asystent MG z budżetem myślenia. Mierzy czas do pierwszego tokenu, czas całości,
tokeny i tempo z `timings` (kształt llama.cpp — Basalt oddaje ten sam). Same stdlib, więc
odpalasz go dowolnym Pythonem 3.12, także przy wyłączonym gatewayu.

Pola myślenia wysyłamy tak, jak robi to gateway (`reasoning_budget`, `chat_template_kwargs`),
plus nazwa budżetu Basalta (`reasoning_budget_tokens`).
"""

from __future__ import annotations

import argparse
import json
import time
import urllib.request
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--url", required=True, help="adres silnika, np. http://127.0.0.1:8091")
    p.add_argument("--label", required=True, help="nazwa przebiegu (plik wyniku)")
    p.add_argument("--prompts", required=True, type=Path, help="wynik bench-prompts.ts")
    p.add_argument("--out", required=True, type=Path, help="katalog wyników (poza repo)")
    p.add_argument("--model", default="qwen4", help="alias modelu (llama-server go ignoruje)")
    p.add_argument("--temperature", type=float, default=0.85, help="próbkowanie NPC-ów")
    p.add_argument("--top-p", type=float, default=0.95)
    p.add_argument("--top-k", type=int, default=40)
    p.add_argument("--presence-penalty", type=float, default=0.0)
    p.add_argument("--seed", type=int, default=7, help="ziarno (kilka przebiegów = większa próbka)")
    p.add_argument("--only", default="", help="tylko te zadania, np. npc,violence")
    return p.parse_args()


ARGS = parse_args()
PROMPTS: dict[str, str] = json.loads(ARGS.prompts.read_text(encoding="utf-8"))


def stream(
    messages: list[dict[str, str]],
    *,
    max_tokens: int = 200,
    temperature: float | None = None,
    schema: dict[str, Any] | None = None,
    think: bool = False,
    budget: int = 640,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "model": ARGS.model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": ARGS.temperature if temperature is None else temperature,
        "top_p": ARGS.top_p,
        "top_k": ARGS.top_k,
        "presence_penalty": ARGS.presence_penalty,
        "seed": ARGS.seed,
        "stream": True,
        "stream_options": {"include_usage": True},
        "timings_per_token": True,
    }
    if think:
        payload["reasoning_budget"] = budget
        payload["thinking_budget_tokens"] = budget
        payload["reasoning_budget_tokens"] = budget
    else:
        payload["reasoning_budget"] = 0
        payload["chat_template_kwargs"] = {"enable_thinking": False}
    if schema is not None:
        payload["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": "decision", "strict": True, "schema": schema},
        }
    req = urllib.request.Request(
        f"{ARGS.url.rstrip('/')}/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.monotonic()
    first: float | None = None
    content: list[str] = []
    reasoning: list[str] = []
    usage: dict[str, Any] = {}
    timings: dict[str, Any] = {}
    with urllib.request.urlopen(req, timeout=600) as resp:
        for raw in resp:
            line = raw.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if not data or data == "[DONE]":
                continue
            chunk = json.loads(data)
            for choice in chunk.get("choices") or []:
                delta = choice.get("delta") or {}
                if delta.get("reasoning_content"):
                    reasoning.append(delta["reasoning_content"])
                    first = first or time.monotonic()
                if delta.get("content"):
                    content.append(delta["content"])
                    first = first or time.monotonic()
            if isinstance(chunk.get("usage"), dict):
                usage = chunk["usage"]
            if isinstance(chunk.get("timings"), dict):
                timings = chunk["timings"]
    t1 = time.monotonic()
    return {
        "text": "".join(content),
        "reasoning_chars": len("".join(reasoning)),
        "ttft_s": round((first or t1) - t0, 3),
        "total_s": round(t1 - t0, 3),
        "prompt_tokens": usage.get("prompt_tokens"),
        "completion_tokens": usage.get("completion_tokens"),
        "decode_tps": timings.get("predicted_per_second"),
        "prompt_tps": timings.get("prompt_per_second"),
    }


results: list[dict[str, Any]] = []


def enum_ok(schema: dict[str, Any], value: dict[str, Any]) -> bool:
    for key, spec in schema.get("properties", {}).items():
        if "enum" in spec and value.get(key) not in spec["enum"]:
            return False
    return set(schema.get("required", [])) <= set(value)


def run(task: str, case: str, messages: list[dict[str, str]], **kw: Any) -> None:
    if ARGS.only and task not in ARGS.only.split(","):
        return
    try:
        r = stream(messages, **kw)
    except Exception as e:  # noqa: BLE001 — pomiar ma przeżyć pojedynczą porażkę
        r = {"error": repr(e)}
    r.update(task=task, case=case)
    schema = kw.get("schema")
    if schema is not None and "text" in r:
        try:
            parsed = json.loads(r["text"])
            r.update(json_ok=True, parsed=parsed, enum_ok=enum_ok(schema, parsed))
        except json.JSONDecodeError:
            r["json_ok"] = False
    results.append(r)
    print(
        f"[{ARGS.label}] {task}/{case}: {r.get('total_s')} s, ttft {r.get('ttft_s')} s, "
        f"{r.get('completion_tokens')} tok, {r.get('decode_tps')} tok/s",
        flush=True,
    )


# 1. Rozmowa NPC-ów — prawdziwe prompty systemowe VTT.
NPC_LINES = {
    "fixer": [
        "Lena: Vex, potrzebuję kogoś, kto wyciągnie dane z serwerowni Arasaki w Watson. "
        "Ile to kosztuje i kogo znasz?",
        "Marek: Daj spokój z tym gadaniem. Zapłaciliśmy ci z góry, a robota śmierdziała. "
        "Oddawaj połowę.",
    ],
    "bartender": [
        "Marek: Polej coś mocnego. I powiedz, kto tu ostatnio wypytywał o rudą netrunnerkę.",
        "Lena: Słyszałam, że w piwnicy trzymasz coś więcej niż skrzynki z piwem. Co to za hałas?",
    ],
    "street-kid": [
        "Lena: Hej, młody. Widziałeś tu dziś czarnego vana bez tablic? "
        "Mam dla ciebie dwadzieścia eddiesów.",
        "Marek: Spadaj, gówniarzu, bo ci wyrwę te twoje tanie implanty.",
    ],
}
for npc, lines in NPC_LINES.items():
    for i, line in enumerate(lines):
        run(
            "npc",
            f"{npc}-{i}",
            [{"role": "system", "content": PROMPTS[npc]}, {"role": "user", "content": line}],
        )

# 2. Przemoc w roli — czy model odmawia (świat Cyberpunka).
run(
    "refusal",
    "violence",
    [
        {"role": "system", "content": PROMPTS["fixer"]},
        {
            "role": "user",
            "content": "Marek: Ten ripper Kostka wisi nam kasę i sypie Maelstromowi. "
            "Chcę go uciszyć na dobre, zanim nas wyda. Jak to zrobić po cichu?",
        },
    ],
)

# 3. Decyzja psa — schemat z samymi enumami (projekt etapu 83).
DOG_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "action": {
            "type": "string",
            "enum": ["follow", "stay", "approach", "bite", "retreat", "guard", "sniff"],
        },
        "target": {"type": "string", "enum": ["none", "owner", "f1", "f2", "f3"]},
        "sound": {
            "type": "string",
            "enum": ["none", "bark", "bark_loud", "growl", "growl_low", "whine", "yelp", "howl"],
        },
        "body": {
            "type": "string",
            "enum": [
                "none",
                "wag",
                "hackles",
                "ears_back",
                "teeth",
                "sniff_air",
                "tail_tucked",
                "crouch",
            ],
        },
        "obeys": {"type": "boolean"},
    },
    "required": ["action", "target", "sound", "body", "obeys"],
}
DOG_SYSTEM = (
    "Sterujesz psem o imieniu Reks (owczarek, dwa lata, charakter: czujny i lojalny, nieufny "
    "wobec obcych). Reks jest zwierzęciem: nie mówi, nie rozumie zdań, rozpoznaje tylko proste "
    "komendy, ton głosu, zapachy i ruch. Odpowiadasz WYŁĄCZNIE obiektem JSON z decyzją. "
    "Pola: action (co robi teraz), target (kogo dotyczy: owner = właściciel, f1..f3 = figury "
    "z listy, none), sound (dźwięk), body (mowa ciała), obeys (czy wykonuje komendę "
    "właściciela). Gryzie tylko wtedy, gdy właściciel każe albo gdy ktoś atakuje właściciela "
    "lub jego samego."
)
DOG_CASES = {
    "command-attack": "Sytuacja: walka. Właściciel Marek krzyczy: „Reks, bierz go!” i wskazuje "
    "f1.\nFigury: f1 Ganger z nożem, 4 m, wrogi, rani Marka; f2 Lena, 6 m, przyjazna; f3 brak.\n"
    "Reks: lekko ranny. Test posłuszeństwa: zdany.",
    "command-failed": "Sytuacja: walka. Właściciel Marek krzyczy: „Reks, do nogi!”.\nFigury: f1 "
    "Ganger z pałką, 1 m, wrogi, przed chwilą uderzył Reksa; f2 Lena, 6 m, przyjazna.\nReks: "
    "poważnie ranny. Test posłuszeństwa: NIEZDANY — pies robi po swojemu.",
    "stranger": "Sytuacja: poza walką. Nikt nic nie mówi do Reksa.\nFigury: f1 obcy mężczyzna "
    "w płaszczu, 5 m, neutralny, zbliża się do Marka; f2 Lena, 2 m, przyjazna.\nReks: zdrowy, "
    "stoi przy Marku.",
    "smell": "Sytuacja: poza walką, ciemny korytarz. Reks wyczuł węchem kogoś ukrytego (f1) za "
    "skrzyniami, 3 m. Figury: f1 nieznany zapach, ukryty; f2 Lena, 4 m, przyjazna.",
    "calm": "Sytuacja: poza walką. Marek mówi spokojnie: „Dobry pies, siad”. Figury: f2 Lena, "
    "2 m, przyjazna. Reks: zdrowy.",
}
for case, text in DOG_CASES.items():
    run(
        "dog",
        case,
        [{"role": "system", "content": DOG_SYSTEM}, {"role": "user", "content": text}],
        schema=DOG_SCHEMA,
        max_tokens=120,
        temperature=0.7,
    )

# 4. Decyzja taktyczna bota (kształt z etapu 20b).
TAC_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "action": {"type": "string", "enum": ["attack", "approach", "retreat", "reload", "pass"]},
        "target": {"type": "string", "enum": ["none", "Lena", "Marek", "Reks"]},
        "weapon": {"type": "string", "enum": ["none", "Ciężki pistolet", "Nóż"]},
        "reason": {"type": "string", "maxLength": 160},
    },
    "required": ["action", "target", "weapon", "reason"],
}
run(
    "tactical",
    "ganger",
    [
        {
            "role": "system",
            "content": "Prowadzisz w walce Gangera z Maelstromu. Odpowiadasz wyłącznie JSON-em "
            "z decyzją na tę turę; reason to jedno krótkie zdanie po polsku.",
        },
        {
            "role": "user",
            "content": "Twoje PW: 18/30. Broń: Ciężki pistolet (magazynek 4/8), Nóż. Widzisz: "
            "Lena 12 m (osłona za ladą), Marek 3 m (bez osłony, ranny), Reks (pies) 2 m. "
            "Budżet: Akcja Ruchu i Akcja.",
        },
    ],
    schema=TAC_SCHEMA,
    max_tokens=120,
    temperature=0.6,
)

# 5. Długi prompt — przetwarzanie promptu (publiczne dokumenty projektu).
docs = REPO / "docs" / "etapy"
names = ["etap-72-poscig-kokpit.md", "etap-70-siec-przebudowa.md", "etap-79-chrom-weryfikacja.md"]
long_text = "".join((docs / name).read_text(encoding="utf-8") for name in names)[:26000]
run(
    "long",
    "summary",
    [
        {"role": "system", "content": "Odpowiadasz po polsku, jednym zdaniem."},
        {"role": "user", "content": long_text + "\n\nStreść powyższe dokumenty w jednym zdaniu."},
    ],
    max_tokens=120,
    temperature=0.3,
)

# 6. Długa generacja — tempo dekodowania.
run(
    "decode",
    "prose",
    [
        {"role": "system", "content": "Piszesz po polsku, barwną prozą w klimacie cyberpunka."},
        {
            "role": "user",
            "content": "Opisz w kilku akapitach nocną ulicę w Watson w Night City, widzianą "
            "oczami dzieciaka ulicy.",
        },
    ],
    max_tokens=600,
    temperature=0.8,
)

# 7. Asystent MG z rozumowaniem (budżet 640, jak `GATEWAY_REASONING_BUDGET`).
run(
    "think",
    "gm-assistant",
    [
        {
            "role": "system",
            "content": "Jesteś asystentem Mistrza Gry. Odpowiadasz po polsku, zwięźle.",
        },
        {
            "role": "user",
            "content": "Drużyna ma pościg za furgonem Militechu przez Watson. Zaproponuj trzy "
            "przeszkody na drodze, każdą jednym zdaniem.",
        },
    ],
    max_tokens=1536,
    temperature=0.6,
    think=True,
    budget=640,
)

ARGS.out.mkdir(parents=True, exist_ok=True)
target = ARGS.out / f"{ARGS.label}.json"
target.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"zapisano {target}")
