# Etap 87 — Niepowtarzalne zwierzęta u handlarza (Doktor Wróbel)

Zlecenie MG z 13.12.2026: u Doktor Wróbel („Klinika weterynaryjna”) ma być sklep ze zwierzętami na
poziomie „Czarny rynek”. Avatar zwierzęcia widać przed zakupem. Każde zwierzę jest niepowtarzalne: po
kupieniu tego jednego nie ma żadnego innego, a następne też będą pojedyncze i z własnym portretem.
**Zrobiony 13.12.2026**, migracja `20261213120000_merchant_animals`.

**Zależności:** 83 (pies), 46a (sklepy), 66h (klinika). Ukończone.

## Decyzje MG (13.12)

1. Doktor Wróbel sprzedaje jednego psa: **Avatar 57** (owczarek na ciemnym tle). Avatar 56 zostaje w puli MG.
2. **Zwierzę kupuje się tylko u handlarza**, także gdy kupuje MG. Wpis „Pies bojowy” w Kompendium
   zostaje jako opis.
3. Kolejne zwierzęta wykłada **MG w ustawieniach sklepu** na karcie handlarza; umie to też wzorzec sceny.
4. **Charakter ma egzemplarz** (nadaje MG, widać go na ladzie), **imię nadaje gracz**.

## Rozstrzygnięcia bez pytań (do słowa MG)

- Wróbel sprzedaje **tylko zwierzęta**: zakres „Zwierzęta” 4, reszta „nie handluje”, niczego nie skupuje,
  jej rzeczy nie stoją na półce. Chromu dalej nie sprzedaje (decyzja z 09.12).
- Pies jest czujny i kosztuje 10 000 ed (cena z etapu 83). Statystyki i limit jednego psa na postać bez zmian.
- **Kupione zwierzę nie wraca z „Resetuj scenę”** ani nie stoi w drugiej kopii sceny, dopóki ktoś nosi
  jego portret. MG dostaje wtedy powiadomienie z imieniem właściciela.
- Portret nie może się powtórzyć: serwer odmawia, gdy nosi go karta, figura, bot, szkic postaci albo inne
  zwierzę na ladzie.
- Własna cena egzemplarza nie mnoży się przez „Cena %” sklepu, jak własna cena wiersza towaru.
- Handlarz bez „Asortymentu z kompendium” pokazuje wszystkie wyłożone zwierzęta, a z asortymentem tylko do
  swojego poziomu „Zwierzęta”. Gdy poziom jest za niski, MG widzi ostrzeżenie z przyciskiem „Ustaw 4”.
- Zwierzęta stoją na górze okna „Wymiana”, nad kolumnami towaru.

## Zakres

- [x] `shared`: egzemplarz na ladzie (`systems/cpred/animalstock.ts`), protokół, `system.animals` we wzorcu.
- [x] Serwer: kolumna `Merchant.animals`, `animal:buy` z lady (jeden egzemplarz — jeden kupujący),
      `merchant:animal` dla MG, zajęte portrety, reset sceny, paczka sklepu i kampanii.
- [x] Klient: oferta i okno „Nowy pies” z portretem, „Zwierzęta na sprzedaż” na karcie handlarza,
      Kompendium bez „Kup”.
- [x] Scena „Klinika weterynaryjna”: sklep Doktor Wróbel i notatka MG.
- [x] Testy: `animalstock.test.ts`, `animals.test.ts`, wzorzec, paczka, E2E `55-towarzysze/t87-zwierzeta-u-doktor`.

## Kryteria ukończenia

- [x] Gracz widzi portret i charakter, zanim zapłaci, a kupiony pies ma ten portret na karcie i figurze.
- [x] Po zakupie lada jest pusta u wszystkich, a z dwóch kupujących naraz psa dostaje jeden.
- [x] MG dokłada następne zwierzę z własnym portretem bez zmiany kodu.
- [x] Testy, oględziny w Firefoksie, umowy i decyzje zapisane.
