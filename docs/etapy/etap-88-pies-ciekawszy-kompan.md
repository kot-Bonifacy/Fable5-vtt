# Etap 88 — Pies „Samodzielnie” wyraźnie ciekawszy od psa z odruchu — ✅ 20.12 (88a–88c)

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

### 88b — Pamięć osób — ✅ 20.12

**Decyzje MG (pytania na starcie 88b, 20.12):** wpis dopisują cztery zdarzenia — **zranił psa albo pana**,
**leczył psa**, **walczył u boku pana** i **ręka MG**; pamięć jest krótka jako **limit wpisów** (6, bez
upływu czasu); pamięć zmienia **także zęby i odruch**, nie tylko prompt; widzi ją **tylko MG**.

Jak działa (założenia przyjęte bez pytań — do słowa MG):

- **Wpis:** osoba + uczucie (`lubi` / `boi się` / `nienawidzi`) + powód. Najwyżej 6 osób, nowe zdarzenie
  idzie na górę i wypycha najstarszy wpis; zdarzenie z tą samą osobą odświeża jej wpis (ostatnie wygrywa),
  z wyjątkiem „walczył u boku” — ten nie zmazuje lęku ani nienawiści. Pana pies nie „pamięta”.
- **Uczucie z charakteru:** rana psa albo pana — agresywny i czujny **nienawidzą**, lękliwy i przylepny
  się **boją**; leczenie i walka u boku — **lubi**; MG wybiera uczucie sam.
- **Rana** = wpis obrażeń z kartą ataku, który zabrał PW (hak w `logDamage`, więc każda droga obrażeń);
  pies musi stać na tej samej scenie, tryb prowadzenia nie gra roli (pies „Ręcznie” też pamięta). Strefa,
  ogień i ręka MG na pasku nie mają sprawcy, więc nie wchodzą. Własne ugryzienie i strzał pana — bez wpisu.
- **Leczył** = udane Ustabilizowanie albo Leczenie/Łatanie rany krytycznej psa (także zabiegi w klinice).
  Dawki leków się nie liczą.
- **Walczył u boku** = w trwającej walce obcy (nie stado) zabrał PW komuś, kto w tej walce zranił psa albo pana.
- **Kto jest osobą:** karta (`c:<id>`) — przeżywa zmianę sceny; figura bez karty (statysta) — sama figura
  (`t:<id>`), więc tylko na tej scenie. „Resetuj” sceny wzorca stawia nowe karty — pies je zapomina.
- **Gdzie leży:** w profilu mózgu psa (`BotAnimal.memory`), nie na karcie — kartę psa dostaje właściciel,
  a profil tylko MG. MG widzi i zmienia pamięć w oknie mózgu (panel „Boty” → pies → zakładka „Pamięć”):
  lista z „✕ Zapomnij” i „Zapamiętaj” osobę z kart kampanii.
- **Co zmienia:** w walce **nienawidzonego pies gryzie sam** (model i odruch, każdy charakter; stada nigdy),
  odruch **cofa się przed tym, kogo się boi**, gdy ten stoi bliżej niż 4 m (i pies ma metry); w prompcie
  tury i spotkania przy figurze stoi „pies go LUBI / się go BOI / go NIENAWIDZI (powód)”. Przy spotkaniu
  **model pyta się o każdego, kogo pies pamięta** — także o Wroga i Przyjaznego; uraza zajmuje psa jak
  Wróg, a odruch bez modelu: strach — chowa się za pana, nienawiść — warczy jak na Wroga, sympatia — merda
  (czujny i przylepny podchodzą).
- **Uwaga z E2E 20.12 (zmiana postawy):** figura przestawiona na postawę groźniejszą (Neutralna → Wróg) jest
  dla psa znów nowa; uspokojenie po walce (Wróg → Neutralna) spotkania nie budzi.

- [x] `shared/creatures/memory.ts`: wpis, klucz osoby, uczucie z charakteru, limit, odczyt, zdanie promptu
- [x] `shared`: pamięć w odruchu walki (zęby, cofanie), `mayBite`, promptach tury i spotkania, odruchu
      i kolejności spotkania; `BotAnimal.memory` w profilu
- [x] serwer: `animal-memory.ts` — haki rany (`logDamage`) i leczenia (`character-rolls.ts`), zdarzenie MG
      `animal:memory`; `syncAnimalBrain` nie zmazuje pamięci; `lookAround` czyta pamięć; zmiana postawy
- [x] klient: zakładka „Pamięć” w oknie mózgu psa
- [x] testy `shared` (`memory.test.ts` 13), serwera (`animal-brain.test.ts` +5), E2E `t83-pies-ai` (`@szybkie`,
      +1: MG dopisuje i kasuje) i `t88-pies-samodzielny` (`@llm`, +1: wpis o Zbirze z prawdziwej rany pana,
      znajomego z pamięci ocenia model)

**Model na żywo (Basalt, 20.12, `t88` 4/4):** w turze psa Zbir stoi z dopiskiem `(fears)` z prawdziwej rany pana;
lękliwy pies przy lubianym Weterynarzu (Neutralny) — model `stay/whine/wag` (odruch: `stay/none/wag`). Szerszego
pomiaru na czterech charakterach (jak w 88a) nie było — warto przy 88c albo przy stole.

### 88c — Inicjatywa w spokoju — ✅ 20.12

**Decyzje MG (pytania na starcie 88c, 20.12):** wybiera **model, a bez niego odruch**; rytm **co 8–12 min**
spokoju; stół widzi czynność **tylko dymkiem** nad figurą (bez wiersza czatu); repertuar: **obwąchuje miejsce**,
**podchodzi do kogoś**, **gest na miejscu** (bez „przy panu”: kładzenia się u nóg i trącania nosem).

Jak działa (założenia przyjęte bez pytań — do słowa MG):

- **Spokój** = pies „Samodzielnie” chodzi sam (`roamingDog`), nie ma sprawy ani wskazania zapachu, na scenie
  nie ma walki ani „Przed walką”, pan stoi i się nie skrada, figura psa nie jest ukryta, a **Wróg albo ktoś,
  kogo pies się boi lub nienawidzi, nie stoi bliżej niż 4 m** (dopisane po zrzucie z E2E: pies otrząsał się
  obok rannego Wroga). Każda sprawa i każdy głos psa (`animalStirred`) liczy spokój od nowa; po nim losuje się
  pauza 8–12 min. Pętla co 10 s patrzy, któremu psu minęła.
- **Czynności** (`CREATURE_IDLE_ACTS`): `explore` (obwąchuje miejsce), `visit` (podchodzi), gesty `yawn`,
  `scratch`, `stretch`, `shake`, `roll`. Gesty działają zawsze — także przy „Ruch graczy: Stop”, „Zostań”,
  „Pilnuj” i „Do nogi”; ruch tylko wtedy, gdy pies może odejść od pana (te rozkazy go trzymają).
- **Miejsca** — tylko to, co gracz też zna i co pies widzi, w smyczy 8 m od pana i do 12 m od psa: drzwi
  i bramy, które gracz sam otwiera (innych gracz nie widzi), skrzynie i stosy z widoku gracza, jawne osłony.
  Nazwa skrzyni czy osłony idzie tylko do modelu; dymek mówi rodzajem („_obwąchuje skrzynię_”). Pies idzie,
  a dymek staje dopiero na miejscu; potem chwila i powrót do pana.
- **Do kogo** — nie do Wroga i nie do tego, kogo się boi lub nienawidzi; lękliwy tylko do swoich (figury
  drużyny), Przyjaznych i lubianych. Miejsca bliżej niż 4 m od zagrożenia odpadają.
- **Model** dostaje charakter, spokój w minutach, miejsca `p…`, figury `f…` z pamięcią (88b) i dwie ostatnie
  czynności; **ostatnia wypada z enumu** (model lubi powtarzać). Dźwięk tylko `none / bark / whine / howl`,
  „Cicho” zdejmuje głośne. **Odruch** losuje z wagami charakteru (czujny i agresywny węszą, lękliwy ziewa
  i się otrząsa, przylepny szuka towarzystwa i się tarza), bez obu ostatnich czynności.
- **Dymek bez czatu**: zdarzenie `animal:bubble` do widzów sceny; dźwięk gra tylko u widza, który ma figurę
  psa na mapie (bez wiersza psa z drugiego końca mapy nikt by nie zrozumiał). MG widzi ślad decyzji
  („Ziewa”, „Obwąchuje miejsce: Skrzynia (6 m)”, „Spokój od 9 min · odruch: …”).
- **Bez przełącznika dla MG** (zasada „najmniej ustawień”): zatrzymany mózg psa i tryb „Ręcznie” wyłączają
  inicjatywę jak resztę samodzielności.

- [x] `shared/creatures/idle.ts`: czynności, miejsca, menu, prompt, schemat, parser, odruch z wagami, słownik
      dymków; `AnimalBubblePush` w protokole
- [x] serwer: `animal-idle.ts` (pętla spokoju, miejsca i figury, model albo odruch, dymek, ślad, dziennik
      `animal-idle`), sprawa `explore` i `actOnIdle` w `animal-roam.ts`, `animalStirred`, `askAnimal` ogólny,
      `DogScene.sees` / `vision`; `config.animalIdleScript` (`VTT_ANIMAL_IDLE_SCRIPT`, poza produkcją)
- [x] klient: `animal:bubble` → `receiveCreatureBubble` (dymek, dźwięk tylko przy figurze na mapie)
- [x] testy `shared` (`idle.test.ts` 9), serwera (`animal-peace.test.ts` +6), klienta (+1), E2E `t83-pies-ai`
      (`@szybkie`, +1: dymek u Oli w Firefoksie, bez wiersza czatu) i `t88-pies-samodzielny` (`@llm`, +1:
      cztery charaktery na żywym modelu)

**Model na żywo (Basalt, 20.12, `t88`, 12 inicjatyw, wszystkie z modelu, 0,3–1,4 s):** czujny — ziewa,
podchodzi do lubianego Weterynarza, obwąchuje skrzynię; agresywny — drapie się, skrzynia, Weterynarz; lękliwy —
ziewa, skrzynia, Weterynarz (lubiany); przylepny — przeciąga się i dwa razy idzie do Iskry (drużyna). Do Wroga
i do Neutralnego spoza smyczy nie poszedł żaden. W pierwszym przebiegu pies miał jeszcze „Zostań” z testu
zemsty i dostawał same gesty — test daje teraz „Wolny” przed pomiarem.
