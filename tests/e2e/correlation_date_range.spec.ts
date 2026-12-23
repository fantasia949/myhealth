import { test, expect } from '@playwright/test'

test('Correlation date range filter is shared in-session, constrains Time-Window Analysis, keeps Heatmap reset accessible, and resets on reload', async ({
  page,
}) => {
  test.setTimeout(60000)

  await page.goto('/')
  const glucoseRow = page.locator('tbody tr').filter({ hasText: 'Glucose' }).first()
  await expect(glucoseRow).toBeVisible({ timeout: 15000 })

  // Open biomarker-to-biomarker correlation drawer
  await glucoseRow.getByRole('button', { name: /Correlate Glucose with other biomarkers/i }).click()

  const dialog = page.getByRole('dialog')
  const fromSelect = dialog.locator('#corr-date-from')
  const toSelect = dialog.locator('#corr-date-to')
  await expect(fromSelect).toBeVisible({ timeout: 15000 })

  const totalDates = await fromSelect.locator('option').count()
  expect(totalDates).toBeGreaterThan(5)

  // Reset button is hidden on full timeline
  await expect(dialog.getByRole('button', { name: 'Reset date range' })).toBeHidden()
  await expect(dialog.getByText(`(${totalDates}/${totalDates} tests)`)).toBeVisible()

  // Narrow range to indices [1, 5] (5 test dates)
  await fromSelect.selectOption('1')
  await toSelect.selectOption('5')
  await expect(dialog.getByText(`(5/${totalDates} tests)`)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Reset date range' })).toBeVisible()

  // Verify invalid options are disabled to preserve From <= To
  await expect(fromSelect.locator('option[value="6"]')).toBeDisabled()
  await expect(toSelect.locator('option[value="0"]')).toBeDisabled()

  // Time-Window Analysis automatically uses the constrained range
  await dialog.getByRole('tab', { name: 'Time-Window Analysis' }).click()
  const localFromSelect = dialog.locator('#window-start-select')
  await expect(localFromSelect).toBeVisible({ timeout: 15000 })
  await expect(localFromSelect.locator('option')).toHaveCount(5)
  await expect(dialog.getByText('Selected Range:')).toBeVisible()

  // Close drawer, select a category tag so Matrix is enabled, and check shared range inside Heatmap view
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  await page.getByRole('button', { name: 'RBC', exact: true }).first().click()
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Correlation Matrix/i }).click()

  const matrixFrom = page.locator('#matrix-corr-date-from')
  const matrixTo = page.locator('#matrix-corr-date-to')
  await expect(matrixFrom).toBeVisible({ timeout: 15000 })
  await expect(matrixFrom).toHaveValue('1')
  await expect(matrixTo).toHaveValue('5')

  // Narrow to 2 dates (< 4): empty state shows, settings + Reset remain usable
  await matrixTo.selectOption('2')
  await expect(page.getByText(/4 or more measurements in the selected date range/i)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset date range' })).toBeVisible()

  // Clicking Reset restores the full timeline
  await page.getByRole('button', { name: 'Reset date range' }).click()
  await expect(matrixFrom).toHaveValue('0')
  await expect(matrixTo).toHaveValue(String(totalDates - 1))
  await expect(page.getByRole('button', { name: 'Reset date range' })).toBeHidden()

  // Set back to a subset, reload, and verify session-only reset to full timeline
  await matrixFrom.selectOption('1')
  await matrixTo.selectOption('5')
  await expect(matrixFrom).toHaveValue('1')
  await page.reload()

  const reloadedGlucose = page.locator('tbody tr').filter({ hasText: 'Glucose' }).first()
  await expect(reloadedGlucose).toBeVisible({ timeout: 15000 })
  await reloadedGlucose
    .getByRole('button', { name: /Correlate Glucose with other biomarkers/i })
    .click()
  const reloadedDialog = page.getByRole('dialog')
  await expect(reloadedDialog.locator('#corr-date-from')).toHaveValue('0', { timeout: 15000 })
  await expect(reloadedDialog.locator('#corr-date-to')).toHaveValue(String(totalDates - 1))
  await expect(reloadedDialog.getByRole('button', { name: 'Reset date range' })).toBeHidden()
})
