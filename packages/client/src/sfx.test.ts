import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CREATURE_SOUNDS, MAP_FX_SOUNDS } from '@vtt/shared';
import { CREATURE_SFX } from './sfx.js';

/**
 * Strażnik warstwy dźwięku mapy (etap 27i, dołożony 28.08).
 *
 * Próbki dobrano po nazwach plików w paczkach CC0 i **wymienia się je ręcznie**.
 * Rządek przycisków odsłuchu w „⚙ Ustawienia" zniknął 24.09 (MG: mniej
 * ustawień), więc zostały dwie rzeczy, których żaden typ nie pilnuje:
 *
 *  - **każdy plik z `SFX_FILES` leży w `public/sfx/`** — literówka w nazwie daje
 *    ciszę, a nie błąd;
 *  - **żaden plik nie został sierotą** — tak przez tydzień leżał `bowstring.ogg`
 *    po wymianie próbki cięciwy na `bowstring.wav`.
 */

const SRC = import.meta.dirname;
const read = (name: string) => readFileSync(join(SRC, name), 'utf8');

/** `bowstring: '/sfx/bowstring.wav',` oraz `'shot-pistol': '/sfx/…'`. */
function filesInSfxModule(): Map<string, string> {
  const body = read('sfx.ts').split('const SFX_GAIN')[0] ?? '';
  const found = new Map<string, string>();
  for (const match of body.matchAll(/^\s*'?([a-z-]+)'?:\s*'\/sfx\/([^']+)'/gm)) {
    found.set(match[1]!, match[2]!);
  }
  return found;
}

describe('próbki dźwiękowe mapy', () => {
  it('każdy dźwięk ma plik', () => {
    const files = filesInSfxModule();
    expect([...files.keys()].sort()).toEqual([...MAP_FX_SOUNDS].sort());
  });

  it('pliki z katalogu i pliki z kodu to ten sam zbiór', () => {
    const onDisk = readdirSync(join(SRC, '..', 'public', 'sfx')).filter(
      (name) => name.endsWith('.wav') || name.endsWith('.ogg'),
    );
    expect(onDisk.sort()).toEqual([...filesInSfxModule().values()].sort());
  });

  it('głosy zwierząt: każdy dźwięk słownika ma tyle plików, ile ujęć w kodzie', () => {
    for (const [species, voices] of Object.entries(CREATURE_SFX)) {
      expect(Object.keys(voices).sort()).toEqual(
        CREATURE_SOUNDS.filter((sound) => sound !== 'none').sort(),
      );
      const expected = Object.entries(voices).flatMap(([sound, { takes }]) =>
        Array.from({ length: takes }, (_, index) => `${sound}-${index + 1}.ogg`),
      );
      const onDisk = readdirSync(join(SRC, '..', 'public', 'sfx', species));
      expect(onDisk.sort()).toEqual(expected.sort());
    }
  });
});
