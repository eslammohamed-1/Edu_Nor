import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { safeRedirect } from '@/lib/safeRedirect';
import { getApiBase } from '@/services/http/client';
import { publicRoutes } from '@/router/publicRoutes';
import { learningRoutes } from '@/router/learningRoutes';
import { studentRoutes } from '@/router/studentRoutes';
import { adminRoute } from '@/router/adminRoutes';
import { fallbackRoutes } from '@/router/fallbackRoutes';

const routes: RouteRecordRaw[] = [
  ...publicRoutes,
  ...learningRoutes,
  adminRoute,
  ...studentRoutes,
  ...fallbackRoutes
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) return savedPosition;
    return { top: 0, behavior: 'smooth' };
  }
});

router.beforeEach((to) => {
  const auth = useAuthStore();
  const requiresAuth = !!(to.meta.requiresAuth || (to.meta.requiresAccount && getApiBase()));

  // إعادة قراءة الجلسة من التخزين فقط عند الحاجة (صفحات محمية أو ضيوف فقط)
  const needsAuthCheck = !!(requiresAuth || to.meta.requiresSuperAdmin || to.meta.requiresGuest);
  if (needsAuthCheck) {
    auth.hydrate();
  }

  if (to.meta.requiresSuperAdmin) {
    if (!auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } };
    }
    if (!auth.isSuperAdmin) {
      return { name: 'home' };
    }
  } else if (requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }

  if (to.meta.requiresGuest && auth.isAuthenticated) {
    return safeRedirect(to.query.redirect) ?? { name: auth.isSuperAdmin ? 'admin' : 'dashboard' };
  }

  const u = auth.user;
  const studentNeedsOnboarding =
    auth.isAuthenticated && u?.role === 'student' && u.onboardingCompleted === false;

  if (studentNeedsOnboarding && to.name !== 'onboarding') {
    return { name: 'onboarding', query: { redirect: to.fullPath } };
  }

  if (to.name === 'onboarding' && auth.isAuthenticated && u?.onboardingCompleted !== false) {
    return { name: 'dashboard' };
  }

  return true;
});

router.afterEach((to) => {
  const title = (to.meta.title as string | undefined) ?? 'إديو نور';
  document.title = title;
});

export default router;
