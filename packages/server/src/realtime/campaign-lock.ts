const campaignLocks = new Map<string, Promise<unknown>>();

/**
 * Transakcje sklepów jednej kampanii jedna po drugiej. SQLite i tak pisze
 * jednym pisarzem, ale dwie transakcje, które najpierw czytają, a potem chcą
 * pisać, potrafią się nawzajem zablokować (`SQLITE_BUSY`) — a „ostatnia
 * sztuka” ma się skończyć jedną sprzedażą i `OUT_OF_STOCK`, nie awarią. Skala
 * projektu (kilku graczy) nie odczuje kolejki.
 */
export async function withCampaignLock<T>(campaignId: string, run: () => Promise<T>): Promise<T> {
  const previous = campaignLocks.get(campaignId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(run);
  campaignLocks.set(campaignId, next);
  try {
    return await next;
  } finally {
    if (campaignLocks.get(campaignId) === next) campaignLocks.delete(campaignId);
  }
}
