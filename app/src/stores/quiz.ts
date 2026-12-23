import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { AnyQuestion, Quiz, QuizAnswer, QuizAttempt } from '@/types/quiz';
import { quizzes as seedQuizzes } from '@/fixtures/demo-catalog/quizzes';
import { mergeQuizzesWithQuestionBank } from '@/lib/mergeQuizQuestionBank';
import { readStoredAuth } from '@/lib/authStorage';
import { fetchPublicQuestionsBank } from '@/services/questionsBankService';
import { getApiBase } from '@/services/http/client';
import { fetchPublicQuizzes } from '@/services/quizzesService';
import {
  checkPracticeAnswer,
  saveQuizAttemptAnswer,
  StartAttemptError,
  startQuizAttempt,
  submitQuizAttempt,
  updateAttemptFlags,
  type AttemptMode,
  type DynamicAttemptFilters,
  type SubmitQuizAttemptResultItem
} from '@/services/quizAttemptsService';
import { gradeAnswer } from '@/lib/quizGrade';

function canSyncQuizAttempts(): boolean {
  return Boolean(getApiBase() && readStoredAuth()?.token);
}

/**
 * الخادم متصل لكن لا توجد جلسة. أسئلة الخادم تصل بلا إجابات صحيحة،
 * فالتصحيح في المتصفح يعطي 0% دائمًا؛ لذلك يلزم تسجيل الدخول.
 */
function mustLogin(): boolean {
  return Boolean(getApiBase() && !readStoredAuth()?.token);
}

const LOGIN_FIRST = 'سجّل دخولك أولاً لتبدأ الاختبار';

export const useQuizStore = defineStore('quiz', () => {
  /** من `/api/v1/quizzes` (أو fixtures في وضع العرض بلا خادم)، مع تحديث كل سؤال من `/api/v1/questions-bank` عند وجود مطابقة لـ id. */
  const quizCatalog = ref<Quiz[]>(getApiBase() ? [] : seedQuizzes.map((q) => ({ ...q })));

  async function hydrateQuizzesFromApi(): Promise<void> {
    if (!getApiBase()) return;
    const [remote, bank] = await Promise.all([
      fetchPublicQuizzes(),
      fetchPublicQuestionsBank()
    ]);
    if (!remote) return;
    quizCatalog.value = mergeQuizzesWithQuestionBank(remote, bank ?? new Map());
  }

  const quizzesInCatalog = computed(() => quizCatalog.value);

  function findQuizById(quizId: string | undefined): Quiz | undefined {
    if (!quizId) return undefined;
    return quizCatalog.value.find((q) => q.id === quizId);
  }

  function findQuizByLessonId(lessonId: string | undefined): Quiz | undefined {
    if (!lessonId) return undefined;
    return quizCatalog.value.find((q) => q.lessonId === lessonId);
  }

  const currentQuiz = ref<Quiz | null>(null);
  const currentIndex = ref(0);
  const answers = ref<Record<string, string | null>>({});
  const startedAt = ref<string | null>(null);
  const submitted = ref(false);
  /** محاولة نشطة على الخادم (U3 / Phase 1–2) — فارغة في الوضع المحلي فقط. */
  const currentAttemptId = ref<string | null>(null);
  const attemptMode = ref<AttemptMode>('exam');
  const attemptExpiresAt = ref<string | null>(null);
  const flaggedQuestionIds = ref<Set<string>>(new Set());
  const checkedQuestionIds = ref<Set<string>>(new Set());
  const lastSubmitResults = ref<SubmitQuizAttemptResultItem[]>([]);
  const lastDynamicFilters = ref<DynamicAttemptFilters | null>(null);
  /** سبب رفض الخادم لآخر محاولة بدء أو تسليم — لعرضه للطالب. */
  const lastError = ref<string | null>(null);
  /** آخر محاولة بدء رُفضت لعدم وجود جلسة صالحة. */
  const needsLogin = ref(false);

  const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const SAVE_DEBOUNCE_MS = 450;

  const currentQuestion = computed(() => {
    if (!currentQuiz.value) return null;
    return currentQuiz.value.questions[currentIndex.value] ?? null;
  });

  const progress = computed(() => {
    if (!currentQuiz.value) return 0;
    return Math.round(((currentIndex.value + 1) / currentQuiz.value.questions.length) * 100);
  });

  const answeredCount = computed(() => {
    return Object.values(answers.value).filter((v) => v !== null && v !== undefined).length;
  });

  function isFlagged(questionId: string): boolean {
    return flaggedQuestionIds.value.has(questionId);
  }

  function isQuestionChecked(questionId: string): boolean {
    return checkedQuestionIds.value.has(questionId);
  }

  function toggleFlag(questionId: string): void {
    const next = new Set(flaggedQuestionIds.value);
    if (next.has(questionId)) next.delete(questionId);
    else next.add(questionId);
    flaggedQuestionIds.value = next;

    const aid = currentAttemptId.value;
    if (aid && canSyncQuizAttempts()) {
      void updateAttemptFlags(aid, [...next]).catch(() => {
        /* ignore offline flag sync failures */
      });
    }
  }

  function clearPendingTimers() {
    for (const t of saveTimers.values()) clearTimeout(t);
    saveTimers.clear();
  }

  function initSessionState(quiz: Quiz, mode: AttemptMode) {
    currentQuiz.value = { ...quiz, questions: [...quiz.questions] };
    currentIndex.value = 0;
    const nextAnswers: Record<string, string | null> = {};
    quiz.questions.forEach((q) => (nextAnswers[q.id] = null));
    answers.value = nextAnswers;
    submitted.value = false;
    currentAttemptId.value = null;
    attemptMode.value = mode;
    attemptExpiresAt.value = null;
    flaggedQuestionIds.value = new Set();
    checkedQuestionIds.value = new Set();
    lastSubmitResults.value = [];
    clearPendingTimers();
  }

  async function startQuiz(quizId: string, mode: AttemptMode = 'exam'): Promise<boolean> {
    lastError.value = null;
    needsLogin.value = mustLogin();
    if (needsLogin.value) {
      lastError.value = LOGIN_FIRST;
      return false;
    }
    let quiz = findQuizById(quizId);
    if (!quiz && canSyncQuizAttempts()) {
      // رابط مباشر أو تحديث الصفحة: اختبارات الإدارة لم تصل من الخادم بعد
      await hydrateQuizzesFromApi();
      quiz = findQuizById(quizId);
    }
    if (!quiz) {
      lastError.value = 'الاختبار غير موجود أو لم يعد متاحًا';
      return false;
    }
    lastDynamicFilters.value = null;
    initSessionState(quiz, mode);

    if (canSyncQuizAttempts()) {
      try {
        const remote = await startQuizAttempt({ quizId, mode });
        currentAttemptId.value = remote.attemptId;
        startedAt.value = remote.startedAt;
        attemptMode.value = remote.mode ?? mode;
        attemptExpiresAt.value = remote.expiresAt ?? null;
        if (remote.questions && remote.questions.length > 0 && currentQuiz.value) {
          currentQuiz.value = {
            ...currentQuiz.value,
            questions: remote.questions
          };
          const nextAnswers: Record<string, string | null> = {};
          for (const q of remote.questions) nextAnswers[q.id] = null;
          answers.value = nextAnswers;
        }
        return true;
      } catch (err) {
        // لا نكمل محليًا: النتيجة لن تُحفظ، وأسئلة الخادم بلا إجابات فتصحيحها هنا غير صحيح.
        reset();
        needsLogin.value = err instanceof StartAttemptError && err.status === 401;
        lastError.value = needsLogin.value
          ? LOGIN_FIRST
          : err instanceof StartAttemptError && err.status < 500
            ? err.message
            : 'تعذّر بدء الاختبار من الخادم. حاول مرة أخرى.';
        return false;
      }
    }

    startedAt.value = new Date().toISOString();
    return true;
  }

  async function startDynamicSession(params: {
    mode: AttemptMode;
    filters: DynamicAttemptFilters;
    title?: string;
  }): Promise<{ ok: boolean; error?: string; paywallCode?: string; paywallNotice?: string }> {
    needsLogin.value = mustLogin();
    if (needsLogin.value) return { ok: false, error: LOGIN_FIRST };
    const title =
      params.title ??
      params.filters.title ??
      (params.mode === 'practice' ? 'جلسة تدريب مخصّصة' : 'اختبار مخصّص');
    const desiredCount = Math.max(1, params.filters.count ?? 10);
    lastDynamicFilters.value = { ...params.filters, title };

    if (canSyncQuizAttempts()) {
      try {
        const remote = await startQuizAttempt({
          mode: params.mode,
          filters: { ...params.filters, title }
        });
        const questions = remote.questions ?? [];
        if (!questions.length) {
          return { ok: false, error: 'لا توجد أسئلة مطابقة للفلتر المحدد' };
        }
        const quiz: Quiz = {
          id: `dynamic_${remote.attemptId}`,
          title: remote.title || title,
          description: '',
          subjectId: params.filters.subjectId ?? '',
          grade: params.filters.grade ?? '',
          duration: remote.duration ?? params.filters.duration ?? Math.max(5, Math.ceil(questions.length * 1.5)),
          passingScore: remote.passingScore ?? 60,
          questions
        };
        initSessionState(quiz, remote.mode ?? params.mode);
        currentAttemptId.value = remote.attemptId;
        startedAt.value = remote.startedAt;
        attemptExpiresAt.value = remote.expiresAt ?? null;
        return { ok: true, paywallNotice: remote.paywallNotice };
      } catch (err) {
        needsLogin.value = err instanceof StartAttemptError && err.status === 401;
        if (needsLogin.value) return { ok: false, error: LOGIN_FIRST };
        const paywallCode =
          err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
            ? err.code
            : undefined;
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'تعذّر بدء الجلسة من الخادم',
          paywallCode
        };
      }
    }

    // Offline demo fallback (no API configured) from local quiz catalog
    const allQuestions: AnyQuestion[] = quizCatalog.value.flatMap((qz) =>
      qz.questions.map((q) => ({
        ...q,
        subjectId: q.subjectId ?? qz.subjectId
      }))
    );
    let pool = allQuestions;
    if (params.filters.subjectId) {
      const bySubj = pool.filter((q) => q.subjectId === params.filters.subjectId);
      if (bySubj.length > 0) pool = bySubj;
    }
    if (params.filters.difficulty) {
      const byDiff = pool.filter((q) => q.difficulty === params.filters.difficulty);
      if (byDiff.length > 0) pool = byDiff;
    }
    const picked = pool.slice(0, desiredCount);
    if (!picked.length) {
      return { ok: false, error: 'لا توجد أسئلة متاحة حالياً في الوضع التجريبي' };
    }

    const demoQuiz: Quiz = {
      id: `dynamic_local_${Date.now()}`,
      title,
      description: 'جلسة تدريبية من بنك الأسئلة التجريبي',
      subjectId: params.filters.subjectId ?? '',
      grade: params.filters.grade ?? '',
      duration: params.filters.duration ?? Math.max(5, Math.ceil(picked.length * 1.5)),
      passingScore: 60,
      questions: picked
    };
    initSessionState(demoQuiz, params.mode);
    startedAt.value = new Date().toISOString();
    return { ok: true };
  }

  function startLocalQuestionsSession(params: {
    title: string;
    questions: AnyQuestion[];
    mode?: AttemptMode;
    duration?: number;
    subjectId?: string;
    grade?: string;
  }): boolean {
    if (!params.questions.length) return false;
    lastDynamicFilters.value = null;
    const quiz: Quiz = {
      id: `retry_${Date.now()}`,
      title: params.title,
      description: 'مراجعة مركّزة على الأسئلة التي أخطأت فيها',
      subjectId: params.subjectId ?? '',
      grade: params.grade ?? '',
      duration: params.duration ?? Math.max(5, Math.ceil(params.questions.length * 1.5)),
      passingScore: 60,
      questions: [...params.questions]
    };
    initSessionState(quiz, params.mode ?? 'practice');
    startedAt.value = new Date().toISOString();
    return true;
  }

  async function checkCurrentAnswer(
    questionId: string
  ): Promise<{ isCorrect: boolean; explanation: string } | null> {
    if (!currentQuiz.value || attemptMode.value !== 'practice') return null;
    const qIdx = currentQuiz.value.questions.findIndex((q) => q.id === questionId);
    if (qIdx < 0) return null;
    const q = currentQuiz.value.questions[qIdx]!;
    const rawValue = answers.value[questionId] ?? null;

    const markChecked = () => {
      const next = new Set(checkedQuestionIds.value);
      next.add(questionId);
      checkedQuestionIds.value = next;
    };

    const aid = currentAttemptId.value;
    if (aid) {
      try {
        const res = await checkPracticeAnswer(aid, questionId, rawValue);
        const updatedQuestions = [...currentQuiz.value.questions];
        updatedQuestions[qIdx] = res.reviewQuestion;
        currentQuiz.value = {
          ...currentQuiz.value,
          questions: updatedQuestions
        };
        markChecked();
        return { isCorrect: res.isCorrect, explanation: res.explanation };
      } catch {
        return null;
      }
    }

    const isCorrect = gradeAnswer(q, rawValue);
    markChecked();
    return { isCorrect, explanation: q.explanation ?? '' };
  }

  function scheduleServerSave(questionId: string, rawValue: string) {
    const aid = currentAttemptId.value;
    if (!aid || !canSyncQuizAttempts()) return;

    const prev = saveTimers.get(questionId);
    if (prev) clearTimeout(prev);

    saveTimers.set(
      questionId,
      setTimeout(() => {
        saveTimers.delete(questionId);
        void saveQuizAttemptAnswer(aid, questionId, rawValue).catch(() => {
          /* يُكمّل العمل دون شبكة أو عند 401 */
        });
      }, SAVE_DEBOUNCE_MS)
    );
  }

  function selectAnswer(questionId: string, optionId: string) {
    answers.value[questionId] = optionId;
    scheduleServerSave(questionId, optionId);
  }

  async function flushPendingAnswerSaves(): Promise<void> {
    const aid = currentAttemptId.value;
    if (!aid || !canSyncQuizAttempts()) {
      clearPendingTimers();
      return;
    }

    const qids = new Set([...Object.keys(answers.value), ...saveTimers.keys()]);
    clearPendingTimers();

    const tasks: Promise<void>[] = [];
    for (const qid of qids) {
      const v = answers.value[qid];
      tasks.push(
        saveQuizAttemptAnswer(aid, qid, v).catch(() => {
          /* ignore */
        })
      );
    }
    await Promise.all(tasks);
  }

  function goNext() {
    if (!currentQuiz.value) return;
    if (currentIndex.value < currentQuiz.value.questions.length - 1) {
      currentIndex.value++;
    }
  }

  function goPrev() {
    if (currentIndex.value > 0) currentIndex.value--;
  }

  function goToIndex(idx: number) {
    if (!currentQuiz.value) return;
    if (idx >= 0 && idx < currentQuiz.value.questions.length) {
      currentIndex.value = idx;
    }
  }

  function buildLocalGradedAttempt(): QuizAttempt | null {
    if (!currentQuiz.value || !startedAt.value) return null;

    const localResults: SubmitQuizAttemptResultItem[] = [];
    const quizAnswers: QuizAnswer[] = currentQuiz.value.questions.map((q) => {
      const selected = answers.value[q.id] ?? null;
      const isCorrect = gradeAnswer(q, selected);
      localResults.push({
        questionId: q.id,
        isCorrect,
        pointsAwarded: isCorrect ? 1 : 0,
        explanation: q.explanation ?? ''
      });
      return {
        questionId: q.id,
        selectedOptionId: selected,
        isCorrect
      };
    });

    lastSubmitResults.value = localResults;
    const score = quizAnswers.filter((a) => a.isCorrect).length;
    const total = currentQuiz.value.questions.length;
    const percentage = Math.round((score / total) * 100);
    const passed = percentage >= currentQuiz.value.passingScore;

    return {
      quizId: currentQuiz.value.id,
      mode: attemptMode.value,
      answers: quizAnswers,
      score,
      total,
      percentage,
      passed,
      startedAt: startedAt.value,
      finishedAt: new Date().toISOString()
    };
  }

  async function submitQuiz(): Promise<QuizAttempt | null> {
    if (!currentQuiz.value || !startedAt.value) return null;
    lastError.value = null;

    await flushPendingAnswerSaves();

    const aid = currentAttemptId.value;
    if (aid && mustLogin()) {
      // خرج من تبويب آخر أثناء الحل: المحاولة على الخادم ولا تُصحَّح هنا
      lastError.value =
        'انتهت جلستك. سجّل الدخول في تبويب جديد، ثم ارجع هنا واضغط تسليم. إجاباتك موجودة.';
      return null;
    }
    if (aid) {
      try {
        const result = await submitQuizAttempt(aid);
        const resultItems = result.results ?? [];
        lastSubmitResults.value = resultItems;
        const resultMap = new Map(
          resultItems.map((r) => [r.questionId, r.isCorrect] as const)
        );

        if (result.reviewQuestions && result.reviewQuestions.length > 0) {
          currentQuiz.value = {
            ...currentQuiz.value,
            questions: result.reviewQuestions
          };
        }

        const quizAnswers: QuizAnswer[] = currentQuiz.value.questions.map((q) => {
          const selected = answers.value[q.id] ?? null;
          const isCorrect = resultMap.has(q.id)
            ? Boolean(resultMap.get(q.id))
            : gradeAnswer(q, selected);
          return {
            questionId: q.id,
            selectedOptionId: selected,
            isCorrect
          };
        });

        const attempt: QuizAttempt = {
          attemptId: aid,
          quizId: currentQuiz.value.id,
          mode: attemptMode.value,
          timedOut: result.timedOut,
          answers: quizAnswers,
          score: result.score,
          total: result.total,
          percentage: result.percentage,
          passed: result.passed,
          startedAt: startedAt.value,
          finishedAt: result.finishedAt
        };
        submitted.value = true;
        currentAttemptId.value = null;
        return attempt;
      } catch {
        // المحاولة تبقى مفتوحة ليعيد الطالب التسليم بدل عرض نتيجة لم تُسجَّل.
        lastError.value = 'تعذّر تسليم الاختبار. إجاباتك موجودة، حاول التسليم مرة أخرى.';
        return null;
      }
    }

    const attempt = buildLocalGradedAttempt();
    if (attempt) submitted.value = true;
    return attempt;
  }

  function reset() {
    clearPendingTimers();
    currentQuiz.value = null;
    currentIndex.value = 0;
    answers.value = {};
    startedAt.value = null;
    submitted.value = false;
    currentAttemptId.value = null;
    attemptMode.value = 'exam';
    attemptExpiresAt.value = null;
    flaggedQuestionIds.value = new Set();
    checkedQuestionIds.value = new Set();
    lastSubmitResults.value = [];
    lastDynamicFilters.value = null;
  }

  return {
    quizCatalog,
    hydrateQuizzesFromApi,
    quizzesInCatalog,
    findQuizById,
    findQuizByLessonId,
    currentQuiz,
    currentIndex,
    answers,
    startedAt,
    submitted,
    currentAttemptId,
    attemptMode,
    attemptExpiresAt,
    flaggedQuestionIds,
    checkedQuestionIds,
    lastSubmitResults,
    lastDynamicFilters,
    lastError,
    needsLogin,
    currentQuestion,
    progress,
    answeredCount,
    isFlagged,
    isQuestionChecked,
    toggleFlag,
    startQuiz,
    startDynamicSession,
    startLocalQuestionsSession,
    checkCurrentAnswer,
    selectAnswer,
    goNext,
    goPrev,
    goToIndex,
    submitQuiz,
    reset
  };
});
