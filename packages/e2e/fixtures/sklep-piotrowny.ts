import type { Locator } from '@playwright/test';
import { expect, type Actor } from './actors.ts';
import { sceneListRow } from './brama.ts';
import { queryOne } from './db.ts';
import { campaignId } from './nocna-zmiana.ts';
import { centreCamera, clickOnMap, walkOnMap } from './scene.ts';

/**
 * Scena przykładowa „Sklep Piotrówny” (etap 66g, wzorzec
 * `data/public/scenes/sklep-piotrowny/`) — wspólne kroki stałych przebiegów
 * `46-wymiana/t66g-*`: dodanie sceny z „Przykładowych”, wejście klienta do
 * hali i okno „Wymiana” przy ladzie (półka, salon, warsztat).
 */

export const SHOP_SCENE = 'Sklep Piotrówny';
export const SHOP_SIGN = 'U Piotra — broń i tuning';
/** `gridSizePx` wzorca (1448 px / 24 kratki, zapisane do szóstego miejsca). */
export const SHOP_G = 60.333333;
/** Środek kratki sceny (kratki liczone od 0, jak `x`/`y` figur wzorca). */
export const shopCell = (x: number, y: number) => ({ x: x * SHOP_G, y: y * SHOP_G });
/** Lewy górny róg figury stojącej w kratce o środku (x, y). */
export const shopCorner = (x: number, y: number) => ({
  x: (x - 0.5) * SHOP_G,
  y: (y - 0.5) * SHOP_G,
});
/** Punkt startu sceny — chodnik przed wejściem. */
export const SHOP_START = { x: 6.5, y: 12.5 };
/** Dywanik przed ladą — sąsiad Piotrówny (16,5; 6,5). */
export const SHOP_CARPET = { x: 15.5, y: 6.5 };
export const SHOP_PIOTROWNA = { x: 16.5, y: 6.5 };

const NBSP = String.fromCharCode(0xa0);
/** Kwota jak `formatEddies`: tysiące po twardej spacji. */
export const edText = (value: number) =>
  `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)} ed`;
/** „1 234 ed” → 1234 (`\s` łapie też twarde i wąskie twarde). */
export const edOf = (text: string): number => {
  const match = /(\d[\d\s]*)\s*ed/.exec(text);
  if (!match) throw new Error(`E2E: no price in "${text}"`);
  return Number(match[1]!.replace(/[\s]/g, ''));
};
/** Mnożnik ceny handlarza, jak `cpredVehicleQuote`: `round(cena × % / 100)`. */
export const mul = (price: number, pct: number) => Math.round((price * pct) / 100);

export const exchangeOf = (actor: Actor) => actor.page.locator('section[aria-label="Wymiana"]');
export const counterpartOf = (actor: Actor) => exchangeOf(actor).getByLabel('Druga strona');
export const shelfOf = (actor: Actor) => exchangeOf(actor).locator('[data-exchange-drop="shelf"]');
export const salonOf = (actor: Actor) =>
  exchangeOf(actor).getByRole('region', { name: 'Salon — auta' });
export const workshopOf = (actor: Actor) =>
  exchangeOf(actor).getByRole('region', { name: 'Warsztat — ulepszenia i naprawa' });
export function tileIn(scope: Locator, name: string): Locator {
  return scope.locator(`.item-tile[data-item-name=${JSON.stringify(name)}]`);
}

/** MG dodaje scenę z „Przykładowych” (UI); kompendium E2E zna wszystko, czego wzorzec chce. */
export async function addShopScene(mg: Actor): Promise<string> {
  const page = mg.page;
  await page.getByRole('button', { name: 'Sceny', exact: true }).click();
  const templates = page.locator('details.scene-templates');
  await templates.locator('summary').click();
  const row = sceneListRow(page, SHOP_SCENE).filter({ has: page.getByText('Dodaj do kampanii') });
  await row.getByRole('button', { name: 'Dodaj do kampanii' }).click();
  const scene = () =>
    queryOne<{ id: string }>(
      'SELECT id FROM Scene WHERE campaignId = ? AND name = ?',
      campaignId(),
      SHOP_SCENE,
    );
  await expect.poll(scene).toBeTruthy();
  await expect(page.locator('.notice', { hasText: 'Kompendium tej kampanii nie zna' })).toHaveCount(
    0,
  );
  return scene()!.id;
}

/** Kratka figury (środek, jak `x`/`y` figur wzorca: 6,5; 12,5). */
export function tokenCellOf(tokenId: string) {
  const row = queryOne<{ x: number; y: number }>('SELECT x, y FROM Token WHERE id = ?', tokenId)!;
  return { x: Math.round(row.x / SHOP_G) + 0.5, y: Math.round(row.y / SHOP_G) + 0.5 };
}

/** Drzwi wejściowe (poziome, na y = 11). */
export function entranceOpen(sceneId: string): number | undefined {
  return queryOne<{ open: number }>(
    "SELECT open FROM Wall WHERE sceneId = ? AND kind = 'door' AND abs(y1 - ?) < 1 AND abs(y2 - ?) < 1",
    sceneId,
    11 * SHOP_G,
    11 * SHOP_G,
  )?.open;
}

/**
 * Klik we własną figurę (bez niego gracz tylko „podgląda”), potem marsz.
 * Jedno kliknięcie na odcinek: Neutralne kamery, wieżyczka i Piotrówna,
 * wyłaniające się zza regałów, nie przerywają marszu (MG 25.11 — przerywają
 * tylko Wrogie, a te zatrzymuje serwer).
 */
export async function walkTo(player: Actor, tokenId: string, to: { x: number; y: number }) {
  const page = player.page;
  const at = tokenCellOf(tokenId);
  await clickOnMap(page, shopCell(at.x, at.y));
  await walkOnMap(page, shopCell(to.x, to.y));
  await expect.poll(() => tokenCellOf(tokenId), { timeout: 30_000 }).toEqual(to);
  await expect(page.locator('.notice', { hasText: 'marsz przerwany' })).toHaveCount(0);
}

/**
 * Z chodnika pod drzwi (zamknięte, bez zamka — „otwarte do zamknięcia”),
 * klamka, do hali i na dywanik przed ladą.
 */
export async function enterShop(player: Actor, tokenId: string, sceneId: string) {
  const page = player.page;
  await centreCamera(page, shopCell(8, 10));
  await walkTo(player, tokenId, { x: 6.5, y: 11.5 });
  expect(entranceOpen(sceneId)).toBe(0);
  await clickOnMap(page, shopCell(7, 11));
  await expect.poll(() => entranceOpen(sceneId)).toBe(1);
  await walkTo(player, tokenId, { x: 7.5, y: 9.5 });
  await centreCamera(page, shopCell(12, 7));
  await walkTo(player, tokenId, SHOP_CARPET);
}

/** Prawy klik w Piotrównę → „🤝 Wymiana…”: okno w trybie handlarza z jej półką. */
export async function openShop(player: Actor) {
  const page = player.page;
  await page.keyboard.press('Escape');
  await clickOnMap(page, shopCell(SHOP_PIOTROWNA.x, SHOP_PIOTROWNA.y), 'right');
  await page.getByRole('button', { name: '🤝 Wymiana…' }).click();
  await expect(exchangeOf(player)).toHaveAttribute('data-exchange-mode', 'merchant');
  await expect(shelfOf(player)).toContainText(`Towar: ${SHOP_SIGN}`);
}
