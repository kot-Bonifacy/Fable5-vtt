import type { FormEvent } from 'react';
import { useState } from 'react';
import type { CompendiumCategory } from '@vtt/shared';
import {
  COMPENDIUM_CATEGORIES,
  COMPENDIUM_DESCRIPTION_MAX_LENGTH,
  COMPENDIUM_CATEGORY_LABELS,
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
  validateCompendiumEntry,
} from '@vtt/shared';
import { saveCompendiumEntry } from '../socket.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { AmmoFields } from './compendium/editor/AmmoFields.js';
import { ArmorFields } from './compendium/editor/ArmorFields.js';
import { CriticalInjuryFields } from './compendium/editor/CriticalInjuryFields.js';
import { CyberwareFields } from './compendium/editor/CyberwareFields.js';
import { GearFields } from './compendium/editor/GearFields.js';
import { NetDefenseFields } from './compendium/editor/NetDefenseFields.js';
import { ProgramFields } from './compendium/editor/ProgramFields.js';
import { VehicleFields } from './compendium/editor/VehicleFields.js';
import { VehicleUpgradeFields } from './compendium/editor/VehicleUpgradeFields.js';
import { WeaponFields } from './compendium/editor/WeaponFields.js';
import { fromForm, toForm } from './compendium/editor/form.js';

/**
 * GM editor for the campaign's own compendium entries (stage 13).
 *
 * It exists because the free source material is incomplete: whole weapon
 * classes are missing from it, so the GM must be able to type in what the
 * table needs. The same validation runs here and on the server, so the Polish
 * messages match what the server would reject.
 */
export function CompendiumEditor() {
  const editing = useCompendiumStore((s) => s.editing);
  const entries = useCompendiumStore((s) => s.entries);
  const close = () => useCompendiumStore.getState().edit(null);

  const existing = editing && editing !== 'new' ? entries[editing] : undefined;
  const [form, setForm] = useState(() => toForm(existing));
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  function patch(next: Partial<typeof form>) {
    setForm((current) => ({ ...current, ...next }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const candidate = fromForm(form, existing?.id);
    const result = validateCompendiumEntry(candidate);
    if (!result.ok) {
      setIssues(result.issues.map((issue) => issue.message));
      return;
    }
    setIssues([]);
    setSaving(true);
    const ack = await saveCompendiumEntry(candidate);
    setSaving(false);
    if (!ack.ok) {
      setIssues([ackErrorText(ack.error)]);
      return;
    }
    close();
  }

  return (
    <div className="dialog-backdrop" onClick={close}>
      <div className="dialog compendium-editor" onClick={(event) => event.stopPropagation()}>
        <h3>{existing ? `Edycja: ${existing.name}` : 'Nowy wpis kompendium'}</h3>
        <form onSubmit={submit}>
          <label className="bot-field">
            Kategoria
            <select
              value={form.category}
              disabled={Boolean(existing)}
              onChange={(event) => patch({ category: event.target.value as CompendiumCategory })}
            >
              {/* Etap 83b: zwierzę to wpis domowy z kodu, nie z edytora MG (gatunek). */}
              {COMPENDIUM_CATEGORIES.filter((id) => id !== 'animal').map((id) => (
                <option key={id} value={id}>
                  {COMPENDIUM_CATEGORY_LABELS[id]}
                </option>
              ))}
            </select>
          </label>

          <label className="bot-field">
            Nazwa
            <input
              value={form.name}
              maxLength={80}
              onChange={(event) => patch({ name: event.target.value })}
            />
          </label>

          <label className="bot-field">
            {form.category === 'criticalInjury' ? 'Efekt rany' : 'Opis'}
            <textarea
              value={form.description}
              rows={2}
              maxLength={COMPENDIUM_DESCRIPTION_MAX_LENGTH}
              onChange={(event) => patch({ description: event.target.value })}
            />
          </label>

          <div className="bot-row-inline" hidden={form.category === 'criticalInjury'}>
            <label className="bot-field bot-field--inline">
              Cena (ed)
              <input
                type="number"
                min={0}
                value={form.cost}
                onChange={(event) => patch({ cost: event.target.value })}
              />
            </label>
            <label className="bot-field bot-field--inline">
              Próg cenowy
              <select
                value={form.costCategory}
                onChange={(event) => patch({ costCategory: event.target.value })}
              >
                <option value="">—</option>
                {COST_CATEGORIES.map((id) => (
                  <option key={id} value={id}>
                    {COST_CATEGORY_LABELS[id]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {form.category === 'weapon' ? <WeaponFields form={form} patch={patch} /> : null}

          {form.category === 'ammo' ? <AmmoFields form={form} patch={patch} /> : null}

          {form.category === 'armor' ? <ArmorFields form={form} patch={patch} /> : null}

          {form.category === 'cyberware' ? <CyberwareFields form={form} patch={patch} /> : null}

          {form.category === 'gear' ? <GearFields form={form} patch={patch} /> : null}

          {form.category === 'program' ? <ProgramFields form={form} patch={patch} /> : null}

          {form.category === 'netDefense' ? <NetDefenseFields form={form} patch={patch} /> : null}

          {form.category === 'vehicle' ? <VehicleFields form={form} patch={patch} /> : null}

          {form.category === 'vehicleUpgrade' ? (
            <VehicleUpgradeFields form={form} patch={patch} />
          ) : null}

          {form.category === 'criticalInjury' ? (
            <CriticalInjuryFields form={form} patch={patch} />
          ) : null}

          {issues.length > 0 ? (
            <ul className="auth-error">
              {issues.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : null}

          <div className="form-row">
            <button type="submit" className="small-button" disabled={saving}>
              {saving ? 'Zapisywanie…' : 'Zapisz'}
            </button>
            <button type="button" className="small-button" onClick={close}>
              Anuluj
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ackErrorText(code: string): string {
  if (code.startsWith('INVALID_ENTRY:')) return code.slice('INVALID_ENTRY:'.length);
  switch (code) {
    case 'ID_TAKEN':
      return 'Wpis o tej nazwie już jest w kompendium — zmień nazwę.';
    case 'ENTRY_NOT_FOUND':
      return 'Nie znaleziono wpisu — odśwież stronę.';
    case 'NO_CAMPAIGN':
      return 'Brak aktywnej kampanii.';
    case 'FORBIDDEN':
      return 'Tylko MG może zmieniać kompendium.';
    default:
      return `Błąd zapisu: ${code}`;
  }
}
