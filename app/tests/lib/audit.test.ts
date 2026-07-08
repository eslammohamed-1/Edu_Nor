import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { audit } from '@/lib/audit';
import { useAdminAuditStore } from '@/stores/admin/adminAudit';
import { useAuthStore } from '@/stores/auth';

describe('audit helper', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it('does not write local audit entries in API mode', () => {
    vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    const auth = useAuthStore();
    auth.user = {
      id: 'u1',
      name: 'Admin',
      email: 'a@x.c',
      role: 'super_admin'
    };
    const auditStore = useAdminAuditStore();

    audit('user.create', { type: 'user', id: 'x', label: 'Test' });

    expect(auditStore.logs).toEqual([]);
    expect(localStorage.getItem('edunor.admin.audit')).toBeNull();
  });

  it('writes local audit entries in demo mode', () => {
    vi.mocked(getApiBase).mockReturnValue(null);
    const auth = useAuthStore();
    auth.user = {
      id: 'u1',
      name: 'Admin',
      email: 'a@x.c',
      role: 'super_admin'
    };
    const auditStore = useAdminAuditStore();

    audit('user.create', { type: 'user', id: 'x', label: 'Test' });

    expect(auditStore.logs).toHaveLength(1);
    expect(localStorage.getItem('edunor.admin.audit')).toBeTruthy();
  });
});
