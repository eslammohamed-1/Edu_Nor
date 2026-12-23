import crypto from 'node:crypto';
import type { Env } from '../env.js';

export function isPaymobConfigured(env: Env): boolean {
  return Boolean(
    env.PAYMOB_API_KEY?.trim() &&
      env.PAYMOB_INTEGRATION_ID?.trim() &&
      env.PAYMOB_IFRAME_ID?.trim()
  );
}

/** المبلغ بالقرش كما يُسجَّل لدى Paymob، ويُقارَن به ما يصل في الـ webhook. */
export function paymobAmountCents(amountEgp: number): number {
  return Math.max(100, Math.round(amountEgp * 100));
}

export type PaymobCheckoutResult =
  | { configured: false; message: string }
  | { configured: true; providerOrderId: string; paymentUrl: string };

export async function createPaymobCheckout(
  env: Env,
  params: {
    orderId: string;
    amountEgp: number;
    planName: string;
    user: { name: string; email: string; phone?: string | null };
  }
): Promise<PaymobCheckoutResult> {
  if (!isPaymobConfigured(env)) {
    return {
      configured: false,
      message:
        'بوابة الدفع الإلكتروني Paymob جاهزة للتفعيل فور إضافة مفاتيح التشغيل في الخادم. يمكنك حالياً الدفع عبر فودافون كاش أو كود التفعيل.'
    };
  }

  const apiKey = env.PAYMOB_API_KEY!.trim();
  const integrationId = Number(env.PAYMOB_INTEGRATION_ID!.trim());
  const iframeId = env.PAYMOB_IFRAME_ID!.trim();
  const amountCents = paymobAmountCents(params.amountEgp);

  // Step 1: Authenticate
  const authRes = await fetch('https://accept.paymob.com/api/auth/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey })
  });
  if (!authRes.ok) {
    throw new Error('فشل المصادقة مع بوابة Paymob');
  }
  const authData = (await authRes.json()) as { token?: string };
  if (!authData.token) throw new Error('لم يتم استلام رمز Paymob');

  // Step 2: Register Order
  const orderRes = await fetch('https://accept.paymob.com/api/ecommerce/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: authData.token,
      delivery_needed: false,
      amount_cents: amountCents,
      currency: 'EGP',
      merchant_order_id: params.orderId,
      items: [
        {
          name: params.planName,
          amount_cents: amountCents,
          description: params.planName,
          quantity: 1
        }
      ]
    })
  });
  if (!orderRes.ok) {
    throw new Error('فشل تسجيل الطلب لدى Paymob');
  }
  const orderData = (await orderRes.json()) as { id?: number | string };
  if (!orderData.id) throw new Error('لم يتم استلام رقم طلب Paymob');
  const providerOrderId = String(orderData.id);

  // Step 3: Payment Key
  const parts = params.user.name.trim().split(/\s+/);
  const firstName = parts[0] || 'Student';
  const lastName = parts.slice(1).join(' ') || 'EduNor';

  const keyRes = await fetch('https://accept.paymob.com/api/acceptance/payment_keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: authData.token,
      amount_cents: amountCents,
      expiration: 3600,
      order_id: providerOrderId,
      billing_data: {
        apartment: 'NA',
        email: params.user.email,
        floor: 'NA',
        first_name: firstName,
        street: 'NA',
        building: 'NA',
        phone_number: params.user.phone || '+201000000000',
        shipping_method: 'NA',
        postal_code: 'NA',
        city: 'Cairo',
        country: 'EG',
        last_name: lastName,
        state: 'Cairo'
      },
      currency: 'EGP',
      integration_id: integrationId
    })
  });
  if (!keyRes.ok) {
    throw new Error('فشل إصدار مفتاح الدفع من Paymob');
  }
  const keyData = (await keyRes.json()) as { token?: string };
  if (!keyData.token) throw new Error('لم يتم استلام payment_key من Paymob');

  return {
    configured: true,
    providerOrderId,
    paymentUrl: `https://accept.paymob.com/api/acceptance/iframes/${iframeId}?payment_token=${encodeURIComponent(keyData.token)}`
  };
}

function readNested(obj: Record<string, unknown>, path: string): string {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object' || Array.isArray(cur)) return '';
    cur = (cur as Record<string, unknown>)[p];
  }
  if (cur === null || cur === undefined) return '';
  if (typeof cur === 'boolean') return cur ? 'true' : 'false';
  return String(cur);
}

/**
 * Verifies Paymob Accept transaction webhook HMAC-SHA512 using the standard 20-field concatenation.
 */
export function verifyPaymobWebhookHmac(
  hmacSecret: string,
  obj: Record<string, unknown>,
  receivedHmac: string
): boolean {
  if (!hmacSecret || !receivedHmac) return false;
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
  const concatenated = fields.map((f) => readNested(obj, f)).join('');
  const expected = crypto
    .createHmac('sha512', hmacSecret)
    .update(concatenated)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(receivedHmac.trim().toLowerCase(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}
