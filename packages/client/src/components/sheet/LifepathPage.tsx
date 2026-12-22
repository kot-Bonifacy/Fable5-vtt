import { useState } from 'react';
import {
  type CpredLifepath,
  type CpredLifepathEnemy,
  type CpredLifepathPerson,
  IMPROVEMENT_POINTS_MAX,
  LIFEPATH_ENEMY_COLUMNS,
  LIFEPATH_GROUP_MAX,
  LIFEPATH_LINE_MAX_LENGTH,
  LIFEPATH_SHEET_FIELDS,
  ROLE_GM,
  SHEET_LINE_MAX_LENGTH,
  emptyLifepathEnemy,
  emptyLifepathPerson,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { AdvancementPanel, XpAwardForm } from '../AdvancementPanel.js';
import { newRowId } from '../../row-id.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';
import { parseNumberInput } from './number-input.js';
import { ReputationSection } from './ReputationSection.js';

/**
 * Strona druga arkusza (etap 27c) — Ścieżka Życia rozpisana na pola.
 *
 * Do 25b całe to życie mieszkało w jednym polu „Notatki”, a od 25b kreator
 * zapisywał je w `data.lifepath`, którego karta nie umiała pokazać. Tutaj
 * kończy się ta luka: postać wychodząca z kreatora ma życiorys, który widać.
 *
 * Wszystko jest edytowalne, bo taka jest zasada całego rozdziału: „Jeśli
 * wylosujesz coś, co nie pasuje do twojej wizji Postaci, odpowiednio zmień
 * wynik” (s. 44). Karta nie zna tu ani jednej listy zamkniętej.
 */
export function LifepathPage({
  character,
  data,
  saveData,
}: TabProps & { character: CharacterSheetView }) {
  const lifepath = data.lifepath;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [awarding, setAwarding] = useState(false);

  function writeLifepath(patch: Partial<CpredLifepath>) {
    saveData({ lifepath: { ...lifepath, ...patch } }, 'lifepath');
  }

  return (
    <div className="sheet-bio">
      <div className="cp-panel cp-lifepath-head">
        <div className="cp-field cp-field--notch cp-row cp-span2">
          <span className="cp-label">Pseudonimy</span>
          <input
            type="text"
            maxLength={SHEET_LINE_MAX_LENGTH}
            value={data.aliases}
            placeholder="Pod jakimi ksywami znają cię na Ulicy"
            onChange={(e) => saveData({ aliases: e.target.value }, 'aliases')}
            aria-label="Pseudonimy"
          />
        </div>
        <div
          className="cp-field cp-row"
          title={
            isGm
              ? 'PD przyznaje MG po sesji (s. 408). Ręczna zmiana tej liczby zostaje w rejestrze awansów.'
              : 'PD przyznaje MG po sesji (s. 408). Wydaje się je niżej, w panelu „Awans”.'
          }
        >
          <span className="cp-label">Punkty Doświadczenia</span>
          {/* Etap 29a: licznik pisze serwer. MG zostaje pole (korekta ląduje
              w rejestrze), gracz widzi liczbę — wydaje ją panel niżej. */}
          <input
            type="number"
            min={0}
            max={IMPROVEMENT_POINTS_MAX}
            value={data.improvementPoints}
            readOnly={!isGm}
            onChange={(e) => {
              const value = parseNumberInput(e);
              if (value !== undefined) saveData({ improvementPoints: value }, 'improvementPoints');
            }}
            aria-label="Punkty Doświadczenia"
          />
          {/* 20.10: przyznanie jednej postaci — z komunikatem dla gracza,
              którego korekta liczby w polu obok nie daje. */}
          {isGm && !awarding && (
            <button
              type="button"
              className="small-button cp-xp-award-open"
              onClick={() => setAwarding(true)}
              title="Przyznaje PD tej postaci — gracz dostaje komunikat, a rejestr wiersz „Przyznane po sesji”"
            >
              ✦ Przyznaj…
            </button>
          )}
        </div>
        {isGm && awarding && (
          <div className="cp-field cp-xp-award-row">
            <XpAwardForm characterId={character.id} onDone={() => setAwarding(false)} />
          </div>
        )}
        <div className="cp-field cp-span2 cp-advance" data-sheet-panel="advance">
          <AdvancementPanel characterId={character.id} />
        </div>
      </div>

      <div className="cp-panel cp-lifepath">
        <div className="cp-bar cp-bar--plain">Ścieżka Życia</div>
        {LIFEPATH_SHEET_FIELDS.map((entry) => (
          <div key={entry.field} className={`cp-field cp-row ${entry.wide ? 'cp-span2' : ''}`}>
            <span className="cp-label">{entry.label}</span>
            <input
              type="text"
              maxLength={LIFEPATH_LINE_MAX_LENGTH}
              value={lifepath[entry.field]}
              onChange={(e) => writeLifepath({ [entry.field]: e.target.value })}
              aria-label={entry.label}
            />
          </div>
        ))}
      </div>

      <LifepathPeople
        title="Przyjaciele"
        people={lifepath.friends}
        noteLabel="Kim jest dla ciebie"
        onChange={(friends) => writeLifepath({ friends })}
      />
      <LifepathPeople
        title="Tragiczna historia miłosna"
        people={lifepath.tragicLoves}
        noteLabel="Jak to się skończyło"
        onChange={(tragicLoves) => writeLifepath({ tragicLoves })}
      />
      <LifepathEnemies enemies={lifepath.enemies} onChange={(e) => writeLifepath({ enemies: e })} />

      {lifepath.roleAnswers.length > 0 && (
        <div className="cp-panel cp-lifepath">
          <div className="cp-bar cp-bar--plain">Ścieżka Życia Roli</div>
          {lifepath.roleAnswers.map((answer, index) => (
            <div key={answer.id} className="cp-field cp-row cp-span2">
              <span className="cp-label">{answer.question}</span>
              <input
                type="text"
                maxLength={LIFEPATH_LINE_MAX_LENGTH}
                value={answer.answer}
                onChange={(e) => {
                  const roleAnswers = lifepath.roleAnswers.map((row, i) =>
                    i === index ? { ...row, answer: e.target.value } : row,
                  );
                  writeLifepath({ roleAnswers });
                }}
                aria-label={answer.question}
              />
            </div>
          ))}
        </div>
      )}

      <ReputationSection character={character} data={data} saveData={saveData} />
    </div>
  );
}

/**
 * Przyjaciele i dawne miłości — dwie listy o tym samym kształcie (imię plus
 * jedno zdanie), więc jeden komponent. Wrogowie mają cztery kolumny i własny.
 */
function LifepathPeople({
  title,
  people,
  noteLabel,
  onChange,
}: {
  title: string;
  people: CpredLifepathPerson[];
  noteLabel: string;
  onChange: (people: CpredLifepathPerson[]) => void;
}) {
  function patch(index: number, fields: Partial<CpredLifepathPerson>) {
    onChange(people.map((row, i) => (i === index ? { ...row, ...fields } : row)));
  }

  return (
    <div className="cp-panel cp-lifepath-group">
      <div className="cp-bar cp-bar--plain">
        {title}
        <button
          type="button"
          className="cp-bar-add"
          title={`Dopisz — ${title.toLowerCase()}`}
          aria-label={`Dopisz — ${title.toLowerCase()}`}
          disabled={people.length >= LIFEPATH_GROUP_MAX}
          onClick={() => onChange([...people, emptyLifepathPerson(newRowId())])}
        >
          +
        </button>
      </div>
      {people.length === 0 ? (
        <div className="cp-field cp-body-list-empty">—</div>
      ) : (
        people.map((person, index) => (
          <div key={person.id} className="cp-lifepath-person">
            <div className="cp-field cp-row">
              <span className="cp-label">Kto</span>
              <input
                type="text"
                maxLength={LIFEPATH_LINE_MAX_LENGTH}
                value={person.name}
                placeholder="Imię albo ksywa"
                onChange={(e) => patch(index, { name: e.target.value })}
                aria-label={`${title} — kto`}
              />
            </div>
            <div className="cp-field cp-row">
              <span className="cp-label">{noteLabel}</span>
              <input
                type="text"
                maxLength={LIFEPATH_LINE_MAX_LENGTH}
                value={person.note}
                onChange={(e) => patch(index, { note: e.target.value })}
                aria-label={`${title} — ${noteLabel}`}
              />
            </div>
            <button
              type="button"
              className="small-button character-delete"
              title="Usuń z listy"
              aria-label="Usuń z listy"
              onClick={() => onChange(people.filter((_, i) => i !== index))}
            >
              ✕
            </button>
          </div>
        ))
      )}
    </div>
  );
}

/** Wrogowie: cztery kolumny tabeli z s. 51, każda jako osobne pole. */
function LifepathEnemies({
  enemies,
  onChange,
}: {
  enemies: CpredLifepathEnemy[];
  onChange: (enemies: CpredLifepathEnemy[]) => void;
}) {
  function patch(index: number, fields: Partial<CpredLifepathEnemy>) {
    onChange(enemies.map((row, i) => (i === index ? { ...row, ...fields } : row)));
  }

  return (
    <div className="cp-panel cp-lifepath-group">
      <div className="cp-bar cp-bar--plain">
        Wrogowie
        <button
          type="button"
          className="cp-bar-add"
          title="Dopisz wroga"
          aria-label="Dopisz wroga"
          disabled={enemies.length >= LIFEPATH_GROUP_MAX}
          onClick={() => onChange([...enemies, emptyLifepathEnemy(newRowId())])}
        >
          +
        </button>
      </div>
      {enemies.length === 0 ? (
        <div className="cp-field cp-body-list-empty">—</div>
      ) : (
        enemies.map((enemy, index) => (
          <div key={enemy.id} className="cp-lifepath-enemy">
            <div className="cp-field cp-row cp-span2">
              <span className="cp-label">Kto</span>
              <input
                type="text"
                maxLength={LIFEPATH_LINE_MAX_LENGTH}
                value={enemy.name}
                placeholder="Imię albo ksywa"
                onChange={(e) => patch(index, { name: e.target.value })}
                aria-label="Wróg — kto"
              />
              <button
                type="button"
                className="small-button character-delete"
                title="Usuń wroga"
                aria-label="Usuń wroga"
                onClick={() => onChange(enemies.filter((_, i) => i !== index))}
              >
                ✕
              </button>
            </div>
            {LIFEPATH_ENEMY_COLUMNS.map((column) => (
              <div key={column.field} className="cp-field cp-row">
                <span className="cp-label">{column.label}</span>
                <input
                  type="text"
                  maxLength={LIFEPATH_LINE_MAX_LENGTH}
                  value={enemy[column.field]}
                  onChange={(e) => patch(index, { [column.field]: e.target.value })}
                  aria-label={`Wróg — ${column.label}`}
                />
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
