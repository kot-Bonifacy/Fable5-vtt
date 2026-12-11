import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { CreatureSpecies, CreatureTemperament } from '@vtt/shared';
import {
  CREATURE_NAME_MAX,
  CREATURE_SPECIES_LABELS,
  CREATURE_TEMPERAMENTS,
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
 * Pies do kupienia (etap 83c2, zlecenie MG z 11.12.2026) — jedna karta oferty
 * dla Kompendium i lady hodowcy, siostra `VehicleOffer`. „Kup — N ed” otwiera
 * okno „Nowy pies” (decyzja MG z 11.12): imię i charakter wybiera się **przed**
 * zapłatą, bo `animal:buy` niesie je w tym samym żądaniu i psa bez imienia nie
 * ma. Cenę z targiem Fixera liczy tak samo jak serwer.
 */
export function AnimalOffer({
  characterId,
  entryId,
  name,
  species,
  detail,
  listed,
  merchantId,
  blockedHint,
}: {
  /** Karta kupującego — portfel i właściciel psa. */
  characterId: string;
  entryId: string;
  name: string;
  species: CreatureSpecies;
  /** Zdanie pod nazwą — opis wpisu albo krótka linia gatunku. */
  detail: string;
  /** Cena przed targiem: katalogu albo lady (z mnożnikiem handlarza). */
  listed: number;
  merchantId?: string;
  /** Powód, dla którego kupić się teraz nie da (walka, poziom, zamknięty sklep). */
  blockedHint?: string | null;
}) {
  const card = useCharacterStore((s) => s.characters[characterId]);
  // Jeden pies na postać (83c1, `ANIMAL_LIMIT`) — klient mówi to przed zapłatą.
  const dog = useCharacterStore((s) =>
    Object.values(s.characters).find(
      (character) => character.data.creature?.ownerCharacterId === characterId,
    ),
  );
  const discount = cpredHaggleDiscountAt(card?.data.haggle, merchantId ?? null);
  const price = cpredHaggledPrice(listed, discount);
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
    <li className="vehicle-offer animal-offer" data-animal-offer={entryId}>
      <HudIcon name="dog" className="animal-offer-art" />
      <div className="vehicle-offer-body">
        <b className="vehicle-offer-name">{name}</b>
        <span className="vehicle-offer-detail">{detail}</span>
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
            ? `Cena ${formatEd(listed)} − ${discount}% z dobitego targu`
            : 'Najpierw imię i charakter, potem zapłata. Pies staje obok postaci na mapie.')
        }
        onClick={() => setOpen(true)}
      >
        Kup — {formatEd(price)}
      </button>
      {open && card ? (
        <NewAnimalDialog
          buyerId={characterId}
          buyerName={card.name}
          entryId={entryId}
          species={species}
          price={price}
          wallet={wallet}
          {...(merchantId ? { merchantId } : {})}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </li>
  );
}

/**
 * Okno „Nowy pies” — imię, charakter (cztery do wyboru, jedno zdanie o każdym)
 * i „Zapłać”. Zostaje otwarte, póki serwer nie odpowie, a po odmowie wraca do
 * tych samych pól, żeby imienia nie trzeba było pisać drugi raz.
 */
function NewAnimalDialog({
  buyerId,
  buyerName,
  entryId,
  species,
  price,
  wallet,
  merchantId,
  onClose,
}: {
  buyerId: string;
  buyerName: string;
  entryId: string;
  species: CreatureSpecies;
  price: number;
  wallet: number;
  merchantId?: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [temperament, setTemperament] = useState<CreatureTemperament | null>(null);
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
    if (!validName || !temperament || busy) return;
    setBusy(true);
    const ack = await buyAnimal({
      characterId: buyerId,
      entryId,
      expectPrice: price,
      name: validName,
      temperament,
      ...(merchantId ? { merchantId } : {}),
    });
    setBusy(false);
    const topic = merchantId ? 'exchange' : 'character';
    if (!ack.ok) {
      notifyRefusal(topic, animalBuyErrorText(ack.error));
      return;
    }
    clearNotices(topic);
    const where = ack.data?.tokenId
      ? `${validName} stoi obok: ${buyerName}.`
      : `Karta psa czeka w „Postaciach” — figura stanie na mapie razem z drużyną.`;
    notifyInfo(
      `${validName} — ${formatEd(ack.data?.price ?? price)}. Zostało ${formatEd(ack.data?.balance ?? wallet - price)}. ${where}`,
      { title: `Nowy pies: ${validName}`, topic },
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
        <p className="animal-buy-lead">
          {speciesLabel} dla: <strong>{buyerName}</strong>. Imię zmienisz później na karcie psa,
          charakter — już tylko MG.
        </p>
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
        <fieldset className="animal-buy-temperaments">
          <legend>Charakter</legend>
          {CREATURE_TEMPERAMENTS.map((id) => (
            <label key={id} className="animal-buy-temperament">
              <input
                type="radio"
                name={`${titleId}-temperament`}
                value={id}
                checked={temperament === id}
                onChange={() => setTemperament(id)}
              />
              <span>
                <strong>{CREATURE_TEMPERAMENT_LABELS[id]}</strong>
                <span className="animal-buy-hint">{CREATURE_TEMPERAMENT_HINTS[id]}</span>
              </span>
            </label>
          ))}
        </fieldset>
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
            disabled={busy || !validName || !temperament}
            title={
              !validName
                ? 'Najpierw imię psa.'
                : !temperament
                  ? 'Wybierz charakter.'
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
