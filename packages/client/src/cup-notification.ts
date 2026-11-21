import { useEffect, useRef } from 'react';
import { useSettingsStore } from './stores/settingsStore.js';

/** A call and its loaded roll share one identity, including after reconnect. */
export class CupNotificationGate {
  private previous: string | null = null;
  private calls = new Set<string>();
  activate(key: string | null): boolean {
    const changed = key !== this.previous;
    this.previous = key;
    if (!key || !changed) return false;
    if (key.startsWith('call:')) {
      if (this.calls.has(key)) return false;
      this.calls.add(key);
    }
    return true;
  }
}

let context: AudioContext | null = null;
const samples = new Map<string, Promise<AudioBuffer>>();
export function audioContext(): AudioContext {
  return (context ??= new AudioContext());
}
export async function playCupNotification(
  stillCurrent: () => boolean = () => true,
  file = 'cup-ready',
) {
  return playNaturalNotification(file, stillCurrent);
}
export async function playNaturalNotification(
  file: string,
  stillCurrent: () => boolean = () => true,
) {
  const volume = useSettingsStore.getState().soundVolume / 100;
  if (!volume) return;
  try {
    const ctx = audioContext();
    if (ctx.state !== 'running') return;
    let sample = samples.get(file);
    sample ??= fetch(`/notifications/${file}.wav`)
      .then((r) => {
        if (!r.ok) throw new Error('Audio unavailable');
        return r.arrayBuffer();
      })
      .then((data) => ctx.decodeAudioData(data))
      .catch((error: unknown) => {
        samples.delete(file);
        throw error;
      });
    samples.set(file, sample);
    const buffer = await sample;
    if (!stillCurrent() || !useSettingsStore.getState().soundVolume) return;
    const gain = ctx.createGain();
    // 0.72, not 0.6: the signal had its own slider defaulting to 60 until 24.09,
    // and the shared one defaults to 50 — same loudness out of the box.
    gain.gain.value = volume * 0.72;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  } catch {
    /* Visual cup remains usable when audio is unavailable. */
  }
}
/** `file` — próbka z `public/notifications/` (domyślnie stuk kubka). */
export function useCupNotification(
  key: string | null,
  campaignId: string | null,
  file = 'cup-ready',
) {
  const gate = useRef(new CupNotificationGate());
  const current = useRef(key);
  const sample = useRef(file);
  sample.current = file;
  const waiting = useRef<string | null>(null);
  const previousCampaign = useRef<string | null>(null);
  current.current = key;
  useEffect(() => {
    if (previousCampaign.current !== campaignId) {
      previousCampaign.current = campaignId;
      gate.current = new CupNotificationGate();
      waiting.current = null;
    }
    if (!gate.current.activate(key)) return;
    if (context?.state === 'running')
      void playCupNotification(() => current.current === key, sample.current);
    else waiting.current = key;
  }, [key, campaignId]);
  useEffect(() => {
    const unlock = () => {
      void audioContext()
        .resume()
        .then(() => {
          const pending = waiting.current;
          waiting.current = null;
          if (pending && pending === current.current)
            void playCupNotification(() => current.current === pending, sample.current);
        })
        .catch(() => undefined);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
}
