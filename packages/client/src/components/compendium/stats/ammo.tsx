import type { AmmoEntry } from '@vtt/shared';
import { CPRED_AMMO_PATTERN_LABELS, criticalInjuryNames, describeAmmoFailure } from '@vtt/shared';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import { useTokenStore } from '../../../stores/tokenStore.js';
import { Stat } from './Stat.js';

export function AmmoStats({ entry }: { entry: AmmoEntry }) {
  const entriesById = useCompendiumStore((s) => s.entries);
  const statusRegistry = useTokenStore((s) => s.statuses);
  return (
    <>
      <Stat
        label="Pasuje do"
        value={entry.patterns.map((id) => CPRED_AMMO_PATTERN_LABELS[id]).join(', ')}
        hint="Rodzaje naboi, w których ta amunicja jest produkowana — broń musi je komorować."
      />
      {entry.ablationBonus ? (
        <Stat
          label="Uszkodzenie pancerza"
          value={`−${1 + entry.ablationBonus} OB`}
          hint="Zwykły nabój zdejmuje 1 punkt OB; ten zdejmuje więcej."
        />
      ) : null}
      {entry.spread ? (
        <Stat
          label="Stożek"
          value={`${entry.spread.coneRangeM} m · PT ${entry.spread.dv} · ${entry.spread.damage}`}
          hint="Jeden test trafienia przeciw stałemu PT; obrażenia dostają wszyscy w stożku."
        />
      ) : null}
      {entry.ignites ? (
        <Stat
          label="Podpalenie"
          value={`${entry.ignites.damage} obr./turę`}
          hint="Cel płonie, dopóki nie ugasi ognia Akcją. Efekty się nie kumulują."
        />
      ) : null}
      {entry.nonLethal ? (
        <Stat
          label="Obezwładniająca"
          value="cel zostaje na 1 PW"
          hint="Nie zbija celu, który miał więcej niż 1 PW, poniżej 1 PW."
        />
      ) : null}
      {entry.noCriticalInjury ? <Stat label="Rany krytyczne" value="nie powoduje" /> : null}
      {entry.noAblation ? <Stat label="Pancerz celu" value="nie ulega uszkodzeniu" /> : null}
      {entry.noAim ? <Stat label="Celowanie" value="niedostępne" /> : null}
      {/* Stage 16h — the half of the table that hurts nobody directly. */}
      {entry.noDamage ? (
        <Stat
          label="Obrażenia"
          value="nie zadaje"
          hint="Zamiast rzutu na obrażenia trafiony zdaje test albo dostaje efekt obszarowy."
        />
      ) : null}
      {entry.check ? (
        <Stat
          label="Wymuszony test"
          value={`${entry.check.skillLabel ?? entry.check.skillId} · PT ${entry.check.dv}`}
          hint={`Porażka: ${describeAmmoFailure(entry.check.failure, {
            // Nazwy, nie id — karta wpisu mówi „Powalony · Uraz oka",
            // a nie „prone · injury.head-uraz-oka" (błąd #6).
            statuses: (entry.check.failure.statuses ?? []).map(
              (id) => statusRegistry.find((status) => status.id === id)?.name ?? id,
            ),
            injuries: criticalInjuryNames(
              Object.values(entriesById),
              entry.check.failure.injuries ?? [],
            ),
          })}${entry.check.biologicalOnly ? ' · tylko cele biologiczne' : ''}`}
        />
      ) : null}
      {entry.smoke ? (
        <Stat
          label="Dym"
          value={`${entry.smoke.sideM}×${entry.smoke.sideM} m · ${entry.smoke.penalty} do testów`}
          hint="Kwadrat na mapie; każdy test wykonywany w dymie dostaje tę karę. Podręcznik nie mówi, kiedy dym opada — rozwiewa go MG."
        />
      ) : null}
      {entry.smart ? (
        <Stat
          label="Poprawka po pudle"
          value={`chybienie ≤ ${entry.smart.maxMiss} → 1k10 + ${entry.smart.bonus}`}
          hint={
            entry.smart.requires
              ? `Wymaga cyborgizacji „${entry.smart.requires}" — VTT tego nie sprawdza (etap 23).`
              : 'Drugi rzut przeciw temu samemu PT.'
          }
        />
      ) : null}
    </>
  );
}
