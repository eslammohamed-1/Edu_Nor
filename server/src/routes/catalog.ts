import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  bootstrapCatalogFromFixturesIfEmpty,
  getActiveCatalogWithQuestionCounts,
  getLearnerCatalogFromDatabase
} from '../lib/catalog-content.js';

const catalogFilterSchema = z.object({
  stage: z.enum(['primary', 'prep', 'secondary']).optional(),
  grade: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  activeOnly: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1')
});

export const catalogRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    '/catalog',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            stage: { type: 'string', enum: ['primary', 'prep', 'secondary'] },
            grade: { type: 'string' },
            subjectId: { type: 'string' },
            activeOnly: { type: 'string' }
          }
        },
        response: {
          200: {
            type: 'object',
            description: 'شجرة الكتالوج للمتعلّم',
            additionalProperties: true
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
      const parsed = catalogFilterSchema.safeParse(req.query ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: 'معاملات الفلترة غير صالحة' });
      }
      await bootstrapCatalogFromFixturesIfEmpty();
      const body = await getLearnerCatalogFromDatabase(parsed.data);
      return reply.send(body);
    }
  );

  app.get(
    '/catalog/active',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            stage: { type: 'string', enum: ['primary', 'prep', 'secondary'] },
            grade: { type: 'string' }
          }
        },
        response: {
          200: {
            type: 'object',
            description: 'الكتالوج الخفيف للصفوف المفعّلة مع أعداد الأسئلة',
            additionalProperties: true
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
      const parsed = z
        .object({
          stage: z.enum(['primary', 'prep', 'secondary']).optional(),
          grade: z.string().min(1).optional()
        })
        .safeParse(req.query ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: 'معاملات الفلترة غير صالحة' });
      }
      await bootstrapCatalogFromFixturesIfEmpty();
      const body = await getActiveCatalogWithQuestionCounts(parsed.data);
      reply.header('Cache-Control', 'public, max-age=60');
      return reply.send(body);
    }
  );
};
