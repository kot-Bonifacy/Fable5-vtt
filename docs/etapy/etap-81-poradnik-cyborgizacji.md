# Etap 81 — Poradnik pod „?”: jak działa cyborgizacja

Zlecenie MG z 10.12.2026: „w miejscu przycisku „?” w górnej belce głównego UI umieść instrukcję,
jak działa cyborgizacja, bo to dość skomplikowane; zwłaszcza potrzeba informacji, jakie elementy
są bazowe (najlepiej też możliwość określenia, czy ma się to już kupione, i odesłanie do
Kompendium, które zadziała, jeżeli gracz ma do niego dostęp); przydałyby się ładne grafiki”.

**Zależności:** 27f (okno skrótów), 76 (sylwetka, ikony `cw-*`), 77 (chrom u Medyka), 78
(dopasowanie przed zakupem, `reveal` z 79d2), 80 (brudny chrom). Wszystkie ukończone.

## Decyzje MG (10.12, pytania na starcie)

1. **„?” zostaje**, ale okno nie nazywa się już „Skróty klawiszowe”, tylko **„Poradnik”**;
   skróty to jedna z zakładek, obok „Cyborgizacja”.
2. **Czy podstawa jest kupiona — z karty postaci** (wszczepiona / w Wyposażeniu / brak), bez
   ręcznych ptaszków. MG wybiera postać z listy, gracz widzi swoją.
3. **Grafiki z istniejących zasobów**: kontur sylwetki z karty „Cyborgizacje” z pinezkami
   pięciu podstaw, ikony `cw-*` i HUD (game-icons.net), rysunek gniazd, droga wszczepu, pasek
   Człowieczeństwa — wszystko SVG/CSS w barwach motywu.

## Rozstrzygnięcia bez pytań

- **Zakładka zapamiętana w przeglądarce** (`localStorage` `vtt.help.tab`), domyślnie
  „Cyborgizacja”. Przycisk „Jak działa VTT” (MG) przeszedł z paska skrótów do nagłówka okna.
- **Pięć podstaw**: Sprzęg neuralny, Cyberoko (×2), Zestaw cyberaudio, Cyberręka (×2),
  Cybernoga (×2). Wpisy Kompendium szuka się po polach (`foundation`, `type`, `limb`), nie po id —
  kampania z własnym Kompendium też je znajdzie, a bez Kompendium zostają nazwy zastępcze.
- **„Dostęp do Kompendium”**: odsyłacz („W Kompendium →”, nazwy opcji) jest przyciskiem tylko
  wtedy, gdy wpis jest w Kompendium, które klient dostał; inaczej zostaje zwykłym tekstem
  z dymkiem. Kompendium nie ma dziś osobnych uprawnień na gracza — wpis zablokowany poziomem
  sklepu jest widoczny (wyszarzony), więc odsyłacz do niego działa.
- **Stan podstawy**: ✓ Wszczepione (N z 2), ▣ W Wyposażeniu — czeka na Medyka, ✗ Brak; brudne
  sztuki z etapu 80 osobno („najpierw Oczyszczenie”). Pinezka na sylwetce w tym samym kolorze,
  karta podświetla swoją pinezkę po najechaniu.
- **Treść** to własna parafraza zasad, które VTT już prowadzi (etapy 23a, 76–80), bez zdań
  podręcznika. Liczby (PT 13/15/17, robocizna, limit 7, −2/−4 sufitu) czyta z `shared`.
- **Gracz widzi tylko swoje postacie**; MG — postacie graczy i otwartą kartę NPC-a.

## Zakres

- `shared/systems/cpred/chromeguide.ts`: `CPRED_CHROME_FOUNDATIONS`,
  `cpredChromeFoundationGuide` (wpis, PT, pudełka z podstawą, Wyposażenie, opcje),
  `cpredChromePoolGuide`; testy vitest.
- Klient: `HelpWindow.tsx` (dawny `ShortcutsWindow.tsx`, zakładki), `ChromeGuide.tsx`,
  `helpStore.tab`, `BODY_SLOT_POINTS` przeniesione do `body-silhouette.ts`, style w
  `14-windows.css`.
- E2E `54-cyborgizacje/t81-poradnik` (`@szybkie`, `po-T6`); `t8c-ui` i `t74` przepięte na
  „Poradnik”.

## Kryteria ukończenia

- [x] „?” (przycisk i klawisz) otwiera okno „Poradnik” z zakładkami „Cyborgizacja” i „Skróty
      klawiszowe”; zakładka zapamiętana.
- [x] Zakładka „Cyborgizacja” wymienia podstawy (sylwetka z pinezkami + karty), przy każdej:
      gniazda, miejsce montażu i PT, przykładowe opcje, odsyłacz do Kompendium.
- [x] Stan podstawy z karty wybranej postaci (wszczepiona / w Wyposażeniu / brak).
- [x] Odsyłacz otwiera wpis w Kompendium bocznego panelu; bez wpisu jest tekstem.
- [x] Droga wszczepu, gniazda, rodziny bez podstawy i Człowieczeństwo z grafikami.
- [x] Testy `shared`, klient, E2E zielone; oględziny w Firefoksie (gracz) i Chromium (MG).

Poza zakresem (do słowa MG): osobne uprawnienia Kompendium na gracza, kolejne rozdziały
Poradnika (np. netrunning, pościg).
