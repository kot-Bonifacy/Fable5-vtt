import { Fragment, type MouseEvent } from 'react';
import {
  cpredEffectiveStats,
  cpredSheetDeathSaveTarget,
  cpredSkillLevel,
  CPRED_STAT_LABELS,
  CPRED_WOUND_LABELS,
  ROLE_GM,
  SKILL_LEVEL_MAX,
  SKILL_LEVEL_MIN,
  cpredDeathSaveModifier,
  CPRED_FANGS_DAMAGE,
  CPRED_FANGS_ROF,
  CREATURE_NAME_MAX,
  CREATURE_SPECIES_LABELS,
  CREATURE_TEMPERAMENTS,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  isCreatureTemperament,
  cpredSheetHpMax,
  cpredSheetSeriousWoundThreshold,
  skillBase,
  cpredSheetWoundCheckPenalty,
  cpredSheetWoundState,
} from '@vtt/shared';
import { updateCharacter, animalErrorText, setAnimalTemperament } from '../../socket.js';
import { notifyRefusal } from '../../notices.js';
import { useAuthStore } from '../../stores/authStore.js';
import { PortraitPicker } from '../PortraitPicker.js';
import { PortraitCropButton } from '../PortraitCropEditor.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import { loadDeathSaveCup } from '../../stores/rollStore.js';
import { AnimalModeSwitch } from '../HudAnimalOrders.js';
import { HudIcon } from '../HudIcon.js';
import { NumberStepper } from '../NumberStepper.js';
import type { TabProps } from './tab-props.js';
import { useStartRoll, type StartRoll, rollHintFor } from './start-roll.js';
import { StatColumn } from './StatColumn.js';
import { AnimalMaster } from './animal-links.js';
import { CriticalInjuries } from './CriticalInjuries.js';

/**
 * Karta psa (etap 83c2, decyzje MG z 11.12.2026) — jedna strona zamiast
 * czterech: portret (nadaje MG), imię (zmienia gracz), gatunek i charakter
 * (zmienia MG, `animal:temperament`), PW i rany, Cechy, Umiejętności psa i Kły.
 * Nie ma Roli, PD, Człowieczeństwa, Cyborgizacji, Ścieżki Życia ani
 * Wyposażenia — pies niczego z tego nie ma, a serwer i tak odmawia
 * (`ANIMAL_*`). Rzuty z wiersza idą tą samą drogą co u postaci.
 */
export function AnimalPage({
  character,
  data,
  saveData,
  saveName,
  setIssues,
}: TabProps & {
  character: CharacterSheetView;
  saveName: (value: string) => void;
  setIssues: (updater: (current: Record<string, string>) => Record<string, string>) => void;
}) {
  const { startRoll, mayAsk } = useStartRoll(character, data);
  return (
    <div className="sheet-page sheet-page--animal">
      <AnimalIdentity
        character={character}
        data={data}
        saveData={saveData}
        saveName={saveName}
        setIssues={setIssues}
      />
      <StatColumn data={data} saveData={saveData} startRoll={startRoll} mayAsk={mayAsk} />
      <AnimalSkills data={data} saveData={saveData} startRoll={startRoll} mayAsk={mayAsk} />
    </div>
  );
}

function AnimalIdentity({
  character,
  data,
  saveData,
  saveName,
  setIssues,
}: TabProps & {
  character: CharacterSheetView;
  saveName: (value: string) => void;
  setIssues: (updater: (current: Record<string, string>) => Record<string, string>) => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const creature = data.creature!;
  const maxHp = cpredSheetHpMax(data);
  const wound = cpredSheetWoundState(data);
  const woundPenalty = cpredSheetWoundCheckPenalty(data);

  function rename(value: string) {
    if (value.trim().length === 0 || value.length > CREATURE_NAME_MAX) {
      setIssues((current) => ({
        ...current,
        name: `Imię psa musi mieć od 1 do ${CREATURE_NAME_MAX} znaków.`,
      }));
      return;
    }
    saveName(value);
  }

  async function pickTemperament(value: string) {
    if (!isCreatureTemperament(value)) return;
    const ack = await setAnimalTemperament({ characterId: character.id, temperament: value });
    if (!ack.ok) notifyRefusal('character', animalErrorText(ack.error));
  }

  return (
    <div className="cp-identity">
      <div className="cp-panel">
        <div className="cp-field cp-field--notch cp-portrait">
          {character.portraitUrl ? (
            <img src={character.portraitUrl} alt={`Portret psa: ${character.name}`} />
          ) : (
            <span className="cp-portrait-empty">
              <HudIcon name="dog" className="cp-portrait-dog" />
            </span>
          )}
        </div>
        <div className="cp-portrait-actions">
          <PortraitCropButton portraitUrl={character.portraitUrl} />
          {!isGm ? <span className="cp-portrait-locked">Portret psa nadaje MG.</span> : null}
        </div>
        {/* Decyzja MG z 11.12: portret psa nadaje MG — z puli „NPC — tylko MG”,
            gdzie leżą owczarki (Avatar 56–57). */}
        {isGm ? (
          <PortraitPicker
            npc
            selectedUrl={character.portraitUrl}
            onPick={async (url) => (await updateCharacter(character.id, { portraitUrl: url })).ok}
          />
        ) : null}
      </div>

      <div className="cp-panel">
        <div className="cp-field cp-field--notch cp-row">
          <span className="cp-label">Imię</span>
          <input
            type="text"
            maxLength={CREATURE_NAME_MAX}
            value={character.name}
            onChange={(e) => rename(e.target.value)}
            aria-label="Imię psa"
          />
        </div>
        <div className="cp-field cp-row">
          <span className="cp-label">Gatunek</span>
          <span className="cp-ability-name">{CREATURE_SPECIES_LABELS[creature.species]}</span>
        </div>
        <div className="cp-field cp-row">
          <span className="cp-label">Charakter</span>
          {isGm ? (
            <select
              value={creature.temperament}
              onChange={(e) => void pickTemperament(e.target.value)}
              aria-label="Charakter psa"
              title={CREATURE_TEMPERAMENT_HINTS[creature.temperament]}
            >
              {CREATURE_TEMPERAMENTS.map((id) => (
                <option key={id} value={id} title={CREATURE_TEMPERAMENT_HINTS[id]}>
                  {CREATURE_TEMPERAMENT_LABELS[id]}
                </option>
              ))}
            </select>
          ) : (
            <span
              className="cp-ability-name"
              title={`${CREATURE_TEMPERAMENT_HINTS[creature.temperament]} Charakter zmienia MG.`}
            >
              {CREATURE_TEMPERAMENT_LABELS[creature.temperament]}
            </span>
          )}
        </div>
        <AnimalMaster characterId={character.id} />
        {character.ownerId && creature.ownerCharacterId ? (
          <div className="cp-field cp-row">
            <span className="cp-label">Sterowanie</span>
            <AnimalModeSwitch
              characterId={character.id}
              mode={creature.mode}
              className="cp-animal-modes"
            />
          </div>
        ) : null}
        <div className="cp-field cp-notes">
          <span className="cp-label">Notatki</span>
          <textarea
            maxLength={10_000}
            value={data.notes}
            placeholder="Skąd pies, czego się boi, czego nauczony…"
            onChange={(e) => saveData({ notes: e.target.value }, 'notes')}
            aria-label="Notatki"
          />
        </div>
      </div>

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

      {wound !== 'healthy' && (
        <p className={`cp-alert${wound === 'mortal' ? '' : ' cp-alert--muted'}`}>
          <strong>{CPRED_WOUND_LABELS[wound]}</strong>
          {woundPenalty !== 0 && <span>−{Math.abs(woundPenalty)} do wszystkich testów</span>}
          {wound === 'mortal' && (
            <button
              type="button"
              title={`Rzuć 1k10 pod BC ${cpredSheetDeathSaveTarget(data)}. W walce rzucasz raz, na początku tury psa.`}
              onClick={() => loadDeathSaveCup(character.id, character.name, data, registry)}
            >
              Test Przeżywalności
              {cpredDeathSaveModifier(data) > 0 ? ` (+${cpredDeathSaveModifier(data)})` : ''}
            </button>
          )}
        </p>
      )}

      <CriticalInjuries data={data} saveData={saveData} characterId={character.id} />
    </div>
  );
}

/**
 * Umiejętności psa i Kły (etap 83c2). Pies ma osiem Umiejętności z karty
 * gatunku (`CPRED_DOG_SKILLS`), więc zamiast trzech szpalt z sześćdziesięcioma
 * zerami jedna lista tego, co umie, w tym samym układzie co szpalta postaci.
 */
function AnimalSkills({
  data,
  saveData,
  startRoll,
  mayAsk,
}: TabProps & {
  startRoll: StartRoll;
  mayAsk: boolean;
}) {
  const rollHint = rollHintFor(mayAsk);
  const registry = useCharacterStore((s) => s.registry);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const effective = cpredEffectiveStats(data);
  const skills = registry.skills.filter((skill) => (data.skills[skill.id] ?? 0) > 0);

  function setLevel(skillId: string, value: number) {
    saveData({ skills: { ...data.skills, [skillId]: value } }, 'skills');
  }

  return (
    <div className="sheet-skills sheet-skills--animal">
      <div className="cp-panel cp-skill-col">
        <div className="cp-bar">Umiejętności</div>
        <div className="cp-bar cp-bar--th">Poz.</div>
        <div className="cp-bar cp-bar--th">Cecha</div>
        <div className="cp-bar cp-bar--th" title="Cecha + poziom">
          Baza
        </div>
        {skills.map((skill) => {
          const level = data.skills[skill.id] ?? 0;
          const abbr = CPRED_STAT_LABELS[skill.stat].abbr;
          const rollTitle = `Rzut: ${skill.name} (${abbr})${rollHint}`;
          return (
            <Fragment key={skill.id}>
              <div className="cp-field cp-skill-name cp-skill-name--trained">
                <button
                  type="button"
                  className="cp-skill-roll"
                  onClick={(e: MouseEvent) =>
                    startRoll({ kind: 'skill', skillId: skill.id }, e.shiftKey)
                  }
                  title={rollTitle}
                >
                  {skill.name} <span className="cp-skill-stat-abbr">({abbr})</span>
                </button>
              </div>
              <div className="cp-field cp-skill-cell">
                <NumberStepper
                  min={SKILL_LEVEL_MIN}
                  max={SKILL_LEVEL_MAX}
                  value={level}
                  readOnly={!isGm}
                  {...(isGm ? {} : { title: 'Pies nie awansuje za PD — poziomy zmienia MG.' })}
                  onChange={(value) => setLevel(skill.id, value)}
                  label={`Poziom: ${skill.name}`}
                />
              </div>
              <div className="cp-field cp-skill-cell">{effective[skill.stat]}</div>
              <div className="cp-field cp-skill-cell">
                <button
                  type="button"
                  className="cp-skill-base"
                  onClick={(e: MouseEvent) =>
                    startRoll({ kind: 'skill', skillId: skill.id }, e.shiftKey)
                  }
                  title={rollTitle}
                >
                  {skillBase(effective[skill.stat], cpredSkillLevel(data, skill.id))}
                </button>
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className="cp-panel cp-animal-fangs">
        <div className="cp-bar">Kły</div>
        <div className="cp-field cp-animal-fangs-line">
          <HudIcon name="fangs" className="cp-animal-fangs-icon" />
          <span>
            Bijatyka · {CPRED_FANGS_DAMAGE} · SS {CPRED_FANGS_ROF} · omija pancerz celu (gryzie w
            nieosłoniętą część ciała). Atakuje się z belki po lewej, jak bronią w ręku.
          </span>
        </div>
        <div className="cp-field cp-animal-fangs-line cp-animal-fangs-line--dim">
          Psa nie da się uzbroić, opancerzyć ani schromować.
        </div>
      </div>
    </div>
  );
}
