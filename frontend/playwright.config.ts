import { defineConfig } from "@playwright/test";

// Real-browser UI tests against the Vite dev server with a mocked API (see e2e/mock.ts).
// CI: `npx playwright install --with-deps chromium`. Elsewhere set PW_CHROMIUM_PATH to a Chromium executable.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5199",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] } : {},
  },
  webServer: { command: "npm run dev -- --port 5199 --host 127.0.0.1", url: "http://127.0.0.1:5199", reuseExistingServer: true, timeout: 60_000 },
});
