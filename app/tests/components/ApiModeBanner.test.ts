import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('@/lib/dataMode', () => ({
  isDemoMode: vi.fn()
}));

import { isDemoMode } from '@/lib/dataMode';
import ApiModeBanner from '@/components/common/ApiModeBanner.vue';

describe('ApiModeBanner', () => {
  it('renders banner text in demo mode', () => {
    vi.mocked(isDemoMode).mockReturnValue(true);
    const wrapper = mount(ApiModeBanner);
    expect(wrapper.find('.api-mode-banner').exists()).toBe(true);
    expect(wrapper.text()).toContain('وضع تجريبي');
    expect(wrapper.text()).toContain('VITE_API_BASE_URL');
  });

  it('does not render in API mode', () => {
    vi.mocked(isDemoMode).mockReturnValue(false);
    const wrapper = mount(ApiModeBanner);
    expect(wrapper.find('.api-mode-banner').exists()).toBe(false);
  });
});
