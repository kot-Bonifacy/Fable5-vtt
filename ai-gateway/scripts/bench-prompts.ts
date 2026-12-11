/**
 * Prompty systemowe NPC-ów do `bench-engine.py` (etap 83a) — składane kodem aplikacji
 * (`compileBotPrompt`, tryb `chat`) z publicznych szablonów botów, żeby pomiar silnika szedł
 * na tym, co VTT naprawdę wysyła.
 *
 *     cd packages/shared
 *     ./node_modules/.bin/tsx ../../ai-gateway/scripts/bench-prompts.ts <plik.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDefaultBotData } from '../../packages/shared/src/bots/profile.ts';
import { compileBotPrompt } from '../../packages/shared/src/bots/prompt.ts';
import type { BotProfileData } from '../../packages/shared/src/bots/types.ts';

interface TemplateFile {
  templates: { id: string; name: string; data: Partial<BotProfileData> }[];
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const index = JSON.parse(
  readFileSync(resolve(root, 'data/public/bot-templates/index.json'), 'utf8'),
) as TemplateFile;

const target = process.argv[2];
if (!target) throw new Error('Podaj plik wynikowy: bench-prompts.ts <plik.json>');

const out: Record<string, string> = {};
for (const id of ['fixer', 'bartender', 'street-kid']) {
  const template = index.templates.find((entry) => entry.id === id);
  if (!template) throw new Error(`Brak szablonu ${id}`);
  const data = { ...createDefaultBotData(template.data.type ?? 'npc'), ...template.data };
  out[id] = compileBotPrompt({
    name: template.name,
    data,
    participants: ['Lena', 'Marek', 'Mistrz Gry'],
    scene: 'Bar „Pod Zardzewiałym Kołem”, Watson, noc',
    mode: 'chat',
  });
}
writeFileSync(target, JSON.stringify(out, null, 2), 'utf8');
console.log(`zapisano ${Object.keys(out).join(', ')} → ${target}`);
