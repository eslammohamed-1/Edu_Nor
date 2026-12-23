<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import StatCard from '@/components/admin/shared/StatCard.vue';
import KpiChart from '@/components/admin/analytics/KpiChart.vue';
import { useAdminUsersStore } from '@/stores/admin/adminUsers';
import { getApiBase } from '@/services/http/client';
import {
  fetchAdminAnalyticsOverview,
  type AdminAnalyticsOverview
} from '@/services/adminSystemService';
import AppIcon from '@/components/common/AppIcon.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import { downloadCSV, toCSV } from '@/lib/csv';

const usersStore = useAdminUsersStore();
const hasRemoteApi = computed(() => Boolean(getApiBase()));

const range = ref<'7d' | '30d' | '90d'>('30d');
const loading = ref(false);
const overview = ref<AdminAnalyticsOverview | null>(null);

function rangeToDays(r: '7d' | '30d' | '90d'): 7 | 30 | 90 {
  if (r === '7d') return 7;
  if (r === '90d') return 90;
  return 30;
}

async function loadOverview() {
  if (!hasRemoteApi.value) return;
  loading.value = true;
  try {
    overview.value = await fetchAdminAnalyticsOverview(rangeToDays(range.value));
  } finally {
    loading.value = false;
  }
}

watch(range, () => {
  void loadOverview();
});

onMounted(() => {
  void loadOverview();
});

const totalStudents = computed(() =>
  overview.value
    ? overview.value.totals.students
    : usersStore.users.filter((u) => u.role === 'student').length
);

const gradeDistrib = computed(() => {
  if (overview.value) return overview.value.gradeDistribution;
  const counts: Record<string, number> = {};
  usersStore.users.forEach((u) => {
    const g = u.grade || 'غير محدد';
    counts[g] = (counts[g] || 0) + 1;
  });
  return Object.entries(counts)
    .slice(0, 5)
    .map(([grade, count]) => ({ grade, count }));
});

const signupValues = computed(() =>
  overview.value ? overview.value.dailySeries.map((d) => d.signups) : []
);

const attemptValues = computed(() =>
  overview.value ? overview.value.dailySeries.map((d) => d.attempts) : []
);

const funnelSteps = computed(() => {
  const f = overview.value?.funnel ?? {
    registered: totalStudents.value,
    startedPractice: 0,
    completedAttempt: 0,
    earnedCertificate: 0
  };
  return [
    { label: 'التسجيل', value: f.registered, icon: 'UserPlus' },
    { label: 'بدأ تدريب / اختبار', value: f.startedPractice, icon: 'Play' },
    { label: 'أكمل محاولة', value: f.completedAttempt, icon: 'ClipboardList' },
    { label: 'حصل على شهادة', value: f.earnedCertificate, icon: 'Award' }
  ];
});

function gradeBarWidth(count: number): string {
  const denom = Math.max(totalStudents.value, ...gradeDistrib.value.map((g) => g.count), 1);
  return `${Math.round((count / denom) * 100)}%`;
}

function difficultyLabel(d: string): string {
  if (d === 'easy') return 'سهل';
  if (d === 'hard') return 'صعب';
  return 'متوسط';
}

function exportReport() {
  const rows = usersStore.users.map((u) => ({
    name: u.name,
    email: u.email,
    role: u.role,
    grade: u.grade || '',
    createdAt: u.createdAt
  }));
  downloadCSV(
    `report-${new Date().toISOString().slice(0, 10)}.csv`,
    toCSV(rows as Record<string, unknown>[], ['name', 'email', 'role', 'grade', 'createdAt'])
  );
}

function exportReportPdf() {
  window.print();
}
</script>

<template>
  <div class="admin-analytics">
    <div class="page-header">
      <h2 class="font-ar">الإحصائيات والتقارير</h2>
      <div class="header-actions">
        <div class="range-btns">
          <button
            v-for="r in (['7d', '30d', '90d'] as const)"
            :key="r"
            class="range-btn font-ar"
            :class="{ active: range === r }"
            @click="range = r"
          >
            {{ r === '7d' ? '7 أيام' : r === '30d' ? '30 يوم' : '90 يوم' }}
          </button>
        </div>
        <button class="btn btn-outline font-ar" type="button" @click="exportReport">
          <AppIcon name="Download" :size="14" /> تصدير CSV
        </button>
        <button class="btn btn-outline font-ar print-hide" type="button" @click="exportReportPdf">
          <AppIcon name="Printer" :size="14" /> طباعة / PDF
        </button>
      </div>
    </div>

    <p v-if="!hasRemoteApi" class="offline-hint font-ar">
      اتصل بالخادم (`VITE_API_BASE_URL`) لعرض الإحصائيات الحيّة من قاعدة البيانات.
    </p>

    <!-- KPIs -->
    <div class="stats-grid">
      <StatCard
        title="إجمالي الطلاب"
        :value="totalStudents"
        icon="Users"
        color="var(--text-link)"
        :loading="loading"
      />
      <StatCard
        title="الأسئلة المنشورة"
        :value="overview?.totals.questionsPublished ?? 0"
        icon="Database"
        color="var(--text-highlight)"
        :delta="overview ? `${overview.totals.questionsDraft} مسودة` : undefined"
        :loading="loading"
      />
      <StatCard
        title="المحاولات المكتملة"
        :value="overview?.totals.attemptsCompleted ?? 0"
        icon="ListChecks"
        color="var(--text-link)"
        :delta="overview ? `من ${overview.totals.attemptsTotal} محاولة` : undefined"
        :loading="loading"
      />
      <StatCard
        title="متوسط الدرجات"
        :value="overview && overview.totals.attemptsCompleted > 0 ? `${overview.totals.avgScorePct}%` : '—'"
        icon="Percent"
        color="var(--text-success)"
        :delta="overview && overview.totals.attemptsCompleted > 0 ? `نسبة النجاح ${overview.totals.passRatePct}%` : undefined"
        :loading="loading"
      />
    </div>

    <!-- Real Daily Charts -->
    <div class="charts-row">
      <KpiChart
        :title="`تسجيلات المستخدمين (آخر ${rangeToDays(range)} يوم)`"
        type="bar"
        :values="signupValues"
        color="var(--text-link)"
        unit-label="تسجيل فعلي"
      />
      <KpiChart
        :title="`محاولات التدريب والاختبار (آخر ${rangeToDays(range)} يوم)`"
        type="bar"
        :values="attemptValues"
        color="var(--text-link)"
        unit-label="محاولة فعلية"
      />
    </div>

    <!-- Distribution & Difficulty -->
    <div class="charts-row">
      <div class="chart-card">
        <h3 class="font-ar chart-title">توزيع الطلاب حسب الصف</h3>
        <div class="dist-list">
          <div v-for="item in gradeDistrib" :key="item.grade" class="dist-row">
            <span class="dist-label font-ar">{{ item.grade }}</span>
            <div class="dist-bar-wrap">
              <div class="dist-bar" :style="{ width: gradeBarWidth(item.count) }"></div>
            </div>
            <span class="dist-count font-en">{{ item.count }}</span>
          </div>
          <p v-if="!gradeDistrib.length" class="font-ar empty">لا توجد بيانات</p>
        </div>
      </div>

      <div class="chart-card">
        <h3 class="font-ar chart-title">توزيع بنك الأسئلة حسب الصعوبة</h3>
        <div v-if="overview" class="diff-grid">
          <div class="diff-box diff-box--easy">
            <span class="font-ar">سهل</span>
            <strong class="font-en">{{ overview.questionBankByDifficulty.easy }}</strong>
          </div>
          <div class="diff-box diff-box--medium">
            <span class="font-ar">متوسط</span>
            <strong class="font-en">{{ overview.questionBankByDifficulty.medium }}</strong>
          </div>
          <div class="diff-box diff-box--hard">
            <span class="font-ar">صعب</span>
            <strong class="font-en">{{ overview.questionBankByDifficulty.hard }}</strong>
          </div>
        </div>
        <p v-else class="font-ar empty">لا توجد بيانات</p>
      </div>
    </div>

    <!-- Real Funnel -->
    <div class="funnel-card">
      <h3 class="font-ar chart-title">قمع التعلّم الفعلي</h3>
      <div class="funnel">
        <div class="funnel-step" v-for="(step, i) in funnelSteps" :key="i">
          <AppIcon :name="step.icon" :size="20" color="var(--text-link)" />
          <p class="step-label font-ar">{{ step.label }}</p>
          <p class="step-value font-en">{{ step.value }}</p>
          <div
            class="step-bar"
            :style="{
              width: totalStudents > 0 ? `${Math.round((step.value / totalStudents) * 100)}%` : '0%'
            }"
          ></div>
        </div>
      </div>
    </div>

    <!-- Hardest Questions -->
    <div class="chart-card">
      <h3 class="font-ar chart-title">أصعب الأسئلة (الأكثر خطأً بين الطلاب)</h3>
      <div v-if="overview && overview.hardestQuestions.length > 0" class="hard-list">
        <div v-for="q in overview.hardestQuestions" :key="q.questionId" class="hard-row">
          <div class="hard-main">
            <p class="hard-stem font-ar">{{ q.stem }}</p>
            <div class="hard-meta">
              <AppBadge
                :variant="q.difficulty === 'hard' ? 'danger' : q.difficulty === 'medium' ? 'warning' : 'success'"
                size="sm"
              >
                {{ difficultyLabel(q.difficulty) }}
              </AppBadge>
              <span class="font-ar muted">{{ q.wrong }} خطأ من {{ q.attempts }} محاولة</span>
            </div>
          </div>
          <AppBadge variant="danger">{{ q.wrongRatePct }}% خطأ</AppBadge>
        </div>
      </div>
      <p v-else class="font-ar empty">لا توجد إحصائيات أخطاء كافية بعد.</p>
    </div>
  </div>
</template>

<style scoped>
.admin-analytics { display: flex; flex-direction: column; gap: var(--space-xl); }
.page-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-md); }
.page-header h2 { font-size: var(--text-h2); color: var(--text-primary); }
.header-actions { display: flex; gap: var(--space-sm); align-items: center; flex-wrap: wrap; }
.range-btns { display: flex; gap: var(--space-xxs); background: var(--bg-section); border-radius: var(--radius-full); padding: var(--space-xxs); }
.range-btn { padding: 6px 14px; border: none; background: none; border-radius: var(--radius-full); cursor: pointer; font-size: var(--text-caption); color: var(--text-secondary); transition: all var(--duration-fast); }
.range-btn.active { background: var(--bg-card); color: var(--text-link); font-weight: 700; box-shadow: var(--shadow-sm); }
.offline-hint { font-size: var(--text-caption); color: var(--text-muted); }

.stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-md); }
@media (max-width: 1024px) { .stats-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 600px) { .stats-grid { grid-template-columns: 1fr; } }

.charts-row { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-lg); }
@media (max-width: 900px) { .charts-row { grid-template-columns: 1fr; } }

.chart-card, .funnel-card { background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); padding: var(--space-lg); }
.chart-title { font-size: var(--text-h4); color: var(--text-primary); margin-bottom: var(--space-md); }

.dist-list { display: flex; flex-direction: column; gap: var(--space-sm); }
.dist-row { display: flex; align-items: center; gap: var(--space-sm); }
.dist-label { font-size: var(--text-caption); color: var(--text-secondary); min-width: 120px; text-align: right; }
.dist-bar-wrap { flex: 1; height: 8px; background: var(--bg-section); border-radius: var(--radius-full); overflow: hidden; }
.dist-bar { height: 100%; background: var(--color-action); border-radius: var(--radius-full); transition: width 0.5s var(--ease-smooth); }
.dist-count { font-size: var(--text-caption); color: var(--text-muted); min-width: 24px; text-align: center; }
.empty { color: var(--text-muted); text-align: center; padding: var(--space-lg); }

.diff-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-md); }
.diff-box { display: flex; flex-direction: column; align-items: center; gap: var(--space-xxs); padding: var(--space-lg); border-radius: var(--radius-md); background: var(--bg-section); }
.diff-box strong { font-size: var(--text-h1); color: var(--text-primary); }
.diff-box--easy { border-top: 3px solid var(--color-success); }
.diff-box--medium { border-top: 3px solid var(--color-warning); }
.diff-box--hard { border-top: 3px solid var(--color-error); }

.funnel { display: flex; gap: var(--space-md); flex-wrap: wrap; }
.funnel-step { flex: 1; min-width: 140px; display: flex; flex-direction: column; align-items: center; gap: var(--space-xs); padding: var(--space-md); background: var(--bg-section); border-radius: var(--radius-md); }
.step-label { font-size: var(--text-caption); color: var(--text-secondary); text-align: center; }
.step-value { font-size: var(--text-h2); font-weight: 700; color: var(--text-primary); }
.step-bar { height: 4px; background: var(--color-action); border-radius: var(--radius-full); margin-top: var(--space-xxs); min-width: 4px; transition: width 0.5s; }

.hard-list { display: flex; flex-direction: column; gap: var(--space-sm); }
.hard-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); flex-wrap: wrap; padding: var(--space-md); border-radius: var(--radius-md); background: var(--bg-section); }
.hard-main { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 6px; }
.hard-stem { font-size: var(--text-body-sm); font-weight: 600; color: var(--text-primary); }
.hard-meta { display: inline-flex; align-items: center; gap: var(--space-sm); font-size: var(--text-caption); }
.muted { color: var(--text-muted); }

.btn { display: inline-flex; align-items: center; gap: 6px; padding: var(--space-xs) 20px; border-radius: var(--radius-full); border: none; cursor: pointer; font-size: var(--text-body-sm); font-weight: 600; transition: all var(--duration-fast); }
.btn-outline { background: none; border: 1.5px solid var(--border-color); color: var(--text-secondary); }
.btn-outline:hover { border-color: var(--color-selected); color: var(--text-link); }

@media print {
  .print-hide { display: none !important; }
  .admin-analytics { padding: 0; }
}

.range-btn { min-height: 32px; }
</style>
