import { useEffect, useMemo, useState } from 'react';
import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../stores/authStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useThermalStore } from '../stores/thermalStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { detectedEntries, type DetectedEntry } from '../map/detected.js';

/**
 * Pasek wykrytych (etap 75c) — czerwone ponumerowane kwadraty przy prawej
 * krawędzi mapy, jak w X-COM: pełny kwadrat to widziany wróg, pusty —
 * sygnatura ciepła. Klik przesuwa kamerę na cel, najechanie podświetla go
 * na mapie. Ma go tylko posiadacz termowizji na ciemnej scenie (`detected.ts`).
 */
export function DetectedBar({
  onFrame,
  onMark,
}: {
  onFrame: (x: number, y: number) => void;
  onMark: (target: Pick<DetectedEntry, 'x' | 'y' | 'extent'> | null) => void;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const scene = useSceneStore((s) => s.effectiveScene);
  const tokens = useTokenStore((s) => s.tokens);
  const blips = useThermalStore((s) => s.blips);
  const [hovered, setHovered] = useState<string | null>(null);

  const entries = useMemo(
    () => detectedEntries({ isGm, scene, tokens: Object.values(tokens), blips }),
    [isGm, scene, tokens, blips],
  );
  const target = hovered ? entries?.find((entry) => entry.key === hovered) : undefined;

  // Podświetlenie idzie za celem, który się rusza, i gaśnie, gdy cel zniknął.
  useEffect(() => {
    onMark(target ? { x: target.x, y: target.y, extent: target.extent } : null);
  }, [onMark, target]);
  useEffect(() => () => onMark(null), [onMark]);

  if (!entries || entries.length === 0) return null;
  return (
    <div className="detected-bar" role="list" aria-label="Wykryci">
      {entries.map((entry, index) => (
        <button
          key={entry.key}
          type="button"
          role="listitem"
          className={`detected-bar-item detected-bar-item--${entry.kind}`}
          title={entry.label}
          aria-label={`${index + 1}. ${entry.label}`}
          onClick={() => onFrame(entry.x, entry.y)}
          onMouseEnter={() => setHovered(entry.key)}
          onMouseLeave={() => setHovered((key) => (key === entry.key ? null : key))}
          onFocus={() => setHovered(entry.key)}
          onBlur={() => setHovered((key) => (key === entry.key ? null : key))}
        >
          {index + 1}
        </button>
      ))}
    </div>
  );
}
