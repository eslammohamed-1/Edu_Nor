import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { parseAdminQuizzesPayload } from './admin-quizzes.js';

function asRecord(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  return null;
}

function choiceOptionTypes(type: string): boolean {
  return type === 'mcq' || type === 'mrq' || type === 'opinion' || type === 'ordering' || type === 'gap';
}

function buildPayload(q: Record<string, unknown>): Prisma.InputJsonValue | undefined {
  const {
    id: _i,
    type: _t,
    stem: _s,
    points: _p,
    choices: _c,
    ...rest
  } = q;
  if (Object.keys(rest).length === 0) return undefined;
  return rest as Prisma.InputJsonValue;
}

function extractOptions(
  q: Record<string, unknown>
): Array<{ id: string; label: string; isCorrect: boolean }> {
  const type = String(q.type ?? '');
  if (!choiceOptionTypes(type)) return [];
  const choices = q.choices;
  if (!Array.isArray(choices)) return [];
  return choices.map((raw, i) => {
    const ch = asRecord(raw);
    const idBase = String(q.id ?? 'q');
    const id = String(ch?.id ?? `${idBase}-opt-${i}`);
    const label = String(ch?.label ?? '');
    const isCorrect = Boolean(ch?.isCorrect);
    return { id, label, isCorrect };
  });
}

/** Two syncs replace the same question rows, so they must not run at the same time. */
const QUIZ_SYNC_LOCK_KEY = 727_002;
const TX_OPTIONS = { maxWait: 15_000, timeout: 60_000 };

/**
 * Mirror the admin quizzes into `Quiz` / `QuizQuestion` / `QuizQuestionOption`.
 *
 * `QuizAttempt.quizId` and `Certificate.quizId` reference `Quiz`, so a quiz without a row here
 * cannot be attempted. Quizzes removed by the admin are archived, not deleted, to keep the
 * link from past attempts and certificates.
 */
async function syncQuizzes(
  tx: Prisma.TransactionClient,
  quizzes: Record<string, unknown>[]
): Promise<{ quizzes: number; questions: number }> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${QUIZ_SYNC_LOCK_KEY})`;

  const ids: string[] = [];
  const questionRows: Prisma.QuizQuestionCreateManyInput[] = [];
  const optionRows: Prisma.QuizQuestionOptionCreateManyInput[] = [];

  for (const quiz of quizzes) {
    const id = String(quiz.id ?? '');
    if (!id || ids.includes(id)) continue;
    ids.push(id);

    const fields = {
      title: String(quiz.title ?? ''),
      description: String(quiz.description ?? ''),
      subjectId: String(quiz.subjectId ?? ''),
      grade: String(quiz.grade ?? ''),
      lessonId: quiz.lessonId != null && quiz.lessonId !== '' ? String(quiz.lessonId) : null,
      duration: Math.round(Number(quiz.duration ?? 30)) || 30,
      passingScore: Math.round(Number(quiz.passingScore ?? 60)) || 60,
      status: quiz.status != null ? String(quiz.status) : 'published'
    };
    await tx.quiz.upsert({ where: { id }, create: { id, ...fields }, update: fields });

    const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
    questions.forEach((raw, position) => {
      const q = asRecord(raw);
      if (!q) return;
      // Question and option ids are only unique inside their parent ("a".."d", duplicated quizzes),
      // while these columns are table-wide primary keys.
      const questionId = `${id}:${position}:${String(q.id ?? '')}`;
      const points = Math.round(Number(q.points ?? 1));
      questionRows.push({
        id: questionId,
        quizId: id,
        position,
        type: String(q.type ?? 'mcq'),
        stem: String(q.stem ?? ''),
        payload: buildPayload(q),
        points: Number.isFinite(points) ? points : 1
      });
      extractOptions(q).forEach((o, i) => {
        optionRows.push({
          id: `${questionId}:${i}:${o.id}`,
          questionId,
          label: o.label,
          isCorrect: o.isCorrect,
          position: i
        });
      });
    });
  }

  await tx.quizQuestion.deleteMany({ where: { quizId: { in: ids } } });
  await tx.quizQuestion.createMany({ data: questionRows });
  await tx.quizQuestionOption.createMany({ data: optionRows });
  await tx.quiz.updateMany({
    where: { id: { notIn: ids }, status: { not: 'archived' } },
    data: { status: 'archived' }
  });

  return { quizzes: ids.length, questions: questionRows.length };
}

/** Save the admin quizzes snapshot and its relational mirror together, or not at all. */
export async function saveAdminQuizzes(quizzes: Record<string, unknown>[]): Promise<{ updatedAt: Date }> {
  const dataJson = JSON.stringify(quizzes);
  return prisma.$transaction(async (tx) => {
    await syncQuizzes(tx, quizzes);
    return tx.adminSnapshot.upsert({
      where: { key: 'quizzes' },
      create: { key: 'quizzes', dataJson },
      update: { dataJson }
    });
  }, TX_OPTIONS);
}

/** Rebuild the relational mirror from the stored snapshot. Safe to run again at any time. */
export async function migrateQuizzesFromAdminSnapshot(): Promise<{
  quizzes: number;
  questions: number;
}> {
  const row = await prisma.adminSnapshot.findUnique({ where: { key: 'quizzes' } });
  if (!row?.dataJson) return { quizzes: 0, questions: 0 };
  const quizzes = parseAdminQuizzesPayload(JSON.parse(row.dataJson));
  return prisma.$transaction((tx) => syncQuizzes(tx, quizzes), TX_OPTIONS);
}

/** Databases whose snapshot was saved before the mirror existed get it on the first attempt. */
export async function ensureQuizRow(quizId: string): Promise<void> {
  const row = await prisma.quiz.findUnique({ where: { id: quizId }, select: { id: true } });
  if (!row) await migrateQuizzesFromAdminSnapshot();
}
