<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
import { useQuizStore } from '@/stores/quiz';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { getApiBase } from '@/services/http/client';
import { fetchMyMistakes, type MyMistakeItem } from '@/services/quizAttemptsService';
import type { QuestionDifficulty } from '@/types/quiz';

const router = useRouter();
const curriculumStore = useCurriculumStore();
const quizStore = useQuizStore();
const { user } = useAuth();
const toast = useToast();

const selectedSubjectId = ref('');
const selectedDifficulty = ref<'' | QuestionDifficulty>('');
const loading = ref(true);
const starting = ref(false);
const errorMsg = ref('');
const mistakes = ref<MyMistakeItem[]>([]);
const total = ref(0);
const expandedIds = ref<Set<string>>(new Set());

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

const difficultyLabel: Record<QuestionDifficulty, string> = {
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب'
};

function toggleExplanation(qid: string) {
  const next = new Set(expandedIds.value);
  if (next.has(qid)) next.delete(qid);
  else next.add(qid);
  expandedIds.value = next;
}

async function loadMistakes() {
  loading.value = true;
  errorMsg.value = '';
  if (!getApiBase()) {
    loading.value = false;
    mistakes.value = [];
    total.value = 0;
    return;
  }
  try {
    const res = await fetchMyMistakes({
      ...(selectedSubjectId.value ? { subjectId: selectedSubjectId.value } : {}),
      ...(selectedDifficulty.value ? { difficulty: selectedDifficulty.value } : {}),
      limit: 50
    });
    mistakes.value = res.items;
    total.value = res.total;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'تعذّر تحميل بنك الأخطاء';
  } finally {
    loading.value = false;
  }
}

async function practiceMistakesNow() {
  starting.value = true;
  try {
    const res = await quizStore.startDynamicSession({
      mode: 'practice',
      title: 'تدريب على أخطائي',
      filters: {
        onlyWrong: true,
        ...(selectedSubjectId.value ? { subjectId: selectedSubjectId.value } : {}),
        ...(selectedDifficulty.value ? { difficulty: selectedDifficulty.value } : {}),
        count: 20
      }
    });
    if (res.ok) {
      await router.push('/quiz/session');
    } else {
      toast.error(res.error ?? 'لا توجد أسئلة خاطئة متاحة حالياً للتدريب');
    }
  } finally {
    starting.value = false;
  }
}

watch([selectedSubjectId, selectedDifficulty], () => {
  void loadMistakes();
});

onMounted(async () => {
  if (!curriculumStore.stages.length) {
    await curriculumStore.hydrateFromApi();
  }
  await loadMistakes();
});
</script>

<template>
  <div class="mistakes-page container">
    <header class="page-head">
      <div>
        <h1 class="font-ar text-navy">بنك أخطائي</h1>
        <p class="font-ar text-secondary">
          كل الأسئلة التي أخطأت فيها سابقاً محفوظة هنا لمراجعتها وإتقانها.
        </p>
      </div>
      <AppButton
        :disabled="mistakes.length === 0"
        :loading="starting"
        @click="practiceMistakesNow"
      >
        <AppIcon name="RotateCcw" :size="16" />
        <span style="margin-inline-start: 6px">تدرّب على أخطائي الآن</span>
      </AppButton>
    </header>

    <div class="filters-bar">
      <div class="filter-field">
        <label class="font-ar text-secondary" for="m-subject">المادة</label>
        <select id="m-subject" v-model="selectedSubjectId" class="filter-select font-ar">
          <option value="">كل المواد</option>
          <option v-for="s in availableSubjects" :key="s.id" :value="s.id">
            {{ s.name }}
          </option>
        </select>
      </div>

      <div class="filter-field">
        <label class="font-ar text-secondary" for="m-diff">الصعوبة</label>
        <select id="m-diff" v-model="selectedDifficulty" class="filter-select font-ar">
          <option value="">الكل</option>
          <option value="easy">سهل</option>
          <option value="medium">متوسط</option>
          <option value="hard">صعب</option>
        </select>
      </div>

      <div class="count-pill font-ar">
        إجمالي الأخطاء: <strong class="font-en">{{ total }}</strong>
      </div>
    </div>

    <div v-if="loading" class="state-card font-ar text-secondary">جاري تحميل الأخطاء...</div>

    <div v-else-if="errorMsg" class="state-card state-card--error font-ar">
      <AppIcon name="AlertCircle" :size="24" color="var(--color-error)" />
      <span>{{ errorMsg }}</span>
      <AppButton variant="secondary" @click="loadMistakes">إعادة المحاولة</AppButton>
    </div>

    <div v-else-if="mistakes.length === 0" class="state-card">
      <AppIcon name="CheckCircle2" :size="48" color="var(--color-success)" />
      <h2 class="font-ar text-navy">ممتاز! لا توجد أخطاء مسجّلة</h2>
      <p class="font-ar text-secondary">
        استمر في حل الأسئلة من بنك الأسئلة، وإذا أخطأت في أي سؤال سيظهر هنا للمراجعة السريعة.
      </p>
      <AppButton @click="router.push('/practice')">ابدأ جلسة جديدة</AppButton>
    </div>

    <div v-else class="mistakes-list">
      <article v-for="item in mistakes" :key="item.questionId" class="mistake-card">
        <div class="mistake-head">
          <div class="mistake-badges">
            <AppBadge variant="danger">أخطأت {{ item.wrongCount }} مرة</AppBadge>
            <AppBadge variant="info">{{ item.type }}</AppBadge>
            <AppBadge
              :variant="item.difficulty === 'hard' ? 'danger' : item.difficulty === 'medium' ? 'warning' : 'success'"
            >
              {{ difficultyLabel[item.difficulty] ?? item.difficulty }}
            </AppBadge>
          </div>
          <span v-if="item.subjectId && curriculumStore.findSubjectById(item.subjectId)" class="font-ar text-secondary subject-tag">
            {{ curriculumStore.findSubjectById(item.subjectId)?.name }}
          </span>
        </div>

        <p class="mistake-stem font-ar">{{ item.stem }}</p>

        <div v-if="item.explanation" class="mistake-exp-wrap">
          <button
            type="button"
            class="exp-toggle font-ar"
            @click="toggleExplanation(item.questionId)"
          >
            <AppIcon :name="expandedIds.has(item.questionId) ? 'ChevronUp' : 'ChevronDown'" :size="16" />
            <span>{{ expandedIds.has(item.questionId) ? 'إخفاء الشرح' : 'عرض الشرح' }}</span>
          </button>
          <p v-if="expandedIds.has(item.questionId)" class="exp-body font-ar">
            {{ item.explanation }}
          </p>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.mistakes-page {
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

.filters-bar {
  display: flex;
  align-items: flex-end;
  gap: var(--space-md);
  flex-wrap: wrap;
  margin-bottom: var(--space-xl);
  padding: var(--space-md) var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 180px;
}

.filter-field label {
  font-size: var(--text-caption);
  font-weight: var(--weight-semibold);
}

.filter-select {
  height: 40px;
  padding: 0 var(--space-sm);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-section);
  color: var(--text-primary);
}

.count-pill {
  margin-inline-start: auto;
  padding: 8px 14px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--text-primary);
  font-size: var(--text-body-sm);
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

.mistakes-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.mistake-card {
  padding: var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.mistake-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.mistake-badges {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

.subject-tag {
  font-size: var(--text-caption);
}

.mistake-stem {
  font-size: var(--text-body);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
  line-height: 1.6;
}

.mistake-exp-wrap {
  padding-top: var(--space-xs);
  border-top: 1px dashed var(--border-color);
}

.exp-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-teal);
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
  cursor: pointer;
}

.exp-body {
  margin-top: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  background: var(--bg-section);
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
  line-height: 1.6;
}
</style>
