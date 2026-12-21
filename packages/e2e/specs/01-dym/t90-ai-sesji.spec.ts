import { query, queryOne } from '../../fixtures/db.ts';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { createCampaign } from '../../fixtures/table.ts';
import { emitAck } from '../../fixtures/socket.ts';

/**
 * Etap 90 — AI jednej trwającej sesji z panelu administratora: „Włącz AI” bez
 * zgody i bez „Udostępniam AI”, przeniesienie z innej sesji po potwierdzeniu,
 * „Wyłącz AI” i koniec sesji, który zabiera wybór. Administrator w **Firefoksie**.
 *
 * Bez żywego gatewaya: kto ma AI, rozstrzyga serwer, a panel dopisuje tylko
 * „ale model na PC nie działa”. Żądania do modelu sprawdza T9b na atrapie.
 */
test.describe.serial('@szybkie dym 90: AI trwającej sesji', () => {
  const LOGIN = 'mg-90';
  const PASSWORD = 'haslo-mg-90-dlugie';
  const OWN = 'Ulice 90';
  const GUEST = 'Pustkowia 90';
  let admin: Actor;
  let owner: Actor;
  let guest: Actor;

  /** Wiersz sesji po nazwie kampanii w nagłówku — zdanie o AI wymienia też tę drugą. */
  const row = (campaign: string) =>
    admin.page.locator('.admin-session', {
      has: admin.page.locator('.owner-account-login', { hasText: campaign }),
    });
  const reason = async (actor: Actor) =>
    (await actor.store<{ status: { reason?: string | null } }>('ai')).status.reason;
  const endSessions = async () => {
    const socket = await owner.socket();
    for (const { id } of query<{ id: string }>(
      'SELECT id FROM Campaign WHERE sessionStartedAt IS NOT NULL AND gmId IN (SELECT id FROM User WHERE owner = 1)',
    )) {
      expect((await emitAck(socket, 'session:end', { campaignId: id })).ok).toBe(true);
    }
    socket.disconnect();
  };

  test.afterAll(async ({ cast }) => {
    await cast.closeAll();
  });

  test('sesja MG bez zgody: powód w wierszu, „Włącz AI” pyta, komu je zabrać', async ({ cast }) => {
    admin = await cast.admin('firefox');
    owner = await cast.mg('chromium');
    await endSessions();
    for (const campaign of query<{ id: string }>(
      'SELECT id FROM Campaign WHERE sessionStartedAt IS NOT NULL',
    )) {
      const ended = await admin.page.request.post(`/api/admin/sessions/${campaign.id}/end`);
      expect(ended.ok()).toBe(true);
    }
    await createCampaign(owner, OWN);
    guest = await cast.open('MG-90', 'chromium');
    const registered = await guest.context.request.post('/api/auth/register', {
      data: { login: LOGIN, password: PASSWORD, repeat: PASSWORD },
      headers: { 'x-forwarded-for': '10.90.90.1' },
    });
    expect(registered.status()).toBe(201);
    await createCampaign(guest, GUEST);
    await guest.page.goto('/');

    await expect(row(OWN)).toContainText('AI włączone');
    await expect(row(GUEST)).toContainText('bez AI — MG nie ma stałej zgody');
    await row(GUEST).getByRole('button', { name: 'Włącz AI' }).click();
    await expect(row(GUEST)).toContainText(`Zabrać AI sesji „${OWN}”?`);
    await row(GUEST).getByRole('button', { name: 'Nie', exact: true }).click();
    await expect(row(OWN)).toContainText('AI włączone');
  });

  test('po potwierdzeniu AI przechodzi, zgody MG nie dostaje, a „Wyłącz AI” oddaje je dalej', async () => {
    await row(GUEST).getByRole('button', { name: 'Włącz AI' }).click();
    await row(GUEST).getByRole('button', { name: 'Tak, przenieś AI' }).click();
    await expect(row(GUEST)).toContainText('AI włączone');
    await expect(row(OWN)).toContainText(`czeka na AI — ma je „${GUEST}”`);
    await expect(admin.page.locator('.owner-ai-lease')).toContainText(GUEST);
    expect(queryOne('SELECT aiAccess FROM User WHERE login = ?', LOGIN)).toEqual({
      aiAccess: null,
    });

    await row(GUEST).getByRole('button', { name: 'Wyłącz AI' }).click();
    await expect(row(GUEST)).toContainText('bez AI — wyłączone na tę sesję');
    await expect(row(OWN)).toContainText('AI włączone');
    // MG widzi powód u siebie (przy martwym gatewayu zasłania go „offline”).
    await expect.poll(() => reason(guest)).toMatch(/session-off|offline/);
  });

  test('koniec sesji zabiera wybór i oddaje slot', async () => {
    await row(GUEST).getByRole('button', { name: 'Włącz AI' }).click();
    await row(GUEST).getByRole('button', { name: 'Tak, przenieś AI' }).click();
    await expect(row(GUEST)).toContainText('AI włączone');
    await row(GUEST).getByRole('button', { name: 'Zakończ sesję' }).click();
    await row(GUEST).getByRole('button', { name: 'Tak, zakończ' }).click();
    await expect(row(GUEST)).toHaveCount(0);
    await expect(row(OWN)).toContainText('AI włączone');
    expect(queryOne('SELECT aiSession FROM Campaign WHERE name = ?', GUEST)).toEqual({
      aiSession: null,
    });
    await endSessions();
  });

  test('konsola bez nowych błędów', () => {
    for (const actor of [admin, owner, guest]) {
      expect(actor.unexpectedErrors(), `${actor.name} (${actor.engine})`).toEqual([]);
    }
  });
});
