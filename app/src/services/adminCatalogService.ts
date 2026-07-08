import { apiFetch, getApiBase } from '@/services/http/client';
import type { AdminCatalogModel } from '@/types/adminCatalog';

/** Full relational catalog tree for super-admin reads. */
export async function fetchAdminCatalogModel(): Promise<AdminCatalogModel | null> {
  if (!getApiBase()) return null;
  const res = await apiFetch('/api/v1/admin/catalog/catalog-model');
  if (!res.ok) return null;
  return (await res.json()) as AdminCatalogModel;
}
