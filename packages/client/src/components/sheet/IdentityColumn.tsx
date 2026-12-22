import { SHEET_LINE_MAX_LENGTH, cyberpsychosisFor } from '@vtt/shared';
import { CryoPatientNote } from '../CryoPump.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';
import { RecoveryPanel } from './RecoveryPanel.js';
import { StatEffects } from './StatEffects.js';
import { ChemsPanel, Addictions } from './ChemsPanel.js';
import { CriticalInjuries } from './CriticalInjuries.js';
import {
  HumanityPanel,
  PortraitPanel,
  WhoPanel,
  WoundAlert,
  type SetIssues,
} from './identity-panels.js';
import { HitPointPools } from './HitPointPools.js';

/** Lewa kolumna wydruku: kto to jest i ile w nim jeszcze zostało. */
export function IdentityColumn({
  character,
  data,
  saveData,
  saveName,
  setIssues,
}: TabProps & {
  character: CharacterSheetView;
  saveName: (value: string) => void;
  setIssues: SetIssues;
}) {
  const psychosis = cyberpsychosisFor(data.humanityCurrent);

  return (
    <div className="cp-identity">
      <PortraitPanel character={character} setIssues={setIssues} />

      <WhoPanel character={character} data={data} saveData={saveData} saveName={saveName} />

      <HumanityPanel data={data} saveData={saveData} />

      <HitPointPools data={data} saveData={saveData} />

      <WoundAlert character={character} data={data} />

      {psychosis.level !== 'none' && (
        <p className="cp-alert" title="Empatia użyta w rzutach wynika z Człowieczeństwa (s. 229)">
          <strong>{psychosis.label}</strong>
          <span>{psychosis.note}</span>
        </p>
      )}

      <CryoPatientNote characterId={character.id} data={data} />

      <RecoveryPanel data={data} characterId={character.id} />

      <StatEffects data={data} characterId={character.id} />

      <ChemsPanel data={data} characterId={character.id} />

      <CriticalInjuries data={data} saveData={saveData} characterId={character.id} />

      <div className="cp-panel">
        <Addictions data={data} characterId={character.id} />
        <div
          className="cp-field cp-notes cp-addictions"
          title="Notatki o nałogach — dorph, karta kredytowa. Uzależnienia od narkotyków z karty (z karą) stoją wyżej i pisze je serwer."
        >
          <span className="cp-label">Uzależnienia</span>
          <textarea
            maxLength={SHEET_LINE_MAX_LENGTH}
            value={data.addictions}
            onChange={(e) => saveData({ addictions: e.target.value }, 'addictions')}
            aria-label="Uzależnienia"
          />
        </div>
      </div>
    </div>
  );
}
