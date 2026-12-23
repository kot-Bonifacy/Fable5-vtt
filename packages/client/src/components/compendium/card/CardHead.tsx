import { useState } from 'react';
import type { CompendiumEntry } from '@vtt/shared';
import { deleteCompendiumEntry } from '../../../socket.js';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import { useHelpStore } from '../../../stores/helpStore.js';

/** „← Lista”, Poradnik chromu i — przy własnym wpisie MG — „Edytuj” z „Usuń”. */
export function CardHead({
  entry,
  isGm,
  onBack,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  onBack: () => void;
}) {
  return (
    <div className="compendium-card-head">
      <button type="button" className="small-button" onClick={onBack}>
        ← Lista
      </button>
      <span className="compendium-card-actions">
        {entry.category === 'cyberware' ? (
          <button
            type="button"
            className="small-button"
            title="Otwórz Poradnik: Cyborgizacja"
            onClick={() => useHelpStore.getState().openTab('chrome')}
          >
            ? Poradnik
          </button>
        ) : null}
        <OwnEntryActions entryId={entry.id} shown={isGm && entry.custom === true} />
      </span>
    </div>
  );
}

function OwnEntryActions({ entryId, shown }: { entryId: string; shown: boolean }) {
  const edit = useCompendiumStore((s) => s.edit);
  const [confirming, setConfirming] = useState(false);
  if (!shown) return null;
  return (
    <>
      <button type="button" className="small-button" onClick={() => edit(entryId)}>
        Edytuj
      </button>
      {confirming ? (
        <>
          <span className="knowledge-flag">Usunąć?</span>
          <button
            type="button"
            className="small-button small-button--danger"
            onClick={() => void deleteCompendiumEntry(entryId)}
          >
            Tak, usuń
          </button>
          <button type="button" className="small-button" onClick={() => setConfirming(false)}>
            Anuluj
          </button>
        </>
      ) : (
        <button
          type="button"
          className="small-button small-button--danger"
          onClick={() => setConfirming(true)}
        >
          Usuń
        </button>
      )}
    </>
  );
}
