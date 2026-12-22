import { useEffect, useState } from 'react';
import {
  type EconomyPayee,
  type CpredCharacterData,
  type LedgerEntryView,
  LEDGER_KIND_LABELS,
  ROLE_GM,
  formatEddies,
  formatLedgerAmount,
} from '@vtt/shared';
import { economyErrorText, fetchLedger, transferEddies } from '../../socket.js';
import { noteAck, notifyInfo, notifyRefusal } from '../../notices.js';
import { useAuthStore } from '../../stores/authStore.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';
import { parseNumberInput } from './number-input.js';

/**
 * Dwie grupy listy przelewów, w kolejności, w jakiej się ich szuka (MG, 12.09).
 * Drużyna pierwsza, bo do niej przelewa się najczęściej; figury MG pod spodem,
 * bo od 38a jest ich w kampanii tyle, ile statystów na mapie.
 */
const PAYEE_GROUPS = [
  { label: 'Postacie graczy', player: true },
  { label: 'NPC i figury MG', player: false },
] as const;

/**
 * The wallet (stage 23b).
 *
 * The balance stopped being a field and became a **read-out**: every eddie that
 * moves does so through a server event, so a player looks at their money and
 * the GM corrects it — and even the correction lands in the audit under
 * „korekta MG".
 *
 * Od etapu 27b saldo jest czarną plakietką „Gotówka" z wydruku, a wybór Poziomu
 * życia i Zakwaterowania przeniósł się wyżej, do pól karty (`LifestyleFields`) —
 * to wybór, nie operacja na koncie. Za przyciskiem „Kasa…" zostaje to, co jest
 * operacją: przelew i historia.
 */
export function WalletSection({
  character,
  data,
  saveData,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
  saveData: TabProps['saveData'];
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [entries, setEntries] = useState<LedgerEntryView[]>([]);
  const [payees, setPayees] = useState<EconomyPayee[]>([]);
  const [payeeId, setPayeeId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);

  const characterId = character.id;
  const balance = data.eddies;
  // The server's own timestamp, and deliberately not `balance`: a sheet edit
  // lands in the store optimistically (`localPatch`), so the new number is
  // already there before the request goes out — a refetch keyed on it would
  // read the ledger a moment too early and show the row that is still missing.
  const savedAt = character.updatedAt;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetchLedger(characterId).then((ack) => {
      if (!alive || !ack.ok || !ack.data) return;
      setEntries(ack.data.entries);
      setPayees(ack.data.payees);
    });
    return () => {
      alive = false;
    };
  }, [characterId, open, savedAt]);

  async function send() {
    const value = Number.parseInt(amount, 10);
    if (!payeeId || !Number.isInteger(value) || value <= 0) {
      notifyRefusal('character', 'Podaj kwotę i odbiorcę.');
      return;
    }
    const ack = await transferEddies({
      fromCharacterId: characterId,
      toCharacterId: payeeId,
      amount: value,
      ...(reason.trim() ? { note: reason.trim() } : {}),
    });
    if (!noteAck('character', ack, economyErrorText)) return;
    setAmount('');
    setReason('');
    const name = payees.find((p) => p.id === payeeId)?.name ?? 'odbiorcy';
    notifyInfo(`Przelano ${formatEddies(value)} ed do: ${name}.`, { topic: 'character' });
  }

  return (
    <section className="sheet-wallet cp-field cp-plaque">
      <span className="cp-label">Gotówka</span>
      <div className="wallet-head">
        <span className="wallet-balance" title="Eurodolce (ed) — zmienia je wyłącznie serwer">
          {formatEddies(balance)} ed
        </span>
        {isGm ? (
          <label className="wallet-adjust" title="Korekta MG — wpis „korekta MG” w historii">
            korekta
            <input
              type="number"
              min={0}
              max={10_000_000}
              value={balance}
              onChange={(e) => {
                const value = parseNumberInput(e);
                if (value !== undefined) saveData({ eddies: value }, 'eddies');
              }}
            />
          </label>
        ) : null}
        <button
          type="button"
          className="cp-add"
          onClick={() => setOpen((current) => !current)}
          title="Historia operacji i przelew"
        >
          {open ? 'Zwiń kasę' : 'Kasa…'}
        </button>
      </div>

      {open ? (
        <div className="wallet-body">
          <div className="wallet-transfer">
            <select
              value={payeeId}
              aria-label="Przelew do"
              onChange={(e) => setPayeeId(e.target.value)}
            >
              <option value="">— przelew do… —</option>
              {/* Dwie grupy zamiast jednej listy (MG, 12.09): od 38a statyści są
                  kartami, więc obok drużyny stały „Cel 23x" i wieżyczka. Nikogo
                  nie ubyło — przelew do NPC-a bywa całym sensem sceny. */}
              {PAYEE_GROUPS.map(({ label, player }) => {
                const rows = payees.filter((payee) => payee.player === player);
                if (rows.length === 0) return null;
                return (
                  <optgroup key={label} label={label}>
                    {rows.map((payee) => (
                      <option key={payee.id} value={payee.id}>
                        {payee.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <input
              type="number"
              min={1}
              placeholder="ed"
              aria-label="Kwota przelewu"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <input
              type="text"
              maxLength={120}
              placeholder="za co (opcjonalnie)"
              aria-label="Tytuł przelewu"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button type="button" className="cp-add" onClick={() => void send()}>
              Przelej
            </button>
          </div>

          <h4>Historia operacji</h4>
          {entries.length === 0 ? (
            <p className="sheet-hint">Na tym koncie nic się jeszcze nie zdarzyło.</p>
          ) : (
            <ul className="wallet-ledger">
              {entries.map((row) => (
                <li key={row.id}>
                  <span
                    className={row.amount < 0 ? 'ledger-out' : 'ledger-in'}
                    title={new Date(row.createdAt).toLocaleString('pl-PL')}
                  >
                    {formatLedgerAmount(row.amount)}
                  </span>
                  <span className="ledger-label">
                    {LEDGER_KIND_LABELS[row.kind]}: {row.label}
                  </span>
                  <span className="ledger-balance">{formatEddies(row.balance)} ed</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
