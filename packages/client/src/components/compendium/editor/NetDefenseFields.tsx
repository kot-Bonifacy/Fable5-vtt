import {
  NET_DEFENSE_KINDS,
  NET_DEFENSE_TRIGGERS,
  NET_DEFENSE_TRIGGER_LABELS,
  NET_DEFENSE_KIND_LABELS,
} from '@vtt/shared';
import type { EditorFieldsProps } from './form.js';

export function NetDefenseFields({ form, patch }: EditorFieldsProps) {
  return (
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
  );
}
