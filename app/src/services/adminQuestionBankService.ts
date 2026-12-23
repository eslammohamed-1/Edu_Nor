import { apiFetch, getApiBase } from '@/services/http/client';
import type { Stage } from '@/types/course';
import type { QuestionDifficulty, QuestionType } from '@/types/quiz';

export type QuestionBankStatus = 'draft' | 'published' | 'archived';

export interface AdminQuestionBankItem {
  id: string;
  stage: Stage;
  grade: string;
  secondaryTrack: string | null;
  term: number | null;
  subjectId: string | null;
  chapterId: string | null;
  lessonId: string | null;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  points: number;
  stem: string;
  payloadJson: Record<string, unknown>;
  explanation: string;
  learningOutcome: string | null;
  tags: string[];
  isFreePreview: boolean;
  status: QuestionBankStatus;
  sourceTag: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminQuestionBankStats {
  total: number;
  published: number;
  draft: number;
  archived: number;
}

export interface AdminQuestionBankFilters {
  stage?: Stage;
  grade?: string;
  subjectId?: string;
  chapterId?: string;
  lessonId?: string;
  difficulty?: QuestionDifficulty;
  type?: string;
  status?: QuestionBankStatus;
  isFreePreview?: boolean;
  sourceTag?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface ImportDefaults {
  stage?: Stage;
  grade?: string;
  term?: number;
  subjectId?: string;
  chapterId?: string;
  lessonId?: string;
  difficulty?: QuestionDifficulty;
  status?: QuestionBankStatus;
  sourceTag?: string;
  isFreePreview?: boolean;
}

export interface ImportQuestionsResult {
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  importedCount: number;
  errors: ImportRowError[];
  preview: Array<{
    stage: Stage;
    grade: string;
    subjectId: string | null;
    type: QuestionType;
    difficulty: QuestionDifficulty;
    points: number;
    stem: string;
    status: QuestionBankStatus;
    isFreePreview: boolean;
    sourceTag: string | null;
  }>;
  error?: string;
}

export async function fetchAdminQuestions(
  filters: AdminQuestionBankFilters = {}
): Promise<{ items: AdminQuestionBankItem[]; total: number; stats: AdminQuestionBankStats }> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v));
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch(`/api/v1/admin/question-bank${suffix}`);
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? 'تعذّر تحميل بنك الأسئلة');
  }
  return (await res.json()) as {
    items: AdminQuestionBankItem[];
    total: number;
    stats: AdminQuestionBankStats;
  };
}

export async function fetchAdminQuestion(id: string): Promise<AdminQuestionBankItem> {
  const res = await apiFetch(`/api/v1/admin/question-bank/${encodeURIComponent(id)}`);
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? 'تعذّر تحميل السؤال');
  }
  const body = (await res.json()) as { item: AdminQuestionBankItem };
  return body.item;
}

export async function createAdminQuestion(
  payload: Record<string, unknown>
): Promise<AdminQuestionBankItem> {
  const res = await apiFetch('/api/v1/admin/question-bank', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as {
    item?: AdminQuestionBankItem;
    error?: string;
  };
  if (!res.ok || !body.item) throw new Error(body.error ?? 'تعذّر إنشاء السؤال');
  return body.item;
}

export async function updateAdminQuestion(
  id: string,
  payload: Record<string, unknown>
): Promise<AdminQuestionBankItem> {
  const res = await apiFetch(`/api/v1/admin/question-bank/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as {
    item?: AdminQuestionBankItem;
    error?: string;
  };
  if (!res.ok || !body.item) throw new Error(body.error ?? 'تعذّر تحديث السؤال');
  return body.item;
}

export async function updateAdminQuestionStatus(
  id: string,
  patch: { status?: QuestionBankStatus; isFreePreview?: boolean }
): Promise<AdminQuestionBankItem> {
  const res = await apiFetch(`/api/v1/admin/question-bank/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  });
  const body = (await res.json().catch(() => ({}))) as {
    item?: AdminQuestionBankItem;
    error?: string;
  };
  if (!res.ok || !body.item) throw new Error(body.error ?? 'تعذّر تحديث حالة السؤال');
  return body.item;
}

export async function bulkUpdateAdminQuestions(payload: {
  ids: string[];
  status?: QuestionBankStatus;
  isFreePreview?: boolean;
}): Promise<{ ok: boolean; count: number }> {
  const res = await apiFetch('/api/v1/admin/question-bank/bulk-status', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    count?: number;
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? 'تعذّر التحديث الجماعي');
  return { ok: Boolean(body.ok), count: Number(body.count ?? 0) };
}

export async function deleteAdminQuestion(id: string): Promise<void> {
  const res = await apiFetch(`/api/v1/admin/question-bank/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!res.ok && res.status !== 204) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'تعذّر حذف السؤال');
  }
}

export async function importAdminQuestions(payload: {
  format: 'json' | 'csv' | 'xlsx';
  content: unknown;
  dryRun: boolean;
  defaults?: ImportDefaults;
}): Promise<ImportQuestionsResult> {
  const res = await apiFetch('/api/v1/admin/question-bank/import', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const body = (await res.json().catch(() => ({}))) as Partial<ImportQuestionsResult> & {
    error?: string;
  };
  if (!res.ok && !body.errors) {
    throw new Error(body.error ?? 'تعذّر استيراد الأسئلة');
  }
  return {
    dryRun: Boolean(body.dryRun ?? payload.dryRun),
    totalRows: Number(body.totalRows ?? 0),
    validCount: Number(body.validCount ?? 0),
    invalidCount: Number(body.invalidCount ?? 0),
    importedCount: Number(body.importedCount ?? 0),
    errors: body.errors ?? [],
    preview: body.preview ?? [],
    error: body.error
  };
}

export async function downloadQuestionTemplate(format: 'xlsx' | 'csv' | 'json'): Promise<void> {
  if (!getApiBase()) throw new Error('الخادم غير متصل');
  const res = await apiFetch(`/api/v1/admin/question-bank/template?format=${format}`);
  if (!res.ok) throw new Error('تعذّر تحميل القالب');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `questions-template.${format}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
