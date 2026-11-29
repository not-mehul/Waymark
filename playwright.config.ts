import { defineConfig, devices } from '@playwright/test';

// End-to-end checks run the production web build in Chromium at phone size.
//
// e2e:    the flows, accessibility (axe), contrast as rendered, and the
//         layout at 200% text.
// visual: screenshots of the main screens compared against reference
//         images in e2e/__screenshots__. Those are drawn by CI, in the
//         Playwright container, so fonts and rendering are the same on
//         every run; see docs/DEVELOPMENT.md, "Screenshot tests".
//         WAYMARK_SCREENSHOTS points them at another folder instead, to
//         compare a change against a private set drawn on this machine.
const references = process.env.WAYMARK_SCREENSHOTS ?? '{testDir}/__screenshots__';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  snapshotPathTemplate: `${references}/{arg}{ext}`,
  expect: {
    toHaveScreenshot: {
      // Anti-aliasing at the edge of a glyph or a curve, and no more.
      maxDiffPixelRatio: 0.002,
      stylePath: 'e2e/visual.css'
    }
  },
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {}
  },
  projects: [
    { name: 'e2e', testIgnore: /visual\.spec\.ts/ },
    {
      name: 'visual',
      testMatch: /visual\.spec\.ts/,
      // Still frames: no view transitions, no settling, no morphing loader.
      use: { reducedMotion: 'reduce' }
    }
  ],
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: !process.env.CI
  }
});
