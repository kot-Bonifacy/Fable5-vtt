import type { CompendiumEntry } from '@vtt/shared';
import { cpredBladeToxinOfRow, cpredDrugOfRow } from '@vtt/shared';
import { Stat } from './Stat.js';

/** Co robi narkotyk albo fiolka trucizny — to samo, co liczy karta przy „Zażyj”. */
export function ChemStats({ entry }: { entry: CompendiumEntry }) {
  const row = { name: entry.name, compendiumId: entry.id };
  const drug = cpredDrugOfRow(row);
  if (drug) {
    return (
      <>
        <Stat label="Działanie" value={drug.effect} wide />
        <Stat label="Czas działania" value={chemSpanLabel(drug.durationS)} />
        {drug.narrative ? <Stat label="Przy stole" value={drug.narrative} wide /> : null}
        <Stat
          label="Uzależnienie"
          value={
            drug.addiction
              ? `PT ${drug.addiction.dv} — ${drug.addiction.effect}`
              : 'nie uzależnia (zasada domowa)'
          }
          hint="Po końcu działania: SW + Odporność na tortury/narkotyki + 1k10."
          wide
        />
      </>
    );
  }
  const toxin = cpredBladeToxinOfRow(row);
  if (!toxin) return null;
  return (
    <>
      <Stat
        label="Na ostrze"
        value={`${chemSpanLabel(toxin.durationS)} — trafiony rzuca ${toxin.check.skillLabel} PT ${toxin.check.dv}, porażka: ${toxin.check.failure.damage ?? '—'} obrażeń`}
        hint="Fiolkę nakłada się na lekką broń białą z karty."
        wide
      />
    </>
  );
}

function chemSpanLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return '1 godzina';
  const few = hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 12 || hours % 100 > 14);
  return `${hours} ${few ? 'godziny' : 'godzin'}`;
}
