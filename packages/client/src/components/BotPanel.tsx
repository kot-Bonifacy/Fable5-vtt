import { useEffect, useState, type FormEvent } from 'react';
import type { BotAutonomy } from '@vtt/shared';
import {
  BOT_AUTONOMY_LABELS,
  BOT_AUTONOMY_MODES,
  BOT_TYPE_LABELS,
  CREATURE_MODE_LABELS,
  CREATURE_SPECIES_LABELS,
  CREATURE_TEMPERAMENT_LABELS,
  MAX_CHAT_MESSAGE_LENGTH,
} from '@vtt/shared';
import {
  askBotToAct,
  createBot,
  deleteBot,
  duplicateBot,
  sayAsBot,
  stopBots,
  updateBot,
} from '../socket.js';
import { confirmDestructive } from '../confirm.js';
import { useAiStore } from '../stores/aiStore.js';
import { ensureBotTemplatesLoaded, useBotStore } from '../stores/botStore.js';
import { useChatStore } from '../stores/chatStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { aiBadgeText, aiReasonLine, aiUnavailableMessage } from '../ai-status.js';

function ackErrorText(code: string): string {
  switch (code) {
    case 'INVALID_NAME':
      return 'Imię bota musi mieć od 1 do 48 znaków.';
    case 'NAME_TAKEN':
      return 'To imię nosi już gracz albo inny bot — przy stole imiona muszą być unikalne.';
    case 'INVALID_DATA':
      return 'Szablon zawiera nieprawidłowe dane.';
    case 'BOT_NOT_FOUND':
      return 'Nie znaleziono bota — odśwież stronę.';
    case 'SCENE_NOT_FOUND':
      return 'Nie znaleziono scenki — odśwież stronę.';
    case 'BOT_EMPTY_MESSAGE':
      return 'Wpisz treść wypowiedzi.';
    case 'AI_UNAVAILABLE':
      return aiUnavailableMessage('AI Gateway nie odpowiada — bot nie wykona akcji.');
    case 'TARGET_NOT_FOUND':
      return 'Wskazany gracz nie należy do tej kampanii.';
    case 'NO_CAMPAIGN':
      return 'Brak aktywnej kampanii.';
    default:
      return `Błąd: ${code}`;
  }
}

/**
 * GM-only side-panel tab: the campaign's bot roster. Creating from an
 * archetype, activating for the current session (stage 11 lets active bots
 * speak on chat), duplicating, archiving and deleting. The profile itself is
 * edited in a floating window, so the map stays visible during a session.
 */
export function BotPanel() {
  const bots = useBotStore((s) => s.bots);
  const order = useBotStore((s) => s.order);
  const templates = useBotStore((s) => s.templates);
  const openEditor = useBotStore((s) => s.openEditor);
  const aiStatus = useAiStore((s) => s.status);
  const available = aiStatus.available;
  const reasonLine = aiReasonLine(aiStatus);

  const scenes = useSceneStore((s) => s.scenes);
  const botActivity = useChatStore((s) => s.botActivity);

  const [templateId, setTemplateId] = useState('');
  const [newName, setNewName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sayBotId, setSayBotId] = useState('');
  const [sayText, setSayText] = useState('');
  const [actBotId, setActBotId] = useState('');
  const [actText, setActText] = useState('');
  const [acting, setActing] = useState(false);

  useEffect(() => {
    ensureBotTemplatesLoaded();
  }, []);

  const template = templates.find((entry) => entry.id === templateId) ?? null;

  async function submitCreate(event: FormEvent) {
    event.preventDefault();
    const name = (newName.trim() || template?.name || '').trim();
    if (name.length === 0) return;
    setError(null);
    const ack = await createBot({ name, ...(template ? { data: template.data } : {}) });
    if (!ack.ok) {
      setError(ackErrorText(ack.error));
      return;
    }
    setNewName('');
    if (ack.data) openEditor(ack.data.id);
  }

  async function toggle(
    botId: string,
    patch: { active?: boolean; archived?: boolean; sceneId?: string | null },
  ) {
    const ack = await updateBot(botId, patch);
    if (!ack.ok) setError(ackErrorText(ack.error));
  }

  /** Szybka zmiana pola profilu bez otwierania edytora (tryb autonomii). */
  async function toggleData(botId: string, patch: Record<string, unknown>) {
    const ack = await updateBot(botId, { data: patch });
    if (!ack.ok) setError(ackErrorText(ack.error));
  }

  /** „Mów jako" — the same server path as `/jako` on chat, no model involved. */
  async function submitSay(event: FormEvent) {
    event.preventDefault();
    const text = sayText.trim();
    if (!sayBotId || text.length === 0) return;
    setError(null);
    const ack = await sayAsBot({ botId: sayBotId, text });
    if (!ack.ok) {
      setError(ackErrorText(ack.error));
      return;
    }
    setSayText('');
  }

  /**
   * „Poproś o akcję" (etap 20a) — pewna droga do przebiegu decyzyjnego, z
   * pominięciem detektora prośby z czatu. Detektor jest wygodą; ten przycisk
   * jest gwarancją, i dlatego istnieje mimo tego, że to samo zdanie zwykle
   * zadziała wpisane na czat.
   */
  async function submitAct(event: FormEvent) {
    event.preventDefault();
    const request = actText.trim();
    if (!actBotId || request.length === 0) return;
    setError(null);
    setActing(true);
    const ack = await askBotToAct(actBotId, request);
    setActing(false);
    if (!ack.ok) {
      setError(ackErrorText(ack.error));
      return;
    }
    setActText('');
  }

  async function remove(botId: string, name: string) {
    if (!confirmDestructive(`Usunąć bota „${name}”?`)) return;
    const ack = await deleteBot(botId);
    if (!ack.ok) setError(ackErrorText(ack.error));
  }

  async function copy(botId: string) {
    const ack = await duplicateBot(botId);
    if (!ack.ok) {
      setError(ackErrorText(ack.error));
      return;
    }
    if (ack.data) openEditor(ack.data.id);
  }

  const visible = order.filter((id) => showArchived || !bots[id]?.archived);
  const activeCount = order.filter((id) => bots[id]?.active).length;

  return (
    <div className="bot-panel">
      <div className="bot-panel-head">
        <span className={`badge ${available ? 'badge--ok' : 'badge--off'}`}>
          {available ? 'model gotowy' : aiBadgeText(aiStatus)}
        </span>
        <span className="bot-panel-count">
          aktywne w sesji: {activeCount}/{order.length}
        </span>
      </div>
      {!available && (
        <p className="ai-form-hint">
          {reasonLine
            ? `${reasonLine} Profile edytujesz normalnie, a stół gra dalej bez botów.`
            : 'Profile edytujesz normalnie — rozmowa testowa wymaga uruchomionego AI Gateway.'}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="placeholder-text">Brak botów — utwórz pierwszego z szablonu poniżej.</p>
      ) : (
        <ul className="bot-list">
          {visible.map((id) => {
            const bot = bots[id];
            if (!bot) return null;
            const lessons = bot.data.lessons.filter((lesson) => lesson.enabled).length;
            return (
              <li key={id} className={`bot-row ${bot.archived ? 'bot-row--archived' : ''}`}>
                <button
                  type="button"
                  className="bot-open"
                  onClick={() => openEditor(id)}
                  title="Otwórz edytor bota"
                >
                  {bot.portraitUrl ? (
                    <img className="character-thumb" src={bot.portraitUrl} alt="" />
                  ) : (
                    <span className="character-thumb character-thumb--empty" aria-hidden>
                      ☻
                    </span>
                  )}
                  <span className="character-row-text">
                    <span className="character-row-name">{bot.name}</span>
                    <span className="character-row-meta">
                      {bot.data.animal
                        ? `${CREATURE_SPECIES_LABELS[bot.data.animal.species]} · ${CREATURE_TEMPERAMENT_LABELS[bot.data.animal.temperament]} · ${CREATURE_MODE_LABELS[bot.data.autonomy === 'auto' ? 'auto' : 'manual']}`
                        : BOT_TYPE_LABELS[bot.data.type]}
                      {lessons > 0 ? ` · wnioski: ${lessons}` : ''}
                      {bot.archived ? ' · archiwum' : ''}
                    </span>
                  </span>
                </button>
                <span className="bot-row-actions">
                  <label
                    className="bot-active"
                    title={
                      bot.data.animal
                        ? 'Odznacz, żeby zatrzymać psa — jego turę gra wtedy właściciel ręką'
                        : 'Bot bierze udział w bieżącej sesji'
                    }
                  >
                    <input
                      type="checkbox"
                      checked={bot.active}
                      onChange={(e) => void toggle(id, { active: e.target.checked })}
                    />
                    <span>w sesji</span>
                  </label>
                  {/* Pies (83d): przypięcie, autonomia, kopia i usunięcie należą do karty. */}
                  {!bot.data.animal && (
                    <>
                      <select
                        className="bot-scene-pin"
                        value={bot.sceneId ?? ''}
                        onChange={(e) => void toggle(id, { sceneId: e.target.value || null })}
                        title="Przypnij do scenki: tam bot podtrzymuje rozmowę bez wołania po imieniu"
                      >
                        <option value="">wołany po imieniu</option>
                        {scenes.map((scene) => (
                          <option key={scene.id} value={scene.id}>
                            w scenie: {scene.name}
                          </option>
                        ))}
                      </select>
                      <select
                        className="bot-autonomy-pin"
                        value={bot.data.autonomy}
                        disabled={bot.data.type === 'gm_assistant'}
                        onChange={(e) =>
                          void toggleData(id, { autonomy: e.target.value as BotAutonomy })
                        }
                        title="Ile bot może zrobić sam w mechanice"
                      >
                        {BOT_AUTONOMY_MODES.map((mode) => (
                          <option key={mode} value={mode}>
                            {BOT_AUTONOMY_LABELS[mode]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="small-button"
                        onClick={() => void copy(id)}
                        title="Duplikuj profil"
                        aria-label="Duplikuj profil"
                      >
                        ⧉
                      </button>
                      <button
                        type="button"
                        className="small-button"
                        onClick={() => void toggle(id, { archived: !bot.archived })}
                        title={bot.archived ? 'Przywróć z archiwum' : 'Archiwizuj'}
                      >
                        {bot.archived ? '↩' : '▤'}
                      </button>
                      <button
                        type="button"
                        className="small-button character-delete"
                        onClick={() => void remove(id, bot.name)}
                        title="Usuń bota"
                        aria-label="Usuń bota"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {order.some((id) => bots[id]?.archived) && (
        <label className="ai-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          <span>Pokaż archiwum</span>
        </label>
      )}

      {botActivity.length > 0 && (
        <div className="bot-activity">
          <span className="chat-note">
            {botActivity[0]?.state === 'typing'
              ? `${botActivity[0]?.name} pisze…`
              : 'boty w kolejce'}
            {botActivity.length > 1 ? ` (w kolejce: ${botActivity.length - 1})` : ''}
          </span>
          <button type="button" className="small-button" onClick={() => stopBots()}>
            Przerwij
          </button>
        </div>
      )}

      <form className="scene-editor-row bot-say" onSubmit={(e) => void submitSay(e)}>
        <select value={sayBotId} onChange={(e) => setSayBotId(e.target.value)} title="Mów jako">
          <option value="">Mów jako…</option>
          {order
            .filter((id) => !bots[id]?.archived && !bots[id]?.data.animal)
            .map((id) => (
              <option key={id} value={id}>
                {bots[id]?.name}
              </option>
            ))}
        </select>
        <input
          type="text"
          maxLength={MAX_CHAT_MESSAGE_LENGTH}
          placeholder="Kwestia NPC-a (to samo robi /jako)"
          value={sayText}
          onChange={(e) => setSayText(e.target.value)}
        />
        <button
          type="submit"
          className="small-button"
          disabled={!sayBotId || sayText.trim().length === 0}
        >
          Powiedz
        </button>
      </form>

      <form className="scene-editor-row bot-say" onSubmit={(e) => void submitAct(e)}>
        <select
          value={actBotId}
          onChange={(e) => setActBotId(e.target.value)}
          title="Poproś o akcję"
        >
          <option value="">Poproś o akcję…</option>
          {order
            .filter(
              (id) =>
                !bots[id]?.archived &&
                !bots[id]?.data.animal &&
                bots[id]?.data.type !== 'gm_assistant',
            )
            .map((id) => (
              <option key={id} value={id}>
                {bots[id]?.name}
              </option>
            ))}
        </select>
        <input
          type="text"
          maxLength={MAX_CHAT_MESSAGE_LENGTH}
          placeholder="np. rzuć na Percepcję"
          value={actText}
          onChange={(e) => setActText(e.target.value)}
        />
        <button
          type="submit"
          className="small-button"
          disabled={!actBotId || actText.trim().length === 0 || acting || !available}
        >
          {acting ? '…' : 'Poproś'}
        </button>
      </form>

      <form className="scene-editor-row bot-create" onSubmit={(e) => void submitCreate(e)}>
        <select
          value={templateId}
          onChange={(e) => setTemplateId(e.target.value)}
          title="Archetyp startowy"
        >
          <option value="">Pusty profil</option>
          {templates.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          maxLength={48}
          placeholder={template ? template.name : 'Imię bota'}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button
          type="submit"
          className="small-button"
          disabled={newName.trim().length === 0 && !template}
        >
          Utwórz
        </button>
      </form>
      {template && <p className="ai-form-hint">{template.description}</p>}

      {error && <p className="auth-error">{error}</p>}
    </div>
  );
}
