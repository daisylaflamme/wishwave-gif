import { defineConfig, devices } from "@playwright/test";

// Local e2e config (the default playwright.config.ts depends on Lovable's
// hosted package, which isn't installed locally). Uses installed Google Chrome
// because Playwright's bundled Chromium can't play H.264/AAC MP4.
// Run: npm run test:e2e (also runs in .github/workflows/ci.yml)
const PORT = 8090;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  // On CI: one retry (reported as "flaky"), plus an HTML report uploaded when a run fails.
  retries: CI ? 1 : 0,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    acceptDownloads: true,
    trace: "retain-on-failure",
  },
  projects: [
    // Every test at desktop width.
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    // The full create flow again at a 390 px phone width with touch.
    {
      name: "mobile-390",
      testMatch: /generate-flow\.spec\.ts$/,
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, channel: "chrome" },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
