# Postęp prac

Aktualizowany na koniec każdej sesji. Statusy: ⬜ nierozpoczęty · 🟨 w toku · ✅ ukończony · ⛔ wycofany.

**Ten plik czytasz w całości na starcie każdej sesji, więc ma zostać krótki.** Szczegóły mieszkają
w plikach obok — czytaj je **na żądanie, nigdy rutynowo**:

| plik                               | co w nim                                                           | kiedy czytać                                           |
| ---------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------ |
| `umowy-kodu.md`                    | gdzie dopisuje się nową rzecz — sekcja na obszar, każda z indeksem | **zanim** dołożysz coś w danym obszarze                |
| `pulapki-dev.md`                   | pułapki, które kosztowały czas — sekcje o tych samych nazwach      | **zanim** zaczniesz szukać błędu w danym obszarze      |
| `zaleglosci.md`                    | otwarte zaległości (dług oględzin, drobne braki)                   | gdy odhaczasz zaległości albo ruszasz etap z tej listy |
| `poligon.md`                       | stan sceny testowej „Poligon bojowy" i procedura oględzin          | przed oględzinami w przeglądarce                       |
| `decyzje-i-uproszczenia.md`        | świadome odstępstwa od podręcznika — **to nie są zaległości**      | gdy coś wygląda na błąd w mechanice CP RED             |
| `POMYSLY.md`                       | pomysły spoza zakresu etapów                                       | gdy masz pomysł do zapisania albo szukasz drobiazgu    |
| `archiwum/tabela-etapow.md`        | pełna tabela etapów (numer, nazwa, status, data), wyprowadzona 18.09 | gdy chcesz wiedzieć, co kryje się pod numerem etapu    |
| `archiwum/od-czego-zaczac.md`      | pełne akapity o zamkniętych etapach, wyprowadzane stąd (10.09, 18.09) | gdy wracasz do świeżo zamkniętego etapu                |
| `archiwum/dziennik-sesji.md`       | pełne notatki starszych sesji                                      | gdy potrzebujesz szczegółu konkretnej sesji            |
| `archiwum/zamkniete-zaleglosci.md` | zamknięte zaległości z diagnozą i opisem naprawy                   | gdy wraca coś, co już raz naprawiono                   |
| `archiwum/uwagi-etapow.md`         | kolumna „Uwagi" z tabeli niżej (jedno zdanie na etap, do 28)       | gdy chcesz szybkie „co było w etapie N"                |

| stan         | etapy                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------- |
| ⬜ otwarty   | **92** Refaktoryzacja kodu (🟨 w toku, `etap-92-refaktoryzacja.md`); **73** Parafraza zdań podręcznika w reszcie kodu (po 92; ~535 ciągów, plik do napisania); **66h3** stałe E2E leczenia (`49-leczenie/t66h-*`, macierz w `etap-66h-klinika-weterynaryjna.md`); **28** Wdrożenie na VPS (🟨 działa; zostały test odtworzenia na VPS, fail2ban, unattended-upgrades, monitoring); **43b**, **43c** (UI walki); T10 → T11. Zrobione, czekają na stół MG: **60**, **61**, **62**, **65**, **66** z 66b i 66e–66j, **67**, **68**, **69**, **70**, **72** |
| ✅ ukończone | 01–11, 13–20b, 23a–27f, 27h–27l, 29a–30d, 31–35, 37–42c, 43a, 44a–44d, 45, 46a1, 46a2, 46c1, 46c2, 46b1, 46b2, 47a, 47b, 48a, 48b, 48c, 49a, 49b, 50a, 50b, 50c, 51, 52, 53, 54, 55, 56, 57 (57a–57c), 58 (58a–58d), 59 (59a–59c), 63 (63a–63b; 63c wycofane 29.10), 64 (64a–64c), 71 (71a–71h2), 74 (74a–74b), 75 (75a–75d), 76 (76a–76d), 77 (77a–77d), 78 (78a–78b), 79 (79a–79z), 80 (80a–80b), 81, 82, 83 (83a–83f), 84 (84a–84e), 85, 86, 87, 88 (88a–88c), 89, 90, 91 (ostatnie zamknięte: 91, 2026-12-21, wdrożony) |
| ⛔ wycofane  | 12, 21, 22 (głos), 27g (wydajność), 36 (makra), 66c i 66d (wzorce pościgu skasowane 21.11, MG — zastąpiła je „Reklamacja” z 72g1); 27, 29, 30, 38 rozdzielone na etapy literowane |

Pełna tabela z nazwami i datami: `archiwum/tabela-etapow.md`.

## Od czego zacząć

**Etap 92 — refaktoryzacja kodu (zlecenie MG z 21.12) — 🟨 w toku.** Ten sam VTT w mniejszych plikach, 92a–92q, jedna
część = jedna sesja; po 92k bramka MG, czy robimy resztę. **Zacznij od `etap-92-refaktoryzacja.md`**: tabela części, zasady,
bramka testów, lista plików. Kopia sprzed etapu: `C:\AI\web\VTT-kopie\przed-refaktorem`, tag `przed-refaktorem`. Nowe funkcje
MG zleca **między** częściami.

Stan: **92a ✅ 21.12** (kopia, punkt odniesienia testów), **92b ✅ 22.12** (bez importów w kółko w `shared` i kliencie, strażnik
kształtu kodu, martwy CSS), **92c ✅ 22.12** (wysyłanie i odmowy klienta w `client/src/socket/` po obszarach),
**92d ✅ 22.12** (odbiór zdarzeń w `client/src/socket/receive/`; `socket.ts` ma 88 wierszy), **92e ✅ 22.12** (rysowanie
w klasach warstw `client/src/map/*Layer.ts`), **92f ✅ 22.12** (gesty w klasach `client/src/map/*Gesture.ts`, wspólny stan
w `MapBoard`; `MapRenderer.ts` ma 987 wierszy i jest fasadą). **92g ✅ 22.12** (`MapArea` z haków
`client/src/components/map-area/`, pasek narzędzi w `map-tools/`). **Następne: 92h** — `CharacterSheet.tsx` do
`client/src/components/sheet/`. Karta nie ma jeszcze zapisu „przed”: wzorem `t92-pasek-mapy` nagraj jej DOM na starym kodzie.
**Strażnik `code-shape.test.ts` (suita serwera) czerwieni po dopisaniu choćby wiersza do pliku z listy wyjątków** — także przy
nowych funkcjach między częściami; co wtedy: `pulapki-dev.md` → `testy`, wpis o `code-shape.test.ts`.

**Czeka na stół MG** (wszystko wdrożone; opis w pliku etapu, pełny akapit w `archiwum/od-czego-zaczac.md` → „Stan na 21.12”):

- Czat, karta, panel: avatary figur (89), panel administratora (90), wygląd pancerzy (91), Poradnik pod „?” (81), osłony gracza
  tylko pod kursorem (10.12).
- Pies: samodzielny kompan z pamięcią i inicjatywą (83, 88), zwierzęta na ladzie (87).
- Wzrok: noktowizja i termowizja (75, 85), optyka NPC-ów, dronów i kamer (86).
- Chrom: zakupy (84), dopasowanie (78), Medyk (77), sylwetka (76), weryfikacja 96 wpisów (79), wycięty w terenie (80).
- Walka: atak poza walką zakłada starcie (82), pancerz w walce za Akcję, płatne leczenie i naprawa u NPC-a (66h).
- Pościg: cały nowy model jazdy i scena „Reklamacja” (72) — otwarte kryteria to balans i oględziny przy stole.
- Sceny przykładowe: 66b, 66e–66j. **Wstawione wcześniej mają stare karty, sklepy i Sieć — MG klika „Resetuj”.**

**Na VPS stoi kod z 21.12 (`efada447`, etapy do 91 włącznie; 122 migracje, ostatnia
`20261221200000_campaign_ai_session`; poprzednio `086bc793`).** `data/private/cpred` na VPS zgodne
z PC co do sumy. Stan bazy sprzed: `snapshot-2026-12-21-2141`. Sceny przykładowe wstawione wcześniej mają stare karty
i sklepy — MG klika „Resetuj”. Boty po wdrożeniu niesprawdzone (gateway na PC był wyłączony). Przed kolejnym wdrożeniem porównaj `git log` na VPS z `main`
i po `./deploy.sh` sprawdź `"linked": true` najnowszej kopii (lista na końcu `docs/DEPLOY.md`).
Z etapu 28 zostało: test odtworzenia na VPS, fail2ban, unattended-upgrades, monitoring; potem T10 → T11.
Oględziny MG przy stole czekają przy etapach wymienionych w tabeli stanu wyżej.

**Stała wiedza na start:**

- VTT stoi na `https://vtt.tatanga.eu` (od 18.10), boty przez Tailscale; **źródłem prawdy jest
  VPS**, lokalny `pnpm dev` niczego nie synchronizuje. Wydanie: push z PC, na VPS `./deploy.sh`.
- Model (od 11.12): Qwen4-35B-A3B NVFP4 na Basalcie (~150 tok/s, VRAM ~15,2 / 16,3 GB, RAM silnika
  ~11,6 GB — na GPU nic nie dokładamy, przy E2E pilnuj wolnego RAM-u).
- Sceny testowe i konta: `poligon.md`. „Korytarza 16e” nie kasuj (jedyna widoczność Dynamiczna).
  Zaproszenie `tester-dev` unieważnione — wchodzi się zaproszeniem aktywnej kampanii.
- Największe pliki (`CharacterSheet.tsx`, `roleability.ts`, `CharacterCreator.tsx`,
  `CompendiumEditor.tsx`) czytaj fragmentami (`grep` + zakres); dzieli je etap 92.
- Nie proponuj makr (36) ani głosu (12, 21, 22). Safari i iPada nie testujemy.
- „Gracz nie może chodzić” — najpierw znaczek „⚠” i przełącznik „Ruch graczy” w górnym pasku MG
  (każdy start sesji stawia Stop), potem mgła (`refuseWalkIntoFog`) i `Token.ownerId`.
- `>=` przy PT jest błędem, nie wariantem (wyjątek: Test Lojalności) — `decyzje-i-uproszczenia.md`.
- `requireCallableRequest` (`realtime/checks.ts`) to biała lista — nowe pole `CpredRollRequest`
  trzeba do niej dopisać.
- `data/private/cpred/compendium/` bywa starsze niż parser — `python tools/import/parse-manual.py`
  przed szukaniem błędu; `shop-tiers.json` i `weapon-icons.json` są poza gitem.
- Pozycje z `POMYSLY.md` sprawdź w kodzie, zanim je ruszysz.
- **Git:** push publikuje całą historię — przed każdym `git log --name-only --format= origin/main..HEAD`
  nie może pokazać `data/private/`, `uploads/`, `.env` ani baz.
- **Nie puszczaj `pnpm format` na `POSTEP.md`, `POMYSLY.md` ani `00-przeglad.md`.**
- Liczby testów — w notatce ostatniej sesji niżej (16.12: `shared` 3877, serwer 2135,
  klient 619; 22.12: `shared` 3914, serwer 2168, klient 645; serwer spadł przy 77a, bo `surgery.test.ts` (#41) odszedł). Sumy w starszych notatkach są zaniżone, nie poprawiaj ich w dół.

## Zanim dotkniesz obszaru — co przeczytać

Indeksy umów kodu i pułapek dev **wyprowadzone stąd 10.09.2026** (ważyły 62 KB ze 107 KB tego
pliku i rosły z każdym etapem). `umowy-kodu.md` i `pulapki-dev.md` są pocięte na **te same sekcje,
w tej samej kolejności**, a każda sekcja zaczyna się własnym indeksem — czytasz **jedną sekcję**,
nie cały plik:

```
grep -n '^## atak' docs/etapy/umowy-kodu.md docs/etapy/pulapki-dev.md
```

Umowa mówi, **gdzie dopisuje się nową rzecz** — czytaj przed dokładaniem czegokolwiek w obszarze.
Pułapka mówi, **gdzie już raz zniknął czas** — czytaj, zanim zaczniesz szukać błędu. Nową umowę
albo pułapkę dopisujesz do sekcji jej obszaru (wiersz na górę indeksu, pełny wpis pod spodem),
a nie do tego pliku.

| obszar | co obejmuje | umów | pułapek |
| --- | --- | --- | --- |
| `mapa` | figury, ruch, narzędzia, ściany, światła, osłony, wzrok i optyka, urządzenia, sceny przykładowe i wzorce, pościg i auta | 136 | 34 |
| `czat` | rodzaje wierszy, `visibleTo`, filtr, karty rzutu i ataku, avatary figur | 24 | 3 |
| `serwer` | Prisma i migracje, zdarzenia gniazda, zapisy karty, uploady, zgłoszenia, AI jednej sesji, klient gniazda | 33 | 21 |
| `ui` | okna pływające, `z-index`, motyw, skróty, lewa belka, panel decyzji MG, kubek, Poradnik, panel administratora | 57 | 19 |
| `kosci` | kubek, `rollFormula`, wezwania i prośby o Test, tabele losowe, PT od MG | 30 | 3 |
| `tura` | budżet Akcji i metrów, kolejka, inicjatywa, trasa i skok, skradanie i Percepcja, kierowca w turze | 52 | 9 |
| `atak` | broń i dodatki, amunicja, obrażenia, pancerz, rany krytyczne, unik, ciemność, cyberbroń, auto jako cel | 73 | 10 |
| `statysta` | figura z kartą, `statBlock`, Wartość bojowa, `token:stat` | 20 | 3 |
| `karta` | strony i zakładki, panele, `sheet.css`, walidacja list, plecak, autozapis | 15 | 13 |
| `postac` | kreator, PD i awanse, Role, cyborgizacje i Medyk, ekonomia, pojazdy, praca Technika | 95 | 4 |
| `ekwipunek` | przekazanie, łup, handel i sklepy, targ, leczenie u NPC-a, narkotyki, warsztat, zwierzęta na ladzie | 63 | 3 |
| `czas` | zegar świata, kalendarz, `statEffects`, leczenie po dobie, dawki i uzależnienia | 23 | 2 |
| `siec` | Programy, LOD, demony, piętra, strefy bronione, Sieć ze sceny, przejęte urządzenia, automat obrony | 37 | 13 |
| `boty` | silnik, RAG, dziennik i baza wiedzy, brama AI, mózg i pamięć psa | 19 | 22 |
| `dane` | `parse-manual.py`, kompendium poza repo, tabele z podręcznika | 10 | 12 |
| `kopie` | `snapshot`, `archive`, paczki ZIP, kopie kampanii i cofnięcie, zgłoszenie karty gracza | 24 | 6 |
| `ogledziny` | CDP i Playwright MCP, zrzuty, dwie sesje, `window.confirm` | 0 | 133 |
| `testy` | vitest, E2E (także przebiegi równoległe), migotanie, strażnik kształtu kodu, środowisko dev | 0 | 203 |

## Notatki z dwóch ostatnich sesji

Starsze — w całości w `archiwum/dziennik-sesji.md`.

### Sesja 22.12 (szósta) — etap 92g: `MapArea` i pasek narzędzi

**Zrobione (sam klient, bez migracji, niewdrożone).** `MapArea.tsx` z 3200 do ok. 225 wierszy, `MapTools.tsx` z 1337 do 189: haki
stoją w `client/src/components/map-area/`, ustawienia narzędzi w `map-tools/`. Szczegóły: `etap-92-refaktoryzacja.md` → „Wynik 92g”,
umowa na górze `mapa`.

- **Jedna zmiana widoczna przy stole, tylko u MG** (błąd sprzed etapu, osobny commit `fix`): na ciemnej scenie nowa ściana i otwarte
  drzwi od razu zmieniają blask lampy (#100).
- Nowy `40-odpornosc/t92-pasek-mapy` zapisuje pasek po każdym kliknięciu i skutek każdego klawisza; z `t92-drzewo-mapy`
  i `t92-gesty-mapy` daje komplet zapisów mapy (pułapki `testy`).
- Testy: `shared` 3914, serwer 2168, klient 645, ESLint, `tsc`. E2E bez modelu: `01-dym` 36 + 1 pominięty, `t8c-mapa` 7/7,
  `45-druzyna` + `t62` + `t70d` + `53-wzrok` 33/33, `48-poscig` 46/46. Przy trzech przebiegach naraz `53-admin` padł na przełączniku
  rejestracji i pociągnął resztę `01-dym`; sam zielony.
- Wydajność w marszu na scenie dynamicznej jak w punkcie odniesienia: MG w Chromium 159 kl./s i 29% wątku głównego, gracz w Firefoksie
  98 kl./s (było 95–101), p95 38 ms. Reszty widoków T7c nie mierzono.
- Oglądane w Firefoksie (instancja E2E, MG i gracz ze skryptu): blask lampy przy ścianie, pasek ścian, stref i rysowania, marsz ze
  śladem, menu figury; konsola czysta.
- `dev.db` dalej bez trzech migracji (notatka 92e w dzienniku).
- **Następne: 92h** w nowym oknie kontekstu.

### Sesja 22.12 (piąta) — etap 92f: gesty mapy w klasach

**Zrobione (sam klient, bez migracji, niewdrożone).** `MapRenderer.ts` z 7510 do 987 wierszy (cel był 3000): marsz, celownik,
linijka, przeciąganie, uchwyty, kreślenie, kamera i pingi stoją w osobnych plikach `client/src/map/`, każdy gest sam trzyma swój
stan, a `MapPointer` rozstrzyga tylko, czyj jest klik. Szczegóły: `etap-92-refaktoryzacja.md` → „Wynik 92f”, umowa na górze `mapa`.

- **Dwie zmiany widoczne przy stole, tylko u MG** (błędy sprzed etapu, osobne commity `fix`): żółty obrys i uchwyty zaznaczonej
  ściany, osłony, strefy albo rysunku trzymają rozmiar na ekranie przy zbliżaniu (#98); okrąg zasięgu lampy nie łapie już
  kliknięć, więc figurę stojącą na nim da się zaznaczyć i przeciągnąć (#99).
- Nowy `40-odpornosc/t92-gesty-mapy` zapisuje, co każdy gest wysyła na serwer: stary i nowy kod identycznie. `t92-drzewo-mapy`
  bez różnicy (po #99 zapis „przed” nowy: `eventMode` okręgów lamp).
- Testy: `shared` 3914, serwer 2168, klient 645, ESLint, `tsc`. E2E bez modelu: `t4a` 13 + 1 pominięty, `t4b` 20/20, `45-druzyna`
  + `t8c-mapa` + osłony 16/16, `48-poscig` 46/46, marsz pod figurą 2/2. **Niepuszczone** (potrzebują modelu): `t4a` #20 i 4.4.
- Wydajność jak w punkcie odniesienia, także gracz w Firefoksie w marszu (100 kl./s przy 101).
- Oglądane w Firefoksie (instancja E2E, MG ze skryptu): zaznaczenie, ramka, przeciąganie, linijka, osłona z uchwytami w dwóch
  zbliżeniach, marsz ze śladem; konsola czysta. Gracz: jeden kadr z `t92-drzewo-mapy`.
- `dev.db` dalej bez trzech migracji (notatka 92e w dzienniku).
- **Następne: 92g** w nowym oknie kontekstu.
