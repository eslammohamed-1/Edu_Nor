import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/lib/audit', () => ({ audit: vi.fn() }));

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

vi.mock('@/services/adminSystemService', () => ({
  fetchAdminSnapshot: vi.fn(),
  saveAdminSnapshot: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { fetchAdminSnapshot, saveAdminSnapshot } from '@/services/adminSystemService';
import { useAdminContentStore } from '@/stores/admin/adminContent';

const STORAGE_KEY = 'edunor.admin.content';

describe('adminContent store', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAdminSnapshot).mockReset();
    vi.mocked(saveAdminSnapshot).mockReset();
    setActivePinia(createPinia());
  });

  describe('API mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    });

    it('does not read from localStorage on init or fetch', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ subjects: [{ id: 'stale', name: 'Stale' }], lessons: [] })
      );
      vi.mocked(fetchAdminSnapshot).mockResolvedValue({ subjects: [], lessons: [] });

      const store = useAdminContentStore();
      expect(store.subjects).toEqual([]);
      expect(store.lessons).toEqual([]);
      await store.fetchContent();

      expect(fetchAdminSnapshot).toHaveBeenCalledWith('content');
      expect(localStorage.getItem(STORAGE_KEY)).toContain('stale');
    });

    it('does not write to localStorage on save', async () => {
      vi.mocked(fetchAdminSnapshot).mockResolvedValue({ subjects: [], lessons: [] });
      vi.mocked(saveAdminSnapshot).mockResolvedValue(true);
      const store = useAdminContentStore();
      await store.fetchContent();
      store.createSubject({ name: 'Test', slug: 'test' });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(saveAdminSnapshot).toHaveBeenCalled();
    });

    it('exposes error when snapshot fetch/save fails', async () => {
      vi.mocked(fetchAdminSnapshot).mockResolvedValue(null);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(false);
      const store = useAdminContentStore();
      await store.fetchContent();
      expect(store.error).toBeTruthy();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('uses fixtures and localStorage on fetch', async () => {
      const store = useAdminContentStore();
      expect(store.subjects.length).toBeGreaterThan(0);
      await store.fetchContent();
      expect(fetchAdminSnapshot).not.toHaveBeenCalled();
    });

    it('persists mutations to localStorage', async () => {
      const store = useAdminContentStore();
      const before = store.subjects.length;
      store.createSubject({ name: 'Demo Subject', slug: 'demo-subject' });
      expect(store.subjects.length).toBe(before + 1);
      expect(localStorage.getItem(STORAGE_KEY)).toBeTruthy();
    });
  });
});
