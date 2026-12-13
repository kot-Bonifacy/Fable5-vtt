# Etap 85 — Noktowizja albo termowizja: podział broni, wszczepów i gogli

Zlecenie MG z 13.12.2026: dotąd każda rzecz do patrzenia w ciemności dawała oba tryby (decyzja
z 29.11). Teraz rzecz daje noktowizję **albo** termowizję, a oba tylko sprzęt z górnej półki.

**Zależności:** 75 (noktowizja i termowizja na mapie), 79 (chrom), 47a (cennik domowy). Ukończone.

## Podział

Ceny w skali podręcznika / przy stole (cennik domowy ×10).

| rzecz                                                            | cena                      | tryb                    |
| ---------------------------------------------------------------- | ------------------------- | ----------------------- |
| Celownik noktowizyjny (dawniej „(podczerwień)”)                  | 500 / 5 000               | noktowizja              |
| Gunmart Midnight Defender, Gunmart Midnight Hunter               | 550 / 5 500               | noktowizja              |
| Militech Starshot                                                | 1 500 / 15 000            | oba (dwa celowniki)     |
| Wszczep „Widzenie w ciemności/podczerwieni/UV”                   | 2 × 500 / 2 × 5 000       | oba                     |
| **nowe:** Celownik termowizyjny (dodatek, Wojskowe)              | 1 000 / 10 000            | termowizja              |
| **nowe:** wszczep „Noktowizja” (para oczu, po 1 gnieździe)       | 2 × 100 / 2 × 1 000       | noktowizja              |
| **nowe:** wszczep „Termowizja” (jedno oko, 1 gniazdo)            | 500 / 5 000               | termowizja              |
| **nowe:** Mustang Arms ARS-5 (egzotyczny, Wojskowe)              | 1 000 / 10 000            | termowizja              |
| **nowe:** Gogle noktowizyjne (Uliczne) / termowizyjne (Wojskowe) | 100 / 1 000 i 500 / 5 000 | noktowizja / termowizja |

Lornetka i smartkulary zostają bez mechaniki.

## Decyzje MG (13.12)

1. Wchodzą wszystkie nowe pozycje, także gogle.
2. Noktowizja dalej znosi karę za dym — jak termowizja.
3. Termowizja dalej znosi karę −4 także przy zimnym celu.
4. Midnight Hunter — noktowizja.
5. Kto miał celownik noktowizyjny, traci termowizję od razu, bez niczego w zamian.
6. Wzrok NPC-ów, dronów i kamer — osobny etap (`etap-86-wzrok-npc-w-ciemnosci.md`, zrobiony 13.12).

## Rozstrzygnięcia bez pytań (do słowa MG)

- Gogle zakłada się z karty („Załóż” w Ekwipunku), za darmo, także w walce. Na oczach są jedne:
  założenie drugich zdejmuje pierwsze. Działają z każdą bronią.
- Dwa celowniki na jednej broni (noktowizyjny i termowizyjny) wolno zamontować — dają oba tryby.
- ARS-5 zachował z DLC złącze smartguna i lunetę snajperską; zmieniła się tylko optyka do ciemności.

## Zrobione

- [x] `shared`: `sight` celownika, `attachmentSights`, `CpredWeaponRow.sightOn`, wiersze chromu
      i gogli, `optics.ts`; testy `nightsight`, `optics`, `attachments`, `attacks`.
- [x] Serwer: `vision:mode`, `weapon:draw`, `weapon:attachment`, `readSheetSenses` (gogle i EMP);
      testy `weapon-night-sight`, `sheet-senses`, `attacks`.
- [x] Klient: „Załóż” / „Zdejmij”, ikona `cw-thermal`, zestaw trybów w `hudSignature`.
- [x] ARS-5 w `data/private/cpred/compendium/weapons-gunmas.json` (poza repo).
- [x] E2E `53-wzrok/t75-noktowizor-broni` (gogle z karty w Firefoksie).

Naprawione przy okazji: cyberoko wyłączone impulsem EMP dalej dawało obraz na mapie
(`readSheetSenses` nie czytał `empOff`), a dwa wszczepy w jednym oku liczyły się tam za parę.
