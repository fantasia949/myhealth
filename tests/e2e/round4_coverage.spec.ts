import { test, expect } from '@playwright/test'

test('Visualize selection renders ScatterChart and RankScatterMatrix canvases', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  const checkboxes = page.locator('tbody tr input[type="checkbox"]')
  await expect(checkboxes.first()).toBeVisible({ timeout: 15000 })
  await checkboxes.nth(0).check()
  await checkboxes.nth(1).check()

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Visualize Selection/i }).click()

  const canvases = page.locator('main canvas')
  await expect(canvases.first()).toBeVisible({ timeout: 15000 })
  const count = await canvases.count()
  expect(count).toBeGreaterThanOrEqual(2)
  const box = await canvases.first().boundingBox()
  expect(box?.width ?? 0).toBeGreaterThan(100)
  expect(box?.height ?? 0).toBeGreaterThan(100)
  expect(errors).toEqual([])
})

test('Evolution view renders LongitudinalRankParallel canvas', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 })

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Evolution/i }).click()

  const canvas = page.locator('main canvas').first()
  await expect(canvas).toBeVisible({ timeout: 15000 })
  const box = await canvas.boundingBox()
  expect(box?.width ?? 0).toBeGreaterThan(100)
  expect(box?.height ?? 0).toBeGreaterThan(100)
  expect(errors).toEqual([])
})

test('CorrelationHeatmap and CorrelationChordDiagram expose CorrelationSettings controls', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'RBC', exact: true }).first().click()

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Correlation Matrix/i }).click()

  await expect(page.locator('#matrix-corr-method')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#matrix-corr-alpha')).toBeVisible()
  await expect(page.locator('#matrix-corr-alt')).toBeVisible()

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Chord Diagram/i }).click()

  await expect(page.locator('#chord-corr-method')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#chord-corr-alpha')).toBeVisible()
  await expect(page.locator('#chord-corr-alt')).toBeVisible()

  expect(errors).toEqual([])
})

test('SystemClustering disables matching X and Y axis group options', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 })

  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Detect Phases/i }).click()

  const xSelect = page.locator('#x-axis-group')
  const ySelect = page.locator('#y-axis-group')
  await expect(xSelect).toBeVisible({ timeout: 15000 })
  const yVal = await ySelect.inputValue()
  const matchingXOption = xSelect.locator(`option[value="${yVal}"]`)
  await expect(matchingXOption).toBeDisabled()
})
