import type { EditorFieldsProps } from './form.js';

export function GearFields({ form, patch }: EditorFieldsProps) {
  return (
    <div className="bot-row-inline">
      <label className="bot-field bot-field--inline">
        Gniazda deku
        <input
          type="number"
          min={1}
          max={16}
          value={form.deckSlots}
          title="Ile gniazd daje ten przedmiot — wypełnia się tylko przy cyberdekach"
          onChange={(event) => patch({ deckSlots: event.target.value })}
        />
      </label>
      <label className="bot-field bot-field--inline">
        Zajmuje gniazd
        <input
          type="number"
          min={1}
          max={16}
          value={form.deckSlotCost}
          title="Ile gniazd zajmuje w deku — Ulepszenia Sprzętowe"
          onChange={(event) => patch({ deckSlotCost: event.target.value })}
        />
      </label>
      <label
        className="bot-checkbox"
        title="W sklepie kreatora leży na półce „Elektronika”, nie „Sprzęt”. Cyberdek trafia tam sam."
      >
        <input
          type="checkbox"
          checked={form.electronics}
          onChange={(event) => patch({ electronics: event.target.checked })}
        />
        Elektronika
      </label>
    </div>
  );
}
