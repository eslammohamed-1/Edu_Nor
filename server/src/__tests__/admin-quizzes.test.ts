import { describe, expect, it } from 'vitest';
import { normalizeAdminQuestion, parseAdminQuizzesPayload } from '../lib/admin-quizzes.js';
import { gradeAnswerJson } from '../lib/quiz-scoring.js';
import { sanitizeQuestionForStudent } from '../lib/question-sanitize.js';

const legacy = {
  id: 'q_1',
  type: 'mcq',
  text: 'عاصمة مصر؟',
  points: 1,
  options: [
    { id: 'a', label: 'القاهرة' },
    { id: 'b', label: 'أسوان' }
  ],
  correctOptionId: 'a',
  explanation: 'شرح'
};

describe('admin quizzes payload', () => {
  it('converts the old builder shape so the correct answer is graded as correct', () => {
    const q = normalizeAdminQuestion(legacy);
    expect(q).toEqual({
      id: 'q_1',
      type: 'mcq',
      stem: 'عاصمة مصر؟',
      points: 1,
      choices: [
        { id: 'a', label: 'القاهرة', isCorrect: true },
        { id: 'b', label: 'أسوان', isCorrect: false }
      ],
      explanation: 'شرح'
    });
    expect(gradeAnswerJson(q, 'a')).toBe(true);
    expect(gradeAnswerJson(q, 'b')).toBe(false);
  });

  it('never sends the answer key to students, converted or not', () => {
    for (const q of [legacy, normalizeAdminQuestion(legacy)]) {
      const sent = JSON.stringify(sanitizeQuestionForStudent(q));
      expect(sent).not.toContain('correctOptionId');
      expect(sent).not.toContain('isCorrect');
    }
  });

  it('leaves engine-shaped questions untouched', () => {
    const q = { id: 'm', type: 'matching', stem: 's', pairs: [{ id: 'p', left: 'l', right: 'r' }] };
    expect(normalizeAdminQuestion(q)).toBe(q);
  });

  it('rejects payloads that are not a list of quizzes', () => {
    expect(() => parseAdminQuizzesPayload({ nope: true })).toThrow('قائمة اختبارات غير صالحة');
  });
});
