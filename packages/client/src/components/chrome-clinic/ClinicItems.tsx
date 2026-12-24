import { Fragment } from 'react';
import {
  CYBERWARE_TYPE_LABELS,
  cpredCyberwareIcon,
  type CpredChromeItem,
  type CpredChromeService,
} from '@vtt/shared';
import { chromeClinicSpotLabel } from '../../chrome-clinic-ui.js';
import { chromeErrorText } from '../../socket.js';
import { firstSentence } from '../CyberwareBody.js';
import { formatEd } from '../exchange/items.js';
import { HudIcon } from '../HudIcon.js';
import type { ClinicDesk } from './clinic-desk.js';
import { cyberwareEntry } from './clinic-item.js';

const EMPTY_TABS: Record<CpredChromeService, string> = {
  shelf: 'Ten Medyk nie ma chromu na półce.',
  backpack: 'W Wyposażeniu nie ma wszczepów — kupisz je w Kompendium.',
  clean: 'W Wyposażeniu nie ma brudnego chromu — taki daje wycięcie z ciała w terenie.',
  remove: 'Nie ma czego wyjmować.',
  therapy: 'Terapii tu nie ma.',
  harvest:
    'Przy Medyku nie leży ciało z chromem — NPC musi leżeć albo nie żyć na wyciągnięcie ręki Medyka.',
};

function emptyText({ byTab, activeTab, spot, filters }: ClinicDesk): string {
  if (byTab[activeTab].length === 0) {
    return spot && (activeTab === 'shelf' || activeTab === 'backpack')
      ? `Nic tu nie pasuje do miejsca „${chromeClinicSpotLabel(spot)}”.`
      : EMPTY_TABS[activeTab];
  }
  return filters.hideBlocked && !filters.query.trim() && !filters.family
    ? 'Wszystkie pozycje na półce są zablokowane dla tej postaci — odznacz „Ukryj zablokowane”, żeby zobaczyć powody.'
    : 'Nic nie pasuje do szukania.';
}

/** Lista zakładki: rodzinami na półce, ciałami przy pozyskaniu. */
export function ClinicItems({ desk }: { desk: ClinicDesk }) {
  const { activeTab, entries, filters, visible } = desk;
  if (visible.length === 0) return <p className="inventory-empty">{emptyText(desk)}</p>;

  /** Nagłówek stoi nad pierwszą pozycją rodziny albo ciała. */
  const headerOver = (item: CpredChromeItem, previous: CpredChromeItem | undefined) => {
    if (activeTab === 'shelf' && filters.sortBy === 'default') {
      const type = cyberwareEntry(entries, item.entryId)?.type;
      const before = cyberwareEntry(entries, previous?.entryId)?.type;
      return type && (!previous || before !== type) ? CYBERWARE_TYPE_LABELS[type] : null;
    }
    if (activeTab === 'harvest' && (!previous || previous.bodyTokenId !== item.bodyTokenId)) {
      return item.bodyName ?? '';
    }
    return null;
  };

  return (
    <ul className="chrome-clinic-items" role="listbox" aria-label="Pozycje">
      {visible.map((item, index) => {
        const header = headerOver(item, visible[index - 1]);
        return (
          <Fragment key={item.id}>
            {header !== null && (
              <li className="chrome-clinic-group" role="presentation">
                {header}
              </li>
            )}
            <li>
              <ClinicItem desk={desk} item={item} on={item.id === desk.selected?.id} />
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}

function ClinicItem({ desk, item, on }: { desk: ClinicDesk; item: CpredChromeItem; on: boolean }) {
  const entry = cyberwareEntry(desk.entries, item.entryId);
  const why = item.blocked ? chromeErrorText(item.blocked) : null;
  const discounted = item.listedPrice !== undefined && item.listedPrice !== item.price;
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      className={`chrome-clinic-item${on ? ' chrome-clinic-item--on' : ''}${item.blocked ? ' chrome-clinic-item--blocked' : ''}`}
      title={why ?? firstSentence(entry?.description) ?? item.label}
      onClick={() => desk.pick(item)}
    >
      {item.service !== 'therapy' && (
        <HudIcon name={cpredCyberwareIcon(entry ?? {})} className="chrome-clinic-icon" />
      )}
      <span className="chrome-clinic-name">
        {item.label}
        {item.qty !== undefined && item.qty > 1 ? ` ×${item.qty}` : ''}
        {desk.twinLabels.has(item.label) && entry?.type && (
          <span className="chrome-clinic-family"> · {CYBERWARE_TYPE_LABELS[entry.type]}</span>
        )}
      </span>
      <span className="chrome-clinic-meta">
        {item.place ?? ''}
        {item.dv !== null ? ` PT ${item.dv}` : ''}
        {item.fittingPaid ? ' · montaż opłacony' : ''}
      </span>
      <span className="chrome-clinic-price">
        {discounted && <s className="chrome-clinic-price-listed">{formatEd(item.listedPrice!)}</s>}
        <span className="chrome-clinic-price-current">{formatEd(item.price)}</span>
      </span>
    </button>
  );
}
