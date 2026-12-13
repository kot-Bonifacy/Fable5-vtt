import { useState } from 'react';
import type { ChatMessageView, SurgeryRequestEntry } from '@vtt/shared';
import {
  CPRED_CHROME_SERVICE_LABELS,
  CYBERWARE_BODY_SLOT_LOCATIVE,
  ROLE_GM,
  isSurgeryOpen,
  mayPatientAnswer,
  maySurgeonAnswer,
  surgeryHeadline,
  surgeryResolutionLabel,
} from '@vtt/shared';
import { respondSurgery, surgeryErrorText } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked } from '../stores/combatStore.js';
import { noteAck } from '../notices.js';
import { formatEd } from './exchange/items.js';

/**
 * Karta zamówienia u Medyka gracza (etap 77, decyzja MG z 03.12.2026; do 03.12
 * prośba o operację z negocjacją ceny, #41).
 *
 * Pacjent zamówił w oknie „🦾 Cyborgizacje…” przy figurze Medyka montaż,
 * wyjęcie albo terapię po cenniku; Medyk tylko zatwierdza „Operuję” albo
 * odmawia, pacjent może wycofać. Test i Utrata Człowieczeństwa lądują potem
 * jako zwykłe karty rzutów. MG widzi guziki obu stron, bo może odpowiedzieć za
 * każdą — wzorem przekazania z 38b. Karta sprzed etapu 77 (bez pozycji oferty)
 * da się już tylko zamknąć.
 */
export function SurgeryRequestRow({
  message,
  entry,
}: {
  message: ChatMessageView;
  entry: SurgeryRequestEntry;
}) {
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // 21.10.2026: w walce się nie operuje — odmowa i wycofanie przechodzą.
  const inCombat = useCombatLocked();
  const [busy, setBusy] = useState(false);

  const open = isSurgeryOpen(entry);
  const legacy = entry.itemId === undefined;
  const surgeonSide = maySurgeonAnswer(entry, userId, isGm);
  const patientSide = mayPatientAnswer(entry, userId, isGm);
  const resolution = entry.resolution;
  const price = entry.price ?? entry.quote ?? entry.defaultPrice;

  async function respond(action: 'operate' | 'decline' | 'cancel') {
    setBusy(true);
    const ack = await respondSurgery({ messageId: message.id, action });
    setBusy(false);
    noteAck('character', ack, (code) => surgeryErrorText(code, entry.bodySlot));
  }

  const what = entry.service
    ? CPRED_CHROME_SERVICE_LABELS[entry.service]
    : entry.payment === 'installOnly'
      ? 'Znaleziony wszczep — sam montaż'
      : 'Nowy wszczep';

  return (
    <div
      className={`chat-message chat-inventory${
        // Nieudana operacja się odbyła (pieniądze zeszły) — karta nie gaśnie
        // jak odmowa, tylko plakietka robi się czerwona.
        resolution && resolution.kind !== 'operated' && resolution.kind !== 'failed'
          ? ' chat-inventory--refused'
          : ''
      }`}
      data-testid="surgery-request"
    >
      <div className="chat-message-meta">
        <span className="chat-message-author">Zamówienie u Medyka</span>
        <span className="chat-roll-gm-label">{message.authorName}</span>
      </div>
      <div className="chat-action-body">
        <span className="chat-action-name">{surgeryHeadline(entry)}</span>
      </div>
      <ul className="chat-inventory-lines">
        <li>
          {what}
          {entry.place ? ` · ${entry.place}` : ''}
          {entry.bodySlot ? ` · ${CYBERWARE_BODY_SLOT_LOCATIVE[entry.bodySlot]}` : ''}
          {entry.dv !== null ? ` · PT ${entry.dv}` : ' · bez Testu'}
        </li>
        {price !== undefined && <li>Cena: {price === 0 ? 'bez dopłaty' : formatEd(price)}</li>}
      </ul>

      {resolution && (
        <span
          className={`chat-action-badge${
            resolution.kind === 'operated'
              ? ' chat-inventory-badge--done'
              : resolution.kind === 'failed'
                ? ' chat-inventory-badge--failed'
                : ''
          }`}
        >
          {surgeryResolutionLabel(entry)} — {resolution.byName}
        </span>
      )}

      {open && (
        <div className="chat-note-actions">
          {surgeonSide && !legacy && (
            <button
              type="button"
              className="small-button"
              disabled={busy || inCombat}
              title={
                inCombat
                  ? COMBAT_LOCKED_HINT
                  : 'Test rzuca się za twoją postać; pieniądze trafią na jej kartę'
              }
              onClick={() => void respond('operate')}
            >
              Operuję
            </button>
          )}
          {surgeonSide && (
            <button
              type="button"
              className="small-button"
              disabled={busy}
              title="Odmów zabiegu"
              onClick={() => void respond('decline')}
            >
              Odmawiam
            </button>
          )}
          {patientSide && (
            <button
              type="button"
              className="small-button"
              disabled={busy}
              title="Wycofaj zamówienie"
              onClick={() => void respond('cancel')}
            >
              Wycofaj
            </button>
          )}
          {!isGm && patientSide && !surgeonSide && (
            <span className="chat-action-note">Czeka na Medyka.</span>
          )}
        </div>
      )}
    </div>
  );
}
