import { defineConfig } from '@playwright/test'

export default defineConfig({
  timeout: 60_000,
  projects: [
    {
      name: 'e2e',
      testDir: './tests/e2e',
      use: {
        baseURL: 'http://localhost:5173',
      },
    },
    {
      name: 'unit',
      testDir: './tests/unit',
    },
  ],
  webServer: {
    command: 'pnpm dev --port 5173',
    url: 'http://localhost:5173',
    reuseExistingServer: !(globalThis as { process?: { env?: { CI?: string } } }).process?.env?.CI,
    timeout: 30_000,
  },
})
