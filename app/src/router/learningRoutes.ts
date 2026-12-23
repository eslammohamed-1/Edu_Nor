import type { RouteRecordRaw } from 'vue-router';

/**
 * تصفّح المحتوى التعليمي وبنك الأسئلة والتدريب والاختبارات.
 * `requiresAccount`: التصحيح على الخادم، فالبدء يحتاج حسابًا. لا يُطبّق في العرض التجريبي بلا خادم.
 */
export const learningRoutes: RouteRecordRaw[] = [
  {
    path: '/subjects',
    name: 'subjects',
    component: () => import('@/views/SubjectsPage.vue'),
    meta: { title: 'بنك الأسئلة والمواد — إديو نور' }
  },
  {
    path: '/subjects/:subjectSlug',
    name: 'subject',
    component: () => import('@/views/CoursePage.vue'),
    meta: { title: 'المادة — إديو نور' }
  },
  {
    path: '/lessons/:lessonId',
    name: 'lesson',
    component: () => import('@/views/LessonPage.vue'),
    meta: { title: 'الدرس وبنك الأسئلة — إديو نور' }
  },
  {
    path: '/practice',
    name: 'practice-builder',
    component: () => import('@/views/PracticeBuilderPage.vue'),
    meta: { title: 'كوّن اختبارك المخصص — إديو نور', requiresAccount: true }
  },
  {
    path: '/quiz',
    name: 'quiz-list',
    component: () => import('@/views/QuizPage.vue'),
    meta: { title: 'الاختبارات — إديو نور' }
  },
  {
    path: '/quiz/session',
    name: 'quiz-session',
    component: () => import('@/views/QuizPage.vue'),
    meta: { title: 'جلسة تدريب — إديو نور', requiresAccount: true }
  },
  {
    path: '/quiz/:quizId',
    name: 'quiz',
    component: () => import('@/views/QuizPage.vue'),
    meta: { title: 'اختبار — إديو نور', requiresAccount: true }
  }
];
