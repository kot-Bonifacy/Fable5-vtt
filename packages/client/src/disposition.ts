import type { TokenDisposition, TokenPatch, TokenView } from '@vtt/shared';
import { TOKEN_DISPOSITIONS, TOKEN_DISPOSITION_LABELS, tokenDisposition } from '@vtt/shared';
import { updateToken } from './socket.js';
import { notifyRefusal } from './notices.js';

/**
 * Postawa figury (etap 56, Disposition z Foundry VTT) po stronie MG.
 *
 * Postawę widzi cały stół (od 26.11.2026 — kolor obwódki figury), zmienia
 * tylko MG. „Samo” (`null`) rozstrzyga `tokenDisposition`: figura gracza
 * Przyjazna, NPC Neutralny.
 */
export function dispositionOf(token: Pick<TokenView, 'disposition' | 'ownerId'>): TokenDisposition {
  return tokenDisposition({
    disposition: token.disposition,
    playerControlled: token.ownerId !== null,
  });
}

/** Wrogie na górze listy, potem neutralne, przyjazne na końcu — „kogo dołożyć”. */
export const DISPOSITION_RANK: Readonly<Record<TokenDisposition, number>> = {
  hostile: 0,
  neutral: 1,
  friendly: 2,
};

export { TOKEN_DISPOSITIONS, TOKEN_DISPOSITION_LABELS };

/**
 * Kolejność wierszy list postaw w zakładce „Walka” (zaległość z 04.12): wrogie
 * na górze, ale wiersz, który już stoi na liście, **nie przeskakuje** po zmianie
 * postawy — inaczej znaczek ucieka spod kursora, a następny klik trafia
 * w sąsiedni wiersz. `previous` to id w kolejności poprzedniego rysunku; figury,
 * których w nim nie było, wchodzą na koniec swojej grupy postawy, a te, które
 * zeszły ze sceny, wypadają. Pusta `previous` daje zwykłe sortowanie.
 */
export function settledDispositionOrder<
  T extends Pick<TokenView, 'id' | 'disposition' | 'ownerId'>,
>(previous: readonly string[], tokens: readonly T[]): T[] {
  const byId = new Map(tokens.map((token) => [token.id, token]));
  const rows: T[] = previous.flatMap((id) => {
    const token = byId.get(id);
    return token ? [token] : [];
  });
  const kept = new Set(rows.map((token) => token.id));
  const rank = (token: T) => DISPOSITION_RANK[dispositionOf(token)];
  const fresh = tokens.filter((token) => !kept.has(token.id)).sort((a, b) => rank(a) - rank(b));
  for (const token of fresh) {
    const at = rows.findIndex((row) => rank(row) > rank(token));
    rows.splice(at === -1 ? rows.length : at, 0, token);
  }
  return rows;
}

/** Podpowiedzi przycisków postawy — widzi je tylko MG. */
export const DISPOSITION_HINTS: Readonly<Record<TokenDisposition, string>> = {
  friendly: 'Sojusznik drużyny. Niczego nie wyzwala.',
  neutral: 'Nie wyzwala walki — handlarz, przechodzień, świadek.',
  hostile:
    'Gdy ktoś z drużyny ją zobaczy, serwer zakłada starcie „Przed walką”, a gracze stoją, dopóki go nie rozpoczniesz albo nie odwołasz. Koniec walki i „Odwołaj” przełączają widocznych wrogów na Neutralną. Gracze widzą postawę jako kolor obwódki figury.',
};

/** Ustawia postawę wszystkim podanym figurom; odmowę mówi jednym zdaniem. */
export async function setDisposition(
  tokenIds: readonly string[],
  disposition: TokenDisposition,
): Promise<void> {
  const patch: TokenPatch = { disposition };
  const acks = await Promise.all(tokenIds.map((id) => updateToken(id, patch)));
  if (acks.some((ack) => !ack.ok)) notifyRefusal('token', 'Nie udało się zmienić postawy figury.');
}
