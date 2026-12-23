import { describe, expect, it } from 'vitest';
import {
  catalogModelToFlatAdmin,
  isEmptyCatalogSnapshot,
  mergeFlatAdminIntoCatalog
} from '@/lib/adminContentMapper';
import type { AdminCatalogModel } from '@/types/adminCatalog';

const sampleCatalog: AdminCatalogModel = {
  subjects: [
    {
      id: 'subj-1',
      name: 'رياضيات',
      slug: 'math',
      icon: 'Calculator',
      color: '#1E3A5F',
      stages: ['primary'],
      visible: true
    }
  ],
  courses: [
    {
      id: 'course-1',
      subjectId: 'subj-1',
      title: 'رياضيات — الصف الأول',
      description: '',
      stage: 'primary',
      grade: 'الصف الأول',
      instructor: '',
      duration: 0,
      published: true,
      chapters: [
        {
          id: 'ch-1',
          title: 'الوحدة 1',
          order: 0,
          lessons: [
            {
              id: 'lesson-1',
              title: 'الدرس الأول',
              description: 'وصف',
              duration: 10,
              type: 'video',
              order: 1,
              published: true,
              courseId: 'course-1'
            }
          ]
        },
        {
          id: 'ch-2',
          title: 'الوحدة 2',
          order: 1,
          lessons: [
            {
              id: 'lesson-2',
              title: 'درس محفوظ',
              description: '',
              duration: 5,
              type: 'reading',
              order: 1,
              published: false,
              courseId: 'course-1'
            }
          ]
        }
      ]
    }
  ],
  lessons: []
};

describe('adminContentMapper', () => {
  it('catalogModelToFlatAdmin flattens courses/chapters/lessons', () => {
    const flat = catalogModelToFlatAdmin(sampleCatalog);
    expect(flat.lessons).toHaveLength(2);
    expect(flat.subjects).toHaveLength(1);
    expect(flat.subjects[0]?.lessons).toHaveLength(2);
  });

  it('flat lessons get correct subjectId from course', () => {
    const flat = catalogModelToFlatAdmin(sampleCatalog);
    expect(flat.lessons.every((l) => l.subjectId === 'subj-1')).toBe(true);
    expect(flat.lessons[0]?.id).toBe('lesson-1');
  });

  it('mergeFlatAdminIntoCatalog preserves untouched courses and chapters', () => {
    const flat = catalogModelToFlatAdmin(sampleCatalog);
    flat.lessons[0]!.title = 'عنوان محدّث';

    const merged = mergeFlatAdminIntoCatalog(flat, sampleCatalog);
    expect(merged.courses).toHaveLength(1);
    expect(merged.courses[0]?.chapters).toHaveLength(2);
    expect(merged.courses[0]?.chapters?.[1]?.lessons[0]?.title).toBe('درس محفوظ');
    expect(merged.courses[0]?.chapters?.[0]?.lessons[0]?.title).toBe('عنوان محدّث');
  });

  it('lesson update in flat data updates nested lesson', () => {
    const flat = catalogModelToFlatAdmin(sampleCatalog);
    flat.lessons.find((l) => l.id === 'lesson-2')!.published = true;

    const merged = mergeFlatAdminIntoCatalog(flat, sampleCatalog);
    const updated = merged.courses[0]?.chapters?.[1]?.lessons[0];
    expect(updated?.published).toBe(true);
  });

  it('handles empty base and flat safely', () => {
    const flat = catalogModelToFlatAdmin({ subjects: [], courses: [], lessons: [] });
    expect(flat.subjects).toEqual([]);
    expect(flat.lessons).toEqual([]);

    const merged = mergeFlatAdminIntoCatalog(flat, { subjects: [], courses: [], lessons: [] });
    expect(isEmptyCatalogSnapshot(merged)).toBe(true);
    expect(merged.courses).toEqual([]);
  });
});
