import { useEffect, useRef, useState } from 'react';
import type { ReportContext, ReportKind } from '@vtt/shared';
import {
  REPORT_KINDS,
  REPORT_KIND_LABELS,
  REPORT_SCREENSHOT_MAX_BYTES,
  REPORT_TEXT_MAX,
  reportErrorText,
} from '@vtt/shared';
import { notifyInfo } from '../notices.js';
import { useHelpStore } from '../stores/helpStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useWindowPlacement } from '../window-placement.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';

/**
 * „Zgłoś błąd albo pomysł” (etap 74b, zlecenie MG z 26.11). VTT jest w becie,
 * więc każdy przy stole — MG i gracz — opisuje tu, co nie działa albo czego
 * brakuje, i dokłada zrzut ekranu: wklejony ze schowka (Ctrl+V), upuszczony
 * albo wybrany z dysku. Zgłoszenie czyta administrator w swoim panelu.
 *
 * Kontekst (ścieżka, przeglądarka, rozmiar okna, oglądana scena) dokłada okno
 * samo — nowy MG nie musi wiedzieć, co jest ważne przy szukaniu błędu.
 */

const PLACEHOLDER: Record<ReportKind, string> = {
  bug: 'Krok po kroku: co zostało kliknięte, co się stało i co powinno się stać.',
  idea: 'Czego brakuje albo co zrobić inaczej?',
};

function imageFrom(items: DataTransferItemList | FileList | null | undefined): File | null {
  if (!items) return null;
  const files: (File | null)[] =
    items instanceof FileList
      ? Array.from(items)
      : Array.from(items).map((item) => (item.kind === 'file' ? item.getAsFile() : null));
  return files.find((file) => file?.type.startsWith('image/')) ?? null;
}

function reportContext(): ReportContext {
  const scene = useSceneStore.getState().scene;
  return {
    path: window.location.pathname,
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}×${window.innerHeight}`,
    ...(scene ? { scene: scene.name } : {}),
  };
}

export function ReportWindow() {
  const open = useHelpStore((s) => s.reportOpen);
  const setOpen = useHelpStore((s) => s.setReportOpen);
  const [kind, setKind] = useState<ReportKind>('bug');
  const [text, setText] = useState('');
  const [shot, setShot] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const placement = useWindowPlacement('report', () => ({
    x: Math.max(12, window.innerWidth - 480),
    y: 56,
  }));

  useEffect(() => {
    if (!shot) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(shot);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [shot]);

  function attach(file: File | null) {
    if (!file) return;
    if (file.size > REPORT_SCREENSHOT_MAX_BYTES) {
      setError(reportErrorText('FILE_TOO_LARGE'));
      return;
    }
    setError(null);
    setShot(file);
  }

  // Schowek z całego okna przeglądarki, póki formularz jest otwarty: zrzut
  // z Win+Shift+S wkleja się bez celowania w pole.
  useEffect(() => {
    if (!open) return;
    const onPaste = (event: ClipboardEvent) => {
      const file = imageFrom(event.clipboardData?.items);
      if (!file) return;
      event.preventDefault();
      attach(file);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  async function submit() {
    if (!text.trim()) {
      setError(reportErrorText('REPORT_TEXT_REQUIRED'));
      return;
    }
    setSending(true);
    setError(null);
    const form = new FormData();
    form.append('kind', kind);
    form.append('text', text);
    form.append('context', JSON.stringify(reportContext()));
    if (shot) form.append('screenshot', shot);
    try {
      const response = await fetch('/api/reports', { method: 'POST', body: form });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(reportErrorText(data.error ?? ''));
        return;
      }
      setText('');
      setShot(null);
      setOpen(false);
      notifyInfo('Dziękujemy — zgłoszenie trafiło do administratora.', {
        title: kind === 'bug' ? 'Błąd zgłoszony' : 'Pomysł wysłany',
      });
    } catch {
      setError(reportErrorText(''));
    } finally {
      setSending(false);
    }
  }

  if (!open) return null;

  return (
    <section
      ref={placement.ref}
      className="settings-window report-window"
      style={placement.style}
      aria-label="Zgłoś błąd albo pomysł"
      data-owns-keys
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="settings-window-header" {...placement.dragProps}>
        <span className="settings-window-title">Zgłoś błąd albo pomysł</span>
        <button
          type="button"
          className="sheet-close"
          onClick={() => setOpen(false)}
          title="Zamknij"
          aria-label="Zamknij"
        >
          ✕
        </button>
      </div>
      <div className="settings-window-body report-body">
        <div className="report-kinds" role="radiogroup" aria-label="Rodzaj zgłoszenia">
          {REPORT_KINDS.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              className={`small-button${kind === value ? ' small-button--on' : ''}`}
              onClick={() => setKind(value)}
            >
              {REPORT_KIND_LABELS[value]}
            </button>
          ))}
        </div>

        <textarea
          className="report-text"
          value={text}
          maxLength={REPORT_TEXT_MAX}
          rows={6}
          placeholder={PLACEHOLDER[kind]}
          aria-label="Opis"
          onChange={(event) => setText(event.target.value)}
        />

        <div
          className={`report-drop${dragOver ? ' report-drop--over' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            attach(imageFrom(event.dataTransfer.files));
          }}
        >
          {preview ? (
            <>
              <img className="report-preview" src={preview} alt="Dołączony zrzut ekranu" />
              <button type="button" className="small-button" onClick={() => setShot(null)}>
                Usuń zrzut
              </button>
            </>
          ) : (
            <>
              <span>
                Zrzut ekranu: wklej go tu (Ctrl+V), upuść plik albo{' '}
                <button
                  type="button"
                  className="report-pick"
                  onClick={() => fileInput.current?.click()}
                >
                  wybierz z dysku
                </button>
                .
              </span>
              <span className="report-drop-hint">
                Na Windows zrzut fragmentu ekranu robi Win+Shift+S.
              </span>
            </>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => {
              attach(event.target.files?.[0] ?? null);
              event.target.value = '';
            }}
          />
        </div>

        {error && <p className="auth-error">{error}</p>}

        <div className="report-actions">
          <button
            type="button"
            className="small-button small-button--primary"
            disabled={sending}
            onClick={() => void submit()}
          >
            {sending ? 'Wysyłam…' : 'Wyślij'}
          </button>
        </div>
      </div>
      <WindowResizeGrip resizeProps={placement.resizeProps} />
    </section>
  );
}

/** Wejście z górnego paska — dla MG i gracza. */
export function ReportButton() {
  const open = useHelpStore((s) => s.reportOpen);
  const setOpen = useHelpStore((s) => s.setReportOpen);
  return (
    <button
      type="button"
      className={`small-button report-button${open ? ' small-button--on' : ''}`}
      title="Zgłoś błąd albo pomysł — VTT jest w becie, każde zgłoszenie się przyda"
      aria-pressed={open}
      onClick={() => setOpen(!open)}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M8 6a4 4 0 0 1 8 0M7 10h10v4a5 5 0 0 1-10 0zM12 10v9M3 13h4M17 13h4M4 7l3 3M20 7l-3 3M4 20l3-3M20 20l-3-3"
        />
      </svg>
      Zgłoś
    </button>
  );
}
