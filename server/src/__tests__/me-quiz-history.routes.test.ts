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

const STUDENT_ID = 'stu-history-1';

describe('me quiz history routes (supertest)', () => {
  let app: FastifyInstance;
  let bearer: string;

  beforeEach(async () => {
    resetPrismaMock();
    const built = await buildTestApp();
    app = built.app;
    bearer = signAccessToken(
      { sub: STUDENT_ID, role: 'student' },
      built.env.JWT_SECRET,
      900
    );
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/me/quiz-attempts returns 401 without auth and paginated list with auth', async () => {
    const unauth = await supertest(app.server).get('/api/v1/me/quiz-attempts');
    expect(unauth.status).toBe(401);

    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: 'att-h1',
        userId: STUDENT_ID,
        quizId: 'qz-1',
        mode: 'practice',
        startedAt: new Date('2026-05-01T10:00:00.000Z'),
        expiresAt: null,
        finishedAt: new Date('2026-05-01T10:05:00.000Z'),
        timedOut: false,
        flaggedQuestionIdsJson: '[]',
        subjectId: 'phy',
        grade: 'الصف الثالث الثانوي',
        score: 8,
        total: 10,
        percentage: 80,
        passed: true,
        metaJson: { v: 1, snapshot: { title: 'فيزياء - الوحدة الأولى' } },
        createdAt: new Date('2026-05-01T10:00:00.000Z')
      }
    ] as never);
    prismaMock.quizAttempt.count.mockResolvedValue(1);

    const res = await supertest(app.server)
      .get('/api/v1/me/quiz-attempts?limit=10&offset=0')
      .set('Authorization', `Bearer ${bearer}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      id: 'att-h1',
      mode: 'practice',
      title: 'فيزياء - الوحدة الأولى',
      percentage: 80,
      passed: true
    });
  });

  it('GET /api/v1/me/quiz-attempts/:id returns reviewQuestions when finished and sanitizes when unfinished', async () => {
    const snapshot = {
      title: 'اختبار',
      questions: [
        {
          id: 'q1',
          type: 'mcq',
          stem: 'Q?',
          explanation: 'Because',
          choices: [
            { id: 'a', label: 'A', isCorrect: true },
            { id: 'b', label: 'B', isCorrect: false }
          ]
        }
      ]
    };

    prismaMock.quizAttempt.findUnique.mockResolvedValue({
      id: 'att-open',
      userId: STUDENT_ID,
      quizId: 'qz-1',
      mode: 'exam',
      startedAt: new Date(),
      expiresAt: null,
      finishedAt: null,
      timedOut: false,
      flaggedQuestionIdsJson: '["q1"]',
      subjectId: 'phy',
      grade: 'الصف الثالث الثانوي',
      score: null,
      total: null,
      percentage: null,
      passed: null,
      metaJson: { v: 1, snapshot },
      createdAt: new Date(),
      answers: []
    } as never);

    const openRes = await supertest(app.server)
      .get('/api/v1/me/quiz-attempts/att-open')
      .set('Authorization', `Bearer ${bearer}`);

    expect(openRes.status).toBe(200);
    expect(openRes.body.reviewQuestions).toBeUndefined();
    expect(openRes.body.questions[0].choices[0]).not.toHaveProperty('isCorrect');
    expect(openRes.body.flaggedQuestionIds).toEqual(['q1']);

    prismaMock.quizAttempt.findUnique.mockResolvedValue({
      id: 'att-done',
      userId: STUDENT_ID,
      quizId: 'qz-1',
      mode: 'exam',
      startedAt: new Date(),
      expiresAt: null,
      finishedAt: new Date(),
      timedOut: false,
      flaggedQuestionIdsJson: '[]',
      subjectId: 'phy',
      grade: 'الصف الثالث الثانوي',
      score: 1,
      total: 1,
      percentage: 100,
      passed: true,
      metaJson: { v: 1, snapshot },
      createdAt: new Date(),
      answers: [
        {
          id: 'ans-1',
          attemptId: 'att-done',
          questionId: 'q1',
          answerPayload: { v: 1, kind: 'raw', value: 'a' },
          isCorrect: true,
          pointsAwarded: 1
        }
      ]
    } as never);

    const doneRes = await supertest(app.server)
      .get('/api/v1/me/quiz-attempts/att-done')
      .set('Authorization', `Bearer ${bearer}`);

    expect(doneRes.status).toBe(200);
    expect(doneRes.body.reviewQuestions[0].choices[0].isCorrect).toBe(true);
    expect(doneRes.body.results[0]).toMatchObject({
      questionId: 'q1',
      isCorrect: true,
      explanation: 'Because'
    });
  });

  it('GET /api/v1/me/question-history/summary aggregates mastery percentages', async () => {
    prismaMock.studentQuestionHistory.findMany.mockResolvedValue([
      {
        attemptsCount: 1,
        correctCount: 1,
        wrongCount: 0,
        lastIsCorrect: true,
        question: { subjectId: 'phy', chapterId: 'ch1', lessonId: 'l1' }
      },
      {
        attemptsCount: 2,
        correctCount: 0,
        wrongCount: 2,
        lastIsCorrect: false,
        question: { subjectId: 'phy', chapterId: 'ch1', lessonId: 'l2' }
      }
    ] as never);

    const res = await supertest(app.server)
      .get('/api/v1/me/question-history/summary')
      .set('Authorization', `Bearer ${bearer}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      answered: 2,
      correct: 1,
      wrong: 1,
      masteryPct: 50
    });
    expect(res.body.bySubject.phy.masteryPct).toBe(50);
    expect(res.body.byLesson.l1.masteryPct).toBe(100);
    expect(res.body.byLesson.l2.masteryPct).toBe(0);
  });

  it('GET /api/v1/me/mistakes returns missed questions with explanations', async () => {
    const unauth = await supertest(app.server).get('/api/v1/me/mistakes');
    expect(unauth.status).toBe(401);

    prismaMock.studentQuestionHistory.findMany.mockResolvedValue([
      {
        wrongCount: 2,
        attemptsCount: 3,
        lastAnsweredAt: new Date('2026-05-02T12:00:00.000Z'),
        question: {
          id: 'qb-1',
          stem: 'ما هو قانون أوم؟',
          type: 'mcq',
          difficulty: 'medium',
          stage: 'secondary',
          grade: 'الصف الثالث الثانوي',
          subjectId: 'phy',
          chapterId: 'ch1',
          lessonId: 'l1',
          explanation: 'V = I × R'
        }
      }
    ] as never);

    const res = await supertest(app.server)
      .get('/api/v1/me/mistakes?subjectId=phy&difficulty=medium')
      .set('Authorization', `Bearer ${bearer}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      questionId: 'qb-1',
      stem: 'ما هو قانون أوم؟',
      wrongCount: 2,
      explanation: 'V = I × R'
    });
  });
});
