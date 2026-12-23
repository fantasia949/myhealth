import { test, expect } from '@playwright/test'

test('Correlation Matrix Heatmap and Chord Diagram render with interactive controls', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 })

  // Select a category filter so Correlation Matrix is enabled
  await page.getByRole('button', { name: 'RBC', exact: true }).first().click()

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Correlation Matrix/i }).click()

  await expect(page.getByText('Correlation Significance Matrix')).toBeVisible({ timeout: 15000 })
  const heatmapRegion = page.getByRole('region', {
    name: /Biomarker correlation significance heatmap matrix/i,
  })
  await expect(heatmapRegion).toBeVisible()
  const heatmapCanvas = heatmapRegion.locator('canvas').first()
  await expect(heatmapCanvas).toBeVisible({ timeout: 15000 })
  const hBox = await heatmapCanvas.boundingBox()
  expect(hBox?.width ?? 0).toBeGreaterThan(100)
  expect(hBox?.height ?? 0).toBeGreaterThan(100)

  // Toggle Strength vs Significance mode
  await page.getByRole('button', { name: /Significance \(P-Value\)/i }).click()
  await page.getByRole('button', { name: /Strength \(/i }).click()

  // Switch to Chord Diagram
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Chord Diagram/i }).click()
  const chordRegion = page.getByRole('region', {
    name: /Biomarker correlation network chord diagram/i,
  })
  const emptyChord = page.getByText(/No significant correlations found/i)
  await expect(chordRegion.or(emptyChord)).toBeVisible({ timeout: 15000 })

  expect(errors).toEqual([])
})

test('Expanded row renders LineChart, BoxplotChart, and HistogramChart canvases safely', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  const expandBtn = page.locator('button[title^="Expand chart for"]').first()
  await expect(expandBtn).toBeVisible({ timeout: 15000 })
  await expandBtn.click()

  // LineChart, BoxplotChart, and HistogramChart should render 3 canvases in the expanded row
  const canvases = page.locator('tbody tr canvas')
  await expect(canvases.first()).toBeVisible({ timeout: 15000 })
  const count = await canvases.count()
  expect(count).toBeGreaterThanOrEqual(3)

  // Toggle supplement markers on LineChart
  const suppToggle = page.locator('tbody tr').getByLabel('Supplement changes')
  await expect(suppToggle).toBeVisible()
  await suppToggle.check()
  await expect(suppToggle).toBeChecked()
  await suppToggle.uncheck()
  await expect(suppToggle).not.toBeChecked()

  expect(errors).toEqual([])
})

test('SupplementCorrelation drawer opens with sticky table header or empty state', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 })

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Correlate supplement/i }).click()
  const firstSupp = page
    .locator('button')
    .filter({ hasText: /Creatine|Magnesium|Vitamin/i })
    .first()
  await expect(firstSupp).toBeVisible({ timeout: 10000 })
  await firstSupp.click()

  const dialog = page.getByRole('dialog').first()
  const methodSelect = dialog.getByLabel('Method', { exact: true })
  await expect(methodSelect).toBeVisible({ timeout: 15000 })
  await methodSelect.selectOption('pearson')
  await expect(methodSelect).toHaveValue('pearson')

  // Verify sticky thead when table renders, or empty status
  const thead = dialog.locator('table thead')
  const emptyState = dialog.getByText(/No significant correlations found/i)
  await expect(thead.or(emptyState)).toBeVisible({ timeout: 15000 })
  if (await thead.isVisible()) {
    await expect(thead).toHaveClass(/sticky/)
  }

  expect(errors).toEqual([])
})
