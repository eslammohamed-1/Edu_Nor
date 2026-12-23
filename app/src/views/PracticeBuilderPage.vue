<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
import { useQuizStore } from '@/stores/quiz';
import { useAuth } from '@/composables/useAuth';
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

const availableSubjects = computed(() => {
  if (user.value?.role === 'student' && user.value.stage && user.value.grade) {
    const mine = curriculumStore.subjectsForUser(user.value);
    if (mine.length > 0) return mine;
  }
  const seen = new Set<string>();
  const out = [];
  for (const st of curriculumStore.stages) {
    for (const gr of st.grades) {
      for (const tm of gr.terms) {
        for (const s of tm.subjects) {
          if (!seen.has(s.id)) {
            seen.add(s.id);
            out.push(s);
          }
        }
      }
    }
  }
  return out;
});

const selectedSubject = computed(() =>
  availableSubjects.value.find((s) => s.id === selectedSubjectId.value)
);

const availableUnits = computed(() => {
  if (!selectedSubject.value) return [];
  const map = new Map<string, { id: string; title: string }>();
  for (const l of selectedSubject.value.lessons) {
    const cid = l.chapterId ?? l.unitTitle ?? '';
    if (!cid) continue;
    if (!map.has(cid)) {
      map.set(cid, { id: l.chapterId ?? '', title: l.unitTitle || 'وحدة عامة' });
    }
  }
  return [...map.values()].filter((u) => Boolean(u.id));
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
        <AppIcon name="SlidersHorizontal" :size="32" color="var(--color-gold)" />
      </div>
      <div>
        <h1 class="font-ar text-navy">كوّن اختبارك المخصص</h1>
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
        <AppIcon name="Lock" :size="24" color="var(--color-gold)" />
        <div>
          <strong>محتوى مخصّص للمشتركين</strong>
          <p>{{ errorMsg }}</p>
        </div>
      </div>
      <AppButton @click="router.push('/pricing')">اشترك الآن أو فعّل كود</AppButton>
    </div>

    <form class="builder-card" @submit.prevent="handleStart">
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
            @click="mode = 'practice'"
          >
            <AppIcon name="Lightbulb" :size="24" color="var(--color-teal)" />
            <div>
              <strong class="font-ar">تدريب بشرح فوري</strong>
              <p class="font-ar text-secondary">بدون وقت • تحقق فوري وشرح بعد كل سؤال</p>
            </div>
          </button>
          <button
            type="button"
            class="mode-card"
            :class="{ 'mode-card--active': mode === 'exam' }"
            @click="mode = 'exam'"
          >
            <AppIcon name="Timer" :size="24" color="var(--color-gold)" />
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
          <span style="margin-inline-start: 6px">
            {{ mode === 'practice' ? 'ابدأ التدريب الآن' : 'ابدأ الامتحان الآن' }}
          </span>
        </AppButton>
      </div>
    </form>
  </div>
</template>

<style scoped>
.builder-page {
  padding: var(--space-2xl) var(--space-md) var(--space-4xl);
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
  width: 60px;
  height: 60px;
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--color-gold) 14%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.builder-head h1 {
  font-size: var(--text-h1);
  margin-bottom: 4px;
}

.builder-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
  padding: var(--space-2xl);
  box-shadow: var(--shadow-md);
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
  height: 44px;
  padding: 0 var(--space-md);
  border-radius: var(--radius-md);
  border: 1.5px solid var(--border-color);
  background: var(--bg-page);
  color: var(--text-primary);
  font-size: var(--text-body-sm);
}

.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.chip {
  padding: var(--space-xs) var(--space-lg);
  border-radius: var(--radius-full);
  border: 1.5px solid var(--border-color);
  background: var(--bg-page);
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
  font-weight: var(--weight-medium);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.chip--active {
  background: var(--color-navy);
  border-color: var(--color-navy);
  color: #fff;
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
  border-radius: var(--radius-lg);
  border: 1.5px solid var(--border-color);
  background: var(--bg-page);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.mode-card p {
  font-size: var(--text-caption);
  margin-top: 4px;
}

.mode-card--active {
  border-color: var(--color-gold);
  background: color-mix(in srgb, var(--color-gold) 10%, var(--bg-card));
  box-shadow: var(--shadow-sm);
}

.error-banner {
  padding: var(--space-md);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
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
  border-radius: var(--radius-lg);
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
  color: var(--color-gold);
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
  border-radius: var(--radius-lg);
  border: 1.5px solid color-mix(in srgb, var(--color-gold) 45%, transparent);
  background: color-mix(in srgb, var(--color-gold) 10%, var(--bg-card));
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
  color: var(--color-navy);
}

.paywall-card-info p {
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
  margin: 0;
}
</style>
