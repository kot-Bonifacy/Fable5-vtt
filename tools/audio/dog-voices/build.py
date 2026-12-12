"""Głosy psa: z nagrań Freesound robi stronę do odsłuchu i próbki gry.

Uruchomienie (pobiera nagrania do .cache/, obok skryptu):

    uv run --no-project --python 3.12 --with numpy --with scipy --with soundfile \
        --with imageio-ffmpeg python tools/audio/dog-voices/build.py

Wynik: `glosy-psa.html` (gitignore, jeden plik z próbkami w środku) oraz wybrane
opcje (`pick` w candidates.json) w `packages/client/public/sfx/dog/` i `sfx/bite.ogg`.
Wybór MG zmienia się w `pick` i uruchamia skrypt jeszcze raz.

Obróbka: mono 32 kHz, odcięcie poniżej 55 Hz, obcięcie ciszy, wygaszenie,
wyrównanie głośności według najgłośniejszych 150 ms. Bez syntezy i zmiany wysokości.
"""

import base64
import json
import pathlib
import subprocess
import tempfile
import urllib.request

import imageio_ffmpeg
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

HERE = pathlib.Path(__file__).resolve().parent
SFX = HERE.parents[2] / "packages/client/public/sfx"
CACHE = HERE / ".cache"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
RATE = 32000
DATA = json.loads((HERE / "candidates.json").read_text(encoding="utf-8"))


def page_url(sound_id):
    return f"https://freesound.org/people/{DATA['sources'][str(sound_id)]['user']}/sounds/{sound_id}/"


def fetch(sound_id):
    target = CACHE / f"{sound_id}.mp3"
    if target.exists():
        return target
    CACHE.mkdir(exist_ok=True)
    # Adres publicznego podglądu HQ zna tylko strona nagrania (numer autora w nazwie).
    agent = {"User-Agent": "Mozilla/5.0"}
    with urllib.request.urlopen(urllib.request.Request(page_url(sound_id), headers=agent)) as page:
        html = page.read().decode("utf-8", "replace")
    start = html.index(f"https://cdn.freesound.org/previews/{sound_id // 1000}/{sound_id}_")
    url = html[start : html.index(".mp3", start)].replace("-lq", "-hq") + ".mp3"
    with urllib.request.urlopen(urllib.request.Request(url, headers=agent)) as body:
        target.write_bytes(body.read())
    return target


_loaded = {}


def source(sound_id):
    if sound_id not in _loaded:
        command = [FFMPEG, "-v", "error", "-i", str(fetch(sound_id))]
        command += ["-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
        raw = subprocess.run(command, capture_output=True, check=True).stdout
        highpass = butter(2, 55, "hp", fs=RATE, output="sos")
        _loaded[sound_id] = sosfiltfilt(highpass, np.frombuffer(raw, np.float32).astype(float))
    return _loaded[sound_id]


def envelope(data, width=320):
    return np.sqrt(np.convolve(data**2, np.ones(width) / width, "same")) + 1e-9


def trim(data):
    level = envelope(data)
    loud = np.where(20 * np.log10(level / level.max()) > -34)[0]
    return data[max(0, loud[0] - int(0.008 * RATE)) : loud[-1] + int(0.03 * RATE)]


def fade(data):
    data = data.copy()
    attack, tail = int(0.004 * RATE), min(int(0.05 * RATE), len(data) // 3)
    data[:attack] *= np.linspace(0, 1, attack)
    data[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail)) ** 2
    return data


def level(data):
    loudest = envelope(data, min(int(0.15 * RATE), len(data) - 1)).max()
    data = data * 10 ** (-15 / 20) / loudest
    # Pojedyncze szczyty miękko przygięte, żeby nie ściszały całego dźwięku.
    ceiling = 10 ** (-1 / 20)
    knee = ceiling * 0.8
    bent = np.sign(data) * (knee + ceiling * 0.2 * np.tanh((np.abs(data) - knee) / (ceiling * 0.2)))
    return np.where(np.abs(data) > knee, bent, data)


def cut(sound_id, start, end):
    return fade(level(trim(source(sound_id)[int(start * RATE) : int(end * RATE)])))


def render(take):
    if isinstance(take, list):
        return cut(*take)
    parts = [(cut(*part[:3]), int(part[3] * RATE), part[4]) for part in take["mix"]]
    mixed = np.zeros(max(at + len(data) for data, at, _ in parts))
    for data, at, gain in parts:
        mixed[at : at + len(data)] += data * gain
    return fade(level(mixed))


def encode(data, target):
    with tempfile.TemporaryDirectory() as folder:
        wav = pathlib.Path(folder) / "take.wav"
        sf.write(wav, data, RATE, subtype="PCM_16")
        command = [FFMPEG, "-v", "error", "-y", "-i", str(wav), "-map_metadata", "-1"]
        subprocess.run([*command, "-c:a", "libvorbis", "-q:a", "5", str(target)], check=True)


def source_ids(takes):
    ids = []
    for take in takes:
        for part in [take] if isinstance(take, list) else take["mix"]:
            if part[0] not in ids:
                ids.append(part[0])
    return ids


def data_url(path):
    kind = "wav" if path.suffix == ".wav" else "ogg"
    return f"data:audio/{kind};base64," + base64.b64encode(path.read_bytes()).decode()


def main():
    rendered = HERE / ".cache/takes"
    rendered.mkdir(parents=True, exist_ok=True)
    dog = SFX / "dog"
    dog.mkdir(exist_ok=True)
    for old in dog.glob("*.ogg"):
        old.unlink()
    voices = []
    for voice in DATA["voices"]:
        options = []
        for name, takes in voice["options"].items():
            files = []
            for number, take in enumerate(takes, 1):
                path = rendered / f"{voice['key']}-{name}{number}.ogg"
                encode(render(take), path)
                files.append(path)
                if name == voice["pick"]:
                    bite = voice["key"] == "bite"
                    installed = SFX / "bite.ogg" if bite else dog / f"{voice['key']}-{number}.ogg"
                    installed.write_bytes(path.read_bytes())
            credits = [
                {**DATA["sources"][str(i)], "url": page_url(i)} for i in source_ids(takes)
            ]
            options.append({"id": name, "audio": [data_url(f) for f in files], "credits": credits})
        voices.append({k: v for k, v in voice.items() if k != "options"} | {"options": options})
    template = (HERE / "page.html").read_text(encoding="utf-8")
    payload = {"voices": voices, "wound": data_url(SFX / "wound.wav")}
    page = template.replace("/*DATA*/null", json.dumps(payload, ensure_ascii=False))
    (HERE / "glosy-psa.html").write_text(page, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
