import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db.js';
import type { Env } from '../../env.js';
import { preRequireSuperAdmin } from '../../lib/guards.js';
import { hashRefreshToken, signAccessToken } from '../../lib/tokens.js';
import { readRefreshCookie } from '../../lib/refreshCookie.js';
import { toPublicUser } from '../../lib/user-mapper.js';
import { writeAuditLog } from '../../lib/audit.js';
import { applyContentSnapshotToDatabase } from '../../lib/catalog-content.js';
import { parseAdminQuizzesPayload } from '../../lib/admin-quizzes.js';
import { saveAdminQuizzes } from '../../lib/sync-quizzes-relational.js';
import {
  activeGradesConfigSchema,
  getActiveGradesConfig,
  saveActiveGradesConfig
} from '../../lib/active-grades.js';
import { errorSchema, okTrueSchema, publicUserSchema } from '../../lib/openapi-schemas.js';

const snapshotKeys = new Set(['content', 'quizzes', 'settings']);

/** لقطة المحتوى تحمل الكتالوج كاملًا (~4MB) — الحد الافتراضي 1MB كان يرفض كل حفظ بـ 413. نفس حد nginx. */
const SNAPSHOT_BODY_LIMIT = 25 * 1024 * 1024;

function parseJsonMaybe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function actorFromRequest(req: { authUser?: { id: string; role: string } }) {
  if (!req.authUser) return { id: undefined, name: 'system', role: 'system' };
  const user = await prisma.user.findUnique({ where: { id: req.authUser.id } });
  return {
    id: req.authUser.id,
    name: user?.name ?? req.authUser.id,
    role: req.authUser.role
  };
}

export const adminSystemRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  app.addHook('preHandler', preRequireSuperAdmin);

  app.get(
    '/snapshots/:key',
    {
      schema: {
        params: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
        response: {
          200: {
            type: 'object',
            properties: {
              key: { type: 'string' },
              data: {},
              updatedAt: { type: 'string', nullable: true }
            },
            required: ['key']
          },
          404: errorSchema
        }
      }
    },
    async (req, reply) => {
      const key = (req.params as { key: string }).key;
      if (!snapshotKeys.has(key)) return reply.status(404).send({ error: 'snapshot غير معروف' });
      const row = await prisma.adminSnapshot.findUnique({ where: { key } });
      return reply.send({
        key,
        data: parseJsonMaybe(row?.dataJson, null),
        updatedAt: row?.updatedAt.toISOString() ?? null
      });
    }
  );

  app.put(
    '/snapshots/:key',
    {
      bodyLimit: SNAPSHOT_BODY_LIMIT,
      // قبل قراءة الجسم: لا نستقبل 25MB من غير سوبر أدمن (حارس preHandler يعمل بعد القراءة)
      onRequest: preRequireSuperAdmin,
      schema: {
        params: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
        body: { type: 'object', required: ['data'], properties: { data: {} }, additionalProperties: false },
        response: {
          200: {
            type: 'object',
            properties: { ok: { type: 'boolean' }, updatedAt: { type: 'string' } },
            required: ['ok', 'updatedAt']
          },
          400: errorSchema,
          404: errorSchema
        }
      }
    },
    async (req, reply) => {
      const key = (req.params as { key: string }).key;
      if (!snapshotKeys.has(key)) return reply.status(404).send({ error: 'snapshot غير معروف' });
      const parsed = z.object({ data: z.unknown() }).safeParse(req.body);
      if (!parsed.success) return reply.status(400).send({ error: 'بيانات غير صالحة' });

      if (key === 'content') {
        try {
          await applyContentSnapshotToDatabase(parsed.data.data);
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'خطأ في مزامنة الكتالوج';
          await reply.status(400).send({ error: msg });
          return;
        }
      }

      let updatedAt: Date;
      if (key === 'quizzes') {
        let quizzes: Record<string, unknown>[];
        try {
          quizzes = parseAdminQuizzesPayload(parsed.data.data);
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'خطأ في التحقق من الاختبارات';
          await reply.status(400).send({ error: msg });
          return;
        }
        ({ updatedAt } = await saveAdminQuizzes(quizzes));
      } else {
        const dataJson = JSON.stringify(parsed.data.data);
        ({ updatedAt } = await prisma.adminSnapshot.upsert({
          where: { key },
          create: { key, dataJson },
          update: { dataJson }
        }));
      }
      const actor = await actorFromRequest(req);
      await writeAuditLog(req, `snapshot.${key}.update`, actor, { type: 'snapshot', id: key });
      return reply.send({ ok: true, updatedAt: updatedAt.toISOString() });
    }
  );

  app.get(
    '/audit',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              logs: {
                type: 'array',
                items: { type: 'object', additionalProperties: true }
              }
            },
            required: ['logs']
          }
        }
      }
    },
    async (_req, reply) => {
      const rows = await prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 1000
      });
      return reply.send({
        logs: rows.map((row) => ({
          id: row.id,
          actor: {
            id: row.actorId ?? 'system',
            name: row.actorName,
            role: row.actorRole
          },
          action: row.action,
          target: parseJsonMaybe(row.targetJson, undefined),
          meta: parseJsonMaybe(row.metaJson, undefined),
          severity: row.severity,
          category: row.category,
          ip: row.ip ?? undefined,
          userAgent: row.userAgent ?? undefined,
          createdAt: row.createdAt.toISOString()
        }))
      });
    }
  );

  app.post(
    '/audit',
    {
      schema: {
        response: {
          201: okTrueSchema,
          400: errorSchema
        }
      }
    },
    async (req, reply) => {
      const parsed = z
        .object({
          action: z.string().min(1),
          target: z
            .object({
              type: z.string(),
              id: z.string(),
              label: z.string().optional()
            })
            .optional(),
          meta: z.record(z.unknown()).optional()
        })
        .safeParse(req.body);
      if (!parsed.success) return reply.status(400).send({ error: 'بيانات غير صالحة' });
      const actor = await actorFromRequest(req);
      await writeAuditLog(req, parsed.data.action, actor, parsed.data.target, parsed.data.meta);
      return reply.status(201).send({ ok: true });
    }
  );

  app.get(
    '/sessions',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              sessions: {
                type: 'array',
                items: { type: 'object', additionalProperties: true }
              }
            },
            required: ['sessions']
          }
        }
      }
    },
    async (req, reply) => {
      const currentRefresh = readRefreshCookie(req);
      const currentHash = currentRefresh ? hashRefreshToken(currentRefresh) : null;
      const rows = await prisma.refreshToken.findMany({
        include: { user: true },
        orderBy: { createdAt: 'desc' },
        take: 200
      });
      return reply.send({
        sessions: rows.map((row) => ({
          id: row.id,
          userId: row.userId,
          userName: row.user.name,
          deviceLabel: row.userAgent?.split(') ')[0]?.replace('(', '') || 'متصفح غير معروف',
          ip: row.ip ?? '—',
          lastSeen: row.createdAt.toISOString(),
          expiresAt: row.expiresAt.toISOString(),
          current: currentHash === row.tokenHash
        }))
      });
    }
  );

  app.delete(
    '/sessions/:id',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        response: {
          204: { type: 'null' },
          400: errorSchema,
          404: errorSchema
        }
      }
    },
    async (req, reply) => {
      const id = (req.params as { id: string }).id;
      const currentRefresh = readRefreshCookie(req);
      const currentHash = currentRefresh ? hashRefreshToken(currentRefresh) : null;
      const row = await prisma.refreshToken.findUnique({ where: { id } });
      if (!row) return reply.status(404).send({ error: 'جلسة غير موجودة' });
      if (currentHash === row.tokenHash) {
        return reply.status(400).send({ error: 'لا يمكن إنهاء الجلسة الحالية من هنا' });
      }
      await prisma.refreshToken.delete({ where: { id } });
      const actor = await actorFromRequest(req);
      await writeAuditLog(req, 'security.session.revoked', actor, { type: 'session', id });
      return reply.status(204).send();
    }
  );

  app.post(
    '/impersonate',
    {
      schema: {
        body: {
          type: 'object',
          required: ['userId'],
          properties: { userId: { type: 'string', minLength: 1 } }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              user: publicUserSchema,
              accessToken: { type: 'string' },
              impersonatedBy: {}
            },
            required: ['user', 'accessToken', 'impersonatedBy']
          },
          400: errorSchema,
          404: errorSchema
        }
      }
    },
    async (req, reply) => {
      const parsed = z.object({ userId: z.string().min(1) }).safeParse(req.body);
      if (!parsed.success) return reply.status(400).send({ error: 'userId مطلوب' });
      const target = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
      if (!target || target.banned) return reply.status(404).send({ error: 'المستخدم غير متاح' });
      const accessToken = signAccessToken(
        { sub: target.id, role: target.role },
        env.JWT_SECRET,
        Math.min(env.JWT_ACCESS_EXPIRES_SEC, 600)
      );
      const actor = await actorFromRequest(req);
      await writeAuditLog(
        req,
        'impersonate.start',
        actor,
        { type: 'user', id: target.id, label: target.name },
        { expiresInSec: Math.min(env.JWT_ACCESS_EXPIRES_SEC, 600) }
      );
      return reply.send({
        user: toPublicUser(target),
        accessToken,
        impersonatedBy: actor.id
      });
    }
  );

  app.get(
    '/active-grades',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              config: { type: 'object', additionalProperties: true },
              availableGrades: {
                type: 'array',
                items: { type: 'object', additionalProperties: true }
              }
            },
            required: ['config', 'availableGrades']
          }
        }
      }
    },
    async (_req, reply) => {
      const config = await getActiveGradesConfig();
      const courseGroups = await prisma.course.groupBy({
        by: ['stage', 'grade'],
        where: { published: true },
        _count: { _all: true }
      });

      const qCountMap = new Map<string, number>();
      try {
        const qGroups = await prisma.questionBankItem.groupBy({
          by: ['stage', 'grade'],
          where: { status: 'published' },
          _count: { _all: true }
        });
        for (const qg of qGroups ?? []) {
          qCountMap.set(`${qg.stage}::${qg.grade}`, qg._count._all);
        }
      } catch {
        /* ignore when unmocked or empty */
      }

      const availableGrades = (courseGroups ?? [])
        .map((cg) => ({
          stage: cg.stage,
          grade: cg.grade,
          coursesCount: cg._count._all,
          questionsCount: qCountMap.get(`${cg.stage}::${cg.grade}`) ?? 0
        }))
        .sort((a, b) => a.stage.localeCompare(b.stage) || a.grade.localeCompare(b.grade));

      return reply.send({ config, availableGrades });
    }
  );

  app.put(
    '/active-grades',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            activeGrades: { type: 'array', items: { type: 'object', additionalProperties: true } },
            questionBankOnlyMode: { type: 'boolean' }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              config: { type: 'object', additionalProperties: true }
            },
            required: ['ok', 'config']
          },
          400: errorSchema
        }
      }
    },
    async (req, reply) => {
      const parsed = activeGradesConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'إعدادات الصفوف غير صالحة' });
      }
      const config = await saveActiveGradesConfig(parsed.data);
      const actor = await actorFromRequest(req);
      await writeAuditLog(req, 'settings.active_grades.update', actor, {
        type: 'setting',
        id: 'active_grades_config'
      });
      return reply.send({ ok: true, config });
    }
  );
};
