<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { useAdminSettingsStore } from '@/stores/admin/adminSettings';
import { useAdminSessionsStore } from '@/stores/admin/adminSessions';
import { getApiBase } from '@/services/http/client';
import {
  disableTwoFactor,
  enableTwoFactor,
  fetchTwoFactorStatus,
  setupTwoFactor,
  type TwoFactorSetupPayload
} from '@/services/authService';
import { audit } from '@/lib/audit';
import DataTable from '@/components/admin/shared/DataTable.vue';
import type { Column } from '@/components/admin/shared/DataTable.vue';
import type { AdminSessionRow } from '@/types/adminSession';
import { useToast } from '@/composables/useToast';

const settingsStore = useAdminSettingsStore();
const sessionsStore = useAdminSessionsStore();
const toast = useToast();

const hasRemoteApi = computed(() => Boolean(getApiBase()));
const policy = computed(() => settingsStore.settings.security.passwordPolicy);

// Real 2FA state
const tfaLoading = ref(false);
const tfaEnabled = ref(false);
const recoveryRemaining = ref(0);
const tfaStep = ref<'idle' | 'setup' | 'recovery' | 'disable'>('idle');
const setupData = ref<TwoFactorSetupPayload | null>(null);
const tfaCode = ref('');
const disablePassword = ref('');
const recoveryCodes = ref<string[]>([]);

async function loadTwoFactorStatus() {
  if (!hasRemoteApi.value) return;
  tfaLoading.value = true;
  try {
    const st = await fetchTwoFactorStatus();
    tfaEnabled.value = st.enabled;
    recoveryRemaining.value = st.recoveryCodesRemaining;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر جلب حالة التحقق بخطوتين');
  } finally {
    tfaLoading.value = false;
  }
}

onMounted(() => {
  void loadTwoFactorStatus();
  if (hasRemoteApi.value) {
    void sessionsStore.fetchSessions();
  }
});

function savePasswordPolicy() {
  settingsStore.update('security', {
    passwordPolicy: { ...policy.value },
    twoFactorEnabled: tfaEnabled.value
  });
  toast.success('تم حفظ سياسة كلمة المرور');
}

function resetPasswordPolicy() {
  settingsStore.reset('security');
  toast.success('تمت استعادة الإعدادات الافتراضية للأمان');
}

async function start2FASetup() {
  if (!hasRemoteApi.value) {
    toast.error('تفعيل التحقق بخطوتين يتطلب الاتصال بالخادم');
    return;
  }
  tfaLoading.value = true;
  try {
    setupData.value = await setupTwoFactor();
    tfaCode.value = '';
    tfaStep.value = 'setup';
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر بدء إعداد التحقق بخطوتين');
  } finally {
    tfaLoading.value = false;
  }
}

async function confirm2FAEnable() {
  if (!tfaCode.value.trim()) {
    toast.error('أدخل رمز التحقق المكوّن من 6 أرقام');
    return;
  }
  tfaLoading.value = true;
  try {
    const res = await enableTwoFactor(tfaCode.value);
    tfaEnabled.value = true;
    recoveryCodes.value = res.recoveryCodes;
    recoveryRemaining.value = res.recoveryCodes.length;
    setupData.value = null;
    tfaCode.value = '';
    tfaStep.value = 'recovery';
    settingsStore.update('security', {
      ...settingsStore.settings.security,
      twoFactorEnabled: true
    });
    audit('security.2fa.enabled', { type: 'security', id: '2fa' });
    toast.success('تم تفعيل التحقق بخطوتين بنجاح');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'رمز التحقق غير صحيح');
  } finally {
    tfaLoading.value = false;
  }
}

async function confirm2FADisable() {
  if (!disablePassword.value) {
    toast.error('أدخل كلمة المرور الحالية لإيقاف التحقق بخطوتين');
    return;
  }
  tfaLoading.value = true;
  try {
    await disableTwoFactor(disablePassword.value);
    tfaEnabled.value = false;
    recoveryRemaining.value = 0;
    recoveryCodes.value = [];
    disablePassword.value = '';
    tfaStep.value = 'idle';
    settingsStore.update('security', {
      ...settingsStore.settings.security,
      twoFactorEnabled: false
    });
    audit('security.2fa.disabled', { type: 'security', id: '2fa' });
    toast.success('تم إيقاف التحقق بخطوتين');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'كلمة المرور غير صحيحة');
  } finally {
    tfaLoading.value = false;
  }
}

function cancel2FAFlow() {
  tfaStep.value = 'idle';
  tfaCode.value = '';
  disablePassword.value = '';
  setupData.value = null;
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`تم نسخ ${label}`);
  } catch {
    toast.error('تعذّر النسخ تلقائياً، انسخه يدوياً');
  }
}

function formatSeen(iso: string) {
  return new Date(iso).toLocaleString('ar-EG');
}

async function revokeSession(id: string) {
  const ok = await sessionsStore.revoke(id);
  if (!ok) toast.error('لا يمكن إنهاء الجلسة الحالية من هنا');
  else {
    audit('security.session.revoked', { type: 'session', id });
    toast.success('تم إنهاء الجلسة');
  }
}

const sessionColumns: Column<AdminSessionRow>[] = [
  { key: 'deviceLabel', label: 'الجهاز' },
  { key: 'ip', label: 'IP' },
  { key: 'lastSeen', label: 'آخر نشاط' }
];
</script>

<template>
  <div class="admin-security">
    <div class="page-header">
      <div>
        <h2 class="font-ar">الأمان والجلسات</h2>
        <p class="page-sub font-ar">سياسة كلمات المرور، التحقق بخطوتين (TOTP حقيقي)، وإدارة الجلسات النشطة.</p>
      </div>
    </div>

    <div class="panel">
      <h3 class="panel-title font-ar">
        <AppIcon name="KeyRound" :size="18" /> سياسة كلمة المرور
      </h3>
      <p class="panel-desc font-ar">
        تُطبَّق على التسجيل، تسجيل الدخول، وإنشاء المستخدمين من لوحة الإدارة.
      </p>
      <div class="fields-grid">
        <div class="field-row">
          <label class="field-label font-ar">الحد الأدنى للطول</label>
          <input v-model.number="policy.minLength" type="number" min="6" max="128" class="field-input font-en" />
        </div>
        <label class="check-row font-ar">
          <input type="checkbox" v-model="policy.requireUppercase" />
          يتطلب حرفاً إنجليزياً كبيراً
        </label>
        <label class="check-row font-ar">
          <input type="checkbox" v-model="policy.requireNumber" />
          يتطلب رقماً واحداً على الأقل
        </label>
        <label class="check-row font-ar">
          <input type="checkbox" v-model="policy.requireSymbol" />
          يتطلب رمزاً خاصاً
        </label>
        <div class="field-row">
          <label class="field-label font-ar">مدة الصلاحية (أيام، 0 = بدون انتهاء)</label>
          <input v-model.number="policy.maxAgeDays" type="number" min="0" max="365" class="field-input font-en" />
        </div>
      </div>
      <div class="panel-actions">
        <button type="button" class="btn btn-ghost font-ar" @click="resetPasswordPolicy">استعادة افتراضي</button>
        <button type="button" class="btn btn-primary font-ar" @click="savePasswordPolicy">حفظ السياسة</button>
      </div>
    </div>

    <div class="panel">
      <h3 class="panel-title font-ar">
        <AppIcon name="ShieldCheck" :size="18" /> التحقق بخطوتين (TOTP)
      </h3>
      <p class="panel-desc font-ar">
        احمِ حساب السوبر أدمن باستخدام تطبيق المصادقة (Google Authenticator / Authy) مع 10 رموز استرداد للطوارئ.
      </p>

      <div v-if="!hasRemoteApi" class="offline-note font-ar">
        <AppIcon name="AlertTriangle" :size="16" />
        إدارة التحقق بخطوتين تتطلب الاتصال بالخادم (`VITE_API_BASE_URL`).
      </div>

      <div v-else-if="tfaStep === 'recovery'" class="recovery-box">
        <div class="recovery-warn font-ar">
          <AppIcon name="AlertTriangle" :size="18" />
          <strong>احفظ رموز الاسترداد هذه الآن!</strong> لن تظهر مرة أخرى بعد مغادرة الصفحة.
        </div>
        <div class="recovery-grid font-en" dir="ltr">
          <code v-for="code in recoveryCodes" :key="code" class="recovery-code">{{ code }}</code>
        </div>
        <div class="panel-actions">
          <button
            type="button"
            class="btn btn-outline font-ar"
            @click="copyText(recoveryCodes.join('\n'), 'جميع رموز الاسترداد')"
          >
            <AppIcon name="Copy" :size="14" /> نسخ جميع الرموز
          </button>
          <button type="button" class="btn btn-primary font-ar" @click="tfaStep = 'idle'">
            تم الحفظ، إغلاق
          </button>
        </div>
      </div>

      <div v-else-if="tfaEnabled && tfaStep === 'disable'" class="tfa-disable-box">
        <p class="panel-desc font-ar">لإيقاف التحقق بخطوتين، أدخل كلمة المرور الحالية لحساب السوبر أدمن:</p>
        <div class="field-row">
          <label class="field-label font-ar">كلمة المرور الحالية</label>
          <input v-model="disablePassword" type="password" class="field-input" autocomplete="current-password" />
        </div>
        <div class="panel-actions">
          <button type="button" class="btn btn-ghost font-ar" :disabled="tfaLoading" @click="cancel2FAFlow">إلغاء</button>
          <button type="button" class="btn btn-danger font-ar" :disabled="tfaLoading" @click="confirm2FADisable">
            تأكيد الإيقاف
          </button>
        </div>
      </div>

      <div v-else-if="tfaEnabled" class="tfa-on font-ar">
        <AppIcon name="CheckCircle2" :size="18" color="var(--color-success)" />
        <span>
          التحقق بخطوتين مفعّل على الخادم — رموز الاسترداد المتبقية:
          <strong class="font-en">{{ recoveryRemaining }}</strong>
        </span>
        <button type="button" class="btn btn-outline font-ar" @click="tfaStep = 'disable'">إيقاف</button>
      </div>

      <div v-else-if="tfaStep === 'setup' && setupData" class="tfa-setup">
        <div class="qr-box">
          <img :src="setupData.qrDataUrl" alt="رمز QR للتحقق بخطوتين" class="qr-img" />
        </div>
        <div class="tfa-form">
          <p class="panel-desc font-ar">1. امسح رمز QR بتطبيق المصادقة أو أدخل المفتاح السري يدوياً:</p>
          <div class="secret-row">
            <code class="secret-code font-en" dir="ltr">{{ setupData.secret }}</code>
            <button
              type="button"
              class="btn btn-ghost font-ar"
              @click="copyText(setupData.secret, 'المفتاح السري')"
            >
              <AppIcon name="Copy" :size="14" /> نسخ
            </button>
          </div>
          <label class="field-label font-ar">2. أدخل الرمز المكوّن من 6 أرقام للتأكيد:</label>
          <input
            v-model="tfaCode"
            class="field-input font-en"
            maxlength="6"
            inputmode="numeric"
            placeholder="123456"
            autocomplete="one-time-code"
          />
          <div class="panel-actions">
            <button type="button" class="btn btn-ghost font-ar" :disabled="tfaLoading" @click="cancel2FAFlow">إلغاء</button>
            <button type="button" class="btn btn-primary font-ar" :disabled="tfaLoading" @click="confirm2FAEnable">
              تحقق وتفعيل
            </button>
          </div>
        </div>
      </div>

      <div v-else>
        <button type="button" class="btn btn-primary font-ar" :disabled="tfaLoading" @click="start2FASetup">
          بدء تفعيل التحقق بخطوتين
        </button>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head-row">
        <h3 class="panel-title font-ar">
          <AppIcon name="MonitorSmartphone" :size="18" /> الجلسات النشطة
        </h3>
        <button type="button" class="btn btn-ghost font-ar" @click="sessionsStore.refreshMockDevices">
          <AppIcon name="RefreshCw" :size="14" /> تحديث القائمة
        </button>
      </div>
      <p class="panel-desc font-ar">
        {{ sessionsStore.activeCount }} جلسة مسجّلة
        <span v-if="hasRemoteApi">(بيانات حيّة من قاعدة البيانات).</span>
        <span v-else>(بيانات تجريبية محلية لعدم الاتصال بالخادم).</span>
      </p>

      <DataTable
        :columns="(sessionColumns as unknown as Column<Record<string, unknown>>[])"
        :rows="(sessionsStore.sessions as unknown as Record<string, unknown>[])"
        :page-size="10"
        empty-text="لا توجد جلسات"
      >
        <template #cell-deviceLabel="{ row }">
          <span class="font-ar">{{ (row as unknown as AdminSessionRow).deviceLabel }}</span>
        </template>
        <template #cell-ip="{ row }">
          <span class="font-en">{{ (row as unknown as AdminSessionRow).ip }}</span>
        </template>
        <template #cell-lastSeen="{ row }">
          <span class="font-ar">{{ formatSeen((row as unknown as AdminSessionRow).lastSeen) }}</span>
        </template>
        <template #actions="{ row }">
          <button
            type="button"
            class="link-danger font-ar"
            :disabled="!!(row as unknown as AdminSessionRow).current"
            @click="revokeSession((row as unknown as AdminSessionRow).id)"
          >
            إنهاء
          </button>
        </template>
      </DataTable>
    </div>

    <div class="doc-card font-ar">
      <AppIcon name="BookOpen" :size="16" />
      <div>
        <p class="doc-title">ماذا يُسجَّل في التدقيق؟</p>
        <p class="doc-body">
          عمليات المستخدمين والمحتوى والاختبارات وبنك الأسئلة والإعدادات، إضافة إلى محاولات تسجيل الدخول الفاشلة وتغييرات الأمان.
          راجع
          <RouterLink to="/admin/audit">سجل التدقيق</RouterLink>
          و
          <RouterLink to="/admin/settings">الإعدادات العامة</RouterLink>.
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-security {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}
.page-header h2 {
  font-size: var(--text-h2);
  color: var(--text-primary);
}
.page-sub {
  color: var(--text-muted);
  font-size: var(--text-body-sm);
  margin-top: var(--space-xxs);
}

.panel {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-color);
  padding: var(--space-xl);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}
.panel-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
}
.panel-title {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-h4);
  color: var(--text-primary);
}
.panel-desc {
  font-size: var(--text-body-sm);
  color: var(--text-muted);
  line-height: 1.5;
}
.offline-note {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-md);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-warning) 12%, transparent);
  color: var(--text-primary);
  font-size: var(--text-body-sm);
}

.fields-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}
.field-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 280px;
}
.field-label {
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--text-secondary);
}
.field-input {
  padding: var(--space-xs) var(--space-sm);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background-color: var(--bg-input);
  color: var(--text-primary);
}
.check-row {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
  color: var(--text-primary);
  cursor: pointer;
}

.panel-actions {
  display: flex;
  gap: var(--space-sm);
  justify-content: flex-end;
  flex-wrap: wrap;
  margin-top: var(--space-sm);
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: var(--space-xs) var(--space-md);
  border-radius: var(--radius-full);
  border: none;
  cursor: pointer;
  font-size: var(--text-body-sm);
  font-weight: 600;
}
.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.btn-primary {
  background: var(--color-action);
  color: var(--color-on-action);
}
.btn-danger {
  background: var(--color-error-strong);
  color: #fff;
}
.btn-ghost {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}
.btn-outline {
  background: none;
  border: 1.5px solid var(--border-color);
  color: var(--text-secondary);
}

.tfa-on {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  flex-wrap: wrap;
  padding: var(--space-md);
  background: var(--bg-section);
  border-radius: var(--radius-md);
}
.tfa-setup {
  display: flex;
  gap: var(--space-xl);
  flex-wrap: wrap;
  align-items: flex-start;
}
.qr-box {
  padding: var(--space-xs);
  background: #fff;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
}
.qr-img {
  width: 180px;
  height: 180px;
  display: block;
}
.tfa-form {
  flex: 1;
  min-width: 240px;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}
.secret-row {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  flex-wrap: wrap;
}
.secret-code {
  padding: 6px var(--space-sm);
  border-radius: var(--radius-sm);
  background: var(--bg-section);
  border: 1px solid var(--border-color);
  font-size: var(--text-body-sm);
  letter-spacing: 0.08em;
}
.recovery-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding: var(--space-lg);
  border-radius: var(--radius-md);
  border: 1px solid color-mix(in srgb, var(--color-warning) 45%, transparent);
  background: color-mix(in srgb, var(--color-warning) 8%, transparent);
}
.recovery-warn {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
  color: var(--text-primary);
}
.recovery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: var(--space-xs);
}
.recovery-code {
  text-align: center;
  padding: 6px var(--space-xs);
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  font-weight: 600;
}
.tfa-disable-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.link-danger {
  background: none;
  border: none;
  color: var(--text-error);
  cursor: pointer;
  font-size: var(--text-caption);
  font-weight: 600;
}
.link-danger:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.doc-card {
  display: flex;
  gap: var(--space-sm);
  padding: var(--space-lg);
  background: var(--bg-section);
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-color);
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
  line-height: 1.6;
}
.doc-title {
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: var(--space-xxs);
}
.doc-card a {
  color: var(--text-brand);
  font-weight: 600;
}
</style>
