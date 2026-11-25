# Etap 66f — Scena przykładowa „Hacienda Malcolma” (fixer, sklep Jannet, haki do szantażu)

**Faza:** przed betą (zlecenie MG z 24.11 spoza planu) · **Wymaga etapów:** 66/66b/66e (wzorce
scen, Sieć, zamki, strefy, pojemniki), 70 (przejęte urządzenia, obszar straży, „Włącz / Wyłącz
w Sieci”), 46a + asortyment z 02.11 (handlarze) · **Stan:** 🟨 zrobione 24.11 (format, wzorzec,
testy, oględziny w Firefoksie), czeka na wdrożenie (bez migracji) i stół MG

## Skąd ten etap

MG (24.11): „przygotuj nową przykładową scenę o nazwie »Hacienda Malcolma«, która bazuje na
scenie z kampanii »Ulice Night City - test« dostępnej na VPS u MG »mg_primo«. Dopracuj jednak tę
mapę: dodaj działający netrunning, lepszy asortyment dla Jannet, zmień jej imię, aby było bez
cyfry. Malcolm ma być fixerem dla graczy, a Jannet to jego żona, która sprzedaje leki i dragi. Na
komputerze Malcolma powinny być jakieś dowody na niego, które mogą pozwolić graczom na
szantażowanie go. Dodaj jakieś systemy obronne, które też można zhakować przy zaawansowanym
netrunnerze”.

## Decyzje MG z 24.11 (pytania na starcie)

1. **Sklep prowadzi tylko Jannet** — leki i dragi z kompendium. Malcolm daje zlecenia, nie handluje.
2. **Haki: Malcolm podbiera mocodawcy** — podwójne księgi, okrada Valentinos z ich działki.
3. **Obrona: PT 12 za Czarnym LOD-em** (zaawansowany netrunner); kamery PT 8 dla każdego.
4. **Mapa może być publiczna** (`data/public/scenes/hacienda-malcolma/map.webp`), portrety
   z zestawu przykładowego (16 — Malcolm, 47 — Jannet; te same twarze co na VPS).
5. **Tylko automaty**, bez żywej ochrony.
6. **Balans: 2–4 graczy, Ranga ~4.**

## Źródło

Scena `cmvmpwb1f000001mxv625cihk` na **VPS** (kampania `cmve79uhl000201s68u7y57ol`, odczyt
`sqlite3 -readonly` 24.11). Tło `d_9FwSXdKyCjRGJP.webp` 1470×1070, siatka 44,545 px = 33×24
kratki po 2 m. **46 odcinków ścian przeniesionych 1:1** (19 ścian, 6 drzwi, 7 okien, 14 barier
mebli), współrzędne dociągnięte do całych kratek, gdy leżały w 0,03 od nich. Na VPS: Malcolm
(karta Fixera R4 — liczby przeniesione), „Jannet 1” (karta z samymi piątkami, sklep bez
asortymentu), 6 wieżyczek, 4 kamery i dron jako **strefy bronione bez Sieci** oraz Sieć ze sceny
bez urządzeń — stąd „niedziałający netrunning”.

## Co powstało

- **Format wzorca: sklep na karcie figury** — rdzeń `figures[].merchant` (ustawienia jak
  `merchant:config`, czyta `readMerchantSettingsPatch`; zły albo na figurze urządzenia / w fotelu
  — wzorzec odrzucony), CP RED `system.assortment` (`readCpredTemplateAssortment`,
  `{ base, categories }`); `cpredTemplateProblems` łapie zły asortyment i asortyment bez sklepu.
  Serwer zakłada `Merchant` w tej samej transakcji i rozsyła `emitMerchantShops`.
- **Wzorzec `hacienda-malcolma`** (noc, widoczność dynamiczna, start na podjeździe):
  - **Malcolm** (Fixer R4, przy fortepianie), **Jannet** (Medyk R3, w jacuzzi) ze sklepem
    „Apteczka Jannet”: otwarty, na wyciągnięcie ręki, `{ base: 0, categories: { chems: 4 } }` —
    Używki i leki aż po czarny rynek, skup tylko w tym zakresie. Oboje Neutralni.
  - **Obrona:** 6 wieżyczek na fasadzie (podjazd ×2, narożnik północny, taras ×3) z obszarami
    straży — **na starcie wyłączone w Sieci (tryb gościa)**; ukryta wieżyczka sufitowa w gabinecie
    (karabin szturmowy) — **włączona**, straż na cały gabinet; dron naziemny; 6 kamer (4 na
    zewnątrz, ukryte w salonie i gabinecie). Wszystkie figury Neutralne, żeby wejście gości nie
    zakładało walki z zauważenia.
  - **Zamki „Sterowane z Sieci”:** wejście PT 15, gabinet PT 17, taras i jacuzzi PT 13.
  - **Sieć Haciendy** (domofon — widoczny, terminal w kuchni — ukryty): Hasło PT 8 → Monitoring
    PT 8 (5 kamer) → Czarny LOD (Piekielny ogar / próbka: Osa) → Hasło PT 12 → Obrona: podjazd →
    Obrona: taras → Gabinet (wieżyczka, kamera, zamek) → Instalacje (3 drzwi), wszystko PT 12.
  - **Komputer Malcolma** (osobna Sieć, gniazdo tylko na biurku w gabinecie): Hasło PT 12 →
    Czarny LOD (Lisz / Osa) → Plik „podwójne księgi” (PT 12) → Plik „kontakty i zlecenia” (PT 10).
  - **Sejf** w gabinecie (ukryty, PT 17, klucz u Malcolma): 3000 ed i bardzo ciężki pistolet.
  - 15 świateł (13 zapalonych: całe wnętrze poza ciemnym gabinetem i schowkiem), 5 osłon, 7 notatek MG (o co chodzi, Malcolm, Jannet, alarm, gabinet, Sieć,
    skalowanie).

## Rozstrzygnięcia bez pytań (24.11)

1. **Tryb gościa to wyłączone wieżyczki, nie rozbrojone strefy** — rozbrojona strefa zabrałaby
   netrunnerowi przejęcie wieżyczki (`loadNetDeviceGrants` wymaga strefy nierozbrojonej). Alarm =
   MG „⏻ Włącz w Sieci” w menu figury; netrunner z węzłem może je wyłączyć albo przejąć.
2. **Gabinet broni się z Sieci domowej, a haki leżą w osobnej** — gdyby wieżyczka gabinetu siedziała
   w Sieci komputera, netrunner musiałby wejść pod jej lufę, żeby ją wyłączyć. Plan, który działa:
   z domofonu albo kuchni zgasić wieżyczkę i otworzyć drzwi, potem skopiować plik na miejscu.
3. **Malcolm przy fortepianie, jak na VPS** — daleko od gabinetu, więc rozmowa z nim jest osłoną dla
   netrunnera. Jannet w jacuzzi (jak na VPS, portret w kostiumie przy basenie).
4. **Valentinos jako mocodawca** (Hacienda, Heywood) i ich posiłki tylko w notatce — figury ich
   gangerów MG stawia sam.
5. **Mapa przekompresowana** do WebP q80 (2,0 MB → 215 KB), bez zmian rozdzielczości.
6. **Wszystkie obszary straży są ukryte** — przy pierwszych oględzinach gracz na podjeździe widział
   obrysy „Podjazd — lewa / prawa”, co zdradzało obronę gościom. Wieżyczki same są widoczne
   (ze znaczkiem „wyłączona”), poza sufitową w gabinecie.
7. **Oględziny przestawiły dwie rzeczy:** Jannet siedzi na południowym brzegu jacuzzi (x30,5 /
   y12,5), bo z pola pod basenem sklep pisał „4 m — Za daleko”, i nie nosi broni — jej średni
   pistolet stał na półce obok leków. Domofon przesunięty o kratkę w prawo (x17,7): leżał pod
   figurą prawej wieżyczki i klik w niego zaznaczał wieżyczkę.

## Kryteria ukończenia

- [x] Format: sklep figury w rdzeniu, asortyment w CP RED, testy `shared` (odczyt, odmowy, problemy).
- [x] Serwer: `Merchant` w transakcji wzorca, test „Hacienda” na próbce bez braków, kanarek gracza.
- [x] Wzorzec w repo, czytelny w teście „każdy wzorzec z repo”, Architektury przechodzą walidację.
- [x] Oględziny w Firefoksie (gracz) i Chromium (MG) — niżej.
- [ ] Stół MG: balans wieżyczek przy alarmie, PT zamków, czy Lisz to nie za dużo.

## Oględziny (24.11)

Tymczasowy spec `99-hacienda` (nie w repo), instancja E2E od `po-T6` z `data/private`: MG
w Chromium, Iskra (Ola) w **Firefoksie**, 6/6:

1. MG: „Przykładowe” → „Hacienda Malcolma”, scena bez braków kompendium, 18 figur na miejscach.
2. Gracz na podjeździe: noc, oświetlone wejście, wieżyczki ze znaczkiem „wyłączona”; bez sufitowej
   wieżyczki, terminalu w kuchni i sejfu w danych gracza.
3. Prawy klik w Jannet → „🤝 Wymiana…”: „Apteczka Jannet · 2 m”, „Asortyment: Używki i leki 4”,
   15 pozycji „∞” (alkohole, antybiotyk, Błękitne szkło, Czarna szpryca, stym, syntkoka…).
4. Domofon → Backdoor PT 8 → Kontrola Monitoringu: 5 kamer w pasku „Oczy i urządzenia”.
5. Zjazd na Czarny LOD: Piekielny ogar wykrywa i zakłada starcie (mechanika 70e) — spec odwołał je
   ręką MG z hamulcem obrony; hasło PT 12, „Obrona: podjazd” (wieżyczki widoczne), „Obrona: taras”,
   „Gabinet” — Kontrola, wieżyczka sufitowa z naklejką `net-seized`.
6. Komputer Malcolma (gniazdo z biurka): hasło PT 12, Lisz, plik „podwójne księgi” — Ajdi pokazuje
   treść haka, „Skopiuj Plik” dostępne.
