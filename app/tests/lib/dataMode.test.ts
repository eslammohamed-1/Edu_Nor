import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/http/client', () => ({
  getApiBase: vi.fn()
}));

import { getApiBase } from '@/services/http/client';
import { getDataMode, isApiMode, isDemoMode } from '@/lib/dataMode';

describe('dataMode', () => {
  beforeEach(() => {
    vi.mocked(getApiBase).mockReset();
  });

  it('returns api when VITE_API_BASE_URL is configured', () => {
    vi.mocked(getApiBase).mockReturnValue('http://localhost:3001');
    expect(getDataMode()).toBe('api');
    expect(isApiMode()).toBe(true);
    expect(isDemoMode()).toBe(false);
  });

  it('returns demo when API base URL is missing', () => {
    vi.mocked(getApiBase).mockReturnValue(null);
    expect(getDataMode()).toBe('demo');
    expect(isApiMode()).toBe(false);
    expect(isDemoMode()).toBe(true);
  });
});
