import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { toPublicUser } from '../../lib/user-mapper.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { evaluatePasswordPolicy } from '../../lib/passwordPolicy.js';
import { revokeUserSessions, startSession } from '../../lib/session.js';
import type { Env } from '../../env.js';

function requireUser(req: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) {
  if (!req.authUser) {
    void reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });
    return null;
  }
  return req.authUser;
}

const profilePatchSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().min(10).max(20).optional(),
  grade: z.string().min(1).max(100).optional()
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10),
  confirmNewPassword: z.string().min(10)
});

export const meProfileRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  /** تحديث الملف الشخصي (اسم، تليفون، صف) */
  app.patch(
    '/me/profile',
    {
      schema: {
        description: 'تحديث بيانات الملف الشخصي',
        body: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100 },
            phone: { type: 'string', minLength: 10, maxLength: 20 },
            grade: { type: 'string', minLength: 1, maxLength: 100 }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              user: { type: 'object', additionalProperties: true }
            }
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = requireUser(req, reply);
      if (!user) return;

      const parsed = profilePatchSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'بيانات غير صالحة' });
      }

      const data: Record<string, string> = {};
      if (parsed.data.name) data.name = parsed.data.name.trim();
      if (parsed.data.phone) data.phone = parsed.data.phone.trim();
      if (parsed.data.grade) data.grade = parsed.data.grade.trim();

      if (Object.keys(data).length === 0) {
        return reply.status(400).send({ error: 'لا يوجد بيانات للتحديث' });
      }

      const updated = await prisma.user.update({
        where: { id: user.id },
        data
      });

      return reply.send({ user: toPublicUser(updated) });
    }
  );

  /** تغيير كلمة المرور */
  app.post(
    '/me/change-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes'
        }
      },
      schema: {
        description: 'تغيير كلمة المرور (يتطلب كلمة المرور الحالية)',
        body: {
          type: 'object',
          required: ['currentPassword', 'newPassword', 'confirmNewPassword'],
          properties: {
            currentPassword: { type: 'string', minLength: 1 },
            newPassword: { type: 'string', minLength: 10 },
            confirmNewPassword: { type: 'string', minLength: 10 }
          }
        },
        response: {
          200: { type: 'object', properties: { ok: { type: 'boolean' } } },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = requireUser(req, reply);
      if (!user) return;

      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'بيانات غير صالحة' });
      }

      if (parsed.data.newPassword !== parsed.data.confirmNewPassword) {
        return reply.status(400).send({ error: 'كلمة المرور الجديدة غير متطابقة' });
      }

      const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
      if (!dbUser) {
        return reply.status(401).send({ error: 'غير مصرح' });
      }

      const currentOk = await verifyPassword(parsed.data.currentPassword, dbUser.passwordHash);
      if (!currentOk) {
        return reply.status(400).send({ error: 'كلمة المرور الحالية غير صحيحة' });
      }

      const pol = await evaluatePasswordPolicy(parsed.data.newPassword, {
        email: dbUser.email,
        name: dbUser.name
      });
      if (!pol.ok) {
        return reply
          .status(400)
          .send({ error: pol.errors[0] ?? 'كلمة مرور ضعيفة', details: pol.errors });
      }

      const newHash = await hashPassword(parsed.data.newPassword);
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });
        await revokeUserSessions(tx, user.id);
      });
      // كل الأجهزة التانية تخرج، والجهاز الحالي يكمل بجلسة جديدة
      await startSession(env, req, reply, dbUser);

      return reply.send({ ok: true });
    }
  );
};
