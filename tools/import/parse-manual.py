"""Polish core rulebook -> compendium data (completes stage 13).

Stage 13 was closed on the free material (Easy Mode + RTG DLCs), which has no
summary tables at all: base weapon rows had to be inferred from NPC statblocks,
armor had no prices, and the skill list stayed at the 41 of Easy Mode because
the statblocks name skills without ever naming the stat they roll with. The
core rulebook has all of it, so this script replaces guesswork with the tables.

Input is the markdown rebuilt by `tools/rulebook/build-manual.mjs`, not the PDF:
the dump is deterministic, diffable and already fixes the ligatures, hyphens and
small caps. What it does *not* fix is table layout — columns arrive glued into
one string (`3k68(C. Pistolet)21TAK100 ed(Premium)`) — so every table here is
parsed by anchoring on its row labels and reading the run of values between two
anchors. Anchors for the rulebook's own classifications live in `terms.py`
(names of weapon types, armor and skills); anchors that are product names, and
any value the regexes cannot reach, live in `manual-overrides.json` under
`data/private/`, because that file may hold rulebook content and the repo may
not.

Everything this script writes is gitignored. Outputs:
    data/private/cpred/skills.json                       (66 skills, 9 groups)
    data/private/cpred/compendium/weapon-types.json      (base weapon rows)
    data/private/cpred/compendium/weapons-base.json      (buyable base + exotic)
    data/private/cpred/compendium/armor.json
    data/private/cpred/compendium/cyberware.json      (8 families, stage 23a)
    data/private/cpred/compendium/critical-injuries.json (both tables, official)
    data/private/cpred/compendium/import-report-manual.json

Run:
    python tools/import/parse-manual.py
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from terms import (  # noqa: E402
    ARMOR_LOCATIONS_BY_NAME,
    COST_BAND_BY_PRICE,
    MANUAL_ARMOR_ROWS,
    MANUAL_AUTOFIRE_ROWS,
    MANUAL_RANGE_ROWS,
    MANUAL_SHARED_ROWS,
    MANUAL_WEAPON_SKILLS,
    MANUAL_WEAPON_TYPES,
    SKILL_GROUPS,
    SKILLS,
    STAT_IDS,
    WEAPON_TYPES,
    cost_band,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
MANUAL_DIR = REPO_ROOT / "data" / "private" / "rulebook" / "manual" / "CPRED-podrecznik"
OVERRIDES_PATH = REPO_ROOT / "data" / "private" / "rulebook" / "manual" / "manual-overrides.json"
COMPENDIUM_DIR = REPO_ROOT / "data" / "private" / "cpred" / "compendium"
CPRED_DIR = REPO_ROOT / "data" / "private" / "cpred"

CHAPTER_ROLES = "04-dusza-i-nowa-maszyna.md"
CHAPTER_GEAR = "06-wyposazony-na-przyszlosc.md"
CHAPTER_COMBAT = "10-strzelanina-piatkowej-nocy.md"
CHAPTER_MARKET = "17-nowa-ekonomia-uliczna.md"

SOURCE = "Cyberpunk RED — podręcznik główny (wydanie polskie)"

SCHEMA_VERSION = 1
DESCRIPTION_MAX = 2000  # COMPENDIUM_DESCRIPTION_MAX_LENGTH in compendium.ts
RANGE_BANDS = 8  # CPRED_RANGE_BANDS in compendium.ts
AUTOFIRE_BANDS = 5  # CPRED_AUTOFIRE_RANGE_BANDS in attacks.ts — the table stops at 100 m
ROLL_MIN, ROLL_MAX = 2, 12
CONDITION_MAX = 120  # INJURY_CONDITION_MAX_LENGTH in locations.ts

PL_TRANSLITERATION = str.maketrans(
    {"ą": "a", "ć": "c", "ę": "e", "ł": "l", "ń": "n", "ó": "o", "ś": "s", "ź": "z", "ż": "z"}
)

warnings: list[str] = []


def warn(message: str) -> None:
    warnings.append(message)


def slugify(value: str) -> str:
    """Same slug rules as `shared/systems/cpred/ids.ts`."""
    lowered = value.lower().translate(PL_TRANSLITERATION)
    stripped = "".join(
        char for char in unicodedata.normalize("NFD", lowered) if not unicodedata.combining(char)
    )
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", stripped))


def clean(text: str) -> str:
    """Collapses the dump's one-sentence-per-line layout into flowing text."""
    text = text.replace("­", "").replace("®", "").replace("™", "")
    text = re.sub(r"<!--.*?-->", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def load_chapter(name: str) -> str:
    path = MANUAL_DIR / name
    if not path.exists():
        raise SystemExit(f"Brak rozdziału {path} — materiały prywatne są poza repo.")
    return path.read_text(encoding="utf8")


def page_of(chapter: str, index: int) -> int | None:
    """Page number of the nearest `<!-- s. N -->` anchor above `index`."""
    pages = [int(m.group(1)) for m in re.finditer(r"<!--\s*s\.\s*(\d+)\s*-->", chapter[:index])]
    return pages[-1] if pages else None


def section(chapter: str, start: str, end: str) -> tuple[str, int]:
    """Text between two literal markers, plus the offset it started at."""
    begin = chapter.find(start)
    if begin == -1:
        raise SystemExit(f"Nie znalazłem fragmentu: {start!r}")
    stop = chapter.find(end, begin + len(start))
    if stop == -1:
        stop = len(chapter)
    return chapter[begin:stop], begin


def table_line(chapter: str, marker: str) -> tuple[str, int]:
    """
    The single dump line a glued table lives on.

    `build-manual.mjs` breaks text at sentence ends, and a table has no
    sentences, so it survives as one long line. Bounding a table by its line is
    safer than by the next heading: several tables are followed by prose that
    repeats the same words the heading would match on.
    """
    begin = chapter.find(marker)
    if begin == -1:
        raise SystemExit(f"Nie znalazłem tabeli: {marker!r}")
    start = chapter.rfind("\n", 0, begin) + 1
    stop = chapter.find("\n", begin)
    return chapter[start : stop if stop != -1 else len(chapter)], begin


def mend_glue(text: str) -> str:
    """Puts back the spaces the PDF lost between two cells („usuwaEfekt")."""
    text = re.sub(r"(?<=[a-ząćęłńóśźż])(?=PT\b)", " ", text)
    return re.sub(r"(?<=[a-ząćęłńóśźż])(?=[A-ZŁŚŻĆÓĘĄŃ])", " ", text)


def split_on_anchors(text: str, labels: list[str]) -> list[tuple[str, str]]:
    """
    Cuts a glued table into (row label, row body) pairs.

    Longest label first, so „Ciężki pistolet maszynowy" wins over the „Ciężki
    pistolet" hiding inside it.
    """
    pattern = "|".join(re.escape(label) for label in sorted(labels, key=len, reverse=True))
    matches = list(re.finditer(pattern, text))
    rows: list[tuple[str, str]] = []
    for index, match in enumerate(matches):
        stop = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        rows.append((match.group(0), text[match.end() : stop]))
    return rows


def price(raw_cost: str, raw_band: str, what: str) -> tuple[int, str | None]:
    """Reads „5000 ed (Luksusowy)" and checks the two halves against each other."""
    cost = int(re.sub(r"\s", "", raw_cost))
    band = cost_band(raw_band)
    expected = COST_BAND_BY_PRICE.get(cost)
    if band is None:
        warn(f"{what}: nieznana kategoria cenowa „{raw_band}”")
        band = expected
    elif expected and band != expected:
        warn(f"{what}: cena {cost} ed nie pasuje do kategorii „{raw_band}” (oczekiwano {expected})")
    return cost, band


# --- skills ------------------------------------------------------------------

SKILL_ANCHOR = re.compile(
    r"(?P<name>[^.\n]{3,60}?)\s*(?P<mult>\(×2\))?\s*\.{3,}\s*"
    r"(?P<stat>INT|REF|ZW|TECH|CHA|SW|SZ|BC|EMP)\b"
)

# Sidebar art and cross-references that sit inside the skill list.
SKILL_NOISE = re.compile(r"(Więcej o |Opisy Umiejętności|Następny krok|^-\s*\w+\s+Więcej)")


def looks_like_sidebar(line: str) -> bool:
    """The dump keeps the hand-lettered margin quotes; they shout in capitals."""
    letters = [char for char in line if char.isalpha()]
    if len(letters) < 12:
        return False
    upper = sum(1 for char in letters if char.isupper())
    return upper / len(letters) > 0.4


def clean_skill_description(text: str) -> str:
    lines: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or stripped.startswith("<!--"):
            continue
        if stripped == ":" or looks_like_sidebar(stripped):
            continue
        if SKILL_NOISE.search(stripped):
            stripped = SKILL_NOISE.split(stripped)[0]
        if stripped:
            lines.append(stripped)
    return clean(" ".join(lines))[:DESCRIPTION_MAX].strip()


def parse_skills(gear: str) -> list[dict]:
    text, offset = section(gear, "SPOSTRZEGAWCZOŚĆ Czytanie", "JAK OTRZYMUJĘ UMIEJĘTNOŚCI")
    page = page_of(gear, offset)

    # Group headings are matched away first: they are printed inline („…zawodowe.
    # SPOSTRZEGAWCZOŚĆ Czytanie z ruchu warg…") and would otherwise be swallowed
    # into the name of the skill that follows them.
    marks: list[tuple[int, str]] = []
    for group, heading in SKILL_GROUPS:
        found = text.find(heading)
        if found == -1:
            warn(f"umiejętności: brak nagłówka kategorii „{heading}”")
            continue
        marks.append((found, group))
        text = text[:found] + "\n" * len(heading) + text[found + len(heading) :]
    marks.sort()

    def group_at(index: int) -> str | None:
        current = None
        for position, group in marks:
            if position <= index:
                current = group
            else:
                break
        return current

    anchors = list(SKILL_ANCHOR.finditer(text))
    skills: list[dict] = []
    seen: set[str] = set()
    for index, match in enumerate(anchors):
        name = " ".join(match.group("name").split())
        skill_id = SKILLS.get(name)
        if skill_id is None:
            warn(f"umiejętności: „{name}” nie ma w słowniku terms.SKILLS — pominięta")
            continue
        stat = STAT_IDS[match.group("stat")]
        stop = anchors[index + 1].start() if index + 1 < len(anchors) else len(text)
        entry: dict = {
            "id": skill_id,
            "name": name,
            "stat": stat,
            "group": group_at(match.start()) or "awareness",
        }
        if match.group("mult"):
            entry["multiplier"] = 2
        description = clean_skill_description(text[match.end() : stop])
        if description:
            entry["description"] = description
        if skill_id in seen:
            warn(f"umiejętności: „{name}” występuje dwa razy")
            continue
        seen.add(skill_id)
        skills.append(entry)

    missing = [name for name in SKILLS if SKILLS[name] not in seen]
    for name in missing:
        warn(f"umiejętności: „{name}” nie znaleziona w tekście")
    if page:
        for skill in skills:
            skill["source"] = f"{SOURCE}, s. {page}"
    return skills


# --- weapon types ------------------------------------------------------------

MELEE_ROW = re.compile(
    r"Zależnie od rodzaju\s*(?P<dmg>\d)[kd]6\s*(?P<rof>\d)\s*(?P<conceal>TAK|NIE)\s*"
    r"(?P<cost>\d[\d\s]*)\s*e[db]\s*\(\s*(?P<band>[^)]+)\)"
)

RANGED_ROW = re.compile(
    r"(?P<skill>Broń krótka|Broń długa|Broń ciężka|Łucznictwo)\s*(?P<dmg>\d)[kd]6\s*"
    r"(?P<mag>\d+|Nd\.)\s*\((?P<ammo>[^)]*)\)\s*(?P<nums>\d{0,2})\s*(?P<conceal>TAK|NIE)\s*"
    r"(?P<cost>\d[\d\s]*)\s*e[db]\s*\(\s*(?P<band>[^)]+)\)"
)


def base_type(key: str, page: int | None, **fields) -> dict:
    name, skill_id, melee = WEAPON_TYPES[key]
    entry = {
        "id": f"weapon-type.{slugify(key)}",
        "name": name,
        "nameOriginal": key.title(),
        "skillId": skill_id,
        "melee": melee,
        "source": f"{SOURCE}, s. {page}" if page else SOURCE,
    }
    entry.update(fields)
    return entry


def parse_melee_types(combat: str) -> dict[str, dict]:
    text, offset = section(
        combat, "Typ broni białej Przykłady broni białej", "### PRZYKŁAD WALKI W ZWARCIU"
    )
    page = page_of(combat, offset)
    labels = [label for label in MANUAL_WEAPON_TYPES if WEAPON_TYPES[MANUAL_WEAPON_TYPES[label]][2]]

    types: dict[str, dict] = {}
    for label, body in split_on_anchors(clean(text), labels):
        match = MELEE_ROW.search(body)
        if not match:
            warn(f"broń biała „{label}”: nie odczytałem wiersza tabeli")
            continue
        key = MANUAL_WEAPON_TYPES[label]
        cost, band = price(match.group("cost"), match.group("band"), f"broń biała „{label}”")
        types[key] = base_type(
            key,
            page,
            name=label,
            damage=f"{match.group('dmg')}k6",
            magazine=None,
            rof=int(match.group("rof")),
            concealable=match.group("conceal") == "TAK",
            cost=cost,
            costCategory=band,
        )
    return types


def parse_ranged_types(gear: str) -> dict[str, dict]:
    text, offset = section(
        gear, "Typ broniUmiejętność Obrażenia od 1 strzału", "### AMUNICJA DO BRONI DYSTANSOWEJ"
    )
    page = page_of(gear, offset)
    labels = [
        label for label in MANUAL_WEAPON_TYPES if not WEAPON_TYPES[MANUAL_WEAPON_TYPES[label]][2]
    ]
    labels += list(MANUAL_SHARED_ROWS)

    types: dict[str, dict] = {}
    for label, body in split_on_anchors(clean(text), labels):
        match = RANGED_ROW.search(body)
        if not match:
            warn(f"broń dystansowa „{label}”: nie odczytałem wiersza tabeli")
            continue
        skill_id = MANUAL_WEAPON_SKILLS[match.group("skill")]
        magazine = None if match.group("mag") == "Nd." else int(match.group("mag"))
        nums = match.group("nums")
        if len(nums) == 2:
            rof, hands = int(nums[0]), int(nums[1])
        else:
            # One digit where two columns should be: the dump lost a column
            # separator. Take it as the rate of fire and leave hands to the
            # overrides rather than invent the missing value.
            rof, hands = int(nums or 1), None
            warn(
                f"broń dystansowa „{label}”: w zrzucie jest jedna cyfra zamiast LA i liczby rąk "
                f"— przyjęto LA {rof}, liczba rąk z overrides"
            )
        cost, band = price(match.group("cost"), match.group("band"), f"broń „{label}”")
        features = [
            part.strip(" -–—")
            for part in re.split(
                r"\s+-\s+", body.split("cechy specjalne:", 1)[-1] if "cechy specjalne:" in body else ""
            )
            if part.strip(" -–—") and part.strip(" -–—").lower() != "brak"
        ]

        for key in MANUAL_SHARED_ROWS.get(label, [MANUAL_WEAPON_TYPES.get(label, "")]):
            if key not in WEAPON_TYPES:
                warn(f"broń dystansowa „{label}”: nieznany typ bazowy")
                continue
            entry = base_type(
                key,
                page,
                skillId=skill_id,
                damage=f"{match.group('dmg')}k6",
                magazine=magazine,
                rof=rof,
                concealable=match.group("conceal") == "TAK",
                attachmentSlots=3,  # RAW: every non-exotic ranged weapon has 3
                cost=cost,
                costCategory=band,
                ammunition=match.group("ammo").strip(),
            )
            if hands is not None:
                entry["hands"] = hands
            if features:
                entry["features"] = features
            # Fire modes are a property of the type, not of the branded copy:
            # every SMG fires bursts, and the DV table is keyed by type.
            autofire_max, suppressive = fire_modes(features)
            if autofire_max is not None:
                entry["autofireMax"] = autofire_max
            if suppressive:
                entry["suppressive"] = True
            if label in MANUAL_SHARED_ROWS:
                entry["source"] = (
                    f"{SOURCE}, s. {page} — wiersz „{label}” obejmuje oba typy"
                    if page
                    else f"{SOURCE} — wiersz „{label}”"
                )
            types[key] = entry
    return types


def parse_range_dv(combat: str) -> dict[str, list[int | None]]:
    text, _ = section(combat, "### PT POJEDYNCZEGO STRZAŁU", "### INNE TRYBY OGNIA")
    tables: dict[str, list[int | None]] = {}
    for label, body in split_on_anchors(clean(text), list(MANUAL_RANGE_ROWS)):
        row = re.match(r"[\s–-]*((?:\d{2}|Nd\.|\s)+)", body)
        if not row:
            warn(f"tabela PT: nie odczytałem wiersza „{label}”")
            continue
        values = re.findall(r"Nd\.|\d{2}", row.group(1))
        if len(values) != RANGE_BANDS:
            warn(f"tabela PT „{label}”: {len(values)} wartości zamiast {RANGE_BANDS}")
            continue
        parsed = [None if value == "Nd." else int(value) for value in values]
        for key in MANUAL_RANGE_ROWS[label]:
            tables[key] = parsed
    return tables


def parse_autofire_dv(combat: str) -> dict[str, list[int | None]]:
    """
    The autofire DV table (s. 173). It is a table of its own — autofire never
    reads the single-shot row — and it only reaches 100 m, so the five values
    are padded with `null` up to the eight bands the schema uses.
    """
    text, _ = section(combat, "### PT OGNIA CIĄGŁEGO", "### PRZYKŁAD OGNIA CIĄGŁEGO")
    tables: dict[str, list[int | None]] = {}
    for label, body in split_on_anchors(clean(text), list(MANUAL_AUTOFIRE_ROWS)):
        row = re.match(r"[\s–-]*((?:\d{2}|Nd\.|\s)+)", body)
        if not row:
            warn(f"tabela PT ognia ciągłego: nie odczytałem wiersza „{label}”")
            continue
        values = re.findall(r"Nd\.|\d{2}", row.group(1))
        if len(values) != AUTOFIRE_BANDS:
            warn(f"tabela PT ognia ciągłego „{label}”: {len(values)} wartości zamiast {AUTOFIRE_BANDS}")
            continue
        parsed: list[int | None] = [None if value == "Nd." else int(value) for value in values]
        parsed += [None] * (RANGE_BANDS - AUTOFIRE_BANDS)
        for key in MANUAL_AUTOFIRE_ROWS[label]:
            tables[key] = parsed
    return tables


AUTOFIRE_FEATURE = re.compile(r"Ogień ciągły\s*\((?P<max>\d+)\)", re.IGNORECASE)


def fire_modes(features: list[str]) -> tuple[int | None, bool]:
    """Reads „Ogień ciągły (4)" and „ogień zaporowy" out of a weapon's features."""
    autofire_max: int | None = None
    suppressive = False
    for feature in features:
        match = AUTOFIRE_FEATURE.search(feature)
        if match:
            autofire_max = int(match.group("max"))
        if "zaporow" in feature.lower():
            suppressive = True
    return autofire_max, suppressive


UNARMED_TABLE = re.compile(r"Budowa Ciała[^O]*?Obrażenia\s*(?P<damage>(?:\dk6\s*){2,})")


# „Obrażenia zadane każdym rodzajem broni białej ignorują połowę pancerza
# Broniącego się, zaokrąglając w górę" (s. 176) — i to samo zdanie o sztukach
# walki (s. 178). Bijatyka ma własne zdanie, z przeczeniem (s. 177). Czytamy
# wszystkie trzy zamiast trzymać listę w kodzie: lista rozjechałaby się
# z podręcznikiem po pierwszej erracie, a zdania są w nim dosłowne.
HALF_ARMOR_SENTENCE = re.compile(
    r"Obrażenia\s+zadane\s+(?P<what>[^.]{3,80}?)\s+(?P<neg>nie\s+)?ignorują\s+połow[yę]\s+pancerza",
    re.IGNORECASE,
)
# Fragment zdania -> umiejętność, której dotyczy. Klucz jest tym, co podręcznik
# napisał o *sprawcy* obrażeń, a nie nazwą własną — „atakiem wykonanym za pomocą
# sztuk walki" i „każdym rodzajem broni białej" trafiają tu tym samym słowem.
HALF_ARMOR_SKILLS = {
    "broni białej": "melee-weapon",
    "sztuk walki": "martial-arts",
    "bijatyką": "brawling",
}


def parse_half_armor_skills(combat: str) -> set[str]:
    """Umiejętności, których obrażenia ignorują połowę pancerza (s. 176–178)."""
    flat = clean(combat)
    halving: set[str] = set()
    seen: set[str] = set()
    for match in HALF_ARMOR_SENTENCE.finditer(flat):
        what = match.group("what").lower()
        skill = next((sid for phrase, sid in HALF_ARMOR_SKILLS.items() if phrase in what), None)
        if not skill:
            warn(f"połowa pancerza: nie rozpoznałem zdania „{match.group('what')}”")
            continue
        seen.add(skill)
        if not match.group("neg"):
            halving.add(skill)
    for skill in sorted(set(HALF_ARMOR_SKILLS.values()) - seen):
        warn(f"połowa pancerza: brak zdania o umiejętności „{skill}”")
    return halving


def parse_unarmed(combat: str) -> list[str]:
    """
    The BODY -> damage ladder that brawling and martial arts share.

    Only the damage column is read here. The BODY thresholds print as
    „7 – 1011 lub więcej" — two cells with no separator between them and no way
    to tell where one ends — so the readable sentence comes from the overrides
    file instead of a regex that would have to guess.
    """
    match = UNARMED_TABLE.search(clean(combat))
    if not match:
        warn("bijatyka: nie znalazłem tabeli obrażeń zależnych od Budowy Ciała")
        return []
    return re.findall(r"\dk6", match.group("damage"))


# --- armor -------------------------------------------------------------------

ARMOR_ROW = re.compile(
    r"^\s*(?P<sp>\d+)\s*(?P<penalty>Brak|-\d)[^0-9]*?(?P<cost>\d[\d\s]*)\s*ed\s*\(\s*(?P<band>[^)]+)\)"
)
SHIELD_ROW = re.compile(
    r"^\s*(?P<sp>\d+)\s*PW[^0-9]*?(?P<cost>\d[\d\s]*)\s*ed\s*\(\s*(?P<band>[^)]+)\)"
)


def parse_armor(market: str) -> list[dict]:
    text, offset = section(market, "Typ pancerzaOdporność balistyczna", "Skóry: ")
    page = page_of(market, offset)
    flat = clean(text)

    # Descriptions follow the table as „Nazwa: opis" paragraphs. Two of them
    # carry a registered mark („Kevlar ®: …") that `clean` strips, leaving the
    # space in front of the colon behind.
    prose, _ = section(market, "Skóry: ", "### GŁÓWNA LISTA OSPRZĘTU")
    prose_flat = re.sub(r"\s+:", ":", clean(prose))
    descriptions: dict[str, str] = {}
    for label, body in split_on_anchors(prose_flat, [f"{label}:" for label in MANUAL_ARMOR_ROWS]):
        descriptions[label.rstrip(":")] = body.strip()[:DESCRIPTION_MAX].strip()

    entries: list[dict] = []
    for label, body in split_on_anchors(flat, list(MANUAL_ARMOR_ROWS)):
        key = MANUAL_ARMOR_ROWS[label]
        match = ARMOR_ROW.match(body) or SHIELD_ROW.match(body)
        if not match:
            warn(f"pancerz „{label}”: nie odczytałem wiersza tabeli")
            continue
        cost, band = price(match.group("cost"), match.group("band"), f"pancerz „{label}”")
        entry: dict = {
            "id": f"armor.{slugify(key)}",
            "category": "armor",
            "name": label,
            "nameOriginal": key.title(),
            "sp": int(match.group("sp")),
            "locations": ARMOR_LOCATIONS_BY_NAME.get(key, ["head", "body"]),
            "cost": cost,
            "source": f"{SOURCE}, s. {page}" if page else SOURCE,
        }
        if band:
            entry["costCategory"] = band
        penalty = match.groupdict().get("penalty")
        if penalty and penalty != "Brak":
            entry["penalty"] = int(penalty)
        if label in descriptions:
            entry["description"] = descriptions[label]
        entries.append(entry)
    return entries


# --- weapons you can buy -----------------------------------------------------

QUALITY_PRICES = re.compile(
    r"Cena broni zwykłej jakościCena broni niskiej jakościCena broni doskonałej jakości\s*"
    r"(?P<rows>(?:\d[\d\s]*\s*ed\s*\([^)]+\)\s*){3,})"
)

EXOTIC_PRICE = re.compile(r"\s*(?P<cost>\d[\d\s]*)\s*ed\s*\(\s*(?P<band>[^)]+)\)")


def parse_quality_prices(market: str) -> dict[int, dict[str, int]]:
    """Standard price -> the price of the poor and excellent version."""
    match = QUALITY_PRICES.search(clean(market))
    if not match:
        warn("ceny jakości: nie znalazłem tabeli cen broni niskiej/doskonałej jakości")
        return {}
    values = re.findall(r"(\d[\d\s]*)\s*ed\s*\(\s*([^)]+)\)", match.group("rows"))
    ladder: dict[int, dict[str, int]] = {}
    for index in range(0, len(values) - 2, 3):
        standard = int(re.sub(r"\s", "", values[index][0]))
        poor = int(re.sub(r"\s", "", values[index + 1][0]))
        excellent = int(re.sub(r"\s", "", values[index + 2][0]))
        ladder[standard] = {"poor": poor, "standard": standard, "excellent": excellent}
    return ladder


# Typy walki bez broni (s. 176–178) — dostają wpis do wzięcia na kartę za 0 ed.
UNARMED_TYPES = ("brawling", "martial arts")


def base_weapon_entries(types: dict[str, dict], page: int | None) -> list[dict]:
    """
    A buyable entry per base weapon type.

    The compendium panel lists entries, not types, so without these you could
    look up a „Militech Ronin" but not the plain „Karabin szturmowy" that the
    starting-gear tables actually hand out.
    """
    entries: list[dict] = []
    for key, weapon_type in types.items():
        unarmed = key in UNARMED_TYPES
        if weapon_type.get("cost") is None and not unarmed:
            continue
        entry = {
            "id": f"weapon.{slugify(key)}",
            "category": "weapon",
            "name": weapon_type["name"],
            "nameOriginal": weapon_type.get("nameOriginal"),
            "weaponTypeId": weapon_type["id"],
            "quality": "standard",
            # #17: gołe ręce nie mają ceny, bo nikt ich nie kupuje — ale bez
            # wpisu nie było czego wziąć na kartę, a atak wręcz bez broni
            # wymaga wiersza typu Bijatyka. Zero, żeby gracz wziął je sam.
            "cost": 0 if unarmed else weapon_type["cost"],
            "source": weapon_type.get("source") or (f"{SOURCE}, s. {page}" if page else SOURCE),
        }
        if unarmed:
            entry["description"] = (
                "Gołe ręce — nie kupuje się ich. Obrażenia zależą od Budowy Ciała atakującego."
            )
        # #18: granat to amunicja kupowana na sztuki (s. 344), więc jeden wpis
        # to jeden granat — wiersz na karcie od razu ma go w „magazynku".
        if weapon_type.get("thrown") and weapon_type.get("magazine") is None:
            entry["magazine"] = 1
        if weapon_type.get("costCategory"):
            entry["costCategory"] = weapon_type["costCategory"]
        if weapon_type.get("features"):
            entry["features"] = weapon_type["features"]
        # The shop and the compendium card show the entry's text only, so the
        # type's own note (melee examples, how a grenade is thrown) travels
        # with it — without it the plain „Lekka broń biała" had no text at all.
        parts = [] if unarmed else [weapon_type.get("description")]
        # The ammunition type is printed under the magazine size and is what a
        # player actually has to buy, but it is not a weapon-type field.
        if weapon_type.get("ammunition") and not weapon_type.get("thrown"):
            parts.append(f"Standardowa amunicja: {weapon_type['ammunition']}.")
        if any(parts):
            entry["description"] = " ".join(part for part in parts if part)
        entries.append({key: value for key, value in entry.items() if value is not None})
    return entries


def parse_exotics(market: str, gear: str, overrides: dict) -> list[dict]:
    """
    The exotic weapon table (s. 95) and its price list (s. 348).

    Driven by the names in `manual-overrides.json`, not by a regex over the
    price list: half of these are product names with digits in them („Malorian
    Arms 3516", „Rhinemetall EMG-86"), so no pattern can tell where the name
    ends and the price begins. They are also the one class of name that would
    be pure rulebook content in the repo, which is exactly what the private
    overrides file is for. Prices and descriptions still come from the book —
    the overrides only say which weapon to look for and what base type it
    behaves like.
    """
    price_line, offset = table_line(market, "BrońCenaPistolet")
    page = page_of(market, offset)
    flat = clean(price_line).replace("BrońCena", " ")
    prose, _ = section(gear, "BrońOpis i informacjeCena", "### DODATKI DO BRONI")
    prose_flat = clean(prose)

    mapping: dict[str, dict] = overrides.get("exoticWeapons", {})
    if not mapping:
        warn("broń egzotyczna: manual-overrides.json nie zawiera sekcji exoticWeapons")
    # The s. 95 table spells two of these differently from the price list, so
    # the cell boundaries have to be looked for under the spelling it uses.
    names = [rule.get("descriptionName", name) for name, rule in mapping.items()]

    entries: list[dict] = []
    for name, rule in mapping.items():
        found = flat.find(name)
        if found == -1:
            warn(f"broń egzotyczna „{name}”: nie ma jej w cenniku podręcznika — pominięta")
            continue
        match = EXOTIC_PRICE.match(flat, found + len(name))
        if not match:
            warn(f"broń egzotyczna „{name}”: nie odczytałem ceny — pominięta")
            continue
        cost, band = price(match.group("cost"), match.group("band"), f"broń egzotyczna „{name}”")
        category = rule.get("category", "weapon")
        entry: dict = {
            "id": f"{category if category != 'criticalInjury' else 'injury'}.{slugify(name)}",
            "category": category,
            "name": name,
            "cost": cost,
            "source": f"{SOURCE}, s. {page}" if page else SOURCE,
        }
        if category == "weapon":
            entry["weaponTypeId"] = rule.get("weaponTypeId")
            entry["quality"] = rule.get("quality", "standard")
            # RAW: „nie da się ich wyposażyć w Dodatki ani załadować amunicją
            # inną niż podstawowa" — exotics have no attachment slots at all.
            entry["attachmentSlots"] = rule.get("attachmentSlots", 0)
        if band:
            entry["costCategory"] = band
        for field in ("damage", "rof", "hands", "magazine", "concealable", "features"):
            if field in rule:
                entry[field] = rule[field]
        description = describe_exotic(prose_flat, rule.get("descriptionName", name), names)
        if description:
            entry["description"] = description
        entries.append(entry)
    return entries


def describe_exotic(prose: str, name: str, names: list[str]) -> str | None:
    """Text between this weapon's name and the next one in the s. 95 table."""
    start = prose.find(name)
    if start == -1:
        return None
    start += len(name)
    stops = [
        found for other in names if other != name and (found := prose.find(other, start)) != -1
    ]
    stop = min(stops) if stops else len(prose)
    # The s. 95 table prints the price at the end of every cell.
    body = re.sub(r"\d[\d\s]*\s*ed\s*\([^)]*\)\s*$", "", prose[start:stop]).strip(" .,–—")
    return clean(body)[:DESCRIPTION_MAX] or None


# --- weapon attachments -------------------------------------------------------

# „TypZwykłyPrzedłużonyBębnowyŚredni pistolet 121836 Ciężki pistolet 81428 …"
# (s. 344): trzy liczby zlepione w jedną, a nagłówek tabeli zlepiony z pierwszym
# wierszem. Rozcina to `split_on_anchors` po nazwach typów broni — nagłówek nie
# jest nazwą, więc odpada sam, a „Ciężki pistolet maszynowy” wygrywa z „Ciężkim
# pistoletem” schowanym w środku.
MAGAZINE_NUMBERS = re.compile(r"^\s*(?P<nums>\d{2,9})\b")


def split_magazine_numbers(glued: str, standard: int) -> tuple[int, int] | None:
    """Rozdziela „1428" na (14, 28), wiedząc, że zwykły magazynek to 8.

    Trzy liczby są wydrukowane bez separatora, ale pierwsza jest znana — to
    magazynek z tabeli broni — więc wiersz jest zakotwiczony, nie zgadywany.
    Reszta ma dokładnie jeden podział zgodny z porządkiem tabeli (zwykły ≤
    wydłużony ≤ bębnowy); wiersz z dwoma albo zerem takich podziałów idzie do
    ostrzeżeń, bo po cichu wybrany bęben kłamie do końca kampanii.
    """
    head = str(standard)
    if not glued.startswith(head):
        return None
    rest = glued[len(head):]
    found = [
        (int(rest[:cut]), int(rest[cut:]))
        for cut in range(1, len(rest))
        if not rest[:cut].startswith("0") and not rest[cut:].startswith("0")
    ]
    plausible = [
        (extended, drum)
        for extended, drum in found
        if standard <= extended <= drum <= 500
    ]
    if len(plausible) != 1:
        return None
    return plausible[0]


def parse_magazine_table(market: str, types: dict[str, dict]) -> None:
    """Dokłada typom broni kolumny „Wydłużony" i „Bębnowy" (s. 344)."""
    text, _ = section(market, "### TABELA MAGAZYNKÓW", "AMUNICJA")
    body = clean(text)
    ranged = {
        label: key
        for label, key in MANUAL_WEAPON_TYPES.items()
        if key in types and not types[key].get("melee")
    }
    seen: set[str] = set()
    for label, chunk in split_on_anchors(body, list(ranged)):
        key = ranged[label]
        numbers = MAGAZINE_NUMBERS.match(chunk)
        if not numbers:
            continue
        seen.add(label)
        standard = types[key].get("magazine")
        if not isinstance(standard, int):
            warn(f"tabela magazynków: „{label}” nie ma magazynka w tabeli broni")
            continue
        columns = split_magazine_numbers(numbers.group("nums"), standard)
        if columns is None:
            warn(
                f"tabela magazynków: nie rozdzieliłem liczb „{numbers.group('nums')}” "
                f"dla „{label}” (magazynek {standard})"
            )
            continue
        types[key]["magazineExtended"], types[key]["magazineDrum"] = columns
    missing = [label for label in ranged if label not in seen]
    if missing:
        warn(f"tabela magazynków: brak wierszy dla {', '.join(missing)}")


# Wiersz ceny, np. „Cena: 100 ed (Premium)".
ATTACHMENT_PRICE = re.compile(
    r"Cena:\s*(?P<cost>\d[\d\s]*)\s*ed\s*\(\s*(?P<band>[^)]+)\)", re.IGNORECASE
)

# „Zajmuje 2 gniazda na dodatki" / „Wykorzystuje 2 gniazda na dodatki".
ATTACHMENT_SLOTS = re.compile(r"(?:Zajmuje|Wykorzystuje)\s*(?P<n>\d)\s*gniazd", re.IGNORECASE)

# „Po zamontowaniu tego dodatku broni nie da się ukryć pod ubraniem."
ATTACHMENT_NO_CONCEAL = re.compile(r"nie\s+da\s+się\s+ukryć", re.IGNORECASE)

# Który z ośmiu wierszy jest który — i to, czego proza nie mówi liczbami.
#
# Ceny, liczbę gniazd i zdanie „nie da się ukryć" czyta się z podręcznika; ta
# tabela niesie wyłącznie to, co wiersz mówi słowami: do jakiej broni pasuje
# i jaką drugą broń doczepia. Rozdział jest celowy — zmiana ceny w książce
# ląduje tu sama, a zmiana reguły wymaga człowieka.
ATTACHMENT_RULES: dict[str, dict] = {
    "Bagnet": {
        "id": "attachment.bayonet",
        # „wszystkich broni dystansowych … korzystających z Umiejętności Broń długa"
        "fit": {"skillIds": ["shoulder-arms"]},
        # „tę broń można też wykorzystać jak lekką broń białą"
        "secondary": {"weaponTypeId": "weapon-type.light-melee"},
    },
    "Magazynek bębnowy": {
        "id": "attachment.drum-magazine",
        # „wszystkich broni dystansowych prócz broni egzotycznych oraz łuków i kuszy"
        "fit": {"notSkillIds": ["archery"], "needsMagazine": True},
        "magazine": "drum",
        "exclusiveGroup": "magazine",
    },
    "Wydłużony magazynek": {
        "id": "attachment.extended-magazine",
        "fit": {"notSkillIds": ["archery"], "needsMagazine": True},
        "magazine": "extended",
        "exclusiveGroup": "magazine",
    },
    "Granatnik podwieszany": {
        "id": "attachment.underbarrel-grenade-launcher",
        "fit": {"skillIds": ["shoulder-arms"]},
        # „jako Granatnik z tylko jednym granatem w magazynku"
        "secondary": {"weaponTypeId": "weapon-type.grenade-launcher", "magazine": 1},
    },
    "Celownik noktowizyjny (podczerwień)": {
        "id": "attachment.night-sight",
        "fit": {},
        "ignoresObscurement": True,
    },
    "Strzelba podwieszana": {
        "id": "attachment.underbarrel-shotgun",
        "fit": {"skillIds": ["shoulder-arms"]},
        # „jako Strzelbę z tylko dwoma pociskami w magazynku"
        "secondary": {"weaponTypeId": "weapon-type.shotgun", "magazine": 2},
    },
    "Złącze smartguna": {
        "id": "attachment.smartgun-link",
        "fit": {},
        # „wykonując atak dystansowy smartgunem, dodajesz +1 do wyniku Testu"
        "attackBonus": 1,
        # „musisz być z nim połączony za pomocą złączy interfejsu lub uchwytu
        # podskórnego" — po nazwie, bo id powstają właśnie z tych nazw.
        "requiresCyberware": ["Złącza interfejsu", "Uchwyt podskórny"],
    },
    "Snajperska luneta celownicza": {
        "id": "attachment.sniper-scope",
        "fit": {},
        # „do celu odległego o co najmniej 51 metrów z broni w trybie jednego
        # strzału lub wykonując Celowanie, możesz dodać +1 do Testu"
        "rangedBonus": {
            "bonus": 1,
            "minMetres": 51,
            "singleOnly": True,
            "whenAimed": True,
            "conflictsWith": ["Teleskop"],
        },
    },
}


def describe_attachment(prose: str, label: str) -> str | None:
    """Akapit „Pasuje do:" bez wiersza ceny, który go otwiera."""
    text = ATTACHMENT_PRICE.sub("", prose)
    text = text.replace(label, "", 1).strip(" -–—•\n\t")
    text = re.sub(r"^Pasuje do:\s*", "Pasuje do: ", text)
    text = re.sub(r"\s+", " ", text).strip()
    # The next item's „### NAZWA" heading: the chunk stops at the name, so the
    # hashes in front of it stayed at the end of this description.
    text = re.sub(r"[\s#]+$", "", text)
    return text[:DESCRIPTION_MAX] if text else None


def attachment_chunks(body: str, labels: list[str]) -> dict[str, str]:
    """Opis każdego dodatku, wycięty po nagłówku pisanym WERSALIKAMI.

    Nazwa dodatku pada w tej sekcji trzy razy i tylko jedno z tych wystąpień
    otwiera opis: w zbiorczej tabelce cen („Bagnet 100 ed (Premium)"), jako
    nagłówek własnego akapitu („BAGNET Cena: …") i w środku prozy sąsiada („Aby
    złącze smartguna działało…"). Wersaliki są jedyną formą, która znaczy
    „tu zaczyna się opis" — dopasowanie ignorujące wielkość liter brało ostatnie
    zdanie prozy i gubiło cenę złącza smartguna.
    """
    upper = {label.upper(): label for label in labels}
    pattern = "|".join(re.escape(key) for key in sorted(upper, key=len, reverse=True))
    matches = list(re.finditer(pattern, body))
    chunks: dict[str, str] = {}
    for index, match in enumerate(matches):
        stop = matches[index + 1].start() if index + 1 < len(matches) else len(body)
        label = upper[match.group(0)]
        chunks.setdefault(label, body[match.end() : stop])
    return chunks


def parse_attachments(market: str) -> list[dict]:
    """Osiem wierszy z „DODATKI DO BRONI" (s. 342–344)."""
    text, offset = section(market, "### DODATKI DO BRONI", "### TABELA MAGAZYNKÓW")
    body = clean(text)
    page = page_of(market, offset)
    chunks = attachment_chunks(body, list(ATTACHMENT_RULES))

    entries: list[dict] = []
    for label, rule in ATTACHMENT_RULES.items():
        prose = chunks.get(label, "")
        if not prose:
            warn(f"dodatki do broni: nie znalazłem opisu „{label}”")
            continue
        price_match = ATTACHMENT_PRICE.search(prose)
        if price_match:
            cost, band = price(
                price_match.group("cost"), price_match.group("band"), f"dodatek „{label}”"
            )
        else:
            warn(f"dodatki do broni: „{label}” nie ma ceny")
            cost, band = None, None
        entry: dict = {
            "id": rule["id"],
            "name": label,
            "category": "attachment",
            "cost": cost,
            "source": f"{SOURCE}, s. {page}" if page else SOURCE,
            "fit": rule["fit"],
        }
        if band:
            entry["costCategory"] = band
        slots_match = ATTACHMENT_SLOTS.search(prose)
        if slots_match:
            entry["slots"] = int(slots_match.group("n"))
        if ATTACHMENT_NO_CONCEAL.search(prose):
            entry["blocksConcealment"] = True
        for field in (
            "magazine",
            "attackBonus",
            "requiresCyberware",
            "rangedBonus",
            "ignoresObscurement",
            "secondary",
            "exclusiveGroup",
        ):
            if field in rule:
                entry[field] = rule[field]
        description = describe_attachment(prose, label)
        if description:
            entry["description"] = description
        entries.append(entry)
    return entries


# --- cyberware ---------------------------------------------------------------

# Each family of the cyberware tables, in the order the chapter prints them.
# The marker is the heading the glued table opens with; the last one is bounded
# by the section that follows the tables entirely.
CYBERWARE_SECTIONS: list[tuple[str, str]] = [
    ("fashionware", "CYBORGIZACJE CYBERMODA"),
    ("neuralware", "CYBERSYNAPSY (CYBORGIZACJA PODSTAWOWA"),
    ("cyberoptics", "CYBEROPTYKA (CYBORGIZACJA PODSTAWOWA"),
    ("cyberaudio", "CYBERAUDIO (CYBORGIZACJA PODSTAWOWA"),
    ("internal", "CYBORGIZACJE WEWNĘTRZNE"),
    ("external", "CYBORGIZACJE ZEWNĘTRZNE"),
    ("cyberlimb", "CYBERKOŃCZYNY (CYBORGIZACJA PODSTAWOWA"),
    ("borgware", "BORGIZACJE Nazwa"),
]
CYBERWARE_END = "### ULEPSZENIA SPRZĘTOWE CYBERDEKU"

# The whole table is cut on this: „500 ed (Kosztowny)7 (2k6)" is the only shape
# that repeats once per row and never inside a description. Anchoring on names
# is impossible here — unlike weapons and armour, the rulebook never lists the
# cyberware names anywhere else, so there is nothing to anchor on.
CYBERWARE_TAIL = re.compile(
    r"(?P<cost>\d[\d ]*)\s*ed\s*\(\s*(?P<band>[^)]{2,30}?)\s*\)\s*"
    r"(?P<uc>\d+)\s*(?:\(\s*(?P<dice>[^)]*?)\s*\)|Nd\.)"
)
# „Nazwa Montaż…" — the mount column is one of four fixed words. It is usually
# glued straight onto the description („GaleriaPo udanej"), so the boundary is
# „a capital letter or whitespace", not `\b`: between „a" and „P" there is none.
CYBERWARE_MOUNT = re.compile(
    r"^(?P<name>.{2,70}?)\s*(?P<mount>Galeria|Klinika|Szpital|Nd\.)(?=\s|[A-ZŁŚŻĆÓĘĄŃ]|$)"
)
# „500 ed (Kosztowny) lub 1000 ed (B. kosztowny)" — a row with two prices
# (Skill Chip, s. 359). The tail takes the second one, so the first would stay
# glued to the end of the description (backlog of 04.12); the entry keeps the
# higher price, as decided in 59a („one price from the compendium").
CYBERWARE_ALT_PRICE = re.compile(r"\s*\d[\d ]*\s*ed\s*\([^)]{2,30}\)\s*lub\s*$")
CYBERWARE_MOUNTS = {"Galeria": "gallery", "Klinika": "clinic", "Szpital": "hospital", "Nd.": "none"}
# Repeated column header of a table continued on the next page.
CYBERWARE_HEADER = re.compile(r"Nazwa\s*Montaż\s*Opis i informacje\s*Cena\s*UC")
# „Ma 5 gniazd na modyfikacje…", „Każde cyberoko ma 3 gniazda…"
CYBERWARE_SLOTS = re.compile(r"\bma\s+(?P<slots>\d+)\s+gniazd", re.IGNORECASE)
# „zajmuje 2 gniazda modyfikacji" / „nie zajmuje gniazda modyfikacji"
CYBERWARE_SLOT_COST = re.compile(r"(?P<no>nie\s+)?zajmuje\s+(?:(?P<n>\d+)\s+)?gniazd", re.IGNORECASE)
# „Wymaga sprzęgu neuralnego", „Wymaga dwojga cyberoczu, sparowania i…"
CYBERWARE_REQUIRES = re.compile(r"Wymaga\s+(?P<what>[^.,]{3,60})")
# A chip pushed into a chip socket does not eat the neural link's own slots
# („Modyfikacja gniazda czipów nie zajmuje gniazd modyfikacji sprzęgu").
CYBERWARE_CHIP = "Modyfikacja gniazda czipów"
# Stage 76a (MG's decision of 02.12): the socket itself takes one neural link
# slot and holds one chip; the chips sit in sockets („Wymaga gniazda czipów").
CYBERWARE_CHIP_SOCKETS = re.compile(
    r"instalację\s+(?P<n>jednej|\d+)\s+modyfikacji\s+gniazda\s+czipów", re.IGNORECASE
)
CYBERWARE_NEEDS_CHIP_SOCKET = re.compile(r"gniazd\w*\s+czip", re.IGNORECASE)
# „zajmuje gniazdo modyfikacji cybersynaps" — a limb option living in the link.
CYBERWARE_NEURAL_SLOT = re.compile(r"zajmuje\s+gniazd\w*\s+modyfikacji\s+cybersynaps", re.IGNORECASE)
# „Wymaga dwojga cyberoczu i sparowania" — one piece in each eye or leg.
CYBERWARE_PAIRED = re.compile(r"sparowani|dwojga\s+cyberocz|dwóch\s+cybernóg", re.IGNORECASE)
# Stage 79d1 (B3): an option the book allows as the only piece in a meat arm or
# leg, plus the standard hand and foot, which do not count there at all — both
# say so by naming the biological limb.
CYBERWARE_BIO_LIMB = re.compile(
    r"w\s+(?:ręce|nodze)\s+biologicznej|w\s+(?:rękę|nogę)\s+biologiczną", re.IGNORECASE
)
# Stage 79d1 (B5): extra option slots in another family (the audio harness).
CYBERWARE_EXTRA_SLOTS = re.compile(
    r"do\s+(?P<n>\d+)\s+dodatkowych\s+modyfikacji\s+(?P<family>cyberaudio|cyberoptyki|cybersynaps)",
    re.IGNORECASE,
)
CYBERWARE_EXTRA_FAMILIES = {
    "cyberaudio": "cyberaudio",
    "cyberoptyki": "cyberoptics",
    "cybersynaps": "neuralware",
}


def parse_cyberware(market: str) -> list[dict]:
    """The eight cyberware tables of s. 358–366, one entry per printed row."""
    bounds = []
    for _, marker in CYBERWARE_SECTIONS:
        index = market.find(marker)
        if index == -1:
            warn(f"cyborgizacje: nie znalazłem tabeli „{marker}”")
        bounds.append(index)
    stop = market.find(CYBERWARE_END)
    if stop == -1:
        stop = len(market)

    entries: list[dict] = []
    seen: set[str] = set()
    for index, (family, marker) in enumerate(CYBERWARE_SECTIONS):
        begin = bounds[index]
        if begin == -1:
            continue
        end = next((value for value in bounds[index + 1 :] if value != -1), stop)
        text = clean(market[begin:end])
        page = page_of(market, begin)
        cursor = 0
        # Stage 76a: the limb table prints the arm and its options first, then
        # the leg and its own — an option with nothing in „Wymaga" (claws) is
        # in the block of the last foundation printed above it.
        limb_block: str | None = None
        for tail in CYBERWARE_TAIL.finditer(text):
            head = text[cursor : tail.start()]
            cursor = tail.end()
            # Drop the table heading and any repeated column header; whatever is
            # left of the last one is the row's own name and description.
            header = None
            for header in CYBERWARE_HEADER.finditer(head):
                pass
            if header:
                head = head[header.end() :]
            elif index == 0 or head.startswith(marker):
                head = head[len(marker) :] if head.startswith(marker) else head
            # Leading dots are leftovers of the heading; the trailing one is the
            # description's own full stop and has to survive.
            head = head.strip().lstrip(".").strip()
            head = CYBERWARE_ALT_PRICE.sub("", head)
            entry = build_cyberware(family, head, tail, page)
            if not entry:
                continue
            if family == "cyberlimb":
                limb = cyberware_limb(entry, limb_block)
                if entry.get("foundation"):
                    limb_block = limb
                if limb and limb != "any":
                    entry["limb"] = limb
            # „Zmiantakty" is printed twice — once as fashionware and once as a
            # cyberoptics option, with different Humanity costs. Two rows in the
            # book are two entries here, so the second one takes its family into
            # the id rather than being dropped.
            if entry["id"] in seen:
                entry["id"] = f"{entry['id']}-{family}"
            if entry["id"] in seen:
                warn(f"cyborgizacje: powtórzone id „{entry['id']}” — pomijam")
                continue
            seen.add(entry["id"])
            entries.append(entry)
    return entries


def build_cyberware(family: str, head: str, tail: re.Match[str], page: int | None) -> dict | None:
    mount = CYBERWARE_MOUNT.search(head)
    if not mount:
        warn(f"cyborgizacje ({family}): nie odczytałem nazwy w „{head[:60]}…”")
        return None
    name = clean(mount.group("name")).strip(" .,–—")
    # The dump doubles hyphens where the PDF broke a word across lines.
    name = re.sub(r"-{2,}", "", name)
    if not name:
        warn(f"cyborgizacje ({family}): pusta nazwa w „{head[:60]}…”")
        return None
    description = clean(head[mount.end() :]).lstrip(" .")
    cost, band = price(tail.group("cost"), tail.group("band"), f"cyborgizacja „{name}”")

    entry: dict = {
        "id": f"cyberware.{slugify(name)}",
        "category": "cyberware",
        "name": name,
        "type": family,
        "install": CYBERWARE_MOUNTS[mount.group("mount")],
        "cost": cost,
        "description": description[:DESCRIPTION_MAX],
        "source": f"{SOURCE}, s. {page}" if page else SOURCE,
    }
    if band:
        entry["costCategory"] = band

    # „7 (2k6)": a flat 7 at character creation, a roll of 2k6 in play (s. 111).
    fixed = int(tail.group("uc"))
    if fixed > 0:
        entry["humanityLossFixed"] = fixed
    dice = (tail.group("dice") or "").strip()
    notation = re.search(r"(\d+)\s*[kd]\s*6", dice, re.IGNORECASE)
    if notation:
        entry["humanityLoss"] = f"{notation.group(1)}k6"
        if "/2" in dice:
            entry["humanityLossHalved"] = True
    elif fixed > 0:
        warn(f"cyborgizacja „{name}”: UC {fixed} bez notacji kości")

    slots = CYBERWARE_SLOTS.search(description)
    if slots:
        entry["foundation"] = True
        entry["slots"] = int(slots.group("slots"))
    else:
        cost_match = CYBERWARE_SLOT_COST.search(description)
        sockets = CYBERWARE_CHIP_SOCKETS.search(description)
        if sockets:
            # The socket's own text says chips do not take link slots; the
            # socket itself does (stage 76a) — so the default one stays.
            entry["chipSockets"] = 1 if sockets.group("n") == "jednej" else int(sockets.group("n"))
        elif CYBERWARE_CHIP in description or (cost_match and cost_match.group("no")):
            entry["slotCost"] = 0
        elif cost_match and cost_match.group("n"):
            entry["slotCost"] = int(cost_match.group("n"))
        if family != "neuralware" and CYBERWARE_NEURAL_SLOT.search(description):
            entry["slotFamily"] = "neuralware"
    if family == "cyberlimb" and not entry.get("foundation") and not entry.get("slotFamily"):
        if CYBERWARE_BIO_LIMB.search(description):
            entry["bioLimb"] = True
    extra = CYBERWARE_EXTRA_SLOTS.search(description)
    if extra:
        entry["extraSlots"] = int(extra.group("n"))
        entry["extraSlotsFamily"] = CYBERWARE_EXTRA_FAMILIES[extra.group("family").lower()]
    requires = CYBERWARE_REQUIRES.search(description)
    if requires:
        entry["requires"] = clean(requires.group("what"))
        if CYBERWARE_NEEDS_CHIP_SOCKET.search(entry["requires"]) and "chipSockets" not in entry:
            entry["chip"] = True
        if CYBERWARE_PAIRED.search(requires.group(0) + description[requires.end() : requires.end() + 40]):
            entry["paired"] = True
    return entry


def cyberware_limb(entry: dict, block: str | None) -> str | None:
    """Stage 76a: arm, leg or either — from „Wymaga", the foundation's own name,
    or the block of the table the option is printed in."""
    if entry.get("slotFamily"):
        return None  # sits in the neural link, not in a limb
    name = entry["name"].lower()
    if entry.get("foundation"):
        if "ręk" in name or "ramię" in name:
            return "arm"
        if "nog" in name:
            return "leg"
        return None
    requires = entry.get("requires", "").lower()
    arm = "cyberręk" in requires
    leg = "cybernog" in requires or "cybernóg" in requires
    if arm and leg:
        return "any"
    if arm:
        return "arm"
    if leg:
        return "leg"
    return block


# --- critical injuries -------------------------------------------------------

QUICK_FIX = r"Nd\.|Pierwsza pomoc lub Ratownictwo medyczne\s*PT\s*\d+|Ratownictwo medyczne\s*PT\s*\d+"
TREATMENT = (
    r"Ratownictwo medyczne PT \d+ lub Chirurgia PT \d+|Ratownictwo medyczne lub Chirurgia PT \d+"
    r"|Chirurgia PT \d+|Łatanie trwale usuwa\s*Efekt tej Rany\.?"
)
INJURY_TAIL = re.compile(rf"\s*(?P<quick>{QUICK_FIX})\s*(?P<treat>{TREATMENT})\s*$")
DEATH_SAVE_PENALTY = re.compile(
    r"\+(\d)\s+do\s+podstawowej\s+trudności\s+Testu\s+Przeżywalności", re.IGNORECASE
)
# „-4 do Ruchu (minimum 1)" -> movePenalty: -4 (stage 14c): the turn budget
# enforces it, so it has to be a number rather than a sentence.
MOVE_PENALTY = re.compile(r"[-−–]\s*(\d)\s+do\s+Ruchu", re.IGNORECASE)
# Stage 14e: the four machine effects the turn hooks read. Each one is a
# sentence the rulebook repeats verbatim across several rows, which is exactly
# what makes a regex the right tool — the alternative is a hand-kept list of
# injury names in the engine, and then a GM's own row does nothing.
# The lookahead matters: „nie możesz wykonać Akcji Ruchu" is a *different*
# injury (the ears), and without it every torn ear would also lose its Action.
NO_ACTION_NEXT_TURN = re.compile(
    r"kolejnej\s+Turze\s+nie\s+możesz\s+wykonać\s+Akcji(?!\s+Ruchu)", re.IGNORECASE
)
# „Jeśli w swojej Turze przemieściłeś się ponad 4 m … nie możesz wykonać Akcji Ruchu"
NO_MOVE_AFTER_RUN = re.compile(
    r"przemieściłeś\s+się\s+ponad\s+4\s*m[^.]*?nie\s+możesz\s+wykonać\s+Akcji\s+Ruchu",
    re.IGNORECASE,
)
# „Na koniec każdej Tury, w której przemieściłeś się ponad 4 m … ponownie
# otrzymujesz obrażenia dodatkowe tej rany"
DOT_AFTER_RUN = re.compile(
    r"przemieściłeś\s+się\s+ponad\s+4\s*m[^.]*?ponownie\s+otrzymujesz\s+obrażenia", re.IGNORECASE
)
NO_DODGE = re.compile(r"[Nn]ie\s+możesz\s+Unikać\s+ataków")
# „-2 do wszystkich Akcji" — the flat penalty every Check from the sheet carries.
# Only when the sentence ends there: „-4 do wszystkich Akcji wykonywanych tą
# ręką" and „…związanych z mówieniem" are conditional, and a VTT that cannot
# tell which hand is holding what (POMYSLY, 30.07) must not pretend otherwise.
# Those two stay prose the GM applies by hand, which is the honest answer.
ACTION_PENALTY = re.compile(
    r"[-−–]\s*(\d)\s+do\s+wszystkich\s+Akcji(?=\s*[.,]|\s*$)", re.IGNORECASE
)
# „Pomnóż obrażenia głowy, które przejdą przez OB pancerza, x 3 (a nie x 2)"
# (s. 188). Liczba na wierszu rany, nie stała w silniku — dokładnie z tego
# powodu, z którego `movePenalty` jest liczbą: własny wiersz MG ma działać tak
# samo jak drukowany.
HEAD_MULTIPLIER = re.compile(r"Pomnóż\s+obrażenia\s+głowy[^.]*?x\s*(\d)", re.IGNORECASE)
# Kara, której VTT nie zastosuje samo — liczba plus warunek słowami podręcznika.
# Płaska „-2 do wszystkich Akcji" i „-N do Ruchu" mają własne pola i wypadają
# niżej; zostaje siedem ran, których efekt do 29.08 istniał wyłącznie w prozie.
CONDITIONAL_PENALTY = re.compile(
    r"[-−–]\s*(?P<value>\d)\s+do\s+(?P<what>[^.]{3,110}?)\s*(?=[.,]|$)", re.IGNORECASE
)


def conditional_penalty(effect: str) -> dict | None:
    """Pierwsza kara warunkowa w opisie efektu rany, albo None."""
    for match in CONDITIONAL_PENALTY.finditer(effect):
        what = " ".join(match.group("what").split())
        low = what.lower()
        # Te trzy mają własne pola: actionPenalty, movePenalty, deathSavePenalty.
        # Porównanie jest dokładne, nie prefiksowe — „wszystkich Akcji
        # wykonywanych tą ręką" **jest** karą warunkową i musi tu zostać.
        if low == "wszystkich akcji" or low.startswith(("ruchu", "podstawowej trudności")):
            continue
        return {"value": -int(match.group("value")), "condition": what[:CONDITION_MAX]}
    return None


# The injury name is glued to its effect. The effect always starts with a
# capital („rękaRęka zostaje"), a signed modifier („płuco-2 do Ruchu") or a
# space before either of those.
NAME_END = re.compile(r"(?<=[a-ząćęłńóśźż])(?=[A-ZŁŚŻĆÓĘĄŃ])|(?<=[a-ząćęłńóśźż])(?=[-+]\d)|\s(?=[A-ZŁŚŻĆÓĘĄŃ+-])")


def parse_injury_table(chapter: str, start: str, end: str, table: str) -> list[dict]:
    text, offset = section(chapter, start, end)
    page = page_of(chapter, offset)
    flat = clean(text)

    positions: list[tuple[int, int]] = []
    cursor = 0
    for roll in range(ROLL_MIN, ROLL_MAX + 1):
        match = re.compile(rf"(?<!\d){roll}\s(?=[A-ZŁŚŻĆÓĘĄŃ])").search(flat, cursor)
        if not match:
            warn(f"rany krytyczne ({table}): brak wiersza dla wyniku {roll}")
            continue
        positions.append((roll, match.end()))
        cursor = match.end()

    injuries: list[dict] = []
    for index, (roll, begin) in enumerate(positions):
        stop = positions[index + 1][1] - 3 if index + 1 < len(positions) else len(flat)
        body = flat[begin:stop].strip()
        tail = INJURY_TAIL.search(body)
        quick_fix = treatment = None
        if tail:
            quick_fix = mend_glue(clean(tail.group("quick")))
            treatment = mend_glue(clean(tail.group("treat")))
            body = body[: tail.start()].strip()
        else:
            warn(f"rany krytyczne ({table}, {roll}): nie odczytałem Łatania i Leczenia")

        split = NAME_END.search(body, 3)
        if not split:
            warn(f"rany krytyczne ({table}, {roll}): nie rozdzieliłem nazwy od efektu")
            continue
        name = body[: split.start()].strip()
        effect = body[split.start() :].strip()
        entry: dict = {
            "id": f"injury.{table}-{slugify(name)}",
            "category": "criticalInjury",
            "name": name,
            "table": table,
            "roll": roll,
            "description": effect[:DESCRIPTION_MAX],
            "cost": None,
            "source": f"{SOURCE}, s. {page}" if page else SOURCE,
        }
        if quick_fix:
            entry["quickFix"] = quick_fix
        if treatment:
            entry["treatment"] = treatment
        penalty = DEATH_SAVE_PENALTY.search(effect)
        if penalty:
            entry["deathSavePenalty"] = int(penalty.group(1))
        slowed = MOVE_PENALTY.search(effect)
        if slowed:
            entry["movePenalty"] = -int(slowed.group(1))
        if NO_ACTION_NEXT_TURN.search(effect):
            entry["noActionNextTurn"] = True
        if NO_MOVE_AFTER_RUN.search(effect):
            entry["noMoveAfterRun"] = True
        if DOT_AFTER_RUN.search(effect):
            entry["dotAfterRun"] = True
        if NO_DODGE.search(effect):
            entry["noDodge"] = True
        flat_penalty = ACTION_PENALTY.search(effect)
        if flat_penalty:
            entry["actionPenalty"] = -int(flat_penalty.group(1))
        skull = HEAD_MULTIPLIER.search(effect)
        if skull:
            entry["headDamageMultiplier"] = int(skull.group(1))
        # Kara warunkowa tylko wtedy, gdy nie ma już płaskiej: rana z „-2 do
        # wszystkich Akcji" nie potrzebuje przypomnienia, bo silnik ją odejmuje.
        if not flat_penalty:
            conditional = conditional_penalty(effect)
            if conditional:
                entry["conditionalPenalty"] = conditional
        injuries.append(entry)
    return injuries


# --- roles -------------------------------------------------------------------


def role_abilities(chapter: str) -> dict[str, str]:
    """Reads the „Zdolnością Specjalną X jest Y" sentences for the report."""
    found: dict[str, str] = {}
    for match in re.finditer(
        r"Zdolnością Specjalną (?P<role>[^.]{3,20}?) (?:jest|są) (?P<ability>[^.]{3,40})\.", chapter
    ):
        found[" ".join(match.group("role").split())] = " ".join(match.group("ability").split())
    return found


# --- output ------------------------------------------------------------------


def write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def add_extra_types(types: list[dict], overrides: dict) -> list[dict]:
    """Weapon type rows the book never prints as rows.

    A grenade is ammunition in the rulebook, bought by the piece and thrown with
    Athletics against the Grenade Launcher's range line (s. 177) — there is no
    „Granat" line in the weapon table to parse. The VTT needs one anyway, because
    since stage 16d a grenade is a weapon row on a sheet. It lives in the
    overrides file with its own `source` saying where each number came from.
    """
    extra: dict[str, dict] = overrides.get("weaponTypesExtra", {})
    known = {entry["id"] for entry in types}
    for type_id, row in extra.items():
        if type_id in known:
            warn(f"weaponTypesExtra: „{type_id}” już istnieje — pomijam")
            continue
        types.append({"id": type_id, **row})
    return sorted(types, key=lambda entry: entry["name"])


def apply_overrides(entries: list[dict], overrides: dict, key: str) -> list[dict]:
    """Hand-read values win over the regexes; each carries its own `source`."""
    patches: dict[str, dict] = overrides.get(key, {})
    by_id = {entry["id"]: entry for entry in entries}
    for entry_id, patch in patches.items():
        if entry_id in by_id:
            by_id[entry_id].update(patch)
        else:
            warn(f"overrides.{key}: brak wpisu o id „{entry_id}”")
    return entries


def main() -> int:
    overrides: dict = {}
    if OVERRIDES_PATH.exists():
        overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf8"))

    gear = load_chapter(CHAPTER_GEAR)
    combat = load_chapter(CHAPTER_COMBAT)
    market = load_chapter(CHAPTER_MARKET)
    roles = load_chapter(CHAPTER_ROLES)

    skills = parse_skills(gear)
    write(
        CPRED_DIR / "skills.json",
        {
            "$comment": (
                "Pełna lista umiejętności CP RED z podręcznika głównego (wyd. polskie). "
                "Plik prywatny — nadpisuje data/public/cpred/skills.json. "
                "Generowany przez tools/import/parse-manual.py."
            ),
            "source": SOURCE,
            "skills": skills,
        },
    )

    types = parse_melee_types(combat)
    types.update(parse_ranged_types(gear))
    range_dv = parse_range_dv(combat)
    autofire_dv = parse_autofire_dv(combat)
    unarmed = parse_unarmed(combat)
    half_armor = parse_half_armor_skills(combat)

    for key, table in range_dv.items():
        if key in types:
            types[key]["rangeDv"] = table
        elif key not in ("light pistol", "heavy rifle"):
            warn(f"tabela PT: typ „{key}” nie ma wiersza w tabeli broni")

    # Autofire needs both halves: the multiplier cap from the weapon's features
    # and its own DV table. A type with only one of them is a parsing failure,
    # not a weapon that fires half a burst.
    for key, table in autofire_dv.items():
        if key not in types:
            warn(f"tabela PT ognia ciągłego: typ „{key}” nie ma wiersza w tabeli broni")
            continue
        autofire_max = types[key].pop("autofireMax", None)
        if autofire_max is None:
            warn(f"ogień ciągły: typ „{key}” ma tabelę PT, ale nie ma cechy „Ogień ciągły (N)”")
            continue
        types[key]["autofire"] = {"max": autofire_max, "rangeDv": table}
    for key, weapon_type in types.items():
        if weapon_type.pop("autofireMax", None) is not None:
            warn(f"ogień ciągły: typ „{key}” ma cechę „Ogień ciągły (N)”, ale nie ma tabeli PT")

    # Brawling and martial arts are unarmed, so they have no row in the weapon
    # tables at all — the rules give them a BODY-based damage ladder instead.
    # The middle rung is the entry's damage and the ladder goes in the note.
    if unarmed and unarmed != ["1k6", "2k6", "3k6", "4k6"]:
        warn(f"bijatyka: nieoczekiwana drabinka obrażeń {unarmed}")
    for key in ("brawling", "martial arts"):
        types[key] = base_type(
            key,
            page_of(combat, combat.find("Budowa Ciała")),
            damage=unarmed[1] if len(unarmed) > 1 else "2k6",
            magazine=None,
            rof=2,
            hands=1,
            concealable=False,
            cost=None,
        )

    # Etap 31: kolumny „Wydłużony" i „Bębnowy" siedzą przy typie broni, bo
    # tabela magazynków jest czytana bronią, nie dodatkiem — jeden magazynek
    # bębnowy, dziesięć różnych odpowiedzi (s. 344).
    parse_magazine_table(market, types)

    ordered = dict(sorted(types.items(), key=lambda item: item[1]["name"]))
    weapon_types = list(ordered.values())
    apply_overrides(weapon_types, overrides, "weaponTypes")
    weapon_types = add_extra_types(weapon_types, overrides)
    for weapon_type in weapon_types:
        weapon_type.setdefault("hands", 2 if not weapon_type["melee"] else 1)
        # Broń biała i sztuki walki tną przez połowę pancerza, Bijatyka nie
        # (s. 176–178). Flaga siedzi na typie, więc własny „Nóż motylkowy" MG
        # podpięty pod Broń białą dostaje ją tak samo jak drukowany wiersz.
        if weapon_type["melee"] and weapon_type.get("skillId") in half_armor:
            weapon_type["halvesArmor"] = True
        # `cost` and `costCategory` are not part of the weapon type schema;
        # they travel to the buyable entry instead. `ammunition` stays: the
        # sheet copies the cartridge onto the weapon row (stage 16).
    page_gear = page_of(gear, gear.find("Typ broniUmiejętność"))
    entries = base_weapon_entries(ordered, page_gear)
    # #18: typy spoza tabeli broni (granat z overrides) też dostają wpis, jeśli
    # overrides podają ich cenę — bez wpisu typu nie dało się ani kupić, ani
    # wziąć z katalogu na kartę. Klucz wpisu to id typu bez przedrostka.
    extra = {
        entry["id"].removeprefix("weapon-type."): entry
        for entry in weapon_types
        if entry["id"] in overrides.get("weaponTypesExtra", {}) and entry.get("cost") is not None
    }
    entries += base_weapon_entries(extra, page_gear)
    entries += parse_exotics(market, gear, overrides)
    apply_overrides(entries, overrides, "weapons")

    # Only reported, not written: the schema stores one price per entry, and a
    # poor/excellent copy of a weapon is something the GM mints in the editor.
    quality = parse_quality_prices(market)

    # Biała lista, nie czarna: pole spoza schematu ginie tu po cichu. Kosztowało
    # to `explosive` — overrides ustawiały je Granatnikowi i Wyrzutni rakiet
    # (podręcznik, s. 92, „Eksplozja”), a ten filtr wycinał je przy zapisie, więc
    # w kampanii nic nie wybuchało mimo gotowej mechaniki obszaru z etapu 16d.
    # Potem zginęły tak samo `thrown`, `maxRangeM` i `ammoIds` (04.09) — granat
    # przestał być rzucany i leciał bez zasięgu maksymalnego, a miotacz ognia
    # przyjmował cudzy śrut. Dokładając pole do `CpredWeaponTypeInput`, dołóż je
    # również tutaj — a `dropped` niżej powie na głos, jeśli o tym zapomnisz.
    schema_fields = {
        "id", "name", "nameOriginal", "skillId", "damage", "magazine", "rof", "hands",
        "concealable", "attachmentSlots", "magazineExtended", "magazineDrum", "melee",
        "rangeDv", "autofire", "suppressive", "explosive", "halvesArmor", "ammoPatterns",
        "ammoIds", "ammunition", "thrown", "maxRangeM", "description", "source",
        "incomplete",
    }
    # Pola, które filtr zjada, a nikt ich tu nie wpisał. `cost`/`costCategory`
    # jadą do wpisu kupowalnego i mają tu ginąć — reszta to zwykle przeoczenie.
    travels_to_entry = {"cost", "costCategory", "features"}
    dropped = {
        key
        for entry in weapon_types
        for key in entry
        if key not in schema_fields and key not in travels_to_entry
    }
    for key in sorted(dropped):
        warn(f"weapon-types: pole „{key}” nie jest na białej liście — wycinam je z zapisu")
    write(
        COMPENDIUM_DIR / "weapon-types.json",
        {
            "schemaVersion": SCHEMA_VERSION,
            "source": SOURCE,
            "weaponTypes": [
                {key: value for key, value in entry.items() if key in schema_fields}
                for entry in weapon_types
            ],
        },
    )
    write(
        COMPENDIUM_DIR / "weapons-base.json",
        {"schemaVersion": SCHEMA_VERSION, "source": SOURCE, "entries": entries},
    )

    attachments = apply_overrides(parse_attachments(market), overrides, "attachments")
    write(
        COMPENDIUM_DIR / "attachments.json",
        {"schemaVersion": SCHEMA_VERSION, "source": SOURCE, "entries": attachments},
    )

    armor = apply_overrides(parse_armor(market), overrides, "armor")
    write(
        COMPENDIUM_DIR / "armor.json",
        {"schemaVersion": SCHEMA_VERSION, "source": SOURCE, "entries": armor},
    )

    cyberware = apply_overrides(parse_cyberware(market), overrides, "cyberware")
    write(
        COMPENDIUM_DIR / "cyberware.json",
        {"schemaVersion": SCHEMA_VERSION, "source": SOURCE, "entries": cyberware},
    )

    injuries = parse_injury_table(
        combat, "### RANY KRYTYCZNE CIAŁA", "### RANY KRYTYCZNE GŁOWY", "body"
    )
    injuries += parse_injury_table(
        combat, "### RANY KRYTYCZNE GŁOWY", "Śmiertelnie Ranny Gdy", "head"
    )
    apply_overrides(injuries, overrides, "criticalInjuries")
    write(
        COMPENDIUM_DIR / "critical-injuries.json",
        {"schemaVersion": SCHEMA_VERSION, "source": SOURCE, "entries": injuries},
    )

    report = {
        "source": SOURCE,
        "counts": {
            "skills": len(skills),
            "skillGroups": len({skill["group"] for skill in skills}),
            "weaponTypes": len(weapon_types),
            "weapons": len(entries),
            "attachments": len(attachments),
            "armor": len(armor),
            "cyberware": len(cyberware),
            "criticalInjuries": len(injuries),
        },
        "roleAbilities": role_abilities(roles),
        "qualityPrices": quality,
        "warnings": warnings,
    }
    write(COMPENDIUM_DIR / "import-report-manual.json", report)

    print(f"Umiejętności:     {len(skills)}")
    print(f"Typy broni:       {len(weapon_types)}")
    print(f"Bronie (wpisy):   {len(entries)}")
    print(f"Dodatki do broni: {len(attachments)}")
    print(f"Pancerze:         {len(armor)}")
    print(f"Cyborgizacje:     {len(cyberware)}")
    print(f"Rany krytyczne:   {len(injuries)}")
    if warnings:
        print(f"\nOstrzeżenia ({len(warnings)}):")
        for message in warnings:
            print(f"  ! {message}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
