<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import type { LessonInfo } from '@/types/course';
import { useAuth } from '@/composables/useAuth';
import { useCurriculumStore } from '@/stores/curriculum';
import DashboardStats from '@/components/dashboard/DashboardStats.vue';
import RecentLessons from '@/components/dashboard/RecentLessons.vue';
import ProgressChart from '@/components/dashboard/ProgressChart.vue';
import ProfileCard from '@/components/dashboard/ProfileCard.vue';
import NextLessonWidget from '@/components/student/NextLessonWidget.vue';
import StreakWidget from '@/components/student/StreakWidget.vue';
import BadgesGrid from '@/components/student/BadgesGrid.vue';
import DashboardSkeleton from '@/components/dashboard/DashboardSkeleton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { readStoredAuth } from '@/lib/authStorage';
import { getApiBase } from '@/services/http/client';
import { fetchMyLessonProgress } from '@/services/lessonProgressService';
import {
  fetchMyQuestionHistorySummary,
  type QuestionHistorySummary
} from '@/services/quizAttemptsService';

const { user } = useAuth();
const curriculum = useCurriculumStore();

// المواد حسب الطالب
const mySubjects = computed(() => {
  if (!user.value || user.value.role !== 'student') return [];
  return curriculum.subjectsForUser(user.value);
});

/** ساعات التعلم الحقيقية من الخادم (مجموع watchedSeconds) */
const realLearningMinutes = ref<number | null>(null);
const historySummary = ref<QuestionHistorySummary | null>(null);

onMounted(async () => {
  if (!getApiBase() || !readStoredAuth()?.token) return;
  const [progressRes, historyRes] = await Promise.allSettled([
    fetchMyLessonProgress(),
    fetchMyQuestionHistorySummary()
  ]);
  if (progressRes.status === 'fulfilled') {
    const totalSeconds = progressRes.value.reduce((sum, i) => sum + (i.watchedSeconds ?? 0), 0);
    realLearningMinutes.value = Math.round(totalSeconds / 60);
  }
  if (historyRes.status === 'fulfilled') {
    historySummary.value = historyRes.value;
  }
});

const stats = computed(() => [
  {
    label: 'نسبة الإتقان',
    value: `${historySummary.value?.masteryPct ?? 0}%`,
    icon: 'Target',
    color: 'var(--text-link)',
    delta: historySummary.value ? `${historySummary.value.correct} إجابة صحيحة` : undefined
  },
  {
    label: 'أسئلة محلولة',
    value: historySummary.value?.answered ?? 0,
    icon: 'ListChecks',
    color: 'var(--text-success)'
  },
  {
    label: 'أخطاء للمراجعة',
    value: historySummary.value?.wrong ?? 0,
    icon: 'AlertCircle',
    color: 'var(--text-error)'
  },
  {
    label: 'المواد المتاحة',
    value: mySubjects.value.length,
    icon: 'BookOpen',
    color: 'var(--text-link)'
  }
]);

interface WeaknessAlertItem {
  key: string;
  label: string;
  masteryPct: number;
  answered: number;
  wrong: number;
  to: string;
}

const weaknessAlerts = computed<WeaknessAlertItem[]>(() => {
  const summary = historySummary.value;
  if (!summary) return [];

  const lessonItems: WeaknessAlertItem[] = Object.entries(summary.byLesson ?? {})
    .filter(([, b]) => b.answered > 0 && b.masteryPct < 70)
    .map(([lessonId, b]) => {
      const found = curriculum.findLessonById(lessonId);
      return {
        key: `lesson:${lessonId}`,
        label: found?.lesson.title ?? 'درس يحتاج مراجعة',
        masteryPct: b.masteryPct,
        answered: b.answered,
        wrong: b.wrong,
        to: `/practice?lessonId=${encodeURIComponent(lessonId)}&onlyWrong=true&mode=practice`
      };
    })
    .sort((a, b) => a.masteryPct - b.masteryPct);

  if (lessonItems.length > 0) return lessonItems.slice(0, 3);

  return Object.entries(summary.bySubject ?? {})
    .filter(([, b]) => b.answered > 0 && b.masteryPct < 70)
    .map(([subjectId, b]) => ({
      key: `subject:${subjectId}`,
      label: curriculum.findSubjectById(subjectId)?.name ?? 'مادة تحتاج مراجعة',
      masteryPct: b.masteryPct,
      answered: b.answered,
      wrong: b.wrong,
      to: `/practice?subjectId=${encodeURIComponent(subjectId)}&onlyWrong=true&mode=practice`
    }))
    .sort((a, b) => a.masteryPct - b.masteryPct)
    .slice(0, 3);
});

const recentLessons = computed(() => {
  const items: Array<{ lesson: LessonInfo; courseTitle: string; courseId: string }> = [];
  for (const subj of mySubjects.value) {
    for (const lesson of subj.lessons) {
      if (curriculum.isLessonComplete(lesson.id)) {
        items.push({ lesson, courseTitle: subj.name, courseId: subj.id });
      }
    }
  }
  return items.slice(0, 5);
});

const subjectProgress = computed(() => {
  return mySubjects.value
    .map((subj) => {
      const completed = subj.lessons.filter((l) => curriculum.isLessonComplete(l.id)).length;
      const progress = subj.lessons.length === 0 ? 0 : Math.round((completed / subj.lessons.length) * 100);
      return {
        name: subj.name,
        icon: subj.icon,
        color: subj.color,
        progress,
        completed,
        total: subj.lessons.length
      };
    })
    .filter((s) => s.progress > 0)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 6);
});
</script>

<template>
  <DashboardSkeleton v-if="curriculum.isLoading" />

  <div v-else class="dashboard-page container">
    <div v-if="user" class="dashboard-grid">
      <div class="dashboard-main">
        <DashboardStats :user-name="user.name" :stats="stats" />

        <section v-if="user.role === 'student' && weaknessAlerts.length > 0" class="weakness-card">
          <div class="weakness-card-head">
            <h2 class="font-ar text-brand">
              <AppIcon name="AlertTriangle" :size="20" color="var(--color-error)" />
              <span>نقاط تحتاج مراجعة</span>
            </h2>
            <RouterLink to="/my-mistakes" class="ql font-ar">كل أخطائي</RouterLink>
          </div>
          <div class="weakness-items">
            <div v-for="item in weaknessAlerts" :key="item.key" class="weakness-item">
              <div class="weakness-item-info">
                <span class="font-ar weakness-name">{{ item.label }}</span>
                <div class="weakness-item-meta">
                  <AppBadge variant="danger" size="sm">{{ item.masteryPct }}%</AppBadge>
                  <span class="font-ar text-secondary">{{ item.wrong }} خطأ من {{ item.answered }}</span>
                </div>
              </div>
              <RouterLink :to="item.to" class="practice-now-link font-ar">
                تدرّب الآن
              </RouterLink>
            </div>
          </div>
        </section>

        <NextLessonWidget v-if="user.role === 'student'" />

        <div v-if="user.role === 'student'" class="gamify-row">
          <StreakWidget />
          <BadgesGrid />
        </div>

        <div v-if="user.role === 'student'" class="quick-links font-ar">
          <RouterLink to="/practice" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="SlidersHorizontal" :size="20" /></span>
            <span>كوّن اختبار</span>
          </RouterLink>
          <RouterLink to="/my-attempts" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="History" :size="20" /></span>
            <span>محاولاتي</span>
          </RouterLink>
          <RouterLink to="/my-mistakes" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="AlertTriangle" :size="20" /></span>
            <span>بنك أخطائي</span>
          </RouterLink>
          <RouterLink to="/certificates" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="Award" :size="20" /></span>
            <span>شهاداتي</span>
          </RouterLink>
          <RouterLink to="/pricing" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="Crown" :size="20" /></span>
            <span>الاشتراكات وتفعيل كود</span>
          </RouterLink>
          <RouterLink to="/my-notes" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="FileText" :size="20" /></span>
            <span>ملاحظاتي</span>
          </RouterLink>
          <RouterLink to="/leaderboard" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="Trophy" :size="20" /></span>
            <span>المتصدرون</span>
          </RouterLink>
          <RouterLink to="/study-plan" class="quick-tile">
            <span class="quick-tile__icon"><AppIcon name="Target" :size="20" /></span>
            <span>خطتي الدراسية</span>
          </RouterLink>
        </div>

        <div class="widgets-row">
          <RecentLessons :lessons="recentLessons" />
          <ProgressChart :subjects="subjectProgress" />
        </div>
      </div>

      <aside class="dashboard-aside">
        <ProfileCard :user="user" />
      </aside>
    </div>

    <div v-else class="not-auth">
      <p class="font-ar">الرجاء تسجيل الدخول أولاً.</p>
    </div>
  </div>
</template>

<style scoped>
.dashboard-page {
  padding-block: var(--page-top) var(--page-bottom);
}

.dashboard-grid {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: var(--space-xl);
}

.dashboard-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
  min-width: 0;
}

.weakness-card {
  background: var(--bg-card);
  border: 1px solid color-mix(in srgb, var(--color-error) 30%, var(--border-color));
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.weakness-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.weakness-card-head h2 {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-h4);
}

.weakness-items {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.weakness-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-sm);
  background: var(--bg-section);
}

.weakness-item-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.weakness-name {
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.weakness-item-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-caption);
}

.practice-now-link {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding-inline: var(--space-md);
  border-radius: var(--radius-full);
  background: var(--color-action);
  color: var(--color-on-action);
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
}

.practice-now-link:hover {
  background: var(--color-action-hover);
}

.widgets-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-md);
}

.gamify-row {
  display: grid;
  grid-template-columns: minmax(220px, 320px) 1fr;
  gap: var(--space-md);
  align-items: stretch;
}

.quick-links {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-sm);
}

.ql {
  color: var(--text-link);
  font-weight: var(--weight-semibold);
  text-decoration: none;
}

.ql:hover {
  text-decoration: underline;
}

.dashboard-aside {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.not-auth {
  text-align: center;
  padding: var(--space-4xl);
}

@media (max-width: 992px) {
  .dashboard-grid {
    grid-template-columns: 1fr;
  }
  .widgets-row {
    grid-template-columns: 1fr;
  }
  .gamify-row {
    grid-template-columns: 1fr;
  }
}

.quick-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-md) var(--space-xs);
  text-align: center;
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  color: var(--text-primary);
}

.quick-tile:hover {
  border-color: var(--color-selected-border);
  color: var(--text-link);
}

.quick-tile__icon {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--tint-brand);
  color: var(--text-link);
}

.ql,
.weakness-card-head .ql {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
}

@media (max-width: 768px) {
  .quick-links { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
