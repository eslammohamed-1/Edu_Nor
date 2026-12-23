<script setup lang="ts">
import { computed } from 'vue';

interface Props {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  block?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'primary',
  size: 'md',
  type: 'button'
});

const classes = computed(() => [
  'app-btn',
  `app-btn--${props.variant}`,
  `app-btn--${props.size}`,
  { 'app-btn--block': props.block },
  { 'app-btn--loading': props.loading }
]);
</script>

<template>
  <button
    :class="classes"
    :type="type"
    :disabled="disabled || loading"
    class="transition-all"
  >
    <span v-if="loading" class="btn-spinner"></span>
    <span :class="{ 'opacity-0': loading }" class="btn-content">
      <slot />
    </span>
  </button>
</template>

<style scoped>
.app-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  border-radius: var(--radius-full);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  border: 1px solid transparent;
  white-space: nowrap;
}

.app-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

/* Sizes */
.app-btn--sm {
  height: 36px;
  padding-inline: var(--space-md);
  font-size: var(--text-body-sm);
}

.app-btn--md {
  height: 40px;
  padding-inline: var(--space-md);
  font-size: var(--text-body-sm);
}

.app-btn--lg {
  height: 48px;
  padding-inline: 20px;
  font-size: var(--text-body);
}

.app-btn--block {
  display: flex;
  width: 100%;
}

/* Variants */
.app-btn--primary {
  background-color: var(--color-action);
  color: var(--color-on-action);
}

.app-btn--primary:hover:not(:disabled) {
  background-color: var(--color-action-hover);
}

.app-btn--secondary {
  background-color: transparent;
  border-color: var(--color-action-secondary);
  color: var(--color-action-secondary);
}

.app-btn--secondary:hover:not(:disabled) {
  background-color: var(--color-action-secondary);
  border-color: var(--color-action-secondary);
  color: var(--color-on-action-secondary);
}

.app-btn--ghost {
  background-color: transparent;
  color: var(--text-link);
}

.app-btn--ghost:hover:not(:disabled) {
  background-color: var(--tint-brand);
}

.app-btn--danger {
  background-color: var(--color-error-strong);
  color: var(--color-white);
}

.app-btn--danger:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--color-error-strong) 85%, black);
}

/* Loading Spinner */
.btn-spinner {
  position: absolute;
  width: 20px;
  height: 20px;
  border: 2px solid color-mix(in srgb, currentColor 30%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.opacity-0 {
  opacity: 0;
}
</style>
