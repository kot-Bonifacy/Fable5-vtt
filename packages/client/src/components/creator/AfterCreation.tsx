import { useMemo } from 'react';
import type { CpredCharacterData, CpredCreationData, CpredCreationDraft } from '@vtt/shared';
import { cpredRoleChores, creationLeftOutside, creationRoleKit } from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { RoleChoresList } from '../RoleChores.js';

/**
 * „Po utworzeniu postaci" (naprawa 3a, przepisane 10.10) — the deliberate gaps
 * of 25c from one shared list, said as what comes next, so the gear step, the
 * summary and the last screen cannot say three different things. In the gear
 * step (`compact`) it sits small under the basket and skips the Role's chrome,
 * which the gratis list right above already names.
 */
export function CreatorLeftOutside({
  draft,
  data,
  compact = false,
}: {
  draft: Pick<CpredCreationDraft, 'method' | 'roleId' | 'kitChoice' | 'kitPicks'>;
  data: CpredCreationData;
  compact?: boolean;
}) {
  const entriesById = useCompendiumStore((s) => s.entries);
  const lines = creationLeftOutside(
    draft,
    creationRoleKit(draft, data, (entryId) => entriesById[entryId]),
  ).filter((line) => !compact || line.id !== 'kit');
  const list = (
    <ul className={`creator-outside-list${compact ? ' creator-hint' : ''}`}>
      {lines.map((line) => (
        <li key={line.id}>
          <strong>{line.title}.</strong> {line.text}
        </li>
      ))}
    </ul>
  );
  if (!compact) return list;
  return (
    <section className="creator-summary-section" aria-label="Po utworzeniu postaci">
      <h4>Po utworzeniu postaci</h4>
      {list}
    </section>
  );
}

/**
 * Czynności, które zostaną po kreatorze (naprawa 3c).
 *
 * Kreator ustawia rangę Zdolności Specjalnej na 4 i tam kończy: punktów Zmysłu
 * Walki nie rozdziela, zespołu Korpo nie obsadza, Taboru Nomady nie wybiera,
 * a Netrunner wychodzi bez wskazanego deku. Do 3c nie mówił o tym nic — MG
 * zgłosił w audycie (A10), że „Rola na randze 4" wygląda na skończoną
 * konfigurację.
 *
 * Sekcja stoi dwa razy: w podsumowaniu jako zapowiedź (`upcoming` — postaci
 * jeszcze nie ma, więc nie ma dokąd prowadzić) i na ekranie końcowym z
 * „Przejdź” do właściwego panelu karty. Liczy ją ta sama `cpredRoleChores`,
 * którą czyta karta i lista MG, z tej samej karty, którą zapisze serwer.
 */
export function CreatorRoleChores({
  sheet,
  characterId,
  upcoming = false,
  waiting = false,
  onGo,
}: {
  sheet: CpredCharacterData;
  characterId?: string;
  upcoming?: boolean;
  /**
   * Karta czeka na „Przyjmij do gry” (#59, T8b): jest tylko do podglądu, więc
   * „Przejdź” prowadziło do wyłączonych przycisków bez słowa wyjaśnienia.
   */
  waiting?: boolean;
  onGo?: () => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const chores = useMemo(() => cpredRoleChores(sheet, registry), [sheet, registry]);
  if (chores.length === 0) return null;

  return (
    <section className="creator-summary-section" aria-label="Co zostanie po kreatorze">
      <h4>{upcoming ? 'Co zostanie do zrobienia' : 'Co zostało do zrobienia'}</h4>
      <p className="creator-hint">
        {upcoming
          ? 'Kreator ustawia Zdolność Specjalną na poziom 4, ale jej wyborów za ciebie nie dokonuje. Te decyzje podejmiesz na karcie po utworzeniu postaci.'
          : waiting
            ? 'Te decyzje podejmiesz na karcie, gdy MG przyjmie postać do gry — do tego czasu karta jest tylko do podglądu.'
            : 'Te decyzje podejmuje się na karcie — nic nie przepada i nic nie blokuje gry.'}
      </p>
      <RoleChoresList chores={chores} characterId={waiting ? undefined : characterId} onGo={onGo} />
    </section>
  );
}
