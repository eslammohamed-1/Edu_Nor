import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/lib/audit', () => ({ audit: vi.fn() }));

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

vi.mock('@/services/adminUsersService', () => ({
  fetchAdminUsers: vi.fn(),
  createAdminUser: vi.fn(),
  patchAdminUser: vi.fn(),
  deleteAdminUser: vi.fn(),
  patchAdminUserRole: vi.fn(),
  patchAdminUserPermissions: vi.fn(),
  patchAdminUserBanned: vi.fn(),
  patchAdminUserPassword: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { fetchAdminUsers } from '@/services/adminUsersService';
import { useAdminUsersStore } from '@/stores/admin/adminUsers';

const STORAGE_KEY = 'edunor.admin.users';

describe('adminUsers store', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAdminUsers).mockReset();
    setActivePinia(createPinia());
  });

  describe('API mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    });

    it('does not read from localStorage on init or fetch', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify([{ id: 'stale', name: 'Stale', email: 's@x.c', role: 'student' }])
      );
      vi.mocked(fetchAdminUsers).mockResolvedValue([
        { id: 'api-1', name: 'API User', email: 'a@x.c', role: 'student', createdAt: '2026-01-01' }
      ]);

      const store = useAdminUsersStore();
      expect(store.users).toEqual([]);
      await store.fetchUsers();

      expect(fetchAdminUsers).toHaveBeenCalled();
      expect(store.users).toHaveLength(1);
      expect(store.users[0]?.id).toBe('api-1');
      expect(localStorage.getItem(STORAGE_KEY)).toContain('stale');
    });

    it('does not write to localStorage on fetch', async () => {
      vi.mocked(fetchAdminUsers).mockResolvedValue([]);
      const store = useAdminUsersStore();
      await store.fetchUsers();
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('exposes error when API fetch fails', async () => {
      vi.mocked(fetchAdminUsers).mockResolvedValue(null);
      const store = useAdminUsersStore();
      await store.fetchUsers();
      expect(store.error).toBeTruthy();
      expect(store.users).toEqual([]);
    });

    it('exposes error when API fetch throws', async () => {
      vi.mocked(fetchAdminUsers).mockRejectedValue(new Error('network'));
      const store = useAdminUsersStore();
      await store.fetchUsers();
      expect(store.error).toBeTruthy();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('uses demo seed and does not call API on fetch', async () => {
      const store = useAdminUsersStore();
      expect(store.users.length).toBeGreaterThan(0);
      await store.fetchUsers();
      expect(fetchAdminUsers).not.toHaveBeenCalled();
      expect(store.users.length).toBeGreaterThan(0);
    });

    it('persists create to localStorage', async () => {
      const store = useAdminUsersStore();
      const before = store.users.length;
      await store.createUser({
        name: 'Demo New',
        email: 'demo-new@test.local',
        role: 'student',
        password: 'password123'
      });
      expect(store.users.length).toBe(before + 1);
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      expect(stored.some((u: { email: string }) => u.email === 'demo-new@test.local')).toBe(true);
    });
  });
});
