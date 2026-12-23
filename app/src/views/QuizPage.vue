<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { useQuizStore } from '@/stores/quiz';
import { useAuthRedirect } from '@/composables/useAuthRedirect';
import { useToast } from '@/composables/useToast';
import { isAnswerComplete } from '@/lib/quizGrade';
import QuizQuestion from '@/components/quiz/QuizQuestion.vue';
import QuizProgress from '@/components/quiz/QuizProgress.vue';
import QuizResults from '@/components/quiz/QuizResults.vue';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppModal from '@/components/common/AppModal.vue';
import type { QuizAttempt } from '@/types/quiz';

const route = useRoute();
const router = useRouter();
const store = useQuizStore();
const toast = useToast();
const { loginThenReturn } = useAuthRedirect();
const { currentQuiz, currentIndex, answers, submitted, currentQuestion } = storeToRefs(store);

const quizId = computed(() => route.params.quizId as string | undefined);
const isSessionRoute = computed(() => route.name === 'quiz-session' || route.path === '/quiz/session');
const showPicker = computed(() => !currentQuiz.value || (!quizId.value && !isSessionRoute.value));

const timeLeft = ref<number | null>(null);
const timer = ref<ReturnType<typeof setInterval> | null>(null);
const lastAttempt = ref<QuizAttempt | null>(null);
const reviewMode = ref(false);
const showSubmitConfirm = ref(false);
const checking = ref(false);
const checkFeedback = ref<Record<string, { isCorrect: boolean; explanation: string }>>({});

const questionIds = computed(() =>
  currentQuiz.value ? currentQuiz.value.questions.map((q) => q.id) : []
);

const isLast = computed(() => {
  if (!currentQuiz.value) return false;
  return currentIndex.value === currentQuiz.value.questions.length - 1;
});

const unansweredCount = computed(() => {
  if (!currentQuiz.value) return 0;
  return currentQuiz.value.questions.filter(
    (q) => !isAnswerComplete(q, answers.value[q.id] ?? null)
  ).length;
});

const flaggedCount = computed(() => store.flaggedQuestionIds.size);

const isCurrentChecked = computed(() => {
  if (!currentQuestion.value) return false;
  return store.isQuestionChecked(currentQuestion.value.id);
});

const isCurrentFlagged = computed(() => {
  if (!currentQuestion.value) return false;
  return store.isFlagged(currentQuestion.value.id);
});

const canCheckCurrent = computed(() => {
  if (store.attemptMode !== 'practice' || submitted.value || reviewMode.value) return false;
  if (!currentQuestion.value || isCurrentChecked.value) return false;
  return isAnswerComplete(currentQuestion.value, answers.value[currentQuestion.value.id] ?? null);
});

const currentFeedback = computed(() => {
  if (!currentQuestion.value) return null;
  return checkFeedback.value[currentQuestion.value.id] ?? null;
});

const quizList = computed(() => store.quizzesInCatalog);
const searchQuery = ref('');

const filteredQuizList = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return quizList.value;
  return quizList.value.filter(
    (quiz) =>
      quiz.title.toLowerCase().includes(q) ||
      quiz.description.toLowerCase().includes(q)
  );
});

function setupTimerForCurrentSession() {
  stopTimer();
  if (!currentQuiz.value || store.attemptMode === 'practice') {
    timeLeft.value = null;
    return;
  }
  if (store.attemptExpiresAt) {
    const remaining = Math.floor((Date.parse(store.attemptExpiresAt) - Date.now()) / 1000);
    timeLeft.value = Math.max(1, Number.isFinite(remaining) ? remaining : currentQuiz.value.duration * 60);
  } else {
    timeLeft.value = Math.max(60, currentQuiz.value.duration * 60);
  }
  startTimer();
}

async function start(id: string) {
  const ok = await store.startQuiz(id, 'exam');
  if (!ok) {
    stopTimer();
    if (store.lastError) toast.error(store.lastError, 6000);
    if (store.needsLogin) await loginThenReturn();
    return;
  }
  if (currentQuiz.value) {
    lastAttempt.value = null;
    reviewMode.value = false;
    checkFeedback.value = {};
    showSubmitConfirm.value = false;
    setupTimerForCurrentSession();
  }
}

function openQuiz(id: string) {
  // بعد فشل البدء نبقى على نفس الرابط، فلا يعيد router.push المحاولة
  if (quizId.value === id) void start(id);
  else void router.push(`/quiz/${id}`);
}

function startTimer() {
  stopTimer();
  timer.value = setInterval(() => {
    if (timeLeft.value === null) return;
    timeLeft.value--;
    if (timeLeft.value <= 0) {
      void doSubmit();
    }
  }, 1000);
}

function stopTimer() {
  if (timer.value) clearInterval(timer.value);
  timer.value = null;
}

function handleSelect(optionId: string) {
  if (!currentQuestion.value) return;
  if (submitted.value) return;
  if (store.attemptMode === 'practice' && store.isQuestionChecked(currentQuestion.value.id)) {
    return;
  }
  store.selectAnswer(currentQuestion.value.id, optionId);
}

function handleToggleFlag() {
  if (!currentQuestion.value || submitted.value) return;
  store.toggleFlag(currentQuestion.value.id);
}

async function handleCheckCurrent() {
  if (!currentQuestion.value || checking.value) return;
  checking.value = true;
  try {
    const qid = currentQuestion.value.id;
    const res = await store.checkCurrentAnswer(qid);
    if (!res) {
      toast.error('تعذّر التحقق من الإجابة حالياً، تأكد من الاتصال بالإنترنت.');
      return;
    }
    checkFeedback.value = {
      ...checkFeedback.value,
      [qid]: res
    };
  } finally {
    checking.value = false;
  }
}

async function doSubmit() {
  showSubmitConfirm.value = false;
  stopTimer();
  const attempt = await store.submitQuiz();
  if (attempt) lastAttempt.value = attempt;
  else if (store.lastError) toast.error(store.lastError, 6000);
}

function handleSubmitClick() {
  if (unansweredCount.value === 0 && flaggedCount.value === 0) {
    void doSubmit();
    return;
  }
  showSubmitConfirm.value = true;
}

async function handleRetry() {
  if (!currentQuiz.value) return;
  const current = currentQuiz.value;
  if (store.lastDynamicFilters) {
    const res = await store.startDynamicSession({
      mode: store.attemptMode,
      filters: store.lastDynamicFilters,
      title: current.title
    });
    if (!res.ok) {
      toast.error(res.error ?? 'تعذّر إعادة بدء الجلسة');
      if (store.needsLogin) await loginThenReturn();
      return;
    }
    lastAttempt.value = null;
    reviewMode.value = false;
    checkFeedback.value = {};
    setupTimerForCurrentSession();
    return;
  }
  if (current.id.startsWith('retry_')) {
    store.startLocalQuestionsSession({
      title: current.title,
      questions: current.questions,
      mode: store.attemptMode,
      subjectId: current.subjectId,
      grade: current.grade
    });
    lastAttempt.value = null;
    reviewMode.value = false;
    checkFeedback.value = {};
    setupTimerForCurrentSession();
    return;
  }
  await start(current.id);
}

async function handlePracticeMistakes() {
  if (!currentQuiz.value || !lastAttempt.value) return;
  const answerMap = new Map(lastAttempt.value.answers.map((a) => [a.questionId, a.isCorrect]));
  const wrongQuestions = currentQuiz.value.questions.filter(
    (q) => q.type !== 'opinion' && answerMap.get(q.id) === false
  );
  if (!wrongQuestions.length) return;

  const ok = store.startLocalQuestionsSession({
    title: 'تدريب على أخطاء الاختبار',
    questions: wrongQuestions,
    mode: 'practice',
    subjectId: currentQuiz.value.subjectId,
    grade: currentQuiz.value.grade
  });
  if (!ok) return;

  lastAttempt.value = null;
  reviewMode.value = false;
  checkFeedback.value = {};
  showSubmitConfirm.value = false;
  timeLeft.value = null;
  stopTimer();

  if (!isSessionRoute.value) {
    await router.push('/quiz/session');
  }
}

function handleReview() {
  reviewMode.value = true;
}

function handleExit() {
  stopTimer();
  store.reset();
  router.push('/subjects');
}

watch(
  [quizId, isSessionRoute],
  ([id, onSession]) => {
    if (onSession) {
      if (store.currentQuiz) {
        if (!store.submitted) {
          lastAttempt.value = null;
          reviewMode.value = false;
        }
        setupTimerForCurrentSession();
      } else {
        void router.replace('/practice');
      }
      return;
    }
    if (id) {
      void start(id);
      return;
    }
    stopTimer();
  },
  { immediate: true }
);

onUnmounted(() => {
  stopTimer();
});
</script>

<template>
  <div class="quiz-page">
    <div v-if="showPicker" class="container quiz-picker">
      <h1 class="text-brand font-ar">اختر اختباراً</h1>
      <p class="text-secondary font-ar mb-md">ابدأ اختباراً جاهزاً أو كوّن جلستك المخصصة من بنك الأسئلة.</p>

      <div class="practice-banner">
        <div class="practice-banner-info">
          <div class="practice-banner-icon">
            <AppIcon name="SlidersHorizontal" :size="26" color="var(--text-link)" />
          </div>
          <div>
            <h2 class="font-ar">كوّن اختبارك المخصص من بنك الأسئلة</h2>
            <p class="font-ar text-secondary">
              اختر المادة والوحدة ومستوى الصعوبة وتدرّب بشرح فوري أو امتحان بوقت حقيقي.
            </p>
          </div>
        </div>
        <AppButton @click="router.push('/practice')">
          <AppIcon name="Play" :size="16" />
          <span>ابدأ التخصيص</span>
        </AppButton>
      </div>

      <div v-if="quizList.length" class="quiz-filters">
        <div class="quiz-search-bar">
          <AppIcon name="Search" :size="18" color="var(--text-muted)" class="quiz-search-icon" />
          <input
            v-model="searchQuery"
            type="search"
            class="quiz-search-input font-ar"
            placeholder="ابحث عن اختبار..."
          />
        </div>
      </div>

      <div v-if="filteredQuizList.length === 0" class="empty-state">
        <AppIcon name="SearchX" :size="48" color="var(--text-muted)" />
        <p class="font-ar text-secondary">
          {{ quizList.length ? 'لا توجد اختبارات مطابقة' : 'لا توجد اختبارات جاهزة بعد' }}
        </p>
      </div>
      <div v-else class="quiz-list">
        <div v-for="q in filteredQuizList" :key="q.id" class="quiz-card">
          <div class="quiz-card-head">
            <AppIcon name="HelpCircle" :size="32" color="var(--text-link)" />
            <div>
              <h3 class="font-ar">{{ q.title }}</h3>
              <p class="font-ar text-secondary">{{ q.description }}</p>
            </div>
          </div>
          <div class="quiz-card-meta">
            <span class="font-ar"><AppIcon name="Clock" :size="14" /> {{ q.duration }} دقيقة</span>
            <span class="font-ar"><AppIcon name="ListChecks" :size="14" /> {{ q.questions.length }} سؤال</span>
          </div>
          <AppButton block @click="openQuiz(q.id)">ابدأ الاختبار</AppButton>
        </div>
      </div>
    </div>

    <div v-else-if="submitted && !reviewMode && lastAttempt && currentQuiz" class="container">
      <QuizResults
        :quiz="currentQuiz"
        :attempt="lastAttempt"
        @retry="handleRetry"
        @review="handleReview"
        @practice-mistakes="handlePracticeMistakes"
      />
      <div class="results-footer">
        <AppButton variant="ghost" @click="handleExit">الخروج من الاختبار</AppButton>
      </div>
    </div>

    <div v-else-if="currentQuiz" class="container quiz-session">
      <div class="quiz-toolbar">
        <div class="toolbar-title-wrap">
          <h2 class="font-ar text-brand">{{ currentQuiz.title }}</h2>
          <AppBadge :variant="store.attemptMode === 'practice' ? 'info' : 'primary'" size="sm">
            {{ store.attemptMode === 'practice' ? 'تدريب' : 'امتحان' }}
          </AppBadge>
        </div>
        <div class="toolbar-actions">
          <button
            v-if="currentQuestion && !submitted"
            type="button"
            class="flag-btn font-ar"
            :class="{ 'flag-btn--active': isCurrentFlagged }"
            @click="handleToggleFlag"
          >
            <AppIcon name="Flag" :size="16" />
            <span>{{ isCurrentFlagged ? 'مؤجّل للمراجعة' : 'تأجيل للمراجعة' }}</span>
          </button>
          <button class="exit-btn" @click="handleExit" title="خروج">
            <AppIcon name="X" :size="20" />
          </button>
        </div>
      </div>

      <QuizProgress
        :current="currentIndex"
        :total="currentQuiz.questions.length"
        :answers="answers"
        :question-ids="questionIds"
        :questions="currentQuiz.questions"
        :flagged-ids="store.flaggedQuestionIds"
        :time-left="submitted || store.attemptMode === 'practice' ? undefined : timeLeft ?? undefined"
        @jump="store.goToIndex"
      />

      <div class="question-wrap">
        <QuizQuestion
          v-if="currentQuestion"
          :question="currentQuestion"
          :selected-option-id="answers[currentQuestion.id]"
          :show-result="submitted || reviewMode || (store.attemptMode === 'practice' && isCurrentChecked)"
          :question-number="currentIndex + 1"
          :total="currentQuiz.questions.length"
          @select="handleSelect"
        />

        <!-- السؤال الذي له شرح يعرض نتيجته بنفسه داخل QuestionRenderer -->
        <div
          v-if="store.attemptMode === 'practice' && currentQuestion && !currentQuestion.explanation && isCurrentChecked && currentFeedback"
          class="practice-feedback font-ar"
          :class="currentFeedback.isCorrect ? 'practice-feedback--ok' : 'practice-feedback--wrong'"
        >
          <div class="practice-feedback-head">
            <AppIcon
              :name="currentFeedback.isCorrect ? 'CheckCircle2' : 'XCircle'"
              :size="20"
              :color="currentFeedback.isCorrect ? 'var(--color-success)' : 'var(--color-error)'"
            />
            <strong>{{ currentFeedback.isCorrect ? 'إجابة صحيحة!' : 'إجابة غير صحيحة' }}</strong>
          </div>
          <p v-if="currentFeedback.explanation" class="practice-feedback-body">
            {{ currentFeedback.explanation }}
          </p>
        </div>
      </div>

      <div class="quiz-actions">
        <AppButton
          variant="secondary"
          :disabled="currentIndex === 0"
          @click="store.goPrev"
        >
          <AppIcon name="ChevronRight" :size="18" />
          <span>السابق</span>
        </AppButton>

        <div class="quiz-actions-end">
          <AppButton
            v-if="canCheckCurrent"
            variant="secondary"
            :loading="checking"
            @click="handleCheckCurrent"
          >
            <AppIcon name="Lightbulb" :size="16" />
            <span>تحقق من الإجابة</span>
          </AppButton>

          <AppButton
            v-if="!isLast"
            @click="store.goNext"
          >
            <span>التالي</span>
            <AppIcon name="ChevronLeft" :size="18" />
          </AppButton>

          <AppButton
            v-else-if="!submitted"
            variant="primary"
            @click="handleSubmitClick"
          >
            تسليم الاختبار
            <AppIcon name="CheckCircle2" :size="18" style="margin-inline-start: 4px" />
          </AppButton>

          <AppButton v-else @click="reviewMode = false">
            النتيجة
          </AppButton>
        </div>
      </div>
    </div>

    <AppModal
      :show="showSubmitConfirm"
      title="تأكيد تسليم الاختبار"
      size="sm"
      @close="showSubmitConfirm = false"
    >
      <div class="submit-confirm-body font-ar">
        <p>قبل تسليم الاختبار، يرجى مراجعة الملاحظات التالية:</p>
        <ul class="submit-confirm-list">
          <li v-if="unansweredCount > 0">
            <AppIcon name="AlertCircle" :size="16" color="var(--color-error)" />
            <span>لديك <strong>{{ unansweredCount }}</strong> سؤال دون إجابة.</span>
          </li>
          <li v-if="flaggedCount > 0">
            <AppIcon name="Flag" :size="16" color="var(--text-link)" />
            <span>لديك <strong>{{ flaggedCount }}</strong> سؤال مؤجّل للمراجعة.</span>
          </li>
        </ul>
      </div>
      <template #footer>
        <AppButton variant="secondary" @click="showSubmitConfirm = false">
          العودة للمراجعة
        </AppButton>
        <AppButton variant="primary" @click="doSubmit">
          تأكيد التسليم
        </AppButton>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.quiz-page {
  padding: var(--page-top) 0 var(--page-bottom);
  min-height: calc(100vh - var(--navbar-height));
}

.quiz-picker h1 {
  font-size: var(--text-h1);
  margin-bottom: var(--space-xs);
}

.mb-md { margin-bottom: var(--space-md); }

.practice-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
  padding: var(--space-lg);
  margin-bottom: var(--space-lg);
  background: var(--tint-brand);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
}

.practice-banner-info {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  min-width: 240px;
  flex: 1;
}

.practice-banner-icon {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-md);
  background: var(--tint-brand);
  color: var(--text-link);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.practice-banner h2 {
  font-size: var(--text-h4);
  color: var(--text-brand);
  margin-bottom: 2px;
}

.practice-banner p {
  font-size: var(--text-body-sm);
}

.quiz-filters {
  margin-bottom: var(--space-lg);
}

.quiz-search-bar {
  position: relative;
  max-width: 400px;
}

.quiz-search-icon {
  position: absolute;
  inset-inline-start: var(--space-md);
  top: 50%;
  transform: translateY(-50%);
}

.quiz-search-input {
  width: 100%;
  height: 48px;
  padding-inline-start: calc(var(--space-md) * 2 + 18px);
  padding-inline-end: var(--space-md);
  background-color: var(--bg-card);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-full);
  font-size: var(--text-body-sm);
  outline: none;
  color: var(--text-primary);
}

.quiz-search-input:focus {
  border-color: var(--focus-color);
  box-shadow: var(--focus-ring);
}

.empty-state {
  text-align: center;
  padding: var(--space-3xl) var(--space-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
}

.quiz-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
  gap: var(--space-md);
}

.quiz-card {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.quiz-card-head {
  display: flex;
  gap: var(--space-sm);
  align-items: flex-start;
}

.quiz-card-head h3 {
  font-size: var(--text-h4);
  color: var(--text-brand);
  margin-bottom: var(--space-xxs);
}

.quiz-card-head p {
  font-size: var(--text-body-sm);
}

.quiz-card-meta {
  display: flex;
  gap: var(--space-md);
  font-size: var(--text-caption);
  color: var(--text-secondary);
  flex-wrap: wrap;
}

.quiz-card-meta span {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xxs);
}

.quiz-session {
  max-width: 800px;
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
}

.quiz-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-md);
  flex-wrap: wrap;
  padding-bottom: var(--space-sm);
  border-bottom: 1px solid var(--border-color);
}

.toolbar-title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.quiz-toolbar h2 {
  font-size: var(--text-h3);
}

.toolbar-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
}

.flag-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding-inline: var(--space-sm);
  border-radius: var(--radius-full);
  border: 1.5px solid var(--border-color);
  background-color: var(--bg-section);
  color: var(--text-secondary);
  font-size: var(--text-caption);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.flag-btn:hover {
  border-color: var(--color-selected-border);
  color: var(--text-link);
}

.flag-btn--active {
  border-color: var(--color-selected-border);
  background-color: var(--tint-selected);
  color: var(--text-link);
}

.exit-btn {
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  color: var(--text-muted);
  transition: all var(--duration-fast);
}

.exit-btn:hover {
  color: var(--text-error);
  background-color: var(--tint-error);
}

.question-wrap {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: var(--space-2xl);
  min-height: 400px;
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.practice-feedback {
  padding: var(--space-md) var(--space-lg);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.practice-feedback--ok {
  background-color: var(--tint-success);
  border-color: var(--color-success);
}

.practice-feedback--wrong {
  background-color: var(--tint-error);
  border-color: var(--color-error);
}

.practice-feedback-head {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
}

.practice-feedback-body {
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
  line-height: 1.6;
}

.quiz-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-md);
  flex-wrap: wrap;
}

.quiz-actions-end {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.submit-confirm-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  color: var(--text-primary);
}

.submit-confirm-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.submit-confirm-list li {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
}

.results-footer {
  display: flex;
  justify-content: center;
  margin-top: var(--space-xl);
}

.quiz-actions :deep(.app-btn) { height: 48px; }

@media (max-width: 602px) {
  .question-wrap { padding: var(--space-md); }
  .quiz-actions { gap: var(--space-xs); }
  .quiz-actions > *,
  .quiz-actions-end { flex: 1 1 0; }
  .quiz-actions-end > * { flex: 1; }
  .quiz-actions :deep(.app-btn) { width: 100%; white-space: normal; }
}
</style>
