import { resolve } from 'node:path';

/** Dokąd idzie zapis tego przebiegu; nazwę podaje `trace/run.mjs`. */
export const TRACE_DIR = resolve(
  import.meta.dirname,
  '../../../.e2e/pomiary/t92-serwer',
  process.env.VTT_TRACE ?? 'po',
);
