import type { CpredCreationDraft, CpredCreationMethod } from '@vtt/shared';
import {
  CPRED_CREATION_METHOD_LABELS,
  CPRED_CREATION_METHODS,
  creationChangeEffect,
  creationDataOf,
  creationSkillPool,
  ROLE_GM,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import type { CreatorQuestion } from './CreatorDialog.js';
import { useCreationShopRules } from './shop-rules.js';

export function RoleStep({
  draft,
  ask,
}: {
  draft: CpredCreationDraft;
  ask: (question: CreatorQuestion) => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const patch = useCreationStore((s) => s.patch);
  const entriesById = useCompendiumStore((s) => s.entries);
  const shopRules = useCreationShopRules();
  const data = creationDataOf(registry);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // Decyzja MG z 24.09: the GM chose the method with the consent.
  const methodLocked = draft.methodFixed && !isGm;
  const skillPool = creationSkillPool(data, draft);

  /**
   * Naprawa 2b: a change that takes something off the draft asks first, with
   * the list read off the same merge the server applies. A change that loses
   * nothing (the first Role, a method switch on an empty draft) goes straight.
   */
  function change(next: { method: CpredCreationMethod } | { roleId: string }) {
    const current = useCreationStore.getState().draft ?? draft;
    const effect = creationChangeEffect(
      current,
      next,
      data,
      registry,
      (entryId: string) => entriesById[entryId],
      shopRules,
    );
    if (effect.lost.length === 0) {
      void patch(next);
      return;
    }
    const title =
      'method' in next
        ? `Zmienić metodę na „${CPRED_CREATION_METHOD_LABELS[next.method]}”?`
        : `Zmienić Rolę na: ${registry.roles.find((role) => role.id === next.roleId)?.name ?? next.roleId}?`;
    ask({
      title,
      lost: effect.lost,
      notes: effect.notes,
      confirmLabel: 'method' in next ? 'Zmień metodę' : 'Zmień Rolę',
      onConfirm: () => void patch(next),
    });
  }

  return (
    <div className="creator-step">
      <fieldset className="creator-methods">
        <legend>Metoda tworzenia</legend>
        {CPRED_CREATION_METHODS.map((method) => (
          <label
            key={method}
            className={`creator-method ${
              methodLocked && draft.method !== method ? 'creator-method--locked' : ''
            }`}
            title={
              methodLocked && draft.method !== method
                ? 'Metodę ustalił MG, udzielając zgody na postać.'
                : undefined
            }
          >
            <input
              type="radio"
              name="creation-method"
              checked={draft.method === method}
              disabled={methodLocked && draft.method !== method}
              onChange={() => change({ method })}
            />
            <span>
              <strong>{CPRED_CREATION_METHOD_LABELS[method]}</strong>
              <span className="creator-method-note">
                {method === 'edgerunner'
                  ? `1k10 na każdą Cechę z szablonu Roli · ${skillPool} pkt na 20 umiejętności Roli`
                  : `pula punktów na Cechy · ${skillPool} pkt na dowolne umiejętności`}
              </span>
            </span>
          </label>
        ))}
        {methodLocked && (
          <p className="creator-hint">Metodę i pulę punktów ustalił MG, udzielając zgody.</p>
        )}
        {/* Naprawa 2b: the window lists the losses before the change is made. */}
        <p className="creator-hint">
          Zmiana metody albo Roli może skasować wpisane Cechy, umiejętności, koszyk i odpowiedzi
          Ścieżki Życia Roli — kreator najpierw pokaże, co dokładnie przepadnie. Wylosowane rzuty
          Cech zostają zawsze.
        </p>
      </fieldset>

      {draft.roleId === null && (
        <p className="creator-notice">Wybierz Rolę — od niej zależą Cechy i lista umiejętności.</p>
      )}
      <div className="creator-roles" data-creation-field="roleId">
        {data.roles.map((role) => {
          const definition = registry.roles.find((entry) => entry.id === role.id);
          const chosen = draft.roleId === role.id;
          return (
            <button
              key={role.id}
              type="button"
              className={`creator-role ${chosen ? 'creator-role--chosen' : ''}`}
              aria-pressed={chosen}
              onClick={() => {
                if (!chosen) change({ roleId: role.id });
              }}
            >
              <strong className="creator-role-name">
                {definition?.name ?? role.id}
                {chosen && <span className="creator-role-check">✓ wybrana</span>}
              </strong>
              {definition?.summary && (
                <span className="creator-role-summary">{definition.summary}</span>
              )}
              <span className="creator-role-ability">
                Zdolność Specjalna: {/* #71: „Zmysł Walki 4” nie łamie się przed liczbą. */}
                <span className="creator-role-ability-name">
                  {definition?.ability ?? '—'} {data.roleAbilityStart}
                </span>
              </span>
              <span className="creator-role-skills">
                {role.skills.length} umiejętności na liście Roli
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
