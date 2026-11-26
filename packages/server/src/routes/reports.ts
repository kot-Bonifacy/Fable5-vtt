import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import type { AdminReportView, ReportContext, ReportCreated } from '@vtt/shared';
import {
  REPORTS_PER_DAY,
  REPORT_SCREENSHOT_MAX_BYTES,
  REPORT_SCREENSHOT_MAX_SIDE,
  REPORT_TEXT_MAX,
  isReportKind,
  isReportStatus,
} from '@vtt/shared';
import type { AppContext } from '../context.js';
import type { Report } from '../generated/prisma/client.js';
import { requireAdmin, requireAuth } from '../auth/guards.js';
import { notifyAdmins } from '../realtime/admin-room.js';
import type { RealtimeDeps } from '../realtime/registry.js';
import { getUserActiveCampaign } from './helpers.js';

/**
 * Zgłoszenia błędów i pomysłów (etap 74b). Wysyła każdy zalogowany przy stole
 * (MG i gracz, także między sesjami), czyta wyłącznie administrator.
 *
 * Zrzut leży w `uploads/reports/`, ale **nie** jest plikiem stołu: strażnik
 * `/uploads/` w `app.ts` zna tylko pliki kampanii i `art/`, więc pod
 * statycznym adresem każdy dostaje 404, a administrator czyta go trasą niżej.
 * Sprzątanie uploadów (`uploads-gc.ts`) tego katalogu nie zna — plik znika
 * razem ze zgłoszeniem.
 */

const REPORTS_DIR = 'reports';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Ile wierszy pokazuje panel — beta z kilkoma stołami nie uzbiera więcej. */
const ADMIN_LIST_LIMIT = 300;
const CONTEXT_FIELD_MAX = 300;

function parseContext(raw: string | undefined): ReportContext {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  const context: ReportContext = {};
  for (const key of ['path', 'userAgent', 'viewport', 'scene'] as const) {
    const field = source[key];
    if (typeof field === 'string' && field.trim()) {
      context[key] = field.trim().slice(0, CONTEXT_FIELD_MAX);
    }
  }
  return context;
}

function reportView(row: Report): AdminReportView {
  return {
    id: row.id,
    kind: isReportKind(row.kind) ? row.kind : 'bug',
    status: isReportStatus(row.status) ? row.status : 'new',
    text: row.text,
    authorName: row.authorName,
    authorRole: row.authorRole,
    campaignName: row.campaignName,
    context: parseContext(row.context),
    screenshotUrl: row.screenshot ? `/api/admin/reports/${row.id}/screenshot` : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Każdy dekodowalny obraz wychodzi jako WebP bez EXIF-u, obrócony i przycięty do limitu boku. */
async function storedScreenshot(buffer: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(buffer, { limitInputPixels: 50_000_000 });
    const meta = await image.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) return null;
    return await image
      .rotate()
      .resize({
        width: REPORT_SCREENSHOT_MAX_SIDE,
        height: REPORT_SCREENSHOT_MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    return null;
  }
}

export function registerReportRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  deps: RealtimeDeps,
): void {
  const reportsDir = join(ctx.config.uploadsDir, REPORTS_DIR);
  const adminOnly = { preHandler: requireAdmin };

  app.post('/api/reports', { preHandler: requireAuth }, async (request, reply) => {
    const user = request.user!;
    if (!request.isMultipart()) return reply.code(400).send({ error: 'BAD_REQUEST' });

    const fields: Record<string, string> = {};
    let screenshot: Buffer | null = null;
    try {
      for await (const part of request.parts({
        limits: { fileSize: REPORT_SCREENSHOT_MAX_BYTES, files: 1, fieldSize: 64 * 1024 },
      })) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();
          if (buffer.length === 0) continue;
          screenshot = await storedScreenshot(buffer);
          if (!screenshot) return reply.code(400).send({ error: 'UNSUPPORTED_IMAGE' });
        } else if (typeof part.value === 'string') {
          fields[part.fieldname] = part.value;
        }
      }
    } catch {
      // @fastify/multipart rzuca przy przekroczonym limicie pliku.
      return reply.code(413).send({ error: 'FILE_TOO_LARGE' });
    }

    const kind = fields.kind;
    if (!isReportKind(kind)) return reply.code(400).send({ error: 'BAD_REQUEST' });
    const text = (fields.text ?? '').trim();
    if (!text) return reply.code(400).send({ error: 'REPORT_TEXT_REQUIRED' });
    if (text.length > REPORT_TEXT_MAX) {
      return reply.code(400).send({ error: 'REPORT_TEXT_TOO_LONG' });
    }

    const today = await ctx.prisma.report.count({
      where: { userId: user.id, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
    });
    if (today >= REPORTS_PER_DAY) return reply.code(429).send({ error: 'REPORT_LIMIT' });

    const campaign = await getUserActiveCampaign(ctx.prisma, user);
    let fileName: string | null = null;
    if (screenshot) {
      fileName = `${randomBytes(12).toString('base64url')}.webp`;
      await mkdir(reportsDir, { recursive: true });
      await writeFile(join(reportsDir, fileName), screenshot);
    }

    const row = await ctx.prisma.report.create({
      data: {
        kind,
        text,
        screenshot: fileName,
        userId: user.id,
        authorName: user.login ?? user.name,
        authorRole: user.role,
        campaignName: campaign?.name ?? null,
        context: JSON.stringify(parseContext(fields.context)),
      },
    });
    request.log.info({ reportId: row.id, kind, screenshot: fileName !== null }, 'report sent');
    notifyAdmins(deps.io);
    const result: ReportCreated = { id: row.id };
    return reply.code(201).send(result);
  });

  app.get('/api/admin/reports', adminOnly, async () => {
    const rows = await ctx.prisma.report.findMany({
      orderBy: { createdAt: 'desc' },
      take: ADMIN_LIST_LIMIT,
    });
    return rows.map(reportView);
  });

  app.get('/api/admin/reports/:id/screenshot', adminOnly, async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await ctx.prisma.report.findUnique({ where: { id } });
    if (!row?.screenshot) return reply.code(404).send({ error: 'NOT_FOUND' });
    let file: Buffer;
    try {
      file = await readFile(join(reportsDir, row.screenshot));
    } catch {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    return reply
      .header('content-type', 'image/webp')
      .header('cache-control', 'private, max-age=86400')
      .send(file);
  });

  app.post('/api/admin/reports/:id/status', adminOnly, async (request, reply) => {
    const { id } = request.params as { id: string };
    const status = (request.body as { status?: unknown } | null)?.status;
    if (!isReportStatus(status)) return reply.code(400).send({ error: 'BAD_REQUEST' });
    const updated = await ctx.prisma.report.updateMany({ where: { id }, data: { status } });
    if (updated.count === 0) return reply.code(404).send({ error: 'NOT_FOUND' });
    notifyAdmins(deps.io);
    return { ok: true };
  });

  app.delete('/api/admin/reports/:id', adminOnly, async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await ctx.prisma.report.findUnique({ where: { id } });
    if (!row) return reply.code(404).send({ error: 'NOT_FOUND' });
    await ctx.prisma.report.delete({ where: { id } });
    if (row.screenshot) await rm(join(reportsDir, row.screenshot), { force: true });
    notifyAdmins(deps.io);
    return { ok: true };
  });
}
