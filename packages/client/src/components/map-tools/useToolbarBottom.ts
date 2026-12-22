import { type RefObject, useEffect, useRef } from 'react';

// Dolna krawędź paska narzędzi dla komunikatów (05.11): wiersz opcji
// narzędzia (paleta przeszkód, pędzel mgły…) sięga środka mapy, a kolumna
// komunikatów stoi właśnie tam — zjeżdża pod pasek, zamiast go zasłaniać.
export function useToolbarBottom(): RefObject<HTMLDivElement | null> {
  const toolbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const toolbar = toolbarRef.current;
    const host = toolbar?.parentElement;
    if (!toolbar || !host) return;
    const measure = () =>
      host.style.setProperty(
        '--map-tools-bottom',
        `${toolbar.offsetTop + toolbar.offsetHeight + 6}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    return () => {
      observer.disconnect();
      host.style.removeProperty('--map-tools-bottom');
    };
  }, []);

  return toolbarRef;
}
