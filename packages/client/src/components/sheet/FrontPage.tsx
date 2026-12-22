import { useMemo, useState } from 'react';
import {
  type CpredCharacterData,
  ROLE_GM,
  CPRED_COMBAT_AWARENESS_ABILITY,
  cpredRoleAbilityRank,
  cpredRoleChores,
  CPRED_BACKUP_ABILITY,
  CPRED_CHARISMA_ABILITY,
  CPRED_CREDIBILITY_ABILITY,
  CPRED_FABRICATION_ABILITY,
  CPRED_MEDICINE_ABILITY,
  CPRED_MOTO_ABILITY,
  CPRED_OPERATOR_ABILITY,
  CPRED_TEAMWORK_ABILITY,
} from '@vtt/shared';
import { CombatAwarenessPanel } from '../CombatAwarenessPanel.js';
import { SpecialtyPanel } from '../SpecialtyPanel.js';
import { BackupPanel } from '../BackupPanel.js';
import { TeamPanel } from '../TeamPanel.js';
import { CharismaPanel } from '../CharismaPanel.js';
import { OperatorPanel } from '../OperatorPanel.js';
import { MotoPanel } from '../MotoPanel.js';
import { CredibilityPanel } from '../CredibilityPanel.js';
import { setCharacterPlayReady } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { RoleChoresList } from '../RoleChores.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';
import { useStartRoll } from './start-roll.js';
import { IdentityColumn } from './IdentityColumn.js';
import { StatColumn } from './StatColumn.js';
import { SkillColumns } from './SkillColumns.js';

/**
 * Strona pierwsza karty — układ oficjalnego arkusza CP RED (etap 27a + 27b).
 *
 * Trzy kolumny wydruku, od lewej: tożsamość (portret, ksywa, rola, zdolność,
 * notatki, pule, rany krytyczne, uzależnienia), pionowa kolumna dziesięciu cech
 * i umiejętności rozłożone na trzy kolumny. Pas „Broń i pancerz", który wydruk
 * kładzie pod nimi, od 22.10.2026 stoi w „Ekwipunku" (decyzja MG). Wszystko, co
 * karta umiała wcześniej — rzut z cechy, Test
 * Przeżywalności, ostrzeżenie o cyberpsychozie — siedzi dalej w tych samych
 * miejscach, tylko ubrane w papier.
 */
export function FrontPage({
  character,
  data,
  saveData,
  saveName,
  setIssues,
}: TabProps & {
  character: CharacterSheetView;
  saveName: (value: string) => void;
  setIssues: (updater: (current: Record<string, string>) => Record<string, string>) => void;
}) {
  const { startRoll, mayAsk } = useStartRoll(character, data);

  return (
    <div className="sheet-page">
      <ReadinessStrip character={character} data={data} />
      <IdentityColumn
        character={character}
        data={data}
        saveData={saveData}
        saveName={saveName}
        setIssues={setIssues}
      />
      <StatColumn data={data} saveData={saveData} startRoll={startRoll} mayAsk={mayAsk} />
      <SkillColumns data={data} saveData={saveData} startRoll={startRoll} mayAsk={mayAsk} />
      <RoleAbilityStrip character={character} data={data} saveData={saveData} />
    </div>
  );
}

/**
 * Pas „Po kreatorze zostało" na górze strony pierwszej (naprawa 3c).
 *
 * Dwie rzeczy, które do 3c nie miały na karcie żadnego miejsca: czynności
 * wynikające z Roli (kreator stawia rangę Zdolności na 4 i na tym kończy —
 * punkty Zmysłu Walki, zespół, Tabor i cyberdek zostają) oraz to, czy MG już
 * przyjął tę postać do gry.
 *
 * Pas znika sam, gdy nie ma czego powiedzieć — a to jest stan każdej karty
 * poza świeżą i poza sześcioma Rolami, które niczego nie rozdzielają. Napis
 * o gotowości pokazuje się wyłącznie postaci, która na MG czeka: gotowa karta
 * nie nosi plakietki „wszystko w porządku".
 */
function ReadinessStrip({
  character,
  data,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [busy, setBusy] = useState(false);
  const chores = useMemo(() => cpredRoleChores(data, registry), [data, registry]);
  const waiting = !character.playReady;
  if (chores.length === 0 && !waiting) return null;

  async function setReady(ready: boolean) {
    setBusy(true);
    await setCharacterPlayReady(character.id, ready);
    setBusy(false);
  }

  return (
    <section className="cp-strip cp-readiness" aria-label="Po kreatorze zostało">
      <h3 className="cp-section">Po kreatorze zostało</h3>
      {waiting && (
        <p className="cp-readiness-state">
          <strong>Czeka na MG.</strong>{' '}
          {isGm
            ? 'Przejrzyj kartę i przyjmij postać do gry — dopiero wtedy gracz może z niej korzystać, a żeton z kreatora staje na aktywnej scenie.'
            : 'Do zatwierdzenia przez MG karta jest tylko do podglądu: rzuty, zapisy i zakupy ruszą po przyjęciu do gry, a żeton stanie wtedy na mapie.'}
        </p>
      )}
      {chores.length > 0 ? (
        <RoleChoresList chores={chores} characterId={character.id} />
      ) : (
        <p className="cp-readiness-state">Rola nie zostawia nic do uzupełnienia.</p>
      )}
      {isGm && (
        <button
          type="button"
          className={`small-button${waiting ? ' small-button--primary' : ''}`}
          disabled={busy}
          onClick={() => void setReady(waiting)}
        >
          {waiting ? 'Przyjmij do gry' : 'Cofnij gotowość'}
        </button>
      )}
    </section>
  );
}

/**
 * Zdolności, które mają w karcie **własny panel**, a nie samą rangę.
 *
 * Lista istnieje po to, żeby pas umiał odpowiedzieć „nie mam czego pokazać"
 * jednym warunkiem, zamiast dziewięciu — a dziesiąty panel dopisuje się w tym
 * jednym miejscu i w gałęzi niżej.
 */
const ROLE_ABILITY_PANEL_IDS = [
  CPRED_COMBAT_AWARENESS_ABILITY,
  CPRED_MEDICINE_ABILITY,
  CPRED_FABRICATION_ABILITY,
  CPRED_BACKUP_ABILITY,
  CPRED_TEAMWORK_ABILITY,
  CPRED_CHARISMA_ABILITY,
  CPRED_OPERATOR_ABILITY,
  CPRED_MOTO_ABILITY,
  CPRED_CREDIBILITY_ABILITY,
] as const;

/**
 * Pas „Zdolność Specjalna" pod trzema kolumnami strony pierwszej (06.09.2026).
 *
 * Dziewięć paneli Ról z etapów 30a–30d mieszkało do tej sesji **w kolumnie
 * tożsamości**, obok portretu i notatek. Kolumna ma 15 rem i rozciągnąć się nie
 * da (umowa z 30a), a Efekt Charyzmy czy Medycyna Medyka to proza plus trzy
 * progi z przyciskami — więc kolumna rosła dwa razy wyżej od Cech i Umiejętności,
 * a pół strony pierwszej było białą plamą. Wiersz „Zdolność Specjalna" z rangą
 * **zostaje** w kolumnie, bo tak jest na wydruku; przenosi się wyłącznie to, co
 * podręcznik drukuje osobno — rozwinięcie Zdolności.
 *
 * Pas idzie przez całą szerokość siatki, dokładnie tak, jak „Broń i pancerz"
 * z etapu 27b, i znika bez śladu, gdy Rola nie ma czego w nim postawić (osiem
 * z dziewięciu Ról ma samą rangę).
 */
function RoleAbilityStrip({ character, data }: TabProps & { character: CharacterSheetView }) {
  const registry = useCharacterStore((s) => s.registry);
  const role = registry.roles.find((r) => r.id === data.roleId) ?? null;
  const panels = ROLE_ABILITY_PANEL_IDS.filter(
    (ability) => cpredRoleAbilityRank(data, registry, ability) !== null,
  );
  if (panels.length === 0) return null;

  return (
    <div className="cp-strip cp-role-strip">
      <h3 className="cp-section">Zdolność Specjalna{role ? ` — ${role.ability}` : ''}</h3>
      <div className="cp-role-cards">
        {/* Etap 30a: jedyna Zdolność Specjalna, której punkty się rozdziela —
            reszta Ról ma samą rangę. Panel siedzi pod wierszem Zdolności, bo
            to jej rozwinięcie, a nie osobna część karty. */}
        {cpredRoleAbilityRank(data, registry, CPRED_COMBAT_AWARENESS_ABILITY) !== null && (
          <div className="cp-ability-card" data-sheet-panel="combat-awareness">
            <CombatAwarenessPanel characterId={character.id} />
          </div>
        )}
        {/* Etap 30b: dwie kolejne Zdolności, których punkty się rozdziela —
            Medycyna Medyka i Twórca Technika. Stoją w tym samym miejscu, co
            panel Solo, bo to ta sama część karty: rozwinięcie wiersza wyżej. */}
        {cpredRoleAbilityRank(data, registry, CPRED_MEDICINE_ABILITY) !== null && (
          <div className="cp-ability-card" data-sheet-panel="medicine">
            <SpecialtyPanel characterId={character.id} ability="medicine" />
          </div>
        )}
        {cpredRoleAbilityRank(data, registry, CPRED_FABRICATION_ABILITY) !== null && (
          <div className="cp-ability-card" data-sheet-panel="fabrication">
            <SpecialtyPanel characterId={character.id} ability="fabrication" />
          </div>
        )}
        {/* Etap 30c: dwie Zdolności, które stawiają na mapie cudzych ludzi —
            Wsparcie Stróża Prawa i zespół Korpo. Stoją w tym samym miejscu, co
            trzy panele wyżej, bo to nadal rozwinięcie wiersza Zdolności. */}
        {cpredRoleAbilityRank(data, registry, CPRED_BACKUP_ABILITY) !== null && (
          <div className="cp-ability-card">
            <BackupPanel characterId={character.id} />
          </div>
        )}
        {cpredRoleAbilityRank(data, registry, CPRED_TEAMWORK_ABILITY) !== null && (
          <div className="cp-ability-card" data-sheet-panel="team">
            <TeamPanel characterId={character.id} />
          </div>
        )}
        {/* Etap 30d: cztery ostatnie Zdolności — Rockera, Fixera, Nomady
            i Media. Żadna nie dotyka walki, więc żadna nie ma domu w pasku
            akcji: stoją tylko tutaj, pod wierszem Zdolności, jak sześć
            wcześniejszych. */}
        {cpredRoleAbilityRank(data, registry, CPRED_CHARISMA_ABILITY) !== null && (
          <div className="cp-ability-card">
            <CharismaPanel characterId={character.id} />
          </div>
        )}
        {cpredRoleAbilityRank(data, registry, CPRED_OPERATOR_ABILITY) !== null && (
          <div className="cp-ability-card">
            <OperatorPanel characterId={character.id} />
          </div>
        )}
        {cpredRoleAbilityRank(data, registry, CPRED_MOTO_ABILITY) !== null && (
          <div className="cp-ability-card" data-sheet-panel="fleet">
            <MotoPanel characterId={character.id} />
          </div>
        )}
        {cpredRoleAbilityRank(data, registry, CPRED_CREDIBILITY_ABILITY) !== null && (
          <div className="cp-ability-card">
            <CredibilityPanel characterId={character.id} />
          </div>
        )}
      </div>
    </div>
  );
}
