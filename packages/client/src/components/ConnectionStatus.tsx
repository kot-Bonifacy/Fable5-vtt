import { aiLampState, aiLampTip } from '../ai-status.js';
import { useAiStore } from '../stores/aiStore.js';
import { useAuthStore } from '../stores/authStore.js';
import { useConnectionStore } from '../stores/connectionStore.js';

const LAMP_CLASS = {
  on: 'status-dot--connected',
  loading: 'status-dot--waiting',
  off: 'status-dot--idle',
} as const;

export function ConnectionStatus() {
  const connected = useConnectionStore((s) => s.connected);
  const isGm = useAuthStore((s) => s.user?.role === 'GM');
  return (
    <>
      <span className="connection-status" title={connected ? 'Połączono z serwerem' : 'Rozłączono'}>
        <span
          className={`status-dot ${connected ? 'status-dot--connected' : 'status-dot--disconnected'}`}
        />
        {connected ? 'Połączono' : 'Rozłączono'}
      </span>
      {/* Tylko MG: gracz nie czyta w grze o „modelu” (decyzja MG 12.12.2026). */}
      {isGm && <AiLamp connected={connected} />}
    </>
  );
}

/** Lampka „Model” (MG 20.12.2026) — czy boty i mózg psa mają teraz model. */
function AiLamp({ connected }: { connected: boolean }) {
  const status = useAiStore((s) => s.status);
  const state = aiLampState(status, connected);
  return (
    <span className="connection-status" title={aiLampTip(status, connected)}>
      <span className={`status-dot ${LAMP_CLASS[state]}`} />
      Model
    </span>
  );
}
