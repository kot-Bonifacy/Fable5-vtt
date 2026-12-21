import type { ChatFigureView } from '@vtt/shared';
import { DeviceGlyph } from './DeviceGlyph.js';

/**
 * Avatar przy podpisie wiersza czatu (etap 89) — ta sama figura, co na mapie:
 * obrazek, ikona urządzenia albo inicjał. Sylwetka znaczy, że patrzący nie miał
 * tej figury na mapie, gdy wiersz powstał (rozstrzyga serwer).
 *
 * Inicjał stoi w atrybucie, nie w tekście: treść nagłówka karty to dalej samo
 * imię, także dla czytnika ekranu i testów E2E.
 */
export function ChatAvatar({ figure, name }: { figure: ChatFigureView | undefined; name: string }) {
  if (!figure) return null;
  if (figure.imageUrl) {
    return <img className="chat-portrait" src={figure.imageUrl} alt="" loading="lazy" />;
  }
  if (figure.glyph) {
    return (
      <span className="chat-portrait chat-portrait--device">
        <DeviceGlyph glyph={figure.glyph} />
      </span>
    );
  }
  const initial = figure.concealed ? '☻' : (Array.from(name.trim())[0] ?? '?').toUpperCase();
  return (
    <span
      className="chat-portrait chat-portrait--empty chat-portrait--letter"
      data-initial={initial}
      data-concealed={figure.concealed ? '' : undefined}
      aria-hidden
    />
  );
}
