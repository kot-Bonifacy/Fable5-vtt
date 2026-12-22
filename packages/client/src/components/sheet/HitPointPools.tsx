import {
  cpredSheetDeathSaveTarget,
  cpredSheetHpMax,
  cpredSheetSeriousWoundThreshold,
} from '@vtt/shared';
import { NumberStepper } from '../NumberStepper.js';
import type { TabProps } from './tab-props.js';

/** PW, próg Poważnie Rannego i Przeżywalność — ta sama trójka u postaci i u psa. */
export function HitPointPools({ data, saveData }: TabProps) {
  const maxHp = cpredSheetHpMax(data);
  return (
    <div className="cp-panel cp-pools">
      <div className="cp-field cp-field--notch cp-pool cp-span2" title="Punkty Wytrzymałości">
        <span className="cp-label">Punkty Wytrz.</span>
        <span className="cp-pool-value">
          <NumberStepper
            min={0}
            max={maxHp}
            value={data.hpCurrent}
            onChange={(value) => saveData({ hpCurrent: value }, 'hpCurrent')}
            label="Punkty Wytrzymałości"
          />
          <span className="cp-of">z</span>
          <span className="cp-pool-max">{maxHp}</span>
        </span>
      </div>
      <div
        className="cp-field cp-pool cp-pool--flat"
        title="Próg stanu Poważnie ranny (połowa PW). Poważnie Ranny ma −2 do wszystkich akcji."
      >
        <span className="cp-label">Poważnie Ranny</span>
        <span className="cp-pool-value">≤ {cpredSheetSeriousWoundThreshold(data)}</span>
      </div>
      <div
        className="cp-field cp-pool cp-pool--flat"
        title="Test Przeżywalności: rzuć poniżej tej wartości na 1k10"
      >
        <span className="cp-label">Przeżywalność</span>
        <span className="cp-pool-value">{cpredSheetDeathSaveTarget(data)}</span>
      </div>
    </div>
  );
}
