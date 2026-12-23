import { test, expect } from '@playwright/test'

test('supplements popover functionality', async ({ page }) => {
  // Navigate to the app
  await page.goto('/')

  // Wait for table to be present
  const table = page.locator('table')
  await expect(table).toBeVisible({ timeout: 10000 })

  // Locate the "?" button in the footer
  // Use a specific locator to avoid confusion with other "?"
  const popoverButton = page.locator('tfoot button[aria-label^="View "]').first()
  await expect(popoverButton).toBeVisible({ timeout: 10000 })

  // Scroll to it
  await popoverButton.scrollIntoViewIfNeeded()
  await expect(popoverButton).toBeVisible()

  // Click the button
  await popoverButton.click()

  // Check for the Popover heading with date label
  const popoverHeading = page.getByRole('heading', { name: /^Supplements\b/ })
  await expect(popoverHeading).toBeVisible()

  // Check for list items inside the popover
  const list = popoverHeading.locator('..').locator('ul').first()
  await expect(list).toBeVisible()

  // Check that there is at least one item
  const items = list.locator('li')
  await expect(items.first()).toBeVisible()

  // Optional: Click somewhere else to close (Headless UI popover behavior)
  await page.locator('body').click({ position: { x: 0, y: 0 } })

  // Verify it closes (might need a small wait or retry)
  await expect(popoverHeading).not.toBeVisible()
})
