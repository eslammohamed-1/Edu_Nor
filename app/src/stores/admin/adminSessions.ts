import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { AdminSessionRow } from '@/types/adminSession';
import { seedDemoAdminSessions } from '@/fixtures/demo/adminSessions.seed';
import { isApiMode } from '@/lib/dataMode';
import { fetchAdminSessions, revokeAdminSession } from '@/services/adminSystemService';

const STORAGE_KEY = 'edunor.admin.sessions';

function readStorage(): AdminSessionRow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AdminSessionRow[];
  } catch {}
  return seedDemoAdminSessions();
}

function writeStorage(rows: AdminSessionRow[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
}

export const useAdminSessionsStore = defineStore('adminSessions', () => {
  const sessions = ref<AdminSessionRow[]>(isApiMode() ? [] : readStorage());
  const loading = ref(false);
  const error = ref<string | null>(null);

  function persist() {
    if (isApiMode()) return;
    writeStorage(sessions.value);
  }

  const activeCount = computed(() => sessions.value.length);

  async function fetchSessions() {
    if (!isApiMode()) {
      sessions.value = readStorage();
      error.value = null;
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      const remote = await fetchAdminSessions();
      if (remote === null) {
        error.value = 'تعذّر تحميل الجلسات من الخادم';
        return;
      }
      sessions.value = remote;
    } catch {
      error.value = 'تعذّر تحميل الجلسات من الخادم';
    } finally {
      loading.value = false;
    }
  }

  async function revoke(id: string) {
    const row = sessions.value.find(s => s.id === id);
    if (row?.current) return false;
    if (isApiMode()) {
      const ok = await revokeAdminSession(id);
      if (!ok) {
        error.value = 'تعذّر إنهاء الجلسة';
        return false;
      }
      await fetchSessions();
      return true;
    }
    sessions.value = sessions.value.filter(s => s.id !== id);
    persist();
    return true;
  }

  function refreshMockDevices() {
    if (isApiMode()) {
      void fetchSessions();
      return;
    }
    sessions.value = seedDemoAdminSessions();
    persist();
  }

  function clearError() {
    error.value = null;
  }

  return { sessions, loading, error, activeCount, fetchSessions, revoke, refreshMockDevices, clearError };
});
