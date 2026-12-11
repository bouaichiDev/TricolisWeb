import { defineConfig, devices } from '@playwright/test'

/**
 * Parcours navigateur du simulateur 3D.
 *
 * Aucun backend n'est démarré : le simulateur est autonome. Chromium tourne
 * avec un rendu WebGL logiciel (SwiftShader) pour fonctionner sans GPU.
 */
const PORT = 5191

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'fr-FR',
    viewport: { width: 1600, height: 900 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [
    { name: 'desktop', testIgnore: /tablet\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } },
    { name: 'tablet', testMatch: /tablet\.spec\.ts/, use: { ...devices['Desktop Chrome'], hasTouch: true } },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
