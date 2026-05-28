<script setup lang="ts">
import AppSkeleton from '@/components/common/AppSkeleton.vue';
</script>

<template>
  <div class="dashboard-skeleton container">
    <div class="welcome-section">
      <AppSkeleton width="200px" height="32px" class="mb-sm" />
      <AppSkeleton width="300px" height="20px" />
    </div>

    <div class="stats-grid">
      <div v-for="i in 4" :key="i" class="stat-card">
        <AppSkeleton width="48px" height="48px" shape="circle" />
        <div>
          <AppSkeleton width="100px" height="24px" class="mb-xs" />
          <AppSkeleton width="60px" height="16px" />
        </div>
      </div>
    </div>

    <div class="main-content">
      <div class="col-main">
        <div class="section-card">
          <AppSkeleton width="150px" height="24px" class="mb-md" />
          <div v-for="i in 3" :key="i" class="recent-lesson">
            <AppSkeleton width="40px" height="40px" shape="circle" />
            <div style="flex: 1">
              <AppSkeleton width="60%" height="20px" class="mb-xs" />
              <AppSkeleton width="30%" height="16px" />
            </div>
            <AppSkeleton width="80px" height="32px" />
          </div>
        </div>
      </div>

      <div class="col-sidebar">
        <div class="section-card">
          <AppSkeleton width="120px" height="24px" class="mb-md" />
          <div class="progress-item mb-md" v-for="i in 3" :key="i">
            <div class="flex-between mb-xs">
              <AppSkeleton width="40%" height="18px" />
              <AppSkeleton width="20%" height="18px" />
            </div>
            <AppSkeleton height="8px" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dashboard-skeleton {
  padding-top: var(--space-xl);
  padding-bottom: var(--space-3xl);
}

.welcome-section {
  margin-bottom: var(--space-2xl);
}

.mb-sm { margin-bottom: var(--space-sm); }
.mb-md { margin-bottom: var(--space-md); }
.mb-xs { margin-bottom: var(--space-xs); }

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--space-lg);
  margin-bottom: var(--space-2xl);
}

.stat-card {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
}

.main-content {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: var(--space-xl);
}

@media (max-width: 992px) {
  .main-content {
    grid-template-columns: 1fr;
  }
}

.section-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
  padding: var(--space-xl);
}

.recent-lesson {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md) 0;
  border-bottom: 1px solid var(--border-color);
}
.recent-lesson:last-child {
  border-bottom: none;
}

.flex-between {
  display: flex;
  justify-content: space-between;
}
</style>
