/** Backend catalog-model / content snapshot shape (admin read + PUT). */

export interface CatalogLessonSnap {
  id: string;
  title: string;
  description?: string;
  duration?: number;
  type?: string;
  videoUrl?: string;
  content?: string;
  keyPoints?: string[];
  order?: number;
  published?: boolean;
  courseId?: string;
  sourceLessonKey?: string;
}

export interface CatalogChapterSnap {
  id: string;
  title: string;
  description?: string;
  order?: number;
  lessons: CatalogLessonSnap[];
}

export interface CatalogCourseSnap {
  id: string;
  subjectId: string;
  offeringId?: string | null;
  title: string;
  description?: string;
  stage: string;
  grade: string;
  secondaryTrack?: string | null;
  academicYear?: string;
  term?: number | null;
  season?: number | null;
  instructor?: string;
  thumbnail?: string;
  duration?: number;
  lessonsCount?: number;
  studentsCount?: number;
  rating?: number;
  progress?: number;
  chapters?: CatalogChapterSnap[];
  published?: boolean;
  tags?: string[];
}

export interface CatalogSubjectSnap {
  id: string;
  name: string;
  slug: string;
  icon?: string;
  color?: string;
  stages?: string[];
  description?: string;
  lessonsCount?: number;
  coursesCount?: number;
  visible?: boolean;
}

export interface AdminCatalogModel {
  subjects: CatalogSubjectSnap[];
  courses: CatalogCourseSnap[];
  lessons?: CatalogLessonSnap[];
}
