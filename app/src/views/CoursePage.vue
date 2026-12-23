<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
import { useAuth } from '@/composables/useAuth';
import { getApiBase } from '@/services/http/client';
import { readStoredAuth } from '@/lib/authStorage';
import { fetchMyLessonProgress } from '@/services/lessonProgressService';
import type { LessonProgressItem } from '@/services/lessonProgressService';
import {
  fetchMyQuestionHistorySummary,
  type QuestionHistorySummary
} from '@/services/quizAttemptsService';
import type { LessonInfo } from '@/types/course';
import LessonCard from '@/components/courses/LessonCard.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppButton from '@/components/common/AppButton.vue';

const route = useRoute();
const router = useRouter();
const store = useCurriculumStore();

const subjectId = computed(() => route.params.subjectSlug as string | undefined);

const { user } = useAuth();
const queryText = (v: unknown) => (typeof v === 'string' ? v : undefined);

const subject = computed(() =>
  subjectId.value
    ? store.findVisibleSubject(subjectId.value, {
        termId: queryText(route.query.term),
        gradeId: queryText(route.query.grade),
        user: user.value
      })
    : undefined
);

const historySummary = ref<QuestionHistorySummary | null>(null);

const subjectQuestionCount = computed(() => subject.value?.questionCount ?? 0);

const subjectMasteryPct = computed(() => {
  if (!subject.value || !historySummary.value) return null;
  return historySummary.value.bySubject[subject.value.id]?.masteryPct ?? null;
});

interface LessonGroup {
  key: string;
  title: string;
  chapterId?: string;
  questionCount: number;
  masteryPct: number | null;
  lessons: LessonInfo[];
}

/** الوحدات التي فيها أسئلة، ومع كل وحدة دروسها. قد تكون الأسئلة على الوحدة مباشرة بلا درس. */
const lessonGroups = computed<LessonGroup[]>(() => {
  if (!subject.value) return [];
  const groups = new Map<string, LessonGroup>();
  const groupFor = (key: string, title: string, chapterId?: string, questionCount = 0) => {
    let g = groups.get(key);
    if (!g) {
      const masteryPct = historySummary.value?.byChapter[chapterId ?? '']?.masteryPct ?? null;
      g = { key, title, chapterId, questionCount, masteryPct, lessons: [] };
      groups.set(key, g);
    }
    return g;
  };
  for (const u of subject.value.units ?? []) groupFor(u.id, u.title, u.id, u.questionCount);
  for (const lesson of subject.value.lessons) {
    const title = lesson.unitTitle || 'دروس عامة';
    groupFor(lesson.chapterId ?? title, title, lesson.chapterId).lessons.push(lesson);
  }
  for (const g of groups.values()) {
    g.questionCount ||= g.lessons.reduce((acc, l) => acc + lessonQuestionCount(l), 0);
  }
  return [...groups.values()];
});

const expandedGroups = ref<Set<string>>(new Set());

// أول وحدة مفتوحة عند دخول المادة
watch(
  () => lessonGroups.value[0]?.key,
  (first) => {
    expandedGroups.value = new Set(first ? [first] : []);
  },
  { immediate: true }
);

function toggleGroup(key: string) {
  if (expandedGroups.value.has(key)) {
    expandedGroups.value.delete(key);
  } else {
    expandedGroups.value.add(key);
  }
}

function openLesson(lessonId: string) {
  router.push(`/lessons/${lessonId}`);
}

function startSubjectSession(mode: 'practice' | 'exam') {
  if (!subject.value) return;
  router.push({ path: '/practice', query: { subjectId: subject.value.id, mode } });
}

function startUnitPractice(chapterId?: string) {
  if (!subject.value) return;
  router.push({
    path: '/practice',
    query: {
      subjectId: subject.value.id,
      ...(chapterId ? { chapterId } : {}),
      mode: 'practice'
    }
  });
}

function lessonQuestionCount(lesson: LessonInfo): number {
  return lesson.questionCount ?? store.questionCounts.byLesson[lesson.id] ?? 0;
}

function lessonMasteryPct(lesson: LessonInfo): number | null {
  return historySummary.value?.byLesson[lesson.id]?.masteryPct ?? null;
}

const apiProgressByLesson = ref<Map<string, LessonProgressItem>>(new Map());

onMounted(async () => {
  if (!getApiBase() || !readStoredAuth()?.token) return;
  const [progressRes, historyRes] = await Promise.allSettled([
    fetchMyLessonProgress(),
    fetchMyQuestionHistorySummary()
  ]);

  if (progressRes.status === 'fulfilled') {
    const m = new Map<string, LessonProgressItem>();
    const completedIds: string[] = [];
    for (const it of progressRes.value) {
      m.set(it.lessonId, it);
      if (it.status === 'completed') completedIds.push(it.lessonId);
    }
    apiProgressByLesson.value = m;
    store.mergeCompletedFromServer(completedIds);
  }

  if (historyRes.status === 'fulfilled') {
    historySummary.value = historyRes.value;
  }
});

function lessonDone(id: string): boolean {
  const row = apiProgressByLesson.value.get(id);
  return store.isLessonComplete(id) || row?.status === 'completed';
}

function lessonProgressPercent(lesson: LessonInfo): number | undefined {
  if (lessonDone(lesson.id)) return 100;
  const row = apiProgressByLesson.value.get(lesson.id);
  if (!row || lesson.duration <= 0) return undefined;
  const totalSec = lesson.duration * 60;
  if (totalSec <= 0) return undefined;
  return Math.min(99, Math.round((row.watchedSeconds / totalSec) * 100));
}

const progress = computed(() => {
  const lessons = subject.value?.lessons ?? [];
  if (lessons.length === 0) return 0;
  return Math.round((lessons.filter((l) => lessonDone(l.id)).length / lessons.length) * 100);
});
</script>

<template>
  <div class="subject-detail-page">
    <div v-if="subject" class="container">
      <nav class="breadcrumb font-ar">
        <RouterLink to="/subjects">بنك الأسئلة</RouterLink>
        <AppIcon name="ChevronLeft" :size="14" />
        <span class="current">{{ subject.name }}</span>
      </nav>

      <header class="subject-header">
        <div class="subject-icon subject-tile" :style="{ '--subject-color': subject.color }">
          <AppIcon :name="subject.icon" :size="48" />
        </div>
        <div class="subject-header-body">
          <h1 class="subject-title text-brand font-ar">{{ subject.name }}</h1>
          <div class="subject-meta">
            <span class="meta-item font-ar">
              <AppIcon name="HelpCircle" :size="16" color="var(--text-link)" />
              {{ subjectQuestionCount }} سؤال في البنك
            </span>
            <span class="meta-item font-ar">
              <AppIcon name="BookOpen" :size="16" />
              {{ lessonGroups.length }} وحدة<template v-if="subject.lessons.length"> • {{ subject.lessons.length }} درس</template>
            </span>
            <span v-if="subjectMasteryPct != null" class="meta-item font-ar">
              <AppIcon name="TrendingUp" :size="16" color="var(--text-link)" />
              إتقانك: {{ subjectMasteryPct }}%
            </span>
            <span v-else-if="progress > 0" class="meta-item font-ar">
              <AppIcon name="TrendingUp" :size="16" color="var(--color-success)" />
              {{ progress }}% مكتمل
            </span>
          </div>
          <div class="subject-actions">
            <AppButton size="lg" @click="startSubjectSession('practice')">
              <AppIcon name="PlayCircle" :size="18" />
              <span>ابدأ التدريب على المادة</span>
            </AppButton>
            <AppButton variant="secondary" size="lg" @click="startSubjectSession('exam')">
              <AppIcon name="SlidersHorizontal" :size="18" />
              <span>كوّن اختبار مخصص</span>
            </AppButton>
          </div>
        </div>
      </header>

      <section v-if="lessonGroups.length" class="lessons-section">
        <h2 class="section-title text-brand font-ar">وحدات ودروس المادة</h2>
        <p class="text-secondary font-ar mb-lg">
          اختر أي وحدة أو درس للتدريب المباشر على أسئلته.
        </p>

        <div class="lessons-groups">
          <div
            v-for="(group, idx) in lessonGroups"
            :key="group.key"
            class="group-card"
          >
            <div class="group-header" @click="toggleGroup(group.key)">
              <div class="group-head-info">
                <span class="group-number font-en">{{ idx + 1 }}</span>
                <div>
                  <h3 class="group-title font-ar">{{ group.title }}</h3>
                  <p class="group-sub font-ar text-secondary">
                    <template v-if="group.lessons.length">{{ group.lessons.length }} درس • </template>{{ group.questionCount }} سؤال
                    <span v-if="group.masteryPct != null"> • إتقان {{ group.masteryPct }}%</span>
                  </p>
                </div>
              </div>
              <div class="group-toggle">
                <AppButton
                  variant="secondary"
                  size="sm"
                  @click.stop="startUnitPractice(group.chapterId)"
                >
                  تدرّب على الوحدة
                </AppButton>
                <AppIcon
                  v-if="group.lessons.length"
                  :name="expandedGroups.has(group.key) ? 'ChevronUp' : 'ChevronDown'"
                  :size="20"
                />
              </div>
            </div>

            <div v-if="group.lessons.length && expandedGroups.has(group.key)" class="group-lessons animate-fade-in">
              <LessonCard
                v-for="(lesson, lidx) in group.lessons"
                :key="lesson.id"
                :lesson="lesson"
                :index="lidx + 1"
                :completed="lessonDone(lesson.id)"
                :progress-percent="lessonProgressPercent(lesson)"
                :question-count="lessonQuestionCount(lesson)"
                :mastery-pct="lessonMasteryPct(lesson)"
                @click="openLesson(lesson.id)"
              />
            </div>
          </div>
        </div>
      </section>
    </div>

    <div v-else-if="!store.isLoading" class="container not-found">
      <AppIcon name="SearchX" :size="64" color="var(--text-muted)" />
      <h2 class="text-brand font-ar">لا توجد أسئلة في هذه المادة بعد</h2>
      <RouterLink to="/subjects">
        <AppButton>العودة إلى بنك الأسئلة</AppButton>
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.subject-detail-page {
  padding: var(--page-top) 0 var(--page-bottom);
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
  margin-bottom: var(--space-xl);
}

.breadcrumb a { color: var(--text-secondary); }
.breadcrumb a:hover { color: var(--text-link); }
.breadcrumb .current { color: var(--text-link); font-weight: var(--weight-semibold); }

.subject-header {
  background: linear-gradient(135deg, var(--bg-section) 0%, var(--bg-page) 100%);
  padding: var(--space-2xl);
  border-radius: var(--radius-lg);
  margin-bottom: var(--space-2xl);
  border: 1px solid var(--border-color);
  display: flex;
  gap: var(--space-xl);
  align-items: flex-start;
}

.subject-icon {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.subject-title {
  font-size: var(--text-h1);
  margin-bottom: var(--space-sm);
}

.subject-meta {
  display: flex;
  gap: var(--space-lg);
  flex-wrap: wrap;
  margin-bottom: var(--space-lg);
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
}

.subject-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-md);
}

.section-title {
  font-size: var(--text-h2);
  margin-bottom: var(--space-xs);
}

.lessons-groups {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.group-card {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.group-header {
  width: 100%;
  min-height: 56px;
  padding: var(--space-md) var(--space-lg);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-md);
  text-align: inherit;
  cursor: pointer;
  transition: background-color var(--duration-fast);
}

.group-header:hover {
  background-color: var(--bg-section);
}

.group-head-info {
  display: flex;
  gap: var(--space-md);
  align-items: center;
}

.group-number {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-full);
  background-color: var(--color-action);
  color: var(--color-on-action);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: var(--weight-bold);
  font-size: var(--text-body);
  flex-shrink: 0;
}

.group-title {
  font-size: var(--text-h4);
  font-weight: var(--weight-semibold);
  color: var(--text-brand);
}

.group-sub {
  font-size: var(--text-caption);
  margin-top: 2px;
}

.group-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
}

.group-lessons {
  padding: var(--space-md) var(--space-lg) var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  border-top: 1px solid var(--border-color);
}

.not-found {
  text-align: center;
  padding: var(--space-4xl) var(--space-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-md);
}

.mb-lg { margin-bottom: var(--space-lg); }

@media (max-width: 768px) {
  .subject-header {
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
}

.breadcrumb a { display: inline-flex; align-items: center; min-height: 32px; }

@media (max-width: 602px) {
  .subject-header { padding: var(--space-lg) var(--space-md); }
  .subject-actions { flex-direction: column; align-self: stretch; width: 100%; }
  .subject-actions :deep(.app-btn),
  .subject-actions :deep(a) { width: 100%; }
  .group-header { flex-wrap: wrap; padding-inline: var(--space-md); }
  .group-head-info { flex: 1 1 100%; text-align: start; }
  .group-toggle { width: 100%; justify-content: space-between; }
  .group-lessons { padding-inline: var(--space-sm); }
}
</style>
