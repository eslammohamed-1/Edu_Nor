import type { FastifyPluginAsync } from 'fastify';
import type { Prisma, QuestionDifficulty } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import type { Env } from '../env.js';
import {
  readQuestionPayload,
  listQuestionIdsOnDisk,
  resolveQuestionBankRoot
} from '../lib/question-bank-fs.js';
import { sanitizeQuestionForStudent } from '../lib/question-sanitize.js';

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

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

export const questionsBankPublicRoutes: FastifyPluginAsync<{ env: Env }> = async (
  app,
  { env }
) => {
  const root = resolveQuestionBankRoot(env.QUESTION_BANK_ROOT);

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
      const hasFilters = Boolean(
        f.stage || f.grade || f.subjectId || f.chapterId || f.lessonId || f.difficulty || f.type
      );

      let dbRows: Awaited<ReturnType<typeof prisma.questionBankItem.findMany>> = [];
      try {
        dbRows = await prisma.questionBankItem.findMany({
          where: {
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

      if (Array.isArray(dbRows) && dbRows.length > 0) {
        const sanitized = dbRows.map((row) =>
          sanitizeQuestionForStudent(dbRowToFullQuestion(row))
        );
        return reply.send({ questions: sanitized });
      }

      if (!hasFilters) {
        const ids = listQuestionIdsOnDisk(root);
        const diskQuestions: Record<string, unknown>[] = [];
        for (const id of ids) {
          const rec = asRecord(readQuestionPayload(root, id));
          if (rec) diskQuestions.push(sanitizeQuestionForStudent(rec));
        }
        return reply.send({ questions: diskQuestions });
      }

      return reply.send({ questions: [] });
    }
  );

  app.get(
    '/questions/:id',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        response: {
          200: { type: 'object', additionalProperties: true },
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
      try {
        const row = await prisma.questionBankItem.findFirst({
          where: { id, status: 'published' }
        });
        if (row) {
          return reply.send(sanitizeQuestionForStudent(dbRowToFullQuestion(row)));
        }
      } catch {
        /* fallback to disk */
      }

      const rec = asRecord(readQuestionPayload(root, id));
      if (!rec) return reply.status(404).send({ error: 'السؤال غير موجود' });
      return reply.send(sanitizeQuestionForStudent(rec));
    }
  );
};
