import { onColor } from '@/lib/onColor';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { audit } from '@/lib/audit';
import type { PasswordPolicy } from '@/lib/passwordPolicy';
import { isApiMode } from '@/lib/dataMode';
import { fetchAdminSnapshot, saveAdminSnapshot } from '@/services/adminSystemService';

const STORAGE_KEY = 'edunor.admin.settings';

export interface PlatformSettings {
  general: {
    platformName: string;
    contactEmail: string;
    phone: string;
    address: string;
    timezone: string;
    defaultLocale: 'ar' | 'en';
  };
  branding: {
    logoUrl: string;
    faviconUrl: string;
    primaryColor: string;
    goldColor: string;
  };
  seo: {
    defaultTitle: string;
    defaultDescription: string;
    ogImageUrl: string;
    robots: string;
  };
  integrations: {
    gaId: string;
    metaPixelId: string;
    smtpHost: string;
    smtpUser: string;
  };
  features: {
    maintenanceMode: boolean;
    registrationOpen: boolean;
    publicCatalog: boolean;
    darkModeDefault: boolean;
  };
  security: {
    passwordPolicy: PasswordPolicy;
    twoFactorEnabled: boolean;
  };
}

const defaults: PlatformSettings = {
  general: {
    platformName: 'إديو نور',
    contactEmail: 'hello@edunor.com',
    phone: '+20 100 000 0000',
    address: 'القاهرة، مصر',
    timezone: 'Africa/Cairo',
    defaultLocale: 'ar'
  },
  branding: {
    logoUrl: '',
    faviconUrl: '',
    primaryColor: '#2457C5',
    goldColor: '#F5AA00'
  },
  seo: {
    defaultTitle: 'إديو نور — منصتك التعليمية',
    defaultDescription: 'منصة تعليمية رائدة في المنطقة العربية',
    ogImageUrl: '',
    robots: 'index, follow'
  },
  integrations: {
    gaId: '',
    metaPixelId: '',
    smtpHost: '',
    smtpUser: ''
  },
  features: {
    maintenanceMode: false,
    registrationOpen: true,
    publicCatalog: true,
    darkModeDefault: false
  },
  security: {
    passwordPolicy: {
      minLength: 8,
      requireUppercase: false,
      requireNumber: true,
      requireSymbol: false,
      maxAgeDays: 0
    },
    twoFactorEnabled: false
  }
};

/** ألوان الهوية القديمة المحفوظة تعني أن المستخدم لم يغيّرها */
const LEGACY_PRIMARY = '#1e3a5f';
const LEGACY_HIGHLIGHT = '#f4a825';

function mergeBranding(saved?: Partial<PlatformSettings['branding']>): PlatformSettings['branding'] {
  const branding = { ...defaults.branding, ...saved } as PlatformSettings['branding'] &
    Record<string, unknown>;
  delete branding.navyColor;
  delete branding.navyDarkColor;
  if (branding.primaryColor?.toLowerCase() === LEGACY_PRIMARY) {
    branding.primaryColor = defaults.branding.primaryColor;
  }
  if (branding.goldColor?.toLowerCase() === LEGACY_HIGHLIGHT) {
    branding.goldColor = defaults.branding.goldColor;
  }
  return branding;
}

function mergeSettings(saved: Partial<PlatformSettings>): PlatformSettings {
  return {
    ...defaults,
    ...saved,
    general: { ...defaults.general, ...saved.general },
    branding: mergeBranding(saved.branding),
    seo: { ...defaults.seo, ...saved.seo },
    integrations: { ...defaults.integrations, ...saved.integrations },
    features: { ...defaults.features, ...saved.features },
    security: {
      ...defaults.security,
      ...saved.security,
      passwordPolicy: {
        ...defaults.security.passwordPolicy,
        ...saved.security?.passwordPolicy
      }
    }
  };
}

function readStorage(): PlatformSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<PlatformSettings>;
      return mergeSettings(saved);
    }
  } catch {}
  return { ...defaults };
}

export const useAdminSettingsStore = defineStore('adminSettings', () => {
  const settings = ref<PlatformSettings>(isApiMode() ? { ...defaults } : readStorage());
  const loading = ref(false);
  const error = ref<string | null>(null);

  function save() {
    if (isApiMode()) {
      void saveAdminSnapshot('settings', settings.value).then((ok) => {
        if (!ok) error.value = 'تعذّر حفظ الإعدادات على الخادم';
      });
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings.value));
  }

  async function fetchSettings() {
    if (!isApiMode()) {
      settings.value = readStorage();
      error.value = null;
      applyBranding();
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      const remote = await fetchAdminSnapshot<Partial<PlatformSettings>>('settings');
      if (remote !== null) {
        settings.value = mergeSettings(remote);
        applyBranding();
        return;
      }
      const saved = await saveAdminSnapshot('settings', settings.value);
      if (!saved) {
        error.value = 'تعذّر تحميل الإعدادات من الخادم';
      }
      applyBranding();
    } catch {
      error.value = 'تعذّر تحميل الإعدادات من الخادم';
    } finally {
      loading.value = false;
    }
  }

  function update<K extends keyof PlatformSettings>(
    section: K,
    payload: Partial<PlatformSettings[K]>
  ) {
    if (section === 'security') {
      const p = payload as Partial<PlatformSettings['security']>;
      settings.value.security = {
        ...settings.value.security,
        ...p,
        passwordPolicy: {
          ...settings.value.security.passwordPolicy,
          ...(p.passwordPolicy || {})
        }
      };
    } else {
      settings.value[section] = { ...settings.value[section], ...payload } as PlatformSettings[K];
    }
    save();
    audit('settings.update', { type: 'settings', id: section }, { section });
    applyBranding();
  }

  function reset<K extends keyof PlatformSettings>(section: K) {
    settings.value[section] = structuredClone(defaults[section]) as PlatformSettings[K];
    save();
    audit('settings.reset', { type: 'settings', id: String(section) });
    applyBranding();
  }

  function applyBranding() {
    const { primaryColor, goldColor } = settings.value.branding;
    const style = document.documentElement.style;
    // القيمة الافتراضية لا تُكتب inline حتى يحتفظ الوضع الداكن بدرجته
    const custom = (value: string, fallback: string) =>
      !!value && value.toLowerCase() !== fallback.toLowerCase();
    const set = (name: string, value: string | null) => {
      if (value) style.setProperty(name, value);
      else style.removeProperty(name);
    };
    const primary = custom(primaryColor, defaults.branding.primaryColor) ? primaryColor : null;
    set('--brand-primary', primary);
    set('--brand-on-primary', primary && onColor(primary));
    set('--brand-highlight', custom(goldColor, defaults.branding.goldColor) ? goldColor : null);
  }

  function init() {
    applyBranding();
    void fetchSettings();
  }

  function clearError() {
    error.value = null;
  }

  return { settings, loading, error, update, reset, init, fetchSettings, applyBranding, clearError };
});
