import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import type { FastifyInstance } from 'fastify';
import type { QuestionBankItem } from '@prisma/client';
import { signAccessToken } from '../lib/tokens.js';
import { buildCsvText, buildXlsxBuffer, parseXlsxBuffer } from '../lib/spreadsheet.js';
import { TEMPLATE_HEADERS, TEMPLATE_SAMPLE_ROWS } from '../lib/question-bank-import.js';
import { prismaMock, resetPrismaMock } from './utils/prismaMock.js';
import { buildTestApp } from './helpers/testApp.js';

vi.mock('../db.js', () => ({
  prisma: prismaMock
}));

vi.mock('../lib/gamification.js', () => ({
  awardQuizPass: vi.fn(() => Promise.resolve()),
  reconcileAllUserStreaks: vi.fn(() => Promise.resolve())
}));

vi.mock('../lib/certificates.js', () => ({
  tryIssueQuizPassCertificate: vi.fn(() => Promise.resolve(false))
}));

const CSRF = 'csrf-qb-test-token';

function mockQbRow(overrides: Partial<QuestionBankItem> = {}): QuestionBankItem {
  return {
    id: 'qb-1',
    stage: 'secondary',
    grade: 'الصف الثالث الثانوي',
    secondaryTrack: null,
    term: 1,
    subjectId: 'subj-phy',
    chapterId: null,
    lessonId: null,
    type: 'mcq',
    difficulty: 'easy',
    points: 1,
    stem: 'ما وحدة قياس المقاومة الكهربائية؟',
    payloadJson: {
      choices: [
        { id: 'a', label: 'الأمبير', isCorrect: false },
        { id: 'b', label: 'الأوم', isCorrect: true }
      ]
    },
    explanation: 'الأوم',
    learningOutcome: null,
    tagsJson: '["فيزياء"]',
    isFreePreview: true,
    status: 'published',
    sourceTag: 'unit1',
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides
  };
}

describe('admin question bank routes', () => {
  let app: FastifyInstance;
  let adminBearer: string;
  let studentBearer: string;

  beforeEach(async () => {
    resetPrismaMock();
    const built = await buildTestApp();
    app = built.app;
    adminBearer = signAccessToken(
      { sub: 'super-1', role: 'super_admin' },
      built.env.JWT_SECRET,
      900
    );
    studentBearer = signAccessToken(
      { sub: 'stu-1', role: 'student' },
      built.env.JWT_SECRET,
      900
    );
    prismaMock.user.findUnique.mockResolvedValue({ name: 'Super Admin' } as never);
    prismaMock.auditLog.create.mockResolvedValue({} as never);
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects unauthenticated and non-super_admin requests', async () => {
    const r1 = await supertest(app.server).get('/api/v1/admin/question-bank');
    expect(r1.status).toBe(401);

    const r2 = await supertest(app.server)
      .get('/api/v1/admin/question-bank')
      .set('Authorization', `Bearer ${studentBearer}`);
    expect(r2.status).toBe(403);
  });

  it('GET / lists questions with status counts', async () => {
    prismaMock.questionBankItem.findMany.mockResolvedValue([mockQbRow()]);
    prismaMock.questionBankItem.count.mockResolvedValue(1);
    prismaMock.questionBankItem.groupBy.mockResolvedValue([
      { status: 'published', _count: { _all: 5 } },
      { status: 'draft', _count: { _all: 2 } }
    ] as never);

    const res = await supertest(app.server)
      .get('/api/v1/admin/question-bank?stage=secondary&status=published')
      .set('Authorization', `Bearer ${adminBearer}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].tags).toEqual(['فيزياء']);
    expect(res.body.stats).toEqual({ total: 7, published: 5, draft: 2, archived: 0 });
  });

  it('POST, PUT, PATCH status, bulk-status, and DELETE work end to end', async () => {
    prismaMock.subject.findUnique.mockResolvedValue({ id: 'subj-phy' } as never);
    prismaMock.questionBankItem.create.mockResolvedValue(mockQbRow({ id: 'qb-new' }));

    const createRes = await supertest(app.server)
      .post('/api/v1/admin/question-bank')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({
        stage: 'secondary',
        grade: 'الصف الثالث الثانوي',
        subjectId: 'subj-phy',
        type: 'mcq',
        stem: 'ما وحدة قياس المقاومة الكهربائية؟',
        choices: [
          { id: 'a', label: 'الأمبير', isCorrect: false },
          { id: 'b', label: 'الأوم', isCorrect: true }
        ],
        explanation: 'الأوم',
        isFreePreview: true,
        status: 'published'
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.item.id).toBe('qb-new');

    prismaMock.questionBankItem.findUnique.mockResolvedValue(mockQbRow({ id: 'qb-new' }));
    prismaMock.questionBankItem.update.mockResolvedValue(
      mockQbRow({ id: 'qb-new', difficulty: 'hard', status: 'draft' })
    );

    const putRes = await supertest(app.server)
      .put('/api/v1/admin/question-bank/qb-new')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({ difficulty: 'hard', status: 'draft' });

    expect(putRes.status).toBe(200);
    expect(putRes.body.item.difficulty).toBe('hard');

    const patchRes = await supertest(app.server)
      .patch('/api/v1/admin/question-bank/qb-new/status')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({ status: 'archived', isFreePreview: false });

    expect(patchRes.status).toBe(200);

    prismaMock.questionBankItem.updateMany.mockResolvedValue({ count: 2 });
    const bulkRes = await supertest(app.server)
      .post('/api/v1/admin/question-bank/bulk-status')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({ ids: ['qb-1', 'qb-2'], status: 'published' });

    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body).toEqual({ ok: true, count: 2 });

    prismaMock.questionBankItem.delete.mockResolvedValue(mockQbRow({ id: 'qb-new' }));
    const delRes = await supertest(app.server)
      .delete('/api/v1/admin/question-bank/qb-new')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF);

    expect(delRes.status).toBe(204);
  });

  it('GET /template serves valid xlsx, csv, and json templates', async () => {
    const xlsxRes = await supertest(app.server)
      .get('/api/v1/admin/question-bank/template?format=xlsx')
      .set('Authorization', `Bearer ${adminBearer}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');
    const parsedRows = parseXlsxBuffer(xlsxRes.body as Buffer);
    expect(parsedRows.length).toBe(3);

    const csvRes = await supertest(app.server)
      .get('/api/v1/admin/question-bank/template?format=csv')
      .set('Authorization', `Bearer ${adminBearer}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');

    const jsonRes = await supertest(app.server)
      .get('/api/v1/admin/question-bank/template?format=json')
      .set('Authorization', `Bearer ${adminBearer}`);
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers['content-type']).toContain('application/json');
    expect(JSON.parse(jsonRes.text)).toHaveLength(3);
  });

  it('POST /import supports dry-run and commit for JSON, CSV, and XLSX with defaults & validation', async () => {
    prismaMock.subject.findMany.mockResolvedValue([
      { id: 'subj-phy', name: 'الفيزياء', slug: 'physics' }
    ] as never);
    prismaMock.questionBankItem.createMany.mockResolvedValue({ count: 2 });

    // 1. JSON dry-run with Arabic alias + true_false + 1 invalid row
    const jsonDry = await supertest(app.server)
      .post('/api/v1/admin/question-bank/import')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({
        format: 'json',
        dryRun: true,
        defaults: {
          stage: 'secondary',
          grade: 'الصف الثالث الثانوي',
          subjectId: 'subj-phy',
          status: 'draft'
        },
        content: [
          {
            type: 'صح وخطأ',
            stem: 'الأوم وحدة قياس المقاومة.',
            correct: 'صواب',
            difficulty: 'سهل'
          },
          {
            type: 'mcq',
            stem: 'سؤال بدون اختيارات صحيحة',
            choices: [
              { id: 'a', label: '1', isCorrect: false },
              { id: 'b', label: '2', isCorrect: false }
            ]
          }
        ]
      });

    expect(jsonDry.status).toBe(200);
    expect(jsonDry.body.dryRun).toBe(true);
    expect(jsonDry.body.totalRows).toBe(2);
    expect(jsonDry.body.validCount).toBe(1);
    expect(jsonDry.body.invalidCount).toBe(1);
    expect(jsonDry.body.errors[0].row).toBe(2);
    expect(prismaMock.questionBankItem.createMany).not.toHaveBeenCalled();

    // 2. CSV commit
    const csvContent = buildCsvText(
      ['stem', 'type', 'choiceA', 'choiceB', 'correct', 'subject'],
      [
        ['ما عاصمة مصر؟', 'mcq', 'القاهرة', 'الإسكندرية', 'A', 'الفيزياء'],
        ['الماء يغلي عند 100 مئوية', 'true_false', '', '', 'true', 'physics']
      ]
    );

    const csvCommit = await supertest(app.server)
      .post('/api/v1/admin/question-bank/import')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({
        format: 'csv',
        dryRun: false,
        defaults: { stage: 'secondary', grade: 'الصف الثالث الثانوي' },
        content: csvContent
      });

    expect(csvCommit.status).toBe(201);
    expect(csvCommit.body.importedCount).toBe(2);
    expect(prismaMock.questionBankItem.createMany).toHaveBeenCalledTimes(1);

    // 3. XLSX dry-run via base64
    const xlsxBuf = buildXlsxBuffer('Questions', TEMPLATE_HEADERS, TEMPLATE_SAMPLE_ROWS);
    const xlsxDry = await supertest(app.server)
      .post('/api/v1/admin/question-bank/import')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF)
      .send({
        format: 'xlsx',
        dryRun: true,
        content: xlsxBuf.toString('base64')
      });

    expect(xlsxDry.status).toBe(200);
    expect(xlsxDry.body.totalRows).toBe(3);
    expect(xlsxDry.body.validCount).toBe(3);
    expect(xlsxDry.body.invalidCount).toBe(0);
  });
});
