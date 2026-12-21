import crypto from 'node:crypto';
import type { PaymentProvider, Prisma, SubscriptionPlan } from '@prisma/client';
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

export async function activateSubscriptionForUser(params: {
  userId: string;
  plan: { id: string; durationDays: number };
  provider: PaymentProvider;
  durationDaysOverride?: number;
  redeemCodeId?: string | null;
  paymentOrderId?: string | null;
  metaJson?: Prisma.InputJsonValue;
}) {
  const now = new Date();
  const durationDays = Math.max(1, params.durationDaysOverride ?? params.plan.durationDays);

  let baseStart = now;
  try {
    const existing = await prisma.userSubscription.findFirst({
      where: {
        userId: params.userId,
        planId: params.plan.id,
        status: 'active',
        expiresAt: { gt: now }
      },
      orderBy: { expiresAt: 'desc' }
    });
    if (existing && existing.expiresAt.getTime() > now.getTime()) {
      baseStart = existing.expiresAt;
    }
  } catch {
    /* keep baseStart = now */
  }

  const expiresAt = new Date(baseStart.getTime() + durationDays * 24 * 60 * 60 * 1000);

  return prisma.userSubscription.create({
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
