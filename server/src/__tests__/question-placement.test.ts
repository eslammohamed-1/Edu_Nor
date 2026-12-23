import { describe, expect, it } from 'vitest';
import { canonicalGrade, placeQuestion, type PlacementLookup } from '../lib/question-placement.js';
import { readableTitle } from '../lib/question-places.js';
import type { NormalizedQuestionBankRecord } from '../lib/question-bank-import.js';

const course = { subjectId: 'arabic', stage: 'primary', grade: 'الصف الأول الابتدائي', term: 2 };
const lookup: PlacementLookup = {
  chapters: new Map([['ch-1', course], ['ch-2', course]]),
  lessons: new Map([['les-1', { ...course, chapterId: 'ch-1' }]]),
  offered: new Set(['primary|الصف الأول الابتدائي|arabic'])
};
const rec = (over: Partial<NormalizedQuestionBankRecord>) =>
  ({
    stage: 'primary',
    grade: 'الصف الأول الابتدائي',
    term: null,
    subjectId: null,
    chapterId: null,
    lessonId: null,
    ...over
  }) as NormalizedQuestionBankRecord;

describe('question placement', () => {
  it('accepts common spellings of a grade and rejects unknown ones', () => {
    expect(canonicalGrade('primary', ' الصف الاول  الابتدائى')).toBe('الصف الأول الابتدائي');
    expect(canonicalGrade('primary', 'الأول الابتدائي')).toBe('الصف الأول الابتدائي');
    expect(canonicalGrade('secondary', 'الصف الأول الابتدائي')).toBeNull();
    expect(placeQuestion(rec({ grade: 'رابعة' }), lookup)[0]?.field).toBe('grade');
  });

  it('fills the subject, unit and term from the lesson', () => {
    const r = rec({ lessonId: 'les-1' });
    expect(placeQuestion(r, lookup)).toEqual([]);
    expect(r).toMatchObject({ subjectId: 'arabic', chapterId: 'ch-1', term: 2 });
  });

  it('rejects a place that contradicts itself', () => {
    const fields = (over: Partial<NormalizedQuestionBankRecord>) =>
      placeQuestion(rec(over), lookup).map((e) => e.field);
    expect(fields({ lessonId: 'les-1', chapterId: 'ch-2' })).toEqual(['lessonId']);
    expect(fields({ lessonId: 'les-1', grade: 'الصف الثاني الابتدائي' })).toEqual(['lessonId']);
    expect(fields({ chapterId: 'ch-1', subjectId: 'math' })).toEqual(['chapterId']);
    expect(fields({ subjectId: 'physics' })).toEqual(['subjectId']);
    expect(fields({ subjectId: 'arabic' })).toEqual([]);
    expect(fields({ chapterId: 'nope', lessonId: 'nope' })).toEqual(['chapterId', 'lessonId']);
  });

  it('shows numbered lessons as readable names', () => {
    expect(readableTitle('1.0', 'الدرس')).toBe('الدرس 1');
    expect(readableTitle('قانون أوم', 'الدرس')).toBe('قانون أوم');
  });
});
