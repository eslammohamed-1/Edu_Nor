import crypto from 'node:crypto';
import type {
  PaymentOrderStatus,
  PaymentProvider,
  Prisma,
  SubscriptionPlan
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import type { Env } from '../env.js';

export const PAYWALL_SETTING_KEY = 'paywall_config';

export const DEFAULT_VODAFONE_INSTRUCTIONS =
  'حوّل قيمة الباقة إلى رقم محفظة فودافون كاش الموضّح، ثم أدخل رقم الهاتف المُحوَّل منه ورقم مرجع العملية. سيتم التفعيل خلال دقائق بعد مراجعة الإدارة.';

export const paywallConfigSchema = z.object({
  enabled: z.boolean().default(true),
  freeDailyQuestionLimit: z.coerce.number().int().min(0).max(500).default(15),
  allowFreePreviewAlways: z.boolean().default(true),
  vodafoneCashWallet: z.string().max(40).default(''),
  vodafoneCashInstructions: z.string().max(1000).default(DEFAULT_VODAFONE_INSTRUCTIONS)
});

export type PaywallConfig = z.infer<typeof paywallConfigSchema>;

export function defaultPaywallConfig(env?: Env): PaywallConfig {
  return {
    enabled: true,
    freeDailyQuestionLimit: env?.PAYWALL_FREE_DAILY_QUESTIONS ?? 15,
    allowFreePreviewAlways: true,
    vodafoneCashWallet: env?.VODAFONE_CASH_WALLET?.trim() ?? '',
    vodafoneCashInstructions:
      env?.VODAFONE_CASH_INSTRUCTIONS?.trim() || DEFAULT_VODAFONE_INSTRUCTIONS
  };
}

export async function getPaywallConfig(env?: Env): Promise<PaywallConfig> {
  const fallback = defaultPaywallConfig(env);
  try {
    const row = await prisma.setting.findUnique({ where: { key: PAYWALL_SETTING_KEY } });
    if (!row?.valueJson) return fallback;
    const parsed = JSON.parse(row.valueJson) as unknown;
    const result = paywallConfigSchema.safeParse(parsed);
    if (!result.success) return fallback;
    return {
      ...fallback,
      ...result.data,
      vodafoneCashWallet: result.data.vodafoneCashWallet || fallback.vodafoneCashWallet,
      vodafoneCashInstructions:
        result.data.vodafoneCashInstructions || fallback.vodafoneCashInstructions
    };
  } catch {
    return fallback;
  }
}

export async function savePaywallConfig(cfg: PaywallConfig): Promise<PaywallConfig> {
  const validated = paywallConfigSchema.parse(cfg);
  await prisma.setting.upsert({
    where: { key: PAYWALL_SETTING_KEY },
    create: { key: PAYWALL_SETTING_KEY, valueJson: JSON.stringify(validated) },
    update: { valueJson: JSON.stringify(validated) }
  });
  return validated;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomChars(len: number): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return out;
}

export function generateRedeemCode(prefix = 'EDN'): string {
  const cleanPrefix = prefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'EDN';
  return `${cleanPrefix}-${randomChars(4)}-${randomChars(4)}`;
}

export function normalizeRedeemCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function parsePlanFeatures(featuresJson: string): string[] {
  try {
    const parsed = JSON.parse(featuresJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string' && x.trim() !== '');
    }
    return [];
  } catch {
    return [];
  }
}

export function serializePlan(plan: SubscriptionPlan) {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    priceEgp: plan.priceEgp,
    durationDays: plan.durationDays,
    stage: plan.stage,
    grade: plan.grade,
    subjectId: plan.subjectId,
    features: parsePlanFeatures(plan.featuresJson),
    active: plan.active,
    sortOrder: plan.sortOrder,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString()
  };
}

const TRANSFER_REF_LOCK_KEY = 727003;

/** عمليات الاشتراك لنفس الطالب تتم واحدة وراء الأخرى حتى لا يضيع أو يتكرر رصيد أيام. */
export async function lockUserSubscriptions(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  await tx.$executeRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
}

/** يجب استدعاؤها داخل transaction بعد lockUserSubscriptions. */
export async function activateSubscriptionForUser(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    plan: { id: string; durationDays: number };
    provider: PaymentProvider;
    durationDaysOverride?: number;
    redeemCodeId?: string | null;
    paymentOrderId?: string | null;
    metaJson?: Prisma.InputJsonValue;
  }
) {
  const now = new Date();
  const durationDays = Math.max(1, params.durationDaysOverride ?? params.plan.durationDays);

  // التجديد يُضاف بعد نهاية الاشتراك الحالي لنفس الباقة
  const existing = await tx.userSubscription.findFirst({
    where: {
      userId: params.userId,
      planId: params.plan.id,
      status: 'active',
      expiresAt: { gt: now }
    },
    orderBy: { expiresAt: 'desc' }
  });
  const baseStart = existing?.expiresAt ?? now;
  const expiresAt = new Date(baseStart.getTime() + durationDays * 24 * 60 * 60 * 1000);

  return tx.userSubscription.create({
    data: {
      userId: params.userId,
      planId: params.plan.id,
      status: 'active',
      provider: params.provider,
      startsAt: now,
      expiresAt,
      redeemCodeId: params.redeemCodeId ?? null,
      paymentOrderId: params.paymentOrderId ?? null,
      ...(params.metaJson !== undefined ? { metaJson: params.metaJson } : {})
    },
    include: { plan: true }
  });
}

/**
 * يحوّل الطلب إلى «مدفوع» ويفعّل الاشتراك معًا، مرة واحدة فقط مهما تكرر الاستدعاء.
 * يرجع null لو الطلب لا يطابق `claimable` (اتفعّل بالفعل مثلًا).
 */
export async function payOrderAndActivate(params: {
  order: {
    id: string;
    userId: string;
    provider: PaymentProvider;
    transferRef: string | null;
    plan: { id: string; durationDays: number };
  };
  claimable: Prisma.PaymentOrderWhereInput;
  data?: Prisma.PaymentOrderUpdateManyMutationInput;
  metaJson?: Prisma.InputJsonValue;
}) {
  const { order } = params;
  return prisma.$transaction(async (tx) => {
    if (order.provider === 'vodafone_cash' && order.transferRef) {
      await assertTransferRefUnused(tx, order.transferRef, ['paid'], order.id);
    }
    await lockUserSubscriptions(tx, order.userId);
    const claimed = await tx.paymentOrder.updateMany({
      where: { AND: [{ id: order.id }, params.claimable] },
      data: { ...params.data, status: 'paid', reviewedAt: new Date() }
    });
    if (claimed.count !== 1) return null;
    return activateSubscriptionForUser(tx, {
      userId: order.userId,
      plan: order.plan,
      provider: order.provider,
      paymentOrderId: order.id,
      metaJson: params.metaJson
    });
  });
}

/**
 * يلغي اشتراك طلب مدفوع. لو الطالب جدّد فوقه، ينسحب من التجديد الجزء غير المستخدم من الطلب
 * الملغي فقط، فتبقى أيام التجديد كاملة. يجب استدعاؤها بعد lockUserSubscriptions.
 */
export async function revokeOrderSubscriptions(
  tx: Prisma.TransactionClient,
  orderId: string
): Promise<number> {
  const now = new Date();
  const subs = await tx.userSubscription.findMany({
    where: { paymentOrderId: orderId, status: 'active' },
    orderBy: { expiresAt: 'desc' }
  });
  for (const sub of subs) {
    await tx.userSubscription.update({ where: { id: sub.id }, data: { status: 'canceled' } });
    const samePlan = { userId: sub.userId, planId: sub.planId, status: 'active' as const };
    const previous = await tx.userSubscription.findFirst({
      where: { ...samePlan, expiresAt: { gt: now, lte: sub.expiresAt } },
      orderBy: { expiresAt: 'desc' }
    });
    const unusedMs = sub.expiresAt.getTime() - (previous?.expiresAt ?? now).getTime();
    if (unusedMs <= 0) continue;
    const renewals = await tx.userSubscription.findMany({
      where: { ...samePlan, expiresAt: { gt: sub.expiresAt } }
    });
    for (const renewal of renewals) {
      await tx.userSubscription.update({
        where: { id: renewal.id },
        data: { expiresAt: new Date(renewal.expiresAt.getTime() - unusedMs) }
      });
    }
  }
  return subs.length;
}

/** نفس رقم العملية مكتوب بمسافات أو أرقام عربية أو حروف صغيرة يعتبر رقمًا واحدًا. */
export function normalizeTransferRef(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\u200e\u200f]+/g, '')
    .toUpperCase();
}

export class TransferRefUsedError extends Error {
  constructor() {
    super('رقم العملية مستخدم في طلب آخر. راجع الرقم، ولو صحيح تواصل مع الدعم.');
    this.name = 'TransferRefUsedError';
  }
}

/** يرمي TransferRefUsedError لو رقم التحويل موجود في طلب آخر بإحدى الحالات المحددة. */
export async function assertTransferRefUnused(
  tx: Prisma.TransactionClient,
  transferRef: string,
  statuses: PaymentOrderStatus[],
  exceptOrderId?: string
): Promise<void> {
  const ref = normalizeTransferRef(transferRef);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRANSFER_REF_LOCK_KEY}::int, hashtext(${ref}))`;
  const other = await tx.paymentOrder.findFirst({
    where: {
      provider: 'vodafone_cash',
      status: { in: statuses },
      transferRef: { equals: ref, mode: 'insensitive' },
      ...(exceptOrderId ? { NOT: { id: exceptOrderId } } : {})
    },
    select: { id: true }
  });
  if (other) throw new TransferRefUsedError();
}

export interface UserEntitlement {
  paywallEnabled: boolean;
  allowFreePreviewAlways: boolean;
  isSubscribed: boolean;
  unlimited: boolean;
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number | null;
  activeSubscriptions: Array<{
    id: string;
    planId: string;
    planName: string;
    stage: string | null;
    grade: string | null;
    subjectId: string | null;
    provider: PaymentProvider;
    startsAt: string;
    expiresAt: string;
  }>;
  canAccessScope: (scope: { stage?: string | null; grade?: string | null; subjectId?: string | null }) => boolean;
}

export async function getUserEntitlement(
  userId: string,
  role?: string,
  env?: Env
): Promise<UserEntitlement> {
  const cfg = await getPaywallConfig(env);
  const staffUnlimited = role === 'super_admin' || role === 'admin' || role === 'teacher';

  if (staffUnlimited) {
    return {
      paywallEnabled: cfg.enabled,
      allowFreePreviewAlways: cfg.allowFreePreviewAlways,
      isSubscribed: true,
      unlimited: true,
      dailyLimit: cfg.freeDailyQuestionLimit,
      dailyUsed: 0,
      dailyRemaining: null,
      activeSubscriptions: [],
      canAccessScope: () => true
    };
  }

  const now = new Date();
  const startOfTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );

  let activeRows: Array<{
    id: string;
    planId: string;
    provider: PaymentProvider;
    startsAt: Date;
    expiresAt: Date;
    plan: { name: string; stage: string | null; grade: string | null; subjectId: string | null };
  }> = [];

  let dailyUsed = 0;

  try {
    const foundSubs = await prisma.userSubscription.findMany({
      where: {
        userId,
        status: 'active',
        expiresAt: { gt: now }
      },
      include: { plan: true },
      orderBy: { expiresAt: 'desc' }
    });
    if (Array.isArray(foundSubs)) activeRows = foundSubs;
  } catch {
    activeRows = [];
  }

  try {
    const cnt = await prisma.studentQuestionHistory.count({
      where: {
        userId,
        lastAnsweredAt: { gte: startOfTodayUtc }
      }
    });
    if (typeof cnt === 'number' && Number.isFinite(cnt)) dailyUsed = cnt;
  } catch {
    dailyUsed = 0;
  }

  const hasGlobalPlan = activeRows.some(
    (s) => s.plan.stage == null && s.plan.grade == null && s.plan.subjectId == null
  );
  const isSubscribed = activeRows.length > 0;
  const unlimited = !cfg.enabled || hasGlobalPlan;

  const canAccessScope = (scope: {
    stage?: string | null;
    grade?: string | null;
    subjectId?: string | null;
  }): boolean => {
    if (!cfg.enabled || unlimited) return true;
    return activeRows.some((s) => {
      const p = s.plan;
      const stageOk = p.stage == null || (Boolean(scope.stage) && p.stage === scope.stage);
      const gradeOk = p.grade == null || (Boolean(scope.grade) && p.grade === scope.grade);
      const subjOk = p.subjectId == null || (Boolean(scope.subjectId) && p.subjectId === scope.subjectId);
      return stageOk && gradeOk && subjOk;
    });
  };

  return {
    paywallEnabled: cfg.enabled,
    allowFreePreviewAlways: cfg.allowFreePreviewAlways,
    isSubscribed,
    unlimited,
    dailyLimit: cfg.freeDailyQuestionLimit,
    dailyUsed,
    dailyRemaining: unlimited ? null : Math.max(0, cfg.freeDailyQuestionLimit - dailyUsed),
    activeSubscriptions: activeRows.map((s) => ({
      id: s.id,
      planId: s.planId,
      planName: s.plan.name,
      stage: s.plan.stage,
      grade: s.plan.grade,
      subjectId: s.plan.subjectId,
      provider: s.provider,
      startsAt: s.startsAt.toISOString(),
      expiresAt: s.expiresAt.toISOString()
    })),
    canAccessScope
  };
}

/**
 * شرط الأسئلة المسموح بعرضها: الكل لو الـ paywall مقفول أو للفريق أو لباقة شاملة،
 * وغير كده أسئلة المعاينة المجانية مع نطاق باقات الطالب السارية.
 */
export async function visibleQuestionsWhere(
  user: { id: string; role: string } | undefined,
  env?: Env
): Promise<Prisma.QuestionBankItemWhereInput> {
  const access = user
    ? await getUserEntitlement(user.id, user.role, env)
    : { ...(await getPaywallConfig(env)), activeSubscriptions: [] };
  const open = 'unlimited' in access ? access.unlimited : !access.enabled;
  if (open) return {};
  return {
    OR: [
      ...(access.allowFreePreviewAlways ? [{ isFreePreview: true }] : []),
      ...access.activeSubscriptions.map((s) => ({
        ...(s.stage ? { stage: s.stage } : {}),
        ...(s.grade ? { grade: s.grade } : {}),
        ...(s.subjectId ? { subjectId: s.subjectId } : {})
      }))
    ]
  };
}
