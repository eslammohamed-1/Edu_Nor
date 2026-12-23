import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/lib/audit', () => ({ audit: vi.fn() }));

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

vi.mock('@/services/adminSystemService', () => ({
  fetchAdminSnapshot: vi.fn(),
  saveAdminSnapshot: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { fetchAdminSnapshot, saveAdminSnapshot } from '@/services/adminSystemService';
import { useAdminSettingsStore } from '@/stores/admin/adminSettings';
import { onColor } from '@/lib/onColor';

const STORAGE_KEY = 'edunor.admin.settings';

describe('adminSettings store', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAdminSnapshot).mockReset();
    vi.mocked(saveAdminSnapshot).mockReset();
    setActivePinia(createPinia());
  });

  describe('API mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    });

    it('does not read from localStorage on init or fetch', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ general: { platformName: 'Stale Platform' } })
      );
      vi.mocked(fetchAdminSnapshot).mockResolvedValue({ general: { platformName: 'API Platform' } });

      const store = useAdminSettingsStore();
      expect(store.settings.general.platformName).toBe('إديو نور');
      await store.fetchSettings();

      expect(fetchAdminSnapshot).toHaveBeenCalledWith('settings');
      expect(store.settings.general.platformName).toBe('API Platform');
      expect(localStorage.getItem(STORAGE_KEY)).toContain('Stale');
    });

    it('does not write to localStorage on update', async () => {
      vi.mocked(fetchAdminSnapshot).mockResolvedValue({});
      vi.mocked(saveAdminSnapshot).mockResolvedValue(true);
      const store = useAdminSettingsStore();
      await store.fetchSettings();
      store.update('general', { platformName: 'Updated' });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(saveAdminSnapshot).toHaveBeenCalled();
    });

    it('exposes error when snapshot fetch/save fails', async () => {
      vi.mocked(fetchAdminSnapshot).mockResolvedValue(null);
      vi.mocked(saveAdminSnapshot).mockResolvedValue(false);
      const store = useAdminSettingsStore();
      await store.fetchSettings();
      expect(store.error).toBeTruthy();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      vi.mocked(getApiBase).mockReturnValue(null);
    });

    it('uses localStorage on fetch', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ general: { platformName: 'Demo Saved' } })
      );
      setActivePinia(createPinia());
      const store = useAdminSettingsStore();
      await store.fetchSettings();
      expect(fetchAdminSnapshot).not.toHaveBeenCalled();
      expect(store.settings.general.platformName).toBe('Demo Saved');
    });

    it('persists update to localStorage', async () => {
      const store = useAdminSettingsStore();
      store.update('general', { platformName: 'Demo Updated' });
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      expect(stored.general.platformName).toBe('Demo Updated');
    });
  });
});

describe('applyBranding', () => {
  const style = document.documentElement.style;
  const vars = ['--brand-primary', '--brand-on-primary', '--brand-highlight'];

  beforeEach(() => {
    localStorage.clear();
    vars.forEach((name) => style.removeProperty(name));
    vi.mocked(getApiBase).mockReturnValue(null);
    setActivePinia(createPinia());
  });

  const saveBranding = (branding: Record<string, string>) =>
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ branding }));

  it('upgrades old saved defaults to the new identity', () => {
    saveBranding({
      primaryColor: '#1e3a5f',
      goldColor: '#F4A825',
      navyColor: '#1E3A5F',
      navyDarkColor: '#152D4A'
    });
    const store = useAdminSettingsStore();
    expect(store.settings.branding.primaryColor).toBe('#2457C5');
    expect(store.settings.branding.goldColor).toBe('#F5AA00');
    expect(store.settings.branding).not.toHaveProperty('navyColor');
    expect(store.settings.branding).not.toHaveProperty('navyDarkColor');
  });

  it('keeps a custom colour and writes it inline', () => {
    saveBranding({ primaryColor: '#7A1FA2', goldColor: '#FF7700' });
    const store = useAdminSettingsStore();
    store.applyBranding();
    expect(store.settings.branding.primaryColor).toBe('#7A1FA2');
    expect(style.getPropertyValue('--brand-primary')).toBe('#7A1FA2');
    expect(style.getPropertyValue('--brand-on-primary')).toBe('#FFFFFF');
    expect(style.getPropertyValue('--brand-highlight')).toBe('#FF7700');
  });

  it('writes no inline variable for the defaults', () => {
    const store = useAdminSettingsStore();
    store.update('branding', { primaryColor: '#FFEE88', goldColor: '#FF7700' });
    store.update('branding', { primaryColor: '#2457c5', goldColor: '#F5AA00' });
    vars.forEach((name) => expect(style.getPropertyValue(name)).toBe(''));
  });

  it('uses dark text on a light primary colour', () => {
    const store = useAdminSettingsStore();
    store.update('branding', { primaryColor: '#FFEE88' });
    expect(style.getPropertyValue('--brand-on-primary')).toBe('#0D2459');
    expect(onColor('#2457C5')).toBe('#FFFFFF');
    expect(onColor('#fff')).toBe('#0D2459');
  });
});
