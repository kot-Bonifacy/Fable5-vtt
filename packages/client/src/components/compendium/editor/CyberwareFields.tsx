import {
  CPRED_CYBERWARE_ICONS,
  CPRED_CYBERWARE_ICON_LABELS,
  CYBERWARE_FOUNDATION_TYPES,
  CYBERWARE_INSTALLS,
  CYBERWARE_LIMB_LABELS,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_SLOTS_MAX,
  CYBERWARE_TYPES,
  CYBERWARE_TYPE_LABELS,
} from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function CyberwareFields({ form, patch }: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          Rodzina
          <select
            value={form.cyberwareType}
            onChange={(event) => patch({ cyberwareType: event.target.value })}
          >
            <option value="">— nieokreślona —</option>
            {CYBERWARE_TYPES.map((type) => (
              <option key={type} value={type}>
                {CYBERWARE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>
        <label className="bot-field bot-field--inline">
          Montaż
          <select
            value={form.cyberwareInstall}
            onChange={(event) => patch({ cyberwareInstall: event.target.value })}
          >
            <option value="">— nieokreślony —</option>
            {CYBERWARE_INSTALLS.map((install) => (
              <option key={install} value={install}>
                {CYBERWARE_INSTALL_LABELS[install]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* „7 (2k6)" z tabeli: stała przy tworzeniu Postaci, kości w grze. */}
      <div className="bot-row-inline">
        <label className="bot-field bot-field--inline">
          UC stałe
          <input
            type="number"
            min={0}
            value={form.humanityLossFixed}
            placeholder="7"
            onChange={(event) => patch({ humanityLossFixed: event.target.value })}
          />
        </label>
        <label className="bot-field bot-field--inline">
          UC kośćmi
          <input
            value={form.humanityLoss}
            placeholder="2k6"
            onChange={(event) => patch({ humanityLoss: event.target.value })}
          />
        </label>
        <label className="bot-checkbox">
          <input
            type="checkbox"
            checked={form.humanityLossHalved}
            onChange={(event) => patch({ humanityLossHalved: event.target.checked })}
          />
          Połowa, w górę
        </label>
      </div>
      <div className="bot-row-inline">
        <label className="bot-checkbox">
          <input
            type="checkbox"
            checked={form.foundation}
            onChange={(event) => patch({ foundation: event.target.checked })}
          />
          Wszczep podstawowy
        </label>
        <label className="bot-field bot-field--inline">
          {form.foundation ? 'Daje gniazd' : 'Zajmuje gniazd'}
          <input
            type="number"
            min={0}
            max={CYBERWARE_SLOTS_MAX}
            value={form.foundation ? form.slots : form.slotCost}
            onChange={(event) =>
              patch(
                form.foundation ? { slots: event.target.value } : { slotCost: event.target.value },
              )
            }
          />
        </label>
        <label className="bot-field bot-field--inline">
          Wymaga
          <input
            value={form.cyberwareRequires}
            placeholder="cyberoka"
            onChange={(event) => patch({ cyberwareRequires: event.target.value })}
          />
        </label>
      </div>
      {/* Etap 76a: gdzie na sylwetce wszczep stoi i czego potrzebuje. */}
      <div className="bot-row-inline">
        {form.cyberwareType === 'cyberlimb' && !form.slotFamily ? (
          <label className="bot-field bot-field--inline">
            Kończyna
            <select
              value={form.cyberwareLimb}
              title="Do ręki czy do nogi — karta nie wstawi wszczepu do ręki w nogę"
              onChange={(event) => patch({ cyberwareLimb: event.target.value })}
            >
              <option value="">{CYBERWARE_LIMB_LABELS.any}</option>
              <option value="arm">{CYBERWARE_LIMB_LABELS.arm}</option>
              <option value="leg">{CYBERWARE_LIMB_LABELS.leg}</option>
            </select>
          </label>
        ) : null}
        {form.foundation ? null : (
          <label
            className="bot-field bot-field--inline"
            title="Gdy wszczep zajmuje gniazda innej rodziny niż własna — np. uchwyt w dłoni, który siedzi w Sprzęgu neuralnym"
          >
            Siedzi w gniazdach
            <select
              value={form.slotFamily}
              onChange={(event) => patch({ slotFamily: event.target.value })}
            >
              <option value="">— własnej rodziny —</option>
              {CYBERWARE_FOUNDATION_TYPES.filter((type) => type !== form.cyberwareType).map(
                (type) => (
                  <option key={type} value={type}>
                    {CYBERWARE_TYPE_LABELS[type]}
                  </option>
                ),
              )}
            </select>
          </label>
        )}
        {form.cyberwareType === 'neuralware' && !form.foundation ? (
          <>
            <label
              className="bot-checkbox"
              title="Czip siedzi w Gnieździe czipów — jedno Gniazdo mieści jeden czip, gniazd Sprzęgu nie zajmuje"
            >
              <input
                type="checkbox"
                checked={form.chip}
                onChange={(event) => patch({ chip: event.target.checked })}
              />
              Czip
            </label>
            <label
              className="bot-field bot-field--inline"
              title="Ile czipów mieści ta sztuka — Gniazdo czipów: 1"
            >
              Miejsc na czipy
              <input
                type="number"
                min={0}
                max={CYBERWARE_SLOTS_MAX}
                value={form.chipSockets}
                onChange={(event) => patch({ chipSockets: event.target.value })}
              />
            </label>
          </>
        ) : null}
        {form.cyberwareType === 'cyberoptics' || form.cyberwareType === 'cyberlimb' ? (
          <label
            className="bot-checkbox"
            title="Po sztuce w każdym oku albo w każdej nodze — bez drugiej karta pokaże znaczek „bez pary”"
          >
            <input
              type="checkbox"
              checked={form.paired}
              onChange={(event) => patch({ paired: event.target.checked })}
            />
            W parze
          </label>
        ) : null}
        <label className="bot-field bot-field--inline">
          Ikona
          <select
            value={form.cyberwareIcon}
            title="Ikona na sylwetce i na liście — bez wyboru wynika z rodziny i rodzaju wszczepu"
            onChange={(event) => patch({ cyberwareIcon: event.target.value })}
          >
            <option value="">— z rodziny —</option>
            {CPRED_CYBERWARE_ICONS.map((id) => (
              <option key={id} value={id}>
                {CPRED_CYBERWARE_ICON_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}
