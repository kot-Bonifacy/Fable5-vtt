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
 * Komponent mapy razem z katalogiem, na który podzielił go etap 92g: `MapArea`
 * z `components/map-area/`, `MapTools` z `components/map-tools/`. Katalog czyta
 * się w całości, więc nowy plik od razu podlega tym samym zakazom.
 */
export function componentSource(name: 'MapArea' | 'MapTools'): string {
  const root = join(import.meta.dirname, '..', 'components');
  const parts = join(root, name === 'MapArea' ? 'map-area' : 'map-tools');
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
