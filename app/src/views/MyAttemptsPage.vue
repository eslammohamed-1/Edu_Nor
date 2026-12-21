<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppModal from '@/components/common/AppModal.vue';
import { getApiBase } from '@/services/http/client';
import {
  fetchMyQuizAttemptDetail,
  fetchMyQuizAttempts,
  type MyQuizAttemptDetail,
  type MyQuizAttemptSummary
} from '@/services/quizAttemptsService';

const router = useRouter();
const loading = ref(true);
const errorMsg = ref('');
const attempts = ref<MyQuizAttemptSummary[]>([]);
const total = ref(0);

const detailOpen = ref(false);
const detailLoading = ref(false);
const detailError = ref('');
const selectedDetail = ref<MyQuizAttemptDetail | null>(null);

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

async function loadAttempts() {
  loading.value = true;
  errorMsg.value = '';
  if (!getApiBase()) {
    loading.value = false;
    attempts.value = [];
    total.value = 0;
    return;
  }
  try {
    const res = await fetchMyQuizAttempts({ limit: 50, offset: 0 });
    attempts.value = res.items;
    total.value = res.total;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'تعذّر تحميل سجل المحاولات';
  } finally {
    loading.value = false;
  }
}

async function openDetail(attemptId: string) {
  detailOpen.value = true;
  detailLoading.value = true;
  detailError.value = '';
  selectedDetail.value = null;
  try {
    selectedDetail.value = await fetchMyQuizAttemptDetail(attemptId);
  } catch (err) {
    detailError.value = err instanceof Error ? err.message : 'تعذّر تحميل تفاصيل المحاولة';
  } finally {
    detailLoading.value = false;
  }
}

function getResultForQuestion(detail: MyQuizAttemptDetail, questionId: string) {
  return detail.results.find((r) => r.questionId === questionId);
}

function getAnswerForQuestion(detail: MyQuizAttemptDetail, questionId: string) {
  return detail.answers.find((a) => a.questionId === questionId);
}

function formatAnswerValue(val: string | null | undefined): string {
  if (!val) return 'لم تتم الإجابة';
  if (val.startsWith('[') || val.startsWith('{')) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.join('، ');
      if (parsed && typeof parsed === 'object') {
        return Object.entries(parsed)
          .map(([k, v]) => `${k}: ${String(v)}`)
          .join(' | ');
      }
    } catch {
      /* fallback raw */
    }
  }
  return val;
}

onMounted(() => {
  void loadAttempts();
});
</script>

<template>
  <div class="attempts-page container">
    <header class="page-head">
      <div>
        <h1 class="font-ar text-navy">محاولاتي السابقة</h1>
        <p class="font-ar text-secondary">
          تابع سجل اختباراتك وجلسات التدريب وراجع إجاباتك مع الشرح في أي وقت.
        </p>
      </div>
      <AppButton @click="router.push('/practice')">
        <AppIcon name="Plus" :size="16" />
        <span style="margin-inline-start: 6px">جلسة جديدة</span>
      </AppButton>
    </header>

    <div v-if="loading" class="state-card font-ar text-secondary">جاري تحميل المحاولات...</div>

    <div v-else-if="errorMsg" class="state-card state-card--error font-ar">
      <AppIcon name="AlertCircle" :size="24" color="var(--color-error)" />
      <span>{{ errorMsg }}</span>
      <AppButton variant="secondary" @click="loadAttempts">إعادة المحاولة</AppButton>
    </div>

    <div v-else-if="attempts.length === 0" class="state-card">
      <AppIcon name="History" :size="48" color="var(--text-muted)" />
      <h2 class="font-ar text-navy">لا توجد محاولات بعد</h2>
      <p class="font-ar text-secondary">ابدأ أول جلسة تدريب أو اختبار من بنك الأسئلة ليظهر تقدمك هنا.</p>
      <AppButton @click="router.push('/practice')">ابدأ التدريب الآن</AppButton>
    </div>

    <div v-else class="attempts-list">
      <div class="list-meta font-ar text-secondary">
        إجمالي المحاولات: <strong class="font-en">{{ total }}</strong>
      </div>
      <article v-for="item in attempts" :key="item.id" class="attempt-card">
        <div class="attempt-main">
          <div class="attempt-title-row">
            <h3 class="font-ar text-navy">{{ item.title || 'جلسة اختبار' }}</h3>
            <AppBadge :variant="item.mode === 'practice' ? 'teal' : 'primary'">
              {{ item.mode === 'practice' ? 'تدريب' : 'امتحان' }}
            </AppBadge>
            <AppBadge v-if="item.timedOut" variant="warning">انتهى الوقت</AppBadge>
            <AppBadge v-if="item.finishedAt && item.passed === true" variant="success">ناجح</AppBadge>
            <AppBadge v-else-if="item.finishedAt && item.passed === false" variant="danger">يحتاج تحسين</AppBadge>
            <AppBadge v-else variant="info">غير مكتملة</AppBadge>
          </div>
          <div class="attempt-meta font-ar text-secondary">
            <span>
              <AppIcon name="Clock" :size="14" />
              {{ formatDate(item.finishedAt || item.startedAt) }}
            </span>
            <span v-if="item.score !== null && item.total !== null" class="font-en">
              {{ item.score }} / {{ item.total }} ({{ item.percentage ?? 0 }}%)
            </span>
          </div>
        </div>
        <div class="attempt-actions">
          <AppButton variant="secondary" size="sm" @click="openDetail(item.id)">
            <AppIcon name="Eye" :size="16" />
            <span style="margin-inline-start: 6px">مراجعة المحاولة</span>
          </AppButton>
        </div>
      </article>
    </div>

    <AppModal
      :show="detailOpen"
      :title="selectedDetail?.title || 'مراجعة المحاولة'"
      size="lg"
      @close="detailOpen = false"
    >
      <div v-if="detailLoading" class="modal-state font-ar text-secondary">جاري تحميل التفاصيل...</div>
      <div v-else-if="detailError" class="modal-state font-ar text-error">{{ detailError }}</div>
      <div v-else-if="selectedDetail" class="detail-body">
        <div class="detail-summary">
          <AppBadge :variant="selectedDetail.mode === 'practice' ? 'teal' : 'primary'">
            {{ selectedDetail.mode === 'practice' ? 'تدريب' : 'امتحان' }}
          </AppBadge>
          <span v-if="selectedDetail.score !== null && selectedDetail.total !== null" class="font-en detail-score">
            {{ selectedDetail.score }} / {{ selectedDetail.total }} ({{ selectedDetail.percentage ?? 0 }}%)
          </span>
          <AppBadge v-if="selectedDetail.timedOut" variant="warning">انتهى الوقت</AppBadge>
        </div>

        <div
          v-if="(selectedDetail.reviewQuestions ?? selectedDetail.questions ?? []).length === 0"
          class="modal-state font-ar text-secondary"
        >
          لا تتوفر أسئلة للمراجعة في هذه المحاولة.
        </div>

        <div v-else class="review-list">
          <article
            v-for="(q, idx) in (selectedDetail.reviewQuestions ?? selectedDetail.questions ?? [])"
            :key="q.id"
            class="review-item"
            :class="{
              'review-item--correct': getResultForQuestion(selectedDetail, q.id)?.isCorrect === true || getAnswerForQuestion(selectedDetail, q.id)?.isCorrect === true,
              'review-item--wrong': getResultForQuestion(selectedDetail, q.id)?.isCorrect === false || getAnswerForQuestion(selectedDetail, q.id)?.isCorrect === false
            }"
          >
            <div class="review-head">
              <span class="review-num font-en">#{{ idx + 1 }}</span>
              <AppBadge
                v-if="selectedDetail.finishedAt"
                :variant="
                  getResultForQuestion(selectedDetail, q.id)?.isCorrect ??
                  getAnswerForQuestion(selectedDetail, q.id)?.isCorrect
                    ? 'success'
                    : 'danger'
                "
              >
                {{
                  getResultForQuestion(selectedDetail, q.id)?.isCorrect ??
                  getAnswerForQuestion(selectedDetail, q.id)?.isCorrect
                    ? 'صحيحة'
                    : 'خاطئة'
                }}
              </AppBadge>
            </div>
            <p class="review-stem font-ar">{{ q.stem }}</p>
            <p class="review-answer font-ar text-secondary">
              إجابتك:
              <strong>{{ formatAnswerValue(getAnswerForQuestion(selectedDetail, q.id)?.value) }}</strong>
            </p>
            <p
              v-if="getResultForQuestion(selectedDetail, q.id)?.explanation || q.explanation"
              class="review-exp font-ar"
            >
              <strong>الشرح:</strong>
              {{ getResultForQuestion(selectedDetail, q.id)?.explanation || q.explanation }}
            </p>
          </article>
        </div>
      </div>
      <template #footer>
        <AppButton variant="secondary" @click="detailOpen = false">إغلاق</AppButton>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.attempts-page {
  padding: var(--space-2xl) var(--space-md) var(--space-4xl);
  max-width: 960px;
  margin: 0 auto;
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
  margin-bottom: var(--space-xl);
}

.page-head h1 {
  font-size: var(--text-h1);
  margin-bottom: 4px;
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-md);
  text-align: center;
  padding: var(--space-3xl) var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
}

.state-card--error {
  border-color: color-mix(in srgb, var(--color-error) 35%, transparent);
}

.attempts-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.list-meta {
  font-size: var(--text-body-sm);
}

.attempt-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
  padding: var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
}

.attempt-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  min-width: 220px;
  flex: 1;
}

.attempt-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

.attempt-title-row h3 {
  font-size: var(--text-h4);
}

.attempt-meta {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  flex-wrap: wrap;
  font-size: var(--text-caption);
}

.attempt-meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.modal-state {
  text-align: center;
  padding: var(--space-xl);
}

.text-error {
  color: var(--color-error);
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.detail-summary {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
  padding-bottom: var(--space-sm);
  border-bottom: 1px solid var(--border-color);
}

.detail-score {
  font-weight: var(--weight-bold);
  color: var(--color-navy);
}

.review-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.review-item {
  padding: var(--space-md);
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-color);
  background: var(--bg-section);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.review-item--correct {
  border-color: color-mix(in srgb, var(--color-success) 40%, transparent);
}

.review-item--wrong {
  border-color: color-mix(in srgb, var(--color-error) 40%, transparent);
}

.review-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.review-num {
  font-weight: var(--weight-bold);
  color: var(--text-muted);
  font-size: var(--text-caption);
}

.review-stem {
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.review-answer,
.review-exp {
  font-size: var(--text-body-sm);
  line-height: 1.6;
}

.review-exp {
  padding-top: var(--space-xs);
  border-top: 1px dashed var(--border-color);
  color: var(--text-primary);
}
</style>
