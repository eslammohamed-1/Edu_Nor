<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { getApiBase } from '@/services/http/client';
import {
  fetchMyCertificates,
  type MyCertificateListItem
} from '@/services/certificateService';

const router = useRouter();
const loading = ref(true);
const errorMsg = ref('');
const certificates = ref<MyCertificateListItem[]>([]);

function formatDate(iso: string): string {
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

async function loadCertificates() {
  loading.value = true;
  errorMsg.value = '';
  if (!getApiBase()) {
    loading.value = false;
    certificates.value = [];
    return;
  }
  try {
    certificates.value = await fetchMyCertificates();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'تعذّر تحميل الشهادات';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadCertificates();
});
</script>

<template>
  <div class="certificates-page container">
    <header class="page-head">
      <div>
        <h1 class="font-ar text-brand">شهاداتي</h1>
        <p class="font-ar text-secondary">
          الشهادات المعتمدة التي حصلت عليها عند اجتياز الاختبارات الرسمية.
        </p>
      </div>
      <AppButton variant="secondary" @click="router.push('/quiz')">
        تصفّح الاختبارات
      </AppButton>
    </header>

    <div v-if="loading" class="state-card font-ar text-secondary">جاري تحميل الشهادات...</div>

    <div v-else-if="errorMsg" class="state-card state-card--error font-ar">
      <AppIcon name="AlertCircle" :size="24" color="var(--color-error)" />
      <span>{{ errorMsg }}</span>
      <AppButton variant="secondary" @click="loadCertificates">إعادة المحاولة</AppButton>
    </div>

    <div v-else-if="certificates.length === 0" class="state-card">
      <AppIcon name="Award" :size="48" color="var(--color-highlight)" />
      <h2 class="font-ar text-brand">لا توجد شهادات بعد</h2>
      <p class="font-ar text-secondary">
        اجتز أحد الاختبارات الرسمية لتحصل على شهادة رقمية موثّقة يمكنك مشاركتها.
      </p>
      <AppButton @click="router.push('/quiz')">ابدأ اختباراً رسمياً</AppButton>
    </div>

    <div v-else class="cert-grid">
      <article v-for="cert in certificates" :key="cert.id" class="cert-card">
        <div class="cert-card-top">
          <div class="cert-icon">
            <AppIcon name="Award" :size="28" color="var(--color-highlight)" />
          </div>
          <AppBadge :variant="cert.signatureValid ? 'success' : 'warning'">
            {{ cert.signatureValid ? 'توقيع موثّق' : 'قيد التحقق' }}
          </AppBadge>
        </div>

        <h3 class="font-ar text-brand">{{ cert.title }}</h3>
        <p v-if="cert.subjectName" class="font-ar text-secondary cert-subject">
          {{ cert.subjectName }}
        </p>
        <div class="cert-date font-ar text-secondary">
          <AppIcon name="Calendar" :size="14" />
          <span>{{ formatDate(cert.issuedAt) }}</span>
        </div>

        <AppButton block variant="primary" @click="router.push(`/certificates/${cert.id}`)">
          عرض الشهادة
        </AppButton>
      </article>
    </div>
  </div>
</template>

<style scoped>
.certificates-page {
  padding-block: var(--page-top) var(--page-bottom);
  max-width: 1040px;
  margin: 0 auto;
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
  margin-bottom: var(--space-xl);
}

.page-head h1 {
  font-size: var(--text-h1);
  margin-bottom: var(--space-xxs);
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-md);
  text-align: center;
  padding: var(--space-3xl) var(--space-lg);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
}

.state-card--error {
  border-color: color-mix(in srgb, var(--color-error) 35%, transparent);
}

.cert-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: var(--space-lg);
}

.cert-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: var(--space-xl);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.cert-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  margin-bottom: var(--space-xs);
}

.cert-icon {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-highlight) 15%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cert-card h3 {
  font-size: var(--text-h4);
}

.cert-subject {
  font-size: var(--text-body-sm);
}

.cert-date {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-caption);
  margin-bottom: var(--space-sm);
}
</style>
