import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/benchmarks',
  timeout: 120_000,
})
