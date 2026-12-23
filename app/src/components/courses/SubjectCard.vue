<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import type { SubjectInfo } from '@/types/course';

interface Props {
  subject: SubjectInfo;
  questionCount?: number;
  masteryPct?: number | null;
}

const props = defineProps<Props>();

const resolvedQuestionCount = computed(
  () => props.questionCount ?? props.subject.questionCount ?? 0
);
</script>

<template>
  <RouterLink :to="`/subjects/${subject.id}`" class="subject-card transition-all">
    <div class="card-top">
      <div class="icon-wrap" :style="{ backgroundColor: subject.color + '15' }">
        <AppIcon :name="subject.icon" :size="36" :color="subject.color" />
      </div>
      <span v-if="masteryPct != null" class="mastery-pill font-ar">
        إتقان {{ masteryPct }}%
      </span>
    </div>
    <h3 class="subject-name font-ar text-navy">{{ subject.name }}</h3>
    <div v-if="masteryPct != null" class="mastery-bar" aria-hidden="true">
      <div class="mastery-bar__fill" :style="{ width: `${Math.min(100, Math.max(0, masteryPct))}%` }" />
    </div>
    <div class="subject-stats">
      <span class="stat stat--q">
        <AppIcon name="HelpCircle" :size="14" />
        {{ resolvedQuestionCount }} سؤال
      </span>
      <span class="stat">
        <AppIcon name="BookOpen" :size="14" />
        {{ subject.lessons.length }} درس
      </span>
    </div>
  </RouterLink>
</template>

<style scoped>
.subject-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  background-color: var(--bg-card);
  border-radius: var(--radius-xl);
  padding: var(--space-xl);
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--border-color);
  cursor: pointer;
  text-decoration: none;
  color: inherit;
}

.subject-card:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-lg);
  border-color: var(--color-gold);
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
}

.icon-wrap {
  width: 72px;
  height: 72px;
  border-radius: var(--radius-xl);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--space-xs);
}

.mastery-pill {
  font-size: var(--text-caption);
  font-weight: var(--weight-semibold);
  padding: 4px 10px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-teal) 15%, transparent);
  color: var(--color-teal);
}

.mastery-bar {
  height: 6px;
  width: 100%;
  background: var(--bg-section);
  border-radius: var(--radius-full);
  overflow: hidden;
}

.mastery-bar__fill {
  height: 100%;
  background: var(--color-teal);
  transition: width 0.35s var(--ease-smooth);
}

.subject-name {
  font-size: var(--text-h3);
  font-weight: var(--weight-bold);
}

.subject-stats {
  display: flex;
  justify-content: space-between;
  gap: var(--space-md);
  padding-top: var(--space-sm);
  border-top: 1px solid var(--border-color);
  font-size: var(--text-caption);
  color: var(--text-muted);
}

.stat {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xxs);
}

.stat--q {
  color: var(--color-navy);
  font-weight: var(--weight-semibold);
}
</style>
