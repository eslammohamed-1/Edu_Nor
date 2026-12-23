import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/services/http/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/http/client')>()),
  getApiBase: vi.fn(() => 'https://api.example.com')
}));
const page = { default: { template: '<div />' } };
vi.mock('@/views/QuizPage.vue', () => page);
vi.mock('@/views/PracticeBuilderPage.vue', () => page);
vi.mock('@/views/LoginPage.vue', () => page);
vi.mock('@/views/OnboardingPage.vue', () => page);
vi.mock('@/views/DashboardPage.vue', () => page);

import router from '@/router';
import { getApiBase } from '@/services/http/client';
import { safeRedirect } from '@/lib/safeRedirect';
import { useAuthStore } from '@/stores/auth';

function signIn(onboardingCompleted = true) {
  const auth = useAuthStore();
  auth.token = 'tok';
  auth.user = {
    id: 'u1',
    name: 'طالب',
    email: 's@example.com',
    role: 'student',
    createdAt: '',
    onboardingCompleted
  };
}

describe('starting a quiz needs an account', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    vi.mocked(getApiBase).mockReturnValue('https://api.example.com');
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    await router.push('/quiz');
  });

  it.each(['/quiz/history-quiz-1', '/quiz/session', '/practice?lessonId=l1&mode=exam'])(
    'sends a guest from %s to login and remembers the page',
    async (path) => {
      await router.push(path);
      expect(router.currentRoute.value.name).toBe('login');
      expect(router.currentRoute.value.query.redirect).toBe(path);
    }
  );

  it('still lets a guest browse the quiz list', () => {
    expect(router.currentRoute.value.name).toBe('quiz-list');
  });

  it('lets a signed-in student in', async () => {
    signIn();
    await router.push('/quiz/history-quiz-1');
    expect(router.currentRoute.value.name).toBe('quiz');
  });

  it('keeps the quiz while a new student goes through onboarding', async () => {
    signIn(false);
    await router.push('/quiz/history-quiz-1');
    expect(router.currentRoute.value.name).toBe('onboarding');
    expect(router.currentRoute.value.query.redirect).toBe('/quiz/history-quiz-1');
  });

  it('skips the login page for someone already signed in', async () => {
    signIn();
    await router.push('/login?redirect=/quiz/history-quiz-1');
    expect(router.currentRoute.value.fullPath).toBe('/quiz/history-quiz-1');
  });

  it('does not lock the demo build, which has no server to sign in to', async () => {
    vi.mocked(getApiBase).mockReturnValue(null);
    await router.push('/quiz/history-quiz-1');
    expect(router.currentRoute.value.name).toBe('quiz');
  });
});

describe('safeRedirect', () => {
  it.each(['/quiz/a', '/practice?lessonId=1&mode=exam'])('keeps the internal path %s', (p) => {
    expect(safeRedirect(p)).toBe(p);
  });
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)', '/', '', undefined, ['/quiz']])(
    'ignores %s',
    (p) => {
      expect(safeRedirect(p)).toBeNull();
    }
  );
});
