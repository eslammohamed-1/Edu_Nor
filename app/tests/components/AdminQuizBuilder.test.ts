import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { gradeAnswer } from '@/lib/quizGrade';
import type { AnyQuestion } from '@/types/quiz';

const push = vi.fn();
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'quiz_1' } }),
  useRouter: () => ({ push, back: vi.fn() })
}));
vi.mock('@/lib/audit', () => ({ audit: vi.fn() }));
vi.mock('@/services/http/client', () => ({ getApiBase: vi.fn(() => null) }));

import AdminQuizBuilder from '@/views/admin/AdminQuizBuilder.vue';
import { useAdminQuizzesStore } from '@/stores/admin/adminQuizzes';

const matching: AnyQuestion = {
  id: 'm1',
  type: 'matching',
  stem: 'وصّل',
  pairs: [{ id: 'p1', left: 'أ', right: '1' }]
};

function mountWith(questions: unknown[]) {
  const store = useAdminQuizzesStore();
  store.quizzes.unshift({
    id: 'quiz_1',
    title: 'اختبار',
    description: '',
    subjectId: 's',
    grade: 'g',
    duration: 10,
    passingScore: 60,
    questions: questions as AnyQuestion[],
    status: 'draft',
    createdAt: '',
    updatedAt: ''
  });
  const wrapper = mount(AdminQuizBuilder, { global: { stubs: { AppIcon: true } } });
  const saved = () => store.getById('quiz_1')!.questions;
  const save = () =>
    wrapper.findAll('button').find((b) => b.text().includes('حفظ الاختبار'))!.trigger('click');
  return { wrapper, saved, save };
}

describe('AdminQuizBuilder', () => {
  beforeEach(() => {
    localStorage.clear();
    push.mockClear();
    setActivePinia(createPinia());
  });

  it('saves new questions in the shape the quiz engine grades', async () => {
    const { wrapper, saved, save } = mountWith([]);
    await wrapper.find('.add-q-btn').trigger('click');
    await wrapper.findAll('.qb-editor-panel input[type="radio"]')[1]!.trigger('change');
    await save();

    const q = saved()[0]!;
    expect(gradeAnswer(q, 'b')).toBe(true);
    expect(gradeAnswer(q, 'a')).toBe(false);
    expect(JSON.stringify(q)).not.toContain('correctOptionId');
    expect(push).toHaveBeenCalledWith('/admin/quizzes');
  });

  it('opens a quiz saved by the old builder and repairs it on save', async () => {
    const { wrapper, saved, save } = mountWith([
      {
        id: 'q_1',
        type: 'mcq',
        text: 'عاصمة مصر؟',
        options: [{ id: 'a', label: 'أسوان' }, { id: 'b', label: 'القاهرة' }],
        correctOptionId: 'b'
      }
    ]);
    expect(wrapper.find('.q-text').text()).toBe('عاصمة مصر؟');
    await save();
    expect(gradeAnswer(saved()[0]!, 'b')).toBe(true);
  });

  it('keeps question types it cannot edit exactly as they were', async () => {
    const { wrapper, saved, save } = mountWith([matching]);
    await wrapper.find('.q-item').trigger('click');
    expect(wrapper.find('.type-note').exists()).toBe(true);
    await save();
    expect(saved()).toEqual([matching]);
  });

  it('refuses to save a question left without a correct answer', async () => {
    const { wrapper, saved, save } = mountWith([]);
    await wrapper.find('.add-q-btn').trigger('click');
    await wrapper.findAll('.opt-remove')[0]!.trigger('click');
    await save();
    expect(saved()).toEqual([]);
    expect(push).not.toHaveBeenCalled();
  });
});
