<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import { useCurriculumStore } from '@/stores/curriculum';
import type { Quiz, QuizAttempt } from '@/types/quiz';

interface Props {
  quiz: Quiz;
  attempt: QuizAttempt;
}

const props = defineProps<Props>();

defineEmits<{
  retry: [];
  review: [];
  practiceMistakes: [];
}>();

const curriculumStore = useCurriculumStore();

const dashOffset = computed(() => {
  const c = 2 * Math.PI * 70;
  return c - (props.attempt.percentage / 100) * c;
});

const resultColor = computed(() => (props.attempt.passed ? 'var(--color-success)' : 'var(--color-error)'));

const answerMap = computed(() => {
  const map = new Map<string, boolean>();
  for (const a of props.attempt.answers) {
    map.set(a.questionId, a.isCorrect);
  }
  return map;
});

const wrongCount = computed(() => {
  return props.quiz.questions.filter(
    (q) => q.type !== 'opinion' && answerMap.value.get(q.id) === false
  ).length;
});

interface WeaknessRow {
  key: string;
  label: string;
  correct: number;
  total: number;
  accuracy: number;
}

function resolveUnitTitle(chapterId: string): string {
  for (const stage of curriculumStore.stages) {
    for (const grade of stage.grades) {
      for (const term of grade.terms) {
        for (const subject of term.subjects) {
          const lesson = subject.lessons.find((l) => l.chapterId === chapterId);
          if (lesson?.unitTitle) return lesson.unitTitle;
        }
      }
    }
  }
  return 'وحدة دراسية';
}

const weaknessBreakdown = computed<WeaknessRow[]>(() => {
  const buckets = new Map<string, { label: string; correct: number; total: number }>();

  for (const q of props.quiz.questions) {
    if (q.type === 'opinion') continue;

    let key = 'general';
    let label = 'أسئلة عامة';

    if (q.lessonId) {
      key = `lesson:${q.lessonId}`;
      const found = curriculumStore.findLessonById(q.lessonId);
      label = found?.lesson.title ?? 'درس';
    } else if (q.chapterId) {
      key = `chapter:${q.chapterId}`;
      label = resolveUnitTitle(q.chapterId);
    } else if (q.subjectId || props.quiz.subjectId) {
      const sid = q.subjectId || props.quiz.subjectId;
      key = `subject:${sid}`;
      label = curriculumStore.findSubjectById(sid)?.name ?? 'مادة دراسية';
    }

    const bucket = buckets.get(key) ?? { label, correct: 0, total: 0 };
    bucket.total += 1;
    if (answerMap.value.get(q.id) === true) bucket.correct += 1;
    buckets.set(key, bucket);
  }

  return [...buckets.entries()]
    .map(([key, b]) => ({
      key,
      label: b.label,
      correct: b.correct,
      total: b.total,
      accuracy: b.total === 0 ? 0 : Math.round((b.correct / b.total) * 100)
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
});
</script>

<template>
  <div class="quiz-results animate-fade-in">
    <div v-if="attempt.timedOut" class="timeout-banner font-ar" role="alert">
      <AppIcon name="Clock" :size="18" color="var(--color-warning)" />
      <span>انتهى وقت الاختبار وتم تسليم إجاباتك المحفوظة</span>
    </div>

    <div class="results-head">
      <div class="results-icon">
        <AppIcon
          :name="attempt.passed ? 'Trophy' : 'AlertCircle'"
          :size="56"
          :color="resultColor"
        />
      </div>
      <h2 class="font-ar">
        {{ attempt.passed ? 'تهانينا! لقد نجحت 🎉' : 'حظاً أوفر في المرة القادمة' }}
      </h2>
      <p class="font-ar text-secondary">
        {{ attempt.passed
          ? 'أحسنت! أجزت الاختبار بنجاح.'
          : `تحتاج إلى ${quiz.passingScore}% للنجاح. جرّب مرة أخرى!` }}
      </p>
    </div>

    <div class="score-ring">
      <svg viewBox="0 0 160 160" class="ring-svg">
        <circle cx="80" cy="80" r="70" class="ring-bg" />
        <circle
          cx="80"
          cy="80"
          r="70"
          class="ring-fg"
          :stroke="resultColor"
          :style="{ strokeDashoffset: dashOffset }"
        />
      </svg>
      <div class="ring-center">
        <span class="ring-percentage font-en">{{ attempt.percentage }}%</span>
        <span class="ring-label font-ar">النتيجة</span>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat">
        <AppIcon name="CheckCircle2" :size="24" color="var(--color-success)" />
        <span class="stat-value font-en">{{ attempt.score }}</span>
        <span class="stat-label font-ar">صحيحة</span>
      </div>
      <div class="stat">
        <AppIcon name="XCircle" :size="24" color="var(--color-error)" />
        <span class="stat-value font-en">{{ attempt.total - attempt.score }}</span>
        <span class="stat-label font-ar">خاطئة</span>
      </div>
      <div class="stat">
        <AppIcon name="HelpCircle" :size="24" color="var(--color-info)" />
        <span class="stat-value font-en">{{ attempt.total }}</span>
        <span class="stat-label font-ar">إجمالي</span>
      </div>
    </div>

    <section v-if="weaknessBreakdown.length > 0" class="weakness-section">
      <h3 class="weakness-title font-ar">
        <AppIcon name="BarChart3" :size="18" color="var(--color-navy)" />
        <span>تحليل الأداء حسب الدرس / الوحدة</span>
      </h3>
      <div class="weakness-list">
        <div
          v-for="row in weaknessBreakdown"
          :key="row.key"
          class="weakness-row"
          :class="{ 'weakness-row--low': row.accuracy < 60 }"
        >
          <div class="weakness-row-top">
            <span class="weakness-label font-ar">{{ row.label }}</span>
            <div class="weakness-meta">
              <AppBadge v-if="row.accuracy < 60" variant="danger" size="sm">يحتاج مراجعة</AppBadge>
              <AppBadge v-else-if="row.accuracy < 80" variant="warning" size="sm">جيّد</AppBadge>
              <AppBadge v-else variant="success" size="sm">ممتاز</AppBadge>
              <span class="weakness-score font-en">{{ row.correct }}/{{ row.total }} ({{ row.accuracy }}%)</span>
            </div>
          </div>
          <div class="weakness-bar-track">
            <div
              class="weakness-bar-fill"
              :style="{
                width: `${row.accuracy}%`,
                backgroundColor:
                  row.accuracy < 60
                    ? 'var(--color-error)'
                    : row.accuracy < 80
                      ? 'var(--color-gold)'
                      : 'var(--color-success)'
              }"
            />
          </div>
        </div>
      </div>
    </section>

    <div class="actions">
      <AppButton v-if="wrongCount > 0" variant="danger" @click="$emit('practiceMistakes')">
        <AppIcon name="RotateCcw" :size="16" />
        <span style="margin-inline-start: 6px">تدرّب على الأسئلة الخاطئة ({{ wrongCount }})</span>
      </AppButton>
      <AppButton variant="secondary" @click="$emit('review')">
        مراجعة الإجابات
      </AppButton>
      <AppButton @click="$emit('retry')">
        إعادة الاختبار
      </AppButton>
    </div>
  </div>
</template>

<style scoped>
.quiz-results {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xl);
  padding: var(--space-2xl);
  background-color: var(--bg-card);
  border-radius: var(--radius-xl);
  text-align: center;
  box-shadow: var(--shadow-lg);
}

.timeout-banner {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--color-warning, #f59e0b) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-warning, #f59e0b) 40%, transparent);
  color: var(--text-primary);
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
}

.results-head h2 {
  font-size: var(--text-h2);
  color: var(--color-navy);
  margin: var(--space-md) 0 var(--space-xs);
}

.results-icon {
  display: flex;
  justify-content: center;
}

.score-ring {
  position: relative;
  width: 200px;
  height: 200px;
}

.ring-svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.ring-bg,
.ring-fg {
  fill: none;
  stroke-width: 14;
  stroke-linecap: round;
}

.ring-bg {
  stroke: var(--color-gray-200);
}

.ring-fg {
  stroke-dasharray: 439.823;
  transition: stroke-dashoffset 1s var(--ease-smooth);
}

.ring-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-xxs);
}

.ring-percentage {
  font-size: 3rem;
  font-weight: var(--weight-bold);
  color: var(--color-navy);
}

.ring-label {
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-lg);
  width: 100%;
  max-width: 500px;
  padding: var(--space-lg) 0;
  border-top: 1px solid var(--border-color);
  border-bottom: 1px solid var(--border-color);
}

.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
}

.stat-value {
  font-size: var(--text-h2);
  font-weight: var(--weight-bold);
  color: var(--color-navy);
}

.stat-label {
  font-size: var(--text-caption);
  color: var(--text-muted);
}

.weakness-section {
  width: 100%;
  max-width: 640px;
  text-align: start;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.weakness-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body);
  font-weight: var(--weight-bold);
  color: var(--color-navy);
}

.weakness-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.weakness-row {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background-color: var(--bg-section);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.weakness-row--low {
  border-color: color-mix(in srgb, var(--color-error) 40%, transparent);
  background-color: color-mix(in srgb, var(--color-error) 5%, transparent);
}

.weakness-row-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.weakness-label {
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.weakness-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
}

.weakness-score {
  font-size: var(--text-caption);
  color: var(--text-secondary);
}

.weakness-bar-track {
  height: 6px;
  border-radius: var(--radius-full);
  background-color: var(--color-gray-200);
  overflow: hidden;
}

.weakness-bar-fill {
  height: 100%;
  border-radius: var(--radius-full);
  transition: width 0.5s var(--ease-smooth);
}

.actions {
  display: flex;
  gap: var(--space-md);
  flex-wrap: wrap;
  justify-content: center;
}
</style>
