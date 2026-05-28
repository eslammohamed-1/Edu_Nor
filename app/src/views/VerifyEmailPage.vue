<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { apiFetch } from '@/services/http/client';
import AppIcon from '@/components/common/AppIcon.vue';
import AppButton from '@/components/common/AppButton.vue';
import { useAuth } from '@/composables/useAuth';

const route = useRoute();
const router = useRouter();
const { user, refreshSession } = useAuth();

const loading = ref(true);
const success = ref(false);
const error = ref('');

onMounted(async () => {
  const token = route.query.token as string;
  if (!token) {
    error.value = 'رابط غير صالح. مفقود رمز التأكيد.';
    loading.value = false;
    return;
  }

  try {
    const res = await apiFetch('/api/v1/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });

    if (res.ok) {
      success.value = true;
      if (user.value) {
        await refreshSession(); // Update local user state
      }
    } else {
      const data = await res.json();
      error.value = data.error || 'حدث خطأ أثناء التأكيد.';
    }
  } catch (err) {
    error.value = 'تعذر الاتصال بالخادم.';
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="verify-page container animate-fade-in">
    <div class="verify-card">
      <div v-if="loading" class="state font-ar text-secondary">
        <AppIcon name="Loader2" :size="48" class="spin mb-md mx-auto" />
        <p>جاري التحقق من الرمز...</p>
      </div>

      <div v-else-if="success" class="state state--success font-ar">
        <div class="icon-circle success-bg mx-auto mb-md">
          <AppIcon name="CheckCircle" :size="32" color="var(--color-success)" />
        </div>
        <h1 class="mb-sm text-navy">تم تأكيد الحساب بنجاح!</h1>
        <p class="text-secondary mb-lg">شكراً لك، بريدك الإلكتروني الآن موثق.</p>
        <AppButton @click="router.push('/dashboard')">الذهاب للوحة التحكم</AppButton>
      </div>

      <div v-else class="state state--err font-ar">
        <div class="icon-circle err-bg mx-auto mb-md">
          <AppIcon name="XCircle" :size="32" color="var(--color-danger)" />
        </div>
        <h1 class="mb-sm text-navy">فشل التأكيد</h1>
        <p class="text-secondary mb-lg">{{ error }}</p>
        <AppButton variant="secondary" @click="router.push('/dashboard')">العودة للرئيسية</AppButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
.verify-page {
  min-height: calc(100vh - 200px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-xl) 0;
}

.verify-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
  padding: var(--space-2xl);
  max-width: 480px;
  width: 100%;
  text-align: center;
  box-shadow: 0 4px 20px rgba(0,0,0,0.05);
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.icon-circle {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.success-bg {
  background-color: color-mix(in srgb, var(--color-success) 15%, transparent);
}

.err-bg {
  background-color: color-mix(in srgb, var(--color-danger) 15%, transparent);
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  100% { transform: rotate(360deg); }
}

.mb-sm { margin-bottom: var(--space-sm); }
.mb-md { margin-bottom: var(--space-md); }
.mb-lg { margin-bottom: var(--space-lg); }
.mx-auto { margin-inline: auto; }
</style>
