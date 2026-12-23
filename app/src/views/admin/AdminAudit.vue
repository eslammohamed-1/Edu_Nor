<script setup lang="ts">
import { ref, computed } from 'vue';
import { useAdminAuditStore } from '@/stores/admin/adminAudit';
import DataTable from '@/components/admin/shared/DataTable.vue';
import FilterBar from '@/components/admin/shared/FilterBar.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { toCSV, downloadCSV } from '@/lib/csv';
import type { Column } from '@/components/admin/shared/DataTable.vue';
import type { AuditEntry } from '@/stores/admin/adminAudit';

const store = useAdminAuditStore();
const searchQ = ref('');
const filters = ref<Record<string, string>>({});

const filtered = computed(() => {
  let list = store.logs;
  if (searchQ.value) {
    const q = searchQ.value.toLowerCase();
    list = list.filter(l =>
      l.action.toLowerCase().includes(q) ||
      l.actor.name.toLowerCase().includes(q) ||
      l.target?.label?.toLowerCase().includes(q)
    );
  }
  if (filters.value.actor) {
    list = list.filter(l => l.actor.id === filters.value.actor);
  }
  return list;
});

const columns: Column<AuditEntry>[] = [
  { key: 'createdAt', label: 'الوقت', sortable: true },
  { key: 'actor', label: 'المنفّذ' },
  { key: 'action', label: 'الفعل', sortable: true },
  { key: 'category', label: 'التصنيف', sortable: true },
  { key: 'severity', label: 'الخطورة', sortable: true },
  { key: 'target', label: 'الهدف' },
  { key: 'ip', label: 'IP' },
  { key: 'userAgent', label: 'الجهاز' }
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('ar-EG');
}

function summarizeUa(ua?: string): string {
  if (!ua) return '—';
  return ua.length > 48 ? ua.slice(0, 48) + '…' : ua;
}

function targetSummary(entry: AuditEntry): string {
  const t = entry.target;
  if (!t) return '—';
  if (t.type === 'http' && t.path) {
    return `${t.method ?? ''} ${t.path}`.trim();
  }
  return t.label || t.id || '—';
}

function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    'user.create': 'إنشاء مستخدم',
    'user.update': 'تعديل مستخدم',
    'user.delete': 'حذف مستخدم',
    'user.ban': 'حظر مستخدم',
    'user.unban': 'رفع الحظر',
    'user.roleChange': 'تغيير الدور',
    'user.resetPassword': 'إعادة تعيين كلمة المرور',
    'course.create': 'إنشاء كورس',
    'course.publish': 'نشر كورس',
    'lesson.create': 'إنشاء درس',
    'quiz.create': 'إنشاء اختبار',
    'settings.update': 'تحديث الإعدادات',
    'settings.reset': 'إعادة تعيين الإعدادات',
    'settings.active_grades.update': 'تحديث الصفوف المفعّلة',
    'question_bank.create': 'إضافة سؤال لبنك الأسئلة',
    'question_bank.update': 'تعديل سؤال في بنك الأسئلة',
    'question_bank.delete': 'حذف سؤال من بنك الأسئلة',
    'question_bank.status_change': 'تغيير حالة سؤال',
    'question_bank.bulk_status': 'تحديث جماعي لحالة الأسئلة',
    'question_bank.bulk_import': 'استيراد جماعي لبنك الأسئلة',
    'subscription.redeem_code': 'تفعيل كود اشتراك',
    'subscriptions.config.update': 'تحديث إعدادات الدفع والحد المجاني',
    'subscriptions.plan.create': 'إنشاء باقة اشتراك',
    'subscriptions.plan.update': 'تعديل باقة اشتراك',
    'subscriptions.plan.delete': 'حذف باقة اشتراك',
    'subscriptions.codes.generate': 'توليد أكواد تفعيل',
    'subscriptions.order.approve': 'اعتماد طلب دفع وتفعيل الاشتراك',
    'subscriptions.order.reject': 'رفض طلب دفع',
    'subscriptions.manual_grant': 'منح اشتراك يدوي',
    'auth.login.failed': 'فشل تسجيل الدخول',
    'security.2fa.enabled': 'تفعيل التحقق بخطوتين',
    'security.2fa.disabled': 'إيقاف التحقق بخطوتين',
    'security.session.revoked': 'إنهاء جلسة',
    'impersonate.start': 'بدء التشخيص',
    'impersonate.stop': 'إيقاف التشخيص',
  };
  return labels[action] || action;
}

function exportAudit() {
  const rows = filtered.value.map(l => ({
    time: l.createdAt,
    actor: l.actor.name,
    role: l.actor.role,
    action: l.action,
    target: l.target?.label || '',
    ip: l.ip || '',
    userAgent: l.userAgent || ''
  }));
  downloadCSV(`audit-${new Date().toISOString().slice(0, 10)}.csv`,
    toCSV(rows as Record<string, unknown>[], ['time', 'actor', 'role', 'action', 'target', 'ip', 'userAgent']));
}
</script>

<template>
  <div class="admin-audit">
    <div class="page-header">
      <div>
        <h2 class="font-ar">سجل التدقيق</h2>
        <p class="page-sub font-ar">{{ store.logs.length }} إجراء مسجّل</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-outline font-ar" @click="exportAudit">
          <AppIcon name="Download" :size="14" /> تصدير CSV
        </button>
      </div>
    </div>

    <!-- Info card -->
    <div class="info-card font-ar">
      <AppIcon name="ShieldCheck" :size="16" color="var(--color-info)" />
      <p>سجل التدقيق محمي وغير قابل للمسح أو التعديل لضمان النزاهة الأمنية. يُحتفظ بآخر 1000 إجراء للعرض.</p>
    </div>

    <div class="table-card">
      <FilterBar
        v-model="searchQ"
        placeholder="بحث بالفعل أو المنفّذ..."
      />

      <DataTable
        :columns="(columns as unknown as Column<Record<string, unknown>>[])"
        :rows="(filtered as unknown as Record<string, unknown>[])"
        :page-size="15"
        empty-text="لا توجد سجلات"
      >
        <template #cell-createdAt="{ row }">
          <span class="font-ar time-cell">{{ formatDate((row as unknown as AuditEntry).createdAt) }}</span>
        </template>
        <template #cell-actor="{ row }">
          <div class="actor-cell">
            <div class="actor-avatar font-ar">{{ (row as unknown as AuditEntry).actor?.name?.slice(0, 1) }}</div>
            <span class="font-ar">{{ (row as unknown as AuditEntry).actor?.name }}</span>
          </div>
        </template>
        <template #cell-action="{ row }">
          <span class="action-tag font-ar">{{ actionLabel((row as unknown as AuditEntry).action) }}</span>
        </template>
        <template #cell-category="{ row }">
          <span class="font-ar muted">{{ (row as unknown as AuditEntry).category || '—' }}</span>
        </template>
        <template #cell-severity="{ row }">
          <span class="font-ar muted">{{ (row as unknown as AuditEntry).severity || '—' }}</span>
        </template>
        <template #cell-target="{ row }">
          <span class="font-ar target-cell">{{ targetSummary(row as unknown as AuditEntry) }}</span>
        </template>
        <template #cell-ip="{ row }">
          <span class="font-en ip-cell">{{ (row as unknown as AuditEntry).ip || '—' }}</span>
        </template>
        <template #cell-userAgent="{ row }">
          <span class="font-en ua-cell" :title="(row as unknown as AuditEntry).userAgent || ''">
            {{ summarizeUa((row as unknown as AuditEntry).userAgent) }}
          </span>
        </template>
        <template #actions>
          <!-- no row actions for immutable audit log -->
          <span></span>
        </template>
      </DataTable>
    </div>
  </div>
</template>

<style scoped>
.admin-audit { display: flex; flex-direction: column; gap: var(--space-lg); }
.page-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: var(--space-md); }
.page-header h2 { font-size: var(--text-h2); color: var(--text-primary); }
.page-sub { color: var(--text-muted); font-size: var(--text-body-sm); }
.header-actions { display: flex; gap: var(--space-sm); flex-wrap: wrap; }

.info-card { display: flex; align-items: flex-start; gap: var(--space-sm); padding: var(--space-md) var(--space-lg); background: var(--tint-info); border-radius: var(--radius-md); border: 1px solid #90caf9; font-size: var(--text-body-sm); color: var(--text-info); }
.table-card { background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); overflow: hidden; }

.btn { display: inline-flex; align-items: center; gap: 6px; padding: var(--space-xs) 20px; border-radius: var(--radius-full); border: none; cursor: pointer; font-size: var(--text-body-sm); font-weight: 600; transition: all var(--duration-fast); }
.btn-outline { background: none; border: 1.5px solid var(--border-color); color: var(--text-secondary); }
.btn-outline:hover { border-color: var(--color-selected); color: var(--text-link); }
.btn-danger { background: var(--color-error-strong); color: var(--color-on-action); }
.btn-danger:hover { filter: brightness(1.1); }

.time-cell { font-size: var(--text-caption); color: var(--text-muted); }
.actor-cell { display: flex; align-items: center; gap: var(--space-xs); }
.actor-avatar { width: 28px; height: 28px; border-radius: 50%; background: var(--gradient-brand); color: var(--color-on-action); display: flex; align-items: center; justify-content: center; font-size: var(--text-caption); font-weight: 700; flex-shrink: 0; }
.action-tag { font-size: var(--text-caption); background: var(--bg-section); padding: var(--space-xxs) var(--space-xs); border-radius: var(--radius-sm); color: var(--text-secondary); }
.target-cell { font-size: var(--text-caption); color: var(--text-primary); max-width: min(420px, 40vw); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; }
.ip-cell { font-size: var(--text-caption); color: var(--text-muted); }
.ua-cell { font-size: var(--text-caption); color: var(--text-muted); max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; vertical-align: middle; }
.muted { color: var(--text-muted); font-size: var(--text-caption); }
</style>
