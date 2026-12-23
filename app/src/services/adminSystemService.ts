import { apiFetch, getApiBase } from '@/services/http/client';
import type { AuditEntry } from '@/stores/admin/adminAudit';
import type { AdminSessionRow } from '@/types/adminSession';
import type { StoredAuthPayload } from '@/lib/authStorage';
import type { User } from '@/types/auth';
import type { ActiveGradesConfig } from '@/types/course';

export interface AdminAvailableGradeItem {
  stage: 'primary' | 'prep' | 'secondary';
  grade: string;
  coursesCount: number;
  questionsCount: number;
}

export interface AdminActiveGradesResponse {
  config: ActiveGradesConfig;
  availableGrades: AdminAvailableGradeItem[];
}

export interface AdminAnalyticsOverview {
  days: 7 | 30 | 90;
  totals: {
    users: number;
    students: number;
    activeUsers: number;
    subjects: number;
    courses: number;
    publishedCourses: number;
    lessons: number;
    quizzes: number;
    publishedQuizzes: number;
    questionsTotal: number;
    questionsPublished: number;
    questionsDraft: number;
    attemptsTotal: number;
    attemptsCompleted: number;
    avgScorePct: number;
    passRatePct: number;
    certificatesTotal: number;
    activeSessions: number;
  };
  dailySeries: Array<{
    date: string;
    signups: number;
    attempts: number;
    lessonsCompleted: number;
  }>;
  gradeDistribution: Array<{ grade: string; count: number }>;
  questionBankByDifficulty: { easy: number; medium: number; hard: number };
  questionBankByStage: Array<{ stage: string; count: number }>;
  funnel: {
    registered: number;
    startedPractice: number;
    completedAttempt: number;
    earnedCertificate: number;
  };
  hardestQuestions: Array<{
    questionId: string;
    stem: string;
    subjectId: string | null;
    difficulty: string;
    attempts: number;
    correct: number;
    wrong: number;
    wrongRatePct: number;
  }>;
  recentUsers: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    grade: string | null;
    createdAt: string;
  }>;
  recentFailedLogins: Array<{
    id: string;
    email: string;
    ip: string | null;
    createdAt: string;
  }>;
}

export async function fetchAdminSnapshot<T>(key: string): Promise<T | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch(`/api/v1/admin/snapshots/${key}`);
  if (!res.ok) return null;
  const body = (await res.json()) as { data: T | null };
  return body.data;
}

export async function saveAdminSnapshot<T>(key: string, data: T): Promise<boolean> {
  if (!getApiBase()) return false;
  const res = await apiFetch(`/api/v1/admin/snapshots/${key}`, {
    method: 'PUT',
    body: JSON.stringify({ data })
  });
  return res.ok;
}

export async function fetchAuditLogs(): Promise<AuditEntry[] | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch('/api/v1/admin/audit');
  if (!res.ok) return null;
  const body = (await res.json()) as { logs: AuditEntry[] };
  return body.logs;
}

export async function postAuditLog(
  action: string,
  target?: AuditEntry['target'],
  meta?: Record<string, unknown>
): Promise<boolean> {
  if (!getApiBase()) return false;
  const res = await apiFetch('/api/v1/admin/audit', {
    method: 'POST',
    body: JSON.stringify({ action, target, meta })
  });
  return res.ok;
}

export async function fetchAdminSessions(): Promise<AdminSessionRow[] | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch('/api/v1/admin/sessions');
  if (!res.ok) return null;
  const body = (await res.json()) as { sessions: AdminSessionRow[] };
  return body.sessions;
}

export async function revokeAdminSession(id: string): Promise<boolean> {
  if (!getApiBase()) return false;
  const res = await apiFetch(`/api/v1/admin/sessions/${id}`, { method: 'DELETE' });
  return res.ok || res.status === 204;
}

export async function impersonateRemote(userId: string): Promise<StoredAuthPayload | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch('/api/v1/admin/impersonate', {
    method: 'POST',
    body: JSON.stringify({ userId })
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { user: User; accessToken: string };
  return { user: body.user, token: body.accessToken };
}

export async function fetchAdminActiveGrades(): Promise<AdminActiveGradesResponse | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch('/api/v1/admin/active-grades');
  if (!res.ok) return null;
  return (await res.json()) as AdminActiveGradesResponse;
}

export async function saveAdminActiveGrades(
  config: ActiveGradesConfig
): Promise<{ ok: boolean; config?: ActiveGradesConfig; error?: string }> {
  if (!getApiBase()) return { ok: false, error: 'الخادم غير متصل' };
  const res = await apiFetch('/api/v1/admin/active-grades', {
    method: 'PUT',
    body: JSON.stringify(config)
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: err.error ?? 'فشل حفظ إعدادات الصفوف' };
  }
  const body = (await res.json()) as { ok: boolean; config: ActiveGradesConfig };
  return { ok: body.ok, config: body.config };
}

export async function fetchAdminAnalyticsOverview(
  days: 7 | 30 | 90 = 30
): Promise<AdminAnalyticsOverview | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch(`/api/v1/admin/analytics/overview?days=${days}`);
  if (!res.ok) return null;
  return (await res.json()) as AdminAnalyticsOverview;
}
