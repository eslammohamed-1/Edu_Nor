import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useCurriculumStore } from '@/stores/curriculum';

// Mock getApiBase to avoid real network calls
vi.mock('@/services/http/client', () => ({
  getApiBase: () => '',
  apiFetch: vi.fn(),
  ensureCsrfToken: vi.fn(),
  useRemoteApi: () => false
}));

describe('curriculumStore', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    await useCurriculumStore().hydrateFromApi();
  });

  it('computes correct indexes for O(1) lookups', () => {
    const store = useCurriculumStore();
    const firstSubject = store.stages[0]?.grades[0]?.terms[0]?.subjects[0];
    
    if (firstSubject) {
      expect(store.findSubjectById(firstSubject.id)).toBe(firstSubject);
      
      const firstLesson = firstSubject.lessons[0];
      if (firstLesson) {
        expect(store.findLessonById(firstLesson.id)?.lesson).toBe(firstLesson);
      }
    }
  });

  it('filters subjects by user stage and grade', () => {
    const store = useCurriculumStore();
    // find a stage/grade from our demo catalog
    const stage = store.stages[0];
    const grade = stage?.grades[0];
    
    if (stage && grade) {
      const subjects = store.subjectsForUser({
        id: '1',
        name: 'test',
        email: 'test@a.c',
        role: 'student',
        stage: stage.slug,
        grade: grade.name
      } as any);
      
      // Should return subjects from both terms if no termOrder specified
      expect(subjects.length).toBeGreaterThan(0);
      
      // With term order
      const term1Subjects = store.subjectsForUser({
        id: '1',
        name: 'test',
        email: 'test@a.c',
        role: 'student',
        stage: stage.slug,
        grade: grade.name
      } as any, 1);
      
      expect(term1Subjects.length).toBe(grade.terms[0].subjects.length);
    }
  });

  it('tracks lesson completion state correctly', () => {
    const store = useCurriculumStore();
    const testId = 'test-lesson-id';
    
    expect(store.isLessonComplete(testId)).toBe(false);
    store.markLessonComplete(testId);
    expect(store.isLessonComplete(testId)).toBe(true);
    store.unmarkLessonComplete(testId);
    expect(store.isLessonComplete(testId)).toBe(false);
  });
});
