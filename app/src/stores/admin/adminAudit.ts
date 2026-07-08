import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { UserRole } from '@/types/auth';
import { isApiMode } from '@/lib/dataMode';
import { clearRemoteAuditLogs, fetchAuditLogs } from '@/services/adminSystemService';

export interface AuditEntry {
  id: string;
  actor: { id: string; name: string; role: UserRole | 'guest' | 'system' };
  action: string;
  target?: { type: string; id?: string; label?: string; path?: string; method?: string };
  meta?: Record<string, unknown>;
  severity?: string;
  category?: string;
  ip?: string;
  userAgent?: string;
  createdAt: string;
}

const STORAGE_KEY = 'edunor.admin.audit';
const MAX_ENTRIES = 1000;

function readStorage(): AuditEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuditEntry[]) : [];
  } catch {
    return [];
  }
}

function writeStorage(entries: AuditEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {}
}

export const useAdminAuditStore = defineStore('adminAudit', () => {
  const logs = ref<AuditEntry[]>(isApiMode() ? [] : readStorage());
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function fetchLogs() {
    if (!isApiMode()) {
      logs.value = readStorage();
      error.value = null;
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      const remote = await fetchAuditLogs();
      if (remote === null) {
        error.value = 'تعذّر تحميل سجل التدقيق من الخادم';
        return;
      }
      logs.value = remote;
    } catch {
      error.value = 'تعذّر تحميل سجل التدقيق من الخادم';
    } finally {
      loading.value = false;
    }
  }

  /** في وضع API: لا تُخزَّن سجلات محلية — الخادم يسجّل طلبات HTTP تلقائياً. */
  function log(_entry: Omit<AuditEntry, 'id' | 'createdAt'>) {
    if (isApiMode()) return;

    const newEntry: AuditEntry = {
      ..._entry,
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString()
    };
    logs.value.unshift(newEntry);
    if (logs.value.length > MAX_ENTRIES) {
      logs.value = logs.value.slice(0, MAX_ENTRIES);
    }
    writeStorage(logs.value);
  }

  function clear() {
    logs.value = [];
    if (!isApiMode()) {
      writeStorage([]);
      return;
    }
    error.value = null;
    void clearRemoteAuditLogs().then((ok) => {
      if (!ok) error.value = 'تعذّر مسح سجل التدقيق على الخادم';
      else void fetchLogs();
    });
  }

  function exportLogs(): AuditEntry[] {
    return [...logs.value];
  }

  function clearError() {
    error.value = null;
  }

  return { logs, loading, error, fetchLogs, log, clear, exportLogs, clearError };
});
