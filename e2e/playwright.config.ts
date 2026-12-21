import { defineConfig } from "@playwright/test";
import path from "node:path";

const CHROME_EXECUTABLE =
  process.env.CHROME_EXECUTABLE ||
  "/home/elvin/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";
const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://elvin@localhost/resplayer_test?host=/var/run/postgresql&schema=public";
const REPO_ROOT = path.resolve(__dirname, "..");

export default defineConfig({
  testDir: __dirname,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    viewport: { width: 1280, height: 800 },
    headless: true,
    launchOptions: {
      executablePath: CHROME_EXECUTABLE,
    },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `node ${path.join(REPO_ROOT, "e2e/static-server.mjs")}`,
      url: "http://localhost:3000/",
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `node ${path.join(REPO_ROOT, "apps/api/node_modules/next/dist/bin/next")} start ${path.join(REPO_ROOT, "apps/api")} -p 4000`,
      url: "http://localhost:4000/api/v1/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_URL: TEST_DB_URL,
      },
    },
  ],
});
