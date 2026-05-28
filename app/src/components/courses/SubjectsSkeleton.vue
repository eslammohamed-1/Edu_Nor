<script setup lang="ts">
import AppSkeleton from '@/components/common/AppSkeleton.vue';
</script>

<template>
  <div class="subjects-skeleton container">
    <div class="header-section">
      <AppSkeleton width="250px" height="36px" class="mb-md" />
      <AppSkeleton width="400px" height="20px" />
    </div>

    <div class="subjects-grid">
      <div v-for="i in 6" :key="i" class="subject-card">
        <div class="card-icon">
          <AppSkeleton width="48px" height="48px" shape="circle" />
        </div>
        <AppSkeleton width="60%" height="24px" class="mb-sm mx-auto" />
        <AppSkeleton width="40%" height="16px" class="mx-auto mb-lg" />
        
        <div class="progress-area">
          <AppSkeleton width="100%" height="8px" class="mb-xs" />
          <div class="flex-between">
            <AppSkeleton width="30%" height="14px" />
            <AppSkeleton width="30%" height="14px" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.subjects-skeleton {
  padding-top: var(--space-xl);
  padding-bottom: var(--space-4xl);
}

.header-section {
  text-align: center;
  margin-bottom: var(--space-3xl);
  display: flex;
  flex-direction: column;
  align-items: center;
}

.mb-sm { margin-bottom: var(--space-sm); }
.mb-md { margin-bottom: var(--space-md); }
.mb-lg { margin-bottom: var(--space-lg); }
.mb-xs { margin-bottom: var(--space-xs); }
.mx-auto { margin-inline: auto; }

.subjects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: var(--space-xl);
}

.subject-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
  padding: var(--space-xl);
  text-align: center;
}

.card-icon {
  display: flex;
  justify-content: center;
  margin-bottom: var(--space-md);
}

.progress-area {
  margin-top: var(--space-xl);
}

.flex-between {
  display: flex;
  justify-content: space-between;
}
</style>
