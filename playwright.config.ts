import { defineConfig, devices } from '@playwright/test'

// End-to-end tests drive a real browser at iPhone size against a production
// build of the app (the same files GitHub Pages serves), so offline mode and
// Home Screen install can be tested for real. Chromium is used with an
// iPhone-sized, touch-enabled viewport so the tests run anywhere Chromium
// can be installed.
const phone = {
  ...devices['iPhone 14'],
  browserName: 'chromium' as const,
  // Normally unset: Playwright uses the browser it downloaded. Set it to
  // point at an already-installed Chromium instead.
  launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH },
}

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  projects: [
    {
      // The app as it actually ships: STEAM Buddies, and so selling, switched off.
      name: 'iphone',
      use: { ...phone, baseURL: 'http://localhost:4173' },
      testIgnore: ['plan.spec.ts', 'buddy.spec.ts'],
    },
    {
      // STEAM Buddies switched on, with made-up people and pretend payments.
      name: 'iphone-buddy',
      use: { ...phone, baseURL: 'http://localhost:4175' },
      testMatch: ['buddy.spec.ts', 'plan.spec.ts'],
    },
  ],
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
      // Tests never call the real AI, whatever .env.local holds.
      env: { FORCE_MOCK_AI: '1' },
    },
    {
      command: 'npx vite build --outDir dist-buddy && npx vite preview --outDir dist-buddy --port 4175 --strictPort',
      url: 'http://localhost:4175',
      reuseExistingServer: false,
      env: {
        FORCE_MOCK_AI: '1',
        BUDDY_PILOT_ENABLED: '1',
        BUDDY_ADMIN_EMAILS: 'admin@example.com',
      },
    },
  ],
})
