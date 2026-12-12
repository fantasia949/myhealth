import { test, expect } from '@playwright/test'

test.describe('llms.txt endpoints', () => {
  test('serves /llms.txt with non-inferred latest and previous biomarker values', async ({
    request,
  }) => {
    const res = await request.get('/llms.txt')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('text/plain')

    const text = await res.text()
    expect(text).toContain('# MyHealth')
    expect(text).toContain('## Overview')
    expect(text).toContain('## Biomarkers by Category')
    expect(text).toContain('/llms-full.txt')

    // Non-inferred biomarkers with latest and previous values
    expect(text).toContain('| Glucose |')
    expect(text).toContain('| RBC |')
    expect(text).toContain('| Testosterone |')
    expect(text).toContain('| PLT |')

    // Duplicate Cortisol entries should be merged into a single row
    const cortisolRows = text.split('\n').filter((line) => line.startsWith('| Cortisol |'))
    expect(cortisolRows).toHaveLength(1)

    // Inferred biomarkers must not appear as rows in biomarker tables
    const inferredNames = [
      'PhenoAge1',
      'PhenoAge2',
      'Age',
      'HOMA-IR',
      'TG / HDL',
      'Total Choles / HDL',
      'LDL / HDL',
      'VLDL',
      'Neutro / Lympho',
      'NLR',
    ]
    for (const name of inferredNames) {
      expect(text).not.toContain(`| ${name} |`)
    }
  })

  test('serves /llms-full.txt with complete historical values', async ({ request }) => {
    const [conciseRes, fullRes] = await Promise.all([
      request.get('/llms.txt'),
      request.get('/llms-full.txt'),
    ])
    expect(fullRes.status()).toBe(200)
    expect(fullRes.headers()['content-type']).toContain('text/plain')

    const conciseText = await conciseRes.text()
    const fullText = await fullRes.text()

    expect(fullText).toContain('# MyHealth')
    expect(fullText).toContain('Complete history across all')
    expect(fullText).not.toContain('older)')
    expect(fullText.length).toBeGreaterThan(conciseText.length)
  })

  test('exposes alternate link to /llms.txt in index.html', async ({ page }) => {
    await page.goto('/')
    const link = page.locator('head link[rel="alternate"][href="/llms.txt"]')
    await expect(link).toHaveCount(1)
  })
})
