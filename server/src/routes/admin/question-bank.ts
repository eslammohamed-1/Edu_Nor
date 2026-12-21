import type { FastifyPluginAsync } from 'fastify';
import type { ContentStatus, Prisma, QuestionBankItem, QuestionDifficulty } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { preRequireSuperAdmin } from '../../lib/guards.js';
import { writeAuditLog } from '../../lib/audit.js';
import { buildCsvText, buildXlsxBuffer, parseCsvText, parseXlsxBuffer } from '../../lib/spreadsheet.js';
import {
  importDefaultsSchema,
  normalizeAndValidateQuestionInput,
  TEMPLATE_HEADERS,
  TEMPLATE_JSON_SAMPLE,
  TEMPLATE_SAMPLE_ROWS,
  type ImportRowError,
  type NormalizedQuestionBankRecord
} from '../../lib/question-bank-import.js';

const MAX_IMPORT_ROWS = 2000;

async function actorFromRequest(req: { authUser?: { id: string; role: string } }) {
  if (!req.authUser) return { id: undefined, name: 'system', role: 'system' };
  const user = await prisma.user.findUnique({ where: { id: req.authUser.id } });
  return {
    id: req.authUser.id,
    name: user?.name ?? req.authUser.id,
    role: req.authUser.role
  };
}

function serializeItem(row: QuestionBankItem) {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tagsJson) as unknown;
    if (Array.isArray(parsed)) tags = parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    tags = [];
  }
  const payload =
    row.payloadJson && typeof row.payloadJson === 'object' && !Array.isArray(row.payloadJson)
      ? (row.payloadJson as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    stage: row.stage,
    grade: row.grade,
    secondaryTrack: row.secondaryTrack,
    term: row.term,
    subjectId: row.subjectId,
    chapterId: row.chapterId,
    lessonId: row.lessonId,
    type: row.type,
    difficulty: row.difficulty,
    points: row.points,
    stem: row.stem,
    payloadJson: payload,
    explanation: row.explanation,
    learningOutcome: row.learningOutcome,
    tags,
    isFreePreview: row.isFreePreview,
    status: row.status,
    sourceTag: row.sourceTag,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

const listQuerySchema = z.object({
  stage: z.enum(['primary', 'prep', 'secondary']).optional(),
  grade: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  lessonId: z.string().min(1).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  type: z.string().min(1).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  isFreePreview: z.enum(['true', 'false']).optional(),
  sourceTag: z.string().min(1).optional(),
  search: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

const statusPatchSchema = z
  .object({
    status: z.enum(['draft', 'published', 'archived']).optional(),
    isFreePreview: z.boolean().optional()
  })
  .refine((v) => v.status !== undefined || v.isFreePreview !== undefined, {
    message: 'يجب تحديد status أو isFreePreview'
  });

const bulkStatusSchema = z
  .object({
    ids: z.array(z.string().min(1)).min(1).max(500),
    status: z.enum(['draft', 'published', 'archived']).optional(),
    isFreePreview: z.boolean().optional()
  })
  .refine((v) => v.status !== undefined || v.isFreePreview !== undefined, {
    message: 'يجب تحديد status أو isFreePreview'
  });

const importBodySchema = z.object({
  format: z.enum(['json', 'csv', 'xlsx']),
  content: z.unknown(),
  dryRun: z.boolean().default(true),
  defaults: importDefaultsSchema.optional()
});

async function validateForeignKeysSingle(rec: NormalizedQuestionBankRecord): Promise<string | null> {
  if (rec.subjectId) {
    const subj = await prisma.subject.findUnique({ where: { id: rec.subjectId }, select: { id: true } });
    if (!subj) return `المادة غير موجودة: ${rec.subjectId}`;
  }
  if (rec.chapterId) {
    const ch = await prisma.chapter.findUnique({ where: { id: rec.chapterId }, select: { id: true } });
    if (!ch) return `الوحدة غير موجودة: ${rec.chapterId}`;
  }
  if (rec.lessonId) {
    const les = await prisma.lesson.findUnique({ where: { id: rec.lessonId }, select: { id: true } });
    if (!les) return `الدرس غير موجود: ${rec.lessonId}`;
  }
  return null;
}

export const adminQuestionBankRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', preRequireSuperAdmin);

  app.get('/', async (req, reply) => {
    const parsed = listQuerySchema.safeParse(req.query ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'معاملات البحث غير صالحة' });
    }
    const q = parsed.data;
    const where: Prisma.QuestionBankItemWhereInput = {
      ...(q.stage ? { stage: q.stage } : {}),
      ...(q.grade ? { grade: q.grade } : {}),
      ...(q.subjectId ? { subjectId: q.subjectId } : {}),
      ...(q.chapterId ? { chapterId: q.chapterId } : {}),
      ...(q.lessonId ? { lessonId: q.lessonId } : {}),
      ...(q.difficulty ? { difficulty: q.difficulty as QuestionDifficulty } : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(q.status ? { status: q.status as ContentStatus } : {}),
      ...(q.isFreePreview ? { isFreePreview: q.isFreePreview === 'true' } : {}),
      ...(q.sourceTag ? { sourceTag: q.sourceTag } : {}),
      ...(q.search
        ? {
            OR: [
              { stem: { contains: q.search, mode: 'insensitive' } },
              { explanation: { contains: q.search, mode: 'insensitive' } },
              { sourceTag: { contains: q.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const [rows, total, statusGroups] = await Promise.all([
      prisma.questionBankItem.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: q.limit,
        skip: q.offset
      }),
      prisma.questionBankItem.count({ where }),
      prisma.questionBankItem.groupBy({
        by: ['status'],
        _count: { _all: true }
      })
    ]);

    const stats = { total: 0, published: 0, draft: 0, archived: 0 };
    for (const g of statusGroups ?? []) {
      const cnt = g._count._all;
      stats.total += cnt;
      if (g.status === 'published') stats.published = cnt;
      else if (g.status === 'draft') stats.draft = cnt;
      else if (g.status === 'archived') stats.archived = cnt;
    }

    return reply.send({
      items: (rows ?? []).map(serializeItem),
      total,
      stats
    });
  });

  // IMPORTANT: Register /template BEFORE /:id
  app.get('/template', async (req, reply) => {
    const queryParsed = z
      .object({ format: z.enum(['xlsx', 'csv', 'json']).default('xlsx') })
      .safeParse(req.query ?? {});
    const format = queryParsed.success ? queryParsed.data.format : 'xlsx';

    if (format === 'json') {
      return reply
        .header('Content-Type', 'application/json; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="questions-template.json"')
        .send(JSON.stringify(TEMPLATE_JSON_SAMPLE, null, 2));
    }

    if (format === 'csv') {
      const csv = buildCsvText(TEMPLATE_HEADERS, TEMPLATE_SAMPLE_ROWS);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="questions-template.csv"')
        .send(csv);
    }

    const buf = buildXlsxBuffer('Questions', TEMPLATE_HEADERS, TEMPLATE_SAMPLE_ROWS);
    return reply
      .header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )
      .header('Content-Disposition', 'attachment; filename="questions-template.xlsx"')
      .send(buf);
  });

  app.get('/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const row = await prisma.questionBankItem.findUnique({ where: { id } });
    if (!row) return reply.status(404).send({ error: 'السؤال غير موجود' });
    return reply.send({ item: serializeItem(row) });
  });

  app.post('/', async (req, reply) => {
    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    const result = normalizeAndValidateQuestionInput(body);
    if (!result.ok) {
      return reply.status(400).send({
        error: result.errors[0]?.message ?? 'بيانات السؤال غير صالحة',
        errors: result.errors
      });
    }
    const fkErr = await validateForeignKeysSingle(result.data);
    if (fkErr) return reply.status(400).send({ error: fkErr });

    const created = await prisma.questionBankItem.create({
      data: {
        ...result.data,
        payloadJson: result.data.payloadJson as Prisma.InputJsonValue
      }
    });
    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'question_bank.create', actor, {
      type: 'question_bank',
      id: created.id,
      label: created.stem.slice(0, 60)
    });
    return reply.status(201).send({ item: serializeItem(created) });
  });

  app.put('/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const existing = await prisma.questionBankItem.findUnique({ where: { id } });
    if (!existing) return reply.status(404).send({ error: 'السؤال غير موجود' });

    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};

    const merged: Record<string, unknown> = {
      stage: existing.stage,
      grade: existing.grade,
      secondaryTrack: existing.secondaryTrack ?? undefined,
      term: existing.term ?? undefined,
      subjectId: existing.subjectId ?? undefined,
      chapterId: existing.chapterId ?? undefined,
      lessonId: existing.lessonId ?? undefined,
      type: existing.type,
      difficulty: existing.difficulty,
      points: existing.points,
      stem: existing.stem,
      payloadJson: existing.payloadJson,
      explanation: existing.explanation,
      learningOutcome: existing.learningOutcome ?? undefined,
      tags: existing.tagsJson,
      isFreePreview: existing.isFreePreview,
      status: existing.status,
      sourceTag: existing.sourceTag ?? undefined,
      ...body
    };

    const result = normalizeAndValidateQuestionInput(merged);
    if (!result.ok) {
      return reply.status(400).send({
        error: result.errors[0]?.message ?? 'بيانات السؤال غير صالحة',
        errors: result.errors
      });
    }
    const fkErr = await validateForeignKeysSingle(result.data);
    if (fkErr) return reply.status(400).send({ error: fkErr });

    const updated = await prisma.questionBankItem.update({
      where: { id },
      data: {
        ...result.data,
        payloadJson: result.data.payloadJson as Prisma.InputJsonValue
      }
    });
    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'question_bank.update', actor, {
      type: 'question_bank',
      id: updated.id,
      label: updated.stem.slice(0, 60)
    });
    return reply.send({ item: serializeItem(updated) });
  });

  app.patch('/:id/status', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const parsed = statusPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات التحديث غير صالحة' });
    }
    const existing = await prisma.questionBankItem.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return reply.status(404).send({ error: 'السؤال غير موجود' });

    const updated = await prisma.questionBankItem.update({
      where: { id },
      data: {
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.isFreePreview !== undefined
          ? { isFreePreview: parsed.data.isFreePreview }
          : {})
      }
    });
    const actor = await actorFromRequest(req);
    await writeAuditLog(
      req,
      'question_bank.status_change',
      actor,
      { type: 'question_bank', id: updated.id },
      parsed.data
    );
    return reply.send({ item: serializeItem(updated) });
  });

  app.post('/bulk-status', async (req, reply) => {
    const parsed = bulkStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات التحديث الجماعي غير صالحة' });
    }
    const res = await prisma.questionBankItem.updateMany({
      where: { id: { in: parsed.data.ids } },
      data: {
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.isFreePreview !== undefined
          ? { isFreePreview: parsed.data.isFreePreview }
          : {})
      }
    });
    const actor = await actorFromRequest(req);
    await writeAuditLog(
      req,
      'question_bank.bulk_status',
      actor,
      { type: 'question_bank', id: 'bulk' },
      { count: res.count, status: parsed.data.status, isFreePreview: parsed.data.isFreePreview }
    );
    return reply.send({ ok: true, count: res.count });
  });

  app.delete('/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    try {
      await prisma.questionBankItem.delete({ where: { id } });
    } catch {
      return reply.status(404).send({ error: 'السؤال غير موجود' });
    }
    const actor = await actorFromRequest(req);
    await writeAuditLog(req, 'question_bank.delete', actor, { type: 'question_bank', id });
    return reply.status(204).send();
  });

  app.post('/import', { bodyLimit: 10 * 1024 * 1024 }, async (req, reply) => {
    const parsed = importBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'بيانات الاستيراد غير صالحة' });
    }
    const { format, content, dryRun, defaults } = parsed.data;

    let rawRows: Record<string, unknown>[] = [];
    try {
      if (format === 'json') {
        let jsonVal: unknown = content;
        if (typeof content === 'string') {
          jsonVal = JSON.parse(content) as unknown;
        }
        if (Array.isArray(jsonVal)) {
          rawRows = jsonVal.filter(
            (r): r is Record<string, unknown> => r != null && typeof r === 'object' && !Array.isArray(r)
          );
        } else if (
          jsonVal &&
          typeof jsonVal === 'object' &&
          Array.isArray((jsonVal as { questions?: unknown }).questions)
        ) {
          rawRows = ((jsonVal as { questions: unknown[] }).questions).filter(
            (r): r is Record<string, unknown> => r != null && typeof r === 'object' && !Array.isArray(r)
          );
        } else {
          return reply.status(400).send({
            error: 'صيغة JSON يجب أن تكون مصفوفة أسئلة أو كائناً يحتوي على questions[]'
          });
        }
      } else if (format === 'csv') {
        if (typeof content !== 'string') {
          return reply.status(400).send({ error: 'محتوى CSV يجب أن يكون نصاً' });
        }
        rawRows = parseCsvText(content);
      } else {
        if (typeof content !== 'string' || !content.trim()) {
          return reply.status(400).send({ error: 'محتوى ملف Excel (.xlsx) يجب أن يكون base64' });
        }
        const cleanB64 = content.includes('base64,') ? content.split('base64,').pop()! : content;
        const buf = Buffer.from(cleanB64, 'base64');
        rawRows = parseXlsxBuffer(buf);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل قراءة الملف';
      return reply.status(400).send({ error: msg });
    }

    if (rawRows.length === 0) {
      return reply.status(400).send({ error: 'الملف لا يحتوي على أي أسئلة للاستيراد' });
    }
    if (rawRows.length > MAX_IMPORT_ROWS) {
      return reply.status(400).send({
        error: `الحد الأقصى للاستيراد في الدفعة الواحدة هو ${MAX_IMPORT_ROWS} سؤال`
      });
    }

    // Load subjects once to support resolving by ID, Arabic name, or slug
    const subjects = (await prisma.subject.findMany({
      select: { id: true, name: true, slug: true }
    })) ?? [];
    const subjectById = new Set<string>();
    const subjectLookup = new Map<string, string>();
    for (const s of subjects) {
      subjectById.add(s.id);
      subjectLookup.set(s.id.toLowerCase(), s.id);
      subjectLookup.set(s.name.trim().toLowerCase(), s.id);
      subjectLookup.set(s.slug.trim().toLowerCase(), s.id);
    }

    const errors: ImportRowError[] = [];
    const candidates: Array<{ rowNum: number; record: NormalizedQuestionBankRecord }> = [];

    for (let i = 0; i < rawRows.length; i++) {
      const rowNum = i + 1;
      const res = normalizeAndValidateQuestionInput(rawRows[i]!, defaults ?? {}, rowNum);
      if (!res.ok) {
        errors.push(...res.errors);
        continue;
      }
      // Try resolving subjectId by name/slug if provided
      if (res.data.subjectId) {
        const mapped = subjectLookup.get(res.data.subjectId.trim().toLowerCase());
        if (mapped) {
          res.data.subjectId = mapped;
        }
      }
      candidates.push({ rowNum, record: res.data });
    }

    // Bulk validate referenced chapterIds / lessonIds against DB
    const chapterIds = [
      ...new Set(candidates.map((c) => c.record.chapterId).filter((v): v is string => Boolean(v)))
    ];
    const lessonIds = [
      ...new Set(candidates.map((c) => c.record.lessonId).filter((v): v is string => Boolean(v)))
    ];
    const existingChapterIds = new Set<string>();
    const existingLessonIds = new Set<string>();

    if (chapterIds.length > 0) {
      const found = (await prisma.chapter.findMany({
        where: { id: { in: chapterIds } },
        select: { id: true }
      })) ?? [];
      for (const f of found) existingChapterIds.add(f.id);
    }
    if (lessonIds.length > 0) {
      const found = (await prisma.lesson.findMany({
        where: { id: { in: lessonIds } },
        select: { id: true }
      })) ?? [];
      for (const f of found) existingLessonIds.add(f.id);
    }

    const validItems: NormalizedQuestionBankRecord[] = [];
    for (const c of candidates) {
      const rowErrors: ImportRowError[] = [];
      if (c.record.subjectId && subjects.length > 0 && !subjectById.has(c.record.subjectId)) {
        rowErrors.push({
          row: c.rowNum,
          field: 'subjectId',
          message: `المادة غير موجودة: ${c.record.subjectId}`
        });
      }
      if (c.record.chapterId && !existingChapterIds.has(c.record.chapterId)) {
        rowErrors.push({
          row: c.rowNum,
          field: 'chapterId',
          message: `الوحدة غير موجودة: ${c.record.chapterId}`
        });
      }
      if (c.record.lessonId && !existingLessonIds.has(c.record.lessonId)) {
        rowErrors.push({
          row: c.rowNum,
          field: 'lessonId',
          message: `الدرس غير موجود: ${c.record.lessonId}`
        });
      }
      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
      } else {
        validItems.push(c.record);
      }
    }

    const invalidRowsCount = new Set(errors.map((e) => e.row)).size;
    const preview = validItems.slice(0, 50).map((item) => ({
      stage: item.stage,
      grade: item.grade,
      subjectId: item.subjectId,
      type: item.type,
      difficulty: item.difficulty,
      points: item.points,
      stem: item.stem,
      status: item.status,
      isFreePreview: item.isFreePreview,
      sourceTag: item.sourceTag
    }));

    if (dryRun) {
      return reply.send({
        dryRun: true,
        totalRows: rawRows.length,
        validCount: validItems.length,
        invalidCount: invalidRowsCount,
        importedCount: 0,
        errors,
        preview
      });
    }

    if (validItems.length === 0) {
      return reply.status(400).send({
        error: 'لا توجد صفوف صالحة للاستيراد',
        dryRun: false,
        totalRows: rawRows.length,
        validCount: 0,
        invalidCount: invalidRowsCount,
        importedCount: 0,
        errors,
        preview: []
      });
    }

    const created = await prisma.questionBankItem.createMany({
      data: validItems.map((item) => ({
        ...item,
        payloadJson: item.payloadJson as Prisma.InputJsonValue
      }))
    });

    const actor = await actorFromRequest(req);
    await writeAuditLog(
      req,
      'question_bank.bulk_import',
      actor,
      { type: 'question_bank', id: format },
      { format, importedCount: created.count, invalidCount: invalidRowsCount }
    );

    return reply.status(201).send({
      dryRun: false,
      totalRows: rawRows.length,
      validCount: validItems.length,
      invalidCount: invalidRowsCount,
      importedCount: created.count,
      errors,
      preview
    });
  });
};
