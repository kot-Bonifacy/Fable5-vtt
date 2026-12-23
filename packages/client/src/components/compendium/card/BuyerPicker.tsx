import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import { formatEd } from '../../exchange/items.js';
import type { EntryDeal } from './entry-deal.js';

/** Dla kogo kupuje się wpis i ile ta postać ma gotówki. */
export function BuyerPicker({
  deal,
  label,
  locked = false,
  title,
}: {
  deal: EntryDeal;
  label?: string;
  locked?: boolean;
  title?: string;
}) {
  const setTarget = useCompendiumStore((s) => s.setBuyTarget);
  return (
    <>
      <select
        value={deal.target}
        aria-label={label}
        disabled={locked}
        title={title}
        onChange={(event) => setTarget(event.target.value)}
      >
        {deal.targets.map((character) => (
          <option key={character.id} value={character.id}>
            {character.name}
          </option>
        ))}
      </select>
      {deal.eddies !== null ? (
        <span className="compendium-wallet" title={`Gotówka na karcie: ${deal.targetName}`}>
          Portfel: <strong>{formatEd(deal.eddies)}</strong>
        </span>
      ) : null}
    </>
  );
}
