import { describe, expect, it } from 'vitest';
import { buildCatalogRows, contentSnapshotSchema, diffRows } from '../lib/catalog-content.js';

function snapshot(lessons: Array<Record<string, unknown>>) {
  return contentSnapshotSchema.parse({
    subjects: [{ id: 's1', name: 'رياضيات', slug: 'math' }],
    courses: [
      {
        id: 'c1',
        subjectId: 's1',
        title: 'كورس',
        stage: 'prep',
        grade: 'g1',
        chapters: [{ id: 'ch1', title: 'وحدة', lessons }]
      }
    ]
  });
}

describe('catalog snapshot diff', () => {
  it('re-saving an unchanged catalog writes nothing', () => {
    const { lessons } = buildCatalogRows(snapshot([{ id: 'l1', title: 'أول' }, { id: 'l2', title: 'ثان' }]));
    const stored = lessons.map((l) => ({ ...l, createdAt: new Date(), updatedAt: new Date() }));
    expect(diffRows(stored, lessons)).toEqual({ create: [], update: [], removeIds: [] });
  });

  it('touches only the lesson that changed, so other lessons keep their student data', () => {
    const before = buildCatalogRows(
      snapshot([{ id: 'l1', title: 'أول', videoUrl: 'https://v/1' }, { id: 'l2', title: 'ثان' }, { id: 'l3', title: 'ثالث' }])
    ).lessons;
    const after = buildCatalogRows(
      snapshot([{ id: 'l1', title: 'أول' }, { id: 'l2', title: 'ثان' }, { id: 'l4', title: 'جديد' }])
    ).lessons;

    const diff = diffRows(before, after);
    expect(diff.update.map((l) => [l.id, l.videoUrl])).toEqual([['l1', null]]);
    expect(diff.create.map((l) => l.id)).toEqual(['l4']);
    expect(diff.removeIds).toEqual(['l3']);
  });

  it('keeps the original lesson key that quizzes refer to', () => {
    const { lessons } = buildCatalogRows(
      snapshot([{ id: 'l1__dup1_ch1', sourceLessonKey: 'l1', title: 'مكرر' }])
    );
    expect(lessons[0]?.sourceLessonKey).toBe('l1');
  });
});
