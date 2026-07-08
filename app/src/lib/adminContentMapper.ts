import type { SessionType } from '@/types/course';
import type {
  AdminCatalogModel,
  CatalogChapterSnap,
  CatalogCourseSnap,
  CatalogLessonSnap,
  CatalogSubjectSnap
} from '@/types/adminCatalog';

/** Flat admin UI shape (matches adminContent store). */
export interface FlatAdminLesson {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  duration: number;
  type: string;
  videoUrl?: string | null;
  content: string;
  order: number;
  unitTitle?: string | null;
  sessionType: SessionType;
  sections: [];
  published?: boolean;
}

export interface FlatAdminSubject {
  id: string;
  termId: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  order: number;
  lessons: FlatAdminLesson[];
  visible?: boolean;
}

export interface FlatAdminContent {
  subjects: FlatAdminSubject[];
  lessons: FlatAdminLesson[];
}

const DEFAULT_SESSION: SessionType = 'Regular';

function safeArray<T>(value: T[] | undefined | null): T[] {
  return Array.isArray(value) ? value : [];
}

function lessonFromSnap(l: CatalogLessonSnap, subjectId: string): FlatAdminLesson {
  return {
    id: l.id,
    subjectId,
    title: l.title,
    description: l.description ?? '',
    duration: l.duration ?? 0,
    type: l.type ?? 'reading',
    videoUrl: l.videoUrl ?? null,
    content: l.content ?? '',
    order: l.order ?? 0,
    unitTitle: null,
    sessionType: DEFAULT_SESSION,
    sections: [],
    published: l.published
  };
}

function subjectFromSnap(
  s: CatalogSubjectSnap,
  nestedLessons: FlatAdminLesson[],
  order: number
): FlatAdminSubject {
  return {
    id: s.id,
    termId: '',
    name: s.name,
    slug: s.slug,
    icon: s.icon ?? 'BookOpen',
    color: s.color ?? '#1E3A5F',
    order,
    lessons: nestedLessons.filter((l) => l.subjectId === s.id),
    visible: s.visible !== false
  };
}

/** Map backend catalog-model → flat adminContent UI shape. */
export function catalogModelToFlatAdmin(catalog: AdminCatalogModel | null | undefined): FlatAdminContent {
  if (!catalog) return { subjects: [], lessons: [] };

  const flatLessons: FlatAdminLesson[] = [];
  const courses = safeArray(catalog.courses);

  for (const course of courses) {
    const chapters = safeArray(course.chapters);
    for (const chapter of chapters) {
      for (const lesson of safeArray(chapter.lessons)) {
        flatLessons.push(lessonFromSnap(lesson, course.subjectId));
      }
    }
  }

  // Include denormalized flat lessons if present and not already mapped
  const seen = new Set(flatLessons.map((l) => l.id));
  for (const l of safeArray(catalog.lessons)) {
    if (seen.has(l.id)) continue;
    const subjectId =
      courses.find((c) => c.id === l.courseId)?.subjectId ??
      courses[0]?.subjectId ??
      '';
    if (!subjectId) continue;
    flatLessons.push(lessonFromSnap(l, subjectId));
    seen.add(l.id);
  }

  const subjects = safeArray(catalog.subjects).map((s, idx) =>
    subjectFromSnap(s, flatLessons, idx + 1)
  );

  return { subjects, lessons: flatLessons };
}

function deepCloneCatalog(catalog: AdminCatalogModel): AdminCatalogModel {
  return JSON.parse(JSON.stringify(catalog)) as AdminCatalogModel;
}

function flattenNestedLessons(courses: CatalogCourseSnap[]): CatalogLessonSnap[] {
  const out: CatalogLessonSnap[] = [];
  for (const course of courses) {
    for (const chapter of safeArray(course.chapters)) {
      for (const lesson of safeArray(chapter.lessons)) {
        out.push({ ...lesson, courseId: lesson.courseId ?? course.id });
      }
    }
  }
  return out;
}

function rebuildFlatLessonsArray(courses: CatalogCourseSnap[]): CatalogLessonSnap[] {
  return flattenNestedLessons(courses);
}

function findLessonLocation(
  courses: CatalogCourseSnap[],
  lessonId: string
): { courseIdx: number; chapterIdx: number; lessonIdx: number } | null {
  for (let ci = 0; ci < courses.length; ci++) {
    const chapters = safeArray(courses[ci].chapters);
    for (let chi = 0; chi < chapters.length; chi++) {
      const lessons = safeArray(chapters[chi].lessons);
      const li = lessons.findIndex((l) => l.id === lessonId);
      if (li !== -1) return { courseIdx: ci, chapterIdx: chi, lessonIdx: li };
    }
  }
  return null;
}

function defaultCourseForSubject(
  subjectId: string,
  flatSubject?: FlatAdminSubject
): CatalogCourseSnap {
  return {
    id: `course_${subjectId}_default`,
    subjectId,
    title: flatSubject?.name ?? 'كورس افتراضي',
    description: '',
    stage: 'primary',
    grade: '',
    instructor: '',
    duration: 0,
    lessonsCount: 0,
    studentsCount: 0,
    rating: 0,
    chapters: [
      {
        id: `ch_${subjectId}_default`,
        title: 'المحتوى',
        description: '',
        order: 0,
        lessons: []
      }
    ],
    published: true
  };
}

function flatLessonToSnap(flat: FlatAdminLesson, courseId: string): CatalogLessonSnap {
  return {
    id: flat.id,
    title: flat.title,
    description: flat.description,
    duration: flat.duration,
    type: flat.type,
    videoUrl: flat.videoUrl ?? undefined,
    content: flat.content,
    order: flat.order,
    published: flat.published,
    courseId
  };
}

function applyFlatLessonToSnap(existing: CatalogLessonSnap, flat: FlatAdminLesson, courseId: string): CatalogLessonSnap {
  return {
    ...existing,
    id: flat.id,
    title: flat.title,
    description: flat.description,
    duration: flat.duration,
    type: flat.type,
    videoUrl: flat.videoUrl ?? undefined,
    content: flat.content,
    order: flat.order,
    published: flat.published,
    courseId
  };
}

/** Merge flat admin edits into full catalog snapshot for PUT. */
export function mergeFlatAdminIntoCatalog(
  flat: FlatAdminContent,
  baseCatalog: AdminCatalogModel
): AdminCatalogModel {
  const merged = deepCloneCatalog(baseCatalog);
  const flatSubjects = safeArray(flat.subjects);
  const flatLessons = safeArray(flat.lessons);
  const flatSubjectIds = new Set(flatSubjects.map((s) => s.id));
  const flatLessonIds = new Set(flatLessons.map((l) => l.id));
  const flatLessonById = new Map(flatLessons.map((l) => [l.id, l]));

  // Subjects: sync list + basic fields
  const baseSubjectById = new Map(safeArray(merged.subjects).map((s) => [s.id, s]));
  merged.subjects = flatSubjects.map((fs, idx) => {
    const base = baseSubjectById.get(fs.id);
    return {
      id: fs.id,
      name: fs.name,
      slug: fs.slug,
      icon: fs.icon ?? base?.icon ?? 'BookOpen',
      color: fs.color ?? base?.color ?? '#1E3A5F',
      stages: base?.stages ?? [],
      description: base?.description ?? '',
      lessonsCount: flatLessons.filter((l) => l.subjectId === fs.id).length,
      coursesCount: safeArray(merged.courses).filter((c) => c.subjectId === fs.id).length,
      visible: fs.visible !== false
    } satisfies CatalogSubjectSnap;
  });

  // Remove courses for deleted subjects
  merged.courses = safeArray(merged.courses).filter((c) => flatSubjectIds.has(c.subjectId));

  // Update existing nested lessons from flat; drop removed lesson ids
  for (const course of merged.courses) {
    const chapters = safeArray(course.chapters);
    course.chapters = chapters.map((chapter) => ({
      ...chapter,
      lessons: safeArray(chapter.lessons)
        .filter((l) => flatLessonIds.has(l.id))
        .map((l) => {
          const flatL = flatLessonById.get(l.id);
          return flatL ? applyFlatLessonToSnap(l, flatL, course.id) : l;
        })
    }));
  }

  // Add/update flat lessons missing from nested tree
  for (const flatLesson of flatLessons) {
    if (!flatSubjectIds.has(flatLesson.subjectId)) continue;

    const loc = findLessonLocation(merged.courses, flatLesson.id);
    if (loc) continue;

    let course = merged.courses.find((c) => c.subjectId === flatLesson.subjectId);
    if (!course) {
      const flatSub = flatSubjects.find((s) => s.id === flatLesson.subjectId);
      course = defaultCourseForSubject(flatLesson.subjectId, flatSub);
      merged.courses.push(course);
    }

    const chapters = safeArray(course.chapters);
    if (chapters.length === 0) {
      chapters.push({
        id: `ch_${course.id}_default`,
        title: 'المحتوى',
        description: '',
        order: 0,
        lessons: []
      });
      course.chapters = chapters;
    }

    const chapter = course.chapters![0]!;
    chapter.lessons = safeArray(chapter.lessons);
    chapter.lessons.push(flatLessonToSnap(flatLesson, course.id));
  }

  // New subjects without courses yet (no lessons)
  for (const fs of flatSubjects) {
    if (!merged.subjects.some((s) => s.id === fs.id)) {
      merged.subjects.push({
        id: fs.id,
        name: fs.name,
        slug: fs.slug,
        icon: fs.icon ?? 'BookOpen',
        color: fs.color ?? '#1E3A5F',
        stages: [],
        description: '',
        lessonsCount: 0,
        coursesCount: 0,
        visible: fs.visible !== false
      });
    }
  }

  merged.lessons = rebuildFlatLessonsArray(merged.courses);
  return merged;
}

/** True when snapshot would wipe catalog if applied. */
export function isEmptyCatalogSnapshot(catalog: AdminCatalogModel): boolean {
  return safeArray(catalog.subjects).length === 0 && safeArray(catalog.courses).length === 0;
}
