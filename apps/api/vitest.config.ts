import path from "node:path";
import { defineConfig } from "vitest/config";

const existingDbUrl = process.env.DATABASE_URL ?? "";
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ||
  (existingDbUrl.includes("resplayer_test")
    ? existingDbUrl
    : "postgresql://elvin@localhost/resplayer_test?host=/var/run/postgresql&schema=public");

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 15000,
    hookTimeout: 15000,
    fileParallelism: false,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      JWT_ACCESS_SECRET:
        process.env.JWT_ACCESS_SECRET ||
        "test-access-secret-0123456789abcdef0123456789abcdef",
      JWT_REFRESH_SECRET:
        process.env.JWT_REFRESH_SECRET ||
        "test-refresh-secret-0123456789abcdef0123456789abcdef",
      GITHUB_PAGES_ORIGIN:
        process.env.GITHUB_PAGES_ORIGIN || "https://example.github.io",
      CUSTOM_STUDIO_ORIGIN:
        process.env.CUSTOM_STUDIO_ORIGIN || "https://studio.resplayer.app",
      CHROME_EXTENSION_ID:
        process.env.CHROME_EXTENSION_ID || "abcdefghijklmnopabcdefghijklmnop",
      ALLOWED_DEV_ORIGINS:
        process.env.ALLOWED_DEV_ORIGINS ||
        "http://localhost:3000,http://127.0.0.1:3000",
    },
  },
});
