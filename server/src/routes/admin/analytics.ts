import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { preRequireSuperAdmin } from '../../lib/guards.js';

function utcDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function buildDayBuckets(days: number, now: Date) {
  const buckets = new Map<
    string,
    { date: string; signups: number; attempts: number; lessonsCompleted: number }
  >();
  const endUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startUtc = new Date(endUtc.getTime() - (days - 1) * 24 * 60 * 60 * 1000);

  for (let i = 0; i < days; i++) {
    const dt = new Date(startUtc.getTime() + i * 24 * 60 * 60 * 1000);
    const key = utcDayKey(dt);
    buckets.set(key, { date: key, signups: 0, attempts: 0, lessonsCompleted: 0 });
  }
  return { buckets, since: startUtc };
}

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    const val = await fn();
    return val === undefined || val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

export const adminAnalyticsRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', preRequireSuperAdmin);

  app.get('/analytics/overview', async (req, reply) => {
    const parsed = z
      .object({ days: z.coerce.number().int().optional() })
      .safeParse(req.query ?? {});
    const rawDays = parsed.success ? (parsed.data.days ?? 30) : 30;
    const days: 7 | 30 | 90 = rawDays <= 7 ? 7 : rawDays >= 90 ? 90 : 30;

    const now = new Date();
    const { buckets, since } = buildDayBuckets(days, now);

    const [
      usersCount,
      studentsCount,
      activeUsersCount,
      subjectsCount,
      coursesCount,
      publishedCoursesCount,
      lessonsCount,
      quizzesCount,
      publishedQuizzesCount,
      questionsStatusGroups,
      questionsDiffGroups,
      questionsStageGroups,
      attemptsTotal,
      attemptsCompletedAgg,
      attemptsPassedCount,
      certificatesTotal,
      activeSessions,
      recentUserDates,
      recentAttemptDates,
      recentLessonCompletions,
      gradeGroups,
      distinctAttemptUsers,
      distinctCompletedAttemptUsers,
      distinctCertificateUsers,
      hardestGroups,
      recentUsersRows,
      recentFailedLoginRows
    ] = await Promise.all([
      safe(() => prisma.user.count(), 0),
      safe(() => prisma.user.count({ where: { role: 'student' } }), 0),
      safe(() => prisma.user.count({ where: { banned: false } }), 0),
      safe(() => prisma.subject.count(), 0),
      safe(() => prisma.course.count(), 0),
      safe(() => prisma.course.count({ where: { published: true } }), 0),
      safe(() => prisma.lesson.count(), 0),
      safe(() => prisma.quiz.count(), 0),
      safe(() => prisma.quiz.count({ where: { status: 'published' } }), 0),
      safe(
        () =>
          prisma.questionBankItem.groupBy({
            by: ['status'],
            _count: { _all: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.questionBankItem.groupBy({
            by: ['difficulty'],
            where: { status: 'published' },
            _count: { _all: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.questionBankItem.groupBy({
            by: ['stage'],
            where: { status: 'published' },
            _count: { _all: true }
          }),
        []
      ),
      safe(() => prisma.quizAttempt.count(), 0),
      safe(
        () =>
          prisma.quizAttempt.aggregate({
            where: { finishedAt: { not: null } },
            _count: { _all: true },
            _avg: { percentage: true }
          }),
        { _count: { _all: 0 }, _avg: { percentage: null } }
      ),
      safe(() => prisma.quizAttempt.count({ where: { finishedAt: { not: null }, passed: true } }), 0),
      safe(() => prisma.certificate.count(), 0),
      safe(() => prisma.refreshToken.count({ where: { expiresAt: { gt: now } } }), 0),
      safe(
        () =>
          prisma.user.findMany({
            where: { createdAt: { gte: since } },
            select: { createdAt: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.quizAttempt.findMany({
            where: { startedAt: { gte: since } },
            select: { startedAt: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.lessonProgress.findMany({
            where: { completedAt: { gte: since } },
            select: { completedAt: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.user.groupBy({
            by: ['grade'],
            where: { role: 'student' },
            _count: { _all: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.quizAttempt.groupBy({
            by: ['userId'],
            _count: { _all: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.quizAttempt.groupBy({
            by: ['userId'],
            where: { finishedAt: { not: null } },
            _count: { _all: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.certificate.groupBy({
            by: ['userId'],
            _count: { _all: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.studentQuestionHistory.groupBy({
            by: ['questionId'],
            _sum: { attemptsCount: true, correctCount: true, wrongCount: true },
            orderBy: { _sum: { wrongCount: 'desc' } },
            take: 5
          }),
        []
      ),
      safe(
        () =>
          prisma.user.findMany({
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { id: true, name: true, email: true, role: true, grade: true, createdAt: true }
          }),
        []
      ),
      safe(
        () =>
          prisma.loginAttempt.findMany({
            where: { success: false },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { id: true, emailNorm: true, ip: true, createdAt: true }
          }),
        []
      )
    ]);

    let questionsTotal = 0;
    let questionsPublished = 0;
    let questionsDraft = 0;
    for (const g of questionsStatusGroups) {
      const c = g._count._all;
      questionsTotal += c;
      if (g.status === 'published') questionsPublished = c;
      else if (g.status === 'draft') questionsDraft = c;
    }

    const questionBankByDifficulty = { easy: 0, medium: 0, hard: 0 };
    for (const g of questionsDiffGroups) {
      if (g.difficulty === 'easy') questionBankByDifficulty.easy = g._count._all;
      else if (g.difficulty === 'medium') questionBankByDifficulty.medium = g._count._all;
      else if (g.difficulty === 'hard') questionBankByDifficulty.hard = g._count._all;
    }

    const questionBankByStage = questionsStageGroups
      .map((g) => ({ stage: g.stage, count: g._count._all }))
      .sort((a, b) => b.count - a.count);

    for (const u of recentUserDates) {
      const b = buckets.get(utcDayKey(u.createdAt));
      if (b) b.signups += 1;
    }
    for (const a of recentAttemptDates) {
      const b = buckets.get(utcDayKey(a.startedAt));
      if (b) b.attempts += 1;
    }
    for (const lp of recentLessonCompletions) {
      if (!lp.completedAt) continue;
      const b = buckets.get(utcDayKey(lp.completedAt));
      if (b) b.lessonsCompleted += 1;
    }

    const attemptsCompleted = attemptsCompletedAgg._count._all ?? 0;
    const avgScorePct = Math.round(attemptsCompletedAgg._avg.percentage ?? 0);
    const passRatePct =
      attemptsCompleted > 0 ? Math.round((attemptsPassedCount / attemptsCompleted) * 100) : 0;

    const gradeDistribution = gradeGroups
      .map((g) => ({ grade: g.grade || 'غير محدد', count: g._count._all }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const hardestIds = hardestGroups
      .filter((h) => (h._sum.wrongCount ?? 0) > 0)
      .map((h) => h.questionId);
    const hardestMetaRows =
      hardestIds.length > 0
        ? await safe(
            () =>
              prisma.questionBankItem.findMany({
                where: { id: { in: hardestIds } },
                select: { id: true, stem: true, subjectId: true, difficulty: true }
              }),
            []
          )
        : [];
    const hardestMetaMap = new Map(hardestMetaRows.map((m) => [m.id, m]));

    const hardestQuestions = hardestGroups
      .filter((h) => (h._sum.wrongCount ?? 0) > 0)
      .map((h) => {
        const meta = hardestMetaMap.get(h.questionId);
        const attempts = h._sum.attemptsCount ?? 0;
        const wrong = h._sum.wrongCount ?? 0;
        const correct = h._sum.correctCount ?? 0;
        return {
          questionId: h.questionId,
          stem: meta?.stem ?? h.questionId,
          subjectId: meta?.subjectId ?? null,
          difficulty: meta?.difficulty ?? 'medium',
          attempts,
          correct,
          wrong,
          wrongRatePct: attempts > 0 ? Math.round((wrong / attempts) * 100) : 0
        };
      });

    return reply.send({
      days,
      totals: {
        users: usersCount,
        students: studentsCount,
        activeUsers: activeUsersCount,
        subjects: subjectsCount,
        courses: coursesCount,
        publishedCourses: publishedCoursesCount,
        lessons: lessonsCount,
        quizzes: quizzesCount,
        publishedQuizzes: publishedQuizzesCount,
        questionsTotal,
        questionsPublished,
        questionsDraft,
        attemptsTotal,
        attemptsCompleted,
        avgScorePct,
        passRatePct,
        certificatesTotal,
        activeSessions
      },
      dailySeries: [...buckets.values()],
      gradeDistribution,
      questionBankByDifficulty,
      questionBankByStage,
      funnel: {
        registered: studentsCount,
        startedPractice: distinctAttemptUsers.length,
        completedAttempt: distinctCompletedAttemptUsers.length,
        earnedCertificate: distinctCertificateUsers.length
      },
      hardestQuestions,
      recentUsers: recentUsersRows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        grade: u.grade,
        createdAt: u.createdAt.toISOString()
      })),
      recentFailedLogins: recentFailedLoginRows.map((l) => ({
        id: l.id,
        email: l.emailNorm,
        ip: l.ip,
        createdAt: l.createdAt.toISOString()
      }))
    });
  });
};
