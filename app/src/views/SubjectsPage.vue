<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
import { useAuth } from '@/composables/useAuth';
import SubjectCard from '@/components/courses/SubjectCard.vue';
import SubjectsSkeleton from '@/components/courses/SubjectsSkeleton.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppButton from '@/components/common/AppButton.vue';
import type { Stage, SubjectInfo } from '@/types/course';
import { stageLabel } from '@/config/educationTracks';
import { getApiBase } from '@/services/http/client';
import { readStoredAuth } from '@/lib/authStorage';
import {
  fetchMyQuestionHistorySummary,
  type QuestionHistorySummary
} from '@/services/quizAttemptsService';

const store = useCurriculumStore();
const { user } = useAuth();
const historySummary = ref<QuestionHistorySummary | null>(null);

const STAGE_TABS: Array<{ id: Stage | 'all'; label: string }> = [
  { id: 'all', label: 'جميع المراحل' },
  { id: 'primary', label: 'الابتدائي' },
  { id: 'prep', label: 'الإعدادي' },
  { id: 'secondary', label: 'الثانوي' }
];
/** المراحل التي فيها أسئلة فقط */
const stages = computed(() =>
  STAGE_TABS.filter((t) => t.id === 'all' || store.visibleStages.some((s) => s.slug === t.id))
);

// الصف المحدد (داخل المرحلة)
const selectedGradeId = ref<string | null>(null);
// الترم المحدد (1 أو 2)
const selectedTerm = ref<number>(1);

/** طالب اكتملت بياناته */
const lockStudentToMyOnly = computed(
  () => user.value?.role === 'student' && !!user.value?.stage && !!user.value?.grade
);

const pageSubtitle = computed(() => {
  if (lockStudentToMyOnly.value && user.value?.stage) {
    const g = user.value.grade ? ` — ${user.value.grade}` : '';
    return `بنك أسئلة ${stageLabel(user.value.stage)}${g} — اختر مادة لبدء التدريب أو كوّن اختباراً مخصصاً.`;
  }
  return 'تصفح بنك الأسئلة: اختر المرحلة والصف لعرض المواد وعدد الأسئلة المتاحة.';
});

function onStageTab(id: Stage | 'all') {
  store.setStageFilter(id);
  selectedGradeId.value = null;
}

/** الصفوف التي فيها أسئلة، حسب المرحلة المختارة */
const availableGrades = computed(() =>
  store.visibleStages
    .filter((s) => store.stageFilter === 'all' || s.slug === store.stageFilter)
    .flatMap((s) => s.grades)
);
const selectedGrade = computed(() =>
  availableGrades.value.find((g) => g.id === selectedGradeId.value)
);

/** الترمات التي فيها أسئلة في الصف المختار */
const availableTerms = computed(() => selectedGrade.value?.terms ?? []);
const activeTerm = computed(
  () => availableTerms.value.find((t) => t.order === selectedTerm.value) ?? availableTerms.value[0]
);

interface SubjectEntry {
  key: string;
  subject: SubjectInfo;
  gradeName?: string;
  to?: RouteLocationRaw;
}

/** المواد المعروضة */
const allSubjects = computed<SubjectEntry[]>(() => {
  if (lockStudentToMyOnly.value && user.value) {
    return store.subjectsForUser(user.value).map((subject) => ({ key: subject.id, subject }));
  }
  if (activeTerm.value) {
    const term = activeTerm.value;
    return term.subjects.map((subject) => ({
      key: `${term.id}|${subject.id}`,
      subject,
      to: { path: `/subjects/${subject.id}`, query: { term: term.id } }
    }));
  }
  return availableGrades.value.flatMap((grade) =>
    store.subjectsOfGrade(grade).map((subject) => ({
      key: `${grade.id}|${subject.id}`,
      subject,
      gradeName: grade.name,
      to: { path: `/subjects/${subject.id}`, query: { grade: grade.id } }
    }))
  );
});

const displayedSubjects = computed(() => {
  const q = store.searchQuery.trim().toLowerCase();
  if (!q) return allSubjects.value;
  return allSubjects.value.filter((e) => e.subject.name.toLowerCase().includes(q));
});

const emptyState = computed(() => {
  if (store.loadFailed) {
    return {
      icon: 'AlertCircle',
      title: 'تعذّر تحميل المواد',
      text: 'تأكد من اتصالك بالإنترنت ثم أعد تحميل الصفحة.'
    };
  }
  if (allSubjects.value.length > 0) {
    return {
      icon: 'SearchX',
      title: 'لا توجد مواد مطابقة',
      text: 'جرّب كلمة بحث أخرى.'
    };
  }
  return {
    icon: 'BookOpen',
    title: lockStudentToMyOnly.value ? 'لا توجد أسئلة لصفّك بعد' : 'لا توجد أسئلة بعد',
    text: 'ستظهر المواد هنا فور إضافة أسئلتها.'
  };
});

function questionCountFor(subject: SubjectInfo): number {
  return subject.questionCount ?? 0;
}

function masteryFor(subjectId: string): number | null {
  const b = historySummary.value?.bySubject[subjectId];
  return b ? b.masteryPct : null;
}

async function loadSummary() {
  if (!getApiBase() || !readStoredAuth()?.token) return;
  try {
    historySummary.value = await fetchMyQuestionHistorySummary();
  } catch {
    /* ignore offline */
  }
}

function syncFromUser() {
  const u = user.value;
  if (u?.role === 'student' && u.stage && u.grade) {
    store.setStageFilter(u.stage);
    const stage = store.findStageBySlug(u.stage);
    const grade = stage?.grades.find(g => g.name === u.grade);
    if (grade) selectedGradeId.value = grade.id;
  }
}

onMounted(() => {
  syncFromUser();
  void loadSummary();
});
watch(
  () => [user.value?.id, user.value?.grade, user.value?.stage] as const,
  () => {
    syncFromUser();
    void loadSummary();
  }
);
</script>

<template>
  <SubjectsSkeleton v-if="store.isLoading" />
  
  <div v-else class="subjects-page">
    <section class="page-hero">
      <div class="container">
        <div class="hero-top-row">
          <div>
            <h1 class="page-title text-brand font-ar">
              بنك الأسئلة <span class="text-link">والمواد</span>
            </h1>
            <p class="page-subtitle text-secondary font-ar">
              {{ pageSubtitle }}
            </p>
          </div>
          <RouterLink v-if="allSubjects.length" to="/practice" class="cta-builder-link">
            <AppButton size="lg">
              <AppIcon name="SlidersHorizontal" :size="18" />
              <span>كوّن اختباراً مخصصاً</span>
            </AppButton>
          </RouterLink>
        </div>

        <div v-if="allSubjects.length" class="search-bar">
          <AppIcon name="Search" :size="20" color="var(--text-muted)" class="search-icon" />
          <input
            :value="store.searchQuery"
            @input="store.setSearch(($event.target as HTMLInputElement).value)"
            type="search"
            class="search-input font-ar"
            placeholder="ابحث عن مادة..."
          />
        </div>

        <!-- تبويبات المراحل -->
        <div v-if="!lockStudentToMyOnly && stages.length > 2" class="stage-tabs">
          <button
            v-for="stage in stages"
            :key="stage.id"
            type="button"
            class="stage-tab font-ar"
            :class="{ 'stage-tab--active': store.stageFilter === stage.id }"
            @click="onStageTab(stage.id)"
          >
            {{ stage.label }}
          </button>
        </div>

        <!-- اختيار الصف -->
        <div v-if="availableGrades.length > 0 && !lockStudentToMyOnly" class="grade-chips">
          <button
            v-for="grade in availableGrades"
            :key="grade.id"
            type="button"
            class="grade-chip font-ar"
            :class="{ 'grade-chip--active': selectedGradeId === grade.id }"
            @click="selectedGradeId = selectedGradeId === grade.id ? null : grade.id"
          >
            {{ grade.name }}
          </button>
        </div>

        <!-- اختيار الترم -->
        <div v-if="availableTerms.length > 1 && !lockStudentToMyOnly" class="term-toggle font-ar">
          <button
            v-for="term in availableTerms"
            :key="term.id"
            type="button"
            class="term-btn"
            :class="{ 'term-btn--active': activeTerm?.id === term.id }"
            @click="selectedTerm = term.order"
          >
            {{ term.name }}
          </button>
        </div>
      </div>
    </section>

    <section class="subjects-grid-section">
      <div class="container">
        <div v-if="displayedSubjects.length === 0" class="empty-state">
          <AppIcon :name="emptyState.icon" :size="48" color="var(--text-muted)" />
          <h3 class="text-brand font-ar">{{ emptyState.title }}</h3>
          <p class="text-secondary font-ar">{{ emptyState.text }}</p>
        </div>
        <div v-else class="subjects-grid">
          <SubjectCard
            v-for="e in displayedSubjects"
            :key="e.key"
            :subject="e.subject"
            :grade-name="e.gradeName"
            :to="e.to"
            :question-count="questionCountFor(e.subject)"
            :mastery-pct="masteryFor(e.subject.id)"
          />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.subjects-page {
  padding-bottom: var(--page-bottom);
}

.page-hero {
  padding: var(--space-xl) 0 var(--space-lg);
  background: linear-gradient(180deg, var(--bg-section) 0%, var(--bg-page) 100%);
}

.hero-top-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-lg);
  flex-wrap: wrap;
}

.cta-builder-link {
  text-decoration: none;
  flex-shrink: 0;
}

.page-title {
  font-size: var(--text-h1);
  line-height: var(--leading-tight);
  margin-bottom: var(--space-xs);
}

.page-subtitle {
  font-size: var(--text-body);
  margin-bottom: var(--space-md);
  max-width: 640px;
}

.search-bar {
  position: relative;
  max-width: 500px;
  margin-bottom: var(--space-lg);
}

.search-icon {
  position: absolute;
  inset-inline-start: var(--space-md);
  top: 50%;
  transform: translateY(-50%);
}

.search-input {
  width: 100%;
  height: 48px;
  padding-inline-start: calc(var(--space-md) * 2 + 20px);
  padding-inline-end: var(--space-md);
  background-color: var(--bg-card);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-full);
  font-size: var(--text-body);
  outline: none;
  color: var(--text-primary);
}

.search-input:focus {
  border-color: var(--focus-color);
  box-shadow: var(--focus-ring);
}

.stage-tabs {
  display: flex;
  gap: var(--space-xs);
  flex-wrap: wrap;
  margin-bottom: var(--space-md);
}

.stage-tab {
  height: 40px;
  padding-inline: var(--space-lg);
  background-color: transparent;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-full);
  font-size: var(--text-body-sm);
  font-weight: var(--weight-medium);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.stage-tab:hover {
  border-color: var(--color-selected);
  color: var(--text-link);
}

.stage-tab--active {
  background-color: var(--color-selected);
  border-color: var(--color-selected);
  color: var(--color-on-selected);
}

.grade-chips {
  display: flex;
  gap: var(--space-xs);
  flex-wrap: wrap;
  margin-bottom: var(--space-md);
}

.grade-chip {
  min-height: 36px;
  flex-shrink: 0;
  white-space: nowrap;
  padding-inline: var(--space-md);
  background-color: transparent;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-full);
  font-size: var(--text-caption);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.grade-chip:hover {
  border-color: var(--color-selected-border);
  color: var(--text-link);
}

.grade-chip--active {
  background-color: var(--color-action);
  border-color: var(--color-selected-border);
  color: var(--color-on-action);
  font-weight: var(--weight-semibold);
}

.term-toggle {
  display: flex;
  gap: var(--space-xs);
}

.term-btn {
  min-height: 36px;
  flex-shrink: 0;
  white-space: nowrap;
  padding-inline: var(--space-md);
  background-color: transparent;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-full);
  font-size: var(--text-caption);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.term-btn--active {
  background-color: var(--color-selected);
  border-color: var(--color-selected);
  color: var(--color-on-selected);
  background: var(--color-selected);
}

.subjects-grid-section {
  padding-top: var(--space-xl);
}

.subjects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: var(--space-md);
}

.empty-state {
  text-align: center;
  padding: var(--space-4xl) var(--space-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
}

.empty-state h3 {
  font-size: var(--text-h3);
  margin-top: var(--space-md);
}

@media (max-width: 768px) {
  .search-bar { max-width: none; }
  .cta-builder-link,
  .cta-builder-link :deep(.app-btn) { width: 100%; }
  .hero-top-row { margin-bottom: var(--space-md); }
  .page-subtitle { margin-bottom: 0; }
  .stage-tabs,
  .grade-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    padding-block: var(--space-xxs);
  }
  .stage-tab { flex-shrink: 0; }
  .subjects-grid { grid-template-columns: minmax(0, 1fr); gap: var(--space-sm); }
}
</style>
