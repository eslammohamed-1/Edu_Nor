import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type {
  StageInfo,
  GradeInfo,
  TermInfo,
  SubjectInfo,
  LessonInfo,
  SectionInfo,
  Stage,
} from '@/types/course';
import type { User } from '@/types/auth';
import curriculumData from '@/fixtures/demo-catalog/generated/curriculum.json';
import { apiFetch, getApiBase } from '@/services/http/client';

const COMPLETED_KEY = 'edunor_completed_lessons';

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

export const useCurriculumStore = defineStore('curriculum', () => {
  // ── State ──
  const stagesCatalog = ref<StageInfo[]>(curriculumData.stages as StageInfo[]);
  const stageFilter = ref<Stage | 'all'>('all');
  const searchQuery = ref('');
  const completedLessons = ref<Set<string>>(loadCompleted());
  const currentUser = ref<User | null>(null);
  const isLoading = ref(true);

  // ── Sync ──
  async function hydrateFromApi() {
    if (!getApiBase()) {
      isLoading.value = false;
      return;
    }
    
    // Check localStorage cache first
    const cached = localStorage.getItem('edunor_catalog_cache');
    const cachedTime = localStorage.getItem('edunor_catalog_cache_time');
    const now = Date.now();
    
    if (cached && cachedTime && (now - parseInt(cachedTime)) < 3600000) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed.stages) {
          stagesCatalog.value = parsed.stages;
          isLoading.value = false;
          return; // Cache is fresh
        }
      } catch {
        /* invalid cache */
      }
    }

    try {
      const res = await apiFetch('/api/v1/catalog');
      if (res.ok) {
        const data = await res.json();
        // Backend returns { subjects, courses } flat lists
        if (data && data.subjects && data.courses) {
          const mappedStages = mapCatalogToStages(data.subjects, data.courses);
          stagesCatalog.value = mappedStages;
          localStorage.setItem('edunor_catalog_cache', JSON.stringify({ stages: mappedStages }));
          localStorage.setItem('edunor_catalog_cache_time', now.toString());
        }
      }
    } catch {
      /* Fallback to local JSON */
    } finally {
      isLoading.value = false;
    }
  }

  // ── Helper Mapper ──
  /**
   * تحويل البيانات المسطحة من قاعدة البيانات إلى شجرة متداخلة (Stages -> Grades -> Terms -> Subjects -> Lessons)
   * وهذا يحل مشكلة التعارض في الـ Schema (المشكلة #6) بدون الحاجة لعمل Migration معقد للبيانات.
   */
  function mapCatalogToStages(subjects: any[], courses: any[]): StageInfo[] {
    // استخدم المنهج المدمج المحلي كقالب لتجنب بناء الشجرة من الصفر
    const baseStages = JSON.parse(JSON.stringify(curriculumData.stages)) as StageInfo[];
    
    // فلترة أو تجميع المواد والدروس من الكورسات
    for (const stage of baseStages) {
      for (const grade of stage.grades) {
        for (const term of grade.terms) {
          // فلترة الكورسات المطابقة للمرحلة والصف والترم
          const matchedCourses = courses.filter(c => 
            c.stage === stage.slug && 
            c.grade === grade.name && 
            (c.term == null || c.term === term.order)
          );

          const termSubjects: SubjectInfo[] = [];
          for (const course of matchedCourses) {
            const subjectData = subjects.find(s => s.id === course.subjectId);
            if (!subjectData) continue;

            const flatLessons: LessonInfo[] = [];
            for (const chapter of course.chapters || []) {
              for (const lesson of chapter.lessons || []) {
                flatLessons.push({
                  id: lesson.id,
                  subjectId: subjectData.id,
                  title: lesson.title,
                  description: lesson.description || '',
                  duration: lesson.duration || 0,
                  type: lesson.type || 'video',
                  videoUrl: lesson.videoUrl || null,
                  content: lesson.content || '',
                  order: lesson.order,
                  unitTitle: chapter.title,
                  sessionType: 'Regular',
                  sections: [] // Simplified for now
                });
              }
            }

            termSubjects.push({
              id: subjectData.id,
              termId: term.id,
              name: subjectData.name,
              slug: subjectData.slug,
              icon: subjectData.icon || 'BookOpen',
              color: subjectData.color || '#1E3A5F',
              order: termSubjects.length + 1,
              lessons: flatLessons.sort((a, b) => a.order - b.order)
            });
          }
          term.subjects = termSubjects;
        }
      }
    }
    return baseStages;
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
    const map = new Map<string, { lesson: LessonInfo; subject: SubjectInfo; term: TermInfo; grade: GradeInfo; stage: StageInfo }>();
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
    const map = new Map<string, { section: SectionInfo; lesson: LessonInfo; subject: SubjectInfo }>();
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
    const stage = findStageBySlug(user.stage);
    if (!stage) return [];
    const grade = stage.grades.find((g) => g.name === user.grade);
    if (!grade) return [];
    // لو تم تحديد ترم معين، أرجع مواده فقط
    if (termOrder != null) {
      const term = grade.terms.find((t) => t.order === termOrder);
      return term?.subjects ?? [];
    }
    // بدون تحديد ترم → أرجع مواد كل الترمات
    return grade.terms.flatMap((t) => t.subjects);
  }

  // ── Navigation ──
  function getAdjacentLessons(lessonId: string): {
    prev: LessonInfo | null;
    next: LessonInfo | null;
  } {
    const found = findLessonById(lessonId);
    if (!found) return { prev: null, next: null };
    const lessons = found.subject.lessons;
    const idx = lessons.findIndex((l) => l.id === lessonId);
    return {
      prev: idx > 0 ? (lessons[idx - 1] ?? null) : null,
      next: idx < lessons.length - 1 ? (lessons[idx + 1] ?? null) : null,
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
    stageFilter,
    searchQuery,
    completedLessons,
    currentUser,
    isLoading,

    // Sync
    hydrateFromApi,

    // Computed
    stages,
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
    applyUserCurriculumContext,
  };
});
