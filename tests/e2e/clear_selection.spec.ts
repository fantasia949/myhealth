import { test, expect } from '@playwright/test'

test('Clear All button appears when multiple items are selected and clears selection', async ({
  page,
}) => {
  await page.goto('http://localhost:5173')

  // Wait for table to load
  await page.waitForSelector('table')
  await page.waitForTimeout(2000)

  // Find checkboxes in the table only, excluding header checkboxes
  const checkboxes = page.locator('tbody input[type="checkbox"]')
  await expect(checkboxes.first()).toBeVisible()

  // Select first two items
  await checkboxes.nth(0).click()
  await checkboxes.nth(1).click()

  // Verify "Clear All" button appears
  // It should be in the nav
  const clearButton = page.getByRole('button', { name: 'Clear all selected items' })
  await expect(clearButton).toBeVisible()

  // Click "Clear All"
  await clearButton.click()

  // Verify "Clear All" button disappears
  await expect(clearButton).not.toBeVisible()

  // Verify checkboxes are unchecked
  await expect(checkboxes.nth(0)).not.toBeChecked()
  await expect(checkboxes.nth(1)).not.toBeChecked()
})

test('Select all rows toggles filtered biomarkers and Reset restores null filterTag', async ({
  page,
}) => {
  await page.goto('http://localhost:5173')
  await expect(page.locator('table')).toBeVisible()

  // Filter by RBC category so Select-All covers a small set cleanly
  const rbcButton = page.locator('header button[data-tag="1-RBC"]:visible').first()
  await rbcButton.click()

  const selectAll = page.getByRole('checkbox', { name: 'Select all rows' })
  await expect(selectAll).toBeVisible()
  await selectAll.check()

  const rowCheckboxes = page.locator('tbody input[type="checkbox"]')
  await expect(rowCheckboxes.first()).toBeChecked()
  await expect(selectAll).toBeChecked()

  // Clicking Select-All again unchecks all rows
  await selectAll.uncheck()
  await expect(rowCheckboxes.first()).not.toBeChecked()
  await expect(selectAll).not.toBeChecked()

  // Clicking Reset clears filterTag back to null so Reset disappears and Matrix is disabled
  const resetButton = page.locator('header button:visible', { hasText: 'Reset' }).first()
  await expect(resetButton).toBeVisible()
  await resetButton.click()
  await expect(resetButton).not.toBeVisible()

  await page.getByRole('button', { name: 'Analyze' }).click()
  await expect(page.getByRole('button', { name: 'Correlation Matrix' })).toBeDisabled()
})
