import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import type { FastifyInstance } from 'fastify';
import type { QuestionBankItem, SubscriptionPlan } from '@prisma/client';
import { signAccessToken } from '../lib/tokens.js';
import { verifyPaymobWebhookHmac } from '../lib/payment-providers.js';
import { prismaMock, resetPrismaMock } from './utils/prismaMock.js';
import { buildTestApp } from './helpers/testApp.js';

vi.mock('../db.js', () => ({
  prisma: prismaMock
}));

vi.mock('../lib/gamification.js', () => ({
  awardQuizPass: vi.fn(() => Promise.resolve()),
  reconcileAllUserStreaks: vi.fn(() => Promise.resolve())
}));

vi.mock('../lib/certificates.js', () => ({
  tryIssueQuizPassCertificate: vi.fn(() => Promise.resolve(false))
}));

const CSRF = 'csrf-sub-test';
const TEST_HMAC_SECRET = 'paymob_test_hmac_secret_12345';

function mockPlan(overrides: Partial<SubscriptionPlan> = {}): SubscriptionPlan {
  return {
    id: 'plan-1',
    code: 'sec3-monthly',
    name: 'باقة الصف الثالث الثانوي — شهري',
    description: 'دخول كامل لبنك الأسئلة',
    priceEgp: 150,
    durationDays: 30,
    stage: 'secondary',
    grade: 'الصف الثالث الثانوي',
    subjectId: null,
    featuresJson: JSON.stringify(['حل غير محدود', 'بنك الأخطاء']),
    active: true,
    sortOrder: 1,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides
  };
}

function mockQuestion(overrides: Partial<QuestionBankItem> = {}): QuestionBankItem {
  return {
    id: 'qb-free-1',
    stage: 'secondary',
    grade: 'الصف الثالث الثانوي',
    secondaryTrack: null,
    term: 1,
    subjectId: 'subj-phy',
    chapterId: null,
    lessonId: null,
    type: 'mcq',
    difficulty: 'easy',
    points: 1,
    stem: 'ما وحدة قياس المقاومة؟',
    payloadJson: {
      choices: [
        { id: 'a', label: 'الأوم', isCorrect: true },
        { id: 'b', label: 'الفولت', isCorrect: false }
      ]
    },
    explanation: 'الأوم',
    learningOutcome: null,
    tagsJson: '[]',
    isFreePreview: true,
    status: 'published',
    sourceTag: null,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides
  };
}

function signPaymobObj(secret: string, obj: Record<string, unknown>): string {
  const fields = [
    'amount_cents',
    'created_at',
    'currency',
    'error_occured',
    'has_parent_transaction',
    'id',
    'integration_id',
    'is_3d_secure',
    'is_auth',
    'is_capture',
    'is_refunded',
    'is_standalone_payment',
    'is_voided',
    'order.id',
    'owner',
    'pending',
    'source_data.pan',
    'source_data.sub_type',
    'source_data.type',
    'success'
  ];
  const read = (path: string) => {
    let cur: unknown = obj;
    for (const p of path.split('.')) {
      cur = (cur as Record<string, unknown> | undefined)?.[p];
    }
    if (cur === null || cur === undefined) return '';
    if (typeof cur === 'boolean') return cur ? 'true' : 'false';
    return String(cur);
  };
  const payload = fields.map(read).join('');
  return crypto.createHmac('sha512', secret).update(payload).digest('hex');
}

describe('subscriptions, redeem codes, paywall & payment webhooks', () => {
  let app: FastifyInstance;
  let studentBearer: string;
  let adminBearer: string;
  const origHmac = process.env.PAYMOB_HMAC_SECRET;

  beforeEach(async () => {
    resetPrismaMock();
    process.env.PAYMOB_HMAC_SECRET = TEST_HMAC_SECRET;
    const built = await buildTestApp();
    app = built.app;
    studentBearer = signAccessToken(
      { sub: 'stu-1', role: 'student' },
      built.env.JWT_SECRET,
      900
    );
    adminBearer = signAccessToken(
      { sub: 'super-1', role: 'super_admin' },
      built.env.JWT_SECRET,
      900
    );
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'stu-1',
      name: 'طالب تجريبي',
      email: 'stu@test.com',
      phone: '01000000000',
      banned: false
    } as never);
    prismaMock.auditLog.create.mockResolvedValue({} as never);
    prismaMock.notification.create.mockResolvedValue({} as never);
  });

  afterEach(async () => {
    await app.close();
    if (origHmac === undefined) delete process.env.PAYMOB_HMAC_SECRET;
    else process.env.PAYMOB_HMAC_SECRET = origHmac;
  });

  it('GET /api/v1/plans returns active plans and provider config', async () => {
    prismaMock.subscriptionPlan.findMany.mockResolvedValue([mockPlan()]);
    prismaMock.setting.findUnique.mockResolvedValue(null);

    const res = await supertest(app.server).get('/api/v1/plans');
    expect(res.status).toBe(200);
    expect(res.body.plans).toHaveLength(1);
    expect(res.body.plans[0].features).toEqual(['حل غير محدود', 'بنك الأخطاء']);
    expect(res.body.config.paywallEnabled).toBe(true);
    expect(res.body.config.paymobConfigured).toBe(false);
  });

  it('POST /api/v1/me/redeem-code validates and atomically activates subscription', async () => {
    prismaMock.redeemCode.findUnique.mockResolvedValueOnce(null);
    const notFound = await supertest(app.server)
      .post('/api/v1/me/redeem-code')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ code: 'BAD-CODE-1234' });
    expect(notFound.status).toBe(404);

    // Exhausted code
    prismaMock.redeemCode.findUnique.mockResolvedValueOnce({
      id: 'rc-exp',
      code: 'EDN-AAAA-BBBB',
      planId: 'plan-1',
      maxUses: 1,
      usedCount: 1,
      active: true,
      expiresAt: null,
      plan: mockPlan()
    } as never);
    const exhausted = await supertest(app.server)
      .post('/api/v1/me/redeem-code')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ code: 'EDN-AAAA-BBBB' });
    expect(exhausted.status).toBe(400);

    // Valid code
    prismaMock.redeemCode.findUnique.mockResolvedValueOnce({
      id: 'rc-1',
      code: 'EDN-1234-5678',
      planId: 'plan-1',
      maxUses: 1,
      usedCount: 0,
      active: true,
      expiresAt: null,
      plan: mockPlan()
    } as never);
    prismaMock.redeemCode.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.userSubscription.findFirst.mockResolvedValue(null);
    prismaMock.userSubscription.create.mockResolvedValue({
      id: 'sub-1',
      userId: 'stu-1',
      planId: 'plan-1',
      status: 'active',
      provider: 'redeem_code',
      startsAt: new Date('2026-12-21T00:00:00.000Z'),
      expiresAt: new Date('2027-01-20T00:00:00.000Z'),
      plan: mockPlan()
    } as never);

    const okRes = await supertest(app.server)
      .post('/api/v1/me/redeem-code')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ code: '  edn-1234-5678 ' });

    expect(okRes.status).toBe(201);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.subscription.planId).toBe('plan-1');
    expect(prismaMock.redeemCode.updateMany).toHaveBeenCalled();
  });

  it('POST /api/v1/me/checkout supports vodafone_cash pending orders and paymob scaffold', async () => {
    prismaMock.subscriptionPlan.findUnique.mockResolvedValue(mockPlan());
    prismaMock.setting.findUnique.mockResolvedValue({
      key: 'paywall_config',
      valueJson: JSON.stringify({
        enabled: true,
        freeDailyQuestionLimit: 15,
        allowFreePreviewAlways: true,
        vodafoneCashWallet: '01012345678',
        vodafoneCashInstructions: 'حوّل وأرسل الرقم'
      }),
      createdAt: new Date(),
      updatedAt: new Date()
    });
    prismaMock.paymentOrder.create.mockResolvedValue({
      id: 'ord-vf-1',
      userId: 'stu-1',
      planId: 'plan-1',
      provider: 'vodafone_cash',
      status: 'pending',
      amountEgp: 150,
      senderPhone: '01099999999',
      transferRef: 'REF-8877',
      createdAt: new Date('2026-12-21T00:00:00.000Z')
    } as never);

    const vfRes = await supertest(app.server)
      .post('/api/v1/me/checkout')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({
        planId: 'plan-1',
        provider: 'vodafone_cash',
        senderPhone: '01099999999',
        transferRef: 'REF-8877'
      });

    expect(vfRes.status).toBe(201);
    expect(vfRes.body.wallet).toBe('01012345678');
    expect(vfRes.body.order.status).toBe('pending');

    // نفس رقم العملية بكتابة مختلفة
    prismaMock.paymentOrder.findFirst.mockResolvedValueOnce({ id: 'ord-other' } as never);
    const dupRes = await supertest(app.server)
      .post('/api/v1/me/checkout')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({
        planId: 'plan-1',
        provider: 'vodafone_cash',
        senderPhone: '01099999999',
        transferRef: ' ref-٨٨ 77 '
      });
    expect(dupRes.status).toBe(409);
    expect(prismaMock.paymentOrder.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ transferRef: { equals: 'REF-8877', mode: 'insensitive' } })
      })
    );
    expect(prismaMock.paymentOrder.create).toHaveBeenCalledTimes(1);

    prismaMock.paymentOrder.create.mockResolvedValue({
      id: 'ord-pm-1',
      userId: 'stu-1',
      planId: 'plan-1',
      provider: 'paymob',
      status: 'pending',
      amountEgp: 150,
      createdAt: new Date('2026-12-21T00:00:00.000Z')
    } as never);

    const pmRes = await supertest(app.server)
      .post('/api/v1/me/checkout')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ planId: 'plan-1', provider: 'paymob' });

    expect(pmRes.status).toBe(201);
    expect(pmRes.body.configured).toBe(false);
    expect(pmRes.body.message).toContain('Paymob');
  });

  it('verifies Paymob HMAC and activates subscription on valid webhook', async () => {
    const obj = {
      amount_cents: 15000,
      created_at: '2026-12-21T10:00:00',
      currency: 'EGP',
      error_occured: false,
      has_parent_transaction: false,
      id: 998877,
      integration_id: 123,
      is_3d_secure: true,
      is_auth: false,
      is_capture: false,
      is_refunded: false,
      is_standalone_payment: true,
      is_voided: false,
      order: { id: 5566, merchant_order_id: 'ord-pm-1' },
      owner: 1,
      pending: false,
      source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
      success: true
    };
    const validHmac = signPaymobObj(TEST_HMAC_SECRET, obj);
    expect(verifyPaymobWebhookHmac(TEST_HMAC_SECRET, obj, validHmac)).toBe(true);
    expect(verifyPaymobWebhookHmac(TEST_HMAC_SECRET, obj, 'deadbeef')).toBe(false);

    const badRes = await supertest(app.server)
      .post('/api/v1/webhooks/paymob?hmac=invalid')
      .send({ obj });
    expect(badRes.status).toBe(401);

    prismaMock.paymentOrder.findUnique.mockResolvedValue({
      id: 'ord-pm-1',
      userId: 'stu-1',
      planId: 'plan-1',
      provider: 'paymob',
      status: 'pending',
      amountEgp: 150,
      currency: 'EGP',
      providerOrderId: '5566',
      providerTxId: null,
      transferRef: null,
      plan: mockPlan()
    } as never);
    // مبلغ أقل من سعر الطلب بتوقيع صحيح: لا تفعيل
    const cheap = { ...obj, amount_cents: 100 };
    const cheapRes = await supertest(app.server)
      .post(`/api/v1/webhooks/paymob?hmac=${signPaymobObj(TEST_HMAC_SECRET, cheap)}`)
      .send({ obj: cheap });
    expect(cheapRes.body.ignored).toBe(true);
    // عملية استرداد تصل success=true: لا تفعيل
    const refund = { ...obj, is_refunded: true };
    const refundRes = await supertest(app.server)
      .post(`/api/v1/webhooks/paymob?hmac=${signPaymobObj(TEST_HMAC_SECRET, refund)}`)
      .send({ obj: refund });
    expect(refundRes.body.ignored).toBe(true);
    expect(prismaMock.userSubscription.create).not.toHaveBeenCalled();

    prismaMock.paymentOrder.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.userSubscription.findFirst.mockResolvedValue(null);
    prismaMock.userSubscription.create.mockResolvedValue({
      id: 'sub-pm-1',
      plan: mockPlan()
    } as never);

    const okRes = await supertest(app.server)
      .post(`/api/v1/webhooks/paymob?hmac=${validHmac}`)
      .send({ obj });
    expect(okRes.status).toBe(200);
    expect(okRes.body.ok).toBe(true);
    expect(prismaMock.userSubscription.create).toHaveBeenCalledTimes(1);

    // نفس الـ webhook مرة تانية: الطلب اتحجز بالفعل
    prismaMock.paymentOrder.updateMany.mockResolvedValue({ count: 0 });
    const again = await supertest(app.server)
      .post(`/api/v1/webhooks/paymob?hmac=${validHmac}`)
      .send({ obj });
    expect(again.body.alreadyPaid).toBe(true);
    expect(prismaMock.userSubscription.create).toHaveBeenCalledTimes(1);
  });

  it('enforces paywall daily limit, free preview restriction, and full access for subscribers', async () => {
    // 1. Free user at daily limit -> 402 PAYWALL_DAILY_LIMIT
    prismaMock.setting.findUnique.mockResolvedValue(null); // enabled=true, limit=15
    prismaMock.userSubscription.findMany.mockResolvedValue([]);
    prismaMock.studentQuestionHistory.count.mockResolvedValue(15);

    const limitRes = await supertest(app.server)
      .post('/api/v1/quiz-attempts')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ mode: 'practice', filters: { stage: 'secondary', grade: 'الصف الثالث الثانوي', count: 5 } });

    expect(limitRes.status).toBe(402);
    expect(limitRes.body.code).toBe('PAYWALL_DAILY_LIMIT');

    // 2. Free user with no free preview items -> 402 PAYWALL_SUBSCRIPTION_REQUIRED
    prismaMock.studentQuestionHistory.count.mockResolvedValue(2);
    prismaMock.questionBankItem.findMany.mockResolvedValue([]);
    prismaMock.questionBankItem.count.mockResolvedValue(10);

    const lockedRes = await supertest(app.server)
      .post('/api/v1/quiz-attempts')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ mode: 'practice', filters: { stage: 'secondary', grade: 'الصف الثالث الثانوي', count: 5 } });

    expect(lockedRes.status).toBe(402);
    expect(lockedRes.body.code).toBe('PAYWALL_SUBSCRIPTION_REQUIRED');

    // 3. Free user with free preview items -> 201 + paywallNotice
    prismaMock.questionBankItem.findMany.mockResolvedValue([mockQuestion()]);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: 'att-free',
      userId: 'stu-1',
      quizId: null,
      startedAt: new Date('2026-12-21T00:00:00.000Z')
    } as never);

    const previewRes = await supertest(app.server)
      .post('/api/v1/quiz-attempts')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ mode: 'practice', filters: { stage: 'secondary', grade: 'الصف الثالث الثانوي', count: 5 } });

    expect(previewRes.status).toBe(201);
    expect(previewRes.body.paywallNotice).toBeTruthy();

    // 4. Subscribed user -> 201 without paywallNotice
    prismaMock.userSubscription.findMany.mockResolvedValue([
      {
        id: 'sub-ok',
        planId: 'plan-1',
        provider: 'redeem_code',
        startsAt: new Date('2026-12-01T00:00:00.000Z'),
        expiresAt: new Date('2027-02-01T00:00:00.000Z'),
        plan: mockPlan()
      }
    ] as never);
    prismaMock.studentQuestionHistory.count.mockResolvedValue(50);

    const subRes = await supertest(app.server)
      .post('/api/v1/quiz-attempts')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ mode: 'practice', filters: { stage: 'secondary', grade: 'الصف الثالث الثانوي', count: 5 } });

    expect(subRes.status).toBe(201);
    expect(subRes.body.paywallNotice).toBeUndefined();
  });

  it('supports admin config update, bulk code generation, and Vodafone Cash order approval', async () => {
    prismaMock.setting.upsert.mockResolvedValue({} as never);
    const cfgRes = await supertest(app.server)
      .put('/api/v1/admin/subscriptions/config')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({
        enabled: true,
        freeDailyQuestionLimit: 20,
        allowFreePreviewAlways: true,
        vodafoneCashWallet: '01011112222',
        vodafoneCashInstructions: 'تعليمات'
      });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.config.freeDailyQuestionLimit).toBe(20);

    prismaMock.subscriptionPlan.findUnique.mockResolvedValue(mockPlan());
    prismaMock.redeemCode.createMany.mockResolvedValue({ count: 5 });
    const genRes = await supertest(app.server)
      .post('/api/v1/admin/subscriptions/codes/generate')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({ planId: 'plan-1', count: 5, prefix: 'SEC3', batchLabel: 'jan-2027' });
    expect(genRes.status).toBe(201);
    expect(genRes.body.codes).toHaveLength(5);
    expect(genRes.body.codes[0]).toMatch(/^SEC3-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    prismaMock.paymentOrder.findUnique.mockResolvedValue({
      id: 'ord-vf-1',
      userId: 'stu-1',
      planId: 'plan-1',
      provider: 'vodafone_cash',
      status: 'pending',
      transferRef: 'REF-8877',
      plan: mockPlan()
    } as never);
    prismaMock.paymentOrder.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.userSubscription.findFirst.mockResolvedValue(null);
    prismaMock.userSubscription.create.mockResolvedValue({
      id: 'sub-vf-1',
      expiresAt: new Date('2027-01-20T00:00:00.000Z'),
      plan: mockPlan()
    } as never);

    const appRes = await supertest(app.server)
      .post('/api/v1/admin/subscriptions/orders/ord-vf-1/approve')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF);
    expect(appRes.status).toBe(200);
    expect(appRes.body.ok).toBe(true);
    expect(prismaMock.notification.create).toHaveBeenCalled();
  });

  it('rejecting a paid order cancels its subscription', async () => {
    const order = {
      id: 'ord-paid',
      userId: 'stu-1',
      provider: 'vodafone_cash',
      status: 'paid',
      transferRef: 'REF-1',
      plan: mockPlan()
    };
    prismaMock.paymentOrder.findUnique.mockResolvedValue(order as never);
    const day = 86_400_000;
    const now = Date.now();
    prismaMock.userSubscription.findMany
      .mockResolvedValueOnce([
        { id: 'sub-a', userId: 'stu-1', planId: 'plan-1', expiresAt: new Date(now + 20 * day) }
      ] as never)
      // تجديد اتبنى فوق الاشتراك الملغي
      .mockResolvedValueOnce([{ id: 'sub-b', expiresAt: new Date(now + 50 * day) }] as never);
    prismaMock.userSubscription.findFirst.mockResolvedValue(null);

    const res = await supertest(app.server)
      .post('/api/v1/admin/subscriptions/orders/ord-paid/reject')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.subscriptionRevoked).toBe(true);
    const updates = prismaMock.userSubscription.update.mock.calls.map((c) => c[0]);
    expect(updates[0]).toEqual({ where: { id: 'sub-a' }, data: { status: 'canceled' } });
    const renewed = updates[1]!.data.expiresAt as Date;
    expect(Math.round((renewed.getTime() - now) / day)).toBe(30);
  });

  it('a student cannot redeem the same multi-use code twice', async () => {
    prismaMock.redeemCode.findUnique.mockResolvedValue({
      id: 'rc-class',
      code: 'EDN-CLAS-S111',
      planId: 'plan-1',
      maxUses: 50,
      usedCount: 1,
      active: true,
      expiresAt: null,
      plan: mockPlan()
    } as never);
    prismaMock.userSubscription.findFirst.mockResolvedValue({ id: 'sub-1' } as never);
    const res = await supertest(app.server)
      .post('/api/v1/me/redeem-code')
      .set('Authorization', `Bearer ${studentBearer}`)
      .send({ code: 'EDN-CLAS-S111' });
    expect(res.status).toBe(409);
    expect(prismaMock.redeemCode.updateMany).not.toHaveBeenCalled();
  });

  it('question bank shows guests only free previews, and subscribers their plan scope', async () => {
    prismaMock.setting.findUnique.mockResolvedValue(null);
    prismaMock.questionBankItem.findMany.mockResolvedValue([mockQuestion()]);
    await supertest(app.server).get('/api/v1/questions-bank');
    const visibility = () =>
      (prismaMock.questionBankItem.findMany.mock.lastCall![0]!.where!.AND as unknown[])[0];
    expect(visibility()).toEqual({ OR: [{ isFreePreview: true }] });

    prismaMock.questionBankItem.findFirst.mockResolvedValue(mockQuestion({ isFreePreview: false }));
    prismaMock.questionBankItem.count.mockResolvedValue(0);
    const paid = await supertest(app.server).get('/api/v1/questions/qb-paid');
    expect(paid.status).toBe(402);
    expect(JSON.stringify(paid.body)).not.toContain('المقاومة');

    prismaMock.studentQuestionHistory.count.mockResolvedValue(0);
    prismaMock.userSubscription.findMany.mockResolvedValue([
      {
        id: 's',
        planId: 'plan-1',
        provider: 'manual',
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 1e9),
        plan: mockPlan()
      }
    ] as never);
    await supertest(app.server)
      .get('/api/v1/questions-bank')
      .set('Authorization', `Bearer ${studentBearer}`);
    expect(visibility()).toEqual({
      OR: [{ isFreePreview: true }, { stage: 'secondary', grade: 'الصف الثالث الثانوي' }]
    });
  });
});
