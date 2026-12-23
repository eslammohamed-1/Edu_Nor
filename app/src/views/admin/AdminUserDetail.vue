<script setup lang="ts">
import { computed, ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAdminUsersStore } from '@/stores/admin/adminUsers';
import RoleBadge from '@/components/admin/users/RoleBadge.vue';
import UserForm from '@/components/admin/users/UserForm.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import type { User } from '@/types/auth';

const route = useRoute();
const router = useRouter();
const store = useAdminUsersStore();

onMounted(() => {
  void store.fetchUsers();
});

const user = computed(() => store.getById(route.params.id as string));
const showForm = ref(false);

async function handleSave(data: Partial<User> & { password?: string }) {
  if (user.value) await store.updateUser(user.value.id, data);
  showForm.value = false;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
}
</script>

<template>
  <div class="user-detail">
    <button class="back-link font-ar" @click="router.back()">
      <AppIcon name="ArrowRight" :size="16" /> عودة للقائمة
    </button>

    <div v-if="!user" class="not-found font-ar">
      <AppIcon name="UserX" :size="48" color="var(--text-muted)" />
      <p>المستخدم غير موجود</p>
    </div>

    <template v-else>
      <div class="profile-card">
        <div class="profile-avatar font-ar">{{ user.name.slice(0, 1) }}</div>
        <div class="profile-info">
          <h2 class="font-ar">{{ user.name }}</h2>
          <p class="font-en email">{{ user.email }}</p>
          <div class="profile-meta">
            <RoleBadge :role="user.role" />
            <span v-if="user.grade" class="grade-tag font-ar">{{ user.grade }}</span>
            <span class="date-tag font-ar">تسجيل: {{ formatDate(user.createdAt) }}</span>
          </div>
        </div>
        <button class="edit-btn font-ar" @click="showForm = true">
          <AppIcon name="Pencil" :size="15" /> تعديل
        </button>
      </div>

      <!-- Permissions -->
      <div v-if="user.role === 'admin' && user.permissions?.length" class="perms-card">
        <h3 class="font-ar section-title">الصلاحيات المُعيّنة</h3>
        <div class="perms-list">
          <span v-for="p in user.permissions" :key="p" class="perm-tag font-en">{{ p }}</span>
        </div>
      </div>

      <div v-if="user.role === 'super_admin'" class="perms-card super">
        <AppIcon name="Shield" :size="20" color="var(--text-link)" />
        <p class="font-ar">سوبر أدمن — يملك جميع الصلاحيات تلقائياً</p>
      </div>
    </template>

    <UserForm :open="showForm" :edit-user="user" @close="showForm = false" @save="handleSave" />
  </div>
</template>

<style scoped>
.user-detail { display: flex; flex-direction: column; gap: var(--space-lg); }
.back-link { display: inline-flex; align-items: center; gap: 6px; background: none; border: none; cursor: pointer; color: var(--text-secondary); font-size: var(--text-body-sm); padding: 0; transition: color var(--duration-fast); }
.back-link:hover { color: var(--text-link); }
.not-found { display: flex; flex-direction: column; align-items: center; gap: var(--space-md); padding: var(--space-4xl); color: var(--text-muted); }
.profile-card { display: flex; align-items: center; gap: var(--space-lg); background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); padding: var(--space-xl); }
.profile-avatar { width: 80px; height: 80px; border-radius: 50%; background: var(--gradient-brand); color: var(--color-on-action); display: flex; align-items: center; justify-content: center; font-size: var(--text-h1); font-weight: 800; flex-shrink: 0; }
.profile-info { flex: 1; }
.profile-info h2 { font-size: var(--text-h3); color: var(--text-primary); margin-bottom: var(--space-xxs); }
.email { color: var(--text-muted); font-size: var(--text-body-sm); margin-bottom: var(--space-sm); }
.profile-meta { display: flex; gap: var(--space-xs); flex-wrap: wrap; align-items: center; }
.grade-tag, .date-tag { font-size: var(--text-caption); color: var(--text-muted); background: var(--bg-section); padding: var(--space-xxs) var(--space-xs); border-radius: var(--radius-full); }
.edit-btn { display: flex; align-items: center; gap: 6px; padding: var(--space-xs) 20px; background: var(--color-action); color: var(--color-on-action); border: none; border-radius: var(--radius-full); cursor: pointer; font-size: var(--text-body-sm); font-weight: 600; }

.perms-card { background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); padding: var(--space-lg); }
.perms-card.super { display: flex; align-items: center; gap: var(--space-sm); background: var(--tint-warning); color: var(--text-warning); border-color: var(--color-highlight); }
.section-title { font-size: var(--text-h4); color: var(--text-primary); margin-bottom: var(--space-md); }
.perms-list { display: flex; flex-wrap: wrap; gap: var(--space-xs); }
.perm-tag { font-size: var(--text-caption); background: var(--bg-section); border: 1px solid var(--border-color); padding: var(--space-xxs) var(--space-sm); border-radius: var(--radius-full); color: var(--text-secondary); }

.back-link { min-height: 32px; display: inline-flex; align-items: center; }
</style>
