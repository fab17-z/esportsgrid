import { defineConfig } from "vitest/config";

export const TEST_DB_URL = "postgresql://esports:esports@localhost:5432/esportsgrid_test";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? TEST_DB_URL,
      JWT_SECRET: "test-secret-test-secret-test-secret-123456",
      RATE_LIMIT_MAX: "100000",
      RATE_LIMIT_AUTH_MAX: "100000",
    },
  },
});
