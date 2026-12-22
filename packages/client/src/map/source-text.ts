import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pliki mapy czytane jako tekst — wyłącznie dla testów.
 *
 * Gesty mapy ciągną za sobą Pixi, canvas i pół sklepu stanu, a część umów to
 * zdania o kształcie kodu (kolejność strażników kliknięcia, jedna pula odcisków
 * na ślad), nie o zachowaniu. Od 92f gest mieszka we własnym pliku, więc test
 * podaje jego nazwę, a szukanie bloku jest jedno dla wszystkich.
 */
export function mapSource(...files: string[]): string {
  return files
    .map((file) => readFileSync(join(import.meta.dirname, `${file}.ts`), 'utf8'))
    .join('\n');
}

/**
 * Komponent razem z katalogiem, na który podzielił go etap 92: `MapArea`
 * z `components/map-area/`, `MapTools` z `components/map-tools/`, karta postaci
 * z `components/sheet/`. Katalog czyta się w całości, więc nowy plik od razu
 * podlega tym samym zakazom.
 */
const COMPONENT_PARTS = {
  MapArea: 'map-area',
  MapTools: 'map-tools',
  CharacterSheet: 'sheet',
} as const;

export function componentSource(name: keyof typeof COMPONENT_PARTS): string {
  const root = join(import.meta.dirname, '..', 'components');
  const parts = join(root, COMPONENT_PARTS[name]);
  return [join(root, `${name}.tsx`), ...readdirSync(parts).map((file) => join(parts, file))]
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n');
}

/** Ciało metody albo gettera od nagłówka do klamry zamykającej, licząc zagnieżdżenia. */
export function blockAfter(source: string, header: string): string {
  const start = source.indexOf(header);
  if (start < 0) throw new Error(`nie znalazłem w źródle mapy: ${header}`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`niedomknięty blok: ${header}`);
}
