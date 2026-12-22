import { useMemo, useState } from 'react';
import {
  type CompendiumEntry,
  type CpredGearRow,
  type CpredWeaponRow,
  type ResolvedWeapon,
  attachmentOptionsFor,
  cpredAttachmentGearRow,
  attachmentProfilesOf,
  attachmentSlotsFree,
  attachmentSlotsUsed,
  describeAttachment,
  fittedAttachmentsFor,
} from '@vtt/shared';
import { setWeaponAttachment } from '../../socket.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';

/**
 * Gniazda na dodatki przy wierszu broni (etap 31, s. 342).
 *
 * „Każda zwykła (nie egzotyczna) broń dystansowa ma trzy gniazda na dodatki" —
 * i to jest cała ta kontrolka: tyle kwadracików, ile gniazd, wypełnione tym, co
 * już wisi na broni. Montaż idzie **zdarzeniem**, nie łatą karty, bo magazynek
 * po dołożeniu bębna liczy się z tabeli w kompendium, a drugiej kopii tego
 * samego dodatku nie wolno przyjąć — obie odpowiedzi należą do serwera.
 *
 * Wiersz bez gniazd (broń biała, egzotyk, wiersz bez wpisu z katalogu) nie
 * dostaje nic: pusty pasek byłby jeszcze jedną rzeczą do wytłumaczenia.
 */
export function WeaponAttachments({
  characterId,
  row,
  resolved,
  gear,
}: {
  characterId: string;
  row: CpredWeaponRow;
  resolved: ResolvedWeapon | null;
  /** Wyposażenie karty — od etapu 48c dodatek montuje się wyłącznie stąd. */
  gear: readonly CpredGearRow[];
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const [picking, setPicking] = useState(false);

  const catalogue = useMemo(
    () =>
      attachmentProfilesOf(
        order.map((id) => entries[id]).filter((entry): entry is CompendiumEntry => !!entry),
      ),
    [entries, order],
  );
  const fitted = useMemo(
    () => fittedAttachmentsFor(row.attachmentIds, catalogue, resolved),
    [row.attachmentIds, catalogue, resolved],
  );
  // Etap 48c (decyzja MG z 10.10): dodatek jest towarem — na liście tylko te,
  // które pasują do broni **i** leżą w Wyposażeniu.
  const options = useMemo(
    () =>
      attachmentOptionsFor(catalogue, resolved, fitted).filter((attachment) =>
        cpredAttachmentGearRow(gear, attachment.id),
      ),
    [catalogue, resolved, fitted, gear],
  );

  const slots = resolved?.attachmentSlots ?? 0;
  if (slots <= 0 && !fitted.some((attachment) => attachment.builtIn)) return null;
  const used = attachmentSlotsUsed(fitted);
  const free = attachmentSlotsFree(resolved, fitted);

  return (
    <div className="weapon-slots">
      <span
        className="weapon-slots-boxes"
        aria-label={`Gniazda na dodatki: ${used} z ${slots} zajęte`}
        title={`Gniazda na dodatki: ${used} z ${slots} zajęte`}
      >
        {Array.from({ length: slots }, (_, index) => (
          <span
            key={index}
            className={`weapon-slot${index < used ? ' weapon-slot--used' : ''}`}
            aria-hidden
          />
        ))}
      </span>
      {fitted.map((attachment) =>
        // Etap 79e2: broń wbudowana w cyberrękę ma dodatki na stałe.
        attachment.builtIn || resolved?.attachmentsFixed ? (
          <span
            key={attachment.id}
            className="weapon-slot-chip weapon-slot-chip--built-in"
            title={
              attachment.builtIn
                ? `${describeAttachment(attachment)} — wbudowany w broń, nie zajmuje gniazda i nie da się go zdjąć`
                : `${describeAttachment(attachment)} — broń siedzi w cyberręce razem z dodatkami, na stałe`
            }
          >
            {attachment.name}
          </span>
        ) : (
          <button
            key={attachment.id}
            type="button"
            className="weapon-slot-chip"
            title={`${describeAttachment(attachment)} — kliknij, żeby zdjąć (wraca do Wyposażenia)`}
            onClick={() => setWeaponAttachment(characterId, row.id, attachment.id, 'unmount')}
          >
            {attachment.name} <span aria-hidden>✕</span>
          </button>
        ),
      )}
      {free > 0 && options.length > 0 && !resolved?.attachmentsFixed && (
        <button
          type="button"
          className="small-button"
          title="Zamontuj dodatek z Wyposażenia — na liście te, które podręcznik dopuszcza do tej broni"
          onClick={() => setPicking(true)}
        >
          + Dodatek
        </button>
      )}
      {picking && (
        <ul className="weapon-slot-picker">
          {options.map((attachment) => (
            <li key={attachment.id}>
              <button
                type="button"
                className="weapon-picker-row"
                onClick={() => {
                  setPicking(false);
                  setWeaponAttachment(characterId, row.id, attachment.id, 'mount');
                }}
              >
                <span className="weapon-picker-name">{attachment.name}</span>
                <span className="weapon-picker-stats">{describeAttachment(attachment)}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="small-button" onClick={() => setPicking(false)}>
              Anuluj
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
