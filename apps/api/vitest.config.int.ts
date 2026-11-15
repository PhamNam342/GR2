import { defineConfig } from 'vitest/config';

/**
 * Integration test: cần Redis thật (mặc định redis://localhost:6379/15).
 * Chạy tuần tự vì các test dùng chung một database Redis và FLUSHDB giữa các test.
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.int-spec.ts'],
    setupFiles: ['./test/helpers/setup-env.ts'],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
