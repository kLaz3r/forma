import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Environment variables are provided by CI.
  }
}

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const webCommand = process.env.E2E_WEB_COMMAND ?? "pnpm dev";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: "pnpm --filter @forma/collaboration-server start",
          cwd: "../..",
          url: "http://127.0.0.1:1234",
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
        },
        {
          command: webCommand,
          url: `${baseURL}/sign-in`,
          reuseExistingServer: !process.env.CI,
          timeout: 240_000,
        },
      ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
