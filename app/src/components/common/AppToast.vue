<script setup lang="ts">
import { useToast } from '@/composables/useToast';
import AppIcon from './AppIcon.vue';

const { toasts, removeToast } = useToast();

const getIcon = (type: string) => {
  switch (type) {
    case 'success': return 'CheckCircle';
    case 'error': return 'AlertCircle';
    case 'warning': return 'AlertTriangle';
    default: return 'Info';
  }
};
</script>

<template>
  <Teleport to="body">
    <div class="toast-container" role="status" aria-live="polite">
      <TransitionGroup name="toast-list">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="toast-item shadow-lg"
          :class="[`toast--${toast.type}`]"
        >
          <AppIcon :name="getIcon(toast.type)" :size="24" class="toast-icon" />
          <span class="toast-message font-ar">{{ toast.message }}</span>
          <button class="close-btn" type="button" aria-label="إغلاق" @click="removeToast(toast.id)">
            <AppIcon name="X" :size="16" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-container {
  position: fixed;
  top: var(--space-xl);
  left: 50%;
  transform: translateX(-50%);
  width: min(547px, 100vw - 32px);
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  pointer-events: none;
}

.toast-item {
  pointer-events: auto;
  background-color: var(--bg-card);
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.toast-icon { flex-shrink: 0; }

.toast-message {
  flex: 1;
  min-width: 0;
  font-size: var(--text-body);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.toast--success .toast-icon { color: var(--text-success); }
.toast--error .toast-icon { color: var(--text-error); }
.toast--warning .toast-icon { color: var(--text-warning); }
.toast--info .toast-icon { color: var(--text-info); }

.close-btn {
  flex-shrink: 0;
  align-self: flex-start;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  color: var(--text-muted);
  transition: color 0.2s;
}

.close-btn:hover {
  color: var(--text-primary);
}

/* Animations */
.toast-list-enter-active { transition: opacity 0.4s ease-out, transform 0.4s ease-out; }
.toast-list-leave-active { transition: opacity 0.25s ease-in, transform 0.25s ease-in; }

.toast-list-enter-from,
.toast-list-leave-to {
  opacity: 0;
  transform: translateY(-20px);
}
</style>
