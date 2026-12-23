import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { User } from '@/types/auth';
import * as httpClient from '@/services/http/client';
import { useCurriculumStore } from '@/stores/curriculum';

const COMPLETED_KEY = 'edunor_completed_lessons';

/** معرفات من `fixtures/demo-catalog/generated/curriculum.json` (ابتدائي — الصف الأول — ترم 1 — عربي) */
const PRIMARY_GRADE_1_ID = '666787907527';
const ARABIC_SUBJECT_ID = '759763533625';
const LESSON_1_ID = '638013161698';
const LESSON_2_ID = '997595989429';
const LESSON_3_ID = '772555758918';
const SECTION_1_ID = '187455309796';

async function resetStore() {
  setActivePinia(createPinia());
  const store = useCurriculumStore();
  await store.hydrateFromApi();
  return store;
}

function studentUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    name: 'Student',
    email: 's@example.com',
    role: 'student',
    stage: 'primary',
    grade: 'الصف الأول الابتدائي',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

describe('curriculum store', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetStore();
  });

  it('exposes stages from the bundled catalog', () => {
    const c = useCurriculumStore();
    expect(c.stages.length).toBeGreaterThan(0);
    expect(c.stages.some((s) => s.slug === 'primary')).toBe(true);
  });

  it('filters grades by stage via setStageFilter', () => {
    const c = useCurriculumStore();
    const allCount = c.grades.length;
    const primaryStage = c.findStageBySlug('primary');
    expect(primaryStage).toBeTruthy();
    const primaryGradeIds = new Set(primaryStage!.grades.map((g) => g.id));

    c.setStageFilter('primary');
    const primaryOnly = c.grades;
    expect(primaryOnly.length).toBeGreaterThan(0);
    expect(primaryOnly.length).toBeLessThanOrEqual(allCount);
    expect(primaryOnly.every((g) => primaryGradeIds.has(g.id))).toBe(true);

    c.setStageFilter('all');
    expect(c.grades.length).toBe(allCount);
  });

  it('finds nested entities by id', () => {
    const c = useCurriculumStore();

    const grade = c.findGradeById(PRIMARY_GRADE_1_ID);
    expect(grade?.name).toContain('الأول');

    const lessonWrap = c.findLessonById(LESSON_2_ID);
    expect(lessonWrap?.lesson.title).toContain('الاستماع');

    const sectionWrap = c.findSectionById(SECTION_1_ID);
    expect(sectionWrap?.section.lessonId).toBe(LESSON_1_ID);
    expect(sectionWrap?.lesson.id).toBe(LESSON_1_ID);
  });

  it('returns null for empty ids and missing entities', () => {
    const c = useCurriculumStore();
    expect(c.findLessonById('')).toBeNull();
    expect(c.findLessonById('000000000000')).toBeNull();
    expect(c.findSectionById('')).toBeNull();
  });

  it('computes adjacent lessons within the subject', () => {
    const c = useCurriculumStore();

    expect(c.getAdjacentLessons(LESSON_1_ID)).toEqual({
      prev: null,
      next: c.findLessonById(LESSON_2_ID)?.lesson ?? null
    });

    expect(c.getAdjacentLessons(LESSON_2_ID).prev?.id).toBe(LESSON_1_ID);
    expect(c.getAdjacentLessons(LESSON_2_ID).next?.id).toBe(LESSON_3_ID);
  });

  it('subjectsByGradeAndTerm returns term subjects', () => {
    const c = useCurriculumStore();
    const list = c.subjectsByGradeAndTerm(PRIMARY_GRADE_1_ID, 1);
    expect(list.some((s) => s.id === ARABIC_SUBJECT_ID)).toBe(true);
  });

  it('subjectsForUser maps student stage + grade to term 1 subjects', () => {
    const c = useCurriculumStore();
    const subs = c.subjectsForUser(studentUser());
    expect(subs.some((s) => s.id === ARABIC_SUBJECT_ID)).toBe(true);

    expect(c.subjectsForUser(null)).toEqual([]);
    expect(c.subjectsForUser(studentUser({ grade: undefined }))).toEqual([]);
  });

  it('hydrates completed lessons from localStorage when the store is created', () => {
    localStorage.setItem(COMPLETED_KEY, JSON.stringify([LESSON_1_ID]));
    setActivePinia(createPinia());
    const c = useCurriculumStore();
    expect(c.isLessonComplete(LESSON_1_ID)).toBe(true);
  });

  it('persists lesson completion to localStorage', () => {
    const c = useCurriculumStore();
    expect(c.isLessonComplete(LESSON_1_ID)).toBe(false);

    c.markLessonComplete(LESSON_1_ID);
    expect(c.isLessonComplete(LESSON_1_ID)).toBe(true);

    const raw = localStorage.getItem(COMPLETED_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!)).toContain(LESSON_1_ID);

    c.unmarkLessonComplete(LESSON_1_ID);
    expect(c.isLessonComplete(LESSON_1_ID)).toBe(false);
  });

  it('subjectProgress reflects completed fraction', () => {
    const c = useCurriculumStore();
    const subj = c.findSubjectById(ARABIC_SUBJECT_ID);
    expect(subj).toBeTruthy();
    const total = subj!.lessons.length;
    expect(total).toBeGreaterThan(0);

    c.markLessonComplete(LESSON_1_ID);
    const expected = Math.round((1 / total) * 100);
    expect(c.subjectProgress(ARABIC_SUBJECT_ID)).toBe(expected);
  });

  it('mergeCompletedFromServer union with local set', () => {
    const c = useCurriculumStore();
    c.mergeCompletedFromServer([LESSON_2_ID, LESSON_3_ID]);
    expect(c.isLessonComplete(LESSON_2_ID)).toBe(true);
    expect(c.isLessonComplete(LESSON_3_ID)).toBe(true);
  });

  it('applyUserCurriculumContext sets filter for students only', () => {
    const c = useCurriculumStore();
    c.setStageFilter('all');
    c.applyUserCurriculumContext(studentUser());
    expect(c.stageFilter).toBe('primary');
    expect(c.currentUser?.id).toBe('u1');

    c.applyUserCurriculumContext(
      studentUser({ role: 'admin', stage: 'primary' })
    );
    expect(c.stageFilter).toBe('primary');

    c.setStageFilter('all');
    c.applyUserCurriculumContext(
      studentUser({ role: 'admin', stage: 'primary' })
    );
    expect(c.stageFilter).toBe('all');

    c.applyUserCurriculumContext(null);
    expect(c.stageFilter).toBe('all');
    expect(c.currentUser).toBeNull();
  });

  it('setSearch updates search query ref', () => {
    const c = useCurriculumStore();
    c.setSearch('  عربي  ');
    expect(c.searchQuery).toBe('  عربي  ');
  });

  it('total counts aggregate lessons and subjects', () => {
    const c = useCurriculumStore();
    expect(c.totalSubjects).toBeGreaterThan(0);
    expect(c.totalLessons).toBeGreaterThan(c.totalSubjects);
  });

  it('hydrates from /api/v1/catalog/active without writing bloated localStorage cache', async () => {
    localStorage.setItem('edunor_catalog_cache', '{"stale":true}');
    localStorage.setItem('edunor_catalog_cache_time', '12345');

    vi.spyOn(httpClient, 'getApiBase').mockReturnValue('http://localhost:3001');
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            config: {
              activeGrades: [{ stage: 'secondary', grade: 'الصف الثالث الثانوي' }],
              questionBankOnlyMode: true
            },
            stages: [
              {
                id: 'stage_secondary',
                name: 'ثانوي',
                slug: 'secondary',
                order: 3,
                grades: []
              }
            ],
            questionCounts: {
              total: 25,
              bySubject: { s1: 25 },
              byChapter: {},
              byLesson: {}
            }
          })
        } as Response)
      )
    );

    const c = useCurriculumStore();
    await c.hydrateFromApi();

    expect(c.stages).toHaveLength(1);
    expect(c.activeGradesConfig?.activeGrades).toHaveLength(1);
    expect(c.questionCounts.total).toBe(25);
    expect(localStorage.getItem('edunor_catalog_cache')).toBeNull();
    expect(localStorage.getItem('edunor_catalog_cache_time')).toBeNull();
  });

  describe('with a server: only content that has questions is shown', () => {
    const G1 = 'الصف الأول الابتدائي';
    const G2 = 'الصف الثاني الابتدائي';
    const lesson = (id: string, questionCount: number, extra = {}) => ({
      id, subjectId: 'arabic', chapterId: `ch-${id}`, title: id, description: '', duration: 10,
      type: 'reading', content: '', order: 1, sessionType: 'Regular', sections: [], questionCount, ...extra
    });
    const subject = (id: string, questionCount: number, lessons: unknown[] = []) => ({
      id, termId: '', name: id, slug: id, icon: 'BookOpen', color: '#000', order: 1, questionCount, units: [], lessons
    });
    const term = (id: string, order: number, subjects: unknown[]) => ({
      id, gradeId: '', name: id, order, subjects
    });

    async function load(response: () => Promise<unknown>) {
      setActivePinia(createPinia());
      vi.spyOn(httpClient, 'getApiBase').mockReturnValue('http://localhost:3001');
      vi.stubGlobal('fetch', vi.fn(response));
      const store = useCurriculumStore();
      await store.hydrateFromApi();
      return store;
    }

    const catalog = async () => ({
      ok: true,
      json: async () => ({
        config: { activeGrades: [], questionBankOnlyMode: true },
        questionCounts: { total: 0, bySubject: {}, byChapter: {}, byLesson: {} },
        stages: [
          {
            id: 's1', name: 'ابتدائي', slug: 'primary', order: 1,
            grades: [
              {
                id: 'g1', stageId: 's1', name: G1, order: 1,
                terms: [
                  term('g1t1', 1, [
                    subject('arabic', 3, [lesson('a1', 3), lesson('a2', 0)]),
                    subject('math', 0, [lesson('m1', 0)])
                  ]),
                  term('g1t2', 2, [
                    subject('arabic', 2, [lesson('a3', 2)]),
                    subject('science', 0, [lesson('c1', 0, { hasQuiz: true })])
                  ])
                ]
              },
              {
                id: 'g2', stageId: 's1', name: G2, order: 2,
                terms: [term('g2t1', 1, [subject('arabic', 0, [lesson('b1', 0)])])]
              }
            ]
          },
          { id: 's2', name: 'إعدادي', slug: 'prep', order: 2, grades: [] }
        ]
      })
    });

    it('hides empty lessons, subjects, grades and stages but keeps them for the admin', async () => {
      const c = await load(catalog);
      expect(c.visibleStages.map((s) => s.slug)).toEqual(['primary']);
      expect(c.visibleStages[0]!.grades.map((g) => g.id)).toEqual(['g1']);
      const mine = c.subjectsForUser(studentUser());
      expect(mine.map((s) => s.id)).toEqual(['arabic', 'science']);
      expect(mine[0]).toMatchObject({ questionCount: 5 });
      expect(mine[0]!.lessons.map((l) => l.id)).toEqual(['a1', 'a3']);
      expect(c.siblingLessons('a2').map((l) => l.id)).toEqual(['a1', 'a2']);
      expect(c.stages).toHaveLength(2);
      expect(c.findSubjectById('math')).toBeTruthy();
    });

    it("opens a shared subject in the student's own grade, not another one", async () => {
      const c = await load(catalog);
      const find = (where: Parameters<typeof c.findVisibleSubject>[1]) =>
        c.findVisibleSubject('arabic', where)?.lessons.map((l) => l.id);
      expect(find({ user: studentUser() })).toEqual(['a1', 'a3']);
      expect(find({ termId: 'g1t2' })).toEqual(['a3']);
      expect(find({ gradeId: 'g1' })).toEqual(['a1', 'a3']);
      expect(find({ user: studentUser({ grade: G2 }) })).toBeUndefined();
      expect(c.practiceSubjects(studentUser({ grade: G2 }))).toEqual([]);
    });

    it('shows nothing, not the sample catalogue, when loading fails', async () => {
      const c = await load(() => Promise.reject(new Error('offline')));
      expect(c.stages).toEqual([]);
      expect(c.loadFailed).toBe(true);
      expect(c.isLoading).toBe(false);
    });
  });
});
