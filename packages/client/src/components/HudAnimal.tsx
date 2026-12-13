import { useState } from 'react';
import type { CreatureBody, CreatureSound } from '@vtt/shared';
import { CREATURE_BODY, CREATURE_BODY_LABELS, CREATURE_SOUND_LABELS } from '@vtt/shared';
import { notifyRefusal } from '../notices.js';
import { animalErrorText, animalVoice } from '../socket.js';
import { HudIcon } from './HudIcon.js';
import { useHudTip } from './HudTip.js';

/**
 * Wiersz „Głos” w lewej belce przy figurze psa — **tylko u MG** (zlecenie MG
 * z 13.12.2026; serwer odmawia graczowi). Etap 83c2, decyzje z 11.12: trzy ikony — Szczeknij, Warknij, Zaskomlij — i jedno
 * rozwijane menu z resztą dźwięków i mową ciała. Klik wysyła sam klucz
 * (`animal:voice`), a wiersz czatu i dymek składa serwer ze słownika gatunku:
 * pies nigdy nie dostaje tekstu od gracza.
 *
 * Wiersz stanu jak „Wzrok” (MG 29.11: stan i głos postaci nie stoją
 * w „Akcjach”), bez ramek i napisów — nazwę mówi dymek.
 */

/** Trzy dźwięki na wierzchu (decyzja MG z 11.12). */
const MAIN_SOUNDS: readonly { sound: CreatureSound; icon: string }[] = [
  { sound: 'bark', icon: 'voice-bark' },
  { sound: 'growl', icon: 'voice-growl' },
  { sound: 'whine', icon: 'voice-whine' },
];

/** Reszta dźwięków w rozwijanym menu, w kolejności od najgłośniejszego. */
const MORE_SOUNDS: readonly CreatureSound[] = ['bark_loud', 'growl_low', 'yelp', 'howl'];

const MORE_BODY: readonly CreatureBody[] = CREATURE_BODY.filter((body) => body !== 'none');

export function AnimalVoiceBar({ characterId }: { characterId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function speak(sound: CreatureSound, body: CreatureBody) {
    if (busy) return;
    setBusy(true);
    const ack = await animalVoice({ characterId, sound, body });
    setBusy(false);
    if (!ack.ok) notifyRefusal('action', animalErrorText(ack.error));
  }

  return (
    <div className="hud-voice" data-testid="hud-voice">
      <div className="hud-sight" role="group" aria-label="Głos">
        {MAIN_SOUNDS.map(({ sound, icon }) => (
          <VoiceButton
            key={sound}
            icon={icon}
            label={CREATURE_SOUND_LABELS[sound]}
            disabled={busy}
            onClick={() => {
              setOpen(false);
              void speak(sound, 'none');
            }}
          />
        ))}
        <VoiceButton
          icon="voice-more"
          label="Więcej: dźwięki i mowa ciała"
          open={open}
          onClick={() => setOpen((current) => !current)}
        />
      </div>
      {open && (
        <ul className="hud-modes hud-voice-more" aria-label="Więcej dźwięków i gestów">
          {MORE_SOUNDS.map((sound) => (
            <li key={sound}>
              <button
                type="button"
                className="hud-mode"
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  void speak(sound, 'none');
                }}
              >
                <span className="hud-mode-name">{CREATURE_SOUND_LABELS[sound]}</span>
              </button>
            </li>
          ))}
          <li className="hud-voice-heading" aria-hidden>
            Mowa ciała
          </li>
          {MORE_BODY.map((body) => (
            <li key={body}>
              <button
                type="button"
                className="hud-mode"
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  void speak('none', body);
                }}
              >
                <span className="hud-mode-name">{CREATURE_BODY_LABELS[body]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VoiceButton({
  icon,
  label,
  open,
  disabled,
  onClick,
}: {
  icon: string;
  label: string;
  /** Tylko przycisk menu: czy rozwinięte. */
  open?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const tip = useHudTip({ title: label });
  return (
    <button
      type="button"
      className={`hud-sight-mode hud-voice-sound${open ? ' hud-sight-mode--on' : ''}`}
      disabled={disabled}
      {...(open !== undefined ? { 'aria-expanded': open } : {})}
      onClick={onClick}
      {...tip}
    >
      <HudIcon name={icon} className="hud-sight-icon" />
      <span className="visually-hidden">{label}</span>
    </button>
  );
}
