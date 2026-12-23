<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCurriculumStore } from '@/stores/curriculum';
import { useQuizStore } from '@/stores/quiz';
import { useLessonProgress } from '@/composables/useLessonProgress';
import { useToast } from '@/composables/useToast';
import { useAuth } from '@/composables/useAuth';
import { getApiBase } from '@/services/http/client';
import {
  addBookmark,
  fetchBookmarks,
  fetchNotes,
  removeBookmark,
  upsertNote
} from '@/services/notesService';
import LessonPlayer from '@/components/courses/LessonPlayer.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppButton from '@/components/common/AppButton.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

const route = useRoute();
const router = useRouter();
const store = useCurriculumStore();
const quizStore = useQuizStore();
const toast = useToast();
const { isAuthenticated } = useAuth();

const lessonId = computed(() => route.params.lessonId as string);

const { watchedSeconds, markCompletedOnServer, markInProgressOnServer } = useLessonProgress(lessonId);

const lessonData = computed(() => store.findLessonById(lessonId.value));
const lesson = computed(() => lessonData.value?.lesson);
const subject = computed(() => lessonData.value?.subject);
const safeLessonContent = computed(() => sanitizeHtml(lesson.value?.content ?? ''));

const isQuestionBankOnly = computed(() => store.activeGradesConfig?.questionBankOnlyMode ?? true);
const showVideoPlayer = computed(() => {
  if (!lesson.value) return false;
  if (!isQuestionBankOnly.value) return true;
  return Boolean(lesson.value.videoUrl && lesson.value.videoUrl.trim());
});

const lessonQuestionCount = computed(() => {
  if (!lesson.value) return 0;
  return lesson.value.questionCount ?? store.questionCounts.byLesson[lesson.value.id] ?? 0;
});

const canUseNotesApi = computed(() => Boolean(getApiBase() && isAuthenticated.value));
const isBookmarked = ref(false);
const bookmarkBusy = ref(false);
const showNoteEditor = ref(false);
const noteDraft = ref('');
const noteSaving = ref(false);

async function hydrateBookmarkAndNote() {
  isBookmarked.value = false;
  noteDraft.value = '';
  if (!canUseNotesApi.value || !lessonId.value) return;
  const [bRes, nRes] = await Promise.allSettled([fetchBookmarks(), fetchNotes()]);
  if (bRes.status === 'fulfilled') {
    isBookmarked.value = bRes.value.some((b) => b.lessonId === lessonId.value);
  }
  if (nRes.status === 'fulfilled') {
    const existing = nRes.value.find((n) => n.lessonId === lessonId.value);
    if (existing) noteDraft.value = existing.body;
  }
}

watch(
  [lessonId, canUseNotesApi],
  () => {
    void hydrateBookmarkAndNote();
  },
  { immediate: true }
);

async function toggleBookmark() {
  if (!lesson.value || !canUseNotesApi.value || bookmarkBusy.value) return;
  bookmarkBusy.value = true;
  try {
    if (isBookmarked.value) {
      await removeBookmark(lesson.value.id);
      isBookmarked.value = false;
      toast.info('تمت إزالة الدرس من المحفوظات');
    } else {
      await addBookmark(lesson.value.id);
      isBookmarked.value = true;
      toast.success('تم حفظ الدرس');
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر تحديث الحفظ');
  } finally {
    bookmarkBusy.value = false;
  }
}

async function saveLessonNote() {
  if (!lesson.value || !canUseNotesApi.value) return;
  noteSaving.value = true;
  try {
    await upsertNote(lesson.value.id, noteDraft.value);
    toast.success('تم حفظ ملاحظتك على الدرس');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تعذّر حفظ الملاحظة');
  } finally {
    noteSaving.value = false;
  }
}

function startLessonSession(mode: 'practice' | 'exam') {
  if (!lesson.value || !subject.value) return;
  router.push({
    path: '/practice',
    query: {
      subjectId: subject.value.id,
      lessonId: lesson.value.id,
      mode
    }
  });
}

const adjacent = computed(() => store.getAdjacentLessons(lessonId.value));
const relatedQuiz = computed(() =>
  lessonId.value ? quizStore.findQuizByLessonId(lessonId.value) : undefined
);

// دروس نفس المادة التي فيها أسئلة
const sidebarLessons = computed(() => store.siblingLessons(lessonId.value));

function goToLesson(id: string) {
  router.push(`/lessons/${id}`);
}

async function markComplete() {
  if (!lesson.value) return;
  if (store.isLessonComplete(lesson.value.id)) {
    store.unmarkLessonComplete(lesson.value.id);
    try {
      await markInProgressOnServer();
    } catch {
      /* تجاهل */
    }
    toast.info('تم إلغاء علامة الإتمام');
  } else {
    store.markLessonComplete(lesson.value.id);
    try {
      await markCompletedOnServer();
    } catch {
      /* تجاهل */
    }
    toast.success('تم إتمام الدرس بنجاح 🎉');
  }
}
</script>

<template>
  <div class="lesson-page">
    <div v-if="lesson && subject" class="lesson-layout">
      <div class="lesson-main">
        <nav class="breadcrumb font-ar">
          <RouterLink to="/subjects">بنك الأسئلة</RouterLink>
          <AppIcon name="ChevronLeft" :size="14" />
          <RouterLink :to="{ path: `/subjects/${subject.id}`, query: { grade: lessonData?.grade.id } }">{{ subject.name }}</RouterLink>
          <AppIcon name="ChevronLeft" :size="14" />
          <span class="current">{{ lesson.title }}</span>
        </nav>

        <LessonPlayer
          v-if="showVideoPlayer"
          :video-url="lesson.videoUrl ?? undefined"
          :title="lesson.title"
          :initial-seconds="watchedSeconds"
        />

        <article class="lesson-article">
          <div class="lesson-head">
            <div>
              <AppBadge :variant="store.isLessonComplete(lesson.id) ? 'success' : 'primary'">
                {{ store.isLessonComplete(lesson.id) ? 'مكتمل' : 'قيد التدريب' }}
              </AppBadge>
              <h1 class="lesson-title text-brand font-ar">{{ lesson.title }}</h1>
              <p v-if="lesson.description" class="lesson-desc text-secondary font-ar">{{ lesson.description }}</p>
              <div class="lesson-meta">
                <span>
                  <AppIcon name="HelpCircle" :size="16" color="var(--text-link)" />
                  {{ lessonQuestionCount }} سؤال متاح
                </span>
                <span>
                  <AppIcon name="BookOpen" :size="16" />
                  {{ subject.name }}
                </span>
              </div>
            </div>
            <div class="lesson-head-actions">
              <AppButton
                v-if="canUseNotesApi"
                variant="ghost"
                :loading="bookmarkBusy"
                @click="toggleBookmark"
              >
                <AppIcon :name="isBookmarked ? 'BookmarkCheck' : 'Bookmark'" :size="18" />
                <span>{{ isBookmarked ? 'محفوظ' : 'حفظ الدرس' }}</span>
              </AppButton>
              <AppButton
                v-if="canUseNotesApi"
                variant="secondary"
                @click="showNoteEditor = !showNoteEditor"
              >
                <AppIcon name="NotebookPen" :size="18" />
                <span>ملاحظتي</span>
              </AppButton>
              <AppButton
                :variant="store.isLessonComplete(lesson.id) ? 'ghost' : 'primary'"
                @click="markComplete"
              >
                <AppIcon
                  :name="store.isLessonComplete(lesson.id) ? 'CheckCircle2' : 'Circle'"
                  :size="18"
                />
                <span>
                  {{ store.isLessonComplete(lesson.id) ? 'تم الإتمام' : 'تحديد كمكتمل' }}
                </span>
              </AppButton>
            </div>
          </div>

          <!-- Lesson Question Bank Card -->
          <section class="qb-lesson-card">
            <div class="qb-lesson-info">
              <AppIcon name="Zap" :size="32" color="var(--text-link)" />
              <div>
                <h3 class="font-ar text-brand">بنك أسئلة الدرس</h3>
                <p class="font-ar text-secondary">
                  {{ lessonQuestionCount > 0 ? `يوجد ${lessonQuestionCount} سؤال مرتبط بهذا الدرس.` : 'ابدأ التدريب على أسئلة هذا الدرس أو خصص اختباراً سريعاً.' }}
                </p>
              </div>
            </div>
            <div class="qb-lesson-actions">
              <AppButton @click="startLessonSession('practice')">
                تدرّب على أسئلة الدرس (بشرح فوري)
              </AppButton>
              <AppButton variant="secondary" @click="startLessonSession('exam')">
                اختبار سريع على الدرس
              </AppButton>
            </div>
          </section>

          <!-- Collapsible Note Editor -->
          <section v-if="canUseNotesApi && showNoteEditor" class="note-editor-card animate-fade-in">
            <label class="note-label font-ar text-brand" :for="`note-${lesson.id}`">
              ملاحظتي على هذا الدرس
            </label>
            <textarea
              :id="`note-${lesson.id}`"
              v-model="noteDraft"
              class="note-textarea font-ar"
              rows="4"
              placeholder="اكتب أهم القوانين أو الملاحظات لتراجعها لاحقاً في صفحة ملاحظاتي..."
            />
            <div class="note-editor-actions">
              <AppButton size="sm" :loading="noteSaving" @click="saveLessonNote">حفظ الملاحظة</AppButton>
              <RouterLink to="/my-notes" class="notes-link font-ar">عرض كل ملاحظاتي</RouterLink>
            </div>
          </section>

          <!-- Sections -->
          <div v-if="lesson.sections && lesson.sections.length > 0" class="sections-list">
            <h3 class="font-ar text-brand sections-heading">
              <AppIcon name="Layers" :size="20" color="var(--text-link)" />
              أقسام الدرس
            </h3>
            <div v-for="section in lesson.sections" :key="section.id" class="section-item">
              <AppIcon
                :name="section.hasQuiz ? 'HelpCircle' : 'FileText'"
                :size="18"
                color="var(--text-link)"
              />
              <span class="font-ar">{{ section.title }}</span>
              <AppBadge v-if="section.hasQuiz" variant="primary" size="sm">اختبار</AppBadge>
            </div>
          </div>

          <div v-if="safeLessonContent && (!isQuestionBankOnly || safeLessonContent.length > 30)" class="lesson-content" v-html="safeLessonContent"></div>

          <div v-if="relatedQuiz" class="lesson-quiz-banner">
            <div class="quiz-banner-info">
              <AppIcon name="HelpCircle" :size="32" color="var(--text-link)" />
              <div>
                <h3 class="font-ar text-brand">اختبار الدرس: {{ relatedQuiz.title }}</h3>
                <p class="font-ar text-secondary">قس مدى استيعابك لهذا الدرس بإجراء اختبار سريع مكون من {{ relatedQuiz.questions.length }} سؤال.</p>
              </div>
            </div>
            <AppButton @click="router.push(`/quiz/${relatedQuiz.id}`)">
              ابدأ الاختبار الآن
            </AppButton>
          </div>

          <nav class="lesson-nav">
            <button
              class="nav-btn"
              :disabled="!adjacent.prev"
              @click="adjacent.prev && goToLesson(adjacent.prev.id)"
            >
              <AppIcon name="ChevronRight" :size="20" />
              <div class="nav-btn-info">
                <span class="nav-label font-ar">الدرس السابق</span>
                <strong v-if="adjacent.prev" class="font-ar">{{ adjacent.prev.title }}</strong>
              </div>
            </button>
            <button
              class="nav-btn nav-btn--next"
              :disabled="!adjacent.next"
              @click="adjacent.next && goToLesson(adjacent.next.id)"
            >
              <div class="nav-btn-info">
                <span class="nav-label font-ar">الدرس التالي</span>
                <strong v-if="adjacent.next" class="font-ar">{{ adjacent.next.title }}</strong>
              </div>
              <AppIcon name="ChevronLeft" :size="20" />
            </button>
          </nav>
        </article>
      </div>

      <aside class="lesson-sidebar">
        <div class="sidebar-head">
          <h3 class="font-ar text-brand">دروس المادة</h3>
          <p class="font-ar text-secondary">{{ sidebarLessons.length }} درس</p>
        </div>
        <div class="sidebar-lessons">
          <button
            v-for="l in sidebarLessons"
            :key="l.id"
            class="sidebar-lesson"
            :class="{ 'sidebar-lesson--active': l.id === lesson.id }"
            @click="goToLesson(l.id)"
          >
            <AppIcon
              :name="store.isLessonComplete(l.id) ? 'CheckCircle2' : 'Circle'"
              :size="16"
              :color="store.isLessonComplete(l.id) ? 'var(--color-success)' : 'var(--text-muted)'"
            />
            <span class="font-ar">{{ l.title }}</span>
            <span class="duration-tag font-ar">{{ l.questionCount ?? store.questionCounts.byLesson[l.id] ?? 0 }}س</span>
          </button>
        </div>
      </aside>
    </div>

    <div v-else class="not-found">
      <AppIcon name="SearchX" :size="64" color="var(--text-muted)" />
      <h2 class="text-brand font-ar">لم يتم العثور على الدرس</h2>
      <RouterLink to="/subjects">
        <AppButton>العودة إلى بنك الأسئلة</AppButton>
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.lesson-page {
  padding: var(--page-top) 0 var(--page-bottom);
}

.lesson-layout {
  max-width: var(--max-content-width);
  margin: 0 auto;
  padding: 0 var(--space-md);
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: var(--space-xl);
}

.lesson-main {
  min-width: 0;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
  margin-bottom: var(--space-lg);
  flex-wrap: wrap;
}

.breadcrumb a { color: var(--text-secondary); }
.breadcrumb a:hover { color: var(--text-link); }
.breadcrumb .current { color: var(--text-link); font-weight: var(--weight-semibold); }

.lesson-article {
  background-color: var(--bg-card);
  border-radius: var(--radius-lg);
  padding: var(--space-xl);
  margin-top: var(--space-lg);
  border: 1px solid var(--border-color);
}

.lesson-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-md);
  margin-bottom: var(--space-xl);
  flex-wrap: wrap;
}

.lesson-title {
  font-size: var(--text-h2);
  margin: var(--space-sm) 0 var(--space-xs);
}

.lesson-desc {
  font-size: var(--text-body);
  margin-bottom: var(--space-md);
}

.lesson-meta {
  display: flex;
  gap: var(--space-lg);
  font-size: var(--text-body-sm);
  color: var(--text-secondary);
}

.lesson-meta span {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xxs);
}

.sections-list {
  background-color: var(--tint-brand);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: var(--space-lg);
  margin-bottom: var(--space-xl);
}

.sections-heading {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--text-h4);
  margin-bottom: var(--space-md);
}

.section-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-xs) 0;
  color: var(--text-primary);
  font-size: var(--text-body-sm);
}

.lesson-content {
  font-size: var(--text-body-lg);
  color: var(--text-primary);
  line-height: var(--leading-relaxed);
  margin-bottom: var(--space-xl);
}

.lesson-content :deep(p) {
  margin-bottom: var(--space-md);
}

.lesson-quiz-banner {
  background: linear-gradient(135deg, var(--bg-section) 0%, var(--tint-brand) 100%);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: var(--space-xl);
  margin-bottom: var(--space-xl);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-md);
}

.quiz-banner-info {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
  flex: 1;
  min-width: 280px;
}

.quiz-banner-info h3 {
  font-size: var(--text-h4);
  margin-bottom: var(--space-xxs);
}

.quiz-banner-info p {
  font-size: var(--text-body-sm);
}

.lesson-nav {
  display: flex;
  justify-content: space-between;
  gap: var(--space-md);
  padding-top: var(--space-xl);
  border-top: 1px solid var(--border-color);
}

.nav-btn {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-md);
  background-color: var(--bg-section);
  border-radius: var(--radius-sm);
  flex: 1;
  max-width: 240px;
  text-align: start;
  transition: all var(--duration-fast);
}

.nav-btn:hover:not(:disabled) {
  background-color: var(--tint-brand);
  color: var(--text-link);
}

.nav-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.nav-btn--next {
  justify-content: flex-end;
  text-align: end;
}

.nav-btn-info {
  display: flex;
  flex-direction: column;
}

.nav-label {
  font-size: var(--text-caption);
  color: var(--text-muted);
}

.lesson-sidebar {
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  overflow: hidden;
  height: fit-content;
  position: sticky;
  top: calc(var(--navbar-height) + var(--space-md));
}

.sidebar-head {
  padding: var(--space-lg);
  border-bottom: 1px solid var(--border-color);
}

.sidebar-head h3 {
  font-size: var(--text-h4);
  font-weight: var(--weight-bold);
  margin-bottom: 2px;
}

.sidebar-head p {
  font-size: var(--text-caption);
}

.sidebar-lessons {
  max-height: 500px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.sidebar-lesson {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  color: var(--text-secondary);
  font-size: var(--text-body-sm);
  text-align: inherit;
  transition: all var(--duration-fast);
  border-bottom: 1px solid var(--border-color);
}

.sidebar-lesson:last-child {
  border-bottom: none;
}

.sidebar-lesson:hover {
  background-color: var(--bg-section);
  color: var(--text-link);
}

.sidebar-lesson--active {
  background-color: var(--tint-brand);
  color: var(--text-link);
  font-weight: var(--weight-semibold);
}

.sidebar-lesson span:first-of-type {
  flex: 1;
}

.duration-tag {
  font-size: var(--text-caption);
  color: var(--text-muted);
}

.not-found {
  text-align: center;
  padding: var(--space-4xl) var(--space-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-md);
}

.lesson-head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  align-items: center;
}

.qb-lesson-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--space-lg);
  margin: var(--space-lg) 0;
  border-radius: var(--radius-lg);
  background: var(--tint-brand);
  border: 1px solid color-mix(in srgb, var(--color-action) 35%, var(--border-color));
}

.qb-lesson-info {
  display: flex;
  align-items: center;
  gap: var(--space-md);
}

.qb-lesson-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.note-editor-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-lg);
  margin-bottom: var(--space-lg);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-section);
}

.note-label {
  font-weight: var(--weight-semibold);
}

.note-textarea {
  width: 100%;
  padding: var(--space-md);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  color: var(--text-primary);
  resize: vertical;
  font-size: var(--text-body-sm);
}

.note-editor-actions {
  display: flex;
  align-items: center;
  gap: var(--space-md);
}

.notes-link {
  color: var(--text-link);
  font-size: var(--text-body-sm);
  text-decoration: none;
}

@media (max-width: 992px) {
  .lesson-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .lesson-sidebar {
    position: static;
  }
}

.breadcrumb a,
.notes-link { display: inline-flex; align-items: center; min-height: 32px; }
.sidebar-lesson { min-height: 44px; }

@media (max-width: 602px) {
  .lesson-article { padding: var(--space-md); }
  .lesson-head-actions,
  .qb-lesson-actions { flex-direction: column; align-items: stretch; width: 100%; }
  .lesson-head-actions :deep(.app-btn),
  .qb-lesson-actions :deep(.app-btn) { width: 100%; white-space: normal; }
  .qb-lesson-card,
  .lesson-quiz-banner { padding: var(--space-md); }
  .quiz-banner-info { min-width: 0; flex-basis: 100%; }
  .lesson-quiz-banner :deep(.app-btn) { width: 100%; }
}
</style>
