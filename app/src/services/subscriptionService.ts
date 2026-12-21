import { apiFetch, getApiBase } from '@/services/http/client';
import type { Stage } from '@/types/course';

export type PaymentProvider = 'redeem_code' | 'paymob' | 'vodafone_cash' | 'manual';
export type PaymentOrderStatus = 'pending' | 'paid' | 'failed' | 'rejected' | 'refunded';

export interface SubscriptionPlanItem {
  id: string;
  code: string;
  name: string;
  description: string;
  priceEgp: number;
  durationDays: number;
  stage: Stage | null;
  grade: string | null;
  subjectId: string | null;
  features: string[];
  active: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaywallPublicConfig {
  paywallEnabled: boolean;
  freeDailyQuestionLimit: number;
  allowFreePreviewAlways: boolean;
  paymobConfigured: boolean;
  vodafoneCashWallet: string;
  vodafoneCashInstructions: string;
}

export interface PaywallAdminConfig {
  enabled: boolean;
  freeDailyQuestionLimit: number;
  allowFreePreviewAlways: boolean;
  vodafoneCashWallet: string;
  vodafoneCashInstructions: string;
}

export interface ActiveSubscriptionItem {
  id: string;
  planId: string;
  planName: string;
  stage: string | null;
  grade: string | null;
  subjectId: string | null;
  provider: PaymentProvider;
  startsAt: string;
  expiresAt: string;
}

export interface StudentPaymentOrderItem {
  id: string;
  planId: string;
  planName: string;
  provider: PaymentProvider;
  status: PaymentOrderStatus;
  amountEgp: number;
  currency: string;
  senderPhone: string | null;
  transferRef: string | null;
  notes: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface MySubscriptionSummary {
  paywallEnabled: boolean;
  isSubscribed: boolean;
  unlimited: boolean;
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number | null;
  activeSubscriptions: ActiveSubscriptionItem[];
  orders: StudentPaymentOrderItem[];
}

export interface AdminRedeemCodeItem {
  id: string;
  code: string;
  planId: string;
  planName: string;
  batchLabel: string | null;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface AdminPaymentOrderItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string | null;
  userGrade: string | null;
  planId: string;
  planName: string;
  provider: PaymentProvider;
  status: PaymentOrderStatus;
  amountEgp: number;
  currency: string;
  senderPhone: string | null;
  transferRef: string | null;
  providerOrderId: string | null;
  providerTxId: string | null;
  notes: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

// ── Public / Student ────────────────────────────────────
export async function fetchPublicPlans(): Promise<{
  plans: SubscriptionPlanItem[];
  config: PaywallPublicConfig;
}> {
  const base = getApiBase();
  if (!base) {
    return {
      plans: [],
      config: {
        paywallEnabled: false,
        freeDailyQuestionLimit: 15,
        allowFreePreviewAlways: true,
        paymobConfigured: false,
        vodafoneCashWallet: '',
        vodafoneCashInstructions: ''
      }
    };
  }
  const res = await fetch(`${base}/api/v1/plans`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('تعذّر تحميل الباقات');
  return (await res.json()) as { plans: SubscriptionPlanItem[]; config: PaywallPublicConfig };
}

export async function fetchMySubscription(): Promise<MySubscriptionSummary> {
  const res = await apiFetch('/api/v1/me/subscription');
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? 'تعذّر جلب حالة الاشتراك');
  }
  return (await res.json()) as MySubscriptionSummary;
}

export async function redeemSubscriptionCode(code: string): Promise<{
  ok: boolean;
  subscription: { id: string; planId: string; planName: string; startsAt: string; expiresAt: string };
}> {
  const res = await apiFetch('/api/v1/me/redeem-code', {
    method: 'POST',
    body: JSON.stringify({ code })
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    subscription?: { id: string; planId: string; planName: string; startsAt: string; expiresAt: string };
    error?: string;
  };
  if (!res.ok || !body.subscription) throw new Error(body.error ?? 'كود التفعيل غير صالح');
  return { ok: true, subscription: body.subscription };
}

export async function startCheckoutOrder(payload: {
  planId: string;
  provider: 'paymob' | 'vodafone_cash';
  senderPhone?: string;
  transferRef?: string;
}): Promise<{
  order: { id: string; status: PaymentOrderStatus; amountEgp: number; provider: PaymentProvider };
  configured?: boolean;
  paymentUrl?: string;
  message?: string;
  wallet?: string;
  instructions?: string;
}> {
  const res = await apiFetch('/api/v1/me/checkout', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as {
    order?: { id: string; status: PaymentOrderStatus; amountEgp: number; provider: PaymentProvider };
    configured?: boolean;
    paymentUrl?: string;
    message?: string;
    wallet?: string;
    instructions?: string;
    error?: string;
  };
  if (!res.ok || !body.order) throw new Error(body.error ?? 'تعذّر إنشاء طلب الدفع');
  return {
    order: body.order,
    configured: body.configured,
    paymentUrl: body.paymentUrl,
    message: body.message,
    wallet: body.wallet,
    instructions: body.instructions
  };
}

// ── Admin ───────────────────────────────────────────────
export async function fetchAdminSubscriptionConfig(): Promise<{
  config: PaywallAdminConfig;
  paymobConfigured: boolean;
  paymobHmacConfigured: boolean;
}> {
  const res = await apiFetch('/api/v1/admin/subscriptions/config');
  if (!res.ok) throw new Error('تعذّر تحميل إعدادات الاشتراكات');
  return (await res.json()) as {
    config: PaywallAdminConfig;
    paymobConfigured: boolean;
    paymobHmacConfigured: boolean;
  };
}

export async function saveAdminSubscriptionConfig(
  cfg: PaywallAdminConfig
): Promise<PaywallAdminConfig> {
  const res = await apiFetch('/api/v1/admin/subscriptions/config', {
    method: 'PUT',
    body: JSON.stringify(cfg)
  });
  const body = (await res.json().catch(() => ({}))) as {
    config?: PaywallAdminConfig;
    error?: string;
  };
  if (!res.ok || !body.config) throw new Error(body.error ?? 'تعذّر حفظ الإعدادات');
  return body.config;
}

export async function fetchAdminPlans(): Promise<SubscriptionPlanItem[]> {
  const res = await apiFetch('/api/v1/admin/subscriptions/plans');
  if (!res.ok) throw new Error('تعذّر تحميل الباقات');
  const body = (await res.json()) as { plans: SubscriptionPlanItem[] };
  return body.plans;
}

export async function saveAdminPlan(
  payload: Record<string, unknown>,
  id?: string
): Promise<SubscriptionPlanItem> {
  const url = id
    ? `/api/v1/admin/subscriptions/plans/${encodeURIComponent(id)}`
    : '/api/v1/admin/subscriptions/plans';
  const res = await apiFetch(url, {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as {
    plan?: SubscriptionPlanItem;
    error?: string;
  };
  if (!res.ok || !body.plan) throw new Error(body.error ?? 'تعذّر حفظ الباقة');
  return body.plan;
}

export async function deleteAdminPlan(id: string): Promise<void> {
  const res = await apiFetch(`/api/v1/admin/subscriptions/plans/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!res.ok && res.status !== 204) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'تعذّر حذف الباقة');
  }
}

export async function fetchAdminRedeemCodes(params?: {
  planId?: string;
  batchLabel?: string;
}): Promise<AdminRedeemCodeItem[]> {
  const qs = new URLSearchParams();
  if (params?.planId) qs.set('planId', params.planId);
  if (params?.batchLabel) qs.set('batchLabel', params.batchLabel);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch(`/api/v1/admin/subscriptions/codes${suffix}`);
  if (!res.ok) throw new Error('تعذّر تحميل الأكواد');
  const body = (await res.json()) as { codes: AdminRedeemCodeItem[] };
  return body.codes;
}

export async function generateAdminRedeemCodes(payload: {
  planId: string;
  count: number;
  prefix?: string;
  batchLabel?: string;
  maxUses?: number;
  expiresAt?: string | null;
}): Promise<{ count: number; codes: string[] }> {
  const res = await apiFetch('/api/v1/admin/subscriptions/codes/generate', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as {
    count?: number;
    codes?: string[];
    error?: string;
  };
  if (!res.ok || !body.codes) throw new Error(body.error ?? 'تعذّر توليد الأكواد');
  return { count: body.count ?? body.codes.length, codes: body.codes };
}

export async function toggleAdminRedeemCode(id: string, active: boolean): Promise<void> {
  const res = await apiFetch(`/api/v1/admin/subscriptions/codes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active })
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'تعذّر تحديث حالة الكود');
  }
}

export async function fetchAdminPaymentOrders(
  status?: PaymentOrderStatus
): Promise<AdminPaymentOrderItem[]> {
  const suffix = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiFetch(`/api/v1/admin/subscriptions/orders${suffix}`);
  if (!res.ok) throw new Error('تعذّر تحميل طلبات الدفع');
  const body = (await res.json()) as { orders: AdminPaymentOrderItem[] };
  return body.orders;
}

export async function approveAdminPaymentOrder(id: string): Promise<void> {
  const res = await apiFetch(
    `/api/v1/admin/subscriptions/orders/${encodeURIComponent(id)}/approve`,
    { method: 'POST', body: JSON.stringify({}) }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'تعذّر اعتماد الطلب');
  }
}

export async function rejectAdminPaymentOrder(id: string, notes?: string): Promise<void> {
  const res = await apiFetch(
    `/api/v1/admin/subscriptions/orders/${encodeURIComponent(id)}/reject`,
    { method: 'POST', body: JSON.stringify({ notes }) }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'تعذّر رفض الطلب');
  }
}
