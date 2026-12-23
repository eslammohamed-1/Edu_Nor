<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { getApiBase } from '@/services/http/client';
import {
  fetchMySubscription,
  fetchPublicPlans,
  redeemSubscriptionCode,
  startCheckoutOrder,
  type MySubscriptionSummary,
  type PaywallPublicConfig,
  type SubscriptionPlanItem
} from '@/services/subscriptionService';
import { stageLabel } from '@/config/educationTracks';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppModal from '@/components/common/AppModal.vue';

const router = useRouter();
const { isAuthenticated } = useAuth();
const toast = useToast();

const hasRemoteApi = computed(() => Boolean(getApiBase()));
const loading = ref(true);
const plans = ref<SubscriptionPlanItem[]>([]);
const config = ref<PaywallPublicConfig | null>(null);
const summary = ref<MySubscriptionSummary | null>(null);

const redeemCode = ref('');
const redeeming = ref(false);

// Vodafone Cash checkout modal
const vfOpen = ref(false);
const vfBusy = ref(false);
const selectedPlan = ref<SubscriptionPlanItem | null>(null);
const vfForm = reactive({ senderPhone: '', transferRef: '' });
const paymobBusyId = ref<string | null>(null);

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch {
    return iso;
  }
}

function orderStatusLabel(status: string) {
  if (status === 'paid') return 'مُفعّل';
  if (status === 'rejected') return 'مرفوض';
  if (status === 'failed') return 'فشل';
  return 'قيد المراجعة';
}

function orderStatusVariant(status: string): 'success' | 'danger' | 'warning' {
  if (status === 'paid') return 'success';
  if (status === 'rejected' || status === 'failed') return 'danger';
  return 'warning';
}

async function loadData() {
  loading.value = true;
  try {
    const pub = await fetchPublicPlans();
    plans.value = pub.plans;
    config.value = pub.config;

    if (hasRemoteApi.value && isAuthenticated.value) {
      try {
        summary.value = await fetchMySubscription();
      } catch {
        summary.value = null;
      }
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحميل الباقات');
  } finally {
    loading.value = false;
  }
}

async function handleRedeem() {
  if (!isAuthenticated.value) {
    await router.push('/login');
    return;
  }
  if (!redeemCode.value.trim()) {
    toast.error('أدخل كود التفعيل أولاً');
    return;
  }
  redeeming.value = true;
  try {
    const res = await redeemSubscriptionCode(redeemCode.value);
    toast.success(`تم تفعيل باقة «${res.subscription.planName}» بنجاح!`);
    redeemCode.value = '';
    await loadData();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'كود التفعيل غير صالح');
  } finally {
    redeeming.value = false;
  }
}

function openVodafoneModal(plan: SubscriptionPlanItem) {
  if (!isAuthenticated.value) {
    void router.push('/login');
    return;
  }
  selectedPlan.value = plan;
  vfForm.senderPhone = '';
  vfForm.transferRef = '';
  vfOpen.value = true;
}

async function submitVodafoneOrder() {
  if (!selectedPlan.value) return;
  if (!vfForm.senderPhone.trim() || !vfForm.transferRef.trim()) {
    toast.error('أدخل رقم الهاتف المُحوَّل منه ورقم مرجع العملية');
    return;
  }
  vfBusy.value = true;
  try {
    await startCheckoutOrder({
      planId: selectedPlan.value.id,
      provider: 'vodafone_cash',
      senderPhone: vfForm.senderPhone.trim(),
      transferRef: vfForm.transferRef.trim()
    });
    toast.success('تم تسجيل طلبك بنجاح! سيتم التفعيل فور مراجعة التحويل.');
    vfOpen.value = false;
    await loadData();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تسجيل الطلب');
  } finally {
    vfBusy.value = false;
  }
}

async function startPaymob(plan: SubscriptionPlanItem) {
  if (!isAuthenticated.value) {
    await router.push('/login');
    return;
  }
  paymobBusyId.value = plan.id;
  try {
    const res = await startCheckoutOrder({ planId: plan.id, provider: 'paymob' });
    if (res.configured && res.paymentUrl) {
      window.location.href = res.paymentUrl;
      return;
    }
    toast.info(
      res.message ?? 'بوابة الدفع الإلكتروني قيد التفعيل، يمكنك حالياً استخدام فودافون كاش أو كود التفعيل.',
      6000
    );
    await loadData();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر بدء الدفع');
  } finally {
    paymobBusyId.value = null;
  }
}

async function copyWallet(num: string) {
  try {
    await navigator.clipboard.writeText(num);
    toast.success('تم نسخ رقم المحفظة');
  } catch {
    toast.error('انسخ الرقم يدوياً');
  }
}

onMounted(() => {
  void loadData();
});
</script>

<template>
  <div class="pricing-page container">
    <header class="pricing-head">
      <div class="head-badge font-ar">
        <AppIcon name="Crown" :size="16" color="var(--text-link)" />
        <span>باقات بنك الأسئلة</span>
      </div>
      <h1 class="font-ar text-brand">اشترك وتدرّب بلا حدود</h1>
      <p class="font-ar text-secondary">
        جرّب المنصة مجاناً يومياً، أو افتح بنك الأسئلة الكامل بالشرح والتحليل عبر باقة شهرية أو كود تفعيل.
      </p>
    </header>

    <!-- Current Status -->
    <section v-if="summary" class="status-card font-ar">
      <div class="status-left">
        <AppBadge :variant="summary.isSubscribed || summary.unlimited ? 'success' : 'gold'">
          {{ summary.isSubscribed || summary.unlimited ? 'اشتراك فعّال' : 'الباقة المجانية' }}
        </AppBadge>
        <div v-if="summary.activeSubscriptions.length > 0" class="active-subs">
          <div v-for="sub in summary.activeSubscriptions" :key="sub.id" class="sub-line">
            <strong>{{ sub.planName }}</strong>
            <span class="muted">ينتهي في {{ formatDate(sub.expiresAt) }}</span>
          </div>
        </div>
        <p v-else-if="summary.paywallEnabled" class="status-desc">
          المتبقي لك اليوم: <strong class="font-en">{{ summary.dailyRemaining ?? 0 }}</strong> من
          <strong class="font-en">{{ summary.dailyLimit }}</strong> سؤال معاينة مجاني.
        </p>
      </div>
      <AppButton variant="secondary" @click="router.push('/practice')">ابدأ التدريب</AppButton>
    </section>

    <!-- Redeem Code -->
    <section class="redeem-card">
      <div class="redeem-info">
        <div class="redeem-icon">
          <AppIcon name="Ticket" :size="26" color="var(--text-link)" />
        </div>
        <div>
          <h2 class="font-ar text-brand">معاك كود تفعيل؟</h2>
          <p class="font-ar text-secondary">أدخل كود الاشتراك الذي حصلت عليه لتفعيل باقتك فوراً.</p>
        </div>
      </div>
      <form class="redeem-form" @submit.prevent="handleRedeem">
        <input
          v-model="redeemCode"
          type="text"
          class="redeem-input font-en"
          dir="ltr"
          placeholder="EDN-XXXX-XXXX"
          autocomplete="off"
        />
        <AppButton type="submit" :loading="redeeming">تفعيل الآن</AppButton>
      </form>
    </section>

    <!-- Plans -->
    <div v-if="loading" class="state-card font-ar text-secondary">جاري تحميل الباقات...</div>
    <div v-else-if="!hasRemoteApi" class="state-card font-ar text-secondary">
      عرض الباقات والاشتراك يتطلب الاتصال بالخادم (`VITE_API_BASE_URL`).
    </div>
    <div v-else-if="plans.length === 0" class="state-card font-ar text-secondary">
      لا توجد باقات متاحة حالياً — يمكنك التواصل مع الإدارة أو استخدام كود التفعيل.
    </div>
    <section v-else class="plans-grid">
      <article v-for="plan in plans" :key="plan.id" class="plan-card">
        <div class="plan-top">
          <h3 class="font-ar text-brand">{{ plan.name }}</h3>
          <AppBadge v-if="plan.stage" variant="info" size="sm">
            {{ stageLabel(plan.stage) }} {{ plan.grade ? `— ${plan.grade}` : '' }}
          </AppBadge>
          <AppBadge v-else variant="gold" size="sm">كل الصفوف</AppBadge>
        </div>
        <p v-if="plan.description" class="plan-desc font-ar text-secondary">{{ plan.description }}</p>

        <div class="plan-price">
          <span class="price-num font-en">{{ plan.priceEgp }}</span>
          <span class="price-cur font-ar">ج.م / {{ plan.durationDays }} يوم</span>
        </div>

        <ul v-if="plan.features.length > 0" class="plan-features font-ar">
          <li v-for="(feat, idx) in plan.features" :key="idx">
            <AppIcon name="CheckCircle2" :size="16" color="var(--color-success)" />
            <span>{{ feat }}</span>
          </li>
        </ul>

        <div class="plan-actions">
          <AppButton block @click="openVodafoneModal(plan)">
            <AppIcon name="Wallet" :size="16" />
            <span>الدفع عبر فودافون كاش</span>
          </AppButton>
          <AppButton
            block
            variant="secondary"
            :loading="paymobBusyId === plan.id"
            @click="startPaymob(plan)"
          >
            <AppIcon name="CreditCard" :size="16" />
            <span>
              {{ config?.paymobConfigured ? 'الدفع بالبطاقة (Paymob)' : 'Paymob (قريباً)' }}
            </span>
          </AppButton>
        </div>
      </article>
    </section>

    <!-- User Payment Orders -->
    <section v-if="summary && summary.orders.length > 0" class="orders-section">
      <h2 class="font-ar text-brand">طلبات الدفع السابقة</h2>
      <div class="orders-list">
        <div v-for="o in summary.orders" :key="o.id" class="order-row font-ar">
          <div>
            <strong>{{ o.planName }}</strong>
            <div class="muted">
              {{ o.provider === 'vodafone_cash' ? 'فودافون كاش' : o.provider === 'paymob' ? 'Paymob' : o.provider }}
              · {{ formatDate(o.createdAt) }}
              <span v-if="o.transferRef"> · مرجع: <code class="font-en">{{ o.transferRef }}</code></span>
            </div>
            <div v-if="o.notes" class="order-note">{{ o.notes }}</div>
          </div>
          <div class="order-right">
            <span class="font-en order-amount">{{ o.amountEgp }} ج.م</span>
            <AppBadge :variant="orderStatusVariant(o.status)">{{ orderStatusLabel(o.status) }}</AppBadge>
          </div>
        </div>
      </div>
    </section>

    <!-- Vodafone Cash Modal -->
    <AppModal
      :show="vfOpen"
      :title="`الدفع عبر فودافون كاش — ${selectedPlan?.name ?? ''}`"
      size="md"
      @close="vfOpen = false"
    >
      <div class="vf-modal font-ar">
        <p class="vf-instructions">
          {{ config?.vodafoneCashInstructions || 'حوّل المبلغ ثم أدخل رقم الهاتف المُحوَّل منه ورقم مرجع العملية.' }}
        </p>

        <div v-if="config?.vodafoneCashWallet" class="wallet-box">
          <div>
            <span class="muted">رقم محفظة فودافون كاش:</span>
            <strong class="wallet-num font-en" dir="ltr">{{ config.vodafoneCashWallet }}</strong>
          </div>
          <button type="button" class="copy-btn" @click="copyWallet(config.vodafoneCashWallet)">
            <AppIcon name="Copy" :size="15" /> نسخ
          </button>
        </div>
        <p v-else class="wallet-warn">لم يتم ضبط رقم محفظة فودافون كاش بعد — يرجى التواصل مع الإدارة.</p>

        <div class="vf-amount">
          المبلغ المطلوب: <strong class="font-en">{{ selectedPlan?.priceEgp ?? 0 }} EGP</strong>
        </div>

        <label class="field">
          <span>رقم الهاتف المُحوَّل منه</span>
          <input v-model="vfForm.senderPhone" class="f-input font-en" dir="ltr" placeholder="010XXXXXXXX" />
        </label>
        <label class="field">
          <span>رقم مرجع التحويل / الرسالة</span>
          <input v-model="vfForm.transferRef" class="f-input font-en" dir="ltr" placeholder="مثال: 123456789" />
        </label>
      </div>
      <template #footer>
        <AppButton variant="secondary" @click="vfOpen = false">إلغاء</AppButton>
        <AppButton :loading="vfBusy" @click="submitVodafoneOrder">إرسال طلب التفعيل</AppButton>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.pricing-page { padding-block: var(--page-top) var(--page-bottom); max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: var(--space-xl); }
.pricing-head { text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--space-sm); }
.head-badge { display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: var(--radius-full); background: color-mix(in srgb, var(--color-action) 15%, transparent); color: var(--text-brand); font-size: var(--text-caption); font-weight: 700; }
.pricing-head h1 { font-size: var(--text-h1); }
.pricing-head p { max-width: 620px; }

.status-card { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); flex-wrap: wrap; padding: var(--space-lg); border-radius: var(--radius-lg); background: var(--bg-card); border: 1px solid var(--border-color); }
.status-left { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.active-subs { display: flex; flex-direction: column; gap: var(--space-xxs); }
.sub-line { display: flex; gap: var(--space-sm); flex-wrap: wrap; align-items: center; }
.status-desc { font-size: var(--text-body-sm); color: var(--text-secondary); }
.muted { color: var(--text-muted); font-size: var(--text-caption); }

.redeem-card { display: flex; align-items: center; justify-content: space-between; gap: var(--space-lg); flex-wrap: wrap; padding: var(--space-xl); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-action) 10%, var(--bg-card)); border: 1.5px solid color-mix(in srgb, var(--color-selected-border) 40%, var(--border-color)); }
.redeem-info { display: flex; align-items: center; gap: var(--space-md); flex: 1; min-width: 240px; }
.redeem-icon { width: 52px; height: 52px; border-radius: var(--radius-md); background: color-mix(in srgb, var(--color-action) 18%, transparent); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.redeem-info h2 { font-size: var(--text-h4); margin-bottom: 2px; }
.redeem-info p { font-size: var(--text-body-sm); }
.redeem-form { display: flex; gap: var(--space-sm); flex-wrap: wrap; align-items: center; }
.redeem-input { height: 42px; min-width: 210px; padding: 0 var(--space-md); border-radius: var(--radius-sm); border: 1.5px solid var(--border-color); background: var(--bg-card); color: var(--text-primary); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }

.state-card { text-align: center; padding: var(--space-3xl); border-radius: var(--radius-lg); background: var(--bg-card); border: 1px solid var(--border-color); }
.plans-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--space-lg); }
.plan-card { background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: var(--radius-lg); padding: var(--space-xl); display: flex; flex-direction: column; gap: var(--space-md); }
.plan-top { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.plan-top h3 { font-size: var(--text-h3); }
.plan-desc { font-size: var(--text-body-sm); }
.plan-price { display: flex; align-items: baseline; gap: 6px; padding: var(--space-sm) 0; border-top: 1px solid var(--border-color); border-bottom: 1px solid var(--border-color); }
.price-num { font-size: var(--text-h1); font-weight: 800; color: var(--text-brand); }
.price-cur { font-size: var(--text-body-sm); color: var(--text-secondary); }
.plan-features { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: var(--space-xs); flex: 1; }
.plan-features li { display: flex; align-items: center; gap: var(--space-xs); font-size: var(--text-body-sm); }
.plan-actions { display: flex; flex-direction: column; gap: var(--space-xs); margin-top: var(--space-sm); }

.orders-section { display: flex; flex-direction: column; gap: var(--space-md); }
.orders-section h2 { font-size: var(--text-h3); }
.orders-list { display: flex; flex-direction: column; gap: var(--space-sm); }
.order-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); flex-wrap: wrap; padding: var(--space-md) var(--space-lg); background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-md); }
.order-right { display: flex; align-items: center; gap: var(--space-sm); }
.order-amount { font-weight: 700; color: var(--text-brand); }
.order-note { font-size: var(--text-caption); color: var(--text-error); margin-top: var(--space-xxs); }

.vf-modal { display: flex; flex-direction: column; gap: var(--space-md); }
.vf-instructions { font-size: var(--text-body-sm); color: var(--text-secondary); line-height: 1.6; }
.wallet-box { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-md); border-radius: var(--radius-md); background: var(--bg-section); border: 1px solid var(--border-color); }
.wallet-num { display: block; font-size: var(--text-h3); color: var(--text-brand); margin-top: 2px; }
.copy-btn { display: inline-flex; align-items: center; gap: var(--space-xxs); padding: 6px var(--space-sm); border-radius: var(--radius-sm); border: 1px solid var(--border-color); background: var(--bg-card); cursor: pointer; font-weight: 600; }
.wallet-warn { color: var(--text-error); font-size: var(--text-body-sm); }
.vf-amount { font-size: var(--text-body); }
.field { display: flex; flex-direction: column; gap: var(--space-xxs); font-size: var(--text-body-sm); font-weight: 600; }
.f-input { height: 42px; padding: 0 var(--space-md); border-radius: var(--radius-sm); border: 1px solid var(--border-color); background: var(--bg-section); color: var(--text-primary); }
</style>
