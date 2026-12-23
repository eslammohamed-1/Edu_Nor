import type {
  ActiveGradesConfig,
  QuestionCountsSummary,
  StageInfo
} from '@/types/course';
import { getApiBase } from '@/services/http/client';

export type CatalogPayload = { stages: StageInfo[] };

export type ActiveCatalogPayload = {
  config: ActiveGradesConfig;
  stages: StageInfo[];
  questionCounts: QuestionCountsSummary;
};

/** كتالوج المنصة المنشور (قراءة عامة؛ لا يتطلّب تسجيل دخول). */
export async function fetchPublicCatalog(): Promise<CatalogPayload | null> {
  const base = getApiBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/v1/catalog`, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return null;
    return (await res.json()) as CatalogPayload;
  } catch {
    return null;
  }
}

/** الكتالوج الخفيف للصفوف المفعّلة مع أعداد الأسئلة في كل مادة ووحدة ودرس. */
export async function fetchActiveCatalog(
  params?: { stage?: string; grade?: string },
  options?: { fresh?: boolean }
): Promise<ActiveCatalogPayload | null> {
  const base = getApiBase();
  if (!base) return null;
  try {
    const qs = new URLSearchParams();
    if (params?.stage) qs.set('stage', params.stage);
    if (params?.grade) qs.set('grade', params.grade);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`${base}/api/v1/catalog/active${suffix}`, {
      headers: { Accept: 'application/json' },
      ...(options?.fresh ? { cache: 'reload' as const } : {})
    });
    if (!res.ok) return null;
    return (await res.json()) as ActiveCatalogPayload;
  } catch {
    return null;
  }
}
