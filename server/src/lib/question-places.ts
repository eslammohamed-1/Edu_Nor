/**
 * أين توجد الأسئلة المنشورة فعلاً — المصدر الوحيد لقرار إظهار أي مادة أو وحدة أو درس للطالب.
 * المادة الواحدة (مثل «arabic») مشتركة بين كل الصفوف، لذلك العدّ دائماً مع المرحلة والصف.
 */
import { prisma } from '../db.js';

export interface QuestionPlace {
  stage: string;
  grade: string;
  term: number | null;
  subjectId: string | null;
  chapterId: string | null;
  lessonId: string | null;
  count: number;
}

export async function getQuestionPlaces(
  filters: { stage?: string; grade?: string } = {}
): Promise<QuestionPlace[]> {
  const rows =
    (await prisma.questionBankItem.groupBy({
      by: ['stage', 'grade', 'term', 'subjectId', 'chapterId', 'lessonId'],
      where: {
        status: 'published',
        ...(filters.stage ? { stage: filters.stage } : {}),
        ...(filters.grade ? { grade: filters.grade } : {})
      },
      _count: { _all: true }
    })) ?? [];
  return rows.map(({ _count, ...place }) => ({ ...place, count: _count._all }));
}

/** دروس لها اختبار منشور فيه أسئلة (`Quiz.lessonId` قد يكون معرف الدرس أو مفتاح المصدر). */
export async function getLessonIdsWithQuiz(): Promise<Set<string>> {
  const quizzes =
    (await prisma.quiz.findMany({
      where: { status: 'published', lessonId: { not: null }, questions: { some: {} } },
      select: { lessonId: true }
    })) ?? [];
  const refs = [...new Set(quizzes.map((q) => q.lessonId).filter((v): v is string => Boolean(v)))];
  if (refs.length === 0) return new Set();
  const lessons =
    (await prisma.lesson.findMany({
      where: { OR: [{ id: { in: refs } }, { sourceLessonKey: { in: refs } }] },
      select: { id: true }
    })) ?? [];
  return new Set(lessons.map((l) => l.id));
}

/** أسماء مثل «1.0» في ملف المنهج هي أرقام حصص حوّلها Excel إلى كسر عشري. */
export function readableTitle(title: string, kind: 'الدرس' | 'الوحدة'): string {
  const m = /^\s*(\d+)(?:\.0+)?\s*$/.exec(title);
  return m ? `${kind} ${m[1]}` : title;
}
