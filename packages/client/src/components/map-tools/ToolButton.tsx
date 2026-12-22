import type { ReactNode } from 'react';

interface ToolButtonProps {
  title: string;
  /** Nazwa dla czytnika, gdy `title` jest zdaniem, a nie nazwą. */
  label?: string;
  /** Barwa ostrzegawcza: kosze i stany, o których MG ma pamiętać. */
  warn?: boolean;
  disabled?: boolean;
  onClick: () => void;
  /** Ikona z `MapIcons`. */
  children: ReactNode;
}

/** Guzik paska, który ma stan: narzędzie w ręku, rodzaj, przełącznik. */
export function ToolToggle({
  pressed,
  title,
  label,
  warn,
  disabled,
  onClick,
  children,
}: ToolButtonProps & { pressed: boolean }) {
  return (
    <button
      type="button"
      className={`map-tool${pressed ? ' map-tool--active' : ''}${warn ? ' map-tool--warn' : ''}`}
      title={title}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Guzik paska, który robi jedną rzecz i stanu nie ma: cofnij, usuń, odsłoń. */
export function ToolAction({ title, label, warn, disabled, onClick, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`map-tool${warn ? ' map-tool--warn' : ''}`}
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
