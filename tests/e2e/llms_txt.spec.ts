import { test, expect } from '@playwright/test'

test.describe('llms.txt endpoints', () => {
  test('serves /llms.txt with latest/previous columns, correlations, and requested exclusions', async ({
    request,
  }) => {
    const res = await request.get('/llms.txt')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('text/plain')

    const text = await res.text()
    expect(text).toContain('# MyHealth')
    expect(text).toContain('## Overview')
    expect(text).toContain('## Biomarkers by Category')
    expect(text).toContain('## Significant Biomarker Correlations')
    expect(text).toContain('| Biomarker A | Biomarker B | Spearman r | p-value | n |')
    expect(text).toContain('/llms-full.txt')
    expect(text).toMatch(
      /\| Biomarker \| Latest \(\d{4}-\d{2}-\d{2}\) \| Previous \(\d{4}-\d{2}-\d{2}\) \| Unit \|/,
    )

    // Latest draw non-inferred biomarkers are present
    expect(text).toContain('| Glucose |')
    expect(text).toContain('| RBC |')
    expect(text).toContain('| Testosterone |')
    expect(text).toContain('| PLT |')

    // Strong known correlation pair appears with Spearman r and p-value
    expect(text).toMatch(/\| Cholesterol \| LDL \| \+0\.9\d\d \|/)

    // Trivial percentage-vs-absolute pairs of the same biomarker must be filtered out
    expect(text).not.toContain('| % Eosinophil | SL Eosinophil |')
    expect(text).not.toContain('| % Basophil | SL Basophil |')
    expect(text).not.toContain('| % Monocyte | SL Monocyte |')
    expect(text).not.toContain('| RDW-CV | RDW-SD |')

    // Excluded sections, overview items, and columns must not appear
    expect(text).not.toContain('Tracking range')
    expect(text).not.toContain('Measured biomarkers')
    expect(text).not.toContain('Excluded inferred biomarkers')
    expect(text).not.toContain('Latest Out-of-Range Highlights')
    expect(text).not.toContain('Blood Draw Dates')
    expect(text).not.toContain('### PhenoAge')
    expect(text).not.toContain('Reference Range')
    expect(text).not.toContain('| Status |')
    expect(text).not.toContain('Change vs Prev')
    expect(text).not.toContain('Previous Values (newest first)')

    // Biomarkers not measured on the latest draw must not appear
    expect(text).not.toContain('| Cortisol |')
    expect(text).not.toContain('| Creatinin |')
    expect(text).not.toContain('| Vitamin D Total |')

    // PhenoAge and inferred biomarkers must not appear
    const excludedNames = [
      'Pheno age',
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
    for (const name of excludedNames) {
      expect(text).not.toContain(`| ${name} |`)
    }
  })

  test('serves /llms-full.txt with earlier historical values and extended correlations', async ({
    request,
  }) => {
    const [conciseRes, fullRes] = await Promise.all([
      request.get('/llms.txt'),
      request.get('/llms-full.txt'),
    ])
    expect(fullRes.status()).toBe(200)
    expect(fullRes.headers()['content-type']).toContain('text/plain')

    const conciseText = await conciseRes.text()
    const fullText = await fullRes.text()

    expect(fullText).toContain('# MyHealth')
    expect(fullText).toContain('Earlier Values (newest first)')
    expect(fullText).toContain('## Significant Biomarker Correlations')
    expect(fullText).toContain('p <= 0.05')
    expect(fullText.length).toBeGreaterThan(conciseText.length)
  })

  test('exposes alternate link to /llms.txt in index.html', async ({ page }) => {
    await page.goto('/')
    const link = page.locator('head link[rel="alternate"][href="/llms.txt"]')
    await expect(link).toHaveCount(1)
  })
})
