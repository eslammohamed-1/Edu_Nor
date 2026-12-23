import { readFile } from 'fs/promises';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import {
  getActiveGradesConfig,
  isGradeActive,
  isSubjectAllowedForGrade,
  type ActiveGradesConfig
} from './active-grades.js';
import { getLessonIdsWithQuiz, getQuestionPlaces, readableTitle } from './question-places.js';

const _dir = dirname(fileURLToPath(import.meta.url));

/** `server/src/lib` → repo root */
export function repoRootFromLib(): string {
  return join(_dir, '..', '..', '..');
}

/** يملأ الحقل لمخازن SQLite القديمة: dedupe كان يستخدم id بصيغة canonical__dupأو تبقى كما هي. */
export async function ensureLessonSourceLessonKeysBackfilled(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    UPDATE "Lesson"
    SET "sourceLessonKey" = CASE
      WHEN strpos("id", '__dup') > 0 THEN substring("id" from 1 for strpos("id", '__dup') - 1)
      ELSE "id"
    END
    WHERE "sourceLessonKey" IS NULL
  `);
}

export function fixtureGeneratedDir(): string {
  return join(repoRootFromLib(), 'app', 'src', 'fixtures', 'demo-catalog', 'generated');
}

const lessonSnapSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional().default(''),
  duration: z.number().optional().default(0),
  type: z.string().default('reading'),
  videoUrl: z.string().optional(),
  content: z.string().optional().default(''),
  keyPoints: z.array(z.string()).optional(),
  order: z.number().optional().default(0),
  published: z.boolean().optional(),
  courseId: z.string().optional(),
  sourceLessonKey: z.string().optional()
});

const chapterSnapSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional().default(''),
  order: z.number().optional().default(0),
  lessons: z.array(lessonSnapSchema).default([])
});

const courseSnapSchema = z.object({
  id: z.string(),
  subjectId: z.string(),
  offeringId: z.string().nullable().optional(),
  title: z.string(),
  description: z.string().optional().default(''),
  stage: z.string(),
  grade: z.string(),
  secondaryTrack: z.string().nullable().optional(),
  academicYear: z.string().optional(),
  term: z.number().nullable().optional(),
  season: z.number().nullable().optional(),
  instructor: z.string().optional().default(''),
  thumbnail: z.string().optional(),
  duration: z.number().optional().default(0),
  lessonsCount: z.number().optional().default(0),
  studentsCount: z.number().optional().default(0),
  rating: z.number().optional().default(0),
  progress: z.number().optional(),
  chapters: z.array(chapterSnapSchema).optional().default([]),
  published: z.boolean().optional(),
  tags: z.array(z.string()).optional()
});

const subjectSnapSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  icon: z.string().optional(),
  color: z.string().optional(),
  stages: z.array(z.string()).optional().default([]),
  description: z.string().optional().default(''),
  lessonsCount: z.number().optional().default(0),
  coursesCount: z.number().optional().default(0),
  visible: z.boolean().optional()
});

export const contentSnapshotSchema = z.object({
  subjects: z.array(subjectSnapSchema),
  courses: z.array(courseSnapSchema),
  lessons: z.array(lessonSnapSchema).optional().default([])
});

export type ContentSnapshot = z.infer<typeof contentSnapshotSchema>;

function resolveChaptersForCourse(
  course: z.infer<typeof courseSnapSchema>,
  flatLessons: z.infer<typeof lessonSnapSchema>[]
): z.infer<typeof chapterSnapSchema>[] {
  if (course.chapters.length > 0) {
    return course.chapters.map((ch) => ({
      ...ch,
      lessons: ch.lessons.map((l) => ({
        ...l,
        courseId: l.courseId ?? course.id
      }))
    }));
  }
  const own = flatLessons.filter((l) => l.courseId === course.id);
  if (own.length === 0) return [];
  return [
    {
      id: `ch_${course.id}_default`,
      title: 'المحتوى',
      description: '',
      order: 0,
      lessons: own
    }
  ];
}

type CatalogRows = {
  subjects: Prisma.SubjectCreateManyInput[];
  courses: Prisma.CourseCreateManyInput[];
  chapters: Prisma.ChapterCreateManyInput[];
  lessons: Prisma.LessonCreateManyInput[];
};

/**
 * Snapshot → table rows. Optional columns are written as `null`, never `undefined`,
 * so clearing a field in the admin UI (e.g. a video URL) is seen as a change.
 */
export function buildCatalogRows(snapshot: ContentSnapshot): CatalogRows {
  const rows: CatalogRows = { subjects: [], courses: [], chapters: [], lessons: [] };
  const usedChapterIds = new Set<string>();
  const usedLessonIds = new Set<string>();

  snapshot.subjects.forEach((s, sortOrder) => {
    rows.subjects.push({
      id: s.id,
      name: s.name,
      slug: s.slug,
      icon: s.icon ?? 'BookOpen',
      color: s.color ?? '#1E3A5F',
      stagesJson: JSON.stringify(s.stages ?? []),
      description: s.description ?? '',
      visible: s.visible !== false,
      sortOrder
    });
  });

  for (const c of snapshot.courses) {
    rows.courses.push({
      id: c.id,
      subjectId: c.subjectId,
      offeringId: c.offeringId ?? null,
      title: c.title,
      description: c.description ?? '',
      stage: c.stage,
      grade: c.grade,
      secondaryTrack: c.secondaryTrack ?? null,
      academicYear: c.academicYear ?? null,
      term: c.term ?? null,
      season: c.season ?? null,
      instructor: c.instructor ?? '',
      thumbnail: c.thumbnail ?? null,
      duration: c.duration ?? 0,
      studentsCount: c.studentsCount ?? 0,
      rating: c.rating ?? 0,
      published: c.published !== false
    });

    for (const ch of resolveChaptersForCourse(c, snapshot.lessons)) {
      let chapterRowId = ch.id;
      let cn = 0;
      while (usedChapterIds.has(chapterRowId)) {
        cn++;
        chapterRowId = `${ch.id}__dup${cn}_${c.id}`;
      }
      usedChapterIds.add(chapterRowId);
      rows.chapters.push({
        id: chapterRowId,
        courseId: c.id,
        title: ch.title,
        description: ch.description ?? '',
        order: ch.order
      });

      for (const l of ch.lessons) {
        let lessonRowId = l.id;
        let n = 0;
        while (usedLessonIds.has(lessonRowId)) {
          n++;
          lessonRowId = `${l.id}__dup${n}_${ch.id}`;
        }
        usedLessonIds.add(lessonRowId);
        rows.lessons.push({
          id: lessonRowId,
          chapterId: chapterRowId,
          // Quizzes point at lessons through this key, so a re-save must not replace it with the row id.
          sourceLessonKey: l.sourceLessonKey ?? l.id,
          title: l.title,
          description: l.description ?? '',
          duration: l.duration,
          type: l.type,
          videoUrl: l.videoUrl ?? null,
          content: l.content ?? '',
          keyPointsJson: l.keyPoints?.length ? JSON.stringify(l.keyPoints) : null,
          order: l.order,
          published: l.published !== false
        });
      }
    }
  }

  return rows;
}

/** What to create / update / delete so that `current` becomes `next`; unchanged rows are left alone. */
export function diffRows<T extends { id: string }>(
  current: Array<{ id: string }>,
  next: T[]
): { create: T[]; update: T[]; removeIds: string[] } {
  const currentById = new Map(current.map((r) => [r.id, r as Record<string, unknown>]));
  const nextIds = new Set(next.map((r) => r.id));
  const create: T[] = [];
  const update: T[] = [];
  for (const row of next) {
    const cur = currentById.get(row.id);
    if (!cur) create.push(row);
    else if (Object.entries(row).some(([k, v]) => cur[k] !== v)) update.push(row);
  }
  return { create, update, removeIds: current.filter((r) => !nextIds.has(r.id)).map((r) => r.id) };
}

function chunk<T>(items: T[], size = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Serialises catalog writes: each save carries the full tree, so two must never interleave. */
const CATALOG_LOCK_KEY = 727_001;

/**
 * Sync the relational catalog with an admin content snapshot / seed payload.
 *
 * Only the differences are written. Lessons and subjects own student data through
 * cascading relations (progress, notes, bookmarks, certificates, question links), so
 * deleting and re-creating the tables here would erase it on every admin save.
 */
export async function applyContentSnapshotToDatabase(raw: unknown): Promise<void> {
  const parsed = contentSnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('محتوى غير صالح لحفظ الكتالوج');
  }
  const rows = buildCatalogRows(parsed.data);

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CATALOG_LOCK_KEY})`;

      const subjects = diffRows(await tx.subject.findMany(), rows.subjects);
      const courses = diffRows(await tx.course.findMany(), rows.courses);
      const chapters = diffRows(await tx.chapter.findMany(), rows.chapters);
      const lessons = diffRows(await tx.lesson.findMany(), rows.lessons);

      // Parents first, so moved or new children always have somewhere to go.
      for (const data of chunk(subjects.create)) await tx.subject.createMany({ data });
      for (const { id, ...data } of subjects.update) await tx.subject.update({ where: { id }, data });
      for (const data of chunk(courses.create)) await tx.course.createMany({ data });
      for (const { id, ...data } of courses.update) await tx.course.update({ where: { id }, data });
      for (const data of chunk(chapters.create)) await tx.chapter.createMany({ data });
      for (const { id, ...data } of chapters.update) await tx.chapter.update({ where: { id }, data });
      for (const data of chunk(lessons.create)) await tx.lesson.createMany({ data });
      for (const { id, ...data } of lessons.update) await tx.lesson.update({ where: { id }, data });

      // Then removals, children first, once anything that moved is already under its new parent.
      for (const ids of chunk(lessons.removeIds)) await tx.lesson.deleteMany({ where: { id: { in: ids } } });
      for (const ids of chunk(chapters.removeIds)) await tx.chapter.deleteMany({ where: { id: { in: ids } } });
      for (const ids of chunk(courses.removeIds)) await tx.course.deleteMany({ where: { id: { in: ids } } });
      for (const ids of chunk(subjects.removeIds)) await tx.subject.deleteMany({ where: { id: { in: ids } } });
    },
    { maxWait: 15_000, timeout: 60_000 }
  );
}

function parseKeyPoints(raw: string | null): string[] | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as string[]) : undefined;
  } catch {
    return undefined;
  }
}

/** Admin-style snapshot (includes unpublished) for `AdminSnapshot.content`. */
export async function buildContentSnapshotFromDatabase(): Promise<ContentSnapshot> {
  const subjectRows = await prisma.subject.findMany({ orderBy: { sortOrder: 'asc' } });
  const courseRows = await prisma.course.findMany({
    orderBy: { id: 'asc' },
    include: {
      chapters: {
        orderBy: { order: 'asc' },
        include: { lessons: { orderBy: { order: 'asc' } } }
      }
    }
  });

  const flatLessons: z.infer<typeof lessonSnapSchema>[] = [];

  const courses: ContentSnapshot['courses'] = courseRows.map((c) => {
    const chapters = c.chapters.map((ch) => ({
      id: ch.id,
      title: ch.title,
      description: ch.description,
      order: ch.order,
      lessons: ch.lessons.map((l) => {
        flatLessons.push({
          id: l.id,
          title: l.title,
          description: l.description,
          duration: l.duration,
          type: l.type,
          videoUrl: l.videoUrl ?? undefined,
          content: l.content,
          keyPoints: parseKeyPoints(l.keyPointsJson),
          order: l.order,
          published: l.published,
          courseId: c.id,
          ...(l.sourceLessonKey ? { sourceLessonKey: l.sourceLessonKey } : {})
        });
        return {
          id: l.id,
          title: l.title,
          description: l.description,
          duration: l.duration,
          type: l.type,
          videoUrl: l.videoUrl ?? undefined,
          content: l.content,
          keyPoints: parseKeyPoints(l.keyPointsJson),
          order: l.order,
          published: l.published,
          ...(l.sourceLessonKey ? { sourceLessonKey: l.sourceLessonKey } : {})
        };
      })
    }));

    return {
      id: c.id,
      subjectId: c.subjectId,
      offeringId: c.offeringId,
      title: c.title,
      description: c.description,
      stage: c.stage,
      grade: c.grade,
      secondaryTrack: c.secondaryTrack,
      academicYear: c.academicYear ?? undefined,
      term: c.term ?? undefined,
      season: c.season ?? undefined,
      instructor: c.instructor,
      thumbnail: c.thumbnail ?? undefined,
      duration: c.duration,
      lessonsCount: chapters.reduce((acc, ch) => acc + ch.lessons.length, 0),
      studentsCount: c.studentsCount,
      rating: c.rating,
      chapters,
      published: c.published
    };
  });

  const subjects: ContentSnapshot['subjects'] = subjectRows.map((s) => {
    const myCourses = courses.filter((c) => c.subjectId === s.id);
    const lessonsCount = myCourses.reduce((acc, c) => acc + c.lessonsCount, 0);
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      icon: s.icon,
      color: s.color,
      stages: JSON.parse(s.stagesJson) as string[],
      description: s.description,
      lessonsCount,
      coursesCount: myCourses.length,
      visible: s.visible
    };
  });

  return { subjects, courses, lessons: flatLessons };
}

export async function persistAdminContentSnapshotFromDatabase(): Promise<void> {
  const snap = await buildContentSnapshotFromDatabase();
  await prisma.adminSnapshot.upsert({
    where: { key: 'content' },
    create: { key: 'content', dataJson: JSON.stringify(snap) },
    update: { dataJson: JSON.stringify(snap) }
  });
}

export type LearnerSubject = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  stages: string[];
  description: string;
  lessonsCount: number;
  coursesCount: number;
};

export type LearnerCourse = {
  id: string;
  subjectId: string;
  offeringId?: string;
  title: string;
  description: string;
  stage: string;
  grade: string;
  secondaryTrack?: 'scientific_ar' | 'scientific_languages' | 'literary';
  academicYear?: string;
  term?: number;
  season?: number;
  instructor: string;
  thumbnail?: string;
  duration: number;
  lessonsCount: number;
  studentsCount: number;
  rating: number;
  progress?: number;
  chapters: {
    id: string;
    title: string;
    description: string;
    order: number;
    lessons: {
      id: string;
      title: string;
      description: string;
      duration: number;
      type: string;
      videoUrl?: string;
      content: string;
      keyPoints?: string[];
      order: number;
    }[];
  }[];
};

export type CatalogFilters = {
  stage?: string;
  grade?: string;
  subjectId?: string;
  activeOnly?: boolean;
};

/** Published catalog for learners (matches frontend `Subject` / `Course` JSON shape). */
export async function getLearnerCatalogFromDatabase(
  filters: CatalogFilters = {}
): Promise<{
  subjects: LearnerSubject[];
  courses: LearnerCourse[];
}> {
  await ensureLessonSourceLessonKeysBackfilled();
  const activeCfg = filters.activeOnly ? await getActiveGradesConfig() : null;

  const subjectRows = await prisma.subject.findMany({
    where: {
      visible: true,
      ...(filters.subjectId ? { id: filters.subjectId } : {})
    },
    orderBy: { sortOrder: 'asc' }
  });
  const courseRows = await prisma.course.findMany({
    where: {
      published: true,
      ...(filters.stage ? { stage: filters.stage } : {}),
      ...(filters.grade ? { grade: filters.grade } : {}),
      ...(filters.subjectId ? { subjectId: filters.subjectId } : {})
    },
    orderBy: { id: 'asc' },
    include: {
      chapters: {
        orderBy: { order: 'asc' },
        include: { lessons: { orderBy: { order: 'asc' }, where: { published: true } } }
      }
    }
  });

  const coursesFiltered: LearnerCourse[] = [];
  for (const c of courseRows) {
    if (activeCfg && !isSubjectAllowedForGrade(activeCfg, c.stage, c.grade, c.subjectId)) {
      continue;
    }

    const chapters = c.chapters
      .map((ch) => ({
        id: ch.id,
        title: ch.title,
        description: ch.description,
        order: ch.order,
        lessons: ch.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          description: l.description,
          duration: l.duration,
          type: l.type,
          videoUrl: l.videoUrl ?? undefined,
          content: l.content,
          keyPoints: parseKeyPoints(l.keyPointsJson),
          order: l.order
        }))
      }))
      .filter((ch) => ch.lessons.length > 0);

    if (chapters.length === 0) continue;

    const lessonsCount = chapters.reduce((acc, ch) => acc + ch.lessons.length, 0);
    coursesFiltered.push({
      id: c.id,
      subjectId: c.subjectId,
      offeringId: c.offeringId ?? undefined,
      title: c.title,
      description: c.description,
      stage: c.stage as LearnerCourse['stage'],
      grade: c.grade,
      secondaryTrack: (c.secondaryTrack ?? undefined) as LearnerCourse['secondaryTrack'],
      academicYear: c.academicYear ?? undefined,
      term: c.term ?? undefined,
      season: c.season ?? undefined,
      instructor: c.instructor,
      thumbnail: c.thumbnail ?? undefined,
      duration: c.duration,
      lessonsCount,
      studentsCount: c.studentsCount,
      rating: c.rating,
      chapters
    });
  }

  const subjectIdsUsed = new Set(coursesFiltered.map((c) => c.subjectId));
  const subjectsOut: LearnerSubject[] = subjectRows
    .filter((s) => subjectIdsUsed.has(s.id))
    .map((s) => {
      const my = coursesFiltered.filter((c) => c.subjectId === s.id);
      const lessonsCount = my.reduce((acc, c) => acc + c.lessonsCount, 0);
      return {
        id: s.id,
        name: s.name,
        slug: s.slug,
        icon: s.icon,
        color: s.color,
        stages: JSON.parse(s.stagesJson) as string[],
        description: s.description,
        lessonsCount,
        coursesCount: my.length
      };
    });

  return { subjects: subjectsOut, courses: coursesFiltered };
}

const STAGE_META: Record<string, { name: string; order: number }> = {
  primary: { name: 'ابتدائي', order: 1 },
  prep: { name: 'إعدادي', order: 2 },
  secondary: { name: 'ثانوي', order: 3 }
};

export const GRADE_ORDER: Record<string, number> = {
  'الصف الأول الابتدائي': 1,
  'الصف الثاني الابتدائي': 2,
  'الصف الثالث الابتدائي': 3,
  'الصف الرابع الابتدائي': 4,
  'الصف الخامس الابتدائي': 5,
  'الصف السادس الابتدائي': 6,
  'الصف الأول الإعدادي': 1,
  'الصف الثاني الإعدادي': 2,
  'الصف الثالث الإعدادي': 3,
  'الصف الأول الثانوي': 1,
  'الصف الثاني الثانوي': 2,
  'الصف الثالث الثانوي': 3
};

export type ActiveCatalogLesson = {
  id: string;
  subjectId: string;
  chapterId: string;
  title: string;
  description: string;
  duration: number;
  type: string;
  videoUrl: null;
  content: string;
  order: number;
  unitTitle: string;
  sessionType: 'Regular';
  questionCount: number;
  /** للدرس اختبار منشور، فيظهر حتى لو لم تُضف له أسئلة في البنك */
  hasQuiz?: true;
  sections: never[];
};

/** وحدة فيها أسئلة، سواء رُبطت بالدرس أو بالوحدة مباشرة */
export type ActiveCatalogUnit = { id: string; title: string; questionCount: number };

export type ActiveCatalogSubject = {
  id: string;
  termId: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  order: number;
  questionCount: number;
  units: ActiveCatalogUnit[];
  lessons: ActiveCatalogLesson[];
};

export type ActiveCatalogTerm = {
  id: string;
  gradeId: string;
  name: string;
  order: number;
  subjects: ActiveCatalogSubject[];
};

export type ActiveCatalogGrade = {
  id: string;
  stageId: string;
  name: string;
  order: number;
  terms: ActiveCatalogTerm[];
};

export type ActiveCatalogStage = {
  id: string;
  name: string;
  slug: string;
  order: number;
  grades: ActiveCatalogGrade[];
};

export async function getActiveCatalogWithQuestionCounts(
  filters: { stage?: string; grade?: string } = {}
): Promise<{
  config: ActiveGradesConfig;
  stages: ActiveCatalogStage[];
  questionCounts: {
    total: number;
    bySubject: Record<string, number>;
    byChapter: Record<string, number>;
    byLesson: Record<string, number>;
  };
}> {
  const config = await getActiveGradesConfig();

  const [subjectRows, courseRows] = await Promise.all([
    prisma.subject.findMany({
      where: { visible: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        icon: true,
        color: true,
        sortOrder: true
      }
    }),
    prisma.course.findMany({
      where: {
        published: true,
        ...(filters.stage ? { stage: filters.stage } : {}),
        ...(filters.grade ? { grade: filters.grade } : {})
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        subjectId: true,
        stage: true,
        grade: true,
        term: true,
        chapters: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            order: true,
            lessons: {
              where: { published: true },
              orderBy: { order: 'asc' },
              select: {
                id: true,
                chapterId: true,
                title: true,
                description: true,
                duration: true,
                type: true,
                order: true
              }
            }
          }
        }
      }
    })
  ]);

  const [places, lessonsWithQuiz] = await Promise.all([
    getQuestionPlaces(filters),
    getLessonIdsWithQuiz()
  ]);

  const bySubject: Record<string, number> = {};
  const byChapter: Record<string, number> = {};
  const byLesson: Record<string, number> = {};
  let totalQuestions = 0;

  const add = (rec: Record<string, number>, key: string, n: number) => {
    rec[key] = (rec[key] ?? 0) + n;
  };

  // الترم الفعلي للسؤال: من درسه، ثم وحدته، ثم المسجّل عليه، وإلا أول ترم فيه المادة لهذا الصف
  const termOf = (c: { term: number | null }) => (c.term === 2 ? 2 : 1);
  const courseKey = (stage: string, grade: string, subjectId: string, term: number) =>
    [stage, grade, subjectId, term].join('|');
  const chapterCourse = new Map<string, (typeof courseRows)[number]>();
  const lessonCourse = new Map<string, (typeof courseRows)[number]>();
  const courseTerms = new Map<string, number[]>();
  for (const c of courseRows) {
    const key = [c.stage, c.grade, c.subjectId].join('|');
    courseTerms.set(key, [...(courseTerms.get(key) ?? []), termOf(c)].sort());
    for (const ch of c.chapters) {
      chapterCourse.set(ch.id, c);
      for (const l of ch.lessons) lessonCourse.set(l.id, c);
    }
  }
  const byCourse: Record<string, number> = {};
  for (const p of places) {
    totalQuestions += p.count;
    const inGrade = (c?: (typeof courseRows)[number]) =>
      c && c.stage === p.stage && c.grade === p.grade ? c : undefined;
    const lessonHome = p.lessonId ? inGrade(lessonCourse.get(p.lessonId)) : undefined;
    const chapterHome = p.chapterId ? inGrade(chapterCourse.get(p.chapterId)) : undefined;
    if (p.lessonId && lessonHome) add(byLesson, p.lessonId, p.count);
    if (p.chapterId && chapterHome) add(byChapter, p.chapterId, p.count);
    if (!p.subjectId) continue;
    add(bySubject, p.subjectId, p.count);
    const terms = courseTerms.get([p.stage, p.grade, p.subjectId].join('|'));
    if (!terms) continue;
    const home = lessonHome ?? chapterHome;
    const wanted = home ? termOf(home) : (p.term ?? terms[0]!);
    const term = terms.includes(wanted) ? wanted : terms[0]!;
    add(byCourse, courseKey(p.stage, p.grade, p.subjectId, term), p.count);
  }

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));
  const stagesMap = new Map<string, ActiveCatalogStage>();
  const gradesMap = new Map<string, ActiveCatalogGrade>();
  const termsMap = new Map<string, ActiveCatalogTerm>();

  for (const c of courseRows) {
    if (!isGradeActive(config, c.stage, c.grade)) continue;
    if (!isSubjectAllowedForGrade(config, c.stage, c.grade, c.subjectId)) continue;
    const subj = subjectMap.get(c.subjectId);
    if (!subj) continue;

    const stageMeta = STAGE_META[c.stage] ?? { name: c.stage, order: 99 };
    const stageId = `stage_${c.stage}`;
    let stage = stagesMap.get(stageId);
    if (!stage) {
      stage = {
        id: stageId,
        name: stageMeta.name,
        slug: c.stage,
        order: stageMeta.order,
        grades: []
      };
      stagesMap.set(stageId, stage);
    }

    const gradeOrder = GRADE_ORDER[c.grade] ?? 99;
    const gradeId = `grade_${c.stage}_${gradeOrder}_${c.grade}`;
    let grade = gradesMap.get(gradeId);
    if (!grade) {
      grade = {
        id: gradeId,
        stageId,
        name: c.grade,
        order: gradeOrder,
        terms: []
      };
      gradesMap.set(gradeId, grade);
      stage.grades.push(grade);
    }

    const termOrder = termOf(c);
    const termId = `term_${c.stage}_${gradeOrder}_${termOrder}`;
    let term = termsMap.get(termId);
    if (!term) {
      term = {
        id: termId,
        gradeId,
        name: termOrder === 2 ? 'الترم الثاني' : 'الترم الأول',
        order: termOrder,
        subjects: []
      };
      termsMap.set(termId, term);
      grade.terms.push(term);
    }

    const lessons: ActiveCatalogLesson[] = [];
    const units: ActiveCatalogUnit[] = [];
    for (const ch of c.chapters) {
      const unitTitle = readableTitle(ch.title, 'الوحدة');
      let lessonsCount = 0;
      let unitHasQuiz = false;
      for (const l of ch.lessons) {
        const lCount = byLesson[l.id] ?? 0;
        const hasQuiz = lessonsWithQuiz.has(l.id);
        lessonsCount += lCount;
        unitHasQuiz ||= hasQuiz;
        lessons.push({
          id: l.id,
          subjectId: subj.id,
          chapterId: ch.id,
          title: readableTitle(l.title, 'الدرس'),
          // في ملف المنهج الوصف غالباً نسخة من الاسم
          description: l.description === l.title ? '' : l.description,
          duration: l.duration,
          type: l.type,
          videoUrl: null,
          content: '',
          order: l.order,
          unitTitle,
          sessionType: 'Regular',
          questionCount: lCount,
          ...(hasQuiz ? { hasQuiz: true } : {}),
          sections: []
        });
      }
      const unitCount = byChapter[ch.id] ?? lessonsCount;
      if (unitCount > 0 || unitHasQuiz) {
        units.push({ id: ch.id, title: unitTitle, questionCount: unitCount });
      }
    }
    const existingSubj = term.subjects.find((s) => s.id === subj.id);

    if (existingSubj) {
      // عدد أسئلة المادة محسوب للصف والترم كاملاً، فلا يُجمع مع كل كورس
      existingSubj.lessons.push(...lessons);
      existingSubj.units.push(...units);
    } else {
      term.subjects.push({
        id: subj.id,
        termId,
        name: subj.name,
        slug: subj.slug,
        icon: subj.icon,
        color: subj.color,
        order: subj.sortOrder || term.subjects.length + 1,
        questionCount: byCourse[courseKey(c.stage, c.grade, subj.id, termOrder)] ?? 0,
        units,
        lessons
      });
    }
  }

  const stages = [...stagesMap.values()].sort((a, b) => a.order - b.order);
  for (const st of stages) {
    st.grades.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    for (const gr of st.grades) {
      gr.terms.sort((a, b) => a.order - b.order);
      for (const tm of gr.terms) {
        tm.subjects.sort((a, b) => a.order - b.order);
      }
    }
  }

  return {
    config,
    stages,
    questionCounts: {
      total: totalQuestions,
      bySubject,
      byChapter,
      byLesson
    }
  };
}

/** صفوف دروس المتعلّم المنشورة (كتالوج)، تتضمن مفتاح المصدر لمطابقة quiz.lessonId. */
export async function getLearnerPublishedLessonRows(): Promise<
  Array<{ id: string; sourceLessonKey: string | null }>
> {
  return prisma.lesson.findMany({
    where: {
      published: true,
      chapter: {
        course: {
          published: true,
          subject: { visible: true }
        }
      }
    },
    select: { id: true, sourceLessonKey: true }
  });
}

export async function readFixtureCatalogSnapshot(): Promise<ContentSnapshot> {
  const gen = fixtureGeneratedDir();
  const [subjectsRaw, coursesRaw] = await Promise.all([
    readFile(join(gen, 'subjects.json'), 'utf-8'),
    readFile(join(gen, 'courses.json'), 'utf-8')
  ]);
  const subjectsJson = JSON.parse(subjectsRaw) as unknown[];
  const coursesJson = JSON.parse(coursesRaw) as unknown[];

  const subjects = subjectsJson.map((raw) => {
    const parsed = subjectSnapSchema.safeParse({ ...(raw as object), visible: true });
    if (!parsed.success) throw new Error(`subjects.json: ${parsed.error.message}`);
    return parsed.data;
  });

  const courses: ContentSnapshot['courses'] = [];
  const flatLessons: z.infer<typeof lessonSnapSchema>[] = [];
  for (const raw of coursesJson) {
    const parsed = courseSnapSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`courses.json: ${parsed.error.message}`);
    const c = parsed.data;
    courses.push(c);
    const chs = resolveChaptersForCourse(c, []);
    for (const ch of chs) {
      for (const l of ch.lessons) {
        flatLessons.push({
          ...l,
          courseId: l.courseId ?? c.id
        });
      }
    }
  }

  return { subjects, courses, lessons: flatLessons };
}

/** If relational catalog empty, hydrate from bundled `fixtures/demo-catalog/generated` JSON. */
export async function bootstrapCatalogFromFixturesIfEmpty(): Promise<boolean> {
  if ((await prisma.subject.count()) > 0) return false;
  const snap = await readFixtureCatalogSnapshot();
  await applyContentSnapshotToDatabase(snap);
  await persistAdminContentSnapshotFromDatabase();
  return true;
}
