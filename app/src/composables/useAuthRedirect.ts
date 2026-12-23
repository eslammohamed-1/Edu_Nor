import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '@/composables/useAuth';
import { safeRedirect } from '@/lib/safeRedirect';

/** يحافظ على الصفحة التي طلبها الزائر خلال الدخول والتسجيل والتحقق الثنائي والإرشاد. */
export function useAuthRedirect() {
  const route = useRoute();
  const router = useRouter();
  const { logout } = useAuth();

  const redirectTarget = computed(() => safeRedirect(route.query.redirect));

  function keepRedirect(path: string) {
    return redirectTarget.value ? { path, query: { redirect: redirectTarget.value } } : { path };
  }

  /** الجلسة انتهت: ننهيها محليًا أيضًا، وإلا أعادنا الراوتر من صفحة الدخول إلى لوحة التحكم. */
  async function loginThenReturn(): Promise<void> {
    const back = route.fullPath;
    await logout();
    await router.push({ name: 'login', query: { redirect: back } });
  }

  return { redirectTarget, keepRedirect, loginThenReturn };
}
