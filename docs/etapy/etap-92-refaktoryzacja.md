# Etap 92 — Refaktoryzacja kodu (92a–92q, jedna część = jedna sesja)

**Zlecenie MG z 21.12.2026**, plan przyjęty tego samego dnia. Zastępuje „refaktoryzację odłożoną (MG 18.10)”.
Cel: ten sam VTT, ale w plikach i funkcjach, które da się przeczytać i poprawić bez szukania po tysiącach wierszy.

| część | co                                                                  | status |
| ----- | ------------------------------------------------------------------- | ------ |
| 92a   | kopia, punkt odniesienia testów, odchudzenie `POSTEP.md`            | ✅     |
| 92b   | cykle w `shared` i kliencie, strażnik rozmiarów i cykli, CSS        | ✅     |
| 92c   | `socket.ts`: wysyłanie i teksty odmów                               | ✅     |
| 92d   | `socket.ts`: odbiór zdarzeń (`connectSocket`)                       | ✅     |
| 92e   | `MapRenderer.ts`: rysowanie do warstw                               | ✅     |
| 92f   | `MapRenderer.ts`: marsz, celowanie, linijka, przeciąganie           | ✅     |
| 92g   | `MapArea.tsx` i `MapTools.tsx`                                      | ✅     |
| 92h   | `CharacterSheet.tsx`                                                | ✅     |
| 92i   | serwer: `character-rolls.ts`                                        | ✅     |
| 92j   | serwer: `attacks.ts`                                                | ✅     |
| 92k   | serwer: `tokens.ts`, `characters.ts` — koniec rdzenia               | ✅     |
| —     | **bramka MG 23.12: rdzeń wdrożony; dalszy ciąg zlecony tego dnia**  |        |
| 92l   | `shared`: `attacks.ts`, `character.ts`                              | ✅     |
| 92m   | `shared`: `roleability.ts`, `creation.ts`                           | ✅     |
| 92n   | `CompendiumEditor.tsx`, `CompendiumPanel.tsx`                       | ✅     |
| 92o   | `CharacterCreator.tsx`, okno Medyka, `DiceCup.tsx`, `CombatHud.tsx` | ✅     |
| 92p   | cykl 87 modułów serwera                                             | ✅     |
| 92q   | zamknięcie: pełne E2E, wydajność mapy, dokumenty (zawsze ostatnie)  | ✅     |

## Co jest nie tak (pomiar z 21.12, `e27a4bad`)

- Duplikatów (0,2%) i martwego kodu prawie nie ma. **Niczego nie piszemy od zera.**
- 58 plików ma ponad 1000 wierszy, 175 funkcji ponad 150. Największe: `MapRenderer.ts` 9617, `socket.ts` 6374,
  `CharacterSheet.tsx` 6321, serwerowe `attacks.ts` 3349, `tokens.ts` 2818.
- Najdłuższe funkcje: `MapArea` 2246 wierszy, `CompendiumEditor` 1649, `MapTools` 1226, `connectSocket` 1053.
  Najwięcej rozgałęzień: `planCpredAttack` 179, `EntryCard` 179, `performScopedRoll` 173.
- Importy w kółko (tylko wartości, bez typów): 87 modułów serwera, 17 w `shared`, 10 i 8 w kliencie. Cykl w `shared`
  dwa razy wywrócił uruchomienie.
- Commity `fix` od 01.10: `socket.ts` 23, `MapRenderer.ts` 18, `MapArea.tsx` 14, `tokens.ts` 13, `CharacterSheet.tsx` 11.

## Zasady każdej części

1. **Gra działa identycznie**: te same teksty, zdarzenia, zapisy w bazie. Etap nie ma migracji. Znaleziony błąd idzie do
   `testy-rejestr.md` i osobnego commita `fix`, nigdy do commita z przenoszeniem.
2. **Przenoszenie i upraszczanie to osobne commity.** Najpierw `refactor: move …` (treść bez zmian, sprawdzalne
   `git diff --color-moved`), potem upraszczanie.
3. **Stara ścieżka zostaje jako przekierowanie** (`export … from`). `socket.ts` importuje 135 plików — nie zmieniamy ich
   przy okazji.
4. **Cel: plik do 1000 wierszy, funkcja do 200.** Lista wyjątków w strażniku z 92b (`packages/server/src/code-shape.baseline.json`)
   może tylko maleć; każda część kończy się jej przepisaniem w dół: `UPDATE_CODE_SHAPE=1 pnpm --filter @vtt/server exec vitest run
src/code-shape.test.ts`.
5. **Razem z kodem** idą ścieżki w `umowy-kodu.md` i `pulapki-dev.md` (`grep` po nazwie pliku) i testy, które czytają
   źródło jako tekst (lista niżej).
6. **Bez nowych funkcji w środku części.** MG zleca je między częściami. Wdrożenie na VPS tylko na słowo MG.
7. Część kończy się na `main`, z działającą aplikacją i wpisem w `POSTEP.md`, od czego zacząć następną.

### Bramka części

- `tsc` wszystkich pakietów, ESLint, komplet testów. Punkt odniesienia: `shared` 3914, serwer 2160 (w tym 1 pomijany;
  od 92b 2168 — osiem testów strażnika), klient 643 (od 92c 644, od 92d 645). Liczba testów nie może spaść.
- E2E obszarów wymienionych przy części, porównane z tabelą „Punkt odniesienia E2E”. Test czerwony przy przebiegach
  równoległych powtarza się sam, zanim uzna się go za błąd.
- Część dotykająca UI: oględziny w Firefoksie.
- **Pełne E2E tylko w 92a, po 92k i w 92q.**

### Testy, które czytają źródła jako tekst

Przeniesienie kodu wywraca je bez błędu w aplikacji. Zmienia się w nich ścieżkę, a nie sens.

| źródło                                | testy (`packages/client/src/`, chyba że podano inaczej)                                                                                      | część    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| gesty mapy (`client/src/map/`)        | `map-click`, `scene-edit`, `token-ring`, `walk-bands`, `walk-click`, `walk-trail` — od 92f przez `mapSource('NazwaPliku')`                   | 92e, 92f |
| `MapArea.tsx` i `map-area/`           | `portrait-crop`, `scene-edit`, `shortcuts`                                                                                                   | 92g      |
| `MapTools.tsx` i `map-tools/`         | `scene-edit`                                                                                                                                 | 92g      |
| `CharacterSheet.tsx` i `sheet/`       | `check-request-dialogs`, `portrait-crop`, `role-chores`                                                                                      | 92h      |
| `creator/DetailsStep.tsx`, `cup/use-cup-mode.ts` | `portrait-crop`, `tables-cup`                                                                                                                | 92o      |
| `roleability.ts` i `roles/`           | `packages/server/src/licensing.test.ts` — strażnik cytatów z podręcznika; od 92m czyta cały katalog `roles/`, więc nowy plik pilnuje się sam | 92m      |

### E2E szybciej: przebiegi równoległe

`E2E_PORT_SHIFT` (`packages/e2e/instance/paths.ts`, od 92a) przesuwa porty instancji, a baza i `.e2e/` należą do katalogu
repo. Dwa przebiegi naraz idą więc z **dwóch klonów** (np. w scratchpadzie), z przesunięciem 0 i 100. Klon potrzebuje
`data/private/{cpred,rag}`, `uploads/`, `.e2e/checkpoints` i `prisma generate`. Trzy przebiegi naraz zajmują cały
procesor (8 wątków) i ok. 7 GB RAM-u, więc to jest sufit. Punkty kontrolne w repo zostają przy tym nietknięte
(`po-T6a` i `po-T6` są celowo stare).

## 92a — kopia i punkt odniesienia

- [x] Kopia w **`C:\AI\web\VTT-kopie\przed-refaktorem\`** (dysku `D:` już nie ma, decyzja MG 21.12): `kod/VTT.bundle`
      (cała historia), `baza/dev.db` (`VACUUM INTO`) i stare `dev.db.bak-*`, `dane/` (`data/private`, `uploads`, `.rag-bench`),
      `e2e/` (punkty kontrolne i pomiary T7), `env/` (pliki `.env`, ustawienia Claude Code).
- [x] Najnowsza kopia z VPS: `C:\AI\web\VTT-kopie\vps\snapshot-2026-12-21-2143`, sprawdzona skryptem.
- [x] `main` i tag `przed-refaktorem` na GitHubie.
- [x] Próba odtworzenia: klon z bundla + dane z kopii przechodzi komplet testów jednostkowych, baza ma te same liczby
      wierszy i `integrity_check` ok, sumy kontrolne plików zgodne.
- [x] Ten plik; `POSTEP.md` odchudzony.
- [x] Pełne E2E jako punkt odniesienia (tabela niżej); testy `@llm` osobno, z żywym modelem.

**Powrót.** Kod: `git reset --hard przed-refaktorem` albo `git clone VTT.bundle`. Baza dev: `baza/dev.db` do
`packages/server/dev.db`. VPS: `git checkout przed-refaktorem` i `./deploy.sh --no-pull` — bez ruszania bazy, bo etap nie
ma migracji.

**Czego kopia nie chroni.** Leży na tym samym dysku co projekt. Poza komputerem są tylko kod (GitHub), baza VPS i część
`data/private/cpred` (VPS); `dev.db`, podręcznik i pliki `.env` mają jedynie ten jeden dysk.

### Punkt odniesienia E2E

Przebieg z 21.12 na `e27a4bad`: **wszystkie 963 testy domyślnej suity zielone**, żaden błąd aplikacji. Bez modelu, trzy grupy
naraz: 64 min; testy potrzebujące modelu, po kolei: 18 min. Jednym ciągiem 12.12 szło to 1,5 h.

| katalog             | testów | uwagi                                                                                                 |
| ------------------- | ------ | ----------------------------------------------------------------------------------------------------- |
| `00-baseline`       | 5      |                                                                                                       |
| `01-dym`            | 37     | jeden krok `t44d` pomija się bez gatewaya                                                             |
| `30-rozgrywka`      | 147    | **`t5b` wymaga działającego gatewaya już na starcie** i bez niego kładzie `t6a` i `t6b`               |
| `35-bezpieczenstwo` | 83     | 27 min, głównie czekanie na limity tempa — dobra para dla ciężkiej grupy                              |
| `45-druzyna`        | 8      |                                                                                                       |
| `46-wymiana`        | 56     | `46c.9` z modelem                                                                                     |
| `47-siec`           | 48     | `t70c` krok 4b (obrót kamery na czas) czerwienieje pod obciążeniem: 165° przy progu 160°; sam zielony |
| `48-poscig`         | 46     |                                                                                                       |
| `50-przegladarki`   | 74     | dwa testy `t8c-narracja` z modelem                                                                    |
| `52-role`           | 85     |                                                                                                       |
| `53-wzrok`          | 14     |                                                                                                       |
| `54-cyborgizacje`   | 286    |                                                                                                       |
| `55-towarzysze`     | 22     | sześć z modelem                                                                                       |
| `99-*`              | 52     |                                                                                                       |

Z modelem: `E2E_FROM=po-T5a … t5b-brama t6a-handel t6b-czas`, `E2E_FROM=po-T3a … t3b-sceny t4a-walka`, potem `t46c-amunicja
t8c-narracja t83-pies-ai t88-pies` i `01-dym/t44d`. Silnik zostawia ok. 6 GB wolnego RAM-u, więc te przebiegi idą pojedynczo.

### Punkt odniesienia wydajności mapy

`40-odpornosc/t7c-mapa` puszczony sam 21.12: `.e2e/pomiary/t7c-mapa-przed-refaktorem.json` (kopia w `VTT-kopie`). **Porównuj
z nim, nie z T7c z 18.10** — od października marsz trwa o połowę krócej, więc wątek główny jest w jego trakcie bardziej zajęty.
Widoczność dynamiczna, marsz:

| widz            | klatki/s (18.10 → 21.12) | p95 klatki | zajętość wątku głównego |
| --------------- | ------------------------ | ---------- | ----------------------- |
| MG, Chromium    | 160 → 159                | 6 ms       | 19% → 29%               |
| MG, Firefox     | 160 → 159                | 6 ms       | nie mierzy się          |
| gracz, Chromium | 160 → 160                | 6 ms       | 12% → 21%               |
| gracz, Firefox  | 137 → **101**            | **38 ms**  | nie mierzy się          |

Poza marszem wszędzie 160 kl./s. Gracz w Firefoksie zwalniał w marszu już w październiku; jeden pomiar, do sprawdzenia
w 92e i 92f, gdy rysowanie widzenia będzie rozkładane na części.

## 92b — cykle, strażnik, CSS

- **`shared` (4 importy do przecięcia, 17 modułów):** `economy.ts` → `compendium.ts` (`COST_CATEGORY_LABELS`),
  `inventory.ts` → `statist.ts` (`STATIST_WEAPON_ROW_ID`), `character.ts` → `attachments.ts` (`isCpredScopeSight`),
  `damage.ts` → `compendium.ts` (`criticalInjuryEffect`). Symbol schodzi do niższego modułu, stary go przekierowuje.
- **Klient (5 importów, 10 + 8 modułów):** `authStore` → `socket` (`disconnectSocket`), `DiceCup` → `DiceCupMenu`,
  `net-operated` → `socket` (`operateNetDevice`), `hud` → `ChaseVehicleMenu` (`chaseErrorText`), `socket` →
  `creationStore`.
- **Strażnik** (test vitest, na TypeScript API): zero cykli w `shared` i kliencie, liczba modułów w cyklu serwera ≤ 87,
  lista plików > 1000 i funkcji > 200 z dzisiejszymi rozmiarami — przekroczenie albo nowy wpis to czerwony test.
- **CSS:** ok. 50 klas bez użycia, głównie `06-sheet-window.css`. Każdą sprawdź `grep`-em także po sklejanych nazwach
  (`wound-badge--${…}`), zanim zniknie.
- **E2E:** `01-dym`, `50-przegladarki/t8a-uklad`, `t8a-macierz`. **Gotowe, gdy** strażnik jest zielony i czerwienieje na
  sztucznie dodanym cyklu.

### Wynik 92b (22.12)

- [x] `shared`: cykl 17 modułów zniknął. Nowe liście `costbands.ts` i `scopesight.ts`, id broni statysty w `statblock.ts`,
      `criticalInjuryEffect` w `damage.ts` (jedyny użytkownik; bez przekierowania, bo zamknęłoby nowy cykl).
- [x] Klient: oba cykle zniknęły, ale cięcia są inne niż w planie. Zamiast odwracać `socket` → `creationStore` i `DiceCup` →
      `DiceCupMenu`, wspólny rdzeń zszedł niżej: `socket/connection.ts` (gniazdo, `emitSceneAck`, `disconnectSocket`),
      `socket/creation.ts` (cały kreator, zaplanowany na 92c), `socket/netrun.ts`, `socket/refusal-texts.ts`, `chaseErrors.ts`,
      `cup-calls.ts`. **92c zaczyna więc od gotowego katalogu `socket/`.**
- [x] Strażnik `packages/server/src/code-shape.test.ts`: na liście 58 plików i 104 funkcje, cykl serwera 87. Sprawdzony na
      prawdziwym cyklu i na jednym dopisanym wierszu — oba czerwone.
- [x] CSS: 53 klasy bez użycia i trzy zmienne motywu, ok. 480 wierszy mniej; najwięcej po karcie sprzed 27b.

## 92c — `socket.ts`: wysyłanie i odmowy

- `client/src/socket/` — plik na obszar: czat i kości, walka i ataki, figury i mapa, karta, ekonomia i wymiana, chrom
  i Medyk, Sieć, pościg i pojazdy, kreator (ma już własny nagłówek), boty i AI, kampania i kopie. `socket.ts`
  przekierowuje.
- Teksty odmów (`…ErrorText`): wspólne kody (`FORBIDDEN` 27 razy, `CHARACTER_NOT_FOUND` 15, `TOKEN_NOT_FOUND` 13) do jednej
  tabeli, w obszarze zostają tylko różnice. **Teksty bez zmian** — przed podziałem test zapisuje dzisiejsze pary kod → tekst.
- **E2E:** `01-dym`, `46-wymiana`, `47-siec`, `48-poscig`. **Gotowe, gdy** zrzut kod → tekst jest identyczny.

### Wynik 92c (22.12)

- [x] `socket.ts` 6110 → 1297 wierszy: został `connectSocket` (1049) i przekierowania `export *`. 25 plików obszarów, największy
      `socket/attacks.ts` 487. Najpierw przeniesienie co do słowa, potem w osobnym commicie tabele.
- [x] Odmowy: `switch` → `…_REFUSALS` i `refusalText`. **Wspólnych zdań jest mniej, niż zakładał plan:** `FORBIDDEN` ma 16 różnych
      tekstów, `CHARACTER_NOT_FOUND` 10, więc w `COMMON_REFUSALS` stoi 18 kodów, a reszta to różnice obszarów.
- [x] `refusal-texts.test.ts` i zrzut 50 funkcji (`refusal-texts.snapshot.json`), nagrany przed podziałem; po nim bez różnicy.
      Zostaje na dalsze części, bo 92l i 92m przenoszą tabele odmów w `shared`.
- [x] Powtórzona obsługa odpowiedzi zeszła do `emitDirect` i `fetchInto` (`socket/connection.ts`).
- [x] E2E: `01-dym`, `46-wymiana`, `47-siec`, `48-poscig` zielone bez `@llm`; `46a.8` po poprawce wyścigu w teście (#96).

## 92d — `socket.ts`: odbiór

- `connectSocket` (1053 wiersze) → `register…Handlers(socket)` według tych samych obszarów. **Kolejka prezentacji rzutów
  zostaje jedna** (`socket-roll-presentation.test.ts`), tak samo kolejność rejestracji i dogonienie po rozłączeniu.
- **E2E:** `01-dym`, `30-rozgrywka` do `t4b`, `40-odpornosc/t7a-*` (zerwanie sieci). **Gotowe, gdy** test sprawdza, że
  zbiór nasłuchiwanych zdarzeń jest taki sam jak przed podziałem.

### Wynik 92d (22.12)

- [x] `socket.ts` 1297 → 88 wierszy: `connectSocket` otwiera gniazdo i woła po kolei `register…(wire)`; reszta to przekierowania.
      Odbiór stoi w 17 plikach `client/src/socket/receive/` (największy `map.ts`, ok. 170 wierszy), a `wire.ts` trzyma wspólne drogi
      zdarzenia. Oba wpisy `socket.ts` zeszły z listy wyjątków strażnika.
- [x] Osobny katalog, a nie pliki z 92c: `creationStore` importuje `socket/creation.ts`, więc odbiór, który zna wszystkie
      magazyny, zamknąłby w nim cykl z 92b.
- [x] `socket-events.test.ts` nagrany przed podziałem: 125 zdarzeń, ich kolejność, droga (od razu, za kośćmi, ustawienie MG),
      pilnowanie `seq` i potwierdzenie. Po podziale i po uproszczeniu zrzut jest identyczny.
- [x] Uproszczenie w osobnym commicie: `onSequenced` zamiast 14 kopii sprawdzania luki w `seq`, `holdForDice` zamiast dwóch
      kopii pauzy po kościach. Kolejka prezentacji dalej jest jedna.
- [x] E2E: `01-dym`, `t3a`–`t4b` i `t7a-*` zielone bez modelu. Łańcuch T3–T4 da się ciąć na punktach kontrolnych: osiem części
      w trzech klonach trwało 13 minut.

## 92e — `MapRenderer.ts`: rysowanie

- Do klas warstw wzorem `ChaseLayer`, `RadarLayer`, `ThermalLayer`: mgła i jej podglądy, ściany i otwory, strefy, osłony,
  dym, widzenie i eksploracja, światła, notatki i punkty dostępu, siatka i tło. Kolejność warstw i `destroy` bez zmian.
- **E2E:** `53-wzrok`, `50-przegladarki/t8c-mapa`, `t8c-oslony-pod-kursorem`, `t8a-szew-zaslony`, `45-druzyna`;
  `40-odpornosc/t7c-mapa` porównane z punktem odniesienia wyżej. **Gotowe, gdy** czas klatki nie jest gorszy niż w punkcie odniesienia, a zrzuty
  tej samej sceny przed i po są zgodne.

### Wynik 92e (22.12)

- [x] `MapRenderer.ts` 9617 → 7510 wierszy (`init` 285 → 255). 14 nowych warstw w `client/src/map/*Layer.ts`, największa
      `VisionLayer.ts` ok. 370 wierszy. Scenę, rolę i zbliżenie czytają z `LayerView`; stan gestów (prostokąt pod palcem, łańcuch
      ścian, pędzel) został w `MapRenderer` i podaje go funkcja — to materiał na 92f, razem z obrysem zaznaczenia i linijką.
      Poza planem wyszły też rysunki i pierścienie zasięgu.
- [x] Uproszczenie w osobnym commicie: `VeilSheet` zamiast czterech kopii składania zasłony w teksturę, `ShapePasses` zamiast trzech
      kopii przebiegów pędzla, `mapLabel`, `dropMissing`.
- [x] „Zrzuty zgodne” sprawdza `40-odpornosc/t92-drzewo-mapy`, nagrany przed podziałem: drzewo Pixi z instrukcjami grafik i barwy
      zasłon w 33 kadrach (MG i gracz, Dynamiczna, nadpisania, mgła, gesty w pół ruchu, zmiana sceny). Po podziale bez różnicy.
      **92f i 92g mogą go użyć od razu** (pułapki `testy`).
- [x] Wydajność (`t7c-mapa`): osiem widoków jak w punkcie odniesienia, te same węzły i pamięć tekstur. Gracz w Firefoksie w marszu:
      sześć pomiarów na zmianę, stary kod 98–100 kl./s, nowy 95–100, p95 38 ms w obu. Spowolnienie 137 → 101 z grudnia zostaje
      niewyjaśnione; podział go ani nie dodał, ani nie zdjął.
- [x] Znaleziony błąd #97 (podpis strefy nie trzymał rozmiaru przy zbliżaniu, od 26f) naprawiony osobnym commitem `fix`.
- [x] E2E: `53-wzrok`, `t8a-szew-zaslony`, `45-druzyna`, `t8c-mapa`, `t8c-oslony-pod-kursorem` zielone.

## 92f — `MapRenderer.ts`: gesty

- Do osobnych modułów: marsz (plan trasy, podgląd, zasięg, waypointy), celowanie, linijka (`wireRuler`, 481 wierszy),
  przeciąganie figur i grup, uchwyty obiektów sceny. Jeden właściciel stanu gestu, dziś rozsianego po polach klasy.
- **E2E:** `30-rozgrywka/t4a`, `t4b`, `45-druzyna`, `48-poscig`, `50-przegladarki/t8c-mapa`,
  `40-odpornosc/t7c-marsz-pod-figura`. **Gotowe, gdy** `MapRenderer.ts` ma do 3000 wierszy.

### Wynik 92f (22.12)

- [x] `MapRenderer.ts` 7510 → 987 wierszy; plik i wszystkie jego funkcje zeszły z listy wyjątków strażnika. Został fasadą dla
      `MapArea`: scena, figury, zegary i przekazania. Wspólny stan i gesty trzyma `MapBoard`, każdy gest ma własny plik i jest
      jedynym właścicielem swojego stanu (21 plików, największy `TokenDragGesture.ts` 691). Kto czego pilnuje: umowa na górze `mapa`.
- [x] `wireRuler` (481 wierszy) i obsługa `clicked` to dziś `MapPointer`: sama kolejność pierwszeństwa, a zaczyna, prowadzi
      i kończy gest jego klasa. Osobny commit po przeniesieniu; samo przeniesienie sprawdzone skryptem — 426 z 428 członków klasy
      co do znaku, dwa różne celowo.
- [x] Poza planem wyszły też kamera (`MapCamera`), pingi, zegary figur (`FigureFx`), wywołania do `MapArea` (`map-callbacks.ts`)
      i uzbrojone narzędzie z kursorem (`map-tools.ts`).
- [x] Rysunek: `t92-drzewo-mapy` bez różnicy w 33 kadrach. Znaczenie kliknięć: nowy `40-odpornosc/t92-gesty-mapy` — 26 zapisów
      tego, co gest wysyła na serwer, nagranych na kodzie sprzed 92f i identycznych po nim. **92g może użyć obu.**
- [x] Znaleziony błąd #98 (obrys zaznaczonej ściany, osłony, strefy i rysunku nie trzymał grubości przy zbliżaniu, od 27k)
      naprawiony osobnym commitem `fix`; tak samo #99 (okrąg zasięgu lampy łapał kliknięcia figur, od 18b), znaleziony przy
      oględzinach w Firefoksie. Po #99 zapis „przed” `t92-drzewo-mapy` jest nowy.
- [x] Wydajność (`t7c-mapa`, sam): osiem widoków jak w punkcie odniesienia, gracz w Firefoksie w marszu 100 kl./s i p95 38 ms
      (przed etapem 101 i 38), te same liczby węzłów.
- [x] E2E bez modelu: `t4a` 13 zielonych i 1 pominięty, `t4b` 20/20, `45-druzyna` + `t8c-mapa` + `t8c-oslony-pod-kursorem` 16/16, `48-poscig` 46/46,
      `t7c-marsz-pod-figura` 2/2.

## 92g — `MapArea.tsx` i `MapTools.tsx`

- Hooki: podpięcie renderera do magazynów (efekt na 432 wiersze), klawisze (`onKey`, 186 wierszy), upuszczanie na mapę,
  menu. `MapTools` — plik na narzędzie.
- **E2E:** `01-dym`, `45-druzyna`, `47-siec/t62`, `t70d`, `50-przegladarki/t8c-mapa`. **Gotowe, gdy** każda funkcja ma do
  300 wierszy.

### Wynik 92g (22.12)

- [x] `MapArea.tsx` 3200 → ok. 225 wierszy, haki w `components/map-area/`; `MapTools.tsx` 1337 → 189, plik na narzędzie
      w `components/map-tools/`. Oba pliki i ich funkcje zeszły z listy wyjątków strażnika, żadna funkcja nie ma 200 wierszy.
      Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło.
- [x] Uproszczenie w osobnym commicie: `useStorePush` (stan z magazynów do renderera) zamiast ok. 15 kopii, `ToolToggle`
      i `ToolAction` zamiast ok. 50 kopii guzika, klawisze mapy pocięte na kroki. Umowa na górze `mapa`.
- [x] Nowy `40-odpornosc/t92-pasek-mapy`: DOM paska po każdym kliknięciu i skutek każdego klawisza, MG i gracz. Zapis „przed”
      ze starego kodu; razem z `t92-drzewo-mapy` i `t92-gesty-mapy` bez różnicy na końcowym kodzie.
- [x] Znaleziony błąd #100 (blask lamp u MG nie słuchał ścian i drzwi) naprawiony osobnym commitem `fix`, z testem.
- [x] E2E: `01-dym` 36 + 1 pominięty (bez gatewaya), `t8c-mapa` 7/7, `45-druzyna` + `t62` + `t70d` + `53-wzrok` 33/33,
      `48-poscig` 46/46.

## 92h — `CharacterSheet.tsx`

- `client/src/components/sheet/`: strony (Front, Ekwipunek, Cyborgizacje, Życie), broń (`WeaponStrip`, 698 wierszy),
  pancerz (`ArmorStrip`), rany i leki, zwierzę, portfel. Wspólne `TabProps` do osobnego pliku.
- **E2E:** `52-role`, `54-cyborgizacje/t76`, `t84`, `55-towarzysze/t83-pies-reka`, `99-pancerz`, `46-wymiana/t46c`.

### Wynik 92h (22.12)

- [x] `CharacterSheet.tsx` 6321 → 290 wierszy (okno, belka, zakładki), reszta w 38 plikach `components/sheet/`, największy
      `WeaponRow.tsx` 556. Plik i wszystkie jego funkcje zeszły z listy wyjątków strażnika. Przeniesienie sprawdzone skryptem:
      z treści nic nie zniknęło.
- [x] Uproszczenie w osobnym commicie: `WeaponStrip` (698 wierszy) to dziś `useWeaponDesk`, `weaponRowFacts` i komponent na komórkę,
      `ArmorStrip` (425) — dwa rodzaje wiersza ze wspólnymi kawałkami, tak samo `IdentityColumn`, rany i `GearTab`. Kopie, które
      zniknęły: pule PW postaci i psa, ranga bieżącej i dawnej Roli, usługi NPC-a, nazwa, uwagi i kosz pancerza. Umowa na górze `karta`.
- [x] Nowy `40-odpornosc/t92-karta-postaci`: dziewięć kart, każda zakładka jako DOM i 3908 kroków (każdy guzik i pole: co wysłał,
      co zmienił, co otworzył). Zapis „przed” ze starego kodu; po przeniesieniu i po uproszczeniu bez różnicy.
- [x] E2E: `52-role`, `t76`, `t84`, `t83-pies-reka`, `99-pancerz`, `t46c` (bez `@llm`) — 119/119 w trzech torach, 6 minut.

## 92i — serwer: `character-rolls.ts`

- `performScopedRoll` (610 wierszy, 173 rozgałęzienia) → funkcja na rodzaj rzutu (`skill`, `damage`, `fieldRepair`,
  `stabilize`, `treatInjury`, Test Przeżywalności…) i wspólna rama: źródło → prośba → koszt → rzut → skutek → czat.
  `requireCallableRequest` (`checks.ts`) zostaje jedyną białą listą.
- **E2E:** `30-rozgrywka/t4a`, `t4b`, `t6a`, `52-role`, `50-przegladarki/t8c-leczenie`, `99-kubek`, `99-klinika`.

### Wynik 92i (22.12)

- [x] `character-rolls.ts` 1936 → 312 wierszy: zdarzenie i wspólna rama. `performScopedRoll` (610 wierszy, 173 rozgałęzienia) ma
      38 wierszy. Rodzaje rzutu stoją w dziesięciu plikach `realtime/rolls/` (największy `stabilize.ts` 331), każdy jako cztery
      kroki `RollKind`. Umowa na górze `kosci`. Plik i funkcja zeszły z listy wyjątków strażnika.
- [x] Adresy z wezwania (zamek, strefa, Wyścig, skradanie, wycięcie chromu, pies) czyta jedno miejsce, `answerCall`.
      `requireCallableRequest` dalej jest jedyną białą listą.
- [x] Nowe pliki trafiłyby do cyklu importów serwera, a jego limit może tylko maleć. Dlatego samo czytanie wierszy zeszło do liści
      `scene-rows.ts`, `combat-rows.ts`, `game-clock.ts` i `campaign-lock.ts`: cykl ma 86 modułów (było 87). To także
      początek 92p. Umowa na górze `serwer`.
- [x] Zapis „przed” po stronie serwera: `pnpm --filter @vtt/server trace` puszcza całą suitę z ustalonymi kośćmi i zapisuje
      odpowiedzi, zapisy do bazy i emisje po kolei (pułapki `testy`). Służy też 92j, 92k i 92p. Wynik: bez
      różnic poza 34 testami, które już na starym kodzie wychodzą za każdym razem inaczej (głosy psa, losowe nazwy).
- [x] E2E: `t4a`, `t4b`, `t6a`, `52-role`, `t8c-leczenie`, `99-kubek`, `99-klinika` zielone bez `@llm`; `t4b` 4.9 i końcówka
      `52-role` dopiero w powtórce (notatka sesji w `POSTEP.md` albo w dzienniku).

## 92j — serwer: `attacks.ts`

- `performAttackRoll` (585 wierszy, 120 rozgałęzień) jako ciąg nazwanych kroków: strzelec → broń → cel i zasłony → koszt →
  rzut → meta karty → skutki mapy. Unik, przeładowanie i dodatki do osobnych plików. Kolejność zapisów do bazy bez zmian.
- **E2E:** `30-rozgrywka/t4a`, `t4b`, `t5b`, `48-poscig`, `53-wzrok`, `99-kolo`, `99-auto-unik-poscig`,
  `54-cyborgizacje/t79-k12*`.

### Wynik 92j (22.12)

- [x] `attacks.ts` 3346 → 198 wierszy: zdarzenie i kolejność kroków. `performAttackRoll` (585 wierszy, 120 rozgałęzień) ma 25.
      Kroki stoją w 14 plikach `realtime/attacks/` (największy `evasion.ts` 504), a przeładowanie, dobycie, usterka, tryb wzroku
      i dodatki w pięciu plikach `realtime/weapons/`. Umowy na górze `atak`. Plik i funkcja zeszły z listy wyjątków strażnika.
- [x] Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło. Uproszczenie w osobnych commitach: cel jako jeden typ z polem
      `kind` zamiast czterech zmiennych, `Shot` zamiast dziesięciu parametrów, jedno przepisywanie karty zamiast pięciu kopii, jeden
      rzut na Unik dla celu i dla obszaru, przeładowanie czyta katalog raz.
- [x] Cykl importów serwera 86 → 80 modułów: widok figury (`token-rows.ts`), auto w pościgu (`chase-rows.ts`) i cztery drobne
      liście. `tokens.ts` ma przez to 2400 wierszy (było 2818), więc **widok figury i odbiorców z 92k jest już zrobiony**.
- [x] `trace` na starym i nowym kodzie: żaden test ataku się nie różni, a pojedyncze „różne” to chwiejność samego zapisu (pułapki
      `testy`).
- [x] E2E: `t4a`, `t4b`, `48-poscig`, `53-wzrok`, `99-kolo`, `99-auto-unik-poscig`, `t79-k12*` zielone bez `@llm`; `t5b` na atrapie
      gatewaya do kroku 5.10. Kroki z modelem (`t4a` 4.4, `t5b` 5.10 i dwa po nim) zielone
      w nocy 22/23.12 na żywym silniku, razem z `t6a` 6.2.

## 92k — serwer: `tokens.ts`, `characters.ts`

- `tokens.ts` (widok figury i odbiorcy wyszli w 92j do `token-rows.ts`): tworzenie, edycja, ruch (`performTokenMove`,
  357 wierszy) do osobnych plików. `characters.ts`: `character:update` (450 wierszy, 134 rozgałęzienia) na kroki według
  grup pól.
- **E2E:** pełne (koniec rdzenia), ze szczególną uwagą na `35-bezpieczenstwo` — filtr widoczności siedzi w `tokens.ts`.

### Wynik 92k (23.12)

- [x] `tokens.ts` 2400 → 45 wierszy (same przekierowania), treść w 14 plikach `realtime/tokens/` (największy `emit.ts` 410).
      `performTokenMove` (357 wierszy) to dziś kolejność w kilku wierszach: bramka → `march.ts` → `landing.ts` → klatka → to, co po
      niej. Umowa na górze `mapa`.
- [x] `characters.ts` 1250 → 193 wiersze, reszta w `realtime/characters/`. `character:update` (450 wierszy, 134 rozgałęzienia):
      kolumny → łata arkusza → zapis → księga → skutki. 32 odmowy „tego pola łatą nie zmienisz” to dwie listy, `EVENT_FIELDS`
      i `GM_FIELDS`; zgodność ze starym kodem sprawdzona skryptem. Umowa na górze `karta`.
- [x] Oba pliki i ich funkcje zeszły z listy wyjątków strażnika. Poza planem z `combat.ts` (1296 → 1101) wyszła do
      `combat-view.ts` kolejka w oczach widza, bo figury potrzebowały jej bez reszty walki.
- [x] Cykl importów serwera dalej 80 modułów, mimo nowych plików: rozsyłanie figur (`tokens/emit.ts`) jest liściem dzięki dwóm hakom
      (umowa na górze `serwer`).
- [x] `trace`: 2258 zapisów zgodnych, 31 chwiejnych, 6 „różnych”. Pięć z nich różni się tak samo na starym kodzie albo tylko numerem
      `seq`; szósty (`walk-approval`) puszczony po szesnaście razy na starym i nowym kodzie waha się
      w tych samych testach i tak samo często: podgląd widzenia w marszu jest dławiony zegarem.
- [x] Pełne E2E: wszystkie 963 testy punktu odniesienia zielone — 890 bez modelu w trzech torach (60 min), 72 na żywym silniku i jeden
      (`t72h`) po poprawce: czytał kolejkę walki, zanim doszła do MG. Osobny commit `test`, kod gry bez błędów.

## 92l — `shared`: `attacks.ts`, `character.ts`

- `planCpredAttack` (595 wierszy) i `collectCharacterDataPatch` (639) na nazwane kroki, oba pliki do katalogów. **E2E:** jak 92j,
  a że każda łata karty idzie przez ten sam czytnik, także zestaw karty z 92h.

### Wynik 92l (23.12)

- [x] `attacks.ts` 1579 → 62 wierszy przekierowań, treść w 11 plikach `shared/systems/cpred/attacks/` (największy `types.ts` 498).
      `planCpredAttack` ma ok. 80 wierszy: liczby z prośby → broń, która strzela → bramki → Celowanie → obrażenia → PT → rozbicie →
      karta. Umowa na górze `atak`.
- [x] `character.ts` 3303 → 115 wierszy przekierowań, treść w 19 plikach `shared/systems/cpred/sheet/` (największy `data.ts` 565, sam
      typ karty). `collectCharacterDataPatch` to pętla po tabeli `SHEET_FIELDS`: jeden czytnik na pole karty, a pole bez czytnika nie
      skompiluje się. Umowa na górze `karta`.
- [x] Oba pliki i obie funkcje zeszły z listy wyjątków strażnika. Cyklu w `shared` dalej nie ma; 3185 eksportów pakietu bez zmian.
- [x] Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło. Upraszczanie w osobnym commicie, sprawdzone porównaniem starego
      i nowego kodu na tych samych danych: 110 tysięcy kart i łat (w tym wszystkie 637 z `dev.db`) i 94 tysiące ataków, bez różnicy.
      Padło każde pole karty i każda odmowa ataku poza `RANGED_WEAPON_IN_MELEE`, której kod nie wydaje nigdzie (martwy kod sprzed etapu,
      zostawiony). Sposób: pułapki `testy`.
- [x] `trace` serwera: 2259 zapisów zgodnych, 34 chwiejne, dwa „różne” od zegara (`rules`: czy MG zdążył zobaczyć model przed
      odmową; `animal-peace`: ręka gracza przerywa marsz psa o klatkę wcześniej albo później). Oba powtórzone po sześć razy na starym
      i nowym kodzie.
- [x] E2E zielone za pierwszym razem: `t4a`, `t4b`, `53-wzrok`, `99-kolo`, `99-auto-unik-poscig`, `t79-k12*` 67 i 1 pominięty (bez
      `@llm`); `48-poscig`, `99-pancerz`, `t83-pies-reka` 56; `52-role`, `t76`, `t84`, `t46c` 109 (bez `@llm`); na żywym modelu `t5b`
      i `t6a` 41. Kroków `@llm` z `t4a` nie puszczano.

## 92m — `shared`: `roleability.ts`, `creation.ts`

- `roleability.ts` według Ról, `creation.ts` według kroków. Strażnik licencji — tabela wyżej. **E2E:** `52-role`,
  `30-rozgrywka/t3a`.

### Wynik 92m (23.12)

- [x] `roleability.ts` 3265 → 249 wierszy przekierowań, treść w 15 plikach `shared/systems/cpred/roles/` (największy `lawman.ts` 489):
      plik na Rolę, a wspólne w `ranks.ts`, `tiers.ts`, `specialties.ts` i `purses.ts`. Umowa na górze `postac`.
- [x] `creation.ts` 2325 → 101 wierszy przekierowań, treść w 12 plikach `shared/systems/cpred/creation/` (największy `issues.ts` 308).
      Łata szkicu to tabela `DRAFT_FIELDS`: pole szkicu bez wiersza nie skompiluje się. `creationIssues` (213 wierszy)
      i `creationChangeEffect` (145) to listy nazwanych kroków.
- [x] Oba pliki i `creationIssues` zeszły z listy wyjątków strażnika. Cyklu w `shared` dalej nie ma; 3185 eksportów pakietu bez zmian.
- [x] Strażnik cytatów czyta cały katalog `roles/`. Sprawdzony: zdanie z podręcznika wstawione na próbę w nowy plik czerwieni test.
- [x] Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło. Upraszczanie w osobnym commicie, stary i nowy kod porównane na tych
      samych danych: 360 tysięcy wywołań (losowe szkice, łaty, koszyki i karty na prawdziwych danych i na próbce z repo), bez różnicy.
      Pierwszy przebieg wyglądał na zielony, choć odczyt dawnych Ról i odmowy targów dostawały puste dane; wyszło to z licznika pokrycia.
- [x] `trace` serwera: 2263 zapisy zgodne, 26 chwiejnych, 6 „różnych”. Pięć to znane wahania (`seq`, zegar marszu). Szósty dotyczy
      kreatora: dwóch graczy bierze ten sam portret naraz i wygrywa raz jeden, raz drugi — na starym kodzie też (2 z 5 powtórek).
- [x] E2E: `t3a` 17/17, `t7a-handel-kreator` 3/3, `52-role` 82 za pierwszym razem. Czerwony był `t71-nomada` NOM-11 i pociągnął dwa
      następne: serwer zapisuje portfel, a zaraz po nim auto, i test czytał auto za wcześnie. Poprawiony (osobny commit `test`),
      potem dwa razy 10/10.

## 92n — `CompendiumEditor.tsx`, `CompendiumPanel.tsx`

- `EntryCard`, `toForm` / `fromForm` według rodzaju wpisu. **E2E:** `46-wymiana`, `54-cyborgizacje/t84`.

### Wynik 92n (23.12)

- [x] `CompendiumEditor.tsx` 2447 → 116 wierszy, `CompendiumPanel.tsx` 2117 → 160: same okna. Reszta stoi w 40 plikach
      `components/compendium/` (największy `editor/net-defense.tsx` 380). Umowa na górze `ui`.
- [x] Edytor ma plik na rodzaj wpisu: pola formularza, odczyt, zapis i kontrolki razem. Kategoria bez wiersza w `ENTRY_KINDS` nie
      skompiluje się. Ok. 100 kopii „etykieta i pole” to dziś pięć kontrolek z `controls.tsx`.
- [x] `EntryCard` (723 wiersze, 179 rozgałęzień) ma ok. 80 wierszy: trzy haki i małe kawałki w `card/`. Opis wpisu (490 wierszy)
      dzieli się na statystyki rodzajów w `stats/`, a lista to `useCatalogList`, `CatalogRow` i `EmptyShelf`.
- [x] Zniknął martwy kod: karta pytała gracza o chirurga, choć od 77b „Zainstaluj” ma tylko MG.
- [x] Oba pliki i ich pięć funkcji zeszły z listy wyjątków strażnika. Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło.
- [x] Nowy `40-odpornosc/t92-kompendium`: 20 938 zapisów ze starego kodu (każda karta w osiemnastu sytuacjach, każdy przycisk, listy
      i cały edytor, 805 wysłanych wpisów). Po przeniesieniu i po uproszczeniu bez różnicy. Pierwszy zapis nie miał zdań po udanym
      montażu ani pustych list po filtrach — wyszło to z policzenia, których napisów kodu w nim nie ma.
- [x] Znaleziony błąd #101 (pola amunicji w edytorze bez polskich znaków, od 16g) naprawiony osobnym commitem `fix`.
- [x] E2E bez `@llm`, wszystko zielone za pierwszym razem: `46-wymiana`, `t84`, `99-sklep`, `99-sklep-info`, `t81`, `t76`, `t77*`,
      `t79-katalog`, `t87` — 257/257 w trzech torach, 8 minut. Oględziny w Firefoksie: karta u MG i gracza, edytor, własny wpis
      zapisany, zmieniony i skasowany.

## 92o — kreator, okno Medyka, kubek, lewa belka

### Wynik 92o (24.12)

- [x] Cztery pliki po 1046–3555 wierszy to dziś same okna: `CharacterCreator.tsx` 293, `CombatHud.tsx` 239, `ChromeClinicWindow.tsx` 207,
      `DiceCup.tsx` 166. Reszta stoi w `components/creator/` (32 pliki), `hud/` (17), `chrome-clinic/` (10) i `cup/` (9), największy
      `creator/GearShop.tsx` 319. Umowa na górze `ui`.
- [x] Pliki i wszystkie ich funkcje zeszły z listy wyjątków strażnika (`ChromeClinicWindow` 906 wierszy, `DiceCup` 714, `CombatHud` 591,
      `CreatorWindow` 362, `GearStep` 322). Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło.
- [x] Kubek: ładunek, wygląd i wysyłka to trzy osobne miejsca zamiast czterech drabinek w jednej funkcji. Okno Medyka: jeden hak ze stanem,
      a lista, filtry i rachunek jako czyste funkcje. Kopie, które zniknęły: „− 4 +” Cech i Umiejętności, wartości pochodne, przyciski kubka.
- [x] `40-odpornosc/t92-okna`: ok. 21 tysięcy zapisów, nowy kod bez różnicy w działaniu. Pierwsza wersja testu z 23.12 miała 84% okien pustych i co drugi rzut
      kubkiem, który się nie odbył — naprawione, zanim posłużyła za dowód (pułapki `testy`).
- [x] E2E bez `@llm`, wszystko zielone za pierwszym razem: `54-cyborgizacje` 286/286 (20 min) i obok z klonu `t3a`, `99-kubek`, `48-poscig`,
      `99-auto-unik-poscig`, `99-kolo`, `99-klinika` 80/80 (14 min). Oględziny w Firefoksie: siedem kroków kreatora u MG, u gracza belka
      z szufladą trybów, rzut kubkiem prawdziwą myszą z menu i okno Medyka w scenariuszu `t77`. Wygląd bez zmian, konsola czysta.

## 92p — serwer: importy w kółko

- Próba z 21.12: 60 przeciętych importów zostawia jeszcze cykl 25 modułów, więc wspólne funkcje schodzą do niższej warstwy, zamiast
  łatać import po imporcie. Pełne testy serwera. Przy okazji: 33 kopie `requireCampaignId`.

### Wynik 92p (24.12)

- [x] Cykl serwera 80 → 0 modułów. Strażnik nie dopuszcza już żadnego; sprawdzony na sztucznie dodanym imporcie. Umowa
      z kolejnością warstw na górze `serwer`.
- [x] Policzone na funkcjach, a nie na plikach: prawdziwe wzajemne wywołania były trzy (rozkaz psa i rozbrajanie strefy
      w rzucie z wezwania, skradanie i zauważanie wroga). Zastąpiły je haki. Resztę cyklu robiło samo rozłożenie funkcji po plikach.
- [x] 20 nowych plików, największe `turn-advance.ts` 521 (zmiana tury), `turn-spend.ts` 339 (Akcja i metry) i `chase-view.ts` 337
      (auta w oczach widza). `chase.ts`, `combat.ts`, `combat-actions.ts` i `netcombat.ts` zeszły pod 1000 wierszy i z listy
      wyjątków.
- [x] Jedna `requireCampaignId` (było 35) i jedna `controllerOf` (były trzy). Każdy moduł importuje stamtąd, gdzie kod
      stoi; przekierowania zostały tylko dla testów.
- [x] Przeniesienie sprawdzone skryptem: z treści nic nie zniknęło, a testy serwera poza strażnikiem przeszły bez zmian w ich treści.
- [x] `trace`: 2266 zapisów zgodnych, 26 chwiejnych, trzy inne: numer `seq` w `chems`, zalew czatu w `security` i trzy starty sesji
      naraz w `sessions`. Każdy wychodzi różnie także na starym kodzie (kilkanaście powtórek obu wersji).
- [x] E2E bez `@llm` w dwóch torach: `01-dym`, `47-siec`, `48-poscig`, `52-role`, `53-wzrok`, `t4a`, `t4b`, `t83-pies-reka`, `t87`, `t8c-leczenie` —
      273 zielone, 2 pominięte (chcą gatewaya). W powtórce dopiero `t74` i `t90` (Firefox przerwał teksturę tła, potem restart instancji)
      oraz `t71-technik-ulepszanie` (padł 2 z 8 razy: test czekał 10 s na przycisk stojący za kośćmi; ma teraz 30 s).

## 92q — zamknięcie

- Pełne E2E, `40-odpornosc/t7c-mapa` wobec starego kodu, zapisy `t92-*` ze wszystkich części, dokumenty.

### Wynik 92q (25.12)

- [x] Całość od `przed-refaktorem`: plików ponad 1000 wierszy 58 → 35, największy 9617 → 2676 (`shared`, `compendium.ts`); funkcji
      ponad 200 wierszy na liście wyjątków 104 → 72; importów w kółko 87 modułów serwera, 17 w `shared` i 18 w kliencie → 0.
      Reszta listy to pliki, których plan nie obejmował; dzieli się je przy okazji zmian, strażnik nie pozwoli im rosnąć.
- [x] Testy: `shared` 3914, serwer 2168, klient 645, `tsc`, ESLint.
- [x] Pełne E2E: wszystkie 963 testy zielone, jak w punkcie odniesienia. Bez modelu trzy tory naraz (24.12, ok. 70 min na
      komputerze zajętym też czym innym), z modelem trzy przebiegi po kolei (25.12, 121 testów, 20 min). Błędów gry brak.
- [x] Czerwone po drodze były testy, nie gra; każdy sprawdzony i poprawiony osobnym commitem `test`:
      `t3b` 3.14 (Firefox przerwał pobieranie tła, a to zdjęło też `t4a`–`t5a`), `t9b` (panel administratora pytał serwer w chwili
      restartu), `t72e` (auto bez kierowcy zostawało w tyle, zanim gang wsiadł — z sekundą zwłoki stary kod robi to samo), `t86` (klik
      zbierał plakat „Wczytywanie mapy”, a noktowizja czekała za kośćmi; stary kod padał tak samo często, 3 z 10 wobec 3 z 11).
      `t8c-ui` padł raz przy trzech torach (WebGL kości w Firefoksie), sam zielony.
- [x] Zapisy starego kodu wobec końcowego: `t92-drzewo` 33 kadry, `t92-gesty`, `t92-pasek` i `t92-karta` bez różnicy. `t92-kompendium`:
      20 928 z 20 938 zgodnych, a 10 to jedna karta amunicji z polskimi znakami (#101). `t92-okna` nie był puszczany ponownie: od jego
      zapisu z 24.12 klient się nie zmienił. Ten sam powód ma serwer: `trace` z 92p jest z końcowego kodu.
- [x] Wydajność mapy: pierwszy pomiar pokazał w Firefoksie MG 131 zamiast 159 kl./s, ale komputer był zajęty. Powtórka: stary i nowy
      kod na zmianę, po dwa przebiegi, MG i gracz w Firefoksie, Dynamiczna i mgła — w marszu stary 154–160, nowy 157–160 kl./s,
      p95 wszędzie 6 ms. Chromium z pierwszego pomiaru jak w punkcie odniesienia (156–160). Gracz w Firefoksie miał 21.12 101 kl./s, a dziś
      ma ok. 160 także na starym kodzie, więc tamten wynik nie zależał od kodu; przyczyny nie ustalono.
- [x] Ok. 20 adresów w `umowy-kodu.md`, `pulapki-dev.md` i `decyzje-i-uproszczenia.md` wskazywało zły plik albo nazwę; poprawione.

## Rozstrzygnięcia (do słowa MG)

- Etap 73 (parafraza zdań podręcznika) idzie po 92, bo dotyka tych samych plików.
- `ai-gateway` i mechanika CP RED bez zmian.
- `E2E_PORT_SHIFT` dołożony w 92a, żeby bramki części trwały krócej; domyślne porty bez zmian.
