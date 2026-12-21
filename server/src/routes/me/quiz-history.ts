import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { envelopeToRawString, parseQuizAnswerEnvelope } from '../../lib/quiz-answer-envelope.js';
import { sanitizeQuestionForStudent } from '../../lib/question-sanitize.js';

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function parseFlagged(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const meQuizHistoryRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    '/me/quiz-attempts',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            limit: { type: 'number' },
            offset: { type: 'number' }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              items: { type: 'array', items: { type: 'object', additionalProperties: true } },
              total: { type: 'number' }
            },
            required: ['items', 'total']
          },
          401: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const q = z
        .object({
          limit: z.coerce.number().int().min(1).max(100).default(20),
          offset: z.coerce.number().int().min(0).default(0)
        })
        .parse(req.query ?? {});

      const [rows, total] = await Promise.all([
        prisma.quizAttempt.findMany({
          where: { userId: user.id },
          orderBy: { startedAt: 'desc' },
          take: q.limit,
          skip: q.offset
        }),
        prisma.quizAttempt.count({ where: { userId: user.id } })
      ]);

      const items = (rows ?? []).map((row) => {
        const meta = asRecord(row.metaJson);
        const snap = meta ? asRecord(meta.snapshot) : null;
        return {
          id: row.id,
          quizId: row.quizId,
          mode: row.mode,
          title: typeof snap?.title === 'string' ? snap.title : '',
          subjectId: row.subjectId ?? (typeof snap?.subjectId === 'string' ? snap.subjectId : null),
          grade: row.grade ?? (typeof snap?.grade === 'string' ? snap.grade : null),
          startedAt: row.startedAt.toISOString(),
          expiresAt: row.expiresAt?.toISOString() ?? null,
          finishedAt: row.finishedAt?.toISOString() ?? null,
          score: row.score,
          total: row.total,
          percentage: row.percentage,
          passed: row.passed,
          timedOut: row.timedOut
        };
      });

      return reply.send({ items, total: total ?? items.length });
    }
  );

  app.get(
    '/me/quiz-attempts/:attemptId',
    {
      schema: {
        params: {
          type: 'object',
          required: ['attemptId'],
          properties: { attemptId: { type: 'string' } }
        },
        response: {
          200: { type: 'object', additionalProperties: true },
          401: { type: 'object', properties: { error: { type: 'string' } } },
          404: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const attemptId = (req.params as { attemptId: string }).attemptId;
      const attempt = await prisma.quizAttempt.findUnique({
        where: { id: attemptId },
        include: { answers: true }
      });

      if (!attempt || attempt.userId !== user.id) {
        return reply.status(404).send({ error: 'المحاولة غير موجودة' });
      }

      const meta = asRecord(attempt.metaJson);
      const snap = meta ? asRecord(meta.snapshot) : null;
      const fullQuestions = Array.isArray(snap?.questions)
        ? snap!.questions.filter((q): q is Record<string, unknown> => asRecord(q) !== null)
        : [];
      const isFinished = attempt.finishedAt != null;

      const answers = (attempt.answers ?? []).map((a) => {
        let value: string | null = null;
        try {
          value = envelopeToRawString(parseQuizAnswerEnvelope(a.answerPayload));
        } catch {
          value = null;
        }
        return {
          questionId: a.questionId,
          value,
          isCorrect: isFinished ? a.isCorrect : null,
          pointsAwarded: isFinished ? a.pointsAwarded : null
        };
      });

      const results = isFinished
        ? fullQuestions.map((q) => {
            const qid = String(q.id ?? '');
            const ansRow = (attempt.answers ?? []).find((a) => a.questionId === qid);
            return {
              questionId: qid,
              isCorrect: ansRow?.isCorrect ?? false,
              pointsAwarded: ansRow?.pointsAwarded ?? 0,
              explanation: typeof q.explanation === 'string' ? q.explanation : ''
            };
          })
        : [];

      const responseQuestions = isFinished
        ? fullQuestions
        : fullQuestions.map((q) => sanitizeQuestionForStudent(q, { seed: attempt.id }));

      return reply.send({
        id: attempt.id,
        quizId: attempt.quizId,
        mode: attempt.mode,
        title: typeof snap?.title === 'string' ? snap.title : '',
        subjectId: attempt.subjectId,
        grade: attempt.grade,
        startedAt: attempt.startedAt.toISOString(),
        expiresAt: attempt.expiresAt?.toISOString() ?? null,
        finishedAt: attempt.finishedAt?.toISOString() ?? null,
        score: attempt.score,
        total: attempt.total,
        percentage: attempt.percentage,
        passed: attempt.passed,
        timedOut: attempt.timedOut,
        flaggedQuestionIds: parseFlagged(attempt.flaggedQuestionIdsJson),
        answers,
        results,
        ...(isFinished ? { reviewQuestions: responseQuestions } : { questions: responseQuestions })
      });
    }
  );

  app.get(
    '/me/question-history/summary',
    {
      schema: {
        response: {
          200: { type: 'object', additionalProperties: true },
          401: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      let rows: Array<{
        attemptsCount: number;
        correctCount: number;
        wrongCount: number;
        lastIsCorrect: boolean;
        question: {
          subjectId: string | null;
          chapterId: string | null;
          lessonId: string | null;
        };
      }> = [];

      try {
        rows = (await prisma.studentQuestionHistory.findMany({
          where: { userId: user.id },
          select: {
            attemptsCount: true,
            correctCount: true,
            wrongCount: true,
            lastIsCorrect: true,
            question: {
              select: {
                subjectId: true,
                chapterId: true,
                lessonId: true
              }
            }
          }
        })) ?? [];
      } catch {
        rows = [];
      }

      type Bucket = { answered: number; correct: number; wrong: number; masteryPct: number };
      const bump = (map: Record<string, Bucket>, key: string | null, isCorrect: boolean) => {
        if (!key) return;
        const b = map[key] ?? { answered: 0, correct: 0, wrong: 0, masteryPct: 0 };
        b.answered += 1;
        if (isCorrect) b.correct += 1;
        else b.wrong += 1;
        b.masteryPct = Math.round((b.correct / b.answered) * 100);
        map[key] = b;
      };

      const bySubject: Record<string, Bucket> = {};
      const byChapter: Record<string, Bucket> = {};
      const byLesson: Record<string, Bucket> = {};
      let correct = 0;
      let wrong = 0;

      for (const r of rows) {
        if (r.lastIsCorrect) correct += 1;
        else wrong += 1;
        bump(bySubject, r.question.subjectId, r.lastIsCorrect);
        bump(byChapter, r.question.chapterId, r.lastIsCorrect);
        bump(byLesson, r.question.lessonId, r.lastIsCorrect);
      }

      const answered = rows.length;
      return reply.send({
        answered,
        correct,
        wrong,
        masteryPct: answered > 0 ? Math.round((correct / answered) * 100) : 0,
        bySubject,
        byChapter,
        byLesson
      });
    }
  );

  app.get(
    '/me/mistakes',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            subjectId: { type: 'string' },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            limit: { type: 'number' }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              items: { type: 'array', items: { type: 'object', additionalProperties: true } },
              total: { type: 'number' }
            },
            required: ['items', 'total']
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const parsed = z
        .object({
          subjectId: z.string().min(1).optional(),
          difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
          limit: z.coerce.number().int().min(1).max(200).default(50)
        })
        .safeParse(req.query ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: 'معاملات الفلترة غير صالحة' });
      }
      const f = parsed.data;

      let rows: Array<{
        wrongCount: number;
        attemptsCount: number;
        lastAnsweredAt: Date;
        question: {
          id: string;
          stem: string;
          type: string;
          difficulty: string;
          stage: string;
          grade: string;
          subjectId: string | null;
          chapterId: string | null;
          lessonId: string | null;
          explanation: string;
        };
      }> = [];

      try {
        rows = (await prisma.studentQuestionHistory.findMany({
          where: {
            userId: user.id,
            lastIsCorrect: false,
            question: {
              status: 'published',
              ...(f.subjectId ? { subjectId: f.subjectId } : {}),
              ...(f.difficulty ? { difficulty: f.difficulty } : {})
            }
          },
          orderBy: { lastAnsweredAt: 'desc' },
          take: f.limit,
          include: {
            question: {
              select: {
                id: true,
                stem: true,
                type: true,
                difficulty: true,
                stage: true,
                grade: true,
                subjectId: true,
                chapterId: true,
                lessonId: true,
                explanation: true
              }
            }
          }
        })) ?? [];
      } catch {
        rows = [];
      }

      const items = rows.map((r) => ({
        questionId: r.question.id,
        stem: r.question.stem,
        type: r.question.type,
        difficulty: r.question.difficulty,
        stage: r.question.stage,
        grade: r.question.grade,
        subjectId: r.question.subjectId,
        chapterId: r.question.chapterId,
        lessonId: r.question.lessonId,
        explanation: r.question.explanation,
        wrongCount: r.wrongCount,
        attemptsCount: r.attemptsCount,
        lastAnsweredAt: r.lastAnsweredAt.toISOString()
      }));

      return reply.send({ items, total: items.length });
    }
  );
};
