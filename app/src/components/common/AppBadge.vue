<script setup lang="ts">
interface Props {
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'teal' | 'gold';
  size?: 'sm' | 'md';
}

withDefaults(defineProps<Props>(), {
  variant: 'primary',
  size: 'md'
});
</script>

<template>
  <span class="app-badge" :class="[`badge--${variant}`, `badge--${size}`]">
    <slot />
  </span>
</template>

<style scoped>
.app-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-inline: var(--space-sm);
  border-radius: var(--radius-full);
  font-size: var(--text-caption);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.badge--sm { height: 20px; }
.badge--md { height: 24px; }

.badge--primary {
  background-color: var(--tint-brand);
  color: var(--text-link);
}

.badge--success {
  background-color: var(--tint-success);
  color: var(--text-success);
}

.badge--warning {
  background-color: var(--tint-warning);
  color: var(--text-warning);
}

.badge--danger {
  background-color: var(--tint-error);
  color: var(--text-error);
}

.badge--info {
  background-color: var(--tint-info);
  color: var(--text-info);
}

.badge--teal {
  background-color: var(--tint-success);
  color: var(--text-success);
}

.badge--gold {
  background-color: var(--tint-highlight);
  color: var(--text-highlight);
}
</style>
