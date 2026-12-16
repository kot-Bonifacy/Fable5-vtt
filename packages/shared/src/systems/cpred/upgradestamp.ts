/**
 * Stempel Ulepszania Technika w drodze (16.12.2026, s. 148).
 *
 * „Dany przedmiot można ulepszyć tylko raz” mówi o **przedmiocie**, a wszczep
 * w VTT zmienia kształt: raz jest wierszem Wyposażenia, raz wierszem chromu,
 * a cyberbroń i pancerz z chromu mają jeszcze własne wiersze `chrome:`. Każde
 * miejsce, które przepisuje rzecz z jednego kształtu w drugi, bierze stempel
 * tą funkcją — pole dopisane tylko w jednym z nich gubiło zapłacone ulepszenie
 * i pozwalało ulepszyć tę samą rzecz drugi raz.
 *
 * Moduł niczego nie importuje, żeby wołały go obie strony cyklu
 * (`cyberweapons.ts` ↔ `itemupgrade.ts`).
 */

export interface CpredUpgradeStamp {
  /** Sposób Ulepszania (`CPRED_ITEM_UPGRADES`). */
  upgrade?: string;
  /** Przy `exoticAmmo`: wybrany rodzaj amunicji niestandardowej. */
  upgradeAmmoId?: string;
}

/** Same pola stempla — do rozsmarowania na nowym wierszu tej samej rzeczy. */
export function cpredUpgradeStampOf(row: CpredUpgradeStamp | null | undefined): CpredUpgradeStamp {
  if (!row?.upgrade) return {};
  return {
    upgrade: row.upgrade,
    ...(row.upgradeAmmoId ? { upgradeAmmoId: row.upgradeAmmoId } : {}),
  };
}
