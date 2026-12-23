import { apiFetch } from '@/services/http/client';
import { toAnswerEnvelope, type QuizAnswerEnvelopeV1 } from '@/schemas/quizAnswerPayload';
import type { AnyQuestion, QuestionDifficulty } from '@/types/quiz';

export type AttemptMode = 'exam' | 'practice';

export interface DynamicAttemptFilters {
  stage?: string;
  grade?: string;
  subjectId?: string;
  chapterId?: string;
  lessonId?: string;
  difficulty?: QuestionDifficulty;
  type?: string;
  onlyWrong?: boolean;
  onlyUnseen?: boolean;
  count?: number;
  duration?: number;
  title?: string;
}

export interface StartQuizAttemptResponse {
  attemptId: string;
  quizId: string | null;
  mode?: AttemptMode;
  startedAt: string;
  expiresAt?: string | null;
  duration?: number;
  passingScore?: number;
  title?: string;
  paywallNotice?: string;
  questions?: AnyQuestion[];
}

export class StartAttemptError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'StartAttemptError';
    this.status = status;
    this.code = code;
  }
}

export interface SubmitQuizAttemptResultItem {
  questionId: string;
  isCorrect: boolean;
  pointsAwarded: number;
  explanation: string;
}

export interface SubmitQuizAttemptResponse {
  score: number;
  total: number;
  percentage: number;
  passed: boolean;
  finishedAt: string;
  timedOut?: boolean;
  results?: SubmitQuizAttemptResultItem[];
  reviewQuestions?: AnyQuestion[];
}

export interface MyQuizAttemptSummary {
  id: string;
  quizId: string | null;
  mode: AttemptMode;
  title: string;
  subjectId: string | null;
  grade: string | null;
  startedAt: string;
  expiresAt: string | null;
  finishedAt: string | null;
  score: number | null;
  total: number | null;
  percentage: number | null;
  passed: boolean | null;
  timedOut: boolean;
}

export interface MyQuizAttemptDetail extends MyQuizAttemptSummary {
  flaggedQuestionIds: string[];
  answers: Array<{
    questionId: string;
    value: string | null;
    isCorrect: boolean | null;
    pointsAwarded: number | null;
  }>;
  results: SubmitQuizAttemptResultItem[];
  questions?: AnyQuestion[];
  reviewQuestions?: AnyQuestion[];
}

export interface MasteryBucket {
  answered: number;
  correct: number;
  wrong: number;
  masteryPct: number;
}

export interface QuestionHistorySummary {
  answered: number;
  correct: number;
  wrong: number;
  masteryPct: number;
  bySubject: Record<string, MasteryBucket>;
  byChapter: Record<string, MasteryBucket>;
  byLesson: Record<string, MasteryBucket>;
}

/** بدء محاولة اختبار تقليدي أو جلسة تدريب ديناميكية من بنك الأسئلة. */
export async function startQuizAttempt(
  input: string | { quizId?: string; mode?: AttemptMode; filters?: DynamicAttemptFilters }
): Promise<StartQuizAttemptResponse> {
  const body = typeof input === 'string' ? { quizId: input } : input;
  const res = await apiFetch('/api/v1/quiz-attempts', {
    method: 'POST',
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new StartAttemptError(
      err.error ?? `start attempt failed: ${res.status}`,
      res.status,
      err.code
    );
  }
  return res.json() as Promise<StartQuizAttemptResponse>;
}

export async function saveQuizAttemptAnswer(
  attemptId: string,
  questionId: string,
  rawValue: string | null
): Promise<void> {
  const payload: QuizAnswerEnvelopeV1 = toAnswerEnvelope(rawValue);
  const res = await apiFetch(`/api/v1/quiz-attempts/${attemptId}/answer`, {
    method: 'PATCH',
    body: JSON.stringify({ questionId, payload })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new Error(err.error ?? `save answer failed: ${res.status}`);
  }
}

export async function updateAttemptFlags(
  attemptId: string,
  flaggedQuestionIds: string[]
): Promise<{ ok: boolean; flaggedQuestionIds: string[] }> {
  const res = await apiFetch(`/api/v1/quiz-attempts/${attemptId}/flags`, {
    method: 'PATCH',
    body: JSON.stringify({ flaggedQuestionIds })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `save flags failed: ${res.status}`);
  }
  return res.json() as Promise<{ ok: boolean; flaggedQuestionIds: string[] }>;
}

export async function checkPracticeAnswer(
  attemptId: string,
  questionId: string,
  rawValue: string | null
): Promise<{
  questionId: string;
  isCorrect: boolean;
  explanation: string;
  reviewQuestion: AnyQuestion;
}> {
  const payload: QuizAnswerEnvelopeV1 = toAnswerEnvelope(rawValue);
  const res = await apiFetch(`/api/v1/quiz-attempts/${attemptId}/check`, {
    method: 'POST',
    body: JSON.stringify({ questionId, payload })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `check answer failed: ${res.status}`);
  }
  return res.json() as Promise<{
    questionId: string;
    isCorrect: boolean;
    explanation: string;
    reviewQuestion: AnyQuestion;
  }>;
}

export async function submitQuizAttempt(attemptId: string): Promise<SubmitQuizAttemptResponse> {
  const res = await apiFetch(`/api/v1/quiz-attempts/${attemptId}/submit`, {
    method: 'POST',
    body: JSON.stringify({})
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `submit failed: ${res.status}`);
  }
  return res.json() as Promise<SubmitQuizAttemptResponse>;
}

export async function fetchMyQuizAttempts(params?: {
  limit?: number;
  offset?: number;
}): Promise<{ items: MyQuizAttemptSummary[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.limit != null) qs.set('limit', String(params.limit));
  if (params?.offset != null) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch(`/api/v1/me/quiz-attempts${suffix}`);
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `fetch attempts failed: ${res.status}`);
  }
  return res.json() as Promise<{ items: MyQuizAttemptSummary[]; total: number }>;
}

export async function fetchMyQuizAttemptDetail(
  attemptId: string
): Promise<MyQuizAttemptDetail> {
  const res = await apiFetch(`/api/v1/me/quiz-attempts/${attemptId}`);
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `fetch attempt detail failed: ${res.status}`);
  }
  return res.json() as Promise<MyQuizAttemptDetail>;
}

export async function fetchMyQuestionHistorySummary(): Promise<QuestionHistorySummary> {
  const res = await apiFetch('/api/v1/me/question-history/summary');
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `fetch question history summary failed: ${res.status}`);
  }
  return res.json() as Promise<QuestionHistorySummary>;
}

export interface MyMistakeItem {
  questionId: string;
  stem: string;
  type: string;
  difficulty: QuestionDifficulty;
  stage: string;
  grade: string;
  subjectId: string | null;
  chapterId: string | null;
  lessonId: string | null;
  explanation: string;
  wrongCount: number;
  attemptsCount: number;
  lastAnsweredAt: string;
}

export async function fetchMyMistakes(params?: {
  subjectId?: string;
  difficulty?: QuestionDifficulty;
  limit?: number;
}): Promise<{ items: MyMistakeItem[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.subjectId) qs.set('subjectId', params.subjectId);
  if (params?.difficulty) qs.set('difficulty', params.difficulty);
  if (params?.limit != null) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch(`/api/v1/me/mistakes${suffix}`);
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `fetch mistakes failed: ${res.status}`);
  }
  return res.json() as Promise<{ items: MyMistakeItem[]; total: number }>;
}
