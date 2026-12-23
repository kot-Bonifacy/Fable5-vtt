import {
  CPRED_AMMO_PATTERNS,
  CPRED_AMMO_PATTERN_LABELS,
  CPRED_CONE_RANGE_M,
  CPRED_SMOKE_PENALTY,
} from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function AmmoFields({ form, patch }: EditorFieldsProps) {
  return (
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
  );
}
