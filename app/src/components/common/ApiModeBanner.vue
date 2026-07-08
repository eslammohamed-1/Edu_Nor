<script setup lang="ts">
import { isDemoMode } from '@/lib/dataMode';
</script>

<template>
  <div
    v-if="isDemoMode()"
    class="api-mode-banner"
    role="status"
    aria-live="polite"
  >
    <p class="api-mode-banner__primary font-ar">
      وضع تجريبي — البيانات محلية ولن يتم حفظها على الخادم
    </p>
    <p class="api-mode-banner__secondary font-ar">
      اضبط <code class="api-mode-banner__code">VITE_API_BASE_URL</code> للاتصال بالواجهة الخلفية الحقيقية.
    </p>
  </div>
</template>

<style scoped>
.api-mode-banner {
  background: color-mix(in srgb, var(--color-warning) 18%, var(--bg-section));
  border-bottom: 1px solid color-mix(in srgb, var(--color-warning) 35%, var(--border-color));
  color: var(--text-primary);
  padding: var(--space-sm) var(--space-md);
  text-align: center;
  position: relative;
  z-index: 20;
}

.api-mode-banner__primary {
  margin: 0;
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-normal);
}

.api-mode-banner__secondary {
  margin: var(--space-xxs) 0 0;
  font-size: var(--text-caption);
  color: var(--text-secondary);
  line-height: var(--leading-normal);
}

.api-mode-banner__code {
  font-family: var(--font-en);
  font-size: 0.95em;
  padding: 0 var(--space-xxs);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-warning) 12%, var(--bg-card));
}
</style>
