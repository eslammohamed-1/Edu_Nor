import type { FastifyPluginAsync } from 'fastify';
import { bootstrapQuizzesSnapshotIfEmpty, getLearnerQuizzesPayload } from '../lib/quiz-content.js';
import { sanitizeQuizForStudent } from '../lib/question-sanitize.js';

export const quizzesPublicRoutes: FastifyPluginAsync = async (app) => {
  /** اختبارات منشورة للمتعلّم (مزامنة مع سوبر الأدمن / الملف المُنشأ في الريبو) — بدون مفاتيح الإجابة. */
  app.get(
    '/quizzes',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: { quizzes: { type: 'array', items: { type: 'object', additionalProperties: true } } },
            required: ['quizzes']
          }
        }
      }
    },
    async (_req, reply) => {
      await bootstrapQuizzesSnapshotIfEmpty();
      const body = await getLearnerQuizzesPayload();
      const sanitized = (body.quizzes as Array<Record<string, unknown>>).map((q) =>
        sanitizeQuizForStudent(q)
      );
      return reply.send({ quizzes: sanitized });
    }
  );
};
