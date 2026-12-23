import type { ProgramEntry, NetDefenseEntry } from '@vtt/shared';
import {
  NET_DEFENSE_KIND_LABELS,
  describeNetDefenseEffects,
  netDefenseActs,
  NET_PROGRAM_CLASS_LABELS,
  NET_PROGRAM_TARGET_LABELS,
  describeNetProgramEffects,
  netProgramSlots,
} from '@vtt/shared';
import { Stat } from './Stat.js';

export function ProgramStats({ entry }: { entry: ProgramEntry }) {
  return (
    <>
      <Stat
        label="Klasa"
        value={
          entry.blackIce
            ? `Czarny LOD ${entry.target ? NET_PROGRAM_TARGET_LABELS[entry.target] : ''}`.trim()
            : `${NET_PROGRAM_CLASS_LABELS[entry.programClass]}${entry.target ? ` ${NET_PROGRAM_TARGET_LABELS[entry.target]}` : ''}`
        }
        hint="Przeciwbiałkowy bije Netrunnera, przeciwprogramowy — jego Programy."
      />
      <Stat label="ATK" value={String(entry.atk)} hint="Dodawane do Testu ataku tym Programem." />
      <Stat label="OBR" value={String(entry.def)} hint="Dodawane do Testu obrony tym Programem." />
      <Stat
        label="REZ"
        value={String(entry.rez)}
        hint="Wytrzymałość Programu — przy 0 zostaje zderezowany, nie zniszczony."
      />
      {entry.blackIce ? (
        <>
          <Stat
            label="PER"
            value={String(entry.per ?? 0)}
            hint="Trudność ucieczki temu LOD-owi za pomocą Ślizgu."
          />
          <Stat
            label="PRĘ"
            value={String(entry.speed ?? 0)}
            hint="Szybkość reakcji — decyduje o darmowym ataku przy wykryciu intruza."
          />
        </>
      ) : null}
      <Stat
        label="Gniazda"
        value={String(netProgramSlots(entry))}
        hint="Ile miejsca zajmuje na cyberdeku."
      />
      {describeNetProgramEffects(entry.effects) ? (
        <Stat
          label="Mechanika"
          value={describeNetProgramEffects(entry.effects)}
          hint="To, na czym działa silnik walki w Sieci — opis obok jest zdaniem z podręcznika, a to jest jego rachunkiem."
        />
      ) : null}
      {entry.icon ? <Stat label="Ikona" value={entry.icon} /> : null}
    </>
  );
}

export function NetDefenseStats({ entry }: { entry: NetDefenseEntry }) {
  return (
    <>
      <Stat label="Rodzaj" value={NET_DEFENSE_KIND_LABELS[entry.defenseKind]} />
      {entry.rez !== undefined ? <Stat label="REZ" value={String(entry.rez)} /> : null}
      {entry.interfaceRank !== undefined ? (
        <Stat
          label="Interfejs"
          value={String(entry.interfaceRank)}
          hint="Demon broni się Testem Interfejsu — nie ma wartości Obrony."
        />
      ) : null}
      {entry.netActions !== undefined ? (
        <Stat label="Akcje Sieciowe" value={String(entry.netActions)} />
      ) : null}
      {entry.combatValue !== undefined ? (
        <Stat
          label="Wartość bojowa"
          value={String(entry.combatValue)}
          hint="Cecha + Umiejętność w jednej liczbie — tym rzuca obsługiwane urządzenie."
        />
      ) : null}
      {entry.hp !== undefined ? <Stat label="PW" value={String(entry.hp)} /> : null}
      {entry.move !== undefined ? <Stat label="RUCH" value={String(entry.move)} /> : null}
      {entry.disableDv !== undefined ? (
        <Stat
          label="Unieszkodliwienie"
          value={
            entry.disableMinutes !== undefined
              ? `PT ${entry.disableDv} · ${entry.disableMinutes} min`
              : `PT ${entry.disableDv}`
          }
          hint="Test Elektroniki i zabezpieczeń z Somy — niekontrolowany system."
        />
      ) : null}
      {entry.spotDv !== undefined ? (
        <Stat
          label="Zauważenie"
          value={`Percepcja PT ${entry.spotDv}`}
          hint="Systemy środowiskowe są ukryte, dopóki ktoś ich nie wypatrzy."
        />
      ) : null}
      {entry.trigger ? <Stat label="Standardowa aktywacja" value={entry.trigger} /> : null}
      {netDefenseActs(entry.effects) ? (
        <Stat
          label="Efekt"
          value={describeNetDefenseEffects(entry.effects)}
          hint="To, co silnik zrobi sam, gdy ktoś wejdzie na strefę — opis obok jest zdaniem z podręcznika, a to jest jego rachunkiem."
        />
      ) : null}
      {entry.icon ? <Stat label="Ikona" value={entry.icon} /> : null}
    </>
  );
}
