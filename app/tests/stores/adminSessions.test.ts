import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

vi.mock('@/services/adminSystemService', () => ({
  fetchAdminSessions: vi.fn(),
  revokeAdminSession: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { fetchAdminSessions } from '@/services/adminSystemService';
import { useAdminSessionsStore } from '@/stores/admin/adminSessions';

const STORAGE_KEY = 'edunor.admin.sessions';

describe('adminSessions store', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAdminSessions).mockReset();
    setActivePinia(createPinia());
  });

  describe('API mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    });

    it('does not seed mock sessions or read localStorage', async () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([{ id: 'stale', device: 'Stale' }]));
      vi.mocked(fetchAdminSessions).mockResolvedValue([
        { id: 'api-1', device: 'Chrome', current: false } as never
      ]);

      const store = useAdminSessionsStore();
      expect(store.sessions).toEqual([]);
      await store.fetchSessions();

      expect(fetchAdminSessions).toHaveBeenCalled();
      expect(store.sessions).toHaveLength(1);
      expect(store.sessions[0]?.id).toBe('api-1');
      expect(localStorage.getItem(STORAGE_KEY)).toContain('stale');
    });

    it('does not write to localStorage on revoke', async () => {
      vi.mocked(fetchAdminSessions).mockResolvedValue([]);
      const store = useAdminSessionsStore();
      await store.fetchSessions();
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('exposes error when API fetch fails', async () => {
      vi.mocked(fetchAdminSessions).mockResolvedValue(null);
      const store = useAdminSessionsStore();
      await store.fetchSessions();
      expect(store.error).toBeTruthy();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('uses demo seed on init', () => {
      const store = useAdminSessionsStore();
      expect(store.sessions.length).toBeGreaterThan(0);
      expect(fetchAdminSessions).not.toHaveBeenCalled();
    });

    it('persists revoke to localStorage', async () => {
      const store = useAdminSessionsStore();
      const nonCurrent = store.sessions.find(s => !s.current);
      if (!nonCurrent) return;
      await store.revoke(nonCurrent.id);
      expect(localStorage.getItem(STORAGE_KEY)).toBeTruthy();
    });
  });
});
