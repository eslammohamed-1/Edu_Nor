<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppButton from '@/components/common/AppButton.vue';
import AppInput from '@/components/common/AppInput.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { useAuth } from '@/composables/useAuth';
import { useAuthRedirect } from '@/composables/useAuthRedirect';
import { useToast } from '@/composables/useToast';
import { SUPER_ADMIN_EMAIL } from '@/config/superAdmin';
import { useAdminSettingsStore } from '@/stores/admin/adminSettings';
import {
  clearLoginThrottle,
  getLoginLockoutRemainingMs,
  recordFailedLoginAttempt
} from '@/lib/loginThrottle';
import { auditGuest } from '@/lib/audit';

const isDev = import.meta.env.DEV;
const settingsStore = useAdminSettingsStore();

const router = useRouter();
const { login, user, isLoading, error, clearError, isSuperAdmin } = useAuth();
const { redirectTarget, keepRedirect } = useAuthRedirect();
const toast = useToast();

const form = reactive({
  email: '',
  password: '',
  remember: true
});

const errors = reactive({
  email: '',
  password: ''
});

const showPassword = ref(false);

const cameToStartQuiz = computed(() => /^\/(quiz|practice)\b/.test(redirectTarget.value ?? ''));

function validate(): boolean {
  errors.email = '';
  errors.password = '';
  let ok = true;

  if (!form.email) {
    errors.email = 'البريد الإلكتروني مطلوب';
    ok = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'البريد الإلكتروني غير صالح';
    ok = false;
  }

  const minLen = settingsStore.settings.security.passwordPolicy.minLength;
  if (!form.password) {
    errors.password = 'كلمة المرور مطلوبة';
    ok = false;
  } else if (form.password.length < minLen) {
    errors.password = `كلمة المرور يجب أن تكون ${minLen} أحرف على الأقل`;
    ok = false;
  }

  return ok;
}

async function handleSubmit() {
  clearError();
  if (!validate()) return;

  const lockMs = getLoginLockoutRemainingMs();
  if (lockMs > 0) {
    toast.error(`محاولات كثيرة. حاول مرة أخرى بعد ${Math.ceil(lockMs / 1000)} ثانية.`);
    return;
  }

  const success = await login({
    email: form.email,
    password: form.password,
    remember: form.remember
  });
  if (success === 'twofa') {
    router.push(keepRedirect('/two-factor'));
    return;
  }
  if (success) {
    clearLoginThrottle();
    toast.success(
      isSuperAdmin.value ? 'مرحباً بك كمدير للنظام' : 'تم تسجيل الدخول بنجاح 👋'
    );
    if (redirectTarget.value) {
      // الراوتر يمرّ على الإرشاد أولًا للحساب الجديد، ثم يكمل إلى نفس الصفحة
      router.push(redirectTarget.value);
    } else if (isSuperAdmin.value) {
      router.push('/admin');
    } else if (user.value?.role === 'student' && user.value?.onboardingCompleted === false) {
      router.push('/onboarding');
    } else {
      router.push('/dashboard');
    }
  } else if (error.value) {
    recordFailedLoginAttempt();
    auditGuest(
      'auth.login.failed',
      { id: 'guest', name: 'زائر', role: 'student' },
      { email: form.email }
    );
    const lockAfter = getLoginLockoutRemainingMs();
    if (lockAfter > 0) {
      toast.error(`تم قفل المحاولات دقيقة واحدة بعد عدة إخفاقات. انتظر ${Math.ceil(lockAfter / 1000)} ثانية.`);
    } else {
      toast.error(error.value);
    }
  }
}
</script>

<template>
  <form class="login-form" @submit.prevent="handleSubmit" novalidate>
    <h2 class="form-title text-brand mb-xs font-ar">تسجيل الدخول</h2>
    <p class="form-subtitle text-secondary mb-xl font-ar">
      {{
        cameToStartQuiz
          ? 'سجّل دخولك أولاً لتبدأ الاختبار وتُحفظ نتيجتك، وسنعيدك إليه مباشرة.'
          : 'أهلاً بعودتك! سجّل دخولك لمتابعة رحلتك التعليمية.'
      }}
    </p>

    <div class="form-fields">
      <AppInput
        v-model="form.email"
        label="البريد الإلكتروني"
        type="email"
        placeholder="you@example.com"
        :error="errors.email"
        required
      />

      <div class="password-field">
        <AppInput
          v-model="form.password"
          label="كلمة المرور"
          :type="showPassword ? 'text' : 'password'"
          placeholder="••••••••"
          :error="errors.password"
          required
        />
        <button
          type="button"
          class="toggle-password"
          @click="showPassword = !showPassword"
          :aria-label="showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'"
        >
          <AppIcon :name="showPassword ? 'EyeOff' : 'Eye'" :size="18" />
        </button>
      </div>

      <div class="form-options">
        <label class="remember-me">
          <input v-model="form.remember" type="checkbox" />
          <span class="font-ar">تذكرني</span>
        </label>
        <RouterLink to="/forgot-password" class="forgot-link font-ar">
          نسيت كلمة المرور؟
        </RouterLink>
      </div>

      <AppButton type="submit" :loading="isLoading" block size="lg">
        تسجيل الدخول
      </AppButton>
    </div>

    <p class="form-footer font-ar">
      ليس لديك حساب؟
      <RouterLink :to="keepRedirect('/register')" class="link-accent">أنشئ حساب جديد</RouterLink>
    </p>

    <p v-if="isDev" class="dev-hint font-ar">
      تطوير: بريد السوبر أدمن الافتراضي
      <code class="dev-code">{{ SUPER_ADMIN_EMAIL }}</code>
      — تغيّر كلمة المرور في <code class="dev-code">.env</code> (
      <code class="dev-code">VITE_SUPER_ADMIN_PASSWORD</code>).
    </p>
  </form>
</template>

<style scoped>
.login-form {
  width: 100%;
  max-width: 420px;
}

.form-title {
  font-size: var(--text-h2);
}

.form-subtitle {
  font-size: var(--text-body);
}

.form-fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.password-field {
  position: relative;
}

.toggle-password {
  position: absolute;
  inset-inline-end: var(--space-sm);
  bottom: 10px;
  color: var(--text-muted);
  padding: var(--space-xxs);
  border-radius: var(--radius-sm);
  z-index: 2;
}

.toggle-password:hover {
  color: var(--text-link);
}

.form-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--text-body-sm);
}

.remember-me {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  color: var(--text-secondary);
  cursor: pointer;
}

.remember-me input {
  accent-color: var(--color-action);
}

.forgot-link {
  color: var(--text-link);
  font-weight: var(--weight-medium);
}

.forgot-link:hover {
  color: var(--text-link);
}

.form-footer {
  margin-top: var(--space-xl);
  text-align: center;
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
}

.link-accent {
  color: var(--text-link);
  font-weight: var(--weight-semibold);
  margin-inline-start: var(--space-xxs);
}

.link-accent:hover {
  color: var(--text-link);
}

.mb-xs { margin-bottom: var(--space-xs); }
.mb-xl { margin-bottom: var(--space-xl); }

.dev-hint {
  margin-top: var(--space-lg);
  font-size: var(--text-caption);
  color: var(--text-muted);
  line-height: 1.5;
  padding: var(--space-sm);
  background: var(--bg-section);
  border-radius: var(--radius-sm);
  border: 1px dashed var(--border-color);
}

.dev-code {
  font-size: var(--text-caption);
  padding: 1px var(--space-xxs);
  background: var(--bg-page);
  border-radius: var(--radius-xs);
  word-break: break-all;
}

.forgot-link { display: inline-flex; align-items: center; min-height: 32px; }
</style>
