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

const CSRF = 'csrf-analytics-test';

describe('admin analytics, immutable audit log, and 2FA status routes', () => {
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
  });

  afterEach(async () => {
    await app.close();
  });

  it('DELETE /api/v1/admin/audit is removed (returns 404)', async () => {
    const res = await supertest(app.server)
      .delete('/api/v1/admin/audit')
      .set('Authorization', `Bearer ${adminBearer}`)
      .set('Cookie', `csrf_token=${CSRF}`)
      .set('X-CSRF-Token', CSRF);

    expect(res.status).toBe(404);
    expect(prismaMock.auditLog.deleteMany).not.toHaveBeenCalled();
  });

  it('GET /api/v1/auth/2fa/status enforces super_admin and reports remaining recovery codes', async () => {
    const forbidden = await supertest(app.server)
      .get('/api/v1/auth/2fa/status')
      .set('Authorization', `Bearer ${studentBearer}`);
    expect(forbidden.status).toBe(403);

    prismaMock.userTwoFactor.findUnique.mockResolvedValue({
      userId: 'super-1',
      secret: 'SECRET',
      enabled: true,
      recoveryHashesJson: JSON.stringify(['h1', 'h2', 'h3']),
      updatedAt: new Date()
    });

    const okRes = await supertest(app.server)
      .get('/api/v1/auth/2fa/status')
      .set('Authorization', `Bearer ${adminBearer}`);

    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ enabled: true, recoveryCodesRemaining: 3 });
  });

  it('GET /api/v1/admin/analytics/overview?days=7 returns real aggregated DB stats', async () => {
    const today = new Date();
    prismaMock.user.count
      .mockResolvedValueOnce(20) // total users
      .mockResolvedValueOnce(18) // students
      .mockResolvedValueOnce(19); // active
    prismaMock.subject.count.mockResolvedValue(4);
    prismaMock.course.count
      .mockResolvedValueOnce(6)
      .mockResolvedValueOnce(5);
    prismaMock.lesson.count.mockResolvedValue(40);
    prismaMock.quiz.count
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2);
    prismaMock.questionBankItem.groupBy
      .mockResolvedValueOnce([
        { status: 'published', _count: { _all: 120 } },
        { status: 'draft', _count: { _all: 15 } }
      ] as never)
      .mockResolvedValueOnce([
        { difficulty: 'easy', _count: { _all: 50 } },
        { difficulty: 'medium', _count: { _all: 45 } },
        { difficulty: 'hard', _count: { _all: 25 } }
      ] as never)
      .mockResolvedValueOnce([
        { stage: 'secondary', _count: { _all: 120 } }
      ] as never);
    prismaMock.quizAttempt.count
      .mockResolvedValueOnce(35) // total
      .mockResolvedValueOnce(21); // passed
    prismaMock.quizAttempt.aggregate.mockResolvedValue({
      _count: { _all: 30 },
      _avg: { percentage: 74.6 }
    } as never);
    prismaMock.certificate.count.mockResolvedValue(8);
    prismaMock.refreshToken.count.mockResolvedValue(4);

    prismaMock.user.findMany
      .mockResolvedValueOnce([{ createdAt: today }] as never)
      .mockResolvedValueOnce([
        {
          id: 'u-1',
          name: 'طالب',
          email: 's@test.com',
          role: 'student',
          grade: 'الصف الثالث الثانوي',
          createdAt: today
        }
      ] as never);
    prismaMock.quizAttempt.findMany.mockResolvedValue([{ startedAt: today }] as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ completedAt: today }] as never);
    prismaMock.user.groupBy.mockResolvedValue([
      { grade: 'الصف الثالث الثانوي', _count: { _all: 18 } }
    ] as never);
    prismaMock.quizAttempt.groupBy
      .mockResolvedValueOnce([{ userId: 'u1', _count: { _all: 2 } }, { userId: 'u2', _count: { _all: 1 } }] as never)
      .mockResolvedValueOnce([{ userId: 'u1', _count: { _all: 1 } }] as never);
    prismaMock.certificate.groupBy.mockResolvedValue([{ userId: 'u1', _count: { _all: 1 } }] as never);
    prismaMock.studentQuestionHistory.groupBy.mockResolvedValue([
      {
        questionId: 'q-hard-1',
        _sum: { attemptsCount: 10, correctCount: 2, wrongCount: 8 }
      }
    ] as never);
    prismaMock.questionBankItem.findMany.mockResolvedValue([
      { id: 'q-hard-1', stem: 'سؤال صعب جداً', subjectId: 'subj-phy', difficulty: 'hard' }
    ] as never);
    prismaMock.loginAttempt.findMany.mockResolvedValue([
      { id: 'la-1', emailNorm: 'bad@test.com', ip: '127.0.0.1', createdAt: today }
    ] as never);

    const res = await supertest(app.server)
      .get('/api/v1/admin/analytics/overview?days=7')
      .set('Authorization', `Bearer ${adminBearer}`);

    expect(res.status).toBe(200);
    expect(res.body.days).toBe(7);
    expect(res.body.dailySeries).toHaveLength(7);
    expect(res.body.totals.users).toBe(20);
    expect(res.body.totals.questionsPublished).toBe(120);
    expect(res.body.totals.avgScorePct).toBe(75);
    expect(res.body.totals.passRatePct).toBe(70);
    expect(res.body.questionBankByDifficulty).toEqual({ easy: 50, medium: 45, hard: 25 });
    expect(res.body.funnel).toEqual({
      registered: 18,
      startedPractice: 2,
      completedAttempt: 1,
      earnedCertificate: 1
    });
    expect(res.body.hardestQuestions[0]).toMatchObject({
      questionId: 'q-hard-1',
      stem: 'سؤال صعب جداً',
      wrongRatePct: 80
    });
    expect(res.body.recentFailedLogins[0].email).toBe('bad@test.com');
  });
});
