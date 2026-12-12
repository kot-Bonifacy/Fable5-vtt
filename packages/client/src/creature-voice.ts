import type { ChatMessageView } from '@vtt/shared';
import { playCreatureSound } from './sfx.js';

/**
 * Głos psa ze świeżego wiersza czatu `animal` do dymka na mapie (etap 83c2).
 *
 * Gniazdo wie, że wiersz przyszedł, mapa — gdzie stoi figura. Tak samo jak
 * pingi i efekty walki (`map-fx.ts`): to zdarzenie, które ma się odegrać raz,
 * więc idzie słuchaczem, a nie przez magazyn stanu. Historia i ponowne
 * zsynchronizowanie czatu dymków nie wywołują.
 *
 * Dźwięk gra razem z wierszem, także bez dymka: psa za ścianą słychać, choć
 * go nie widać.
 */
type BubbleListener = (tokenId: string, line: string) => void;

let listener: BubbleListener | null = null;

export function bindCreatureBubbles(next: BubbleListener | null): void {
  listener = next;
}

export function receiveCreatureVoice(message: ChatMessageView): void {
  if (message.kind !== 'animal') return;
  if (message.animal) playCreatureSound(message.animal.species, message.animal.sound);
  const tokenId = message.animal?.tokenId;
  if (!tokenId || !listener) return;
  listener(tokenId, message.text);
}

/**
 * Tekst dymka z linii czatu: kursywa Markdownu (`_warczy nisko_`) traci
 * podkreślniki — w dymku cały wiersz jest krótki, a znaczek „_” tylko by
 * przeszkadzał. Opis bez słów („_skomli_”) idzie kursywą całego dymka.
 */
export function bubbleTextOf(line: string): { text: string; italic: boolean } {
  const trimmed = line.trim();
  const italic = /^_[^_]+_$/.test(trimmed);
  return { text: trimmed.replace(/_/g, ''), italic };
}
