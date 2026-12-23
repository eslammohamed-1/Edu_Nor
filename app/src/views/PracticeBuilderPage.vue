<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
import { useQuizStore } from '@/stores/quiz';
import { useAuth } from '@/composables/useAuth';
import { useAuthRedirect } from '@/composables/useAuthRedirect';
import { useToast } from '@/composables/useToast';
import { getApiBase } from '@/services/http/client';
import {
  fetchMySubscription,
  type MySubscriptionSummary
} from '@/services/subscriptionService';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import type { AttemptMode } from '@/services/quizAttemptsService';
import type { QuestionDifficulty } from '@/types/quiz';

const route = useRoute();
const router = useRouter();
const curriculumStore = useCurriculumStore();
const quizStore = useQuizStore();
const { user, isAuthenticated } = useAuth();
const toast = useToast();
const { loginThenReturn } = useAuthRedirect();

const selectedSubjectId = ref<string>('');
const selectedChapterId = ref<string>('');
const selectedLessonId = ref<string>('');
const difficulty = ref<'all' | QuestionDifficulty>('all');
const sourceFilter = ref<'all' | 'unseen' | 'wrong'>('all');
const questionCount = ref<number>(10);
const mode = ref<AttemptMode>('practice');
const starting = ref(false);
const errorMsg = ref('');
const paywallBlocked = ref(false);
const subSummary = ref<MySubscriptionSummary | null>(null);

const availableSubjects = computed(() => curriculumStore.practiceSubjects(user.value ?? null));

const selectedSubject = computed(() =>
  availableSubjects.value.find((s) => s.id === selectedSubjectId.value)
);

const availableUnits = computed(() => {
  const map = new Map<string, { id: string; title: string }>();
  for (const u of selectedSubject.value?.units ?? []) map.set(u.id, { id: u.id, title: u.title });
  for (const l of selectedSubject.value?.lessons ?? []) {
    if (l.chapterId && !map.has(l.chapterId)) {
      map.set(l.chapterId, { id: l.chapterId, title: l.unitTitle || 'وحدة عامة' });
    }
  }
  return [...map.values()];
});

const availableLessons = computed(() => {
  if (!selectedSubject.value) return [];
  if (!selectedChapterId.value) return selectedSubject.value.lessons;
  return selectedSubject.value.lessons.filter((l) => l.chapterId === selectedChapterId.value);
});

watch(selectedSubjectId, () => {
  if (!availableUnits.value.some((u) => u.id === selectedChapterId.value)) {
    selectedChapterId.value = '';
  }
  if (!availableLessons.value.some((l) => l.id === selectedLessonId.value)) {
    selectedLessonId.value = '';
  }
});

watch(selectedChapterId, () => {
  if (selectedLessonId.value && !availableLessons.value.some((l) => l.id === selectedLessonId.value)) {
    selectedLessonId.value = '';
  }
});

function applyQueryPrefill() {
  const q = route.query;
  if (typeof q.subjectId === 'string') selectedSubjectId.value = q.subjectId;
  if (typeof q.chapterId === 'string') selectedChapterId.value = q.chapterId;
  if (typeof q.lessonId === 'string') selectedLessonId.value = q.lessonId;
  if (q.mode === 'exam' || q.mode === 'practice') mode.value = q.mode;
  if (q.onlyWrong === 'true' || q.onlyWrong === '1') sourceFilter.value = 'wrong';
}

onMounted(async () => {
  if (!curriculumStore.stages.length) {
    await curriculumStore.hydrateFromApi();
  }
  applyQueryPrefill();
  if (getApiBase() && isAuthenticated.value) {
    try {
      subSummary.value = await fetchMySubscription();
    } catch {
      /* ignore offline */
    }
  }
});

async function handleStart() {
  errorMsg.value = '';
  paywallBlocked.value = false;
  starting.value = true;
  try {
    const subjName = selectedSubject.value?.name;
    const title = subjName
      ? `${mode.value === 'practice' ? 'تدريب' : 'اختبار'} — ${subjName}`
      : mode.value === 'practice'
        ? 'جلسة تدريب مخصّصة'
        : 'اختبار مخصّص';

    const res = await quizStore.startDynamicSession({
      mode: mode.value,
      title,
      filters: {
        ...(user.value?.stage ? { stage: user.value.stage } : {}),
        ...(user.value?.grade ? { grade: user.value.grade } : {}),
        ...(selectedSubjectId.value ? { subjectId: selectedSubjectId.value } : {}),
        ...(selectedChapterId.value ? { chapterId: selectedChapterId.value } : {}),
        ...(selectedLessonId.value ? { lessonId: selectedLessonId.value } : {}),
        ...(difficulty.value !== 'all' ? { difficulty: difficulty.value } : {}),
        ...(sourceFilter.value === 'wrong' ? { onlyWrong: true } : {}),
        ...(sourceFilter.value === 'unseen' ? { onlyUnseen: true } : {}),
        count: questionCount.value,
        duration: mode.value === 'exam' ? Math.max(5, Math.ceil(questionCount.value * 1.5)) : 0
      }
    });

    if (res.ok) {
      if (res.paywallNotice) toast.info(res.paywallNotice, 5000);
      await router.push('/quiz/session');
    } else {
      errorMsg.value = res.error ?? 'لا توجد أسئلة مطابقة للفلتر المحدد';
      paywallBlocked.value = Boolean(res.paywallCode);
      toast.error(errorMsg.value);
      if (quizStore.needsLogin) await loginThenReturn();
    }
  } finally {
    starting.value = false;
  }
}
</script>

<template>
  <div class="builder-page container">
    <header class="builder-head">
      <div class="head-icon">
        <AppIcon name="SlidersHorizontal" :size="32" color="var(--text-link)" />
      </div>
      <div>
        <h1 class="font-ar text-brand">كوّن اختبارك المخصص</h1>
        <p class="font-ar text-secondary">
          اختر المادة والوحدة والصعوبة وابدأ التدريب بشرح فوري أو امتحاناً بوقت حقيقي.
        </p>
      </div>
    </header>

    <div v-if="subSummary && subSummary.paywallEnabled" class="quota-bar font-ar">
      <template v-if="subSummary.unlimited || subSummary.isSubscribed">
        <div class="quota-info">
          <AppBadge variant="success">اشتراك فعّال</AppBadge>
          <span>يمكنك حل الأسئلة بدون حدود يومية.</span>
        </div>
      </template>
      <template v-else>
        <div class="quota-info">
          <AppBadge :variant="(subSummary.dailyRemaining ?? 0) > 0 ? 'gold' : 'danger'">
            النسخة المجانية
          </AppBadge>
          <span>
            المتبقي لك اليوم:
            <strong class="font-en">{{ subSummary.dailyRemaining ?? 0 }}</strong>
            من
            <strong class="font-en">{{ subSummary.dailyLimit }}</strong>
            سؤال معاينة مجاني
          </span>
        </div>
        <RouterLink to="/pricing" class="upgrade-link">
          <AppIcon name="Crown" :size="14" /> اشترك أو فعّل كود
        </RouterLink>
      </template>
    </div>

    <div v-if="paywallBlocked" class="paywall-card font-ar">
      <div class="paywall-card-info">
        <AppIcon name="Lock" :size="24" color="var(--text-link)" />
        <div>
          <strong>محتوى مخصّص للمشتركين</strong>
          <p>{{ errorMsg }}</p>
        </div>
      </div>
      <AppButton @click="router.push('/pricing')">اشترك الآن أو فعّل كود</AppButton>
    </div>

    <div v-if="!curriculumStore.isLoading && !availableSubjects.length" class="builder-card builder-empty">
      <AppIcon name="BookOpen" :size="48" color="var(--text-muted)" />
      <h2 class="font-ar text-brand">لا توجد أسئلة للتدريب بعد</h2>
      <p class="font-ar text-secondary">ستظهر المواد هنا فور إضافة أسئلتها.</p>
    </div>

    <form v-else class="builder-card" @submit.prevent="handleStart">
      <div class="field-grid">
        <div class="field">
          <label class="field-label font-ar" for="pb-subject">المادة الدراسية</label>
          <select id="pb-subject" v-model="selectedSubjectId" class="field-select font-ar">
            <option value="">كل المواد المتاحة</option>
            <option v-for="s in availableSubjects" :key="s.id" :value="s.id">
              {{ s.name }}
            </option>
          </select>
        </div>

        <div class="field">
          <label class="field-label font-ar" for="pb-unit">الوحدة (اختياري)</label>
          <select
            id="pb-unit"
            v-model="selectedChapterId"
            class="field-select font-ar"
            :disabled="!availableUnits.length"
          >
            <option value="">كل الوحدات</option>
            <option v-for="u in availableUnits" :key="u.id" :value="u.id">
              {{ u.title }}
            </option>
          </select>
        </div>

        <div class="field">
          <label class="field-label font-ar" for="pb-lesson">الدرس (اختياري)</label>
          <select
            id="pb-lesson"
            v-model="selectedLessonId"
            class="field-select font-ar"
            :disabled="!availableLessons.length"
          >
            <option value="">كل الدروس</option>
            <option v-for="l in availableLessons" :key="l.id" :value="l.id">
              {{ l.title }}
            </option>
          </select>
        </div>
      </div>

      <div class="field">
        <span class="field-label font-ar">مستوى الصعوبة</span>
        <div class="chip-group">
          <button
            v-for="opt in [
              { id: 'all', label: 'الكل' },
              { id: 'easy', label: 'سهل' },
              { id: 'medium', label: 'متوسط' },
              { id: 'hard', label: 'صعب' }
            ]"
            :key="opt.id"
            type="button"
            class="chip font-ar"
            :class="{ 'chip--active': difficulty === opt.id }"
            @click="difficulty = opt.id as 'all' | QuestionDifficulty"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field-label font-ar">مصدر الأسئلة</span>
        <div class="chip-group">
          <button
            v-for="opt in [
              { id: 'all', label: 'كل الأسئلة' },
              { id: 'unseen', label: 'أسئلة لم أحلها بعد' },
              { id: 'wrong', label: 'أخطائي السابقة فقط' }
            ]"
            :key="opt.id"
            type="button"
            class="chip font-ar"
            :class="{ 'chip--active': sourceFilter === opt.id }"
            @click="sourceFilter = opt.id as 'all' | 'unseen' | 'wrong'"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field-label font-ar">عدد الأسئلة</span>
        <div class="chip-group">
          <button
            v-for="n in [5, 10, 20, 30]"
            :key="n"
            type="button"
            class="chip font-en"
            :class="{ 'chip--active': questionCount === n }"
            @click="questionCount = n"
          >
            {{ n }}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field-label font-ar">وضع الجلسة</span>
        <div class="mode-grid">
          <button
            type="button"
            class="mode-card"
            :class="{ 'mode-card--active': mode === 'practice' }"
            :aria-pressed="mode === 'practice'"
            @click="mode = 'practice'"
          >
            <AppIcon name="Lightbulb" :size="24" color="var(--text-link)" />
            <div>
              <strong class="font-ar">تدريب بشرح فوري</strong>
              <p class="font-ar text-secondary">بدون وقت • تحقق فوري وشرح بعد كل سؤال</p>
            </div>
          </button>
          <button
            type="button"
            class="mode-card"
            :class="{ 'mode-card--active': mode === 'exam' }"
            :aria-pressed="mode === 'exam'"
            @click="mode = 'exam'"
          >
            <AppIcon name="Timer" :size="24" color="var(--text-link)" />
            <div>
              <strong class="font-ar">امتحان بوقت</strong>
              <p class="font-ar text-secondary">
                مؤقت ({{ Math.max(5, Math.ceil(questionCount * 1.5)) }} دقيقة) • تقرير نقاط ضعف في النهاية
              </p>
            </div>
          </button>
        </div>
      </div>

      <p v-if="errorMsg" class="error-banner font-ar">{{ errorMsg }}</p>

      <div class="builder-submit">
        <AppButton type="submit" size="lg" :loading="starting" block>
          <AppIcon name="Play" :size="18" />
          <span>
            {{ mode === 'practice' ? 'ابدأ التدريب الآن' : 'ابدأ الامتحان الآن' }}
          </span>
        </AppButton>
      </div>
    </form>
  </div>
</template>

<style scoped>
.builder-page {
  padding-block: var(--page-top) var(--page-bottom);
  max-width: 820px;
  margin: 0 auto;
}

.builder-head {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  margin-bottom: var(--space-xl);
}

.head-icon {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-md);
  background: var(--tint-brand);
  color: var(--text-link);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.builder-head h1 {
  font-size: var(--text-h1);
  margin-bottom: var(--space-xxs);
}

.builder-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: var(--space-md);
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.field-label {
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.field-select {
  width: 100%;
  min-width: 0;
}

.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.chip {
  min-height: 40px;
  padding-inline: var(--space-lg);
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-page);
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
  font-weight: var(--weight-medium);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.chip--active {
  background: var(--color-selected);
  border-color: var(--color-selected);
  color: var(--color-on-selected);
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-md);
}

.mode-card {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
  text-align: start;
  padding: var(--space-lg);
  border-radius: var(--radius-md);
  border: 1.5px solid var(--border-color);
  background: var(--bg-page);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.mode-card p {
  font-size: var(--text-caption);
  margin-top: var(--space-xxs);
}

.mode-card--active {
  border-color: var(--color-selected-border);
  background: var(--tint-selected);
  box-shadow: var(--shadow-sm);
}

.error-banner {
  padding: var(--space-md);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--text-error);
  font-size: var(--text-body-sm);
  text-align: center;
}

.quota-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--space-md) var(--space-lg);
  margin-bottom: var(--space-lg);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  font-size: var(--text-body-sm);
  color: var(--text-primary);
}

.quota-info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
}

.upgrade-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: var(--weight-semibold);
  color: var(--text-link);
  text-decoration: none;
  white-space: nowrap;
}

.upgrade-link:hover {
  text-decoration: underline;
}

.paywall-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--space-lg);
  margin-bottom: var(--space-lg);
  border-radius: var(--radius-md);
  border: 1.5px solid color-mix(in srgb, var(--color-selected-border) 45%, transparent);
  background: color-mix(in srgb, var(--color-action) 10%, var(--bg-card));
}

.paywall-card-info {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
  flex: 1;
  min-width: 240px;
}

.paywall-card-info strong {
  display: block;
  margin-bottom: 2px;
  color: var(--text-brand);
}

.paywall-card-info p {
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
  margin: 0;
}

.upgrade-link { min-height: 32px; }

@media (max-width: 602px) {
  .builder-card { padding: var(--space-md); }
  .field-grid,
  .mode-grid { grid-template-columns: minmax(0, 1fr); }
}
.builder-empty {
  align-items: center;
  text-align: center;
  padding-block: var(--space-3xl);
}
</style>
