import type { CyberwareEntry } from '@vtt/shared';
import {
  CPRED_CYBERWARE_ICONS,
  CPRED_CYBERWARE_ICON_LABELS,
  CYBERWARE_FOUNDATION_TYPES,
  CYBERWARE_INSTALLS,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_LIMB_LABELS,
  CYBERWARE_SLOTS_MAX,
  CYBERWARE_TYPES,
  CYBERWARE_TYPE_LABELS,
} from '@vtt/shared';
import {
  CheckField,
  NumberField,
  SelectField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { numberField, numberOrUndefined } from './values.js';

export interface CyberwareForm {
  humanityLoss: string;
  humanityLossFixed: string;
  humanityLossHalved: boolean;
  cyberwareType: string;
  cyberwareInstall: string;
  slots: string;
  slotCost: string;
  cyberwareRequires: string;
  foundation: boolean;
  /** Etap 76a: ręka / noga, czipy, rodzina gniazd, para i ikona. */
  cyberwareLimb: string;
  chip: boolean;
  chipSockets: string;
  slotFamily: string;
  paired: boolean;
  cyberwareIcon: string;
}

export function readCyberware(entry: CyberwareEntry | undefined): CyberwareForm {
  return {
    humanityLoss: entry?.humanityLoss ?? '',
    humanityLossFixed: numberField(entry?.humanityLossFixed),
    humanityLossHalved: Boolean(entry?.humanityLossHalved),
    cyberwareType: entry?.type ?? '',
    cyberwareInstall: entry?.install ?? '',
    slots: numberField(entry?.slots),
    slotCost: numberField(entry?.slotCost),
    cyberwareRequires: entry?.requires ?? '',
    foundation: Boolean(entry?.foundation),
    cyberwareLimb: entry?.limb ?? '',
    chip: Boolean(entry?.chip),
    chipSockets: numberField(entry?.chipSockets),
    slotFamily: entry?.slotFamily ?? '',
    paired: Boolean(entry?.paired),
    cyberwareIcon: entry?.icon ?? '',
  };
}

export function writeCyberware(form: CyberwareForm): Record<string, unknown> {
  return {
    humanityLoss: form.humanityLoss || undefined,
    humanityLossFixed: numberOrUndefined(form.humanityLossFixed),
    humanityLossHalved: form.humanityLossHalved,
    type: form.cyberwareType || undefined,
    install: form.cyberwareInstall || undefined,
    slots: numberOrUndefined(form.slots),
    slotCost: numberOrUndefined(form.slotCost),
    requires: form.cyberwareRequires || undefined,
    foundation: form.foundation,
    limb: form.cyberwareLimb || undefined,
    chip: form.chip,
    chipSockets: numberOrUndefined(form.chipSockets),
    slotFamily: form.slotFamily || undefined,
    paired: form.paired,
    icon: form.cyberwareIcon || undefined,
  };
}

export function CyberwareFields(edit: EditorFieldsProps) {
  const { form } = edit;
  return (
    <>
      <div className="bot-row-inline">
        <SelectField
          {...edit}
          name="cyberwareType"
          label="Rodzina"
          empty="— nieokreślona —"
          options={choices(CYBERWARE_TYPES, CYBERWARE_TYPE_LABELS)}
        />
        <SelectField
          {...edit}
          name="cyberwareInstall"
          label="Montaż"
          empty="— nieokreślony —"
          options={choices(CYBERWARE_INSTALLS, CYBERWARE_INSTALL_LABELS)}
        />
      </div>
      {/* „7 (2k6)" z tabeli: stała przy tworzeniu Postaci, kości w grze. */}
      <div className="bot-row-inline">
        <NumberField {...edit} name="humanityLossFixed" label="UC stałe" min={0} placeholder="7" />
        <TextField {...edit} name="humanityLoss" label="UC kośćmi" placeholder="2k6" />
        <CheckField {...edit} name="humanityLossHalved">
          Połowa, w górę
        </CheckField>
      </div>
      <div className="bot-row-inline">
        <CheckField {...edit} name="foundation">
          Wszczep podstawowy
        </CheckField>
        <NumberField
          {...edit}
          name={form.foundation ? 'slots' : 'slotCost'}
          label={form.foundation ? 'Daje gniazd' : 'Zajmuje gniazd'}
          min={0}
          max={CYBERWARE_SLOTS_MAX}
        />
        <TextField {...edit} name="cyberwareRequires" label="Wymaga" placeholder="cyberoka" />
      </div>
      <BodyPlaceFields {...edit} />
    </>
  );
}

/** Etap 76a: gdzie na sylwetce wszczep stoi i czego potrzebuje. */
function BodyPlaceFields(edit: EditorFieldsProps) {
  const { form } = edit;
  const { cyberwareType: family, foundation } = form;
  return (
    <div className="bot-row-inline">
      {family === 'cyberlimb' && !form.slotFamily ? (
        <SelectField
          {...edit}
          name="cyberwareLimb"
          label="Kończyna"
          title="Do ręki czy do nogi — karta nie wstawi wszczepu do ręki w nogę"
          empty={CYBERWARE_LIMB_LABELS.any}
          options={choices(['arm', 'leg'], CYBERWARE_LIMB_LABELS)}
        />
      ) : null}
      {foundation ? null : (
        <SelectField
          {...edit}
          name="slotFamily"
          label="Siedzi w gniazdach"
          labelTitle="Gdy wszczep zajmuje gniazda innej rodziny niż własna — np. uchwyt w dłoni, który siedzi w Sprzęgu neuralnym"
          empty="— własnej rodziny —"
          options={choices(
            CYBERWARE_FOUNDATION_TYPES.filter((type) => type !== family),
            CYBERWARE_TYPE_LABELS,
          )}
        />
      )}
      {family === 'neuralware' && !foundation ? (
        <>
          <CheckField
            {...edit}
            name="chip"
            title="Czip siedzi w Gnieździe czipów — jedno Gniazdo mieści jeden czip, gniazd Sprzęgu nie zajmuje"
          >
            Czip
          </CheckField>
          <NumberField
            {...edit}
            name="chipSockets"
            label="Miejsc na czipy"
            labelTitle="Ile czipów mieści ta sztuka — Gniazdo czipów: 1"
            min={0}
            max={CYBERWARE_SLOTS_MAX}
          />
        </>
      ) : null}
      {family === 'cyberoptics' || family === 'cyberlimb' ? (
        <CheckField
          {...edit}
          name="paired"
          title="Po sztuce w każdym oku albo w każdej nodze — bez drugiej karta pokaże znaczek „bez pary”"
        >
          W parze
        </CheckField>
      ) : null}
      <SelectField
        {...edit}
        name="cyberwareIcon"
        label="Ikona"
        title="Ikona na sylwetce i na liście — bez wyboru wynika z rodziny i rodzaju wszczepu"
        empty="— z rodziny —"
        options={choices(CPRED_CYBERWARE_ICONS, CPRED_CYBERWARE_ICON_LABELS)}
      />
    </div>
  );
}
