<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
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

const subject = computed(() =>
  subjectId.value ? store.findSubjectById(subjectId.value) : undefined
);

const historySummary = ref<QuestionHistorySummary | null>(null);

const subjectQuestionCount = computed(() => {
  if (!subject.value) return 0;
  return (
    subject.value.questionCount ??
    store.questionCounts.bySubject[subject.value.id] ??
    subject.value.lessons.reduce((sum, l) => sum + (l.questionCount ?? store.questionCounts.byLesson[l.id] ?? 0), 0)
  );
});

const subjectMasteryPct = computed(() => {
  if (!subject.value || !historySummary.value) return null;
  return historySummary.value.bySubject[subject.value.id]?.masteryPct ?? null;
});

// Group lessons by unitTitle
const lessonGroups = computed(() => {
  if (!subject.value) return [];
  const groups: Array<{
    title: string;
    chapterId?: string;
    questionCount: number;
    masteryPct: number | null;
    lessons: typeof subject.value.lessons;
  }> = [];
  let currentGroup: typeof groups[0] | null = null;

  for (const lesson of subject.value.lessons) {
    const unitTitle = lesson.unitTitle || 'دروس عامة';
    if (!currentGroup || currentGroup.title !== unitTitle) {
      currentGroup = {
        title: unitTitle,
        chapterId: lesson.chapterId,
        questionCount: 0,
        masteryPct: null,
        lessons: []
      };
      groups.push(currentGroup);
    }
    currentGroup.lessons.push(lesson);
  }

  for (const g of groups) {
    const sumLessons = g.lessons.reduce((acc, l) => acc + lessonQuestionCount(l), 0);
    g.questionCount = (g.chapterId && store.questionCounts.byChapter[g.chapterId]) || sumLessons;
    if (g.chapterId && historySummary.value?.byChapter[g.chapterId]) {
      g.masteryPct = historySummary.value.byChapter[g.chapterId]!.masteryPct;
    }
  }
  return groups;
});

const expandedGroups = ref<Set<string>>(new Set());

// Expand first group by default
if (lessonGroups.value.length > 0) {
  expandedGroups.value.add(lessonGroups.value[0]!.title);
}

function toggleGroup(title: string) {
  if (expandedGroups.value.has(title)) {
    expandedGroups.value.delete(title);
  } else {
    expandedGroups.value.add(title);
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

const progress = computed(() =>
  subject.value ? store.subjectProgress(subject.value.id) : 0
);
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
        <div class="subject-icon" :style="{ backgroundColor: subject.color + '15' }">
          <AppIcon :name="subject.icon" :size="48" :color="subject.color" />
        </div>
        <div class="subject-header-body">
          <h1 class="subject-title text-navy font-ar">{{ subject.name }}</h1>
          <div class="subject-meta">
            <span class="meta-item font-ar">
              <AppIcon name="HelpCircle" :size="16" color="var(--color-gold)" />
              {{ subjectQuestionCount }} سؤال في البنك
            </span>
            <span class="meta-item font-ar">
              <AppIcon name="BookOpen" :size="16" />
              {{ lessonGroups.length }} وحدة • {{ subject.lessons.length }} درس
            </span>
            <span v-if="subjectMasteryPct != null" class="meta-item font-ar">
              <AppIcon name="TrendingUp" :size="16" color="var(--color-teal)" />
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
              <span style="margin-inline-start: 6px">ابدأ التدريب على المادة</span>
            </AppButton>
            <AppButton variant="secondary" size="lg" @click="startSubjectSession('exam')">
              <AppIcon name="SlidersHorizontal" :size="18" />
              <span style="margin-inline-start: 6px">كوّن اختبار مخصص</span>
            </AppButton>
          </div>
        </div>
      </header>

      <section class="lessons-section">
        <h2 class="section-title text-navy font-ar">وحدات ودروس المادة</h2>
        <p class="text-secondary font-ar mb-lg">
          اختر أي وحدة أو درس للتدريب المباشر على أسئلته.
        </p>

        <div class="lessons-groups">
          <div
            v-for="(group, idx) in lessonGroups"
            :key="group.title"
            class="group-card"
          >
            <div class="group-header" @click="toggleGroup(group.title)">
              <div class="group-head-info">
                <span class="group-number font-en">{{ idx + 1 }}</span>
                <div>
                  <h3 class="group-title font-ar">{{ group.title }}</h3>
                  <p class="group-sub font-ar text-secondary">
                    {{ group.lessons.length }} درس • {{ group.questionCount }} سؤال
                    <span v-if="group.masteryPct != null"> • إتقان {{ group.masteryPct }}%</span>
                  </p>
                </div>
              </div>
              <div class="group-toggle">
                <AppButton
                  variant="ghost"
                  size="sm"
                  @click.stop="startUnitPractice(group.chapterId)"
                >
                  تدرّب على الوحدة
                </AppButton>
                <AppIcon
                  :name="expandedGroups.has(group.title) ? 'ChevronUp' : 'ChevronDown'"
                  :size="20"
                />
              </div>
            </div>

            <div v-if="expandedGroups.has(group.title)" class="group-lessons animate-fade-in">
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

    <div v-else class="container not-found">
      <AppIcon name="SearchX" :size="64" color="var(--text-muted)" />
      <h2 class="text-navy font-ar">لم يتم العثور على المادة</h2>
      <RouterLink to="/subjects">
        <AppButton>العودة إلى بنك الأسئلة</AppButton>
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.subject-detail-page {
  padding: var(--space-2xl) 0 var(--space-4xl);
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
.breadcrumb a:hover { color: var(--color-navy); }
.breadcrumb .current { color: var(--color-navy); font-weight: var(--weight-semibold); }

.subject-header {
  background: linear-gradient(135deg, var(--bg-section) 0%, var(--bg-page) 100%);
  padding: var(--space-2xl);
  border-radius: var(--radius-xl);
  margin-bottom: var(--space-2xl);
  border: 1px solid var(--border-color);
  display: flex;
  gap: var(--space-xl);
  align-items: flex-start;
}

.subject-icon {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-xl);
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
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.group-header {
  width: 100%;
  padding: var(--space-lg);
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
  background-color: var(--color-gold);
  color: var(--color-navy);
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
  color: var(--color-navy);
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
</style>
