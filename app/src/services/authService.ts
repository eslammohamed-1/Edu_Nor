import type { User, LoginPayload, RegisterPayload } from '@/types/auth';
import type { StoredAuthPayload } from '@/lib/authStorage';
import { apiFetch, getApiBase } from '@/services/http/client';

function parseJson(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error(raw || 'استجابة غير صالحة من الخادم');
  }
}

/** جلسة بعد نجاح login/register على الخادم */
export type RemoteAuthSession = StoredAuthPayload;

export type LoginOutcome =
  | { kind: 'session'; session: RemoteAuthSession }
  | { kind: 'twofa'; twoFactorTicket: string }
  | { kind: 'locked'; message: string; lockedUntil?: string };

export async function loginRemote(payload: LoginPayload): Promise<LoginOutcome> {
  const base = getApiBase();
  if (!base) throw new Error('VITE_API_BASE_URL غير معرّف');

  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      password: payload.password
    })
  });
  const raw = await res.text();
  const data = parseJson(raw);

  if (res.status === 423) {
    return {
      kind: 'locked',
      message: typeof data.error === 'string' ? data.error : 'الحساب مقفول مؤقتاً',
      lockedUntil:
        typeof data.lockedUntil === 'string' && data.lockedUntil ? data.lockedUntil : undefined
    };
  }

  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'فشل تسجيل الدخول');
  }

  if (data.requires2fa === true && typeof data.twoFactorTicket === 'string') {
    return { kind: 'twofa', twoFactorTicket: data.twoFactorTicket as string };
  }

  const user = data.user as User | undefined;
  const accessToken = data.accessToken as string | undefined;
  if (!user || !accessToken) {
    throw new Error('استجابة غير متوقعة من الخادم');
  }
  return {
    kind: 'session',
    session: {
      user,
      token: accessToken
    }
  };
}

export async function verifyTwoFactorRemote(twoFactorTicket: string, code: string): Promise<RemoteAuthSession> {
  const base = getApiBase();
  if (!base) throw new Error('VITE_API_BASE_URL غير معرّف');
  const trimmed = code.trim();
  const compact = trimmed.replace(/\s+/g, '');
  const payload = /^\d{6}$/.test(compact)
    ? { twoFactorTicket, code: compact }
    : { twoFactorTicket, recoveryCode: trimmed };
  const res = await fetch(`${base}/api/v1/auth/2fa/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload)
  });
  const raw = await res.text();
  const data = parseJson(raw);
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'رمز غير صحيح');
  }
  const user = data.user as User | undefined;
  const accessToken = data.accessToken as string | undefined;
  if (!user || !accessToken) throw new Error('استجابة غير متوقعة');
  return { user, token: accessToken };
}

export interface TwoFactorStatus {
  enabled: boolean;
  recoveryCodesRemaining: number;
}

export interface TwoFactorSetupPayload {
  otpauthUrl: string;
  qrDataUrl: string;
  secret: string;
}

export async function fetchTwoFactorStatus(): Promise<TwoFactorStatus> {
  const res = await apiFetch('/api/v1/auth/2fa/status');
  const data = (await res.json().catch(() => ({}))) as Partial<TwoFactorStatus> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'تعذّر جلب حالة التحقق بخطوتين');
  return {
    enabled: Boolean(data.enabled),
    recoveryCodesRemaining: Number(data.recoveryCodesRemaining ?? 0)
  };
}

export async function setupTwoFactor(): Promise<TwoFactorSetupPayload> {
  const res = await apiFetch('/api/v1/auth/2fa/setup', {
    method: 'POST',
    body: JSON.stringify({})
  });
  const data = (await res.json().catch(() => ({}))) as Partial<TwoFactorSetupPayload> & { error?: string };
  if (!res.ok || !data.qrDataUrl || !data.secret || !data.otpauthUrl) {
    throw new Error(data.error ?? 'تعذّر بدء إعداد التحقق بخطوتين');
  }
  return {
    otpauthUrl: data.otpauthUrl,
    qrDataUrl: data.qrDataUrl,
    secret: data.secret
  };
}

export async function enableTwoFactor(code: string): Promise<{ ok: boolean; recoveryCodes: string[] }> {
  const res = await apiFetch('/api/v1/auth/2fa/enable', {
    method: 'POST',
    body: JSON.stringify({ code: code.replace(/\s+/g, '') })
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    recoveryCodes?: string[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? 'رمز التحقق غير صحيح');
  return { ok: Boolean(data.ok), recoveryCodes: data.recoveryCodes ?? [] };
}

export async function disableTwoFactor(password: string): Promise<{ ok: boolean }> {
  const res = await apiFetch('/api/v1/auth/2fa/disable', {
    method: 'POST',
    body: JSON.stringify({ password })
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok) throw new Error(data.error ?? 'كلمة المرور غير صحيحة');
  return { ok: Boolean(data.ok) };
}

export async function registerRemote(payload: RegisterPayload): Promise<RemoteAuthSession> {
  const base = getApiBase();
  if (!base) throw new Error('VITE_API_BASE_URL غير معرّف');

  const body = {
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    phone: payload.phone,
    password: payload.password,
    confirmPassword: payload.confirmPassword,
    stage: payload.stage,
    grade: payload.grade,
    secondaryTrack: payload.stage === 'secondary' ? payload.secondaryTrack : undefined
  };
  const res = await fetch(`${base}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body)
  });
  const raw = await res.text();
  const data = parseJson(raw);
  if (!res.ok) {
    const err = typeof data.error === 'string' ? data.error : 'فشل التسجيل';
    throw new Error(err);
  }
  const user = data.user as User | undefined;
  const accessToken = data.accessToken as string | undefined;
  if (!user || !accessToken) {
    throw new Error('استجابة غير متوقعة من الخادم');
  }
  return {
    user,
    token: accessToken
  };
}

/** يجلب المستخدم الحالي من الخادم — يتطلب جلسة Bearer صالحة */
export async function fetchCurrentUserRemote(): Promise<User | null> {
  if (!getApiBase()) return null;
  try {
    const res = await apiFetch('/api/v1/auth/me');
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: User };
    return data.user ?? null;
  } catch {
    return null;
  }
}
