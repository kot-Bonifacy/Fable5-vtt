# Etap 91 — Wygląd pancerzy i czytelny zakup

Zlecenie MG z 21.12.2026: „popraw wygląd pancerzy, aby były nieco bardziej urozmaicone (2–3 wersje), i żeby
kupowanie ich było bardziej instynktowne, bo obecnie kupuje się jakby dwie sztuki takich samych kamizelek”.
**Zrobiony 21.12.2026, bez migracji.**

**Zależności:** zasada domowa „kurtka z kapturem” z 24.11 (`decyzje-i-uproszczenia.md`). Ukończona.

## Co było nie tak

- Zakup od 24.11 jest jeden, ale karta rysowała tę samą sztukę w dwóch wierszach (Głowa, Korpus), każdy
  z własnym „Zdejmij” — czytało się to jak dwie kupione kamizelki.
- Każdy pancerz na głowę i korpus miał jedną ikonę: kurtkę ze stójką, bez osłony głowy.

## Decyzje MG (21.12)

1. Zostaje jedna sztuka na głowę i korpus; na karcie jeden wiersz „Głowa i korpus”.
2. Trzy sylwetki po OB: do 10 bluza z kapturem, 11–14 kurtka z płytami i hełmem, od 15 pełny pancerz.
3. Nowe ikony z game-icons.net zastępują rysunek MG; jego kurtka zostaje w środkowej, z hełmem.

## Rozstrzygnięcia bez pytań (do słowa MG)

- Dwa wiersze wracają, gdy głowę i korpus chronią różne sztuki. Pancerz z chromu zostaje w dwóch: ma osobne OB.
- Obudowa wieżyczki i drona to też jeden wiersz, „Cała maszyna”.
- Sztuka na samą głowę ma ikonę hełmu (wcześniej kamizelkę).
- Rzut oka na figurę bez zdanego Testu pokazuje neutralną kamizelkę — sylwetka po OB zdradzałaby OB.
- Ulepszanie (+1 OB) nie zmienia sylwetki: liczy się OB z wpisu Kompendium.
- Uprzedzenie o drugiej takiej samej sztuce nie blokuje zakupu.

## Zakres

- [x] `armor-light`, `armor-medium`, `armor-heavy`, `armor-head` w `public/icons/hud/`, atrybucja.
- [x] Jeden wiersz na karcie, szersza lista lokacji w plecaku (ucinała „Głowa i korpus”).
- [x] „głowa + korpus” na liście Kompendium i w kreatorze; w sklepie na pasku pod siatką i w dymku kafla.
- [x] „Już masz…” w Kompendium, sklepie i kreatorze.
- [x] Testy: `itemicons.test.ts`, E2E `99-pancerz/wyglad.spec.ts`.

## Kryteria ukończenia

- [x] Kevlar kupiony raz stoi na karcie raz, z jednym „Zdejmij”.
- [x] Trzy rodzaje pancerza da się odróżnić na liście bez czytania nazwy.
- [ ] Oko MG przy stole.
