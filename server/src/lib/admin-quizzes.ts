import { z } from 'zod';

/** مصفوفة الاختبارات كما تحفظ في AdminSnapshot (حقول سوبر إضافية اختيارية). */
export const adminQuizzesArraySchema = z.array(z.record(z.unknown()));

function isRecord(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * The admin quiz builder used to save `{ text, options, correctOptionId }`, which nothing else
 * understands: grading always failed and `correctOptionId` was sent to students.
 * Converts such questions to the engine shape `{ stem, choices[].isCorrect }`; others are returned as is.
 */
export function normalizeAdminQuestion(q: Record<string, unknown>): Record<string, unknown> {
  if (!('text' in q) && !('options' in q) && !('correctOptionId' in q)) return q;
  const { text, options, correctOptionId, ...rest } = q;
  const out: Record<string, unknown> = { ...rest };
  if (typeof out.stem !== 'string') out.stem = typeof text === 'string' ? text : '';
  if (!Array.isArray(out.choices) && Array.isArray(options)) {
    out.choices = options.filter(isRecord).map((o) => ({
      id: String(o.id ?? ''),
      label: String(o.label ?? ''),
      isCorrect: correctOptionId != null && String(o.id ?? '') === String(correctOptionId)
    }));
  }
  return out;
}

export function normalizeAdminQuizzes(quizzes: Record<string, unknown>[]): Record<string, unknown>[] {
  return quizzes.map((quiz) =>
    Array.isArray(quiz.questions)
      ? { ...quiz, questions: quiz.questions.map((q) => (isRecord(q) ? normalizeAdminQuestion(q) : q)) }
      : quiz
  );
}

/** Validated and normalised `AdminSnapshot.quizzes` payload. Throws when it is not a list of objects. */
export function parseAdminQuizzesPayload(data: unknown): Record<string, unknown>[] {
  const parsed = adminQuizzesArraySchema.safeParse(data);
  if (!parsed.success) throw new Error('قائمة اختبارات غير صالحة');
  return normalizeAdminQuizzes(parsed.data);
}
