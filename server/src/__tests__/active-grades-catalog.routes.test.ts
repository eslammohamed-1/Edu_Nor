import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import type { FastifyInstance } from 'fastify';
import { signAccessToken } from '../lib/tokens.js';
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

describe('active grades & lightweight catalog routes', () => {
  let app: FastifyInstance;
  let adminBearer: string;

  beforeEach(async () => {
    resetPrismaMock();
    const built = await buildTestApp();
    app = built.app;
    adminBearer = signAccessToken(
      { sub: 'super-1', role: 'super_admin' },
      built.env.JWT_SECRET,
      900
    );
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/catalog/active filters to active grades and attaches question counts', async () => {
    prismaMock.subject.count.mockResolvedValue(2);
    prismaMock.setting.findUnique.mockResolvedValue({
      key: 'active_grades_config',
      valueJson: JSON.stringify({
        activeGrades: [{ stage: 'secondary', grade: 'الصف الثالث الثانوي' }],
        questionBankOnlyMode: true
      }),
      createdAt: new Date(),
      updatedAt: new Date()
    });
    prismaMock.subject.findMany.mockResolvedValue([
      {
        id: 'subj-phy',
        name: 'الفيزياء',
        slug: 'physics',
        icon: 'Atom',
        color: '#1E3A5F',
        stagesJson: '["secondary"]',
        description: '',
        visible: true,
        sortOrder: 1,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]);
    prismaMock.course.findMany.mockResolvedValue([
      {
        id: 'course-sec3',
        subjectId: 'subj-phy',
        stage: 'secondary',
        grade: 'الصف الثالث الثانوي',
        term: 1,
        chapters: [
          {
            id: 'ch-1',
            title: 'الوحدة الأولى',
            order: 1,
            lessons: [
              {
                id: 'les-1',
                chapterId: 'ch-1',
                title: 'قانون أوم',
                description: 'وصف',
                duration: 20,
                type: 'reading',
                order: 1
              }
            ]
          }
        ]
      },
      {
        id: 'course-prep1',
        subjectId: 'subj-phy',
        stage: 'prep',
        grade: 'الصف الأول الإعدادي',
        term: 1,
        chapters: [
          {
            id: 'ch-2',
            title: 'وحدة إعدادي',
            order: 1,
            lessons: [
              {
                id: 'les-2',
                chapterId: 'ch-2',
                title: 'درس إعدادي',
                description: '',
                duration: 15,
                type: 'reading',
                order: 1
              }
            ]
          }
        ]
      }
    ] as unknown as Awaited<ReturnType<typeof prismaMock.course.findMany>>);

    const place = (over: object, n: number) => ({
      stage: 'secondary',
      grade: 'الصف الثالث الثانوي',
      term: 1,
      subjectId: 'subj-phy',
      chapterId: 'ch-1',
      lessonId: 'les-1',
      ...over,
      _count: { _all: n }
    });
    prismaMock.questionBankItem.groupBy.mockResolvedValue([
      place({}, 9),
      place({ lessonId: null }, 2),
      place({ chapterId: null, lessonId: null, term: null }, 1),
      // نفس المادة في صف آخر: لا تُحسب ضمن الصف الثالث الثانوي
      place({ stage: 'prep', grade: 'الصف الأول الإعدادي', chapterId: null, lessonId: null }, 40)
    ] as never);

    const res = await supertest(app.server).get('/api/v1/catalog/active');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    expect(res.body.config.activeGrades).toHaveLength(1);
    expect(res.body.stages).toHaveLength(1);
    expect(res.body.stages[0].slug).toBe('secondary');
    expect(res.body.stages[0].grades[0].name).toBe('الصف الثالث الثانوي');
    expect(res.body.stages[0].grades[0].terms[0].subjects[0].questionCount).toBe(12);
    expect(res.body.stages[0].grades[0].terms[0].subjects[0].lessons[0].questionCount).toBe(9);
    expect(res.body.stages[0].grades[0].terms[0].subjects[0].units).toEqual([
      { id: 'ch-1', title: 'الوحدة الأولى', questionCount: 11 }
    ]);
    expect(res.body.questionCounts.total).toBe(52);
  });

  it('GET and PUT /api/v1/admin/active-grades read and update config for super_admin', async () => {
    prismaMock.setting.findUnique.mockResolvedValue(null);
    prismaMock.course.groupBy.mockResolvedValue([
      { stage: 'secondary', grade: 'الصف الثالث الثانوي', _count: { _all: 3 } }
    ] as never);
    prismaMock.questionBankItem.groupBy.mockResolvedValue([
      { stage: 'secondary', grade: 'الصف الثالث الثانوي', _count: { _all: 40 } }
    ] as never);

    const getRes = await supertest(app.server)
      .get('/api/v1/admin/active-grades')
      .set('Authorization', `Bearer ${adminBearer}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.availableGrades[0]).toEqual({
      stage: 'secondary',
      grade: 'الصف الثالث الثانوي',
      coursesCount: 3,
      questionsCount: 40
    });

    const csrfToken = 'test-csrf-token-123';
    prismaMock.setting.upsert.mockResolvedValue({
      key: 'active_grades_config',
      valueJson: '{}',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    prismaMock.user.findUnique.mockResolvedValue({ name: 'Super Admin' } as never);
    prismaMock.auditLog.create.mockResolvedValue({} as never);

    const putRes = await supertest(app.server)
      .put('/api/v1/admin/active-grades')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${csrfToken}`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        activeGrades: [{ stage: 'secondary', grade: 'الصف الثالث الثانوي' }],
        questionBankOnlyMode: true
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.ok).toBe(true);
    expect(putRes.body.config.activeGrades).toHaveLength(1);
    expect(prismaMock.setting.upsert).toHaveBeenCalled();
  });
});
