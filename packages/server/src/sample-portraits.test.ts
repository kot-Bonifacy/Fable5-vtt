import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { uploadPathOfUrl } from './campaign-uploads.js';
import { loadSamplePortraits, seedPendingSamplePortraits } from './sample-portraits.js';

/**
 * Przykładowe portrety MG (21.11.2026): zestaw z `assets/sample-portraits`
 * trafia do puli nowej kampanii i raz do kampanii sprzed zestawu.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const UPLOADS = mkdtempSync(join(tmpdir(), 'vtt-sample-portraits-'));
const SAMPLES = resolve(import.meta.dirname, '../assets/sample-portraits');
const SCENES = resolve(import.meta.dirname, '../../../data/public/scenes');
const GM_PASSWORD = 'test-haslo';

const config: ServerConfig = {
  port: 0,
  host: '127.0.0.1',
  clientOrigin: 'http://localhost:5173',
  databaseUrl: `file:${TEST_DB}`,
  gmName: 'MG',
  gmPassword: GM_PASSWORD,
  cookieSecret: 'test-cookie-secret',
  sessionTtlDays: 1,
  uploadsDir: UPLOADS,
  dataPublicDir: resolve(import.meta.dirname, '../../../data/public'),
  samplePortraitsDir: SAMPLES,
  dataPrivateDir: resolve(import.meta.dirname, 'fixtures/no-private-data'),
  aiGatewayUrl: 'http://127.0.0.1:1',
  aiGatewayApiKey: '',
  aiHealthIntervalMs: 60_000,
  aiRequestTimeoutMs: 1000,
};

let built: BuiltApp;
let gmCookie: string;

beforeAll(async () => {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: config.databaseUrl },
    stdio: 'pipe',
  });
  built = await buildApp(config, { logger: false, sweepUploads: false });
  const res = await built.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'MG', password: GM_PASSWORD },
  });
  expect(res.statusCode).toBe(200);
  const raw = res.headers['set-cookie'];
  gmCookie = (Array.isArray(raw) ? raw[0] : raw)!.split(';')[0]!;
}, 60_000);

afterAll(async () => {
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // best effort — Windows may still hold the file
  }
});

describe('przykładowe portrety', () => {
  it('zestaw w repo: 57 avatarów z numerami, 18 tylko dla MG, twarze scen przykładowych z kadrem', async () => {
    const samples = await loadSamplePortraits(SAMPLES);
    // 50–54 (09.12, „Kryjówka Maelstromu”), 55 („Zakład ripperdoca”) i owczarki
    // 56–57 (11.12, etap 83a) dopisane na koniec — bez przenumerowania.
    expect(samples).toHaveLength(57);
    expect(samples[0]).toMatchObject({ file: '01.webp', name: 'Avatar 01', gmOnly: true });
    expect(samples.filter((sample) => sample.gmOnly).map((sample) => sample.name)).toEqual([
      'Avatar 01',
      'Avatar 16',
      'Avatar 23',
      'Avatar 24',
      'Avatar 27',
      'Avatar 28',
      'Avatar 29',
      'Avatar 34',
      'Avatar 45',
      'Avatar 48',
      'Avatar 50',
      'Avatar 51',
      'Avatar 52',
      'Avatar 53',
      'Avatar 54',
      'Avatar 55',
      'Avatar 56',
      'Avatar 57',
    ]);
    // Owczarki to jedyna fala dla wszystkich pul (83a), z kadrem łba.
    expect(samples.filter((sample) => sample.wave > 0).map((sample) => sample.name)).toEqual([
      'Avatar 56',
      'Avatar 57',
    ]);
    for (const sample of samples) expect(existsSync(join(SAMPLES, sample.file))).toBe(true);
    // Piotrówna z „Reklamacji” (MG 21.11), a od 28.11 każda twarz figury scen
    // przykładowych: głowa i ramiona; reszta na środek.
    const sceneFaces = readdirSync(SCENES).flatMap((dir) => {
      const file = join(SCENES, dir, 'scene.json');
      if (!existsSync(file)) return [];
      const scene = JSON.parse(readFileSync(file, 'utf8')) as {
        figures?: { portrait?: string }[];
      };
      return (scene.figures ?? []).flatMap((figure) =>
        figure.portrait ? [`Avatar ${figure.portrait.replace('.webp', '')}`] : [],
      );
    });
    expect(
      samples.filter((sample) => sample.crop && sample.wave === 0).map((sample) => sample.name),
    ).toEqual([...new Set(sceneFaces)].sort());
    expect(samples.filter((sample) => sample.wave > 0).every((sample) => sample.crop)).toBe(true);
    expect(samples.find((sample) => sample.name === 'Avatar 34')!.crop).toEqual({
      x: 0.465,
      y: 0.19,
      zoom: 1.9,
    });
  });

  it('nowa kampania dostaje własne kopie w puli, od „Avatar 01” u góry galerii', async () => {
    const res = await built.app.inject({
      method: 'POST',
      url: '/api/campaigns',
      headers: { cookie: gmCookie },
      payload: { name: 'Nowa' },
    });
    expect(res.statusCode).toBe(201);
    const campaignId = (res.json() as { id: string }).id;
    const pool = await built.prisma.portraitAsset.findMany({
      where: { campaignId },
      orderBy: { createdAt: 'desc' },
    });
    expect(pool).toHaveLength(57);
    expect(pool[0]).toMatchObject({ name: 'Avatar 01', gmOnly: true });
    expect(pool[1]).toMatchObject({ name: 'Avatar 02', gmOnly: false });
    expect(pool.find((row) => row.name === 'Avatar 34')).toMatchObject({
      gmOnly: true,
      cropX: 0.465,
      cropY: 0.19,
      cropZoom: 1.9,
    });
    expect(pool.find((row) => row.name === 'Avatar 33')).toMatchObject({ cropX: 0.5, cropZoom: 1 });
    expect(pool.at(-1)!.name).toBe('Avatar 57');
    const first = pool[0]!;
    expect(first.url).toMatch(new RegExp(`^/uploads/campaigns/${campaignId}/portraits/`));
    expect(readFileSync(uploadPathOfUrl(UPLOADS, first.url)!)).toEqual(
      readFileSync(join(SAMPLES, '01.webp')),
    );
    const campaign = await built.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    expect(campaign.samplePortraitsSeeded).toBe(true);
    // Cały zestaw w puli — fala owczarków (83a) nie przyjdzie drugi raz.
    expect(campaign.samplePortraitsWave).toBe(1);
  });

  it('fala 83a: kampania z zestawem dostaje owczarki raz, na górze galerii, bez powtórki z kosza', async () => {
    const p = built.prisma;
    const options = {
      uploadsDir: UPLOADS,
      samplesDir: SAMPLES,
      samples: await loadSamplePortraits(SAMPLES),
    };
    // Pula sprzed 83a: zestaw jest (flaga), owczarków nie ma.
    const before = await p.campaign.create({
      data: { name: 'Przed psami', samplePortraitsSeeded: true },
    });
    const own = await p.portraitAsset.create({
      data: {
        campaignId: before.id,
        name: 'Avatar 01',
        url: `/uploads/campaigns/${before.id}/portraits/a01.webp`,
        width: 10,
        height: 10,
      },
    });
    // Druga: Avatar 57 już leży w koszu (np. z paczki) — nie wraca.
    const trashed = await p.campaign.create({
      data: { name: 'Pies w koszu', samplePortraitsSeeded: true },
    });
    await p.portraitAsset.create({
      data: {
        campaignId: trashed.id,
        name: 'Avatar 57',
        url: `/uploads/campaigns/${trashed.id}/portraits/a57.webp`,
        width: 697,
        height: 887,
        retired: true,
      },
    });
    await seedPendingSamplePortraits(p, options, built.app.log);
    await seedPendingSamplePortraits(p, options, built.app.log);

    const pool = await p.portraitAsset.findMany({
      where: { campaignId: before.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(pool.map((row) => row.name)).toEqual(['Avatar 56', 'Avatar 57', 'Avatar 01']);
    expect(pool[0]).toMatchObject({ gmOnly: true, cropX: 0.5, cropY: 0.33, cropZoom: 1.15 });
    expect(pool[2]!.id).toBe(own.id);
    expect(readFileSync(uploadPathOfUrl(UPLOADS, pool[0]!.url)!)).toEqual(
      readFileSync(join(SAMPLES, '56.webp')),
    );
    const dogs = await p.portraitAsset.findMany({
      where: { campaignId: trashed.id },
      orderBy: { name: 'asc' },
    });
    expect(dogs.map((row) => [row.name, row.retired])).toEqual([
      ['Avatar 56', false],
      ['Avatar 57', true],
    ]);
    for (const id of [before.id, trashed.id]) {
      const row = await p.campaign.findUniqueOrThrow({ where: { id } });
      expect(row.samplePortraitsWave).toBe(1);
    }
  });

  it('kampania sprzed zestawu dostaje go raz, pod portretami MG', async () => {
    const p = built.prisma;
    const old = await p.campaign.create({ data: { name: 'Stara' } });
    const own = await p.portraitAsset.create({
      data: {
        campaignId: old.id,
        name: 'Własny',
        url: `/uploads/campaigns/${old.id}/portraits/wlasny.webp`,
        width: 10,
        height: 10,
      },
    });
    const options = {
      uploadsDir: UPLOADS,
      samplesDir: SAMPLES,
      samples: await loadSamplePortraits(SAMPLES),
    };
    await seedPendingSamplePortraits(p, options, built.app.log);
    await seedPendingSamplePortraits(p, options, built.app.log);
    const pool = await p.portraitAsset.findMany({
      where: { campaignId: old.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(pool).toHaveLength(58);
    expect(pool[0]!.id).toBe(own.id);
    expect(pool[1]!.name).toBe('Avatar 01');
  });

  it('migracja 21.11: Avatar 34 z zestawu przechodzi do MG, kadr tylko tam, gdzie MG go nie ruszał', async () => {
    const p = built.prisma;
    const campaign = await p.campaign.create({ data: { name: 'Przed Piotrówną' } });
    const row = (name: string, extra: Record<string, number> = {}) =>
      p.portraitAsset.create({
        data: {
          campaignId: campaign.id,
          name,
          url: `/uploads/campaigns/${campaign.id}/portraits/${name.replace(' ', '-')}.webp`,
          width: 647,
          height: 862,
          ...extra,
        },
      });
    const untouched = await row('Avatar 34');
    const cropped = await row('Avatar 34', { cropX: 0.3, cropY: 0.1, cropZoom: 2 });
    const other = await row('Avatar 33');
    const sql = readFileSync(
      resolve(
        import.meta.dirname,
        '../prisma/migrations/20261121200000_sample_portrait_34_gm_only/migration.sql',
      ),
      'utf8',
    );
    for (const statement of sql
      .replace(/^--.*$/gm, '')
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)) {
      await p.$executeRawUnsafe(statement);
    }
    const after = async (id: string) => p.portraitAsset.findUniqueOrThrow({ where: { id } });
    expect(await after(untouched.id)).toMatchObject({
      gmOnly: true,
      cropX: 0.465,
      cropY: 0.19,
      cropZoom: 1.9,
    });
    expect(await after(cropped.id)).toMatchObject({
      gmOnly: true,
      cropX: 0.3,
      cropY: 0.1,
      cropZoom: 2,
    });
    expect(await after(other.id)).toMatchObject({ gmOnly: false, cropX: 0.5 });
  });

  it('migracja 28.11: twarze scen przykładowych dostają kadr zestawu, kadr MG zostaje', async () => {
    const p = built.prisma;
    const campaign = await p.campaign.create({ data: { name: 'Przed kadrami scen' } });
    const row = (name: string, width: number, height: number, extra = {}) =>
      p.portraitAsset.create({
        data: {
          campaignId: campaign.id,
          name,
          url: `/uploads/campaigns/${campaign.id}/portraits/${randomBytes(4).toString('hex')}.webp`,
          width,
          height,
          ...extra,
        },
      });
    const malcolm = await row('Avatar 16', 503, 895);
    const cropped = await row('Avatar 47', 810, 1024, { cropX: 0.4, cropY: 0.1, cropZoom: 2 });
    const uploaded = await row('Avatar 16', 1200, 1600);
    const other = await row('Avatar 03', 800, 800);
    await runMigration('20261128120000_sample_portrait_scene_crops');
    const after = async (id: string) => p.portraitAsset.findUniqueOrThrow({ where: { id } });
    expect(await after(malcolm.id)).toMatchObject({ cropX: 0.47, cropY: 0.22, cropZoom: 1.35 });
    expect(await after(cropped.id)).toMatchObject({ cropX: 0.4, cropY: 0.1, cropZoom: 2 });
    expect(await after(uploaded.id)).toMatchObject({ cropX: 0.5, cropY: 0.5, cropZoom: 1 });
    expect(await after(other.id)).toMatchObject({ cropX: 0.5, cropY: 0.5, cropZoom: 1 });
    // Kadr migracji to kadr zestawu — nowa kampania dostaje ten sam z manifestu.
    const samples = await loadSamplePortraits(SAMPLES);
    const sql = migrationSql('20261128120000_sample_portrait_scene_crops');
    // Portrety dopisane po 28.11 (50+, „Kryjówka Maelstromu”) przychodzą do puli
    // już z kadrem — starych wierszy do poprawienia nie mają.
    const before = (s: { name: string }) => Number(s.name.replace('Avatar ', '')) <= 49;
    for (const sample of samples.filter((s) => s.crop && s.name !== 'Avatar 34' && before(s))) {
      expect(sql).toContain(
        `SET "cropX" = ${sample.crop!.x}, "cropY" = ${sample.crop!.y}, "cropZoom" = ${sample.crop!.zoom}
` + `WHERE "name" = '${sample.name}' AND "width" = ${sample.width} AND "height" = ${sample.height}`,
      );
    }
  });
});

function migrationSql(name: string): string {
  return readFileSync(
    resolve(import.meta.dirname, `../prisma/migrations/${name}/migration.sql`),
    'utf8',
  );
}

async function runMigration(name: string): Promise<void> {
  for (const statement of migrationSql(name)
    .replace(/^--.*$/gm, '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)) {
    await built.prisma.$executeRawUnsafe(statement);
  }
}
