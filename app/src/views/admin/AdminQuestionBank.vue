<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useCurriculumStore } from '@/stores/curriculum';
import { useToast } from '@/composables/useToast';
import { getApiBase } from '@/services/http/client';
import {
  bulkUpdateAdminQuestions,
  createAdminQuestion,
  deleteAdminQuestion,
  downloadQuestionTemplate,
  fetchAdminQuestions,
  importAdminQuestions,
  updateAdminQuestion,
  updateAdminQuestionStatus,
  type AdminQuestionBankItem,
  type AdminQuestionBankStats,
  type ImportDefaults,
  type ImportQuestionsResult,
  type QuestionBankStatus
} from '@/services/adminQuestionBankService';
import { GRADES_BY_STAGE, STAGE_OPTIONS } from '@/config/educationTracks';
import AppIcon from '@/components/common/AppIcon.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import AppButton from '@/components/common/AppButton.vue';
import AppModal from '@/components/common/AppModal.vue';
import ConfirmDialog from '@/components/admin/shared/ConfirmDialog.vue';
import type { LessonInfo, Stage } from '@/types/course';
import type { QuestionDifficulty, QuestionType } from '@/types/quiz';

const curriculumStore = useCurriculumStore();
const toast = useToast();
const hasRemoteApi = computed(() => Boolean(getApiBase()));

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: 'mcq', label: 'اختيار من متعدد (MCQ)' },
  { value: 'mrq', label: 'متعدد الإجابات (MRQ)' },
  { value: 'gap', label: 'أكمل الفراغ (Gap)' },
  { value: 'ordering', label: 'ترتيب (Ordering)' },
  { value: 'matching', label: 'توصيل (Matching)' },
  { value: 'string', label: 'إجابة نصية قصيرة' },
  { value: 'input', label: 'إدخال رقمي/قصير' },
  { value: 'frq', label: 'سؤال مقالي (FRQ)' },
  { value: 'counting', label: 'عدّ (Counting)' },
  { value: 'opinion', label: 'رأي (غير مصحح)' },
  { value: 'gmrq', label: 'اختيار مجموعات (GMRQ)' },
  { value: 'puzzle', label: 'بازل (Puzzle)' },
  { value: 'multipart', label: 'مركّب (Multipart)' }
];

const CHOICE_TYPES = new Set<QuestionType>(['mcq', 'mrq', 'gap', 'ordering', 'opinion']);
const TEXT_ANSWER_TYPES = new Set<QuestionType>(['string', 'input', 'frq', 'counting']);
const COMPLEX_JSON_TYPES = new Set<QuestionType>(['gmrq', 'puzzle', 'multipart']);

// List state
const loading = ref(false);
const items = ref<AdminQuestionBankItem[]>([]);
const total = ref(0);
const stats = ref<AdminQuestionBankStats>({ total: 0, published: 0, draft: 0, archived: 0 });
const page = ref(1);
const pageSize = 25;

// Filters
const filters = reactive({
  search: '',
  stage: '' as '' | Stage,
  grade: '',
  subjectId: '',
  type: '',
  difficulty: '' as '' | QuestionDifficulty,
  status: '' as '' | QuestionBankStatus
});

// Selection for bulk actions
const selectedIds = ref<Set<string>>(new Set());
const bulkBusy = ref(false);

// Catalog helpers
interface SubjectOption {
  id: string;
  name: string;
  lessons: LessonInfo[];
}

/** مواد صف محدد (وترم محدد إن وُجد)؛ بلا صف: كل المواد بلا وحدات، لأن الوحدات تختلف من صف لآخر. */
function subjectOptions(grade: string, term?: number): SubjectOption[] {
  const grades = curriculumStore.stages.flatMap((st) => st.grades);
  if (!grade) {
    const names = new Map<string, string>();
    for (const gr of grades) {
      for (const s of curriculumStore.subjectsOfGrade(gr)) names.set(s.id, s.name);
    }
    return [...names].map(([id, name]) => ({ id, name, lessons: [] }));
  }
  const found = grades.find((g) => g.name === grade);
  if (term == null) return curriculumStore.subjectsOfGrade(found);
  return found?.terms.find((t) => t.order === term)?.subjects ?? [];
}

const allSubjects = computed(() => subjectOptions(''));

function chapterOptions(subject: SubjectOption | undefined) {
  const map = new Map<string, { id: string; title: string }>();
  for (const l of subject?.lessons ?? []) {
    if (l.chapterId && !map.has(l.chapterId)) {
      map.set(l.chapterId, { id: l.chapterId, title: l.unitTitle || 'وحدة' });
    }
  }
  return [...map.values()];
}

function lessonOptions(subject: SubjectOption | undefined, chapterId: string) {
  const lessons = subject?.lessons ?? [];
  return chapterId ? lessons.filter((l) => l.chapterId === chapterId) : lessons;
}

/** بعد تغيير الصف أو الترم: امسح الاختيارات التي لم تعد موجودة. */
function dropStalePlace(
  target: { subjectId: string; chapterId: string; lessonId: string },
  subjects: SubjectOption[]
) {
  const subject = subjects.find((s) => s.id === target.subjectId);
  if (!subject) target.subjectId = '';
  if (!subject?.lessons.some((l) => l.chapterId === target.chapterId)) target.chapterId = '';
  if (!subject?.lessons.some((l) => l.id === target.lessonId)) target.lessonId = '';
}

const subjectNameMap = computed(() => {
  const m = new Map<string, string>();
  for (const s of allSubjects.value) m.set(s.id, s.name);
  return m;
});

const filterGrades = computed(() =>
  filters.stage ? GRADES_BY_STAGE[filters.stage] : Object.values(GRADES_BY_STAGE).flat()
);

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));
const allOnPageSelected = computed(
  () => items.value.length > 0 && items.value.every((i) => selectedIds.value.has(i.id))
);

function stageArabic(stage: string) {
  return STAGE_OPTIONS.find((s) => s.id === stage)?.label ?? stage;
}

function difficultyArabic(d: string) {
  if (d === 'easy') return 'سهل';
  if (d === 'hard') return 'صعب';
  return 'متوسط';
}

function statusArabic(s: QuestionBankStatus) {
  if (s === 'published') return 'منشور';
  if (s === 'archived') return 'مؤرشف';
  return 'مسودة';
}

function statusVariant(s: QuestionBankStatus): 'success' | 'warning' | 'info' {
  if (s === 'published') return 'success';
  if (s === 'archived') return 'info';
  return 'warning';
}

async function loadQuestions() {
  if (!hasRemoteApi.value) return;
  loading.value = true;
  try {
    const res = await fetchAdminQuestions({
      ...(filters.search.trim() ? { search: filters.search.trim() } : {}),
      ...(filters.stage ? { stage: filters.stage } : {}),
      ...(filters.grade ? { grade: filters.grade } : {}),
      ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      limit: pageSize,
      offset: (page.value - 1) * pageSize
    });
    items.value = res.items;
    total.value = res.total;
    stats.value = res.stats;
    selectedIds.value = new Set();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحميل الأسئلة');
  } finally {
    loading.value = false;
  }
}

watch(
  () => [filters.stage, filters.grade, filters.subjectId, filters.type, filters.difficulty, filters.status],
  () => {
    page.value = 1;
    void loadQuestions();
  }
);

function toggleSelectAll() {
  const next = new Set(selectedIds.value);
  if (allOnPageSelected.value) {
    for (const item of items.value) next.delete(item.id);
  } else {
    for (const item of items.value) next.add(item.id);
  }
  selectedIds.value = next;
}

function toggleSelectOne(id: string) {
  const next = new Set(selectedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selectedIds.value = next;
}

async function runBulk(patch: { status?: QuestionBankStatus; isFreePreview?: boolean }) {
  const ids = [...selectedIds.value];
  if (!ids.length) return;
  bulkBusy.value = true;
  try {
    const res = await bulkUpdateAdminQuestions({ ids, ...patch });
    toast.success(`تم تحديث ${res.count} سؤال`);
    await loadQuestions();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر التحديث الجماعي');
  } finally {
    bulkBusy.value = false;
  }
}

async function quickTogglePublish(item: AdminQuestionBankItem) {
  const nextStatus: QuestionBankStatus = item.status === 'published' ? 'draft' : 'published';
  try {
    await updateAdminQuestionStatus(item.id, { status: nextStatus });
    toast.success(nextStatus === 'published' ? 'تم نشر السؤال' : 'تم تحويل السؤال إلى مسودة');
    await loadQuestions();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحديث الحالة');
  }
}

// Delete confirm
const deleteDialog = reactive({ open: false, id: '', stem: '' });
function promptDelete(item: AdminQuestionBankItem) {
  deleteDialog.open = true;
  deleteDialog.id = item.id;
  deleteDialog.stem = item.stem.slice(0, 60);
}
async function confirmDelete() {
  try {
    await deleteAdminQuestion(deleteDialog.id);
    toast.success('تم حذف السؤال');
    deleteDialog.open = false;
    await loadQuestions();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر حذف السؤال');
  }
}

// ── Create / Edit Modal ──────────────────────────────────
const formOpen = ref(false);
const formSaving = ref(false);
const editingId = ref<string | null>(null);

const form = reactive({
  stage: 'secondary' as Stage,
  grade: 'الصف الثالث الثانوي',
  term: 1,
  subjectId: '',
  chapterId: '',
  lessonId: '',
  type: 'mcq' as QuestionType,
  difficulty: 'medium' as QuestionDifficulty,
  points: 1,
  status: 'published' as QuestionBankStatus,
  isFreePreview: false,
  sourceTag: '',
  tagsText: '',
  stem: '',
  explanation: '',
  answer: '',
  unit: '',
  choices: [] as Array<{ id: string; label: string; isCorrect: boolean }>,
  pairs: [] as Array<{ id: string; left: string; right: string }>,
  rawJson: '{}'
});

const formGrades = computed(() => GRADES_BY_STAGE[form.stage] ?? []);
const formSubjects = computed(() => subjectOptions(form.grade, form.term));
const formSubject = computed(() => formSubjects.value.find((s) => s.id === form.subjectId));
const formChapters = computed(() => chapterOptions(formSubject.value));
const formLessons = computed(() => lessonOptions(formSubject.value, form.chapterId));
watch(formSubjects, (subjects) => dropStalePlace(form, subjects));
const jsonPayloadError = computed(() => {
  if (!COMPLEX_JSON_TYPES.has(form.type)) return '';
  try {
    const parsed = JSON.parse(form.rawJson) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return 'يجب أن يكون JSON عبارة عن كائن { ... }';
    }
    return '';
  } catch {
    return 'صيغة JSON غير صالحة';
  }
});

watch(
  () => form.stage,
  (st) => {
    const allowed = GRADES_BY_STAGE[st] ?? [];
    if (!allowed.includes(form.grade)) {
      form.grade = allowed[0] ?? '';
    }
  }
);

function resetDefaultChoices() {
  form.choices = [
    { id: 'a', label: '', isCorrect: true },
    { id: 'b', label: '', isCorrect: false },
    { id: 'c', label: '', isCorrect: false },
    { id: 'd', label: '', isCorrect: false }
  ];
}

function resetDefaultPairs() {
  form.pairs = [
    { id: 'p1', left: '', right: '' },
    { id: 'p2', left: '', right: '' }
  ];
}

function openCreateModal() {
  editingId.value = null;
  form.stage = 'secondary';
  form.grade = GRADES_BY_STAGE.secondary[2] ?? 'الصف الثالث الثانوي';
  form.term = 1;
  form.subjectId = '';
  form.chapterId = '';
  form.lessonId = '';
  form.type = 'mcq';
  form.difficulty = 'medium';
  form.points = 1;
  form.status = 'published';
  form.isFreePreview = false;
  form.sourceTag = '';
  form.tagsText = '';
  form.stem = '';
  form.explanation = '';
  form.answer = '';
  form.unit = '';
  resetDefaultChoices();
  resetDefaultPairs();
  form.rawJson = '{}';
  formOpen.value = true;
}

function openEditModal(item: AdminQuestionBankItem) {
  editingId.value = item.id;
  form.stage = item.stage;
  form.grade = item.grade;
  form.term = item.term ?? 1;
  form.subjectId = item.subjectId ?? '';
  form.chapterId = item.chapterId ?? '';
  form.lessonId = item.lessonId ?? '';
  form.type = item.type;
  form.difficulty = item.difficulty;
  form.points = item.points;
  form.status = item.status;
  form.isFreePreview = item.isFreePreview;
  form.sourceTag = item.sourceTag ?? '';
  form.tagsText = (item.tags ?? []).join(', ');
  form.stem = item.stem;
  form.explanation = item.explanation ?? '';
  form.answer = typeof item.payloadJson.answer === 'string' ? item.payloadJson.answer : '';
  form.unit = typeof item.payloadJson.unit === 'string' ? item.payloadJson.unit : '';

  const rawChoices = item.payloadJson.choices;
  if (Array.isArray(rawChoices) && rawChoices.length > 0) {
    form.choices = rawChoices.map((c, idx) => {
      const rec = c as Record<string, unknown>;
      return {
        id: String(rec.id ?? String.fromCharCode(97 + idx)),
        label: String(rec.label ?? ''),
        isCorrect: Boolean(rec.isCorrect)
      };
    });
  } else {
    resetDefaultChoices();
  }

  const rawPairs = item.payloadJson.pairs;
  if (Array.isArray(rawPairs) && rawPairs.length > 0) {
    form.pairs = rawPairs.map((p, idx) => {
      const rec = p as Record<string, unknown>;
      return {
        id: String(rec.id ?? `p${idx + 1}`),
        left: String(rec.left ?? ''),
        right: String(rec.right ?? '')
      };
    });
  } else {
    resetDefaultPairs();
  }

  form.rawJson = JSON.stringify(item.payloadJson ?? {}, null, 2);
  formOpen.value = true;
}

function addChoice() {
  const nextId = String.fromCharCode(97 + (form.choices.length % 26)) + (form.choices.length >= 26 ? form.choices.length : '');
  form.choices.push({ id: nextId, label: '', isCorrect: false });
}

function removeChoice(idx: number) {
  if (form.choices.length <= 2) return;
  form.choices.splice(idx, 1);
}

function setSingleCorrectChoice(idx: number) {
  form.choices.forEach((c, i) => {
    c.isCorrect = i === idx;
  });
}

function addPair() {
  form.pairs.push({ id: `p${form.pairs.length + 1}`, left: '', right: '' });
}

function removePair(idx: number) {
  if (form.pairs.length <= 2) return;
  form.pairs.splice(idx, 1);
}

async function saveQuestion() {
  if (!form.stem.trim()) {
    toast.error('نص السؤال مطلوب');
    return;
  }
  if (COMPLEX_JSON_TYPES.has(form.type) && jsonPayloadError.value) {
    toast.error(jsonPayloadError.value);
    return;
  }

  const payload: Record<string, unknown> = {
    stage: form.stage,
    grade: form.grade,
    term: form.term,
    subjectId: form.subjectId || '',
    chapterId: form.chapterId || '',
    lessonId: form.lessonId || '',
    type: form.type,
    difficulty: form.difficulty,
    points: form.points,
    status: form.status,
    isFreePreview: form.isFreePreview,
    sourceTag: form.sourceTag.trim() || undefined,
    tags: form.tagsText
      .split(/[,،]+/)
      .map((t) => t.trim())
      .filter(Boolean),
    stem: form.stem.trim(),
    explanation: form.explanation.trim()
  };

  if (CHOICE_TYPES.has(form.type)) {
    payload.choices = form.choices.filter((c) => c.label.trim() !== '');
  } else if (TEXT_ANSWER_TYPES.has(form.type)) {
    payload.answer = form.answer.trim();
    if (form.unit.trim()) payload.unit = form.unit.trim();
  } else if (form.type === 'matching') {
    payload.pairs = form.pairs.filter((p) => p.left.trim() !== '' && p.right.trim() !== '');
  } else if (COMPLEX_JSON_TYPES.has(form.type)) {
    payload.payloadJson = JSON.parse(form.rawJson) as Record<string, unknown>;
  }

  formSaving.value = true;
  try {
    if (editingId.value) {
      await updateAdminQuestion(editingId.value, payload);
      toast.success('تم تحديث السؤال بنجاح');
    } else {
      await createAdminQuestion(payload);
      toast.success('تم إضافة السؤال بنجاح');
    }
    formOpen.value = false;
    await loadQuestions();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر حفظ السؤال');
  } finally {
    formSaving.value = false;
  }
}

// ── Bulk Importer Modal ──────────────────────────────────
const importOpen = ref(false);
const importFormat = ref<'xlsx' | 'csv' | 'json'>('xlsx');
const importContent = ref('');
const importFileName = ref('');
const importBusy = ref(false);
const importResult = ref<ImportQuestionsResult | null>(null);
const importDefaults = reactive({
  stage: '' as '' | Stage,
  grade: '',
  subjectId: '',
  chapterId: '',
  lessonId: '',
  status: 'draft' as QuestionBankStatus,
  sourceTag: '',
  isFreePreview: false
});

const importGrades = computed(() =>
  importDefaults.stage ? GRADES_BY_STAGE[importDefaults.stage] : Object.values(GRADES_BY_STAGE).flat()
);
const importSubjects = computed(() => subjectOptions(importDefaults.grade));
const importSubject = computed(() =>
  importSubjects.value.find((s) => s.id === importDefaults.subjectId)
);
const importChapters = computed(() => chapterOptions(importSubject.value));
const importLessons = computed(() => lessonOptions(importSubject.value, importDefaults.chapterId));
watch(importSubjects, (subjects) => dropStalePlace(importDefaults, subjects));

function openImportModal() {
  importResult.value = null;
  importContent.value = '';
  importFileName.value = '';
  importFormat.value = 'xlsx';
  importOpen.value = true;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function onImportFilePicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  importFileName.value = file.name;
  importResult.value = null;

  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    importFormat.value = 'xlsx';
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        importContent.value = arrayBufferToBase64(reader.result);
      }
    };
    reader.readAsArrayBuffer(file);
  } else if (lower.endsWith('.json')) {
    importFormat.value = 'json';
    const reader = new FileReader();
    reader.onload = () => {
      importContent.value = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsText(file, 'utf-8');
  } else {
    importFormat.value = 'csv';
    const reader = new FileReader();
    reader.onload = () => {
      importContent.value = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsText(file, 'utf-8');
  }
}

function buildDefaultsPayload(): ImportDefaults {
  return {
    ...(importDefaults.stage ? { stage: importDefaults.stage } : {}),
    ...(importDefaults.grade ? { grade: importDefaults.grade } : {}),
    ...(importDefaults.subjectId ? { subjectId: importDefaults.subjectId } : {}),
    ...(importDefaults.chapterId ? { chapterId: importDefaults.chapterId } : {}),
    ...(importDefaults.lessonId ? { lessonId: importDefaults.lessonId } : {}),
    status: importDefaults.status,
    ...(importDefaults.sourceTag.trim() ? { sourceTag: importDefaults.sourceTag.trim() } : {}),
    ...(importDefaults.isFreePreview ? { isFreePreview: true } : {})
  };
}

async function runImport(dryRun: boolean) {
  if (!importContent.value.trim()) {
    toast.error('اختر ملفاً أو الصق البيانات أولاً');
    return;
  }
  importBusy.value = true;
  try {
    const res = await importAdminQuestions({
      format: importFormat.value,
      content: importContent.value,
      dryRun,
      defaults: buildDefaultsPayload()
    });
    importResult.value = res;
    if (!dryRun && res.importedCount > 0) {
      toast.success(`تم استيراد ${res.importedCount} سؤال بنجاح`);
      importOpen.value = false;
      await loadQuestions();
    } else if (dryRun) {
      if (res.invalidCount === 0) toast.success(`الفحص ناجح: ${res.validCount} سؤال جاهز للاستيراد`);
      else toast.warning(`تم فحص ${res.totalRows} صف: ${res.validCount} صالح و${res.invalidCount} به أخطاء`);
    } else if (res.error) {
      toast.error(res.error);
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'فشل الاستيراد');
  } finally {
    importBusy.value = false;
  }
}

async function handleDownloadTemplate(fmt: 'xlsx' | 'csv' | 'json') {
  try {
    await downloadQuestionTemplate(fmt);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحميل القالب');
  }
}

// ما يُضاف أو يُحذف هنا يغيّر المواد الظاهرة في الموقع
onBeforeUnmount(() => {
  void curriculumStore.hydrateFromApi(undefined, { fresh: true });
});

onMounted(async () => {
  if (!curriculumStore.stages.length) {
    await curriculumStore.hydrateFromApi();
  }
  await loadQuestions();
});
</script>

<template>
  <div class="admin-qb">
    <div class="page-header">
      <div>
        <h2 class="font-ar">بنك الأسئلة</h2>
        <p class="page-sub font-ar">
          إجمالي <strong class="font-en">{{ stats.total }}</strong> ·
          منشور <strong class="font-en">{{ stats.published }}</strong> ·
          مسودة <strong class="font-en">{{ stats.draft }}</strong> ·
          مؤرشف <strong class="font-en">{{ stats.archived }}</strong>
        </p>
      </div>
      <div class="header-actions">
        <AppButton variant="secondary" :disabled="!hasRemoteApi" @click="openImportModal">
          <AppIcon name="FileSpreadsheet" :size="16" />
          <span>استيراد جماعي (Excel / CSV / JSON)</span>
        </AppButton>
        <AppButton :disabled="!hasRemoteApi" @click="openCreateModal">
          <AppIcon name="Plus" :size="16" />
          <span>سؤال جديد</span>
        </AppButton>
      </div>
    </div>

    <div v-if="!hasRemoteApi" class="offline-banner font-ar">
      <AppIcon name="AlertTriangle" :size="18" />
      إدارة بنك الأسئلة والاستيراد الجماعي تتطلب الاتصال بالخادم (`VITE_API_BASE_URL`).
    </div>

    <template v-else>
      <!-- Filters -->
      <div class="filters-card">
        <input
          v-model="filters.search"
          type="search"
          class="f-input f-search font-ar"
          placeholder="ابحث في نص السؤال أو الشرح أو المصدر..."
          @keyup.enter="page = 1; loadQuestions()"
        />
        <select v-model="filters.stage" class="f-select font-ar">
          <option value="">كل المراحل</option>
          <option v-for="st in STAGE_OPTIONS" :key="st.id" :value="st.id">{{ st.label }}</option>
        </select>
        <select v-model="filters.grade" class="f-select font-ar">
          <option value="">كل الصفوف</option>
          <option v-for="g in filterGrades" :key="g" :value="g">{{ g }}</option>
        </select>
        <select v-model="filters.subjectId" class="f-select font-ar">
          <option value="">كل المواد</option>
          <option v-for="s in allSubjects" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
        <select v-model="filters.type" class="f-select font-ar">
          <option value="">كل الأنواع</option>
          <option v-for="t in QUESTION_TYPE_OPTIONS" :key="t.value" :value="t.value">{{ t.label }}</option>
        </select>
        <select v-model="filters.difficulty" class="f-select font-ar">
          <option value="">كل الصعوبات</option>
          <option value="easy">سهل</option>
          <option value="medium">متوسط</option>
          <option value="hard">صعب</option>
        </select>
        <select v-model="filters.status" class="f-select font-ar">
          <option value="">كل الحالات</option>
          <option value="published">منشور</option>
          <option value="draft">مسودة</option>
          <option value="archived">مؤرشف</option>
        </select>
        <button type="button" class="icon-btn" title="تحديث" @click="loadQuestions">
          <AppIcon name="RefreshCw" :size="16" />
        </button>
      </div>

      <!-- Bulk Action Bar -->
      <div v-if="selectedIds.size > 0" class="bulk-bar font-ar">
        <span>تم تحديد <strong class="font-en">{{ selectedIds.size }}</strong> سؤال:</span>
        <div class="bulk-actions">
          <button type="button" class="btn-mini btn-mini--ok" :disabled="bulkBusy" @click="runBulk({ status: 'published' })">نشر</button>
          <button type="button" class="btn-mini" :disabled="bulkBusy" @click="runBulk({ status: 'draft' })">تحويل لمسودة</button>
          <button type="button" class="btn-mini" :disabled="bulkBusy" @click="runBulk({ status: 'archived' })">أرشفة</button>
          <button type="button" class="btn-mini btn-mini--gold" :disabled="bulkBusy" @click="runBulk({ isFreePreview: true })">إتاحة كمعاينة مجانية</button>
        </div>
      </div>

      <!-- Table -->
      <div class="table-card">
        <div v-if="loading" class="table-state font-ar">جاري تحميل الأسئلة...</div>
        <div v-else-if="items.length === 0" class="table-state font-ar">
          <AppIcon name="Database" :size="40" color="var(--text-muted)" />
          <p>لا توجد أسئلة مطابقة للفلاتر الحالية.</p>
          <AppButton variant="secondary" @click="openImportModal">استيراد أسئلة الآن</AppButton>
        </div>
        <div v-else class="table-scroll">
          <table class="qb-table font-ar">
            <thead>
              <tr>
                <th class="col-check">
                  <input type="checkbox" :checked="allOnPageSelected" @change="toggleSelectAll" />
                </th>
                <th>نص السؤال</th>
                <th>المرحلة / الصف / المادة</th>
                <th>النوع</th>
                <th>الصعوبة</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in items" :key="item.id">
                <td class="col-check">
                  <input
                    type="checkbox"
                    :checked="selectedIds.has(item.id)"
                    @change="toggleSelectOne(item.id)"
                  />
                </td>
                <td class="col-stem">
                  <div class="stem-text">{{ item.stem }}</div>
                  <div class="stem-sub">
                    <AppBadge v-if="item.isFreePreview" variant="gold" size="sm">مجاني</AppBadge>
                    <span v-if="item.sourceTag" class="source-tag font-en">{{ item.sourceTag }}</span>
                  </div>
                </td>
                <td class="col-ctx">
                  <div>{{ stageArabic(item.stage) }} — {{ item.grade }}</div>
                  <div class="muted">{{ item.subjectId ? (subjectNameMap.get(item.subjectId) ?? item.subjectId) : 'بدون مادة' }}</div>
                </td>
                <td><AppBadge variant="primary" size="sm">{{ item.type }}</AppBadge></td>
                <td>
                  <AppBadge
                    :variant="item.difficulty === 'hard' ? 'danger' : item.difficulty === 'medium' ? 'warning' : 'success'"
                    size="sm"
                  >
                    {{ difficultyArabic(item.difficulty) }}
                  </AppBadge>
                </td>
                <td>
                  <AppBadge :variant="statusVariant(item.status)" size="sm">
                    {{ statusArabic(item.status) }}
                  </AppBadge>
                </td>
                <td class="col-actions">
                  <button type="button" class="row-btn" title="تعديل" @click="openEditModal(item)">
                    <AppIcon name="Pencil" :size="15" />
                  </button>
                  <button
                    type="button"
                    class="row-btn"
                    :title="item.status === 'published' ? 'تحويل لمسودة' : 'نشر'"
                    @click="quickTogglePublish(item)"
                  >
                    <AppIcon :name="item.status === 'published' ? 'EyeOff' : 'Eye'" :size="15" />
                  </button>
                  <button type="button" class="row-btn row-btn--danger" title="حذف" @click="promptDelete(item)">
                    <AppIcon name="Trash2" :size="15" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="totalPages > 1" class="pagination font-ar">
          <button
            type="button"
            class="btn-mini"
            :disabled="page <= 1"
            @click="page--; loadQuestions()"
          >
            السابق
          </button>
          <span>صفحة <strong class="font-en">{{ page }}</strong> من <strong class="font-en">{{ totalPages }}</strong></span>
          <button
            type="button"
            class="btn-mini"
            :disabled="page >= totalPages"
            @click="page++; loadQuestions()"
          >
            التالي
          </button>
        </div>
      </div>
    </template>

    <!-- Create / Edit Modal -->
    <AppModal
      :show="formOpen"
      :title="editingId ? 'تعديل سؤال' : 'إضافة سؤال جديد'"
      size="lg"
      @close="formOpen = false"
    >
      <div class="modal-form font-ar">
        <div class="grid-3">
          <label class="field">
            <span>المرحلة</span>
            <select v-model="form.stage" class="f-select">
              <option v-for="st in STAGE_OPTIONS" :key="st.id" :value="st.id">{{ st.label }}</option>
            </select>
          </label>
          <label class="field">
            <span>الصف</span>
            <select v-model="form.grade" class="f-select">
              <option v-for="g in formGrades" :key="g" :value="g">{{ g }}</option>
            </select>
          </label>
          <label class="field">
            <span>الترم</span>
            <select v-model.number="form.term" class="f-select">
              <option :value="1">الترم الأول</option>
              <option :value="2">الترم الثاني</option>
            </select>
          </label>
        </div>

        <div class="grid-3">
          <label class="field">
            <span>المادة (اختياري)</span>
            <select v-model="form.subjectId" class="f-select" @change="form.chapterId = ''; form.lessonId = ''">
              <option value="">بدون مادة (لن يظهر ضمن أي مادة)</option>
              <option v-for="s in formSubjects" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <label class="field">
            <span>الوحدة (اختياري)</span>
            <select v-model="form.chapterId" class="f-select" :disabled="!formChapters.length" @change="form.lessonId = ''">
              <option value="">كل الوحدات</option>
              <option v-for="c in formChapters" :key="c.id" :value="c.id">{{ c.title }}</option>
            </select>
          </label>
          <label class="field">
            <span>الدرس (اختياري)</span>
            <select v-model="form.lessonId" class="f-select" :disabled="!formLessons.length">
              <option value="">بدون درس محدد</option>
              <option v-for="l in formLessons" :key="l.id" :value="l.id">{{ l.title }}</option>
            </select>
          </label>
        </div>

        <div class="grid-4">
          <label class="field">
            <span>نوع السؤال</span>
            <select v-model="form.type" class="f-select">
              <option v-for="t in QUESTION_TYPE_OPTIONS" :key="t.value" :value="t.value">{{ t.label }}</option>
            </select>
          </label>
          <label class="field">
            <span>الصعوبة</span>
            <select v-model="form.difficulty" class="f-select">
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
            </select>
          </label>
          <label class="field">
            <span>الدرجة</span>
            <input v-model.number="form.points" type="number" min="1" max="100" class="f-input font-en" />
          </label>
          <label class="field">
            <span>الحالة</span>
            <select v-model="form.status" class="f-select">
              <option value="published">منشور</option>
              <option value="draft">مسودة</option>
              <option value="archived">مؤرشف</option>
            </select>
          </label>
        </div>

        <label class="field">
          <span>نص السؤال</span>
          <textarea v-model="form.stem" class="f-textarea" rows="3" placeholder="اكتب نص السؤال (استخدم @BLANK للفراغات في أسئلة gap)" />
        </label>

        <!-- Dynamic Answer Builder -->
        <div v-if="CHOICE_TYPES.has(form.type)" class="sub-panel">
          <div class="sub-panel-head">
            <strong>الاختيارات</strong>
            <button type="button" class="btn-mini" @click="addChoice">+ إضافة اختيار</button>
          </div>
          <div v-for="(c, idx) in form.choices" :key="c.id" class="choice-row">
            <input
              v-if="form.type === 'mcq'"
              type="radio"
              name="mcq-correct"
              :checked="c.isCorrect"
              @change="setSingleCorrectChoice(idx)"
            />
            <input
              v-else-if="form.type === 'mrq' || form.type === 'gap'"
              type="checkbox"
              v-model="c.isCorrect"
            />
            <input v-model="c.label" class="f-input" :placeholder="`الاختيار ${idx + 1}`" />
            <button type="button" class="row-btn row-btn--danger" @click="removeChoice(idx)">
              <AppIcon name="X" :size="14" />
            </button>
          </div>
        </div>

        <div v-else-if="TEXT_ANSWER_TYPES.has(form.type)" class="grid-2">
          <label class="field">
            <span>الإجابة النموذجية</span>
            <input v-model="form.answer" class="f-input" />
          </label>
          <label class="field">
            <span>وحدة القياس (اختياري)</span>
            <input v-model="form.unit" class="f-input" placeholder="مثال: أوم، م/ث" />
          </label>
        </div>

        <div v-else-if="form.type === 'matching'" class="sub-panel">
          <div class="sub-panel-head">
            <strong>أزواج التوصيل</strong>
            <button type="button" class="btn-mini" @click="addPair">+ إضافة زوج</button>
          </div>
          <div v-for="(p, idx) in form.pairs" :key="p.id" class="choice-row">
            <input v-model="p.left" class="f-input" placeholder="العمود أ" />
            <input v-model="p.right" class="f-input" placeholder="العمود ب (المطابق)" />
            <button type="button" class="row-btn row-btn--danger" @click="removePair(idx)">
              <AppIcon name="X" :size="14" />
            </button>
          </div>
        </div>

        <label v-else-if="COMPLEX_JSON_TYPES.has(form.type)" class="field">
          <span>بيانات السؤال (payloadJson)</span>
          <textarea v-model="form.rawJson" class="f-textarea font-en" dir="ltr" rows="6" />
          <span v-if="jsonPayloadError" class="err-text">{{ jsonPayloadError }}</span>
        </label>

        <label class="field">
          <span>الشرح التفصيلي للإجابة (يظهر للطالب في وضع التدريب والمراجعة)</span>
          <textarea v-model="form.explanation" class="f-textarea" rows="2" />
        </label>

        <div class="grid-2">
          <label class="field">
            <span>الوسوم (مفصولة بفاصلة)</span>
            <input v-model="form.tagsText" class="f-input" placeholder="مثال: كهرباء, قانون أوم" />
          </label>
          <label class="field">
            <span>وسم المصدر (اختياري)</span>
            <input v-model="form.sourceTag" class="f-input font-en" placeholder="e.g. exam_2025" />
          </label>
        </div>

        <label class="check-inline">
          <input type="checkbox" v-model="form.isFreePreview" />
          <span>إتاحة كسؤال معاينة مجاني</span>
        </label>
      </div>
      <template #footer>
        <AppButton variant="secondary" @click="formOpen = false">إلغاء</AppButton>
        <AppButton :loading="formSaving" @click="saveQuestion">
          {{ editingId ? 'حفظ التعديلات' : 'إضافة السؤال' }}
        </AppButton>
      </template>
    </AppModal>

    <!-- Bulk Importer Modal -->
    <AppModal
      :show="importOpen"
      title="استيراد الأسئلة الجماعي (Excel / CSV / JSON)"
      size="xl"
      @close="importOpen = false"
    >
      <div class="modal-form font-ar">
        <div class="template-bar">
          <span>حمّل قالباً جاهزاً لتعبئة الأسئلة بسهولة:</span>
          <div class="template-btns">
            <button type="button" class="btn-mini btn-mini--gold" @click="handleDownloadTemplate('xlsx')">
              <AppIcon name="Download" :size="13" /> قالب Excel (.xlsx)
            </button>
            <button type="button" class="btn-mini" @click="handleDownloadTemplate('csv')">
              <AppIcon name="Download" :size="13" /> قالب CSV
            </button>
            <button type="button" class="btn-mini" @click="handleDownloadTemplate('json')">
              <AppIcon name="Download" :size="13" /> قالب JSON
            </button>
          </div>
        </div>

        <div class="sub-panel">
          <strong>قيم افتراضية (تُطبَّق على الصفوف التي تترك هذه الحقول فارغة):</strong>
          <div class="grid-4">
            <label class="field">
              <span>المرحلة</span>
              <select v-model="importDefaults.stage" class="f-select">
                <option value="">من الملف</option>
                <option v-for="st in STAGE_OPTIONS" :key="st.id" :value="st.id">{{ st.label }}</option>
              </select>
            </label>
            <label class="field">
              <span>الصف</span>
              <select v-model="importDefaults.grade" class="f-select">
                <option value="">من الملف</option>
                <option v-for="g in importGrades" :key="g" :value="g">{{ g }}</option>
              </select>
            </label>
            <label class="field">
              <span>المادة</span>
              <select v-model="importDefaults.subjectId" class="f-select" @change="importDefaults.chapterId = ''; importDefaults.lessonId = ''">
                <option value="">من الملف / بدون</option>
                <option v-for="s in importSubjects" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </label>
            <label class="field">
              <span>الوحدة</span>
              <select v-model="importDefaults.chapterId" class="f-select" :disabled="!importChapters.length" @change="importDefaults.lessonId = ''">
                <option value="">بدون</option>
                <option v-for="c in importChapters" :key="c.id" :value="c.id">{{ c.title }}</option>
              </select>
            </label>
            <label class="field">
              <span>الدرس</span>
              <select v-model="importDefaults.lessonId" class="f-select" :disabled="!importLessons.length">
                <option value="">بدون</option>
                <option v-for="l in importLessons" :key="l.id" :value="l.id">{{ l.title }}</option>
              </select>
            </label>
            <label class="field">
              <span>الحالة الافتراضية</span>
              <select v-model="importDefaults.status" class="f-select">
                <option value="draft">مسودة (موصى به للمراجعة)</option>
                <option value="published">منشور مباشرة</option>
              </select>
            </label>
            <label class="field">
              <span>وسم المصدر</span>
              <input v-model="importDefaults.sourceTag" class="f-input font-en" placeholder="e.g. batch_1" />
            </label>
            <label class="check-inline" style="align-self: end; padding-bottom: 8px">
              <input type="checkbox" v-model="importDefaults.isFreePreview" />
              <span>معاينة مجانية</span>
            </label>
          </div>
        </div>

        <div class="upload-row">
          <div class="field">
            <span>صيغة البيانات</span>
            <select v-model="importFormat" class="f-select">
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </select>
          </div>
          <label class="file-picker">
            <AppIcon name="Upload" :size="18" />
            <span>{{ importFileName || 'اختر ملف .xlsx أو .csv أو .json' }}</span>
            <input type="file" accept=".xlsx,.csv,.json" hidden @change="onImportFilePicked" />
          </label>
        </div>

        <label v-if="importFormat !== 'xlsx'" class="field">
          <span>أو الصق محتوى {{ importFormat.toUpperCase() }} مباشرة:</span>
          <textarea
            v-model="importContent"
            class="f-textarea font-en"
            dir="ltr"
            rows="6"
            :placeholder="importFormat === 'json' ? '[{ stem, type, choices, explanation }]' : 'stem,type,choiceA,choiceB,correct'"
          />
        </label>

        <!-- Dry Run / Validation Results -->
        <div v-if="importResult" class="import-summary">
          <div class="summary-pills">
            <AppBadge variant="info">إجمالي: {{ importResult.totalRows }}</AppBadge>
            <AppBadge variant="success">صالح: {{ importResult.validCount }}</AppBadge>
            <AppBadge :variant="importResult.invalidCount > 0 ? 'danger' : 'success'">
              أخطاء: {{ importResult.invalidCount }}
            </AppBadge>
          </div>

          <div v-if="importResult.errors.length > 0" class="errors-box">
            <strong>تفاصيل الأخطاء ({{ importResult.errors.length }}):</strong>
            <ul>
              <li v-for="(err, idx) in importResult.errors.slice(0, 100)" :key="idx">
                صف #{{ err.row }} — <code>{{ err.field }}</code>: {{ err.message }}
              </li>
            </ul>
          </div>

          <div v-if="importResult.preview.length > 0" class="preview-box">
            <strong>معاينة أول {{ importResult.preview.length }} سؤال صالح:</strong>
            <div class="table-scroll">
              <table class="qb-table qb-table--compact">
                <thead>
                  <tr>
                    <th>السؤال</th>
                    <th>المرحلة / الصف</th>
                    <th>النوع</th>
                    <th>الصعوبة</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(p, idx) in importResult.preview" :key="idx">
                    <td>{{ p.stem }}</td>
                    <td>{{ stageArabic(p.stage) }} — {{ p.grade }}</td>
                    <td>{{ p.type }}</td>
                    <td>{{ difficultyArabic(p.difficulty) }}</td>
                    <td>{{ statusArabic(p.status) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <AppButton variant="secondary" @click="importOpen = false">إغلاق</AppButton>
        <AppButton variant="secondary" :loading="importBusy" @click="runImport(true)">
          فحص ومعاينة (Dry Run)
        </AppButton>
        <AppButton
          :disabled="!importResult || importResult.validCount === 0"
          :loading="importBusy"
          @click="runImport(false)"
        >
          تأكيد الاستيراد ({{ importResult?.validCount ?? 0 }} سؤال)
        </AppButton>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="deleteDialog.open"
      title="حذف السؤال"
      :message="`هل تريد حذف السؤال «${deleteDialog.stem}» نهائياً؟`"
      confirm-label="حذف"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="deleteDialog.open = false"
    />
  </div>
</template>

<style scoped>
.admin-qb { display: flex; flex-direction: column; gap: var(--space-lg); }
.page-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: var(--space-md); }
.page-header h2 { font-size: var(--text-h2); color: var(--text-primary); }
.page-sub { color: var(--text-muted); font-size: var(--text-body-sm); margin-top: 2px; }
.header-actions { display: flex; gap: var(--space-sm); flex-wrap: wrap; }

.offline-banner { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-lg); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-warning) 12%, transparent); border: 1px solid color-mix(in srgb, var(--color-warning) 35%, transparent); color: var(--text-primary); }

.filters-card { display: flex; flex-wrap: wrap; gap: var(--space-sm); align-items: center; padding: var(--space-md); background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-lg); }
.f-input, .f-select, .f-textarea { padding: var(--space-xs) var(--space-sm); border: 1px solid var(--border-color); border-radius: var(--radius-sm); background-color: var(--bg-input, var(--bg-section)); color: var(--text-primary); font-size: var(--text-body-sm); outline: none; width: 100%; }
.f-input:focus, .f-select:focus, .f-textarea:focus { border-color: var(--focus-color); }
.filters-card .f-select { width: auto; min-width: 130px; }
.f-search { flex: 1; min-width: 220px; }
.icon-btn { width: 38px; height: 38px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-section); color: var(--text-secondary); cursor: pointer; }

.bulk-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-sm); padding: var(--space-sm) var(--space-md); border-radius: var(--radius-md); background: color-mix(in srgb, var(--color-action) 8%, var(--bg-card)); border: 1px solid color-mix(in srgb, var(--color-action) 25%, transparent); font-size: var(--text-body-sm); }
.bulk-actions { display: flex; gap: 6px; flex-wrap: wrap; }

.table-card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-lg); overflow: hidden; }
.table-scroll { overflow-x: auto; }
.table-state { display: flex; flex-direction: column; align-items: center; gap: var(--space-md); padding: var(--space-3xl); color: var(--text-muted); text-align: center; }

.qb-table { width: 100%; border-collapse: collapse; font-size: var(--text-body-sm); }
.qb-table th, .qb-table td { padding: var(--space-sm) var(--space-md); border-bottom: 1px solid var(--border-color); text-align: start; vertical-align: top; }
.qb-table th { background: var(--bg-section); font-weight: 700; color: var(--text-secondary); font-size: var(--text-caption); white-space: nowrap; }
.qb-table--compact th, .qb-table--compact td { padding: var(--space-xs) var(--space-sm); font-size: var(--text-caption); }
.col-check { width: 38px; text-align: center; }
.col-stem { min-width: 240px; max-width: 380px; }
.stem-text { font-weight: 600; color: var(--text-primary); line-height: 1.45; }
.stem-sub { display: flex; align-items: center; gap: 6px; margin-top: var(--space-xxs); flex-wrap: wrap; }
.source-tag { font-size: var(--text-caption); color: var(--text-muted); }
.col-ctx { white-space: nowrap; font-size: var(--text-caption); }
.muted { color: var(--text-muted); font-size: var(--text-caption); }
.col-actions { white-space: nowrap; }
.row-btn { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: var(--radius-sm); border: none; background: transparent; color: var(--text-secondary); cursor: pointer; }
.row-btn:hover { background: var(--bg-section); color: var(--text-link); }
.row-btn--danger:hover { color: var(--text-error); background: color-mix(in srgb, var(--color-error) 10%, transparent); }

.pagination { display: flex; align-items: center; justify-content: center; gap: var(--space-md); padding: var(--space-md); font-size: var(--text-body-sm); }

.btn-mini { display: inline-flex; align-items: center; gap: var(--space-xxs); padding: 6px var(--space-sm); border-radius: var(--radius-full); border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-primary); font-size: var(--text-caption); font-weight: 600; cursor: pointer; }
.btn-mini:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-mini--ok { border-color: var(--color-success); color: var(--text-success); }
.btn-mini--gold { border-color: var(--color-selected-border); background: color-mix(in srgb, var(--color-action) 12%, transparent); color: var(--text-link); }

.modal-form { display: flex; flex-direction: column; gap: var(--space-md); }
.grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-sm); }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-sm); }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-sm); }
@media (max-width: 768px) { .grid-2, .grid-3, .grid-4 { grid-template-columns: 1fr; } }

.field { display: flex; flex-direction: column; gap: var(--space-xxs); font-size: var(--text-caption); font-weight: 600; color: var(--text-secondary); }
.check-inline { display: inline-flex; align-items: center; gap: var(--space-xs); font-size: var(--text-body-sm); cursor: pointer; color: var(--text-primary); }
.sub-panel { display: flex; flex-direction: column; gap: var(--space-sm); padding: var(--space-md); background: var(--bg-section); border-radius: var(--radius-md); border: 1px solid var(--border-color); }
.sub-panel-head { display: flex; align-items: center; justify-content: space-between; }
.choice-row { display: flex; align-items: center; gap: var(--space-xs); }
.err-text { color: var(--text-error); font-size: var(--text-caption); }

.template-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-sm); padding: var(--space-sm) var(--space-md); background: color-mix(in srgb, var(--color-action) 8%, transparent); border: 1px solid color-mix(in srgb, var(--color-selected-border) 30%, transparent); border-radius: var(--radius-md); font-size: var(--text-body-sm); }
.template-btns { display: flex; gap: 6px; flex-wrap: wrap; }
.upload-row { display: flex; align-items: flex-end; gap: var(--space-md); flex-wrap: wrap; }
.upload-row .field { width: 180px; }
.file-picker { flex: 1; min-width: 220px; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); border: 2px dashed var(--border-color); border-radius: var(--radius-md); cursor: pointer; color: var(--text-primary); font-size: var(--text-body-sm); background: var(--bg-section); }
.file-picker:hover { border-color: var(--color-selected-border); }

.import-summary { display: flex; flex-direction: column; gap: var(--space-md); }
.summary-pills { display: flex; gap: var(--space-xs); flex-wrap: wrap; }
.errors-box { max-height: 180px; overflow-y: auto; padding: var(--space-md); border-radius: var(--radius-md); border: 1px solid color-mix(in srgb, var(--color-error) 35%, transparent); background: color-mix(in srgb, var(--color-error) 6%, transparent); font-size: var(--text-caption); }
.errors-box ul { margin: var(--space-xs) 0 0; padding-inline-start: 20px; display: flex; flex-direction: column; gap: var(--space-xxs); }
.preview-box { border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: var(--space-sm); background: var(--bg-card); display: flex; flex-direction: column; gap: var(--space-xs); max-height: 280px; overflow: auto; }
</style>
