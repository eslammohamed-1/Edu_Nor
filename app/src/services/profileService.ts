import type { User } from '@/types/auth';
import { apiFetch } from '@/services/http/client';

export async function patchMyProfile(body: {
  name?: string;
  phone?: string;
  grade?: string;
}): Promise<User> {
  const res = await apiFetch('/api/v1/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'فشل تحديث الملف الشخصي');
  }
  const data = (await res.json()) as { user: User };
  return data.user;
}

export async function changeMyPassword(body: {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}): Promise<void> {
  const res = await apiFetch('/api/v1/me/change-password', {
    method: 'POST',
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'فشل تغيير كلمة المرور');
  }
}
