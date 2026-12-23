import type { FastifyPluginAsync } from 'fastify';
import type { Prisma, QuestionDifficulty } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import { loadEnv } from '../env.js';
import { awardQuizPass } from '../lib/gamification.js';
import { tryIssueQuizPassCertificate } from '../lib/certificates.js';
import { findLearnerQuizById } from '../lib/quiz-content.js';
import { ensureQuizRow } from '../lib/sync-quizzes-relational.js';
import {
  parseQuizAnswerEnvelope,
  envelopeToRawString,
  type QuizAnswerEnvelopeV1
} from '../lib/quiz-answer-envelope.js';
import { gradeAnswerJson } from '../lib/quiz-scoring.js';
import { sanitizeQuestionForStudent } from '../lib/question-sanitize.js';
import { getUserEntitlement } from '../lib/subscriptions.js';

const certEnv = loadEnv();

const dynamicFiltersSchema = z.object({
  stage: z.string().min(1).optional(),
  grade: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  lessonId: z.string().min(1).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  type: z.string().min(1).optional(),
  onlyWrong: z.boolean().optional(),
  onlyUnseen: z.boolean().optional(),
  count: z.number().int().min(1).max(100).optional(),
  duration: z.number().int().min(0).max(300).optional(),
  title: z.string().min(1).max(200).optional()
});

const startBodySchema = z
  .object({
    quizId: z.string().min(1).optional(),
    mode: z.enum(['exam', 'practice']).optional(),
    filters: dynamicFiltersSchema.optional()
  })
  .refine((d) => Boolean(d.quizId || d.filters), {
    message: 'يجب تحديد quizId أو filters'
  });

const patchAnswerBodySchema = z.object({
  questionId: z.string().min(1),
  payload: z.unknown()
});

const patchFlagsBodySchema = z.object({
  flaggedQuestionIds: z.array(z.string().min(1)).max(200)
});

const checkAnswerBodySchema = z.object({
  questionId: z.string().min(1),
  payload: z.unknown()
});

type QuizSnapshot = Record<string, unknown>;

function arr(v: unknown): unknown[] | undefined {
  return Array.isArray(v) ? v : undefined;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function dbRowToFullQuestion(row: {
  id: string;
  stage: string;
  grade: string;
  subjectId: string | null;
  chapterId: string | null;
  lessonId: string | null;
  type: string;
  difficulty: QuestionDifficulty;
  points: number;
  stem: string;
  payloadJson: Prisma.JsonValue;
  explanation: string;
  isFreePreview: boolean;
}): Record<string, unknown> {
  const payload = asRecord(row.payloadJson) ?? {};
  return {
    ...payload,
    id: row.id,
    type: row.type,
    stem: row.stem,
    points: row.points,
    difficulty: row.difficulty,
    stage: row.stage,
    grade: row.grade,
    subjectId: row.subjectId ?? undefined,
    chapterId: row.chapterId ?? undefined,
    lessonId: row.lessonId ?? undefined,
    isFreePreview: row.isFreePreview,
    explanation: row.explanation
  };
}

function sampleShuffled<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, count);
}

async function recordStudentQuestionHistory(
  userId: string,
  entries: Array<{ questionId: string; isCorrect: boolean; answerJson: Prisma.InputJsonValue }>
): Promise<void> {
  if (!entries.length) return;
  try {
    const qids = [...new Set(entries.map((e) => e.questionId))];
    const existingBankRows = (await prisma.questionBankItem.findMany({
      where: { id: { in: qids } },
      select: { id: true }
    })) ?? [];
    const bankIdSet = new Set(existingBankRows.map((r) => r.id));
    if (bankIdSet.size === 0) return;

    const now = new Date();
    for (const entry of entries) {
      if (!bankIdSet.has(entry.questionId)) continue;
      await prisma.studentQuestionHistory.upsert({
        where: {
          userId_questionId: {
            userId,
            questionId: entry.questionId
          }
        },
        create: {
          userId,
          questionId: entry.questionId,
          attemptsCount: 1,
          correctCount: entry.isCorrect ? 1 : 0,
          wrongCount: entry.isCorrect ? 0 : 1,
          lastIsCorrect: entry.isCorrect,
          lastAnswerJson: entry.answerJson,
          lastAnsweredAt: now
        },
        update: {
          attemptsCount: { increment: 1 },
          ...(entry.isCorrect
            ? { correctCount: { increment: 1 } }
            : { wrongCount: { increment: 1 } }),
          lastIsCorrect: entry.isCorrect,
          lastAnswerJson: entry.answerJson,
          lastAnsweredAt: now
        }
      });
    }
  } catch {
    /* keep quiz grading resilient if history table is empty/unmocked */
  }
}

export const quizAttemptsRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    '/quiz-attempts',
    {
      schema: {
        description: 'بدء محاولة اختبار أو جلسة تدريب ديناميكية من بنك الأسئلة',
        body: {
          type: 'object',
          properties: {
            quizId: { type: 'string' },
            mode: { type: 'string', enum: ['exam', 'practice'] },
            filters: { type: 'object', additionalProperties: true }
          }
        },
        response: {
          201: {
            type: 'object',
            properties: {
              attemptId: { type: 'string' },
              quizId: { type: 'string', nullable: true },
              mode: { type: 'string' },
              startedAt: { type: 'string' },
              expiresAt: { type: 'string', nullable: true },
              duration: { type: 'number' },
              passingScore: { type: 'number' },
              title: { type: 'string' },
              paywallNotice: { type: 'string' },
              questions: { type: 'array', items: { type: 'object', additionalProperties: true } }
            }
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } },
          402: {
            type: 'object',
            properties: {
              error: { type: 'string' },
              code: { type: 'string' },
              dailyUsed: { type: 'number' },
              dailyLimit: { type: 'number' }
            }
          },
          403: { type: 'object', properties: { error: { type: 'string' } } },
          404: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const parsed = startBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'quizId أو filters مطلوب' });
      }

      const u = await prisma.user.findUnique({ where: { id: user.id }, select: { banned: true } });
      if (!u || u.banned) {
        return reply.status(403).send({ error: 'الحساب غير مصرّح له' });
      }

      const mode = parsed.data.mode ?? 'exam';
      let quizId: string | null = parsed.data.quizId ?? null;
      let snapshot: QuizSnapshot;
      let subjectId: string | null = null;
      let grade: string | null = null;
      let paywallNotice: string | undefined;

      if (quizId) {
        const found = await findLearnerQuizById(quizId);
        if (!found) {
          return reply.status(404).send({ error: 'الاختبار غير موجود أو غير متاح' });
        }
        await ensureQuizRow(quizId);
        snapshot = found;
        subjectId = typeof found.subjectId === 'string' ? found.subjectId : null;
        grade = typeof found.grade === 'string' ? found.grade : null;
      } else {
        const f = parsed.data.filters!;
        let count = f.count ?? 10;
        const baseWhere: Prisma.QuestionBankItemWhereInput = {
          status: 'published',
          ...(f.stage ? { stage: f.stage } : {}),
          ...(f.grade ? { grade: f.grade } : {}),
          ...(f.subjectId ? { subjectId: f.subjectId } : {}),
          ...(f.chapterId ? { chapterId: f.chapterId } : {}),
          ...(f.lessonId ? { lessonId: f.lessonId } : {}),
          ...(f.difficulty ? { difficulty: f.difficulty } : {}),
          ...(f.type ? { type: f.type } : {})
        };
        const where: Prisma.QuestionBankItemWhereInput = { ...baseWhere };

        const entitlement = await getUserEntitlement(user.id, user.role, certEnv);
        const hasAccess =
          !entitlement.paywallEnabled ||
          entitlement.canAccessScope({
            stage: f.stage ?? null,
            grade: f.grade ?? null,
            subjectId: f.subjectId ?? null
          });

        if (!hasAccess) {
          if (entitlement.dailyRemaining !== null && entitlement.dailyRemaining <= 0) {
            return reply.status(402).send({
              error:
                'لقد وصلت للحد اليومي المجاني للأسئلة. اشترك في باقة أو فعّل كود اشتراك للمتابعة بدون حدود.',
              code: 'PAYWALL_DAILY_LIMIT',
              dailyUsed: entitlement.dailyUsed,
              dailyLimit: entitlement.dailyLimit
            });
          }
          if (entitlement.allowFreePreviewAlways) {
            where.isFreePreview = true;
          } else {
            return reply.status(402).send({
              error: 'هذا المحتوى متاح للمشتركين فقط. اشترك في باقة أو فعّل كود اشتراك للمتابعة.',
              code: 'PAYWALL_SUBSCRIPTION_REQUIRED',
              dailyUsed: entitlement.dailyUsed,
              dailyLimit: entitlement.dailyLimit
            });
          }
        }

        if (f.onlyWrong) {
          const wrongRows = (await prisma.studentQuestionHistory.findMany({
            where: { userId: user.id, lastIsCorrect: false },
            select: { questionId: true }
          })) ?? [];
          const wrongIds = wrongRows.map((r) => r.questionId);
          if (!wrongIds.length) {
            return reply.status(404).send({ error: 'لا توجد أسئلة خاطئة سابقة مطابقة للفلتر' });
          }
          where.id = { in: wrongIds };
        } else if (f.onlyUnseen) {
          const seenRows = (await prisma.studentQuestionHistory.findMany({
            where: { userId: user.id },
            select: { questionId: true }
          })) ?? [];
          const seenIds = seenRows.map((r) => r.questionId);
          if (seenIds.length) {
            where.id = { notIn: seenIds };
          }
        }

        const matchedRows = (await prisma.questionBankItem.findMany({
          where,
          take: Math.max(count * 3, 100)
        })) ?? [];

        if (!matchedRows.length) {
          if (!hasAccess && where.isFreePreview === true) {
            const paidRowsCount = await prisma.questionBankItem
              .count({ where: baseWhere })
              .catch(() => 0);
            if (typeof paidRowsCount === 'number' && paidRowsCount > 0) {
              return reply.status(402).send({
                error:
                  'الأسئلة المتاحة في هذا القسم للمشتركين فقط. اشترك في باقة أو فعّل كود اشتراك لفتحها بالكامل.',
                code: 'PAYWALL_SUBSCRIPTION_REQUIRED',
                dailyUsed: entitlement.dailyUsed,
                dailyLimit: entitlement.dailyLimit
              });
            }
          }
          return reply.status(404).send({ error: 'لا توجد أسئلة مطابقة للفلتر المحدد' });
        }

        if (!hasAccess && entitlement.dailyRemaining !== null) {
          count = Math.min(count, entitlement.dailyRemaining);
          paywallNotice = `النسخة المجانية: تُعرض أسئلة المعاينة المجانية فقط (المتبقي لك اليوم: ${entitlement.dailyRemaining} سؤال).`;
        }

        const duration = f.duration ?? Math.max(5, Math.ceil(count * 1.5));
        const picked = sampleShuffled(matchedRows, count);
        const fullQuestions = picked.map((r) => dbRowToFullQuestion(r));
        subjectId = f.subjectId ?? null;
        grade = f.grade ?? null;
        quizId = null;
        snapshot = {
          id: null,
          title: f.title ?? (mode === 'practice' ? 'جلسة تدريب مخصّصة' : 'اختبار مخصّص'),
          subjectId: subjectId ?? '',
          grade: grade ?? '',
          duration,
          passingScore: 60,
          questions: fullQuestions
        };
      }

      const rawDuration = Number(snapshot.duration ?? 0);
      const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
      const passingScore = Number(snapshot.passingScore ?? 60) || 60;
      const title = typeof snapshot.title === 'string' ? snapshot.title : '';
      const expiresAt =
        mode === 'exam' && duration > 0
          ? new Date(Date.now() + duration * 60_000 + 30_000)
          : null;

      const row = await prisma.quizAttempt.create({
        data: {
          userId: user.id,
          quizId,
          mode,
          expiresAt,
          subjectId,
          grade,
          metaJson: { v: 1, snapshot } as Prisma.InputJsonValue
        }
      });

      const fullQuestions = (arr(snapshot.questions) ?? []).filter(
        (q): q is Record<string, unknown> => asRecord(q) !== null
      );
      const sanitizedQuestions = fullQuestions.map((q) =>
        sanitizeQuestionForStudent(q, { seed: row.id })
      );

      return reply.status(201).send({
        attemptId: row.id,
        quizId: row.quizId ?? quizId,
        mode,
        startedAt: row.startedAt.toISOString(),
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        duration,
        passingScore,
        title,
        ...(paywallNotice ? { paywallNotice } : {}),
        questions: sanitizedQuestions
      });
    }
  );

  app.patch(
    '/quiz-attempts/:attemptId/answer',
    {
      schema: {
        description: 'حفظ إجابة وسيطة',
        params: {
          type: 'object',
          required: ['attemptId'],
          properties: { attemptId: { type: 'string' } }
        },
        body: {
          type: 'object',
          required: ['questionId', 'payload'],
          properties: {
            questionId: { type: 'string' },
            payload: { type: 'object', additionalProperties: true }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: { ok: { type: 'boolean' } }
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } },
          403: { type: 'object', properties: { error: { type: 'string' } } },
          404: { type: 'object', properties: { error: { type: 'string' } } },
          409: {
            type: 'object',
            properties: {
              error: { type: 'string' },
              code: { type: 'string' }
            }
          }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const attemptId = (req.params as { attemptId: string }).attemptId;
      const parsed = patchAnswerBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'جسم الطلب غير صالح' });
      }

      const attempt = await prisma.quizAttempt.findUnique({ where: { id: attemptId } });
      if (!attempt || attempt.userId !== user.id) {
        return reply.status(404).send({ error: 'المحاولة غير موجودة' });
      }
      if (attempt.finishedAt != null) {
        return reply.status(409).send({ error: 'المحاولة مُسلَّمة مسبقًا' });
      }
      if (
        attempt.mode === 'exam' &&
        attempt.expiresAt != null &&
        new Date() > attempt.expiresAt
      ) {
        return reply.status(409).send({
          error: 'انتهى وقت الاختبار',
          code: 'ATTEMPT_EXPIRED'
        });
      }

      let envelope: QuizAnswerEnvelopeV1;
      try {
        envelope = parseQuizAnswerEnvelope(parsed.data.payload);
      } catch {
        return reply.status(400).send({ error: 'صيغة الإجابة غير صالحة' });
      }

      const meta = attempt.metaJson as { v?: number; snapshot?: QuizSnapshot } | null;
      const snap = meta?.snapshot;
      const questions = snap != null ? arr(snap.questions) : undefined;
      if (!questions || !questions.length) {
        return reply.status(400).send({ error: 'لقطة الاختبار تالفة' });
      }

      const qid = parsed.data.questionId;
      const allowed = questions.some((q) => {
        const o = q as Record<string, unknown>;
        return String(o.id ?? '') === qid;
      });
      if (!allowed) {
        return reply.status(400).send({ error: 'معرّف السؤال لا ينتمي لهذا الاختبار' });
      }

      const payloadJson = envelope as unknown as Prisma.InputJsonValue;

      const existing = await prisma.quizAttemptAnswer.findFirst({
        where: { attemptId, questionId: qid }
      });

      if (existing) {
        await prisma.quizAttemptAnswer.update({
          where: { id: existing.id },
          data: {
            answerPayload: payloadJson,
            isCorrect: null,
            pointsAwarded: null
          }
        });
      } else {
        await prisma.quizAttemptAnswer.create({
          data: {
            attemptId,
            questionId: qid,
            answerPayload: payloadJson
          }
        });
      }

      return reply.send({ ok: true });
    }
  );

  app.patch(
    '/quiz-attempts/:attemptId/flags',
    {
      schema: {
        description: 'حفظ الأسئلة المؤجّلة للمراجعة (Flag)',
        params: {
          type: 'object',
          required: ['attemptId'],
          properties: { attemptId: { type: 'string' } }
        },
        body: {
          type: 'object',
          required: ['flaggedQuestionIds'],
          properties: {
            flaggedQuestionIds: { type: 'array', items: { type: 'string' } }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              flaggedQuestionIds: { type: 'array', items: { type: 'string' } }
            }
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } },
          404: { type: 'object', properties: { error: { type: 'string' } } },
          409: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const attemptId = (req.params as { attemptId: string }).attemptId;
      const parsed = patchFlagsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'جسم الطلب غير صالح' });
      }

      const attempt = await prisma.quizAttempt.findUnique({ where: { id: attemptId } });
      if (!attempt || attempt.userId !== user.id) {
        return reply.status(404).send({ error: 'المحاولة غير موجودة' });
      }
      if (attempt.finishedAt != null) {
        return reply.status(409).send({ error: 'المحاولة مُسلَّمة مسبقًا' });
      }

      const uniqueIds = [...new Set(parsed.data.flaggedQuestionIds)];
      await prisma.quizAttempt.update({
        where: { id: attemptId },
        data: { flaggedQuestionIdsJson: JSON.stringify(uniqueIds) }
      });

      return reply.send({ ok: true, flaggedQuestionIds: uniqueIds });
    }
  );

  app.post(
    '/quiz-attempts/:attemptId/check',
    {
      schema: {
        description: 'تصحيح فوري لسؤال واحد في وضع التدريب (practice) فقط',
        params: {
          type: 'object',
          required: ['attemptId'],
          properties: { attemptId: { type: 'string' } }
        },
        body: {
          type: 'object',
          required: ['questionId', 'payload'],
          properties: {
            questionId: { type: 'string' },
            payload: { type: 'object', additionalProperties: true }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              questionId: { type: 'string' },
              isCorrect: { type: 'boolean' },
              explanation: { type: 'string' },
              reviewQuestion: { type: 'object', additionalProperties: true }
            }
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } },
          404: { type: 'object', properties: { error: { type: 'string' } } },
          409: { type: 'object', properties: { error: { type: 'string' } } }
        }
      }
    },
    async (req, reply) => {
      const user = req.authUser;
      if (!user) return reply.status(401).send({ error: 'مطلوب تسجيل الدخول' });

      const attemptId = (req.params as { attemptId: string }).attemptId;
      const parsed = checkAnswerBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'جسم الطلب غير صالح' });
      }

      const attempt = await prisma.quizAttempt.findUnique({ where: { id: attemptId } });
      if (!attempt || attempt.userId !== user.id) {
        return reply.status(404).send({ error: 'المحاولة غير موجودة' });
      }
      if (attempt.finishedAt != null) {
        return reply.status(409).send({ error: 'المحاولة مُسلَّمة مسبقًا' });
      }
      if (attempt.mode !== 'practice') {
        return reply.status(400).send({ error: 'التصحيح الفوري متاح في وضع التدريب فقط' });
      }

      let envelope: QuizAnswerEnvelopeV1;
      try {
        envelope = parseQuizAnswerEnvelope(parsed.data.payload);
      } catch {
        return reply.status(400).send({ error: 'صيغة الإجابة غير صالحة' });
      }

      const meta = attempt.metaJson as { v?: number; snapshot?: QuizSnapshot } | null;
      const snap = meta?.snapshot;
      const questions = snap != null ? arr(snap.questions) : undefined;
      if (!questions || !questions.length) {
        return reply.status(400).send({ error: 'لقطة الاختبار تالفة' });
      }

      const qid = parsed.data.questionId;
      const question = questions.find((q) => String((q as Record<string, unknown>).id ?? '') === qid) as
        | Record<string, unknown>
        | undefined;
      if (!question) {
        return reply.status(400).send({ error: 'معرّف السؤال لا ينتمي لهذه الجلسة' });
      }

      const raw = envelopeToRawString(envelope);
      const isCorrect = gradeAnswerJson(question, raw);
      const payloadJson = envelope as unknown as Prisma.InputJsonValue;

      const existing = await prisma.quizAttemptAnswer.findFirst({
        where: { attemptId, questionId: qid }
      });
      if (existing) {
        await prisma.quizAttemptAnswer.update({
          where: { id: existing.id },
          data: {
            answerPayload: payloadJson,
            isCorrect,
            pointsAwarded: isCorrect ? 1 : 0
          }
        });
      } else {
        await prisma.quizAttemptAnswer.create({
          data: {
            attemptId,
            questionId: qid,
            answerPayload: payloadJson,
            isCorrect,
            pointsAwarded: isCorrect ? 1 : 0
          }
        });
      }

      await recordStudentQuestionHistory(user.id, [
        { questionId: qid, isCorrect, answerJson: payloadJson }
      ]);

      return reply.send({
        questionId: qid,
        isCorrect,
        explanation: typeof question.explanation === 'string' ? question.explanation : '',
        reviewQuestion: question
      });
    }
  );

  app.post(
    '/quiz-attempts/:attemptId/submit',
    {
      schema: {
        description: 'تسليم نهائي مع تصحيح وإرجاع الشرح والمراجعة',
        params: {
          type: 'object',
          required: ['attemptId'],
          properties: { attemptId: { type: 'string' } }
        },
        response: {
          200: {
            type: 'object',
            properties: {
              score: { type: 'number' },
              total: { type: 'number' },
              percentage: { type: 'number' },
              passed: { type: 'boolean' },
              finishedAt: { type: 'string' },
              timedOut: { type: 'boolean' },
              results: { type: 'array', items: { type: 'object', additionalProperties: true } },
              reviewQuestions: { type: 'array', items: { type: 'object', additionalProperties: true } }
            }
          },
          400: { type: 'object', properties: { error: { type: 'string' } } },
          401: { type: 'object', properties: { error: { type: 'string' } } },
          404: { type: 'object', properties: { error: { type: 'string' } } },
          409: { type: 'object', properties: { error: { type: 'string' } } }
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
      if (attempt.finishedAt != null) {
        return reply.status(409).send({ error: 'المحاولة مُسلَّمة مسبقًا' });
      }

      const meta = attempt.metaJson as { v?: number; snapshot?: QuizSnapshot } | null;
      const snap = meta?.snapshot;
      const questions = snap != null ? arr(snap.questions) : undefined;
      if (!questions || !questions.length) {
        return reply.status(400).send({ error: 'لقطة الاختبار تالفة' });
      }

      const timedOut = Boolean(
        attempt.mode === 'exam' && attempt.expiresAt != null && new Date() > attempt.expiresAt
      );

      const byQuestion = new Map<string, QuizAnswerEnvelopeV1>();
      for (const a of attempt.answers) {
        try {
          const env = parseQuizAnswerEnvelope(a.answerPayload);
          byQuestion.set(a.questionId, env);
        } catch {
          /* يُعدّ خطأ في التصحيح */
        }
      }

      let score = 0;
      const total = questions.length;
      const passingScore = Number(snap?.passingScore ?? 60);
      const results: Array<{
        questionId: string;
        isCorrect: boolean;
        pointsAwarded: number;
        explanation: string;
      }> = [];
      const historyEntries: Array<{
        questionId: string;
        isCorrect: boolean;
        answerJson: Prisma.InputJsonValue;
      }> = [];

      for (const item of questions) {
        const q = item as Record<string, unknown>;
        const qid = String(q.id ?? '');
        const env = byQuestion.get(qid);
        const raw = env != null ? envelopeToRawString(env) : null;
        const ok = gradeAnswerJson(q, raw);
        const pointsAwarded = ok ? 1 : 0;

        if (ok) score += 1;

        results.push({
          questionId: qid,
          isCorrect: ok,
          pointsAwarded,
          explanation: typeof q.explanation === 'string' ? q.explanation : ''
        });

        const answerJson = (env ?? { v: 1, kind: 'raw', value: '' }) as Prisma.InputJsonValue;
        historyEntries.push({
          questionId: qid,
          isCorrect: ok,
          answerJson
        });

        const row = await prisma.quizAttemptAnswer.findFirst({
          where: { attemptId, questionId: qid }
        });
        if (row) {
          await prisma.quizAttemptAnswer.update({
            where: { id: row.id },
            data: {
              isCorrect: ok,
              pointsAwarded
            }
          });
        } else {
          await prisma.quizAttemptAnswer.create({
            data: {
              attemptId,
              questionId: qid,
              answerPayload: { v: 1, kind: 'raw', value: '' },
              isCorrect: ok,
              pointsAwarded
            }
          });
        }
      }

      const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
      const passed = percentage >= passingScore;

      const finishedAt = new Date();
      await prisma.quizAttempt.update({
        where: { id: attemptId },
        data: {
          finishedAt,
          score,
          total,
          percentage,
          passed,
          timedOut
        }
      });

      await recordStudentQuestionHistory(user.id, historyEntries);

      if (passed) {
        // التدريب يكشف الإجابات قبل التسليم، فالشهادة من وضع الاختبار فقط
        if (attempt.quizId && attempt.mode === 'exam') {
          void tryIssueQuizPassCertificate(certEnv, user.id, attempt.quizId).catch((err) => {
            req.log.warn({ err }, 'issue quiz certificate failed');
          });
        }
        const hints = {
          clientDateHeader:
            typeof req.headers['x-client-date'] === 'string' ? req.headers['x-client-date'] : undefined
        };
        void awardQuizPass(user.id, hints).catch((err) => {
          req.log.warn({ err }, 'gamification quiz award failed');
        });
      }

      return reply.send({
        score,
        total,
        percentage,
        passed,
        finishedAt: finishedAt.toISOString(),
        timedOut,
        results,
        reviewQuestions: questions
      });
    }
  );
};
