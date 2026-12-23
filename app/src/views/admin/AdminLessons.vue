<script setup lang="ts">
import { ref, computed } from 'vue';
import { useAdminContentStore } from '@/stores/admin/adminContent';
import ConfirmDialog from '@/components/admin/shared/ConfirmDialog.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import type { LessonInfo, LessonType, SectionInfo, SessionType } from '@/types/course';

const store = useAdminContentStore();

const selectedSubjectId = ref('');
const showForm = ref(false);
const editLesson = ref<(LessonInfo & { subjectId: string; published?: boolean }) | null>(null);
const confirmDelete = ref({ open: false, id: '', name: '' });

const lessons = computed(() =>
  selectedSubjectId.value ? store.lessonsBySubject(selectedSubjectId.value) : []
);

const emptySections = (): SectionInfo[] => [];

const form = ref({
  title: '',
  description: '',
  duration: 0,
  type: 'video' as LessonType,
  videoUrl: '',
  content: '',
  order: 0,
  subjectId: '',
  unitTitle: '',
  sessionType: 'Regular' as SessionType,
  sections: emptySections()
});

const newKeyPoint = ref('');

/** لعرض/تعديل نقاط سريعة محلياً — تُخزَّن داخل أول قسم عند الحفظ إن وُجدت */
const keyPoints = ref<string[]>([]);

function addKeyPoint() {
  if (newKeyPoint.value.trim()) {
    keyPoints.value.push(newKeyPoint.value.trim());
    newKeyPoint.value = '';
  }
}

function removeKeyPoint(idx: number) {
  keyPoints.value.splice(idx, 1);
}

function openCreate() {
  editLesson.value = null;
  keyPoints.value = [];
  form.value = {
    title: '',
    description: '',
    duration: 0,
    type: 'video',
    videoUrl: '',
    content: '',
    order: lessons.value.length + 1,
    subjectId: selectedSubjectId.value,
    unitTitle: '',
    sessionType: 'Regular',
    sections: emptySections()
  };
  showForm.value = true;
}

function openEdit(l: LessonInfo & { subjectId: string; published?: boolean }) {
  editLesson.value = l;
  keyPoints.value = [];
  form.value = {
    title: l.title,
    description: l.description || '',
    duration: l.duration,
    type: (['video', 'reading', 'quiz', 'revision'].includes(l.type) ? l.type : 'video') as LessonType,
    videoUrl: l.videoUrl || '',
    content: l.content || '',
    order: l.order,
    subjectId: l.subjectId,
    unitTitle: l.unitTitle || '',
    sessionType: l.sessionType || 'Regular',
    sections: Array.isArray(l.sections) ? [...l.sections] : emptySections()
  };
  showForm.value = true;
}

function handleSave() {
  let content = form.value.content;
  if (keyPoints.value.length) {
    const block = keyPoints.value.map((k) => `• ${k}`).join('\n');
    content = content.trim() ? `${content.trim()}\n\n${block}` : block;
  }
  const payload = {
    title: form.value.title,
    description: form.value.description,
    duration: form.value.duration,
    type: form.value.type,
    videoUrl: form.value.videoUrl,
    content,
    order: form.value.order,
    subjectId: form.value.subjectId,
    unitTitle: form.value.unitTitle,
    sessionType: form.value.sessionType,
    sections: form.value.sections.length ? form.value.sections : emptySections()
  };
  if (editLesson.value) {
    store.updateLesson(editLesson.value.id, payload);
  } else {
    store.createLesson(payload);
  }
  showForm.value = false;
}

function doDelete() {
  store.deleteLesson(confirmDelete.value.id);
  confirmDelete.value.open = false;
}
</script>

<template>
  <div class="admin-lessons">
    <div class="page-header">
      <h2 class="font-ar">إدارة الدروس</h2>
    </div>

    <!-- Filters -->
    <div class="lesson-filters">
      <div class="field-row">
        <label class="field-label font-ar">اختر المادة</label>
        <select v-model="selectedSubjectId" class="field-input font-ar">
          <option value="">— اختر مادة لعرض دروسها —</option>
          <option v-for="s in store.subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </div>
      <button v-if="selectedSubjectId" class="btn btn-primary font-ar add-btn" @click="openCreate">
        <AppIcon name="Plus" :size="15" /> درس جديد
      </button>
    </div>

    <!-- Lessons List -->
    <div v-if="!selectedSubjectId" class="no-selection font-ar">
      <AppIcon name="Layers" :size="48" color="var(--text-muted)" />
      <p>يرجى اختيار مادة من القائمة أعلاه لإدارة دروسها</p>
    </div>

    <div v-else-if="lessons.length === 0" class="no-selection font-ar">
      <AppIcon name="Plus" :size="48" color="var(--text-muted)" />
      <p>لا توجد دروس لهذه المادة حالياً</p>
    </div>

    <div v-else class="lessons-table">
      <div v-for="lesson in lessons" :key="lesson.id" class="lesson-row">
        <div class="lesson-order font-en">{{ lesson.order }}</div>
        <div class="lesson-info">
          <p class="lesson-title font-ar">{{ lesson.title }}</p>
          <p class="lesson-unit font-ar text-link" v-if="lesson.unitTitle">{{ lesson.unitTitle }}</p>
          <p class="lesson-meta font-ar">{{ lesson.duration }} دقيقة • {{ lesson.type }}</p>
        </div>
        <span class="status-pill font-ar" :class="lesson.published ? 'published' : 'draft'">
          {{ lesson.published ? 'منشور' : 'مسودة' }}
        </span>
        <div class="lesson-actions">
          <button class="action-btn" @click="store.publishLesson(lesson.id, !lesson.published)" :title="lesson.published ? 'إلغاء النشر' : 'نشر'">
            <AppIcon :name="lesson.published ? 'EyeOff' : 'Eye'" :size="14" />
          </button>
          <button class="action-btn" @click="openEdit(lesson)" title="تعديل">
            <AppIcon name="Pencil" :size="14" />
          </button>
          <button class="action-btn action-btn--danger" @click="confirmDelete = { open: true, id: lesson.id, name: lesson.title }" title="حذف">
            <AppIcon name="Trash2" :size="14" />
          </button>
        </div>
      </div>
    </div>

    <!-- Lesson Form Modal -->
    <Teleport to="body">
      <div v-if="showForm" class="modal-backdrop" @click.self="showForm = false">
        <div class="modal-dialog modal-lg">
          <div class="modal-header">
            <h3 class="font-ar">{{ editLesson ? 'تعديل الدرس' : 'درس جديد' }}</h3>
            <button class="close-btn" @click="showForm = false"><AppIcon name="X" :size="18" /></button>
          </div>
          <div class="modal-body">
            <div class="two-col">
              <div class="field-row">
                <label class="field-label font-ar">عنوان الدرس</label>
                <input v-model="form.title" class="field-input font-ar" />
              </div>
              <div class="field-row">
                <label class="field-label font-ar">اسم الوحدة</label>
                <input v-model="form.unitTitle" class="field-input font-ar" placeholder="مثال: الوحدة الأولى" />
              </div>
            </div>
            <div class="two-col">
               <div class="field-row">
                <label class="field-label font-ar">النوع</label>
                <select v-model="form.type" class="field-input font-ar">
                  <option value="video">فيديو</option>
                  <option value="reading">قراءة</option>
                  <option value="quiz">اختبار</option>
                </select>
              </div>
              <div class="field-row">
                <label class="field-label font-ar">المدة (دقيقة)</label>
                <input v-model.number="form.duration" type="number" class="field-input font-en" />
              </div>
            </div>
            <div class="field-row">
              <label class="field-label font-ar">رابط الفيديو</label>
              <input v-model="form.videoUrl" class="field-input font-en" placeholder="https://..." />
            </div>
            <div class="field-row">
              <label class="field-label font-ar">الوصف</label>
              <textarea v-model="form.description" class="field-input font-ar" rows="2"></textarea>
            </div>
            <div class="field-row">
              <label class="field-label font-ar">المحتوى الشرحي</label>
              <textarea v-model="form.content" class="field-input font-ar" rows="3"></textarea>
            </div>
            <div class="field-row">
              <label class="field-label font-ar">النقاط الرئيسية</label>
              <div class="key-points-add">
                <input v-model="newKeyPoint" class="field-input font-ar" placeholder="أضف معلومة هامة..." @keyup.enter="addKeyPoint" />
                <button class="add-kp-btn" @click="addKeyPoint"><AppIcon name="Plus" :size="16" /></button>
              </div>
              <ul v-if="keyPoints.length" class="kp-list">
                <li v-for="(kp, i) in keyPoints" :key="i" class="kp-item font-ar">
                  {{ kp }}
                  <button class="kp-remove" @click="removeKeyPoint(i)"><AppIcon name="X" :size="12" /></button>
                </li>
              </ul>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-ghost font-ar" @click="showForm = false">إلغاء</button>
            <button class="btn btn-primary font-ar" @click="handleSave">حفظ التغييرات</button>
          </div>
        </div>
      </div>
    </Teleport>

    <ConfirmDialog :open="confirmDelete.open" title="حذف الدرس" :message="`هل أنت متأكد من حذف '${confirmDelete.name}'؟`" confirm-label="حذف" :danger="true" @confirm="doDelete" @cancel="confirmDelete.open = false" />
  </div>
</template>

<style scoped>
.admin-lessons { display: flex; flex-direction: column; gap: var(--space-lg); }
.page-header h2 { font-size: var(--text-h2); color: var(--text-primary); }
.lesson-filters { display: flex; gap: var(--space-md); flex-wrap: wrap; align-items: flex-end; background: var(--bg-card); padding: var(--space-md); border-radius: var(--radius-lg); border: 1px solid var(--border-color); }
.lesson-filters .field-row { flex: 1; min-width: 250px; }
.add-btn { align-self: flex-end; }

.no-selection { display: flex; flex-direction: column; align-items: center; gap: var(--space-md); padding: var(--space-4xl); color: var(--text-muted); }

.lessons-table { background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color); overflow: hidden; }
.lesson-row { display: flex; align-items: center; gap: var(--space-md); padding: 14px var(--space-lg); border-bottom: 1px solid var(--border-color); transition: background var(--duration-fast); }
.lesson-row:last-child { border-bottom: none; }
.lesson-row:hover { background: var(--bg-section); }
.lesson-order { width: 32px; height: 32px; background: var(--bg-section); border-radius: var(--radius-full); display: flex; align-items: center; justify-content: center; color: var(--text-secondary); font-size: var(--text-caption); font-weight: 600; flex-shrink: 0; }
.lesson-info { flex: 1; min-width: 0; }
.lesson-title { font-size: var(--text-body-sm); font-weight: 600; color: var(--text-primary); }
.lesson-unit { font-size: var(--text-caption); font-weight: 600; margin-bottom: 2px; }
.lesson-meta { font-size: var(--text-caption); color: var(--text-muted); }
.status-pill { font-size: var(--text-caption); padding: var(--space-xxs) var(--space-xs); border-radius: var(--radius-full); font-weight: 600; flex-shrink: 0; }
.status-pill.published { background: var(--tint-success); color: var(--text-success); }
.status-pill.draft { background: var(--bg-section); color: var(--text-muted); }
.lesson-actions { display: flex; gap: var(--space-xxs); }
.action-btn { width: 32px; height: 32px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); background: none; cursor: pointer; color: var(--text-secondary); display: flex; align-items: center; justify-content: center; transition: all var(--duration-fast); }
.action-btn:hover { background: var(--bg-section); color: var(--text-primary); }
.action-btn--danger:hover { border-color: var(--color-error); color: var(--text-error); }

.field-row { display: flex; flex-direction: column; gap: 6px; }
.field-label { font-size: var(--text-caption); font-weight: 600; color: var(--text-secondary); }
.field-input { padding: var(--space-sm) 14px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); background-color: var(--bg-input); color: var(--text-primary); font-size: var(--text-body-sm); outline: none; }
.btn { display: inline-flex; align-items: center; gap: 6px; padding: var(--space-xs) 20px; border-radius: var(--radius-full); border: none; cursor: pointer; font-size: var(--text-body-sm); font-weight: 600; transition: all var(--duration-fast); }
.btn-primary { background: var(--color-action); color: var(--color-on-action); }
.btn-primary:hover { background: var(--color-action-hover); }
.btn-ghost { background: transparent; color: var(--text-secondary); border: 1px solid var(--border-color); }

.modal-backdrop { position: fixed; inset: 0; background: var(--color-overlay); display: flex; align-items: center; justify-content: center; z-index: var(--z-modal-backdrop); padding: var(--space-md); }
.modal-dialog { background: var(--bg-card); border-radius: var(--radius-lg); width: 100%; max-width: 520px; max-height: 90vh; display: flex; flex-direction: column; box-shadow: var(--shadow-xl); }
.modal-lg { max-width: 680px; }
.modal-header { display: flex; align-items: center; justify-content: space-between; padding: var(--space-lg); border-bottom: 1px solid var(--border-color); }
.modal-header h3 { font-size: var(--text-h4); color: var(--text-primary); }
.close-btn { background: none; border: none; cursor: pointer; color: var(--text-muted); }
.modal-body { flex: 1; overflow-y: auto; padding: var(--space-lg); display: flex; flex-direction: column; gap: var(--space-md); }
.modal-footer { padding: var(--space-md) var(--space-lg); border-top: 1px solid var(--border-color); display: flex; gap: var(--space-sm); justify-content: flex-end; }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-md); }

.key-points-add { display: flex; gap: var(--space-xs); }
.add-kp-btn { padding: var(--space-sm); background: var(--color-action); color: var(--color-on-action); border: none; border-radius: var(--radius-full); cursor: pointer; display: flex; align-items: center; }
.kp-list { list-style: none; display: flex; flex-wrap: wrap; gap: var(--space-xs); margin-top: var(--space-xs); }
.kp-item { display: flex; align-items: center; gap: 6px; background: var(--bg-section); border: 1px solid var(--border-color); padding: var(--space-xxs) var(--space-xs); border-radius: var(--radius-full); font-size: var(--text-caption); color: var(--text-secondary); }
.kp-remove { background: none; border: none; cursor: pointer; color: var(--text-muted); display: flex; align-items: center; padding: 0; }
</style>
