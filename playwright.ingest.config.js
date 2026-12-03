import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";

dotenv.config();

// Isolated browser checks: every API request is mocked. Build first with
// npm run build, then run playwright test -c playwright.ingest.config.js.
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "run-ingest-recovery.spec.js",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "line",
  use: {
    baseURL: "http://localhost:3100",
    ...devices["Desktop Chrome"],
    screenshot: "only-on-failure",
    serviceWorkers: "block",
  },
  webServer: {
    command: "npm run start",
    env: { PORT: "3100", HOST: "localhost" },
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 60000,
  },
});
