import { describe, it, expect } from 'vitest';
import { gradeAnswer, isAnswerComplete, normalizeAnswerText } from '@/lib/quizGrade';
import type { AnyQuestion } from '@/types/quiz';

describe('quizGrade', () => {
  describe('normalizeAnswerText', () => {
    it('normalizes spaces and lowercase', () => {
      expect(normalizeAnswerText('  HELLO   world ')).toBe('hello world');
      expect(normalizeAnswerText('One')).toBe('one');
    });
  });

  describe('gradeAnswer', () => {
    it('grades MCQ correctly', () => {
      const q: AnyQuestion = {
        id: 'q1',
        type: 'mcq',
        stem: 'What is 1+1?',
        choices: [
          { id: 'c1', text: '1' },
          { id: 'c2', text: '2', isCorrect: true },
        ],
      };
      expect(gradeAnswer(q, 'c2')).toBe(true);
      expect(gradeAnswer(q, 'c1')).toBe(false);
      expect(gradeAnswer(q, null)).toBe(false);
    });

    it('grades MRQ correctly', () => {
      const q: AnyQuestion = {
        id: 'q2',
        type: 'mrq',
        stem: 'Select evens',
        choices: [
          { id: 'c1', text: '1' },
          { id: 'c2', text: '2', isCorrect: true },
          { id: 'c3', text: '4', isCorrect: true },
        ],
      };
      expect(gradeAnswer(q, JSON.stringify(['c2', 'c3']))).toBe(true);
      expect(gradeAnswer(q, JSON.stringify(['c2']))).toBe(false); // missing c3
      expect(gradeAnswer(q, JSON.stringify(['c1', 'c2', 'c3']))).toBe(false); // extra c1
    });

    it('grades String/Input correctly', () => {
      const q: AnyQuestion = {
        id: 'q3',
        type: 'string',
        stem: 'Enter hello',
        answer: 'Hello',
      };
      expect(gradeAnswer(q, 'hello')).toBe(true);
      expect(gradeAnswer(q, ' HELLO ')).toBe(true);
      expect(gradeAnswer(q, 'world')).toBe(false);
    });

    it('grades Ordering correctly', () => {
      const q: AnyQuestion = {
        id: 'q4',
        type: 'ordering',
        stem: 'Order 1,2,3',
        choices: [
          { id: 'c1', text: '1' },
          { id: 'c2', text: '2' },
          { id: 'c3', text: '3' },
        ],
      };
      expect(gradeAnswer(q, JSON.stringify(['c1', 'c2', 'c3']))).toBe(true);
      expect(gradeAnswer(q, JSON.stringify(['c2', 'c1', 'c3']))).toBe(false);
    });

    it('grades Matching correctly', () => {
      const q: AnyQuestion = {
        id: 'q5',
        type: 'matching',
        stem: 'Match',
        pairs: [
          { id: 'p1', left: 'A', right: '1' },
          { id: 'p2', left: 'B', right: '2' },
        ],
      };
      expect(gradeAnswer(q, JSON.stringify({ p1: '1', p2: '2' }))).toBe(true);
      expect(gradeAnswer(q, JSON.stringify({ p1: '2', p2: '1' }))).toBe(false);
      expect(gradeAnswer(q, JSON.stringify({ p1: '1' }))).toBe(false);
    });
  });

  describe('isAnswerComplete', () => {
    it('handles null/empty', () => {
      const q: AnyQuestion = { id: '1', type: 'string', stem: 'S', answer: 'A' };
      expect(isAnswerComplete(q, null)).toBe(false);
      expect(isAnswerComplete(q, '')).toBe(false);
      expect(isAnswerComplete(q, '   ')).toBe(false);
    });

    it('handles MCQ/String', () => {
      const q: AnyQuestion = { id: '1', type: 'string', stem: 'S', answer: 'A' };
      expect(isAnswerComplete(q, 'abc')).toBe(true);
    });

    it('handles Matching', () => {
      const q: AnyQuestion = {
        id: 'q5',
        type: 'matching',
        stem: 'Match',
        pairs: [
          { id: 'p1', left: 'A', right: '1' },
          { id: 'p2', left: 'B', right: '2' },
        ],
      };
      expect(isAnswerComplete(q, JSON.stringify({}))).toBe(false);
      expect(isAnswerComplete(q, JSON.stringify({ p1: '1' }))).toBe(false);
      expect(isAnswerComplete(q, JSON.stringify({ p1: '1', p2: '2' }))).toBe(true);
    });

    it('handles sanitized questions safely (missing answer, solution, pairs[].right, isCorrect)', () => {
      const sanitizedStr: AnyQuestion = { id: 's1', type: 'string', stem: 'Q' };
      const sanitizedInput: AnyQuestion = { id: 'i1', type: 'input', stem: 'Q', unit: 'm' };
      const sanitizedMatch: AnyQuestion = {
        id: 'm1',
        type: 'matching',
        stem: 'Q',
        pairs: [
          { id: 'p1', left: 'A' },
          { id: 'p2', left: 'B' }
        ],
        rightOptions: ['1', '2']
      };
      const sanitizedPuzzle: AnyQuestion = {
        id: 'z1',
        type: 'puzzle',
        stem: 'Q',
        pieces: [
          { id: 'pc1', url: '1.png' },
          { id: 'pc2', url: '2.png' }
        ],
        completeImage: 'all.png'
      };
      const sanitizedMcq: AnyQuestion = {
        id: 'c1',
        type: 'mcq',
        stem: 'Q',
        choices: [
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' }
        ]
      };

      expect(gradeAnswer(sanitizedStr, 'anything')).toBe(false);
      expect(gradeAnswer(sanitizedInput, '42')).toBe(false);
      expect(gradeAnswer(sanitizedMatch, JSON.stringify({ p1: '1', p2: '2' }))).toBe(false);
      expect(gradeAnswer(sanitizedPuzzle, JSON.stringify(['pc1', 'pc2']))).toBe(false);
      expect(gradeAnswer(sanitizedMcq, 'a')).toBe(false);

      expect(isAnswerComplete(sanitizedPuzzle, JSON.stringify(['pc1']))).toBe(false);
      expect(isAnswerComplete(sanitizedPuzzle, JSON.stringify(['pc1', 'pc2']))).toBe(true);
      expect(isAnswerComplete(sanitizedMatch, JSON.stringify({ p1: '1', p2: '2' }))).toBe(true);
    });
  });
});
