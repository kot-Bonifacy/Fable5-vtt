import { Fragment, useMemo, type MouseEvent } from 'react';
import {
  type CpredSkillDefinition,
  cpredEffectiveStats,
  cpredChromeSkillBonus,
  cpredChemSkillRows,
  cpredSkillLevel,
  CPRED_LANGUAGE_SKILL_ID,
  SKILL_SPECIALTY_MAX_LENGTH,
  cpredSkillLabel,
  cpredSkillNeedsSpecialty,
  cpredSkillSpecialty,
  CPRED_STAT_LABELS,
  ROLE_GM,
  SKILL_LEVEL_MAX,
  SKILL_LEVEL_MIN,
  groupedSkills,
  skillBase,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { NumberStepper } from '../NumberStepper.js';
import type { TabProps } from './tab-props.js';
import { type StartRoll, rollHintFor } from './start-roll.js';

/**
 * Podpowiedzi dla Umiejętności, które podręcznik każe nazwać (s. 81).
 *
 * Przykłady wprost z opisów w `skills.json` — bo to lista przykładów, nie enum:
 * „Przykładowe specjalizacje to: Geologia, Matematyka, Fizyka…". Nazwa spoza
 * listy jest równie poprawna, więc to `placeholder`, nie walidacja.
 */
const SPECIALTY_HINTS: Record<string, string> = {
  science: 'np. Fizyka, Chemia, Historia',
  'local-expert': 'np. Watson, Pacifica',
  'play-instrument': 'np. gitara, śpiew',
  'martial-arts': 'np. karate, aikido',
  [CPRED_LANGUAGE_SKILL_ID]: 'np. Farsi (Ścieżka Życia)',
};

/**
 * Umiejętności w trzech kolumnach, jak na wydruku.
 *
 * Kolumna CECHA trzyma **wartość** cechy, nie jej skrót — tak jest na karcie
 * (skrót stoi przy nazwie umiejętności) i tylko tak sumę w kolumnie BAZA da się
 * sprawdzić wzrokiem.
 */
export function SkillColumns({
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
  const groups = useMemo(() => groupedSkills(registry), [registry]);
  // BAZA has to show what the roll will actually use: EMP follows Humanity
  // once there is chrome in the body (stage 23a), and a sheet that printed the
  // base value would disagree with every card the server sends back.
  //
  // Od 06.09 przez `cpredEffectiveStats`, a nie `effectiveCpredStats`: to
  // druga funkcja liczy **także** efekty czasowe z etapu 39, a umowa tamtego
  // etapu mówi, że jedyną drogą do liczby, na którą pada kość, jest ona. Do tej
  // sesji kolumny CECHA i BAZA pokazywały REF 8 przy Liszu −3, a kość leciała
  // z piątki — kolumna Cech obok liczyła się już poprawnie, więc karta
  // przeczyła sama sobie o dwie komórki dalej.
  const effective = cpredEffectiveStats(data);
  const columns = useMemo(() => layoutSkillColumns(groups, SKILL_COLUMN_COUNT), [groups]);

  function setLevel(skillId: string, value: number) {
    saveData({ skills: { ...data.skills, [skillId]: value } }, 'skills');
  }

  /**
   * „W czym?" — Nauka, Wiedza lokalna, Gra na instrumencie i Sztuki walki nie
   * znaczą nic bez dziedziny (s. 81). Język pisze się do Ścieżki Życia, gdzie
   * mieszka od 25b: jedno pole, dwa miejsca do jego wpisania (tu i na stronie
   * drugiej), zawsze ta sama wartość.
   */
  function setSpecialty(skillId: string, value: string) {
    if (skillId === CPRED_LANGUAGE_SKILL_ID) {
      saveData({ lifepath: { ...data.lifepath, language: value } }, 'skills');
      return;
    }
    saveData({ skillSpecialties: { ...data.skillSpecialties, [skillId]: value } }, 'skills');
  }

  return (
    <div className="sheet-skills">
      {columns.map((column, columnIndex) => (
        <div key={columnIndex} className="cp-panel cp-skill-col">
          {column.map((block, blockIndex) => (
            <Fragment key={`${block.label}-${blockIndex}`}>
              <div className="cp-bar">{block.label}</div>
              <div className="cp-bar cp-bar--th">Poz.</div>
              <div className="cp-bar cp-bar--th">Cecha</div>
              <div className="cp-bar cp-bar--th" title="Cecha + poziom">
                Baza
              </div>
              {block.skills.map((skill) => {
                const level = data.skills[skill.id] ?? 0;
                // Etap 59a: BAZA to liczba, którą rzuca kość — z poziomem czipu
                // i stałą premią z chromu; poziom obok zostaje kupionym za PD.
                const playedLevel = cpredSkillLevel(data, skill.id);
                const chromeBonus = cpredChromeSkillBonus(data, skill.id);
                // Etap 59b/59c: Grzmot +2 i uzależnienie −2 — w tej samej liczbie.
                const chemRows = cpredChemSkillRows(data, skill.id);
                const chemBonus = chemRows.reduce((sum, row) => sum + row.value, 0);
                const baseExtras = [
                  ...(playedLevel > level ? [`czip — poziom ${playedLevel}`] : []),
                  ...(chromeBonus ? [`${chromeBonus.label} +${chromeBonus.value}`] : []),
                  ...chemRows.map(
                    (row) => `${row.label} ${row.value > 0 ? '+' : '−'}${Math.abs(row.value)}`,
                  ),
                ];
                const abbr = CPRED_STAT_LABELS[skill.stat].abbr;
                const rollTitle = `Rzut: ${cpredSkillLabel(skill, data)} (${abbr})${rollHint}`;
                // The rulebook blurb only exists in the private data files.
                const title = skill.description
                  ? `${skill.description}

${rollTitle}`
                  : rollTitle;
                return (
                  <Fragment key={skill.id}>
                    <div
                      className={`cp-field cp-skill-name${level > 0 ? ' cp-skill-name--trained' : ''}`}
                    >
                      <button
                        type="button"
                        className="cp-skill-roll"
                        onClick={(e: MouseEvent) =>
                          startRoll({ kind: 'skill', skillId: skill.id }, e.shiftKey)
                        }
                        title={title}
                      >
                        {skill.name}
                        {skill.multiplier === 2 ? ' (×2)' : ''}{' '}
                        <span className="cp-skill-stat-abbr">({abbr})</span>
                      </button>
                      {cpredSkillNeedsSpecialty(skill.id) && (
                        <input
                          type="text"
                          className="cp-skill-specialty"
                          value={cpredSkillSpecialty(data, skill.id)}
                          maxLength={SKILL_SPECIALTY_MAX_LENGTH}
                          placeholder={SPECIALTY_HINTS[skill.id] ?? 'w czym?'}
                          onChange={(e) => setSpecialty(skill.id, e.target.value)}
                          aria-label={`Specjalizacja: ${skill.name}`}
                          title={`Ta Umiejętność wymaga wyboru — ${
                            SPECIALTY_HINTS[skill.id] ?? 'wpisz dziedzinę'
                          }`}
                        />
                      )}
                    </div>
                    <div className="cp-field cp-skill-cell">
                      {/* Etap 29a: poziom kupuje się PD (panel „Awans” na
                          stronie drugiej). Wpisywalny zostaje u MG — sędzia
                          musi móc naprawić kartę — a cena bez zamkniętych
                          drzwi obok nie jest ceną. */}
                      <NumberStepper
                        min={SKILL_LEVEL_MIN}
                        max={SKILL_LEVEL_MAX}
                        value={level}
                        readOnly={!isGm}
                        {...(isGm
                          ? {}
                          : {
                              title: 'Poziom podnosi się za PD — panel „Awans” na stronie drugiej.',
                            })}
                        onChange={(value) => setLevel(skill.id, value)}
                        label={`Poziom: ${skill.name}`}
                      />
                    </div>
                    <div className="cp-field cp-skill-cell">{effective[skill.stat]}</div>
                    <div className="cp-field cp-skill-cell">
                      <button
                        type="button"
                        className={`cp-skill-base${
                          chemBonus < 0
                            ? ' cp-skill-base--down'
                            : baseExtras.length > 0
                              ? ' cp-skill-base--chrome'
                              : ''
                        }`}
                        onClick={(e: MouseEvent) =>
                          startRoll({ kind: 'skill', skillId: skill.id }, e.shiftKey)
                        }
                        title={
                          baseExtras.length > 0
                            ? `Cecha + poziom, w tym: ${baseExtras.join(', ')}

${rollTitle}`
                            : rollTitle
                        }
                      >
                        {skillBase(effective[skill.stat], playedLevel) +
                          (chromeBonus?.value ?? 0) +
                          chemBonus}
                      </button>
                    </div>
                  </Fragment>
                );
              })}
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Trzy szpalty umiejętności — tyle, ile drukuje strona pierwsza karty. */
const SKILL_COLUMN_COUNT = 3;

/** Kawałek kategorii przypadający na jedną szpaltę. */
interface SkillColumnBlock {
  label: string;
  skills: CpredSkillDefinition[];
}

/**
 * Rozkłada kategorie na szpalty tak, żeby wyszły równej wysokości.
 *
 * Kategoria **może** przejść przez granicę szpalty — wtedy następna zaczyna się
 * od powtórzonej belki z tą samą nazwą. Tak robi wydruk („Edukacja" stoi na
 * karcie dwa razy) i tylko tak szpalty kończą się w jednej linii: sama „Edukacja"
 * to prawie jedna trzecia listy, więc przy podziale bez rozcinania pierwsza
 * szpalta wychodziła o połowę dłuższa od pozostałych.
 *
 * Miarą jest liczba wierszy: belka kategorii plus jej umiejętności.
 */
function layoutSkillColumns(
  groups: readonly { label: string; skills: CpredSkillDefinition[] }[],
  count: number,
): SkillColumnBlock[][] {
  const columns: SkillColumnBlock[][] = Array.from({ length: count }, () => []);
  const totalRows = groups.reduce((sum, group) => sum + group.skills.length + 1, 0);
  if (totalRows === 0) return columns;
  const target = Math.ceil(totalRows / count);

  let column = 0;
  let height = 0;
  for (const group of groups) {
    let taken = 0;
    while (taken < group.skills.length) {
      if (height >= target && column < count - 1) {
        column += 1;
        height = 0;
      }
      const left = group.skills.length - taken;
      // −1 na belkę kategorii; co najmniej jeden wiersz, żeby pętla zawsze ruszała.
      const room = Math.max(1, target - height - 1);
      const take = column === count - 1 ? left : Math.min(room, left);
      columns[column]!.push({
        label: group.label,
        skills: group.skills.slice(taken, taken + take),
      });
      height += take + 1;
      taken += take;
    }
  }
  return columns;
}
