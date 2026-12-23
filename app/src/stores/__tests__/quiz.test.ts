import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { AnyQuestion } from '@/types/quiz';

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn(() => null)
}));

vi.mock('@/lib/authStorage', () => ({
  readStoredAuth: vi.fn(() => null)
}));

vi.mock('@/services/quizAttemptsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/quizAttemptsService')>();
  return {
    ...actual,
    startQuizAttempt: vi.fn(),
    updateAttemptFlags: vi.fn(async () => ({ ok: true, flaggedQuestionIds: [] })),
    checkPracticeAnswer: vi.fn(),
    saveQuizAttemptAnswer: vi.fn(async () => undefined),
    submitQuizAttempt: vi.fn()
  };
});

import { getApiBase } from '@/services/http/client';
import { readStoredAuth } from '@/lib/authStorage';
import {
  checkPracticeAnswer,
  startQuizAttempt,
  updateAttemptFlags
} from '@/services/quizAttemptsService';
import { quizzes } from '@/fixtures/demo-catalog/quizzes';
import { useQuizStore } from '@/stores/quiz';

function correctAnswerFor(q: AnyQuestion): string {
  switch (q.type) {
    case 'mcq':
    case 'opinion':
      return q.choices.find((c) => c.isCorrect)?.id ?? q.choices[0]?.id ?? '';

    case 'mrq':
      return JSON.stringify(q.choices.filter((c) => c.isCorrect).map((c) => c.id));

    case 'gap': {
      const blanks = (q.stem.match(/@BLANK/g) || []).length;
      const correctIds = q.choices.filter((c) => c.isCorrect).map((c) => c.id);
      return blanks > 1 ? JSON.stringify(correctIds) : correctIds[0] ?? '';
    }

    case 'ordering':
      return JSON.stringify(q.choices.map((c) => c.id));

    case 'string':
    case 'frq':
    case 'input':
    case 'counting':
      return q.answer ?? '';

    case 'matching':
      return JSON.stringify(Object.fromEntries(q.pairs.map((p) => [p.id, p.right ?? ''])));

    case 'puzzle':
      return JSON.stringify(q.solution ?? []);

    case 'gmrq':
      return JSON.stringify(
        Object.fromEntries(
          q.groups.map((g) => [g.name, g.choices.find((c) => c.isCorrect)?.id ?? ''])
        )
      );

    case 'multipart':
      return JSON.stringify(
        Object.fromEntries(q.parts.map((part) => [part.id, correctAnswerFor(part)]))
      );
  }
}

describe('quiz store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.mocked(getApiBase).mockReturnValue(null);
    vi.mocked(readStoredAuth).mockReturnValue(null);
  });

  it('returns false when starting an unknown quiz', async () => {
    const store = useQuizStore();

    await expect(store.startQuiz('missing')).resolves.toBe(false);

    expect(store.currentQuiz).toBeNull();
  });

  it('starts a quiz and initializes answer slots', async () => {
    const store = useQuizStore();
    const quiz = quizzes[1]!;

    await expect(store.startQuiz(quiz.id)).resolves.toBe(true);

    expect(store.currentQuiz?.id).toBe(quiz.id);
    expect(store.currentIndex).toBe(0);
    expect(Object.keys(store.answers)).toEqual(quiz.questions.map((q) => q.id));
    expect(store.answeredCount).toBe(0);
    expect(store.startedAt).toEqual(expect.any(String));
  });

  it('selects answers, navigates, and resets state', async () => {
    const store = useQuizStore();
    const quiz = quizzes[1]!;
    const firstQuestion = quiz.questions[0]!;

    await store.startQuiz(quiz.id);
    store.selectAnswer(firstQuestion.id, correctAnswerFor(firstQuestion));
    store.goNext();
    store.goPrev();
    store.goToIndex(0);

    expect(store.answers[firstQuestion.id]).toBe(correctAnswerFor(firstQuestion));
    expect(store.answeredCount).toBe(1);
    expect(store.currentIndex).toBe(0);

    store.reset();
    expect(store.currentQuiz).toBeNull();
    expect(store.answers).toEqual({});
    expect(store.submitted).toBe(false);
  });

  it('submits the master fixture covering all 13 question types locally', async () => {
    const store = useQuizStore();
    const quiz = quizzes.find((q) => q.id === 'master-13-types-demo')!;
    const types = new Set(quiz.questions.map((q) => q.type));

    expect(types.size).toBeGreaterThanOrEqual(13);

    await store.startQuiz(quiz.id);
    for (const q of quiz.questions) {
      store.selectAnswer(q.id, correctAnswerFor(q));
    }

    const attempt = await store.submitQuiz();
    const gradableTotal = quiz.questions.filter((q) => q.type !== 'opinion').length;

    expect(attempt).not.toBeNull();
    expect(attempt?.quizId).toBe(quiz.id);
    expect(attempt?.total).toBe(quiz.questions.length);
    expect(attempt?.score).toBe(gradableTotal);
    expect(attempt?.passed).toBe(true);
    expect(store.submitted).toBe(true);
  });

  it('toggles question flags and clears them on reset', async () => {
    const store = useQuizStore();
    const quiz = quizzes[1]!;
    const qid = quiz.questions[0]!.id;

    await store.startQuiz(quiz.id);
    expect(store.isFlagged(qid)).toBe(false);

    store.toggleFlag(qid);
    expect(store.isFlagged(qid)).toBe(true);
    expect(store.flaggedQuestionIds.size).toBe(1);

    store.toggleFlag(qid);
    expect(store.isFlagged(qid)).toBe(false);

    store.toggleFlag(qid);
    store.reset();
    expect(store.flaggedQuestionIds.size).toBe(0);
    expect(updateAttemptFlags).not.toHaveBeenCalled();
  });

  it('starts a dynamic session with offline demo fallback', async () => {
    const store = useQuizStore();

    const res = await store.startDynamicSession({
      mode: 'practice',
      title: 'جلسة تجريبية',
      filters: { count: 3 }
    });

    expect(res.ok).toBe(true);
    expect(store.attemptMode).toBe('practice');
    expect(store.currentQuiz?.title).toBe('جلسة تجريبية');
    expect(store.currentQuiz?.questions.length).toBe(3);
    expect(store.currentAttemptId).toBeNull();
    expect(store.lastDynamicFilters?.title).toBe('جلسة تجريبية');
  });

  it('starts a dynamic session from the remote API and syncs flags', async () => {
    vi.mocked(getApiBase).mockReturnValue('https://api.example.com');
    vi.mocked(readStoredAuth).mockReturnValue({
      token: 'tok',
      user: { id: 'u1', name: 'طالب', email: 's@example.com', role: 'student' }
    } as ReturnType<typeof readStoredAuth>);

    const sampleQ: AnyQuestion = {
      id: 'q-remote-1',
      type: 'mcq',
      stem: 'كم يساوي 2 + 2؟',
      choices: [
        { id: 'a', label: '3' },
        { id: 'b', label: '4' }
      ]
    };

    vi.mocked(startQuizAttempt).mockResolvedValue({
      attemptId: 'att-123',
      quizId: null,
      mode: 'exam',
      startedAt: '2026-12-21T10:00:00.000Z',
      expiresAt: '2026-12-21T10:15:00.000Z',
      duration: 15,
      passingScore: 60,
      title: 'اختبار ديناميكي',
      questions: [sampleQ]
    });

    const store = useQuizStore();
    const res = await store.startDynamicSession({
      mode: 'exam',
      filters: { subjectId: 'math', count: 1 }
    });

    expect(res.ok).toBe(true);
    expect(store.currentAttemptId).toBe('att-123');
    expect(store.attemptExpiresAt).toBe('2026-12-21T10:15:00.000Z');
    expect(store.currentQuiz?.questions[0]?.id).toBe('q-remote-1');

    store.toggleFlag('q-remote-1');
    expect(updateAttemptFlags).toHaveBeenCalledWith('att-123', ['q-remote-1']);
  });

  it('checks practice answers locally and remotely without allowing exam mode checks', async () => {
    const store = useQuizStore();
    const quiz = quizzes[1]!;
    const firstQ = quiz.questions[0]!;

    // Exam mode refuses checkCurrentAnswer
    await store.startQuiz(quiz.id, 'exam');
    await expect(store.checkCurrentAnswer(firstQ.id)).resolves.toBeNull();

    // Offline practice mode grades locally and marks checked
    await store.startQuiz(quiz.id, 'practice');
    store.selectAnswer(firstQ.id, correctAnswerFor(firstQ));
    const localRes = await store.checkCurrentAnswer(firstQ.id);
    expect(localRes?.isCorrect).toBe(true);
    expect(store.isQuestionChecked(firstQ.id)).toBe(true);

    // Remote practice mode calls /check and replaces question with reviewQuestion
    vi.mocked(getApiBase).mockReturnValue('https://api.example.com');
    vi.mocked(readStoredAuth).mockReturnValue({
      token: 'tok',
      user: { id: 'u1', name: 'طالب', email: 's@example.com', role: 'student' }
    } as ReturnType<typeof readStoredAuth>);
    const sanitizedQ: AnyQuestion = {
      id: 'q-p1',
      type: 'mcq',
      stem: 'عاصمة مصر؟',
      choices: [
        { id: 'c1', label: 'القاهرة' },
        { id: 'c2', label: 'أسوان' }
      ]
    };
    const reviewQ: AnyQuestion = {
      ...sanitizedQ,
      explanation: 'القاهرة هي العاصمة.',
      choices: [
        { id: 'c1', label: 'القاهرة', isCorrect: true },
        { id: 'c2', label: 'أسوان', isCorrect: false }
      ]
    };
    vi.mocked(startQuizAttempt).mockResolvedValue({
      attemptId: 'att-p1',
      quizId: null,
      mode: 'practice',
      startedAt: '2026-12-21T10:00:00.000Z',
      questions: [sanitizedQ]
    });
    vi.mocked(checkPracticeAnswer).mockResolvedValue({
      questionId: 'q-p1',
      isCorrect: true,
      explanation: 'القاهرة هي العاصمة.',
      reviewQuestion: reviewQ
    });

    await store.startDynamicSession({ mode: 'practice', filters: { count: 1 } });
    store.selectAnswer('q-p1', 'c1');
    const remoteRes = await store.checkCurrentAnswer('q-p1');

    expect(checkPracticeAnswer).toHaveBeenCalledWith('att-p1', 'q-p1', 'c1');
    expect(remoteRes).toEqual({ isCorrect: true, explanation: 'القاهرة هي العاصمة.' });
    expect(store.isQuestionChecked('q-p1')).toBe(true);
    expect(store.currentQuiz?.questions[0]?.explanation).toBe('القاهرة هي العاصمة.');
  });

  it('starts a local questions session for retrying mistakes', () => {
    const store = useQuizStore();
    const subset = quizzes.find((q) => q.id === 'master-13-types-demo')!.questions.slice(0, 2);

    const ok = store.startLocalQuestionsSession({
      title: 'تدريب على أخطاء الاختبار',
      questions: subset,
      mode: 'practice',
      subjectId: 'math'
    });

    expect(ok).toBe(true);
    expect(store.currentQuiz?.id.startsWith('retry_')).toBe(true);
    expect(store.currentQuiz?.questions.length).toBe(2);
    expect(store.attemptMode).toBe('practice');
    expect(store.lastDynamicFilters).toBeNull();
    expect(
      store.startLocalQuestionsSession({ title: 'فارغ', questions: [] })
    ).toBe(false);
  });
});
