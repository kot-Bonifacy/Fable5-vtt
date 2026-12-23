import type { CriticalInjuryEntry } from '@vtt/shared';
import { CRITICAL_INJURY_TABLE_LABELS } from '@vtt/shared';
import { Stat } from './Stat.js';

export function CriticalInjuryStats({ entry }: { entry: CriticalInjuryEntry }) {
  return (
    <>
      <Stat
        label="Tabela"
        value={CRITICAL_INJURY_TABLE_LABELS[entry.table]}
        hint="Trafienie w korpus albo w głowę (strzał celowany)."
      />
      <Stat label="Wynik 2k6" value={String(entry.roll)} hint="Rzut, przy którym wypada ta rana." />
      {entry.quickFix ? (
        <Stat label="Łatanie" value={entry.quickFix} hint="Znosi efekt rany do końca dnia." />
      ) : null}
      {entry.treatment ? (
        <Stat label="Leczenie" value={entry.treatment} hint="Usuwa ranę na stałe." />
      ) : null}
      {entry.deathSavePenalty ? (
        <Stat
          label="Test Przeżywalności"
          value={`+${entry.deathSavePenalty} do trudności`}
          hint="Rana podnosi podstawową trudność Testu Przeżywalności."
        />
      ) : null}
    </>
  );
}
