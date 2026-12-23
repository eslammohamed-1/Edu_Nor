<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '@/components/common/AppIcon.vue';
import NotificationBell from '@/components/common/NotificationBell.vue';
import { useAuth } from '@/composables/useAuth';
import { useTheme } from '@/composables/useTheme';
import { useImpersonate } from '@/composables/useImpersonate';
import { adminNavSections } from '@/config/adminNav';

defineProps<{ sidebarWidth?: number }>();
const emit = defineEmits<{ 'toggle-mobile': [] }>();

const router = useRouter();
const { user, logout } = useAuth();
const { isDark, toggle: toggleTheme } = useTheme();
const impersonate = useImpersonate();

const showUserMenu = ref(false);
const searchQ = ref('');
const searchOpen = ref(false);

const flatNav = computed(() =>
  adminNavSections.flatMap(s => s.links.map(l => ({ ...l, section: s.title })))
);

const searchResults = computed(() => {
  const q = searchQ.value.trim().toLowerCase();
  if (!q) return [];
  return flatNav.value.filter(
    l => l.label.toLowerCase().includes(q) || l.to.toLowerCase().includes(q)
  );
});

function goSearch(to: string) {
  searchOpen.value = false;
  searchQ.value = '';
  router.push(to);
}

function blurSearch() {
  window.setTimeout(() => {
    searchOpen.value = false;
  }, 180);
}

async function handleLogout() {
  await logout();
  await router.push('/login');
}

const impersonating = ref(impersonate.isImpersonating);

function stopImpersonate() {
  impersonate.stop();
}
</script>

<template>
  <header class="admin-topbar">
    <button class="mobile-menu-btn" type="button" @click="emit('toggle-mobile')">
      <AppIcon name="Menu" :size="20" />
    </button>

    <div v-if="impersonating" class="impersonate-banner font-ar">
      <AppIcon name="AlertTriangle" :size="14" />
      أنت تتصفح كمستخدم آخر —
      <button type="button" class="stop-btn font-ar" @click="stopImpersonate">عُد لحسابك</button>
    </div>

    <div class="topbar-search">
      <div class="search-inner">
        <AppIcon name="Search" :size="18" class="search-icon" />
        <input
          v-model="searchQ"
          type="search"
          class="search-input font-ar"
          placeholder="بحث في لوحة الإدارة..."
          autocomplete="off"
          @focus="searchOpen = true"
          @blur="blurSearch"
          @keydown.enter.prevent="searchResults[0] && goSearch(searchResults[0].to)"
        />
      </div>
      <div v-if="searchOpen && searchResults.length" class="search-dropdown font-ar">
        <button
          v-for="r in searchResults"
          :key="r.to"
          type="button"
          class="search-hit"
          @mousedown.prevent="goSearch(r.to)"
        >
          <AppIcon :name="r.icon" :size="16" />
          {{ r.label }}
          <span class="hit-section">{{ r.section }}</span>
        </button>
      </div>
      <div v-else-if="searchOpen && searchQ.trim() && !searchResults.length" class="search-dropdown font-ar search-empty">
        لا توجد نتائج
      </div>
    </div>

    <div class="topbar-end">
      <NotificationBell />

      <button type="button" class="icon-btn" @click="toggleTheme" :title="isDark ? 'وضع النهار' : 'وضع الليل'">
        <AppIcon :name="isDark ? 'Sun' : 'Moon'" :size="18" />
      </button>

      <div class="user-menu-wrap" @mouseleave="showUserMenu = false">
        <button type="button" class="user-btn" @click="showUserMenu = !showUserMenu">
          <div class="user-avatar font-ar">{{ user?.name?.slice(0, 1) || 'م' }}</div>
          <span class="user-name font-ar">{{ user?.name }}</span>
          <AppIcon name="ChevronDown" :size="14" />
        </button>
        <div v-if="showUserMenu" class="user-dropdown">
          <RouterLink to="/admin" class="dd-item font-ar" @click="showUserMenu = false">
            <AppIcon name="LayoutDashboard" :size="15" /> لوحة التحكم
          </RouterLink>
          <RouterLink to="/profile" class="dd-item font-ar" @click="showUserMenu = false">
            <AppIcon name="User" :size="15" /> الملف الشخصي
          </RouterLink>
          <RouterLink to="/admin/settings" class="dd-item font-ar" @click="showUserMenu = false">
            <AppIcon name="Settings" :size="15" /> الإعدادات
          </RouterLink>
          <div class="dd-divider"></div>
          <button type="button" class="dd-item dd-logout font-ar" @click="handleLogout">
            <AppIcon name="LogOut" :size="15" /> تسجيل الخروج
          </button>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.admin-topbar {
  position: sticky;
  top: 0;
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: 0 var(--space-lg);
  height: 64px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
  z-index: var(--z-sticky);
}
.mobile-menu-btn { display: none; background: none; border: none; cursor: pointer; color: var(--text-primary); padding: var(--space-xs); border-radius: var(--radius-sm); }
@media (max-width: 768px) { .mobile-menu-btn { display: flex; align-items: center; } }

.impersonate-banner {
  flex: 1;
  display: flex; align-items: center; gap: var(--space-xs);
  padding: 6px var(--space-sm);
  background: var(--tint-warning);
  color: var(--text-warning);
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  font-weight: 600;
}
.stop-btn { background: none; border: none; cursor: pointer; text-decoration: underline; color: inherit; font-size: inherit; padding: 0; font-weight: 700; }

.topbar-search {
  flex: 1;
  min-width: 0;
  max-width: 420px;
  position: relative;
  margin-inline: var(--space-md);
}
.search-inner {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  padding: 6px var(--space-sm);
  background: var(--bg-section);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-full);
}
.search-icon { color: var(--text-muted); flex-shrink: 0; }
.search-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  font-size: var(--text-body-sm);
  color: var(--text-primary);
  outline: none;
}
.search-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  z-index: calc(var(--z-dropdown) + 1);
  max-height: 280px;
  overflow-y: auto;
}
.search-hit {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  width: 100%;
  padding: var(--space-sm) var(--space-md);
  border: none;
  background: none;
  cursor: pointer;
  font-size: var(--text-body-sm);
  color: var(--text-primary);
  text-align: right;
}
.search-hit:hover { background: var(--bg-section); }
.hit-section {
  margin-inline-start: auto;
  font-size: var(--text-caption);
  color: var(--text-muted);
}
.search-empty {
  padding: var(--space-md);
  text-align: center;
  color: var(--text-muted);
  font-size: var(--text-body-sm);
}

.topbar-end { margin-inline-start: auto; display: flex; align-items: center; gap: var(--space-sm); }
@media (max-width: 768px) {
  .topbar-search { display: none; }
}
.icon-btn { background: none; border: none; cursor: pointer; color: var(--text-secondary); padding: var(--space-xs); border-radius: var(--radius-sm); transition: all var(--duration-fast); display: flex; align-items: center; }
.icon-btn:hover { background: var(--bg-section); color: var(--text-primary); }

.user-menu-wrap { position: relative; }
.user-btn { display: flex; align-items: center; gap: var(--space-xs); background: none; border: none; cursor: pointer; padding: 6px var(--space-sm); border-radius: var(--radius-sm); color: var(--text-primary); transition: background var(--duration-fast); }
.user-btn:hover { background: var(--bg-section); }
.user-avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--gradient-brand); color: var(--color-on-action); display: flex; align-items: center; justify-content: center; font-size: var(--text-body-sm); font-weight: 700; }
.user-name { font-size: var(--text-body-sm); font-weight: 600; }

.user-dropdown {
  position: absolute;
  left: 0;
  top: calc(100% + 4px);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  min-width: 200px;
  overflow: hidden;
  z-index: var(--z-dropdown);
}
.dd-item {
  display: flex; align-items: center; gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  color: var(--text-primary);
  text-decoration: none;
  font-size: var(--text-body-sm);
  background: none;
  border: none;
  width: 100%;
  cursor: pointer;
  transition: background var(--duration-fast);
}
.dd-item:hover { background: var(--bg-section); }
.dd-divider { height: 1px; background: var(--border-color); margin: var(--space-xxs) 0; }
.dd-logout { color: var(--text-error); }

.search-input { min-height: 32px; }
</style>
