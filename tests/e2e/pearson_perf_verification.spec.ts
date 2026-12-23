import { test, expect } from '@playwright/test'

test('Verify Pearson correlation functionality and performance', async ({ page }) => {
  // Use raw p-values: this test needs populated rows, which FDR correction may remove.
  await page.addInitScript(() => {
    localStorage.setItem('correlationAdjustment', '"none"')
  })

  // 1. Go to the app
  await page.goto('/')

  // 2. Wait for table to load
  const rowLocator = page.locator('tbody tr:has(input[type="checkbox"])').first()
  await expect(rowLocator).toBeVisible({ timeout: 15000 })

  // 3. Click "Correlation Analysis" on the first row
  const correlationButton = rowLocator.locator(
    'button[title^="Correlate "][title$=" other biomarkers"]',
  )
  await expect(correlationButton).toBeVisible()
  await correlationButton.click()

  // 4. Wait for lazy dialog to open and locate the method select
  const methodSelect = page.locator('select#corr-method')
  await expect(methodSelect).toBeVisible({ timeout: 15000 })

  // 5. Select "Pearson" method
  await methodSelect.selectOption('pearson')

  // 5.5 Click "Table View" tab
  const tableViewButton = page.locator('button', { hasText: 'Table View' })
  await expect(tableViewButton).toBeVisible()
  await tableViewButton.click()

  // 6. Verify table structure in dialog
  const dialogTable = page.locator('[role="dialog"] table')
  await expect(dialogTable).toBeVisible()

  const tbody = dialogTable.locator('tbody')
  await expect(tbody).toBeVisible()

  // 7. Require populated Pearson correlation rows (do not silently pass empty state)
  const rows = tbody.locator('tr')
  await expect(rows.first()).toBeVisible({ timeout: 5000 })

  const rowCount = await rows.count()
  console.log(`Found ${rowCount} rows in Pearson correlation table.`)
  expect(rowCount).toBeGreaterThan(0)

  const firstRowText = await rows.first().textContent()
  expect(firstRowText).not.toContain('No significant correlations')

  const pValueCell = rows.first().locator('td').nth(1)
  const coeffCell = rows.first().locator('td').nth(2)

  await expect(pValueCell).toBeVisible()
  await expect(coeffCell).toBeVisible()

  const pValue = await pValueCell.textContent()
  const coeff = await coeffCell.textContent()

  console.log(`First Pearson result: P=${pValue}, Coeff=${coeff}`)

  const pTrimmed = (pValue ?? '').trim()
  const pNum = pTrimmed.startsWith('<')
    ? parseFloat(pTrimmed.slice(1).trim())
    : parseFloat(pTrimmed)
  const rNum = parseFloat(coeff!)
  expect(Number.isFinite(pNum)).toBe(true)
  expect(pNum).toBeGreaterThanOrEqual(0)
  expect(pNum).toBeLessThanOrEqual(1)
  expect(Number.isFinite(rNum)).toBe(true)
  expect(Math.abs(rNum)).toBeLessThanOrEqual(1)
})
