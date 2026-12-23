import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type {
  ActiveGradesConfig,
  GradeInfo,
  LessonInfo,
  QuestionCountsSummary,
  SectionInfo,
  Stage,
  StageInfo,
  SubjectInfo,
  TermInfo
} from '@/types/course';
import type { User } from '@/types/auth';
import { fetchActiveCatalog } from '@/services/catalogService';
import { getApiBase } from '@/services/http/client';

const COMPLETED_KEY = 'edunor_completed_lessons';
const LEGACY_CATALOG_CACHE_KEY = 'edunor_catalog_cache';
const LEGACY_CATALOG_CACHE_TIME_KEY = 'edunor_catalog_cache_time';

function loadCompleted(): Set<string> {
  try {
    const raw = localStorage.getItem(COMPLETED_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function persistCompleted(set: Set<string>) {
  localStorage.setItem(COMPLETED_KEY, JSON.stringify([...set]));
}

function clearLegacyCatalogCache() {
  try {
    localStorage.removeItem(LEGACY_CATALOG_CACHE_KEY);
    localStorage.removeItem(LEGACY_CATALOG_CACHE_TIME_KEY);
  } catch {
    /* ignore storage errors */
  }
}

function lessonHasQuestions(lesson: LessonInfo): boolean {
  return (lesson.questionCount ?? 0) > 0 || lesson.hasQuiz === true;
}

export const useCurriculumStore = defineStore('curriculum', () => {
  // ── State ──
  const stagesCatalog = ref<StageInfo[]>([]);
  const activeGradesConfig = ref<ActiveGradesConfig | null>(null);
  const questionCounts = ref<QuestionCountsSummary>({
    total: 0,
    bySubject: {},
    byChapter: {},
    byLesson: {}
  });
  const stageFilter = ref<Stage | 'all'>('all');
  const searchQuery = ref('');
  const completedLessons = ref<Set<string>>(loadCompleted());
  const currentUser = ref<User | null>(null);
  const isLoading = ref(true);
  /** تعذّر تحميل الكتالوج من الخادم */
  const loadFailed = ref(false);
  /** أعداد الأسئلة وصلت من الخادم، فيمكن إخفاء ما ليس فيه أسئلة */
  const countsFromServer = ref(false);

  async function loadFallbackCatalog(): Promise<void> {
    const mod = await import('@/fixtures/demo-catalog/generated/curriculum.json');
    const data = mod.default as { stages: StageInfo[] };
    stagesCatalog.value = data.stages;
  }

  // ── Sync ──
  async function hydrateFromApi(
    params?: { stage?: string; grade?: string },
    options?: { fresh?: boolean }
  ): Promise<void> {
    clearLegacyCatalogCache();
    isLoading.value = true;

    try {
      if (getApiBase()) {
        // مع خادم حقيقي لا نعرض كتالوج العرض التوضيحي أبداً، حتى عند فشل التحميل
        const active = await fetchActiveCatalog(params, options);
        loadFailed.value = !active || !Array.isArray(active.stages);
        if (!active || loadFailed.value) return;
        stagesCatalog.value = active.stages;
        activeGradesConfig.value = active.config;
        questionCounts.value = active.questionCounts ?? {
          total: 0,
          bySubject: {},
          byChapter: {},
          byLesson: {}
        };
        countsFromServer.value = true;
        return;
      }

      await loadFallbackCatalog();
    } catch {
      /* يبقى ما كان معروضاً */
    } finally {
      isLoading.value = false;
    }
  }

  // ── ما يراه الطالب: فقط ما فيه أسئلة ──
  /** كل المنهج (للأدمن والبحث بالمعرّف)؛ صفحات الطالب تستخدم `visibleStages`. */
  const visibleStages = computed<StageInfo[]>(() => {
    if (!countsFromServer.value) return stagesCatalog.value;
    return stagesCatalog.value
      .map((stage) => ({
        ...stage,
        grades: stage.grades
          .map((grade) => ({
            ...grade,
            terms: grade.terms
              .map((term) => ({
                ...term,
                subjects: term.subjects
                  .map((s) => ({ ...s, lessons: s.lessons.filter(lessonHasQuestions) }))
                  .filter((s) => (s.questionCount ?? 0) > 0 || s.lessons.length > 0)
              }))
              .filter((term) => term.subjects.length > 0)
          }))
          .filter((grade) => grade.terms.length > 0)
      }))
      .filter((stage) => stage.grades.length > 0);
  });

  /** المادة المكررة (في ترمين أو أكثر من صف) تظهر مرة واحدة بكل دروسها. */
  function mergeSubjects(list: SubjectInfo[]): SubjectInfo[] {
    const byId = new Map<string, SubjectInfo>();
    for (const s of list) {
      const prev = byId.get(s.id);
      byId.set(
        s.id,
        prev
          ? {
              ...prev,
              questionCount: (prev.questionCount ?? 0) + (s.questionCount ?? 0),
              units: [...(prev.units ?? []), ...(s.units ?? [])],
              lessons: [...prev.lessons, ...s.lessons]
            }
          : s
      );
    }
    return [...byId.values()];
  }

  function subjectsOfGrade(grade: GradeInfo | undefined): SubjectInfo[] {
    return mergeSubjects(grade?.terms.flatMap((t) => t.subjects) ?? []);
  }

  /** المواد التي يمكن التدرّب عليها: مواد صف الطالب، أو كل المواد لغير الطالب. */
  function practiceSubjects(user: User | null): SubjectInfo[] {
    if (user?.role === 'student' && user.stage && user.grade) return subjectsForUser(user);
    return mergeSubjects(
      visibleStages.value.flatMap((s) => s.grades.flatMap((g) => g.terms.flatMap((t) => t.subjects)))
    );
  }

  /**
   * المادة كما تُعرض في صفحتها. معرّف المادة مشترك بين الصفوف، فيُحدَّد مكانها من
   * الرابط (ترم أو صف)، ثم من صف الطالب، ثم أول صف فيه المادة.
   */
  function findVisibleSubject(
    subjectId: string,
    where: { termId?: string; gradeId?: string; user?: User | null } = {}
  ): SubjectInfo | undefined {
    const pick = (list: SubjectInfo[] = []) => list.find((s) => s.id === subjectId);
    const allGrades = visibleStages.value.flatMap((s) => s.grades);
    const { termId, gradeId, user } = where;
    if (termId) {
      return pick(allGrades.flatMap((g) => g.terms).find((t) => t.id === termId)?.subjects);
    }
    if (gradeId) return pick(subjectsOfGrade(allGrades.find((g) => g.id === gradeId)));
    if (user?.role === 'student' && user.stage && user.grade) return pick(subjectsForUser(user));
    for (const g of allGrades) {
      const found = pick(subjectsOfGrade(g));
      if (found) return found;
    }
    return undefined;
  }

  // ── Computed: المراحل ──
  const stages = computed(() => stagesCatalog.value);

  // ── Computed: الصفوف (مفلترة حسب المرحلة) ──
  const grades = computed(() => {
    const allGrades: GradeInfo[] = [];
    for (const stage of stagesCatalog.value) {
      if (stageFilter.value !== 'all' && stage.slug !== stageFilter.value) continue;
      allGrades.push(...stage.grades);
    }
    return allGrades;
  });

  // ── Find helpers ──
  function findStageBySlug(slug: Stage): StageInfo | undefined {
    return stagesCatalog.value.find((s) => s.slug === slug);
  }

  function findStageById(id: string): StageInfo | undefined {
    return stagesCatalog.value.find((s) => s.id === id);
  }

  function findGradeById(gradeId: string): GradeInfo | undefined {
    for (const stage of stagesCatalog.value) {
      const g = stage.grades.find((g) => g.id === gradeId);
      if (g) return g;
    }
    return undefined;
  }

  function findTermById(termId: string): TermInfo | undefined {
    for (const stage of stagesCatalog.value) {
      for (const grade of stage.grades) {
        const t = grade.terms.find((t) => t.id === termId);
        if (t) return t;
      }
    }
    return undefined;
  }

  function findSubjectById(subjectId: string): SubjectInfo | undefined {
    return subjectIndex.value.get(subjectId);
  }

  function findLessonById(lessonId: string): {
    lesson: LessonInfo;
    subject: SubjectInfo;
    term: TermInfo;
    grade: GradeInfo;
    stage: StageInfo;
  } | null {
    if (!lessonId) return null;
    return lessonIndex.value.get(lessonId) ?? null;
  }

  function findSectionById(sectionId: string): {
    section: SectionInfo;
    lesson: LessonInfo;
    subject: SubjectInfo;
  } | null {
    if (!sectionId) return null;
    return sectionIndex.value.get(sectionId) ?? null;
  }

  // ── المواد حسب الصف والترم ──
  function subjectsByGradeAndTerm(gradeId: string, termOrder: number): SubjectInfo[] {
    const grade = findGradeById(gradeId);
    if (!grade) return [];
    const term = grade.terms.find((t) => t.order === termOrder);
    return term?.subjects ?? [];
  }

  // ── فهارس سريعة (O(1) بدلاً من O(n⁵)) ──
  const lessonIndex = computed(() => {
    const map = new Map<
      string,
      {
        lesson: LessonInfo;
        subject: SubjectInfo;
        term: TermInfo;
        grade: GradeInfo;
        stage: StageInfo;
      }
    >();
    for (const stage of stagesCatalog.value) {
      for (const grade of stage.grades) {
        for (const term of grade.terms) {
          for (const subject of term.subjects) {
            for (const lesson of subject.lessons) {
              map.set(lesson.id, { lesson, subject, term, grade, stage });
            }
          }
        }
      }
    }
    return map;
  });

  const subjectIndex = computed(() => {
    const map = new Map<string, SubjectInfo>();
    for (const stage of stagesCatalog.value) {
      for (const grade of stage.grades) {
        for (const term of grade.terms) {
          for (const subject of term.subjects) {
            map.set(subject.id, subject);
          }
        }
      }
    }
    return map;
  });

  const sectionIndex = computed(() => {
    const map = new Map<
      string,
      { section: SectionInfo; lesson: LessonInfo; subject: SubjectInfo }
    >();
    for (const stage of stagesCatalog.value) {
      for (const grade of stage.grades) {
        for (const term of grade.terms) {
          for (const subject of term.subjects) {
            for (const lesson of subject.lessons) {
              for (const section of lesson.sections) {
                map.set(section.id, { section, lesson, subject });
              }
            }
          }
        }
      }
    }
    return map;
  });

  // ── المواد حسب المستخدم (الصف + المسار) ──
  function subjectsForUser(user: User | null, termOrder?: number): SubjectInfo[] {
    if (!user?.stage || !user?.grade) return [];
    const stage = visibleStages.value.find((s) => s.slug === user.stage);
    const grade = stage?.grades.find((g) => g.name === user.grade);
    if (!grade) return [];
    if (termOrder != null) {
      const term = grade.terms.find((t) => t.order === termOrder);
      return term?.subjects ?? [];
    }
    return subjectsOfGrade(grade);
  }

  // ── Navigation ──
  /** دروس المادة التي فيها أسئلة، ومعها الدرس المفتوح نفسه. */
  function siblingLessons(lessonId: string): LessonInfo[] {
    const lessons = findLessonById(lessonId)?.subject.lessons ?? [];
    if (!countsFromServer.value) return lessons;
    return lessons.filter((l) => l.id === lessonId || lessonHasQuestions(l));
  }

  function getAdjacentLessons(lessonId: string): {
    prev: LessonInfo | null;
    next: LessonInfo | null;
  } {
    const found = findLessonById(lessonId);
    if (!found) return { prev: null, next: null };
    // الدرس الحالي يبقى في القائمة حتى لو فُتح برابط مباشر وليس فيه أسئلة
    const lessons = siblingLessons(lessonId);
    const idx = lessons.findIndex((l) => l.id === lessonId);
    return {
      prev: idx > 0 ? (lessons[idx - 1] ?? null) : null,
      next: idx < lessons.length - 1 ? (lessons[idx + 1] ?? null) : null
    };
  }

  // ── Progress ──
  function markLessonComplete(lessonId: string) {
    completedLessons.value.add(lessonId);
    persistCompleted(completedLessons.value);
  }

  function unmarkLessonComplete(lessonId: string) {
    completedLessons.value.delete(lessonId);
    persistCompleted(completedLessons.value);
  }

  function isLessonComplete(lessonId: string) {
    return completedLessons.value.has(lessonId);
  }

  function subjectProgress(subjectId: string): number {
    const subj = findSubjectById(subjectId);
    if (!subj || subj.lessons.length === 0) return 0;
    const done = subj.lessons.filter((l) => completedLessons.value.has(l.id)).length;
    return Math.round((done / subj.lessons.length) * 100);
  }

  /** يدمج أسماء دروس مُكمَلة من الخادم مع المجموعة المحلية (U5). */
  function mergeCompletedFromServer(lessonIds: string[]) {
    let changed = false;
    for (const id of lessonIds) {
      if (!completedLessons.value.has(id)) {
        completedLessons.value.add(id);
        changed = true;
      }
    }
    if (changed) persistCompleted(completedLessons.value);
  }

  // ── Filters ──
  function setStageFilter(stage: Stage | 'all') {
    stageFilter.value = stage;
  }

  function setSearch(q: string) {
    searchQuery.value = q;
  }

  function applyUserCurriculumContext(user: User | null) {
    currentUser.value = user;
    if (user === null) {
      stageFilter.value = 'all';
      return;
    }
    if (user.role === 'student' && user.stage) {
      stageFilter.value = user.stage;
    }
  }

  // ── Stats ──
  const totalSubjects = computed(() => {
    let count = 0;
    for (const stage of stagesCatalog.value) {
      for (const grade of stage.grades) {
        for (const term of grade.terms) {
          count += term.subjects.length;
        }
      }
    }
    return count;
  });

  const totalLessons = computed(() => {
    let count = 0;
    for (const stage of stagesCatalog.value) {
      for (const grade of stage.grades) {
        for (const term of grade.terms) {
          for (const subj of term.subjects) {
            count += subj.lessons.length;
          }
        }
      }
    }
    return count;
  });

  return {
    // State
    stagesCatalog,
    activeGradesConfig,
    questionCounts,
    stageFilter,
    searchQuery,
    completedLessons,
    currentUser,
    isLoading,
    loadFailed,

    // Sync
    hydrateFromApi,
    loadFallbackCatalog,

    // Computed
    stages,
    visibleStages,
    grades,
    totalSubjects,
    totalLessons,

    // Finders
    findStageBySlug,
    findStageById,
    findGradeById,
    findTermById,
    findSubjectById,
    findLessonById,
    findSectionById,

    // Queries
    subjectsByGradeAndTerm,
    subjectsForUser,
    subjectsOfGrade,
    practiceSubjects,
    findVisibleSubject,
    siblingLessons,
    getAdjacentLessons,

    // Progress
    markLessonComplete,
    unmarkLessonComplete,
    isLessonComplete,
    subjectProgress,
    mergeCompletedFromServer,

    // Filters
    setStageFilter,
    setSearch,
    applyUserCurriculumContext
  };
});
