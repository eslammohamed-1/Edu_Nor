<script setup lang="ts">
import { computed } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import AppIcon from '@/components/common/AppIcon.vue';
import type { SubjectInfo } from '@/types/course';

interface Props {
  subject: SubjectInfo;
  questionCount?: number;
  masteryPct?: number | null;
  /** يظهر عند عرض مواد أكثر من صف معاً */
  gradeName?: string;
  to?: RouteLocationRaw;
}

const props = defineProps<Props>();

const resolvedQuestionCount = computed(
  () => props.questionCount ?? props.subject.questionCount ?? 0
);
</script>

<template>
  <RouterLink :to="to ?? `/subjects/${subject.id}`" class="subject-card transition-all">
    <div class="card-top">
      <div class="icon-wrap subject-tile" :style="{ '--subject-color': subject.color }">
        <AppIcon :name="subject.icon" :size="36" />
      </div>
      <span v-if="masteryPct != null" class="mastery-pill font-ar">
        إتقان {{ masteryPct }}%
      </span>
    </div>
    <div class="subject-heading">
      <h3 class="subject-name font-ar text-brand">{{ subject.name }}</h3>
      <p v-if="gradeName" class="subject-grade font-ar">{{ gradeName }}</p>
    </div>
    <div v-if="masteryPct != null" class="mastery-bar" aria-hidden="true">
      <div class="mastery-bar__fill" :style="{ width: `${Math.min(100, Math.max(0, masteryPct))}%` }" />
    </div>
    <div class="subject-stats">
      <span class="stat stat--q">
        <AppIcon name="HelpCircle" :size="14" />
        {{ resolvedQuestionCount }} سؤال
      </span>
      <span v-if="subject.lessons.length" class="stat">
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
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
  border: 1px solid var(--border-color);
  cursor: pointer;
  text-decoration: none;
  color: inherit;
}

.subject-card:hover {
  box-shadow: var(--shadow-sm);
  border-color: var(--color-selected-border);
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
}

.subject-grade {
  margin-top: var(--space-xxs);
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
}

.icon-wrap {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
}

.mastery-pill {
  font-size: var(--text-caption);
  font-weight: var(--weight-semibold);
  padding: var(--space-xxs) var(--space-sm);
  border-radius: var(--radius-full);
  background: var(--tint-success);
  color: var(--text-success);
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
  background: var(--color-success);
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
  color: var(--text-brand);
  font-weight: var(--weight-semibold);
}

@media (max-width: 602px) {
  .subject-card {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) auto;
    column-gap: var(--space-sm);
    row-gap: var(--space-xxs);
    align-items: center;
    padding: var(--space-sm) var(--space-md);
  }
  .card-top { display: contents; }
  .icon-wrap { grid-column: 1; grid-row: 1 / span 2; width: 48px; height: 48px; }
  .icon-wrap :deep(.app-icon) { width: 24px; height: 24px; }
  .subject-heading { grid-column: 2; grid-row: 1; }
  .subject-name { font-size: var(--text-body); }
  .mastery-pill { grid-column: 3; grid-row: 1; }
  .subject-stats { grid-column: 2 / -1; grid-row: 2; justify-content: flex-start; border: 0; padding: 0; }
  .mastery-bar { grid-column: 1 / -1; grid-row: 3; }
}
</style>
