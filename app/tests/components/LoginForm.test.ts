import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const push = vi.fn();
const query: Record<string, string> = {};
vi.mock('vue-router', () => ({
  useRoute: () => ({ query, fullPath: '/login' }),
  useRouter: () => ({ push })
}));
vi.mock('@/lib/audit', () => ({ audit: vi.fn(), auditGuest: vi.fn() }));

import LoginForm from '@/components/auth/LoginForm.vue';
import { useAuthStore } from '@/stores/auth';

async function submit(result: true | 'twofa') {
  const auth = useAuthStore();
  auth.login = vi.fn(async () => {
    if (result === true) {
      auth.user = { id: 'u', name: 'ط', email: 's@example.com', role: 'student', createdAt: '' };
    }
    return result;
  });
  const wrapper = mount(LoginForm, {
    global: { stubs: { AppIcon: true, RouterLink: { props: ['to'], template: '<a><slot /></a>' } } }
  });
  await wrapper.find('input[type="email"]').setValue('s@example.com');
  await wrapper.find('input[type="password"]').setValue('Correct-Horse-9931');
  await wrapper.find('form').trigger('submit');
  await flushPromises();
  return wrapper;
}

describe('LoginForm', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    push.mockClear();
    delete query.redirect;
  });

  it('returns the student to the quiz they asked for', async () => {
    query.redirect = '/quiz/q1';
    const wrapper = await submit(true);
    expect(push).toHaveBeenCalledWith('/quiz/q1');
    expect(wrapper.text()).toContain('لتبدأ الاختبار');
  });

  it('carries the quiz through two-factor', async () => {
    query.redirect = '/quiz/q1';
    await submit('twofa');
    expect(push).toHaveBeenCalledWith({ path: '/two-factor', query: { redirect: '/quiz/q1' } });
  });

  it('ignores an outside address and opens the dashboard', async () => {
    query.redirect = 'https://evil.test';
    const wrapper = await submit(true);
    expect(push).toHaveBeenCalledWith('/dashboard');
    expect(wrapper.text()).not.toContain('لتبدأ الاختبار');
  });
});
