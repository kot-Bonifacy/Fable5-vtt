import { request } from '@playwright/test';
import { adminApi, adminTab } from '../../fixtures/admin.ts';
import { queryOne } from '../../fixtures/db.ts';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { SERVER_URL } from '../../instance/paths.ts';

/**
 * Etap 74 — dym UI: tablica „Jak działa VTT” dla nowego MG (74a) i zgłoszenia
 * z górnego paska (74b). Nowy MG w **Firefoksie** dostaje tablicę sam, po
 * „Zaczynamy” nie wraca ani po odświeżeniu, ani w drugiej przeglądarce; wraca
 * z Poradnika pod „?”. Zgłoszenie ze zrzutem z dysku czyta administrator w Chromium.
 */
test.describe.serial('@szybkie dym 74: tablica nowego MG i zgłoszenia', () => {
  const LOGIN = 'mg-74';
  const PASSWORD = 'haslo-mg-74-beta';
  const TEXT = 'Dym 74: kubek nie rzuca po kliknięciu.';
  let gm: Actor;

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('nowy MG widzi tablicę raz, a wraca ona z Poradnika', async ({ cast }) => {
    const admin = await adminApi();
    expect((await admin.post('/api/admin/settings', { data: { registration: true } })).ok()).toBe(
      true,
    );
    await admin.dispose();
    const anon = await request.newContext({ baseURL: SERVER_URL });
    const registered = await anon.post('/api/auth/register', {
      data: { login: LOGIN, password: PASSWORD, repeat: PASSWORD },
    });
    expect(registered.status()).toBe(201);
    await anon.dispose();

    const login = async (actor: Actor) => {
      await actor.page.goto('/');
      await actor.page.locator('#gm-login').fill(LOGIN);
      await actor.page.locator('#gm-password').fill(PASSWORD);
      await actor.page.getByRole('button', { name: 'Zaloguj się' }).click();
    };

    gm = await cast.open('MG-74', 'firefox');
    await login(gm);
    const intro = gm.page.getByRole('region', { name: 'Jak działa VTT' });
    await expect(intro).toBeVisible();
    await expect(intro.getByText('Pierwsze kroki')).toBeVisible();
    await intro.getByRole('button', { name: 'Zaczynamy' }).click();
    await expect(intro).toHaveCount(0);
    await expect
      .poll(
        () =>
          queryOne<{ seen: string | null }>(
            'SELECT introSeenAt AS seen FROM User WHERE login = ?',
            LOGIN,
          )?.seen,
      )
      .not.toBeNull();

    await gm.page.reload();
    await expect(gm.page.locator('.report-button')).toBeVisible();
    await expect(intro).toHaveCount(0);

    const other = await cast.open('MG-74 drugi', 'chromium');
    await login(other);
    await expect(other.page.locator('.report-button')).toBeVisible();
    await expect(other.page.getByRole('region', { name: 'Jak działa VTT' })).toHaveCount(0);

    await gm.page.getByRole('button', { name: /^Poradnik/ }).click();
    await gm.page.getByRole('button', { name: 'Jak działa VTT' }).click();
    await expect(intro).toBeVisible();
    await intro.getByRole('button', { name: 'Zamknij tablicę' }).click();
    await expect(intro).toHaveCount(0);
  });

  test('zgłoszenie ze zrzutem trafia do panelu administratora', async ({ cast }) => {
    await gm.page.locator('.report-button').click();
    const form = gm.page.getByRole('region', { name: 'Zgłoś błąd albo pomysł' });
    await form.getByRole('textbox', { name: 'Opis' }).fill(TEXT);
    const shot = await gm.page.screenshot();
    await form.locator('input[type="file"]').setInputFiles({
      name: 'zrzut.png',
      mimeType: 'image/png',
      buffer: shot,
    });
    await expect(form.locator('.report-preview')).toBeVisible();
    await form.getByRole('button', { name: 'Wyślij' }).click();
    await expect(form).toHaveCount(0);
    expect(
      queryOne<{ authorName: string; kind: string }>(
        'SELECT authorName, kind FROM Report WHERE text = ?',
        TEXT,
      ),
    ).toEqual({ authorName: LOGIN, kind: 'bug' });

    const admin = await cast.admin('chromium');
    await adminTab(admin, 'Zgłoszenia');
    const row = admin.page.locator('.admin-report', { hasText: TEXT });
    await expect(row).toBeVisible();
    await expect(row.locator('.badge')).toHaveText('nowe');
    const image = row.locator('.admin-report-shot img');
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await row.getByRole('button', { name: 'Przyjmij' }).click();
    await expect(row.locator('.badge')).toHaveText('przyjęte');
  });

  test('konsola bez nowych błędów', ({ cast }) => {
    for (const actor of cast.actors) {
      expect(actor.unexpectedErrors(), `${actor.name} (${actor.engine})`).toEqual([]);
    }
  });
});
