import { useEffect, useState, type FormEvent } from 'react';
import type {
  SceneKind,
  SceneSummary,
  SceneTemplateCreateResult,
  SceneTemplateSummary,
} from '@vtt/shared';
import { confirmDestructive } from '../confirm.js';
import { noteAck, notifyInfo } from '../notices.js';
import { readinessKey } from '../session-readiness.js';
import {
  activateScene,
  createScene,
  createSceneFromTemplate,
  deleteScene,
  listSceneTemplates,
  resetScene,
  viewScene,
} from '../socket.js';
import { useChatStore } from '../stores/chatStore.js';
import { useSceneStore } from '../stores/sceneStore.js';

/**
 * Czego kopia wzorca nie dostała: wpisy spoza kompendium kampanii i sklepy,
 * które stoją bez „między sesjami”, bo kampania ma już czynny pod tym szyldem,
 * a od etapu 87 także zwierzęta, które ktoś już kupił.
 */
function noteTemplateGaps(title: string, result: SceneTemplateCreateResult) {
  if (result.missing.length > 0) {
    notifyInfo(
      `Kompendium tej kampanii nie zna: ${result.missing.join(', ')}. Scena stoi bez tych rzeczy — dołóż je ręcznie.`,
      { title },
    );
  }
  if (result.quietShops.length > 0) {
    notifyInfo(
      `Sklep ${result.quietShops.map((name) => `„${name}”`).join(', ')} jest już czynny między sesjami w innej kopii tej sceny — nowy działa tylko przy stole. Starą kopię usuń albo zresetuj zamiast dodawać nową.`,
      { title },
    );
  }
  if (result.takenAnimals.length > 0) {
    notifyInfo(
      `Zwierzę ze sklepu tej sceny ma już właściciela (${result.takenAnimals.map((name) => `„${name}”`).join(', ')}), więc nie wróciło na ladę. Inne dodasz na karcie handlarza, w sekcji „Sklep”.`,
      { title },
    );
  }
}

/** Ile sekund „Bez miejsca startu — aktywuj?” czeka na drugie kliknięcie. */
const CONFIRM_MS = 5000;

function SceneRow({
  scene,
  isViewed,
  onEdit,
}: {
  scene: SceneSummary;
  isViewed: boolean;
  onEdit: (sceneId: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  // W trakcie sesji aktywacja przenosi graczy od razu (15.10): scena bez
  // miejsca startu stawia ich figury na środku mapy, więc pytamy drugim
  // kliknięciem, jak „Zakończ sesję”. W przygotowaniu brak stoi w „Czeka na MG”.
  const live = useChatStore((s) => (s.campaign?.sessionStartedAt ?? null) !== null);
  const warn = live && !scene.hasSpawn;

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  function activate() {
    if (warn && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    void activateScene(scene.id);
  }

  async function remove() {
    if (!confirmDestructive(`Usunąć scenę „${scene.name}”?`)) return;
    const ack = await deleteScene(scene.id);
    noteAck('scene', ack, (code) =>
      code === 'SCENE_ACTIVE' ? 'Najpierw aktywuj inną scenę.' : 'Błąd usuwania.',
    );
  }

  async function reset() {
    const warning = scene.active
      ? `Zresetować scenę „${scene.name}”? Gracze są na niej teraz — dostaną ją świeżą ze wzorca, a ich figury staną na starcie.`
      : `Zresetować scenę „${scene.name}”? Wraca do stanu ze wzorca — z nowymi kartami NPC-ów, sklepami i Siecią.`;
    if (!confirmDestructive(warning)) return;
    const ack = await resetScene(scene.id);
    if (
      !noteAck('scene', ack, (code) =>
        code === 'COMBAT_ACTIVE'
          ? 'Na tej scenie trwa walka — najpierw ją zakończ.'
          : code === 'TEMPLATE_NOT_FOUND'
            ? 'Tej sceny przykładowej już nie ma na serwerze.'
            : 'Błąd resetu sceny.',
      )
    )
      return;
    if (ack.data) noteTemplateGaps(scene.name, ack.data);
  }

  return (
    <li
      className={`scene-row ${isViewed ? 'scene-row--viewed' : ''}`}
      data-attention={scene.active && !scene.hasSpawn ? readinessKey.spawn(scene.id) : undefined}
    >
      <div className="scene-row-main">
        <span className="scene-row-name">{scene.name}</span>
        {scene.active && <span className="badge badge--ok">aktywna</span>}
        {isViewed && !scene.active && <span className="badge badge--off">podgląd</span>}
      </div>
      <div className="scene-row-actions">
        {!isViewed && (
          <button type="button" className="small-button" onClick={() => void viewScene(scene.id)}>
            Pokaż
          </button>
        )}
        <button type="button" className="small-button" onClick={() => onEdit(scene.id)}>
          Edytuj
        </button>
        {scene.fromTemplate && (
          <button
            type="button"
            className="small-button"
            title="Wstawia tę scenę od nowa ze sceny przykładowej — karty NPC-ów, sklepy, auta i Sieć starej kopii znikają razem z nią"
            onClick={() => void reset()}
          >
            Resetuj
          </button>
        )}
        {!scene.active && (
          <>
            <button
              type="button"
              className={`small-button${confirming ? ' session-end--confirm' : ''}`}
              onClick={activate}
              title={
                warn
                  ? 'Ta scena nie ma miejsca startu — figury graczy staną na środku mapy'
                  : undefined
              }
            >
              {confirming ? 'Bez startu — aktywuj?' : 'Aktywuj'}
            </button>
            <button
              type="button"
              className="small-button small-button--danger"
              onClick={() => void remove()}
            >
              Usuń
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/**
 * Sceny przykładowe (etap 66): gotowe wzorce z repo, wspólne dla każdego MG.
 * Lista ładuje się dopiero przy rozwinięciu — panel scen otwiera się często,
 * a wzorce ogląda się rzadko. „Dodaj do kampanii” zakłada zwykłą, własną
 * kopię i od razu ją pokazuje; wzorzec zostaje nietknięty.
 */
function SceneTemplates() {
  const [templates, setTemplates] = useState<SceneTemplateSummary[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    if (templates !== null) return;
    const ack = await listSceneTemplates();
    setTemplates(ack.ok && ack.data ? ack.data : []);
  }

  async function add(template: SceneTemplateSummary) {
    setBusyId(template.id);
    const ack = await createSceneFromTemplate(template.id);
    setBusyId(null);
    if (!noteAck('scene', ack, () => 'Nie udało się dodać sceny przykładowej.')) return;
    if (!ack.data) return;
    await viewScene(ack.data.sceneId);
    noteTemplateGaps(template.name, ack.data);
  }

  return (
    <details
      className="scene-templates"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) void load();
      }}
    >
      <summary title="Gotowe sceny do testów i szybkiego użycia — wspólne dla wszystkich MG">
        Przykładowe
      </summary>
      {templates === null ? (
        <p className="placeholder-text">Wczytuję…</p>
      ) : templates.length === 0 ? (
        <p className="placeholder-text">Brak scen przykładowych.</p>
      ) : (
        <ul className="scene-list">
          {templates.map((template) => (
            <li key={template.id} className="scene-row" title={template.description}>
              <div className="scene-row-main">
                <span className="scene-row-name">{template.name}</span>
                <span className="badge badge--off">
                  {template.kind === 'chase' ? 'pościg' : 'mapa'}
                </span>
              </div>
              <div className="scene-row-actions">
                <button
                  type="button"
                  className="small-button"
                  disabled={busyId !== null}
                  title="Zakłada w tej kampanii własną kopię: scenę z autami, kartami NPC-ów, ścianami, gniazdami Sieci i notatkami MG"
                  onClick={() => void add(template)}
                >
                  {busyId === template.id ? 'Dodaję…' : 'Dodaj do kampanii'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function ScenePanel() {
  const scenes = useSceneStore((s) => s.scenes);
  const viewedId = useSceneStore((s) => s.scene?.id ?? null);
  const [newName, setNewName] = useState('');
  // Etap 65b: rodzaj nowej sceny — zwykła mapa albo pościg z bieżnią.
  const [newKind, setNewKind] = useState<SceneKind>('map');
  // Edycja sceny to osobne okno (`SceneConfigWindow`, 15.10) — panel je tylko otwiera.
  const setEditorOpen = useSceneStore((s) => s.setEditorOpen);
  const setChaseWizardOpen = useSceneStore((s) => s.setChaseWizardOpen);

  async function create(event: FormEvent) {
    event.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length === 0) return;
    const ack = await createScene(trimmed, newKind);
    if (ack.ok && ack.data) {
      setNewName('');
      await viewScene(ack.data.id);
      // Nowy pościg prowadzi kreator krok po kroku (zlecenie MG z 03.11),
      // zwykła mapa — jak dotąd — Edycja sceny.
      if (newKind === 'chase') {
        setEditorOpen(false);
        setChaseWizardOpen(true);
      } else {
        setChaseWizardOpen(false);
        setEditorOpen(true);
      }
    }
  }

  async function edit(sceneId: string) {
    if (sceneId !== viewedId) {
      const ack = await viewScene(sceneId);
      if (!ack.ok) return;
    }
    setChaseWizardOpen(false);
    setEditorOpen(true);
  }

  return (
    <div className="scene-panel">
      <ul className="scene-list">
        {scenes.length === 0 && (
          <p className="placeholder-text">Brak scen — utwórz pierwszą poniżej.</p>
        )}
        {scenes.map((scene) => (
          <SceneRow
            key={scene.id}
            scene={scene}
            isViewed={scene.id === viewedId}
            onEdit={(id) => void edit(id)}
          />
        ))}
      </ul>

      <SceneTemplates />

      <form className="scene-create-form" onSubmit={(e) => void create(e)}>
        <input
          type="text"
          maxLength={64}
          placeholder="Nazwa nowej sceny"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <select
          aria-label="Rodzaj nowej sceny"
          title="Pościg: droga przewija się pod autami, a postacie siedzą w fotelach — „Utwórz” otwiera kreator pościgu"
          value={newKind}
          onChange={(e) => setNewKind(e.target.value === 'chase' ? 'chase' : 'map')}
        >
          <option value="map">Mapa</option>
          <option value="chase">Pościg</option>
        </select>
        <button className="primary-button" type="submit" disabled={newName.trim().length === 0}>
          Utwórz
        </button>
      </form>
    </div>
  );
}
