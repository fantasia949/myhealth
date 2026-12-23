import { test, expect } from '@playwright/test'

test('verify table columns based on show records', async ({ page }) => {
  // Go to the page
  await page.goto('/')

  // Wait for table to load
  await page.waitForSelector('table')

  // Verify default state (Show 5 records)
  // Check the number of data cells in the first row
  // We need to find a row that has data. most rows should have data.

  // Select "Last 5 records" in the dropdown if not already selected
  // The select is in the nav bar.
  const recordsSelect = page.getByLabel('Record range')
  await expect(recordsSelect).toBeVisible()
  await expect(recordsSelect).toHaveValue('5')

  const dataRow = page.locator('tbody tr:has(input[type="checkbox"])').first()
  await expect(dataRow).toBeVisible()

  const dataHeaders = page.locator('thead th.text-right:visible')
  // Default is 5 records.
  await expect(dataHeaders).toHaveCount(5)

  // Change to "All" (value "0")
  await recordsSelect.selectOption('0')
  await expect(async () => {
    expect(await page.locator('thead th.text-right:visible').count()).toBeGreaterThan(5)
  }).toPass()

  // Change back to 3
  await recordsSelect.selectOption('3')
  await expect(page.locator('thead th.text-right:visible')).toHaveCount(3)
})
