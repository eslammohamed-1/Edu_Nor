import { describe, expect, it } from 'vitest';
import {
  sanitizeQuestionForStudent,
  sanitizeQuizForStudent
} from '../lib/question-sanitize.js';

describe('question-sanitize', () => {
  it('strips answer keys, explanations, and canonical orders across all 13 question types', () => {
    const questions: Array<Record<string, unknown>> = [
      {
        id: 'q-mcq',
        type: 'mcq',
        stem: 'Capital of Egypt?',
        explanation: 'Cairo is the capital.',
        choices: [
          { id: 'c1', label: 'Cairo', isCorrect: true },
          { id: 'c2', label: 'Alex', isCorrect: false }
        ]
      },
      {
        id: 'q-mrq',
        type: 'mrq',
        stem: 'Coastal cities?',
        explanation: 'Both are on the Mediterranean.',
        choices: [
          { id: 'c1', label: 'Alex', isCorrect: true },
          { id: 'c2', label: 'Matrouh', isCorrect: true },
          { id: 'c3', label: 'Cairo', isCorrect: false }
        ]
      },
      {
        id: 'q-opinion',
        type: 'opinion',
        stem: 'Difficulty?',
        explanation: 'Internal note',
        choices: [
          { id: 'c1', label: 'Easy', isCorrect: false },
          { id: 'c2', label: 'Hard', isCorrect: false }
        ]
      },
      {
        id: 'q-gap',
        type: 'gap',
        stem: '@BLANK is capital of Egypt',
        explanation: 'Cairo',
        choices: [
          { id: 'c1', label: 'Cairo', isCorrect: true },
          { id: 'c2', label: 'Giza', isCorrect: false }
        ]
      },
      {
        id: 'q-ordering',
        type: 'ordering',
        stem: 'Order 1..4',
        explanation: '1 then 2 then 3 then 4',
        choices: [
          { id: 'o1', label: '1', isCorrect: false },
          { id: 'o2', label: '2', isCorrect: false },
          { id: 'o3', label: '3', isCorrect: false },
          { id: 'o4', label: '4', isCorrect: false }
        ]
      },
      {
        id: 'q-matching',
        type: 'matching',
        stem: 'Match country to capital',
        explanation: 'Pairs explanation',
        pairs: [
          { id: 'p1', left: 'Egypt', right: 'Cairo' },
          { id: 'p2', left: 'France', right: 'Paris' },
          { id: 'p3', left: 'Japan', right: 'Tokyo' }
        ]
      },
      {
        id: 'q-gmrq',
        type: 'gmrq',
        stem: 'Pick per group',
        explanation: 'Group note',
        groups: [
          {
            name: 'G1',
            choices: [
              { id: 'a', label: 'A', isCorrect: true },
              { id: 'b', label: 'B', isCorrect: false }
            ]
          }
        ]
      },
      {
        id: 'q-string',
        type: 'string',
        stem: 'Red planet?',
        answer: 'Mars',
        explanation: 'Because iron oxide'
      },
      {
        id: 'q-frq',
        type: 'frq',
        stem: 'Write essay',
        answer: 'Long model answer',
        explanation: 'Rubric'
      },
      {
        id: 'q-input',
        type: 'input',
        stem: '5 + 10?',
        answer: '15',
        unit: 'cm',
        explanation: 'Simple sum'
      },
      {
        id: 'q-counting',
        type: 'counting',
        stem: 'How many?',
        answer: '5',
        unit: 'items',
        explanation: 'Count them'
      },
      {
        id: 'q-puzzle',
        type: 'puzzle',
        stem: 'Arrange',
        pieces: [
          { id: 'p1', url: '1.png' },
          { id: 'p2', url: '2.png' }
        ],
        solution: ['p2', 'p1'],
        completeImage: 'all.png',
        explanation: 'Complete'
      },
      {
        id: 'q-multipart',
        type: 'multipart',
        stem: 'Parent',
        statement: 'Read carefully',
        explanation: 'Parent exp',
        parts: [
          {
            id: 'sub-mcq',
            type: 'mcq',
            stem: 'Sub MCQ',
            explanation: 'Sub exp',
            choices: [
              { id: 's1', label: 'One', isCorrect: true },
              { id: 's2', label: 'Two', isCorrect: false }
            ]
          },
          {
            id: 'sub-input',
            type: 'input',
            stem: 'Sub input',
            answer: '42',
            unit: 'kg',
            explanation: 'Sub input exp'
          }
        ]
      }
    ];

    const originalSnapshot = JSON.stringify(questions);
    const sanitized = questions.map((q) => sanitizeQuestionForStudent(q, { seed: 'attempt-1' }));

    // Original input must remain untouched (server keeps full key in snapshot)
    expect(JSON.stringify(questions)).toBe(originalSnapshot);

    for (const sq of sanitized) {
      expect(sq).not.toHaveProperty('explanation');
      expect(sq).not.toHaveProperty('answer');
      expect(sq).not.toHaveProperty('solution');
    }

    // MCQ / MRQ / Opinion / Gap choices stripped of isCorrect
    for (const id of ['q-mcq', 'q-mrq', 'q-opinion', 'q-gap']) {
      const sq = sanitized.find((q) => q.id === id)!;
      const choices = sq.choices as Array<Record<string, unknown>>;
      for (const ch of choices) expect(ch).not.toHaveProperty('isCorrect');
    }

    // Ordering choices stripped and shuffled away from canonical order
    const ord = sanitized.find((q) => q.id === 'q-ordering')!;
    const ordIds = (ord.choices as Array<Record<string, unknown>>).map((c) => c.id);
    expect(ordIds).not.toEqual(['o1', 'o2', 'o3', 'o4']);
    expect([...ordIds].sort()).toEqual(['o1', 'o2', 'o3', 'o4']);

    // Matching pairs stripped of right, rightOptions provided and shuffled
    const match = sanitized.find((q) => q.id === 'q-matching')!;
    const pairs = match.pairs as Array<Record<string, unknown>>;
    for (const p of pairs) expect(p).not.toHaveProperty('right');
    const rightOptions = match.rightOptions as string[];
    expect(rightOptions).toHaveLength(3);
    expect(rightOptions).not.toEqual(['Cairo', 'Paris', 'Tokyo']);
    expect([...rightOptions].sort()).toEqual(['Cairo', 'Paris', 'Tokyo']);

    // GMRQ stripped
    const gmrq = sanitized.find((q) => q.id === 'q-gmrq')!;
    const gChoices = (gmrq.groups as Array<{ choices: Array<Record<string, unknown>> }>)[0]!.choices;
    for (const ch of gChoices) expect(ch).not.toHaveProperty('isCorrect');

    // Input/counting retain unit
    expect(sanitized.find((q) => q.id === 'q-input')!.unit).toBe('cm');
    expect(sanitized.find((q) => q.id === 'q-counting')!.unit).toBe('items');

    // Puzzle retains pieces + completeImage
    const pz = sanitized.find((q) => q.id === 'q-puzzle')!;
    expect(pz.pieces).toHaveLength(2);
    expect(pz.completeImage).toBe('all.png');

    // Multipart recursively sanitized
    const mp = sanitized.find((q) => q.id === 'q-multipart')!;
    const parts = mp.parts as Array<Record<string, unknown>>;
    expect(parts[0]).not.toHaveProperty('explanation');
    for (const ch of parts[0]!.choices as Array<Record<string, unknown>>) {
      expect(ch).not.toHaveProperty('isCorrect');
    }
    expect(parts[1]).not.toHaveProperty('answer');
    expect(parts[1]).not.toHaveProperty('explanation');
    expect(parts[1]!.unit).toBe('kg');
  });

  it('sanitizeQuizForStudent sanitizes quiz questions deterministically', () => {
    const quiz = {
      id: 'qz1',
      title: 'Demo',
      questions: [
        {
          id: 'q1',
          type: 'mcq',
          stem: 'Q?',
          explanation: 'Because',
          choices: [
            { id: 'a', label: 'A', isCorrect: true },
            { id: 'b', label: 'B', isCorrect: false }
          ]
        }
      ]
    };
    const out1 = sanitizeQuizForStudent(quiz);
    const out2 = sanitizeQuizForStudent(quiz);
    expect(out1).toEqual(out2);
    expect(
      ((out1.questions as Array<{ choices: Array<Record<string, unknown>> }>)[0]!.choices[0])
    ).not.toHaveProperty('isCorrect');
    // Original quiz still has isCorrect
    expect(quiz.questions[0]!.choices[0]!.isCorrect).toBe(true);
  });
});
