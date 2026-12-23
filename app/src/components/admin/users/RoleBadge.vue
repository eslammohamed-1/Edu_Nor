<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';
import type { UserRole } from '@/types/auth';

const props = defineProps<{ role: UserRole }>();

const config: Record<UserRole, { label: string; icon: string; cls: string }> = {
  student: { label: 'طالب', icon: 'GraduationCap', cls: 'role-student' },
  admin: { label: 'مدير', icon: 'UserCog', cls: 'role-admin' },
  teacher: { label: 'معلم', icon: 'BookOpen', cls: 'role-teacher' },
  super_admin: { label: 'سوبر أدمن', icon: 'Shield', cls: 'role-super' }
};
</script>

<template>
  <span class="role-badge font-ar" :class="config[role]?.cls">
    <AppIcon :name="config[role]?.icon || 'User'" :size="12" />
    {{ config[role]?.label || role }}
  </span>
</template>

<style scoped>
.role-badge { display: inline-flex; align-items: center; gap: var(--space-xxs); padding: var(--space-xxs) var(--space-xs); border-radius: var(--radius-full); font-size: var(--text-caption); font-weight: 600; }
.role-student { background: var(--tint-success); color: var(--text-success); }
.role-admin { background: var(--tint-warning); color: var(--text-warning); }
.role-teacher { background: var(--tint-brand); color: var(--text-link); }
.role-super { background: var(--tint-brand); color: var(--text-link); }
</style>
