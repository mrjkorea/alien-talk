import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 2_400_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  // One retry on CI only: swiftshader frame pacing on shared runners occasionally lands a sample mid-push.
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: {
    command: "npm run preview",
    url: "http://127.0.0.1:4173/alien-talk/",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
