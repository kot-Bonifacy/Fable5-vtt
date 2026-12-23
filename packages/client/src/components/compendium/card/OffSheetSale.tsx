import { cpredVehicleForSale, cpredVehicleModelDetail, isAnimalEntry } from '@vtt/shared';
import type { VehicleEntry } from '@vtt/shared';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import { VehicleOffer } from '../../VehicleOffer.js';
import { CompendiumUpgradeBuy } from '../../VehicleWorkshop.js';
import { BuyerPicker } from './BuyerPicker.js';
import { saleRefusal, type EntryDeal } from './entry-deal.js';

/**
 * Rzeczy, które nie są wierszem karty: auto, ulepszenie auta i zwierzę — oferta
 * z własnym zakupem albo zdanie, gdzie się je dostaje.
 */
export function OffSheetSale({ deal }: { deal: EntryDeal }) {
  const setTarget = useCompendiumStore((s) => s.setBuyTarget);
  const { entry, isGm, targets } = deal;
  if (isAnimalEntry(entry)) {
    /* Etap 87: każde zwierzę jest niepowtarzalne, więc kupuje się konkretne
       z lady handlarza, a wpis tylko opisuje gatunek. */
    return (
      <p className="compendium-note">
        {isGm
          ? 'Zwierzę kupuje się tylko u handlarza. Wykładasz je na karcie NPC-a-handlarza, w sekcji „Sklep” → „Zwierzęta na sprzedaż”.'
          : 'Zwierzę kupuje się tylko u handlarza — tam widać, jak wygląda i jaki ma charakter.'}
      </p>
    );
  }
  if (entry.category === 'vehicleUpgrade' && targets.length > 0) {
    return (
      <CompendiumUpgradeBuy
        entry={entry}
        targets={targets}
        target={deal.target}
        onTarget={setTarget}
        listed={deal.price ?? 0}
        blockedHint={saleRefusal(
          deal,
          'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — ulepszenie kupisz w warsztacie (handlarz z kategorią „Ulepszenia pojazdów”).',
        )}
      />
    );
  }
  if (entry.category !== 'vehicle') return null;
  /* Etap 65a: pojazd to nie wiersz karty — klasę z podręcznika i auta
     służb daje MG albo Tabor Rodziny. Etap 67: model na sprzedaż kupuje
     się tu jak każdą rzecz (`vehicle:buy`), a auto ląduje w „Pojazdach”. */
  if (cpredVehicleForSale(entry) && targets.length > 0) {
    return <CarSale deal={deal} car={entry} />;
  }
  return (
    <p className="compendium-note">
      {entry.art
        ? 'Auto służb — nie jest na sprzedaż. Daje je MG w sekcji „Pojazdy” na karcie postaci albo w zakładce „Pojazdy”.'
        : 'Klasa z podręcznika — gracz kupuje konkretne modele aut z tej listy (z grafiką). Klasę daje MG w sekcji „Pojazdy” na karcie postaci, a Nomada bierze ją wierszem Taboru Rodziny w panelu Moto.'}
    </p>
  );
}

function CarSale({ deal, car }: { deal: EntryDeal; car: VehicleEntry & { art: string } }) {
  const className = useCompendiumStore((s) =>
    car.classId ? s.entries[car.classId]?.name : undefined,
  );
  return (
    <div className="compendium-assign compendium-vehicle-buy">
      <BuyerPicker deal={deal} label="Dla kogo auto" />
      <ul className="vehicle-offers">
        <VehicleOffer
          characterId={deal.target}
          entryId={car.id}
          name={car.name}
          art={car.art}
          detail={cpredVehicleModelDetail(car, className)}
          listed={deal.price ?? 0}
          blockedHint={saleRefusal(
            deal,
            'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — auto kupisz w salonie (handlarz z kategorią „Pojazdy”).',
          )}
        />
      </ul>
    </div>
  );
}
