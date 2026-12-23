import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/lib/audit', () => ({ audit: vi.fn() }));

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

vi.mock('@/services/adminCatalogService', () => ({
  fetchAdminCatalogModel: vi.fn()
}));

vi.mock('@/services/adminSystemService', () => ({
  fetchAdminSnapshot: vi.fn(),
  saveAdminSnapshot: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { fetchAdminCatalogModel } from '@/services/adminCatalogService';
import { fetchAdminSnapshot, saveAdminSnapshot } from '@/services/adminSystemService';
import { useAdminContentStore } from '@/stores/admin/adminContent';
import type { AdminCatalogModel } from '@/types/adminCatalog';

const STORAGE_KEY = 'edunor.admin.content';

const sampleCatalog: AdminCatalogModel = {
  subjects: [{ id: 's1', name: 'Math', slug: 'math', visible: true }],
  courses: [
    {
      id: 'c1',
      subjectId: 's1',
      title: 'Math Course',
      description: '',
      stage: 'primary',
      grade: 'G1',
      instructor: '',
      duration: 0,
      published: true,
      chapters: [
        {
          id: 'ch1',
          title: 'Unit 1',
          order: 0,
          lessons: [
            {
              id: 'l1',
              title: 'Lesson 1',
              description: '',
              duration: 10,
              type: 'video',
              order: 1,
              published: true,
              courseId: 'c1'
            }
          ]
        }
      ]
    }
  ],
  lessons: []
};

describe('adminContent store', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAdminCatalogModel).mockReset();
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
      vi.mocked(fetchAdminCatalogModel).mockResolvedValue(sampleCatalog);

      const store = useAdminContentStore();
      expect(store.subjects).toEqual([]);
      await store.fetchContent();

      expect(fetchAdminCatalogModel).toHaveBeenCalled();
      expect(fetchAdminSnapshot).not.toHaveBeenCalled();
      expect(store.subjects).toHaveLength(1);
      expect(localStorage.getItem(STORAGE_KEY)).toContain('stale');
    });

    it('fetchContent uses catalog-model and maps to flat shape', async () => {
      vi.mocked(fetchAdminCatalogModel).mockResolvedValue(sampleCatalog);
      const store = useAdminContentStore();
      await store.fetchContent();
      expect(store.lessons).toHaveLength(1);
      expect(store.lessons[0]?.subjectId).toBe('s1');
    });

    it('fetch failure sets error and does not save snapshot', async () => {
      vi.mocked(fetchAdminCatalogModel).mockResolvedValue(null);
      const store = useAdminContentStore();
      await store.fetchContent();
      expect(store.error).toBeTruthy();
      expect(saveAdminSnapshot).not.toHaveBeenCalled();
    });

    it('save uses merged full snapshot with courses[]', async () => {
      vi.mocked(fetchAdminCatalogModel).mockResolvedValue(sampleCatalog);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(true);
      const store = useAdminContentStore();
      await store.fetchContent();
      store.updateSubject('s1', { name: 'Updated Math' });
      await vi.waitFor(() => expect(saveAdminSnapshot).toHaveBeenCalled());
      const payload = vi.mocked(saveAdminSnapshot).mock.calls[0]?.[1] as AdminCatalogModel;
      expect(Array.isArray(payload.courses)).toBe(true);
      expect(payload.courses.length).toBeGreaterThan(0);
    });

    it('does not save empty snapshot', async () => {
      vi.mocked(fetchAdminCatalogModel).mockResolvedValue(sampleCatalog);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(true);
      const store = useAdminContentStore();
      await store.fetchContent();
      store.deleteSubject('s1');
      expect(saveAdminSnapshot).not.toHaveBeenCalled();
      expect(store.error).toContain('تم إيقاف الحفظ');
    });

    it('does not write to localStorage on save', async () => {
      vi.mocked(fetchAdminCatalogModel).mockResolvedValue(sampleCatalog);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(true);
      const store = useAdminContentStore();
      await store.fetchContent();
      store.createSubject({ name: 'Test', slug: 'test' });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('uses fixtures and localStorage on fetch', async () => {
      const store = useAdminContentStore();
      await store.fetchContent();
      expect(store.subjects.length).toBeGreaterThan(0);
      expect(fetchAdminCatalogModel).not.toHaveBeenCalled();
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
