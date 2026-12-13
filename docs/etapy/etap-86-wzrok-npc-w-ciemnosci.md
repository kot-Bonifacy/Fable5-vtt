# Etap 86 — Wzrok NPC-ów, dronów i kamer w ciemności

Zlecenie MG z 13.12.2026 (punkt 6 pytań etapu 85): podział na noktowizję i termowizję ma objąć też
wrogów i urządzenia. Plan do uzgodnienia — pytania niżej zadać MG na starcie etapu.

**Zależności:** 75, 85 (podział optyki), 61 (skradanie), 70 (przejęte urządzenia). Ukończone.

## Stan na dziś

- Zmysły (`FigureSenses`) działają tylko dla **gracza prowadzącego figurę**: `ownSense` w
  `realtime/vision.ts`. NPC z cyberokiem albo celownikiem ma rządek „Wzrok” na belce MG i traci kary
  do ataku, ale jego wzrok na mapie się nie zmienia.
- `tokenSightFor` (`realtime/vision.ts`) liczy, co widzi figura, i zmysłów nie czyta. Korzystają z niego
  skradanie (`sneak.ts`), boty w walce (`bot-combat.ts`) i pies (`animal-senses.ts`).
- Przejęta kamera, wieżyczka i dron pożyczają netrunnerowi zwykły wzrok (`net-cameras.ts`). Wpis kamery
  w Kompendium mówi, że widzi przy słabym świetle, w podczerwieni i ultrafiolecie.

## Zakres

- [ ] `tokenSightFor` uwzględnia zmysły figury: noktowizja — do 20 m w stożku 45°, termowizja — ciepłe
      figury w zasięgu wzroku w tym samym stożku.
- [ ] Zauważenie i skradanie w ciemności liczą się z tym wzrokiem.
- [ ] Urządzenia mają optykę wg rodzaju (kamera, wieżyczka, dron), także po przejęciu w Sieci.
- [ ] MG widzi, czym patrzy wróg, i może to zmienić; gracz dowiaduje się tylko z fikcji albo znaczka,
      jeśli MG tak zdecyduje.
- [ ] Sceny przykładowe: przegląd wrogów („Fabryka dronów”, „Kryjówka Maelstromu”) — kto co dostaje.
- [ ] Testy serwera (skradanie w ciemności z optyką i bez) i E2E w `53-wzrok`.

## Pytania do MG na start

1. Kto ma optykę domyślnie: tylko NPC z odpowiednią rzeczą na karcie, czy też z góry kamery, wieżyczki
   i drony?
2. Czy wróg z optyką włącza ją sam w ciemnej scenie, czy robi to MG z belki?
3. Czy termowizja wroga psuje skradanie (ciepło widać mimo mroku), a noktowizja tylko do 20 m?
4. Czy gracz widzi na figurze wroga znaczek trybu (gogle), żeby wiedział, przed czym się chowa?
5. Czy Szerszenie i „Sowa” mają noktowizję, termowizję czy nic?

## Kryteria ukończenia

- [ ] Wróg z optyką zauważa skradającego się w ciemności zgodnie z trybem, wróg bez niej — jak dziś.
- [ ] Żadna informacja o optyce wroga nie trafia do gracza, jeśli MG jej nie pokazał.
- [ ] Testy, oględziny w Firefoksie, umowy i decyzje zapisane.
