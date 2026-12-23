import { test, expect } from '@playwright/test'

test('Correlation controls appear and are functional', async ({ page }) => {
  test.setTimeout(60000)

  // Go to the app
  await page.goto('/')

  // Wait for table to load
  await expect(page.locator('table')).toBeVisible()

  // Wait for data to load
  const rowLocator = page.locator('tbody tr:has(input[type="checkbox"])').first()
  await expect(rowLocator).toBeVisible({ timeout: 10000 })

  // Locate the new button in the first row
  const correlationButton = rowLocator.locator(
    'button[title^="Correlate "][title$=" other biomarkers"]',
  )
  await expect(correlationButton).toBeVisible()

  // Click it
  await correlationButton.click()

  // Check for the Close button once lazy dialog loads
  const closeButton = page.getByRole('button', { name: 'Close dialog' })
  await expect(closeButton).toBeVisible({ timeout: 15000 })

  // Check for new controls - now SELECT instead of INPUT for alpha
  const alphaSelect = page.locator('select#corr-alpha')
  await expect(alphaSelect).toBeVisible()

  const hypothesisSelect = page.locator('select#corr-alt')
  await expect(hypothesisSelect).toBeVisible()

  // Multiple-testing correction defaults to FDR (BH) and can be switched off
  const adjustSelect = page.locator('select#corr-adjust')
  await expect(adjustSelect).toBeVisible()
  await expect(adjustSelect).toHaveValue('fdr')
  await adjustSelect.selectOption('none')

  // Change alpha using selectOption
  await alphaSelect.selectOption('0.05')

  // Change hypothesis
  await hypothesisSelect.selectOption('greater')

  // Verify persistence after reload
  await page.reload()

  // Wait for load again
  await expect(rowLocator).toBeVisible({ timeout: 15000 })

  // Re-open using the row button
  const newRowLocator = page.locator('tbody tr:has(input[type="checkbox"])').first()
  await newRowLocator.locator('button[title^="Correlate "][title$=" other biomarkers"]').click()

  // Check values
  await expect(alphaSelect).toHaveValue('0.05', { timeout: 15000 })
  await expect(hypothesisSelect).toHaveValue('greater')
  await expect(adjustSelect).toHaveValue('none')
})
