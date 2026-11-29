import { defineConfig, devices } from '@playwright/test'

const serveStaticOutput = process.env.PLAYWRIGHT_STATIC === '1'

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4175',
    launchOptions: {
      args: ['--no-sandbox'],
    },
  },
  webServer: {
    command: serveStaticOutput
      ? 'python3 -m http.server 4175 --bind 127.0.0.1 --directory .output/public'
      : 'npm run build && npm run preview -- --host 127.0.0.1 --port 4175',
    url: 'http://127.0.0.1:4175',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})