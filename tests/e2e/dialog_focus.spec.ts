import { test, expect } from '@playwright/test'

test('dialog close buttons should have visible focus styles', async ({ page }) => {
  await page.goto('http://localhost:5173')

  // Wait for table
  await page.waitForSelector('table')

  // 1. Test "Correlations" Dialog (needs 1 selection)
  // Select first checkbox
  const firstCheckbox = page.locator('tbody input[type="checkbox"]').first()
  await firstCheckbox.check()

  // Click "Correlations" button in row
  const rowLocator = page.locator('tbody tr:has(input[type="checkbox"])').first()
  const correlationButton = rowLocator.locator(
    'button[title^="Correlate "][title$=" with supplements"]',
  )
  await correlationButton.click()

  // Wait for button (this implies lazy dialog is loaded and open)
  const closeCorrelation = page.getByRole('button', { name: 'Close dialog' }).first()
  await expect(closeCorrelation).toBeVisible({ timeout: 15000 })

  // Check for focus styles (failure condition: has outline-none but no ring)
  const closeClass = await closeCorrelation.getAttribute('class')

  // It should have focus:ring or focus-visible:ring or focus:border
  const hasFocusRing = /focus(-visible)?:(ring|border)/.test(closeClass || '')
  expect(hasFocusRing, `Correlation Close Button missing focus ring: ${closeClass}`).toBeTruthy()

  // Close it
  await closeCorrelation.click()
  await expect(closeCorrelation).not.toBeVisible()

  // 2. Test "P-Value" Dialog (needs 2 selections)
  // Select second checkbox
  const secondCheckbox = page.locator('tbody input[type="checkbox"]').nth(1)
  await secondCheckbox.check()

  // Open Analyze menu and click Calculate P-Value
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('button', { name: /Calculate P-Value/ }).click()

  // Wait for button
  const closePValue = page.getByRole('button', { name: 'Close dialog' }).first()
  await expect(closePValue).toBeVisible()

  // Check for focus styles
  const closePValueClass = await closePValue.getAttribute('class')
  const hasPValueFocusRing = /focus(-visible)?:(ring|border)/.test(closePValueClass || '')
  expect(
    hasPValueFocusRing,
    `P-Value Close Button missing focus ring: ${closePValueClass}`,
  ).toBeTruthy()

  // Close it
  await closePValue.click()
  await expect(closePValue).not.toBeVisible()
})
