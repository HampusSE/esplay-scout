import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: process.env.SCOUT_E2E_URL || "http://127.0.0.1:8000" },
  workers: 1,
  webServer:
    process.env.CI && !process.env.SCOUT_E2E_EXTERNAL
      ? {
          command:
            "python -m uvicorn backend.main:app --host 127.0.0.1 --port " +
            (new URL(process.env.SCOUT_E2E_URL || "http://127.0.0.1:8000")
              .port || "8000"),
          url:
            (process.env.SCOUT_E2E_URL || "http://127.0.0.1:8000") +
            "/api/maps",
          reuseExistingServer: false,
        }
      : undefined,
});
