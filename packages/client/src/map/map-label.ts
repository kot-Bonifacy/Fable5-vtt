import { Text } from 'pixi.js';

/** Podpis obiektu sceny: osłony, strefy, chmury dymu. Rozmiar ekranowy nadaje warstwa (`scale`). */
export function mapLabel(fill: number): Text {
  const label = new Text({
    text: '',
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 14,
      fill,
      stroke: { color: 0x000000, width: 3 },
    },
  });
  label.anchor.set(0.5, 0.5);
  return label;
}
