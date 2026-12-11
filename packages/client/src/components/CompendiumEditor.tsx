import { useMemo, useState, type FormEvent } from 'react';
import type {
  CompendiumCategory,
  CompendiumEntry,
  CpredNetDefenseEffects,
  CpredNetProgramEffects,
  CpredStatId,
  NetDefenseTrigger,
  NetAbilityId,
  NetGlueDuration,
  NetGuardKind,
  NetProgramClass,
  NetProgramHook,
  WeaponQuality,
} from '@vtt/shared';
import {
  CPRED_CYBERWARE_ICONS,
  CPRED_CYBERWARE_ICON_LABELS,
  CPRED_WEAPON_ICONS,
  CPRED_WEAPON_ICON_LABELS,
  NET_ABILITIES_AVAILABLE,
  NET_DEFENSE_KINDS,
  NET_DEFENSE_TRIGGERS,
  NET_DEFENSE_TRIGGER_LABELS,
  NET_DEFENSE_KIND_LABELS,
  NET_GLUE_DURATIONS,
  NET_GUARD_KINDS,
  NET_GUARD_KIND_LABELS,
  NET_PROGRAM_CLASSES,
  NET_PROGRAM_CLASS_LABELS,
  NET_PROGRAM_HOOKS,
  NET_PROGRAM_HOOK_LABELS,
  NET_PROGRAM_TARGETS,
  NET_PROGRAM_TARGET_LABELS,
  ARMOR_LOCATIONS,
  ARMOR_LOCATION_LABELS,
  COMPENDIUM_CATEGORIES,
  CPRED_VEHICLE_KINDS,
  CPRED_VEHICLE_UPGRADES,
  CPRED_VEHICLE_KIND_LABELS,
  COMPENDIUM_DESCRIPTION_MAX_LENGTH,
  CPRED_AMMO_PATTERNS,
  CPRED_AMMO_PATTERN_LABELS,
  CPRED_CONE_RANGE_M,
  CPRED_SMOKE_PENALTY,
  CPRED_ON_FIRE_STATUS_ID,
  COMPENDIUM_CATEGORY_LABELS,
  COST_CATEGORIES,
  CRITICAL_INJURY_ROLL_MAX,
  CPRED_HEAD_DAMAGE_MULTIPLIER,
  CPRED_HEAD_DAMAGE_MULTIPLIER_MAX,
  CRITICAL_INJURY_ROLL_MIN,
  INJURY_ACTION_PENALTY_MIN,
  INJURY_MOVE_PENALTY_MIN,
  INJURY_CONDITION_MAX_LENGTH,
  CRITICAL_INJURY_TABLES,
  CRITICAL_INJURY_TABLE_LABELS,
  CYBERWARE_FOUNDATION_TYPES,
  CYBERWARE_INSTALLS,
  CYBERWARE_LIMB_LABELS,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_SLOTS_MAX,
  CYBERWARE_TYPES,
  CYBERWARE_TYPE_LABELS,
  COST_CATEGORY_LABELS,
  WEAPON_QUALITIES,
  WEAPON_QUALITY_LABELS,
  validateCompendiumEntry,
} from '@vtt/shared';
import { saveCompendiumEntry } from '../socket.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';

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
  const weaponTypes = useCompendiumStore((s) => s.weaponTypes);
  const close = () => useCompendiumStore.getState().edit(null);

  const existing = editing && editing !== 'new' ? entries[editing] : undefined;
  const [form, setForm] = useState(() => toForm(existing));
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const meleeTypeIds = useMemo(
    () => new Set(weaponTypes.filter((type) => type.melee).map((type) => type.id)),
    [weaponTypes],
  );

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

          {form.category === 'weapon' ? (
            <>
              <label className="bot-field">
                Typ broni
                <select
                  value={form.weaponTypeId}
                  onChange={(event) => patch({ weaponTypeId: event.target.value })}
                >
                  <option value="">— własny (podaj obrażenia) —</option>
                  {weaponTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name} ({type.damage})
                    </option>
                  ))}
                </select>
              </label>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  OBR.
                  <input
                    value={form.damage}
                    placeholder={form.weaponTypeId ? 'jak typ' : '3k6'}
                    onChange={(event) => patch({ damage: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  LA
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.rof}
                    onChange={(event) => patch({ rof: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Magazynek
                  <input
                    type="number"
                    min={0}
                    value={form.magazine}
                    disabled={meleeTypeIds.has(form.weaponTypeId)}
                    onChange={(event) => patch({ magazine: event.target.value })}
                  />
                </label>
              </div>
              <label className="bot-field">
                Jakość
                <select
                  value={form.quality}
                  onChange={(event) => patch({ quality: event.target.value as WeaponQuality })}
                >
                  {WEAPON_QUALITIES.map((id) => (
                    <option key={id} value={id}>
                      {WEAPON_QUALITY_LABELS[id]}
                    </option>
                  ))}
                </select>
              </label>
              {/* Miniatura modelu (24.09): tylko gdy sylwetka typu kłamie —
                  rewolwer jest w regułach średnim albo ciężkim pistoletem. */}
              <label className="bot-field">
                Miniatura na listach
                <select
                  value={form.weaponIcon}
                  onChange={(event) => patch({ weaponIcon: event.target.value })}
                >
                  <option value="">— jak typ broni —</option>
                  {CPRED_WEAPON_ICONS.map((id) => (
                    <option key={id} value={id}>
                      {CPRED_WEAPON_ICON_LABELS[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="bot-field">
                Cechy specjalne (po przecinku)
                <input
                  value={form.features}
                  onChange={(event) => patch({ features: event.target.value })}
                />
              </label>
            </>
          ) : null}

          {form.category === 'ammo' ? (
            <>
              <fieldset className="bot-field">
                <legend title="Bron komorowa jeden z tych ksztaltow - inaczej naboj do niej nie pasuje.">
                  Rodzaje naboju
                </legend>
                {CPRED_AMMO_PATTERNS.map((pattern) => (
                  <label key={pattern} className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.ammoPatterns.includes(pattern)}
                      onChange={(event) =>
                        patch({
                          ammoPatterns: event.target.checked
                            ? [...form.ammoPatterns, pattern]
                            : form.ammoPatterns.filter((value) => value !== pattern),
                        })
                      }
                    />
                    {CPRED_AMMO_PATTERN_LABELS[pattern]}
                  </label>
                ))}
              </fieldset>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Pancerz -
                  <input
                    type="number"
                    min={0}
                    max={9}
                    value={form.ablationBonus}
                    placeholder="0"
                    title="Ile punktow OB ponad zwykly 1 zdejmuje ten naboj (przeciwpancerny: 1)."
                    onChange={(event) => patch({ ablationBonus: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Podpalenie
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={form.ammoIgniteDamage}
                    placeholder="0"
                    title="Obrazenia na koniec kazdej tury celu, gdy naboj przebije pancerz."
                    onChange={(event) => patch({ ammoIgniteDamage: event.target.value })}
                  />
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.ammoNoAblation}
                    onChange={(event) => patch({ ammoNoAblation: event.target.checked })}
                  />
                  Nie uszkadza pancerza
                </label>
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.ammoNoCritical}
                    onChange={(event) => patch({ ammoNoCritical: event.target.checked })}
                  />
                  Bez ran krytycznych
                </label>
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.ammoNonLethal}
                    onChange={(event) => patch({ ammoNonLethal: event.target.checked })}
                  />
                  Zostawia 1 PW
                </label>
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.ammoNoAim}
                    onChange={(event) => patch({ ammoNoAim: event.target.checked })}
                  />
                  Bez Celowania
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Stozek: PT
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={form.ammoSpreadDv}
                    placeholder="-"
                    title="Wypelnij, jesli naboj obejmuje stozek zamiast jednego celu (srut)."
                    onChange={(event) => patch({ ammoSpreadDv: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Obrazenia
                  <input
                    value={form.ammoSpreadDamage}
                    placeholder="3k6"
                    onChange={(event) => patch({ ammoSpreadDamage: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Zasieg (m)
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={form.ammoSpreadRange}
                    placeholder={String(CPRED_CONE_RANGE_M)}
                    onChange={(event) => patch({ ammoSpreadRange: event.target.value })}
                  />
                </label>
              </div>

              {/*
                Stage 16h - the half of the table that hurts nobody directly.
                The ids are typed rather than picked from a list on purpose: the
                status registry and the injury table are campaign data, and a
                dropdown built from them would go stale the moment the GM edits
                either. The validator refuses a malformed id, so a typo is caught
                on save rather than at the table.
              */}
              <label className="bot-checkbox">
                <input
                  type="checkbox"
                  checked={form.ammoNoDamage}
                  onChange={(event) => patch({ ammoNoDamage: event.target.checked })}
                />
                Nie zadaje obrazen
              </label>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Test: umiejetnosc
                  <input
                    value={form.ammoCheckSkillId}
                    placeholder="resist-torture-drugs"
                    title="Identyfikator umiejetnosci z rejestru; puste = brak wymuszonego testu."
                    onChange={(event) => patch({ ammoCheckSkillId: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Nazwa
                  <input
                    value={form.ammoCheckSkillLabel}
                    placeholder="Odpornosc na tortury/narkotyki"
                    title="Uzywana, gdy kampania nie ma tej umiejetnosci w rejestrze."
                    onChange={(event) => patch({ ammoCheckSkillLabel: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Cecha
                  <input
                    value={form.ammoCheckStatId}
                    placeholder="will"
                    title="Cecha, na ktorej odbywa sie test, gdy umiejetnosci brak (will, tech...)."
                    onChange={(event) => patch({ ammoCheckStatId: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  PT
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={form.ammoCheckDv}
                    placeholder="-"
                    title="Wypelnij, zeby naboj wymusil test na trafionych."
                    onChange={(event) => patch({ ammoCheckDv: event.target.value })}
                  />
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Porazka: obrazenia
                  <input
                    value={form.ammoFailDamage}
                    placeholder="3k6"
                    title="Obrazenia bezposrednie - pancerz ich nie zatrzymuje."
                    onChange={(event) => patch({ ammoFailDamage: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Statusy
                  <input
                    value={form.ammoFailStatuses}
                    placeholder="prone, unconscious"
                    title="Identyfikatory statusow po przecinku."
                    onChange={(event) => patch({ ammoFailStatuses: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Rany
                  <input
                    value={form.ammoFailInjuries}
                    placeholder="injury.head-uraz-oka"
                    title="Identyfikatory ran krytycznych z kompendium, po przecinku."
                    onChange={(event) => patch({ ammoFailInjuries: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Czas (s)
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={form.ammoFailDurationS}
                    placeholder="60"
                    title="Jak dlugo trzymaja sie statusy i rany; puste = do odwolania."
                    onChange={(event) => patch({ ammoFailDurationS: event.target.value })}
                  />
                </label>
              </div>
              <label className="bot-checkbox">
                <input
                  type="checkbox"
                  checked={form.ammoCheckBiological}
                  onChange={(event) => patch({ ammoCheckBiological: event.target.checked })}
                />
                Dziala tylko na cele biologiczne
              </label>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Dym: bok (m)
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={form.ammoSmokeSide}
                    placeholder="-"
                    title="Wypelnij, jesli naboj zasnuwa kwadrat dymu."
                    onChange={(event) => patch({ ammoSmokeSide: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Kara
                  <input
                    type="number"
                    min={-10}
                    max={-1}
                    value={form.ammoSmokePenalty}
                    placeholder={String(CPRED_SMOKE_PENALTY)}
                    onChange={(event) => patch({ ammoSmokePenalty: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Poprawka: premia
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={form.ammoSmartBonus}
                    placeholder="-"
                    title="Wypelnij, jesli naboj proponuje drugi rzut po bliskim pudle."
                    onChange={(event) => patch({ ammoSmartBonus: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Max chybienie
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.ammoSmartMaxMiss}
                    placeholder="4"
                    onChange={(event) => patch({ ammoSmartMaxMiss: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Wymaga
                  <input
                    value={form.ammoSmartRequires}
                    placeholder="Celownik optyczny"
                    title="Ostrzezenie na karcie ataku; VTT tego nie sprawdza (etap 23)."
                    onChange={(event) => patch({ ammoSmartRequires: event.target.value })}
                  />
                </label>
              </div>
            </>
          ) : null}

          {form.category === 'armor' ? (
            <>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  OB
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={form.sp}
                    onChange={(event) => patch({ sp: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Kara
                  <input
                    type="number"
                    min={-6}
                    max={0}
                    value={form.penalty}
                    onChange={(event) => patch({ penalty: event.target.value })}
                  />
                </label>
              </div>
              <fieldset className="bot-field">
                <legend>
                  Gdzie można założyć (głowa i korpus naraz to jedna sztuka z kapturem)
                </legend>
                {ARMOR_LOCATIONS.map((location) => (
                  <label key={location} className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.locations.includes(location)}
                      onChange={(event) =>
                        patch({
                          locations: event.target.checked
                            ? [...form.locations, location]
                            : form.locations.filter((value) => value !== location),
                        })
                      }
                    />
                    {ARMOR_LOCATION_LABELS[location]}
                  </label>
                ))}
              </fieldset>
            </>
          ) : null}

          {form.category === 'cyberware' ? (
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
                        form.foundation
                          ? { slots: event.target.value }
                          : { slotCost: event.target.value },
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
          ) : null}

          {form.category === 'gear' ? (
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
          ) : null}

          {form.category === 'program' ? (
            <>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Klasa
                  <select
                    value={form.programClass}
                    onChange={(event) =>
                      patch({ programClass: event.target.value as NetProgramClass })
                    }
                  >
                    {NET_PROGRAM_CLASSES.map((id) => (
                      <option key={id} value={id}>
                        {NET_PROGRAM_CLASS_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="bot-field bot-field--inline">
                  Cel
                  <select
                    value={form.programTarget}
                    onChange={(event) => patch({ programTarget: event.target.value })}
                  >
                    <option value="">—</option>
                    {NET_PROGRAM_TARGETS.map((id) => (
                      <option key={id} value={id}>
                        {NET_PROGRAM_TARGET_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="bot-checkbox">
                <input
                  type="checkbox"
                  checked={form.programBlackIce}
                  onChange={(event) => patch({ programBlackIce: event.target.checked })}
                />
                Czarny LOD (zajmuje 2 gniazda, ma PER i PRĘ)
              </label>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  ATK
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={form.programAtk}
                    onChange={(event) => patch({ programAtk: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  OBR
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={form.programDef}
                    onChange={(event) => patch({ programDef: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  REZ
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={form.programRez}
                    onChange={(event) => patch({ programRez: event.target.value })}
                  />
                </label>
              </div>
              {form.programBlackIce ? (
                <div className="bot-row-inline">
                  <label className="bot-field bot-field--inline">
                    PER
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={form.programPer}
                      title="Trudność ucieczki Ślizgiem"
                      onChange={(event) => patch({ programPer: event.target.value })}
                    />
                  </label>
                  <label className="bot-field bot-field--inline">
                    PRĘ
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={form.programSpeed}
                      title="Szybkość reakcji przy wykryciu intruza"
                      onChange={(event) => patch({ programSpeed: event.target.value })}
                    />
                  </label>
                </div>
              ) : null}
              {/* Mechanika „Efektu" (etap 26c). Zdanie z podręcznika zostaje
                  opisem, a te pola są tym, na czym działa silnik — dzięki temu
                  wymyślony Program walczy tak samo jak Kraken. */}
              <p className="panel-section-title">Efekt (mechanika)</p>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  k6 Programom
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={form.fxVsProgram}
                    title="Kości obrażeń wobec Programów, które nie są Czarnym LOD-em"
                    onChange={(event) => patch({ fxVsProgram: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  k6 Czarnym LOD-om
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={form.fxVsBlackIce}
                    onChange={(event) => patch({ fxVsBlackIce: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  k6 w mózg
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={form.fxVsBrain}
                    title="Obrażenia bezpośrednie — pancerz ich nie zatrzymuje"
                    onChange={(event) => patch({ fxVsBrain: event.target.value })}
                  />
                </label>
              </div>
              {form.programClass === 'booster' ? (
                <div className="bot-row-inline">
                  <label className="bot-field bot-field--inline">
                    Premia
                    <input
                      type="number"
                      min={-10}
                      max={10}
                      value={form.fxBoostValue}
                      onChange={(event) => patch({ fxBoostValue: event.target.value })}
                    />
                  </label>
                  <label className="bot-field bot-field--inline">
                    Do Testów
                    <select
                      multiple
                      size={4}
                      value={form.fxBoostAbilities}
                      onChange={(event) =>
                        patch({
                          fxBoostAbilities: [...event.target.selectedOptions].map(
                            (option) => option.value as NetAbilityId,
                          ),
                        })
                      }
                    >
                      {NET_ABILITIES_AVAILABLE.map((ability) => (
                        <option key={ability.id} value={ability.id}>
                          {ability.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.fxBoostSpeed}
                      onChange={(event) => patch({ fxBoostSpeed: event.target.checked })}
                    />
                    Do Prędkości (wykrycie przez LOD-a)
                  </label>
                </div>
              ) : null}
              {form.programClass === 'defender' ? (
                <div className="bot-row-inline">
                  <label className="bot-field bot-field--inline">
                    Rodzaj obrony
                    <select
                      value={form.fxGuard}
                      onChange={(event) => patch({ fxGuard: event.target.value })}
                    >
                      <option value="">—</option>
                      {NET_GUARD_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {NET_GUARD_KIND_LABELS[kind]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {form.fxGuard === 'armour' ? (
                    <label className="bot-field bot-field--inline">
                      Obniża o
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={form.fxGuardValue}
                        onChange={(event) => patch({ fxGuardValue: event.target.value })}
                      />
                    </label>
                  ) : null}
                </div>
              ) : null}
              <div className="compendium-hooks">
                {NET_PROGRAM_HOOKS.map((hook) => (
                  <label key={hook} className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.fxHooks.includes(hook)}
                      onChange={(event) =>
                        patch({
                          fxHooks: event.target.checked
                            ? [...form.fxHooks, hook]
                            : form.fxHooks.filter((id) => id !== hook),
                        })
                      }
                    />
                    {NET_PROGRAM_HOOK_LABELS[hook]}
                  </label>
                ))}
              </div>
              {form.fxHooks.includes('glue') ? (
                <label className="bot-field bot-field--inline">
                  Jak długo trzyma
                  <select
                    value={form.fxGlue}
                    onChange={(event) => patch({ fxGlue: event.target.value })}
                  >
                    {NET_GLUE_DURATIONS.map((id) => (
                      <option key={id} value={id}>
                        {id === 'd6rounds' ? '1k6 Rund' : 'do końca kolejnej Tury'}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="bot-checkbox">
                <input
                  type="checkbox"
                  checked={form.fxDestroys}
                  onChange={(event) => patch({ fxDestroys: event.target.checked })}
                />
                Zamiast derezować — niszczy
              </label>
              <label className="bot-checkbox">
                <input
                  type="checkbox"
                  checked={form.fxSingleCopy}
                  onChange={(event) => patch({ fxSingleCopy: event.target.checked })}
                />
                Tylko jedna kopia naraz
              </label>
              <label className="bot-checkbox">
                <input
                  type="checkbox"
                  checked={form.fxOncePerEntry}
                  onChange={(event) => patch({ fxOncePerEntry: event.target.checked })}
                />
                Raz na wejście do Architektury
              </label>
              <label className="bot-field">
                Ikona
                <input
                  value={form.programIcon}
                  maxLength={200}
                  placeholder="Jak Program wygląda w Sieci"
                  onChange={(event) => patch({ programIcon: event.target.value })}
                />
              </label>
            </>
          ) : null}

          {form.category === 'netDefense' ? (
            <>
              <label className="bot-field">
                Rodzaj obrony
                <select
                  value={form.defenseKind}
                  title="Demon ma REZ i Interfejs; trzy tabele systemów obronnych mają PT unieszkodliwienia, PW i Wartość bojową"
                  onChange={(event) => patch({ defenseKind: event.target.value })}
                >
                  {NET_DEFENSE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {NET_DEFENSE_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              {form.defenseKind === 'demon' ? (
                <>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      REZ
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={form.programRez}
                        onChange={(event) => patch({ programRez: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Interfejs
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={form.demonInterface}
                        title="Demon broni się Testem Interfejsu — nie ma Obrony"
                        onChange={(event) => patch({ demonInterface: event.target.value })}
                      />
                    </label>
                  </div>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      Akcje Sieciowe
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={form.demonActions}
                        onChange={(event) => patch({ demonActions: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Wartość bojowa
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={form.demonCombat}
                        title="Cecha + Umiejętność w jednej liczbie"
                        onChange={(event) => patch({ demonCombat: event.target.value })}
                      />
                    </label>
                  </div>
                </>
              ) : (
                <>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      PT unieszkodliwienia
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={form.defenseDisableDv}
                        title="„PT 17 Elektronika i zabezpieczenia” — test z Somy"
                        onChange={(event) => patch({ defenseDisableDv: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Minut na to
                      <input
                        type="number"
                        min={0}
                        max={240}
                        value={form.defenseMinutes}
                        onChange={(event) => patch({ defenseMinutes: event.target.value })}
                      />
                    </label>
                  </div>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      PW
                      <input
                        type="number"
                        min={0}
                        max={990}
                        value={form.defenseHp}
                        onChange={(event) => patch({ defenseHp: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Wartość bojowa
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={form.demonCombat}
                        title="Stanowisko obronne rzuca nią, gdy nikt go nie kontroluje"
                        onChange={(event) => patch({ demonCombat: event.target.value })}
                      />
                    </label>
                  </div>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      RUCH
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={form.defenseMove}
                        title="Tylko aktywne systemy obronne — drony"
                        onChange={(event) => patch({ defenseMove: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      PT zauważenia
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={form.defenseSpotDv}
                        title="„Percepcja PT 17, by zauważyć” — systemy środowiskowe"
                        onChange={(event) => patch({ defenseSpotDv: event.target.value })}
                      />
                    </label>
                  </div>
                  <label className="bot-field">
                    Standardowa aktywacja
                    <input
                      value={form.defenseTrigger}
                      maxLength={300}
                      placeholder="Co uruchamia ten system, np. „Cel wchodzi na dywan”"
                      onChange={(event) => patch({ defenseTrigger: event.target.value })}
                    />
                  </label>

                  {/*
                    Efekt systemu jako dane (etap 26f). Do tego etapu kolumna
                    „Opis” była wyłącznie prozą, więc pułapka nie miała jak
                    odpalić się sama. Puste pola znaczą „MG rozstrzyga” —
                    dokładnie tam, gdzie stały wszystkie te wiersze wcześniej.
                  */}
                  <label className="bot-field">
                    Kiedy się odpala
                    <select
                      value={form.zoneWhen}
                      title="Wejście na obszar; każdy ruch na obszarze (Ślizgawka); albo własna Tura w Kolejce Inicjatywy (winda z gazem)"
                      onChange={(event) => patch({ zoneWhen: event.target.value })}
                    >
                      {NET_DEFENSE_TRIGGERS.map((trigger) => (
                        <option key={trigger} value={trigger}>
                          {NET_DEFENSE_TRIGGER_LABELS[trigger]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      Test: umiejętność
                      <input
                        value={form.zoneCheckSkillId}
                        placeholder="athletics"
                        title="Identyfikator umiejętności z rejestru; puste = system nie daje szansy na unik"
                        onChange={(event) => patch({ zoneCheckSkillId: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Nazwa
                      <input
                        value={form.zoneCheckSkillLabel}
                        placeholder="Atletyka"
                        title="Używana, gdy kampania nie ma tej umiejętności w rejestrze"
                        onChange={(event) => patch({ zoneCheckSkillLabel: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Cecha
                      <input
                        value={form.zoneCheckStatId}
                        placeholder="dex"
                        title="Cecha, na której odbywa się test, gdy umiejętności brak (dex, will…)"
                        onChange={(event) => patch({ zoneCheckStatId: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      PT
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={form.zoneCheckDv}
                        placeholder="—"
                        onChange={(event) => patch({ zoneCheckDv: event.target.value })}
                      />
                    </label>
                  </div>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneCheckBiological}
                      onChange={(event) => patch({ zoneCheckBiological: event.target.checked })}
                    />
                    Działa tylko na cele biologiczne
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneAwareOnly}
                      onChange={(event) => patch({ zoneAwareOnly: event.target.checked })}
                    />
                    Test przysługuje tylko temu, kto strefę zauważył (siatka laserowa)
                  </label>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      Obrażenia
                      <input
                        value={form.zoneDamage}
                        placeholder="6k6"
                        title="Notacja kości; pancerz je redukuje, chyba że zaznaczysz „bezpośrednie”"
                        onChange={(event) => patch({ zoneDamage: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      RUCH −
                      <input
                        value={form.zoneMoveDrain}
                        placeholder="2k6"
                        title="Kara do RUCH-u, dopóki cel nie zejdzie z obszaru (maź, podłoga obalająca)"
                        onChange={(event) => patch({ zoneMoveDrain: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Czas (s)
                      <input
                        type="number"
                        min={0}
                        max={600}
                        value={form.zoneDurationS}
                        placeholder="60"
                        title="Jak długo trzymają się statusy i rany; puste = do odwołania"
                        onChange={(event) => patch({ zoneDurationS: event.target.value })}
                      />
                    </label>
                  </div>
                  <div className="bot-row-inline">
                    <label className="bot-field bot-field--inline">
                      Statusy
                      <input
                        value={form.zoneStatuses}
                        placeholder="prone, unconscious"
                        title="Identyfikatory statusów po przecinku"
                        onChange={(event) => patch({ zoneStatuses: event.target.value })}
                      />
                    </label>
                    <label className="bot-field bot-field--inline">
                      Rany
                      <input
                        value={form.zoneInjuries}
                        placeholder="injury.head-uraz-oka"
                        title="Identyfikatory ran krytycznych z kompendium, po przecinku"
                        onChange={(event) => patch({ zoneInjuries: event.target.value })}
                      />
                    </label>
                  </div>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneDirect}
                      onChange={(event) => patch({ zoneDirect: event.target.checked })}
                    />
                    Obrażenia bezpośrednie — pancerz ich nie zatrzymuje
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneNoAblation}
                      onChange={(event) => patch({ zoneNoAblation: event.target.checked })}
                    />
                    Pancerz redukuje, ale sam nie ulega uszkodzeniu
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneRepeats}
                      onChange={(event) => patch({ zoneRepeats: event.target.checked })}
                    />
                    Powtarza się na koniec każdej Tury, dopóki cel stoi na obszarze
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneNoBonusDamage}
                      onChange={(event) => patch({ zoneNoBonusDamage: event.target.checked })}
                    />
                    Rany krytyczne bez obrażeń dodatkowych
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneFires}
                      onChange={(event) => patch({ zoneFires: event.target.checked })}
                    />
                    Stanowisko strzela Wartością bojową do tego, kto je uruchomił
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneArea}
                      onChange={(event) => patch({ zoneArea: event.target.checked })}
                    />
                    Bije wszystkich na obszarze, nie tylko tego, kto go uruchomił
                  </label>
                  <label className="bot-checkbox">
                    <input
                      type="checkbox"
                      checked={form.zoneDrainEndsWithSystem}
                      onChange={(event) => patch({ zoneDrainEndsWithSystem: event.target.checked })}
                    />
                    Kara do RUCH-u schodzi też po zniszczeniu systemu (dywan, nie maź)
                  </label>
                </>
              )}
              <label className="bot-field">
                Ikona
                <input
                  value={form.programIcon}
                  maxLength={200}
                  onChange={(event) => patch({ programIcon: event.target.value })}
                />
              </label>
            </>
          ) : null}

          {form.category === 'vehicle' ? (
            <>
              <label className="bot-field">
                Rodzaj pojazdu
                <select
                  value={form.vehicleKind}
                  onChange={(event) => patch({ vehicleKind: event.target.value })}
                >
                  {CPRED_VEHICLE_KINDS.map((id) => (
                    <option key={id} value={id}>
                      {CPRED_VEHICLE_KIND_LABELS[id]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  PUK
                  <input
                    type="number"
                    min={1}
                    value={form.vehicleHp}
                    onChange={(event) => patch({ vehicleHp: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Fotele
                  <input
                    type="number"
                    min={1}
                    value={form.vehicleSeats}
                    onChange={(event) => patch({ vehicleSeats: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline" title="Szybkość bitewna">
                  Ruch
                  <input
                    type="number"
                    min={0}
                    value={form.vehicleMove}
                    onChange={(event) => patch({ vehicleMove: event.target.value })}
                  />
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  km/h
                  <input
                    type="number"
                    min={0}
                    value={form.vehicleSpeed}
                    onChange={(event) => patch({ vehicleSpeed: event.target.value })}
                  />
                </label>
                <label
                  className="bot-field bot-field--inline"
                  title="Od którego poziomu Moto Nomada weźmie go do Taboru; puste — poza Taborem."
                >
                  Tabor od Moto
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.vehicleMotoLevel}
                    onChange={(event) => patch({ vehicleMotoLevel: event.target.value })}
                  />
                </label>
              </div>
            </>
          ) : null}

          {form.category === 'vehicleUpgrade' ? (
            <label
              className="bot-field"
              title="Reguły montażu i mechanika idą za ulepszeniem z podręcznika; nazwa, opis, cena i poziom są tego wpisu."
            >
              Ulepszenie (s. 163–165)
              <select
                value={form.vehicleUpgradeId}
                onChange={(event) => patch({ vehicleUpgradeId: event.target.value })}
              >
                {CPRED_VEHICLE_UPGRADES.map((upgrade) => (
                  <option key={upgrade.id} value={upgrade.id}>
                    {upgrade.name} (Moto {upgrade.motoLevel})
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {form.category === 'criticalInjury' ? (
            <>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Tabela
                  <select
                    value={form.injuryTable}
                    onChange={(event) => patch({ injuryTable: event.target.value })}
                  >
                    {CRITICAL_INJURY_TABLES.map((id) => (
                      <option key={id} value={id}>
                        {CRITICAL_INJURY_TABLE_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="bot-field bot-field--inline">
                  Wynik 2k6
                  <input
                    type="number"
                    min={CRITICAL_INJURY_ROLL_MIN}
                    max={CRITICAL_INJURY_ROLL_MAX}
                    value={form.injuryRoll}
                    onChange={(event) => patch({ injuryRoll: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Test Przeżywalności
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={form.deathSavePenalty}
                    placeholder="+0"
                    title="O ile ta rana podnosi podstawową trudność Testu Przeżywalności."
                    onChange={(event) => patch({ deathSavePenalty: event.target.value })}
                  />
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Łatanie
                  <input
                    value={form.quickFix}
                    placeholder="Ratownictwo medyczne PT 13"
                    onChange={(event) => patch({ quickFix: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Leczenie
                  <input
                    value={form.treatment}
                    placeholder="Chirurgia PT 15"
                    onChange={(event) => patch({ treatment: event.target.value })}
                  />
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Kara do RUCH-u
                  <input
                    type="number"
                    min={INJURY_MOVE_PENALTY_MIN}
                    max={0}
                    value={form.movePenalty}
                    placeholder="−4"
                    title="Ile metrów RUCH-u zabiera ta rana („Złamana noga” −4). Tracker odejmuje ją sam."
                    onChange={(event) => patch({ movePenalty: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Kara do rzutów
                  <input
                    type="number"
                    min={INJURY_ACTION_PENALTY_MIN}
                    max={0}
                    value={form.actionPenalty}
                    placeholder="−2"
                    title="Kara do każdego rzutu z karty („−2 do wszystkich Akcji”). Warunkową wpisz niżej."
                    onChange={(event) => patch({ actionPenalty: event.target.value })}
                  />
                </label>
              </div>
              {/*
                Cztery haki tury jedną kolumną, nie dwiema parami: etykiety są
                zdaniami i przy szerokości tego okna para zawija się nierówno —
                pierwszy wiersz z jednym pudełkiem, drugi z dwoma.
              */}
              <div className="injury-flags">
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.noActionNextTurn}
                    onChange={(event) => patch({ noActionNextTurn: event.target.checked })}
                  />
                  Brak Akcji w następnej Turze
                </label>
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.noDodge}
                    onChange={(event) => patch({ noDodge: event.target.checked })}
                  />
                  Nie może Unikać
                </label>
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.noMoveAfterRun}
                    onChange={(event) => patch({ noMoveAfterRun: event.target.checked })}
                  />
                  Bieg zabiera RUCH w następnej Turze
                </label>
                <label className="bot-checkbox">
                  <input
                    type="checkbox"
                    checked={form.dotAfterRun}
                    onChange={(event) => patch({ dotAfterRun: event.target.checked })}
                  />
                  Bieg otwiera ranę na końcu Tury
                </label>
              </div>
              <div className="bot-row-inline">
                <label className="bot-field bot-field--inline">
                  Trafienia w głowę ×
                  <input
                    type="number"
                    min={CPRED_HEAD_DAMAGE_MULTIPLIER}
                    max={CPRED_HEAD_DAMAGE_MULTIPLIER_MAX}
                    value={form.headDamageMultiplier}
                    placeholder="×2"
                    title="„Pęknięta czaszka” mnoży obrażenia głowy ×3 zamiast ×2 (s. 188). Puste = zwykłe ×2."
                    onChange={(event) => patch({ headDamageMultiplier: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  Kara warunkowa
                  <input
                    type="number"
                    min={INJURY_ACTION_PENALTY_MIN}
                    max={-1}
                    value={form.conditionalPenalty}
                    placeholder="−4"
                    title="Kara, której VTT nie zastosuje samo — podaje ją rzucającemu do kliknięcia."
                    onChange={(event) => patch({ conditionalPenalty: event.target.value })}
                  />
                </label>
                <label className="bot-field bot-field--inline">
                  …kiedy
                  <input
                    value={form.conditionalCondition}
                    placeholder="Akcje wykonywane tą ręką"
                    maxLength={INJURY_CONDITION_MAX_LENGTH}
                    onChange={(event) => patch({ conditionalCondition: event.target.value })}
                  />
                </label>
              </div>
              <p className="compendium-note">
                Efekt rany wpisz w polu „Opis” — to on trafia na kartę postaci. Kara warunkowa
                wymaga obu pól naraz: liczby i warunku.
              </p>
            </>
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

/** Mechanika efektu wpisu, gdy w ogóle ma jakąś. */
function programFx(entry: CompendiumEntry | null | undefined): CpredNetProgramEffects | undefined {
  return entry?.category === 'program' ? entry.effects : undefined;
}

/** Pola formularza z powrotem w kształt, który rozumie silnik zasad. */
function buildProgramEffects(form: EditorForm): CpredNetProgramEffects | undefined {
  const boostValue = numberOrUndefined(form.fxBoostValue);
  const effects: CpredNetProgramEffects = {
    ...(numberOrUndefined(form.fxVsProgram)
      ? { vsProgram: numberOrUndefined(form.fxVsProgram) }
      : {}),
    ...(numberOrUndefined(form.fxVsBlackIce)
      ? { vsBlackIce: numberOrUndefined(form.fxVsBlackIce) }
      : {}),
    ...(numberOrUndefined(form.fxVsBrain) ? { vsBrain: numberOrUndefined(form.fxVsBrain) } : {}),
    ...(boostValue && (form.fxBoostAbilities.length > 0 || form.fxBoostSpeed)
      ? {
          boost: {
            value: boostValue,
            ...(form.fxBoostAbilities.length > 0 ? { abilities: form.fxBoostAbilities } : {}),
            ...(form.fxBoostSpeed ? { speed: true } : {}),
          },
        }
      : {}),
    ...(form.fxGuard
      ? {
          guard: {
            kind: form.fxGuard as NetGuardKind,
            ...(numberOrUndefined(form.fxGuardValue)
              ? { value: numberOrUndefined(form.fxGuardValue) }
              : {}),
          },
        }
      : {}),
    ...(form.fxHooks.length > 0 ? { hooks: form.fxHooks } : {}),
    ...(form.fxHooks.includes('glue') ? { glue: form.fxGlue as NetGlueDuration } : {}),
    ...(form.fxDestroys ? { destroys: true } : {}),
    ...(form.fxSingleCopy ? { singleCopy: true } : {}),
    ...(form.fxOncePerEntry ? { oncePerEntry: true } : {}),
  };
  return Object.keys(effects).length > 0 ? effects : undefined;
}

/**
 * Mechaniczna połowa kolumny „Opis" systemu obronnego (etap 26f).
 *
 * Ta sama umowa, co przy `buildProgramEffects` wyżej: pusty formularz daje
 * `undefined`, czyli wiersz, który MG rozstrzyga sam — dokładnie tam, gdzie
 * stały wszystkie osiemnaście wierszy przed tym etapem.
 */
function buildDefenseEffects(form: EditorForm): CpredNetDefenseEffects | undefined {
  const checkDv = numberOrUndefined(form.zoneCheckDv);
  const effects: CpredNetDefenseEffects = {
    ...(form.zoneWhen && form.zoneWhen !== 'enter'
      ? { when: form.zoneWhen as NetDefenseTrigger }
      : {}),
    ...(checkDv && form.zoneCheckSkillId.trim()
      ? {
          check: {
            skillId: form.zoneCheckSkillId.trim(),
            dv: checkDv,
            ...(form.zoneCheckSkillLabel.trim()
              ? { skillLabel: form.zoneCheckSkillLabel.trim() }
              : {}),
            ...(form.zoneCheckStatId.trim()
              ? { statId: form.zoneCheckStatId.trim() as CpredStatId }
              : {}),
            ...(form.zoneCheckBiological ? { biologicalOnly: true } : {}),
          },
        }
      : {}),
    ...(checkDv && form.zoneAwareOnly ? { awareOnly: true } : {}),
    ...(form.zoneDamage.trim() ? { damage: form.zoneDamage.trim() } : {}),
    ...(form.zoneDirect ? { direct: true } : {}),
    ...(form.zoneNoAblation ? { noAblation: true } : {}),
    ...(form.zoneStatuses.trim() ? { statuses: idList(form.zoneStatuses) } : {}),
    ...(form.zoneInjuries.trim() ? { injuries: idList(form.zoneInjuries) } : {}),
    ...(numberOrUndefined(form.zoneDurationS)
      ? { durationS: numberOrUndefined(form.zoneDurationS) }
      : {}),
    ...(form.zoneNoBonusDamage ? { noBonusDamage: true } : {}),
    ...(form.zoneMoveDrain.trim() ? { moveDrain: form.zoneMoveDrain.trim() } : {}),
    ...(form.zoneRepeats ? { repeats: true } : {}),
    ...(form.zoneFires ? { fires: true } : {}),
    ...(form.zoneArea ? { area: true } : {}),
    ...(form.zoneMoveDrain.trim() && form.zoneDrainEndsWithSystem
      ? { drainEndsWithSystem: true }
      : {}),
  };
  return Object.keys(effects).length > 0 ? effects : undefined;
}

interface EditorForm {
  category: CompendiumCategory;
  /** Stage 26a — Programs, Black ICE and Demons share one block of numbers. */
  programClass: NetProgramClass;
  programTarget: string;
  programBlackIce: boolean;
  programAtk: string;
  programDef: string;
  programRez: string;
  programPer: string;
  programSpeed: string;
  programIcon: string;
  /**
   * Mechanika „Efektu" (etap 26c). Osobne pola zamiast jednego JSON-a, żeby MG
   * mógł dopisać własny Program tak samo, jak dopisuje broń — i żeby wpis od
   * razu walczył, a nie czekał na zmianę kodu.
   */
  fxVsProgram: string;
  fxVsBlackIce: string;
  fxVsBrain: string;
  fxBoostValue: string;
  fxBoostAbilities: NetAbilityId[];
  fxBoostSpeed: boolean;
  fxGuard: string;
  fxGuardValue: string;
  fxHooks: NetProgramHook[];
  fxGlue: string;
  fxDestroys: boolean;
  fxSingleCopy: boolean;
  fxOncePerEntry: boolean;
  deckSlots: string;
  deckSlotCost: string;
  electronics: boolean;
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
  name: string;
  description: string;
  cost: string;
  costCategory: string;
  weaponTypeId: string;
  quality: WeaponQuality;
  /** `WeaponEntry.icon`; pusty — sylwetka typu. */
  weaponIcon: string;
  damage: string;
  rof: string;
  magazine: string;
  features: string;
  sp: string;
  penalty: string;
  locations: string[];
  /** Stage 16g — which rounds this ammunition is made in, and what it does. */
  ammoPatterns: string[];
  ablationBonus: string;
  /* Stage 16h — the rounds that hurt nobody directly. */
  ammoNoDamage: boolean;
  ammoCheckSkillId: string;
  ammoCheckSkillLabel: string;
  ammoCheckStatId: string;
  ammoCheckDv: string;
  ammoCheckBiological: boolean;
  ammoFailDamage: string;
  ammoFailStatuses: string;
  ammoFailInjuries: string;
  ammoFailDurationS: string;
  ammoSmokeSide: string;
  ammoSmokePenalty: string;
  ammoSmartMaxMiss: string;
  ammoSmartBonus: string;
  ammoSmartRequires: string;
  ammoNoAblation: boolean;
  ammoNoCritical: boolean;
  ammoNonLethal: boolean;
  ammoNoAim: boolean;
  ammoIgniteDamage: string;
  ammoSpreadDv: string;
  ammoSpreadDamage: string;
  ammoSpreadRange: string;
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
  injuryTable: string;
  injuryRoll: string;
  quickFix: string;
  treatment: string;
  deathSavePenalty: string;
  movePenalty: string;
  actionPenalty: string;
  headDamageMultiplier: string;
  conditionalPenalty: string;
  conditionalCondition: string;
  noActionNextTurn: boolean;
  noMoveAfterRun: boolean;
  dotAfterRun: boolean;
  noDodge: boolean;
  vehicleKind: string;
  vehicleHp: string;
  vehicleSeats: string;
  vehicleMove: string;
  vehicleSpeed: string;
  vehicleMotoLevel: string;
  vehicleUpgradeId: string;
}

function toForm(entry: CompendiumEntry | undefined): EditorForm {
  return {
    category: entry?.category ?? 'weapon',
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    cost: entry?.cost === null || entry?.cost === undefined ? '' : String(entry.cost),
    costCategory: entry?.costCategory ?? '',
    programClass: entry?.category === 'program' ? entry.programClass : 'attacker',
    programTarget: entry?.category === 'program' ? (entry.target ?? '') : '',
    programBlackIce: entry?.category === 'program' ? Boolean(entry.blackIce) : false,
    programAtk: entry?.category === 'program' ? String(entry.atk) : '',
    programDef: entry?.category === 'program' ? String(entry.def) : '',
    programRez:
      entry?.category === 'program' || entry?.category === 'netDefense' ? String(entry.rez) : '',
    programPer: entry?.category === 'program' && entry.per !== undefined ? String(entry.per) : '',
    programSpeed:
      entry?.category === 'program' && entry.speed !== undefined ? String(entry.speed) : '',
    programIcon:
      entry?.category === 'program' || entry?.category === 'netDefense' ? (entry.icon ?? '') : '',
    // Mechanika efektu (etap 26c). Trzymana w formularzu jako pola tekstowe,
    // bo tak wygląda w nim każda inna liczba; składana z powrotem w `effects`.
    fxVsProgram: programFx(entry)?.vsProgram ? String(programFx(entry)!.vsProgram) : '',
    fxVsBlackIce: programFx(entry)?.vsBlackIce ? String(programFx(entry)!.vsBlackIce) : '',
    fxVsBrain: programFx(entry)?.vsBrain ? String(programFx(entry)!.vsBrain) : '',
    fxBoostValue: programFx(entry)?.boost ? String(programFx(entry)!.boost!.value) : '',
    fxBoostAbilities: programFx(entry)?.boost?.abilities ?? [],
    fxBoostSpeed: programFx(entry)?.boost?.speed === true,
    fxGuard: programFx(entry)?.guard?.kind ?? '',
    fxGuardValue: programFx(entry)?.guard?.value ? String(programFx(entry)!.guard!.value) : '',
    fxHooks: programFx(entry)?.hooks ?? [],
    fxGlue: programFx(entry)?.glue ?? 'd6rounds',
    fxDestroys: programFx(entry)?.destroys === true,
    fxSingleCopy: programFx(entry)?.singleCopy === true,
    fxOncePerEntry: programFx(entry)?.oncePerEntry === true,
    deckSlots:
      entry?.category === 'gear' && entry.deckSlots !== undefined ? String(entry.deckSlots) : '',
    deckSlotCost:
      entry?.category === 'gear' && entry.deckSlotCost !== undefined
        ? String(entry.deckSlotCost)
        : '',
    electronics: entry?.category === 'gear' && entry.electronics === true,
    defenseKind: entry?.category === 'netDefense' ? entry.defenseKind : 'demon',
    demonInterface: numberField(entry?.category === 'netDefense' ? entry.interfaceRank : undefined),
    demonActions: numberField(entry?.category === 'netDefense' ? entry.netActions : undefined),
    demonCombat: numberField(entry?.category === 'netDefense' ? entry.combatValue : undefined),
    defenseDisableDv: numberField(entry?.category === 'netDefense' ? entry.disableDv : undefined),
    defenseMinutes: numberField(
      entry?.category === 'netDefense' ? entry.disableMinutes : undefined,
    ),
    defenseHp: numberField(entry?.category === 'netDefense' ? entry.hp : undefined),
    defenseMove: numberField(entry?.category === 'netDefense' ? entry.move : undefined),
    defenseSpotDv: numberField(entry?.category === 'netDefense' ? entry.spotDv : undefined),
    defenseTrigger: entry?.category === 'netDefense' ? (entry.trigger ?? '') : '',
    ...defenseEffectFields(entry?.category === 'netDefense' ? entry.effects : undefined),
    weaponTypeId: entry?.category === 'weapon' ? (entry.weaponTypeId ?? '') : '',
    quality: entry?.category === 'weapon' ? entry.quality : 'standard',
    weaponIcon: entry?.category === 'weapon' ? (entry.icon ?? '') : '',
    damage: entry?.category === 'weapon' ? (entry.damage ?? '') : '',
    rof: entry?.category === 'weapon' && entry.rof !== undefined ? String(entry.rof) : '',
    magazine:
      entry?.category === 'weapon' && entry.magazine !== undefined && entry.magazine !== null
        ? String(entry.magazine)
        : '',
    features: entry?.category === 'weapon' ? (entry.features ?? []).join(', ') : '',
    sp: entry?.category === 'armor' ? String(entry.sp) : '',
    penalty: entry?.category === 'armor' && entry.penalty ? String(entry.penalty) : '',
    locations: entry?.category === 'armor' ? [...entry.locations] : ['body'],
    ammoPatterns: entry?.category === 'ammo' ? [...entry.patterns] : ['bullet'],
    ablationBonus:
      entry?.category === 'ammo' && entry.ablationBonus ? String(entry.ablationBonus) : '',
    ammoNoAblation: entry?.category === 'ammo' ? Boolean(entry.noAblation) : false,
    ammoNoCritical: entry?.category === 'ammo' ? Boolean(entry.noCriticalInjury) : false,
    ammoNonLethal: entry?.category === 'ammo' ? Boolean(entry.nonLethal) : false,
    ammoNoDamage: entry?.category === 'ammo' ? Boolean(entry.noDamage) : false,
    ammoCheckSkillId: entry?.category === 'ammo' && entry.check ? entry.check.skillId : '',
    ammoCheckSkillLabel:
      entry?.category === 'ammo' && entry.check ? (entry.check.skillLabel ?? '') : '',
    ammoCheckStatId: entry?.category === 'ammo' && entry.check ? (entry.check.statId ?? '') : '',
    ammoCheckDv: entry?.category === 'ammo' && entry.check ? String(entry.check.dv) : '',
    ammoCheckBiological:
      entry?.category === 'ammo' && entry.check ? Boolean(entry.check.biologicalOnly) : false,
    ammoFailDamage:
      entry?.category === 'ammo' && entry.check ? (entry.check.failure.damage ?? '') : '',
    ammoFailStatuses:
      entry?.category === 'ammo' && entry.check
        ? (entry.check.failure.statuses ?? []).join(', ')
        : '',
    ammoFailInjuries:
      entry?.category === 'ammo' && entry.check
        ? (entry.check.failure.injuries ?? []).join(', ')
        : '',
    ammoFailDurationS:
      entry?.category === 'ammo' && entry.check?.failure.durationS
        ? String(entry.check.failure.durationS)
        : '',
    ammoSmokeSide: entry?.category === 'ammo' && entry.smoke ? String(entry.smoke.sideM) : '',
    ammoSmokePenalty: entry?.category === 'ammo' && entry.smoke ? String(entry.smoke.penalty) : '',
    ammoSmartMaxMiss: entry?.category === 'ammo' && entry.smart ? String(entry.smart.maxMiss) : '',
    ammoSmartBonus: entry?.category === 'ammo' && entry.smart ? String(entry.smart.bonus) : '',
    ammoSmartRequires:
      entry?.category === 'ammo' && entry.smart ? (entry.smart.requires ?? '') : '',
    ammoNoAim: entry?.category === 'ammo' ? Boolean(entry.noAim) : false,
    ammoIgniteDamage:
      entry?.category === 'ammo' && entry.ignites ? String(entry.ignites.damage) : '',
    ammoSpreadDv: entry?.category === 'ammo' && entry.spread ? String(entry.spread.dv) : '',
    ammoSpreadDamage: entry?.category === 'ammo' && entry.spread ? entry.spread.damage : '',
    ammoSpreadRange:
      entry?.category === 'ammo' && entry.spread ? String(entry.spread.coneRangeM) : '',
    humanityLoss: entry?.category === 'cyberware' ? (entry.humanityLoss ?? '') : '',
    humanityLossFixed:
      entry?.category === 'cyberware' && entry.humanityLossFixed !== undefined
        ? String(entry.humanityLossFixed)
        : '',
    humanityLossHalved: entry?.category === 'cyberware' ? Boolean(entry.humanityLossHalved) : false,
    cyberwareType: entry?.category === 'cyberware' ? (entry.type ?? '') : '',
    cyberwareInstall: entry?.category === 'cyberware' ? (entry.install ?? '') : '',
    slots: entry?.category === 'cyberware' && entry.slots !== undefined ? String(entry.slots) : '',
    slotCost:
      entry?.category === 'cyberware' && entry.slotCost !== undefined ? String(entry.slotCost) : '',
    cyberwareRequires: entry?.category === 'cyberware' ? (entry.requires ?? '') : '',
    foundation: entry?.category === 'cyberware' ? Boolean(entry.foundation) : false,
    cyberwareLimb: entry?.category === 'cyberware' ? (entry.limb ?? '') : '',
    chip: entry?.category === 'cyberware' ? Boolean(entry.chip) : false,
    chipSockets:
      entry?.category === 'cyberware' && entry.chipSockets !== undefined
        ? String(entry.chipSockets)
        : '',
    slotFamily: entry?.category === 'cyberware' ? (entry.slotFamily ?? '') : '',
    paired: entry?.category === 'cyberware' ? Boolean(entry.paired) : false,
    cyberwareIcon: entry?.category === 'cyberware' ? (entry.icon ?? '') : '',
    injuryTable: entry?.category === 'criticalInjury' ? entry.table : 'body',
    injuryRoll: entry?.category === 'criticalInjury' ? String(entry.roll) : '',
    quickFix: entry?.category === 'criticalInjury' ? (entry.quickFix ?? '') : '',
    treatment: entry?.category === 'criticalInjury' ? (entry.treatment ?? '') : '',
    headDamageMultiplier:
      entry?.category === 'criticalInjury' && entry.headDamageMultiplier
        ? String(entry.headDamageMultiplier)
        : '',
    conditionalPenalty:
      entry?.category === 'criticalInjury' && entry.conditionalPenalty
        ? String(entry.conditionalPenalty.value)
        : '',
    conditionalCondition:
      entry?.category === 'criticalInjury' && entry.conditionalPenalty
        ? entry.conditionalPenalty.condition
        : '',
    deathSavePenalty:
      entry?.category === 'criticalInjury' && entry.deathSavePenalty
        ? String(entry.deathSavePenalty)
        : '',
    movePenalty:
      entry?.category === 'criticalInjury' && entry.movePenalty ? String(entry.movePenalty) : '',
    actionPenalty:
      entry?.category === 'criticalInjury' && entry.actionPenalty
        ? String(entry.actionPenalty)
        : '',
    noActionNextTurn:
      entry?.category === 'criticalInjury' ? Boolean(entry.noActionNextTurn) : false,
    noMoveAfterRun: entry?.category === 'criticalInjury' ? Boolean(entry.noMoveAfterRun) : false,
    dotAfterRun: entry?.category === 'criticalInjury' ? Boolean(entry.dotAfterRun) : false,
    noDodge: entry?.category === 'criticalInjury' ? Boolean(entry.noDodge) : false,
    vehicleKind: entry?.category === 'vehicle' ? entry.vehicleKind : 'car',
    vehicleHp: numberField(entry?.category === 'vehicle' ? entry.hp : undefined),
    vehicleSeats: numberField(entry?.category === 'vehicle' ? entry.seats : undefined),
    vehicleMove: numberField(entry?.category === 'vehicle' ? entry.move : undefined),
    vehicleSpeed: numberField(entry?.category === 'vehicle' ? entry.speedKmh : undefined),
    vehicleMotoLevel: numberField(entry?.category === 'vehicle' ? entry.motoLevel : undefined),
    vehicleUpgradeId:
      entry?.category === 'vehicleUpgrade' ? entry.upgradeId : CPRED_VEHICLE_UPGRADES[0]!.id,
  };
}

/**
 * A comma-separated list of ids as typed by the GM (stage 16h). Trimmed and
 * emptied of blanks; the server's validator is what refuses a malformed one, so
 * a typo comes back as a named issue rather than being silently dropped here.
 */
function idList(value: string): string[] {
  return value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/** Pola formularza z zapisanego efektu systemu obronnego (etap 26f). */
function defenseEffectFields(
  effects: CpredNetDefenseEffects | undefined,
): Pick<
  EditorForm,
  | 'zoneWhen'
  | 'zoneCheckSkillId'
  | 'zoneCheckSkillLabel'
  | 'zoneCheckStatId'
  | 'zoneCheckDv'
  | 'zoneCheckBiological'
  | 'zoneAwareOnly'
  | 'zoneDamage'
  | 'zoneDirect'
  | 'zoneNoAblation'
  | 'zoneStatuses'
  | 'zoneInjuries'
  | 'zoneDurationS'
  | 'zoneNoBonusDamage'
  | 'zoneMoveDrain'
  | 'zoneRepeats'
  | 'zoneFires'
  | 'zoneArea'
  | 'zoneDrainEndsWithSystem'
> {
  return {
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

/** Puste pole formularza dla nieobecnej liczby — „PW: brak" to nie „PW 0". */
function numberField(value: number | undefined): string {
  return value === undefined ? '' : String(value);
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function fromForm(form: EditorForm, existingId: string | undefined): Record<string, unknown> {
  const base: Record<string, unknown> = {
    ...(existingId ? { id: existingId } : {}),
    category: form.category,
    name: form.name,
    description: form.description || undefined,
    cost: numberOrUndefined(form.cost) ?? null,
    costCategory: form.costCategory || undefined,
    custom: true,
  };
  if (form.category === 'weapon') {
    return {
      ...base,
      weaponTypeId: form.weaponTypeId || null,
      quality: form.quality,
      icon: form.weaponIcon || undefined,
      damage: form.damage || undefined,
      rof: numberOrUndefined(form.rof),
      magazine: numberOrUndefined(form.magazine),
      features: form.features
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    };
  }
  if (form.category === 'ammo') {
    const ignite = numberOrUndefined(form.ammoIgniteDamage);
    const spreadDv = numberOrUndefined(form.ammoSpreadDv);
    const checkDv = numberOrUndefined(form.ammoCheckDv);
    const failDuration = numberOrUndefined(form.ammoFailDurationS);
    const smokeSide = numberOrUndefined(form.ammoSmokeSide);
    const smartBonus = numberOrUndefined(form.ammoSmartBonus);
    return {
      ...base,
      patterns: form.ammoPatterns,
      ablationBonus: numberOrUndefined(form.ablationBonus),
      noAblation: form.ammoNoAblation,
      noCriticalInjury: form.ammoNoCritical,
      nonLethal: form.ammoNonLethal,
      noAim: form.ammoNoAim,
      // Burning is the only status ammunition sets in this stage, so the editor
      // offers the number rather than a free-text status id nobody could guess.
      ...(ignite ? { ignites: { statusId: CPRED_ON_FIRE_STATUS_ID, damage: ignite } } : {}),
      ...(spreadDv
        ? {
            spread: {
              dv: spreadDv,
              damage: form.ammoSpreadDamage,
              coneRangeM: numberOrUndefined(form.ammoSpreadRange) ?? CPRED_CONE_RANGE_M,
            },
          }
        : {}),
      // Stage 16h. The DV is what decides whether there is a check at all — a
      // row with a skill and no DV is half-typed, and the validator says so.
      noDamage: form.ammoNoDamage,
      ...(checkDv
        ? {
            check: {
              skillId: form.ammoCheckSkillId.trim(),
              ...(form.ammoCheckSkillLabel.trim()
                ? { skillLabel: form.ammoCheckSkillLabel.trim() }
                : {}),
              ...(form.ammoCheckStatId.trim() ? { statId: form.ammoCheckStatId.trim() } : {}),
              dv: checkDv,
              biologicalOnly: form.ammoCheckBiological,
              failure: {
                ...(form.ammoFailDamage.trim() ? { damage: form.ammoFailDamage.trim() } : {}),
                ...(idList(form.ammoFailStatuses).length > 0
                  ? { statuses: idList(form.ammoFailStatuses) }
                  : {}),
                ...(idList(form.ammoFailInjuries).length > 0
                  ? { injuries: idList(form.ammoFailInjuries) }
                  : {}),
                ...(failDuration ? { durationS: failDuration } : {}),
              },
            },
          }
        : {}),
      ...(smokeSide
        ? {
            smoke: {
              sideM: smokeSide,
              penalty: numberOrUndefined(form.ammoSmokePenalty) ?? CPRED_SMOKE_PENALTY,
            },
          }
        : {}),
      ...(smartBonus !== undefined
        ? {
            smart: {
              maxMiss: numberOrUndefined(form.ammoSmartMaxMiss) ?? 4,
              bonus: smartBonus,
              ...(form.ammoSmartRequires.trim() ? { requires: form.ammoSmartRequires.trim() } : {}),
            },
          }
        : {}),
    };
  }
  if (form.category === 'armor') {
    return {
      ...base,
      sp: numberOrUndefined(form.sp) ?? Number.NaN,
      penalty: numberOrUndefined(form.penalty),
      locations: form.locations,
    };
  }
  if (form.category === 'cyberware') {
    return {
      ...base,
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
  if (form.category === 'program') {
    return {
      ...base,
      programClass: form.programClass,
      target: form.programTarget || undefined,
      blackIce: form.programBlackIce,
      atk: numberOrUndefined(form.programAtk) ?? 0,
      def: numberOrUndefined(form.programDef) ?? 0,
      rez: numberOrUndefined(form.programRez) ?? 0,
      per: numberOrUndefined(form.programPer),
      speed: numberOrUndefined(form.programSpeed),
      icon: form.programIcon || undefined,
      effects: buildProgramEffects(form),
    };
  }
  if (form.category === 'netDefense') {
    // Demon i system obronny mają rozłączne kolumny (26d), więc wysyłane są
    // rozłączne pola — inaczej kamera przyjechałaby z „Interfejs 0", co jest
    // liczbą, a nie pustym miejscem w tabeli.
    if (form.defenseKind === 'demon') {
      return {
        ...base,
        defenseKind: 'demon',
        rez: numberOrUndefined(form.programRez) ?? 0,
        interfaceRank: numberOrUndefined(form.demonInterface) ?? 0,
        netActions: numberOrUndefined(form.demonActions) ?? 0,
        combatValue: numberOrUndefined(form.demonCombat) ?? 0,
        icon: form.programIcon || undefined,
      };
    }
    return {
      ...base,
      defenseKind: form.defenseKind,
      combatValue: numberOrUndefined(form.demonCombat),
      disableDv: numberOrUndefined(form.defenseDisableDv),
      disableMinutes: numberOrUndefined(form.defenseMinutes),
      hp: numberOrUndefined(form.defenseHp),
      move: numberOrUndefined(form.defenseMove),
      spotDv: numberOrUndefined(form.defenseSpotDv),
      trigger: form.defenseTrigger || undefined,
      effects: buildDefenseEffects(form),
      icon: form.programIcon || undefined,
    };
  }
  if (form.category === 'gear') {
    return {
      ...base,
      deckSlots: numberOrUndefined(form.deckSlots),
      deckSlotCost: numberOrUndefined(form.deckSlotCost),
      electronics: form.electronics || undefined,
    };
  }
  if (form.category === 'vehicle') {
    return {
      ...base,
      vehicleKind: form.vehicleKind,
      hp: numberOrUndefined(form.vehicleHp),
      seats: numberOrUndefined(form.vehicleSeats),
      move: numberOrUndefined(form.vehicleMove),
      speedKmh: numberOrUndefined(form.vehicleSpeed),
      motoLevel: numberOrUndefined(form.vehicleMotoLevel),
    };
  }
  if (form.category === 'vehicleUpgrade') {
    return { ...base, upgradeId: form.vehicleUpgradeId };
  }
  if (form.category === 'criticalInjury') {
    return {
      ...base,
      table: form.injuryTable,
      roll: numberOrUndefined(form.injuryRoll) ?? Number.NaN,
      quickFix: form.quickFix || undefined,
      treatment: form.treatment || undefined,
      deathSavePenalty: numberOrUndefined(form.deathSavePenalty),
      movePenalty: numberOrUndefined(form.movePenalty),
      actionPenalty: numberOrUndefined(form.actionPenalty),
      // Cztery haki tury z 14e; `undefined` zamiast `false`, żeby wpis bez nich
      // wyglądał w bazie jak drukowany, a nie jak czterokrotnie zaprzeczony.
      noActionNextTurn: form.noActionNextTurn || undefined,
      noMoveAfterRun: form.noMoveAfterRun || undefined,
      dotAfterRun: form.dotAfterRun || undefined,
      noDodge: form.noDodge || undefined,
      headDamageMultiplier: numberOrUndefined(form.headDamageMultiplier),
      // Obie połowy albo żadna — sama liczba to `actionPenalty`, sam warunek
      // nie mówi nic ponad to, co już stoi w opisie efektu.
      conditionalPenalty:
        numberOrUndefined(form.conditionalPenalty) !== undefined && form.conditionalCondition.trim()
          ? {
              value: numberOrUndefined(form.conditionalPenalty)!,
              condition: form.conditionalCondition.trim(),
            }
          : undefined,
    };
  }
  return base;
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
