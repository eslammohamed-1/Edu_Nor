import type { AnyQuestion, McqQuestion } from '@/types/quiz';

type RawQuestion = Record<string, unknown>;

function isRecord(v: unknown): v is RawQuestion {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * The builder used to save `{ text, options, correctOptionId }`, which the quiz engine cannot
 * read or grade. Converts those (old saves, old exported JSON) to `{ stem, choices[].isCorrect }`
 * and returns a copy of anything already in the engine shape.
 */
export function toEngineQuestion(raw: RawQuestion, fallbackId: string): AnyQuestion {
  const { text, options, correctOptionId, ...rest } = JSON.parse(JSON.stringify(raw)) as RawQuestion;
  const q: RawQuestion = { ...rest, id: String(rest.id || fallbackId), type: rest.type ?? 'mcq' };
  if (typeof q.stem !== 'string') q.stem = typeof text === 'string' ? text : '';
  if (!Array.isArray(q.choices) && Array.isArray(options)) {
    q.choices = options.filter(isRecord).map((o) => ({
      id: String(o.id ?? ''),
      label: String(o.label ?? ''),
      isCorrect: correctOptionId != null && String(o.id ?? '') === String(correctOptionId)
    }));
  }
  return q as unknown as AnyQuestion;
}

export function newMcqQuestion(id: string): McqQuestion {
  return {
    id,
    type: 'mcq',
    stem: 'سؤال جديد',
    points: 1,
    choices: [
      { id: 'a', label: 'الخيار أ', isCorrect: true },
      { id: 'b', label: 'الخيار ب', isCorrect: false },
      { id: 'c', label: 'الخيار ج', isCorrect: false },
      { id: 'd', label: 'الخيار د', isCorrect: false }
    ],
    explanation: ''
  };
}

/** An id not used by any current choice; reusing one would make two choices the same answer. */
export function nextChoiceId(q: McqQuestion): string {
  const used = new Set(q.choices.map((c) => c.id));
  for (const letter of 'abcdefghijklmnopqrstuvwxyz') if (!used.has(letter)) return letter;
  return `opt_${Date.now()}`;
}

export function isMcq(q: AnyQuestion | null | undefined): q is McqQuestion {
  return q?.type === 'mcq';
}

/** Why a question cannot be saved, or null. Only MCQ is editable here, so only MCQ is checked. */
export function questionProblem(q: AnyQuestion): string | null {
  if (!isMcq(q)) return null;
  if (!q.stem.trim()) return 'نص السؤال فارغ';
  if (!Array.isArray(q.choices) || q.choices.length < 2) return 'السؤال يحتاج خيارين على الأقل';
  if (q.choices.some((c) => !c.label.trim())) return 'يوجد خيار بدون نص';
  if (q.choices.filter((c) => c.isCorrect).length !== 1) return 'حدد إجابة صحيحة واحدة';
  return null;
}
