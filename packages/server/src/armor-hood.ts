import type { FastifyBaseLogger } from 'fastify';
import {
  armorFitsHeadAndBody,
  cpredHoodedArmorRows,
  isArmorEntry,
  type CompendiumRegistry,
  type CpredArmorRow,
} from '@vtt/shared';
import type { PrismaClient } from './db.js';
import { fetchCustomEntries } from './realtime/compendium.js';

/** Znacznik w `ServerSetting`: przejście zrobione, kolejne starty go pomijają. */
export const ARMOR_HOOD_SETTING_KEY = 'migration:armor-hood-2026-11-24';

/**
 * Kurtki z kapturem na kartach w bazie (zasada domowa MG z 24.11.2026,
 * decyzja: scalić automatycznie).
 *
 * Sztuka na głowę i korpus to od tej zasady jeden wiersz, który chroni obie
 * lokacje. Karty sprzed zmiany mają dwa wiersze (korpus + „(głowa)”) albo samą
 * kurtkę na korpusie. `cpredHoodedArmorRows` scala jedne i drugie, a o tym,
 * czy wpis pasuje na obie lokacje, rozstrzyga katalog kampanii (jej własne
 * wpisy wygrywają z plikiem, jak w `campaignEntry`).
 *
 * **Jednorazowe** (znacznik w `ServerSetting`), a nie przy każdym starcie: MG
 * może potem świadomie przestawić kurtkę na sam korpus i następny restart nie
 * powinien mu jej z powrotem zakładać na głowę. Rusza wyłącznie listę `armor`,
 * reszta arkusza zostaje bajt w bajt.
 */
export async function hoodHeadAndBodyArmor(
  prisma: PrismaClient,
  compendium: CompendiumRegistry,
  log: FastifyBaseLogger,
): Promise<number> {
  const done = await prisma.serverSetting.findUnique({ where: { key: ARMOR_HOOD_SETTING_KEY } });
  if (done) return 0;
  const changed = await hoodCharacters(prisma, compendium, {});
  await prisma.serverSetting.upsert({
    where: { key: ARMOR_HOOD_SETTING_KEY },
    create: { key: ARMOR_HOOD_SETTING_KEY, value: new Date().toISOString() },
    update: {},
  });
  if (changed > 0) log.info({ changed }, 'pancerz na głowę i korpus scalony w kurtki z kapturem');
  return changed;
}

/** Dzień zasady: paczki wyeksportowane wcześniej niosą stare pary wierszy. */
export const ARMOR_HOOD_RULE_DATE = '2026-11-24';

/** Czy paczka z „Kopii” powstała przed zasadą kurtki z kapturem (`manifest.exportedAt`). */
export function archiveBeforeHoodRule(file: unknown): boolean {
  const manifest = (file as { manifest?: { exportedAt?: unknown } } | null)?.manifest;
  const exportedAt = manifest?.exportedAt;
  return typeof exportedAt === 'string' && exportedAt < ARMOR_HOOD_RULE_DATE;
}

/**
 * To samo scalenie dla kart, które właśnie weszły z paczki (kopia kampanii,
 * cofnięcie do kopii, karta, karty graczy). Jednorazowe przejście przy starcie
 * ich nie widziało, więc stara paczka wnosiłaby pary korpus + „(głowa)”.
 * **Tylko paczki sprzed 24.11** — w nowszej kurtka bez kaptura to wybór MG.
 */
export async function hoodArchiveCharacters(
  prisma: PrismaClient,
  compendium: CompendiumRegistry,
  file: unknown,
  where: { campaignId: string; ids?: string[] },
): Promise<number> {
  if (!archiveBeforeHoodRule(file)) return 0;
  return hoodCharacters(prisma, compendium, {
    campaignId: where.campaignId,
    ...(where.ids ? { id: { in: where.ids } } : {}),
  });
}

async function hoodCharacters(
  prisma: PrismaClient,
  compendium: CompendiumRegistry,
  where: { campaignId?: string; id?: { in: string[] } },
): Promise<number> {
  const candidates = await prisma.character.findMany({
    where: { ...where, data: { contains: '"compendiumId"' } },
    select: { id: true, campaignId: true, data: true },
  });
  const catalogs = new Map<string, Map<string, boolean>>();
  let changed = 0;
  for (const row of candidates) {
    let fits = catalogs.get(row.campaignId);
    if (!fits) {
      fits = new Map();
      for (const entry of compendium.entryById.values()) {
        if (isArmorEntry(entry)) fits.set(entry.id, armorFitsHeadAndBody(entry.locations));
      }
      for (const entry of await fetchCustomEntries(prisma, row.campaignId)) {
        if (isArmorEntry(entry)) fits.set(entry.id, armorFitsHeadAndBody(entry.locations));
        else fits.delete(entry.id);
      }
      catalogs.set(row.campaignId, fits);
    }
    const lookup = fits;
    const next = withHoodedArmor(row.data, (id) => lookup.get(id) === true);
    if (next === null) continue;
    await prisma.character.update({ where: { id: row.id }, data: { data: next } });
    changed += 1;
  }
  return changed;
}

/** Nowy JSON karty albo `null`, gdy nie ma czego scalać (albo JSON jest zepsuty). */
export function withHoodedArmor(
  raw: string,
  fitsHeadAndBody: (compendiumId: string) => boolean,
): string | null {
  let sheet: unknown;
  try {
    sheet = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) return null;
  const record = sheet as Record<string, unknown>;
  if (!Array.isArray(record.armor)) return null;
  const rows = record.armor.filter(
    (row): row is CpredArmorRow =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as { id?: unknown }).id === 'string' &&
      typeof (row as { location?: unknown }).location === 'string',
  );
  if (rows.length !== record.armor.length) return null;
  const next = cpredHoodedArmorRows(rows, fitsHeadAndBody);
  if (!next) return null;
  record.armor = next;
  return JSON.stringify(record);
}
