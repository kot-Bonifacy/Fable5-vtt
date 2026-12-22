import { defineConfig } from 'vitest/config';

/**
 * Suita serwera z podsłuchem (`trace/setup.ts`). Osobna konfiguracja, żeby
 * zwykłe `pnpm test` nie wiedziało o podsłuchu.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Mierzą źródła albo pliki, nie serwer.
    exclude: ['src/code-shape.test.ts', 'src/licensing.test.ts', '**/node_modules/**'],
    setupFiles: ['./trace/setup.ts'],
    maxWorkers: 7,
    minWorkers: 1,
  },
});
