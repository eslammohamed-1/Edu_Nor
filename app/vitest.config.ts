import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

const appDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(appDir, '..');

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    globals: true,
    // بدون هذا تقرأ الاختبارات app/.env وتكلّم الخادم المحلي الحقيقي إن كان يعمل
    env: { VITE_API_BASE_URL: '' },
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      exclude: ['dist/**', 'src/fixtures/**', 'src/types/**']
    }
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@questionBank': join(repoRoot, 'data/question-bank')
    }
  }
});
