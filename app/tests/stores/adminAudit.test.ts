import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

vi.mock('@/services/adminSystemService', () => ({
  fetchAuditLogs: vi.fn(),
  clearRemoteAuditLogs: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { fetchAuditLogs } from '@/services/adminSystemService';
import { useAdminAuditStore } from '@/stores/admin/adminAudit';

const STORAGE_KEY = 'edunor.admin.audit';

const sampleLog = {
  id: 'log-1',
  actor: { id: 'a1', name: 'Admin', role: 'super_admin' as const },
  action: 'user.create',
  createdAt: '2026-01-01T00:00:00.000Z'
};

describe('adminAudit store', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAuditLogs).mockReset();
    setActivePinia(createPinia());
  });

  describe('API mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    });

    it('does not read stale localStorage on init or fetch', async () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([sampleLog]));
      vi.mocked(fetchAuditLogs).mockResolvedValue([
        {
          ...sampleLog,
          id: 'remote-1',
          action: 'http.patch'
        }
      ]);

      const store = useAdminAuditStore();
      expect(store.logs).toEqual([]);
      await store.fetchLogs();

      expect(fetchAuditLogs).toHaveBeenCalled();
      expect(store.logs).toHaveLength(1);
      expect(store.logs[0]?.id).toBe('remote-1');
    });

    it('does not write to localStorage when log() is called', () => {
      const store = useAdminAuditStore();
      store.log({
        actor: { id: 'u1', name: 'User', role: 'super_admin' },
        action: 'user.update'
      });
      expect(store.logs).toEqual([]);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('exposes error when API fetch fails', async () => {
      vi.mocked(fetchAuditLogs).mockResolvedValue(null);
      const store = useAdminAuditStore();
      await store.fetchLogs();
      expect(store.error).toBeTruthy();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('reads and writes localStorage via log()', () => {
      const store = useAdminAuditStore();
      store.log({
        actor: { id: 'u1', name: 'User', role: 'super_admin' },
        action: 'user.create',
        target: { type: 'user', id: 'x', label: 'Test' }
      });
      expect(store.logs).toHaveLength(1);
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      expect(stored).toHaveLength(1);
      expect(stored[0].action).toBe('user.create');
    });

    it('reloads from localStorage on fetchLogs', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify([{ ...sampleLog, id: 'stored-1' }])
      );
      setActivePinia(createPinia());
      const store = useAdminAuditStore();
      await store.fetchLogs();
      expect(fetchAuditLogs).not.toHaveBeenCalled();
      expect(store.logs[0]?.id).toBe('stored-1');
    });
  });
});
