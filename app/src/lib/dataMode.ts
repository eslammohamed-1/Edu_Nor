import { getApiBase } from '@/services/http/client';

/** وضع مصدر البيانات في الواجهة — لا يؤدي طلبات شبكة */
export type DataMode = 'api' | 'demo';

/** `api` عند ضبط `VITE_API_BASE_URL`؛ وإلا `demo` (fixtures/localStorage). */
export function getDataMode(): DataMode {
  return getApiBase() ? 'api' : 'demo';
}

export function isApiMode(): boolean {
  return getDataMode() === 'api';
}

export function isDemoMode(): boolean {
  return getDataMode() === 'demo';
}
