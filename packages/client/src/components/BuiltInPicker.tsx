import type { CpredChromeBuiltIn, CpredChromeBuiltInKind } from '@vtt/shared';

/**
 * Co Medyk wbuduje w rękę (etap 79e2, G3a i REK-03 — decyzje MG z 05.12):
 * broń z Wyposażenia przy Wysuwanej broni białej / dystansowej albo dek przy
 * Cyberdeku. Wybór jest obowiązkowy i stoi **przed zapłatą**, jak Umiejętność
 * czipu (`ChipSkillPicker`).
 */
const LABELS: Record<CpredChromeBuiltInKind, string> = {
  melee: 'Broń w rękę',
  ranged: 'Broń w rękę',
  deck: 'Dek w rękę',
};

const HINTS: Record<CpredChromeBuiltInKind, string> = {
  melee:
    'Jednoręczna broń biała z Wyposażenia wchodzi w cyberrękę: wysuwa się bez Akcji, jest ukryta. Po wyjęciu wszczepu wraca do Wyposażenia.',
  ranged:
    'Jednoręczna broń dystansowa z Wyposażenia wchodzi w cyberrękę razem z dodatkami (na stałe): wysuwa się bez Akcji, jest ukryta. Po wyjęciu wszczepu wraca do Wyposażenia.',
  deck: 'Dek wchodzi w cyberrękę na stałe (z Programami w gniazdach) i dostaje gniazdo więcej. Wyjęcie Cyberdeku niszczy dek — Programy wracają do Wyposażenia.',
};

/** Jedyna opcja wybiera się sama. */
export function defaultBuiltIn(builtIn: CpredChromeBuiltIn | undefined): string {
  return builtIn?.options.length === 1 ? builtIn.options[0]!.id : '';
}

export function BuiltInPicker({
  builtIn,
  value,
  onChange,
  disabled = false,
}: {
  builtIn: CpredChromeBuiltIn;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="chip-skill-picker">
      {LABELS[builtIn.kind]}
      <select
        value={value}
        disabled={disabled}
        aria-label={LABELS[builtIn.kind]}
        title={HINTS[builtIn.kind]}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">— wybierz —</option>
        {builtIn.options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
