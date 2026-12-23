<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import AppIcon from '@/components/common/AppIcon.vue';
import { adminNavSections } from '@/config/adminNav';

const route = useRoute();
const collapsed = ref(false);
const mobileOpen = ref(false);

function isActive(to: string): boolean {
  if (to === '/admin') return route.path === '/admin';
  return route.path.startsWith(to);
}

defineExpose({ mobileOpen });
</script>

<template>
  <!-- Mobile overlay -->
  <div v-if="mobileOpen" class="sidebar-overlay" @click="mobileOpen = false"></div>

  <aside class="admin-sidebar" :class="{ collapsed, 'mobile-open': mobileOpen }">
    <!-- Header -->
    <div class="sidebar-header">
      <div v-if="!collapsed" class="sidebar-brand">
        <span class="brand-logo font-en">EN</span>
        <div>
          <p class="brand-name font-ar">إديو نور</p>
          <span class="brand-badge font-ar">سوبر أدمن</span>
        </div>
      </div>
      <span v-else class="brand-logo font-en brand-logo-only">EN</span>
      <button class="collapse-btn" @click="collapsed = !collapsed">
        <AppIcon :name="collapsed ? 'ChevronRight' : 'ChevronLeft'" :size="16" />
      </button>
    </div>

    <!-- Navigation -->
    <nav class="sidebar-nav">
      <div v-for="section in adminNavSections" :key="section.title" class="nav-section">
        <p v-if="!collapsed" class="section-label font-ar">{{ section.title }}</p>
        <ul>
          <li v-for="link in section.links" :key="link.to">
            <RouterLink
              :to="link.to"
              class="nav-link font-ar"
              :class="{ active: isActive(link.to) }"
              :title="collapsed ? link.label : ''"
              @click="mobileOpen = false"
            >
              <AppIcon :name="link.icon" :size="18" />
              <span v-if="!collapsed">{{ link.label }}</span>
            </RouterLink>
          </li>
        </ul>
      </div>
    </nav>

    <!-- Footer -->
    <div class="sidebar-footer">
      <RouterLink to="/" class="back-btn font-ar" :title="collapsed ? 'الرجوع للموقع' : ''">
        <AppIcon name="ExternalLink" :size="16" />
        <span v-if="!collapsed">الرجوع للموقع</span>
      </RouterLink>
    </div>
  </aside>
</template>

<style scoped>
.admin-sidebar {
  position: fixed;
  top: 0;
  right: 0;
  height: 100vh;
  width: 260px;
  background: var(--surface-brand);
  color: var(--on-surface-brand);
  display: flex;
  flex-direction: column;
  transition: width var(--duration-normal) var(--ease-smooth);
  z-index: var(--z-drawer);
  overflow: hidden;
}
.admin-sidebar.collapsed { width: 64px; }

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-md);
  border-bottom: 1px solid color-mix(in srgb, var(--on-surface-brand) 10%, transparent);
  min-height: 64px;
}
.sidebar-brand { display: flex; align-items: center; gap: var(--space-sm); overflow: hidden; }
.brand-logo {
  width: 36px; height: 36px; flex-shrink: 0;
  background: var(--on-surface-brand);
  color: var(--blue-800);
  border-radius: var(--radius-sm);
  display: flex; align-items: center; justify-content: center;
  font-weight: 800; font-size: var(--text-body-sm);
}
.brand-logo-only { margin: auto; }
.brand-name { font-size: var(--text-body-sm); font-weight: 700; white-space: nowrap; }
.brand-badge { font-size: var(--text-caption); background: color-mix(in srgb, var(--on-surface-brand-accent) 25%, transparent); color: var(--on-surface-brand-accent); padding: 2px 6px; border-radius: var(--radius-full); }
.collapse-btn { background: color-mix(in srgb, var(--on-surface-brand) 10%, transparent); border: none; color: var(--on-surface-brand); width: 32px; height: 32px; border-radius: var(--radius-sm); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: background var(--duration-fast); }
.collapse-btn:hover { background: color-mix(in srgb, var(--on-surface-brand) 20%, transparent); }

.sidebar-nav { flex: 1; overflow-y: auto; padding: var(--space-xs); scrollbar-width: thin; }
.nav-section { margin-bottom: var(--space-xs); }
.section-label { font-size: var(--text-caption); text-transform: uppercase; letter-spacing: 0.08em; color: var(--on-surface-brand-muted); padding: var(--space-xs) var(--space-sm) var(--space-xxs); }
.nav-link {
  display: flex; align-items: center; gap: var(--space-sm);
  min-height: 40px;
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-sm);
  color: var(--on-surface-brand-muted);
  text-decoration: none;
  font-size: var(--text-body-sm);
  transition: all var(--duration-fast);
  white-space: nowrap;
}
.nav-link:hover { background: color-mix(in srgb, var(--on-surface-brand) 10%, transparent); color: var(--on-surface-brand); }
.nav-link.active { background: var(--on-surface-brand); color: var(--blue-800); font-weight: 700; }

.sidebar-footer { padding: var(--space-sm); border-top: 1px solid color-mix(in srgb, var(--on-surface-brand) 10%, transparent); }
.back-btn { min-height: 40px; display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-xs) var(--space-sm); border-radius: var(--radius-sm); color: var(--on-surface-brand-muted); text-decoration: none; font-size: var(--text-body-sm); transition: all var(--duration-fast); }
.back-btn:hover { background: color-mix(in srgb, var(--on-surface-brand) 10%, transparent); color: var(--on-surface-brand); }

.sidebar-overlay { position: fixed; inset: 0; background: var(--color-overlay); z-index: calc(var(--z-drawer) - 1); }

@media (max-width: 768px) {
  .admin-sidebar {
    transform: translateX(100%);
    width: 260px !important;
    transition: transform var(--duration-normal) var(--ease-smooth);
  }
  .admin-sidebar.mobile-open { transform: translateX(0); }
  .collapse-btn { display: none; }
}
</style>
