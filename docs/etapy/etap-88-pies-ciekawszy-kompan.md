# Etap 88 — Pies „Samodzielnie” wyraźnie ciekawszy od psa z odruchu

**Zlecenie MG z 20.12.2026:** różnica między psem z modelem a bez jest w praktyce niewielka; pies
w trybie „Samodzielnie” ma być wyraźnie ciekawszym kompanem — model dostaje więcej swobody.

Zależności: etap 83 (mózg psa) ✅, 87 ✅.

## Diagnoza (20.12)

Różnica jest mała z budowy, nie z braku okazji: model wybiera z tej samej krótkiej listy akcji co
odruch (`stay / guard / sniff / follow / approach / retreat / bite`), dźwięk i gest pochodzą z tego
samego słownika w obu trybach, a poza walką model decyduje wyłącznie o Neutralnym obcym. Same nowe
bodźce i luźniejsze gryzienie odruch nauczyłby się tabelką. Wyróżnikiem modelu mają być **pamięć
osób**, **inicjatywa w spokoju** i **wybór reakcji** na bodźce, których odruch nie różnicuje.

## Decyzje MG (pytania na starcie, 20.12)

1. **Słownik zostaje** — model dalej nie pisze tekstu psa (decyzja z 83 bez zmian). Inicjatywa
   w spokoju dostanie nowe pozycje słownika, nie wolny tekst.
2. **Agresywny pies w walce gryzie każdego Wroga** (postawa Wróg) bez rozkazu; poza walką sam
   starcia nie zaczyna. Pozostałe charaktery bez zmian.
3. **Nowe bodźce:** strzał lub wybuch blisko; **rana pana** — pies, **bez względu na charakter**,
   atakuje tego, kto zranił pana; **własna inicjatywa w spokoju**. (Nowe zapachy od MG — nie.)
4. **Pamięć osób między scenami** — tak, krótka.

## Założenia (bez pytań, do słowa MG)

- **Rana pana** = ktoś w tej walce zabrał panu PW (pudło się nie liczy). To reguła kodu (jak rozkaz
  zdany): działa w trybie „Samodzielnie” i w odruchu, model dokłada głos. **Rozkaz zdany wygrywa**
  („Zostań”, „Do nogi”), bez rozkazu albo po niezdanym Teście pies rusza na sprawcę. Z kilku
  sprawców — najbliższy. W trybie „Ręcznie” psa prowadzi gracz, reguła nie działa.
- **Agresywny i Wróg:** model może do Wroga podejść i go ugryźć; odruch gryzie tylko Wroga, który
  stoi obok (odruch zostaje ostrożny — to też różnica).
- **Strzał / wybuch:** atak bronią, która grzeje lufę (palna), albo atak obszarowy, w promieniu
  20 m od psa (strzelec albo punkt trafienia). Tylko pies „Samodzielnie” z panem przy stole; odzywa
  się od razu dźwiękiem i gestem (model wybiera z enumów, odruch według charakteru), najwyżej raz
  na 5 s. CP RED nie daje akcji poza turą, więc w walce huk trafia też do promptu najbliższej tury
  psa („Od ostatniej tury: …”). Własnego ugryzienia pies nie „słyszy”.

## Podetapy

### 88a — Gryzienie Wroga, rana pana, strzał i wybuch — ✅ 20.12

- [x] `shared`: `foe` i `woundedOwner` figury; `creatureVengeance` w odruchu i jako przymus
      w mózgu; `mayBite` agresywnego; prompt zna postawę i ranę pana; huki w stanie tury
- [x] `shared/creatures/noise.ts`: reakcja na huk — schemat, prompt, parser, odruch
- [x] serwer: kto zranił pana (`fightAttacks` + wpisy obrażeń), postawa w `lookAround`
- [x] serwer: `animal-noise.ts` — hak po karcie ataku, przerwa, pamięć huków do tury
- [x] testy `shared` (`brain.test.ts` +4, `noise.test.ts` 3) i serwera (`animal-brain.test.ts` +5);
      E2E `55-towarzysze` bez `@llm` 14/14 (bez zmian w specach — zmiana nie dotyka UI)

**Model na żywo (Basalt, 20.12):** tura — agresywny przy Wrogu obok 4/4 `bite`, przy Wrogu 8 m 4/4
`approach`, czujny przy Wrogu obok 4/4 `guard` (bez zębów w enumie), lękliwy po huku 4/4 `retreat`.
Huk — w pierwszej wersji model odpowiadał `yelp` („skowyt z bólu”) na prawie każdy huk, bez względu
na charakter; po wyjęciu `yelp` z enumu huku i zdaniu o charakterach w prompcie: lękliwy skomli
i podkula ogon, agresywny warczy na obcego, a na strzał pana szczeka, czujny ujada, przylepny przy
strzale pana skomli albo merda. 32/32 poprawne, ~70 ms. Hak w `attacks.ts` sprawdzony strzałem
palną w E2E `t88-pies-samodzielny` (`@llm`, 20.12).

**E2E na żywym modelu (20.12, `t88`, 4 zielone przebiegi z rzędu):** wszystkie odpowiedzi z enumów, głos
ze słownika, zemsta i „Zostań” jak w kodzie. **Wybory modelu prawie nie różnią się od odruchu** —
agresywny przy Neutralnym obcym 5/5 `stay/growl_low/hackles` (dokładnie odruch), lękliwy na huk 5/5
`whine` + `tail_tucked` albo `crouch` (odruch: `whine/tail_tucked`), w turze po huku lękliwy `retreat`
albo `follow` pana. To potwierdza diagnozę: różnicę zrobią dopiero 88b i 88c, nie nowe bodźce.

### 88b — Pamięć osób

Kilka wpisów „lubi / boi się / nienawidzi X” na karcie psa, dopisywanych po zdarzeniach (zranił
psa albo pana, nakarmił…), w promptach spotkania i tury; MG widzi je i kasuje. Do zaprojektowania.
Uwaga z E2E 20.12: pies ocenia obcego raz, w chwili pojawienia się figury (`meetStrangers` → `known`),
więc figura postawiona jako Neutralna i chwilę potem przestawiona na Wroga zostaje dla niego „poznaną”
Neutralną — pamięć osób powinna reagować też na zmianę postawy.

### 88c — Inicjatywa w spokoju

Co kilka minut spokoju samodzielny pies sam coś robi (obwąchuje kąt, podchodzi do Neutralnego,
kładzie się przy panu) — nowa sprawa w `animal-roam.ts`, nowe pozycje słownika. Do zaprojektowania.
