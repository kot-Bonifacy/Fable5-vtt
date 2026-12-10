import type { Locator } from '@playwright/test';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { apiGm, characterId, cookieHeader } from '../../fixtures/nocna-zmiana.ts';
import { seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { DEAD_GATEWAY, rawSocket } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';

/**
 * Etap 81 „Poradnik pod „?”: jak działa cyborgizacja” (zlecenie MG z 10.12.2026)
 * na punkcie `po-T6`.
 *
 * Kowal (Marek, Firefox) ma po T6a Cyberoko bez wybranego miejsca, Iskra (Ola,
 * Firefox) — Sprzęg neuralny ze Złączami. Scenariusz:
 *
 * - „?” otwiera okno „Poradnik” na zakładce „Cyborgizacja”: pięć podstaw, przy
 *   każdej stan z karty (Kowal: Cyberoko ✓ 1 z 2, reszta ✗), pinezka oka świeci;
 * - „W Kompendium →” przy Cybernodze otwiera jej kartę w bocznym panelu,
 *   a po „Kup do Wyposażenia” poradnik pokazuje ją jako „W Wyposażeniu”;
 * - Iskra widzi swój Sprzęg jako wszczepiony;
 * - MG wybiera postać z listy, a zakładka „Skróty klawiszowe” zostaje
 *   zapamiętana po zamknięciu i ponownym otwarciu okna.
 */

const SCREENSHOTS = process.env.E2E_SHOTS_DIR;

async function openGuide(actor: Actor): Promise<Locator> {
  const guide = actor.page.getByRole('region', { name: 'Poradnik' });
  if (!(await guide.isVisible())) {
    await actor.page.getByRole('button', { name: /^Poradnik/ }).click();
  }
  await expect(guide).toBeVisible();
  return guide;
}

const card = (guide: Locator, spot: string) =>
  guide.locator(`.chrome-guide-card[data-spot="${spot}"]`);
const statusOf = (guide: Locator, spot: string) =>
  card(guide, spot).locator('.chrome-guide-status');

test.describe.serial('t81 poradnik cyborgizacji @szybkie', () => {
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6(DEAD_GATEWAY);
    test.setTimeout(5 * 60_000);
    // Po T6 Kowal jest spłukany, a test kupuje Cybernogę do Wyposażenia.
    const { socket } = await rawSocket(await cookieHeader(await apiGm()));
    const funded = await emitAck(socket!, 'economy:adjust', {
      characterId: characterId('Kowal'),
      balance: 10_000,
    });
    expect(funded.ok, JSON.stringify(funded)).toBe(true);
    socket!.disconnect();
    const seated = await seat(cast, ['Marek', 'Ola']);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
  });

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('gracz: „?” otwiera Poradnik na cyborgizacji ze stanem podstaw swojej postaci', async () => {
    await marek.page.locator('body').press('?');
    const guide = await openGuide(marek);
    await expect(guide.getByRole('tab', { name: 'Cyborgizacja' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(guide.locator('.chrome-guide-who')).toContainText('Kowal');
    await expect(guide.locator('.chrome-guide-card')).toHaveCount(5);
    await expect(statusOf(guide, 'eye')).toHaveText(/^✓ Wszczepione \(1 z 2\)/);
    for (const spot of ['neural', 'audio', 'arm', 'leg']) {
      await expect(statusOf(guide, spot), spot).toHaveText(/^✗ Brak/);
    }
    // Pinezki: jedno oko świeci, drugie i reszta podstaw nie.
    await expect(guide.locator('.chrome-guide-pin[data-state="on"]')).toHaveCount(1);
    await expect(guide.locator('.chrome-guide-pin[data-box="eyeRight"]')).toHaveAttribute(
      'data-state',
      'on',
    );
    // Gniazda podstawy i przykładowe opcje z Kompendium.
    await expect(card(guide, 'arm').locator('.chrome-guide-slot').first()).toBeVisible();
    await expect(
      card(guide, 'neural').locator('.chrome-guide-options button').first(),
    ).toBeVisible();
    if (SCREENSHOTS) {
      await marek.page.screenshot({ path: `${SCREENSHOTS}/81-1-poradnik-gracz.png` });
      await guide.locator('.chrome-guide').evaluate((el) => el.scrollTo(0, 900));
      await marek.page.screenshot({ path: `${SCREENSHOTS}/81-2-poradnik-droga.png` });
      await guide.locator('.chrome-guide').evaluate((el) => el.scrollTo(0, 99999));
      await marek.page.screenshot({ path: `${SCREENSHOTS}/81-3-poradnik-czlowieczenstwo.png` });
      await guide.locator('.chrome-guide').evaluate((el) => el.scrollTo(0, 0));
    }
  });

  test('gracz: odsyłacz do Kompendium, zakup podstawy do Wyposażenia', async () => {
    const guide = await openGuide(marek);
    await card(guide, 'leg').getByRole('button', { name: 'W Kompendium →' }).click();
    const entry = marek.page.locator('.compendium-panel .compendium-card');
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Cybernoga');
    await entry.getByRole('button', { name: /^Kup do Wyposażenia/ }).click();
    await expect(statusOf(guide, 'leg')).toHaveText(/^▣ W Wyposażeniu/);
    await expect(guide.locator('.chrome-guide-pin[data-box="legRight"]')).toHaveAttribute(
      'data-state',
      'gear',
    );
    if (SCREENSHOTS) {
      await marek.page.screenshot({ path: `${SCREENSHOTS}/81-4-poradnik-wyposazenie.png` });
    }
  });

  test('drugi gracz widzi swoją postać: Iskra ma Sprzęg neuralny', async () => {
    const guide = await openGuide(ola);
    await expect(guide.locator('.chrome-guide-who')).toContainText('Iskra');
    await expect(statusOf(guide, 'neural')).toHaveText(/^✓ Wszczepione/);
    await expect(statusOf(guide, 'eye')).toHaveText(/^✗ Brak/);
  });

  test('MG: wybór postaci i zapamiętana zakładka skrótów', async () => {
    const guide = await openGuide(mg);
    const picker = guide.locator('.chrome-guide-who select');
    await expect(picker).toBeVisible();
    await picker.selectOption({ label: 'Iskra' });
    await expect(statusOf(guide, 'neural')).toHaveText(/^✓ Wszczepione/);
    await picker.selectOption({ label: 'Kowal' });
    await expect(statusOf(guide, 'eye')).toHaveText(/^✓ Wszczepione \(1 z 2\)/);

    await guide.getByRole('tab', { name: 'Skróty klawiszowe' }).click();
    await expect(guide.locator('.shortcuts-row').first()).toBeVisible();
    await guide.getByRole('button', { name: 'Zamknij poradnik' }).click();
    await expect(guide).toHaveCount(0);
    const again = await openGuide(mg);
    await expect(again.getByRole('tab', { name: 'Skróty klawiszowe' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(again.locator('.shortcuts-search input')).toBeVisible();
  });
});
