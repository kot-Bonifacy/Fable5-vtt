# Etap 82 — Atak poza walką zakłada starcie

Zlecenie MG z 10.12.2026 (zrzut z „Kryjówki Maelstromu”): Morte strzela do Mamy Rdzy poza
trybem turowym, ona jest Śmiertelnie Ranna, zbiera Rany Krytyczne i kary do Testu
Przeżywalności — i nie umiera, bo nikt tego Testu nie rzuca.

**Diagnoza (zgodność z podręcznikiem):** trafienia działają RAW — Śmiertelnie Ranny trafiony
atakiem dostaje Ranę Krytyczną i +1 do podstawowej trudności Testu Przeżywalności, PW nie
schodzą poniżej 0, a śmierć przychodzi **tylko** z nieudanego Testu Przeżywalności „na początku
każdej swojej Tury”. Poza walką nie ma Tur, więc Test nie przychodzi nigdy (poza ręcznym
przyciskiem na karcie). Luka nie leży w regułach obrażeń, tylko w tym, że atak nie zaczyna walki.

**Zależności:** 56 (walka z zauważenia, `foundEncounter`, pasek MG), 70e (wykrycie w Sieci
zakłada starcie — wzór `net-encounter.ts`), 15 (Test Przeżywalności w turze). Ukończone.

## Decyzje MG (10.12, pytania na starcie)

1. **Atak poza walką otwiera walkę** (zamiast przycisku testu na karcie ataku albo zasady
   domowej „trafienie = początek Tury”).
2. **Atak rozstrzyga się normalnie, potem starcie.** Serwer zakłada starcie „Przed walką”
   (runda 0) z atakującym, celem i drużyną; MG dostaje nad mapą pasek „⚔ Rozpocznij walkę /
   Odwołaj” jak przy zauważeniu wroga, a drużyna stoi do jego decyzji.
3. **Zaatakowany Neutralny NPC staje się Wrogiem** (MG może przełączyć z powrotem).
4. **Każdy atak na figurę** (gracz, NPC, MG) — w trwającej sesji, na aktywnej scenie.
5. **Nieudany Test Przeżywalności oznacza figurę jako martwą** — tak już było
   (`recordDeathSave` → `markTokensDead`).

## Rozstrzygnięcia bez pytań

- **Symetria postawy:** strzał drużyny (figura gracza albo Przyjazny NPC) w Neutralnego NPC-a
  robi z niego Wroga; Neutralny NPC, który strzela w drużynę, sam staje się Wrogiem. Strzał
  NPC-a w NPC-a i strzał w Przyjaznego nie ruszają postaw.
- **Cel spoza walki:** martwy/nieprzytomny (`sheetTurnForfeit`), pojemnik, urządzenie wyłączone
  lub przejęte w Sieci, załoga auta poza pościgiem — nie zakładają starcia (ta sama miara co
  `eligibleFoes` zauważenia). Strzał w osłonę, punkt albo auto — też nie.
- **Strzał z urządzenia** (wieżyczka z węzła albo przejęta w Sieci) — do starcia idzie cel,
  urządzenie nie, a postawy zostają.
- **Trwająca walka (runda ≥ 1):** atakujący albo cel spoza kolejki dołącza z inicjatywą od
  serwera (`rollJoinedInitiative`, `combat:joined` do MG), jak zauważony wróg.
- **Runda 0:** brakujący dochodzą do starcia, pasek MG rośnie o atak, drużyna staje.
  Kolejny atak gracza przed decyzją MG dostaje `NOT_YOUR_TURN` (drużyna jest w kolejce bez
  aktywnej tury) — „Drużyna stoi, dopóki nie zdecydujesz”.
- **Pochwycenie** (`grapple:attempt`) to atak na figurę — zakłada starcie tak samo.
- „Odwołaj” działa jak dotąd: `combat:end` + `calmVisibleFoes` — zaatakowany wraca do Neutralnej.
- **Odmowa ataku przed decyzją MG obejmuje każde czekające starcie z wezwaniem** — także
  z zauważenia wroga i z wykrycia w Sieci (`COMBAT_PENDING`, „Wróg w zasięgu wzroku — czekaj,
  aż MG rozpocznie walkę.”). Wcześniej w rundzie 0 stał tylko ruch.
- **Prawy panel MG nie przeskakuje na „Walka”** przy starciu z samego ataku — na czacie czeka
  rzut obrażeń.
- **Kubek gracza: Unik i własne obrażenia przed Inicjatywą.** Starcie z ataku ładuje graczowi
  Inicjatywę w chwili, gdy atak czeka na jego Unik albo obrażenia (wyszło na E2E auto-uniku
  i koła) — atak domyka się pierwszy, Inicjatywa wraca zaraz po nim.

## Zakres

- `shared/combat.ts`: `CombatSightingView.attacks` (`CombatAttackSighting`: `attackerId`,
  `targetIds`) — tylko w widoku MG, jak całe `sighting`.
- Serwer: `realtime/attack-encounter.ts` (`bringAttackIntoFight`), wołany na końcu
  `performAttackRoll` i `grapple:attempt`; `readCombatSighting` czyta `attacks`.
- Klient: `useSightingNotice` — tytuł „Atak poza walką”, tekst „Morte → Mama Rdza”.
- Testy: serwer `attack-encounter.test.ts`, klient `foe-sighting.test.ts`; 12 zestawów serwera
  strzelających seriami poza walką wyłącza automat `vi.mock`; E2E `t70b`, `t79-k12`, `t79-k17`,
  `kolo` dostosowane (MG odwołuje starcie albo zdejmuje dołączonego celu).

## Kryteria ukończenia

- [x] Atak gracza poza walką na aktywnej scenie trwającej sesji zakłada starcie w rundzie 0
      z atakującym, celem i drużyną; MG widzi pasek „Atak poza walką”.
- [x] Neutralny NPC trafiony przez drużynę ma postawę Wróg; NPC strzelający w drużynę też.
- [x] Atak w trwającej walce dokłada figurę spoza kolejki z inicjatywą od serwera.
- [x] Martwy cel, pojemnik, scena nieaktywna albo brak sesji — bez starcia.
- [x] „Rozpocznij walkę” → Śmiertelnie Ranny NPC rzuca Test Przeżywalności na początku swojej
      Tury (istniejąca ścieżka), porażka = martwy.
- [x] Testy `shared`, serwer, klient zielone; oględziny w Firefoksie.
