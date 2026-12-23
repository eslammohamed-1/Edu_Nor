<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast } from '@/composables/useToast';
import { getApiBase } from '@/services/http/client';
import {
  approveAdminPaymentOrder,
  deleteAdminPlan,
  fetchAdminPaymentOrders,
  fetchAdminPlans,
  fetchAdminRedeemCodes,
  fetchAdminSubscriptionConfig,
  generateAdminRedeemCodes,
  rejectAdminPaymentOrder,
  saveAdminPlan,
  saveAdminSubscriptionConfig,
  toggleAdminRedeemCode,
  type AdminPaymentOrderItem,
  type AdminRedeemCodeItem,
  type PaymentOrderStatus,
  type PaywallAdminConfig,
  type SubscriptionPlanItem
} from '@/services/subscriptionService';
import { GRADES_BY_STAGE, STAGE_OPTIONS } from '@/config/educationTracks';
import { downloadCSV, toCSV } from '@/lib/csv';
import AppIcon from '@/components/common/AppIcon.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppButton from '@/components/common/AppButton.vue';
import AppModal from '@/components/common/AppModal.vue';
import ConfirmDialog from '@/components/admin/shared/ConfirmDialog.vue';
import type { Stage } from '@/types/course';

const toast = useToast();
const hasRemoteApi = computed(() => Boolean(getApiBase()));
const activeTab = ref<'config' | 'plans' | 'codes' | 'orders'>('config');

// Config
const config = reactive<PaywallAdminConfig>({
  enabled: true,
  freeDailyQuestionLimit: 15,
  allowFreePreviewAlways: true,
  vodafoneCashWallet: '',
  vodafoneCashInstructions: ''
});
const paymobConfigured = ref(false);
const paymobHmacConfigured = ref(false);
const configSaving = ref(false);

// Plans
const plans = ref<SubscriptionPlanItem[]>([]);
const planModalOpen = ref(false);
const editingPlanId = ref<string | null>(null);
const planSaving = ref(false);
const planForm = reactive({
  code: '',
  name: '',
  description: '',
  priceEgp: 150,
  durationDays: 30,
  stage: '' as '' | Stage,
  grade: '',
  featuresText: '',
  active: true,
  sortOrder: 0
});
const deletePlanDialog = reactive({ open: false, id: '', name: '' });

// Codes
const codes = ref<AdminRedeemCodeItem[]>([]);
const lastGeneratedCodes = ref<string[]>([]);
const codeBusy = ref(false);
const genForm = reactive({
  planId: '',
  count: 20,
  prefix: 'EDN',
  batchLabel: '',
  maxUses: 1
});

// Orders
const orders = ref<AdminPaymentOrderItem[]>([]);
const orderStatusFilter = ref<'' | PaymentOrderStatus>('pending');
const orderBusyId = ref<string | null>(null);

const planGrades = computed(() =>
  planForm.stage ? GRADES_BY_STAGE[planForm.stage] : []
);

async function loadAll() {
  if (!hasRemoteApi.value) return;
  try {
    const [cfgRes, planList, codeList, orderList] = await Promise.all([
      fetchAdminSubscriptionConfig(),
      fetchAdminPlans(),
      fetchAdminRedeemCodes(),
      fetchAdminPaymentOrders(orderStatusFilter.value || undefined)
    ]);
    Object.assign(config, cfgRes.config);
    paymobConfigured.value = cfgRes.paymobConfigured;
    paymobHmacConfigured.value = cfgRes.paymobHmacConfigured;
    plans.value = planList;
    if (!genForm.planId && planList.length > 0) genForm.planId = planList[0]!.id;
    codes.value = codeList;
    orders.value = orderList;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحميل بيانات الاشتراكات');
  }
}

watch(orderStatusFilter, async () => {
  if (!hasRemoteApi.value) return;
  orders.value = await fetchAdminPaymentOrders(orderStatusFilter.value || undefined);
});

async function handleSaveConfig() {
  configSaving.value = true;
  try {
    const saved = await saveAdminSubscriptionConfig({ ...config });
    Object.assign(config, saved);
    toast.success('تم حفظ إعدادات الدفع والحد المجاني');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات');
  } finally {
    configSaving.value = false;
  }
}

function openCreatePlan() {
  editingPlanId.value = null;
  planForm.code = '';
  planForm.name = '';
  planForm.description = '';
  planForm.priceEgp = 150;
  planForm.durationDays = 30;
  planForm.stage = '';
  planForm.grade = '';
  planForm.featuresText = 'حل غير محدود للأسئلة\nبنك الأخطاء والمراجعة\nتحليل نقاط الضعف';
  planForm.active = true;
  planForm.sortOrder = plans.value.length + 1;
  planModalOpen.value = true;
}

function openEditPlan(plan: SubscriptionPlanItem) {
  editingPlanId.value = plan.id;
  planForm.code = plan.code;
  planForm.name = plan.name;
  planForm.description = plan.description;
  planForm.priceEgp = plan.priceEgp;
  planForm.durationDays = plan.durationDays;
  planForm.stage = plan.stage ?? '';
  planForm.grade = plan.grade ?? '';
  planForm.featuresText = plan.features.join('\n');
  planForm.active = plan.active;
  planForm.sortOrder = plan.sortOrder;
  planModalOpen.value = true;
}

async function handleSavePlan() {
  planSaving.value = true;
  try {
    const features = planForm.featuresText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    await saveAdminPlan(
      {
        code: planForm.code.trim(),
        name: planForm.name.trim(),
        description: planForm.description.trim(),
        priceEgp: planForm.priceEgp,
        durationDays: planForm.durationDays,
        stage: planForm.stage || null,
        grade: planForm.grade || null,
        features,
        active: planForm.active,
        sortOrder: planForm.sortOrder
      },
      editingPlanId.value ?? undefined
    );
    toast.success(editingPlanId.value ? 'تم تحديث الباقة' : 'تم إنشاء الباقة');
    planModalOpen.value = false;
    plans.value = await fetchAdminPlans();
    if (!genForm.planId && plans.value.length > 0) genForm.planId = plans.value[0]!.id;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر حفظ الباقة');
  } finally {
    planSaving.value = false;
  }
}

async function confirmDeletePlan() {
  try {
    await deleteAdminPlan(deletePlanDialog.id);
    toast.success('تم حذف الباقة');
    deletePlanDialog.open = false;
    plans.value = await fetchAdminPlans();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر حذف الباقة');
  }
}

async function handleGenerateCodes() {
  if (!genForm.planId) {
    toast.error('اختر باقة أولاً');
    return;
  }
  codeBusy.value = true;
  try {
    const res = await generateAdminRedeemCodes({
      planId: genForm.planId,
      count: genForm.count,
      prefix: genForm.prefix,
      ...(genForm.batchLabel.trim() ? { batchLabel: genForm.batchLabel.trim() } : {}),
      maxUses: genForm.maxUses
    });
    lastGeneratedCodes.value = res.codes;
    toast.success(`تم توليد ${res.count} كود تفعيل بنجاح`);
    codes.value = await fetchAdminRedeemCodes();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر توليد الأكواد');
  } finally {
    codeBusy.value = false;
  }
}

function exportCodesCsv(onlyLatest: boolean) {
  if (onlyLatest && lastGeneratedCodes.value.length > 0) {
    const rows = lastGeneratedCodes.value.map((code) => ({
      code,
      batchLabel: genForm.batchLabel || 'batch'
    }));
    downloadCSV(`redeem-codes-new.csv`, toCSV(rows, ['code', 'batchLabel']));
    return;
  }
  const rows = codes.value.map((c) => ({
    code: c.code,
    planName: c.planName,
    batchLabel: c.batchLabel ?? '',
    usedCount: c.usedCount,
    maxUses: c.maxUses,
    active: c.active ? 'active' : 'disabled'
  }));
  downloadCSV(
    `redeem-codes-${new Date().toISOString().slice(0, 10)}.csv`,
    toCSV(rows, ['code', 'planName', 'batchLabel', 'usedCount', 'maxUses', 'active'])
  );
}

async function handleToggleCode(c: AdminRedeemCodeItem) {
  try {
    await toggleAdminRedeemCode(c.id, !c.active);
    c.active = !c.active;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحديث الكود');
  }
}

async function handleApproveOrder(id: string) {
  orderBusyId.value = id;
  try {
    await approveAdminPaymentOrder(id);
    toast.success('تم اعتماد الطلب وتفعيل اشتراك الطالب');
    orders.value = await fetchAdminPaymentOrders(orderStatusFilter.value || undefined);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر اعتماد الطلب');
  } finally {
    orderBusyId.value = null;
  }
}

const revokeOrderDialog = reactive({ open: false, id: '', userName: '', planName: '' });

function confirmRevokeOrder(o: AdminPaymentOrderItem) {
  Object.assign(revokeOrderDialog, {
    open: true,
    id: o.id,
    userName: o.userName,
    planName: o.planName
  });
}

async function handleRevokeOrder() {
  revokeOrderDialog.open = false;
  await handleRejectOrder(revokeOrderDialog.id, 'تم إلغاء الاشتراك وإشعار الطالب');
}

async function handleRejectOrder(id: string, successMessage = 'تم رفض الطلب وإشعار الطالب') {
  orderBusyId.value = id;
  try {
    await rejectAdminPaymentOrder(id);
    toast.success(successMessage);
    orders.value = await fetchAdminPaymentOrders(orderStatusFilter.value || undefined);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر رفض الطلب');
  } finally {
    orderBusyId.value = null;
  }
}

onMounted(() => {
  void loadAll();
});
</script>

<template>
  <div class="admin-subs">
    <div class="page-header">
      <div>
        <h2 class="font-ar">الاشتراكات والأكواد والمدفوعات</h2>
        <p class="page-sub font-ar">إدارة الباقات، أكواد التفعيل، الحد اليومي المجاني، وطلبات فودافون كاش وPaymob.</p>
      </div>
    </div>

    <div v-if="!hasRemoteApi" class="offline-note font-ar">
      <AppIcon name="AlertTriangle" :size="18" />
      إدارة الاشتراكات والأكواد تتطلب الاتصال بالخادم (`VITE_API_BASE_URL`).
    </div>

    <template v-else>
      <div class="tabs">
        <button class="tab-btn font-ar" :class="{ active: activeTab === 'config' }" @click="activeTab = 'config'">
          <AppIcon name="Settings" :size="15" /> إعدادات الدفع والحد المجاني
        </button>
        <button class="tab-btn font-ar" :class="{ active: activeTab === 'plans' }" @click="activeTab = 'plans'">
          <AppIcon name="Crown" :size="15" /> الباقات ({{ plans.length }})
        </button>
        <button class="tab-btn font-ar" :class="{ active: activeTab === 'codes' }" @click="activeTab = 'codes'">
          <AppIcon name="Ticket" :size="15" /> أكواد التفعيل ({{ codes.length }})
        </button>
        <button class="tab-btn font-ar" :class="{ active: activeTab === 'orders' }" @click="activeTab = 'orders'">
          <AppIcon name="Wallet" :size="15" /> طلبات الدفع ({{ orders.length }})
        </button>
      </div>

      <!-- Tab 1: Config -->
      <section v-if="activeTab === 'config'" class="panel font-ar">
        <div class="provider-badges">
          <AppBadge :variant="paymobConfigured ? 'success' : 'warning'">
            Paymob API: {{ paymobConfigured ? 'جاهز ومربوط' : 'بانتظار مفاتيح ENV' }}
          </AppBadge>
          <AppBadge :variant="paymobHmacConfigured ? 'success' : 'warning'">
            Paymob HMAC: {{ paymobHmacConfigured ? 'مفعّل' : 'غير مضبوط' }}
          </AppBadge>
        </div>

        <label class="check-row">
          <input type="checkbox" v-model="config.enabled" />
          <span>تفعيل نظام الاشتراكات (Paywall) وقفل الأسئلة المدفوعة</span>
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="config.allowFreePreviewAlways" />
          <span>السماح للمستخدم المجاني بحل الأسئلة المحدّدة كـ «معاينة مجانية» ضمن الحد اليومي</span>
        </label>

        <div class="grid-2">
          <label class="field">
            <span>الحد اليومي المجاني للأسئلة</span>
            <input v-model.number="config.freeDailyQuestionLimit" type="number" min="0" max="500" class="f-input font-en" />
          </label>
          <label class="field">
            <span>رقم محفظة فودافون كاش</span>
            <input v-model="config.vodafoneCashWallet" class="f-input font-en" dir="ltr" placeholder="010XXXXXXXX" />
          </label>
        </div>

        <label class="field">
          <span>تعليمات التحويل عبر فودافون كاش</span>
          <textarea v-model="config.vodafoneCashInstructions" class="f-textarea" rows="3" />
        </label>

        <div class="panel-end">
          <AppButton :loading="configSaving" @click="handleSaveConfig">حفظ الإعدادات</AppButton>
        </div>
      </section>

      <!-- Tab 2: Plans -->
      <section v-if="activeTab === 'plans'" class="panel font-ar">
        <div class="panel-head">
          <h3>باقات الاشتراك</h3>
          <AppButton size="sm" @click="openCreatePlan">+ باقة جديدة</AppButton>
        </div>
        <div v-if="plans.length === 0" class="empty">لا توجد باقات بعد.</div>
        <div v-else class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>الباقة</th>
                <th>الكود</th>
                <th>السعر</th>
                <th>المدة</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in plans" :key="p.id">
                <td><strong>{{ p.name }}</strong></td>
                <td class="font-en">{{ p.code }}</td>
                <td class="font-en">{{ p.priceEgp }} ج.م</td>
                <td>{{ p.durationDays }} يوم</td>
                <td><AppBadge :variant="p.active ? 'success' : 'warning'" size="sm">{{ p.active ? 'نشطة' : 'موقوفة' }}</AppBadge></td>
                <td class="row-actions">
                  <button type="button" class="mini-btn" @click="openEditPlan(p)">تعديل</button>
                  <button type="button" class="mini-btn mini-btn--danger" @click="deletePlanDialog.open = true; deletePlanDialog.id = p.id; deletePlanDialog.name = p.name">حذف</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Tab 3: Redeem Codes -->
      <section v-if="activeTab === 'codes'" class="panel font-ar">
        <div class="sub-box">
          <h3>توليد دفعة أكواد جديدة</h3>
          <div class="grid-4">
            <label class="field">
              <span>الباقة</span>
              <select v-model="genForm.planId" class="f-select">
                <option v-for="p in plans" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </label>
            <label class="field">
              <span>العدد (1–200)</span>
              <input v-model.number="genForm.count" type="number" min="1" max="200" class="f-input font-en" />
            </label>
            <label class="field">
              <span>البادئة</span>
              <input v-model="genForm.prefix" class="f-input font-en" dir="ltr" maxlength="10" />
            </label>
            <label class="field">
              <span>اسم الدفعة (اختياري)</span>
              <input v-model="genForm.batchLabel" class="f-input" placeholder="مثال: سنتر النور يناير" />
            </label>
          </div>
          <div class="row-gap">
            <AppButton :loading="codeBusy" @click="handleGenerateCodes">توليد الأكواد الآن</AppButton>
            <AppButton v-if="lastGeneratedCodes.length > 0" variant="secondary" @click="exportCodesCsv(true)">
              تصدير الأكواد المولّدة CSV ({{ lastGeneratedCodes.length }})
            </AppButton>
            <AppButton variant="secondary" @click="exportCodesCsv(false)">تصدير كل الأكواد CSV</AppButton>
          </div>
        </div>

        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الباقة</th>
                <th>الدفعة</th>
                <th>الاستخدام</th>
                <th>الحالة</th>
                <th>تحكم</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in codes" :key="c.id">
                <td class="font-en"><strong>{{ c.code }}</strong></td>
                <td>{{ c.planName }}</td>
                <td>{{ c.batchLabel || '—' }}</td>
                <td class="font-en">{{ c.usedCount }} / {{ c.maxUses }}</td>
                <td><AppBadge :variant="c.active ? 'success' : 'warning'" size="sm">{{ c.active ? 'فعّال' : 'موقوف' }}</AppBadge></td>
                <td>
                  <button type="button" class="mini-btn" @click="handleToggleCode(c)">
                    {{ c.active ? 'إيقاف' : 'تفعيل' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Tab 4: Orders -->
      <section v-if="activeTab === 'orders'" class="panel font-ar">
        <div class="panel-head">
          <h3>طلبات الدفع</h3>
          <select v-model="orderStatusFilter" class="f-select" style="width: auto">
            <option value="">كل الحالات</option>
            <option value="pending">قيد المراجعة</option>
            <option value="paid">مُعتمد ومُفعّل</option>
            <option value="rejected">مرفوض</option>
          </select>
        </div>
        <div v-if="orders.length === 0" class="empty">لا توجد طلبات دفع مطابقة.</div>
        <div v-else class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>الطالب</th>
                <th>الباقة</th>
                <th>الوسيلة</th>
                <th>بيانات التحويل</th>
                <th>الحالة</th>
                <th>إجراء</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="o in orders" :key="o.id">
                <td>
                  <strong>{{ o.userName }}</strong>
                  <div class="muted font-en">{{ o.userEmail }}</div>
                </td>
                <td>
                  {{ o.planName }}
                  <div class="muted font-en">{{ o.amountEgp }} EGP</div>
                </td>
                <td>{{ o.provider === 'vodafone_cash' ? 'فودافون كاش' : o.provider }}</td>
                <td>
                  <div v-if="o.senderPhone">هاتف: <code class="font-en">{{ o.senderPhone }}</code></div>
                  <div v-if="o.transferRef">مرجع: <code class="font-en">{{ o.transferRef }}</code></div>
                </td>
                <td>
                  <AppBadge :variant="o.status === 'paid' ? 'success' : o.status === 'rejected' ? 'danger' : 'warning'" size="sm">
                    {{ o.status === 'paid' ? 'مُفعّل' : o.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة' }}
                  </AppBadge>
                </td>
                <td class="row-actions">
                  <template v-if="o.status === 'pending'">
                    <button type="button" class="mini-btn mini-btn--ok" :disabled="orderBusyId === o.id" @click="handleApproveOrder(o.id)">
                      اعتماد وتفعيل
                    </button>
                    <button type="button" class="mini-btn mini-btn--danger" :disabled="orderBusyId === o.id" @click="handleRejectOrder(o.id)">
                      رفض
                    </button>
                  </template>
                  <button
                    v-else-if="o.status === 'paid'"
                    type="button"
                    class="mini-btn mini-btn--danger"
                    :disabled="orderBusyId === o.id"
                    @click="confirmRevokeOrder(o)"
                  >
                    إلغاء الاشتراك
                  </button>
                  <span v-else class="muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <AppModal :show="planModalOpen" :title="editingPlanId ? 'تعديل باقة' : 'إضافة باقة جديدة'" size="md" @close="planModalOpen = false">
      <div class="modal-form font-ar">
        <div class="grid-2">
          <label class="field">
            <span>اسم الباقة</span>
            <input v-model="planForm.name" class="f-input" />
          </label>
          <label class="field">
            <span>الكود الفريد (EN)</span>
            <input v-model="planForm.code" class="f-input font-en" dir="ltr" placeholder="sec3-monthly" />
          </label>
          <label class="field">
            <span>السعر (EGP)</span>
            <input v-model.number="planForm.priceEgp" type="number" min="0" class="f-input font-en" />
          </label>
          <label class="field">
            <span>المدة (أيام)</span>
            <input v-model.number="planForm.durationDays" type="number" min="1" class="f-input font-en" />
          </label>
          <label class="field">
            <span>المرحلة (اختياري)</span>
            <select v-model="planForm.stage" class="f-select" @change="planForm.grade = ''">
              <option value="">كل المراحل</option>
              <option v-for="st in STAGE_OPTIONS" :key="st.id" :value="st.id">{{ st.label }}</option>
            </select>
          </label>
          <label class="field">
            <span>الصف (اختياري)</span>
            <select v-model="planForm.grade" class="f-select" :disabled="!planForm.stage">
              <option value="">كل الصفوف</option>
              <option v-for="g in planGrades" :key="g" :value="g">{{ g }}</option>
            </select>
          </label>
        </div>
        <label class="field">
          <span>الوصف</span>
          <input v-model="planForm.description" class="f-input" />
        </label>
        <label class="field">
          <span>المزايا (ميزة في كل سطر)</span>
          <textarea v-model="planForm.featuresText" class="f-textarea" rows="3" />
        </label>
        <label class="check-row">
          <input type="checkbox" v-model="planForm.active" />
          <span>باقة نشطة ومتاحة للطلاب</span>
        </label>
      </div>
      <template #footer>
        <AppButton variant="secondary" @click="planModalOpen = false">إلغاء</AppButton>
        <AppButton :loading="planSaving" @click="handleSavePlan">حفظ الباقة</AppButton>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="revokeOrderDialog.open"
      title="إلغاء اشتراك مدفوع"
      :message="`هل تريد إلغاء باقة «${revokeOrderDialog.planName}» للطالب ${revokeOrderDialog.userName}؟ المبلغ المدفوع لا يرجع تلقائيًا.`"
      confirm-label="إلغاء الاشتراك"
      :danger="true"
      @confirm="handleRevokeOrder"
      @cancel="revokeOrderDialog.open = false"
    />

    <ConfirmDialog
      :open="deletePlanDialog.open"
      title="حذف الباقة"
      :message="`هل تريد حذف باقة «${deletePlanDialog.name}»؟`"
      confirm-label="حذف"
      :danger="true"
      @confirm="confirmDeletePlan"
      @cancel="deletePlanDialog.open = false"
    />
  </div>
</template>

<style scoped>
.admin-subs { display: flex; flex-direction: column; gap: var(--space-lg); }
.page-header h2 { font-size: var(--text-h2); color: var(--text-primary); }
.page-sub { color: var(--text-muted); font-size: var(--text-body-sm); margin-top: 2px; }
.offline-note { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-lg); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-warning) 12%, transparent); }

.tabs { display: flex; gap: 6px; flex-wrap: wrap; padding: var(--space-xxs); background: var(--bg-section); border-radius: var(--radius-md); }
.tab-btn { display: inline-flex; align-items: center; gap: 6px; padding: var(--space-xs) var(--space-md); border: none; background: transparent; border-radius: var(--radius-sm); cursor: pointer; font-size: var(--text-body-sm); color: var(--text-secondary); }
.tab-btn.active { background: var(--bg-card); color: var(--text-link); font-weight: 700; box-shadow: var(--shadow-sm); }

.panel { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-lg); padding: var(--space-xl); display: flex; flex-direction: column; gap: var(--space-md); }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); flex-wrap: wrap; }
.panel-end { display: flex; justify-content: flex-end; }
.provider-badges { display: flex; gap: var(--space-sm); flex-wrap: wrap; }
.sub-box { padding: var(--space-md); background: var(--bg-section); border-radius: var(--radius-md); display: flex; flex-direction: column; gap: var(--space-md); }
.row-gap { display: flex; gap: var(--space-sm); flex-wrap: wrap; }

.grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-sm); }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-sm); }
@media (max-width: 768px) { .grid-2, .grid-4 { grid-template-columns: 1fr; } }

.field { display: flex; flex-direction: column; gap: var(--space-xxs); font-size: var(--text-caption); font-weight: 600; color: var(--text-secondary); }
.f-input, .f-select, .f-textarea { padding: var(--space-xs) var(--space-sm); border: 1px solid var(--border-color); border-radius: var(--radius-sm); background-color: var(--bg-section); color: var(--text-primary); width: 100%; }
.check-row { display: inline-flex; align-items: center; gap: var(--space-xs); font-size: var(--text-body-sm); cursor: pointer; }
.empty { text-align: center; padding: var(--space-xl); color: var(--text-muted); }
.muted { font-size: var(--text-caption); color: var(--text-muted); }

.table-scroll { overflow-x: auto; }
.data-table { width: 100%; border-collapse: collapse; font-size: var(--text-body-sm); }
.data-table th, .data-table td { padding: var(--space-sm); border-bottom: 1px solid var(--border-color); text-align: start; vertical-align: top; }
.data-table th { background: var(--bg-section); color: var(--text-secondary); font-size: var(--text-caption); }
.row-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.mini-btn { padding: var(--space-xxs) var(--space-sm); border-radius: var(--radius-full); border: 1px solid var(--border-color); background: var(--bg-section); cursor: pointer; font-size: var(--text-caption); font-weight: 600; }
.mini-btn--ok { border-color: var(--color-success); color: var(--text-success); }
.mini-btn--danger { border-color: var(--color-error); color: var(--text-error); }
.modal-form { display: flex; flex-direction: column; gap: var(--space-md); }
</style>
