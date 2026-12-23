import type { FastifyPluginAsync } from 'fastify';
import type { Prisma, QuestionDifficulty } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import type { Env } from '../env.js';
import { sanitizeQuestionForStudent } from '../lib/question-sanitize.js';
import { visibleQuestionsWhere } from '../lib/subscriptions.js';

const bankQuerySchema = z.object({
  stage: z.string().min(1).optional(),
  grade: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  lessonId: z.string().min(1).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  type: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional()
});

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
  const payload =
    row.payloadJson && typeof row.payloadJson === 'object' && !Array.isArray(row.payloadJson)
      ? (row.payloadJson as Record<string, unknown>)
      : {};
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

export const questionsBankPublicRoutes: FastifyPluginAsync<{ env: Env }> = async (
  app,
  { env }
) => {
  app.get(
    '/questions-bank',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            stage: { type: 'string' },
            grade: { type: 'string' },
            subjectId: { type: 'string' },
            chapterId: { type: 'string' },
            lessonId: { type: 'string' },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            type: { type: 'string' },
            limit: { type: 'number' },
            offset: { type: 'number' }
          }
        },
        response: {
          200: {
            type: 'object',
            properties: { questions: { type: 'array', items: { type: 'object', additionalProperties: true } } },
            required: ['questions']
          },
          400: {
            type: 'object',
            properties: { error: { type: 'string' } },
            required: ['error']
          }
        }
      }
    },
    async (req, reply) => {
      const parsed = bankQuerySchema.safeParse(req.query ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: 'معاملات الفلترة غير صالحة' });
      }
      const f = parsed.data;
      let dbRows: Awaited<ReturnType<typeof prisma.questionBankItem.findMany>> = [];
      try {
        dbRows = await prisma.questionBankItem.findMany({
          where: {
            AND: [await visibleQuestionsWhere(req.authUser, env)],
            status: 'published',
            ...(f.stage ? { stage: f.stage } : {}),
            ...(f.grade ? { grade: f.grade } : {}),
            ...(f.subjectId ? { subjectId: f.subjectId } : {}),
            ...(f.chapterId ? { chapterId: f.chapterId } : {}),
            ...(f.lessonId ? { lessonId: f.lessonId } : {}),
            ...(f.difficulty ? { difficulty: f.difficulty } : {}),
            ...(f.type ? { type: f.type } : {})
          },
          orderBy: { createdAt: 'asc' },
          ...(f.limit != null ? { take: f.limit } : {}),
          ...(f.offset != null ? { skip: f.offset } : {})
        });
      } catch {
        dbRows = [];
      }

      return reply.send({
        questions: dbRows.map((row) => sanitizeQuestionForStudent(dbRowToFullQuestion(row)))
      });
    }
  );

  app.get(
    '/questions/:id',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        response: {
          200: { type: 'object', additionalProperties: true },
          402: {
            type: 'object',
            properties: { error: { type: 'string' }, code: { type: 'string' } },
            required: ['error']
          },
          404: {
            type: 'object',
            properties: { error: { type: 'string' } },
            required: ['error']
          }
        }
      }
    },
    async (req, reply) => {
      const id = (req.params as { id: string }).id;
      const row = await prisma.questionBankItem.findFirst({ where: { id, status: 'published' } });
      if (!row) return reply.status(404).send({ error: 'السؤال غير موجود' });
      const visible = await prisma.questionBankItem.count({
        where: { AND: [{ id }, await visibleQuestionsWhere(req.authUser, env)] }
      });
      if (!visible) {
        return reply.status(402).send({
          error: 'هذا السؤال متاح للمشتركين فقط',
          code: 'PAYWALL_SUBSCRIPTION_REQUIRED'
        });
      }
      return reply.send(sanitizeQuestionForStudent(dbRowToFullQuestion(row)));
    }
  );
};
