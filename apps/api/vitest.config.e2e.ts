import { defineConfig } from 'vitest/config';

// e2e tests always use the separate test database (created by docker/postgres/init.sql), never dev data.
// CI sets DATABASE_URL to its own service container.
process.env.DATABASE_URL ??=
  'postgres://easyhisaab:easyhisaab@localhost:5433/easyhisaab_test';
// Redis database 1, so the jobs of `pnpm dev` in database 0 are left alone.
process.env.REDIS_URL ??= 'redis://localhost:6379/1';
process.env.JWT_SECRET ??= 'e2e-tests-only-secret-0123456789abcdef';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    env: { LOG_LEVEL: 'silent' },
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Files share one database and each empties it first, so they must not overlap.
    fileParallelism: false,
  },
});
