import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db.js';
import type { Env } from '../env.js';
import { writeAuditLog } from '../lib/audit.js';
import {
  createPaymobCheckout,
  isPaymobConfigured,
  verifyPaymobWebhookHmac
} from '../lib/payment-providers.js';
import {
  activateSubscriptionForUser,
  getPaywallConfig,
  getUserEntitlement,
  normalizeRedeemCode,
  serializePlan
} from '../lib/subscriptions.js';

const redeemSchema = z.object({
  code: z.string().min(4).max(64)
});

const checkoutSchema = z.object({
  planId: z.string().min(1),
  provider: z.enum(['paymob', 'vodafone_cash']),
  senderPhone: z.string().min(8).max(20).optional(),
  transferRef: z.string().min(3).max(80).optional()
});

export const subscriptionsRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  app.get('/plans', async (_req, reply) => {
    const [plans, cfg] = await Promise.all([
      prisma.subscriptionPlan.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: 'asc' }, { priceEgp: 'asc' }]
      }),
      getPaywallConfig(env)
    ]);

    return reply.send({
      plans: (plans ?? []).map(serializePlan),
      config: {
        paywallEnabled: cfg.enabled,
        freeDailyQuestionLimit: cfg.freeDailyQuestionLimit,
        allowFreePreviewAlways: cfg.allowFreePreviewAlways,
        paymobConfigured: isPaymobConfigured(env),
        vodafoneCashWallet: cfg.vodafoneCashWallet,
        vodafoneCashInstructions: cfg.vodafoneCashInstructions
      }
    });
  });

  app.get('/me/subscription', async (req, reply) => {
    const authUser = req.authUser;
    if (!authUser) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

    const [entitlement, orders] = await Promise.all([
      getUserEntitlement(authUser.id, authUser.role, env),
      prisma.paymentOrder.findMany({
        where: { userId: authUser.id },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
        take: 20
      })
    ]);

    return reply.send({
      paywallEnabled: entitlement.paywallEnabled,
      isSubscribed: entitlement.isSubscribed,
      unlimited: entitlement.unlimited,
      dailyLimit: entitlement.dailyLimit,
      dailyUsed: entitlement.dailyUsed,
      dailyRemaining: entitlement.dailyRemaining,
      activeSubscriptions: entitlement.activeSubscriptions,
      orders: (orders ?? []).map((o) => ({
        id: o.id,
        planId: o.planId,
        planName: o.plan.name,
        provider: o.provider,
        status: o.status,
        amountEgp: o.amountEgp,
        currency: o.currency,
        senderPhone: o.senderPhone,
        transferRef: o.transferRef,
        notes: o.notes,
        createdAt: o.createdAt.toISOString(),
        reviewedAt: o.reviewedAt ? o.reviewedAt.toISOString() : null
      }))
    });
  });

  app.post('/me/redeem-code', async (req, reply) => {
    const authUser = req.authUser;
    if (!authUser) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

    const parsed = redeemSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'أدخل كود تفعيل صالح' });
    }

    const codeNorm = normalizeRedeemCode(parsed.data.code);
    const codeRow = await prisma.redeemCode.findUnique({
      where: { code: codeNorm },
      include: { plan: true }
    });

    if (!codeRow) {
      return reply.status(404).send({ error: 'كود التفعيل غير صحيح' });
    }
    if (!codeRow.active) {
      return reply.status(400).send({ error: 'هذا الكود موقوف حالياً' });
    }
    if (codeRow.expiresAt && codeRow.expiresAt.getTime() < Date.now()) {
      return reply.status(400).send({ error: 'انتهت صلاحية هذا الكود' });
    }
    if (codeRow.usedCount >= codeRow.maxUses) {
      return reply.status(400).send({ error: 'تم استخدام هذا الكود الحد الأقصى من المرات' });
    }
    if (!codeRow.plan.active) {
      return reply.status(400).send({ error: 'الباقة المرتبطة بهذا الكود غير متاحة حالياً' });
    }

    // Atomic conditional increment to prevent double redemption races
    const inc = await prisma.redeemCode.updateMany({
      where: {
        id: codeRow.id,
        active: true,
        usedCount: { lt: codeRow.maxUses }
      },
      data: {
        usedCount: { increment: 1 }
      }
    });
    if (inc.count !== 1) {
      return reply.status(409).send({ error: 'تعذّر استخدام الكود — ربما تم استهلاكه للتو' });
    }

    const subscription = await activateSubscriptionForUser({
      userId: authUser.id,
      plan: codeRow.plan,
      provider: 'redeem_code',
      redeemCodeId: codeRow.id,
      metaJson: { code: codeRow.code }
    });

    const userRow = await prisma.user.findUnique({ where: { id: authUser.id } });
    await writeAuditLog(
      req,
      'subscription.redeem_code',
      { id: authUser.id, name: userRow?.name ?? authUser.id, role: authUser.role },
      { type: 'redeem_code', id: codeRow.id, label: codeRow.code },
      { planId: codeRow.planId }
    );

    return reply.status(201).send({
      ok: true,
      subscription: {
        id: subscription.id,
        planId: subscription.planId,
        planName: subscription.plan.name,
        startsAt: subscription.startsAt.toISOString(),
        expiresAt: subscription.expiresAt.toISOString()
      },
      plan: serializePlan(codeRow.plan)
    });
  });

  app.post('/me/checkout', async (req, reply) => {
    const authUser = req.authUser;
    if (!authUser) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات طلب الدفع غير صالحة' });
    }

    const plan = await prisma.subscriptionPlan.findUnique({ where: { id: parsed.data.planId } });
    if (!plan || !plan.active) {
      return reply.status(404).send({ error: 'الباقة غير موجودة أو غير متاحة' });
    }

    const userRow = await prisma.user.findUnique({
      where: { id: authUser.id },
      select: { id: true, name: true, email: true, phone: true, banned: true }
    });
    if (!userRow || userRow.banned) {
      return reply.status(403).send({ error: 'الحساب غير مصرّح له' });
    }

    if (parsed.data.provider === 'vodafone_cash') {
      if (!parsed.data.senderPhone?.trim() || !parsed.data.transferRef?.trim()) {
        return reply.status(400).send({
          error: 'أدخل رقم الهاتف المُحوَّل منه ورقم مرجع عملية التحويل'
        });
      }
      const cfg = await getPaywallConfig(env);
      const order = await prisma.paymentOrder.create({
        data: {
          userId: userRow.id,
          planId: plan.id,
          provider: 'vodafone_cash',
          status: 'pending',
          amountEgp: plan.priceEgp,
          currency: 'EGP',
          senderPhone: parsed.data.senderPhone.trim(),
          transferRef: parsed.data.transferRef.trim()
        }
      });

      return reply.status(201).send({
        order: {
          id: order.id,
          planId: order.planId,
          provider: order.provider,
          status: order.status,
          amountEgp: order.amountEgp,
          senderPhone: order.senderPhone,
          transferRef: order.transferRef,
          createdAt: order.createdAt.toISOString()
        },
        wallet: cfg.vodafoneCashWallet,
        instructions: cfg.vodafoneCashInstructions
      });
    }

    // Paymob electronic checkout
    const order = await prisma.paymentOrder.create({
      data: {
        userId: userRow.id,
        planId: plan.id,
        provider: 'paymob',
        status: 'pending',
        amountEgp: plan.priceEgp,
        currency: 'EGP'
      }
    });

    try {
      const checkout = await createPaymobCheckout(env, {
        orderId: order.id,
        amountEgp: plan.priceEgp,
        planName: plan.name,
        user: { name: userRow.name, email: userRow.email, phone: userRow.phone }
      });

      if (checkout.configured) {
        await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { providerOrderId: checkout.providerOrderId }
        });
      }

      return reply.status(201).send({
        order: {
          id: order.id,
          planId: order.planId,
          provider: order.provider,
          status: order.status,
          amountEgp: order.amountEgp,
          createdAt: order.createdAt.toISOString()
        },
        configured: checkout.configured,
        ...(checkout.configured
          ? { paymentUrl: checkout.paymentUrl }
          : { message: checkout.message })
      });
    } catch (err) {
      await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'failed', notes: err instanceof Error ? err.message : 'paymob error' }
      });
      return reply.status(502).send({
        error: err instanceof Error ? err.message : 'تعذّر الاتصال ببوابة Paymob'
      });
    }
  });

  // Server-to-server Paymob webhook (exempt from CSRF, verified via HMAC-SHA512)
  app.post('/webhooks/paymob', async (req, reply) => {
    const hmacSecret = env.PAYMOB_HMAC_SECRET?.trim();
    if (!hmacSecret) {
      return reply.status(503).send({ error: 'PAYMOB_HMAC_SECRET غير مفعّل في الخادم' });
    }

    const query = (req.query ?? {}) as Record<string, unknown>;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const obj = (body.obj && typeof body.obj === 'object' ? body.obj : body) as Record<
      string,
      unknown
    >;
    const receivedHmac = String(query.hmac ?? req.headers['x-paymob-hmac'] ?? '');

    if (!verifyPaymobWebhookHmac(hmacSecret, obj, receivedHmac)) {
      return reply.status(401).send({ error: 'توقيع HMAC غير صالح' });
    }

    const success = obj.success === true;
    const pending = obj.pending === true;
    const txId = obj.id !== undefined ? String(obj.id) : null;
    const orderObj = (obj.order && typeof obj.order === 'object' ? obj.order : {}) as Record<
      string,
      unknown
    >;
    const providerOrderId = orderObj.id !== undefined ? String(orderObj.id) : null;
    const merchantOrderId =
      typeof orderObj.merchant_order_id === 'string' ? orderObj.merchant_order_id : null;

    if (!success || pending) {
      return reply.send({ ok: true, ignored: true });
    }

    let order = providerOrderId
      ? await prisma.paymentOrder.findUnique({
          where: { providerOrderId },
          include: { plan: true }
        })
      : null;

    if (!order && merchantOrderId) {
      order = await prisma.paymentOrder.findUnique({
        where: { id: merchantOrderId },
        include: { plan: true }
      });
    }

    if (!order) {
      return reply.status(404).send({ error: 'الطلب غير موجود' });
    }

    if (order.status === 'paid') {
      return reply.send({ ok: true, alreadyPaid: true });
    }

    await prisma.paymentOrder.update({
      where: { id: order.id },
      data: {
        status: 'paid',
        providerTxId: txId,
        reviewedAt: new Date()
      }
    });

    await activateSubscriptionForUser({
      userId: order.userId,
      plan: order.plan,
      provider: 'paymob',
      paymentOrderId: order.id,
      metaJson: { providerTxId: txId }
    });

    try {
      await prisma.notification.create({
        data: {
          userId: order.userId,
          title: 'تم تفعيل اشتراكك بنجاح',
          body: `تم تأكيد الدفع وتفعيل باقة «${order.plan.name}». يمكنك الآن حل جميع الأسئلة بدون حدود.`,
          kind: 'success',
          href: '/practice'
        }
      });
    } catch {
      /* ignore notification failure */
    }

    return reply.send({ ok: true });
  });
};
