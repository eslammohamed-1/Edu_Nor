<script setup lang="ts">
import { onColor } from '@/lib/onColor';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAdminSettingsStore } from '@/stores/admin/adminSettings';
import { useCurriculumStore } from '@/stores/curriculum';
import { useToast } from '@/composables/useToast';
import { getApiBase } from '@/services/http/client';
import {
  fetchAdminActiveGrades,
  saveAdminActiveGrades,
  type AdminAvailableGradeItem
} from '@/services/adminSystemService';
import { GRADES_BY_STAGE, STAGE_OPTIONS } from '@/config/educationTracks';
import { downloadBackup, importAll } from '@/lib/backup';
import AppIcon from '@/components/common/AppIcon.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import type { ActiveGradeEntry, Stage } from '@/types/course';

type TabKey = 'general' | 'grades' | 'branding' | 'seo' | 'integrations' | 'features';

const route = useRoute();
const store = useAdminSettingsStore();
const curriculumStore = useCurriculumStore();
const toast = useToast();

const activeTab = ref<TabKey>(route.query.tab === 'grades' ? 'grades' : 'general');
const saved = ref(false);
const hasRemoteApi = computed(() => Boolean(getApiBase()));

// Active Grades state
const gradesLoading = ref(false);
const gradesSaving = ref(false);
const questionBankOnlyMode = ref(true);
const activeEntries = ref<ActiveGradeEntry[]>([]);
const availableGradesMap = ref<Map<string, AdminAvailableGradeItem>>(new Map());

watch(
  () => route.query.tab,
  (tab) => {
    if (tab === 'grades') activeTab.value = 'grades';
  }
);

function gradeKey(stage: Stage, grade: string) {
  return `${stage}::${grade}`;
}

function getGradeEntry(stage: Stage, grade: string): ActiveGradeEntry | undefined {
  return activeEntries.value.find((e) => e.stage === stage && e.grade === grade);
}

function isGradeSelected(stage: Stage, grade: string): boolean {
  return Boolean(getGradeEntry(stage, grade));
}

function toggleGrade(stage: Stage, grade: string) {
  const idx = activeEntries.value.findIndex((e) => e.stage === stage && e.grade === grade);
  if (idx >= 0) {
    activeEntries.value.splice(idx, 1);
  } else {
    activeEntries.value.push({ stage, grade });
  }
}

function subjectsForGrade(stage: Stage, grade: string) {
  const st = curriculumStore.stages.find((s) => s.slug === stage);
  const gr = st?.grades.find((g) => g.name === grade);
  if (!gr) return [];
  const seen = new Set<string>();
  const out: Array<{ id: string; name: string }> = [];
  for (const t of gr.terms) {
    for (const s of t.subjects) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        out.push({ id: s.id, name: s.name });
      }
    }
  }
  return out;
}

function isSubjectChecked(stage: Stage, grade: string, subjectId: string): boolean {
  const entry = getGradeEntry(stage, grade);
  if (!entry?.subjectIds || entry.subjectIds.length === 0) return false;
  return entry.subjectIds.includes(subjectId);
}

function toggleGradeSubject(stage: Stage, grade: string, subjectId: string) {
  const entry = getGradeEntry(stage, grade);
  if (!entry) return;
  const current = entry.subjectIds ? [...entry.subjectIds] : [];
  const idx = current.indexOf(subjectId);
  if (idx >= 0) current.splice(idx, 1);
  else current.push(subjectId);
  entry.subjectIds = current.length > 0 ? current : undefined;
}

async function loadActiveGrades() {
  if (!hasRemoteApi.value) return;
  gradesLoading.value = true;
  try {
    const [res] = await Promise.all([
      fetchAdminActiveGrades(),
      curriculumStore.stages.length ? Promise.resolve() : curriculumStore.hydrateFromApi()
    ]);
    if (res) {
      questionBankOnlyMode.value = res.config.questionBankOnlyMode ?? true;
      activeEntries.value = res.config.activeGrades.map((e) => ({
        stage: e.stage,
        grade: e.grade,
        ...(e.subjectIds && e.subjectIds.length > 0 ? { subjectIds: [...e.subjectIds] } : {})
      }));
      const map = new Map<string, AdminAvailableGradeItem>();
      for (const g of res.availableGrades) {
        map.set(gradeKey(g.stage, g.grade), g);
      }
      availableGradesMap.value = map;
    }
  } finally {
    gradesLoading.value = false;
  }
}

async function saveGradesConfig() {
  if (!hasRemoteApi.value) {
    toast.error('حفظ إعدادات الصفوف يتطلب الاتصال بالخادم');
    return;
  }
  gradesSaving.value = true;
  try {
    const res = await saveAdminActiveGrades({
      activeGrades: activeEntries.value,
      questionBankOnlyMode: questionBankOnlyMode.value
    });
    if (res.ok) {
      toast.success('تم حفظ إعدادات الصفوف المفعّلة بنجاح');
      await curriculumStore.hydrateFromApi();
    } else {
      toast.error(res.error ?? 'تعذّر حفظ إعدادات الصفوف');
    }
  } finally {
    gradesSaving.value = false;
  }
}

onMounted(() => {
  void loadActiveGrades();
});

function save(section: keyof typeof store.settings) {
  store.update(section, store.settings[section] as Parameters<typeof store.update>[1]);
  saved.value = true;
  setTimeout(() => (saved.value = false), 2000);
}

function resetSection(section: keyof typeof store.settings) {
  if (confirm('هل تريد استعادة الافتراضيات لهذا القسم؟')) {
    store.reset(section);
  }
}

function handleBackup() { downloadBackup(); }

function handleRestore() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json';
  input.onchange = (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (!confirm('هل تريد استعادة هذه النسخة الاحتياطية؟ سيُستبدَل كل البيانات المحفوظة.')) return;
      const result = importAll(ev.target?.result as string);
      if (result.ok) { alert(`تم استعادة ${result.keysRestored} مفتاح.`); window.location.reload(); }
      else alert('فشل الاستعادة: ' + result.error);
    };
    reader.readAsText(file);
  };
  input.click();
}

const tabs = [
  { key: 'general', label: 'عام', icon: 'Settings' },
  { key: 'grades', label: 'الصفوف المفعّلة', icon: 'Layers' },
  { key: 'branding', label: 'الهوية', icon: 'Palette' },
  { key: 'seo', label: 'SEO', icon: 'Globe' },
  { key: 'integrations', label: 'التكاملات', icon: 'Plug' },
  { key: 'features', label: 'الميزات', icon: 'ToggleLeft' }
] as const;
</script>

<template>
  <div class="admin-settings">
    <div class="page-header">
      <h2 class="font-ar">الإعدادات</h2>
      <div v-if="saved" class="saved-toast font-ar">
        <AppIcon name="Check" :size="14" /> تم الحفظ
      </div>
    </div>

    <!-- Tabs -->
    <div class="settings-tabs">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="tab-btn font-ar"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        <AppIcon :name="tab.icon" :size="16" />
        {{ tab.label }}
      </button>
    </div>

    <!-- Active Grades -->
    <div v-if="activeTab === 'grades'" class="settings-panel">
      <h3 class="panel-title font-ar">إعدادات الصفوف المفعّلة وبنك الأسئلة</h3>
      <p class="grades-hint font-ar">
        عند ترك جميع الصفوف غير محددة تصبح كل الصفوف متاحة. عند تحديد صف أو أكثر، تقتصر المنصة والتسجيل عليها وتظهر باقي الصفوف بعبارة «قريباً».
      </p>

      <div v-if="!hasRemoteApi" class="grades-offline font-ar">
        <AppIcon name="AlertTriangle" :size="16" />
        إدارة الصفوف المفعّلة تتطلب الاتصال بالخادم (`VITE_API_BASE_URL`).
      </div>

      <template v-else>
        <div class="toggle-row">
          <div>
            <p class="toggle-label font-ar">وضع بنك الأسئلة فقط</p>
            <p class="toggle-desc font-ar">يخفي مشغّل الفيديو الفارغ في صفحة الدرس ويوجّه الطالب للتدريب مباشرة</p>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" v-model="questionBankOnlyMode" />
            <span class="slider"></span>
          </label>
        </div>

        <div v-if="gradesLoading" class="grades-loading font-ar">جاري تحميل بيانات الصفوف...</div>

        <div v-else class="stages-wrap">
          <div v-for="st in STAGE_OPTIONS" :key="st.id" class="stage-box">
            <h4 class="stage-box-title font-ar">المرحلة: {{ st.label }}</h4>
            <div class="grades-grid">
              <div
                v-for="gName in GRADES_BY_STAGE[st.id]"
                :key="gName"
                class="grade-card"
                :class="{ 'grade-card--active': isGradeSelected(st.id, gName) }"
              >
                <label class="grade-check font-ar">
                  <input
                    type="checkbox"
                    :checked="isGradeSelected(st.id, gName)"
                    @change="toggleGrade(st.id, gName)"
                  />
                  <span class="grade-name">{{ gName }}</span>
                </label>

                <div class="grade-badges">
                  <AppBadge variant="info" size="sm">
                    {{ availableGradesMap.get(gradeKey(st.id, gName))?.questionsCount ?? 0 }} سؤال
                  </AppBadge>
                  <AppBadge variant="primary" size="sm">
                    {{ availableGradesMap.get(gradeKey(st.id, gName))?.coursesCount ?? 0 }} مادة
                  </AppBadge>
                </div>

                <div
                  v-if="isGradeSelected(st.id, gName) && subjectsForGrade(st.id, gName).length > 0"
                  class="grade-subjects"
                >
                  <p class="grade-subjects-label font-ar">تخصيص مواد محددة (اختياري — اتركها فارغة لإتاحة الكل):</p>
                  <div class="subj-chips">
                    <label
                      v-for="subj in subjectsForGrade(st.id, gName)"
                      :key="subj.id"
                      class="subj-chip font-ar"
                      :class="{ 'subj-chip--on': isSubjectChecked(st.id, gName, subj.id) }"
                    >
                      <input
                        type="checkbox"
                        :checked="isSubjectChecked(st.id, gName, subj.id)"
                        @change="toggleGradeSubject(st.id, gName, subj.id)"
                      />
                      <span>{{ subj.name }}</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="panel-footer">
          <button type="button" class="btn btn-ghost font-ar" @click="activeEntries = []">
            إلغاء التحديد (تفعيل كل الصفوف)
          </button>
          <button
            type="button"
            class="btn btn-primary font-ar"
            :disabled="gradesSaving"
            @click="saveGradesConfig"
          >
            {{ gradesSaving ? 'جاري الحفظ...' : 'حفظ الصفوف المفعّلة' }}
          </button>
        </div>
      </template>
    </div>

    <!-- General -->
    <div v-if="activeTab === 'general'" class="settings-panel">
      <h3 class="panel-title font-ar">الإعدادات العامة</h3>
      <div class="two-col">
        <div class="field-row">
          <label class="field-label font-ar">اسم المنصة</label>
          <input v-model="store.settings.general.platformName" class="field-input font-ar" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">البريد الإلكتروني</label>
          <input v-model="store.settings.general.contactEmail" class="field-input font-en" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">الهاتف</label>
          <input v-model="store.settings.general.phone" class="field-input font-en" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">العنوان</label>
          <input v-model="store.settings.general.address" class="field-input font-ar" />
        </div>
      </div>
      <div class="panel-footer">
        <button class="btn btn-ghost font-ar" @click="resetSection('general')">استعادة الافتراضي</button>
        <button class="btn btn-primary font-ar" @click="save('general')">حفظ</button>
      </div>
    </div>

    <!-- Branding -->
    <div v-if="activeTab === 'branding'" class="settings-panel">
      <h3 class="panel-title font-ar">الهوية البصرية</h3>
      <div class="field-row">
        <label class="field-label font-ar">رابط الشعار (Logo URL)</label>
        <input v-model="store.settings.branding.logoUrl" class="field-input font-en" placeholder="https://..." />
      </div>
      <div class="colors-row">
        <div class="field-row">
          <label class="field-label font-ar">اللون الأساسي</label>
          <input v-model="store.settings.branding.primaryColor" type="color" class="color-picker" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">لون التمييز</label>
          <input v-model="store.settings.branding.goldColor" type="color" class="color-picker" />
        </div>
      </div>
      <!-- Live Preview -->
      <div class="brand-preview">
        <p class="field-label font-ar">معاينة مباشرة</p>
        <div class="preview-card" :style="`border-top: 4px solid ${store.settings.branding.primaryColor}`">
          <span class="preview-title font-ar">{{ store.settings.general.platformName }}</span>
          <button
            class="preview-btn"
            :style="`background: ${store.settings.branding.primaryColor}; color: ${onColor(store.settings.branding.primaryColor)}`"
          >معاينة زر</button>
          <span
            class="preview-badge"
            :style="`background: ${store.settings.branding.goldColor}; color: ${onColor(store.settings.branding.goldColor)}`"
          >تمييز</span>
        </div>
      </div>
      <div class="panel-footer">
        <button class="btn btn-ghost font-ar" @click="resetSection('branding')">استعادة الافتراضي</button>
        <button class="btn btn-primary font-ar" @click="save('branding')">حفظ وتطبيق</button>
      </div>
    </div>

    <!-- SEO -->
    <div v-if="activeTab === 'seo'" class="settings-panel">
      <h3 class="panel-title font-ar">إعدادات SEO</h3>
      <div class="field-row">
        <label class="field-label font-ar">عنوان الصفحة الافتراضي</label>
        <input v-model="store.settings.seo.defaultTitle" class="field-input font-ar" />
      </div>
      <div class="field-row">
        <label class="field-label font-ar">الوصف الافتراضي</label>
        <textarea v-model="store.settings.seo.defaultDescription" class="field-input font-ar" rows="2"></textarea>
      </div>
      <div class="field-row">
        <label class="field-label font-ar">صورة OG</label>
        <input v-model="store.settings.seo.ogImageUrl" class="field-input font-en" placeholder="https://..." />
      </div>
      <div class="field-row">
        <label class="field-label font-ar">Robots</label>
        <input v-model="store.settings.seo.robots" class="field-input font-en" />
      </div>
      <!-- Google preview mock -->
      <div class="google-preview">
        <p class="gp-url font-en">https://edunor.com</p>
        <p class="gp-title font-ar">{{ store.settings.seo.defaultTitle }}</p>
        <p class="gp-desc font-ar">{{ store.settings.seo.defaultDescription }}</p>
      </div>
      <div class="panel-footer">
        <button class="btn btn-ghost font-ar" @click="resetSection('seo')">استعادة الافتراضي</button>
        <button class="btn btn-primary font-ar" @click="save('seo')">حفظ</button>
      </div>
    </div>

    <!-- Integrations -->
    <div v-if="activeTab === 'integrations'" class="settings-panel">
      <h3 class="panel-title font-ar">التكاملات</h3>
      <div class="two-col">
        <div class="field-row">
          <label class="field-label font-ar">Google Analytics ID</label>
          <input v-model="store.settings.integrations.gaId" class="field-input font-en" placeholder="G-XXXXXXXXXX" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">Meta Pixel ID</label>
          <input v-model="store.settings.integrations.metaPixelId" class="field-input font-en" placeholder="XXXXXXXXXXXXXXXX" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">SMTP Host</label>
          <input v-model="store.settings.integrations.smtpHost" class="field-input font-en" placeholder="smtp.example.com" />
        </div>
        <div class="field-row">
          <label class="field-label font-ar">SMTP User</label>
          <input v-model="store.settings.integrations.smtpUser" class="field-input font-en" />
        </div>
      </div>
      <div class="panel-footer">
        <button class="btn btn-ghost font-ar" @click="resetSection('integrations')">استعادة الافتراضي</button>
        <button class="btn btn-primary font-ar" @click="save('integrations')">حفظ</button>
      </div>
    </div>

    <!-- Features -->
    <div v-if="activeTab === 'features'" class="settings-panel">
      <h3 class="panel-title font-ar">تفعيل الميزات</h3>
      <div class="toggles-list">
        <div class="toggle-row">
          <div>
            <p class="toggle-label font-ar">وضع الصيانة</p>
            <p class="toggle-desc font-ar">يمنع الطلاب من الدخول مع إظهار رسالة صيانة</p>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" v-model="store.settings.features.maintenanceMode" />
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div>
            <p class="toggle-label font-ar">فتح التسجيل</p>
            <p class="toggle-desc font-ar">يسمح للمستخدمين الجدد بالتسجيل</p>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" v-model="store.settings.features.registrationOpen" />
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div>
            <p class="toggle-label font-ar">الكاتالوج العام</p>
            <p class="toggle-desc font-ar">يتيح عرض المواد والكورسات بدون تسجيل دخول</p>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" v-model="store.settings.features.publicCatalog" />
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div>
            <p class="toggle-label font-ar">الوضع الداكن افتراضياً</p>
            <p class="toggle-desc font-ar">يبدأ المستخدمون الجدد بالوضع الداكن</p>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" v-model="store.settings.features.darkModeDefault" />
            <span class="slider"></span>
          </label>
        </div>
      </div>
      <div class="panel-footer">
        <button class="btn btn-primary font-ar" @click="save('features')">حفظ</button>
      </div>
    </div>

    <!-- Backup -->
    <div class="backup-card">
      <h3 class="panel-title font-ar">النسخ الاحتياطية</h3>
      <div class="backup-actions">
        <button class="btn btn-outline font-ar" @click="handleBackup">
          <AppIcon name="Download" :size="14" /> تصدير نسخة احتياطية
        </button>
        <button class="btn btn-outline font-ar" @click="handleRestore">
          <AppIcon name="Upload" :size="14" /> استيراد نسخة احتياطية
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-settings { display: flex; flex-direction: column; gap: var(--space-lg); }
.page-header { display: flex; align-items: center; justify-content: space-between; }
.page-header h2 { font-size: var(--text-h2); color: var(--text-primary); }
.saved-toast { display: flex; align-items: center; gap: 6px; padding: 6px 14px; background: var(--tint-success); color: var(--text-success); border-radius: var(--radius-full); font-size: var(--text-caption); font-weight: 600; }

.settings-tabs { display: flex; gap: var(--space-xxs); background: var(--bg-section); border-radius: var(--radius-md); padding: var(--space-xxs); flex-wrap: wrap; }
.tab-btn { display: flex; align-items: center; gap: 6px; padding: var(--space-xs) var(--space-md); border: none; background: none; border-radius: var(--radius-sm); cursor: pointer; font-size: var(--text-body-sm); color: var(--text-secondary); transition: all var(--duration-fast); }
.tab-btn.active { background: var(--bg-card); color: var(--text-link); font-weight: 700; box-shadow: var(--shadow-sm); }

.settings-panel { background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); padding: var(--space-xl); display: flex; flex-direction: column; gap: var(--space-md); }
.panel-title { font-size: var(--text-h4); color: var(--text-primary); margin-bottom: var(--space-xxs); }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-md); }
@media (max-width: 600px) { .two-col { grid-template-columns: 1fr; } }
.field-row { display: flex; flex-direction: column; gap: 6px; }
.field-label { font-size: var(--text-caption); font-weight: 600; color: var(--text-secondary); }
.field-input { padding: var(--space-sm) 14px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); background-color: var(--bg-input); color: var(--text-primary); font-size: var(--text-body-sm); outline: none; resize: vertical; }
.field-input:focus { border-color: var(--focus-color); }
.color-picker { width: 60px; height: 40px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); cursor: pointer; padding: 2px; }
.colors-row { display: flex; gap: var(--space-xl); flex-wrap: wrap; }
.panel-footer { display: flex; gap: var(--space-sm); justify-content: flex-end; padding-top: var(--space-sm); border-top: 1px solid var(--border-color); margin-top: var(--space-sm); }

.brand-preview { padding: var(--space-md); background: var(--bg-section); border-radius: var(--radius-md); }
.preview-card { display: flex; align-items: center; justify-content: space-between; background: var(--bg-card); border-radius: var(--radius-sm); padding: var(--space-md); margin-top: var(--space-xs); }
.preview-title { font-weight: 700; color: var(--text-primary); }
.preview-btn { border: none; cursor: pointer; min-height: 36px; padding: 6px 14px; border-radius: var(--radius-full); font-size: var(--text-body-sm); font-weight: 600; }
.preview-badge { display: inline-block; margin-inline-start: var(--space-xs); padding: 2px var(--space-sm); border-radius: var(--radius-full); font-size: var(--text-caption); font-weight: 600; }

.google-preview { padding: var(--space-md); background: var(--bg-section); border-radius: var(--radius-md); border: 1px solid var(--border-color); }
.gp-url { font-size: var(--text-caption); color: var(--text-success); }
.gp-title { font-size: var(--text-body); color: #1a0dab; margin: 2px 0; text-decoration: underline; cursor: pointer; }
[data-theme="dark"] .gp-title { color: #8ab4f8; }
.gp-desc { font-size: var(--text-caption); color: var(--text-muted); }

.toggles-list { display: flex; flex-direction: column; gap: var(--space-md); }
.toggle-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-md) 0; border-bottom: 1px solid var(--border-color); }
.toggle-row:last-child { border-bottom: none; }
.toggle-label { font-size: var(--text-body-sm); font-weight: 600; color: var(--text-primary); margin-bottom: 2px; }
.toggle-desc { font-size: var(--text-caption); color: var(--text-muted); }
.toggle-switch { position: relative; width: 44px; height: 24px; flex-shrink: 0; }
.toggle-switch input { opacity: 0; width: 0; height: 0; }
.slider { position: absolute; inset: 0; background: var(--border-color); border-radius: var(--radius-full); cursor: pointer; transition: background var(--duration-fast); }
.slider::before { content: ''; position: absolute; width: 18px; height: 18px; left: 3px; top: 3px; background: #fff; border-radius: 50%; transition: transform var(--duration-fast); }
.toggle-switch input:checked + .slider { background: var(--color-selected); }
.toggle-switch input:checked + .slider::before { transform: translateX(20px); }

.backup-card { background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); padding: var(--space-lg); }
.backup-actions { display: flex; gap: var(--space-sm); flex-wrap: wrap; margin-top: var(--space-md); }

.btn { display: inline-flex; align-items: center; gap: 6px; padding: var(--space-xs) 20px; border-radius: var(--radius-full); border: none; cursor: pointer; font-size: var(--text-body-sm); font-weight: 600; transition: all var(--duration-fast); }
.btn-primary { background: var(--color-action); color: var(--color-on-action); }
.btn-primary:hover { background: var(--color-action-hover); }
.btn-ghost { background: transparent; color: var(--text-secondary); border: 1px solid var(--border-color); }
.btn-ghost:hover { background: var(--bg-section); }
.btn-outline { background: none; border: 1.5px solid var(--border-color); color: var(--text-secondary); }
.btn-outline:hover { border-color: var(--color-selected); color: var(--text-link); }

.grades-hint { font-size: var(--text-body-sm); color: var(--text-secondary); line-height: 1.6; }
.grades-offline { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-md); border-radius: var(--radius-sm); background: color-mix(in srgb, var(--color-warning) 12%, transparent); color: var(--text-primary); font-size: var(--text-body-sm); }
.grades-loading { padding: var(--space-xl); text-align: center; color: var(--text-muted); }
.stages-wrap { display: flex; flex-direction: column; gap: var(--space-lg); }
.stage-box { border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: var(--space-md); background: var(--bg-section); display: flex; flex-direction: column; gap: var(--space-md); }
.stage-box-title { font-size: var(--text-body-sm); font-weight: 700; color: var(--text-brand); }
.grades-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--space-sm); }
.grade-card { background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: var(--radius-sm); padding: var(--space-sm) var(--space-md); display: flex; flex-direction: column; gap: var(--space-xs); transition: border-color var(--duration-fast); }
.grade-card--active { border-color: var(--color-selected-border); background: var(--tint-selected); }
.grade-check { display: flex; align-items: center; gap: var(--space-xs); cursor: pointer; font-weight: 600; color: var(--text-primary); font-size: var(--text-body-sm); }
.grade-badges { display: flex; gap: 6px; flex-wrap: wrap; }
.grade-subjects { border-top: 1px dashed var(--border-color); padding-top: var(--space-xs); display: flex; flex-direction: column; gap: 6px; }
.grade-subjects-label { font-size: var(--text-caption); color: var(--text-muted); }
.subj-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.subj-chip { display: inline-flex; align-items: center; gap: var(--space-xxs); padding: 2px var(--space-xs); border-radius: var(--radius-full); border: 1px solid var(--border-color); font-size: var(--text-caption); cursor: pointer; background: var(--bg-section); color: var(--text-secondary); }
.subj-chip--on { border-color: var(--color-selected); background: var(--tint-selected); color: var(--text-link); font-weight: 600; }
</style>
