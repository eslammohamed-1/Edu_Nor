<script setup lang="ts">
import { computed } from 'vue';
import type { Stage } from '@/types/course';
import { GRADES_BY_STAGE } from '@/config/educationTracks';
import { useCurriculumStore } from '@/stores/curriculum';

const props = defineProps<{
  stage: Stage;
}>();

defineEmits<{
  select: [grade: string];
  back: [];
}>();

const curriculumStore = useCurriculumStore();

const gradeItems = computed(() => {
  const list = GRADES_BY_STAGE[props.stage] ?? [];
  const active = curriculumStore.activeGradesConfig?.activeGrades ?? [];
  return list.map((name) => ({
    name,
    enabled:
      active.length === 0 ||
      active.some((e) => e.stage === props.stage && e.grade === name)
  }));
});
</script>

<template>
  <div class="reg-step reg-step--grade">
    <button type="button" class="back-btn font-ar" @click="$emit('back')">
      <span aria-hidden="true">‹</span> رجوع
    </button>
    <p class="prompt font-ar">الآن اختر صفك:</p>
    <ul class="choice-list" role="list">
      <li v-for="g in gradeItems" :key="g.name">
        <button
          type="button"
          class="choice-btn font-ar"
          :class="{ 'choice-btn--disabled': !g.enabled }"
          :disabled="!g.enabled"
          @click="g.enabled && $emit('select', g.name)"
        >
          <span>{{ g.name }}</span>
          <span v-if="!g.enabled" class="soon-badge">قريباً</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.reg-step {
  width: 100%;
  max-width: 420px;
}
.back-btn {
  display: flex;
  align-items: center;
  gap: var(--space-xxs);
  background: none;
  border: none;
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
  cursor: pointer;
  margin-bottom: var(--space-lg);
  padding: 0;
}
.back-btn:hover {
  color: var(--text-link);
}
.prompt {
  color: var(--text-brand);
  font-size: var(--text-body-lg);
  font-weight: var(--weight-semibold);
  margin-bottom: var(--space-lg);
  text-align: center;
}
.choice-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}
.choice-btn {
  width: 100%;
  min-height: 56px;
  padding: var(--space-md) var(--space-lg);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: var(--text-body);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  text-align: center;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.choice-btn:hover:not(:disabled) {
  border-color: var(--color-selected-border);
  box-shadow: var(--shadow-md);
}
.choice-btn--disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.soon-badge {
  font-size: var(--text-caption);
  font-weight: var(--weight-medium);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-full);
  background: var(--bg-section);
  color: var(--text-muted);
}

.back-btn { min-height: 32px; }
</style>
