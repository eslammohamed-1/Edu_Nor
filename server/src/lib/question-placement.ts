/**
 * يضبط مكان السؤال قبل حفظه: اسم الصف بصيغته المعتمدة، والمادة والوحدة والترم من الدرس نفسه.
 * سؤال بمكان ناقص أو متعارض لن يظهر للطالب، فالأفضل رفضه برسالة واضحة.
 */
import { prisma } from '../db.js';
import { GRADE_ORDER } from './catalog-content.js';
import type { NormalizedQuestionBankRecord } from './question-bank-import.js';

const STAGE_SUFFIX: Record<string, string> = {
  primary: 'الابتدائي',
  prep: 'الإعدادي',
  secondary: 'الثانوي'
};

/** يوحّد الهمزات والياء والتاء المربوطة والمسافات للمقارنة فقط. */
function fold(s: string): string {
  return s
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^الصف /, '');
}

export function canonicalGrade(stage: string, raw: string): string | null {
  const wanted = fold(raw);
  return (
    Object.keys(GRADE_ORDER).find(
      (g) => g.endsWith(STAGE_SUFFIX[stage] ?? '\u0000') && fold(g) === wanted
    ) ?? null
  );
}

interface CoursePlace {
  subjectId: string;
  stage: string;
  grade: string;
  term: number | null;
}
export interface PlacementLookup {
  chapters: Map<string, CoursePlace>;
  lessons: Map<string, CoursePlace & { chapterId: string }>;
  /** «المرحلة|الصف|المادة» المقررة فعلاً */
  offered: Set<string>;
}

const offerKey = (p: { stage: string; grade: string; subjectId: string }) =>
  [p.stage, p.grade, p.subjectId].join('|');

const courseSelect = { select: { subjectId: true, stage: true, grade: true, term: true } } as const;

export async function loadPlacementLookup(
  records: NormalizedQuestionBankRecord[]
): Promise<PlacementLookup> {
  const ids = (key: 'chapterId' | 'lessonId') => [
    ...new Set(records.map((r) => r[key]).filter((v): v is string => Boolean(v)))
  ];
  const chapterIds = ids('chapterId');
  const lessonIds = ids('lessonId');
  const [chapters, lessons, courses] = await Promise.all([
    chapterIds.length
      ? prisma.chapter.findMany({
          where: { id: { in: chapterIds } },
          select: { id: true, course: courseSelect }
        })
      : [],
    lessonIds.length
      ? prisma.lesson.findMany({
          where: { id: { in: lessonIds } },
          select: { id: true, chapterId: true, chapter: { select: { course: courseSelect } } }
        })
      : [],
    records.some((r) => r.subjectId)
      ? prisma.course.findMany({
          where: { published: true },
          distinct: ['stage', 'grade', 'subjectId'],
          select: { stage: true, grade: true, subjectId: true }
        })
      : []
  ]);
  return {
    chapters: new Map(chapters.map((c) => [c.id, c.course])),
    lessons: new Map(
      lessons.map((l) => [l.id, { ...l.chapter.course, chapterId: l.chapterId }])
    ),
    offered: new Set((courses ?? []).map(offerKey))
  };
}

export type PlacementError = { field: string; message: string };

/** يكمّل مكان السؤال في `rec` ويرجع الأخطاء إن وُجدت. */
export function placeQuestion(
  rec: NormalizedQuestionBankRecord,
  lookup: PlacementLookup
): PlacementError[] {
  const grade = canonicalGrade(rec.stage, rec.grade);
  if (!grade) {
    return [{ field: 'grade', message: `الصف غير معروف في هذه المرحلة: ${rec.grade}` }];
  }
  rec.grade = grade;

  const errors: PlacementError[] = [];
  const lesson = rec.lessonId ? lookup.lessons.get(rec.lessonId) : undefined;
  const chapter = rec.chapterId ? lookup.chapters.get(rec.chapterId) : undefined;
  if (rec.chapterId && !chapter) {
    errors.push({ field: 'chapterId', message: `الوحدة غير موجودة: ${rec.chapterId}` });
  }
  if (rec.lessonId && !lesson) {
    errors.push({ field: 'lessonId', message: `الدرس غير موجود: ${rec.lessonId}` });
  }
  if (errors.length) return errors;

  if (lesson && rec.chapterId && lesson.chapterId !== rec.chapterId) {
    return [{ field: 'lessonId', message: 'الدرس المحدد لا يتبع الوحدة المحددة' }];
  }
  const place = lesson ?? chapter;
  if (!place) {
    const { stage, subjectId } = rec;
    return subjectId && lookup.offered.size && !lookup.offered.has(offerKey({ stage, grade, subjectId }))
      ? [{ field: 'subjectId', message: `المادة غير مقررة على ${grade}` }]
      : [];
  }

  const field = lesson ? 'lessonId' : 'chapterId';
  const what = lesson ? 'الدرس المحدد' : 'الوحدة المحددة';
  if (place.stage !== rec.stage || place.grade !== rec.grade) {
    return [{ field, message: `${what} من ${place.grade} وليس من ${rec.grade}` }];
  }
  if (rec.subjectId && rec.subjectId !== place.subjectId) {
    return [{ field, message: `${what} من مادة أخرى غير المادة المحددة` }];
  }
  rec.subjectId = place.subjectId;
  rec.term = place.term ?? rec.term;
  if (lesson) rec.chapterId = lesson.chapterId;
  return [];
}
