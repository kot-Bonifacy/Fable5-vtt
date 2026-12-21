# Etap 89 — Avatary figur na czacie

Zlecenie MG z 21.12.2026: „aby w czacie wszystkie tokeny były identyfikowane podobnie jak Reks z widokiem
swojego avatara”. **Zrobiony 21.12.2026, migracja `20261221100000_chat_figure`.**

**Zależności:** 60 (czytelny czat), 83c2 (wiersz psa). Ukończone.

## Decyzje MG (21.12)

1. Avatar ma **każdy wiersz podpisany imieniem figury**: wypowiedź, rzut, atak, obrażenia, Akcja, leczenie.
   Karty z tytułem zamiast imienia („Zegar świata”, „Wezwanie do Testu”, „Zakup”) — nie.
2. Figura, której gracz nie ma na swojej mapie (ukryta, za ścianą, w ciemności), to dla niego **sylwetka**;
   MG widzi portret zawsze. Rozstrzyga chwila wpisu — wiersz nie odsłania się później.
3. Na karcie ataku tylko działający, bez avatara celu.

## Rozstrzygnięcia bez pytań (do słowa MG)

- Obrazek figury z mapy (także ikona urządzenia i inicjał); bez obrazka — portret z karty. Zapisany w chwili
  wpisu, późniejsza zmiana nie przerabia historii.
- Postać gracza i pies gracza mają portret u całego stołu także wtedy, gdy ktoś ich akurat nie widzi —
  drużyna zna swoje twarze.
- NPC bez figury na aktywnej scenie to sylwetka; **bot** bez figury rozmawia portretem z profilu jak dotąd
  (telefon), a z figurą ukrytą przed graczem — sylwetką, także w wierszu „pisze…”.
- Bez avatara: MG od siebie, `/r` i szept podpisane kontem, pojazdy i przeszkody w pościgu, strefy, LOD i Demon,
  ripperdoc MG bez karty, wiersze sprzed etapu (nie zapisywały figury; po imieniu myliłyby dwóch „Gangerów”).

## Zakres

- [x] `ChatMessage.figure` i `chatFigure` (`realtime/chat-figure.ts`) we wszystkich miejscach zapisu kart figur.
- [x] Przycięcie per widz na żywo i w historii, razem z portretem bota i psa.
- [x] `ChatAvatar` w nagłówkach kart i w zwiniętej linii ataku; dwie figury z różnym obrazkiem się nie sklejają.
- [x] Testy: `chat-figure.test.ts`, E2E `50-przegladarki/t89-avatary-czatu`.

## Kryteria ukończenia

- [x] Gracz, NPC i rzut mają avatar u MG i u gracza.
- [x] Wygląd figury, której gracz nie widzi, nie opuszcza serwera.
- [x] Testy, oględziny w Firefoksie, umowa zapisana.
