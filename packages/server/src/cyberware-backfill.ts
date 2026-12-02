import type { FastifyBaseLogger } from 'fastify';
import {
  cyberwareBackfillRow,
  type CompendiumRegistry,
  type CpredCyberwareRow,
  type CyberwareEntry,
} from '@vtt/shared';
import type { PrismaClient } from './db.js';
import { fetchCustomEntries } from './realtime/compendium.js';

/**
 * Stare wiersze cyborgizacji uzupełnione z kompendium (etap 76a).
 *
 * Wiersz kopiuje pola wpisu przy montażu (umowa `postac`), więc chrom
 * wszczepiony przed 76a nie wie, że jest „do ręki" (`limb`), że to czip
 * (`chip`), Gniazdo czipów (`chipSockets`, a do tego `slotCost: 0` z błędu
 * parsera), Uchwyt w Sprzęgu (`slotFamily`) albo wszczep parowany (`paired`).
 * `cyberwareBackfillRow` dopisuje **tylko brakujące** pola po `compendiumId`,
 * więc przejście jest idempotentne: serwer robi je przy każdym starcie (bez
 * znacznika w `ServerSetting`) i po każdym imporcie paczki, bez sprawdzania
 * daty eksportu. Wiersz bez `compendiumId` (własny MG) zostaje, jaki był.
 * Rusza wyłącznie listę `cyberware`, reszta arkusza zostaje bajt w bajt.
 */
export async function backfillCyberwareRows(
  prisma: PrismaClient,
  compendium: CompendiumRegistry,
  log: FastifyBaseLogger,
): Promise<number> {
  const changed = await backfillCharacters(prisma, compendium, {});
  if (changed > 0) log.info({ changed }, 'cyborgizacje uzupełnione z kompendium (etap 76a)');
  return changed;
}

/** To samo dla kart, które właśnie weszły z paczki (kopia, cofnięcie, karta, karty graczy). */
export async function backfillImportedCyberware(
  prisma: PrismaClient,
  compendium: CompendiumRegistry,
  where: { campaignId: string; ids?: string[] },
): Promise<number> {
  return backfillCharacters(prisma, compendium, {
    campaignId: where.campaignId,
    ...(where.ids ? { id: { in: where.ids } } : {}),
  });
}

async function backfillCharacters(
  prisma: PrismaClient,
  compendium: CompendiumRegistry,
  where: { campaignId?: string; id?: { in: string[] } },
): Promise<number> {
  const candidates = await prisma.character.findMany({
    where: { ...where, data: { contains: '"cyberware.' } },
    select: { id: true, campaignId: true, data: true },
  });
  const catalogs = new Map<string, Map<string, CyberwareEntry>>();
  let changed = 0;
  for (const row of candidates) {
    let catalog = catalogs.get(row.campaignId);
    if (!catalog) {
      catalog = new Map();
      for (const entry of compendium.entryById.values()) {
        if (entry.category === 'cyberware') catalog.set(entry.id, entry);
      }
      // Wpisy kampanii wygrywają z plikiem, jak w `campaignEntry`.
      for (const entry of await fetchCustomEntries(prisma, row.campaignId)) {
        if (entry.category === 'cyberware') catalog.set(entry.id, entry);
        else catalog.delete(entry.id);
      }
      catalogs.set(row.campaignId, catalog);
    }
    const lookup = catalog;
    const next = withBackfilledCyberware(row.data, (id) => lookup.get(id));
    if (next === null) continue;
    await prisma.character.update({ where: { id: row.id }, data: { data: next } });
    changed += 1;
  }
  return changed;
}

/** Nowy JSON karty albo `null`, gdy nie ma czego dopisać (albo JSON jest zepsuty). */
export function withBackfilledCyberware(
  raw: string,
  entryOf: (compendiumId: string) => CyberwareEntry | undefined,
): string | null {
  let sheet: unknown;
  try {
    sheet = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) return null;
  const record = sheet as Record<string, unknown>;
  if (!Array.isArray(record.cyberware)) return null;
  let touched = false;
  const rows = record.cyberware.map((row: unknown) => {
    if (typeof row !== 'object' || row === null) return row;
    const id = (row as { compendiumId?: unknown }).compendiumId;
    const entry = typeof id === 'string' ? entryOf(id) : undefined;
    if (!entry) return row;
    const next = cyberwareBackfillRow(row as CpredCyberwareRow, entry);
    if (!next) return row;
    touched = true;
    return next;
  });
  if (!touched) return null;
  record.cyberware = rows;
  return JSON.stringify(record);
}
