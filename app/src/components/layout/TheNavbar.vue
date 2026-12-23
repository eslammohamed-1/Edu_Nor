<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import AppButton from '@/components/common/AppButton.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import NotificationBell from '@/components/common/NotificationBell.vue';
import { useTheme } from '@/composables/useTheme';
import { useAuth } from '@/composables/useAuth';

const router = useRouter();
const route = useRoute();
const { isDark, toggle } = useTheme();
const { isAuthenticated, user, logout, isSuperAdmin } = useAuth();

const isMobileMenuOpen = ref(false);
const isUserMenuOpen = ref(false);
const userMenuRef = ref<HTMLElement | null>(null);

function onPointerDown(e: PointerEvent) {
  if (!userMenuRef.value?.contains(e.target as Node)) isUserMenuOpen.value = false;
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  isUserMenuOpen.value = false;
  isMobileMenuOpen.value = false;
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('keydown', onKeydown);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('keydown', onKeydown);
});

watch(
  () => route.fullPath,
  () => {
    isUserMenuOpen.value = false;
    isMobileMenuOpen.value = false;
  }
);

function closeMobile() {
  isMobileMenuOpen.value = false;
}

async function handleLogout() {
  await logout();
  isUserMenuOpen.value = false;
  await router.push('/');
}
</script>

<template>
  <nav class="the-navbar shadow-sm">
    <div class="container navbar-container">
      <RouterLink to="/" class="navbar-logo">
        <AppIcon name="GraduationCap" :size="32" color="var(--logo-accent)" />
        <span class="logo-text font-en">Edu<span class="logo-accent">Nor</span></span>
      </RouterLink>

      <div class="navbar-links hidden-mobile">
        <RouterLink to="/" class="nav-link font-ar">الرئيسية</RouterLink>
        <RouterLink to="/subjects" class="nav-link font-ar">بنك الأسئلة</RouterLink>
        <RouterLink to="/practice" class="nav-link font-ar">كوّن اختبار</RouterLink>
        <RouterLink to="/quiz" class="nav-link font-ar">الاختبارات</RouterLink>
        <RouterLink v-if="isAuthenticated" to="/dashboard" class="nav-link font-ar">لوحتي</RouterLink>
        <RouterLink to="/pricing" class="nav-link font-ar">الاشتراكات</RouterLink>
        <RouterLink
          v-if="isSuperAdmin"
          to="/admin"
          class="nav-link font-ar nav-link--admin"
        >
          إدارة المنصة
        </RouterLink>
      </div>

      <div class="navbar-actions">
        <NotificationBell v-if="isAuthenticated" />
        <button
          class="icon-btn theme-toggle"
          @click="toggle"
          :title="isDark ? 'الوضع الفاتح' : 'الوضع الليلي'"
          aria-label="تبديل الوضع"
        >
          <AppIcon :name="isDark ? 'Sun' : 'Moon'" :size="20" />
        </button>

        <div v-if="isAuthenticated && user" ref="userMenuRef" class="user-menu-wrap hidden-mobile">
          <button
            class="user-menu-btn"
            @click="isUserMenuOpen = !isUserMenuOpen"
            aria-label="قائمة المستخدم"
            :aria-expanded="isUserMenuOpen"
          >
            <span class="user-avatar font-en">{{ user.name.charAt(0).toUpperCase() }}</span>
            <span class="user-name-short font-ar">{{ user.name }}</span>
            <AppIcon name="ChevronDown" :size="16" class="chevron" />
          </button>
          <div v-if="isUserMenuOpen" class="user-dropdown shadow-lg" @click="isUserMenuOpen = false">
            <RouterLink to="/dashboard" class="dropdown-item font-ar">
              <AppIcon name="LayoutDashboard" :size="16" />
              لوحة التحكم
            </RouterLink>
            <RouterLink to="/my-attempts" class="dropdown-item font-ar">
              <AppIcon name="History" :size="16" />
              محاولاتي
            </RouterLink>
            <RouterLink to="/my-mistakes" class="dropdown-item font-ar">
              <AppIcon name="AlertTriangle" :size="16" />
              بنك أخطائي
            </RouterLink>
            <RouterLink to="/leaderboard" class="dropdown-item font-ar">
              <AppIcon name="TrendingUp" :size="16" />
              المتصدرون
            </RouterLink>
            <RouterLink to="/study-plan" class="dropdown-item font-ar">
              <AppIcon name="Target" :size="16" />
              خطتي الدراسية
            </RouterLink>
            <RouterLink to="/certificates" class="dropdown-item font-ar">
              <AppIcon name="Award" :size="16" />
              شهاداتي
            </RouterLink>
            <RouterLink to="/pricing" class="dropdown-item font-ar">
              <AppIcon name="Crown" :size="16" />
              الاشتراكات وتفعيل كود
            </RouterLink>
            <RouterLink to="/my-notes" class="dropdown-item font-ar">
              <AppIcon name="NotebookPen" :size="16" />
              ملاحظاتي
            </RouterLink>
            <RouterLink to="/profile" class="dropdown-item font-ar">
              <AppIcon name="User" :size="16" />
              الملف الشخصي
            </RouterLink>
            <RouterLink v-if="isSuperAdmin" to="/admin" class="dropdown-item font-ar">
              <AppIcon name="Shield" :size="16" />
              إدارة المنصة
            </RouterLink>
            <button class="dropdown-item dropdown-item--danger font-ar" @click="handleLogout">
              <AppIcon name="LogOut" :size="16" />
              تسجيل الخروج
            </button>
          </div>
        </div>

        <div v-else class="hidden-mobile flex gap-sm">
          <RouterLink to="/login">
            <AppButton variant="ghost" size="sm">تسجيل دخول</AppButton>
          </RouterLink>
          <RouterLink to="/register">
            <AppButton size="sm">إنشاء حساب</AppButton>
          </RouterLink>
        </div>

        <button
          class="icon-btn mobile-toggle show-mobile"
          @click="isMobileMenuOpen = true"
          aria-label="فتح القائمة"
        >
          <AppIcon name="Menu" :size="24" />
        </button>
      </div>
    </div>

    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="isMobileMenuOpen"
          class="mobile-overlay"
          @click="closeMobile"
        ></div>
      </Transition>
      <Transition name="slide-right">
        <div v-if="isMobileMenuOpen" class="mobile-drawer shadow-xl">
          <div class="drawer-header">
            <span class="logo-text font-en">Edu<span class="logo-accent">Nor</span></span>
            <button class="icon-btn" @click="closeMobile" aria-label="إغلاق">
              <AppIcon name="X" :size="24" />
            </button>
          </div>
          <div class="drawer-links flex flex-col">
            <RouterLink to="/" class="nav-link font-ar" @click="closeMobile">الرئيسية</RouterLink>
            <RouterLink to="/subjects" class="nav-link font-ar" @click="closeMobile">بنك الأسئلة</RouterLink>
            <RouterLink to="/practice" class="nav-link font-ar" @click="closeMobile">كوّن اختبار</RouterLink>
            <RouterLink to="/quiz" class="nav-link font-ar" @click="closeMobile">الاختبارات</RouterLink>
            <RouterLink to="/pricing" class="nav-link font-ar" @click="closeMobile">الاشتراكات</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/dashboard" class="nav-link font-ar" @click="closeMobile">لوحتي</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/my-attempts" class="nav-link font-ar" @click="closeMobile">محاولاتي</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/my-mistakes" class="nav-link font-ar" @click="closeMobile">بنك أخطائي</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/certificates" class="nav-link font-ar" @click="closeMobile">شهاداتي</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/my-notes" class="nav-link font-ar" @click="closeMobile">ملاحظاتي</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/leaderboard" class="nav-link font-ar" @click="closeMobile">المتصدرون</RouterLink>
            <RouterLink v-if="isAuthenticated" to="/study-plan" class="nav-link font-ar" @click="closeMobile">خطتي الدراسية</RouterLink>
            <RouterLink
              v-if="isSuperAdmin"
              to="/admin"
              class="nav-link font-ar"
              @click="closeMobile"
            >
              إدارة المنصة
            </RouterLink>

            <div class="drawer-actions flex flex-col gap-md">
              <template v-if="isAuthenticated">
                <RouterLink to="/profile" @click="closeMobile">
                  <AppButton block variant="secondary">الملف الشخصي</AppButton>
                </RouterLink>
                <AppButton block variant="danger" @click="handleLogout(); closeMobile()">
                  تسجيل الخروج
                </AppButton>
              </template>
              <template v-else>
                <RouterLink to="/register" @click="closeMobile">
                  <AppButton block>إنشاء حساب</AppButton>
                </RouterLink>
                <RouterLink to="/login" @click="closeMobile">
                  <AppButton block variant="secondary">تسجيل دخول</AppButton>
                </RouterLink>
              </template>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </nav>
</template>

<style scoped>
.the-navbar {
  height: var(--navbar-height);
  background-color: var(--bg-card);
  position: sticky;
  top: 0;
  z-index: var(--z-navbar);
  display: flex;
  align-items: center;
  transition: background-color var(--duration-normal);
  border-bottom: 1px solid var(--border-color);
}

.navbar-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
}

.navbar-logo {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  min-height: 40px;
  text-decoration: none;
}

.logo-text {
  font-size: var(--text-h2);
  font-weight: var(--weight-bold);
  color: var(--logo-main);
}

.navbar-links {
  display: flex;
  gap: var(--space-lg);
}

.nav-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  white-space: nowrap;
  font-size: var(--text-body-sm);
  font-weight: var(--weight-medium);
  color: var(--text-secondary);
  transition: color var(--duration-fast);
}

.nav-link:hover {
  color: var(--text-link);
}

.nav-link.router-link-active {
  color: var(--text-link);
  font-weight: var(--weight-semibold);
}

.navbar-links .nav-link.router-link-active::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  bottom: 2px;
  height: 2px;
  background: var(--color-selected-border);
}

.nav-link--admin,
.nav-link--admin.router-link-active,
.nav-link--admin:hover {
  color: var(--text-link);
  font-weight: var(--weight-semibold);
}

.navbar-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.icon-btn,
.navbar-actions :deep(.bell-btn) {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  color: var(--text-secondary);
  transition: background-color var(--duration-fast);
}

.icon-btn:hover {
  background-color: var(--bg-section);
  color: var(--text-link);
}

.user-menu-wrap {
  position: relative;
}

.user-menu-btn {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  height: 40px;
  padding-inline: var(--space-xxs) var(--space-sm);
  border-radius: var(--radius-full);
  background-color: var(--bg-section);
  transition: background-color var(--duration-fast);
  color: var(--text-primary);
}

.user-menu-btn:hover {
  background-color: var(--tint-brand);
}

.chevron {
  transition: transform 0.3s;
}

.user-menu-btn[aria-expanded="true"] .chevron {
  transform: rotate(180deg);
}

.user-avatar {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--gradient-brand);
  color: var(--color-white);
  border-radius: var(--radius-full);
  font-weight: var(--weight-bold);
  font-size: var(--text-body-sm);
}

.user-name-short {
  max-width: 120px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--text-body-sm);
  font-weight: var(--weight-semibold);
}

.user-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  inset-inline-end: 0;
  min-width: 232px;
  max-height: calc(100vh - var(--navbar-height) - 24px);
  overflow-y: auto;
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: var(--space-xs);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: var(--z-dropdown);
}

.dropdown-item {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-sm);
  min-height: 44px;
  padding-inline: var(--space-sm);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: var(--text-body-sm);
  text-align: start;
  font-weight: var(--weight-medium);
  transition: background-color var(--duration-fast);
  width: 100%;
}

.dropdown-item:hover {
  background-color: var(--bg-section);
}

.dropdown-item--danger {
  color: var(--text-error);
  border-top: 1px solid var(--border-color);
}

@media (max-width: 1100px) {
  .user-name-short { display: none; }
}

@media (max-width: 1024px) {
  .hidden-mobile { display: none; }
}

@media (min-width: 1025px) {
  .show-mobile { display: none; }
}

.mobile-overlay {
  position: fixed;
  inset: 0;
  background-color: var(--color-overlay);
  z-index: calc(var(--z-drawer) - 1);
}

.mobile-drawer {
  position: fixed;
  top: 0;
  bottom: 0;
  inset-inline-end: 0;
  width: min(280px, 86vw);
  overflow-y: auto;
  background-color: var(--bg-card);
  color: var(--text-primary);
  z-index: var(--z-drawer);
}

.drawer-header {
  padding: var(--space-sm) var(--space-md);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.drawer-links {
  padding: var(--space-md);
  gap: var(--space-xxs);
}

.drawer-links .nav-link {
  min-height: 48px;
  flex-shrink: 0;
  padding-inline: var(--space-sm);
  border-radius: var(--radius-sm);
}

.drawer-links .nav-link.router-link-active {
  background: var(--tint-brand);
}

.drawer-actions {
  padding-top: var(--space-md);
}

/* الدرج على يسار الشاشة في RTL فينزلق من اليسار */
.slide-right-enter-active,
.slide-right-leave-active {
  transition: transform 0.3s var(--ease-smooth);
}

.slide-right-enter-from,
.slide-right-leave-to {
  transform: translateX(-100%);
}

[dir="ltr"] .slide-right-enter-from,
[dir="ltr"] .slide-right-leave-to {
  transform: translateX(100%);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
