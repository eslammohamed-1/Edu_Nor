<script setup lang="ts">
import { reactive, ref, computed } from 'vue';
import AppInput from '@/components/common/AppInput.vue';
import AppButton from '@/components/common/AppButton.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { stageLabel, trackLabel } from '@/config/educationTracks';
import type { Stage } from '@/types/course';
import type { SecondaryTrack } from '@/types/auth';
import { patchMyProfile, changeMyPassword } from '@/services/profileService';
import { getApiBase } from '@/services/http/client';

const { user, logout, isSuperAdmin, patchSessionUser } = useAuth();
const toast = useToast();

const form = reactive({
  name: user.value?.name ?? '',
  email: user.value?.email ?? '',
  phone: user.value?.phone ?? '',
  grade: user.value?.grade ?? ''
});

const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmNewPassword: ''
});

const isSaving = ref(false);
const isChangingPassword = ref(false);

const stageLine = computed(() => {
  if (!user.value?.stage) return null;
  const s = user.value.stage as Stage;
  const parts = [stageLabel(s), user.value.grade].filter(Boolean);
  if (s === 'secondary' && user.value.secondaryTrack) {
    parts.push(trackLabel(user.value.secondaryTrack as SecondaryTrack));
  }
  return parts.join(' — ');
});

async function handleSave() {
  isSaving.value = true;
  try {
    if (getApiBase()) {
      const updatedUser = await patchMyProfile({
        name: form.name.trim(),
        phone: form.phone.trim(),
        grade: form.grade.trim()
      });
      patchSessionUser(updatedUser);
    }
    toast.success('تم حفظ التغييرات');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'فشل حفظ التغييرات');
  } finally {
    isSaving.value = false;
  }
}

async function handleChangePassword() {
  if (passwordForm.newPassword !== passwordForm.confirmNewPassword) {
    toast.error('كلمة المرور الجديدة غير متطابقة');
    return;
  }
  if (passwordForm.newPassword.length < 10) {
    toast.error('كلمة المرور الجديدة يجب أن تكون 10 أحرف على الأقل');
    return;
  }
  isChangingPassword.value = true;
  try {
    await changeMyPassword({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword,
      confirmNewPassword: passwordForm.confirmNewPassword
    });
    toast.success('تم تغيير كلمة المرور بنجاح');
    passwordForm.currentPassword = '';
    passwordForm.newPassword = '';
    passwordForm.confirmNewPassword = '';
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'فشل تغيير كلمة المرور');
  } finally {
    isChangingPassword.value = false;
  }
}

async function handleLogout() {
  await logout();
}
</script>

<template>
  <div class="profile-page container">
    <div v-if="user" class="profile-grid">
      <header class="profile-head">
        <div class="avatar">
          <span class="initials font-en">
            {{ user.name.charAt(0).toUpperCase() }}
          </span>
        </div>
        <div>
          <h1 class="font-ar text-navy">{{ user.name }}</h1>
          <p class="font-en text-secondary">{{ user.email }}</p>
          <p v-if="user.phone" class="font-en text-secondary user-phone-line">{{ user.phone }}</p>
          <p v-if="stageLine" class="font-ar text-secondary text-body-sm" style="margin-top: 4px">
            {{ stageLine }}
          </p>
          <p v-if="isSuperAdmin" class="role-badge font-ar">
            <AppIcon name="Shield" :size="14" color="var(--color-gold)" />
            سوبر أدمن — صلاحيات كاملة
          </p>
        </div>
      </header>

      <div class="profile-content">
        <section class="settings-card">
          <h3 class="font-ar text-navy card-title">المعلومات الشخصية</h3>
          <form class="settings-form" @submit.prevent="handleSave">
            <AppInput v-model="form.name" label="الاسم الكامل" required />
            <AppInput v-model="form.email" label="البريد الإلكتروني" type="email" required disabled />
            <AppInput
              v-model="form.phone"
              label="رقم التليفون"
              type="tel"
              inputmode="tel"
              dir="ltr"
            />
            <AppInput v-model="form.grade" label="الصف الدراسي" />
            <div class="form-actions">
              <AppButton type="submit" :loading="isSaving">حفظ التغييرات</AppButton>
            </div>
          </form>
        </section>

        <section class="settings-card">
          <h3 class="font-ar text-navy card-title">تغيير كلمة المرور</h3>
          <form class="settings-form" @submit.prevent="handleChangePassword">
            <AppInput
              v-model="passwordForm.currentPassword"
              label="كلمة المرور الحالية"
              type="password"
              required
            />
            <AppInput
              v-model="passwordForm.newPassword"
              label="كلمة المرور الجديدة"
              type="password"
              required
            />
            <AppInput
              v-model="passwordForm.confirmNewPassword"
              label="تأكيد كلمة المرور الجديدة"
              type="password"
              required
            />
            <p class="font-ar text-secondary text-body-sm password-hint">
              يجب أن تكون 10 أحرف على الأقل وتتضمن حروف وأرقام.
            </p>
            <div class="form-actions">
              <AppButton type="submit" :loading="isChangingPassword" variant="secondary">
                <AppIcon name="Lock" :size="16" />
                <span style="margin-inline-start: 6px">تغيير كلمة المرور</span>
              </AppButton>
            </div>
          </form>
        </section>

        <section class="settings-card">
          <h3 class="font-ar text-navy card-title">الإعدادات</h3>
          <div class="danger-row">
            <div>
              <h4 class="font-ar">تسجيل الخروج</h4>
              <p class="font-ar text-secondary">أغلق جلستك الحالية على هذا الجهاز.</p>
            </div>
            <AppButton variant="danger" @click="handleLogout">
              <AppIcon name="LogOut" :size="16" />
              <span style="margin-inline-start: 6px">تسجيل الخروج</span>
            </AppButton>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.profile-page {
  padding: var(--space-2xl) var(--space-md) var(--space-4xl);
}

.profile-grid {
  max-width: 720px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
}

.profile-head {
  display: flex;
  align-items: center;
  gap: var(--space-lg);
  padding: var(--space-xl);
  background: linear-gradient(135deg, var(--bg-section), var(--bg-page));
  border-radius: var(--radius-xl);
  border: 1px solid var(--border-color);
}

.avatar {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-full);
  background: var(--gradient-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-white);
  font-size: 2rem;
  font-weight: var(--weight-bold);
  border: 3px solid var(--color-gold);
  flex-shrink: 0;
}

.profile-head h1 {
  font-size: var(--text-h2);
  margin-bottom: 2px;
}

.user-phone-line {
  margin-top: 2px;
  direction: ltr;
  unicode-bidi: embed;
  font-size: var(--text-body-sm);
}

.role-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xxs);
  margin-top: var(--space-sm);
  font-size: var(--text-caption);
  font-weight: var(--weight-semibold);
  color: var(--color-navy);
  background: rgba(244, 168, 37, 0.12);
  padding: var(--space-xxs) var(--space-sm);
  border-radius: var(--radius-full);
}

.profile-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.settings-card {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xl);
  padding: var(--space-xl);
}

.card-title {
  font-size: var(--text-h3);
  margin-bottom: var(--space-md);
  padding-bottom: var(--space-sm);
  border-bottom: 1px solid var(--border-color);
}

.settings-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-xs);
}

.password-hint {
  margin-top: calc(-1 * var(--space-xs));
}

.danger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
}

.danger-row h4 {
  font-size: var(--text-body);
  color: var(--color-navy);
  font-weight: var(--weight-semibold);
}

.danger-row p {
  font-size: var(--text-caption);
  margin-top: 2px;
}
</style>
