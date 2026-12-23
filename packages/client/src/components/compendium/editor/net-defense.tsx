import type {
  CpredNetDefenseEffects,
  CpredStatId,
  NetDefenseEntry,
  NetDefenseTrigger,
} from '@vtt/shared';
import {
  NET_DEFENSE_KINDS,
  NET_DEFENSE_KIND_LABELS,
  NET_DEFENSE_TRIGGERS,
  NET_DEFENSE_TRIGGER_LABELS,
} from '@vtt/shared';
import type { BaseForm } from './base.js';
import {
  CheckField,
  NumberField,
  SelectField,
  TextField,
  choices,
  type EditorFieldsProps,
} from './controls.js';
import { filled, idList, numberField, numberOrUndefined } from './values.js';

export interface NetDefenseForm {
  defenseKind: string;
  demonInterface: string;
  demonActions: string;
  demonCombat: string;
  defenseDisableDv: string;
  defenseMinutes: string;
  defenseHp: string;
  defenseMove: string;
  defenseSpotDv: string;
  defenseTrigger: string;
  /** Etap 26f — efekt systemu obronnego jako dane. */
  zoneWhen: string;
  zoneCheckSkillId: string;
  zoneCheckSkillLabel: string;
  zoneCheckStatId: string;
  zoneCheckDv: string;
  zoneCheckBiological: boolean;
  zoneAwareOnly: boolean;
  zoneDamage: string;
  zoneDirect: boolean;
  zoneNoAblation: boolean;
  zoneStatuses: string;
  zoneInjuries: string;
  zoneDurationS: string;
  zoneNoBonusDamage: boolean;
  zoneMoveDrain: string;
  zoneRepeats: boolean;
  zoneFires: boolean;
  zoneArea: boolean;
  zoneDrainEndsWithSystem: boolean;
}

export function readNetDefense(entry: NetDefenseEntry | undefined): NetDefenseForm {
  const effects = entry?.effects;
  return {
    defenseKind: entry?.defenseKind ?? 'demon',
    demonInterface: numberField(entry?.interfaceRank),
    demonActions: numberField(entry?.netActions),
    demonCombat: numberField(entry?.combatValue),
    defenseDisableDv: numberField(entry?.disableDv),
    defenseMinutes: numberField(entry?.disableMinutes),
    defenseHp: numberField(entry?.hp),
    defenseMove: numberField(entry?.move),
    defenseSpotDv: numberField(entry?.spotDv),
    defenseTrigger: entry?.trigger ?? '',
    zoneWhen: effects?.when ?? 'enter',
    zoneCheckSkillId: effects?.check?.skillId ?? '',
    zoneCheckSkillLabel: effects?.check?.skillLabel ?? '',
    zoneCheckStatId: effects?.check?.statId ?? '',
    zoneCheckDv: numberField(effects?.check?.dv),
    zoneCheckBiological: effects?.check?.biologicalOnly === true,
    zoneAwareOnly: effects?.awareOnly === true,
    zoneDamage: effects?.damage ?? '',
    zoneDirect: effects?.direct === true,
    zoneNoAblation: effects?.noAblation === true,
    zoneStatuses: (effects?.statuses ?? []).join(', '),
    zoneInjuries: (effects?.injuries ?? []).join(', '),
    zoneDurationS: numberField(effects?.durationS),
    zoneNoBonusDamage: effects?.noBonusDamage === true,
    zoneMoveDrain: effects?.moveDrain ?? '',
    zoneRepeats: effects?.repeats === true,
    zoneFires: effects?.fires === true,
    zoneArea: effects?.area === true,
    zoneDrainEndsWithSystem: effects?.drainEndsWithSystem === true,
  };
}

/**
 * Demon i system obronny mają rozłączne kolumny (26d), więc wysyłane są
 * rozłączne pola — inaczej kamera przyjechałaby z „Interfejs 0", co jest
 * liczbą, a nie pustym miejscem w tabeli.
 */
export function writeNetDefense(form: NetDefenseForm & BaseForm): Record<string, unknown> {
  if (form.defenseKind === 'demon') {
    return {
      defenseKind: 'demon',
      rez: numberOrUndefined(form.programRez) ?? 0,
      interfaceRank: numberOrUndefined(form.demonInterface) ?? 0,
      netActions: numberOrUndefined(form.demonActions) ?? 0,
      combatValue: numberOrUndefined(form.demonCombat) ?? 0,
      icon: form.programIcon || undefined,
    };
  }
  return {
    defenseKind: form.defenseKind,
    combatValue: numberOrUndefined(form.demonCombat),
    disableDv: numberOrUndefined(form.defenseDisableDv),
    disableMinutes: numberOrUndefined(form.defenseMinutes),
    hp: numberOrUndefined(form.defenseHp),
    move: numberOrUndefined(form.defenseMove),
    spotDv: numberOrUndefined(form.defenseSpotDv),
    trigger: form.defenseTrigger || undefined,
    effects: writeEffects(form),
    icon: form.programIcon || undefined,
  };
}

/**
 * Mechaniczna połowa kolumny „Opis" systemu obronnego (etap 26f). Pusty
 * formularz daje `undefined`, czyli wiersz, który MG rozstrzyga sam —
 * dokładnie tam, gdzie stały wszystkie osiemnaście wierszy przed tym etapem.
 */
function writeEffects(form: NetDefenseForm): CpredNetDefenseEffects | undefined {
  const dv = numberOrUndefined(form.zoneCheckDv);
  const skillId = form.zoneCheckSkillId.trim();
  const moveDrain = form.zoneMoveDrain.trim();
  return filled<CpredNetDefenseEffects>({
    when: form.zoneWhen !== 'enter' && (form.zoneWhen as NetDefenseTrigger),
    check:
      dv && skillId
        ? {
            skillId,
            dv,
            ...filled({
              skillLabel: form.zoneCheckSkillLabel.trim(),
              statId: form.zoneCheckStatId.trim() as CpredStatId,
              biologicalOnly: form.zoneCheckBiological,
            }),
          }
        : undefined,
    awareOnly: Boolean(dv) && form.zoneAwareOnly,
    damage: form.zoneDamage.trim(),
    direct: form.zoneDirect,
    noAblation: form.zoneNoAblation,
    statuses: form.zoneStatuses.trim() ? idList(form.zoneStatuses) : undefined,
    injuries: form.zoneInjuries.trim() ? idList(form.zoneInjuries) : undefined,
    durationS: numberOrUndefined(form.zoneDurationS),
    noBonusDamage: form.zoneNoBonusDamage,
    moveDrain,
    repeats: form.zoneRepeats,
    fires: form.zoneFires,
    area: form.zoneArea,
    drainEndsWithSystem: moveDrain !== '' && form.zoneDrainEndsWithSystem,
  });
}

export function NetDefenseFields(edit: EditorFieldsProps) {
  return (
    <>
      <SelectField
        {...edit}
        name="defenseKind"
        label="Rodzaj obrony"
        block
        title="Demon ma REZ i Interfejs; trzy tabele systemów obronnych mają PT unieszkodliwienia, PW i Wartość bojową"
        options={choices(NET_DEFENSE_KINDS, NET_DEFENSE_KIND_LABELS)}
      />
      {edit.form.defenseKind === 'demon' ? (
        <DemonFields {...edit} />
      ) : (
        <>
          <DefenseSystemFields {...edit} />
          <DefenseEffectFields {...edit} />
        </>
      )}
      <TextField {...edit} name="programIcon" label="Ikona" block maxLength={200} />
    </>
  );
}

function DemonFields(edit: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <NumberField {...edit} name="programRez" label="REZ" min={0} max={30} />
        <NumberField
          {...edit}
          name="demonInterface"
          label="Interfejs"
          min={0}
          max={30}
          title="Demon broni się Testem Interfejsu — nie ma Obrony"
        />
      </div>
      <div className="bot-row-inline">
        <NumberField {...edit} name="demonActions" label="Akcje Sieciowe" min={0} max={30} />
        <NumberField
          {...edit}
          name="demonCombat"
          label="Wartość bojowa"
          min={0}
          max={30}
          title="Cecha + Umiejętność w jednej liczbie"
        />
      </div>
    </>
  );
}

function DefenseSystemFields(edit: EditorFieldsProps) {
  return (
    <>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="defenseDisableDv"
          label="PT unieszkodliwienia"
          min={0}
          max={99}
          title="„PT 17 Elektronika i zabezpieczenia” — test z Somy"
        />
        <NumberField {...edit} name="defenseMinutes" label="Minut na to" min={0} max={240} />
      </div>
      <div className="bot-row-inline">
        <NumberField {...edit} name="defenseHp" label="PW" min={0} max={990} />
        <NumberField
          {...edit}
          name="demonCombat"
          label="Wartość bojowa"
          min={0}
          max={99}
          title="Stanowisko obronne rzuca nią, gdy nikt go nie kontroluje"
        />
      </div>
      <div className="bot-row-inline">
        <NumberField
          {...edit}
          name="defenseMove"
          label="RUCH"
          min={0}
          max={99}
          title="Tylko aktywne systemy obronne — drony"
        />
        <NumberField
          {...edit}
          name="defenseSpotDv"
          label="PT zauważenia"
          min={0}
          max={99}
          title="„Percepcja PT 17, by zauważyć” — systemy środowiskowe"
        />
      </div>
      <TextField
        {...edit}
        name="defenseTrigger"
        label="Standardowa aktywacja"
        block
        maxLength={300}
        placeholder="Co uruchamia ten system, np. „Cel wchodzi na dywan”"
      />
    </>
  );
}

/**
 * Efekt systemu jako dane (etap 26f). Do tego etapu kolumna „Opis” była
 * wyłącznie prozą, więc pułapka nie miała jak odpalić się sama. Puste pola
 * znaczą „MG rozstrzyga” — dokładnie tam, gdzie stały wszystkie te wiersze
 * wcześniej.
 */
function DefenseEffectFields(edit: EditorFieldsProps) {
  return (
    <>
      <SelectField
        {...edit}
        name="zoneWhen"
        label="Kiedy się odpala"
        block
        title="Wejście na obszar; każdy ruch na obszarze (Ślizgawka); albo własna Tura w Kolejce Inicjatywy (winda z gazem)"
        options={choices(NET_DEFENSE_TRIGGERS, NET_DEFENSE_TRIGGER_LABELS)}
      />
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="zoneCheckSkillId"
          label="Test: umiejętność"
          placeholder="athletics"
          title="Identyfikator umiejętności z rejestru; puste = system nie daje szansy na unik"
        />
        <TextField
          {...edit}
          name="zoneCheckSkillLabel"
          label="Nazwa"
          placeholder="Atletyka"
          title="Używana, gdy kampania nie ma tej umiejętności w rejestrze"
        />
        <TextField
          {...edit}
          name="zoneCheckStatId"
          label="Cecha"
          placeholder="dex"
          title="Cecha, na której odbywa się test, gdy umiejętności brak (dex, will…)"
        />
        <NumberField {...edit} name="zoneCheckDv" label="PT" min={1} max={40} placeholder="—" />
      </div>
      <CheckField {...edit} name="zoneCheckBiological">
        Działa tylko na cele biologiczne
      </CheckField>
      <CheckField {...edit} name="zoneAwareOnly">
        Test przysługuje tylko temu, kto strefę zauważył (siatka laserowa)
      </CheckField>
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="zoneDamage"
          label="Obrażenia"
          placeholder="6k6"
          title="Notacja kości; pancerz je redukuje, chyba że zaznaczysz „bezpośrednie”"
        />
        <TextField
          {...edit}
          name="zoneMoveDrain"
          label="RUCH −"
          placeholder="2k6"
          title="Kara do RUCH-u, dopóki cel nie zejdzie z obszaru (maź, podłoga obalająca)"
        />
        <NumberField
          {...edit}
          name="zoneDurationS"
          label="Czas (s)"
          min={0}
          max={600}
          placeholder="60"
          title="Jak długo trzymają się statusy i rany; puste = do odwołania"
        />
      </div>
      <div className="bot-row-inline">
        <TextField
          {...edit}
          name="zoneStatuses"
          label="Statusy"
          placeholder="prone, unconscious"
          title="Identyfikatory statusów po przecinku"
        />
        <TextField
          {...edit}
          name="zoneInjuries"
          label="Rany"
          placeholder="injury.head-uraz-oka"
          title="Identyfikatory ran krytycznych z kompendium, po przecinku"
        />
      </div>
      <CheckField {...edit} name="zoneDirect">
        Obrażenia bezpośrednie — pancerz ich nie zatrzymuje
      </CheckField>
      <CheckField {...edit} name="zoneNoAblation">
        Pancerz redukuje, ale sam nie ulega uszkodzeniu
      </CheckField>
      <CheckField {...edit} name="zoneRepeats">
        Powtarza się na koniec każdej Tury, dopóki cel stoi na obszarze
      </CheckField>
      <CheckField {...edit} name="zoneNoBonusDamage">
        Rany krytyczne bez obrażeń dodatkowych
      </CheckField>
      <CheckField {...edit} name="zoneFires">
        Stanowisko strzela Wartością bojową do tego, kto je uruchomił
      </CheckField>
      <CheckField {...edit} name="zoneArea">
        Bije wszystkich na obszarze, nie tylko tego, kto go uruchomił
      </CheckField>
      <CheckField {...edit} name="zoneDrainEndsWithSystem">
        Kara do RUCH-u schodzi też po zniszczeniu systemu (dywan, nie maź)
      </CheckField>
    </>
  );
}
