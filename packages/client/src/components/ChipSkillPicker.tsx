import type { CpredGearRow } from '@vtt/shared';
import { useCharacterStore } from '../stores/characterStore.js';

/**
 * Umiejętność Czipu Umiejętności wybierana **przed zapłatą** (etap 79d2, B8,
 * #95 — decyzja MG z 04.12): w oknie Medyka i przy „Włóż z Wyposażenia”.
 * Do 79d2 czip wchodził bez Umiejętności, a wybór siedział w panelu szczegółów
 * na sylwetce — gracz płacił UC za czip, który nic nie robił.
 *
 * `recorded` — Umiejętności nagrane na czipach z Wyposażenia (wyjętych
 * wcześniej): stoją na górze listy. Bez pustego czipu (`blank: false`) lista
 * ma wyłącznie je — nagranego czipu nie przegrywa się w plecaku.
 */
export interface ChipSkillChoice {
  recorded: readonly string[];
  blank: boolean;
}

/** Czipy tego wpisu w Wyposażeniu: nagrane Umiejętności i czy jest pusty. */
export function chipSkillsInGear(gear: readonly CpredGearRow[], entryId: string): ChipSkillChoice {
  const recorded: string[] = [];
  let blank = false;
  for (const row of gear) {
    if (row.compendiumId !== entryId || row.ammo || row.qty <= 0) continue;
    if (!row.skillId) blank = true;
    else if (!recorded.includes(row.skillId)) recorded.push(row.skillId);
  }
  return { recorded, blank };
}

/** Umiejętność, którą okno wybiera samo: jedyna nagrana, gdy pustego czipu nie ma. */
export function defaultChipSkill(choice: ChipSkillChoice): string {
  return !choice.blank && choice.recorded.length === 1 ? choice.recorded[0]! : '';
}

export function ChipSkillPicker({
  choice,
  value,
  onChange,
  disabled = false,
}: {
  choice: ChipSkillChoice;
  value: string;
  onChange: (skillId: string) => void;
  disabled?: boolean;
}) {
  const skills = useCharacterStore((s) => s.registry.skills);
  const nameOf = (id: string) => skills.find((skill) => skill.id === id)?.name ?? id;
  const rest = choice.blank ? skills.filter((skill) => !choice.recorded.includes(skill.id)) : [];
  return (
    <label className="chip-skill-picker">
      Umiejętność czipu
      <select
        value={value}
        disabled={disabled}
        aria-label="Umiejętność czipu"
        title="Czip daje tę Umiejętność na poziomie 3 (chyba że wyuczona jest wyższa). Wybór jest przed zapłatą."
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">— wybierz —</option>
        {choice.recorded.map((id) => (
          <option key={id} value={id}>
            {nameOf(id)} (nagrany czip)
          </option>
        ))}
        {rest.map((skill) => (
          <option key={skill.id} value={skill.id}>
            {skill.name}
          </option>
        ))}
      </select>
    </label>
  );
}
