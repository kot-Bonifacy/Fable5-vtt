# Etap 86 — Wzrok NPC-ów, dronów i kamer w ciemności

Zlecenie MG z 13.12.2026 (punkt 6 pytań etapu 85): podział na noktowizję i termowizję ma objąć też
wrogów i urządzenia. **Zrobiony 13.12.2026, bez migracji.**

**Zależności:** 75, 85 (podział optyki), 61 (skradanie), 70 (przejęte urządzenia). Ukończone.

## Decyzje MG (13.12)

1. Kamera, dron i wieżyczka mają z góry noktowizję i zwykłe widzenie, nic więcej. Ludzie — tylko z rzeczy
   na karcie (wszczep, gogle, celownik broni w rękach).
2. Wróg włącza optykę sam na ciemnej scenie, MG może zmienić.
3. Termowizja nie daje premii ani zauważenia bez rzutu: zwykła Percepcja przeciw Skradaniu.
4. Gracz nie widzi, że wróg ma optykę — tylko MG.
5. Noktowizja urządzeń: 20 m w stożku 90°, także po przejęciu w Sieci.
6. Kamera pilnuje tylko swojego stożka 90°, także w świetle.
7. Wróg, który widzi w ciemności kogoś, kto się nie skrada, a sam nie jest widziany: pasek dla MG,
   bez starcia.
8. „Kryjówka Maelstromu”: Mama Rdza — wszczep „Termowizja”, Bolec — gogle noktowizyjne.

## Rozstrzygnięcia bez pytań (do słowa MG)

- NPC z oboma trybami wybiera termowizję (zasięg dzienny, ludzie są ciepli).
- Kto widzi w ciemności, strzela bez kary −4 — drony i wieżyczki też, tak jak postacie od 29.11.
- Pasek mówi tylko o tym, co widać dzięki optyce; o kimś oświetlonym milczy jak dotąd. Ta sama para
  wróg–figura odzywa się znowu dopiero po minucie bez kontaktu.
- Człowieczeństwo Mamy: EMP 7 zamiast 6, żeby po nowym wszczepie dalej była „Na granicy”.
- Szerszenie, Pająki i „Sowa” mają noktowizję jak każdy dron; uśpione (wyłączone w Sieci) nie patrzą.

## Zakres

- [x] `tokenSightFor` uwzględnia zmysły figury: noktowizja do 20 m i termowizja (ciepłe figury w zasięgu
      wzroku) w stożku 45°, urządzenia 90°.
- [x] Zauważenie i skradanie w ciemności liczą się z tym wzrokiem, boty w walce też.
- [x] Urządzenia mają optykę wg rodzaju, także po przejęciu w Sieci.
- [x] MG widzi, czym patrzy wróg (znaczek gogli, rządek „Wzrok”), i może to zmienić; gracz nie dostaje nic.
- [x] Sceny przykładowe: „Kryjówka Maelstromu” (karty i notatki), „Fabryka dronów” (notatki).
- [x] Testy serwera `dark-watch.test.ts` (11), `shared` `nightsight.test.ts`, E2E `53-wzrok/t86-wzrok-npc`.

## Kryteria ukończenia

- [x] Wróg z optyką zauważa skradającego się w ciemności zgodnie z trybem, wróg bez niej — jak dotąd.
- [x] Żadna informacja o optyce wroga nie trafia do gracza.
- [x] Testy, oględziny w Firefoksie, umowy i decyzje zapisane.
