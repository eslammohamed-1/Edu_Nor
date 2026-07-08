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
import { useAdminQuizzesStore } from '@/stores/admin/adminQuizzes';

const STORAGE_KEY = 'edunor.admin.quizzes';

describe('adminQuizzes store', () => {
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify([{ id: 'stale', title: 'Stale' }]));
      vi.mocked(fetchAdminSnapshot).mockResolvedValue([]);

      const store = useAdminQuizzesStore();
      expect(store.quizzes).toEqual([]);
      await store.fetchQuizzes();

      expect(fetchAdminSnapshot).toHaveBeenCalledWith('quizzes');
      expect(localStorage.getItem(STORAGE_KEY)).toContain('stale');
    });

    it('does not write to localStorage on save', async () => {
      vi.mocked(fetchAdminSnapshot).mockResolvedValue([]);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(true);
      const store = useAdminQuizzesStore();
      await store.fetchQuizzes();
      store.createQuiz({ title: 'API Quiz' });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(saveAdminSnapshot).toHaveBeenCalled();
    });

    it('exposes error when snapshot fetch/save fails', async () => {
      vi.mocked(fetchAdminSnapshot).mockResolvedValue(null);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(false);
      const store = useAdminQuizzesStore();
      await store.fetchQuizzes();
      expect(store.error).toBeTruthy();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('uses fixtures on init and fetch', async () => {
      const store = useAdminQuizzesStore();
      expect(store.quizzes.length).toBeGreaterThan(0);
      await store.fetchQuizzes();
      expect(fetchAdminSnapshot).not.toHaveBeenCalled();
    });

    it('persists mutations to localStorage', () => {
      const store = useAdminQuizzesStore();
      const before = store.quizzes.length;
      store.createQuiz({ title: 'Demo Quiz' });
      expect(store.quizzes.length).toBe(before + 1);
      expect(localStorage.getItem(STORAGE_KEY)).toBeTruthy();
    });
  });
});
