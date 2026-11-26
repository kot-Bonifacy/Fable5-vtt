import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminReportView, CampaignSummary, ReportCreated } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';
import { TEST_ADMIN, adminCookie } from './test-admin.js';

/**
 * Zgłoszenia błędów i pomysłów (etap 74b): wysyła każdy zalogowany, czyta
 * tylko administrator; zrzut nie leży pod statycznym `/uploads/`.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';

const config: ServerConfig = {
  port: 0,
  host: '127.0.0.1',
  clientOrigin: 'http://localhost:5173',
  databaseUrl: `file:${TEST_DB}`,
  gmName: 'MG',
  gmPassword: GM_PASSWORD,
  ...TEST_ADMIN,
  cookieSecret: 'test-cookie-secret',
  sessionTtlDays: 1,
  uploadsDir: mkdtempSync(join(tmpdir(), 'vtt-uploads-')),
  dataPublicDir: resolve(import.meta.dirname, '../../../data/public'),
  dataPrivateDir: resolve(import.meta.dirname, 'fixtures/no-private-data'),
  aiGatewayUrl: 'http://127.0.0.1:1',
  aiGatewayApiKey: '',
  aiHealthIntervalMs: 60_000,
  aiRequestTimeoutMs: 1000,
};

let built: BuiltApp;
let gmCookie: string;
let playerCookie: string;
let admin: string;

function cookieOf(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('missing set-cookie header');
  return raw.split(';')[0]!;
}

/** Ręczny `multipart/form-data` — `inject` nie składa go sam. */
function multipart(
  fields: Record<string, string>,
  file?: { name: string; type: string; data: Buffer },
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----vtt${randomBytes(8).toString('hex')}`;
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="screenshot"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
      ),
      file.data,
      Buffer.from('\r\n'),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

async function send(
  cookie: string | null,
  fields: Record<string, string>,
  file?: { name: string; type: string; data: Buffer },
) {
  const body = multipart(fields, file);
  return built.app.inject({
    method: 'POST',
    url: '/api/reports',
    headers: { ...body.headers, ...(cookie ? { cookie } : {}) },
    payload: body.payload,
  });
}

beforeAll(async () => {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: config.databaseUrl },
    stdio: 'pipe',
  });
  built = await buildApp(config, { logger: false, sweepUploads: false });
  await built.app.ready();

  const gmLogin = await built.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'MG', password: GM_PASSWORD },
  });
  gmCookie = cookieOf(gmLogin.headers['set-cookie']);
  const created = await built.app.inject({
    method: 'POST',
    url: '/api/campaigns',
    headers: { cookie: gmCookie },
    payload: { name: 'Beta stołu' },
  });
  const campaign = created.json() as CampaignSummary;
  const join = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaign.id, 'Ola'),
  });
  playerCookie = cookieOf(join.headers['set-cookie']);
  admin = await adminCookie(built);
}, 60_000);

afterAll(async () => {
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // best effort — Windows may still hold the file
  }
});

describe('zgłoszenia (etap 74b)', () => {
  it('gracz wysyła błąd ze zrzutem, administrator go widzi i ogląda zrzut', async () => {
    const png = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: 'teal' },
    })
      .png()
      .toBuffer();
    const res = await send(
      playerCookie,
      {
        kind: 'bug',
        text: '  Kubek nie rzuca  ',
        context: JSON.stringify({ path: '/', viewport: '1920×1080', junk: 42 }),
      },
      { name: 'zrzut.png', type: 'image/png', data: png },
    );
    expect(res.statusCode).toBe(201);
    const { id } = res.json() as ReportCreated;

    const list = await built.app.inject({
      method: 'GET',
      url: '/api/admin/reports',
      headers: { cookie: admin },
    });
    const row = (list.json() as AdminReportView[]).find((report) => report.id === id)!;
    expect(row).toMatchObject({
      kind: 'bug',
      status: 'new',
      text: 'Kubek nie rzuca',
      authorName: 'Ola',
      authorRole: 'PLAYER',
      campaignName: 'Beta stołu',
      context: { path: '/', viewport: '1920×1080' },
    });
    expect(row.screenshotUrl).toBe(`/api/admin/reports/${id}/screenshot`);

    const shot = await built.app.inject({
      method: 'GET',
      url: row.screenshotUrl!,
      headers: { cookie: admin },
    });
    expect(shot.statusCode).toBe(200);
    expect(shot.headers['content-type']).toBe('image/webp');
    const meta = await sharp(shot.rawPayload).metadata();
    expect(meta.width).toBe(2560);

    // Ani gracz, ani MG nie czytają zrzutu — ani trasą, ani spod `/uploads/`.
    const asGm = await built.app.inject({
      method: 'GET',
      url: row.screenshotUrl!,
      headers: { cookie: gmCookie },
    });
    expect(asGm.statusCode).toBe(403);
    const fileName = (await built.prisma.report.findUnique({ where: { id } }))!.screenshot!;
    expect(existsSync(join(config.uploadsDir, 'reports', fileName))).toBe(true);
    const direct = await built.app.inject({
      method: 'GET',
      url: `/uploads/reports/${fileName}`,
      headers: { cookie: playerCookie },
    });
    expect(direct.statusCode).toBe(404);
  });

  it('MG wysyła pomysł bez zrzutu', async () => {
    const res = await send(gmCookie, { kind: 'idea', text: 'Ciemniejsza mgła' });
    expect(res.statusCode).toBe(201);
  });

  it('odmawia pustego opisu, złego rodzaju, nie-obrazka i bez logowania', async () => {
    expect((await send(playerCookie, { kind: 'bug', text: '   ' })).json()).toEqual({
      error: 'REPORT_TEXT_REQUIRED',
    });
    expect((await send(playerCookie, { kind: 'spam', text: 'x' })).statusCode).toBe(400);
    const notImage = await send(
      playerCookie,
      { kind: 'bug', text: 'x' },
      { name: 'a.png', type: 'image/png', data: Buffer.from('to nie obraz') },
    );
    expect(notImage.json()).toEqual({ error: 'UNSUPPORTED_IMAGE' });
    expect((await send(null, { kind: 'bug', text: 'x' })).statusCode).toBe(401);
  });

  it('listę, status i usunięcie ma tylko administrator', async () => {
    const forbidden = await built.app.inject({
      method: 'GET',
      url: '/api/admin/reports',
      headers: { cookie: gmCookie },
    });
    expect(forbidden.statusCode).toBe(403);

    const { id } = (await send(playerCookie, { kind: 'idea', text: 'Do usunięcia' })).json() as {
      id: string;
    };
    const status = await built.app.inject({
      method: 'POST',
      url: `/api/admin/reports/${id}/status`,
      headers: { cookie: admin },
      payload: { status: 'accepted' },
    });
    expect(status.statusCode).toBe(200);
    expect((await built.prisma.report.findUnique({ where: { id } }))!.status).toBe('accepted');

    const bad = await built.app.inject({
      method: 'POST',
      url: `/api/admin/reports/${id}/status`,
      headers: { cookie: admin },
      payload: { status: 'whatever' },
    });
    expect(bad.statusCode).toBe(400);

    const removed = await built.app.inject({
      method: 'DELETE',
      url: `/api/admin/reports/${id}`,
      headers: { cookie: admin },
    });
    expect(removed.statusCode).toBe(200);
    expect(await built.prisma.report.findUnique({ where: { id } })).toBeNull();
  });
});
