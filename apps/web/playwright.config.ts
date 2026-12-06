import { defineConfig, devices } from "@playwright/test";
import { apiUrl, WEB_PORT as PORT } from "./e2e/helpers";

/**
 * Phone-sized end-to-end tests against the real API and a migrated database.
 * Start the API first (`pnpm --filter @dionysos/api dev`). `e2e/global-setup.ts` stops early,
 * with a clear message, when it is not ready. Every API call, including the seeding, goes through
 * the web server on port 3001, so an already running dev server is reused together with the API
 * it was started with (`API_URL` only applies when Playwright starts the server itself).
 */
export default defineConfig({
  testDir: "./e2e",
  // The tests share one database, so they run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "phone",
      // Chromium with a 390×844 phone viewport and touch, as the roadmap asks.
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    // The dev script builds @dionysos/shared first and listens on PORT.
    command: "pnpm dev",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { API_URL: apiUrl },
    timeout: 120_000,
  },
});
