import { useCallback, useMemo, useState } from 'react';
import {
  type CharacterDeckPayload,
  type CpredCharacterData,
  CYBERDECK_SLOTS_MAX,
  cpredDeckSlotsOf,
  cpredGearDeckRows,
  cpredGearInstallRows,
  cpredInterfaceRank,
  cyberdeckSlotsFree,
  cyberdeckSlotsUsed,
  ROLE_GM,
} from '@vtt/shared';
import { sendDeckAction } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import { NumberStepper } from '../NumberStepper.js';

/**
 * Cyberdek i jego gniazda (etap 26a, jako towar od 48b) — dół zakładki „Ekwipunek".
 *
 * Dek stoi tutaj, a nie na stronie z cyborgizacjami, bo w podręczniku jest
 * sprzętem, nie wszczepem: kupuje się go, wozi w plecaku i wymienia jedną Akcją
 * w Somie. Od etapu 48b (decyzja MG z 10.10) **nic nie bierze się tu
 * z kompendium** — także u MG: dek podłącza się z wiersza Wyposażenia,
 * Program i Ulepszenie wkłada się z Wyposażenia, a wyjęte do niego wracają.
 * Każda zmiana to `character:deck`, bo plecak i gniazda zmieniają się razem.
 *
 * Sekcja pojawia się, gdy postać dek ma, nosi go w plecaku albo jest
 * Netrunnerem (lista „Do zrobienia" prowadzi tu Netrunnera bez deku).
 */
export function CyberdeckSection({
  character,
  data,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const registry = useCharacterStore((s) => s.registry);
  const entriesById = useCompendiumStore((s) => s.entries);
  const lookup = useCallback((id: string) => entriesById[id], [entriesById]);
  const deckRows = useMemo(() => cpredGearDeckRows(data, lookup), [data, lookup]);
  const installRows = useMemo(() => cpredGearInstallRows(data, lookup), [data, lookup]);
  const [busy, setBusy] = useState(false);

  async function act(payload: Omit<CharacterDeckPayload, 'characterId'>) {
    setBusy(true);
    try {
      await sendDeckAction({ characterId: character.id, ...payload });
    } finally {
      setBusy(false);
    }
  }

  const deck = data.cyberdeck;
  if (!deck) {
    if (deckRows.length === 0 && cpredInterfaceRank(data, registry) === null) return null;
    return (
      <div className="cp-panel cp-deck" data-sheet-panel="cyberdeck">
        {/* Wiersz „bez deku" jest polem karty jak każde inne — do 06.09 lista
            rozwijana leżała wprost na czerwonym panelu, bez białego pola pod
            sobą, i był to jedyny taki wiersz w całym arkuszu. */}
        <div className="cp-field cp-row cp-deck--empty">
          <span className="cp-label">Cyberdek</span>
          {deckRows.length === 0 ? (
            <span
              className="placeholder-text"
              title="Dek kupuje się jak sprzęt: w Kompendium, u handlarza albo dostaje od MG."
            >
              Brak deku w Wyposażeniu
            </span>
          ) : (
            <select
              value=""
              disabled={busy}
              title="Dek z Wyposażenia — podłączony znika z listy wyposażenia, odłączony do niej wraca."
              onChange={(event) => {
                if (event.target.value) void act({ action: 'plug', rowId: event.target.value });
              }}
            >
              <option value="">Bez deku — podłącz z Wyposażenia…</option>
              {deckRows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} ({cpredDeckSlotsOf(lookup(row.compendiumId ?? ''))} gniazd)
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
    );
  }

  const used = cyberdeckSlotsUsed(deck);
  const free = cyberdeckSlotsFree(deck);

  return (
    <div className="cp-panel cp-deck" data-sheet-panel="cyberdeck">
      <div className="cp-bar cp-bar--plain">
        <span>{deck.name}</span>
        {/* Etap 79e2 (REK-03): dek wbudowany wszczepem Cyberdek. */}
        {deck.builtIn && (
          <span
            className="cp-deck-tag"
            title="Dek wbudowany w cyberrękę (Cyberdek) — z gniazdem więcej. Nie odpina się; wyjęcie wszczepu u Medyka niszczy dek, a Programy wracają do Wyposażenia."
          >
            w cyberręce
          </span>
        )}
        <span className={`cp-deck-slots ${free === 0 ? 'cp-deck-slots--full' : ''}`}>
          gniazda {used} / {deck.slots}
        </span>
        {isGm && (
          <label
            className="cp-deck-capacity"
            title="Kombinezon Bodyweight i cyberręka z dekiem dokładają gniazdo (s. 208). Zmienia tylko MG."
          >
            <span>Gniazd</span>
            <NumberStepper
              min={Math.max(1, used)}
              max={CYBERDECK_SLOTS_MAX}
              value={deck.slots}
              onChange={(value) => void act({ action: 'slots', slots: value })}
              label="Gniazda cyberdeka"
            />
          </label>
        )}
        {!deck.builtIn && (
          <button
            type="button"
            className="cp-mini-button cp-mini-button--danger"
            title="Odłącz cyberdek — dek i zawartość gniazd wracają do Wyposażenia"
            aria-label="Odłącz cyberdek"
            disabled={busy}
            onClick={() => void act({ action: 'unplug' })}
          >
            ✕
          </button>
        )}
      </div>

      <table className="cp-table cp-deck-table">
        <thead>
          <tr>
            <th>Zawartość gniazd</th>
            <th className="cp-num">ATK</th>
            <th className="cp-num">OBR</th>
            <th className="cp-num">REZ</th>
            <th className="cp-num">Gniazd</th>
            <th aria-label="Wyjmij" />
          </tr>
        </thead>
        <tbody>
          {deck.installed.length === 0 ? (
            <tr>
              <td colSpan={6} className="placeholder-text">
                Dek jest pusty — Programy i Ulepszenia Sprzętowe wkłada się poniżej z Wyposażenia.
              </td>
            </tr>
          ) : (
            deck.installed.map((row) => (
              <tr key={row.id} className={row.program?.blackIce ? 'cp-deck-row--ice' : ''}>
                <td>
                  {row.name}
                  {row.program?.blackIce ? <span className="cp-deck-tag">Czarny LOD</span> : null}
                  {row.kind === 'hardware' ? <span className="cp-deck-tag">sprzęt</span> : null}
                </td>
                <td className="cp-num">{row.program ? row.program.atk : '—'}</td>
                <td className="cp-num">{row.program ? row.program.def : '—'}</td>
                <td className="cp-num">{row.program ? row.program.rez : '—'}</td>
                <td className="cp-num">{row.slotCost}</td>
                <td>
                  <button
                    type="button"
                    className="cp-mini-button cp-mini-button--danger"
                    title="Wyjmij z gniazda do Wyposażenia"
                    aria-label="Wyjmij z gniazda do Wyposażenia"
                    disabled={busy}
                    onClick={() => void act({ action: 'remove', rowId: row.id })}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="cp-deck-install">
        <select
          value=""
          disabled={busy || free === 0 || installRows.length === 0}
          title="Programy i Ulepszenia z Wyposażenia — kupuje się je jak sprzęt."
          onChange={(event) => {
            if (event.target.value) void act({ action: 'install', rowId: event.target.value });
          }}
        >
          <option value="">
            {free === 0
              ? 'Brak wolnych gniazd'
              : installRows.length === 0
                ? 'Brak Programów w Wyposażeniu'
                : `+ Program albo ulepszenie z Wyposażenia (wolne: ${free})…`}
          </option>
          {installRows.map(({ row, kind, slotCost }) => (
            <option key={row.id} value={row.id} disabled={slotCost > free}>
              {row.name}
              {row.qty > 1 ? ` ×${row.qty}` : ''} — {slotCost} gn.
              {kind === 'hardware' ? ' (sprzęt)' : ''}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
