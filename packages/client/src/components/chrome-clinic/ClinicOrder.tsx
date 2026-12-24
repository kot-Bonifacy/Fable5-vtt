import {
  cpredChromeSlotLabel,
  type ChromeOfferResult,
  type CpredChromeItem,
  type CpredChromeService,
  type CyberwareBodySlot,
} from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { BuiltInPicker } from '../BuiltInPicker.js';
import { ChipSkillPicker } from '../ChipSkillPicker.js';
import { formatEd } from '../exchange/items.js';
import type { ClinicDesk } from './clinic-desk.js';
import type { FoundationShortcut } from './clinic-list.js';
import { ClinicAbout } from './ClinicAbout.js';

/** Na co klika przycisk zamówienia — słowo zależy od usługi. */
const ORDER_VERBS: Record<CpredChromeService, string> = {
  shelf: 'Kup i wszczep',
  backpack: 'Wszczep',
  clean: 'Oczyść',
  remove: 'Wyjmij',
  therapy: 'Terapia',
  harvest: 'Wyjmij z ciała',
};

/** Dół okna: zaznaczona pozycja, wybory przed zapłatą i przycisk zamówienia. */
export function ClinicOrder({ desk, offer }: { desk: ClinicDesk; offer: ChromeOfferResult }) {
  const { selected, pending } = desk;
  return (
    <div className="chrome-clinic-order">
      {selected ? (
        <SelectedItem desk={desk} selected={selected} />
      ) : (
        <p className="chrome-clinic-about chrome-clinic-about--none">Wybierz pozycję z listy.</p>
      )}
      {pending && <p className="chrome-clinic-pending">{pending}</p>}
      <div className="clinic-footer chrome-clinic-footer">
        <span className="clinic-cash">
          Gotówka: {formatEd(offer.eddies)} · Człowieczeństwo: {offer.humanityCurrent} /{' '}
          {offer.humanityMax} (EMP {offer.emp})
        </span>
        <OrderButtons desk={desk} offer={offer} />
      </div>
    </div>
  );
}

function SelectedItem({ desk, selected }: { desk: ClinicDesk; selected: CpredChromeItem }) {
  const { entry, busy, refine } = desk;
  const slots = selected.slots ?? [];
  const destroysOnFail =
    selected.dv !== null && selected.service !== 'remove' && selected.service !== 'therapy';
  return (
    <>
      <ClinicAbout
        selected={selected}
        entry={entry}
        expanded={desk.expanded}
        onToggle={() => refine({ expanded: !desk.expanded })}
      />
      <div className="chrome-clinic-row">
        {slots.length > 1 ? (
          <label>
            Miejsce
            <select
              value={desk.bodySlot ?? ''}
              disabled={busy}
              onChange={(event) => refine({ slot: event.target.value as CyberwareBodySlot })}
            >
              {slots.map((choice) => (
                <option key={choice.slot} value={choice.slot} disabled={choice.refusal !== null}>
                  {cpredChromeSlotLabel(choice)}
                  {choice.refusal ? ' — nie wejdzie' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : slots.length === 1 ? (
          <span>Miejsce: {cpredChromeSlotLabel(slots[0]!)}</span>
        ) : null}
        <span className="chrome-clinic-test-wrap">
          <span className="chrome-clinic-test">
            {selected.dv !== null ? `Test Medyka PT ${selected.dv}` : 'bez Testu'}
          </span>
          {destroysOnFail && (
            <span className="chrome-clinic-risk"> (porażka niszczy wszczep, bez zwrotu)</span>
          )}
        </span>
      </div>
      {selected.chipSkill && (
        <div className="chrome-clinic-row">
          <ChipSkillPicker
            choice={selected.chipSkill}
            value={desk.chipSkill}
            disabled={busy}
            onChange={(chipSkill) => refine({ chipSkill })}
          />
        </div>
      )}
      {selected.builtIn && selected.builtIn.options.length > 0 && (
        <div className="chrome-clinic-row">
          <BuiltInPicker
            builtIn={selected.builtIn}
            value={desk.builtIn}
            disabled={busy}
            onChange={(builtIn) => refine({ builtIn })}
          />
        </div>
      )}
      {selected.pairedWarning && (
        <p className="chrome-clinic-paired" role="status">
          ⚠{' '}
          {entry?.type === 'cyberoptics'
            ? 'Działa dopiero w parze — potrzebujesz drugiego Cyberoka.'
            : entry?.limb === 'leg'
              ? 'Działa dopiero w parze — potrzebujesz drugiej Cybernogi.'
              : 'Działa dopiero w parze (drugie Cyberoko / druga Cybernoga).'}
        </p>
      )}
      {desk.bill?.problem && <p className="chrome-clinic-problem">{desk.bill.problem}</p>}
      {desk.shortcuts.length > 0 && (
        <div className="chrome-clinic-shortcuts">
          {desk.shortcuts.map((shortcut) => (
            <ShortcutButton
              key={shortcut.kind === 'compendium' ? shortcut.entry.id : shortcut.item.id}
              shortcut={shortcut}
              onJump={desk.jumpTo}
            />
          ))}
        </div>
      )}
    </>
  );
}

/** Skok do brakującej podstawy: w plecaku, na półce albo w Kompendium. */
function ShortcutButton({
  shortcut,
  onJump,
}: {
  shortcut: FoundationShortcut;
  onJump: (item: CpredChromeItem) => void;
}) {
  if (shortcut.kind === 'compendium') {
    const { entry } = shortcut;
    return (
      <button
        type="button"
        className="compendium-fit-link"
        onClick={() => useCompendiumStore.getState().reveal(entry.id)}
      >
        W Kompendium: {entry.name} →
      </button>
    );
  }
  const { item, kind } = shortcut;
  return (
    <button type="button" className="compendium-fit-link" onClick={() => onJump(item)}>
      {kind === 'backpack' ? 'Przejdź do „Z plecaka”' : 'Wybierz na półce'}: {item.label} →
    </button>
  );
}

/** Co stoi w dymku przycisku zamówienia: czemu nie można albo jak się płaci. */
function orderTitle(
  offer: ChromeOfferResult,
  selected: CpredChromeItem | null,
  missing: { cash: boolean; chipSkill: boolean; builtIn: boolean },
): string {
  if (missing.cash) return 'Za mało eurodolców — Medyk nie operuje na kredyt';
  if (missing.chipSkill) return 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą';
  if (missing.builtIn) {
    return 'Najpierw wybierz, co Medyk wbuduje w rękę — wybór jest przed zapłatą';
  }
  if (offer.approval) return 'Zamówienie pójdzie kartą czatu — Medyk zatwierdza „Operuję”';
  if (selected?.service === 'harvest' || selected?.service === 'clean') {
    return 'Test rzuca Medyk; porażka niszczy wszczep i nie zwraca pieniędzy';
  }
  if (!selected || selected.dv === null) return 'Płatne z góry';
  return `${selected.fittingPaid ? 'Montaż już opłacony' : 'Płatne z góry'}; Test rzuca Medyk, porażka niszczy wszczep i nie zwraca pieniędzy`;
}

function OrderButtons({ desk, offer }: { desk: ClinicDesk; offer: ChromeOfferResult }) {
  const { selected, bill, busy, order } = desk;
  const toGear = bill?.toGear;
  const missing = {
    cash: bill?.short ?? false,
    chipSkill: Boolean(selected?.chipSkill) && desk.chipSkill === '',
    builtIn: Boolean(selected?.builtIn) && desk.builtIn === '',
  };
  return (
    <div className="chrome-clinic-actions">
      {toGear && (
        <button
          type="button"
          className="small-button"
          disabled={busy || toGear.short}
          title={
            toGear.short
              ? 'Za mało eurodolców — Medyk nie sprzedaje na kredyt'
              : 'Kup czip prosto do Wyposażenia (bez montażu i bez utraty Człowieczeństwa) — włożysz go później w wolne Gniazdo czipów'
          }
          onClick={() => void order(true)}
        >
          Kup do plecaka — {formatEd(toGear.price)}
        </button>
      )}
      <button
        type="button"
        className="small-button"
        disabled={busy || !bill?.bill || missing.cash || missing.chipSkill || missing.builtIn}
        title={orderTitle(offer, selected, missing)}
        onClick={() => void order(false)}
      >
        {offer.approval ? 'Poproś Medyka' : selected ? ORDER_VERBS[selected.service] : 'Zamów'}
        {selected ? ` — ${selected.fittingPaid ? 'bez dopłaty' : formatEd(bill?.price ?? 0)}` : ''}
      </button>
    </div>
  );
}
