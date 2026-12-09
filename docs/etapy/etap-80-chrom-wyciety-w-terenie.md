# Etap 80 — Chrom wycięty w terenie

Zlecenie MG z 09.12.2026 (po zamknięciu etapu 79): „wydobywanie wszczepów z ciał niech wiąże się
jakimś testem dla gracza na umiejętność, cechę lub coś innego, odpowiadającego za to, czy nie
będzie to dla postaci zbyt brutalny czyn. Ripperdoc będzie musiał później i tak oczyścić
i aktywować wydobyte urządzenie, ale ta mechanika pozwoli zabierać wszczepy z pokonanych
przeciwników bez zabierania całego ciała do ripperdoca”.

**Stan na dziś (diagnoza z kodu, 09.12).** Chrom z ciała wycina wyłącznie Medyk z Chirurgią
usługą „Z ciała” w oknie „🦾 Cyborgizacje…” (79h2, `performHarvest`): ciało musi leżeć przy
Medyku, Test TECHNIKA + Chirurgia o PT montażu, porażka niszczy, wynik jest od razu czysty. Bez
Medyka z ciała da się wziąć tylko czipy z Gniazd (Przeszukanie, `chip:`). Gracz bez Medyka
w drużynie musiał więc nieść ciało do kliniki.

## Decyzje MG (09.12, pytania na starcie)

| pytanie | decyzja |
| ------- | ------- |
| Test brutalności | **WOLA + Koncentracja** o PT montażu wszczepu (Galeria 13, Klinika 15, Szpital 17) — im głębsza operacja, tym trudniej zacisnąć zęby |
| Porażka | **Nie wycina, wszczep zostaje w ciele.** Ta sama postać nie próbuje drugi raz na tym ciele; może ktoś inny albo Medyk usługą „Z ciała” |
| Czy wycięcie niszczy wszczep | **Nie — zawsze cały, ale „brudny”** (do oczyszczenia). Ryzyko przechodzi na Ripperdoca |
| Oczyszczenie | **Szósta usługa okna Medyka „Oczyszczenie”**: Test TECHNIKA + Cyberinżynieria o PT montażu, opłata jak robocizna montażu (Medyk sam dla siebie — nic), porażka niszczy. Dopiero czysty da się wszczepić albo sprzedać za pełną cenę |
| Gdzie w UI | **W oknie Przeszukania ciała** — sekcja „Chrom w ciele” z „🔪 Wytnij” przy każdym wszczepie; zasięg jak przy Przeszukaniu |
| Z jakich ciał | **Jak u Medyka**: NPC-e (karta bez właściciela), którzy leżą albo nie żyją; ciał graczy nie |
| Walka i czas | **Tylko poza walką**; karta rzutu niesie ~30 min pracy jako propozycję zegara dla MG |
| Sprzedaż | **Handlarz kupuje brudny chrom za połowę** ceny skupu czystego |

## Rozstrzygnięcia bez pytań (do słowa MG)

- **Brudny** to pole `dirty: true` na wierszu Wyposażenia, wyłącznie przy wpisie chromu
  (normalizacja zdejmuje je z każdego innego). Pisze je serwer (wycięcie), zdejmuje serwer
  (oczyszczenie); łata gracza go nie zmieni (`itemlocks`). Brudny nie skleja się z czystym. Jedzie
  z rzeczą przy przekazaniu, łupie i handlu (paser odsprzeda go dalej jako brudny).
- **Brudnego nie da się wszczepić**: usługa „Z plecaka” liczy wyłącznie czyste sztuki, a brudne
  stoją wyłącznie w zakładce „Oczyszczenie” (bez wyszarzonej pozycji w „Z plecaka”). To samo przy
  montażu MG z Wyposażenia (`installOnly`, „Znaleziony — montaż”): `cpredGearRowOfEntry` pomija
  brudne.
- **Test brutalności rzuca gracz kubkiem** z karty wezwania (droga Testu zamka pojemnika, 46b):
  „🔪 Wytnij” wystawia wezwanie, rozlicza je `character-rolls.ts`. Jedno otwarte wezwanie na
  postać i ciało. MG rzuca za NPC-a jak każde wezwanie.
- **Pamięć prób** to lista id postaci na karcie ciała (`harvestTried`) — jak `tried` zamka.
- Wycięcie w terenie to **ta sama zmiana ciała co u Medyka**: najpierw opcje
  (`cyberwareRemovalBlock`), broń wbudowana wraca do broni ciała, dek z Cyberdeku się psuje,
  schowek wypada do łupu. Czipy „Bez operacji” dalej idą łupem (`chip:`), bez Testu.
- Usługa Medyka „Z ciała” zostaje bez zmian i daje czysty chrom (Medyk z Chirurgią przy ciele to
  właściwa operacja).
- Oczyszczenie: czas ~1 h na karcie rzutu (propozycja zegara dla MG).

## Podetapy

### 80a — Zasady i serwer

- [x] `shared`: `dirty` na `CpredGearRow` (normalizacja, klucz stosu, `itemlocks`, widok
      rzeczy), `cpredRowCatalogPrice` — połowa za brudny, `cpredGearRowOfEntry` i wybór sztuki
      do montażu pomijają brudne
- [x] `shared`: `fieldharvest.ts` — lista chromu ciała do wycięcia z powodami wyszarzenia (walka,
      już próbował, opcje w środku), PT (`CYBERWARE_INSTALL_DV`), zmiana ciała i wiersz brudny
- [x] `shared`: usługa `clean` w `cpredChromeOffer` (PT montażu, robocizna, Medyk sam — 0),
      brudne poza „Z plecaka”
- [x] serwer: `chrome:cut` (wezwanie do Testu WOLA + Koncentracja, `fieldHarvest` po białej
      liście), rozliczenie w `character-rolls.ts`, `harvestTried` przy porażce
- [x] serwer: łup z ciała niesie `chrome` (lista do wycięcia) w `exchange:counterparts`
- [x] serwer: usługa `clean` w `chrome:operate` (Test TECHNIKA + Cyberinżynieria z karty Medyka)
- [x] testy vitest `shared` i serwera

### 80b — Klient, E2E, oględziny

- [x] Przeszukanie: sekcja „Chrom w ciele” z „🔪 Wytnij” i powodem wyszarzenia w dymku
- [x] znaczek „brudny” na kaflu Wyposażenia (dymek: „Do oczyszczenia u Medyka”)
- [x] okno Medyka: zakładka „Oczyszczenie”
- [x] E2E `54-cyborgizacje/t80-wyciecie`
- [x] oględziny w Firefoksie
- [x] dokumenty: `decyzje-i-uproszczenia.md`, umowy `postac` i `ekwipunek`, `chrom-macierz.md`

**80a ✅ i 80b ✅ 09.12.2026 — etap zamknięty, niewdrożony, bez migracji.** Odstępstwa od planu:
(1) brudny chrom nie stoi wyszarzony w „Z plecaka”, tylko wyłącznie w zakładce „Oczyszczenie”;
(2) K18 PRZ-13 przepięty — chrom w ciele stoi w łupie w sekcji „Chrom w ciele” (nie w siatce rzeczy);
(3) Medyk bez Cyberinżynierii czyści samą TECHNIKĄ; (4) zegar 30 min tylko przy udanym wycięciu.
E2E `t80-wyciecie` 4/4, pełne `54-cyborgizacje` 268/268; oglądane w Firefoksie (gracze), MG w Chromium.

## Kryteria ukończenia

- Gracz przy ciele NPC-a poza walką wycina chrom po zdanym Teście WOLA + Koncentracja; po
  porażce ta postać nie spróbuje drugi raz na tym ciele.
- Wycięty wszczep leży w Wyposażeniu jako brudny: nie da się go wszczepić, handlarz daje połowę.
- Medyk oczyszcza go usługą „Oczyszczenie” (Test, opłata, porażka niszczy); czysty wszczepia się
  jak każdy.
- Testy `shared` i serwera, E2E `t80-wyciecie` zielone; oglądane w Firefoksie.
