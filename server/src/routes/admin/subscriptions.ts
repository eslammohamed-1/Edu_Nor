import type { FastifyPluginAsync } from 'fastify';
import type { PaymentOrderStatus, PaymentProvider } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../db.js';
import type { Env } from '../../env.js';
import { preRequireSuperAdmin } from '../../lib/guards.js';
import { writeAuditLog } from '../../lib/audit.js';
import { isPaymobConfigured } from '../../lib/payment-providers.js';
import {
  activateSubscriptionForUser,
  generateRedeemCode,
  getPaywallConfig,
  lockUserSubscriptions,
  payOrderAndActivate,
  paywallConfigSchema,
  revokeOrderSubscriptions,
  savePaywallConfig,
  serializePlan,
  TransferRefUsedError
} from '../../lib/subscriptions.js';

async function actorFromRequest(req: { authUser?: { id: string; role: string } }) {
  if (!req.authUser) return { id: undefined, name: 'system', role: 'system' };
  const user = await prisma.user.findUnique({ where: { id: req.authUser.id } });
  return {
    id: req.authUser.id,
    name: user?.name ?? req.authUser.id,
    role: req.authUser.role
  };
}

const planBodySchema = z.object({
  code: z.string().min(2).max(60),
  name: z.string().min(2).max(120),
  description: z.string().max(1000).optional().default(''),
  priceEgp: z.coerce.number().int().min(0).max(100_000),
  durationDays: z.coerce.number().int().min(1).max(3650).default(30),
  stage: z.enum(['primary', 'prep', 'secondary']).nullable().optional(),
  grade: z.string().min(1).nullable().optional(),
  subjectId: z.string().min(1).nullable().optional(),
  features: z.array(z.string().min(1)).optional().default([]),
  active: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().optional().default(0)
});

const generateCodesSchema = z.object({
  planId: z.string().min(1),
  count: z.coerce.number().int().min(1).max(200),
  prefix: z.string().min(2).max(10).optional().default('EDN'),
  batchLabel: z.string().min(1).max(80).optional(),
  maxUses: z.coerce.number().int().min(1).max(1000).optional().default(1),
  expiresAt: z.string().datetime().nullable().optional()
});

const grantSchema = z.object({
  userId: z.string().min(1),
  planId: z.string().min(1),
  durationDays: z.coerce.number().int().min(1).max(3650).optional()
});

export const adminSubscriptionsRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  app.addHook('preHandler', preRequireSuperAdmin);

  // ── Paywall & Provider Config ────────────────────────────
  app.get('/config', async (_req, reply) => {
    const config = await getPaywallConfig(env);
    return reply.send({
      config,
      paymobConfigured: isPaymobConfigured(env),
      paymobHmacConfigured: Boolean(env.PAYMOB_HMAC_SECRET?.trim())
    });
  });

  app.put('/config', async (req, reply) => {
    const parsed = paywallConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'إعدادات الدفع والحد المجاني غير صالحة' });
    }
    const config = await savePaywallConfig(parsed.data);
    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'subscriptions.config.update', actor, {
      type: 'setting',
      id: 'paywall_config'
    });
    return reply.send({ ok: true, config });
  });

  // ── Plans CRUD ───────────────────────────────────────────
  app.get('/plans', async (_req, reply) => {
    const rows = await prisma.subscriptionPlan.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    return reply.send({ plans: (rows ?? []).map(serializePlan) });
  });

  app.post('/plans', async (req, reply) => {
    const parsed = planBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات الباقة غير صالحة' });
    }
    const b = parsed.data;
    try {
      const created = await prisma.subscriptionPlan.create({
        data: {
          code: b.code.trim().toLowerCase(),
          name: b.name.trim(),
          description: b.description.trim(),
          priceEgp: b.priceEgp,
          durationDays: b.durationDays,
          stage: b.stage ?? null,
          grade: b.grade ?? null,
          subjectId: b.subjectId ?? null,
          featuresJson: JSON.stringify(b.features),
          active: b.active,
          sortOrder: b.sortOrder
        }
      });
      const actor = await actorFromRequest(req);
      await writeAuditLog(req, 'subscriptions.plan.create', actor, {
        type: 'subscription_plan',
        id: created.id,
        label: created.name
      });
      return reply.status(201).send({ plan: serializePlan(created) });
    } catch {
      return reply.status(409).send({ error: 'كود الباقة مستخدم بالفعل' });
    }
  });

  app.put('/plans/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const existing = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) return reply.status(404).send({ error: 'الباقة غير موجودة' });

    const parsed = planBodySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات التعديل غير صالحة' });
    }
    const b = parsed.data;
    const updated = await prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(b.code !== undefined ? { code: b.code.trim().toLowerCase() } : {}),
        ...(b.name !== undefined ? { name: b.name.trim() } : {}),
        ...(b.description !== undefined ? { description: b.description.trim() } : {}),
        ...(b.priceEgp !== undefined ? { priceEgp: b.priceEgp } : {}),
        ...(b.durationDays !== undefined ? { durationDays: b.durationDays } : {}),
        ...(b.stage !== undefined ? { stage: b.stage } : {}),
        ...(b.grade !== undefined ? { grade: b.grade } : {}),
        ...(b.subjectId !== undefined ? { subjectId: b.subjectId } : {}),
        ...(b.features !== undefined ? { featuresJson: JSON.stringify(b.features) } : {}),
        ...(b.active !== undefined ? { active: b.active } : {}),
        ...(b.sortOrder !== undefined ? { sortOrder: b.sortOrder } : {})
      }
    });
    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'subscriptions.plan.update', actor, {
      type: 'subscription_plan',
      id: updated.id,
      label: updated.name
    });
    return reply.send({ plan: serializePlan(updated) });
  });

  app.delete('/plans/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    try {
      await prisma.subscriptionPlan.delete({ where: { id } });
    } catch {
      return reply
        .status(400)
        .send({ error: 'لا يمكن حذف باقة مرتبطة باشتراكات أو طلبات دفع — قم بتعطيلها بدلاً من الحذف' });
    }
    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'subscriptions.plan.delete', actor, {
      type: 'subscription_plan',
      id
    });
    return reply.status(204).send();
  });

  // ── Redeem Codes ─────────────────────────────────────────
  app.get('/codes', async (req, reply) => {
    const parsed = z
      .object({
        planId: z.string().min(1).optional(),
        batchLabel: z.string().min(1).optional(),
        active: z.enum(['true', 'false']).optional(),
        limit: z.coerce.number().int().min(1).max(500).default(200)
      })
      .safeParse(req.query ?? {});
    const f = parsed.success ? parsed.data : { limit: 200 };

    const rows = await prisma.redeemCode.findMany({
      where: {
        ...(f.planId ? { planId: f.planId } : {}),
        ...(f.batchLabel ? { batchLabel: f.batchLabel } : {}),
        ...(f.active ? { active: f.active === 'true' } : {})
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
      take: f.limit
    });

    return reply.send({
      codes: (rows ?? []).map((r) => ({
        id: r.id,
        code: r.code,
        planId: r.planId,
        planName: r.plan.name,
        batchLabel: r.batchLabel,
        maxUses: r.maxUses,
        usedCount: r.usedCount,
        active: r.active,
        expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
        createdAt: r.createdAt.toISOString()
      }))
    });
  });

  app.post('/codes/generate', async (req, reply) => {
    const parsed = generateCodesSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات توليد الأكواد غير صالحة' });
    }
    const b = parsed.data;
    const plan = await prisma.subscriptionPlan.findUnique({ where: { id: b.planId } });
    if (!plan) return reply.status(404).send({ error: 'الباقة غير موجودة' });

    const codeSet = new Set<string>();
    while (codeSet.size < b.count) {
      codeSet.add(generateRedeemCode(b.prefix));
    }
    const generated = [...codeSet];
    const expiresAt = b.expiresAt ? new Date(b.expiresAt) : null;

    await prisma.redeemCode.createMany({
      data: generated.map((code) => ({
        code,
        planId: plan.id,
        batchLabel: b.batchLabel ?? null,
        maxUses: b.maxUses,
        usedCount: 0,
        active: true,
        expiresAt,
        createdById: req.authUser?.id ?? null
      }))
    });

    const actor = await actorFromRequest(req);
    await writeAuditLog(
      req,
      'subscriptions.codes.generate',
      actor,
      { type: 'subscription_plan', id: plan.id, label: plan.name },
      { count: generated.length, batchLabel: b.batchLabel ?? null }
    );

    return reply.status(201).send({
      ok: true,
      count: generated.length,
      codes: generated
    });
  });

  app.patch('/codes/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'بيانات غير صالحة' });

    try {
      const updated = await prisma.redeemCode.update({
        where: { id },
        data: { active: parsed.data.active }
      });
      return reply.send({ ok: true, id: updated.id, active: updated.active });
    } catch {
      return reply.status(404).send({ error: 'الكود غير موجود' });
    }
  });

  // ── Payment Orders Moderation ────────────────────────────
  app.get('/orders', async (req, reply) => {
    const parsed = z
      .object({
        status: z.enum(['pending', 'paid', 'failed', 'rejected', 'refunded']).optional(),
        provider: z.enum(['redeem_code', 'paymob', 'vodafone_cash', 'manual']).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(100)
      })
      .safeParse(req.query ?? {});
    const f = parsed.success ? parsed.data : { limit: 100 };

    const rows = await prisma.paymentOrder.findMany({
      where: {
        ...(f.status ? { status: f.status as PaymentOrderStatus } : {}),
        ...(f.provider ? { provider: f.provider as PaymentProvider } : {})
      },
      include: {
        plan: true,
        user: { select: { id: true, name: true, email: true, phone: true, grade: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: f.limit
    });

    return reply.send({
      orders: (rows ?? []).map((o) => ({
        id: o.id,
        userId: o.userId,
        userName: o.user.name,
        userEmail: o.user.email,
        userPhone: o.user.phone,
        userGrade: o.user.grade,
        planId: o.planId,
        planName: o.plan.name,
        provider: o.provider,
        status: o.status,
        amountEgp: o.amountEgp,
        currency: o.currency,
        senderPhone: o.senderPhone,
        transferRef: o.transferRef,
        providerOrderId: o.providerOrderId,
        providerTxId: o.providerTxId,
        notes: o.notes,
        createdAt: o.createdAt.toISOString(),
        reviewedAt: o.reviewedAt ? o.reviewedAt.toISOString() : null
      }))
    });
  });

  app.post('/orders/:id/approve', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const order = await prisma.paymentOrder.findUnique({
      where: { id },
      include: { plan: true }
    });
    if (!order) return reply.status(404).send({ error: 'طلب الدفع غير موجود' });

    let subscription;
    try {
      subscription = await payOrderAndActivate({
        order,
        claimable: { status: { in: ['pending', 'failed', 'rejected'] } },
        data: { reviewedById: req.authUser?.id ?? null }
      });
    } catch (err) {
      if (err instanceof TransferRefUsedError) {
        return reply
          .status(409)
          .send({ error: 'رقم العملية ده متفعّل بيه طلب تاني. راجع التحويل قبل الاعتماد.' });
      }
      throw err;
    }
    if (!subscription) {
      return reply.status(409).send({ error: 'هذا الطلب مُعتمد ومُفعّل بالفعل' });
    }

    try {
      await prisma.notification.create({
        data: {
          userId: order.userId,
          title: 'تم اعتماد الدفع وتفعيل اشتراكك',
          body: `تمت مراجعة طلبك وتفعيل باقة «${order.plan.name}» بنجاح.`,
          kind: 'success',
          href: '/practice'
        }
      });
    } catch {
      /* ignore notification error */
    }

    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'subscriptions.order.approve', actor, {
      type: 'payment_order',
      id: order.id,
      label: order.plan.name
    });

    return reply.send({
      ok: true,
      subscriptionId: subscription.id,
      expiresAt: subscription.expiresAt.toISOString()
    });
  });

  app.post('/orders/:id/reject', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const parsed = z.object({ notes: z.string().max(500).optional() }).safeParse(req.body ?? {});
    const order = await prisma.paymentOrder.findUnique({
      where: { id },
      include: { plan: true }
    });
    if (!order) return reply.status(404).send({ error: 'طلب الدفع غير موجود' });

    const notes = (parsed.success && parsed.data.notes) || null;

    // رفض طلب اتفعّل قبل كده يلغي اشتراكه في نفس الخطوة
    const outcome = await prisma.$transaction(async (tx) => {
      await lockUserSubscriptions(tx, order.userId);
      const current = await tx.paymentOrder.findUnique({ where: { id }, select: { status: true } });
      if (!current || current.status === 'rejected' || current.status === 'refunded') return null;
      await tx.paymentOrder.update({
        where: { id },
        data: {
          status: 'rejected',
          notes,
          reviewedById: req.authUser?.id ?? null,
          reviewedAt: new Date()
        }
      });
      const revoked = current.status === 'paid' ? await revokeOrderSubscriptions(tx, id) : 0;
      return { wasPaid: current.status === 'paid', revoked };
    });
    if (!outcome) return reply.status(409).send({ error: 'هذا الطلب مرفوض بالفعل' });

    try {
      await prisma.notification.create({
        data: {
          userId: order.userId,
          title: outcome.wasPaid ? 'تم إلغاء اشتراكك' : 'تعذّر اعتماد طلب الاشتراك',
          body:
            notes ||
            (outcome.wasPaid
              ? `أُلغي تفعيل باقة «${order.plan.name}» بعد مراجعة الدفع. تواصل مع الدعم لو عندك استفسار.`
              : `يرجى مراجعة بيانات التحويل لباقة «${order.plan.name}» أو التواصل مع الدعم.`),
          kind: 'warning',
          href: '/pricing'
        }
      });
    } catch {
      /* ignore */
    }

    const actor = await actorFromRequest(req);
    await writeAuditLog(
      req,
      outcome.wasPaid ? 'subscriptions.order.revoke' : 'subscriptions.order.reject',
      actor,
      { type: 'payment_order', id: order.id },
      { revokedSubscriptions: outcome.revoked }
    );

    return reply.send({ ok: true, subscriptionRevoked: outcome.revoked > 0 });
  });

  app.post('/grant', async (req, reply) => {
    const parsed = grantSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'بيانات المنح غير صالحة' });

    const [targetUser, plan] = await Promise.all([
      prisma.user.findUnique({ where: { id: parsed.data.userId }, select: { id: true, name: true } }),
      prisma.subscriptionPlan.findUnique({ where: { id: parsed.data.planId } })
    ]);
    if (!targetUser) return reply.status(404).send({ error: 'المستخدم غير موجود' });
    if (!plan) return reply.status(404).send({ error: 'الباقة غير موجودة' });

    const sub = await prisma.$transaction(async (tx) => {
      await lockUserSubscriptions(tx, targetUser.id);
      return activateSubscriptionForUser(tx, {
        userId: targetUser.id,
        plan,
        provider: 'manual',
        durationDaysOverride: parsed.data.durationDays
      });
    });

    const actor = await actorFromRequest(req);
    await writeAuditLog(
      req,
      'subscriptions.manual_grant',
      actor,
      { type: 'user', id: targetUser.id, label: targetUser.name },
      { planId: plan.id, durationDays: parsed.data.durationDays ?? plan.durationDays }
    );

    return reply.status(201).send({
      ok: true,
      subscription: {
        id: sub.id,
        expiresAt: sub.expiresAt.toISOString()
      }
    });
  });
};
