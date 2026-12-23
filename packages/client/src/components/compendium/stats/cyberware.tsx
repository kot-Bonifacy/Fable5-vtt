import { useMemo } from 'react';
import type { CyberwareEntry } from '@vtt/shared';
import {
  cpredChromeLabourPrice,
  cpredDescribeCyberwareMechanics,
  cpredChromeExtraRequirements,
  cpredChromeRequirementText,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_TYPE_LABELS,
} from '@vtt/shared';
import { slotsWord } from '../../../compendium-chrome-ui.js';
import { useCharacterStore } from '../../../stores/characterStore.js';
import { formatEd } from '../../exchange/items.js';
import { Stat } from './Stat.js';

export function CyberwareStats({ entry }: { entry: CyberwareEntry }) {
  const skills = useCharacterStore((s) => s.registry.skills);
  const chromeMechanics = useMemo(() => {
    const skillName = (id: string) => skills.find((skill) => skill.id === id)?.name ?? id;
    return cpredDescribeCyberwareMechanics(entry, skillName);
  }, [entry, skills]);
  return (
    <>
      {entry.type ? <Stat label="Rodzina" value={CYBERWARE_TYPE_LABELS[entry.type]} /> : null}
      {entry.install ? (
        <Stat
          label="Montaż"
          value={CYBERWARE_INSTALL_LABELS[entry.install]}
          hint={
            CYBERWARE_INSTALL_DV[entry.install] === null
              ? 'Bez operacji — wystarczy wolne Gniazdo czipów.'
              : `PT montażu ${CYBERWARE_INSTALL_DV[entry.install]}. ` +
                `Nowy wszczep — z Kompendium albo z półki Medyka — ma operację w cenie. Montaż znalezionego, wyjętego albo odkupionego kosztuje ${formatEd(cpredChromeLabourPrice(entry.install))} robocizny (s. 375).`
          }
        />
      ) : null}
      {entry.humanityLoss || entry.humanityLossFixed ? (
        <Stat
          label="Utrata człowieczeństwa"
          value={
            // „7 (2k6)" — stała podręcznikowa, kości w trakcie gry.
            `−${entry.humanityLossFixed ?? entry.humanityLoss}` +
            (entry.humanityLoss && entry.humanityLossFixed
              ? ` (${entry.humanityLoss}${entry.humanityLossHalved ? ' / 2 w górę' : ''})`
              : '')
          }
          hint="Podczas gry przy wszczepianiu rzucasz kośćmi (wartość w nawiasie); pierwsza liczba to stała podręcznikowa z tworzenia postaci (s. 111) — w VTT chrom kupuje się już w grze."
        />
      ) : (
        <Stat
          label="Utrata człowieczeństwa"
          value="brak"
          hint="Wszczep bez UC nie obniża też maksymalnego Człowieczeństwa (s. 230)."
        />
      )}
      {entry.foundation ? (
        <Stat
          label="Wszczep podstawowy"
          value={`${entry.slots ?? 0} ${slotsWord(entry.slots ?? 0)}`}
          hint="Podstawa pod kolejne opcje (np. cyberoko przyjmuje wkładki)."
        />
      ) : entry.slotCost !== undefined ? (
        <Stat
          label="Zajmuje gniazd"
          value={String(entry.slotCost)}
          hint="Ile gniazd modyfikacji zabiera w cyborgizacji podstawowej."
        />
      ) : null}
      <ChromeRequirementStats entry={entry} />
      <Stat
        label="Mechanika"
        value={chromeMechanics ?? 'opis przy stole — VTT tego nie liczy'}
        hint={
          chromeMechanics
            ? 'To, co VTT liczy sam po wszczepieniu — opis poniżej jest pełnym opisem wpisu.'
            : 'Wszczep siedzi na karcie z opisem i liczy się do gniazd oraz Człowieczeństwa; skutek rozstrzyga MG przy stole.'
        }
        wide
      />
    </>
  );
}

/**
 * „Wymaga” chromu złożone z pól wpisu („Cyberręka (podstawa) · 3 gniazda”)
 * zamiast surowego tekstu importu, i wymagania spoza gniazd, które VTT tylko
 * pokazuje (Cyberdek) — etap 78b, zdania z `chromefit.ts`.
 */
function ChromeRequirementStats({ entry }: { entry: CyberwareEntry }) {
  const requires = cpredChromeRequirementText(entry);
  const extra = cpredChromeExtraRequirements(entry);
  return (
    <>
      {requires ? (
        <Stat
          label="Wymaga"
          value={requires}
          hint="Bez tego Medyk nie ma w co tego wszczepić (s. 111)."
          wide={requires.length > 20}
        />
      ) : null}
      {extra.length > 0 ? (
        <Stat
          label="Do tego"
          value={
            <ul className="compendium-extra-requirements">
              {extra.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          }
          hint="Rzecz do wbudowania (broń lub cyberdek) sprawdzają okno Medyka i ostrzeżenie w Kompendium; pozostałe wymagania (np. Złącza interfejsu) pilnuje Sieć i MG przy stole."
          wide
        />
      ) : null}
    </>
  );
}
