import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { CreatureSpecies, MerchantAnimalOfferView } from '@vtt/shared';
import {
  CREATURE_NAME_MAX,
  CREATURE_SPECIES_LABELS,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  cpredHaggleDiscountAt,
  cpredHaggledPrice,
  readCreatureName,
} from '@vtt/shared';
import { clearNotices, notifyInfo, notifyRefusal } from '../notices.js';
import { animalBuyErrorText, buyAnimal } from '../socket.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { FOCUSABLE } from './ConfirmDialog.js';
import { HudIcon } from './HudIcon.js';
import { formatEd } from './exchange/items.js';

/**
 * Zwierzę na ladzie (etap 83c2, od 87 egzemplarz) — siostra `VehicleOffer`.
 * Każde jest jedyne w swoim rodzaju: portret i charakter widać **przed**
 * zakupem, a kupione znika z lady. „Kup — N ed” otwiera okno „Nowy pies”:
 * gracz nadaje tylko imię, bo `animal:buy` niesie je w tym samym żądaniu i psa
 * bez imienia nie ma. Cenę z targiem Fixera liczy tak samo jak serwer.
 */
export function AnimalOffer({
  characterId,
  offer,
  species,
  merchantId,
  blockedHint,
}: {
  /** Karta kupującego — portfel i właściciel psa. */
  characterId: string;
  offer: MerchantAnimalOfferView;
  species: CreatureSpecies;
  merchantId: string;
  /** Powód, dla którego kupić się teraz nie da (walka, zamknięty sklep). */
  blockedHint?: string | null;
}) {
  const card = useCharacterStore((s) => s.characters[characterId]);
  // Jeden pies na postać (83c1, `ANIMAL_LIMIT`) — klient mówi to przed zapłatą.
  const dog = useCharacterStore((s) =>
    Object.values(s.characters).find(
      (character) => character.data.creature?.ownerCharacterId === characterId,
    ),
  );
  const discount = cpredHaggleDiscountAt(card?.data.haggle, merchantId);
  const price = cpredHaggledPrice(offer.price, discount);
  const wallet = card?.data.eddies ?? 0;
  const [open, setOpen] = useState(false);

  const short = card !== undefined && wallet < price;
  const hint =
    blockedHint ??
    (dog
      ? `${card?.name ?? 'Ta postać'} ma już psa: ${dog.name}.`
      : short
        ? `Za mało eurodolców — ${card?.name ?? 'postać'} ma ${formatEd(wallet)}.`
        : null);

  return (
    <li className="vehicle-offer animal-offer" data-animal-offer={offer.id}>
      <AnimalPortrait url={offer.portraitUrl} name={offer.name} />
      <div className="vehicle-offer-body">
        <b className="vehicle-offer-name">{offer.name}</b>
        <span
          className="animal-offer-temperament"
          title={CREATURE_TEMPERAMENT_HINTS[offer.temperament]}
        >
          {CREATURE_TEMPERAMENT_LABELS[offer.temperament]}
        </span>
        <span className="vehicle-offer-detail">
          {CREATURE_SPECIES_LABELS[species]} · Kły · bez chromu i broni
        </span>
        <span
          className="vehicle-offer-detail"
          title="Każde zwierzę jest jedyne w swoim rodzaju — kupione znika z lady."
        >
          Jedyny egzemplarz
        </span>
        {dog ? (
          <span className="vehicle-owned-tag" title={`Pies tej postaci: ${dog.name}.`}>
            Ma psa: {dog.name}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className="small-button vehicle-offer-buy"
        disabled={hint !== null}
        title={
          hint ??
          (discount > 0
            ? `Cena ${formatEd(offer.price)} − ${discount}% z dobitego targu`
            : 'Najpierw imię, potem zapłata. Pies staje obok postaci na mapie.')
        }
        onClick={() => setOpen(true)}
      >
        Kup — {formatEd(price)}
      </button>
      {open && card ? (
        <NewAnimalDialog
          buyerId={characterId}
          buyerName={card.name}
          offer={offer}
          species={species}
          price={price}
          wallet={wallet}
          merchantId={merchantId}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </li>
  );
}

/**
 * Portret zwierzęcia na ladzie: cała grafika, nie krążek żetonu — po to gracz
 * na nią patrzy. Bez portretu (wzorzec bez zestawu) zostaje sylwetka psa.
 */
export function AnimalPortrait({ url, name }: { url: string | null; name: string }) {
  return url ? (
    <img src={url} alt={`Portret: ${name}`} className="animal-portrait" draggable={false} />
  ) : (
    <span className="animal-portrait animal-portrait--none" aria-hidden="true">
      <HudIcon name="dog" />
    </span>
  );
}

/**
 * Okno „Nowy pies” — portret, charakter egzemplarza, imię i „Zapłać”. Zostaje
 * otwarte, póki serwer nie odpowie, a po odmowie wraca do tego samego pola,
 * żeby imienia nie trzeba było pisać drugi raz.
 */
function NewAnimalDialog({
  buyerId,
  buyerName,
  offer,
  species,
  price,
  wallet,
  merchantId,
  onClose,
}: {
  buyerId: string;
  buyerName: string;
  offer: MerchantAnimalOfferView;
  species: CreatureSpecies;
  price: number;
  wallet: number;
  merchantId: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const validName = readCreatureName(name);
  const speciesLabel = CREATURE_SPECIES_LABELS[species];

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameField.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Klawisze okna zostają w oknie — Esc nie odkłada kubka, litery nie
    // włączają skrótów mapy.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!busy) onClose();
      return;
    }
    if (event.key !== 'Tab' || !box.current) return;
    const focusable = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function pay() {
    if (!validName || busy) return;
    setBusy(true);
    const ack = await buyAnimal({
      characterId: buyerId,
      merchantId,
      animalId: offer.id,
      expectPrice: price,
      name: validName,
    });
    setBusy(false);
    if (!ack.ok) {
      notifyRefusal('exchange', animalBuyErrorText(ack.error));
      return;
    }
    clearNotices('exchange');
    const where = ack.data?.tokenId
      ? `${validName} stoi obok: ${buyerName}.`
      : `Karta psa czeka w „Postaciach” — figura stanie na mapie razem z drużyną.`;
    notifyInfo(
      `${validName} — ${formatEd(ack.data?.price ?? price)}. Zostało ${formatEd(ack.data?.balance ?? wallet - price)}. ${where}`,
      { title: `Nowy pies: ${validName}`, topic: 'exchange' },
    );
    onClose();
  }

  return createPortal(
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={box}
        className="dialog animal-buy-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        data-owns-keys
      >
        <h3 id={titleId}>Nowy pies</h3>
        <div className="animal-buy-who">
          <AnimalPortrait url={offer.portraitUrl} name={offer.name} />
          <p className="animal-buy-lead">
            {speciesLabel} dla: <strong>{buyerName}</strong>.<br />
            Charakter: <strong>{CREATURE_TEMPERAMENT_LABELS[offer.temperament]}</strong>.{' '}
            {CREATURE_TEMPERAMENT_HINTS[offer.temperament]}
          </p>
        </div>
        <label className="animal-buy-name">
          <span>Imię</span>
          <input
            ref={nameField}
            type="text"
            maxLength={CREATURE_NAME_MAX}
            value={name}
            placeholder="np. Reks"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void pay();
            }}
            aria-label="Imię psa"
          />
        </label>
        <p className="animal-buy-total">
          {formatEd(price)} z konta: {buyerName} · zostanie {formatEd(wallet - price)}
        </p>
        <div className="confirm-dialog-actions">
          <button type="button" className="small-button" disabled={busy} onClick={onClose}>
            Anuluj
          </button>
          <button
            type="button"
            className="small-button small-button--primary"
            disabled={busy || !validName}
            title={
              !validName
                ? 'Najpierw imię psa.'
                : 'Pieniądze schodzą z konta, a pies staje obok postaci na mapie.'
            }
            onClick={() => void pay()}
          >
            {busy ? 'Płacę…' : `Zapłać ${formatEd(price)}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
